'use client';
// components/new-logos/study.ts — TAKING PART IN THE CONSENTED STUDY, in the browser (lib/new-logos/study.ts).
//
// Whether the person is taking part, and in which condition, is read once a visit; outside the study (the usual case,
// or when the study is not running on this database) nothing is recorded and nothing changes. Inside it, the kinds of
// action are recorded in small batches — never content — and the condition decides what the workspace offers.

import { useCallback, useEffect, useState } from 'react';
import type { Condition, StudyEvent } from '@/lib/new-logos/study';

export interface StudyState {
  running: boolean;
  taking: boolean;
  condition: Condition | null;
  consentedAt?: number;
}

const URL_ = '/api/new-logos/study';
const OUTSIDE: StudyState = { running: false, taking: false, condition: null };
let read: Promise<StudyState> | null = null;
let current: StudyState = OUTSIDE;
const listeners = new Set<(s: StudyState) => void>();
const set = (s: StudyState) => {
  current = s;
  for (const f of listeners) f(s);
};

function readStudy(force = false): Promise<StudyState> {
  if (read && !force) return read;
  read = fetch(URL_, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j?.ok ? { running: j.running !== false, taking: !!j.taking, condition: j.taking ? (j.condition as Condition) : null, ...(j.consentedAt ? { consentedAt: j.consentedAt } : {}) } : OUTSIDE))
    .catch(() => OUTSIDE)
    .then((s) => (set(s), s));
  return read;
}

// events wait a moment and go together; on leaving the page, what is waiting goes then
let queue: StudyEvent[] = [];
let timer: number | null = null;
function flush() {
  if (timer) window.clearTimeout(timer);
  timer = null;
  if (!queue.length || !current.taking) return void (queue = []);
  const events = queue.splice(0, 50);
  void fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'events', events }), keepalive: true }).catch(() => undefined);
  if (queue.length) flush();
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
}

/** Record a kind of action, if the person is taking part (otherwise nothing at all happens). */
export function recordStudy(e: Omit<StudyEvent, 'at'>) {
  if (!current.taking) return;
  queue.push({ ...e, at: Date.now() });
  if (queue.length >= 25) return flush();
  if (!timer) timer = window.setTimeout(flush, 5000);
}

export function useStudy() {
  const [state, setState] = useState<StudyState>(current);
  useEffect(() => {
    listeners.add(setState);
    void readStudy().then(setState);
    return () => void listeners.delete(setState);
  }, []);
  const act = useCallback(async (action: 'join' | 'leave') => {
    const res = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!j?.ok) return { ok: false as const, error: typeof j?.error === 'string' ? j.error : 'That could not be done. Try again.' };
    if (action === 'leave') queue = [];
    await readStudy(true);
    return { ok: true as const };
  }, []);
  return { state, record: recordStudy, join: () => act('join'), leave: () => act('leave') };
}
