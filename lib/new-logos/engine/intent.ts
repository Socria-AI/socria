// lib/new-logos/engine/intent.ts — WHAT WAS ASKED FOR, read from plain English without a model.
//
// The Smart Omnibox takes anything: a question, a thought, an instruction. Instructions that are plainly one of the
// workspace's operations ("group these", "turn this into a graph", "connect subscription pricing to projected
// revenue", "undo everything I just did") are read here, deterministically, into steps of the operation engine
// (lib/new-logos/engine/commands.ts), each with the words that name its objects — resolved against what is here
// afterwards (resolve.ts), so this file only reads language. Several instructions in one ("group these and then
// collapse them") become several steps, run as one change. What is not an instruction is a question or a thought for
// the intelligence layer; an instruction this cannot read is passed to it too, never guessed at.
// Pure: no I/O.
import { tryParse } from '../expr';
import { tidyMath } from './math-commands';

export interface Step {
  command: string;
  /** words naming objects (resolved later) and plain values */
  args: Record<string, string | boolean | number | undefined>;
}

export type Reading =
  | { kind: 'steps'; steps: Step[] }
  /** reads as an instruction, but not one of these: for the intelligence layer to resolve into operations */
  | { kind: 'instruction' }
  /** a question, a thought, something to think about: for the representation */
  | { kind: 'question' };

const clean = (s: string) =>
  s
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .trim()
    .replace(/^(?:please|can you|could you|would you|kindly|ok|okay|now|then|and)\s+/i, '')
    .replace(/^(?:please|can you|could you|would you)\s+/i, '')
    .replace(/\s+(?:please|for me|thanks|thank you)$/i, '')
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

const REL_WORDS: Record<string, string> = {
  supports: 'supports', support: 'supports', 'is evidence for': 'supports',
  contradicts: 'contradicts', 'goes against': 'contradicts', against: 'contradicts', undermines: 'contradicts',
  explains: 'explains', 'would explain': 'explains',
  causes: 'causes', 'leads to': 'leads_to', 'results in': 'leads_to',
  'depends on': 'depends_on', 'relies on': 'depends_on', needs: 'depends_on',
  'is part of': 'part_of', 'part of': 'part_of',
  answers: 'answers', 'derives from': 'derives', 'is derived from': 'derives', 'comes from': 'derives',
  'refers to': 'references', references: 'references', relates: 'relates', 'relates to': 'relates',
};
const relWord = (w?: string) => (w ? REL_WORDS[w.toLowerCase().trim()] : undefined);

const KIND_OF: Record<string, string> = {
  thought: 'thought', note: 'text', text: 'text', statement: 'text', fact: 'text', point: 'text',
  question: 'question', 'open question': 'unknown', unknown: 'unknown',
  possibility: 'hypothesis', hypothesis: 'hypothesis', explanation: 'hypothesis',
  assumption: 'assumption', premise: 'assumption', decision: 'decision', choice: 'decision', goal: 'goal', objective: 'goal', aim: 'goal',
  observation: 'observation', evidence: 'observation',
  caveat: 'caveat', warning: 'caveat', risk: 'caveat',
  table: 'table', comparison: 'table', 'comparison matrix': 'table', matrix: 'table', dataset: 'table',
  plot: 'plot', graph: 'plot', chart: 'plot',
  equation: 'equation', formula: 'equation',
  model: 'model', 'financial model': 'model',
  timeline: 'timeline', 'step list': 'steps', steps: 'steps', sequence: 'steps', process: 'steps',
  diagram: 'diagram', flowchart: 'diagram',
  variable: 'variable', slider: 'variable', input: 'variable',
  metric: 'metric', measure: 'metric',
};
const KIND_RE = Object.keys(KIND_OF)
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/ /g, '\\s'))
  .join('|');

type Rule = { re: RegExp; make: (m: RegExpMatchArray) => Step | Step[] | null };
const lens = (l: string, target?: string): Step => ({ command: 'lens', args: { lens: l, ...(target ? { target } : {}) } });
const amountOf = (n?: string) => (n === undefined ? undefined : Number(n.replace(/,/g, '')));
/** The verbs of a change, in their forms, to their base. */
const CHANGE_VERBS: Record<string, string> = {
  increase: 'increase', increased: 'increase', raise: 'raise', raised: 'raise', lift: 'lift', lifted: 'lift', grow: 'grow', grew: 'grow', boost: 'boost', boosted: 'boost',
  lower: 'lower', lowered: 'lower', reduce: 'reduce', reduced: 'reduce', decrease: 'decrease', decreased: 'decrease', cut: 'cut', drop: 'drop', dropped: 'drop', shrink: 'shrink', shrank: 'shrink',
  double: 'double', doubled: 'double', halve: 'halve', halved: 'halve', change: 'change', changed: 'change', alter: 'alter', altered: 'alter', set: 'set', move: 'move', moved: 'move',
  revise: 'revise', revised: 'revise', adjust: 'adjust', adjusted: 'adjust',
};
const VERB_RE = Object.keys(CHANGE_VERBS).sort((a, b) => b.length - a.length).join('|');

const WRONG = '(?:wrong|false|mistaken|not true|untrue|incorrect|invalid|unfounded)';
/** Other versions of the reasoning (scenarios) and how it came to be (looking back), in everyday words: never "branch". */
const VERSION_RULES: Rule[] = [
  // a component supposed wrong: a scenario where it is
  { re: new RegExp(`^(?:what if|suppose|imagine|assume|say|let's say) (?:that )?(.+?) (?:is|was|were|are|turns out(?: to be)?|turned out(?: to be)?|proves?(?: to be)?) ${WRONG}$`, 'i'), make: (m) => ({ command: 'explore', args: { wrong: true, target: m[1] } }) },
  // another scenario, in so many words
  { re: /^(?:create|make|start|open|set up|try|explore|add)(?: another| a| a new| an| an alternative| one more| a different)? (?:scenario|alternative|what-if)(?: (?:where|in which|with|assuming|supposing|that|if|for|of))? (.+)$/i, make: (m) => ({ command: 'explore', args: { assuming: m[1] } }) },
  { re: /^(?:explore|try) (?:what happens |what would happen )?(?:if|supposing|assuming) (.+)$/i, make: (m) => ({ command: 'explore', args: { assuming: m[1] } }) },
  // a counterfactual choice: what if we did otherwise (a number to set stays a preview: impact, read above)
  { re: /^(?:what if|suppose|imagine|let's say) (?:that )?((?:we|i|they|you|our|my|the team|the company) .+)$/i, make: (m) => ({ command: 'explore', args: { assuming: m[1] } }) },
  // looking at another version
  { re: /^(?:switch|change|go|get|return|move) (?:back )?to (?:the )?(original|main version|real plan|real one|original version|original plan)$|^(?:show|open|back to|look at) (?:me )?the original(?: version| plan)?$/i, make: () => ({ command: 'switch-scenario', args: { target: 'original' } }) },
  { re: /^(?:switch|change|go|move|flip) (?:back )?to (?:the )?(.+?) (?:scenario|alternative)$|^(?:show|open|look at) (?:me )?(?:the )?(.+?) (?:scenario|alternative)$|^switch (?:to )?scenarios? (.+)$/i, make: (m) => ({ command: 'switch-scenario', args: { target: m[1] ?? m[2] ?? m[3] } }) },
  // comparing versions
  { re: /^compare (?:these|the|both|the two|my|our) (?:two )?(?:scenarios|alternatives|versions)$/i, make: () => ({ command: 'compare-scenarios', args: { two: true } }) },
  { re: /^compare (?:this|the|that|my)? ?(?:scenario|alternative|version)? ?(?:with|to|against) (?:the )?original$|^(?:how|what) (?:does|is) (?:this|the) (?:scenario|alternative) (?:differ|different)(?: from the original)?$|^what(?:'s| is) different (?:here|in this scenario)$/i, make: () => ({ command: 'compare-scenarios', args: {} }) },
  { re: /^compare (?:the )?(.+?) (?:scenario|alternative) (?:with|and|to|against) (?:the )?(.+?)(?: scenario| alternative)?$/i, make: (m) => ({ command: 'compare-scenarios', args: { a: m[2], b: m[1] } }) },
  // bringing what a scenario found into the original
  { re: /^(?:bring|merge|carry|take|apply|keep|copy|move)(?: (?:this|these|that|it|them|everything|all of it|the (?:findings?|changes?|results?|selected (?:findings?|things))|what (?:it|this|the scenario) found|this finding))? (?:back )?(?:in)?to the original$|^(?:bring|merge) (?:this|these|it|them|that|the scenario|everything)? ?back$|^make (?:this|it) the original$|^merge (?:this|these|the) (?:scenario|findings?|changes?)(?: back)?(?: in(?:to)? the original)?$/i, make: () => ({ command: 'merge-scenario', args: {} }) },
  // discarding one
  { re: /^(?:discard|delete|drop|abandon|throw away|remove|get rid of|close) (?:this|the|that)? ?(?:scenario|alternative|what-if)$/i, make: () => ({ command: 'discard-scenario', args: { target: 'this' } }) },
  { re: /^(?:discard|delete|drop|abandon|throw away|remove|get rid of) (?:the )?(.+?) (?:scenario|alternative)$/i, make: (m) => ({ command: 'discard-scenario', args: { target: m[1] } }) },
  // how it came to be
  {
    re: /^(?:show|tell)(?: me)? how (?:my|our|the|this)? ?(?:thinking|reasoning|understanding|picture|analysis|work|view|argument)(?: on this| here)? (?:has )?(?:changed|evolved|developed|come about|came to be|grown|shifted)(?: over time)?$|^(?:replay|play back|step through|walk me through) (?:my |our |the |this )?(?:thinking|reasoning|history|changes|evolution)$|^how did (?:i|we|this) get here$|^(?:show|take) me (?:back )?(?:through )?(?:the )?(?:timeline|evolution)(?: of (?:my|our|the) (?:thinking|reasoning))?$/i,
    make: () => ({ command: 'replay', args: {} }),
  },
  { re: /^(?:show|take) me (?:back to )?(?:how|what) (?:it|this|the (?:picture|reasoning|analysis)|my thinking|things) (?:was|were|looked|looked like|stood) (this morning|yesterday|earlier(?: today)?|an hour ago|last week|at the start|at first|at the beginning)$/i, make: (m) => ({ command: 'replay', args: { when: m[1].toLowerCase() } }) },
  // the person's other workspaces
  {
    re: /^(?:does|do) (this|that|it|these|those|(?:the |my |our )?.+?) (?:contradict|conflict with|clash with|disagree with) (?:anything|something|what i (?:have|said|assumed)) in (?:my|our) other (?:workspaces|conversations|projects|work)$|^(?:check|compare) (this|that|it|these|those|everything|(?:the |my |our )?.+?) (?:against|with) (?:my|our) other (?:workspaces|conversations|projects|work)$|^where else (?:do|did) (?:i|we) (?:assume|say|use|rely on|decide) (this|that|it|.+?)$|^what (?:do|does) (?:my|our) other (?:workspaces|conversations|projects) (?:say|have) (?:about|on) (this|that|it|these|.+?)$/i,
    make: (m) => ({ command: 'across', args: { targets: m[1] ?? m[2] ?? m[3] ?? m[4] ?? '' } }),
  },
  // the previous version restored (a change of its own)
  { re: /^(?:restore|bring back|go back to|revert to|return to) (?:the |its |my )?(?:previous|earlier|last|old|prior|original) (?:version|wording|state|picture|text)$/i, make: () => ({ command: 'restore-previous', args: {} }) },
];

/** Reasoning as a living system, read first: lenses, tracing, impact, selecting by structure, tensions, reconsidering. */
const REASONING_RULES: Rule[] = [
  // lenses: the same reasoning, seen for one question at a time
  { re: /^(?:show|highlight|find|list|point out|bring out|what are|where are)(?: me)?(?: all)?(?: the| our| my)?(?: main| biggest| key)? (?:risks?|dangers|weak points|vulnerabilities)(?: here| in this)?$/i, make: () => lens('risk') },
  { re: /^(?:show|highlight|find|list|mark)(?: me)?(?: everything| all| anything| what(?:ever)?)?(?: that)?(?: is| are)? (?:not|n't|isn't|isnt|aren't) (?:supported|backed|grounded)(?: up)?(?: by (?:any )?(?:evidence|sources|data))?$|^(?:what|which)(?: claims| things| parts)? (?:is not|isn't|are not|aren't) (?:supported|backed)(?: by (?:any )?evidence)?$|^(?:what|which)(?: claims| things)? (?:has|have|lacks?) no evidence$/i, make: () => lens('unsupported') },
  { re: /^(?:show|highlight|find|list|what are|which are)(?: me)?(?: the| my| our)? (?:weakest|weak|shakiest|riskiest|least supported) assumptions?$/i, make: () => lens('weakest') },
  {
    re: /^(?:show|highlight|list|tell)(?: me)? what (?:still )?(?:needs|has) to be (?:resolved|decided|answered|settled)(?: still)?$|^(?:show|highlight|list)(?: me)?(?: the)?(?: most important| key| main| remaining)* (?:unresolved|open|outstanding)(?: questions| issues| items| things| points)?$|^what(?:'s| is| remains) (?:still )?(?:unresolved|open|outstanding|left to (?:decide|resolve))$/i,
    make: () => lens('unresolved'),
  },
  { re: /^(?:show|highlight|list)(?: me)?(?: the| all the)? evidence(?: here| for this)?$/i, make: () => lens('evidence') },
  { re: /^(?:show|highlight|list)(?: me)?(?: the| what is| what's| what are)? (?:uncertain(?:ty|ties)?|uncertain things|guesses)$/i, make: () => lens('uncertainty') },
  { re: /^(?:show|highlight)(?: me)?(?: the)? (?:financial|money|monetary|cost)(?: side| implications| impact| picture| parts)?$|^(?:show|highlight)(?: me)? (?:the )?finances$/i, make: () => lens('financial') },
  { re: /^(?:show|highlight|list)(?: me)?(?: the| all the| our| my)? decisions(?: and what they rest on)?$/i, make: () => lens('decisions') },
  { re: /^(?:show|highlight|list)(?: me)?(?: the| any)? (?:tensions|contradictions|conflicts|inconsistencies)$/i, make: () => lens('contradictions') },
  { re: /^(?:show|highlight)(?: me)?(?: the)? dependencies$/i, make: () => lens('dependencies') },
  { re: /^(?:show|highlight|find)(?: me)? (?:what|everything|all that|anything)(?: that)? (?:depends|rests|relies|hangs) on (.+)$/i, make: (m) => lens('dependencies', m[1]) },
  { re: /^(?:clear|remove|turn off|drop|hide|stop)(?: the| this)? (?:lens|highlighting|highlights|emphasis|trace|tracing)$/i, make: () => ({ command: 'lens', args: { clear: true } }) },
  // tensions: those in the picture shown, and the intelligence layer asked for more
  { re: /^(?:find|look for|check for|spot|identify|search for)(?: any| the)? (?:contradictions|inconsistencies|tensions|conflicts)(?: (?:between|among|in|across|within|here in) (.+))?$/i, make: (m) => ({ command: 'contradictions', args: { targets: m[1] ?? '' } }) },
  { re: /^(?:do|does) (.+?) contradict (?:each other|one another)$/i, make: (m) => ({ command: 'contradictions', args: { targets: m[1] } }) },
  { re: /^keep (?:this|the|that|these) (?:tensions?|contradictions?|conflicts?) (?:open|unresolved|as (?:it is|they are))$|^leave (?:this|the|that) (?:tension|contradiction) (?:open|unresolved)$/i, make: () => ({ command: 'keep-tension', args: {} }) },
  { re: /^(?:that|this|it)(?: is|'s) not (?:a |really a )?(?:contradiction|tension|conflict)$|^reject (?:this|that|the) (?:suggestion|contradiction|tension)$/i, make: () => ({ command: 'reject-suggestion', args: {} }) },
  // tracing: back to foundations, forward to consequences
  { re: /^(?:trace|follow)(?: back)? (.+?)(?: back)?(?: to (?:its|the|their) (?:evidence|sources?|foundations?|origins?|basis|roots?))?$/i, make: (m) => ({ command: 'trace', args: { target: m[1] } }) },
  { re: /^where (?:does|do|did) (.+?) come from$|^(?:show|explain)(?: me)?(?: the)? (?:reasoning|provenance|evidence|basis|foundations?) (?:behind|for|of|under) (.+)$|^what (?:is|are) (.+?) based on$/i, make: (m) => ({ command: 'trace', args: { target: m[1] ?? m[2] ?? m[3] } }) },
  // selecting by structure
  { re: /^select (?:everything|all|anything|what(?:ever)? is)(?: that is| that's)? (?:connected|linked|related) (?:to|with) (.+)$|^select (?:the )?(?:whole )?(?:cluster|network|web) (?:around|of) (.+)$/i, make: (m) => ({ command: 'select-connected', args: { target: m[1] ?? m[2] } }) },
  { re: /^select (?:everything |all |what(?:ever)? )?(?:that )?(?:depends|rests|relies) on (.+)$|^select (?:everything )?(?:downstream|the consequences)(?: of (.+))?$/i, make: (m) => ({ command: 'select-downstream', args: { target: m[1] ?? m[2] ?? 'this' } }) },
  { re: /^select (?:everything |all |what )(.+?) (?:depends|rests|relies) on$|^select (?:the )?(?:foundations|upstream|basis)(?: of (.+))?$/i, make: (m) => ({ command: 'select-upstream', args: { target: m[1] ?? m[2] ?? 'this' } }) },
  // impact: what a change would reach, before it is made
  {
    re: new RegExp(`^what (?:happens|would happen|happened|changes|would change|is affected|would be affected|follows) if (?:we |i |you |they )?(${VERB_RE}) (?:the |our |my |their )?(.+?)(?: (to|by) (-?\\d[\\d,]*(?:\\.\\d+)?)\\s*(%|£|\\$|€|k|m)?)?$`, 'i'),
    make: (m) => ({ command: 'impact', args: { target: m[2], how: CHANGE_VERBS[m[1].toLowerCase()] ?? m[1].toLowerCase(), ...(m[4] !== undefined ? { amount: amountOf(m[4]), by: m[3]?.toLowerCase() === 'by', unit: m[5] ?? '' } : {}) } }),
  },
  { re: /^what (?:if|happens if|would happen if) (?:the |our |my )?(.+?) (?:were|was|is|became|goes to|went to|rose to|fell to) (-?\d[\d,]*(?:\.\d+)?)\s*(%|£|\$|€|k|m)?$/i, make: (m) => ({ command: 'impact', args: { target: m[1], how: 'set', amount: amountOf(m[2]), unit: m[3] ?? '' } }) },
  { re: /^(?:show|tell)(?: me)? what (?:would|will|might|could) change(?: if (?:i|we) (?:changed?|revised?) (.+))?$|^what (?:does|would) (?:changing |revising )?(.+?) affect$|^(?:show|what are)(?: me)?(?: the)? (?:impact|consequences|knock-on effects|effects) of (?:changing )?(.+)$/i, make: (m) => ({ command: 'impact', args: { target: m[1] ?? m[2] ?? m[3] ?? 'this' } }) },
  // reconsidering
  { re: /^(?:it|this|that|these|they) still holds?$|^still holds?$|^(?:mark|keep) (.+?) as (?:it is|still holding|fine)$/i, make: (m) => ({ command: 'reviewed', args: { targets: m[1] ?? '' } }) },
  ...VERSION_RULES,
  { re: /^(?:check|assess|evaluate|reassess)(?: whether| if)? (.+?) still holds?$|^(?:check|assess|reassess)(?: what| everything)? (?:is |was )?(?:marked|affected|flagged)(?: to reconsider)?$|^(?:check|assess|evaluate) (?:the )?(?:knock-on|downstream) (?:effects|implications)$/i, make: (m) => ({ command: 'assess', args: { targets: m[1] ?? '' } }) },
];

const NUM = '-?\\d+(?:\\.\\d+)?';
const SELECTED = /^(?:this|it|that|them|these|the function|this function|the equation|this equation|the selected one)$/i;
/** Whether words read as mathematics (an expression or an equation), not as a sentence that happens to fit. */
export function looksMath(words: string | undefined): boolean {
  if (!words) return false;
  if (SELECTED.test(words.trim())) return true;
  const t = tidyMath(words);
  if (/\b[a-z]{3,}\b/i.test(t.replace(/\b(?:sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|exp|ln|log|log10|log2|sqrt|cbrt|abs|pi|floor|ceil|min|max)\b/gi, ''))) return false;
  return t.split(/(?<![<>!=])=(?!=)/).every((side) => !!tryParse(side.trim()).ast);
}
const mathOr = (words: string | undefined, step: Step): Step | null => (looksMath(words) ? step : null);
/** Quantitative reasoning in everyday words: models of what a course studies, and the computation engine. */
const MATH_RULES: Rule[] = [
  // living models
  { re: /^what (?:happens|would happen) (?:to (?:the market )?)?if (?:the )?government (?:taxes|puts a tax on|imposes a tax on|places a tax on) (sellers|buyers|producers|consumers)(?: by| of)? \$?(\d+(?:\.\d+)?)(?: (?:per unit|a unit|each))?$/i, make: (m) => ({ command: 'model-of', args: { model: 'market', tax: Number(m[2]), on: /buyers|consumers/i.test(m[1]) ? 'buyers' : 'sellers' } }) },
  { re: /^(?:(?:build|make|create|show|set up|draw|give) )?(?:me )?(?:(?:an?|the) )?(?:interactive )?(?:supply[- ]and[- ]demand|demand[- ]and[- ]supply|market)(?: model| diagram| graph| curves?)?(?: with an? \$?(\d+(?:\.\d+)?) (?:per[- ]unit )?tax)?$/i, make: (m) => ({ command: 'model-of', args: { model: 'market', ...(m[1] ? { tax: Number(m[1]) } : {}) } }) },
  { re: /^(?:(?:build|make|create|show|set up|draw) )?(?:me )?(?:(?:an?|the) )?(?:ad[- ]?as|aggregate demand(?: and|[- ])aggregate supply|aggregate supply and demand|aggregate demand and supply)(?: model| diagram)?$/i, make: () => ({ command: 'model-of', args: { model: 'adas' } }) },
  { re: /^what (?:happens|would happen) (?:if|when) the central bank (?:raises|increases|lifts|cuts|lowers|reduces) (?:the )?(?:interest )?rates?$/i, make: () => ({ command: 'model-of', args: { model: 'adas', shock: 'rate' } }) },
  { re: /^(?:explore|show|model|what happens with|what if there is)(?: me)? (?:a )?(?:change in )?fiscal (?:policy|stimulus|expansion|contraction)(?: change)?$/i, make: () => ({ command: 'model-of', args: { model: 'adas', shock: 'spending' } }) },
  { re: /^show (?:me )?how (?:the )?acceleration changes (?:when|as|if) (?:the )?force (?:increases|changes|grows|rises)$|^(?:build|show|make)(?: me)? newton'?s second law$/i, make: () => ({ command: 'model-of', args: { model: 'newton' } }) },
  { re: new RegExp(`^(?:(?:build|make|create|simulate|show|model) )?(?:me )?(?:(?:an?|the|this) )?projectile(?: motion)?(?: model| simulation)?(?: (?:launched )?at (${NUM}) ?(?:degrees|°))?(?: (?:at|with) (${NUM}) ?m\\/s)?$`, 'i'), make: (m) => ({ command: 'model-of', args: { model: 'projectile', ...(m[1] ? { angle: Number(m[1]) } : {}), ...(m[2] ? { v0: Number(m[2]) } : {}) } }) },
  { re: /^(?:help me understand |show me |explain |build |model )?related rates?(?: (?:using|with) (?:a )?ladder(?: sliding down a wall)?)?$|ladder sliding (?:down|along|away from) (?:a|the) wall/i, make: (m) => ({ command: 'model-of', args: { model: 'ladder', reveal: /solution|solve|answer/i.test(m.input ?? '') } }) },
  { re: /^(?:(?:build|make|create|set up|show|draw) )?(?:me )?(?:(?:an?|the) )?(?:simply[- ]supported )?beam(?: with an? (?:point )?load)?(?: problem| model)?$|^(?:build|make|draw)(?: me)? (?:a )?free[- ]body diagram (?:for|of) a (?:simply[- ]supported )?beam$/i, make: () => ({ command: 'model-of', args: { model: 'beam' } }) },
  { re: /^(?:solve|find the reactions? (?:for|of|on)) (?:the |this )?beam$/i, make: () => ({ command: 'model-of', args: { model: 'beam', solve: true } }) },
  { re: /^(?:(?:build|make|create|show) )?(?:me )?(?:(?:an?|the) )?(?:resistor|resistive|dc) (?:network|circuit)$|^(?:find the )?equivalent resistance(?: of resistors in series and parallel)?$|^resistors in (?:series and parallel|parallel and series)$/i, make: () => ({ command: 'model-of', args: { model: 'resistors' } }) },
  { re: /^(?:build|make|create|show)(?: me)?(?: an?| the)? logic (?:circuit|gates?)(?: for)? (.+)$|^(?:make |build |show )?(?:a )?truth table (?:for|of) (.+)$/i, make: (m) => ({ command: 'model-of', args: { model: 'logic', expr: m[1] ?? m[2] } }) },
  { re: /^(?:show|visuali[sz]e)(?: me)? (?:what )?(?:a |this |the )?(?:2x2 |2×2 )?matrix (?:does|transformation)(?: to the plane)?$|^(?:(?:build|make|show) )?(?:me )?(?:(?:a|the) )?linear (?:transformation|map)$/i, make: () => ({ command: 'model-of', args: { model: 'linear-map' } }) },
  { re: /^(?:(?:build|make|show|work out|explore) )?(?:me )?(?:(?:a|the) )?(?:present value|net present value|npv|annuity|discounted cash flows?)(?: model| calculation)?$/i, make: () => ({ command: 'model-of', args: { model: 'money' } }) },
  { re: /^balance(?: the)?(?: chemical)?(?: equation| reaction)?:? (.+(?:->|→|=>|=).+)$/i, make: (m) => ({ command: 'model-of', args: { model: 'reaction', equation: m[1] } }) },
  // practice: problems at the right level, checked by the engine
  { re: /^(?:(?:i (?:want|would like|'d like) to |let me |can i |help me )?(?:practi[sc]e)|(?:give|set) me (?:a |an |some )?(?:practice )?(?:problems?|questions?|exercises?)(?: (?:on|about|in|for))?|(?:quiz|test) me(?: on)?) ?(.*?)\??$/i, make: (m) => ({ command: 'practice', args: { topic: m[1].replace(/^(?:on|some|more|the|a|an)\s+/i, '').replace(/\s*(?:problems?|questions?|exercises?)$/i, '').trim() } }) },
  { re: /^(?:another(?: one)?|(?:the )?next (?:one|problem|question)|one more|give me another(?: one)?|more practice)\.?$/i, make: () => ({ command: 'practice', args: {} }) },
  { re: /^(?:my answer is|answer:|i got|i get)\s*(.+)$/i, make: (m) => ({ command: 'practice-answer', args: { answer: m[1] } }) },
  { re: /^(?:(?:can i have |give me |i need |could i get )?an? hint|hint please|help me with this one)\??$/i, make: () => ({ command: 'practice-hint', args: {} }) },
  { re: /^(?:show|give|tell)(?: me)? (?:the )?(?:worked )?(?:solution|answer)(?: to (?:this|the practice problem|it))?$|^i give up$/i, make: () => ({ command: 'practice-solution', args: {} }) },
  { re: /^(?:how am i doing|(?:show )?(?:my )?(?:practice )?progress|what should i practi[sc]e next|where are my gaps|what are my (?:weak spots|gaps))\??$/i, make: () => ({ command: 'practice-progress', args: {} }) },
  // algorithms, traced
  { re: /^(?:(?:trace|show|run|step through|visuali[sz]e|animate|demonstrate|walk (?:me )?through) )?(?:me )?(?:(?:a|an|the) )?(bubble|insertion|selection) ?sort(?:ing)?(?: (?:on|of|for|with|applied to))?(?: (?:the )?(?:list|array|values|numbers))?:? ?((?:-?\d+(?:\.\d+)?[\s,;]*){2,})?$/i, make: (m) => ({ command: 'model-of', args: { model: 'sort', algorithm: m[1].toLowerCase(), values: m[2] ?? '5, 2, 9, 1, 6, 3' } }) },
  { re: /^sort (?:the (?:list|array|values|numbers) )?((?:-?\d+(?:\.\d+)?[\s,;]*){2,}) (?:with|using|by) (?:a |an )?(bubble|insertion|selection) ?sort$/i, make: (m) => ({ command: 'model-of', args: { model: 'sort', algorithm: m[2].toLowerCase(), values: m[1] } }) },
  { re: /^how does (bubble|insertion|selection) ?sort work\??$/i, make: (m) => ({ command: 'model-of', args: { model: 'sort', algorithm: m[1].toLowerCase(), values: '5, 2, 9, 1, 6, 3' } }) },
  { re: /^(?:(?:trace|show|run|step through|visuali[sz]e|animate|demonstrate|walk (?:me )?through) )?(?:me )?(?:(?:a|the) )?binary search(?: for)? (-?\d+(?:\.\d+)?) (?:in|among|within) (?:the (?:list|array|values|numbers) )?((?:-?\d+(?:\.\d+)?[\s,;]*){2,})$/i, make: (m) => ({ command: 'model-of', args: { model: 'search', find: Number(m[1]), values: m[2] } }) },
  { re: /^(?:(?:trace|show|run|step through) )?(?:me )?(?:(?:a|the) )?binary search (?:of |on |in |through )?(?:the (?:list|array|values|numbers) )?((?:-?\d+(?:\.\d+)?[\s,;]*){2,}) for (-?\d+(?:\.\d+)?)$/i, make: (m) => ({ command: 'model-of', args: { model: 'search', find: Number(m[2]), values: m[1] } }) },
  // probability
  { re: /^(?:(?:build|make|show|draw|plot|explore|give) )?(?:me )?(?:(?:an?|the) )?binomial(?: distribution| model| probabilities| probability)?(?: (?:with|for) n ?= ?(\d+)(?:,? (?:and )?p ?= ?(0?\.\d+|1|0))?)?$/i, make: (m) => ({ command: 'model-of', args: { model: 'binomial', ...(m[1] ? { n: Number(m[1]) } : {}), ...(m[2] ? { p: Number(m[2]) } : {}) } }) },
  { re: new RegExp(`^(?:(?:build|make|show|draw|plot|explore|give) )?(?:me )?(?:(?:an?|the) )?(?:normal|gaussian|bell) (?:distribution|curve|model)(?: (?:with|for) (?:mean|mu|μ) ?=? ?(${NUM})(?:,? (?:and )?(?:sd|standard deviation|sigma|σ) ?=? ?(${NUM}))?)?$`, 'i'), make: (m) => ({ command: 'model-of', args: { model: 'normal', ...(m[1] ? { mu: Number(m[1]) } : {}), ...(m[2] ? { sigma: Number(m[2]) } : {}) } }) },
  // differential equations
  { re: new RegExp(`^(?:(?:show|draw|plot|sketch|make|build) )?(?:me )?(?:(?:the|a) )?(?:slope|direction) field (?:for|of) (?:dy\\s*\\/\\s*d[xt]\\s*=\\s*|y'\\s*=\\s*)?(.+?)(?:,? (?:through|starting at|from) \\(?(${NUM}),\\s*(${NUM})\\)?)?$`, 'i'), make: (m) => ({ command: 'model-of', args: { model: 'ode', f: m[1], ...(m[2] ? { x0: Number(m[2]), y0: Number(m[3]) } : {}) } }) },
  { re: new RegExp(`^(?:solve|show|explore|model) (?:the )?(?:differential equation |ode )?(?:dy\\s*\\/\\s*d([xt])|y')\\s*=\\s*(.+?)(?:,? (?:with|given|where) y\\(\\s*(${NUM})\\s*\\)\\s*=\\s*(${NUM}))?$`, 'i'), make: (m) => ({ command: 'model-of', args: { model: 'ode', f: m[2], ...(m[1] === 't' ? { var: 't' } : {}), ...(m[3] ? { x0: Number(m[3]), y0: Number(m[4]) } : {}) } }) },
  // circuits over time, accounting
  { re: /^(?:(?:build|make|show|model|simulate) )?(?:me )?(?:(?:an?|the) )?rc (?:circuit|charging|time constant)(?: model)?$|^(?:how does |show me how )?a capacitor charges?\??$/i, make: () => ({ command: 'model-of', args: { model: 'rc' } }) },
  { re: /^(?:(?:build|make|show|work out|explore|calculate) )?(?:me )?(?:(?:a|the) )?(?:straight[- ]line )?depreciation(?: schedule| model| of an asset)?$/i, make: () => ({ command: 'model-of', args: { model: 'depreciation' } }) },
  { re: /^(?:(?:build|make|show|explore|set up) )?(?:me )?(?:(?:a|an|the) )?(?:accounting equation|balance sheet)(?: model)?$/i, make: () => ({ command: 'model-of', args: { model: 'accounting' } }) },
  // the computation engine
  { re: /^(?:(?:find|work out|what is|what's|show) )?(?:me )?the derivative(?: of (.+?))?(?: and (plot|graph) (?:it|them|both))?$/i, make: (m) => mathOr(m[1] ?? 'this', { command: 'differentiate', args: { expr: m[1] ?? 'this', ...(m[2] ? { plot: true } : {}) } }) },
  { re: /^differentiate (.+?)(?: with respect to ([a-z]))?(?: and (plot|graph) (?:it|them|both))?$/i, make: (m) => mathOr(m[1], { command: 'differentiate', args: { expr: m[1], ...(m[2] ? { by: m[2] } : {}), ...(m[3] ? { plot: true } : {}) } }) },
  { re: /^(?:find |work out |what is |what's )?(?:the )?(?:integral|antiderivative|anti-derivative) of (.+?)(?: (?:from|between) (.+?) (?:to|and) (.+?))?$/i, make: (m) => mathOr(m[1], { command: 'integrate', args: { expr: m[1], ...(m[2] ? { lo: m[2], hi: m[3] } : {}) } }) },
  { re: /^integrate (.+?)(?: (?:from|between) (.+?) (?:to|and) (.+?))?$/i, make: (m) => mathOr(m[1], { command: 'integrate', args: { expr: m[1], ...(m[2] ? { lo: m[2], hi: m[3] } : {}) } }) },
  { re: /^(?:find |show |shade |what is )?(?:me )?the area under (.+?) (?:from|between) (.+?) (?:to|and) (.+?)$/i, make: (m) => ({ command: 'integrate', args: { expr: m[1], lo: m[2], hi: m[3] } }) },
  { re: /^(?:find |what is |what's )?(?:the )?limit of (.+?) as ([a-z]) (?:approaches|goes to|tends to|->|→) (.+?)(?: from (?:the )?(left|right|above|below))?$/i, make: (m) => mathOr(m[1], { command: 'limit', args: { expr: m[1], var: m[2], at: m[3], ...(m[4] ? { side: /left|below/i.test(m[4]) ? 'left' : 'right' } : {}) } }) },
  { re: /^show (?:me )?what happens (?:to (.+?) )?(?:when|as) ([a-z]) (?:approaches|goes to|gets close to|tends to) (.+?)(?: from (?:the )?(left|right))?$/i, make: (m) => ({ command: 'limit', args: { expr: m[1] ?? 'this', var: m[2], at: m[3], ...(m[4] ? { side: m[4].toLowerCase() } : {}) } }) },
  { re: /^solve (.+?)(?: for ([a-z][a-z0-9_]*))?$/i, make: (m) => mathOr(m[1], { command: 'solve', args: { equation: m[1], ...(m[2] ? { for: m[2] } : {}) } }) },
  { re: /^(simplify|expand|factor|factorise|factorize|multiply out) (.+)$/i, make: (m) => mathOr(m[2], { command: 'rewrite', args: { how: /^(?:expand|multiply)/i.test(m[1]) ? 'expand' : /^factor/i.test(m[1]) ? 'factor' : 'simplify', expr: m[2] } }) },
  { re: /^(?:find|where are|show|what are)(?: me)? (?:the |its )?(roots|zeros|zeroes|extrema|turning points|maxim(?:a|um)|minim(?:a|um)|critical points|stationary points|inflection points|points of inflection)(?: of (.+?))?$/i, make: (m) => mathOr(m[2] ?? 'this', { command: 'features', args: { expr: m[2] ?? 'this' } }) },
  { re: new RegExp(`^(?:find |draw |show |what is )?(?:me )?(?:the )?tangent(?: line)?(?: to (.+?))? at (?:x\\s*=\\s*)?(${NUM})$`, 'i'), make: (m) => ({ command: 'tangent', args: { expr: m[1] ?? 'this', at: Number(m[2]) } }) },
  { re: /^(?:show |build |find |give me )?(?:the |a )?(?:taylor|maclaurin) (?:polynomials?|series|expansion|approximation)(?: of degree (\d+))? (?:of|for) (.+?)(?: (?:about|around|at|centred at|centered at) (?:x\s*=\s*)?(-?[\d.]+))?(?: (?:of|to|up to) degree (\d+))?$/i, make: (m) => ({ command: 'taylor', args: { expr: m[2], ...(m[3] ? { at: Number(m[3]) } : {}), ...(m[1] || m[4] ? { degree: Number(m[1] ?? m[4]) } : {}) } }) },
  { re: /^(?:show |draw |find )?(?:me )?(?:a |the )?(left|right|midpoint|trapezoid(?:al)?)? ?riemann sums? (?:of|for) (.+?) (?:from|between) (.+?) (?:to|and) (.+?)(?: with (\d+) (?:rectangles|pieces|intervals|subintervals|strips))?$/i, make: (m) => ({ command: 'riemann', args: { expr: m[2], lo: m[3], hi: m[4], ...(m[1] ? { rule: m[1].toLowerCase().replace(/al$/, '') } : {}), ...(m[5] ? { n: Number(m[5]) } : {}) } }) },
  { re: /^convert (-?[\d.,]+)\s*(.+?) (?:to|into|in) (.+)$/i, make: (m) => ({ command: 'convert', args: { value: Number(m[1].replace(/,/g, '')), from: m[2].trim(), to: m[3].trim() } }) },
  { re: /^(?:check|verify|look over|mark) (?:my |this |the )?(?:work|working|answer|solution|steps|derivation)(?: without giving (?:me )?the answer)?(?:\s*:\s*(.+))?$|^(?:explain )?why (?:is )?my (?:derivative|answer|working|step) (?:is )?wrong(?:\s*:\s*(.+))?$/i, make: (m) => ({ command: 'check-work', args: { steps: m[1] ?? m[2] ?? '' } }) },
  { re: /^make (?:the |its |these )?(?:coefficients|constants|numbers|parameters) (?:adjustable|into sliders|variables|live|draggable)$|^(?:add sliders|let me adjust the coefficients)$/i, make: () => ({ command: 'parametrise', args: {} }) },
  { re: /^(?:run|fit|do|perform)(?: a| the)? (?:linear )?regression(?: on (?:this|these|the data|the table|it))?$/i, make: () => ({ command: 'regression', args: {} }) },
  { re: /^(?:find |what is |what's )?(?:the )?(determinant|inverse|eigenvalues|rref|reduced row echelon form) of (\[.+\])$|^(row reduce|reduce) (\[.+\])$/i, make: (m) => ({ command: 'matrix-op', args: { op: /det/i.test(m[1] ?? '') ? 'det' : /inverse/i.test(m[1] ?? '') ? 'inverse' : /eigen/i.test(m[1] ?? '') ? 'eigen' : 'rref', matrix: m[2] ?? m[4] } }) },
  { re: /^(?:find |what is |what are |describe |summari[sz]e )?(?:the )?(?:mean|median|mode|standard deviation|variance|summary statistics|spread|quartiles)(?: and (?:the )?(?:mean|median|mode|standard deviation|variance|spread))? (?:of|for) ((?:-?[\d.]+[\s,;]+){1,}-?[\d.]+)$/i, make: (m) => ({ command: 'describe-data', args: { data: m[1] } }) },
  { re: /^(?:graph|plot|draw|sketch)(?: the)?(?: graph of)?(?: the)?(?: function)? (.+)$/i, make: (m) => mathOr(m[1], { command: 'graph', args: { expr: /^(?:it|this|that|this function|the function)$/i.test(m[1]) ? 'this' : m[1] } }) },
];

const RULES: Rule[] = [
  ...MATH_RULES,
  ...REASONING_RULES,
  // history
  { re: /^undo (?:everything|all(?: of (?:that|it))?|all (?:the|my) changes|all that) (?:i|we)(?:'ve| have)? (?:just )?(?:did|done|made|changed)$/i, make: () => ({ command: 'undo', args: { burst: true } }) },
  { re: /^(?:undo|take (?:that|it) back|revert)(?: (?:that|it|this|the last (?:change|thing|step)|my last change|what i just did))?$/i, make: () => ({ command: 'undo', args: {} }) },
  { re: /^undo (?:the )?last (\d+|two|three|four|five) (?:changes|steps|things)$/i, make: (m) => ({ command: 'undo', args: { steps: wordNumber(m[1]) } }) },
  { re: /^redo(?: (?:that|it|the last (?:change|step)))?$/i, make: () => ({ command: 'redo', args: {} }) },
  { re: /^(?:show (?:me )?)?(?:the )?(?:history|changes|what (?:has )?changed|what you changed)$/i, make: () => ({ command: 'history', args: {} }) },
  // finding and opening
  {
    re: /^(?:find|open|show(?: me)?|where(?:'s| is)|get(?: me)?|look for) (?:the |my )?(?:documents?|files?|sources?|pdfs?|papers?|uploads?|spreadsheets?|readings?)(?: (?:that )?(?:i|we) (?:uploaded|added|brought in|attached|shared|put in))?(?: (yesterday|today|earlier(?: today)?|last week|this week|recently|this morning))?(?: (?:called|named|about|on|with|titled) (.+))?$/i,
    make: (m) => ({ command: 'find-source', args: { when: m[1]?.toLowerCase(), query: m[2] } }),
  },
  { re: /^(?:open|show) (?:the |my )?(?:library|sources|source library)$/i, make: () => ({ command: 'library', args: {} }) },
  { re: /^(?:create|make|start|open|set up|begin) (?:a |an )?(?:new )?(?:workspace|objective|project|space)(?: (?:for|about|on|called|named|to))? (.+)$/i, make: (m) => ({ command: 'new-workspace', args: { title: m[1] } }) },
  // reverse relationships
  { re: /^(?:show (?:me )?|tell me |find )?where (?:else )?(.+?) (?:is|are) (?:being )?(?:used|referenced|relied on|mentioned)(?: (?:elsewhere|anywhere else|too))?$/i, make: (m) => ({ command: 'backlinks', args: { target: m[1] } }) },
  { re: /^(?:what|which (?:things|components|models)) (?:uses|use|depends on|depend on|relies on|rely on|refers to|refer to|references) (.+)$/i, make: (m) => ({ command: 'backlinks', args: { target: m[1] } }) },
  { re: /^(?:show (?:me )?)?(?:the )?(?:backlinks|references|dependencies|dependents) (?:of|for|to) (.+)$/i, make: (m) => ({ command: 'backlinks', args: { target: m[1] } }) },
  // filtering what is shown
  { re: /^(?:hide|filter out|take away) (?:everything|all|anything|things|what(?:ever)? is)(?: that is| that's| which is)? (?:unrelated|not related|irrelevant|not relevant) to (.+)$/i, make: (m) => ({ command: 'filter', args: { keep: `everything related to ${m[1]}` } }) },
  { re: /^(?:show|focus on|only show|show only|just show|keep) (?:me )?(?:only )?(?:what (?:relates|is related) to|everything (?:related to|about|to do with)|things (?:about|related to)|the (?:things|items) about) (.+)$/i, make: (m) => ({ command: 'filter', args: { keep: `everything related to ${m[1]}` } }) },
  { re: /^(?:show|bring back|unhide|reveal) (?:everything|all|it all|all of it)(?: again)?$|^(?:clear|remove|reset) (?:the )?filters?$/i, make: () => ({ command: 'filter', args: { clear: true } }) },
  { re: /^(?:hide|filter out) (.+)$/i, make: (m) => ({ command: 'filter', args: { hide: m[1] } }) },
  // grouping
  { re: /^(?:enter|go into|open|step into) (?:the )?(.+?) group$/i, make: (m) => ({ command: 'enter', args: { target: `${m[1]} group` } }) },
  { re: /^(?:ungroup|break up|dissolve|disband) (.+)$/i, make: (m) => ({ command: 'ungroup', args: { target: m[1] } }) },
  { re: /^group (.+?)(?: (?:together|into (?:a|one) group))?(?: (?:as|called|named|under|titled) ["“]?(.+?)["”]?)?$/i, make: (m) => ({ command: 'group', args: { targets: m[1], name: m[2] } }) },
  { re: /^(?:put|place|move) (.+?) (?:in|into) (?:a |one )?(?:new )?group(?: (?:called|named) ["“]?(.+?)["”]?)?$/i, make: (m) => ({ command: 'group', args: { targets: m[1], name: m[2] } }) },
  { re: /^(?:collapse|fold|close|minimi[sz]e|shrink|hide the contents of) (.+)$/i, make: (m) => ({ command: 'collapse', args: { target: m[1] } }) },
  { re: /^(?:expand|unfold|open up|maximi[sz]e|show the contents of) (.+)$/i, make: (m) => ({ command: 'expand', args: { target: m[1] } }) },
  { re: /^(?:rename|call|name|title|retitle) (.+?) (?:to |as )?["“](.+?)["”]$/i, make: (m) => ({ command: 'rename', args: { target: m[1], name: m[2] } }) },
  { re: /^rename (.+?) (?:to|as) (.+)$/i, make: (m) => ({ command: 'rename', args: { target: m[1], name: m[2] } }) },
  // connecting
  {
    re: /^(?:disconnect|unlink|separate|cut the (?:link|connection) between) (.+?) (?:from|and) (.+)$/i,
    make: (m) => ({ command: 'disconnect', args: { from: m[1], to: m[2] } }),
  },
  {
    re: /^(?:connect|link|join|relate|tie) (.+?) (?:to|with|and) (.+?)(?:,? (?:as|saying|because)(?: it| the first)? (supports|contradicts|goes against|explains|would explain|causes|leads to|results in|depends on|relies on|is part of|part of|answers|derives from|is derived from|comes from|refers to|relates to))?$/i,
    make: (m) => ({ command: 'connect', args: { from: m[1], to: m[2], kind: relWord(m[3]) } }),
  },
  {
    re: /^(?:say|mark|note) (?:that )?(.+?) (supports|contradicts|goes against|explains|causes|leads to|depends on|relies on|answers|derives from|refers to) (.+)$/i,
    make: (m) => ({ command: 'connect', args: { from: m[1], to: m[3], kind: relWord(m[2]) } }),
  },
  // placing
  { re: /^(?:move|put|place|bring|drag|position) (.+?) (?:next to|beside|near|by|alongside|close to|right of|to the right of) (.+)$/i, make: (m) => ({ command: 'move', args: { targets: m[1], beside: m[2] } }) },
  { re: /^(?:move|put|place|bring) (.+?) (?:under|below|beneath) (.+)$/i, make: (m) => ({ command: 'move', args: { targets: m[1], below: m[2] } }) },
  { re: /^(?:organi[sz]e|tidy(?: up)?|arrange|clean up|sort out|lay out|rearrange|structure)(?: (?:this|the|my))?(?: (?:workspace|canvas|space|page|board|everything|it|this|things))?$/i, make: () => ({ command: 'organise', args: {} }) },
  // setting a value: "set price to 30", "make growth 2%", "change customers to 1,200" (before transforming)
  { re: /^(?:set|change|make|put) (.+?) (?:to |= ?|at )?(-?\d[\d,]*(?:\.\d+)?)\s*(%|£|\$|€|k|m)?$/i, make: (m) => ({ command: 'set', args: { target: m[1], value: Number(m[2].replace(/,/g, '')) * (m[3]?.toLowerCase() === 'k' ? 1e3 : m[3]?.toLowerCase() === 'm' ? 1e6 : 1) } }) },
  // transforming: shown another way (a view), or made into something new (for the intelligence layer)
  {
    re: /^(?:turn|convert|change|transform|make|show|display|view|render|present|draw|rewrite|recast) (.+?) (?:into|as|to|in) (?:an? |the form of (?:an? )?)?(.+?)(?: (?:view|form))?$/i,
    make: (m) => ({ command: 'transform', args: { target: m[1], to: m[2] } }),
  },
  { re: /^(?:graph|plot|chart|tabulate) (.+)$/i, make: (m) => ({ command: 'transform', args: { target: m[1], to: /tabulate/i.test(m[0]) ? 'table' : 'plot' } }) },
  // comparing, versions: analytical, for the intelligence layer with these as what it is about
  { re: /^compare (.+?)(?: (?:and|with|to|against|versus|vs\.?) (.+))?$/i, make: (m) => ({ command: 'compare', args: { a: m[1], b: m[2] } }) },
  {
    re: /^(?:create|make|build|add|try) (?:another|a new|an alternative|a second|a different) (?:version|scenario|copy|case)(?: of (.+?))?(?: (?:assuming|where|with|in which|if|that assumes) (.+))?$/i,
    make: (m) => ({ command: 'version', args: { target: m[1], assuming: m[2] } }),
  },
  // copying, removing
  { re: /^(?:duplicate|copy|clone|make (?:a |an independent )?copy of) (.+)$/i, make: (m) => ({ command: 'duplicate', args: { targets: m[1] } }) },
  { re: /^(?:delete|remove|get rid of|discard|erase|drop) (.+)$/i, make: (m) => ({ command: 'delete', args: { targets: m[1] } }) },
  // selecting, moving the view
  { re: /^select (?:all|everything)$/i, make: () => ({ command: 'select', args: { targets: 'everything' } }) },
  { re: /^select (.+)$/i, make: (m) => ({ command: 'select', args: { targets: m[1] } }) },
  { re: /^(?:focus on|zoom (?:in )?(?:to|on|into)|go to|take me to|jump to|cent(?:re|er) on|show me) (.+)$/i, make: (m) => ({ command: 'focus', args: { target: m[1] } }) },
  { re: /^(?:inspect|show (?:me )?(?:the )?details (?:of|for)|open the details of) (.+)$/i, make: (m) => ({ command: 'inspect', args: { target: m[1] } }) },
  { re: /^open (.+)$/i, make: (m) => ({ command: 'open', args: { target: m[1] } }) },
  // making something here, with or without its words
  {
    re: new RegExp(`^(?:add|create|make|new|insert|put|start|draw|write)(?: (?:me|us))? (?:a |an |another |one more )?(?:new )?(${KIND_RE})(?:s)?(?:(?: (?:about|for|called|named|on|saying|that says|of|with))? *[:,-]? *(.*))?$`, 'i'),
    make: (m) => ({ command: 'create', args: { kind: KIND_OF[m[1].toLowerCase().replace(/\s+/g, ' ')], text: (m[2] ?? '').trim() } }),
  },
];

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const wordNumber = (w: string) => NUMBERS[w.toLowerCase()] ?? Math.min(20, Math.max(1, Number(w) || 1));

/** An instruction's first word: when nothing above reads it, the intelligence layer is asked to. */
const IMPERATIVE = /^(?:group|ungroup|move|put|place|connect|link|join|hide|show|collapse|expand|turn|convert|transform|make|create|add|delete|remove|rename|organi[sz]e|arrange|tidy|find|open|go|compare|undo|redo|duplicate|copy|select|zoom|focus|filter|sort|align|merge|split|summari[sz]e|mark|set|swap|replace|attach|pin|bring|take|keep|lay|clean|highlight|trace|check|assess|explore|restore)\b/i;
const QUESTION = /\?$|^(?:why|what|how|when|where|who|whom|whose|which|should|could|would|is|are|was|were|do|does|did|can|will|shall|may|might|has|have|had|am)\b/i;

/** Split "group these and then collapse them" into its instructions (never "connect A and B"). */
export function clauses(text: string): string[] {
  return text
    .split(/\s*(?:;|,?\s+and then\s+|,\s+then\s+|\.\s+(?:then\s+)?(?=[a-z])|\.\s+(?=[A-Z]))\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Read one instruction into a step, or nothing. */
export function readClause(raw: string): Step | Step[] | null {
  const t = clean(raw);
  if (!t) return null;
  for (const r of RULES) {
    const m = r.re.exec(t);
    if (!m) continue;
    // a rule can decline what it matched (words that only look like its pattern): the next rule is tried
    const made = r.make(m);
    if (made) return made;
  }
  return null;
}

/**
 * What the words ask for. Every clause read: steps. Some read and some not, or none read but worded as an instruction:
 * an instruction for the intelligence layer. Otherwise a question (or a thought) for the representation.
 */
export function readIntent(text: string): Reading {
  const t = text.trim();
  if (!t) return { kind: 'question' };
  // a quantitative request is read whole first: "find the derivative and plot it", "check my work: a; b; c" are one
  // instruction, not clauses to split
  const whole = clean(t);
  for (const r of MATH_RULES) {
    const m = r.re.exec(whole);
    if (m) {
      const made = r.make(m);
      if (made) return { kind: 'steps', steps: Array.isArray(made) ? made : [made] };
    }
  }
  // a question is a question, even when it starts like an instruction ("show me why…" is asked, not done)
  const parts = clauses(t);
  const steps: Step[] = [];
  let unread = 0;
  for (const p of parts) {
    const s = readClause(p);
    if (!s) unread++;
    else steps.push(...(Array.isArray(s) ? s : [s]));
  }
  if (steps.length && !unread) {
    // "show me why prices rose" reads as focus on "why prices rose": a question, not a place to go
    if (steps.length === 1 && steps[0].command === 'focus' && /^(?:why|how|what|whether|if) /i.test(String(steps[0].args.target))) return { kind: 'question' };
    return { kind: 'steps', steps };
  }
  if (QUESTION.test(clean(t)) && !steps.length) return { kind: 'question' };
  if (IMPERATIVE.test(clean(t))) return { kind: 'instruction' };
  return { kind: 'question' };
}
