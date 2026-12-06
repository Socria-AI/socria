'use client';
// components/new-logos/represent/useRepresentation.ts — A WORKSPACE'S COMPONENTS, in the page (a conversation's space,
// key c:<id>, or an objective's, key o:<id>).
//
// Read once; changed by the person through the one operation system, shown at once and saved after (the same pure
// applyRepOps runs here and on the server, so what is shown is what will be saved); changed by the assistant through
// a turn (POST /api/new-logos/represent); reversed through the log. The person's changes are saved one batch at a
// time, on the version held: a batch refused because the representation changed meanwhile (the assistant's turn
// landing) is made again on the newer state and sent again, so nothing the person did is lost or applied twice.
//
// Before the workspaces' table exists on the database, the record is kept on this device (lib/new-logos/device-record.ts)
// and changed here by the same pure functions: a question is still composed onto the canvas (the route checks the
// turn against the representation sent with it and returns its operations), and undo, redo and restoring work as
// they do once it is stored. Nothing is ever answered as a message instead.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_REPRESENTATION, sanitizeRepresentation, type Changes, type Representation } from '@/lib/new-logos/representation';
import { deltaOf, materialise, sanitizeScenarios, type Scenario } from '@/lib/new-logos/scenarios';
import { applyRepOps, type RepOp } from '@/lib/new-logos/representation-ops';
import { coalesce, type ArtifactOp } from '@/lib/new-logos/artifact-ops';
import { logLines, type LogLine } from '@/lib/new-logos/representation-service';
import type { RepRecord } from '@/lib/new-logos/representation-ops';
import { devicePerson, deviceRestore, deviceTurn, deviceUndo, loadDevice, saveDevice } from '@/lib/new-logos/device-record';

export interface TurnAnswer {
  ok: true;
  record: string;
  entry: { id: string; summary: string; read: string } | null;
  changes: Changes;
  near: [string, string][];
  alternatives: { label: string; ask: string }[];
  /** workspace commands the assistant asked for, to be planned and run by the operation engine */
  commands: unknown[];
  /** the turn's allocation, as the page is told it (lib/new-logos/allocator/allocator.ts allocationSummary) */
  allocation?: { intent?: string; responsibility?: string; explicit?: Record<string, string> | null; target?: string[]; generation?: { move?: string } | null } | null;
  /** something the turn says plainly instead of changing anything (a check that could not be made) */
  notice?: string;
}
export type TurnFailure = { ok: false; status: number; error: string; setup?: false };

export interface RepApi {
  /** what is shown: the original, or the scenario being looked at */
  rep: Representation;
  /** the original, always */
  base: Representation;
  scenarios: Scenario[];
  /** the scenario being looked at (changes go there), or null for the original */
  active: string | null;
  setActive: (id: string | null) => void;
  /** a scenario made, discarded or renamed (logged on the server, so undoable) */
  scenarioAction: (a: Record<string, unknown>) => Promise<{ ok: boolean; id?: string; entry?: { id: string; summary: string } | null; error?: string }>;
  /** back to just after a logged change, as a change of its own */
  restore: (entryId: string) => Promise<{ ok: boolean; entry?: { id: string; summary: string } | null; error?: string }>;
  version: number;
  log: LogLine[];
  /** null until known; false when the database has no table for it yet (the record is then kept on this device) */
  setup: boolean | null;
  loaded: boolean;
  /** items changed by the latest batch, for a quiet mark that fades */
  fresh: { added: Set<string>; revised: Set<string>; at: number };
  load: () => Promise<void>;
  /** the person's operations; in the scenario being looked at, unless `original` */
  change: (ops: RepOp[], summary?: string, opts?: { original?: boolean }) => Promise<{ ok: boolean; entry?: { id: string; summary: string } | null; error?: string }>;
  /** back to before a logged change; the undo is itself a change (its entry undoes it again: redo) */
  undo: (entryId: string) => Promise<{ ok: boolean; summary?: string; entry?: string; error?: string }>;
  turn: (body: Record<string, unknown>, signal?: AbortSignal) => Promise<TurnAnswer | TurnFailure>;
  /** the model moved or typed into (a slider, a cell): shown at once; saved as one change per burst of edits */
  modelEdit: (ops: ArtifactOp[], onSaved?: (entry: { id: string; summary: string }) => void) => void;
}

const empty = (): Representation => ({ ...EMPTY_REPRESENTATION, items: [], relations: [], variables: [], turns: [] });
const NO_FRESH = { added: new Set<string>(), revised: new Set<string>(), at: 0 };

const ACTIVE_KEY = (key: string) => `nl.scenario.${key}`;

export function useRepresentation(key: string, enabled: boolean): RepApi {
  // the original (base) and its scenarios; what is shown is the scenario being looked at, or the original
  const [base, setRep] = useState<Representation>(empty);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [active, setActiveState] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const scRef = useRef<Scenario[]>([]);
  scRef.current = scenarios;
  const setActive = useCallback(
    (id: string | null) => {
      activeRef.current = id;
      setActiveState(id);
      try {
        if (id) window.localStorage.setItem(ACTIVE_KEY(key), id);
        else window.localStorage.removeItem(ACTIVE_KEY(key));
      } catch {
        /* storage refused: the choice lasts for this visit */
      }
    },
    [key]
  );
  const rep = useMemo(() => materialise(base, scenarios.find((x) => x.id === active) ?? null), [base, scenarios, active]);
  const [version, setVersion] = useState(0);
  const [log, setLog] = useState<LogLine[]>([]);
  const [setup, setSetup] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fresh, setFresh] = useState(NO_FRESH);
  const cur = useRef({ rep: base, version });
  cur.current = { rep: base, version };
  // the record kept on this device while the database has no table for it (null once it is stored there)
  const device = useRef<RepRecord | null>(null);
  const keep = useCallback(
    (rec: RepRecord) => {
      device.current = rec;
      setRep(rec.rep);
      setVersion(0);
      setLog(logLines(rec.log));
      cur.current = { rep: rec.rep, version: 0 };
      saveDevice(key, rec);
    },
    [key]
  );
  const onDevice = useCallback(() => {
    if (!device.current) {
      device.current = loadDevice(key);
      setScenarios([]);
      scRef.current = [];
      activeRef.current = null;
      setActiveState(null);
    }
    setSetup(false);
    return device.current;
  }, [key]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const url = '/api/new-logos/representations';

  const take = useCallback((j: { representation?: unknown; version?: unknown; log?: unknown; scenarios?: unknown }) => {
    const r = sanitizeRepresentation(j.representation);
    const v = typeof j.version === 'number' ? j.version : 0;
    setRep(r);
    setVersion(v);
    if (Array.isArray(j.log)) setLog(j.log as LogLine[]);
    if (Array.isArray(j.scenarios)) {
      const scs = sanitizeScenarios(j.scenarios);
      setScenarios(scs);
      scRef.current = scs;
      // a scenario discarded (or undone away) is no longer looked at
      if (activeRef.current && !scs.some((x) => x.id === activeRef.current)) {
        activeRef.current = null;
        setActiveState(null);
      }
    }
    cur.current = { rep: r, version: v };
  }, []);

  const load = useCallback(async () => {
    const res = await fetch(`${url}?key=${encodeURIComponent(key)}`, { cache: 'no-store' }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (j?.setup === false) {
      // held on this device until storage exists
      device.current = null;
      const rec = onDevice();
      setRep(rec.rep);
      setVersion(0);
      setLog(logLines(rec.log));
      cur.current = { rep: rec.rep, version: 0 };
    } else if (j?.ok) {
      device.current = null;
      take(j);
      setSetup(true);
      // the scenario looked at last time, if it is still there
      try {
        const was = window.localStorage.getItem(ACTIVE_KEY(key));
        const scs = sanitizeScenarios(j.scenarios);
        if (was && scs.some((x) => x.id === was)) {
          activeRef.current = was;
          setActiveState(was);
        }
      } catch {
        /* storage refused */
      }
    }
    setLoaded(true);
  }, [url, key, take, onDevice]);

  useEffect(() => {
    if (!enabled) return;
    setLoaded(false);
    void load();
  }, [enabled, load]);

  const mark = useCallback((c: { added?: string[]; revised?: string[] } | null | undefined) => {
    if (!c) return;
    setFresh({ added: new Set(c.added ?? []), revised: new Set(c.revised ?? []), at: Date.now() });
  }, []);

  /** Apply operations where they belong (the scenario looked at, or the original), shown at once. */
  const applyLocal = useCallback((ops: RepOp[], at: number, scenario: string | null, baseRep: Representation, scs: Scenario[]) => {
    const sc = scenario ? scs.find((x) => x.id === scenario) : undefined;
    if (!sc) {
      const local = applyRepOps(baseRep, ops, { by: 'person', at });
      setRep(local.rep);
      cur.current = { ...cur.current, rep: local.rep };
      return local;
    }
    const local = applyRepOps(materialise(baseRep, sc), ops, { by: 'person', at });
    const next = scs.map((x) => (x.id === sc.id ? { ...x, delta: deltaOf(baseRep, local.rep) } : x));
    setScenarios(next);
    scRef.current = next;
    return local;
  }, []);

  const change = useCallback<RepApi['change']>(
    (ops, summary, opts) => {
      const at = Date.now();
      if (device.current) {
        const made = devicePerson(device.current, ops, at, summary);
        if (made.entry) {
          keep(made.record);
          mark({ added: made.result?.changes.added, revised: made.result?.changes.revised });
        }
        return Promise.resolve({ ok: true, entry: made.entry ? { id: made.entry.id, summary: made.entry.summary } : null });
      }
      const scenario = opts?.original ? null : activeRef.current;
      // shown at once
      const local = applyLocal(ops, at, scenario, cur.current.rep, scRef.current);
      mark({ added: local.changes.added, revised: local.changes.revised });
      const run = async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ops, version: cur.current.version, ...(summary ? { summary } : {}), ...(scenario ? { scenario } : {}) }) }).catch(() => null);
          const j = res ? await res.json().catch(() => null) : null;
          if (res?.ok && j?.ok) {
            take(j);
            return { ok: true, entry: j.entry ?? null };
          }
          if (res?.status === 409 && j?.representation) {
            // changed meanwhile: this change made again on the newer state, and sent again
            const fresher = sanitizeRepresentation(j.representation);
            const freshScs = sanitizeScenarios(j.scenarios);
            setVersion(j.version);
            if (Array.isArray(j.log)) setLog(j.log);
            cur.current = { rep: fresher, version: j.version };
            applyLocal(ops, at, scenario, fresher, freshScs);
            continue;
          }
          if (j?.setup === false) setSetup(false);
          // refused or failed: back to what is saved
          await load();
          return { ok: false, error: typeof j?.error === 'string' ? j.error : 'Not saved. Try again.' };
        }
        await load();
        return { ok: false, error: 'Changed elsewhere meanwhile. Try again.' };
      };
      const p = queue.current.then(run, run);
      queue.current = p.catch(() => undefined);
      return p;
    },
    [url, key, take, load, mark, applyLocal, keep]
  );

  /** A scenario action, or a restore: sent on the version held, taken back whole. */
  const post = useCallback(
    async (path: string, body: Record<string, unknown>) => {
      await queue.current;
      if (device.current) {
        if (path !== 'restore' || typeof body.entry !== 'string') return { ok: false, error: 'Scenarios are kept once workspace storage is set up on this database.' };
        const made = deviceRestore(device.current, body.entry, Date.now());
        if (!made) return { ok: false, error: 'That moment is no longer in the history.' };
        if (made.entry) keep(made.record);
        return { ok: true, entry: made.entry ? { id: made.entry.id, summary: made.entry.summary } : null };
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(`${url}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, version: cur.current.version, ...body }) }).catch(() => null);
        const j = res ? await res.json().catch(() => null) : null;
        if (res?.ok && j?.ok) {
          take(j);
          return { ok: true, ...(typeof j.id === 'string' ? { id: j.id as string } : {}), entry: j.entry ?? null };
        }
        if (res?.status === 409 && j?.representation) {
          take(j);
          continue;
        }
        return { ok: false, error: typeof j?.error === 'string' ? j.error : 'That could not be done. Try again.' };
      }
      return { ok: false, error: 'Changed elsewhere meanwhile. Try again.' };
    },
    [url, key, take, keep]
  );
  const scenarioAction = useCallback<RepApi['scenarioAction']>((a) => post('scenarios', a), [post]);
  const restore = useCallback<RepApi['restore']>((entryId) => post('restore', { entry: entryId }), [post]);

  const undo = useCallback<RepApi['undo']>(
    async (entryId) => {
      await queue.current;
      if (device.current) {
        const before = device.current.rep;
        const made = deviceUndo(device.current, entryId, Date.now());
        if (!made) return { ok: false, error: 'That change is no longer in the history.' };
        keep(made.record);
        const after = made.record.rep;
        mark({ revised: after.items.filter((i) => before.items.some((b) => b.id === i.id && JSON.stringify(b) !== JSON.stringify(i))).map((i) => i.id), added: after.items.filter((i) => !before.items.some((b) => b.id === i.id)).map((i) => i.id) });
        return { ok: true, summary: made.entry?.summary, entry: made.entry?.id };
      }
      const res = await fetch(`${url}/undo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, entry: entryId }) }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (res?.ok && j?.ok) {
        const before = cur.current.rep;
        take(j);
        const after = sanitizeRepresentation(j.representation);
        mark({ revised: after.items.filter((i) => before.items.some((b) => b.id === i.id && JSON.stringify(b) !== JSON.stringify(i))).map((i) => i.id), added: after.items.filter((i) => !before.items.some((b) => b.id === i.id)).map((i) => i.id) });
        return { ok: true, summary: j.entry?.summary, entry: j.entry?.id };
      }
      return { ok: false, error: typeof j?.error === 'string' ? j.error : 'Not undone. Try again.' };
    },
    [url, key, take, mark, keep]
  );

  const turn = useCallback<RepApi['turn']>(
    async (body, signal) => {
      try {
        if (!key.startsWith('c:')) return { ok: false, status: 400, error: 'Questions to the assistant are asked in a conversation.' };
        for (let attempt = 0; attempt < 2; attempt++) {
          const held = device.current;
          const res = await fetch('/api/new-logos/represent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ conversationId: key.slice(2), ...(activeRef.current && !held ? { scenario: activeRef.current } : {}), ...body, ...(held ? { local: { representation: held.rep } } : {}) }),
            signal,
          });
          const j = await res.json().catch(() => null);
          if (res.ok && j?.ok) {
            if (held && j.persisted === false && j.local && Array.isArray(j.local.ops)) {
              // composed against what this device holds: the same operations applied to its record (history, undo)
              const made = deviceTurn(device.current ?? held, j.local.ops, { at: Number(j.local.at) || Date.now(), turn: String(j.local.turn ?? ''), ...(typeof j.local.read === 'string' ? { read: j.local.read } : {}) });
              keep(made.record);
              const entry = made.entry ? { id: made.entry.id, summary: made.entry.summary, read: made.entry.read ?? '' } : null;
              mark(j.changes);
              return { ok: true, record: String(j.record ?? ''), entry, changes: j.changes, near: Array.isArray(j.near) ? j.near : [], alternatives: Array.isArray(j.alternatives) ? j.alternatives : [], commands: Array.isArray(j.commands) ? j.commands : [], allocation: j.allocation ?? null, ...(typeof j.notice === 'string' ? { notice: j.notice } : {}) };
            }
            device.current = null;
            take(j);
            mark(j.changes);
            return { ok: true, record: String(j.record ?? ''), entry: j.entry ?? null, changes: j.changes, near: Array.isArray(j.near) ? j.near : [], alternatives: Array.isArray(j.alternatives) ? j.alternatives : [], commands: Array.isArray(j.commands) ? j.commands : [], allocation: j.allocation ?? null, ...(typeof j.notice === 'string' ? { notice: j.notice } : {}) };
          }
          // no table for it yet: composed again against what this device holds (never answered as a message)
          if (j?.setup === false && !held) {
            onDevice();
            continue;
          }
          return { ok: false, status: res.status, error: typeof j?.error === 'string' ? j.error : '' };
        }
        return { ok: false, status: 503, error: 'The canvas could not be composed just now. Your message is kept; try again.' };
      } catch (e) {
        return { ok: false, status: (e as Error)?.name === 'AbortError' ? 499 : 0, error: '' };
      }
    },
    [key, take, mark, keep, onDevice]
  );

  // edits of the model come quickly (a slider dragged): each is shown at once, and a burst is saved as one change
  const buffer = useRef<{ ops: ArtifactOp[]; done: ((e: { id: string; summary: string }) => void)[]; timer: number | null }>({ ops: [], done: [], timer: null });
  const modelEdit = useCallback<RepApi['modelEdit']>(
    (ops, onSaved) => {
      const scenario = activeRef.current;
      applyLocal([{ op: 'model', ops }], Date.now(), scenario, cur.current.rep, scRef.current);
      const b = buffer.current;
      b.ops.push(...ops);
      if (onSaved) b.done.push(onSaved);
      if (b.timer) window.clearTimeout(b.timer);
      b.timer = window.setTimeout(() => {
        const batch = coalesce(b.ops);
        const done = b.done;
        b.ops = [];
        b.done = [];
        b.timer = null;
        if (!batch.length) return;
        if (device.current) {
          const made = devicePerson(device.current, [{ op: 'model', ops: batch }], Date.now(), 'Changed the model');
          if (made.entry) {
            keep(made.record);
            for (const f of done) f({ id: made.entry.id, summary: made.entry.summary });
          }
          return;
        }
        // sent as the person's change, made again on a newer state if need be (the change path does that)
        const run = async () => {
          for (let attempt = 0; attempt < 3; attempt++) {
            const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ops: [{ op: 'model', ops: batch }], version: cur.current.version, summary: 'Changed the model', ...(scenario ? { scenario } : {}) }) }).catch(() => null);
            const j = res ? await res.json().catch(() => null) : null;
            if (res?.ok && j?.ok) {
              take(j);
              // keep edits made while this was on its way
              const pending = buffer.current.ops;
              if (pending.length) applyLocal([{ op: 'model', ops: pending }], Date.now(), scenario, cur.current.rep, scRef.current);
              if (j.entry) for (const f of done) f(j.entry);
              return;
            }
            if (res?.status === 409 && typeof j?.version === 'number') {
              cur.current = { ...cur.current, version: j.version };
              continue;
            }
            await load();
            return;
          }
        };
        queue.current = queue.current.then(run, run);
      }, 450);
    },
    [url, key, load, take, applyLocal, keep]
  );

  return { rep, base, scenarios, active, setActive, scenarioAction, restore, version, log, setup, loaded, fresh, load, change, undo, turn, modelEdit };
}
