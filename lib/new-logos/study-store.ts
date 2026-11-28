// lib/new-logos/study-store.ts — WHERE A STUDY'S CONSENT AND EVENTS ARE KEPT, and the rules for keeping them
// (lib/new-logos/study.ts says what a study is). An interface, an in-memory store for tests, and the service
// functions the route calls; production runs against Supabase (study-store-supabase.ts: nl_study_participants and
// nl_study_events, server only, every query scoped to the person).
//
// Joining records consent (the current version) and the assigned condition; leaving records when, and deletes every
// event recorded for the study. Events are kept only while the person is taking part, at most so many a request and a
// day, each checked against the fixed list of shapes.

import { STUDY, STUDY_LIMITS, assignCondition, sanitizeStudyEvent, taking, type Participant, type StudyEvent } from './study';

export interface StudyStore {
  participant(userId: string, study: string): Promise<Participant | null>;
  setParticipant(userId: string, p: Participant): Promise<void>;
  addEvents(userId: string, study: string, condition: string, events: StudyEvent[]): Promise<void>;
  /** events recorded since a time, for the daily limit */
  countSince(userId: string, study: string, since: number): Promise<number>;
  deleteEvents(userId: string, study: string): Promise<void>;
}

export function memoryStudyStore(): StudyStore & { participants: Map<string, Participant>; events: { user_id: string; study: string; condition: string; e: StudyEvent }[] } {
  const participants = new Map<string, Participant>();
  let events: { user_id: string; study: string; condition: string; e: StudyEvent }[] = [];
  const k = (u: string, s: string) => `${u}\u0000${s}`;
  return {
    participants,
    get events() {
      return events;
    },
    async participant(userId, study) {
      const p = participants.get(k(userId, study));
      return p ? { ...p } : null;
    },
    async setParticipant(userId, p) {
      participants.set(k(userId, p.study), { ...p });
    },
    async addEvents(userId, study, condition, es) {
      for (const e of es) events.push({ user_id: userId, study, condition, e: { ...e } });
    },
    async countSince(userId, study, since) {
      return events.filter((x) => x.user_id === userId && x.study === study && x.e.at >= since).length;
    },
    async deleteEvents(userId, study) {
      events = events.filter((x) => !(x.user_id === userId && x.study === study));
    },
  };
}

/** Where the person stands in the study: taking part (and in which condition), or not. */
export async function studyStatus(store: StudyStore, userId: string): Promise<{ taking: boolean; participant: Participant | null }> {
  const p = await store.participant(userId, STUDY.id);
  return { taking: taking(p), participant: p };
}

/** Join: consent recorded (this version), the condition assigned (the same one if they had joined before). */
export async function joinStudy(store: StudyStore, userId: string, now: number): Promise<Participant> {
  const was = await store.participant(userId, STUDY.id);
  const p: Participant = { study: STUDY.id, condition: was?.condition ?? assignCondition(userId), consentVersion: STUDY.consentVersion, consentedAt: now, withdrawnAt: null };
  await store.setParticipant(userId, p);
  return p;
}

/** Leave: when, recorded; everything recorded for the study deleted. */
export async function leaveStudy(store: StudyStore, userId: string, now: number): Promise<Participant | null> {
  const was = await store.participant(userId, STUDY.id);
  await store.deleteEvents(userId, STUDY.id);
  if (!was) return null;
  const p: Participant = { ...was, withdrawnAt: now };
  await store.setParticipant(userId, p);
  return p;
}

/** Events from the client: kept only while taking part, checked one by one, within the limits. How many were kept. */
export async function recordStudyEvents(store: StudyStore, userId: string, raw: unknown, now: number): Promise<number> {
  const p = await store.participant(userId, STUDY.id);
  if (!taking(p)) return 0;
  const list = Array.isArray(raw) ? raw.slice(0, STUDY_LIMITS.perRequest) : [];
  const events = list.map((e) => sanitizeStudyEvent(e, now)).filter((e): e is StudyEvent => !!e);
  if (!events.length) return 0;
  const today = await store.countSince(userId, STUDY.id, now - 86_400_000);
  const room = Math.max(0, STUDY_LIMITS.perDay - today);
  const kept = events.slice(0, room);
  if (kept.length) await store.addEvents(userId, STUDY.id, p.condition, kept);
  return kept.length;
}
