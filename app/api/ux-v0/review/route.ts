// app/api/ux-v0/review/route.ts — the owner's side of a SocriaUX review (lib/ux-v0/design/review.ts).
//
// POST   { project: { id, name }, message?, artboards: [{ id, name, width, height, picture }] }
//                                   → { id, round, url }: a round shared for review, its link
// GET    ?project=<id>             → { reviews: [{ id, round, name, message, createdAt, closedAt, url, boards, notes }] }
// PATCH  { id, close: boolean }    → close a round (no more notes) or open it again
//        { id, reset: true }       → a new link: every copy of the old one stops working
//        { id, note, resolved: boolean, reply? } → resolve a note (or reopen it), with what the owner says
// DELETE ?id=<id>                  → the round and its notes, gone
//
// Signed in only; every query filters on the owner (user_id). A reviewer reaches a round only through its link
// (app/api/ux-v0/review/open), never through here.

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { supabaseAdmin } from '@/lib/supabase';
import { displayNameOf } from '@/lib/share/server';
import { boardsOf, normalizeSnapshot, MAX_SNAPSHOT } from '@/lib/ux-v0/design/review';
import { NOTES, REVIEWS, newNonce, newReviewId, noteOut, reviewToken, reviewUrl, sha, tableMissing } from '@/lib/ux-v0/review-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ID = /^[A-Za-z0-9_-]{1,96}$/;
const MAX_ROUNDS = 40;
const NOT_SET_UP = { error: 'Sharing for review is not set up on this deployment yet (its tables are missing).', setup: false };

type Db = ReturnType<typeof supabaseAdmin>;
async function gate(req: NextRequest): Promise<{ userId: string; db: Db } | NextResponse> {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: 'Sign in to share for review.' }, { status: 401 });
  const limited = await enforceRateLimit(req, userId, 'uxsync');
  if (limited) return limited;
  try {
    return { userId, db: supabaseAdmin() };
  } catch {
    return NextResponse.json(NOT_SET_UP, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate(req);
  if (g instanceof NextResponse) return g;
  const { userId, db } = g;
  const text = await req.text().catch(() => '');
  if (text.length > MAX_SNAPSHOT + 200_000) return NextResponse.json({ error: 'Too much to share at once: choose fewer artboards.', tooLarge: true }, { status: 413 });
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const projectId = String(body?.project?.id ?? '');
  if (!ID.test(projectId)) return NextResponse.json({ error: 'Which design is this?' }, { status: 400 });
  const snapshot = normalizeSnapshot({ name: body?.project?.name, message: body?.message, artboards: body?.artboards });
  if (!snapshot) return NextResponse.json({ error: 'The artboards could not be shared: each needs its picture, and no more than 24 at once.' }, { status: 400 });
  const { count, error: countErr } = await db.from(REVIEWS).select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('project_id', projectId);
  if (countErr) return tableMissing(countErr) ? NextResponse.json(NOT_SET_UP, { status: 503 }) : NextResponse.json({ error: 'Sharing is unavailable right now.' }, { status: 503 });
  if ((count ?? 0) >= MAX_ROUNDS) return NextResponse.json({ error: `A design holds ${MAX_ROUNDS} review rounds: delete an old one first.` }, { status: 409 });
  const id = newReviewId();
  const nonce = newNonce();
  let token: string;
  try {
    token = reviewToken(id, nonce);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Sharing is not configured here.' }, { status: 503 });
  }
  const now = Date.now();
  const by = await displayNameOf(userId);
  const round = (count ?? 0) + 1;
  const { error } = await db.from(REVIEWS).insert({ id, user_id: userId, project_id: projectId, name: snapshot.name, round, by_name: by, message: snapshot.message, snapshot, boards: boardsOf(snapshot), nonce, token_hash: sha(token), created_at: now, closed_at: null });
  if (error) return tableMissing(error) ? NextResponse.json(NOT_SET_UP, { status: 503 }) : NextResponse.json({ error: 'The review could not be shared.' }, { status: 503 });
  return NextResponse.json({ id, round, url: reviewUrl(token) });
}

export async function GET(req: NextRequest) {
  const g = await gate(req);
  if (g instanceof NextResponse) return g;
  const { userId, db } = g;
  const projectId = req.nextUrl.searchParams.get('project') ?? '';
  if (!ID.test(projectId)) return NextResponse.json({ error: 'Which design?' }, { status: 400 });
  // (never the pictures: a list of rounds is read every half minute while the tool is open)
  const { data, error } = await db.from(REVIEWS).select('id, round, name, message, boards, nonce, created_at, closed_at').eq('user_id', userId).eq('project_id', projectId).order('created_at', { ascending: false }).limit(MAX_ROUNDS);
  if (error) return tableMissing(error) ? NextResponse.json({ reviews: [], setup: false }) : NextResponse.json({ error: 'The reviews could not be read.' }, { status: 503 });
  const rows = data ?? [];
  const ids = rows.map((r: any) => String(r.id));
  const notesBy = new Map<string, any[]>();
  if (ids.length) {
    const { data: notes, error: notesErr } = await db.from(NOTES).select('id, review_id, artboard, x, y, kind, decision, body, author, created_at, resolved_at, reply').eq('user_id', userId).in('review_id', ids).order('created_at', { ascending: true }).limit(5000);
    if (notesErr && !tableMissing(notesErr)) return NextResponse.json({ error: 'The notes could not be read.' }, { status: 503 });
    for (const n of notes ?? []) notesBy.set(String(n.review_id), [...(notesBy.get(String(n.review_id)) ?? []), n]);
  }
  let reviews;
  try {
    reviews = rows.map((r: any) => ({
      id: String(r.id),
      round: Number(r.round) || 1,
      name: String(r.name ?? ''),
      message: String(r.message ?? ''),
      createdAt: Number(r.created_at) || 0,
      closedAt: r.closed_at == null ? null : Number(r.closed_at),
      url: reviewUrl(reviewToken(String(r.id), String(r.nonce))),
      boards: Array.isArray(r.boards) ? r.boards : [],
      notes: (notesBy.get(String(r.id)) ?? []).map((n) => noteOut(n)).filter(Boolean),
    }));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Sharing is not configured here.' }, { status: 503 });
  }
  return NextResponse.json({ reviews });
}

export async function PATCH(req: NextRequest) {
  const g = await gate(req);
  if (g instanceof NextResponse) return g;
  const { userId, db } = g;
  const body: any = await req.json().catch(() => null);
  const id = String(body?.id ?? '');
  if (!ID.test(id)) return NextResponse.json({ error: 'Which review?' }, { status: 400 });
  const { data: row, error } = await db.from(REVIEWS).select('id, nonce').eq('user_id', userId).eq('id', id).maybeSingle();
  if (error) return tableMissing(error) ? NextResponse.json(NOT_SET_UP, { status: 503 }) : NextResponse.json({ error: 'Sharing is unavailable right now.' }, { status: 503 });
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (typeof body?.close === 'boolean') {
    const { error: e } = await db.from(REVIEWS).update({ closed_at: body.close ? Date.now() : null }).eq('user_id', userId).eq('id', id);
    if (e) return NextResponse.json({ error: 'The review could not be changed.' }, { status: 503 });
    return NextResponse.json({ ok: true, closed: body.close });
  }
  if (body?.reset === true) {
    const nonce = newNonce();
    let token: string;
    try {
      token = reviewToken(id, nonce);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Sharing is not configured here.' }, { status: 503 });
    }
    const { error: e } = await db.from(REVIEWS).update({ nonce, token_hash: sha(token) }).eq('user_id', userId).eq('id', id);
    if (e) return NextResponse.json({ error: 'A new link could not be made.' }, { status: 503 });
    return NextResponse.json({ ok: true, url: reviewUrl(token) });
  }
  const note = String(body?.note ?? '');
  if (ID.test(note) && typeof body?.resolved === 'boolean') {
    const reply = String(body.reply ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    const { error: e, count } = await db.from(NOTES).update(body.resolved ? { resolved_at: Date.now(), reply: reply || null } : { resolved_at: null, reply: null }, { count: 'exact' }).eq('user_id', userId).eq('review_id', id).eq('id', note);
    if (e) return NextResponse.json({ error: 'The note could not be changed.' }, { status: 503 });
    if (!count) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const g = await gate(req);
  if (g instanceof NextResponse) return g;
  const { userId, db } = g;
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!ID.test(id)) return NextResponse.json({ error: 'Which review?' }, { status: 400 });
  const { error: notesErr } = await db.from(NOTES).delete().eq('user_id', userId).eq('review_id', id);
  if (notesErr && !tableMissing(notesErr)) return NextResponse.json({ error: 'The review could not be deleted.' }, { status: 503 });
  const { error } = await db.from(REVIEWS).delete().eq('user_id', userId).eq('id', id);
  if (error) return tableMissing(error) ? NextResponse.json(NOT_SET_UP, { status: 503 }) : NextResponse.json({ error: 'The review could not be deleted.' }, { status: 503 });
  return NextResponse.json({ ok: true });
}
