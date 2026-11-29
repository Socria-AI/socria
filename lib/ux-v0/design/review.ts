// lib/ux-v0/design/review.ts — a design shared for review: what reviewers see, what they leave, what it decides.
//
// The owner shares a round for review: the artboards they choose, drawn as pictures at that moment (a review is of
// what was shared, not of whatever the canvas holds while they keep working), with a message for the reviewers. A
// link opens it for anyone who holds it (lib/ux-v0/review-server.ts keeps only the link's hash; the owner can close
// a round or replace its link). Reviewers need no account: they give a name.
//
// What a reviewer leaves is a note, anchored where it belongs:
//   at a point of an artboard (its own pixels), or on the artboard as a whole
//   of a kind: a comment; a revision they request; an approval
//   about a decision, when they say which: the idea, the composition, the typography, the colour, the imagery, the
//   words — or the whole artboard
// So approval is never all or nothing: a client can approve the typography of a poster and ask for its colour to
// change, and approve one headline (a point) while questioning another.
//
// What it decides is computed, never stored: for each artboard and decision, every reviewer's latest stance (an
// approval, or an open revision request); a decision is approved when someone approved it and no request about it is
// open. A request the owner resolves stops counting; resolving is the owner's act ("done", with a reply).
//
// PURE: shared by the routes, the reviewer's page and the workspace.

export type ReviewKind = 'comment' | 'revision' | 'approve';
export const REVIEW_KINDS: readonly { id: ReviewKind; name: string; verb: string }[] = [
  { id: 'comment', name: 'Comment', verb: 'commented' },
  { id: 'revision', name: 'Request a revision', verb: 'asked for a revision' },
  { id: 'approve', name: 'Approve', verb: 'approved' },
];

export type Decision = 'whole' | 'idea' | 'composition' | 'type' | 'colour' | 'imagery' | 'words';
export const DECISIONS: readonly { id: Decision; name: string; short: string }[] = [
  { id: 'whole', name: 'The whole artboard', short: 'Whole' },
  { id: 'idea', name: 'The idea', short: 'Idea' },
  { id: 'composition', name: 'Composition', short: 'Composition' },
  { id: 'type', name: 'Typography', short: 'Type' },
  { id: 'colour', name: 'Colour', short: 'Colour' },
  { id: 'imagery', name: 'Imagery', short: 'Imagery' },
  { id: 'words', name: 'The words', short: 'Words' },
];
export const decisionName = (d: Decision | undefined): string => DECISIONS.find((x) => x.id === d)?.name ?? '';

export interface ReviewArtboard {
  id: string;
  name: string;
  width: number;
  height: number;
  /** the artboard as it was shared: a data address (JPEG, PNG or WebP) */
  picture: string;
}

export interface ReviewSnapshot {
  name: string;
  /** the owner's message to the reviewers: what they would like looked at */
  message: string;
  artboards: ReviewArtboard[];
}

export interface ReviewNote {
  id: string;
  artboard: string;
  /** where on the artboard, in its own pixels (absent: about the artboard as a whole) */
  x?: number;
  y?: number;
  kind: ReviewKind;
  decision?: Decision;
  text: string;
  author: string;
  at: number;
  /** the owner resolved it, with what they said */
  resolved?: { at: number; reply?: string };
  /** written from this browser (only ever computed by the server, for the reviewer who wrote it) */
  mine?: boolean;
}

export const MAX_BOARDS = 24;
export const MAX_PICTURE = 1_600_000;
export const MAX_SNAPSHOT = 8_000_000;
export const MAX_NOTES = 500;

const ID = /^[\w-]{1,48}$/;
const PICTURE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const clip = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const keepLines = (v: unknown, n: number) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);

/** A shared round held to shape: null when it cannot be shown (no artboards, a picture that is not one, too large). */
export function normalizeSnapshot(v: unknown): ReviewSnapshot | null {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : null;
  if (!r || !Array.isArray(r.artboards)) return null;
  let total = 0;
  const artboards: ReviewArtboard[] = [];
  for (const a of r.artboards.slice(0, MAX_BOARDS)) {
    if (!a || typeof a !== 'object' || !ID.test(String(a.id)) || typeof a.picture !== 'string') return null;
    if (a.picture.length > MAX_PICTURE || !PICTURE.test(a.picture)) return null;
    const width = Math.round(Number(a.width));
    const height = Math.round(Number(a.height));
    if (!(width >= 16 && width <= 20000 && height >= 16 && height <= 20000)) return null;
    total += a.picture.length;
    if (total > MAX_SNAPSHOT) return null;
    if (artboards.some((x) => x.id === a.id)) continue;
    artboards.push({ id: String(a.id), name: clip(a.name, 80) || 'Artboard', width, height, picture: a.picture });
  }
  if (!artboards.length) return null;
  return { name: clip(r.name, 120) || 'Untitled design', message: keepLines(r.message, 1000), artboards };
}

/** The artboards of a round without their pictures (what a list of rounds needs). */
export const boardsOf = (s: ReviewSnapshot): Omit<ReviewArtboard, 'picture'>[] => s.artboards.map(({ picture: _p, ...rest }) => (void _p, rest));

export type NoteInput = Omit<ReviewNote, 'id' | 'at' | 'resolved' | 'mine'>;

/**
 * A reviewer's new note held to shape against the artboards it can be about: a point inside the artboard (or none),
 * a kind, a decision (an approval with neither a point nor a decision approves the whole artboard), words (needed for
 * a comment or a revision; an approval may have none) and a name. An error is said in words.
 */
export function readNote(v: unknown, boards: readonly { id: string; width: number; height: number }[], author: string): { ok: true; note: NoteInput } | { ok: false; error: string } {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : {};
  const board = boards.find((b) => b.id === r.artboard);
  if (!board) return { ok: false, error: 'That artboard is not in this review.' };
  const kind = REVIEW_KINDS.some((k) => k.id === r.kind) ? (r.kind as ReviewKind) : null;
  if (!kind) return { ok: false, error: 'Say whether it is a comment, a revision or an approval.' };
  const hasPoint = Number.isFinite(Number(r.x)) && Number.isFinite(Number(r.y)) && r.x !== null && r.y !== null && r.x !== '' && r.y !== '';
  const x = hasPoint ? Math.round(Math.max(0, Math.min(board.width, Number(r.x)))) : undefined;
  const y = hasPoint ? Math.round(Math.max(0, Math.min(board.height, Number(r.y)))) : undefined;
  let decision = DECISIONS.some((d) => d.id === r.decision) ? (r.decision as Decision) : undefined;
  if (kind === 'approve' && !decision && !hasPoint) decision = 'whole';
  const text = keepLines(r.text, 2000);
  if (kind !== 'approve' && !text) return { ok: false, error: kind === 'revision' ? 'Say what should change.' : 'Write the comment first.' };
  const name = clip(author, 60);
  if (!name) return { ok: false, error: 'Give your name, so the designer knows who said it.' };
  return { ok: true, note: { artboard: board.id, ...(hasPoint ? { x, y } : {}), kind, ...(decision ? { decision } : {}), text, author: name } };
}

/** A note as the server keeps it, held to shape for the page (a damaged row is left out). */
export function normalizeNote(v: unknown): ReviewNote | null {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : null;
  if (!r || !ID.test(String(r.id)) || !ID.test(String(r.artboard))) return null;
  const kind = REVIEW_KINDS.some((k) => k.id === r.kind) ? (r.kind as ReviewKind) : null;
  if (!kind) return null;
  const hasPoint = Number.isFinite(Number(r.x)) && Number.isFinite(Number(r.y)) && r.x !== null && r.y !== null;
  const decision = DECISIONS.some((d) => d.id === r.decision) ? (r.decision as Decision) : undefined;
  const resolvedAt = Number(r.resolved?.at ?? r.resolved_at);
  const reply = clip(r.resolved?.reply ?? r.reply, 1000);
  return {
    id: String(r.id),
    artboard: String(r.artboard),
    ...(hasPoint ? { x: Math.round(Number(r.x)), y: Math.round(Number(r.y)) } : {}),
    kind,
    ...(decision ? { decision } : {}),
    text: keepLines(r.text ?? r.body, 2000),
    author: clip(r.author, 60) || 'A reviewer',
    at: Number(r.at ?? r.created_at) || 0,
    ...(resolvedAt > 0 ? { resolved: { at: resolvedAt, ...(reply ? { reply } : {}) } } : {}),
    ...(r.mine ? { mine: true } : {}),
  };
}

export type DecisionState = 'approved' | 'revision' | 'open';
export interface DecisionRow {
  decision: Decision;
  state: DecisionState;
  /** reviewers whose latest stance is an approval */
  approvedBy: string[];
  /** reviewers with an open revision request about it */
  revisionBy: string[];
}

/**
 * Each decision of one artboard, as its notes leave it (see the head): every reviewer's latest stance counts — a
 * later approval replaces their earlier request, a later request their approval — and a request the owner resolved
 * no longer stands. Point notes without a decision are about an element, not a decision, and are not counted here.
 */
export function decisionsOf(notes: readonly ReviewNote[], artboard: string): DecisionRow[] {
  return DECISIONS.map((d) => {
    const about = notes.filter((n) => n.artboard === artboard && n.decision === d.id && (n.kind === 'approve' || n.kind === 'revision')).sort((a, b) => a.at - b.at);
    const latest = new Map<string, ReviewNote>();
    for (const n of about) latest.set(n.author.toLowerCase(), n);
    const approvedBy: string[] = [];
    const revisionBy: string[] = [];
    for (const n of latest.values()) {
      if (n.kind === 'approve') approvedBy.push(n.author);
      else if (!n.resolved) revisionBy.push(n.author);
    }
    return { decision: d.id, state: revisionBy.length ? 'revision' : approvedBy.length ? 'approved' : 'open', approvedBy, revisionBy };
  });
}

/** The notes of one artboard, numbered in the order they were left (the numbers on the pins). */
export function numbered(notes: readonly ReviewNote[], artboard: string): (ReviewNote & { n: number })[] {
  return notes
    .filter((n) => n.artboard === artboard)
    .sort((a, b) => a.at - b.at)
    .map((n, i) => ({ ...n, n: i + 1 }));
}

/** What a round's notes add up to, in a few words ("3 revisions open · 5 approvals · 2 comments"). */
export function reviewSummary(notes: readonly ReviewNote[]): { open: number; approvals: number; comments: number; said: string } {
  const open = notes.filter((n) => n.kind === 'revision' && !n.resolved).length;
  const approvals = notes.filter((n) => n.kind === 'approve').length;
  const comments = notes.filter((n) => n.kind === 'comment').length;
  const part = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '');
  const said = [part(open, 'revision open', 'revisions open'), part(approvals, 'approval', 'approvals'), part(comments, 'comment', 'comments')].filter(Boolean).join(' · ') || 'No notes yet';
  return { open, approvals, comments, said };
}

/**
 * A revision request as the designer is asked it: who asked, about what, where — and the words exactly as written.
 * The designer changes that and nothing else (the request goes with the artboard selected, or the element at the
 * point when the canvas finds one).
 */
export function revisionWords(n: ReviewNote, artboardName: string, element?: string | null): string {
  const about = n.decision && n.decision !== 'whole' ? ` about its ${decisionName(n.decision).toLowerCase().replace(/^the /, '')}` : '';
  const where = n.x != null && n.y != null ? (element ? ' (the selected element, where they pointed)' : ` at the point ${n.x} px from the left and ${n.y} px from the top`) : '';
  return `${n.author}, reviewing “${artboardName}”, asked for a revision${about}${where}: “${n.text}”. Make this change, keep everything they did not mention as it is, and say in a sentence what you changed.`;
}
