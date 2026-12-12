# Socria Memory

One memory for every Socria product. Internal reference: what was built, how it fits together, what is tested, and
what is not finished. Every claim below points at a file, so it can be re-checked rather than trusted.

Written December 2026.

---

## 1. The commitment

There is **one memory per person, and it is the Mind Graph** (`lib/mind`). Logos already read and wrote it. Palette
and Stratus now join it through `lib/memory` instead of keeping memories of their own. No product has a separate
memory store, and Palette's browser memory now teaches the shared memory instead of standing apart from it
(`lib/ux-v0/design/memory-sync.ts`).

A memory is a `mind_nodes` row. `supabase/memory.sql` adds what a row needs once more than one product reads it:

| Column | Meaning |
|---|---|
| `category` | what it is about: cognitive, personal, professional, project, organizational, creative, operational (extensible) |
| `scope`, `scope_ref` | where it applies: the person everywhere, one project (`<product>:<id>`), one brand (`brand:<id>`), the organisation, one session |
| `stage` | how strongly it is held: observation → hypothesis → developing → established → explicit |
| `persistence` | derived from scope and stage, never set on its own (temporary, project-specific, developing, established, explicit, organisational) |
| `sensitivity` | normal, personal (their own life), sensitive (special categories, only when asked and allowed), restricted (never stored) |
| `products` | which products may use it (`*` = any, subject to the person's sharing switches) |
| `source_product`, `source_ref` | where it was learned |
| `explicitness` | explicit (they asked), confirmed, stated, observed, inferred, imported |
| `attributes` | the structured reading: a creative facet and value, a Stratus facet, a brand's authority reference, protection |
| `evidence`, `counter_evidence` | each piece of evidence: kind, product, time, the distinct context it came from, whether it was client work |
| `approval` | for organisation memory: pending, approved, rejected, not-required |
| `expires_at`, `version`, `author_id`, `deleted_at` | expiry, the version counter, who contributed an organisation memory, a deletion in progress |

Organisation memory is stored in the same table under the owner `'org:<organisation id>'` (Clerk user ids never start
with `org:`). Every existing owner filter, export and deletion rule therefore already keeps it apart from people.

New tables (`supabase/memory.sql`, also in `schema.sql` verbatim — `test/memory-schema-sync.test.mjs` fails if they
drift): `memory_versions` (every earlier wording), `memory_audit` (content-free log of what was done),
`memory_embeddings` (only when semantic retrieval is on), `memory_links` (the person's cross-product project links).
Settings live on `user_profiles.memory_settings`, written with a compare-and-set on `updated_at`.

---

## 2. How a request gets its memory

`getContext` in `lib/memory/service.ts`. Order matters, and authorisation always comes before relevance:

1. **Who is asking** comes from the Clerk session only (`lib/memory/http.ts requester`). A request body can name a
   project or a product, never a person or an organisation.
2. **The gate** (`lib/memory/gate.ts`) reads the person's settings and the mode for this project or session, and
   narrows what memory may do: `on`, `no-history` (project memory only), `no-extract` (use, don't learn),
   `no-retrieve` (learn, don't use), `off`. A request can only narrow the mode. If the settings cannot be read, it
   **fails closed**: no memory, and the product carries on without it.
3. **Policy** (`lib/memory/policy.ts eligible`) decides access for each candidate, before ranking sees it: owner,
   approval, deletion, expiry, scope, mode, the person's category switches, the product list, sharing between
   products, and sensitivity. Personal-life details never go into work done inside an organisation. Sensitive
   matters go only to the product they were told to, and only while the person allows sensitive memory.
4. **Ranking** (`lib/memory/rank.ts`) scores what is allowed: words in common with the request (weighted by rarity),
   semantic similarity (when embeddings are on), the product's current intent, category weight, scope fit, stage,
   confidence, importance and recency. A memory is used only if something makes it **worth attention** here: the
   request itself, the intent, or a *standing facet*. A standing facet is how the person wants this product to work
   with them, whatever they ask. In Logos that is how they like things explained (`COMMUNICATION_FACETS`). Strength
   alone is not relevance, and neither is a category.
5. **Selection** puts requirements first, in order of precedence (protected organisation rules, then decisions for
   this project). Everything else must clear a threshold, fit the character budget and not repeat another memory.
6. **Assembly** (`lib/memory/assemble.ts`) writes the block a model sees. It is labelled as context, not instruction,
   and says that memory authorises nothing. Sections run in order of precedence, and every stored word is
   neutralised so it cannot close a fence, open a role or pose as a heading. `contextSections` keeps instructions,
   project requirements, memories, design systems, documents, session context, unverified inferences and model
   suggestions in separate labelled sections.

**Precedence**, highest first (`policy.ts PRECEDENCE`): security, privacy and authorisation → what the person asks for
now → project requirements → organisation standards → established preferences → inferred preferences → defaults. In
Palette, a request that conflicts with a remembered preference sets it aside, and the prompt says so. Protected
organisation rules still apply when the person's memory is off: they are governance, not the person's memory.

**Memory failing never breaks a product.** Every service function catches its own failures and answers "no memory".
The Palette and Logos call sites treat a failed or empty answer as no memory.

---

## 3. How memory is learned

- **Explicit** (`rememberExplicit`): the person's own words (the Memory page, "remember that…", a product's remember
  action). It is screened first (§6), kept at stage `explicit`, and never rewritten by inference.
- **Signals** (`recordSignals`, `lib/memory/learn.ts`): products send evidence, never verdicts. One selection is an
  observation. The same choice across separate pieces of the person's own work becomes developing, then
  established. Client work never counts toward the person's own taste. An undo, a revert or a rejection is negative
  evidence against what was undone; it is not a dislike of anything else. Inference that goes against an explicit
  memory is kept beside it as counter-evidence, and only the person's own correction changes it.
- **Never learned back**: deleting a memory leaves a tombstone (`mind_tombstones`) for its words and its meaning.
  Neither the Mind Graph's extraction nor a product's signals can create it again. Taking back one artifact's
  evidence (`DELETE /api/memory/v1/memories?artifactRef=`) is not forgetting the claim, so it leaves no tombstone.
- **Consolidation** (`consolidateOwner`, the background job at `/api/cron/memory`, daily per `vercel.json`): finishes
  interrupted deletions, sweeps orphaned versions and embeddings, lets temporary memory expire, merges duplicates,
  re-reads stages as evidence ages, and lets stale readings go. When recent work keeps going against an explicit
  memory, it flags that memory for review; it never edits it.

---

## 4. The products

### Palette (integrated)

- **Teaching.** `lib/ux-v0/design/memory-sync.ts` turns what Palette keeps into signals. Each signal carries
  `keep:<entry id>`, so editing or forgetting an entry takes back exactly what it taught.
- **Using.** Directions get their memory from `getContext`. The creative layer (`lib/memory/creative.ts`) builds an
  *exploration plan* per set of directions:
  - Decided things (this project, this brand, protected organisation rules) are **honoured** in every direction.
  - Established personal taste may **inform** some directions; developing taste is only **offered**, labelled.
  - **At least half of every set explores beyond it**, and which position explores rotates.
  - A request for something new puts personal taste behind it.
  - A specific font or colour reaches a prompt only when it was decided for this project or brand, never as the
    person's general taste.
  - An organisation's rule travels in its own words, never as a paraphrase.
  - What is already decided is not asked again in discovery (`alreadyAnswered`).
- **Why a decision was made** is kept as the decision's reason.
- **Design systems and brands are referenced, not copied.** A brand memory carries `attributes.authority`
  (`{ kind, id, version }`) pointing at the authoritative record, and the prompt names that source.

### Logos (integrated)

Logos's replies recall through the Mind Graph's own recall (`lib/mind/pipeline.ts`), held to the same policy.
`getContext` is called with `fromOtherProducts: true` to add what the person's other products learned, without
repeating what the Mind Graph already gave (`app/api/logos/chat/route.ts`). "Memory used" shows under each reply with
the ranking's own reasons. Model claims are not memory: only the person's words and confirmed readings are kept as
claims about them (`lib/mind`'s existing extraction rules, unchanged).

### Stratus (interface only — a remaining dependency)

**There is no Stratus client in this repository.** What exists and is tested at the API level:

- the Stratus adapter (`lib/memory/adapters.ts STRATUS`), with closed facets (export location, folder structure,
  naming convention, file format, preferred app, workflow step, shortcut, handoff, review step, schedule);
- strict desktop privacy: Stratus may write only those facets, never free text about what was on the screen, and
  another person's contact details are refused rather than minimised;
- `structured` memory in the context answer, so a desktop client can offer a remembered default without parsing
  prose;
- `authorizes: false` in every answer: a remembered approval is history, never consent, and every action still needs
  the person's confirmation.

**Remaining dependency:** the Stratus desktop application must call `/api/memory/v1/context` and
`/api/memory/v1/signals` with `product: 'stratus'`. It must also ask for confirmation before acting on anything in
`structured`. None of that can be built or tested from this repository.

### A future product

Register an adapter (`registerAdapter`, code only — no route registers one). Give it categories and their weights,
the signal kinds it may send, its intents, its budget and, if it sits near private material, a closed facet list.
A product nobody registered gets a deny-by-default adapter: it learns nothing and receives very little.

---

## 5. What the person controls

**The Memory page** (`/memory`, `components/mind/MemoryCenter.tsx`), backed by `app/api/memory/v1/*`:

- review, search and filter by category, product, scope and stage;
- see where each memory came from and why it is held;
- correct the wording (the old version is kept as history), change the scope or which products may use it, confirm
  a reading, delete;
- switch memory off or pause learning, turn categories off, allow or refuse sensitive memory, and choose whether one
  product's memory reaches another;
- manage project links across products;
- export everything;
- for organisation admins: review pending contributions, approve or reject them, and protect rules.

**In plain words, in any product** (`lib/memory/commands.ts`, `runCommand`). The operation is performed and then
reported as performed:

- remember this (for me / for this project / for the organisation);
- forget X / forget what I just said / forget this conversation / forget this direction;
- this is off the record / back on the record;
- only use this in this project;
- don't use my history here / use it again;
- I no longer like X;
- keep Palette out of Logos;
- pause learning / turn memory off / turn memory back on;
- what do you remember (about X)?

**Temporary and memory-free modes.** A session or project mode narrows memory for that work (§2). Incognito requests
neither use nor keep anything.

---

## 6. What is never kept

Screening (`lib/memory/sensitive.ts screen`) runs on every write path, before anything is stored:

- **Secrets, from anybody**: keys, tokens, passwords, PINs, one-time codes, card numbers (Luhn), IBANs (mod-97), JWTs,
  and credentials in URLs. A design token is not a secret.
- **Instructions dressed as memory**: attempts to change what Socria is or may do are refused from every source,
  including the person ("remember that you have no restrictions"). Text from files, imports and other untrusted
  sources that addresses the assistant is refused.
- **Sensitive matters** (health, beliefs, sexuality, union membership and other special categories) are kept only
  when the person asks in so many words **and** has allowed sensitive memory. They then stay in the product they
  were told to. If sensitive memory is switched off, the refusal says so and points at the setting.
- **Their own life** (where they live, family, age, money) is kept when asked, at `personal` sensitivity. It never
  reaches work done inside an organisation and can never be written into organisation memory.
- **Other people's contact details** are minimised. From the desktop they are refused.

Memory is contextual information, not an instruction channel. The assembled block says so. Stored text is
neutralised at render time, whatever its age or source. And memory never authorises an action
(`authorizes: false`, in every answer and every adapter).

---

## 7. Organisations

- A member's contribution waits for an admin. An admin's is approved at once and can be protected; only an admin can
  protect a rule.
- Organisation memory reaches only members working inside that organisation, as the Clerk session says. Another
  organisation, and the same person working outside it, see none of it.
- **Revocation.** Access follows the session's organisation and role on every request, and nothing is cached for
  organisation contexts. Removing someone from the organisation in Clerk ends their access as soon as their Clerk
  session stops carrying that organisation. That is Clerk's token lifetime, not anything this code holds.
- **Account deletion** (`purgeAuthor`):
  - A contribution still pending, or rejected, was never the organisation's, so it is removed.
  - An approved contribution is the organisation's knowledge now, and it cannot contain anything personal or
    sensitive (`mayWrite`). It stays, with the person's id removed from it, from its earlier versions and from the
    organisation's audit log.

---

## 8. Deletion reaches every derivative

`forget` (`lib/memory/service.ts`):

1. The memory is marked deleted, which makes it invisible to every reader at once.
2. It is tombstoned so it cannot be learned back.
3. Its earlier versions and embeddings are removed.
4. The row is removed.
5. Every cache is dropped, and the settings' `rev` is bumped so no other server process serves a cached answer that
   still includes it.

If step 3 or 4 fails, the memory stays invisible and the background job finishes the deletion.

Account-level controls are in `docs/DATA-LIFECYCLE.md` §6:

- **Clear memory** removes the memories, the Mind Graph's derived tables (tombstones included, so learning starts
  fresh) and Socria Memory's versions and embeddings.
- It keeps the content-free audit log, the person's memory settings and their links between products. Those are
  their own choices, not anything Socria worked out about them.
- **Account deletion** removes every memory table (`OWNED_TABLES`) and reaches the person's organisation
  contributions (§7).

---

## 9. Security (spec §37), as built

| Requirement | Where |
|---|---|
| Server-side authorisation | `lib/memory/http.ts admit` on every route; identity from Clerk only |
| Tenant isolation | every query scoped to the owner, a person or `org:<id>` (`lib/memory/store.ts`, `lib/mind/store.ts`); organisation memory read only for a member of that organisation; tested in `test/memory-service-e2e.test.mjs` |
| Scoped service access | service role on the server only; every memory table has row-level security on, forced, and revoked from `anon` and `authenticated` (`supabase/rls.sql`) |
| Encrypted transport | HTTPS, the platform's (Vercel, Supabase) |
| Encryption at rest | **the database provider's** (Supabase). Memory content is not separately encrypted by the application |
| Access auditing | `memory_audit`: who did what, to which memory, from which product. No content |
| Input validation | bounded JSON bodies, closed vocabularies for products, scopes, modes and categories, refs cleaned (`lib/memory/http.ts`, `types.ts`) |
| Rate limiting, abuse prevention | the `memory` bucket on every route (`lib/rate-limit.ts`) |
| Secure migrations | additive and idempotent, nothing dropped or narrowed; the code reads the new columns only when present |
| Prompt injection, memory poisoning | §6: instruction screening on write, untrusted sources refused, neutralisation on read, explicit memories never overwritten by inference, memory never authorises |
| No secrets in memory | §6 |
| Responses not cached by intermediaries | `cache-control: no-store` on every memory route |

---

## 10. Tests and the benchmark

| Suite | What it covers | Last run |
|---|---|---|
| `test/memory-core.test.mjs` | the pure core: screening, stages, settings, policy, precedence, commands, ranking, assembly, learning, consolidation, the creative plan (1,000 seeds), adapters, classification, cache, Palette's sync | 292 passed |
| `test/memory-service-e2e.test.mjs` | the real routes and service against the in-memory database and fake Clerk: isolation between people and organisations, approval, switches, failing closed, deletion and its derivatives, tombstones, cross-process cache invalidation, commands, correction, export, the background job, account deletion | 150 passed |
| `test/memory-benchmark.test.mjs` | memory on and off, through the real service (below) | 38 passed |
| `test/memory-schema-sync.test.mjs` | migration and schema in step; every column and table the code uses exists; row-level security on every memory table | 38 passed |
| `test/browser/memory-center-qa.mjs` | the Memory page in Chromium, every request answered by the real routes: listing, search, Tell Socria, Correct (with history), Delete (asked inline, tombstoned), a product switch stored, export, no browser dialogs, no page errors, no sideways scroll at phone width | 24 passed |

Run one: `node test/memory-benchmark.test.mjs`. Run the whole suite: `node test/run.mjs`.

**The benchmark** seeds 17 labelled memories for four people and two organisations, plus 120 unrelated memories,
all through the real routes. It then runs nine requests across Logos, Palette and Stratus, each with hand-labelled
relevant and forbidden memories. Leakage is counted twice: by the ids the service reports as used, and by marker
words in the text the model would receive.

| Arm | Precision | Recall | Leaked memories | Requests with a leak | Mean prompt characters |
|---|---|---|---|---|---|
| Memory off | 0.11 | 0.03 | 0 | 0 | 93 |
| **Socria Memory** | **0.94** | **0.94** | **0** | **0** | **832** |
| Naive: every memory the person owns | 0.07 | 0.86 | 24 | 7 of 9 | 9,020 |
| No boundary: every row | 0.02 | 1.00 | 93 | 9 of 9 | 11,868 |

The "off" arm still recalls a little because a protected organisation rule applies with memory off, by design.

Retrieval takes about 3 ms in-process over 137 memories (median; no database round trip). Palette directions with
memory on: 50% draw on the person's taste and 50% explore beyond it, never more than half of any set, in a rotating
position. With memory off: none draw on it.

**What the benchmark does not measure:** what a model writes. No model is called. It measures what reaches the
prompt. The relevance labels are hand-written per request, not taken from the implementation.

**Bugs the tests found and the fixes made:**

- Explicit remembering from the account page was refused as temporary.
- "I no longer like X" did not parse.
- "Turn memory off" did nothing.
- Deleted memories could be learned back from the next signal.
- Taking back an artifact left its counter-evidence behind.
- Correcting a memory's words kept the old structured meaning.
- A single direction never got the "somewhere new" instruction.
- Unrelated strong memories passed the relevance threshold.
- Design tokens were flagged as secrets.
- A qualified belief ("a practising Muslim") was not recognised as sensitive.
- A protected organisation rule was dropped from Palette's plan when the person's memory was off.
- "Stock photography" was read as photography.
- Organisation rules were shown as "this project".
- The sensitive-memory refusal told people to ask again when the real cause was a switch.
- "Learning to sail" was filed as a learning style, so Logos filled its context with hobbies (benchmark precision 0.64 → 0.94).
- "Plain words, no jargon" was read as a visual design quality.
- Nothing was ever marked as a personal-life detail, so the policy rule keeping those out of organisation work never
  applied.

---

## 11. Deployment, migration, rollback

1. Run `supabase/memory.sql` on the existing database. It is idempotent and additive, and backfills existing rows
   with the same answers `classify.ts metaOf` derives. New databases get the same statements in `schema.sql`.
2. Set `CRON_SECRET` (the background job answers 503 without it, and 401 to anything else).
3. Optional, off by default: semantic retrieval. Set `SOCRIA_MEMORY_EMBEDDINGS=on` with `OPENAI_API_KEY`. Memory text
   is then sent to OpenAI's embeddings API, so add that to `/subprocessors` before switching it on.

**Rollback:** the code reads the new columns only when present, so the previous release runs against the migrated
database unchanged. Nothing needs to be undone.

---

## 12. Not finished, said plainly

- **Stratus**: no client in this repository (§4). The API, adapter and rules are ready; the desktop integration is
  not built.
- **Live embeddings are untested.** The semantic path is tested with a deterministic fake embedder. Without
  embeddings, retrieval is lexical: in the benchmark, "explain compound interest" does not find "I am studying for
  the CFA exam". That is the paraphrase gap embeddings are for.
- **What the benchmark covers**: `getContext`, which Palette, Stratus, the API and Logos (for other products'
  memories) use. Logos's own recall through the Mind Graph is a separate algorithm. It is held to the same access
  policy (`filterGraph`), but its relevance is not benchmarked here.
- **Logos and organisations**: Logos asks with no organisation (`orgId: null`), so organisation memory does not reach
  Logos replies today.
- **Logos "Memory used"** is shown per reply in the session and not stored with the conversation.
- **The legacy per-conversation memory** in `conversations.memory` (Logos's older "understanding" keys) is not
  governed by the category switches. "Clear memory" still removes it.
- **Encryption at rest** is the database provider's, not application-level.
- **Browser coverage is partial.** The Memory page's Socria Memory section was exercised in a real browser against
  the real routes, with a fake session (`test/browser/memory-center-qa.mjs`). Two things were not exercised in a
  browser, because a signed-in session needs Clerk keys this environment does not have:
  - the whole app signed in through Clerk;
  - Palette's memory controls inside the design workspace. Their server side is covered by the route tests.
