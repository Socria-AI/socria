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
import { CANDIDATE_FORMS, type CandidateForm } from '../representation';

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
  breadth: {
    // new directions (ideas) a turn may show at once; the rest are kept within reach
    few: 3,
    several: 5,
    many: 8,
  },
  generation: {
    // the most a generative turn may ever put in view (the allocation chooses fewer by the task)
    directions: 6,
    each: 6,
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

// ── exploration: how a brainstorm is allocated ───────────────────────

/** Divergent (distinct possibilities, criticism held back), convergent (compare, consolidate, test, develop), or a
 *  mix of the two (combining, connecting). Internal behaviour, never a mode the person chooses. */
export const THINKINGS = ['diverge', 'converge', 'both'] as const;
export type Thinking = (typeof THINKINGS)[number];
/** How many distinct directions a turn may put in front of the person at once (more are kept within reach). */
export const BREADTHS = ['few', 'several', 'many'] as const;
export type Breadth = (typeof BREADTHS)[number];
/** How far from the obvious: familiar (practical, close to what exists), adjacent (a step sideways), far (other
 *  disciplines, unconventional) — always meaningful, never random. */
export const NOVELTIES = ['familiar', 'adjacent', 'far'] as const;
export type Novelty = (typeof NOVELTIES)[number];
/** Where discovery may draw from: nothing beyond the request, the person's own work (other workspaces, what they
 *  kept, their sources), or external research as well (only where a search provider is configured). */
export const RESEARCH = ['none', 'workspace', 'external'] as const;
export type Research = (typeof RESEARCH)[number];
/** The exploratory operations (lib/new-logos/engine/ideate-commands.ts). */
export const IDEA_MOVES = ['start', 'explore', 'branch', 'diverge', 'combine', 'challenge', 'discover', 'connect', 'develop', 'organise', 'dedupe', 'practical'] as const;
export type IdeaMove = (typeof IDEA_MOVES)[number];
/** What an idea or a candidate is developed into. */
export const TOWARDS = ['concept', 'hypothesis', 'business', 'prototype', 'experiment', 'plan', 'decision', 'document', 'brand'] as const;
export type Toward = (typeof TOWARDS)[number];

export interface Exploration {
  thinking: Thinking;
  breadth: Breadth;
  novelty: Novelty;
  /** whether judging the ideas is useful now (not while they are still being found) */
  evaluate: boolean;
  research: Research;
  move: IdeaMove;
  /** develop: what into */
  toward?: Toward;
  /** branch: the assumption, interpretation or objective the alternative takes */
  assumption?: string;
  /** discover: the field or discipline to look in */
  field?: string;
}

// ── generation: how a creative collection is allocated ───────────────

/** The generative operations (lib/new-logos/engine/generate-commands.ts): a first collection; one more direction
 *  unlike the rest; an unexpected but relevant one; variations of what is selected; blends of several; a round steered
 *  by what the person said; a refinement; a comparison; setting aside what matches something unwanted; what a candidate
 *  means; whether names are already in use. */
export const GEN_MOVES = ['generate', 'direction', 'surprise', 'vary', 'blend', 'steer', 'refine', 'compare', 'exclude', 'meaning', 'check'] as const;
export type GenMove = (typeof GEN_MOVES)[number];
/** How far variations move from what they come from. */
export const REACHES = ['close', 'far'] as const;
export type Reach = (typeof REACHES)[number];

export interface Generation {
  move: GenMove;
  /** what the candidates are (a name, a line, a term, a concept, a narrative, a solution) */
  form: CandidateForm;
  /** new creative directions this turn (0: within the directions here, or around the candidates selected) */
  directions: number;
  /** candidates in view per direction, or per candidate varied (the rest are kept within reach) */
  each: number;
  reach: Reach;
  /** characteristics to keep, and to change (variations, refinements) */
  keep: string[];
  change: string[];
  /** the steering in force, in words: what the person said first, then where they put the steering poles */
  steer: string[];
  /** what never to propose: characteristics, words, directions set aside */
  avoid: string[];
  /** leanings inferred from what was shortlisted and set aside (weaker than anything said) */
  lean: string[];
  /** candidates kept outside the leanings, so the exploration does not close in on itself */
  open: number;
  research: Research;
  /** a field or source of inspiration named ("Latin", "historical terminology") */
  field?: string;
  /** whether judging is wanted now (a comparison) */
  evaluate: boolean;
}

export function sanitizeGeneration(raw: unknown): Generation | undefined {
  const o = obj(raw);
  if (!o) return undefined;
  const int = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
  const field = clip(o.field, 80);
  return {
    move: oneOf(GEN_MOVES, o.move, 'generate'),
    form: oneOf(CANDIDATE_FORMS, o.form, 'concept'),
    directions: int(o.directions, 0, LIMITS.generation.directions, 0),
    each: int(o.each, 0, LIMITS.generation.each, 3),
    reach: oneOf(REACHES, o.reach, 'close'),
    keep: words(o.keep, 4, 40),
    change: words(o.change, 4, 40),
    steer: words(o.steer, 10, 80),
    avoid: words(o.avoid, 12, 60),
    lean: words(o.lean, 8, 40),
    open: int(o.open, 0, 2, 0),
    research: oneOf(RESEARCH, o.research, 'workspace'),
    ...(field ? { field } : {}),
    evaluate: o.evaluate === true,
  };
}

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
  /** a brainstorm's allocation: divergent or convergent, how many directions, how far from the obvious, whether to
   *  evaluate, where discovery may draw from, and the exploratory move (absent: not an exploration) */
  exploration?: Exploration;
  /** a creative collection's allocation: the generative move, what the candidates are, how many directions and
   *  candidates, the steering, what to avoid, the leanings and how open to keep it (absent: not generative) */
  generation?: Generation;
}

/** An exploration, checked. */
export function sanitizeExploration(raw: unknown): Exploration | undefined {
  const o = obj(raw);
  if (!o) return undefined;
  const assumption = clip(o.assumption, 160);
  const field = clip(o.field, 80);
  return {
    thinking: oneOf(THINKINGS, o.thinking, 'diverge'),
    breadth: oneOf(BREADTHS, o.breadth, 'several'),
    novelty: oneOf(NOVELTIES, o.novelty, 'adjacent'),
    evaluate: o.evaluate === true,
    research: oneOf(RESEARCH, o.research, 'workspace'),
    move: oneOf(IDEA_MOVES, o.move, 'start'),
    ...(typeof o.toward === 'string' && (TOWARDS as readonly string[]).includes(o.toward) ? { toward: o.toward as Toward } : {}),
    ...(assumption ? { assumption } : {}),
    ...(field ? { field } : {}),
  };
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
    ...(o.exploration ? { exploration: sanitizeExploration(o.exploration) } : {}),
    ...(o.generation ? { generation: sanitizeGeneration(o.generation) } : {}),
  };
}

const MOVE_LINE: Record<IdeaMove, string> = {
  start: 'begin the exploration: a central objective or starting concept, a few genuinely distinct directions, what is uncertain; lightweight, never a full strategy',
  explore: 'develop only the selected idea into new directions (each a new idea derived from it); leave everything else exactly as it is',
  branch: 'an independent alternative beside the original (a new idea derived from it, under its own assumption); never change or replace the original',
  diverge: 'a direction genuinely different from every direction already here, not a variation of one',
  combine: 'one new concept that arises from the selected ideas together (what each brings, and what the combination makes possible that neither does alone), derived from each of them; never their descriptions joined',
  challenge: 'the weaknesses, assumptions, contradictions and other readings of the selected idea, each one productive (what would answer it); never indiscriminate criticism, never a verdict',
  discover: 'concepts, analogies, approaches or problems from other fields or industries that bear on this, each saying (in detail) why it is useful here; non-obvious but meaningful, never a random association',
  connect: 'meaningful relationships between the ideas already here that the person may not have considered (relations, each with a label and why); a bridging idea only where one is needed',
  develop: 'turn the selected idea into something more concrete (below), derived from it, the original kept',
  organise: 'group the ideas here into a few themes (commands: group them, each named), changing no idea',
  dedupe: 'merge ideas that say the same thing (merge into the clearer one, the person’s first), changing nothing else',
  practical: 'judge the ideas here for practicality against criteria you make visible (a comparison), then develop the most practical one or two a step further; the person chooses, nothing is decided for them',
};
const TOWARD_LINE: Record<Toward, string> = {
  concept: 'a product concept: the problem it solves, who it is for, how it works, what makes it different, the riskiest assumption',
  hypothesis: 'a research hypothesis: the claim, what would support or refute it, how it could be studied',
  business: 'a business model: who pays and why, what it costs, the key numbers as variables and equations (computed live), the assumptions',
  prototype: 'a prototype specification: what to build first, its parts, what it must show, what can be left out',
  experiment: 'an experiment that tests it: the hypothesis, what to measure, how to run it (steps), what result would change the plan',
  plan: 'an implementation plan: the steps or a timeline, the first one concrete, the dependencies and risks',
  decision: 'a decision framework: the options, the criteria that decide between them (a comparison), the assumptions; the choice stays the person’s',
  document: 'a short structured document: the essentials in a few components, ready to be kept and edited',
  brand: 'a brand direction: what it should make people feel and think, the voice in a few words, who it speaks to, two or three lines in that voice (as candidates), what it is not, the assumptions',
};

function explorationLines(e: Exploration, target: readonly string[]): string[] {
  const shown = LIMITS.breadth[e.breadth];
  const novelty = e.novelty === 'far' ? 'far from the obvious: other disciplines and unconventional angles that genuinely bear on it' : e.novelty === 'familiar' ? 'close to what exists: practical and realistic' : 'a step sideways from the obvious';
  return [
    `exploration: ${e.thinking === 'diverge' ? 'divergent — meaningfully distinct possibilities; hold criticism back, let incomplete ideas exist, keep promising uncertainty' : e.thinking === 'converge' ? 'convergent — compare, consolidate, examine assumptions and constraints, make it testable; do not keep generating new possibilities' : 'divergent and convergent together'}; at most ${shown} new directions shown (name more in allocation.deferred); novelty: ${novelty}${e.evaluate ? '; evaluate where it helps' : '; no evaluation yet'}`,
    `move: ${e.move}${target.length ? ` on ${target.join(', ')}` : ''} — ${MOVE_LINE[e.move]}`,
    ...(e.move === 'develop' && e.toward ? [`develop into ${TOWARD_LINE[e.toward]}`] : []),
    e.research === 'external'
      ? 'draw on: the person’s own work and the research listed below, where they genuinely bear on it; cite nothing else'
      : e.research === 'workspace'
        ? 'draw on: the person’s own work listed below, where it genuinely bears on it; no research is available for this, so every other idea is your suggestion (basis "suggested"), never presented as validated'
        : 'draw on: what is on this canvas',
    ...(e.assumption ? [`the alternative assumes: ${e.assumption}`] : []),
    ...(e.field ? [`look in: ${e.field}`] : []),
  ];
}

const FORM_LINE: Record<CandidateForm, string> = {
  name: 'names: one or two words (three at most), easy to say and to spell; set as candidates with form "name"',
  phrase: 'lines (headlines, slogans, taglines): under twelve words each; form "phrase"',
  term: 'terms: a word or a short phrase each; form "term"',
  concept: 'concepts: a short title that carries the idea (under twelve words), how it works in "detail"; form "concept"',
  narrative: 'narrative premises: one sentence each; form "narrative"',
  solution: 'approaches: a short title each, how it works in "detail"; form "solution"',
};

function generationLines(g: Generation, target: readonly string[]): string[] {
  const on = target.length ? target.join(', ') : 'the candidates selected';
  const move: Record<GenMove, string> = {
    generate: `a collection: ${g.directions} creative directions you name from what was asked (each an idea, part_of the goal; add one goal for the objective if there is none), each with ${g.each} candidates part_of it; the directions genuinely different in approach, the candidates within one distinct from each other`,
    direction: `one new creative direction unlike every direction here (an idea, part_of the goal) with ${g.each} candidates part_of it`,
    surprise: `one unexpected direction that still serves the objective, never a random one (an idea, part_of the goal, why it fits in its "detail") with ${g.each} candidates part_of it`,
    vary: `${g.each} variations of each of ${on} (new candidates, each relate derives to the one it varies, label "variation"), ${g.reach === 'close' ? 'close to it' : 'further from it'}`,
    blend: `${g.each} candidate${g.each === 1 ? '' : 's'} that blend what is wanted from ${on} (relate derives to each, label "blend"): a synthesis, never their words joined`,
    steer: target.length ? `${g.each} new candidates from ${on} under the steering below (relate derives, label "steered")` : `${g.each} new candidates under the steering below, each part_of the direction here it suits (or of one new direction)`,
    refine: `a refined version of ${on} as asked (a new candidate, relate derives, label "refined"); the original stays as it is`,
    compare: `compare ${on} in one matrix: the candidates against criteria that matter for this task (for names: how it sounds, how easily it is remembered, what it suggests, how distinct it is, how it fits the identity); words only, never scores, ratings or percentages (the engine adds what can be counted)`,
    exclude: `set aside (status "rejected") the open candidates here that match: ${g.avoid.at(-1) ?? 'what was asked'}; change nothing else`,
    meaning: `what ${on} means or where it comes from, as its "meaning" (update it): from the research given only, with its "links" and "checked": true; otherwise only what is widely established, "checked": false; never make up an origin, a translation or a history`,
    check: `whether ${on} are already in use, from the research given only; never say a name is available or cleared`,
  };
  return [
    `generation (${g.move}): ${move[g.move]}`,
    `candidates are ${FORM_LINE[g.form]}; never a numbered list, never an explanation on the canvas (reasons go in "detail"); give each candidate 2 to 4 short "traits" (its characteristics); "meaning" only from research given`,
    ...(g.keep.length ? [`keep: ${g.keep.join('; ')}`] : []),
    ...(g.change.length ? [`change: ${g.change.join('; ')}`] : []),
    ...(g.steer.length ? [`steering (what the person said comes first; follow it): ${g.steer.join('; ')}`] : []),
    ...(g.avoid.length ? [`never propose: ${g.avoid.join('; ')}; nor anything set aside`] : []),
    ...(g.lean.length ? [`leaning (inferred from what the person shortlisted and set aside; weaker than anything said): ${g.lean.join('; ')}${g.open ? `; keep ${g.open} candidate${g.open === 1 ? '' : 's'} outside it, something they have not seen yet` : ''}`] : []),
    ...(g.field ? [`draw on: ${g.field}`] : []),
    g.research === 'external'
      ? 'research: what is listed below is real; a candidate drawn from it says so (basis "researched", its "links"); everything else is your suggestion'
      : 'research: none is available for this, so every candidate is your suggestion (basis "suggested"), and no meaning or origin is "checked"',
  ];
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
    ...(c.exploration ? explorationLines(c.exploration, c.target) : []),
    ...(c.generation ? generationLines(c.generation, c.target) : []),
  ];
  return lines.filter(Boolean).join('\n');
}
