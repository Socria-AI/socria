// lib/ux-v0/exchange/importer.ts — files brought into a Palette project: each one read, shown and offered what it can
// become, and only what the person confirms is done.
//
// READ: every file is classified from its bytes (files.ts); archives are opened safely (archive.ts) and their files
// read like any other, keeping their paths so a page finds its stylesheets and pictures. Each file becomes a CANDIDATE:
// what it is, a preview of it (a picture's size and transparency, an SVG made safe, a font's names and licence, a PDF's
// pages, a page as an artboard with what could not come, tokens as a list of changes), what it can become, and the
// choice made for it by default. A file that cannot come in says why and stays out.
//
// WORK COMING BACK (a handoff returned from a coding agent, a bundle of this project, an edited picture) is matched to
// what it came from: a page carrying data-palette-artboard, or named after an artboard, is compared with that artboard;
// a picture named after one of the project's pictures is compared with it; a bundle is compared artboard by artboard.
// Those are offered as comparisons, never as replacements: the person looks, then chooses to keep the returned work
// beside the original or as a new version of it — and an artboard the owner approved or locked is never replaced.
//
// APPLY: what the person chose is made into the project in one step (apply), every change to the design as a new
// version (nothing earlier is lost: undo and the history bring it back), pictures and fonts stored in this browser.

import type { DesignArtboard, DesignAsset, DesignFont, DesignState } from '../design/doc';
import { commit, logged, newId, placeNew } from '../design/doc';
import type { Parse } from '../design/elements';
import { prepareFragment } from '../design/elements';
import { fontMeta, rasterSize, sanitizeSvg, sha256Hex, type SanitizedSvg } from '../dsi/assets';
import type { AssetFormat, FontMeta } from '../dsi/schema';
import { readArchive, type ArchiveEntry } from './archive';
import { bundleManifestPath, openBundle, slugOf, type OpenedBundle } from './bundle';
import { classifyFile, formatSaid, MAX_FILES, stemOf, type Classified, type IncomingFile } from './files';
import { applyTokenRows, currentVars, diffTokens, readTokens, type TokenRow, type TokensRead } from './tokens';
import { importWebPage, type WebImport } from './web';

export type ActionId =
  | 'picture'
  | 'picture-artboard'
  | 'vector-artboard'
  | 'pdf-artboards'
  | 'pdf-pictures'
  | 'font'
  | 'web-artboard'
  | 'tokens'
  | 'components'
  | 'brief'
  | 'project'
  | 'return-beside'
  | 'return-replace'
  | 'picture-replace'
  | 'bundle-artboards'
  | 'report';

export const ACTION_LABEL: Record<ActionId, string> = {
  picture: 'Add to the project’s pictures',
  'picture-artboard': 'Place on a new artboard',
  'vector-artboard': 'Place as an editable drawing on a new artboard',
  'pdf-artboards': 'Each page as an artboard',
  'pdf-pictures': 'Each page as a picture',
  font: 'Add to the project’s fonts',
  'web-artboard': 'Make it an artboard',
  tokens: 'Update the design tokens (the ones you tick)',
  components: 'Place the components on a new artboard',
  brief: 'Add to the creative brief',
  project: 'Open it as a new project',
  'return-beside': 'Keep it beside the original',
  'return-replace': 'Make it the next version of the original',
  'picture-replace': 'Use it in place of the original picture',
  'bundle-artboards': 'Bring its new and changed artboards into this project',
  report: 'Read it (the agent’s report)',
};

export interface PdfPageRender {
  page: number;
  png: Uint8Array;
  width: number;
  height: number;
}

export interface Candidate {
  key: string;
  /** its name, with the folder it came in when it came in an archive */
  name: string;
  c: Classified;
  bytes: Uint8Array;
  actions: ActionId[];
  /** what will be done (null: nothing) */
  action: ActionId | null;
  notes: string[];
  error?: string;
  /** an id reserved for it if it becomes a picture (a page that shows it refers to it by this) */
  assetId?: string;
  image?: { width: number; height: number; alpha: boolean | null };
  svg?: SanitizedSvg;
  font?: { meta: FontMeta | null; format: DesignFont['format']; family: string; weight: number; italic: boolean };
  pdf?: { pages: number; title: string; chars: number; renders?: PdfPageRender[] };
  web?: WebImport;
  tokens?: { read: TokensRead; rows: TokenRow[]; picked: string[] };
  components?: { name: string; html: string; css: string }[];
  brief?: string;
  bundle?: { opened: OpenedBundle; entries: ArchiveEntry[]; diff: BundleDiff[] };
  /** work coming back, matched to what it came from */
  match?: { artboard?: string; asset?: string; why: string };
  /** a page in the same import uses it (a stylesheet, a picture) */
  usedBy?: string[];
}

export interface BundleDiff {
  id: string;
  name: string;
  kind: 'new' | 'changed' | 'same' | 'missing';
}

export interface ImportContext {
  state: DesignState;
  parse: Parse;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const FONT_FORMAT: Record<string, DesignFont['format']> = { ttf: 'truetype', otf: 'opentype', woff: 'woff', woff2: 'woff2' };

/** A GIF's size from its logical screen descriptor. */
const gifSize = (b: Uint8Array) => (b.length >= 10 ? { width: b[6] | (b[7] << 8), height: b[8] | (b[9] << 8) } : null);

/** Whether a picture has transparency, from its header (null when it cannot be told without decoding it). */
export function hasAlpha(b: Uint8Array, format: string): boolean | null {
  if (format === 'png') {
    if (b.length < 26) return null;
    const type = b[25];
    if (type === 4 || type === 6) return true;
    // a palette or grey picture with a tRNS chunk is transparent too
    for (let i = 8; i + 8 < b.length && i < 4096; ) {
      const len = ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
      const t = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
      if (t === 'tRNS') return true;
      if (t === 'IDAT') break;
      i += 12 + len;
    }
    return false;
  }
  if (format === 'jpeg') return false;
  if (format === 'webp' && b.length >= 21) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === 'VP8X') return (b[20] & 0x10) !== 0;
    if (chunk === 'VP8L') return b.length >= 25 ? (b[24] & 0x10) !== 0 : null;
    return false;
  }
  return null;
}

const artboardBySlug = (state: DesignState, stem: string) => {
  const s = slugOf(stem);
  return state.doc.artboards.find((a) => slugOf(a.name) === s || a.id === stem) ?? null;
};

/** Read files into candidates (see the head of this file). */
export async function analyse(files: readonly IncomingFile[], ctx: ImportContext): Promise<Candidate[]> {
  const out: Candidate[] = [];
  let n = 0;
  const key = () => `c${++n}`;
  // (notes: what an archive left out, said on the first file that came from it)
  const flat: { f: IncomingFile; c: Classified; notes?: string[] }[] = [];
  for (const f of files.slice(0, MAX_FILES)) {
    const c = classifyFile(f);
    if (c.kind !== 'archive') {
      flat.push({ f, c });
      continue;
    }
    // an archive: a bundle, or a folder of files read one by one
    let entries: ArchiveEntry[];
    let skipped: { path: string; why: string }[] = [];
    try {
      const r = await readArchive(f.bytes);
      entries = r.files;
      skipped = r.skipped;
    } catch (e) {
      out.push({ key: key(), name: f.name, c, bytes: f.bytes, actions: [], action: null, notes: [], error: e instanceof Error ? e.message : 'The archive could not be read.' });
      continue;
    }
    const manifest = bundleManifestPath(entries.map((e) => e.path));
    if (manifest) {
      const opened = await openBundle(entries, { store: async () => null, peek: true });
      if ('error' in opened) out.push({ key: key(), name: f.name, c, bytes: f.bytes, actions: [], action: null, notes: [], error: opened.error });
      else {
        const diff = bundleDiff(ctx.state, opened.state);
        const comparable = diff.some((d) => d.kind === 'changed' || d.kind === 'same' || d.kind === 'missing');
        out.push({
          key: key(),
          name: f.name,
          c,
          bytes: f.bytes,
          actions: comparable ? ['bundle-artboards', 'project'] : ['project'],
          action: comparable && diff.some((d) => d.kind === 'changed' || d.kind === 'new') ? 'bundle-artboards' : 'project',
          notes: [...opened.notes, ...skipped.map((s) => `Left out ${s.path}: ${s.why}.`)],
          bundle: { opened, entries, diff },
          ...(comparable ? { match: { why: 'it is a bundle of this project (its artboards share ids with these)' } } : {}),
        });
      }
      continue;
    }
    const before = flat.length;
    for (const e of entries.slice(0, 400)) {
      const g = { name: e.path.split('/').pop() ?? e.path, bytes: e.bytes, path: e.path };
      const gc = classifyFile(g);
      if (gc.kind === 'archive') {
        out.push({ key: key(), name: `${f.name} › ${e.path}`, c: gc, bytes: e.bytes, actions: [], action: null, notes: [], error: 'An archive inside an archive is not opened: unpack it and import its files.' });
        continue;
      }
      // our own package files coming back are read for what they say, not imported as content
      if (/(^|\/)(PALETTE_HANDOFF|CLAUDE|AGENTS|PROMPT|COMPONENTS|RESPONSIVE_SPEC|INTERACTIONS|README|CREATIVE_BRIEF)\.md$/i.test(e.path) || /(^|\/)(project-manifest|DESIGN_SYSTEM|fonts)\.json$/i.test(e.path) || /^(.*\/)?(SPEC|SOURCE|PREVIEWS|COMPONENTS|TOKENS|FONTS)\//.test(e.path)) continue;
      flat.push({ f: g, c: gc });
    }
    if (flat.length === before) out.push({ key: key(), name: f.name, c, bytes: f.bytes, actions: [], action: null, notes: skipped.map((s) => `Left out ${s.path}: ${s.why}.`), error: 'The archive holds nothing Palette can bring in (pictures, SVG, PDF, fonts, HTML, CSS, design tokens or a Palette bundle).' });
    else if (skipped.length) flat[before].notes = skipped.map((s) => `Left out of ${f.name}: ${s.path} (${s.why}).`);
  }
  // what pages in this import can refer to: stylesheets by path, pictures by path (and the asset id each would become)
  const pathOf = (f: IncomingFile) => f.path ?? f.name;
  const sheets = new Map<string, string>();
  const pics = new Map<string, string>();
  const ids = new Map<IncomingFile, string>();
  for (const { f, c } of flat) {
    if (c.refused) continue;
    if (c.kind === 'css') sheets.set(pathOf(f), c.text ?? '');
    if (c.kind === 'image' || c.kind === 'svg') {
      const id = newId('img');
      ids.set(f, id);
      pics.set(pathOf(f), id);
    }
  }
  const usedBy = new Map<string, string[]>();
  const pageOf = new Map<IncomingFile, WebImport>();
  const assetIds = new Set(ctx.state.assets.map((a) => a.id));
  for (const { f, c } of flat) {
    if (c.refused || c.kind !== 'html') continue;
    const web = importWebPage({ name: pathOf(f), html: c.text ?? '', stylesheets: sheets, pictures: pics, projectAssets: assetIds }, ctx.parse);
    pageOf.set(f, web);
    const usesCss = [...(c.text ?? '').matchAll(/<link\b[^>]*href="([^"]+)"/gi)].map((m) => m[1].split('/').pop()!.toLowerCase());
    for (const p of sheets.keys()) if (usesCss.includes(p.split('/').pop()!.toLowerCase())) usedBy.set(p, [...(usedBy.get(p) ?? []), pathOf(f)]);
    for (const [p, id] of pics) if (web.html.includes(`asset:${id}`)) usedBy.set(p, [...(usedBy.get(p) ?? []), pathOf(f)]);
  }
  for (const { f, c, notes: from } of flat) {
    const base: Candidate = { key: key(), name: pathOf(f), c, bytes: f.bytes, actions: [], action: null, notes: [...(from ?? []), ...c.notes] };
    if (c.refused) {
      out.push({ ...base, error: c.refused });
      continue;
    }
    const stem = stemOf(f.name);
    const users = usedBy.get(pathOf(f));
    if (users) base.usedBy = users;
    switch (c.kind) {
      case 'image': {
        const size = c.format === 'gif' ? gifSize(f.bytes) : rasterSize(f.bytes, c.format as AssetFormat);
        if (!size || !size.width || !size.height) {
          out.push({ ...base, error: `“${f.name}”: its header does not say its size; it may be damaged.` });
          break;
        }
        const cand: Candidate = { ...base, assetId: ids.get(f), image: { ...size, alpha: hasAlpha(f.bytes, c.format) }, actions: ['picture', 'picture-artboard'], action: users ? 'picture' : 'picture-artboard' };
        if (c.format === 'gif') cand.notes.push('A GIF is kept as it is (an animated one keeps its animation where pictures can move).');
        // coming back: a picture of the project (named by its id), or a screenshot of an artboard
        const back = /(^|\/)returned\//i.test(pathOf(f)) || /(^|\/)PREVIEWS\//.test(pathOf(f));
        if (assetIds.has(stem)) {
          cand.match = { asset: stem, why: `it has the name of the project’s picture ${stem}` };
          cand.actions = ['picture-replace', 'picture'];
          cand.action = 'picture-replace';
        } else if (back && artboardBySlug(ctx.state, stem)) {
          cand.match = { artboard: artboardBySlug(ctx.state, stem)!.id, why: `it is named after the artboard “${artboardBySlug(ctx.state, stem)!.name}”` };
          cand.actions = ['picture-artboard', 'picture'];
          cand.notes.push('A screenshot of an implementation: compare it with the artboard, then keep it as a picture if you want it.');
        }
        out.push(cand);
        break;
      }
      case 'svg': {
        try {
          const svg = sanitizeSvg(c.text ?? '');
          const cand: Candidate = { ...base, assetId: ids.get(f), svg, actions: svg.rasterOnly ? ['picture', 'picture-artboard'] : ['vector-artboard', 'picture', 'picture-artboard'], action: users ? 'picture' : svg.rasterOnly ? 'picture-artboard' : 'vector-artboard' };
          if (svg.removed.length) cand.notes.push(`Made safe: removed ${svg.removed.join(', ')}.`);
          if (svg.rasterOnly) cand.notes.push('It only wraps a raster picture: there is no drawing to edit.');
          if (assetIds.has(stem)) {
            cand.match = { asset: stem, why: `it has the name of the project’s picture ${stem}` };
            cand.actions = ['picture-replace', ...cand.actions];
            cand.action = 'picture-replace';
          }
          out.push(cand);
        } catch (e) {
          out.push({ ...base, error: e instanceof Error ? e.message : 'It is not a readable SVG.' });
        }
        break;
      }
      case 'font': {
        const meta = await fontMeta(f.bytes, c.format as AssetFormat).catch(() => null);
        const named = /^(.*?)[-_ ]?(\d{3}|thin|extralight|light|regular|medium|semibold|bold|extrabold|black)?(?:[-_ ]?(italic))?$/i.exec(stem);
        const words: Record<string, number> = { thin: 100, extralight: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 };
        const family = (meta?.family || named?.[1] || stem).replace(/["'\\{};<>]/g, '').replace(/[-_]+$/, '').trim().slice(0, 80) || 'Imported font';
        const weight = meta?.weight || (named?.[2] ? words[named[2].toLowerCase()] ?? Number(named[2]) : 400);
        const italic = meta ? meta.italic : !!named?.[3];
        const cand: Candidate = { ...base, font: { meta, format: FONT_FORMAT[c.format], family, weight, italic }, actions: ['font'], action: 'font' };
        if (c.format === 'woff2') cand.notes.push('WOFF2 keeps its names compressed: its family and weight are read from the file name. Check them before adding.');
        else if (!meta) cand.notes.push('Its name table could not be read: its family and weight are read from the file name.');
        if (meta && !meta.licence && !meta.licenceUrl) cand.notes.push('The file states no licence: check yours before using it outside Palette.');
        const dupe = (ctx.state.fonts ?? []).find((x) => x.family.toLowerCase() === family.toLowerCase() && x.weight === weight && x.italic === italic);
        if (dupe) cand.notes.push(`The project already has ${family} ${weight}${italic ? ' italic' : ''}: this would be added beside it, and the newer file draws.`);
        out.push(cand);
        break;
      }
      case 'pdf': {
        try {
          const { getDocumentProxy } = await import('unpdf');
          const pdf = await getDocumentProxy(new Uint8Array(f.bytes), { isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false } as never);
          let title = '';
          try {
            const meta = (await pdf.getMetadata()) as { info?: { Title?: unknown } };
            title = typeof meta.info?.Title === 'string' ? meta.info.Title.slice(0, 120) : '';
          } catch {
            /* no title */
          }
          let chars = 0;
          for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) {
            const tc = await (await pdf.getPage(p)).getTextContent();
            chars += (tc.items as { str?: string }[]).reduce((s, i) => s + (i.str?.length ?? 0), 0);
          }
          const pages = pdf.numPages;
          await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.();
          const cand: Candidate = { ...base, pdf: { pages, title, chars }, actions: ['pdf-artboards', 'pdf-pictures'], action: 'pdf-artboards' };
          cand.notes.push(`Each page comes in as a picture of the page (its text is not editable${chars ? '' : ', and it holds no text layer: a scan'}). For brand guidelines to read as a design system, use Brand → import.`);
          if (pages > 20) cand.notes.push(`It has ${pages} pages: the first 20 are brought in.`);
          out.push(cand);
        } catch (e) {
          out.push({ ...base, error: `“${f.name}” could not be read as a PDF${e instanceof Error && e.message ? ` (${e.message.replace(/\.$/, '')})` : ''}. It may be damaged or protected by a password.` });
        }
        break;
      }
      case 'html': {
        const web = pageOf.get(f)!;
        const cand: Candidate = { ...base, web, actions: ['web-artboard'], action: 'web-artboard' };
        cand.notes.push(...web.removed.map((r) => `Removed ${r}.`), ...web.limits);
        if (web.missingStyles.length) cand.notes.push(`It links ${web.missingStyles.length} stylesheet${web.missingStyles.length === 1 ? '' : 's'} not in this import (${web.missingStyles.slice(0, 3).join(', ')}): import ${web.missingStyles.length === 1 ? 'it' : 'them'} together with the page.`);
        if (web.missingPictures.length) cand.notes.push(`It shows ${web.missingPictures.length} picture${web.missingPictures.length === 1 ? '' : 's'} not in this import (${web.missingPictures.slice(0, 3).join(', ')}): ${web.missingPictures.length === 1 ? 'it is' : 'they are'} left empty.`);
        // coming back: a page marked as one of this project's artboards, or named after one
        const marked = /<html\b[^>]*\bdata-palette-artboard="([\w-]{1,40})"/i.exec(c.text ?? '')?.[1];
        const target = (marked && ctx.state.doc.artboards.find((a) => a.id === marked)) || (/(^|\/)returned\//i.test(pathOf(f)) ? artboardBySlug(ctx.state, stem) : null);
        if (target) {
          cand.match = { artboard: target.id, why: marked ? `it is marked as the artboard “${target.name}”` : `it is named after the artboard “${target.name}”` };
          const protectedBoard = target.state === 'approved' || target.locked;
          cand.actions = protectedBoard ? ['return-beside'] : ['return-beside', 'return-replace'];
          cand.action = 'return-beside';
          if (protectedBoard) cand.notes.push(`“${target.name}” is ${target.locked ? 'locked' : 'approved'}: the returned page can only sit beside it.`);
        }
        out.push(cand);
        break;
      }
      case 'css': {
        if (users) {
          out.push({ ...base, notes: [...base.notes, `Read in with ${users.join(', ')}.`] });
          break;
        }
        const read = readTokens({ name: f.name, text: c.text ?? '' });
        if ('error' in read) {
          out.push({ ...base, error: `${read.error} A stylesheet of rules belongs with its page: import them together.` });
          break;
        }
        out.push(tokenCandidate(base, read, ctx.state));
        break;
      }
      case 'json': {
        const j = c.json;
        if (isObj(j) && j.format === 'palette.components') {
          const list = (Array.isArray(j.components) ? j.components : []).filter(isObj).map((x) => ({ name: String(x.name ?? 'Component').slice(0, 60), html: String(x.html ?? ''), css: String(x.css ?? '') })).filter((x) => x.html.trim()).slice(0, 40);
          if (!list.length) out.push({ ...base, error: `“${f.name}” lists no components with markup.` });
          else out.push({ ...base, components: list, actions: ['components'], action: 'components' });
          break;
        }
        if (isObj(j) && (j.format === 'palette.handoff' || j.format === 'palette.project')) {
          out.push({ ...base, error: j.format === 'palette.project' ? `“${f.name}” is the manifest of a Palette bundle: import the whole bundle file instead.` : `“${f.name}” is the manifest of a handoff package: import the files coming back (or the whole package as a ZIP), not the manifest alone.` });
          break;
        }
        const read = readTokens({ name: f.name, text: c.text ?? '', json: j });
        if ('error' in read) {
          out.push({ ...base, error: read.error });
          break;
        }
        out.push(tokenCandidate(base, read, ctx.state));
        break;
      }
      case 'markdown': {
        const text = (c.text ?? '').slice(0, 12_000);
        if (/^PALETTE_RETURN$/i.test(stem)) out.push({ ...base, brief: text, actions: ['report'], action: 'report', match: { why: 'the coding agent’s report on what it built and where it differs' } });
        else out.push({ ...base, brief: text, actions: ['brief'], action: 'brief', notes: [...base.notes, 'Its words are added to the creative brief the designer works from.'] });
        break;
      }
      default:
        out.push({ ...base, error: `“${f.name}” is ${formatSaid(c.format)}, which Palette does not bring in here.` });
    }
  }
  return out;
}

function tokenCandidate(base: Candidate, read: TokensRead, state: DesignState): Candidate {
  const rows = diffTokens(currentVars(state.doc.tokens), read.vars);
  const changes = rows.filter((r) => r.kind !== 'same');
  return {
    ...base,
    tokens: { read, rows, picked: changes.map((r) => r.name) },
    actions: changes.length ? ['tokens'] : [],
    action: changes.length ? 'tokens' : null,
    notes: [...base.notes, `Read as ${read.source}: ${read.vars.size} token${read.vars.size === 1 ? '' : 's'}, ${changes.length ? `${changes.length} different from this project` : 'all the same as this project — nothing would change'}.`, ...read.notes],
  };
}

/** A bundle's artboards against this project's: new, changed, the same, or missing from it. */
export function bundleDiff(here: DesignState, there: DesignState): BundleDiff[] {
  const mine = new Map(here.doc.artboards.map((a) => [a.id, a]));
  const theirs = new Map(there.doc.artboards.map((a) => [a.id, a]));
  const out: BundleDiff[] = [];
  for (const a of there.doc.artboards) {
    const m = mine.get(a.id);
    out.push({ id: a.id, name: a.name, kind: !m ? 'new' : m.html === a.html && m.width === a.width && m.height === a.height ? 'same' : 'changed' });
  }
  for (const a of here.doc.artboards) if (!theirs.has(a.id)) out.push({ id: a.id, name: a.name, kind: 'missing' });
  return out;
}

// ── apply ──

export interface ApplyContext {
  parse: Parse;
  /** keeps bytes in this browser and returns their address (upload:<id>, or a data URL) */
  store: (bytes: Uint8Array, mime: string, name: string) => Promise<string | null>;
  now?: number;
  /** a page's measured height, when the browser measured it (artboard key → height) */
  heights?: ReadonlyMap<string, number>;
}

export interface Applied {
  state: DesignState;
  /** what was done, one line each */
  done: string[];
  /** what could not be done, and why */
  failed: string[];
  /** artboards made, to select or measure */
  made: string[];
  /** a bundle chosen to open as a project of its own */
  project?: OpenedBundle & { entries: ArchiveEntry[] };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const clampSide = (v: number) => Math.max(16, Math.min(8000, Math.round(v)));

/** The candidates' chosen actions made into the project (see the head of this file). */
export async function applyImport(state0: DesignState, cands: readonly Candidate[], ctx: ApplyContext): Promise<Applied> {
  const now = ctx.now ?? Date.now();
  let st = state0;
  let doc = st.doc;
  const done: string[] = [];
  const failed: string[] = [];
  const made: string[] = [];
  const newAssets: DesignAsset[] = [];
  const newFonts: DesignFont[] = [];
  let project: Applied['project'];
  const briefs: string[] = [];
  const pictureFor = new Map<string, string>();
  const addBoard = (a: Omit<DesignArtboard, 'x' | 'y'>, beside?: DesignArtboard | null) => {
    const at = placeNew(doc, a.width, a.height, beside);
    const board: DesignArtboard = { ...a, ...at };
    doc = { ...doc, artboards: [...doc.artboards, board] };
    made.push(board.id);
    return board;
  };
  // pictures first: pages and artboards refer to them
  for (const c of cands) {
    const needs = c.action === 'picture' || c.action === 'picture-artboard' || c.action === 'picture-replace' || (c.usedBy && (c.c.kind === 'image' || c.c.kind === 'svg') && c.action !== null);
    if (!needs || c.error || !(c.image || c.svg)) continue;
    const bytes = c.svg ? new TextEncoder().encode(c.svg.svg) : c.bytes;
    const mime = c.svg ? 'image/svg+xml' : c.c.mime;
    const src = await ctx.store(bytes, mime, c.name).catch(() => null);
    if (!src) {
      failed.push(`“${c.name}” could not be kept in this browser (it may be out of room).`);
      continue;
    }
    const w = c.image?.width ?? c.svg!.width;
    const h = c.image?.height ?? c.svg!.height;
    const id = c.assetId ?? newId('img');
    newAssets.push({ id, name: stemOf(c.name), src, width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
    pictureFor.set(c.key, id);
  }
  if (newAssets.length) st = { ...st, assets: [...st.assets, ...newAssets].slice(-60) };
  for (const c of cands) {
    if (c.error || !c.action) continue;
    const label = stemOf(c.name);
    try {
      switch (c.action) {
        case 'picture':
          if (pictureFor.has(c.key)) done.push(`Added the picture “${label}”.`);
          break;
        case 'picture-artboard': {
          const id = pictureFor.get(c.key);
          if (!id) break;
          const w = c.image?.width ?? c.svg!.width;
          const h = c.image?.height ?? c.svg!.height;
          const k = Math.min(1, 8000 / Math.max(w, h));
          const back = c.match?.artboard ? doc.artboards.find((a) => a.id === c.match!.artboard) : null;
          addBoard({ id: newId('ab'), name: back ? `${back.name} — returned screenshot` : label, format: 'custom', width: clampSide(w * k), height: clampSide(h * k), medium: 'screen', html: prepareFragment(`<style>body{margin:0;background:transparent}.pic{display:block;width:100%;height:100%;object-fit:contain}</style><img class="pic" src="asset:${id}" alt="${esc(label)}">`, ctx.parse) }, back);
          done.push(`Placed “${label}” on a new artboard at its own size (${Math.round(w)} × ${Math.round(h)} px).`);
          break;
        }
        case 'vector-artboard': {
          const svg = c.svg!;
          // a drawing smaller than a usable artboard is shown larger: it is a vector, nothing is lost
          const k = Math.max(svg.width, svg.height) < 320 ? 640 / Math.max(svg.width, svg.height) : Math.min(1, 8000 / Math.max(svg.width, svg.height));
          const inline = svg.svg.replace(/^<svg\b/, '<svg class="drawing" preserveAspectRatio="xMidYMid meet"').replace(/\s(width|height)="[^"]*"/g, (m, attr: string, off: number, all: string) => (off < all.indexOf('>') ? '' : m));
          const viewBox = /\sviewBox="/.test(inline.slice(0, inline.indexOf('>'))) ? inline : inline.replace(/^<svg\b/, `<svg viewBox="0 0 ${svg.width} ${svg.height}"`);
          addBoard({ id: newId('ab'), name: label, format: 'custom', width: clampSide(svg.width * k), height: clampSide(svg.height * k), medium: 'screen', html: prepareFragment(`<style>body{margin:0}.drawing{display:block;width:100%;height:100%}</style>${viewBox}`, ctx.parse) });
          done.push(`Placed “${label}” as an editable drawing (${svg.elements} elements) on a new artboard.`);
          break;
        }
        case 'pdf-artboards':
        case 'pdf-pictures': {
          const renders = c.pdf?.renders ?? [];
          if (!renders.length) {
            failed.push(`“${label}”: its pages were not drawn, so nothing was brought in.`);
            break;
          }
          for (const r of renders) {
            const src = await ctx.store(r.png, 'image/png', `${label} p${r.page}`).catch(() => null);
            if (!src) {
              failed.push(`Page ${r.page} of “${label}” could not be kept in this browser.`);
              continue;
            }
            const id = newId('img');
            st = { ...st, assets: [...st.assets, { id, name: `${label} — page ${r.page}`, src, width: r.width, height: r.height }].slice(-60) };
            if (c.action === 'pdf-artboards') addBoard({ id: newId('ab'), name: `${label} — page ${r.page}`, format: 'custom', width: clampSide(r.width), height: clampSide(r.height), medium: 'screen', html: prepareFragment(`<style>body{margin:0;background:#fff}.page{display:block;width:100%;height:100%}</style><img class="page" src="asset:${id}" alt="Page ${r.page} of ${esc(label)}">`, ctx.parse) });
          }
          done.push(`${c.action === 'pdf-artboards' ? 'Made' : 'Added'} ${renders.length} page${renders.length === 1 ? '' : 's'} of “${label}” ${c.action === 'pdf-artboards' ? 'into artboards' : 'as pictures'}.`);
          break;
        }
        case 'font': {
          const f = c.font!;
          const src = await ctx.store(c.bytes, c.c.mime, c.name).catch(() => null);
          if (!src) {
            failed.push(`“${label}” could not be kept in this browser.`);
            break;
          }
          newFonts.push({
            id: newId('fnt'),
            family: f.family,
            weight: Math.min(1000, Math.max(1, Math.round(f.weight || 400))),
            italic: f.italic,
            format: f.format,
            src,
            file: c.name.split('/').pop()!.slice(0, 160),
            bytes: c.bytes.length,
            sha256: await sha256Hex(c.bytes),
            licence: (f.meta?.licence || f.meta?.licenceUrl || '').slice(0, 600),
            ...(f.meta ? { meta: Object.fromEntries(Object.entries({ fullName: f.meta.fullName, subfamily: f.meta.subfamily, version: f.meta.version, copyright: f.meta.copyright, licenceUrl: f.meta.licenceUrl }).filter(([, v]) => v)) } : {}),
            at: now,
          });
          done.push(`Added the font ${f.family} ${f.weight}${f.italic ? ' italic' : ''}: designs can now be set in “${f.family}”.`);
          break;
        }
        case 'web-artboard':
        case 'return-beside':
        case 'return-replace': {
          const web = c.web!;
          // the pictures it shows: an id reserved for a picture that was not kept is a missing picture
          let html = web.html;
          for (const p of cands) if (p.assetId && !pictureFor.has(p.key) && html.includes(`asset:${p.assetId}`)) html = html.split(`asset:${p.assetId}`).join('');
          const target = c.match?.artboard ? doc.artboards.find((a) => a.id === c.match!.artboard) : null;
          if (c.action === 'return-replace' && target && !target.locked && target.state !== 'approved') {
            doc = { ...doc, artboards: doc.artboards.map((a) => (a.id === target.id ? { ...a, html } : a)) };
            made.push(target.id);
            done.push(`“${target.name}” now shows the returned implementation; the design before it is the previous version (undo brings it back).`);
            break;
          }
          const width = target?.width ?? web.width ?? 1440;
          const height = ctx.heights?.get(c.key) ?? target?.height ?? 900;
          addBoard({ id: newId('ab'), name: target ? `${target.name} — returned` : web.title || label, format: !target && width === 1440 ? 'web-page' : target?.format ?? 'custom', width: clampSide(width), height: clampSide(height), medium: target?.medium ?? 'web', html, ...(target?.group ? { group: target.group } : {}) }, target);
          done.push(target ? `Placed the returned “${target.name}” beside the original, to compare and keep or discard.` : `Made “${web.title || label}” an artboard (${clampSide(width)} px wide).`);
          break;
        }
        case 'tokens': {
          const t = c.tokens!;
          const rows = t.rows.filter((r) => t.picked.includes(r.name) && r.kind !== 'same');
          if (!rows.length) break;
          doc = { ...doc, tokens: applyTokenRows(doc.tokens, rows) };
          const k = (kind: TokenRow['kind']) => rows.filter((r) => r.kind === kind).length;
          done.push(`Updated the design tokens from “${label}”: ${[k('changed') ? `${k('changed')} changed` : '', k('added') ? `${k('added')} added` : '', k('removed') ? `${k('removed')} removed` : ''].filter(Boolean).join(', ')}.`);
          break;
        }
        case 'components': {
          const list = c.components!;
          const css = list.map((x) => x.css).join('\n');
          const body = list.map((x) => `<section class="pl-component"><p class="pl-component-name">${esc(x.name)}</p>${x.html}</section>`).join('\n');
          addBoard({ id: newId('ab'), name: `${label} — components`, format: 'custom', width: 1440, height: Math.min(20000, 360 + list.length * 320), medium: 'web', html: prepareFragment(`<style>body{margin:0;padding:48px;font-family:system-ui,sans-serif}.pl-component{margin:0 0 56px}.pl-component-name{font:600 13px/1.4 system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;opacity:.6;margin:0 0 12px}\n${css}</style>${body}`, ctx.parse) });
          done.push(`Placed ${list.length} component${list.length === 1 ? '' : 's'} from “${label}” on a new artboard.`);
          break;
        }
        case 'brief':
          briefs.push(`From ${c.name.split('/').pop()}:\n${(c.brief ?? '').trim()}`);
          break;
        case 'report':
          done.push(`Read the agent’s report (${c.name.split('/').pop()}).`);
          break;
        case 'picture-replace': {
          const from = c.match?.asset;
          const to = pictureFor.get(c.key);
          if (!from || !to) break;
          const swap = (s: string) => s.split(`asset:${from}`).join(`asset:${to}`);
          doc = { ...doc, tokens: swap(doc.tokens), artboards: doc.artboards.map((a) => (a.locked || a.state === 'approved' ? a : { ...a, html: swap(a.html) })) };
          const kept = state0.doc.artboards.filter((a) => (a.locked || a.state === 'approved') && a.html.includes(`asset:${from}`));
          done.push(`Used the returned “${label}” in place of the original picture${kept.length ? `, except on ${kept.map((a) => `“${a.name}”`).join(', ')} (approved or locked)` : ''}; the original picture stays in the project and in earlier versions.`);
          break;
        }
        case 'bundle-artboards': {
          const b = c.bundle!;
          const real = await openBundle(b.entries, { store: ctx.store });
          if ('error' in real) {
            failed.push(real.error);
            break;
          }
          const theirs = new Map(real.state.doc.artboards.map((a) => [a.id, a]));
          let n = 0;
          for (const d of b.diff) {
            if (d.kind !== 'new' && d.kind !== 'changed') continue;
            const a = theirs.get(d.id);
            if (!a) continue;
            const orig = doc.artboards.find((x) => x.id === d.id);
            addBoard({ ...a, id: d.kind === 'changed' || doc.artboards.some((x) => x.id === a.id) ? newId('ab') : a.id, name: d.kind === 'changed' ? `${a.name} — from the bundle` : a.name, state: undefined, locked: undefined }, orig);
            n++;
          }
          const ownIds = new Set(st.assets.map((a) => a.id));
          st = { ...st, assets: [...st.assets, ...real.state.assets.filter((a) => !ownIds.has(a.id))].slice(-60) };
          for (const f of real.state.fonts ?? []) if (!(st.fonts ?? []).some((x) => x.sha256 && x.sha256 === f.sha256)) newFonts.push(f);
          done.push(`Brought ${n} artboard${n === 1 ? '' : 's'} from “${label}” in beside ${n === 1 ? 'its original' : 'their originals'}; nothing here was replaced.`);
          break;
        }
        case 'project': {
          const real = await openBundle(c.bundle!.entries, { store: ctx.store });
          if ('error' in real) failed.push(real.error);
          else project = { ...real, entries: c.bundle!.entries };
          break;
        }
      }
    } catch (e) {
      failed.push(`“${label}”: ${e instanceof Error ? e.message : 'it could not be brought in'}.`);
    }
  }
  if (newFonts.length) st = { ...st, fonts: [...(st.fonts ?? []), ...newFonts].slice(-40) };
  if (briefs.length) st = { ...st, memory: { ...st.memory, brief: `${st.memory.brief.trim()}${st.memory.brief.trim() ? '\n\n' : ''}${briefs.join('\n\n')}`.slice(0, 12_000) } };
  if (briefs.length) done.push(`Added ${briefs.length === 1 ? 'a note' : `${briefs.length} notes`} to the creative brief.`);
  const changed = doc !== st.doc;
  if (changed) st = commit(st, doc, done.length === 1 ? done[0] : `Imported ${done.length} things`, 'person', now);
  if (done.length) st = logged(st, { dir: cands.some((c) => c.match) ? 'return' : 'import', said: done.length === 1 ? done[0] : `Imported: ${done.join(' ')}`.slice(0, 300), files: cands.filter((c) => c.action && !c.error).length }, now);
  return { state: st, done, failed, made, ...(project ? { project } : {}) };
}

/** How much two pictures of the same size differ, pixel by pixel, with a map of where (for the comparison view). */
export function pixelDiff(a: Uint8ClampedArray | Uint8Array, b: Uint8ClampedArray | Uint8Array, w: number, h: number, threshold = 24): { changed: number; heat: Uint8ClampedArray } {
  const heat = new Uint8ClampedArray(w * h * 4);
  let changed = 0;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    const d = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2]), Math.abs(a[k + 3] - b[k + 3]));
    const lum = (0.2126 * a[k] + 0.7152 * a[k + 1] + 0.0722 * a[k + 2]) | 0;
    if (d > threshold) {
      changed++;
      heat.set([230, 40, 90, 255], k);
    } else heat.set([lum, lum, lum, 70], k);
  }
  return { changed: w * h ? changed / (w * h) : 0, heat };
}
