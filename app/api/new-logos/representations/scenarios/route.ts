// app/api/new-logos/representations/scenarios/route.ts — other versions of a workspace's reasoning
// (lib/new-logos/scenarios.ts).
//
// POST { key, version, action: 'create', name, assuming?, from?, ops? } → a scenario, from how things are or from an
//      earlier state (a log entry), optionally begun with some of the person's changes made in it
// POST { key, version, action: 'discard' | 'rename', id, name? }
// → { representation, version, log, scenarios, entry, id }. Each is logged, so it can be undone like any change; the
// original is never touched. Changes inside a scenario are POST /api/new-logos/representations with `scenario`.
// Signed in only; only the owner's workspaces; a database without the table answers { setup: false }.

import { NextRequest, NextResponse } from 'next/server';
import { bodyUpTo, signedIn, unauthorized, withRepresentations } from '@/lib/new-logos/http';
import { statusOf } from '@/lib/new-logos/ops';
import { loadRepresentation, logLines, scenarioAction } from '@/lib/new-logos/representation-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const userId = signedIn();
  if (!userId) return unauthorized();
  const b = await bodyUpTo(req, 200_000);
  if (!b) return NextResponse.json({ ok: false, error: 'That is too large.', code: 'limit' }, { status: 413 });
  const key = typeof b.key === 'string' ? b.key : '';
  return withRepresentations(async (store) => {
    const r = await scenarioAction(store, userId, key, b, b.version, Date.now());
    if (!r.ok) {
      if (r.error.code === 'conflict') {
        const now = await loadRepresentation(store, userId, key);
        if (now.ok) return NextResponse.json({ ok: false, code: 'conflict', error: r.error.message, representation: now.value.record.rep, version: now.value.version, log: logLines(now.value.record.log), scenarios: now.value.record.scenarios ?? [] }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
    }
    const { loaded, entry, id } = r.value;
    return NextResponse.json({ ok: true, representation: loaded.record.rep, version: loaded.version, log: logLines(loaded.record.log), scenarios: loaded.record.scenarios ?? [], entry: entry ? { id: entry.id, summary: entry.summary } : null, ...(id ? { id } : {}) });
  }, true);
}
