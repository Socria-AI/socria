// lib/new-logos/allocator/feedback.ts — HOW THE PERSON'S WORDS AND ACTIONS REACH THE ALLOCATION.
//
// Two paths, both through the single input and the operation engine:
//
//  - CONTROLS said in the Omnibox ("make this simpler", "show me the maths behind this", "let me figure this out
//    myself", "go deeper into …") are read here as an adjustment of the allocation, resolved against what is selected
//    or named. Where the canvas already holds what a control needs (assumptions folded away, an answer held back, the
//    controls of a model folded to their names), it is applied locally, at once, as an undoable operation: no model
//    call, nothing regenerated. Otherwise it becomes a reallocation turn for the components it is about.
//
//  - ACTIONS on the canvas (opening something folded, folding something away, moving a variable, asking about what is
//    shown) are recorded as tentative signals in the page's session state (state.ts), which may move a level one step
//    once several agree, and never past anything said in words.
//
// Pure: no I/O.

import type { RepItem, Representation } from '../representation';
import { graphOf, walk } from '../reasoning';
import type { RepOp } from '../representation-ops';
import type { AdjustMove, Adjustment } from './signals';
import type { Explicit, SignalKind } from './state';

/** The controls, in the words people use. Anchored: a control is the whole of what is said. */
export const ADJUST_RULES: { re: RegExp; move: AdjustMove; concept?: number }[] = [
  { re: /^(?:can you |could you |please )?(?:make (?:this|it|that|these|them) (?:simpler|easier(?: to (?:understand|follow))?|less complicated|more basic|clearer)|explain (?:this|it|that) (?:more )?simply|(?:this|that|it)(?:'s| is) too (?:complicated|complex|confusing|technical)|simpler(?:,? please)?|keep it simple|dumb it down|eli5)[.!]?$/i, move: 'simpler' },
  { re: /^(?:can you |could you |please )?(?:explain|make|put|say) (?:this|it|that) (?:more )?technical(?:ly)?(?: please)?[.!]?$|^(?:use|give me) (?:the )?(?:proper|technical|precise|formal) (?:terms|terminology|language|vocabulary)[.!]?$|^(?:more technical(?:ly)?|in technical terms)(?:,? please)?[.!]?$/i, move: 'technical' },
  { re: /^(?:just |can you just |could you just |please just )?(?:give|tell|show) me the (?:answer|solution|result)(?: (?:now|please|already))?[.!]?$|^what(?:'s| is) the answer\??$|^just the answer(?:,? please)?[.!]?$|^skip to the answer[.!]?$/i, move: 'answer' },
  { re: /^(?:show|give|walk)(?: me)? (?:the )?(?:math|maths|mathematics|equations?|formulas?|algebra|derivation)(?: behind (?:this|it|that)| for (?:this|it|that)| here)?[.!]?$|^what(?:'s| is) the (?:math|maths|equation|formula) (?:behind|for) (?:this|it|that)\??$/i, move: 'math' },
  { re: /^(?:let me (?:play|experiment) with (?:this|it|that)|let me (?:adjust|change|move|vary) (?:it|this|that|the (?:values|numbers|inputs))|add (?:some )?(?:sliders|controls))[.!]?$/i, move: 'interactive' },
  { re: /^(?:remove|cut|drop|hide|lose|get rid of|clear away) (?:the |all the |any )?(?:unnecessary|extra|extraneous|irrelevant|non-essential|nonessential) (?:details?|stuff|parts|bits|information|clutter)[.!]?$|^(?:less detail|declutter(?: this| it)?|trim (?:this|it)(?: down)?|just the essentials|(?:this|that|it)(?:'s| is) too (?:much|busy|cluttered))(?:,? please)?[.!]?$/i, move: 'trim' },
  { re: /^(?:walk|take|talk) me through (?:it|this|that|the (?:steps|solution|reasoning|process))(?: step by step)?[.!]?$|^(?:go |do it |show me |explain it )?step[- ]by[- ]step(?:,? please)?[.!]?$|^one step at a time[.!]?$/i, move: 'walk' },
  { re: /^(?:let me|i(?:'d| would) like to|i want to) (?:figure|work|try|solve|think) (?:(?:this|it|that) )?(?:out )?(?:myself|on my own|by myself|for myself)[.!]?$|^(?:let me try(?: it)?(?: first)?|don'?t (?:tell|give|show) me the (?:answer|solution)(?: yet)?|no spoilers|i(?:'ll| will) (?:work it out|figure it out)(?: myself)?)[.!]?$/i, move: 'myself' },
  { re: /^(?:show|list|tell)(?: me)? (?:the |your |its |all the )?assumptions(?: (?:here|behind (?:this|it|that)|you(?:'re| are) making|made))?[.!?]?$|^what (?:are you|does (?:this|it|that)|is (?:this|it|that)) assum(?:e|ing)\??$|^what(?:'s| is) (?:being )?assumed(?: here)?\??$/i, move: 'assumptions' },
  { re: /^(?:go|dig) deeper(?: (?:into|on) (?:this specific part|this part|this|it|that|(.+?)))?[.!]?$|^(?:tell me|explain) more about (?:this specific part|this part|(.+?))[.!?]?$|^(?:more depth|more detail) (?:on|about) (?:this|it|that|(.+?))[.!]?$|^(?:elaborate|expand) on (?:this|it|that|(.+?))[.!]?$/i, move: 'deeper', concept: -1 },
];

/** "From now on", "always", "going forward": a control that stands for the workspace, not just this turn. */
const STANDING = /^(?:from now on|from here on|always|in general|going forward|for the rest of this(?: workspace)?|generally),?\s+(?:please\s+)?/i;

/** The control a request is, if it is one: its move, the concept it names, and whether it stands from now on. */
export function readAdjustment(said: string): { move: AdjustMove; concept?: string; standing?: boolean } | null {
  let s = said.trim();
  const standing = STANDING.test(s);
  if (standing) s = s.replace(STANDING, '');
  for (const r of ADJUST_RULES) {
    const m = r.re.exec(s);
    if (!m) continue;
    const concept = r.concept ? m.slice(1).find((x) => typeof x === 'string' && x.trim())?.trim() : undefined;
    return { move: r.move, ...(concept ? { concept: concept.replace(/^the /i, '').slice(0, 60) } : {}), ...(standing ? { standing: true } : {}) };
  }
  return null;
}

/** A control made standing, as the workspace's instruction (what later turns are drafted with). */
export function standingOf(move: AdjustMove): Partial<Omit<Explicit, 'at'>> | null {
  switch (move) {
    case 'simpler':
      return { depth: 'foundational', density: 'concise', technical: 'plain' };
    case 'trim':
      return { density: 'concise' };
    case 'deeper':
      return { depth: 'intermediate', density: 'standard' };
    case 'technical':
      return { technical: 'specialist' };
    case 'math':
      return { math: 'symbolic' };
    case 'interactive':
      return { interaction: 'focused' };
    case 'answer':
      return { responsibility: 'answer' };
    case 'myself':
      return { responsibility: 'coach' };
    case 'walk':
      return { responsibility: 'guide' };
    default:
      return null;
  }
}

const idOf = (ref: string) => ref.replace(/^r:/, '');
const folded = (it: RepItem) => !!it.alloc?.attention && it.alloc.attention !== 'concealed';
const answerLike = (it: RepItem) =>
  (it.kind === 'statement' && ['answer', 'conclusion'].includes(String((it as { role?: string }).role))) || (it.kind === 'metric' && /\b(answer|result|solution|total)\b/i.test(it.text));
const SUPPORTING_KINDS = new Set(['caveat', 'observation', 'question', 'entity']);

/** The components a control is about: the targets, what they connect to, and the model they compute with (a slider's
 *  equations and curves, an equation's inputs), or the whole canvas. */
export function scopeOf(rep: Representation, target: readonly string[]): RepItem[] {
  const ids = new Set(target.map(idOf));
  if (!ids.size) return rep.items;
  const start = [...ids];
  const g = graphOf(rep);
  for (const dir of ['down', 'up'] as const) for (const id of walk(g, start, dir, { flows: ['computational'] }).keys()) ids.add(id);
  for (const r of rep.relations) {
    if (ids.has(r.from)) ids.add(r.to);
    else if (ids.has(r.to)) ids.add(r.from);
  }
  return rep.items.filter((i) => ids.has(i.id));
}

export interface LocalAdjust {
  ops: RepOp[];
  /** said in the history and the note */
  label: string;
  /** the components it acted on (refs) */
  refs: string[];
}

/**
 * A control applied where the canvas already holds what it needs, or null (the model is asked). Every change is an
 * allocation operation: undone like any other, and nothing is regenerated.
 */
export function localAdjust(rep: Representation, adj: Adjustment): LocalAdjust | null {
  const scope = scopeOf(rep, adj.target);
  const attend = (xs: RepItem[], attention: 'visible' | 'inspect' | 'expandable' | 'concealed'): RepOp[] => xs.map((it) => ({ op: 'attend', id: it.id, attention }));
  const refs = (xs: RepItem[]) => xs.map((i) => `r:${i.id}`);
  switch (adj.move) {
    case 'answer': {
      const held = scope.filter((i) => i.alloc?.attention === 'concealed');
      return held.length ? { ops: attend(held, 'visible'), label: 'Showing the answer', refs: refs(held) } : null;
    }
    case 'myself': {
      const shown = scope.filter((i) => answerLike(i) && i.alloc?.attention !== 'concealed');
      return shown.length ? { ops: attend(shown, 'concealed'), label: 'Holding the answer back until you ask for it', refs: refs(shown) } : null;
    }
    case 'assumptions': {
      const all = scope.filter((i) => i.kind === 'assumption');
      if (!all.length) return null;
      return { ops: attend(all.filter(folded), 'visible'), label: all.length === 1 ? 'Showing the assumption' : `Showing the ${all.length} assumptions`, refs: refs(all) };
    }
    case 'math': {
      const eqs = scope.filter((i) => i.kind === 'equation' && folded(i));
      return eqs.length ? { ops: attend(eqs, 'visible'), label: eqs.length === 1 ? 'Showing the equation' : `Showing the ${eqs.length} equations`, refs: refs(eqs) } : null;
    }
    case 'interactive': {
      const controls = scope.filter((i) => i.kind === 'variable' && folded(i));
      return controls.length ? { ops: attend(controls, 'visible'), label: controls.length === 1 ? 'Showing the control' : `Showing the ${controls.length} controls`, refs: refs(controls) } : null;
    }
    case 'trim': {
      const extra = scope.filter((i) => !i.alloc?.attention && i.by === 'ai' && (i.alloc?.role === 'supporting' || SUPPORTING_KINDS.has(i.kind) || (i.kind === 'caveat' && (i as { weight?: string }).weight === 'note')) && i.kind !== 'assumption' && !(i.kind === 'caveat' && (i as { weight?: string }).weight === 'important'));
      return extra.length ? { ops: attend(extra, 'expandable'), label: extra.length === 1 ? 'Folded away a detail' : `Folded away ${extra.length} details`, refs: refs(extra) } : null;
    }
    default:
      return null;
  }
}

/** A control, as a tentative signal about detail (recorded with what it was about). */
export function signalOfMove(move: AdjustMove): SignalKind | null {
  if (move === 'deeper' || move === 'technical' || move === 'math' || move === 'interactive' || move === 'assumptions' || move === 'explore') return 'more';
  if (move === 'simpler' || move === 'trim' || move === 'answer') return 'less';
  return null;
}

/** What a canvas action says, tentatively: unfolding opens, folding (or the person removing the assistant's
 *  component) folds, a variable moved varies. */
export function signalOfAction(action: 'unfold' | 'fold' | 'remove' | 'vary' | 'inspect'): SignalKind {
  return action === 'unfold' || action === 'inspect' ? 'open' : action === 'vary' ? 'vary' : 'fold';
}
