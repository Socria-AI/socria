// PATCH  /api/memory/v1/org/:id — an admin: { verdict: 'approve' | 'reject' } for a contribution, or a correction
//        ({ label?, content?, scope?, protected? }).
// DELETE /api/memory/v1/org/:id — an admin deletes it; a member may withdraw their own contribution while it waits.

import type { NextRequest } from 'next/server';
import { admit, body, json } from '@/lib/memory/http';
import { correct, forget, MEMORY_API_VERSION, orgReview } from '@/lib/memory/service';
import { cleanRef, cleanScope } from '@/lib/memory/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const id = cleanRef(params.id);
  const b = await body(req);
  if (!id || !b) return json({ error: 'Expected a memory id and a JSON body.' }, 400);
  if (b.verdict === 'approve' || b.verdict === 'reject') {
    const r = await orgReview(a.who, id, b.verdict);
    return json({ version: MEMORY_API_VERSION, ...r }, r.ok ? 200 : 403);
  }
  const scope = b.scope === undefined ? undefined : cleanScope(b.scope);
  const r = await correct(
    a.who,
    id,
    {
      ...(typeof b.label === 'string' ? { label: b.label } : {}),
      ...(typeof b.content === 'string' ? { content: b.content } : {}),
      ...(scope ? { scope } : {}),
      ...(typeof b.protected === 'boolean' ? { protected: b.protected } : {}),
    },
    { owner: 'org' }
  );
  return json({ version: MEMORY_API_VERSION, ...r }, r.ok ? 200 : 403);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const id = cleanRef(params.id);
  if (!id) return json({ error: 'Not a memory id.' }, 400);
  const r = await forget(a.who, { ids: [id], owner: 'org', product: 'account' });
  return json({ version: MEMORY_API_VERSION, ...r }, r.ok && r.removed ? 200 : 403);
}
