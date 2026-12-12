'use client';
// components/ux-v0/design/exchange-run.ts — the parts of import, export and handoff that need a browser: reading the
// files a person drops, keeping them in this browser, drawing PDF pages and artboards as pictures, cutting one element
// out of an artboard, fetching the font library's files for a package, comparing returned work with the design pixel by
// pixel, and running every export the registry offers (lib/ux-v0/exchange/registry.ts). Everything else — what a file
// is, what it becomes, what goes in a package — is lib/ux-v0/exchange, the same code the tests run.

import { artboardHtml, artboardPicture, artboardsPdf, artboardsPrintPdf, artboardSvg, artboardsZip, embeddedFonts, fileName, walkthroughHtml } from '@/lib/ux-v0/design/export';
import { facesFor } from '@/lib/ux-v0/design/frame';
import type { DesignArtboard, DesignAsset, DesignFont, DesignState } from '@/lib/ux-v0/design/doc';
import type { Parse } from '@/lib/ux-v0/design/elements';
import { dtcgOf, facesUsed, handoffFiles, tokensOf } from '@/lib/ux-v0/design/handoff';
import { graphicFont, graphicFontStylesheet } from '@/lib/ux-v0/fonts';
import { getArtifact, putArtifact } from '@/lib/ux-v0/store';
import { agentPackage, type AgentPackage } from '@/lib/ux-v0/exchange/agent';
import type { AgentId, StackId } from '@/lib/ux-v0/exchange/agents';
import { writeArchive } from '@/lib/ux-v0/exchange/archive';
import { bundleFiles, dataUrlBytes, slugOf } from '@/lib/ux-v0/exchange/bundle';
import { LIMITS, MAX_FILES, type IncomingFile } from '@/lib/ux-v0/exchange/files';
import { pixelDiff, type Candidate } from '@/lib/ux-v0/exchange/importer';
import { componentsDocument, fontsManifest, svgAssetsOf, type ExportId } from '@/lib/ux-v0/exchange/registry';
import { designSystemDocument } from '@/lib/ux-v0/exchange/tokens';
import { measureOffscreen } from './runtime';

const asBlob = (d: Blob | Uint8Array, type = 'application/zip') => (d instanceof Blob ? d : new Blob([d as BlobPart], { type }));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── reading and keeping ──

/** Dropped or picked files as bytes; a file far beyond any limit is not read at all (its name is returned). */
export async function readFiles(list: Iterable<File>): Promise<{ files: IncomingFile[]; tooMany: number; skipped: string[] }> {
  const all = Array.from(list);
  const files: IncomingFile[] = [];
  const skipped: string[] = [];
  for (const f of all.slice(0, MAX_FILES)) {
    if (f.size > LIMITS.archive * 1.25) {
      skipped.push(`“${f.name}” is ${(f.size / 1_000_000).toFixed(0)} MB: far larger than anything Palette brings in (${LIMITS.archive / 1_000_000} MB at most).`);
      continue;
    }
    files.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), mime: f.type });
  }
  return { files, tooMany: Math.max(0, all.length - MAX_FILES), skipped };
}

/** Bytes kept in this browser, as an address a project can hold (upload:<id>). */
export async function storeBytes(bytes: Uint8Array, mime: string, name: string): Promise<string | null> {
  const id = `ex${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const r = await putArtifact({ id, name: name.slice(0, 160), type: mime, data: new Blob([bytes as BlobPart], { type: mime }), bytes: bytes.length, createdAt: Date.now() });
  return r.ok ? `upload:${id}` : null;
}

/** The bytes behind an address a project holds (a data URL, or a file kept in this browser). */
export async function bytesOfSrc(src: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (src.startsWith('data:')) return dataUrlBytes(src);
  if (!src.startsWith('upload:')) return null;
  const rec = await getArtifact(src.slice('upload:'.length)).catch(() => null);
  return rec ? { bytes: new Uint8Array(await rec.data.arrayBuffer()), mime: rec.type || rec.data.type } : null;
}

/** A project's fonts with their files inside (data URLs): what packages and the canvas read. */
export async function fontsWithData(fonts: readonly DesignFont[]): Promise<DesignFont[]> {
  const out: DesignFont[] = [];
  for (const f of fonts) {
    if (f.src.startsWith('data:')) {
      out.push(f);
      continue;
    }
    const b = await bytesOfSrc(f.src);
    if (!b) continue;
    let s = '';
    for (let i = 0; i < b.bytes.length; i += 0x8000) s += String.fromCharCode(...b.bytes.subarray(i, i + 0x8000));
    out.push({ ...f, src: `data:${b.mime || 'font/ttf'};base64,${btoa(s)}` });
  }
  return out;
}

// ── PDFs ──

/** Each page of a PDF candidate drawn as a PNG (at most `max` pages, about 1600 px across), kept on the candidate. */
export async function drawPdfPages(c: Candidate, max = 20, onProgress?: (done: number, of: number) => void): Promise<void> {
  if (!c.pdf) return;
  const { getDocumentProxy, renderPageAsImage } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(c.bytes), { isEvalSupported: false, disableFontFace: false, stopAtErrors: false } as never);
  const n = Math.min(pdf.numPages, max);
  const renders: NonNullable<NonNullable<Candidate['pdf']>['renders']> = [];
  for (let p = 1; p <= n; p++) {
    onProgress?.(p, n);
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const scale = Math.min(4, Math.max(1, 1600 / Math.max(vp.width, vp.height)));
    const buf = await renderPageAsImage(pdf as never, p, { scale });
    renders.push({ page: p, png: new Uint8Array(buf as ArrayBuffer), width: Math.round(vp.width * scale), height: Math.round(vp.height * scale) });
  }
  c.pdf.renders = renders;
}

/** How tall a page is when drawn at a width (for a web page brought in as an artboard). */
export async function measuredHeight(html: string, width: number, tokens: string, assets: ReadonlyMap<string, string>): Promise<number | null> {
  const a: DesignArtboard = { id: 'measure', name: 'measure', format: 'custom', width, height: 900, medium: 'web', html, x: 0, y: 0 };
  const m = await measureOffscreen(a, tokens, assets).catch(() => null);
  return m && m.height > 0 ? Math.min(20000, Math.max(200, Math.ceil(m.height))) : null;
}

// ── pictures of artboards and of elements ──

/** Each artboard as a PNG (bytes), as Palette draws it. */
export async function previewsOf(boards: readonly DesignArtboard[], tokens: string, assets: ReadonlyMap<string, string>, maxSide = 2000, onProgress?: (done: number, of: number) => void): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < boards.length; i++) {
    onProgress?.(i + 1, boards.length);
    const p = await artboardPicture(boards[i], tokens, assets, { type: 'image/png', maxSide }).catch(() => null);
    if (p) out.set(boards[i].id, new Uint8Array(await p.blob.arrayBuffer()));
  }
  return out;
}

/** The artboard with everything but one element (and what holds it) taken away, so the element keeps its styles and place. */
export function elementOnly(a: DesignArtboard, element: string, parse: Parse): DesignArtboard | null {
  const d = parse(`<!doctype html><html><body>${a.html}</body></html>`);
  const el = d.body.querySelector(`[data-sx="${element}"]`);
  if (!el) return null;
  let node: Element = el;
  while (node.parentElement && node.parentElement !== d.body) {
    const parent: Element = node.parentElement;
    for (const sib of Array.from(parent.children)) if (sib !== node && sib.tagName.toLowerCase() !== 'style') sib.remove();
    node = parent;
  }
  for (const sib of Array.from(d.body.children)) if (sib !== node && sib.tagName.toLowerCase() !== 'style') sib.remove();
  return { ...a, html: d.body.innerHTML };
}

async function cropped(blob: Blob, box: { x: number; y: number; w: number; h: number }, k: number, type: string, quality: number): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(box.w * k));
  c.height = Math.max(1, Math.round(box.h * k));
  c.getContext('2d')!.drawImage(bmp, -Math.round(box.x * k), -Math.round(box.y * k));
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('The element could not be written.'))), type, quality));
}

// ── comparing returned work ──

export interface Compared {
  before: string;
  after: string;
  heat: string;
  /** the share of pixels that differ, 0–1 */
  changed: number;
  w: number;
  h: number;
}

const toCanvas = async (blob: Blob, w: number, h: number) => {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  return { c, data: ctx.getImageData(0, 0, w, h).data };
};

/** The artboard as designed beside the returned work (its page drawn by the same frame, or its screenshot), and where they differ. */
export async function compareReturned(a: DesignArtboard, tokens: string, assets: ReadonlyMap<string, string>, returned: { html: string } | { png: Uint8Array }): Promise<Compared> {
  const maxSide = 900;
  const before = await artboardPicture(a, tokens, assets, { type: 'image/png', maxSide });
  const after = 'html' in returned ? (await artboardPicture({ ...a, html: returned.html }, tokens, assets, { type: 'image/png', maxSide })).blob : new Blob([returned.png as BlobPart], { type: 'image/png' });
  const [x, y] = await Promise.all([toCanvas(before.blob, before.w, before.h), toCanvas(after, before.w, before.h)]);
  const d = pixelDiff(x.data, y.data, before.w, before.h);
  const hc = document.createElement('canvas');
  hc.width = before.w;
  hc.height = before.h;
  hc.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(d.heat), before.w, before.h), 0, 0);
  return { before: x.c.toDataURL('image/png'), after: y.c.toDataURL('image/png'), heat: hc.toDataURL('image/png'), changed: d.changed, w: before.w, h: before.h };
}

// ── the font library's files ──

/** The library faces a design uses, as the WOFF2 files Google Fonts serves (Latin), for a package. Best effort. */
export async function libraryFontFiles(names: readonly string[]): Promise<{ family: string; file: string; bytes: Uint8Array }[]> {
  const out: { family: string; file: string; bytes: Uint8Array }[] = [];
  for (const name of names) {
    if (!graphicFont(name)) continue;
    const url = graphicFontStylesheet([name]);
    if (!url) continue;
    try {
      const css = await (await fetch(url)).text();
      const blocks = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)];
      const latin = blocks.filter((b) => b[1] === 'latin');
      for (const b of (latin.length ? latin : blocks).slice(0, 12)) {
        const src = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/.exec(b[2])?.[1];
        if (!src) continue;
        const weight = /font-weight:\s*([\d ]+);/.exec(b[2])?.[1].trim().replace(/\s+/g, '-') ?? '400';
        const italic = /font-style:\s*italic/.test(b[2]);
        const r = await fetch(src);
        if (!r.ok) continue;
        out.push({ family: name, file: `${slugOf(name)}-${weight}${italic ? '-italic' : ''}.woff2`, bytes: new Uint8Array(await r.arrayBuffer()) });
      }
    } catch {
      /* the package says where to get it instead */
    }
  }
  return out;
}

// ── running an export ──

export interface ExportRun {
  id: ExportId;
  state: DesignState;
  name: string;
  /** artboards chosen */
  ids: readonly string[];
  /** one element, when the export is of a selection */
  element?: { artboard: string; id: string; box: { x: number; y: number; w: number; h: number } | null } | null;
  settings: { scale: number; quality: number; transparent: boolean };
  /** every picture the design may use: id → data URL */
  assets: ReadonlyMap<string, string>;
  /** pictures shared from the brand and the company (for bundles) */
  shared: readonly DesignAsset[];
  /** font files the design is drawn with that are not the project's (the brand's, the company's) */
  sharedFonts: readonly DesignFont[];
  linkedSystem?: { name: string; json: unknown } | null;
  bundle?: { conversation: boolean; history: boolean };
  parse: Parse;
  onProgress?: (said: string) => void;
}

export interface ExportResult {
  blob: Blob;
  file: string;
  said: string;
  files: number;
}

const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;

/** One export of the registry, made (see the head of this file). */
export async function runExport(o: ExportRun): Promise<ExportResult> {
  const { state, name } = o;
  const doc = state.doc;
  const boards = o.ids.map((id) => doc.artboards.find((a) => a.id === id)).filter((a): a is DesignArtboard => !!a);
  const base = fileName(name);
  const say = o.onProgress ?? (() => {});
  // a selected element: drawn in place, cut out
  if (o.element) {
    const a = doc.artboards.find((x) => x.id === o.element!.artboard);
    const only = a ? elementOnly(a, o.element.id, o.parse) : null;
    if (!a || !only) throw new Error('The selected element is no longer on its artboard.');
    const box = o.element.box;
    const stem = `${fileName(a.name)}-element`;
    if (o.id === 'html') return { blob: new Blob([artboardHtml(only, doc.tokens, o.assets)], { type: 'text/html' }), file: `${stem}.html`, said: 'The element as a web page: in its place on the artboard, with the artboard’s styles, everything else taken away.', files: 1 };
    if (o.id === 'svg') {
      const fonts = await embeddedFonts(facesFor(only, doc.tokens).faces);
      let svg = artboardSvg(only, doc.tokens, { fontCss: fonts.css, assets: o.assets, background: null });
      if (box) svg = svg.replace(/^<svg([^>]*?)\swidth="[^"]*"\sheight="[^"]*"\sviewBox="[^"]*"/, `<svg$1 width="${Math.round(box.w)}" height="${Math.round(box.h)}" viewBox="${Math.round(box.x)} ${Math.round(box.y)} ${Math.round(box.w)} ${Math.round(box.h)}"`);
      return { blob: new Blob([svg], { type: 'image/svg+xml' }), file: `${stem}.svg`, said: `The element as SVG${box ? `, ${Math.round(box.w)} × ${Math.round(box.h)} px` : ''}: live text and shapes, for browsers.`, files: 1 };
    }
    if (o.id === 'png' || o.id === 'jpeg' || o.id === 'webp') {
      const k = Math.max(1, Math.min(4, o.settings.scale));
      const pic = await artboardPicture(only, doc.tokens, o.assets, { type: 'image/png', scale: k, transparent: o.id !== 'jpeg' && o.settings.transparent });
      const scale = pic.w / a.width;
      const blob = box ? await cropped(pic.blob, box, scale, MIME[o.id], o.settings.quality) : pic.blob;
      return { blob, file: `${stem}.${o.id === 'jpeg' ? 'jpg' : o.id}`, said: `The element as ${o.id.toUpperCase()}${box ? ` at ${Math.round(box.w * scale)} × ${Math.round(box.h * scale)} px` : ''}${o.settings.transparent && o.id !== 'jpeg' ? ', on a transparent ground' : ''}.`, files: 1 };
    }
    throw new Error('That export is not made from a single element.');
  }
  switch (o.id) {
    case 'png':
    case 'jpeg':
    case 'webp': {
      const out: { path: string; data: Uint8Array }[] = [];
      let subs = false;
      for (let i = 0; i < boards.length; i++) {
        say(`Drawing ${i + 1} of ${boards.length}…`);
        const a = boards[i];
        const r = await artboardPicture(a, doc.tokens, o.assets, { type: MIME[o.id], scale: a.medium === 'print' ? Math.min(o.settings.scale, 1) : o.settings.scale, quality: o.settings.quality, transparent: o.id !== 'jpeg' && o.settings.transparent });
        subs ||= r.fontsSubstituted;
        out.push({ path: `${String(i + 1).padStart(2, '0')}-${fileName(a.name)}.${o.id === 'jpeg' ? 'jpg' : o.id}`, data: new Uint8Array(await r.blob.arrayBuffer()) });
      }
      const note = subs ? ' A typeface could not be fetched and was drawn in a fallback.' : '';
      if (out.length === 1) return { blob: new Blob([out[0].data as BlobPart], { type: MIME[o.id] }), file: out[0].path.replace(/^\d+-/, ''), said: `${o.id.toUpperCase()} at ${o.settings.scale}×.${note}`, files: 1 };
      return { blob: asBlob(await writeArchive(out)), file: `${base}-${o.id}.zip`, said: `${out.length} ${o.id.toUpperCase()} files in one ZIP, numbered in order.${note}`, files: out.length };
    }
    case 'svg': {
      const out: { path: string; data: string }[] = [];
      for (const a of boards) {
        const fonts = await embeddedFonts(facesFor(a, doc.tokens).faces);
        out.push({ path: `${fileName(a.name)}.svg`, data: artboardSvg(a, doc.tokens, { fontCss: fonts.css, assets: o.assets, background: o.settings.transparent ? null : '#ffffff' }) });
      }
      if (out.length === 1) return { blob: new Blob([out[0].data], { type: 'image/svg+xml' }), file: out[0].path, said: 'SVG with live text, its faces and pictures inside. It opens in browsers; for vector editors, export SVG assets.', files: 1 };
      return { blob: asBlob(await writeArchive(out)), file: `${base}-svg.zip`, said: `${out.length} SVG files in one ZIP.`, files: out.length };
    }
    case 'png-zip': {
      const r = await artboardsZip(boards, doc.tokens, o.assets, { onProgress: (d, of) => say(`Drawing ${d} of ${of}…`) });
      return { blob: r.blob, file: `${base}.zip`, said: `${r.names.length} PNG files in one ZIP, numbered in order.`, files: r.names.length };
    }
    case 'pdf': {
      say('Drawing the pages…');
      const r = await artboardsPdf(boards, doc.tokens, o.assets, name);
      return { blob: r.blob, file: `${base}.pdf`, said: `A PDF of ${plural(boards.length, 'page')}, each at its artboard’s size.`, files: 1 };
    }
    case 'print-pdf': {
      say('Drawing the sheets…');
      const r = await artboardsPrintPdf(boards, doc.tokens, o.assets, name);
      return { blob: r.blob, file: `${base}-print.pdf`, said: `Print PDF: ${plural(r.pages.length, 'sheet')} with bleed and crop marks. RGB, not CMYK: a printer converts it.`, files: 1 };
    }
    case 'walkthrough': {
      const proto = boards.some((a) => /\sdata-go="/.test(a.html));
      return { blob: new Blob([walkthroughHtml(boards, doc.tokens, o.assets, { title: name, prototype: proto })], { type: 'text/html' }), file: `${base}${proto ? '-prototype' : ''}.html`, said: proto ? 'A click-through of the screens, in one file.' : 'Every artboard in one file, in order (arrow keys).', files: 1 };
    }
    case 'html': {
      const out = boards.map((a) => ({ path: `${fileName(a.name)}.html`, data: artboardHtml(a, doc.tokens, o.assets) }));
      if (out.length === 1) return { blob: new Blob([out[0].data], { type: 'text/html' }), file: out[0].path, said: 'The artboard as one web page, its pictures inside and its faces linked.', files: 1 };
      return { blob: asBlob(await writeArchive(out)), file: `${base}-html.zip`, said: `${out.length} web pages in one ZIP.`, files: out.length };
    }
    case 'developer': {
      const measured: Record<string, Record<string, { x: number; y: number; w: number; h: number }>> = {};
      for (let i = 0; i < boards.length; i++) {
        say(`Measuring ${i + 1} of ${boards.length}…`);
        const m = await measureOffscreen(boards[i], doc.tokens, o.assets).catch(() => null);
        if (m) measured[boards[i].id] = Object.fromEntries(m.texts.map((t) => [t.id, { x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) }]));
      }
      const files = handoffFiles({ doc: { ...doc, artboards: boards }, name, assets: o.assets, measured }, o.parse);
      return { blob: asBlob(await writeArchive(files)), file: `${base}-handoff.zip`, said: `The developer handoff: ${plural(files.length, 'file')} — tokens, pages, specs, components, pictures and faces. Start from its README.`, files: files.length };
    }
    case 'components': {
      const c = componentsDocument(state, o.parse, name);
      const n = (c.json.components as unknown[]).length;
      if (!n) throw new Error('This design repeats no part (the same element holding the same children twice or more): there are no components to export.');
      const files = [{ path: 'components.json', data: `${JSON.stringify(c.json, null, 2)}\n` }, ...c.files];
      return { blob: asBlob(await writeArchive(files)), file: `${base}-components.zip`, said: `${plural(n, 'component')}: HTML, CSS and React each, and components.json (Palette reads it back).`, files: files.length };
    }
    case 'svg-assets': {
      const pics = [...state.assets, ...o.shared.filter((x) => !state.assets.some((a) => a.id === x.id))];
      const files = svgAssetsOf(state, boards.map((a) => a.id), o.parse, o.assets, pics);
      if (!files.length) throw new Error('These artboards hold no drawing (no SVG) and the project keeps no SVG picture.');
      return { blob: asBlob(await writeArchive(files)), file: `${base}-svg-assets.zip`, said: `${plural(files.length, 'SVG file')} a vector editor opens: the drawings in the design, made safe, and its SVG pictures.`, files: files.length };
    }
    case 'tokens-css':
      if (!doc.tokens.trim()) throw new Error('This design has no shared tokens: its colours and type are written on each artboard.');
      return { blob: new Blob([`/* ${name} — design tokens, as the design writes them */\n${doc.tokens.trim()}\n`], { type: 'text/css' }), file: `${base}-tokens.css`, said: 'The tokens as CSS custom properties.', files: 1 };
    case 'tokens-json': {
      const t = tokensOf(doc.tokens);
      if (!t.length) throw new Error('This design sets no tokens on :root, so there is nothing to write as design tokens.');
      return { blob: new Blob([`${JSON.stringify(dtcgOf(t), null, 2)}\n`], { type: 'application/json' }), file: `${base}.tokens.json`, said: `${plural(t.length, 'token')} as W3C design tokens; each keeps its CSS name, so Palette reads them back exactly.`, files: 1 };
    }
    case 'design-system': {
      const fonts = await fontsWithData([...(state.fonts ?? []), ...o.sharedFonts]);
      return { blob: new Blob([`${JSON.stringify(designSystemDocument(state, { name, parse: o.parse, fonts }), null, 2)}\n`], { type: 'application/json' }), file: `${base}.design-system.json`, said: 'The design system as one versioned JSON: colours, type and where each face comes from, spacing, rules, components and tokens.', files: 1 };
    }
    case 'fonts': {
      const fonts = state.fonts ?? [];
      if (!fonts.length) throw new Error(facesUsed(doc).length ? 'The project holds no font files of its own: its faces come from the font library (Google Fonts), whose files are on each face’s page.' : 'The project holds no font files.');
      const files: { path: string; data: Uint8Array | string }[] = [];
      const names = new Map<string, string>();
      for (const f of fonts) {
        const b = await bytesOfSrc(f.src);
        if (!b) continue;
        const file = `${slugOf(f.family) || 'font'}-${f.weight}${f.italic ? '-italic' : ''}.${{ truetype: 'ttf', opentype: 'otf', woff: 'woff', woff2: 'woff2' }[f.format]}`;
        names.set(f.id, file);
        files.push({ path: file, data: b.bytes });
      }
      files.push({ path: 'fonts.json', data: `${JSON.stringify(fontsManifest(fonts, names), null, 2)}\n` });
      return { blob: asBlob(await writeArchive(files)), file: `${base}-fonts.zip`, said: `${plural(names.size, 'font file')} as they came in, with fonts.json (names, weights, licences). No format was converted.`, files: files.length };
    }
    case 'bundle': {
      say('Reading the pictures and fonts…');
      const previews = await previewsOf(doc.artboards, doc.tokens, o.assets, 1600, (d, of) => say(`Drawing previews ${d} of ${of}…`));
      say('Packing…');
      const { files, missing } = await bundleFiles({ name, state, shared: o.shared, sharedFonts: await fontsWithData(o.sharedFonts), bytesOf: bytesOfSrc, previews, linkedSystem: o.linkedSystem ?? null, options: o.bundle ?? { conversation: true, history: true }, parse: o.parse });
      return { blob: asBlob(await writeArchive(files)), file: `${base}.palette`, said: `The whole project in one .palette file (${plural(doc.artboards.length, 'artboard')}${o.bundle?.history === false ? '' : `, ${plural(state.versions.length, 'version')}`}). Open it in any Palette with Import.${missing.length ? ` Not included: ${missing.join('; ')}.` : ''}`, files: files.length };
    }
    default:
      throw new Error('That export is made from the export menu.');
  }
}

// ── handing off to an agent ──

export interface HandoffRun {
  agent: AgentId;
  stack: StackId;
  state: DesignState;
  name: string;
  ids: readonly string[];
  assets: ReadonlyMap<string, string>;
  fonts: readonly DesignFont[];
  note: string;
  parse: Parse;
  onProgress?: (said: string) => void;
}

/** The agent package, made in the browser: measured boxes, previews, the library's font files, then the package. */
export async function runHandoff(o: HandoffRun): Promise<{ pkg: AgentPackage; zip: Blob }> {
  const say = o.onProgress ?? (() => {});
  const boards = o.ids.map((id) => o.state.doc.artboards.find((a) => a.id === id)).filter((a): a is DesignArtboard => !!a);
  const measured: Record<string, Record<string, { x: number; y: number; w: number; h: number }>> = {};
  for (let i = 0; i < boards.length; i++) {
    say(`Measuring ${i + 1} of ${boards.length}…`);
    const m = await measureOffscreen(boards[i], o.state.doc.tokens, o.assets).catch(() => null);
    if (m) measured[boards[i].id] = Object.fromEntries(m.texts.map((t) => [t.id, { x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) }]));
  }
  const previews = await previewsOf(boards, o.state.doc.tokens, o.assets, 2400, (d, of) => say(`Drawing previews ${d} of ${of}…`));
  say('Fetching the typefaces…');
  const faces = facesUsed({ ...o.state.doc, artboards: boards }).filter((f) => f.by === 'library').map((f) => f.name);
  const libraryFonts = await libraryFontFiles(faces);
  say('Writing the instructions…');
  const fonts = await fontsWithData(o.fonts);
  const pkg = await agentPackage({ agent: o.agent, stack: o.stack, name: o.name, state: o.state, artboards: boards.map((a) => a.id), assets: o.assets, fonts, libraryFonts, previews, measured, note: o.note, parse: o.parse });
  say('Packing…');
  return { pkg, zip: asBlob(await writeArchive(pkg.files)) };
}

/** Some of a package's files as their own ZIP (the pictures alone, the specs alone). */
export async function packageSubset(pkg: AgentPackage, prefix: string): Promise<Blob | null> {
  const files = pkg.files.filter((f) => f.path.startsWith(prefix));
  return files.length ? asBlob(await writeArchive(files)) : null;
}
