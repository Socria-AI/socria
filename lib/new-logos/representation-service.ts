// lib/new-logos/representation-service.ts — A WORKSPACE'S COMPONENTS, READ AND CHANGED (server side, any store).
//
// A workspace is a conversation's space (c:<conversation id>) or an objective's (o:<objective node id>). Every change
// to its components goes through the one operation system (representation-ops.ts): the person's own (made directly,
// by a command, or from the Smart Omnibox), the assistant's turns (a conversation's only: they are taken in with the
// conversation's messages, which the other interface reads), and undoing. Every write is compare-and-swap on the
// record's version: the person's batch made from a stale copy is refused (the page merges and sends it again); the
// assistant's turn and an undo are made again on the newer record. Only the workspace's owner reads or changes it.

import type { NlErrorCode, Result } from './ops';
import { EMPTY_REPRESENTATION, sanitizeRepresentation, type Representation } from './representation';
import { EMPTY_RECORD, REP_OP_LIMIT, commit, revertTo, sanitizeLog, scenarioAct, scenarioCommit, stateAfter, type LogEntry, type RepApply, type RepOp, type RepRecord, type ScenarioAction } from './representation-ops';
import { SCENARIO_ID_RE, restoreOps, sanitizeScenarios } from './scenarios';
import { timelineOf, type ReplayEvent } from './replay';
import { ACROSS_LIMITS, acrossOf, type Across } from './across';
import { WORKSPACE_KEY_RE, type RepresentationStore } from './representation-store';
import { findAcross, searchWords } from './outline';
import { rankWork, type WorkHit } from './ideas/discovery';

export const CONVERSATION_ID_RE = /^[A-Za-z0-9_-]{1,120}$/;
export { WORKSPACE_KEY_RE };
const fail = <T>(code: NlErrorCode, message: string): Result<T> => ({ ok: false, error: { code, message } });
const done = <T>(value: T): Result<T> => ({ ok: true, value });

export interface Loaded {
  record: RepRecord;
  version: number;
}

/** What the page is sent of the log: what each batch did, in words — never the before-images. */
export interface LogLine {
  id: string;
  at: number;
  by: 'ai' | 'person';
  turn?: string;
  summary: string;
  read?: string;
  /** an undo: the entries it reversed */
  undoes?: string[];
  /** made in a scenario */
  scenario?: string;
}
export const logLines = (log: readonly LogEntry[]): LogLine[] =>
  log.map(({ id, at, by, turn, summary, read, undoes, scenario }) => ({ id, at, by, ...(turn ? { turn } : {}), summary, ...(read ? { read } : {}), ...(undoes?.length ? { undoes } : {}), ...(scenario ? { scenario } : {}) }));

/** A stored record, checked again on the way out of the database. */
export function cleanRecord(raw: unknown): RepRecord {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const scenarios = sanitizeScenarios(o.scenarios);
  return { rep: sanitizeRepresentation(o.rep), log: sanitizeLog(o.log), ...(scenarios.length ? { scenarios } : {}) };
}

const emptyLoaded = (): Loaded => ({ record: { rep: { ...EMPTY_REPRESENTATION, items: [], relations: [], variables: [], turns: [] }, log: [], scenarios: [] }, version: 0 });

async function read(store: RepresentationStore, userId: string, key: string): Promise<Loaded> {
  const s = await store.read(userId, key);
  return s ? { record: cleanRecord(s.record), version: s.version } : emptyLoaded();
}

/** A workspace's components: empty (version 0) for one with none yet, or one not yet saved. */
export async function loadRepresentation(store: RepresentationStore, userId: string, key: string): Promise<Result<Loaded>> {
  if (!WORKSPACE_KEY_RE.test(key)) return fail('invalid', 'Which workspace?');
  // a record exists only for a workspace this person owns (writes check it), and is read by owner: none means empty
  return done(await read(store, userId, key));
}

// 'turn': a message of the person's carried out by a command here (a model, a computation), taken in so it is not
// shown again as an exchange still waiting. Only one, and only with the change made in answer to it: a message is
// never marked as taken in on its own.
// 'attend' and 'allocate': where the person puts a component in their attention (opened, folded away) and the
// workspace's standing instructions ("from now on, keep it simple"): presentation and purpose, undone like any change.
const PERSON_OPS = new Set(['add', 'update', 'status', 'answer', 'remove', 'merge', 'relate', 'unrelate', 'model', 'keep', 'view', 'reviewed', 'put', 'tension', 'reject', 'link', 'unlink', 'turn', 'attend', 'allocate']);

/** The person's operations, in shape: a list of known operations, within the batch limit. Their content is checked when applied. */
export function parsePersonOps(raw: unknown): { ok: true; ops: RepOp[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || !raw.length) return { ok: false, error: 'Nothing to change.' };
  if (raw.length > REP_OP_LIMIT) return { ok: false, error: 'Too many changes at once.' };
  for (const o of raw) if (!o || typeof o !== 'object' || Array.isArray(o) || !PERSON_OPS.has(String((o as Record<string, unknown>).op))) return { ok: false, error: 'That is not a change this can make.' };
  const turns = raw.filter((o) => (o as Record<string, unknown>).op === 'turn').length;
  if (turns > 1 || (turns === 1 && turns === raw.length)) return { ok: false, error: 'That is not a change this can make.' };
  return { ok: true, ops: raw as RepOp[] };
}

export interface Applied {
  loaded: Loaded;
  entry: LogEntry | null;
  result: RepApply;
}

const notYours = (key: string) => fail<never>(key.startsWith('c:') ? 'conversation_unknown' : 'not_found', key.startsWith('c:') ? 'This conversation is not on this account.' : 'This workspace is not on this account.');

/** The person's batch, made on the version they saw. A stale version is a conflict: the page reads again and resends. */
export async function personBatch(store: RepresentationStore, userId: string, key: string, rawOps: unknown, version: unknown, now: number, summary?: string, scenario?: unknown): Promise<Result<Applied>> {
  if (!WORKSPACE_KEY_RE.test(key)) return fail('invalid', 'Which workspace?');
  const parsed = parsePersonOps(rawOps);
  if (!parsed.ok) return fail('invalid', parsed.error);
  if (!(await store.owns(userId, key))) return notYours(key);
  const at = await read(store, userId, key);
  if (typeof version !== 'number' || version !== at.version) return fail('conflict', 'Changed elsewhere since this was read.');
  if (scenario !== undefined && scenario !== null && (typeof scenario !== 'string' || !SCENARIO_ID_RE.test(scenario))) return fail('invalid', 'Which scenario?');
  const ctx = { by: 'person' as const, at: now, ...(summary ? { summary: summary.slice(0, 200) } : {}) };
  const made = typeof scenario === 'string' ? scenarioCommit(at.record, scenario, parsed.ops, ctx) : commit(at.record, parsed.ops, ctx);
  const why = (made as { error?: string }).error;
  if (why) return fail('not_found', why);
  const { record, result, entry } = made;
  if (!entry) return done({ loaded: at, entry: null, result });
  const v = await store.write(userId, key, record, at.version, now);
  if (v === null) return fail('conflict', 'Changed elsewhere since this was read.');
  return done({ loaded: { record, version: v }, entry, result });
}

/** Back to how it was before a logged batch. Made again on a newer record if one is saved first. */
export async function undoBatch(store: RepresentationStore, userId: string, key: string, entryId: unknown, now: number): Promise<Result<{ loaded: Loaded; entry: LogEntry | null }>> {
  if (!WORKSPACE_KEY_RE.test(key) || typeof entryId !== 'string') return fail('invalid', 'Which change?');
  if (!(await store.owns(userId, key))) return notYours(key);
  for (let attempt = 0; attempt < 3; attempt++) {
    const at = await read(store, userId, key);
    const r = revertTo(at.record, entryId, 'person', now);
    if (!r) return fail('not_found', 'That change is no longer in the history.');
    const v = await store.write(userId, key, r.record, at.version, now);
    if (v !== null) return done({ loaded: { record: r.record, version: v }, entry: r.entry });
  }
  return fail('conflict', 'Changed elsewhere while undoing. Try again.');
}

/**
 * The assistant's turn in a conversation's workspace: its operations (already read leniently from what it sent)
 * applied as the assistant's, with the person's message taken in. Made again on a newer record if the person changed
 * something meanwhile.
 */
export async function assistantTurn(
  store: RepresentationStore,
  userId: string,
  key: string,
  ops: RepOp[],
  ctx: { at: number; turn: string; read?: string; /** earlier messages the assistant read and took in with this turn */ alsoTaken?: string[]; /** made in this scenario */ scenario?: string }
): Promise<Result<Applied & { before: Representation }>> {
  if (!WORKSPACE_KEY_RE.test(key) || !key.startsWith('c:')) return fail('invalid', 'Which conversation?');
  if (!(await store.owns(userId, key))) return notYours(key);
  const all = turnOps(ops, ctx);
  for (let attempt = 0; attempt < 3; attempt++) {
    const at = await read(store, userId, key);
    const tctx = { by: 'ai' as const, at: ctx.at, turn: ctx.turn, ...(ctx.read ? { read: ctx.read } : {}) };
    const made = ctx.scenario ? scenarioCommit(at.record, ctx.scenario, all, tctx) : commit(at.record, all, tctx);
    const why = (made as { error?: string }).error;
    if (why) return fail('not_found', why);
    const { record, result, entry } = made;
    if (!entry) return done({ loaded: at, entry: null, result, before: at.record.rep });
    const v = await store.write(userId, key, record, at.version, ctx.at);
    if (v !== null) return done({ loaded: { record, version: v }, entry, result, before: at.record.rep });
  }
  return fail('conflict', 'Changed elsewhere while this turn was being taken in. Try again.');
}

export { EMPTY_RECORD };

/**
 * A turn taken in where the workspaces' table does not exist yet: the same operations and rules, applied to the
 * representation the page holds, and nothing written (the page keeps the result on the device until storage exists).
 * The conversation itself is saved as always; only its picture waits.
 */
export function localTurn(held: RepRecord, ops: RepOp[], ctx: { at: number; turn: string; read?: string; alsoTaken?: string[] }): Applied & { before: Representation; all: RepOp[] } {
  const all = turnOps(ops, ctx);
  const { record, result, entry } = commit(held, all, { by: 'ai', at: ctx.at, turn: ctx.turn, ...(ctx.read ? { read: ctx.read } : {}) });
  return { loaded: { record, version: 0 }, entry, result, before: held.rep, all };
}

/** A turn's operations with the messages it takes in marked first (so they are not shown again as waiting). */
export const turnOps = (ops: readonly RepOp[], ctx: { turn: string; alsoTaken?: string[] }): RepOp[] => [...(ctx.alsoTaken ?? []).map((message): RepOp => ({ op: 'turn', message })), { op: 'turn', message: ctx.turn }, ...ops];

// ── scenarios, history, restoring ────────────────────────────────────

/** The scenario actions a request may ask for, in shape (their content is checked when they run). */
export function parseScenarioAction(raw: unknown): ScenarioAction | null {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!o) return null;
  if (o.action === 'create' && typeof o.name === 'string' && o.name.trim()) {
    const ops = Array.isArray(o.ops) ? parsePersonOps(o.ops) : null;
    if (ops && !ops.ok) return null;
    return { action: 'create', name: o.name, ...(typeof o.assuming === 'string' ? { assuming: o.assuming } : {}), ...(typeof o.from === 'string' && /^[a-z0-9]{1,40}$/.test(o.from) ? { from: o.from } : {}), ...(ops?.ok ? { ops: ops.ops } : {}), ...(o.pin === true ? { pin: true } : {}) };
  }
  if ((o.action === 'discard' || o.action === 'rename') && typeof o.id === 'string' && SCENARIO_ID_RE.test(o.id)) return o.action === 'discard' ? { action: 'discard', id: o.id } : typeof o.name === 'string' ? { action: 'rename', id: o.id, name: o.name } : null;
  return null;
}

/** A scenario made, discarded or renamed, on the version the person saw. */
export async function scenarioAction(store: RepresentationStore, userId: string, key: string, raw: unknown, version: unknown, now: number): Promise<Result<{ loaded: Loaded; entry: LogEntry | null; id?: string }>> {
  if (!WORKSPACE_KEY_RE.test(key)) return fail('invalid', 'Which workspace?');
  const a = parseScenarioAction(raw);
  if (!a) return fail('invalid', 'That is not something a scenario can do.');
  if (!(await store.owns(userId, key))) return notYours(key);
  const at = await read(store, userId, key);
  if (typeof version !== 'number' || version !== at.version) return fail('conflict', 'Changed elsewhere since this was read.');
  const r = scenarioAct(at.record, a, { by: 'person', at: now });
  if (r.error) return fail(a.action === 'create' && !/history/.test(r.error) ? 'limit' : 'not_found', r.error);
  if (!r.entry) return done({ loaded: at, entry: null, ...(r.id ? { id: r.id } : {}) });
  const v = await store.write(userId, key, r.record, at.version, now);
  if (v === null) return fail('conflict', 'Changed elsewhere since this was read.');
  return done({ loaded: { record: r.record, version: v }, entry: r.entry, ...(r.id ? { id: r.id } : {}) });
}

/** How the reasoning came to be as it is: the log as meaningful events; and, for one of them, the state just after it. */
export async function historyOf(store: RepresentationStore, userId: string, key: string, entryId?: string): Promise<Result<{ events: ReplayEvent[]; state?: Representation }>> {
  if (!WORKSPACE_KEY_RE.test(key)) return fail('invalid', 'Which workspace?');
  if (!(await store.owns(userId, key))) return notYours(key);
  const at = await read(store, userId, key);
  const events = timelineOf(at.record);
  if (!entryId) return done({ events });
  const state = stateAfter(at.record, entryId);
  if (!state) return fail('not_found', 'That moment is no longer in the history.');
  return done({ events, state });
}

/**
 * What this workspace's reasoning has to do with the person's other workspaces (lib/new-logos/across.ts): read from
 * their own records only, the most recently changed first, the original of each (not its scenarios). `ids`: only these
 * components here.
 */
export async function acrossFor(store: RepresentationStore, userId: string, key: string, ids?: readonly string[]): Promise<Result<{ found: Across[]; looked: number }>> {
  if (!WORKSPACE_KEY_RE.test(key)) return fail('invalid', 'Which workspace?');
  if (!(await store.owns(userId, key))) return notYours(key);
  const at = await read(store, userId, key);
  const rows = await store.list(userId, ACROSS_LIMITS.workspaces + 1);
  const others = rows.filter((r) => r.key !== key).map((r) => ({ key: r.key, rep: cleanRecord(r.record).rep }));
  return done({ found: acrossOf(at.record.rep, key, others, { ids: ids?.filter((x) => typeof x === 'string' && /^[a-z0-9_]{1,60}$/i.test(x)).slice(0, 60) }), looked: others.length });
}

/** Components across the person's own workspaces that hold every word searched for (the dock's Search panel). */
export async function searchWorkspaces(store: RepresentationStore, userId: string, q: string): Promise<Result<{ found: ReturnType<typeof findAcross>; looked: number }>> {
  const words = searchWords(String(q ?? '').slice(0, 200));
  if (!words.length) return done({ found: [], looked: 0 });
  const rows = await store.list(userId, 100);
  return done({ found: findAcross(rows.map((r) => ({ key: r.key, rep: cleanRecord(r.record).rep })), words, 30), looked: rows.length });
}

/** Components of the person's other workspaces that bear on an exploration (lib/new-logos/ideas/discovery.ts rankWork): their own rows only. */
export async function relatedWork(store: RepresentationStore, userId: string, words: readonly string[], hereKey: string): Promise<WorkHit[]> {
  if (!words.length) return [];
  const rows = await store.list(userId, 100);
  return rankWork(rows.map((r) => ({ key: r.key, rep: cleanRecord(r.record).rep })), words, hereKey);
}

/** Back to how it was just after a logged change, as a change of its own (so it can be undone in turn). */
export async function restoreTo(store: RepresentationStore, userId: string, key: string, entryId: unknown, version: unknown, now: number): Promise<Result<Applied>> {
  if (!WORKSPACE_KEY_RE.test(key) || typeof entryId !== 'string') return fail('invalid', 'Which moment?');
  if (!(await store.owns(userId, key))) return notYours(key);
  const at = await read(store, userId, key);
  if (typeof version !== 'number' || version !== at.version) return fail('conflict', 'Changed elsewhere since this was read.');
  const earlier = stateAfter(at.record, entryId);
  if (!earlier) return fail('not_found', 'That moment is no longer in the history.');
  const target = at.record.log.find((e) => e.id === entryId);
  const ops = restoreOps(at.record.rep, earlier);
  const { record, result, entry } = commit(at.record, ops, { by: 'person', at: now, summary: `Restored the picture to just after: ${(target?.summary ?? 'an earlier change').replace(/\.$/, '').slice(0, 140)}` });
  if (!entry) return done({ loaded: at, entry: null, result });
  const v = await store.write(userId, key, record, at.version, now);
  if (v === null) return fail('conflict', 'Changed elsewhere since this was read.');
  return done({ loaded: { record, version: v }, entry, result });
}
