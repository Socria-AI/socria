// GET    /api/memory/v1/links — the person's cross-product project links.
// POST   /api/memory/v1/links — link pieces of one work across products: { refs: ['logos:<id>', 'palette:<id>', …],
//        label?, id? }. A memory scoped to one of them is then available in the others — and only there.
// DELETE /api/memory/v1/links?id= — unlink.
//
// A Logos reference must be one of the person's own Projects. References in products whose projects live first on
// the person's device (a Palette project not yet synced, a Stratus workspace) cannot be checked here; that is safe
// because a link only ever brings the person's OWN memories into the linked work — retrieval is filtered by owner
// before anything else (lib/memory/policy.ts).

import type { NextRequest } from 'next/server';
import { admit, body, json } from '@/lib/memory/http';
import { getProject } from '@/lib/mind/store';
import { MEMORY_API_VERSION, forgetCached } from '@/lib/memory/service';
import { audit, cleanLinkRef, deleteLink, listLinks, MAX_LINK_REFS, saveLink } from '@/lib/memory/store';
import { cleanRef } from '@/lib/memory/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const r = await listLinks(a.who.userId);
  return json({ version: MEMORY_API_VERSION, ...r }, r.ok ? 200 : 503);
}

export async function POST(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const b = await body(req);
  if (!b || !Array.isArray(b.refs)) return json({ error: 'Name at least two pieces of work to link.' }, 400);
  const refs = [...new Set(b.refs.map(cleanLinkRef).filter((x): x is string => !!x))].slice(0, MAX_LINK_REFS);
  if (refs.length < 2) return json({ error: 'Name at least two pieces of work to link.' }, 400);
  for (const ref of refs) {
    if (!ref.startsWith('logos:')) continue;
    const project = await getProject(a.who.userId, ref.slice('logos:'.length)).catch(() => null);
    if (!project) return json({ error: 'One of those Logos projects is not yours, or no longer exists.' }, 404);
  }
  const now = Date.now();
  const saved = await saveLink(a.who.userId, { id: cleanRef(b.id) ?? undefined, label: typeof b.label === 'string' ? b.label : '', refs }, now);
  if (!saved) return json({ error: 'The link could not be saved just now.' }, 503);
  forgetCached(a.who.userId);
  void audit(a.who.userId, [{ actor: a.who.userId, action: 'link', detail: { n: refs.length } }], now);
  return json({ version: MEMORY_API_VERSION, ok: true, link: saved });
}

export async function DELETE(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const id = cleanRef(req.nextUrl.searchParams.get('id'));
  if (!id) return json({ error: 'Which link?' }, 400);
  const ok = await deleteLink(a.who.userId, id);
  if (ok) {
    forgetCached(a.who.userId);
    void audit(a.who.userId, [{ actor: a.who.userId, action: 'unlink' }], Date.now());
  }
  return json({ version: MEMORY_API_VERSION, ok }, ok ? 200 : 503);
}
