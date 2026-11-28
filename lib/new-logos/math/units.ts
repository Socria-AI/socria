// lib/new-logos/math/units.ts — UNITS, DIMENSIONS AND MEASUREMENT.
//
// A quantity's unit is parsed into a factor to SI and a dimension (length, mass, time, current, temperature, amount,
// luminous intensity, currency), so units convert meaningfully (km/h to m/s, kWh to J) and an equation can be checked
// for dimensional consistency (a force added to an energy is caught, sin of a length is caught). Temperatures with an
// offset (°C, °F) convert as temperatures, never inside compound units. Currencies are a dimension of their own and
// never convert into one another: no exchange rate is assumed.
//
// Also: significant figures, scientific notation, and first-order propagation of measurement uncertainty.
//
// Pure: no I/O.

import type { Ast } from '../expr';
import { compile, derivative, read, simplify, type E } from './symbolic';

/** Exponents of: length, mass, time, current, temperature, amount, luminosity, currency. */
export type Dims = [number, number, number, number, number, number, number, number];
const D0: Dims = [0, 0, 0, 0, 0, 0, 0, 0];
const dim = (i: number, p = 1): Dims => D0.map((_, k) => (k === i ? p : 0)) as Dims;
const dadd = (a: Dims, b: Dims): Dims => a.map((v, i) => v + b[i]) as Dims;
const dscale = (a: Dims, k: number): Dims => a.map((v) => v * k) as Dims;
const dsame = (a: Dims, b: Dims) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
export const dimensionless = (d: Dims) => dsame(d, D0);

interface UnitDef {
  f: number;
  d: Dims;
  offset?: number;
  prefix?: boolean;
  currency?: string;
}
const L = dim(0), M = dim(1), T = dim(2), I = dim(3), K = dim(4), Nm = dim(5), J = dim(6), C = dim(7);
const mk = (...ds: [Dims, number][]) => ds.reduce((acc, [d, p]) => dadd(acc, dscale(d, p)), D0);
const FORCE = mk([M, 1], [L, 1], [T, -2]);
const ENERGY = mk([M, 1], [L, 2], [T, -2]);
const POWER = mk([M, 1], [L, 2], [T, -3]);
const PRESSURE = mk([M, 1], [L, -1], [T, -2]);
const CHARGE = mk([I, 1], [T, 1]);
const VOLT = mk([M, 1], [L, 2], [T, -3], [I, -1]);

const UNITS: Record<string, UnitDef> = Object.assign(Object.create(null), {
  m: { f: 1, d: L, prefix: true },
  g: { f: 1e-3, d: M, prefix: true },
  s: { f: 1, d: T, prefix: true },
  A: { f: 1, d: I, prefix: true },
  K: { f: 1, d: K, prefix: true },
  mol: { f: 1, d: Nm, prefix: true },
  cd: { f: 1, d: J },
  // length, mass, time
  in: { f: 0.0254, d: L }, ft: { f: 0.3048, d: L }, yd: { f: 0.9144, d: L }, mi: { f: 1609.344, d: L }, nmi: { f: 1852, d: L },
  lb: { f: 0.45359237, d: M }, oz: { f: 0.028349523125, d: M }, t: { f: 1000, d: M }, tonne: { f: 1000, d: M },
  min: { f: 60, d: T }, h: { f: 3600, d: T }, hr: { f: 3600, d: T }, day: { f: 86400, d: T }, d: { f: 86400, d: T }, week: { f: 604800, d: T }, yr: { f: 31557600, d: T }, year: { f: 31557600, d: T },
  // area, volume
  ha: { f: 1e4, d: mk([L, 2]) }, acre: { f: 4046.8564224, d: mk([L, 2]) },
  L: { f: 1e-3, d: mk([L, 3]), prefix: true }, l: { f: 1e-3, d: mk([L, 3]), prefix: true }, gal: { f: 3.785411784e-3, d: mk([L, 3]) },
  // mechanics
  N: { f: 1, d: FORCE, prefix: true }, lbf: { f: 4.4482216152605, d: FORCE }, dyn: { f: 1e-5, d: FORCE },
  J: { f: 1, d: ENERGY, prefix: true }, cal: { f: 4.184, d: ENERGY, prefix: true }, eV: { f: 1.602176634e-19, d: ENERGY, prefix: true }, Wh: { f: 3600, d: ENERGY, prefix: true }, Btu: { f: 1055.05585262, d: ENERGY },
  W: { f: 1, d: POWER, prefix: true }, hp: { f: 745.69987158227, d: POWER },
  Pa: { f: 1, d: PRESSURE, prefix: true }, bar: { f: 1e5, d: PRESSURE, prefix: true }, atm: { f: 101325, d: PRESSURE }, psi: { f: 6894.757293168, d: PRESSURE }, mmHg: { f: 133.322387415, d: PRESSURE },
  Hz: { f: 1, d: mk([T, -1]), prefix: true },
  // electricity and magnetism
  C: { f: 1, d: CHARGE, prefix: true }, V: { f: 1, d: VOLT, prefix: true }, ohm: { f: 1, d: mk([M, 1], [L, 2], [T, -3], [I, -2]), prefix: true }, 'Ω': { f: 1, d: mk([M, 1], [L, 2], [T, -3], [I, -2]), prefix: true },
  F: { f: 1, d: mk([M, -1], [L, -2], [T, 4], [I, 2]), prefix: true }, H: { f: 1, d: mk([M, 1], [L, 2], [T, -2], [I, -2]), prefix: true },
  T: { f: 1, d: mk([M, 1], [T, -2], [I, -1]), prefix: true }, Wb: { f: 1, d: mk([M, 1], [L, 2], [T, -2], [I, -1]), prefix: true }, S: { f: 1, d: mk([M, -1], [L, -2], [T, 3], [I, 2]), prefix: true },
  // angles and ratios (dimensionless)
  rad: { f: 1, d: D0 }, deg: { f: Math.PI / 180, d: D0 }, '°': { f: Math.PI / 180, d: D0 }, rev: { f: 2 * Math.PI, d: D0 }, '%': { f: 0.01, d: D0 },
  // temperatures with an offset
  degC: { f: 1, d: K, offset: 273.15 }, '°C': { f: 1, d: K, offset: 273.15 }, degF: { f: 5 / 9, d: K, offset: 459.67 * (5 / 9) }, '°F': { f: 5 / 9, d: K, offset: 459.67 * (5 / 9) },
  // speeds by name
  mph: { f: 0.44704, d: mk([L, 1], [T, -1]) }, kph: { f: 1 / 3.6, d: mk([L, 1], [T, -1]) }, knot: { f: 1852 / 3600, d: mk([L, 1], [T, -1]) },
  // money: a dimension of its own, never converted between currencies
  $: { f: 1, d: C, currency: 'USD' }, USD: { f: 1, d: C, currency: 'USD' }, '£': { f: 1, d: C, currency: 'GBP' }, GBP: { f: 1, d: C, currency: 'GBP' }, '€': { f: 1, d: C, currency: 'EUR' }, EUR: { f: 1, d: C, currency: 'EUR' },
});
const PREFIX: Record<string, number> = Object.assign(Object.create(null), { G: 1e9, M: 1e6, k: 1e3, h: 1e2, c: 1e-2, m: 1e-3, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, n: 1e-9, p: 1e-12 });

export interface Unit {
  factor: number;
  dims: Dims;
  offset?: number;
  currency?: string;
  text: string;
}

export class UnitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnitError';
  }
}

function lookup(sym: string): UnitDef | null {
  if (UNITS[sym]) return UNITS[sym];
  for (const p of Object.keys(PREFIX).sort((a, b) => b.length - a.length)) {
    if (sym.startsWith(p) && sym.length > p.length) {
      const base = UNITS[sym.slice(p.length)];
      if (base?.prefix) return { ...base, f: base.f * PREFIX[p] };
    }
  }
  return null;
}

const SUPER: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };

/** "kg·m/s²", "km/h", "N m", "kWh", "1/s" → a factor to SI and a dimension. */
export function parseUnit(src: string): Unit {
  const text = src.trim();
  if (!text || text === '1') return { factor: 1, dims: D0, text: '' };
  const s = text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => '^' + [...m].map((c) => SUPER[c]).join('')).replace(/\*\*/g, '^');
  const toks = s.match(/[A-Za-zµμΩ°$£€%]+|\^-?\d+(?:\.\d+)?|[*·./]|\d+|\s+|\(|\)/g);
  if (!toks || toks.join('') !== s) throw new UnitError(`“${text}” is not a unit this knows.`);
  let factor = 1;
  let dims: Dims = D0;
  let offset: number | undefined;
  let currency: string | undefined;
  let sign = 1;
  let count = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (/^\s+$/.test(t) || t === '*' || t === '·' || t === '.') continue;
    if (t === '/') {
      sign = -1;
      continue;
    }
    if (t === '(' || t === ')') continue;
    if (/^\d+$/.test(t)) {
      if (t !== '1') throw new UnitError(`A number inside a unit (“${t}”) is not understood.`);
      continue;
    }
    const def = lookup(t);
    if (!def) throw new UnitError(`“${t}” is not a unit this knows.`);
    let p = 1;
    if (toks[i + 1]?.startsWith('^')) {
      p = Number(toks[i + 1].slice(1));
      i++;
    }
    p *= sign;
    count++;
    if (def.offset !== undefined) offset = def.offset;
    if (def.currency) {
      if (currency && currency !== def.currency) throw new UnitError('Two currencies in one unit: no exchange rate is assumed.');
      currency = def.currency;
    }
    factor *= def.f ** p;
    dims = dadd(dims, dscale(def.d, p));
  }
  if (offset !== undefined && count > 1) throw new UnitError('A temperature in °C or °F cannot be part of a compound unit: use K for differences.');
  return { factor, dims, ...(offset !== undefined ? { offset } : {}), ...(currency ? { currency } : {}), text };
}

const NAMED: [Dims, string][] = [
  [D0, 'dimensionless'], [L, 'a length'], [M, 'a mass'], [T, 'a time'], [I, 'a current'], [K, 'a temperature'], [Nm, 'an amount of substance'], [C, 'money'],
  [mk([L, 2]), 'an area'], [mk([L, 3]), 'a volume'], [mk([L, 1], [T, -1]), 'a speed'], [mk([L, 1], [T, -2]), 'an acceleration'], [FORCE, 'a force'], [ENERGY, 'an energy (or a torque)'],
  [POWER, 'a power'], [PRESSURE, 'a pressure (or a stress)'], [mk([T, -1]), 'a frequency (or a rate)'], [CHARGE, 'a charge'], [VOLT, 'a voltage'], [mk([M, 1], [L, -3]), 'a density'],
  [mk([M, 1], [L, 1], [T, -1]), 'a momentum (or an impulse)'], [mk([C, 1], [T, -1]), 'money per unit of time'],
];
const BASE = ['m', 'kg', 's', 'A', 'K', 'mol', 'cd', 'money'];
/** A dimension in words: "a force", or its base units. */
export function dimsWord(d: Dims): string {
  const named = NAMED.find(([n]) => dsame(n, d));
  if (named) return named[1];
  const top = d.map((p, i) => (p > 0 ? `${BASE[i]}${p === 1 ? '' : `^${p}`}` : '')).filter(Boolean).join('·');
  const bottom = d.map((p, i) => (p < 0 ? `${BASE[i]}${p === -1 ? '' : `^${-p}`}` : '')).filter(Boolean).join('·');
  return `${top || '1'}${bottom ? `/${bottom}` : ''}`;
}

/** A value in one unit, in another: meaningful only between the same dimension (and currency). */
export function convert(v: number, from: string, to: string): number {
  const a = parseUnit(from), b = parseUnit(to);
  if (!dsame(a.dims, b.dims)) throw new UnitError(`${from} is ${dimsWord(a.dims)} and ${to} is ${dimsWord(b.dims)}: they do not convert.`);
  if ((a.currency || b.currency) && a.currency !== b.currency) throw new UnitError(`${a.currency ?? 'that'} and ${b.currency ?? 'that'} are different currencies: no exchange rate is assumed.`);
  const si = v * a.factor + (a.offset ?? 0);
  return (si - (b.offset ?? 0)) / b.factor;
}

// ── dimensional consistency ─────────────────────────────────────────

export interface DimIssue {
  where: string;
  message: string;
}

/** The dimension of an expression, given the units of its names; with every inconsistency found (not only the first). */
export function dimensionsOf(ast: Ast, unitOf: (name: string) => string | undefined): { dims: Dims | null; issues: DimIssue[] } {
  const issues: DimIssue[] = [];
  const show = (a: Ast): string => (a.t === 'id' ? a.n : a.t === 'num' ? String(a.v) : a.t === 'call' ? `${a.f}(…)` : 'part of it');
  function walk(a: Ast): Dims | null {
    switch (a.t) {
      case 'num':
        return D0;
      case 'id': {
        // the constants by their exact names: E (an energy) is not e
        if (a.n === 'e' || a.n === 'pi' || a.n === 'tau') return D0;
        const u = unitOf(a.n);
        if (u === undefined) return null;
        try {
          return parseUnit(u).dims;
        } catch (e) {
          issues.push({ where: a.n, message: e instanceof Error ? e.message : 'Not a unit.' });
          return null;
        }
      }
      case 'un':
        return walk(a.a);
      case 'bin': {
        const x = walk(a.a), y = walk(a.b);
        if (a.op === '*') return x && y ? dadd(x, y) : null;
        if (a.op === '/') return x && y ? dadd(x, dscale(y, -1)) : null;
        if (a.op === '^') {
          if (y && !dimensionless(y)) issues.push({ where: show(a.b), message: 'An exponent must be a pure number.' });
          if (a.b.t === 'num') return x ? dscale(x, a.b.v) : null;
          if (x && !dimensionless(x)) issues.push({ where: show(a.a), message: 'A quantity with units raised to a variable power has no consistent unit.' });
          return x ? D0 : null;
        }
        if (x && y && !dsame(x, y)) {
          issues.push({ where: `${show(a.a)} ${a.op} ${show(a.b)}`, message: `${['+', '-'].includes(a.op) ? 'Adds' : 'Compares'} ${dimsWord(x)} with ${dimsWord(y)}.` });
          return null;
        }
        return ['+', '-', '%'].includes(a.op) ? x ?? y : D0;
      }
      case 'call': {
        const f = a.f.toLowerCase();
        const ds = a.args.map(walk);
        if (f === 'sqrt' && ds[0]) return dscale(ds[0], 0.5);
        if (f === 'cbrt' && ds[0]) return dscale(ds[0], 1 / 3);
        if (['abs', 'floor', 'ceil', 'round', 'min', 'max', 'clamp', 'sign'].includes(f)) {
          const known = ds.filter((d): d is Dims => !!d);
          if (f !== 'sign' && known.length > 1 && !known.every((d) => dsame(d, known[0]))) issues.push({ where: `${f}(…)`, message: 'Its values have different units.' });
          return f === 'sign' ? D0 : known[0] ?? null;
        }
        for (const [k, d] of ds.entries()) if (d && !dimensionless(d)) issues.push({ where: `${f}(${show(a.args[k])})`, message: `${f} needs a pure number, not ${dimsWord(d)}.` });
        return D0;
      }
    }
  }
  return { dims: walk(ast), issues };
}

/** Whether both sides of an equation have the same dimension. */
export function checkEquation(lhs: Ast, rhs: Ast, unitOf: (name: string) => string | undefined): { ok: boolean | null; issues: DimIssue[]; lhs?: string; rhs?: string } {
  const l = dimensionsOf(lhs, unitOf), r = dimensionsOf(rhs, unitOf);
  const issues = [...l.issues, ...r.issues];
  if (!l.dims || !r.dims) return { ok: issues.length ? false : null, issues };
  if (!dsame(l.dims, r.dims)) issues.push({ where: '=', message: `The left side is ${dimsWord(l.dims)} and the right side is ${dimsWord(r.dims)}.` });
  return { ok: !issues.length, issues, lhs: dimsWord(l.dims), rhs: dimsWord(r.dims) };
}

// ── measurement ─────────────────────────────────────────────────────

/** Significant figures in a number as written ("0.00420" has 3; "1200" is taken as 2, "1200." as 4). */
export function sigFigs(written: string): number {
  const s = written.trim().replace(/^[+-]/, '').toLowerCase();
  const [mant] = s.split('e');
  if (!/^\d*\.?\d*$/.test(mant) || !/\d/.test(mant)) return 0;
  if (mant.includes('.')) {
    const digits = mant.replace('.', '').replace(/^0+/, '');
    return digits.length || 1;
  }
  const trimmed = mant.replace(/^0+/, '');
  return trimmed.replace(/0+$/, '').length || 1;
}
/** A value to n significant figures, in scientific notation when it is very large or small. */
export function toSig(v: number, n: number): string {
  if (!Number.isFinite(v)) return String(v);
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) {
    const [m, e] = v.toExponential(n - 1).split('e');
    return `${m} × 10^${Number(e)}`;
  }
  return v.toPrecision(n);
}

/** First-order propagation: σ_f² = Σ (∂f/∂xᵢ · σᵢ)², the partial derivatives worked out symbolically. */
export function propagate(expr: string | E, values: Record<string, number>, sigmas: Record<string, number>): { value: number; sigma: number; contributions: Record<string, number> } {
  const e = typeof expr === 'string' ? read(expr) : expr;
  const f = compile(e, '__none', values)!;
  const value = f(0);
  const contributions: Record<string, number> = {};
  let s2 = 0;
  for (const [name, sigma] of Object.entries(sigmas)) {
    const d = simplify(derivative(e, name));
    const g = compile(d, '__none', values)!;
    const c = g(0) * sigma;
    contributions[name] = Math.abs(c);
    s2 += c * c;
  }
  return { value, sigma: Math.sqrt(s2), contributions };
}
