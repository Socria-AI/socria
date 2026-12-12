// GET  /api/memory/v1/memories — the person's memories, searchable and filtered (the Memory page).
//      ?q=&category=&product=&scope=&stage=&owner=person|org&status=pending|approved|all&limit=&offset=
// POST /api/memory/v1/memories — keep something because the person asked: { text, target?, category?, products?,
//      projectRef?, brandRef?, product?, protected? } (target 'org' contributes to the active organisation; a member's
//      contribution waits for an admin).
// DELETE /api/memory/v1/memories?artifactRef=&product= — take back what one artifact taught (a Palette kept entry,
//      'keep:<id>', forgotten or muted where it was kept): its evidence is removed, and a memory left with none of the
//      person's own words behind it is deleted, with what was derived from it.

import type { NextRequest } from 'next/server';
import { admit, body, json, productFields } from '@/lib/memory/http';
import { forget, list, MEMORY_API_VERSION, rememberExplicit } from '@/lib/memory/service';
import { cleanProductId, cleanRef, isKnownCategory, oneLine } from '@/lib/memory/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const word = (v: string | null, re: RegExp) => (v && re.test(v) ? v : undefined);

export async function GET(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const p = req.nextUrl.searchParams;
  const owner = p.get('owner') === 'org' ? 'org' : 'person';
  const status = p.get('status');
  const result = await list(a.who, {
    query: oneLine(p.get('q') ?? '', 200) || undefined,
    category: word(p.get('category'), /^[a-z][a-z-]{1,31}$/),
    product: word(p.get('product'), /^[a-z][a-z0-9-]{1,23}$/),
    scope: word(p.get('scope'), /^(?:personal|project|brand|org|session)$/),
    stage: word(p.get('stage'), /^(?:observation|hypothesis|developing|established|explicit)$/),
    owner,
    status: status === 'pending' || status === 'approved' ? status : 'all',
    limit: Number(p.get('limit')) || 50,
    offset: Number(p.get('offset')) || 0,
  });
  return json({ version: MEMORY_API_VERSION, ok: result.ok, total: result.total, items: result.items, settings: result.settings }, result.ok ? 200 : 503);
}

export async function POST(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const b = await body(req);
  if (!b || typeof b.text !== 'string') return json({ error: 'Say what to remember.' }, 400);
  const f = productFields(b);
  const target = b.target === 'org' ? 'org' : b.target === 'project' ? 'project' : 'person';
  const result = await rememberExplicit(a.who, {
    product: f.product ?? 'account',
    text: b.text,
    target,
    projectRef: f.projectRef,
    brandRef: f.brandRef,
    category: typeof b.category === 'string' && isKnownCategory(b.category) ? b.category : null,
    products: Array.isArray(b.products) ? b.products.filter((x): x is string => typeof x === 'string').slice(0, 12) : null,
    protected: b.protected === true,
  });
  return json({ version: MEMORY_API_VERSION, ...result }, result.ok ? 200 : 422);
}

export async function DELETE(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const p = req.nextUrl.searchParams;
  const artifactRef = cleanRef(p.get('artifactRef'));
  if (!artifactRef) return json({ error: 'Name the artifact whose memory to take back.' }, 400);
  const result = await forget(a.who, { artifactRef, product: cleanProductId(p.get('product')) ?? 'account' });
  return json({ version: MEMORY_API_VERSION, ...result }, result.ok ? 200 : 503);
}
