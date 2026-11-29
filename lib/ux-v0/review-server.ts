import 'server-only';
// lib/ux-v0/review-server.ts — where a SocriaUX review round is kept, and how its link is checked.
//
// A round is one row of ux_v0_reviews, owned by the designer who shared it (user_id), with the artboards as they were
// shared (snapshot, pictures included; boards, the same without pictures, for lists). Its notes are rows of
// ux_v0_review_notes, keyed to the same owner, so the owner's account deletion and export reach them like the rest of
// their work (app/api/account). A signed-in reviewer's own notes are also reachable by their account (author_user).
//
// THE LINK. As for every share in Socria (lib/share/server.ts linkToken), a link token is derived — an HMAC of the
// round and a random nonce under the server's secret — and never stored: only its SHA-256 is kept, for lookup. The
// owner can copy the link again later (it is derived again), and "New link" (a new nonce) ends every copy of the old.
// A reviewer may remove their own notes: the browser that wrote one holds a random key whose hash is kept with it.

import { createHash, randomBytes } from 'node:crypto';
import { linkToken } from '@/lib/share/server';
import { normalizeNote, type ReviewNote } from '@/lib/ux-v0/design/review';

export const REVIEWS = 'ux_v0_reviews';
export const NOTES = 'ux_v0_review_notes';

export const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
export const newNonce = (): string => randomBytes(12).toString('base64url');
export const newReviewId = (): string => `rv_${randomBytes(9).toString('base64url')}`;
export const newNoteId = (): string => `rn_${randomBytes(9).toString('base64url')}`;
/** The link token of a round with this nonce: derived, never stored (see the head). */
export const reviewToken = (id: string, nonce: string): string => linkToken(`uxreview:${id}`, nonce);
export const reviewUrl = (token: string): string => `/ux-v0/review/${token}`;
/** A link token as a reviewer pastes it: the shape a derived token has, nothing else. */
export const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
/** A reviewer's key for their own notes: the shape the reviewer's page makes. */
export const KEY = /^[A-Za-z0-9_-]{16,64}$/;

/** A missing table is "review sharing is not set up here", not a crash (the same reading as lib/share/server.ts). */
export function tableMissing(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  const c = (e.code ?? '').toLowerCase();
  return c === '42p01' || c === 'pgrst205' || /relation ".*" does not exist/i.test(e.message ?? '');
}

/** A note row as the page is given it: the reviewer's key never leaves; `mine` says whether this browser wrote it. */
export function noteOut(r: Record<string, unknown>, keyHash?: string | null): ReviewNote | null {
  return normalizeNote({ ...r, mine: !!keyHash && r.author_key_hash === keyHash });
}
