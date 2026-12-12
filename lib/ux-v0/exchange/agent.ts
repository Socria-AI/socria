// lib/ux-v0/exchange/agent.ts — a design handed to a coding agent: one package it can build from without guessing.
//
// THE PACKAGE (only what applies is made; nothing is a placeholder):
//   PALETTE_HANDOFF.md     what to build, the intent, the non-negotiables, colours, type, layout, behaviour,
//                          accessibility, technical expectations, how to check the result and how to bring it back
//   CREATIVE_BRIEF.md      the owner's brief, decisions, refusals and what must be kept (exchange/brief.ts)
//   DESIGN_SYSTEM.json     Palette's design system document (exchange/tokens.ts)
//   COMPONENTS.md + COMPONENTS/   the parts the design repeats, as HTML, CSS and React (design/handoff.ts)
//   ASSETS/                the pictures the design places, as given
//   FONTS/                 the font files it is drawn with that may travel, fonts.json and FONTS.md (sources, licences)
//   PREVIEWS/              each artboard as Palette draws it (PNG): the reference to match
//   RESPONSIVE_SPEC.md     how the pages reflow (only when the design has pages)
//   INTERACTIONS.md        movement, states and links between screens (only when the design has any)
//   SOURCE/ SPEC/ TOKENS/  each artboard as a working page exactly as designed, a spec of every element, the tokens
//                          as CSS, W3C design tokens and a Tailwind theme (design/handoff.ts)
//   project-manifest.json  what is where, the artboards, the agent it was made for, the format and its version
//   CLAUDE.md / AGENTS.md  for Claude Code and Codex: the file each reads on start, pointing to PALETTE_HANDOFF.md
//   PROMPT.md              the prompt to start the agent with (also shown to copy)
//
// THE AGENT IS TOLD TO PRESERVE, NOT TO REDESIGN: the previews and source pages are the design; faces, colours,
// imagery, layout and copy are fixed unless the owner approves a change, and any deviation must be listed. Everything
// it is told is read from the design — sizes, tokens, faces and their sources, what the owner locked and approved.

import type { DesignArtboard, DesignFont, DesignState } from '../design/doc';
import type { Parse } from '../design/elements';
import { formatOf, sizeLabel } from '../design/formats';
import { componentsOf, facesUsed, handoffFiles, tokensOf, type HandoffFile } from '../design/handoff';
import { sha256Hex } from '../dsi/assets';
import { graphicFont } from '../fonts';
import { agentOf, stackOf, type AgentId, type StackId } from './agents';
import { behaviourOf, reflowOf } from './behaviour';
import { creativeBriefMarkdown } from './brief';
import { slugOf } from './bundle';
import { designSystemDocument } from './tokens';

export const HANDOFF_FORMAT = 'palette.handoff';
export const HANDOFF_VERSION = 1;
export const PROMPT_FILE = 'PROMPT.md';

export interface AgentHandoffInput {
  agent: AgentId;
  stack: StackId;
  name: string;
  state: DesignState;
  /** the artboards handed over (ids), in order */
  artboards: readonly string[];
  /** every picture the design may use: id → data URL */
  assets: ReadonlyMap<string, string>;
  /** the font files it is drawn with (the project's, the brand's): data URLs in src */
  fonts: readonly DesignFont[];
  /** font files of library faces fetched for the package (optional: the browser fetches them) */
  libraryFonts?: readonly { family: string; file: string; bytes: Uint8Array }[];
  /** artboard id → PNG as Palette draws it */
  previews: ReadonlyMap<string, Uint8Array>;
  /** artboard id → element id → box, measured in the browser */
  measured?: Record<string, Record<string, { x: number; y: number; w: number; h: number }>>;
  /** what the person adds for the agent, in their words */
  note?: string;
  parse: Parse;
  now?: number;
}

export interface AgentPackage {
  files: HandoffFile[];
  /** the prompt to start the agent with */
  prompt: string;
  /** the command that starts it in the unpacked folder, when the agent has one */
  command: string | null;
  manifest: Record<string, unknown>;
}

/** Text as it was written, made safe for one line of Markdown: agents read these files raw, so nothing is escaped that
 *  would change a name (KaTeX_Main stays KaTeX_Main); only line breaks and table bars are kept from breaking the layout. */
const md = (s: string) => s.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/');
const code = (s: string) => `\`${s.replace(/`/g, "'")}\``;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const enc = (s: string) => new TextEncoder().encode(s);
const styleOf = (html: string) => [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');

/** Folders of the developer handoff renamed for the agent package, and the references between them rewritten. */
const RENAME: [RegExp, string][] = [
  [/^assets\//, 'ASSETS/'],
  [/^fonts\//, 'FONTS/'],
  [/^artboards\//, 'SOURCE/'],
  [/^spec\//, 'SPEC/'],
  [/^components\//, 'COMPONENTS/'],
  [/^tokens\//, 'TOKENS/'],
];
const relink = (text: string) =>
  text
    .replace(/((?:\.\.\/)+)assets\//g, '$1ASSETS/')
    .replace(/((?:\.\.\/)+)fonts\/fonts\.css/g, '$1FONTS/fonts.css')
    .replace(/((?:\.\.\/)+)tokens\/tokens\.css/g, '$1TOKENS/tokens.css')
    .replace(/\.\.\/artboards\//g, '../SOURCE/');

/** The package (see the head of this file). */
export async function agentPackage(input: AgentHandoffInput): Promise<AgentPackage> {
  const agent = agentOf(input.agent);
  const stack = stackOf(input.stack);
  const now = input.now ?? Date.now();
  const boards = input.artboards.map((id) => input.state.doc.artboards.find((a) => a.id === id)).filter((a): a is DesignArtboard => !!a);
  const doc = { ...input.state.doc, artboards: boards };
  const state: DesignState = { ...input.state, doc };
  // the developer handoff, renamed: SOURCE/ pages, SPEC/, COMPONENTS/, TOKENS/, ASSETS/, FONTS/
  const dev = handoffFiles({ doc, name: input.name, assets: input.assets, measured: input.measured }, input.parse);
  const files: HandoffFile[] = [];
  const slugs = new Map<string, string>();
  for (const f of dev) {
    if (f.path === 'README.md') continue;
    let path = f.path === 'fonts.md' ? 'FONTS/FONTS.md' : f.path;
    for (const [re, to] of RENAME) path = path.replace(re, to);
    const data = typeof f.data === 'string' ? relink(f.data) : f.data;
    files.push({ path, data });
  }
  // which SOURCE folder is which artboard (handoffFiles names them as the README table does: slugged, in order)
  const sourceDirs = [...new Set(files.map((f) => /^SOURCE\/([^/]+)\/index\.html$/.exec(f.path)?.[1]).filter((x): x is string => !!x))];
  boards.forEach((a, i) => slugs.set(a.id, sourceDirs[i] ?? (slugOf(a.name) || a.id)));
  // each source page marked with the artboard it is, so work brought back can be matched to it
  for (const f of files) {
    const m = /^SOURCE\/([^/]+)\/index\.html$/.exec(f.path);
    if (!m || typeof f.data !== 'string') continue;
    const a = boards.find((b) => slugs.get(b.id) === m[1]);
    if (a) f.data = f.data.replace(/<html\b([^>]*)>/i, `<html$1 data-palette-artboard="${a.id}">`);
  }
  // previews
  for (const a of boards) {
    const png = input.previews.get(a.id);
    if (png) files.push({ path: `PREVIEWS/${slugs.get(a.id)}.png`, data: png });
  }
  // fonts: library faces' files when they were fetched, and fonts.json for every face
  const faces = facesUsed(doc);
  for (const lf of input.libraryFonts ?? []) files.push({ path: `FONTS/${lf.file}`, data: lf.bytes });
  const fontFiles = files.filter((f) => /^FONTS\/.+\.(ttf|otf|woff2?)$/i.test(f.path)).map((f) => f.path.slice('FONTS/'.length));
  const projectFonts = new Map(input.fonts.map((f) => [f.family.toLowerCase(), f]));
  const fontsJson = faces.map((f) => {
    const own = projectFonts.get(f.name.toLowerCase());
    const lib = graphicFont(f.name);
    const files = fontFiles.filter((p) => p.toLowerCase().startsWith(slugOf(f.name)));
    return {
      family: f.name,
      source: own ? 'project font file' : f.by === 'library' ? 'Google Fonts' : f.by === 'own' ? 'the company’s own font file' : 'unavailable (drawn in a fallback)',
      ...(f.by === 'library' ? { stylesheet: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f.name).replace(/%20/g, '+')}`, page: `https://fonts.google.com/specimen/${encodeURIComponent(f.name).replace(/%20/g, '+')}`, licence: 'open (SIL OFL, Apache 2.0 or the Ubuntu Font Licence: see its page)', ...(lib?.weights?.length ? { weights: lib.weights, variable: !!lib.variable } : {}) } : {}),
      ...(own ? { licence: own.licence || 'the file states none', ...(own.meta?.copyright ? { copyright: own.meta.copyright } : {}) } : {}),
      files,
      usedOn: f.boards,
    };
  });
  if (faces.length) files.push({ path: 'FONTS/fonts.json', data: `${JSON.stringify({ about: 'The faces this design is set in, where each comes from and its licence. Use exactly these faces.', faces: fontsJson }, null, 2)}\n` });
  // the documents
  const brief = creativeBriefMarkdown(state, input.name);
  if (brief) files.push({ path: 'CREATIVE_BRIEF.md', data: brief });
  files.push({ path: 'DESIGN_SYSTEM.json', data: `${JSON.stringify(designSystemDocument(state, { name: input.name, parse: input.parse, fonts: input.fonts, now }), null, 2)}\n` });
  let comps: ReturnType<typeof componentsOf> = [];
  try {
    comps = componentsOf(doc, input.parse);
  } catch {
    comps = [];
  }
  if (comps.length) files.push({ path: 'COMPONENTS.md', data: componentsMarkdown(comps, boards) });
  const reflow = reflowOf(doc);
  if (reflow.length) files.push({ path: 'RESPONSIVE_SPEC.md', data: responsiveMarkdown(reflow, input.name) });
  const behaviour = behaviourOf(doc, input.parse);
  if (behaviour.length) files.push({ path: 'INTERACTIONS.md', data: interactionsMarkdown(behaviour, input.name) });
  const has = (p: string) => files.some((f) => f.path === p || f.path.startsWith(p));
  const handoff = handoffMarkdown(input, { agent, stack, boards, slugs, faces: fontsJson, comps: comps.length, has, state });
  files.unshift({ path: 'PALETTE_HANDOFF.md', data: handoff });
  const prompt = promptText(input, agent.name, stack.name, has);
  files.push({ path: PROMPT_FILE, data: `${prompt}\n` });
  if (agent.startFile) files.push({ path: agent.startFile, data: startFileText(agent.name) });
  // the manifest
  const sums: Record<string, string> = {};
  for (const f of files) sums[f.path] = await sha256Hex(typeof f.data === 'string' ? enc(f.data) : f.data);
  const manifest: Record<string, unknown> = {
    format: HANDOFF_FORMAT,
    version: HANDOFF_VERSION,
    generator: 'Palette',
    generated: new Date(now).toISOString(),
    agent: { id: agent.id, name: agent.name, ...(agent.startFile ? { reads: agent.startFile } : {}) },
    stack: stack.id,
    project: { name: input.name, kind: state.kind },
    start: 'PALETTE_HANDOFF.md',
    artboards: boards.map((a) => ({
      id: a.id,
      name: a.name,
      width: a.width,
      height: a.height,
      medium: a.medium,
      format: formatOf(a.format)?.label ?? 'custom',
      ...(a.state ? { state: a.state } : {}),
      ...(a.locked ? { locked: true } : {}),
      source: `SOURCE/${slugs.get(a.id)}/index.html`,
      spec: `SPEC/${slugs.get(a.id)}.md`,
      ...(input.previews.has(a.id) ? { preview: `PREVIEWS/${slugs.get(a.id)}.png` } : {}),
    })),
    returnTo: { how: 'PALETTE_HANDOFF.md, “Bringing it back”', match: 'Each SOURCE page carries data-palette-artboard="<id>"; keep it on the page you build for that artboard.' },
    files: sums,
  };
  files.push({ path: 'project-manifest.json', data: `${JSON.stringify(manifest, null, 2)}\n` });
  return { files, prompt, command: agent.command ? agent.command(PROMPT_FILE) : null, manifest };
}

function startFileText(agentName: string): string {
  return [
    '# Design handoff from Palette',
    '',
    `This folder is a design to implement, handed over from Palette for ${agentName}. Before doing anything, read [PALETTE_HANDOFF.md](PALETTE_HANDOFF.md) and follow it: it says what to build, what must not change without the owner's approval, and how to check the result.`,
    '',
    '- The design is in PREVIEWS/ (as drawn) and SOURCE/ (each artboard as a working page). Implement it; do not redesign it.',
    '- Use exactly the faces, colours, pictures, layout and words it uses. Ask before changing any of them, and list every deviation you could not avoid.',
    '',
  ].join('\n');
}

function promptText(input: AgentHandoffInput, agentName: string, stackName: string, has: (p: string) => boolean): string {
  const reads = ['PALETTE_HANDOFF.md', has('CREATIVE_BRIEF.md') ? 'CREATIVE_BRIEF.md' : '', 'DESIGN_SYSTEM.json', has('PREVIEWS/') ? 'the previews in PREVIEWS/' : ''].filter(Boolean);
  return [
    `Implement the design “${input.name}” from this Palette handoff package${input.stack === 'match' ? ' in this project’s existing stack' : ` with ${stackName}`}.`,
    `First read ${reads.slice(0, -1).join(', ')}${reads.length > 1 ? ' and ' : ''}${reads.at(-1)}. The previews and the pages in SOURCE/ are the approved design: implement them faithfully — the same typefaces, colours, imagery, layout and words. Do not redesign, restyle or substitute anything; if something cannot be done exactly, ask me first and say why.`,
    'When you are done, compare your result with each preview at its artboard size, fix what differs, and list any differences that remain in PALETTE_RETURN.md.',
    ...(input.note?.trim() ? ['', `Also, from the designer: ${input.note.trim().slice(0, 1500)}`] : []),
  ].join('\n');
}

function handoffMarkdown(
  input: AgentHandoffInput,
  x: { agent: ReturnType<typeof agentOf>; stack: ReturnType<typeof stackOf>; boards: DesignArtboard[]; slugs: Map<string, string>; faces: { family: string; source: string; licence?: string; files: string[]; usedOn: string[] }[]; comps: number; has: (p: string) => boolean; state: DesignState },
): string {
  const { boards, slugs, state, has } = x;
  const m = state.memory;
  const L: string[] = [];
  L.push(`# Build “${md(input.name)}” — a handoff from Palette`, '');
  L.push(`For ${x.agent.name}. This package holds a design made in Palette and everything needed to implement it exactly. Read this file first; it points to the rest.`, '');
  // 1. what
  L.push('## What you are building', '');
  const kinds = [...new Set(boards.map((a) => (a.medium === 'web' ? 'web page or app screen' : a.medium === 'print' ? 'print piece' : 'screen graphic')))];
  L.push(`A ${md(state.kind || 'design')} project: ${plural(boards.length, 'artboard')} (${kinds.join(', ')}).`, '');
  L.push('| Artboard | Format | Size | Status | Preview | Working page | Spec |', '| --- | --- | --- | --- | --- | --- | --- |');
  for (const a of boards) {
    const s = slugs.get(a.id)!;
    const f = formatOf(a.format);
    L.push(`| ${md(a.name)} | ${f ? md(f.label) : 'custom'} | ${a.width} × ${a.height} px${a.medium === 'print' ? ` (${sizeLabel(a)})` : ''} | ${a.state === 'approved' ? '**approved**' : a.state ?? 'draft'}${a.locked ? ', locked' : ''} | ${input.previews.has(a.id) ? `[PREVIEWS/${s}.png](PREVIEWS/${s}.png)` : '—'} | [SOURCE/${s}/](SOURCE/${s}/index.html) | [SPEC/${s}.md](SPEC/${s}.md) |`);
  }
  L.push('');
  const firstLine = m.brief.split('\n').map((l) => l.trim()).find((l) => l && !/^(what it is|what it is for|no words were given)/i.test(l));
  if (firstLine) L.push(`In the owner's words: ${md(firstLine.replace(/^in their words[^:]*:\s*/i, '').slice(0, 600))}`, '');
  if (has('CREATIVE_BRIEF.md')) L.push('The whole brief — every decision taken and every proposal turned down — is in [CREATIVE_BRIEF.md](CREATIVE_BRIEF.md).', '');
  // 2. intent and the rule
  L.push('## The creative direction is decided', '');
  L.push('The previews in `PREVIEWS/` (Palette’s own rendering) and the working pages in `SOURCE/` (each artboard’s exact HTML and CSS) **are the approved direction**. Your job is to implement them faithfully in production code — not to improve, restyle, modernise or reinterpret them.', '');
  const approved = boards.filter((a) => a.state === 'approved');
  if (approved.length) L.push(`Approved by the owner, and final: ${approved.map((a) => `“${md(a.name)}”`).join(', ')}.`, '');
  if (m.rejected.length) L.push('Turned down by the owner — do not reintroduce:', '', ...m.rejected.slice(0, 12).map((r) => `- ${md(r)}`), '');
  // 3. non-negotiables
  L.push('## What must not change without the owner’s approval', '');
  const faceNames = x.faces.map((f) => f.family);
  L.push(`- **Typefaces**: ${faceNames.length ? faceNames.map(code).join(', ') : 'none named (the design uses the browser default)'} — exactly these, no substitutes and no “similar” faces. ${has('FONTS/') ? 'Where they come from and their licences: `FONTS/fonts.json`.' : ''}`);
  const colours = tokensOf(state.doc.tokens).filter((t) => t.type === 'color');
  L.push(`- **Colours**: ${colours.length ? `the ${plural(colours.length, 'colour token')} below and the values the pages write — no others, no “close enough” values` : 'exactly the values the pages write (`SOURCE/*/styles.css`)'}.`);
  L.push('- **Layout**: the sizes, positions and relationships in the previews and `SPEC/`. Spacing, alignment and proportions are design decisions, not suggestions.');
  L.push(`- **Imagery**: only the pictures in ${has('ASSETS/') ? '`ASSETS/`' : 'the design (it places no picture files)'} — no stock replacements, no generated stand-ins, no cropping beyond what the design does.`);
  L.push('- **Words**: the text on the artboards is the copy. Words in square brackets ([Date], [Venue]) are stand-ins the owner will replace: keep them as obvious placeholders.');
  const locks = boards.flatMap((a) => (a.locks ?? []).map((l) => `“${md(l.what)}” on “${md(a.name)}”`));
  if (locks.length) L.push(`- **Locked elements** (protected by the owner): ${locks.join(', ')} — reproduce them exactly.`);
  if (m.pins?.faces?.length || m.pins?.colours?.length) L.push(`- **Kept by the owner across the project**: ${[m.pins.faces?.length ? `faces ${m.pins.faces.map(md).join(', ')}` : '', m.pins.colours?.length ? `colours ${m.pins.colours.join(', ')}` : ''].filter(Boolean).join('; ')}.`);
  L.push('', 'If any of these cannot be done exactly (a face you cannot load, a layout the platform cannot draw), stop and ask, saying what and why. Every deviation you make must be listed in `PALETTE_RETURN.md` (see the end).', '');
  // 4. colours
  if (colours.length) {
    L.push('## Colours', '', 'Tokens from `TOKENS/tokens.css` (also as W3C design tokens in `TOKENS/tokens.json` and `DESIGN_SYSTEM.json`):', '', '| Token | Value |', '| --- | --- |');
    for (const c of colours.slice(0, 40)) L.push(`| \`${c.name}\` | \`${c.value.replace(/\|/g, '\\|')}\` |`);
    if (colours.length > 40) L.push(`| … | ${colours.length - 40} more in TOKENS/tokens.css |`);
    L.push('');
  }
  // 5. typography
  L.push('## Typography', '');
  if (x.faces.length) {
    for (const f of x.faces) L.push(`- ${code(f.family)} — ${f.source}${f.licence ? `; licence: ${md(f.licence)}` : ''}${f.files.length ? `; files: ${f.files.map((p) => `\`FONTS/${p}\``).join(', ')}` : ''}${f.usedOn.length ? `; on ${f.usedOn.map(md).join(', ')}` : ''}.`);
    const sizes = new Map<string, number>();
    for (const a of boards) for (const s of styleOf(a.html).matchAll(/font-size\s*:\s*([^;}]+)/gi)) sizes.set(s[1].trim(), (sizes.get(s[1].trim()) ?? 0) + 1);
    if (sizes.size) L.push('', `Sizes the design sets: ${[...sizes.keys()].slice(0, 24).map((s) => `\`${s.replace(/\|/g, '')}\``).join(', ')}. Weights, line heights and letter spacing are per element in \`SPEC/\`.`);
    L.push('');
  } else L.push('The design names no typeface.', '');
  // 6. layout and responsive
  L.push('## Layout and sizes', '');
  L.push('Each artboard’s exact structure is its working page (`SOURCE/<name>/index.html` with `styles.css`); `SPEC/<name>.md` lists every element with its words, its box (where it was measured) and its styles and tokens. Match them at the artboard size first; only then adapt.', '');
  const web = boards.filter((a) => a.medium === 'web');
  if (web.length) L.push(`${plural(web.length, 'artboard is a page', 'artboards are pages')}: how ${web.length === 1 ? 'it reflows' : 'they reflow'} is in [RESPONSIVE_SPEC.md](RESPONSIVE_SPEC.md).`, '');
  const fixed = boards.filter((a) => a.medium !== 'web');
  if (fixed.length) L.push(`${plural(fixed.length, 'artboard is', 'artboards are')} fixed-size (${[...new Set(fixed.map((a) => a.medium))].join(', ')}): output ${fixed.length === 1 ? 'it' : 'them'} at exactly the size given${fixed.some((a) => a.medium === 'print') ? ', print at the physical size with its bleed' : ''}.`, '');
  // 7. components, behaviour
  if (x.comps) L.push('## Components', '', `The design repeats ${plural(x.comps, 'part')}: build ${x.comps === 1 ? 'it' : 'them'} once and reuse ${x.comps === 1 ? 'it' : 'them'}. See [COMPONENTS.md](COMPONENTS.md); each has HTML, CSS and a React version in \`COMPONENTS/\`.`, '');
  if (has('INTERACTIONS.md')) L.push('## Interactions and motion', '', 'Every animation, transition, hover or focus state and link between screens the design defines is in [INTERACTIONS.md](INTERACTIONS.md). Implement those; add no others.', '');
  // 8. assets
  if (has('ASSETS/')) L.push('## Pictures', '', 'In `ASSETS/`, named by the id the design refers to them with (`asset:<id>` in Palette, `../../ASSETS/<id>.<ext>` in the working pages). Use them as they are.', '');
  // 9. accessibility
  L.push('## Accessibility (required)', '');
  const noAlt = boards.reduce((n, a) => n + [...a.html.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/gi)].length, 0);
  const tiny = boards.some((a) => /font-size\s*:\s*([0-9]|1[01])(\.\d+)?px/i.test(styleOf(a.html)) && a.medium !== 'print');
  const moves = boards.some((a) => a.seconds || /@keyframes|animation\s*:/i.test(a.html));
  L.push('- Meet WCAG 2.1 AA: text contrast at least 4.5 : 1 (3 : 1 for large text), every function reachable and visible by keyboard, visible focus, meaningful order.');
  L.push('- Use real text, never pictures of text; headings, lists, buttons and links as their HTML elements; the page language set.');
  L.push(`- Every meaningful picture needs alternative text${noAlt ? ` — ${plural(noAlt, 'picture')} in the design ${noAlt === 1 ? 'has' : 'have'} none yet: write ${noAlt === 1 ? 'it' : 'them'} from what ${noAlt === 1 ? 'it shows' : 'they show'}, or mark decorative ones with alt=""` : ''}.`);
  if (tiny) L.push('- The design sets some text below 12px: keep it legible (it may be a deliberate small label — keep the size, but never below what the platform can render crisply, and never for running text).');
  if (moves) L.push('- The design moves: honour `prefers-reduced-motion` by stopping or reducing the motion, without losing content.');
  L.push('- If meeting any of these would change the design, ask first.', '');
  // 10. technical
  L.push('## Technical expectations', '');
  L.push(`- Build with: **${md(x.stack.name)}** — ${md(x.stack.note)}`);
  L.push('- Use the tokens as CSS custom properties (`TOKENS/tokens.css`) rather than copying raw values; `TOKENS/tailwind.theme.js` is a Tailwind theme of the same tokens.');
  L.push('- Load the faces from their stated source (Google Fonts stylesheet, or the files in `FONTS/` with `FONTS/fonts.css`).');
  L.push('- Keep the code clean and conventional for the stack; add no dependencies the design does not need.');
  L.push('- The working pages in `SOURCE/` are reference implementations of each artboard: their markup and CSS are a correct starting point, not code to keep verbatim (they scope everything under `.sx-root`).', '');
  for (const e of x.agent.extra) L.push(`- ${e}`);
  if (x.agent.extra.length) L.push('');
  if (input.note?.trim()) L.push('## From the designer', '', ...input.note.trim().slice(0, 2000).split('\n').map((l) => `> ${l}`), '');
  // 11. verify
  L.push('## Checking your work', '');
  L.push('1. Open each `SOURCE/<name>/index.html` in a browser: that is the design, drawn.');
  L.push('2. Render your implementation at each artboard’s width (and height, for fixed sizes) and compare it with `PREVIEWS/<name>.png` side by side: type, colour, spacing, alignment, pictures, words.');
  L.push('3. Fix what differs. Differences you cannot remove go in `PALETTE_RETURN.md` with the reason.', '');
  // 12. bring back
  L.push('## Bringing it back to Palette', '');
  L.push('The owner will compare your result with the design in Palette. To make that exact:', '');
  L.push('- Put a screenshot of each implemented artboard, at its size, in `returned/` named like its preview (`returned/<name>.png`).');
  L.push('- Where you build a static page for an artboard, keep `data-palette-artboard="<id>"` on its `<html>` element (the SOURCE pages carry it) and put the built HTML (with its CSS beside it) in `returned/`.');
  L.push('- If you change any token or picture, put the new `tokens.json` or the picture (same file name as in `ASSETS/`) in `returned/`.');
  L.push('- Write `PALETTE_RETURN.md`: what you built, where, and every deviation from the design with why.');
  L.push('- Zip the `returned/` folder (or the whole package) and import it in Palette: nothing is replaced until the owner compares and approves.', '');
  return `${L.join('\n').trimEnd()}\n`;
}

function componentsMarkdown(comps: ReturnType<typeof componentsOf>, boards: DesignArtboard[]): string {
  const names = new Map(boards.map((a) => [a.id, a.name]));
  const L = ['# Components', '', 'The parts the design repeats, found by the structure of its markup (the same element holding the same children twice or more). Build each once and reuse it. Each is in `COMPONENTS/` as `<Name>.html` (its markup), `<Name>.css` (the rules that style it) and `<Name>.tsx` (a React component taking its words, pictures and links as props).', ''];
  // (a part contains another when the other's root class appears inside it, below its own root element)
  const body = (html: string) => html.replace(/^\s*<!--[\s\S]*?-->\s*/, '');
  const rootClass = (html: string) => /^<[a-z][\w-]*\b[^>]*\bclass="([^"]+)"/i.exec(body(html))?.[1].split(/\s+/)[0] ?? null;
  const inside = (html: string) => body(html).slice(body(html).indexOf('>') + 1);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  L.push('| Component | Uses | On | Contains |', '| --- | --- | --- | --- |');
  for (const c of comps) {
    const inner = comps
      .filter((o) => {
        const cls = rootClass(o.html);
        return o !== c && !!cls && new RegExp(`class="(?:[^"]*\\s)?${esc(cls)}(?:\\s[^"]*)?"`).test(inside(c.html));
      })
      .map((o) => o.name);
    L.push(`| [${c.name}](COMPONENTS/${c.name}.tsx) | ${c.count} | ${c.artboards.map((id) => md(names.get(id) ?? id)).join(', ')} | ${inner.join(', ') || '—'} |`);
  }
  L.push('');
  for (const c of comps) {
    const props = /interface \w+Props \{([\s\S]*?)\n\}/.exec(c.tsx)?.[1];
    L.push(`## ${c.name}`, '', `Used ${c.count} times on ${c.artboards.map((id) => md(names.get(id) ?? id)).join(', ')}.`, '');
    if (props)
      L.push(
        'Props:',
        '',
        ...props
          .split('\n')
          .map((l) => /^\s*(\w+)\??:\s*([^;]+);/.exec(l))
          .filter((x): x is RegExpExecArray => !!x)
          .map((x) => `- \`${x[1]}\` (${x[2]})`),
        '',
      );
  }
  return `${L.join('\n').trimEnd()}\n`;
}

function responsiveMarkdown(rows: ReturnType<typeof reflowOf>, name: string): string {
  const L = [`# Responsive behaviour — ${md(name)}`, ''];
  L.push('How each page reflows, read from its own CSS. A page is designed at the width given; it must stay faithful there, and follow these rules on other screens. Where the design says nothing for a width, keep its proportions and let the content stack in reading order — never redesign it.', '');
  for (const r of rows) {
    const a = r.artboard;
    L.push(`## ${md(a.name)}`, '', `- Designed at **${a.width} px** wide (${a.height} px tall as drawn; the page is as tall as its content).`);
    L.push(`- Built with: ${r.fluid.length ? r.fluid.join(', ') : 'fixed sizes only'}.`);
    if (!r.conditions.length) L.push('- It sets no breakpoints of its own. On a narrower screen: keep the column structure while it fits, then stack columns in reading order, step type down proportionally and never let anything run wider than the screen.', '');
    else {
      L.push('- Its own conditions:', '');
      for (const c of r.conditions) {
        L.push(`  - \`${c.when.replace(/`/g, '')}\`:`);
        for (const ch of c.changes.slice(0, 16)) L.push(`    - \`${ch.selector.replace(/`/g, '')}\` → ${ch.props.slice(0, 8).map((p) => `\`${p.replace(/`/g, '')}\``).join(', ')}`);
      }
      L.push('');
    }
  }
  return `${L.join('\n').trimEnd()}\n`;
}

function interactionsMarkdown(rows: ReturnType<typeof behaviourOf>, name: string): string {
  const L = [`# Interactions and motion — ${md(name)}`, ''];
  L.push('Every movement, state and link the design defines, read from its CSS and markup. Implement these as written; add no other animation or interaction.', '');
  for (const b of rows) {
    L.push(`## ${md(b.artboard.name)}`, '');
    if (b.seconds) L.push(`- A motion piece: ${b.seconds} s long; its animations play over that time.`);
    if (b.keyframes.length) L.push(`- Keyframes: ${b.keyframes.map((k) => `\`${k}\``).join(', ')} (in its styles: \`SOURCE/…/styles.css\`).`);
    for (const a of b.animations.slice(0, 20)) L.push(`- Animation on \`${a.selector.replace(/`/g, '')}\`: \`${a.value.replace(/`/g, '')}\``);
    for (const t of b.transitions.slice(0, 20)) L.push(`- Transition on \`${t.selector.replace(/`/g, '')}\`: \`${t.value.replace(/`/g, '')}\``);
    for (const s of b.states.slice(0, 20)) L.push(`- State \`${s.selector.replace(/`/g, '')}\`: ${s.props.slice(0, 6).map((p) => `\`${p.replace(/`/g, '')}\``).join(', ')}`);
    for (const l of b.links.slice(0, 30)) L.push(`- Link: “${md(l.text)}” goes to the artboard “${md(l.to)}”.`);
    if ((b.seconds || b.animations.length || b.keyframes.length) && !b.reducedMotion) L.push('- It does not yet say what happens under `prefers-reduced-motion`: stop or reduce the motion there.');
    L.push('');
  }
  return `${L.join('\n').trimEnd()}\n`;
}
