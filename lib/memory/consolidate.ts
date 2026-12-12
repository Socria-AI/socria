// lib/memory/consolidate.ts
//
// Keeping the memory tidy over time, without changing what the person said.
//
// Runs in the background (app/api/cron/memory) and after a batch of signals. It touches ONLY Socria Memory records
// (nodes with a facet and value: the ones products learned through signals) — the Mind Graph's own nodes have their
// own evolution (lib/mind/evolve.ts) and are left to it.
//
//   merge      the same claim in the same place held twice (a race, an import): one record, all the evidence
//   restage    evidence ages; a preference not seen for two years stops counting toward its stage
//   expire     temporary context past its time; an observation or hypothesis nothing has added to in a year
//   review     an explicit memory that recent work keeps going against is flagged for the person to look at —
//              never rewritten
//
// Pure: returns what to change; the service writes it and records versions.

import type { MindNode } from '../mind/types';
import { metaOf } from './classify';
import { addEvidence, tally } from './evidence';
import { keyOfNode, restage } from './learn';
import { STAGE_RANK } from './types';

/** An observation or hypothesis with nothing new for this long is let go. */
export const STALE_READING_MS = 365 * 86_400_000;
/** Opposing contexts since the person's statement that flag an explicit memory for review. */
export const REVIEW_AFTER_CONTEXTS = 3;

export interface Consolidation {
  /** nodes to write as they are now */
  update: MindNode[];
  /** ids to remove, with why (for the audit; never shown as the person's choice) */
  remove: { id: string; why: 'merged' | 'expired' | 'stale' }[];
}

export function consolidate(nodes: readonly MindNode[], now: number): Consolidation {
  const update = new Map<string, MindNode>();
  const remove: Consolidation['remove'] = [];
  const removed = new Set<string>();

  // expire
  for (const n of nodes) {
    const m = n.meta;
    if (!m || m.deletedAt) continue;
    if (typeof m.expiresAt === 'number' && m.expiresAt <= now) {
      remove.push({ id: n.id, why: 'expired' });
      removed.add(n.id);
    }
  }

  // merge: the oldest record of a claim keeps its id; the rest give it their evidence and go
  const groups = new Map<string, MindNode[]>();
  for (const n of nodes) {
    if (removed.has(n.id) || n.meta?.deletedAt) continue;
    const k = keyOfNode(n);
    if (!k) continue;
    const g = groups.get(k) ?? [];
    g.push(n);
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // the person's own record wins over an inferred one; then the oldest
    g.sort((a, b) => explicitRank(b) - explicitRank(a) || a.createdAt - b.createdAt);
    const [keep, ...rest] = g;
    let evidence = metaOf(keep).evidence;
    let counter = metaOf(keep).counterEvidence;
    for (const r of rest) {
      for (const e of metaOf(r).evidence) evidence = addEvidence(evidence, e);
      for (const e of metaOf(r).counterEvidence) counter = addEvidence(counter, e);
      remove.push({ id: r.id, why: 'merged' });
      removed.add(r.id);
    }
    update.set(keep.id, {
      ...keep,
      seen: g.reduce((s, x) => s + x.seen, 0),
      updatedAt: now,
      meta: { ...(keep.meta ?? {}), evidence, counterEvidence: counter, version: (keep.meta?.version ?? 1) + 1 },
    });
  }

  // restage, let stale readings go, flag explicit memories for review
  for (const n0 of nodes) {
    if (removed.has(n0.id) || !n0.meta || n0.meta.deletedAt || !keyOfNode(n0)) continue;
    const n = update.get(n0.id) ?? n0;
    const m = metaOf(n);
    const latest = Math.max(0, ...m.evidence.map((e) => e.at), ...m.counterEvidence.map((e) => e.at));
    if (STAGE_RANK[m.stage] <= STAGE_RANK.hypothesis && m.explicitness !== 'explicit' && now - Math.max(latest, n.createdAt) > STALE_READING_MS) {
      remove.push({ id: n.id, why: 'stale' });
      removed.add(n.id);
      update.delete(n.id);
      continue;
    }
    let next = restage(n, now);
    if (m.stage === 'explicit' && m.counterEvidence.length) {
      const said = Math.max(0, ...m.evidence.filter((e) => e.polarity > 0).map((e) => e.at), n.createdAt);
      const since = tally(
        m.counterEvidence.filter((e) => e.at > said).map((e) => ({ ...e, polarity: 1 as const })),
        now
      );
      const flag = since.forContexts >= REVIEW_AFTER_CONTEXTS;
      if (flag !== (m.attributes.review === true)) {
        next = {
          ...next,
          updatedAt: now,
          meta: { ...(next.meta ?? {}), attributes: { ...m.attributes, ...(flag ? { review: true } : { review: false }) } },
        };
      }
    }
    if (next !== n) update.set(n.id, next);
  }
  return { update: [...update.values()].filter((n) => !removed.has(n.id)), remove };
}

function explicitRank(n: MindNode): number {
  const e = metaOf(n).explicitness;
  return e === 'explicit' ? 3 : e === 'confirmed' ? 2 : e === 'stated' ? 1 : 0;
}
