// lib/new-logos/space.ts — SOLIDS AS MATHEMATICS: what a 3D space shows, worked out from the shared scope.
//
// Every dimension of a solid is an expression over the model's variables, so the sphere beside a circle has the
// circle's radius because both read r. What is drawn, and what is measured — volume, surface area, the cross-section
// a slicing plane cuts — come from the same evaluated numbers: the formulas a first course gives (a sphere's 4/3·πr³),
// and, for a solid of revolution, π∫f(x)² dx by the same Simpson's rule the expression language's integral uses.
// Nothing is estimated from the mesh.
//
// Axes are the mathematician's: z is up. A cylinder, cone or prism stands on its base at (x, y, z) and rises by h;
// a sphere, cube or box is centred at (x, y, z).
//
// Pure: no I/O, no rendering. The caller passes how to evaluate an expression (lib/new-logos/compose.ts evalIn).

import type { Axis3, Solid, SolidKind, SpaceData } from './primitives';
import { INTEGRAL_PANELS, formatNumber } from './expr';

/** Evaluate an expression in the model's scope (with some names bound locally); NaN with the reason when it fails. */
export type Ev = (src: string, locals?: Record<string, number>) => { value: number; error: string | null };

export type Vec3 = [number, number, number];

export interface EvalSolid {
  id: string;
  kind: SolidKind;
  label: string;
  style: Solid['style'];
  /** r, h, a, w, d, n, x0, x1, y0, y1, turn, at — those the kind uses, as numbers */
  dims: Record<string, number>;
  pos: Vec3;
  /** a vector's tip */
  tip?: Vec3;
  expr?: string;
  axis: Axis3;
  /** why it cannot be drawn as it is, in words */
  error?: string;
}

const KIND_WORD: Record<SolidKind, string> = {
  sphere: 'sphere',
  cube: 'cube',
  box: 'box',
  cylinder: 'cylinder',
  cone: 'cone',
  prism: 'prism',
  plane: 'plane',
  vector: 'vector',
  point: 'point',
  surface: 'surface',
  revolve: 'solid of revolution',
  curve: 'curve',
};
export const solidWord = (k: SolidKind) => KIND_WORD[k];

/** What each kind needs, and its default when not given. */
const NEEDS: Record<SolidKind, [string, number][]> = {
  sphere: [['r', 1]],
  cube: [['a', 1]],
  box: [['w', 1], ['d', 1], ['h', 1]],
  cylinder: [['r', 1], ['h', 2]],
  cone: [['r', 1], ['h', 2]],
  prism: [['r', 1], ['h', 2], ['n', 6]],
  plane: [['at', 0]],
  vector: [],
  point: [['r', 0.08]],
  surface: [['x0', -3], ['x1', 3], ['y0', -3], ['y1', 3]],
  revolve: [['x0', 0], ['x1', 2], ['turn', 1]],
  curve: [['x0', 0], ['x1', 2]],
};
const POSITIVE = new Set(['r', 'h', 'a', 'w', 'd']);

/** A solid's expressions, worked out now. */
export function evalSolid(s: Solid, ev: Ev): EvalSolid {
  const dims: Record<string, number> = {};
  let error: string | undefined;
  const num = (src: string | undefined, dflt: number, name: string): number => {
    if (!src) return dflt;
    const r = ev(src);
    if (r.error || !Number.isFinite(r.value)) {
      error ??= `${name}: ${r.error ?? 'not a number'}`;
      return dflt;
    }
    return r.value;
  };
  for (const [k, d] of NEEDS[s.kind]) {
    dims[k] = num((s as unknown as Record<string, string | undefined>)[k], d, k);
    if (POSITIVE.has(k) && !(dims[k] > 0)) error ??= `${k} must be more than 0 (it is ${formatNumber(dims[k])})`;
  }
  if (s.kind === 'prism') {
    dims.n = Math.round(dims.n);
    if (dims.n < 3 || dims.n > 64) error ??= 'a prism has 3 to 64 sides';
  }
  if (s.kind === 'revolve') dims.turn = Math.max(0, Math.min(1, dims.turn));
  const pos: Vec3 = [num(s.x, 0, 'x'), num(s.y, 0, 'y'), num(s.z, 0, 'z')];
  const out: EvalSolid = { id: s.id, kind: s.kind, label: s.label, style: s.style, dims, pos, axis: s.axis ?? (s.kind === 'plane' ? 'z' : 'x') };
  if (s.kind === 'vector') out.tip = [num(s.tx, 1, 'x'), num(s.ty, 0, 'y'), num(s.tz, 0, 'z')];
  if (s.kind === 'surface' || s.kind === 'revolve' || s.kind === 'curve') {
    if (!s.expr) error ??= 'it needs a function';
    else {
      out.expr = s.expr;
      // one value, to say early when the function cannot be read
      const probe = s.kind === 'surface' ? ev(s.expr, { x: (dims.x0 + dims.x1) / 2, y: (dims.y0 + dims.y1) / 2 }) : ev(s.expr, { x: (dims.x0 + dims.x1) / 2 });
      if (probe.error) error ??= probe.error;
      if (!(dims.x1 > dims.x0)) error ??= 'the range must run from smaller to larger';
    }
  }
  if (error) out.error = error;
  return out;
}

/** Simpson's rule over [a, b], the same rule as integral(…) in the expression language. */
export function simpson(f: (t: number) => number, a: number, b: number, m = INTEGRAL_PANELS): number {
  if (a === b) return 0;
  const h = (b - a) / m;
  let s = f(a) + f(b);
  for (let k = 1; k < m; k++) s += (k % 2 ? 4 : 2) * f(a + k * h);
  return (s * h) / 3;
}

/** A regular n-gon's corners, circumradius r, centred at the origin, a corner on the positive x-axis. */
export function polygon(n: number, r: number): [number, number][] {
  return Array.from({ length: n }, (_, k) => [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n)] as [number, number]);
}
const polygonArea = (n: number, r: number) => 0.5 * n * r * r * Math.sin((2 * Math.PI) / n);

export interface Measures {
  volume?: number;
  /** total surface area (a solid of revolution: the curved surface only) */
  area?: number;
  length?: number;
}

/** Volume and surface area (or a vector's length), from the solid's own formulas. */
export function measureSolid(es: EvalSolid, ev: Ev): Measures {
  if (es.error) return {};
  const { r, h, a, w, d, n } = es.dims;
  switch (es.kind) {
    case 'sphere':
      return { volume: (4 / 3) * Math.PI * r ** 3, area: 4 * Math.PI * r * r };
    case 'cube':
      return { volume: a ** 3, area: 6 * a * a };
    case 'box':
      return { volume: w * d * h, area: 2 * (w * d + w * h + d * h) };
    case 'cylinder':
      return { volume: Math.PI * r * r * h, area: 2 * Math.PI * r * (r + h) };
    case 'cone':
      return { volume: (Math.PI * r * r * h) / 3, area: Math.PI * r * (r + Math.hypot(r, h)) };
    case 'prism': {
      const base = polygonArea(n, r);
      const side = 2 * r * Math.sin(Math.PI / n);
      return { volume: base * h, area: 2 * base + n * side * h };
    }
    case 'vector': {
      const t = es.tip as Vec3;
      return { length: Math.hypot(t[0] - es.pos[0], t[1] - es.pos[1], t[2] - es.pos[2]) };
    }
    case 'revolve': {
      const f = fnOf(es, ev);
      const { x0, x1, turn } = es.dims;
      const volume = turn * Math.PI * simpson((x) => f(x) ** 2, x0, x1);
      const dx = (x1 - x0) * 1e-5;
      const area = turn * 2 * Math.PI * simpson((x) => Math.abs(f(x)) * Math.sqrt(1 + ((f(x + dx) - f(x - dx)) / (2 * dx)) ** 2), x0, x1);
      return { volume, ...(Number.isFinite(area) ? { area } : {}) };
    }
    default:
      return {};
  }
}

/** y = f(x) for a revolve or a curve (NaN where it is not defined). */
export function fnOf(es: EvalSolid, ev: Ev): (x: number) => number {
  const src = es.expr ?? '';
  return (x: number) => {
    const r = ev(src, { x });
    return r.error ? NaN : r.value;
  };
}

export interface Section {
  area: number;
  shape: 'circle' | 'rect' | 'polygon' | 'region' | 'sector';
  /** a circle's radius; a rectangle's sides */
  r?: number;
  w?: number;
  h?: number;
}

const idx = (axis: Axis3) => (axis === 'x' ? 0 : axis === 'y' ? 1 : 2);

/** The cross-section a plane perpendicular to `axis` at `at` cuts from a solid: null when it misses, or when this
 *  slice of this solid is not one worked out here (said so by the caller). */
export function crossSection(es: EvalSolid, axis: Axis3, at: number, ev: Ev): Section | null | 'unsupported' {
  if (es.error) return null;
  const k = idx(axis);
  const c = es.pos;
  const { r, h, a, w, d, n } = es.dims;
  switch (es.kind) {
    case 'sphere': {
      const dd = at - c[k];
      if (Math.abs(dd) >= r) return null;
      const rr = Math.sqrt(r * r - dd * dd);
      return { shape: 'circle', r: rr, area: Math.PI * rr * rr };
    }
    case 'cube':
    case 'box': {
      const size: Vec3 = es.kind === 'cube' ? [a, a, a] : [w, d, h];
      if (Math.abs(at - c[k]) > size[k] / 2) return null;
      const [p, q] = [0, 1, 2].filter((j) => j !== k).map((j) => size[j]);
      return { shape: 'rect', w: p, h: q, area: p * q };
    }
    case 'cylinder':
    case 'cone':
    case 'prism': {
      const z0 = c[2];
      if (axis === 'z') {
        if (at < z0 || at > z0 + h) return null;
        if (es.kind === 'cylinder') return { shape: 'circle', r, area: Math.PI * r * r };
        if (es.kind === 'cone') {
          const rr = r * (1 - (at - z0) / h);
          return { shape: 'circle', r: rr, area: Math.PI * rr * rr };
        }
        return { shape: 'polygon', area: polygonArea(n, r) };
      }
      // a vertical plane, at a distance from the axis
      const off = at - c[k];
      if (es.kind === 'cylinder') {
        if (Math.abs(off) >= r) return null;
        const chord = 2 * Math.sqrt(r * r - off * off);
        return { shape: 'rect', w: chord, h, area: chord * h };
      }
      if (es.kind === 'cone') {
        if (Math.abs(off) >= r) return null;
        // at height s the cone's radius is r(1 − s/h); the plane cuts a chord wherever that radius passes it
        const top = h * (1 - Math.abs(off) / r);
        const area = simpson((s) => {
          const rho = r * (1 - s / h);
          return rho > Math.abs(off) ? 2 * Math.sqrt(rho * rho - off * off) : 0;
        }, 0, top);
        return { shape: 'region', area };
      }
      const chord = chordOfPolygon(polygon(n, r), axis === 'x' ? 0 : 1, off);
      return chord > 0 ? { shape: 'rect', w: chord, h, area: chord * h } : null;
    }
    case 'revolve': {
      if (es.axis !== 'x' || axis !== 'x') return 'unsupported';
      const { x0, x1, turn } = es.dims;
      if (at < x0 || at > x1) return null;
      const rr = Math.abs(fnOf(es, ev)(at));
      if (!Number.isFinite(rr)) return null;
      return { shape: turn < 1 ? 'sector' : 'circle', r: rr, area: turn * Math.PI * rr * rr };
    }
    default:
      return 'unsupported';
  }
}

/** The length of the chord a line (coordinate `along` = off) cuts through a convex polygon. */
function chordOfPolygon(pts: [number, number][], along: 0 | 1, off: number): number {
  const hits: number[] = [];
  const other = along === 0 ? 1 : 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const [a, b] = [p[along], q[along]];
    if ((a - off) * (b - off) > 0 || a === b) continue;
    const t = (off - a) / (b - a);
    hits.push(p[other] + t * (q[other] - p[other]));
  }
  return hits.length >= 2 ? Math.max(...hits) - Math.min(...hits) : 0;
}

/** z = f(x, y) on a grid: rows over y, columns over x (NaN where it is not defined). */
export function surfaceGrid(es: EvalSolid, ev: Ev, n = 40): { xs: number[]; ys: number[]; z: number[][]; zmin: number; zmax: number } {
  const { x0, x1, y0, y1 } = es.dims;
  const xs = Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n);
  const ys = Array.from({ length: n + 1 }, (_, j) => y0 + ((y1 - y0) * j) / n);
  let zmin = Infinity, zmax = -Infinity;
  const src = es.expr ?? '';
  const z = ys.map((y) =>
    xs.map((x) => {
      const r = ev(src, { x, y });
      const v = r.error || !Number.isFinite(r.value) ? NaN : r.value;
      if (Number.isFinite(v)) (zmin = Math.min(zmin, v)), (zmax = Math.max(zmax, v));
      return v;
    })
  );
  return { xs, ys, z, zmin, zmax };
}

/** A profile y = f(x) sampled: the radius of a solid of revolution along its axis. */
export function profile(es: EvalSolid, ev: Ev, n = 96): [number, number][] {
  const f = fnOf(es, ev);
  const { x0, x1 } = es.dims;
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / n;
    return [x, f(x)] as [number, number];
  });
}

/** The size of what is shown: half the side of the box that holds it all (for the camera). */
export function extentOf(solids: EvalSolid[], ev: Ev): number {
  let m = 1;
  const grow = (v: number) => Number.isFinite(v) && (m = Math.max(m, Math.abs(v)));
  for (const s of solids) {
    if (s.error) continue;
    const { r, h, a, w, d } = s.dims;
    const p = s.pos;
    switch (s.kind) {
      case 'sphere':
      case 'point':
        p.forEach((v) => grow(Math.abs(v) + r));
        break;
      case 'cube':
        p.forEach((v) => grow(Math.abs(v) + a / 2));
        break;
      case 'box':
        [w, d, h].forEach((v, k) => grow(Math.abs(p[k]) + v / 2));
        break;
      case 'cylinder':
      case 'cone':
      case 'prism':
        grow(Math.abs(p[0]) + r), grow(Math.abs(p[1]) + r), grow(Math.abs(p[2]) + h);
        break;
      case 'vector':
        (s.tip ?? [0, 0, 0]).forEach(grow), p.forEach(grow);
        break;
      case 'surface': {
        const g = surfaceGrid(s, ev, 12);
        [s.dims.x0, s.dims.x1, s.dims.y0, s.dims.y1, g.zmin, g.zmax].forEach(grow);
        break;
      }
      case 'revolve':
      case 'curve': {
        const pr = profile(s, ev, 24);
        pr.forEach(([x, y]) => (grow(x), grow(y)));
        break;
      }
      default:
        break;
    }
  }
  return m;
}

const f = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : formatNumber(v, 4));

/** One solid in words, with what it measures. */
export function describeSolid(es: EvalSolid, ev: Ev): string {
  const name = es.label ? `“${es.label}”: ` : '';
  if (es.error) return `${name}a ${solidWord(es.kind)} that cannot be drawn (${es.error})`;
  const m = measureSolid(es, ev);
  const { r, h, a, w, d, n } = es.dims;
  const size: Record<SolidKind, string> = {
    sphere: `of radius ${f(r)}`,
    cube: `of side ${f(a)}`,
    box: `${f(w)} by ${f(d)} by ${f(h)}`,
    cylinder: `of radius ${f(r)} and height ${f(h)}`,
    cone: `of radius ${f(r)} and height ${f(h)}`,
    prism: `with ${n} sides, circumradius ${f(r)} and height ${f(h)}`,
    plane: `perpendicular to ${es.axis} at ${f(es.dims.at)}`,
    vector: es.tip ? `from (${es.pos.map(f).join(', ')}) to (${es.tip.map(f).join(', ')})` : '',
    point: `at (${es.pos.map(f).join(', ')})`,
    surface: `z = ${es.expr} for x from ${f(es.dims.x0)} to ${f(es.dims.x1)}, y from ${f(es.dims.y0)} to ${f(es.dims.y1)}`,
    revolve: `y = ${es.expr} turned about the ${es.axis}-axis${es.dims.turn < 1 ? ` (${Math.round(es.dims.turn * 100)}% of a turn)` : ''}, x from ${f(es.dims.x0)} to ${f(es.dims.x1)}`,
    curve: `y = ${es.expr} for x from ${f(es.dims.x0)} to ${f(es.dims.x1)}`,
  };
  const meas = [m.volume !== undefined ? `volume ${f(m.volume)}` : '', m.area !== undefined ? `surface area ${f(m.area)}` : '', m.length !== undefined ? `length ${f(m.length)}` : ''].filter(Boolean);
  return `${name}${es.style === 'ghost' ? 'faintly, ' : ''}a ${solidWord(es.kind)} ${size[es.kind]}${meas.length ? ` (${meas.join(', ')})` : ''}`;
}

/** A whole space in words: each solid, and the cross-section a slicing plane cuts. */
export function describeSpace(d: SpaceData, ev: Ev): string {
  const solids = d.solids.map((s) => evalSolid(s, ev));
  const parts = solids.map((s) => describeSolid(s, ev));
  if (d.slice) {
    const at = ev(d.slice.at);
    const cut = Number.isFinite(at.value) ? solids.map((s) => ({ s, c: crossSection(s, d.slice!.axis, at.value, ev) })).filter((x) => x.c && x.c !== 'unsupported') : [];
    parts.push(
      `a slicing plane at ${d.slice.axis} = ${f(at.value)}${cut.length ? `, cutting ${cut.map(({ s, c }) => `a ${(c as Section).shape} of area ${f((c as Section).area)} from the ${solidWord(s.kind)}`).join('; ')}` : ', cutting nothing'}`
    );
  }
  return parts.join('; ') || 'empty';
}
