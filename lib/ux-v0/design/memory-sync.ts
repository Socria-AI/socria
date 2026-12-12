// lib/ux-v0/design/memory-sync.ts — Palette's creative memory, taught to Socria Memory.
//
// Palette used to keep what it learnt of a person's taste only in their browser (memory.ts), and sent it with every
// request. Socria has one memory for every product now (lib/memory), so Palette TEACHES it: each kept entry becomes
// evidence — never a verdict — through the same signals any product sends (app/api/memory/v1/signals):
//
//   said      the person's own words about taste           → a critique in their words; memory reads what it is about
//   avoided   in the person's words ("I never want …")      → a critique in their words, as something to avoid
//             a line of the brief, or a reading turned down → a rejection of the thing named, in the product's words
//                                                             (a model wrote the brief: its words are never trusted as
//                                                             the person's)
//   approved  an approved artboard                          → per face, its quality (serif, sans-serif, monospace) as
//                                                             approved — for the project it was approved in; the face
//                                                             itself is kept only as that project's decision, never
//                                                             as the person's taste (lib/memory/creative.ts rule 5).
//                                                             The designer's description of the idea is a model's
//                                                             words: it is not taught at all.
//
// Work for a company is the company's: what was said or turned down there is taught as the brand's, and an approval as
// the project's, flagged as client work — neither ever counts toward the person's own taste.
// Each signal carries `keep:<entry id>`, so forgetting, muting or editing the entry here takes back exactly what it
// taught (DELETE /api/memory/v1/memories?artifactRef=keep:<id>). An entry memory now holds is not sent with requests
// any more: Socria Memory tells the designer, through its own rules — decided things honoured, taste only offered,
// at least half of every set of directions exploring beyond it.
//
// Pure: what to send, and what the answer means. The workspace does the sending.

import type { MemoryEntry } from './memory';

export type FaceKind = 'serif' | 'sans' | 'mono';

/** One signal as the memory API takes it (lib/memory/learn.ts cleanSignal). */
export interface SignalBody {
  kind: 'critique' | 'rejected' | 'approved';
  words: 'person' | 'product';
  text?: string;
  facet?: string;
  value?: string;
  specific?: string;
  polarity?: 'prefer' | 'avoid';
  scope?: 'person' | 'project' | 'brand';
  at: number;
  ref: string;
}

/** One request's worth of teaching: a context, and the signals of the entries learnt in it. */
export interface Teaching {
  projectRef: string | null;
  brandRef: string | null;
  sessionRef: string | null;
  signals: SignalBody[];
  /** the entries in this request */
  ids: string[];
}

/** The memory API takes at most this many signals a request (lib/memory/learn.ts MAX_SIGNALS). */
export const SIGNALS_PER_REQUEST = 24;

/** The person's own words about something they do not want (the workspace's own reading of what they typed). */
const PERSON_NO = /\b(?:i|we|i'?m|we'?re)\b[^.]*\b(?:hate|dislike|can'?t stand|don'?t (?:like|want)|do not (?:like|want)|never|no more|stop using|avoid|not a fan|tired of)\b|\b(?:too|way too|far too|overly)\s+\w+|\b(?:feels?|looks?)\s+(?:so\s+|too\s+)?(?:generic|corporate|templated|ai[- ]generated|cheap|soulless|bland|samey)\b/i;

export const refOf = (e: Pick<MemoryEntry, 'id'>) => `keep:${e.id}`;

/** Whose words an entry is: as recorded, or — for entries kept before that was — read from the words. */
export function wordsOf(e: Pick<MemoryEntry, 'kind' | 'text' | 'words'>): 'person' | 'product' {
  if (e.words) return e.words;
  if (e.kind === 'said') return 'person';
  if (e.kind === 'approved') return 'product';
  return PERSON_NO.test(e.text) ? 'person' : 'product';
}

/** An approval's faces: as recorded, or read back from the sentence approvedSaid wrote ("… set in A and B …"). */
export function facesOf(e: Pick<MemoryEntry, 'text' | 'faces'>): string[] {
  if (e.faces?.length) return e.faces.slice(0, 3);
  const m = /\bset in (.+?)(?= in #| in rgb| — the idea| \(for:|$)/.exec(e.text);
  return m ? m[1].split(/\s+and\s+|,\s*/).map((f) => f.trim()).filter((f) => f.length > 1 && f.length <= 60).slice(0, 3) : [];
}

const FACE_VALUE: Record<FaceKind, string> = { serif: 'serif', sans: 'sans-serif', mono: 'monospace' };

/** A short, stable name for where an entry with no project id came from (its project's name), as a memory context. */
export function contextOf(from: string): string {
  let h = 0x811c9dc5;
  for (const ch of from.toLowerCase().trim()) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `palette-legacy-${h.toString(36)}`;
}

/**
 * What one entry teaches. Empty when it teaches nothing Socria Memory can hold (an approval whose faces are not
 * known): such an entry stays this browser's own.
 */
export function signalsOf(e: MemoryEntry, faceKind: (name: string) => FaceKind | null): SignalBody[] {
  const ref = refOf(e);
  const at = e.at || Date.now();
  // a company's work is the company's; elsewhere, a project's choice is first the project's
  const where: SignalBody['scope'] = e.company ? 'brand' : undefined;
  if (e.kind === 'said') return [{ kind: 'critique', words: 'person', text: e.text, at, ref, ...(where ? { scope: where } : {}) }];
  if (e.kind === 'avoided') {
    return wordsOf(e) === 'person'
      ? [{ kind: 'critique', words: 'person', text: e.text, polarity: 'avoid', at, ref, ...(where ? { scope: where } : {}) }]
      : // the thing named was turned down: a "no" to it, whatever the line's own wording ("No gradients" names gradients)
        [{ kind: 'rejected', words: 'product', text: e.text, polarity: 'prefer', at, ref, ...(where ? { scope: where } : {}) }];
  }
  // An approval is the project's: decided there (and, for a company's work, evidence about the company — never the
  // person). A company's approval kept before projects were recorded has nowhere to go: it is not made the brand's,
  // whose identity is the company's own, authoritative, and never copied into memory.
  if (!e.project && e.company) return [];
  const out: SignalBody[] = [];
  const seen = new Set<string>();
  for (const face of facesOf(e)) {
    const k = faceKind(face);
    if (!k || seen.has(face)) continue;
    seen.add(face);
    out.push({ kind: 'approved', words: 'product', facet: 'typography', value: FACE_VALUE[k], specific: face, at, ref, scope: e.project ? 'project' : 'person' });
  }
  return out;
}

/**
 * The entries to teach, grouped by where they were learnt (one request per context, at most SIGNALS_PER_REQUEST
 * signals each, an entry never split across two). Muted entries, and entries already taught, are not sent.
 */
export function teachings(entries: readonly MemoryEntry[], faceKind: (name: string) => FaceKind | null): { teach: Teaching[]; nothing: string[] } {
  const groups = new Map<string, Teaching>();
  const nothing: string[] = [];
  const out: Teaching[] = [];
  for (const e of entries) {
    if (e.muted || e.sync) continue;
    const signals = signalsOf(e, faceKind);
    if (!signals.length) {
      nothing.push(e.id);
      continue;
    }
    const projectRef = e.project ?? null;
    const brandRef = e.company ?? null;
    const sessionRef = projectRef ? null : contextOf(e.from || 'earlier work');
    const k = `${projectRef ?? ''}|${brandRef ?? ''}|${sessionRef ?? ''}`;
    let g = groups.get(k);
    if (g && g.signals.length + signals.length > SIGNALS_PER_REQUEST) {
      out.push(g);
      g = undefined;
    }
    if (!g) {
      g = { projectRef, brandRef, sessionRef, signals: [], ids: [] };
      groups.set(k, g);
    }
    g.signals.push(...signals);
    g.ids.push(e.id);
  }
  return { teach: [...out, ...groups.values()].filter((g) => g.signals.length), nothing };
}

/** The memory API's answer to one teaching, read. */
export interface TaughtAnswer {
  ok?: boolean;
  held?: unknown;
  reason?: unknown;
}

/**
 * What an answer means for each entry in the request: 'held' (memory carries it now), 'local' (memory read nothing
 * from it — it stays this browser's), or nothing at all when memory is not learning or could not be reached (the
 * entry is taught later).
 */
export function outcomes(t: Teaching, answer: TaughtAnswer | null): Record<string, 'held' | 'local'> {
  if (!answer || answer.ok !== true || answer.reason === 'not-learning' || answer.reason === 'unavailable') return {};
  const held = new Set(Array.isArray(answer.held) ? answer.held.filter((h): h is string => typeof h === 'string') : []);
  return Object.fromEntries(t.ids.map((id) => [id, held.has(`keep:${id}`) ? 'held' : 'local'] as const));
}
