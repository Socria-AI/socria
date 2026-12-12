import 'server-only';
// lib/memory/service.ts
//
// Socria Memory, version 1: the one interface every product uses to read and change memory.
//
//   getContext       what memory says for this request (policy first, then ranking, then assembly)
//   recordSignals    learn from what happened in a product (evidence, never verdicts)
//   rememberExplicit keep something because the person asked
//   forget           delete memories and everything derived from them
//   correct          change a memory's words, scope or reach — the old version kept as history
//   list / exportAll the account page and the person's copy
//   runCommand       memory controls in plain words, performed, and reported as performed
//   org*             an organisation's shared knowledge: contributions, approval, protected rules
//   consolidate      the background pass
//
// Every function takes a Requester built on the server from the authenticated session (lib/memory/http.ts
// requesterFrom) — the person's id and organisation come from Clerk, never from a request body — and every function
// fails soft: memory unavailable is a request with no memory, never a broken product.

import { randomUUID } from 'node:crypto';
import { fingerprintNode, type MindNode } from '../mind/types';
import { loadNodes, upsertNodes, touchNodes } from '../mind/store';
import { adapterFor } from './adapters';
import { cacheGet, cachePut, forgetCached } from './cache';
import { assemble, scopeSaid, type UsedMemory } from './assemble';
import { categoryOfText, labelOfText, metaOf, recordOf } from './classify';
import { onlyCommands, parseCommands, type MemoryCommand } from './commands';
import { consolidate as consolidatePlan } from './consolidate';
import {
  FACETS, alreadyAnswered, creativeFacetOf, creativeMemoryLines, explorationPlan, quality,
  type CreativePreference, type ExplorationPlan,
} from './creative';
import { similarities } from './embed';
import { addEvidence } from './evidence';
import { memoryGate } from './gate';
import { applyPlanned, cleanSignals, keyOfNode, memoryStone, planSignals, restage } from './learn';
import { count, latencyBucket, sizeBucket } from './metrics';
import { eligible, isOrgAdmin, mayWrite, writeRefusalSaid, type WriteRefusal } from './policy';
import { rank, select, tokens, type Ranked } from './rank';
import { neutralise, refusalSaid, screen } from './sensitive';
import { applyPatch, bumped, cleanPatch, modeOfBits, productsOnPage, sharingAllowed, type MemorySettings, type SettingsPatch } from './settings';
import {
  audit, auditFor, linkedRefsFor, listLinks, markDeleted, orphansOf, purgeDerived, readMemorySettings, removeNodes, saveVersions,
  tombstonesOf, unfinishedDeletions, versionsOf, writeMemorySettings, type AuditEntry,
} from './store';
import {
  ANY_PRODUCT, CATEGORIES, PERSONAL, STAGE_RANK, cleanRef, isKnownCategory, isOrgOwner, oneLine, orgOwner, persistenceOf,
  productName,
  type Category, type MemoryContext, type MemoryMeta, type MemoryMode, type MemoryRecord, type ProductId, type Scope,
} from './types';

export const MEMORY_API_VERSION = 1;

/** Who is asking. Built on the server from the session; nothing here is ever read from a request body. */
export interface Requester {
  userId: string;
  orgId: string | null;
  orgRole: string | null;
}

// ── a small cache, keyed by what can change the answer (lib/memory/cache.ts) ──

export { forgetCached };
function hashOf(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/**
 * Note that memory changed outside this service (the Mind Graph's own routes deleting or editing a node): bumps the
 * settings' rev so no process serves a cached answer that still includes it.
 */
export async function noteMemoryChanged(userId: string): Promise<void> {
  forgetCached(userId);
  await writeMemorySettings(userId, (cur) => bumped(cur, Date.now()));
}

// ── records ─────────────────────────────────────────────────────────

function recordsOf(owner: string, nodes: readonly MindNode[]): (MemoryRecord & { deletedAt: number | null })[] {
  return nodes.map((n) => ({ ...recordOf(owner, n), deletedAt: n.meta?.deletedAt ?? null }));
}

function recordText(r: MemoryRecord): string {
  const a = r.attributes;
  return [r.label, r.content, a.facet, a.value, a.specific].filter(Boolean).join(' ');
}

/** Memories a person's words point at ("my serif preference", "the export folder"). Best matches first. */
export function findMatches<T extends MemoryRecord>(records: readonly T[], query: string, limit = 20): T[] {
  const q = [...new Set(tokens(query))];
  const facet = creativeFacetOf(query);
  const scored: { r: T; s: number }[] = [];
  for (const r of records) {
    let s = 0;
    if (q.length) {
      const t = new Set(tokens(recordText(r)));
      s = q.filter((x) => t.has(x)).length / q.length;
    }
    if (facet && r.attributes.facet === facet.facet && String(r.attributes.value ?? '').toLowerCase() === facet.value) s = Math.max(s, 0.95);
    if (r.label.toLowerCase() === query.toLowerCase().trim()) s = 1;
    if (s >= 0.6) scored.push({ r, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.r);
}

// ── getContext ──────────────────────────────────────────────────────

export interface ContextRequest {
  product: ProductId;
  intent?: string;
  projectRef?: string | null;
  brandRef?: string | null;
  sessionRef?: string | null;
  /** a narrower mode for this one request ('no-retrieve', 'off', …) */
  mode?: MemoryMode | null;
  incognito?: boolean;
  /** what the person asked for, in their words */
  query: string;
  /** Palette: how many directions are about to be made, and a seed that varies which draw on memory */
  directions?: number;
  seed?: number;
  /**
   * Only memories another product learned. For a product whose own memory is already in its prompt by its own path —
   * Logos and Core 4 recall the Mind Graph themselves (lib/mind/pipeline.ts) — so nothing is said twice.
   */
  fromOtherProducts?: boolean;
  /** memories already in the prompt by another path (the Mind Graph's recalled nodes), not repeated */
  excludeIds?: string[];
}

export interface ContextResult {
  /** false: memory could not be read; the product goes on without it */
  ok: boolean;
  /** what memory was allowed to do for this request */
  mode: MemoryMode;
  /** the block for the model; '' when there is nothing */
  text: string;
  used: UsedMemory[];
  creative?: {
    plan: ExplorationPlan;
    lines: string;
    answered: { facet: string; answer: string }[];
  };
  /**
   * For a product with a closed list of facets (Stratus, on the desktop): the memories in those facets as data, so it
   * can offer a remembered default — an export folder, a naming convention — without reading prose. Every item needs
   * the person's confirmation before anything is done with it: a remembered approval is history, never consent.
   */
  structured?: StructuredMemory[];
  /** Memory never authorises an action, in any product. Said in every answer so no client has to infer it. */
  authorizes: false;
  /** why there is no memory, when there is none: 'off', 'unavailable', 'nothing' */
  reason?: string;
}

export interface StructuredMemory {
  id: string;
  facet: string;
  value: string;
  polarity: 'prefer' | 'avoid';
  stage: string;
  confidence: number;
  /** where it applies: 'personal', 'project', 'brand', 'org', 'session' */
  scope: string;
  requiresConfirmation: true;
}

const EMPTY = (mode: MemoryMode, reason: string, ok = true): ContextResult => ({ ok, mode, text: '', used: [], authorizes: false, reason });

/** A closed-facet product's memories as data (see ContextResult.structured). */
export function structuredOf(chosen: readonly Ranked[], facets: readonly string[]): StructuredMemory[] {
  return chosen
    .filter((r) => !!r.rec.attributes.facet && facets.includes(r.rec.attributes.facet) && r.rec.attributes.value !== undefined)
    .map((r) => ({
      id: r.rec.id,
      facet: r.rec.attributes.facet!,
      value: String(r.rec.attributes.value),
      polarity: r.rec.attributes.polarity === 'avoid' ? ('avoid' as const) : ('prefer' as const),
      stage: r.rec.stage,
      confidence: Math.round(r.rec.confidence * 100) / 100,
      scope: r.rec.scope.kind,
      requiresConfirmation: true as const,
    }));
}

function creativeOf(r: Ranked): CreativePreference | null {
  const a = r.rec.attributes;
  if (!a.facet || !a.value || !(FACETS as readonly string[]).includes(a.facet)) return null;
  const scope = r.rec.scope.kind === 'personal' ? 'personal' : r.rec.scope.kind === 'brand' ? 'brand' : r.rec.scope.kind === 'org' ? 'org' : 'project';
  const contexts = new Set(r.rec.evidence.filter((e) => e.polarity > 0 && !e.client && e.context).map((e) => e.context)).size;
  return {
    id: r.rec.id,
    label: r.rec.label,
    facet: a.facet,
    value: String(a.value),
    polarity: a.polarity === 'avoid' ? 'avoid' : 'prefer',
    stage: r.rec.stage,
    confidence: r.rec.confidence,
    scope,
    ...(a.specific ? { specific: String(a.specific) } : {}),
    ...(a.reason ? { reason: String(a.reason) } : {}),
    ...(a.protected === true && isOrgOwner(r.rec.owner) ? { protected: true } : {}),
    // an organisation's rule travels in its own words (rendered through neutralise in creativeMemoryLines)
    ...(scope === 'org' && r.rec.content ? { words: r.rec.content } : {}),
    contexts,
  };
}

/**
 * `preloaded`: server-side callers that have just read the person's memory rows (Logos's recall) pass them, so a turn
 * reads them once. Never taken from a request.
 */
export async function getContext(who: Requester, req: ContextRequest, preloaded?: { nodes: readonly MindNode[] }): Promise<ContextResult> {
  const started = Date.now();
  const now = started;
  const product = req.product;
  const adapter = adapterFor(product);
  try {
    const gate = await memoryGate(who.userId, product, {
      projectRef: req.projectRef,
      sessionRef: req.sessionRef,
      requested: req.mode ?? null,
      incognito: req.incognito,
    });
    if (!gate.ok) {
      count([`retrieve:${product}:unavailable`]);
      return EMPTY('off', 'unavailable', false);
    }
    const mode = modeOfBits(gate.bits);
    // Protected organisation rules apply even with the person's memory off; nothing else does.
    if (!gate.bits.use && !who.orgId) {
      count([`retrieve:${product}:off`]);
      return EMPTY(mode, 'off');
    }
    const query = oneLine(req.query, 4000);
    const key = [
      who.userId, gate.settings.rev, product, req.intent ?? '', req.projectRef ?? '', req.brandRef ?? '', req.sessionRef ?? '',
      who.orgId ?? '', who.orgRole ?? '', mode, req.directions ?? '', req.seed ?? '', hashOf(query),
      req.fromOtherProducts ? 'elsewhere' : '', hashOf((req.excludeIds ?? []).join(',')),
    ].join('|');
    // An organisation's memory is changed by its admins from other sessions; it is never served from a cache.
    const cacheable = !who.orgId;
    const hit = cacheable ? cacheGet<ContextResult>(key, now) : null;
    if (hit) {
      count([`retrieve:${product}:cached`]);
      return hit;
    }

    const linkedRefs = req.projectRef ? await linkedRefsFor(who.userId, req.projectRef) : [];
    const ctx: MemoryContext = {
      userId: who.userId,
      orgId: who.orgId,
      orgRole: who.orgRole,
      product,
      intent: req.intent,
      projectRef: req.projectRef ?? null,
      linkedRefs,
      brandRef: req.brandRef ?? null,
      sessionRef: req.sessionRef ?? null,
      mode,
    };
    const [mine, theirs] = await Promise.all([
      gate.bits.use ? (preloaded ? Promise.resolve([...preloaded.nodes]) : loadNodes(who.userId)) : Promise.resolve([] as MindNode[]),
      who.orgId ? loadNodes(orgOwner(who.orgId)).catch(() => [] as MindNode[]) : Promise.resolve([] as MindNode[]),
    ]);
    const exclude = new Set(req.excludeIds ?? []);
    const elsewhereOnly = (r: MemoryRecord) =>
      !req.fromOtherProducts || (r.sourceProduct !== product && r.sourceProduct !== 'account' && r.sourceProduct !== 'import');
    const candidates = [...recordsOf(who.userId, mine), ...(who.orgId ? recordsOf(orgOwner(who.orgId), theirs) : [])].filter(
      (r) => !exclude.has(r.id) && elsewhereOnly(r)
    );
    const allowed = candidates.filter((r) => eligible(r, ctx, gate.settings, gate.bits, now).ok);
    if (!allowed.length) {
      const empty = EMPTY(mode, 'nothing');
      if (cacheable) cachePut(key, empty, now);
      count([`retrieve:${product}:empty`]);
      return empty;
    }

    const semantic = new Map<string, number>();
    for (const [owner, group] of groupByOwner(allowed)) {
      for (const [id, s] of await similarities(owner, group, query, now)) semantic.set(id, s);
    }
    const ranked = rank({ records: allowed, ctx, adapter, query, now, semantic });

    let creative: ContextResult['creative'];
    let generic = ranked;
    const used: UsedMemory[] = [];
    if (product === 'palette') {
      const prefs: { pref: CreativePreference; r: Ranked }[] = [];
      for (const r of ranked) {
        const p = creativeOf(r);
        if (p) prefs.push({ pref: p, r });
      }
      // the strongest few dozen; the plan decides what each direction may do with them
      prefs.sort((a, b) => b.r.score - a.r.score);
      const top = prefs.slice(0, 40);
      const plan = explorationPlan(top.map((x) => x.pref), query, {
        directions: Math.max(1, Math.min(12, req.directions ?? 1)),
        mode: !gate.bits.use ? 'off' : gate.bits.history ? 'on' : 'no-history',
        seed: Number.isFinite(req.seed) ? Math.floor(req.seed!) : 0,
      });
      const authority = top.map((x) => x.r.rec.attributes.authority).find(Boolean);
      const lines = creativeMemoryLines(plan, {
        authority: authority ? `${authority.kind === 'design-system' ? 'design system' : authority.kind} ${authority.id}${authority.version ? ` v${authority.version}` : ''}` : null,
      });
      creative = { plan, lines, answered: alreadyAnswered(top.map((x) => x.pref)) };
      const byId = new Map(top.map((x) => [x.pref.id, x.r]));
      const role = (list: CreativePreference[], tag: string) => {
        for (const p of list) {
          const r = byId.get(p.id);
          if (r) used.push({ id: p.id, label: r.rec.label, scope: scopeSaid(r, ctx), product: productName(r.rec.sourceProduct), why: [tag, ...r.why], precedence: r.precedence });
        }
      };
      role(plan.honour, 'honoured in every direction');
      role(plan.inform, 'may inform some directions — others explore beyond it');
      role(plan.offer, 'offered as one option, not assumed');
      role(plan.avoid, 'respected as something you avoid');
      for (const o of plan.overridden) {
        const r = byId.get(o.pref.id);
        if (r) used.push({ id: o.pref.id, label: r.rec.label, scope: 'set aside', product: productName(r.rec.sourceProduct), why: [`set aside: ${o.by}`], precedence: r.precedence });
      }
      const creativeIds = new Set(prefs.map((x) => x.pref.id));
      generic = ranked.filter((r) => !creativeIds.has(r.rec.id));
    }

    const chosen = select(generic, adapter.budget);
    const assembled = assemble(chosen, ctx);
    const text = [creative?.lines ?? '', assembled.text].filter(Boolean).join('\n\n');
    const structured = adapter.writableFacets ? structuredOf(chosen, adapter.writableFacets) : undefined;
    const result: ContextResult = { ok: true, mode, text, used: [...used, ...assembled.used], ...(creative ? { creative } : {}), ...(structured ? { structured } : {}), authorizes: false };
    if (cacheable) cachePut(key, result, now);

    // recall strengthens memory; best-effort, never awaited on the hot path
    const mineById = new Map(mine.map((n) => [n.id, n]));
    const touchedMine = result.used.filter((u) => mineById.has(u.id)).map((u) => ({ id: u.id, activation: mineById.get(u.id)!.activation, lastAccessed: now }));
    if (touchedMine.length) void touchNodes(who.userId, touchedMine);
    const orgUsed = result.used.filter((u) => theirs.some((n) => n.id === u.id)).length;
    if (orgUsed && who.orgId) void audit(orgOwner(who.orgId), [{ actor: who.userId, action: 'org-read', product, detail: { n: orgUsed } }], now);
    count([`retrieve:${product}:hit`, `used:${product}:${sizeBucket(result.used.length)}`, `latency:${product}:${latencyBucket(Date.now() - started)}`]);
    return result;
  } catch (e) {
    console.error('[socria/memory] context failed; this request has no memory', e instanceof Error ? e.message : 'unknown');
    count([`retrieve:${product}:error`]);
    return EMPTY('off', 'unavailable', false);
  }
}

function groupByOwner<T extends MemoryRecord>(records: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of records) {
    const g = out.get(r.owner) ?? [];
    g.push(r);
    out.set(r.owner, g);
  }
  return out;
}

// ── learning ────────────────────────────────────────────────────────

export interface SignalsRequest {
  product: ProductId;
  projectRef?: string | null;
  brandRef?: string | null;
  sessionRef?: string | null;
  mode?: MemoryMode | null;
  incognito?: boolean;
  signals: unknown;
}

export interface SignalsResult {
  ok: boolean;
  created: number;
  updated: number;
  refused: { kind: string; reason: string }[];
  /**
   * The signals' `ref`s whose evidence memory now holds (a product's own record of what it taught — Palette's kept
   * entries — so it can stop sending what memory already carries, and take back exactly that evidence later).
   */
  held: string[];
  /** set when nothing could be learned at all, and why */
  reason?: 'not-learning' | 'unavailable' | 'nothing';
}

const nextIdFor = (now: number) => {
  let n = 0;
  return () => `m_${now.toString(36)}_s${(n++).toString(36)}_${randomUUID().slice(0, 6)}`;
};

export async function recordSignals(who: Requester, req: SignalsRequest): Promise<SignalsResult> {
  const now = Date.now();
  const adapter = adapterFor(req.product);
  try {
    const gate = await memoryGate(who.userId, req.product, {
      projectRef: req.projectRef,
      sessionRef: req.sessionRef,
      requested: req.mode ?? null,
      incognito: req.incognito,
    });
    if (!gate.ok) return { ok: false, created: 0, updated: 0, refused: [], held: [], reason: 'unavailable' };
    if (!gate.bits.learn) return { ok: true, created: 0, updated: 0, refused: [], held: [], reason: 'not-learning' };
    const signals = cleanSignals(req.signals, adapter, now);
    if (!signals.length) return { ok: true, created: 0, updated: 0, refused: [], held: [], reason: 'nothing' };
    const { planned, refused } = planSignals(
      signals,
      { product: req.product, projectRef: req.projectRef ?? null, brandRef: req.brandRef ?? null, sessionRef: req.sessionRef ?? null, sensitiveAllowed: gate.settings.sensitive },
      adapter
    );
    // the person's switches, per target: a category switched off is not learned into
    const ctx = ctxFor(who, req.product, req);
    const allowed = planned.filter((p) => mayWrite({ owner: who.userId, scope: p.target.scope, category: p.target.category, sensitivity: p.target.sensitivity, explicit: false }, ctx, gate.settings, gate.bits).ok);
    if (!allowed.length) {
      count([`learn:${req.product}:none`]);
      return { ok: true, created: 0, updated: 0, refused, held: [], reason: 'nothing' };
    }
    const [nodes, forgotten] = await Promise.all([loadNodes(who.userId), tombstonesOf(who.userId)]);
    // what they had Socria forget could not be read: learn nothing, rather than risk bringing a deleted memory back
    if (!forgotten) return { ok: false, created: 0, updated: 0, refused, held: [], reason: 'unavailable' };
    const applied = applyPlanned(nodes, allowed, { now, nextId: nextIdFor(now), product: req.product, sourceRef: req.sessionRef ?? req.projectRef ?? null, forgotten });
    const writes = [...applied.created, ...applied.changed];
    const ok = await upsertNodes(who.userId, writes);
    if (ok) {
      void audit(who.userId, [{ actor: who.userId, action: 'learn', product: req.product, detail: { created: applied.created.length, updated: applied.changed.length, refused: refused.length } }], now);
      forgetCached(who.userId);
    }
    count([`learn:${req.product}:${ok ? 'ok' : 'failed'}`, ...(refused.length ? [`learn:${req.product}:refused`] : [])]);
    // which of this request's refs memory now holds evidence from (a ref whose evidence was a duplicate of what was
    // already there is not held: the product keeps it as its own)
    const sent = new Set(signals.map((x) => x.ref).filter((r): r is string => !!r));
    const held = ok ? [...new Set(writes.flatMap((n) => metaOf(n).evidence.map((e) => e.ref ?? '')).filter((r) => sent.has(r)))] : [];
    return { ok, created: ok ? applied.created.length : 0, updated: ok ? applied.changed.length : 0, refused, held };
  } catch (e) {
    console.error('[socria/memory] signals failed; nothing was learned', e instanceof Error ? e.message : 'unknown');
    return { ok: false, created: 0, updated: 0, refused: [], held: [], reason: 'unavailable' };
  }
}

function ctxFor(who: Requester, product: ProductId, r: { projectRef?: string | null; brandRef?: string | null; sessionRef?: string | null }): MemoryContext {
  return {
    userId: who.userId,
    orgId: who.orgId,
    orgRole: who.orgRole,
    product,
    projectRef: r.projectRef ?? null,
    brandRef: r.brandRef ?? null,
    sessionRef: r.sessionRef ?? null,
  };
}

// ── remembering on request ──────────────────────────────────────────

export interface RememberRequest {
  product: ProductId;
  text: string;
  target: 'person' | 'project' | 'org';
  projectRef?: string | null;
  brandRef?: string | null;
  sessionRef?: string | null;
  category?: Category | null;
  /** products that may use it; omitted, every product */
  products?: string[] | null;
  /** an organisation admin marking a rule protected */
  protected?: boolean;
  incognito?: boolean;
  mode?: MemoryMode | null;
}

export interface RememberResult {
  ok: boolean;
  said: string;
  memory?: MemoryRecord;
  /** pending an admin's approval (organisation contributions from members) */
  pending?: boolean;
}

const PREFERENCE_WORDS = /\b(?:prefer|like|love|hate|dislike|want|always|never|rather|favou?rite|avoid|enjoy)\b/i;
const GOAL_WORDS = /\b(?:goal|aim(?:ing)?|plan(?:ning)? to|want to|trying to|studying for|working towards?|deadline|by (?:next|the end of))\b/i;
const DECISION_WORDS = /\b(?:decided|we(?:'ll| will) use|we use|the rule is|must always|must never|standard is)\b/i;

function typeOfText(text: string, org: boolean): string {
  if (creativeFacetOf(text) || PREFERENCE_WORDS.test(text)) return 'Preference';
  if (DECISION_WORDS.test(text)) return 'Decision';
  if (GOAL_WORDS.test(text)) return 'Goal';
  return org ? 'Concept' : 'Experience';
}

export async function rememberExplicit(who: Requester, req: RememberRequest): Promise<RememberResult> {
  const now = Date.now();
  const adapter = adapterFor(req.product);
  try {
    const text = oneLine(req.text, 600);
    if (text.length < 3) return { ok: false, said: 'There was nothing to remember.' };
    const gate = await memoryGate(who.userId, req.product, { projectRef: req.projectRef, sessionRef: req.sessionRef, requested: req.mode ?? null, incognito: req.incognito });
    if (!gate.ok) return { ok: false, said: 'Memory is unavailable right now, so nothing was kept.' };
    const verdict = screen({ text, trusted: true, explicit: true, strictThirdParty: adapter.strictThirdParty, sensitiveAllowed: gate.settings.sensitive });
    if (!verdict.ok) return { ok: false, said: `Not kept. ${refusalSaid(verdict.reason)}` };

    const org = req.target === 'org';
    if (org && !who.orgId) return { ok: false, said: 'You are not working inside an organisation, so there is no shared memory to add to.' };
    const owner = org ? orgOwner(who.orgId!) : who.userId;
    const scope: Scope =
      req.target === 'project'
        ? req.brandRef && !req.projectRef
          ? { kind: 'brand', ref: req.brandRef }
          : req.projectRef
            ? { kind: 'project', ref: req.projectRef }
            : PERSONAL
        : org
          ? req.brandRef
            ? { kind: 'brand', ref: req.brandRef }
            : { kind: 'org', ref: who.orgId! }
          : PERSONAL;
    if (req.target === 'project' && scope.kind === 'personal') return { ok: false, said: 'This is not inside a project, so it could not be kept for one. Nothing was saved.' };
    const category: Category = req.category && isKnownCategory(req.category) ? req.category : org ? 'organizational' : categoryOfText(verdict.text);
    const ctx = ctxFor(who, req.product, req);
    const may = mayWrite({ owner, scope, category, sensitivity: verdict.sensitivity, explicit: true }, ctx, gate.settings, gate.bits, { temporary: req.incognito });
    if (!may.ok) return { ok: false, said: writeRefusalSaid(may.why) };
    if (org && req.protected && !isOrgAdmin(who.orgRole)) return { ok: false, said: 'Only an organisation admin can make a rule protected. Nothing was saved.' };

    const nodes = await loadNodes(owner);
    const facet = creativeFacetOf(verdict.text);
    const products = req.products?.length ? [...new Set(req.products.filter((p) => p === ANY_PRODUCT || /^[a-z][a-z0-9-]{1,23}$/.test(p)))] : [ANY_PRODUCT];
    const explicitEvidence = { kind: 'explicit' as const, at: now, product: req.product, polarity: 1 as const, ...(scope.kind !== 'personal' && scope.ref ? { context: scope.ref } : {}) };

    // the same thing said again is the same memory, strengthened — not a second copy
    const same = nodes.find((n) => {
      if (n.private || n.type === 'Project') return false;
      const m = metaOf(n);
      if (m.scope.kind !== scope.kind || (m.scope.ref ?? '') !== (scope.ref ?? '')) return false;
      if (n.content.toLowerCase() === verdict.text.toLowerCase()) return true;
      const a = m.attributes;
      return !!facet && a.facet === facet.facet && String(a.value ?? '').toLowerCase() === facet.value && (a.polarity ?? 'prefer') === facet.polarity;
    });
    // a member saying again what the organisation already holds changes nothing: restating an approved rule must
    // not send it back to waiting (out of use) or rewrite it — only an admin changes organisation memory
    if (same && org && !isOrgAdmin(who.orgRole)) {
      const a = metaOf(same).approval;
      return a === 'pending'
        ? { ok: true, pending: true, said: `That is already waiting for an admin to approve it: “${neutralise(same.label)}”.` }
        : a === 'rejected'
          ? { ok: false, said: 'An admin decided against keeping that for the organisation. Nothing was changed.' }
          : { ok: true, said: `Your organisation already remembers this: “${neutralise(same.label)}”.` };
    }
    let node: MindNode;
    if (same) {
      const m = metaOf(same);
      await saveVersions(owner, [{ node: same, changedBy: who.userId, reason: 'corrected' }], now);
      node = restage(
        {
          ...same,
          content: verdict.text,
          status: 'active',
          updatedAt: now,
          provenance: [...same.provenance, { kind: 'stated' as const, surface: 'user' as const, at: now }].slice(-20),
          meta: { ...(same.meta ?? {}), explicitness: 'explicit', evidence: addEvidence(m.evidence, explicitEvidence), version: m.version + 1, approval: may.approval, sensitivity: verdict.sensitivity },
        },
        now
      );
    } else {
      const meta: MemoryMeta = {
        category,
        scope,
        stage: 'explicit',
        persistence: persistenceOf(scope, 'explicit'),
        sensitivity: verdict.sensitivity,
        // sensitive memory stays in the product it was told to (lib/memory/policy.ts)
        products: verdict.sensitivity === 'sensitive' ? [req.product] : products,
        sourceProduct: req.product,
        ...(req.sessionRef ? { sourceRef: req.sessionRef } : {}),
        explicitness: 'explicit',
        attributes: {
          ...(facet ? { facet: facet.facet, value: facet.value, polarity: facet.polarity, ...(facet.specific && scope.kind !== 'personal' ? { specific: facet.specific } : {}) } : {}),
          ...(org && req.protected && isOrgAdmin(who.orgRole) ? { protected: true } : {}),
          // a brand's memory points at the brand's own record, which stays authoritative — never copied here
          ...(scope.kind === 'brand' && scope.ref ? { authority: { kind: 'brand' as const, id: scope.ref, version: null } } : {}),
        },
        evidence: [explicitEvidence],
        counterEvidence: [],
        approval: may.approval,
        expiresAt: scope.kind === 'session' ? now + adapter.sessionTtlMs : null,
        version: 1,
        ...(org ? { authorId: who.userId } : {}),
      };
      node = {
        id: nextIdFor(now)(),
        type: typeOfText(verdict.text, org),
        label: labelOfText(verdict.text),
        content: verdict.text,
        aliases: [],
        status: 'active',
        confidence: 0.95,
        certainty: 0.9,
        importance: 0.6,
        activation: 0.5,
        seen: 1,
        private: false,
        provenance: [{ kind: 'stated', surface: 'user', at: now }],
        createdAt: now,
        updatedAt: now,
        lastAccessed: now,
        meta,
      };
    }
    const ok = await upsertNodes(owner, [node]);
    if (!ok) return { ok: false, said: 'Memory could not be saved just now. Nothing was kept.' };
    forgetCached(who.userId);
    void audit(owner, [{ actor: who.userId, action: 'remember', memoryId: node.id, product: req.product, detail: { scope: scope.kind, pending: may.approval === 'pending' } }], now);
    count([`remember:${req.product}:${scope.kind}`]);
    const pending = may.approval === 'pending';
    const where = scope.kind === 'personal' ? '' : scope.kind === 'project' ? ' for this project' : scope.kind === 'brand' ? ' for this brand' : ' for your organisation';
    return {
      ok: true,
      pending,
      memory: recordOf(owner, node),
      said: pending
        ? `Added to your organisation’s memory, waiting for an admin to approve it: “${node.label}”.`
        : `${same ? 'Updated' : 'Remembered'}${where}: “${node.label}”.`,
    };
  } catch (e) {
    console.error('[socria/memory] remember failed', e instanceof Error ? e.message : 'unknown');
    return { ok: false, said: 'Memory could not be saved just now. Nothing was kept.' };
  }
}

// ── forgetting ──────────────────────────────────────────────────────

export interface ForgetRequest {
  ids?: string[];
  query?: string;
  /** memories that came from this conversation or session */
  sessionRef?: string;
  /** with sessionRef: only those created this recently */
  recentMs?: number;
  /** evidence that came from this artifact (a direction): taken back, and memories left with none removed */
  artifactRef?: string;
  /** whose memories: the person's own (default) or, for an admin, the organisation's */
  owner?: 'person' | 'org';
  /** for the command and the account page: the product the request came from */
  product?: ProductId;
}

export interface ForgetResult {
  ok: boolean;
  removed: number;
  labels: string[];
  /** marked deleted and invisible everywhere; removing what was derived from it is still finishing */
  finishing?: boolean;
  said: string;
}

function fromSession(n: MindNode, sessionRef: string): boolean {
  const m = metaOf(n);
  return m.sourceRef === sessionRef || n.provenance?.some((p) => p.conversationId === sessionRef) || m.evidence.some((e) => e.context === sessionRef);
}

export async function forget(who: Requester, req: ForgetRequest): Promise<ForgetResult> {
  const now = Date.now();
  const org = req.owner === 'org';
  try {
    if (org && (!who.orgId || !isOrgAdmin(who.orgRole))) {
      // a member may withdraw their own contribution while it waits; everything else is an admin's
      if (!who.orgId || !req.ids?.length) return { ok: false, removed: 0, labels: [], said: 'Only an organisation admin can delete its memory.' };
    }
    const owner = org ? orgOwner(who.orgId!) : who.userId;
    const nodes = await loadNodes(owner);
    let targets: MindNode[] = [];
    const evidenceOnly: MindNode[] = [];
    if (req.ids?.length) {
      const want = new Set(req.ids.map((i) => cleanRef(i)).filter(Boolean));
      targets = nodes.filter((n) => want.has(n.id));
      if (org && !isOrgAdmin(who.orgRole)) targets = targets.filter((n) => metaOf(n).authorId === who.userId && metaOf(n).approval === 'pending');
    } else if (req.artifactRef) {
      // Everything the artifact taught goes: its evidence, and the counter-evidence it left beside something the
      // person said (which would otherwise go on flagging that memory for review).
      for (const n of nodes) {
        const m = metaOf(n);
        const inEvidence = m.evidence.some((e) => e.ref === req.artifactRef);
        const inCounter = m.counterEvidence.some((e) => e.ref === req.artifactRef);
        if (!inEvidence && !inCounter) continue;
        const left = m.evidence.filter((e) => e.ref !== req.artifactRef);
        const counter = m.counterEvidence.filter((e) => e.ref !== req.artifactRef);
        if (inEvidence && !left.length && m.explicitness !== 'explicit') targets.push(n);
        else evidenceOnly.push(restage({ ...n, updatedAt: now, meta: { ...(n.meta ?? {}), evidence: left, counterEvidence: counter } }, now));
      }
    } else if (req.sessionRef) {
      targets = nodes.filter((n) => n.type !== 'Project' && fromSession(n, req.sessionRef!) && (!req.recentMs || n.createdAt >= now - req.recentMs));
    } else if (req.query) {
      const recs = recordsOf(owner, nodes.filter((n) => n.type !== 'Project'));
      const found = new Set(findMatches(recs, req.query).map((r) => r.id));
      targets = nodes.filter((n) => found.has(n.id));
    }
    if (!targets.length && !evidenceOnly.length) {
      return { ok: true, removed: 0, labels: [], said: req.query ? `Socria had nothing matching “${oneLine(req.query, 80)}”, so nothing was deleted.` : 'There was nothing to delete.' };
    }
    if (evidenceOnly.length) await upsertNodes(owner, evidenceOnly);
    const ids = targets.map((n) => n.id);
    let finishing = false;
    if (ids.length) {
      // 1. invisible to every reader from this moment
      const marked = await markDeleted(owner, ids, now);
      if (!marked) return { ok: false, removed: 0, labels: [], said: 'Memory could not be deleted just now. Nothing was changed — please try again.' };
      // 2. never learned back — by the Mind Graph's extraction (its words) or by a product's signals (its meaning).
      // Taking back one artifact's evidence is not forgetting the claim: no tombstone, so it can be learned again.
      const tombs = req.artifactRef
        ? []
        : targets.flatMap((n) => {
            const key = keyOfNode(n);
            return [fingerprintNode(n.type, n.label), ...(key ? [memoryStone(key)] : [])];
          });
      // 3. what was derived from it, then 4. the rows
      const derived = await purgeDerived(owner, ids);
      const removed = derived && (await removeNodes(owner, ids, tombs, now));
      finishing = !removed;
    }
    // 5. no cache anywhere may still hold it
    forgetCached(who.userId);
    if (!org) await writeMemorySettings(who.userId, (cur) => bumped(cur, now));
    void audit(owner, [{ actor: who.userId, action: req.sessionRef ? 'forget-conversation' : 'forget', product: req.product ?? null, detail: { n: ids.length, adjusted: evidenceOnly.length } }], now);
    count([`forget:${req.product ?? 'account'}`]);
    const labels = targets.map((n) => n.label).slice(0, 12);
    return {
      ok: true,
      removed: ids.length,
      labels,
      ...(finishing ? { finishing: true } : {}),
      said: ids.length
        ? `Deleted ${ids.length === 1 ? `“${labels[0]}”` : `${ids.length} memories`}${finishing ? ' — no product can use it any more; removing its history is finishing in the background' : ''}.`
        : `Took back what this direction taught Socria (${evidenceOnly.length} ${evidenceOnly.length === 1 ? 'memory' : 'memories'} adjusted).`,
    };
  } catch (e) {
    console.error('[socria/memory] forget failed', e instanceof Error ? e.message : 'unknown');
    return { ok: false, removed: 0, labels: [], said: 'Memory could not be deleted just now. Nothing was changed — please try again.' };
  }
}

// ── correcting ──────────────────────────────────────────────────────

export interface CorrectPatch {
  label?: string;
  content?: string;
  category?: string;
  scope?: Scope;
  products?: string[];
  /** the person confirms Socria's reading as right */
  confirm?: boolean;
  /** an organisation admin: protect or unprotect a rule */
  protected?: boolean;
}

export async function correct(who: Requester, id: string, patch: CorrectPatch, opts: { owner?: 'person' | 'org' } = {}): Promise<{ ok: boolean; said: string; memory?: MemoryRecord }> {
  const now = Date.now();
  try {
    const org = opts.owner === 'org';
    if (org && (!who.orgId || !isOrgAdmin(who.orgRole))) return { ok: false, said: 'Only an organisation admin can change its memory.' };
    const owner = org ? orgOwner(who.orgId!) : who.userId;
    const nodes = await loadNodes(owner);
    const node = nodes.find((n) => n.id === id);
    if (!node) return { ok: false, said: 'That memory no longer exists.' };
    const m = metaOf(node);
    const settings = (await readMemorySettings(who.userId)).settings;
    let label = node.label;
    let content = node.content;
    let sensitivity = m.sensitivity;
    for (const [field, value] of [['label', patch.label], ['content', patch.content]] as const) {
      if (typeof value !== 'string') continue;
      const v = screen({ text: value, trusted: true, explicit: true, sensitiveAllowed: settings.sensitive });
      if (!v.ok) return { ok: false, said: `Not changed. ${refusalSaid(v.reason)}` };
      if (v.sensitivity === 'sensitive') sensitivity = 'sensitive';
      if (field === 'label') label = oneLine(v.text, 120) || label;
      else content = oneLine(v.text, 600);
    }
    let scope = m.scope;
    if (patch.scope) {
      // A person's memory cannot be moved into an organisation by rescoping (that is a contribution, which an admin
      // approves); an organisation's memory cannot become anybody's personal memory.
      const allowed = org
        ? (patch.scope.kind === 'org' && patch.scope.ref === who.orgId) || patch.scope.kind === 'brand' || patch.scope.kind === 'project'
        : patch.scope.kind !== 'org';
      if (!allowed) return { ok: false, said: 'Memory cannot be moved between you and an organisation by changing where it applies. Contribute it to the organisation instead.' };
      scope = patch.scope;
    }
    const category = patch.category && (CATEGORIES as readonly string[]).includes(patch.category) ? patch.category : m.category;
    const products = patch.products ? [...new Set(patch.products.filter((p) => p === ANY_PRODUCT || /^[a-z][a-z0-9-]{1,23}$/.test(p)))].slice(0, 12) : m.products;
    const attributes = { ...m.attributes };
    if (typeof patch.protected === 'boolean' && org) attributes.protected = patch.protected;
    const wordsChanged = label !== node.label || content !== node.content;
    if (wordsChanged && attributes.facet) {
      // The structured reading follows the corrected words, or goes: a memory corrected from "serif" to "sans" must
      // not go on steering work as serif, and a corrected export folder must not be offered as the old one.
      const reading = (FACETS as readonly string[]).includes(attributes.facet) ? creativeFacetOf(content) ?? creativeFacetOf(label) : null;
      delete attributes.specific;
      if (reading) {
        attributes.facet = reading.facet;
        attributes.value = reading.value;
        attributes.polarity = reading.polarity;
        if (reading.specific && scope.kind !== 'personal') attributes.specific = reading.specific;
      } else {
        delete attributes.facet;
        delete attributes.value;
        delete attributes.polarity;
      }
    }
    await saveVersions(owner, [{ node, changedBy: who.userId, reason: patch.scope ? 'rescoped' : 'corrected' }], now);
    const next: MindNode = {
      ...node,
      label,
      content,
      status: 'active',
      updatedAt: now,
      provenance: [...node.provenance, { kind: 'stated' as const, surface: 'user' as const, at: now, review: 'confirmed' as const }].slice(-20),
      meta: {
        ...(node.meta ?? {}),
        category,
        scope,
        sensitivity,
        products: sensitivity === 'sensitive' ? products.filter((p) => p !== ANY_PRODUCT).slice(0, 1) : products,
        attributes,
        stage: 'explicit',
        persistence: persistenceOf(scope, 'explicit'),
        explicitness: wordsChanged ? 'explicit' : patch.confirm ? 'confirmed' : m.explicitness === 'explicit' ? 'explicit' : 'confirmed',
        evidence: addEvidence(m.evidence, { kind: wordsChanged ? 'corrected' : 'confirmed', at: now, product: 'account', polarity: 1 }),
        version: m.version + 1,
      },
    };
    const ok = await upsertNodes(owner, [next]);
    if (!ok) return { ok: false, said: 'The change could not be saved just now.' };
    forgetCached(who.userId);
    if (!org) await writeMemorySettings(who.userId, (cur) => bumped(cur, now));
    void audit(owner, [{ actor: who.userId, action: patch.scope ? 'rescope' : 'correct', memoryId: id, product: 'account' }], now);
    return { ok: true, said: patch.scope ? 'Moved.' : wordsChanged ? 'Corrected.' : 'Confirmed.', memory: recordOf(owner, next) };
  } catch (e) {
    console.error('[socria/memory] correct failed', e instanceof Error ? e.message : 'unknown');
    return { ok: false, said: 'The change could not be saved just now.' };
  }
}

// ── listing ─────────────────────────────────────────────────────────

export interface ListQuery {
  query?: string;
  category?: string;
  product?: string;
  scope?: string;
  stage?: string;
  owner?: 'person' | 'org';
  status?: 'pending' | 'approved' | 'all';
  limit?: number;
  offset?: number;
}

export interface ListedMemory extends MemoryRecord {
  /** the products that may use it now, under the person's settings ([] when only in its project or brand) */
  usableIn: ProductId[];
  /** where it came from, in words */
  source: string;
  /** a later reading went against something the person said: ask them */
  review: boolean;
  /** organisation memory: who contributed it is not shown; whether it was this person is */
  mine?: boolean;
}

function sourceSaid(r: MemoryRecord): string {
  const where = productName(r.sourceProduct);
  switch (r.explicitness) {
    case 'explicit':
      return r.sourceProduct === 'account' ? 'You added this yourself' : `You asked Socria to remember this in ${where}`;
    case 'confirmed':
      return `Socria’s reading, which you confirmed`;
    case 'stated':
      return `You said this in ${where}`;
    case 'imported':
      return 'From a file or import';
    case 'observed': {
      const n = new Set(r.evidence.filter((e) => e.context && !e.client).map((e) => e.context)).size;
      return `Learned from your choices in ${where}${n > 1 ? ` (${n} separate pieces of work)` : ''}`;
    }
    default:
      return `Socria’s reading of a conversation in ${where}`;
  }
}

export async function list(who: Requester, q: ListQuery): Promise<{ ok: boolean; items: ListedMemory[]; total: number; settings?: MemorySettings }> {
  try {
    const org = q.owner === 'org';
    if (org && !who.orgId) return { ok: true, items: [], total: 0 };
    const owner = org ? orgOwner(who.orgId!) : who.userId;
    const [nodes, read] = await Promise.all([loadNodes(owner), readMemorySettings(who.userId)]);
    const settings = read.settings;
    const admin = isOrgAdmin(who.orgRole);
    // Project anchors are the structure Logos Projects hang on, managed on the Projects page — not memories
    let recs = recordsOf(owner, nodes.filter((n) => n.type !== 'Project'));
    if (org && !admin) recs = recs.filter((r) => r.approval === 'approved' || r.approval === 'not-required' || (r.approval === 'pending' && metaOf(nodes.find((n) => n.id === r.id)!).authorId === who.userId));
    if (org && q.status === 'pending') recs = recs.filter((r) => r.approval === 'pending');
    if (q.category) recs = recs.filter((r) => r.category === q.category);
    if (q.product) recs = recs.filter((r) => r.sourceProduct === q.product);
    if (q.scope) recs = recs.filter((r) => r.scope.kind === q.scope);
    if (q.stage) recs = recs.filter((r) => r.stage === q.stage);
    if (q.query?.trim()) {
      const ids = new Set(findMatches(recs, q.query, 500).map((r) => r.id));
      // a plain substring match too, for names and numbers tokens drop
      const needle = q.query.trim().toLowerCase();
      recs = recs.filter((r) => ids.has(r.id) || r.label.toLowerCase().includes(needle) || r.content.toLowerCase().includes(needle));
    }
    recs.sort((a, b) => b.updatedAt - a.updatedAt);
    const total = recs.length;
    const offset = Math.max(0, Math.floor(q.offset ?? 0));
    const limit = Math.max(1, Math.min(200, Math.floor(q.limit ?? 50)));
    const page = recs.slice(offset, offset + limit);
    const bits = { learn: true, use: true, history: true };
    const items: ListedMemory[] = page.map((r) => {
      const usableIn: ProductId[] = [];
      if (r.scope.kind === 'personal' || r.scope.kind === 'org') {
        for (const p of productsOnPage(settings)) {
          const sw = settings.products[p] ?? { use: true, learn: true };
          if (!settings.enabled || !sw.use) continue;
          const ctx: MemoryContext = { userId: who.userId, orgId: who.orgId, orgRole: who.orgRole, product: p };
          if (eligible(r, ctx, settings, bits, Date.now(), { ignoreStage: true }).ok) usableIn.push(p);
        }
      }
      const node = nodes.find((n) => n.id === r.id);
      return {
        ...r,
        usableIn,
        source: sourceSaid(r),
        review: r.attributes.review === true,
        ...(org ? { mine: metaOf(node!).authorId === who.userId } : {}),
      };
    });
    return { ok: true, items, total, settings };
  } catch (e) {
    console.error('[socria/memory] list failed', e instanceof Error ? e.message : 'unknown');
    return { ok: false, items: [], total: 0 };
  }
}

export async function history(who: Requester, id: string) {
  return versionsOf(who.userId, id);
}

// ── export ──────────────────────────────────────────────────────────

export async function exportAll(who: Requester): Promise<Record<string, unknown>> {
  const now = Date.now();
  const [listed, links, log, read] = await Promise.all([
    list(who, { limit: 200, offset: 0 }).then(async (first) => {
      const items = [...first.items];
      for (let off = 200; off < first.total && off < 10_000; off += 200) items.push(...(await list(who, { limit: 200, offset: off })).items);
      return { ...first, items };
    }),
    listLinks(who.userId),
    auditFor(who.userId, 200),
    readMemorySettings(who.userId),
  ]);
  void audit(who.userId, [{ actor: who.userId, action: 'export', detail: { n: listed.items.length } }], now);
  return {
    format: 'socria-memory',
    version: MEMORY_API_VERSION,
    exportedAt: new Date(now).toISOString(),
    complete: listed.ok && links.ok && read.ok,
    settings: read.settings,
    memories: listed.items,
    projectLinks: links.links,
    activity: log,
    note: 'Embeddings are derived numbers and are not exported; they are deleted with the memory they were made from.',
  };
}

// ── settings ────────────────────────────────────────────────────────

export async function getSettings(who: Requester): Promise<{ ok: boolean; settings: MemorySettings; missing?: boolean }> {
  return readMemorySettings(who.userId);
}

export async function updateSettings(who: Requester, raw: unknown): Promise<{ ok: boolean; settings?: MemorySettings; missing?: boolean; said?: string }> {
  const patch = cleanPatch(raw);
  if (!patch) return { ok: false, said: 'Nothing to change.' };
  const now = Date.now();
  const res = await writeMemorySettings(who.userId, (cur) => applyPatch(cur, patch, now));
  if (res.ok) {
    forgetCached(who.userId);
    void audit(who.userId, [{ actor: who.userId, action: 'settings', detail: { keys: Object.keys(patch).join('-').slice(0, 40) } }], now);
  }
  return res;
}

async function patchSettings(userId: string, patch: SettingsPatch): Promise<boolean> {
  const now = Date.now();
  const res = await writeMemorySettings(userId, (cur) => applyPatch(cur, patch, now));
  if (res.ok) forgetCached(userId);
  return res.ok;
}

// ── commands ────────────────────────────────────────────────────────

export interface CommandRequest {
  product: ProductId;
  message: string;
  projectRef?: string | null;
  brandRef?: string | null;
  /** the conversation or session */
  sessionRef?: string | null;
  incognito?: boolean;
  /** Palette: the direction "this direction" means */
  directionRef?: string | null;
}

export interface CommandOutcome {
  kind: MemoryCommand['kind'];
  done: boolean;
  said: string;
}

export interface CommandResult {
  handled: boolean;
  outcomes: CommandOutcome[];
  /**
   * For a model's context: what was actually done, to report truthfully. Empty when nothing was a command. A product
   * must not let a model claim any other memory change.
   */
  note: string;
  /** the message was only memory commands: a product may answer with `outcomes` alone */
  onlyCommands: boolean;
}

export async function runCommand(who: Requester, req: CommandRequest, parsed?: MemoryCommand[]): Promise<CommandResult> {
  const commands = parsed ?? parseCommands(req.message);
  if (!commands.length) return { handled: false, outcomes: [], note: '', onlyCommands: false };
  const outcomes: CommandOutcome[] = [];
  for (const c of commands) outcomes.push(await perform(who, req, c));
  const lines = outcomes.map((o) => `- ${o.done ? 'Done' : 'Not done'}: ${o.said}`);
  const note =
    'Memory actions from the person’s message, already performed by Socria (report these as they are; do not claim any other memory was saved, changed or deleted):\n' +
    lines.join('\n');
  void audit(who.userId, [{ actor: who.userId, action: 'command', product: req.product, detail: { n: outcomes.length, done: outcomes.filter((o) => o.done).length } }], Date.now());
  count(outcomes.map((o) => `command:${o.kind}:${o.done ? 'done' : 'not'}`));
  return { handled: true, outcomes, note, onlyCommands: onlyCommands(req.message) };
}

async function perform(who: Requester, req: CommandRequest, c: MemoryCommand): Promise<CommandOutcome> {
  const done = (said: string): CommandOutcome => ({ kind: c.kind, done: true, said });
  const not = (said: string): CommandOutcome => ({ kind: c.kind, done: false, said });
  switch (c.kind) {
    case 'remember': {
      const r = await rememberExplicit(who, {
        product: req.product,
        text: c.text,
        target: c.target,
        projectRef: req.projectRef,
        brandRef: req.brandRef,
        sessionRef: req.sessionRef,
        incognito: req.incognito,
      });
      return r.ok ? done(r.said) : not(r.said);
    }
    case 'remember-org-pending':
      return not('Say what to keep for your organisation — for example “remember for the team: we export at 2x”.');
    case 'forget': {
      const r = await forget(who, { query: c.query, product: req.product });
      return r.ok && r.removed ? done(r.said) : not(r.said);
    }
    case 'forget-recent': {
      if (!req.sessionRef) return not('There is no conversation here to take anything back from.');
      const r = await forget(who, { sessionRef: req.sessionRef, recentMs: 15 * 60_000, product: req.product });
      return r.ok ? done(r.removed ? r.said : 'Nothing from the last few minutes had been kept.') : not(r.said);
    }
    case 'forget-conversation': {
      if (!req.sessionRef) return not('There is no conversation here to forget.');
      const r = await forget(who, { sessionRef: req.sessionRef, product: req.product });
      const stop = await patchSettings(who.userId, { projects: { [req.sessionRef]: 'no-extract' } });
      if (!r.ok) return not(r.said);
      return done(`${r.removed ? r.said : 'Nothing from this conversation had been kept.'}${stop ? ' Nothing more from this conversation will be remembered.' : ''}`);
    }
    case 'off-record': {
      if (!req.sessionRef) return not('There is no conversation here to take off the record.');
      return (await patchSettings(who.userId, { projects: { [req.sessionRef]: 'no-extract' } }))
        ? done('Off the record: nothing more from this conversation will be remembered. Memory you already have is still used.')
        : not('Could not change that just now.');
    }
    case 'on-record': {
      if (!req.sessionRef) return not('There is no conversation here.');
      return (await patchSettings(who.userId, { projects: { [req.sessionRef]: 'on' } })) ? done('Back on the record: Socria can learn from this conversation again.') : not('Could not change that just now.');
    }
    case 'pause':
      return (await patchSettings(who.userId, { paused: true }))
        ? done('Learning is paused everywhere. Socria still uses what it already remembers; say “resume memory” to start learning again.')
        : not('Could not pause memory just now.');
    case 'memory-off':
      return (await patchSettings(who.userId, { enabled: false }))
        ? done('Memory is off: Socria neither uses nor learns anything, in any product, until you turn it back on. Nothing was deleted — say “turn memory back on”, or use Memory settings.')
        : not('Could not turn memory off just now.');
    case 'resume':
      return (await patchSettings(who.userId, { paused: false, enabled: true })) ? done('Memory is on and learning again.') : not('Could not resume memory just now.');
    case 'exclude-history': {
      const ref = req.projectRef ?? req.sessionRef;
      if (!ref) return not('This is not inside a project, so there is nothing to keep your earlier preferences out of.');
      return (await patchSettings(who.userId, { projects: { [ref]: 'no-history' } }))
        ? done('Your earlier preferences will not be used here. What is decided inside this project still is.')
        : not('Could not change that just now.');
    }
    case 'include-history': {
      const ref = req.projectRef ?? req.sessionRef;
      if (!ref) return not('This is not inside a project.');
      return (await patchSettings(who.userId, { projects: { [ref]: 'on' } })) ? done('Your earlier preferences can inform this project again.') : not('Could not change that just now.');
    }
    case 'keep-out': {
      if (!sharingAllowed((await readMemorySettings(who.userId)).settings, c.from, c.to)) return done(`What Socria learns in ${productName(c.from)} was already kept out of ${productName(c.to)}.`);
      return (await patchSettings(who.userId, { sharing: { [`${c.from}->${c.to}`]: false } }))
        ? done(`What Socria learns in ${productName(c.from)} will no longer be used in ${productName(c.to)}.`)
        : not('Could not change that just now.');
    }
    case 'forget-direction': {
      if (!req.directionRef) return not('There is no direction selected to forget.');
      const r = await forget(who, { artifactRef: req.directionRef, product: req.product });
      return r.ok ? done(r.removed || r.said.startsWith('Took back') ? r.said : 'Nothing had been learned from this direction.') : not(r.said);
    }
    case 'scope-to-project': {
      if (!req.projectRef) return not('This is not inside a project, so nothing could be limited to one.');
      const nodes = await loadNodes(who.userId);
      const recs = recordsOf(who.userId, nodes.filter((n) => n.type !== 'Project' && metaOf(n).scope.kind === 'personal'));
      const target = c.query
        ? findMatches(recs, c.query, 1)[0]
        : recs.filter((r) => req.sessionRef && fromSession(nodes.find((n) => n.id === r.id)!, req.sessionRef)).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (!target) return not(c.query ? `Socria had nothing matching “${oneLine(c.query, 60)}” to limit to this project.` : 'Nothing from this conversation was remembered, so there is nothing to limit.');
      const r = await correct(who, target.id, { scope: { kind: 'project', ref: req.projectRef } });
      return r.ok ? done(`“${target.label}” now applies only to this project.`) : not(r.said);
    }
    case 'no-longer': {
      const nodes = await loadNodes(who.userId);
      const recs = recordsOf(who.userId, nodes.filter((n) => n.type !== 'Project'));
      const found = findMatches(recs, c.query, 5).filter((r) => r.attributes.polarity !== 'avoid');
      if (!found.length) return not(`Socria had nothing saying you ${c.verb} ${oneLine(c.query, 60)}.`);
      const now = Date.now();
      const changed: MindNode[] = [];
      for (const r of found) {
        const n = nodes.find((x) => x.id === r.id)!;
        const m = metaOf(n);
        await saveVersions(who.userId, [{ node: n, changedBy: who.userId, reason: 'superseded' }], now);
        changed.push(
          restage(
            {
              ...n,
              status: 'superseded',
              updatedAt: now,
              meta: {
                ...(n.meta ?? {}),
                // their own words against it: the one thing that may move an explicit memory
                evidence: addEvidence(m.evidence, { kind: 'corrected', at: now, product: req.product, polarity: -1, note: oneLine(req.message, 200) }),
                explicitness: 'stated',
                version: m.version + 1,
              },
            },
            now
          )
        );
      }
      const ok = await upsertNodes(who.userId, changed);
      if (ok) {
        forgetCached(who.userId);
        await writeMemorySettings(who.userId, (cur) => bumped(cur, now));
      }
      return ok ? done(`Noted — Socria will no longer assume: ${found.map((r) => `“${r.label}”`).join(', ')}. The earlier version is kept in its history.`) : not('Could not change that just now.');
    }
    case 'what': {
      const listed = await list(who, { query: c.query ?? undefined, limit: 12 });
      if (!listed.ok) return not('Memory could not be read just now.');
      // asked on the account page, the answer is everything; asked in a product, what that product may use there
      const here = (i: ListedMemory) =>
        req.product === 'account'
          ? true
          : i.scope.kind === 'personal'
            ? i.usableIn.includes(req.product)
            : !!i.scope.ref && (i.scope.ref === req.projectRef || i.scope.ref === req.brandRef || i.scope.ref === req.sessionRef);
      const usable = listed.items.filter(here);
      const scopeSaid = req.product === 'account' ? '' : ' that it uses here';
      if (!usable.length) return done(c.query ? `Socria has nothing remembered about ${oneLine(c.query, 60)}${scopeSaid}.` : `Socria has nothing remembered${scopeSaid}.`);
      return done(`Socria remembers${c.query ? ` about ${oneLine(c.query, 60)}` : ''}: ${usable.slice(0, 10).map((i) => `“${neutralise(i.label)}” (${i.source.toLowerCase()})`).join('; ')}. You can review, correct or delete any of it on the Memory page.`);
    }
  }
}

// ── organisation memory ─────────────────────────────────────────────

export async function orgReview(who: Requester, id: string, verdict: 'approve' | 'reject'): Promise<{ ok: boolean; said: string }> {
  if (!who.orgId || !isOrgAdmin(who.orgRole)) return { ok: false, said: 'Only an organisation admin can approve its memory.' };
  const now = Date.now();
  const owner = orgOwner(who.orgId);
  const nodes = await loadNodes(owner);
  const node = nodes.find((n) => n.id === id);
  if (!node) return { ok: false, said: 'That contribution no longer exists.' };
  const m = metaOf(node);
  await saveVersions(owner, [{ node, changedBy: who.userId, reason: verdict === 'approve' ? 'approved' : 'rejected' }], now);
  const next: MindNode = { ...node, updatedAt: now, meta: { ...(node.meta ?? {}), approval: verdict === 'approve' ? 'approved' : 'rejected', version: m.version + 1 } };
  const ok = await upsertNodes(owner, [next]);
  if (ok) void audit(owner, [{ actor: who.userId, action: verdict === 'approve' ? 'approve' : 'reject', memoryId: id }], now);
  return ok ? { ok, said: verdict === 'approve' ? 'Approved: it is now part of your organisation’s memory.' : 'Rejected: it will not be used.' } : { ok, said: 'Could not save that just now.' };
}

// ── consolidation ───────────────────────────────────────────────────

export async function consolidateOwner(owner: string, now = Date.now()): Promise<{ merged: number; expired: number; stale: number; updated: number; finished: number }> {
  // expired rows are invisible to every reader already; this pass is what removes them, so it reads them too
  const loadedAt = Date.now();
  const nodes = await loadNodes(owner, { all: true });
  const plan = consolidatePlan(nodes, now);
  const out = { merged: 0, expired: 0, stale: 0, updated: 0, finished: 0 };
  if (plan.update.length) {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const reworded = plan.update.filter((n) => byId.get(n.id) && byId.get(n.id)!.meta?.version !== n.meta?.version);
    if (reworded.length) await saveVersions(owner, reworded.map((n) => ({ node: byId.get(n.id)!, changedBy: 'socria', reason: 'consolidated' })), now);
    if (await upsertNodes(owner, plan.update)) out.updated = plan.update.length;
  }
  const gone = plan.remove.map((r) => r.id);
  if (gone.length) {
    await markDeleted(owner, gone, now);
    await purgeDerived(owner, gone);
    // merged and expired memories are not tombstoned: nothing was forgotten, so the same thing may be learned again
    await removeNodes(owner, gone, [], now);
    for (const r of plan.remove) out[r.why === 'merged' ? 'merged' : r.why === 'expired' ? 'expired' : 'stale']++;
  }
  // deletions a person asked for that did not finish (a timeout, a crash): finish them
  const unfinished = await unfinishedDeletions(owner);
  if (unfinished.length && (await purgeDerived(owner, unfinished)) && (await removeNodes(owner, unfinished, [], now))) out.finished = unfinished.length;
  // versions and embeddings of memories removed by a path whose purge did not finish
  const live = new Set(nodes.map((n) => n.id).filter((id) => !gone.includes(id)));
  const orphans = await orphansOf(owner, live, loadedAt);
  if (orphans.length && (await purgeDerived(owner, orphans))) out.finished += orphans.length;
  if (out.merged || out.expired || out.stale || out.finished) {
    void audit(owner, [{ actor: 'socria', action: 'consolidate', detail: { merged: out.merged, expired: out.expired, stale: out.stale, finished: out.finished } }], now);
    if (!isOrgOwner(owner)) await writeMemorySettings(owner, (cur) => bumped(cur, now));
  }
  return out;
}

export type { MemoryCommand, WriteRefusal, AuditEntry };
