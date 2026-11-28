// lib/new-logos/lenses.ts — THE SAME REASONING, SEEN FOR ONE QUESTION AT A TIME.
//
// A lens changes what stands out — never what is there. It returns which components to bring forward (in order of
// how much they matter), a word or two to show on each, and whether the rest should recede; the canvas does the
// rest (emphasis, fading, badges), and taking the lens away returns everything exactly as it was. Nothing is copied
// and nothing is changed. Every lens is deterministic: evidence, what is unsupported, risks, dependencies, tensions,
// uncertainty, money, what is unresolved, decisions, and the weakest assumptions. Pure.

import { downstream, graphOf, originOf, traceOf, upstream } from './reasoning';
import { tensionsOf } from './tensions';
import { itemById, stands, type RepItem, type Representation } from './representation';

export const LENSES = ['evidence', 'unsupported', 'risk', 'dependencies', 'contradictions', 'uncertainty', 'financial', 'unresolved', 'decisions', 'weakest'] as const;
export type Lens = (typeof LENSES)[number];

export const LENS_WORD: Record<Lens, string> = {
  evidence: 'the evidence',
  unsupported: 'what is not supported by evidence',
  risk: 'the risks',
  dependencies: 'what depends on what',
  contradictions: 'the tensions',
  uncertainty: 'what is uncertain',
  financial: 'the financial side',
  unresolved: 'what still needs resolving',
  decisions: 'the decisions and what they rest on',
  weakest: 'the weakest assumptions',
};

export interface LensView {
  lens: Lens;
  /** "Showing the risks" */
  label: string;
  /** brought forward, most important first */
  focus: string[];
  /** a word or two on each component brought forward */
  badges: Record<string, string>;
  /** what to say when nothing matches */
  empty: string;
}

const EVIDENCE = (it: RepItem) => it.kind === 'observation' || it.kind === 'document' || originOf(it) === 'source';
/** reasoning that ought to rest on something */
const CLAIM = (it: RepItem) => (it.kind === 'statement' && it.role !== 'support') || it.kind === 'hypothesis' || it.kind === 'assumption' || it.kind === 'decision' || (it.kind === 'metric' && !it.expr);
const MONEY = /(£|\$|€|¥|\bprice|\bpricing|\bcost|\brevenue|\bprofit|\bmargin|\bbudget|\bsalar|\bwage|\bincome|\bspend|\bfee|\bsubscription|\bmrr\b|\barr\b|\bcac\b|\bltv\b|\bcash|\bfund|\binvest|\bloan|\bdebt|\brent\b|\bpayback|\bbreak.?even|\bvaluation|\bsales\b|\bchurn)/i;

/** How many components rest on each (directly or further on). */
function weightOf(rep: Representation): Map<string, number> {
  const g = graphOf(rep);
  const out = new Map<string, number>();
  for (const it of rep.items) {
    let n = 0;
    const seen = new Set<string>([it.id]);
    const queue = [it.id];
    while (queue.length) for (const e of g.out.get(queue.shift()!) ?? []) if (!seen.has(e.to)) (seen.add(e.to), queue.push(e.to), n++);
    out.set(it.id, n);
  }
  return out;
}

/** What supports a claim: evidence (directly), and anything else that supports it. */
export function supportOf(rep: Representation, id: string): { evidence: string[]; other: string[]; against: string[] } {
  const out = { evidence: [] as string[], other: [] as string[], against: [] as string[] };
  for (const r of rep.relations) {
    const other = r.to === id ? itemById(rep, r.from) : r.kind === 'explains' && r.from === id ? itemById(rep, r.to) : undefined;
    if (!other) continue;
    if (r.kind === 'contradicts' && r.to === id) out.against.push(other.id);
    else if ((r.kind === 'supports' && r.to === id) || (r.kind === 'explains' && r.from === id)) (EVIDENCE(other) ? out.evidence : out.other).push(other.id);
  }
  return out;
}

/** The weakest assumptions, weakest first, with why: no evidence, evidence against, questioned, and much resting on them. */
export function weakestAssumptions(rep: Representation, n = 3): { id: string; score: number; why: string[] }[] {
  const weight = weightOf(rep);
  const scored = rep.items
    .filter((i) => i.kind === 'assumption' && i.status !== 'wrong')
    .map((it) => {
      const s = supportOf(rep, it.id);
      const why: string[] = [];
      let score = 0;
      if (!s.evidence.length && originOf(it) !== 'source') (score += 2, why.push('no evidence'));
      if (s.against.length) (score += 3, why.push('evidence against'));
      if (it.kind === 'assumption' && it.status === 'questioned') (score += 2, why.push('questioned'));
      const w = weight.get(it.id) ?? 0;
      if (w) (score += Math.min(3, w * 0.5), why.push(`${w} thing${w === 1 ? '' : 's'} rest on it`));
      return { id: it.id, score, why };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, n);
}

export function lensOf(rep: Representation, lens: Lens, opts: { target?: readonly string[] } = {}): LensView {
  const view = (focus: string[], badges: Record<string, string>, empty: string): LensView => ({ lens, label: `Showing ${LENS_WORD[lens]}`, focus: [...new Set(focus)].filter((id) => itemById(rep, id)), badges, empty });
  const weight = weightOf(rep);
  const byWeight = (ids: string[]) => [...ids].sort((a, b) => (weight.get(b) ?? 0) - (weight.get(a) ?? 0) || a.localeCompare(b));
  switch (lens) {
    case 'evidence': {
      const focus: string[] = [];
      const badges: Record<string, string> = {};
      for (const it of rep.items) {
        if (EVIDENCE(it)) (focus.push(it.id), (badges[it.id] = originOf(it) === 'source' ? 'From a source' : 'Evidence'));
        else if (CLAIM(it)) {
          const s = supportOf(rep, it.id);
          if (s.evidence.length || s.against.length) (focus.push(it.id), (badges[it.id] = `${s.evidence.length} for${s.against.length ? `, ${s.against.length} against` : ''}`));
        }
      }
      return view(focus, badges, 'There is no evidence here yet.');
    }
    case 'unsupported': {
      const focus = byWeight(rep.items.filter((it) => CLAIM(it) && stands(it) && originOf(it) !== 'source' && !supportOf(rep, it.id).evidence.length).map((i) => i.id));
      return view(focus, Object.fromEntries(focus.map((id) => [id, 'No evidence'])), 'Everything here rests on evidence.');
    }
    case 'risk': {
      const badges: Record<string, string> = {};
      const focus: string[] = [];
      const add = (id: string, w: string) => (focus.push(id), (badges[id] ??= w));
      for (const it of rep.items) if (it.kind === 'caveat') add(it.id, it.weight === 'important' ? 'Important risk' : 'Risk');
      for (const t of tensionsOf(rep)) if (t.weight >= 2) (add(t.a, 'In tension'), add(t.b, 'In tension'));
      for (const w of weakestAssumptions(rep, 5)) add(w.id, w.why.includes('evidence against') ? 'Evidence against' : 'Weak assumption');
      for (const it of rep.items) if (it.kind === 'assumption' && it.status === 'questioned') add(it.id, 'Questioned');
      for (const it of rep.items) if (it.review) add(it.id, 'To reconsider');
      for (const it of rep.items)
        if (it.kind === 'decision' && stands(it)) {
          const up = upstream(rep, [it.id], { flows: ['semantic', 'evidential'] });
          if ([...up.keys()].some((u) => { const x = itemById(rep, u); return x && x.kind === 'assumption' && !supportOf(rep, x.id).evidence.length; })) add(it.id, 'Rests on untested assumptions');
        }
      return view(focus, badges, 'No risks are marked here.');
    }
    case 'dependencies': {
      const target = (opts.target ?? []).filter((id) => itemById(rep, id));
      if (!target.length) {
        const focus = byWeight(rep.items.filter((i) => (weight.get(i.id) ?? 0) > 0).map((i) => i.id)).slice(0, 12);
        return view(focus, Object.fromEntries(focus.map((id) => [id, `${weight.get(id)} rest on it`])), 'Nothing here depends on anything else yet.');
      }
      const badges: Record<string, string> = {};
      const focus: string[] = [...target];
      for (const id of target) {
        const t = traceOf(rep, id);
        for (const [u, r] of t.foundations) (focus.push(u), (badges[u] ??= r.depth === 1 ? 'It rests on this' : 'Further back'));
        for (const [d, r] of t.consequences) (focus.push(d), (badges[d] ??= r.depth === 1 ? 'Depends on it' : 'Further on'));
        badges[id] = 'This';
      }
      return view(focus, badges, 'Nothing depends on it, and it rests on nothing.');
    }
    case 'contradictions': {
      const badges: Record<string, string> = {};
      const focus: string[] = [];
      for (const t of tensionsOf(rep)) {
        focus.push(t.a, t.b);
        const w = t.kept ? 'Kept open' : t.found === 'rule' ? 'In tension' : t.found === 'assistant' ? 'Suggested tension' : 'In tension';
        badges[t.a] ??= w;
        badges[t.b] ??= w;
      }
      return view(focus, badges, 'Nothing here contradicts anything else.');
    }
    case 'uncertainty': {
      const badges: Record<string, string> = {};
      const focus: string[] = [];
      for (const it of rep.items) {
        if (it.kind === 'hypothesis' && (it.status === 'open' || it.status === 'stronger')) (focus.push(it.id), (badges[it.id] = 'Not established'));
        else if (it.kind === 'assumption' && it.status !== 'wrong') (focus.push(it.id), (badges[it.id] = 'Assumed'));
        else if (it.kind === 'unknown' && !it.answer) (focus.push(it.id), (badges[it.id] = 'Not known'));
        else if (it.kind === 'statement' && it.basis === 'interpretation') (focus.push(it.id), (badges[it.id] = 'An interpretation'));
      }
      for (const r of rep.relations) if (r.status === 'unverified' && r.kind !== 'relates') for (const e of [r.from, r.to]) if (!badges[e]) (focus.push(e), (badges[e] = 'Link not established'));
      return view(byWeight(focus), badges, 'Nothing here is marked uncertain.');
    }
    case 'financial': {
      const seeds = rep.items.filter((it) => it.kind === 'variable' || it.kind === 'equation' || it.kind === 'metric' || it.kind === 'matrix' || it.kind === 'plot' || MONEY.test(it.text)).map((i) => i.id);
      const down = downstream(rep, seeds);
      const focus = [...seeds, ...down.keys()];
      const badges: Record<string, string> = {};
      for (const id of seeds) badges[id] = 'Money';
      for (const id of down.keys()) badges[id] ??= 'Affected by the numbers';
      return view(focus, badges, 'Nothing financial is here.');
    }
    case 'unresolved': {
      const badges: Record<string, string> = {};
      const focus: string[] = [];
      const answered = new Set(rep.relations.filter((r) => r.kind === 'answers').map((r) => r.to));
      for (const it of rep.items) {
        if (it.kind === 'unknown' && !it.answer) (focus.push(it.id), (badges[it.id] = 'Not answered'));
        else if (it.kind === 'question' && !answered.has(it.id) && !rep.items.some((x) => x.kind === 'statement' && x.role === 'answer')) (focus.push(it.id), (badges[it.id] = 'No answer yet'));
        else if (it.kind === 'decision' && it.status === 'proposed') (focus.push(it.id), (badges[it.id] = 'Not decided'));
        else if (it.review) (focus.push(it.id), (badges[it.id] = 'To reconsider'));
      }
      for (const t of tensionsOf(rep)) if (!t.kept && t.weight >= 2) for (const e of [t.a, t.b]) if (!badges[e]) (focus.push(e), (badges[e] = 'Unresolved tension'));
      // most important first: what most rests on
      return view(byWeight(focus), badges, 'Nothing is left unresolved.');
    }
    case 'decisions': {
      const ds = rep.items.filter((i) => i.kind === 'decision').map((i) => i.id);
      const up = upstream(rep, ds, { flows: ['semantic', 'evidential', 'computational'] });
      const badges: Record<string, string> = {};
      for (const id of ds) {
        const d = itemById(rep, id);
        badges[id] = d && d.kind === 'decision' ? (d.status === 'made' ? 'Decided' : d.status === 'reversed' ? 'Reversed' : 'Proposed') : 'Decision';
      }
      for (const id of up.keys()) badges[id] ??= 'A decision rests on it';
      return view([...ds, ...up.keys()], badges, 'There are no decisions here yet.');
    }
    case 'weakest': {
      const w = weakestAssumptions(rep);
      return view(w.map((x) => x.id), Object.fromEntries(w.map((x, k) => [x.id, `${k === 0 ? 'Weakest' : `${k + 1}. weak`}: ${x.why.join(', ')}`])), 'There are no assumptions here to weigh.');
    }
  }
}
