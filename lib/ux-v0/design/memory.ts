// lib/ux-v0/design/memory.ts — what SocriaUX learns of a person's taste across projects, without making it a style.
//
// Three things are learnt, each from something the person did, each kept with where it came from:
//   approved   an artboard they approved: its faces, its colours and its idea, with the brief it answered — so the
//              designer knows what this person has signed off before, for what
//   avoided    what they turned down: a reading of the brief they rejected ("Not this" in the brief), a line they
//              moved to Avoid, a branch they discarded with words, a review finding they set aside — the refusals
//   said       what they said about taste in their own words while working ("too corporate", "I never want
//              gradients", "I love how raw this feels") — kept verbatim, never paraphrased into tags
// Nothing is inferred beyond that: no "style profile", no scores, no guess at a person's "aesthetic". Every entry is
// shown to them (the Creative memory tool), and each can be edited, muted for a while, or forgotten.
//
// How it reaches the designer matters more than what is kept. Approvals belonged to their briefs: they are told as
// what was approved FOR that work, never as what to do now. Refusals are the strongest signal and the safest to carry:
// told as things this person has turned down, to avoid unless this brief asks for them. What they said is quoted.
// And the instruction around all of it is explicit: this brief comes first; never repeat an earlier design; a
// tendency is not a rule. So memory narrows what to avoid far more than it says what to do — the opposite of a
// house style.

export type MemoryKind = 'approved' | 'avoided' | 'said';
export const MEMORY_KINDS: readonly { id: MemoryKind; name: string; note: string }[] = [
  { id: 'avoided', name: 'Turned down', note: 'What you rejected or asked to keep out' },
  { id: 'said', name: 'In your words', note: 'What you said about taste while working' },
  { id: 'approved', name: 'Approved before', note: 'What you signed off, and for which brief' },
];

export interface MemoryEntry {
  id: string;
  kind: MemoryKind;
  /** the entry, in words (verbatim for "said") */
  text: string;
  /** where it came from: the project and, when there is one, the artboard */
  from: string;
  at: number;
  /** how many times the same thing was learnt again (a repeated refusal weighs more) */
  seen: number;
  /** muted: kept, but not told to the designer */
  muted?: boolean;
  /** only for work for this company (absent: everything) */
  company?: string;
  /**
   * Whose words `text` is: the person's own (what they typed, what they asked to keep) or the product's (a line of the
   * brief discovery wrote, an approval described). Absent on entries kept before this was recorded: read from the words.
   */
  words?: 'person' | 'product';
  /** the Palette project it was learnt in (its id), so Socria Memory counts it once for that project */
  project?: string;
  /** an approved artboard's faces, by name — Socria Memory hears their qualities (serif, monospace), never a rule */
  faces?: string[];
  /**
   * Socria Memory, the memory every Socria product shares (lib/ux-v0/design/memory-sync.ts):
   *   'held'   it was taught to Socria Memory, which now carries it — so it is not sent with requests again
   *   'local'  Socria Memory could not read anything from it; it stays in this browser and goes with requests as before
   *   absent   not taught yet (or taken back while muted)
   */
  sync?: 'held' | 'local';
}

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const key = (k: MemoryKind, text: string) => `${k}:${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;

export function normalizeEntry(v: unknown): MemoryEntry | null {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : null;
  if (!r || typeof r.id !== 'string' || !/^[\w:-]{1,80}$/.test(r.id)) return null;
  const kind = MEMORY_KINDS.some((k) => k.id === r.kind) ? (r.kind as MemoryKind) : null;
  const text = clip(r.text, 400);
  if (!kind || text.length < 2) return null;
  const faces = Array.isArray(r.faces) ? r.faces.filter((f: unknown): f is string => typeof f === 'string' && f.trim().length > 0).map((f: string) => clip(f, 60)).slice(0, 3) : [];
  return {
    id: r.id,
    kind,
    text,
    from: clip(r.from, 160),
    at: Number(r.at) || 0,
    seen: Math.max(1, Math.min(99, Math.round(Number(r.seen) || 1))),
    ...(r.muted ? { muted: true } : {}),
    ...(typeof r.company === 'string' && /^co_[\w-]{4,64}$/.test(r.company) ? { company: r.company } : {}),
    ...(r.words === 'person' || r.words === 'product' ? { words: r.words } : {}),
    ...(typeof r.project === 'string' && /^[\w-]{1,80}$/.test(r.project) ? { project: r.project } : {}),
    ...(faces.length ? { faces } : {}),
    ...(r.sync === 'held' || r.sync === 'local' ? { sync: r.sync } : {}),
  };
}

/** Where an entry was learnt and whose words it is, as `learn` records it. */
export interface LearntFrom {
  words?: 'person' | 'product';
  project?: string | null;
  faces?: string[];
}

/**
 * A new entry, or the same thing learnt again (counted, its time and source brought up to date). Either way it is
 * left untaught, so Socria Memory hears it again — a refusal repeated in another project is more evidence, not a copy.
 */
export function learn(entries: readonly MemoryEntry[], kind: MemoryKind, text: string, from: string, now: number, company?: string | null, o: LearntFrom = {}): { entries: MemoryEntry[]; entry: MemoryEntry } {
  const t = clip(text, 400);
  const k = key(kind, t);
  const was = entries.find((e) => key(e.kind, e.text) === k && (e.company ?? null) === (company ?? null));
  const faces = (o.faces ?? []).map((f) => clip(f, 60)).filter(Boolean).slice(0, 3);
  const where = {
    ...(o.words ? { words: o.words } : {}),
    ...(o.project && /^[\w-]{1,80}$/.test(o.project) ? { project: o.project } : {}),
    ...(faces.length ? { faces } : {}),
  };
  if (was) {
    const { sync: _s, ...rest } = was;
    // the person's own words win: an entry once theirs stays theirs
    const entry: MemoryEntry = { ...rest, ...where, ...(was.words === 'person' ? { words: 'person' as const } : {}), seen: Math.min(99, was.seen + 1), at: now, from: clip(from, 160) || was.from };
    return { entries: entries.map((e) => (e.id === was.id ? entry : e)), entry };
  }
  const entry: MemoryEntry = { id: `m:${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, text: t, from: clip(from, 160), at: now, seen: 1, ...(company ? { company } : {}), ...where };
  return { entries: [entry, ...entries].slice(0, 300), entry };
}

/**
 * Words the person wrote that say something about their taste, verbatim: a sentence that likes or dislikes, prefers,
 * never wants, finds something too much or too little. Instructions about one element ("make the headline smaller")
 * are not taste and are not kept.
 */
export function tasteSaid(words: string): string[] {
  const out: string[] = [];
  for (const raw of String(words ?? '').split(/(?<=[.!?])\s+|\n+/)) {
    const s = raw.trim();
    if (s.length < 8 || s.length > 300) continue;
    const l = s.toLowerCase();
    const taste =
      /\b(i|we)\s+(really\s+|just\s+|absolutely\s+)?(love|like|prefer|adore|hate|dislike|can'?t stand|don'?t like|do not like|never want|always want)\b/.test(l) ||
      /\b(too|way too|far too|overly)\s+(busy|corporate|cold|cute|childish|generic|safe|loud|quiet|bland|sterile|slick|polished|techy|fussy|dark|bright|pastel|playful|serious|minimal|cluttered)\b/.test(l) ||
      /\b(never|no more|stop using|avoid|not a fan of)\s+(\w+\s+){0,3}(gradients?|serifs?|sans|scripts?|pastels?|neon|drop shadows?|rounded|glass|stock|emojis?|icons?|centred|centered|symmetry|grids?)\b/.test(l) ||
      /\b(feels?|looks?)\s+(so\s+|too\s+)?(generic|corporate|templated|ai[- ]generated|cheap|soulless|bland|samey)\b/.test(l);
    if (taste) out.push(s.slice(0, 300));
  }
  return out.slice(0, 4);
}

/** An approved artboard in words: its faces and colours, and the brief it answered (so it is never read as a rule). */
export function approvedSaid(o: { artboard: string; project: string; faces: string[]; colours: string[]; idea: string; brief: string }): string {
  return [`Approved “${o.artboard}” in ${o.project}`, o.faces.length ? `set in ${o.faces.slice(0, 3).join(' and ')}` : '', o.colours.length ? `in ${o.colours.slice(0, 5).join(', ')}` : '', o.idea ? `— the idea: ${clip(o.idea, 140)}` : '', o.brief ? `(for: ${clip(o.brief, 120)})` : ''].filter(Boolean).join(' ');
}

/**
 * What the designer is told of memory for one request: the person's refusals first (most repeated first), then their
 * own words, then a few approvals as what they approved for other work — each said for what it is, all under an
 * explicit rule that this brief comes first. Muted entries, and entries for another company, are left out.
 */
export function memoryLines(entries: readonly MemoryEntry[], o: { company?: string | null; max?: number; untaughtOnly?: boolean } = {}): string[] {
  // (untaughtOnly: what Socria Memory already carries is told from there, through its own rules — never twice)
  const live = entries.filter((e) => !e.muted && (!e.company || e.company === (o.company ?? null)) && !(o.untaughtOnly && e.sync === 'held'));
  if (!live.length) return [];
  const by = (k: MemoryKind) => live.filter((e) => e.kind === k).sort((a, b) => b.seen - a.seen || b.at - a.at);
  const max = o.max ?? 14;
  const avoided = by('avoided').slice(0, Math.ceil(max / 2));
  const said = by('said').slice(0, Math.max(2, Math.floor(max / 3)));
  const approved = by('approved').slice(0, 3);
  return [
    ...avoided.map((e) => `turned down before${e.seen > 1 ? ` (${e.seen} times)` : ''}: ${e.text}`),
    ...said.map((e) => `said while working on ${e.from || 'earlier work'}: “${e.text}”`),
    ...approved.map((e) => `approved for other work, not a pattern to repeat: ${e.text}`),
  ];
}
