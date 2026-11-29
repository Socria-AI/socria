// lib/new-logos/device-record.ts — A WORKSPACE'S COMPONENTS KEPT ON THE DEVICE, while the workspaces' table does not
// exist on the database yet.
//
// The canvas never falls back to answering in messages: a question is composed onto the canvas whether or not its
// storage is set up. Until it is, the page holds the workspace's record (its representation and its log) itself, in
// this browser, as the canvas layout already does (components/new-logos/canvas/useLayout.ts), and changes it with
// the same pure functions the server uses (representation-ops.ts): the person's changes, the assistant's turns (the
// route checks and returns the operations; the page applies them), undo, redo and restoring an earlier state. The
// conversation's messages are saved through the conversation API as always; only the picture waits for storage.
//
// Pure, apart from the two storage helpers at the end, which never throw.

import { sanitizeRepresentation, type Representation } from './representation';
import { EMPTY_RECORD, commit, revertTo, sanitizeLog, stateAfter, type LogEntry, type RepApply, type RepOp, type RepRecord } from './representation-ops';
import { restoreOps } from './scenarios';

export const deviceKey = (key: string) => `nl.rep.device.${key}`;
/** past this, the oldest history is let go before writing (the representation itself is always kept) */
const MAX_CHARS = 1_500_000;

/** A record read back from storage: anything unusable left out, nothing malformed kept. */
export function readDeviceRecord(raw: string | null | undefined): RepRecord {
  if (!raw) return { rep: { ...EMPTY_RECORD.rep, items: [], relations: [], variables: [], turns: [] }, log: [] };
  try {
    const o = JSON.parse(raw) as { rep?: unknown; log?: unknown };
    return { rep: sanitizeRepresentation(o?.rep), log: sanitizeLog(o?.log) };
  } catch {
    return { rep: { ...EMPTY_RECORD.rep, items: [], relations: [], variables: [], turns: [] }, log: [] };
  }
}

/** The record as text to store, with the oldest history let go when it would not fit. */
export function deviceRecordText(record: RepRecord): string {
  let log = record.log;
  let text = JSON.stringify({ rep: record.rep, log });
  while (text.length > MAX_CHARS && log.length) {
    log = log.slice(Math.ceil(log.length / 4));
    text = JSON.stringify({ rep: record.rep, log });
  }
  return text;
}

export interface DeviceChange {
  record: RepRecord;
  entry: LogEntry | null;
  result?: RepApply;
}

/** The person's operations. */
export function devicePerson(record: RepRecord, ops: readonly RepOp[], at: number, summary?: string): DeviceChange {
  const { record: next, entry, result } = commit(record, ops, { by: 'person', at, ...(summary ? { summary: summary.slice(0, 200) } : {}) });
  return { record: next, entry, result };
}

/** The assistant's turn, as the route checked it: its operations (the messages it takes in marked first) applied here. */
export function deviceTurn(record: RepRecord, ops: readonly RepOp[], ctx: { at: number; turn: string; read?: string }): DeviceChange {
  const { record: next, entry, result } = commit(record, ops, { by: 'ai', at: ctx.at, turn: ctx.turn, ...(ctx.read ? { read: ctx.read } : {}) });
  return { record: next, entry, result };
}

/** Back to before a logged change (itself a change, so it can be undone again: redo). */
export function deviceUndo(record: RepRecord, entryId: string, at: number): DeviceChange | null {
  const r = revertTo(record, entryId, 'person', at);
  return r ? { record: r.record, entry: r.entry } : null;
}

/** Back to just after a logged change, as a change of its own. */
export function deviceRestore(record: RepRecord, entryId: string, at: number): DeviceChange | null {
  const earlier = stateAfter(record, entryId);
  if (!earlier) return null;
  const target = record.log.find((e) => e.id === entryId);
  const { record: next, entry, result } = commit(record, restoreOps(record.rep, earlier), { by: 'person', at, summary: `Restored the picture to just after: ${(target?.summary ?? 'an earlier change').replace(/\.$/, '').slice(0, 140)}` });
  return { record: next, entry, result };
}

/** What the device holds for a workspace (an empty record when nothing, or when storage is refused). */
export function loadDevice(key: string): RepRecord {
  try {
    return readDeviceRecord(window.localStorage.getItem(deviceKey(key)));
  } catch {
    return readDeviceRecord(null);
  }
}

/** Kept on the device; false when the browser refused (the record then lasts for this visit). */
export function saveDevice(key: string, record: RepRecord): boolean {
  try {
    window.localStorage.setItem(deviceKey(key), deviceRecordText(record));
    return true;
  } catch {
    return false;
  }
}

/** Just the representation, for a preview elsewhere (an objective's canvas showing a conversation's picture). */
export const deviceRep = (key: string): Representation => loadDevice(key).rep;
