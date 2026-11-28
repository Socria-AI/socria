// app/api/new-logos/study/route.ts — taking part in the consented study of interface conditions (lib/new-logos/study.ts).
//
// GET → { taking, condition?, consentedAt? }: whether the signed-in person is taking part, and in which condition
// POST { action: 'join' } → consent recorded, the condition assigned (stable for the account)
// POST { action: 'leave' } → left; everything recorded for the study deleted
// POST { action: 'events', events: [...] } → kept only while taking part, each checked against the fixed shapes
// (kinds of action, timings, counts — never content). Signed in only; a database without the tables: not running.

import { NextRequest, NextResponse } from 'next/server';
import { bodyUpTo, signedIn, unauthorized } from '@/lib/new-logos/http';
import { NlSetupError } from '@/lib/new-logos/store';
import { supabaseStudyStore } from '@/lib/new-logos/study-store-supabase';
import { joinStudy, leaveStudy, recordStudyEvents, studyStatus } from '@/lib/new-logos/study-store';
import { STUDY } from '@/lib/new-logos/study';

export const dynamic = 'force-dynamic';

async function guarded(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof NlSetupError) return NextResponse.json({ ok: true, taking: false, running: false });
    console.error('[new-logos/study]', e);
    return NextResponse.json({ ok: false, error: 'Something went wrong on the server. Nothing was changed.' }, { status: 500 });
  }
}

export async function GET() {
  const userId = signedIn();
  if (!userId) return unauthorized();
  return guarded(async () => {
    const s = await studyStatus(supabaseStudyStore(), userId);
    return NextResponse.json({ ok: true, running: true, study: STUDY.id, taking: s.taking, ...(s.taking && s.participant ? { condition: s.participant.condition, consentedAt: s.participant.consentedAt } : {}) });
  });
}

export async function POST(req: NextRequest) {
  const userId = signedIn();
  if (!userId) return unauthorized();
  const b = await bodyUpTo(req, 40_000);
  if (!b) return NextResponse.json({ ok: false, error: 'That is too large.' }, { status: 413 });
  return guarded(async () => {
    const store = supabaseStudyStore();
    if (b.action === 'join') {
      const p = await joinStudy(store, userId, Date.now());
      return NextResponse.json({ ok: true, taking: true, condition: p.condition, consentedAt: p.consentedAt });
    }
    if (b.action === 'leave') {
      await leaveStudy(store, userId, Date.now());
      return NextResponse.json({ ok: true, taking: false });
    }
    if (b.action === 'events') {
      const kept = await recordStudyEvents(store, userId, b.events, Date.now());
      return NextResponse.json({ ok: true, kept });
    }
    return NextResponse.json({ ok: false, error: 'Join, leave or events?' }, { status: 400 });
  });
}
