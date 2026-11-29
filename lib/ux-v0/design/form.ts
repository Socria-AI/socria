// lib/ux-v0/design/form.ts — the form of an artboard as drawn, counted by its frame, and said plainly.
//
// The frame's own script (frame.ts) counts what the sheet is made of: plain rectangles and how much of the sheet they
// cover, drawn forms (SVG shapes and paths), patterns, filters and masks, gradients and blend modes, small elements
// (the labels, rules and marks that finish a design), words set over drawn forms (layering), words over words, the
// type sizes used — and, from the document's own font set, whether each face it is set in really loaded.
//
// These are facts, not a verdict. A deliberately simple design shows few of them and can be exactly right. They are
// said to the look and to the creative director as signs to weigh against the brief: "most of the sheet is plain
// rectangles, nothing is layered, two type sizes" means something for a brief that asked for a richly detailed
// exhibition identity and nothing for one that asked for a calm notice. A face that did not load is a defect.

export interface Form {
  blocks: number;
  /** share of the sheet covered by plain rectangles (0–1) */
  blockArea: number;
  rounded: number;
  rotated: number;
  svg: number;
  paths: number;
  patterns: number;
  filters: number;
  masks: number;
  gradients: number;
  blends: number;
  small: number;
  layered: number;
  overlapText: number;
  sizes: number[];
  faces: { name: string; loaded: boolean }[];
}

const num = (v: unknown, max = 9999) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0);

/** The frame's count, held to shape (null when it sent none). */
export function normalizeForm(v: unknown): Form | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  return {
    blocks: num(r.blocks),
    blockArea: num(r.blockArea, 1),
    rounded: num(r.rounded),
    rotated: num(r.rotated),
    svg: num(r.svg),
    paths: num(r.paths),
    patterns: num(r.patterns),
    filters: num(r.filters),
    masks: num(r.masks),
    gradients: num(r.gradients),
    blends: num(r.blends),
    small: num(r.small),
    layered: num(r.layered),
    overlapText: num(r.overlapText),
    sizes: (Array.isArray(r.sizes) ? r.sizes : []).map((x) => num(x, 2000)).filter((x) => x > 0).slice(0, 12),
    faces: (Array.isArray(r.faces) ? r.faces : [])
      .filter((f): f is { name: string; loaded: unknown } => !!f && typeof (f as { name?: unknown }).name === 'string')
      .map((f) => ({ name: String(f.name).replace(/[^\w\s.-]/g, '').slice(0, 60), loaded: f.loaded === true }))
      .slice(0, 8),
  };
}

const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-\w+|-apple-system|times new roman|times|arial|helvetica)$/i;

/** Faces the design names that the frame did not load (drawn in a fallback). */
export const facesNotLoaded = (f: Form | null): string[] => (f ? f.faces.filter((x) => !x.loaded && !GENERIC.test(x.name)).map((x) => x.name) : []);

/** Signs that a design may be less developed than its brief asks (see the head of this file). */
export function developmentSigns(f: Form | null, texts = 0): string[] {
  if (!f) return [];
  const out: string[] = [];
  const drawn = f.svg + f.patterns + f.masks;
  const treated = f.gradients + f.filters + f.blends;
  if (f.blocks >= 3 && f.blockArea >= 0.45 && f.rotated === 0 && drawn < 3) out.push(`${f.blocks} plain rectangles cover ${Math.round(f.blockArea * 100)}% of the sheet, with no drawn form to answer them`);
  if (f.layered === 0 && f.overlapText === 0 && drawn === 0 && treated === 0) out.push('nothing is layered, drawn, textured or treated: the sheet is flat type on flat colour');
  if (texts >= 4 && f.sizes.length <= 2) out.push(`only ${f.sizes.length} type size${f.sizes.length === 1 ? '' : 's'} across ${texts} pieces of text`);
  if (f.small <= 1 && texts >= 3) out.push('no small supporting elements (labels, rules, marks, folios)');
  return out;
}

/** The form of the sheet in one line, for the look (facts to weigh, never instructions). */
export function formSaid(f: Form | null): string | null {
  if (!f) return null;
  const parts = [
    f.blocks ? `${f.blocks} plain rectangle${f.blocks > 1 ? 's' : ''} (${Math.round(f.blockArea * 100)}% of the sheet)` : 'no plain rectangles',
    f.svg ? `${f.svg} drawn SVG form${f.svg > 1 ? 's' : ''}` : 'no drawn SVG forms',
    f.layered ? `${f.layered} piece${f.layered > 1 ? 's' : ''} of text over drawn forms` : 'no layering of text over form',
    f.patterns + f.filters + f.masks + f.gradients + f.blends ? `treatments: ${[f.patterns && `${f.patterns} pattern`, f.filters && `${f.filters} filter`, f.masks && `${f.masks} mask/clip`, f.gradients && `${f.gradients} gradient`, f.blends && `${f.blends} blend`].filter(Boolean).join(', ')}` : 'no texture or treatment',
    `${f.small} small element${f.small === 1 ? '' : 's'}`,
    f.sizes.length ? `type sizes ${f.sizes.join('/')} px` : '',
    f.faces.length ? `faces drawn: ${f.faces.map((x) => `${x.name}${x.loaded ? '' : ' (NOT loaded: a fallback is drawn)'}`).join(', ')}` : '',
  ].filter(Boolean);
  return `form, measured: ${parts.join('; ')}`;
}
