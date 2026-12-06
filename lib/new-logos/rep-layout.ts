// lib/new-logos/rep-layout.ts — WHERE A REPRESENTATION'S ITEMS SIT, the first time they are seen.
//
// An item is placed once, beside what it belongs to, and then stays where it is (or where the person moves it):
// nothing already placed is ever moved to make room. Each kind has a side of its anchor it goes to, so a
// representation reads the same way every time: the people involved above the question; what is known to its left;
// possibilities stacked in a column to its right; the answer, open questions, caveats and any model below. An open
// question about a possibility sits by that possibility. A later question starts below what is there.
//
// A composed answer has no question on the canvas (the person's own words are never repeated back), so each turn's
// components are arranged around its LEAD: the visual it builds (a curve, a 3D view, a diagram, a comparison, a
// timeline, steps), else its answer, goal or decision. Beside a visual, what controls it sits at its left, what it
// measures and the relations behind it at its right, the few words below: one composition, not a column of cards.
//
// The positions are canvas layout (r:<item id>), saved with the rest of the canvas — presentation, never part of the
// representation itself. Pure: no I/O.

import { GAP, placeNear, withItem, type Box, type CanvasLayout } from './canvas';
import { itemById, otherEnd, type CandidateForm, type RepItem, type RepKind, type Representation } from './representation';

export const repRef = (id: string) => `r:${id}`;
export const isRepRef = (ref: string) => ref.startsWith('r:');

/** Widths by kind (plane units); heights follow the words. */
export const REP_WIDTH: Record<RepKind, number> = {
  question: 420,
  statement: 360,
  hypothesis: 250,
  observation: 280,
  entity: 160,
  unknown: 290,
  caveat: 320,
  assumption: 280,
  decision: 300,
  goal: 300,
  idea: 250,
  candidate: 200,
  metric: 200,
  timeline: 400,
  sequence: 360,
  document: 280,
  equation: 320,
  variable: 300,
  plot: 460,
  matrix: 460,
  diagram: 520,
  media: 360,
  space: 480,
};

/** A fair estimate of an item's drawn size before it is measured: its width, and its words wrapped at ~7px a character. */
/** Folded to its name, kept for inspection, or held back until asked for: a component takes a line, not its full room. */
export const FOLDED = { w: 220, h: 40 } as const;

export function estimateSize(it: RepItem): { w: number; h: number } {
  if (it.alloc?.attention) return { w: Math.min(REP_WIDTH[it.kind], FOLDED.w), h: FOLDED.h };
  const w = REP_WIDTH[it.kind];
  const lines = (text: string, fontW = 7.2, pad = 28) => Math.max(1, Math.ceil((text.length * fontW) / Math.max(60, w - pad)));
  switch (it.kind) {
    case 'question':
      return { w, h: 24 + lines(it.text, 9) * 26 };
    case 'entity':
      return { w, h: 40 };
    case 'metric':
      return { w, h: 84 };
    case 'timeline':
      return { w, h: 28 + it.events.length * 44 };
    case 'sequence':
      return { w, h: 36 + it.steps.reduce((n, s) => n + lines(s.text) * 20 + 10, 0) };
    case 'equation': {
      // a long relationship gets the width it needs to be read whole (never clipped)
      const d = it.prim.type === 'equation' ? it.prim.data : null;
      const chars = d ? d.name.length + d.expr.length + 3 : 0;
      return { w: Math.min(620, Math.max(w, Math.round(80 + chars * 9.5))), h: it.prim.h || 120 };
    }
    case 'variable':
      return { w, h: 92 };
    case 'plot':
      // axes of a fixed height, then the legend in two columns
      return { w, h: 300 + Math.ceil((it.prim.type === 'plot' ? it.prim.data.series.length : 1) / 2) * 28 };
    case 'diagram':
      return { w, h: it.prim.type === 'diagram' ? Math.max(160, ...it.prim.data.shapes.map((sh) => sh.y + sh.h + 24)) + 28 : 260 };
    case 'media':
      return { w, h: 280 };
    case 'space':
      // the view, then a line of what it measures
      return { w, h: 400 };
    case 'matrix':
      return { w, h: 64 + (it.prim.type === 'table' ? it.prim.data.rows.length : 3) * 30 };
    case 'unknown':
      return { w, h: 26 + lines(it.text) * 20 + (it.answer ? lines(it.answer) * 20 + 8 : 0) };
    case 'candidate': {
      // set in type by what it is: a name is a word, a line a line, a concept a short title
      const cw = CANDIDATE_WIDTH[it.form];
      const cl = (fontW: number) => Math.max(1, Math.ceil((it.text.length * fontW) / Math.max(60, cw - 24)));
      return it.form === 'name' || it.form === 'term' ? { w: cw, h: 30 + cl(14) * 30 } : it.form === 'phrase' ? { w: cw, h: 18 + cl(9) * 25 } : { w: cw, h: 22 + cl(7.6) * 21 };
    }
    default:
      return { w, h: 26 + lines(it.text) * 21 };
  }
}

/** A candidate's width by what it is. */
export const CANDIDATE_WIDTH: Record<CandidateForm, number> = { name: 200, term: 220, phrase: 300, concept: 280, narrative: 300, solution: 280 };

type Side = 'right' | 'left' | 'below' | 'above';
const SIDES: Record<RepKind, Side[]> = {
  question: ['below', 'right'],
  statement: ['below', 'right'],
  hypothesis: ['right', 'below'],
  observation: ['left', 'below'],
  entity: ['above', 'left'],
  unknown: ['below', 'right'],
  caveat: ['below', 'left'],
  assumption: ['left', 'below'],
  decision: ['below', 'right'],
  goal: ['above', 'right'],
  idea: ['right', 'below'],
  candidate: ['right', 'below'],
  metric: ['right', 'below'],
  timeline: ['below', 'right'],
  sequence: ['below', 'right'],
  document: ['left', 'below'],
  equation: ['below', 'right'],
  variable: ['below', 'left'],
  plot: ['below', 'right'],
  matrix: ['below', 'right'],
  diagram: ['below', 'right'],
  media: ['left', 'below'],
  space: ['below', 'right'],
};

/** The kinds a turn's composition is arranged around, in order of preference. */
const VISUAL_LEADS: RepKind[] = ['plot', 'space', 'diagram', 'matrix', 'timeline', 'sequence'];
/** Sides of a visual each kind takes: controls at its left, what it measures at its right, words below. */
const SIDES_BY_VISUAL: Partial<Record<RepKind, Side[]>> = {
  variable: ['left', 'below'],
  equation: ['right', 'below'],
  metric: ['right', 'below'],
  statement: ['below', 'right'],
  assumption: ['below', 'left'],
  caveat: ['below', 'left'],
  unknown: ['below', 'right'],
  hypothesis: ['right', 'below'],
  observation: ['left', 'below'],
  entity: ['above', 'left'],
};

/** What a batch of new components is arranged around: the visual it builds, else its answer, goal or decision. */
export function leadOf(items: readonly RepItem[]): RepItem | null {
  for (const k of VISUAL_LEADS) {
    const v = items.find((i) => i.kind === k);
    if (v) return v;
  }
  return items.find((i) => i.kind === 'statement' && i.role === 'answer') ?? items.find((i) => i.kind === 'goal' || i.kind === 'decision') ?? items[0] ?? null;
}

/** Places on one side of an anchor, in reading order: a column to the right or left, rows below or above. */
function* spotsBeside(a: Box, s: { w: number; h: number }, side: Side): Generator<{ x: number; y: number }> {
  const g = GAP;
  if (side === 'right') for (let c = 0; c < 3; c++) for (let r = 0; r < 10; r++) yield { x: a.x + a.w + g * 1.5 + c * (s.w + g), y: a.y + r * (s.h + g / 2) };
  if (side === 'left') for (let c = 0; c < 3; c++) for (let r = 0; r < 10; r++) yield { x: a.x - s.w - g * 1.5 - c * (s.w + g), y: a.y + r * (s.h + g / 2) };
  if (side === 'below') for (let r = 0; r < 10; r++) for (let c = 0; c < 4; c++) yield { x: a.x + c * (s.w + g / 2), y: a.y + a.h + g + r * (s.h + g / 2) };
  if (side === 'above') for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) yield { x: a.x + c * (s.w + g / 2), y: a.y - s.h - g - r * (s.h + g / 2) };
}

/**
 * What a new item belongs beside: the item the assistant named; for an open question or a piece of evidence, the
 * possibility it bears on; otherwise the question it is connected to, or the latest question; otherwise anything it
 * is connected to. Only items already placed count.
 */
export function anchorFor(rep: Representation, id: string, near: ReadonlyMap<string, string>, placed: (id: string) => boolean): string | null {
  const it = itemById(rep, id);
  if (!it) return null;
  const n = near.get(id);
  if (n && n !== id && placed(n)) return n;
  // a direction sits with what it grew from: the idea it was derived from, or the goal it is part of
  const parent = rep.relations.find((r) => r.from === id && (r.kind === 'derives' || r.kind === 'part_of') && placed(r.to));
  if (parent) return parent.to;
  const linked = rep.relations.filter((r) => r.from === id || r.to === id).map((r) => otherEnd(r, id)).filter(placed);
  const kindOf = (x: string) => itemById(rep, x)?.kind;
  if (it.kind === 'unknown' || it.kind === 'observation') {
    const h = linked.find((x) => kindOf(x) === 'hypothesis');
    if (h && it.kind === 'unknown') return h;
  }
  const q = linked.find((x) => kindOf(x) === 'question');
  if (q) return q;
  const qs = rep.items.filter((i) => i.kind === 'question' && i.id !== id && placed(i.id));
  if (qs.length && it.kind !== 'question') return qs[qs.length - 1].id;
  return linked[0] ?? (qs.length ? qs[qs.length - 1].id : null);
}

/** Whether an idea is a creative direction: candidates are part of it. */
export const isDirection = (rep: Representation, id: string) => rep.relations.some((r) => r.to === id && r.kind === 'part_of' && itemById(rep, r.from)?.kind === 'candidate');

/**
 * A creative collection is laid out as columns, one per direction: the directions side by side beneath what they serve
 * (the objective, read as the collection's heading), each direction's candidates beneath it, the newest at the bottom. A variation, blend or
 * refinement goes in a lane to the right of the collection, level with what it grew from. Nothing placed is moved.
 */
function collectionSpot(
  rep: Representation,
  it: RepItem,
  layout: CanvasLayout,
  size: { w: number; h: number },
  sizeOf: (ref: string) => { w: number; h: number },
  free: (b: Box) => boolean,
  placed: (id: string) => boolean
): { x: number; y: number } | null {
  const boxOf = (id: string): Box | null => {
    const at = layout.items[repRef(id)];
    return at ? { x: at.x, y: at.y, ...sizeOf(repRef(id)) } : null;
  };
  const down = (x: number, y: number) => {
    for (let k = 0; k < 60; k++) {
      const p = { x, y: y + k * (GAP / 2) };
      if (free({ ...p, ...size })) return p;
    }
    return null;
  };
  const members = (dir: string) => rep.relations.filter((r) => r.to === dir && r.kind === 'part_of' && placed(r.from) && itemById(rep, r.from)?.kind === 'candidate').map((r) => r.from);
  const collection = () => rep.items.filter((i) => placed(i.id) && (i.kind === 'candidate' || (i.kind === 'idea' && isDirection(rep, i.id))));
  const rightEdge = (ids: string[]) => Math.max(...ids.map((id) => boxOf(id)).filter((b): b is Box => !!b).map((b) => b.x + b.w));
  if (it.kind === 'candidate') {
    const dir = rep.relations.find((r) => r.from === it.id && r.kind === 'part_of' && placed(r.to) && itemById(rep, r.to)?.kind === 'idea')?.to;
    if (dir) {
      const d = boxOf(dir)!;
      const bottom = Math.max(d.y + d.h, ...members(dir).map((m) => boxOf(m)).filter((b): b is Box => !!b).map((b) => b.y + b.h));
      return down(d.x, bottom + GAP / 2);
    }
    const parents = rep.relations.filter((r) => r.from === it.id && r.kind === 'derives' && placed(r.to) && itemById(rep, r.to)?.kind === 'candidate').map((r) => r.to);
    if (parents.length) {
      const ys = parents.map((p) => boxOf(p)!.y);
      const all = collection().map((i) => i.id);
      return down(Math.round(rightEdge(all) + GAP * 1.5), Math.min(...ys));
    }
    return null;
  }
  if (it.kind === 'idea' && isDirection(rep, it.id)) {
    const goal = rep.relations.find((r) => r.from === it.id && r.kind === 'part_of' && placed(r.to))?.to;
    const siblings = rep.items.filter((i) => i.kind === 'idea' && i.id !== it.id && placed(i.id) && isDirection(rep, i.id) && (!goal || rep.relations.some((r) => r.from === i.id && r.kind === 'part_of' && r.to === goal))).map((i) => i.id);
    if (siblings.length) {
      const top = Math.min(...siblings.map((id) => boxOf(id)!.y));
      return down(Math.round(rightEdge([...siblings, ...siblings.flatMap(members)]) + GAP * 1.5), top);
    }
    if (goal) {
      // the objective reads as the collection's heading; the directions run beneath it, left to right
      const g = boxOf(goal)!;
      return down(g.x, Math.round(g.y + g.h + GAP * 1.5));
    }
    return null;
  }
  return null;
}

/**
 * Places for the items in `ids` that have none, in the representation's order, each beside its anchor on its kind's
 * side, never over anything already on the canvas (of any kind). Deterministic: the same inputs give the same places.
 */
export function placeRep(
  layout: CanvasLayout,
  rep: Representation,
  ids: readonly string[],
  near: readonly [string, string][],
  sizeOf: (ref: string) => { w: number; h: number },
  origin: { x: number; y: number } = { x: 0, y: 0 }
): CanvasLayout {
  let next = layout;
  const want = new Set(ids);
  const nearMap = new Map(near);
  const boxes: Box[] = Object.entries(layout.items).map(([ref, it]) => ({ x: it.x, y: it.y, ...sizeOf(ref) }));
  const free = (b: Box) => !boxes.some((o) => b.x < o.x + o.w + GAP / 2 && o.x < b.x + b.w + GAP / 2 && b.y < o.y + o.h + GAP / 2 && o.y < b.y + b.h + GAP / 2);
  const placed = (id: string) => !!next.items[repRef(id)];
  // the turn's lead first; what has nothing else to sit beside is arranged around it
  const batch = rep.items.filter((it) => want.has(it.id) && !placed(it.id));
  const lead = leadOf(batch);
  const order = lead ? [lead, ...batch.filter((it) => it !== lead)] : batch;
  for (const it of order) {
    if (placed(it.id)) continue;
    const ref = repRef(it.id);
    const size = sizeOf(ref);
    let spot: { x: number; y: number } | null = collectionSpot(rep, it, next, size, sizeOf, free, placed);
    const anchor = spot ? null : anchorFor(rep, it.id, nearMap, placed) ?? (lead && lead !== it && placed(lead.id) ? lead.id : null);
    if (spot) {
      // a creative collection's place: a direction's column, or the lane beside what a variation grew from
    } else if (anchor) {
      const at = next.items[repRef(anchor)];
      const a = { x: at.x, y: at.y, ...sizeOf(repRef(anchor)) };
      const anchorKind = itemById(rep, anchor)?.kind;
      const sides = (anchorKind && VISUAL_LEADS.includes(anchorKind) ? SIDES_BY_VISUAL[it.kind] : undefined) ?? SIDES[it.kind];
      for (const side of sides) {
        for (const p of spotsBeside(a, size, side))
          if (free({ ...p, ...size })) {
            spot = p;
            break;
          }
        if (spot) break;
      }
      if (!spot) spot = placeNear(next, { x: a.x + a.w + GAP, y: a.y }, size, sizeOf);
    } else if (!boxes.length) {
      spot = origin;
    } else {
      // a new beginning: below everything there is, at its left edge
      const minX = Math.min(...boxes.map((b) => b.x));
      const maxY = Math.max(...boxes.map((b) => b.y + b.h));
      spot = placeNear(next, { x: minX, y: maxY + GAP * 2 }, size, sizeOf);
    }
    const b = { x: Math.round(spot.x), y: Math.round(spot.y), ...size };
    boxes.push(b);
    next = withItem(next, ref, { x: b.x, y: b.y });
  }
  return next;
}
