# New Logos — foundational architecture

`/new-logos` is an experimental, objective-driven rebuild, developed on `dev` as the eventual foundation of the next
major version. The address is an internal development identifier. **It is not a product name, and nothing under it is
branded.**

The organising idea: people use an assistant to accomplish an objective, investigate a question or develop an
understanding. Conversation is how they get there, not why they came. So the work is organised as **nodes**:

- Objectives are the organising structure.
- Conversations are the medium.
- Artifacts externalise reasoning.
- Knowledge keeps what was understood.
- Questions drive further inquiry.
- Decisions keep human judgement.

## The presentation rule: completely unbranded

| Area | What it does |
|---|---|
| Page metadata | `app/new-logos/layout.tsx` replaces every branded field the site-wide layout sets: the title ("Workspace"), the application name, the preview cards (no images) and the icons (a neutral grey nine-square mark). It also adds `noindex`. |
| Favicon | The site's root `favicon.ico` is a root-only file convention, and Next.js emits it on every route. Under `/new-logos`, `components/new-logos/NeutralIcon.tsx` repoints every icon link to the neutral mark. It changes an attribute and never removes a node, so the head React manages stays intact. Until scripts run, a browser may briefly see the inherited link. |
| Not found and errors | `app/new-logos/not-found.tsx`, a catch-all `app/new-logos/[...rest]` and `app/new-logos/error.tsx` keep 404s and failures neutral. The error boundary keeps the site's stale-deployment reload (`lib/stale-deploy.ts`). |
| Styling | `app/new-logos/nl.css` defines everything itself: system typefaces, a monochrome palette with a dark variant, thin borders, one spacing scale. It covers the site-wide background and hides the environment badge. No class, token or component from the existing design system is used. |
| Sign-in and sign-up | `app/new-logos/sign-in`, `app/new-logos/sign-up`: the existing account system (Clerk), so the same accounts and sessions, presented neutrally by `components/new-logos/auth-appearance.ts`. The header that would name the application is hidden, no logo is shown, and the copy is just "Sign in" and "Use your existing account." Someone already signed in goes straight in. |
| Words | Workspace, Conversation, Objective, Question, Knowledge, Decision, Artifact, Assistant. Error text from the server is never shown, because it may name things; neutral text is used instead (`failureText`). |
| Tests | `test/new-logos.test.mjs` checks the neutral failure text. A search of `components/new-logos` and `app/new-logos` for brand and model names, outside comments and internal paths, finds none. |

What is not presentation, and is kept as it is: accounts and sessions, the conversations table and its API, the
assistant (`/api/logos/chat`, with its limits and reasoning), and the database. The address `/new-logos` and the
internal paths it calls (such as `/api/logos/chat`) are identifiers, not interface.

**Known limits of the rule.**

- The site-wide layout still wraps this route (it holds the account provider). So its hidden, unrendered pieces still
  travel in the page's data: the root 404 page that Next.js serialises with every page, and the theme script's storage key.
  None of it is shown. Every rendered state under `/new-logos` (pages, sign-in, not found, errors) is neutral.
- The account system's own emails, and the consent screens of social sign-in providers, are configured in their
  dashboards. They may still show the existing application name.
- The assistant's replies come from the existing reasoning, unchanged. A reply could, rarely, refer to itself by a
  name. Changing that means changing the assistant's instructions, which is outside this presentation-only change.

## Nodes: one shape for every type

`lib/new-logos/model.ts` defines six types sharing one row:

- identity, owner, type, title, description;
- **parent** (containment);
- type-specific **content**, a **state**, **provenance**;
- ordering, archive mark, **version**, timestamps.

| Type | Content | States |
|---|---|---|
| Objective | outcome | active, paused, achieved, abandoned |
| Conversation | none: it holds only the canonical `conversation_id` | active |
| Question | resolution | open, exploring, resolved, dropped |
| Knowledge | body, kind (finding, evidence, observation, research, understanding) | current, disputed, superseded |
| Decision | rationale, alternatives, uncertainties | proposed, **accepted**, rejected, superseded |
| Artifact | a composition: primitives and the shared variables they read | draft, ready |

**Provenance** records `origin` as human, AI or external. It can also record the source (label and address), the
conversation and message a node was taken from, and `approvedAt` for decisions.

**Artifacts** are compositions of visual primitives: text, equations, controls, plots, tables, relationship graphs,
diagrams and media, with shared variables connecting them. See [Primitives and artifacts](#primitives-and-artifacts).
An artifact is a node of its own. It exists apart from any conversation and other nodes can reference it.

### Containment and relations are separate

| | Containment | Relations |
|---|---|---|
| Shape | A tree of objectives (`parent_id`) | A graph of typed edges (`nl_relations`) |
| What it is for | The nested matrix | informs, supports, contradicts, answers, investigates, depends on, derived from, references, related to |
| Rules | Only an objective contains. One parent or none. No cycles. Nothing can be placed into an archived objective. No depth limit. | Between any two of a person's own nodes. No duplicates. No self-relations. |

A knowledge node or an artifact can inform several objectives through relations without being copied.

### The rules (`lib/new-logos/ops.ts`)

- **No accidental deletion.** Archiving is how things are taken away, and it can be undone. Deleting is permanent and
  only allowed for a node that is archived and contains nothing. It is never recursive, and the database refuses it
  too (the `parent_id` foreign key). Removing a conversation node is always allowed and never touches the
  conversation; it simply returns to the unplaced list.
- **A decision becomes the person's only when they accept it.** No create or edit can set `accepted`. Only the accept
  action does, and it records when. A decision the assistant proposed is labelled as such, and is listed to the
  assistant as "Undecided" until it is accepted.
- **Versioning.** Each change to a node's words, state or place keeps the previous state; the last 50 versions are
  kept. Any version's words can be brought back. Writes are compare-and-swap on the version, so an edit from a stale
  copy is refused, not applied.
- **Restoring.** A node restored after its container was archived or removed comes back at the top level, never into
  hiding.

## Conversations: one source of truth, both ways

Conversations are **not copied**. There is no second conversation store.

- New Logos reads and writes the existing `conversations` table through the existing `/api/conversations`: GET lists,
  PUT saves with version checks and merging, PATCH renames.
- A conversation node stores only the canonical id.
- Conversations started in New Logos are created in the same table, with the existing id format and
  `kind: 'logos'`. The existing interface lists and opens them like any other.
- Everything said in either interface appears in the other. New Logos re-reads when the tab comes back into view and
  every 25 seconds while it is visible.

**Why the whole row travels.** The existing PUT rewrites every column it is given. A save that left out the map, the
draft or the attached contexts would erase them for the other interface. So every New Logos save is rebuilt from the
freshest canonical row:

1. Re-read the conversation.
2. Put this page's new turns after what is stored.
3. Send the whole row back with the version it was read at. Memory is left out, so the stored memory is kept.

If another write landed in between, the server merges: both interfaces' turns are kept, and the map is kept
(`test/new-logos-e2e.test.mjs` checks this).

The order of a turn:

1. The person's message is saved first.
2. The reply streams.
3. The reply is saved.

A failed reply leaves the message saved and offers **Try again**.

**Placement.**

- A conversation may belong to no objective. Home lists those under "Conversations not in an objective", and
  **Conversations** lists every conversation with where it sits.
- Placing a conversation, moving it, or removing it from an objective changes only the node, never the conversation.
- One conversation has at most one placement: a database unique index enforces it, and placing it again moves the
  existing node.
- If a conversation is deleted in the existing interface, its node's pointer is set to null (no dangling reference).
  The tile then shows "No longer exists".

## Objective-aware reasoning: selective, explicit

`lib/new-logos/context.ts` builds the context for a conversation that sits in an objective, or is related to one.
`/api/new-logos/context` assembles it on the server from the person's own nodes. It includes:

- the objective's title and outcome, its description, and the path of objectives above it;
- what sits directly in the objective's matrix: sub-objectives, open and resolved questions, knowledge (with where it
  came from), accepted decisions (proposed ones as "Undecided"), and artifacts;
- whatever the person has explicitly related to the conversation or the objective (for example "investigates" a
  question).

It never includes other conversations' messages, anything archived, or the deeper tree. Findings from other
conversations reach a conversation only the way the person chose to keep them: as knowledge nodes, with provenance.

The context takes the shape the existing chat endpoint already accepts as `objective`
(`lib/logos6/objective.ts`, `sanitizeObjectiveTurn`). The assistant therefore needed no change, and re-sanitises it
like any other field. Objectives are never created, changed, resolved or accepted by the assistant: people create and
accept them.

## The interface

| Page | What it shows |
|---|---|
| `/new-logos` | Home. The top-level matrix, plus conversations not in an objective. |
| `/new-logos/n/:id` | One node's details. An objective opens as its matrix (how it is broken down), with **Open workspace** leading to its canvas. The other types open in their editors. Beside each: Related, Where it came from, History. |
| `/new-logos/w/:id` | An objective's workspace: its spatial canvas (below). |
| `/new-logos/c/:id`, `/new-logos/c/new` | A conversation's spatial canvas (below). |
| `/new-logos/conversations` | Every conversation, searchable, filterable to unplaced, with place or move actions. |
| `/new-logos/archive` | Archived nodes: restore, or delete for good when empty. |

**The nested matrix** replaces the chronological sidebar.

- An objective's tile is wider than the others and shows its own matrix in miniature, so the breakdown is visible
  before entering. Breadcrumbs lead back up.
- Tiles are told apart by glyph, label and content, not by colour.
- Members are created in place with **New**.
- Nodes move with **Move to…**, or by dragging a tile onto an objective or a breadcrumb. Conversations can be dragged
  from the unplaced list onto an objective.
- Nodes are archived from their menu.

The workspace and the matrix are separate interfaces. There is no persistent sidebar, and no matrix of resizable
panels. Every action is keyboard-reachable through links, buttons and menus; drag and drop is an extra, never the only
way. Layouts collapse to one column on narrow screens.

## The spatial canvas

The nested matrix is how work is **organised and reached**. The canvas is where it is **worked on**. They are two
layers. The canvas is never a grid of panels, and the matrix is never a canvas.

**No chatbot.** There are no stacked bubbles, no chat sidebar, no fixed composer and no feed with a panel beside it.
Talking to the assistant is a capability you use from anywhere on the canvas.

### What the canvas does

`components/new-logos/canvas/Canvas.tsx` is built from scratch. Its interaction principles come from the earlier
spatial canvas; none of its components or styling are reused.

- **Pan and zoom.**
  - Drag the empty plane to pan. The wheel or a two-finger scroll also pans.
  - Ctrl/⌘ and the wheel, or a pinch, zooms at the pointer.
  - Buttons give zoom out, zoom in and fit; the zoom level is shown.
  - Keys: arrows pan, `+` and `−` zoom, `0` fits.
- **Direct manipulation.** An object moves when you drag its top bar. A press that doesn't move is a click, which
  selects. With an object selected, the arrow keys move it.
- **Persistent positions.** Where each object sits, whether it is open, what it was asked from, and the camera are
  saved per workspace.
- **Open and closed.** Closed, an object is a compact summary. Open, it is the thing itself, worked on in place:
  - an exchange's whole reply, rendered;
  - a question's state and resolution;
  - a decision's rationale, with Accept, Reject or Reopen;
  - knowledge you can edit;
  - an artifact, live: its controls move, its tables take typing, its text is written in place;
  - for a conversation on an objective's canvas, its latest exchanges and a box to continue it.
- **Relationships.**
  - Drag an object's handle onto another object, then choose what the connection means.
  - It is saved as a relation, the same graph the rest of the app uses.
  - Lines are labelled in words and also differ by pattern, not only colour: solid for a relation, dashed for "asked
    about", dotted for "kept as".
- **Making things where you are.** Ask in the **omnibox** at the bottom centre, or double-click the empty plane to ask
  from there. The omnibox's **+**, or the same double-click, places a question, knowledge, a decision, an artifact
  (begun from a primitive or a small model) or, on an objective, a sub-objective.
- **Asking in context.** Any object can be asked about:
  - The question goes to the existing chat endpoint with the object as "this". It uses the existing Point & Ask
    contract: the `focus` brief for the current turn, and `about` kept on the message.
  - The answer appears beside the object, joined by an "asked about" line.

### Data versus presentation

**A conversation stays one ordered list of messages.** It lives in the canonical table, the existing interface still
reads it as a thread, and the assistant always reads it in order.

**On a canvas, the same messages are exchanges.** An exchange is a person's turn plus the replies to it
(`exchangesOf`, `lib/new-logos/canvas.ts`). Its key is its first message's id, or its position when a message has no
id. Appending a message never changes an earlier exchange's key.

**Where things sit is a layout, kept apart.** That means each object's position, its open state, what it was asked
from, and the camera. It is stored per workspace in `nl_canvases`, with key `o:<objective>` or `c:<conversation>`.
It is never written into a message or a node.

- Saves are compare-and-swap on a version; a save that loses the race merges its own changes into the newer layout.
- Before the migration has run, the layout is kept in the browser, so the canvas works and remembers either way.

**Objects without a saved place get one.** Something kept from an exchange goes beside that exchange; a history opened
for the first time is laid out in reading order. Nothing is placed on top of another object, and nothing already
placed is moved (`placeMissing`).

**The order stays available.** A conversation's **History** opens an index of its exchanges, in order, on request.
Choosing one brings it into view.

### The two workspaces

**A conversation's canvas** (`ConversationCanvas.tsx`).

- Each exchange is an object.
- Asking from an exchange or a node puts the new exchange beside it.
- Asking from the empty plane puts it where you clicked.
- What you keep from an exchange (knowledge, a question, a decision, an artifact) appears beside it, with provenance.
  A reply kept as an artifact becomes a text primitive in a new composition.
- A new conversation opens as an empty canvas, ready to ask.

**An objective's canvas** (`ObjectiveCanvas.tsx`, `/new-logos/w/:id`).

- Everything the objective contains is an object; whatever is related to it from elsewhere appears too, marked as
  linked.
- Asking from the plane starts a conversation there, inside the objective and told about it.
- Asking from an object starts a conversation about that object, beside it.
- A conversation's own card continues that conversation.

## Primitives and artifacts

An artifact is not a document of generated HTML. It is a **composition**: native, structured primitives that a person
works on directly, and the **shared variables** that connect them. In an economic model, for example, the equations,
the plot, the table and the sliders all read the same price and quantity. Moving the price slider updates every one
of them, with no message to the assistant.

### The primitives (`lib/new-logos/primitives.ts`)

| Primitive | What it holds | Worked on in place |
|---|---|---|
| Text | Markdown with maths; plain, note, callout or annotation (an annotation points at another primitive); `{{expression}}` is a live value | double-click or Edit to write |
| Equation | a definition (`revenue = price * quantity`), a function (`f(x) = a x^2 + b`) or a bare expression | click to edit the line; a name nobody defines can be made a variable, with a control, in one step |
| Control | a slider, number field, toggle or choice, bound to a shared variable | move it |
| Plot | x and y ranges (y fitted or fixed), functions of x, data series read from a table, points worked out from the variables | functions and points written in the legend; hover reads every function's value |
| Table | text, number and formula columns; rows | type in cells (Enter moves down); add and remove rows and columns |
| Relationship graph | labelled concepts, and typed relationships that may be directed | double-click to add, drag to move, drag from a concept's circle to connect, label and direct relationships; Arrange lays it out |
| Diagram | boxes, rounded steps, ellipses, decisions and free labels; connectors with arrows and dash patterns | as the graph, plus resizing shapes and changing their kind |
| Media | an uploaded image (kept privately under the account) or one by address, with description, caption and source | choose, drop or paste an image, or give its address |

Every primitive has:

- a **persistent identity**, an id unique in its artifact;
- **structured, serialisable content**: plain JSON, checked by its type's sanitiser (unknown fields dropped, limits
  held, script and data addresses refused);
- a **place and size** on the artifact's plane, and an optional label;
- **references** to other primitives (a plot's table, an annotation's subject), dropped if the target is removed.

The data is never the drawing. Renderers in `components/new-logos/primitives/` draw each primitive from its data, and
the same renderer serves every place it appears. Equations are drawn by KaTeX from LaTeX written from the expression's
parsed structure. No markup is ever stored.

### Shared state and reactivity (`lib/new-logos/expr.ts`, `compose.ts`)

**One small expression language** serves equations, plotted functions, table formulas and live values in text. It
has:

- numbers, names and the operators `+ − × ÷ ^ %`;
- comparisons, where true is 1;
- brackets, and implicit multiplication (`2x`, `3(x+1)`);
- a fixed set of functions, and the constants π, e and τ.

Expressions are **parsed into a tree and evaluated by walking it**. There is no `eval`, no `Function`, and no property
access. Lookup tables have no prototype, and names that JavaScript objects already have (`constructor`, `__proto__`)
cannot be given to anything. A name reaches a number or nothing.

Every evaluation has a step budget, so functions calling functions stop at once with "Too much work to work out"
rather than freezing the page.

Implicit multiplication works at the level of ×. So `2x^2` is 2·x², `x^2y` is x²·y, and `1/2x` is (1/2)·x.

**The scope** is the variables plus every equation's definition, worked out in dependency order. If a definition
depends on itself, uses a name nobody defines, or takes a variable's name, that equation shows the error in words and
everything else still works.

Plots, formulas and live text are evaluated against the scope when drawn. Changing a variable therefore changes
every dependent primitive at once. There are no subscriptions to keep: the dependency is in the data, in the names
each expression reads.

The same reading of names gives the **references between primitives** (`linksOf`):

- a control *moves* what reads its variable;
- an equation *gives* its definition to what uses it;
- a table supplies a plot's data;
- an annotation points at its subject.

### One operation system (`lib/new-logos/artifact-ops.ts`)

Every change to a composition is a batch of operations from one vocabulary:

- for primitives: `add`, `update`, `move`, `resize`, `remove`, `duplicate`, `order`;
- for variables: `var.add`, `var.set`, `var.update`, `var.rename`, `var.remove`.

The same pure `applyOps` runs in two places: in the browser for an immediate result, and on the server
(`POST /api/new-logos/nodes/:id/ops`, `applyArtifactOps`) against the stored composition, which is the truth.

- **Validated.** A malformed batch is refused whole. A batch that would make the artifact too large changes nothing.
  Variable names are checked.
- **Concurrent edits both land.** An operation names what it changes, so a batch is applied to whatever is stored
  when it arrives, and needs no version from the browser. On a lost compare-and-swap it is re-read and re-applied.
- **Safe to retry.** An operation whose target is already gone is skipped and reported. Adding something that already
  exists is skipped, so a batch sent twice changes nothing the second time.
- **Renaming rewrites.** `var.rename` rewrites every use in equations, plots, table formulas, live text and controls.
  It leaves alone a function parameter or table column of the same name, which are different things there.
  A rename is refused if the new name would change what something says: a plot's `x`, a function's parameter, or a
  table column of that name.
- **A value is only a value.** `var.set` changes the value. A range changes only by `var.update`: a number typed past
  the range is sent as one `var.update` that widens it. So coalescing a run of values is exact.
- **Clearing is `null`.** A field is cleared by sending `null`, which survives being sent as JSON; `undefined` would
  be dropped.
- **Undoable.** Every operation has an exact inverse (`inverseBatch`). Undo and redo (⌘/Ctrl+Z) send the inverse as an
  ordinary batch. A held slider or a drag is one step.
- **Few requests.** The browser coalesces rapid changes before sending (`coalesce`). A slider moved through forty
  values is one operation.
- **Optimistic but honest.** Until the server answers, what is shown is the stored composition with the unanswered
  operations on top. A refused operation stops being shown.
  - A background refresh never takes back an edit that is still on its way.
  - An answer older than a version this page has already seen is never shown over a newer one.
- **Reliable delivery.** Batches are split to fit the server's limits, so edits gathered while offline are never
  refused for their number.
  - Only transient failures are retried: no answer, a server error, a write that kept losing a race.
  - On leaving the page, what is waiting is sent at once and also stays waiting, so a page restored from the browser's
    back-forward cache sends it again. Every operation is idempotent, so the second delivery changes nothing.
- **Versioned per burst.** The first operation after a minute of quiet keeps a version (the state before the burst),
  so history holds editing sessions rather than every slider position.

People edit primitives directly, without the assistant. The assistant is meant to use **the same vocabulary**: it
will propose operations, checked the same way. Generating artifacts with the assistant is deliberately not built yet.

### Where an artifact appears

- **Its own canvas** (`ArtifactCanvas.tsx`, `/new-logos/a/:id`). The primitives are objects on the spatial canvas:
  - select by clicking; move by the head; resize by the corner;
  - duplicate with ⌘/Ctrl+D; remove with Delete, with Undo offered;
  - a floating panel holds the selected primitive's properties, and another holds the shared variables;
  - references are drawn as faint lines, named when one end is selected;
  - double-click or **Add** to put a primitive down; drop or paste an image to add media.

  Where primitives sit is part of the artifact. Only the camera is a layout (`a:<id>` in `nl_canvases`).
- **The matrix.** An artifact is an artifact node, described by what it holds. Its tile opens its canvas, and its
  details page shows it live, with relations, provenance and history.
- **Other canvases.** On a conversation's or an objective's canvas, an open artifact card shows the composition live,
  scaled to fit (`Surface.tsx`). Its controls, tables and text work there, through the same operations. Arranging
  is done on its own canvas.
- **Starting points.** An artifact can begin as text, a single primitive, an empty plane, or a small model: two
  sliders, a function, its plot with a moving point, and a note with a live value.

### What the assistant is told

The assistant is told the artifact's structured state, never a screenshot.

- **Asking about an artifact** (Point & Ask) sends its state as the focus brief (`artifactFacts`):
  - what it is made of;
  - the shared variables and their values;
  - each primitive's state in reading order: an equation and its value, a slider and its range, a plot's functions
    and computed points, a table's columns and first rows, a graph's relationships, an image's caption and source.
- **The objective context** lists each artifact in the objective by what it holds and its values now (`artifactLine`).

Both stay inside the existing chat contracts: twelve lines of at most 220 characters for the focus, and ninety
characters per artifact for the objective.

### Storage

**No new tables.** A composition is the artifact node's `content` in `nl_nodes`, versioned like every node.

**Uploaded images** go to the account's existing private picture storage, through neutral routes
(`/api/new-logos/media`). That storage keys each folder by a digest of the account, never its id. It is already
emptied by account deletion and listed by the export. An image is checked from its bytes (PNG, JPEG, GIF or WebP, 4 MB
at most) and served only to its owner.

When an artifact is deleted for good, the pictures only it showed, in its content or its kept versions, are removed.
If any doubt remains, the picture is kept.

Content written before compositions existed (a Markdown document) is read as one text primitive, so nothing is lost
or needs migrating. It keeps up to 100,000 characters, as before, and its `{{…}}` stay as written rather than becoming
live values.

## Sources

The fundamental rule: **sources belong to the workspace, references belong to components, and the canvas belongs to the
person.** There is no Content tab, no content page and no source sidebar. A file stays in the library, out of the way,
until the person places it on a canvas or mentions it in a question.

### The record and its references (`lib/new-logos/sources.ts`, `source-ops.ts`)

A **source** is one canonical record per file a person brought in. It holds the name (renameable), the kind, how well
the file was read, and pointers into storage that already exists:

- **The original.** It is kept privately under the account by its content hash, through the existing file storage
  (`lib/preview/originals.ts` `keepOriginal`, bucket `socria-files`). Account deletion already empties that storage
  and export already lists it.
- **The reading.** This is the structured text the existing reader makes of a file (`lib/docs`: pages; blocks with ids
  like `p3.12`; tables; checks), made by `readFileAsDoc` through `/api/files/read`. It is kept on the record, so it is
  the same on every device. A reading too large to keep is trimmed visibly: the rest is marked unread.

The rules:

- **One record per file.** The same file brought in twice, matched by its reading or its original, is the same
  source. If brought in from a new conversation, it also joins that conversation.
- **References tie components to sources.** A reference connects a question, finding, decision, artifact or
  objective to a source. It can point at one passage, quote its words, and record how the component stands on the
  source: quoted (verbatim), derived, or an interpretation. It also records who made the tie: the person, or the
  assistant citing the source. Many components can reference the same source; nothing is copied, and the same tie
  twice is one reference.
- **Removing a reference** never touches the source.
- **Deleting a source** is its own confirmed act. It removes the record and its references. The original file is
  released only if no conversation still shows it. Deleting a conversation, in turn, no longer releases an original
  the library still holds (`releaseOriginals`).
- **Reading status** comes from what the reader recorded: read, partly read (with the pages not read), scanned pages
  not read yet, nothing could be read, or kept as an image.
- **Existing uploads stay in view.** Documents already attached in conversations appear in the library under "In
  your conversations" and can be added with their conversations kept.

### The library (`components/new-logos/sources/Library.tsx`)

The library is the navigation dock's Sources panel: its icon in the dock, or "show my sources" in the Omnibox, opens
it beside the dock. There is no corner button. Opening it moves nothing: the canvas keeps its size, place and camera.
It takes no part in panning or zooming, and closes on a click elsewhere, on Escape, or on its icon again.

In the library you can:

- upload files, or drop them on it;
- search by name, and filter to all, documents, images, in use or not in use;
- see each file's reading status;
- open a source in **focus**;
- rename a source;
- see what uses it: components, conversations and canvases, each a link;
- drag it onto a canvas, or use **Place on canvas** where dragging is not available;
- delete it, after a dialog that says exactly what is removed and what is kept.

### On a canvas

A source placed on a canvas is a **source reference component**: a layout item `s:<source id>` on that canvas, never
a copy. Uploading never puts anything on a canvas by itself.

- **Closed**, it shows the name, how well it was read and its opening words.
- **Open**, it shows its outline. Each heading opens the source in focus at that heading.
- **Connecting.** Drag its circle onto a component, or drop a source from the library straight onto a component, and
  that component references the source. The line between them says "draws on".
- **Take off this canvas** removes the placement only. The source stays in the library, and so does every reference
  to it.

### Indicators and focus

**The indicator.** A component with sources shows a small page-and-number indicator in its head; one without sources
shows nothing. Pressing it shows, for each reference:

- the source, and the passage in the source's own words, with its page;
- how the component stands on it, and who made the tie;
- **Open at passage**;
- a way to remove the reference, and to add another source ("Add a source…" in the component's menu too).

An exchange shows the documents attached to its question and the passages its replies cite (`[A3.12]`), letter by
letter as the chat endpoint counts them.

**Provenance stays visible.** A finding kept from a reply keeps the passages that reply cited, as references marked
as the assistant's interpretation. Its kicker says so: "AI interpretation of 1 source". That reads differently from
"Quoted from a source", "Backed by a source", or "AI-generated, no source cited".

**Focus** (`Viewer.tsx`) opens one source over everything, in two views:

- **Original:** a PDF's pages through the existing page viewer (`components/preview/PdfView`), with the passage
  marked where the reading boxed it; an image as itself.
- **Reading:** the blocks that were read, with the passage highlighted and brought into view.

The original is fetched from this device or the account's file storage. The existing preview window is not used,
because its words name the product; its page viewer is reused with neutral styles.

### The omnibox (`Omnibox.tsx`, `mentions.ts`, `ask.ts`)

The omnibox floats at the bottom centre of conversation and objective canvases, and replaces the corner Add button.

- **@ mentions.** Typing `@` searches the workspace: sources, artifacts, findings, questions, decisions, objectives
  and conversations. Choosing one attaches it, shown as a removable mark ("@Business Plan ×").
- **A mentioned source** becomes a document attachment on the person's message, exactly as the existing interface
  attaches a document, so the other interface shows it too. For every turn, the passages of the conversation's
  library documents that bear on the question are fetched (`passagesFor`: the outline and the main app's own BM25
  retrieval, within a budget) and sent as the chat endpoint's existing `docs`. The endpoint letters, shows and cites
  them. Whole documents are never injected.
- **A mentioned component** brings a few lines of what it says in the existing focus brief. For an artifact, that is
  its structured state.
- **Files brought in through the omnibox** go to the library and are attached to the question. Nothing is put on the
  canvas.
- **The + button** opens the maker for questions, findings, decisions, artifacts and sub-objectives.

### Storage and permissions

Sources use two additive tables, in `supabase/schema.sql` and walled in `supabase/rls.sql`, both included in account
deletion and export:

- `nl_sources`: one row per file, unique per person by reading;
- `nl_source_refs`: references, cascading from both sources and nodes.

Every query is scoped to the owner. The routes:

- `GET` and `POST /api/new-logos/sources`;
- `GET`, `PATCH` and `DELETE /api/new-logos/sources/:id`;
- `POST /api/new-logos/sources/passages`;
- `POST /api/new-logos/sources/refs` and `DELETE /api/new-logos/sources/refs/:id`.

Before the migration they answer `{ setup: false }`, and the library says sources are not set up yet.

Scanned pages that still need reading are shown as such. Reading them with vision from the library, as the main app
can, is not wired in yet.

## Representations: an answer is not a message

On a conversation's canvas, what a person says is not answered with a message. It changes the conversation's
**representation**: typed components joined by relations, revised turn by turn (`lib/new-logos/representation.ts`).
The form follows the question:

- "Why would she cheat on her boyfriend?" becomes the people involved, what the person said they saw, two to four
  possibilities that would explain it, and the two or three open questions that would tell them apart;
- a pricing question becomes a live model: variables, an equation, a plot and the number asked about;
- "What are the shifters of demand?" becomes a demand curve whose shifters are controls, a dashed reference curve at
  the starting values, a point on the curve at the current price, and one line saying which change moves along the
  curve and which shifts it (see "The canvas is the answer", below);
- a question with a plain answer becomes one statement, and nothing else. The person's own question is never
  repeated back as a component.

### The components

| Kind | What it is |
|---|---|
| question | what is being asked, as the person would say it |
| statement | one concise claim: the answer, a supporting point, or a word of support. Its basis is said: well established, worked out here, from a source, or an interpretation |
| hypothesis | a possibility, never a conclusion: open, more likely, less likely or ruled out, with the reason. No invented percentages |
| observation | what was seen or said: by the person, in a document, or on record |
| entity | a person or thing the problem involves |
| unknown | missing information whose answer would change the picture, phrased as a question and answered in place |
| caveat | a limit or risk that must stay visible (important, or a note) |
| metric | one number that matters: written, or worked out from the model |
| timeline, sequence | events in time (uncertain ones marked); steps in order |
| document | a library source, at a passage |
| equation, variable, plot, matrix, diagram, media | the interactive model: composition primitives (`lib/new-logos/primitives.ts`) sharing one scope of variables |

**What is known stays apart from what is inferred.**

- A relation is **established** (drawn solid) or **unverified** (drawn dashed), and the person can change either.
- A hypothesis has a dashed outline and its standing in words.
- What the person said is an observation of theirs. It is never upgraded to fact or dismissed.

**Who made what is kept.**

- The assistant may weigh the person's hypotheses and connect to them, but may not reword or remove anything the
  person made.
- Words the person rewrites become theirs.

**The components are not identical cards** (`components/new-logos/represent/RepObject.tsx`). Each kind is drawn as
what it is:

- a question is set larger, an answer plainly, a hypothesis dashed with its standing;
- an unknown has a box to answer it;
- a metric is a number, a variable a slider, a plot a graph, a table a table;
- a timeline is drawn in time order, a sequence as numbered steps.

Reasoning (`detail`) appears only when a component is inspected.

**Three levels of detail.**

- **Canvas:** components are compact, relation labels appear only for what is selected, and far zoom shows less.
- **Inspection** (`RepInspector.tsx`), when one component is selected:
  - its standing, to edit or change;
  - its reasoning and connections;
  - where it is used;
  - earlier wordings and what it cites;
  - actions: ask about it, keep it in the workspace, remove it.
- **Focus** (`RepFocus`): one component full size, for a model or a long timeline.

**It evolves, and nothing is lost.**

- A later turn revises what is there (update, status, answer, relate, merge) instead of adding another answer.
- Earlier wordings stay readable (`was`).
- Every change is a batch in the record's log, with the exact before-image of what it touched (`diff`), so any
  change can be inspected and reversed.

### One conversation, both ways

The person's message is saved to the conversation before the representation is asked for. The turn, put into words
from the components it changed (`recordOf`), is saved as the reply. So the existing interface reads the same
conversation as an ordinary thread. There is one conversation, in the existing table; the components are kept beside
it, keyed by the conversation, never as a second copy of its messages.

- Turns made in the existing interface are taken into the representation at the next turn on the canvas. Until then
  they wait in the History drawer, marked, and can be composed onto the canvas from there. They are never drawn as
  exchanges.
- Before the migration (below), the canvas is composed in the same way and kept on the device
  (`lib/new-logos/device-record.ts`). Nothing is answered with an exchange.

## The canvas is the answer: composed, never replied

The canvas does not hold a conversation. It is where the reasoning happens. A question is never answered with a
message, a markdown card, a reply bubble or an exchange. The representation intelligence builds the answer out of
native, editable components:

- variables to move;
- equations, curves and metrics that the engine computes live;
- points, regions and dashed reference curves;
- comparisons, timelines, steps and diagrams;
- possibilities and relations.

Words appear only where no component can carry the meaning.

### The audit: where a conversational reply was the default

| Where | What it did | Now |
| --- | --- | --- |
| `ConversationCanvas.represent()` | Fell back to a streamed chat reply in an Exchange card whenever `nl_representations` was missing (`setup: false`). On a database without that table, every question became an Exchange. | No fallback. Without the table, the turn is composed against the picture the device holds (`local`). |
| `ConversationCanvas` `repMode` / `shownExchanges` | Drew every Exchange before storage existed, and afterwards every message from the other interface not yet taken in. | No Exchange is drawn. Untaken messages wait in the History drawer, with a quiet "N not on the canvas" control. |
| `ExchangeCard`, `NodeCard`, `ConversationCard` (`canvas/Cards.tsx`) | Embedded follow-up boxes ("Ask a follow-up", "Ask about …", "Continue this conversation"), "Exchange · time" headers, transcripts of asks and replies. | `InlineAsk` is removed. "Ask about this" selects the object and focuses the one Omnibox. A conversation card shows its picture, never its transcript or a timestamp. |
| `ObjectiveCanvas` `askNew` / `askIn` | Streamed chat replies into conversation cards, with the same `setup: false` fallback. | Both compose onto the conversation's canvas (`represent/composeInto.ts`). A selected conversation is continued; a selected node starts a conversation beside it. |
| `REPRESENT_SYSTEM` | Asked for "the question, as the person would say it" and defaulted a factual answer to "the question and one statement". Native models were reserved for quantitative questions. | Rewritten to compose first (below). It never asks for the person's question as a component. |
| The pending first turn | Showed the person's question as a large card while waiting. | A quiet "Composing" mark. |
| `RepPreview` | Led with the question. | Shows the components only. |

The one exception is a consented study's conversation-only condition. As the study's control, it still answers in
words. No one outside the study sees it.

### How a turn is composed

1. **What to show.** The model reads what the person needs to see or do (`read.show`). It then builds the components
   that show it, and adds words last.
   - The prompt gives the vocabulary for live components: variables (sliders, dials, switches), equations, and plot
     series of every kind (curves, points, regions, paths and dashed references), metrics, matrices, timelines,
     sequences and diagrams.
   - Its examples cover economics, physics, finance, history, software choices, biology, relationships and distress.
     They show the range; none of them is a template.
2. **Movement along versus shift.** This is a general rule, not an economics template. When a question turns on what
   moves a relationship:
   - each factor is a variable inside the curve's expression;
   - a dashed copy at the starting values shows where the curve was;
   - the variable on the axis gets a point that moves along the live curve.
3. **Checked in code** (`lib/new-logos/composition-check.ts`, whatever the subject):
   - an added question that restates what the person just said is dropped, with its relations;
   - a long line keeps its first sentence, and the rest moves into the component's detail (progressive disclosure);
   - a **gap** is either a question about quantities answered in words alone, or a stack of five or more sentences
     with no structure. A gap is asked for once more, composed (`composeNote`). This retry is ours and uncounted. The
     first answer stands if the second is no better (`better`).
   - Emotional, interpersonal, creative and philosophical turns are never pushed into a model.
4. **It evolves.** A later turn sets variables. It also revises a plot it made (an `update` with `series`) or an
   equation (an `update` with `expr`), rather than adding a second one (`plotRevision`, `represent-model.ts`). It never
   revises the person's own components.
5. **Laid out as one composition** (`rep-layout.ts`, `leadOf`). Each turn's components are arranged around its lead:
   the visual it builds, otherwise its answer, goal or decision. Controls sit to the left of a visual, measures and
   relations to its right, and words below. Long equations get the width they need.

### History, apart from the canvas

The conversation itself is unchanged: one list of messages, saved through the existing API, with each turn's record
as its reply. The History drawer shows three things:

- the log of changes, each with a way back;
- the conversation in words;
- what was said elsewhere and is not on the canvas yet.

None of it is drawn on the canvas.

### Before storage exists: kept on the device

When the database has no `nl_representations` table, the workspace's record (representation and log) is kept in this
browser (`device-record.ts`), as the canvas layout already is (`canvas/useLayout.ts`).

- The page sends the picture it holds with each turn (`local`).
- The route checks the turn against that picture and writes nothing (`persisted: false`). It returns the operations,
  and the page applies them with the same pure functions (`localTurn`, `deviceTurn`).
- Undo, redo and restore work as they do once the record is stored. Scenarios wait for storage.
- The History drawer says the picture is kept on this device. Another device does not see it until the scripts are
  run. There, the conversation's messages wait in History.

## Proportional complexity: the cognitive allocator

Composing the canvas fixed one failure: an answer in a box of prose. It left another. The model was free to put
everything it knew on the canvas, so "Explain supply and demand" could come back as a full tax-and-welfare simulation:
five sliders, nine equations, surpluses and a deadweight loss. The allocator decides, before anything is made, what a
turn is for and how far it goes. It then holds what the model proposes to that decision.

The principle: maximum intelligence, proportional complexity, minimum unnecessary cognitive load.

### What it reuses, and what is new

The earlier allocators (Core 4, the Logos 5 runtime, MR) were audited first.

- **Reused.** The explicit asks about how directly to help are read by the same Human-First reader the chat product
  uses (`lib/core4/signals.ts`, `readSignals`). That covers "just tell me", "don't tell me", "hints only", "let me try
  it first", graded work, "from now on" and the safety gate. A phrasing patched there is patched here.
- **Kept as rules.** The Human-First rules carry over:
  - an inference never withholds anything;
  - work stays with the person only when they have said so, and their words are quoted in the justification;
  - "decide for me" is answered with a view, its reasons and what would change it, and the choice stays theirs;
  - safety overrides everything.
- **Not reused.** `core4/turn.ts`, the runtime's `allocate` and MR's policy are server-only, tied to the chat product,
  or name the product in their rationale strings. New Logos is unbranded.
- **New.** Depth, mathematics, vocabulary, representation, interaction and attention. The chat allocators never
  needed these.

### The parts (`lib/new-logos/allocator/`)

| Module | What it does |
| --- | --- |
| `contract.ts` | The allocation contract. It is versioned (`v: 1`), checked by a hand-written sanitiser and read back by the model as compact lines. It holds the objective, the intent, the responsibility and the scope (essential, supporting, deferred, excluded). It also holds seven ordinal levels with their allowed bounds, the disclosures that must stay visible, the target components, whether to evolve what is there, allocations per component, the justification for each decision, any reallocations, and the rules applied. `LIMITS` turns each level into structural limits. |
| `signals.ts` | What a request and its context say, read without a model. It finds the intent (fact, concept, calculate, practice, explore, decide, diagnose, create, support, clarify, refine). It reads explicit asks (simpler, deeper, technical or plain, the maths, an interactive model, brevity) and what the person said they are. It reads stakes, distress, interpersonal questions, quantities, and what moves a relationship. It also finds the options named, what to leave out, and how the request relates to what is on the canvas. |
| `policies.ts` | The deterministic draft. Each intent has defaults. They are then adjusted, in a fixed order: the person's words this turn, which lock a dimension; the stakes; the workspace's standing instructions; and, last and only tentatively, recent behaviour (one step at most, never past anything said in words). Every decision records the rule that made it and why. It also sets the budget: a small, single pass for a fact, and the deeper model only for a high-stakes question. |
| `state.ts` | The workspace's allocation and the temporary cognitive state. The workspace's allocation (its objective, the standing instructions given in words, deferred concepts) is kept with the representation and changed through the operation engine. The cognitive state (recent signals and instructions this session) is held in the page's `sessionStorage` (`components/new-logos/allocator/session.ts`). Signals decay after 30 minutes and need three agreeing before anything moves. Nothing is a profile, and nothing about ability, expertise or feeling is inferred. |
| `validator.ts` | The proposal measured against the contract. Each finding is either narrowed here or repaired (below). |
| `allocator.ts` | One turn, shared by the route, the browser harness and the evaluation runner: `allocate` (the draft), `refineContract` (the model's allocation merged), and `runTurn` (one call, at most one repair, the narrowed result, metrics). |
| `feedback.ts` | The Omnibox controls and canvas actions. It reads controls, applies them locally where the canvas already holds what they need, and turns canvas actions into tentative signals. |

### A turn

1. **Draft.** Signals, then policies, give a draft contract. This step is deterministic.
2. **One call.** The model composes the answer and returns its own `allocation` in the same JSON. There is no separate
   intent call.
   - The prompt's ALLOCATION section defines the levels, the scope, the seven responsibilities and attention.
   - Each turn's user message carries the contract, with the levels fixed by the person's words marked as fixed.
3. **Refine.** The model may complete the scope and move levels within the bounds. It may move past a bound only by
   asking for a reallocation, with a reason. That is accepted for one step at most, never on a dimension the person
   fixed in words, and never on a safety question. It may add a disclosure, never remove one, and may hold an answer
   back only when the person is working it out.
4. **Validate.** The proposal is checked against the contract (below).
5. **Narrow, or repair once.** Narrowing is the fallback; it never truncates text.
   - Things are folded to their name, folded away, held back, deferred into reach, converted to what they honestly
     are, or, when outside the scope altogether, left out.
   - When something essential is missing, the model is asked once more, told exactly what does not fit. The better of
     the two answers is kept.
6. **Commit.** The result goes through the operation engine like any turn, so it is undoable as one change.
7. **Report.** The route answers with an `allocation` summary: the contract's binding parts, the findings and the
   metrics (latency, calls, repairs, findings repaired and narrowed, what reached the canvas). It logs one
   `new-logos allocation:` line.

### What the validator checks

These are structural checks, plus checks on the concepts the contract names. They never depend on a subject's
content.

- **Scope.**
  - Components about an excluded concept are left out. Deferred concepts are kept within reach.
  - In a foundational explanation or calculation, concepts nobody asked about (and the contract does not name) are
    deferred. A plot keeps the curves in scope and gives up the rest, so "Supply with the tax" and "Deadweight loss"
    leave a supply-and-demand graph.
  - This check does not apply to diagnoses, decisions or explorations, whose observations, possibilities and options
    are new by nature, nor to "what moves it", whose factors are the answer.
- **Load.** Each kind is held to its own dimension:
  - visible controls to the interaction level (0, 0, 2, 7);
  - equations to the mathematics level (0, 0, 3, 10);
  - primary visuals to the visual level (0, 0, 1, 2, 3);
  - everything else to the density (2, 5, 9, 14 shown; 45, 100, 170, 280 words).
  
  What gives way first is supporting material and notes. Disclosures never give way.
- **Redundancy and decoration.** A component restating another is left out. Relations beyond what the components need
  are cut, generic ones first.
- **Responsibility.** For a person working it out, the answer is concealed, not deleted. A conclusion about someone's
  mind ("she is clearly insecure") becomes a possibility. Nothing is decided for the person.
- **Disclosure.** Assumptions, uncertainty (unknowns, possibilities held open, an important caveat) and where to get
  help must be visible when the contract says so. If they are missing, the model is asked again.
- **Sufficiency.** These are also repaired:
  - an answer that adds nothing;
  - one component where an explanation needs more;
  - only questions when coaching;
  - words where the allocation calls for a picture (a decision described in words is asked for as a comparison);
  - a stack of prose.
- **Models built by the engine.** `model-of` commands are held to the contract. A market is built only to the level the
  question reaches. Its parts are added folded to their names where the levels say so, except the parts that carry the
  question.

### On the canvas

- **Attention per component.** An item's `alloc` holds its role (essential or supporting), its attention, and levels
  of its own. Attention is shown (absent), `inspect` (folded to its name), `expandable` (supporting, collapsed) or
  `concealed` (an answer held back until asked for).
  - It is presentation and purpose only. Folding is not a change of substance, so nothing resting on it is marked to
    reconsider.
  - A folded component is a one-line chip with Open, or Show for a held-back answer. Lenses and impact badges still
    reach it.
- **The Details tile.** Three or more model parts folded by one turn sit together in one collapsed layout group,
  Details, beside the visible components. A control that shows them opens the tile.
- **Operations.** `attend` (a component's place in attention) and `allocate` (the workspace's objective, its standing
  instructions, deferred concepts) are ordinary operations. They are logged, carried in the history's before-image
  (`Patch.allocation`), undone like any change, and accepted from the person through the representation's route.
- **Kept for later.** Deferred concepts appear in the Outline under "Kept for later", off the canvas. Choosing one
  explores it as a turn of its own.

### The Omnibox controls

Controls are resolved against the selection, or the whole canvas, by the `allocate` command
(`lib/new-logos/engine/allocate-commands.ts`):

- "Make this simpler"
- "Explain this more technically"
- "Just give me the answer"
- "Show me the maths behind this"
- "Let me play with this" ("Make this interactive" stays the engine's own operation)
- "Remove the unnecessary details"
- "Walk me through it"
- "Let me figure this out myself"
- "Show me the assumptions"
- "Go deeper into …"

Where the canvas already holds what a control needs, it applies at once, with no model call. Examples: folded
equations shown, assumptions unfolded, an answer concealed or revealed, supporting details folded away. The scope
includes the model a selected component computes with.

Otherwise the control becomes a reallocation turn for those components. Its moves lock the dimensions they name, and
the session keeps what was said for those components.

"From now on, …" makes a control the workspace's standing instruction, with no model call. "Fold this away" and
"Open this up" (also in the action bar) place a component by hand.

With nothing on the canvas to refine, a control is read as what it asks for in a new request.

### Progressive complexity: a market as far as the question goes

The market template has levels: `basic`, `shift`, `tax` and `welfare`. Asked again for more, it evolves the market
already on the canvas in place. Its values and the person's changes are kept, its curves and relationships are
revised, new parts go beside their own kind, and folded parts join its Details tile.

1. "supply and demand graph" (or the model's basic market): demand, supply and the equilibrium.
2. "What happens if demand increases?": the shift control, with the old demand curve dashed.
3. "What happens if the government introduces a tax?": what buyers pay and sellers keep, and the revenue.
4. "Calculate the deadweight loss": the surpluses and the deadweight loss, computed by the engine.

All four are deterministic. Never all four at once. "Build an interactive tax incidence and deadweight loss model"
builds the welfare level directly, with every control shown. Asked for a whole market again, a second one is built
beside the first.

### Evaluation

- **Deterministic.**
  - `test/new-logos-allocator.test.mjs`: the contract, signals, policies across the acceptance examples, state,
    operations and undo, market levels and evolution, the controls, the validator across domains, a whole turn with
    its repair, the prompt. It includes regressions for both failures: a simulation for a simple question, and a
    reply in a box.
  - The route test (`test/new-logos-represent-route.test.mjs`): allocation, metrics, the fast path, one repair, a
    control on a selection, the person's own attention operations.
  - The browser harness: the canvas as it appears, the Details tile, the Outline's "Kept for later", the controls, the
    session signals, the progressive market.
- **Live.** `scripts/eval-allocator-live.mjs` runs twelve cross-domain cases through `runTurn` against the real model
  the route would choose:
  - factual, foundational, advanced, mathematics and practice;
  - interpersonal, decision, emotional, creative and ambiguous;
  - a mixed workspace and safety;
  - plus engine-only operations.
  
  It scores what reaches the canvas: objective, exposure, form, uncertainty, responsibility, whether the maths
  computes, and cost. `--offline` checks only the deterministic drafts. It has not yet been run against the real
  model: the development environment has no API key.

### Limits, as they stand

- The scope narrowing relies on the model declaring its scope. When it declares none, only components sharing nothing
  with the request give way, which is a thin scope.
- Signal and intent cues are English and regex-based, like the Human-First reader they extend.
- Only the market model has levels so far. Other templates fold their parts by the levels but are built whole.

## Spatial brainstorming

Exploration is not a mode, a panel or a separate store. It is recognised from what the person says and does,
allocated by the cognitive allocator like any other turn, carried out through the operation engine, and kept in the
workspace's own components, where it can become a concept, an experiment or a plan without leaving the canvas.

The principle: the person explores, and the canvas makes exploring easy. They are the author; nothing picks a winner
for them.

### From a request to an exploration

1. **Signals** (`lib/new-logos/allocator/signals.ts`). Creative cues ("explore", "ideas for", "what could we
   build", "brainstorm", "I don't know what I want to build yet") make the intent `explore`. The same reader notes
   whether the request is open-ended, complex, asks for many or for something unconventional, is practical, is
   judging (converging), or would benefit from research. A move sent by the Omnibox or the action bar arrives as
   `idea: { move, target, assumption?, toward?, field? }`, checked like any other input.
2. **Policies** (`policies.ts`, `explorationFor`). The draft contract gains an `exploration` block:

   | Field | Values | Decided by |
   |---|---|---|
   | `thinking` | diverge, converge, both | the move: start, explore, branch, diverge and discover diverge; combine and connect do both; the rest converge |
   | `breadth` | few (3), several (5), many (8) | how complex and open the request is; a move on one idea is always few |
   | `novelty` | familiar, adjacent, far | unconventional or cross-disciplinary asks go far; practical ones stay familiar |
   | `evaluate` | yes or no | only once the person is judging |
   | `research` | none, workspace, external | external only for market and industry questions, and only where a search provider is configured |
   | `move`, `toward`, `assumption`, `field` | the operation and its details | the request |

   An exploration is never evolved in place. Its responsibility is `collaborate` with the rule `human:creative`.
3. **The contract in words** (`contract.ts`, `explorationLines`). The model is told the move, how many directions may
   be shown, how far from the obvious to go, whether to evaluate, what the ideas may draw on, and, when developing,
   what the developed form is made of (an experiment: a hypothesis, what to measure, how to run it, what result
   would change the plan).
4. **The validator** (`validator.ts`, `ideaRules`) holds the answer to it deterministically:
   - **The original is kept.** An exploratory move adds; it never rewrites, removes or merges what is there.
     Merging is allowed only when removing repetition.
   - **Provenance is real.** An idea "from research" must cite a page it was given. An idea "from your work" must
     point at a component it was given. Otherwise it becomes a suggestion, and the claim is removed.
   - **Directions are distinct.** One that restates an idea already there, or another given with it, is left out.
   - **The breadth holds.** Directions beyond it are folded, within reach.
   - **A combination combines.** It is derived from every idea it combines. If it only joins their descriptions, it
     is sent back once.
   - **What a move must show is checked by structure,** never by words the answer has to echo. A practical judgement
     needs a comparison. An experiment needs a hypothesis and a measure. A business model needs its numbers.
   - **New directions sit with what they came from.** Each is derived from the idea it explores or part of the goal
     it serves. A comparison, a grouping or a connection has no single parent.
   - **Convergent work does not keep diverging.** A fresh direction that appears while ideas are being judged is
     folded.
   - **Lineage is never trimmed as decoration.** Only connections between visible components count towards the
     decoration limit.

### The idea component

`kind: 'idea'` (`lib/new-logos/representation.ts`) is a short phrase. Its `detail` says why it might matter. Its
`basis` is one of:

- `suggested`: the assistant's, never presented as validated;
- `project`: drawn from the person's other work, with `from: { key, id }` naming the component in its workspace (or
  a kept node, `n:`);
- `researched`: from pages it was given, as `links` (https only).

On the canvas a suggestion and the person's own idea carry no visible label; their spoken names say "a suggestion
to explore" and "your idea". An idea drawn from the person's work links to that component ("From your work"), and a
researched one names its sites. Ideas arrive with a short, quiet
fade, and with none when reduced motion is asked for.

### The operations

Every operation can be reached in words, from the action bar, and (for combining) by hand. Each is one undoable
change.

| Operation | In words (examples) | Done by |
|---|---|---|
| Explore | "Explore this idea further", "Explore opportunities involving business decision-making" (the named idea is found on the canvas) | the assistant, with the idea as target; only it grows |
| Branch | "Make a separate branch assuming we target businesses" | the assistant: an alternative derived from the original, under that assumption |
| Different direction | "Give me a completely different direction" | the assistant, far from every direction already there |
| Combine | "Combine these two ideas"; dropping one idea on another offers it | the assistant: one new concept derived from both |
| Challenge | "Challenge this assumption", "What's wrong with this idea?" | the assistant: assumptions, unknowns and other readings beside it |
| Discover | "What industries use something similar?", "Find connections between this and scientific experimentation" | the assistant, from that field, each connection saying why it is useful |
| Connect | "Show me connections I haven't considered" | the assistant: relations between ideas already there |
| Develop | "Turn this into a product concept", "Help me find a way to test this" | the assistant, into a concept, hypothesis, business model, prototype, experiment, plan, decision framework or document |
| Practical | "Develop the most practical ideas" | the assistant: a comparison against visible criteria; nothing decided |
| Organise | "Organise these ideas into themes" | the assistant, through group commands |
| Remove repetition | "Remove the repetitive ideas" | the engine, merging ideas that restate one another into the person's own or the earliest; the assistant only when none are exact |
| Keep | "Keep this idea for later" | the engine: kept in Saved (searchable, referenceable) and linked to the idea, which shows it is kept; no second card on the canvas, no request |
| Collapse or expand a branch | "Collapse this branch" | the engine: everything grown from the idea folded into one tile, no request |
| A workspace of its own | "Turn this idea into a project", "Start a workspace for this idea" | the engine: an objective workspace named for the idea, opened; no request |

The rules live in `lib/new-logos/engine/ideate-commands.ts` (`IDEA_RULES`, `readIdea`, the `ideate` command and the
action-bar commands Explore, Challenge, Develop, Keep, Branch, Across fields and Combine). They are reached through
the intent reader before anything else. Dropping an idea on another idea, possibility or thought shows "Combine these
ideas" beside the target, with "Not now". Nothing is merged until the person chooses.

### Discovery

`lib/new-logos/ideas/discovery.ts` decides what an exploration may draw on beyond the model's own knowledge. The
route fetches; the module shapes what was fetched.

- **The person's other workspaces** (`rankWork`, through `representation-service.ts` `relatedWork`). Their own rows
  only. Components are ranked by the stemmed terms they share with the exploration. A component needs at least one
  shared term, or two when the exploration names more than three. The workspace being explored is left out, and so
  is anything held back.
- **What they kept**: knowledge, questions, decisions and artifacts in Saved, matched by title.
- **Research** (`lib/logos-explore.ts` `runSearch`): real results or none, and only where the allocation asks for
  external research and a provider is configured. When none is available, the model is told so, and every idea not
  drawn from the person's work is a suggestion.

Each item is handed over as data with an identity (a workspace key and id, or a page's address). The validator
checks every claim against exactly what was handed over.

### Composition

- A new direction is placed beside the idea it was derived from, or the goal it is part of
  (`rep-layout.ts`, `anchorFor`). Its preferred sides are right, then below.
- Existing positions are never moved.
- Directions beyond the breadth are folded rather than placed, so the first view stays light: an objective, a
  handful of distinct directions and what is unknown.
- There is no forced radial layout and no map of everything.

### Divergent, then convergent

The same canvas moves between the two as the person does. "Explore new product opportunities" starts divergent:
several directions, no judging, novelty a step sideways. "Develop the most practical ideas" turns convergent: a
comparison, assumptions in view, no new directions. "Give me a completely different direction" turns it back. The
person can redirect at any time, and nothing chooses for them.

### What it reuses

- the allocator's contract, validator and single repair;
- the representation, its operations, history and undo;
- the operation engine and the intent reader;
- the canvas's drop previews and groups;
- Saved, for kept ideas;
- the cross-workspace search's records;
- the web search of `lib/logos-explore.ts`.

There is no new table and no brainstorming store.

### Evaluation

- **Deterministic.**
  - `test/new-logos-ideas.test.mjs`: the idea component and its provenance; exploration recognised across eight
    domains; every phrasing of the operations; what is done locally; whole turns through `runTurn` (breadth,
    distinctness, provenance, explore, combine with its repair, converging, developing into an experiment, connect);
    placement; discovery and retrieval; the divergent-to-convergent turn.
  - The route test: an exploration recognised with nothing switched on; the person's related work shown to the model
    by workspace and id, never another account's; claims checked; a combine move from the client; an unknown move
    ignored.
  - The browser harness: the Socria flow end to end (open exploration, exploring one direction, connections with
    scientific experimentation drawing on the person's own statistics notes, drag-to-combine with "Not now",
    challenge, a branch under its own assumption, developing a test with its measure and steps in view, keeping an
    idea without duplicating it, collapsing a branch and undoing it, reload, reduced motion).
- **Live.** `scripts/eval-allocator-live.mjs` cases 13–25 cover explorations in eight domains (product, business,
  creative design, science, marketing, engineering, personal, academic) and moves on a canvas of ideas. They are
  scored on breadth, distinctness, honest provenance, lineage and ownership. `--offline` checks the drafts. Not yet
  run against the real model: there is no API key here.

### Limits, as they stand

- The phrasing rules and creative cues are English and regex-based.
- External research needs a search provider configured; none is configured in development, so that path is untested
  against real results.
- Organising into themes relies on the model's group commands; there is no deterministic clustering.
- Removing repetition is deterministic only for ideas that restate one another closely.

## Generative exploration

Generation is the third of the canvas's behaviours, beside reasoning (understanding and evaluating) and exploration
(discovering possibilities and relationships). It produces candidates for the person to consider: names, lines,
terms, concepts, narratives and solutions. The person explores those candidates the way they explore ideas. They keep
some, vary others, blend, steer and set aside, and find out what they want by meeting real possibilities. It is not a
mode. Asking for names is enough.

### Recognised and allocated

- **Signals** (`allocator/signals.ts`, `formOf`). The words say a request asks for candidates and of what form:
  "a name for", "what should we call", slogans, headlines, terminology, brand directions, campaign or design
  concepts, narratives, alternative solutions. "Ideas for a campaign" stays a brainstorm.
- **The generation block** (`allocator/contract.ts`, policies `generationFor`). It sets:
  - the move: generate, direction, surprise, vary, blend, steer, refine, compare, exclude, meaning, check;
  - the form;
  - how many directions and how many candidates each, by what the candidates are. Names come four directions of
    four; concepts three of two; "a couple" is fewer and "lots" is more;
  - how far variations reach;
  - what to keep and what to change;
  - the steering, the leanings, how many candidates to keep outside them, and where to draw from.

  A turn is generative or exploratory, never both. The person stays the author (`human:creative`).
- **The contract in words** tells the model the move, what the candidates are and how to give them (never a numbered
  list, reasons only in `detail`), what was said first, what never to propose, and the leaning. It also says whether
  research is available; with none, every candidate is a suggestion and no meaning is checked.

### The candidate

`kind: 'candidate'` (`representation.ts`) is the possibility itself, exactly as it would be used. Its parts:

- `form`: name, phrase, term, concept, narrative or solution;
- `status`: open, shortlisted or set aside. Only the person shortlists or brings back; the assistant sets aside only
  what the person asked to have set aside;
- `traits`: two to four characteristics;
- `meaning`: checked only when it rests on a page given with it;
- the provenance of ideas (`basis`, `from`, `links`);
- `gen`: the generation context it was made under.

Variations, blends, steers and refinements are new candidates derived from what they come from, so identity and
history are kept. A collection is an objective (a goal), creative directions (ideas) and candidates part of them.

On the canvas a candidate is set in type by its form, with no card:

- a name is a large serif word;
- a line is an italic line;
- a term is an italic word;
- a concept is a short title.

Traits and meaning show only when the candidate is selected. A shortlisted candidate is marked; a set-aside one is
faded and struck through, still there because it says something about what is wanted. A direction reads as the
heading of its column.

### Preferences: what was said and what is inferred

The preferences are kept with the workspace (`allocator/state.ts` `creative`, changed by the allocate operation, so
they are undone like anything else). They belong to this exploration only, never to the person:

- the steering poles the model chose for this task, two to four of them ("Playful" to "Sophisticated"). The person's
  own leans are kept when new poles are proposed;
- what was said ("shorter", "less corporate"), newest last. "Less X" replaces "more X";
- what to avoid: characteristics, words, and directions set aside;
- a reset time, and a switch to infer nothing.

What is inferred (`generation/prefs.ts`) is read from the canvas, never stored:

- a leaning towards the traits of what was shortlisted;
- a leaning away from traits set aside at least twice and never shortlisted. One rejection says nothing about every
  trait of what was rejected;
- leanings that conflict with anything said are dropped.

Once a leaning forms, one candidate is kept outside it, so the collection does not close in on itself.

### The operations

| Operation | In words (examples) | Done by |
|---|---|---|
| Generate | "I need a name for…", "Give me names inspired by Latin", "Find historical terminology related to this concept" | the assistant: a collection, or a direction from that source |
| Vary | "More like this one", "Similar to this, but less obvious", "Keep the sound but change the meaning" | the assistant: variations derived from it |
| Blend | "Combine these two", "Combine the sophistication of this name with the simplicity of that one"; dropping one on another offers "Blend these" | the assistant: a synthesis derived from both |
| Steer | "More sophisticated", "Find something shorter", "Make these sound less like AI companies"; the Steer control and "Generate with these" | here: the preference noted (and the pole nudged); then the assistant: a round steered by it |
| Another direction, surprise | "Generate a completely different direction", "Surprise me" | the assistant |
| Exclude | "Remove everything that sounds corporate" | here when traits match, and avoided from now on; otherwise the assistant says which |
| Shortlist, set aside, bring back | "Keep these five", "Not this one", "Bring this back" | here, with no request |
| Drop a direction | "Drop the technical direction" | here: its open candidates set aside, the direction avoided, the column folded into one tile |
| Move between directions | "Move these into the classical direction"; dropping a candidate on a direction | here |
| Compare | "Compare my shortlisted names" | the assistant: one table in words; never scores (sent back once if given); the letters counted by the engine |
| Refine, develop | "Refine this", "Develop this into a brand direction" | the assistant: a refined candidate derived from it; a brand direction (or a concept) |
| What it means | "What does this word actually mean?" | the assistant, checked only from research; otherwise said as not checked |
| Check | "Check whether these names are already being used" | the route, never the model: what a web search found, where search is set up; otherwise said plainly that nothing was checked. Never "available" or "cleared" |
| Start over, reset | "Start over without losing my shortlist", "Reset my preferences" | here (everything but the shortlist folded into "Earlier round", then a fresh collection asked for); here |

The rules are in `engine/generate-commands.ts`. They are reached before the allocation controls. A phrase that is not
generative where it is said goes to what it always meant:

- "less technical" with no candidates here goes to the assistant as words;
- "make this simpler" stays an allocation control, but on candidates the allocate command hands it to steering;
- "combine these" on ideas or equations is the idea combination or the system.

### The validator's generation rules

`allocator/validator.ts` `genRules`:

- **What is here stays.** Only open candidates can be set aside (exclude), and only a selected candidate's meaning
  can be set (meaning).
- **Moves that add nothing add nothing:** exclude, meaning and check. A comparison adds only its table.
- **New candidates are new.** Never one already here or set aside, never one with what is avoided, never two alike.
- **Provenance is real,** shared with ideas.
- **Every candidate is the form asked for,** open, and carries its generation context.
- **Each candidate sits where it belongs:**
  - in a direction, the directions part of the objective;
  - a variation derived from the one it is most like when several are varied;
  - a blend derived from each.
- **The counts hold.** The rest are folded within reach. A first collection with one direction is sent back once.
- **"Shorter" is shorter.**
- **A comparison is a table** with no invented scores, and an engine-counted letters column for names and terms.

A collection's candidates and directions are held to these caps instead of the general density and word limits.

### Composition

`rep-layout.ts` `collectionSpot`:

- The objective heads the collection, and the directions run beneath it as columns, left to right.
- Each direction's candidates stack beneath it, the newest at the bottom.
- A variation, blend or refinement goes in a lane to the right of the collection, level with what it grew from.
- New directions open new columns. Nothing placed is moved.
- The columns already say what belongs to what, so no line is drawn from a candidate in its direction's column, or
  from a direction beneath what it serves (`useWorkspace`). The line comes back when either end is selected, or when
  the candidate is moved out of the column.
- What a generating turn added is brought into view at a size that can be read. When the whole collection would fit
  only smaller than that (on a phone), its start is shown, beside the dock, and the rest is a pan away
  (`ConversationCanvas` asks the canvas for its `top` framing).
- The action bar and the steering popover always start beside the navigation dock, which floats over the canvas and
  would otherwise take their presses on a narrow screen.
- The shortlist is a section of the Outline, always within reach.

### Steering by hand

`components/new-logos/represent/Steer.tsx` holds:

- the task's poles as sliders;
- what was said and what is avoided, each removable;
- what was inferred, with "Disregard";
- "Generate with these".

It is opened from the action bar ("Steer") beside the selection and closed with Escape or a click elsewhere; there is
no permanent panel. Moving a pole changes the preference at once, with no request. New candidates come only when
asked for.

### Media

The candidate architecture is ready for generated media: a form and the same operations. Nothing generates images
here, so none is offered.

### Evaluation

- `test/new-logos-generate.test.mjs`: the candidate and its standings; the preferences, said and inferred; recognition
  across ten domains; every phrasing; what is done here; whole turns (a collection, one direction sent back,
  variations, a blend, shorter, a comparison with its repair and counted letters, exclude, meaning); placement;
  the Outline's shortlist.
- The route test: a collection recognised and persisted with its poles; the person's shortlist and preferences; a
  variation with what changes; the check, never asked of the model.
- The browser harness, the naming workflow end to end:
  1. ask in words;
  2. directions as columns;
  3. select;
  4. variations in the lane;
  5. steer by hand (no request) and in words;
  6. drag to blend;
  7. drop a direction;
  8. shortlist, with the Outline;
  9. compare, with counted letters;
  10. develop into a brand direction;
  11. check honestly, then leave and return.

  A second domain covers campaign concepts.
- `scripts/eval-allocator-live.mjs` cases 26–33, scored on directions, counts, newness, form and honesty;
  `--offline` checks the drafts. Not yet run against the real model.

### Limits, as they stand

- Recognition and the phrasing rules are English and regex-based.
- External research (etymology, terminology, names in use) needs a search provider. None is configured in
  development, so the research and check paths are tested only with search unavailable or returning nothing.
- There is no domain or trademark service; a check is a web search at most, and says so.
- Inferred preferences come from traits, which the model supplies; a candidate with poor traits teaches little.

## Workspaces and their components

A **workspace** is either:

- a conversation's space, `c:<conversation id>`; or
- an objective's space, `o:<objective node id>`.

Each workspace has one components document (`nl_representations`: `{ rep, log }`, compare-and-swap on a version)
and one layout (`nl_canvases`, the same key).

| Concern | Where it lives |
|---|---|
| What a component says | the document |
| Where it sits, its group, whether it is open | the layout, as `r:<id>` |
| How it is drawn | the renderer |
| Why it says it | its `detail`, and the turn recorded in the conversation |

**Server side** (`lib/new-logos/representation-service.ts`), every change goes through `applyRepOps`
(`lib/new-logos/representation-ops.ts`):

- the person's batches, from any surface;
- the assistant's turns, which apply to a conversation's workspace only;
- undo.

A person's batch made from a stale copy is refused with the current state, and the page re-applies it to the newer
state. An assistant turn or an undo is made again on the newer record.

**Limits:** 120 components, 240 relations, 80 operations a batch, and a log of 40 batches or 900 kB, whichever comes
first. Undo reaches as far back as the log does.

**Synchronised, computational and independent.**

- Model components share one scope of variables. Moving a slider moves every equation, plot, table and metric that
  uses it, in dependency order.
- **Keep in the workspace** turns a component into a node (knowledge, a question or a decision, with provenance):
  - it goes into the workspace's objective (the objective whose space it is, or the one the conversation sits in),
    or the top level when there is none;
  - it is the canonical object, which other workspaces can show;
  - it links back to the component;
  - it carries its relations to decisions and the rest of the graph;
  - keeping is one change: undoing it unlinks the component and archives the node, which is never deleted.
- **Duplicate** and **another version** make independent copies. A copied model gets its own variable names, so
  changing the copy never moves the original.

## The operation engine

Every way of changing a workspace reaches the same command and makes the same change:

- the Smart Omnibox (plain English or a `/` command);
- the floating action bar;
- the context menu;
- keyboard shortcuts;
- a drag on the canvas;
- the assistant.

`lib/new-logos/engine/commands.ts` defines each operation once. A command says:

- what it needs: nothing, one object, some, or two;
- when it is offered, for the current selection;
- its **plan**: one transaction.

A plan has four parts, all optional:

- **components:** representation operations, validated again on the server;
- **layout:** positions and groups (`lib/new-logos/groups.ts` patches);
- **nodes:** a new workspace, a rename, an archive, a connection;
- **interface:** selection, focus, a filter, navigation, the library, inspection.

It may also carry a question for the intelligence layer (an analytical transformation). Plans are pure and tested
without a browser.

| Command | What it does |
|---|---|
| create | a component of any kind, from words (`/table Price, Cost`, `/equation y = 2x + 1`, `/diagram A -> B -> C`) |
| rename, set | rename a component, group or variable; set a variable to a value ("make growth 2%") |
| move, organise | place things beside or below another; arrange what is loose into rows by kind |
| select, focus, inspect, open | choose, bring into view, open the details, open a node or document |
| group, ungroup, collapse, expand, enter | spatial groups (below) |
| connect, disconnect | a relation of a named kind and standing. Asked which kind when none is named |
| transform | show it another way, or make something new from it (below) |
| filter | show only what relates to something; show everything again |
| backlinks | where something is used |
| duplicate, version | independent copies; a version under another assumption |
| delete | remove components, or a group with what it holds; asks first when more than three things, a group, or anything kept in the workspace is affected (a kept node is archived, never deleted). A document is only taken off the canvas; the library keeps it |
| compare | what is the same and what differs, for the intelligence layer |
| find-source, library | find documents ("the PDF I uploaded yesterday") and place them |
| new-workspace | make an objective and go there |
| history, undo, redo | the record; undo one, several, or "everything I just did" |

**The executor** (`components/new-logos/engine/useEngine.ts`) runs a plan as one change: layout, then components,
then nodes, then the interface.

- If a part fails, the parts already made are reversed, so a change happens whole or not at all.
- Each change is recorded with how to reverse it and how to make it again.
- **Undo and redo** walk that record. "Undo everything I just did" reverses the person's latest burst of changes.
- The assistant's turns are recorded too, so undo reaches them.
- A plan that needs a yes waits for one, and nothing is changed until then.

**The assistant never changes stored state directly.** Its components arrive as operations and go through the same
validation as the person's. Its `commands` (arranging, grouping, showing another way) are planned by the same
registry against the workspace as it then is (`planFromModel`), and then run by the same executor.

## The Smart Omnibox

The Omnibox floats at the bottom centre. It is where everything can be said. It reads what is typed in this order
(`interpret`):

1. **A `/` command.** The menu opens as you type `/`, and offers only what applies to the selection.

   | Command | Does |
   |---|---|
   | `/thought`, `/question`, `/text` | a thought of yours, a question, a line of text |
   | `/table`, `/plot`, `/equation`, `/model` | a table (name its columns); a plot of y = …, or the selection drawn as one; an equation; a live model |
   | `/timeline`, `/diagram` | a timeline (when: what; …), or the selected steps as one; a diagram (A -> B -> C) |
   | `/document`, `/source` | place a document from the library; find or bring one in |
   | `/group`, `/connect`, `/transform` | group the selection; connect the two selected; show the selection another way |
   | `/undo` | undo the last change |

2. **An instruction it can read without inference** (`lib/new-logos/engine/intent.ts`, deterministic rules). For
   example:
   - "group these and collapse them";
   - "connect the price to revenue as causes";
   - "turn this table into a bar chart";
   - "make growth 2%";
   - "hide everything unrelated to pricing";
   - "where is the revenue model used?";
   - "undo everything I just did";
   - "find the PDF I uploaded yesterday";
   - "create a new workspace for the grant application".

   Compound instructions are planned in order, each against the state the last leaves ("them" is the new group), and
   run as one change.
3. **References resolved to persistent ids** (`lib/new-logos/engine/resolve.ts`):
   - "this", "it", "these": the selection;
   - `@` mentions: exact ids, chosen from a menu of every component, group, node, document and exchange here;
   - names, matched only when one match is clearly best;
   - kinds ("the plot", "the open questions");
   - "everything related to X".

   Renaming or moving an object never breaks a reference.
4. **Unclear words are said to be unclear**, with the candidates to choose from, rather than guessed.
5. **Anything else** goes to the intelligence layer: a question, a thought, or an instruction not read here.
   - In a conversation it becomes a turn of the representation.
   - In an objective's space it starts a conversation inside the objective, whose turn is represented there.

What changed is said in a short note, with **Undo**, and with up to two alternative views when the assistant offers
them.

## Direct manipulation

| Action | How |
|---|---|
| Select | click; shift-click or shift-drag a marquee for several; ⌘A for everything in the workspace |
| Move | drag a component's top, or a group's label; several selected move together |
| Connect | drag a handle onto another component, then choose the kind and the standing |
| Act on the selection | the floating action bar, which shows only what applies (group, connect, transform, compare, focus, …) |
| Context menu | right-click, or a long press on touch: the same actions, plus making something where you clicked |
| Make something where you are | double-click the plane: ask, or place an observation, a possibility or an open question |
| Shortcuts | ⌘Z undo; ⇧⌘Z or ⌘Y redo; ⌘G group; ⇧⌘G ungroup; ⌘D duplicate; Delete or Backspace remove; Escape clears a filter, then the selection (Ctrl in place of ⌘ elsewhere) |

The canvas never rearranges what the person placed unless asked ("organise this"). New components go beside what
they belong to (`placeRep`, `lib/new-logos/rep-layout.ts`), into free space.

## Groups

A group is presentation, held in the layout (`groups`, and each item's `group`). It says nothing about what its
members mean to each other; that is what relations are for. Groups:

- nest inside groups, up to eight deep;
- can be named and renamed;
- **collapse** into one small tile that says what it holds, and expand again;
- **move whole**, every member keeping its place relative to the others;
- **ungroup** without deleting anything: the members stay in place, in the group around it;
- can be entered, which focuses on what they hold.

A group has no position of its own: its frame is where its members are. Every group change is a layout patch with
an exact inverse (`invertPatch`), so it is undone like any other change and saved with the canvas.

## Transformations

`lib/new-logos/engine/transforms.ts` keeps two different things apart.

**A change of representation** shows the same information another way. It is deterministic, instant, lossless and
reversible: the data is untouched and only the component's `view` changes. Only what the data allows is offered.

| From | To |
|---|---|
| a table | a plot (two number columns), bars (one), or measures |
| a plot of functions | the table of its values |
| steps | a timeline, and back |
| an equation in x | its graph |
| a variable | a slider, or a number |

**An analytical transformation** makes something new, which takes reasoning. It goes to the intelligence layer with
the components named. The original is kept as it is, and what is made is tied to it as derived from it. Examples:

- the quantities in some notes made into a model;
- several thoughts mapped into how they relate;
- a summary;
- a comparison.

## Relationships and backlinks

- **Semantic relations** say what one component means to another: supports, contradicts, explains, causes, leads to,
  part of, answers, depends on, derives from, refers to, about, relates. Each is established or unverified. A
  label is shown only for what is selected.
- **Computational relations** come from the model itself: an equation computed from a variable, a plot or metric
  measured from it. They are drawn and listed without being stored as relations, so they are never stale.
- **Synchronised relations** come from keeping a component as a node: the node can be shown in other workspaces and
  related to decisions, and the component links to it.

**Backlinks.** "Where is it used" is a section of the inspector. "Where is the revenue model used?" in the Omnibox
opens it. It lists:

- what depends on the component, what it supports or contradicts, and what derives from it;
- what is computed from it;
- the node it was kept as, where that node is shown, and what relies on it.

## The representation intelligence

`POST /api/new-logos/represent` reads a turn and returns operations, never prose. It reads:

- the representation;
- what was said before, including turns made in the existing interface;
- what the person is pointing at;
- the passages of their documents that bear on the turn.

It answers with:

- the updated record and what changed;
- where the change sits;
- up to two alternative views;
- any workspace commands.

**Gating.** It is gated like every route that asks a model for the person:

- signed in;
- rate-limited as a chat turn;
- a new conversation counted as the chat route counts it;
- the trial's tokens (Sleep Mode);
- each call metered.

The model is chosen by the existing router (`chooseAuxModel`; `OPENAI_MODEL_LOGOS_REPRESENT` overrides it) and
answers in JSON within a deadline.

**Reading the answer.**

- It is read leniently (`represent-model.ts`): fences, trailing commas, a cut-off answer, synonyms.
- It is then applied strictly (`applyRepOps`): unknown kinds, ids and fields are dropped and said.
- An unreadable answer gets one more attempt, uncounted.
- Nothing is saved from an answer that would leave the representation empty, and the result is checked by a dry run
  before it is saved.

**What the assistant is told** (`represent-prompt.ts`):

- keep what is known apart from what is inferred;
- motives and uncertain causes are hypotheses;
- never put numbers on confidence;
- never invent facts about real people;
- keep consequential risk visible;
- revise rather than repeat;
- leave the person's words alone;
- keep text to a sentence;
- use a richer form only when it communicates better;
- for distress, lead with plain support and never draw a diagram of it.

These rules are also held in code where they can be.

## Spatial reasoning that does something

A workspace's components are not a picture of an answer: they are a reasoning system that responds to change.
Everything below is deterministic where it can be, uses the intelligence layer only for reasoning, never lets it
change the person's decisions or bypass validation, and is reachable in words through the Smart Omnibox (and, where it
makes sense, by direct manipulation) through the same operation engine.

### Living reasoning (`lib/new-logos/reasoning.ts`)

- **Three kinds of dependency**, read from what is already there:
  - computational — the model's links and the measures computed from it;
  - semantic — depends on, derives, answers, causes, leads to, part of, references;
  - evidential — supports, contradicts, explains, about.
- **Reconsider marks, never rewrites.** When something substantive changes (its words, its standing, its value, or
  an evidential connection), what rests on it directly is marked to reconsider, with what changed and how. Nothing
  else about it is changed. The person clears a mark ("It still holds") or revises the component. The assistant can
  only *assess* a mark (doubtful, holds, unclear), never decide. Its own batches mark only what the person made.
- **New kinds:** assumptions (held, questioned, wrong), decisions (proposed, made, reversed: the assistant can only
  propose) and goals.
- **Provenance:** every component says whether it is the person's, from a source, calculated, or the assistant's
  interpretation. `trace` follows a component back to its foundations and forward to its consequences.

### Impact before committing

"What happens if we raise the price to 8?" previews the change without saving anything:
- the model is recalculated exactly (36,000 → 48,000);
- what rests on it is shown as what *may* be affected, never as certain;
- what it does not reach recedes.

"Make this change" makes it through the same command; "Leave it as it is" leaves it.

### Tensions (`lib/new-logos/tensions.ts`)

Contradictions found in the picture are told apart from those the assistant suggests:
- found in the picture: evidence against what is favoured, something resting on what is wrong, two values for the same
  quantity, a decision against a goal;
- suggested by the assistant: shown with its reason.

A tension can be kept open on purpose ("Keep open") or rejected ("Not a contradiction"). A rejected suggestion is
remembered so it is not made again. Marks are quiet (a small mark on the card's edge), not notifications.

### Lenses (`lib/new-logos/lenses.ts`)

The same reasoning, seen for one question at a time: the risks, the evidence (counts for and against, never
percentages), what is not supported, the weakest assumptions, what still needs resolving, the decisions, the tensions,
what depends on what, what is uncertain, the financial side. A lens is presentation only: what it is about stands out,
with words, and the rest recedes. It is asked for in words or from the canvas's menu, and is never a permanent panel.

### Selection as context, and semantic zoom

- **Selecting:** one object, several (shift), a rectangle, a lasso (alt-drag), a group, or by structure ("select
  everything connected to the pricing assumption", "…that depends on this", "…this rests on").
- **The selection becomes the request's context.** The Omnibox shows it as a removable chip. A request sends the
  selection by id, with what those components say, their relations and evidence, and nothing else.
- **Semantic zoom:** the same places at every scale.
  - Overview: what the reasoning is for and where it has got to, the rest receding.
  - Working: the components.
  - Detailed: where each comes from and its reasoning.
  - Deterministic rules decide what shows at each scale (`importanceOf`), and nothing moves.

### Scenarios (`lib/new-logos/scenarios.ts`)

"What if we target startups instead of students?" makes a scenario: another version of the reasoning.
- **A scenario is a delta over the original** (structural sharing): what it has not changed is read from the original,
  later changes there included.
- **The original is never touched by working in a scenario.** The assistant's turn, asked to work out what follows,
  goes into the scenario.
- **What can be done with one:**
  - compare it with the original, or with another scenario: what differs stands out, each saying how it is in the
    other, with the numbers worked out differently;
  - bring selected findings (or everything) into the original, as the person's own change;
  - discard it (asked first; undoable);
  - switch between versions from a small chip, or in words.
- **"What if this assumption is wrong?"** makes a scenario where it is: what rests on it is marked there, worked out
  exactly as the server will.
- **Every scenario action is logged**, so undo reaches it. No technical words: no branches, forks or merges.
- **Limits:** eight scenarios per workspace, each delta at most 160 KB.

### Looking back (`lib/new-logos/replay.ts`)

"Show how my thinking has changed" opens a thin line of moments: the log read as meaningful events (something
observed, a possibility revised, an assumption changed, a connection established, an interpretation rejected, a
decision, the model changed, a scenario), never a feed of messages.
- Any moment is shown on the canvas exactly as it was, reconstructed from the log, and read only.
- From any moment: compare with now, restore it (a change of its own, so undoable), or explore from there as a
  scenario.
- "Restore the previous version" restores the original as it was before its latest change.
- Also reached from History ("Step through it on the canvas").

### Across the person's workspaces (`lib/new-logos/across.ts`)

"Does this contradict anything in my other workspaces?" (or the inspector's "In your other workspaces") reads only the
person's own workspaces and reports only what is relevant:
- the same assumption elsewhere, and whether it stands there;
- the same quantity with a different figure;
- a component kept in step that has changed there since, or gone;
- components elsewhere kept in step with one here.

A match needs most of the meaningful words, never one shared word; only the strongest few per workspace are said.
Keeping in step, taking a change made elsewhere, or using another figure is the person's own operation (`link`,
`update`, `set`); looking changes nothing. Workspaces the person can no longer open are never shown.

### A consented study (`lib/new-logos/study.ts`, `study-store.ts`, `/new-logos/study`)

Whether interacting with reasoning spatially helps anyone is **not established**, and nothing here claims it. The
study exists so that it can be tested.
- **Three conditions**, everything else the same:
  - the conversation only;
  - a picture of the reasoning to read but not change or explore;
  - the full interactive workspace.
- **Joining and leaving:**
  - nobody is in it unless they join at `/new-logos/study`, which says what happens, what is recorded and how to
    leave, before anyone agrees;
  - the condition is assigned on joining (stable for the account, spread evenly across accounts);
  - leaving deletes what was recorded and returns the person to the usual workspace.
- **What is recorded:** kinds of action (a command by its id, a question asked, an answer's latency, a refusal, an
  undo), when, and how long — never what anyone wrote or what a workspace holds. Every event is checked on the server
  against a fixed list, at most 50 a request and 4,000 a day.
- **Storage:** `nl_study_participants` and `nl_study_events` (additive, walled like every New Logos table), included
  in account deletion and export.

### Routes

- `POST /api/new-logos/representations` takes `scenario` (a change made in a scenario).
- `POST /api/new-logos/representations/scenarios` — make, discard or rename a scenario (logged).
- `GET /api/new-logos/representations/history` — the moments; with `entry`, the state just after one.
- `POST /api/new-logos/representations/restore` — back to a moment, as a change of its own.
- `GET /api/new-logos/representations/across` — what the person's other workspaces have to do with this one.
- `GET|POST /api/new-logos/study` — whether taking part; join, leave, events.
- `POST /api/new-logos/represent` takes `selection` (ids), `task` (`assess`, `contradictions`) and `scenario`.

All are signed in only and owner-scoped; a database without the table answers as before.

## Quantitative reasoning for first- and second-year students

Economics and engineering courses ask students to compute, model and check, then reason about what changes. This is
built as shared infrastructure, not as one application per course. Every workspace gets one computation engine, one
set of model components (variables, living equations, measures, plots, tables, diagrams) and one operation system.
Each "course" is a set of templates and plain-English rules that compile into those parts.

### Principles

- **Deterministic, never fabricated.** Anything that can be computed is computed by the engine, on the person's
  device or the server, never by the language model. Every result says which it is: **exact** (symbolic, exact
  rationals), **numerical** (with how it was found: adaptive Simpson, Runge–Kutta, Durand–Kerner), or **unsupported**
  (said in words, with nothing invented in its place).
- **Nothing executed.** Expressions are parsed into trees and evaluated by walking them (`lib/new-logos/expr.ts`). No
  eval, no generated code, nothing from a person or the model runs as a program.
- **Reasoning before answers.** A model that is a problem to solve (statics reactions, related rates) sets up the
  quantities and the checks, and leaves the solving to the student unless they ask. "Check my work" names the first
  wrong step and what probably went wrong, but does not give the answer. Practice gives hints and worked solutions
  only on request.
- **Living, not static.** Moving a slider, dragging a point or typing a value recomputes every dependent equation,
  measure and plot at once, with no request to the assistant.

### The computation engine (`lib/new-logos/math/`)

- `symbolic.ts`: a bounded computer algebra system on the expression trees, with exact rationals and a canonical form.
  It covers:
  - simplification, expansion and combining over one denominator;
  - derivatives of every elementary function;
  - substitution and polynomial coefficients;
  - solving equations: linear and quadratic exactly, rational roots, otherwise numerically, and said so;
  - isolating a variable, keeping each branch;
  - testing whether two expressions are the same, with a point where they differ when they are not.
- `calculus.ts`:
  - limits by substitution, L'Hôpital's rule or numerical approach;
  - antiderivatives by rule and by parts;
  - definite and improper integrals;
  - curve features: roots, extrema, inflection points, where a function increases;
  - tangents, secants, Riemann sums, Taylor polynomials and partial sums;
  - Euler and Runge–Kutta methods, and direction fields.
- `units.ts`: SI with prefixes, imperial, compound and temperature units; currencies are never converted. It checks
  that an equation's dimensions agree, handles significant figures and propagates first-order uncertainty.
- `linalg.ts`: exact fractions throughout. Products, determinants, inverses, reduced row echelon form with every row
  operation shown, systems (one solution, none or infinitely many), rank, null space, eigenvalues, and the geometry
  of a 2×2 transformation.
- `stats.ts`:
  - descriptive statistics;
  - the normal, t, chi-squared, F, binomial and Poisson distributions;
  - confidence intervals, t-tests and Welch's test;
  - correlation, Bayes' rule, and least-squares regression with standard errors and intervals;
  - seeded sampling.
- `verify.ts`: checks a line of working step by step. It finds the first invalid step, says whether that is verified
  or only suspected, and gives a likely cause (a sign, a dropped term, a slip in multiplying out). It never gives the
  solution unless asked.

The expression language gains the functions a model needs:
- `pick(i, a0, a1, …)`, a recorded value by step;
- `choose`, `fact`;
- `binompdf`, `binomcdf`, `poispdf`, `poiscdf`, `normpdf`, `normcdf`.

Each is computed exactly as its definition says.

### Plots that carry a course (`lib/new-logos/primitives.ts`, `compose.ts`, `primitives/Plot.tsx`)

Besides functions, points and tables, a plot can draw:
- a **shaded region** between two functions over an interval, with its area;
- a **parametric curve**;
- a **path** or **vector** (with an arrowhead);
- **bars**, each as high as an expression, with the bars a step names marked;
- a **slope field** with the solution through a starting point.

A point whose coordinates are bare variable names can be **dragged**. Dragging sets those variables, clamped to their
range and step, so every dependent quantity follows. On the canvas the axes keep a fixed height and the legend runs
in two columns below them.

### Living models (`lib/new-logos/models/`)

Each template builds ordinary components. Names already used in the workspace are renamed everywhere they appear, and
a model is laid out together:
- inputs on the left;
- the plot or diagram in the centre;
- definitions on the right;
- measures beneath.

It is placed beside what is already there, never over it, and brought into view.

| Course | Model | Asked as (examples) |
|---|---|---|
| Microeconomics | A market as far as the question goes: supply, demand and the equilibrium; a demand shift; a per-unit tax (prices paid and kept, revenue); the welfare cost (surpluses, deadweight loss), each evolving the market already there | "supply and demand graph", "What happens if demand increases?", "What happens if the government taxes sellers by $5?", "Calculate the deadweight loss" |
| Macroeconomics | AD–AS with a central-bank rate change or fiscal policy | "What happens when the central bank raises rates?" |
| Physics | Newton's second law; a projectile with its trajectory | "Simulate a projectile at 45 degrees at 20 m/s" |
| Calculus | Related rates (a ladder, the rate left to the student); Taylor polynomials with a degree slider; tangent with a draggable point | "Help me understand related rates", "Tangent to x^2 at x = 3" |
| Statics | Simply supported beam with a point load: the student sets the reactions, ΣF and ΣM show whether they balance | "Build a simply supported beam", "Solve the beam" |
| Circuits | R1 in series with R2 ∥ R3 (KCL check); an RC circuit charging, with its time constant | "Resistor network", "RC circuit" |
| Digital logic | Any expression of single-letter inputs: toggles, output and the full truth table | "Truth table for A and (B or not C)" |
| Linear algebra | A 2×2 matrix acting on the unit square, its determinant, e₁ and e₂ draggable | "Linear transformation" |
| Engineering economics | Present value and NPV against the discount rate (where it crosses zero is the IRR) | "NPV" |
| Chemistry | Balanced exactly (by the null space, in integers), with the limiting reactant, leftovers and products by mass | "Balance H2 + O2 -> H2O" |
| Probability | Binomial (bars, P(X = k), P(X ≤ k), mean, SD); normal (shaded P(a < X < b), z-scores) | "Binomial distribution with n = 10 and p = 0.3" |
| Differential equations | Slope field of dy/dx = f(x, y) and the numerical solution through a draggable start | "Slope field for dy/dx = x - y", "Solve dy/dt = -0.5y with y(0) = 4" |
| Algorithms | Bubble, insertion and selection sort, and binary search, traced on the student's values: a step slider, bars that move, the pair compared marked, counts, the whole trace as a table | "Trace bubble sort on 5, 2, 9, 1", "Binary search for 7 in 1, 3, 5, 7, 9" |
| Accounting | The accounting equation and whether it balances; straight-line against double-declining depreciation | "Accounting equation", "Straight-line depreciation" |

A model is an ordinary part of the workspace, so the earlier spatial work applies to it unchanged. It can be branched
into scenarios: for example, a tax model with more and with less elastic demand, compared side by side. Its history
can be replayed, and its dependencies traced.

### Computation in plain words (`lib/new-logos/engine/math-commands.ts`, `intent.ts`)

The Omnibox reads quantitative requests on the whole sentence before splitting it into clauses. Requests that
anchor the rule, such as "integrate x^2 from 0 to 2" or "solve x^2 - 5x + 6 = 0", stand on their own; the leading
verb is optional for named things like models ("binomial distribution", "rc circuit"). Each becomes a component,
never a chat reply:
- differentiate (with the function plotted beside it);
- integrate (definite integrals with the region shaded);
- limits, and "show me what happens as x approaches…";
- solve; simplify, expand and factor; roots, extrema and inflection points;
- tangents, Taylor polynomials and Riemann sums;
- unit conversion;
- "check my work";
- "make the coefficients adjustable" (the constants become sliders);
- regression on a table;
- matrix operations;
- describing data;
- graphing.

Names that mean nothing yet become sliders. Words that are not mathematics are left for the rest of the Omnibox.

### Adaptive practice (`lib/new-logos/practice.ts`, `engine/practice-commands.ts`)

"Practise the chain rule", "quiz me on market equilibrium", "another one", "my answer is …", "give me a hint",
"show the solution", "how am I doing?".

- **Problems** come from eleven skills, each at three levels:
  - the power, chain and product rules;
  - definite integrals;
  - linear and quadratic equations;
  - limits;
  - market equilibrium (with a tax at higher levels);
  - kinematics;
  - Ohm's law and resistor networks;
  - determinants.

  Each problem is made from a skill, a level and a seed. A problem's id carries all three, so the answer is worked
  out again whenever it is needed and is never stored in the workspace.
- **Checking** is done by the engine:
  - an expression by symbolic and numerical equivalence;
  - a number exactly, or to the decimal places the student gave;
  - solutions as a set, in any order.

  A wrong answer is compared with the mistakes students commonly make on that kind of problem. The feedback says
  what probably went wrong and which earlier skill it points to, without the answer. A test sweeps every skill,
  level and several seeds: the engine accepts its own answer and rejects every listed mistake.
- **Mastery** is estimated by Bayesian knowledge tracing, using standard published defaults (not fitted to anyone)
  and the attempts recorded on each problem. Those records are the ones the student sees.
- **The level** rises after two right answers in a row and falls after a wrong one.
- **Gaps**: when two answers in a row go wrong in a way that points to an earlier skill, the next problem is on that
  skill. For example, chain-rule answers whose mistake is the power rule lead to a power-rule problem.
- **Not counted**: attempts after the worked solution has been shown.
- **The assistant** may set a problem or summarise progress. It may not answer, hint or reveal for the student, and
  the operation layer refuses an answer it writes onto a practice problem.

These are estimates for choosing the next problem, not grades. Nothing here claims a learning benefit without
supporting evidence.

### What the assistant is told (`represent-prompt.ts`, `COMMANDS_FOR_MODEL`)

The assistant is told:
- never to do its own arithmetic, and to ask for models and computations by command name;
- to break a textbook or lecture problem into variables, unknowns, equations and assumptions, flagging uncertain
  values;
- not to solve unless asked;
- to state its assumptions.

The commands it asks for are planned by the same rules as the person's, against the same workspace. The prompt is in
place and responses of that shape are validated with scripted outputs. Its behaviour with a live model has not been
measured here.

### Capability coverage

**Fully** means the capability is built, reachable in plain English and covered by tests. **Partially** means some
of it is built and the rest is said in words when asked. **Unsupported** means there is no template or command for
it; the assistant can still lay a problem out from the shared parts, but nothing computes it as a unit.

| Area | Fully | Partially | Unsupported |
|---|---|---|---|
| Symbolic computation | Simplify, expand, factor, derivatives, solve (exact linear/quadratic, rational roots), equivalence | Solving beyond those (numerical, said so); simplification of trigonometric identities | Proof, symbolic summation |
| Living equations and variables | Reactive recomputation, sliders, units on variables, renaming without collisions | Units carried through equations (checked on request, not enforced as values change) | — |
| Graphing | Functions, draggable points, shaded areas, parametric curves, paths and vectors, bars, slope fields; 3D surfaces z = f(x, y) and solids (see the living canvas) | Polar curves (as parametric) | Contour plots |
| Verification | Expression, equation and derivative steps: first wrong step, likely cause, no answer given | Integrals and word problems (not checked step by step) | Proofs |
| Problem decomposition | Prompted, and validated structurally | Behaviour with a live model not measured | — |
| Calculus I | Limits, derivatives, tangents, curve features, Riemann sums, definite integrals, related rates (ladder) | Optimisation word problems (via features of a typed function) | — |
| Calculus II | Integration by rule and by parts, improper integrals, Taylor polynomials, partial sums, parametric curves | Partial fractions, trigonometric substitution | Convergence tests |
| Calculus III | Partial derivatives ("differentiate … with respect to y"); surfaces z = f(x, y) in 3D | — | Multiple integrals, vector calculus |
| Microeconomics | Supply and demand, tax incidence by elasticity, surpluses, deadweight loss, branching by scenario | — | Price controls, externalities, monopoly, cost curves as templates |
| Macroeconomics | AD–AS with monetary and fiscal shocks | — | IS–LM, Solow, the multiplier as templates |
| Physics I | Newton's second law, projectile motion | Kinematics as practice problems | Energy, momentum, circular motion as templates |
| Statics | Simply supported beam with a point load: reactions by the student, checks, solution on request | — | Trusses, distributed loads, frames |
| Probability and statistics | Descriptive statistics, regression with intervals, binomial and normal models, distribution functions | t-tests, intervals and Bayes' rule in the engine but not yet as plain-English commands | Experimental design |
| Linear algebra | Determinants, inverses, rref with every step, eigenvalues, systems, the 2×2 transformation model | — | Abstract vector spaces |
| Differential equations | Slope fields, numerical solution through a draggable start (Runge–Kutta) | — | Symbolic solutions, systems |
| Physics II and circuits | Series and parallel resistors with KCL, RC charging | — | General nodal analysis, fields, AC circuits |
| Dynamics | — | Projectile and Newton models | Rigid bodies, rotation |
| Digital logic | Combinational expressions: toggles, output, truth table | — | Sequential logic, Karnaugh maps |
| Chemistry | Exact balancing, molar masses, limiting reactant | — | Equilibria, gas laws as templates |
| Data structures and algorithms | Bubble, insertion and selection sort and binary search, traced step by step | — | Merge and quick sort, trees, graphs |
| Accounting | Accounting equation, straight-line and double-declining depreciation | — | Journal entries and ledgers from transactions |
| Engineering economics | Present value, NPV, IRR (where NPV crosses zero) | — | Loan schedules, depreciation tax shields |
| Adaptive practice | Eleven skills at three levels, checked, diagnosed, mastery estimated, gaps followed | — | Other topics |

### Acceptance

| Test | Where it is checked | Status |
|---|---|---|
| Related rates | `new-logos-models` (the ladder: y = 4 at x = 3, L = 5; the rate left to the student) | Fully |
| A tax model, branched by elasticity | `new-logos-models` (2.50, 1.67, 3.75 of a $5 tax), browser (slider to $10: revenue 400, deadweight loss 25, at once) | Fully |
| A fiscal-policy macro model | `new-logos-models` (more spending raises short-run output) | Fully |
| A projectile updating without the assistant | `new-logos-models`, browser (40.77 m, then 35.31 m at 60°, no request) | Fully |
| A statics beam | `new-logos-models`, browser (checks start unbalanced; solved only on request) | Fully |
| A matrix transformation | `new-logos-models` (a shear has determinant 1; scaling by 2 gives 2) | Fully |
| Regression | `new-logos-math` (slope 0.6, R² 0.6, intervals), `new-logos-models` (a selected table: the line plotted and the causation caution) | Fully |
| A resistor network | `new-logos-models` (232 Ω, 51.7 mA, KCL holds) | Fully |
| A logic circuit | `new-logos-models` (toggles and an eight-row truth table) | Fully |
| A sorting algorithm trace | `new-logos-models`, browser (the bars move with the step; sorted with 6 comparisons) | Fully |
| Chemistry balancing | `new-logos-models` (exact integer coefficients; limiting reactant) | Fully |
| Adaptive practice | `new-logos-practice` (32 checks), browser (problem, diagnosis, hint, answer, progress) | Fully, for the eleven skills |
| Spatial functionality | browser (models laid out, never over existing work, brought into view; direct manipulation) | Fully |
| Universal natural language | plain-English rules tested for every model and computation; anything else goes to the assistant, which can only ask for the same commands | Partially: only the phrasings listed are read without the assistant |
| Validation | the suites below, the browser harness, this matrix | — |

## The navigation dock and the outline

The dock gives orientation, the outline gives the structure, the canvas gives spatial freedom, and the Omnibox does
everything. The dock (`components/new-logos/dock`) is a column of icons at the left edge, 46px wide on a desktop and
40px on a phone. It has no words beside the icons, no list of conversations and no timestamps. Each icon names itself
on hover.

| Upper | Lower |
| --- | --- |
| Workspaces · Create · Search · Outline · Sources · Saved | Settings · Account |

### The panels

Each icon opens one small panel beside the dock, over the canvas. The canvas keeps its size, place, camera and zoom,
and nothing on the page shifts. Only one panel is open at a time.

- **Closing.** A panel closes on its icon again, on Escape (which closes the panel first, before anything on the
  canvas reacts), or on a click elsewhere. The Outline stays open while things on the canvas are chosen, or while
  something is asked in the Omnibox, so it can show what is selected. A click on the empty canvas closes it.
- **Phones.** On a phone, panels open as sheets along the bottom.
- **What each panel holds:**
  - **Workspaces:** the objectives, all workspaces and the archive.
  - **Create:** a new workspace, objective or artifact, and components made where you are looking.
  - **Search:** this canvas's outline, workspaces, what you kept, sources, and what is inside your other workspaces
    (`GET /api/new-logos/representations/search?q=`, which reads only your own workspaces and changes nothing). A
    result elsewhere links to `?focus=r:<id>`, which opens that workspace with the component selected and in view.
  - **Sources:** the library.
  - **Saved:** kept artifacts, knowledge, decisions and questions, with a way to locate them on this canvas.
  - **Settings:** how the canvas looks and moves, and the dock itself.
  - **Account:** signing out.
- **The top bar** keeps only Home, Conversations and Archive.

### The outline (`lib/new-logos/outline.ts`, `dock/Outline.tsx`)

The outline is worked out from the workspace's own state each time it changes. It is never stored and never edited as
a list of its own. In reading order (top to bottom, left to right) it shows:

- objectives first;
- the person's groups, nested as they nest (a group that holds nothing any more is left out);
- each model as one entry named for what it works out (its graph, 3D view or equation), with its variables and measures
  folded inside;
- every other component, artifact and source;
- what is still open and what is pinned, gathered at the end.

It is not ordered by time and is not a transcript.

**Interactions.** Choosing an entry selects it on the canvas and brings it into view. Selecting on the canvas marks
the entry, opens what is above it and scrolls to it. You can also:

- fold and unfold entries, or fold or unfold everything;
- search (every word, in any order, keeping the way down to each match);
- rename in place (double-click or F2);
- drag an entry onto a group to put it there, or onto the workspace's name to take it out;
- use the menu (right-click, or the ⋯ button): go to it, rename, pin or unpin, open it up, fold or unfold a group,
  ungroup, take it out of its group, or remove it;
- move with the keyboard: arrow keys, Enter and the context-menu key.

Every change goes through the workspace's operation engine, as the same commands the person and the Omnibox use:

| Action | Command |
| --- | --- |
| Rename | `rename` |
| Regroup | `regroup` (with cycles and depth refused) |
| Pin, unpin | `lock` |
| Fold, unfold | `collapse`, `expand` |
| Ungroup | `ungroup` |
| Remove | `delete` |

So each change is validated, saved and undone like any other.

### In words

Every dock operation can also be asked for in the Omnibox (`engine/intent.ts` `DOCK_RULES`; the commands are `dock`,
`regroup`, `collapse-all`, `expand-all` and `navigate-home`):

- "open the outline";
- "show my sources";
- "take me to the revenue model" (focus, selected);
- "find everything related to pricing" (Search, looking for it);
- "collapse all groups" and "expand all groups";
- "show my saved artifacts";
- "go back to my workspaces";
- "hide the navigation dock" and "show the navigation dock";
- "open settings".

The assistant may regroup what is in a workspace, as the person can. It may not open the person's panels or take them
to another page.

### Immersive

Hiding the dock gives the canvas the whole window.

- **Hiding it:** "hide the navigation dock", Ctrl or Cmd+\, or the Settings panel.
- **Bringing it back:** a small handle at the left edge, the same shortcut, or "show the navigation dock".
- **Remembered:** the choice is kept on the device (`nl.prefs` `dock`; `html[data-nl-dock]`).
- **Layout:** what sits at the canvas's left edge follows the dock's width, which is 0 when it is hidden.

## The living canvas

The canvas is where the reasoning is done by hand: numbers are dragged, symbols in an equation are pulled, graphs are
dropped on graphs, a circle's radius grows a sphere beside it. Everything on it is the same shared model the Omnibox
and the assistant change, through the same operation engine, so what a hand does and what a sentence asks for are the
same operation, checked by the same rules and undone the same way.

### Principles

- **The model computes; the interface shows.** Every number on the canvas is worked out by the expression language
  from the shared variables (`lib/new-logos/expr.ts`, `lib/new-logos/compose.ts`). No instrument, drawing or 3D view
  holds a number of its own. Volumes, areas and cross-sections come from formulas, or from a definite integral
  evaluated by Simpson's rule, never from a mesh and never from the language model.
- **Nothing is boxed that does not need to be.** Components sit on the plane without cards: a question in italic
  serif, a measure as a large numeral, a possibility inside a dashed boundary, what was said marked with a solid
  point. An outline appears when something is pointed at or selected.
- **Controls appear when they are relevant.** An equation shows its input values when it is selected or pointed at; a
  graph's legend becomes editable when it is selected; a 3D view offers its camera only when selected; the action bar
  appears for a selection and offers what the capability registry says that selection can do.
- **Nothing moves by itself.** What the person placed stays where it is. New things are placed beside what they came
  from, never over anything. Organising is done only when asked, and pinned objects are left alone even then.
- **Motion explains, then stops.** A change spreads through what depends on it as a short ripple, in order of
  distance, along the links it travels; then the canvas is still. Motion follows the person's preference (Full,
  Subtle, Reduced, or the system's), and the system's reduced-motion setting is respected until they choose.

### Instruments

A variable is shown as an instrument chosen to suit it (`instrumentFor` in `lib/new-logos/living.ts`), which the person
can change in words ("give me a dial for the velocity") or in its properties:

| Instrument | Chosen for | What it does |
|---|---|---|
| Number to drag | most quantities | drag sideways to change it (Shift finer, Alt coarser), click to type exactly, arrows, Page Up/Down, Home and End; a drag is one change to undo |
| Dial | angles (by unit, name or label) | a full or part turn, by pointer or keyboard |
| Time scrubber | time, the step of a trace | play, pause, step, speed (¼× to 4×), back to the start; the same player answers "play the simulation" |
| Switch | yes-or-no values | a rocker |
| Lever | when asked | a slider |
| Coordinate pad and vector | two variables together | drag a point; a vector in magnitude and direction when the second is an angle |

In a living equation every input symbol can itself be dragged or tapped (`components/new-logos/primitives/Equation.tsx`).

### Universal manipulation

The capability registry (`lib/new-logos/capabilities.ts`) says what each kind of component can do, alone and with
others, and what dropping one on another would do. The operations (`lib/new-logos/engine/manipulate-commands.ts`) are
ordinary plans of representation operations: placed beside their source, related to it, and undoable.

| Operation | What it does |
|---|---|
| Manipulate | an instrument for any variable; symbols in equations; points on graphs |
| Extract | an equation's variables as instruments (linked), or an independent copy with variables of its own; a curve from a graph |
| Decompose | an equation into its terms; a vector into its components, which stay linked |
| Combine | graphs onto one; vectors into a resultant; two variables onto one pad; equations into a system, solved exactly |
| Overlay | curves, an equation or data on a graph, the originals untouched |
| Freeze | a graph's curves, an equation or a measure as they are now; or the whole model, as a version that keeps every value and is drawn faintly over the live one |
| Compare | two numbers (difference and ratio, live), two graphs (on one), two states (faintly) |
| Link | one variable made to follow another (asks first: the second stops being its own) |
| Isolate | everything else recedes, without removing anything; widen to what is connected |
| Animate | an input becomes a time scrubber and plays |
| Pin | an object is not dragged by accident or moved when organising |

The grammar is the same everywhere: a click selects and reveals what can be done; a double-click (or Enter, or a second
tap on a touch screen) opens it up; a drag moves it, or, over something it can join, shows what letting go would do
and does it; snapping aligns edges with a guide (Alt, or the View menu, turns it off). Dropping is one change to undo.

### Living geometry and 3D

`space` is a primitive of its own (`lib/new-logos/primitives.ts`): solids whose every dimension is an expression over
the shared variables. `lib/new-logos/space.ts` evaluates them, measures them and works out cross-sections; the drawing
(`components/new-logos/primitives/SpaceCanvas.tsx`) reuses the Three.js stack already in the app, is loaded only in the
browser and only while the view is on screen, renders a frame only when something changes, and falls back to the
measures and a description where WebGL is not available.

- "Draw a circle with an adjustable radius": the circle, A = πr² and C = 2πr, the area against the radius; its edge
  can be dragged.
- "Make a sphere with the same radius": a sphere reading the same r, with V = 4/3·πr³ and S = 4πr² as equations. Drag
  the radius anywhere and the circle and the sphere follow together.
- Spheres, cubes, boxes, cylinders, cones, prisms, vectors and surfaces z = f(x, y) from words, each with its volume
  and surface area as living equations.
- "Rotate this function around the x-axis": a solid of revolution whose bounds are variables, its volume the living
  equation V = π∫f(x)² dx (the expression language's `integral(body, t, a, b)`), and its sweep a time scrubber.
- "Slice it horizontally": a plane whose position is a variable; the cross-section is measured, and for the simple
  solids its area is an equation too.
- Freezing the model draws the frozen solids faintly under the live ones.

### Creative exploration

- **Spotlight**: "isolate this", "highlight everything affected by this variable", "widen the focus".
- **Versions drawn faintly**: "freeze this model", "show the previous geometry", "compare with the frozen version".
- **Freehand ink**: "let me draw" gives a pen and an eraser over everything on the plane; marks are kept with the
  layout (within a budget that keeps a layout small enough to save), undone like anything else, and cleared on request.
  The assistant can neither draw nor clear them.
- **Backgrounds, motion and sound**: the View menu (or "use graph paper", "turn off animations", "turn on sounds").
  Sounds are off unless chosen. Preferences belong to the device, not to a workspace.

### Parity between hand and words

Every operation above can be asked for in ordinary words, and compound instructions are read as one plan when every
part is an instruction read here ("Extract the variables from this equation, make them adjustable, plot the
relationship, and preserve the original"). The assistant can ask for the same commands, validated the same way, with
a narrower set: it cannot make versions, link variables, pin, change preferences, play, draw or clear ink.

### Implementation coverage

**Built** means it works, is reachable by hand and in words, and is checked by the tests below. **Partial** means
part of it is built and the rest is said in words or not offered. **Not built** means nothing here does it yet.

| Capability | Status | Notes |
|---|---|---|
| Borderless components, semantic materials | Built | |
| Contextual controls | Built | equations, graphs, 3D views, the action bar |
| Numbers to drag | Built | sensitivity, modifiers, range and step, typed entry, keyboard, touch, one undo per drag |
| Living equations with draggable symbols | Built | |
| Dial, time scrubber, switch, lever, pad, vector | Built | |
| Instrument chosen to suit, overridable | Built | |
| Drag and drop with compatibility and a preview | Built | the preview is a highlighted target and a sentence, not a drawn result |
| Magnetic snapping, can be turned off | Built | |
| Live previews of every operation | Partial | drops and "what would change" preview; other operations apply, then can be undone |
| Shared motion system, ripples along dependencies | Built | |
| Morphing between representations | Partial | a settle and fade when a representation changes; no geometric morph |
| Motion preferences, system reduced motion | Built | |
| Optional sounds, off by default | Built | |
| 3D as a canvas component | Built | |
| Sphere, cube, box, cylinder, cone, prism, vector, point, surface | Built | |
| Planes | Partial | as slicing planes; no command makes a free plane |
| Camera: orbit, zoom, presets, reset | Built | only while the view is selected |
| Dragging a solid's own handles in 3D | Not built | dimensions are changed through their variables |
| Solids of revolution about the x-axis, live volume | Built | |
| About the y-axis | Not built | said in words when asked |
| Slicing with measured cross-sections | Built | sphere, cube, box, cylinder, cone, prism, solid of revolution across its axis; other slices said to be not worked out |
| Vector fields in 3D | Not built | |
| Transformations of solids with the original faint | Partial | through frozen versions and faint solids; no rotate or scale command for solids |
| Exploded views | Not built | |
| Linked 2D and 3D | Built | through shared variables |
| Immersive 3D focus | Partial | Focus enlarges any component; no full-screen 3D mode |
| Simulations with playback | Partial | wherever a model has a time-like variable (projectile, traces, RC charging); chemistry has none |
| Spotlight | Built | |
| Freehand ink | Built | |
| Versions drawn faintly, sandbox by versions | Built | |
| Canvas backgrounds | Built | dots, blank, grid, graph paper, isometric, paper |
| Plain-English parity | Partial | the phrasings in the tests are read here; anything else goes to the assistant, which can only ask for the same commands |
| Extract, decompose, combine, overlay, freeze, compare, link, isolate, animate, pin | Built | |
| Rewind | Built | the existing history and look-back |
| Select, expand (double-click, Enter, second tap), drag, scrub, multi-select | Built | |
| Deterministic updates told apart from the assistant's | Partial | ripples mark the model's updates; the assistant's changes are marked as its own in history and provenance, without an animation of their own |
| Interruptible interaction | Partial | playback pauses, drags cancel; nothing here computes long enough to need interrupting |
| Accessibility | Partial | instruments are keyboard-operable with ARIA roles; 3D views carry a description and their measures; not yet audited with a screen reader |
| Performance | Partial | 3D draws on demand and only on screen; one ripple per burst; not measured on very large workspaces |

### Acceptance

| Test | Where it is checked | Status |
|---|---|---|
| "Show me how kinetic energy changes with mass and velocity" | browser: a living equation, no request to the assistant; dragging v in it changes KE; keyboard and typed entry | Built |
| Living geometry: circle, then a sphere with the same radius | `new-logos-space`; browser: the edge dragged, the sphere's volume following the circle's radius | Built |
| Living equation: extract, manipulate, graph | `new-logos-living` (the compound instruction, end to end) | Built |
| Graph composition: graph dropped on graph, originals intact | `new-logos-living`; browser: the drop previewed, applied, undone | Built |
| Vector decomposition, components linked | `new-logos-living` (8.66 and 5; turned to 90°: 0 and 10) | Built |
| Experimental exploration: freeze a model, change an assumption, compare | `new-logos-living` (the frozen version keeps its values); browser: "was" beside the measure, the frozen curve faint | Built |
| Rotate a function about the x-axis, with its volume | `new-logos-space` (8π for √x on [0, 4]; π/5 for x² on [0, 1]); browser (25.13) | Built |
| A projectile with a dial and playback | browser: the angle a dial, time a scrubber, play and pause, the range following the dial | Built |
| Natural-language parity | `new-logos-living`, `new-logos-space` (every operation from words; the assistant's command makes the same plan) | Partial, as above |
| Reliability | every value checked against formulas worked by hand; undo of drops, ink and pins; reduced motion | Built |
| Performance, accessibility | as in the matrix | Partial |

## Not yet built, deliberately

- **Reusable environments.** A workspace's components and layout are keyed and versioned, so a saved environment
  can become another key, without changing the model. Nothing creates or applies one yet.
- **Layout history beyond the session.** Layout changes are saved with the canvas, but their undo record lasts for
  the page's session. The components' history is persisted in the log.
- **Turns into an objective's own components.** In an objective's space the assistant answers through a conversation
  inside the objective. The objective's own components are changed by the person and by the commands they give.

## Server and storage

The API routes:

| Route | Methods |
|---|---|
| `/api/new-logos/nodes` | GET, POST |
| `/api/new-logos/nodes/:id` | GET (with versions), PATCH (update, move, reorder, archive, restore, accept, reject, reopen, restore-version), DELETE |
| `/api/new-logos/nodes/:id/ops` | POST (a batch of artifact operations, applied to what is stored) |
| `/api/new-logos/media`, `/api/new-logos/media/:id` | POST (an image for a media primitive), GET (the owner's own image) |
| `/api/new-logos/sources`, `/api/new-logos/sources/:id` | GET, POST (the library; a file's record); GET (with its reading), PATCH (rename), DELETE (for good: references too; the original only when nothing else shows it) |
| `/api/new-logos/sources/passages` | POST (what a question draws from sources: outlines and passages, never whole documents) |
| `/api/new-logos/sources/refs`, `/api/new-logos/sources/refs/:id` | POST (a component refers to a source), DELETE (one reference; the source stays) |
| `/api/new-logos/relations` | POST |
| `/api/new-logos/relations/:id` | DELETE |
| `/api/new-logos/context` | GET |
| `/api/new-logos/canvas` | GET, PUT (one canvas's layout, with its groups, or an artifact's camera: compare-and-swap on its version) |
| `/api/new-logos/representations` | GET (a workspace's components and their log, by key `c:…` or `o:…`), POST (the person's batch of operations: compare-and-swap on the version; a stale batch is refused with the current state) |
| `/api/new-logos/representations/undo` | POST (reverse one logged change, itself logged, so it can be redone) |
| `/api/new-logos/represent` | POST (a conversation's turn, represented: gated and metered like a chat turn) |

Every query is scoped with `.eq('user_id', userId)`, and the tables are walled by RLS like every other table.

The tables are `nl_nodes`, `nl_relations`, `nl_node_versions`, `nl_sources`, `nl_source_refs`, `nl_canvases` and
`nl_representations`, in `supabase/schema.sql` (additive only: new tables, nothing altered) and walled in
`supabase/rls.sql`. Deleting an account removes the person's rows from all of them, and the account export includes
each workspace's components (`workspaceRepresentations`).

**To enable organisation on a database, run `supabase/schema.sql`, then `supabase/rls.sql`.** Both are idempotent.
Until then, New Logos lists and continues every conversation, and shows a neutral notice that objectives and the other
node types are not set up yet. The routes answer `{ setup: false }` and write nothing. A database that has the earlier
tables but not `nl_representations` still composes every turn onto the canvas. The picture is kept on the device that
made it, and an objective's space shows its nodes, until the scripts are run again.

The relaunch gate (`lib/takeover.ts`) treats `/new-logos` as part of the app. The gate is off unless switched on.

## Tests

- `test/new-logos.test.mjs` (87 checks), against the in-memory store with the database's rules:
  - the six types share one shape;
  - containment at any depth, with no cycles and no orphans;
  - account isolation;
  - placement without copying, and removal that never touches a conversation;
  - archive-first, never-recursive deletion;
  - decisions accepted only by the accept action;
  - versions and stale-edit refusal;
  - relations;
  - the context package against the existing objective contract;
  - conversation helpers that never drop a column from a save;
  - the relaunch gate.
- `test/new-logos-canvas.test.mjs` (37 checks), the spatial layer:
  - exchanges from messages, with the messages left unchanged;
  - layouts cleaned, placement that never overlaps or moves what is placed;
  - fitting and connectors;
  - an ask from an object meeting the existing Point & Ask contracts.
- `test/new-logos-e2e.test.mjs` (92 checks), through the real routes (the new ones and the existing conversations
  route) with the fake database and fake accounts:
  - before the migration;
  - signed out;
  - one set of conversations in both directions, including concurrent writes that merge and keep the map and draft;
  - placement and context;
  - removal never deleting;
  - another account seeing nothing;
  - canvas layouts: versioned, cleaned, owner-scoped, never touching a conversation;
  - artifact operations: applied to what is stored, concurrent batches both landing, retries skipped, malformed and
    oversized batches refused whole, owner-scoped, archived artifacts unchanged;
  - the picture routes refusing the signed-out, bad ids, and anything that is not an image whatever it claims;
  - sources: one record per file, references that never copy it, passages rather than documents for a question,
    deletion that takes references and nothing else, owner-scoped, and `{ setup: false }` before the migration.
- `test/new-logos-sources.test.mjs` (35 checks), sources:
  - the record, reading status and visible trimming of large readings;
  - one record per file and conversation joins;
  - references and their isolation;
  - what a question draws: outline and relevant passages, as a reading the chat endpoint accepts;
  - deletion;
  - documents already in conversations, uses, citations, mentions, and a component's standing.
- `test/new-logos-primitives.test.mjs` (110 checks), primitives and artifacts:
  - the expression language: precedence, implicit multiplication, errors in words, no way to reach anything but
    numbers;
  - every primitive's checks and limits;
  - shared state in dependency order, with cycles and unknown names said on their equation;
  - tables, plots and live text reading one scope, so a variable change reaches all of them;
  - references;
  - the operation vocabulary, including rename (and refusing a rename that would be captured), clearing by `null`,
    the size limit, exact coalescing, and exact undo of every kind of batch;
  - server application with per-burst versions and a lost race re-applied;
  - what the assistant is told, inside the existing objective and focus contracts.
- `test/new-logos-representation.test.mjs` (80 checks), representations:
  - items and relations checked, with every field cleaned and limited;
  - an interpersonal question represented with what is known kept apart from what is inferred;
  - what the person made left alone by the assistant, and words the person rewrites becoming theirs;
  - merging, revising and reversing exactly, including undo of an undo;
  - the limits of a document, a batch and the log;
  - the interactive model sharing one scope; a factual question kept small;
  - the assistant's answer read leniently (fences, trailing commas, cut-off answers, bare arrays, synonyms).
- `test/new-logos-represent-route.test.mjs` (83 checks), through the real routes with the fake database:
  - signed out, and before the migration. A turn sent with the device's picture is composed without writing
    anything, and its operations give the same picture on the device;
  - a question about quantities answered in words is asked for once more, composed, and the demand-shifters
    composition is checked end to end. A second answer that is no better leaves the first standing, without its echo
    and with its long line moved into detail. An emotional turn is never pushed into a model;
  - a first turn becoming a representation and a record, not a reply; a second turn revising it;
  - the person's own batches, races refused with the current state, and undo;
  - an objective's workspace, and another account seeing nothing;
  - turns made elsewhere, what is pointed at, and documents' passages taken in;
  - answers that cannot be used leaving nothing saved;
  - the same gates as every route that asks a model for the person.
- `test/new-logos-composed.test.mjs` (44 checks), composed and never replied:
  - the echoed question dropped, a further question kept, and the person's own question never touched;
  - lines cut to their first sentence with the rest moved into detail;
  - gaps judged by the shape of the answer, never its subject;
  - a plot and an equation revised in place, never the person's;
  - the device record: turns, the person's changes, undo, redo and restore, storage limits, and the same picture as
    the route's local turn;
  - a composition laid out around its visual;
  - the prompt's contract.
- `test/new-logos-dock.test.mjs` (49 checks), the navigation dock and the outline:
  - the outline read from a workspace: objectives first, nested groups, models as one entry, open questions and
    pinned things at the end, and empty groups left out;
  - searching, flattening, finding an object again, and search across workspaces;
  - regrouping through the engine (cycles refused, undone exactly) and collapsing or expanding every group;
  - every dock phrase read into its command;
  - the assistant kept out of the person's panels;
  - the dock's visibility as a preference.
- `test/new-logos-engine.test.mjs` (95 checks), the operation engine:
  - groups in the layout: nesting, collapse, move whole, ungroup without deleting, and exact inverses;
  - plain English read deterministically, including compound instructions;
  - references: the selection, mentions, names, kinds and "everything related to", with the unclear said so;
  - what each instruction does in a workspace, and confirmation for what is destructive;
  - the same operation however it is asked for (words, a slash command, the action bar, the assistant);
  - slash commands; representations of the same information; placing what is new without moving what is placed.

- `test/new-logos-reasoning.test.mjs` (68 checks): dependency graph, trace, provenance, impact with exact previews,
  reconsider marks (and what never marks), tensions found and suggested, lenses, the new kinds.
- `test/new-logos-spatial.test.mjs` (64 checks): the same through plain English and the engine — lenses, trace,
  impact, selecting by structure, reconsidering, tensions kept and rejected, the assistant's limits.
- `test/new-logos-scenarios.test.mjs` (73 checks): scenarios as deltas, changed independently, compared, brought
  back, discarded and undone; the log as events, moments reconstructed, restored and explored; the plain-English
  scenario and look-back commands, and that the assistant cannot make, bring back or discard versions.
- `test/new-logos-across.test.mjs` (24 checks): the same assumption, figure or kept-in-step component elsewhere; only
  the person's own workspaces; looking changes nothing.
- `test/new-logos-study.test.mjs` (22 checks): conditions, stable even assignment, consent, only kinds of action kept
  (never words), the limits, leaving deletes.
- `test/new-logos-math.test.mjs` (95 checks): the computation engine. It covers:
  - exact and numerical results, each said to be which;
  - simplification, solving and isolation;
  - limits, antiderivatives and integrals, including improper ones;
  - units and dimensions;
  - linear algebra with every row operation shown;
  - distributions and regression;
  - checking work without giving the answer.
- `test/new-logos-models.test.mjs` (89 checks): every living model, built from its plain-English request and checked
  against known values.
  - The tax model is branched into two elasticities.
  - Algorithm traces are stepped.
  - Probability, differential-equation, circuit and accounting models are included.
  - No model uses a reserved name.
  - The computations in plain words, and what the assistant may ask for, are covered too.
- `test/new-logos-practice.test.mjs` (32 checks): problems from a seed; the engine accepts its own answer and no listed
  mistake, for every skill and level. It also covers:
  - diagnosis without the answer;
  - mastery and the level from the attempts;
  - practice going back to an earlier skill when mistakes point there;
  - the workspace flow through the Omnibox;
  - the assistant unable to answer for the student.
- `test/new-logos-living.test.mjs` (69 checks): the living canvas and universal manipulation. It covers:
  - preferences and motion, including the system's reduced motion;
  - numbers moved by hand (steps, modifiers, ends, rounding) and the instrument chosen for each kind of variable;
  - ripples along dependencies, snapping, the box under a point, connections between the same pair bowing apart;
  - the capability registry and what dropping one thing on another offers;
  - every operation through the Omnibox's path, checked by the values it leaves (extract, decompose, combine,
    overlay, freeze, compare, link, isolate, animate, independent copies, organising around what is pinned);
  - a frozen version that keeps its values when the original changes;
  - the compound instruction as one plan, and the assistant's command making the same plan as the person's words;
  - freehand ink (kept, undone, rubbed out and brought back, within its budget) and pinning undone.
- `test/new-logos-space.test.mjs` (74 checks): living geometry and 3D. It covers:
  - the live integral (values, bounds read from the model, the bound name not a variable, written as an integral);
  - the space primitive, kept through a save and described in words;
  - volumes, surface areas and cross-sections against the formulas worked by hand, and what is said instead of
    drawn when a dimension is not usable;
  - the circle, a sphere sharing its radius, solids from words, surfaces, solids of revolution, slicing;
  - computed measures never marked to reconsider when a value changes;
  - parity with the assistant, and frozen versions of a 3D model.

## What comes next (deliberately not built)

- autonomous agents and reasoning orchestration;
- automatic objective breakdown;
- the assistant changing artifact nodes (it builds and revises the model components of a representation, through the
  same validated operations, but an artifact kept as a node is changed only by the person);
- arbitrary code execution inside artifacts (deliberately absent: the expression language is evaluated, never run);
- fine-grained table operations (a table edit replaces its rows or columns as one change, so two people typing in
  different cells of the same table at the same moment keep the later edit);
- semantic retrieval;
- collaboration on nodes.

The node model, relation graph, provenance, versions and context package are built so these can follow without
changing the foundation.
