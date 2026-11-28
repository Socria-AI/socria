// test/new-logos-math.test.mjs — the computation engine (lib/new-logos/math/*), against reference values.
//
// Exact results stay exact and are said to be; numerical ones are said to be numerical, within stated tolerances;
// what the rules do not reach is unsupported, never invented; invalid inputs are refused in words.

import * as X from './.tmp/new-logos-under-test.mjs';

const { Sym: S, Calc: C, Units: U, Linalg: LA, Stats: ST, Verify: V } = X;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const r = (s) => S.read(s);
const sh = (e) => S.show(e);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const throws = (f, re) => { try { f(); return false; } catch (e) { return !re || re.test(e.message); } };

console.log('exact arithmetic and simplification');
ok('fractions stay exact: 1/3 + 1/6 = 1/2, 0.1 + 0.2 = 3/10', sh(S.simplify(r('1/3+1/6'))) === '1 / 2' && sh(S.simplify(r('0.1+0.2'))) === '3 / 10');
ok('like terms and factors combine', sh(S.simplify(r('2x+3x-x'))) === '4*x' && sh(S.simplify(r('x*x*x'))) === 'x^3' && sh(S.simplify(r('x^2*x^-2'))) === '1');
ok('radicals: √8 = 2√2, √(1/8) = √2/4, ∛54 = 3∛2, √16 = 4', sh(S.simplify(r('sqrt(8)'))) === '2*sqrt(2)' && S.sameExpr(r('sqrt(1/8)'), r('sqrt(2)/4')).same === true && S.sameExpr(r('cbrt(54)'), r('3*2^(1/3)')).same === true && sh(S.simplify(r('sqrt(16)'))) === '4');
ok('ln e = 1, e^(ln x) = x, −(x − 1) = 1 − x', sh(S.simplify(r('ln(e)'))) === '1' && sh(S.simplify(r('exp(ln(x))'))) === 'x' && S.sameExpr(r('-(x-1)'), r('1-x')).same === true);
ok('expansion: (x − 2)(x + 3) = x² + x − 6; (a + b)³ has four terms', sh(S.expand(r('(x-2)(x+3)'))) === 'x^2 + x - 6' && S.expand(r('(a+b)^3')).ts.length === 4);
ok('written over one denominator', sh(S.together(S.derivative(r('(x^2+1)/(x-1)'), 'x'))) === '(x^2 - 2*x - 1) / (x - 1)^2');

console.log('\nderivatives');
const d = (e) => S.derivative(r(e), 'x');
const same = (a, b) => S.sameExpr(typeof a === 'string' ? r(a) : a, typeof b === 'string' ? r(b) : b).same === true;
ok('power, sum and constant rules', same(d('3x^4 - 2x + 7'), '12x^3 - 2'));
ok('product rule: x sin x', same(d('x*sin(x)'), 'sin(x) + x*cos(x)'));
ok('quotient rule: x²/(x + 1)', same(d('x^2/(x+1)'), '(x^2 + 2x)/(x+1)^2'));
ok('chain rule: sin(x²), e^(3x), ln(x² + 1), √(1 + x)', same(d('sin(x^2)'), '2x*cos(x^2)') && same(d('exp(3x)'), '3exp(3x)') && same(d('ln(x^2+1)'), '2x/(x^2+1)') && same(d('sqrt(1+x)'), '1/(2sqrt(1+x))'));
ok('tan, atan, asin, x^x', same(d('tan(x)'), '1/cos(x)^2') && same(d('atan(x)'), '1/(1+x^2)') && same(d('asin(x)'), '1/sqrt(1-x^2)') && same(d('x^x'), 'x^x*(ln(x)+1)'));
ok('other letters are constants: d/dx (a x² + b x + c) = 2ax + b', same(d('a*x^2+b*x+c'), '2a*x+b'));
ok('a function that is not smooth is refused, in words', throws(() => S.derivative(r('floor(x)'), 'x'), /not smooth/));

console.log('\nsolving');
const sol = (l, rr, x = 'x') => S.solve(r(l), r(rr), x);
const vals = (s) => (s.kind === 'exact' ? s.values.map((v) => S.value(v)) : s.values ?? []);
ok('linear: 2x + 3 = 7 → x = 2, exactly', sol('2x+3', '7').kind === 'exact' && vals(sol('2x+3', '7')).join() === '2');
ok('quadratic, rational roots: x² − 5x + 6 = 0 → 2, 3', vals(sol('x^2-5x+6', '0')).join() === '2,3');
ok('quadratic, irrational: x² = 2 → ±√2 (exact)', sol('x^2', '2').values.map(sh).join(' ; ') === '-sqrt(2) ; sqrt(2)');
ok('quadratic, (5 ± √13)/2', near(vals(sol('x^2-5x+3', '0'))[0], (5 - Math.sqrt(13)) / 2));
ok('no real roots: complex ones, said so', sol('x^2+1', '0').values.length === 0 && /complex/.test(sol('x^2+1', '0').note));
ok('cubic by rational roots: 1, 2, 3', vals(sol('x^3-6x^2+11x-6', '0')).join() === '1,2,3');
ok('quintic: numerically, and said so', sol('x^5-x-1', '0').kind === 'approx' && near(sol('x^5-x-1', '0').values[0], 1.1673039782614187, 1e-9) && /numerically/.test(sol('x^5-x-1', '0').note));
ok('a formula rearranged: F = m a for a → F/m (provided m ≠ 0)', sh(sol('F', 'm*a', 'a').values[0]) === 'F / m' && /m is not zero/.test(sol('F', 'm*a', 'a').note));
ok('v² = u² + 2as for u → ±√(v² − 2as)', sol('v^2', 'u^2+2*a*s', 'u').values.map(sh).sort().join(' ; ') === '-sqrt(v^2 - 2*a*s) ; sqrt(v^2 - 2*a*s)');
ok('undoing functions: eˣ = 5 → ln 5; (x + 1)² = 9 → −4, 2', sh(sol('exp(x)', '5').values[0]) === 'ln(5)' && vals(sol('(x+1)^2', '9')).sort((a, b) => a - b).join() === '-4,2');
ok('rational equations: 1/x = 2 → 1/2; x/(x − 1) = 1 → no solution', vals(sol('1/x', '2')).join() === '0.5' && sol('x/(x-1)', '1').kind === 'none');
ok('transcendental: cos x = x numerically (0.739…), with the range stated', sol('cos(x)', 'x').kind === 'approx' && near(sol('cos(x)', 'x').values[0], 0.7390851332151607, 1e-9) && /between −100 and 100/.test(sol('cos(x)', 'x').note));
ok('an identity is true for every value; a contradiction for none', sol('2(x+1)', '2x+2').kind === 'all' && sol('x+1', 'x+2').kind === 'none');
ok('sameness: (x + 1)² = x² + 2x + 1; sin² + cos² = 1; √(x²) ≠ x (a point is given)', S.sameExpr(r('(x+1)^2'), r('x^2+2x+1')).same === true && S.sameExpr(r('sin(x)^2+cos(x)^2'), r('1')).same === true && S.sameExpr(r('sqrt(x^2)'), r('x')).same === false);

console.log('\nlimits');
const lim = (e, a, side) => C.limit(r(e), 'x', a, side);
ok('by substitution where continuous: x² at 3 is 9', lim('x^2', 3).kind === 'exact' && sh(lim('x^2', 3).value) === '9');
ok("0/0 by L'Hôpital: (x² − 1)/(x − 1) at 1 is 2; sin x / x at 0 is 1", sh(lim('(x^2-1)/(x-1)', 1).value) === '2' && lim('sin(x)/x', 0).how === 'lhopital' && sh(lim('sin(x)/x', 0).value) === '1');
ok('one-sided and infinite: 1/x from the right is ∞; two-sided, the sides go opposite ways', lim('1/x', 0, 'right').kind === 'infinite' && lim('1/x', 0).kind === 'none' && /opposite/.test(lim('1/x', 0).note));
ok('a jump: |x|/x at 0 has no limit, the two sides given', lim('abs(x)/x', 0).kind === 'none' && lim('abs(x)/x', 0).left === -1 && lim('abs(x)/x', 0).right === 1);
ok('at infinity: (3x² + 1)/(x² − 2) → 3; (1 + 1/x)^x → e (numerically)', lim('(3x^2+1)/(x^2-2)', 'inf').value === 3 && near(lim('(1+1/x)^x', 'inf').value, Math.E, 1e-5));
ok('oscillation: sin(1/x) at 0 does not settle', lim('sin(1/x)', 0).kind === 'none');

console.log('\nintegrals');
const ad = (e) => C.integrate(r(e), 'x');
const checkAnti = (e) => { const F = ad(e); return F && same(S.derivative(F, 'x'), e); };
ok('antiderivatives by the rules, each checked by differentiating back', ['3x^2', '1/x', 'exp(2x)', 'sin(3x)', 'cos(x)+x', '2^x', '(2x+1)^3', '1/cos(x)^2'].every(checkAnti));
ok('special forms: 1/(1 + x²) → atan x; 1/√(1 − x²) → asin x', sh(ad('1/(1+x^2)')) === 'atan(x)' && sh(ad('1/sqrt(1-x^2)')) === 'asin(x)');
ok('by parts: x sin x, x² eˣ, x cos 2x, x ln x, ln x', ['x*sin(x)', 'x^2*exp(x)', 'x*cos(2x)', 'x*ln(x)'].every(checkAnti) && same(S.derivative(ad('ln(x)'), 'x'), 'ln(x)'));
ok('beyond the rules: “not found”, never invented (e^(−x²))', ad('exp(-x^2)') === null);
const di = (e, a, b) => C.definiteIntegral(r(e), 'x', a, b);
ok('definite, exactly: ∫₀² x² = 8/3; ∫₀^π sin = 2; ∫₁^e 1/x = 1', sh(di('x^2', 0, 2).value) === '8 / 3' && sh(di('sin(x)', 0, r('pi')).value) === '2' && sh(di('1/x', 1, r('e')).value) === '1');
ok('decimal bounds give a decimal answer, said so', di('sin(x)', 0, Math.PI).kind === 'approx');
ok("no antiderivative: Simpson's rule with an error estimate (∫₀¹ e^(−x²) = 0.746824…)", di('exp(-x^2)', 0, 1).kind === 'approx' && near(di('exp(-x^2)', 0, 1).value, 0.7468241328124271, 1e-9));
ok('improper, convergent: ∫₁^∞ 1/x² = 1; ∫₀¹ 1/√x = 2', near(di('1/x^2', 1, 'inf').value, 1, 1e-6) && near(di('1/sqrt(x)', 0, 1).value, 2, 1e-5));
ok('improper, divergent: ∫₁^∞ 1/x diverges, said so', di('1/x', 1, 'inf').kind === 'diverges');

console.log('\nthe shape of a function');
const an = C.analyse(r('x^3-3x'), 'x', -3, 3);
ok('x³ − 3x: roots 0, ±√3; a maximum at −1 and a minimum at 1; inflection at 0', an.roots.length === 3 && near(an.roots[2], Math.sqrt(3), 1e-9) && an.critical.map((c) => `${c.x}:${c.kind}`).join() === '-1:max,1:min' && an.inflections.map((p) => p.x).join() === '0');
ok('…increasing on (−3, −1) and (1, 3), decreasing on (−1, 1)', JSON.stringify(an.increasing) === '[[-3,-1],[1,3]]' && JSON.stringify(an.decreasing) === '[[-1,1]]');
ok('tangent to x² at 3: y = 6x − 9', sh(C.tangent(r('x^2'), 'x', 3).line) === '6*x - 9' && C.tangent(r('x^2'), 'x', 3).slope === 6);
ok('secants approach the tangent: slope at h = 0.001 is 6.001', near(C.secant(r('x^2'), 'x', 3, 0.001).slope, 6.001, 1e-9));
ok('Riemann sums of x² on [0, 2] with 4 pieces: left 1.75, right 3.75, midpoint 2.625, trapezoid 2.75', ['left', 'right', 'midpoint', 'trapezoid'].map((k) => C.riemann(r('x^2'), 'x', 0, 2, 4, k).sum).join() === '1.75,3.75,2.625,2.75');
ok('Taylor: eˣ to degree 4 with exact coefficients; sin x to degree 5', C.taylor(r('exp(x)'), 'x', 0, 4).exactCoefficients && same(C.taylor(r('exp(x)'), 'x', 0, 4).poly, '1 + x + x^2/2 + x^3/6 + x^4/24') && same(C.taylor(r('sin(x)'), 'x', 0, 5).poly, 'x - x^3/6 + x^5/120'));
ok("ODEs: y' = y from y(0) = 1, RK4 at t = 1 within 1e-5 of e; Euler visibly coarser", near(C.solveODE(r('y'), 't', 'y', 0, 1, 0.1, 10, 'rk4').y.at(-1), Math.E, 1e-5) && Math.abs(C.solveODE(r('y'), 't', 'y', 0, 1, 0.1, 10, 'euler').y.at(-1) - Math.E) > 0.1);
ok('partial sums of 1/n²: approaching π²/6, the ratio test inconclusive (said so, not guessed)', near(C.partialSums(r('1/n^2'), 'n', 1, 5000).sums.at(-1), Math.PI ** 2 / 6, 1e-3) && C.partialSums(r('1/n^2'), 'n', 1, 200).suggests === 'unclear');

console.log('\nunits and dimensions');
ok('km/h → m/s; kWh → J; lbf → N; mph → km/h', near(U.convert(36, 'km/h', 'm/s'), 10) && near(U.convert(1, 'kWh', 'J'), 3.6e6) && near(U.convert(1, 'lbf', 'N'), 4.4482216152605) && near(U.convert(60, 'mph', 'km/h'), 96.56064));
ok('temperatures with offsets: 100 °C = 212 °F = 373.15 K', near(U.convert(100, '°C', '°F'), 212) && near(U.convert(100, 'degC', 'K'), 373.15));
ok('compound and superscript units: kg·m/s² is a force; N·m is an energy', U.dimsWord(U.parseUnit('kg·m/s²').dims) === 'a force' && /energy/.test(U.dimsWord(U.parseUnit('N m').dims)));
ok('incompatible units refused in words; currencies never converted', throws(() => U.convert(1, 'm', 's'), /a length and s is a time/) && throws(() => U.convert(1, '$', '£'), /no exchange rate/));
const unitOf = (n) => ({ F: 'N', m: 'kg', a: 'm/s^2', E: 'J', v: 'm/s', x: 'm' })[n];
ok('F = m a is dimensionally consistent', U.checkEquation(X.Expr ? X.Expr.parse('F') : S.toAst(r('F')), S.toAst(r('m*a')), unitOf).ok === true);
ok('F + E is caught (a force added to an energy); sin(x) of a length is caught', U.dimensionsOf(S.toAst(r('F+E')), unitOf).issues.length === 1 && U.dimensionsOf(S.toAst(r('sin(x)')), unitOf).issues.some((i) => /pure number/.test(i.message)));
ok('E = m v² is consistent; E = m v is not (said which sides differ)', U.checkEquation(S.toAst(r('E')), S.toAst(r('m*v^2')), unitOf).ok === true && U.checkEquation(S.toAst(r('E')), S.toAst(r('m*v')), unitOf).ok === false);
ok('significant figures: 0.00420 → 3; 1200 → 2; 1200. → 4; 6.02e23 → 3', U.sigFigs('0.00420') === 3 && U.sigFigs('1200') === 2 && U.sigFigs('1200.') === 4 && U.sigFigs('6.02e23') === 3);
const pr = U.propagate('x*y', { x: 2, y: 3 }, { x: 0.1, y: 0.2 });
ok('uncertainty propagation: x·y with σx = 0.1, σy = 0.2 at (2, 3): σ = 0.5', near(pr.value, 6) && near(pr.sigma, 0.5));

console.log('\nlinear algebra');
const A = LA.fromNumbers([[2, 1], [1, 3]]);
ok('determinant, exactly: det [[2,1],[1,3]] = 5; a singular matrix is 0', LA.ratText(LA.det(A)) === '5' && LA.ratText(LA.det(LA.fromNumbers([[1, 2], [2, 4]]))) === '0');
const inv = LA.inverse(A);
ok('inverse with exact fractions (3/5, −1/5, …) and the row operations shown', inv.inverse.flat().map(LA.ratText).join() === '3/5,-1/5,-1/5,2/5' && inv.steps.length >= 3 && /R\d/.test(LA.rowOpText(inv.steps[0].op)));
ok('a singular matrix has no inverse, said so', throws(() => LA.inverse(LA.fromNumbers([[1, 2], [2, 4]])), /singular/));
const sys = LA.solveSystem(LA.fromNumbers([[1, 1], [1, -1]]), [X.Sym.Q.of(3), X.Sym.Q.of(1)]);
ok('systems: unique (x = 2, y = 1)', sys.kind === 'unique' && sys.x.map(LA.ratText).join() === '2,1');
const inf = LA.solveSystem(LA.fromNumbers([[1, 2], [2, 4]]), [X.Sym.Q.of(3), X.Sym.Q.of(6)]);
ok('…infinitely many (a free variable, a direction)', inf.kind === 'infinite' && inf.free.length === 1);
const none = LA.solveSystem(LA.fromNumbers([[1, 2], [2, 4]]), [X.Sym.Q.of(3), X.Sym.Q.of(7)]);
ok('…none (which row contradicts)', none.kind === 'none' && /0 = /.test(none.why));
ok('rank and null space', LA.rank(LA.fromNumbers([[1, 2, 3], [2, 4, 6]])) === 1 && LA.nullSpace(LA.fromNumbers([[1, 2, 3], [2, 4, 6]])).length === 2);
const ev = LA.eigen(LA.fromNumbers([[2, 0], [0, 3]]));
ok('eigenvalues of 2×2 exactly (2, 3); rotations give complex ones', ev.values.map((v) => v.re).join() === '2,3' && LA.eigen(LA.fromNumbers([[0, -1], [1, 0]])).values.every((v) => Math.abs(v.im) === 1));
const ev3 = LA.eigen(LA.fromNumbers([[2, 1, 0], [1, 2, 0], [0, 0, 5]]));
ok('3×3 numerically: 1, 3, 5', ev3.values.map((v) => Math.round(v.re * 1e6) / 1e6).join() === '1,3,5');
const tf = LA.transform2(LA.fromNumbers([[0, -1], [1, 0]]));
ok('a 2×2 transformation: rotation keeps areas; e₁ goes to (0, 1)', tf.area === 1 && !tf.flips && tf.e1.join() === '0,1');
ok('a reflection flips orientation; a projection flattens the plane', LA.transform2(LA.fromNumbers([[1, 0], [0, -1]])).flips && LA.transform2(LA.fromNumbers([[1, 0], [0, 0]])).area === 0);
ok('size mismatches refused in words', throws(() => LA.multiply(LA.fromNumbers([[1, 2]]), LA.fromNumbers([[1, 2]])), /inner sizes/));

console.log('\nstatistics');
const xs = [2, 4, 4, 4, 5, 5, 7, 9];
ok('mean 5, median 4.5, mode 4; population sd 2, sample sd 2.138…', ST.mean(xs) === 5 && ST.median(xs) === 4.5 && ST.mode(xs).join() === '4' && near(ST.sd(xs, true), 2) && near(ST.sd(xs), 2.138089935299395));
ok('quartiles by linear interpolation and outliers by 1.5 IQR', (() => { const f = ST.fiveNumber([1, 2, 3, 4, 5, 6, 7, 8, 100]); return f.median === 5 && f.outliers.join() === '100'; })());
ok('normal: Φ(1.96) = 0.975; Φ⁻¹(0.975) = 1.95996…', near(ST.normalCdf(1.96), 0.9750021048517795, 1e-7) && near(ST.normalInv(0.975), 1.959963984540054, 1e-7));
ok('binomial: P(X = 3) for n = 10, p = 0.5 is 0.1171875; C(52, 5) = 2,598,960', near(ST.binomialPmf(3, 10, 0.5), 0.1171875) && ST.choose(52, 5) === 2598960);
ok("Student's t: t₀.₉₇₅ with 10 df = 2.228…", near(ST.tInv(0.975, 10), 2.2281388519649385, 1e-6));
const ci = ST.meanInterval([10, 12, 14, 16, 18], 0.95);
ok('a 95% t-interval for a mean: 14 ± 3.93', near(ci.mean, 14) && near(ci.margin, 3.9264, 1e-4));
const tt = ST.tTest([5.1, 4.9, 5.3, 5.2, 5.0, 4.8, 5.4], 5);
ok('a one-sample t-test, with the caution about practical importance', tt.df === 6 && tt.p > 0.05 && /practical/.test(tt.note));
const reg = ST.regress([2, 4, 5, 4, 5], { x: [1, 2, 3, 4, 5] });
ok('regression: slope 0.6, intercept 2.2, R² 0.6, residuals summing to zero', near(reg.coefficients[1].value, 0.6) && near(reg.coefficients[0].value, 2.2) && near(reg.r2, 0.6) && Math.abs(reg.residuals.reduce((s, e) => s + e, 0)) < 1e-9);
ok('…with the caution that correlation is not causation', reg.notes.some((n) => /causation/.test(n)));
ok('collinear predictors refused in words', throws(() => ST.regress([1, 2, 3, 4], { a: [1, 2, 3, 4], b: [2, 4, 6, 8] }), /collinear/));
ok("Bayes: a 1% condition, a test 99% sensitive with 5% false positives → P(condition | positive) ≈ 16.7%", near(ST.bayes(0.99, 0.01, 0.05).posterior, 0.16666666666666666, 1e-9));
ok('sampling is reproducible, and sample means cluster (Central Limit Theorem)', JSON.stringify(ST.sampleMeans([1, 2, 3, 4, 5, 6], 30, 5)) === JSON.stringify(ST.sampleMeans([1, 2, 3, 4, 5, 6], 30, 5)) && Math.abs(ST.mean(ST.sampleMeans([1, 2, 3, 4, 5, 6], 30, 2000)) - 3.5) < 0.05);

console.log('\nwhere working goes wrong');
const chk = (steps) => V.checkSteps(steps);
const good = chk(['2x + 3 = 11', '2x = 8', 'x = 4']);
ok('correct working: every step valid, the answer checked in the original', good.firstError === null && good.checks.every((c) => c.status === 'valid') && /satisfies the original/.test(good.checks.at(-1).message));
const sign = chk(['2x + 3 = 11', '2x = 14', 'x = 7']);
ok('a sign slip in moving a term: found at step 2, verified, with the solutions shown', sign.firstError === 1 && sign.checks[1].certainty === 'verified');
const algebra = chk(['(x + 1)^2', 'x^2 + 1']);
ok('(x + 1)² = x² + 1: the step changes the value, a point given, a likely cause suspected', algebra.firstError === 1 && algebra.checks[1].witness && /lost|dropped|differ/.test(algebra.checks[1].cause ?? algebra.checks[1].message), JSON.stringify(algebra.checks[1]));
const flip = chk(['3x - 2x + 5', 'x - 5']);
ok('a sign flipped on one term is named as the likely cause', flip.firstError === 1 && /sign/.test(flip.checks[1].cause ?? ''), JSON.stringify(flip.checks[1]));
const lose = chk(['x^2 = 3x', 'x = 3']);
ok('dividing by x loses the solution x = 0, said so', lose.firstError === 1 && /loses a solution/.test(lose.checks[1].message));
const gain = chk(['sqrt(x) = -2', 'x = 4']);
ok('squaring gains a solution that does not hold, said so', gain.firstError === 1 && /gains|does not satisfy/.test(gain.checks[1].message), JSON.stringify(gain.checks[1]));
const dv = V.checkSteps(['d/dx (sin(x^2)) = cos(x^2)']);
ok("a derivative missing the chain rule's factor: wrong (verified) and the cause suspected", dv.firstError === 0 && /chain rule/.test(dv.checks[0].cause ?? ''), JSON.stringify(dv.checks[0]));
const dv2 = V.checkSteps(['d/dx (cos(x)) = sin(x)']);
ok('the wrong sign on the derivative of cos is named', dv2.firstError === 0 && /sign/.test(dv2.checks[0].cause ?? ''));
const dv3 = V.checkSteps(['d/dx (x^2 sin(x)) = 2x cos(x)']);
ok('the product of the derivatives instead of the product rule is named', dv3.firstError === 0 && /product rule/.test(dv3.checks[0].cause ?? ''), JSON.stringify(dv3.checks[0]));
const dvok = V.checkSteps(['d/dx (x^3) = 3x^2']);
ok('a correct derivative is said to be correct', dvok.firstError === null && dvok.checks[0].status === 'valid');
ok('nothing is rewritten for the person: no message contains a full solution', [sign, algebra, lose].every((r) => r.checks.every((c) => !/the answer is|correct answer/i.test(c.message))));
ok('what cannot be read is said so, not guessed', V.checkSteps(['2x + = 3']).checks[0].status === 'unverified');

console.log(`\nnew-logos-math: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
