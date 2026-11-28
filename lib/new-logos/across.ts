// lib/new-logos/across.ts — WHAT A WORKSPACE'S REASONING HAS TO DO WITH THE PERSON'S OTHER WORKSPACES.
//
// Deterministic, and only what is relevant: the same assumption held elsewhere (or marked wrong there), the same
// quantity with a different figure, a component kept in step with one elsewhere that has since changed there (or
// gone), and components elsewhere kept in step with one here. Never everything that merely shares a word: a match
// needs most of the words that carry meaning, and only the strongest few per workspace are said.
//
// Permissions are the caller's: this is given only the person's own workspaces (the route reads them for the signed-in
// person alone). Nothing here changes anything: keeping a component in step, or taking a change made elsewhere, is the
// person's operation (link, update) through the same validated path as any other.

import { clip, itemById, stands, type RepItem, type RepKind, type Representation } from './representation';
import { quantitiesOf } from './tensions';

export type AcrossKind = 'wrong-there' | 'changed-there' | 'gone-there' | 'different-value' | 'same-assumption' | 'kept-there' | 'linked';

export const ACROSS_WORD: Record<AcrossKind, string> = {
  'wrong-there': 'Does not stand there',
  'changed-there': 'Changed there since',
  'gone-there': 'No longer there',
  'different-value': 'A different figure there',
  'same-assumption': 'Also assumed there',
  'kept-there': 'Kept in step there',
  linked: 'Kept in step with it',
};

export interface Across {
  kind: AcrossKind;
  /** the component here */
  here: string;
  /** the workspace, and the component there (absent when it has gone) */
  key: string;
  there?: { id: string; kind: RepKind; text: string; standing?: string; value?: number };
  /** in words, for the person */
  why: string;
  /** 3: something that bears on whether this holds; 2: worth knowing; 1: for reference */
  weight: number;
}

export interface Elsewhere {
  key: string;
  rep: Representation;
}

export const ACROSS_LIMITS = { workspaces: 40, perWorkspace: 4, total: 16 };

const STOP = new Set('a an the and or but of to in on at for with by from as is are was were be been being it its this that these those we our you your they their i my me will would can could should may might must do does did not no than then so if into over under about very more most less much many some any all each per'.split(' '));
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9£$€% ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(?:ies)$/, 'y').replace(/s$/, ''));

/** How much two statements say the same: the share of meaningful words they have in common (0–1). */
export function likeness(a: string, b: string): number {
  const x = new Set(words(a)), y = new Set(words(b));
  if (x.size < 2 || y.size < 2) return 0;
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return common / Math.max(x.size, y.size);
}

const CLAIMS = new Set<RepKind>(['assumption', 'statement', 'hypothesis', 'decision', 'goal']);
const standingOf = (it: RepItem): string | undefined => ('status' in it && typeof it.status === 'string' ? it.status : undefined);
const STAND_WORD: Record<string, string> = { wrong: 'marked wrong', ruled_out: 'ruled out', reversed: 'reversed', questioned: 'questioned', held: 'held', made: 'made', proposed: 'proposed', open: 'open', stronger: 'more likely', weaker: 'less likely' };
const fmt = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-GB') : String(Math.round(n * 1000) / 1000));

/**
 * What this workspace's components have to do with the person's other workspaces: the strongest first, at most a few
 * per workspace. `ids`: only these components here (a selection); otherwise all of them.
 */
export function acrossOf(here: Representation, hereKey: string, others: readonly Elsewhere[], opts: { ids?: readonly string[]; limit?: number } = {}): Across[] {
  const want = opts.ids?.length ? new Set(opts.ids) : null;
  const mine = here.items.filter((it) => !want || want.has(it.id));
  const myQuantities = quantitiesOf(here).filter((q) => !want || want.has(q.id));
  const out: Across[] = [];
  for (const o of others.slice(0, ACROSS_LIMITS.workspaces)) {
    if (o.key === hereKey) continue;
    const found: Across[] = [];
    const seen = new Set<string>();
    const add = (a: Across) => {
      const k = `${a.here}|${a.there?.id ?? ''}`;
      if (seen.has(k)) return;
      seen.add(k);
      found.push(a);
    };
    for (const it of mine) {
      // kept in step with a component there
      if (it.linked && it.linked.key === o.key) {
        const t = itemById(o.rep, it.linked.id);
        if (!t) add({ kind: 'gone-there', here: it.id, key: o.key, why: 'The component this was kept in step with is no longer there', weight: 2 });
        // changed there since it was kept in step (the words then are kept with the link)
        else if (t.text !== it.linked.text && t.text !== it.text) add({ kind: 'changed-there', here: it.id, key: o.key, there: { id: t.id, kind: t.kind, text: t.text, standing: standingOf(t) }, why: `Changed there since: “${clip(t.text, 80)}”`, weight: 3 });
        else if (standingOf(t) !== standingOf(it) && !stands(t)) add({ kind: 'wrong-there', here: it.id, key: o.key, there: { id: t.id, kind: t.kind, text: t.text, standing: standingOf(t) }, why: `${STAND_WORD[standingOf(t) ?? ''] ?? 'Changed'} there`, weight: 3 });
        else add({ kind: 'linked', here: it.id, key: o.key, there: { id: t.id, kind: t.kind, text: t.text, standing: standingOf(t) }, why: 'Kept in step with it', weight: 1 });
      }
    }
    for (const t of o.rep.items) {
      // components there kept in step with one here
      if (t.linked && t.linked.key === hereKey && (!want || want.has(t.linked.id)) && itemById(here, t.linked.id)) add({ kind: 'kept-there', here: t.linked.id, key: o.key, there: { id: t.id, kind: t.kind, text: t.text, standing: standingOf(t) }, why: 'Kept in step with this there', weight: 1 });
    }
    // the same claim, by most of its words; standing that cannot both hold said first
    for (const it of mine) {
      if (!CLAIMS.has(it.kind) || it.linked?.key === o.key) continue;
      let best: { t: RepItem; s: number } | null = null;
      for (const t of o.rep.items) {
        if (!CLAIMS.has(t.kind)) continue;
        const s = likeness(it.text, t.text);
        if (s >= 0.6 && (!best || s > best.s)) best = { t, s };
      }
      if (!best) continue;
      const t = best.t;
      const there = { id: t.id, kind: t.kind, text: t.text, standing: standingOf(t) };
      if (stands(it) && !stands(t)) add({ kind: 'wrong-there', here: it.id, key: o.key, there, why: `The same ${t.kind === 'hypothesis' ? 'possibility' : t.kind} is ${STAND_WORD[standingOf(t) ?? ''] ?? 'not standing'} there`, weight: 3 });
      else if (!stands(it) && stands(t)) add({ kind: 'same-assumption', here: it.id, key: o.key, there, why: `Still ${STAND_WORD[standingOf(t) ?? ''] ?? 'standing'} there, though not here`, weight: 2 });
      else add({ kind: 'same-assumption', here: it.id, key: o.key, there, why: best.s === 1 ? `Also ${it.kind === 'decision' ? 'decided' : 'assumed'} there` : `Much the same there: “${clip(t.text, 80)}”`, weight: 2 });
    }
    // the same quantity with a different figure
    if (myQuantities.length) {
      const theirs = quantitiesOf(o.rep);
      for (const q of myQuantities) {
        const t = theirs.find((x) => x.key === q.key && Math.abs(x.value - q.value) > 1e-9 * Math.max(1, Math.abs(q.value)));
        if (!t) continue;
        const ti = itemById(o.rep, t.id);
        if (!ti) continue;
        add({ kind: 'different-value', here: q.id, key: o.key, there: { id: ti.id, kind: ti.kind, text: ti.text, value: t.value }, why: `${clip(q.label, 40)} is ${fmt(t.value)} there, ${fmt(q.value)} here`, weight: 3 });
      }
    }
    out.push(...found.sort((a, b) => b.weight - a.weight).slice(0, ACROSS_LIMITS.perWorkspace));
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, opts.limit ?? ACROSS_LIMITS.total);
}
