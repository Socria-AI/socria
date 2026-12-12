// app/api/account/export/route.ts
// GET → everything we hold about you, as one JSON file.
//
// Portability is a right in both the GDPR and the CCPA, and it is also the
// honest counterpart to "your thinking stays yours": a claim that means little
// if the only way to read your own record is through our interface.
//
// Deliberately complete. Not a summary, not the parts we think are
// interesting — every row keyed to this account, including the memory and the
// journey the product built ABOUT you, which are the parts people least expect
// to exist and most deserve to see.

import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { supabaseAdmin } from '@/lib/supabase';
import { enforceRateLimit } from '@/lib/rate-limit';
import { exportRegistrationsForEmails } from '@/lib/events/privacy';
import { listMedia } from '@/lib/write/media-store';
import { listOriginals } from '@/lib/file-originals-store';
import { MR_RETENTION_MS } from '@/lib/mr/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const limited = await enforceRateLimit(req, userId, 'aux');
  if (limited) return limited;

  const db = supabaseAdmin();
  const out: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    note:
      'Everything Socria holds for this account. "memory" and "understanding" ' +
      'are what Socria worked out about your thinking, not what you typed.',
  };

  try {
    const user = await currentUser();
    out.account = {
      id: userId,
      emails: user?.emailAddresses?.map((e) => e.emailAddress) ?? [],
      createdAt: user?.createdAt ?? null,
    };
  } catch {
    out.account = { id: userId };
  }

  // Conversations carry their own messages, memory, map, draft and contexts.
  const { data: convos, error: convosErr } = await db
    .from('conversations')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  out.conversations = convos ?? [];

  // The cross-conversation profile and Thinking Journey.
  const { data: profile, error: profileErr } = await db
    .from('user_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  out.profile = profile ?? null;

  // Subscription state — the projection of Stripe, not the billing details
  // themselves, which never reach us.
  const { data: sub, error: subErr } = await db
    .from('socria_subscriptions')
    .select('user_id, status, price_id, current_period_end, cancel_at_period_end, created_at')
    .eq('user_id', userId)
    .maybeSingle();
  out.subscription = sub ?? null;

  // Connected accounts: report THAT one exists, never the token itself.
  const { data: conns, error: connsErr } = await db
    .from('logos_connections')
    .select('provider, account, updated_at')
    .eq('user_id', userId);
  out.connections = conns ?? [];

  // Lifecycle email: which notes have gone, and whether they said stop. Ids
  // and timestamps only — the ledger never held an address or a subject.
  const { data: lifecycle, error: lifecycleErr } = await db
    .from('lifecycle_emails')
    .select('kind, created_at, due_at, sent_at')
    .eq('user_id', userId);
  out.lifecycleEmails = lifecycle ?? [];

  // Usage counters. Not content, but it is a record keyed to this person and
  // it was absent from this file for several releases — an export that omits
  // a table is a quieter failure than a deletion that does, because nobody
  // can tell from the outside what is missing.
  const { data: usage, error: usageErr } = await db
    .from('logos_usage')
    .select('scope, counter, n, updated_at')
    .eq('user_id', userId);
  out.logosUsage = usage ?? [];

  // A table a later migration makes, on a database that has not run it yet, holds nothing of theirs: an empty
  // section, not a failed export. Only that exact error — any other is reported as incomplete.
  const missingTable = (e: { code?: string } | null) => !!e && ['42P01', 'PGRST205'].includes(String(e.code));

  // ── The Mind Graph ──────────────────────────────────────────────────
  //
  // Exported whole, not summarised. It is what Socria understands about this
  // person, and an export that paraphrased it would be answering a different
  // question than the one someone asks when they want their data.
  // `*`, so each memory comes with how it may be used where the database has Socria Memory's columns
  // (supabase/memory.sql: category, scope, stage, sensitivity, the products allowed, the evidence for and against
  // it), and the read still succeeds on one that does not yet.
  const { data: mindNodes, error: mindNodesErr } = await db
    .from('mind_nodes')
    .select('*')
    .eq('user_id', userId);
  out.mindNodes = mindNodes ?? [];

  const { data: mindEdges, error: mindEdgesErr } = await db
    .from('mind_edges')
    .select('id, source_id, target_id, relationship, confidence, strength, provenance, created_at, updated_at, last_reinforced')
    .eq('user_id', userId);
  out.mindEdges = mindEdges ?? [];

  // What was forgotten, and what was noticed once without being believed.
  // Both are things Socria holds about this person, so both belong here —
  // and seeing the pending list is the only way to know a claim is one
  // sighting away from becoming a belief.
  const { data: mindTombstones, error: mindTombstonesErr } = await db
    .from('mind_tombstones').select('fingerprint, created_at').eq('user_id', userId);
  out.mindForgotten = mindTombstones ?? [];

  const { data: mindPending, error: mindPendingErr } = await db
    .from('mind_pending').select('type, label, content, sources, first_at, last_at').eq('user_id', userId);
  out.mindPending = mindPending ?? [];

  // Uploaded files, with their text: a provenance offset into a file that is
  // not in the export points at nothing.
  // `*` rather than a column list, so a file's Project comes with it on a
  // database that has the column and the read still succeeds on one that
  // does not yet.
  const { data: mindSources, error: mindSourcesErr } = await db
    .from('mind_sources').select('*').eq('user_id', userId);
  out.mindSources = mindSources ?? [];

  // What is waiting on a change they made: the thing that moved, and what
  // has not been looked at since. Part of the state of their thinking, so it
  // belongs in an export of it.
  const { data: mindStale, error: mindStaleErr } = await db
    .from('mind_stale')
    .select('node_id, because_id, because_label, kind, distance, at')
    .eq('user_id', userId);
  out.mindWaiting = mindStale ?? [];

  // Projects: the workspaces. What each one contains is already above, in
  // mindNodes and mindEdges — a Project is a region of that graph, reached
  // through the edges to its node_id, not a separate copy of anything.
  const { data: mindProjects, error: mindProjectsErr } = await db
    .from('mind_projects')
    .select('id, node_id, name, description, instructions, archived, created_at, updated_at')
    .eq('user_id', userId);
  out.mindProjects = mindProjects ?? [];

  // ── Socria Memory ───────────────────────────────────────────────────
  //
  // The memories are the mindNodes above. Here, whole: their earlier versions, the content-free log of what was done
  // with them and by whom, the embeddings made from their words (numbers that mean nothing outside the model that
  // made them, but derived from what they said, so theirs), and the links between their work in different products.
  // Their memory settings are on their profile, above.
  const { data: memoryVersions, error: memoryVersionsRaw } = await db
    .from('memory_versions').select('*').eq('user_id', userId).order('at', { ascending: false });
  const memoryVersionsErr = missingTable(memoryVersionsRaw) ? null : memoryVersionsRaw;
  out.memoryVersions = memoryVersions ?? [];
  const { data: memoryAudit, error: memoryAuditRaw } = await db
    .from('memory_audit').select('*').eq('user_id', userId).order('at', { ascending: false });
  const memoryAuditErr = missingTable(memoryAuditRaw) ? null : memoryAuditRaw;
  out.memoryLog = memoryAudit ?? [];
  const { data: memoryEmbeddings, error: memoryEmbeddingsRaw } = await db
    .from('memory_embeddings').select('*').eq('user_id', userId);
  const memoryEmbeddingsErr = missingTable(memoryEmbeddingsRaw) ? null : memoryEmbeddingsRaw;
  out.memoryEmbeddings = memoryEmbeddings ?? [];
  const { data: memoryLinks, error: memoryLinksRaw } = await db
    .from('memory_links').select('*').eq('user_id', userId);
  const memoryLinksErr = missingTable(memoryLinksRaw) ? null : memoryLinksRaw;
  out.memoryLinks = memoryLinks ?? [];

  // ── Core 4: the reasoning state ─────────────────────────────────────
  //
  // What Core 4 worked out while thinking with this person: each
  // conversation's Cognitive State (what they said they want, kept apart
  // from what Socria inferred), the Reasoning Ledger with who raised each
  // idea, the per-turn traces (content-free: which move, why, how it
  // landed) and the capability evidence. Whole, like the Mind Graph.
  const { data: core4State, error: core4StateErr } = await db
    .from('core4_state').select('conversation_id, state, updated_at').eq('user_id', userId);
  out.core4State = core4State ?? [];

  const { data: reasoningEntries, error: reasoningEntriesErr } = await db
    .from('reasoning_entries').select('*').eq('user_id', userId);
  out.reasoningLedger = reasoningEntries ?? [];

  const { data: reasoningLinks, error: reasoningLinksErr } = await db
    .from('reasoning_links').select('*').eq('user_id', userId);
  out.reasoningLinks = reasoningLinks ?? [];

  const { data: core4Turns, error: core4TurnsErr } = await db
    .from('core4_turns').select('conversation_id, turn, created_at, trace, outcome_label, outcome_confidence, outcome_source').eq('user_id', userId);
  out.core4Turns = core4Turns ?? [];

  const { data: capability, error: capabilityErr } = await db
    .from('capability_evidence').select('*').eq('user_id', userId);
  out.capabilityEvidence = capability ?? [];

  // Sharing: what they shared and with whom, what was shared with them, and
  // what they wrote on shared things. A table that does not exist yet (a
  // database that has not run the sharing migration) is an empty section,
  // not a failed export (missingTable, defined with the Mind Graph above).
  const { data: shares, error: sharesRaw } = await db
    .from('shares').select('id, resource_type, resource_id, link_role, code_role, created_at, updated_at').eq('owner_id', userId);
  const sharesErr = missingTable(sharesRaw) ? null : sharesRaw;
  out.sharesYouOwn = shares ?? [];
  const { data: memberships, error: membershipsRaw } = await db
    .from('share_members').select('share_id, role, via, created_at, accepted_at, removed_at').eq('user_id', userId);
  const membershipsErr = missingTable(membershipsRaw) ? null : membershipsRaw;
  out.sharedWithYou = memberships ?? [];
  const { data: shareComments, error: shareCommentsRaw } = await db
    .from('share_comments').select('resource_type, resource_id, anchor, body, created_at, edited_at, resolved_at').eq('user_id', userId);
  const shareCommentsErr = missingTable(shareCommentsRaw) ? null : shareCommentsRaw;
  out.yourComments = shareComments ?? [];
  const { data: shareActivity, error: shareActivityRaw } = await db
    .from('share_activity').select('resource_type, resource_id, kind, summary, created_at').eq('user_id', userId);
  const shareActivityErr = missingTable(shareActivityRaw) ? null : shareActivityRaw;
  out.yourSharedActivity = shareActivity ?? [];
  // presence is a heartbeat, not a record — exported for completeness
  const { data: presence, error: presenceRaw } = await db
    .from('share_presence').select('resource_type, resource_id, seen_at').eq('user_id', userId);
  const presenceErr = missingTable(presenceRaw) ? null : presenceRaw;
  out.yourPresence = presence ?? [];

  // Socria Rewards: the rewards they received and what became of each, their
  // promotional account, their referral code, how they themselves arrived,
  // and the friends they invited — as statuses and dates, never the friends'
  // ids (those are other people's accounts).
  const { data: promoAccount, error: promoAccountRaw } = await db
    .from('promo_accounts').select('promo_until, banked_ms, ref_month, ref_count, converted_at, updated_at').eq('user_id', userId).maybeSingle();
  const promoAccountErr = missingTable(promoAccountRaw) ? null : promoAccountRaw;
  out.rewardsAccount = promoAccount ?? null;
  const { data: promoLedger, error: promoLedgerRaw } = await db
    .from('promo_ledger').select('source, days, status, applied_ms, ends_at, created_at').eq('user_id', userId);
  const promoLedgerErr = missingTable(promoLedgerRaw) ? null : promoLedgerRaw;
  out.rewardsReceived = promoLedger ?? [];
  const { data: refCode, error: refCodeRaw } = await db
    .from('referral_codes').select('code, created_at').eq('user_id', userId).maybeSingle();
  const refCodeErr = missingTable(refCodeRaw) ? null : refCodeRaw;
  out.referralCode = refCode ?? null;
  const { data: invitedYou, error: invitedYouRaw } = await db
    .from('referrals').select('via, status, created_at, activated_at').eq('user_id', userId).maybeSingle();
  const invitedYouErr = missingTable(invitedYouRaw) ? null : invitedYouRaw;
  out.howYouArrived = invitedYou ?? null;
  const { data: youInvited, error: youInvitedRaw } = await db
    .from('referrals').select('via, status, created_at, activated_at').eq('referrer_id', userId);
  const youInvitedErr = missingTable(youInvitedRaw) ? null : youInvitedRaw;
  out.friendsYouInvited = youInvited ?? [];

  // Quick Capture (Logos 4): the private inbox, every note and photo in it.
  const { data: captures, error: capturesRaw } = await db
    .from('captures').select('id, text, attachment, created_at, updated_at').eq('user_id', userId).order('created_at', { ascending: false });
  const capturesErr = missingTable(capturesRaw) ? null : capturesRaw;
  out.captures = captures ?? [];

  // SocriaUX (/ux): every design project, whole — the artboards, annotations,
  // the reasoning map, research notes and the thread with SocriaUX.
  const { data: uxProjects, error: uxProjectsRaw } = await db
    .from('ux_projects').select('id, name, doc, created_at, updated_at').eq('user_id', userId).order('updated_at', { ascending: false });
  const uxProjectsErr = missingTable(uxProjectsRaw) ? null : uxProjectsRaw;
  out.designProjects = uxProjects ?? [];

  // SocriaUX v0 (/ux-v0): every project, whole, and what each one's model calls cost, by day.
  const { data: uxV0Projects, error: uxV0ProjectsRaw } = await db
    .from('ux_v0_projects').select('id, name, doc, created_at, updated_at').eq('user_id', userId).order('updated_at', { ascending: false });
  const uxV0ProjectsErr = missingTable(uxV0ProjectsRaw) ? null : uxV0ProjectsRaw;
  out.designProjectsV0 = uxV0Projects ?? [];
  const { data: uxV0Usage, error: uxV0UsageRaw } = await db
    .from('ux_v0_usage').select('project_id, day, calls, generations, input_tokens, output_tokens, cost_usd').eq('user_id', userId).order('day', { ascending: false });
  const uxV0UsageErr = missingTable(uxV0UsageRaw) ? null : uxV0UsageRaw;
  out.designUsageV0 = uxV0Usage ?? [];
  // …and call by call: the stage, tier and model, the tokens and the cost (no prompt or design is in this table)
  const { data: uxV0Calls, error: uxV0CallsRaw } = await db
    .from('ux_v0_calls').select('project_id, at, day, stage, tier, model, api, effort, input_tokens, cached_tokens, output_tokens, cost_usd, downgraded').eq('user_id', userId).order('at', { ascending: false });
  const uxV0CallsErr = missingTable(uxV0CallsRaw) ? null : uxV0CallsRaw;
  out.designCallsV0 = uxV0Calls ?? [];
  // …and their design systems, whole: tokens, brand rules, approved assets, every published version and its history
  const { data: uxV0Systems, error: uxV0SystemsRaw } = await db
    .from('ux_v0_systems').select('id, name, doc, created_at, updated_at').eq('user_id', userId).order('updated_at', { ascending: false });
  const uxV0SystemsErr = missingTable(uxV0SystemsRaw) ? null : uxV0SystemsRaw;
  out.designSystemsV0 = uxV0Systems ?? [];
  // …the rounds they shared for review (the artboards as shared, without the link, which is never stored) and the
  // notes left on them; and the notes they left on other people's reviews while signed in
  const { data: uxV0Reviews, error: uxV0ReviewsRaw } = await db
    .from('ux_v0_reviews').select('id, project_id, name, round, snapshot, created_at, closed_at').eq('user_id', userId).order('created_at', { ascending: false });
  const uxV0ReviewsErr = missingTable(uxV0ReviewsRaw) ? null : uxV0ReviewsRaw;
  out.designReviewsV0 = uxV0Reviews ?? [];
  const { data: uxV0Notes, error: uxV0NotesRaw } = await db
    .from('ux_v0_review_notes').select('id, review_id, artboard, x, y, kind, decision, body, author, created_at, resolved_at, reply').eq('user_id', userId).order('created_at', { ascending: true });
  const uxV0NotesErr = missingTable(uxV0NotesRaw) ? null : uxV0NotesRaw;
  out.designReviewNotesV0 = uxV0Notes ?? [];
  const { data: uxV0MyNotes, error: uxV0MyNotesRaw } = await db
    .from('ux_v0_review_notes').select('id, review_id, artboard, x, y, kind, decision, body, author, created_at, resolved_at, reply').eq('author_user', userId).order('created_at', { ascending: true });
  const uxV0MyNotesErr = missingTable(uxV0MyNotesRaw) ? null : uxV0MyNotesRaw;
  out.reviewNotesYouLeftV0 = uxV0MyNotes ?? [];

  // New Logos (/new-logos): their nodes — objectives, questions, knowledge, decisions, artifacts and where their
  // conversations are placed — the relations between them, and every kept version. The conversations themselves are
  // in `conversations` above.
  const { data: nlNodes, error: nlNodesRaw } = await db
    .from('nl_nodes').select('id, type, title, description, parent_id, conversation_id, content, state, provenance, position, archived_at, version, created_at, updated_at').eq('user_id', userId).order('created_at', { ascending: true });
  const nlNodesErr = missingTable(nlNodesRaw) ? null : nlNodesRaw;
  out.workspaceNodes = nlNodes ?? [];
  const { data: nlRelations, error: nlRelationsRaw } = await db
    .from('nl_relations').select('id, from_id, to_id, kind, note, provenance, created_at').eq('user_id', userId).order('created_at', { ascending: true });
  const nlRelationsErr = missingTable(nlRelationsRaw) ? null : nlRelationsRaw;
  out.workspaceRelations = nlRelations ?? [];
  const { data: nlVersions, error: nlVersionsRaw } = await db
    .from('nl_node_versions').select('node_id, version, snapshot, created_at').eq('user_id', userId).order('created_at', { ascending: true });
  const nlVersionsErr = missingTable(nlVersionsRaw) ? null : nlVersionsRaw;
  out.workspaceNodeVersions = nlVersions ?? [];
  const { data: nlCanvases, error: nlCanvasesRaw } = await db
    .from('nl_canvases').select('key, layout, version, updated_at').eq('user_id', userId);
  const nlCanvasesErr = missingTable(nlCanvasesRaw) ? null : nlCanvasesRaw;
  out.workspaceCanvases = nlCanvases ?? [];
  // their source library: each file's record and reading (the originals' bytes are listed with attachedFiles), and
  // which of their components refer to which source
  const { data: nlSources, error: nlSourcesRaw } = await db
    .from('nl_sources').select('id, name, file_name, mime, size, kind, file_id, doc_id, status, pages, format, conversation_ids, reading, created_at, updated_at').eq('user_id', userId).order('created_at', { ascending: true });
  const nlSourcesErr = missingTable(nlSourcesRaw) ? null : nlSourcesRaw;
  out.workspaceSources = nlSources ?? [];
  const { data: nlSourceRefs, error: nlSourceRefsRaw } = await db
    .from('nl_source_refs').select('id, source_id, node_id, passage, quote, note, ground, origin, created_at').eq('user_id', userId).order('created_at', { ascending: true });
  const nlSourceRefsErr = missingTable(nlSourceRefsRaw) ? null : nlSourceRefsRaw;
  out.workspaceSourceReferences = nlSourceRefs ?? [];
  // their workspaces' components (each component, relation and variable, and the log of changes)
  const { data: nlReps, error: nlRepsRaw } = await db
    .from('nl_representations').select('key, body, version, updated_at').eq('user_id', userId);
  const nlRepsErr = missingTable(nlRepsRaw) ? null : nlRepsRaw;
  out.workspaceRepresentations = nlReps ?? [];
  // a study they took part in: their consent and condition, and the kinds of action recorded (never content)
  const { data: nlStudy, error: nlStudyRaw } = await db
    .from('nl_study_participants').select('study, condition, consent_version, consented_at, withdrawn_at').eq('user_id', userId);
  const nlStudyErr = missingTable(nlStudyRaw) ? null : nlStudyRaw;
  out.studyParticipation = nlStudy ?? [];
  const { data: nlStudyEvents, error: nlStudyEventsRaw } = await db
    .from('nl_study_events').select('study, condition, kind, at, data').eq('user_id', userId).order('at', { ascending: true });
  const nlStudyEventsErr = missingTable(nlStudyEventsRaw) ? null : nlStudyEventsRaw;
  out.studyEvents = nlStudyEvents ?? [];

  // Metacognitive Regulation's intervention ledger: which condition each turn
  // ran under, what MR decided, how it went and what its integrity checks
  // caught — as codes, counts and turn indices. Their MR settings are on the
  // profile above (profile.mr). Only what is inside the retention window the
  // note below promises: an older row is due to be purged (lib/mr/store.ts
  // purgeExpired, daily) and is not read anywhere else either.
  const { data: mrLedger, error: mrLedgerRaw } = await db
    .from('mr_ledger').select('conversation_id, turn, kind, policy_version, arm, record, created_at').eq('user_id', userId).gte('created_at', Date.now() - MR_RETENTION_MS).order('created_at', { ascending: false });
  const mrLedgerErr = missingTable(mrLedgerRaw) ? null : mrLedgerRaw;
  out.mrLedger = mrLedger ?? [];

  // Rooms (supabase/rooms.sql): the seats they took, the rooms those seats
  // were in, and their own words there. The other person's words in a room
  // are that person's, so they are not in this file — just as deleting this
  // account leaves them standing (lib/logos-rooms-server.ts purgeUserFromRooms).
  const { data: roomSeats, error: roomSeatsRaw } = await db
    .from('logos_room_members').select('room_id, seat, display_name, joined_at, left_at').eq('user_id', userId);
  const roomSeatsErr = missingTable(roomSeatsRaw) ? null : roomSeatsRaw;
  out.roomSeats = roomSeats ?? [];
  const seatRooms = Array.from(new Set((roomSeats ?? []).map((r: { room_id: string }) => r.room_id)));
  let roomsErr: unknown = null;
  out.rooms = [];
  if (seatRooms.length) {
    const { data: rooms, error: roomsRaw } = await db
      .from('logos_rooms').select('id, code, host_user_id, seed_session, created_at, closed_at').in('id', seatRooms);
    roomsErr = missingTable(roomsRaw) ? null : roomsRaw;
    // A room's opening session is its host's words: in the host's export, and nobody else's.
    out.rooms = (rooms ?? []).map((r: { host_user_id?: string | null; seed_session?: unknown }) => {
      const { host_user_id, seed_session, ...rest } = r;
      return host_user_id === userId ? { ...rest, hosted: true, seed_session } : { ...rest, hosted: false };
    });
  }
  const { data: roomWords, error: roomWordsRaw } = await db
    .from('logos_room_events').select('room_id, id, kind, payload, created_at').eq('user_id', userId).order('created_at', { ascending: true });
  const roomWordsErr = missingTable(roomWordsRaw) ? null : roomWordsRaw;
  out.yourRoomEvents = roomWords ?? [];

  // Event RSVPs under this account's verified addresses (attendees need no
  // account, so these are found by email, not by user id). The secret behind
  // their check-in link is not included — only its hash was ever stored.
  let eventRegistrationsErr: unknown = null;
  try {
    const u = await currentUser();
    const verified = (u?.emailAddresses ?? []).filter((e) => e.verification?.status === 'verified').map((e) => e.emailAddress);
    out.eventRegistrations = await exportRegistrationsForEmails(verified);
  } catch (e) {
    eventRegistrationsErr = e;
    out.eventRegistrations = [];
  }

  // The pictures in their writing. A document's picture block says `m:<id>`;
  // each picture is listed here by that id, with a link to its file that
  // works for an hour (the files themselves are too large to put inside one
  // JSON file). Every export of a document — Word, PDF, web page — carries
  // its pictures as well.
  let writingPicturesErr: unknown = null;
  try {
    out.writingPictures = await listMedia(userId);
  } catch (e) {
    writingPicturesErr = e;
    out.writingPictures = [];
  }
  // The originals of the files they attached, kept so each opens as itself. An attachment's
  // `file` is the id each is listed by here, with a link that works for an hour.
  let attachedFilesErr: unknown = null;
  try {
    out.attachedFiles = await listOriginals(userId);
  } catch (e) {
    attachedFilesErr = e;
    out.attachedFiles = [];
  }

  out.core4Note =
    'core4State and reasoningLedger separate what you said from what Socria inferred: an ' +
    'inferred field carries its confidence and the evidence it rests on, and a ledger entry ' +
    'is marked as yours only when it is grounded in your own words. core4Turns hold no text ' +
    'at all. None of this is used to train models.';
  out.mrNote =
    'mrLedger is how Socria adjusted the way it helped you (for example, fewer questions or a ' +
    'shorter reply), why, and how it went. It holds codes and turn numbers only, none of your ' +
    'words or Socria\'s. Rows are kept 180 days and then deleted. None of it is used to train models.';

  // An export that silently ships an empty section is worse than one that
  // fails: the file looks complete and nobody can tell from the outside what
  // is missing. Every read above records its error; if any failed, the file
  // says so at the top rather than quietly under-reporting.
  const problems = [
    ['conversations', convosErr],
    ['profile', profileErr],
    ['subscription', subErr],
    ['connections', connsErr],
    ['lifecycleEmails', lifecycleErr],
    ['logosUsage', usageErr],
    ['mindNodes', mindNodesErr],
    ['mindEdges', mindEdgesErr],
    ['mindForgotten', mindTombstonesErr],
    ['mindPending', mindPendingErr],
    ['mindSources', mindSourcesErr],
    ['mindWaiting', mindStaleErr],
    ['mindProjects', mindProjectsErr],
    ['memoryVersions', memoryVersionsErr],
    ['memoryLog', memoryAuditErr],
    ['memoryEmbeddings', memoryEmbeddingsErr],
    ['memoryLinks', memoryLinksErr],
    ['core4State', core4StateErr],
    ['reasoningLedger', reasoningEntriesErr],
    ['reasoningLinks', reasoningLinksErr],
    ['core4Turns', core4TurnsErr],
    ['capabilityEvidence', capabilityErr],
    ['sharesYouOwn', sharesErr],
    ['sharedWithYou', membershipsErr],
    ['yourComments', shareCommentsErr],
    ['yourSharedActivity', shareActivityErr],
    ['yourPresence', presenceErr],
    ['rewardsAccount', promoAccountErr],
    ['rewardsReceived', promoLedgerErr],
    ['referralCode', refCodeErr],
    ['howYouArrived', invitedYouErr],
    ['friendsYouInvited', youInvitedErr],
    ['captures', capturesErr],
    ['designProjects', uxProjectsErr],
    ['designProjectsV0', uxV0ProjectsErr],
    ['designUsageV0', uxV0UsageErr],
    ['designCallsV0', uxV0CallsErr],
    ['designSystemsV0', uxV0SystemsErr],
    ['designReviewsV0', uxV0ReviewsErr],
    ['designReviewNotesV0', uxV0NotesErr],
    ['reviewNotesYouLeftV0', uxV0MyNotesErr],
    ['workspaceNodes', nlNodesErr],
    ['workspaceRelations', nlRelationsErr],
    ['workspaceNodeVersions', nlVersionsErr],
    ['workspaceCanvases', nlCanvasesErr],
    ['workspaceSources', nlSourcesErr],
    ['workspaceSourceReferences', nlSourceRefsErr],
    ['workspaceRepresentations', nlRepsErr],
    ['studyParticipation', nlStudyErr],
    ['studyEvents', nlStudyEventsErr],
    ['mrLedger', mrLedgerErr],
    ['roomSeats', roomSeatsErr],
    ['rooms', roomsErr],
    ['yourRoomEvents', roomWordsErr],
    ['eventRegistrations', eventRegistrationsErr],
    ['writingPictures', writingPicturesErr],
    ['attachedFiles', attachedFilesErr],
  ]
    .filter(([, e]) => !!e)
    .map(([name]) => name as string);

  if (problems.length) {
    out.incomplete = problems;
    out.incompleteNote =
      'Some sections could not be read and are empty or partial in this file: ' +
      problems.join(', ') +
      '. This export is NOT complete. Please try again, or email hellosocria@gmail.com.';
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(out, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="socria-export-${stamp}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
