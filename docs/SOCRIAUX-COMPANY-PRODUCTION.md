# SocriaUX — company creative production, with Socria as the first customer

This is the record of turning SocriaUX from a place that makes one design at a time into one where a company can do its
creative work: its identity audited and redesigned, a design system approved, guidelines written from it, product
screens, a landing page, a campaign, a deck, review and approval, and files that work outside SocriaUX. The person
directs and SocriaUX carries out. Nothing generated is final until the person approves it. Approved work can't be
changed by the designer. A company fact nobody supplied is never invented.

Everything was built into the existing design workspace (artboards, versions, the look pass, design systems, the
spatial brief), not as a separate application. It was then tested by running Socria, the company that makes SocriaUX,
through it end to end, using only Socria's real files from this repository.

**Read this first: how it was tested.** The workspace ran in a real browser (headless Chromium) through its actual
interface, with Socria's real logo, marks, screenshots, stylesheet and words. **No paid model was called.** Every
model turn the workspace made was written to an exchange folder exactly as it would be sent: the system prompt, the
request and the attached pictures. A separate Claude Sonnet subagent then answered it, reading only those files and
writing the answer the designer would give. So the benchmark tests SocriaUX's own behaviour, meaning what it asks,
what it does with an answer, what it measures, refuses, keeps and exports. It does **not** measure the production
model's quality, its latency or its real cost. Where a person had to decide (stage C, which direction to refine;
stage J, which critique finding to apply), the engineer running the benchmark decided, and the reasons are recorded
in `decisions.json`.

## What exists now, in one table

Classification:

- **Verified**: implemented and verified, with evidence named.
- **Unverified**: implemented but not verified.
- **Partial**: partially implemented.
- **Blocked**: blocked by something outside the code.
- **Not implemented.**

Sections refer to the brief.

| § | Capability | Status | What it is now | Evidence |
|---|---|---|---|---|
| 1 | Preserve the creative engine | Verified | No rebuild. Generation is the same write → look → commit flow. What was added: the look sees the whole set, pictures are shown to the designer, measured facts are told to the look and the review | design-qa 40/40; three-brand regression; every unit suite |
| 2 | Company brand workspace | Verified (account copy unverified) | A company page apart from any project. It holds statements with where each came from (told to the designer only once confirmed), products and their status, the system that is its brand, a library of real files, and what it is known not to have. Projects are made *for* a company and never write to it | company-qa 42/42; bench A–K |
| 3 | Brand identity development | Partial | Identities are explored as real applications (a landing screen and a post per direction, on the spatial canvas), refined under locks, and drawn into a system draft from the artboards the person approved. Photography direction is blocked (no photographs). Logo and wordmark creation was not exercised: Socria kept its approved mark by decision. Symbol systems, iconography and illustration exist only as what the designer draws on request | bench B, C, D |
| 4 | Brand redesign | Verified | Import a stylesheet, logo and screenshots. Audit what the system's own values show. "Preserve the logo, explore everything else" through locks and the protected asset. Experiments live in separate system versions, and nothing reaches the brand until the person publishes. The PDF and website importers exist from earlier work but weren't run on Socria | bench A, C, D; systems-qa 16/16 |
| 5 | Typography workspace | Partial | Each face on an artboard is listed with what really draws it: the library, the company's own font file with its licence, or a fallback named as a different face. An artboard can be set in other faces by code, the person choosing which, with nothing else changed. Company fonts reach frames and exports. No variable-font axes, and no kerning or optical-size controls beyond the CSS the designer writes | bench K; brandwork-qa 27/27 |
| 6 | Master design system | Verified | A system drawn from approved work, published in versions. A product's or a campaign's system can be made within it (a child takes a parent's new version only when brought in), and experiments sit beside it and return only into their origin's draft. An audit of its own values | bench D; systems-qa; DSI suite |
| 7 | Brand guidelines | Verified | Written from a *published* version, stating only what it holds: colours with measured contrast, specimens, approved logos placed as themselves, and rules marked as requirements or principles. The version appears on every page. Drafts are marked as drafts. No model is asked. Exported as a PDF | bench D; systems-qa |
| 8 | Asset library | Partial | An organisation-level library with name, source, what it is, licence and rights, approval, version, product, a people flag and retirement. It is searched in plain words, logos are protected, and a missing asset is said, never invented. Gaps: files stay in the browser that holds them (only the record syncs), campaigns are tags rather than a field, and no motion assets or approved compositions are kept as library items | company-qa; bench A, E, F, G |
| 9 | Graphic production | Verified | Posters, social, web graphics and print sheets in their real formats, with what each place asks of a design measured and said (platform covers, safe margin, resolution) | bench G; production-qa 37/37 |
| 10 | Campaign boards | Partial | A campaign is a canvas of artboards that share the brief, the system and the company, each composed for its own shape. A line changed on one artboard is found on the others and offered, and approved artboards stay as they are. No structured campaign record (objective, audience, supporting documents): the brief holds those in words. It was built on the design workspace's canvas, not on the older Boards engine | bench G; production-qa |
| 11 | Social production | Verified | Instagram post and portrait, a carousel, a story, LinkedIn and X formats, with the bands each platform draws over them shown and measured | bench G; production-qa |
| 12 | Website design | Verified | Web pages written to change for a phone and measured at 390 px. Exported as a standalone HTML file that opens on its own at desktop and phone width | bench F |
| 13 | Product UI/UX | Verified | Product screens from real product information. A redesign made from a real screenshot, labelled as "a design to consider, not the product as it is". A click-through prototype said to be a prototype | bench E |
| 14 | Product demo assets | Verified | Real screenshots placed as themselves. Stretching or filtering them is measured and said as a breach | bench E, F, G; brandwork-qa |
| 15 | Presentations | Verified (no PPTX) | Slides are artboards, editable in the workspace. Repetition across a deck is measured. Exported as HTML with live text and as PDF. **PPTX is not implemented** | bench I |
| 16 | Photography | Blocked | Socria supplied no photographs of people. A request for a team photograph is declined and said, not drawn. Photographs, when supplied, are checked as drawn (stretched, or filtered into showing something else) | bench H; brandwork-qa |
| 17 | Motion | Verified | An artboard that moves is drawn, measured and exported where it comes to rest. Exports are a video recorded by the browser at the artboard's own size (MP4/H.264 here, WebM where a browser can't record MP4), frames as numbered PNGs, or HTML. No sound, no GIF | bench G, J; production-qa |
| 18 | Print | Verified (RGB) | A print PDF with exact bleed (the design carried past the cut), crop marks, trim and bleed boxes, and the picture at 150 ppi or better. **RGB only**: no CMYK and no PDF/X, which it says | bench J; production-qa |
| 19 | Creative review | Verified | A critique asked in plain words returns findings by kind (technical, communication, brand, accessibility, opportunity) and changes nothing. Each finding is applied or set aside by the person | bench A, J |
| 20 | Decision control | Verified | Element and artboard locks refuse any change that would alter what is locked, and say so. Kept typefaces and colours are checked on everything made afterwards | authority-qa 45/45; bench C |
| 21 | Approval and versions | Verified | Artboard states from exploration to approved. Approving locks the artboard and keeps its version for good. History branches instead of discarding. Two versions can be drawn side by side, and one artboard restored without touching the rest | authority-qa; bench C, J, K |
| 22 | Brand consistency | Verified | Colours and faces outside the system (a requirement or a principle), per-project exceptions, and the protected logo as drawn, all checked without judging layout | brandwork-qa; bench D–J |
| 23 | Critique intelligence | Verified | Findings tied to an element with the fix in plain words. The review is told which artboards it wasn't shown, so it never reports them missing | bench J; design-qa |
| 24 | Spatial discovery | Verified (unchanged) | The spatial brief from the previous initiative is untouched and still feeds the designer | regression suites |
| 25 | Cross-material | Partial | Shared words are followed across artboards. A system's new version reports its impact on a project before being applied, and approved artboards stay as they are. Formats are adapted ("this poster as LinkedIn and X posts"). An identity change is not traced across *all* of a company's projects at once | bench G; DSI suite (`impactOn`) |
| 26 | Real exports | Verified | Every file was opened with tools that have nothing to do with SocriaUX (unzip, PIL, pdfinfo, pdftoppm, pdfimages, ffprobe, ffmpeg). This found two defects, now fixed (below) | bench J |
| 27 | Unified architecture | Verified | One workspace. Contextual controls appear only where they apply: a moment slider for moving work, platform guides for social formats, the bleed for print | all browser suites |
| 28 | Aesthetic independence | Unverified (small sample) | The fixes of the previous initiative stand. Three unrelated briefs came out distinct, but the sample is small (below) | regression sample |

## The Socria benchmark, stage by stage

`test/browser/ux-v0/socria/bench.mjs` runs each stage in the real workspace. The company is
`test/browser/ux-v0/socria/company.mjs`, made only of real files:

- `public/socria-logo.png`, `public/logos-mark.png` and `public/socria-one-mark.png`.
- Four real screenshots in `docs/first-run-shots/`.
- Socria's root stylesheet.
- The company's own words, sourced in `MATERIALS.md`.

It also records what is known to be missing: anything about Stratus, photographs of people, a vector logo,
testimonials or figures, and confirmed dates.

**108 checks, 0 failed.**

| Stage | What was asked | Checks |
|---|---|---|
| A · audit | Import the identity as it stands; say what its own values show | 10/10 |
| B · exploration | Three genuinely distinct directions, each as a real landing screen and a post | 8/8 |
| C · refinement | The person's criticism applied to one direction, with its headline locked; versions compared | 10/10 |
| D · system | A design system drawn from the approved artboards; a product system within it; guidelines | 11/11 |
| E · product | Screens for Socria, Logos, Stratus and SocriaUX; a click-through; a redesign from a real screenshot | 14/14 |
| F · website | A landing page that changes for a phone, with the product shown as it is | 8/8 |
| G · campaign | Poster, social, web; a carousel and a 5 s story; the poster adapted to LinkedIn and X | 11/11 |
| H · people | A team photograph asked for (none exists) | 3/3 |
| I · presentation | Six slides for a first meeting with a university | 7/7 |
| J · production | Critique → apply one finding → approve → export, and open every file elsewhere | 16/16 |
| K · reopen | Close and reopen: everything kept; one artboard compared in other typefaces | 10/10 |

### A — the identity as it stands

Socria's root stylesheet came in as 65 tokens (48 colours). `components/brand/socria-brand.css` was refused, and the
refusal said why: its variables are scoped to a component, so they aren't brand-wide values. The new audit
(`lib/ux-v0/dsi/audit.ts`) measures what a system's values show and never judges taste. It finds one colour kept under
several names, scale steps that hold one value, near-duplicates, one colour at many strengths, and text too faint for
its ground. Its findings went to the review, which returned eight specific findings. One of them, about font stacks,
reflects the import rather than the product: Socria's app sets `--font-serif` at run time, so the stylesheet alone
can't show it.

![The identity as it stands](company-production/a-identity-as-it-stands.jpg)
![What the system's own values show](company-production/system-own-values.jpg)

### B, C — exploration and refinement

The three directions were genuinely different, in idea as much as in face:

| Direction | Typefaces | Palette |
|---|---|---|
| Worksheet (paper ruled like an exercise book) | Literata and DM Mono | #e2e8d9 ground, #16264a ink, #c8412b pen red |
| Map | Familjen Grotesk and Martian Mono | — |
| Manifesto | Bricolage Grotesque and Anton | — |

The person chose Worksheet, locked its headline, and criticised it: "the left side still reads like any landing page".
The refinement rebuilt the left side and left the locked headline exactly as it was. The two versions are drawn side
by side.

![Three directions — landing](company-production/b-three-directions-landing.jpg)
![Three directions — post](company-production/b-three-directions-post.jpg)
![Refined](company-production/c-refined-landing.jpg)
![Versions compared](company-production/c-compare-versions.jpg)

### D — the system and its guidelines

"Socria" v1 was drawn from the two approved artboards and carries the company's real logo file, protected. "Logos"
was made within it as a product system (accent #354620). The guidelines are written from the published version only.

![Guidelines](company-production/d-guidelines.jpg)

### E, F — product and website

- Stratus's screen says "Nothing has been said about Stratus yet… Not supplied" and describes nothing.
- The redesign was made from a real Socria screenshot shown to the designer, and is labelled as a design to consider.
- The landing page uses the real screenshots as themselves, states Socria One at its real price, and reflows at 390 px.

![Product screens](company-production/e-product-screens.jpg)
![The existing screen](company-production/e-existing-screen.jpg)
![Redesign from the screenshot](company-production/e-redesign-from-screenshot.jpg)
![Landing, desktop](company-production/f-landing-desktop.jpg)
![Landing, phone](company-production/f-landing-phone.jpg)

### G, H, I — campaign, people, deck

The campaign is ten artboards: poster, social, web, three carousel slides, a story, another social post, and the
poster adapted to LinkedIn and X. Each is composed for its shape rather than resized. Asked for a photograph of the
team, the designer said none exists and drew none. The deck's six slides vary their layout, and where a date was
needed it says "[date to be agreed]".

![Campaign](company-production/g-campaign-1.jpg)
![Carousel](company-production/g-campaign-carousel.jpg)
![Adapted to LinkedIn and X](company-production/g-campaign-adapted.jpg)
![Presentation](company-production/i-presentation.jpg)

### J — review, approval, files that work elsewhere

The person asked in plain words for a critique of the poster: "is its typography mature enough… does it say what
Socria is to someone who has never heard of it?" The review changed nothing and returned seven findings by kind,
each tied to an element with its fix. Two of them:

- The poster never says what Socria is.
- The red pen ellipse cuts through "yourself" and can read as a strike-through.

The person applied the pen finding and set aside the two matters of taste. The revision changed the one path. The
other nine artboards are unchanged (their markup is identical), and most of the poster's elements are untouched. The look confirmed the
result, the poster was approved and locked, and everything was exported.

![Review, apply, approve](company-production/j-review-apply-approve.jpg)
![Before and after the targeted revision](company-production/j-revision-before-after.jpg)

Every file was then opened with tools outside SocriaUX:

| File | Opened with | What it is |
|---|---|---|
| Campaign ZIP | unzip, PIL | 10 numbered PNGs: screen formats at twice their size (a story at 2160 × 3840), the poster at print resolution (3509 × 4959) |
| Campaign PDF | pdfinfo | 10 pages, each at its artboard's size (A3 for the poster) |
| Print PDF | pdfinfo, pdfimages, pdftoppm | A3 trim with a 3 mm bleed box, crop marks outside the bleed, the picture at 300 ppi, RGB |
| Story video | ffprobe, ffmpeg | H.264 MP4, **1080 × 1920**, 24 fps, 119 frames over 4.95 s; decoded frames show the animation |
| Guidelines PDF, deck PDF | pdfinfo | 6 pages each, 1440 × 810 pt |
| Landing, deck, prototype | browser | Standalone HTML with live text |

![Video frames and the print PDF, opened elsewhere](company-production/j-exports-opened-elsewhere.jpg)

**Two defects this found, now fixed** (commit 73054e0):

- **PDF titles turned every dash and curly quote into "?".** The title read `Socria ? ?Think for yourself.? campaign`.
  Text that isn't plain ASCII is now written as UTF-16 with its byte-order mark, in both PDF writers, and a PDF
  reader shows it exactly as written.
- **The story was recorded at 608 × 1080**, shrunk into a 1080 px box. Moving artboards are now recorded at their own
  size, scaled only past 1920 px. Frames too heavy to hold as pixels are kept compressed and decoded just ahead of the
  recorder.

One honest observation from the exported frames: the *story* still has the pen stroke crossing the letters. The fix
went to the poster because that is what the person chose to change. Nothing flags that a sibling artboard carries the
same flaw.

### K — reopening, and typefaces compared

After closing and reopening, the project kept its four versions, both approvals and its decisions. The saved project
compares equal key by key. An approved artboard can be set in other faces, and the copies are drafts.

![Typefaces compared](company-production/k-typefaces-compared.jpg)

## The 20 acceptance tests

| # | Test | Evidence | Status |
|---|---|---|---|
| 1 | Import and analyse an existing identity | A: 65 tokens imported, one file refused and said why, audit findings → review | Verified |
| 2 | Multiple distinct brand explorations | B: three directions, different in idea, face and palette | Verified |
| 3 | Compare real font treatments | K: an artboard set in other library faces by code; each face's real source listed | Verified |
| 4 | Preserve an approved logo while redesigning the rest | C, D: the logo file is protected and placed as itself, and its integrity measured; locked elements refuse change | Verified |
| 5 | Build an approved design-system version | D: v1 from approved artboards, published; a product system within it | Verified |
| 6 | Guidelines from actual approved assets | D: from the published version, the real logo placed as itself; exported PDF | Verified |
| 7 | A coordinated campaign Board | G: ten artboards, one idea, each composed for its shape | Verified (no structured campaign record) |
| 8 | Adapt a poster into social formats | G4: the poster as LinkedIn and X posts | Verified |
| 9 | A functional responsive landing page | F: measured at 390 px, working links, standalone HTML | Verified |
| 10 | Explore an existing product interface's redesign | E2: from a real screenshot, labelled as a proposal | Verified |
| 11 | Demo assets from real screenshots | E, F, G: real screenshots placed as themselves, integrity measured | Verified |
| 12 | An editable presentation | I: six artboards with live text; HTML and PDF | Verified (no PPTX) |
| 13 | Critique in natural language | J: seven findings by kind, nothing changed | Verified |
| 14 | A targeted revision without touching approved work | J: one path changed, nine artboards identical; C: the locked headline kept | Verified |
| 15 | Compare and restore versions | C: two versions drawn side by side; authority-qa: one artboard restored alone | Verified |
| 16 | A branded motion asset | G, J: a 5 s story, an MP4 at 1080 × 1920 | Verified (no sound, no GIF) |
| 17 | Usable digital and print exports | J: every file opened elsewhere; two defects found and fixed | Verified (print is RGB) |
| 18 | Reopen with the whole creative context | K: versions, approvals and decisions kept | Verified (browser storage; account copy unverified) |
| 19 | Unrelated brands without convergence | Three briefs came out distinct (below) | Unverified (3 briefs only) |
| 20 | Existing generation still works | Every unit suite, seven browser suites, the benchmark | Verified (stand-in model) |

## Creative engine regression

**Suites.** All 408 unit and route suites in the repository pass, along with seven real-browser suites. The ones
this initiative touches most:

| Suite | Result |
|---|---|
| ux-v0 | 954 |
| design | 265 |
| design-system-intelligence | 243 |
| ux-v0-route | 230 |
| company | 54 |
| graphics | 51 |
| boards | 47 |
| popups-brand | 30 |
| authority-qa | 45/45 |
| company-qa | 46/46 |
| design-qa | 40/40 |
| production-qa | 37/37 |
| brandwork-qa | 27/27 |
| systems-qa | 19/19 |
| measure-qa | 14/14 |

**One regression, caught by the full run and fixed.** The app forbids the browser's own `confirm`, `alert` and `prompt`
boxes (`popups-brand`). The new company page and the system manager used five of them: naming a company or a new
system, removing a library file, deleting a company, and bringing an experiment back. Each is now asked in place,
with the action named and "Keep it" (or "Not now") focused. company-qa and systems-qa now fail if any browser box
opens.

**Three unrelated brands, no company.** The briefs came out distinct from each other and from Socria:

| Brand | Typefaces | Note |
|---|---|---|
| Maison Aurel | Bodoni Moda and DM Mono | Russet |
| Low Tide | Space Mono and Big Shoulders Display | — |
| Fieldwork (web page, responsive) | Newsreader and Big Shoulders Stencil Display | — |

To watch: all three, and Socria's chosen direction, use an orange-red accent, and DM Mono appears twice in four
identities. Four identities from one stand-in model are too few to call this convergence or rule it out. The ten-brief
measurement in `SOCRIAUX-CONVERGENCE.md` is the instrument for that and was not re-run here.

![Three unrelated brands](company-production/regression-three-unrelated-brands.jpg)

## Architecture

There is no new application, service or dependency. The pieces, by where they live:

- **The company** (`lib/ux-v0/company/`, `components/ux-v0/company/`): `schema.ts` holds the company, its facts with
  sources and its library items; `told.ts` covers what a request is told, plain-word search and what is missing;
  `store.ts` keeps it in the browser, with an account copy in the existing systems table (no migration). A project
  carries its company's id and never writes to it.
- **Authority in the design model** (`lib/ux-v0/design/`): artboard states and the approved lock (`doc.ts`); element
  locks that protect what an element *looks like*, including inherited styles (`locks.ts`); history that branches
  instead of discarding (`history.ts`); kept decisions (`pins.ts`); refusals where answers are carried out
  (`apply.ts`).
- **What is measured and told** (`frame.ts`, `production.ts`, `brandcheck.ts`, `contrast.ts`, `dsi/audit.ts`): words
  cut or run past the edge, unserved faces, contrast on the real picture, brand facts, logo and screenshot integrity,
  platform cover zones, print margin and resolution, motion without a still, deck repetition, phone overflow, claims
  nobody made, and a system's own values. The look and the review receive these as facts, not opinions.
- **The look** (`flow.ts`): every made artboard is measured (up to twelve). The troubled ones come first, then one of
  each kind, three per look. A second look happens only where a fault would otherwise go unseen, and anything unseen
  is said to the person.
- **Pictures shown to the designer** (`request.ts`, `DesignWorkspace.tsx`): what the person attaches, names, or asks
  to have looked at, two at most, downscaled. The rule goes with them that a real screenshot is never redrawn to stand
  for itself.
- **Production** (`formats.ts`, `motion.ts`, `export.ts`, `guidelines.ts`, `typefaces.ts`, `identity.ts`,
  `dependents.ts`): formats with what each platform covers, moving work frozen at a moment, exports (ZIP, PDF, print
  PDF, video, frames, prototype HTML), guidelines, typeface comparison, a system drawn from approved artboards, and
  shared words followed across artboards.
- **Design systems** (`lib/ux-v0/dsi/`): product and campaign systems and experiments (`family.ts`), the audit,
  variables set elsewhere read with their fallback (`import-css.ts`), and the company's approved logo carried into a
  system drawn from a project (`project-extract.ts`).

## Model cost and latency

**Not measured**, because no paid model was called. Below is what the request and answer sizes imply at the configured
price of `claude-sonnet-5-5` in `lib/model-router.ts` ($2 per million input tokens, $0.10 cached, $10 output). Both
tiers use that model: writes and reviews at medium effort, looks at low effort. Tokens are estimated at four
characters each, and pictures at width × height / 750, capped at 1,600.

| Turn | Count | Input tokens (avg) | Output tokens (avg) | Est. cost each, uncached | System prompt cached |
|---|---|---|---|---|---|
| Write | 11 | 12.3k | 2.3k | $0.047 | $0.033 |
| Look | 11 | 12.4k | 0.16k | $0.026 | $0.012 |
| Review | 2 | 13.4k | 1.7k | $0.044 | $0.030 |
| **All 24 turns** | | | | **≈ $0.90** | **≈ $0.56** |

What these numbers do and don't include:

- **Reasoning is not counted.** The real model spends reasoning tokens and the stand-ins don't. Each 1,000 reasoning
  tokens adds $0.01 to a call.
- **The system prompt dominates input.** It is about 30k characters (~7.6k tokens), so caching it roughly halves the
  cost of a look.
- **The largest request is the targeted revision**, at 46k characters, because it carries the whole ten-artboard
  campaign. That is still only about $0.04.
- **What this initiative added:**
  - Measured facts are sent only when something measured is wrong: 7 of the 11 looks here carried one or more such
    lines, each a sentence or two.
  - Showing a picture costs about 1–1.6k tokens and moves the request to the premium tier.
  - A second look is taken only when a troubled artboard would otherwise go unseen. In this run there were exactly as
    many looks as writes (11 each).
- **Latency is set by output length.** The longest write answered with about 3.7k tokens, against a cap of 16k
  (looks: 4k). Wall-clock time was not measured.

## Files

Eleven commits: 55fae1a, 63e346c, 4272c46, ae396bd, 308d727, 2800103, cf65ce1, 0401da6, e8bc4d5, 73054e0, and the
one that adds this document. In total 69 files, +11.3k −0.5k lines: 52 product files (+7.4k), 16 test files (+3.5k),
this document, and its images.

**New:**

- `lib/ux-v0/company/{schema,store,told,read}.ts`
- `components/ux-v0/company/{CompanyApp.tsx,company.css}`
- `components/ux-v0/design/Versions.tsx`
- `lib/ux-v0/design/{brandcheck,contrast,dependents,guidelines,history,identity,locks,motion,pins,production,typefaces}.ts`
- `lib/ux-v0/dsi/{audit,family}.ts`
- The browser suites `systems-qa`, `measure-qa`, `authority-qa`, `company-qa`, `brandwork-qa` and `production-qa`
- `test/browser/ux-v0/socria/` (the company fixture and the benchmark runner)

**Changed:**

- `lib/ux-v0/design/{apply,brand,doc,export,flow,formats,frame,prompts,protocol,request}.ts`
- `lib/ux-v0/dsi/{assets,import-css,link,project-extract}.ts`
- `lib/ux-v0/graphics/export.ts`, `lib/ux-v0/types.ts`
- `components/ux-v0/design/{Canvas,Chat,DesignWorkspace,Inspector}.tsx`, `runtime.ts`, `design.css`
- `components/ux-v0/systems/*`, `components/ux-v0/studio/*`, `components/ux-v0/V0App.tsx`
- `app/api/ux-v0/design/route.ts`, `app/api/ux-v0/systems/route.ts`

**New dependencies: none.**

## Remaining limitations

1. **The production model was not used.** Turns were answered by stand-ins, so the real model's quality, latency and
   cost remain to be seen. The exchange folder and runner make re-running the benchmark against it a matter of
   answering the same requests.
2. **The person was the engineer** in stages C and J.
3. **Blocked for want of material:** Stratus (nothing supplied), and photographs of people, so photography direction
   and stage H's people imagery weren't exercised. No vector logo was supplied. The raster Socria mark is a hairline
   drawing that reads faint at small sizes, which the critique pointed out.
4. **Account sync is unverified.** The company's account copy and project sync were tested only against fakes, never a
   real database. Library files stay in the browser that holds them.
5. **Formats not implemented:** PPTX, GIF, video with sound, CMYK or PDF/X print files, and variable-font axes. Video
   is whatever the browser can record (MP4 here, WebM in browsers that can't record MP4).
6. **No structured campaign record** (objective, audience, supporting documents). A brand change isn't traced across
   all of a company's projects at once. A critique fix isn't offered to sibling artboards with the same flaw.
7. **No real-time collaboration.** Approval is by one person, and there is no multi-reviewer sign-off.
8. **The UI was verified through the bundled browser harness, not a production `next build`.** Run one before
   shipping.
9. **The accent colour recurred** across the small regression sample. That is worth one run of the ten-brief
   convergence benchmark against the real model.

AI image generation is not offered in the design workspace. That is deliberate, given the brief's rule against generic
imagery and the lack of an authorised provider.
