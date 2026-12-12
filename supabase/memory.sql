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
