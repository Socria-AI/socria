# Palette — import, export and handing off to coding agents

This covers the panel that brings work into a Palette project, sends it out in every format, and packages it for a coding agent. It also covers the file formats Palette writes and reads, how files are made safe, and how to add formats or agents. The code still uses the earlier name, SocriaUX (`/ux-v0`, `components/ux-v0`, `lib/ux-v0`).

## Where it is

- **One way in.** The workspace's top bar has one **Import / Export** button. Its menu opens the panel on one of its three tabs:
  - **Import…**
  - **Export…**
  - **Hand off to a coding agent…**

  The quick exports that were already there (PDF, PNGs in a ZIP, click-through HTML, print PDF, shared styles) stay under the same menu.
- **Dropping files.** Files dropped anywhere on the workspace open the panel on **Import**. A sheet over the workspace says where they will go.
- **Where the panel sits.** It opens in the tool drawer beside the canvas, wider than the other tools so previews fit. It is `components/ux-v0/design/Exchange.tsx`.
- **History.** Every import, export, handoff and returned piece of work is recorded in the project's exchange history, shown at the foot of the panel. Each entry keeps its date, what was done, how many files and, for a handoff, which agent it was for. It is stored in `DesignState.exchange`, with at most 40 entries.

## Import

Several files are taken at once, up to 40 per import. Each one is:

1. read by its bytes, not its name;
2. made safe;
3. shown as what it would become, with a preview.

Nothing in the project changes until **Bring in**. Every import is one version, so undo takes the whole import back.

| What | Formats | Becomes | Shown before bringing in |
|---|---|---|---|
| Pictures | PNG, JPEG, WebP, GIF | a project picture, or an artboard at its own size | the picture, its pixel size, and whether it is transparent (read from the file header) |
| Drawings | SVG | an editable drawing on an artboard, a picture, or a picture on an artboard | the drawing, after it has been made safe, and what was removed |
| Documents | PDF | each page as an artboard, or as a picture (up to the first 20 pages) | the page count, the title, and the first page drawn |
| Fonts | TTF, OTF, WOFF, WOFF2 | the project's fonts, drawn on the canvas like the company's | a sample in the font itself; family, weight, italic and licence (editable) |
| Web | HTML with its CSS and pictures (a page alone, or a folder in a ZIP) | an artboard | the page drawn as an artboard, its dependencies, and what was removed |
| Design system | W3C design tokens (DTCG), Tokens Studio, Style Dictionary, Figma variables, CSS custom properties, Palette design system | changes to the project's tokens | every change (added, changed or removed, before and after, colours as swatches), each with its own tick box |
| Components | Palette components JSON | a component sheet artboard | their names |
| Briefs | Markdown, text | notes added to the creative brief | the text |
| Projects | `.palette` bundles | a new project, or this project's new and changed artboards placed beside the originals | the bundle compared with this project, artboard by artboard |
| Archives | ZIP | each file inside, read as above | each file |

**Limits that are said where they apply:**

- A PDF page arrives as a picture of the page; its text cannot be edited.
- A web page loses its scripts. A page built by JavaScript is detected, and the person is told to import a screenshot or a saved rendered copy instead.
- Media queries and `vh` units are shown at one artboard size.
- A WOFF2 font keeps its names compressed, so its family and weight are read from the file name. The person checks them before bringing it in.
- Figma, Sketch, Illustrator and Photoshop files are not read. The panel says to export SVG, PNG or PDF from them instead.

## Export

The person chooses **what** (the selected element, chosen artboards, or the project), then **the format** and its settings. Everything is made in the browser and downloaded.

| Group | Format | Scope | Settings | Limits |
|---|---|---|---|---|
| Pictures | PNG | element, artboards | resolution 1–4× (the pixel size is shown), transparent ground | — |
| | JPEG | element, artboards | resolution, quality | no transparency |
| | WebP | element, artboards | resolution, quality, transparent ground | a browser that cannot write WebP says so |
| | SVG | element, artboards | — | live text in `foreignObject`; it opens in browsers, while vector editors need **SVG assets** |
| | PNGs in one ZIP | artboards | — | — |
| Documents | PDF | artboards | — | each page is a picture |
| | Print PDF | artboards | — | bleed and crop marks; RGB, not CMYK |
| | Click-through HTML | artboards | — | it shows the design; it is not a working product |
| | Video, Frames | artboards | — | for an artboard that moves |
| For developers | HTML page | element, artboards | — | — |
| | Developer handoff | artboards | — | — |
| | Components | project | — | — |
| | SVG assets | artboards | — | drawings that are only a raster picture are left as pictures |
| Design system | Tokens (CSS), Tokens (W3C JSON), Design system | project | — | — |
| Typography | Fonts | project | — | files go out as they came in |
| Project | Palette project (`.palette`) | project | include every version; include the conversation | — |

**What an element export makes.** The artboard is drawn with everything except the element and its ancestors removed, so the element keeps its styles and its place. The result is then cut to the element's box: PNG, JPEG and WebP are cropped, SVG gets a new `viewBox`, and HTML is pruned.

**Typography.** Palette does not generate typefaces, so it does not claim to export "generated typefaces". The Fonts export ships the project's font files byte for byte, with `fonts.json`, which gives family, weight, style, format, size, SHA-256 and the licence as each file states it. No format is converted. Library faces (Google Fonts) are named, with where to get them.

## Handing off to a coding agent

**No agent is connected to Palette.** None offers an API to receive a project, so none is pretended. A handoff is a package of files any agent can read, plus:

- the file the chosen agent reads by itself on start;
- the prompt to start it with;
- the command that starts it, run by the person on their own machine.

**What leaves the browser.** Nothing leaves this computer until the person gives the folder to an agent. Making the package sends nothing anywhere. The one network request is fetching the WOFF2 files of library faces from Google Fonts, so they can travel with the package; the panel says so before the package is made.

| Agent | File it reads on start | Start command | Notes |
|---|---|---|---|
| Claude Code | `CLAUDE.md` → `PALETTE_HANDOFF.md` | `claude "$(cat PROMPT.md)"` | begin in plan mode; link to the docs |
| OpenAI Codex | `AGENTS.md` → `PALETTE_HANDOFF.md` | `codex "$(cat PROMPT.md)"` | small reviewable steps; link to the docs |
| Another coding agent | — | — | give it the folder and paste the prompt |

The person also chooses the stack: match the existing project, HTML and CSS, React, Next.js, or Tailwind. They can choose the artboards and write a note to the agent in their own words.

### The package

Only files that apply are written; there are no empty placeholders.

| File | Holds |
|---|---|
| `PALETTE_HANDOFF.md` | **What it is for:** a table of what is being built (each artboard, its size and medium); a statement that the creative direction is decided. **What must not change:** the faces, the exact colours, the layout and imagery, the words, and what the owner locked, approved or pinned. **The design system:** colours (an exact table), typography, layout, components and interactions; pictures with their alt text. **Requirements:** accessibility (with the measured facts: missing alt text, small text, reduced motion), the technical expectations for the chosen stack, the person's note, how to check the work against the previews, and how to bring the work back. |
| `PROMPT.md` | the prompt; also copied by **Copy the prompt** |
| `CLAUDE.md` / `AGENTS.md` | for Claude Code or Codex: a pointer to `PALETTE_HANDOFF.md` |
| `CREATIVE_BRIEF.md` | the brief in the owner's words, the decisions, what was turned down, what must be kept, and the references |
| `DESIGN_SYSTEM.json` | the Palette design system document (see below) |
| `COMPONENTS.md`, `COMPONENTS/` | the parts the design repeats (props, where each is used, what each contains) as HTML, CSS and React |
| `RESPONSIVE_SPEC.md` | for web artboards: each `@media`, `@container` and `@supports` rule with what changes, and the fluid features |
| `INTERACTIONS.md` | animations and keyframes, transitions, hover and focus states, links between screens, and reduced motion |
| `SOURCE/<artboard>/` | each artboard as a working page, exactly as designed, marked with `<html data-palette-artboard="<id>">` |
| `SPEC/<artboard>.md` | a spec of every element, with its measured box |
| `TOKENS/` | `tokens.css`, W3C `tokens.json`, `tailwind.theme.js` |
| `ASSETS/` | the pictures, as given |
| `FONTS/` | the font files that may travel, `fonts.css`, `fonts.json`, `FONTS.md` (sources and licences) |
| `PREVIEWS/` | each artboard as Palette draws it (PNG): the reference to match |
| `project-manifest.json` | `format: "palette.handoff"`, `version: 1`, the agent, the stack, the artboards (source, spec, preview) and the SHA-256 of every other file |

Once the package is made, the panel offers:

- **Download the package**: a ZIP.
- **Copy the prompt.**
- The command, to copy.
- Each spec file to download on its own.
- `ASSETS/`, `PREVIEWS/` and `FONTS/` as separate ZIPs.

### Bringing work back (reverse handoff)

`PALETTE_HANDOFF.md` tells the agent to:

- keep `data-palette-artboard` on each page it builds;
- put screenshots in `returned/`, named after the artboard;
- write `PALETTE_RETURN.md`.

What comes back is imported like anything else, as a ZIP or as loose files.

**Matching.** Each returned file is matched to what it came from:

| Returned file | Matched by |
|---|---|
| An HTML page | its `data-palette-artboard` marker, or its name under `returned/` |
| A screenshot | its name under `returned/` or `PREVIEWS/` |
| A picture | being named after one of the project's picture ids |
| `PALETTE_RETURN.md` | its name: it is shown as the agent's report |

**Links into the package.** A returned page often links the package's own files:

- `../../TOKENS/tokens.css` and `../../FONTS/fonts.css` are read as the project's own tokens and faces;
- `../../ASSETS/<id>.<ext>` is read as the project's own picture.

None of these is reported as missing.

**Compare.** This draws the artboard as designed and the returned work (its page drawn by the same frame, or its screenshot). It then compares them pixel by pixel. It says what share of the picture differs and shows:

- side by side, with a slider;
- the differences, as a heat map.

**Nothing is overwritten silently.**

- By default, returned work is placed beside the original.
- **Make it the next version of the original** and **Use it in place of the original picture** each need their own tick before **Bring in** is enabled. That tick says what will happen and that the original stays in the versions.
- Approved and locked artboards can only receive returned work beside them.
- A returned picture replaces the old one's references everywhere except on approved or locked artboards. The old picture stays in the project.

## File formats

All are JSON or ZIP, versioned, and documented here.

**The version rule.** A reader refuses a file whose `version` is newer than it knows, and says which version the file has.

### `palette.project` — the project bundle (`.palette`, a ZIP)

The manifest is `palette-project.json`:

```jsonc
{
  "format": "palette.project", "version": 1, "generator": "Palette", "exported": "<ISO time>",
  "project": { "name": "…", "kind": "…", "format": "…", "artboards": 3, "versions": 12 },
  "state": "design/state.json",            // the project as Palette keeps it; assets and fonts point to bundle:<path>
  "tokens": "design/tokens.css",
  "designSystem": "design-system/design-system.json",
  "linkedSystem": { "name": "…", "file": "design-system/linked-system.json" },   // when built in a registry system
  "brief": "CREATIVE_BRIEF.md",
  "includes": { "history": true, "conversation": true },
  "artboards": [{ "id": "…", "name": "…", "file": "design/artboards/<slug>.html", "preview": "previews/<slug>.png", "width": 1080, "height": 1350, "format": "…", "medium": "…" }],
  "assets": [{ "id": "…", "name": "…", "file": "assets/<id>.<ext>", "width": 0, "height": 0 }],
  "fonts": [{ "family": "…", "weight": 700, "italic": false, "format": "truetype", "file": "fonts/<slug>-700.ttf", "licence": "…" }],
  "missing": ["…"],                        // files that could not be included, said
  "files": { "<path>": "<sha256>" }        // every other file
}
```

**Opening a bundle** never touches the open project.

- **Checking.** Every file is checked against its checksum. If the state does not match, the bundle is refused. A damaged picture or font is left out, and the panel says so.
- **Storing.** Pictures and fonts are stored again under new addresses, so nothing collides with what is already there.
- **Reading.** The state goes through the same normalizer as every saved project, so a bundle cannot carry anything a project could not hold.
- **Two ways to bring it in.** It opens as a new project, or, when it shares artboard ids with the open project, its new and changed artboards can be placed beside the originals.

**Without Palette**, each artboard is a page that opens in a browser, and a `README.md` says what each folder holds.

### `palette.design-system` — the design system document (version 1)

It is read from the design itself:

- `colours`, `spacing`, `radii`, `shadows`, `motion`, `other`: the token, its value exactly as written, and its type.
- `typography.faces`: each face, where it comes from (the library, the project, the brand or the company), its licence, the weights it is used at, and the artboards it is used on.
- `typography.tokens`.
- `rules`: `keepFaces`, `keepColours`, `mustAppear`, `decisions`, `turnedDown`.
- `components`: name, how many uses, and on which artboards.
- `tokens`: the whole set as W3C design tokens (DTCG).

**Tokens keep their CSS names.** Every DTCG token carries `$extensions["com.socriaux"].cssVariable`, so importing the file again writes back exactly the same custom properties. Importing also reads `com.palette`.

**Values importing converts:**

- colour, dimension, `fontFamily`, number, duration and `cubicBezier`;
- shadow, typography, border and gradient composites;
- references (`{group.token}`), which become `var(--…)`.

### `palette.components` — components (version 1)

`components.json`:

```jsonc
{ "format": "palette.components", "version": 1, "generator": "Palette", "project": "…",
  "components": [{ "name": "Card", "uses": 3, "artboards": ["Poster"], "html": "…", "css": "…",
                   "files": { "html": "Card.html", "css": "Card.css", "react": "Card.tsx" } }] }
```

It is written beside each component's `.html`, `.css` and `.tsx` files. Importing it places the components on a component sheet artboard.

### `palette.fonts` — the font list (version 1)

`fonts.json`, in the Fonts export:

```jsonc
{ "format": "palette.fonts", "version": 1,
  "fonts": [{ "family": "…", "weight": 700, "italic": false, "format": "truetype",
              "file": "…", "bytes": 0, "sha256": "…", "licence": "…" }] }
```

### `palette.handoff` — the agent package manifest (version 1)

`project-manifest.json` in a handoff package (see the table above).

## Security

**Files are judged by their bytes.**

- A file whose name disagrees with its bytes is read as its bytes, and the panel says so.
- Programs and scripts are refused. This covers 64 dangerous extensions as well as program bytes: Windows, Linux and macOS executables, and `#!` scripts.
- Text with NUL bytes and invalid JSON are refused, with the position of the error.

**Size limits.**

| Kind | Limit |
|---|---|
| Picture | 15 MB |
| SVG | 1 MB |
| Font | 5 MB |
| HTML | 2 MB |
| CSS | 1 MB |
| Markdown | 200 KB |
| ZIP | 80 MB |

A file far beyond these is not even read.

**Archives.** Paths are judged as the archive wrote them. JSZip's own clean-up of names is not trusted: its `unsafeOriginalName` is checked.

- **Refused:** absolute paths, drive letters, `..`, control characters, symbolic links and duplicate entries.
- **Limits:** at most 2,000 entries, 30 MB per file and 250 MB in all.
- **Compression ratio:** more than 200:1 is refused as a zip bomb. This is checked against the declared sizes, then against the bytes actually produced.
- **Nesting:** an archive inside an archive is not opened.

What was left out is said, visibly, on the first file that came from that archive.

**SVG.** Each drawing is rebuilt from an allowlist of elements and attributes. Scripts, event handlers, `foreignObject`, external references and remote addresses are removed, and what was removed is said.

**HTML and CSS.**

- Removed: scripts, event handlers, frames, plug-ins, form destinations, `@import`, remote `url()`, `expression()`, `behavior` and `javascript:`.
- Links are kept only as `data-href`, so they cannot navigate.
- Every artboard is drawn in a sandboxed frame with no script access, as before.

**Privacy.** Nothing is sent to an agent or a service by import, export or handoff. Imported files are kept in this browser's IndexedDB. A handoff is a download the person gives to an agent themselves, and the panel lists what the package includes and leaves out: not the conversation, the comments or the version history.

## Adding formats and agents

- **An export.** Add an entry to `EXPORTS` in `lib/ux-v0/exchange/registry.ts` (name, group, scopes, settings, limits) and a `case` to `runExport` in `components/ux-v0/design/exchange-run.ts`. The panel lists it by its group and scope.
- **An import.** Teach `classifyFile` (`lib/ux-v0/exchange/files.ts`) the bytes and the limit, `analyse` (`importer.ts`) what it can become (`ActionId` and its label), and `applyImport` what each action does. Previews that need a browser go in `exchange-run.ts`.
- **An agent.** Add an entry to `AGENTS` in `lib/ux-v0/exchange/agents.ts`: its name, the file it reads on start, its command, its documentation, and anything its instructions add. The package builder is the same for every agent.
- **Proprietary formats.** None is claimed without a real parser or writer.

## Code

| Where | What |
|---|---|
| `lib/ux-v0/exchange/files.ts` | what a file is, limits, refusals |
| `lib/ux-v0/exchange/archive.ts` | safe ZIP reading and writing |
| `lib/ux-v0/exchange/web.ts` | HTML and CSS made safe as an artboard |
| `lib/ux-v0/exchange/tokens.ts` | design tokens in, comparing and applying them, the design system document |
| `lib/ux-v0/exchange/bundle.ts` | the `.palette` bundle, out and back |
| `lib/ux-v0/exchange/brief.ts` | `CREATIVE_BRIEF.md` |
| `lib/ux-v0/exchange/behaviour.ts` | interactions and reflow, read from the design |
| `lib/ux-v0/exchange/agents.ts`, `agent.ts` | agent targets, the handoff package |
| `lib/ux-v0/exchange/importer.ts` | analysing an import, applying it, `pixelDiff` |
| `lib/ux-v0/exchange/registry.ts` | the export registry, components, SVG assets, the fonts list |
| `components/ux-v0/design/exchange-run.ts` | the browser side: reading files, storing them, drawing PDF pages and previews, element cut-outs, comparing, running exports and handoffs |
| `components/ux-v0/design/Exchange.tsx` | the panel |
| `lib/ux-v0/design/doc.ts` | `DesignFont`, `ExchangeEntry`, their normalizers, `logged` |

## Tests

- **`node test/run.mjs exchange`** (`test/exchange.test.mjs`) runs on real fixture bytes. It covers:
  - every import format and every refusal;
  - archive attacks;
  - HTML, CSS and SVG made safe;
  - tokens out and back through the design system, DTCG, Tokens Studio and CSS;
  - the bundle round trip, and tampering with it;
  - the packages for Claude Code, Codex and a generic agent;
  - reverse handoff: beside the original, replacing it, approved artboards, pictures, bundles;
  - the export registry, components and SVG assets, and `pixelDiff`.
- **`node test/browser/ux-v0/exchange-qa.mjs`** runs the real workspace in Chromium, after the command above has built the modules. It:
  - opens every export and decodes it (pictures at their size, SVG as an image, PDFs with pdf.js, fonts as faces, ZIPs and JSON);
  - exports a single element;
  - imports eleven files at once, previewed before anything changes;
  - drops a file on the workspace;
  - makes the three agent packages and verifies their checksums;
  - copies the prompt;
  - compares a returned page with its artboard, and refuses to replace it until the replacement is ticked;
  - takes a bundle out and back as a new project, and refuses a tampered one.

## Known limits

- PDF import renders pages as pictures: words and vectors in a PDF are not editable.
- HTML import is static: scripts never run. A page built by JavaScript arrives as its initial markup, and the panel says so.
- SVG export of an artboard uses `foreignObject`, which vector editors do not read; **SVG assets** exports the drawings themselves.
- Print PDF is RGB.
- Fonts are not converted between formats, and WOFF2 names are read from the file name.
- Video and frames exports are only for artboards that move. They use the existing motion export.
- Comparing returned work is visual and pixel-based. It shows where things differ, not why.
