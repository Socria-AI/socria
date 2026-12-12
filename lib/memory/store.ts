import 'server-only';
// lib/memory/store.ts
//
// Socria Memory's own tables, to and from Postgres: the person's memory settings (user_profiles.memory_settings),
// earlier versions of memories, the content-free audit log, cross-product project links, and embeddings. The memories
// themselves are Mind Graph rows and are read and written through lib/mind/store.ts.
//
// Every function here fails SOFT and says so — memory is never allowed to break the product it serves — with one
// exception that fails CLOSED: settings. A settings read that fails returns ok:false, and the service then uses no
// memory and learns nothing for that request, because the person's "off" may be exactly what could not be read.
//
// Every query is scoped to an owner the caller has already authorised: the person's own id, or 'org:<id>' for an
// organisation the session says they belong to. Nothing here decides access; it only refuses to run unscoped.

import { createHash, randomUUID } from 'node:crypto';
import { supabaseAdmin } from '../supabase';
import type { MindNode } from '../mind/types';
import { metaOf } from './classify';
import { forgetCached } from './cache';
import { bumped, cleanSettings, defaultSettings, type MemorySettings } from './settings';
import { cleanRef, oneLine } from './types';

const TIMEOUT_MS = 4000;
type DbError = { code?: string | null; message?: string } | null;
type Res<T = unknown> = { data: T | null; error: DbError; count?: number | null };

const tableMissing = (e: DbError) => !!e && (e.code === '42P01' || e.code === 'PGRST205');
const columnMissing = (e: DbError) => !!e && (e.code === '42703' || e.code === 'PGRST204');

const warned = new Set<string>();
function fail(where: string, e: unknown) {
  const err = e as { code?: string | null; name?: string } | null;
  const what = tableMissing(err as DbError)
    ? 'table missing — apply supabase/memory.sql'
    : columnMissing(err as DbError)
      ? 'column missing — apply supabase/memory.sql'
      : `error ${err?.code ?? err?.name ?? 'unknown'}`;
  const key = `${where}:${what}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.error(`[socria/memory] ${where}: ${what}`);
}

const TIMED_OUT = Symbol('timed out');
async function bounded<T>(p: PromiseLike<T>, ms = TIMEOUT_MS): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(p),
      new Promise<typeof TIMED_OUT>((r) => {
        timer = setTimeout(() => r(TIMED_OUT), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function owned(owner: string): boolean {
  return typeof owner === 'string' && owner.length > 0 && owner.length <= 160;
}

// ── settings ────────────────────────────────────────────────────────

type SettingsRaw = { kind: 'ok'; raw: unknown; row: boolean; stamp: number | null } | { kind: 'missing' } | { kind: 'failed' };

async function readRaw(userId: string): Promise<SettingsRaw> {
  try {
    const res = await bounded(
      supabaseAdmin().from('user_profiles').select('memory_settings, updated_at').eq('user_id', userId).maybeSingle() as PromiseLike<
        Res<{ memory_settings?: unknown; updated_at?: unknown }>
      >
    );
    if (res === TIMED_OUT) return fail('user_profiles.memory_settings', { code: 'timeout' }), { kind: 'failed' };
    if (res.error) {
      fail('user_profiles.memory_settings', res.error);
      return columnMissing(res.error) ? { kind: 'missing' } : { kind: 'failed' };
    }
    const stamp = Number(res.data?.updated_at);
    return {
      kind: 'ok',
      raw: res.data?.memory_settings ?? null,
      row: !!res.data,
      stamp: res.data && res.data.updated_at != null && Number.isFinite(stamp) ? stamp : null,
    };
  } catch (e) {
    fail('user_profiles.memory_settings', e);
    return { kind: 'failed' };
  }
}

/**
 * Their memory settings. No row or no settings yet: the defaults. The column not in the database yet: the
 * defaults, `missing` (nobody can have set anything). Any other failure: ok:false — and the caller must treat memory
 * as off for this request rather than read the defaults as their choice.
 */
export async function readMemorySettings(userId: string): Promise<{ ok: boolean; settings: MemorySettings; missing?: boolean }> {
  if (!owned(userId)) return { ok: false, settings: defaultSettings() };
  const r = await readRaw(userId);
  if (r.kind === 'failed') return { ok: false, settings: defaultSettings() };
  if (r.kind === 'missing') return { ok: true, settings: defaultSettings(), missing: true };
  return { ok: true, settings: cleanSettings(r.raw) };
}

const WRITE_ATTEMPTS = 3;

/**
 * Change their settings with a compare-and-set on user_profiles.updated_at (the pattern lib/mr/store.ts uses): two
 * switches flipped at once cannot put back each other's old values. `change` receives what is stored now and
 * returns the settings to write (or null to write nothing); it is called again on a conflict.
 */
export async function writeMemorySettings(
  userId: string,
  change: (cur: MemorySettings) => MemorySettings | null
): Promise<{ ok: boolean; settings?: MemorySettings; missing?: boolean }> {
  if (!owned(userId)) return { ok: false };
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    const cur = await readRaw(userId);
    if (cur.kind === 'missing') return { ok: false, missing: true };
    if (cur.kind === 'failed') return { ok: false };
    const held = cleanSettings(cur.raw);
    const next = change(held);
    if (!next) return { ok: true, settings: held };
    const stamp = Math.max(Date.now(), (cur.stamp ?? 0) + 1);
    try {
      const table = supabaseAdmin().from('user_profiles');
      let q;
      if (!cur.row) q = table.insert({ user_id: userId, updated_at: stamp, memory_settings: next });
      else {
        q = table.update({ memory_settings: next, updated_at: stamp }, { count: 'exact' }).eq('user_id', userId);
        q = cur.stamp === null ? q.is('updated_at', null) : q.eq('updated_at', cur.stamp);
      }
      const res = await bounded(q as PromiseLike<Res & { count?: number | null }>);
      if (res === TIMED_OUT) return fail('user_profiles.memory_settings', { code: 'timeout' }), { ok: false };
      if (res.error) {
        if (!cur.row && res.error.code === '23505') continue;
        fail('user_profiles.memory_settings', res.error);
        return columnMissing(res.error) ? { ok: false, missing: true } : { ok: false };
      }
      if (cur.row && res.count === 0) continue;
      return { ok: true, settings: next };
    } catch (e) {
      fail('user_profiles.memory_settings', e);
      return { ok: false };
    }
  }
  fail('user_profiles.memory_settings', { code: 'write_conflict' });
  return { ok: false };
}

// ── versions ────────────────────────────────────────────────────────

export interface VersionRow {
  memoryId: string;
  version: number;
  label: string;
  content: string;
  meta: Record<string, unknown>;
  changedBy: string | null;
  reason: string;
  at: number;
}

const REASONS = new Set(['corrected', 'rescoped', 'consolidated', 'superseded', 'approved', 'rejected', 'merged', 'restored']);

/** Keep a node as it is now, before it changes. Best-effort: a failed history write never blocks the change. */
export async function saveVersions(owner: string, entries: readonly { node: MindNode; changedBy: string | null; reason: string }[], now: number): Promise<boolean> {
  if (!owned(owner) || !entries.length) return true;
  const rows = entries.map(({ node, changedBy, reason }) => {
    const m = metaOf(node);
    return {
      user_id: owner,
      memory_id: node.id,
      version: m.version,
      label: oneLine(node.label, 200),
      content: oneLine(node.content, 1000),
      meta: { category: m.category, scope: m.scope, stage: m.stage, sensitivity: m.sensitivity, products: m.products, attributes: m.attributes },
      changed_by: changedBy,
      reason: REASONS.has(reason) ? reason : 'corrected',
      at: now,
    };
  });
  try {
    const res = await bounded(supabaseAdmin().from('memory_versions').upsert(rows, { onConflict: 'user_id,memory_id,version' }) as PromiseLike<Res>);
    if (res === TIMED_OUT) return fail('memory_versions', { code: 'timeout' }), false;
    if (res.error) return fail('memory_versions', res.error), false;
    return true;
  } catch (e) {
    fail('memory_versions', e);
    return false;
  }
}

export async function versionsOf(owner: string, memoryId: string): Promise<VersionRow[]> {
  if (!owned(owner)) return [];
  try {
    const res = await bounded(
      supabaseAdmin().from('memory_versions').select('*').eq('user_id', owner).eq('memory_id', memoryId).order('version', { ascending: false }).limit(20) as PromiseLike<
        Res<Record<string, unknown>[]>
      >
    );
    if (res === TIMED_OUT || res.error) return res !== TIMED_OUT && fail('memory_versions', res.error), [];
    return (res.data ?? []).map((r) => ({
      memoryId: String(r.memory_id),
      version: Number(r.version),
      label: String(r.label ?? ''),
      content: String(r.content ?? ''),
      meta: (r.meta as Record<string, unknown>) ?? {},
      changedBy: (r.changed_by as string) ?? null,
      reason: String(r.reason ?? ''),
      at: Number(r.at),
    }));
  } catch (e) {
    fail('memory_versions', e);
    return [];
  }
}

// ── audit ───────────────────────────────────────────────────────────

export const AUDIT_ACTIONS = [
  'remember', 'learn', 'correct', 'rescope', 'forget', 'forget-conversation', 'forget-all', 'consolidate', 'expire',
  'settings', 'export', 'approve', 'reject', 'org-read', 'link', 'unlink', 'command', 'import',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditEntry {
  actor: string | null;
  action: AuditAction;
  memoryId?: string | null;
  product?: string | null;
  /** counts and reasons only — never the memory's words */
  detail?: Record<string, string | number | boolean>;
}

function cleanDetail(d: AuditEntry['detail']): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(d ?? {}).slice(0, 8)) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,23}$/.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && /^[a-z0-9:_\-.]{0,40}$/i.test(v)) out[k] = v; // identifiers and reasons, never prose
  }
  return out;
}

/** Record what was done. Best-effort and content-free. */
export async function audit(owner: string, entries: readonly AuditEntry[], now: number): Promise<void> {
  if (!owned(owner) || !entries.length) return;
  const rows = entries.slice(0, 50).map((e) => ({
    user_id: owner,
    id: randomUUID(),
    actor: e.actor,
    action: e.action,
    memory_id: e.memoryId ? cleanRef(e.memoryId) ?? null : null,
    product: e.product ? cleanRef(e.product) ?? null : null,
    detail: cleanDetail(e.detail),
    at: now,
  }));
  try {
    const res = await bounded(supabaseAdmin().from('memory_audit').insert(rows) as PromiseLike<Res>);
    if (res === TIMED_OUT) fail('memory_audit', { code: 'timeout' });
    else if (res.error) fail('memory_audit', res.error);
  } catch (e) {
    fail('memory_audit', e);
  }
}

export async function auditFor(owner: string, limit = 50): Promise<{ action: string; memoryId: string | null; product: string | null; actor: string | null; at: number; detail: Record<string, unknown> }[]> {
  if (!owned(owner)) return [];
  try {
    const res = await bounded(
      supabaseAdmin().from('memory_audit').select('action, memory_id, product, actor, at, detail').eq('user_id', owner).order('at', { ascending: false }).limit(Math.min(200, limit)) as PromiseLike<
        Res<Record<string, unknown>[]>
      >
    );
    if (res === TIMED_OUT || res.error) return res !== TIMED_OUT && fail('memory_audit', res.error), [];
    return (res.data ?? []).map((r) => ({
      action: String(r.action),
      memoryId: (r.memory_id as string) ?? null,
      product: (r.product as string) ?? null,
      actor: (r.actor as string) ?? null,
      at: Number(r.at),
      detail: (r.detail as Record<string, unknown>) ?? {},
    }));
  } catch (e) {
    fail('memory_audit', e);
    return [];
  }
}

// ── links: one piece of work across products ────────────────────────

export interface ProjectLink {
  id: string;
  label: string;
  refs: string[];
  createdAt: number;
  updatedAt: number;
}

export const MAX_LINK_REFS = 8;
const LINK_REF = /^[a-z][a-z0-9-]{1,23}:[A-Za-z0-9][A-Za-z0-9_\-.]{0,95}$/;

/** A product reference as a link may hold it: '<product>:<id>'. */
export function cleanLinkRef(v: unknown): string | null {
  return typeof v === 'string' && LINK_REF.test(v.trim()) ? v.trim() : null;
}

export async function listLinks(userId: string): Promise<{ ok: boolean; links: ProjectLink[] }> {
  if (!owned(userId)) return { ok: false, links: [] };
  try {
    const res = await bounded(
      supabaseAdmin().from('memory_links').select('*').eq('user_id', userId).order('updated_at', { ascending: false }).limit(500) as PromiseLike<
        Res<Record<string, unknown>[]>
      >
    );
    if (res === TIMED_OUT) return fail('memory_links', { code: 'timeout' }), { ok: false, links: [] };
    if (res.error) return fail('memory_links', res.error), { ok: tableMissing(res.error), links: [] };
    return {
      ok: true,
      links: (res.data ?? []).map((r) => ({
        id: String(r.id),
        label: String(r.label ?? ''),
        refs: Array.isArray(r.refs) ? (r.refs as unknown[]).map(cleanLinkRef).filter((x): x is string => !!x) : [],
        createdAt: Number(r.created_at),
        updatedAt: Number(r.updated_at),
      })),
    };
  } catch (e) {
    fail('memory_links', e);
    return { ok: false, links: [] };
  }
}

/** The other product references linked to this one (none when nothing is linked, or the read fails). */
export async function linkedRefsFor(userId: string, ref: string | null | undefined): Promise<string[]> {
  const r = cleanLinkRef(ref);
  if (!r || !owned(userId)) return [];
  try {
    const res = await bounded(
      supabaseAdmin().from('memory_links').select('refs').eq('user_id', userId).contains('refs', [r]).limit(20) as PromiseLike<Res<{ refs?: unknown }[]>>
    );
    if (res === TIMED_OUT || res.error) return res !== TIMED_OUT && fail('memory_links', res.error), [];
    const out = new Set<string>();
    for (const row of res.data ?? []) for (const x of Array.isArray(row.refs) ? row.refs : []) {
      const c = cleanLinkRef(x);
      if (c && c !== r) out.add(c);
    }
    return [...out].slice(0, 16);
  } catch (e) {
    fail('memory_links', e);
    return [];
  }
}

export async function saveLink(userId: string, link: { id?: string; label: string; refs: string[] }, now: number): Promise<ProjectLink | null> {
  if (!owned(userId)) return null;
  const refs = [...new Set(link.refs.map(cleanLinkRef).filter((x): x is string => !!x))].slice(0, MAX_LINK_REFS);
  if (refs.length < 2) return null;
  const id = link.id && cleanRef(link.id) ? link.id : `lk_${randomUUID().slice(0, 12)}`;
  const row = { user_id: userId, id, label: oneLine(link.label, 80), refs, created_at: now, updated_at: now };
  try {
    const existing = link.id
      ? await bounded(supabaseAdmin().from('memory_links').select('created_at').eq('user_id', userId).eq('id', id).maybeSingle() as PromiseLike<Res<{ created_at?: number }>>)
      : null;
    if (existing && existing !== TIMED_OUT && existing.data?.created_at) row.created_at = Number(existing.data.created_at);
    const res = await bounded(supabaseAdmin().from('memory_links').upsert(row, { onConflict: 'user_id,id' }) as PromiseLike<Res>);
    if (res === TIMED_OUT || res.error) return res !== TIMED_OUT && fail('memory_links', res.error), null;
    return { id, label: row.label, refs, createdAt: row.created_at, updatedAt: now };
  } catch (e) {
    fail('memory_links', e);
    return null;
  }
}

export async function deleteLink(userId: string, id: string): Promise<boolean> {
  if (!owned(userId) || !cleanRef(id)) return false;
  try {
    const res = await bounded(supabaseAdmin().from('memory_links').delete().eq('user_id', userId).eq('id', id) as PromiseLike<Res>);
    return res !== TIMED_OUT && !res.error;
  } catch (e) {
    fail('memory_links', e);
    return false;
  }
}

// ── embeddings ──────────────────────────────────────────────────────

export function embeddingHash(text: string, model: string): string {
  return createHash('sha256').update(`${model}\n${text}`).digest('hex').slice(0, 32);
}

export async function readEmbeddings(owner: string): Promise<Map<string, { hash: string; vector: number[]; model: string }>> {
  const out = new Map<string, { hash: string; vector: number[]; model: string }>();
  if (!owned(owner)) return out;
  try {
    const res = await bounded(
      supabaseAdmin().from('memory_embeddings').select('memory_id, hash, vector, model').eq('user_id', owner).limit(5000) as PromiseLike<Res<Record<string, unknown>[]>>
    );
    if (res === TIMED_OUT || res.error) return res !== TIMED_OUT && fail('memory_embeddings', res.error), out;
    for (const r of res.data ?? []) {
      if (Array.isArray(r.vector)) out.set(String(r.memory_id), { hash: String(r.hash), vector: (r.vector as unknown[]).map(Number), model: String(r.model) });
    }
  } catch (e) {
    fail('memory_embeddings', e);
  }
  return out;
}

export async function writeEmbeddings(owner: string, rows: readonly { memoryId: string; model: string; hash: string; vector: number[] }[], now: number): Promise<void> {
  if (!owned(owner) || !rows.length) return;
  try {
    const res = await bounded(
      supabaseAdmin()
        .from('memory_embeddings')
        .upsert(
          rows.map((r) => ({ user_id: owner, memory_id: r.memoryId, model: r.model, hash: r.hash, dims: r.vector.length, vector: r.vector, at: now })),
          { onConflict: 'user_id,memory_id' }
        ) as PromiseLike<Res>
    );
    if (res === TIMED_OUT) fail('memory_embeddings', { code: 'timeout' });
    else if (res.error) fail('memory_embeddings', res.error);
  } catch (e) {
    fail('memory_embeddings', e);
  }
}

// ── deletion of everything derived from a memory ────────────────────

/** Tables holding things derived from a memory — deleted with it, and by "clear memory". */
export const MEMORY_DERIVED_TABLES = ['memory_versions', 'memory_embeddings'] as const;
/** Every Socria Memory table, for account deletion and export. */
export const MEMORY_TABLES = ['memory_versions', 'memory_audit', 'memory_embeddings', 'memory_links'] as const;

/**
 * Remove what was derived from these memories: their earlier versions and their embeddings. Returns false when any
 * part could not be removed (the caller keeps the memories marked deleted, invisible, and tries again).
 */
export async function purgeDerived(owner: string, ids: readonly string[]): Promise<boolean> {
  if (!owned(owner) || !ids.length) return true;
  let ok = true;
  for (const table of MEMORY_DERIVED_TABLES) {
    for (let i = 0; i < ids.length; i += 200) {
      try {
        const res = await bounded(supabaseAdmin().from(table).delete().eq('user_id', owner).in('memory_id', ids.slice(i, i + 200)) as PromiseLike<Res>);
        if (res === TIMED_OUT) ok = false;
        else if (res.error && !tableMissing(res.error)) {
          fail(table, res.error);
          ok = false;
        }
      } catch (e) {
        fail(table, e);
        ok = false;
      }
    }
  }
  return ok;
}

/**
 * Memories just removed by some other path (the Mind Graph's own deletions: the Memory page, an evolution merge, a
 * Project's removal): remove what was derived from them as well — earlier versions, embeddings — drop anything this
 * process assembled from them, and bump the settings' rev so no other process serves a cached answer that still
 * includes them. Best-effort; what could not be removed is swept by the background pass (orphansOf).
 */
export async function derivedGone(owner: string, ids: readonly string[], now: number): Promise<boolean> {
  if (!owned(owner) || !ids.length) return true;
  forgetCached(owner);
  const purged = await purgeDerived(owner, ids);
  if (!owner.startsWith('org:')) await writeMemorySettings(owner, (cur) => bumped(cur, now));
  return purged;
}

/**
 * Derived rows (versions, embeddings) whose memory no longer exists — left by a removal whose purge did not finish.
 * `live`: every id the owner had when `before` was read, deleted-but-unfinished ones included (those are finished
 * separately). Only rows written before then count, so a memory made since is never mistaken for a removed one.
 */
export async function orphansOf(owner: string, live: ReadonlySet<string>, before: number): Promise<string[]> {
  if (!owned(owner)) return [];
  const out = new Set<string>();
  for (const table of MEMORY_DERIVED_TABLES) {
    try {
      const res = await bounded(
        supabaseAdmin().from(table).select('memory_id').eq('user_id', owner).lt('at', before).limit(5000) as PromiseLike<Res<{ memory_id: string }[]>>
      );
      if (res === TIMED_OUT || res.error) continue;
      for (const r of res.data ?? []) if (r.memory_id && !live.has(r.memory_id)) out.add(r.memory_id);
    } catch (e) {
      fail(table, e);
    }
  }
  return [...out];
}

/** Mark memories deleted: from this moment no reader sees them (lib/mind/store.ts liveNode). */
export async function markDeleted(owner: string, ids: readonly string[], now: number): Promise<boolean> {
  if (!owned(owner) || !ids.length) return true;
  try {
    const res = await bounded(supabaseAdmin().from('mind_nodes').update({ deleted_at: now }).eq('user_id', owner).in('id', [...ids]) as PromiseLike<Res>);
    if (res === TIMED_OUT) return false;
    if (res.error) {
      // a database without the column cannot mark; the caller goes straight to removing the rows
      fail('mind_nodes.deleted_at', res.error);
      return columnMissing(res.error);
    }
    return true;
  } catch (e) {
    fail('mind_nodes.deleted_at', e);
    return false;
  }
}

/**
 * Remove memory rows and the edges that touch them, and tombstone them so the Mind Graph's extraction never learns
 * the same thing back (when `tombstones` are given: a deletion the person asked for, not an expiry).
 */
/**
 * What the owner has had Socria forget (lib/mind/types.ts fingerprints, and lib/memory/learn.ts memory stones). Learning
 * never makes these again; only the person's own words can. A database without the table has forgotten nothing; any
 * other failure is null, and the caller learns nothing new rather than risk bringing back what was deleted.
 */
export async function tombstonesOf(owner: string): Promise<Set<string> | null> {
  if (!owned(owner)) return null;
  try {
    const res = await bounded(supabaseAdmin().from('mind_tombstones').select('fingerprint').eq('user_id', owner).limit(20_000) as PromiseLike<Res<{ fingerprint: string }[]>>);
    if (res === TIMED_OUT) return fail('mind_tombstones', { code: 'timeout' }), null;
    if (res.error) return tableMissing(res.error) ? new Set() : (fail('mind_tombstones', res.error), null);
    return new Set((res.data ?? []).map((r) => r.fingerprint).filter((f): f is string => typeof f === 'string'));
  } catch (e) {
    fail('mind_tombstones', e);
    return null;
  }
}

export async function removeNodes(owner: string, ids: readonly string[], tombstones: readonly string[], now: number): Promise<boolean> {
  if (!owned(owner) || !ids.length) return true;
  const db = supabaseAdmin();
  try {
    if (tombstones.length) {
      const t = await bounded(
        db.from('mind_tombstones').upsert(tombstones.map((fingerprint) => ({ user_id: owner, fingerprint, created_at: now })), { onConflict: 'user_id,fingerprint' }) as PromiseLike<Res>
      );
      if (t === TIMED_OUT || t.error) return t !== TIMED_OUT && fail('mind_tombstones', t.error), false;
    }
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const a = await bounded(db.from('mind_edges').delete().eq('user_id', owner).in('source_id', chunk) as PromiseLike<Res>);
      const b = await bounded(db.from('mind_edges').delete().eq('user_id', owner).in('target_id', chunk) as PromiseLike<Res>);
      const c = await bounded(db.from('mind_stale').delete().eq('user_id', owner).in('node_id', chunk) as PromiseLike<Res>);
      for (const [name, r] of [['mind_edges', a], ['mind_edges', b], ['mind_stale', c]] as const) {
        if (r === TIMED_OUT) return false;
        if (r.error && !tableMissing(r.error)) return fail(name, r.error), false;
      }
      const n = await bounded(db.from('mind_nodes').delete().eq('user_id', owner).in('id', chunk) as PromiseLike<Res>);
      if (n === TIMED_OUT || n.error) return n !== TIMED_OUT && fail('mind_nodes', n.error), false;
    }
    return true;
  } catch (e) {
    fail('mind_nodes', e);
    return false;
  }
}

/** Memories marked deleted whose removal did not finish (a timeout, a crash): for the background pass to complete. */
export async function unfinishedDeletions(owner: string): Promise<string[]> {
  if (!owned(owner)) return [];
  try {
    const res = await bounded(
      supabaseAdmin().from('mind_nodes').select('id').eq('user_id', owner).not('deleted_at', 'is', null).limit(500) as PromiseLike<Res<{ id: string }[]>>
    );
    if (res === TIMED_OUT || res.error) return [];
    return (res.data ?? []).map((r) => r.id);
  } catch {
    return [];
  }
}

/** How far back the background pass looks for owners whose products taught their memory something. */
export const TIDY_LEARNED_WITHIN_MS = 2 * 86_400_000;

/**
 * Owners for the background pass, bounded: memories still being deleted, memories past their expiry, and owners
 * whose products learned something recently (whose readings may need merging or restaging). In that order, so the
 * work a person asked for comes first.
 */
export async function ownersToTidy(now: number, limit = 50): Promise<string[]> {
  const owners = new Set<string>();
  try {
    const db = supabaseAdmin();
    const a = await bounded(db.from('mind_nodes').select('user_id').not('deleted_at', 'is', null).limit(limit) as PromiseLike<Res<{ user_id: string }[]>>);
    const b = await bounded(db.from('mind_nodes').select('user_id').lt('expires_at', now).limit(limit) as PromiseLike<Res<{ user_id: string }[]>>);
    const c = await bounded(
      db.from('memory_audit').select('user_id').eq('action', 'learn').gt('at', now - TIDY_LEARNED_WITHIN_MS).order('at', { ascending: false }).limit(limit * 4) as PromiseLike<
        Res<{ user_id: string }[]>
      >
    );
    const add = (r: Res<{ user_id: string }[]> | typeof TIMED_OUT) => {
      if (r === TIMED_OUT || r.error) return;
      for (const row of r.data ?? []) if (owned(row.user_id)) owners.add(row.user_id);
    };
    add(a);
    add(b);
    add(c);
  } catch (e) {
    fail('mind_nodes', e);
  }
  return [...owners].slice(0, limit);
}

/**
 * A person's account is being deleted: what they contributed to organisations' memory.
 *
 * A contribution still waiting for an admin, or one an admin rejected, was never the organisation's: it goes, with
 * its earlier versions and embeddings. One the organisation approved is the organisation's knowledge now — personal
 * and sensitive content can never be written there (lib/memory/policy.ts mayWrite) — so it stays, with the person's
 * id taken off it, off the organisation's earlier versions and off the organisation's audit log.
 *
 * Throws when any part fails, so the account deletion stops and says so rather than report a success that did not
 * happen. A database without Socria Memory's columns or tables holds no contribution of theirs.
 */
export async function purgeAuthor(userId: string, now: number): Promise<{ removed: number; anonymised: number }> {
  if (!owned(userId) || userId.startsWith('org:')) throw new Error('memory purge: not a person');
  const db = supabaseAdmin();
  const res = (await db.from('mind_nodes').select('user_id, id, approval').eq('author_id', userId).like('user_id', 'org:%').limit(10_000)) as Res<
    { user_id: string; id: string; approval?: string | null }[]
  >;
  if (res.error) {
    if (tableMissing(res.error) || columnMissing(res.error)) return { removed: 0, anonymised: 0 };
    throw new Error(`memory purge: ${res.error.code ?? 'error'}`);
  }
  const waiting = new Map<string, string[]>();
  let kept = 0;
  for (const r of res.data ?? []) {
    if (!r.user_id.startsWith('org:')) continue;
    if (r.approval === 'pending' || r.approval === 'rejected') waiting.set(r.user_id, [...(waiting.get(r.user_id) ?? []), r.id]);
    else kept++;
  }
  let removed = 0;
  for (const [owner, ids] of waiting) {
    if (!(await purgeDerived(owner, ids)) || !(await removeNodes(owner, ids, [], now))) throw new Error('memory purge: contribution');
    removed += ids.length;
  }
  const steps: [string, Record<string, null>, string][] = [
    ['mind_nodes', { author_id: null }, 'author_id'],
    ['memory_versions', { changed_by: null }, 'changed_by'],
    ['memory_audit', { actor: null }, 'actor'],
  ];
  for (const [table, patch, column] of steps) {
    const r = (await db.from(table).update(patch).eq(column, userId).like('user_id', 'org:%')) as Res;
    if (r.error && !tableMissing(r.error) && !columnMissing(r.error)) throw new Error(`memory purge: ${table} ${r.error.code ?? 'error'}`);
  }
  return { removed, anonymised: kept };
}
