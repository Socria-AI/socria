// lib/memory/classify.ts
//
// What a memory is, where it applies, and how strongly it is held — for rows that say so, and for rows written
// before anything did.
//
// THE COMPATIBILITY LAYER. Every Mind Graph row written before Socria Memory existed has no category, scope or stage.
// metaOf answers for them with exactly the rules supabase/memory.sql's backfill writes into the columns, so a row
// reads the same whether the backfill has run or not — and a Logos memory from last year is, without anybody touching
// it, a personal memory any product may use, at the stage its own provenance supports.
//
// For NEW memories the service classifies from what it knows at the time (the product, the signal, the person's
// words): categoryOfText below for words, the product adapter for signals. Deterministic in both cases: a category
// decides which switch turns a memory off, and a switch must not depend on a model's mood.

import type { MindNode, Provenance } from '../mind/types';
import { creativeFacetOf } from './creative';
import {
  ANY_PRODUCT, APPROVALS, EXPLICITNESS, PERSONAL, SCOPES, SENSITIVITIES, STAGES, cleanAttributes, persistenceOf,
  type Category, type CommunicationFacet, type Explicitness, type MemoryAttributes, type MemoryMeta, type MemoryRecord, type Scope, type Sensitivity,
  type SourceProduct, type Stage,
} from './types';
import { cleanEvidenceList } from './evidence';

// ── legacy rows: the same rules as the SQL backfill ────────────────

/** The category a Mind Graph type implies. Mirrors the CASE in supabase/memory.sql. */
export function categoryOfType(type: string): Category {
  switch (type) {
    case 'Person':
    case 'Place':
    case 'Event':
    case 'Experience':
    case 'Goal':
    case 'Plan':
    case 'Decision':
    case 'Preference':
      return 'personal';
    case 'Organization':
      return 'professional';
    case 'Project':
      return 'project';
    case 'Belief':
    case 'Assumption':
    case 'Concept':
    case 'Question':
    case 'Uncertainty':
    case 'Insight':
    case 'Evidence':
    case 'Source':
    case 'Conversation':
      return 'cognitive';
    default:
      // An unfamiliar type is, like the gate's own rule (lib/mind/types.ts OCCURRENCE_TYPES), a claim about the person.
      return 'personal';
  }
}

const said = (p: Provenance) => p.kind === 'stated' || p.kind === 'established';

/** The stage a node's own provenance supports. Mirrors the CASE in supabase/memory.sql. */
export function stageOfNode(n: Pick<MindNode, 'status' | 'provenance'>): Stage {
  const p = n.provenance ?? [];
  if (p.some((x) => x.surface === 'user' || x.review === 'confirmed')) return 'explicit';
  if (n.status === 'uncertain') return 'hypothesis';
  if (n.status === 'tentative' || n.status === 'contradicted') return 'developing';
  if (p.some(said)) return 'established';
  return 'developing';
}

/** Which product a surface belongs to. Core 4's chat and Logos are one product's two rooms. */
export function productOfSurface(surface: string | undefined): SourceProduct {
  switch (surface) {
    case 'user':
      return 'account';
    case 'import':
      return 'import';
    default:
      return 'logos';
  }
}

export function explicitnessOfNode(n: Pick<MindNode, 'provenance'>): Explicitness {
  const p = n.provenance ?? [];
  if (p.some((x) => x.surface === 'user')) return 'explicit';
  if (p.some((x) => x.review === 'confirmed')) return 'confirmed';
  if (p.some(said)) return 'stated';
  if (p.some((x) => x.surface === 'file' || x.surface === 'import')) return 'imported';
  if (p.some((x) => x.kind === 'researched' || x.kind === 'calculated' || x.surface === 'tool')) return 'observed';
  return 'inferred';
}

/**
 * Every Socria Memory field for a node, defaults filled.
 *
 * Fields the row carries win; anything missing is derived. A private node (from a conversation Core 4 judged
 * weighty, lib/mind/types.ts privateElsewhere) belongs to the conversation it came from and nowhere else: it is
 * 'personal' sensitivity and NO product may retrieve it through Socria Memory (products []). The Mind Graph's own
 * recall still shows it inside that one conversation, which is what it always did.
 */
export function metaOf(n: MindNode): Required<Omit<MemoryMeta, 'authorId' | 'deletedAt' | 'sourceRef'>> & Pick<MemoryMeta, 'authorId' | 'deletedAt' | 'sourceRef'> {
  const m = n.meta ?? {};
  // no scope is the legacy 'personal'; a scope without its ref is unreadable, and held to the narrowest reading
  const scope: Scope = !m.scope ? PERSONAL : m.scope.kind === 'personal' || m.scope.ref ? m.scope : { kind: 'session', ref: '-' };
  const stage: Stage = m.stage ?? stageOfNode(n);
  const first = n.provenance?.[0];
  // a private node is at least 'personal', whatever a column default says: the flag is the older, stronger record
  const stored: Sensitivity = m.sensitivity ?? 'normal';
  const sensitivity: Sensitivity = n.private && stored === 'normal' ? 'personal' : stored;
  return {
    category: m.category ?? categoryOfType(n.type),
    scope,
    stage,
    persistence: persistenceOf(scope, stage),
    sensitivity,
    products: n.private ? [] : m.products && m.products.length ? m.products : [ANY_PRODUCT],
    sourceProduct: m.sourceProduct ?? productOfSurface(first?.surface),
    explicitness: m.explicitness ?? explicitnessOfNode(n),
    attributes: cleanAttributes(m.attributes),
    evidence: cleanEvidenceList(m.evidence),
    counterEvidence: cleanEvidenceList(m.counterEvidence),
    approval: m.approval ?? 'not-required',
    expiresAt: typeof m.expiresAt === 'number' ? m.expiresAt : null,
    version: typeof m.version === 'number' && m.version > 0 ? m.version : 1,
    ...(m.authorId ? { authorId: m.authorId } : {}),
    ...(m.deletedAt ? { deletedAt: m.deletedAt } : {}),
    ...(m.sourceRef ? { sourceRef: m.sourceRef } : {}),
  };
}

/** The record products and the account page see. No raw provenance: it carries conversation ids. */
export function recordOf(owner: string, n: MindNode): MemoryRecord {
  const m = metaOf(n);
  return {
    id: n.id,
    owner,
    type: n.type,
    label: n.label,
    content: n.content,
    status: n.status,
    category: m.category,
    scope: m.scope,
    stage: m.stage,
    persistence: m.persistence,
    sensitivity: m.sensitivity,
    products: m.products,
    sourceProduct: m.sourceProduct,
    explicitness: m.explicitness,
    confidence: n.confidence,
    importance: n.importance,
    conversationOnly: !!n.private,
    attributes: m.attributes,
    evidence: m.evidence,
    counterEvidence: m.counterEvidence,
    approval: m.approval,
    expiresAt: m.expiresAt,
    version: m.version,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    lastAccessed: n.lastAccessed,
  };
}

// ── new memories in words: what are they about? ────────────────────

/**
 * Words that mark a statement's subject. Scored, not first-match: "I prefer short explanations of design theory"
 * mentions design and explanation, and the stronger signal wins. Creative wording goes through the facet reader
 * (lib/memory/creative.ts), which knows typography from tone.
 */
const SUBJECT: { category: Category; re: RegExp; weight: number }[] = [
  // 'learn' only as how someone learns: "learning to sail" is a pastime, not a way of understanding
  { category: 'cognitive', weight: 1, re: /\b(?:learn(?:s|ing)?\s+(?:best|better|most|fastest|by|from|through|with|visually|slowly|quickly)|learners?|learning styles?|how i learn|understand(?:ing)?|explain(?:ed|ing|ations?)?|explanations?|concepts?|theor(?:y|ies)|research|study|studying|math(?:s|ematics)?|proofs?|reason(?:ing)?|examples?|step[- ]by[- ]step|intuition|derivations?|analog(?:y|ies)|definitions?|hypothes(?:is|es)|subject|course|exam|lecture|physics|chemistry|biology|economics|philosophy|history of)\b/gi },
  { category: 'operational', weight: 1, re: /\b(?:workflows?|folders?|director(?:y|ies)|exports?|exporting|files?|naming|apps?|applications?|tools?|software|shortcuts?|terminal|editor|vs ?code|figma|photoshop|illustrator|git(?:hub)?|keyboard|procedures?|process|automat(?:e|ion)|backups?|desktop|downloads|handoffs?|stack|repo(?:sitory)?)\b/gi },
  { category: 'professional', weight: 1, re: /\b(?:job|work(?:ing)? (?:at|as|for|on)|role|company|team|clients?|industry|career|manager|engineer|designer|founder|startup|business|customers?|objectives?|kpis?|okrs?|stakeholders?|colleagues?|boss|employer|freelanc(?:e|er|ing)|agency|studio|my firm|revenue|market)\b/gi },
  { category: 'personal', weight: 0.8, re: /\b(?:my name|call me|i live|i(?:'m| am) from|family|hobb(?:y|ies)|interests?|pronouns|birthday|language|tone|short answers?|be (?:direct|brief|blunt)|talk to me|communicat(?:e|ion)|i like|i enjoy|i love)\b/gi },
];

/**
 * How someone wants things explained and said, read from a memory's words (lib/memory/types.ts COMMUNICATION_FACETS).
 * Most specific first: "I learn best from worked examples before the theory" is about examples, not depth.
 */
const COMMUNICATION: [CommunicationFacet, RegExp][] = [
  ['address', /\b(?:call me|my name is|my pronouns|pronouns are|refer to me as)\b/i],
  ['format', /\b(?:metric|imperial|celsius|fahrenheit|(?:12|24)[- ]hour (?:clock|time)|date format|british english|american english|(?:uk|us|british|american) spelling|units of measure(?:ment)?)\b/i],
  ['examples', /\b(?:worked examples?|examples? (?:first|before)|with (?:lots of |plenty of |concrete )?examples|show me (?:an )?examples?|case stud(?:y|ies)|analog(?:y|ies))\b/i],
  ['pace', /\b(?:step[- ]by[- ]step|one (?:step|thing) at a time|(?:short|small|smaller|fewer) steps|keep (?:the )?steps|slow(?:ly|er)? (?:pace|down)|at my own pace|bite[- ]sized|in (?:small )?chunks)\b/i],
  ['length', /\b(?:short (?:answers?|replies|responses)|keep (?:it|answers?|replies|things) (?:short|brief)|concise|be brief|brevity|bullet points?|tl;?dr|long(?:er)? (?:answers?|explanations?))\b/i],
  ['depth', /\b(?:in[- ]depth|deep dives?|high[- ]level|(?:big|whole) picture|overview first|first principles|(?:more|less) detail|technical detail)\b/i],
  ['explanation', /\b(?:explanations?|explain(?:ed|ing|s)? (?:to me|things|it)|jargon|plain (?:words|english|language)|simple (?:terms|words|language)|intuition|diagrams?|visual learner)\b/i],
  ['tone', /\b(?:be (?:direct|blunt|gentle|honest|encouraging)|(?:friendly|formal|casual|warm|neutral) tone|tone of voice|talk to me|sugar[- ]?coat)\b/i],
];

export function communicationFacetOf(text: string): CommunicationFacet | null {
  if (!text) return null;
  for (const [facet, re] of COMMUNICATION) if (re.test(text)) return facet;
  return null;
}

export function categoryOfText(text: string): Category {
  const facet = creativeFacetOf(text);
  const scores = new Map<Category, number>();
  if (facet) scores.set('creative', 1.5);
  for (const s of SUBJECT) {
    const hits = text.match(s.re)?.length ?? 0;
    if (hits) scores.set(s.category, (scores.get(s.category) ?? 0) + hits * s.weight);
  }
  let best: Category = 'personal';
  let top = 0;
  for (const [c, v] of scores) {
    if (v > top) {
      top = v;
      best = c;
    }
  }
  return best;
}

/** A short label for a statement: the facet and value when it has one, else its opening words. */
export function labelOfText(text: string): string {
  const facet = creativeFacetOf(text);
  if (facet?.value) {
    const v = facet.value.replace(/\s+/g, ' ').trim();
    return `${facet.polarity === 'avoid' ? 'Avoid' : 'Prefers'} ${v}`.slice(0, 80);
  }
  const t = text
    .replace(/^\s*(?:please\s+)?(?:remember|note|keep in mind)\s+(?:that\s+)?/i, '')
    .replace(/^\s*i\s+(?:prefer|like|want|need)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const words = t.split(' ').slice(0, 8).join(' ');
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(/[.,;:!?]+$/, '').slice(0, 80);
}

// ── the row ─────────────────────────────────────────────────────────

/** The Socria Memory columns of mind_nodes (supabase/memory.sql), in one place for the store and the tests. */
export const META_COLUMNS = [
  'category', 'scope', 'scope_ref', 'stage', 'persistence', 'sensitivity', 'products', 'source_product', 'source_ref',
  'explicitness', 'attributes', 'evidence', 'counter_evidence', 'approval', 'expires_at', 'version', 'author_id', 'deleted_at',
] as const;

const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined;

/**
 * A row's Socria Memory columns as MemoryMeta. Undefined when the row has none of them (a database the migration
 * has not reached, or a column set the select did not ask for). Every value is checked: a column is data, and a
 * hand-edited row must not be able to widen a memory's reach.
 */
export function metaFromRow(r: Record<string, unknown>): MemoryMeta | undefined {
  if (!('scope' in r) && !('category' in r) && !('products' in r)) return undefined;
  const kind = oneOf(r.scope, SCOPES);
  const ref = typeof r.scope_ref === 'string' && r.scope_ref ? r.scope_ref : undefined;
  const scope: Scope | undefined = kind === 'personal' || !kind ? PERSONAL : ref ? { kind, ref } : undefined;
  const num = (v: unknown) => (v === null || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const meta: MemoryMeta = {
    ...(typeof r.category === 'string' && /^[a-z][a-z-]{1,31}$/.test(r.category) ? { category: r.category } : {}),
    // a scoped row whose ref is missing is unreadable as a scope: it is held to the narrowest reading, nowhere
    ...(scope ? { scope } : { scope: { kind: 'session', ref: '-' } }),
    ...(oneOf(r.stage, STAGES) ? { stage: oneOf(r.stage, STAGES) } : {}),
    ...(oneOf(r.sensitivity, SENSITIVITIES) ? { sensitivity: oneOf(r.sensitivity, SENSITIVITIES) } : {}),
    ...(Array.isArray(r.products) ? { products: (r.products as unknown[]).filter((p): p is string => typeof p === 'string' && (p === ANY_PRODUCT || /^[a-z][a-z0-9-]{1,23}$/.test(p))).slice(0, 12) } : {}),
    ...(typeof r.source_product === 'string' && /^[a-z][a-z0-9-]{1,23}$/.test(r.source_product) ? { sourceProduct: r.source_product } : {}),
    ...(typeof r.source_ref === 'string' && r.source_ref ? { sourceRef: r.source_ref.slice(0, 160) } : {}),
    ...(oneOf(r.explicitness, EXPLICITNESS) ? { explicitness: oneOf(r.explicitness, EXPLICITNESS) } : {}),
    ...(r.attributes && typeof r.attributes === 'object' ? { attributes: cleanAttributesStored(r.attributes) } : {}),
    ...(Array.isArray(r.evidence) ? { evidence: cleanEvidenceList(r.evidence) } : {}),
    ...(Array.isArray(r.counter_evidence) ? { counterEvidence: cleanEvidenceList(r.counter_evidence) } : {}),
    ...(oneOf(r.approval, APPROVALS) ? { approval: oneOf(r.approval, APPROVALS) } : {}),
    expiresAt: num(r.expires_at),
    ...(num(r.version) ? { version: num(r.version)! } : {}),
    ...(typeof r.author_id === 'string' && r.author_id ? { authorId: r.author_id } : {}),
    deletedAt: num(r.deleted_at),
  };
  return meta;
}

/**
 * Stored attributes: the outside-facing cleaner, plus the two keys only the service sets (authorizes, which is only
 * ever false, and review).
 */
function cleanAttributesStored(raw: unknown): MemoryAttributes {
  const a = cleanAttributes(raw);
  const r = raw as Record<string, unknown>;
  if (r.authorizes === false) a.authorizes = false;
  return a;
}

/** The columns a node writes. Every row writes all of them, so a batch upsert never sends a null for a default. */
export function metaColumns(n: MindNode): Record<(typeof META_COLUMNS)[number], unknown> {
  const m = metaOf(n);
  return {
    category: m.category,
    scope: m.scope.kind,
    scope_ref: m.scope.kind === 'personal' ? null : m.scope.ref ?? null,
    stage: m.stage,
    persistence: m.persistence,
    sensitivity: m.sensitivity,
    products: m.products,
    source_product: m.sourceProduct,
    source_ref: m.sourceRef ?? null,
    explicitness: m.explicitness,
    attributes: m.attributes,
    evidence: m.evidence,
    counter_evidence: m.counterEvidence,
    approval: m.approval,
    expires_at: m.expiresAt,
    version: m.version,
    author_id: m.authorId ?? null,
    deleted_at: m.deletedAt ?? null,
  };
}

/**
 * Whether writing this node WITHOUT the Socria Memory columns (a database the migration has not reached) would
 * widen it — a project memory read back as personal, a Palette-only memory as everyone's, a pending organisation
 * contribution as approved. Such a node is not written at all until the columns exist.
 */
export function widensWithoutColumns(n: MindNode): boolean {
  const m = metaOf(n);
  if (n.private) return false; // the private flag is an old column and carries its own narrowing
  return (
    m.scope.kind !== 'personal' ||
    m.sensitivity !== 'normal' ||
    !(m.products.length === 1 && m.products[0] === ANY_PRODUCT) ||
    m.approval === 'pending' ||
    m.approval === 'rejected' ||
    m.expiresAt !== null ||
    !!m.deletedAt
  );
}
