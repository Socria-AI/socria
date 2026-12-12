import 'server-only';
// lib/memory/gate.ts
//
// The one question every read and write of memory asks first: what may memory do for THIS person, in THIS product,
// for THIS request? Read on the server from their own settings — never from a request body — and narrowed by
// whatever the request, the project or the conversation asked for.
//
// Also the Mind Graph's side of the policy: recall in Logos and Core runs its graph through filterGraph before
// anything is activated, so a Palette project's decision, a memory kept out of Logos, a category switched off or a
// sensitive memory never reaches a Logos prompt — the same rules Palette and Stratus are held to, from the same
// module (lib/memory/policy.ts).

import type { MindGraph } from '../mind/types';
import { recordOf } from './classify';
import { eligible } from './policy';
import { readMemorySettings } from './store';
import { effectiveBits, type MemorySettings, type ModeBits } from './settings';
import type { MemoryContext, MemoryMode, ProductId } from './types';

export interface Gate {
  /** false: the settings could not be read — use no memory and learn nothing, this request */
  ok: boolean;
  settings: MemorySettings;
  bits: ModeBits;
}

const CLOSED: ModeBits = { learn: false, use: false, history: false };

export async function memoryGate(
  userId: string,
  product: ProductId,
  opts: { projectRef?: string | null; sessionRef?: string | null; requested?: MemoryMode | null; incognito?: boolean } = {}
): Promise<Gate> {
  const read = await readMemorySettings(userId);
  if (!read.ok) return { ok: false, settings: read.settings, bits: CLOSED };
  return { ok: true, settings: read.settings, bits: effectiveBits(read.settings, product, opts) };
}

/**
 * The graph as this product may see it for this request: every node that fails the policy removed, and every edge
 * that touched one. Strength is not checked here (the Mind Graph labels and weighs uncertain memories itself);
 * access is — owner, deletion, expiry, scope, mode, category, product, sharing, sensitivity.
 *
 * Project anchors (`anchors`: the nodes the person's Projects hang on) stay: they are the structure of their own
 * work, not memories about them. Tombstones and pending sightings are untouched — they hold what NOT to learn.
 */
export function filterGraph(
  graph: MindGraph,
  ctx: MemoryContext,
  settings: MemorySettings,
  bits: ModeBits,
  now: number,
  anchors: ReadonlySet<string> = new Set()
): MindGraph {
  const keep = graph.nodes.filter((n) => {
    if (anchors.has(n.id)) return true;
    if (n.type === 'Project' && n.provenance?.some((p) => p.surface === 'user')) return true;
    const rec = recordOf(ctx.userId, n);
    // a private node is the Mind Graph's own conversation-only case; its recall applies that rule itself
    if (n.private) return bits.use;
    return eligible({ ...rec, deletedAt: n.meta?.deletedAt ?? null }, ctx, settings, bits, now, { ignoreStage: true }).ok;
  });
  if (keep.length === graph.nodes.length) return graph;
  const ids = new Set(keep.map((n) => n.id));
  return { ...graph, nodes: keep, edges: graph.edges.filter((e) => ids.has(e.sourceId) && ids.has(e.targetId)) };
}
