// POST /api/memory/v1/command — memory controls in plain words, performed: { product, message, projectRef?,
// brandRef?, sessionRef?, directionRef? }.
//
// Only the person's own message is read for commands. The answer lists what was actually done; a product shows that,
// and nothing else, as the outcome.

import type { NextRequest } from 'next/server';
import { admit, body, json, productFields } from '@/lib/memory/http';
import { MEMORY_API_VERSION, runCommand } from '@/lib/memory/service';
import { cleanRef } from '@/lib/memory/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const b = await body(req);
  if (!b || typeof b.message !== 'string') return json({ error: 'Expected the person’s message.' }, 400);
  const f = productFields(b);
  if (!f.product) return json({ error: 'Name the product.' }, 400);
  const r = await runCommand(a.who, {
    product: f.product,
    message: b.message.slice(0, 2000),
    projectRef: f.projectRef,
    brandRef: f.brandRef,
    sessionRef: f.sessionRef,
    directionRef: cleanRef(b.directionRef),
  });
  return json({ version: MEMORY_API_VERSION, handled: r.handled, outcomes: r.outcomes, onlyCommands: r.onlyCommands });
}
