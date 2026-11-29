// lib/new-logos/models/chemistry.ts — CHEMICAL FORMULAS AND EQUATIONS, read and balanced exactly.
//
// A formula is read into its elements (parentheses and hydrates included: Ca(OH)2, CuSO4·5H2O); an equation is balanced
// by finding the null space of its element matrix with exact fractions (lib/new-logos/math/linalg.ts) and scaling to the
// smallest whole numbers — the deterministic method, not trial and error. An equation that cannot be balanced, or that
// balances in more than one independent way, is said to. Molar masses use standard atomic weights.
//
// Pure: no I/O.

import { fromNumbers, nullSpace } from '../math/linalg';
import { Q } from '../math/symbolic';

/** Standard atomic weights (g/mol), IUPAC abridged values, for the elements a first course meets. */
const WEIGHTS: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.95,
  K: 39.098, Ca: 40.078, Ti: 47.867, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Br: 79.904, Kr: 83.798, Ag: 107.87, Sn: 118.71, I: 126.9, Ba: 137.33, Pt: 195.08, Au: 196.97, Hg: 200.59, Pb: 207.2, U: 238.03,
};
export const CHEM = { source: 'IUPAC standard atomic weights, abridged' };

export class ChemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChemError';
  }
}

/** "Ca(OH)2" → { Ca: 1, O: 2, H: 2 }. */
export function parseFormula(src: string): Record<string, number> {
  const s = src.replace(/\s+/g, '');
  if (!s) throw new ChemError('An empty formula.');
  if (/[+−-]$|\^/.test(s)) throw new ChemError('Charged species are not balanced here yet.');
  const parts = s.split(/[·.*](?=\d*[A-Z(])/);
  const total: Record<string, number> = {};
  for (const part of parts) {
    const m = /^(\d*)(.*)$/.exec(part)!;
    const mult = m[1] ? Number(m[1]) : 1;
    const counts = group(m[2], 0).counts;
    for (const [el, n] of Object.entries(counts)) total[el] = (total[el] ?? 0) + n * mult;
  }
  return total;
}
function group(s: string, i: number): { counts: Record<string, number>; end: number } {
  const counts: Record<string, number> = {};
  while (i < s.length) {
    const c = s[i];
    if (c === ')') return { counts, end: i };
    if (c === '(' || c === '[') {
      const inner = group(s, i + 1);
      if (s[inner.end] !== ')' && s[inner.end] !== ']') throw new ChemError('A bracket is not closed.');
      i = inner.end + 1;
      const m = /^\d+/.exec(s.slice(i));
      const k = m ? Number(m[0]) : 1;
      if (m) i += m[0].length;
      for (const [el, n] of Object.entries(inner.counts)) counts[el] = (counts[el] ?? 0) + n * k;
      continue;
    }
    const m = /^([A-Z][a-z]?)(\d*)/.exec(s.slice(i));
    if (!m) throw new ChemError(`“${s.slice(i, i + 3)}” is not an element symbol.`);
    if (!(m[1] in WEIGHTS)) throw new ChemError(`${m[1]} is not an element this knows.`);
    counts[m[1]] = (counts[m[1]] ?? 0) + (m[2] ? Number(m[2]) : 1);
    i += m[0].length;
  }
  return { counts, end: i };
}

export function formulaMass(formula: string): number | null {
  try {
    return Object.entries(parseFormula(formula)).reduce((s, [el, n]) => s + WEIGHTS[el] * n, 0);
  } catch {
    return null;
  }
}

export interface Balanced {
  reactants: { formula: string; coefficient: number }[];
  products: { formula: string; coefficient: number }[];
  text: string;
}

/** Balance "H2 + O2 -> H2O" (given coefficients are ignored and worked out again). */
export function balance(equation: string): Balanced {
  const sides = equation.split(/\s*(?:->|→|=>|=|⟶)\s*/);
  if (sides.length !== 2) throw new ChemError('Write the reaction with an arrow, for example “H2 + O2 -> H2O”.');
  const species = (side: string) => side.split(/\s+\+\s+|\s*\+\s*(?=\d*[A-Z(])/).map((x) => x.trim().replace(/^\d+\s*/, '')).filter(Boolean);
  const left = species(sides[0]), right = species(sides[1]);
  if (!left.length || !right.length) throw new ChemError('Both sides of the arrow need something.');
  const all = [...left, ...right];
  const parsed = all.map(parseFormula);
  const elements = [...new Set(parsed.flatMap((p) => Object.keys(p)))];
  for (const el of elements) {
    const l = left.some((_, k) => parsed[k][el]), r = right.some((_, k) => parsed[left.length + k][el]);
    if (!l || !r) throw new ChemError(`${el} appears on only one side: this cannot balance.`);
  }
  const matrix = elements.map((el) => all.map((_, k) => (parsed[k][el] ?? 0) * (k < left.length ? 1 : -1)));
  const ns = nullSpace(fromNumbers(matrix));
  if (ns.length === 0) throw new ChemError('This reaction cannot be balanced as written.');
  if (ns.length > 1) throw new ChemError('This balances in more than one independent way: it is really more than one reaction.');
  const v = ns[0];
  const lcm = v.reduce((m, r) => { const q = Q.exact(r) ? r.q : 1; const g = gcdN(m, q); return (m * q) / g; }, 1);
  let ints = v.map((r) => Math.round(Q.value(r) * lcm));
  const g = ints.reduce((m, x) => gcdN(m, Math.abs(x)), 0) || 1;
  ints = ints.map((x) => x / g);
  if (ints.every((x) => x < 0)) ints = ints.map((x) => -x);
  if (!ints.every((x) => x > 0)) throw new ChemError('No balance with every coefficient positive: check the formulas.');
  const reactants = left.map((f, k) => ({ formula: f, coefficient: ints[k] }));
  const products = right.map((f, k) => ({ formula: f, coefficient: ints[left.length + k] }));
  const side = (xs: { formula: string; coefficient: number }[]) => xs.map((x) => `${x.coefficient === 1 ? '' : x.coefficient}${x.formula}`).join(' + ');
  return { reactants, products, text: `${side(reactants)} → ${side(products)}` };
}
function gcdN(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return Math.abs(a) || 1;
}
