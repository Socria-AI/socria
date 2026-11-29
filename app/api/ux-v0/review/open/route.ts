// app/api/ux-v0/review/open/route.ts — a reviewer's side of a SocriaUX review, reached by its link alone.
//
// GET    ?t=<token>&k=<key>        → { review: { name, round, by, message, createdAt, closed, artboards }, notes }
// GET    ?t=<token>&k=<key>&since=1 → { closed, notes }: what changed, without the pictures (the page asks this as it polls)
// POST   { t, k, author, note }    → { note }: a note left at a point of an artboard, or on it as a whole
// DELETE { t, k, id }              → { ok }: a note this browser wrote, taken back
//
// No account is needed: whoever holds the link reviews, under the name they give (a signed-in reviewer's account
// is noted with what they write, so their own account reaches it). Only the link's hash is kept
// (lib/ux-v0/review-server.ts), so a link that was replaced or a round that was deleted opens nothing; a closed
// round can be read but takes no more notes. The reviewer's key (k) is theirs: it proves a note is theirs to take
// back, and is never shown to anyone.

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { supabaseAdmin } from '@/lib/supabase';
import { displayNameOf } from '@/lib/share/server';
import { MAX_NOTES, normalizeSnapshot, readNote } from '@/lib/ux-v0/design/review';
import { KEY, NOTES, REVIEWS, TOKEN, newNoteId, noteOut, sha, tableMissing } from '@/lib/ux-v0/review-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GONE = { error: 'This review link does not open anything: it may have been replaced by a new one, or the round deleted. Ask whoever shared it for the current link.' };

type Db = ReturnType<typeof supabaseAdmin>;
async function roundOf(req: NextRequest, token: string, cols = 'id, user_id, round, name, by_name, snapshot, created_at, closed_at'): Promise<{ db: Db; row: Record<string, any>; userId: string | null } | NextResponse> {
  const { userId } = auth();
  const limited = await enforceRateLimit(req, userId ?? null, 'uxreview');
  if (limited) return limited;
  if (!TOKEN.test(token)) return NextResponse.json(GONE, { status: 404 });
  let db: Db;
  try {
    db = supabaseAdmin();
  } catch {
    return NextResponse.json({ error: 'Reviews are not available on this deployment.' }, { status: 503 });
  }
  const { data, error } = await db.from(REVIEWS).select(cols).eq('token_hash', sha(token)).maybeSingle();
  if (error) return tableMissing(error) ? NextResponse.json(GONE, { status: 404 }) : NextResponse.json({ error: 'The review could not be opened right now.' }, { status: 503 });
  if (!data) return NextResponse.json(GONE, { status: 404 });
  return { db, row: data, userId: userId ?? null };
}

const keyHash = (k: unknown) => (typeof k === 'string' && KEY.test(k) ? sha(`key:${k}`) : null);

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  // polling: only what changes (the notes, whether the round is closed), never the pictures again
  const light = q.get('since') === '1';
  const r = await roundOf(req, q.get('t') ?? '', light ? 'id, closed_at' : undefined);
  if (r instanceof NextResponse) return r;
  const { db, row } = r;
  const kh = keyHash(q.get('k'));
  const { data: notes, error } = await db.from(NOTES).select('id, artboard, x, y, kind, decision, body, author, author_key_hash, created_at, resolved_at, reply').eq('review_id', row.id).order('created_at', { ascending: true }).limit(MAX_NOTES);
  if (error && !tableMissing(error)) return NextResponse.json({ error: 'The notes could not be read right now.' }, { status: 503 });
  if (light) return NextResponse.json({ closed: row.closed_at != null, notes: (notes ?? []).map((n: Record<string, unknown>) => noteOut(n, kh)).filter(Boolean) });
  const snapshot = normalizeSnapshot(row.snapshot);
  if (!snapshot) return NextResponse.json(GONE, { status: 404 });
  return NextResponse.json({
    review: { name: snapshot.name, round: Number(row.round) || 1, by: String(row.by_name ?? '') || 'The designer', message: snapshot.message, createdAt: Number(row.created_at) || 0, closed: row.closed_at != null, artboards: snapshot.artboards },
    notes: (notes ?? []).map((n: Record<string, unknown>) => noteOut(n, kh)).filter(Boolean),
  });
}

export async function POST(req: NextRequest) {
  const body: any = await req.json().catch(() => null);
  const r = await roundOf(req, String(body?.t ?? ''));
  if (r instanceof NextResponse) return r;
  const { db, row, userId } = r;
  if (row.closed_at != null) return NextResponse.json({ error: 'This round of review is closed: it can be read, but takes no more notes.', closed: true }, { status: 409 });
  const snapshot = normalizeSnapshot(row.snapshot);
  if (!snapshot) return NextResponse.json(GONE, { status: 404 });
  const typed = String(body?.author ?? '');
  const author = typed.trim() || (userId ? await displayNameOf(userId) : '');
  const read = readNote(body?.note, snapshot.artboards, author);
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });
  const { count, error: countErr } = await db.from(NOTES).select('id', { count: 'exact', head: true }).eq('review_id', row.id);
  if (countErr) return tableMissing(countErr) ? NextResponse.json({ error: 'Notes are not available on this deployment.' }, { status: 503 }) : NextResponse.json({ error: 'The note could not be kept right now.' }, { status: 503 });
  if ((count ?? 0) >= MAX_NOTES) return NextResponse.json({ error: `This round holds ${MAX_NOTES} notes, its most.` }, { status: 409 });
  const n = read.note;
  const kh = keyHash(body?.k);
  const out = { id: newNoteId(), user_id: String(row.user_id), review_id: String(row.id), artboard: n.artboard, x: n.x ?? null, y: n.y ?? null, kind: n.kind, decision: n.decision ?? null, body: n.text, author: n.author, author_user: userId, author_key_hash: kh, created_at: Date.now(), resolved_at: null, reply: null };
  const { error } = await db.from(NOTES).insert(out);
  if (error) return NextResponse.json({ error: 'The note could not be kept right now.' }, { status: 503 });
  return NextResponse.json({ note: noteOut(out, kh) });
}

export async function DELETE(req: NextRequest) {
  const body: any = await req.json().catch(() => null);
  const r = await roundOf(req, String(body?.t ?? ''));
  if (r instanceof NextResponse) return r;
  const { db, row } = r;
  const kh = keyHash(body?.k);
  const id = String(body?.id ?? '');
  if (!kh || !/^[\w-]{1,48}$/.test(id)) return NextResponse.json({ error: 'Only the browser that wrote a note can take it back.' }, { status: 403 });
  const { error, count } = await db.from(NOTES).delete({ count: 'exact' }).eq('review_id', row.id).eq('id', id).eq('author_key_hash', kh);
  if (error) return NextResponse.json({ error: 'The note could not be taken back right now.' }, { status: 503 });
  if (!count) return NextResponse.json({ error: 'Only the browser that wrote a note can take it back.' }, { status: 403 });
  return NextResponse.json({ ok: true });
}
