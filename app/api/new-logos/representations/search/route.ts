// app/api/new-logos/representations/search/route.ts — what is inside the person's workspaces, by its words: the
// components whose words hold every word searched for (lib/new-logos/outline.ts findAcross), for the navigation
// dock's Search panel.
//
// GET ?q=… → { found: [{ key, id, kind, text }], looked }. Signed in only; only the person's own workspaces are read,
// and nothing is changed. Before the workspaces' table exists: { setup: false }.

import { NextRequest, NextResponse } from 'next/server';
import { signedIn, unauthorized, withRepresentations } from '@/lib/new-logos/http';
import { statusOf } from '@/lib/new-logos/ops';
import { searchWorkspaces } from '@/lib/new-logos/representation-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const userId = signedIn();
  if (!userId) return unauthorized();
  const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 200);
  return withRepresentations(async (store) => {
    const r = await searchWorkspaces(store, userId, q);
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
    return NextResponse.json({ ok: true, found: r.value.found, looked: r.value.looked });
  }, false);
}
