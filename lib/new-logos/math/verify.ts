// lib/new-logos/math/verify.ts — WHERE A LINE OF WORKING FIRST GOES WRONG.
//
// A person's steps are checked one against the one before, by computation:
//   - an expression rewritten must keep its value (checked symbolically, else at many points);
//   - an equation transformed must keep its solutions: the same equation scaled (adding to both sides, multiplying by a
//     non-zero number) is fine; a step that gains a solution (squaring both sides) or loses one (dividing by something
//     that can be zero) is said to;
//   - "x = 3" at the end is checked by putting it back into the original;
//   - a derivative is checked against the one worked out by the rules.
// A step that changes the value is a VERIFIED error, with a point that shows it. What probably went wrong (a sign, a
// missing chain-rule factor, a term dropped, an arithmetic slip) is a SUSPECTED cause, said as such. Nothing is
// rewritten for the person, and no full solution is given: the point of this is that they can fix it themselves.
//
// Pure: no I/O.

import { parse } from '../expr';
import { contains, derivative, div, expand, fromAst, mul, neg, num, sameExpr, show, simplify, solve, sub, substitute, symbols, value, type E } from './symbolic';

export type StepKind = 'expression' | 'equation' | 'derivative';
export interface ParsedStep {
  text: string;
  kind: StepKind;
  lhs: E;
  rhs?: E;
  /** for a derivative step: of what, by which variable */
  of?: E;
  by?: string;
}
export interface StepCheck {
  index: number;
  status: 'valid' | 'invalid' | 'unverified';
  /** verified: proven by computation; suspected: a likely cause, not proven */
  certainty?: 'verified' | 'suspected';
  message: string;
  cause?: string;
  witness?: Record<string, number>;
}

/** "3x + 2", "2x + 3 = 7", "d/dx (x^2) = 2x" — a step as written. */
export function parseStep(text: string): ParsedStep {
  const t = text.trim().replace(/−/g, '-');
  const d = /^d\s*\/\s*d\s*([A-Za-z])\s*(?:\[|\()(.+)(?:\]|\))\s*=\s*(.+)$/.exec(t) ?? /^(?:the )?derivative of (.+?) (?:with respect to ([A-Za-z]) )?(?:is|=)\s*(.+)$/i.exec(t);
  if (d) {
    const [by, of, res] = d[0].startsWith('d') && /^d\s*\//.test(d[0]) ? [d[1], d[2], d[3]] : [d[2] ?? 'x', d[1], d[3]];
    return { text, kind: 'derivative', lhs: fromAst(parse(res)), of: fromAst(parse(of)), by };
  }
  const parts = t.split(/(?<![<>!=])=(?!=)/);
  if (parts.length === 2) return { text, kind: 'equation', lhs: fromAst(parse(parts[0])), rhs: fromAst(parse(parts[1])) };
  if (parts.length > 2) {
    // a chain a = b = c: checked as the first and last
    return { text, kind: 'equation', lhs: fromAst(parse(parts[0])), rhs: fromAst(parse(parts[parts.length - 1])) };
  }
  return { text, kind: 'expression', lhs: fromAst(parse(t)) };
}

/** Why a value changed, as a likely cause (never claimed as proven). */
function causeOf(prev: E, next: E, equation = false): string | undefined {
  try {
    const diff = simplify(sub(next, prev));
    // a sign flipped on one term: the difference is twice (minus) a term of the previous step
    const terms = prev.k === 'add' ? prev.ts : [prev];
    for (const t of terms) {
      if (sameExpr(diff, mul(num(-2), t)).same === true) return `A sign looks wrong: the term ${show(t)} has changed sign.`;
      if (sameExpr(diff, neg(t)).same === true) return `A term seems to have been dropped: ${show(t)}.`;
    }
    if (diff.k === 'num') return equation ? 'An arithmetic slip in this step (a number moved or combined wrongly).' : `An arithmetic slip: the two differ by ${show(diff)}.`;
    // a term lost in multiplying out: the difference is (minus) one term of the expanded step before
    const expanded = expand(prev);
    for (const t of expanded.k === 'add' ? expanded.ts : [expanded]) if (sameExpr(diff, neg(t)).same === true) return `A term seems to have been lost in multiplying out: ${show(t)}.`;
    if (sameExpr(next, neg(prev)).same === true) return 'The whole expression has changed sign.';
    const ratio = simplify(div(next, prev));
    if (ratio.k === 'num') return `It has been multiplied by ${show(ratio)} somewhere.`;
  } catch {
    /* no likely cause found */
  }
  return undefined;
}

function equationDiff(s: ParsedStep): E {
  return simplify(sub(s.lhs, s.rhs!));
}

/** Check a line of working, step by step. The first invalid step is where it went wrong. */
export function checkSteps(texts: string[], opts: { variable?: string; /** say the solutions themselves (off by default: checking is not answering) */ reveal?: boolean } = {}): { checks: StepCheck[]; firstError: number | null } {
  const checks: StepCheck[] = [];
  const steps: (ParsedStep | null)[] = texts.map((t) => {
    try {
      return parseStep(t);
    } catch {
      return null;
    }
  });
  let firstError: number | null = null;
  let original: ParsedStep | null = null;
  const fail = (c: StepCheck) => {
    checks.push(c);
    if (firstError === null && c.status === 'invalid') firstError = c.index;
  };
  steps.forEach((s, i) => {
    if (!s) return fail({ index: i, status: 'unverified', message: 'This step could not be read as mathematics.' });
    if (s.kind === 'derivative') return fail(checkDerivative(s, i));
    if (i === 0 || !steps[i - 1]) {
      if (s.kind === 'equation') original = s;
      return checks.push({ index: i, status: 'valid', message: i === 0 ? 'The starting point.' : 'Checked from here.' });
    }
    const prev = steps[i - 1]!;
    if (s.kind === 'expression' && prev.kind === 'expression') {
      const same = sameExpr(prev.lhs, s.lhs);
      if (same.same === true) return checks.push({ index: i, status: 'valid', certainty: 'verified', message: same.how === 'identical' ? 'The same expression, rewritten.' : 'Equal to the step before at every point checked.' });
      if (same.same === null) return checks.push({ index: i, status: 'unverified', message: same.why });
      return fail({ index: i, status: 'invalid', certainty: 'verified', message: `This changes the value${same.at ? `: at ${pointText(same.at)} the step before gives ${round(same.a!)} and this one gives ${round(same.b!)}` : ''}.`, witness: same.at, cause: causeOf(prev.lhs, s.lhs) });
    }
    if (s.kind === 'equation' && prev.kind === 'equation') {
      if (!original) original = prev;
      const x = opts.variable ?? pickVariable(prev, s);
      const a = equationDiff(prev), b = equationDiff(s);
      // the same equation, scaled by a non-zero constant
      try {
        const ratio = simplify(div(b, a));
        if (ratio.k === 'num' && value(ratio) !== 0) return checks.push({ index: i, status: 'valid', certainty: 'verified', message: 'An equivalent equation (the same done to both sides).' });
        if (!x || !contains(ratio, x)) {
          const r = sameExpr(b, mul(ratio, a));
          if (r.same === true && x && !contains(ratio, x)) return checks.push({ index: i, status: 'valid', certainty: 'verified', message: `Equivalent, provided ${show(ratio)} is not zero.` });
        }
      } catch {
        /* compare the solutions instead */
      }
      if (x) {
        const before = solutionsOf(prev, x), after = solutionsOf(s, x);
        if (before && after) {
          const gained = after.filter((v) => !before.some((u) => close(u, v)));
          const lost = before.filter((v) => !after.some((u) => close(u, v)));
          if (!gained.length && !lost.length) return checks.push({ index: i, status: 'valid', certainty: 'verified', message: 'The same solutions as the step before.' });
          const show_ = (vs: number[]) => (opts.reveal ? ` (${x} = ${vs.map(round).join(', ')})` : '');
          if (gained.length && !lost.length) return fail({ index: i, status: 'invalid', certainty: 'verified', message: `This step gains a solution the step before does not have${show_(gained)}: squaring both sides, or multiplying by something with ${x} in it, can do that.` });
          if (lost.length && !gained.length) return fail({ index: i, status: 'invalid', certainty: 'verified', message: `This step loses a solution${show_(lost)}: dividing by something that can be zero does that.` });
          return fail({ index: i, status: 'invalid', certainty: 'verified', message: opts.reveal ? `The solutions change: before, ${x} = ${before.map(round).join(', ') || 'none'}; now, ${x} = ${after.map(round).join(', ') || 'none'}.` : 'This equation is not satisfied by the same values as the one before: something done here was not done equally to both sides.', cause: causeOf(a, b, true) });
        }
      }
      const r = sameExpr(a, b);
      if (r.same === true) return checks.push({ index: i, status: 'valid', certainty: 'verified', message: 'An equivalent equation.' });
      return fail({ index: i, status: 'invalid', certainty: 'verified', message: 'This equation is not equivalent to the one before.', cause: causeOf(a, b, true) });
    }
    if (s.kind === 'equation' && prev.kind === 'expression') return checks.push({ index: i, status: 'unverified', message: 'An equation after an expression: checked from here.' });
    return checks.push({ index: i, status: 'unverified', message: 'Compared with the step before, this could not be checked.' });
  });
  // a final "x = value": put it back into the original equation
  const last = steps[steps.length - 1];
  if (original && last && last.kind === 'equation' && last.lhs.k === 'sym' && !contains(last.rhs!, last.lhs.n) && steps.length > 1) {
    const x = last.lhs.n;
    const o = original as ParsedStep;
    const check = value(substitute(equationDiff(o), x, last.rhs!));
    const c = checks[checks.length - 1];
    if (Number.isFinite(check) && Math.abs(check) > 1e-9) {
      if (c.status !== 'invalid') {
        c.status = 'invalid';
        c.certainty = 'verified';
        c.message = `${x} = ${show(last.rhs!)} does not satisfy the original equation (the two sides differ by ${round(check)}).`;
        if (firstError === null) firstError = c.index;
      }
    } else if (Number.isFinite(check) && c.status === 'valid') c.message += ` And ${x} = ${show(last.rhs!)} satisfies the original equation.`;
  }
  return { checks, firstError };
}

function checkDerivative(s: ParsedStep, index: number): StepCheck {
  const x = s.by ?? 'x';
  let correct: E;
  try {
    correct = simplify(derivative(s.of!, x));
  } catch (e) {
    return { index, status: 'unverified', message: e instanceof Error ? e.message : 'That derivative cannot be checked here.' };
  }
  const r = sameExpr(correct, s.lhs);
  if (r.same === true) return { index, status: 'valid', certainty: 'verified', message: `Correct: that is the derivative of ${show(s.of!)}.` };
  if (r.same === null) return { index, status: 'unverified', message: r.why };
  return { index, status: 'invalid', certainty: 'verified', message: `Not the derivative of ${show(s.of!)}${r.at ? `: at ${pointText(r.at)} it should be ${round(r.a!)}, and this gives ${round(r.b!)}` : ''}.`, witness: r.at, cause: derivativeCause(s.of!, s.lhs, correct, x) };
}

/** The usual derivative mistakes, as suspected causes. */
function derivativeCause(f: E, claimed: E, correct: E, x: string): string | undefined {
  try {
    if (sameExpr(claimed, neg(correct)).same === true) return 'The sign is the wrong way round (check the derivative of cos, or a minus in the quotient rule).';
    const ratio = simplify(div(correct, claimed));
    if (ratio.k === 'num') return `Off by a constant factor of ${show(ratio)}.`;
    // a missing chain-rule factor: correct = claimed · (inner derivative)
    if (contains(ratio, x)) {
      const inner = innerOf(f);
      if (inner && sameExpr(ratio, simplify(derivative(inner, x))).same === true) return `The chain rule's factor seems to be missing: multiply by the derivative of ${show(inner)}.`;
    }
    // the product rule replaced by the product of derivatives
    if (f.k === 'mul' && f.fs.length === 2) {
      const [u, v] = f.fs;
      if (sameExpr(claimed, mul(f.k === 'mul' ? { k: 'num', r: f.c } : num(1), derivative(u, x), derivative(v, x))).same === true) return "That is the product of the derivatives; the product rule is u'v + uv'.";
    }
  } catch {
    /* none found */
  }
  return undefined;
}
function innerOf(f: E): E | null {
  if (f.k === 'fn' && f.args.length === 1 && f.args[0].k !== 'sym') return f.args[0];
  if (f.k === 'pow' && f.b.k !== 'sym') return f.b;
  if (f.k === 'mul' && f.fs.length === 1) return innerOf(f.fs[0]);
  return null;
}

function pickVariable(a: ParsedStep, b: ParsedStep): string | undefined {
  const names = new Set([...symbols(a.lhs), ...symbols(a.rhs!), ...symbols(b.lhs), ...symbols(b.rhs!)]);
  if (names.has('x')) return 'x';
  return names.size === 1 ? [...names][0] : undefined;
}
function solutionsOf(s: ParsedStep, x: string): number[] | null {
  const r = solve(s.lhs, s.rhs!, x);
  if (r.kind === 'exact') return r.values.map((v) => value(v)).filter(Number.isFinite).sort((p, q) => p - q);
  if (r.kind === 'approx') return r.values;
  if (r.kind === 'none') return [];
  return null;
}
const close = (a: number, b: number) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(a));
const round = (v: number) => String(Number(v.toPrecision(6)));
const pointText = (at: Record<string, number>) => Object.entries(at).map(([k, v]) => `${k} = ${round(v)}`).join(', ');


