// lib/ux-v0/knowledge/schema.ts — the shape of SocriaUX's design knowledge, and the checks every record must pass.
//
// WHAT IS KEPT. Six kinds of record, each a JSON file under ./data, loaded on the server only (./store.ts):
//   heuristic   a design principle with its reasons, its limits and its failure modes — never a rule to obey
//   history     a movement, tradition or period: why it developed, what can be learnt from it, what not to flatten
//   typeface    one face of the font library: what its source says (designer, axes, scripts, licence) and a reading
//               of its letterforms and voice — never an emotion mapped to a face
//   precedent   a real work from an open collection, with the collection's own record, the rights the collection
//               states for it, and an analysis that is labelled as interpretation
//   comparison  a pair of executions of one problem, one weaker and one stronger in a stated context — and when the
//               weaker would be right
//   medium      what a medium asks of a design (a poster, a page, an identity, an interface…)
//
// FACT AND READING ARE KEPT APART. Every record says where it comes from (provenance): a published source, widely
// documented professional practice, or interpretation (written by a model or an editor, never presented as fact). A
// precedent's `source` and `rights` are copied from the collection's record; its `analysis` is interpretation and
// says who wrote it. Nothing here is a template: no record holds a finished layout, a palette for an industry or a
// face for a feeling — validation refuses fields that would.
//
// GROWTH. Records are data, not code: the ingestion script (scripts/knowledge/ingest.mjs) adds, updates and removes
// precedents with their provenance, and the manifest keeps the dataset's version and what changed.

export const MEDIA = ['poster', 'editorial', 'book', 'identity', 'web', 'product', 'packaging', 'motion', 'presentation', 'social', 'signage', 'data', 'exhibition', 'illustration'] as const;
export type Medium = (typeof MEDIA)[number];

export const DOMAINS = ['composition', 'structure', 'typography', 'type-selection', 'colour', 'graphic-language', 'imagery', 'richness', 'art-direction', 'medium', 'evaluation', 'motion', 'interaction'] as const;
export type Domain = (typeof DOMAINS)[number];

export const REGIONS = ['europe', 'north-america', 'latin-america', 'east-asia', 'south-asia', 'southeast-asia', 'central-asia', 'africa', 'middle-east', 'oceania', 'global'] as const;
export type Region = (typeof REGIONS)[number];

export type Confidence = 'high' | 'medium' | 'low';

export interface Citation {
  title: string;
  author?: string;
  year?: number;
  url?: string;
  note?: string;
}

/** Where a record comes from (see the head of this file). */
export interface Provenance {
  kind: 'source' | 'practice' | 'interpretation';
  /** who wrote it: an editor, or the model that drafted it (and whether a person reviewed it) */
  by: string;
  sources?: Citation[];
}

interface Base {
  id: string;
  tags: string[];
  provenance: Provenance;
  confidence: Confidence;
  version: number;
}

export interface Heuristic extends Base {
  type: 'heuristic';
  domain: Domain;
  /** the principle, in a few words */
  title: string;
  /** the underlying principle */
  principle: string;
  /** why it matters */
  why: string;
  useful_when: string[];
  inappropriate_when: string[];
  /** visual examples, described (a real work only when it is well documented) */
  examples: string[];
  /** how it applies in particular media */
  media: Partial<Record<Medium, string>>;
  failure_modes: string[];
  exceptions: string[];
  /** ids of related records of any kind */
  related: string[];
}

export interface HistoryEntry extends Base {
  type: 'history';
  name: string;
  aka?: string[];
  period: { from: number; to: number | null; note?: string };
  places: string[];
  region: Region;
  /** why it developed: its purpose, its society, its technology */
  context: string;
  /** what can be learnt from it and used elsewhere (not a look to copy) */
  principles: string[];
  /** what its work looks like, observed */
  characteristics: string[];
  /** well-documented practitioners and works only */
  practitioners?: string[];
  works?: string[];
  /** the production technology and its constraints */
  technology?: string;
  /** cultural significance, misuse, cliché risk */
  cautions: string[];
  related: string[];
}

export type Ubiquity = 'rare' | 'uncommon' | 'common' | 'ubiquitous';

export interface Typeface extends Base {
  type: 'typeface';
  /** exactly as the font library names it */
  name: string;
  /** from the face's source record (google/fonts METADATA.pb): never written by hand */
  source: {
    designers: string[];
    license: string;
    category: string;
    added?: string;
    subsets: string[];
    axes: { tag: string; min: number; max: number }[];
    /** the weights and styles the family has */
    styles: string[];
    url: string;
  } | null;
  /** traditions it belongs to or draws on ("Didone", "grotesque", "wood type", "humanist sans") */
  tradition: string[];
  /** how its letters are built */
  construction: string;
  anatomy: {
    contrast: 'none' | 'low' | 'medium' | 'high' | 'extreme';
    stress?: 'vertical' | 'diagonal' | 'reverse' | 'none' | 'mixed';
    xheight: 'small' | 'medium' | 'large';
    width: 'compressed' | 'condensed' | 'normal' | 'wide' | 'extended' | 'variable';
    apertures?: 'closed' | 'moderate' | 'open';
    terminals?: string;
    serifs?: string;
    texture?: string;
    optical_sizes?: boolean;
  };
  /** how it reads: personality, not an emotion it must be used for */
  voice: string[];
  /** periods, places, materials or practices its forms recall */
  evokes: string[];
  roles: { display: boolean; text: boolean; caption: boolean; data: boolean; ui: boolean };
  /** sizes and settings where it holds up, and where it does not */
  sizes: string;
  /** how it behaves beside other faces, by structure (never a list of partners) */
  pairing: string;
  cautions: string[];
  /** how often it is seen in contemporary digital design — knowledge about convergence, not a ban */
  ubiquity: Ubiquity;
  /** writing systems it covers, from its subsets */
  scripts: string[];
  /** whether it was seen to load and draw as itself (scripts/knowledge/font-audit.mjs) */
  renders?: { checked: string; ok: boolean; note?: string };
}

export const RIGHTS = ['public-domain', 'cc0', 'cc-by', 'cc-by-sa', 'no-known-restrictions'] as const;
export type RightsStatus = (typeof RIGHTS)[number];

export interface PrecedentAnalysis {
  /** who wrote it (a model, through the ingestion script, or an editor) */
  by: string;
  at: string;
  /** what is visible, said plainly */
  observed: { composition: string; typography: string; colour: string; graphic_language: string; materiality: string };
  focal: string;
  /** what a designer can learn from it and use elsewhere */
  lessons: string[];
  /** where the same approach would be wrong */
  inappropriate_for: string[];
  complexity: 'sparse' | 'moderate' | 'dense';
  /** always false: an analysis is a reading, not a fact about the work or its maker's intent */
  verified: false;
}

export interface Precedent {
  id: string;
  type: 'precedent';
  /** copied from the collection's record */
  source: {
    institution: string;
    api: string;
    record_id: string;
    url: string;
    title: string;
    creator?: string;
    date?: string;
    medium?: string;
    culture?: string;
    place?: string;
    classification?: string;
    credit?: string;
  };
  /** what the collection states about rights, and the field that says so */
  rights: { status: RightsStatus; statement: string; attribution?: string; evidence: string; checked: string };
  /** a link to the collection's own image: never stored here */
  image?: { url: string; width?: number; height?: number };
  /** a 64-bit difference hash of the image (16 hex digits): derived, kept to catch designs that come too close */
  dhash?: string;
  category: string[];
  period: { from?: number; to?: number; label?: string };
  region: Region;
  analysis?: PrecedentAnalysis;
  tags: string[];
  status: 'active' | 'removed';
  removed?: { at: string; reason: string };
  added: string;
  version: number;
}

export interface Comparison extends Base {
  type: 'comparison';
  /** the problem in a few words ("Weak hierarchy") */
  problem: string;
  /** the brief and medium the judgement is made in */
  context: string;
  weaker: string;
  stronger: string;
  why: string;
  /** when the weaker execution would be the right one */
  not_a_rule: string;
  related: string[];
}

export interface MediumProfile extends Base {
  type: 'medium';
  medium: Medium;
  title: string;
  /** what the medium asks of a design */
  considerations: string[];
  /** what to judge a design in this medium by */
  evaluation: string[];
  failure_modes: string[];
  related: string[];
}

export type KnowledgeRecord = Heuristic | HistoryEntry | Typeface | Comparison | MediumProfile;
export type AnyRecord = KnowledgeRecord | Precedent;

// ── checks ──

const ID = /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;
const isStr = (v: unknown, min = 1, max = 4000): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max;
const isStrs = (v: unknown, min = 0, max = 40, each = 1200): v is string[] => Array.isArray(v) && v.length >= min && v.length <= max && v.every((x) => isStr(x, 1, each));

// a record that would hand the designer a finished answer — a layout to fill, a palette for an industry, a face for a
// feeling — is refused: knowledge says why and when, never what to make
const TEMPLATE = /\bfill in the blanks?\b|\{\{|\[(?:headline|title|subhead|logo|cta|image)\]/i;
const MAPPING = /\b(always|must) (?:use|be set in|be|look)\b/i;

/** What is wrong with one record ([] when nothing). */
export function recordProblems(r: unknown): string[] {
  const out: string[] = [];
  if (!r || typeof r !== 'object') return ['not an object'];
  const x = r as Record<string, any>;
  if (!isStr(x.id, 3, 90) || !ID.test(x.id)) out.push(`bad id ${JSON.stringify(x.id)}`);
  const at = (m: string) => out.push(`${x.id}: ${m}`);
  if (x.type !== 'precedent') {
    if (!isStrs(x.tags, 1, 30, 60)) at('tags: 1–30 short words');
    if (!x.provenance || !['source', 'practice', 'interpretation'].includes(x.provenance.kind) || !isStr(x.provenance.by, 2, 200)) at('provenance: kind and by');
    if (x.provenance?.kind === 'source' && !(Array.isArray(x.provenance.sources) && x.provenance.sources.length && x.provenance.sources.every((c: any) => isStr(c?.title, 2, 300)))) at('provenance: a source record needs its sources');
    if (!['high', 'medium', 'low'].includes(x.confidence)) at('confidence');
    if (!Number.isInteger(x.version) || x.version < 1) at('version');
  }
  const text = JSON.stringify(x);
  if (TEMPLATE.test(text)) at('reads as a template');
  switch (x.type) {
    case 'heuristic':
      if (!(DOMAINS as readonly string[]).includes(x.domain)) at(`domain ${x.domain}`);
      if (!isStr(x.title, 3, 90)) at('title');
      if (!isStr(x.principle, 80, 1400)) at('principle: 80–1400 characters');
      if (!isStr(x.why, 40, 1000)) at('why: 40–1000 characters');
      if (!isStrs(x.useful_when, 1, 10, 400)) at('useful_when');
      if (!isStrs(x.inappropriate_when, 1, 10, 400)) at('inappropriate_when: a heuristic always has limits');
      if (!isStrs(x.examples, 1, 8, 500)) at('examples');
      if (!x.media || typeof x.media !== 'object' || Object.keys(x.media).some((k) => !(MEDIA as readonly string[]).includes(k)) || !Object.values(x.media).every((v) => isStr(v, 10, 600))) at('media');
      if (!isStrs(x.failure_modes, 1, 8, 400)) at('failure_modes');
      if (!isStrs(x.exceptions, 0, 8, 400)) at('exceptions');
      if (!isStrs(x.related, 0, 14, 90)) at('related');
      if (MAPPING.test(`${x.principle} ${x.useful_when?.join(' ')}`)) at('states a universal rule ("always use…")');
      break;
    case 'history':
      if (!isStr(x.name, 2, 90)) at('name');
      if (!x.period || !Number.isInteger(x.period.from) || !(x.period.to === null || Number.isInteger(x.period.to))) at('period');
      if (!isStrs(x.places, 1, 12, 80)) at('places');
      if (!(REGIONS as readonly string[]).includes(x.region)) at(`region ${x.region}`);
      if (!isStr(x.context, 80, 1600)) at('context');
      if (!isStrs(x.principles, 2, 10, 400)) at('principles');
      if (!isStrs(x.characteristics, 2, 12, 300)) at('characteristics');
      if (!isStrs(x.cautions, 1, 8, 400)) at('cautions');
      if (!isStrs(x.related, 0, 14, 90)) at('related');
      break;
    case 'typeface':
      if (!isStr(x.name, 2, 60)) at('name');
      if (!isStrs(x.tradition, 1, 6, 60)) at('tradition');
      if (!isStr(x.construction, 20, 600)) at('construction');
      if (!x.anatomy || !['none', 'low', 'medium', 'high', 'extreme'].includes(x.anatomy.contrast) || !['small', 'medium', 'large'].includes(x.anatomy.xheight) || !['compressed', 'condensed', 'normal', 'wide', 'extended', 'variable'].includes(x.anatomy.width)) at('anatomy');
      if (!isStrs(x.voice, 2, 10, 60)) at('voice');
      if (!isStrs(x.evokes, 0, 8, 160)) at('evokes');
      if (!x.roles || ['display', 'text', 'caption', 'data', 'ui'].some((k) => typeof x.roles[k] !== 'boolean')) at('roles');
      if (!isStr(x.sizes, 10, 400)) at('sizes');
      if (!isStr(x.pairing, 20, 600)) at('pairing');
      if (!isStrs(x.cautions, 0, 6, 300)) at('cautions');
      if (!['rare', 'uncommon', 'common', 'ubiquitous'].includes(x.ubiquity)) at('ubiquity');
      if (!isStrs(x.scripts, 1, 20, 40)) at('scripts');
      break;
    case 'comparison':
      if (!isStr(x.problem, 3, 90)) at('problem');
      if (!isStr(x.context, 20, 500)) at('context');
      if (!isStr(x.weaker, 40, 900) || !isStr(x.stronger, 40, 900)) at('weaker and stronger');
      if (!isStr(x.why, 40, 900)) at('why');
      if (!isStr(x.not_a_rule, 20, 600)) at('not_a_rule: when the weaker would be right');
      if (!isStrs(x.related, 0, 10, 90)) at('related');
      break;
    case 'medium':
      if (!(MEDIA as readonly string[]).includes(x.medium)) at(`medium ${x.medium}`);
      if (!isStr(x.title, 3, 90)) at('title');
      if (!isStrs(x.considerations, 3, 16, 500)) at('considerations');
      if (!isStrs(x.evaluation, 2, 12, 400)) at('evaluation');
      if (!isStrs(x.failure_modes, 1, 10, 400)) at('failure_modes');
      break;
    case 'precedent':
      out.push(...precedentProblems(x));
      break;
    default:
      at(`unknown type ${x.type}`);
  }
  return out;
}

/** What is wrong with a precedent: its record, its rights, its analysis. */
export function precedentProblems(x: Record<string, any>): string[] {
  const out: string[] = [];
  const at = (m: string) => out.push(`${x.id}: ${m}`);
  const s = x.source ?? {};
  if (!isStr(s.institution, 2, 120) || !isStr(s.api, 2, 200) || !isStr(s.record_id, 1, 120) || !isStr(s.title, 1, 400)) at('source: institution, api, record_id, title');
  if (!/^https:\/\//.test(s.url ?? '')) at('source.url must be the record page (https)');
  const r = x.rights ?? {};
  if (!(RIGHTS as readonly string[]).includes(r.status)) at(`rights.status ${r.status}`);
  if (!isStr(r.statement, 2, 400) || !isStr(r.evidence, 4, 400) || !isStr(r.checked, 8, 40)) at('rights: statement, evidence, checked');
  if ((r.status === 'cc-by' || r.status === 'cc-by-sa') && !isStr(r.attribution, 2, 400)) at('rights: an attribution licence needs its attribution');
  if (x.image && !/^https:\/\//.test(x.image.url ?? '')) at('image.url must be https');
  if (x.dhash !== undefined && !/^[0-9a-f]{16}$/.test(x.dhash)) at('dhash: 16 hex digits');
  if (!isStrs(x.category, 1, 6, 60)) at('category');
  if (!(REGIONS as readonly string[]).includes(x.region)) at(`region ${x.region}`);
  if (!['active', 'removed'].includes(x.status)) at('status');
  if (x.status === 'removed' && !isStr(x.removed?.reason, 3, 300)) at('removed: reason');
  if (x.analysis) {
    const a = x.analysis;
    if (a.verified !== false) at('analysis.verified must be false (an analysis is interpretation)');
    if (!isStr(a.by, 2, 120) || !isStr(a.at, 8, 40)) at('analysis: by and at');
    if (!a.observed || ['composition', 'typography', 'colour', 'graphic_language', 'materiality'].some((k) => typeof a.observed[k] !== 'string')) at('analysis.observed');
    if (!isStrs(a.lessons, 1, 6, 400)) at('analysis.lessons');
    if (!isStrs(a.inappropriate_for, 1, 5, 300)) at('analysis.inappropriate_for');
    if (!['sparse', 'moderate', 'dense'].includes(a.complexity)) at('analysis.complexity');
    if (/\b(the (?:designer|artist) (?:intended|wanted|meant))\b/i.test(JSON.stringify(a))) at('analysis claims to know the maker\'s intent');
  }
  if (!isStrs(x.tags, 0, 30, 60)) at('tags');
  if (!Number.isInteger(x.version) || x.version < 1) at('version');
  return out;
}

/** Problems across a set: each record's, duplicate ids, links to records that do not exist. */
export function setProblems(records: readonly AnyRecord[]): string[] {
  const out: string[] = [];
  const ids = new Map<string, number>();
  for (const r of records) ids.set(r.id, (ids.get(r.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push(`duplicate id ${id} (${n})`);
  for (const r of records) {
    out.push(...recordProblems(r));
    const rel = (r as { related?: string[] }).related ?? [];
    for (const id of rel) if (!ids.has(id)) out.push(`${r.id}: related ${id} does not exist`);
  }
  // the same precedent twice from one collection
  const seen = new Map<string, string>();
  for (const r of records) {
    if (r.type !== 'precedent') continue;
    const k = `${r.source.api}#${r.source.record_id}`;
    if (seen.has(k)) out.push(`${r.id}: the same record as ${seen.get(k)}`);
    seen.set(k, r.id);
  }
  return out;
}
