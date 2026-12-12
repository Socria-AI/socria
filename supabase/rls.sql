-- Socria: deny-by-default Row Level Security.
--
-- Why this exists even though the app already scopes every query.
--
-- The Next.js API is the only thing that talks to Postgres, and it does so
-- with the service role key, which bypasses RLS entirely. So these policies
-- are NOT what keeps one user out of another user's rows — the `.eq('user_id',
-- userId)` filter on every read and write is. What RLS buys is the second
-- wall: if the anon/publishable key ever leaks, gets embedded in a client
-- bundle by mistake, or someone enables Supabase's auto-generated REST API
-- against these tables, the answer is zero rows instead of the whole table.
--
-- Enabling RLS with no policies is deliberate. There is no Supabase Auth JWT
-- in this system — identity comes from Clerk and lives only in the Next.js
-- process — so there is no `auth.uid()` to write a policy against. "Nobody
-- but the service role" is the honest, enforceable rule, and it is exactly
-- the posture we want.
--
-- Safe to re-run. Run this against the same project as schema.sql.

alter table conversations        enable row level security;
alter table user_profiles        enable row level security;
alter table logos_connections    enable row level security;
alter table socria_subscriptions enable row level security;
alter table logos_usage          enable row level security;
alter table lifecycle_emails     enable row level security;
alter table mind_nodes          enable row level security;
alter table mind_edges          enable row level security;
alter table mind_tombstones     enable row level security;
alter table mind_pending        enable row level security;
alter table mind_sources        enable row level security;
alter table mind_stale        enable row level security;
alter table mind_projects       enable row level security;
alter table core4_state         enable row level security;
alter table reasoning_entries   enable row level security;
alter table reasoning_links     enable row level security;
alter table core4_turns         enable row level security;
alter table capability_evidence enable row level security;

-- Force it for the table owner too, so a future superuser-ish role does not
-- silently slip past the policies it thinks are protecting it. The service
-- role key used by the API still bypasses RLS; this closes the owner path,
-- not that one.
alter table conversations        force row level security;
alter table user_profiles        force row level security;
alter table logos_connections    force row level security;
alter table socria_subscriptions force row level security;
alter table logos_usage          force row level security;
alter table lifecycle_emails     force row level security;
alter table mind_nodes          force row level security;
alter table mind_edges          force row level security;
alter table mind_tombstones     force row level security;
alter table mind_pending        force row level security;
alter table mind_sources        force row level security;
alter table mind_stale        force row level security;
alter table mind_projects       force row level security;
alter table core4_state         force row level security;
alter table reasoning_entries   force row level security;
alter table reasoning_links     force row level security;
alter table core4_turns         force row level security;
alter table capability_evidence force row level security;

-- Deliberately no policies. With RLS on and no policy granting access, anon
-- and authenticated see nothing. If direct client access is ever added, add
-- policies here at the same time — do not disable RLS to make it work.

-- Belt and braces: revoke the table grants Supabase hands the API roles by
-- default, so the failure mode is a permission error rather than an empty
-- result that could be mistaken for "no data".
revoke all on conversations        from anon, authenticated;
revoke all on user_profiles        from anon, authenticated;
revoke all on logos_connections    from anon, authenticated;
revoke all on socria_subscriptions from anon, authenticated;
revoke all on logos_usage          from anon, authenticated;
revoke all on lifecycle_emails     from anon, authenticated;
revoke all on mind_nodes          from anon, authenticated;
revoke all on mind_edges          from anon, authenticated;
revoke all on mind_tombstones     from anon, authenticated;
revoke all on mind_pending        from anon, authenticated;
revoke all on mind_sources        from anon, authenticated;
revoke all on mind_stale        from anon, authenticated;
revoke all on mind_projects       from anon, authenticated;
revoke all on core4_state         from anon, authenticated;
revoke all on reasoning_entries   from anon, authenticated;
revoke all on reasoning_links     from anon, authenticated;
revoke all on core4_turns         from anon, authenticated;
revoke all on capability_evidence from anon, authenticated;

-- Sharing (schema.sql, "Sharing"). Reached only through lib/share/server.ts,
-- which checks the role before every read and write.
alter table shares         enable row level security;
alter table shares         force row level security;
alter table share_members  enable row level security;
alter table share_members  force row level security;
alter table share_comments enable row level security;
alter table share_comments force row level security;
alter table share_activity enable row level security;
alter table share_activity force row level security;
revoke all on shares         from anon, authenticated;
revoke all on share_members  from anon, authenticated;
revoke all on share_comments from anon, authenticated;
revoke all on share_activity from anon, authenticated;
alter table share_presence enable row level security;
alter table share_presence force row level security;
revoke all on share_presence from anon, authenticated;

-- lifecycle_emails is the one table here that holds a STATED PREFERENCE
-- rather than something the person made: the `unsubscribed` row is somebody
-- saying "stop". Readable, it says who has opted out of email; writable, it
-- is a switch on somebody else's inbox in either direction. It joined this
-- file late — it was the only table in schema.sql without RLS — because
-- adding a table and adding its wall are two separate acts and only one of
-- them breaks anything. test/rls-covers-schema now fails the build instead.
--
-- The browser holds no Supabase credentials at all: everything goes through our
-- own authenticated routes. The walls stay regardless — they are the second
-- line, not the first.

-- Socria Rewards (schema.sql, "Socria Rewards"). Reached only through
-- lib/rewards/supabase-rewards-store.ts with the service role. A promotional
-- account is entitlement state: readable, it says who holds free time;
-- writable, it is free Socria One for anyone who asks.
alter table promo_accounts enable row level security;
alter table promo_accounts force row level security;
alter table promo_ledger   enable row level security;
alter table promo_ledger   force row level security;
alter table referral_codes enable row level security;
alter table referral_codes force row level security;
alter table referrals      enable row level security;
alter table referrals      force row level security;
revoke all on promo_accounts from anon, authenticated;
revoke all on promo_ledger   from anon, authenticated;
revoke all on referral_codes from anon, authenticated;
revoke all on referrals      from anon, authenticated;

-- First-party product counts (schema.sql product_events): anonymous, but
-- still nobody's business but the service role's.
alter table product_events enable row level security;
alter table product_events force row level security;
revoke all on product_events from anon, authenticated;
-- A function is executable by PUBLIC unless that grant is taken away, and
-- the anon key reaches every public function over RPC: only the service role
-- (the Next.js server) may count.
revoke execute on function bump_product_event(text, text, text, text, integer) from public, anon, authenticated;
grant execute on function bump_product_event(text, text, text, text, integer) to service_role;

-- Quick Capture (schema.sql captures): one person's private notes and photos,
-- reached only through /api/captures with the service role.
alter table captures enable row level security;
alter table captures force row level security;
revoke all on captures from anon, authenticated;

-- Socria events (schema.sql "Socria events"). Reached only through the
-- event routes with the service role: the public RSVP route writes one row
-- and reads nothing back but the attendee's own; everything else is staff- or
-- admin-only (lib/events/staff.ts). No public attendee directory exists.
alter table events               enable row level security;
alter table events               force row level security;
alter table event_registrations  enable row level security;
alter table event_registrations  force row level security;
alter table event_sheet_sync     enable row level security;
alter table event_sheet_sync     force row level security;
revoke all on events              from anon, authenticated;
revoke all on event_registrations from anon, authenticated;
revoke all on event_sheet_sync    from anon, authenticated;

-- Metacognitive Regulation's intervention ledger (schema.sql mr_ledger):
-- content-free codes about how Socria adjusted its help for one person,
-- reached only through lib/mr/store.ts with the service role.
alter table mr_ledger enable row level security;
alter table mr_ledger force row level security;
revoke all on mr_ledger from anon, authenticated;

-- SocriaUX design projects (schema.sql ux_projects): one designer's projects,
-- reached only through /api/ux/projects with the service role.
alter table ux_projects enable row level security;
alter table ux_projects force row level security;
revoke all on ux_projects from anon, authenticated;

-- SocriaUX v0 (schema.sql ux_v0_projects, ux_v0_usage): one designer's
-- projects and spend, reached only through /api/ux-v0/* with the service role.
alter table ux_v0_projects enable row level security;
alter table ux_v0_projects force row level security;
revoke all on ux_v0_projects from anon, authenticated;
alter table ux_v0_systems enable row level security;
alter table ux_v0_systems force row level security;
revoke all on ux_v0_systems from anon, authenticated;
alter table ux_v0_reviews enable row level security;
alter table ux_v0_reviews force row level security;
revoke all on ux_v0_reviews from anon, authenticated;
alter table ux_v0_review_notes enable row level security;
alter table ux_v0_review_notes force row level security;
revoke all on ux_v0_review_notes from anon, authenticated;
alter table ux_v0_usage enable row level security;
alter table ux_v0_usage force row level security;
revoke all on ux_v0_usage from anon, authenticated;
revoke execute on function bump_ux_v0_usage(text, text, text, integer, integer, bigint, bigint, numeric, bigint) from public, anon, authenticated;
grant execute on function bump_ux_v0_usage(text, text, text, integer, integer, bigint, bigint, numeric, bigint) to service_role;
alter table ux_v0_calls enable row level security;
alter table ux_v0_calls force row level security;
revoke all on ux_v0_calls from anon, authenticated;

-- New Logos (schema.sql, "New Logos"). Reached only through lib/new-logos/store-supabase.ts, which scopes every
-- query to the owner. Deny-by-default like everything above.
alter table nl_nodes         enable row level security;
alter table nl_nodes         force row level security;
alter table nl_relations     enable row level security;
alter table nl_relations     force row level security;
alter table nl_node_versions enable row level security;
alter table nl_node_versions force row level security;
revoke all on nl_nodes         from anon, authenticated;
revoke all on nl_relations     from anon, authenticated;
revoke all on nl_node_versions from anon, authenticated;
alter table nl_canvases      enable row level security;
alter table nl_canvases      force row level security;
revoke all on nl_canvases      from anon, authenticated;
alter table nl_sources       enable row level security;
alter table nl_sources       force row level security;
revoke all on nl_sources       from anon, authenticated;
alter table nl_source_refs   enable row level security;
alter table nl_source_refs   force row level security;
revoke all on nl_source_refs   from anon, authenticated;
alter table nl_representations enable row level security;
alter table nl_representations force row level security;
revoke all on nl_representations from anon, authenticated;
alter table nl_study_participants enable row level security;
alter table nl_study_participants force row level security;
revoke all on nl_study_participants from anon, authenticated;
alter table nl_study_events enable row level security;
alter table nl_study_events force row level security;
revoke all on nl_study_events from anon, authenticated;

-- Socria Memory (schema.sql / memory.sql, "Socria Memory"). Reached only through lib/memory/store.ts and
-- lib/mind/store.ts with the service role, every query scoped to the owner (a person, or 'org:<id>' for an
-- organisation's memory, which the service only reads for a member of that organisation). Deny-by-default.
alter table memory_versions   enable row level security;
alter table memory_versions   force row level security;
revoke all on memory_versions   from anon, authenticated;
alter table memory_audit      enable row level security;
alter table memory_audit      force row level security;
revoke all on memory_audit      from anon, authenticated;
alter table memory_embeddings enable row level security;
alter table memory_embeddings force row level security;
revoke all on memory_embeddings from anon, authenticated;
alter table memory_links      enable row level security;
alter table memory_links      force row level security;
revoke all on memory_links      from anon, authenticated;
