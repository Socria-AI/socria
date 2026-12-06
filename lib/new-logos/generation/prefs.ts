// lib/new-logos/generation/prefs.ts — WHAT A CREATIVE EXPLORATION HAS LEARNED OF WHAT THE PERSON WANTS, and how sure
// it can be.
//
// Two kinds, never mixed:
//  - what the person SAID (preferences and constraints in words, where they put a steering pole, what they asked to
//    have avoided): kept with the workspace (lib/new-logos/allocator/state.ts), followed as said, and always first;
//  - what is INFERRED from what they did: the characteristics of what they shortlisted (a leaning towards), and of what
//    they set aside more than once and never shortlisted (a leaning away; one rejection says nothing about every trait
//    of what was rejected). Inferred leanings are read from the canvas when needed, never stored, weaker than anything
//    said, dropped where they conflict with it, and reset by the person whenever they like.
//
// The exploration also keeps itself open: once a leaning forms, a candidate or two are kept outside it, so the
// collection never closes in on one kind of thing.
//
// Everything here belongs to this workspace's exploration only. Pure: no I/O.

import { termsOf } from '../allocator/signals';
import type { CreativePrefs, SteerDim } from '../allocator/state';
import type { ItemOf, Representation } from '../representation';

export interface PrefsView {
  dims: SteerDim[];
  said: string[];
  avoid: string[];
  /** traits of what was shortlisted, most frequent first */
  likes: string[];
  /** traits set aside at least twice and never on anything shortlisted */
  dislikes: string[];
  /** whether inference is on (the person can turn it off) */
  inferred: boolean;
  /** what was set aside, in its own words: never proposed again */
  setAside: string[];
}

export const PREF_LIMITS = { likes: 4, dislikes: 3 } as const;

const candidatesOf = (rep: Representation) => rep.items.filter((i): i is ItemOf<'candidate'> => i.kind === 'candidate');

/** Where a pole sits, in words, when it leans at all ("leaning sophisticated, not playful"). */
export function steerWords(dims: readonly SteerDim[]): string[] {
  const out: string[] = [];
  for (const d of dims) {
    const lean = d.at - 0.5;
    if (Math.abs(lean) < 0.15) continue;
    const [to, from] = lean > 0 ? [d.high, d.low] : [d.low, d.high];
    out.push(`${Math.abs(lean) >= 0.35 ? 'clearly' : 'leaning'} ${to.toLowerCase()} rather than ${from.toLowerCase()}`);
  }
  return out;
}

/** Whether something said already speaks to a trait (said wins over inferred). */
const speaksTo = (said: readonly string[], trait: string) => {
  const t = new Set(termsOf(trait));
  return said.some((s) => termsOf(s).some((w) => t.has(w)));
};

/** The exploration's preferences as they stand: what was said, and what is inferred from what was done since a reset. */
export function prefsOf(rep: Representation): PrefsView {
  const c: CreativePrefs = rep.allocation?.creative ?? { dims: [], said: [], avoid: [] };
  const since = c.since ?? 0;
  const counted = candidatesOf(rep).filter((it) => (it.edited ?? it.at) >= since);
  const tally = (status: 'shortlisted' | 'rejected') => {
    const m = new Map<string, number>();
    for (const it of counted) if (it.status === status) for (const t of it.traits ?? []) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  };
  const liked = tally('shortlisted');
  const rejected = tally('rejected');
  const stated = [...c.said, ...c.avoid];
  const inferred = !c.noInference;
  const likes = inferred
    ? [...liked.entries()]
        .filter(([t]) => !speaksTo(stated, t))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([t]) => t)
        .slice(0, PREF_LIMITS.likes)
    : [];
  const dislikes = inferred
    ? [...rejected.entries()]
        .filter(([t, n]) => n >= 2 && !liked.has(t) && !speaksTo(stated, t))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([t]) => t)
        .slice(0, PREF_LIMITS.dislikes)
    : [];
  return {
    dims: c.dims,
    said: c.said,
    avoid: c.avoid,
    likes,
    dislikes,
    inferred,
    setAside: candidatesOf(rep)
      .filter((it) => it.status === 'rejected')
      .map((it) => it.text),
  };
}

/** Whether a candidate matches a characteristic named in words ("corporate", "sounds like an AI company"): by its
 *  traits, or its own words. */
export function matchesTrait(it: { text: string; traits?: readonly string[] }, what: string): boolean {
  // short words count here ("AI"); filler does not
  const toks = (s: string) =>
    s
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 2 && !FILLER.has(w))
      .map((w) => (w.length > 3 ? w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1') : w));
  const want = toks(what);
  if (!want.length) return false;
  const have = new Set(toks(`${it.text} ${(it.traits ?? []).join(' ')}`));
  return want.every((w) => have.has(w));
}
const FILLER = new Set(['sound', 'sounds', 'like', 'feel', 'feels', 'look', 'looks', 'name', 'names', 'one', 'ones', 'too', 'an', 'a', 'the', 'of', 'is', 'are', 'it', 'very', 'bit', 'kind', 'sort', 'at', 'all', 'remotely']);
