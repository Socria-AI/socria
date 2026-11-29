// lib/new-logos/tensions.ts — WHERE REASONING PULLS AGAINST ITSELF, found and said, never resolved for the person.
//
// Two sources, always told apart:
//   • FOUND BY RULE — deterministic, from what the picture holds: two standing claims joined by "goes against"; a
//     possibility favoured although evidence goes against it; a decision against a goal; a conclusion still resting on
//     something ruled out, known to be wrong, or reversed; two figures for the same quantity that disagree.
//   • SUGGESTED — a connection the assistant proposed ("goes against", not established, with its reason), or its
//     assessment that a marked conclusion may no longer hold. A suggestion is an interpretation until the person
//     accepts it; rejected, it is never suggested again (Representation.rejected).
// A tension the person keeps open stays visible as such: unresolved is a legitimate state. Pure.

import { REL_FLOW, graphOf } from './reasoning';
import { clip, itemById, stands, type RepItem, type Representation } from './representation';

export type TensionKind = 'contradiction' | 'evidence-against' | 'favoured-against-evidence' | 'against-goal' | 'rests-on-fallen' | 'inconsistent-values' | 'doubted';
export type Found = 'rule' | 'assistant' | 'person';

export interface Tension {
  /** stable: the same tension keeps its key while it lasts */
  key: string;
  kind: TensionKind;
  a: string;
  b: string;
  found: Found;
  /** the relation it is (for a stated or suggested contradiction) */
  relId?: string;
  kept: boolean;
  /** in words, for the person */
  words: string;
  why?: string;
  /** 3: needs attention; 2: worth a look; 1: ordinary evidence against an open possibility */
  weight: 1 | 2 | 3;
}

export const FOUND_WORD: Record<Found, string> = { rule: 'Found in the picture', assistant: 'Suggested by the assistant', person: 'Said by you' };

const name = (it: RepItem) => `‘${clip(it.text, 50)}’`;
const isEvidence = (it: RepItem) => it.kind === 'observation' || it.kind === 'document' || (it.kind === 'statement' && it.basis === 'sourced');
/** relations through which something leans on another */
const LEANS = new Set(['supports', 'depends_on', 'derives', 'causes', 'leads_to', 'answers', 'part_of', 'explains']);

/** A figure in words ("£6", "42%", "1,200", "3.5k") as a number, or null. */
export function figureOf(s: string | undefined): number | null {
  if (!s) return null;
  const m = /(-?\d[\d,]*(?:\.\d+)?)\s*(k|m|bn)?\b/i.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const mul = m[2]?.toLowerCase() === 'k' ? 1e3 : m[2]?.toLowerCase() === 'm' ? 1e6 : m[2]?.toLowerCase() === 'bn' ? 1e9 : 1;
  return n * mul;
}

const STOP = new Set(['the', 'a', 'an', 'of', 'per', 'our', 'my', 'your', 'their', 'in', 'for', 'to', 'and', 'is', 'are', 'at', 'on', 'by', 'monthly', 'total']);
/** The quantity a label names, normalised ("Monthly price" and "price" are one quantity). */
export function quantityKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w) && !/^\d/.test(w))
    .map((w) => w.replace(/s$/, ''))
    .sort()
    .join(' ');
}

/** The figures the picture states for named quantities: variables' values and fixed measures. */
export function quantitiesOf(rep: Representation): { id: string; key: string; value: number; label: string; variable?: true }[] {
  const out: { id: string; key: string; value: number; label: string; variable?: true }[] = [];
  for (const it of rep.items) {
    if (it.kind === 'variable' && it.prim.type === 'control') {
      const v = rep.variables.find((x) => x.name === (it.prim.type === 'control' ? it.prim.data.variable : ''));
      if (!v) continue;
      for (const label of new Set([v.label || '', it.text || '', v.name])) {
        const key = quantityKey(label);
        if (key) out.push({ id: it.id, key, value: v.value, label: label || v.name, variable: true });
      }
    } else if (it.kind === 'metric' && !it.expr) {
      const value = figureOf(it.value);
      const key = quantityKey(it.text);
      if (value !== null && key) out.push({ id: it.id, key, value, label: it.text });
    }
  }
  return out;
}

export function tensionsOf(rep: Representation): Tension[] {
  const out: Tension[] = [];
  const seen = new Set<string>();
  const push = (t: Tension) => {
    if (seen.has(t.key)) return;
    seen.add(t.key);
    out.push(t);
  };
  for (const r of rep.relations) {
    if (r.kind !== 'contradicts') continue;
    const a = itemById(rep, r.from);
    const b = itemById(rep, r.to);
    if (!a || !b || !stands(a) || !stands(b)) continue;
    const found: Found = r.by === 'person' ? 'person' : 'assistant';
    const base = { a: a.id, b: b.id, found, relId: r.id, kept: !!r.kept, ...(r.why ? { why: r.why } : {}) };
    if (isEvidence(a) && b.kind === 'hypothesis') {
      if (b.status === 'weaker') continue;
      if (b.status === 'stronger') push({ ...base, key: `fav:${r.id}`, kind: 'favoured-against-evidence', words: `${name(b)} is marked more likely, but ${name(a)} goes against it`, weight: 3 });
      else push({ ...base, key: `ev:${r.id}`, kind: 'evidence-against', words: `${name(a)} goes against ${name(b)}`, weight: 1 });
      continue;
    }
    if ((a.kind === 'decision' && b.kind === 'goal') || (a.kind === 'goal' && b.kind === 'decision')) {
      const d = a.kind === 'decision' ? a : b;
      const g = a.kind === 'goal' ? a : b;
      push({ ...base, key: `goal:${r.id}`, kind: 'against-goal', words: `The decision ${name(d)} goes against the goal ${name(g)}`, weight: 3 });
      continue;
    }
    push({ ...base, key: `con:${r.id}`, kind: 'contradiction', words: `${name(a)} and ${name(b)} cannot both hold`, weight: r.status === 'established' || (a.by === 'person' && b.by === 'person') ? 3 : 2 });
  }
  // a conclusion still leaning on something that has fallen
  const g = graphOf(rep);
  for (const it of rep.items) {
    if (!stands(it) || it.kind === 'observation' || it.kind === 'question' || it.kind === 'entity' || it.kind === 'document') continue;
    for (const e of g.in.get(it.id) ?? []) {
      if (!e.rel || !LEANS.has(e.rel) || REL_FLOW[e.rel] === null) continue;
      const base = itemById(rep, e.from);
      if (!base || stands(base)) continue;
      const how = base.kind === 'hypothesis' ? 'ruled out' : base.kind === 'assumption' ? 'marked wrong' : 'reversed';
      push({ key: `fallen:${e.from}>${it.id}`, kind: 'rests-on-fallen', a: it.id, b: base.id, found: 'rule', kept: false, words: `${name(it)} still rests on ${name(base)}, which is ${how}`, weight: it.kind === 'decision' || (it.kind === 'statement' && it.role === 'answer') ? 3 : 2 });
    }
  }
  // two figures for one quantity
  const qs = quantitiesOf(rep);
  for (let i = 0; i < qs.length; i++)
    for (let j = i + 1; j < qs.length; j++) {
      const x = qs[i], y = qs[j];
      if (x.id === y.id || x.key !== y.key || Math.abs(x.value - y.value) <= 1e-9 * Math.max(1, Math.abs(x.value))) continue;
      // two variables of the model are two quantities, each with its own name, however alike their labels (a cone's
      // height and a prism's; "from x" and "to x"): only a figure written in can disagree with one
      if (x.variable && y.variable) continue;
      const [p, q] = x.id < y.id ? [x, y] : [y, x];
      push({ key: `num:${p.id}>${q.id}`, kind: 'inconsistent-values', a: p.id, b: q.id, found: 'rule', kept: false, words: `Two figures for ${clip(p.label, 40).toLowerCase()}: ${p.value} and ${q.value}`, weight: 2 });
    }
  // the assistant's assessment that a marked conclusion may no longer hold
  for (const it of rep.items) {
    if (!it.review?.verdict || it.review.verdict === 'holds') continue;
    const from = it.review.from.find((f) => itemById(rep, f)) ?? it.review.from[0];
    push({ key: `doubt:${it.id}`, kind: 'doubted', a: it.id, b: from, found: 'assistant', kept: false, words: `${name(it)} ${it.review.verdict === 'fails' ? 'probably no longer holds' : 'may no longer hold'}`, ...(it.review.note ? { why: it.review.note } : {}), weight: it.review.verdict === 'fails' ? 3 : 2 });
  }
  return out.sort((x, y) => y.weight - x.weight || x.key.localeCompare(y.key));
}

/** The tensions an item is part of. */
export const tensionsFor = (ts: readonly Tension[], id: string) => ts.filter((t) => t.a === id || t.b === id);
