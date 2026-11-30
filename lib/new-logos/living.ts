// lib/new-logos/living.ts — THE LIVING CANVAS, ITS PURE CORE: preferences, motion, instruments, propagation, snapping.
//
// Everything here is arithmetic and choice, with no rendering, so it can be tested and so the canvas, the instruments
// and the Omnibox share one answer:
//   - preferences a person sets for their own device (motion, sound, background, snapping, how loud connections are);
//   - the motion level: the person's choice, or the system's reduced-motion setting when they have not chosen;
//   - how a dragged number moves (sensitivity, a modifier for fine or coarse, the variable's range and step);
//   - which instrument suits a variable (a dial for an angle, a switch for a yes-or-no, a scrubber for time…), always
//     overridable, and never a novelty where a plain number or slider is the practical thing;
//   - the angle of a dial and the value it means;
//   - the order a change spreads through the model (for the ripple that shows it);
//   - where a dragged box snaps, and the guides that say why.
// An instrument is a view of a variable, never a second source of truth: every function here maps to or from the one
// value the variable holds.
//
// Pure: no I/O.

import type { Variable } from './primitives';

// ── preferences ─────────────────────────────────────────────────────

export type MotionPref = 'system' | 'full' | 'subtle' | 'reduced';
export type MotionLevel = 'full' | 'subtle' | 'reduced';
export const BACKGROUNDS = ['dots', 'blank', 'grid', 'graph', 'iso', 'paper'] as const;
export type Background = (typeof BACKGROUNDS)[number];
export const BACKGROUND_WORD: Record<Background, string> = { dots: 'Subtle dots', blank: 'Blank', grid: 'Fine grid', graph: 'Graph paper', iso: 'Isometric grid', paper: 'Paper' };

export interface CanvasPrefs {
  motion: MotionPref;
  /** sounds for snapping and connecting: off unless the person turns them on */
  sound: boolean;
  background: Background;
  /** alignment and connection snapping while dragging (Alt held turns it off for that drag) */
  snapping: boolean;
  /** connections drawn faintly until something they join is selected or pointed at, or always */
  relations: 'quiet' | 'all';
  /** the navigation dock at the left edge: shown, or hidden for an uninterrupted canvas (immersive) */
  dock: boolean;
}
export const DEFAULT_PREFS: CanvasPrefs = { motion: 'system', sound: false, background: 'dots', snapping: true, relations: 'quiet', dock: true };

export function sanitizePrefs(raw: unknown): CanvasPrefs {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    motion: (['system', 'full', 'subtle', 'reduced'] as const).find((m) => m === o.motion) ?? DEFAULT_PREFS.motion,
    sound: o.sound === true,
    background: BACKGROUNDS.find((b) => b === o.background) ?? DEFAULT_PREFS.background,
    snapping: o.snapping !== false,
    relations: o.relations === 'all' ? 'all' : 'quiet',
    dock: o.dock !== false,
  };
}

/** The motion the canvas uses: the person's choice, or reduced when the system asks for it and they have not chosen. */
export const motionLevel = (pref: MotionPref, systemReduced: boolean): MotionLevel => (pref === 'system' ? (systemReduced ? 'reduced' : 'full') : pref);

/** Durations (ms) for each level. Reduced keeps feedback immediate: nothing waits on an animation. */
export const MOTION: Record<MotionLevel, { fast: number; medium: number; slow: number; ripple: number; scale: number }> = {
  full: { fast: 120, medium: 220, slow: 420, ripple: 70, scale: 1 },
  subtle: { fast: 90, medium: 150, slow: 240, ripple: 40, scale: 0.5 },
  reduced: { fast: 0, medium: 0, slow: 0, ripple: 0, scale: 0 },
};

// ── numbers moved by hand ───────────────────────────────────────────

export interface Range {
  min: number;
  max: number;
  step: number;
}
export interface Mods {
  /** a tenth of the usual change (Shift) */
  fine?: boolean;
  /** ten times the usual change (Alt / Option) */
  coarse?: boolean;
}

/** The step a variable moves by: its own, else a hundredth of its range rounded to a tidy number. */
export function stepOf(r: Range): number {
  if (r.step > 0) return r.step;
  const span = Math.abs(r.max - r.min) || 1;
  const raw = span / 100;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? p;
}

/** A value rounded to its step (from the minimum), with the floating-point dust removed. */
export function snapToStep(value: number, r: Range): number {
  const s = stepOf(r);
  const base = Number.isFinite(r.min) ? r.min : 0;
  const snapped = base + Math.round((value - base) / s) * s;
  const decimals = Math.max(0, -Math.floor(Math.log10(s)) + 1);
  return Number(snapped.toFixed(Math.min(12, decimals)));
}

export const clampTo = (value: number, r: Range) => Math.max(r.min, Math.min(r.max, value));

/**
 * Where a number goes when dragged `dx` pixels from where the drag began. By default one step for every few pixels
 * (and the whole range in about 300 pixels when the range is wide); Shift for a tenth, Alt for ten times; always
 * snapped to the step (a tenth of it when fine) and kept within the range.
 */
export function scrubTo(start: number, dx: number, r: Range, mods: Mods = {}, sensitivity = 1): number {
  const s = stepOf(r);
  const span = Math.abs(r.max - r.min);
  const perPx = Math.max(s / 3, span / 300) * sensitivity * (mods.fine ? 0.1 : 1) * (mods.coarse ? 10 : 1);
  const raw = start + dx * perPx;
  const fineStep = mods.fine ? s / 10 : s;
  return clampTo(snapToStep(raw, { ...r, step: fineStep }), r);
}

/** A keyboard nudge: one step (a tenth with Shift, ten with Alt or Page Up/Down), kept within the range. */
export function nudge(value: number, direction: 1 | -1, r: Range, mods: Mods = {}): number {
  const s = stepOf(r) * (mods.fine ? 0.1 : 1) * (mods.coarse ? 10 : 1);
  return clampTo(snapToStep(value + direction * s, { ...r, step: mods.fine ? stepOf(r) / 10 : stepOf(r) }), r);
}

// ── which instrument suits a variable ───────────────────────────────

export const INSTRUMENTS = ['scrub', 'dial', 'lever', 'switch', 'time', 'number', 'choice', 'pad', 'vector'] as const;
export type Instrument = (typeof INSTRUMENTS)[number];
export const INSTRUMENT_WORD: Record<Instrument, string> = {
  scrub: 'a number to drag',
  dial: 'a dial',
  lever: 'a slider',
  switch: 'a switch',
  time: 'a time scrubber',
  number: 'a number to type',
  choice: 'choices',
  pad: 'a coordinate pad',
  vector: 'a vector to drag',
};

const ANGLE_UNIT = /^(?:°|deg|degrees?|rad|radians?)$/i;
const ANGLE_NAME = /^(?:theta\d*|phi\d*|alpha\d*|beta\d*|angle\w*|phase\w*|heading|bearing|direction|rot\w*)$/i;
const TIME_NAME = /^(?:t|t\d|time|step|tau|frame|elapsed)$/i;

/**
 * The instrument a variable is shown with when nobody has chosen one: a switch for yes-or-no; a dial for an angle or
 * a phase; a time scrubber (with play) for time and for the step of a trace; otherwise a number to drag, which takes
 * least room and works at any precision. A slider is kept wherever one was chosen.
 */
export function instrumentFor(v: Pick<Variable, 'name' | 'kind' | 'unit' | 'label' | 'min' | 'max' | 'step'>): Instrument {
  if (v.kind === 'boolean') return 'switch';
  const unit = (v.unit ?? '').trim();
  const words = `${v.label ?? ''}`.toLowerCase();
  if (ANGLE_UNIT.test(unit) || ANGLE_NAME.test(v.name) || /\b(?:angle|phase|direction|heading)\b/.test(words)) return 'dial';
  if (TIME_NAME.test(v.name) || /\b(?:time|step)\b/.test(words) || unit === 's' && /\btime\b|since/.test(words)) return 'time';
  return 'scrub';
}

/** The instruments that can show a variable (the person may switch between them). */
export function instrumentsFor(v: Pick<Variable, 'kind'>): Instrument[] {
  return v.kind === 'boolean' ? ['switch', 'number'] : ['scrub', 'dial', 'lever', 'time', 'number'];
}

/** The words a person uses for an instrument, read back ("a dial", "knob", "slider"…). */
export function instrumentNamed(words: string): Instrument | null {
  const w = words.toLowerCase();
  if (/\b(?:dial|knob|rotary)\b/.test(w)) return 'dial';
  if (/\b(?:slider|lever|fader)\b/.test(w)) return 'lever';
  if (/\b(?:switch|toggle)\b/.test(w)) return 'switch';
  if (/\b(?:time ?scrubber|scrubber|timeline|play(?:back)?)\b/.test(w)) return 'time';
  if (/\b(?:typed?|text ?box|input|field)\b/.test(w)) return 'number';
  if (/\b(?:pad|xy|coordinate)\b/.test(w)) return 'pad';
  if (/\b(?:vector|arrow)\b/.test(w)) return 'vector';
  if (/\b(?:scrub|drag|adjustable|draggable)\b/.test(w)) return 'scrub';
  return null;
}

// ── a dial ──────────────────────────────────────────────────────────

/** The dial's sweep: a full turn for an angle in degrees over 360 (or radians over 2π); otherwise 270° from −135°. */
export function dialSweep(r: Range, unit?: string): { start: number; sweep: number; wraps: boolean } {
  const full = (/^(?:°|deg|degrees?)$/i.test(unit ?? '') && Math.abs(r.max - r.min - 360) < 1e-9) || (/^rad/i.test(unit ?? '') && Math.abs(r.max - r.min - 2 * Math.PI) < 1e-6);
  return full ? { start: -90, sweep: 360, wraps: true } : { start: -225, sweep: 270, wraps: false };
}

/** The pointer's angle on the dial (degrees, 0 at three o'clock, clockwise as screens draw) to a value. */
export function dialValue(pointerDeg: number, r: Range, unit?: string): number {
  const { start, sweep, wraps } = dialSweep(r, unit);
  let rel = (((pointerDeg - start) % 360) + 360) % 360;
  if (!wraps && rel > sweep) rel = rel - sweep > (360 - sweep) / 2 ? 0 : sweep;
  return clampTo(snapToStep(r.min + (rel / sweep) * (r.max - r.min), r), r);
}
/** A value to the angle its mark is drawn at (degrees, as screens draw). */
export function dialAngle(value: number, r: Range, unit?: string): number {
  const { start, sweep } = dialSweep(r, unit);
  const f = (clampTo(value, r) - r.min) / ((r.max - r.min) || 1);
  return start + f * sweep;
}

// ── a change spreading through the model ────────────────────────────

/**
 * How far each thing is from where a change began, following what computes from what (a breadth-first walk of the
 * model's links): 0 for where it began, 1 for what reads it directly, and so on. What the change cannot reach is not
 * in the map, so only what it truly affects is shown as changing.
 */
export function rippleOrder(links: readonly { from: string; to: string }[], starts: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  const next = new Map<string, string[]>();
  for (const l of links) (next.get(l.from) ?? next.set(l.from, []).get(l.from)!).push(l.to);
  let frontier = [...new Set(starts)];
  frontier.forEach((s) => out.set(s, 0));
  for (let d = 1; frontier.length && d < 64; d++) {
    const nf: string[] = [];
    for (const f of frontier)
      for (const t of next.get(f) ?? [])
        if (!out.has(t)) {
          out.set(t, d);
          nf.push(t);
        }
    frontier = nf;
  }
  return out;
}

/** The links a change travels along (for the brief trace on the canvas): those between two things it reaches, in order. */
export function rippleEdges(links: readonly { from: string; to: string }[], order: Map<string, number>): { from: string; to: string; at: number }[] {
  return links.filter((l) => order.has(l.from) && order.has(l.to) && order.get(l.to)! === order.get(l.from)! + 1).map((l) => ({ ...l, at: order.get(l.from)! }));
}

// ── where a dragged box snaps ───────────────────────────────────────

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Guide {
  axis: 'x' | 'y';
  /** the plane coordinate the guide runs along */
  at: number;
  from: number;
  to: number;
}

/**
 * Snap a box being dragged to the edges and centres of the others nearby (within `threshold` plane units), on each
 * axis separately, and say which guides it lined up with. Nothing snaps when it is turned off; the nearest candidate
 * wins, and a box never jumps further than the threshold.
 */
export function snapBox(box: Rect, others: readonly Rect[], threshold = 6): { x: number; y: number; guides: Guide[] } {
  const xs = (b: Rect) => [b.x, b.x + b.w / 2, b.x + b.w];
  const ys = (b: Rect) => [b.y, b.y + b.h / 2, b.y + b.h];
  let best: { d: number; to: number; from: number; o: Rect } | null = null;
  let bestY: { d: number; to: number; from: number; o: Rect } | null = null;
  for (const o of others) {
    for (const a of xs(box))
      for (const b of xs(o)) {
        const d = Math.abs(a - b);
        if (d <= threshold && (!best || d < best.d)) best = { d, to: b, from: a, o };
      }
    for (const a of ys(box))
      for (const b of ys(o)) {
        const d = Math.abs(a - b);
        if (d <= threshold && (!bestY || d < bestY.d)) bestY = { d, to: b, from: a, o };
      }
  }
  const x = best ? box.x + (best.to - best.from) : box.x;
  const y = bestY ? box.y + (bestY.to - bestY.from) : box.y;
  const guides: Guide[] = [];
  if (best) guides.push({ axis: 'x', at: best.to, from: Math.min(y, best.o.y), to: Math.max(y + box.h, best.o.y + best.o.h) });
  if (bestY) guides.push({ axis: 'y', at: bestY.to, from: Math.min(x, bestY.o.x), to: Math.max(x + box.w, bestY.o.x + bestY.o.w) });
  return { x, y, guides };
}

/** The box (if any) a point lies over, nearest the top of the list first (what is drawn last is on top). */
export function boxAt(pt: { x: number; y: number }, boxes: readonly (Rect & { ref: string })[]): string | null {
  for (let k = boxes.length - 1; k >= 0; k--) {
    const b = boxes[k];
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) return b.ref;
  }
  return null;
}

// ── a connection, drawn ─────────────────────────────────────────────

/**
 * A connection as a gentle curve rather than a straight rule: bowed a little to one side (alternating by `lane`, so two
 * connections between the same neighbours do not lie on one another), and straight when the ends are close.
 */
export function curvePath(c: { x1: number; y1: number; x2: number; y2: number }, lane = 0): { d: string; mx: number; my: number } {
  const dx = c.x2 - c.x1, dy = c.y2 - c.y1;
  const len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(60, len * 0.12) * (lane % 2 ? -1 : 1) * (1 + Math.floor(lane / 2) * 0.6);
  const nx = -dy / len, ny = dx / len;
  const cx = (c.x1 + c.x2) / 2 + nx * bow, cy = (c.y1 + c.y2) / 2 + ny * bow;
  // the curve's midpoint (for its words): a quadratic at t = 1/2
  const mx = 0.25 * c.x1 + 0.5 * cx + 0.25 * c.x2, my = 0.25 * c.y1 + 0.5 * cy + 0.25 * c.y2;
  return { d: `M${c.x1.toFixed(1)} ${c.y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${c.x2.toFixed(1)} ${c.y2.toFixed(1)}`, mx, my };
}
