// GET    /api/memory/v1/memories/:id — a memory's earlier versions.
// PATCH  /api/memory/v1/memories/:id — correct it: { label?, content?, category?, scope?, products?, confirm?,
//        protected?, owner? } (owner 'org' — an admin changing the organisation's memory).
// DELETE /api/memory/v1/memories/:id?owner=org — delete it, and everything derived from it.

import type { NextRequest } from 'next/server';
import { admit, body, json } from '@/lib/memory/http';
import { correct, forget, history, MEMORY_API_VERSION } from '@/lib/memory/service';
import { cleanRef, cleanScope } from '@/lib/memory/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const id = cleanRef(params.id);
  if (!id) return json({ error: 'Not a memory id.' }, 400);
  return json({ version: MEMORY_API_VERSION, versions: await history(a.who, id) });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const id = cleanRef(params.id);
  const b = await body(req);
  if (!id || !b) return json({ error: 'Expected a memory id and a JSON body.' }, 400);
  const scope = b.scope === undefined ? undefined : cleanScope(b.scope);
  if (b.scope !== undefined && !scope) return json({ error: 'That is not a place a memory can apply.' }, 400);
  const result = await correct(
    a.who,
    id,
    {
      ...(typeof b.label === 'string' ? { label: b.label } : {}),
      ...(typeof b.content === 'string' ? { content: b.content } : {}),
      ...(typeof b.category === 'string' ? { category: b.category } : {}),
      ...(scope ? { scope } : {}),
      ...(Array.isArray(b.products) ? { products: b.products.filter((x): x is string => typeof x === 'string') } : {}),
      ...(b.confirm === true ? { confirm: true } : {}),
      ...(typeof b.protected === 'boolean' ? { protected: b.protected } : {}),
    },
    { owner: b.owner === 'org' ? 'org' : 'person' }
  );
  return json({ version: MEMORY_API_VERSION, ...result }, result.ok ? 200 : 422);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const id = cleanRef(params.id);
  if (!id) return json({ error: 'Not a memory id.' }, 400);
  const owner = req.nextUrl.searchParams.get('owner') === 'org' ? 'org' : 'person';
  const result = await forget(a.who, { ids: [id], owner, product: 'account' });
  return json({ version: MEMORY_API_VERSION, ...result }, result.ok ? 200 : 503);
}
