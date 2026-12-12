// lib/memory/rank.ts
//
// Which eligible memories are worth a model's attention for this request, and why.
//
// Ranking only ever sees memories that passed lib/memory/policy.ts — it decides relevance, never access.
//
// A score is built from named factors, and the reasons shown to the person ("decided for this project", "matches
// 'typography' in what you asked", "seen across 3 of your projects") are produced from those same factors and nothing
// else — so an explanation can never claim a reason the ranking did not use.
//
//   relevance   lexical overlap with the request (IDF-weighted over the candidates), or semantic similarity when
//               embeddings are available — whichever is higher
//   intent      the product's current intent wants this category or facet
//   category    how much this product cares about the category at all
//   scope       decided for this project or brand > linked project > organisation > the person in general
//   stage       explicit > established > developing
//   confidence, importance, recency
//
// Requirements (project and brand decisions, protected organisation rules) are not competing for attention: they
// are always selected first, within the budget, because the work must meet them whether or not the request mentions
// them.
//
// Pure: the caller passes the clock and, optionally, similarity scores.

import { categoryWeight, type ProductAdapter } from './adapters';
import { communicationFacetOf } from './classify';
import { precedenceOf, PRECEDENCE_RANK, type Precedence } from './policy';
import { productName, type MemoryContext, type MemoryRecord } from './types';

export interface Factors {
  lexical: number;
  semantic: number;
  intent: number;
  category: number;
  scope: number;
  stage: number;
  confidence: number;
  importance: number;
  recency: number;
  /** 1: how the person wants this product to work with them (a standing facet of the adapter), whatever they ask */
  standing: number;
  /** matched words from the request, for the "why" */
  matched: string[];
}

export interface Ranked {
  rec: MemoryRecord;
  score: number;
  precedence: Precedence;
  /** a requirement: decided for this work, or a protected rule — selected before anything else */
  required: boolean;
  factors: Factors;
  why: string[];
}

const STOP = new Set(
  'a an and are as at be but by can do does for from had has have how i if in into is it its just like me more most my no not of on or our please should so some than that the their them then there these they this those to too up us very was we were what when where which who why will with would you your yours make made want need get new use using about also any all one two'.split(
    ' '
  )
);

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9#][a-z0-9#'-]*/g) ?? [])
    .map((t) => t.replace(/'s$/, '').replace(/s$/, (x, i, w) => (w.length > 4 ? '' : x)))
    .filter((t) => t.length > 1 && !STOP.has(t));
}

function recordText(r: MemoryRecord): string {
  const a = r.attributes;
  return [r.label, r.content, a.facet, a.value, a.specific, a.reason].filter(Boolean).join(' ');
}

const STAGE_WEIGHT: Record<string, number> = { explicit: 1, established: 0.85, developing: 0.6, hypothesis: 0.3, observation: 0.15 };
const HALF_LIFE_MS = 120 * 86_400_000;

function scopeFit(r: MemoryRecord, ctx: MemoryContext): number {
  switch (r.scope.kind) {
    case 'project':
      return r.scope.ref === ctx.projectRef ? 1 : 0.8; // else: a linked project
    case 'brand':
      return 0.95;
    case 'session':
      return 0.9;
    case 'org':
      return 0.7;
    default:
      return 0.5;
  }
}

export interface RankInput {
  records: readonly MemoryRecord[];
  ctx: MemoryContext;
  adapter: ProductAdapter;
  /** the request in the person's words (and the product's own description of the task, if it has one) */
  query: string;
  now: number;
  /** memory id → cosine similarity in [0, 1], when embeddings are on */
  semantic?: ReadonlyMap<string, number>;
}

export function rank(input: RankInput): Ranked[] {
  const { records, ctx, adapter, now } = input;
  const q = [...new Set(tokens(input.query))];
  // document frequency over the candidates, so a word every memory shares ("design") counts for little
  const docTokens = records.map((r) => new Set(tokens(recordText(r))));
  const df = new Map<string, number>();
  for (const set of docTokens) for (const t of set) df.set(t, (df.get(t) ?? 0) + 1);
  const N = Math.max(1, records.length);
  const idf = (t: string) => Math.log(1 + N / (1 + (df.get(t) ?? 0)));
  const qWeight = q.reduce((s, t) => s + idf(t), 0) || 1;
  const intent = ctx.intent ? adapter.intents[ctx.intent] : undefined;

  return records.map((rec, i) => {
    const set = docTokens[i];
    const matched = q.filter((t) => set.has(t));
    const lexical = Math.min(1, (matched.reduce((s, t) => s + idf(t), 0) / qWeight) * 1.6);
    const semantic = input.semantic?.get(rec.id) ?? 0;
    // a creative or Stratus facet is stored; how someone wants things explained is read from the words (pure, so
    // memories written before facets existed — and the Mind Graph's own — are read the same way)
    const facet =
      typeof rec.attributes.facet === 'string' && rec.attributes.facet ? rec.attributes.facet : (communicationFacetOf(`${rec.label} ${rec.content}`) ?? '');
    const intentFit = intent ? ((intent.categories ?? []).includes(rec.category) ? 0.6 : 0) + (facet && (intent.facets ?? []).includes(facet) ? 0.4 : 0) : 0;
    const age = Math.max(0, now - Math.max(rec.updatedAt, rec.lastAccessed));
    const factors: Factors = {
      lexical,
      semantic,
      intent: Math.min(1, intentFit),
      category: categoryWeight(adapter, rec.category),
      scope: scopeFit(rec, ctx),
      stage: STAGE_WEIGHT[rec.stage] ?? 0.3,
      confidence: rec.confidence,
      importance: rec.importance,
      recency: Math.pow(0.5, age / HALF_LIFE_MS),
      standing: facet && (adapter.standingFacets ?? []).includes(facet) ? 1 : 0,
      matched,
    };
    const relevance = Math.max(lexical, semantic);
    const score =
      0.34 * relevance +
      0.14 * factors.intent +
      0.14 * factors.category +
      0.12 * factors.scope +
      0.1 * factors.stage +
      0.06 * factors.confidence +
      0.05 * factors.importance +
      0.05 * factors.recency;
    const precedence = precedenceOf(rec, ctx);
    const required = precedence === 'governance' || precedence === 'project';
    return { rec, score, precedence, required, factors, why: whyOf(rec, factors, precedence, ctx) };
  });
}

/** The reasons a memory was chosen, from its factors and nothing else. */
function whyOf(rec: MemoryRecord, f: Factors, p: Precedence, ctx: MemoryContext): string[] {
  const why: string[] = [];
  if (p === 'governance') why.push('a protected rule of your organisation');
  else if (rec.scope.kind === 'project' && rec.scope.ref === ctx.projectRef) why.push('decided for this project');
  else if (rec.scope.kind === 'project') why.push('from a project linked to this one');
  else if (rec.scope.kind === 'brand') why.push('a standard for this brand');
  else if (rec.scope.kind === 'org') why.push('your organisation’s knowledge');
  else if (rec.scope.kind === 'session') why.push('said earlier in this session');
  if (f.matched.length) why.push(`matches “${f.matched.slice(0, 3).join('”, “')}” in what you asked`);
  else if (f.semantic >= 0.5) why.push('close in meaning to what you asked');
  if (f.intent >= 0.4 && ctx.intent) why.push(`relevant to ${intentSaid(ctx.intent)}`);
  else if (f.standing && !f.matched.length) why.push('how you like Socria to work with you, whatever you ask');
  if (rec.stage === 'explicit') why.push(rec.explicitness === 'explicit' ? 'you asked Socria to remember it' : 'you confirmed it');
  else if (rec.stage === 'established' && rec.scope.kind === 'personal') {
    const n = new Set(rec.evidence.filter((e) => e.polarity > 0 && !e.client && e.context).map((e) => e.context)).size;
    why.push(n >= 2 ? `seen across ${n} separate pieces of your work` : 'held for a while and never contradicted');
  } else if (rec.stage === 'developing') why.push('a developing reading — offered, not assumed');
  if (rec.sourceProduct !== ctx.product && rec.sourceProduct !== 'account' && rec.sourceProduct !== 'import') {
    why.push(`learned in ${productName(rec.sourceProduct)}`);
  }
  return why;
}

function intentSaid(intent: string): string {
  switch (intent) {
    case 'discover':
      return 'the questions about this work';
    case 'explore':
      return 'the directions being made';
    case 'write':
      return 'the design being written';
    case 'export':
      return 'exporting';
    case 'explain':
      return 'how things are explained to you';
    case 'study':
      return 'what you are studying';
    default:
      return 'what you are doing';
  }
}

export interface SelectOptions {
  items: number;
  chars: number;
  /** below this a non-required memory is left out however much room there is */
  threshold?: number;
}

export const DEFAULT_THRESHOLD = 0.32;

/** Cosine similarity below this is the background similarity of any two sentences, not relevance. */
export const SEMANTIC_FLOOR = 0.3;

/**
 * Whether anything makes a memory worth attention for this request: the request itself (a word in common, or close
 * in meaning), the product's current intent, or a standing facet — how the person wants the product to work with
 * them, whatever they ask. Strength alone is not relevance, and neither is a category: an explicit, recent memory
 * about units of measurement has no place in a poster's directions, and a pastime has no place in every answer.
 */
export function worthAttention(f: Pick<Factors, 'lexical' | 'semantic' | 'intent' | 'standing'>): boolean {
  return f.lexical > 0 || f.semantic >= SEMANTIC_FLOOR || f.intent > 0 || f.standing > 0;
}

/**
 * Pick what fits: requirements first (by precedence), then the rest by score above the threshold and worth attention
 * here, each memory costed by its rendered length; near-duplicates (the same facet and value, or the same label) are
 * taken once.
 */
export function select(ranked: readonly Ranked[], opts: SelectOptions): Ranked[] {
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  const ordered = [...ranked].sort((a, b) => {
    if (a.required !== b.required) return a.required ? -1 : 1;
    if (a.required && b.required && a.precedence !== b.precedence) return PRECEDENCE_RANK[a.precedence] - PRECEDENCE_RANK[b.precedence];
    return b.score - a.score;
  });
  const out: Ranked[] = [];
  const keys = new Set<string>();
  let chars = 0;
  for (const r of ordered) {
    if (out.length >= opts.items) break;
    if (!r.required && (r.score < threshold || !worthAttention(r.factors))) continue;
    const a = r.rec.attributes;
    const key = a.facet && a.value ? `${r.rec.scope.kind}:${a.facet}:${String(a.value).toLowerCase()}:${a.polarity ?? 'prefer'}` : `label:${r.rec.label.toLowerCase()}`;
    if (keys.has(key)) continue;
    const cost = r.rec.label.length + Math.min(r.rec.content.length, 240) + 12;
    if (chars + cost > opts.chars && out.length > 0) {
      if (r.required) continue; // a requirement that does not fit is not silently truncated; the next may fit
      continue;
    }
    keys.add(key);
    chars += cost;
    out.push(r);
  }
  return out;
}
