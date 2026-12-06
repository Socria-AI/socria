// lib/new-logos/ideas/discovery.ts — WHAT AN EXPLORATION MAY DRAW ON, BEYOND THE MODEL'S OWN KNOWLEDGE.
//
// An exploration looks first at what the person already has: components of their other workspaces that bear on it
// (lib/new-logos/representation-service.ts searchWorkspaces), and what they kept (Saved: knowledge, questions,
// decisions, artifacts). Where external research is warranted and a search provider is configured, it also looks at
// the web (lib/logos-explore.ts runSearch: real results or none, never invented). Each is handed to the model as data
// with an identity — a component's workspace key and id, a page's address — so that an idea drawn from one can say
// so, and the validator can check it did (an idea may claim only what it was given; anything else is a suggestion).
//
// Pure: the route fetches; this shapes what was fetched.

import { clip } from '../clip';
import { termsOf } from '../allocator/signals';
import { labelOfItem } from '../outline';
import { KIND_WORD, type Representation } from '../representation';

export interface WorkHit {
  key: string;
  id: string;
  kind: string;
  text: string;
}
export interface KeptNode {
  id: string;
  type: string;
  title: string;
  archived?: boolean;
}
export interface ResearchResult {
  title: string;
  url: string;
  snippet: string;
  site: string;
}
export interface Discovery {
  /** lines for the model: the person's other work */
  work: string[];
  /** lines for the model: research results */
  research: string[];
  /** what an idea may claim to be drawn from: key:id of components, n:<id>:<id> of kept nodes */
  drawn: Set<string>;
  /** the research pages an idea may cite */
  urls: Set<string>;
}

export const DISCOVERY_LIMITS = { words: 10, work: 8, kept: 4, research: 6 } as const;

const STOP = new Set(
  'a an and are as at be but by can could do does for from get give go has have help how i i\'m if in into is it its just let like make me more my new now of on or our please really should show so some something tell that the their them then there these they thing things think this those to try up us want we what when where which who why will with would yet you your explore exploring ideas idea find look looking need know about around involving related further deeper another different completely'.split(' ')
);

/** The words a search for this exploration uses: the components it is about, then what was said; no filler. */
export function discoveryWords(said: string, rep: Representation, target: readonly string[]): string[] {
  const about = target.map((r) => rep.items.find((i) => i.id === r.replace(/^r:/, ''))?.text ?? '').join(' ');
  const out: string[] = [];
  for (const w of `${about} ${said}`.split(/[^\p{L}\p{N}-]+/u)) {
    const x = w.trim();
    if (x.length < 3 || STOP.has(x.toLowerCase()) || out.some((o) => o.toLowerCase() === x.toLowerCase())) continue;
    out.push(x);
    if (out.length >= DISCOVERY_LIMITS.words) break;
  }
  return out;
}

/**
 * Components of the person's other workspaces that bear on an exploration, most related first: ranked by the terms
 * they share with it (stemmed, filler left out), at least one shared term (two when the exploration names more than
 * three), the workspace it happens in left out. Relevant retrieval only — never the whole of their work.
 */
export function rankWork(workspaces: readonly { key: string; rep: Representation }[], words: readonly string[], hereKey: string, limit: number = DISCOVERY_LIMITS.work * 2): WorkHit[] {
  const want = new Set(termsOf(words.join(' ')));
  if (!want.size) return [];
  const need = words.length > 3 ? 2 : 1;
  const scored: { hit: WorkHit; score: number; order: number }[] = [];
  let order = 0;
  for (const w of workspaces) {
    if (w.key === hereKey || !/^(c|o):/.test(w.key)) continue;
    for (const it of w.rep.items) {
      if (it.alloc?.attention === 'concealed') continue;
      const label = labelOfItem(it);
      const detail = 'detail' in it && typeof it.detail === 'string' ? it.detail : '';
      const score = termsOf(`${label} ${detail}`).filter((t) => want.has(t)).length;
      if (score >= need) scored.push({ hit: { key: w.key, id: it.id, kind: KIND_WORD[it.kind].toLowerCase(), text: label }, score, order: order++ });
    }
  }
  return scored
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((x) => x.hit);
}

/** The person's other work, as lines with identities, and the identities an idea may claim. */
export function workFrom(hits: readonly WorkHit[], kept: readonly KeptNode[], hereKey: string, words: readonly string[]): { lines: string[]; drawn: Set<string> } {
  const lines: string[] = [];
  const drawn = new Set<string>();
  const seen = new Set<string>();
  for (const h of hits) {
    if (h.key === hereKey || !/^(c|o):/.test(h.key) || seen.has(`${h.key}:${h.id}`)) continue;
    seen.add(`${h.key}:${h.id}`);
    drawn.add(`${h.key}:${h.id}`);
    lines.push(`[key ${h.key} · id ${h.id}] ${h.kind} · "${clip(h.text, 160)}"`);
    if (lines.length >= DISCOVERY_LIMITS.work) break;
  }
  const want = new Set(termsOf(words.join(' ')));
  let k = 0;
  for (const n of kept) {
    if (n.archived || !['knowledge', 'question', 'decision', 'artifact'].includes(n.type)) continue;
    if (!termsOf(n.title).some((t) => want.has(t))) continue;
    drawn.add(`n:${n.id}:${n.id}`);
    lines.push(`[key n:${n.id} · id ${n.id}] kept ${n.type} · "${clip(n.title, 160)}"`);
    if (++k >= DISCOVERY_LIMITS.kept) break;
  }
  return { lines, drawn };
}

/** Research results as numbered lines, and the pages an idea may cite. */
export function researchFrom(results: readonly ResearchResult[]): { lines: string[]; urls: Set<string> } {
  const lines: string[] = [];
  const urls = new Set<string>();
  for (const r of results) {
    if (!/^https:\/\//i.test(r.url) || urls.has(r.url)) continue;
    urls.add(r.url);
    lines.push(`[${lines.length + 1}] ${clip(r.title, 120)} — ${clip(r.site, 60)}: ${clip(r.snippet, 220)} (${r.url})`);
    if (lines.length >= DISCOVERY_LIMITS.research) break;
  }
  return { lines, urls };
}

/** Everything discovery found, together. */
export function discoveryOf(work: { lines: string[]; drawn: Set<string> }, research: { lines: string[]; urls: Set<string> }): Discovery {
  return { work: work.lines, research: research.lines, drawn: work.drawn, urls: research.urls };
}
