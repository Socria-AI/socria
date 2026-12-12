-- Socria conversation storage.
-- Run this once against your Supabase project (SQL Editor or psql).
-- All access goes through the Next.js API using the service role key, which
-- bypasses RLS; every query there is scoped with .eq('user_id', ...) and that
-- is the control that keeps accounts apart. Run rls.sql alongside this file
-- anyway: it turns RLS on with no policies, so a leaked anon key or an
-- accidentally exposed REST endpoint returns nothing instead of everything.

create table if not exists conversations (
  id text primary key,
  user_id text not null,
  title text not null default 'New thought session',
  messages jsonb not null default '[]'::jsonb,
  memory jsonb not null default '{}'::jsonb,
  updated_at bigint not null,
  created_at timestamptz not null default now()
);

-- If the conversations table already existed from an earlier deploy, add
-- the memory column. Safe to re-run.
alter table conversations
  add column if not exists memory jsonb not null default '{}'::jsonb;

create index if not exists conversations_user_updated_idx
  on conversations (user_id, updated_at desc);

-- Logos sessions share this table with ordinary chats so both surfaces can
-- list one another's work. 'kind' tells them apart; 'map' holds the Thinking
-- Map for logos rows and stays null for chats.
alter table conversations
  add column if not exists kind text not null default 'chat';
alter table conversations
  add column if not exists map jsonb;
-- The Draft Space: the person's own writing, kept with the session that
-- produced it. Null for chats and for logos sessions nobody has written in.
alter table conversations
  add column if not exists draft jsonb;
-- Grounded context: material the user attached to specific Thinking Map
-- nodes (from Drive, Notion, Calendar, Gmail, the web, pastes, uploads).
-- Keyed by node id. Null for chats and ungrounded sessions.
alter table conversations
  add column if not exists contexts jsonb;

-- Imported "about you" profiles (AI history import). One row per user;
-- stores the profile the user pasted from another AI. Safe to re-run.
create table if not exists user_profiles (
  user_id text primary key,
  profile text not null default '',
  updated_at bigint not null,
  created_at timestamptz not null default now()
);

-- Cross-conversation thinking journey (evolving understanding, open
-- threads, timeline). Safe to re-run.
alter table user_profiles
  add column if not exists understanding jsonb not null default '{}'::jsonb;

-- What this person has already been taught (lib/first-run.ts): milestone →
-- first reached. Merged as a union with the browser's copy, so a second
-- device never re-runs a first-run sequence. Safe to re-run.
alter table user_profiles
  add column if not exists first_run jsonb not null default '{}'::jsonb;

-- How Socria talks with this person (lib/conversation-style.ts): 'thinker',
-- 'direct', 'companion' or 'challenger', chosen under Manage Account →
-- Personalization and carried into Core 4 and Logos on every device. Null is
-- never chosen, which is the Thinker. Validated by the only writer
-- (/api/profile) rather than by a constraint, so a fifth style needs no
-- migration. Safe to re-run.
alter table user_profiles
  add column if not exists conversation_style text;

-- How the person arranged their Universal Map (lib/logos5/arrange.ts): where
-- they put conversations, the order of each Project, stars, hidden ones, the
-- links and notes they drew, how the map is shown, and saved views. Only
-- their choices — never a conversation's words. Read and written whole by
-- /api/profile, bounded by parseArrangement on the way in and out; the newer
-- of the browser's copy and this one wins. Safe to re-run.
alter table user_profiles
  add column if not exists universal_map jsonb;


-- Per-user OAuth connections for Logos "Add context" (Google, Notion).
-- The token bundle is stored encrypted in `secret` (AES-256-GCM via
-- CONNECTION_SECRET); this table never holds a plaintext token.
create table if not exists logos_connections (
  user_id text not null,
  provider text not null,
  secret text not null,
  account text,
  updated_at bigint not null,
  created_at timestamptz not null default now(),
  primary key (user_id, provider)
);

-- Socria One subscriptions. One row per user; Stripe is the source of truth
-- and this table is its local projection, written only by the webhook.
-- `status` is Stripe's own subscription status verbatim ('active', 'trialing',
-- 'past_due', 'canceled', …) so we never invent a vocabulary of our own.
create table if not exists socria_subscriptions (
  user_id text primary key,
  stripe_customer_id text not null,
  stripe_subscription_id text,
  status text not null default 'incomplete',
  price_id text,
  -- when the paid period runs out; entitlement survives a cancellation until
  -- this passes, because someone who cancels has already paid for the month
  current_period_end bigint,
  cancel_at_period_end boolean not null default false,
  updated_at bigint not null,
  created_at timestamptz not null default now()
);

-- Which moment led to the subscription — the prompt trigger ('map-full',
-- 'explore-spent') and the surface it was on ('logos', 'one-page'). Short
-- tokens from a fixed allow-list (lib/checkout-attribution.ts), never free
-- text. Written best-effort by the webhook; the entitlement never waits on it.
alter table socria_subscriptions
  add column if not exists attributed_trigger text;
alter table socria_subscriptions
  add column if not exists attributed_surface text;

create index if not exists socria_subscriptions_customer_idx
  on socria_subscriptions (stripe_customer_id);

-- Metered usage, for the free tier's boundaries.
--
-- One row per (person, scope, counter). `scope` is what the counter resets
-- with: a calendar month for the monthly ones ('2026-08'), or a single
-- conversation for the per-chat ones ('chat:lg_abc123'). Sharing one table
-- between the two keeps a single place to read, write and expire — and makes
-- adding a counter a config change rather than a migration.
--
-- Deliberately NOT in `conversations`: a per-chat counter must survive the
-- conversation being deleted, or deleting a chat would refund what it spent.
create table if not exists logos_usage (
  user_id text not null,
  scope text not null,
  counter text not null,
  n integer not null default 0,
  updated_at bigint not null,
  primary key (user_id, scope, counter)
);

create index if not exists logos_usage_user_scope_idx
  on logos_usage (user_id, scope);

-- Atomic increment. Read-then-write from the application would race two
-- tabs against each other and lose counts; this cannot.
create or replace function bump_logos_usage(
  p_user text, p_scope text, p_counter text, p_by integer, p_at bigint
) returns integer
language plpgsql
as $$
declare
  out_n integer;
begin
  insert into logos_usage (user_id, scope, counter, n, updated_at)
  values (p_user, p_scope, p_counter, p_by, p_at)
  on conflict (user_id, scope, counter)
  do update set n = logos_usage.n + p_by, updated_at = p_at
  returning n into out_n;
  return out_n;
end;
$$;

-- ── Free-tier allowances, spent atomically (lib/quota.ts) ─────────────
--
-- bump_logos_usage counts; it cannot refuse. The plan boundaries need a
-- function that refuses AND counts in one statement, because "read the count,
-- run the model, then add one" lets two requests that arrive together both
-- read the last free unit and both spend it. Four functions, all keyed on the
-- same table and safe to re-run:
--
--   consume_logos_usage  take p_by units if that keeps n within p_limit
--                        (null = no limit); the new n, or -1 when refused
--   refund_logos_usage   give units back after a failed operation, never
--                        below zero; the new n
--   claim_logos_unit     a unit that is charged ONCE per thing (a
--                        conversation, a Logic Map, an artifact, a document): 'already'
--                        when this thing was charged before, 'claimed' when
--                        this call charged it, 'refused' at the limit
--   release_logos_unit   undo a claim whose operation failed; true when there
--                        was one to undo
--
-- The UPDATE ... WHERE n + p_by <= p_limit is the whole of the concurrency
-- story: the row lock serialises racing updates, and READ COMMITTED re-checks
-- the WHERE against the committed row, so the loser of a race on the last
-- unit matches nothing and is refused. claim_logos_unit takes that same row
-- lock first (SELECT ... FOR UPDATE) so its marker check and its count cannot
-- interleave with another claim for the same person and counter.

-- No counter goes below zero, whatever a caller sends. NOT VALID so adding it
-- never fails on old rows; every write from here on is checked.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'logos_usage_n_nonneg') then
    alter table logos_usage add constraint logos_usage_n_nonneg check (n >= 0) not valid;
  end if;
end;
$$;

create or replace function consume_logos_usage(
  p_user text, p_scope text, p_counter text, p_by integer, p_limit integer, p_at bigint
) returns integer
language plpgsql
as $$
declare
  out_n integer;
begin
  if p_by is null or p_by < 1 then
    return -1;
  end if;
  insert into logos_usage (user_id, scope, counter, n, updated_at)
  values (p_user, p_scope, p_counter, 0, p_at)
  on conflict (user_id, scope, counter) do nothing;
  update logos_usage
     set n = n + p_by, updated_at = p_at
   where user_id = p_user and scope = p_scope and counter = p_counter
     and (p_limit is null or n + p_by <= p_limit)
  returning n into out_n;
  if not found then
    return -1;
  end if;
  return out_n;
end;
$$;

create or replace function refund_logos_usage(
  p_user text, p_scope text, p_counter text, p_by integer, p_at bigint
) returns integer
language plpgsql
as $$
declare
  out_n integer;
begin
  update logos_usage
     set n = greatest(0, n - greatest(coalesce(p_by, 0), 0)), updated_at = p_at
   where user_id = p_user and scope = p_scope and counter = p_counter
  returning n into out_n;
  return coalesce(out_n, 0);
end;
$$;

create or replace function claim_logos_unit(
  p_user text, p_mark text, p_scope text, p_counter text, p_limit integer, p_at bigint
) returns text
language plpgsql
as $$
declare
  cur integer;
begin
  insert into logos_usage (user_id, scope, counter, n, updated_at)
  values (p_user, p_scope, p_counter, 0, p_at)
  on conflict (user_id, scope, counter) do nothing;
  select n into cur from logos_usage
   where user_id = p_user and scope = p_scope and counter = p_counter
   for update;
  if exists (
    select 1 from logos_usage
     where user_id = p_user and scope = p_mark and counter = p_counter and n > 0
  ) then
    return 'already';
  end if;
  if p_limit is not null and cur >= p_limit then
    return 'refused';
  end if;
  update logos_usage set n = n + 1, updated_at = p_at
   where user_id = p_user and scope = p_scope and counter = p_counter;
  insert into logos_usage (user_id, scope, counter, n, updated_at)
  values (p_user, p_mark, p_counter, 1, p_at)
  on conflict (user_id, scope, counter) do update set n = 1, updated_at = p_at;
  return 'claimed';
end;
$$;

create or replace function release_logos_unit(
  p_user text, p_mark text, p_scope text, p_counter text, p_at bigint
) returns boolean
language plpgsql
as $$
begin
  -- the same lock order as a claim: the count first, then the marker
  perform 1 from logos_usage
   where user_id = p_user and scope = p_scope and counter = p_counter
   for update;
  delete from logos_usage
   where user_id = p_user and scope = p_mark and counter = p_counter and n > 0;
  if not found then
    return false;
  end if;
  update logos_usage set n = greatest(0, n - 1), updated_at = p_at
   where user_id = p_user and scope = p_scope and counter = p_counter;
  return true;
end;
$$;

-- ── A free account's week of tokens (lib/sleep-server.ts, Sleep Mode) ─
--
-- supabase/weekly-tokens.sql, kept here too. One row per person per week
-- ('week:<Monday>', counter 'tokens') holds the tokens settled; each AI call
-- still running holds its share in a row of its own ('tokhold:<week>:<id>'),
-- which stops counting after p_ttl ms if its call never returns. Both
-- functions take the week's row lock first, so concurrent requests for one
-- person are held one at a time and never past the limit (docs/SLEEP-MODE.md).

create or replace function reserve_logos_tokens(
  p_user text, p_week text, p_hold text, p_want integer, p_min integer, p_limit integer, p_ttl bigint, p_at bigint
) returns jsonb
language plpgsql
as $$
declare
  cur integer;
  held integer;
  free integer;
  take integer;
  want integer := greatest(coalesce(p_want, 1), 1);
  least_free integer := greatest(coalesce(p_min, 1), 1);
begin
  insert into logos_usage (user_id, scope, counter, n, updated_at)
  values (p_user, p_week, 'tokens', 0, p_at)
  on conflict (user_id, scope, counter) do nothing;
  -- the lock every hold and settle for this person's week takes first
  select n into cur from logos_usage
   where user_id = p_user and scope = p_week and counter = 'tokens'
   for update;
  -- holds whose call never came back stop counting
  delete from logos_usage
   where user_id = p_user and counter = 'tokens' and scope like 'tokhold:%'
     and updated_at < p_at - coalesce(p_ttl, 600000);
  select coalesce(sum(n), 0)::integer into held from logos_usage
   where user_id = p_user and counter = 'tokens' and scope like 'tokhold:' || p_week || ':%';
  if p_limit is null then
    take := want;
  else
    free := p_limit - cur - held;
    if free < least_free then
      return jsonb_build_object('granted', 0, 'used', cur, 'held', held);
    end if;
    take := least(want, free);
  end if;
  insert into logos_usage (user_id, scope, counter, n, updated_at)
  values (p_user, 'tokhold:' || p_week || ':' || p_hold, 'tokens', take, p_at)
  on conflict (user_id, scope, counter) do update set n = excluded.n, updated_at = excluded.updated_at;
  return jsonb_build_object('granted', take, 'used', cur, 'held', held + take);
end;
$$;

create or replace function settle_logos_tokens(
  p_user text, p_week text, p_hold text, p_tokens integer, p_at bigint
) returns integer
language plpgsql
as $$
declare
  out_n integer;
begin
  insert into logos_usage (user_id, scope, counter, n, updated_at)
  values (p_user, p_week, 'tokens', 0, p_at)
  on conflict (user_id, scope, counter) do nothing;
  -- the same lock, in the same order, as a hold
  select n into out_n from logos_usage
   where user_id = p_user and scope = p_week and counter = 'tokens'
   for update;
  delete from logos_usage
   where user_id = p_user and scope = 'tokhold:' || p_week || ':' || p_hold and counter = 'tokens';
  if not found then
    -- settled already (a retry), or expired: nothing is added twice
    return out_n;
  end if;
  update logos_usage
     set n = n + greatest(coalesce(p_tokens, 0), 0), updated_at = p_at
   where user_id = p_user and scope = p_week and counter = 'tokens'
  returning n into out_n;
  return out_n;
end;
$$;

-- Lifecycle email: the ledger of who has had which note, and who has said
-- stop.
--
-- One row per (person, kind), and the primary key is the idempotency: a
-- sender INSERTS first and sends only if the insert went in, so two crons
-- overlapping or a webhook retried by Stripe collide on the key and only one
-- of them sends. `due_at` is for the deferred kinds (limit-chats is claimed
-- at the refusal and sent a day later); `sent_at` is set once the provider
-- accepted it, and an unsent row is deleted when the provider refused.
--
-- The opt-out is a row too, with kind = 'unsubscribed'. Same table, so a
-- database that can send can record a refusal without a second migration.
-- Holds ids and timestamps only — never an address, never content.
create table if not exists lifecycle_emails (
  user_id text not null,
  kind text not null,
  created_at bigint not null,
  due_at bigint,
  sent_at bigint,
  primary key (user_id, kind)
);

-- The cron reads "due and unsent" by kind; without this it scans the table.
create index if not exists lifecycle_emails_due_idx
  on lifecycle_emails (kind, due_at)
  where sent_at is null;

-- Who the day-N notes may go to, decided in the database rather than by
-- reading every conversation into the application to find two hundred people.
--
-- A candidate's FIRST conversation was made in [p_from, p_to) — the window
-- for "between N and N+1 days in" — and nothing of theirs has changed for a
-- day (max(updated_at) < p_now - 24h): a note that lands while the person is
-- still working is noise. The anti-join drops anyone who has had this kind
-- already, or who has said stop. The kind is a parameter so day-3 and day-7
-- share one function and one set of rules.
--
-- Times are epoch milliseconds (bigint) throughout, matching updated_at and
-- the rest of the ledger; created_at is a timestamptz and is converted.
create or replace function lifecycle_candidates(
  p_kind text, p_from bigint, p_to bigint, p_now bigint, p_limit integer
) returns table (user_id text, first_at bigint, last_at bigint)
language plpgsql
stable
as $$
begin
  return query
    select c.user_id,
           (extract(epoch from min(c.created_at)) * 1000)::bigint as first_at,
           max(c.updated_at)::bigint as last_at
      from conversations c
     where not exists (
             select 1 from lifecycle_emails l
              where l.user_id = c.user_id
                and l.kind in (p_kind, 'unsubscribed')
           )
     group by c.user_id
    having (extract(epoch from min(c.created_at)) * 1000)::bigint >= p_from
       and (extract(epoch from min(c.created_at)) * 1000)::bigint <  p_to
       and max(c.updated_at) < p_now - 86400000
     order by first_at
     limit p_limit;
end;
$$;

-- The grouping above walks conversations by person and first date.
create index if not exists conversations_user_created_idx
  on conversations (user_id, created_at);

-- ── The Mind Graph ──────────────────────────────────────────────────
--
-- Core 4's persistent memory. Not a store that a graph is drawn FROM — the
-- graph IS the store. A row in mind_nodes is a memory; retrieval walks
-- mind_edges; the Memory page reads these same rows. If a node is not here,
-- Core does not know it.
--
-- Rows rather than a jsonb blob on user_profiles, which is where the flat
-- memory it replaces lives. One array per user means every read pulls the
-- whole thing, nothing can be indexed, two-hop traversal happens in
-- application memory, and the Memory page would load a person's entire
-- history to draw anything. Rows are the difference between a graph and a
-- list that mentions relationships.
--
-- Postgres rather than a graph database: a realistic graph is hundreds to
-- low thousands of nodes per person, which two- and three-hop traversal
-- handles comfortably here — and staying in Postgres means account deletion
-- and export already reach it by the rules this codebase enforces.

create table if not exists mind_nodes (
  user_id text not null,
  id text not null,
  -- A STRING, not an enum. The ontology is meant to grow, and an enum makes
  -- that a migration every time. Unknown types store and render; see
  -- KNOWN_NODE_TYPES in lib/mind/types.ts for the ones with colours.
  type text not null,
  label text not null,
  content text not null default '',
  aliases jsonb not null default '[]'::jsonb,
  status text not null default 'active',
  -- Two axes on purpose. `confidence` is how sure SOCRIA is this is true;
  -- `certainty` is how sure the PERSON seemed. Collapsing them loses the
  -- difference between "they are sure" and "we are sure".
  confidence real not null default 0.5,
  certainty real not null default 0.5,
  importance real not null default 0.4,
  -- Decayed recall strength, written on access: recall strengthens memory
  -- and unused regions fade.
  activation real not null default 0.2,
  seen integer not null default 1,
  -- Never carried into Logos, whose map can be exported as an image.
  private boolean not null default false,
  -- An ARRAY because grounds accumulate: first inferred from a remark, later
  -- stated outright, later supported by a file. That history is what
  -- justifies a rising confidence.
  provenance jsonb not null default '[]'::jsonb,
  created_at bigint not null,
  updated_at bigint not null,
  last_accessed bigint not null,
  primary key (user_id, id)
);

create index if not exists mind_nodes_user_type_idx on mind_nodes (user_id, type);
create index if not exists mind_nodes_user_status_idx on mind_nodes (user_id, status);
create index if not exists mind_nodes_user_seen_idx on mind_nodes (user_id, last_accessed desc);
create index if not exists mind_nodes_label_idx on mind_nodes (user_id, lower(label));

-- Edges are first-class rows with their own provenance and their own
-- reinforcement history, not a column on a node.
create table if not exists mind_edges (
  user_id text not null,
  id text not null,
  source_id text not null,
  target_id text not null,
  relationship text not null,
  confidence real not null default 0.6,
  -- How strongly activation flows across it. Reinforced on each sighting.
  strength real not null default 0.5,
  provenance jsonb not null default '[]'::jsonb,
  created_at bigint not null,
  updated_at bigint not null,
  last_reinforced bigint not null,
  primary key (user_id, id)
);

-- Indexed BOTH ways: activation spreads in both directions, because a
-- project reaches its goals and a goal reaches the project it belongs to.
create index if not exists mind_edges_source_idx on mind_edges (user_id, source_id);
create index if not exists mind_edges_target_idx on mind_edges (user_id, target_id);

-- What has been forgotten. The one table here that only ever grows.
--
-- Without it, deleting a memory is theatre: the next extraction notices the
-- same thing again and puts it back, the person deletes it a second time,
-- and concludes — correctly — that deletion does not work. The fingerprint
-- is type + normalised label rather than an id, because an id is regenerated
-- on every extraction and an id-keyed tombstone would stop nothing.
create table if not exists mind_tombstones (
  user_id text not null,
  fingerprint text not null,
  created_at bigint not null,
  primary key (user_id, fingerprint)
);

-- Claims about the person noticed once and not yet believed.
--
-- This is what makes "a generalisation needs a second sighting" possible
-- rather than merely stated. Without somewhere to record a first sighting
-- the rule blocks every sighting forever — nothing is created, so nothing
-- can be matched, so a real pattern could never be learned. These are NOT
-- nodes: retrieval cannot reach them and no prompt ever sees them.
--
-- `sources` holds distinct CONVERSATION ids, not a count. Ten turns of one
-- conversation about one difficult meeting is one afternoon read ten times,
-- not ten pieces of evidence.
create table if not exists mind_pending (
  user_id text not null,
  fingerprint text not null,
  type text not null,
  label text not null,
  content text not null default '',
  sources jsonb not null default '[]'::jsonb,
  first_at bigint not null,
  last_at bigint not null,
  primary key (user_id, fingerprint)
);

-- Uploaded files, kept so a character offset points at something. A claim
-- derived from a file carries charStart/charEnd in its provenance, and the
-- Memory page shows the sentence it came from — which needs the text.
create table if not exists mind_sources (
  user_id text not null,
  id text not null,
  name text not null,
  bytes integer not null default 0,
  text text not null default '',
  created_at bigint not null,
  primary key (user_id, id)
);

-- What is waiting on a change somebody made.
--
-- A node here is not wrong and not lower-confidence: it RESTS ON something
-- that moved and nobody has looked at it since. Keeping that in its own table
-- rather than as a column on mind_nodes is deliberate — it is a fact about a
-- pair of rows and a moment, it clears without touching the node's own
-- updated_at (so recall and reinforcement are not disturbed by it), and a node
-- deleted outright takes its marks with it rather than leaving a status behind.
--
-- `kind` is the only part a machine may act on: 'recompute' sits on something
-- a computation produced, and re-running the computation is not an opinion.
-- 'review' sits on a claim, and nothing but the person may clear one — see
-- settle() in lib/workspace/impact.ts.
create table if not exists mind_stale (
  user_id text not null,
  node_id text not null,
  -- the node whose change caused this, and what it was called at the time, so
  -- the mark still reads after a rename or a deletion
  because_id text not null,
  because_label text not null default '',
  kind text not null default 'review',
  distance integer not null default 1,
  at bigint not null,
  primary key (user_id, node_id)
);

create index if not exists mind_stale_user_at_idx on mind_stale (user_id, at desc);

-- ── Projects ─────────────────────────────────────────────────────────
--
-- A Project is a focused REGION of the one Mind Graph, not a second store.
-- Its presence in the graph is an ordinary `Project` row in mind_nodes (the
-- anchor, node_id below) with ordinary edges running to it; everything a
-- Project "contains" is reached through those edges. This table holds only
-- the workspace: what it is called, what the person says it is for, how they
-- want its conversations handled, and whether it is archived.
--
-- There is deliberately no project_id on mind_nodes or mind_edges. A memory
-- is not owned by a Project; it is CONNECTED to one, and may be connected to
-- several. See lib/mind/projects.ts.
create table if not exists mind_projects (
  user_id text not null,
  id text not null,
  node_id text not null,
  name text not null,
  description text not null default '',
  instructions text not null default '',
  archived boolean not null default false,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

create index if not exists mind_projects_user_updated_idx on mind_projects (user_id, updated_at desc);
create unique index if not exists mind_projects_user_name_idx on mind_projects (user_id, lower(name));
-- Project Home: the mark a Project wears. Both nullable and both validated
-- against fixed lists in lib/project-home.ts (a glyph id and a muted colour
-- key), so nothing a browser sends is ever drawn as-is.
alter table mind_projects add column if not exists icon text;
alter table mind_projects add column if not exists color text;

-- Conversations and files are CONTAINERS, and those do belong to a Project.
-- Nullable: most conversations are in no Project, and deleting a Project
-- sets these back to null rather than deleting the conversation.
alter table conversations
  add column if not exists project_id text;
-- Incognito: a conversation the person asked to keep out of everything —
-- never shared, never remembered (lib/share/server.ts refuses to share it).
alter table conversations
  add column if not exists incognito boolean not null default false;
create index if not exists conversations_user_project_idx on conversations (user_id, project_id);

alter table mind_sources
  add column if not exists project_id text;
create index if not exists mind_sources_user_project_idx on mind_sources (user_id, project_id);

-- ── Sharing: people, links, codes, comments, history ─────────────────
--
-- One share per resource (a Project or a conversation), owned by the person
-- whose rows it opens. The resource itself never changes owner: every read a
-- collaborator makes is the owner's row, reached through lib/share/server.ts,
-- which checks the role first. No token is stored: a link token is an HMAC of
-- the share and a random nonce under a server secret (so the owner can copy
-- it again, and rotating the nonce revokes it), and only its hash is kept for
-- lookup. An emailed invite's token is stored hashed and nothing else.
-- See lib/share/roles.ts for what each role may do.
create table if not exists shares (
  id text primary key,
  resource_type text not null,
  resource_id text not null,
  owner_id text not null,
  link_role text,
  link_nonce text,
  link_hash text,
  code text,
  code_role text,
  created_at bigint not null,
  updated_at bigint not null
);
create unique index if not exists shares_resource_idx on shares (owner_id, resource_type, resource_id);
create index if not exists shares_lookup_idx on shares (resource_type, resource_id);
create unique index if not exists shares_link_idx on shares (link_hash) where link_hash is not null;
create unique index if not exists shares_code_idx on shares (code) where code is not null;

create table if not exists share_members (
  id text primary key,
  share_id text not null,
  user_id text,
  email text,
  role text not null,
  via text not null,
  invited_by text not null,
  display_name text,
  invite_hash text,
  created_at bigint not null,
  accepted_at bigint,
  removed_at bigint
);
create index if not exists share_members_share_idx on share_members (share_id);
create index if not exists share_members_user_idx on share_members (user_id);
create unique index if not exists share_members_user_once on share_members (share_id, user_id)
  where user_id is not null and removed_at is null;
create unique index if not exists share_members_email_once on share_members (share_id, email)
  where email is not null and user_id is null and removed_at is null;

create table if not exists share_comments (
  id text primary key,
  share_id text not null,
  resource_type text not null,
  resource_id text not null,
  anchor text not null default '',
  parent_id text,
  user_id text not null,
  display_name text,
  body text not null,
  created_at bigint not null,
  edited_at bigint,
  resolved_at bigint,
  resolved_by text,
  deleted_at bigint
);
create index if not exists share_comments_resource_idx on share_comments (resource_type, resource_id, created_at);

create table if not exists share_activity (
  id text primary key,
  share_id text not null,
  resource_type text not null,
  resource_id text not null,
  user_id text not null,
  display_name text,
  kind text not null,
  summary text not null,
  created_at bigint not null
);
create index if not exists share_activity_resource_idx on share_activity (resource_type, resource_id, created_at desc);

-- Who is looking at a shared thing right now, and where their pointer is —
-- Think Together's presence. One row per person per resource, overwritten on
-- every heartbeat; a row older than half a minute is somebody who has gone.
create table if not exists share_presence (
  resource_type text not null,
  resource_id text not null,
  user_id text not null,
  display_name text,
  cursor jsonb,
  seen_at bigint not null,
  primary key (resource_type, resource_id, user_id)
);

-- ── Core 4: the per-person reasoning state ───────────────────────────
--
-- Five tables, one responsibility each (lib/core4/store.ts;
-- docs/CORE-4-COGNITIVE-DESIGN.md, D10, D14, D15). All keyed to one person,
-- all deleted with the account, all in the export, all cleared by "forget
-- what Socria worked out" (app/api/account/memory). Timestamps are epoch ms,
-- like the Mind Graph's.

-- The Cognitive State of ONE conversation: what is happening now — the kind
-- of work, what the person has said they want (explicit) and what Socria has
-- inferred (with confidence and evidence, never shown to them as fact), and
-- a short history of the moves made. Small by construction (lib/cognition/
-- state.ts caps every list); replaced whole each turn.
create table if not exists core4_state (
  user_id text not null,
  conversation_id text not null,
  state jsonb not null,
  updated_at bigint not null,
  primary key (user_id, conversation_id)
);

-- The Reasoning Ledger: the claims, objections, alternatives, questions and
-- decisions of the person's THINKING, and what Socria contributed — each
-- attributed. `owner` is 'user' only when `basis` is quoted or paraphrased
-- from their own message (lib/core4/ledger.ts grounding); an idea Socria
-- raised is 'socria' for ever, and adoption is a separate user entry linked
-- derived_from it. `status` 'disputed' is what a correction leaves behind.
create table if not exists reasoning_entries (
  user_id text not null,
  id text not null,
  kind text not null,
  text text not null,
  owner text not null default 'unknown',
  stance text not null default 'entertains',
  basis text not null default 'inferred',
  quote text not null default '',
  reason text not null default '',
  status text not null default 'active',
  confidence real not null default 0.5,
  conversation_id text not null,
  project_id text,
  -- From a sensitive / conversation-only conversation: never used outside it.
  private boolean not null default false,
  turn integer not null default 0,
  revisions jsonb not null default '[]'::jsonb,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

create index if not exists reasoning_entries_user_updated_idx on reasoning_entries (user_id, updated_at desc);
create index if not exists reasoning_entries_user_conv_idx on reasoning_entries (user_id, conversation_id);
create index if not exists reasoning_entries_user_project_idx on reasoning_entries (user_id, project_id);

create table if not exists reasoning_links (
  user_id text not null,
  id text not null,
  from_id text not null,
  to_id text not null,
  rel text not null,
  owner text not null default 'unknown',
  reason text not null default '',
  created_at bigint not null,
  primary key (user_id, id)
);

create index if not exists reasoning_links_from_idx on reasoning_links (user_id, from_id);
create index if not exists reasoning_links_to_idx on reasoning_links (user_id, to_id);

-- Intervention history and outcomes: one row per Core 4 turn. `trace` is
-- CONTENT-FREE — enums, counts and reason codes (lib/core4/trace.ts), never
-- text from the person or from Socria. The outcome columns are written onto
-- a turn's row once the person has replied to it. Kept 180 days, purged at
-- write time (lib/core4/store.ts TRACE_RETENTION_MS).
create table if not exists core4_turns (
  user_id text not null,
  conversation_id text not null,
  turn integer not null,
  created_at bigint not null,
  trace jsonb not null,
  outcome_label text,
  outcome_confidence real,
  outcome_source text,
  primary key (user_id, conversation_id, turn)
);

create index if not exists core4_turns_user_created_idx on core4_turns (user_id, created_at);

-- Capability EVIDENCE, not a capability score: observable events ("right,
-- unassisted", "needed the answer given", "caught their own error"), each
-- tied to a concept and a turn, each deletable. Conclusions are drawn only
-- by counting them (lib/core4/capability.ts summarize).
create table if not exists capability_evidence (
  user_id text not null,
  id text not null,
  concept text not null,
  event text not null,
  assistance smallint not null default 0,
  conversation_id text not null,
  turn integer not null default 0,
  confidence real not null default 0.5,
  at bigint not null,
  primary key (user_id, id)
);

create index if not exists capability_evidence_user_concept_idx on capability_evidence (user_id, concept);

-- ── Metacognitive Regulation: the intervention ledger ────────────────
--
-- MR (lib/mr; docs/MR.md) regulates how Socria helps — fewer questions, a
-- shorter reply, a worked example — and this is its record of doing so: one
-- row per turn's exposure (the condition it ran under), per decision, per
-- outcome read for an earlier decision, and per integrity finding.
--
-- CONTENT-FREE. `record` holds codes, counts, turn indices and times only —
-- never a word the person or Socria wrote (lib/mr/ledger.ts sanitizeRecord
-- refuses a record with a sentence in it, on write and on read). MR's state
-- is re-derived from the conversation each turn; nothing here is read back
-- into a prompt. Ids are deterministic hashes of (kind, conversation, turn,
-- decision/finding), so a turn written twice is one row. Kept 180 days
-- (lib/mr/store.ts MR_RETENTION_MS): never read past that, purged at write
-- time for the person writing and daily for everybody (purgeExpired, from
-- /api/cron/lifecycle); deleted with the conversation, with "forget what
-- Socria worked out", and with the account; in the export. Timestamps are
-- epoch ms.
create table if not exists mr_ledger (
  user_id text not null,
  id text not null,
  conversation_id text,
  turn integer not null default 0,
  kind text not null,
  policy_version text not null,
  arm text not null,
  record jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  primary key (user_id, id)
);

create index if not exists mr_ledger_user_conv_created_idx on mr_ledger (user_id, conversation_id, created_at desc);
create index if not exists mr_ledger_user_created_idx on mr_ledger (user_id, created_at);
-- the daily purge reads across everybody, oldest first
create index if not exists mr_ledger_created_idx on mr_ledger (created_at);

-- The person's own MR settings (lib/mr/types.ts MRSettings): MR on or off for
-- them, consent to carry a "from now on" across conversations, a study
-- consent written only by that study's consent flow, and the time of their
-- last reset. Choices, not content — plus two content-free markers the
-- server keeps: the "from now on" rules their words took back (rule codes
-- and times) and, for a day, hashes of conversations just deleted. Written
-- only by lib/mr/store.ts writeSettings. Null is the defaults. Safe to re-run.
alter table user_profiles
  add column if not exists mr jsonb;

-- ── Socria Rewards ───────────────────────────────────────────────────
--
--   Create 5 nodes. Get 7 days free.
--   Invite a friend. Give 7 days. Get 7 days.
--
-- Promotional Socria One, granted by the server and never by the browser
-- (lib/rewards/). Four tables, all reached only through the service role:
--
--   promo_ledger    one row per reward, keyed for all time — the key
--                   ('challenge:<user>', 'referral_signup:<user>',
--                   'referral_activation:<referred>') is the primary key, so
--                   a reward can be recorded once and only once. Source,
--                   recipient, award time, what was actually added after the
--                   cap, when the window it joined ends, and its outcome.
--   promo_accounts  one row per person who has ever had a reward: promotional
--                   access runs until promo_until (epoch ms); banked_ms is
--                   time held while they had Socria One some other way. The
--                   keys already applied and the month's referral counter live
--                   on this row, and every write is conditional on `version`,
--                   so checking a limit and spending it are one write.
--   referral_codes  one shareable code per person.
--   referrals       one row per INVITED person (user_id is the primary key:
--                   one referrer per account). referrer_id is nulled when the
--                   referrer deletes their account.
--
-- Paid billing is not here and is never touched: socria_subscriptions and
-- Stripe stay the record of what someone pays for. Promotional access is a
-- layer over it — see lib/rewards/promo-engine.ts for the rules.
--
-- Times are epoch milliseconds (bigint), like the rest of the ledger tables.
-- Safe to re-run.
create table if not exists promo_accounts (
  user_id text primary key,
  version integer not null default 0,
  promo_until bigint,
  banked_ms bigint not null default 0,
  applied jsonb not null default '[]'::jsonb,
  ref_month text,
  ref_count integer not null default 0,
  expired_for bigint,
  converted_at bigint,
  updated_at bigint not null
);

-- The cron's sweep for windows that ended and have not been reported.
create index if not exists promo_accounts_until_idx on promo_accounts (promo_until);

create table if not exists promo_ledger (
  key text primary key,
  user_id text not null,
  source text not null check (source in ('challenge', 'referral_signup', 'referral_activation')),
  days integer not null check (days >= 0),
  status text not null default 'pending',
  applied_ms bigint not null default 0,
  ends_at bigint,
  meta jsonb not null default '{}'::jsonb,
  created_at bigint not null
);

create index if not exists promo_ledger_user_idx on promo_ledger (user_id, created_at desc);
-- Grants that started and did not finish, for the cron to complete.
create index if not exists promo_ledger_pending_idx on promo_ledger (created_at) where status = 'pending';

create table if not exists referral_codes (
  user_id text primary key,
  code text not null unique,
  created_at bigint not null
);

create table if not exists referrals (
  user_id text primary key,
  referrer_id text,
  code text not null,
  via text not null check (via in ('link', 'invite')),
  status text not null default 'signed_up',
  created_at bigint not null,
  activated_at bigint,
  constraint referrals_not_self check (referrer_id is null or referrer_id <> user_id)
);

create index if not exists referrals_referrer_idx on referrals (referrer_id, created_at desc);

-- First-party product counts (lib/product-events.ts): one integer per
-- (environment, UTC day, event, kind) — "who:study", "how:logos-3",
-- "ref:google". Anonymous by construction: no user id, no session, and every
-- kind is a token from a fixed vocabulary (lib/product-event-kinds.ts), so
-- nothing a person wrote can land here.
--
-- NO TIME FINER THAN THE DAY, and deliberately no updated_at: on a quiet day
-- a row's count is 1, and the exact moment of its last increment, set beside
-- the accounts' sign-up times, would say whose answer it was.
--
-- `env` keeps a preview's testers out of production's numbers when the two
-- share a database. The primary key serves the dashboard's read (one env,
-- days from a date). Read by the developer dashboard (app/dev/dashboard).
-- Safe to re-run.
create table if not exists product_events (
  env text not null,
  day text not null,
  event text not null,
  kind text not null default '',
  n integer not null default 0,
  primary key (env, day, event, kind)
);

-- Atomic increment, like bump_logos_usage: two beacons in the same second
-- must not lose a count.
create or replace function bump_product_event(
  p_env text, p_day text, p_event text, p_kind text, p_by integer
) returns integer
language plpgsql
as $$
declare
  out_n integer;
begin
  insert into product_events (env, day, event, kind, n)
  values (p_env, p_day, p_event, p_kind, p_by)
  on conflict (env, day, event, kind)
  do update set n = product_events.n + p_by
  returning n into out_n;
  return out_n;
end;
$$;

-- ── Quick Capture (Logos 4) ────────────────────────────────────────────
--
-- A private inbox: a thought, a note or a photo kept for later, in two taps.
-- Nothing in it becomes a conversation, a card or a task by itself — the
-- person turns a capture into one, or deletes it. `attachment` is the
-- composer's own attachment shape (lib/logos-attachments.ts), cleaned by the
-- same sanitiser and held to the same limits: an image is its reading, a
-- small thumbnail and a preview, never the original file. Deleted with the
-- account and included in its export. Safe to re-run.
create table if not exists captures (
  id text primary key,
  user_id text not null,
  text text not null default '',
  attachment jsonb,
  created_at bigint not null,
  updated_at bigint not null
);

create index if not exists captures_user_idx on captures (user_id, created_at desc);

-- ── SocriaUX (/ux): design projects ───────────────────────────────────
--
-- One row per project: the whole document (artboards, annotations, the
-- reasoning map, research notes, the thread) as jsonb, normalised by
-- lib/ux/model.ts normalizeProject before it is written. The browser keeps
-- its own copy first (lib/ux/storage.ts); this is the copy that follows a
-- signed-in designer between devices. Reached only through /api/ux/projects
-- with the service role, every query filtered by user_id.
create table if not exists ux_projects (
  user_id text not null,
  id text not null,
  name text not null default '',
  doc jsonb not null,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

create index if not exists ux_projects_user_updated_idx on ux_projects (user_id, updated_at desc);

-- ── SocriaUX v0 (/ux-v0): design projects and what they cost ─────────
--
-- ux_v0_projects: one row per project — the whole document (intent,
-- discovery, moodboard references, brief, generated specs, reasoning cards)
-- as jsonb, normalised by lib/ux-v0/types.ts normalizeProject before it is
-- written. The browser keeps the first copy (IndexedDB); this one follows a
-- signed-in designer between devices. Imported originals are not here: they
-- are in the private files bucket (lib/file-originals-store.ts).
create table if not exists ux_v0_projects (
  user_id text not null,
  id text not null,
  name text not null default '',
  doc jsonb not null,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

create index if not exists ux_v0_projects_user_updated_idx on ux_v0_projects (user_id, updated_at desc);

-- ux_v0_systems: one row per registry design system (lib/ux-v0/dsi/registry.ts): its draft, published versions,
-- sources, sync state and audit as jsonb, normalised by normalizeRecord before it is written. The browser keeps the
-- first copy (IndexedDB, socria-ux-v0-systems); this one follows a signed-in designer between devices. One owner per
-- row: every query filters on user_id, so no system is visible across accounts.
create table if not exists ux_v0_systems (
  user_id text not null,
  id text not null,
  name text not null default '',
  doc jsonb not null,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);

create index if not exists ux_v0_systems_user_updated_idx on ux_v0_systems (user_id, updated_at desc);

-- ux_v0_reviews: a SocriaUX design shared for review, one row per round (lib/ux-v0/review-server.ts). Owned by the
-- designer who shared it (user_id). The artboards as they were shared are kept with it (snapshot: pictures included;
-- boards: the same without pictures). Its link is never stored: only the SHA-256 of the derived token (token_hash),
-- for lookup; nonce is what the token is derived from, so the owner can copy it again and replacing it ends the old.
create table if not exists ux_v0_reviews (
  id text primary key,
  user_id text not null,
  project_id text not null,
  name text not null default '',
  round integer not null default 1,
  by_name text,
  message text not null default '',
  snapshot jsonb not null,
  boards jsonb not null,
  nonce text not null,
  token_hash text not null,
  created_at bigint not null,
  closed_at bigint
);
create unique index if not exists ux_v0_reviews_token_idx on ux_v0_reviews (token_hash);
create index if not exists ux_v0_reviews_owner_idx on ux_v0_reviews (user_id, project_id, created_at desc);

-- ux_v0_review_notes: what reviewers leave on a round — a comment, a revision request or an approval, at a point of
-- an artboard (x, y in its pixels) or on it as a whole, about a decision when they say which. Keyed to the round's
-- owner (user_id), so it goes with their account; a signed-in reviewer's account is noted (author_user) so theirs
-- reaches what they wrote too. A reviewer without an account proves a note is theirs with a key whose hash is kept.
create table if not exists ux_v0_review_notes (
  id text primary key,
  user_id text not null,
  review_id text not null,
  artboard text not null,
  x real,
  y real,
  kind text not null,
  decision text,
  body text not null default '',
  author text not null,
  author_user text,
  author_key_hash text,
  created_at bigint not null,
  resolved_at bigint,
  reply text
);
create index if not exists ux_v0_review_notes_review_idx on ux_v0_review_notes (review_id, created_at);
create index if not exists ux_v0_review_notes_owner_idx on ux_v0_review_notes (user_id);
create index if not exists ux_v0_review_notes_author_idx on ux_v0_review_notes (author_user) where author_user is not null;

-- ux_v0_usage: every SocriaUX v0 model call's tokens and price, summed per
-- person, project and UTC day (lib/ux-v0/usage-server.ts). The daily caps
-- read it; bump_ux_v0_usage adds to it in one statement.
create table if not exists ux_v0_usage (
  user_id text not null,
  project_id text not null,
  day text not null,
  calls integer not null default 0,
  generations integer not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(14, 6) not null default 0,
  updated_at bigint not null,
  primary key (user_id, project_id, day)
);

create index if not exists ux_v0_usage_user_day_idx on ux_v0_usage (user_id, day);

create or replace function bump_ux_v0_usage(
  p_user text, p_project text, p_day text, p_calls integer, p_generations integer,
  p_input bigint, p_output bigint, p_cost numeric, p_at bigint
) returns void
language plpgsql
as $$
begin
  insert into ux_v0_usage (user_id, project_id, day, calls, generations, input_tokens, output_tokens, cost_usd, updated_at)
  values (p_user, p_project, p_day, p_calls, p_generations, p_input, p_output, p_cost, p_at)
  on conflict (user_id, project_id, day)
  do update set
    calls = ux_v0_usage.calls + p_calls,
    generations = ux_v0_usage.generations + p_generations,
    input_tokens = ux_v0_usage.input_tokens + p_input,
    output_tokens = ux_v0_usage.output_tokens + p_output,
    cost_usd = ux_v0_usage.cost_usd + p_cost,
    updated_at = p_at;
end;
$$;

-- ux_v0_calls: one row per SocriaUX model call, for cost by stage and by tier.
-- What the provider reported (tokens, priced: measured, never estimated), the
-- stage and tier it was routed to (lib/ux-v0/model.ts routeFor), the model that
-- answered and its effort, and whether the budget moved it to the economy
-- model. No prompt, answer or design is stored here. A deployment without the
-- table still works: the per-day totals above are kept as before.
create table if not exists ux_v0_calls (
  id bigint generated always as identity primary key,
  user_id text not null,
  project_id text not null,
  at bigint not null,
  day text not null,
  stage text not null,
  tier text not null,
  model text not null,
  api text not null default 'chat',
  effort text not null default 'default',
  input_tokens bigint not null default 0,
  cached_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(14, 6),
  downgraded boolean not null default false
);

create index if not exists ux_v0_calls_user_day_idx on ux_v0_calls (user_id, day);
create index if not exists ux_v0_calls_project_idx on ux_v0_calls (user_id, project_id);

-- Each call's operation record (lib/ux-v0/telemetry.ts) and the designer's organisation (a Clerk organisation:
-- a club, a class, a studio), for diagnostics and organisation budgets (SOCRIAUX_ORG_DAILY_USD,
-- SOCRIAUX_ORG_MONTHLY_USD). Added to an existing table in place; the app writes rows without these columns
-- until they exist, and holds no organisation budget until org_id does.
alter table ux_v0_calls add column if not exists org_id text;
alter table ux_v0_calls add column if not exists operation_id text;
alter table ux_v0_calls add column if not exists operation text;
alter table ux_v0_calls add column if not exists outcome text;
alter table ux_v0_calls add column if not exists retries integer not null default 0;
alter table ux_v0_calls add column if not exists reasoning_tokens bigint not null default 0;
alter table ux_v0_calls add column if not exists queued_ms integer;
alter table ux_v0_calls add column if not exists ttft_ms integer;
alter table ux_v0_calls add column if not exists model_ms integer;
alter table ux_v0_calls add column if not exists total_ms integer;
alter table ux_v0_calls add column if not exists cancelled boolean not null default false;
create index if not exists ux_v0_calls_org_day_idx on ux_v0_calls (org_id, day) where org_id is not null;

-- ── Socria events: RSVP and attendance ─────────────────────────────────
--
-- events: one row per event, edited by Socria admins. A date is shown on the
-- public page only when date_confirmed is true and starts_at is set;
-- tentative_note is a planning note for staff and is never rendered publicly.
--
-- event_registrations: one row per person per event. RSVP and attendance are
-- separate: `attendance` is 'registered' until staff confirm the person at the
-- door. token_hash is the SHA-256 of the secret in the attendee's
-- confirmation link and QR code (the secret itself is never stored); `code`
-- is the short code staff can type for someone without a phone. One
-- registration per event and email (walk-ins may come without an email).
-- Attendees have no account here: rows are keyed by email, purged when the
-- attendee cancels, when an admin deletes them, after the retention period,
-- and when a Socria account with that verified email is deleted.
--
-- event_sheet_sync: per event, the Google Sheet mirror's state — a short
-- lease so two syncs never write at once, a dirty flag for changes made while
-- one ran, and the last success and error for the admin page. The database
-- is the source of truth; the sheet is a copy.
--
-- Safe to re-run.
create table if not exists events (
  id text primary key,
  title text not null,
  summary text not null default '',
  description text not null default '',
  location text not null default '',
  starts_at bigint,
  ends_at bigint,
  timezone text not null default 'America/Chicago',
  date_confirmed boolean not null default false,
  tentative_note text,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed', 'cancelled')),
  capacity integer,
  expectations jsonb not null default '[]'::jsonb,
  created_at bigint not null,
  updated_at bigint not null,
  constraint events_confirmed_has_start check (not date_confirmed or starts_at is not null)
);

create table if not exists event_registrations (
  id text primary key,
  event_id text not null references events (id) on delete cascade,
  full_name text not null,
  email text,
  email_norm text,
  interest text check (interest in ('business', 'ai', 'networking', 'learning', 'other')),
  interest_other text,
  source text check (source in ('instagram', 'friend', 'campus', 'student-org', 'other')),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  ref text,
  registered_at bigint not null,
  registered_via text not null default 'web' check (registered_via in ('web', 'walk-in')),
  attendance text not null default 'registered' check (attendance in ('registered', 'attended')),
  checked_in_at bigint,
  checked_in_by text,
  marketing_consent boolean not null default false,
  consent_at bigint,
  token_hash text not null unique,
  code text not null,
  constraint event_registrations_email_unless_walk_in check (registered_via = 'walk-in' or email_norm is not null),
  constraint event_registrations_attended_has_time check (attendance = 'registered' or checked_in_at is not null),
  constraint event_registrations_consent_has_time check (not marketing_consent or consent_at is not null)
);

-- The at-the-door check-in page (/events/<id>/checkin) takes check-ins only
-- while an admin has it switched on. Added after the first release: safe to
-- re-run on a database that already has the events tables.
alter table events add column if not exists self_checkin boolean not null default false;

create unique index if not exists event_registrations_event_email_idx on event_registrations (event_id, email_norm);
create unique index if not exists event_registrations_event_code_idx on event_registrations (event_id, code);
create index if not exists event_registrations_email_idx on event_registrations (email_norm);

create table if not exists event_sheet_sync (
  event_id text primary key references events (id) on delete cascade,
  lease_until bigint not null default 0,
  dirty boolean not null default true,
  last_ok_at bigint,
  last_rows integer,
  last_error text,
  last_error_at bigint
);

-- The first event. Its date is NOT confirmed: the page says the date and time
-- are to be announced until an admin sets and confirms them.
insert into events (id, title, summary, description, location, timezone, date_confirmed, tentative_note, status, expectations, created_at, updated_at)
values (
  'in-public-002',
  'Socria: In Public 002',
  'An interactive event about building Socria in public — entrepreneurship, business, AI, product development and community.',
  'Socria is a Human-First AI company being built in the open at UT Arlington. In Public is where we show the work as it is: what we are building, what is working, what is not, and the decisions behind it.' || chr(10) || chr(10) || 'Come with questions. This is a conversation, not a lecture — about starting something, building a product people use, working with AI without handing it your thinking, and finding the people to do it with.',
  'CETD (Center for Entrepreneurship and Technology Development)',
  'America/Chicago',
  false,
  'Target: Wednesday, November 4, 2026 (tentative). Start time not set.',
  'open',
  '["A candid look at how Socria is being built, decisions and mistakes included", "Open conversation about entrepreneurship, business, AI and product development", "Your questions, answered by the people building it", "Time to meet other students who are building something, or want to"]'::jsonb,
  (extract(epoch from now()) * 1000)::bigint,
  (extract(epoch from now()) * 1000)::bigint
)
on conflict (id) do nothing;

-- ═══════════════════════════════════════════════════════════════════
-- New Logos (route /new-logos; docs/NEW-LOGOS.md): nodes, relations, versions
-- ═══════════════════════════════════════════════════════════════════
--
-- ADDITIVE ONLY. Three new tables; nothing existing is altered. Conversations are NOT copied: a conversation node
-- points at conversations.id, and the conversations table stays the single source of truth that the existing
-- application also reads and writes. Until this block has run, New Logos still lists and continues every
-- conversation; only objectives and the other node types wait for it.
--
-- CONTAINMENT vs RELATIONS. parent_id is the nested matrix (a tree of objectives; the app refuses cycles). Its
-- foreign key refuses to delete a node that still contains others (no recursive deletion, by accident or otherwise);
-- it is checked at the end of each statement, so deleting a whole account's nodes at once still works.
-- nl_relations is the graph: typed edges between any two of a person's nodes.
--
-- A deleted conversation does not leave a dangling pointer: conversation_id is set to null, and the app shows the
-- node as a conversation that no longer exists rather than silently pointing nowhere.
--
-- Times are epoch milliseconds (bigint), like conversations.updated_at. Safe to re-run.
create table if not exists nl_nodes (
  id text primary key,
  user_id text not null,
  type text not null check (type in ('objective', 'conversation', 'question', 'knowledge', 'decision', 'artifact')),
  title text not null default '',
  description text not null default '',
  parent_id text references nl_nodes(id),
  conversation_id text references conversations(id) on delete set null,
  content jsonb not null default '{}'::jsonb,
  state text not null default '',
  provenance jsonb not null default '{}'::jsonb,
  position double precision not null default 0,
  archived_at bigint,
  version integer not null default 1,
  created_at bigint not null,
  updated_at bigint not null,
  check (parent_id is null or parent_id <> id)
);
create index if not exists nl_nodes_user_parent on nl_nodes (user_id, parent_id);
-- one placement per conversation per person
create unique index if not exists nl_nodes_user_conversation on nl_nodes (user_id, conversation_id) where conversation_id is not null;

create table if not exists nl_relations (
  id text primary key,
  user_id text not null,
  from_id text not null references nl_nodes(id) on delete cascade,
  to_id text not null references nl_nodes(id) on delete cascade,
  kind text not null,
  note text not null default '',
  provenance jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  check (from_id <> to_id),
  unique (user_id, from_id, to_id, kind)
);
create index if not exists nl_relations_user on nl_relations (user_id);

create table if not exists nl_node_versions (
  id text primary key,
  node_id text not null references nl_nodes(id) on delete cascade,
  user_id text not null,
  version integer not null,
  snapshot jsonb not null,
  created_at bigint not null,
  unique (node_id, version)
);
create index if not exists nl_node_versions_user_node on nl_node_versions (user_id, node_id);

-- New Logos sources (docs/NEW-LOGOS.md, "Sources"): one canonical record per file a person brought into their
-- workspace — its name, kind, how well it was read, its reading (the structured text the existing reader makes of a
-- file) and the id of its original in the account's existing private file storage (bucket socria-files). Components
-- refer to a source through nl_source_refs; a source placed on a canvas is a layout item, never a copy. Additive; safe
-- to re-run.
create table if not exists nl_sources (
  id text primary key,
  user_id text not null,
  name text not null default '',
  file_name text not null default '',
  mime text not null default '',
  size bigint not null default 0,
  kind text not null default 'document',
  file_id text,
  doc_id text,
  status text not null default 'ready',
  pages integer not null default 0,
  format text not null default '',
  conversation_ids text[] not null default '{}',
  reading jsonb,
  created_at bigint not null,
  updated_at bigint not null
);
create index if not exists nl_sources_user on nl_sources (user_id, created_at desc);
-- one record per document per person: the same file brought in twice is the same source
create unique index if not exists nl_sources_user_doc on nl_sources (user_id, doc_id) where doc_id is not null;
create index if not exists nl_sources_user_file on nl_sources (user_id, file_id) where file_id is not null;

-- A component's reference to a source, optionally at one passage ("p3.12"), with the words quoted, how the component
-- stands on it (verbatim, derived, interpretation) and who made the tie (human or ai). Removing one never touches the
-- source; a source or a component deleted takes its references with it.
create table if not exists nl_source_refs (
  id text primary key,
  user_id text not null,
  source_id text not null references nl_sources(id) on delete cascade,
  node_id text not null references nl_nodes(id) on delete cascade,
  passage text,
  quote text not null default '',
  note text not null default '',
  ground text,
  origin text not null default 'human',
  created_at bigint not null
);
create index if not exists nl_source_refs_user on nl_source_refs (user_id);
create unique index if not exists nl_source_refs_once on nl_source_refs (node_id, source_id, coalesce(passage, ''));

-- New Logos canvases: where things sit on a workspace's spatial canvas (an objective's, or a conversation's), which
-- are open, what each was asked from, and the camera. Presentation only — never a message, never a node. One row per
-- canvas; `key` is o:<objective node id> or c:<conversation id>. Additive; safe to re-run.
create table if not exists nl_canvases (
  user_id text not null,
  key text not null,
  layout jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_at bigint not null,
  primary key (user_id, key)
);

-- New Logos workspace components: what a workspace holds (a conversation's space, key c:<conversation id>, or an
-- objective's, key o:<objective node id>) as typed components and the relations between them — questions,
-- statements, possibilities, observations, people and things, open questions, caveats, measures, timelines, steps,
-- documents, and interactive models — with the log that can reverse each change. One row per person and workspace;
-- where components sit is the canvas layout (nl_canvases), and a conversation's messages stay in the conversations
-- table, which the other interface reads. Additive; safe to re-run.
create table if not exists nl_representations (
  user_id text not null,
  key text not null,
  body jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_at bigint not null,
  primary key (user_id, key)
);

-- New Logos: a consented study of interface conditions (lib/new-logos/study.ts). Nobody is in it unless they chose to
-- join; a participant row records consent (its version), the assigned condition and when they left; events record
-- what kind of action was taken, when and how long it took — never what anyone wrote or what a workspace holds.
-- Leaving deletes the person's events. Server only (service role), every query scoped to the person. Additive; safe
-- to re-run.
create table if not exists nl_study_participants (
  user_id text not null,
  study text not null,
  condition text not null check (condition in ('conversation', 'static', 'interactive')),
  consent_version integer not null,
  consented_at bigint not null,
  withdrawn_at bigint,
  primary key (user_id, study)
);
create table if not exists nl_study_events (
  id bigserial primary key,
  user_id text not null,
  study text not null,
  condition text not null,
  kind text not null,
  at bigint not null,
  data jsonb not null default '{}'::jsonb
);
create index if not exists nl_study_events_user on nl_study_events (user_id, study, at);

-- ── Socria Memory ───────────────────────────────────────────────────
--
-- One memory across Socria's products (lib/memory, docs/SOCRIA-MEMORY.md). The Mind Graph's mind_nodes rows ARE
-- the memories; this adds what a row needs once more than one product reads it: what it is about (category), where
-- it applies (scope), how strongly it is held (stage), how sensitive it is, which products may use it, where it came
-- from, the evidence behind it, and — for organisations — who contributed it and whether it is approved.
--
-- Idempotent and additive: every statement can run again, nothing is dropped or narrowed, and a row written before
-- this migration keeps meaning exactly what it meant (the backfill below writes the same answers lib/memory/
-- classify.ts metaOf derives for a row without these columns). The same statements are in schema.sql; this file
-- exists so an existing database can take the memory migration on its own.
--
-- Rolling back: the application reads these columns only when present (lib/mind/store.ts falls back to the old
-- column set, and refuses to write a scoped memory it could not store with its scope), so the columns can stay while
-- the code is rolled back. Nothing here needs to be undone for the previous release to run.
--
-- Organisation memory is stored in the same tables with user_id = 'org:<organisation id>' (Clerk user ids never
-- start with 'org:'), so every existing owner filter, export and deletion rule already keeps it apart from people.

alter table mind_nodes add column if not exists category text;
alter table mind_nodes add column if not exists scope text not null default 'personal';
alter table mind_nodes add column if not exists scope_ref text;
alter table mind_nodes add column if not exists stage text;
alter table mind_nodes add column if not exists persistence text;
alter table mind_nodes add column if not exists sensitivity text not null default 'normal';
alter table mind_nodes add column if not exists products text[] not null default '{*}';
alter table mind_nodes add column if not exists source_product text;
alter table mind_nodes add column if not exists source_ref text;
alter table mind_nodes add column if not exists explicitness text;
alter table mind_nodes add column if not exists attributes jsonb not null default '{}'::jsonb;
alter table mind_nodes add column if not exists evidence jsonb not null default '[]'::jsonb;
alter table mind_nodes add column if not exists counter_evidence jsonb not null default '[]'::jsonb;
alter table mind_nodes add column if not exists approval text not null default 'not-required';
alter table mind_nodes add column if not exists expires_at bigint;
alter table mind_nodes add column if not exists version integer not null default 1;
alter table mind_nodes add column if not exists author_id text;
alter table mind_nodes add column if not exists deleted_at bigint;

-- Backfill: the same rules as lib/memory/classify.ts (categoryOfType, stageOfNode, productOfSurface,
-- explicitnessOfNode). Only rows that have not been classified are touched.
update mind_nodes set category = case type
    when 'Person' then 'personal' when 'Place' then 'personal' when 'Event' then 'personal'
    when 'Experience' then 'personal' when 'Goal' then 'personal' when 'Plan' then 'personal'
    when 'Decision' then 'personal' when 'Preference' then 'personal'
    when 'Organization' then 'professional'
    when 'Project' then 'project'
    when 'Belief' then 'cognitive' when 'Assumption' then 'cognitive' when 'Concept' then 'cognitive'
    when 'Question' then 'cognitive' when 'Uncertainty' then 'cognitive' when 'Insight' then 'cognitive'
    when 'Evidence' then 'cognitive' when 'Source' then 'cognitive' when 'Conversation' then 'cognitive'
    else 'personal' end
  where category is null;

update mind_nodes set stage = case
    when provenance @> '[{"surface":"user"}]'::jsonb or provenance @> '[{"review":"confirmed"}]'::jsonb then 'explicit'
    when status = 'uncertain' then 'hypothesis'
    when status in ('tentative', 'contradicted') then 'developing'
    when provenance @> '[{"kind":"stated"}]'::jsonb or provenance @> '[{"kind":"established"}]'::jsonb then 'established'
    else 'developing' end
  where stage is null;

update mind_nodes set persistence = case
    when scope = 'session' then 'temporary'
    when scope in ('project', 'brand') then 'project'
    when scope = 'org' then 'organizational'
    when stage = 'explicit' then 'explicit'
    when stage = 'established' then 'established'
    else 'developing' end
  where persistence is null;

update mind_nodes set source_product = case
    when provenance->0->>'surface' = 'user' then 'account'
    when provenance->0->>'surface' = 'import' then 'import'
    else 'logos' end
  where source_product is null;

update mind_nodes set explicitness = case
    when provenance @> '[{"surface":"user"}]'::jsonb then 'explicit'
    when provenance @> '[{"review":"confirmed"}]'::jsonb then 'confirmed'
    when provenance @> '[{"kind":"stated"}]'::jsonb or provenance @> '[{"kind":"established"}]'::jsonb then 'stated'
    when provenance @> '[{"surface":"file"}]'::jsonb or provenance @> '[{"surface":"import"}]'::jsonb then 'imported'
    when provenance @> '[{"kind":"researched"}]'::jsonb or provenance @> '[{"kind":"calculated"}]'::jsonb
      or provenance @> '[{"surface":"tool"}]'::jsonb then 'observed'
    else 'inferred' end
  where explicitness is null;

-- A private node belongs to the conversation it came from: no product retrieves it through Socria Memory.
update mind_nodes set products = '{}', sensitivity = 'personal'
  where private and (sensitivity = 'normal' or products = '{*}');

create index if not exists mind_nodes_user_category_idx on mind_nodes (user_id, category);
create index if not exists mind_nodes_user_scope_idx on mind_nodes (user_id, scope, scope_ref);
create index if not exists mind_nodes_user_source_idx on mind_nodes (user_id, source_product);
create index if not exists mind_nodes_expiring_idx on mind_nodes (expires_at) where expires_at is not null;
create index if not exists mind_nodes_deleting_idx on mind_nodes (deleted_at) where deleted_at is not null;
-- a deleted account's contributions to organisations' memory (lib/memory/store.ts purgeAuthor)
create index if not exists mind_nodes_author_idx on mind_nodes (author_id) where author_id is not null;

-- What the person decided about their memory: the master switch, the pause, product switches, sharing between
-- products, categories, sensitive memory, per-project modes. One bounded jsonb, read and written through
-- lib/memory/settings.ts cleanSettings with a compare-and-set on updated_at, like user_profiles.mr.
alter table user_profiles add column if not exists memory_settings jsonb;

-- Earlier versions of a memory: written before every change of its words or meaning, so "you used to prefer X" is
-- history the person can see, and a correction can be undone. Deleted with the memory it belongs to.
create table if not exists memory_versions (
  user_id text not null,
  memory_id text not null,
  version integer not null,
  label text not null default '',
  content text not null default '',
  -- the Socria Memory fields as they were (scope, stage, attributes, evidence…)
  meta jsonb not null default '{}'::jsonb,
  -- who changed it: the person, 'socria' for consolidation, an admin's id for organisation memory
  changed_by text,
  -- 'corrected', 'rescoped', 'consolidated', 'superseded', 'approved' — never free text from a request
  reason text not null default '',
  at bigint not null,
  primary key (user_id, memory_id, version)
);

-- What was done to memory, without what the memory said: the action, which memory, which product, when, and for an
-- organisation's memory, who. Content-free on purpose — an audit log of a person's memory must not become a second
-- copy of it.
create table if not exists memory_audit (
  user_id text not null,
  id text not null,
  actor text,
  action text not null,
  memory_id text,
  product text,
  detail jsonb not null default '{}'::jsonb,
  at bigint not null,
  primary key (user_id, id)
);
create index if not exists memory_audit_user_at_idx on memory_audit (user_id, at desc);
-- owners whose products learned something lately, for the background pass (lib/memory/store.ts ownersToTidy)
create index if not exists memory_audit_action_at_idx on memory_audit (action, at desc);

-- Semantic retrieval, when SOCRIA_MEMORY_EMBEDDINGS is on: one vector per memory, keyed by a hash of the words it
-- was made from so a changed memory is re-embedded and an unchanged one is not. Derived: deleted with the memory,
-- cleared with "clear memory", never exported as anything but its metadata.
create table if not exists memory_embeddings (
  user_id text not null,
  memory_id text not null,
  model text not null,
  hash text not null,
  dims integer not null,
  vector real[] not null,
  at bigint not null,
  primary key (user_id, memory_id)
);

-- One piece of work across products: a Logos project, the Palette project designed from it, the Stratus workspace
-- that exports it. Stable ids ('logos:<id>', 'palette:<id>', 'stratus:<id>'), linked by the person. A memory scoped
-- to one of them is available in the others — and only there.
create table if not exists memory_links (
  user_id text not null,
  id text not null,
  label text not null default '',
  refs text[] not null default '{}',
  created_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, id)
);
create index if not exists memory_links_refs_idx on memory_links using gin (refs);
