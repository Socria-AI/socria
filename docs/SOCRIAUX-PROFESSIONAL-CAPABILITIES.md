# SocriaUX — professional creative capabilities, and the two-model architecture

This records twelve professional capabilities added to SocriaUX's design workspace, and the split of model work between
GPT-6 Luna, which asks the questions, and Claude, which designs.

Everything lives in the existing workspace: the conversation, the canvas of HTML artboards, versions, locks and the
look pass. The new tools open one at a time in a drawer beside the canvas (**Tools** in the header) and act on the same
design. Nothing is a separate application. The spatial brief, the way discovery questions people, the designer's
freedom, and its rules against house styles, templates and favoured fonts are unchanged.

**Read this first: how it was tested.**

- **Tools.** Every tool was driven in a real browser (headless Chromium) through the workspace's actual interface:
  `test/browser/ux-v0/tools-qa.mjs`, **72 of 72**. Each result was checked in three places:
  - the design itself, as the browser stores it;
  - the files the tool produced, unpacked and read;
  - the requests sent to the designer.

  In these runs the designer's answers came from a script, so they test what SocriaUX asks for and does, not the
  design quality of the model.
- **Luna (live).** Live calls ran against GPT-6 Luna (`discover-bench.mjs --live`).
- **Claude (scripted only).** Claude was **not** called live: this environment has no `ANTHROPIC_API_KEY`, and a key
  can't be given to this session from here. Everything on the Claude side was checked against a scripted Claude:
  - routing between Sonnet and Opus, effort, availability, fallback and budgets (route tests);
  - the handoff of Luna's brief to Claude.

  Measuring real Claude designs against real Luna briefs is the job of `test/browser/ux-v0/fidelity-bench.mjs`. It is
  written, its plumbing is proved, and it is ready to run in a session with the key. It has not produced a real
  Claude result.

## What exists now

Statuses:

- **Verified**: implemented and checked, with the evidence named.
- **Verified (scripted)**: checked only against a scripted model.
- **Blocked**: stopped by something outside the code.

| Capability | Status | What it is | Evidence |
|---|---|---|---|
| Creative Memory | Verified | Learnt from what the person did, never inferred. Three kinds: what they turned down, what they said about taste (verbatim) and what they approved (with the brief it answered). Shown whole, and each entry can be edited, muted or forgotten. It reaches the designer as tendencies under "this brief comes first", refusals first. Kept across projects | tools-qa (memory, 6 checks); design-tools memory |
| Design Branching | Verified | A branch is a separate artboard beside its original, free to change. Compare them side by side, adopt the branch (the original takes its design and keeps its id, and undo brings the original back) or discard it. An approved or locked original is never overwritten | tools-qa (branching, 5); design-tools branching |
| Visual Remixing | Verified | Pick elements from different artboards. Each is lifted out with the CSS rules that reach it and the variables those rules use. The designer gets them exactly as they are, to compose into a new artboard (routed to Opus). One can also be placed as it is, in a scope of its own | tools-qa (remix, 4); design-tools snippets |
| Reference Intelligence | Verified | Mark a picture as a reference and say what you like in it: nine qualities plus your own words, and what you do *not* want from it. It is measured in code: palette by share, key, contrast, saturation and a structure fingerprint. The designer is told and shown it, under "translate, never copy". A design too close to a reference in structure is caught and offered a rework | tools-qa (references, 5); design-tools references |
| Advanced Vector Editing | Verified | Shapes (28), Bézier node and handle editing in a path editor, join / cut out / intersect / exclude between paths of one drawing (curves come back as curves), growing or shrinking an outline, and masks. All on the artboard's own SVG, each a version | tools-qa (vector, 8); design-vector 72; vector-edge 21 |
| Procedural Graphics | Verified | Patterns, textures (grain, paper, mottle), abstract geometry and parametric artwork from the shared pattern library, in the design's own colours. The recipe is kept on the element so it can be redrawn. Placed behind or in front of the work | tools-qa (procedural, 3); design-tools procedural |
| Mockups | Verified | The artboard drawn on 11 scenes: phone, laptop, tablet, poster on a wall, billboard, hanging sign, box, tote, t-shirt, business cards, can. True perspective, wrapping on the can, folds on cloth. Every picture says it is a drawn mockup. Download one, or all as a ZIP | tools-qa (mockups, 3); mockups-qa 514 |
| Creative Collections | Verified | Keep type treatments (as measured), palettes, elements (with their rules) and whole compositions across projects. Apply them, hand them to the designer exactly as they are, rename or delete them | tools-qa (collections, 11); design-tools collections |
| Batch Creative Production | Verified | One piece in many formats in one coordinated request (routed to Opus at four formats or more). Each result is measured against its source, and one that is only the source scaled — stretched, letterboxed or moved with its type scaled — is named, with a one-click recompose | tools-qa (formats, 3); design-tools batch |
| Design Preflight | Verified | Every artboard measured as drawn: faces that can't be served, words drawn over words, text too small for where it is seen, pictures that didn't load or aren't held here, missing alternative text, heading order on pages, sizes past what an export draws. Sorted by severity, each with its fix | tools-qa (preflight, 2); design-tools preflight |
| Developer Handoff | Verified | One ZIP: tokens as CSS, W3C design tokens and a Tailwind theme; a page and stylesheet per artboard; a spec of every element (words, styles with their tokens, measured box); the parts the design repeats as React/HTML/CSS components; pictures; faces with licences. Components can also be copied one at a time | tools-qa (handoff, 4); design-handoff 135 (142 with the browser pages) |
| Collaborative Review | Verified (needs its tables) | Share chosen artboards as a review round; the link opens it for anyone, no account needed. Reviewers pin comments, revision requests or approvals where they click, and approve or question each decision (idea, composition, type, colour, imagery, words, the whole) on its own. The owner sees the pins on the canvas, gives a revision to the designer on the element pointed at, holds an approval (lock, keep faces or colours, record a decision), resolves with a reply the reviewer reads, closes the round or replaces its link | tools-qa (review, 14); ux-v0-review 55 (routes and rules) |
| Discovery on Luna | Verified (live) | Luna asks the questions, generates the palettes, typefaces and vibes it offers, and judges when enough is understood. The brief keeps the person's words verbatim | discover-bench --live: Luna answered every call; the person's words reached the brief verbatim |
| Execution on Sonnet / Opus | Verified (scripted) | Routing reads the request. Sonnet does everyday work. Opus does identity, experimental work, several directions, remixes, batches of four formats or more, and transformations from a picture. The person can choose Automatic, Sonnet or Opus. Effort is chosen per request. If Opus isn't served, it falls back to Sonnet and says so | ux-v0-route; design routing tests |
| Live Claude fidelity | **Blocked** | No Anthropic key in this environment. The bench is ready | fidelity-bench --fake (plumbing only) |

## The capabilities, one by one

### Creative Memory — `lib/ux-v0/design/memory.ts`, `keep-store.ts`, `components/ux-v0/design/Keep.tsx`

**What is learnt.** Only what the person did:

- the lines of the brief they turned down;
- what they said about taste while working, kept verbatim;
- what they approved, with its faces, colours, idea and the brief it answered.

Instructions about one element ("make the headline smaller") aren't taste and aren't kept.

**How the designer is told.** Memory reaches the designer as a separate section of the prompt: refusals first (the
most repeated first), then their words quoted, then a few approvals as "approved for other work, not a pattern to
repeat". All of it sits under one explicit rule: this brief comes first, never repeat an earlier design, a tendency
is not a rule. This is how memory avoids becoming a house style. It narrows what to avoid far more than it says what
to do.

**Where it is kept.** In this browser (IndexedDB), across every project; a company's entries apply only to that
company's work. The person sees it all in **Creative memory**, with where each entry came from, and can edit, mute or
forget any of it.

### Design Branching — `branches.ts`

A branch is placed clear of other work; the browser check caught it landing on another artboard, and that was fixed.
It starts as an exploration, never approved or locked. "Compare" opens it beside its original. "Adopt" gives the
original the branch's markup and motion while keeping its name, place and id, so comments and links still point at
it; the version before stays in the history.

### Visual Remixing — `snippets.ts`, `Inspire.tsx`

An element is lifted out with exactly the rules that reach it (tested against the element, not guessed from class
names) and the custom properties those rules use, frozen. Placed elsewhere, its rules are prefixed with a scope of its
own and its variables set on it, so nothing on the target changes.

When the designer remixes, the elements travel as **material**: a new, bounded section of the request,
"theirs, exactly as given … never as a template". They are not pasted into the person's words, and the conversation
shows only what was asked.

### Reference Intelligence — `references.ts`

Any project picture, or one uploaded from the panel, can be a reference. Per reference the designer is told:

- the qualities the person picked;
- their words, quoted;
- what they don't want from it;
- what was measured.

It is also shown the picture. Every new or changed artboard is fingerprinted the same way (a 64-bit difference hash).
One within 10 bits of a reference is said to be too close in structure, with **Make it its own**.

### Advanced Vector Editing — `vector.ts` (`lib/ux-v0/graphics` geometry reused), `Vector.tsx`

- **Booleans.** They run through polygon clipping, but every flattened point remembers its source curve, so results
  come back as exact sub-curves. A circle joined to a square is arcs and straight sides, editable like anything drawn
  by hand.
- **Offsets.** Fitted with cubic curves, with sharp corners kept sharp.
- **Path editor.** Draws only what it reads as numbers, never the artboard's markup outside its sandbox. Drag nodes or
  handles (a smooth node keeps its handles in line), double-click to add a node, Delete to remove one, or switch a node
  between smooth and corner.
- **Combining inserted shapes.** "Add it to the selected drawing" puts a new shape into an existing drawing,
  straddling its edge, so join, cut and intersect each make a visible difference. Before this, two inserted shapes
  were separate drawings and could never be combined.
- **Protection.** Edits respect locks and protected elements.

A parser bug found while building this was fixed in the shared engine: path data with exponent numbers (`1e1`) was
rejected (`graphics/vectorops.ts`).

### Procedural Graphics — `procedural.ts`, `Procedural.tsx`

The shared pattern library is drawn as SVG in the design's own colours, with optional textures made by the browser
(no picture is fetched). The recipe is stored on the element (`data-gen`), so it can be redrawn in place.

"Behind the work" puts it first, with a negative z-index, inside the artboard's own stacking context. The browser
check showed it had been placed inside the poster's headline; it now goes where things placed on an artboard belong:
the artboard's top level, or inside the one wrapper that holds the work.

### Mockups — `mockups.ts`, `Mockups.tsx`

Every scene is drawn on a 2D canvas: shapes, gradients, soft shadows and procedural texture. The artboard is mapped
onto each surface by a homography drawn as a grid of triangles, wrapped round a cylinder on the can, and bent with the
cloth.

The browser check computes where the design's corner markers must land, independently, and finds them there in all
11 scenes, for three designs each.

**Limits:**

- one camera per scene;
- a screen shows the top of a tall design;
- a picture from another site can't be read for its ground colour.

### Creative Collections — `collections.ts`, `Keep.tsx`

| Kept item | Use |
|---|---|
| Type treatment (the computed CSS of selected words) | Applied to other words as a hand edit |
| Palette | Joins the shared styles under names of its own, never over a colour already there |
| Element | Placed as it was |
| Composition | Comes back as a new artboard, in the colours and type it was made with |

Any item can be **given to the designer**: it appears as a chip above the composer and travels with the next
request, once.

### Batch Creative Production — `batch.ts`

"Only scaled" is judged by **arrangement**. Each word's box is read as a share of the box holding all the words, in
source and result alike. A stretched copy, a letterboxed one and one moved down a taller page with its type scaled
are all caught. A recomposition is not. Fewer than three shared words are "too few to compare", never passed as
"composed".

The first definition only caught stretched copies. The browser check showed this, and it was replaced, with unit
tests for each case.

### Design Preflight — `preflight.ts`, `Preflight.tsx`

It uses the same measurement the look pass is told (`runtime.ts measureArtboard`), so the person and the designer
read the same facts. Each item says what is wrong and what would fix it, and **Fix** asks the designer to correct only
that.

### Developer Handoff — `handoff.ts`, `Handoff.tsx`

Nothing is invented:

- **Token types** are read from the values.
- **Components** are structures the markup really repeats (the same tag and classes holding the same children, twice
  or more).
- **Specs** carry the CSS as the design writes it, cascaded as a browser would. Boxes are those the canvas measured;
  anything else is "not measured".

The generated React components type-check under `tsc --strict` and, rendered, reproduce the design's markup exactly.

### Collaborative Review — `review.ts`, `review-server.ts`, `app/api/ux-v0/review`, `ReviewRoom.tsx`, `Review.tsx`

**A round.** The artboards are drawn as pictures at the moment of sharing, so a review is of what was shared, not of
whatever the canvas holds later.

**The link.** It is derived (HMAC under the server secret, as for every Socria share) and never stored; only its
SHA-256 is kept. "New link" ends every copy of the old one.

**Reviewers.** No account is needed, only a name. A reviewer can take back only notes their own browser wrote
(proved by a key whose hash is kept), and nobody else ever sees that key. Notes are kept under the round's owner, so
they go with the owner's account deletion and export; a signed-in reviewer's own notes go with theirs.

**What decides.** Every reviewer's latest stance on each decision counts. A request the owner resolves no longer
stands.

**Pins.** The browser check found that the picture box was wider than the design. A click and its pin were measured
against the box, not the design, so a pin could land 145 px from where the reviewer meant. The box now has the
artboard's exact proportions, and the check asserts it.

## The two-model architecture

**Discovery on GPT-6 Luna** (`gpt-6-luna`, Chat Completions).

- **What Luna does:**
  - asks one considered question at a time inside the spatial brief (not a chatbot or a questionnaire);
  - generates the palettes, type pairings and vibes it shows;
  - decides when enough is understood.
- **Structured output.** The brief's JSON schema is enforced with strict structured output, falling back to plain JSON
  when a schema is refused.
- **Bugs found in the live run, now fixed:**
  - Luna's visual aids were dropped, because it wrote "colors" where the normaliser expected "colours" and the chat
    path didn't send the schema.
  - Its reasoning-model parameters needed `tracked()`.
- **The brief.** The brief handed on keeps every word the person gave, verbatim. It is capped at 12,000 characters,
  not 4,000, so a long spatial brief isn't cut before Claude reads it.

**Execution on Claude Sonnet 5.5 and Opus 5.5** (`lib/ux-v0/model.ts`, `design/routing.ts`).

- **Tiers.** Economy, premium (Sonnet) and deep (Opus).
- **Opus.** Taken only for design writing, and only for:
  - brand or identity development;
  - experimental work;
  - several directions;
  - remixes;
  - a batch of four or more formats;
  - a redesign from a picture;
  - transformations.
- **Effort.** Low, medium, high or xhigh, by what is asked.
- **Manual choice.** Automatic / Sonnet / Opus in the composer. A pinned Opus is always deep, and a pinned Sonnet
  never is.
- **Availability.** Read from Anthropic's models endpoint and cached for 10 minutes. An Opus that isn't served falls
  back to Sonnet, and the turn says "Made on Sonnet rather than Opus: …".
- **Cost.** Opus has a per-operation cap of its own ($1 by default, `SOCRIAUX_DEEP_OPERATION_USD`); the $0.40 general
  cap would block it. Budgets step deep down to premium, then premium down to economy.
- **Shown to the person.** Each designer turn shows which model made it, at what effort, and why.

**Fidelity across both** (`test/browser/ux-v0/fidelity-bench.mjs`).

- **What it does.** It takes Luna's live briefs, makes each into the project the workspace opens, and asks its first
  design of the real design route. It then checks the design in code: the words set exactly, the picked colours
  used, the picked faces used, what was turned down kept out, and the kind of work asked for.
- **Scripted run (`--fake`).** Proves the plumbing and the checks: the identity brief routed to Opus and the posters
  to Sonnet, and a design that ignored the picked palette and the second face was flagged as **not faithful**.
- **Live run.** Needs `ANTHROPIC_API_KEY`; without it the bench says Claude is blocked and stops.

## What the browser checks found, and what was fixed

| Found | Fixed |
|---|---|
| A branch placed on top of the next artboard | It steps past anything already beside its original |
| An element placed from a collection or a remix went *inside* the artboard's first heading | Placed at the artboard's top level, or inside the one wrapper that holds the work, with its old offsets cleared |
| The same mistake for patterns placed behind the work | Same rule, and the wrapper made its own stacking context, its position untouched |
| The reference check never saw the artboard just made (it read state React hadn't rendered yet) | It is given the document the request produced; the batch check likewise |
| "Only scaled" missed letterboxed and moved-down copies | Judged by arrangement within the words' own box |
| A format sharing fewer than three words reported as "composed for its own shape" | Said as too few to compare |
| The "shared" message vanished as the rounds reloaded | A reload no longer clears what an action said |
| Review pins measured against a box wider than the picture | The picture box has the artboard's exact proportions |
| Two shapes put on an artboard could never be combined | "Add it to the selected drawing" |
| Path data with exponent numbers rejected by the shared path reader | Fixed in `graphics/vectorops.ts` |

## The whole repository

- **Regression suite.** `node test/run.mjs`: 419 suites. On the first run 418 passed. The one failure was this work's:
  the new availability check created an OpenAI client without the token tracking every client in the app must have.
  It is now tracked, and that suite (19/19) and the route suite (238/238) pass on rerun. The other 417 were not run
  again.
- **Production build.** `next build` compiles, with the new pages and routes in its route list. Its one warning predates
  this work (a PDF library in the chat app).
- **Type check.** `tsc --noEmit` is clean.

## Running the checks

```
node test/run.mjs                                     # the unit and route suites (includes the new ones below)
node test/design-tools.test.mjs                       # branching, preflight, batch, procedural, snippets, collections, memory, references
node test/ux-v0-review.test.mjs                       # review routes against a fake database, and its rules
node test/design-handoff.test.mjs                     # handoff (HANDOFF_BROWSER=1 also opens the pages in Chromium)
node test/design-vector.test.mjs; node test/design-vector-edge.test.mjs
node test/browser/ux-v0/tools-qa.mjs                  # every tool, in a real browser
node test/browser/ux-v0/mockups-qa.mjs                # every mockup scene, mapped and measured
DISCOVER_OUT=/tmp/d node test/browser/ux-v0/discover-bench.mjs --live      # Luna, live (OPENAI_API_KEY)
FIDELITY_BRIEFS=/tmp/d node test/browser/ux-v0/fidelity-bench.mjs         # Claude, live (ANTHROPIC_API_KEY)
```

## Before production

- **Review tables.** Run the new tables in `supabase/schema.sql` (`ux_v0_reviews`, `ux_v0_review_notes`) and their
  row-level security in `rls.sql`. Until then, sharing for review says it isn't set up rather than failing.
  Account deletion and export already include both tables.
- **Review links.** They need the server secret every Socria share uses (`SHARE_SECRET`, else the Clerk secret).
- **The relaunch campaign** (`lib/takeover.ts`). While it runs, `/ux-v0` pages, review links among them, open only
  for visitors who entered the campaign code, like every app page and Socria's own shared `/s` links. The reviewer
  API itself is not gated. If outside reviewers should open links during the campaign, `/ux-v0/review` must be made
  an open path. That is a product decision, left as it is.
- **Claude.** Claude needs `ANTHROPIC_API_KEY` on the deployment. Run the fidelity bench once with it before relying
  on the Opus routing in production.

## Limits that remain

- **Memory and collections** live in the browser that made them. They aren't synced to the account yet.
- **Mockups** have one camera per scene and aren't photographs; they say so.
- **Vector editing** works on `<path>`. Other SVG shapes (`<circle>`, `<rect>`) must be converted by redrawing them as
  a shape first. CSS-only shapes (borders, clip-paths) aren't vector-editable.
- **Review is in rounds**, not a live session. Reviewers see the pictures as shared and can't edit.
- **Handoff components** are found by structure. A modifier class (`card card--wide`) makes a separate component.
- **Live Claude output** has not been measured here; see above.
