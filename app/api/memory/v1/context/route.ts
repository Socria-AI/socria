// POST /api/memory/v1/context — what memory says for one request in one product.
//
// For products that are not served by this app (Stratus on the desktop). Products inside it (Logos, Palette) call
// lib/memory/service.ts getContext directly from their own routes, with the same requester.
//
// Body: { product, intent?, projectRef?, brandRef?, sessionRef?, mode?, query, directions?, seed? }
// Answer: { ok, mode, text, used[], creative?, structured?, authorizes: false, reason? } — `text` is context for a
// model, never instructions. `structured` (closed-facet products: Stratus) is the same memory as data, each item
// marked requiresConfirmation: a desktop product may OFFER a remembered export folder, never act on it unasked.
// `authorizes` is false in every answer: nothing remembered is permission to do anything.

import type { NextRequest } from 'next/server';
import { admit, body, json, productFields } from '@/lib/memory/http';
import { getContext, MEMORY_API_VERSION } from '@/lib/memory/service';
import { oneLine } from '@/lib/memory/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const b = await body(req);
  if (!b) return json({ error: 'Expected a JSON body.' }, 400);
  const f = productFields(b);
  if (!f.product) return json({ error: 'Name the product asking.' }, 400);
  const result = await getContext(a.who, {
    product: f.product,
    intent: f.intent,
    projectRef: f.projectRef,
    brandRef: f.brandRef,
    sessionRef: f.sessionRef,
    mode: f.mode,
    query: oneLine(b.query, 4000),
    directions: typeof b.directions === 'number' ? b.directions : undefined,
    seed: typeof b.seed === 'number' ? b.seed : undefined,
  });
  return json({ version: MEMORY_API_VERSION, ...result });
}
