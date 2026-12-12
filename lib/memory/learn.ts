// lib/memory/learn.ts
//
// From what happened in a product to what Socria now holds — as evidence, never as a verdict.
//
// A product sends SIGNALS: a direction chosen, a direction rejected with its reason, an output approved, a decision
// locked, an edit undone, a characteristic adjusted by hand, a critique in the person's words, a statement, an
// operational fact observed on the desktop. Each signal is validated, screened (lib/memory/sensitive.ts), read into a
// facet where it has one, and planned as evidence for one or more memories:
//
//   a choice inside a project is evidence about the PERSON, counted once per project (the context), and also, when
//   the choice was locked or approved, a DECISION for that project — which binds the project and says nothing yet
//   about the person;
//   work for a client or a brand is evidence about that brand, and never counts toward the person's own taste;
//   a rejection supports "avoids X" and opposes "likes X"; a revert only weakly opposes (an undo is often an
//   execution problem, not a dislike) and never creates an avoidance on its own;
//   an explicit memory is never rewritten by weaker evidence: opposing inference is kept beside it for the person to
//   review, and only their own words change it.
//
// Pure: callers pass the clock and an id source.

import { fingerprintNode, type MindNode } from '../mind/types';
import { mayWriteFacet, type ProductAdapter } from './adapters';
import { metaOf } from './classify';
import { FACETS, creativeFacetOf, sayPreference } from './creative';
import { addEvidence, confidenceOf, mayDemote, stageOf } from './evidence';
import { screen, type ScreenRefusal } from './sensitive';
import {
  PERSONAL, SENSITIVITY_RANK, STAGE_RANK, cleanRef, oneLine, persistenceOf, scopeKey,
  type Category, type Evidence, type EvidenceKind, type MemoryAttributes, type MemoryMeta, type Scope, type Sensitivity, type Stage,
} from './types';

export interface Signal {
  kind: EvidenceKind;
  /** words: the person's (a critique, a statement) or the product's own label for a thing (a direction's name) */
  text?: string;
  /** whose words `text` is. Only the person's words are trusted; a product's label may have come from a model. */
  words: 'person' | 'product';
  facet?: string;
  value?: string;
  polarity?: 'prefer' | 'avoid';
  specific?: string;
  /** where the product says it applies */
  scope?: 'person' | 'project' | 'brand';
  /** the person's reason, in their words */
  reason?: string;
  at: number;
  /** the artifact or direction it was about */
  ref?: string;
}

export interface SignalContext {
  product: string;
  projectRef: string | null;
  brandRef: string | null;
  sessionRef: string | null;
  /** sensitive memory allowed (settings) */
  sensitiveAllowed: boolean;
}

const MAX_SIGNALS = 24;
const SKEW_MS = 86_400_000;

const facetName = (f: unknown) => (typeof f === 'string' && /^[a-z][a-z-]{1,31}$/.test(f) ? f : undefined);

/** A home directory in a path is the person's account name; memory keeps the shape of the path, not who it is. */
export function generalisePath(v: string): string {
  return v
    .replace(/^\/Users\/[^/]+/, '~')
    .replace(/^\/home\/[^/]+/, '~')
    .replace(/^[A-Za-z]:\\Users\\[^\\]+/, '~');
}

/** One signal from a request body, validated against the product's adapter. Null when it is not one. */
export function cleanSignal(raw: unknown, adapter: ProductAdapter, now: number): Signal | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const kind = typeof r.kind === 'string' ? adapter.signals[r.kind] : undefined;
  if (!kind) return null;
  const at = typeof r.at === 'number' && Number.isFinite(r.at) && Math.abs(r.at - now) < SKEW_MS ? r.at : now;
  const text = typeof r.text === 'string' ? oneLine(r.text, 400) : '';
  const facet = facetName(r.facet);
  const value = typeof r.value === 'string' ? oneLine(r.value, 80) : '';
  if (!text && !(facet && value)) return null;
  // A product with a closed list of facets may not send free text to be read into one (Stratus, on the desktop).
  if (adapter.writableFacets !== null && !(facet && value && mayWriteFacet(adapter, facet))) return null;
  const sig: Signal = {
    kind,
    words: r.words === 'person' ? 'person' : 'product',
    at,
    ...(text && adapter.writableFacets === null ? { text } : {}),
    ...(facet && value ? { facet, value: facet.includes('location') || facet.includes('folder') ? generalisePath(value) : value } : {}),
    ...(r.polarity === 'prefer' || r.polarity === 'avoid' ? { polarity: r.polarity } : {}),
    ...(typeof r.specific === 'string' && r.specific.trim() ? { specific: oneLine(r.specific, 60) } : {}),
    ...(r.scope === 'person' || r.scope === 'project' || r.scope === 'brand' ? { scope: r.scope } : {}),
    ...(typeof r.reason === 'string' && r.reason.trim() ? { reason: oneLine(r.reason, 200) } : {}),
    ...(cleanRef(r.ref) ? { ref: cleanRef(r.ref)! } : {}),
  };
  return sig;
}

export function cleanSignals(raw: unknown, adapter: ProductAdapter, now: number): Signal[] {
  return Array.isArray(raw) ? raw.slice(0, MAX_SIGNALS).map((s) => cleanSignal(s, adapter, now)).filter((s): s is Signal => !!s) : [];
}

// ── planning ────────────────────────────────────────────────────────

/** One memory a signal speaks to. */
export interface Target {
  scope: Scope;
  category: Category;
  facet: string;
  value: string;
  polarity: 'prefer' | 'avoid';
  specific?: string;
  /** a decision for a project or brand (stage from the strongest act), rather than a reading of the person */
  decision: boolean;
  sensitivity: Sensitivity;
}

export interface Planned {
  target: Target;
  evidence: Evidence;
  /** create the memory if it does not exist (a weak signal only adds to memories that already exist) */
  create: boolean;
  /** the person's reason, kept with the memory */
  reason?: string;
}

export interface PlanResult {
  planned: Planned[];
  refused: { kind: EvidenceKind; reason: ScreenRefusal | 'no-facet' | 'no-scope' }[];
}

/** Kinds strong enough to make a memory exist, rather than only add to one. */
const CREATES: ReadonlySet<EvidenceKind> = new Set(['explicit', 'confirmed', 'corrected', 'stated', 'locked', 'approved', 'critique', 'rejected', 'selected', 'observed']);
/** Kinds that make a project decision, not only a reading of the person. */
const DECIDES: ReadonlySet<EvidenceKind> = new Set(['locked', 'approved', 'explicit', 'stated']);
/** Kinds whose meaning is "no" (the reading's polarity is turned around). */
const NEGATIVE: ReadonlySet<EvidenceKind> = new Set(['rejected', 'reverted']);

const CREATIVE = new Set<string>(FACETS);

export function planSignals(signals: readonly Signal[], ctx: SignalContext, adapter: ProductAdapter): PlanResult {
  const planned: Planned[] = [];
  const refused: PlanResult['refused'] = [];
  for (const sig of signals) {
    // what it is about
    const trusted = sig.words === 'person';
    // Every piece of words is screened before anything is read from it: a secret, an instruction aimed at Socria, a
    // sensitive matter nobody asked to keep — any of them and the whole signal is dropped, not partly kept.
    let blocked: ScreenRefusal | null = null;
    let sensitivity: Sensitivity = 'normal';
    const screened: Partial<Record<'text' | 'value' | 'reason', string>> = {};
    for (const field of ['text', 'value', 'reason'] as const) {
      const words = sig[field];
      if (!words) continue;
      const v = screen({ text: words, trusted, explicit: sig.kind === 'explicit', strictThirdParty: adapter.strictThirdParty, sensitiveAllowed: ctx.sensitiveAllowed });
      if (!v.ok) {
        blocked = v.reason;
        break;
      }
      screened[field] = v.text;
      if (SENSITIVITY_RANK[v.sensitivity] > SENSITIVITY_RANK[sensitivity]) sensitivity = v.sensitivity;
    }
    if (blocked) {
      refused.push({ kind: sig.kind, reason: blocked });
      continue;
    }
    let facet = sig.facet;
    let value = screened.value ?? sig.value;
    let polarity = sig.polarity;
    let specific = sig.specific;
    const text = screened.text ?? sig.text;
    const reasonWords = screened.reason ?? sig.reason;
    if (!facet || !value) {
      const reading = text ? creativeFacetOf(text) : null;
      if (!reading) {
        refused.push({ kind: sig.kind, reason: 'no-facet' });
        continue;
      }
      facet = reading.facet;
      value = reading.value;
      polarity = polarity ?? reading.polarity;
      specific = specific ?? reading.specific;
    }
    if (!mayWriteFacet(adapter, facet)) {
      refused.push({ kind: sig.kind, reason: 'no-facet' });
      continue;
    }
    polarity = polarity ?? 'prefer';
    // A rejection of "X" is a "no" to X: support for avoiding it. (A rejected "avoid X" would be a "yes" to X.)
    const no = NEGATIVE.has(sig.kind);
    const effective: 'prefer' | 'avoid' = no ? (polarity === 'prefer' ? 'avoid' : 'prefer') : polarity;
    const category: Category = CREATIVE.has(facet) ? 'creative' : adapter.defaultCategory;
    const context = ctx.projectRef ?? ctx.sessionRef ?? undefined;
    const client = !!ctx.brandRef;
    const note = reasonWords ?? (trusted && text && (sig.kind === 'critique' || sig.kind === 'stated') ? oneLine(text, 200) : undefined);
    const base: Omit<Evidence, 'polarity'> = {
      kind: sig.kind,
      at: sig.at,
      product: ctx.product,
      ...(context ? { context } : {}),
      ...(client ? { client: true } : {}),
      ...(note ? { note } : {}),
      ...(sig.ref ? { ref: sig.ref } : {}),
    };
    const want = sig.scope ?? (adapter.defaultScope === 'personal' ? 'person' : 'project');

    // 1. the decision for this project or brand, when the act decided something
    const decidesHere = DECIDES.has(sig.kind) && !no;
    if ((want === 'project' || want === 'brand' || (decidesHere && sig.kind === 'locked')) && (ctx.projectRef || ctx.brandRef)) {
      const scope: Scope | null =
        want === 'brand' && ctx.brandRef ? { kind: 'brand', ref: ctx.brandRef } : ctx.projectRef ? { kind: 'project', ref: ctx.projectRef } : null;
      if (scope) {
        planned.push({
          target: { scope, category, facet, value, polarity: effective, ...(specific ? { specific } : {}), decision: true, sensitivity },
          evidence: { ...base, polarity: 1 },
          create: CREATES.has(sig.kind),
          ...(reasonWords ? { reason: reasonWords } : {}),
        });
      }
    } else if ((want === 'project' || want === 'brand') && !ctx.projectRef && !ctx.brandRef) {
      refused.push({ kind: sig.kind, reason: 'no-scope' });
      continue;
    }

    // 2. what it says about the person: one context's worth of evidence (client work kept apart by the flag)
    if (want === 'person' || want === 'project') {
      const personal: Target = { scope: PERSONAL, category, facet, value, polarity: effective, decision: false, sensitivity };
      // A specific face or colour is never generalised to the person (lib/memory/creative.ts rule 5).
      planned.push({
        target: personal,
        evidence: { ...base, polarity: 1 },
        // a revert or an adjustment never makes a reading of the person exist on its own
        create: CREATES.has(sig.kind) && sig.kind !== 'reverted' && !(sig.kind === 'adjusted'),
        ...(reasonWords && want === 'person' ? { reason: reasonWords } : {}),
      });
      // and it speaks against the opposite reading, if one exists
      planned.push({
        target: { ...personal, polarity: effective === 'prefer' ? 'avoid' : 'prefer' },
        evidence: { ...base, polarity: -1 },
        create: false,
      });
    }
  }
  return { planned, refused };
}

// ── applying ────────────────────────────────────────────────────────

/** The key two memories share when they are the same claim in the same place. */
export function targetKey(t: Pick<Target, 'scope' | 'facet' | 'value' | 'polarity'>): string {
  return `${scopeKey(t.scope)}|${t.facet}|${t.value.toLowerCase().replace(/\s+/g, ' ').trim()}|${t.polarity}`;
}

/**
 * The tombstone a forgotten memory leaves for what it MEANT (its scope, facet, value and polarity), beside the Mind
 * Graph's fingerprint of its words: learning that would make the same claim again, under any wording, is refused.
 */
export function memoryStone(key: string): string {
  return `m:${key}`;
}

export function keyOfNode(n: MindNode): string | null {
  const m = metaOf(n);
  const a = m.attributes;
  if (!a.facet || !a.value) return null;
  return targetKey({ scope: m.scope, facet: a.facet, value: String(a.value), polarity: a.polarity === 'avoid' ? 'avoid' : 'prefer' });
}

function statusOf(stage: Stage, changed: boolean): MindNode['status'] {
  if (changed) return 'superseded';
  if (STAGE_RANK[stage] >= STAGE_RANK.established) return 'active';
  if (stage === 'developing') return 'tentative';
  return 'uncertain';
}

/** A decision's stage: what the strongest act behind it was. */
function decisionStage(evidence: readonly Evidence[]): Stage {
  const kinds = new Set(evidence.filter((e) => e.polarity > 0).map((e) => e.kind));
  if (kinds.has('explicit') || kinds.has('locked') || kinds.has('confirmed') || kinds.has('corrected') || kinds.has('stated')) return 'explicit';
  if (kinds.has('approved') || kinds.has('selected') || kinds.has('critique')) return 'established';
  return 'developing';
}

function wordsOf(t: Target): { label: string; content: string } {
  const said = sayPreference({ facet: t.facet, value: t.value, polarity: t.polarity });
  if (t.decision) {
    const what = `${t.polarity === 'avoid' ? 'No ' : ''}${t.value}${t.specific ? ` (${t.specific})` : ''}`;
    return {
      label: oneLine(`${what.charAt(0).toUpperCase()}${what.slice(1)} — ${t.facet}`, 80),
      content: oneLine(`Decided for this ${t.scope.kind === 'brand' ? 'brand' : 'project'}: ${t.polarity === 'avoid' ? 'avoid ' : ''}${t.value}${t.specific ? ` (${t.specific})` : ''}.`, 240),
    };
  }
  const label = said.charAt(0).toUpperCase() + said.slice(1);
  return { label: oneLine(label, 80), content: oneLine(`${label}.`, 240) };
}

/**
 * Recompute what a memory's evidence supports, respecting what the person said. Returns the node unchanged when
 * nothing moved.
 */
export function restage(n: MindNode, now: number): MindNode {
  const m = metaOf(n);
  const evidence = m.evidence;
  let stage: Stage;
  let changed = false;
  if (m.scope.kind === 'project' || m.scope.kind === 'brand') stage = decisionStage(evidence);
  else {
    const reading = stageOf(evidence, now);
    stage = reading.stage;
    changed = reading.changed;
  }
  const said = m.explicitness === 'explicit' || m.explicitness === 'confirmed';
  // the person's own words are never demoted by anything but the person's own words
  const byPerson = evidence.some((e) => e.polarity < 0 && (e.kind === 'explicit' || e.kind === 'corrected' || e.kind === 'confirmed'));
  if (said && !byPerson) {
    stage = 'explicit';
    changed = false;
  } else if (!mayDemote(m.stage, stage, byPerson)) {
    stage = m.stage;
    changed = false;
  }
  const confidence = said && !byPerson ? Math.max(0.9, confidenceOf(evidence, now)) : confidenceOf(evidence, now);
  const status = statusOf(stage, changed);
  if (stage === m.stage && status === n.status && Math.abs(confidence - n.confidence) < 1e-6) return n;
  return {
    ...n,
    status,
    confidence,
    updatedAt: now,
    meta: { ...(n.meta ?? {}), stage, persistence: persistenceOf(m.scope, stage) },
  };
}

export interface ApplyResult {
  nodes: MindNode[];
  created: MindNode[];
  changed: MindNode[];
}

/**
 * Apply planned evidence to an owner's memories. `nodes` are the owner's current nodes; returns them with changes
 * applied and lists what was created and changed (for the version history and the audit).
 */
export function applyPlanned(
  nodes: readonly MindNode[],
  planned: readonly Planned[],
  opts: {
    now: number;
    nextId: () => string;
    product: string;
    sourceRef?: string | null;
    /** what the owner has had Socria forget: never created again from learning (lib/memory/store.ts tombstonesOf) */
    forgotten?: ReadonlySet<string>;
  }
): ApplyResult {
  const byKey = new Map<string, MindNode>();
  for (const n of nodes) {
    const k = keyOfNode(n);
    if (k && !n.meta?.deletedAt) byKey.set(k, n);
  }
  const out = new Map(nodes.map((n) => [n.id, n]));
  const created: MindNode[] = [];
  const changedIds = new Set<string>();
  for (const p of planned) {
    const key = targetKey(p.target);
    let node = byKey.get(key);
    if (!node) {
      if (!p.create) continue;
      const words = wordsOf(p.target);
      // FORGETTING HOLDS: a claim the person had Socria forget is not learned back, whatever the evidence
      if (opts.forgotten?.has(memoryStone(key)) || opts.forgotten?.has(fingerprintNode(p.target.decision ? 'Decision' : 'Preference', words.label))) continue;
      const attributes: MemoryAttributes = {
        facet: p.target.facet,
        value: p.target.value,
        polarity: p.target.polarity,
        ...(p.target.specific && p.target.decision ? { specific: p.target.specific } : {}),
        ...(p.reason ? { reason: p.reason } : {}),
        // a brand's memory points at the brand's own record, which stays authoritative — never copied here
        ...(p.target.scope.kind === 'brand' && p.target.scope.ref ? { authority: { kind: 'brand' as const, id: p.target.scope.ref, version: null } } : {}),
      };
      const meta: MemoryMeta = {
        category: p.target.category,
        scope: p.target.scope,
        stage: 'observation',
        persistence: persistenceOf(p.target.scope, 'observation'),
        sensitivity: p.target.sensitivity,
        products: ['*'],
        sourceProduct: opts.product,
        ...(opts.sourceRef ? { sourceRef: opts.sourceRef } : {}),
        explicitness: p.evidence.kind === 'explicit' ? 'explicit' : p.evidence.kind === 'stated' || p.evidence.kind === 'critique' ? 'stated' : 'observed',
        attributes,
        evidence: [],
        counterEvidence: [],
        approval: 'not-required',
        expiresAt: null,
        version: 1,
      };
      node = {
        id: opts.nextId(),
        type: p.target.decision ? 'Decision' : 'Preference',
        label: words.label,
        content: words.content,
        aliases: [],
        status: 'uncertain',
        confidence: 0.2,
        certainty: 0.5,
        importance: p.target.decision ? 0.6 : 0.4,
        activation: 0.2,
        seen: 1,
        private: false,
        provenance: [{ kind: p.evidence.kind === 'explicit' || p.evidence.kind === 'stated' ? 'stated' : 'inferred', surface: 'tool', at: opts.now }],
        createdAt: opts.now,
        updatedAt: opts.now,
        lastAccessed: opts.now,
        meta,
      };
      created.push(node);
      byKey.set(key, node);
    }
    const m = metaOf(node);
    const explicitHeld = m.explicitness === 'explicit' || m.explicitness === 'confirmed';
    const spoken = p.evidence.kind === 'explicit' || p.evidence.kind === 'corrected' || p.evidence.kind === 'confirmed';
    let meta: MemoryMeta;
    if (explicitHeld && p.evidence.polarity < 0 && !spoken) {
      // inference against something the person said: kept beside it, for them to review — never folded in
      meta = { ...(node.meta ?? {}), counterEvidence: addEvidence(m.counterEvidence, p.evidence) };
    } else {
      meta = { ...(node.meta ?? {}), evidence: addEvidence(m.evidence, p.evidence) };
      if (p.reason && !m.attributes.reason) meta.attributes = { ...m.attributes, reason: p.reason };
    }
    let next: MindNode = { ...node, meta, seen: node.seen + (p.evidence.polarity > 0 ? 1 : 0), updatedAt: opts.now };
    next = restage(next, opts.now);
    byKey.set(key, next);
    out.set(next.id, next);
    changedIds.add(next.id);
  }
  const createdIds = new Set(created.map((c) => c.id));
  const all = [...out.values()];
  return {
    nodes: all,
    created: all.filter((n) => createdIds.has(n.id)),
    changed: all.filter((n) => changedIds.has(n.id) && !createdIds.has(n.id)),
  };
}
