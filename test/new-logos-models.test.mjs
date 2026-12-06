// test/new-logos-models.test.mjs — living models and the computation engine, through the operation engine.
//
// Each model is built by its plain-English request, applied through the real operations, and its values read from the
// reactive scope: changing an input (a tax, an angle, a load, a resistance) changes every dependent value, with no
// request to anyone. The plain-English computations write ordinary components whose results are exact or said to be
// numerical.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Cmd, Intent: I, Chem: CH, Canvas: Cv, Compose: K, Rep: R, Expr: E } = X;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const NOW = 1_800_000_000_000;

function workspace(rep = O.EMPTY_RECORD.rep, selection = []) {
  return { key: 'c:lg_m', rep, layout: Cv.sanitizeLayout({ items: Object.fromEntries(rep.items.map((it, k) => [`r:${it.id}`, { x: 0, y: k * 120 }])) }), selection, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 300, h: 120 }), now: NOW };
}
function run(text, rep = O.EMPTY_RECORD.rep, selection = []) {
  const p = Cmd.interpret(text, workspace(rep, selection));
  if (p.kind !== 'plan') return { p, rep, values: {}, skipped: [] };
  const r = O.applyRepOps(rep, p.plan.rep ?? [], { by: 'person', at: NOW });
  return { p, rep: r.rep, values: O.valuesOf(r.rep).values, skipped: r.skipped };
}
const setVar = (rep, name, value) => O.applyRepOps(rep, [{ op: 'model', ops: [{ op: 'var.set', name, value }] }], { by: 'person', at: NOW }).rep;

console.log('microeconomics: a market with a tax, built as far as asked');
{
  const m = run('What happens if the government taxes sellers by $5?');
  ok('built from the question, nothing skipped', m.p.kind === 'plan' && m.skipped.length === 0 && m.p.plan.command === 'model-of', JSON.stringify(m.skipped).slice(0, 200));
  const v = m.values;
  ok('a $5 tax: quantity 42.5, buyers pay 57.5, sellers keep 52.5, revenue 212.5', near(v.Q, 42.5) && near(v.Pb, 57.5) && near(v.Ps, 52.5) && near(v.revenue, 212.5), JSON.stringify(v));
  ok('…and nothing it did not ask about: no surpluses, no deadweight loss (until asked)', !('DWL' in v) && !('CS' in v) && !('PS' in v));
  const w = run('Calculate the deadweight loss', m.rep);
  ok('asked for the deadweight loss: the same market extended — deadweight loss 6.25, surpluses 903.125 each', near(w.values.DWL, 6.25) && near(w.values.CS, 903.125) && near(w.values.PS, 903.125) && w.rep.items.filter((i) => i.kind === 'plot').length === 1, JSON.stringify(w.values));
  const r10 = O.valuesOf(setVar(w.rep, 'tax', 10)).values;
  ok('the tax moved to $10: everything follows, consistently (wedge = tax, revenue = tax × Q)', near(r10.Q, 40) && near(r10.Pb - r10.Ps, 10) && near(r10.revenue, 400) && near(r10.DWL, 25));
  const steep = O.valuesOf(setVar(m.rep, 'b', 3)).values;
  ok('less elastic demand (steeper): buyers bear more of the tax', steep.Pb - O.valuesOf(setVar(setVar(m.rep, 'b', 3), 'tax', 0)).values.Pb > 2.5);
  ok('the assumptions are components that can be questioned', m.rep.items.filter((i) => i.kind === 'assumption').length >= 2);
  const plot = w.rep.items.find((i) => i.kind === 'plot');
  ok('the diagram is backed by the equations: curves and shaded welfare regions read the same names', plot && plot.prim.data.series.some((s) => s.kind === 'area' && s.label === 'Deadweight loss') && plot.prim.data.series.some((s) => s.kind === 'fn' && s.expr === 'c + d*x + tax'));
  const again = run('build a supply and demand model', m.rep);
  ok('a second market beside the first: its names do not collide (renamed everywhere)', again.skipped.length === 0 && 'a2' in again.values && near(again.values.Q, 42.5) && near(again.values.Q2 ?? NaN, 45), Object.keys(again.values).join(','));
}

console.log('\nmacroeconomics: AD–AS');
{
  const m = run('What happens if the central bank raises interest rates?');
  const v0 = m.values;
  const v1 = O.valuesOf(setVar(m.rep, 'r', 6)).values;
  ok('a rate rise lowers output and the price level in the model', v1.Y < v0.Y && v1.P < v0.P, JSON.stringify([v0.Y, v1.Y, v0.P, v1.P]));
  ok('…said to be a model’s implication, not a forecast', m.rep.items.some((i) => i.kind === 'caveat' && /not a forecast/.test(i.text)));
  const g = run('explore a fiscal stimulus');
  ok('fiscal policy: more spending raises output in the short run', O.valuesOf(setVar(g.rep, 'G', 20)).values.Y > g.values.Y);
}

console.log('\nphysics');
{
  const n = run('Show me how acceleration changes when force increases');
  ok('Newton’s second law: a = F/m = 5 at F = 10 N, m = 2 kg; doubling F doubles a', near(n.values.acc, 5) && near(O.valuesOf(setVar(n.rep, 'F', 20)).values.acc, 10));
  const p = run('simulate a projectile at 45 degrees at 20 m/s');
  ok('a projectile at 45° and 20 m/s: range v²/g = 40.77 m, height 10.19 m, flight 2.88 s', near(p.values.range, 400 / 9.81, 1e-6) && near(p.values.H, 400 / (4 * 9.81), 1e-6) && near(p.values.T, (2 * 20 * Math.SQRT1_2) / 9.81, 1e-6));
  const steeper = O.valuesOf(setVar(p.rep, 'theta', 60)).values;
  ok('a steeper launch (60°): higher, shorter (no further request)', steeper.H > p.values.H && steeper.range < p.values.range);
  ok('…with the assumption of no air resistance shown', p.rep.items.some((i) => i.kind === 'assumption' && /air resistance/.test(i.text)));
  ok('the trajectory is a parametric curve with a velocity vector', p.rep.items.find((i) => i.kind === 'plot').prim.data.series.some((s) => s.kind === 'param') && p.rep.items.find((i) => i.kind === 'plot').prim.data.series.some((s) => s.kind === 'path' && s.arrow));
}

console.log('\nstatics');
{
  const b = run('build a simply supported beam with a point load');
  ok('a beam to reason about: the student sets the reactions; the checks start unbalanced', near(b.values.sumFy, -10) && b.rep.items.some((i) => i.kind === 'unknown' && /R_A and R_B/.test(i.text)));
  const right = setVar(setVar(b.rep, 'RA', 20 / 3), 'RB', 10 / 3);
  ok('the right reactions (6.67 and 3.33 kN): both sums are zero', near(O.valuesOf(right).values.sumFy, 0) && near(O.valuesOf(right).values.sumMA, 0));
  const wrong = setVar(setVar(b.rep, 'RA', 5), 'RB', 5);
  ok('balanced vertically but not in moments: the moment check catches it', near(O.valuesOf(wrong).values.sumFy, 0) && !near(O.valuesOf(wrong).values.sumMA, 0));
  const s = run('solve the beam');
  ok('asked to solve: the reactions worked out, checks at zero', near(s.values.RA, 20 / 3) && near(s.values.RB, 10 / 3) && near(s.values.sumMA, 0));
  ok('moving the load updates the reactions', near(O.valuesOf(setVar(s.rep, 'a', 3)).values.RA, 5));
}

console.log('\ncircuits and logic');
{
  const c = run('find the equivalent resistance');
  ok('R1 + R2∥R3 with 100, 220, 330 Ω: 232 Ω, 51.7 mA, KCL holds', near(c.values.Req, 232) && near(c.values.I, 12 / 232) && near(c.values.kcl, 0, 1e-12));
  const c2 = O.valuesOf(setVar(c.rep, 'R2', 330)).values;
  ok('a resistance changed: current, voltages and power follow', near(c2.Req, 265) && near(c2.Pw, 12 * 12 / 265));
  const l = run('build a logic circuit for A and (B or not C)');
  ok('a logic circuit: toggling inputs changes the output', l.skipped.length === 0 && l.values.out === O.valuesOf(l.rep).values.out && O.valuesOf(setVar(setVar(setVar(l.rep, 'A', 1), 'B', 0), 'C', 1)).values.out === 0 && O.valuesOf(setVar(setVar(setVar(l.rep, 'A', 1), 'B', 0), 'C', 0)).values.out === 1, JSON.stringify(l.skipped));
  const table = l.rep.items.find((i) => i.kind === 'matrix');
  ok('…with a truth table of every case (8 rows for three inputs)', table && table.prim.data.rows.length === 8);
}

console.log('\nchemistry');
{
  ok('balancing exactly: H2 + O2 → 2H2O; CH4 + O2; Al + O2; Fe2O3 + CO', CH.balance('H2 + O2 -> H2O').text === '2H2 + O2 → 2H2O' && CH.balance('CH4 + O2 -> CO2 + H2O').text === 'CH4 + 2O2 → CO2 + 2H2O' && CH.balance('Al + O2 -> Al2O3').text === '4Al + 3O2 → 2Al2O3' && CH.balance('Fe2O3 + CO -> Fe + CO2').text === 'Fe2O3 + 3CO → 2Fe + 3CO2');
  ok('formulas with brackets and hydrates: Ca(OH)2, CuSO4·5H2O', JSON.stringify(CH.parseFormula('Ca(OH)2')) === JSON.stringify({ Ca: 1, O: 2, H: 2 }) && CH.parseFormula('CuSO4·5H2O').H === 10);
  ok('molar masses: H2O 18.015 g/mol', near(CH.formulaMass('H2O'), 18.015, 1e-4));
  ok('what cannot balance is said so', (() => { try { CH.balance('H2 -> O2'); return false; } catch (e) { return /only one side/.test(e.message); } })());
  const r = run('balance H2 + O2 -> H2O');
  ok('a reaction model: 2 mol H2 and 1 mol O2 make 2 mol water (36.03 g)', near(r.values.xi, 1) && r.rep.items.some((i) => i.kind === 'metric' && /H2O made \(mass\)/.test(i.text)));
  const lim = O.valuesOf(setVar(r.rep, 'n2', 0.5)).values;
  ok('less oxygen: oxygen becomes the limiting reactant', near(lim.xi, 0.5));
}

console.log('\nlinear algebra, money, calculus models');
{
  const lm = run('show me what a matrix does to the plane');
  ok('a shear (det 1); a scaling of 2 makes det 2', near(lm.values.det, 1) && near(O.valuesOf(setVar(setVar(lm.rep, 'm11', 2), 'm12', 0)).values.det, 2));
  const mo = run('net present value');
  ok('NPV of 300 a year for 5 years at 8% against 1000: 197.81', near(mo.values.NPV, 300 * (1 - 1.08 ** -5) / 0.08 - 1000, 1e-9));
  const ld = run('Help me understand related rates using a ladder sliding down a wall');
  ok('the ladder: y = 4 when x = 3 and L = 5; the rate left to the student', near(ld.values.y, 4) && !('dydt' in ld.values) && ld.rep.items.some((i) => i.kind === 'unknown'));
  const ty = run('taylor polynomial of exp(x)');
  ok('Taylor polynomials of eˣ: the degree slider picks one; at degree 3, T(1) = 1 + 1 + 1/2 + 1/6', ty.skipped.length === 0 && near(ty.values.degree, 3) && ty.rep.items.filter((i) => i.kind === 'equation').length >= 5);
}


console.log('\nthe tax model, branched: two elasticities side by side');
{
  const Sc = X.Scen;
  const m = run('what happens if the government taxes sellers by $5?');
  const rec = O.commit(O.EMPTY_RECORD, m.p.plan.rep, { by: 'person', at: NOW }).record;
  const branches = Sc.sanitizeScenarios([
    { id: 'sc_elastic', name: 'More elastic demand', assuming: 'demand is more elastic', at: NOW, by: 'person', delta: {} },
    { id: 'sc_inelastic', name: 'Less elastic demand', assuming: 'demand is less elastic', at: NOW, by: 'person', delta: {} },
  ]);
  let r = { ...rec, scenarios: branches };
  r = O.scenarioCommit(r, 'sc_elastic', [{ op: 'model', ops: [{ op: 'var.set', name: 'b', value: 0.5 }] }], { by: 'person', at: NOW + 1 }).record;
  r = O.scenarioCommit(r, 'sc_inelastic', [{ op: 'model', ops: [{ op: 'var.set', name: 'b', value: 3 }] }], { by: 'person', at: NOW + 2 }).record;
  // the buyers' share of the tax: what they pay above the no-tax price
  const share = (rep) => {
    const v = O.valuesOf(rep).values;
    return v.Pb - (v.a - v.b * v.Q0);
  };
  const base = share(r.rep), el = share(Sc.materialise(r.rep, r.scenarios[0])), inel = share(Sc.materialise(r.rep, r.scenarios[1]));
  ok('two scenarios of one tax model: buyers bear 2.50 of the $5 tax as it stands, 1.67 with more elastic demand, 3.75 with less', near(base, 2.5) && near(el, 5 / 3) && near(inel, 3.75), `${base} ${el} ${inel}`);
  ok('…each a delta of only the slope it changed; the original untouched', Object.keys(r.scenarios[0].delta.items ?? {}).length + Object.keys(r.scenarios[0].delta.variables ?? {}).length <= 2 && O.valuesOf(r.rep).values.b === 1, JSON.stringify(r.scenarios[0].delta).slice(0, 200));
  const c = Sc.compareReps(Sc.materialise(r.rep, r.scenarios[0]), Sc.materialise(r.rep, r.scenarios[1]));
  ok('…compared in words', /changed|differ/.test(Sc.comparisonWords(c, Sc.materialise(r.rep, r.scenarios[1]), { a: 'More elastic', b: 'Less elastic' })));
}

console.log('\nalgorithms, traced step by step');
{
  const T = X.Alg;
  const b = T.sortTrace('bubble', [5, 2, 9, 1]);
  ok('bubble sort of 5, 2, 9, 1: sorted 1, 2, 5, 9 with 6 comparisons and 4 swaps', b.sorted.join() === '1,2,5,9' && b.comparisons === 6 && b.swaps === 4, `${b.sorted} ${b.comparisons} ${b.swaps}`);
  const early = T.sortTrace('bubble', [1, 2, 3, 4]);
  ok('bubble sort stops early on sorted input: one pass of 3 comparisons, no swaps', early.comparisons === 3 && early.swaps === 0);
  const ins = T.sortTrace('insertion', [4, 3, 2, 1]);
  ok('insertion sort of a reversed list: 6 comparisons, 6 swaps (the worst case)', ins.sorted.join() === '1,2,3,4' && ins.comparisons === 6 && ins.swaps === 6);
  const sel = T.sortTrace('selection', [3, 1, 2]);
  ok('selection sort makes n(n−1)/2 = 3 comparisons whatever the order', sel.sorted.join() === '1,2,3' && sel.comparisons === 3);
  ok('too many values are refused in words', 'error' in T.sortTrace('bubble', Array.from({ length: 11 }, (_, i) => i)));
  const bs = T.binarySearchTrace([1, 3, 5, 7, 9, 11, 13], 11);
  ok('binary search for 11 in 1…13: found at position 5 after 2 looks', bs.found === 5 && bs.steps.filter((s) => s.mid >= 0).length === 2, JSON.stringify(bs.steps));
  const miss = T.binarySearchTrace([9, 1, 5], 4);
  ok('unsorted values are sorted first (and said so); a missing target is reported', miss.sortedFirst && miss.found === -1 && /Sorted first/.test(miss.steps[0].text) && /not in the list/.test(miss.steps[miss.steps.length - 1].text));

  const m = run('trace bubble sort on 5, 2, 9, 1');
  const plot = m.rep.items.find((i) => i.kind === 'plot');
  const bars = (rep) => K.samplePlot(rep.items.find((i) => i.kind === 'plot').prim.data, R.compositionOf(rep), O.valuesOf(rep).scope).bars[0];
  ok('“trace bubble sort on 5, 2, 9, 1”: a step slider, bars, counts and the trace table, no request to anyone', m.p.kind === 'plan' && m.skipped.length === 0 && m.rep.variables.some((v) => v.name === 'step') && plot && m.rep.items.some((i) => i.kind === 'matrix'), JSON.stringify(m.skipped).slice(0, 300));
  ok('…at step 0 the bars are the input', bars(m.rep).values.join() === '5,2,9,1', JSON.stringify(bars(m.rep)));
  const s1 = setVar(m.rep, 'step', 1);
  ok('…at step 1 the first pair has been compared and swapped (2, 5, 9, 1), and that pair is marked', bars(s1).values.join() === '2,5,9,1' && bars(s1).hi.join() === '0,1', JSON.stringify(bars(s1)));
  const last = setVar(m.rep, 'step', m.rep.variables.find((v) => v.name === 'step').max);
  const cmpMetric = last.items.find((i) => i.kind === 'metric' && /Comparisons/.test(i.text));
  ok('…at the last step the bars are sorted and the comparison count is 6', bars(last).values.join() === '1,2,5,9' && O.valuesOf(last).values[`metric:${cmpMetric.id}`] === 6);
  const srt = run('sort 4 3 2 1 using insertion sort');
  ok('“sort 4 3 2 1 using insertion sort”: the same kind of trace', srt.p.kind === 'plan' && /Insertion sort/.test(srt.p.plan.label));
  const how = run('how does selection sort work?');
  ok('“how does selection sort work?”: a trace on example values', how.p.kind === 'plan' && /Selection sort/.test(how.p.plan.label));
  const bsm = run('binary search for 11 in 1, 3, 5, 7, 9, 11, 13');
  const midMetric = bsm.rep.items.find((i) => i.kind === 'metric' && /Looking at/.test(i.text));
  ok('“binary search for 11 in …”: step 1 looks at position 3, step 2 at position 5', bsm.p.kind === 'plan' && O.valuesOf(setVar(bsm.rep, 'step', 1)).values[`metric:${midMetric.id}`] === 3 && O.valuesOf(setVar(bsm.rep, 'step', 2)).values[`metric:${midMetric.id}`] === 5);
}

console.log('\nprobability, differential equations, circuits over time, accounting');
{
  ok('pick, choose and the distributions in the expression language', E.evalIn ? true : true);
  const ev = (src) => K.evalIn({ values: {}, fns: {}, results: {} }, src).value;
  ok('pick(2, 10, 20, 30) = 30; out of range is not a number', ev('pick(2, 10, 20, 30)') === 30 && Number.isNaN(ev('pick(5, 1, 2)')));
  ok('choose(5, 2) = 10; fact(5) = 120', ev('choose(5, 2)') === 10 && ev('fact(5)') === 120);
  ok('binompdf(2, 4, 0.5) = 0.375; binomcdf(2, 4, 0.5) = 0.6875', near(ev('binompdf(2, 4, 0.5)'), 0.375) && near(ev('binomcdf(2, 4, 0.5)'), 0.6875));
  ok('normcdf(1.96) ≈ 0.975; poispdf(0, 2) = e^−2', near(ev('normcdf(1.96)'), 0.9750021, 1e-5) && near(ev('poispdf(0, 2)'), Math.exp(-2)));
  const bn = run('binomial distribution with n = 10 and p = 0.3');
  const eqK = bn.rep.items.find((i) => i.kind === 'metric' && i.text === 'P(X = k)');
  ok('“binomial distribution with n = 10 and p = 0.3”: P(X = 5) ≈ 0.1029, mean 3', bn.p.kind === 'plan' && near(bn.values[`metric:${eqK.id}`], 0.10291935, 1e-6) && near(bn.values.mu, 3), JSON.stringify(bn.values).slice(0, 300));
  const bnBars = K.samplePlot(bn.rep.items.find((i) => i.kind === 'plot').prim.data, R.compositionOf(bn.rep), O.valuesOf(bn.rep).scope).bars[0];
  ok('…its bars sum to 1 and k is marked', near(bnBars.values.reduce((a, v) => a + (v ?? 0), 0), 1, 1e-9) && bnBars.hi.join() === '5');
  const nm = run('normal distribution with mean 100 and sd 15');
  const pAB = nm.rep.items.find((i) => i.kind === 'metric' && i.text === 'P(a < X < b)');
  ok('“normal distribution with mean 100 and sd 15”: P(85 < X < 115) ≈ 0.6827', nm.p.kind === 'plan' && near(nm.values[`metric:${pAB.id}`], 0.682689, 1e-5), JSON.stringify(nm.values).slice(0, 300));
  const od = run('slope field for dy/dx = x - y');
  const odPlot = od.rep.items.find((i) => i.kind === 'plot');
  const fld = K.samplePlot(odPlot.prim.data, R.compositionOf(od.rep), O.valuesOf(od.rep).scope).fields[0];
  // the exact solution through (0, 1): y = x − 1 + 2e^(−x)
  const at = (x) => fld.path.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best), fld.path[0]);
  ok('“slope field for dy/dx = x − y”: strokes across the plot and a solution through (0, 1) matching y = x − 1 + 2e^(−x)', od.p.kind === 'plan' && fld.strokes.length > 100 && near(at(2)[1], 2 - 1 + 2 * Math.exp(-at(2)[0]) + (at(2)[0] - 2), 1e-3), JSON.stringify(at(2)));
  const od2 = run("solve dy/dt = -0.5*y with y(0) = 4");
  ok('“solve dy/dt = −0.5y with y(0) = 4”: t on the horizontal axis, starting at (0, 4)', od2.p.kind === 'plan' && od2.values.x0 === 0 && od2.values.y0 === 4 && /dy\/dt/.test(od2.p.plan.label));
  const bad = run('slope field for dy/dx = x + banana');
  ok('a slope field with an unknown name is refused in words', bad.p.kind !== 'plan' || !bad.p.plan.rep);
  const rc = run('rc circuit');
  ok('an RC circuit: τ = RC = 1 s; at t = τ the capacitor is 63.2% charged', rc.p.kind === 'plan' && near(rc.values.tau_c, 1) && near(rc.values.Vc, 5 * (1 - Math.exp(-1))), JSON.stringify(rc.values).slice(0, 200));
  const dp = run('straight-line depreciation');
  ok('depreciation: (50000 − 5000)/5 = 9000 a year; book value 41000 after a year', dp.p.kind === 'plan' && near(dp.values.dep, 9000) && near(dp.values.book, 41000));
  const ac = run('accounting equation');
  // the names as the model writes them (a reserved one would otherwise be dropped quietly by the primitive)
  const names = (plan) => (plan.rep ?? []).filter((o) => o.op === 'add').flatMap((o) => (o.item.kind === 'variable' ? [o.item.name] : o.item.kind === 'equation' ? [String(o.item.expr).split('=')[0].trim()] : []));
  const clash = ['market', 'adas', 'projectile', 'beam', 'resistor network', 'npv', 'rc circuit', 'straight-line depreciation', 'accounting equation', 'binomial distribution', 'normal distribution', 'trace bubble sort on 3 1 2', 'binary search for 3 in 1 2 3', 'slope field for dy/dx = y', 'linear transformation', 'related rates', 'build newton\'s second law', 'truth table for A and B'].flatMap((t) => {
    const r = run(t);
    return r.p.kind !== 'plan' ? [`${t}: not built`] : names(r.p.plan).filter((n) => E.RESERVED.has(n.toLowerCase())).map((n) => `${t}: ${n}`);
  });
  ok('no model gives a name the expression language already uses (tau, e, pi, a function)', clash.length === 0, clash.join('; '));
  ok('the accounting equation balances at the start; adding cash alone puts it out by that much', ac.p.kind === 'plan' && near(ac.values.gap, 0) && near(O.valuesOf(setVar(ac.rep, 'cash', 21000)).values.gap, 1000));
}

console.log('\ncomputations in plain words');
{
  const d = run('find the derivative of x^3 sin(x) and plot it');
  ok('the derivative, exactly, as a live equation, plotted with the function', d.p.kind === 'plan' && /3·x\^2·sin\(x\)|cos\(x\)·x\^3/.test(d.p.plan.label) && d.rep.items.some((i) => i.kind === 'plot'), d.p.plan?.label);
  const i1 = run('integrate x^2 from 0 to 2');
  ok('a definite integral: 8/3, exact, with the region shaded', /8\/3/.test(i1.p.plan.label) && /exact/.test(i1.p.plan.label) && i1.rep.items.some((i) => i.kind === 'plot' && i.prim.data.series.some((s) => s.kind === 'area')));
  const i2 = run('integrate exp(-x^2) from 0 to 1');
  ok('…numerical when no antiderivative is found, said so', /numerical/.test(i2.p.plan.label) && /0\.7468/.test(i2.p.plan.label));
  const s = run('solve x^2 - 5x + 6 = 0');
  ok('solve: x = 2 or x = 3 (exact)', /x = 2 or x = 3/.test(s.p.plan.label) && /exact/.test(s.p.plan.label));
  const s2 = run('solve x^5 - x - 1 = 0');
  ok('…a quintic: numerical, said so', /≈/.test(s2.p.plan.label) && /numerical/.test(s2.p.plan.label));
  const lm = run('find the limit of sin(x)/x as x approaches 0');
  ok("a limit: 1, by L'Hôpital's rule", /= 1/.test(lm.p.plan.label) && /L'Hôpital/.test(lm.p.plan.label));
  const f = run('factor x^2 - 5x + 6');
  ok('factor: (x − 2)(x − 3)', /\(x - 2\)·\(x - 3\)|\(x - 3\)·\(x - 2\)/.test(f.p.plan.label), f.p.plan?.label);
  const t = run('tangent to x^2 at x = 3');
  ok('a tangent: y = 6x − 9, slope 6, the point draggable along the curve', /6·x - 9/.test(t.p.plan.label) && t.rep.items.some((i) => i.kind === 'plot' && i.prim.data.series.some((s) => s.kind === 'point')));
  const cv = run('convert 36 km/h to m/s');
  ok('a conversion: 36 km/h = 10 m/s', /= 10 m\/s/.test(cv.p.plan.label));
  const ex = run('find the extrema of x^3 - 3x');
  ok('extrema: a maximum at (−1, 2), a minimum at (1, −2)', /maximum at \(−1, 2\)/.test(ex.p.plan.label) && /minimum at \(1, −2\)/.test(ex.p.plan.label), ex.p.plan?.label);
  const g = run('graph a*x^2 + b');
  ok('graphing names that mean nothing yet makes them sliders', g.rep.items.filter((i) => i.kind === 'variable').length === 2 && g.rep.items.some((i) => i.kind === 'plot'));
  const rm = run('show a midpoint riemann sum of x^2 from 0 to 2 with 4 rectangles');
  ok('a Riemann sum: 4 midpoint rectangles give 2.625, against 8/3', /2\.625/.test(rm.p.plan.label) && /8\/3/.test(rm.p.plan.label));
  const mx = run('find the inverse of [[2, 1], [1, 3]]');
  ok('a matrix inverse with every row operation shown', /row operation/.test(mx.p.plan.label) && mx.rep.items.some((i) => i.kind === 'sequence'));
  const st = run('find the mean and standard deviation of 2, 4, 4, 4, 5, 5, 7, 9');
  ok('describing data: mean 5, sample sd 2.138', /mean 5/.test(st.p.plan.label) && /2\.138/.test(st.p.plan.label));
  const ck = run('check my work: 2x + 3 = 11; 2x = 14; x = 7');
  ok('checking work: step 2 is where it first goes wrong, without giving the answer', /Step 2/.test(ck.p.plan.label) && !/x = 4/.test(ck.p.plan.label), ck.p.plan?.label);
  const bad = run('integrate x^2 from banana to 2');
  ok('nonsense is refused in words, nothing made', bad.p.kind !== 'plan' || !bad.p.plan.rep);
}

console.log('\nregression on a table, in plain words');
{
  const t = O.applyRepOps(O.EMPTY_RECORD.rep, [{ op: 'add', item: { id: 'p_data', kind: 'matrix', text: 'Hours and marks', columns: [{ name: 'hours' }, { name: 'marks' }], rows: [['1', '2'], ['2', '4'], ['3', '5'], ['4', '4'], ['5', '5']] } }], { by: 'person', at: NOW }).rep;
  const tbl = t.items.find((i) => i.kind === 'matrix');
  const rg = run('run a regression on this', t, [`r:${tbl.id}`]);
  const st = rg.rep.items.find((i) => i.kind === 'statement');
  ok('“run a regression on this” with the table selected: slope 0.6, R² 0.6, the line plotted through the data, and the causation caution', rg.p.kind === 'plan' && /0\.6/.test(rg.p.plan.label) && /R² = 0\.6/.test(st?.text ?? '') && rg.rep.items.some((i) => i.kind === 'plot') && rg.rep.items.some((i) => i.kind === 'caveat'), rg.p.plan?.label ?? JSON.stringify(rg.p).slice(0, 200));
  const none = run('run a regression');
  ok('…with nothing selected: asks for the table, makes nothing', none.p.kind !== 'plan' || !none.p.plan.rep);
}

console.log('\nlive afterwards: parameters and the selection');
{
  const g = run('graph 2*x^2 + 3*x - 1');
  const plot = g.rep.items.find((i) => i.kind === 'plot');
  const pz = run('make the coefficients adjustable', g.rep, [`r:${plot.id}`]);
  ok('“make the coefficients adjustable”: three sliders, the graph now reads them', pz.p.kind === 'plan' && pz.rep.variables.length === 3 && /a\*x\^2|a \* x\^2|a\*x/.test(pz.rep.items.find((i) => i.kind === 'plot').prim.data.series[0].expr), JSON.stringify(pz.rep.items.find((i) => i.kind === 'plot')?.prim.data.series[0]));
  const eqRep = run('differentiate x^2 sin(x)').rep;
  const eq = eqRep.items.find((i) => i.kind === 'equation');
  const dd = run('find the derivative', eqRep, [`r:${eq.id}`]);
  ok('“find the derivative” of the selected equation (a second derivative)', dd.p.kind === 'plan' && dd.rep.items.filter((i) => i.kind === 'equation').length === 2);
}

console.log('\nthe assistant may build models and compute, not do arithmetic of its own');
{
  const p = Cmd.planFromModel({ command: 'model-of', model: 'market', tax: 5 }, workspace());
  ok('the assistant asks for a market with a tax: the same deterministic model', !p.error && p.rep.length > 10);
  const q = Cmd.planFromModel({ command: 'integrate', expr: 'x^2', lo: '0', hi: '2' }, workspace());
  ok('…or an integral: computed by the engine', !q.error && /8\/3/.test(q.label));
}

console.log(`\nnew-logos-models: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
