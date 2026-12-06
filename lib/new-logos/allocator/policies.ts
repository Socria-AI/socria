// lib/new-logos/allocator/policies.ts — THE DETERMINISTIC POLICIES: what software decides before any model is asked.
//
// From the signals of a request, a draft contract: the preferred level on every dimension and the bounds the model may
// refine within, who carries the cognitive work, what must stay visible, which components the request is about, and
// whether what is there should evolve rather than be added to. Each decision records the rule that made it and why.
//
// The order of precedence is fixed: what the person says in this request, then the workspace's standing instructions
// (given in words earlier), then the intent's defaults, and only last the person's recent behaviour — which moves a
// level by one step at most, and never past anything said in words. A consequential decision stays the person's
// whatever is asked; distress is met with care before structure; a fact is answered.
//
// Pure: no I/O.

import { ALLOCATION_VERSION, GEN_MOVES, IDEA_MOVES, LEVELS, LIMITS, OPEN_BOUNDS, atRank, clampLevel, rank, type AllocationContract, type Bounds, type Breadth, type Dim, type Disclosure, type Exploration, type GenMove, type Generation, type IdeaMove, type Intent, type LevelName, type Levels, type Novelty, type Research, type Responsibility, type Thinking, type Toward } from './contract';
import { prefsOf, steerWords } from '../generation/prefs';
import type { Signals } from './signals';
import type { Explicit } from './state';
import type { RepItem, Representation } from '../representation';

export interface Draft {
  contract: AllocationContract;
  /** dimensions fixed by the person's words: neither the model nor behaviour may move them */
  locked: Dim[];
  budget: { maxTokens: number; reasoning: 'standard' | 'deep'; repair: boolean };
  /** answered in one short pass: no semantic repair beyond readability */
  fast: boolean;
}

type Spec = { levels: Levels; bounds: Bounds; responsibility: Responsibility; disclose: Disclosure[]; why: string; excluded?: string[] };

const L = <D extends Dim>(_d: D, v: LevelName<D>) => v;
const MATH_TOPIC = /\b(derivative|differentiat\w*|chain rule|product rule|quotient rule|integra\w*|limit|calculus|function|equation|algebra|logarithm|exponent\w*|probability|statistic\w*|variance|standard deviation|matrix|matrices|vector|eigen\w*|trigonometr\w*|sine|cosine|polynomial|quadratic|series|sequence|proof|theorem)\b/i;
const LEARNING = /\b(how do i|how can i|help me|teach me|show me how|i don'?t (get|understand)|explain)\b/i;
const BUSINESS = /\b(startup|start-up|business|customers?|market|revenue|pricing|product|launch|students|clients|segment|strategy|investors?)\b/i;

/** The defaults an intent starts from. */
function base(s: Signals): Spec {
  const q = s.quantitative;
  const mathTopic = MATH_TOPIC.test(s.said);
  switch (s.intent.kind) {
    case 'fact':
      return {
        levels: { reasoning: 'recall', depth: 'core', math: s.asked.math === 'calculate' ? 'numeric' : 'none', technical: 'plain', visual: 'text', density: 'minimal', interaction: 'static' },
        bounds: { ...OPEN_BOUNDS, reasoning: ['recall', 'reasoned'], depth: ['core', 'foundational'], math: ['none', 'numeric'], technical: ['plain', 'defined'], visual: ['text', 'elements'], density: ['minimal', 'concise'], interaction: ['static', 'inspect'] },
        responsibility: 'answer',
        disclose: [],
        why: 'a question with a settled answer: the answer itself, in a sentence',
      };
    case 'concept':
      if (mathTopic)
        return {
          levels: { reasoning: 'reasoned', depth: 'foundational', math: 'symbolic', technical: 'defined', visual: 'elements', density: 'concise', interaction: 'inspect' },
          bounds: { ...OPEN_BOUNDS, depth: ['core', 'intermediate'], math: ['numeric', 'formal'], visual: ['elements', 'composition'], density: ['minimal', 'standard'], interaction: ['static', 'focused'], reasoning: ['recall', 'analytical'] },
          responsibility: 'explain',
          disclose: [],
          why: 'a mathematical idea: the rule, one worked example, and a picture only where it shows something',
        };
      return {
        levels: { reasoning: 'reasoned', depth: 'foundational', math: q ? 'numeric' : 'none', technical: 'defined', visual: q ? 'diagram' : 'elements', density: 'concise', interaction: 'inspect' },
        bounds: { ...OPEN_BOUNDS, depth: ['core', 'intermediate'], math: ['none', q ? 'symbolic' : 'numeric'], visual: ['text', q ? 'composition' : 'diagram'], density: ['minimal', 'standard'], interaction: ['static', 'focused'], reasoning: ['recall', 'analytical'] },
        responsibility: 'explain',
        disclose: [],
        why: q ? 'a relationship between quantities, at a foundational level: one labelled picture of it and the definitions it needs' : 'an idea to understand: its definition and what makes it work, briefly',
      };
    case 'calculate':
      return {
        levels: { reasoning: 'analytical', depth: 'core', math: 'symbolic', technical: 'defined', visual: 'elements', density: 'concise', interaction: 'static' },
        bounds: { ...OPEN_BOUNDS, depth: ['core', 'intermediate'], math: ['numeric', 'formal'], visual: ['elements', 'diagram'], density: ['minimal', 'standard'], interaction: ['static', 'focused'] },
        responsibility: LEARNING.test(s.said) ? 'guide' : 'answer',
        disclose: [],
        why: 'a quantity to work out: the engine computes it; the result and the relationship behind it',
      };
    case 'practice':
      return {
        levels: { reasoning: 'reasoned', depth: 'foundational', math: mathTopic ? 'symbolic' : 'numeric', technical: 'defined', visual: 'elements', density: 'concise', interaction: 'inspect' },
        bounds: { ...OPEN_BOUNDS, visual: ['elements', 'diagram'], density: ['minimal', 'standard'], interaction: ['inspect', 'focused'] },
        responsibility: 'coach',
        disclose: [],
        why: 'practice: the person does the work; the problem, a check, and hints only when asked',
      };
    case 'explore':
      return {
        levels: { reasoning: 'analytical', depth: 'foundational', math: q ? 'numeric' : 'none', technical: 'defined', visual: 'elements', density: 'standard', interaction: 'inspect' },
        bounds: { ...OPEN_BOUNDS, visual: ['text', 'diagram'], density: ['concise', 'standard'], interaction: ['static', 'focused'], math: ['none', q ? 'symbolic' : 'numeric'], depth: ['core', 'intermediate'] },
        responsibility: 'collaborate',
        disclose: [],
        why: 'possibilities to explore: a few genuinely different options, each with why it might work',
      };
    case 'decide':
      return {
        levels: { reasoning: 'analytical', depth: 'foundational', math: /\d/.test(s.said) ? 'numeric' : 'none', technical: 'defined', visual: 'diagram', density: 'standard', interaction: 'inspect' },
        bounds: { ...OPEN_BOUNDS, visual: ['elements', 'composition'], density: ['concise', 'standard'], math: ['none', 'symbolic'], interaction: ['static', 'focused'], depth: ['core', 'intermediate'] },
        responsibility: 'collaborate',
        disclose: ['assumptions'],
        why: 'a choice with consequences: the options against the criteria that matter, the trade-offs and assumptions; the decision is the person’s',
        excluded: BUSINESS.test(s.said) ? ['a full business plan', 'implementation steps', 'detailed financial projections'] : ['a plan for carrying out the decision'],
      };
    case 'diagnose':
      if (s.interpersonal)
        return {
          levels: { reasoning: 'analytical', depth: 'foundational', math: 'none', technical: 'plain', visual: 'elements', density: 'standard', interaction: 'inspect' },
          bounds: { ...OPEN_BOUNDS, visual: ['text', 'elements'], density: ['concise', 'standard'], math: ['none', 'none'], interaction: ['static', 'inspect'], depth: ['core', 'intermediate'], technical: ['plain', 'defined'] },
          responsibility: 'collaborate',
          disclose: ['uncertainty'],
          why: 'someone else’s reasons: what is known, a few plausible explanations held open, what would tell them apart; no conclusions about anyone’s mind',
          excluded: ['diagnoses of anyone’s psychology', 'claims about what someone else thinks or feels'],
        };
      return {
        levels: { reasoning: 'analytical', depth: 'foundational', math: 'none', technical: 'defined', visual: 'elements', density: 'standard', interaction: 'inspect' },
        bounds: { ...OPEN_BOUNDS, visual: ['text', 'diagram'], density: ['concise', 'standard'], math: ['none', 'numeric'], interaction: ['static', 'focused'], depth: ['core', 'intermediate'] },
        responsibility: 'collaborate',
        disclose: ['uncertainty'],
        why: 'causes of something observed: the observations, the possible causes held open, and what would tell them apart',
      };
    case 'create':
      if (s.asked.interaction === 'model')
        return {
          levels: { reasoning: 'analytical', depth: 'intermediate', math: 'symbolic', technical: 'defined', visual: 'model', density: 'standard', interaction: 'exploratory' },
          bounds: { ...OPEN_BOUNDS, visual: ['diagram', 'model'], interaction: ['focused', 'exploratory'], math: ['numeric', 'formal'], depth: ['foundational', 'advanced'], density: ['concise', 'rich'] },
          responsibility: 'execute',
          disclose: ['assumptions'],
          why: 'a model was asked for: built to be operated, with the variables that matter, accurate calculations and its assumptions',
        };
      return {
        levels: { reasoning: 'reasoned', depth: 'foundational', math: 'none', technical: 'defined', visual: 'elements', density: 'concise', interaction: 'inspect' },
        bounds: { ...OPEN_BOUNDS, visual: ['text', 'composition'], density: ['minimal', 'standard'], interaction: ['static', 'focused'] },
        responsibility: 'execute',
        disclose: [],
        why: 'something to make: made as asked, without commentary',
      };
    case 'support':
      return {
        levels: { reasoning: 'reasoned', depth: 'core', math: 'none', technical: 'plain', visual: 'text', density: 'minimal', interaction: 'static' },
        bounds: { ...OPEN_BOUNDS, visual: ['text', 'elements'], density: ['minimal', 'concise'], interaction: ['static', 'inspect'], math: ['none', 'none'], depth: ['core', 'foundational'], technical: ['plain', 'plain'] },
        responsibility: 'support',
        disclose: s.safety ? ['safety'] : [],
        why: 'a person in difficulty: care first, plainly; structure only where it helps',
      };
    case 'clarify':
      return {
        levels: { reasoning: 'reasoned', depth: 'core', math: 'none', technical: 'plain', visual: 'text', density: 'minimal', interaction: 'static' },
        bounds: { ...OPEN_BOUNDS, visual: ['text', 'elements'], density: ['minimal', 'minimal'], interaction: ['static', 'static'], math: ['none', 'none'], depth: ['core', 'core'] },
        responsibility: 'collaborate',
        disclose: [],
        why: 'too unclear to represent: the one or two questions that would let it be represented properly',
      };
    case 'refine':
      // replaced by refine() below; a neutral start
      return { levels: { ...current(s) }, bounds: { ...OPEN_BOUNDS }, responsibility: 'explain', disclose: [], why: 'a change to what is there' };
  }
}

/** The levels a set of components shows now (for refining them): read from their own allocation or their kinds. */
export function levelsOf(items: readonly RepItem[]): Levels {
  const kinds = new Set(items.map((i) => i.kind));
  const visible = items.filter((i) => !i.alloc?.attention);
  const controls = visible.filter((i) => i.kind === 'variable').length;
  const equations = visible.filter((i) => i.kind === 'equation').length;
  const primary = items.filter((i) => ['plot', 'matrix', 'timeline', 'sequence', 'diagram', 'space'].includes(i.kind)).length;
  const own = items.map((i) => (i.alloc?.levels ?? {}) as Record<string, string | undefined>);
  const pick = <D extends Dim>(d: D, fallback: LevelName<D>): LevelName<D> => {
    const ranks = own.map((o) => o[d]).filter((v): v is string => typeof v === 'string').map((v) => rank(d, v as LevelName<D>));
    return ranks.length ? atRank(d, Math.max(...ranks)) : fallback;
  };
  return {
    reasoning: pick('reasoning', 'reasoned'),
    depth: pick('depth', items.length > 9 ? 'intermediate' : 'foundational'),
    math: pick('math', equations > 3 ? 'formal' : equations ? 'symbolic' : kinds.has('metric') ? 'numeric' : 'none'),
    technical: pick('technical', 'defined'),
    visual: pick('visual', primary > 1 || (primary && controls > 1) ? (controls > 1 ? 'model' : 'composition') : primary ? 'diagram' : items.length > 1 ? 'elements' : 'text'),
    density: pick('density', items.length > 9 ? 'rich' : items.length > 5 ? 'standard' : items.length > 2 ? 'concise' : 'minimal'),
    interaction: pick('interaction', controls > 2 ? 'exploratory' : controls ? 'focused' : 'inspect'),
  };
}

function current(s: Signals): Levels {
  return { reasoning: 'reasoned', depth: 'foundational', math: 'none', technical: 'defined', visual: 'elements', density: 'concise', interaction: 'inspect', ...(s.workspace?.explicit ? explicitLevels(s.workspace.explicit) : {}) };
}

const explicitLevels = (e: Explicit): Partial<Levels> => ({
  ...(e.depth ? { depth: e.depth } : {}),
  ...(e.math ? { math: e.math } : {}),
  ...(e.technical ? { technical: e.technical } : {}),
  ...(e.interaction ? { interaction: e.interaction } : {}),
  ...(e.density ? { density: e.density } : {}),
});

const step = <D extends Dim>(d: D, v: LevelName<D>, by: number): LevelName<D> => atRank(d, rank(d, v) + by);
const maxL = <D extends Dim>(d: D, a: LevelName<D>, b: LevelName<D>): LevelName<D> => (rank(d, a) >= rank(d, b) ? a : b);
const minL = <D extends Dim>(d: D, a: LevelName<D>, b: LevelName<D>): LevelName<D> => (rank(d, a) <= rank(d, b) ? a : b);

/** A working draft: levels, bounds and the record of why. */
class Work {
  levels: Levels;
  bounds: Bounds;
  responsibility: Responsibility;
  disclose = new Set<Disclosure>();
  locked = new Set<Dim>();
  rules: string[] = [];
  why: AllocationContract['why'] = [];
  excluded: string[] = [];
  essential: string[] = [];
  constructor(spec: Spec) {
    this.levels = { ...spec.levels };
    this.bounds = { ...spec.bounds };
    this.responsibility = spec.responsibility;
    for (const d of spec.disclose) this.disclose.add(d);
    this.excluded = [...(spec.excluded ?? [])];
  }
  /** set a level, widening the bounds to include it (a policy decided it) */
  set<D extends Dim>(d: D, v: LevelName<D>, rule: string, why: string, lock = false) {
    if (this.locked.has(d) && !lock) return;
    this.levels[d] = v as Levels[D];
    const b = this.bounds[d];
    if (rank(d, v) < rank(d, b[0])) this.bounds[d] = [v, b[1]] as Bounds[D];
    if (rank(d, v) > rank(d, this.bounds[d][1])) this.bounds[d] = [this.bounds[d][0], v] as Bounds[D];
    if (lock) {
      this.locked.add(d);
      this.bounds[d] = [v, v] as Bounds[D];
    }
    this.note(d, rule, why);
  }
  /** narrow the upper bound (and the level with it) */
  cap<D extends Dim>(d: D, v: LevelName<D>, rule: string, why: string) {
    if (this.locked.has(d)) return;
    if (rank(d, this.bounds[d][1]) > rank(d, v)) this.bounds[d] = [minL(d, this.bounds[d][0], v), v] as Bounds[D];
    if (rank(d, this.levels[d]) > rank(d, v)) this.levels[d] = v as Levels[D];
    this.note(d, rule, why);
  }
  /** raise the lower bound (and the level with it) */
  floor<D extends Dim>(d: D, v: LevelName<D>, rule: string, why: string) {
    if (this.locked.has(d)) return;
    if (rank(d, this.bounds[d][0]) < rank(d, v)) this.bounds[d] = [v, maxL(d, this.bounds[d][1], v)] as Bounds[D];
    if (rank(d, this.levels[d]) < rank(d, v)) this.levels[d] = v as Levels[D];
    this.note(d, rule, why);
  }
  note(dim: AllocationContract['why'][number]['dim'], rule: string, why: string) {
    if (!this.rules.includes(rule)) this.rules.push(rule);
    if (why && !this.why.some((w) => w.dim === dim && w.by === `policy:${rule}`)) this.why.push({ dim, why, by: `policy:${rule}` });
  }
}

/** A refinement of what is there (an Omnibox control): the targets' current levels, moved as asked, and fixed. */
function refine(s: Signals, rep: Representation, w: Work) {
  const a = s.adjust!;
  const targets = a.target.map((r) => r.replace(/^r:/, ''));
  const items = targets.length ? rep.items.filter((i) => targets.includes(i.id)) : rep.items;
  const cur = levelsOf(items.length ? items : rep.items);
  w.levels = { ...cur };
  w.bounds = Object.fromEntries((Object.keys(LEVELS) as Dim[]).map((d) => [d, [cur[d], cur[d]]])) as Bounds;
  const move = <D extends Dim>(d: D, by: number, why: string) => w.set(d, step(d, w.levels[d], by), `refine:${a.move}`, why, true);
  switch (a.move) {
    case 'simpler':
      move('depth', -1, 'asked for it simpler');
      move('density', -1, 'asked for it simpler');
      move('math', -1, 'asked for it simpler');
      move('technical', -1, 'asked for it simpler');
      w.set('visual', minL('visual', cur.visual, 'diagram'), 'refine:simpler', 'asked for it simpler', true);
      w.set('interaction', minL('interaction', cur.interaction, 'inspect'), 'refine:simpler', 'asked for it simpler', true);
      break;
    case 'deeper':
      move('depth', +1, a.concept ? `asked to go deeper into ${a.concept}` : 'asked to go deeper');
      move('reasoning', +1, 'asked to go deeper');
      if (a.concept) w.essential.push(a.concept);
      w.bounds.density = [cur.density, step('density', cur.density, +1)];
      w.bounds.visual = [cur.visual, step('visual', cur.visual, +1)];
      w.bounds.math = [cur.math, step('math', cur.math, +1)];
      break;
    case 'technical':
      move('technical', +1, 'asked for it more technically');
      move('depth', +1, 'asked for it more technically');
      w.bounds.math = [cur.math, step('math', cur.math, +1)];
      break;
    case 'math':
      w.set('math', maxL('math', step('math', cur.math, +1), 'symbolic'), 'refine:math', 'asked to see the mathematics', true);
      w.bounds.visual = [cur.visual, maxL('visual', cur.visual, 'elements')];
      w.bounds.density = [cur.density, step('density', cur.density, +1)];
      break;
    case 'interactive':
      w.set('interaction', maxL('interaction', step('interaction', cur.interaction, +1), 'focused'), 'refine:interactive', 'asked for it to be interactive', true);
      w.set('visual', maxL('visual', cur.visual, 'diagram'), 'refine:interactive', 'something to operate needs something to see it on', true);
      break;
    case 'trim':
      move('density', -1, 'asked to remove what is not needed');
      break;
    case 'walk':
      w.responsibility = 'guide';
      w.note('responsibility', 'refine:walk', 'asked to be walked through it: step by step');
      w.bounds.visual = [minL('visual', cur.visual, 'elements'), maxL('visual', cur.visual, 'diagram')];
      break;
    case 'myself':
      w.responsibility = 'coach';
      w.note('responsibility', 'refine:myself', 'wants to work it out: the answer is held back until asked for');
      break;
    case 'answer':
      w.responsibility = 'answer';
      w.note('responsibility', 'refine:answer', 'asked for the answer directly');
      break;
    case 'assumptions':
      w.disclose.add('assumptions');
      w.essential.push('the assumptions');
      w.note('scope', 'refine:assumptions', 'asked to see the assumptions');
      w.bounds.density = [cur.density, step('density', cur.density, +1)];
      break;
    case 'explore':
      if (a.concept) w.essential.push(a.concept);
      w.note('scope', 'refine:explore', a.concept ? `chose to explore ${a.concept}` : 'chose to explore further');
      w.bounds.depth = [cur.depth, step('depth', cur.depth, +1)];
      w.bounds.density = [minL('density', cur.density, 'concise'), 'standard'];
      w.bounds.visual = [cur.visual, step('visual', cur.visual, +1)];
      w.bounds.math = [cur.math, step('math', cur.math, +1)];
      w.bounds.interaction = [cur.interaction, step('interaction', cur.interaction, +1)];
      break;
  }
}

/** The draft contract for a request: deterministic, justified, before any model is asked. */
export function draftAllocation(s: Signals, rep: Representation): Draft {
  const spec = base(s);
  const w = new Work(spec);
  w.note('intent', `intent:${s.intent.kind}`, spec.why);
  if (s.intent.kind === 'refine' && s.adjust) refine(s, rep, w);

  // 1. what the person says in this request (locks the dimension)
  const a = s.asked;
  if (a.depth === 'less') {
    w.set('depth', step('depth', w.levels.depth, -1), 'asked:less', 'asked for it simpler or briefer', true);
    w.set('density', step('density', w.levels.density, -1), 'asked:less', 'asked for it simpler or briefer', true);
    w.cap('visual', s.asked.interaction === 'model' ? 'model' : 'diagram', 'asked:less', 'simpler: one picture at most');
    if (!a.math || a.math === 'none') w.cap('math', 'numeric', 'asked:less', 'simpler: no algebra unless asked');
  } else if (a.depth === 'more') {
    w.set('depth', maxL('depth', step('depth', w.levels.depth, +1), 'intermediate'), 'asked:more', 'asked for depth', true);
    w.floor('reasoning', 'analytical', 'asked:more', 'asked for depth');
    w.bounds.density = [w.bounds.density[0], maxL('density', w.bounds.density[1], 'rich')];
    w.set('density', step('density', w.levels.density, +1), 'asked:more', 'asked for depth');
  }
  if (a.technical === 'less') w.set('technical', 'plain', 'asked:plain', 'asked for plain words', true);
  else if (a.technical === 'more') w.set('technical', 'specialist', 'asked:technical', 'asked for it technically', true);
  if (a.math === 'none') w.set('math', 'none', 'asked:no-math', 'asked for no mathematics', true);
  else if (a.math === 'show') w.floor('math', 'symbolic', 'asked:math', 'asked to see the mathematics'), (w.bounds.math = [w.bounds.math[0], 'formal']);
  else if (a.math === 'calculate') w.floor('math', s.intent.kind === 'fact' ? 'numeric' : 'symbolic', 'asked:calculate', 'a value to calculate'), (w.bounds.math = [w.bounds.math[0], maxL('math', w.bounds.math[1], 'symbolic')]);
  if (a.interaction === 'model') {
    w.set('interaction', 'exploratory', 'asked:model', 'a model to operate was asked for', true);
    w.floor('visual', 'model', 'asked:model', 'a model was asked for');
  } else if (a.interaction === 'interactive') {
    w.set('interaction', maxL('interaction', w.levels.interaction, 'focused'), 'asked:interactive', 'asked for something interactive', true);
    w.floor('visual', 'diagram', 'asked:interactive', 'something to operate needs something to see it on');
  }
  const quoted = s.explicit.evidence.length ? ` (“${s.explicit.evidence[0]}”)` : '';
  if (a.responsibility) {
    if (s.intent.kind === 'decide' && a.responsibility === 'answer') {
      // “decide for me” is answered, and not by deciding: a view, its reasons and what would change it; the choice
      // stays theirs
      w.responsibility = 'collaborate';
      w.essential.push('a recommendation, as a proposal: its reasons and what would change it');
      w.note('responsibility', 'human:decision', 'a consequential decision stays the person’s: a recommendation is proposed, with its reasons and what would change it in view');
    } else {
      w.responsibility = a.responsibility;
      w.note('responsibility', `asked:${a.responsibility}`, a.responsibility === 'coach' ? `wants to work it out${quoted}: the answer is held back until asked for` : a.responsibility === 'answer' ? `asked for the answer directly${quoted}` : 'asked to be taken through it step by step');
    }
  } else if (s.intent.kind === 'decide' && s.explicit.recommend) {
    w.essential.push('a recommendation, as a proposal: its reasons and what would change it');
    w.note('responsibility', 'human:recommend', 'a view was asked for: proposed with its reasons, the choice left with the person');
  }
  // what the person said they are (words, never behaviour)
  if (s.explicit.expertise === 'novice' && !a.technical) w.cap('technical', 'defined', 'said:novice', 'said they are new to this: every term explained');
  if (s.explicit.expertise === 'expert' && !a.technical) w.set('technical', 'specialist', 'said:expert', 'said they know the field: its terms can be assumed');
  if (a.brevity) w.cap('density', 'minimal', 'asked:brief', 'asked for it briefly');

  // a question about what moves a relationship: the factors are the answer, so the person can move them (every one
  // of several factors; the one change asked about)
  if (s.moving && (s.intent.kind === 'concept' || s.intent.kind === 'explore' || s.intent.kind === 'diagnose') && !a.interaction) {
    const to = s.moving === 'factors' ? 'exploratory' : 'focused';
    w.bounds.interaction = [w.bounds.interaction[0], maxL('interaction', w.bounds.interaction[1], to)];
    w.floor('interaction', to, `moving:${s.moving}`, s.moving === 'factors' ? 'what moves the relationship is the answer: each factor a control to move' : 'one change asked about: the control for it, and what follows');
    w.floor('visual', 'diagram', `moving:${s.moving}`, 'a relationship to watch move');
  }

  // 2. what is at stake
  if (s.stakes.consequential && s.intent.kind !== 'fact') {
    // rigour (and the deeper model) where a mistake would cost the person: health, law, money, safety, career, a
    // relationship; a choice of their own is reasoned analytically, its consequences disclosed
    if (s.stakes.areas.length) w.floor('reasoning', 'rigorous', 'stakes', 'something consequential is at stake: reasoned with care');
    else w.floor('reasoning', 'analytical', 'stakes', 'a choice with consequences: the factors weighed');
    if (s.intent.kind !== 'support' && s.intent.kind !== 'create') w.disclose.add('uncertainty');
    if (s.stakes.areas.includes('health') || s.stakes.areas.includes('safety')) w.disclose.add('safety');
    if (s.intent.kind === 'decide' || s.stakes.areas.some((x) => x === 'career' || x === 'money' || x === 'relationship')) {
      if (w.responsibility === 'answer' || w.responsibility === 'execute') {
        w.responsibility = 'collaborate';
        w.note('responsibility', 'human:consequence', 'a consequential choice stays the person’s');
      }
    }
  }
  if (s.safety) {
    w.responsibility = 'support';
    w.disclose.add('safety');
    w.cap('visual', 'elements', 'safety', 'risk to the person: care and where to get help now, nothing else');
    w.cap('density', 'concise', 'safety', 'risk to the person: care and where to get help now, nothing else');
  }

  // 3. what is already there: evolve it, and allocate locally to what the request is about
  const targets = s.context.targets;
  const evolve = s.intent.kind === 'refine' || (s.context.followUp && (targets.length > 0 || s.context.related.length > 0));
  if (evolve && s.intent.kind !== 'refine') {
    w.note('scope', 'evolve', 'a follow-up to what is on the canvas: revise it rather than add beside it');
    if (!a.depth) w.cap('density', 'concise', 'evolve', 'an increment to what is there, not a new picture');
  }

  // 4. the workspace's standing instructions, then this session's explicit ones (words given earlier)
  const standing = [s.workspace?.explicit, s.state?.explicit].filter((e): e is Explicit => !!e);
  for (const e of standing)
    for (const [d, v] of Object.entries(explicitLevels(e)) as [Dim, LevelName<Dim>][]) {
      if (w.locked.has(d)) continue;
      w.set(d, v as never, 'standing', `a standing instruction for this workspace: ${d} ${v}`);
      w.bounds[d] = [v, v] as never;
    }
  for (const e of standing)
    if (e.responsibility && !a.responsibility && s.intent.kind !== 'support' && !(s.intent.kind === 'fact' && e.responsibility === 'coach')) {
      w.responsibility = e.responsibility;
      w.note('responsibility', 'standing', `a standing instruction for this workspace: ${e.responsibility}`);
    }
  // explicit instructions for the components this request is about
  const comps = s.state?.components ?? {};
  for (const ref of targets.map((t) => `r:${t}`)) {
    const e = comps[ref];
    if (!e) continue;
    for (const [d, v] of Object.entries(explicitLevels(e)) as [Dim, LevelName<Dim>][]) if (!w.locked.has(d)) w.set(d, v as never, 'standing:component', `an instruction given for ${ref}`);
  }

  // 5. last, and only tentatively: the person's recent behaviour (one step, within bounds, never past words)
  const t = s.state?.tendency;
  if (t?.detail && !a.depth && !w.locked.has('depth')) {
    const by = t.detail === 'more' ? 1 : -1;
    const next = clampLevel('depth', step('depth', w.levels.depth, by), w.bounds.depth);
    if (next !== w.levels.depth) {
      w.levels.depth = next;
      w.note('depth', 'tentative:detail', `recent signals lean towards ${t.detail} detail (tentative, reversible)`);
    }
  }

  // 6. an exploration: divergent or convergent, how many directions, how far from the obvious, whether to judge yet,
  // where discovery may draw from
  // (or a creative collection: generation — names, lines, terms, concepts — explored the same way, on candidates)
  const generation = generationFor(s, rep);
  const exploration = generation ? null : explorationFor(s, rep);
  if (generation) shapeGeneration(w, generation, s);
  if (exploration) shapeExploration(w, exploration, s);

  // scope seeds the model will complete
  const essential = [...w.essential, ...(s.intent.kind === 'decide' && s.options.length === 2 ? [...s.options, 'the criteria that decide between them'] : [])];
  const excluded = [...w.excluded, ...s.leaveOut];
  if (s.leaveOut.length) w.note('scope', 'asked:leave-out', `asked to leave out ${s.leaveOut.join(', ')}`);

  // levels always inside their bounds
  for (const d of Object.keys(LEVELS) as Dim[]) w.levels[d] = clampLevel(d, w.levels[d] as never, w.bounds[d] as never) as never;

  const kind = s.intent.kind;
  const fast = kind === 'fact' || kind === 'support' || kind === 'clarify';
  const contract: AllocationContract = {
    v: ALLOCATION_VERSION,
    objective: '',
    intent: kind,
    responsibility: w.responsibility,
    scope: { essential, supporting: [], deferred: [], excluded },
    levels: w.levels,
    bounds: w.bounds,
    disclose: [...w.disclose],
    target: targets.map((x) => `r:${x}`),
    evolve,
    components: [],
    why: w.why,
    reallocated: [],
    rules: w.rules,
    ...(exploration ? { exploration } : {}),
    ...(generation ? { generation } : {}),
  };
  if (exploration || generation) contract.evolve = false;
  return {
    contract,
    locked: [...w.locked],
    budget: {
      maxTokens: fast ? 900 : kind === 'create' || w.levels.visual === 'model' ? 3600 : kind === 'refine' ? 2400 : 3000,
      reasoning: w.levels.reasoning === 'rigorous' && kind !== 'support' ? 'deep' : 'standard',
      repair: !fast,
    },
    fast,
  };
}

const DIVERGE_MOVES = new Set<IdeaMove>(['start', 'explore', 'branch', 'diverge', 'discover']);
const BOTH_MOVES = new Set<IdeaMove>(['combine', 'connect']);

/** Whether a request is an exploration, and how it is allocated (pure; null: it is not one). */
export function explorationFor(s: Signals, rep: Representation): Exploration | null {
  const req = s.idea && (IDEA_MOVES as readonly string[]).includes(s.idea.move) ? (s.idea as typeof s.idea & { move: IdeaMove }) : null;
  if (s.idea && !req) return null;
  const ideasHere = rep.items.some((i) => i.kind === 'idea');
  const kind = s.intent.kind;
  if (!req) {
    if (['support', 'fact', 'calculate', 'practice', 'clarify', 'refine', 'diagnose'].includes(kind)) return null;
    const creative = s.creative.cue && (kind === 'explore' || kind === 'create' || kind === 'concept');
    const onIdeas = ideasHere && s.context.followUp && (s.creative.converge || s.creative.cue);
    if (!creative && !onIdeas) return null;
    if (kind === 'create' && s.asked.interaction === 'model') return null;
  }
  const move: IdeaMove = req?.move ?? (ideasHere && s.creative.converge ? 'practical' : ideasHere && s.context.followUp && s.context.targets.length ? 'explore' : 'start');
  const thinking: Thinking = DIVERGE_MOVES.has(move) ? 'diverge' : BOTH_MOVES.has(move) ? 'both' : 'converge';
  const targeted = (req?.target.length ?? 0) > 0 || s.context.targets.length > 0;
  const breadth: Breadth =
    thinking !== 'diverge' || (targeted && move !== 'start')
      ? 'few'
      : s.creative.many
        ? 'many'
        : s.creative.complex || s.creative.open || move === 'diverge'
          ? 'several'
          : 'few';
  const novelty: Novelty = s.creative.unconventional || move === 'discover' || move === 'diverge' ? 'far' : s.creative.practical || move === 'practical' ? 'familiar' : 'adjacent';
  const research: Research = move === 'organise' || move === 'dedupe' ? 'none' : move === 'discover' || (s.creative.research && thinking !== 'converge') ? 'external' : 'workspace';
  return {
    thinking,
    breadth,
    novelty,
    evaluate: thinking === 'converge',
    research,
    move,
    ...(req?.toward ? { toward: req.toward } : move === 'develop' ? { toward: 'concept' as Toward } : {}),
    ...(req?.assumption ? { assumption: req.assumption } : {}),
    ...(req?.field ? { field: req.field } : {}),
  };
}

/**
 * Whether a request asks for candidates (names, lines, terms, concepts, narratives, solutions), and how the collection
 * is allocated: the move, what the candidates are, how many directions and candidates are worth seeing at once (by
 * what they are: a name is a word, a concept a paragraph's worth), how far variations go, the steering in force (what
 * the person said first, then where they put the poles), what never to propose, the leanings inferred from what they
 * shortlisted and set aside, and how much to keep outside those leanings. Pure; null: not generative.
 */
export function generationFor(s: Signals, rep: Representation): Generation | null {
  const req = s.idea && (GEN_MOVES as readonly string[]).includes(s.idea.move) ? s.idea : null;
  if (!req && (s.idea || !s.generative.cue)) return null;
  if (!req && ['support', 'refine', 'practice'].includes(s.intent.kind)) return null;
  const move = (req?.move ?? 'generate') as GenMove;
  const here = rep.items.filter((i) => i.kind === 'candidate');
  const targets = (req?.target ?? []).map((r) => r.replace(/^r:/, '')).map((id) => rep.items.find((i) => i.id === id)).filter((i): i is RepItem => !!i);
  const targetForm = targets.find((i) => i.kind === 'candidate') as (RepItem & { form?: Generation['form'] }) | undefined;
  const form: Generation['form'] = req?.form ?? s.generative.form ?? targetForm?.form ?? (here.at(-1) as (RepItem & { form?: Generation['form'] }) | undefined)?.form ?? 'concept';
  const light = form === 'name' || form === 'term';
  const g = s.generative;
  const directions = move === 'generate' ? (g.few ? 2 : g.many ? 5 : light || form === 'phrase' ? 4 : 3) : move === 'direction' || move === 'surprise' ? 1 : 0;
  const per = light ? 4 : form === 'phrase' ? 3 : 2;
  const each =
    move === 'generate' || move === 'direction' || move === 'surprise'
      ? Math.min(LIMITS.generation.each, per + (g.many ? 1 : 0))
      : move === 'vary'
        ? per
        : move === 'blend'
          ? (light ? 3 : 1)
          : move === 'steer'
            ? targets.length ? Math.max(2, per - 1) : light ? 6 : 3
            : move === 'refine'
              ? 1
              : 0;
  const prefs = prefsOf(rep);
  const steer = [...new Set([...prefs.said, ...steerWords(prefs.dims), ...(req?.steer ? [req.steer] : [])])];
  const lean = prefs.inferred ? [...prefs.likes, ...prefs.dislikes.map((t) => `away from ${t}`)] : [];
  const research: Research = move === 'meaning' || move === 'check' || !!(req?.field ?? g.field) || /terminolog|etymolog|histor/i.test(`${req?.field ?? ''} ${s.said}`) ? 'external' : move === 'exclude' || move === 'compare' ? 'none' : 'workspace';
  return {
    move,
    form,
    directions,
    each,
    reach: g.far || move === 'surprise' || /\b(different|further|bolder|unexpected)\b/i.test(req?.steer ?? '') ? 'far' : 'close',
    keep: req?.keep ?? [],
    change: req?.change ?? [],
    steer,
    avoid: [...prefs.avoid],
    lean,
    open: ['generate', 'steer', 'direction'].includes(move) && prefs.likes.length >= 2 ? 1 : 0,
    research,
    ...(req?.field ?? g.field ? { field: (req?.field ?? g.field) as string } : {}),
    evaluate: move === 'compare',
  };
}

/** A creative collection's levels: a few words each, many at once, laid out in directions; a comparison gets its
 *  table. The person decides: candidates are laid out, never chosen for them. */
function shapeGeneration(w: Work, g: Generation, s: Signals) {
  w.note('scope', `generate:${g.move}`, `generative (${g.move}): ${g.form} candidates${g.directions ? `, ${g.directions} direction${g.directions === 1 ? '' : 's'}` : ''}${g.each ? `, ${g.each} each` : ''}${g.steer.length ? `, steered: ${g.steer.slice(0, 3).join('; ')}` : ''}`);
  if (w.responsibility !== 'support' && !s.asked.responsibility) {
    w.responsibility = 'collaborate';
    w.note('responsibility', 'human:creative', 'the person chooses: candidates laid out to explore, keep and develop, never one picked for them');
  }
  if (!w.locked.has('density')) {
    const d = g.directions * g.each > 12 || (g.form !== 'name' && g.form !== 'term' && g.directions * g.each > 6) ? 'rich' : 'standard';
    w.bounds.density = [w.bounds.density[0], maxL('density', w.bounds.density[1], d)];
    w.set('density', d, `generate:${g.move}`, `${g.directions ? g.directions * g.each : g.each} candidates at most in view`);
  }
  w.bounds.visual = [w.bounds.visual[0], maxL('visual', w.bounds.visual[1], 'composition')];
  if (g.move === 'compare') w.floor('visual', 'diagram', 'generate:compare', 'compared side by side: one table');
}

/** An exploration's levels: what the canvas may hold for it, justified. The person stays the author: possibilities
 *  are laid out, never chosen for them. */
function shapeExploration(w: Work, e: Exploration, s: Signals) {
  w.note('scope', `explore:${e.move}`, `${e.thinking === 'diverge' ? 'divergent' : e.thinking === 'converge' ? 'convergent' : 'divergent and convergent'} exploration (${e.move}): ${e.breadth} directions, ${e.novelty} novelty${e.evaluate ? ', judged where it helps' : ', not judged yet'}`);
  if (w.responsibility !== 'support' && !s.asked.responsibility) {
    w.responsibility = 'collaborate';
    w.note('responsibility', 'human:creative', 'the person is the author of their exploration: possibilities and connections laid out, never a winner chosen for them');
  }
  if (!w.locked.has('density')) {
    const d = e.breadth === 'many' ? 'rich' : e.breadth === 'several' || e.thinking === 'converge' ? 'standard' : 'concise';
    w.bounds.density = [w.bounds.density[0], maxL('density', w.bounds.density[1], d)];
    w.set('density', d, `explore:${e.breadth}`, `${LIMITS.breadth[e.breadth]} directions at most in view`);
  }
  w.bounds.visual = [w.bounds.visual[0], maxL('visual', w.bounds.visual[1], 'composition')];
  if (e.thinking === 'converge' || e.move === 'develop') {
    w.disclose.add('assumptions');
    // a comparison, steps, a timeline or a model is the developed thing itself, so one primary visual is allowed
    const structured = e.move === 'practical' || (e.move === 'develop' && !!e.toward && ['decision', 'experiment', 'plan', 'business', 'prototype'].includes(e.toward));
    w.floor('visual', structured ? 'diagram' : 'elements', `explore:${e.move}`, 'compared or made concrete: a structure that shows it');
    if (e.toward === 'business' || e.toward === 'experiment') {
      w.bounds.math = [w.bounds.math[0], maxL('math', w.bounds.math[1], 'symbolic')];
      w.bounds.interaction = [w.bounds.interaction[0], maxL('interaction', w.bounds.interaction[1], 'focused')];
      // what is measured (an experiment) or the key numbers (a business model) are shown, computed by the engine
      w.floor('math', e.toward === 'business' ? 'symbolic' : 'numeric', `explore:${e.toward}`, e.toward === 'business' ? 'a business model: its key numbers, computed live' : 'an experiment: what is measured, shown');
    }
  }
  // what each move must show is checked structurally by the validator (lib/new-logos/allocator/validator.ts
  // ideaRules), never as words the answer has to echo
  if (e.move === 'challenge') {
    w.disclose.add('assumptions');
    w.disclose.add('uncertainty');
  }
}

export type { Intent };
