// lib/ux-v0/exchange/tokens.ts — a project's design system as portable files, and tokens brought back in.
//
// OUT: the tokens a design writes (tokens.css, custom properties on :root) are already read as W3C design tokens by the
// developer handoff (design/handoff.ts dtcgOf), each keeping its CSS name in $extensions so nothing is lost on the way
// back. Palette's own DESIGN SYSTEM DOCUMENT (format "palette.design-system", version 1) gathers, beside those tokens,
// what a token file cannot say: the colours and type the design really uses, where each face comes from and its
// licence, the rules the person set (faces and colours to keep), and the parts the design repeats. It is documented in
// docs/PALETTE-EXCHANGE.md.
//
// IN: W3C design tokens (DTCG) are read here, a reference kept as a var() reference and a token keeping the CSS name it
// was exported with; Tokens Studio, Style Dictionary, Figma variables and SocriaUX's canonical system are read by the
// design system importer (dsi/import-json.ts) and written as CSS custom properties (dsi/exporters.ts exportCss); a
// stylesheet gives its :root custom properties. Nothing is applied on arrival: what would change is listed token by
// token (added, changed, removed), the person picks, and only what they pick is written.

import { importJson } from '../dsi/import-json';
import { exportCss } from '../dsi/exporters';
import type { DesignFont, DesignState } from '../design/doc';
import { componentsOf, dtcgOf, facesUsed, tokensOf, type HandoffToken } from '../design/handoff';
import type { Parse } from '../design/elements';
import { graphicFont } from '../fonts';
import { cssCustomProperties } from './web';

export const DESIGN_SYSTEM_FORMAT = 'palette.design-system';
export const DESIGN_SYSTEM_VERSION = 1;

// ── reading tokens in ──

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const cssName = (s: string) => `--${s.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase()}`;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v * 10000) / 10000) : null);
const quoteFamily = (f: string) => (/^[\w-]+$/.test(f) && !/^\d/.test(f) ? f : `'${f.replace(/['\\]/g, '')}'`);

/** A W3C colour (an object or a string) as CSS: hex when opaque, rgba() when not. */
function colourCss(v: unknown): string | null {
  if (typeof v === 'string') return v.trim() || null;
  if (!isObj(v)) return null;
  const alpha = typeof v.alpha === 'number' ? v.alpha : 1;
  if (typeof v.hex === 'string' && /^#[0-9a-f]{6}$/i.test(v.hex) && alpha >= 1) return v.hex.toLowerCase();
  const c = Array.isArray(v.components) ? v.components : null;
  if (c && c.length === 3 && c.every((x) => typeof x === 'number') && (!v.colorSpace || v.colorSpace === 'srgb')) {
    const [r, g, b] = c.map((x) => Math.round(Math.min(1, Math.max(0, x as number)) * 255));
    if (alpha >= 1) return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
    return `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 1000) / 1000})`;
  }
  return typeof v.hex === 'string' ? v.hex : null;
}

const dimCss = (v: unknown): string | null => (typeof v === 'string' ? v : isObj(v) && typeof v.value === 'number' && typeof v.unit === 'string' ? `${num(v.value)}${v.unit}` : num(v) !== null ? `${num(v)}px` : null);

function valueCss(type: string | undefined, v: unknown, ref: (path: string) => string | null): string | null {
  if (typeof v === 'string') {
    const alias = /^\{([^{}]+)\}$/.exec(v.trim());
    if (alias) {
      const target = ref(alias[1]);
      return target ? `var(${target})` : null;
    }
  }
  switch (type) {
    case 'color':
      return colourCss(v);
    case 'dimension':
      return dimCss(v);
    case 'fontFamily':
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string').map(quoteFamily).join(', ') : typeof v === 'string' ? (v.includes(',') ? v : quoteFamily(v)) : null;
    case 'fontWeight':
    case 'number':
      return num(v) ?? (typeof v === 'string' ? v : null);
    case 'duration':
      return isObj(v) && typeof v.value === 'number' ? `${num(v.value)}${String(v.unit ?? 'ms')}` : typeof v === 'string' ? v : null;
    case 'cubicBezier':
      return Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'number') ? `cubic-bezier(${v.join(', ')})` : typeof v === 'string' ? v : null;
    case 'shadow': {
      const one = (s: unknown): string | null => {
        if (!isObj(s)) return null;
        const c = colourCss(s.color);
        const parts = [dimCss(s.offsetX) ?? '0', dimCss(s.offsetY) ?? '0', dimCss(s.blur) ?? '0', dimCss(s.spread) ?? '0'];
        return c ? `${s.inset ? 'inset ' : ''}${parts.join(' ')} ${c}` : null;
      };
      const list = (Array.isArray(v) ? v : [v]).map(one);
      return list.every(Boolean) ? list.join(', ') : typeof v === 'string' ? v : null;
    }
    case 'typography': {
      if (!isObj(v)) return typeof v === 'string' ? v : null;
      const fam = valueCss('fontFamily', v.fontFamily, ref) ?? 'sans-serif';
      return `${num(v.fontWeight) ?? String(v.fontWeight ?? 400)} ${dimCss(v.fontSize) ?? '16px'}/${num(v.lineHeight) ?? String(v.lineHeight ?? 1.4)} ${fam}`;
    }
    case 'border':
      return isObj(v) ? `${dimCss(v.width) ?? '1px'} ${String(v.style ?? 'solid')} ${colourCss(v.color) ?? 'currentColor'}` : typeof v === 'string' ? v : null;
    case 'gradient':
      return Array.isArray(v) ? `linear-gradient(90deg, ${v.map((s) => (isObj(s) ? `${colourCss(s.color) ?? 'transparent'} ${Math.round(Number(s.position ?? 0) * 100)}%` : '')).filter(Boolean).join(', ')})` : typeof v === 'string' ? v : null;
    default:
      return typeof v === 'string' ? v : num(v);
  }
}

/** W3C design tokens as CSS custom properties: each token's own CSS name when it carries one, else its path joined. */
export function dtcgToVars(root: unknown): { vars: Map<string, string>; skipped: string[] } {
  const leaves: { path: string[]; type?: string; value: unknown; css?: string }[] = [];
  const walk = (node: Json, path: string[], inherited: string | undefined, depth: number) => {
    if (depth > 16) return;
    const type = typeof node.$type === 'string' ? node.$type : inherited;
    if ('$value' in node) {
      const ext = isObj(node.$extensions) ? node.$extensions : {};
      const own = [ext['com.palette'], ext['com.socriaux']].find((e) => isObj(e) && typeof (e as Json).cssVariable === 'string') as Json | undefined;
      leaves.push({ path, type, value: node.$value, ...(own ? { css: String(own.cssVariable) } : {}) });
      return;
    }
    for (const [k, v] of Object.entries(node)) if (!k.startsWith('$') && isObj(v)) walk(v, [...path, k], type, depth + 1);
  };
  if (isObj(root)) walk(root, [], undefined, 0);
  const nameOf = new Map(leaves.map((l) => [l.path.join('.'), l.css && /^--[\w-]{1,80}$/.test(l.css) ? l.css : cssName(l.path.join('-'))]));
  const vars = new Map<string, string>();
  const skipped: string[] = [];
  for (const l of leaves.slice(0, 5000)) {
    const v = valueCss(l.type, l.value, (p) => nameOf.get(p) ?? null);
    if (v === null || v.length > 2000) skipped.push(l.path.join('.'));
    else vars.set(nameOf.get(l.path.join('.'))!, v);
  }
  return { vars, skipped };
}

const isDtcg = (root: unknown): boolean => {
  let leaves = 0;
  const walk = (n: unknown, d: number): void => {
    if (!isObj(n) || d > 16 || leaves > 2) return;
    if ('$value' in n) {
      leaves++;
      return;
    }
    for (const v of Object.values(n)) walk(v, d + 1);
  };
  walk(root, 0);
  return leaves > 0;
};

export interface TokensRead {
  vars: Map<string, string>;
  /** where they came from, in words */
  source: string;
  notes: string[];
}

/** The tokens in a JSON or CSS file (see the head of this file), or why none could be read. */
export function readTokens(file: { name: string; text: string; json?: unknown }): TokensRead | { error: string } {
  if (file.json === undefined) {
    const { vars, otherRules } = cssCustomProperties(file.text);
    if (!vars.size) return { error: `“${file.name}” sets no custom properties on :root, so it holds no tokens to bring in.` };
    return { vars, source: 'CSS custom properties', notes: otherRules ? [`It has ${otherRules} other rule${otherRules === 1 ? '' : 's'}: only its :root custom properties are design tokens.`] : [] };
  }
  const root = file.json;
  if (isObj(root) && root.format === DESIGN_SYSTEM_FORMAT) {
    if (typeof root.version !== 'number' || root.version > DESIGN_SYSTEM_VERSION) return { error: `“${file.name}” is a Palette design system of version ${String(root.version)}, newer than this Palette reads (${DESIGN_SYSTEM_VERSION}).` };
    const { vars, skipped } = dtcgToVars(root.tokens);
    if (!vars.size) return { error: `“${file.name}” is a Palette design system without tokens.` };
    return { vars, source: `Palette design system “${String(root.name ?? 'untitled')}”`, notes: skipped.length ? [`${skipped.length} token${skipped.length === 1 ? '' : 's'} could not be written as CSS: ${skipped.slice(0, 6).join(', ')}.`] : [] };
  }
  if (isObj(root) && root.format === 'palette.project') return { error: `“${file.name}” is the manifest of a Palette project bundle: import the whole bundle (the .palette or .zip file) instead.` };
  if (isDtcg(root) && !(isObj(root) && (Array.isArray(root.$themes) || isObj(root.$metadata)))) {
    const { vars, skipped } = dtcgToVars(root);
    if (vars.size) return { vars, source: 'W3C design tokens (DTCG)', notes: skipped.length ? [`${skipped.length} token${skipped.length === 1 ? '' : 's'} could not be written as CSS: ${skipped.slice(0, 6).join(', ')}.`] : [] };
  }
  // the other dialects, through the design system importer
  const r = importJson([{ name: file.name, text: file.text }]);
  const errors = r.issues.filter((i) => i.severity === 'error');
  if (!Object.keys(r.content.tokens).length) return { error: errors[0]?.message ? `“${file.name}”: ${errors[0].message}` : `“${file.name}” holds no design tokens Palette can read (W3C design tokens, Tokens Studio, Style Dictionary, Figma variables or a Palette design system).` };
  const { vars } = cssCustomProperties(exportCss(r.content).text);
  // (plain JSON is a format too, but only when it holds design values: a package.json is not a design system)
  const designValue = /^#[0-9a-f]{3,8}$|^(rgb|hsl|oklch|lab)a?\(|^-?\d*\.?\d+(px|rem|em|%|ms|s)$|^var\(|^[\w\s'"-]+,\s*(serif|sans-serif|monospace)/i;
  if (r.format === 'plain' && ![...vars.values()].some((v) => designValue.test(v.trim()))) return { error: `“${file.name}” is JSON, but holds no colours, sizes or faces: it is not design tokens.` };
  return { vars, source: `${r.format} tokens`, notes: [...r.notes.slice(0, 4), ...errors.slice(0, 3).map((e) => e.message)] };
}

// ── comparing and applying ──

export interface TokenRow {
  name: string;
  before: string | null;
  after: string | null;
  kind: 'added' | 'changed' | 'removed' | 'same';
}

/** The project's tokens as they are now: custom properties on :root (the later of two settings wins, as in CSS). */
export const currentVars = (tokensCss: string): Map<string, string> => new Map(tokensOf(tokensCss).map((t) => [t.name, t.value]));

const norm = (v: string) => v.replace(/['"]/g, '').replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim().toLowerCase();
const same = (a: string, b: string) => norm(a) === norm(b);

/**
 * What bringing these tokens in would change, token by token. A token the project has and the file lacks is listed as
 * "removed" only when the file is the whole system (`complete`); a partial file never removes anything.
 */
export function diffTokens(current: ReadonlyMap<string, string>, incoming: ReadonlyMap<string, string>, o: { complete?: boolean } = {}): TokenRow[] {
  const rows: TokenRow[] = [];
  for (const [name, after] of incoming) {
    const before = current.get(name) ?? null;
    rows.push({ name, before, after, kind: before === null ? 'added' : same(before, after) ? 'same' : 'changed' });
  }
  if (o.complete) for (const [name, before] of current) if (!incoming.has(name)) rows.push({ name, before, after: null, kind: 'removed' });
  const order = { changed: 0, added: 1, removed: 2, same: 3 };
  return rows.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ROOT_SEL = /^\s*(:root|html)(\s*,\s*(:root|html))*\s*$/i;

/** The spans of the top-level :root (and html) blocks' bodies — the same blocks tokens are read from — skipping comments,
 *  so an override inside @media or a class keeps its own value. */
function rootBodies(css: string): [number, number][] {
  const out: [number, number][] = [];
  const stack: { sel: string; start: number }[] = [];
  let selStart = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? css.length : end + 1;
      continue;
    }
    if (css[i] === '{') {
      stack.push({ sel: css.slice(selStart, i).replace(/\/\*[\s\S]*?\*\//g, '').trim(), start: i + 1 });
      selStart = i + 1;
    } else if (css[i] === '}') {
      const b = stack.pop();
      if (b && ROOT_SEL.test(b.sel) && stack.every((s) => /^@layer\b/i.test(s.sel))) out.push([b.start, i]);
      selStart = i + 1;
    } else if (css[i] === ';' && stack.length === 0) selStart = i + 1;
  }
  return out;
}

/** The project's tokens.css with exactly these rows applied: a changed value replaced where :root sets it, an added
 *  token set in one new :root block, a removed one taken out. Everything else in the file is left as it is written. */
export function applyTokenRows(css: string, rows: readonly TokenRow[]): string {
  let out = css;
  const edit = (fn: (body: string) => string) => {
    // (spans are taken again after each edit; from the last, so earlier positions stay true)
    for (const [a, b] of rootBodies(out).reverse()) out = out.slice(0, a) + fn(out.slice(a, b)) + out.slice(b);
  };
  const added: string[] = [];
  for (const r of rows) {
    const decl = new RegExp(`(^|[;{\\s])(${escRe(r.name)}\\s*:\\s*)([^;}]*)(;?)`, 'g');
    if (r.kind === 'changed' && r.after !== null) edit((body) => body.replace(decl, (_m, pre: string, head: string, _v: string, semi: string) => `${pre}${head}${r.after}${semi}`));
    else if (r.kind === 'added' && r.after !== null) added.push(`  ${r.name}: ${r.after};`);
    else if (r.kind === 'removed') edit((body) => body.replace(decl, (_m, pre: string) => pre));
  }
  if (added.length) out = `${out.trimEnd()}${out.trim() ? '\n\n' : ''}/* brought in with Palette's import */\n:root {\n${added.join('\n')}\n}\n`;
  return out;
}

// ── the design system document ──

const roleOf = (t: HandoffToken): 'colours' | 'typography' | 'spacing' | 'radii' | 'shadows' | 'motion' | 'other' => {
  const n = t.name.toLowerCase();
  if (t.type === 'color') return 'colours';
  if (t.type === 'fontFamily' || t.type === 'fontWeight' || /font|type|text|leading|line-height|tracking|letter/.test(n)) return 'typography';
  if (/radius|round|corner/.test(n)) return 'radii';
  if (/shadow|elevation/.test(n)) return 'shadows';
  if (/duration|ease|easing|motion|transition|delay/.test(n)) return 'motion';
  if (t.type === 'dimension' || /space|gap|pad|margin|gutter|inset|size/.test(n)) return 'spacing';
  return 'other';
};

/**
 * Palette's design system document for a project (see the head of this file). `fonts` are the project's own font files
 * (their licence and file names); faces from the font library are named with where they come from.
 */
export function designSystemDocument(state: DesignState, o: { name: string; parse: Parse; fonts?: readonly DesignFont[]; now?: number }): Record<string, unknown> {
  const tokens = tokensOf(state.doc.tokens);
  const grouped: Record<string, { token: string; value: string; type: string }[]> = {};
  for (const t of tokens) (grouped[roleOf(t)] ??= []).push({ token: t.name, value: t.value, type: t.type });
  const own = new Map((o.fonts ?? state.fonts ?? []).map((f) => [f.family.toLowerCase(), f]));
  const faces = facesUsed(state.doc).map((f) => {
    const file = own.get(f.name.toLowerCase());
    const lib = graphicFont(f.name);
    return {
      family: f.name,
      source: file ? 'project font file' : f.by === 'library' ? 'Google Fonts (Palette’s font library)' : f.by === 'own' ? 'the company’s own font file' : 'not available here (drawn in a fallback)',
      ...(file ? { file: file.file, licence: file.licence || 'the file states none' } : f.by === 'library' ? { licence: 'open (SIL OFL, Apache 2.0 or the Ubuntu Font Licence, as its Google Fonts page states)', ...(lib?.weights?.length ? { weights: lib.weights } : {}) } : {}),
      usedOn: f.boards,
    };
  });
  let components: { name: string; uses: number; artboards: string[] }[] = [];
  try {
    const names = new Map(state.doc.artboards.map((a) => [a.id, a.name]));
    components = componentsOf(state.doc, o.parse).map((c) => ({ name: c.name, uses: c.count, artboards: c.artboards.map((id) => names.get(id) ?? id) }));
  } catch {
    /* no components is a valid answer */
  }
  const pins = state.memory.pins;
  return {
    format: DESIGN_SYSTEM_FORMAT,
    version: DESIGN_SYSTEM_VERSION,
    name: o.name,
    generator: 'Palette',
    generated: new Date(o.now ?? Date.now()).toISOString(),
    about: 'Read from the design itself: the tokens it sets (tokens.css), the faces it is set in, the rules its owner set, and the parts it repeats. Values are exactly as the design writes them.',
    colours: grouped.colours ?? [],
    typography: { faces, tokens: grouped.typography ?? [] },
    spacing: grouped.spacing ?? [],
    radii: grouped.radii ?? [],
    shadows: grouped.shadows ?? [],
    motion: grouped.motion ?? [],
    other: grouped.other ?? [],
    rules: {
      keepFaces: pins?.faces ?? [],
      keepColours: pins?.colours ?? [],
      mustAppear: pins?.require ?? [],
      decisions: state.memory.decisions,
      turnedDown: state.memory.rejected,
    },
    components,
    tokens: dtcgOf(tokens),
  };
}
