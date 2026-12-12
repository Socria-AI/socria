// lib/memory/evidence.ts
//
// How sure Socria is, worked out from what actually happened — never asserted.
//
// The rule the whole of creative memory rests on: one choice is not a taste. Choosing a serif for one project says
// something about that project. Choosing editorial serifs across unrelated work of their own begins to say something
// about the person. Saying "I prefer serif headlines" says it outright. This file is that progression, as arithmetic
// over evidence a product recorded, so that a stage can always be explained by pointing at the evidence behind it —
// and so that no stage can be reached without it.
//
// Three properties it keeps, each tested (test/memory-core.test.mjs):
//
//   ISOLATION. Evidence is counted per distinct context. Ten selections inside one project are one project's taste.
//   CLIENT WORK IS NOT TASTE. Evidence from work done for a client or a brand never counts toward the person's own
//     preferences; it belongs to that client's memory.
//   PEOPLE CHANGE. Newer opposing evidence from distinct contexts outweighs older support: the preference is marked
//     changed, and consolidation supersedes it (with its history kept) rather than holding them to who they were.
//
// And one asymmetry on purpose: an undo is weak evidence. Undoing an edit is as often "that went wrong" as "I don't
// like that", so a revert alone can never turn a context against something.

import {
  MAX_EVIDENCE, STAGE_RANK, clamp01, oneLine,
  type Evidence, type EvidenceKind, type SourceProduct, type Stage,
} from './types';

/** How much one piece of evidence says, by kind. */
export const EVIDENCE_WEIGHT: Record<EvidenceKind, number> = {
  explicit: 1,
  confirmed: 1,
  corrected: 1,
  stated: 0.9,
  locked: 0.8,
  approved: 0.7,
  critique: 0.7,
  rejected: 0.7,
  selected: 0.6,
  observed: 0.5,
  adjusted: 0.4,
  inferred: 0.35,
  reverted: 0.25,
};

/** Below this a context's judgement is noise (a lone revert sits under it on purpose). */
export const CONTEXT_FLOOR = 0.35;
/** Evidence older than this no longer counts toward a stage. Two years: taste moves, but not monthly. */
export const EVIDENCE_HORIZON_MS = 730 * 86_400_000;
/** Half-life of evidence in the confidence sum. */
export const EVIDENCE_HALF_LIFE_MS = 270 * 86_400_000;

/** Kinds that are the person speaking for themselves: one of these settles a stage on its own. */
const SPOKEN: ReadonlySet<EvidenceKind> = new Set(['explicit', 'confirmed', 'corrected']);

export function cleanEvidence(raw: unknown): Evidence | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  const kind = e.kind as EvidenceKind;
  if (!(kind in EVIDENCE_WEIGHT)) return null;
  const at = typeof e.at === 'number' && Number.isFinite(e.at) && e.at > 0 ? e.at : null;
  if (!at) return null;
  const product = typeof e.product === 'string' && /^[a-z][a-z0-9-]{1,23}$/.test(e.product) ? (e.product as SourceProduct) : 'account';
  const context = typeof e.context === 'string' ? oneLine(e.context, 120) : '';
  const note = typeof e.note === 'string' ? oneLine(e.note, 200) : '';
  const ref = typeof e.ref === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_\-.]{0,119}$/.test(e.ref) ? e.ref : '';
  return {
    kind,
    at,
    product,
    ...(context ? { context } : {}),
    ...(e.client === true ? { client: true } : {}),
    polarity: e.polarity === -1 ? -1 : 1,
    ...(note ? { note } : {}),
    ...(ref ? { ref } : {}),
  };
}

export function cleanEvidenceList(raw: unknown): Evidence[] {
  return Array.isArray(raw) ? raw.map(cleanEvidence).filter((e): e is Evidence => !!e).slice(-MAX_EVIDENCE) : [];
}

/**
 * Add a piece of evidence, bounded.
 *
 * The same kind in the same context within an hour is ONE event (a person clicking twice, a product retrying) and
 * is not added twice. Spoken evidence and anything carrying the person's reason are never the ones dropped when the
 * list is full — they are why the memory reads the way it does.
 */
export function addEvidence(list: readonly Evidence[], e: Evidence, max = MAX_EVIDENCE): Evidence[] {
  const dup = list.some(
    (x) => x.kind === e.kind && (x.context ?? '') === (e.context ?? '') && x.polarity === e.polarity && Math.abs(x.at - e.at) < 3_600_000
  );
  if (dup) return [...list];
  const all = [...list, e].sort((a, b) => a.at - b.at);
  if (all.length <= max) return all;
  const keep = (x: Evidence) => SPOKEN.has(x.kind) || !!x.note;
  const kept = all.filter(keep);
  const plain = all.filter((x) => !keep(x));
  const room = Math.max(0, max - kept.length);
  return [...kept, ...plain.slice(plain.length - room)].sort((a, b) => a.at - b.at).slice(-Math.max(max, kept.length));
}

export interface Tally {
  /** distinct contexts (of the person's own work) whose net judgement is for */
  forContexts: number;
  /** distinct contexts whose net judgement is against */
  againstContexts: number;
  latestFor: number;
  latestAgainst: number;
  /** the person said it in so many words, and has not since said otherwise */
  spoken: 1 | -1 | 0;
  /** evidence that was only about clients' work (kept for that client, not counted here) */
  clientOnly: number;
}

/**
 * Net judgement per distinct context, then counted.
 *
 * A context is a project, a brand or a conversation. Evidence with no context is its own context (it happened once,
 * somewhere), which can establish nothing on its own — the same rule the Mind Graph applies to a sighting with no
 * conversation id.
 */
export function tally(evidence: readonly Evidence[], now: number): Tally {
  const byContext = new Map<string, { net: number; latest: number; latestFor: number; latestAgainst: number }>();
  let spoken: 1 | -1 | 0 = 0;
  let spokenAt = 0;
  let clientOnly = 0;
  let anon = 0;
  for (const e of evidence) {
    if (now - e.at > EVIDENCE_HORIZON_MS) continue;
    if (SPOKEN.has(e.kind) && e.at >= spokenAt) {
      spoken = e.polarity;
      spokenAt = e.at;
    }
    if (e.client) {
      clientOnly++;
      continue;
    }
    const key = e.context || `?${anon++}`;
    const c = byContext.get(key) ?? { net: 0, latest: 0, latestFor: 0, latestAgainst: 0 };
    c.net += EVIDENCE_WEIGHT[e.kind] * e.polarity;
    c.latest = Math.max(c.latest, e.at);
    if (e.polarity > 0) c.latestFor = Math.max(c.latestFor, e.at);
    else c.latestAgainst = Math.max(c.latestAgainst, e.at);
    byContext.set(key, c);
  }
  let forContexts = 0;
  let againstContexts = 0;
  let latestFor = 0;
  let latestAgainst = 0;
  for (const c of byContext.values()) {
    if (c.net >= CONTEXT_FLOOR) {
      forContexts++;
      latestFor = Math.max(latestFor, c.latestFor);
    } else if (c.net <= -CONTEXT_FLOOR) {
      againstContexts++;
      latestAgainst = Math.max(latestAgainst, c.latestAgainst);
    }
  }
  return { forContexts, againstContexts, latestFor, latestAgainst, spoken, clientOnly };
}

export interface StageReading {
  stage: Stage;
  /** newer opposing evidence now outweighs the support: the preference has changed */
  changed: boolean;
  /** a sentence saying why, built only from the tally — never from anything else */
  why: string;
}

/**
 * The stage the evidence supports.
 *
 * Spoken evidence settles it: their latest word in so many words is 'explicit' (for) or a change (against). Otherwise
 * the count of distinct contexts of their OWN work: three or more is established, two is developing, one is a
 * hypothesis if the evidence was a real choice and an observation if it was not. A change is newer opposition from
 * at least as many contexts as the support had — and the support is then not believed, whatever its count.
 */
export function stageOf(evidence: readonly Evidence[], now: number): StageReading {
  const t = tally(evidence, now);
  if (t.spoken === 1) return { stage: 'explicit', changed: false, why: 'you said so yourself' };
  if (t.spoken === -1) return { stage: 'hypothesis', changed: true, why: 'you said otherwise' };
  const changed = t.againstContexts > 0 && t.latestAgainst > t.latestFor && t.againstContexts >= Math.min(t.forContexts, 2);
  if (changed) return { stage: 'hypothesis', changed: true, why: `more recent work went the other way (${plural(t.againstContexts, 'project')})` };
  const strong = evidence.some((e) => !e.client && EVIDENCE_WEIGHT[e.kind] >= 0.6 && e.polarity > 0 && now - e.at <= EVIDENCE_HORIZON_MS);
  if (t.forContexts >= 3) return { stage: 'established', changed: false, why: `seen across ${plural(t.forContexts, 'separate piece')} of your own work` };
  if (t.forContexts === 2) return { stage: 'developing', changed: false, why: 'seen in two separate pieces of your own work' };
  if (t.forContexts === 1 && strong) return { stage: 'hypothesis', changed: false, why: 'seen once, in one piece of work' };
  return { stage: 'observation', changed: false, why: t.clientOnly ? 'seen only in work for clients' : 'noticed once' };
}

/**
 * Confidence, 0..1: independent supporting contexts combine (1 − Π(1 − w)), each weighed down by age; opposing ones
 * subtract. Capped by stage, so a high number can never stand in for evidence the stage does not have.
 */
export function confidenceOf(evidence: readonly Evidence[], now: number): number {
  const reading = stageOf(evidence, now);
  const byContext = new Map<string, number>();
  let anon = 0;
  for (const e of evidence) {
    if (e.client || now - e.at > EVIDENCE_HORIZON_MS) continue;
    const decay = Math.pow(0.5, Math.max(0, now - e.at) / EVIDENCE_HALF_LIFE_MS);
    const key = e.context || `?${anon++}`;
    byContext.set(key, (byContext.get(key) ?? 0) + EVIDENCE_WEIGHT[e.kind] * e.polarity * decay);
  }
  let miss = 1;
  let against = 0;
  for (const v of byContext.values()) {
    if (v > 0) miss *= 1 - Math.min(0.95, v);
    else against += Math.min(0.95, -v);
  }
  const raw = clamp01(1 - miss - against * 0.5);
  const cap: Record<Stage, number> = { observation: 0.3, hypothesis: 0.45, developing: 0.65, established: 0.85, explicit: 0.98 };
  const floor: Partial<Record<Stage, number>> = { explicit: 0.9 };
  return Math.max(floor[reading.stage] ?? 0, Math.min(cap[reading.stage], raw));
}

/** Whether a stage may move from `from` to `to` on inferred evidence alone (never down from explicit). */
export function mayDemote(from: Stage, to: Stage, byPerson: boolean): boolean {
  if (STAGE_RANK[to] >= STAGE_RANK[from]) return true;
  return from !== 'explicit' || byPerson;
}

function plural(n: number, w: string): string {
  return `${n} ${w}${n === 1 ? '' : 's'}`;
}
