// lib/ux-v0/exchange/bundle.ts — a Palette project as one portable file, and that file opened again.
//
// A BUNDLE is a ZIP (named .palette, a ZIP all the same) holding everything a project is: its brief, decisions and
// what was turned down; its artboards (the HTML and CSS they are), shared tokens and history of versions; its pictures
// and font files as files; its design system as Palette's design system document; and, for a person or a tool reading
// it without Palette, each artboard as a page that opens in a browser and a README. palette-project.json, the
// manifest, says what is where, which version of the format it is (format "palette.project", version 1) and the SHA-256
// of every file, so a damaged or altered bundle is found before it is opened.
//
// OPENING ONE never touches the project open now: it becomes a new project. Its pictures and fonts are stored afresh
// in this browser (new addresses, so nothing collides with what is here), every file is checked against the manifest,
// and the design is read through the same normalizer as every saved project — a bundle cannot carry anything a project
// could not hold. What is missing or does not match is said, and left out.

import type { DesignArtboard, DesignAsset, DesignFont, DesignState } from '../design/doc';
import { normalizeDesignState } from '../design/doc';
import { baseCss, facesFor, scopeCss, scopeFragment } from '../design/frame';
import type { Parse } from '../design/elements';
import { sha256Hex } from '../dsi/assets';
import { commonRoot, type ArchiveEntry } from './archive';
import { creativeBriefMarkdown } from './brief';
import { designSystemDocument } from './tokens';

export const BUNDLE_FORMAT = 'palette.project';
export const BUNDLE_VERSION = 1;
export const MANIFEST = 'palette-project.json';

export interface BundleOptions {
  /** the conversation with the designer */
  conversation: boolean;
  /** every earlier version (the design as it is now is always there) */
  history: boolean;
}

export interface BundleInput {
  name: string;
  state: DesignState;
  /** pictures the design uses that are not the project's own (the brand's, the company library's) */
  shared?: readonly DesignAsset[];
  /** font files the design is drawn with that are not the project's own (the brand's, the company's) */
  sharedFonts?: readonly DesignFont[];
  /** a picture's bytes, wherever it is kept */
  bytesOf: (src: string) => Promise<{ bytes: Uint8Array; mime: string } | null>;
  /** artboard id → a PNG of it as drawn (optional: made in the browser) */
  previews?: ReadonlyMap<string, Uint8Array>;
  /** a snapshot of the registry design system the project is built in, when it is linked to one */
  linkedSystem?: { name: string; json: unknown } | null;
  options: BundleOptions;
  parse: Parse;
  now?: number;
}

export interface BundleFile {
  path: string;
  data: string | Uint8Array;
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
const FONT_EXT: Record<DesignFont['format'], string> = { truetype: 'ttf', opentype: 'otf', woff: 'woff', woff2: 'woff2' };
export const slugOf = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
const unique = (used: Set<string>, base: string) => {
  let s = base || 'item';
  for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
  used.add(s);
  return s;
};
const enc = (s: string) => new TextEncoder().encode(s);

/** Data URL → bytes (null when it is not one). */
export function dataUrlBytes(url: string): { bytes: Uint8Array; mime: string } | null {
  const m = /^data:([\w/+.-]+)(;charset=[\w-]+)?(;base64)?,(.*)$/s.exec(url);
  if (!m) return null;
  if (m[3]) {
    const s = atob(m[4].replace(/\s+/g, ''));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return { bytes: out, mime: m[1] };
  }
  return { bytes: enc(decodeURIComponent(m[4])), mime: m[1] };
}

/** An artboard as a page that opens on its own, its pictures and fonts read from the files beside it. */
export function standalonePage(a: DesignArtboard, tokens: string, o: { asset: (id: string) => string | null; fontCss?: string; marker?: boolean }): string {
  const fonts = facesFor(a, tokens);
  const page = a.medium === 'web';
  const assets = new Map<string, string>();
  for (const m of `${a.html}${tokens}`.matchAll(/asset:([A-Za-z0-9_-]{1,40})/g)) {
    const p = o.asset(m[1]);
    if (p) assets.set(m[1], p);
  }
  return [
    '<!doctype html>',
    `<html lang="en"${o.marker ? ` data-palette-artboard="${a.id}"` : ''}><head><meta charset="utf-8">`,
    `<meta name="viewport" content="width=${page ? 'device-width' : a.width}, initial-scale=1">`,
    `<title>${a.name.replace(/[<&]/g, '')}</title>`,
    fonts.href ? `<link rel="stylesheet" href="${fonts.href}">` : '',
    o.fontCss ? `<style>${o.fontCss}</style>` : '',
    `<style>${page ? `html,body{margin:0;padding:0}.sx-root{position:relative;width:${a.width}px;max-width:100%;min-height:${a.height}px;margin:0 auto}.sx-root *,.sx-root *::before,.sx-root *::after{box-sizing:border-box}` : baseCss(a.width, a.height)}</style>`,
    tokens ? `<style>${scopeCss(scopeFragment(tokens, assets))}</style>` : '',
    '</head><body>',
    `<div class="sx-root">${scopeFragment(a.html, assets).replace(/\sdata-sx="e\d+"/g, '')}</div>`,
    '</body></html>',
  ]
    .filter(Boolean)
    .join('\n');
}

const assetRefs = (s: string) => new Set([...s.matchAll(/asset:([A-Za-z0-9_-]{1,40})/g)].map((m) => m[1]));

/** The bundle's files (see the head of this file), the manifest last written, and what could not be included. */
export async function bundleFiles(input: BundleInput): Promise<{ files: BundleFile[]; manifest: Record<string, unknown>; missing: string[] }> {
  const { state, name } = input;
  const now = input.now ?? Date.now();
  const files: BundleFile[] = [];
  const missing: string[] = [];
  // pictures: the project's own, and any shared ones the design (or its history) uses
  const used = new Set<string>();
  for (const a of state.doc.artboards) for (const id of assetRefs(a.html)) used.add(id);
  for (const id of assetRefs(state.doc.tokens)) used.add(id);
  if (input.options.history) for (const v of state.versions) for (const a of v.doc.artboards) for (const id of assetRefs(a.html)) used.add(id);
  const own = new Set(state.assets.map((a) => a.id));
  const pictures = [...state.assets.map((a) => ({ a, origin: 'project' as const })), ...(input.shared ?? []).filter((a) => used.has(a.id) && !own.has(a.id)).map((a) => ({ a, origin: 'brand' as const }))];
  const assetRows: Record<string, unknown>[] = [];
  const assetFile = new Map<string, string>();
  const takenNames = new Set<string>();
  for (const { a, origin } of pictures) {
    const got = await input.bytesOf(a.src).catch(() => null);
    if (!got || !got.bytes.length) {
      missing.push(`the picture “${a.name}” (${a.id}): its file is not in this browser`);
      continue;
    }
    const file = `assets/${unique(takenNames, `${a.id}`)}.${EXT[got.mime] ?? 'bin'}`;
    files.push({ path: file, data: got.bytes });
    assetFile.set(a.id, file);
    assetRows.push({ id: a.id, name: a.name, file, mime: got.mime, bytes: got.bytes.length, sha256: await sha256Hex(got.bytes), width: a.width, height: a.height, origin, ...(a.note ? { note: a.note } : {}) });
  }
  // fonts: the project's own files, and any shared ones the design is drawn with
  const fonts = [...(state.fonts ?? []).map((f) => ({ f, origin: 'project' as const })), ...(input.sharedFonts ?? []).filter((f) => !(state.fonts ?? []).some((x) => x.family === f.family && x.weight === f.weight && x.italic === f.italic)).map((f) => ({ f, origin: 'brand' as const }))];
  const fontRows: Record<string, unknown>[] = [];
  const fontFile = new Map<string, string>();
  const fontNames = new Set<string>();
  for (const { f, origin } of fonts) {
    const got = await input.bytesOf(f.src).catch(() => null);
    if (!got || !got.bytes.length) {
      missing.push(`the font “${f.family}” ${f.weight}${f.italic ? ' italic' : ''}: its file is not in this browser`);
      continue;
    }
    const file = `fonts/${unique(fontNames, `${slugOf(f.family) || 'font'}-${f.weight}${f.italic ? '-italic' : ''}`)}.${FONT_EXT[f.format]}`;
    files.push({ path: file, data: got.bytes });
    fontFile.set(f.id, file);
    fontRows.push({ id: f.id, family: f.family, weight: f.weight, italic: f.italic, format: f.format, file, bytes: got.bytes.length, sha256: await sha256Hex(got.bytes), licence: f.licence || '', origin, ...(f.meta ? { meta: f.meta } : {}) });
  }
  // the state, its files referred to by path
  const kept = fontRows.map((r) => {
    const f = fonts.find((x) => x.f.id === r.id)!.f;
    return { ...f, src: `bundle:${String(r.file)}` };
  });
  const st: DesignState = {
    ...state,
    assets: pictures.filter(({ a }) => assetFile.has(a.id)).map(({ a }) => ({ ...a, src: `bundle:${assetFile.get(a.id)}` })),
    fonts: kept,
    ...(input.options.history ? {} : { versions: [], at: -1 }),
    ...(input.options.conversation ? {} : { turns: [] }),
  };
  files.push({ path: 'design/state.json', data: `${JSON.stringify(st, null, 1)}\n` });
  files.push({ path: 'design/tokens.css', data: state.doc.tokens.trim() ? `${state.doc.tokens.trim()}\n` : `/* ${name} sets no shared tokens. */\n` });
  // readable pages, a design system document, the brief
  const fontCss = fontRows.map((r) => `@font-face{font-family:'${String(r.family).replace(/['\\]/g, '')}';font-weight:${r.weight};font-style:${r.italic ? 'italic' : 'normal'};src:url(../../${r.file}) format('${r.format}')}`).join('\n');
  const pageRows: Record<string, unknown>[] = [];
  const pageNames = new Set<string>();
  for (const a of state.doc.artboards) {
    const slug = unique(pageNames, slugOf(a.name) || a.id);
    const path = `design/artboards/${slug}.html`;
    files.push({ path, data: standalonePage(a, state.doc.tokens, { asset: (id) => (assetFile.has(id) ? `../../${assetFile.get(id)}` : null), fontCss, marker: true }) });
    const preview = input.previews?.get(a.id);
    if (preview) files.push({ path: `previews/${slug}.png`, data: preview });
    pageRows.push({ id: a.id, name: a.name, file: path, ...(preview ? { preview: `previews/${slug}.png` } : {}), width: a.width, height: a.height, format: a.format, medium: a.medium, ...(a.state ? { state: a.state } : {}) });
  }
  files.push({ path: 'design-system/design-system.json', data: `${JSON.stringify(designSystemDocument(state, { name, parse: input.parse, fonts: state.fonts, now }), null, 2)}\n` });
  if (input.linkedSystem) files.push({ path: 'design-system/linked-system.json', data: `${JSON.stringify(input.linkedSystem.json, null, 2)}\n` });
  const brief = creativeBriefMarkdown(state, name);
  if (brief) files.push({ path: 'CREATIVE_BRIEF.md', data: brief });
  files.push({ path: 'README.md', data: bundleReadme(name, state, pageRows.length, assetRows.length, fontRows.length, input.options, missing) });
  // the manifest, with every file's checksum
  const sums: Record<string, string> = {};
  for (const f of files) sums[f.path] = await sha256Hex(typeof f.data === 'string' ? enc(f.data) : f.data);
  const manifest: Record<string, unknown> = {
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    generator: 'Palette',
    exported: new Date(now).toISOString(),
    project: { name, kind: state.kind, format: state.format, artboards: state.doc.artboards.length, versions: input.options.history ? state.versions.length : 0 },
    state: 'design/state.json',
    tokens: 'design/tokens.css',
    designSystem: 'design-system/design-system.json',
    ...(input.linkedSystem ? { linkedSystem: { name: input.linkedSystem.name, file: 'design-system/linked-system.json' } } : {}),
    ...(brief ? { brief: 'CREATIVE_BRIEF.md' } : {}),
    includes: { history: input.options.history, conversation: input.options.conversation },
    artboards: pageRows,
    assets: assetRows,
    fonts: fontRows,
    ...(missing.length ? { missing } : {}),
    files: sums,
  };
  files.push({ path: MANIFEST, data: `${JSON.stringify(manifest, null, 2)}\n` });
  return { files, manifest, missing };
}

function bundleReadme(name: string, s: DesignState, pages: number, pics: number, fonts: number, o: BundleOptions, missing: string[]): string {
  const L = [`# ${name} — a Palette project`, ''];
  L.push('This file is a whole Palette project. Open it in Palette (Import, or drop it on the workspace) to continue the work: it opens as a new project, and nothing in it overwrites anything.', '');
  L.push('Without Palette, everything here is ordinary files:', '');
  L.push(`- \`design/artboards/\` — ${pages} artboard${pages === 1 ? '' : 's'}, each a web page that opens in a browser.`);
  L.push('- `design/tokens.css` — the shared tokens (CSS custom properties), as the design writes them.');
  L.push('- `design-system/design-system.json` — the design system: colours, type and where each face comes from, spacing, the rules set, the components, and the tokens as W3C design tokens.');
  if (pics) L.push(`- \`assets/\` — ${pics} picture${pics === 1 ? '' : 's'}, as they were given.`);
  if (fonts) L.push(`- \`fonts/\` — ${fonts} font file${fonts === 1 ? '' : 's'}; their licences are their own (see palette-project.json).`);
  if (s.memory.brief || s.memory.decisions.length) L.push('- `CREATIVE_BRIEF.md` — what is being made, the decisions taken and what was turned down.');
  L.push('- `design/state.json` — the project as Palette keeps it (artboards, versions, conversation, memory).');
  L.push('- `palette-project.json` — the manifest: what is where, and the SHA-256 of every file.', '');
  L.push(`Included: the design as it is now${o.history ? ', every earlier version' : ' (earlier versions were left out)'}${o.conversation ? ', the conversation with the designer' : ' (the conversation was left out)'}.`);
  if (missing.length) L.push('', 'Not included (their files were not available when the bundle was made):', '', ...missing.map((m) => `- ${m}`));
  return `${L.join('\n')}\n`;
}

// ── opening one ──

export interface OpenedBundle {
  name: string;
  state: DesignState;
  /** what was read, left out or did not match, in words */
  notes: string[];
  /** the manifest's project block, for showing before opening */
  summary: { artboards: number; versions: number; assets: number; fonts: number; exported: string; history: boolean; conversation: boolean };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Whether these files are a Palette bundle (its manifest at the top, or in the one folder everything sits in). */
export function bundleManifestPath(paths: readonly string[]): string | null {
  const root = commonRoot(paths);
  return paths.includes(`${root}${MANIFEST}`) ? `${root}${MANIFEST}` : paths.includes(MANIFEST) ? MANIFEST : null;
}

/** A bundle read (see the head of this file); `store` keeps a file's bytes in this browser and returns its address. */
export async function openBundle(entries: readonly ArchiveEntry[], o: { store: (bytes: Uint8Array, mime: string, name: string) => Promise<string | null>; peek?: boolean }): Promise<OpenedBundle | { error: string }> {
  const path = bundleManifestPath(entries.map((e) => e.path));
  if (!path) return { error: 'This archive is not a Palette project: it has no palette-project.json.' };
  const root = path.slice(0, path.length - MANIFEST.length);
  const at = new Map(entries.map((e) => [e.path.slice(root.length), e.bytes] as const).filter(([p]) => !!p));
  let manifest: unknown;
  try {
    manifest = JSON.parse(new TextDecoder().decode(at.get(MANIFEST)));
  } catch {
    return { error: 'Its manifest (palette-project.json) is not valid JSON: the bundle is damaged.' };
  }
  if (!isObj(manifest) || manifest.format !== BUNDLE_FORMAT) return { error: 'Its manifest does not say it is a Palette project (format "palette.project").' };
  if (typeof manifest.version !== 'number' || !Number.isInteger(manifest.version) || manifest.version < 1) return { error: 'Its manifest has no valid version.' };
  if (manifest.version > BUNDLE_VERSION) return { error: `It was made by a newer Palette (bundle version ${manifest.version}; this Palette reads up to ${BUNDLE_VERSION}). Update Palette to open it.` };
  const notes: string[] = [];
  // every file against its checksum
  const sums = isObj(manifest.files) ? manifest.files : {};
  const bad = new Set<string>();
  for (const [p, want] of Object.entries(sums)) {
    const b = at.get(p);
    if (!b) {
      bad.add(p);
      continue;
    }
    if (typeof want !== 'string' || (await sha256Hex(b)) !== want) bad.add(p);
  }
  const statePath = typeof manifest.state === 'string' ? manifest.state : 'design/state.json';
  if (bad.has(statePath) || !at.has(statePath)) return { error: `The project inside it (${statePath}) is missing or does not match its checksum: the bundle is damaged or was changed.` };
  if (bad.size) notes.push(`${bad.size} file${bad.size === 1 ? '' : 's'} missing or not matching ${bad.size === 1 ? 'its' : 'their'} checksum, left out: ${[...bad].slice(0, 6).join(', ')}${bad.size > 6 ? '…' : ''}.`);
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(at.get(statePath)));
  } catch {
    return { error: 'The project inside it is not valid JSON.' };
  }
  const proj = isObj(manifest.project) ? manifest.project : {};
  const includes = isObj(manifest.includes) ? manifest.includes : {};
  const summary = {
    artboards: Number(proj.artboards) || 0,
    versions: Number(proj.versions) || 0,
    assets: Array.isArray(manifest.assets) ? manifest.assets.length : 0,
    fonts: Array.isArray(manifest.fonts) ? manifest.fonts.length : 0,
    exported: typeof manifest.exported === 'string' ? manifest.exported.slice(0, 40) : '',
    history: includes.history === true,
    conversation: includes.conversation === true,
  };
  const name = (typeof proj.name === 'string' && proj.name.trim() ? proj.name.trim() : 'Imported project').slice(0, 120);
  if (!isObj(raw)) return { error: 'The project inside it is not a Palette design.' };
  // its files stored afresh here; an address into the bundle that is not there is dropped
  const stored = new Map<string, string>();
  const keep = async (src: unknown, mime: string, label: string): Promise<string | null> => {
    if (typeof src !== 'string') return null;
    if (!src.startsWith('bundle:')) return /^data:/.test(src) ? src : null;
    const p = src.slice('bundle:'.length);
    if (stored.has(p)) return stored.get(p)!;
    const b = at.get(p);
    if (!b || bad.has(p)) return null;
    if (o.peek) return `data:${mime};base64,`;
    const addr = await o.store(b, mime, label).catch(() => null);
    if (addr) stored.set(p, addr);
    return addr;
  };
  const rows = (k: 'assets' | 'fonts') => new Map((Array.isArray(manifest[k]) ? (manifest[k] as unknown[]) : []).filter(isObj).map((r) => [String(r.id), r]));
  const assetRows = rows('assets');
  const fontRows = rows('fonts');
  const assets: unknown[] = [];
  let lostPics = 0;
  for (const a of Array.isArray(raw.assets) ? raw.assets : []) {
    if (!isObj(a)) continue;
    const mime = String(assetRows.get(String(a.id))?.mime ?? 'image/png');
    const src = await keep(a.src, mime, String(a.name ?? 'picture'));
    if (src) assets.push({ ...a, src });
    else lostPics++;
  }
  const fonts: unknown[] = [];
  let lostFonts = 0;
  for (const f of Array.isArray(raw.fonts) ? raw.fonts : []) {
    if (!isObj(f)) continue;
    const row = fontRows.get(String(f.id));
    const mime = { truetype: 'font/ttf', opentype: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' }[String(f.format)] ?? 'font/ttf';
    const src = await keep(f.src, mime, String(row?.file ?? f.family ?? 'font'));
    if (src) fonts.push({ ...f, src: o.peek ? `data:${mime};base64,AA==` : src });
    else lostFonts++;
  }
  if (lostPics) notes.push(`${lostPics} picture${lostPics === 1 ? ' was' : 's were'} not in the bundle (or did not match), so ${lostPics === 1 ? 'it shows' : 'they show'} as empty.`);
  if (lostFonts) notes.push(`${lostFonts} font file${lostFonts === 1 ? ' was' : 's were'} not in the bundle (or did not match); text set in ${lostFonts === 1 ? 'it' : 'them'} is drawn in a fallback.`);
  const peekAssets = o.peek ? assets.map((a) => ({ ...(a as object), src: 'data:image/png;base64,' })) : assets;
  const state = normalizeDesignState({ ...raw, assets: peekAssets, fonts });
  if (!state) return { error: 'The project inside it could not be read as a Palette design.' };
  if (!summary.history) notes.push('Earlier versions were not included when it was exported: it opens with the design as it was then.');
  if (!summary.conversation) notes.push('The conversation was not included when it was exported.');
  const rawBoards = isObj(raw.doc) && Array.isArray(raw.doc.artboards) ? raw.doc.artboards.length : 0;
  if (rawBoards > state.doc.artboards.length) notes.push(`${rawBoards - state.doc.artboards.length} artboard${rawBoards - state.doc.artboards.length === 1 ? '' : 's'} could not be read and ${rawBoards - state.doc.artboards.length === 1 ? 'was' : 'were'} left out.`);
  return { name, state, notes, summary };
}
