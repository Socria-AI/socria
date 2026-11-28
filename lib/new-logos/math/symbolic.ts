// lib/new-logos/math/symbolic.ts — SYMBOLIC MATHEMATICS on the expression language's trees (lib/new-logos/expr.ts).
//
// A small computer algebra system with a canonical form, deterministic and bounded:
//   - numbers are exact rationals while they can be (1/3 stays 1/3), floating point only when a decimal was given that
//     way or exactness is lost — and a result says which;
//   - sums and products are flattened, like terms and like factors combined, terms ordered by degree;
//   - simplify, expand, differentiate (every elementary function, chain, product and quotient rules), substitute,
//     polynomial coefficients, solve (linear and quadratic exactly, rational roots, else numerically and said so),
//     isolate a variable, and test whether two expressions are the same.
// Nothing is executed: trees in, trees out. What the rules do not cover is reported as unsupported, never guessed.
//
// Pure: no I/O.

import { CONSTANTS, evaluate, ExprError, parse, toTex, type Ast } from '../expr';

// ── exact numbers ────────────────────────────────────────────────────

/** A rational p/q (q > 0, in lowest terms) while both stay safe integers; otherwise a float (`f`), inexact. */
export type Rat = { p: number; q: number; f?: undefined } | { f: number; p?: undefined; q?: undefined };

const gcd = (a: number, b: number): number => {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
};
const safe = (n: number) => Number.isSafeInteger(n);
export const rat = (p: number, q = 1): Rat => {
  if (!Number.isFinite(p) || !Number.isFinite(q) || q === 0) return { f: q === 0 ? NaN : p / q };
  if (!safe(p) || !safe(q)) return { f: p / q };
  if (q < 0) (p = -p), (q = -q);
  const g = gcd(p, q);
  return { p: p / g, q: q / g };
};
export const ratValue = (r: Rat) => (r.f !== undefined ? r.f : r.p / r.q);
export const exact = (r: Rat): r is { p: number; q: number } => r.f === undefined;
const isZero = (r: Rat) => ratValue(r) === 0;
const isOne = (r: Rat) => exact(r) && r.p === 1 && r.q === 1;
const isInt = (r: Rat) => exact(r) && r.q === 1;
const radd = (a: Rat, b: Rat): Rat => (exact(a) && exact(b) ? rat(a.p * b.q + b.p * a.q, a.q * b.q) : { f: ratValue(a) + ratValue(b) });
const rmul = (a: Rat, b: Rat): Rat => (exact(a) && exact(b) ? rat(a.p * b.p, a.q * b.q) : { f: ratValue(a) * ratValue(b) });
const rneg = (a: Rat): Rat => (exact(a) ? rat(-a.p, a.q) : { f: -a.f! });
const rinv = (a: Rat): Rat => (exact(a) ? rat(a.q, a.p) : { f: 1 / a.f! });
/** a^n for an integer n (exact while it fits) */
const rpowInt = (a: Rat, n: number): Rat => {
  if (n < 0) return rpowInt(rinv(a), -n);
  if (!exact(a) || n > 64) return { f: ratValue(a) ** n };
  const p = a.p ** n, q = a.q ** n;
  return safe(p) && safe(q) ? rat(p, q) : { f: p / q };
};
/** An exact integer root of a non-negative integer, if it has one. */
const intRoot = (v: number, k: number): number | null => {
  if (v < 0 || !safe(v)) return null;
  const r = Math.round(v ** (1 / k));
  for (const c of [r - 1, r, r + 1]) if (c >= 0 && c ** k === v) return c;
  return null;
};
/** Exact rational arithmetic, for the other engines (matrices, statistics). */
export const Q = { add: radd, mul: rmul, neg: rneg, inv: rinv, powInt: rpowInt, isZero, isOne, isInt, value: ratValue, exact, of: rat, fromNumber: (v: number) => ratFromNumber(v) };

/** n = k^q · rest with k as large as can be (for small enough n). */
function perfectPart(n: number, q: number): { k: number; rest: number } {
  if (n < 2 || n > 1e10) return { k: 1, rest: n };
  let k = 1, rest = n;
  for (let f = 2; f ** q <= rest && f < 100_000; f++) {
    while (rest % f ** q === 0) {
      rest /= f ** q;
      k *= f;
    }
  }
  return { k, rest };
}

/** A decimal as written, exactly: 0.1 is 1/10, not 0.1000000000000000055… */
export function ratFromNumber(v: number): Rat {
  if (Number.isInteger(v)) return safe(v) ? rat(v) : { f: v };
  const s = String(v);
  const m = /^(-?)(\d+)\.(\d{1,12})$/.exec(s);
  if (!m) return { f: v };
  const den = 10 ** m[3].length;
  const num = Number(m[2]) * den + Number(m[3]);
  return safe(num) ? rat((m[1] ? -1 : 1) * num, den) : { f: v };
}

// ── the canonical form ───────────────────────────────────────────────

export type E =
  | { k: 'num'; r: Rat }
  | { k: 'sym'; n: string }
  | { k: 'fn'; f: string; args: E[] }
  | { k: 'pow'; b: E; e: E }
  | { k: 'mul'; c: Rat; fs: E[] }
  | { k: 'add'; ts: E[] };

export class Unsupported extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Unsupported';
  }
}

const N = (r: Rat): E => ({ k: 'num', r });
export const num = (p: number, q = 1): E => N(rat(p, q));
export const ZERO = num(0);
export const ONE = num(1);
export const sym = (n: string): E => ({ k: 'sym', n });

/** A canonical string for comparing and ordering. */
export function key(e: E): string {
  switch (e.k) {
    case 'num':
      return exact(e.r) ? `#${e.r.p}/${e.r.q}` : `#f${e.r.f}`;
    case 'sym':
      return e.n;
    case 'fn':
      return `${e.f}(${e.args.map(key).join(',')})`;
    case 'pow':
      return `(${key(e.b)})^(${key(e.e)})`;
    case 'mul':
      return `${exact(e.c) ? `${e.c.p}/${e.c.q}` : e.c.f}*[${e.fs.map(key).join('*')}]`;
    case 'add':
      return `+[${e.ts.map(key).join('+')}]`;
  }
}

const LIMIT = { terms: 400, expandPow: 12 };

/** a term as its coefficient and the rest (a product with coefficient one, or one factor) */
function split(e: E): [Rat, E] {
  if (e.k === 'num') return [e.r, ONE];
  if (e.k === 'mul') return [e.c, e.fs.length === 1 ? e.fs[0] : { k: 'mul', c: rat(1), fs: e.fs }];
  return [rat(1), e];
}
/** a factor as its base and exponent */
function baseExp(e: E): [E, E] {
  return e.k === 'pow' ? [e.b, e.e] : [e, ONE];
}

/** Total degree of a term in its symbols (for ordering: x² + 3x + 2). */
function degree(e: E): number {
  switch (e.k) {
    case 'num':
      return 0;
    case 'sym':
      return 1;
    case 'pow':
      return e.e.k === 'num' ? degree(e.b) * ratValue(e.e.r) : 1;
    case 'mul':
      return e.fs.reduce((s, f) => s + degree(f), 0);
    default:
      return 1;
  }
}

export function add(...xs: E[]): E {
  const terms = new Map<string, { c: Rat; rest: E }>();
  let constant = rat(0);
  const put = (x: E) => {
    if (x.k === 'add') return x.ts.forEach(put);
    if (x.k === 'num') return void (constant = radd(constant, x.r));
    const [c, rest] = split(x);
    const k = key(rest);
    const was = terms.get(k);
    terms.set(k, { c: was ? radd(was.c, c) : c, rest });
    if (terms.size > LIMIT.terms) throw new Unsupported('That expression grows too large to work with exactly.');
  };
  xs.forEach(put);
  const out: E[] = [];
  for (const { c, rest } of terms.values()) if (!isZero(c)) out.push(scale(c, rest));
  out.sort((a, b) => degree(b) - degree(a) || (key(a) < key(b) ? -1 : 1));
  // a whole number before the radicals beside it: 5/2 − √13/2
  const radicals = out.filter((t) => !symbols(t).size && !(t.k === 'sym'));
  if (radicals.length && !isZero(constant)) {
    const rest = out.filter((t) => !radicals.includes(t));
    out.length = 0;
    out.push(...rest, N(constant), ...radicals);
    return out.length === 1 ? out[0] : { k: 'add', ts: out };
  }
  if (!isZero(constant)) out.push(N(constant));
  if (!out.length) return ZERO;
  return out.length === 1 ? out[0] : { k: 'add', ts: out };
}

function scale(c: Rat, e: E): E {
  if (isZero(c)) return ZERO;
  if (isOne(c)) return e;
  if (e.k === 'num') return N(rmul(c, e.r));
  if (e.k === 'mul') return mulOf(rmul(c, e.c), e.fs);
  return mulOf(c, [e]);
}
function mulOf(c: Rat, fs: E[]): E {
  if (isZero(c)) return ZERO;
  if (!fs.length) return N(c);
  if (fs.length === 1 && isOne(c)) return fs[0];
  return { k: 'mul', c, fs };
}

export function mul(...xs: E[]): E {
  let c = rat(1);
  const groups = new Map<string, { b: E; es: E[] }>();
  const put = (x: E) => {
    if (x.k === 'num') return void (c = rmul(c, x.r));
    if (x.k === 'mul') {
      c = rmul(c, x.c);
      return x.fs.forEach(put);
    }
    const [b, e] = baseExp(x);
    const k = key(b);
    const g = groups.get(k);
    if (g) g.es.push(e);
    else groups.set(k, { b, es: [e] });
  };
  xs.forEach(put);
  if (isZero(c)) return ZERO;
  const fs: E[] = [];
  for (const { b, es } of groups.values()) {
    const p = pow(b, es.length === 1 ? es[0] : add(...es));
    if (p.k === 'num') c = rmul(c, p.r);
    else if (p.k === 'mul') {
      c = rmul(c, p.c);
      fs.push(...p.fs);
    } else fs.push(p);
  }
  // a factor produced by combining may itself combine further (x·x^-1 → 1): settle once more
  const keys = new Set<string>();
  const again = fs.some((f) => {
    const k = key(baseExp(f)[0]);
    if (keys.has(k)) return true;
    keys.add(k);
    return false;
  });
  if (again) return mul(N(c), ...fs);
  fs.sort((a, b) => (key(baseExp(a)[0]) < key(baseExp(b)[0]) ? -1 : 1));
  // a number times one sum is that sum scaled: −(x − 1) = 1 − x
  if (fs.length === 1 && fs[0].k === 'add' && !isOne(c)) return add(...fs[0].ts.map((t) => scale(c, t)));
  return mulOf(c, fs);
}

export const neg = (e: E) => mul(num(-1), e);
export const sub = (a: E, b: E) => add(a, neg(b));
export const div = (a: E, b: E) => mul(a, pow(b, num(-1)));

export function pow(b: E, e: E): E {
  if (e.k === 'num') {
    const r = e.r;
    if (isZero(r)) return ONE;
    if (isOne(r)) return b;
    if (b.k === 'num') {
      if (isInt(r)) return N(rpowInt(b.r, (r as { p: number }).p));
      // an exact root where there is one: 4^(1/2) = 2, 8^(2/3) = 4, (9/4)^(1/2) = 3/2
      if (exact(r) && exact(b.r) && b.r.p >= 0 && r.q <= 12) {
        const top = intRoot(b.r.p, r.q), bot = intRoot(b.r.q, r.q);
        if (top !== null && bot !== null) return N(rpowInt(rat(top, bot), r.p));
      }
      if (!exact(b.r) || !exact(r)) return N({ f: ratValue(b.r) ** ratValue(r) });
      // √8 = 2√2, ∛54 = 3∛2: the largest perfect power comes out
      if (exact(b.r) && b.r.p > 0 && (r.p === 1 || r.p === -1) && (r.q === 2 || r.q === 3)) {
        // a root of a fraction with the root in the numerator: √(1/8) = √2/4
        const q = r.q;
        const den = b.r.q;
        const lift = den === 1 ? 1 : den ** (q - 1);
        const top = b.r.p * lift;
        if (safe(top)) {
          const out = perfectPart(top, q);
          const k = rat(out.k, den === 1 ? 1 : den);
          if (out.k > 1 || den > 1) {
            const radical: E = out.rest === 1 ? ONE : { k: 'pow', b: num(out.rest), e: num(1, q) };
            const root = mul(N(k), radical);
            return r.p === 1 ? root : pow(root, num(-1));
          }
        }
      }
    }
    // √(4v² − 8as) = 2√(v² − 2as): a whole-number factor common to every term comes out
    if (b.k === 'add' && exact(r) && !isInt(r) && (r.q === 2 || r.q === 3)) {
      const cs = b.ts.map((t) => split(t)[0]);
      if (cs.every((c) => isInt(c))) {
        const g = cs.reduce((m, c) => gcd(m, (c as { p: number }).p), 0);
        if (g > 1 && perfectPart(g, r.q).k > 1) return mul(pow(num(g), e), pow(add(...b.ts.map((t) => scale(rat(1, g), t))), e));
      }
    }
    // (4·u)^(1/2) = 2·u^(1/2): only a positive number comes out of a root
    if (b.k === 'mul' && exact(r) && !isInt(r) && ratValue(b.c) > 0 && !isOne(b.c)) return mul(pow(N(b.c), e), pow(mulOf(rat(1), b.fs), e));
    // (x^a)^n = x^(a·n) for an integer n; (√x)² = x only where x ≥ 0, so a fractional outer power is kept
    if (b.k === 'pow' && isInt(r)) return pow(b.b, mul(b.e, e));
    if (b.k === 'pow' && b.e.k === 'num' && isInt(b.e.r) && exact(r) && ratValue(b.e.r) % 2 !== 0) return pow(b.b, mul(b.e, e));
    if (b.k === 'mul' && isInt(r)) return mul(N(rpowInt(b.c, (r as { p: number }).p)), ...b.fs.map((f) => pow(f, e)));
  }
  if (b.k === 'num' && isOne(b.r)) return ONE;
  if (b.k === 'num' && isZero(b.r) && e.k === 'num' && ratValue(e.r) > 0) return ZERO;
  return { k: 'pow', b, e };
}

const FOLD: Record<string, (args: E[]) => E | null> = {
  sin: ([u]) => (u.k === 'num' && isZero(u.r) ? ZERO : u.k === 'sym' && u.n === 'pi' ? ZERO : null),
  cos: ([u]) => (u.k === 'num' && isZero(u.r) ? ONE : u.k === 'sym' && u.n === 'pi' ? num(-1) : null),
  tan: ([u]) => (u.k === 'num' && isZero(u.r) ? ZERO : null),
  exp: ([u]) => (u.k === 'num' && isZero(u.r) ? ONE : u.k === 'fn' && u.f === 'ln' ? u.args[0] : null),
  ln: ([u]) => (u.k === 'num' && isOne(u.r) ? ZERO : u.k === 'sym' && u.n === 'e' ? ONE : u.k === 'fn' && u.f === 'exp' ? u.args[0] : u.k === 'pow' && u.b.k === 'sym' && u.b.n === 'e' ? u.e : null),
  abs: ([u]) => {
    if (u.k === 'num') return N(ratValue(u.r) < 0 ? rneg(u.r) : u.r);
    // a constant (e, π, √2): its sign is known
    if (!symbols(u).size) {
      const v = value(u);
      if (Number.isFinite(v) && v !== 0) return v > 0 ? u : neg(u);
    }
    return null;
  },
};
export function fn(f: string, args: E[]): E {
  const folded = FOLD[f]?.(args);
  return folded ?? { k: 'fn', f, args };
}

// ── to and from the expression language ──────────────────────────────

const OPAQUE = new Set(['<', '<=', '>', '>=', '==', '!=', '&&', '||', '%']);

/** A tree in the expression language, in canonical form. */
export function fromAst(a: Ast): E {
  switch (a.t) {
    case 'num':
      return N(ratFromNumber(a.v));
    case 'id':
      return sym(a.n);
    case 'un':
      if (a.op === '-') return neg(fromAst(a.a));
      if (a.op === '+') return fromAst(a.a);
      return fn('not', [fromAst(a.a)]);
    case 'bin': {
      const x = fromAst(a.a), y = fromAst(a.b);
      switch (a.op) {
        case '+':
          return add(x, y);
        case '-':
          return sub(x, y);
        case '*':
          return mul(x, y);
        case '/':
          return div(x, y);
        case '^':
          return pow(x, y);
      }
      if (OPAQUE.has(a.op)) return { k: 'fn', f: `op${a.op}`, args: [x, y] };
      return { k: 'fn', f: `op${a.op}`, args: [x, y] };
    }
    case 'call': {
      const f = a.f.toLowerCase();
      const args = a.args.map(fromAst);
      if (f === 'sqrt' && args.length === 1) return pow(args[0], num(1, 2));
      if (f === 'cbrt' && args.length === 1) return pow(args[0], num(1, 3));
      if (f === 'pow' && args.length === 2) return pow(args[0], args[1]);
      return fn(f, args);
    }
  }
}

const A = {
  num: (v: number): Ast => (v < 0 ? { t: 'un', op: '-', a: { t: 'num', v: -v } } : { t: 'num', v }),
  bin: (op: '+' | '-' | '*' | '/' | '^', a: Ast, b: Ast): Ast => ({ t: 'bin', op, a, b }),
};
function ratAst(r: Rat): Ast {
  if (!exact(r)) return A.num(r.f!);
  const p = Math.abs(r.p);
  const a: Ast = r.q === 1 ? { t: 'num', v: p } : A.bin('/', { t: 'num', v: p }, { t: 'num', v: r.q });
  return r.p < 0 ? { t: 'un', op: '-', a } : a;
}
const isNegTerm = (e: E) => (e.k === 'num' && ratValue(e.r) < 0) || (e.k === 'mul' && ratValue(e.c) < 0);

/** Back to a tree in the expression language (for display, evaluation and storage). */
export function toAst(e: E): Ast {
  switch (e.k) {
    case 'num':
      return ratAst(e.r);
    case 'sym':
      return { t: 'id', n: e.n };
    case 'fn':
      if (e.f.startsWith('op')) return { t: 'bin', op: e.f.slice(2) as '<', a: toAst(e.args[0]), b: toAst(e.args[1]) };
      if (e.f === 'not') return { t: 'un', op: '!', a: toAst(e.args[0]) };
      return { t: 'call', f: e.f, args: e.args.map(toAst) };
    case 'pow': {
      if (e.e.k === 'num' && exact(e.e.r)) {
        const r = e.e.r;
        if (r.p === 1 && r.q === 2) return { t: 'call', f: 'sqrt', args: [toAst(e.b)] };
        if (r.p < 0) return A.bin('/', { t: 'num', v: 1 }, toAst(pow(e.b, N(rneg(r)))));
      }
      return A.bin('^', toAst(e.b), toAst(e.e));
    }
    case 'mul': {
      const top: Ast[] = [];
      const bottom: Ast[] = [];
      const c = e.c;
      const cv = ratValue(c);
      if (exact(c)) {
        if (Math.abs(c.p) !== 1) top.push({ t: 'num', v: Math.abs(c.p) });
        if (c.q !== 1) bottom.push({ t: 'num', v: c.q });
      } else if (Math.abs(cv) !== 1) top.push({ t: 'num', v: Math.abs(cv) });
      for (const f of e.fs) {
        if (f.k === 'pow' && f.e.k === 'num' && ratValue(f.e.r) < 0) bottom.push(toAst(pow(f.b, N(rneg(f.e.r)))));
        else top.push(toAst(f));
      }
      const prod = (xs: Ast[]): Ast => (xs.length ? xs.reduce((a, b) => A.bin('*', a, b)) : { t: 'num', v: 1 });
      const body = bottom.length ? A.bin('/', prod(top), prod(bottom)) : prod(top);
      return cv < 0 ? { t: 'un', op: '-', a: body } : body;
    }
    case 'add': {
      let out: Ast | null = null;
      for (const t of e.ts) {
        if (!out) {
          out = toAst(t);
          continue;
        }
        out = isNegTerm(t) ? A.bin('-', out, toAst(neg(t))) : A.bin('+', out, toAst(t));
      }
      return out ?? { t: 'num', v: 0 };
    }
  }
}

/** Plain text a person (or the parser) reads: 3*x^2 - 2*x + 1. */
export function toText(a: Ast): string {
  const prec = (n: Ast) => (n.t === 'bin' ? ({ '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 8 } as Record<string, number>)[n.op] ?? 3 : n.t === 'un' ? 7 : 10);
  const wrap = (n: Ast, min: number) => (prec(n) < min ? `(${txt(n)})` : txt(n));
  function txt(n: Ast): string {
    switch (n.t) {
      case 'num':
        return String(n.v);
      case 'id':
        return n.n;
      case 'un':
        return n.op === '!' ? `not ${wrap(n.a, 7)}` : `${n.op}${wrap(n.a, 7)}`;
      case 'bin': {
        const p = prec(n);
        if (n.op === '^') return `${wrap(n.a, 9)}^${wrap(n.b, 8)}`;
        const op = n.op === '*' ? '*' : ` ${n.op} `;
        return `${wrap(n.a, p)}${op}${wrap(n.b, n.op === '-' || n.op === '/' ? p + 1 : p)}`;
      }
      case 'call':
        return `${n.f}(${n.args.map(txt).join(', ')})`;
    }
  }
  return txt(a);
}

export const show = (e: E) => toText(toAst(e));
export const tex = (e: E) => toTex(toAst(e));
export const read = (src: string): E => fromAst(parse(src));

// ── what it contains ────────────────────────────────────────────────

export function contains(e: E, x: string): boolean {
  switch (e.k) {
    case 'num':
      return false;
    case 'sym':
      return e.n === x;
    case 'fn':
      return e.args.some((a) => contains(a, x));
    case 'pow':
      return contains(e.b, x) || contains(e.e, x);
    case 'mul':
      return e.fs.some((f) => contains(f, x));
    case 'add':
      return e.ts.some((t) => contains(t, x));
  }
}
export function symbols(e: E, out = new Set<string>()): Set<string> {
  if (e.k === 'sym' && !(e.n in CONSTANTS)) out.add(e.n);
  else if (e.k === 'fn') e.args.forEach((a) => symbols(a, out));
  else if (e.k === 'pow') (symbols(e.b, out), symbols(e.e, out));
  else if (e.k === 'mul') e.fs.forEach((f) => symbols(f, out));
  else if (e.k === 'add') e.ts.forEach((t) => symbols(t, out));
  return out;
}

/** Rebuild through the constructors (which is what simplifies). */
export function simplify(e: E): E {
  switch (e.k) {
    case 'num':
    case 'sym':
      return e;
    case 'fn':
      return fn(e.f, e.args.map(simplify));
    case 'pow':
      return pow(simplify(e.b), simplify(e.e));
    case 'mul':
      return mul(N(e.c), ...e.fs.map(simplify));
    case 'add':
      return add(...e.ts.map(simplify));
  }
}

/** Multiply out products of sums and whole-number powers of sums. */
export function expand(e: E): E {
  switch (e.k) {
    case 'num':
    case 'sym':
      return e;
    case 'fn':
      return fn(e.f, e.args.map(expand));
    case 'add':
      return add(...e.ts.map(expand));
    case 'pow': {
      const b = expand(e.b);
      if (b.k === 'add' && e.e.k === 'num' && isInt(e.e.r)) {
        const n = ratValue(e.e.r);
        if (n > 0 && n <= LIMIT.expandPow) {
          let acc: E = ONE;
          for (let i = 0; i < n; i++) acc = distribute(acc, b);
          return acc;
        }
      }
      return pow(b, expand(e.e));
    }
    case 'mul': {
      let acc: E = N(e.c);
      for (const f of e.fs) acc = distribute(acc, expand(f));
      return acc;
    }
  }
}
function distribute(a: E, b: E): E {
  const as = a.k === 'add' ? a.ts : [a];
  const bs = b.k === 'add' ? b.ts : [b];
  if (as.length * bs.length > LIMIT.terms) throw new Unsupported('That expression grows too large to expand.');
  const out: E[] = [];
  for (const x of as) for (const y of bs) out.push(mul(x, y));
  return add(...out);
}

export function substitute(e: E, name: string, by: E): E {
  switch (e.k) {
    case 'num':
      return e;
    case 'sym':
      return e.n === name ? by : e;
    case 'fn':
      return fn(e.f, e.args.map((a) => substitute(a, name, by)));
    case 'pow':
      return pow(substitute(e.b, name, by), substitute(e.e, name, by));
    case 'mul':
      return mul(N(e.c), ...e.fs.map((f) => substitute(f, name, by)));
    case 'add':
      return add(...e.ts.map((t) => substitute(t, name, by)));
  }
}

// ── differentiation ─────────────────────────────────────────────────

const half = num(1, 2);
/** d/dx of an expression; every elementary function, with the chain, product and quotient rules. */
export function derivative(e: E, x: string): E {
  const d = (u: E) => derivative(u, x);
  switch (e.k) {
    case 'num':
      return ZERO;
    case 'sym':
      return e.n === x ? ONE : ZERO;
    case 'add':
      return add(...e.ts.map(d));
    case 'mul': {
      const terms: E[] = [];
      e.fs.forEach((f, i) => {
        const df = d(f);
        if (df.k === 'num' && isZero(df.r)) return;
        terms.push(mul(N(e.c), df, ...e.fs.filter((_, j) => j !== i)));
      });
      return add(...terms);
    }
    case 'pow': {
      const bx = contains(e.b, x), ex = contains(e.e, x);
      if (!bx && !ex) return ZERO;
      if (!ex) return mul(e.e, pow(e.b, sub(e.e, ONE)), d(e.b));
      if (!bx) return mul(e, fn('ln', [e.b]), d(e.e));
      return mul(e, add(mul(d(e.e), fn('ln', [e.b])), mul(e.e, d(e.b), pow(e.b, num(-1)))));
    }
    case 'fn': {
      const [u] = e.args;
      if (!e.args.some((a) => contains(a, x))) return ZERO;
      const du = u ? d(u) : ZERO;
      switch (e.f) {
        case 'sin':
          return mul(fn('cos', [u]), du);
        case 'cos':
          return mul(num(-1), fn('sin', [u]), du);
        case 'tan':
          return mul(pow(fn('cos', [u]), num(-2)), du);
        case 'exp':
          return mul(e, du);
        case 'ln':
          return mul(du, pow(u, num(-1)));
        case 'log':
          if (e.args.length === 2) return mul(du, pow(mul(u, fn('ln', [e.args[1]])), num(-1)));
          return mul(du, pow(mul(u, fn('ln', [num(10)])), num(-1)));
        case 'log10':
          return mul(du, pow(mul(u, fn('ln', [num(10)])), num(-1)));
        case 'log2':
          return mul(du, pow(mul(u, fn('ln', [num(2)])), num(-1)));
        case 'asin':
          return mul(du, pow(sub(ONE, pow(u, num(2))), num(-1, 2)));
        case 'acos':
          return mul(num(-1), du, pow(sub(ONE, pow(u, num(2))), num(-1, 2)));
        case 'atan':
          return mul(du, pow(add(ONE, pow(u, num(2))), num(-1)));
        case 'sinh':
          return mul(fn('cosh', [u]), du);
        case 'cosh':
          return mul(fn('sinh', [u]), du);
        case 'tanh':
          return mul(pow(fn('cosh', [u]), num(-2)), du);
        case 'abs':
          return mul(u, pow(fn('abs', [u]), num(-1)), du);
      }
      throw new Unsupported(`The derivative of ${e.f} is not defined everywhere (it is not smooth), so it is not worked out here.`);
    }
  }
}

// ── polynomials and equations ───────────────────────────────────────

/** Coefficients of a polynomial in x (lowest degree first), which may involve other symbols; null if not one. */
export function coefficients(e: E, x: string): E[] | null {
  const ex = expand(e);
  const terms = ex.k === 'add' ? ex.ts : [ex];
  const out: E[][] = [];
  for (const t of terms) {
    let k = 0;
    const rest: E[] = [];
    const fs = t.k === 'mul' ? t.fs : t.k === 'num' ? [] : [t];
    const c = t.k === 'mul' ? N(t.c) : t.k === 'num' ? t : ONE;
    for (const f of fs) {
      const [b, p] = baseExp(f);
      if (b.k === 'sym' && b.n === x) {
        if (p.k !== 'num' || !isInt(p.r) || ratValue(p.r) < 0) return null;
        k += ratValue(p.r);
      } else if (contains(f, x)) return null;
      else rest.push(f);
    }
    if (k > 64) return null;
    (out[k] ??= []).push(mul(c, ...rest));
  }
  const coeffs: E[] = [];
  for (let i = 0; i < out.length; i++) coeffs.push(out[i] ? add(...out[i]) : ZERO);
  while (coeffs.length > 1 && coeffs[coeffs.length - 1].k === 'num' && isZero((coeffs[coeffs.length - 1] as { r: Rat }).r)) coeffs.pop();
  return coeffs;
}

export type Solution =
  | { kind: 'exact'; values: E[]; complex?: E[]; note?: string }
  | { kind: 'approx'; values: number[]; complex?: [number, number][]; note: string }
  | { kind: 'all'; note: string }
  | { kind: 'none'; note: string }
  | { kind: 'unsupported'; note: string };

const isNum = (e: E): e is { k: 'num'; r: Rat } => e.k === 'num';

/** Solve lhs = rhs for x. Exact where the rules allow, numerical (and said so) otherwise; never a guess. */
export function solve(lhs: E, rhs: E, x: string): Solution {
  let d: E;
  try {
    d = expand(sub(lhs, rhs));
  } catch (e) {
    return { kind: 'unsupported', note: e instanceof Error ? e.message : 'Too large.' };
  }
  if (!contains(d, x)) return isNum(d) ? (isZero(d.r) ? { kind: 'all', note: 'True for every value.' } : { kind: 'none', note: 'There is no value that makes this true.' }) : { kind: 'unsupported', note: `${x} does not appear in it.` };
  // a rational expression: clear the denominators first (and remember which values they exclude)
  const { top, bottoms } = numerator(d, x);
  const cs = coefficients(top, x);
  const excluded = (vals: E[]) => vals.filter((v) => !bottoms.some((b) => { const z = substitute(b, x, v); return isNum(simplify(z)) && isZero((simplify(z) as { r: Rat }).r); }));
  if (cs) {
    const deg = cs.length - 1;
    const allNum = cs.every(isNum);
    if (deg === 0) return isNum(cs[0]) && isZero(cs[0].r) ? { kind: 'all', note: 'True wherever it is defined.' } : { kind: 'none', note: 'There is no value that makes this true.' };
    if (deg === 1) {
      const v = simplify(neg(div(cs[0], cs[1])));
      const kept = excluded([v]);
      return kept.length ? { kind: 'exact', values: kept, ...(isNum(cs[1]) ? {} : { note: `Provided ${show(isNegTerm(cs[1]) ? neg(cs[1]) : cs[1])} is not zero.` }) } : { kind: 'none', note: 'The only candidate makes a denominator zero.' };
    }
    if (deg === 2) {
      const [c, b, a] = cs;
      const disc = simplify(sub(pow(b, num(2)), mul(num(4), a, c)));
      const twoA = mul(num(2), a);
      if (isNum(disc)) {
        const dv = ratValue(disc.r);
        if (dv < 0) {
          const re = simplify(div(neg(b), twoA)), im = simplify(div(pow(N(rneg(disc.r)), half), twoA));
          const reZero = re.k === 'num' && isZero(re.r);
          const imText = im.k === 'num' && isOne(im.r) ? 'i' : `${show(im)}i`;
          return { kind: 'exact', values: [], complex: [re, im], note: `No real solutions: two complex ones, ${reZero ? `±${imText}` : `${show(re)} ± ${imText}`}.` };
        }
        if (dv === 0) return { kind: 'exact', values: excluded([simplify(div(neg(b), twoA))]), note: 'A repeated root.' };
      }
      const root = pow(disc, half);
      const vals = [simplify(div(sub(neg(b), root), twoA)), simplify(div(add(neg(b), root), twoA))];
      const kept = excluded(vals);
      return { kind: 'exact', values: allNum ? kept.sort((p, q) => value(p) - value(q)) : kept, ...(allNum ? {} : { note: 'By the quadratic formula.' }) };
    }
    if (allNum && deg >= 3) {
      const rational = rationalRoots(cs.map((c) => (c as { r: Rat }).r));
      if (rational) {
        const { roots, rest } = rational;
        const restSol = rest.length === 3 ? solve(polyFrom(rest, x), ZERO, x) : rest.length === 2 ? solve(polyFrom(rest, x), ZERO, x) : null;
        if (rest.length <= 1 || (restSol && restSol.kind === 'exact')) {
          const vals = [...roots.map((r) => N(r)), ...(restSol && restSol.kind === 'exact' ? restSol.values : [])];
          const uniq = dedupe(vals);
          return { kind: 'exact', values: excluded(uniq).sort((p, q) => value(p) - value(q)), ...(restSol && restSol.kind === 'exact' && restSol.complex ? { complex: restSol.complex } : {}) };
        }
      }
      const all = polyRoots(cs.map((c) => ratValue((c as { r: Rat }).r)));
      const real = all.filter(([, im]) => Math.abs(im) < 1e-9).map(([re]) => re).sort((p, q) => p - q);
      const complex = all.filter(([, im]) => Math.abs(im) >= 1e-9);
      return { kind: 'approx', values: dedupeNum(real), ...(complex.length ? { complex } : {}), note: `Found numerically (degree ${deg}: there is no general formula used here).` };
    }
  }
  // not a polynomial in x: invert it if x appears once
  const iso = isolate(lhs, rhs, x);
  if (iso.kind === 'exact') return iso;
  // otherwise, numerically, over a stated range
  const f = compile(d, x);
  if (!f) return { kind: 'unsupported', note: 'That cannot be worked out numerically here.' };
  const roots = realRoots(f, -100, 100);
  return roots.length ? { kind: 'approx', values: roots, note: 'Found numerically between −100 and 100; there may be others outside that range.' } : { kind: 'none', note: 'No solution found numerically between −100 and 100.' };
}

function dedupe(vals: E[]): E[] {
  const seen = new Set<string>();
  return vals.filter((v) => {
    const k = key(v);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
const dedupeNum = (vs: number[]) => vs.filter((v, i) => i === 0 || Math.abs(v - vs[i - 1]) > 1e-7 * Math.max(1, Math.abs(v)));

/** A sum over a common denominator: the numerator, and the factors that may not be zero. */
function numerator(d: E, x: string): { top: E; bottoms: E[] } {
  const terms = d.k === 'add' ? d.ts : [d];
  const bottoms = new Map<string, E>();
  for (const t of terms) {
    const fs = t.k === 'mul' ? t.fs : [t];
    for (const f of fs) if (f.k === 'pow' && f.e.k === 'num' && isInt(f.e.r) && ratValue(f.e.r) < 0 && contains(f.b, x)) bottoms.set(key(f.b), f.b);
  }
  if (!bottoms.size) return { top: d, bottoms: [] };
  const all = [...bottoms.values()];
  const top = expand(mul(d, ...all.map((b) => pow(b, num(highestPower(terms, b))))));
  return { top, bottoms: all };
}
function highestPower(terms: E[], b: E): number {
  let k = 1;
  for (const t of terms) for (const f of t.k === 'mul' ? t.fs : [t]) if (f.k === 'pow' && key(f.b) === key(b) && f.e.k === 'num') k = Math.max(k, -ratValue(f.e.r));
  return k;
}

function polyFrom(cs: Rat[], x: string): E {
  return add(...cs.map((c, i) => mul(N(c), pow(sym(x), num(i)))));
}
/** Rational roots of a polynomial with rational coefficients (lowest degree first), and what is left. */
function rationalRoots(cs: Rat[]): { roots: Rat[]; rest: Rat[] } | null {
  if (!cs.every(exact)) return null;
  // whole-number coefficients
  const l = cs.reduce((m, c) => (m * (c as { q: number }).q) / gcd(m, (c as { q: number }).q), 1);
  let p = cs.map((c) => ((c as { p: number; q: number }).p * l) / (c as { q: number }).q);
  if (!p.every(safe)) return null;
  const roots: Rat[] = [];
  while (p.length > 1 && p[0] === 0) (roots.push(rat(0)), (p = p.slice(1)));
  for (let guard = 0; guard < 12 && p.length > 1; guard++) {
    const a0 = Math.abs(p[0]), an = Math.abs(p[p.length - 1]);
    if (a0 > 1e6 || an > 1e6) break;
    const divs = (n: number) => { const o: number[] = []; for (let i = 1; i <= n; i++) if (n % i === 0) o.push(i); return o; };
    let found: Rat | null = null;
    outer: for (const a of divs(a0)) for (const b of divs(an)) for (const s of [1, -1]) {
      const r = rat(s * a, b);
      let acc = rat(0);
      for (let i = p.length - 1; i >= 0; i--) acc = radd(rmul(acc, r), rat(p[i]));
      if (isZero(acc)) { found = r; break outer; }
    }
    if (!found) break;
    roots.push(found);
    // synthetic division
    const out: Rat[] = [];
    let carry = rat(0);
    for (let i = p.length - 1; i >= 1; i--) {
      carry = radd(rmul(carry, found), rat(p[i]));
      out.unshift(carry);
    }
    const lq = out.reduce((m, c) => (m * (c as { q: number }).q) / gcd(m, (c as { q: number }).q), 1);
    p = out.map((c) => ((c as { p: number; q: number }).p * lq) / (c as { q: number }).q);
  }
  return roots.length ? { roots, rest: p.map((v) => rat(v)) } : null;
}

/** Every root of a polynomial (lowest degree first), real and complex, by the Durand–Kerner method. */
export function polyRoots(cs: number[]): [number, number][] {
  const n = cs.length - 1;
  if (n < 1) return [];
  const lead = cs[n];
  const a = cs.map((c) => c / lead);
  let z: [number, number][] = Array.from({ length: n }, (_, k) => { const t = (2 * Math.PI * k) / n + 0.4; return [0.9 * Math.cos(t), 0.9 * Math.sin(t)]; });
  const R = 1 + Math.max(...a.slice(0, n).map(Math.abs));
  z = z.map(([x, y]) => [x * R, y * R]);
  const cm = (p: [number, number], q: [number, number]): [number, number] => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
  const cd = (p: [number, number], q: [number, number]): [number, number] => { const d = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]; };
  for (let it = 0; it < 500; it++) {
    let delta = 0;
    z = z.map((zi, i) => {
      let pv: [number, number] = [1, 0];
      for (let k = n - 1; k >= 0; k--) pv = [pv[0] * zi[0] - pv[1] * zi[1] + a[k], pv[0] * zi[1] + pv[1] * zi[0]];
      let den: [number, number] = [1, 0];
      z.forEach((zj, j) => { if (j !== i) den = cm(den, [zi[0] - zj[0], zi[1] - zj[1]]); });
      const step = cd(pv, den);
      delta = Math.max(delta, Math.hypot(step[0], step[1]));
      return [zi[0] - step[0], zi[1] - step[1]];
    });
    if (delta < 1e-14) break;
  }
  return z.map(([x, y]) => [Math.abs(x) < 1e-12 ? 0 : x, Math.abs(y) < 1e-12 ? 0 : y]);
}

/** x on its own, by undoing what was done to it — when it appears exactly once. */
export function isolate(lhs: E, rhs: E, x: string): Solution {
  const count = (e: E): number => (e.k === 'sym' ? (e.n === x ? 1 : 0) : e.k === 'num' ? 0 : e.k === 'fn' ? e.args.reduce((s, a) => s + count(a), 0) : e.k === 'pow' ? count(e.b) + count(e.e) : e.k === 'mul' ? e.fs.reduce((s, f) => s + count(f), 0) : e.ts.reduce((s, t) => s + count(t), 0));
  let l = count(lhs) ? lhs : rhs;
  const other = count(lhs) ? rhs : lhs;
  if (count(l) !== 1 || count(other) !== 0) return { kind: 'unsupported', note: `${x} appears more than once in a way these rules cannot undo.` };
  // every branch is carried through every later step (±√ makes two)
  let rs: E[] = [other];
  const notes: string[] = [];
  const each = (f: (v: E) => E) => (rs = rs.map(f));
  for (let guard = 0; guard < 40; guard++) {
    if (l.k === 'sym') return { kind: 'exact', values: dedupe(rs.map(simplify)), ...(notes.length ? { note: [...new Set(notes)].join(' ') } : {}) };
    if (l.k === 'add') {
      const inner = l.ts.find((t) => contains(t, x))!;
      const rest = add(...l.ts.filter((t) => t !== inner));
      each((v) => sub(v, rest));
      l = inner;
    } else if (l.k === 'mul') {
      const inner = l.fs.find((f) => contains(f, x))!;
      const others = mul(N(l.c), ...l.fs.filter((f) => f !== inner));
      each((v) => div(v, others));
      if (!isNum(others)) notes.push(`Provided ${show(isNegTerm(others) ? neg(others) : others)} is not zero.`);
      l = inner;
    } else if (l.k === 'pow') {
      if (contains(l.b, x)) {
        const e = l.e;
        const inv = pow(e, num(-1));
        if (isNum(e) && isInt(e.r) && ratValue(e.r) % 2 === 0) {
          rs = rs.flatMap((v) => [pow(v, inv), neg(pow(v, inv))]);
          notes.push('Both the positive and the negative root.');
        } else each((v) => pow(v, inv));
        if (isNum(e) && exact(e.r) && e.r.q === 2) notes.push('Only where the other side is not negative.');
        l = l.b;
      } else {
        const base = l.b;
        each((v) => div(fn('ln', [v]), fn('ln', [base])));
        notes.push('Only where the other side is positive.');
        l = l.e;
      }
    } else if (l.k === 'fn') {
      const u = l.args[0];
      const inv: Record<string, (v: E) => E> = { exp: (v) => fn('ln', [v]), ln: (v) => fn('exp', [v]), sin: (v) => fn('asin', [v]), cos: (v) => fn('acos', [v]), tan: (v) => fn('atan', [v]), asin: (v) => fn('sin', [v]), acos: (v) => fn('cos', [v]), atan: (v) => fn('tan', [v]), log10: (v) => pow(num(10), v), log2: (v) => pow(num(2), v) };
      const f = inv[l.f];
      if (!f || l.args.length !== 1) return { kind: 'unsupported', note: `${l.f} cannot be undone here.` };
      if (['sin', 'cos', 'tan'].includes(l.f)) notes.push('The principal value only: there are infinitely many others.');
      each(f);
      l = u;
    } else return { kind: 'unsupported', note: 'That cannot be undone here.' };
  }
  return { kind: 'unsupported', note: 'Too many steps.' };
}

// ── numbers out ─────────────────────────────────────────────────────

/** A function of one variable, evaluated by the expression language (other names from `values`). */
export function compile(e: E, x: string, values: Record<string, number> = {}): ((v: number) => number) | null {
  const ast = toAst(e);
  return (v: number) => {
    try {
      return evaluate(ast, { values, locals: { [x]: v } });
    } catch (err) {
      if (err instanceof ExprError) return NaN;
      throw err;
    }
  };
}
export function value(e: E, values: Record<string, number> = {}): number {
  try {
    return evaluate(toAst(e), { values });
  } catch {
    return NaN;
  }
}

/** Real roots of f between lo and hi: sign changes refined by bisection, and touching roots found as near-zero minima. */
export function realRoots(f: (v: number) => number, lo: number, hi: number, samples = 2000): number[] {
  const out: number[] = [];
  const h = (hi - lo) / samples;
  let px = lo, py = f(lo);
  const refine = (a: number, b: number, fa: number) => {
    for (let i = 0; i < 80; i++) {
      const m = (a + b) / 2, fm = f(m);
      if (!Number.isFinite(fm)) return null;
      if (fm === 0) return m;
      if (Math.sign(fm) === Math.sign(fa)) (a = m), (fa = fm);
      else b = m;
    }
    return (a + b) / 2;
  };
  for (let i = 1; i <= samples; i++) {
    const x = lo + i * h, y = f(x);
    if (Number.isFinite(py) && Number.isFinite(y)) {
      if (py === 0) out.push(px);
      else if (Math.sign(py) !== Math.sign(y) && y !== 0) {
        const r = refine(px, x, py);
        // a sign change across a pole is not a root
        if (r !== null && Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(py), Math.abs(y))) out.push(r);
      }
    }
    px = x;
    py = y;
  }
  if (Number.isFinite(py) && py === 0) out.push(px);
  return dedupeNum(out.sort((a, b) => a - b)).map((r) => (Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r));
}

// ── sameness ────────────────────────────────────────────────────────

export type Sameness = { same: true; how: 'identical' | 'numerically' } | { same: false; at?: Record<string, number>; a?: number; b?: number } | { same: null; why: string };

/** Whether two expressions are the same function: identical canonical forms, else checked at many points (and a
 *  point where they differ, when they do). Points where either is undefined are skipped, not counted. */
export function sameExpr(a: E, b: E, seed = 7): Sameness {
  try {
    if (key(expand(a)) === key(expand(b))) return { same: true, how: 'identical' };
  } catch {
    /* too large to expand: compare by value */
  }
  const names = [...new Set([...symbols(a), ...symbols(b)])];
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let checked = 0;
  const A1 = toAst(a), B1 = toAst(b);
  for (let i = 0; i < 40 && checked < 12; i++) {
    const values: Record<string, number> = {};
    for (const n of names) values[n] = Math.round((rnd() * 6 - 3) * 1000) / 1000 || 0.37;
    let va: number, vb: number;
    try {
      va = evaluate(A1, { values });
      vb = evaluate(B1, { values });
    } catch {
      continue;
    }
    if (!Number.isFinite(va) || !Number.isFinite(vb)) continue;
    checked++;
    if (Math.abs(va - vb) > 1e-7 * Math.max(1, Math.abs(va), Math.abs(vb))) return { same: false, at: values, a: va, b: vb };
  }
  return checked >= 4 ? { same: true, how: 'numerically' } : { same: null, why: 'They could not be compared: undefined almost everywhere tried.' };
}

/** A sum written over one denominator: 2x/(x−1) − (x²+1)/(x−1)² → (x² − 2x − 1)/(x − 1)². */
export function together(e: E): E {
  if (e.k !== 'add') return e;
  const bottoms = new Map<string, { b: E; k: number }>();
  for (const t of e.ts) for (const f of t.k === 'mul' ? t.fs : [t]) {
    if (f.k === 'pow' && f.e.k === 'num' && isInt(f.e.r) && ratValue(f.e.r) < 0) {
      const k = -ratValue(f.e.r);
      const was = bottoms.get(key(f.b));
      if (!was || was.k < k) bottoms.set(key(f.b), { b: f.b, k });
    }
  }
  if (!bottoms.size) return e;
  const lcd = [...bottoms.values()].map(({ b, k }) => pow(b, num(k)));
  let top: E;
  try {
    top = expand(add(...e.ts.map((t) => mul(t, ...lcd))));
  } catch {
    return e;
  }
  return { k: 'mul', c: rat(1), fs: [top, ...[...bottoms.values()].map(({ b, k }) => pow(b, num(-k)))] };
}
