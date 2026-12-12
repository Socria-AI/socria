// GET  /api/memory/v1/org?status=pending|approved|all — the active organisation's memory. Members see what is
//      approved and their own contributions waiting; admins see everything, including what waits for approval.
// POST /api/memory/v1/org — contribute: { text, brandRef?, protected? }. From a member it waits for an admin; from an
//      admin it is approved at once, and only an admin can make a rule protected.
//
// The organisation is the one the session is acting in (Clerk's active organisation) — never one named in a request.

import type { NextRequest } from 'next/server';
import { admit, body, json, productFields } from '@/lib/memory/http';
import { isOrgAdmin } from '@/lib/memory/policy';
import { list, MEMORY_API_VERSION, rememberExplicit } from '@/lib/memory/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  if (!a.who.orgId) return json({ version: MEMORY_API_VERSION, ok: true, org: null, items: [], total: 0 });
  const s = req.nextUrl.searchParams.get('status');
  const r = await list(a.who, { owner: 'org', status: s === 'pending' || s === 'approved' ? s : 'all', limit: Number(req.nextUrl.searchParams.get('limit')) || 100 });
  return json(
    { version: MEMORY_API_VERSION, ok: r.ok, org: a.who.orgId, admin: isOrgAdmin(a.who.orgRole), items: r.items, total: r.total },
    r.ok ? 200 : 503
  );
}

export async function POST(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  if (!a.who.orgId) return json({ error: 'You are not working inside an organisation.' }, 409);
  const b = await body(req);
  if (!b || typeof b.text !== 'string') return json({ error: 'Say what the organisation should remember.' }, 400);
  const f = productFields(b);
  const r = await rememberExplicit(a.who, { product: f.product ?? 'account', text: b.text, target: 'org', brandRef: f.brandRef, protected: b.protected === true });
  return json({ version: MEMORY_API_VERSION, ...r }, r.ok ? 200 : 422);
}
