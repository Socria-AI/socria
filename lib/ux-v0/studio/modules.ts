// lib/ux-v0/studio/modules.ts — the interaction primitives the creative director may compose a question from.
//
// The creative director (Luna) decides what to ask and how it is best answered. It does not write interface code: it
// names a primitive and fills it with data, and everything it fills is checked here before it is drawn — a colour is
// a colour, a face is a face the library serves, a reference is one the library actually holds (and offered for this
// brief), a composition study is a handful of boxes inside the sheet, a motif or a texture is one of the kinds code
// can draw. Anything that does not hold up is dropped; a question whose primitive fails stands, answered in words.
//
//   text        an open question, answered in their words
//   choice      two to four readings of what they said, one picked (bubbles)
//   multi       several qualities, as many picked as fit (bubbles)
//   slider      a creative dimension between two poles they can set ("restrained" ↔ "richly detailed")
//   palettes    whole palettes in real colours, one picked and editable
//   swatches    single colours to approve, edit or add to
//   type        lettering in the faces themselves, set in their own words: one face worked hard, or faces with roles
//   moods       readings of the atmosphere, each a palette, a face and a line
//   references  real works from the library, each with what it demonstrates; they say which aspect they like
//   studies     original composition studies (a few boxes on the sheet, drawn by code), one picked
//   motifs      graphic-language previews drawn by code from a motif and its density
//   textures    material and surface previews drawn by code
//   details     (on a design) elements of the artifact to keep or change
//   compare     (on a design) artboards side by side: which is closer
//
// What a person picks becomes their decision (brief.ts CreativeBrief.chosen); what they leave becomes SocriaUX's.

export const HEX6 = /^#[0-9a-f]{6}$/i;
const o = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});
const s = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const hex = (v: unknown) => (typeof v === 'string' && HEX6.test(v.trim()) ? v.trim().toLowerCase() : null);

// ── sliders ──

export interface Slider {
  low: string;
  high: string;
  /** where SocriaUX would start, 0–100 (the person moves it) */
  value: number;
}
export function normalizeSlider(v: unknown): Slider | null {
  const r = o(v);
  const low = s(r.low, 40);
  const high = s(r.high, 40);
  if (!low || !high || low.toLowerCase() === high.toLowerCase()) return null;
  return { low, high, value: Math.round(num(r.value, 0, 100, 50)) };
}
/** A slider's setting in words, for the designer ("78% of the way from restrained to richly detailed"). */
export const sliderWords = (label: string, sl: Slider, value: number) =>
  `${label}: ${value <= 10 ? `firmly ${sl.low}` : value >= 90 ? `firmly ${sl.high}` : `${value}% of the way from “${sl.low}” to “${sl.high}”`}`;

// ── swatches ──

export interface Swatch {
  hex: string;
  name: string;
}
export function normalizeSwatches(v: unknown): Swatch[] {
  const seen = new Set<string>();
  return (Array.isArray(v) ? v : [])
    .map((x) => ({ hex: hex(o(x).hex ?? x), name: s(o(x).name, 30) }))
    .filter((x): x is Swatch => !!x.hex && !seen.has(x.hex) && (seen.add(x.hex), true))
    .slice(0, 8);
}

// ── references from the library ──

export interface RefCard {
  id: string;
  title: string;
  creator?: string;
  date?: string;
  institution: string;
  /** the collection's own image (a link: nothing is stored) */
  image: string;
  /** the collection's record */
  url: string;
  /** the rights statement or attribution, shown with the picture */
  rights: string;
  /** what it demonstrates for this brief, in plain words (the creative director's reading) */
  shows: string;
}
export const REF_ASPECTS = ['colour', 'type', 'composition', 'texture', 'detail', 'mood'] as const;
export type RefAspect = (typeof REF_ASPECTS)[number];
export function normalizeRefCards(v: unknown, offered: ReadonlyMap<string, Omit<RefCard, 'shows'>>): RefCard[] {
  const out: RefCard[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const r = o(x);
    const card = offered.get(s(r.id, 90));
    if (!card || out.some((c) => c.id === card.id)) continue;
    out.push({ ...card, shows: s(r.shows, 160) || 'what it does with its space and its letters' });
  }
  return out.slice(0, 4);
}

// ── composition studies: a few boxes on the sheet, drawn by code ──

export const STUDY_ROLES = ['title', 'text', 'image', 'mark', 'detail', 'field', 'line'] as const;
export type StudyRole = (typeof STUDY_ROLES)[number];
export interface StudyBox {
  role: StudyRole;
  /** position and size in percent of the sheet; rotation in degrees */
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}
export interface Study {
  name: string;
  note: string;
  boxes: StudyBox[];
}
function normalizeStudy(v: unknown): Study | null {
  const r = o(v);
  const name = s(r.name, 40);
  const boxes = (Array.isArray(r.boxes) ? r.boxes : [])
    .map((b) => {
      const q = o(b);
      const role = (STUDY_ROLES as readonly string[]).includes(q.role) ? (q.role as StudyRole) : null;
      const x = num(q.x, -20, 100, NaN);
      const y = num(q.y, -20, 100, NaN);
      const w = num(q.w, 1, 140, NaN);
      const h = num(q.h, 0.5, 140, NaN);
      if (!role || [x, y, w, h].some((n) => !Number.isFinite(n))) return null;
      return { role, x, y, w, h, r: Math.round(num(q.r, -90, 90, 0)) };
    })
    .filter((b): b is StudyBox => !!b)
    .slice(0, 12);
  if (!name || boxes.length < 2) return null;
  return { name, note: s(r.note, 160), boxes };
}
/** How differently two studies use the sheet (0: the same boxes, 1: nothing shared), by a coarse occupancy grid. */
export function studyDistance(a: Study, b: Study): number {
  const grid = (st: Study) => {
    const g = new Array(100).fill('');
    for (const bx of st.boxes) for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
      const cx = j * 10 + 5;
      const cy = i * 10 + 5;
      if (cx >= bx.x && cx <= bx.x + bx.w && cy >= bx.y && cy <= bx.y + bx.h) g[i * 10 + j] = bx.role;
    }
    return g;
  };
  const ga = grid(a);
  const gb = grid(b);
  let diff = 0;
  for (let i = 0; i < 100; i++) if (ga[i] !== gb[i]) diff++;
  return diff / 100;
}
/** Studies held to shape, with near-copies of one another removed (a study must show a real spatial difference). */
export function normalizeStudies(v: unknown): Study[] {
  const out: Study[] = [];
  for (const st of (Array.isArray(v) ? v : []).map(normalizeStudy)) if (st && out.every((x) => studyDistance(x, st) >= 0.18)) out.push(st);
  return out.slice(0, 4);
}

// ── graphic-language motifs and textures: kinds code can draw ──

export const MOTIF_KINDS = ['lines', 'arcs', 'concentric', 'grid', 'dots', 'waves', 'rays', 'contour', 'stripes', 'crosshatch', 'tessellation', 'scatter'] as const;
export type MotifKind = (typeof MOTIF_KINDS)[number];
export interface Motif {
  name: string;
  note: string;
  motif: MotifKind;
  density: number;
  angle: number;
}
export function normalizeMotifs(v: unknown): Motif[] {
  const out: Motif[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const r = o(x);
    const motif = (MOTIF_KINDS as readonly string[]).includes(r.motif) ? (r.motif as MotifKind) : null;
    const name = s(r.name, 40);
    if (!motif || !name || out.some((m) => m.motif === motif && Math.abs(m.density - num(r.density, 0, 1, 0.5)) < 0.15)) continue;
    out.push({ name, note: s(r.note, 160), motif, density: num(r.density, 0.05, 1, 0.5), angle: Math.round(num(r.angle, 0, 180, 0)) });
  }
  return out.slice(0, 4);
}

export const TEXTURE_KINDS = ['grain', 'paper', 'halftone', 'misregister', 'hatch', 'stipple', 'linen', 'smooth'] as const;
export type TextureKind = (typeof TEXTURE_KINDS)[number];
export interface Texture {
  name: string;
  note: string;
  kind: TextureKind;
  strength: number;
}
export function normalizeTextures(v: unknown): Texture[] {
  const out: Texture[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const r = o(x);
    const kind = (TEXTURE_KINDS as readonly string[]).includes(r.kind) ? (r.kind as TextureKind) : null;
    const name = s(r.name, 40);
    if (!kind || !name || out.some((t) => t.kind === kind)) continue;
    out.push({ name, note: s(r.note, 160), kind, strength: num(r.strength, 0, 1, 0.5) });
  }
  return out.slice(0, 4);
}

// ── on a design: its elements, and its artboards ──

export interface Detail {
  id: string;
  label: string;
}
export function normalizeDetails(v: unknown, offered: ReadonlyMap<string, string>): Detail[] {
  const out: Detail[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const id = s(o(x).id ?? x, 40);
    if (!offered.has(id) || out.some((d) => d.id === id)) continue;
    out.push({ id, label: s(o(x).label, 60) || offered.get(id)! });
  }
  return out.slice(0, 6);
}
export function normalizeCompare(v: unknown, offered: ReadonlyMap<string, string>): Detail[] {
  return normalizeDetails(v, offered).slice(0, 3);
}

/** How a module is placed: its room and what it sits beside (validated sizes only). */
export const MODULE_SIZES = ['s', 'm', 'l'] as const;
export type ModuleSize = (typeof MODULE_SIZES)[number];
export const sizeOf = (v: unknown, d: ModuleSize = 'm'): ModuleSize => ((MODULE_SIZES as readonly string[]).includes(v as string) ? (v as ModuleSize) : d);
