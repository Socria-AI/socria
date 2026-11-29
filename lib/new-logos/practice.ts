// lib/new-logos/practice.ts — ADAPTIVE PRACTICE: problems made, checked and diagnosed here, never by guesswork.
//
// A problem is made from a skill, a level and a seed, so the same three always make the same problem and its answer
// can be worked out again whenever it is needed: the answer is never stored where the student would see it. An answer
// is checked by the computation engine (an expression by symbolic and numerical equivalence, a number to the
// precision the student gave, a set of solutions as a set), and a wrong answer is compared with the mistakes students
// commonly make on that kind of problem, so the feedback can say what probably went wrong, and which earlier skill
// it points to, without giving the answer away.
//
// Mastery is estimated from the attempts themselves with Bayesian knowledge tracing (a standard, transparent model:
// a chance of already knowing the skill, of learning it on each attempt, of slipping and of guessing). The level
// rises after two correct answers in a row and falls after a wrong one; repeated mistakes that point to an earlier
// skill send practice back to that skill first. These are estimates for choosing the next problem, not grades.
//
// Pure: no I/O.

import * as S from './math/symbolic';
import { seeded } from './math/stats';
import { tryParse } from './expr';

export type Skill = 'power' | 'chain' | 'product' | 'integral' | 'linear' | 'quadratic' | 'limit' | 'equilibrium' | 'kinematics' | 'ohm' | 'determinant';
export interface SkillInfo {
  /** short code, used in a problem's id */
  code: string;
  name: string;
  /** for a table */
  short: string;
  /** words that ask for it */
  words: RegExp;
  /** skills it rests on: where practice goes back to when mistakes point there */
  rests: Skill[];
  /** what comes next once it is secure */
  next?: Skill;
}
export const SKILLS: Record<Skill, SkillInfo> = {
  power: { code: 'dpow', name: 'the power rule', short: 'Power rule', words: /\b(?:power rule|derivatives?|differentiat\w*)\b/i, rests: [], next: 'chain' },
  chain: { code: 'dchain', name: 'the chain rule', short: 'Chain rule', words: /\bchain rule\b/i, rests: ['power'], next: 'product' },
  product: { code: 'dprod', name: 'the product rule', short: 'Product rule', words: /\bproduct rule\b/i, rests: ['power', 'chain'] },
  integral: { code: 'int', name: 'definite integrals', short: 'Integrals', words: /\b(?:integrals?|integrat\w*|antiderivatives?)\b/i, rests: ['power'] },
  linear: { code: 'lin', name: 'linear equations', short: 'Linear equations', words: /\b(?:linear equations?|solving equations|equations)\b/i, rests: [], next: 'quadratic' },
  quadratic: { code: 'quad', name: 'quadratic equations', short: 'Quadratics', words: /\b(?:quadratics?|quadratic equations?|factori[sz]\w*)\b/i, rests: ['linear'] },
  limit: { code: 'lim', name: 'limits', short: 'Limits', words: /\blimits?\b/i, rests: ['quadratic'] },
  equilibrium: { code: 'eqm', name: 'market equilibrium', short: 'Equilibrium', words: /\b(?:market )?equilibrium\b|\bsupply and demand\b|\btax incidence\b/i, rests: ['linear'] },
  kinematics: { code: 'kin', name: 'kinematics', short: 'Kinematics', words: /\b(?:kinematics|motion|suvat|projectiles?)\b/i, rests: ['linear'] },
  ohm: { code: 'ohm', name: 'Ohm’s law and resistor networks', short: 'Circuits', words: /\b(?:ohm'?s law|resistors?|circuits?)\b/i, rests: [] },
  determinant: { code: 'det', name: 'determinants', short: 'Determinants', words: /\b(?:determinants?|matri(?:x|ces))\b/i, rests: [] },
};
const BY_CODE = new Map(Object.entries(SKILLS).map(([k, v]) => [v.code, k as Skill]));

/** The skill some words ask to practise, if any. */
export function skillFor(words: string): Skill | null {
  for (const [k, v] of Object.entries(SKILLS) as [Skill, SkillInfo][]) if (k !== 'power' && v.words.test(words)) return k;
  return SKILLS.power.words.test(words) ? 'power' : null;
}

export type AnswerKind = 'expr' | 'number' | 'set';
export interface Problem {
  skill: Skill;
  level: 1 | 2 | 3;
  seed: number;
  prompt: string;
  kind: AnswerKind;
  /** the answer, as text the engine reads (never shown unless the student asks for the solution) */
  answer: string;
  /** for an expression: the variable */
  variable?: string;
  /** a nudge, not the answer */
  hint: string;
  /** the worked solution, shown only on request */
  steps: string[];
  /** the mistakes commonly made here, as the wrong answers they produce, and what each says about the skill */
  wrong: { answer: string; cause: string; gap?: Skill }[];
}

// ── making problems ─────────────────────────────────────────────────

const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const nz = (r: () => number, lo: number, hi: number) => {
  for (;;) {
    const v = int(r, lo, hi);
    if (v !== 0) return v;
  }
};
const term = (c: number, p: number, x = 'x') => (p === 0 ? `${c}` : `${c === 1 ? '' : c === -1 ? '-' : c}${x}${p === 1 ? '' : `^${p}`}`);
const poly = (terms: [number, number][]) => terms.map(([c, p], k) => (k === 0 ? term(c, p) : c < 0 ? ` - ${term(-c, p)}` : ` + ${term(c, p)}`)).join('');
const tidyShow = (src: string) => {
  try {
    return S.show(S.simplify(S.read(src)));
  } catch {
    return src;
  }
};
const d = (src: string) => S.show(S.simplify(S.derivative(S.read(src), 'x')));

export function makeProblem(skill: Skill, level: 1 | 2 | 3, seed: number): Problem {
  const r = seeded(seed * 7919 + level * 104729 + skill.length);
  const base = { skill, level, seed } as const;
  switch (skill) {
    case 'power': {
      const n = int(r, 2, 6), a = nz(r, 2, 9);
      const terms: [number, number][] = level === 1 ? [[a, n]] : level === 2 ? [[a, n], [nz(r, -9, 9), int(r, 1, n - 1)], [nz(r, -9, 9), 0]] : [[a, n], [nz(r, -6, 6), -1], [nz(r, 2, 6), 0]];
      const f = level === 3 ? `${poly(terms.slice(0, 1))} ${terms[1][0] < 0 ? '-' : '+'} ${Math.abs(terms[1][0])}/x + ${terms[2][0]}` : poly(terms);
      const ans = d(f);
      return {
        ...base,
        prompt: `Differentiate y = ${f}.`,
        kind: 'expr',
        variable: 'x',
        answer: ans,
        hint: 'Bring the power down in front, then lower the power by one; a constant on its own has no slope.',
        steps: [`y = ${f}`, 'Each term c·xⁿ becomes c·n·xⁿ⁻¹ (1/x is x⁻¹); constants differentiate to 0.', `dy/dx = ${ans}`],
        wrong: [
          { answer: S.show(S.simplify(S.read(terms.map(([c, p]) => (p === 0 ? '0' : `${c}*${p}*x^${p}`)).join(' + ')))), cause: 'The power has not been lowered: c·xⁿ becomes c·n·xⁿ⁻¹, one power lower.' },
          { answer: S.show(S.simplify(S.read(terms.map(([c, p]) => (p === 0 ? '0' : `${c}*x^${p - 1}`)).join(' + ')))), cause: 'The power has not been brought down in front: c·xⁿ becomes c·n·xⁿ⁻¹.' },
          ...(terms.some(([, p]) => p === 0) ? [{ answer: `${ans} + ${terms.find(([, p]) => p === 0)![0]}`, cause: 'The constant term should disappear: a constant has no slope.' }] : []),
        ],
      };
    }
    case 'chain': {
      const a = nz(r, 2, 7), b = nz(r, -6, 6), n = int(r, 2, 5);
      const inner = level === 3 ? `x^2 + ${Math.abs(b)}` : `${a}x ${b < 0 ? '-' : '+'} ${Math.abs(b)}`;
      const innerD = level === 3 ? '2x' : `${a}`;
      const pick = int(r, 0, 2);
      const outer = level === 1 ? 'pow' : (['sin', 'exp', 'pow'] as const)[pick];
      const f = outer === 'pow' ? `(${inner})^${n}` : outer === 'sin' ? `sin(${inner})` : `exp(${inner})`;
      const ans = d(f);
      const noInner = outer === 'pow' ? `${n}*(${inner})^${n - 1}` : outer === 'sin' ? `cos(${inner})` : `exp(${inner})`;
      return {
        ...base,
        prompt: `Differentiate y = ${f}.`,
        kind: 'expr',
        variable: 'x',
        answer: ans,
        hint: 'Differentiate the outside as if the inside were a single letter, then multiply by the derivative of the inside.',
        steps: [`y = ${f}; the inside is u = ${inner}, with du/dx = ${innerD}`, `dy/dx = (derivative of the outside at u) × du/dx`, `dy/dx = ${ans}`],
        wrong: [
          { answer: tidyShow(noInner), cause: 'The derivative of the inside is missing: the chain rule multiplies by it.', gap: 'chain' },
          ...(outer === 'pow' ? [{ answer: tidyShow(`${n}*(${inner})^${n}*${innerD}`), cause: 'The power has not been lowered on the outside.', gap: 'power' as Skill }] : []),
          ...(outer === 'sin' ? [{ answer: tidyShow(`-cos(${inner})*${innerD}`), cause: 'The derivative of sin is cos, not −cos.' }] : []),
        ],
      };
    }
    case 'product': {
      const n = int(r, 1, 4);
      const pair = level === 1 ? (['x^' + n, 'exp(x)'] as const) : level === 2 ? (['x^' + n, 'ln(x)'] as const) : (['exp(x)', 'sin(x)'] as const);
      const f = `${pair[0]}*${pair[1]}`;
      const ans = d(f);
      return {
        ...base,
        prompt: `Differentiate y = ${tidyShow(f)}.`,
        kind: 'expr',
        variable: 'x',
        answer: ans,
        hint: 'For a product u·v: u′v + uv′. Work out u′ and v′ first.',
        steps: [`u = ${pair[0]}, v = ${pair[1]}`, `u′ = ${d(pair[0])}, v′ = ${d(pair[1])}`, `dy/dx = u′v + uv′ = ${ans}`],
        wrong: [
          { answer: tidyShow(`(${d(pair[0])})*(${d(pair[1])})`), cause: 'Each factor was differentiated and the results multiplied: the product rule is u′v + uv′.', gap: 'product' },
          { answer: tidyShow(`(${d(pair[0])})*${pair[1]}`), cause: 'Only the first factor was differentiated: the product rule has two terms, u′v + uv′.' },
        ],
      };
    }
    case 'integral': {
      const n = int(r, 1, level === 1 ? 2 : 3), c = nz(r, 1, 6), k = level === 3 ? nz(r, -5, 5) : 0, a = level === 1 ? 0 : int(r, -2, 1), b = a + int(r, 1, 3);
      const f = k ? `${term(c, n)} ${k < 0 ? '-' : '+'} ${Math.abs(k)}` : term(c, n);
      const F = `${c}/${n + 1}*x^${n + 1}${k ? ` + ${k}*x` : ''}`;
      const at = (x: number) => `(${F.replace(/x/g, `(${x})`)})`;
      const ans = tidyShow(`${at(b)} - ${at(a)}`);
      return {
        ...base,
        prompt: `Work out the integral of ${f} from x = ${a} to x = ${b}. Give an exact value.`,
        kind: 'number',
        answer: ans,
        hint: 'Find an antiderivative F (raise the power by one, divide by the new power), then work out F(top) − F(bottom).',
        steps: [`An antiderivative: F(x) = ${tidyShow(F)}`, `F(${b}) − F(${a})`, `= ${ans}`],
        wrong: [
          { answer: tidyShow(at(b)), cause: 'Only the top limit was used: subtract F at the bottom limit as well.' },
          { answer: tidyShow(`${at(a)} - ${at(b)}`), cause: 'The limits are the wrong way round: it is F(top) − F(bottom).' },
          { answer: tidyShow(`(${c}*${b}^${n + 1}${k ? ` + ${k}*${b}` : ''}) - (${c}*${a}^${n + 1}${k ? ` + ${k}*${a}` : ''})`), cause: 'The power was raised but not divided by the new power.', gap: 'integral' },
        ],
      };
    }
    case 'linear': {
      const x = nz(r, -9, 9), a = nz(r, 2, 9), b = nz(r, -12, 12);
      if (level === 1) {
        const c = a * x + b;
        return { ...base, prompt: `Solve ${a}x ${b < 0 ? '-' : '+'} ${Math.abs(b)} = ${c}.`, kind: 'number', answer: String(x), hint: 'Undo the addition first, then the multiplication, doing the same to both sides.', steps: [`${a}x = ${c} ${b < 0 ? '+' : '-'} ${Math.abs(b)} = ${c - b}`, `x = ${c - b}/${a} = ${x}`], wrong: [{ answer: String((c + b) / a), cause: 'The constant moved across without changing sign: subtract it from both sides.' }, { answer: String((c - b) * a), cause: 'Multiplied where it should divide: undo ×' + a + ' by dividing by ' + a + '.' }] };
      }
      const cc = nz(r, 1, 5) * (a > 5 ? 1 : -1), dd = a * x + a * b - cc * x;
      const lhs = `${a}(x ${b < 0 ? '-' : '+'} ${Math.abs(b)})`, rhs = `${cc}x ${dd < 0 ? '-' : '+'} ${Math.abs(dd)}`;
      if (a === cc) return makeProblem(skill, 1, seed + 1);
      return { ...base, prompt: `Solve ${lhs} = ${rhs}.`, kind: 'number', answer: String(x), hint: 'Multiply out the bracket, gather the x terms on one side and the numbers on the other.', steps: [`${a}x ${a * b < 0 ? '-' : '+'} ${Math.abs(a * b)} = ${rhs}`, `${a - cc}x = ${dd - a * b}`, `x = ${x}`], wrong: [{ answer: tidyShow(`(${dd} - ${b})/(${a} - ${cc})`), cause: 'The bracket was not multiplied out fully: every term inside is multiplied by ' + a + '.' }] };
    }
    case 'quadratic': {
      const p = nz(r, -7, 7), q = nz(r, -7, 7), lead = level === 3 ? int(r, 2, 3) : 1;
      const b = -lead * (p + q), c = lead * p * q;
      const eq = `${lead === 1 ? '' : lead}x^2 ${b < 0 ? '-' : '+'} ${Math.abs(b)}x ${c < 0 ? '-' : '+'} ${Math.abs(c)} = 0`.replace(/ \+ 0x| - 0x/, '');
      const roots = [...new Set([p, q])].sort((u, v) => u - v);
      return {
        ...base,
        prompt: `Solve ${eq}. Give every solution.`,
        kind: 'set',
        answer: roots.join(', '),
        hint: lead === 1 ? 'Find two numbers that multiply to the constant term and add to the x coefficient, then factorise.' : `Take out the common factor ${lead} first, then factorise.`,
        steps: [`${lead === 1 ? '' : `${lead}`}(x ${p < 0 ? '+' : '-'} ${Math.abs(p)})(x ${q < 0 ? '+' : '-'} ${Math.abs(q)}) = 0`, `So x = ${roots.join(' or x = ')}`],
        wrong: [{ answer: roots.map((v) => -v).sort((u, v) => u - v).join(', '), cause: 'The signs are the wrong way round: if (x − a) is a factor, the solution is x = a.' }],
      };
    }
    case 'limit': {
      const a = nz(r, -5, 5);
      if (level === 3) {
        const k = nz(r, 2, 9);
        return { ...base, prompt: `Find the limit of sin(${k}x)/x as x approaches 0.`, kind: 'number', answer: String(k), hint: 'Rewrite it as k·sin(kx)/(kx) and use the limit of sin(u)/u as u → 0.', steps: [`sin(${k}x)/x = ${k} · sin(${k}x)/(${k}x)`, `sin(u)/u → 1 as u → 0, so the limit is ${k}`], wrong: [{ answer: '0', cause: 'Substituting x = 0 gives 0/0, which is not 0: it says more work is needed.' }, { answer: '1', cause: 'sin(kx)/x is not sin(u)/u: there is a factor of k to account for.' }] };
      }
      const b = level === 1 ? a : nz(r, -5, 5);
      const num = level === 1 ? `x^2 - ${a * a}` : `x^2 ${-(a + b) < 0 ? '-' : '+'} ${Math.abs(a + b)}x ${a * b < 0 ? '-' : '+'} ${Math.abs(a * b)}`;
      const ans = level === 1 ? 2 * a : a - b;
      return { ...base, prompt: `Find the limit of (${num.replace(/ \+ 0x| - 0x/, '')})/(x ${a < 0 ? '+' : '-'} ${Math.abs(a)}) as x approaches ${a}.`, kind: 'number', answer: String(ans), hint: 'Substituting gives 0/0: factorise the top and cancel the common factor first.', steps: [`The top factorises: (x ${a < 0 ? '+' : '-'} ${Math.abs(a)})(x ${(level === 1 ? a : b) < 0 ? '+' : '-'} ${Math.abs(level === 1 ? a : b)})`, `Cancel (x ${a < 0 ? '+' : '-'} ${Math.abs(a)}), then substitute x = ${a}: ${ans}`], wrong: [{ answer: '0', cause: 'Substituting straight away gives 0/0, which is not 0: factorise and cancel first.', gap: 'quadratic' }] };
    }
    case 'equilibrium': {
      const bq = int(r, 1, 4), dq = int(r, 1, 4), Q = int(r, 5, 30) * (bq + dq) > 200 ? int(r, 5, 15) : int(r, 5, 30), c = int(r, 2, 20);
      const t = level >= 2 ? int(r, 1, 3) * (bq + dq) : 0;
      const a = c + (bq + dq) * Q + t;
      const qStar = (a - c - t) / (bq + dq);
      const pb = a - bq * qStar;
      const askPrice = level === 3;
      return {
        ...base,
        prompt: `Demand is P = ${a} − ${bq}Q and supply is P = ${c} + ${dq}Q${t ? `, with a tax of ${t} per unit on sellers` : ''}. ${askPrice ? 'What price do buyers pay?' : 'What quantity is traded?'}`,
        kind: 'number',
        answer: String(askPrice ? pb : qStar),
        hint: t ? 'With a tax on sellers, the price buyers pay is the supply price plus the tax: set the demand price equal to the supply price plus the tax.' : 'At equilibrium the demand price equals the supply price: set them equal and solve for Q.',
        steps: [`${a} − ${bq}Q = ${c} + ${dq}Q${t ? ` + ${t}` : ''}`, `${bq + dq}Q = ${a - c - t}`, `Q = ${qStar}`, ...(askPrice ? [`Buyers pay P = ${a} − ${bq}·${qStar} = ${pb}`] : [])],
        wrong: [
          { answer: String(askPrice ? a - bq * ((a - c) / (bq + dq)) : (a - c) / (bq + dq)), cause: 'The tax has been left out: sellers need the supply price plus the tax.' },
          { answer: String(askPrice ? pb - t : (a - c - t) / Math.max(1, Math.abs(bq - dq))), cause: askPrice ? 'That is the price sellers keep; buyers pay the tax on top.' : 'The slopes were subtracted: gathering the Q terms adds them (bQ moves across as +bQ).', gap: askPrice ? undefined : 'linear' },
        ],
      };
    }
    case 'kinematics': {
      const u = int(r, 0, 20), a = int(r, 1, 10), t = int(r, 2, 8);
      if (level === 1) return { ...base, prompt: `A car starts at ${u} m/s and accelerates at ${a} m/s² for ${t} s. What is its final speed, in m/s?`, kind: 'number', answer: String(u + a * t), hint: 'v = u + at.', steps: [`v = u + at = ${u} + ${a}·${t}`, `v = ${u + a * t} m/s`], wrong: [{ answer: String(a * t), cause: 'The starting speed has been left out: v = u + at.' }] };
      if (level === 2) return { ...base, prompt: `A car starts at ${u} m/s and accelerates at ${a} m/s² for ${t} s. How far does it travel, in m?`, kind: 'number', answer: String(u * t + 0.5 * a * t * t), hint: 's = ut + ½at².', steps: [`s = ut + ½at² = ${u}·${t} + ½·${a}·${t}²`, `s = ${u * t + 0.5 * a * t * t} m`], wrong: [{ answer: String(u * t + a * t * t), cause: 'The ½ in ½at² is missing.' }, { answer: String(u * t), cause: 'The acceleration has been left out: s = ut + ½at².' }] };
      const v = u + a * t;
      return { ...base, prompt: `A car speeds up from ${u} m/s to ${v} m/s with a steady acceleration of ${a} m/s². How far does it travel, in m?`, kind: 'number', answer: String((v * v - u * u) / (2 * a)), hint: 'v² = u² + 2as: no time is given, so use the equation without t.', steps: [`v² = u² + 2as, so s = (v² − u²)/(2a)`, `s = (${v}² − ${u}²)/(2·${a}) = ${(v * v - u * u) / (2 * a)} m`], wrong: [{ answer: String((v * v - u * u) / a), cause: 'The 2 in 2as is missing.' }, { answer: String(((v - u) * (v - u)) / (2 * a)), cause: '(v − u)² is not v² − u²: square each speed first.' }] };
    }
    case 'ohm': {
      const V = int(r, 2, 12) * 2, R1 = int(r, 1, 10) * 10, R2 = int(r, 1, 10) * 10;
      if (level === 1) return { ...base, prompt: `A ${V} V battery drives current through a ${R1} Ω resistor. What is the current, in amps?`, kind: 'number', answer: tidyShow(`${V}/${R1}`), hint: 'Ohm’s law: V = IR, so I = V/R.', steps: [`I = V/R = ${V}/${R1}`, `I = ${tidyShow(`${V}/${R1}`)} A`], wrong: [{ answer: String(V * R1), cause: 'Multiplied where it should divide: I = V/R.' }, { answer: tidyShow(`${R1}/${V}`), cause: 'Upside down: I = V/R, not R/V.' }] };
      if (level === 2) return { ...base, prompt: `A ${V} V battery is connected to ${R1} Ω and ${R2} Ω resistors in series. What is the current, in amps?`, kind: 'number', answer: tidyShow(`${V}/(${R1} + ${R2})`), hint: 'In series, resistances add.', steps: [`R = ${R1} + ${R2} = ${R1 + R2} Ω`, `I = ${V}/${R1 + R2} = ${tidyShow(`${V}/(${R1 + R2})`)} A`], wrong: [{ answer: tidyShow(`${V}/(${R1}*${R2}/(${R1}+${R2}))`), cause: 'That treats them as parallel: in series the resistances simply add.' }] };
      return { ...base, prompt: `What is the equivalent resistance of ${R1} Ω and ${R2} Ω in parallel, in ohms?`, kind: 'number', answer: tidyShow(`${R1}*${R2}/(${R1}+${R2})`), hint: 'In parallel: 1/R = 1/R₁ + 1/R₂ (for two: product over sum).', steps: [`R = R₁R₂/(R₁ + R₂) = ${R1}·${R2}/(${R1 + R2})`, `R = ${tidyShow(`${R1}*${R2}/(${R1}+${R2})`)} Ω`], wrong: [{ answer: String(R1 + R2), cause: 'Added as if in series: in parallel the equivalent is smaller than either.' }, { answer: tidyShow(`1/${R1} + 1/${R2}`), cause: 'That is 1/R: take the reciprocal at the end.' }] };
    }
    case 'determinant': {
      const m = Array.from({ length: level === 1 ? 4 : 9 }, () => int(r, -5, 7));
      if (level === 1) {
        const [a, b, c, dd] = m;
        return { ...base, prompt: `Find the determinant of [[${a}, ${b}], [${c}, ${dd}]].`, kind: 'number', answer: String(a * dd - b * c), hint: 'For [[a, b], [c, d]]: ad − bc.', steps: [`ad − bc = ${a}·${dd} − ${b}·${c}`, `= ${a * dd - b * c}`], wrong: [{ answer: String(a * dd + b * c), cause: 'The cross term is subtracted: ad − bc.' }, { answer: String(a * b - c * dd), cause: 'Multiply along the diagonals: ad − bc, not ab − cd.' }] };
      }
      const [a, b, c, dd, e, f, g, h, i] = m;
      const det = a * (e * i - f * h) - b * (dd * i - f * g) + c * (dd * h - e * g);
      return { ...base, prompt: `Find the determinant of [[${a}, ${b}, ${c}], [${dd}, ${e}, ${f}], [${g}, ${h}, ${i}]].`, kind: 'number', answer: String(det), hint: 'Expand along the first row: a(ei − fh) − b(di − fg) + c(dh − eg). Mind the minus on the middle term.', steps: [`a(ei − fh) = ${a}·(${e * i - f * h})`, `− b(di − fg) = −${b}·(${dd * i - f * g})`, `+ c(dh − eg) = ${c}·(${dd * h - e * g})`, `= ${det}`], wrong: [{ answer: String(a * (e * i - f * h) + b * (dd * i - f * g) + c * (dd * h - e * g)), cause: 'The middle term of the expansion is subtracted (the signs alternate + − +).' }] };
    }
  }
}

// ── showing a problem ───────────────────────────────────────────────

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
/** A problem as mathematics is printed: powers raised, products as dots (what is typed back can be either). */
export const pretty = (s: string) =>
  s
    .replace(/\^(-?\d+)/g, (_, d: string) => [...d].map((c) => SUP[c] ?? c).join(''))
    .replace(/\s*\*\s*/g, '·')
    .replace(/\bsqrt\(/g, '√(');

// ── checking an answer ──────────────────────────────────────────────

export interface Verdict {
  correct: boolean | null;
  /** what to say, without the answer */
  message: string;
  /** the earlier skill a mistake points to */
  gap?: Skill;
}

const norm = (src: string) =>
  src
    .trim()
    .replace(/^(?:my answer is|answer:?|i got|it'?s|it is)\s*/i, '')
    .replace(/^(?:y'|dy\/dx|f'\(x\)|y|x|q|p|v|s|i|r)\s*=\s*/i, '')
    .replace(/[−–]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\be\^\(([^()]+)\)/g, 'exp($1)')
    .replace(/\be\^([a-z0-9]+)/gi, 'exp($1)')
    .replace(/\.$/, '')
    .trim();

/** A number written as a number or an exact expression ("8/3", "2.67", "-4"). */
function numberOf(src: string): number | null {
  const t = norm(src).replace(/\s*(?:m\/s|m|a|amps?|ohms?|Ω|v|units?)$/i, '');
  const r = tryParse(t);
  if (!r.ast) return null;
  try {
    const v = S.value(S.fromAst(r.ast));
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** Check an answer against the problem, and say what probably went wrong when it is wrong. */
export function checkAnswer(p: Problem, given: string): Verdict {
  const raw = norm(given);
  if (!raw) return { correct: null, message: 'Write your answer after “my answer is”.' };
  if (p.kind === 'expr') {
    const r = tryParse(raw);
    if (!r.ast) return { correct: null, message: `“${given}” could not be read as an expression: ${r.error}` };
    let mine: S.E;
    try {
      mine = S.fromAst(r.ast);
    } catch {
      return { correct: null, message: 'That expression cannot be checked here.' };
    }
    const same = S.sameExpr(mine, S.read(p.answer));
    if (same.same === true) return { correct: true, message: 'Correct.' };
    if (same.same === null) return { correct: null, message: `That could not be checked: ${same.why}` };
    for (const w of p.wrong) {
      try {
        if (S.sameExpr(mine, S.read(w.answer)).same === true) return { correct: false, message: `Not yet. ${w.cause}`, ...(w.gap ? { gap: w.gap } : {}) };
      } catch {
        /* a wrong form that cannot be read is skipped */
      }
    }
    const at = same.at ? Object.entries(same.at).map(([k, v]) => `${k} = ${Number(v.toPrecision(3))}`).join(', ') : '';
    return { correct: false, message: `Not yet: your answer and the derivative differ${at ? ` (for example at ${at})` : ''}. Check each term again, or ask for a hint.` };
  }
  if (p.kind === 'set') {
    const want = (p.answer.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).sort((a, b) => a - b);
    const got = [...new Set((raw.match(/-?\d+(?:\.\d+)?(?:\/\d+)?/g) ?? []).map((s) => numberOf(s)).filter((v): v is number => v !== null))].sort((a, b) => a - b);
    if (!got.length) return { correct: null, message: 'Give the solutions as numbers, for example “x = 2 or x = 3”.' };
    const eq = (a: number[], b: number[]) => a.length === b.length && a.every((v, k) => Math.abs(v - b[k]) < 1e-6);
    if (eq(got, want)) return { correct: true, message: 'Correct: both solutions.' };
    for (const w of p.wrong) {
      const ww = (w.answer.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).sort((a, b) => a - b);
      if (eq(got, ww)) return { correct: false, message: `Not yet. ${w.cause}`, ...(w.gap ? { gap: w.gap } : {}) };
    }
    const right = got.filter((g) => want.some((v) => Math.abs(v - g) < 1e-6)).length;
    return { correct: false, message: right ? `Not yet: ${right} of your solutions ${right === 1 ? 'is' : 'are'} right, but ${got.length > want.length ? 'there is one too many' : want.length > got.length ? 'one is missing' : 'not all of them'}. Substitute each back into the equation to check.` : 'Not yet: substitute your solutions back into the equation; neither makes it zero.' };
  }
  const v = numberOf(raw);
  if (v === null) return { correct: null, message: `“${given}” could not be read as a number.` };
  const want = S.value(S.read(p.answer));
  const dp = /\.(\d+)/.exec(raw)?.[1].length ?? 0;
  const tol = Math.max(1e-9 * Math.max(1, Math.abs(want)), dp ? 0.5 * 10 ** -dp : 0, 1e-6 * Math.abs(want));
  if (Math.abs(v - want) <= tol) return { correct: true, message: dp && Math.abs(v - want) > 1e-9 ? `Correct (to the ${dp} decimal place${dp === 1 ? '' : 's'} you gave).` : 'Correct.' };
  for (const w of p.wrong) {
    try {
      const wv = S.value(S.read(w.answer));
      if (Math.abs(v - wv) <= Math.max(tol, 1e-9)) return { correct: false, message: `Not yet. ${w.cause}`, ...(w.gap ? { gap: w.gap } : {}) };
    } catch {
      /* skipped */
    }
  }
  return { correct: false, message: `Not yet: that is ${v > want ? 'too large' : 'too small'}. Check each step, or ask for a hint.` };
}

// ── a problem's id, and the attempts written on it ──────────────────

/** A problem's id carries what makes it again: u_pr_<skill>_<level>_<seed>. */
export const problemId = (p: Pick<Problem, 'skill' | 'level' | 'seed'>) => `u_pr_${SKILLS[p.skill].code}_${p.level}_${p.seed}`;
export function problemOf(id: string): Problem | null {
  const m = /^u_pr_([a-z]+)_([123])_(\d{1,9})(?:_\d+)?$/.exec(id);
  const skill = m ? BY_CODE.get(m[1]) : undefined;
  return m && skill ? makeProblem(skill, Number(m[2]) as 1 | 2 | 3, Number(m[3])) : null;
}

export interface Attempt {
  answer: string;
  correct: boolean;
  revealed?: boolean;
}
const ATTEMPT_RE = /^Attempt \d+: (.*) — (correct|not yet)\b/;
/** The attempts recorded on a problem (one line each, in the words the person sees). */
export function attemptsIn(detail: string | undefined): Attempt[] {
  const out: Attempt[] = [];
  let revealed = false;
  for (const line of (detail ?? '').split('\n')) {
    if (/^Solution shown\b/.test(line)) revealed = true;
    const m = ATTEMPT_RE.exec(line.trim());
    if (m) out.push({ answer: m[1], correct: m[2] === 'correct', ...(revealed ? { revealed: true } : {}) });
  }
  return out;
}
export const attemptLine = (n: number, answer: string, v: Verdict) => `Attempt ${n}: ${answer.replace(/\n/g, ' ').slice(0, 120)} — ${v.correct ? 'correct' : 'not yet'}${v.correct ? '' : `: ${v.message.replace(/^Not yet[.:]\s*/, '')}`}`;

// ── mastery, level and what to practise next ────────────────────────

/** Bayesian knowledge tracing: standard, published-default parameters (not fitted to anyone). */
export const BKT = { init: 0.2, learn: 0.15, slip: 0.1, guess: 0.2 } as const;
export function masteryAfter(attempts: boolean[]): number {
  let p: number = BKT.init;
  for (const ok of attempts) {
    const post = ok ? (p * (1 - BKT.slip)) / (p * (1 - BKT.slip) + (1 - p) * BKT.guess) : (p * BKT.slip) / (p * BKT.slip + (1 - p) * (1 - BKT.guess));
    p = post + (1 - post) * BKT.learn;
  }
  return p;
}

export interface SkillRecord {
  skill: Skill;
  attempts: number;
  correct: number;
  mastery: number;
  /** the level the next problem should be */
  level: 1 | 2 | 3;
  /** earlier skills recent mistakes pointed to */
  gaps: Skill[];
}
export interface PracticeItem {
  id: string;
  detail?: string;
}
/** Every skill practised in these items: attempts, an estimate of mastery, the next level, the gaps noticed. */
export function records(items: PracticeItem[]): SkillRecord[] {
  const by = new Map<Skill, { seq: boolean[]; level: 1 | 2 | 3; streak: number; gaps: Skill[] }>();
  for (const it of items) {
    const p = problemOf(it.id);
    if (!p) continue;
    const r = by.get(p.skill) ?? { seq: [], level: 1, streak: 0, gaps: [] };
    for (const a of attemptsIn(it.detail)) {
      if (a.revealed) continue;
      r.seq.push(a.correct);
      // the level follows the attempts: up after two right in a row, down after a wrong one
      if (a.correct) {
        r.streak++;
        if (r.streak >= 2 && p.level >= r.level) {
          r.level = Math.min(3, p.level + 1) as 1 | 2 | 3;
          r.streak = 0;
        }
      } else {
        r.streak = 0;
        r.level = Math.max(1, Math.min(r.level, p.level) - 1) as 1 | 2 | 3;
        const v = checkAnswer(p, a.answer);
        if (v.gap && v.gap !== p.skill && !r.gaps.includes(v.gap)) r.gaps.push(v.gap);
      }
    }
    by.set(p.skill, r);
  }
  return [...by].map(([skill, r]) => ({ skill, attempts: r.seq.length, correct: r.seq.filter(Boolean).length, mastery: masteryAfter(r.seq), level: r.level, gaps: r.gaps }));
}

export interface NextChoice {
  skill: Skill;
  level: 1 | 2 | 3;
  /** why this one, in words */
  why: string;
}
/** What to practise next: the asked-for skill, unless recent mistakes point to an earlier one that is not yet secure. */
export function nextProblem(items: PracticeItem[], asked: Skill | null): NextChoice {
  const recs = records(items);
  const rec = (s: Skill) => recs.find((r) => r.skill === s);
  // the skill in play: asked for, or the one practised last
  const last = [...items].reverse().map((i) => problemOf(i.id)).find((p): p is Problem => !!p);
  const skill = asked ?? last?.skill ?? 'power';
  const r = rec(skill);
  // two recent mistakes that point to an earlier skill: that skill first, if it is not secure
  const recent = items.filter((i) => problemOf(i.id)?.skill === skill).flatMap((i) => attemptsIn(i.detail).filter((a) => !a.revealed).map((a) => ({ a, p: problemOf(i.id)! })));
  const lastTwo = recent.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((x) => !x.a.correct)) {
    const gaps = lastTwo.map((x) => checkAnswer(x.p, x.a.answer).gap).filter((g): g is Skill => !!g && g !== skill);
    const back = gaps[0] ?? SKILLS[skill].rests.find((s) => (rec(s)?.mastery ?? 0) < 0.6);
    if (back && (rec(back)?.mastery ?? 0) < 0.95) return { skill: back, level: rec(back)?.level ?? 1, why: `Two answers in a row went wrong in a way that points to ${SKILLS[back].name}: a problem on that first.` };
  }
  if (r && r.mastery >= 0.95 && r.level === 3 && SKILLS[skill].next && !asked) {
    const nx = SKILLS[skill].next!;
    return { skill: nx, level: rec(nx)?.level ?? 1, why: `${cap(SKILLS[skill].name)} looks secure: on to ${SKILLS[nx].name}.` };
  }
  return { skill, level: r?.level ?? 1, why: r ? `Level ${r.level} of ${SKILLS[skill].name} (${r.correct} of ${r.attempts} right so far).` : `Starting ${SKILLS[skill].name} at level 1.` };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
