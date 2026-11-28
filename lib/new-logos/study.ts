// lib/new-logos/study.ts — A CONSENTED STUDY OF HOW PEOPLE REASON WITH DIFFERENT KINDS OF INTERFACE.
//
// Whether interacting with reasoning spatially helps anyone is not established; this exists so that it can be tested
// rather than claimed. Three conditions, the same everything else:
//   conversation — the conversation only (replies, no picture of the reasoning);
//   static       — the picture of the reasoning, to read but not to change or explore;
//   interactive  — the full workspace (changing, comparing, scenarios, tracing, looking back).
// Nobody is in the study unless they chose to join it; the condition is assigned when they join (deterministically
// from their account, so it is stable and balanced across people) and is the same on every visit. Leaving deletes what
// was recorded and puts them back in the usual workspace.
//
// What is recorded is what kind of action was taken, when, and how long something took — never what anyone wrote,
// what the assistant wrote, or what a workspace holds. Every event is checked against a fixed list here, on the server,
// before it is kept. PURE: no I/O, no clock but what callers pass.

export const STUDY = { id: 'fsi-1', consentVersion: 1 } as const;

export const CONDITIONS = ['conversation', 'static', 'interactive'] as const;
export type Condition = (typeof CONDITIONS)[number];

export const CONDITION_WORD: Record<Condition, string> = {
  conversation: 'The conversation only',
  static: 'A picture of the reasoning, to read',
  interactive: 'The full interactive workspace',
};

/** What each condition allows. Outside the study everything is allowed (the usual workspace). */
export function studyFlags(condition: Condition | null | undefined): { picture: boolean; interactive: boolean } {
  if (condition === 'conversation') return { picture: false, interactive: false };
  if (condition === 'static') return { picture: true, interactive: false };
  return { picture: true, interactive: true };
}

/** FNV-1a, 32-bit: a stable spread of accounts over the conditions. */
function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The condition an account is given in a study: the same every time it is asked. */
export function assignCondition(userId: string, study: string = STUDY.id): Condition {
  return CONDITIONS[fnv(`${study}:${userId}`) % CONDITIONS.length];
}

/** The kinds of event recorded: actions, never content. */
export const STUDY_EVENTS = [
  'session', // a workspace opened
  'asked', // a question or instruction sent to the assistant
  'answered', // the assistant's answer arrived (with how long it took)
  'command', // a workspace command run (which one, by its id)
  'refused', // a change asked for that the condition does not allow
  'undo',
  'task-start',
  'task-end',
] as const;
export type StudyEventKind = (typeof STUDY_EVENTS)[number];

export interface StudyEvent {
  kind: StudyEventKind;
  at: number;
  /** a command's id (commands are a fixed vocabulary: lib/new-logos/engine/commands.ts) */
  command?: string;
  /** a study task's id, given by whoever runs the study */
  task?: string;
  /** how long, in milliseconds */
  ms?: number;
  /** how many */
  n?: number;
}

export const STUDY_LIMITS = { perRequest: 50, perDay: 4000, ms: 6 * 3600_000, n: 100_000 };
const COMMAND_RE = /^[a-z][a-z-]{0,39}$/;
const TASK_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** One event as the client sent it, kept only if it is exactly one of the shapes above (anything else dropped). */
export function sanitizeStudyEvent(raw: unknown, now: number): StudyEvent | null {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!o || !(STUDY_EVENTS as readonly string[]).includes(String(o.kind))) return null;
  const at = typeof o.at === 'number' && Number.isFinite(o.at) && o.at <= now + 60_000 && o.at >= now - 7 * 86_400_000 ? Math.round(o.at) : now;
  const e: StudyEvent = { kind: o.kind as StudyEventKind, at };
  if (typeof o.command === 'string' && COMMAND_RE.test(o.command)) e.command = o.command;
  if (typeof o.task === 'string' && TASK_RE.test(o.task)) e.task = o.task;
  if (typeof o.ms === 'number' && Number.isFinite(o.ms) && o.ms >= 0) e.ms = Math.min(Math.round(o.ms), STUDY_LIMITS.ms);
  if (typeof o.n === 'number' && Number.isFinite(o.n) && o.n >= 0) e.n = Math.min(Math.round(o.n), STUDY_LIMITS.n);
  if (e.kind === 'command' && !e.command) return null;
  return e;
}

export interface Participant {
  study: string;
  condition: Condition;
  consentVersion: number;
  consentedAt: number;
  withdrawnAt: number | null;
}

/** Taking part now: joined this study, on the current consent, and not since left. */
export const taking = (p: Participant | null | undefined): p is Participant => !!p && p.study === STUDY.id && p.withdrawnAt === null && p.consentVersion === STUDY.consentVersion;
