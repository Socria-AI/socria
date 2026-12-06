// lib/new-logos/reasoning.ts — REASONING AS A LIVING SYSTEM: what rests on what, and what a change reaches.
//
// A representation's relations say what its components mean to each other; read with a direction, they also say
// which components DEPEND on which. A change travels along those dependencies in three different ways, and they are
// never confused:
//
//   computational  the model's own references (a variable read by an equation, an equation read by a measure or a
//                  plot): recalculated at once, exactly — there is nothing to judge;
//   semantic       a conclusion, assumption or decision that rests on what changed (depends on it, follows from it,
//                  answers it, was derived from it): it MAY no longer hold, so it is marked to be reconsidered — never
//                  rewritten;
//   evidential     a claim whose evidence changed (an observation that supports or goes against it, a passage it
//                  cites, an open question about it answered): its standing is to be reassessed.
//
// Everything here is deterministic and pure: the graph, walking it up (foundations) and down (consequences), where a
// component comes from (provenance), what a change would reach before it is made (impact, with the model's numbers
// worked out both ways), the reconsider marks a batch leaves (propagation), how much each component matters at a
// glance (for semantic zoom), and the context a selection gives the intelligence layer. The intelligence layer is
// asked only where judgement is needed (whether a marked conclusion still holds, whether two claims are in tension).

import { evalIn, evaluateScope, linksOf, namesUsed, type Scope } from './compose';
import {
  KIND_WORD,
  REL_WORD,
  clip,
  compositionOf,
  isModelKind,
  itemById,
  stands,
  standingWords,
  type ItemOf,
  type ModelKind,
  type Origin,
  type RelKind,
  type RelStatus,
  type RepItem,
  type RepKind,
  type RepRelation,
  type Representation,
  type Review,
} from './representation';

// ── the graph ────────────────────────────────────────────────────────

export type Flow = 'computational' | 'semantic' | 'evidential';
export const FLOW_WORD: Record<Flow, string> = { computational: 'Calculated from it', semantic: 'Rests on it', evidential: 'Evidence for or against it' };

/** One dependency: a change to `from` reaches `to`. */
export interface Edge {
  from: string;
  to: string;
  flow: Flow;
  /** the relation it comes from (absent for the model's own references) */
  rel?: RelKind;
  relId?: string;
  status?: RelStatus;
  /** the shared name a computational dependency goes through */
  via?: string;
}

/**
 * Which way a relation carries influence, and how. `forward`: a change to its `from` reaches its `to`; otherwise the
 * other way. `relates` says only that two things belong together: it carries nothing.
 */
export const REL_FLOW: Record<RelKind, { flow: Flow; forward: boolean } | null> = {
  supports: { flow: 'evidential', forward: true },
  contradicts: { flow: 'evidential', forward: true },
  // a possibility that would explain an observation: the observation is evidence for it
  explains: { flow: 'evidential', forward: false },
  causes: { flow: 'semantic', forward: true },
  leads_to: { flow: 'semantic', forward: true },
  part_of: { flow: 'semantic', forward: true },
  // an answer rests on the question it answers
  answers: { flow: 'semantic', forward: false },
  depends_on: { flow: 'semantic', forward: false },
  derives: { flow: 'semantic', forward: false },
  references: { flow: 'semantic', forward: false },
  // an open question about something: its answer bears on it
  about: { flow: 'evidential', forward: true },
  relates: null,
};

/** The dependency a relation makes, if any. */
export function edgeOfRelation(r: RepRelation): Edge | null {
  const f = REL_FLOW[r.kind];
  if (!f) return null;
  return { from: f.forward ? r.from : r.to, to: f.forward ? r.to : r.from, flow: f.flow, rel: r.kind, relId: r.id, status: r.status };
}

/** The model's own dependencies between its components, and the measures worked out from them. */
export function computationalEdges(rep: Representation): Edge[] {
  const comp = compositionOf(rep);
  const out: Edge[] = [];
  const ids = new Set(rep.items.map((i) => i.id));
  for (const l of linksOf(comp)) if (l.kind !== 'annotates' && ids.has(l.from) && ids.has(l.to)) out.push({ from: l.from, to: l.to, flow: 'computational', ...(l.via ? { via: l.via } : {}) });
  // measures that are worked out (`expr`) read the model's names too
  const providers = new Map<string, string[]>();
  for (const p of comp.primitives) {
    if (p.type === 'control' && p.data.variable) providers.set(p.data.variable, [...(providers.get(p.data.variable) ?? []), p.id]);
    if (p.type === 'equation' && p.data.name) providers.set(p.data.name, [...(providers.get(p.data.name) ?? []), p.id]);
  }
  for (const it of rep.items) {
    if (it.kind !== 'metric' || !it.expr) continue;
    const names = namesUsed({ id: it.id, type: 'equation', label: '', x: 0, y: 0, w: 0, h: 0, data: { name: '', params: [], expr: it.expr } } as never);
    for (const n of names) for (const from of providers.get(n) ?? []) out.push({ from, to: it.id, flow: 'computational', via: n });
  }
  return out;
}

export interface Graph {
  edges: Edge[];
  out: Map<string, Edge[]>;
  in: Map<string, Edge[]>;
}

export function graphOf(rep: Representation): Graph {
  const edges: Edge[] = [];
  const seen = new Set<string>();
  const push = (e: Edge) => {
    const k = `${e.from}>${e.to}>${e.flow}>${e.rel ?? e.via ?? ''}`;
    if (e.from === e.to || seen.has(k)) return;
    seen.add(k);
    edges.push(e);
  };
  for (const r of rep.relations) {
    const e = edgeOfRelation(r);
    if (e) push(e);
  }
  for (const e of computationalEdges(rep)) push(e);
  const out = new Map<string, Edge[]>();
  const inn = new Map<string, Edge[]>();
  for (const e of edges) {
    out.set(e.from, [...(out.get(e.from) ?? []), e]);
    inn.set(e.to, [...(inn.get(e.to) ?? []), e]);
  }
  return { edges, out, in: inn };
}

/** How a component was reached from where a walk began. */
export interface Reach {
  depth: number;
  /** the edge it was first reached by */
  via: Edge;
  /** the components on the way, from the start to it */
  path: string[];
  /** the kinds of dependency on the way */
  flows: Flow[];
}

/**
 * Walk the graph from some components, down (what depends on them: consequences) or up (what they depend on:
 * foundations), breadth first, so each component is reached by its shortest path. The starting components are not in
 * the result.
 */
export function walk(g: Graph, start: readonly string[], dir: 'down' | 'up', opts: { flows?: readonly Flow[]; maxDepth?: number } = {}): Map<string, Reach> {
  const reached = new Map<string, Reach>();
  const starts = new Set(start);
  const queue: { id: string; depth: number; path: string[]; flows: Flow[] }[] = start.map((id) => ({ id, depth: 0, path: [id], flows: [] }));
  const max = opts.maxDepth ?? 12;
  while (queue.length) {
    const at = queue.shift()!;
    if (at.depth >= max) continue;
    for (const e of (dir === 'down' ? g.out.get(at.id) : g.in.get(at.id)) ?? []) {
      if (opts.flows && !opts.flows.includes(e.flow)) continue;
      const next = dir === 'down' ? e.to : e.from;
      if (starts.has(next) || reached.has(next)) continue;
      const r: Reach = { depth: at.depth + 1, via: e, path: [...at.path, next], flows: [...at.flows, e.flow] };
      reached.set(next, r);
      queue.push({ id: next, depth: r.depth, path: r.path, flows: r.flows });
    }
  }
  return reached;
}

export const downstream = (rep: Representation, ids: readonly string[], opts?: { flows?: readonly Flow[]; maxDepth?: number }) => walk(graphOf(rep), ids, 'down', opts);
export const upstream = (rep: Representation, ids: readonly string[], opts?: { flows?: readonly Flow[]; maxDepth?: number }) => walk(graphOf(rep), ids, 'up', opts);

/** Everything joined to these by any relation or dependency, either way (the starting components included). */
export function connected(rep: Representation, ids: readonly string[]): Set<string> {
  const adj = new Map<string, Set<string>>();
  const join = (a: string, b: string) => {
    adj.set(a, (adj.get(a) ?? new Set()).add(b));
    adj.set(b, (adj.get(b) ?? new Set()).add(a));
  };
  for (const r of rep.relations) join(r.from, r.to);
  for (const e of computationalEdges(rep)) join(e.from, e.to);
  const out = new Set(ids.filter((id) => itemById(rep, id)));
  const queue = [...out];
  while (queue.length) for (const n of adj.get(queue.shift()!) ?? []) if (!out.has(n)) (out.add(n), queue.push(n));
  return out;
}

/** A conclusion's foundations (up) and an assumption's consequences (down), layer by layer, with the edges on the way. */
export interface Trace {
  id: string;
  foundations: Map<string, Reach>;
  consequences: Map<string, Reach>;
  /** the relations on the traced paths (ids), and the model's links (`from>to`) */
  edges: Set<string>;
}

export function traceOf(rep: Representation, id: string, opts: { maxDepth?: number } = {}): Trace {
  const g = graphOf(rep);
  const foundations = walk(g, [id], 'up', opts);
  const consequences = walk(g, [id], 'down', opts);
  const edges = new Set<string>();
  for (const r of [...foundations.values(), ...consequences.values()]) edges.add(r.via.relId ?? `${r.via.from}>${r.via.to}`);
  return { id, foundations, consequences, edges };
}

/** Layers of a walk: depth 1 first. */
export function layers(reach: Map<string, Reach>): string[][] {
  const out: string[][] = [];
  for (const [id, r] of reach) (out[r.depth - 1] ??= []).push(id);
  return out.filter(Boolean);
}

// ── where a component comes from ─────────────────────────────────────

export type Provenance = 'person' | 'source' | 'calculated' | 'assistant';
export const PROVENANCE_WORD: Record<Provenance, string> = { person: 'Yours', source: 'From a source', calculated: 'Calculated', assistant: 'The assistant’s interpretation' };

/**
 * Who or what a component's content comes from: the person's own words, a document, an exact calculation, or the
 * assistant's interpretation. A worked-out measure or an equation's result is calculated whoever wrote it; anything
 * resting on a cited passage is from a source; otherwise it is whoever made it.
 */
export function originOf(it: RepItem): Provenance {
  if (it.kind === 'equation' || it.kind === 'plot' || (it.kind === 'metric' && it.expr)) return 'calculated';
  if (it.kind === 'matrix' && it.prim.type === 'table' && it.prim.data.columns.some((c) => c.kind === 'formula')) return 'calculated';
  if (it.kind === 'document' || (it.kind === 'observation' && it.from === 'source') || (it.kind === 'statement' && it.basis === 'sourced') || it.cites?.length) return 'source';
  return it.by === 'person' ? 'person' : 'assistant';
}

/** A component's history in words: who made it, who changed it, and its earlier wordings (newest last). */
export function historyOf(it: RepItem): { made: Origin; at: number; edited?: number; was: { at: number; by: Origin; text: string }[] } {
  return { made: it.was?.[0]?.by ?? it.by, at: it.at, ...(it.edited ? { edited: it.edited } : {}), was: it.was ?? [] };
}

// ── values the model works out ───────────────────────────────────────

/** Each component's number, when it has one: a variable's value, an equation's result, a worked-out measure. */
export function numbersOf(rep: Representation, scope: Scope = evaluateScope(compositionOf(rep))): Record<string, number> {
  const out: Record<string, number> = Object.create(null);
  for (const it of rep.items) {
    if (it.kind === 'variable' && it.prim.type === 'control') {
      const v = scope.values[it.prim.data.variable];
      if (Number.isFinite(v)) out[it.id] = v;
    } else if (it.kind === 'equation' && it.prim.type === 'equation' && !it.prim.data.params.length) {
      const v = scope.results[it.id];
      if (Number.isFinite(v)) out[it.id] = v;
    } else if (it.kind === 'metric' && it.expr) {
      const v = evalIn(scope, it.expr).value;
      if (Number.isFinite(v)) out[it.id] = v;
    }
  }
  return out;
}

/** The representation with some variables set otherwise (for a preview: nothing is saved). */
export function withValues(rep: Representation, values: Record<string, number>): Representation {
  return { ...rep, variables: rep.variables.map((v) => (Object.prototype.hasOwnProperty.call(values, v.name) && Number.isFinite(values[v.name]) ? { ...v, value: values[v.name] } : v)) };
}

// ── what a change reaches ────────────────────────────────────────────

export type Certainty = 'computed' | 'may change' | 'evidence changes';
export const CERTAINTY_WORD: Record<Certainty, string> = { computed: 'Recalculated exactly', 'may change': 'May be affected', 'evidence changes': 'Its evidence changes' };

export interface Impact {
  /** what is being changed */
  changed: string[];
  /** reached in one step, and further on */
  direct: string[];
  indirect: string[];
  /** reached, by kind of consequence */
  assumptions: string[];
  conclusions: string[];
  /** open questions and questions the change bears on: what would need resolving again */
  questions: string[];
  decisions: string[];
  /** not reached at all */
  unaffected: string[];
  /** how sure each consequence is: exact recalculation, or something that may be affected */
  certainty: Record<string, Certainty>;
  /** with new values for variables: each number before and after (exact) */
  numbers: { id: string; before: number; after: number }[];
  reach: Map<string, Reach>;
}

const CONCLUSION_KINDS = new Set<RepKind>(['statement', 'hypothesis', 'metric', 'caveat', 'sequence', 'timeline']);

/**
 * What changing these components would reach, before anything is changed. Consequences through the model are exact
 * (and, given new values for variables, worked out both ways); everything else is what MAY be affected — never stated
 * as what will happen.
 */
export function impactOf(rep: Representation, ids: readonly string[], opts: { values?: Record<string, number> } = {}): Impact {
  const g = graphOf(rep);
  const changed = ids.filter((id) => itemById(rep, id));
  const reach = walk(g, changed, 'down');
  const out: Impact = { changed, direct: [], indirect: [], assumptions: [], conclusions: [], questions: [], decisions: [], unaffected: [], certainty: {}, numbers: [], reach };
  for (const [id, r] of reach) {
    const it = itemById(rep, id);
    if (!it) continue;
    (r.depth === 1 ? out.direct : out.indirect).push(id);
    out.certainty[id] = r.flows.every((f) => f === 'computational') ? 'computed' : r.flows.includes('evidential') && !r.flows.includes('semantic') ? 'evidence changes' : 'may change';
    if (it.kind === 'assumption') out.assumptions.push(id);
    else if (it.kind === 'decision') out.decisions.push(id);
    else if (it.kind === 'unknown' || it.kind === 'question') out.questions.push(id);
    else if (CONCLUSION_KINDS.has(it.kind)) out.conclusions.push(id);
  }
  // open questions about anything reached (or changed) that are not already reached: they bear on it again
  const touched = new Set([...changed, ...reach.keys()]);
  for (const r of rep.relations) {
    const ends = [r.from, r.to];
    if (!ends.some((e) => touched.has(e))) continue;
    for (const e of ends) {
      const it = itemById(rep, e);
      if (it?.kind === 'unknown' && !touched.has(e) && !out.questions.includes(e)) out.questions.push(e);
    }
  }
  const reachedOrQ = new Set([...touched, ...out.questions]);
  out.unaffected = rep.items.filter((i) => !reachedOrQ.has(i.id)).map((i) => i.id);
  if (opts.values && Object.keys(opts.values).length) {
    const before = numbersOf(rep);
    const after = numbersOf(withValues(rep, opts.values));
    for (const id of Object.keys(after)) if (Number.isFinite(before[id]) && Math.abs(after[id] - before[id]) > 1e-12 * Math.max(1, Math.abs(before[id]))) out.numbers.push({ id, before: before[id], after: after[id] });
  }
  return out;
}

// ── marking what is to be reconsidered ───────────────────────────────

/** Kinds that hold reasoning a change can unsettle (facts, frames and the model itself are not marked). */
export const RECONSIDERED = new Set<RepKind>(['statement', 'hypothesis', 'assumption', 'decision', 'goal', 'caveat', 'sequence', 'timeline', 'metric']);

/** What an item says, without its presentation or its history: a change here is a change of substance. */
function substance(it: RepItem): string {
  const o = { ...it } as Record<string, unknown>;
  // presentation and allocation are not substance: folding a component away reaches nothing
  for (const k of ['review', 'view', 'kept', 'edited', 'was', 'at', 'detail', 'turn', 'by', 'linked', 'alloc']) delete o[k];
  return JSON.stringify(o);
}
export const substantiallyChanged = (before: RepItem, after: RepItem) => substance(before) !== substance(after);

/**
 * The reconsider marks a batch leaves. Compares the state before and after: a component that changed in substance
 * (or was removed) reaches the components that directly rest on it, and evidence connected, taken away or re-weighed
 * reaches the claim it bears on;
 * a change to the model's numbers reaches, through the calculation, the reasoning that rests on the result. Those are
 * marked — once, with what reached them — unless the batch itself changed them. The assistant's batches mark only what
 * the person made (the assistant revises its own reasoning in its turn; the person's is theirs to reconsider). The
 * marks are the batch's: undoing it takes them away with the rest.
 */
export function propagate(before: Representation, after: Representation, ctx: { by: Origin; at: number }): Representation {
  const bMap = new Map(before.items.map((i) => [i.id, i]));
  const aMap = new Map(after.items.map((i) => [i.id, i]));
  const changedNow = new Set<string>();
  const sources: string[] = [];
  for (const a of after.items) {
    const b = bMap.get(a.id);
    if (!b) changedNow.add(a.id);
    else if (substantiallyChanged(b, a)) {
      changedNow.add(a.id);
      sources.push(a.id);
    }
  }
  const marks = new Map<string, { from: Set<string>; flow: Review['flow'] }>();
  const mark = (id: string, from: string, flow: Review['flow']) => {
    const m = marks.get(id) ?? { from: new Set<string>(), flow };
    m.from.add(from);
    // evidence outranks a semantic reach, and both outrank a numeric one, when more than one reaches it
    if (flow === 'evidential' || (flow === 'semantic' && m.flow === 'computational')) m.flow = flow;
    marks.set(id, m);
  };
  const gAfter = graphOf(after);
  // through the model: everything recalculated from a source, then one step out into the reasoning resting on it
  const followModel = (src: string) => {
    const calc = walk(gAfter, [src], 'down', { flows: ['computational'] });
    for (const id of [src, ...calc.keys()]) for (const e of gAfter.out.get(id) ?? []) if (e.flow !== 'computational') mark(e.to, src, 'computational');
  };
  for (const src of sources) {
    const it = aMap.get(src)!;
    if (isModelKind(it.kind) || it.kind === 'metric') followModel(src);
    for (const e of gAfter.out.get(src) ?? []) if (e.flow !== 'computational') mark(e.to, src, e.flow);
  }
  // a variable's value is the model's, not its item's: a change there is followed through the calculation
  const vb = new Map(before.variables.map((v) => [v.name, v]));
  for (const v of after.variables) {
    const old = vb.get(v.name);
    if (old && old.value !== v.value)
      for (const it of after.items) if (it.kind === 'variable' && it.prim.type === 'control' && it.prim.data.variable === v.name) followModel(it.id);
  }
  // removed: what rested on it (as it was)
  const gBefore = graphOf(before);
  for (const b of before.items) if (!aMap.has(b.id)) for (const e of gBefore.out.get(b.id) ?? []) if (e.flow !== 'computational') mark(e.to, b.id, e.flow);
  // relations made, taken away, or re-weighed
  const bRel = new Map(before.relations.map((r) => [r.id, r]));
  const aRel = new Map(after.relations.map((r) => [r.id, r]));
  const relChanged: RepRelation[] = [];
  for (const [id, r] of aRel) {
    const was = bRel.get(id);
    if (!was || was.status !== r.status) relChanged.push(r);
  }
  for (const [id, r] of bRel) if (!aRel.has(id)) relChanged.push(r);
  // only evidence changes a claim's footing by being connected: saying that one thing rests on another changes neither
  for (const r of relChanged) {
    const e = edgeOfRelation(r);
    if (e && e.flow === 'evidential') mark(e.to, e.from, e.flow);
  }
  if (!marks.size) return after;
  let items = after.items;
  let touched = false;
  for (const [id, m] of marks) {
    const it = aMap.get(id);
    if (!it || changedNow.has(id) || !RECONSIDERED.has(it.kind)) continue;
    // a measure the model works out is never stale: it is worked out again (one written in as a number can be)
    if (it.kind === 'metric' && it.expr && !it.value) continue;
    if (ctx.by === 'ai' && it.by !== 'person') continue;
    const from = [...new Set([...(it.review?.from ?? []), ...m.from])].filter((x) => x !== id).slice(-8);
    if (!from.length) continue;
    const review: Review = { at: ctx.at, from, flow: it.review && it.review.flow === 'evidential' ? 'evidential' : m.flow };
    if (!touched) {
      items = [...items];
      touched = true;
    }
    items[items.findIndex((x) => x.id === id)] = { ...it, review };
  }
  return touched ? { ...after, items } : after;
}

// ── how much each component matters at a glance (semantic zoom) ──────

/**
 * 3: what the reasoning is for and where it has got to (the questions, answers, goals, decisions); 2: what carries
 * it (possibilities favoured, assumptions, measures, what is unresolved, what is marked or in tension); 1: the rest;
 * 0: what only supports something else. Deterministic: the same picture always ranks the same way, so zooming out
 * thins it predictably and nothing moves.
 */
export function importanceOf(rep: Representation): Map<string, number> {
  const out = new Map<string, number>();
  const g = graphOf(rep);
  const tension = new Set(rep.relations.filter((r) => r.kind === 'contradicts').flatMap((r) => [r.from, r.to]));
  const lastQuestion = [...rep.items].reverse().find((i) => i.kind === 'question')?.id;
  for (const it of rep.items) {
    let n = 1;
    if (it.kind === 'question') n = it.id === lastQuestion ? 3 : 2;
    else if (it.kind === 'goal' || it.kind === 'decision') n = 3;
    else if (it.kind === 'statement') n = it.role === 'answer' ? 3 : it.role === 'support' ? 2 : 1;
    else if (it.kind === 'hypothesis') n = it.status === 'stronger' ? 2 : it.status === 'ruled_out' ? 0 : 1;
    else if (it.kind === 'assumption' || it.kind === 'metric') n = 2;
    else if (it.kind === 'unknown') n = it.answer ? 1 : 2;
    else if (it.kind === 'caveat') n = it.weight === 'important' ? 2 : 1;
    else if (it.kind === 'entity') n = 1;
    else if (it.kind === 'variable' || it.kind === 'plot') n = 2;
    if (it.review || tension.has(it.id)) n = Math.max(n, 2);
    // many things rest on it: it carries the reasoning
    if ((g.out.get(it.id)?.length ?? 0) >= 3) n = Math.max(n, 2);
    out.set(it.id, n);
  }
  return out;
}

// ── the context a selection gives the intelligence layer ─────────────

/**
 * What selected components mean, for the intelligence layer: each with its kind, standing, provenance, words and
 * reasoning; the model's numbers; how the selected relate to each other and, one step out, to the rest; and the
 * documents they cite (so the passages can be drawn). Never a picture of the screen.
 */
export function contextOf(rep: Representation, ids: readonly string[], numbers: Record<string, number> = numbersOf(rep)): { lines: string[]; sourceIds: string[] } {
  const sel = ids.map((id) => itemById(rep, id)).filter((x): x is RepItem => !!x);
  const inSel = new Set(sel.map((i) => i.id));
  const lines: string[] = [];
  const sourceIds = new Set<string>();
  for (const it of sel) {
    const st = standingWords(it);
    const num = Number.isFinite(numbers[it.id]) ? ` = ${numbers[it.id]}` : '';
    lines.push(`${it.id} · ${KIND_WORD[it.kind].toLowerCase()}${st ? ` (${st.toLowerCase()})` : ''} · ${PROVENANCE_WORD[originOf(it)].toLowerCase()} · ${clip(it.text, 220)}${num}${it.review ? ' · marked to reconsider' : ''}`);
    if (it.detail) lines.push(`  reasoning: ${clip(it.detail, 260)}`);
    if (it.kind === 'unknown' && it.answer) lines.push(`  answered: ${clip(it.answer, 200)}`);
    if ((it.kind === 'hypothesis' || it.kind === 'assumption' || it.kind === 'decision') && it.because) lines.push(`  because: ${clip(it.because, 200)}`);
    for (const c of it.cites ?? []) sourceIds.add(c.sourceId);
    if (it.kind === 'document') sourceIds.add(it.sourceId);
  }
  const between = rep.relations.filter((r) => inSel.has(r.from) && inSel.has(r.to));
  const out = rep.relations.filter((r) => inSel.has(r.from) !== inSel.has(r.to)).slice(0, 24);
  if (between.length) lines.push('Between them:', ...between.map((r) => `  ${r.from} ${REL_WORD[r.kind]} ${r.to}${r.status === 'established' ? '' : ' (not established)'}`));
  if (out.length) {
    lines.push('Connected to, outside the selection:');
    for (const r of out) {
      const other = itemById(rep, inSel.has(r.from) ? r.to : r.from);
      if (other) lines.push(`  ${r.from} ${REL_WORD[r.kind]} ${r.to} — ${other.id}: ${KIND_WORD[other.kind].toLowerCase()}, ${clip(other.text, 100)}`);
    }
  }
  return { lines, sourceIds: [...sourceIds] };
}

/** The items of a kind, typed. */
export const itemsOfKind = <K extends RepKind>(rep: Representation, kind: K) => rep.items.filter((i): i is ItemOf<K> => i.kind === kind);
export const isModelItem = (it: RepItem): it is ItemOf<ModelKind> => isModelKind(it.kind);
export { stands };
