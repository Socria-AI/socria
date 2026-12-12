// GET   /api/memory/v1/settings — the person's memory settings.
// PATCH /api/memory/v1/settings — change them: { enabled?, paused?, products?, sharing?, categories?, sensitive?,
//       projects? }. Written with a compare-and-set, so two switches flipped at once both hold.

import type { NextRequest } from 'next/server';
import { admit, body, json } from '@/lib/memory/http';
import { getSettings, MEMORY_API_VERSION, updateSettings } from '@/lib/memory/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const r = await getSettings(a.who);
  return json({ version: MEMORY_API_VERSION, ...r }, r.ok ? 200 : 503);
}

export async function PATCH(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const b = await body(req);
  if (!b) return json({ error: 'Expected a JSON body.' }, 400);
  const r = await updateSettings(a.who, b);
  return json({ version: MEMORY_API_VERSION, ...r }, r.ok ? 200 : r.missing ? 503 : 422);
}
