// lib/new-logos/scenarios.ts — OTHER VERSIONS OF A LINE OF REASONING, without touching the original.
//
// A scenario ("what if we target startups instead of students?") is the original representation with some things
// otherwise: a DELTA — the components, connections and variables it changed, added or took away. Nothing else is
// copied: whatever the scenario has not changed is read from the original, so it inherits later changes there
// (structural sharing). Materialised, it is an ordinary representation, so everything that works on one — the model's
// numbers, reconsider marks, tensions, lenses, tracing — works on a scenario too.
//
// Comparing two versions says what differs: components only in one, components changed (and how), connections, and
// the divergent consequences — numbers the model works out differently, and what is marked to reconsider in one but
// not the other. Bringing findings back is a batch of the person's ordinary operations on the original (so it is
// logged and undone like any change); so is restoring an earlier state.
//
// Pure: no I/O.

import { sanitizeVariable, type Variable } from './primitives';
import { numbersOf } from './reasoning';
import {
  KIND_WORD,
  clip,
  itemById,
  sanitizeItem,
  sanitizeRelation,
  type Origin,
  type RepItem,
  type RepRelation,
  type Representation,
} from './representation';
import type { RepOp } from './representation-ops';

export interface Delta {
  /** a component as it is in the scenario (changed or added), or null (taken away) */
  items: Record<string, RepItem | null>;
  relations: Record<string, RepRelation | null>;
  variables: Record<string, Variable | null>;
}

export interface Scenario {
  /** sc_… */
  id: string;
  /** in the person's words: "Startups instead of students" */
  name: string;
  /** what it supposes, as asked ("we target startups instead of students") */
  assuming?: string;
  at: number;
  by: Origin;
  /** begun from an earlier state (a log entry), or from how things were */
  from?: string;
  delta: Delta;
}

export const SCENARIO_LIMITS = { scenarios: 8, deltaBytes: 160_000, name: 80, assuming: 300 } as const;
export const SCENARIO_ID_RE = /^sc_[a-z0-9]{4,24}$/;
export const EMPTY_DELTA: Delta = { items: {}, relations: {}, variables: {} };
const emptyDelta = (): Delta => ({ items: Object.create(null), relations: Object.create(null), variables: Object.create(null) });

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** A scenario's name from what it supposes: "what if we target startups instead of students" → "We target startups instead of students". */
export function scenarioName(words: string): string {
  const t = clip(
    words
      .replace(/^(?:what (?:if|happens if|would happen if)|suppose|imagine|explore(?: what happens if| what if| a world where| an alternative where)?|create (?:another|a|an) (?:scenario|version|alternative)(?: where| in which)?|in a world where)\s+/i, '')
      .replace(/[?.!]+$/, ''),
    SCENARIO_LIMITS.name
  );
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Another scenario';
}

export function newScenarioId(taken: readonly Scenario[]): string {
  for (;;) {
    const id = `sc_${Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, '0').padEnd(6, '0')}`;
    if (!taken.some((s) => s.id === id)) return id;
  }
}

// ── materialising and differencing ───────────────────────────────────

/** The scenario as a representation: the original with the delta applied. */
export function materialise(base: Representation, sc: Pick<Scenario, 'delta'> | null | undefined): Representation {
  if (!sc) return base;
  const d = sc.delta;
  const items: RepItem[] = [];
  for (const it of base.items) {
    if (own(d.items, it.id)) {
      const x = d.items[it.id];
      if (x) items.push(x);
    } else items.push(it);
  }
  for (const [id, x] of Object.entries(d.items)) if (x && !base.items.some((i) => i.id === id)) items.push(x);
  const ids = new Set(items.map((i) => i.id));
  const relations: RepRelation[] = [];
  for (const r of base.relations) {
    if (own(d.relations, r.id)) {
      const x = d.relations[r.id];
      if (x) relations.push(x);
    } else relations.push(r);
  }
  for (const [id, x] of Object.entries(d.relations)) if (x && !base.relations.some((r) => r.id === id)) relations.push(x);
  const variables: Variable[] = [];
  for (const v of base.variables) {
    if (own(d.variables, v.name)) {
      const x = d.variables[v.name];
      if (x) variables.push(x);
    } else variables.push(v);
  }
  for (const [name, x] of Object.entries(d.variables)) if (x && !base.variables.some((v) => v.name === name)) variables.push(x);
  return { ...base, items, relations: relations.filter((r) => ids.has(r.from) && ids.has(r.to)), variables };
}

/** What a version holds that the original does not: the delta from `base` to `version`. */
export function deltaOf(base: Representation, version: Representation): Delta {
  const d = emptyDelta();
  const bItems = new Map(base.items.map((i) => [i.id, i]));
  const vIds = new Set(version.items.map((i) => i.id));
  for (const it of version.items) if (!same(bItems.get(it.id), it)) d.items[it.id] = it;
  for (const it of base.items) if (!vIds.has(it.id)) d.items[it.id] = null;
  const bRel = new Map(base.relations.map((r) => [r.id, r]));
  const vRel = new Set(version.relations.map((r) => r.id));
  for (const r of version.relations) if (!same(bRel.get(r.id), r)) d.relations[r.id] = r;
  for (const r of base.relations) if (!vRel.has(r.id)) d.relations[r.id] = null;
  const bVar = new Map(base.variables.map((v) => [v.name, v]));
  const vVar = new Set(version.variables.map((v) => v.name));
  for (const v of version.variables) if (!same(bVar.get(v.name), v)) d.variables[v.name] = v;
  for (const v of base.variables) if (!vVar.has(v.name)) d.variables[v.name] = null;
  return d;
}

export const deltaSize = (d: Delta) => Object.keys(d.items).length + Object.keys(d.relations).length + Object.keys(d.variables).length;

/** Scenarios read back, checked: anything unusable left out. */
export function sanitizeScenarios(raw: unknown): Scenario[] {
  if (!Array.isArray(raw)) return [];
  const out: Scenario[] = [];
  for (const s of raw) {
    const o = obj(s);
    if (!o || typeof o.id !== 'string' || !SCENARIO_ID_RE.test(o.id) || out.some((x) => x.id === o.id)) continue;
    const dr = obj(o.delta) ?? {};
    const d = emptyDelta();
    const items = obj(dr.items) ?? {};
    for (const [id, v] of Object.entries(items)) {
      if (v === null) d.items[id] = null;
      else {
        const it = sanitizeItem(v);
        if (it && it.id === id) d.items[id] = it;
      }
    }
    const rels = obj(dr.relations) ?? {};
    for (const [id, v] of Object.entries(rels)) {
      if (v === null) d.relations[id] = null;
      else {
        const ro = obj(v);
        const r = ro && typeof ro.from === 'string' && typeof ro.to === 'string' ? sanitizeRelation(ro, new Set([ro.from, ro.to])) : null;
        if (r && r.id === id) d.relations[id] = r;
      }
    }
    const vars = obj(dr.variables) ?? {};
    for (const [name, v] of Object.entries(vars)) {
      if (v === null) d.variables[name] = null;
      else {
        const x = sanitizeVariable(v);
        if (x && x.name === name) d.variables[name] = x;
      }
    }
    const name = clip(o.name, SCENARIO_LIMITS.name) || 'Another scenario';
    const assuming = clip(o.assuming, SCENARIO_LIMITS.assuming);
    out.push({
      id: o.id,
      name,
      ...(assuming ? { assuming } : {}),
      at: typeof o.at === 'number' && Number.isFinite(o.at) ? Math.round(o.at) : 0,
      by: o.by === 'ai' ? 'ai' : 'person',
      ...(typeof o.from === 'string' && /^[a-z0-9]{1,40}$/.test(o.from) ? { from: o.from } : {}),
      delta: d,
    });
    if (out.length >= SCENARIO_LIMITS.scenarios) break;
  }
  return out;
}

// ── comparing two versions ───────────────────────────────────────────

export type ChangeKind = 'words' | 'standing' | 'answer' | 'value' | 'model' | 'other';

export interface Comparison {
  /** only in the second */
  added: string[];
  /** only in the first */
  removed: string[];
  /** in both, otherwise */
  changed: { id: string; how: ChangeKind[]; before: RepItem; after: RepItem }[];
  relationsAdded: RepRelation[];
  relationsRemoved: RepRelation[];
  /** numbers the model works out differently */
  numbers: { id: string; a: number; b: number }[];
  /** marked to reconsider in one and not the other */
  marked: { id: string; in: 'a' | 'b' }[];
  /** nothing differs */
  same: boolean;
}

function howChanged(a: RepItem, b: RepItem): ChangeKind[] {
  const out: ChangeKind[] = [];
  if (a.text !== b.text) out.push('words');
  if ('status' in a && 'status' in b && a.status !== b.status) out.push('standing');
  if (a.kind === 'unknown' && b.kind === 'unknown' && a.answer !== b.answer) out.push('answer');
  if (a.kind === 'metric' && b.kind === 'metric' && (a.value !== b.value || a.expr !== b.expr)) out.push('value');
  if ('prim' in a && 'prim' in b && !same(a.prim, b.prim)) out.push('model');
  if (!out.length && !same({ ...a, review: undefined, at: 0, edited: 0, was: undefined }, { ...b, review: undefined, at: 0, edited: 0, was: undefined })) out.push('other');
  return out;
}

/** How version `b` differs from version `a`, consequences included. */
export function compareReps(a: Representation, b: Representation): Comparison {
  const am = new Map(a.items.map((i) => [i.id, i]));
  const bm = new Map(b.items.map((i) => [i.id, i]));
  const out: Comparison = { added: [], removed: [], changed: [], relationsAdded: [], relationsRemoved: [], numbers: [], marked: [], same: true };
  for (const it of b.items) if (!am.has(it.id)) out.added.push(it.id);
  for (const it of a.items) if (!bm.has(it.id)) out.removed.push(it.id);
  for (const it of b.items) {
    const was = am.get(it.id);
    if (!was) continue;
    const how = howChanged(was, it);
    if (how.length) out.changed.push({ id: it.id, how, before: was, after: it });
    if (!!was.review !== !!it.review) out.marked.push({ id: it.id, in: it.review ? 'b' : 'a' });
  }
  const ar = new Map(a.relations.map((r) => [r.id, r]));
  const br = new Map(b.relations.map((r) => [r.id, r]));
  for (const r of b.relations) if (!ar.has(r.id) || !same(ar.get(r.id), r)) out.relationsAdded.push(r);
  for (const r of a.relations) if (!br.has(r.id)) out.relationsRemoved.push(r);
  const na = numbersOf(a);
  const nb = numbersOf(b);
  for (const id of Object.keys(nb)) if (Number.isFinite(na[id]) && Math.abs(na[id] - nb[id]) > 1e-9 * Math.max(1, Math.abs(na[id]))) out.numbers.push({ id, a: na[id], b: nb[id] });
  out.same = !out.added.length && !out.removed.length && !out.changed.length && !out.relationsAdded.length && !out.relationsRemoved.length && !out.numbers.length;
  return out;
}

/** A comparison in a sentence. */
export function comparisonWords(c: Comparison, b: Representation, names: { a: string; b: string }): string {
  if (c.same) return `${names.b} is the same as ${names.a}.`;
  const parts: string[] = [];
  if (c.changed.length) parts.push(`${c.changed.length} changed`);
  if (c.added.length) parts.push(`${c.added.length} only in ${names.b.toLowerCase()}`);
  if (c.removed.length) parts.push(`${c.removed.length} only in ${names.a.toLowerCase()}`);
  if (c.numbers.length) parts.push(`${c.numbers.length} number${c.numbers.length === 1 ? '' : 's'} worked out differently`);
  if (c.marked.length) parts.push(`${c.marked.length} marked to reconsider in one only`);
  const first = c.numbers[0];
  const it = first ? itemById(b, first.id) : undefined;
  return `${parts.join(', ')}${it ? ` (${clip(it.text || KIND_WORD[it.kind], 30)}: ${fmt(first.a)} and ${fmt(first.b)})` : ''}.`;
}
const fmt = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-GB') : String(Math.round(n * 1000) / 1000));

// ── bringing a version's findings into another, and restoring ────────

/**
 * The person's operations that make `target` hold, for these components, what `source` holds: changed or added
 * components put as they are there, taken away ones removed, their connections made or taken away, their variables'
 * values set. With no ids, everything that differs.
 */
export function bringOps(target: Representation, source: Representation, ids?: readonly string[]): RepOp[] {
  const c = compareReps(target, source);
  const want = ids?.length ? new Set(ids) : null;
  const pick = (id: string) => !want || want.has(id);
  const ops: RepOp[] = [];
  const moved = new Set<string>();
  for (const id of [...c.added, ...c.changed.map((x) => x.id)]) {
    if (!pick(id)) continue;
    const it = itemById(source, id);
    if (!it) continue;
    ops.push({ op: 'put', item: it as unknown as Record<string, unknown> });
    moved.add(id);
  }
  for (const id of c.removed) if (pick(id)) (ops.push({ op: 'remove', id }), moved.add(id));
  // a variable's value lives in the model's scope, not in its control: compared, and set, on its own
  for (const it of source.items) {
    if (it.kind !== 'variable' || it.prim.type !== 'control' || !pick(it.id)) continue;
    const name = it.prim.data.variable;
    const sv = source.variables.find((v) => v.name === name);
    const tv = target.variables.find((v) => v.name === name);
    if (!sv || same(sv, tv)) continue;
    ops.push({ op: 'model', ops: [tv ? { op: 'var.update', name, patch: { value: sv.value, min: sv.min, max: sv.max, ...(sv.step ? { step: sv.step } : {}) } } : { op: 'var.add', variable: sv as unknown as Record<string, unknown> }] } as RepOp);
    moved.add(it.id);
  }
  const touches = (r: RepRelation) => moved.has(r.from) || moved.has(r.to) || (want ? want.has(r.from) || want.has(r.to) : true);
  for (const r of c.relationsAdded) if (touches(r)) ops.push({ op: 'relate', from: r.from, to: r.to, kind: r.kind, status: r.status, ...(r.label ? { label: r.label } : {}) });
  for (const r of c.relationsRemoved) if (touches(r)) ops.push({ op: 'unrelate', from: r.from, to: r.to, kind: r.kind });
  return ops;
}

/** The operations that restore `current` to an earlier state, whole. */
export const restoreOps = (current: Representation, earlier: Representation): RepOp[] => bringOps(current, earlier);
