// GET /api/cron/memory — Socria Memory's background pass (vercel.json), authorised by CRON_SECRET.
//
// Finishes deletions that were interrupted (a memory marked deleted is already invisible everywhere; this removes the
// row and what was derived from it), lets temporary context expire, and consolidates the owners it reaches: merges
// duplicates, re-reads stages as evidence ages, lets stale readings go, flags an explicit memory for review when
// recent work keeps going against it. Bounded per run; anything left is reached on the next.

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { consolidateOwner } from '@/lib/memory/service';
import { ownersToTidy } from '@/lib/memory/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH = 50;

function authorised(req: NextRequest, secret: string): boolean {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (!secret) return NextResponse.json({ error: 'Cron not configured' }, { status: 503 });
  if (!authorised(req, secret)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const now = Date.now();
  const out = { owners: 0, merged: 0, expired: 0, stale: 0, updated: 0, finished: 0, failed: 0 };
  for (const owner of await ownersToTidy(now, BATCH)) {
    try {
      const r = await consolidateOwner(owner, now);
      out.owners++;
      out.merged += r.merged;
      out.expired += r.expired;
      out.stale += r.stale;
      out.updated += r.updated;
      out.finished += r.finished;
    } catch {
      out.failed++;
    }
  }
  return NextResponse.json({ ok: true, ...out });
}
