// POST /api/memory/v1/signals — what happened in a product, for memory to learn from as evidence.
//
// Body: { product, projectRef?, brandRef?, sessionRef?, mode?, signals: [{ kind, text?, words?, facet?, value?,
//         polarity?, scope?, reason?, at?, ref? }] }
// Each signal is validated against the product's adapter, screened (no secrets, no instructions aimed at Socria, no
// sensitive matters nobody asked to keep), and counted as evidence — never as a verdict.

import type { NextRequest } from 'next/server';
import { admit, body, json, productFields } from '@/lib/memory/http';
import { MEMORY_API_VERSION, recordSignals } from '@/lib/memory/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const b = await body(req);
  if (!b) return json({ error: 'Expected a JSON body.' }, 400);
  const f = productFields(b);
  if (!f.product) return json({ error: 'Name the product.' }, 400);
  const result = await recordSignals(a.who, {
    product: f.product,
    projectRef: f.projectRef,
    brandRef: f.brandRef,
    sessionRef: f.sessionRef,
    mode: f.mode,
    signals: b.signals,
  });
  return json({ version: MEMORY_API_VERSION, ...result }, result.ok ? 200 : 503);
}
