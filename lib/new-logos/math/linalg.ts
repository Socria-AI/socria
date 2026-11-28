// lib/new-logos/math/linalg.ts — LINEAR ALGEBRA with exact fractions, and every row operation shown.
//
// Matrices of rationals (exact while the numbers stay manageable): products, transposes, determinants, inverses, rank,
// reduced row echelon form with each elementary row operation recorded (so a person can follow, or check, the steps),
// systems of equations (unique, none, or infinitely many solutions — said which), eigenvalues of 2×2 exactly and of
// small matrices numerically, null spaces, and the geometry of a 2×2 transformation (what it does to the unit square).
//
// Pure: no I/O.

import { Q, type Rat } from './symbolic';

export type Matrix = Rat[][];
export const fromNumbers = (rows: number[][]): Matrix => rows.map((r) => r.map((v) => Q.fromNumber(v)));
export const toNumbers = (m: Matrix): number[][] => m.map((r) => r.map(Q.value));
export const ratText = (r: Rat) => (Q.exact(r) ? (r.q === 1 ? String(r.p) : `${r.p}/${r.q}`) : String(Number(Q.value(r).toPrecision(8))));
const copy = (m: Matrix): Matrix => m.map((r) => [...r]);
const zero = Q.of(0), one = Q.of(1);
export const identity = (n: number): Matrix => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? one : zero)));

export class MatrixError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MatrixError';
  }
}
const shape = (m: Matrix) => [m.length, m[0]?.length ?? 0] as const;
function check(m: Matrix) {
  if (!m.length || !m[0].length) throw new MatrixError('An empty matrix.');
  if (m.length > 12 || m[0].length > 12) throw new MatrixError('At most 12 by 12 here.');
  if (m.some((r) => r.length !== m[0].length)) throw new MatrixError('Every row needs the same number of entries.');
}

export function multiply(a: Matrix, b: Matrix): Matrix {
  check(a);
  check(b);
  const [n, k] = shape(a), [k2, m] = shape(b);
  if (k !== k2) throw new MatrixError(`A ${n}×${k} matrix cannot multiply a ${k2}×${m} one: the inner sizes must match.`);
  return Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => a[i].reduce((s, _, t) => Q.add(s, Q.mul(a[i][t], b[t][j])), zero)));
}
export const transpose = (a: Matrix): Matrix => a[0].map((_, j) => a.map((r) => r[j]));
export const addM = (a: Matrix, b: Matrix): Matrix => {
  if (a.length !== b.length || a[0].length !== b[0].length) throw new MatrixError('Only matrices of the same size add.');
  return a.map((r, i) => r.map((v, j) => Q.add(v, b[i][j])));
};
export const scaleM = (a: Matrix, k: Rat): Matrix => a.map((r) => r.map((v) => Q.mul(v, k)));

export type RowOp =
  | { op: 'swap'; i: number; j: number }
  | { op: 'scale'; i: number; k: Rat }
  | { op: 'add'; i: number; j: number; k: Rat }; // row i += k · row j

export function rowOpText(o: RowOp): string {
  const R = (i: number) => `R${i + 1}`;
  if (o.op === 'swap') return `${R(o.i)} ↔ ${R(o.j)}`;
  if (o.op === 'scale') return `${R(o.i)} → ${ratText(o.k)}·${R(o.i)}`;
  const neg = Q.value(o.k) < 0;
  return `${R(o.i)} → ${R(o.i)} ${neg ? '−' : '+'} ${ratText(neg ? Q.neg(o.k) : o.k)}·${R(o.j)}`;
}
export function applyRowOp(m: Matrix, o: RowOp): Matrix {
  const out = copy(m);
  if (o.op === 'swap') [out[o.i], out[o.j]] = [out[o.j], out[o.i]];
  else if (o.op === 'scale') out[o.i] = out[o.i].map((v) => Q.mul(v, o.k));
  else out[o.i] = out[o.i].map((v, c) => Q.add(v, Q.mul(o.k, out[o.j][c])));
  return out;
}

/** Reduced row echelon form by Gauss–Jordan elimination, with every step (and the matrix after it). */
export function rref(m: Matrix, augmented = 0): { result: Matrix; steps: { op: RowOp; after: Matrix }[]; pivots: number[] } {
  check(m);
  let a = copy(m);
  const steps: { op: RowOp; after: Matrix }[] = [];
  const pivots: number[] = [];
  const [rows, cols] = shape(a);
  let r = 0;
  for (let c = 0; c < cols - augmented && r < rows; c++) {
    let p = -1;
    for (let i = r; i < rows; i++) if (!Q.isZero(a[i][c])) { p = i; break; }
    if (p < 0) continue;
    const doOp = (o: RowOp) => {
      a = applyRowOp(a, o);
      steps.push({ op: o, after: copy(a) });
    };
    if (p !== r) doOp({ op: 'swap', i: r, j: p });
    if (!Q.isOne(a[r][c])) doOp({ op: 'scale', i: r, k: Q.inv(a[r][c]) });
    for (let i = 0; i < rows; i++) if (i !== r && !Q.isZero(a[i][c])) doOp({ op: 'add', i, j: r, k: Q.neg(a[i][c]) });
    pivots.push(c);
    r++;
  }
  return { result: a, steps, pivots };
}

export const rank = (m: Matrix) => rref(m).pivots.length;

/** The determinant, exactly (by elimination). */
export function det(m: Matrix): Rat {
  check(m);
  const [n, k] = shape(m);
  if (n !== k) throw new MatrixError('Only a square matrix has a determinant.');
  let a = copy(m);
  let d = one;
  for (let c = 0; c < n; c++) {
    let p = -1;
    for (let i = c; i < n; i++) if (!Q.isZero(a[i][c])) { p = i; break; }
    if (p < 0) return zero;
    if (p !== c) {
      [a[p], a[c]] = [a[c], a[p]];
      d = Q.neg(d);
    }
    d = Q.mul(d, a[c][c]);
    for (let i = c + 1; i < n; i++) {
      const f = Q.mul(a[i][c], Q.inv(a[c][c]));
      a[i] = a[i].map((v, j) => Q.add(v, Q.neg(Q.mul(f, a[c][j]))));
    }
    a = a.map((r) => [...r]);
  }
  return d;
}

/** The inverse, by row reducing [A | I]; a singular matrix is said to be one. */
export function inverse(m: Matrix): { inverse: Matrix; steps: { op: RowOp; after: Matrix }[] } {
  check(m);
  const [n, k] = shape(m);
  if (n !== k) throw new MatrixError('Only a square matrix can have an inverse.');
  const aug = m.map((r, i) => [...r, ...identity(n)[i]]);
  const { result, steps, pivots } = rref(aug, n);
  if (pivots.length < n) throw new MatrixError('This matrix is singular (its determinant is 0): it has no inverse.');
  return { inverse: result.map((r) => r.slice(n)), steps };
}

export type SystemSolution =
  | { kind: 'unique'; x: Rat[] }
  | { kind: 'infinite'; particular: Rat[]; free: number[]; basis: Rat[][] }
  | { kind: 'none'; why: string };

/** A x = b: one solution, none (and which equation contradicts), or infinitely many (a particular solution plus the
 *  null space, with which variables are free). */
export function solveSystem(a: Matrix, b: Rat[]): SystemSolution & { steps: { op: RowOp; after: Matrix }[] } {
  check(a);
  if (b.length !== a.length) throw new MatrixError('The right-hand side needs one value per equation.');
  const n = a[0].length;
  const { result, steps, pivots } = rref(a.map((r, i) => [...r, b[i]]), 1);
  for (let i = 0; i < result.length; i++) {
    if (result[i].slice(0, n).every(Q.isZero) && !Q.isZero(result[i][n])) return { kind: 'none', why: `Row ${i + 1} reduces to 0 = ${ratText(result[i][n])}: the equations contradict each other.`, steps };
  }
  if (pivots.length === n) return { kind: 'unique', x: pivots.map((_, i) => result[i][n]), steps };
  const free = Array.from({ length: n }, (_, j) => j).filter((j) => !pivots.includes(j));
  const particular: Rat[] = Array.from({ length: n }, () => zero);
  pivots.forEach((c, i) => (particular[c] = result[i][n]));
  const basis = free.map((f) => {
    const v: Rat[] = Array.from({ length: n }, (_, j) => (j === f ? one : zero));
    pivots.forEach((c, i) => (v[c] = Q.neg(result[i][f])));
    return v;
  });
  return { kind: 'infinite', particular, free, basis, steps };
}

/** A basis for the null space (vectors x with A x = 0). */
export function nullSpace(a: Matrix): Rat[][] {
  const s = solveSystem(a, a.map(() => zero));
  return s.kind === 'infinite' ? s.basis : [];
}

/** Eigenvalues: exact for 2×2 (real or complex), numerical (QR iteration) for larger matrices. */
export function eigen(m: Matrix): { values: { re: number; im: number }[]; exact2x2?: { trace: Rat; det: Rat; disc: Rat }; vectors?: number[][]; note: string } {
  check(m);
  const [n, k] = shape(m);
  if (n !== k) throw new MatrixError('Only a square matrix has eigenvalues.');
  if (n === 2) {
    const tr = Q.add(m[0][0], m[1][1]), d = det(m);
    const disc = Q.add(Q.mul(tr, tr), Q.neg(Q.mul(Q.of(4), d)));
    const t = Q.value(tr), dv = Q.value(disc);
    const values = dv >= 0 ? [{ re: (t - Math.sqrt(dv)) / 2, im: 0 }, { re: (t + Math.sqrt(dv)) / 2, im: 0 }] : [{ re: t / 2, im: -Math.sqrt(-dv) / 2 }, { re: t / 2, im: Math.sqrt(-dv) / 2 }];
    const a = toNumbers(m);
    const vectors = dv >= 0 ? values.map(({ re }) => { const v = Math.abs(a[0][1]) > 1e-12 ? [a[0][1], re - a[0][0]] : Math.abs(a[1][0]) > 1e-12 ? [re - a[1][1], a[1][0]] : re === a[0][0] ? [1, 0] : [0, 1]; const len = Math.hypot(v[0], v[1]) || 1; return [v[0] / len, v[1] / len]; }) : undefined;
    return { values, exact2x2: { trace: tr, det: d, disc }, ...(vectors ? { vectors } : {}), note: 'From the characteristic equation λ² − (trace)λ + det = 0, exactly.' };
  }
  // QR iteration (unshifted, enough for the small, well-behaved matrices of a first course)
  let A = toNumbers(m);
  for (let it = 0; it < 500; it++) {
    const { q, r } = qr(A);
    A = r.map((row, i) => q[0].map((_, j) => row.reduce((s, v, t) => s + v * q[t][j], 0)));
  }
  const values: { re: number; im: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (i < n - 1 && Math.abs(A[i + 1][i]) > 1e-8) {
      const a = A[i][i], b = A[i][i + 1], c = A[i + 1][i], d = A[i + 1][i + 1];
      const tr = a + d, dt = a * d - b * c, disc = tr * tr - 4 * dt;
      if (disc < 0) values.push({ re: tr / 2, im: -Math.sqrt(-disc) / 2 }, { re: tr / 2, im: Math.sqrt(-disc) / 2 });
      else values.push({ re: (tr - Math.sqrt(disc)) / 2, im: 0 }, { re: (tr + Math.sqrt(disc)) / 2, im: 0 });
      i++;
    } else values.push({ re: A[i][i], im: 0 });
  }
  return { values: values.map((v) => ({ re: clean(v.re), im: clean(v.im) })).sort((p, q) => p.re - q.re), note: 'Found numerically (QR iteration).' };
}
const clean = (v: number) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v);
function qr(A: number[][]): { q: number[][]; r: number[][] } {
  const n = A.length;
  const q: number[][] = A.map((r) => r.map(() => 0));
  const r: number[][] = A.map((row) => row.map(() => 0));
  const cols = A[0].map((_, j) => A.map((row) => row[j]));
  const qs: number[][] = [];
  cols.forEach((v, j) => {
    let u = [...v];
    qs.forEach((e, i) => {
      const d = v.reduce((s, x, t) => s + x * e[t], 0);
      r[i][j] = d;
      u = u.map((x, t) => x - d * e[t]);
    });
    const len = Math.hypot(...u);
    r[j][j] = len;
    const e = len > 1e-14 ? u.map((x) => x / len) : u.map(() => 0);
    qs.push(e);
    for (let t = 0; t < n; t++) q[t][j] = e[t];
  });
  return { q, r };
}

/** What a 2×2 matrix does to the plane: the unit square's image, its area scale (the determinant), orientation. */
export function transform2(m: Matrix): { square: [number, number][]; e1: [number, number]; e2: [number, number]; area: number; flips: boolean; words: string } {
  const a = toNumbers(m);
  if (a.length !== 2 || a[0].length !== 2) throw new MatrixError('A transformation of the plane needs a 2×2 matrix.');
  const apply = ([x, y]: [number, number]): [number, number] => [a[0][0] * x + a[0][1] * y, a[1][0] * x + a[1][1] * y];
  const d = Q.value(det(m));
  const words = d === 0 ? 'It flattens the plane onto a line or a point (determinant 0): it cannot be undone.' : `It scales areas by ${Number(Math.abs(d).toPrecision(6))}${d < 0 ? ' and flips orientation' : ''}.`;
  return { square: [[0, 0], [1, 0], [1, 1], [0, 1]].map((p) => apply(p as [number, number])), e1: apply([1, 0]), e2: apply([0, 1]), area: Math.abs(d), flips: d < 0, words };
}

export const vecDot = (u: number[], v: number[]) => u.reduce((s, x, i) => s + x * v[i], 0);
export const vecCross = (u: number[], v: number[]): number[] => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
export const vecNorm = (u: number[]) => Math.hypot(...u);
/** The projection of u onto v. */
export const project = (u: number[], v: number[]) => {
  const k = vecDot(u, v) / vecDot(v, v);
  return v.map((x) => x * k);
};
