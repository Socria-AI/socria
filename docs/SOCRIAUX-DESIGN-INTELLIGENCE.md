# SocriaUX — design intelligence, typographic independence and generative discovery

This records three briefs carried out together:

- continuous creative discovery and typographic independence;
- the design intelligence engine;
- spatial creative intelligence and the generative discovery interface.

It covers what was built, what was measured, and what the measurements showed, including where the work did not
reach its goal.

**Read this first: how it was tested.**

- **Claude was not called through the product.** This environment has no `ANTHROPIC_API_KEY`. Every design in this
  report was written by an independent Claude session standing in for the designer. Each session was given only the
  two texts the product would send: the system instructions and the person's message. Those texts were written by
  the product's own request builder (`readDesignRequest`). Each session ran on the model the product's routing chose
  for that request (Sonnet for premium work, Opus for deep work), saw no other benchmark folder, and wrote one answer.
  These sessions are stand-ins, not the product's live calls. They are labelled as such throughout.
- **Rendering and measurement were real.** Every answer was parsed and applied by the product's own code
  (`protocol.parseAnswer`, `apply.applyAnswer`). It was drawn in the product's sandboxed frame (`frame.frameDoc`) in
  headless Chromium with real web fonts, then photographed and measured by the frame's own measure script. That
  script reports the faces that loaded, rectangles, SVG forms, layering, type sizes and treatments.
- **GPT-6 Luna was called live**, through the product's own call path (`askRouted` on the stage's route, its JSON
  schema enforced), for discovery, triage and explore questions, and for precedent analysis.
- **No person reviewed the results.** No human review was available. The judgements below are mine, made from the
  rendered pictures, and are labelled as such.

Statuses used below:

- **Verified**: implemented and checked, with the evidence named.
- **Unverified**: implemented, not yet checked end to end.
- **Partial**: some of what was asked exists.
- **Blocked**: stopped by something outside the code.
- **Not done**: not implemented.

---

## Summary

| | Item | Status |
|---|---|---|
| 1 | Original limitations | Verified (audit) |
| 2 | Architectural findings | Verified (audit) |
| 3 | Knowledge architecture | Verified |
| 4 | Heuristics | Verified: 308 records, model-drafted, not reviewed by a person |
| 5 | History | Verified: 65 records, model-drafted, not reviewed |
| 6 | Typography | Verified: 189 faces with records, 189/189 render |
| 7 | Visual reference sources | Partial: 4 open sources; others not attempted |
| 8 | Ingestion counts | Verified: 191 active precedents, 2 removed |
| 9 | Licensing and provenance | Verified |
| 10 | Contextual retrieval | Verified |
| 11 | Retrieval diversity | Verified; a convergence in the supporting-text offers, found on 20 briefs, is fixed |
| 12 | Creative synthesis | Verified (stand-in designers) |
| 13 | Copying safeguards | Partial: verified in code; no design came close to a precedent, but the threshold was not stress-tested |
| 14 | Humanized questioning | Verified (live Luna) |
| 15 | Continuous discovery | Verified in code and live; interface choice is weak (see 14, 27) |
| 16 | Visual evaluation | Verified (stand-in look passes) |
| 17 | Typography selection | Partial: the designer's own face habits are measured and marked, and the marked faces fell from 7 uses to 1 in ten designs; a monospace for small supporting words persists (6 of 10) |
| 18 | Rendered outputs | Verified: 78 distinct designs, 4 look revisions and 1 refinement rendered |
| 19 | Before and after | Verified, pictures below |
| 20 | Same-prompt diversity | Verified: memory produces new ideas; without it, ideas converge (2 briefs; then 8 of 10 in two further independent runs) |
| 21 | Ablation | Verified on 5 briefs (small sample), plus a 20-brief comparison with the previous engine and the Socria redesign |
| 22 | Human review | Blocked: no reviewers |
| 23 | Regression | Verified: full suite, typecheck, build |
| 24 | Cost and latency | Verified |
| 25 | Files | Listed |
| 26 | Dependencies | None added |
| 27 | Limitations | Listed |
| 28 | Blocked | Live Claude; human review; keyed sources |
| 29 | Future expansion | Listed |

**The one-paragraph answer.** SocriaUX now has a real, populated and validated design library: 308 principles, 65
history entries, 189 typeface records, 191 lawful precedents, 30 paired comparisons and 14 medium profiles. It is
retrieved per request, with budgets, diversity and safeguards. The designer's instructions lost the specific causes of
convergence found in the audit. Discovery and continuous questioning run on Luna and are grounded in the artboard as
rendered.

Measured against the previous engine on the same briefs, the new system:

- makes visibly more developed work, with no flat rectangle compositions;
- uses more typographic traditions and fewer of the faces generated design converges on;
- separates defects from preferences when it judges its own work.

It does **not** stop the designer converging on the same core idea for the same brief. Every configuration drew the
same concept for a given brief: a compass-rose sea chart, a serpentine flight path, an heirloom-corn cob, growing
letters, an M ruled off with an accountant's double line. Two further independent runs of ten briefs agreed on the
core idea for eight of them. What reliably produced a different idea for a repeated brief is memory: the recent-use
ledger, which now remembers the ideas the person has already been given. That result held on both briefs tested.

The designer also has typeface habits of its own, now measured across 78 rendered designs: IBM Plex Mono, Archivo
and Anton were each drawn in 13–18% of them without ever having been offered. Their records now say so, and the
designer's library list marks them; on a re-run of ten briefs their use fell from 7 to 1. The habit underneath —
setting small supporting words in a monospace — persists (6 of 10) and moved to other monospaces. Luna asks good,
grounded questions but chooses word bubbles far more often than the visual primitives the interface now supports.

---

## 1. Original design intelligence limitations — Verified (audit)

Found in the code before this work (commit `0d081f6`):

- **The designer's instructions carried causes of convergence**, each written as general advice:
  - "Pair at most two" faces;
  - a worked example that named one face (Anton), which primed it;
  - "Typography is the main instrument";
  - "one focal point";
  - a list of things to avoid, with no alternatives;
  - look-pass triggers ("crowding", "timid scale", "an element that does nothing") that pushed every revision the
    same way.
- **The face list in the instructions gave some faces standing descriptions.** Inter's, for example, made it everyone's
  safe choice.
- **Discovery's type aid forced pairs.** Every lettering option had to be a display face plus a body face, so a
  single-family system could not be offered.
- **Fallbacks defaulted to Inter.** The fallback font stacks in the spatial brief and the aid picker named Inter.
- **The website engine's fallbacks are fixed.** The legacy website engine falls back to `DEFAULT_DISPLAY = 'Fraunces'`
  and `DEFAULT_BODY = 'Inter'`. This remains, and its names are limited to the library.
- **45 library faces were requested without their variable axes**, so their range was unusable.
- **There was no design knowledge beyond a 40-line principle list** (`lib/ux-v0/knowledge.ts`), and it contained
  universal rules: "Give each screen one focal point" and "Prefer asymmetric balance to centring".
- **There was no reference library.** There was no precedent ingestion, no rights handling, and no measure of a
  sheet's development beyond its text.

## 2. Existing architectural findings — Verified (audit)

These parts existed and were kept:

- **Requests.** The design request builder (`lib/ux-v0/design/request.ts`) is shared by the route and the benchmarks.
- **The designer.** The designer writes HTML artboards in a tagged protocol into a sandboxed frame.
- **Measurement.** The frame measures what it draws.
- **Model routing.** Luna asks the questions (`QUESTION_STAGES`). Claude Sonnet designs at premium and economy tiers,
  and Opus takes deep work.
- **Discovery.** The spatial brief plans considerations under a strict JSON schema, with a reader fallback.
- **Project memory.** Each project has a pin system, kept faces and colours, and a list of what was turned down.

The new layer sits inside these. No service was added, and no stage was replaced.

## 3. Implemented knowledge architecture — Verified

`lib/ux-v0/knowledge/` is server-only. The browser bundle never holds the library.

| Part | What it does |
|---|---|
| `schema.ts` | Record types and validators: heuristic, history, typeface, precedent with its analysis, comparison, medium profile, and provenance (`source`, `practice` or `interpretation`). Refuses template placeholders, universal "always/must" rules, records without where they are wrong, precedents without rights evidence, and analyses that claim intent or verification. |
| `data/*.json` | The records (section 4 onwards). `index.ts` is generated by `scripts/knowledge/build-index.mjs`. |
| `store.ts` | Loads and validates once, indexes every record (stemmed terms and word pairs, British and American spellings joined, comparatives such as "louder" normalised), and keeps facets for diversity. Faces are joined to their Google Fonts source record and the render audit. |
| `retrieve.ts` | Reads the problem a request poses (medium, scope, richness, history, writing systems, required faces, rejected words) and chooses records within a budget per purpose (`write`, `look`, `review`, `explore`). |
| `context.ts` | Writes what each model is told: the designer's knowledge section, the look's and review's judging criteria, and the creative director's notes and cards. |
| `for-design.ts` | One call for the design route and the benchmark, so both ask exactly the same thing. |

`scripts/knowledge/` holds the tooling:

- `validate.mjs`: per file or the whole set, with a near-duplicate check.
- `build-index.mjs`
- `font-metadata.mjs`: Google Fonts source records.
- `font-audit.mjs`: renders every face in Chromium with native-script samples.
- `fonts-upgrade.mjs`
- `ingest.mjs`: plan, search, refresh, remove and audit precedents.

Authoring rules are in `docs/knowledge/AUTHORING.md`.

**How it reaches the models:**

| Path | What it receives |
|---|---|
| The designer (`readDesignRequest` → `knowledgeFor`) | A knowledge section, about 2,000–2,500 tokens: the medium; 7 principles, each with where it is wrong and how it fails; up to 3 precedents taught as lessons; history as principle; and faces grouped by why they are offered. |
| The look and review | The brief's own criteria, and the measured development signs. |
| Luna (studio questions, explore) | Short notes, works it may show by id, and faces worth showing. |

Exact property changes skip retrieval entirely. Economy-tier exact edits retrieve nothing.

## 4. Number and quality of actual heuristics — Verified (308 records)

By domain:

| Domain | Records |
|---|---|
| medium | 43 |
| composition | 42 |
| colour | 37 |
| typography | 34 |
| graphic language | 29 |
| richness | 27 |
| type selection | 26 |
| structure | 24 |
| evaluation | 18 |
| art direction | 16 |
| imagery | 12 |
| **Total** | **308** |

Every record has:

- a principle and why it matters;
- when it is useful and when it is inappropriate;
- described examples;
- per-medium applications;
- failure modes, exceptions and related records.

Composition, for example, covers formal, informal and asymmetrical balance as distinct ideas. It also has interaction
records, such as "asymmetry alone does not make a composition interesting" and "contrasts cancel when everything
differs".

**On quality, honestly:**

- **Authorship.** All 308 records were drafted by Claude sessions and are labelled *not yet reviewed by a person*.
- **Provenance.** 276 records are `practice` and 32 are `source`, citing standard works such as Bringhurst, Ruder,
  Hochuli, Müller-Brockmann and Arnheim.
- **Confidence.** 226 are high and 82 are medium.
- **Validation.** The validator refuses universal rules, empty "inappropriate when" fields and near-duplicates. It
  cannot check facts.
- **Flagged for review.** The authoring agents flagged named works and dates they were least sure of. Their reports
  are summarised in the commit history, and these are the first things a reviewer should read.

This is a populated library of reasoning, not a body of verified scholarship.

## 5. Historical knowledge coverage — Verified (65 records)

- **Western traditions (37).** From the medieval manuscript to generative design, including:
  - the 19th-century commercial press;
  - Arts and Crafts;
  - Art Nouveau, Jugendstil and the Secession;
  - Plakatstil, Futurism, Dada, Constructivism, Suprematism and De Stijl;
  - the Bauhaus and the New Typography;
  - Art Deco and Swiss modernism;
  - the New York School and Polish posters;
  - psychedelic posters, Push Pin, postmodernism and New Wave;
  - punk, Memphis, Cranbrook/Ray Gun and Emigre;
  - early web, web brutalism and interface design;
  - title design.
- **World traditions (28).**
  - East Asia: Edo woodblock print culture, Japanese modernism, Shanghai calendar posters, Chinese calligraphy and
    seal carving, nianhua, Hangul typography.
  - South Asia: Indian post-independence modernism, hand-painted film posters, bazaar chromolithography, truck art.
  - Southeast Asia: Thai film posters, batik, jeepney vernacular.
  - Africa: Ghanaian movie posters, Adinkra, wax print, Drum magazine, Ethiopic script.
  - Middle East and North Africa: Arabic calligraphy, Islamic geometric pattern, Arabic type mechanisation, Iranian
    modernism.
  - Latin America: Taller de Gráfica Popular, Mexico 68, Cuban posters, Brazilian concrete poetry, chicha posters.
  - Indigenous visual protocols. This record deliberately describes no motifs; it teaches protocols and cautions
    against extraction.
- **By region.** Europe 23, North America 9, global 6, East Asia 6, Africa 5, Latin America 5, South Asia 4,
  Middle East 4, Southeast Asia 3.
- **Provenance.** 56 records cite sources, 4 are `practice` and 5 are `interpretation`. Where Meggs barely covers a
  topic, I removed it as a source rather than leave a weak citation:
  - relabelled `practice`: early web, web brutalism, interface design, independent publishing;
  - relabelled `interpretation`: Ghanaian posters, chicha, jeepneys, Ethiopic, Thai posters.

Every entry is written as principles to learn, never as a costume, and carries cautions.

## 6. Typography knowledge coverage — Verified (189 faces)

- **Facts from source.** Every face in the graphics library (189; 74 of them also load on websites) has a source
  record from Google Fonts' own metadata (`font-sources.json`): designers, licence, subsets, axes and styles.
- **An interpretive reading.** Each face also has a reading, labelled as interpretation (`typefaces-a.json` 95,
  `typefaces-b.json` 94). It covers tradition, construction, anatomy, voice, what it evokes, roles, sizes, structural
  pairing behaviour, cautions and writing systems.
- **Measured, not assumed.** Readings for the second half were checked against the font files themselves: x-height,
  width, figure styles, OpenType features and glyph coverage.
- **Render audit: 189/189.** Every face loaded and drew as itself in Chromium, using native-script samples for
  Arabic, Devanagari, CJK, Hebrew and Thai faces.
- **Axes restored.** The 38 website faces whose axes were not being requested now are, and 45 new faces were added.
- **Ubiquity is knowledge, not a ban.** Inter, Geist, Space Grotesk, DM Sans, Sora, Manrope and Plus Jakarta Sans
  are among 13 rated `ubiquitous`. Sora, Manrope and Plus Jakarta Sans were raised from `common` because you named all
  seven. IBM Plex Mono, Archivo and Anton were raised later on measured evidence: they are the faces the designer
  drew most often without being offered (section 17). The remaining ratings are judgement:
  - 66 common;
  - 99 uncommon;
  - 11 rare.

## 7. Visual reference sources — Partial

Used, each with its own rights field read item by item:

| Source | Rights evidence read |
|---|---|
| The Metropolitan Museum of Art | Open Access API v1.1, `isPublicDomain` |
| The Art Institute of Chicago | `is_public_domain` |
| Library of Congress | `rights_advisory` "No known restrictions" |
| Wikimedia Commons | `LicenseShortName`: public domain, CC0, CC BY or CC BY-SA, with attribution kept |

Not attempted:

- Cooper Hewitt, the Smithsonian and Europeana need API keys this session does not have.
- NYPL, Letterform Archive and the Internet Archive need per-collection rights review I did not do.

Design-school collections were not touched. Behance, Dribbble and similar sources were deliberately excluded.

## 8. Actual reference ingestion counts — Verified

**191 active precedents, and 2 removed with a recorded reason** (off-target furniture returned by a search for
Japanese family crests). They came from three planned passes (`scripts/knowledge/precedent-plan*.json`). The second
and third passes targeted the gaps the audit showed.

| | Distribution |
|---|---|
| Institution | Met 82, Library of Congress 57, Art Institute of Chicago 49, Commons 3 |
| Region | Europe 66, North America 44, East Asia 40, Middle East 14, Latin America 8, Africa 7, Southeast Asia 6, South Asia 5, global 1 |
| Century | 19th 69, 20th 47, 18th 24, 17th 18, 16th 12, earlier 13, undated 7 |
| Complexity (Luna's reading) | dense 94, moderate 93, **sparse 4** |
| Category | poster 47, pattern 24, book 21, calligraphy 18, print 18, mark 11, lettering 9, data visualisation 8, others 35 |
| Rights | CC0 131, no known restrictions 57, public domain 3 |

**The skew, stated plainly:**

- **Open collections are mostly pre-1930.** The library is old: 69 works are 19th-century and almost none are
  contemporary.
- **It leans towards dense work.** Only 4 works are read as sparse, even after a pass aimed at restraint (Zen
  calligraphy, WPA posters, Hiroshige snow scenes). Luna reads most restrained work as "moderate".
- **It is still Europe- and North-America-heavy (58%).** Africa, South Asia and Southeast Asia have 5–7 works each.

**Categories come from the search, not the work.** Each search assigns its category; the source's own classification
is stored beside it. Analysis cost: about $0.015 of Luna per plan.

## 9. Reference licensing and provenance handling — Verified

- **Rights evidence.** Every precedent stores its own evidence: the field, its value, and the source URL. A
  precedent without it is refused by the schema.
- **Images are never stored.** Only the link to the image is kept. The pixels are fetched once, in memory, to compute
  a difference hash (the same dHash the workspace computes) for de-duplication and closeness checks.
- **Analysis is labelled.** Luna's vision analysis of each work is stored as `interpretation` with
  `verified: false`. It separates what is visible from interpretation, and the schema refuses claims about the
  designer's intent.
- **Removals keep a record.** `ingest.mjs remove <id> --reason` marks a precedent removed. Its record stays for the
  audit, and it is never retrieved again.
- **Ingestion is polite.** It pauses between requests and reads only open APIs. Nothing behind access controls was
  touched.
- **External text is data.** Titles and analyses are treated as untrusted text: clipped, stripped of control
  characters, and never executed.

## 10. Contextual retrieval implementation — Verified

`readProblem` reads the request in code. It works out:

- **The medium**, from the format and the words (14 profiles).
- **The scope**:
  - property: no retrieval;
  - light: two principles, no precedents;
  - critique;
  - design.
- **Richness** (rich, restrained or open), and whether **history** is in play.
- **Writing systems**, from the text. Han characters beside kana are Japanese text and beside hangul Korean; a face
  is judged by that language's own subset.
- **Required faces.** Kept, approved or chosen by the person, and offered first.
- **What the person turns away from.** In "not … another AI startup", "startup" still retrieves knowledge about
  generic design, but it counts *against* any face that answers it.

Scoring is BM25 over stemmed terms and word pairs, with medium and domain weighting. A first design down-weights
critique-only principles, and a look or review favours them. Each list has a relevance floor, so nothing weakly
related is added to fill a budget.

Three retrieval bugs were found by reading what the designer was actually sent, and all are fixed and tested:

- **The library was searched on SocriaUX's own instructions.** The brief handed to the designer contains its
  handoff note ("write short stand-in words … dates, places, prices, names of people"), and retrieval matched on
  it. That is why calligraphy and blackletter faces were offered for a drone-software poster.
  `briefSubject` (beside `designBriefOf`) now strips our wording before retrieval.
- **Faces matched by name and by format words.** "SALT" pulled in Rock Salt, "wet earth" pulled in Rubik Wet Paint,
  and "cover"/"magazine" pulled one Art Deco face into unrelated briefs. Faces are now matched on their character
  labels only: tradition, voice, what they evoke, and tags.
- **The stock first request was searched as if the person had said it.** A first design is sent with the
  workspace's own request ("Make the first design from the brief"). Retrieval read its words alongside the brief's.
  It is now left out of the query (`request.ts`, `ownWords`), so only the person's words and the brief's subject
  are searched.

## 11. Retrieval diversity mechanisms — Verified

- **Maximal marginal relevance over facets.** Principles by domain; precedents by institution, category, region,
  century, creator and complexity; history by region and century.
- **Faces offered for the brief's different words.** Faces are grouped by why they are offered:
  - **brief**: pointed to by its words;
  - **text**: can set its supporting words;
  - **range**: other traditions, labelled as such, and only when the brief points at almost nothing.

  At most three faces answer the same word. A "techno" brief is no longer offered seven techno faces.

  **A convergence found on 20 briefs, and fixed.** The 20-brief run showed that the faces offered "to set its
  supporting words" came from a fallback whenever the brief's words pointed at none: Chivo was offered for 15 of 20
  briefs, Bodoni Moda for 14, Xanh Mono for 13 — a favourite list by another name. Those faces are now offered only
  for a reason: the brief's own words point to them, or they share a distinctive trait (tradition, period,
  construction) with one of the faces the brief was offered. Kinship is measured against the single closest offered
  face, not summed over all of them (summed, a face loosely like several won everywhere). A face's own weight — how
  common it is in generated design, its writing system, what the person turned away from, recent use — now holds in
  kinship too; before, a shared label let Space Grotesk back in at full weight. On the same 20 briefs: 103 distinct
  faces in 186 slots, and no face offered for more than 6 (Libre Bodoni, Baskervville). A test holds this across
  twelve unlike briefs, and checks that the faces common in generated design are offered for supporting words no more
  often than their share of the library.
- **The recent-use ledger** (`seen.ts`, kept in the browser).
  - Faces actually set, and precedents and principles offered, are down-weighted in later retrieval.
  - New: the designer's own first sentence describing what it made is kept as an *idea*. A later request is told
    the person's recent ideas and asked for a different one unless they want the same. This is the mechanism that
    worked in section 20.

## 12. Creative synthesis integration — Verified (stand-in designers)

The designer's message includes the knowledge section, framed as "reasoning to weigh, never a layout to copy or a
rule to obey". Each principle states where it is wrong.

Decisions made in discovery reach the designer exactly:

- approved faces are *required*;
- approved colours are pinned and must appear;
- liked references carry their liked aspects;
- slider settings, studies, motifs and textures are written in the brief as decisions, separate from suggestions.

Discovery acceptance (section 15) confirmed exact faces and colours in the brief handed over.

## 13. Reference-copying safeguards — Partial

- **Taught as lessons only.** Precedents reach the designer as the relationships they teach. The text forbids
  reproducing their composition, geometry, imagery, marks or words, and the designer never receives a precedent's
  image.
- **A closeness check.** After each design, the workspace compares every artboard's difference hash with the
  precedents it was shown and with the person's own references. It warns when one is too close.
- **References carry qualities only.** References liked in discovery are written as "carry that quality over;
  never its composition, imagery or marks".
- **Not stress-tested.** No benchmark design came close to its precedents. Their structures were visibly unrelated
  (pictures in section 19). But I did not deliberately try to provoke copying to test the threshold.

## 14. Humanized questioning improvements — Verified (live Luna)

**The eight questioning prompts.** These ran against a real rendered design: the previous engine's Kestrel poster.
They went through the product's own triage path, with the picture, what was measured, the faces it was set in and its
elements. Two runs, 18 calls, $0.015 in total, about 3 s each (`test/browser/ux-v0/questioning-bench.mjs`; reports in
`test/.bench/questioning/`).

Every question was plain, short and pointed at the sheet:

- "Is it the repeated back-and-forth path, the frame around it, or the overall layout?" — for *I don't like how
  boxy it looks.*
- "Is it the headline or the smaller technical text that feels like an AI default?" — for *The font looks like
  something AI always uses.*
- "Should the poster feel more expensive through restraint, or through more crafted detail in the flight diagram?"
  — for *I want it to feel more expensive.*
- "What feels furthest from Kestrel here: the headline, the flight-path graphic, or the overall poster style?" — for
  *I don't know what I want, but this isn't it.*

Each option carries a precise direction for the designer, which is applied if the person picks it. A best direction
is always written for when they would rather it decided.

"I want something historical but still futuristic" was first not recognised as a feeling. Wishes held in tension
("but still", "yet") now go to triage.

**What did not work:**

- **Bubbles every time.** In 18 of 18 triage and explore calls, Luna chose word bubbles (19 of 19 with the Socria
  refinement's triage, section 21). That includes after I removed
  the instruction that funnelled it there ("one question whose options are those readings"). For "the font looks AI",
  a type specimen would answer better. Visual primitives on a rendered design remain unused in practice.

## 15. Continuous discovery improvements — Verified in code and live; interface choice weak

**Discovery acceptance.** I ran 17 scenarios through the spatial brief with live Luna, three times
(`discover-bench.mjs --live`; the second and third runs included the library knowledge the route adds). The counted
calls in the three runs were 85, for $0.089, with a median of about 2.6 s. The first run was interrupted by a bench
bug and resumed, so its earlier calls are not in that count.

Confirmed:

- **Different prompts get different interfaces.** Mood sets for atmosphere, palettes when colour is open, real type
  specimens when lettering carries the work, words when only the person knows, and nothing when the brief is enough
  (the detailed brutalist poster was made at once).
- **Exact decisions are carried.** A face picked with words ("I like this one, but heavier and less delicate") reached
  the designer as exactly those faces plus the person's words. Approved colours were carried as hex values that must
  appear.
- **Mind changes are applied without starting over.** "Actually, make it sophisticated and editorial instead"
  replaced the earlier reading.
- **No subject was asked twice.**

Weak: over the last two runs, 63 considerations were shown:

| Interface | Times chosen |
|---|---|
| text | 30 |
| choice | 12 |
| moods | 11 |
| palettes | 4 |
| type | 4 |
| motifs | 1 |
| references | 1 |
| slider, studies, swatches, multi, textures | 0 |

That held even for "somewhere between minimal and lush", where a slider is the obvious control. I found and removed
one cause: the discovery instructions' only worked examples were "three bubbles", "pictures" and "real specimens".
They are replaced by a neutral mapping from the kind of question to the interface. After that change, references
appeared once and words became less dominant, but sliders and studies still never appeared. The primitives are
implemented, validated and drawn. Luna rarely picks them.

**After a design is made:**

- **Explore and triage.** The workspace asks at most two questions about the rendered artboard, or none, and never
  blocks.
- **Translation.** An answer in words is translated into a direction.
- **Scoped memory.** A lasting preference is kept at its scope (this project, the person, their organisation), never
  widened into a rule.
- **No second visual step.** There is no follow-up step from a word answer to a visual one (for example, words
  followed by type specimens).

## 16. Visual evaluation changes — Verified (stand-in look passes)

The look and the review now judge by the brief's own criteria for its medium (from the medium profile), plus measured
signs of under-development: plain rectangle cover, too few elements, little scale range, no layering. The signs come
with the explicit reminder that "a deliberately simple design can be right". There are no numeric detail targets.

In the benchmark, the full system's look pass ran on four designs:

- three were judged sound and left alone;
- on "LOUDER", it found a real defect (the closing *fff* ran past the margin onto the R) and fixed only that.

## 17. Typography selection improvements — Partial

**What changed:**

- **Names only in the instructions.** The designer's instructions list every face by name, alphabetically within its
  kind, with no standing descriptions. "Pair at most two" and the Anton example are gone.
- **Candidates explained per request.** Each request names faces for what their letters do, grouped by why they are
  offered (section 11).
- **Single-family systems.** Discovery's type options can now be one face worked hard.
- **Required faces are exact.**

**What was measured.** Faces actually rendered on the four shared briefs, as recorded by the frame from
`document.fonts` (common/ubiquitous as the records rated them when these were drawn; three faces were relabelled
since, below):

| Config | Distinct faces / uses | Uses of common faces | Traditions |
|---|---|---|---|
| A (previous engine) | 8/8 (5 designs) | 4 | 5 |
| P (new prompt only) | 9/9 | 6 | 5 |
| E (full) | 7/9 | **3** | **6** |

**Per brief:**

- **Drone software (b07).** IBM Plex Mono with Archivo in all six configurations, including the full system.
- **Maps exhibition (b02).** IM Fell types in five of six.
- **"LOUDER" (b18).** Anton in four of six; the full system and precedents-only did not use it.
- **Oaxaca restaurant (b12).** Fraunces in four of six; the full system used three of its suggested faces instead.
- **Repeat runs of the full system with no memory** switched to its suggested faces (Saira, Saira Stencil One, Azeret
  Mono, IBM Plex Serif; Libre Caslon Text, DM Mono, Besley).
- **Ubiquitous faces.** Under the ratings of the time, no configuration set a face rated ubiquitous on these briefs.
  The measurement below showed why that was the wrong reassurance: the designer's real habits were faces then rated
  only "common".

**The designer's own habits, measured.** `intelligence-bench.mjs habits` reads every design rendered in every run
(78 distinct designs; an answer reused by two runs counts once) and counts, for each face, how often it was drawn
without having been offered for that brief:

| Face | Designs | Drawn without being offered | Share of all designs |
|---|---|---|---|
| IBM Plex Mono | 14 | 14 | 18% |
| Archivo | 14 | 14 | 18% |
| Anton | 10 | 10 | 13% |
| Fraunces | 7 | 7 | 9% |
| Space Mono | 10 | 6 | 8% |
| DM Mono | 6 | 6 | 8% |

The full table is `docs/design-intelligence/habits.md`. These habits are the model's, not the library's: the previous
engine, with no library, drew the same three (Anton ×3, IBM Plex Mono ×2, Archivo ×2 in its ten 20-brief designs).

**What changed, from that evidence:**

- **The records.** A face drawn unoffered in at least a tenth of the designs is a default, not a choice. IBM Plex
  Mono, Archivo and Anton are now rated ubiquitous, and their first caution — the one a request shows — says they
  are the faces SocriaUX's own designer reached for most often when nothing pointed to them. For the other
  ubiquitous faces (Manrope, Sora, Bebas Neue), the caution about being common now comes first too; before, the
  request showed "no italic".
- **The library list marks them.** The designer's instructions list every face by name. Faces the records rate
  ubiquitous are now marked `[c]`: "among the faces generated design reaches for most, this designer included —
  right when this brief calls for it, never because it came to mind first". They are marked, never withheld. The list
  is generated from the records (`scripts/knowledge/build-index.mjs` writes `data/common-faces.ts`, small enough for
  the instructions, which also reach the browser), and a test fails if it drifts from them.

**What it did.** The same ten briefs, three independent runs (Sonnet stand-ins):

| Run | Monospace for words | `[c]` faces drawn | Faces from the offered list | Distinct faces | Repeated |
|---|---|---|---|---|---|
| First (fallback text faces) | 9/10 | 4 | 15/25 | 17 | Space Mono 5 |
| After the retrieval fix | 7/10 | 7 | 12/23 | 17 | IBM Plex Mono 4 |
| After the marks | **6/10** | **1** | **15/25** | **19** | Anybody 4 |

![Ten briefs before and after the marks](design-intelligence/faces-marked-1.jpg)

![Ten briefs before and after the marks, continued](design-intelligence/faces-marked-2.jpg)

- **The marked faces nearly stopped appearing unasked:** 7 uses to 1. Nothing looked worse in the pictures.
- **The habit underneath did not move much.** Setting small supporting words — dates, captions, labels — in a
  monospace fell only from 9 to 6 of 10, and moved to unmarked monospaces (Space Mono, DM Mono, Xanh Mono).
  Marking more faces would chase it from face to face. It is a habit of role, not of a face, and a name list cannot
  reach it (section 27).
- **The fix to the offers alone changed little in the designs.** When nothing it was offered could set a date, the
  designer brought its own monospace from outside the list (IBM Plex Mono, 4 of 10).

## 18. Actual rendered outputs — Verified

**78 distinct designs, 4 look-pass revisions and 1 refinement were rendered and measured.** A design that two runs
share for the same brief counts once. Everything is under `test/.bench/ibench/`: answers, documents, PNGs and
metrics.

- **Ablation:** 30 designs, six configurations × five briefs.
- **Repeat runs** (the same brief again, with and without memory): 6.
- **The 20-brief comparison:** 20 more — 5 by the previous engine and 15 by the whole system. The previous engine ran
  on ten of the briefs; five of each configuration's designs are the ablation's, reused.
- **Two further runs of ten briefs** (after the retrieval fix, then with the marks; section 17): 20.
- **The Socria brand redesign:** 2 designs (section 21) and 1 refinement through the creative director's question.
- **Look-pass revisions:** 4.
- **Discovery and questioning traces:** Luna's own answers.

Contact sheets are in `docs/design-intelligence/`. No answer failed to parse or apply, and every face drew as itself:
no fallbacks.

## 19. Before-and-after visual comparisons — Verified

One sheet per brief, with columns A, P, B, C, D, E: `docs/design-intelligence/ablation-b02.jpg`, `-b07`, `-b12`,
`-b18` and `-b19`.

![Kestrel launch poster across six configurations](design-intelligence/ablation-b07.jpg)

![Casa Tlali poster across six configurations](design-intelligence/ablation-b12.jpg)

What I see, as a designer looking at the pictures (not a human panel):

- **The concept is the same in every column.** Each brief gets one core idea whatever the configuration.
- **The previous engine is already capable.** Its map poster is well developed. But it covers more of the sheet with
  plain rectangles (measured cover 0.27, against 0–0.13 for the rest), uses fewer treatments, and has the narrowest
  type range.
- **P to E are more worked.** The configurations from P onwards add annotation layers, seals, illustrated objects,
  ruler ticks and corridor shading, and they use more type sizes.
- **The full system shows the clearest typographic departures.** On "LOUDER" it builds a grotesque crescendo against
  Didone dynamics markings. On the restaurant it pairs a vertical stencil name, an illustrated heirloom cob and a seal.

## 20. Same-prompt diversity results — Verified (2 briefs; then 10 briefs, twice)

The two most convergent briefs, each requested a second time.

![The Kestrel brief twice](design-intelligence/same-brief-b07.jpg)

![The Ink and Empire brief twice](design-intelligence/same-brief-b02.jpg)

| Run | Kestrel (b07) | Ink and Empire (b02) |
|---|---|---|
| A, run 1 | "Hold the line." + serpentine coverage path | sea chart, central compass rose, checkered border |
| A, run 2 (independent) | the same idea again, near-identical faces | the same idea again |
| E, run 1 | the same idea as A, more developed | the same idea as A, more developed |
| E, run 2, no memory | **the same idea**, new faces from its suggestions | **the same idea**, IM Fell again |
| E, run 2, with the ledger | **a new idea:** a turbulent gust field with one calm disc of true rows and a hold point; "The wind moves. The drone holds." | **a new idea:** a printer's proof, one invented coast pulled four times, each in a different ink and technique |

**A larger check.** The two further runs of ten briefs in section 17 are independent runs of the same briefs (they
differ only in the face marks). They agreed on the core idea for 8 of the 10: the architecture quarterly as a stair
drawn in section, the techno night as the depot's overhead wires, the bank as "one more door", the fashion label's
sail, the literary journal's lantern, the ecology journal's transect, the film festival's lighthouse beam as a
projector beam, the museum's paperclip. They differed on two: the heatstroke poster (a thermometer, then a sheet that
cools as you read down) and, in part, the travel cover (a weather map, then a contour map standing in for the
photograph).

**The conclusion.** For an identical brief, both engines converge on one concept when they run independently. The
knowledge layer varies typography and finish, not the idea. The idea ledger, which tells the designer what this
person was already given, produced a genuinely different concept, composition and type on both briefs. It does so
by remembering, not by chance. It is deterministic given the memory: no randomness was added.

## 21. Ablation testing results — Verified on 5 briefs (small sample), with a 20-brief comparison

**The configurations:**

| Config | What it receives |
|---|---|
| A | Previous engine (commit `0d081f6`), no knowledge |
| P | New instructions, no knowledge (added to separate the prompt fix from the library) |
| B | Principles, comparisons and medium profiles only |
| C | Precedents only |
| D | Principles and precedents |
| E | Everything (faces, history), plus the contextual look pass |

**The briefs:**

- b02: maps exhibition;
- b07: drone software, "not another AI startup";
- b12: Oaxaca family restaurant;
- b18: the single word LOUDER;
- b19: a minimal identity for an accounting firm, "keep it very simple".

Means over the four shared posters, from the frame's own measurements:

| | A | P | B | C | D | E |
|---|---|---|---|---|---|---|
| Plain-rectangle cover | 0.27* | 0.02 | 0 | 0 | 0.13 | 0 |
| SVG forms | 17.4* | 22.8 | 35.0 | 27.8 | 28.5 | 29.3 |
| Small elements | 20.6* | 30.5 | 19.8 | 24.8 | 22.8 | 27.3 |
| Type sizes | 5.2* | 7.8 | 8.3 | 8.3 | 6.3 | 6.8 |
| Treatments (patterns, filters, masks, gradients, blends) | 1.8* | 5.0 | 4.3 | 4.5 | 5.3 | 4.3 |
| Typographic traditions | 5* | 5 | 4 | 5 | 4 | 6 |
| Uses of common faces | 4* | 6 | 6 | 7 | 7 | 3 |
| Mean structural distance between briefs (dHash) | 31.8* | 34.8 | 34.0 | 34.2 | 32.7 | 35.2 |

\* A's figures include its fifth design (the identity). The other columns are the four posters. Structural distance
measures how different the briefs' designs are from one another, so higher means less convergent across briefs.

**Reading it with the sample size in mind:**

- **The new instructions alone (P) account for most of the gain** in development and the loss of flat rectangles.
  Removing the causes of convergence from the prompt mattered more than adding knowledge.
- **The library's clearest measured effect is on typography.** E sets fewer common faces and more traditions, and it
  was the only configuration to break the Anton and Fraunces habits on both briefs where they appeared.
- **Principles alone (B) or precedents alone (C)** gave no consistent advantage over P on these numbers.
- **The minimal identity (b19)** is the brief that tests restraint, and every configuration kept it. All six drew
  the same idea — an M ruled off with the double line an accountant draws under a final total — in one or two inks,
  with no added decoration. The new emphasis on development did not make a brief that asked for simplicity busy.
  The full system set its wordmark in Fragment Mono capitals; the others in Public Sans, Archivo or Libre Franklin.
  `docs/design-intelligence/ablation-b19.jpg`.
- **Too small to separate B, C and D.** Five briefs with one run each cannot statistically separate those three.
  Treat their columns as indicative only.

**The 20-brief comparison.** The previous engine ran ten of the twenty briefs; the whole system ran all twenty
(the identities, such as the fragrance identity for Vetiver Nocturne, at the deep tier on Opus). On the ten briefs both ran:

| | Previous engine | Whole system |
|---|---|---|
| Plain-rectangle cover (mean) | 0.21 | 0.10 |
| SVG forms | 16.6 | 24.9 |
| Small elements | 14.2 | 24.1 |
| Treatments | 0.9 | 4.1 |
| Distinct faces / uses | 13 / 18 | 17 / 23 |
| Uses of faces now rated ubiquitous | 8 | 5 |
| Designs setting words in a monospace | 2 | 5 |
| Designs with a development sign | 1 | 1 |

The pattern of the ablation holds at twice the size: more drawn form and detail, less sheet left to plain
rectangles, a wider set of faces. The one measure that went the wrong way is the monospace for small words, which
the new emphasis on supporting detail gives more places to appear (section 17).

**Recommendation:**

- Keep the prompt changes and the face candidates.
- Keep the precedents. They are cheap and they did not cause copying, but their benefit is not demonstrated here.
- Keep the idea ledger.
- Do not claim the knowledge layer changes concepts. It does not.

**The Socria brand redesign** (s01, deep tier, Opus stand-ins). The brief: a green-led visual system for a
human-first technology company, "serious technology, not another generic AI startup — thoughtful, warm, with real
character and depth".

![The Socria redesign: previous engine, whole system, and the refinement](design-intelligence/socria-redesign.jpg)

- **Previous engine (A):** a logo sheet with a square-and-circle mark beside a Familjen Grotesk wordmark, on a grid
  of green panels.
- **Whole system (E):** a logo sheet with an S built from two arcs around an open centre, in Alegreya Sans, the mark
  enlarged on a deep green panel. Both are restrained and on brief, and both lean on a grid of rectangles: plain
  rectangles cover 52% of E's sheet.
- **The refinement, end to end.** The person says "This feels too boxy and simple." That is vague, so it went to
  triage on live Luna (4.7 s, $0.0008). Luna noted that "the sheet uses a few large panels, while the mark itself has
  a distinctive open-centre curve" and asked: "Is it mainly the large panels, or does the S mark itself need more
  character?", with three answers (the panels, the mark, both). It also kept a note for the project: avoid relying on
  large rectangular panels for interest. Choosing "both" sent the designer its direction: keep the green palette and
  wordmark; rework the panel-led composition and develop the S's curve language together.
- **What the designer did** (Opus stand-in, through the product's refinement request): it took the panels out and let
  the S lead the sheet, drawn at sheet scale down the right edge — the upper half in contour lines, the lower half in
  solid green carrying the reversed lockup. Measured: plain rectangles went from 3 (52% of the sheet) to 0, and small
  elements from 71 to 78. The face and the greens are unchanged, as the direction required. All of its edits applied;
  none was refused.

This is the loop the brief asked for: a vague reaction became one grounded question, the answer became a precise
direction, and the change kept what was not criticised. It is one run on one brief, by a stand-in designer.

## 22. Human review results — Blocked

No human reviewers were available.

**As a substitute, I ran a blinded model review.** It is not a human review. A fresh session was told to review as an
experienced art director. It was given four anonymised pairs (A and E for b02, b07, b12 and b18, randomly assigned to
X and Y) and the briefs, and nothing else. It judged each pair on five criteria: fidelity, originality, development,
typography and overall. The key stayed outside its reach.

| Brief | Preferred overall | Criteria won (E : A : equal) |
|---|---|---|
| Ink and Empire (b02) | **E** | 4 : 1 : 0 |
| Kestrel (b07) | **E** | 5 : 0 : 0 |
| Casa Tlali (b12) | **A** | 1 : 3 : 1 |
| LOUDER (b18) | **E** | 3 : 1 : 1 |
| **Total** | **E 3, A 1** | **13 : 5 : 2** |

Two points from its notes:

- **The same idea, independently noticed.** In three of the four pairs, it said the two designs were "the same idea
  executed differently".
- **E lost on the restaurant.** It called E's sunburst, cartoon cob and rubber stamp "the familiar Mexican-restaurant
  poster", and preferred A's full-bleed kernel field with one sentence.

One model's judgement on four pairs is weak evidence. It agrees with the measurements: more development and stronger
typography, but no change of idea.

## 23. Existing functionality regression results — Verified

- **Full suite.** The final `npm test` ran 425 suites and all passed: design 281, discover 59, ux-v0 963, ux-v0 routes
  238, knowledge 85. On the first full run, 3 of 422 had failed on assertions that encoded the old behaviour:
  - the face list with standing descriptions (in two suites);
  - the routing table without the new `design-explore` stage.

  They were updated to the new intended behaviour.
- **Typecheck.** `npx tsc --noEmit` is clean.
- **Build.** `next build` completes (exit 0) with every change in place, including the generated common-faces list
  that the designer's instructions import.
- **Unchanged.** Exact property changes still bypass models and retrieval. Locks, pins and versions are unchanged.

## 24. Cost and latency implications — Verified

- **Retrieval** runs in-process. The first call builds the index in about 350 ms; after that the median is 2.4 ms and
  the 90th percentile 7 ms.
- **Designer message size.** E's message averages 9,700 characters, against A's 670, which is about 2,300 more input
  tokens. The system instructions shrank by about 3,000 characters (about 800 tokens), so the net is roughly
  +1,500 input tokens per first design. At the product's own price table for Claude Sonnet 5.5 ($2 per million input
  tokens), that is about $0.003 per design, uncached. The system instructions are identical for every request, so
  they cache.
- **Luna.** Questioning costs about $0.0008 per call at about 3 s; discovery about $0.001 per call at a 2.5 s median.
- **Look pass.** One call per design, as before. It now usually declines to change sound work.
- **Ingestion** is offline: about $0.015 of Luna per planned pass.

## 25. Files modified

**Knowledge, new:**

- `lib/ux-v0/knowledge/`: `schema.ts`, `store.ts`, `retrieve.ts`, `context.ts`, `for-design.ts`, `data/*`
  (including the generated `data/common-faces.ts`)
- `scripts/knowledge/`: validate, build-index (which also writes the common-faces list), font-metadata, font-audit,
  fonts-upgrade, ingest, and the three precedent plans
- `docs/knowledge/AUTHORING.md`

**Designer and request:**

- `lib/ux-v0/design/`: `prompts.ts`, `request.ts`, `flow.ts`, `frame.ts`, `pins.ts`, `doc.ts`, `start.ts`
- new: `form.ts`, `seen.ts`, `explore.ts`
- `components/ux-v0/design/`: `DesignWorkspace.tsx`, `runtime.ts`, `design.css`; new: `Explore.tsx`
- `app/api/ux-v0/design/route.ts`; new: `app/api/ux-v0/design/explore/route.ts`
- `lib/ux-v0/fonts.ts`
- `lib/ux-v0/knowledge.ts`: the two universal rules softened

**Discovery:**

- `lib/ux-v0/studio/`: `discover.ts`, `discover-model.ts`, `brief.ts`; new: `modules.ts`
- `components/ux-v0/studio/`: `SpatialBrief.tsx`, `AidPicker.tsx`, `ProjectConversation.tsx`, `discoverClient.ts`,
  `spatial-brief.css`; new: `Primitives.tsx`
- `app/api/ux-v0/studio-questions/route.ts`

**Routing:**

- `lib/ux-v0/model.ts`, `types.ts`, `schemas.ts`, `stage-server.ts`: the `design-explore` stage, on Luna

**Tests and benchmarks:**

- `test/knowledge.test.mjs` (new)
- `test/design.test.mjs`, `test/discover.test.mjs`, `test/ux-v0.test.mjs`, `test/graphics-ceiling.test.mjs`
- `test/helpers/design-under-test.ts`
- `test/browser/ux-v0/` (new): `intelligence-bench.mjs` (prepare, render, look, refine, report, and `habits`, the
  tally of the designer's own face habits), `intelligence-briefs.json`, `questioning-bench.mjs`, `bench-bundle.mjs`,
  `bench-sheet.mjs`
- `discover-bench.mjs`: answers through every primitive, adds the route's knowledge, and has new acceptance scenarios
- `test/.gitignore`: benchmark output goes to `test/.bench/`, which the suite's builder does not clear

## 26. Dependencies introduced — None

`package.json` and `package-lock.json` are unchanged. Playwright, esbuild, jsdom and the OpenAI SDK were already
present.

## 27. Remaining limitations

1. **Concepts converge for identical briefs** unless memory intervenes. The library changes execution and type, not
   the idea. A person's first request for a brief gets the designer's first idea.
2. **Luna under-uses the visual primitives.** No slider, study or swatch was chosen in 63 discovery considerations,
   and only bubbles were chosen in 19 triage and explore calls. There is no second step from a word answer to a visual one.
3. **A typographic habit of role persists.** The designer sets small supporting words (dates, captions, labels) in a
   monospace in 6 of 10 designs even after its favourite faces were marked, and it moves to whichever monospace is
   unmarked. Marking more faces would chase it from face to face. The next step is to measure the role in the frame
   (which face sets only small words) and put it to the creative director as a question when the brief gives no
   reason for it — a decision for the person, not a rule. Per-brief habits also remain: IM Fell for old maps.
4. **The precedent library is skewed** towards the 19th century, Europe and North America, and dense work (4 sparse
   of 191). That follows from what open collections hold.
5. **Nothing has been reviewed by a person.** All 308 principles, 65 history entries and 189 readings were drafted by
   Claude sessions; the authoring reports list what to check first.
6. **Retrieval is lexical and English.** A brief written only in Japanese gets the right faces but no principles.
   There are no embeddings.
7. **The legacy website engine still has fixed name fallbacks** (Fraunces and Inter).
8. **The idea ledger lives in one browser.** It does not follow the person across devices or into an organisation.
9. **Different people with the same brief get the same idea.** The ledger varies the idea for one person's repeated
   brief. Two strangers sending the same brief still receive the designer's first idea, 8 times in 10.

## 28. Blocked functionality

- **Live Claude calls.** This needs `ANTHROPIC_API_KEY`. `test/browser/ux-v0/fidelity-bench.mjs` is ready to run with
  one.
- **Human review.** No reviewers were available.
- **Keyed reference sources.** Cooper Hewitt, the Smithsonian and Europeana need API keys.

## 29. Future knowledge-base expansion opportunities

- **Human review of the library**, starting with the flagged records and the medium-confidence ones.
- **A measured habit ledger in the product.** The benchmark now measures the designer's face habits
  (`intelligence-bench.mjs habits`), and the records were relabelled from it. The same count could run over real use
  (anonymised and organisation-scoped): which faces, roles and ideas the designer reaches for, by kind of brief, fed
  back into ubiquity and the idea ledger, so habit is measured rather than guessed.
- **Make the discovery interface choice visible.** Log which primitives Luna chooses for which questions, and test
  whether asking for two interfaces and choosing in code gives better spread than prompt wording alone.
- **More sources, with keys:** Cooper Hewitt, the Smithsonian and Europeana. Also more restrained, contemporary,
  African, South Asian and Southeast Asian work, and design-school archives with explicit licences.
- **Embeddings** for multilingual and conceptual retrieval, behind the same budgets.
- **Organisation knowledge** (approved decisions only), kept in its own store per workspace.
