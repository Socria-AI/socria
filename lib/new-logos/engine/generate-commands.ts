// lib/new-logos/engine/generate-commands.ts — GENERATIVE OPERATIONS, said in ordinary words or done by hand.
//
// A creative collection is explored the way ideas are: the person meets real candidates and finds out what they want by
// what they keep, change and set aside. Every operation is the same whether it is said in the Omnibox, chosen on the
// action bar or done by hand on the canvas:
//
//   in words (examples)                                      what happens
//   "Give me names inspired by Latin"                        a collection (or a new direction), from that source
//   "More like this one" · "Similar, but less obvious"       variations of what is selected, derived from it
//   "Combine these two" · dropping one name on another       a blend, offered and then made from both
//   "More sophisticated" · "Find something shorter"          the preference noted, then a round steered by it
//   "Make these sound less like AI companies"                variations of those, steered and avoiding that
//   "Generate a completely different direction"              one new direction unlike the rest
//   "Surprise me"                                            an unexpected but relevant direction
//   "Remove everything that sounds corporate"                set aside here (by their traits), else asked; avoided after
//   "Keep these five" · "Shortlist this"                     shortlisted, here, with no request
//   "Not this one" · "Drop the technical direction"          set aside (and a direction folded away), with no request
//   "Compare my shortlisted names"                           a comparison in words (letters counted by the engine)
//   "What does this word actually mean?"                     its meaning, checked only from research
//   "Find historical terminology related to this concept"    terms, from research where it is available
//   "Develop this into a brand direction"                    developed (lib/new-logos/engine/ideate-commands.ts)
//   "Check whether these names are already being used"       search results where search is available; never "cleared"
//   "Start over without losing my shortlist"                 everything else folded away, a fresh collection asked for
//   "Reset my preferences"                                   what was inferred set aside (or, with "all", everything)
//
// What needs no thought is done here, at once and undoably. What needs thought is asked of the assistant as a
// generative move on the components it names; the allocation (lib/new-logos/allocator) decides how much to make and the
// validator holds the answer to it. A phrase that is not generative where it is said (nothing to steer, no candidates
// selected) goes to what it always meant: an allocation control, an idea operation, the universal operations.
//
// Pure: plans only.

import { readAdjustment } from '../allocator/feedback';
import type { GenMove } from '../allocator/contract';
import type { IdeaRequest } from '../allocator/signals';
import { matchesTrait } from '../generation/prefs';
import { groupPatch, newGroupId, type LayoutPatch } from '../groups';
import { isDirection, repRef } from '../rep-layout';
import { itemById, type CandidateForm, type ItemOf, type RepItem, type Representation } from '../representation';
import type { RepOp } from '../representation-ops';
import { descendantsOf } from './ideate-commands';
import { lookupCommand } from './manipulate-commands';
import type { WorkspaceCtx } from './resolve';

type Args = Record<string, unknown> & { refs?: string[]; target?: string };
type Plan = { label: string; command?: string; rep?: RepOp[]; layout?: LayoutPatch; result?: string[]; ui?: unknown[]; ask?: { text: string; refs: string[]; task?: { idea: IdeaRequest } } };
type Sel = { refs: string[]; items: RepItem[] };
type Def = { id: string; title: string; hint: string; needs: 'none' | 'some'; available: (ctx: WorkspaceCtx, sel: Sel) => boolean; primary?: (sel: Sel) => boolean; plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } };

/** Every generative operation, and what is done to a collection by hand. */
export type GenAct = GenMove | 'shortlist' | 'unshortlist' | 'reject' | 'restore' | 'drop-direction' | 'regroup' | 'reset' | 'restart' | 'steer-open' | 'more';
export interface GenRead {
  act: GenAct;
  form?: CandidateForm;
  field?: string;
  steer?: string;
  keep?: string;
  change?: string;
  what?: string;
  name?: string;
  shortlist?: boolean;
  all?: boolean;
}

const THIS = '(?:this|that|these|those|them|it|the selected)(?: one| ones)?';
// (never "ideas": ideas are explored by the idea operations, lib/new-logos/engine/ideate-commands.ts)
const NOUN = '(?:names?|candidates?|lines?|headlines?|slogans?|taglines?|options?|words?|terms?|concepts?)';
const COUNT = '(?:one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
const formWord = (w: string): CandidateForm => (/^(lines?|headlines?|slogans?|taglines?|titles?)$/i.test(w) ? 'phrase' : /^(terms?|words?|terminology|vocabulary)$/i.test(w) ? 'term' : /^concepts?$/i.test(w) ? 'concept' : 'name');

/** The generative operations in the words people use. Anchored: an operation is the whole of what is said. */
export const GEN_RULES: { re: RegExp; make: (m: RegExpExecArray) => GenRead }[] = [
  // the shortlist, and setting aside: no thought needed
  { re: new RegExp(`^(?:keep|shortlist|star|save|mark)\\s+${THIS}(?:\\s+${COUNT})?(?:\\s+${NOUN})?(?:\\s+(?:on|for|in) (?:the|my) shortlist)?[.!]?$|^(?:add|put) ${THIS} (?:to|on|in) (?:the|my) shortlist[.!]?$`, 'i'), make: () => ({ act: 'shortlist' }) },
  { re: new RegExp(`^(?:remove|take|drop) ${THIS} (?:from|off) (?:the|my) shortlist[.!]?$|^unshortlist ${THIS}[.!]?$`, 'i'), make: () => ({ act: 'unshortlist' }) },
  { re: /^(?:drop|discard|eliminate|remove|reject|lose|scrap|set aside|fold away|hide) (?:this|that|the) (?:(.+?) )?direction[.!]?$/i, make: (m) => ({ act: 'drop-direction', ...(m[1] ? { name: m[1] } : {}) }) },
  { re: new RegExp(`^(?:reject|discard|eliminate|set aside|scrap|cross out|strike out|drop)\\s+${THIS}(?:\\s+${NOUN})?[.!]?$|^not (?:this|that) one[.!]?$|^no(?:t)? (?:this|that)[.!]?$|^i (?:don'?t|do not) like ${THIS}[.!]?$`, 'i'), make: () => ({ act: 'reject' }) },
  { re: new RegExp(`^(?:bring|put) ${THIS} back[.!]?$|^(?:restore|reconsider|un-?reject) ${THIS}[.!]?$`, 'i'), make: () => ({ act: 'restore' }) },
  { re: /^(?:remove|drop|reject|eliminate|get rid of|cut|filter out|lose|set aside) (?:everything|anything|all(?: of)?(?: the)?(?: ones| names| candidates| lines)?|the ones|any names|names|candidates|ones) (?:that|which) (?:sounds?|feels?|looks?|reads?|is|are|seems?) (?:too |like |a bit |at all |kind of |remotely )*(.+?)[.!]?$/i, make: (m) => ({ act: 'exclude', what: m[1] }) },
  { re: /^(?:move|put) (?:this|that|these|those|them|it)(?: one| ones| names?)? (?:in|into|under|to|with) (?:the )?(.+?) direction[.!]?$/i, make: (m) => ({ act: 'regroup', name: m[1] }) },
  // preferences, and starting again
  { re: /^(?:reset|forget|clear|ignore|drop|disregard) (?:all (?:of )?)?(?:my |the |what you'?ve |what you have )?(?:inferred |creative )?(?:preferences|leanings?|picked up|inferred|learned|learnt|previous choices|choices so far)(?: (?:about|for) (?:this|these|the names))?[.!]?$/i, make: (m) => ({ act: 'reset', all: /^(clear|forget all|reset all)|\ball\b/i.test(m[0]) }) },
  { re: /^start (?:over|again|afresh)(?:,? (?:but )?(?:without losing|keeping|keep|but keep) (?:my |the )?shortlist(?:ed (?:names|ones))?)?[.!]?$|^(?:a )?(?:fresh start|clean slate)(?:,? (?:but )?keep (?:my |the )?shortlist)?[.!]?$/i, make: () => ({ act: 'restart' }) },
  // thought
  { re: /^(?:(?:give me|generate|show me|find|try)(?: some)? more(?: names| options| candidates| lines| of these)?|more (?:names|options|candidates)|keep going)(?: please)?[.!]?$/i, make: () => ({ act: 'more' }) },
  { re: new RegExp(`^(?:more like ${THIS}|(?:give me |show me |generate |find |try )?(?:some |a few |more )?variations?(?: (?:of|on) ${THIS})?|vary ${THIS}|(?:something |some )?similar(?: to ${THIS})?|riff on ${THIS}|(?:give me |show me )?(?:more )?(?:alternatives|versions) (?:of|to) ${THIS})[.!]?$`, 'i'), make: () => ({ act: 'vary' }) },
  { re: /^(?:like|similar to|more like) (?:this|that|it)(?: one)?,? but (.+?)[.!]?$/i, make: (m) => ({ act: 'vary', change: m[1] }) },
  { re: /^keep (?:the |its )?(.+?) but change (?:the |its )?(.+?)[.!]?$/i, make: (m) => ({ act: 'vary', keep: m[1], change: m[2] }) },
  { re: /^(?:combine|blend|mix|fuse) the (.+?) of (?:this|that)(?: one| name| word| line)? with the (.+?) of (?:that|this|the other)(?: one| name| word| line)?[.!]?$/i, make: (m) => ({ act: 'blend', keep: `${m[1]} of the first; ${m[2]} of the second` }) },
  { re: new RegExp(`^(?:combine|blend|merge|mix|fuse|cross) (?:these|those|them|the two|the selected|both)(?: two)?(?: ${NOUN})?(?: together)?[.!]?$`, 'i'), make: () => ({ act: 'blend' }) },
  { re: /^(?:refine|polish|improve|tidy up) (?:this|that|it)(?: one| name| line)?[.!]?$/i, make: () => ({ act: 'refine' }) },
  { re: /^(?:surprise me|something (?:unexpected|surprising|left[- ]field|wild)|(?:give me|show me|try|find) (?:something )?(?:unexpected|surprising)(?: direction)?)[.!]?$/i, make: () => ({ act: 'surprise' }) },
  { re: /^(?:generate|give me|show me|try|find|suggest|explore|add)(?: me)? (?:a |an )?(?:completely |totally |entirely |radically )?(?:different|new|fresh|another|other) (?:creative )?direction(?: (?:for|with) (?:the )?(?:names?|lines?|this|these))?[.!]?$/i, make: () => ({ act: 'direction' }) },
  { re: /^(?:give me|show me|find|generate|suggest|try|come up with)(?: me)?(?: some| more| a few)? (names?|lines?|slogans?|taglines?|headlines?|terms?|words?|concepts?|titles?)(?: that are| that sound)? (?:inspired by|from|based on|drawn from|rooted in|in) (.+?)[.!]?$/i, make: (m) => ({ act: 'generate', form: formWord(m[1]), field: m[2] }) },
  { re: /^(?:find|give me|show me|suggest|look for|look up)(?: some)? ((?:historical|scientific|technical|old|classical|latin|greek|medieval|literary|poetic) )?(terminology|terms|words|vocabulary) (?:related to|for|around|about|connected (?:to|with)|associated with) (?:this|that|it|these)(?: concept| idea| name| word)?[.!]?$/i, make: (m) => ({ act: 'generate', form: 'term', field: `${m[1] ?? ''}${m[2].toLowerCase() === 'terminology' ? 'terminology' : 'words'}`.trim() }) },
  { re: /^compare (?:my |the |these |those |all (?:the |my )?)?(shortlisted |shortlist |favourite |favorite |kept )?(?:names?|candidates?|ones?|options?|lines?|headlines?|slogans?|concepts?|terms?)[.!?]?$|^compare (?:my |the )?shortlist[.!?]?$/i, make: (m) => ({ act: 'compare', shortlist: !!m[1] || /shortlist/i.test(m[0]) }) },
  { re: /^what (?:does|do) (?:this|that|it|these|those)(?: word| name| term)? (?:actually |really |even )?mean\??$|^what(?:'s| is) the (?:meaning|origin|etymology) of (?:this|that|it)(?: word| name| term)?\??$|^where (?:does|do) (?:this|that|it)(?: word| name| term)? (?:actually |really )?come from\??$/i, make: () => ({ act: 'meaning' }) },
  { re: /^(?:check|see|find out) (?:whether|if) (?:these|those|this|that|they|it|the names?|my shortlist(?:ed names)?)(?: names?)? (?:is|are) (?:already )?(?:being used|in use|taken|available|used|registered|trademarked)[.!?]?$|^(?:are|is) (?:these|those|this|that|they|it)(?: names?)? (?:already )?(?:taken|in use|being used|available)\??$/i, make: () => ({ act: 'check' }) },
  // steering: a preference said in words, then a round under it (left to an allocation control where nothing is generative)
  { re: /^(?:(?:make (?:these|those|them|it|this|that|everything|the names|the lines|them all)(?: one| ones)?(?: sound| feel| look| read)?)|(?:(?:find|give me|show me|try|generate|i want|let'?s try|go for|i'?d like)(?: me)?(?: something| some| ones?| names?| candidates?| options?| lines?)?)|something|go)?\s*((?:more|less|a bit more|a bit less|much more|much less|a little more|a little less) [\w' -]{2,40}|shorter|longer|simpler|bolder|softer|warmer|punchier|quieter|sharper|friendlier|darker|lighter|stranger|edgier|calmer|plainer|catchier|crisper)(?: (?:ones?|names?|options?|please|still))?[.!]?$/i, make: (m) => {
      const said = m[1].replace(/^(a bit|a little|much) /i, '').trim();
      return { act: 'steer', steer: said.charAt(0).toLowerCase() + said.slice(1) };
    } },
];

/** The generative operation a request is, if it is one. */
export function readGen(said: string): GenRead | null {
  const s = said.trim();
  for (const r of GEN_RULES) {
    const m = r.re.exec(s);
    if (m) return r.make(m);
  }
  return null;
}

const DOING: Record<GenMove, string> = {
  generate: 'Generating',
  direction: 'Finding a different direction',
  surprise: 'Looking somewhere unexpected',
  vary: 'Varying it',
  blend: 'Blending them',
  steer: 'Steering the next ones',
  refine: 'Refining it',
  compare: 'Comparing them',
  exclude: 'Looking for what to set aside',
  meaning: 'Looking into what it means',
  check: 'Checking whether they are in use',
};

const isCand = (i: RepItem | undefined): i is ItemOf<'candidate'> => i?.kind === 'candidate';
const short = (it: RepItem) => (it.text.length > 32 ? `${it.text.slice(0, 31).trimEnd()}…` : it.text);
const ref = (it: RepItem) => `r:${it.id}`;
const words = (s: unknown) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, 80) : '');

/** The components a move is about: those named, else the selection. */
function chosen(ctx: WorkspaceCtx, a: Args): RepItem[] {
  return (a.refs?.length ? a.refs : a.target ? [a.target] : ctx.selection)
    .filter((r) => r.startsWith('r:'))
    .map((r) => itemById(ctx.rep, r.slice(2)))
    .filter((x): x is RepItem => !!x);
}

/** A creative direction named in words ("the technical direction"). */
export function directionNamed(rep: Representation, name: string): RepItem | null {
  const n = name.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, '').trim();
  if (!n) return null;
  const dirs = rep.items.filter((i) => i.kind === 'idea' && isDirection(rep, i.id));
  return dirs.find((d) => d.text.toLowerCase() === n) ?? dirs.find((d) => d.text.toLowerCase().startsWith(n) || d.text.toLowerCase().includes(n)) ?? null;
}

/** Where a pole sits after a preference said in words leans it ("more sophisticated" moves Playful–Sophisticated up). */
function nudges(rep: Representation, phrase: string): Record<string, number> {
  const dims = rep.allocation?.creative?.dims ?? [];
  const p = phrase.toLowerCase();
  const less = /^less\b/.test(p);
  const stem = (w: string) => w.toLowerCase().replace(/(er|est|ly|ness|ed|ing|s)$/, '').slice(0, 6);
  const said = p.replace(/^(more|less)\s+/, '').split(/[^a-z]+/).filter((w) => w.length > 2).map(stem);
  const out: Record<string, number> = {};
  for (const d of dims) {
    const hi = said.includes(stem(d.high)), lo = said.includes(stem(d.low));
    if (!hi && !lo) continue;
    const towardHigh = (hi && !less) || (lo && less);
    out[d.id] = Math.round(Math.min(1, Math.max(0, d.at + (towardHigh ? 0.25 : -0.25))) * 100) / 100;
  }
  return out;
}

/** A direction set aside: its open candidates set aside, the direction avoided from now on, and the whole folded away
 *  into one tile (what was shortlisted in it stays in view). */
function dropDirection(ctx: WorkspaceCtx, dir: RepItem): Plan | { error: string } {
  const kids = descendantsOf(ctx.rep, dir.id).map((id) => itemById(ctx.rep, id)).filter((x): x is RepItem => !!x);
  const open = kids.filter((k): k is ItemOf<'candidate'> => isCand(k) && k.status === 'open');
  const fold = [dir, ...kids.filter((k) => !(isCand(k) && k.status === 'shortlisted'))].map(ref).filter((r) => !!ctx.layout.items[r]);
  const layout = fold.length ? groupPatch(ctx.layout, fold, { gid: newGroupId(new Set(Object.keys(ctx.layout.groups ?? {}))), name: `Set aside: ${short(dir)}`, collapsed: true }) : null;
  return {
    label: `Set aside the ‘${short(dir)}’ direction${open.length ? ` (${open.length})` : ''}`,
    command: 'generate',
    rep: [{ op: 'allocate', set: { creative: { avoid: [dir.text] } } }, ...open.map((c) => ({ op: 'status', id: c.id, status: 'rejected' }) as RepOp)],
    ...(layout ? { layout } : {}),
    result: [ref(dir)],
  };
}

/** Candidates moved into a direction: their place in it (below what is there) and their relation to it. */
function regroup(ctx: WorkspaceCtx, cands: ItemOf<'candidate'>[], dir: RepItem): Plan {
  const ops: RepOp[] = [];
  for (const c of cands) {
    for (const r of ctx.rep.relations) if (r.from === c.id && r.kind === 'part_of' && r.to !== dir.id) ops.push({ op: 'unrelate', from: c.id, to: r.to, kind: 'part_of' });
    if (!ctx.rep.relations.some((r) => r.from === c.id && r.kind === 'part_of' && r.to === dir.id)) ops.push({ op: 'relate', from: c.id, to: dir.id, kind: 'part_of' });
  }
  const at = ctx.layout.items[ref(dir)];
  const items: Record<string, { x: number; y: number }> = {};
  if (at) {
    const members = ctx.rep.relations.filter((r) => r.to === dir.id && r.kind === 'part_of' && !cands.some((c) => c.id === r.from)).map((r) => `r:${r.from}`);
    let y = Math.max(at.y + ctx.sizeOf(ref(dir)).h, ...members.map((m) => (ctx.layout.items[m] ? ctx.layout.items[m].y + ctx.sizeOf(m).h : 0))) + 12;
    for (const c of cands) {
      items[ref(c)] = { x: at.x, y };
      y += ctx.sizeOf(ref(c)).h + 12;
    }
  }
  return { label: cands.length === 1 ? `Moved ‘${short(cands[0])}’ into ‘${short(dir)}’` : `Moved ${cands.length} into ‘${short(dir)}’`, command: 'generate', rep: ops, ...(Object.keys(items).length ? { layout: { items } as LayoutPatch } : {}), result: cands.map(ref) };
}

/** Another command's plan, for a phrase that means something else where it is said. */
const other = (ctx: WorkspaceCtx, id: string, args: Args) => (lookupCommand(id) as { plan: (c: WorkspaceCtx, x: Args) => Plan | { error: string } } | undefined)?.plan(ctx, args);

export function GENERATE_COMMANDS(): Def[] {
  return [
    {
      id: 'generate',
      title: 'Generate',
      hint: 'Vary, blend, steer, shortlist, set aside, compare',
      needs: 'none',
      // reached through the Omnibox and the contextual actions below, never offered bare
      available: () => false,
      plan(ctx, a) {
        const act = String(a.act ?? '') as GenAct;
        const said = typeof a.said === 'string' && a.said.trim() ? a.said.trim().slice(0, 400) : '';
        const items = chosen(ctx, a);
        const cands = items.filter(isCand);
        const all = ctx.rep.items.filter(isCand);
        const ask = (move: GenMove, target: RepItem[], extra: Partial<IdeaRequest> = {}, before: Partial<Plan> = {}): Plan => ({
          label: DOING[move],
          command: 'generate',
          ...before,
          ask: { text: said || `${DOING[move]}${target.length === 1 ? `: ${target[0].text}` : ''}`, refs: target.map(ref), task: { idea: { move, target: target.map(ref), ...extra } } },
        });
        switch (act) {
          case 'shortlist': {
            if (!cands.length) return other(ctx, 'ideate', { ...a, act: 'collect' }) ?? { error: 'Select the candidates to keep.' };
            const ops = cands.filter((c) => c.status !== 'shortlisted').map((c) => ({ op: 'status', id: c.id, status: 'shortlisted' }) as RepOp);
            if (!ops.length) return { error: cands.length === 1 ? 'That is on the shortlist already.' : 'Those are on the shortlist already.' };
            return { label: ops.length === 1 ? `Shortlisted ‘${short(cands.find((c) => c.status !== 'shortlisted')!)}’` : `Shortlisted ${ops.length}`, command: 'generate', rep: ops, result: cands.map(ref) };
          }
          case 'unshortlist': {
            const ops = cands.filter((c) => c.status === 'shortlisted').map((c) => ({ op: 'status', id: c.id, status: 'open' }) as RepOp);
            if (!ops.length) return { error: 'Select something on the shortlist.' };
            return { label: ops.length === 1 ? 'Taken off the shortlist' : `Took ${ops.length} off the shortlist`, command: 'generate', rep: ops, result: cands.map(ref) };
          }
          case 'reject': {
            const dir = items.find((i) => i.kind === 'idea' && isDirection(ctx.rep, i.id));
            if (!cands.length && dir) return dropDirection(ctx, dir);
            if (!cands.length) return { error: 'Select what to set aside.' };
            const ops = cands.filter((c) => c.status !== 'rejected').map((c) => ({ op: 'status', id: c.id, status: 'rejected' }) as RepOp);
            if (!ops.length) return { error: 'That is set aside already.' };
            return { label: ops.length === 1 ? `Set aside ‘${short(cands[0])}’` : `Set aside ${ops.length}`, command: 'generate', rep: ops, result: cands.map(ref) };
          }
          case 'restore': {
            const ops = cands.filter((c) => c.status === 'rejected').map((c) => ({ op: 'status', id: c.id, status: 'open' }) as RepOp);
            if (!ops.length) return { error: 'Select something set aside to bring back.' };
            return { label: ops.length === 1 ? `Brought back ‘${short(cands[0])}’` : `Brought back ${ops.length}`, command: 'generate', rep: ops, result: cands.map(ref) };
          }
          case 'drop-direction': {
            const dir = typeof a.name === 'string' && a.name ? directionNamed(ctx.rep, a.name) : items.find((i) => i.kind === 'idea' && isDirection(ctx.rep, i.id));
            if (!dir) return { error: typeof a.name === 'string' && a.name ? `There is no ‘${a.name}’ direction here.` : 'Select the direction to set aside.' };
            return dropDirection(ctx, dir);
          }
          case 'regroup': {
            const into = typeof a.into === 'string' && a.into.startsWith('r:') ? itemById(ctx.rep, a.into.slice(2)) : null;
            const dir = into?.kind === 'idea' ? into : typeof a.name === 'string' ? directionNamed(ctx.rep, a.name) : null;
            if (!dir) return { error: `There is no ‘${String(a.name ?? '')}’ direction here.` };
            if (!cands.length) return { error: 'Select the candidates to move.' };
            return regroup(ctx, cands, dir);
          }
          case 'exclude': {
            const what = words(a.what);
            if (!what) return { error: 'Set aside what?' };
            const pref: RepOp = { op: 'allocate', set: { creative: { avoid: [what] } } };
            const open = all.filter((c) => c.status === 'open');
            const hits = open.filter((c) => matchesTrait(c, what));
            if (hits.length) return { label: `Set aside ${hits.length === 1 ? `‘${short(hits[0])}’` : hits.length} (${what}); avoided from now on`, command: 'generate', rep: [pref, ...hits.map((c) => ({ op: 'status', id: c.id, status: 'rejected' }) as RepOp)], result: [] };
            if (!open.length) return { label: `Noted: nothing ${what} from now on`, command: 'generate', rep: [pref], result: [] };
            return ask('exclude', open, {}, { rep: [pref] });
          }
          case 'reset':
            return { label: a.all === true ? 'Cleared the preferences of this exploration' : 'What was inferred from your choices is set aside; what you said still counts', command: 'generate', rep: [{ op: 'allocate', set: { creative: { reset: a.all === true ? 'all' : 'inferred' } } }], result: [] };
          case 'restart': {
            const keep = all.filter((c) => c.status === 'shortlisted');
            const dirs = ctx.rep.items.filter((i) => i.kind === 'idea' && isDirection(ctx.rep, i.id));
            const fold = [...all.filter((c) => c.status !== 'shortlisted'), ...dirs].map(ref).filter((r) => !!ctx.layout.items[r]);
            const layout = fold.length ? groupPatch(ctx.layout, fold, { gid: newGroupId(new Set(Object.keys(ctx.layout.groups ?? {}))), name: 'Earlier round', collapsed: true }) : null;
            const p = ask('generate', [], { fresh: true }, { rep: [{ op: 'allocate', set: { creative: { reset: 'inferred' } } }], ...(layout ? { layout } : {}) });
            return { ...p, label: `Starting afresh${keep.length ? `; ${keep.length} shortlisted kept` : ''}` };
          }
          case 'steer': {
            const phrase = words(a.steer);
            if (!all.length) {
              // nothing generative here: the words are an allocation control ("less technical", "shorter")
              const adj = readAdjustment(said || phrase);
              if (adj) return other(ctx, 'allocate', { move: adj.move, ...(adj.concept ? { concept: adj.concept } : {}), said: said || phrase }) ?? { error: 'Nothing to steer yet.' };
              // otherwise what it always was: words for the assistant, about what is selected
              return { label: 'Asking', ask: { text: said || phrase, refs: ctx.selection.filter((r) => r.startsWith('r:')) } };
            }
            if (!phrase) return { error: 'Steer it how?' };
            const at = nudges(ctx.rep, phrase);
            return ask('steer', cands, { steer: phrase }, { rep: [{ op: 'allocate', set: { creative: { say: [phrase], ...(Object.keys(at).length ? { at } : {}) } } }] });
          }
          case 'steer-open':
            if (!all.length) return { error: 'Nothing to steer yet.' };
            return { label: 'Steering', command: 'generate', ui: [{ do: 'steer' }] };
          case 'more':
            // another round under the steering as it stands (around what is selected, if anything)
            if (!all.length) return { error: 'Nothing to make more of yet: ask for names, lines or concepts first.' };
            return { ...ask('steer', cands), label: 'Generating more' };
          case 'vary':
          case 'refine': {
            if (!cands.length) return items.length ? other(ctx, 'ideate', { ...a, act: 'explore' }) ?? { error: 'Select the candidate to vary.' } : { error: `Select the candidate to ${act === 'refine' ? 'refine' : 'vary'}.` };
            return ask(act, cands, { ...(words(a.keep) ? { keep: [words(a.keep)] } : {}), ...(words(a.change) ? { change: [words(a.change)] } : {}) });
          }
          case 'blend': {
            if (cands.length < 2) return other(ctx, 'ideate', { ...a, act: 'combine' }) ?? { error: 'Select two or more candidates to blend.' };
            return ask('blend', cands, words(a.keep) ? { keep: [words(a.keep)] } : {});
          }
          case 'direction':
            if (!all.length) return other(ctx, 'ideate', { ...a, act: 'diverge' }) ?? { error: 'Nothing to take in another direction yet.' };
            return ask('direction', []);
          case 'surprise':
            return ask('surprise', []);
          case 'generate':
            return ask('generate', items, { ...(a.form ? { form: a.form as CandidateForm } : {}), ...(words(a.field) ? { field: words(a.field) } : {}) });
          case 'compare': {
            const pick = a.shortlist === true ? all.filter((c) => c.status === 'shortlisted') : cands;
            if (pick.length < 2) {
              if (a.shortlist !== true && items.length >= 2) return other(ctx, 'compare', { refs: items.map(ref) }) ?? { error: 'Those cannot be compared here.' };
              return { error: a.shortlist === true ? 'Shortlist two or more to compare them.' : 'Select two or more candidates to compare.' };
            }
            return ask('compare', pick);
          }
          case 'meaning': {
            const c = cands[0];
            if (!c) return { error: 'Select the word to look into.' };
            return ask('meaning', [c]);
          }
          case 'check': {
            const pick = cands.length ? cands : all.filter((c) => c.status === 'shortlisted');
            if (!pick.length) return { error: 'Select or shortlist the names to check.' };
            return ask('check', pick);
          }
          default:
            return { error: 'Not a way of generating.' };
        }
      },
    },
    // the contextual actions on selected candidates (the adaptive action bar): each the same operation as its words
    ...ACTIONS.map(([id, title, hint, act, count, primary]): Def => ({
      id,
      title,
      hint,
      needs: 'some',
      available: (_ctx, sel) => sel.items.length > 0 && sel.items.every((i) => i.kind === 'candidate') && (count === 'one' ? sel.items.length === 1 : count === 'many' ? sel.items.length >= 2 : true),
      primary: () => primary,
      plan: (ctx, a) => (act === 'develop' ? developCandidate(ctx, a) : GENERATE_COMMANDS()[0].plan(ctx, { ...a, act })),
    })),
  ];
}

/** A candidate developed: a name into a brand direction, anything else into a concept (ideate's develop). */
function developCandidate(ctx: WorkspaceCtx, a: Args): Plan | { error: string } {
  const c = chosen(ctx, a).find(isCand);
  if (!c) return { error: 'Select the candidate to develop.' };
  return other(ctx, 'ideate', { ...a, act: 'develop', refs: [ref(c)], toward: c.form === 'name' || c.form === 'phrase' || c.form === 'term' ? 'brand' : 'concept' }) ?? { error: 'That cannot be developed here.' };
}

/** [command id, title, hint, act, how many selected, offered first]. */
const ACTIONS: [string, string, string, GenAct | 'develop', 'any' | 'one' | 'many', boolean][] = [
  ['vary-candidates', 'More like this', 'Variations of what is selected', 'vary', 'any', true],
  ['blend-candidates', 'Blend', 'One that takes what is wanted from each', 'blend', 'many', true],
  ['shortlist-candidates', 'Shortlist', 'Keep it in view', 'shortlist', 'any', true],
  ['reject-candidates', 'Set aside', 'Not this (and it says something about what you want)', 'reject', 'any', false],
  ['steer-candidates', 'Steer', 'Lean the next ones', 'steer-open', 'any', false],
  ['compare-candidates', 'Compare', 'Side by side, in words', 'compare', 'many', false],
  ['develop-candidate', 'Develop', 'Into a brand direction or a concept', 'develop', 'one', false],
  ['meaning-candidate', 'What it means', 'Its meaning or origin, checked only from research', 'meaning', 'one', false],
];


