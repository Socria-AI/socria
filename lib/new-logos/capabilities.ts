// lib/new-logos/capabilities.ts — WHAT EACH THING ON THE CANVAS CAN DO: one registry, read by everyone.
//
// A component is a representation of persistent information, and what can be done with it depends on what it is: an
// equation can be plotted, have its variables pulled out, be split into its terms or frozen as it stands; a vector can
// be separated into components; two graphs can be overlaid; two variables linked; a model frozen and compared with
// what it becomes. This file says which operations each representation supports and in what order they matter, so
// that:
//   - the contextual actions offer only what applies to the selection (and the most relevant first);
//   - dragging one thing onto another offers the operation that would join them, previewed before it happens;
//   - the engine refuses an operation a representation does not support, in words;
//   - the assistant is told exactly what exists, and cannot ask for what does not.
// The operations themselves are commands of the one operation engine (lib/new-logos/engine/manipulate-commands.ts and
// its neighbours): the person by hand, the person in words and the assistant all go through them.
//
// Pure: no I/O.

import { referencesOf, tryParse } from './expr';
import type { Composition, Primitive } from './primitives';
import type { RepItem } from './representation';

/** The representations the registry knows, as the canvas draws them. */
export type Rep =
  | 'idea'
  | 'candidate'
  | 'variable'
  | 'vector'
  | 'pair'
  | 'equation'
  | 'function'
  | 'plot'
  | 'table'
  | 'metric'
  | 'space'
  | 'diagram'
  | 'media'
  | 'question'
  | 'finding'
  | 'thought'
  | 'possibility'
  | 'source'
  | 'list'
  | 'other';

export interface OperationInfo {
  /** the command that does it */
  id: string;
  label: string;
  /** a phrase that asks for it (the Omnibox reads many more) */
  says: string;
}

/** Every operation, by the command that carries it out. */
export const OPERATIONS: Record<string, OperationInfo> = {
  instrument: { id: 'instrument', label: 'Control with…', says: 'give me a dial for the launch angle' },
  animate: { id: 'animate', label: 'Animate', says: 'animate this' },
  link: { id: 'link', label: 'Link', says: 'connect these variables' },
  graph: { id: 'graph', label: 'Plot it', says: 'turn this into a graph' },
  transform: { id: 'transform', label: 'Show as…', says: 'show this as a table' },
  extract: { id: 'extract', label: 'Pull out', says: 'pull out the variables' },
  decompose: { id: 'decompose', label: 'Break into parts', says: 'break this into its terms' },
  combine: { id: 'combine', label: 'Combine', says: 'combine these' },
  overlay: { id: 'overlay', label: 'Overlay', says: 'overlay these graphs' },
  freeze: { id: 'freeze', label: 'Freeze', says: 'freeze this version' },
  'compare-values': { id: 'compare-values', label: 'Compare', says: 'compare these' },
  'copy-independent': { id: 'copy-independent', label: 'Independent copy', says: 'make another independent copy' },
  duplicate: { id: 'duplicate', label: 'Linked copy', says: 'duplicate this' },
  isolate: { id: 'isolate', label: 'Isolate', says: 'collapse everything unrelated' },
  inspect: { id: 'inspect', label: 'Expand', says: 'expand this' },
  lock: { id: 'lock', label: 'Pin in place', says: 'pin this here' },
  differentiate: { id: 'differentiate', label: 'Derivative', says: 'find the derivative' },
  solve: { id: 'solve', label: 'Solve', says: 'solve this' },
  regression: { id: 'regression', label: 'Fit a line', says: 'run a regression' },
  slice: { id: 'slice', label: 'Slice', says: 'slice this horizontally' },
  revolve: { id: 'revolve', label: 'Revolve', says: 'rotate this around the x-axis' },
  'to-3d': { id: 'to-3d', label: 'Show in 3D', says: 'show me this in 3D' },
  group: { id: 'group', label: 'Group', says: 'group these' },
  connect: { id: 'connect', label: 'Connect', says: 'connect these' },
};

export interface RepInfo {
  label: string;
  /** what it supports, most relevant first */
  ops: string[];
  /** it changes over time when one of its inputs is played */
  animates?: boolean;
}

export const REPRESENTATIONS: Record<Rep, RepInfo> = {
  variable: { label: 'A variable', ops: ['instrument', 'animate', 'link', 'freeze', 'isolate', 'lock'], animates: true },
  vector: { label: 'A vector', ops: ['decompose', 'instrument', 'combine', 'freeze', 'isolate', 'lock'] },
  pair: { label: 'A coordinate pair', ops: ['instrument', 'isolate', 'lock'] },
  equation: { label: 'An equation', ops: ['extract', 'graph', 'decompose', 'freeze', 'copy-independent', 'differentiate', 'solve', 'animate', 'isolate', 'lock'], animates: true },
  function: { label: 'A function', ops: ['graph', 'extract', 'decompose', 'differentiate', 'freeze', 'copy-independent', 'revolve', 'animate', 'isolate', 'lock'], animates: true },
  plot: { label: 'A graph', ops: ['freeze', 'extract', 'transform', 'decompose', 'animate', 'to-3d', 'revolve', 'copy-independent', 'isolate', 'lock'], animates: true },
  table: { label: 'A table', ops: ['transform', 'extract', 'regression', 'isolate', 'lock'] },
  metric: { label: 'A measure', ops: ['freeze', 'isolate', 'lock'] },
  space: { label: 'A 3D view', ops: ['slice', 'freeze', 'animate', 'extract', 'isolate', 'lock'], animates: true },
  diagram: { label: 'A diagram', ops: ['isolate', 'lock'] },
  media: { label: 'A picture', ops: ['isolate', 'lock'] },
  question: { label: 'A question', ops: ['isolate', 'lock'] },
  finding: { label: 'A finding', ops: ['isolate', 'lock'] },
  thought: { label: 'A thought', ops: ['isolate', 'lock'] },
  possibility: { label: 'A possibility', ops: ['isolate', 'lock'] },
  idea: { label: 'An idea', ops: ['isolate', 'lock'] },
  candidate: { label: 'A candidate', ops: ['isolate', 'lock'] },
  source: { label: 'A source', ops: ['isolate', 'lock'] },
  list: { label: 'Steps or events', ops: ['transform', 'isolate', 'lock'] },
  other: { label: 'A component', ops: ['isolate', 'lock'] },
};

const primOf = (it: RepItem): Primitive | null => ('prim' in it ? (it as { prim: Primitive }).prim : null);

/** What a component is, for the registry. */
export function representationOf(it: RepItem): Rep {
  const p = primOf(it);
  switch (it.kind) {
    case 'variable':
      if (p?.type === 'control' && p.data.variable2) return p.data.kind === 'vector' ? 'vector' : 'pair';
      return 'variable';
    case 'equation':
      return p?.type === 'equation' && p.data.params.length ? 'function' : 'equation';
    case 'plot':
      return 'plot';
    case 'space':
      return 'space';
    case 'matrix':
      return 'table';
    case 'metric':
      return 'metric';
    case 'diagram':
      return 'diagram';
    case 'media':
      return 'media';
    case 'question':
    case 'unknown':
      return 'question';
    case 'statement':
      return it.role === 'answer' ? 'finding' : 'thought';
    case 'observation':
      return 'finding';
    case 'hypothesis':
    case 'assumption':
      return 'possibility';
    case 'idea':
      return 'idea';
    case 'candidate':
      return 'candidate';
    case 'document':
      return 'source';
    case 'timeline':
    case 'sequence':
      return 'list';
    default:
      return 'other';
  }
}

/** Whether an equation or a plot reads a variable (so it can be animated, have its inputs pulled out, be frozen). */
export function readsVariables(it: RepItem, comp: Composition): boolean {
  const p = primOf(it);
  if (!p) return false;
  const names = new Set(comp.variables.map((v) => v.name));
  const exprs: string[] =
    p.type === 'equation'
      ? [p.data.expr]
      : p.type === 'plot'
        ? p.data.series.flatMap((s) => (s.kind === 'fn' ? [s.expr] : s.kind === 'point' ? [s.x, s.y] : s.kind === 'area' ? [s.top, s.bottom, s.from, s.to] : s.kind === 'param' ? [s.x, s.y, s.t0, s.t1] : s.kind === 'path' ? s.pts.flatMap((q) => [q.x, q.y]) : s.kind === 'bars' ? s.ys : s.kind === 'field' ? [s.f, s.x0, s.y0] : []))
        : [];
  return exprs.some((e) => {
    const r = tryParse(e);
    return !!r.ast && [...referencesOf(r.ast).names].some((n) => names.has(n));
  });
}

/** Whether an equation is a sum of more than one term (so it can be split into them). */
export function hasTerms(it: RepItem): boolean {
  const p = primOf(it);
  if (!p || p.type !== 'equation') return false;
  const r = tryParse(p.data.expr);
  return !!r.ast && r.ast.t === 'bin' && (r.ast.op === '+' || r.ast.op === '-');
}

/**
 * What can be done with a selection, most relevant first: one component's own operations (those its content allows),
 * or, for several, what joins them (two graphs overlay, equations form a system, two variables link or share a pad,
 * vectors add) and what any several can do (compare, group, isolate).
 */
export function capabilitiesFor(items: readonly RepItem[], comp?: Composition): string[] {
  if (!items.length) return [];
  if (items.length === 1) {
    const it = items[0];
    const rep = representationOf(it);
    const p = primOf(it);
    const series = p?.type === 'plot' ? p.data.series : [];
    return REPRESENTATIONS[rep].ops.filter((op) => {
      if (!comp) return true;
      switch (op) {
        case 'animate':
          return rep === 'variable' ? it.kind === 'variable' && p?.type === 'control' && comp.variables.find((v) => v.name === p.data.variable)?.kind === 'number' : rep === 'space' || readsVariables(it, comp);
        case 'extract':
          return rep === 'plot' ? series.length > 1 || readsVariables(it, comp) : rep === 'table' ? true : p?.type === 'equation' && !!tryParse(p.data.expr).ast && referencesOf(tryParse(p.data.expr).ast!).names.size > 0;
        case 'decompose':
          return rep === 'vector' || (rep === 'plot' ? series.some((x) => x.kind === 'path' && x.arrow) : hasTerms(it));
        case 'revolve':
          return rep === 'function' || series.some((x) => x.kind === 'fn');
        case 'to-3d':
          return series.some((x) => x.kind === 'fn');
        default:
          return true;
      }
    });
  }
  const reps = items.map(representationOf);
  const all = (r: Rep | Rep[]) => reps.every((x) => (Array.isArray(r) ? r.includes(x) : x === r));
  const out: string[] = [];
  if (all('plot')) out.push('overlay');
  if (reps.includes('plot') && reps.some((r) => r === 'equation' || r === 'function') && all(['plot', 'equation', 'function'])) out.push('overlay');
  if (all(['equation', 'function'])) out.push('combine');
  if (all('vector')) out.push('combine');
  if (items.length === 2 && all('variable')) out.push('link', 'combine');
  out.push('compare-values', 'group', 'isolate', 'lock');
  return [...new Set(out)];
}

/** Whether an operation applies to a selection: the one check every command makes. */
export const canDo = (op: string, items: readonly RepItem[], comp?: Composition) => capabilitiesFor(items, comp).includes(op);

/**
 * The operation that would join two components when one is dropped on the other, in words for the preview — or null
 * (nothing is joined by being put near something; only a deliberate drop on a compatible target offers anything).
 */
export function dropFor(source: RepItem, target: RepItem): { op: string; label: string } | null {
  const s = representationOf(source), t = representationOf(target);
  if (t === 'plot' && (s === 'plot')) return { op: 'overlay', label: 'Overlay on this graph' };
  if (t === 'plot' && (s === 'equation' || s === 'function')) return { op: 'overlay', label: 'Plot it here' };
  if (t === 'plot' && s === 'table') return { op: 'overlay', label: 'Plot this data here' };
  if (s === 'vector' && t === 'vector') return { op: 'combine', label: 'Add these vectors' };
  if (s === 'variable' && t === 'variable') return { op: 'link', label: 'Link: make this follow that one' };
  if ((s === 'equation' || s === 'function') && (t === 'equation' || t === 'function')) return { op: 'combine', label: 'Make a system of equations' };
  if (s === 'source' && (t === 'finding' || t === 'thought' || t === 'possibility' || t === 'question')) return { op: 'connect', label: 'Attach as evidence' };
  // one candidate brought onto another: an offer to blend them (made only when the person chooses it); onto a creative
  // direction: moved into it
  if (s === 'candidate' && t === 'candidate') return { op: 'blend-candidates', label: 'Blend these…' };
  if (s === 'candidate' && t === 'idea') return { op: 'move-to-direction', label: 'Move into this direction' };
  // one idea brought onto another: an offer to combine them (made only when the person chooses it, never by overlap)
  if (s === 'idea' && (t === 'idea' || t === 'possibility' || t === 'thought')) return { op: 'combine-ideas', label: 'Combine these ideas…' };
  if (t === 'idea' && (s === 'possibility' || s === 'thought')) return { op: 'combine-ideas', label: 'Combine these ideas…' };
  return null;
}

/** The registry in words, for the assistant's instructions: what exists, so it never asks for what does not. */
export function capabilityText(): string {
  return Object.entries(REPRESENTATIONS)
    .filter(([, r]) => r.ops.length > 2)
    .map(([k, r]) => `${k}: ${r.ops.join(', ')}`)
    .join(' · ');
}
