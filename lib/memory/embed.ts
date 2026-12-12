import 'server-only';
// lib/memory/embed.ts
//
// Semantic retrieval, when it is switched on.
//
// OFF by default. With SOCRIA_MEMORY_EMBEDDINGS=on (and an OpenAI key), each memory gets a small vector
// (text-embedding-3-small at 256 dimensions), computed once per wording and kept in memory_embeddings; a request's
// words get one vector; ranking then sees cosine similarity beside lexical overlap (lib/memory/rank.ts takes the
// higher of the two). Off, ranking is lexical and structured only — which is what every test and every deployment
// without the switch runs.
//
// Bounded and fail-soft: at most a few dozen memories are embedded per request, everything else waits for the next;
// a failure leaves the request with lexical ranking and says so once on the server.

import OpenAI from 'openai';
import { logUsage, tracked } from '../openai-usage';
import type { MemoryRecord } from './types';
import { embeddingHash, readEmbeddings, writeEmbeddings } from './store';

export const EMBED_MODEL = 'text-embedding-3-small';
export const EMBED_DIMS = 256;
const MAX_NEW_PER_REQUEST = 32;
const TIMEOUT_MS = 2500;

export type Embedder = (texts: string[]) => Promise<number[][]>;

let custom: Embedder | null = null;
/** Tests supply an embedder; production uses OpenAI's. */
export function setEmbedder(e: Embedder | null): void {
  custom = e;
}

export function embeddingsOn(): boolean {
  if (custom) return true;
  return (process.env.SOCRIA_MEMORY_EMBEDDINGS ?? '').trim().toLowerCase() === 'on' && !!(process.env.OPENAI_API_KEY ?? '').trim();
}

let client: OpenAI | null = null;
const openai: Embedder = async (texts) => {
  // tracked like every model client in the app (lib/openai-usage.ts); the wrapper meters chat calls, so an
  // embedding's cost is logged here, from the usage the answer reports
  client ??= tracked(new OpenAI({ apiKey: (process.env.OPENAI_API_KEY ?? '').trim() }), 'memory/embed');
  const res = await client.embeddings.create({ model: EMBED_MODEL, input: texts, dimensions: EMBED_DIMS });
  logUsage('memory/embed', EMBED_MODEL, res.usage ? { prompt_tokens: res.usage.prompt_tokens } : null);
  return res.data.map((d) => d.embedding);
};

let warned = false;
function say(e: unknown) {
  if (warned) return;
  warned = true;
  console.error('[socria/memory] embeddings unavailable, ranking is lexical:', e instanceof Error ? e.message : 'unknown');
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? Math.max(0, dot / Math.sqrt(na * nb)) : 0;
}

function textOf(r: MemoryRecord): string {
  return [r.label, r.content, r.attributes.facet, r.attributes.value].filter(Boolean).join(' — ').slice(0, 600);
}

async function withTimeout<T>(p: Promise<T>): Promise<T | null> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<null>((r) => (t = setTimeout(() => r(null), TIMEOUT_MS)))]);
  } finally {
    if (t) clearTimeout(t);
  }
}

/**
 * Similarity of each memory to the request, for the memories of one owner. Memories without a current vector are
 * embedded (up to a bound) and stored. Returns an empty map when embeddings are off or anything fails.
 */
export async function similarities(owner: string, records: readonly MemoryRecord[], query: string, now: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!embeddingsOn() || !records.length || !query.trim()) return out;
  const embed = custom ?? openai;
  try {
    const stored = await readEmbeddings(owner);
    const model = custom ? 'test' : EMBED_MODEL;
    const need = records
      .map((r) => ({ r, text: textOf(r) }))
      .filter(({ r, text }) => stored.get(r.id)?.hash !== embeddingHash(text, model))
      .slice(0, MAX_NEW_PER_REQUEST);
    const vectors = await withTimeout(embed([query.slice(0, 2000), ...need.map((n) => n.text)]));
    if (!vectors || vectors.length !== need.length + 1) return out;
    const [q, ...fresh] = vectors;
    const rows = need.map((n, i) => ({ memoryId: n.r.id, model, hash: embeddingHash(n.text, model), vector: fresh[i] }));
    for (const row of rows) stored.set(row.memoryId, { hash: row.hash, vector: row.vector, model });
    if (rows.length) void writeEmbeddings(owner, rows, now);
    for (const r of records) {
      const v = stored.get(r.id);
      if (v) out.set(r.id, cosine(q, v.vector));
    }
  } catch (e) {
    say(e);
    return new Map();
  }
  return out;
}
