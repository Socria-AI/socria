// app/api/new-logos/representations/history/route.ts — how a workspace's reasoning came to be as it is
// (lib/new-logos/replay.ts).
//
// GET ?key=… → { events }: every logged change as meaningful events (an observation made, a possibility revised, an
//     assumption changed, a connection established, an interpretation rejected, a decision, the model changed, a
//     scenario), oldest first — never a feed of messages
// GET ?key=…&entry=… → { events, state }: the representation as it was just after that change (reconstructed exactly
//     from the log), to look at, compare with now, restore or explore
// Signed in only; only the owner's workspaces.

import { NextRequest, NextResponse } from 'next/server';
import { signedIn, unauthorized, withRepresentations } from '@/lib/new-logos/http';
import { statusOf } from '@/lib/new-logos/ops';
import { historyOf } from '@/lib/new-logos/representation-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const userId = signedIn();
  if (!userId) return unauthorized();
  const u = new URL(req.url).searchParams;
  const key = u.get('key') ?? '';
  const entry = u.get('entry') ?? undefined;
  if (entry !== undefined && !/^[a-z0-9]{1,40}$/.test(entry)) return NextResponse.json({ ok: false, error: 'Which moment?', code: 'invalid' }, { status: 400 });
  return withRepresentations(async (store) => {
    const r = await historyOf(store, userId, key, entry);
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
    return NextResponse.json({ ok: true, events: r.value.events, ...(r.value.state ? { state: r.value.state } : {}) });
  }, false);
}
