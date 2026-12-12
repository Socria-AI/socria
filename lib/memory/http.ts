import 'server-only';
// lib/memory/http.ts
//
// The edge of Socria Memory's API (app/api/memory/v1). Who is asking comes from the Clerk session and nothing else:
// a request body can name a project or a product, never a person or an organisation. Every route is rate limited
// ('memory') and answers with no-store, so a browser or a proxy never keeps a copy of somebody's memory.

import { auth } from '@clerk/nextjs/server';
import { NextResponse, type NextRequest } from 'next/server';
import { enforceRateLimit } from '../rate-limit';
import type { Requester } from './service';
import { cleanMode, cleanProductId, cleanRef, projectRefFor, type MemoryMode, type ProductId } from './types';

export function requester(): Requester | null {
  try {
    const a = auth() as { userId?: string | null; orgId?: string | null; orgRole?: string | null };
    if (!a.userId) return null;
    return { userId: a.userId, orgId: a.orgId ?? null, orgRole: a.orgRole ?? null };
  } catch {
    return null;
  }
}

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

export type Admitted = { ok: true; who: Requester } | { ok: false; res: NextResponse };

/** Signed in, and within the memory API's rate limit. */
export async function admit(req: NextRequest): Promise<Admitted> {
  const who = requester();
  if (!who) return { ok: false, res: json({ error: 'Sign in to use memory.' }, 401) };
  const limited = await enforceRateLimit(req, who.userId, 'memory');
  if (limited) return { ok: false, res: limited };
  return { ok: true, who };
}

/** A JSON body, bounded. Null when it is not one. */
export async function body(req: NextRequest, max = 64_000): Promise<Record<string, unknown> | null> {
  try {
    const raw = await req.text();
    if (!raw || raw.length > max) return null;
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The fields every product request may carry, validated. Anything malformed is dropped, never coerced. */
export function productFields(b: Record<string, unknown>): {
  product: ProductId | null;
  intent?: string;
  projectRef: string | null;
  brandRef: string | null;
  sessionRef: string | null;
  mode: MemoryMode | null;
} {
  const intent = typeof b.intent === 'string' && /^[a-z][a-z-]{1,23}$/.test(b.intent) ? b.intent : undefined;
  const product = cleanProductId(b.product);
  return {
    product,
    ...(intent ? { intent } : {}),
    // '<product>:<id>': a bare id is the product's own; another product's is refused (lib/memory/types.ts)
    projectRef: product ? projectRefFor(product, b.projectRef) : null,
    brandRef: cleanRef(b.brandRef),
    sessionRef: cleanRef(b.sessionRef),
    mode: typeof b.mode === 'string' ? cleanMode(b.mode) : null,
  };
}
