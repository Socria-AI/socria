// lib/new-logos/math/stats.ts — STATISTICS: describing data, probability distributions, inference and regression.
//
// Deterministic and standard: the sample (n − 1) and population variances said apart; percentiles by linear
// interpolation (the method most courses teach, said so); normal, binomial, Student's t, chi-squared and F
// distributions; confidence intervals and t-tests; correlation; least-squares regression (simple and multiple) with
// residuals, R², standard errors, t-statistics and p-values. Results carry the cautions a first course insists on:
// statistical significance is not practical importance, and correlation alone does not show causation.
//
// Pure: no I/O.

const finite = Number.isFinite;
export class StatsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatsError';
  }
}
const need = (xs: number[], n: number, what = 'values') => {
  if (xs.length < n) throw new StatsError(`At least ${n} ${what} are needed.`);
  if (!xs.every(finite)) throw new StatsError('Every value must be a number.');
};

// ── description ─────────────────────────────────────────────────────

export const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
export const mean = (xs: number[]) => (need(xs, 1), sum(xs) / xs.length);
export function median(xs: number[]): number {
  need(xs, 1);
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function mode(xs: number[]): number[] {
  need(xs, 1);
  const c = new Map<number, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  const top = Math.max(...c.values());
  return top === 1 ? [] : [...c].filter(([, n]) => n === top).map(([v]) => v).sort((a, b) => a - b);
}
/** Variance: the sample variance (n − 1) by default, the population variance (n) when asked. */
export function variance(xs: number[], population = false): number {
  need(xs, population ? 1 : 2);
  const m = mean(xs);
  return sum(xs.map((x) => (x - m) ** 2)) / (xs.length - (population ? 0 : 1));
}
export const sd = (xs: number[], population = false) => Math.sqrt(variance(xs, population));
/** The p-th percentile (0–100) by linear interpolation between order statistics. */
export function percentile(xs: number[], p: number): number {
  need(xs, 1);
  const s = [...xs].sort((a, b) => a - b);
  const h = (s.length - 1) * (p / 100), lo = Math.floor(h);
  return s[lo] + (h - lo) * ((s[Math.min(lo + 1, s.length - 1)] ?? s[lo]) - s[lo]);
}
export function fiveNumber(xs: number[]): { min: number; q1: number; median: number; q3: number; max: number; iqr: number; outliers: number[] } {
  const q1 = percentile(xs, 25), q3 = percentile(xs, 75), iqr = q3 - q1;
  return { min: Math.min(...xs), q1, median: median(xs), q3, max: Math.max(...xs), iqr, outliers: xs.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr) };
}
export function histogram(xs: number[], bins = 0): { lo: number; hi: number; count: number }[] {
  need(xs, 1);
  const k = bins || Math.max(1, Math.ceil(Math.log2(xs.length) + 1));
  const lo = Math.min(...xs), hi = Math.max(...xs), w = (hi - lo) / k || 1;
  const out = Array.from({ length: k }, (_, i) => ({ lo: lo + i * w, hi: lo + (i + 1) * w, count: 0 }));
  for (const x of xs) out[Math.min(k - 1, Math.floor((x - lo) / w))].count++;
  return out;
}

// ── special functions ───────────────────────────────────────────────

/** ln Γ(x), Lanczos approximation (accurate to about 15 digits). */
export function lnGamma(x: number): number {
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
/** The regularised incomplete beta function I_x(a, b), by Lentz's continued fraction (Numerical Recipes, betai). */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
function betacf(a: number, b: number, x: number): number {
  const FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-16) break;
  }
  return h;
}
/** The regularised lower incomplete gamma P(a, x). */
export function gammaInc(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let s = 1 / a, t = s;
    for (let n = 1; n < 500; n++) {
      t *= x / (a + n);
      s += t;
      if (Math.abs(t) < Math.abs(s) * 1e-15) break;
    }
    return s * Math.exp(-x + a * Math.log(x) - lnGamma(a));
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}
export function erf(x: number): number {
  const s = Math.sign(x);
  return s * gammaInc(0.5, x * x);
}

// ── distributions ───────────────────────────────────────────────────

export const normalPdf = (x: number, mu = 0, sigma = 1) => Math.exp(-0.5 * ((x - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI));
export const normalCdf = (x: number, mu = 0, sigma = 1) => 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));
/** The normal quantile (inverse CDF): Acklam's approximation refined by Newton's method. */
export function normalInv(p: number, mu = 0, sigma = 1): number {
  if (p <= 0 || p >= 1) throw new StatsError('A probability strictly between 0 and 1 is needed.');
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  let z: number;
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    z = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p > 1 - 0.02425) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    z = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else {
    const q = p - 0.5, r = q * q;
    z = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  for (let i = 0; i < 2; i++) z -= (normalCdf(z) - p) / normalPdf(z);
  return mu + sigma * z;
}
/** n choose k, exactly while it fits. */
export function choose(n: number, k: number): number {
  if (k < 0 || k > n || !Number.isInteger(n) || !Number.isInteger(k)) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}
export const permutations = (n: number, k: number) => (k < 0 || k > n ? 0 : Array.from({ length: k }, (_, i) => n - i).reduce((s, x) => s * x, 1));
export const binomialPmf = (k: number, n: number, p: number) => choose(n, k) * p ** k * (1 - p) ** (n - k);
export const binomialCdf = (k: number, n: number, p: number) => Array.from({ length: Math.floor(k) + 1 }, (_, i) => binomialPmf(i, n, p)).reduce((s, x) => s + x, 0);
export const poissonPmf = (k: number, lambda: number) => Math.exp(-lambda + k * Math.log(lambda) - lnGamma(k + 1));
/** Student's t CDF with ν degrees of freedom. */
export function tCdf(t: number, nu: number): number {
  const x = nu / (nu + t * t);
  const tail = 0.5 * betaInc(x, nu / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}
export function tInv(p: number, nu: number): number {
  if (p <= 0 || p >= 1) throw new StatsError('A probability strictly between 0 and 1 is needed.');
  let lo = -1e3, hi = 1e3;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (tCdf(m, nu) < p) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
export const chiSqCdf = (x: number, k: number) => gammaInc(k / 2, x / 2);
export const fCdf = (x: number, d1: number, d2: number) => (x <= 0 ? 0 : betaInc((d1 * x) / (d1 * x + d2), d1 / 2, d2 / 2));

// ── inference ───────────────────────────────────────────────────────

export const CAUTION = {
  significance: 'Statistical significance is not practical importance: a tiny effect can be significant in a large sample.',
  causation: 'Correlation alone does not show causation: a third factor, or the reverse direction, may explain it.',
};

/** A confidence interval for a mean: t-based from the sample's own standard deviation. */
export function meanInterval(xs: number[], level = 0.95): { mean: number; lo: number; hi: number; margin: number; se: number; df: number } {
  need(xs, 2);
  const m = mean(xs), se = sd(xs) / Math.sqrt(xs.length), df = xs.length - 1;
  const tc = tInv(1 - (1 - level) / 2, df);
  return { mean: m, lo: m - tc * se, hi: m + tc * se, margin: tc * se, se, df };
}
/** A confidence interval for a proportion (the normal approximation, with when it is not appropriate). */
export function proportionInterval(successes: number, n: number, level = 0.95): { p: number; lo: number; hi: number; margin: number; ok: boolean; note: string } {
  if (n <= 0 || successes < 0 || successes > n) throw new StatsError('Successes must be between 0 and the number of trials.');
  const p = successes / n, z = normalInv(1 - (1 - level) / 2), margin = z * Math.sqrt((p * (1 - p)) / n);
  const ok = successes >= 10 && n - successes >= 10;
  return { p, lo: p - margin, hi: p + margin, margin, ok, note: ok ? 'Normal approximation (at least 10 successes and 10 failures).' : 'Fewer than 10 successes or failures: the normal approximation is unreliable here.' };
}
/** One-sample t-test of H₀: μ = μ₀. */
export function tTest(xs: number[], mu0: number, tail: 'two' | 'less' | 'greater' = 'two'): { t: number; df: number; p: number; mean: number; note: string } {
  need(xs, 2);
  const m = mean(xs), se = sd(xs) / Math.sqrt(xs.length), df = xs.length - 1, t = (m - mu0) / se;
  const p = tail === 'two' ? 2 * (1 - tCdf(Math.abs(t), df)) : tail === 'less' ? tCdf(t, df) : 1 - tCdf(t, df);
  return { t, df, p, mean: m, note: CAUTION.significance };
}
/** Two independent samples, Welch's t-test (unequal variances). */
export function welch(a: number[], b: number[]): { t: number; df: number; p: number; diff: number } {
  need(a, 2);
  need(b, 2);
  const va = variance(a) / a.length, vb = variance(b) / b.length;
  const t = (mean(a) - mean(b)) / Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  return { t, df, p: 2 * (1 - tCdf(Math.abs(t), df)), diff: mean(a) - mean(b) };
}
export function correlation(x: number[], y: number[]): { r: number; note: string } {
  need(x, 3);
  if (x.length !== y.length) throw new StatsError('Both variables need the same number of observations.');
  const mx = mean(x), my = mean(y);
  const sxy = sum(x.map((v, i) => (v - mx) * (y[i] - my))), sxx = sum(x.map((v) => (v - mx) ** 2)), syy = sum(y.map((v) => (v - my) ** 2));
  if (sxx === 0 || syy === 0) throw new StatsError('A variable that does not vary has no correlation.');
  return { r: sxy / Math.sqrt(sxx * syy), note: CAUTION.causation };
}
/** Bayes' theorem: P(A | B) from P(B | A), P(A) and P(B | not A). */
export function bayes(pBgivenA: number, pA: number, pBgivenNotA: number): { posterior: number; pB: number } {
  const pB = pBgivenA * pA + pBgivenNotA * (1 - pA);
  return { posterior: (pBgivenA * pA) / pB, pB };
}

// ── regression ──────────────────────────────────────────────────────

export interface Regression {
  coefficients: { name: string; value: number; se: number; t: number; p: number; lo: number; hi: number }[];
  fitted: number[];
  residuals: number[];
  r2: number;
  adjR2: number;
  n: number;
  k: number;
  sigma: number;
  notes: string[];
}

/** Least squares: y on an intercept and the given predictors (columns), by the normal equations. */
export function regress(y: number[], predictors: Record<string, number[]>, level = 0.95): Regression {
  const names = Object.keys(predictors);
  const n = y.length, k = names.length + 1;
  need(y, k + 1, 'observations (more than the number of coefficients)');
  for (const nm of names) if (predictors[nm].length !== n) throw new StatsError(`${nm} has ${predictors[nm].length} values but there are ${n} observations.`);
  const X = y.map((_, i) => [1, ...names.map((nm) => predictors[nm][i])]);
  const XtX = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => sum(X.map((r) => r[a] * r[b]))));
  const inv = invertNumeric(XtX);
  if (!inv) throw new StatsError('The predictors are perfectly collinear (one is a combination of the others): the coefficients are not identified.');
  const Xty = Array.from({ length: k }, (_, a) => sum(X.map((r, i) => r[a] * y[i])));
  const beta = inv.map((row) => sum(row.map((v, j) => v * Xty[j])));
  const fitted = X.map((r) => sum(r.map((v, j) => v * beta[j])));
  const residuals = y.map((v, i) => v - fitted[i]);
  const sse = sum(residuals.map((e) => e * e)), my = mean(y), sst = sum(y.map((v) => (v - my) ** 2));
  const df = n - k, sigma = Math.sqrt(sse / df);
  const tc = tInv(1 - (1 - level) / 2, df);
  const coefficients = ['intercept', ...names].map((name, j) => {
    const se = sigma * Math.sqrt(inv[j][j]), t = beta[j] / se;
    return { name, value: beta[j], se, t, p: 2 * (1 - tCdf(Math.abs(t), df)), lo: beta[j] - tc * se, hi: beta[j] + tc * se };
  });
  const r2 = sst === 0 ? 1 : 1 - sse / sst;
  return { coefficients, fitted, residuals, r2, adjR2: 1 - ((1 - r2) * (n - 1)) / df, n, k, sigma, notes: [CAUTION.causation, 'The coefficients assume a linear relationship, independent errors with constant variance; look at the residuals before trusting the intervals.'] };
}
function invertNumeric(a: number[][]): number[][] | null {
  const n = a.length;
  const m = a.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    if (Math.abs(m[p][c]) < 1e-12) return null;
    [m[c], m[p]] = [m[p], m[c]];
    const d = m[c][c];
    m[c] = m[c].map((v) => v / d);
    for (let i = 0; i < n; i++) if (i !== c) {
      const f = m[i][c];
      m[i] = m[i].map((v, j) => v - f * m[c][j]);
    }
  }
  return m.map((r) => r.slice(n));
}

/** A reproducible pseudo-random stream (for sampling simulations that must look the same every time). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}
/** Sample means from a population, for the Central Limit Theorem. */
export function sampleMeans(population: number[], size: number, count: number, seed = 42): number[] {
  need(population, 1);
  const rnd = seeded(seed);
  return Array.from({ length: Math.min(count, 20_000) }, () => mean(Array.from({ length: size }, () => population[Math.floor(rnd() * population.length)])));
}
