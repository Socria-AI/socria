// test/new-logos-space.test.mjs — living geometry and native 3D: the live integral, the space primitive, what solids
// measure and the cross-sections planes cut (checked against the formulas by hand), and the commands that make them —
// a circle, solids, a sphere sharing the circle's radius, solids of revolution, slicing — through the same path as
// the Omnibox and the assistant, each checked by the values the model then works out.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Cmd, Canvas: Cv, Expr: E, Space: G, Prim: P, Rep: R, Intent: I, Caps } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const NOW = 1_800_000_000_000;
const PI = Math.PI;

function workspace(rep = O.EMPTY_RECORD.rep, selection = []) {
  return { key: 'c:lg_s', rep, layout: Cv.sanitizeLayout({ items: Object.fromEntries(rep.items.map((it, k) => [`r:${it.id}`, { x: 0, y: k * 140 }])) }), selection, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 300, h: 120 }), now: NOW, scenarios: [] };
}
function run(text, rep = O.EMPTY_RECORD.rep, selection = []) {
  const p = Cmd.interpret(text, workspace(rep, selection));
  if (p.kind !== 'plan') return { p, rep, values: {} };
  const r = O.applyRepOps(rep, p.plan.rep ?? [], { by: 'person', at: NOW });
  return { p, rep: r.rep, values: O.valuesOf(r.rep).values, skipped: r.skipped };
}
const apply = (rep, ops) => O.applyRepOps(rep, ops, { by: 'person', at: NOW }).rep;
const setVar = (rep, name, value) => apply(rep, [{ op: 'model', ops: [{ op: 'var.set', name, value }] }]);
const vals = (rep) => O.valuesOf(rep).values;
const item = (rep, pred) => rep.items.find(pred);
const ref = (it) => `r:${it.id}`;
const ev = (values = {}) => (src, locals) => E.tryEvaluate(E.parse(src), { values, locals });

console.log('\nthe live integral');
{
  const v = (s, values = {}) => E.tryEvaluate(E.parse(s), { values }).value;
  ok('∫₀³ x² dx = 9; π∫₀⁴ x dx = 8π; ∫₀^π sin t dt = 2', near(v('integral(x^2, x, 0, 3)'), 9, 1e-9) && near(v('pi * integral(x, x, 0, 4)'), 8 * PI, 1e-9) && near(v('integral(sin(t), t, 0, pi)'), 2, 1e-8));
  ok('its bounds and its body read the model’s values (a = 3: ∫₀² a·x dx = 6)', near(v('integral(a*x, x, 0, b)', { a: 3, b: 2 }), 6, 1e-9));
  ok('the name it integrates over is bound inside it, not a variable of the model', JSON.stringify([...E.referencesOf(E.parse('integral(a*x^2, x, 0, b)')).names].sort()) === '["a","b"]');
  ok('…and is written as an integral', /\\int_\{0\}\^\{2\}/.test(E.toTex(E.parse('integral(x^2, x, 0, 2)'))) && /\\mathrm\{d\}x/.test(E.toTex(E.parse('integral(x^2, x, 0, 2)'))));
  ok('a malformed one says why', E.tryEvaluate(E.parse('integral(x, 2, 0, 1)'), { values: {} }).error !== null);
  const eq = apply(O.EMPTY_RECORD.rep, [{ op: 'add', item: { id: 'p_upper', kind: 'variable', name: 'b', value: 1, min: 0, max: 5, text: 'Upper' } }, { op: 'add', item: { id: 'p_area', kind: 'equation', expr: 'F = integral(t^2, t, 0, b)', text: 'Area' } }]);
  ok('a living equation with an integral follows its bound: F = ∫₀ᵇ t² dt is 1/3, then 9 at b = 3', near(vals(eq).F, 1 / 3, 1e-9) && near(vals(setVar(eq, 'b', 3)).F, 9, 1e-9));
}

console.log('\nthe space primitive');
{
  const p = P.sanitizePrimitive({ type: 'space', data: { solids: [{ kind: 'sphere', r: 'r', style: 'ghost' }, { kind: 'teapot', r: '1' }, { kind: 'surface', expr: 'sin(x)*cos(y)', x0: '-3', x1: '3', y0: '-3', y1: '3' }, { kind: 'cube', a: '<script>' }], slice: { axis: 'z', at: 'z_s' }, view: 'top', extent: 1e9 } });
  ok('solids of known kinds only; expressions kept as written; a slice when its axis is known', p.data.solids.length === 3 && p.data.solids[0].style === 'ghost' && p.data.solids[0].r === 'r' && p.data.slice.at === 'z_s' && p.data.view === 'top' && p.data.extent === 1e6, JSON.stringify(p.data).slice(0, 300));
  ok('…and at most twelve solids', P.sanitizePrimitive({ type: 'space', data: { solids: Array.from({ length: 30 }, () => ({ kind: 'point' })) } }).data.solids.length === 12);
  const rep = apply(O.EMPTY_RECORD.rep, [{ op: 'add', item: { id: 'p_space', kind: 'space', text: 'A sphere', solids: [{ kind: 'sphere', r: '2' }] } }]);
  ok('a 3D space is a component of its own, made from plain fields', item(rep, (i) => i.kind === 'space')?.prim.type === 'space');
  ok('…kept through a save', R.sanitizeRepresentation(JSON.parse(JSON.stringify(rep))).items.some((i) => i.kind === 'space'));
  ok('…described in words for the assistant and for screen readers', /sphere of radius 2 \(volume 33\.51, surface area 50\.27\)/.test(R.lineOf ? R.lineOf(item(rep, (i) => i.kind === 'space')) + X.Compose.describePrimitive(item(rep, (i) => i.kind === 'space').prim, R.compositionOf(rep), O.valuesOf(rep).scope) : X.Compose.describePrimitive(item(rep, (i) => i.kind === 'space').prim, R.compositionOf(rep), O.valuesOf(rep).scope)), X.Compose.describePrimitive(item(rep, (i) => i.kind === 'space').prim, R.compositionOf(rep), O.valuesOf(rep).scope));
  ok('a solid reads the variables its dimensions name (so it ripples with them)', [...X.Compose.namesUsed(P.sanitizePrimitive({ type: 'space', data: { solids: [{ kind: 'cylinder', r: 'r', h: '2*k' }, { kind: 'surface', expr: 'a*x*y' }], slice: { axis: 'z', at: 'z_s' } } }))].sort().join() === 'a,k,r,z_s');
  ok('the registry knows a 3D view, and that it can be sliced', Caps.representationOf(item(rep, (i) => i.kind === 'space')) === 'space' && Caps.capabilitiesFor([item(rep, (i) => i.kind === 'space')], R.compositionOf(rep)).includes('slice'));
}

console.log('\nwhat solids measure (against the formulas, by hand)');
{
  const m = (s, values = {}) => G.measureSolid(G.evalSolid({ id: 's', label: '', style: 'solid', ...s }, ev(values)), ev(values));
  ok('sphere r = 2: V = 32π/3 ≈ 33.51, S = 16π ≈ 50.27', near(m({ kind: 'sphere', r: 'r' }, { r: 2 }).volume, (32 * PI) / 3) && near(m({ kind: 'sphere', r: 'r' }, { r: 2 }).area, 16 * PI));
  ok('cube a = 2: V = 8, S = 24; box 3 × 2 × 1: V = 6, S = 22', m({ kind: 'cube', a: '2' }).volume === 8 && m({ kind: 'cube', a: '2' }).area === 24 && m({ kind: 'box', w: '3', d: '2', h: '1' }).volume === 6 && m({ kind: 'box', w: '3', d: '2', h: '1' }).area === 22);
  ok('cylinder r = 1, h = 4: V = 4π, S = 10π', near(m({ kind: 'cylinder', r: '1', h: '4' }).volume, 4 * PI) && near(m({ kind: 'cylinder', r: '1', h: '4' }).area, 10 * PI));
  ok('cone r = 2, h = 5: V = 20π/3, S = 2π(2 + √29)', near(m({ kind: 'cone', r: '2', h: '5' }).volume, (20 * PI) / 3) && near(m({ kind: 'cone', r: '2', h: '5' }).area, 2 * PI * (2 + Math.sqrt(29))));
  ok('a square prism (circumradius √2, so sides 2) of height 3: V = 12, S = 2·4 + 4·2·3 = 32', near(m({ kind: 'prism', n: '4', r: String(Math.SQRT2), h: '3' }).volume, 12) && near(m({ kind: 'prism', n: '4', r: String(Math.SQRT2), h: '3' }).area, 32));
  ok('y = √x turned about the x-axis from 0 to 4: V = π∫x dx = 8π; half a turn sweeps half of it', near(m({ kind: 'revolve', expr: 'sqrt(x)', x0: '0', x1: '4', turn: '1' }).volume, 8 * PI, 1e-6) && near(m({ kind: 'revolve', expr: 'sqrt(x)', x0: '0', x1: '4', turn: '0.5' }).volume, 4 * PI, 1e-6));
  ok('y = 1 from 0 to 2 turned: a cylinder, V = 2π and curved surface 4π', near(m({ kind: 'revolve', expr: '1', x0: '0', x1: '2' }).volume, 2 * PI, 1e-9) && near(m({ kind: 'revolve', expr: '1', x0: '0', x1: '2' }).area, 4 * PI, 1e-6));
  ok('a vector (1, 2, 2) has length 3', near(m({ kind: 'vector', tx: '1', ty: '2', tz: '2' }).length, 3));
  const bad = G.evalSolid({ id: 's', label: '', style: 'solid', kind: 'sphere', r: '-1' }, ev());
  ok('a radius that is not positive is said, not drawn', !!bad.error && /more than 0/.test(bad.error) && Object.keys(G.measureSolid(bad, ev())).length === 0);
  ok('a dimension that reads nothing defined is said', /not defined/.test(G.evalSolid({ id: 's', label: '', style: 'solid', kind: 'sphere', r: 'q' }, ev()).error ?? ''));
}

console.log('\ncross-sections');
{
  const cut = (s, axis, at, values = {}) => G.crossSection(G.evalSolid({ id: 's', label: '', style: 'solid', ...s }, ev(values)), axis, at, ev(values));
  ok('a sphere of radius 2 cut at z = 1: a circle of area 3π; at z = 2.5 it misses', near(cut({ kind: 'sphere', r: '2' }, 'z', 1).area, 3 * PI) && cut({ kind: 'sphere', r: '2' }, 'z', 1).shape === 'circle' && cut({ kind: 'sphere', r: '2' }, 'z', 2.5) === null);
  ok('a cube of side 2 cut anywhere through it: a 2 × 2 square', cut({ kind: 'cube', a: '2' }, 'x', 0.5).area === 4 && cut({ kind: 'cube', a: '2' }, 'x', 1.5) === null);
  ok('a cylinder (r 1, h 4) cut across at z = 2: π; cut along at x = ½: a rectangle 2·√¾ by 4', near(cut({ kind: 'cylinder', r: '1', h: '4' }, 'z', 2).area, PI) && near(cut({ kind: 'cylinder', r: '1', h: '4' }, 'x', 0.5).area, 2 * Math.sqrt(0.75) * 4) && cut({ kind: 'cylinder', r: '1', h: '4' }, 'z', 5) === null);
  ok('a cone (r 2, h 4) cut halfway up: a circle of radius 1, area π', near(cut({ kind: 'cone', r: '2', h: '4' }, 'z', 2).area, PI) && near(cut({ kind: 'cone', r: '2', h: '4' }, 'z', 2).r, 1));
  ok('a cone cut along through its axis: a triangle of area r·h = 8', near(cut({ kind: 'cone', r: '2', h: '4' }, 'x', 0).area, 8, 1e-6));
  ok('a square prism (sides 2, h 3) cut through its middle: 2·√2 across a corner-to-corner diagonal... or 2 across', [2 * Math.SQRT2 * 3, 2 * 3].some((a) => near(cut({ kind: 'prism', n: '4', r: String(Math.SQRT2), h: '3' }, 'x', 0).area, a, 1e-9)), cut({ kind: 'prism', n: '4', r: String(Math.SQRT2), h: '3' }, 'x', 0)?.area);
  ok('a solid of revolution cut across at x: a disc of radius f(x) (√x at x = 1: π)', near(cut({ kind: 'revolve', expr: 'sqrt(x)', x0: '0', x1: '4' }, 'x', 1).area, PI, 1e-9));
  ok('…and a slice not worked out here is said to be so, not guessed', cut({ kind: 'revolve', expr: 'sqrt(x)', x0: '0', x1: '4' }, 'z', 0.5) === 'unsupported');
}

console.log('\nliving geometry: a circle, and a sphere with the same radius');
{
  const c = run('Draw a circle with an adjustable radius');
  ok('“Draw a circle with an adjustable radius”: r = 2, A = πr² = 4π, C = 2πr = 4π — made without the assistant', c.p.kind === 'plan' && near(c.values.A, 4 * PI) && near(c.values.C, 4 * PI), JSON.stringify(c.p).slice(0, 200));
  const circle = item(c.rep, (i) => i.kind === 'plot' && i.prim.data.series.some((s) => s.kind === 'param'));
  const edge = circle?.prim.data.series.find((s) => s.kind === 'point');
  ok('…the circle drawn from r, with a point on its edge at (r, 0) to drag', !!circle && edge?.x === 'r' && edge?.y === '0');
  ok('…and the area against the radius, the present point on it', c.rep.items.some((i) => i.kind === 'plot' && i.prim.data.series.some((s) => s.kind === 'fn' && /pi \* x\^2/.test(s.expr))));
  const at3 = vals(setVar(c.rep, 'r', 3));
  ok('drag r to 3: area 9π, circumference 6π', near(at3.A, 9 * PI) && near(at3.C, 6 * PI));
  const s = run('make a sphere with the same radius', c.rep);
  ok('“make a sphere with the same radius”: no new radius — it shares r with the circle', s.p.kind === 'plan' && s.rep.variables.filter((v) => /^r\d*$/.test(v.name)).length === 1, JSON.stringify(s.rep.variables.map((v) => v.name)));
  ok('…its volume 4/3·π·r³ = 32π/3 and surface 4πr² = 16π at r = 2', near(s.values.V, (32 * PI) / 3) && near(s.values.S, 16 * PI), JSON.stringify(s.values).slice(0, 200));
  const grown = vals(setVar(s.rep, 'r', 3));
  ok('…drag the circle’s radius to 3: the circle’s area (9π) and the sphere’s volume (36π) follow together', near(grown.A, 9 * PI) && near(grown.V, 36 * PI));
  const sp = item(s.rep, (i) => i.kind === 'space');
  ok('…the sphere in a 3D space whose radius is r', sp?.prim.data.solids[0].kind === 'sphere' && sp.prim.data.solids[0].r === 'r');
  const fresh = run('Make a sphere with radius 1.5', c.rep);
  ok('“make a sphere with radius 1.5” beside the circle: a radius of its own (r2), the circle’s left alone', fresh.rep.variables.some((v) => v.name === 'r2' && v.value === 1.5) && fresh.values.r === 2 && near(fresh.values.V, (4 / 3) * PI * 1.5 ** 3), JSON.stringify(fresh.rep.variables.map((v) => `${v.name}=${v.value}`)));
  const none = run('make a sphere with the same radius');
  ok('“the same radius” with no radius here is said, not guessed', none.p.kind !== 'plan' && /no radius here/.test(none.p.why ?? ''), JSON.stringify(none.p));
  const to3 = run('show this in 3D', c.rep, [ref(circle)]);
  ok('“show this in 3D” on the circle: a sphere of the same radius', to3.p.kind === 'plan' && to3.rep.items.some((i) => i.kind === 'space' && i.prim.data.solids[0].kind === 'sphere' && i.prim.data.solids[0].r === 'r'));
}

console.log('\nsolids from words');
{
  const cyl = run('draw a cylinder of radius 1 and height 4');
  ok('“a cylinder of radius 1 and height 4”: V = 4π, S = 10π', near(cyl.values.V, 4 * PI) && near(cyl.values.S, 10 * PI), JSON.stringify(cyl.values));
  const cone = run('draw a cone with radius 2 and height 5');
  ok('“a cone with radius 2 and height 5”: V = 20π/3', near(cone.values.V, (20 * PI) / 3));
  const box = run('draw a box 3 by 2 by 1');
  ok('“a box 3 by 2 by 1”: V = 6, S = 22', box.values.V === 6 && box.values.S === 22, JSON.stringify(box.values));
  const cube = run('make a cube with side 3');
  ok('“a cube with side 3”: V = 27', cube.values.V === 27);
  const hex = run('make a hexagonal prism');
  ok('“a hexagonal prism”: six sides (r 2, h 3), its volume ½·6·r²·sin 60°·h', hex.values.n === 6 && near(hex.values.V, 0.5 * 6 * 2 ** 2 * Math.sin(PI / 3) * 3), JSON.stringify(hex.values));
  const vec = run('draw the vector (1, 2, 2)');
  ok('“the vector (1, 2, 2)”: its components are variables, its length 3', vec.values.vx === 1 && near(vec.values.L, 3));
  const surf = run('plot the surface z = a*sin(x)*cos(y)');
  ok('“plot the surface z = a·sin x·cos y”: a surface, and a to drag (the name it reads)', surf.rep.items.some((i) => i.kind === 'space' && i.prim.data.solids[0].kind === 'surface') && surf.rep.variables.some((v) => v.name === 'a'), JSON.stringify(surf.rep.variables.map((v) => v.name)));
  const gs = G.surfaceGrid(G.evalSolid(item(surf.rep, (i) => i.kind === 'space').prim.data.solids[0], (src, loc) => X.Compose.evalIn(O.valuesOf(surf.rep).scope, src, loc)), (src, loc) => X.Compose.evalIn(O.valuesOf(surf.rep).scope, src, loc), 8);
  ok('…its heights worked out on a grid, from −1 to 1 at a = 1', gs.zmin >= -1.0001 && gs.zmax <= 1.0001 && gs.zmax > 0.5);
  const v2 = vals(setVar(cyl.rep, 'h', 8));
  ok('drag the cylinder’s height to 8: its volume doubles (8π)', near(v2.V, 8 * PI));
}

console.log('\nsolids of revolution');
{
  const g = run('graph sqrt(x)');
  const plot = item(g.rep, (i) => i.kind === 'plot');
  const rv = run('Rotate this function around the x-axis and show the volume', g.rep, [ref(plot)]);
  const sp = item(rv.rep, (i) => i.kind === 'space');
  ok('“Rotate this function around the x-axis”: a solid of revolution, from x = 0 to 4 (where √x is defined, within the graph)', rv.p.kind === 'plan' && sp?.prim.data.solids[0].kind === 'revolve' && rv.values.x_a === 0 && rv.values.x_b === 4, JSON.stringify(rv.p).slice(0, 300));
  ok('…its volume a living equation, V = π∫√x² dx = 8π', near(rv.values.V, 8 * PI, 1e-6), JSON.stringify(rv.values).slice(0, 200));
  ok('…drag the upper bound to 2: V = 2π', near(vals(setVar(rv.rep, 'x_b', 2)).V, 2 * PI, 1e-6));
  ok('…the sweep is a time scrubber, to watch it turn', rv.rep.items.some((i) => i.kind === 'variable' && i.prim.data.variable === 'turn' && i.prim.data.kind === 'time'));
  ok('…and it is kept as made from the graph', rv.rep.relations.some((r) => r.from === sp.id && r.to === plot.id && r.kind === 'derives'));
  const w = run('revolve y = x^2 about the x-axis from 0 to 1');
  ok('“revolve y = x² about the x-axis from 0 to 1”: V = π/5', near(w.values.V, PI / 5, 1e-6), JSON.stringify(w.values));
  const yax = run('rotate this around the y-axis', g.rep, [ref(plot)]);
  ok('…about the y-axis is said to be not drawn yet, rather than drawn wrong', yax.p.kind !== 'plan' && /y-axis is not drawn here yet/.test(yax.p.why ?? ''), JSON.stringify(yax.p));
  const sl = run('slice it at x = 1', rv.rep, [ref(sp)]);
  ok('slicing it across at x = 1: a disc of area π·f(1)² = π, as an equation too', sl.p.kind === 'plan' && near(sl.values.A_s, PI, 1e-9), JSON.stringify(sl.values).slice(0, 300));
}

console.log('\nslicing');
{
  const s = run('Make a sphere with radius 2');
  const sp = item(s.rep, (i) => i.kind === 'space');
  const sl = run('slice it horizontally', s.rep, [ref(sp)]);
  const after = item(sl.rep, (i) => i.id === sp.id);
  ok('“slice it horizontally”: a plane at z = 0, its position a variable', sl.p.kind === 'plan' && after.prim.data.slice?.axis === 'z' && after.prim.data.slice.at === 'z_s' && sl.values.z_s === 0, JSON.stringify(sl.p).slice(0, 300));
  ok('…the cross-section’s area as an equation: 4π through the centre', near(sl.values.A_s, 4 * PI));
  ok('…move the plane to z = 1: 3π; past the top: 0', near(vals(setVar(sl.rep, 'z_s', 1)).A_s, 3 * PI) && vals(setVar(sl.rep, 'z_s', 2.5)).A_s === 0);
  ok('…the radius still drives it: r = 3 at z = 1 gives 8π', near(vals(setVar(setVar(sl.rep, 'z_s', 1), 'r', 3)).A_s, 8 * PI));
  const cyl = run('draw a cylinder of radius 1 and height 4');
  const cs = run('show the cross-section at z = 1', cyl.rep);
  ok('“show the cross-section at z = 1” (the only solid here): π, and 0 above the top', near(cs.values.A_s, PI) && vals(setVar(cs.rep, 'z_s', 5)).A_s === 0, JSON.stringify(cs.values).slice(0, 200));
  const none = run('slice it horizontally');
  ok('nothing to slice is said', none.p.kind !== 'plan' && /no solid here/.test(none.p.why ?? ''));
}

console.log('\nparity, and versions');
{
  const person = Cmd.interpret('Make a sphere with radius 2', workspace());
  const ai = Cmd.planFromModel({ command: 'model-of', model: 'solid', solid: 'sphere', r: 2 }, workspace());
  ok('the assistant’s “model-of solid sphere r 2” is the person’s “make a sphere with radius 2”', person.kind === 'plan' && JSON.stringify(person.plan.rep) === JSON.stringify(ai.rep));
  const g = run('graph sqrt(x)');
  const plot = item(g.rep, (i) => i.kind === 'plot');
  const pr = Cmd.interpret('rotate this around the x-axis', workspace(g.rep, [ref(plot)]));
  const ar = Cmd.planFromModel({ command: 'revolve', target: ref(plot) }, workspace(g.rep, []));
  ok('…and its revolve of a graph is the person’s', pr.kind === 'plan' && JSON.stringify(pr.plan.rep) === JSON.stringify(ar.rep));
  // a frozen version keeps the sphere as it was, for the faint overlay
  const s = run('Make a sphere with radius 2');
  const rec = { ...O.EMPTY_RECORD, rep: s.rep };
  const made = O.scenarioAct(rec, { action: 'create', name: 'Frozen', pin: true }, { by: 'person', at: NOW });
  const later = O.commit(made.record, [{ op: 'model', ops: [{ op: 'var.set', name: 'r', value: 3 }] }], { by: 'person', at: NOW + 1 });
  const frozen = X.Scen.materialise(later.record.rep, later.record.scenarios[0]);
  ok('freeze the model and grow the sphere: the frozen version keeps r = 2 (drawn faintly under the live r = 3)', vals(later.record.rep).r === 3 && vals(frozen).r === 2 && frozen.items.some((i) => i.kind === 'space'));
  {
    // a measure the model works out is never marked to reconsider when a value changes: it is worked out again
    const c = run('Draw a circle with an adjustable radius');
    const sph = run('make a sphere with the same radius', c.rep);
    const moved = O.commit({ ...O.EMPTY_RECORD, rep: sph.rep }, [{ op: 'model', ops: [{ op: 'var.set', name: 'r', value: 3 }] }], { by: 'person', at: NOW + 2 });
    ok('dragging the radius leaves the computed measures unmarked (no “reconsider” on numbers that recompute)', moved.record.rep.items.filter((i) => i.kind === 'metric').every((i) => !i.review), JSON.stringify(moved.record.rep.items.filter((i) => i.review).map((i) => i.text)));
  }
  {
    // two solids side by side, and a solid of revolution's bounds: no "two figures for one quantity" between variables
    let two = run('draw a cone with radius 2 and height 5').rep;
    two = run('make a hexagonal prism', two).rep;
    const g = run('graph sqrt(x)', two);
    const rv = run('rotate this around the x-axis', g.rep, [ref(item(g.rep, (i) => i.kind === 'plot'))]);
    ok('a cone’s height and a prism’s, and “from x” and “to x”, are different quantities: no tension is found between them', X.Tensions.tensionsOf(rv.rep).length === 0, JSON.stringify(X.Tensions.tensionsOf(rv.rep).map((t) => t.words)));
    ok('…and each solid’s controls are named for it', rv.rep.items.some((i) => i.kind === 'variable' && i.text === 'Cone height') && rv.rep.items.some((i) => i.kind === 'variable' && i.text === 'Prism height'));
    const c = run('Draw a circle with an adjustable radius');
    ok('the circle is drawn on equal axes, so it is round', item(c.rep, (i) => i.kind === 'plot' && i.prim.data.series.some((s) => s.kind === 'param'))?.prim.data.equal === true);
  }
  const words = ['Draw a circle with an adjustable radius', 'make a sphere with the same radius', 'Make a sphere with radius 2', 'draw a cylinder of radius 1 and height 4', 'make a hexagonal prism', 'draw a box 3 by 2 by 1', 'plot the surface z = sin(x)*cos(y)', 'draw the vector (1, 2, 3)', 'Rotate this function around the x-axis', 'revolve y = sqrt(x) about the x-axis from 0 to 4', 'slice it horizontally', 'show the cross-section at z = 1', 'show this in 3D', 'make a solid of revolution'];
  const unread = words.filter((t) => I.readIntent(t).kind !== 'steps');
  ok('every one of them can be asked for in ordinary words', unread.length === 0, unread.join(' | '));
  ok('…and ordinary requests are not taken for solids (“graph x^2” stays a graph; “put a box around these” is not a box)', I.readIntent('graph x^2').steps?.[0]?.command === 'graph' && I.readIntent('put a box around these').steps?.[0]?.args?.solid === undefined);
}

console.log(`\nnew-logos-space: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
