// app/api/account/delete/route.ts
// DELETE → erase the account and everything attached to it.
//
// Erasure is a right under the GDPR (art. 17) and the CCPA, and it has to be
// real: every row keyed to this user, in every table, then the account itself.
//
// Order matters. Our own data goes FIRST and the identity last, because a
// failure after the Clerk user is gone would strand rows whose owner can no
// longer sign in to ask again. If a table fails we stop and say so rather than
// report a success that did not happen.

import { NextRequest, NextResponse } from 'next/server';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { supabaseAdmin } from '@/lib/supabase';
import { ACCESS_COOKIE } from '@/lib/access-codes-server';
import { readSubscription, isCompCustomer } from '@/lib/subscriptions';
import { stripe, stripeConfigured } from '@/lib/stripe';
import { enforceRateLimit } from '@/lib/rate-limit';
import { purgeSharing } from '@/lib/share/server';
import { purgeRegistrationsForEmails } from '@/lib/events/privacy';
import { purgeUploads } from '@/lib/upload-store';
import { purgeMedia } from '@/lib/write/media-store';
import { purgeOriginals } from '@/lib/file-originals-store';
import { purgeReferrer } from '@/lib/rewards/supabase-rewards-store';
import { purgeUserFromRooms } from '@/lib/logos-rooms-server';
import { purgeAuthor } from '@/lib/memory/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Every table that keys rows to a user. Keep this list exhaustive.
 *
 * "Exhaustive" is now checked rather than asserted: test/account-data-complete
 * reads supabase/schema.sql and fails if a table there is missing from this
 * list or from the export. `logos_usage` was missing from both for several
 * releases — a person who asked to be forgotten kept a row of usage counters
 * keyed to their id — and it was missed precisely because adding a table and
 * adding it here are two separate acts, only one of which breaks anything.
 */
const OWNED_TABLES = [
  'conversations',
  'user_profiles',
  'logos_connections',
  'socria_subscriptions',
  'lifecycle_emails',
  'logos_usage',
  // The Mind Graph. Every row is keyed to one person, so a flat delete is
  // the right shape here.
  'mind_nodes',
  'mind_edges',
  'mind_tombstones',
  'mind_pending',
  'mind_sources',
  // What was waiting on a change the person made. Keyed to them like the rest.
  'mind_stale',
  // Project containers. Their anchors are in mind_nodes above, so a flat
  // delete of both leaves nothing behind.
  'mind_projects',
  // Socria Memory (supabase/memory.sql; lib/memory/store.ts MEMORY_TABLES): the
  // earlier versions of their memories, the content-free log of what was done
  // with them, their embeddings and their cross-product project links. Their
  // memories themselves are mind_nodes rows, above; their memory settings are
  // on user_profiles. What they gave an organisation's memory is reached by
  // purgeAuthor below.
  'memory_versions',
  'memory_audit',
  'memory_embeddings',
  'memory_links',
  // Core 4's reasoning state: the per-conversation Cognitive State, the
  // Reasoning Ledger and its links, the content-free turn traces and the
  // capability evidence (lib/core4/store.ts CORE4_TABLES).
  'core4_state',
  'reasoning_entries',
  'reasoning_links',
  'core4_turns',
  'capability_evidence',
  // Socria Rewards: their promotional account and the ledger of rewards they
  // received, their referral code, and the row saying who invited them. The
  // other side — their name on the rows of people THEY invited — is cut by
  // purgeReferrer below.
  'promo_accounts',
  'promo_ledger',
  'referral_codes',
  'referrals',
  // Quick Capture (Logos 4): their private inbox of notes and photos.
  'captures',
  // Metacognitive Regulation's intervention ledger: content-free codes of how
  // Socria adjusted its help for them (lib/mr/store.ts MR_TABLES). Their MR
  // settings live on user_profiles, above.
  'mr_ledger',
  // SocriaUX (/ux): their design projects — artboards, annotations, the
  // reasoning map, research notes — one jsonb document per project.
  'ux_projects',
  // SocriaUX v0 (/ux-v0): their design projects, and what their calls cost
  // (by day, and call by call: stage, tier, model, tokens, cost).
  'ux_v0_projects',
  'ux_v0_usage',
  'ux_v0_calls',
  // …and their design systems (Design System Intelligence): tokens, brand rules, approved assets and versions,
  // one jsonb document per system. A copy kept only in their browser never reached the server.
  'ux_v0_systems',
  // …and the rounds they shared for review with the notes left on them (lib/ux-v0/review-server.ts): notes first,
  // keyed to the owner of the round, then the rounds, so a deleted round's link opens nothing.
  'ux_v0_review_notes',
  'ux_v0_reviews',
  // New Logos (/new-logos; docs/NEW-LOGOS.md): their nodes, the relations between them and the nodes' kept versions.
  // Relations and versions first; the nodes in one statement (containment is checked at the end of it, so a whole
  // tree goes at once). Their conversations are deleted above, with the conversations table.
  // Components' references to sources go first (they point at both nodes and sources).
  'nl_source_refs',
  'nl_relations',
  'nl_node_versions',
  'nl_nodes',
  // …where things sit on their workspace canvases (presentation only)
  'nl_canvases',
  // …their workspaces' components, with the logs that could reverse them
  'nl_representations',
  // …what a study they took part in recorded (kinds of action and timings), and their consent to it
  'nl_study_events',
  'nl_study_participants',
  // …and their source records (the originals' bytes are removed with the account's file storage, purgeOriginals)
  'nl_sources',
] as const;

/**
 * Tables that arrived in a later migration than the rest. On a database that
 * has not run it there is nothing of the person's in them, and refusing to
 * finish a deletion — after the subscription is already cancelled — over a
 * table that does not exist would be the wrong way round. Only a genuinely
 * missing table is forgiven; any other error still stops the deletion.
 */
const LATE_TABLES = new Set<string>([
  'nl_source_refs',
  'nl_sources',
  'nl_relations',
  'nl_node_versions',
  'nl_nodes',
  'nl_canvases',
  'nl_representations',
  'nl_study_events',
  'nl_study_participants',
  'ux_v0_projects',
  'ux_v0_usage',
  'ux_v0_calls',
  'ux_v0_systems',
  'ux_v0_review_notes',
  'ux_v0_reviews',
  'ux_projects',
  'lifecycle_emails',
  'mind_nodes',
  'mind_edges',
  'mind_tombstones',
  'mind_pending',
  'mind_sources',
  'mind_stale',
  'mind_projects',
  'memory_versions',
  'memory_audit',
  'memory_embeddings',
  'memory_links',
  'logos_usage',
  'core4_state',
  'reasoning_entries',
  'reasoning_links',
  'core4_turns',
  'capability_evidence',
  'promo_accounts',
  'promo_ledger',
  'referral_codes',
  'referrals',
  'captures',
  'mr_ledger',
]);

/**
 * Is this error "that table was never created", and nothing else?
 *
 * The bar is high because forgiving the wrong error is silent data loss: the
 * loop steps over the table, the route reports ok and names it in `deleted`,
 * and rows keyed to somebody who asked to be forgotten survive for ever with
 * no way left to reach them — the account that could delete them no longer
 * exists.
 *
 * It used to match a bare "does not exist" anywhere in code or message. That
 * phrase is Postgres's for a missing COLUMN, function, type or schema too,
 * and any of those on a live table means the delete failed while looking
 * like an absent migration. Now: the exact codes, or the exact phrasing
 * Postgres and PostgREST use for a missing relation.
 */
function tableMissing(error: { code?: string; message?: string }): boolean {
  const code = (error.code ?? '').toLowerCase();
  if (code === '42p01' || code === 'pgrst205') return true;
  const m = (error.message ?? '').toLowerCase();
  return (
    /relation "?[\w.]+"? does not exist/.test(m) ||
    /could not find the table/.test(m)
  );
}

export async function DELETE(req: NextRequest) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const limited = await enforceRateLimit(req, userId, 'aux');
  if (limited) return limited;

  // Deleting an account is irreversible, so it takes a deliberate confirmation
  // rather than a bare request that a stray click could produce.
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== 'DELETE') {
    return NextResponse.json(
      { error: 'Confirmation required.' },
      { status: 400 }
    );
  }

  const db = supabaseAdmin();
  const deleted: string[] = [];

  // Cancel billing BEFORE deleting anything. Stripe is the record of what
  // someone pays; dropping our projection without telling Stripe would leave a
  // live subscription charging an account that no longer exists — the worst
  // possible outcome of asking to be forgotten.
  let billingNote: string | null = null;
  try {
    // Fail closed on an unreadable billing row. `getSubscription` returns
    // null for both "no subscription" and "the query failed", so a database
    // hiccup here used to look exactly like "nothing to cancel" — the
    // deletion went ahead, Stripe was never told, and the person kept being
    // charged for an account that no longer existed.
    const read = await readSubscription(userId);
    if (!read.ok) {
      return NextResponse.json(
        {
          error:
            'We could not check your billing, so nothing was deleted — otherwise you could keep being charged for an account that no longer exists. Please try again in a moment, or email hellosocria@gmail.com.',
        },
        { status: 503 }
      );
    }
    const sub = read.row;
    if (sub?.subscriptionId && !isCompCustomer(sub.customerId) && stripeConfigured()) {
      await stripe().subscriptions.cancel(sub.subscriptionId);
      billingNote = 'Your Socria One subscription was cancelled.';
    }
  } catch (e) {
    console.error('account delete: could not cancel subscription', e);
    return NextResponse.json(
      {
        error:
          'We could not cancel your subscription, so nothing was deleted — otherwise you could keep being charged for an account that no longer exists. Please cancel in the billing portal first, or email hellosocria@gmail.com.',
      },
      { status: 500 }
    );
  }

  for (const table of OWNED_TABLES) {
    const { error } = await db.from(table).delete().eq('user_id', userId);
    if (error && LATE_TABLES.has(table) && tableMissing(error)) continue;
    if (error) {
      console.error(`account delete: ${table} failed`, error);
      return NextResponse.json(
        {
          error:
            'Could not delete everything, so nothing further was removed and your account still exists. Please email hellosocria@gmail.com and we will finish it by hand.',
          failedAt: table,
          deleted,
        },
        { status: 500 }
      );
    }
    deleted.push(table);
  }

  // Sharing is keyed by owner and by member rather than by one user_id, so
  // it has its own purge (lib/share/server.ts): every share they own with
  // everything hanging off it, every membership, comment and history line of
  // theirs. Fails closed like the loop above.
  try {
    await purgeSharing(userId);
    deleted.push('shares', 'share_members', 'share_comments', 'share_activity', 'share_presence');
  } catch (e) {
    console.error('account delete: sharing purge failed', e);
    return NextResponse.json(
      {
        error:
          'Could not delete everything, so nothing further was removed and your account still exists. Please email hellosocria@gmail.com and we will finish it by hand.',
        failedAt: 'shares',
        deleted,
      },
      { status: 500 }
    );
  }

  // Notes they left on someone else's design review while signed in (author_user): theirs, so they go with their
  // account too (a round they own went with OWNED_TABLES above). Fails closed; a missing table holds nothing of theirs.
  {
    const { error } = await db.from('ux_v0_review_notes').delete().eq('author_user', userId);
    if (error && !tableMissing(error)) {
      console.error('account delete: review notes by them failed', error);
      return NextResponse.json(
        {
          error:
            'Could not delete everything, so nothing further was removed and your account still exists. Please email hellosocria@gmail.com and we will finish it by hand.',
          failedAt: 'ux_v0_review_notes',
          deleted,
        },
        { status: 500 }
      );
    }
  }

  // Rooms (supabase/rooms.sql), the other place two people's words sit side
  // by side: their own events and seats go, a room they hosted is closed with
  // the host cleared, and the other participant's words stay that person's
  // (lib/logos-rooms-server.ts). It was written for this and never called, so
  // a deleted account's words in a room outlived it with no way to reach
  // them. Fails closed like the rest; only a database that never had the
  // rooms migration — so holds nothing of theirs there — is stepped over.
  try {
    await purgeUserFromRooms(userId, Date.now());
    deleted.push('logos_room_events', 'logos_room_members', 'logos_rooms');
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (!/"code":"(42P01|PGRST205)"/i.test(why)) {
      console.error('account delete: room purge failed', e);
      return NextResponse.json(
        {
          error:
            'Could not delete everything, so nothing further was removed and your account still exists. Please email hellosocria@gmail.com and we will finish it by hand.',
          failedAt: 'rooms',
          deleted,
        },
        { status: 500 }
      );
    }
  }

  // Organisations' memory (lib/memory/store.ts purgeAuthor): what they gave an
  // organisation and no admin approved goes; what the organisation approved is
  // its knowledge now (nothing personal or sensitive can be written there) and
  // stays, with their id taken off it, its earlier versions and its audit log.
  try {
    await purgeAuthor(userId, Date.now());
    deleted.push('organisation memory contributions');
  } catch (e) {
    console.error('account delete: organisation memory purge failed', e instanceof Error ? e.message : 'unknown');
    return NextResponse.json(
      {
        error:
          'Could not delete everything, so nothing further was removed and your account still exists. Please email hellosocria@gmail.com and we will finish it by hand.',
        failedAt: 'organisation memory',
        deleted,
      },
      { status: 500 }
    );
  }

  // Socria Rewards: the people they invited keep their own rows, with this
  // person's id taken off them (lib/rewards/supabase-rewards-store.ts). Fails
  // closed like the rest.
  try {
    await purgeReferrer(userId);
  } catch (e) {
    console.error('account delete: referral purge failed', e);
    return NextResponse.json(
      {
        error:
          'Could not delete everything, so nothing further was removed and your account still exists. Please email hellosocria@gmail.com and we will finish it by hand.',
        failedAt: 'referrals',
        deleted,
      },
      { status: 500 }
    );
  }

  // Event registrations are keyed by email, not by account (attendees need no
  // account): every RSVP under one of this account's VERIFIED addresses goes
  // with it (lib/events/privacy.ts). Fails closed like the rest.
  try {
    const u = await clerkClient().users.getUser(userId);
    const verified = (u.emailAddresses ?? []).filter((e) => e.verification?.status === 'verified').map((e) => e.emailAddress);
    await purgeRegistrationsForEmails(verified);
    deleted.push('event_registrations');
  } catch (e) {
    console.error('account delete: event registration purge failed', e);
    return NextResponse.json(
      {
        error:
          'Could not delete everything, so nothing further was removed and your account still exists. Please email hellosocria@gmail.com and we will finish it by hand.',
        failedAt: 'event_registrations',
        deleted,
      },
      { status: 500 }
    );
  }

  // Large uploads pass through private storage and are deleted as they are
  // read; anything uploaded and never read goes too (best effort — at most
  // an hour's worth, and the daily sweep catches what this misses).
  await purgeUploads(userId);
  // The pictures in their writing: one folder of private storage, removed whole.
  await purgeMedia(userId);
  // The originals of the files they attached (opened as themselves in a preview): one folder, removed whole.
  await purgeOriginals(userId);

  // The identity last.
  try {
    await clerkClient.users.deleteUser(userId);
  } catch (e) {
    console.error('account delete: clerk failed', e);
    return NextResponse.json(
      {
        error:
          'Your data was deleted, but the sign-in account could not be removed. Please email hellosocria@gmail.com so we can finish it.',
        deleted,
      },
      { status: 500 }
    );
  }

  // The unlock grant is an httpOnly cookie, so only the server can take it
  // back. An account that no longer exists must not leave one behind on a
  // shared device, where it would hand the next person an unlock the deleted
  // account had been given.
  const done = NextResponse.json({ ok: true, deleted, billingNote });
  done.cookies.set({
    name: ACCESS_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return done;
}
