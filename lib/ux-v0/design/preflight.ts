// lib/ux-v0/design/preflight.ts — every artboard checked before it leaves: what would go wrong, said plainly.
//
// The look pass is told what was measured; the person was not, except through the designer's answers. Preflight puts
// the same measurements in front of the person, sorted and grouped, with what each one means and what would fix it,
// before anything is exported or handed over. Nothing here changes the design.
//
// Sources, all measured on the artboard as drawn (components/ux-v0/design/runtime.ts measureArtboard) or read from
// its markup — never guessed:
//   fonts         a face the design asks for that cannot be served (it would be drawn in a fallback)
//   overlaps      words drawn over other words where neither holds the other (layered type is sometimes the idea:
//                 said as something to check, never as an error)
//   pictures      a picture the design places that this project does not hold; one that failed to load; one fetched
//                 from the web (the sandboxed frame and every export leave it out)
//   accessibility contrast measured on the picture; a picture with no alternative text; words too small to read at
//                 the size the work is seen; a page whose headings skip a level or that has no main heading;
//                 motion with no still alternative
//   layout        words cut off or run past the edge; a web page wider than a phone
//   place         what a platform draws over it, a print sheet's trim and safe margin, a picture enlarged past its pixels
//   brand         colours and faces outside its system, a protected logo drawn wrongly
//   export        a picture larger than an export can draw at full scale
// Each item: how serious (error: it will come out wrong; warning: likely wrong, check it; note: worth knowing), the
// element it is about when there is one, and what would fix it.

import type { DesignArtboard } from './doc';
import type { Parse } from './elements';
import type { TextBox } from './contrast';
import type { ImageBox } from './brandcheck';

export type Severity = 'error' | 'warning' | 'note';
export type PreflightKind = 'fonts' | 'overlap' | 'pictures' | 'accessibility' | 'layout' | 'place' | 'brand' | 'export';
export const KIND_LABEL: Record<PreflightKind, string> = {
  fonts: 'Typefaces',
  overlap: 'Overlaps',
  pictures: 'Pictures',
  accessibility: 'Accessibility',
  layout: 'Layout',
  place: 'Where it is seen',
  brand: 'Brand',
  export: 'Export',
};

export interface PreflightItem {
  artboard: string;
  kind: PreflightKind;
  severity: Severity;
  /** the element it is about (data-sx), when there is one */
  element: string | null;
  text: string;
  /** what would fix it, in a few words (absent when the text says it) */
  fix?: string;
}

export interface PreflightInput {
  a: DesignArtboard;
  /** what was measured as drawn: the facts the look is told, and the boxes of words and pictures (null: not measured) */
  measured: { facts: string[]; texts: TextBox[]; images: ImageBox[] } | null;
  /** faces it asks for that the library cannot serve (lib/ux-v0/design/frame.ts unservedFaces) */
  unserved: string[];
  /** the pictures this browser holds for the project (and its company's library) */
  held: ReadonlySet<string>;
  parse: Parse;
}

/** The largest side, in pixels, an export draws at full scale (lib/ux-v0/design/export.ts artboardPicture's cap). */
export const EXPORT_CAP = 8000;

const fixOf = (fact: string): string | undefined => {
  const m = /;\s*([^;]{8,140})$/.exec(fact);
  return m ? m[1].trim() : undefined;
};
const elementOf = (fact: string): string | null => /data-sx="(e\d+)"/.exec(fact)?.[1] ?? null;

/** A measured fact (the look's own words) sorted into what it is about, and how serious. */
export function sortFact(artboard: string, fact: string): PreflightItem {
  const f = fact.toLowerCase();
  const kind: PreflightKind = /contrast|reads at|motion|reduced motion|prefers-reduced/.test(f)
    ? 'accessibility'
    : /fallback face|cannot be served|not in the (font )?library|drawn in a fallback/.test(f)
      ? 'fonts'
      : /brand|logo|outside its system|off-palette|not one of/.test(f)
        ? 'brand'
        : /platform|interface|under the|trim|safe margin|bleed|pixels to the inch|ppi|enlarged/.test(f)
          ? 'place'
          : 'layout';
  const severity: Severity = /cut off|run past|outside the artboard|cannot be served|fallback face|enlarged past|stretched|distorted|cropped/.test(f) ? 'error' : /contrast|under the|trim|scrolls sideways/.test(f) ? 'warning' : 'note';
  return { artboard, kind, severity, element: elementOf(fact), text: fact.replace(/\s+/g, ' ').trim(), ...(fixOf(fact) ? { fix: fixOf(fact) } : {}) };
}

/** Words drawn over other words, where neither box holds the other: something to check (see the head). */
export function overlapsOf(texts: readonly TextBox[]): { a: TextBox; b: TextBox; share: number }[] {
  const out: { a: TextBox; b: TextBox; share: number }[] = [];
  const t = texts.filter((x) => x.w > 2 && x.h > 2 && x.text.trim());
  for (let i = 0; i < t.length; i++) {
    for (let j = i + 1; j < t.length; j++) {
      const a = t[i];
      const b = t[j];
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      if (!ix || !iy) continue;
      const inter = ix * iy;
      const small = Math.min(a.w * a.h, b.w * b.h);
      // one inside the other (a word inside its own line, a span inside its heading): not an overlap
      const holds = (p: TextBox, q: TextBox) => q.x >= p.x - 1 && q.y >= p.y - 1 && q.x + q.w <= p.x + p.w + 1 && q.y + q.h <= p.y + p.h + 1;
      if (holds(a, b) || holds(b, a)) continue;
      const share = inter / Math.max(1, small);
      if (share >= 0.2) out.push({ a, b, share });
    }
  }
  return out.sort((x, y) => y.share - x.share).slice(0, 6);
}

/** The smallest size words may be set at, in the artboard's own pixels, for where it is seen. */
export function minTextPx(a: Pick<DesignArtboard, 'medium' | 'width' | 'format'>): number {
  // print: 6 pt on the sheet (CSS pixels are 1/96 in, so 6 pt = 8 px); a web page or app screen: 12 px (11 px is the
  // floor most platforms set for body text, with a margin); a picture made for a feed or a story is seen shrunk to a
  // phone's width, so its floor scales with how much it shrinks (1080 px shown at about 390 px)
  if (a.medium === 'print') return 8;
  if (a.medium === 'screen' && a.width >= 800 && a.format !== 'desktop-screen' && a.format !== 'presentation') return Math.round(12 * Math.max(1, a.width / 390));
  return 12;
}

/** Everything wrong with one artboard, most serious first. */
export function preflightArtboard(x: PreflightInput): PreflightItem[] {
  const { a } = x;
  const out: PreflightItem[] = [];
  const id = a.id;
  for (const f of x.unserved) out.push({ artboard: id, kind: 'fonts', severity: 'error', element: null, text: `“${f}” is asked for but cannot be served: it would be drawn in a fallback face, in the canvas and in every export.`, fix: 'Choose a library face, or add the company’s own font file' });
  for (const f of x.measured?.facts ?? []) {
    // the faces are already said above, from the same measurement
    if (x.unserved.length && /fallback face/i.test(f)) continue;
    out.push(sortFact(id, f));
  }
  if (x.measured) {
    for (const o of overlapsOf(x.measured.texts)) out.push({ artboard: id, kind: 'overlap', severity: 'warning', element: o.a.id, text: `“${o.a.text.slice(0, 40)}” and “${o.b.text.slice(0, 40)}” are drawn over each other (${Math.round(o.share * 100)}% of the smaller).`, fix: 'If it is not meant as layered type, move one of them' });
    const floor = minTextPx(a);
    const tiny = x.measured.texts.filter((t) => t.size > 0 && t.size < floor && t.text.trim().length > 1);
    for (const t of tiny.slice(0, 4)) out.push({ artboard: id, kind: 'accessibility', severity: 'warning', element: t.id, text: `“${t.text.slice(0, 40)}” is set at ${Math.round(t.size * 10) / 10} px; where this is seen, ${floor} px is about the smallest that reads.`, fix: `Set it at ${floor} px or more` });
    for (const im of x.measured.images.filter((i) => i.nw === 0 && !i.vec)) out.push({ artboard: id, kind: 'pictures', severity: 'error', element: im.id, text: 'A picture on it did not load: it is drawn as nothing.', fix: 'Replace it, or remove it' });
  }
  // from the markup itself
  const d = x.parse(`<!doctype html><html><body><div>${a.html}</div></body></html>`);
  const missing = new Set<string>();
  for (const m of a.html.matchAll(/asset:([A-Za-z0-9_-]{1,40})/g)) if (!x.held.has(m[1])) missing.add(m[1]);
  for (const m of missing) out.push({ artboard: id, kind: 'pictures', severity: 'error', element: elementPlacing(d, m), text: `It places a picture this project does not hold here (asset:${m}): it is drawn as nothing and left out of every export.`, fix: 'Add the picture to the project, or open it where it is kept' });
  if (/url\(\s*['"]?https?:/i.test(a.html) || /<img[^>]+src=["']https?:/i.test(a.html)) out.push({ artboard: id, kind: 'pictures', severity: 'warning', element: null, text: 'It fetches a picture from the web: the canvas and every export leave it out.', fix: 'Add the picture to the project instead' });
  for (const img of Array.from(d.querySelectorAll('img'))) {
    const alt = img.getAttribute('alt');
    if (img.getAttribute('aria-hidden') === 'true' || img.getAttribute('role') === 'presentation') continue;
    if (alt === null || !alt.trim()) out.push({ artboard: id, kind: 'accessibility', severity: a.medium === 'web' ? 'warning' : 'note', element: img.getAttribute('data-sx'), text: 'A picture has no alternative text: someone using a screen reader is told nothing about it.', fix: 'Say what it shows, or mark it decorative' });
  }
  if (a.medium === 'web' && a.format === 'web-page') {
    const hs = Array.from(d.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((h) => Number(h.tagName[1]));
    if (!hs.includes(1)) out.push({ artboard: id, kind: 'accessibility', severity: 'note', element: null, text: 'The page has no main heading (h1): search engines and screen readers look for one.' });
    for (let i = 1; i < hs.length; i++) if (hs[i] > hs[i - 1] + 1) {
      out.push({ artboard: id, kind: 'accessibility', severity: 'note', element: null, text: `Its headings skip a level (h${hs[i - 1]} to h${hs[i]}): a screen reader's outline of the page breaks there.` });
      break;
    }
    for (const l of Array.from(d.querySelectorAll('a'))) if (!(l.textContent ?? '').trim() && !l.getAttribute('aria-label')) {
      out.push({ artboard: id, kind: 'accessibility', severity: 'warning', element: l.getAttribute('data-sx'), text: 'A link has no words: nobody can tell where it goes without seeing it.', fix: 'Give it words, or an aria-label' });
      break;
    }
  }
  const side = Math.max(a.width, a.height) * (a.medium === 'print' ? 1 : 2);
  if (side > EXPORT_CAP) out.push({ artboard: id, kind: 'export', severity: 'note', element: null, text: `At its export size its longer side is ${side} px, more than an export draws (${EXPORT_CAP} px): its pictures come out smaller than full scale.` });
  if (!x.measured) out.push({ artboard: id, kind: 'export', severity: 'note', element: null, text: 'It could not be measured in time: the checks that need it drawn were not made.' });
  const rank: Record<Severity, number> = { error: 0, warning: 1, note: 2 };
  return out.sort((p, q) => rank[p.severity] - rank[q.severity]);
}

const elementPlacing = (d: Document, asset: string): string | null => {
  for (const el of Array.from(d.querySelectorAll('[data-sx]'))) {
    if ((el.getAttribute('src') ?? '').includes(`asset:${asset}`) || (el.getAttribute('style') ?? '').includes(`asset:${asset}`)) return el.getAttribute('data-sx');
  }
  return null;
};

/** The whole project: counts by severity, and every item by artboard. */
export function preflightSummary(items: readonly PreflightItem[]): { errors: number; warnings: number; notes: number; clean: boolean } {
  const errors = items.filter((i) => i.severity === 'error').length;
  const warnings = items.filter((i) => i.severity === 'warning').length;
  return { errors, warnings, notes: items.length - errors - warnings, clean: !errors && !warnings };
}
