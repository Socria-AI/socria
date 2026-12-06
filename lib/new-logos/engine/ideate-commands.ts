// lib/new-logos/engine/ideate-commands.ts — THE EXPLORATORY OPERATIONS, AS COMMANDS OF THE OPERATION ENGINE.
//
// Explore, branch, take a different direction, combine, challenge, discover, connect, develop, judge for
// practicality, organise into themes, remove repetition, keep for later, collapse or open a branch. Said in the
// Omnibox in ordinary words (readIdea), offered on the canvas (the action bar, dropping one idea on another), resolved
// against what is selected or named. What can be done here is done here, at once and undoably — keeping an idea,
// merging ideas that say the same thing, folding a branch into a tile — and what needs thought is handed to the
// representation intelligence as an exploratory move on exactly those components, where the cognitive allocator
// decides how far it goes (lib/new-logos/allocator/policies.ts explorationFor) and the validator holds it to that.

import { restates } from '../composition-check';
import { TOWARDS, type IdeaMove, type Toward } from '../allocator/contract';
import type { IdeaRequest } from '../allocator/signals';
import { itemById, type RepItem, type Representation } from '../representation';
import type { RepOp } from '../representation-ops';
import { groupPatch, newGroupId, type LayoutPatch } from '../groups';
import type { WorkspaceCtx } from './resolve';
import { lookupCommand } from './manipulate-commands';

type Args = Record<string, unknown> & { refs?: string[]; target?: string };
type Plan = { label: string; command?: string; rep?: RepOp[]; layout?: LayoutPatch; result?: string[]; ui?: unknown[]; nodes?: { do: 'create'; type: 'objective'; title: string; then?: 'navigate' }[]; ask?: { text: string; refs: string[]; task?: { idea: IdeaRequest } } };
type Sel = { refs: string[]; items: RepItem[] };
type Def = { id: string; title: string; hint: string; needs: 'none' | 'some'; available: (ctx: WorkspaceCtx, sel: Sel) => boolean; primary?: (sel: Sel) => boolean; plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } };

/** Every move, and what can be done to a branch by hand. */
export type IdeaAct = IdeaMove | 'collect' | 'collapse' | 'expand' | 'project';
export interface IdeaRead {
  act: IdeaAct;
  assumption?: string;
  toward?: Toward;
  field?: string;
  /** a direction named in words ("opportunities involving business decision-making") */
  focus?: string;
}

const T = '(?:this|that|it|these|those|them|the selected)';
const IDEA = '(?: idea| ideas| direction| directions| concept| concepts| one| ones| option| options)?';
const toward = (w: string): Toward => {
  const x = w.toLowerCase();
  if (/hypothes|research/.test(x)) return 'hypothesis';
  if (/brand/.test(x)) return 'brand';
  if (/business/.test(x)) return 'business';
  if (/prototype|spec/.test(x)) return 'prototype';
  if (/experiment|test/.test(x)) return 'experiment';
  if (/decision/.test(x)) return 'decision';
  if (/document|doc\b|write-?up/.test(x)) return 'document';
  if (/plan|roadmap|implementation/.test(x)) return 'plan';
  return 'concept';
};

/** The exploratory operations, in the words people use. Anchored: a move is the whole of what is said. */
export const IDEA_RULES: { re: RegExp; make: (m: RegExpExecArray) => IdeaRead }[] = [
  // keeping, a branch by hand, and a workspace of its own (no thought needed)
  { re: new RegExp(`^(?:turn|make) ${T}${IDEA} into (?:a |an )?(?:new )?(?:project|workspace|objective)(?: of its own)?[.!]?$|^(?:start|create|open|make|begin) (?:a |an )?(?:new )?(?:project|workspace|objective) (?:from|for|out of|on|about|with) ${T}${IDEA}[.!]?$`, 'i'), make: () => ({ act: 'project' }) },
  { re: new RegExp(`^(?:keep|save|collect|bookmark|park|hold on to|hang on to) ${T}${IDEA}(?: for later| for now)?[.!]?$`, 'i'), make: () => ({ act: 'collect' }) },
  { re: /^(?:collapse|fold(?: up)?|hide|close) (?:this|that|the) branch(?: up)?[.!]?$/i, make: () => ({ act: 'collapse' }) },
  { re: /^(?:expand|open(?: up)?|unfold|show) (?:this|that|the) branch(?: again)?[.!]?$/i, make: () => ({ act: 'expand' }) },
  { re: /^(?:remove|delete|clear|get rid of|drop|merge) (?:the |all the |any )?(?:repetitive|duplicate|duplicated|repeated|redundant|overlapping) (?:ideas|ones|directions|concepts)[.!]?$/i, make: () => ({ act: 'dedupe' }) },
  { re: /^(?:organi[sz]e|group|sort|cluster|arrange) (?:these|the|my|all the|all these)? ?(?:ideas|directions|concepts|possibilities)? ?(?:into|by) (?:themes|topics|groups|categories|clusters)[.!]?$/i, make: () => ({ act: 'organise' }) },
  // thought
  { re: new RegExp(`^(?:explore|expand on|dig into|go into|develop|build on) ${T}${IDEA} (?:further|more|deeper|a bit more)[.!]?$|^explore ${T}${IDEA}[.!]?$|^(?:what else|more like this|more ideas like this|go further with ${T})[.!?]?$`, 'i'), make: () => ({ act: 'explore' }) },
  { re: /^explore (?:the )?(?:opportunities|ideas|possibilities|directions|options) (?:involving|around|in|related to|about|for|with|within) (.+?)[.!]?$/i, make: (m) => ({ act: 'explore', focus: m[1] }) },
  { re: new RegExp(`^(?:find|show me|look for|suggest) (?:more )?(?:opportunities|ideas|possibilities) (?:related to|around|for|in|from|based on) ${T}[.!]?$`, 'i'), make: () => ({ act: 'explore' }) },
  { re: /^(?:make|create|start|add|open|try) (?:a |an )?(?:separate |new |alternative |parallel |different )?branch(?: (?:assuming|where|in which|for|if|with|that assumes|supposing) (.+?))?[.!]?$/i, make: (m) => ({ act: 'branch', ...(m[1] ? { assumption: m[1] } : {}) }) },
  { re: new RegExp(`^(?:branch|fork) ${T}(?: (?:off|out))?(?: (?:assuming|where|for|if|with) (.+?))?[.!]?$`, 'i'), make: (m) => ({ act: 'branch', ...(m[1] ? { assumption: m[1] } : {}) }) },
  { re: /^(?:give me|show me|try|suggest|i want|let'?s try) (?:a |an |some )?(?:completely |totally |radically |entirely )?(?:different|new|another|other|fresh) (?:direction|angle|approach|take|idea)s?[.!]?$|^something completely different[.!]?$/i, make: () => ({ act: 'diverge' }) },
  { re: new RegExp(`^combine ${T}(?: two| both)?${IDEA}[.!]?$|^what (?:happens|would happen|could happen|do we get) if we combine ${T}${IDEA}\\??$|^(?:blend|mix|cross|fuse) ${T}${IDEA}(?: together)?[.!]?$`, 'i'), make: () => ({ act: 'combine' }) },
  { re: new RegExp(`^challenge ${T}${IDEA}[.!]?$|^challenge (?:this|that|the) (?:assumption|claim|premise)[.!]?$|^(?:what(?:'s| is) wrong with|poke holes in|stress[- ]test|critique|play devil'?s advocate (?:with|on)) ${T}${IDEA}[.!?]?$|^what are the (?:weaknesses|risks|flaws|holes) (?:of|in|with) ${T}${IDEA}\\??$`, 'i'), make: () => ({ act: 'challenge' }) },
  { re: /^what (?:other )?(?:industries|fields|disciplines|companies|products|areas|domains) (?:use|do|have|apply|already do|already use) (?:something similar|this|anything like this|similar ideas|it)\??$/i, make: () => ({ act: 'discover' }) },
  { re: new RegExp(`^(?:find|show me|look for|what are the) (?:connections|links|analogies|parallels) (?:between|with) ${T}(?: idea)? and (.+?)[.!?]?$`, 'i'), make: (m) => ({ act: 'discover', field: m[1] }) },
  { re: /^(?:what (?:can|could) (?:we|i) (?:learn|borrow|steal) from|bring in ideas from|look at how) (.+?)(?: (?:does|do|would) (?:it|this))?[.!?]?$/i, make: (m) => ({ act: 'discover', field: m[1] }) },
  { re: /^(?:find|look for|show me) (?:ideas|inspiration|approaches|analogies) (?:from|in) (?:other )?(industries|fields|disciplines|.+?)[.!]?$/i, make: (m) => ({ act: 'discover', ...(/^(industries|fields|disciplines)$/i.test(m[1]) ? {} : { field: m[1] }) }) },
  { re: /^(?:show me|find|what are|surface) (?:the )?(?:connections|links|relationships)(?: (?:i haven'?t considered|i might have missed|i'?m missing|between (?:these|them|my ideas|the ideas)))?[.!?]?$|^how (?:do|might|could) (?:these|my) (?:ideas )?(?:connect|relate|fit together)\??$/i, make: () => ({ act: 'connect' }) },
  { re: new RegExp(`^(?:turn|make|develop|shape|grow) ${T}${IDEA} into (?:a |an )?(product concept|concept|product|research plan|research hypothesis|hypothesis|business model|business|prototype(?: spec(?:ification)?)?|spec(?:ification)?|experiment|test|plan|implementation plan|roadmap|decision(?: framework)?|document|doc|write-?up|brand(?: direction| identity| positioning| story)?)[.!]?$`, 'i'), make: (m) => ({ act: 'develop', toward: toward(m[1]) }) },
  { re: new RegExp(`^develop ${T}${IDEA}[.!]?$`, 'i'), make: () => ({ act: 'develop', toward: 'concept' }) },
  { re: new RegExp(`^(?:help me )?(?:find a way to|figure out how to|work out how to|design a way to) (?:test|validate|check) ${T}${IDEA}[.!?]?$|^how (?:can|could|would|might) (?:i|we) (?:test|validate) ${T}${IDEA}\\??$`, 'i'), make: () => ({ act: 'develop', toward: 'experiment' }) },
  { re: /^(?:develop|take forward|pursue|build out) the (?:most )?(?:practical|promising|feasible|realistic|viable) (?:ideas?|ones?|directions?|options?)[.!]?$|^which (?:of these )?(?:ideas? |directions? )?(?:is|are) (?:the )?most (?:practical|promising|feasible|realistic)\??$/i, make: () => ({ act: 'practical' }) },
];

/** The exploratory operation a request is, if it is one. */
export function readIdea(said: string): IdeaRead | null {
  const s = said.trim();
  for (const r of IDEA_RULES) {
    const m = r.re.exec(s);
    if (m) return r.make(m);
  }
  return null;
}

const IDEA_LIKE = new Set(['idea', 'hypothesis', 'goal', 'statement', 'question', 'decision', 'assumption', 'observation', 'entity', 'unknown']);
const short = (it: RepItem) => (it.text.length > 40 ? `${it.text.slice(0, 39).trimEnd()}…` : it.text || 'it');

/** The components a move is about: those named, else the selection. */
function chosen(ctx: WorkspaceCtx, a: Args): RepItem[] {
  return (a.refs?.length ? a.refs : a.target ? [a.target] : ctx.selection)
    .filter((r) => r.startsWith('r:'))
    .map((r) => itemById(ctx.rep, r.slice(2)))
    .filter((x): x is RepItem => !!x);
}

/** An idea named in words: the one whose words are most like them. */
export function ideaNamed(rep: Representation, words: string): RepItem | null {
  const scored = rep.items
    .filter((i) => IDEA_LIKE.has(i.kind) && i.text)
    .map((i) => ({ i, s: restates(words, i.text) ? 2 : restates(i.text, words) ? 1 : 0 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  return scored[0]?.i ?? null;
}

/** What was developed from an idea: everything derived from it, or part of it, however deep (never the idea). */
export function descendantsOf(rep: Representation, id: string): string[] {
  const out: string[] = [];
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    const at = queue.shift()!;
    for (const r of rep.relations)
      if (r.to === at && (r.kind === 'derives' || r.kind === 'part_of') && !seen.has(r.from)) {
        seen.add(r.from);
        out.push(r.from);
        queue.push(r.from);
      }
  }
  return out;
}

/** Ideas that say the same thing, as merges: into the person's own, else the earliest. */
export function repeats(rep: Representation): { into: string; ids: string[] }[] {
  const ideas = rep.items.filter((i) => i.kind === 'idea' || i.kind === 'hypothesis');
  const used = new Set<string>();
  const out: { into: string; ids: string[] }[] = [];
  for (const a of ideas) {
    if (used.has(a.id)) continue;
    const twins = ideas.filter((b) => b !== a && !used.has(b.id) && restates(a.text, b.text) && restates(b.text, a.text));
    if (!twins.length) continue;
    const all = [a, ...twins];
    const keep = all.find((x) => x.by === 'person') ?? [...all].sort((x, y) => x.at - y.at)[0];
    for (const x of all) used.add(x.id);
    out.push({ into: keep.id, ids: all.filter((x) => x !== keep).map((x) => x.id) });
  }
  return out;
}

const DOING: Record<IdeaAct, string> = {
  start: 'Exploring',
  explore: 'Exploring it further',
  branch: 'Making a separate branch',
  diverge: 'Looking for a different direction',
  combine: 'Combining them',
  challenge: 'Challenging it',
  discover: 'Looking across other fields',
  connect: 'Looking for connections',
  develop: 'Developing it',
  organise: 'Organising the ideas into themes',
  dedupe: 'Looking for ideas that repeat',
  practical: 'Weighing which are most practical',
  collect: 'Keeping it',
  collapse: 'Collapsing the branch',
  expand: 'Opening the branch',
  project: 'Starting a workspace for it',
};

export function IDEATE_COMMANDS(): Def[] {
  return [
    {
      id: 'ideate',
      title: 'Explore',
      hint: 'Explore, branch, combine, challenge, discover, develop, keep',
      needs: 'none',
      // reached through the Omnibox and the contextual actions below, never offered bare
      available: () => false,
      plan(ctx, a) {
        const act = String(a.act ?? a.move ?? '') as IdeaAct;
        if (!(act in DOING)) return { error: 'Not a way of exploring.' };
        let items = chosen(ctx, a);
        const said = typeof a.said === 'string' && a.said.trim() ? a.said.trim().slice(0, 400) : '';
        // a direction named in words: the idea it is, if it is here
        if (!items.length && typeof a.focus === 'string' && a.focus.trim()) {
          const named = ideaNamed(ctx.rep, a.focus);
          if (named) items = [named];
        }
        const refs = items.map((i) => `r:${i.id}`);
        switch (act) {
          case 'collect': {
            if (!items.length) return { error: 'Select the idea to keep.' };
            const kept = items.filter((i) => !i.kept);
            if (!kept.length) return { error: items.length === 1 ? 'That is kept already.' : 'Those are kept already.' };
            return { label: kept.length === 1 ? `Keeping ‘${short(kept[0])}’ for later` : `Keeping ${kept.length} ideas for later`, command: 'ideate', ui: kept.map((i) => ({ do: 'keep', ref: `r:${i.id}`, as: i.kind === 'question' || i.kind === 'unknown' ? 'question' : i.kind === 'decision' ? 'decision' : 'knowledge' })), result: refs };
          }
          case 'collapse':
          case 'expand': {
            if (items.length !== 1) return { error: 'Select the idea whose branch it is.' };
            const kids = descendantsOf(ctx.rep, items[0].id).map((id) => `r:${id}`).filter((r) => !!ctx.layout.items[r]);
            if (!kids.length) return { error: `Nothing has grown from ‘${short(items[0])}’ yet.` };
            const groups = [...new Set(kids.map((r) => ctx.layout.items[r]?.group).filter((g): g is string => !!g))];
            const own = groups.length === 1 && kids.every((r) => ctx.layout.items[r]?.group === groups[0]) ? groups[0] : null;
            if (act === 'expand') {
              if (!own || !ctx.layout.groups?.[own]?.collapsed) return { error: 'That branch is open.' };
              return { label: `Opened the branch from ‘${short(items[0])}’`, command: 'ideate', layout: { groups: { [own]: { ...ctx.layout.groups[own], collapsed: undefined } } }, result: kids };
            }
            if (own) {
              if (ctx.layout.groups?.[own]?.collapsed) return { error: 'That branch is collapsed already.' };
              return { label: `Collapsed the branch from ‘${short(items[0])}’`, command: 'ideate', layout: { groups: { [own]: { ...ctx.layout.groups![own], collapsed: true } } }, result: [`g:${own}`] };
            }
            const gid = newGroupId(new Set(Object.keys(ctx.layout.groups ?? {})));
            const p = groupPatch(ctx.layout, kids, { gid, name: `From ‘${short(items[0])}’`, collapsed: true });
            if (!p) return { error: 'That branch cannot be collapsed here.' };
            return { label: `Collapsed the branch from ‘${short(items[0])}’ (${kids.length})`, command: 'ideate', layout: p, result: [`g:${gid}`] };
          }
          case 'project': {
            // a workspace of its own, named for the idea: the practical work continues there
            if (items.length !== 1) return { error: 'Select the idea to start a workspace for.' };
            const t = items[0].text.slice(0, 200);
            return { label: `Started the workspace ‘${short(items[0])}’`, command: 'ideate', nodes: [{ do: 'create', type: 'objective', title: t.charAt(0).toUpperCase() + t.slice(1), then: 'navigate' }] };
          }
          case 'dedupe': {
            const found = repeats(items.length > 1 ? { ...ctx.rep, items: items } : ctx.rep);
            if (found.length) {
              const n = found.reduce((k, f) => k + f.ids.length, 0);
              return { label: `Merged ${n === 1 ? 'an idea' : `${n} ideas`} that said the same as another`, command: 'ideate', rep: found.map((f) => ({ op: 'merge', ids: f.ids, into: f.into })), result: found.map((f) => `r:${f.into}`) };
            }
            break; // nothing repeats word for word: the assistant looks for what repeats in meaning
          }
          case 'combine': {
            // ideas combine into a new concept; anything else combines as it always has (equations into a system,
            // vectors added, graphs overlaid), by the universal operation
            const ideas = items.length >= 2 && items.some((i) => i.kind === 'idea') && items.every((i) => IDEA_LIKE.has(i.kind));
            if (!ideas) {
              const universal = lookupCommand('combine') as { plan: (c: WorkspaceCtx, x: Args) => ReturnType<Def['plan']> } | undefined;
              if (universal) return universal.plan(ctx, { ...(refs.length ? { refs } : {}), ...(said ? { said } : {}) });
              if (items.length < 2) return { error: 'Select two or more ideas to combine.' };
            }
            break;
          }
          case 'challenge':
          case 'branch':
          case 'develop':
            if (!items.length) return { error: act === 'branch' ? 'Select the idea to branch from.' : act === 'develop' ? 'Select the idea to develop.' : 'Select what to challenge.' };
            break;
          default:
            break;
        }
        const move = act as IdeaMove;
        const idea: IdeaRequest = {
          move,
          target: refs,
          ...(typeof a.assumption === 'string' && a.assumption.trim() ? { assumption: a.assumption.trim().slice(0, 160) } : {}),
          ...(typeof a.toward === 'string' && (TOWARDS as readonly string[]).includes(a.toward) ? { toward: a.toward as Toward } : {}),
          ...(typeof a.field === 'string' && a.field.trim() ? { field: a.field.trim().slice(0, 80) } : typeof a.focus === 'string' && a.focus.trim() && !items.length ? { field: a.focus.trim().slice(0, 80) } : {}),
        };
        const text = said || `${DOING[act]}${items.length === 1 ? `: ${items[0].text}` : ''}`;
        return { label: DOING[act], command: 'ideate', ask: { text, refs, task: { idea } } };
      },
    },
    // the contextual actions on selected ideas (the adaptive action bar): each the same operation as its words
    ...ACTIONS.map(([id, title, hint, act, many, primary]): Def => ({
      id,
      title,
      hint,
      needs: 'some',
      available: (_ctx, sel) => (many ? sel.items.length >= 2 && sel.items.every((i) => IDEA_LIKE.has(i.kind)) && sel.items.some((i) => i.kind === 'idea') : sel.items.length === 1 && sel.items[0].kind === 'idea'),
      primary: () => primary,
      plan: (ctx, a) => IDEATE_COMMANDS()[0].plan(ctx, { ...a, act }),
    })),
  ];
}

/** [command id, title, hint, act, for several ideas, offered first]. */
const ACTIONS: [string, string, string, IdeaAct, boolean, boolean][] = [
  ['combine-ideas', 'Combine', 'A new concept from these ideas together', 'combine', true, true],
  ['explore-idea', 'Explore', 'New directions from this idea', 'explore', false, true],
  ['challenge-idea', 'Challenge', 'Its weaknesses, assumptions and other readings', 'challenge', false, true],
  ['develop-idea', 'Develop', 'Make it a concrete concept', 'develop', false, true],
  ['keep-idea', 'Keep', 'Keep it for later (Saved)', 'collect', false, false],
  ['branch-idea', 'Branch', 'An independent alternative beside it', 'branch', false, false],
  ['discover-idea', 'Across fields', 'What other fields know that bears on it', 'discover', false, false],
];
