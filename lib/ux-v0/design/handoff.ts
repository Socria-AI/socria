// lib/ux-v0/design/handoff.ts — a design handed to the engineer who builds it: the files to build it from.
//
// A HANDOFF PACKAGE is what an engineer needs to build a SocriaUX design, as files to open, read and copy: the design
// tokens (tokens.css as the design writes it, the same tokens as W3C design tokens and as a Tailwind theme), each
// artboard as a page of its own (index.html and its styles.css), the parts the design repeats as components (their
// HTML, their CSS and a React component that takes their texts as props), the pictures, the faces with where they
// come from and their licences, and a spec of every element on every artboard.
//
// NOTHING IS INVENTED. Everything is read from the design: its markup, its styles, its tokens. A token's type is read
// from its value (and from its name only where the value cannot say); a component is a structure the markup really
// repeats — the same tag and classes holding the same children, twice or more — named after its class; a spec carries
// the CSS as the design writes it, resolved the way a browser cascades it. What only a browser knows (where each
// element lands, its computed style) is used when the canvas measured it, and is said to be missing when it did not:
// a spec says "not measured", never a guessed position. What is approximate is said where it is: a colour written
// outside sRGB is converted for tokens.json; a rule under a condition that cannot be judged at the artboard's size is
// left out of the specs and counted; a face the font library cannot serve is drawn in a fallback.
//
// THE PAGES ARE THE ARTBOARDS AS SOCRIAUX DRAWS THEM (frame.ts, export.ts): the same root element (.sx-root), the same
// reading of :root, html and body as that root, the same faces linked — split into files, with the canvas's element
// ids taken out and the pictures beside them in assets/ instead of inside. Everything works on text through a parser
// passed in (elements.ts), so it runs in the browser and under test alike; only handoffZip loads JSZip.

import { parseCss, splitDecls, varsIn, type CssDecl, type CssRule } from '../dsi/css-parse';
import { dtcgColour, hexA, parseColour } from '../dsi/colour';
import { graphicFont, graphicFontStylesheet } from '../fonts';
import type { DesignArtboard, DesignDoc } from './doc';
import { prepareFragment, type Parse } from './elements';
import { formatOf, sizeLabel } from './formats';
import { baseCss, effectiveCss, faceHeads, facesFor, scopeCss } from './frame';
import { faceStatus, ownFamilies, ownFonts, type OwnFont } from './typefaces';

// ── the shapes ──

export type HandoffTokenType = 'color' | 'dimension' | 'fontFamily' | 'fontWeight' | 'number' | 'other';

/** A custom property of the design's tokens: its name (--color-ink), its value as written, its type as read. */
export interface HandoffToken {
  name: string;
  value: string;
  type: HandoffTokenType;
}

export interface ElementSpec {
  /** the element's id on the canvas (data-sx) */
  id: string;
  tag: string;
  /** its words: the whole text of an element of running text, else its own loose text; a line break as \n */
  text: string;
  /** where the browser drew it, from the artboard's top-left corner, in CSS pixels (only when measured) */
  box?: { x: number; y: number; w: number; h: number };
  /** its styles: as the design writes them (cascaded), or as the browser computed them (see `from`) */
  css: Record<string, string>;
  /** property → the var(--token) it uses or whose value it matches */
  tokens: Record<string, string>;
  /** the properties in `tokens` whose token was found by an equal value, not named by the design with var() */
  sameValue?: string[];
  /** its class attribute, as written */
  classes?: string;
  /** what `css` holds: the design's CSS as written, or the browser's computed values */
  from?: 'written' | 'computed';
  /** properties in `css` that reach it from an element around it (colour and type are inherited) */
  inherited?: string[];
  /** what it points at or shows: src, alt, href, title, aria-label, role, data-go */
  attrs?: Record<string, string>;
}

/** Measured boxes from the browser are optional: when absent, specs carry the CSS as written and say boxes were not measured. */
export interface HandoffInput {
  doc: DesignDoc;
  name: string;
  /** id → data URL */
  assets: ReadonlyMap<string, string>;
  /** artboard id → element id → box */
  measured?: Record<string, Record<string, { x: number; y: number; w: number; h: number }>>;
  /** artboard → element → computed CSS props */
  computed?: Record<string, Record<string, Record<string, string>>>;
}

export interface HandoffFile {
  path: string;
  data: string | Uint8Array;
}

export interface HandoffComponent {
  name: string;
  count: number;
  /** the ids of the artboards it is found on */
  artboards: string[];
  html: string;
  css: string;
  tsx: string;
}

// ── small things ──

const collapse = (s: string) => s.replace(/\s+/g, ' ');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cssComment = (s: string) => collapse(s).replace(/\*\//g, '* /').trim();
const htmlComment = (s: string) => collapse(s).replace(/--/g, '- -').trim();
const jsLine = (s: string) => collapse(s).trim();
/** Text shown in Markdown exactly as it is (its line breaks as <br>). */
const mdText = (s: string) =>
  s
    .split('\n')
    .map((l) => collapse(l).replace(/([\\`*_{}[\]<>|#~])/g, '\\$1'))
    .join('<br>');
const mdCode = (s: string) => {
  const t = collapse(s).trim().replace(/\|/g, '\\|');
  return t.includes('`') ? `\`\` ${t} \`\`` : `\`${t}\``;
};
const quoted = (s: string, max = 0) => {
  const one = collapse(s).trim();
  return `“${max && one.length > max ? `${one.slice(0, max)}…` : one}”`;
};
const escTitle = (s: string) => s.replace(/[<&]/g, '');
const ASSET_REF = /asset:([A-Za-z0-9_-]{1,40})/g;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const MEDIUM: Record<DesignArtboard['medium'], string> = { web: 'for the web', screen: 'for screens', print: 'for print' };

/** The index of the first comma outside parentheses and quotes, or -1. */
function topComma(s: string): number {
  let depth = 0;
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '\\') i++;
      else if (ch === q) q = '';
    } else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) return i;
  }
  return -1;
}

/** A list split on its top-level commas (selectors, font lists, shadow layers). */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let rest = s;
  for (let i = topComma(rest); i >= 0; i = topComma(rest)) {
    out.push(rest.slice(0, i));
    rest = rest.slice(i + 1);
  }
  out.push(rest);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** A value split on its top-level spaces (the parts of a shorthand). */
function splitSpaces(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s.trim()) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const unquote = (s: string) => s.trim().replace(/^(["'])([\s\S]*)\1$/, '$2').trim();

/** A value that is one var() and nothing else: its name and fallback. */
function wholeVar(v: string): { name: string; fallback?: string } | null {
  const s = v.trim();
  if (!/^var\(/i.test(s)) return null;
  let depth = 0;
  for (let i = 3; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') {
      depth--;
      if (depth === 0 && i !== s.length - 1) return null;
    }
  }
  if (depth !== 0) return null;
  const inner = s.slice(4, -1);
  const comma = topComma(inner);
  const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
  if (!/^--[\w-]+$/.test(name)) return null;
  return comma < 0 ? { name } : { name, fallback: inner.slice(comma + 1).trim() };
}

/** A token's value with whole var() references followed through the tokens, as CSS would; null when it leads nowhere. */
function resolvedValue(value: string, defs: ReadonlyMap<string, string>, seen: Set<string> = new Set()): string | null {
  const v = value.trim();
  const ref = wholeVar(v);
  if (!ref) return v;
  if (defs.has(ref.name) && !seen.has(ref.name)) {
    seen.add(ref.name);
    return resolvedValue(defs.get(ref.name)!, defs, seen);
  }
  // (a property that is not set, or that refers to itself, makes var() fall back)
  return ref.fallback !== undefined ? resolvedValue(ref.fallback, defs, seen) : null;
}

/** A name for a file: the rule export.ts names files by (fileName — not imported: export.ts is a browser module), with an accented letter kept as its letter. */
function slugOf(s: string): string {
  const t = s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 60);
  return WINDOWS_RESERVED.test(t) ? `${t}-artboard` : t;
}

const words = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
const pascal = (s: string) => words(s).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
const camel = (s: string) => {
  const p = pascal(s);
  return p ? p[0].toLowerCase() + p.slice(1) : '';
};

/** A data URL's bytes and type; null when it is not one this can read. */
function dataUrlBytes(url: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]*)((?:;[^;,]*)*?)(;base64)?,([\s\S]*)$/i.exec(url.trim());
  if (!m) return null;
  const mime = (m[1] || 'text/plain').toLowerCase();
  try {
    if (m[3]) {
      const bin = atob(m[4].replace(/\s+/g, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { mime, bytes };
    }
    return { mime, bytes: new TextEncoder().encode(decodeURIComponent(m[4])) };
  } catch {
    return null;
  }
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };
const extOf = (mime: string): string => EXT[mime] ?? ((mime.split('/')[1] ?? '').replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin');

/** The asset ids a text refers to. */
const assetIds = (s: string) => [...s.matchAll(ASSET_REF)].map((m) => m[1]);

/** Every asset:<id> in a stylesheet replaced by where its file is (left as written when there is none). */
const withAssetPaths = (css: string, path: (id: string) => string | null) => css.replace(ASSET_REF, (m, id: string) => path(id) ?? m);

/** Every asset:<id> in an element's attributes (never in its words) replaced by where its file is. */
function assetAttrs(root: Element, path: (id: string) => string | null): void {
  for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const at of Array.from(el.attributes)) if (at.value.includes('asset:')) el.setAttribute(at.name, withAssetPaths(at.value, path));
  }
}

/** The fragment placed in its root, as the frame places it (frame.ts). */
function rootOf(parse: Parse, html: string): { doc: Document; root: Element } {
  const doc = parse(`<!doctype html><html><head></head><body><div class="sx-root">${html}</div></body></html>`);
  return { doc, root: doc.body.firstElementChild ?? doc.body };
}

const NOT_CONTENT = new Set(['style', 'script', 'template', 'noscript']);
const kidsOf = (el: Element) => Array.from(el.children).filter((k) => !NOT_CONTENT.has(k.localName.toLowerCase()));
const classesOf = (el: Element) => [...new Set((el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean))];
const inSvg = (el: Element) => !!el.parentElement?.closest('svg');

// ── CSS read as rules: what applies to an element, and how strongly ──

type Spec3 = [number, number, number];
const cmp3 = (x: Spec3, y: Spec3) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];

/** A selector's specificity (Selectors Level 4: :is/:not/:has take their strongest argument, :where none). */
export function specificity(sel: string): Spec3 {
  let a = 0;
  let b = 0;
  let c = 0;
  const n = sel.length;
  const identEnd = (j: number) => {
    while (j < n && /[\w\-\u00a0-\uffff\\]/.test(sel[j])) j += sel[j] === '\\' ? 2 : 1;
    return j;
  };
  const parenEnd = (j: number) => {
    let depth = 0;
    let q = '';
    for (; j < n; j++) {
      const ch = sel[j];
      if (q) {
        if (ch === '\\') j++;
        else if (ch === q) q = '';
      } else if (ch === '"' || ch === "'") q = ch;
      else if (ch === '(') depth++;
      else if (ch === ')' && --depth === 0) return j + 1;
    }
    return n;
  };
  const strongest = (list: string) => splitTop(list).map(specificity).sort(cmp3).pop();
  let i = 0;
  while (i < n) {
    const ch = sel[i];
    if (ch === '#') {
      a++;
      i = identEnd(i + 1);
    } else if (ch === '.') {
      b++;
      i = identEnd(i + 1);
    } else if (ch === '[') {
      b++;
      let q = '';
      for (i++; i < n; i++) {
        const x = sel[i];
        if (q) {
          if (x === '\\') i++;
          else if (x === q) q = '';
        } else if (x === '"' || x === "'") q = x;
        else if (x === ']') break;
      }
      i++;
    } else if (ch === ':') {
      if (sel[i + 1] === ':') {
        c++;
        i = identEnd(i + 2);
        if (sel[i] === '(') i = parenEnd(i);
        continue;
      }
      const end = identEnd(i + 1);
      const name = sel.slice(i + 1, end).toLowerCase();
      i = end;
      if (/^(before|after|first-line|first-letter)$/.test(name)) {
        c++;
        continue;
      }
      if (sel[i] === '(') {
        const close = parenEnd(i);
        const inner = sel.slice(i + 1, close - 1);
        i = close;
        if (name === 'where') continue;
        let best: Spec3 | undefined;
        if (/^(is|not|has|matches|-webkit-any|-moz-any)$/.test(name)) best = strongest(inner);
        else {
          b++;
          const of = /^nth-(last-)?child$/.test(name) ? /\sof\s([\s\S]+)$/i.exec(inner) : null;
          if (of) best = strongest(of[1]);
        }
        if (best) {
          a += best[0];
          b += best[1];
          c += best[2];
        }
        continue;
      }
      b++;
    } else if (/[\s>+~*,|&]/.test(ch)) i++;
    else {
      const j = identEnd(i);
      if (j === i) i++;
      else {
        c++;
        i = j;
      }
    }
  }
  return [a, b, c];
}

const px16 = (v: string): number | null => {
  const m = /^(-?[\d.]+)(px|em|rem)?$/.exec(v.trim());
  if (!m) return null;
  const x = parseFloat(m[1]);
  if (!Number.isFinite(x)) return null;
  return m[2] === 'em' || m[2] === 'rem' ? x * 16 : m[2] === 'px' || x === 0 ? x : null;
};

const compare = (x: number, op: string, y: number) => (op === '<' ? x < y : op === '<=' ? x <= y : op === '>' ? x > y : op === '>=' ? x >= y : x === y);

/** One media feature at the artboard's size: true, false, or null when it cannot be judged here. */
function mediaFeature(f: string, w: number, h: number): boolean | null {
  const size = (d: string) => (d === 'width' ? w : h);
  const minmax = /^(min-|max-)?(width|height)\s*:\s*(\S+)$/.exec(f);
  if (minmax) {
    const v = px16(minmax[3]);
    if (v === null) return null;
    const x = size(minmax[2]);
    return minmax[1] === 'min-' ? x >= v : minmax[1] === 'max-' ? x <= v : x === v;
  }
  const o = /^orientation\s*:\s*(portrait|landscape)$/.exec(f);
  if (o) return o[1] === 'portrait' ? h >= w : w > h;
  const both = /^(\S+)\s*(<=|<|>=|>)\s*(width|height)\s*(<=|<|>=|>)\s*(\S+)$/.exec(f);
  if (both) {
    const lo = px16(both[1]);
    const hi = px16(both[5]);
    if (lo === null || hi === null) return null;
    return compare(lo, both[2], size(both[3])) && compare(size(both[3]), both[4], hi);
  }
  const right = /^(width|height)\s*(<=|<|>=|>|=)\s*(\S+)$/.exec(f);
  if (right) {
    const v = px16(right[3]);
    return v === null ? null : compare(size(right[1]), right[2], v);
  }
  const left = /^(\S+)\s*(<=|<|>=|>|=)\s*(width|height)$/.exec(f);
  if (left) {
    const v = px16(left[1]);
    return v === null ? null : compare(v, left[2], size(left[3]));
  }
  return null;
}

/** A media query at the artboard's size (the frame is the artboard's size): true, false, or null when it cannot be judged. */
function mediaHolds(query: string, w: number, h: number): boolean | null {
  let unknown = false;
  for (const one of splitTop(query.trim().toLowerCase())) {
    let s = one;
    let not = false;
    if (/^not\s/.test(s)) {
      not = true;
      s = s.slice(4).trim();
    }
    s = s.replace(/^only\s+/, '');
    let res: boolean | null = true;
    for (const part of s.split(/\s+and\s+/)) {
      const t = part.trim();
      const r = /^(all|screen)$/.test(t) ? true : /^(print|speech|tty|tv|projection|handheld|braille|embossed|aural)$/.test(t) ? false : /^\(.*\)$/.test(t) ? mediaFeature(t.slice(1, -1).trim(), w, h) : null;
      if (r === false) {
        res = false;
        break;
      }
      if (r === null) res = null;
    }
    if (res === null) unknown = true;
    else if (not ? !res : res) return true;
  }
  return unknown ? null : false;
}

/** Whether a rule's at-rule context holds at the artboard's size: @media is judged, @supports and @layer are taken to hold. */
function contextHolds(context: readonly string[], w: number, h: number): boolean | null {
  for (const p of context) {
    const name = (/^@([\w-]+)/.exec(p)?.[1] ?? '').toLowerCase();
    if (name === 'media') {
      const r = mediaHolds(p.replace(/^@media\s*/i, ''), w, h);
      if (r !== true) return r;
    } else if (name === 'starting-style') return false;
    else if (name !== 'supports' && name !== 'layer') return null;
  }
  return true;
}

const PSEUDO_ELEMENT = /::?(before|after|first-line|first-letter|marker|placeholder|selection|backdrop|file-selector-button)\b([^\s>+~]*)$/i;

/** A selector without its pseudo-element (which styles a part drawn by the element, not the element). */
function splitPseudo(sel: string): { base: string; pseudo: string } | null {
  const m = PSEUDO_ELEMENT.exec(sel);
  if (!m) return { base: sel, pseudo: '' };
  // (a pseudo-element only while hovered, focused …: a moment, not the design at rest; and what a selection, a
  // dialog's backdrop or a file button looks like is no part of the element as drawn)
  if (m[2].trim() || /^(selection|backdrop|file-selector-button)$/i.test(m[1])) return null;
  const base = sel.slice(0, m.index).trim();
  return { base: !base || /[\s>+~]$/.test(base) ? `${base}*` : base, pseudo: `::${m[1].toLowerCase()}` };
}

/** Which shorthand sets which longhand (for reading the cascade: a later shorthand resets what it covers). */
function covers(short: string, long: string): boolean {
  if (short === long) return false;
  if (short === 'margin' || short === 'padding') return long.startsWith(`${short}-`);
  if (short === 'inset') return /^(top|right|bottom|left)$/.test(long) || long.startsWith('inset-');
  if (short === 'border') return /^border-(top|right|bottom|left|width|style|color|image)(-|$)/.test(long) && !/radius/.test(long);
  if (/^border-(top|right|bottom|left)$/.test(short)) return long.startsWith(`${short}-`);
  const bwsc = /^border-(width|style|color)$/.exec(short);
  if (bwsc) return new RegExp(`^border-(top|right|bottom|left)-${bwsc[1]}$`).test(long);
  if (short === 'border-radius') return /^border-(top|bottom)-(left|right)-radius$/.test(long);
  if (short === 'font') return /^(font-(family|size|weight|style|variant|stretch)|line-height)$/.test(long);
  const families: Record<string, RegExp> = {
    background: /^background-/,
    gap: /^(row|column)-gap$/,
    flex: /^flex-(grow|shrink|basis)$/,
    'flex-flow': /^flex-(direction|wrap)$/,
    transition: /^transition-/,
    animation: /^animation-/,
    outline: /^outline-(width|style|color)$/,
    'text-decoration': /^text-decoration-/,
    'list-style': /^list-style-/,
    overflow: /^overflow-(x|y)$/,
    'place-items': /^(align|justify)-items$/,
    'place-content': /^(align|justify)-content$/,
    'place-self': /^(align|justify)-self$/,
    grid: /^grid-(template|auto)-/,
    'grid-template': /^grid-template-/,
    'grid-area': /^grid-(row|column)(-start|-end)?$/,
    'grid-row': /^grid-row-(start|end)$/,
    'grid-column': /^grid-column-(start|end)$/,
    columns: /^column-(width|count)$/,
  };
  return families[short]?.test(long) ?? false;
}

interface Cand {
  prop: string;
  value: string;
  important: boolean;
  inline: boolean;
  spec: Spec3;
  order: number;
  pseudo: string;
}

const stronger = (x: Cand, y: Cand) => Number(x.important) - Number(y.important) || Number(x.inline) - Number(y.inline) || cmp3(x.spec, y.spec) || x.order - y.order;

/** The declarations that win on an element, per property (and per pseudo-element), as the cascade decides. */
function winners(cands: readonly Cand[]): Cand[] {
  const best = new Map<string, Cand>();
  for (const c of cands) {
    const k = `${c.pseudo} ${c.prop}`;
    const was = best.get(k);
    if (!was || stronger(c, was) >= 0) best.set(k, c);
  }
  const all = [...best.values()];
  // a longhand set before (or more weakly than) a shorthand that covers it is reset by that shorthand
  return all.filter((l) => !all.some((s) => s.pseudo === l.pseudo && covers(s.prop, l.prop) && stronger(s, l) > 0)).sort((x, y) => Number(x.inline) - Number(y.inline) || x.order - y.order);
}

const declText = (d: Pick<CssDecl, 'prop' | 'value' | 'important'>) => `${d.prop}: ${d.value}${d.important ? ' !important' : ''};`;

/** A rule written back from what was read: its selectors, declarations and @media (or other) context around it. */
function ruleText(selectors: readonly string[], decls: readonly CssDecl[], context: readonly string[]): string {
  let text = `${selectors.join(',\n')} {\n${decls.map((d) => `  ${declText(d)}`).join('\n')}\n}`;
  for (const p of [...context].reverse()) text = `${p} {\n${text.replace(/^/gm, '  ')}\n}`;
  return text;
}

/** The @keyframes blocks of a stylesheet, as written, by name. */
function keyframesOf(css: string): Map<string, string> {
  const out = new Map<string, string>();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of text.matchAll(/@(?:-webkit-|-moz-)?keyframes\s+(["']?)([\w-]+)\1\s*\{/gi)) {
    let depth = 0;
    let end = -1;
    for (let i = m.index! + m[0].length - 1; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) {
        end = i + 1;
        break;
      }
    }
    if (end > 0 && !out.has(m[2])) out.set(m[2], text.slice(m.index!, end).trim());
  }
  return out;
}

const ROOT_FORM = /(^|[\s,>+~(])(:root|html|body)(?![-\w])/i;
const PURE_ROOT = /^(:root|html|body)$/i;

/**
 * The rules of the shared styles that SocriaUX applies to the artboard's root (:root, html and body read as .sx-root)
 * and that a page linking tokens.css as written would apply to the page instead: written again here, read as the root.
 * Custom properties set on the root are left out (they reach the artboard as they are, by inheritance).
 */
function rootRulesOf(tokensCss: string): string {
  const out: string[] = [];
  for (const r of parseCss(tokensCss).rules) {
    const sels = r.selectors.filter((s) => ROOT_FORM.test(s));
    if (!sels.length) continue;
    const pure = sels.every((s) => PURE_ROOT.test(s.trim()));
    const decls = pure ? r.decls.filter((d) => !d.prop.startsWith('--')) : r.decls;
    if (!decls.length) continue;
    out.push(ruleText([...new Set(sels.map((s) => scopeCss(s)))], decls, r.context));
  }
  return out.join('\n\n');
}

// ── tokens ──

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const LENGTH = /^[+-]?(\d+\.?\d*|\.\d+)(px|rem|em|%|vh|vw|vmin|vmax|svh|lvh|dvh|svw|lvw|dvw|pt|pc|ch|ex|cap|ic|lh|rlh|cm|mm|q|in|cqw|cqh|cqi|cqb|cqmin|cqmax)$/i;
const GENERIC_FAMILY = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|emoji|math|fangsong)$/i;
const DTCG_WEIGHTS: Record<string, number> = { thin: 100, hairline: 100, 'extra-light': 200, 'ultra-light': 200, light: 300, normal: 400, regular: 400, book: 400, medium: 500, 'semi-bold': 600, 'demi-bold': 600, bold: 700, 'extra-bold': 800, 'ultra-bold': 800, black: 900, heavy: 900, 'extra-black': 950, 'ultra-black': 950 };
const NOT_A_COLOUR = /^(currentcolor|inherit|initial|unset|revert|revert-layer|none|auto)$/i;
const ROOT_SELECTOR = /^(:root|html|body|\.sx-root|:host|\*)$/i;
const SIZE_NAMED = /(^|-)(size|sizes|space|spacing|gap|gutter|pad|padding|margin|inset|radius|width|height|offset|indent|stack)(-|$)/;
const FACE_NAMED = /(^|-)(font|fonts|family|face|typeface|typo|type)(-|$)/;
const NOT_FACE_NAMED = /size|weight|height|leading|tracking|spacing|style|stretch|variant|feature|scale|line|width/;

/** Whether a value reads as a list of faces. */
function isFaceList(v: string, name: string): boolean {
  const parts = splitTop(v);
  if (!parts.length || !parts.every((p) => /^(["']).+\1$/.test(p) || /^[A-Za-z][\w -]*$/.test(p))) return false;
  const first = unquote(parts[0]);
  const mine = new Set(ownFamilies().map((f) => f.toLowerCase()));
  return (FACE_NAMED.test(name) && !NOT_FACE_NAMED.test(name)) || !!graphicFont(first) || mine.has(first.toLowerCase()) || parts.some((p) => GENERIC_FAMILY.test(p));
}

/** A token's type, read from its value (references followed), and from its name only where the value cannot say. */
function tokenType(name: string, v: string | null): HandoffTokenType {
  if (!v) return 'other';
  const n = name.toLowerCase().replace(/^--/, '');
  const weightNamed = /weight|wght/.test(n);
  if (NUMBER.test(v)) {
    const x = Number(v);
    if (weightNamed && Number.isInteger(x) && x >= 1 && x <= 1000) return 'fontWeight';
    if (x === 0 && SIZE_NAMED.test(n)) return 'dimension';
    return 'number';
  }
  if (LENGTH.test(v)) return 'dimension';
  if (weightNamed && DTCG_WEIGHTS[v.toLowerCase()] !== undefined) return 'fontWeight';
  if (!NOT_A_COLOUR.test(v) && parseColour(v)) return 'color';
  if (isFaceList(v, n)) return 'fontFamily';
  return 'other';
}

/**
 * The design's tokens: the custom properties tokens.css sets on its root (:root, html, body; outside any @media),
 * each with its value as written and its type as read (a reference is typed by what it leads to).
 */
export function tokensOf(tokensCss: string): HandoffToken[] {
  const values = new Map<string, string>();
  for (const r of parseCss(tokensCss || '').rules) {
    if (!r.context.every((p) => /^@layer\b/i.test(p))) continue;
    if (!r.selectors.some((s) => ROOT_SELECTOR.test(s.trim()))) continue;
    // (set twice, the later value is the one drawn; it keeps its first place)
    for (const d of r.decls) if (d.prop.startsWith('--') && d.value.trim()) values.set(d.prop, d.value.trim());
  }
  return [...values].map(([name, value]) => ({ name, value, type: tokenType(name, resolvedValue(value, values)) }));
}

type DtcgType = 'color' | 'dimension' | 'fontFamily' | 'fontWeight' | 'number' | 'duration' | 'cubicBezier' | 'shadow';
type DtcgGroup = DtcgType | 'other';
const GROUP_ORDER: DtcgGroup[] = ['color', 'dimension', 'fontFamily', 'fontWeight', 'number', 'duration', 'cubicBezier', 'shadow', 'other'];
const GROUP_NOTE: Record<DtcgGroup, string> = {
  color: 'Colours: W3C colour objects in sRGB, with their hex.',
  dimension: 'Lengths in px or rem.',
  fontFamily: 'Faces, in the order the CSS lists them (the first is the face the design is set in; the rest are fallbacks).',
  fontWeight: 'Font weights.',
  number: 'Plain numbers (line heights, ratios, opacities…), as the CSS gives them.',
  duration: 'Durations.',
  cubicBezier: 'Easing curves.',
  shadow: 'Shadows.',
  other: 'Values no W3C token type (or no unit it allows) can hold: kept as the CSS text tokens.css gives them, with no $type.',
};
const STRIP: Partial<Record<DtcgGroup, RegExp>> = { color: /^(color|colour)-/, fontFamily: /^(font-family|font|ff|face|family|typeface)-/, fontWeight: /^(font-weight|weight|fw)-/ };
const EASINGS: Record<string, [number, number, number, number]> = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1], linear: [0, 0, 1, 1] };

const dtcgDim = (v: string): { value: number; unit: 'px' | 'rem' } | null => {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|rem)$/i.exec(v.trim());
  if (m) return { value: Number(m[1]), unit: m[2].toLowerCase() as 'px' | 'rem' };
  return NUMBER.test(v.trim()) && Number(v) === 0 ? { value: 0, unit: 'px' } : null;
};

/** A CSS colour as a W3C colour object (sRGB) — an alpha written in rgb() or hsl() kept as written, not as the nearest 1/255 the colour reader holds. */
function colourObject(s: string): ReturnType<typeof dtcgColour> {
  const c = dtcgColour(s);
  if (!c) return null;
  const a = /^(?:rgba?|hsla?)\(([^)]*)\)$/i.exec(s.trim())?.[1].split(/[\s,/]+/).filter(Boolean)[3];
  const alpha = a === undefined ? NaN : a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a);
  if (Number.isFinite(alpha)) {
    const exact = Math.round(Math.min(1, Math.max(0, alpha)) * 10000) / 10000;
    if (exact < 1) c.alpha = exact;
    else delete c.alpha;
  }
  return c;
}

/** One shadow layer list as DTCG shadows, or null when any part of it is not one a W3C shadow can hold. */
function dtcgShadow(v: string): unknown {
  const layers = splitTop(v);
  if (!layers.length) return null;
  const out: Record<string, unknown>[] = [];
  for (const layer of layers) {
    let inset = false;
    let colour: unknown = null;
    const dims: unknown[] = [];
    for (const part of splitSpaces(layer)) {
      if (/^inset$/i.test(part)) inset = true;
      else if (dims.length < 4 && dtcgDim(part)) dims.push(dtcgDim(part));
      else if (!colour && !NOT_A_COLOUR.test(part) && parseColour(part)) colour = colourObject(part);
      else return null;
    }
    if (!colour || dims.length < 2) return null;
    out.push({ color: colour, offsetX: dims[0], offsetY: dims[1], blur: dims[2] ?? { value: 0, unit: 'px' }, spread: dims[3] ?? { value: 0, unit: 'px' }, ...(inset ? { inset: true } : {}) });
  }
  return out.length === 1 ? out[0] : out;
}

/** A literal CSS value as a DTCG value of its type, with what was approximated; null when no W3C type can hold it. */
function dtcgLiteral(type: HandoffTokenType, v: string, name: string): { type: DtcgType; value: unknown; note?: string } | null {
  const s = v.trim();
  const n = name.toLowerCase();
  switch (type) {
    case 'color': {
      const c = colourObject(s);
      if (!c) return null;
      const converted = /^(oklch|oklab|lab|lch|color)\(/i.test(s);
      const clipped = !!parseColour(s)?.clipped;
      return { type: 'color', value: c, ...(converted || clipped ? { note: `Written as ${s} in tokens.css; converted to sRGB here${clipped ? ', clipped to what sRGB can show' : ''}.` } : {}) };
    }
    case 'dimension': {
      const d = dtcgDim(s);
      return d ? { type: 'dimension', value: d } : null;
    }
    case 'fontFamily': {
      const names = splitTop(s).map(unquote).filter(Boolean);
      return names.length ? { type: 'fontFamily', value: names.length === 1 ? names[0] : names } : null;
    }
    case 'fontWeight':
      return NUMBER.test(s) ? { type: 'fontWeight', value: Number(s) } : DTCG_WEIGHTS[s.toLowerCase()] !== undefined ? { type: 'fontWeight', value: s.toLowerCase() } : null;
    case 'number':
      return NUMBER.test(s) ? { type: 'number', value: Number(s) } : null;
    default: {
      const dur = /^(\d*\.?\d+)(ms|s)$/i.exec(s);
      if (dur) return { type: 'duration', value: { value: Number(dur[1]), unit: dur[2].toLowerCase() } };
      const bez = /^cubic-bezier\(([^)]*)\)$/i.exec(s);
      if (bez) {
        const p = bez[1].split(',').map((x) => Number(x.trim()));
        if (p.length === 4 && p.every(Number.isFinite) && p[0] >= 0 && p[0] <= 1 && p[2] >= 0 && p[2] <= 1) return { type: 'cubicBezier', value: p };
        return null;
      }
      const kw = s.toLowerCase();
      if (EASINGS[kw] && (kw !== 'linear' || /eas|curve|timing|motion|bezier/.test(n))) return { type: 'cubicBezier', value: EASINGS[kw], note: `Written as ${kw} in tokens.css: the curve CSS defines for it.` };
      if (/shadow|elevation|glow/.test(n) || (/\d/.test(s) && splitSpaces(s).some((p) => !NOT_A_COLOUR.test(p) && parseColour(p)))) {
        const sh = dtcgShadow(s);
        if (sh) return { type: 'shadow', value: sh };
      }
      return null;
    }
  }
}

/**
 * The tokens as W3C design tokens (DTCG): grouped by type (color, dimension, fontFamily, fontWeight, number, duration,
 * cubicBezier, shadow; "other" for what no type can hold), each with $type and $value, a reference kept as a reference
 * ("{color.ink}"), and its CSS name kept in $extensions so nothing is lost on the way back to CSS.
 *
 * (Written here rather than with the design system exporters, dsi/exporters.ts: those write a system's content, and
 * CSS names make paths that are both a token and a group — --ink and --ink-soft — which they cannot hold together.)
 */
export function dtcgOf(tokens: ReturnType<typeof tokensOf>): Record<string, unknown> {
  const defs = new Map(tokens.map((t) => [t.name, t.value]));
  interface Place {
    t: HandoffToken;
    group: DtcgGroup;
    type?: DtcgType;
    value?: unknown;
    note?: string;
    alias?: string;
    key?: string;
  }
  const places = new Map<string, Place>();
  for (const t of tokens) {
    const ref = wholeVar(t.value);
    if (ref && defs.has(ref.name) && ref.name !== t.name) {
      places.set(t.name, { t, group: 'other', alias: ref.name });
      continue;
    }
    let literal = t.value;
    let note: string | undefined;
    if (ref) {
      if (ref.fallback === undefined) {
        places.set(t.name, { t, group: 'other', value: t.value, note: `Refers to ${ref.name}, which tokens.css does not set: it has no value of its own.` });
        continue;
      }
      literal = ref.fallback;
      note = `Refers to ${ref.name}, which tokens.css does not set, so its fallback (${ref.fallback}) is what draws.`;
    }
    const lit = varsIn(literal).length ? null : dtcgLiteral(tokenType(t.name, resolvedValue(literal, defs)), literal, t.name);
    if (!lit) {
      places.set(t.name, { t, group: 'other', value: t.value, note: note ?? (t.type === 'dimension' ? `A CSS length in ${/[a-z%]+$/i.exec(t.value)?.[0] ?? 'a unit'}: W3C dimensions are px or rem, so it is kept as CSS text.` : undefined) });
      continue;
    }
    places.set(t.name, { t, group: lit.type, type: lit.type, value: lit.value, note: [note, lit.note].filter(Boolean).join(' ') || undefined });
  }
  // a reference goes in the group of what it leads to (a chain followed to its end; a cycle stays as CSS text)
  for (const p of places.values()) {
    if (!p.alias) continue;
    const seen = new Set([p.t.name]);
    let cur = places.get(p.alias);
    while (cur?.alias && !seen.has(cur.t.name)) {
      seen.add(cur.t.name);
      cur = places.get(cur.alias);
    }
    if (!cur || cur.alias) {
      p.alias = undefined;
      p.value = p.t.value;
      p.note = 'Its references go round in a circle: CSS draws nothing with it.';
    } else {
      p.group = cur.group;
      p.type = cur.type;
    }
  }
  const used = new Map<DtcgGroup, Set<string>>();
  for (const p of places.values()) {
    const keys = used.get(p.group) ?? new Set<string>();
    used.set(p.group, keys);
    const full = p.t.name.replace(/^--/, '');
    const stripped = STRIP[p.group] ? full.replace(STRIP[p.group]!, '') : full;
    let key = stripped && !keys.has(stripped) ? stripped : full;
    for (let i = 2; keys.has(key); i++) key = `${full}-${i}`;
    keys.add(key);
    p.key = key;
  }
  const root: Record<string, Record<string, unknown>> = {};
  for (const g of GROUP_ORDER) {
    const members = [...places.values()].filter((p) => p.group === g);
    if (!members.length) continue;
    const group: Record<string, unknown> = { ...(g === 'other' ? {} : { $type: g }), $description: GROUP_NOTE[g] };
    for (const p of members) {
      const target = p.alias ? places.get(p.alias) : undefined;
      group[p.key!] = {
        ...(p.type ? { $type: p.type } : {}),
        $value: target ? `{${target.group}.${target.key}}` : p.value,
        ...(p.note ? { $description: p.note } : {}),
        $extensions: { 'com.socriaux': { cssVariable: p.t.name } },
      };
    }
    root[g] = group;
  }
  return root;
}

/** A name for a step of a type scale (--size-display, --size-body). */
const TYPE_ROLE = /(^|-)(display|heading|headline|title|subtitle|body|caption|lead|label|small|base|h[1-6])(-|$)/;

/** Where a token goes in a Tailwind theme, read from its type and (for sizes and numbers) its name; null: nowhere sure. */
function tailwindPlace(t: HandoffToken, literal: string | null): { scale: string; key: string } | null {
  const full = t.name.replace(/^--/, '');
  const strip = (re: RegExp) => full.replace(re, '') || full;
  const n = full.toLowerCase();
  switch (t.type) {
    case 'color':
      return { scale: 'colors', key: strip(/^(color|colour)-/) };
    case 'fontFamily':
      return { scale: 'fontFamily', key: strip(/^(font-family|font|ff|face|family|typeface)-/) };
    case 'fontWeight':
      return { scale: 'fontWeight', key: strip(/^(font-weight|weight|fw)-/) };
    case 'dimension':
      if (/(^|-)(radius|radii|rounded|round|corner)(-|$)/.test(n)) return { scale: 'borderRadius', key: strip(/^(border-radius|radius|radii|rounded|corner)-/) };
      if (/(^|-)(font-size|fs|text|type)(-|$)/.test(n) || (/(^|-)size(-|$)/.test(n) && TYPE_ROLE.test(n))) return { scale: 'fontSize', key: strip(/^(font-size|fs|text|type|size)-/) };
      if (/(^|-)(leading|line-height|lh)(-|$)/.test(n)) return { scale: 'lineHeight', key: strip(/^(leading|line-height|lh)-/) };
      if (/(^|-)(tracking|letter-spacing)(-|$)/.test(n)) return { scale: 'letterSpacing', key: strip(/^(tracking|letter-spacing)-/) };
      if (/(^|-)(breakpoint|bp|screen)s?(-|$)/.test(n)) return null;
      return { scale: 'spacing', key: strip(/^(space|spacing)-/) };
    case 'number':
      if (/(^|-)(leading|line-height|lh)(-|$)/.test(n)) return { scale: 'lineHeight', key: strip(/^(leading|line-height|lh)-/) };
      if (/(^|-)(opacity|alpha)(-|$)/.test(n)) return { scale: 'opacity', key: strip(/^(opacity|alpha)-/) };
      if (/(^|-)(z|z-index|layer)(-|$)/.test(n)) return { scale: 'zIndex', key: strip(/^(z-index|z|layer)-/) };
      return null;
    default: {
      const v = (literal ?? '').toLowerCase();
      if (/shadow|elevation/.test(n)) return { scale: 'boxShadow', key: strip(/^(box-shadow|shadow|elevation)-/) };
      if (/^\d*\.?\d+m?s$/.test(v)) return { scale: 'transitionDuration', key: strip(/^(duration|dur|motion)-/) };
      if (/^cubic-bezier\(/.test(v) || /^ease(-in|-out|-in-out)?$/.test(v)) return { scale: 'transitionTimingFunction', key: strip(/^(easing|ease|curve)-/) };
      if (/gradient\(/.test(v)) return { scale: 'backgroundImage', key: full };
      return null;
    }
  }
}

/** The tokens as a Tailwind theme extension: each value the token itself, var(--name), with its value as fallback. */
function tailwindThemeOf(tokens: readonly HandoffToken[]): { theme: Record<string, Record<string, string>>; unplaced: string[] } {
  const defs = new Map(tokens.map((t) => [t.name, t.value]));
  const theme: Record<string, Record<string, string>> = {};
  const unplaced: string[] = [];
  for (const t of tokens) {
    const literal = resolvedValue(t.value, defs);
    const at = tailwindPlace(t, literal);
    if (!at) {
      unplaced.push(t.name);
      continue;
    }
    const scale = (theme[at.scale] ??= {});
    const key = scale[at.key] === undefined ? at.key : t.name.replace(/^--/, '');
    scale[key] = literal !== null ? `var(${t.name}, ${literal})` : `var(${t.name})`;
  }
  return { theme, unplaced };
}

/** The Tailwind theme extension as a CommonJS module, with how it was made and how to use it. */
function tailwindTheme(tokens: readonly HandoffToken[], name: string): string {
  const { theme, unplaced } = tailwindThemeOf(tokens);
  return [
    `// ${jsLine(name)} — the design's tokens as a Tailwind CSS theme extension, made by SocriaUX from tokens/tokens.css.`,
    '//',
    '// Each value is the token itself, var(--name), with the value tokens.css gives it as the fallback: the classes draw',
    '// the design with tokens.css loaded or without it, and follow tokens.css when it changes. Where a size or a number',
    '// goes is read from its name (radius → borderRadius; font-size, fs-, text-, type-, or size- with a role such as',
    '// size-body → fontSize; leading → lineHeight; tracking → letterSpacing; opacity; z-index; any other size →',
    "// spacing). A key named like one of Tailwind's own steps (spacing 4, rounded-lg …) replaces that step.",
    '//',
    '// Use it in tailwind.config.js (in an ES-module project, name this file .cjs):',
    "//   const designTokens = require('./tokens/tailwind.theme.js');",
    '//   module.exports = { theme: { extend: designTokens } };',
    ...(unplaced.length ? ['//', `// Not placed (no Tailwind scale is sure to be theirs; use them as var() in CSS): ${unplaced.join(', ')}.`] : []),
    '',
    `module.exports = ${JSON.stringify(theme, null, 2)};`,
    '',
  ].join('\n');
}

// ── components: the structures the design repeats ──

const TAG_PROP: Record<string, string> = { h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading', p: 'text', a: 'link', button: 'label', span: 'label', label: 'label', li: 'item', strong: 'strong', b: 'strong', em: 'emphasis', i: 'emphasis', small: 'note', figcaption: 'caption', time: 'time', blockquote: 'quote', q: 'quote', cite: 'cite', td: 'cell', th: 'cell', dt: 'term', dd: 'detail', img: 'image', div: 'text', text: 'text', tspan: 'text' };
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package private protected public await children key ref className style props'.split(' '));
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const JSX_ATTR: Record<string, string> = { class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', minlength: 'minLength', colspan: 'colSpan', rowspan: 'rowSpan', srcset: 'srcSet', crossorigin: 'crossOrigin', autocomplete: 'autoComplete', autofocus: 'autoFocus', autoplay: 'autoPlay', contenteditable: 'contentEditable', spellcheck: 'spellCheck', accesskey: 'accessKey', enterkeyhint: 'enterKeyHint', inputmode: 'inputMode', novalidate: 'noValidate', playsinline: 'playsInline', datetime: 'dateTime', referrerpolicy: 'referrerPolicy', usemap: 'useMap', allowfullscreen: 'allowFullScreen', formnovalidate: 'formNoValidate', 'accept-charset': 'acceptCharset', 'http-equiv': 'httpEquiv', 'xlink:href': 'xlinkHref', 'xml:space': 'xmlSpace', 'xml:lang': 'xmlLang', 'xmlns:xlink': 'xmlnsXlink' };
const BOOLEAN_ATTR = new Set(['hidden', 'disabled', 'checked', 'selected', 'readonly', 'required', 'multiple', 'autofocus', 'autoplay', 'controls', 'loop', 'muted', 'playsinline', 'open', 'novalidate', 'default', 'reversed', 'async', 'defer', 'itemscope', 'allowfullscreen', 'inert']);
/** Attributes that become a prop: always (where a part points or what picture it shows), or when its uses differ. */
const ALWAYS_PROP = new Set(['src', 'href']);
const PROP_IF_DIFFERENT = new Set(['alt', 'title', 'aria-label', 'placeholder', 'value', 'srcset', 'poster', 'datetime']);
const ATTR_SUFFIX: Record<string, string> = { src: 'Src', href: 'Href', alt: 'Alt', title: 'Title', 'aria-label': 'Label', placeholder: 'Placeholder', value: 'Value', srcset: 'SrcSet', poster: 'Poster', datetime: 'DateTime' };

const jsxAttrName = (name: string) => JSX_ATTR[name] ?? (/^(data|aria)-/.test(name) ? name : /[-:]/.test(name) ? name.replace(/[-:]+([a-z])/gi, (_m, c: string) => c.toUpperCase()) : name);
const jsxString = (v: string) => (/^[^"\\{}<>&\r\n]*$/.test(v) ? `"${v}"` : `{${JSON.stringify(v)}}`);
const cssPropKey = (p: string) => (p.startsWith('--') ? JSON.stringify(p) : p.replace(/^-ms-/, 'ms-').replace(/^-/, '').replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase()).replace(/^(webkit|moz|o)(?=[A-Z])/, (w) => w[0].toUpperCase() + w.slice(1)));

interface Prop {
  name: string;
  type: 'string' | 'ReactNode';
  /** each use's value, in the order of the uses */
  values: string[];
  /** set when every use has the same value */
  dflt?: string;
  /** what it is, for its comment */
  what: string;
  /** a ReactNode prop's default, as JSX */
  dfltJsx?: string;
}

interface Build {
  props: Prop[];
  used: Set<string>;
  dropped: Set<string>;
  needsCss: boolean;
  rootClass: string;
  asset: (id: string) => string | null;
  /** written out as it is, with no props (the default of a drawing passed in whole) */
  literal?: boolean;
}

function propName(b: Build, base: string): string {
  let n = camel(base) || 'text';
  if (/^\d/.test(n)) n = `p${n}`;
  if (RESERVED.has(n)) n = `${n}Text`;
  let out = n;
  for (let i = 2; b.used.has(out); i++) out = `${n}${i}`;
  b.used.add(out);
  return out;
}

/** What an element's words are called, read from its class (less the component's own) or its tag. */
function baseName(el: Element, b: Build, isRoot: boolean): string {
  const tag = el.localName.toLowerCase();
  if (isRoot) return tag === 'a' || tag === 'button' ? 'label' : 'text';
  const own = classesOf(el)[0];
  if (own) {
    const rc = b.rootClass;
    const short = rc && own !== rc && own.startsWith(rc) && /^[-_]/.test(own.slice(rc.length)) ? own.slice(rc.length).replace(/^[-_]+/, '') : own;
    if (camel(short)) return short;
  }
  return TAG_PROP[tag] ?? (camel(tag) || 'text');
}

/** The runs of text between an element's children (one more than its children), as each use has them. */
function segmentsOf(el: Element): string[] {
  const kids = new Set(kidsOf(el));
  const segs: string[] = [''];
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 3) segs[segs.length - 1] += node.textContent ?? '';
    else if (node.nodeType === 1 && kids.has(node as Element)) segs.push('');
  }
  return segs.map((s, i) => {
    let t = collapse(s);
    if (i === 0) t = t.trimStart();
    if (i === segs.length - 1) t = t.trimEnd();
    return t;
  });
}

const markupOf = (el: Element) => {
  const c = el.cloneNode(true) as Element;
  for (const x of [c, ...Array.from(c.querySelectorAll('[data-sx]'))]) x.removeAttribute('data-sx');
  return c.outerHTML;
};

/** The JSX of one position of the structure, read from every use at once (they share their shape). */
function jsxOf(els: Element[], b: Build, indent: string, isRoot: boolean, out: string[]): void {
  const el = els[0];
  const tag = el.localName;
  // a drawing that differs between uses (an icon per card) is passed in whole
  if (tag.toLowerCase() === 'svg' && !isRoot && !b.literal && new Set(els.map(markupOf)).size > 1) {
    const sub: string[] = [];
    const inner: Build = { ...b, props: [], used: new Set(), dropped: new Set(), literal: true };
    jsxOf([el], inner, '', false, sub);
    if (inner.needsCss) b.needsCss = true;
    const name = propName(b, classesOf(el)[0] ? baseName(el, b, false) : 'icon');
    b.props.push({ name, type: 'ReactNode', values: els.map(() => ''), what: 'the drawing (an <svg>) this use shows: each use draws its own', dfltJsx: sub.map((l) => l.trim()).join('') });
    out.push(`${indent}{${name}}`);
    return;
  }
  const attrs: string[] = [];
  const cls = el.getAttribute('class');
  if (cls !== null) attrs.push(`className=${jsxString(cls)}`);
  const names: string[] = [];
  for (const e of els) for (const a of Array.from(e.attributes)) if (!names.includes(a.name)) names.push(a.name);
  const base = baseName(el, b, isRoot);
  for (const name of names) {
    if (name === 'class' || name === 'data-sx' || /^on/i.test(name)) continue;
    const vals = els.map((e) => e.getAttribute(name));
    const v0 = vals[0];
    const same = vals.every((v) => v === v0);
    const lname = name.toLowerCase();
    const resolve = (v: string) => withAssetPaths(v, b.asset);
    if (!b.literal && (ALWAYS_PROP.has(lname) || (PROP_IF_DIFFERENT.has(lname) && !same))) {
      const p = propName(b, isRoot ? lname.replace('aria-label', 'label') : `${base}${ATTR_SUFFIX[lname] ?? pascal(lname)}`);
      b.props.push({ name: p, type: 'string', values: vals.map((v) => resolve(v ?? '')), ...(same && v0 !== null ? { dflt: resolve(v0) } : {}), what: `the ${name} of the ${tag}${classesOf(el)[0] ? `.${classesOf(el)[0]}` : ''}` });
      attrs.push(`${jsxAttrName(name)}={${p}}`);
      continue;
    }
    if (!same || v0 === null) {
      b.dropped.add(name === 'style' ? 'inline styles (positions set on the canvas)' : `${name} attributes`);
      continue;
    }
    const v = resolve(v0);
    if (lname === 'style') {
      const decls = splitDecls(v, 1);
      if (!decls.length) continue;
      if (decls.some((d) => d.important)) b.dropped.add('!important in inline styles (a React style object cannot set it)');
      if (decls.some((d) => d.prop.startsWith('--'))) b.needsCss = true;
      const obj = `{ ${decls.map((d) => `${cssPropKey(d.prop)}: ${JSON.stringify(d.value)}`).join(', ')} }`;
      attrs.push(`style={${decls.some((d) => d.prop.startsWith('--')) ? `${obj} as CSSProperties` : obj}}`);
    } else if (BOOLEAN_ATTR.has(lname) && v === '') attrs.push(jsxAttrName(name));
    else attrs.push(`${jsxAttrName(name)}=${jsxString(v)}`);
  }
  const kids = els.map(kidsOf);
  const segs = els.map(segmentsOf);
  const slots: { kind: 'none' | 'space' | 'prop'; prop?: string }[] = [];
  const own = kids[0].length === 0;
  for (let i = 0; i <= kids[0].length; i++) {
    const vals = segs.map((s) => s[i] ?? '');
    if (vals.every((v) => v === '')) slots.push({ kind: 'none' });
    else if (vals.every((v) => v === ' ')) slots.push({ kind: 'space' });
    else if (b.literal) slots.push({ kind: 'prop', prop: JSON.stringify(vals[0]) });
    else {
      const what = `${own && i === 0 ? 'the words' : 'words'} of the ${tag}${classesOf(el)[0] ? `.${classesOf(el)[0]}` : ''}`;
      const p = propName(b, base);
      b.props.push({ name: p, type: 'string', values: vals, ...(vals.every((v) => v === vals[0]) ? { dflt: vals[0] } : {}), what });
      slots.push({ kind: 'prop', prop: p });
    }
  }
  const open = `<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}`;
  if (own && slots[0].kind === 'none') {
    out.push(`${indent}${open} />`);
    return;
  }
  if (VOID.has(tag.toLowerCase())) {
    out.push(`${indent}${open} />`);
    return;
  }
  if (own) {
    out.push(`${indent}${open}>${slots[0].kind === 'prop' ? `{${slots[0].prop}}` : "{' '}"}</${tag}>`);
    return;
  }
  out.push(`${indent}${open}>`);
  for (let i = 0; i <= kids[0].length; i++) {
    const s = slots[i];
    if (s.kind === 'prop') out.push(`${indent}  {${s.prop}}`);
    else if (s.kind === 'space') out.push(`${indent}  {' '}`);
    if (i < kids[0].length) jsxOf(kids.map((k) => k[i]), b, `${indent}  `, false, out);
  }
  out.push(`${indent}</${tag}>`);
}

interface Occurrence {
  a: DesignArtboard;
  el: Element;
  order: number;
}

/** A stylesheet read once: its rules and its @keyframes. */
interface Sheet {
  rules: CssRule[];
  frames: Map<string, string>;
}
const sheetOf = (css: string): Sheet => ({ rules: parseCss(css).rules, frames: keyframesOf(css) });

/** The CSS of a component: the rules of a stylesheet that name its classes, as written, and the keyframes they play. */
function componentCss(classes: readonly string[], sheet: Sheet): { rules: string[]; frames: string[] } {
  if (!classes.length) return { rules: [], frames: [] };
  const re = new RegExp(`\\.(?:${classes.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w-])`);
  const rules: string[] = [];
  const names = new Set<string>();
  for (const r of sheet.rules) {
    const sels = r.selectors.filter((s) => re.test(s));
    if (!sels.length) continue;
    rules.push(ruleText(sels, r.decls, r.context));
    for (const d of r.decls) if (/^(-webkit-)?animation(-name)?$/.test(d.prop)) for (const w of d.value.split(/[\s,]+/)) names.add(w);
  }
  const frames = [...sheet.frames].filter(([n]) => names.has(n)).map(([, text]) => text);
  return { rules, frames };
}

/**
 * The parts the design repeats: elements whose tag, classes and children's tags and classes (all the way down) recur
 * two or more times, on one artboard or across artboards. A part found once inside each use of a bigger repeated part
 * is part of it, not a component of its own; a part found twice or more inside one is a component too. Each comes as
 * the markup of its first use, the CSS that names its classes (from the shared styles and that artboard), and a React
 * component whose texts — and the pictures and links it shows — are props. Pictures stay asset:<id> unless `asset`
 * says where their files are.
 */
export function componentsOf(doc: DesignDoc, parse: Parse, opts: { asset?: (id: string) => string | null } = {}): HandoffComponent[] {
  const groups = new Map<string, Occurrence[]>();
  const size = new Map<string, number>();
  const sheets = new Map<string, Sheet>();
  let order = 0;
  for (const a of doc.artboards) {
    // (read from the fragment as the pages are made from it: cleaned, elements.ts)
    const { root } = rootOf(parse, prepareFragment(a.html, parse));
    sheets.set(a.id, sheetOf(Array.from(root.querySelectorAll('style')).map((s) => s.textContent ?? '').join('\n')));
    const memo = new Map<Element, { sig: string; n: number }>();
    const sig = (el: Element): { sig: string; n: number } => {
      const had = memo.get(el);
      if (had) return had;
      const kids = kidsOf(el).map(sig);
      const own = { sig: `${el.localName}${classesOf(el).sort().map((c) => `.${c}`).join('')}${kids.length ? `(${kids.map((k) => k.sig).join(',')})` : ''}`, n: 1 + kids.reduce((s, k) => s + k.n, 0) };
      memo.set(el, own);
      return own;
    };
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const tag = el.localName.toLowerCase();
      if (NOT_CONTENT.has(tag) || inSvg(el) || el.closest('template')) continue;
      order++;
      if (!classesOf(el).length) continue;
      const s = sig(el);
      // (a bare leaf with no words — a dot, a rule — is decoration, not a part)
      if (s.n === 1 && !(el.textContent ?? '').trim()) continue;
      const list = groups.get(s.sig) ?? [];
      list.push({ a, el, order });
      groups.set(s.sig, list);
      size.set(s.sig, s.n);
    }
  }
  const candidates = [...groups].filter(([, occ]) => occ.length >= 2).sort((x, y) => size.get(y[0])! - size.get(x[0])! || y[1].length - x[1].length || x[1][0].order - y[1][0].order);
  const accepted = new Set<Element>();
  const found: Occurrence[][] = [];
  for (const [, occ] of candidates) {
    const per = new Map<Element | null, number>();
    for (const o of occ) {
      let holder: Element | null = null;
      for (let p = o.el.parentElement; p && !holder; p = p.parentElement) if (accepted.has(p)) holder = p;
      per.set(holder, (per.get(holder) ?? 0) + 1);
    }
    if (!per.has(null) && Math.max(...per.values()) <= 1) continue;
    found.push(occ);
    for (const o of occ) accepted.add(o.el);
    if (found.length >= 40) break;
  }
  found.sort((x, y) => x[0].order - y[0].order);
  const names = new Set<string>();
  const asset = opts.asset ?? (() => null);
  const tokenSheet = sheetOf(doc.tokens);
  return found.map((occ) => {
    const first = occ[0].el;
    const rootClass = classesOf(first)[0] ?? '';
    let name = pascal(rootClass) || pascal(first.localName) || 'Part';
    if (/^\d/.test(name)) name = `Part${name}`;
    if (names.has(name)) name = pascal(classesOf(first).join(' ')) || name;
    const stem = name;
    for (let i = 2; names.has(name) || WINDOWS_RESERVED.test(name); i++) name = `${stem}${i}`;
    names.add(name);
    const boards = [...new Set(occ.map((o) => o.a.id))];
    const where = boards.map((id) => {
      const a = doc.artboards.find((x) => x.id === id)!;
      return `${quoted(a.name)} ×${occ.filter((o) => o.a.id === id).length}`;
    });
    // the markup of its first use
    const clone = first.cloneNode(true) as Element;
    for (const x of [clone, ...Array.from(clone.querySelectorAll('[data-sx]'))]) x.removeAttribute('data-sx');
    for (const x of Array.from(clone.querySelectorAll('script, style'))) x.remove();
    assetAttrs(clone, asset);
    const shape = `${first.localName}${rootClass ? `.${rootClass}` : ''}`;
    const html = [`<!-- ${htmlComment(`${name}: a part the design repeats — ${plural(occ.length, 'use')} (${where.join(', ')}). The markup of its first use, as the design writes it. Its styles are in ${name}.css; ${name}.tsx is the same part as a React component, its words as props.`)} -->`, clone.outerHTML, ''].join('\n');
    // the CSS that names its classes
    const classes = [...new Set([first, ...Array.from(first.querySelectorAll('*'))].flatMap(classesOf))];
    const shared = componentCss(classes, tokenSheet);
    const own = componentCss(classes, sheets.get(occ[0].a.id)!);
    const differs = boards
      .filter((id) => id !== occ[0].a.id)
      .map((id) => doc.artboards.find((x) => x.id === id)!)
      .filter((a) => componentCss(classes, sheets.get(a.id)!).rules.join('\n') !== own.rules.join('\n'))
      .map((a) => quoted(a.name));
    const css = [
      `/* ${cssComment(`${name} — the styles that name its classes (${classes.map((c) => `.${c}`).join(', ')}), as the design writes them on ${quoted(occ[0].a.name)}. Values written var(--…) are tokens: link ../tokens/tokens.css before this file.`)} */`,
      ...(differs.length ? [`/* ${cssComment(`On ${differs.join(', ')} the same classes are styled differently: see that artboard's styles.css.`)} */`] : []),
      ...(shared.rules.length ? ['', '/* from tokens/tokens.css (the shared styles) */', ...shared.rules] : []),
      ...(own.rules.length ? ['', `/* ${cssComment(`from ${quoted(occ[0].a.name)}`)} */`, ...own.rules] : []),
      ...(!shared.rules.length && !own.rules.length ? ['', '/* No rule in the design names these classes: the part is styled by its inline styles and what it inherits. */'] : []),
      ...[...new Set([...shared.frames, ...own.frames])].flatMap((f) => ['', withAssetPaths(f, asset)]),
      '',
    ]
      .map((l) => withAssetPaths(l, asset))
      .join('\n');
    // the React component
    const b: Build = { props: [], used: new Set(), dropped: new Set(), needsCss: false, rootClass, asset };
    const body: string[] = [];
    jsxOf(occ.map((o) => o.el), b, '    ', true, body);
    const types = [...(b.needsCss ? ['CSSProperties'] : []), ...(b.props.some((p) => p.type === 'ReactNode') ? ['ReactNode'] : [])];
    const params = b.props.map((p) => (p.dflt !== undefined ? `${p.name} = ${JSON.stringify(p.dflt)}` : p.dfltJsx ? `${p.name} = ${p.dfltJsx}` : p.name));
    const iface = b.props.map((p) => `  /** ${p.what.replace(/\*\//g, '*\\/')}${p.dflt !== undefined ? ` — the same on every use: ${quoted(p.dflt, 60).replace(/\*\//g, '*\\/')}` : ''} */\n  ${p.name}${p.dflt !== undefined || p.dfltJsx ? '?' : ''}: ${p.type};`);
    const uses = occ.slice(0, 6).map((o, i) => {
      const set = b.props.filter((p) => p.type === 'string' && p.dflt === undefined).map((p) => `${p.name}=${jsxString(p.values[i])}`);
      return `//   <${name}${set.length ? ` ${set.join(' ')}` : ''} />  (${jsLine(o.a.name)})`;
    });
    const kinds = [
      b.props.some((p) => /^(the )?words |^the (alt|title|aria-label|placeholder|value|datetime) /.test(p.what)) ? 'its words' : '',
      b.props.some((p) => /^the (src|srcset|poster) /.test(p.what)) ? 'the pictures it shows' : '',
      b.props.some((p) => /^the href /.test(p.what)) ? 'where its links lead' : '',
      b.props.some((p) => p.type === 'ReactNode') ? 'its drawings' : '',
    ].filter(Boolean);
    const said = kinds.length ? `${kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} and ${kinds[kinds.length - 1]}` : kinds[0]} are props` : 'it has no props: every use is the same';
    const tsx = [
      `// ${name} — a part the design repeats: ${plural(occ.length, 'use')} (${where.join(', ')}), found by SocriaUX in the`,
      `// design's own markup (each use is ${shape} with the same elements inside). Its markup is the design's; ${said}.`,
      `// Its styles are in ${name}.css, which uses the tokens in ../tokens/tokens.css.`,
      ...(b.dropped.size ? [`// What differs between its uses and is not a prop stays with the artboards: ${[...b.dropped].join('; ')}.`] : []),
      ...(b.props.some((p) => p.dflt?.includes('../assets/')) ? ['// Picture paths are where the files sit in this package: import or serve them as your build does.'] : []),
      ...(types.length ? [`import type { ${types.join(', ')} } from 'react';`] : []),
      `import './${name}.css';`,
      '',
      ...(b.props.length ? [`export interface ${name}Props {`, ...iface, '}', ''] : []),
      `export function ${name}(${b.props.length ? `{ ${params.join(', ')} }: ${name}Props` : ''}) {`,
      '  return (',
      ...body,
      '  );',
      '}',
      '',
      `export default ${name};`,
      '',
      '// As the design uses it:',
      ...uses,
      ...(occ.length > uses.length ? [`//   … and ${plural(occ.length - uses.length, 'more use')}.`] : []),
      '',
    ].join('\n');
    return { name, count: occ.length, artboards: boards, html, css, tsx };
  });
}

// ── specs: every element, as written or as measured ──

const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'del', 'ins']);
const INHERITED = /^(color|font(-.+)?|line-height|letter-spacing|word-spacing|text-(align|transform|indent|shadow|rendering|wrap)|white-space|direction|visibility|cursor|list-style(-.+)?|hyphens|quotes|tab-size|-webkit-text-(fill-color|stroke(-.+)?)|text-decoration-skip-ink|font-feature-settings|font-variation-settings)$/;
const TEXT_PROPS = /^(color|font(-.+)?|line-height|letter-spacing|word-spacing|text-(align|transform|indent|shadow|decoration.*)|white-space)$/;
const SPEC_ATTRS = ['src', 'alt', 'href', 'title', 'aria-label', 'role', 'data-go'];
/** Computed values that are a property's starting value: what the element does not set, left out of a computed spec. */
const INITIAL: Record<string, string[]> = {
  'font-style': ['normal'],
  'line-height': ['normal'],
  'letter-spacing': ['normal'],
  'word-spacing': ['0px'],
  'text-align': ['start'],
  'text-transform': ['none'],
  'background-color': ['rgba(0, 0, 0, 0)', 'transparent'],
  'background-image': ['none'],
  opacity: ['1'],
  padding: ['0px'],
  margin: ['0px'],
  'border-radius': ['0px'],
  'border-width': ['0px'],
  position: ['static'],
  left: ['auto'],
  top: ['auto'],
  right: ['auto'],
  bottom: ['auto'],
  translate: ['none'],
  rotate: ['none'],
  scale: ['none'],
  transform: ['none'],
  filter: ['none'],
  'box-shadow': ['none'],
  'text-shadow': ['none'],
  'mix-blend-mode': ['normal'],
  gap: ['normal', 'normal normal'],
  'row-gap': ['normal'],
  'column-gap': ['normal'],
  'justify-content': ['normal'],
  'align-items': ['normal'],
  stroke: ['none'],
  'z-index': ['auto'],
  display: ['block', 'inline'],
};

/** An element's words: an element of running text says all of them, any other its own loose text; <br> is a line break. */
function textOf(el: Element): string {
  const running = Array.from(el.querySelectorAll('*')).every((k) => INLINE.has(k.localName.toLowerCase()));
  let out = '';
  const walk = (n: Node, deep: boolean) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) out += c.textContent ?? '';
      else if (c.nodeType === 1) {
        const tag = (c as Element).localName.toLowerCase();
        if (tag === 'br') out += '\n';
        else if (deep && !NOT_CONTENT.has(tag)) walk(c, true);
      }
    }
  };
  walk(el, running);
  return out
    .split('\n')
    .map((l) => collapse(l).trim())
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

interface TokenIndexEntry {
  name: string;
  type: HandoffTokenType;
  literal: string | null;
  colour?: string;
  face?: string;
  px?: number;
  weight?: number;
  num?: number;
}

function indexTokens(tokens: readonly HandoffToken[]): TokenIndexEntry[] {
  const defs = new Map(tokens.map((t) => [t.name, t.value]));
  return tokens.map((t) => {
    const literal = resolvedValue(t.value, defs);
    const e: TokenIndexEntry = { name: t.name, type: t.type, literal };
    if (literal === null) return e;
    if (t.type === 'color') e.colour = hexA(literal) ?? undefined;
    if (t.type === 'fontFamily') e.face = unquote(splitTop(literal)[0] ?? '').toLowerCase();
    if (t.type === 'dimension') e.px = px16(literal) ?? undefined;
    if (t.type === 'fontWeight') e.weight = NUMBER.test(literal) ? Number(literal) : DTCG_WEIGHTS[literal.toLowerCase()];
    if (t.type === 'number') e.num = Number(literal);
    return e;
  });
}

const COLOUR_PROP = /^(color|background-color|border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-color|outline-color|fill|stroke|text-decoration-color|caret-color|column-rule-color|accent-color|stop-color|flood-color|lighting-color|-webkit-text-(fill|stroke)-color)$/;
const COLOUR_IN = /^(background|border(-(top|right|bottom|left))?|outline|text-decoration|column-rule|-webkit-text-stroke)$/;

/** The token a literal value equals, for the property it is set on (exact equality only; a token the element uses is preferred). */
function matchToken(prop: string, value: string, index: readonly TokenIndexEntry[], prefer: ReadonlySet<string>): string | null {
  const v = value.trim();
  const pick = (ok: (e: TokenIndexEntry) => boolean) => {
    const all = index.filter(ok);
    return (all.find((e) => prefer.has(e.name)) ?? all[0])?.name ?? null;
  };
  const named = (e: TokenIndexEntry, re: RegExp) => re.test(e.name.toLowerCase());
  if (COLOUR_PROP.test(prop) || COLOUR_IN.test(prop)) {
    const part = COLOUR_PROP.test(prop) ? v : splitSpaces(v).find((p) => !NOT_A_COLOUR.test(p) && parseColour(p)) ?? '';
    const hex = part && !NOT_A_COLOUR.test(part) ? hexA(part) : null;
    return hex ? pick((e) => e.colour === hex) : null;
  }
  if (prop === 'font-family') {
    const face = unquote(splitTop(v)[0] ?? '').toLowerCase();
    return face ? pick((e) => e.face === face) : null;
  }
  if (prop === 'font-weight') {
    const w = NUMBER.test(v) ? Number(v) : DTCG_WEIGHTS[v.toLowerCase()];
    return w ? pick((e) => e.weight === w) : null;
  }
  if (/^(box-shadow|text-shadow|background-image|transition|animation-timing-function|transition-timing-function)$/.test(prop)) {
    const want = collapse(v).toLowerCase();
    return pick((e) => e.type === 'other' && e.literal !== null && collapse(e.literal).toLowerCase() === want);
  }
  if (prop === 'opacity' || prop === 'z-index' || (prop === 'line-height' && NUMBER.test(v))) {
    const x = Number(v);
    const re = prop === 'opacity' ? /opacity|alpha/ : prop === 'z-index' ? /(^|-)(z|layer)/ : /leading|line/;
    return NUMBER.test(v) ? pick((e) => e.num === x && named(e, re)) : null;
  }
  const p = px16(v);
  if (p === null) return null;
  const SIZE = /(size|fs|text|type|display|heading|title|body|caption|lead|h[1-6])/;
  const kinds: Record<string, RegExp> = { 'font-size': SIZE, 'border-radius': /radius|round|corner/, 'letter-spacing': /tracking|letter/, 'line-height': /leading|line/ };
  const space = /space|spacing|gap|gutter|pad|margin|inset|stack/;
  const hinted = (e: TokenIndexEntry, re: RegExp) => named(e, re);
  const unhinted = (e: TokenIndexEntry) => ![SIZE, kinds['border-radius'], kinds['letter-spacing'], kinds['line-height'], space].some((re) => named(e, re));
  if (kinds[prop]) return pick((e) => e.px === p && (hinted(e, kinds[prop]) || (prop === 'font-size' && unhinted(e))));
  if (/^(padding|margin|gap|row-gap|column-gap|inset|top|right|bottom|left)(-|$)/.test(prop)) return pick((e) => e.px === p && (hinted(e, space) || unhinted(e)));
  if (/^(min-|max-)?(width|height)$|^flex-basis$/.test(prop)) return pick((e) => e.px === p && (unhinted(e) || hinted(e, space)));
  return null;
}

interface SpecNotes {
  /** rules under a condition that could not be judged at the artboard's size */
  unjudged: number;
  /** selectors this parser could not match */
  unmatched: number;
  measured: boolean;
  computed: boolean;
}
const SPEC_NOTES = new WeakMap<ElementSpec[], SpecNotes>();

/**
 * Every element of an artboard (an inline drawing as one), with its words, its box when the browser measured it, its
 * styles — as the design writes them, cascaded the way the browser cascades them (with the colour and type an element
 * of text inherits), or as the browser computed them when it did — and the tokens each style uses or equals.
 */
export function specOf(a: DesignArtboard, tokensCss: string, parse: Parse, measured?: Record<string, { x: number; y: number; w: number; h: number }>, computed?: Record<string, Record<string, string>>): ElementSpec[] {
  const { doc, root } = rootOf(parse, a.html);
  const tokens = tokensOf(tokensCss);
  const index = indexTokens(tokens);
  const known = new Set(tokens.map((t) => t.name));
  // the shared styles first, then the artboard's own, as the frame orders them; all read against the root
  const rules: { selectors: string[]; decls: CssDecl[]; context: string[]; order: number }[] = [];
  let order = 0;
  for (const r of parseCss(scopeCss(tokensCss || '')).rules) rules.push({ ...r, order: order++ });
  for (const s of Array.from(root.querySelectorAll('style'))) {
    const media = s.getAttribute('media');
    for (const r of parseCss(scopeCss(s.textContent ?? '')).rules) rules.push({ ...r, context: media ? [`@media ${media}`, ...r.context] : r.context, order: order++ });
  }
  const cands = new Map<Element, Cand[]>();
  let unjudged = 0;
  let unmatched = 0;
  for (const r of rules) {
    const holds = contextHolds(r.context, a.width, a.height);
    if (holds === false) continue;
    if (holds === null) {
      unjudged++;
      continue;
    }
    for (const sel of r.selectors) {
      const split = splitPseudo(sel);
      if (!split) continue;
      let els: Element[];
      try {
        els = Array.from(doc.querySelectorAll(split.base));
      } catch {
        unmatched++;
        continue;
      }
      const spec = specificity(sel);
      for (const el of els) {
        const list = cands.get(el) ?? [];
        for (const d of r.decls) list.push({ prop: d.prop, value: d.value, important: d.important, inline: false, spec, order: r.order, pseudo: split.pseudo });
        cands.set(el, list);
      }
    }
  }
  const resolvedOf = new Map<Element, Cand[]>();
  const own = (el: Element): Cand[] => {
    const had = resolvedOf.get(el);
    if (had) return had;
    const list = [...(cands.get(el) ?? []), ...splitDecls(el.getAttribute('style') ?? '', 1).map((d) => ({ prop: d.prop, value: d.value, important: d.important, inline: true, spec: [0, 0, 0] as Spec3, order: Number.MAX_SAFE_INTEGER, pseudo: '' }))];
    const w = winners(list);
    resolvedOf.set(el, w);
    return w;
  };
  const out: ElementSpec[] = [];
  for (const el of Array.from(root.querySelectorAll('[data-sx]'))) {
    const tag = el.localName;
    // (a line break is part of the words around it, shown in their text)
    if (NOT_CONTENT.has(tag.toLowerCase()) || /^(br|wbr)$/i.test(tag) || inSvg(el)) continue;
    const id = el.getAttribute('data-sx') ?? '';
    // (an inline drawing is one entry: the words drawn in it are its text)
    const text = tag.toLowerCase() === 'svg' ? collapse(Array.from(el.querySelectorAll('text')).filter((t) => !t.closest('defs')).map((t) => t.textContent ?? '').join(' ')).trim() : textOf(el);
    const hasText = text.length > 0;
    const mine = own(el);
    const written: Record<string, string> = {};
    for (const c of mine) written[c.pseudo ? `${c.pseudo} ${c.prop}` : c.prop] = `${c.value}${c.important ? ' !important' : ''}`;
    const inherited: string[] = [];
    if (hasText) {
      // the colour and type it draws its words in, from the nearest element around it that sets them
      for (let p = el.parentElement; p && p !== doc.body; p = p.parentElement) {
        for (const c of own(p)) {
          if (c.pseudo || !INHERITED.test(c.prop) || written[c.prop] !== undefined || mine.some((m) => !m.pseudo && covers(m.prop, c.prop))) continue;
          written[c.prop] = c.value;
          inherited.push(c.prop);
        }
      }
    }
    const usedHere = new Set(Object.values(written).flatMap((v) => varsIn(v)).filter((n) => known.has(n)));
    const box = measured?.[id];
    const comp = computed?.[id];
    let css: Record<string, string> = written;
    if (comp) {
      css = {};
      for (const [k, v] of Object.entries(comp)) {
        const val = String(v).trim();
        if (!val || INITIAL[k]?.includes(val)) continue;
        if (!hasText && TEXT_PROPS.test(k)) continue;
        if (box && (k === 'width' || k === 'height')) continue;
        if ((k === 'fill' || k === 'stroke') && tag.toLowerCase() !== 'svg') continue;
        css[k] = val;
      }
    }
    const tokenMap: Record<string, string> = {};
    const sameValue: string[] = [];
    for (const [k, v] of Object.entries(css)) {
      const w = written[k];
      const refs = [...new Set(varsIn(comp ? w ?? '' : v))].filter((n) => known.has(n));
      if (refs.length) {
        tokenMap[k] = refs.map((n) => `var(${n})`).join(' ');
        continue;
      }
      if (/^::/.test(k)) continue;
      const m = matchToken(k, v, index, usedHere);
      if (!m) continue;
      tokenMap[k] = `var(${m})`;
      // (a computed longhand whose token the design named in a shorthand — font: 600 18px var(--font-body) — uses it)
      const viaShorthand = comp && Object.entries(written).some(([wk, wv]) => covers(wk, k) && varsIn(wv).includes(m));
      if (!viaShorthand) sameValue.push(k);
    }
    const attrs: Record<string, string> = {};
    for (const n of SPEC_ATTRS) {
      const v = el.getAttribute(n);
      if (v !== null) attrs[n] = v;
    }
    out.push({
      id,
      tag,
      text,
      ...(box ? { box: { x: box.x, y: box.y, w: box.w, h: box.h } } : {}),
      css,
      tokens: tokenMap,
      ...(sameValue.length ? { sameValue } : {}),
      ...(el.getAttribute('class') ? { classes: el.getAttribute('class')! } : {}),
      from: comp ? 'computed' : 'written',
      ...(inherited.length && !comp ? { inherited } : {}),
      ...(Object.keys(attrs).length ? { attrs } : {}),
    });
  }
  SPEC_NOTES.set(out, { unjudged, unmatched, measured: !!measured && Object.keys(measured).length > 0, computed: !!computed && Object.keys(computed).length > 0 });
  return out;
}

const r1 = (n: number) => String(Math.round(n * 10) / 10);

/** The spec of an artboard as Markdown: how to read it, the tokens it uses, values that are no token, then every element. */
export function specMarkdown(a: DesignArtboard, specs: ElementSpec[]): string {
  const notes = SPEC_NOTES.get(specs);
  const measured = specs.some((s) => s.box);
  const computed = specs.some((s) => s.from === 'computed');
  const f = formatOf(a.format);
  const L: string[] = [`# ${mdText(a.name)} — implementation spec`, ''];
  L.push(`${f ? `${mdText(f.label)} · ` : ''}${a.width} × ${a.height} px${a.medium === 'print' ? ` (${sizeLabel(a)} at 96 px to the inch)` : ''} · ${MEDIUM[a.medium]}${a.seconds ? ` · it moves: its CSS animations play over ${a.seconds} s` : ''} · ${plural(specs.length, 'element')}`, '');
  L.push('## How to read it', '');
  L.push(measured ? '- **Boxes** were measured in the browser: x and y from the artboard’s top-left corner, then width × height, in CSS pixels.' : '- **Boxes were not measured**: no browser measured this artboard for the package, so no positions are given here. Where things sit is decided by the CSS below; open the artboard’s page to see it drawn.');
  L.push(computed ? '- **Styles** are as the browser computed them (values resolved: colours as rgb(), sizes in px); a property left at its starting value is left out.' : '- **Styles** are the CSS as the design writes it, cascaded the way the browser cascades it (a stronger or later rule wins). Properties marked *inherited* reach an element of text from an element around it.');
  L.push('- **Tokens**: *uses* — the CSS names the token with var(); *same value* — a value written out that equals the token’s value exactly.');
  if (notes?.unjudged) L.push(`- ${plural(notes.unjudged, 'rule')} ${notes.unjudged === 1 ? 'sits' : 'sit'} under a condition that cannot be judged at the artboard’s size (a container query, a preference such as dark mode): ${notes.unjudged === 1 ? 'it is' : 'they are'} left out of the styles below; see styles.css.`);
  if (notes?.unmatched) L.push(`- ${plural(notes.unmatched, 'selector')} could not be read by the parser and ${notes.unmatched === 1 ? 'is' : 'are'} left out of the styles below; see styles.css.`);
  L.push('');
  // tokens used here
  const uses = new Map<string, { props: Set<string>; how: Set<string> }>();
  const loose = new Map<string, Set<string>>();
  for (const s of specs) {
    for (const [k, t] of Object.entries(s.tokens)) {
      for (const m of t.matchAll(/var\((--[\w-]+)\)/g)) {
        const u = uses.get(m[1]) ?? { props: new Set(), how: new Set() };
        u.props.add(k.replace(/^::\S+ /, ''));
        u.how.add(s.sameValue?.includes(k) ? 'same value' : 'uses');
        uses.set(m[1], u);
      }
    }
    for (const [k, v] of Object.entries(s.css)) {
      if (s.tokens[k] || /var\(/.test(v)) continue;
      const colour = (COLOUR_PROP.test(k) || COLOUR_IN.test(k)) && (COLOUR_PROP.test(k) ? v : splitSpaces(v).find((p) => !NOT_A_COLOUR.test(p) && parseColour(p)));
      const value = colour && !NOT_A_COLOUR.test(colour) && parseColour(colour) ? colour : k === 'font-family' ? v : null;
      if (!value || (k === 'background-color' && /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(value))) continue;
      const key = `${k === 'font-family' ? 'face' : 'colour'}\u0000${value.trim()}`;
      loose.set(key, (loose.get(key) ?? new Set()).add(s.id));
    }
  }
  if (uses.size) {
    L.push('## Tokens on this artboard', '', '| Token | Set on | How |', '| --- | --- | --- |');
    for (const [n, u] of uses) L.push(`| ${mdCode(n)} | ${[...u.props].join(', ')} | ${[...u.how].join(', ')} |`);
    L.push('');
  }
  if (loose.size) {
    L.push('## Values written out that are no token', '', 'Colours and faces set directly rather than through a token (and equal to none):', '');
    for (const [k, ids] of loose) {
      const [kind, value] = k.split('\u0000');
      L.push(`- ${kind === 'face' ? 'face' : 'colour'} ${mdCode(value)} — on ${[...ids].slice(0, 12).map((i) => mdCode(i)).join(', ')}${ids.size > 12 ? ` and ${ids.size - 12} more` : ''}`);
    }
    L.push('');
  }
  L.push('## Elements', '');
  for (const s of specs) {
    const what = `${s.tag}${s.classes ? s.classes.trim().split(/\s+/).map((c) => `.${c}`).join('') : ''}`;
    const head = s.text ? ` — ${mdText(quoted(s.text.replace(/\n/g, ' '), 60))}` : '';
    L.push(`### ${mdText(what)}${head}`, '');
    const facts = [mdCode(s.id), s.box ? `x ${r1(s.box.x)} · y ${r1(s.box.y)} · ${r1(s.box.w)} × ${r1(s.box.h)} px` : 'not measured'];
    L.push(facts.join(' · '), '');
    if (s.text && (s.text.length > 60 || s.text.includes('\n'))) L.push(`Text: “${mdText(s.text)}”`, '');
    if (s.attrs) {
      const at = Object.entries(s.attrs).map(([k, v]) => `${k} ${mdCode(v.length > 120 ? `${v.slice(0, 117)}…` : v)}`);
      L.push(`Attributes: ${at.join(' · ')}`, '');
    }
    const rows = Object.entries(s.css);
    if (!rows.length) {
      L.push('No styles of its own.', '');
      continue;
    }
    L.push('| Property | Value | Token |', '| --- | --- | --- |');
    for (const [k, v] of rows) {
      const t = s.tokens[k];
      const how = t ? `${t.match(/--[\w-]+/g)!.map((n) => mdCode(n)).join(' ')}${s.sameValue?.includes(k) ? ' (same value)' : ''}` : '';
      L.push(`| ${mdText(k)}${s.inherited?.includes(k) ? ' *(inherited)*' : ''} | ${mdCode(v.length > 200 ? `${v.slice(0, 197)}…` : v)} | ${how} |`);
    }
    L.push('');
  }
  return `${L.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

// ── pages: each artboard as a page of its own ──

/** An artboard as index.html and styles.css (see the head of this file). */
function pageOf(a: DesignArtboard, tokensCss: string, parse: Parse, asset: (id: string, from: string) => string | null, ownFontsLinked: boolean): { html: string; css: string; keptIds: boolean } {
  const { root } = rootOf(parse, prepareFragment(a.html, parse));
  const styles: string[] = [];
  for (const s of Array.from(root.querySelectorAll('style'))) {
    const css = scopeCss(s.textContent ?? '');
    const media = s.getAttribute('media');
    styles.push(media ? `@media ${media} {\n${css}\n}` : css);
    s.remove();
  }
  const own = styles.join('\n\n');
  // (styles that name the canvas's element ids keep them: taken out, those rules would no longer apply)
  const keptIds = /data-sx/.test(own) || /data-sx/.test(tokensCss);
  if (!keptIds) for (const el of Array.from(root.querySelectorAll('[data-sx]'))) el.removeAttribute('data-sx');
  assetAttrs(root, (id) => asset(id, '../../'));
  const markup = root.innerHTML.trim();
  const page = a.medium === 'web';
  const base = page ? `html,body{margin:0;padding:0}\n.sx-root{position:relative;width:${a.width}px;max-width:100%;min-height:${a.height}px;margin:0 auto}\n.sx-root *,.sx-root *::before,.sx-root *::after{box-sizing:border-box}` : baseCss(a.width, a.height);
  const fromTokens = rootRulesOf(tokensCss);
  const css = [
    `/* ${cssComment(`${a.name} — ${a.width} × ${a.height} px, ${MEDIUM[a.medium]}. The artboard's styles: first the page and its root element (.sx-root, the artboard itself), then the design's own styles as it writes them, with :root, html and body read as .sx-root (as SocriaUX draws them). Values written var(--…) are tokens, from ../../tokens/tokens.css.`)} */`,
    '',
    `/* ${page ? 'the page: the artboard centred, as wide as it was designed (narrower on a narrower screen), as tall as its content and at least its designed height' : 'the page: exactly the artboard, at its designed size'} */`,
    base,
    ...(fromTokens ? ['', '/* from tokens/tokens.css: its rules for :root, html and body, applied to the artboard as SocriaUX applies them */', withAssetPaths(fromTokens, (id) => asset(id, '../../'))] : []),
    '',
    "/* the artboard's own styles */",
    withAssetPaths(own, (id) => asset(id, '../../')),
    '',
  ].join('\n');
  const fonts = facesFor(a, tokensCss);
  const html = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta name="viewport" content="width=${page ? 'device-width' : a.width}, initial-scale=1">`,
    `<title>${escTitle(a.name)}</title>`,
    ...(fonts.href ? [`<link rel="stylesheet" href="${fonts.href.replace(/&/g, '&amp;')}">`] : []),
    ...(ownFontsLinked ? ['<link rel="stylesheet" href="../../fonts/fonts.css">'] : []),
    ...(tokensCss.trim() ? ['<link rel="stylesheet" href="../../tokens/tokens.css">'] : []),
    '<link rel="stylesheet" href="styles.css">',
    '</head>',
    '<body>',
    `<div class="sx-root">${markup}</div>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
  return { html, css, keptIds };
}

// ── fonts ──

const specimen = (face: string) => `https://fonts.google.com/specimen/${encodeURIComponent(face).replace(/%20/g, '+')}`;
const FONT_EXT: Record<OwnFont['format'], string> = { truetype: 'ttf', opentype: 'otf', woff: 'woff', woff2: 'woff2' };

export interface FaceUse {
  name: string;
  by: 'library' | 'own' | 'fallback';
  note: string;
  boards: string[];
}

/** The faces the design is set in (the first of each font list), where each is used, and what really draws it. */
export function facesUsed(doc: DesignDoc): FaceUse[] {
  const where = new Map<string, Set<string>>();
  for (const a of doc.artboards) for (const f of faceHeads({ html: effectiveCss(a, doc.tokens) }, '')) where.set(f, (where.get(f) ?? new Set()).add(a.name));
  for (const f of faceHeads({ html: '' }, doc.tokens)) if (!where.has(f)) where.set(f, new Set());
  const names = [...where.keys()];
  return faceStatus(names).map((s, i) => ({ ...s, boards: [...(where.get(names[i]) ?? [])] }));
}

function fontsMarkdown(name: string, faces: readonly FaceUse[], files: readonly { file: string; font: OwnFont }[]): string {
  const L = [`# Fonts — ${mdText(name)}`, ''];
  if (!faces.length) {
    L.push('The design names no typeface of its own: its text is drawn in the browser’s default face.', '');
    return `${L.join('\n')}\n`;
  }
  L.push('The faces the design is set in — the first face of each font list in its CSS; the faces after it are fallbacks — with where each comes from and its licence.', '');
  for (const f of faces) {
    L.push(`## ${mdText(f.name)}`, '');
    L.push(`- Used on: ${f.boards.length ? f.boards.map((b) => mdText(b)).join(', ') : 'no artboard (it is named in tokens/tokens.css only)'}`);
    if (f.by === 'library') {
      const css = graphicFontStylesheet([f.name]);
      L.push('- Source: Google Fonts, from SocriaUX’s font library. The pages link it from Google Fonts; to serve it yourself, download the family from its page.');
      if (css) L.push(`- Stylesheet: <${css}>`);
      L.push(`- Licence: an open licence. Google Fonts carries only fonts under the SIL Open Font License, the Apache License 2.0 or the Ubuntu Font Licence; this family’s is stated on its page: <${specimen(f.name)}>`);
      const weights = graphicFont(f.name)?.weights ?? [];
      if (weights.length) L.push(`- Weights it has: ${graphicFont(f.name)?.variable ? `${weights[0]}–${weights[1]} (variable)` : weights.join(', ')}${graphicFont(f.name)?.italic ? ', with a true italic' : ''}`);
    } else if (f.by === 'own') {
      const mine = files.filter((x) => x.font.family.toLowerCase() === f.name.toLowerCase());
      L.push('- Source: the company’s own font file(s), given to SocriaUX with the brand.');
      for (const m of mine) L.push(`- File: \`${m.file}\` — weight ${m.font.weight}${m.font.italic ? ', italic' : ''}; licence as the file states it: ${m.font.licence ? mdText(m.font.licence) : 'the file states none'}`);
      L.push('- Whether these files may be passed on, served on a website or embedded is for their licence to say, not SocriaUX: check it before you ship them.');
    } else {
      L.push(`- Source: none. ${mdText(f.note)}`);
      L.push('- In the pages it is drawn in the next face of its font list (or the browser’s default): the design is not what was written until the face is supplied.');
    }
    L.push('');
  }
  return `${L.join('\n').trimEnd()}\n`;
}

// ── the package ──

const README_FOLDERS = [
  ['`README.md`', 'This file.'],
  ['`tokens/tokens.css`', 'The design tokens: the custom properties (and any shared classes) every artboard uses, exactly as the design writes them.'],
  ['`tokens/tokens.json`', 'The same tokens as W3C design tokens (DTCG): `$value` and `$type`, grouped by type, each with its CSS name in `$extensions`.'],
  ['`tokens/tailwind.theme.js`', 'The same tokens as a Tailwind CSS theme extension.'],
  ['`artboards/<name>/index.html`', 'Each artboard as a page of its own: its markup as the design writes it, linking its faces, the tokens and its styles.'],
  ['`artboards/<name>/styles.css`', 'That artboard’s styles: the page and its root element, then the design’s own CSS.'],
  ['`spec/<name>.md`', 'A readable spec of every element on that artboard: words, box (when measured), styles and the tokens they use.'],
  ['`components/`', 'The parts the design repeats, each as `<Name>.html` (its markup), `<Name>.css` (the rules that style it) and `<Name>.tsx` (a React component taking its words as props).'],
  ['`assets/`', 'The pictures the design places, decoded from the design, named by their id (the design refers to them as `asset:<id>`).'],
  ['`fonts.md`', 'The faces the design is set in, where each comes from and its licence.'],
];

/**
 * The handoff package as files (see the head of this file): README.md, tokens/ (tokens.css, tokens.json,
 * tailwind.theme.js), artboards/<slug>/ (index.html, styles.css), spec/<slug>.md, components/ (when the design repeats
 * a part), assets/ (the pictures it places), fonts.md — and fonts/ when it is set in the company's own font files.
 */
export function handoffFiles(input: HandoffInput, parse: Parse): HandoffFile[] {
  const { doc, name } = input;
  const files: HandoffFile[] = [];
  // the pictures: every asset the design refers to, decoded
  const refs = new Map<string, Set<string>>();
  for (const a of doc.artboards) for (const id of assetIds(a.html)) refs.set(id, (refs.get(id) ?? new Set()).add(a.name));
  for (const id of assetIds(doc.tokens)) refs.set(id, (refs.get(id) ?? new Set()).add('tokens/tokens.css'));
  const assetFile = new Map<string, string>();
  const assetRows: string[] = [];
  const missing: string[] = [];
  for (const [id, where] of refs) {
    const url = input.assets.get(id);
    const decoded = url ? dataUrlBytes(url) : null;
    if (!decoded || !decoded.bytes.length) {
      missing.push(`\`asset:${id}\` (on ${[...where].map((w) => mdText(w)).join(', ')})`);
      continue;
    }
    const file = `${id}.${extOf(decoded.mime)}`;
    assetFile.set(id, file);
    files.push({ path: `assets/${file}`, data: decoded.bytes });
    assetRows.push(`| \`assets/${file}\` | ${decoded.mime} | ${decoded.bytes.length.toLocaleString('en-GB')} bytes | ${[...where].map((w) => mdText(w)).join(', ')} |`);
  }
  const assetPath = (id: string, from: string) => (assetFile.has(id) ? `${from}assets/${assetFile.get(id)}` : null);
  // the faces, and the company's own font files when the design is set in them
  const faces = facesUsed(doc);
  const ownUsed = new Set(faces.filter((f) => f.by === 'own').map((f) => f.name.toLowerCase()));
  const fontFiles: { file: string; font: OwnFont }[] = [];
  const fontCss: string[] = [];
  for (const f of ownFonts().filter((x) => ownUsed.has(x.family.toLowerCase()))) {
    const bytes = dataUrlBytes(f.data);
    if (!bytes) continue;
    let file = `${slugOf(f.family) || 'font'}-${f.weight}${f.italic ? '-italic' : ''}.${FONT_EXT[f.format]}`;
    for (let i = 2; fontFiles.some((x) => x.file === `fonts/${file}`); i++) file = `${slugOf(f.family) || 'font'}-${f.weight}${f.italic ? '-italic' : ''}-${i}.${FONT_EXT[f.format]}`;
    fontFiles.push({ file: `fonts/${file}`, font: f });
    files.push({ path: `fonts/${file}`, data: bytes.bytes });
    fontCss.push(`@font-face {\n  font-family: '${f.family.replace(/['\\]/g, '')}';\n  font-weight: ${f.weight};\n  font-style: ${f.italic ? 'italic' : 'normal'};\n  font-display: block;\n  src: url(${file}) format('${f.format}');\n}`);
  }
  if (fontCss.length) files.push({ path: 'fonts/fonts.css', data: `/* ${cssComment(`${name} — the company's own faces the design is set in, as @font-face rules for the files beside this one. Their licence is theirs: see ../fonts.md.`)} */\n\n${fontCss.join('\n\n')}\n` });
  // tokens
  const tokens = tokensOf(doc.tokens);
  files.push({ path: 'tokens/tokens.css', data: doc.tokens.trim() ? `/* ${cssComment(`${name} — design tokens: the shared styles every artboard uses, exactly as the design writes them.`)} */\n${withAssetPaths(doc.tokens.trim(), (id) => assetPath(id, '../'))}\n` : `/* ${cssComment(`${name} has no shared tokens: its colours, faces and sizes are written on each artboard (see artboards/*/styles.css).`)} */\n` });
  const dt = dtcgOf(tokens);
  files.push({ path: 'tokens/tokens.json', data: `${JSON.stringify(dt, null, 2)}\n` });
  files.push({ path: 'tokens/tailwind.theme.js', data: tailwindTheme(tokens, name) });
  // artboards and their specs
  const used = new Set<string>();
  const rows: string[] = [];
  const kept: string[] = [];
  let measuredCount = 0;
  let computedCount = 0;
  let unjudged = 0;
  for (const a of doc.artboards) {
    let slug = slugOf(a.name) || slugOf(a.id) || 'artboard';
    const stem = slug;
    for (let i = 2; used.has(slug); i++) slug = `${stem}-${i}`;
    used.add(slug);
    const ownLinked = fontFiles.length > 0 && faceHeads({ html: effectiveCss(a, doc.tokens) }, '').some((f) => ownUsed.has(f.toLowerCase()));
    const page = pageOf(a, doc.tokens, parse, assetPath, ownLinked);
    if (page.keptIds) kept.push(a.name);
    files.push({ path: `artboards/${slug}/index.html`, data: page.html });
    files.push({ path: `artboards/${slug}/styles.css`, data: page.css });
    const m = input.measured?.[a.id];
    const c = input.computed?.[a.id];
    const isMeasured = !!m && Object.keys(m).length > 0;
    const isComputed = !!c && Object.keys(c).length > 0;
    if (isMeasured) measuredCount++;
    if (isComputed) computedCount++;
    const specs = specOf(a, doc.tokens, parse, isMeasured ? m : undefined, isComputed ? c : undefined);
    unjudged += SPEC_NOTES.get(specs)?.unjudged ?? 0;
    const md = specMarkdown(a, specs).replace(/\n\n/, `\n\nIts page: [../artboards/${slug}/index.html](../artboards/${slug}/index.html), styled by [styles.css](../artboards/${slug}/styles.css).\n\n`);
    files.push({ path: `spec/${slug}.md`, data: md });
    const f = formatOf(a.format);
    rows.push(`| ${mdText(a.name)} | ${f ? mdText(f.label) : 'custom'} | ${a.width} × ${a.height} px${a.medium === 'print' ? ` (${sizeLabel(a)})` : ''} | [artboards/${slug}/](artboards/${slug}/index.html) | [spec/${slug}.md](spec/${slug}.md) | ${isMeasured ? 'measured' : 'not measured'} |`);
  }
  // components
  const components = componentsOf(doc, parse, { asset: (id) => assetPath(id, '../') });
  for (const c of components) {
    files.push({ path: `components/${c.name}.html`, data: c.html });
    files.push({ path: `components/${c.name}.css`, data: c.css });
    files.push({ path: `components/${c.name}.tsx`, data: c.tsx });
  }
  files.push({ path: 'fonts.md', data: fontsMarkdown(name, faces, fontFiles) });
  // the README
  const boardName = (id: string) => doc.artboards.find((a) => a.id === id)?.name ?? id;
  const n = doc.artboards.length;
  const R: string[] = [`# ${mdText(name)} — developer handoff`, ''];
  R.push(`What an engineer needs to build “${mdText(name)}”, read from the design itself by SocriaUX: its tokens, ${plural(n, 'artboard')} as pages with their styles, ${components.length ? `${plural(components.length, 'part')} it repeats as components, ` : ''}its pictures and faces, and a spec of every element. Nothing here was added that the design does not say; what is approximate says so (see the end).`, '');
  R.push('## What is here', '', '| Path | What it is |', '| --- | --- |');
  for (const [p, w] of README_FOLDERS) {
    if (p === '`components/`' && !components.length) continue;
    if (p === '`assets/`' && !assetFile.size) continue;
    R.push(`| ${p} | ${w} |`);
  }
  if (fontFiles.length) R.push('| `fonts/` | The company’s own font files the design is set in, with `fonts.css` (their @font-face rules). |');
  R.push('');
  R.push('## Artboards', '');
  if (n) R.push('| Artboard | Format | Size | Page | Spec | Boxes |', '| --- | --- | --- | --- | --- | --- |', ...rows, '');
  else R.push('The design has no artboards yet.', '');
  R.push('Each page draws its artboard as SocriaUX does: the markup sits in one root element, `<div class="sx-root">`, sized to the artboard, and the design’s `:root`, `html` and `body` rules are read as that root. A web page is centred at its designed width (narrower on a narrower screen) and as tall as its content; any other artboard is a page of exactly its size. The pages link `../../tokens/tokens.css`, their faces (from Google Fonts) and `styles.css`, and refer to their pictures in `../../assets/`: keep the folders together.', '');
  R.push('## Components', '');
  if (components.length) {
    R.push('Found by structure: an element whose tag and classes — and its children’s, all the way down — recur twice or more is a part the design repeats. A part found once inside each use of a bigger part belongs to it. Each is named after its class.', '');
    R.push('| Component | Uses | Where | Files |', '| --- | --- | --- | --- |');
    for (const c of components) R.push(`| ${c.name} | ${c.count} | ${c.artboards.map((id) => mdText(boardName(id))).join(', ')} | [html](components/${c.name}.html) · [css](components/${c.name}.css) · [tsx](components/${c.name}.tsx) |`);
    R.push('', 'The React components take their words (and the pictures and links they show) as props; what differs between uses that cannot be a prop (positions set on the canvas, element ids) stays with the artboards and is said at the top of each file. Their CSS is the design’s rules that name their classes, as written, and uses the tokens.', '');
  } else R.push('No repeated part was found: no element’s tag, classes and children recur twice or more with the same shape, so `components/` is not made.', '');
  R.push('## Pictures', '');
  if (assetRows.length) R.push('| File | Type | Size | Placed on |', '| --- | --- | --- | --- |', ...assetRows, '');
  else if (!missing.length) R.push('The design places no pictures of its own.', '');
  if (missing.length) R.push(`Missing: ${missing.join('; ')} — the design refers to ${missing.length === 1 ? 'it' : 'them'}, but ${missing.length === 1 ? 'it was' : 'they were'} not in what was handed over (or could not be read), so the pages keep the reference as written and show no picture there.`, '');
  R.push('## Fonts', '');
  if (faces.length) {
    for (const f of faces) R.push(`- **${mdText(f.name)}** — ${f.by === 'library' ? 'from Google Fonts (SocriaUX’s font library), under an open licence' : f.by === 'own' ? 'the company’s own font file, under the licence the file states' : 'not available: drawn in a fallback face'}${f.boards.length ? `; used on ${f.boards.map((b) => mdText(b)).join(', ')}` : '; named in the tokens only'}.`);
    R.push('', 'Where each face comes from, its stylesheet and its licence: [fonts.md](fonts.md).', '');
  } else R.push('The design names no typeface: its text is drawn in the browser’s default face.', '');
  R.push('## Measured and written', '');
  R.push(n ? `- Boxes (where each element lands) were ${measuredCount === n ? 'measured in the browser for every artboard' : measuredCount ? `measured in the browser for ${measuredCount} of ${n} artboards; the others say “not measured”` : 'not measured: no browser measured the artboards for this package, so the specs give no positions — the CSS as written decides them, and the pages show them drawn'}.` : '- Nothing was measured: there are no artboards.');
  if (n) R.push(`- Styles in the specs are ${computedCount === n ? 'as the browser computed them, for every artboard' : computedCount ? `as the browser computed them on ${computedCount} of ${n} artboards, and the CSS as written on the others` : 'the CSS as the design writes it, cascaded the way a browser cascades it'}.`);
  R.push('- Tokens, pages, components and pictures are the design’s own text and files: nothing in them is measured or estimated.', '');
  R.push('## Using the tokens', '');
  if (!tokens.length) R.push('The design sets no tokens: its colours, faces and sizes are written on each artboard, so `tokens.json` is empty and the Tailwind theme has nothing in it.', '');
  else {
    const first = tokens[0];
    let alias: { name: string; ref: string } | null = null;
    for (const g of Object.values(dt) as Record<string, unknown>[])
      for (const leaf of Object.values(g)) {
        const l = leaf as { $value?: unknown; $extensions?: Record<string, { cssVariable?: string }> };
        if (!alias && typeof l?.$value === 'string' && /^\{[^}]+\}$/.test(l.$value)) alias = { name: l.$extensions?.['com.socriaux']?.cssVariable ?? '', ref: l.$value };
      }
    const { theme } = tailwindThemeOf(tokens);
    const examples = [theme.colors ? `\`bg-${Object.keys(theme.colors)[0]}\`` : '', theme.fontFamily ? `\`font-${Object.keys(theme.fontFamily)[0]}\`` : '', theme.spacing ? `\`p-${Object.keys(theme.spacing)[0]}\`` : ''].filter(Boolean);
    R.push(`- **CSS**: link \`tokens/tokens.css\` and use the tokens as the design does — \`var(${first.name})\`.`);
    R.push(`- **Design tokens (DTCG)**: \`tokens/tokens.json\` follows the W3C Design Tokens Format: tokens grouped by type, each with \`$type\` and \`$value\`; ${alias ? `a token that refers to another stays a reference (${mdCode(alias.name)} is \`${alias.ref}\`)` : 'a token that refers to another would stay a reference'}. Colours are W3C colour objects (\`colorSpace\`, \`components\`, \`hex\`) — a tool that wants a hex string can read \`hex\`. Each token keeps its CSS name in \`$extensions["com.socriaux"].cssVariable\`.${(dt as Record<string, unknown>).other ? ' Values no W3C type can hold are in the `other` group as CSS text, without a `$type`.' : ''}`);
    R.push(`- **Tailwind CSS**: \`tokens/tailwind.theme.js\` is a theme extension — \`theme: { extend: require('./tokens/tailwind.theme.js') }\` in \`tailwind.config.js\`. Each value is \`var(--name, value)\`, so ${examples.length ? `classes such as ${examples.join(', ')}` : 'its classes'} draw the token, and its value without tokens.css. Its head says how sizes were placed, and which tokens were not.`, '');
  }
  R.push('## What is approximate', '');
  const approx: string[] = [];
  const typedByName = tokens.filter((t) => t.type === 'fontFamily' || t.type === 'fontWeight').length;
  if (tokens.length) approx.push(`Token types are read from the values (${typedByName ? 'and, for faces and weights, from the names where the value alone cannot say' : 'a CSS custom property carries no type'}); \`tokens.json\` says, token by token, where a value had to be converted (a colour written outside sRGB) or could not be typed.`);
  if (components.length) approx.push('Components are found by the shape of the markup, not by meaning: two parts that look alike but are built differently are not grouped, and names come from class names.');
  if (unjudged) approx.push(`${plural(unjudged, 'rule')} under conditions that cannot be judged at an artboard’s size (container queries, preferences such as dark mode) ${unjudged === 1 ? 'is' : 'are'} left out of the specs, and counted in each; the pages keep them.`);
  if (faces.some((f) => f.by === 'fallback')) approx.push(`${faces.filter((f) => f.by === 'fallback').map((f) => mdText(f.name)).join(', ')} ${faces.filter((f) => f.by === 'fallback').length === 1 ? 'is' : 'are'} not in the font library and no file was given: the pages draw a fallback face there.`);
  if (kept.length) approx.push(`The styles of ${kept.map((k) => mdText(k)).join(', ')} name the canvas’s element ids (\`[data-sx="…"]\`), so those pages keep the ids.`);
  if (missing.length) approx.push(`${plural(missing.length, 'picture')} the design refers to ${missing.length === 1 ? 'is' : 'are'} missing (see Pictures).`);
  approx.push('Media queries in the specs are judged at each artboard’s designed size; the pages themselves respond to the screen they are opened on.');
  for (const x of approx) R.push(`- ${x}`);
  R.push('');
  return [{ path: 'README.md', data: `${R.join('\n').trimEnd()}\n` }, ...files.filter((f) => f.path === 'fonts.md'), ...files.filter((f) => f.path !== 'fonts.md')];
}

/** The package as one ZIP file: a Blob in the browser, bytes elsewhere. */
export async function handoffZip(files: HandoffFile[]): Promise<Blob | Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const f of files) zip.file(f.path, f.data, { binary: typeof f.data !== 'string' });
  const opts = { compression: 'DEFLATE' as const, compressionOptions: { level: 6 } };
  if (typeof window !== 'undefined' && typeof Blob !== 'undefined') return zip.generateAsync({ type: 'blob', mimeType: 'application/zip', ...opts });
  return zip.generateAsync({ type: 'uint8array', ...opts });
}
