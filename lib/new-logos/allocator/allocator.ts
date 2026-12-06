// lib/new-logos/allocator/allocator.ts — THE COGNITIVE ALLOCATOR: one turn, from what is said to what is committed.
//
//   what is said, and the workspace          signals.ts   (deterministic; the Human-First reader for explicit asks)
//     → a draft allocation, justified        policies.ts  (deterministic: levels, bounds, responsibility, disclosures)
//     → one model call that composes the answer AND refines the allocation within the draft's bounds (no second call
//       for intent: the allocation is inferred in the same structured output as the answer)
//     → the contract, merged                 refineContract (the model may complete the scope and move levels within
//       bounds; a reallocation past them is accepted only with a reason and never against the person's words)
//     → validation                           validator.ts (narrowed deterministically, or repaired: one more call)
//     → the operations committed through the operation engine (the route), the contract and its metrics returned.
//
// `runTurn` takes the model call as a dependency, so the route, the test harness and the evaluation runner share
// exactly this path. Pure apart from the injected call.

import { readModelOutput, type ModelTurn } from '../represent-model';
import { REPAIR_NOTE } from '../represent-prompt';
import type { Representation } from '../representation';
import { applyRepOps, type RepOp } from '../representation-ops';
import { clip } from '../clip';
import { DIMS, DISCLOSURES, LEVELS, atRank, clampLevel, contractText, isLevel, rank, sanitizeComponent, type AllocationContract, type ComponentAllocation, type Dim, type Disclosure, type LevelName } from './contract';
import { draftAllocation, type Draft } from './policies';
import { extractSignals, type Adjustment, type Signals, type TurnContext } from './signals';
import type { Explicit, StateSummary } from './state';
import { repairNote, validate, type Finding, type Measure } from './validator';

export interface Allocated {
  signals: Signals;
  draft: Draft;
}

/** The deterministic part of a turn's allocation: the signals and the draft contract. */
export function allocate(c: TurnContext): Allocated {
  const signals = extractSignals(c);
  const draft = draftAllocation(signals, c.rep);
  if (!draft.contract.objective && c.workspace?.objective) draft.contract.objective = c.workspace.objective;
  return { signals, draft };
}

const RESPONSIBILITY_LINE: Record<AllocationContract['responsibility'], string> = {
  answer: 'give the answer itself, first, in as few components as carry it',
  explain: 'give the answer and why it is so, briefly; the reasoning in detail',
  guide: 'lay out the steps the person follows (a sequence), so they reach the answer themselves',
  coach: 'the person works it out: set it up, give a first step or a check; the answer only in an unknown’s answer, never stated',
  collaborate: 'lay out options, criteria, trade-offs, evidence and assumptions; the judgement and the decision stay the person’s',
  execute: 'do what was asked, with little or no commentary',
  support: 'care first, plainly; only the structure that helps',
};

/** The allocation as the model reads it: the contract, what the person's words fixed, and the responsibility. */
export function allocationText(a: Allocated): string {
  const c = a.draft.contract;
  const fixed = a.draft.locked.length ? `fixed by the person’s words: ${a.draft.locked.join(', ')}` : '';
  return [contractText(c), fixed, `responsibility (${c.responsibility}): ${RESPONSIBILITY_LINE[c.responsibility]}`].filter(Boolean).join('\n');
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown, n: number, each = 60): string[] => [...new Set((Array.isArray(v) ? v : []).map((x) => clip(x, each)).filter(Boolean))].slice(0, n);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The draft refined by the model's own allocation: the objective and scope completed (never losing what the policies
 * require), levels moved within the bounds (never a level the person's words fixed), and a reallocation past the bounds
 * accepted only with a reason, one step at most, and never against the person's words or a safety concern.
 */
export function refineContract(a: Allocated, raw: Record<string, unknown> | null): AllocationContract {
  const d = a.draft;
  const c: AllocationContract = JSON.parse(JSON.stringify(d.contract));
  if (!raw) return c;
  const objective = clip(raw.objective, 140);
  if (objective) c.objective = objective;
  const sc = obj(raw.scope) ?? raw;
  c.scope.essential = [...new Set([...c.scope.essential, ...list(sc.essential, 8)])].slice(0, 10);
  c.scope.supporting = list(sc.supporting, 8).filter((x) => !c.scope.essential.some((e) => same(e, x)));
  // what the person or the policies need is never deferred or excluded by the model
  const needed = (x: string) => c.scope.essential.some((e) => same(e, x));
  c.scope.deferred = list(sc.deferred, 8).filter((x) => !needed(x));
  c.scope.excluded = [...new Set([...c.scope.excluded, ...list(sc.excluded, 12).filter((x) => !needed(x))])].slice(0, 16);
  // levels: within the bounds, the person's fixed levels untouched
  const lv = obj(raw.levels) ?? {};
  for (const dim of DIMS) {
    if (d.locked.includes(dim) || !isLevel(dim, lv[dim])) continue;
    const next = clampLevel(dim, lv[dim] as never, c.bounds[dim] as never) as LevelName<Dim>;
    if (next !== c.levels[dim]) {
      c.why.push({ dim, why: `refined from ${c.levels[dim]} to ${next} within what the policies allow`, by: 'model' });
      (c.levels as Record<Dim, string>)[dim] = next;
    }
  }
  // a justified reallocation past the bounds
  for (const r of (Array.isArray(raw.reallocate) ? raw.reallocate : []).slice(0, 4)) {
    const x = obj(r);
    const dim = x && (DIMS as string[]).includes(String(x.dim)) ? (x.dim as Dim) : null;
    if (!dim || !isLevel(dim, x?.to)) continue;
    const to = x!.to as LevelName<Dim>;
    const why = clip(x!.why, 200);
    const from = c.levels[dim] as LevelName<Dim>;
    if (to === from) continue;
    const [lo, hi] = c.bounds[dim] as [LevelName<Dim>, LevelName<Dim>];
    const k = rank(dim, to);
    const within = k >= rank(dim, lo) && k <= rank(dim, hi);
    const oneStep = k >= rank(dim, lo) - 1 && k <= rank(dim, hi) + 1;
    const accepted = !!why && why.split(/\s+/).length >= 3 && !d.locked.includes(dim) && !a.signals.safety && (within || oneStep);
    c.reallocated.push({ dim, from, to, why: why || '(no reason given)', accepted });
    if (accepted) {
      (c.levels as Record<Dim, string>)[dim] = to;
      if (k < rank(dim, lo)) (c.bounds as Record<Dim, [string, string]>)[dim] = [to, hi];
      if (k > rank(dim, hi)) (c.bounds as Record<Dim, [string, string]>)[dim] = [lo, to];
      c.why.push({ dim, why, by: 'model:reallocate' });
    }
  }
  // components: an answer may be held back only when the person is working it out
  c.components = (Array.isArray(raw.components) ? raw.components : [])
    .map(sanitizeComponent)
    .filter((x): x is ComponentAllocation => !!x)
    .map((x) => (x.attention === 'concealed' && c.responsibility !== 'coach' ? { ...x, attention: 'visible' as const } : x))
    .slice(0, 60);
  // disclosures: the model may add one, never take one away
  for (const x of Array.isArray(raw.disclose) ? raw.disclose : []) if ((DISCLOSURES as readonly string[]).includes(String(x)) && !c.disclose.includes(x as Disclosure)) c.disclose.push(x as Disclosure);
  if (!c.objective && typeof raw.goal === 'string') c.objective = clip(raw.goal, 140);
  return c;
}

/** The operations the model's component allocations make: its own attention choices, held to the contract. */
function attentionOps(c: AllocationContract, ops: readonly RepOp[]): RepOp[] {
  const ids = new Set(ops.filter((o) => o.op === 'add').map((o) => String(obj((o as { item: unknown }).item)?.id ?? '')).filter(Boolean));
  const out: RepOp[] = [];
  for (const x of c.components) {
    if (!ids.has(x.id)) continue;
    if (x.attention !== 'visible' || x.role === 'supporting') out.push({ op: 'attend', id: x.id, ...(x.attention !== 'visible' ? { attention: x.attention } : {}), role: x.role, ...(x.levels ? { levels: x.levels } : {}) });
  }
  return out;
}

/** The workspace allocation a turn records: the objective once resolved, and instructions the person made standing. */
function workspaceOps(a: Allocated, c: AllocationContract, rep: Representation): RepOp[] {
  const set: Extract<RepOp, { op: 'allocate' }>['set'] = {};
  if (c.objective && !rep.allocation?.objective && a.signals.intent.kind !== 'refine') set.objective = c.objective;
  if (a.signals.explicit.standing) {
    const ex: Partial<Omit<Explicit, 'at'>> = {};
    for (const dim of a.draft.locked) if (dim === 'depth' || dim === 'math' || dim === 'technical' || dim === 'interaction' || dim === 'density') (ex as Record<string, string>)[dim] = c.levels[dim];
    if (a.signals.asked.responsibility) ex.responsibility = c.responsibility;
    if (Object.keys(ex).length) set.explicit = ex;
  }
  // a deferred concept taken up is no longer deferred
  if (a.signals.adjust?.move === 'explore' && a.signals.adjust.concept) set.undefer = [a.signals.adjust.concept];
  return Object.keys(set).length ? [{ op: 'allocate', set }] : [];
}

/**
 * A creative collection's steering poles, as the model chose them for the task (two to four, each a pair of words that
 * means something here: "Playful" and "Sophisticated" for a name). Kept when a collection starts or has none yet; the
 * person's own leans are never replaced (lib/new-logos/allocator/state.ts mergeCreative).
 */
function creativeOps(c: AllocationContract, rep: Representation, turn: ModelTurn): RepOp[] {
  const g = c.generation;
  if (!g || !turn.steer.length) return [];
  const have = rep.allocation?.creative?.dims ?? [];
  if (have.length >= 2 && g.move !== 'generate') return [];
  const dims = turn.steer.filter((d) => d.low.toLowerCase() !== d.high.toLowerCase()).slice(0, 4);
  return dims.length >= 2 ? [{ op: 'allocate', set: { creative: { dims } } }] : [];
}

/** What the person said in words this turn, to keep for the session (the page holds it; standing ones are kept above). */
export function explicitOf(a: Allocated, c: AllocationContract): Omit<Explicit, 'at'> | null {
  const ex: Partial<Omit<Explicit, 'at'>> = {};
  for (const dim of a.draft.locked) if (dim === 'depth' || dim === 'math' || dim === 'technical' || dim === 'interaction' || dim === 'density') (ex as Record<string, string>)[dim] = c.levels[dim];
  if (a.signals.asked.responsibility || a.signals.adjust?.move === 'myself' || a.signals.adjust?.move === 'answer' || a.signals.adjust?.move === 'walk') ex.responsibility = c.responsibility;
  return Object.keys(ex).length ? ex : null;
}

export interface TurnMetrics {
  ms: number;
  /** model calls made for this turn (the first is the person's; the rest are the system's own) */
  calls: number;
  repairs: number;
  /** the validation failures that needed the model again, and those narrowed here */
  needed: number;
  narrowed: number;
  fast: boolean;
  intent: string;
  measure: Measure;
}

export interface TurnOutcome {
  ok: boolean;
  turn: ModelTurn;
  contract: AllocationContract;
  findings: Finding[];
  metrics: TurnMetrics;
  /** said in words this turn (for the page's session state) */
  explicit: Omit<Explicit, 'at'> | null;
}

export interface TurnDeps {
  /** asks the model once and returns its raw text; attempt 0 is the person's call, later attempts the system's own */
  ask: (o: { attempt: number; previous?: string; note?: string; maxTokens: number }) => Promise<string>;
  /** milliseconds left before the request's deadline */
  left: () => number;
  now: () => number;
  /** an error the caller must answer itself, never swallowed by a repair that failed */
  fatal?: (e: unknown) => boolean;
}

export interface TurnInput {
  allocated: Allocated;
  rep: Representation;
  said: string;
  turn: string;
  /** what discovery was given to draw on (an idea may claim to come from these and nothing else) */
  provenance?: { drawn: ReadonlySet<string>; urls: ReadonlySet<string> };
}

/** One turn through the allocator: the model asked (with one repair at most), its proposal held to the contract. */
export async function runTurn(input: TurnInput, deps: TurnDeps): Promise<TurnOutcome> {
  const started = deps.now();
  const { allocated: a, rep } = input;
  const budget = a.draft.budget;
  let calls = 0;
  let repairs = 0;
  const usable = (t: ModelTurn) => t.parsed && applyRepOps(rep, t.ops, { by: 'ai', at: deps.now(), turn: input.turn }).rep.items.length > 0 && (t.ops.length > 0 || rep.items.length > 0 || t.commands.length > 0);

  let text = await deps.ask({ attempt: calls++, maxTokens: budget.maxTokens });
  let turn = readModelOutput(text);
  if (!usable(turn) && deps.left() > 10_000) {
    const again = await deps.ask({ attempt: calls++, previous: text, note: REPAIR_NOTE, maxTokens: budget.maxTokens });
    const second = readModelOutput(again);
    if (usable(second)) {
      turn = second;
      text = again;
    }
  }
  const metricsOf = (v: { findings: Finding[]; measure: Measure }): TurnMetrics => ({
    ms: deps.now() - started,
    calls,
    repairs,
    needed: v.findings.filter((f) => f.fix === 'repair').length,
    narrowed: v.findings.filter((f) => f.fix === 'narrow').length,
    fast: a.draft.fast,
    intent: a.signals.intent.kind,
    measure: v.measure,
  });
  if (!usable(turn)) {
    const empty: Measure = { added: 0, visible: 0, words: 0, primary: 0, controls: 0, equations: 0, relations: 0 };
    return { ok: false, turn, contract: a.draft.contract, findings: [], metrics: metricsOf({ findings: [], measure: empty }), explicit: null };
  }

  const check = (t: ModelTurn) => {
    const contract = refineContract(a, t.allocation);
    const ops = [...t.ops, ...attentionOps(contract, t.ops)];
    // an explanation or a calculation at a foundational allocation is held to the concepts in scope (what nobody asked
    // about is deferred) — not a diagnosis, a decision or an exploration, whose observations, possibilities and
    // options are new by nature, and not "what moves it", whose factors are the answer
    const strict = ['concept', 'fact', 'calculate', 'practice'].includes(contract.intent) && rank('depth', contract.levels.depth) <= rank('depth', 'foundational') && a.signals.asked.depth !== 'more' && a.signals.moving !== 'factors';
    const v = validate(ops, t.commands, contract, { said: input.said, read: t.read, rep, at: deps.now(), turn: input.turn, strict, ...(input.provenance ? { provenance: input.provenance } : {}) });
    return { contract, v };
  };
  let { contract, v } = check(turn);
  if (v.findings.some((f) => f.fix === 'repair') && budget.repair && deps.left() > 15_000) {
    try {
      repairs++;
      const again = await deps.ask({ attempt: calls++, previous: text, note: repairNote(v, contractText(contract)), maxTokens: budget.maxTokens });
      const second = readModelOutput(again);
      if (usable(second)) {
        const r = check(second);
        if (r.v.score < v.score) {
          turn = second;
          contract = r.contract;
          v = r.v;
        }
      }
    } catch (e) {
      // the first proposal stands, narrowed; what the caller must say itself (the week's tokens spent) goes up
      if (deps.fatal?.(e)) throw e;
    }
  }
  const ops = [...v.ops, ...workspaceOps(a, contract, rep), ...creativeOps(contract, rep, turn)];
  return { ok: true, turn: { ...turn, ops, commands: v.commands }, contract, findings: v.findings, metrics: metricsOf(v), explicit: explicitOf(a, contract) };
}

/** What the page is told of the allocation (the contract's binding parts and its metrics; never shown as such). */
export function allocationSummary(o: TurnOutcome) {
  const c = o.contract;
  return {
    v: c.v,
    objective: c.objective,
    intent: c.intent,
    responsibility: c.responsibility,
    levels: c.levels,
    scope: c.scope,
    disclose: c.disclose,
    target: c.target,
    evolve: c.evolve,
    reallocated: c.reallocated,
    rules: c.rules,
    exploration: c.exploration ?? null,
    generation: c.generation ?? null,
    explicit: o.explicit,
    findings: o.findings.map((f) => ({ kind: f.kind, fix: f.fix })),
    metrics: o.metrics,
  };
}

export type { Adjustment, StateSummary };
export { atRank, LEVELS };
