// lib/memory/types.ts
//
// Socria Memory: the vocabulary every Socria product speaks to the one memory.
//
// THE COMMITMENT. There is one memory per person, and it is the Mind Graph (lib/mind). Logos already reads and
// writes it; Palette and Stratus join it through this layer rather than keeping memories of their own. A memory
// record is a mind_nodes row: what this file adds is what a row needs once more than one product reads it —
// whose it is (a person or an organisation), where it applies (everywhere, one project, one client's brand, one
// session), which products may use it, how strong the evidence behind it is, and how sensitive it is.
//
// Pure: no storage, no clock, no network. Every judgement here is a rule a test can hold still.
//
// Two axes that are easy to collapse and must not be:
//
//   SCOPE is where a memory applies. A serif chosen for a client's identity is a decision for that client (scope
//   'brand'), not a fact about the designer; a decision inside one project stays in that project ('project').
//   STAGE is how sure Socria is. One selection is an observation; the same choice across unrelated work is a
//   developing preference; repeated and unrefuted, established; said outright, explicit.
//
// PERSISTENCE, the classification the product talks about ("temporary", "project-specific", "developing",
// "established", "explicit", "organisational"), is DERIVED from the two (persistenceOf) and stored only so the
// database can filter on it. It is never set independently, so it can never disagree with them.

// ── products ────────────────────────────────────────────────────────

/** The products that exist today. A string type, so a future product registers an adapter rather than a migration. */
export const KNOWN_PRODUCTS = ['logos', 'palette', 'stratus'] as const;
export type KnownProduct = (typeof KNOWN_PRODUCTS)[number];
export type ProductId = KnownProduct | (string & {});

/** Where a memory can come from besides a product: the person writing it on their account page, an import. */
export type SourceProduct = ProductId | 'account' | 'import';

/** A memory any product may use (subject to scope, sharing and category settings). */
export const ANY_PRODUCT = '*';

export const PRODUCT_NAMES: Record<string, string> = {
  logos: 'Logos',
  palette: 'Palette',
  stratus: 'Stratus',
  account: 'your account',
  import: 'an import',
};

export function productName(p: string | undefined): string {
  return (p && PRODUCT_NAMES[p]) || (p ? p : 'Socria');
}

const PRODUCT_ID = /^[a-z][a-z0-9-]{1,23}$/;
/** A product id as a request may carry one: lower-case, short, never free text. */
export function cleanProductId(v: unknown): ProductId | null {
  return typeof v === 'string' && PRODUCT_ID.test(v) ? v : null;
}

// ── categories ──────────────────────────────────────────────────────

/**
 * What a memory is about. Extensible (a string), with these seven known. Category decides which products find a
 * memory useful (each adapter weighs them) and which switch on the account page turns it off.
 */
export const CATEGORIES = ['personal', 'cognitive', 'creative', 'professional', 'operational', 'organizational', 'project'] as const;
export type KnownCategory = (typeof CATEGORIES)[number];
export type Category = KnownCategory | (string & {});

export const CATEGORY_NAMES: Record<KnownCategory, string> = {
  personal: 'Personal',
  cognitive: 'Thinking and learning',
  creative: 'Creative',
  professional: 'Work',
  operational: 'Workflows and tools',
  organizational: 'Organisation',
  project: 'Projects',
};

export function isKnownCategory(c: unknown): c is KnownCategory {
  return typeof c === 'string' && (CATEGORIES as readonly string[]).includes(c);
}

// ── scope ───────────────────────────────────────────────────────────

/**
 * Where a memory applies.
 *
 *   personal  the person, across their work (still subject to product and category settings)
 *   project   one project: `ref` is '<product>:<id>' ('palette:p_12', 'logos:proj_3')
 *   brand     one client's or company's brand: `ref` is 'brand:<id>'
 *   org       an organisation's shared knowledge: `ref` is the organisation id, and the owner is the organisation
 *   session   one sitting: `ref` is the session or conversation id, and it expires
 *
 * Scope is a FILTER, not a weighting: a project memory is invisible outside its project, a brand memory outside its
 * brand. That is what keeps one client's identity out of another client's work. (The Mind Graph's own Project
 * weighting stays as it was for a person's general memories — a different thing, for a different purpose.)
 */
export const SCOPES = ['personal', 'project', 'brand', 'org', 'session'] as const;
export type ScopeKind = (typeof SCOPES)[number];
export interface Scope {
  kind: ScopeKind;
  /** required for every kind but personal */
  ref?: string;
}

export const PERSONAL: Scope = { kind: 'personal' };

const REF = /^[A-Za-z0-9][A-Za-z0-9:_\-.]{0,119}$/;
/** A reference as a request may carry one: an id with an optional product prefix, never free text. */
export function cleanRef(v: unknown): string | null {
  return typeof v === 'string' && REF.test(v.trim()) ? v.trim() : null;
}

const PREFIXED_REF = /^([a-z][a-z0-9-]{1,23}):([A-Za-z0-9][A-Za-z0-9_\-.]{0,95})$/;
const BARE_REF = /^[A-Za-z0-9][A-Za-z0-9_\-.]{0,95}$/;

/**
 * A project reference as Socria Memory holds it: '<product>:<id>', so two products' ids can never meet by accident
 * (a Palette project and a Stratus workspace both called 'p1' are different work). A bare id is the requesting
 * product's own. Another product's prefix is refused: work in another product is reached only through a link the
 * person made (memory_links), never by naming it in a request.
 */
export function projectRefFor(product: string, v: unknown): string | null {
  const r = cleanRef(v);
  if (!r) return null;
  const m = PREFIXED_REF.exec(r);
  if (m) return m[1] === product ? r : null;
  return BARE_REF.test(r) && /^[a-z][a-z0-9-]{1,23}$/.test(product) ? `${product}:${r}` : null;
}

export function cleanScope(v: unknown): Scope | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as { kind?: unknown; ref?: unknown };
  if (typeof s.kind !== 'string' || !(SCOPES as readonly string[]).includes(s.kind)) return null;
  if (s.kind === 'personal') return PERSONAL;
  const ref = cleanRef(s.ref);
  return ref ? { kind: s.kind as ScopeKind, ref } : null;
}

export function scopeKey(s: Scope): string {
  return s.kind === 'personal' ? 'personal' : `${s.kind}:${s.ref ?? ''}`;
}

// ── evidence and stage ──────────────────────────────────────────────

/**
 * How strongly Socria holds something.
 *
 *   observation  a single thing that happened ("chose a serif for Harbour")
 *   hypothesis   a guess from one context, held but never used to personalise
 *   developing   the same thing in two unrelated contexts: offered as an option, labelled as a reading
 *   established  repeated across unrelated work and not contradicted, or confirmed by the person
 *   explicit     the person asked Socria to remember it, or wrote it themselves
 */
export const STAGES = ['observation', 'hypothesis', 'developing', 'established', 'explicit'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_RANK: Record<Stage, number> = { observation: 0, hypothesis: 1, developing: 2, established: 3, explicit: 4 };

/** The stages a product may personalise with. Below this a memory is kept, shown to the person, and not used. */
export function usableStage(s: Stage): boolean {
  return STAGE_RANK[s] >= STAGE_RANK.developing;
}

/**
 * What a piece of evidence was. Behavioural kinds come from products (a selection, a rejection, an approval, a
 * revert); the rest are words.
 */
export const EVIDENCE_KINDS = [
  'stated',      // said in so many words
  'explicit',    // asked to be remembered, or written by the person
  'confirmed',   // the person confirmed Socria's reading
  'corrected',   // the person corrected it (the correction is the evidence)
  'selected',    // chose this among alternatives
  'approved',    // approved an output or a decision
  'locked',      // locked a decision so it stops moving
  'rejected',    // turned it down
  'reverted',    // undid an edit — weak: often an execution problem, not a dislike
  'adjusted',    // changed one characteristic by hand
  'critique',    // said what was wrong, in their words
  'observed',    // a product saw it happen (an approved workflow, an export location)
  'inferred',    // Socria's reading of a conversation
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export interface Evidence {
  kind: EvidenceKind;
  at: number;
  product: SourceProduct;
  /**
   * The context it happened in: a project, a brand, a conversation. Evidence is counted per DISTINCT context —
   * ten choices inside one project are one project's taste, not ten pieces of evidence (the Mind Graph's isolation
   * rule, carried across products).
   */
  context?: string;
  /** whether that context belongs to a client or brand (then it is evidence about the client, not the person) */
  client?: boolean;
  /** +1 for, -1 against */
  polarity: 1 | -1;
  /** the person's reason, in their words, bounded — "too corporate" */
  note?: string;
  /** the artifact it came from (a direction, a draft), so "forget this direction" can take back exactly its evidence */
  ref?: string;
}

export const MAX_EVIDENCE = 24;

// ── how memory came to be held ──────────────────────────────────────

export const EXPLICITNESS = ['explicit', 'confirmed', 'stated', 'observed', 'inferred', 'imported'] as const;
export type Explicitness = (typeof EXPLICITNESS)[number];

// ── sensitivity ─────────────────────────────────────────────────────

/**
 *   normal      ordinary context
 *   personal    about the person's own life (where they study, who matters to them): never into an organisation
 *   sensitive   a special category (health, beliefs, sexuality, finances, legal matters): only ever explicit, only
 *               with sensitive memory switched on, never shared across products, never inferred
 *   restricted  credentials and secrets: never stored at all (lib/memory/sensitive.ts refuses them)
 */
export const SENSITIVITIES = ['normal', 'personal', 'sensitive', 'restricted'] as const;
export type Sensitivity = (typeof SENSITIVITIES)[number];
export const SENSITIVITY_RANK: Record<Sensitivity, number> = { normal: 0, personal: 1, sensitive: 2, restricted: 3 };

// ── approval ────────────────────────────────────────────────────────

/**
 * Whether a memory may be used yet. Personal memory needs no approval; organisational knowledge contributed by a
 * member is 'pending' until an admin approves it, and a pending item reaches no prompt.
 */
export const APPROVALS = ['not-required', 'pending', 'approved', 'rejected'] as const;
export type Approval = (typeof APPROVALS)[number];

// ── persistence ─────────────────────────────────────────────────────

export const PERSISTENCE = ['temporary', 'project', 'developing', 'established', 'explicit', 'organizational'] as const;
export type Persistence = (typeof PERSISTENCE)[number];

export const PERSISTENCE_NAMES: Record<Persistence, string> = {
  temporary: 'Temporary',
  project: 'Project only',
  developing: 'Developing',
  established: 'Established',
  explicit: 'You asked Socria to remember',
  organizational: 'Organisation knowledge',
};

/** Derived, never chosen: see the header. Observations and hypotheses are developing candidates. */
export function persistenceOf(scope: Scope, stage: Stage): Persistence {
  if (scope.kind === 'session') return 'temporary';
  if (scope.kind === 'project' || scope.kind === 'brand') return 'project';
  if (scope.kind === 'org') return 'organizational';
  if (stage === 'explicit') return 'explicit';
  if (stage === 'established') return 'established';
  return 'developing';
}

// ── the record's Socria Memory fields ───────────────────────────────

/**
 * What a mind_nodes row carries once it is Socria Memory. Optional throughout: a row written before the unified
 * memory has none of it, and metaOf (lib/memory/classify.ts) derives the same answers for it that the migration's
 * backfill writes, so the two can never disagree.
 */
export interface MemoryMeta {
  category?: Category;
  scope?: Scope;
  stage?: Stage;
  persistence?: Persistence;
  sensitivity?: Sensitivity;
  /** products that may use it; ['*'] is any */
  products?: string[];
  sourceProduct?: SourceProduct;
  /** the conversation, artifact or signal it came from */
  sourceRef?: string;
  explicitness?: Explicitness;
  /** structured attributes: a creative facet and value, a workflow's application, a protected brand rule… */
  attributes?: MemoryAttributes;
  evidence?: Evidence[];
  counterEvidence?: Evidence[];
  approval?: Approval;
  /** epoch ms after which it is gone (temporary context, a lapsed hypothesis) */
  expiresAt?: number | null;
  /** bumped on every change of its words or meaning; earlier versions are in memory_versions */
  version?: number;
  /** who contributed it, for organisation knowledge */
  authorId?: string;
  /** set while a deletion is being completed: invisible to everything from that moment */
  deletedAt?: number | null;
}

/**
 * Structured attributes. Known keys are typed; anything else is bounded by cleanAttributes.
 */
export interface MemoryAttributes {
  /** a creative facet ('typography', 'color', 'composition', …) or an operational one ('export-location', …) */
  facet?: string;
  /** the value within the facet ('serif', 'muted palette', '~/Design/Exports') */
  value?: string;
  /** whether it is something wanted or something avoided */
  polarity?: 'prefer' | 'avoid';
  /** a particular font, colour or tool, when one was named — never generalised beyond its scope */
  specific?: string;
  /** a protected organisational rule: a member cannot override it without authorisation */
  protected?: boolean;
  /** remembered operational procedures are history, never permission: always false, and said so */
  authorizes?: false;
  /** the authoritative record this memory points at, instead of copying it (a design system, a brand) */
  authority?: { kind: 'design-system' | 'brand' | 'project'; id: string; version?: number | null };
  /** why the decision was made, in the person's words */
  reason?: string;
  [k: string]: unknown;
}

const ATTR_KEY = /^[a-zA-Z][a-zA-Z0-9-]{0,31}$/;

/** Bound whatever arrives as attributes: short keys, short scalar values, a known shape for the known keys. */
export function cleanAttributes(raw: unknown): MemoryAttributes {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: MemoryAttributes = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= 12 || !ATTR_KEY.test(k)) continue;
    if (k === 'authorizes') continue; // never accepted from outside: set by the service, and only ever false
    if (k === 'authority') {
      const a = v as { kind?: unknown; id?: unknown; version?: unknown } | null;
      const id = cleanRef(a?.id);
      if (a && (a.kind === 'design-system' || a.kind === 'brand' || a.kind === 'project') && id) {
        out.authority = { kind: a.kind, id, version: typeof a.version === 'number' && Number.isFinite(a.version) ? a.version : null };
        n++;
      }
      continue;
    }
    if (k === 'polarity') {
      if (v === 'prefer' || v === 'avoid') (out.polarity = v), n++;
      continue;
    }
    if (k === 'protected') {
      if (typeof v === 'boolean') (out.protected = v), n++;
      continue;
    }
    if (typeof v === 'string') {
      const s = v.replace(/\s+/g, ' ').trim().slice(0, k === 'reason' ? 240 : 120);
      if (s) (out[k] = s), n++;
    } else if (typeof v === 'number' && Number.isFinite(v)) (out[k] = v), n++;
    else if (typeof v === 'boolean') (out[k] = v), n++;
  }
  return out;
}

// ── the record as the service hands it out ──────────────────────────

/**
 * A memory as products and the account page see it: the node's words and the Socria Memory fields, with every
 * default filled in. Never the raw provenance (which carries conversation ids) — `sources` says where it came from
 * in words a person reads.
 */
export interface MemoryRecord {
  id: string;
  /** the owner: a person's id, or 'org:<id>' for an organisation's knowledge */
  owner: string;
  type: string;
  label: string;
  content: string;
  status: string;
  category: Category;
  scope: Scope;
  stage: Stage;
  persistence: Persistence;
  sensitivity: Sensitivity;
  products: string[];
  sourceProduct: SourceProduct;
  explicitness: Explicitness;
  confidence: number;
  importance: number;
  /** a private Mind Graph node: shown on the account page, used only inside the conversation it came from */
  conversationOnly: boolean;
  attributes: MemoryAttributes;
  evidence: Evidence[];
  counterEvidence: Evidence[];
  approval: Approval;
  expiresAt: number | null;
  version: number;
  createdAt: number;
  updatedAt: number;
  lastAccessed: number;
}

// ── how a person wants to be worked with ────────────────────────────

/**
 * Facets of how someone wants things explained and said to them, as opposed to what any one request is about. A
 * product lists the ones that apply to everything it does as its standing facets (lib/memory/adapters.ts): in Logos,
 * "keep steps short" or "I prefer metric units" is a candidate for every answer, while "I live in Leeds" waits for a
 * request it bears on. Read from a memory's words by communicationFacetOf (lib/memory/classify.ts).
 */
export const COMMUNICATION_FACETS = ['explanation', 'examples', 'depth', 'pace', 'length', 'tone', 'format', 'address'] as const;
export type CommunicationFacet = (typeof COMMUNICATION_FACETS)[number];

// ── the context a request is made in ────────────────────────────────

/**
 * Who is asking, from where, about what. Built on the SERVER from the authenticated session — the user id and the
 * organisation come from Clerk, never from a request body — and it is the only thing retrieval may be asked with.
 */
export interface MemoryContext {
  userId: string;
  /** the active organisation, as the session says; null outside one */
  orgId: string | null;
  /** the person's role in it ('org:admin', 'org:member'), as the session says */
  orgRole: string | null;
  product: ProductId;
  /** what the product is doing now — each adapter names its own (lib/memory/adapters.ts) */
  intent?: string;
  /** the project in the product, as '<product>:<id>', verified by the product before it is passed */
  projectRef?: string | null;
  /** linked projects in other products (resolved from the shared project's links, server-side) */
  linkedRefs?: string[];
  /** the brand or client this work is for, as 'brand:<id>' */
  brandRef?: string | null;
  /** the conversation or session */
  sessionRef?: string | null;
  /**
   * How memory is to be used for THIS request, as the person set it for the project or the session:
   * 'on', 'no-history' (no personal preferences, project memory only), 'no-extract' (use, do not learn),
   * 'no-retrieve' (learn, do not use), 'off' (neither).
   */
  mode?: MemoryMode;
}

export const MEMORY_MODES = ['on', 'no-history', 'no-extract', 'no-retrieve', 'off'] as const;
export type MemoryMode = (typeof MEMORY_MODES)[number];

export function cleanMode(v: unknown): MemoryMode {
  return typeof v === 'string' && (MEMORY_MODES as readonly string[]).includes(v) ? (v as MemoryMode) : 'on';
}

/** The owner key an organisation's knowledge is stored under. Clerk user ids never start with 'org:'. */
export function orgOwner(orgId: string): string {
  return `org:${orgId}`;
}
export function isOrgOwner(owner: string): boolean {
  return owner.startsWith('org:');
}

// ── small helpers ───────────────────────────────────────────────────

export function clamp01(n: unknown): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function oneLine(s: unknown, n: number): string {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '';
}
