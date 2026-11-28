// app/api/new-logos/representations/across/route.ts — what a workspace's reasoning has to do with the person's other
// workspaces (lib/new-logos/across.ts): the same assumption elsewhere (or marked wrong there), the same quantity with a
// different figure, components kept in step that have changed there since.
//
// GET ?key=…[&ids=a,b] → { found, looked }. Signed in only; the workspace must be the person's, and only the person's
// own workspaces are read. Nothing is changed: keeping in step, or taking a change, is the person's own operation.

import { NextRequest, NextResponse } from 'next/server';
import { signedIn, unauthorized, withRepresentations } from '@/lib/new-logos/http';
import { statusOf } from '@/lib/new-logos/ops';
import { acrossFor } from '@/lib/new-logos/representation-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const userId = signedIn();
  if (!userId) return unauthorized();
  const u = new URL(req.url).searchParams;
  const key = u.get('key') ?? '';
  const ids = (u.get('ids') ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 60);
  return withRepresentations(async (store) => {
    const r = await acrossFor(store, userId, key, ids.length ? ids : undefined);
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
    return NextResponse.json({ ok: true, found: r.value.found, looked: r.value.looked });
  }, false);
}
