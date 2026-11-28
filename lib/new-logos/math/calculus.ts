// lib/new-logos/math/calculus.ts — LIMITS, INTEGRALS AND THE ANALYSIS OF FUNCTIONS, exactly where the rules allow and
// numerically otherwise — and every answer says which.
//
//   limit          by substitution where the function is continuous, by L'Hôpital's rule for 0/0 and ∞/∞, and
//                  otherwise by approaching the point numerically (one-sided, two-sided, at infinity); a limit that
//                  does not exist is said not to, with why (the sides disagree, it grows without bound, it oscillates)
//   antiderivative by rules: linearity, powers, e^(kx), a^x, sin, cos, sec², 1/x, 1/(1+x²), 1/√(1−x²), and a linear
//                  inner function; otherwise "not found by these rules", never invented
//   integral       exactly by the antiderivative when the integrand is continuous on the interval, otherwise by adaptive
//                  Simpson's rule with an error estimate; improper integrals by approach, divergence reported
//   analysis       roots, critical points, extrema, inflection points, where a function increases, tangents,
//                  secants, Riemann sums, Taylor polynomials, partial sums, Euler and Runge–Kutta for ODEs
//
// Pure: no I/O.

import { add, compile, contains, derivative, div, exact, fn, mul, neg, num, ONE, pow, ratFromNumber, ratValue, realRoots, show, simplify, sub, substitute, sym, Unsupported, value, ZERO, type E, type Rat } from './symbolic';

export type Outcome<T> =
  | { kind: 'exact'; value: T; note?: string }
  | { kind: 'approx'; value: T; note: string; error?: number }
  | { kind: 'none'; note: string }
  | { kind: 'unsupported'; note: string };

const isNum = (e: E): e is { k: 'num'; r: Rat } => e.k === 'num';
const finite = Number.isFinite;

/** A number as the simplest fraction within a tolerance, for reporting a numerical result that is clearly 1/3. */
export function nice(v: number, tol = 1e-9): { v: number; text: string } {
  if (!finite(v)) return { v, text: v > 0 ? '∞' : v < 0 ? '−∞' : 'undefined' };
  const r = Math.round(v);
  if (Math.abs(v - r) < tol * Math.max(1, Math.abs(v))) return { v: r, text: String(r) };
  for (let q = 2; q <= 64; q++) {
    const p = Math.round(v * q);
    if (Math.abs(v - p / q) < tol * Math.max(1, Math.abs(v))) return { v: p / q, text: `${p}/${q}` };
  }
  return { v, text: String(Number(v.toPrecision(10))) };
}

// ── limits ───────────────────────────────────────────────────────────

export type Approach = number | 'inf' | '-inf';
export type LimitResult =
  | { kind: 'exact'; value: E; how: 'substitution' | 'lhopital'; note?: string }
  | { kind: 'approx'; value: number; note: string }
  | { kind: 'infinite'; sign: 1 | -1; note: string }
  | { kind: 'none'; note: string; left?: number; right?: number }
  | { kind: 'unsupported'; note: string };

/** numerator and denominator of a product (factors with negative whole-number powers below the line) */
function fraction(e: E): { top: E; bottom: E } | null {
  if (e.k !== 'mul' && e.k !== 'pow') return null;
  const fs = e.k === 'mul' ? e.fs : [e];
  const c = e.k === 'mul' ? e.c : { p: 1, q: 1 };
  const top: E[] = [{ k: 'num', r: c }];
  const bottom: E[] = [];
  for (const f of fs) {
    if (f.k === 'pow' && isNum(f.e) && ratValue(f.e.r) < 0) bottom.push(pow(f.b, { k: 'num', r: { p: -(f.e.r as { p: number }).p, q: (f.e.r as { q: number }).q } }));
    else top.push(f);
  }
  return bottom.length ? { top: mul(...top), bottom: mul(...bottom) } : null;
}

function approach(f: (v: number) => number, a: Approach, side: 1 | -1): { kind: 'value'; v: number } | { kind: 'inf'; sign: 1 | -1 } | { kind: 'none' } {
  const xs: number[] = [];
  for (let k = 1; k <= 9; k++) xs.push(a === 'inf' ? 10 ** k : a === '-inf' ? -(10 ** k) : a + side * 10 ** -k);
  const ys = xs.map(f);
  const tail = ys.slice(-5);
  if (tail.some((y) => !finite(y))) {
    if (tail.every((y) => y === Infinity)) return { kind: 'inf', sign: 1 };
    if (tail.every((y) => y === -Infinity)) return { kind: 'inf', sign: -1 };
    return { kind: 'none' };
  }
  // growing without bound with one sign
  const grows = tail.every((y, i) => i === 0 || Math.abs(y) > Math.abs(tail[i - 1]) * 1.5) && Math.abs(tail[tail.length - 1]) > 1e6;
  if (grows && tail.every((y) => Math.sign(y) === Math.sign(tail[0]))) return { kind: 'inf', sign: tail[0] > 0 ? 1 : -1 };
  // settling: the last steps differ less and less
  const d = tail.slice(1).map((y, i) => Math.abs(y - tail[i]));
  const last = tail[tail.length - 1];
  if (d[d.length - 1] <= 1e-6 * Math.max(1, Math.abs(last)) && d[d.length - 1] <= d[0] + 1e-12) return { kind: 'value', v: last };
  return { kind: 'none' };
}

export function limit(e: E, x: string, a: Approach, side: 'both' | 'left' | 'right' = 'both'): LimitResult {
  const f = compile(e, x);
  if (!f) return { kind: 'unsupported', note: 'That cannot be evaluated.' };
  // substitution, where the function is defined and continuous there
  if (typeof a === 'number') {
    const at = f(a);
    if (finite(at)) {
      const l = approach(f, a, -1), r = approach(f, a, 1);
      const near = (s: typeof l) => s.kind === 'value' && Math.abs(s.v - at) < 1e-5 * Math.max(1, Math.abs(at));
      if ((side === 'both' && near(l) && near(r)) || (side === 'left' && near(l)) || (side === 'right' && near(r))) {
        let v: E;
        try {
          v = simplify(substitute(e, x, numE(a)));
        } catch {
          v = num(at);
        }
        return { kind: 'exact', value: isNum(v) || !contains(v, x) ? v : numE(at), how: 'substitution' };
      }
    }
    // 0/0 or ∞/∞: L'Hôpital's rule, a few times at most
    const fr = fraction(e);
    if (fr) {
      let top = fr.top, bottom = fr.bottom;
      for (let k = 0; k < 4; k++) {
        const t = value(substitute(top, x, numE(a))), b = value(substitute(bottom, x, numE(a)));
        const indeterminate = (Math.abs(t) < 1e-12 && Math.abs(b) < 1e-12) || (!finite(t) && !finite(b));
        if (!indeterminate) {
          if (k === 0) break;
          if (finite(t) && finite(b) && Math.abs(b) > 1e-12) {
            let v: E;
            try {
              v = simplify(div(substitute(top, x, numE(a)), substitute(bottom, x, numE(a))));
            } catch {
              v = num(t / b);
            }
            return { kind: 'exact', value: v, how: 'lhopital', note: `By L'Hôpital's rule (${k === 1 ? 'once' : `${k} times`}): the limit of the derivatives' ratio.` };
          }
          break;
        }
        try {
          top = derivative(top, x);
          bottom = derivative(bottom, x);
        } catch {
          break;
        }
      }
    }
  }
  const sides = side === 'both' ? [-1, 1] : side === 'left' ? [-1] : [1];
  if (a === 'inf') sides.splice(0, sides.length, 1);
  if (a === '-inf') sides.splice(0, sides.length, -1);
  const found = sides.map((s) => approach(f, a, s as 1 | -1));
  if (found.every((r) => r.kind === 'inf') && found.every((r) => r.kind === 'inf' && r.sign === (found[0] as { sign: 1 | -1 }).sign)) {
    const sign = (found[0] as { sign: 1 | -1 }).sign;
    return { kind: 'infinite', sign, note: `It grows without bound${sign < 0 ? ' (negatively)' : ''}: the limit is ${sign < 0 ? '−∞' : '∞'}, which means it does not exist as a number.` };
  }
  if (found.every((r) => r.kind === 'value')) {
    const vs = found.map((r) => (r as { v: number }).v);
    if (vs.length === 2 && Math.abs(vs[0] - vs[1]) > 1e-5 * Math.max(1, Math.abs(vs[0]))) return { kind: 'none', note: `The two sides disagree: from the left ${nice(vs[0]).text}, from the right ${nice(vs[1]).text}.`, left: vs[0], right: vs[1] };
    const n = nice(vs[vs.length - 1], 1e-6);
    return { kind: 'approx', value: n.v, note: `Found numerically by approaching ${typeof a === 'number' ? a : a === 'inf' ? '∞' : '−∞'}${side === 'both' ? ' from both sides' : ` from the ${side}`}.` };
  }
  if (found.length === 2 && found.every((r) => r.kind === 'inf')) return { kind: 'none', note: `The two sides go opposite ways: from the left ${(found[0] as { sign: number }).sign < 0 ? '−∞' : '∞'}, from the right ${(found[1] as { sign: number }).sign < 0 ? '−∞' : '∞'}. There is no limit.` };
  if (found.length === 2 && found[0].kind !== found[1].kind) return { kind: 'none', note: 'The two sides behave differently, so there is no limit.' };
  return { kind: 'none', note: 'It does not settle on a value (it oscillates or is undefined nearby).' };
}

function numE(v: number): E {
  return Number.isInteger(v) ? num(v) : { k: 'num', r: ratFromNumber(v) };
}

// ── antiderivatives ─────────────────────────────────────────────────

/** A linear inner function k·x + c: k, or null. */
function linearIn(u: E, x: string): E | null {
  try {
    const d = simplify(derivative(u, x));
    return contains(d, x) ? null : d;
  } catch {
    return null;
  }
}

/** An antiderivative by the rules (constant of integration omitted), or null where the rules do not reach. */
export function antiderivative(e: E, x: string): E | null {
  if (!contains(e, x)) return mul(e, sym(x));
  const sp = special(e, x);
  if (sp) return sp;
  if (e.k === 'sym') return mul(num(1, 2), pow(e, num(2)));
  if (e.k === 'add') {
    const parts = e.ts.map((t) => antiderivative(t, x));
    return parts.every((p): p is E => !!p) ? add(...parts) : null;
  }
  if (e.k === 'mul') {
    const constant = e.fs.filter((f) => !contains(f, x));
    const varying = e.fs.filter((f) => contains(f, x));
    if (varying.length === 1) {
      const inner = antiderivative(varying[0], x);
      return inner ? mul({ k: 'num', r: e.c }, ...constant, inner) : null;
    }
    // a polynomial times sin, cos, e^(kx) or a^(kx): integration by parts, repeatedly (the tabular method)
    if (varying.length === 2) {
      const byParts = parts(varying[0], varying[1], x) ?? parts(varying[1], varying[0], x);
      if (byParts) return mul({ k: 'num', r: e.c }, ...constant, byParts);
    }
    return null;
  }
  if (e.k === 'pow') {
    // (kx+c)^n
    if (contains(e.b, x) && !contains(e.e, x)) {
      const k = linearIn(e.b, x);
      if (!k) return null;
      if (isNum(e.e) && ratValue(e.e.r) === -1) return div(fn('ln', [fn('abs', [e.b])]), k);
      const n1 = add(e.e, ONE);
      return div(pow(e.b, n1), mul(n1, k));
    }
    // a^(kx+c)
    if (!contains(e.b, x) && contains(e.e, x)) {
      const k = linearIn(e.e, x);
      if (!k) return null;
      return div(e, mul(k, fn('ln', [e.b])));
    }
    return null;
  }
  if (e.k === 'fn' && e.args.length === 1) {
    const u = e.args[0];
    const k = linearIn(u, x);
    if (!k) return null;
    const by = (r: E) => div(r, k);
    switch (e.f) {
      case 'exp':
        return by(e);
      case 'sin':
        return by(neg(fn('cos', [u])));
      case 'cos':
        return by(fn('sin', [u]));
      case 'tan':
        return by(neg(fn('ln', [fn('abs', [fn('cos', [u])])])));
      case 'ln':
        return by(sub(mul(u, fn('ln', [u])), u));
      case 'sinh':
        return by(fn('cosh', [u]));
      case 'cosh':
        return by(fn('sinh', [u]));
    }
    return null;
  }
  // 1/(1+x²) and 1/√(1−x²) arrive as powers of sums
  return null;
}

function special(e: E, x: string): E | null {
  // 1/(x² + 1) → atan x ; 1/√(1 − x²) → asin x ; 1/cos² x → tan x
  if (e.k !== 'pow' || !isNum(e.e)) return null;
  const p = ratValue(e.e.r);
  const isXsq = (t: E) => t.k === 'pow' && t.b.k === 'sym' && t.b.n === x && isNum(t.e) && ratValue(t.e.r) === 2;
  const minusXsq = (t: E) => t.k === 'mul' && ratValue(t.c) === -1 && t.fs.length === 1 && isXsq(t.fs[0]);
  const one = (t: E) => isNum(t) && ratValue(t.r) === 1;
  const pair = (s: E, sq: (t: E) => boolean) => s.k === 'add' && s.ts.length === 2 && ((sq(s.ts[0]) && one(s.ts[1])) || (sq(s.ts[1]) && one(s.ts[0])));
  if (p === -1 && pair(e.b, isXsq)) return fn('atan', [sym(x)]);
  if (p === -0.5 && pair(e.b, minusXsq)) return fn('asin', [sym(x)]);
  if (p === -2 && e.b.k === 'fn' && e.b.f === 'cos' && e.b.args[0].k === 'sym' && e.b.args[0].n === x) return fn('tan', [sym(x)]);
  return null;
}

/** ∫ P·T by parts, P a polynomial in x and T something whose repeated antiderivatives stay simple; or ∫ xⁿ·ln x. */
function parts(P: E, T: E, x: string): E | null {
  // xⁿ · ln(x)
  if (T.k === 'fn' && T.f === 'ln' && T.args[0].k === 'sym' && T.args[0].n === x) {
    const n = P.k === 'sym' && P.n === x ? 1 : P.k === 'pow' && P.b.k === 'sym' && P.b.n === x && isNum(P.e) ? ratValue(P.e.r) : null;
    if (n === null || n === -1) return null;
    const n1 = num(n + 1);
    return sub(mul(pow(sym(x), n1), pow(n1, num(-1)), T), mul(pow(sym(x), n1), pow(n1, num(-2))));
  }
  const cyclic = (t: E) => (t.k === 'fn' && ['sin', 'cos', 'exp'].includes(t.f) && linearIn(t.args[0], x) !== null) || (t.k === 'pow' && !contains(t.b, x) && linearIn(t.e, x) !== null);
  if (!cyclic(T)) return null;
  // P must be a polynomial: its derivatives reach zero
  const terms: E[] = [];
  let d = P;
  let v: E | null = T;
  let sign = 1;
  for (let k = 0; k < 12; k++) {
    if (d.k === 'num' && ratValue(d.r) === 0) return simplify(add(...terms));
    v = antiderivative(v!, x);
    if (!v) return null;
    terms.push(mul(num(sign), d, v));
    sign = -sign;
    try {
      d = simplify(derivative(d, x));
    } catch {
      return null;
    }
    if (k === 0 && contains(simplify(derivative(d, x)), x) && !isPoly(P, x)) return null;
  }
  return null;
}
function isPoly(P: E, x: string): boolean {
  let d = P;
  for (let k = 0; k < 12; k++) {
    if (!contains(d, x)) return true;
    d = simplify(derivative(d, x));
  }
  return false;
}

/** The antiderivative including the special forms. */
export function integrate(e: E, x: string): E | null {
  return antiderivative(simplify(e), x);
}

// ── definite integrals ──────────────────────────────────────────────

function simpson(f: (v: number) => number, a: number, b: number, eps: number, depth: number, whole: number, fa: number, fb: number, fm: number): { v: number; err: number; bad: boolean } {
  const m = (a + b) / 2, lm = (a + m) / 2, rm = (m + b) / 2;
  const flm = f(lm), frm = f(rm);
  if (!finite(flm) || !finite(frm)) return { v: NaN, err: Infinity, bad: true };
  const left = ((m - a) / 6) * (fa + 4 * flm + fm), right = ((b - m) / 6) * (fm + 4 * frm + fb);
  const delta = left + right - whole;
  if (depth <= 0 || Math.abs(delta) <= 15 * eps) return { v: left + right + delta / 15, err: Math.abs(delta) / 15, bad: false };
  const l = simpson(f, a, m, eps / 2, depth - 1, left, fa, fm, flm), r = simpson(f, m, b, eps / 2, depth - 1, right, fm, fb, frm);
  return { v: l.v + r.v, err: l.err + r.err, bad: l.bad || r.bad };
}

/** ∫ₐᵇ f by adaptive Simpson's rule, with an error estimate. */
export function numericIntegral(f: (v: number) => number, a: number, b: number, eps = 1e-10): { v: number; err: number; bad: boolean } {
  if (a === b) return { v: 0, err: 0, bad: false };
  if (a > b) {
    const r = numericIntegral(f, b, a, eps);
    return { v: -r.v, err: r.err, bad: r.bad };
  }
  const fa = f(a), fb = f(b), fm = f((a + b) / 2);
  if (![fa, fb, fm].every(finite)) return { v: NaN, err: Infinity, bad: true };
  return simpson(f, a, b, eps, 40, ((b - a) / 6) * (fa + 4 * fm + fb), fa, fb, fm);
}

export type IntegralResult =
  | { kind: 'exact'; value: E; antiderivative: E; note?: string }
  | { kind: 'approx'; value: number; error: number; note: string }
  | { kind: 'diverges'; note: string }
  | { kind: 'unsupported'; note: string };

/** Whether an expression holds only exact numbers (so its value is exact, not a rounded float). */
export function isExactE(e: E): boolean {
  switch (e.k) {
    case 'num':
      return exact(e.r);
    case 'sym':
      return true;
    case 'fn':
      return e.args.every(isExactE);
    case 'pow':
      return isExactE(e.b) && isExactE(e.e);
    case 'mul':
      return exact(e.c) && e.fs.every(isExactE);
    case 'add':
      return e.ts.every(isExactE);
  }
}

export type Bound = Approach | E;
const boundValue = (b: Bound): number => (b === 'inf' ? Infinity : b === '-inf' ? -Infinity : typeof b === 'number' ? b : value(b));
const boundE = (b: Bound): E => (typeof b === 'number' ? numE(b) : (b as E));

/** ∫ from a to b. Infinite bounds and singular integrands are handled as improper integrals, by approach. Bounds may
 *  be exact expressions (π, e, 1/2), so an exact answer stays exact. */
export function definiteIntegral(e: E, x: string, a: Bound, b: Bound): IntegralResult {
  const f = compile(e, x);
  if (!f) return { kind: 'unsupported', note: 'That cannot be evaluated.' };
  const lo = boundValue(a);
  const hi = boundValue(b);
  const improperBounds = !finite(lo) || !finite(hi);
  // a singularity inside a finite interval
  let singular = false;
  if (!improperBounds) {
    for (let i = 0; i <= 400; i++) {
      const v = f(lo + ((hi - lo) * i) / 400);
      if (!finite(v)) {
        singular = true;
        break;
      }
    }
  }
  if (!improperBounds && !singular) {
    const F = (() => {
      try {
        return integrate(e, x);
      } catch {
        return null;
      }
    })();
    if (F) {
      try {
        const value_ = simplify(sub(substitute(F, x, boundE(b)), substitute(F, x, boundE(a))));
        const check = numericIntegral(f, lo, hi);
        const exactV = value(value_);
        const agrees = finite(exactV) && (!finite(check.v) || Math.abs(exactV - check.v) < 1e-6 * Math.max(1, Math.abs(exactV)));
        if (agrees && isExactE(value_)) return { kind: 'exact', value: value_, antiderivative: simplify(F), note: 'By the Fundamental Theorem of Calculus: F(b) − F(a).' };
        if (agrees) return { kind: 'approx', value: exactV, error: Math.abs(exactV) * 1e-12, note: 'From the antiderivative, at bounds given as decimals (so the value is a decimal too).' };
      } catch (err) {
        if (!(err instanceof Unsupported)) throw err;
      }
    }
    const r = numericIntegral(f, lo, hi);
    if (r.bad || !finite(r.v)) return { kind: 'unsupported', note: 'It could not be evaluated across the interval.' };
    return { kind: 'approx', value: r.v, error: r.err, note: "By adaptive Simpson's rule: no antiderivative was found by the rules here." };
  }
  // improper: approach the troublesome ends
  const g = (t: number) => f(t);
  const pieces: [number, number][] = [];
  if (!finite(lo) && !finite(hi)) pieces.push([-Infinity, 0], [0, Infinity]);
  else pieces.push([lo, hi]);
  let total = 0;
  for (const [p, q] of pieces) {
    const values: number[] = [];
    for (let k = 1; k <= 7; k++) {
      const big = 10 ** k, eps = 10 ** -(2 * k);
      const from = !finite(p) ? -big : singularAt(g, p) ? p + eps : p;
      const to = !finite(q) ? big : singularAt(g, q) ? q - eps : q;
      const r = numericIntegral(g, from, to, 1e-9);
      if (r.bad) return { kind: 'unsupported', note: 'It is undefined inside the interval, not only at an end; split it where it is undefined.' };
      values.push(r.v);
    }
    const t = values.slice(-3);
    const d1 = t[1] - t[0], d2 = t[2] - t[1];
    const settles = Math.abs(d2) < 1e-4 * Math.max(1, Math.abs(t[2])) && Math.abs(d2) <= Math.abs(d1) + 1e-12;
    if (!settles) return { kind: 'diverges', note: 'The integral diverges: it does not settle as the bound is approached.' };
    // the steps shrink geometrically: their sum to the end, added on
    const ratio = d1 !== 0 ? d2 / d1 : 0;
    total += ratio > 0 && ratio < 1 ? t[2] + (d2 * ratio) / (1 - ratio) : t[2];
  }
  const n = nice(total, 1e-6);
  return { kind: 'approx', value: n.v, error: 1e-6 * Math.max(1, Math.abs(total)), note: 'An improper integral, found numerically by approaching the bound.' };
}
function singularAt(f: (v: number) => number, at: number): boolean {
  return !finite(f(at));
}

// ── the shape of a function ─────────────────────────────────────────

export interface Analysis {
  roots: number[];
  critical: { x: number; y: number; kind: 'max' | 'min' | 'neither' }[];
  inflections: { x: number; y: number }[];
  increasing: [number, number][];
  decreasing: [number, number][];
  derivative: E;
  second: E;
}

/** Roots, critical points (classified by the first-derivative test), inflection points and monotone intervals. */
export function analyse(e: E, x: string, lo: number, hi: number, values: Record<string, number> = {}): Analysis {
  const d1 = simplify(derivative(e, x));
  const d2 = simplify(derivative(d1, x));
  const f = compile(e, x, values)!, f1 = compile(d1, x, values)!, f2 = compile(d2, x, values)!;
  const roots = realRoots(f, lo, hi);
  const crit = realRoots(f1, lo, hi);
  const critical = crit.map((c) => {
    const h = 1e-4 * Math.max(1, Math.abs(c));
    const l = f1(c - h), r = f1(c + h);
    const kind: 'max' | 'min' | 'neither' = l > 0 && r < 0 ? 'max' : l < 0 && r > 0 ? 'min' : 'neither';
    return { x: c, y: f(c), kind };
  });
  const inflections = realRoots(f2, lo, hi)
    .filter((c) => {
      const h = 1e-4 * Math.max(1, Math.abs(c));
      return Math.sign(f2(c - h)) !== Math.sign(f2(c + h));
    })
    .map((c) => ({ x: c, y: f(c) }));
  const cuts = [lo, ...crit, hi];
  const increasing: [number, number][] = [], decreasing: [number, number][] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const m = (cuts[i] + cuts[i + 1]) / 2, s = f1(m);
    if (s > 0) increasing.push([cuts[i], cuts[i + 1]]);
    else if (s < 0) decreasing.push([cuts[i], cuts[i + 1]]);
  }
  return { roots, critical, inflections, increasing, decreasing, derivative: d1, second: d2 };
}

/** The tangent line at x = a: slope, point and the line y = m(x − a) + f(a). */
export function tangent(e: E, x: string, a: number): { slope: number; y: number; line: E } | null {
  const d = simplify(derivative(e, x));
  const m = value(substitute(d, x, numE(a))), y = value(substitute(e, x, numE(a)));
  if (!finite(m) || !finite(y)) return null;
  return { slope: m, y, line: simplify(add(mul(numE(m), sub(sym(x), numE(a))), numE(y))) };
}

/** The secant through x = a and x = a + h (its slope approaches the derivative as h shrinks). */
export function secant(e: E, x: string, a: number, h: number): { slope: number; line: E } | null {
  const f = compile(e, x)!;
  const y0 = f(a), y1 = f(a + h);
  if (!finite(y0) || !finite(y1) || h === 0) return null;
  const m = (y1 - y0) / h;
  return { slope: m, line: simplify(add(mul(numE(m), sub(sym(x), numE(a))), numE(y0))) };
}

export type RiemannRule = 'left' | 'right' | 'midpoint' | 'trapezoid';
export function riemann(e: E, x: string, a: number, b: number, n: number, rule: RiemannRule): { sum: number; pieces: { x0: number; x1: number; h: number }[] } {
  const f = compile(e, x)!;
  const w = (b - a) / n;
  const pieces: { x0: number; x1: number; h: number }[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x0 = a + i * w, x1 = x0 + w;
    const h = rule === 'left' ? f(x0) : rule === 'right' ? f(x1) : rule === 'midpoint' ? f((x0 + x1) / 2) : (f(x0) + f(x1)) / 2;
    pieces.push({ x0, x1, h });
    sum += h * w;
  }
  return { sum, pieces };
}

/** The Taylor polynomial of degree n about x = a, with exact coefficients where the derivatives are exact there. */
export function taylor(e: E, x: string, a: number, n: number): { poly: E; exactCoefficients: boolean } {
  let d = e;
  const terms: E[] = [];
  let fact = 1;
  let allExact = true;
  for (let k = 0; k <= n; k++) {
    if (k > 0) {
      d = simplify(derivative(d, x));
      fact *= k;
    }
    let c = simplify(substitute(d, x, numE(a)));
    if (!isNum(c)) {
      const v = value(c);
      if (!finite(v)) throw new Unsupported(`The ${k === 0 ? 'function' : `derivative of order ${k}`} is not defined at ${a}.`);
      c = { k: 'num', r: { f: v } } as E;
      allExact = false;
    } else if (!exact((c as { r: Rat }).r)) allExact = false;
    terms.push(mul(c, num(1, fact), pow(a === 0 ? sym(x) : sub(sym(x), numE(a)), num(k))));
  }
  return { poly: simplify(add(...terms)), exactCoefficients: allExact };
}

/** Partial sums of a series with term a(n), from n = start. A ratio-test reading is a suggestion, not a proof. */
export function partialSums(term: E, n: string, start: number, count: number): { sums: number[]; ratio: number | null; suggests: 'converges' | 'diverges' | 'unclear' } {
  const f = compile(term, n)!;
  const sums: number[] = [];
  let s = 0;
  for (let k = start; k < start + count; k++) {
    s += f(k);
    sums.push(s);
  }
  const late = [f(start + count - 2), f(start + count - 1)];
  const ratio = finite(late[0]) && late[0] !== 0 ? Math.abs(late[1] / late[0]) : null;
  const suggests = ratio === null ? 'unclear' : ratio < 0.95 ? 'converges' : ratio > 1.05 ? 'diverges' : 'unclear';
  return { sums, ratio, suggests };
}

// ── differential equations, numerically ─────────────────────────────

export type Step = 'euler' | 'rk4';
/** y' = f(t, y) from (t0, y0), by Euler's method or the classical Runge–Kutta method. */
export function solveODE(f: E, t: string, y: string, t0: number, y0: number, h: number, steps: number, method: Step): { t: number[]; y: number[] } {
  const ast = f;
  const g = (tv: number, yv: number) => value(ast, { [t]: tv, [y]: yv });
  const ts = [t0], ys = [y0];
  let tv = t0, yv = y0;
  for (let i = 0; i < Math.min(steps, 100_000); i++) {
    if (method === 'euler') yv = yv + h * g(tv, yv);
    else {
      const k1 = g(tv, yv), k2 = g(tv + h / 2, yv + (h / 2) * k1), k3 = g(tv + h / 2, yv + (h / 2) * k2), k4 = g(tv + h, yv + h * k3);
      yv = yv + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    }
    tv = t0 + (i + 1) * h;
    if (!finite(yv)) break;
    ts.push(tv);
    ys.push(yv);
  }
  return { t: ts, y: ys };
}

/** A direction field for y' = f(t, y): slopes on a grid. */
export function directionField(f: E, t: string, y: string, box: { t0: number; t1: number; y0: number; y1: number }, n = 15): { t: number; y: number; slope: number }[] {
  const out: { t: number; y: number; slope: number }[] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const tv = box.t0 + ((box.t1 - box.t0) * (i + 0.5)) / n, yv = box.y0 + ((box.y1 - box.y0) * (j + 0.5)) / n;
      const s = value(f, { [t]: tv, [y]: yv });
      if (finite(s)) out.push({ t: tv, y: yv, slope: s });
    }
  return out;
}
