// lib/ux-v0/design/collections.ts — what a designer keeps to use again: type treatments, palettes, elements, compositions.
//
// A collection belongs to the person, not to a project: what they saved while working on one design is there in the
// next. Four kinds, each kept as exactly what it was, never as a description of it:
//   type         a typographic treatment — face, size, weight, line height, letter spacing, case, style — as the CSS
//                values measured on the element it was saved from
//   palette      colours, in order, with the names they had (the shared styles' custom properties)
//   element      a designed element with the rules and variables that make it look as it does (snippets.ts)
//   composition  a whole artboard: its markup, its size and format, and the shared styles it was drawn with
// Using one is the person's act: a type treatment is applied to the selected words; a palette joins the shared styles
// or is given to the designer to use; an element is placed on the selected artboard; a composition comes back as a new
// artboard. Or the item is handed to the designer as material, quoted exactly ("use my 'Ledger' heading treatment") —
// never as a template a design is poured into: the designer is told it was chosen by the person for this work.
// Kept in this browser (IndexedDB); the store is lib/ux-v0/design/collections-store.ts.

import type { Snippet } from './snippets';

export type CollectionKind = 'type' | 'palette' | 'element' | 'composition';
export const COLLECTION_KINDS: readonly { id: CollectionKind; name: string }[] = [
  { id: 'type', name: 'Type treatments' },
  { id: 'palette', name: 'Palettes' },
  { id: 'element', name: 'Elements' },
  { id: 'composition', name: 'Compositions' },
];

export interface TypeTreatment {
  family: string;
  size: string;
  weight: string;
  lineHeight: string;
  letterSpacing: string;
  transform: string;
  style: string;
}

export interface CollectionItem {
  id: string;
  kind: CollectionKind;
  name: string;
  at: number;
  /** where it was saved from, in words ("Launch poster, in Ferry campaign") */
  from: string;
  note?: string;
  type?: TypeTreatment;
  palette?: { name: string; value: string }[];
  element?: Snippet;
  composition?: { html: string; tokens: string; width: number; height: number; format: string; medium: string; name: string };
}

const TYPE_KEYS: (keyof TypeTreatment)[] = ['family', 'size', 'weight', 'lineHeight', 'letterSpacing', 'transform', 'style'];
const CSS_OF: Record<keyof TypeTreatment, string> = { family: 'font-family', size: 'font-size', weight: 'font-weight', lineHeight: 'line-height', letterSpacing: 'letter-spacing', transform: 'text-transform', style: 'font-style' };
const SAFE_CSS = /^[\w\s"',.%#()+\-/]{1,160}$/;

/** A type treatment from an element's computed style (the keys the canvas reports, kebab or camel case). */
export function typeFrom(style: Record<string, string>): TypeTreatment | null {
  const g = (k: string) => style[k] ?? style[k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] ?? '';
  const t: TypeTreatment = { family: g('font-family'), size: g('font-size'), weight: g('font-weight') || '400', lineHeight: g('line-height') || 'normal', letterSpacing: g('letter-spacing') || 'normal', transform: g('text-transform') || 'none', style: g('font-style') || 'normal' };
  return t.family && t.size ? t : null;
}

/** The CSS properties a type treatment sets, for applying it to words (a hand edit's style props). */
export function typeCss(t: TypeTreatment): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of TYPE_KEYS) if (t[k] && SAFE_CSS.test(t[k])) out[CSS_OF[k]] = t[k];
  return out;
}

/** A treatment in words, short ("Literata 72px / 1.05, 800, −0.02em, sentence case"). */
export function typeSaid(t: TypeTreatment): string {
  const face = t.family.split(',')[0].replace(/["']/g, '').trim();
  return [`${face} ${t.size}${t.lineHeight && t.lineHeight !== 'normal' ? ` / ${t.lineHeight}` : ''}`, t.weight !== '400' ? t.weight : '', t.letterSpacing !== 'normal' && t.letterSpacing !== '0px' ? `tracking ${t.letterSpacing}` : '', t.transform !== 'none' ? t.transform : '', t.style !== 'normal' ? t.style : ''].filter(Boolean).join(', ');
}

/** Palette colours from shared styles: every custom property holding a hex colour, in order. */
export function paletteFrom(tokens: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  for (const m of tokens.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g)) if (!out.some((x) => x.name === m[1])) out.push({ name: m[1], value: m[2].toLowerCase() });
  return out.slice(0, 12);
}

/** A palette added to shared styles under names of its own (never overwriting a colour already there). */
export function paletteIntoTokens(tokens: string, item: Pick<CollectionItem, 'name' | 'palette'>): string {
  const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'palette';
  const lines = (item.palette ?? []).map((c, i) => `  --${slug}-${i + 1}: ${c.value};`).join('\n');
  return `${tokens.trim()}\n/* ${item.name.replace(/\*\//g, '')} (from your collection) */\n:root {\n${lines}\n}\n`;
}

/** An item as material for the designer: exactly what it is, said to be the person's own choice for this work. */
export function itemMaterial(item: CollectionItem): string {
  const head = `From the person's collection, chosen by them for this work — “${item.name}” (${COLLECTION_KINDS.find((k) => k.id === item.kind)?.name.toLowerCase().replace(/s$/, '') ?? item.kind}, saved from ${item.from}).`;
  if (item.type) return `${head} Use this type treatment exactly: ${Object.entries(typeCss(item.type)).map(([k, v]) => `${k}: ${v}`).join('; ')}.`;
  if (item.palette) return `${head} Use these colours: ${item.palette.map((c) => `${c.value}${c.name ? ` (${c.name})` : ''}`).join(', ')}.`;
  if (item.element) return `${head} Use this element as it is (its markup and its rules follow):\n${item.element.html.slice(0, 3000)}${item.element.css ? `\n<style>${item.element.css.slice(0, 3000)}</style>` : ''}`;
  if (item.composition) return `${head} Its arrangement is the person's reference for this work (${item.composition.width} × ${item.composition.height}); keep its structure, make the content this work's own.`;
  return head;
}

/** An item held to shape (from storage, or from another browser's export): null when it is not a usable item. */
export function normalizeItem(v: unknown): CollectionItem | null {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : null;
  if (!r || typeof r.id !== 'string' || !/^[\w-]{1,48}$/.test(r.id)) return null;
  const kind = COLLECTION_KINDS.some((k) => k.id === r.kind) ? (r.kind as CollectionKind) : null;
  if (!kind) return null;
  const base: CollectionItem = { id: r.id, kind, name: String(r.name ?? '').slice(0, 80) || 'Untitled', at: Number(r.at) || 0, from: String(r.from ?? '').slice(0, 160), ...(r.note ? { note: String(r.note).slice(0, 400) } : {}) };
  if (kind === 'type' && r.type) {
    const t = r.type as Record<string, unknown>;
    const tt = Object.fromEntries(TYPE_KEYS.map((k) => [k, String(t[k] ?? '').slice(0, 160)])) as unknown as TypeTreatment;
    return tt.family && tt.size ? { ...base, type: tt } : null;
  }
  if (kind === 'palette' && Array.isArray(r.palette)) {
    const p = r.palette.map((c: any) => ({ name: String(c?.name ?? '').slice(0, 40), value: String(c?.value ?? '').toLowerCase() })).filter((c: { value: string }) => /^#[0-9a-f]{6}$/.test(c.value)).slice(0, 12);
    return p.length ? { ...base, palette: p } : null;
  }
  if (kind === 'element' && r.element && typeof r.element.html === 'string') {
    const e = r.element;
    return { ...base, element: { html: String(e.html).slice(0, 60_000), css: String(e.css ?? '').slice(0, 60_000), vars: Object.fromEntries(Object.entries(e.vars ?? {}).filter(([k, val]) => /^--[\w-]{1,60}$/.test(k) && typeof val === 'string').map(([k, val]) => [k, String(val).slice(0, 200)])), ...(Number(e.w) ? { w: Number(e.w) } : {}), ...(Number(e.h) ? { h: Number(e.h) } : {}), text: String(e.text ?? '').slice(0, 120) } };
  }
  if (kind === 'composition' && r.composition && typeof r.composition.html === 'string') {
    const c = r.composition;
    return { ...base, composition: { html: String(c.html).slice(0, 400_000), tokens: String(c.tokens ?? '').slice(0, 60_000), width: Math.max(16, Number(c.width) || 1080), height: Math.max(16, Number(c.height) || 1080), format: String(c.format ?? 'custom').slice(0, 40), medium: String(c.medium ?? 'screen').slice(0, 10), name: String(c.name ?? base.name).slice(0, 80) } };
  }
  return null;
}
