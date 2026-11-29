// lib/ux-v0/design/procedural.ts — original patterns, textures and parametric artwork, generated in code.
//
// The generators already exist (lib/ux-v0/graphics/patterns.ts: twenty-four seeded generators — grids and repeats,
// radial and organic forms, technical drawings, flow fields, contours, truchet tiles, spirographs, particles —
// each drawn from its parameters and a seed, never from a stored picture). This puts them on the design workspace's
// artboards: a generator, its parameters and its inks become one inline <svg> placed on an artboard, behind the
// work or over it, in the artboard's own colours. Nothing is copied from anywhere: the same seed and parameters draw
// the same marks, a new seed draws new ones, so a pattern is original to the design that asked for it.
//
// The recipe travels with the drawing (data-gen on the element: kind, parameters, inks, texture), so a pattern can be
// opened again, re-seeded, recoloured or reshaped, and the result replaces the old marks in place — same element,
// same id, nothing else on the artboard touched.
//
// Textures are SVG filters drawn by the browser from noise (feTurbulence), not pictures: a fine grain, a paper's
// fibres, a mottled print. They are applied over the marks (or alone, as a surface).

import { PATTERNS, PATTERN_BY_KIND, PATTERN_CATEGORIES, patternDefaults, runPattern } from '../graphics/patterns';
import { prepareFragment, type Parse } from './elements';
import { containerOf, firstContent } from './snippets';

export type Texture = 'none' | 'grain' | 'paper' | 'mottle';
export const TEXTURES: readonly { id: Texture; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'grain', name: 'Fine grain' },
  { id: 'paper', name: 'Paper fibres' },
  { id: 'mottle', name: 'Mottled print' },
];

export interface GenSpec {
  kind: string;
  params: Record<string, number>;
  /** the colours, first the ground (or none), then the inks in order */
  ground: string | null;
  inks: string[];
  texture: Texture;
  w: number;
  h: number;
}

/** Every generator, with its plain name, what it draws, its group and its parameters (each with its range). */
export const GENERATORS = PATTERNS.map((p) => ({ kind: p.kind, label: p.label, says: p.says, category: p.category, params: p.params }));
export const GENERATOR_GROUPS = PATTERN_CATEGORIES;

const HEX = /^#[0-9a-f]{6}$/i;
const safeColour = (c: string | null | undefined): string | null => (c && (HEX.test(c.trim()) || /^var\(--[\w-]+\)$/.test(c.trim())) ? c.trim() : null);

/** A spec held to shape: a known generator, numbers within its parameters' ranges, real colours, sizes within reason. */
export function normalizeGen(v: unknown): GenSpec | null {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : null;
  if (!r || typeof r.kind !== 'string' || !PATTERN_BY_KIND.has(r.kind)) return null;
  const spec = PATTERN_BY_KIND.get(r.kind)!;
  const defs = patternDefaults(r.kind) ?? {};
  const params: Record<string, number> = { ...defs };
  for (const p of spec.params) {
    const n = Number(r.params?.[p.key]);
    if (Number.isFinite(n)) params[p.key] = Math.max(p.min, Math.min(p.max, n));
  }
  // the shared controls (seed, rotation, …) are kept when given within reason
  for (const [k, val] of Object.entries(r.params ?? {})) if (!(k in params) && Number.isFinite(Number(val)) && /^[a-z][a-zA-Z]{0,20}$/.test(k)) params[k] = Math.max(-10000, Math.min(10000, Number(val)));
  const inks = (Array.isArray(r.inks) ? r.inks : []).map(safeColour).filter((c: string | null): c is string => !!c).slice(0, 4);
  const texture: Texture = (['none', 'grain', 'paper', 'mottle'] as const).includes(r.texture) ? r.texture : 'none';
  const w = Math.max(8, Math.min(8000, Math.round(Number(r.w) || 0)));
  const h = Math.max(8, Math.min(8000, Math.round(Number(r.h) || 0)));
  if (!inks.length) return null;
  return { kind: r.kind, params, ground: safeColour(r.ground), inks, texture, w, h };
}

/** The colours an artboard's shared styles declare (custom properties holding colours), in order: what a pattern draws in. */
export function coloursOf(tokens: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  for (const m of tokens.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b/g)) {
    const v = m[2].length === 4 ? `#${m[2][1]}${m[2][1]}${m[2][2]}${m[2][2]}${m[2][3]}${m[2][3]}` : m[2];
    if (!out.some((x) => x.name === m[1])) out.push({ name: m[1], value: v.toLowerCase() });
  }
  return out.slice(0, 16);
}

const filterOf = (t: Texture, id: string): string => {
  if (t === 'none') return '';
  // noise drawn by the browser: no picture, nothing fetched
  if (t === 'grain') return `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.22 0" result="g"/><feComposite in="g" in2="SourceGraphic" operator="in" result="gg"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gg"/></feMerge></filter>`;
  if (t === 'paper') return `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.04 0.6" numOctaves="3" seed="11" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3" xChannelSelector="R" yChannelSelector="G" result="d"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.12 0" result="f"/><feMerge><feMergeNode in="d"/><feMergeNode in="f"/></feMerge></filter>`;
  return `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="turbulence" baseFrequency="0.012" numOctaves="2" seed="5" result="n"/><feColorMatrix in="n" type="luminanceToAlpha" result="a"/><feComponentTransfer in="a" result="m"><feFuncA type="linear" slope="0.55" intercept="0.45"/></feComponentTransfer><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`;
};

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The drawing itself: an <svg> of the spec's size, its marks in its inks over its ground, its texture over all. */
export function generatedSvg(spec: GenSpec, uid = 'g'): string {
  const out = runPattern(spec.kind, spec.params, spec.w, spec.h, spec.inks.length);
  const f = out.frame;
  const fid = `tx-${uid}`;
  const marks = out.paths
    .map((p) => {
      const ink = spec.inks[p.ink % spec.inks.length];
      return p.stroke ? `<path d="${p.d}" fill="none" stroke="${ink}" stroke-width="${p.stroke}" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="${p.d}" fill="${ink}"/>`;
    })
    .join('');
  const turned = f.rotation ? `<g transform="rotate(${f.rotation} ${spec.w / 2} ${spec.h / 2})">${marks}</g>` : marks;
  const filter = filterOf(spec.texture, fid);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${spec.w} ${spec.h}" width="${spec.w}" height="${spec.h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">`,
    filter ? `<defs>${filter}</defs>` : '',
    `<g${filter ? ` filter="url(#${fid})"` : ''}>`,
    spec.ground ? `<rect width="${spec.w}" height="${spec.h}" fill="${spec.ground}"/>` : '',
    turned,
    '</g></svg>',
  ].join('');
}

/** How many marks a spec draws, and whether the generator's budget stopped it (said in the panel). */
export function genStats(spec: GenSpec): { count: number; capped: boolean } {
  const out = runPattern(spec.kind, spec.params, spec.w, spec.h, spec.inks.length);
  return { count: out.count, capped: out.capped };
}


/**
 * The drawing placed on an artboard: an absolutely placed element holding the <svg>, at `at` in the artboard's pixels,
 * behind the work or in front of it, where snippets.ts containerOf says things placed on an artboard go. Behind the
 * work it is the first thing drawn after the ground, with a negative z-index inside a stacking context of the
 * artboard's own (the frame's root is one; a wrapper holding the work is made one), so it never slips under the ground.
 * Returns the new fragment and the new element's id.
 */
export function placeGenerated(html: string, spec: GenSpec, at: { x: number; y: number; w: number; h: number }, layer: 'back' | 'front', parse: Parse): { html: string; id: string } | null {
  const d = parse(`<!doctype html><html><body>${html}</body></html>`);
  const { el: root, wrapper } = containerOf(d.body);
  const before = new Set(Array.from(d.body.querySelectorAll('[data-sx]')).map((e) => e.getAttribute('data-sx')));
  const wrap = d.createElement('div');
  wrap.setAttribute('class', 'sx-gen');
  wrap.setAttribute('data-gen', JSON.stringify(spec));
  wrap.setAttribute('style', `position:absolute;left:${Math.round(at.x)}px;top:${Math.round(at.y)}px;width:${Math.round(at.w)}px;height:${Math.round(at.h)}px;${layer === 'back' ? 'z-index:-1;' : ''}pointer-events:none;overflow:hidden`);
  wrap.innerHTML = generatedSvg({ ...spec, w: Math.round(at.w), h: Math.round(at.h) }, `${Date.now().toString(36)}`);
  if (layer === 'back') {
    root.insertBefore(wrap, firstContent(root));
    // a wrapper holding the work becomes a stacking context of its own, so "behind" stays above its ground (its
    // position is never touched: its own rules place it)
    const st = root.getAttribute('style') ?? '';
    if (wrapper && !/isolation\s*:/.test(st)) root.setAttribute('style', `${st}${st && !st.trim().endsWith(';') ? ';' : ''}isolation:isolate`);
  } else root.appendChild(wrap);
  const out = prepareFragment(d.body.innerHTML, parse);
  const d2 = parse(`<!doctype html><html><body>${out}</body></html>`);
  const added = Array.from(d2.body.querySelectorAll('.sx-gen[data-sx]')).map((e) => e.getAttribute('data-sx')!).find((x) => !before.has(x));
  return added ? { html: out, id: added } : null;
}

/** The recipe a placed drawing was made from (null when the element is not a generated one). */
export function genOf(html: string, id: string, parse: Parse): GenSpec | null {
  const d = parse(`<!doctype html><html><body>${html}</body></html>`);
  const el = d.body.querySelector(`[data-sx="${id}"]`);
  const raw = el?.getAttribute('data-gen');
  if (!raw) return null;
  try {
    return normalizeGen(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** A placed drawing drawn again from a changed recipe, in place: same element, same id, nothing else touched. */
export function redrawGenerated(html: string, id: string, spec: GenSpec, parse: Parse): string | null {
  const d = parse(`<!doctype html><html><body>${html}</body></html>`);
  const el = d.body.querySelector(`[data-sx="${id}"]`);
  if (!el || !el.hasAttribute('data-gen')) return null;
  const st = el.getAttribute('style') ?? '';
  const w = Number(/width:\s*(\d+(?:\.\d+)?)px/.exec(st)?.[1]) || spec.w;
  const h = Number(/height:\s*(\d+(?:\.\d+)?)px/.exec(st)?.[1]) || spec.h;
  const next = { ...spec, w: Math.round(w), h: Math.round(h) };
  el.setAttribute('data-gen', JSON.stringify(next));
  el.innerHTML = generatedSvg(next, `${Date.now().toString(36)}`);
  return prepareFragment(d.body.innerHTML, parse);
}

export { attr as escapeAttr };
