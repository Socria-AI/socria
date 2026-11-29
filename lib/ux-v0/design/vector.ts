// lib/ux-v0/design/vector.ts — vector editing of the inline SVG on an artboard: nodes and handles, booleans, shapes,
// offsets and masks.
//
// An artboard is HTML, and its drawings are inline <svg> elements whose <path>s carry SVG path data. To edit one the
// way a designer expects (drag a node, pull a handle, add a node on a curve, join two shapes or cut one out of
// another, put a new shape in, mask a picture with one), the path data is read into anchors and handles, changed, and
// written back as compact path data. The geometry is not new: the older Graphics engine already reads every path
// command, arcs included (lib/ux-v0/graphics/vectorops.ts), edits nodes, draws some sixty parametric shapes, and runs
// booleans and offsets through polygon-clipping (lib/ux-v0/graphics/geometry.ts). This module puts that engine to work
// on artboard HTML, in the plain { x, y } form the canvas overlay uses.
//
// A boolean comes back as curves, not as a polygon. polygon-clipping works on polygons, so both shapes are flattened
// finely and every point remembers which curve of which shape it came from, and where on that curve. Each run of the
// result that follows one source curve is then replaced by that curve's own piece, cut out exactly (de Casteljau): a
// circle joined to a square comes back as arcs and straight sides with a node where they meet, editable like anything
// drawn by hand. Both fill rules are honoured (non-zero, SVG's default, and even-odd). An offset has no source curves
// to go back to, so it, and the rare boolean ring that cannot be traced, is smoothed by fitting cubic curves to the
// polygon (Schneider's method), its sharp corners kept sharp.
//
// The HTML is changed as little as it can be. The parser passed in (the browser's DOMParser; jsdom under test) finds
// the elements; then only the attributes that change are rewritten in the original text, so every other element stays
// byte for byte as it was. The edited text is checked against the same edit made on the parsed document, and when the
// two disagree (markup too unusual to edit as text) the parsed document is written out instead, as a hand edit is
// (elements.ts).

import type { MultiPolygon } from 'polygon-clipping';
import {
  PRIMITIVE_BY_KIND,
  flatten,
  insertNode as splitSegment,
  moveNodePart,
  normalizePrim,
  offsetRings,
  pathD,
  pcOp,
  primPath,
  regionOf,
  removeNode,
  setSmooth,
  simplifyPoints,
  type BNode,
  type BezierPath,
  type P2,
  type Subpath,
} from '../graphics/geometry';
import { IDENTITY, invert, mul, parseD, parseTransform, transformPath, type Mat } from '../graphics/vectorops';
import { clipPolygon } from '../shape';
import type { Parse } from './elements';

// ── the path the canvas edits ──

export interface VNode {
  x: number;
  y: number;
  /** the handle before the node (absolute), or none */
  in: { x: number; y: number } | null;
  /** the handle after the node (absolute), or none */
  out: { x: number; y: number } | null;
  /** a smooth node keeps its two handles in one line */
  smooth: boolean;
}
export interface VSubpath {
  nodes: VNode[];
  closed: boolean;
}
export interface VPath {
  subpaths: VSubpath[];
}
export type BoolOp = 'union' | 'subtract' | 'intersect' | 'exclude';
export type FillRule = 'nonzero' | 'evenodd';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const onAnchor = (q: P2 | undefined, x: number, y: number) => !!q && Math.abs(q[0] - x) < 1e-6 && Math.abs(q[1] - y) < 1e-6;

function toBez(p: VPath): BezierPath {
  return {
    subpaths: p.subpaths.map((s) => ({
      closed: s.closed,
      nodes: s.nodes.map((n) => {
        const o: BNode = { x: n.x, y: n.y };
        if (n.in) o.in = [n.in.x, n.in.y];
        if (n.out) o.out = [n.out.x, n.out.y];
        if (n.smooth) o.smooth = true;
        return o;
      }),
    })),
  };
}

/** The engine's path in the canvas's form, tidied the same way every time: a handle lying on its node is no handle,
 * and the ends of an open subpath have no handle pointing off the line (nothing would draw it). */
function fromBez(b: BezierPath): VPath {
  const subpaths: VSubpath[] = [];
  for (const s of b.subpaths) {
    if (!s.nodes.length) continue;
    const last = s.nodes.length - 1;
    const nodes = s.nodes.map((n, i): VNode => {
      const inn = n.in && (s.closed || i > 0) && !onAnchor(n.in, n.x, n.y) ? { x: n.in[0], y: n.in[1] } : null;
      const out = n.out && (s.closed || i < last) && !onAnchor(n.out, n.x, n.y) ? { x: n.out[0], y: n.out[1] } : null;
      return { x: n.x, y: n.y, in: inn, out, smooth: !!n.smooth };
    });
    subpaths.push({ closed: s.closed, nodes });
  }
  return { subpaths };
}

const subOf = (s: VSubpath): Subpath => toBez({ subpaths: [s] }).subpaths[0];
function withSub(p: VPath, s: number, sub: Subpath): VPath {
  const next = fromBez({ subpaths: [sub] }).subpaths[0] ?? { closed: sub.closed, nodes: [] };
  return { subpaths: p.subpaths.map((q, k) => (k === s ? next : q)) };
}

/** The engine's parseD, with numbers written in exponent form (1e-3) spelled out first: parseD reads their 'e' as a
 * command and gives up on the whole path. */
function parseData(d: unknown): BezierPath | null {
  if (typeof d !== 'string') return null;
  const spell = (v: number) => (Number.isFinite(v) && Math.abs(v) < 1e15 ? v.toFixed(9).replace(/\.?0+$/, '') : '0');
  return parseD(/\d[eE][-+]?\d/.test(d) ? d.replace(/[-+]?(?:\d+\.?\d*|\.\d+)[eE][-+]?\d+/g, (m) => ` ${spell(Number(m))} `) : d);
}

/** SVG path data read into nodes and handles: every command, absolute and relative (arcs become cubic curves), at
 * the engine's precision (three decimals). Data that cannot be read gives an empty path. */
export function readPath(d: string): VPath {
  const b = parseData(d);
  return b ? fromBez(b) : { subpaths: [] };
}

/** The path as compact SVG data (M, L, C and Z, absolute), at `precision` decimals (2 unless asked). */
export function writePath(p: VPath, precision = 2): string {
  return dOf(toBez(p), precision);
}

const fmt = (v: number, pr: number) => {
  const s = v.toFixed(pr).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
};

/** geometry's pathD, made compact: a straight closing side is left to Z, no space before a minus. pathD writes two
 * decimals; another precision is had by scaling the numbers before and after. */
function dOf(b: BezierPath, precision = 2): string {
  const pr = Number.isFinite(precision) ? clamp(Math.round(precision), 0, 6) : 2;
  const k = 10 ** (pr - 2);
  const sc = (q: P2 | undefined): P2 | undefined => (q ? [q[0] * k, q[1] * k] : undefined);
  let d = b.subpaths
    .map((s) => {
      const nodes = k === 1 ? s.nodes : s.nodes.map((n) => ({ ...n, x: n.x * k, y: n.y * k, in: sc(n.in), out: sc(n.out) }));
      const one = pathD({ subpaths: [{ closed: s.closed, nodes }] });
      return s.closed ? one.replace(/L[^A-Za-z]*Z$/, 'Z') : one;
    })
    .join('');
  if (k !== 1) d = d.replace(/-?\d+(?:\.\d+)?/g, (m) => fmt(Number(m) / k, pr));
  return d.replace(/ -/g, '-');
}

// ── editing nodes ──

/** Node i of subpath s moved by (dx, dy), its handles with it. */
export function moveNode(p: VPath, s: number, i: number, dx: number, dy: number): VPath {
  const sub = p.subpaths[s];
  const nd = sub?.nodes[i];
  if (!nd || !Number.isFinite(dx) || !Number.isFinite(dy)) return p;
  return withSub(p, s, moveNodePart(subOf(sub), i, 'anchor', nd.x + dx, nd.y + dy));
}

/**
 * A handle of node i moved to (x, y). On a smooth node the opposite handle turns with it, staying in one line and
 * keeping its own length; with `mirror` it also takes the same length (the two handles are then exact mirrors). On a
 * corner node only this handle moves. A handle put back on its node is retracted. The ends of an open subpath have
 * no handle pointing off the line (nothing would draw it): moving one changes nothing.
 */
export function moveHandle(p: VPath, s: number, i: number, which: 'in' | 'out', x: number, y: number, mirror = false): VPath {
  const sub = p.subpaths[s];
  const nd = sub?.nodes[i];
  if (!nd || (which !== 'in' && which !== 'out') || !Number.isFinite(x) || !Number.isFinite(y)) return p;
  if (!sub.closed && ((which === 'in' && i === 0) || (which === 'out' && i === sub.nodes.length - 1))) return p;
  const other = which === 'in' ? 'out' : 'in';
  const b = subOf(sub);
  if (Math.hypot(x - nd.x, y - nd.y) < 1e-9) {
    // (its direction is gone, so the opposite handle stays where it is)
    const nodes = b.nodes.map((q, k) => {
      if (k !== i) return q;
      const o = { ...q };
      delete o[which];
      return o;
    });
    return withSub(p, s, { closed: b.closed, nodes });
  }
  const next = moveNodePart(b, i, which, x, y);
  const q = next.nodes[i];
  if (mirror && q.smooth && q[other]) q[other] = [r3(q.x - (x - q.x)), r3(q.y - (y - q.y))];
  return withSub(p, s, next);
}

/** A node put on segment `seg` of subpath s (from node seg to the next) at t, the curve's shape kept exactly (de
 * Casteljau). The new node is node seg + 1. */
export function insertNode(p: VPath, s: number, seg: number, t: number): VPath {
  const sub = p.subpaths[s];
  if (!sub || !Number.isInteger(seg) || !Number.isFinite(t)) return p;
  const n = sub.nodes.length;
  if (n < 2 || seg < 0 || seg >= (sub.closed ? n : n - 1)) return p;
  return withSub(p, s, splitSegment(subOf(sub), seg, clamp(t, 1e-4, 1 - 1e-4)));
}

/** Node i taken out of subpath s; its neighbours keep their handles. A subpath keeps at least two nodes. */
export function deleteNode(p: VPath, s: number, i: number): VPath {
  const sub = p.subpaths[s];
  if (!sub || !sub.nodes[i] || sub.nodes.length <= 2) return p;
  return withSub(p, s, removeNode(subOf(sub), i));
}

/** A corner made smooth (handles set along its neighbours) or a smooth node made a corner (its handles taken away). A
 * node with no handles counts as a corner whatever it is marked. */
export function toggleSmooth(p: VPath, s: number, i: number): VPath {
  const sub = p.subpaths[s];
  const nd = sub?.nodes[i];
  if (!nd) return p;
  return withSub(p, s, setSmooth(subOf(sub), i, !(nd.smooth && (nd.in || nd.out))));
}

/** For the canvas overlay: every node and every handle that draws, in the path's own user units. */
export function overlayPoints(p: VPath): { s: number; i: number; kind: 'node' | 'in' | 'out'; x: number; y: number }[] {
  const out: { s: number; i: number; kind: 'node' | 'in' | 'out'; x: number; y: number }[] = [];
  p.subpaths.forEach((sub, s) => {
    const last = sub.nodes.length - 1;
    sub.nodes.forEach((n, i) => {
      out.push({ s, i, kind: 'node', x: n.x, y: n.y });
      if (n.in && (sub.closed || i > 0)) out.push({ s, i, kind: 'in', x: n.in.x, y: n.in.y });
      if (n.out && (sub.closed || i < last)) out.push({ s, i, kind: 'out', x: n.out.x, y: n.out.y });
    });
  });
  return out;
}

// ── shapes ──

/** The primitives worth offering when a shape is put on an artboard, by a plain name. Every other kind the engine
 * draws (grids, guilloché, line systems and the rest) still works in shapeD by its id. */
export const SHAPE_KINDS: readonly { id: string; name: string }[] = (
  [
    ['rounded-rect', 'Rounded rectangle'],
    ['circle', 'Circle'],
    ['capsule', 'Pill'],
    ['triangle', 'Triangle'],
    ['diamond', 'Diamond'],
    ['polygon', 'Polygon'],
    ['hexagon', 'Hexagon'],
    ['octagon', 'Octagon'],
    ['star', 'Star'],
    ['burst', 'Burst'],
    ['ring', 'Ring'],
    ['arc', 'Arc'],
    ['sector', 'Pie slice'],
    ['crescent', 'Crescent'],
    ['arrow', 'Arrow'],
    ['chevron', 'Chevron'],
    ['plus', 'Plus'],
    ['cross', 'Cross'],
    ['speech-bubble', 'Speech bubble'],
    ['callout', 'Callout'],
    ['trapezoid', 'Trapezoid'],
    ['parallelogram', 'Parallelogram'],
    ['blob', 'Blob'],
    ['leaf', 'Leaf'],
    ['drop', 'Drop'],
    ['wave', 'Wave'],
    ['wavy-circle', 'Scalloped circle'],
    ['line', 'Line'],
  ] as const
)
  .filter(([id]) => PRIMITIVE_BY_KIND.has(id))
  .map(([id, name]) => ({ id, name }));

function shapeBez(kind: string, w: number, h: number, params?: Record<string, number>): BezierPath | null {
  if (!PRIMITIVE_BY_KIND.has(kind) || !(w > 0) || !(h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
  const prim = normalizePrim({ kind, params: params ?? {} });
  if (!prim) return null;
  // a closed subpath of many corner nodes is a curve the engine flattened (a crescent cut by polygon-clipping, a
  // superellipse sampled at 96 points): it is fitted with curves again, so it can be edited; sharp corners stay
  const tol = defaultTol(Math.max(w, h));
  const flat = (s: Subpath) => s.closed && s.nodes.length > 48 && s.nodes.every((n) => !n.in && !n.out);
  return { subpaths: primPath(prim, w, h).subpaths.map((s) => (flat(s) ? fitRing(s.nodes.map((n): P2 => [n.x, n.y]), tol) ?? s : s)) };
}

/** A primitive of the engine drawn in a w × h box, as path data (its parameters held to their ranges, missing ones
 * at their defaults); null for a kind the engine does not know. */
export function shapeD(kind: string, w: number, h: number, params?: Record<string, number>): string | null {
  const b = shapeBez(kind, w, h, params);
  return b ? dOf(b) : null;
}

// ── curves, measured and cut ──

type Cub = [P2, P2, P2, P2];
const lerp = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function bezAt(c: Cub, t: number): P2 {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const e = 3 * u * t * t;
  const d = t * t * t;
  return [a * c[0][0] + b * c[1][0] + e * c[2][0] + d * c[3][0], a * c[0][1] + b * c[1][1] + e * c[2][1] + d * c[3][1]];
}
function bezD1(c: Cub, t: number): P2 {
  const u = 1 - t;
  const f = (k: 0 | 1) => 3 * (u * u * (c[1][k] - c[0][k]) + 2 * u * t * (c[2][k] - c[1][k]) + t * t * (c[3][k] - c[2][k]));
  return [f(0), f(1)];
}
function bezD2(c: Cub, t: number): P2 {
  const u = 1 - t;
  const f = (k: 0 | 1) => 6 * (u * (c[2][k] - 2 * c[1][k] + c[0][k]) + t * (c[3][k] - 2 * c[2][k] + c[1][k]));
  return [f(0), f(1)];
}
function splitCub(c: Cub, t: number): [Cub, Cub] {
  const a = lerp(c[0], c[1], t);
  const b = lerp(c[1], c[2], t);
  const e = lerp(c[2], c[3], t);
  const d = lerp(a, b, t);
  const f = lerp(b, e, t);
  const m = lerp(d, f, t);
  return [
    [c[0], a, d, m],
    [m, f, e, c[3]],
  ];
}
/** The piece of a cubic between t0 and t1 (backwards when t0 > t1), exactly. */
function subCub(c: Cub, t0: number, t1: number): Cub {
  if (t0 > t1) {
    const r = subCub(c, t1, t0);
    return [r[3], r[2], r[1], r[0]];
  }
  const right = t0 > 0 ? splitCub(c, t0)[1] : c;
  const u = t0 < 1 ? (t1 - t0) / (1 - t0) : 1;
  return u < 1 ? splitCub(right, u)[0] : right;
}
/** The parameter on a cubic nearest to p, starting from a good guess (Newton's method, kept only if it helps). */
function refineT(c: Cub, p: P2, t: number): number {
  if (t <= 0 || t >= 1) return t;
  const d2 = (u: number) => {
    const q = bezAt(c, u);
    return (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
  };
  let best = t;
  let bestD = d2(t);
  let u = t;
  for (let it = 0; it < 6; it++) {
    const q = bezAt(c, u);
    const a = bezD1(c, u);
    const b = bezD2(c, u);
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const f = ex * a[0] + ey * a[1];
    const fp = a[0] * a[0] + a[1] * a[1] + ex * b[0] + ey * b[1];
    if (!(Math.abs(fp) > 1e-18)) break;
    u = clamp(u - f / fp, 0, 1);
    const dd = d2(u);
    if (dd < bestD) {
      bestD = dd;
      best = u;
    }
  }
  return best;
}
const distToSeg = (q: P2, a: P2, b: P2) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy;
  const u = L2 > 0 ? clamp(((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2, 0, 1) : 0;
  return Math.hypot(a[0] + u * dx - q[0], a[1] + u * dy - q[1]);
};
const ringArea = (r: readonly P2[]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i];
    const b = r[(i + 1) % r.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
/** A polygon-clipping ring without its repeated last point. */
const openRing = (ring: readonly P2[]): P2[] => {
  const pts = ring.slice() as P2[];
  while (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  return pts;
};
const pcRing = (r: readonly P2[]): P2[][] => [[...r, r[0]]];

/** The largest side of the box around paths' nodes and handles. */
function extent(...ps: BezierPath[]): number {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of ps)
    for (const s of p.subpaths)
      for (const n of s.nodes)
        for (const q of [[n.x, n.y] as P2, n.in, n.out]) {
          if (!q) continue;
          x0 = Math.min(x0, q[0]);
          y0 = Math.min(y0, q[1]);
          x1 = Math.max(x1, q[0]);
          y1 = Math.max(y1, q[1]);
        }
  return Number.isFinite(x0) ? Math.max(x1 - x0, y1 - y0) : 0;
}

// ── booleans: flattening that remembers where each point came from ──

/** A segment of a source outline (a straight one has its controls on its ends), and the points it was flattened to. */
interface Seg {
  c: Cub;
  line: boolean;
  ts: number[];
  pts: P2[];
}
/** A side of the flattened outlines: which segment it lies on, from t0 to t1. */
interface Edge {
  a: P2;
  b: P2;
  seg: number;
  t0: number;
  t1: number;
}

const flatness = (c: Cub) => Math.max(Math.hypot(c[0][0] - 2 * c[1][0] + c[2][0], c[0][1] - 2 * c[1][1] + c[2][1]), Math.hypot(c[1][0] - 2 * c[2][0] + c[3][0], c[1][1] - 2 * c[2][1] + c[3][1]));
/** Points enough that the polyline stays within tol of the curve (a cubic's chords stray at most 3/4 · flatness / n²). */
const samplesFor = (c: Cub, tol: number) => clamp(Math.ceil(Math.sqrt((0.75 * flatness(c)) / tol)), 2, 400);

/** Each subpath's segments. For a fill (the default) an open subpath is closed by a straight side, as SVG fills it;
 * otherwise open subpaths are lines with ends. */
function eachSegment(b: BezierPath, f: (c: Cub, line: boolean, sub: number) => void, fill = true): void {
  b.subpaths.forEach((s, si) => {
    const n = s.nodes.length;
    if (n < 2) return;
    for (let k = 0; k < (fill || s.closed ? n : n - 1); k++) {
      const a = s.nodes[k];
      const z = s.nodes[(k + 1) % n];
      const curved = (s.closed || k < n - 1) && !!(a.out || z.in);
      const p0: P2 = [a.x, a.y];
      const p3: P2 = [z.x, z.y];
      f([p0, curved ? a.out ?? p0 : p0, curved ? z.in ?? p3 : p3, p3], !curved, si);
    }
  });
}

/** A path flattened into rings for polygon-clipping, each point and side noted against its source segment. */
function traceRings(b: BezierPath, tol: number, segs: Seg[], edges: Edge[]): P2[][] {
  const rings: P2[][] = [];
  let pts: P2[] = [];
  let segOf: number[] = [];
  let tOf: number[] = [];
  let cur = -1;
  const finish = () => {
    while (pts.length > 1 && pts[pts.length - 1][0] === pts[0][0] && pts[pts.length - 1][1] === pts[0][1]) {
      pts.pop();
      segOf.pop();
      tOf.pop();
    }
    if (pts.length >= 3) {
      for (let j = 0; j < pts.length; j++) {
        const last = j + 1 === pts.length;
        edges.push({ a: pts[j], b: pts[last ? 0 : j + 1], seg: segOf[j], t0: tOf[j], t1: !last && segOf[j + 1] === segOf[j] ? tOf[j + 1] : 1 });
      }
      rings.push(pts);
    }
    pts = [];
    segOf = [];
    tOf = [];
  };
  eachSegment(b, (c, line, sub) => {
    if (sub !== cur) {
      finish();
      cur = sub;
    }
    const seg: Seg = { c, line, ts: [], pts: [] };
    const id = segs.push(seg) - 1;
    const m = line ? 1 : samplesFor(c, tol);
    for (let j = 0; j < m; j++) {
      const t = j / m;
      const q = line ? c[0] : bezAt(c, t);
      seg.ts.push(t);
      seg.pts.push(q);
      const L = pts.length;
      // a point where the last one was: the side that leaves it belongs to this segment
      if (L && pts[L - 1][0] === q[0] && pts[L - 1][1] === q[1]) {
        segOf[L - 1] = id;
        tOf[L - 1] = t;
        continue;
      }
      pts.push(q);
      segOf.push(id);
      tOf.push(t);
    }
  });
  finish();
  return rings;
}

/** The sides of the flattened outlines, found by where they pass (a grid of cells, each side noted in the cells along
 * it; a point on a side is always found in its own cell or a neighbour). */
class EdgeGrid<E extends { a: P2; b: P2 } = Edge> {
  private cells = new Map<string, number[]>();
  constructor(
    private edges: E[],
    private size: number,
  ) {
    edges.forEach((e, id) => {
      const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
      const steps = Math.max(1, Math.ceil(L / (size / 2)));
      let lastKey = '';
      for (let s = 0; s <= steps; s++) {
        const x = e.a[0] + ((e.b[0] - e.a[0]) * s) / steps;
        const y = e.a[1] + ((e.b[1] - e.a[1]) * s) / steps;
        const key = `${Math.floor(x / size)},${Math.floor(y / size)}`;
        if (key === lastKey) continue;
        lastKey = key;
        const list = this.cells.get(key);
        if (list) {
          if (list[list.length - 1] !== id) list.push(id);
        } else this.cells.set(key, [id]);
      }
    });
  }
  near(x: number, y: number): number[] {
    const cx = Math.floor(x / this.size);
    const cy = Math.floor(y / this.size);
    const out = new Set<number>();
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const id of this.cells.get(`${cx + i},${cy + j}`) ?? []) out.add(id);
    return [...out];
  }
  edge(id: number): E {
    return this.edges[id];
  }
}

interface Pos {
  seg: number;
  t: number;
}
/** Where a point of the result lies on the source outlines: every segment it is on, and where on it. */
function positionsOf(v: P2, grid: EdgeGrid, near: number): Pos[] {
  const out: Pos[] = [];
  for (const id of grid.near(v[0], v[1])) {
    const e = grid.edge(id);
    const dx = e.b[0] - e.a[0];
    const dy = e.b[1] - e.a[1];
    const L2 = dx * dx + dy * dy;
    let u = L2 > 0 ? clamp(((v[0] - e.a[0]) * dx + (v[1] - e.a[1]) * dy) / L2, 0, 1) : 0;
    if (Math.hypot(e.a[0] + u * dx - v[0], e.a[1] + u * dy - v[1]) > near) continue;
    if (Math.hypot(v[0] - e.a[0], v[1] - e.a[1]) <= near) u = 0;
    else if (Math.hypot(v[0] - e.b[0], v[1] - e.b[1]) <= near) u = 1;
    const t = e.t0 + u * (e.t1 - e.t0);
    if (!out.some((p) => p.seg === e.seg && Math.abs(p.t - t) < 1e-9)) out.push({ seg: e.seg, t });
  }
  return out;
}

/** Whether the side P→Q of the result runs along segment `sg` from ta to tb: every point the segment was flattened
 * to between them lies on the side (polygon-clipping keeps no point between collinear ones, so a side can span
 * several of a straight run, but never cut across a curve). */
function alongSide(sg: Seg, ta: number, tb: number, P: P2, Q: P2, near: number): boolean {
  const lo = Math.min(ta, tb) + 1e-12;
  const hi = Math.max(ta, tb) - 1e-12;
  let a = 0;
  let b = sg.ts.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (sg.ts[m] < lo) a = m + 1;
    else b = m;
  }
  for (let i = a; i < sg.ts.length && sg.ts[i] < hi; i++) if (distToSeg(sg.pts[i], P, Q) > near) return false;
  return true;
}

// ── booleans: the result traced back to curves ──

/** A ring of the result rebuilt from its sources: runs along one source segment become that segment's own piece.
 * Null when a point of it cannot be found on any source (the caller tries again more loosely, then fits curves). */
function traceRing(pts: P2[], grid: EdgeGrid, segs: Seg[], near: number, tol: number): Subpath | null {
  const N = pts.length;
  const pos = pts.map((v) => positionsOf(v, grid, near));
  if (pos.some((p) => !p.length)) return null;
  interface Side {
    seg: number;
    t0: number;
    t1: number;
  }
  const sides: Side[] = [];
  for (let j = 0; j < N; j++) {
    const k = (j + 1) % N;
    const prev = sides[j - 1];
    let pick: Side | null = null;
    search: for (const a of pos[j])
      for (const b of pos[k]) {
        if (a.seg !== b.seg || Math.abs(a.t - b.t) < 1e-12) continue;
        if (!segs[a.seg].line && !alongSide(segs[a.seg], a.t, b.t, pts[j], pts[k], near)) continue;
        const cand = { seg: a.seg, t0: a.t, t1: b.t };
        if (!pick) pick = cand;
        // the one that carries on from the side before, when there is a choice (shared outlines)
        if (prev && prev.seg === cand.seg && Math.abs(prev.t1 - cand.t0) < 1e-9) {
          pick = cand;
          break search;
        }
      }
    // a side along no single segment runs straight across several in one line: it is straight
    sides.push(pick ?? { seg: -1, t0: 0, t1: 0 });
  }
  // runs of sides along one segment, in one direction, become one piece
  interface Piece extends Side {
    from: number;
    to: number;
  }
  const goes = (s: Side) => Math.sign(s.t1 - s.t0);
  const continues = (p: Piece, s: Side) => s.seg >= 0 && p.seg === s.seg && Math.abs(p.t1 - s.t0) < 1e-9 && goes(p) === goes(s);
  const pieces: Piece[] = [];
  sides.forEach((s, j) => {
    const last = pieces[pieces.length - 1];
    if (last && continues(last, s)) {
      last.t1 = s.t1;
      last.to = (j + 1) % N;
    } else pieces.push({ ...s, from: j, to: (j + 1) % N });
  });
  // (the ring starts anywhere: its last piece may run on into its first)
  if (pieces.length > 1 && continues(pieces[pieces.length - 1], pieces[0])) {
    const l = pieces.pop()!;
    pieces[0].t0 = l.t0;
    pieces[0].from = l.from;
  }
  const nodes: BNode[] = pieces.map((pc) => ({ x: pts[pc.from][0], y: pts[pc.from][1] }));
  pieces.forEach((pc, k) => {
    const sg = pc.seg >= 0 ? segs[pc.seg] : null;
    if (!sg || sg.line) return;
    const A = pts[pc.from];
    const Z = pts[pc.to];
    const q = subCub(sg.c, refineT(sg.c, A, pc.t0), refineT(sg.c, Z, pc.t1));
    // the piece ends exactly where the ring's points are (a crossing found on the polylines is within tol of both)
    nodes[k].out = [q[1][0] + A[0] - q[0][0], q[1][1] + A[1] - q[0][1]];
    nodes[(k + 1) % nodes.length].in = [q[2][0] + Z[0] - q[3][0], q[2][1] + Z[1] - q[3][1]];
  });
  const tidy = tidyRing(nodes, tol);
  return tidy ? { closed: true, nodes: tidy } : null;
}

/** A closed ring of nodes made tidy for editing: a curve whose handles lie on its chord is a straight side, nodes
 * closer than half the tolerance are one node, a node between two straight sides in one line is no node, and a node
 * whose handles are opposite is smooth. Null when nothing with an area is left. */
function tidyRing(nodes0: BNode[], tol: number): BNode[] | null {
  const ns = nodes0.map((n) => ({ ...n }));
  const flat = tol * 0.02;
  const onChord = (q: P2, a: BNode, b: BNode) => distToSeg(q, [a.x, a.y], [b.x, b.y]) <= flat;
  for (let k = 0; k < ns.length; k++) {
    const a = ns[k];
    const b = ns[(k + 1) % ns.length];
    if (a.out && onAnchor(a.out, a.x, a.y)) delete a.out;
    if (b.in && onAnchor(b.in, b.x, b.y)) delete b.in;
    if ((a.out || b.in) && (!a.out || onChord(a.out, a, b)) && (!b.in || onChord(b.in, a, b))) {
      delete a.out;
      delete b.in;
    }
  }
  for (let k = 0; ns.length > 2 && k < ns.length; ) {
    const j = (k + 1) % ns.length;
    const a = ns[k];
    const b = ns[j];
    if (Math.hypot(b.x - a.x, b.y - a.y) >= tol * 0.5) {
      k++;
      continue;
    }
    if (b.out) a.out = [b.out[0] + a.x - b.x, b.out[1] + a.y - b.y];
    else delete a.out;
    ns.splice(j, 1);
    if (j === 0) break;
  }
  for (let changed = true; changed && ns.length > 3; ) {
    changed = false;
    for (let k = 0; k < ns.length && ns.length > 3; k++) {
      const p = ns[(k - 1 + ns.length) % ns.length];
      const n = ns[k];
      const q = ns[(k + 1) % ns.length];
      if (n.in || n.out || p.out || q.in) continue;
      const ax = n.x - p.x;
      const ay = n.y - p.y;
      const bx = q.x - n.x;
      const by = q.y - n.y;
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      if (la > 0 && lb > 0 && Math.abs(ax * by - ay * bx) <= 1e-6 * la * lb && ax * bx + ay * by > 0) {
        ns.splice(k, 1);
        changed = true;
        k--;
      }
    }
  }
  const curved = ns.some((n) => n.in || n.out);
  if (ns.length < 2 || (!curved && ns.length < 3)) return null;
  return ns.map((n) => {
    const o: BNode = { x: r3(n.x), y: r3(n.y) };
    if (n.in) o.in = [r3(n.in[0]), r3(n.in[1])];
    if (n.out) o.out = [r3(n.out[0]), r3(n.out[1])];
    if (n.in && n.out) {
      const ax = n.x - n.in[0];
      const ay = n.y - n.in[1];
      const bx = n.out[0] - n.x;
      const by = n.out[1] - n.y;
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      if (la > 1e-9 && lb > 1e-9 && (ax * bx + ay * by) / (la * lb) > 1 - 1e-3) o.smooth = true;
    }
    return o;
  });
}

// ── booleans: fill rules ──

type Box = [number, number, number, number];
const boxOfRing = (r: readonly P2[]): Box => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of r) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
};

/** The area a path's rings fill. Even-odd is the engine's own region (each ring xor-ed in). Non-zero counts how many
 * times the outline winds round each part: rings whose boxes overlap are worked out together, ring by ring, keeping
 * the parts of each winding number apart; a ring on its own fills itself. */
function fillRegion(rings: P2[][], rule: FillRule): MultiPolygon {
  const usable = rings.filter((r) => r.length >= 3 && Math.abs(ringArea(r)) > 1e-12);
  if (!usable.length) return [];
  if (rule === 'evenodd' || usable.length === 1) return regionOf(usable);
  const boxes = usable.map(boxOfRing);
  const parent = usable.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < usable.length; i++)
    for (let j = i + 1; j < usable.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) parent[find(i)] = find(j);
    }
  const groups = new Map<number, P2[][]>();
  usable.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r]));
  const out: MultiPolygon = [];
  for (const g of groups.values()) out.push(...(g.length === 1 ? [pcRing(g[0])] : windingRegion(g)));
  return out;
}

function windingRegion(rings: P2[][]): MultiPolygon {
  const bs = rings.map(boxOfRing);
  const x0 = Math.min(...bs.map((b) => b[0]));
  const y0 = Math.min(...bs.map((b) => b[1]));
  const x1 = Math.max(...bs.map((b) => b[2]));
  const y1 = Math.max(...bs.map((b) => b[3]));
  const pad = Math.max(1, (x1 - x0 + y1 - y0) * 0.01);
  const frame: MultiPolygon = [pcRing([[x0 - pad, y0 - pad], [x1 + pad, y0 - pad], [x1 + pad, y1 + pad], [x0 - pad, y1 + pad]])];
  let levels = new Map<number, MultiPolygon>([[0, frame]]);
  for (const r of rings) {
    const turn = ringArea(r) > 0 ? 1 : -1;
    const shape: MultiPolygon = [pcRing(r)];
    const next = new Map<number, MultiPolygon>();
    const put = (w: number, g: MultiPolygon) => {
      if (!g.length) return;
      const had = next.get(w);
      next.set(w, had ? pcOp('union', had, g) : g);
    };
    for (const [w, g] of levels) {
      put(w + turn, pcOp('intersection', g, shape));
      put(w, pcOp('difference', g, shape));
    }
    levels = next;
  }
  const filled = [...levels].filter(([w]) => w !== 0).map(([, g]) => g);
  if (!filled.length) return [];
  return filled.length === 1 ? filled[0] : pcOp('union', ...filled);
}

/** The operation itself. An empty operand is answered here: polygon-clipping, through pcOp, would quietly drop it and
 * take the other shape as the subject. */
function combine(a: MultiPolygon, b: MultiPolygon, op: BoolOp): MultiPolygon {
  switch (op) {
    case 'union':
      return !a.length ? b : !b.length ? a : pcOp('union', a, b);
    case 'subtract':
      return !a.length ? [] : !b.length ? a : pcOp('difference', a, b);
    case 'intersect':
      return !a.length || !b.length ? [] : pcOp('intersection', a, b);
    default:
      return !a.length ? b : !b.length ? a : pcOp('xor', a, b);
  }
}

const isIdentity = (m: Mat) => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-12);
/** How far a result may stray from the true outline unless told: a thousandth of its size, within 0.02 and 0.5. */
const defaultTol = (size: number) => clamp(size * 1e-3, 0.02, 0.5);

function booleanBez(A: BezierPath, B0: BezierPath, op: BoolOp, ma: Mat, mb: Mat, ra: FillRule, rb: FillRule, tolerance?: number): BezierPath {
  const m = mul(invert(ma), mb);
  const B = isIdentity(m) ? B0 : transformPath(B0, m);
  const size = extent(A, B);
  if (!(size > 0)) return { subpaths: [] };
  let tol = tolerance && tolerance > 0 ? tolerance : defaultTol(size);
  // a budget of points, so a very detailed path stays quick: the tolerance grows instead
  const count = (t: number) => {
    let n = 0;
    for (const p of [A, B]) eachSegment(p, (c, line) => (n += line ? 1 : samplesFor(c, t)));
    return n;
  };
  while (count(tol) > 30000 && tol < size) tol *= 2;
  const segs: Seg[] = [];
  const edges: Edge[] = [];
  const res = combine(fillRegion(traceRings(A, tol, segs, edges), ra), fillRegion(traceRings(B, tol, segs, edges), rb), op);
  if (!res.length) return { subpaths: [] };
  const avg = edges.reduce((s, e) => s + Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), 0) / Math.max(1, edges.length);
  const grid = new EdgeGrid(edges, Math.max(avg, size * 1e-3, 0.05));
  const tight = 1e-6 * Math.max(1, size);
  // (pcOp may have retried on coordinates rounded to a 0.01 grid)
  const loose = 0.01 + tight;
  const subpaths: Subpath[] = [];
  for (const poly of res)
    for (const ring of poly) {
      const pts = openRing(ring as P2[]);
      if (pts.length < 3) continue;
      const sub = traceRing(pts, grid, segs, tight, tol) ?? traceRing(pts, grid, segs, loose, tol) ?? fitRing(pts, tol);
      if (sub) subpaths.push(sub);
    }
  return { subpaths };
}

/**
 * Two paths combined: union, subtract (b cut out of a), intersect or exclude (either but not both). `ta` and `tb` are
 * the SVG transform attributes the two paths are drawn with (in the same parent); the result is in a's own
 * coordinates, so it takes a's place with a's transform. `ra` and `rb` are their fill rules (non-zero unless said).
 * `tolerance` is how far, in a's units, the result may stray from the true outlines where they cross (by default a
 * thousandth of their size, within 0.02 and 0.5). The result is curves traced back to the sources, with a node where
 * outlines meet; an empty string when nothing is left (shapes that do not overlap, intersected), when a's data cannot
 * be read, or when the clipping fails. b's data that cannot be read counts as no shape.
 */
export function booleanD(a: string, b: string, op: BoolOp, o: { tolerance?: number; ta?: string; tb?: string; ra?: FillRule; rb?: FillRule } = {}): string {
  try {
    const A = parseData(a);
    if (!A) return '';
    const B = parseData(b) ?? { subpaths: [] };
    return dOf(booleanBez(A, B, op, parseTransform(o.ta), parseTransform(o.tb), o.ra === 'evenodd' ? 'evenodd' : 'nonzero', o.rb === 'evenodd' ? 'evenodd' : 'nonzero', o.tolerance));
  } catch {
    return '';
  }
}

// ── fitting curves to a polygon (Schneider, "An algorithm for automatically fitting digitized curves", 1990) ──

const sub2 = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const add2 = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]];
const scale2 = (a: P2, k: number): P2 => [a[0] * k, a[1] * k];
const dot2 = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const unit = (a: P2): P2 => {
  const L = Math.hypot(a[0], a[1]);
  return L > 1e-12 ? [a[0] / L, a[1] / L] : [0, 0];
};
/** The direction of travel through p, from equal chords either side (unequal spacing would tilt a plain difference). */
const centreTan = (prev: P2, p: P2, next: P2): P2 => {
  const a = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
  const b = Math.hypot(next[0] - p[0], next[1] - p[1]);
  if (!(a > 0) || !(b > 0)) return unit(sub2(next, prev));
  const L = Math.min(a, b);
  return unit(sub2(lerp(p, next, L / b), lerp(p, prev, L / a)));
};
/** The direction from p0 into the points after it: the slope of the parabola through three of them (by chord). */
const endTan = (p0: P2, p1: P2, p2?: P2): P2 => {
  const t1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const t2 = p2 ? t1 + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) : 0;
  if (!p2 || !(t1 > 0) || !(t2 > t1)) return unit(sub2(p1, p0));
  const c0 = -(t1 + t2) / (t1 * t2);
  const c1 = t2 / (t1 * (t2 - t1));
  const c2 = -t1 / (t2 * (t2 - t1));
  return unit([c0 * p0[0] + c1 * p1[0] + c2 * p2[0], c0 * p0[1] + c1 * p1[1] + c2 * p2[1]]);
};

function fitCubics(d: P2[], t1: P2, t2: P2, error: number, depth = 0): Cub[] {
  const n = d.length;
  const chord = Math.hypot(d[n - 1][0] - d[0][0], d[n - 1][1] - d[0][1]);
  if (n === 2) return [[d[0], add2(d[0], scale2(t1, chord / 3)), add2(d[1], scale2(t2, chord / 3)), d[1]]];
  let u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1]));
  const total = u[n - 1] || 1;
  u = u.map((x) => x / total);
  const generate = (us: number[]): Cub => {
    let c00 = 0;
    let c01 = 0;
    let c11 = 0;
    let x0 = 0;
    let x1 = 0;
    for (let i = 0; i < n; i++) {
      const t = us[i];
      const mt = 1 - t;
      const b0 = mt * mt * mt;
      const b1 = 3 * mt * mt * t;
      const b2 = 3 * mt * t * t;
      const b3 = t * t * t;
      const a1 = scale2(t1, b1);
      const a2 = scale2(t2, b2);
      c00 += dot2(a1, a1);
      c01 += dot2(a1, a2);
      c11 += dot2(a2, a2);
      const tmp = sub2(d[i], add2(scale2(d[0], b0 + b1), scale2(d[n - 1], b2 + b3)));
      x0 += dot2(a1, tmp);
      x1 += dot2(a2, tmp);
    }
    const det = c00 * c11 - c01 * c01;
    let al = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0;
    let ar = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
    // a degenerate or wild solution falls back to a third of the chord (Wu and Barsky)
    if (al < chord * 1e-6 || ar < chord * 1e-6 || al > chord * 3 || ar > chord * 3) al = ar = chord / 3;
    return [d[0], add2(d[0], scale2(t1, al)), add2(d[n - 1], scale2(t2, ar)), d[n - 1]];
  };
  const worst = (c: Cub, us: number[]): [number, number] => {
    let max = -1;
    let at = Math.floor(n / 2);
    for (let i = 1; i < n - 1; i++) {
      const q = bezAt(c, us[i]);
      const e = Math.hypot(q[0] - d[i][0], q[1] - d[i][1]);
      if (e > max) {
        max = e;
        at = i;
      }
    }
    return [max, at];
  };
  let bez = generate(u);
  let [err, split] = worst(bez, u);
  if (err <= error) return [bez];
  // the points re-placed along the curve (Newton's method) before giving up on one curve: chord lengths are only a
  // first guess at where each point falls (Schneider tried this only when close; trying always saves nodes)
  for (let it = 0; it < 12 && err < error * 50; it++) {
    const up = u.map((t, i) => {
      const q = bezAt(bez, t);
      const a = bezD1(bez, t);
      const b = bezD2(bez, t);
      const ex = q[0] - d[i][0];
      const ey = q[1] - d[i][1];
      const den = a[0] * a[0] + a[1] * a[1] + ex * b[0] + ey * b[1];
      return Math.abs(den) > 1e-12 ? clamp(t - (ex * a[0] + ey * a[1]) / den, 0, 1) : t;
    });
    const next = generate(up);
    const [e2, s2] = worst(next, up);
    if (e2 >= err * 0.999) break;
    bez = next;
    err = e2;
    split = s2;
    u = up;
    if (err <= error) return [bez];
  }
  if (depth > 32) return [bez];
  let centre = scale2(centreTan(d[split - 1], d[split], d[split + 1]), -1);
  if (!centre[0] && !centre[1]) centre = unit(sub2(d[split - 1], d[split]));
  return [...fitCubics(d.slice(0, split + 1), t1, centre, error, depth + 1), ...fitCubics(d.slice(split), scale2(centre, -1), t2, error, depth + 1)];
}

const CORNER = (40 * Math.PI) / 180;
/**
 * A closed polygon as smooth curves within tol of it. Its sides are first cut into points no more than `spacing`
 * apart (the fit is measured at points, and a long side with none along it would let a curve bulge unseen), and those
 * points may be moved onto the true outline (`project`) before the fit. Turns sharper than 40° stay corners. With
 * `lines`, stretches the points cross in a dead straight line are straight sides, and the curves between them leave
 * and meet them along their direction (a rounded corner is one curve between two sides, with no kink).
 */
function fitRing(raw: readonly P2[], tol: number, o: { project?: (p: P2) => P2; spacing?: number; lines?: boolean } = {}): Subpath | null {
  const spacing = o.spacing ?? tol * 6;
  const project = o.project;
  const clean = (src: readonly P2[]): P2[] => {
    const out: P2[] = [];
    for (const q of src) if (!out.length || Math.hypot(q[0] - out[out.length - 1][0], q[1] - out[out.length - 1][1]) > 1e-9) out.push(q);
    while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-9) out.pop();
    return out;
  };
  const poly = clean(raw);
  if (poly.length < 3) return null;
  const dense: P2[] = [];
  poly.forEach((a, k) => {
    const b = poly[(k + 1) % poly.length];
    dense.push(a);
    const m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing);
    for (let j = 1; j < m; j++) dense.push(lerp(a, b, j / m));
  });
  const pts = clean(project ? dense.map(project) : dense);
  const n = pts.length;
  if (n < 3) return null;
  const index = new Map(pts.map((q, i) => [q, i] as const));
  const kept = (eps: number) =>
    simplifyPoints([...pts, pts[0]], eps)
      .slice(0, -1)
      .map((q) => index.get(q) ?? -1)
      .filter((i) => i >= 0);
  const runFrom = (s: number, e: number): P2[] => {
    const run: P2[] = [];
    for (let j = s; ; j = (j + 1) % n) {
      run.push(pts[j]);
      if (j === e && run.length > 1) return run;
    }
  };
  // corners are judged on a lightly simplified outline, so a corner cut into tiny steps still counts as one
  const kc = kept(tol * 0.25);
  const corner = new Set<number>();
  kc.forEach((i, k) => {
    const u = unit(sub2(pts[i], pts[kc[(k - 1 + kc.length) % kc.length]]));
    const v = unit(sub2(pts[kc[(k + 1) % kc.length]], pts[i]));
    if (Math.acos(clamp(dot2(u, v), -1, 1)) > CORNER) corner.add(i);
  });
  const lineFrom = new Map<number, number>();
  if (o.lines) {
    const kl = kept(tol * 0.01);
    const minLine = Math.max(spacing * 3, tol * 20);
    if (kl.length >= 2)
      kl.forEach((a, k) => {
        const b = kl[(k + 1) % kl.length];
        if (Math.hypot(pts[b][0] - pts[a][0], pts[b][1] - pts[a][1]) >= minLine) lineFrom.set(a, b);
      });
  }
  const lineTo = new Map([...lineFrom].map(([a, b]) => [b, a] as const));
  const breaks = [...new Set([...corner, ...lineFrom.keys(), ...lineFrom.values()])].sort((a, b) => a - b);
  const cubics: Cub[] = [];
  if (!breaks.length) {
    // one smooth closed curve: cut in four by length to begin with (as a circle is drawn), each part meeting the next
    // along one tangent
    const parts = n >= 16 ? 4 : n >= 6 ? 2 : 1;
    const along = [0];
    for (let i = 1; i <= n; i++) along.push(along[i - 1] + Math.hypot(pts[i % n][0] - pts[i - 1][0], pts[i % n][1] - pts[i - 1][1]));
    const cuts: number[] = [];
    for (let k = 0, i = 0; k < parts; k++) {
      const want = (along[n] * k) / parts;
      while (i < n - 1 && along[i + 1] <= want) i++;
      const at = i < n - 1 && along[i + 1] - want < want - along[i] ? i + 1 : i;
      if (!cuts.includes(at)) cuts.push(at);
    }
    const tan = (i: number) => centreTan(pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n]);
    cuts.forEach((s, k) => {
      const e = cuts[(k + 1) % cuts.length];
      cubics.push(...fitCubics(cuts.length === 1 ? [...pts, pts[0]] : runFrom(s, e), tan(s), scale2(tan(e), -1), tol));
    });
  } else {
    breaks.forEach((s, k) => {
      const e = breaks[(k + 1) % breaks.length];
      const run = runFrom(s, e);
      const m = run.length;
      if (m === 2 || lineFrom.get(s) === e) {
        cubics.push([run[0], run[0], run[m - 1], run[m - 1]]);
        return;
      }
      const before = lineTo.get(s);
      const after = lineFrom.get(e);
      const t1 = before !== undefined && !corner.has(s) ? unit(sub2(pts[s], pts[before])) : endTan(run[0], run[1], run[2]);
      const t2 = after !== undefined && !corner.has(e) ? unit(sub2(pts[e], pts[after])) : endTan(run[m - 1], run[m - 2], run[m - 3]);
      cubics.push(...fitCubics(run, t1, t2, tol));
    });
  }
  const nodes: BNode[] = cubics.map((c) => ({ x: c[0][0], y: c[0][1] }));
  cubics.forEach((c, k) => {
    nodes[k].out = c[1];
    nodes[(k + 1) % nodes.length].in = c[2];
  });
  const tidy = tidyRing(nodes, tol);
  return tidy ? { closed: true, nodes: tidy } : null;
}

// ── offsets ──

/**
 * A path grown (by > 0) or shrunk (by < 0) by |by| units, as smooth editable curves (the engine's offsetRings, its
 * polygon fitted with curves). Closed subpaths are areas, filled by `rule` (non-zero unless said); open ones are lines,
 * outlined |by| to each side. An empty string when nothing is left (a shape shrunk away) or the data cannot be read.
 */
export function offsetD(d: string, by: number, rule: FillRule = 'nonzero'): string {
  try {
    const b = parseData(d);
    if (!b || !Number.isFinite(by)) return '';
    if (Math.abs(by) < 1e-9) return dOf(b);
    const dist = Math.abs(by);
    const size = extent(b) + 2 * dist;
    const tol = defaultTol(size);
    // the outline of the area really filled (so overlapping subpaths leave no seam), traced back to curves; and the
    // open lines as they are
    const shut = { subpaths: b.subpaths.filter((s) => s.closed) };
    const area = shut.subpaths.length ? booleanBez(shut, { subpaths: [] }, 'union', IDENTITY, IDENTITY, rule === 'evenodd' ? 'evenodd' : 'nonzero', 'nonzero', tol) : shut;
    const outline: BezierPath = { subpaths: [...area.subpaths, ...b.subpaths.filter((s) => !s.closed)] };
    const f = polylines(outline, tol);
    const mp = offsetRings(f.rings, f.closed, by);
    // the engine's polygon has the right parts and corners but is coarse (its joins are 14-sided, its outlines
    // simplified to a sixth of the distance): its points are moved to exactly the distance from the true curves
    // before curves are fitted to them
    const project = projector(outline, dist, tol);
    const spacing = Math.max(tol * 4, Math.min(dist / 3, size / 40));
    const subpaths = mp.flatMap((poly) => poly.map((r) => fitRing(openRing(r as P2[]), tol, { project, spacing, lines: true }))).filter((s): s is Subpath => !!s);
    return dOf({ subpaths });
  } catch {
    return '';
  }
}

/** A path's outline as polylines within tol of its curves: closed subpaths as rings, open ones as lines. */
function polylines(b: BezierPath, tol: number): { rings: P2[][]; closed: boolean[] } {
  const rings: P2[][] = [];
  const closed: boolean[] = [];
  for (const s of b.subpaths) {
    const n = s.nodes.length;
    if (n < 2) continue;
    const pts: P2[] = [[s.nodes[0].x, s.nodes[0].y]];
    for (let k = 0; k < (s.closed ? n : n - 1); k++) {
      const a = s.nodes[k];
      const z = s.nodes[(k + 1) % n];
      const p0: P2 = [a.x, a.y];
      const p3: P2 = [z.x, z.y];
      if (!a.out && !z.in) {
        pts.push(p3);
        continue;
      }
      const c: Cub = [p0, a.out ?? p0, z.in ?? p3, p3];
      const m = samplesFor(c, tol);
      for (let j = 1; j <= m; j++) pts.push(bezAt(c, j / m));
    }
    // (a closed ring's last point is its first again)
    if (s.closed) pts.pop();
    rings.push(pts);
    closed.push(s.closed);
  }
  return { rings, closed };
}

/** A point moved to exactly `dist` from the nearest point of a path's curves (closed subpaths as outlines, open ones
 * as lines), straight away from it: the true offset of an outline is every point at that distance. The nearest point
 * is found on the flattened curves, then made exact on the curve itself. */
function projector(b: BezierPath, dist: number, tol: number): (p: P2) => P2 {
  const segs: Seg[] = [];
  const sides: Edge[] = [];
  eachSegment(
    b,
    (c, line) => {
      const id = segs.push({ c, line, ts: [], pts: [] }) - 1;
      const m = line ? 1 : samplesFor(c, tol);
      for (let j = 0; j < m; j++) sides.push({ a: line ? c[0] : bezAt(c, j / m), b: line ? c[3] : bezAt(c, (j + 1) / m), seg: id, t0: j / m, t1: (j + 1) / m });
    },
    false,
  );
  const avg = sides.reduce((s, e) => s + Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), 0) / Math.max(1, sides.length);
  // cells wide enough that the nearest side (up to about 1.2 · dist away, plus the gap between the points a side is
  // noted at) is always in a neighbouring one
  const grid = new EdgeGrid(sides, Math.max(dist * 2.5, avg, 1e-6));
  return (p) => {
    let best = Infinity;
    let hit: { e: Edge; u: number } | null = null;
    for (const id of grid.near(p[0], p[1])) {
      const e = grid.edge(id);
      const dx = e.b[0] - e.a[0];
      const dy = e.b[1] - e.a[1];
      const L2 = dx * dx + dy * dy;
      const u = L2 > 0 ? clamp(((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / L2, 0, 1) : 0;
      const dd = Math.hypot(p[0] - e.a[0] - u * dx, p[1] - e.a[1] - u * dy);
      if (dd < best) {
        best = dd;
        hit = { e, u };
      }
    }
    if (!hit) return p;
    const sg = segs[hit.e.seg];
    const t = hit.e.t0 + hit.u * (hit.e.t1 - hit.e.t0);
    const q = sg.line ? lerp(sg.c[0], sg.c[3], t) : bezAt(sg.c, refineT(sg.c, p, t));
    const dd = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (dd < 1e-9 || Math.abs(dd - dist) > dist * 0.5) return p;
    return [q[0] + ((p[0] - q[0]) * dist) / dd, q[1] + ((p[1] - q[1]) * dist) / dd];
  };
}

// ── masks ──

/** A CSS clip-path value that masks an element of box w×h with the path d drawn in its own viewBox vb, stretched to
 * the box (as preserveAspectRatio="none" would): path('M…'), or path(evenodd, 'M…'). 'none' when d cannot be read. */
export function clipPathCss(d: string, vb: { x: number; y: number; w: number; h: number }, box: { w: number; h: number }, rule: FillRule = 'nonzero'): string {
  const b = parseData(d);
  if (!b || !vb || !box || !(vb.w > 0) || !(vb.h > 0) || !(box.w > 0) || !(box.h > 0) || !Number.isFinite(vb.x) || !Number.isFinite(vb.y)) return 'none';
  const sx = box.w / vb.w;
  const sy = box.h / vb.h;
  return `path(${rule === 'evenodd' ? 'evenodd, ' : ''}'${dOf(transformPath(b, [sx, 0, 0, sy, -vb.x * sx, -vb.y * sy]))}')`;
}

// ── the artboard's HTML ──

const SVG_NS = 'http://www.w3.org/2000/svg';
const ID = /^e\d{1,6}$/;
const docOf = (parse: Parse, html: string) => parse(`<!doctype html><html><head></head><body>${html}</body></html>`);
const byId = (doc: Document, id: string): Element | null => (typeof id === 'string' && ID.test(id) ? doc.body.querySelector(`[data-sx="${id}"]`) : null);
const isPath = (el: Element | null): el is Element => !!el && el.localName === 'path' && el.namespaceURI === SVG_NS;
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/;

interface Attr {
  name: string;
  start: number;
  end: number;
  value: string;
}
interface Tag {
  name: string;
  start: number;
  end: number;
  /** where a new attribute goes: after the last one */
  attrsEnd: number;
  attrs: Attr[];
  selfClosing: boolean;
  /** inside <svg> or <math>, where a self-closing tag really closes */
  foreign: boolean;
}

const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext']);
const WS = /\s/;
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The start tags of a fragment, where they are in the text and what attributes they carry (comments, CDATA and the
 * text of <style> and the like skipped; quoted values may hold '>'). */
function scanTags(html: string): Tag[] {
  const tags: Tag[] = [];
  const n = html.length;
  let foreign = 0;
  let i = 0;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    const c = html.charAt(lt + 1);
    if (html.startsWith('<!--', lt)) {
      const e = html.indexOf('-->', lt + 4);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (html.startsWith('<![CDATA[', lt)) {
      const e = html.indexOf(']]>', lt + 9);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (c === '!' || c === '?') {
      const e = html.indexOf('>', lt + 2);
      i = e < 0 ? n : e + 1;
      continue;
    }
    if (c === '/') {
      const m = /^<\/([A-Za-z][^\s/>]*)[^>]*>/.exec(html.slice(lt, lt + 256));
      if (m) {
        const nm = m[1].toLowerCase();
        if ((nm === 'svg' || nm === 'math') && foreign > 0) foreign--;
        i = lt + m[0].length;
      } else i = lt + 2;
      continue;
    }
    if (!/[A-Za-z]/.test(c)) {
      i = lt + 1;
      continue;
    }
    let j = lt + 1;
    while (j < n && !/[\s/>]/.test(html[j])) j++;
    const name = html.slice(lt + 1, j).toLowerCase();
    const attrs: Attr[] = [];
    let attrsEnd = j;
    let selfClosing = false;
    let done = false;
    while (j < n) {
      const ch = html[j];
      if (WS.test(ch)) {
        j++;
        continue;
      }
      if (ch === '/') {
        if (html[j + 1] === '>') {
          selfClosing = true;
          j += 2;
          done = true;
          break;
        }
        j++;
        continue;
      }
      if (ch === '>') {
        j++;
        done = true;
        break;
      }
      const start = j;
      j++;
      while (j < n && !/[\s/>=]/.test(html[j])) j++;
      const aName = html.slice(start, j).toLowerCase();
      let k = j;
      while (k < n && WS.test(html[k])) k++;
      let value = '';
      if (html[k] === '=') {
        k++;
        while (k < n && WS.test(html[k])) k++;
        const q = html[k];
        if (q === '"' || q === "'") {
          const e = html.indexOf(q, k + 1);
          if (e < 0) {
            j = n;
            break;
          }
          value = html.slice(k + 1, e);
          j = e + 1;
        } else {
          let e = k;
          while (e < n && !/[\s>]/.test(html[e])) e++;
          value = html.slice(k, e);
          j = e;
        }
      }
      attrs.push({ name: aName, start, end: j, value });
      attrsEnd = j;
    }
    // (a tag left open at the end: nothing after it can be trusted)
    if (!done) break;
    const inForeign = foreign > 0 || name === 'svg' || name === 'math';
    tags.push({ name, start: lt, end: j, attrsEnd, attrs, selfClosing, foreign: inForeign });
    if ((name === 'svg' || name === 'math') && !selfClosing) foreign++;
    i = j;
    if (!inForeign && RAW_TEXT.has(name)) {
      const re = new RegExp(`</${escRe(name)}[\\s/>]`, 'ig');
      re.lastIndex = j;
      const m = re.exec(html);
      i = m ? m.index : n;
    }
  }
  return tags;
}

interface TextEdit {
  start: number;
  end: number;
  text: string;
}
const applyEdits = (html: string, edits: TextEdit[]) => [...edits].sort((a, b) => b.start - a.start).reduce((h, e) => h.slice(0, e.start) + e.text + h.slice(e.end), html);
const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/\u00a0/g, '&nbsp;');
function attrEdit(tag: Tag, name: string, value: string): TextEdit {
  const a = tag.attrs.find((x) => x.name === name);
  const text = `${name}="${escAttr(value)}"`;
  return a ? { start: a.start, end: a.end, text } : { start: tag.attrsEnd, end: tag.attrsEnd, text: ` ${text}` };
}
/** The one start tag carrying this id, if it is the element the parser found. */
function tagOf(tags: Tag[], id: string, el: Element): Tag | null {
  const hits = tags.filter((t) => t.attrs.find((a) => a.name === 'data-sx')?.value === id);
  return hits.length === 1 && hits[0].name === el.localName.toLowerCase() ? hits[0] : null;
}
/** Where an element's text starts and ends (its end tag found; a self-closing SVG element is its tag). */
function spanOf(html: string, tag: Tag): [number, number] | null {
  if (tag.selfClosing && tag.foreign) return [tag.start, tag.end];
  const re = new RegExp(`</${escRe(tag.name)}[\\s/>]`, 'ig');
  re.lastIndex = tag.end;
  const m = re.exec(html);
  if (!m) return null;
  const close = html.indexOf('>', m.index);
  return [tag.start, close < 0 ? html.length : close + 1];
}
/** The edited text when it is the same document as the edit made on the parsed one; else that one, written out. */
function commit(spliced: string | null, edited: Document, parse: Parse): string {
  const want = edited.body.innerHTML;
  if (spliced !== null && docOf(parse, spliced).body.innerHTML === want) return spliced;
  return want.trim();
}

/** The <path data-sx=id> given new path data; null when there is no such path or d is not path data. */
export function setPathD(html: string, id: string, d: string, parse: Parse): string | null {
  if (typeof html !== 'string' || typeof d !== 'string' || !PATH_DATA.test(d) || !parseData(d)) return null;
  const doc = docOf(parse, html);
  const el = byId(doc, id);
  if (!isPath(el)) return null;
  el.setAttribute('d', d);
  const tag = tagOf(scanTags(html), id, el);
  return commit(tag ? applyEdits(html, [attrEdit(tag, 'd', d)]) : null, doc, parse);
}

/** An element's transform up to its <svg>: its own and every group's around it. */
function matrixIn(el: Element, svg: Element): Mat {
  const chain: Element[] = [];
  for (let e: Element | null = el; e && e !== svg; e = e.parentElement) chain.push(e);
  return chain.reverse().reduce((m, e) => mul(m, parseTransform(e.getAttribute('transform'))), IDENTITY);
}
/** The fill rule a path is drawn with, from its own style or attribute or the nearest group's (CSS rules aside). */
function fillRuleOf(el: Element): FillRule {
  for (let e: Element | null = el; e; e = e.parentElement) {
    const st = /(?:^|;)\s*fill-rule\s*:\s*(nonzero|evenodd)/i.exec(e.getAttribute('style') ?? '');
    const v = (st?.[1] ?? e.getAttribute('fill-rule') ?? '').trim().toLowerCase();
    if (v === 'evenodd' || v === 'nonzero') return v;
    if (e.localName === 'svg') break;
  }
  return 'nonzero';
}

/**
 * Two <path>s of the same <svg> combined: a becomes the result (in its own coordinates, keeping its transform and
 * paint) and b is removed. Null when either is not a path, they are in different <svg>s, their data cannot be read,
 * or nothing would be left (shapes that do not overlap, intersected).
 */
export function combinePaths(html: string, a: string, b: string, op: BoolOp, parse: Parse): { html: string; id: string } | null {
  if (typeof html !== 'string' || a === b) return null;
  const doc = docOf(parse, html);
  const ea = byId(doc, a);
  const eb = byId(doc, b);
  if (!isPath(ea) || !isPath(eb)) return null;
  const svg = ea.closest('svg');
  if (!svg || svg !== eb.closest('svg')) return null;
  const A = parseData(ea.getAttribute('d') ?? '');
  const B = parseData(eb.getAttribute('d') ?? '');
  if (!A || !B) return null;
  let d: string;
  try {
    d = dOf(booleanBez(A, B, op, matrixIn(ea, svg), matrixIn(eb, svg), fillRuleOf(ea), fillRuleOf(eb)));
  } catch {
    return null;
  }
  if (!d) return null;
  ea.setAttribute('d', d);
  eb.remove();
  const tags = scanTags(html);
  const ta = tagOf(tags, a, ea);
  const tb = tagOf(tags, b, eb);
  const span = tb ? spanOf(html, tb) : null;
  const spliced = ta && span && (span[1] <= ta.start || span[0] >= ta.end) ? applyEdits(html, [attrEdit(ta, 'd', d), { start: span[0], end: span[1], text: '' }]) : null;
  return { html: commit(spliced, doc, parse), id: a };
}

/** A declaration set in a style attribute, the others kept as they were written (split at semicolons outside quotes
 * and brackets: a data address holds semicolons). */
function setDeclaration(style: string, prop: string, value: string): string {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < style.length; i++) {
    const c = style[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ';' && depth === 0) {
      parts.push(style.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(style.slice(start));
  const kept = parts.filter((p) => {
    const name = p.split(':')[0].trim().toLowerCase();
    return p.trim() && name !== prop && name !== `-webkit-${prop}`;
  });
  const base = kept.join(';').replace(/\s+$/, '');
  return base ? `${base}; ${prop}: ${value}` : `${prop}: ${value}`;
}

/** An element's size, when its inline style (px) or its width and height attributes say it. */
function sizeOf(el: Element): { w: number; h: number } | null {
  const st = el.getAttribute('style') ?? '';
  const px = (prop: string) => {
    const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*(\\d+(?:\\.\\d+)?)px\\s*(?:!important\\s*)?(?:;|$)`, 'i').exec(st);
    return m ? Number(m[1]) : NaN;
  };
  let w = px('width');
  let h = px('height');
  if (!(w > 0)) w = Number(el.getAttribute('width'));
  if (!(h > 0)) h = Number(el.getAttribute('height'));
  return w > 0 && h > 0 ? { w, h } : null;
}

/**
 * An element masked with a primitive, through clip-path in its style attribute. The primitive is drawn in the
 * element's box: the box given (the canvas measures it), else the size its inline style or attributes state, as an
 * exact path() (clipPathCss); when the size is not known, as a polygon in percentages, which fits the element at any
 * size. Null for an unknown element, an unknown kind, or a kind drawn as lines (it has no area to show).
 */
export function maskWith(html: string, target: string, shapeKind: string, parse: Parse, o: { box?: { w: number; h: number }; params?: Record<string, number> } = {}): string | null {
  const spec = PRIMITIVE_BY_KIND.get(shapeKind);
  if (typeof html !== 'string' || !spec || spec.stroked) return null;
  const doc = docOf(parse, html);
  const el = byId(doc, target);
  if (!el) return null;
  const box = o.box && o.box.w > 0 && o.box.h > 0 && Number.isFinite(o.box.w) && Number.isFinite(o.box.h) ? o.box : sizeOf(el);
  let clip: string;
  if (box) {
    const d = shapeD(shapeKind, box.w, box.h, o.params);
    if (!d) return null;
    clip = clipPathCss(d, { x: 0, y: 0, w: box.w, h: box.h }, box, spec.evenodd ? 'evenodd' : 'nonzero');
  } else {
    const b = shapeBez(shapeKind, 100, 100, o.params);
    if (!b) return null;
    const rings = flatten(b, 0.5)
      .rings.map((r) => simplifyPoints([...r, r[0]], 0.05).slice(0, -1))
      .filter((r) => r.length >= 3);
    clip = rings.length ? clipPolygon(rings) : 'none';
  }
  if (clip === 'none') return null;
  const style = setDeclaration(el.getAttribute('style') ?? '', 'clip-path', clip);
  el.setAttribute('style', style);
  const tag = tagOf(scanTags(html), target, el);
  return commit(tag ? applyEdits(html, [attrEdit(tag, 'style', style)]) : null, doc, parse);
}

const PAINT = /^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]{1,30}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([-\d\s.,%/a-zA-Z]{1,80}\)|url\(#[\w-]{1,60}\)|var\(--[\w-]{1,60}\))$/;

/**
 * A new shape on the artboard: an absolutely positioned <svg> at `at` (artboard px) holding one <path> of the
 * primitive, painted `fill` (a colour, url(#id), var(--token) or none). Shapes drawn as lines (line, arrow-line and
 * the like) take it as their stroke. It goes last in the fragment, so it is drawn on top, and takes the next free
 * ids: `id` names the <svg>, `pathId` its path. Null for an unknown kind, a box with no size, or a paint that is not one.
 */
export function insertShape(html: string, kind: string, at: { x: number; y: number; w: number; h: number }, fill: string, parse: Parse, params?: Record<string, number>): { html: string; id: string; pathId: string } | null {
  const spec = PRIMITIVE_BY_KIND.get(kind);
  if (typeof html !== 'string' || !spec || !at || ![at.x, at.y, at.w, at.h].every(Number.isFinite) || !(at.w > 0) || !(at.h > 0)) return null;
  const paint = typeof fill === 'string' ? fill.trim() : '';
  if (!PAINT.test(paint)) return null;
  const x = fmt(at.x, 2);
  const y = fmt(at.y, 2);
  const w = Math.max(1, Math.round(at.w * 100) / 100);
  const h = Math.max(1, Math.round(at.h * 100) / 100);
  const d = shapeD(kind, w, h, params);
  if (!d) return null;
  const doc = docOf(parse, html);
  let max = 0;
  for (const el of Array.from(doc.querySelectorAll('[data-sx]'))) {
    const m = /^e(\d{1,6})$/.exec(el.getAttribute('data-sx') ?? '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  if (max + 2 > 999999) return null;
  const id = `e${max + 1}`;
  const pathId = `e${max + 2}`;
  const p = escAttr(paint);
  const byStyle = paint.startsWith('var(');
  const paintAttrs = spec.stroked
    ? `${byStyle ? ` style="fill:none;stroke:${p}"` : ` fill="none" stroke="${p}"`} stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`
    : byStyle
      ? ` style="fill:${p}"`
      : ` fill="${p}"`;
  const markup = `<svg data-sx="${id}" viewBox="0 0 ${fmt(w, 2)} ${fmt(h, 2)}" preserveAspectRatio="none" style="position:absolute;left:${x}px;top:${y}px;width:${fmt(w, 2)}px;height:${fmt(h, 2)}px;overflow:visible"><path data-sx="${pathId}" d="${d}"${paintAttrs}${spec.evenodd ? ' fill-rule="evenodd"' : ''}></path></svg>`;
  const made = docOf(parse, markup).body.firstElementChild;
  if (!made) return null;
  doc.body.appendChild(doc.importNode(made, true));
  return { html: commit(html + markup, doc, parse), id, pathId };
}
