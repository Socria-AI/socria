// lib/ux-v0/exchange/registry.ts — every way work leaves Palette, as data: what each export is, what it can be made
// of (a selected element, artboards, the whole project) and which settings it takes. The Import / Export panel is drawn
// from this list, and a new destination (a Figma plug-in's format, another agent, another file type) is added here
// beside its writer — the panel and the rest of the engine do not change.
//
// Also here: the parts of an export that are files of their own and need no browser — the components as Palette's
// component document, the SVG drawings a design holds, the project's fonts with their metadata.

import type { DesignAsset, DesignFont, DesignState } from '../design/doc';
import type { Parse } from '../design/elements';
import { componentsOf } from '../design/handoff';
import { sanitizeSvg } from '../dsi/assets';
import { slugOf } from './bundle';

export type ExportId =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'svg'
  | 'pdf'
  | 'print-pdf'
  | 'html'
  | 'walkthrough'
  | 'png-zip'
  | 'video'
  | 'frames'
  | 'tokens-css'
  | 'tokens-json'
  | 'design-system'
  | 'components'
  | 'svg-assets'
  | 'fonts'
  | 'bundle'
  | 'developer';

export type ExportScope = 'element' | 'artboards' | 'project';
export type ExportSetting = 'scale' | 'quality' | 'transparent';
export type ExportGroup = 'Pictures' | 'Documents' | 'For developers' | 'Design system' | 'Typography' | 'Project';

export interface ExportFormat {
  id: ExportId;
  name: string;
  group: ExportGroup;
  /** what it makes, in a few words */
  note: string;
  scopes: readonly ExportScope[];
  settings: readonly ExportSetting[];
  /** the file it makes (or that a ZIP holds) */
  ext: string;
  /** what it cannot do, said where it is offered */
  limits?: string;
}

export const EXPORTS: readonly ExportFormat[] = [
  { id: 'png', name: 'PNG', group: 'Pictures', note: 'Lossless, with transparency where the design has none behind it.', scopes: ['element', 'artboards'], settings: ['scale', 'transparent'], ext: 'png' },
  { id: 'jpeg', name: 'JPEG', group: 'Pictures', note: 'Smaller files for photographs; no transparency.', scopes: ['element', 'artboards'], settings: ['scale', 'quality'], ext: 'jpg' },
  { id: 'webp', name: 'WebP', group: 'Pictures', note: 'Small files for the web, with transparency.', scopes: ['element', 'artboards'], settings: ['scale', 'quality', 'transparent'], ext: 'webp' },
  { id: 'svg', name: 'SVG', group: 'Pictures', note: 'The artboard as live text and shapes, faces and pictures inside.', scopes: ['element', 'artboards'], settings: [], ext: 'svg', limits: 'It opens in browsers; vector editors (Illustrator, Figma) do not read the HTML inside it — export the drawings themselves as SVG assets for those.' },
  { id: 'png-zip', name: 'PNGs in one ZIP', group: 'Pictures', note: 'Every chosen artboard as a numbered PNG.', scopes: ['artboards'], settings: [], ext: 'zip' },
  { id: 'pdf', name: 'PDF', group: 'Documents', note: 'One page per artboard, at its size.', scopes: ['artboards'], settings: [], ext: 'pdf' },
  { id: 'print-pdf', name: 'Print PDF', group: 'Documents', note: 'Bleed and crop marks, pictures at print resolution.', scopes: ['artboards'], settings: [], ext: 'pdf', limits: 'RGB, not CMYK: a printer converts it.' },
  { id: 'walkthrough', name: 'Click-through HTML', group: 'Documents', note: 'One file presenting the artboards in order (a prototype where screens link).', scopes: ['artboards'], settings: [], ext: 'html' },
  { id: 'video', name: 'Video', group: 'Documents', note: 'A moving artboard as MP4 or WebM.', scopes: ['artboards'], settings: [], ext: 'mp4' },
  { id: 'frames', name: 'Frames', group: 'Documents', note: 'A moving artboard as numbered PNG frames.', scopes: ['artboards'], settings: [], ext: 'zip' },
  { id: 'html', name: 'HTML page', group: 'For developers', note: 'The artboard as one web page, pictures inside.', scopes: ['element', 'artboards'], settings: [], ext: 'html' },
  { id: 'developer', name: 'Developer handoff', group: 'For developers', note: 'Tokens, a page and spec per artboard, components in React, HTML and CSS, pictures, faces.', scopes: ['artboards'], settings: [], ext: 'zip' },
  { id: 'components', name: 'Components', group: 'For developers', note: 'The parts the design repeats: HTML, CSS, React, and a JSON Palette reads back.', scopes: ['project'], settings: [], ext: 'zip' },
  { id: 'svg-assets', name: 'SVG assets', group: 'For developers', note: 'The drawings in the design and its SVG pictures, each a file a vector editor opens.', scopes: ['artboards'], settings: [], ext: 'zip' },
  { id: 'tokens-css', name: 'Tokens (CSS)', group: 'Design system', note: 'The shared tokens, as the design writes them.', scopes: ['project'], settings: [], ext: 'css' },
  { id: 'tokens-json', name: 'Tokens (W3C JSON)', group: 'Design system', note: 'W3C design tokens: Tokens Studio, Style Dictionary and Figma plug-ins read them.', scopes: ['project'], settings: [], ext: 'json' },
  { id: 'design-system', name: 'Design system', group: 'Design system', note: 'Colours, type and font sources, spacing, rules, components and tokens, in one versioned JSON.', scopes: ['project'], settings: [], ext: 'json' },
  { id: 'fonts', name: 'Fonts', group: 'Typography', note: 'The project’s font files with their names and licences.', scopes: ['project'], settings: [], ext: 'zip', limits: 'Files go out as they came in: no format is converted. Palette does not generate typefaces.' },
  { id: 'bundle', name: 'Palette project', group: 'Project', note: 'The whole project in one .palette file — to open in another Palette, or keep.', scopes: ['project'], settings: [], ext: 'palette' },
];

export const exportOf = (id: ExportId) => EXPORTS.find((e) => e.id === id)!;

/** What Palette brings in, for the panel's help line and the docs. */
export const IMPORT_FORMATS: readonly { group: string; formats: string; becomes: string }[] = [
  { group: 'Pictures', formats: 'PNG, JPEG, WebP, GIF', becomes: 'project pictures, or artboards at their own size' },
  { group: 'Drawings', formats: 'SVG', becomes: 'editable drawings on an artboard, or pictures (made safe first)' },
  { group: 'Documents', formats: 'PDF', becomes: 'each page as an artboard or a picture' },
  { group: 'Typography', formats: 'TTF, OTF, WOFF, WOFF2', becomes: 'the project’s fonts, with their names and licence' },
  { group: 'Web', formats: 'HTML with its CSS and pictures', becomes: 'artboards (scripts and remote addresses removed)' },
  { group: 'Design system', formats: 'W3C design tokens, Tokens Studio, Style Dictionary, Figma variables, CSS custom properties, Palette design system', becomes: 'token changes you review one by one' },
  { group: 'Components', formats: 'Palette components JSON', becomes: 'a component sheet artboard' },
  { group: 'Briefs', formats: 'Markdown, text', becomes: 'notes in the creative brief' },
  { group: 'Projects', formats: '.palette bundles; ZIPs of any of the above', becomes: 'a new project, or a comparison with this one' },
];

export const COMPONENTS_FORMAT = 'palette.components';

/** The parts the design repeats as Palette's component document (format "palette.components", version 1). */
export function componentsDocument(state: DesignState, parse: Parse, name: string): { json: Record<string, unknown>; files: { path: string; data: string }[] } {
  const comps = componentsOf(state.doc, parse);
  const names = new Map(state.doc.artboards.map((a) => [a.id, a.name]));
  const files: { path: string; data: string }[] = [];
  for (const c of comps) files.push({ path: `${c.name}.html`, data: c.html }, { path: `${c.name}.css`, data: c.css }, { path: `${c.name}.tsx`, data: c.tsx });
  return {
    json: { format: COMPONENTS_FORMAT, version: 1, generator: 'Palette', project: name, components: comps.map((c) => ({ name: c.name, uses: c.count, artboards: c.artboards.map((id) => names.get(id) ?? id), html: c.html.replace(/^\s*<!--[\s\S]*?-->\s*/, ''), css: c.css, files: { html: `${c.name}.html`, css: `${c.name}.css`, react: `${c.name}.tsx` } })) },
    files,
  };
}

/**
 * The drawings a design holds as SVG files a vector editor opens: every <svg> drawn in the chosen artboards (made safe,
 * sized, its colours as the page resolves them where it says them plainly) and every SVG picture the project keeps.
 */
export function svgAssetsOf(state: DesignState, ids: readonly string[], parse: Parse, assets: ReadonlyMap<string, string>, pictures: readonly DesignAsset[]): { path: string; data: string }[] {
  const out: { path: string; data: string }[] = [];
  const used = new Set<string>();
  const name = (base: string) => {
    let s = base || 'drawing';
    for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
    used.add(s);
    return s;
  };
  for (const a of state.doc.artboards.filter((x) => ids.includes(x.id))) {
    const body = parse(`<!doctype html><body>${a.html}</body>`).body;
    let n = 0;
    for (const el of Array.from(body.querySelectorAll('svg'))) {
      if (el.parentElement?.closest('svg')) continue;
      const clone = el.cloneNode(true) as Element;
      clone.removeAttribute('class');
      for (const x of [clone, ...Array.from(clone.querySelectorAll('*'))]) x.removeAttribute('data-sx');
      if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      try {
        const s = sanitizeSvg(clone.outerHTML);
        if (!s.elements || s.rasterOnly) continue;
        out.push({ path: `${name(`${slugOf(a.name) || 'artboard'}-${++n}`)}.svg`, data: `<?xml version="1.0" encoding="UTF-8"?>\n${s.svg.replace(/^<svg\b(?![^>]*\swidth=)/, `<svg width="${s.width}" height="${s.height}"`)}\n` });
      } catch {
        /* not a drawing a file can hold */
      }
    }
  }
  for (const p of pictures) {
    const url = assets.get(p.id);
    if (!url || !/^data:image\/svg\+xml/.test(url)) continue;
    const b64 = /;base64,(.*)$/s.exec(url)?.[1];
    const text = b64 ? new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))) : decodeURIComponent(url.slice(url.indexOf(',') + 1));
    out.push({ path: `${name(`picture-${slugOf(p.name) || p.id}`)}.svg`, data: text });
  }
  return out;
}

/** The project's fonts as a metadata file beside their files. */
export function fontsManifest(fonts: readonly DesignFont[], files: ReadonlyMap<string, string>): Record<string, unknown> {
  return {
    format: 'palette.fonts',
    version: 1,
    about: 'Font files kept in a Palette project, as they came in (no format was converted). Their licences are their own.',
    fonts: fonts.map((f) => ({ family: f.family, weight: f.weight, italic: f.italic, format: f.format, file: files.get(f.id) ?? null, bytes: f.bytes, sha256: f.sha256 || null, licence: f.licence || 'the file states none', ...(f.meta ? { meta: f.meta } : {}) })),
  };
}
