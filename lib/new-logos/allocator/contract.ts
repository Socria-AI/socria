// lib/new-logos/allocator/contract.ts — THE ALLOCATION CONTRACT: what a turn is binding itself to, before anything is
// made. Shared across the intelligence pipeline (policies draft it, the model refines it within bounds, the validator
// holds the proposal to it, the canvas renders by it), machine-readable, versioned and extensible.
//
// Complexity is not one number. A request is allocated separately along each dimension, as an ordinal level with a
// defined meaning, so that a question can call for rigorous reasoning and a single sentence, or for a simple idea and
// an interactive model. Levels are internal: they are never shown to the person, and never become modes they must
// choose.
//
// Pure: no I/O.

import { clip } from '../clip';

export const ALLOCATION_VERSION = 1 as const;

// ── what the person is doing ──────────────────────────────────────────

/** The resolved intent of a request: what kind of help it is. */
export const INTENTS = [
  'fact', // a question with a settled answer
  'concept', // understanding an idea
  'calculate', // a quantity worked out
  'practice', // doing problems themselves
  'explore', // possibilities, ideas, what-ifs
  'decide', // choosing between options, with consequences
  'diagnose', // causes of something observed (health, faults, behaviour)
  'create', // making something (a model, an artifact, a plan of their own)
  'support', // a person in difficulty
  'clarify', // too unclear to represent yet
  'refine', // about the representation itself: simpler, deeper, the maths, interactive
] as const;
export type Intent = (typeof INTENTS)[number];

/**
 * How cognitive work is shared between the person and the assistant (the Human-First allocation):
 *  - answer: the assistant gives the answer (facts, mechanical work, a calculation asked for);
 *  - explain: the assistant explains, so the person understands the answer it gives;
 *  - guide: step by step, the person following and taking steps; the answer is reached together;
 *  - coach: the person does the reasoning; the assistant sets it up, asks, checks, and holds the answer back until
 *    asked for it;
 *  - collaborate: options, trade-offs, evidence and criteria laid out; the judgement and the decision are the person's;
 *  - execute: the assistant carries out what was asked (an operation, a model built), with little or no explanation;
 *  - support: care first; structure only where it helps.
 */
export const RESPONSIBILITIES = ['answer', 'explain', 'guide', 'coach', 'collaborate', 'execute', 'support'] as const;
export type Responsibility = (typeof RESPONSIBILITIES)[number];

// ── the dimensions, each an ordinal scale with defined meanings ───────

export const LEVELS = {
  /** the analysis done internally (not shown): recall < reasoned < analytical (several factors weighed) < rigorous
   *  (systematic, for consequential or intricate questions) */
  reasoning: ['recall', 'reasoned', 'analytical', 'rigorous'],
  /** conceptual depth shown: core (the one idea) < foundational (definitions, the main relationship) < intermediate
   *  (mechanisms, conditions, common cases) < advanced (edge cases, interactions, formal treatment) */
  depth: ['core', 'foundational', 'intermediate', 'advanced'],
  /** mathematical sophistication shown: none < numeric (a value or two, no algebra) < symbolic (the key relationship as
   *  an equation) < formal (several equations, derivations, calculus) */
  math: ['none', 'numeric', 'symbolic', 'formal'],
  /** vocabulary: plain (everyday words) < defined (a field's terms, each explained) < specialist (terms assumed) */
  technical: ['plain', 'defined', 'specialist'],
  /** visual complexity: text (a sentence or two) < elements (individual facts, metrics, an equation) < diagram (one
   *  primary visual: a graph, table, timeline, diagram) < composition (a primary visual with supporting components) <
   *  model (an interactive multi-part model) */
  visual: ['text', 'elements', 'diagram', 'composition', 'model'],
  /** how much is put in front of the person: minimal < concise < standard < rich */
  density: ['minimal', 'concise', 'standard', 'rich'],
  /** interactivity: static (nothing to operate) < inspect (open things up only) < focused (one or two controls that
   *  matter) < exploratory (several controls, scenarios) */
  interaction: ['static', 'inspect', 'focused', 'exploratory'],
} as const;
export type Dim = keyof typeof LEVELS;
export const DIMS = Object.keys(LEVELS) as Dim[];
export type LevelName<D extends Dim> = (typeof LEVELS)[D][number];
export type Levels = { [D in Dim]: LevelName<D> };
export type Bounds = { [D in Dim]: [LevelName<D>, LevelName<D>] };

export const rank = <D extends Dim>(d: D, v: LevelName<D>): number => (LEVELS[d] as readonly string[]).indexOf(v);
export const atRank = <D extends Dim>(d: D, k: number): LevelName<D> => {
  const list = LEVELS[d] as readonly string[];
  return list[Math.max(0, Math.min(list.length - 1, Math.round(k)))] as LevelName<D>;
};
export const clampLevel = <D extends Dim>(d: D, v: LevelName<D>, b: [LevelName<D>, LevelName<D>]): LevelName<D> => atRank(d, Math.max(rank(d, b[0]), Math.min(rank(d, b[1]), rank(d, v))));
export const isLevel = <D extends Dim>(d: D, v: unknown): v is LevelName<D> => typeof v === 'string' && (LEVELS[d] as readonly string[]).includes(v);

/** What each level permits on the canvas, as structural limits the validator holds a proposal to. */
export const LIMITS = {
  density: {
    // new components a turn may add, and how many of them may be visible at once
    minimal: { add: 3, visible: 2, words: 45 },
    concise: { add: 6, visible: 5, words: 100 },
    standard: { add: 10, visible: 9, words: 170 },
    rich: { add: 16, visible: 14, words: 280 },
  },
  interaction: {
    // visible controls (variables) a turn may put in front of the person
    static: 0,
    inspect: 0,
    focused: 2,
    exploratory: 7,
  },
  math: {
    // visible equations; whether computed measures may show
    none: { equations: 0, metrics: false },
    numeric: { equations: 0, metrics: true },
    symbolic: { equations: 3, metrics: true },
    formal: { equations: 10, metrics: true },
  },
  visual: {
    // primary visuals (graphs, tables, timelines, sequences, diagrams, 3D views) and whether controls may show
    text: { primary: 0, controls: false, elements: false },
    elements: { primary: 0, controls: false, elements: true },
    diagram: { primary: 1, controls: true, elements: true },
    composition: { primary: 2, controls: true, elements: true },
    model: { primary: 3, controls: true, elements: true },
  },
} as const;

// ── what must stay visible, and how components are allocated ─────────

/** Disclosures a turn must make visibly, never folded away: what the reasoning assumes, what is uncertain, and when to
 *  seek help. */
export const DISCLOSURES = ['assumptions', 'uncertainty', 'safety'] as const;
export type Disclosure = (typeof DISCLOSURES)[number];

/** A component's place in the person's attention: shown, folded to its name (opened on inspection), expandable
 *  supporting material, or an answer held back until asked for. Absent means shown. */
export const ATTENTIONS = ['visible', 'inspect', 'expandable', 'concealed'] as const;
export type Attention = (typeof ATTENTIONS)[number];
export const ROLES = ['essential', 'supporting'] as const;
export type Role = (typeof ROLES)[number];

export interface ComponentAllocation {
  /** the component (an item id of the representation) */
  id: string;
  role: Role;
  attention: Attention;
  /** levels of its own, where it differs from the turn's (a simple price in a sophisticated model) */
  levels?: Partial<Levels>;
}

/** A justified change to the allocation the reasoning asked for, having found what intent alone did not show. */
export interface Reallocation {
  dim: Dim;
  from: string;
  to: string;
  why: string;
  accepted: boolean;
}

export interface AllocationContract {
  v: typeof ALLOCATION_VERSION;
  /** the person's objective, resolved, in a few words */
  objective: string;
  intent: Intent;
  responsibility: Responsibility;
  scope: {
    /** necessary to satisfy the objective */
    essential: string[];
    /** materially improves understanding */
    supporting: string[];
    /** useful for deeper exploration: kept within reach, not put on the canvas */
    deferred: string[];
    /** unnecessary here */
    excluded: string[];
  };
  levels: Levels;
  /** what the policies allow; the model refines within them */
  bounds: Bounds;
  /** disclosures that must be visible */
  disclose: Disclosure[];
  /** the components this request is about (a selection, or what it refers to): allocation is local to them */
  target: string[];
  /** revise what is already there rather than adding beside it */
  evolve: boolean;
  /** allocations for the components the turn makes or changes */
  components: ComponentAllocation[];
  /** the justification for each consequential decision, and who made it (a policy, the model, the person) */
  why: { dim: Dim | 'scope' | 'responsibility' | 'intent'; why: string; by: string }[];
  reallocated: Reallocation[];
  /** the deterministic rules applied, by id */
  rules: string[];
}

// ── reading a contract back (from the model, the client, a log) ───────

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d);
const words = (v: unknown, n: number, each = 60): string[] =>
  [...new Set((Array.isArray(v) ? v : []).map((x) => clip(x, each)).filter(Boolean))].slice(0, n);

export const DEFAULT_LEVELS: Levels = { reasoning: 'reasoned', depth: 'foundational', math: 'none', technical: 'defined', visual: 'elements', density: 'concise', interaction: 'inspect' };
export const OPEN_BOUNDS: Bounds = {
  reasoning: ['recall', 'rigorous'],
  depth: ['core', 'advanced'],
  math: ['none', 'formal'],
  technical: ['plain', 'specialist'],
  visual: ['text', 'model'],
  density: ['minimal', 'rich'],
  interaction: ['static', 'exploratory'],
};

export function sanitizeLevels(raw: unknown, base: Levels = DEFAULT_LEVELS): Levels {
  const o = obj(raw) ?? {};
  const out = { ...base } as Record<Dim, string>;
  for (const d of DIMS) if (isLevel(d, o[d])) out[d] = o[d] as string;
  return out as Levels;
}

export function sanitizeBounds(raw: unknown, base: Bounds = OPEN_BOUNDS): Bounds {
  const o = obj(raw) ?? {};
  const out = { ...base } as Record<Dim, [string, string]>;
  for (const d of DIMS) {
    const b = o[d];
    if (Array.isArray(b) && isLevel(d, b[0]) && isLevel(d, b[1]) && rank(d, b[0] as never) <= rank(d, b[1] as never)) out[d] = [b[0] as string, b[1] as string];
  }
  return out as Bounds;
}

export function sanitizeComponent(raw: unknown): ComponentAllocation | null {
  const o = obj(raw);
  if (!o || typeof o.id !== 'string' || !/^[A-Za-z0-9_]{1,60}$/.test(o.id)) return null;
  const lv = obj(o.levels);
  const levels: Partial<Levels> = {};
  if (lv) for (const d of DIMS) if (isLevel(d, lv[d])) (levels as Record<string, string>)[d] = lv[d] as string;
  return { id: o.id, role: oneOf(ROLES, o.role, 'essential'), attention: oneOf(ATTENTIONS, o.attention, 'visible'), ...(Object.keys(levels).length ? { levels } : {}) };
}

/** A contract, checked: anything unknown left out, every list and string bounded. */
export function sanitizeContract(raw: unknown): AllocationContract {
  const o = obj(raw) ?? {};
  const scope = obj(o.scope) ?? {};
  const levels = sanitizeLevels(o.levels);
  const bounds = sanitizeBounds(o.bounds);
  return {
    v: ALLOCATION_VERSION,
    objective: clip(o.objective, 140),
    intent: oneOf(INTENTS, o.intent, 'concept'),
    responsibility: oneOf(RESPONSIBILITIES, o.responsibility, 'explain'),
    scope: { essential: words(scope.essential, 8), supporting: words(scope.supporting, 8), deferred: words(scope.deferred, 8), excluded: words(scope.excluded, 12) },
    levels,
    bounds,
    disclose: [...new Set((Array.isArray(o.disclose) ? o.disclose : []).filter((x): x is Disclosure => (DISCLOSURES as readonly string[]).includes(x as string)))],
    target: words(o.target, 40, 70).filter((r) => /^[rgns]:[A-Za-z0-9_-]{1,60}$/.test(r)),
    evolve: o.evolve === true,
    components: (Array.isArray(o.components) ? o.components : []).map(sanitizeComponent).filter((c): c is ComponentAllocation => !!c).slice(0, 60),
    why: (Array.isArray(o.why) ? o.why : [])
      .map((w) => obj(w))
      .filter((w): w is Record<string, unknown> => !!w)
      .map((w) => ({ dim: (DIMS as string[]).concat(['scope', 'responsibility', 'intent']).includes(String(w.dim)) ? (w.dim as Dim) : ('scope' as const), why: clip(w.why, 240), by: clip(w.by, 60) || 'policy' }))
      .filter((w) => w.why)
      .slice(0, 24),
    reallocated: (Array.isArray(o.reallocated) ? o.reallocated : [])
      .map((r) => obj(r))
      .filter((r): r is Record<string, unknown> => !!r && (DIMS as string[]).includes(String(r.dim)))
      .map((r) => ({ dim: r.dim as Dim, from: clip(r.from, 20), to: clip(r.to, 20), why: clip(r.why, 240), accepted: r.accepted === true }))
      .slice(0, 8),
    rules: words(o.rules, 24, 40),
  };
}

/** The contract as the model reads it: compact lines, the binding parts first. */
export function contractText(c: AllocationContract): string {
  const lv = DIMS.map((d) => `${d} ${c.levels[d]} (allowed ${c.bounds[d][0] === c.bounds[d][1] ? c.bounds[d][0] : `${c.bounds[d][0]}–${c.bounds[d][1]}`})`).join('; ');
  const lines = [
    `objective: ${c.objective || '(resolve it)'}`,
    `intent: ${c.intent}; responsibility: ${c.responsibility}`,
    `levels: ${lv}`,
    c.scope.essential.length ? `essential: ${c.scope.essential.join('; ')}` : '',
    c.scope.supporting.length ? `supporting (only if it materially helps): ${c.scope.supporting.join('; ')}` : '',
    c.scope.deferred.length ? `deferred (keep off the canvas; name them in allocation.deferred): ${c.scope.deferred.join('; ')}` : '',
    c.scope.excluded.length ? `excluded: ${c.scope.excluded.join('; ')}` : '',
    c.disclose.length ? `must stay visible: ${c.disclose.join(', ')}` : '',
    c.target.length ? `about these components only (leave the rest alone): ${c.target.join(', ')}` : '',
    c.evolve ? 'evolve: revise the components already here (update a plot’s series, set variables) rather than adding new ones beside them' : '',
  ];
  return lines.filter(Boolean).join('\n');
}
