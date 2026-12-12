// lib/rate-limit.ts
//
// Rate limiting for the OpenAI-backed routes — the primary defense against
// cost-amplification / financial DoS (there is no per-call cost cap otherwise).
//
// Backend: Upstash Redis via its REST API when UPSTASH_REDIS_REST_URL +
// UPSTASH_REDIS_REST_TOKEN are set (distributed, correct across serverless
// instances — no npm dependency, just fetch). Falls back to an in-memory
// fixed-window counter otherwise, which is best-effort on serverless (per
// warm instance) but still caps a single attacker and keeps local/preview
// working with zero setup.
//
// Identity: the Clerk userId when signed in, else the client IP. Anonymous
// callers (open Core 2 path or the SMART access key) get a stricter budget.

import { NextRequest, NextResponse } from 'next/server';

type RLResult = { ok: boolean; remaining: number; retryAfter: number; limit: number };

// --- in-memory fallback (per instance) -----------------------------------
const mem = new Map<string, { count: number; resetAt: number }>();
function memLimit(key: string, limit: number, windowSec: number): RLResult {
  const now = Date.now();
  const e = mem.get(key);
  if (!e || now >= e.resetAt) {
    mem.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    if (mem.size > 10000) {
      for (const [k, v] of mem) if (now >= v.resetAt) mem.delete(k);
    }
    return { ok: true, remaining: limit - 1, retryAfter: 0, limit };
  }
  e.count += 1;
  const ok = e.count <= limit;
  return {
    ok,
    remaining: Math.max(0, limit - e.count),
    retryAfter: ok ? 0 : Math.ceil((e.resetAt - now) / 1000),
    limit,
  };
}

// --- Upstash REST fixed window -------------------------------------------
async function upstashLimit(key: string, limit: number, windowSec: number): Promise<RLResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL!;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN!;
  // Pipeline: INCR, set TTL only on first hit (fixed window), read remaining TTL.
  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify([
      ['INCR', key],
      ['EXPIRE', key, String(windowSec), 'NX'],
      ['PTTL', key],
    ]),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`upstash ${res.status}`);
  const data = (await res.json()) as Array<{ result: number }>;
  const count = Number(data?.[0]?.result ?? 1);
  const pttl = Number(data?.[2]?.result ?? windowSec * 1000);
  const ok = count <= limit;
  return {
    ok,
    remaining: Math.max(0, limit - count),
    retryAfter: ok ? 0 : Math.ceil((pttl > 0 ? pttl : windowSec * 1000) / 1000),
    limit,
  };
}

async function check(bucket: string, id: string, limit: number, windowSec: number): Promise<RLResult> {
  const key = `rl:${bucket}:${id}`;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      return await upstashLimit(key, limit, windowSec);
    } catch {
      // Upstash unreachable — degrade to in-memory rather than fail open.
    }
  }
  return memLimit(key, limit, windowSec);
}

function clientId(req: NextRequest, userId: string | null): { id: string; authed: boolean } {
  if (userId) return { id: `u:${userId}`, authed: true };
  // The platform's own value FIRST. `x-forwarded-for` is a header, and a
  // header is whatever the caller wrote unless something in front of the app
  // overwrites it — so reading it before req.ip let an anonymous caller mint
  // a fresh rate-limit bucket per request simply by varying a string. Vercel
  // sets req.ip itself; the header is the fallback for deployments that do
  // not, where it is the best available signal rather than a trusted one.
  const platform = (req as unknown as { ip?: string }).ip;
  const fwd = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const ip = platform || fwd || req.headers.get('x-real-ip') || 'unknown';
  return { id: `ip:${ip}`, authed: false };
}

// Per-route-group budgets. 'chat' is the expensive main model; 'aux' covers
// the cheap background gpt-4o-mini passes (memory/insight/synthesis/journey),
// which fire automatically alongside chat so they get their own pool.
// 'room' is the Logos 2 collaboration poll. It gets its own pool because it
// is a cheap indexed read on a fixed cadence, and putting it in 'aux' meant
// the two competed: a room polling every couple of seconds is ~30 requests a
// minute on its own, against an 'aux' budget of 40 that the map, memory and
// usage passes also draw on. The room would have throttled itself into
// silence and taken the rest of Logos with it — a self-inflicted outage, not
// a protection.
// 'count' is the anonymous product counter (/api/events), for the same
// reason: the onboarding sends a handful of beacons in its first minute,
// exactly when the first conversation's memory and insight passes are drawing
// on 'aux', and a count is never worth a thought. A person sends a few dozen
// in their whole first week; a signed-out sign-up beacon is keyed by address,
// and a campus network is many people behind one address.
// 'code' is the developer dashboard's two-step code (/api/dev/dashboard-code):
// the one place those codes can be guessed, so a handful of tries a minute.
// The internal architecture page's code (/api/logos-5-internal) draws on it too.
// 'rsvp' is the public event registration and the attendee's own ticket
// link: a person registers once, so a handful a minute per address is room
// for a typo and a retry, and a campus network gets the day's headroom.
// 'staff' is the door: check-ins come in bursts at the start of an event.
// 'voice' is speech to text (Logos 4): each call is a paid transcription, so
// room for a few recordings a minute and a long day of them, and nothing
// for a caller with no account or key.
// 'capture' is the Quick Capture inbox: cheap database writes, in bursts
// when a browser's local captures move to the account.
// 'enter' is the relaunch's access code (/api/access/enter, lib/takeover.ts):
// the one place that code can be guessed, but it is handed out to rooms of
// people at once, and a room on one campus Wi-Fi is one address. Generous,
// then: a guess costs a PBKDF2 and the code is not short, so a crowd typing
// it never meets the limit and a script gets nowhere in a day.
// 'media' is the pictures in a person's writing (/api/write/media): a
// document with thirty pictures opened on a new device reads thirty at once,
// and a pasted page can bring a dozen; each is a storage read or write, never
// a model.
// 'uxmodel' is SocriaUX's model calls (the questions, the brief, art direction, generation, a change, a
// critique): their own pool, so a designer's work never waits behind Logos's background passes, nor they
// behind it. A designer at full pace makes a few a minute; twenty is headroom, and a script is stopped.
// 'uxsync' is SocriaUX's bookkeeping: the project saved to the account a moment after each change, the
// moodboard's image searches, a design system read from GitHub. It was in 'aux' with the model calls, so a
// busy session's saves could use up the minute and a model call would be refused for it — a demo that
// "felt broken" for no reason of its own. Cheap writes and reads, in bursts.
// 'uxref' is SocriaUX reading a website the person points to, for reference: one page and its stylesheets, fetched
// by the server on their behalf, so it is held tighter than the bookkeeping, and tighter still signed out.
// 'uxsearch' is SocriaUX searching the internet for references through the workspace's search provider: each one
// spends that provider's quota, so it is held tightest of all.
// 'memory' is Socria Memory's own API (app/api/memory/v1): reading what is remembered, product signals, memory
// commands, settings. Signals arrive in bursts as somebody works, so the minute allowance is generous; the day's is
// what stops a client (or a script with a stolen session) from writing memory without end.
type Kind = 'chat' | 'aux' | 'room' | 'count' | 'code' | 'rsvp' | 'staff' | 'voice' | 'capture' | 'media' | 'enter' | 'uxmodel' | 'uxsync' | 'uxref' | 'uxsearch' | 'uxreview' | 'memory';
const LIMITS: Record<Kind, { authed: { minute: number; day: number }; anon: { minute: number; day: number } }> = {
  chat: { authed: { minute: 20, day: 400 }, anon: { minute: 8, day: 80 } },
  aux: { authed: { minute: 40, day: 1200 }, anon: { minute: 20, day: 300 } },
  // Two people, two tabs each, with headroom for a retry; a signed-out
  // caller has no room to poll, so the anon budget only has to cover the
  // refusal itself.
  room: { authed: { minute: 120, day: 20_000 }, anon: { minute: 5, day: 50 } },
  count: { authed: { minute: 30, day: 300 }, anon: { minute: 20, day: 200 } },
  code: { authed: { minute: 6, day: 40 }, anon: { minute: 6, day: 40 } },
  rsvp: { authed: { minute: 10, day: 200 }, anon: { minute: 10, day: 200 } },
  staff: { authed: { minute: 240, day: 10_000 }, anon: { minute: 5, day: 50 } },
  voice: { authed: { minute: 12, day: 300 }, anon: { minute: 6, day: 60 } },
  capture: { authed: { minute: 60, day: 2000 }, anon: { minute: 10, day: 100 } },
  media: { authed: { minute: 120, day: 5000 }, anon: { minute: 5, day: 50 } },
  enter: { authed: { minute: 60, day: 2000 }, anon: { minute: 60, day: 2000 } },
  uxmodel: { authed: { minute: 20, day: 800 }, anon: { minute: 5, day: 30 } },
  uxsync: { authed: { minute: 90, day: 6000 }, anon: { minute: 10, day: 200 } },
  // a SocriaUX review opened by its link: reviewers need no account, so the anonymous limit is the one that matters
  uxreview: { authed: { minute: 60, day: 2000 }, anon: { minute: 30, day: 600 } },
  uxref: { authed: { minute: 12, day: 300 }, anon: { minute: 4, day: 40 } },
  uxsearch: { authed: { minute: 8, day: 150 }, anon: { minute: 3, day: 20 } },
  memory: { authed: { minute: 90, day: 4000 }, anon: { minute: 5, day: 20 } },
};

function tooMany(r: RLResult): NextResponse {
  return NextResponse.json(
    { error: 'Too many requests — please slow down for a moment.' },
    { status: 429, headers: { 'Retry-After': String(Math.max(1, r.retryAfter || 60)) } }
  );
}

/**
 * Enforce rate limits for an OpenAI-backed route. Returns a 429 NextResponse
 * when the caller is over budget (minute OR day window), or null when allowed.
 * Drop-in at the top of a handler:
 *   const limited = await enforceRateLimit(req, userId, 'chat');
 *   if (limited) return limited;
 */
export async function enforceRateLimit(
  req: NextRequest,
  userId: string | null,
  kind: Kind
): Promise<NextResponse | null> {
  if (process.env.RATE_LIMIT_DISABLED === '1') return null;
  const { id, authed } = clientId(req, userId);
  const lim = LIMITS[kind][authed ? 'authed' : 'anon'];
  const minute = await check(`${kind}:m`, id, lim.minute, 60);
  if (!minute.ok) return tooMany(minute);
  const day = await check(`${kind}:d`, id, lim.day, 86400);
  if (!day.ok) return tooMany(day);
  return null;
}
