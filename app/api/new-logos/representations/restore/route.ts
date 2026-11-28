// app/api/new-logos/representations/restore/route.ts — back to how a workspace's reasoning was just after a logged
// change, made as a change of its own (logged, and undone like any other).
//
// POST { key, entry, version } → { representation, version, log, scenarios, entry }
// Signed in only; only the owner's workspaces; made on the version the page saw (stale: 409 with the current state).

import { NextRequest, NextResponse } from 'next/server';
import { bodyUpTo, signedIn, unauthorized, withRepresentations } from '@/lib/new-logos/http';
import { statusOf } from '@/lib/new-logos/ops';
import { loadRepresentation, logLines, restoreTo } from '@/lib/new-logos/representation-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const userId = signedIn();
  if (!userId) return unauthorized();
  const b = await bodyUpTo(req, 20_000);
  if (!b) return NextResponse.json({ ok: false, error: 'That is too large.', code: 'limit' }, { status: 413 });
  const key = typeof b.key === 'string' ? b.key : '';
  return withRepresentations(async (store) => {
    const r = await restoreTo(store, userId, key, b.entry, b.version, Date.now());
    if (!r.ok) {
      if (r.error.code === 'conflict') {
        const now = await loadRepresentation(store, userId, key);
        if (now.ok) return NextResponse.json({ ok: false, code: 'conflict', error: r.error.message, representation: now.value.record.rep, version: now.value.version, log: logLines(now.value.record.log), scenarios: now.value.record.scenarios ?? [] }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
    }
    const { loaded, entry } = r.value;
    return NextResponse.json({ ok: true, representation: loaded.record.rep, version: loaded.version, log: logLines(loaded.record.log), scenarios: loaded.record.scenarios ?? [], entry: entry ? { id: entry.id, summary: entry.summary } : null });
  }, true);
}
