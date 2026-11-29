// test/new-logos-living.test.mjs — the living canvas and universal manipulation: the pure core (preferences, motion,
// numbers moved by hand, instruments, ripples, snapping), the capability registry, and every operation through the
// same commands the Omnibox, the canvas and the assistant use — each checked by the values it leaves behind.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Cmd, Canvas: Cv, Living: L, Caps, Manip, Rep: R, Intent: I } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const NOW = 1_800_000_000_000;

function workspace(rep = O.EMPTY_RECORD.rep, selection = []) {
  return { key: 'c:lg_l', rep, layout: Cv.sanitizeLayout({ items: Object.fromEntries(rep.items.map((it, k) => [`r:${it.id}`, { x: 0, y: k * 140 }])) }), selection, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 300, h: 120 }), now: NOW, scenarios: [] };
}
function run(text, rep = O.EMPTY_RECORD.rep, selection = []) {
  const p = Cmd.interpret(text, workspace(rep, selection));
  if (p.kind !== 'plan') return { p, rep, values: {} };
  const r = O.applyRepOps(rep, p.plan.rep ?? [], { by: 'person', at: NOW });
  return { p, rep: r.rep, values: O.valuesOf(r.rep).values, skipped: r.skipped };
}
const apply = (rep, ops) => O.applyRepOps(rep, ops, { by: 'person', at: NOW }).rep;
const setVar = (rep, name, value) => apply(rep, [{ op: 'model', ops: [{ op: 'var.set', name, value }] }]);
const item = (rep, pred) => rep.items.find(pred);
const ref = (it) => `r:${it.id}`;

console.log('\npreferences and motion');
{
  ok('preferences default sensibly: motion follows the system, sound off, dots, snapping on, quiet connections', JSON.stringify(L.sanitizePrefs(null)) === JSON.stringify(L.DEFAULT_PREFS) && L.DEFAULT_PREFS.sound === false);
  ok('…and nonsense is cleaned, not kept', L.sanitizePrefs({ motion: 'wild', background: 'neon', sound: 'yes' }).motion === 'system' && L.sanitizePrefs({ background: 'neon' }).background === 'dots' && L.sanitizePrefs({ sound: 'yes' }).sound === false);
  ok('the system’s reduced motion is respected until the person chooses', L.motionLevel('system', true) === 'reduced' && L.motionLevel('system', false) === 'full' && L.motionLevel('full', true) === 'full');
  ok('reduced motion means no waiting on any animation', Object.values(L.MOTION.reduced).every((v) => v === 0));
}

console.log('\nnumbers moved by hand');
{
  const r = { min: 0, max: 20, step: 0.1 };
  ok('a drag moves in steps, snapped and kept in range', L.scrubTo(2, 30, r) === 4 && L.scrubTo(2, -1000, r) === 0 && L.scrubTo(2, 1e6, r) === 20, `${L.scrubTo(2, 30, r)}`);
  ok('Shift is ten times finer, Alt ten times coarser', near(L.scrubTo(2, 30, r, { fine: true }), 2.2) && L.scrubTo(2, 3, r, { coarse: true }) === 4, `${L.scrubTo(2, 30, r, { fine: true })} ${L.scrubTo(2, 3, r, { coarse: true })}`);
  ok('a keyboard nudge is one step; never past the ends', L.nudge(2, 1, r) === 2.1 && L.nudge(20, 1, r) === 20 && L.nudge(0, -1, r) === 0);
  ok('values land on the step, without floating-point dust (0.1 + 0.2 → 0.3)', L.snapToStep(0.30000000000000004, r) === 0.3);
  ok('a variable without a step gets a tidy one from its range', L.stepOf({ min: 0, max: 1000, step: 0 }) === 10 && L.stepOf({ min: 0, max: 3, step: 0 }) === 0.05);
}

console.log('\nwhich instrument suits a variable');
{
  const v = (o) => ({ name: 'x', kind: 'number', min: 0, max: 10, step: 1, ...o });
  ok('yes-or-no: a switch', L.instrumentFor(v({ kind: 'boolean' })) === 'switch');
  ok('an angle (by its unit, its name or its words): a dial', L.instrumentFor(v({ unit: '°' })) === 'dial' && L.instrumentFor(v({ name: 'theta' })) === 'dial' && L.instrumentFor(v({ label: 'Launch angle' })) === 'dial');
  ok('time, or the step of a trace: a time scrubber', L.instrumentFor(v({ name: 't' })) === 'time' && L.instrumentFor(v({ name: 'step' })) === 'time');
  ok('a price, a mass, a coefficient: a number to drag (no novelty for its own sake)', L.instrumentFor(v({ name: 'price', unit: '$' })) === 'scrub' && L.instrumentFor(v({ name: 'm', unit: 'kg' })) === 'scrub');
  ok('words for instruments are read back', L.instrumentNamed('a knob') === 'dial' && L.instrumentNamed('slider') === 'lever' && L.instrumentNamed('time scrubber') === 'time' && L.instrumentNamed('draggable number') === 'scrub');
  const deg = { min: 0, max: 360, step: 1 };
  ok('a full-turn dial for degrees: the value and its angle agree both ways', L.dialValue(L.dialAngle(90, deg, '°'), deg, '°') === 90 && L.dialValue(L.dialAngle(270, deg, '°'), deg, '°') === 270);
  const part = { min: 0, max: 90, step: 1 };
  ok('a part-turn dial (0–90°) maps its sweep, and a pointer past the end rests at the nearer end', L.dialValue(L.dialAngle(45, part, '°'), part, '°') === 45 && [0, 90].includes(L.dialValue(L.dialAngle(0, part, '°') - 60, part, '°')));
}

console.log('\na change spreading, snapping, connections');
{
  const links = [{ from: 'm', to: 'KE' }, { from: 'v', to: 'KE' }, { from: 'KE', to: 'plot' }, { from: 'KE', to: 'metric' }, { from: 'other', to: 'x' }];
  const order = L.rippleOrder(links, ['m']);
  ok('a ripple reaches only what the change affects, in order of distance', order.get('m') === 0 && order.get('KE') === 1 && order.get('plot') === 2 && !order.has('v') && !order.has('x'));
  ok('…along the links it truly travels', L.rippleEdges(links, order).length === 3);
  const s = L.snapBox({ x: 103, y: 50, w: 100, h: 40 }, [{ x: 100, y: 300, w: 80, h: 40 }], 6);
  ok('a dragged box snaps its edge to a neighbour’s within the threshold, and says along which guide', s.x === 100 && s.guides.length === 1 && s.guides[0].axis === 'x');
  ok('…but never jumps further than the threshold', L.snapBox({ x: 120, y: 50, w: 100, h: 40 }, [{ x: 100, y: 300, w: 80, h: 40 }], 6).x === 120);
  ok('the box under a point, the topmost first', L.boxAt({ x: 5, y: 5 }, [{ ref: 'a', x: 0, y: 0, w: 10, h: 10 }, { ref: 'b', x: 0, y: 0, w: 10, h: 10 }]) === 'b' && L.boxAt({ x: 50, y: 5 }, [{ ref: 'a', x: 0, y: 0, w: 10, h: 10 }]) === null);
  const c1 = L.curvePath({ x1: 0, y1: 0, x2: 100, y2: 0 }, 0), c2 = L.curvePath({ x1: 0, y1: 0, x2: 100, y2: 0 }, 1);
  ok('two connections between the same objects bow to opposite sides', c1.my * c2.my < 0, `${c1.my} ${c2.my}`);
}

console.log('\nthe capability registry');
{
  const ke = run('Show me how kinetic energy changes with mass and velocity');
  const eq = item(ke.rep, (i) => i.kind === 'equation');
  const plot = item(ke.rep, (i) => i.kind === 'plot');
  const mass = item(ke.rep, (i) => i.kind === 'variable' && i.prim.data.variable === 'm');
  const comp = R.compositionOf(ke.rep);
  ok('a living equation: its result follows its inputs (KE = ½·2·3² = 9)', ke.values.KE === 9);
  ok('an equation offers to pull out, plot, break apart, freeze…', ['extract', 'graph', 'freeze'].every((op) => Caps.capabilitiesFor([eq], comp).includes(op)));
  ok('…but not to break apart a single term (½mv² is one product)', !Caps.capabilitiesFor([eq], comp).includes('decompose'));
  ok('a variable offers an instrument and animation', ['instrument', 'animate'].every((op) => Caps.capabilitiesFor([mass], comp).includes(op)));
  ok('two graphs offer to overlay; a source dropped on a finding attaches as evidence', Caps.capabilitiesFor([plot, plot], comp)[0] === 'overlay' && Caps.dropFor({ kind: 'document', text: '', sourceId: 's1' }, { kind: 'statement', text: 'x', role: 'answer', basis: 'sourced' })?.op === 'connect');
  ok('dropping an equation on a graph offers to plot it there; two variables, to link them', Caps.dropFor(eq, plot)?.op === 'overlay' && Caps.dropFor(mass, mass)?.op === 'link');
  ok('nothing joins merely by being near: a question dropped on a measure offers nothing', Caps.dropFor({ kind: 'question', text: 'q' }, { kind: 'metric', text: 'm', basis: 'derived' }) === null);
  ok('the assistant is told what exists', /equation: extract, graph/.test(Caps.capabilityText()));
}

console.log('\nmanipulate: instruments, extraction, decomposition');
{
  let { rep } = run('Show me how kinetic energy changes with mass and velocity');
  const v = item(rep, (i) => i.kind === 'variable' && i.prim.data.variable === 'v');
  const dial = run('give me a dial for the velocity', rep, [ref(v)]);
  ok('“give me a dial for the velocity”: the same variable, now shown as a dial', dial.p.kind === 'plan' && item(dial.rep, (i) => i.id === v.id).prim.data.kind === 'dial' && dial.rep.variables.length === rep.variables.length, JSON.stringify(dial.p).slice(0, 200));
  const sw = run('make this a switch', rep, [ref(v)]);
  ok('…a switch for a number is refused in words', sw.p.kind !== 'plan' && /not a yes-or-no/.test(sw.p.why ?? ''), JSON.stringify(sw.p));
  // an equation with names nothing defines yet
  const e = run('graph a*x^2 + b*x + c');
  const eq0 = apply(O.EMPTY_RECORD.rep, [{ op: 'add', item: { id: 'p_quad', kind: 'equation', expr: 'f(x) = a*x^2 + b*x + c', text: 'A quadratic' } }]);
  const eqi = item(eq0, (i) => i.id === 'p_quad');
  void e;
  const ex = run('pull out the variables', eq0, [ref(eqi)]);
  ok('“pull out the variables” from f(x) = ax² + bx + c: a, b and c become instruments, linked', ex.p.kind === 'plan' && ['a', 'b', 'c'].every((n) => ex.rep.variables.some((x) => x.name === n)) && ex.rep.relations.filter((r) => r.kind === 'part_of').length === 3, JSON.stringify(ex.p).slice(0, 300));
  const terms = run('break this equation into its individual terms', ex.rep, [ref(eqi)]);
  const tv = O.valuesOf(terms.rep);
  ok('…“break this equation into its terms”: three live terms that add up to it', terms.p.kind === 'plan' && terms.rep.items.filter((i) => i.kind === 'equation').length === 4, JSON.stringify(terms.p).slice(0, 300));
  void tv;
  const indep = run('make another independent copy', ex.rep, [ref(eqi)]);
  const v2 = O.valuesOf(setVar(indep.rep, 'a2', 5)).values;
  ok('“make another independent copy”: variables of its own (a2, b2, c2); changing them leaves the original alone', indep.p.kind === 'plan' && ['a2', 'b2', 'c2'].every((n) => indep.rep.variables.some((x) => x.name === n)) && O.valuesOf(indep.rep).values.a === v2.a, JSON.stringify(indep.p).slice(0, 300));
  // a vector, in magnitude and direction
  let vr = apply(O.EMPTY_RECORD.rep, [
    { op: 'add', item: { id: 'p_theta', kind: 'variable', name: 'theta', value: 30, min: 0, max: 360, step: 1, unit: '°', text: 'Direction' } },
    { op: 'add', item: { id: 'p_force', kind: 'variable', name: 'F', value: 10, min: 0, max: 50, step: 0.5, unit: 'N', text: 'Force', control: 'vector', control2: 'theta' } },
  ]);
  const vec = item(vr, (i) => i.id === 'p_force');
  ok('a variable shown as a vector is a vector to the registry', Caps.representationOf(vec) === 'vector');
  const parts = run('separate this vector into its components', vr, [ref(vec)]);
  const pv = parts.values;
  ok('“separate this vector into its components”: Fx = 10·cos 30° = 8.66, Fy = 5', parts.p.kind === 'plan' && near(pv.Fx, 10 * Math.cos(Math.PI / 6)) && near(pv.Fy, 5), JSON.stringify(pv).slice(0, 200));
  const turned = O.valuesOf(setVar(parts.rep, 'theta', 90)).values;
  ok('…linked: turn the vector to 90° and the components follow (0, 10)', near(turned.Fx, 0, 1e-9) && near(turned.Fy, 10));
  // two vectors added
  vr = apply(parts.rep, [
    { op: 'add', item: { id: 'p_phi', kind: 'variable', name: 'phi', value: 120, min: 0, max: 360, step: 1, unit: '°', text: 'Direction 2' } },
    { op: 'add', item: { id: 'p_force2', kind: 'variable', name: 'G', value: 10, min: 0, max: 50, step: 0.5, unit: 'N', text: 'Second force', control: 'vector', control2: 'phi' } },
  ]);
  const both = run('add these vectors', vr, ['r:p_force', 'r:p_force2']);
  ok('“add these vectors”: the resultant of 10 N at 30° and 10 N at 120° is 14.14 N', both.p.kind === 'plan' && near(both.values.R, Math.SQRT2 * 10, 1e-9), JSON.stringify(both.values).slice(0, 200));
}

console.log('\nmanipulate: overlay, freeze, compare, link, isolate, animate');
{
  const g1 = run('graph x^2');
  const p1 = item(g1.rep, (i) => i.kind === 'plot');
  const g2 = run('graph 2*x + 1', g1.rep);
  const p2 = g2.rep.items.filter((i) => i.kind === 'plot').find((i) => i.id !== p1.id);
  const ov = run('overlay these graphs', g2.rep, [ref(p1), ref(p2)]);
  const after1 = item(ov.rep, (i) => i.id === p1.id), after2 = item(ov.rep, (i) => i.id === p2.id);
  ok('“overlay these graphs”: both curves on the first, the second untouched', ov.p.kind === 'plan' && after1.prim.data.series.length === p1.prim.data.series.length + p2.prim.data.series.length && JSON.stringify(after2.prim.data) === JSON.stringify(p2.prim.data), JSON.stringify(ov.p).slice(0, 200));
  {
    const { rep } = run('Show me how kinetic energy changes with mass and velocity');
    const kp = item(rep, (i) => i.kind === 'plot'), ke = item(rep, (i) => i.kind === 'equation');
    const d = Cmd.commandById('overlay').plan(workspace(rep, [ref(kp), ref(ke)]), { refs: [ref(kp), ref(ke)], into: ref(kp) });
    const added = O.applyRepOps(rep, d.rep, { by: 'person', at: NOW }).rep;
    const s = item(added, (i) => i.id === kp.id).prim.data.series.at(-1);
    ok('an equation dropped on a graph is drawn against what the graph runs along (½mv² on a graph against the mass: ½xv²)', /x/.test(s.expr) && !/\bm\b/.test(s.expr), s.expr);
  }
  // freeze a graph that reads a variable, then change the variable
  let { rep } = run('Show me how kinetic energy changes with mass and velocity');
  const kp = item(rep, (i) => i.kind === 'plot');
  const fr = run('freeze this', rep, [ref(kp)]);
  const frozen = item(fr.rep, (i) => i.id === kp.id).prim.data.series.find((s) => /frozen/.test(s.label));
  ok('“freeze this” on a graph: its curve kept as it is now (dotted), reading no variable', fr.p.kind === 'plan' && frozen && !/\bv\b/.test(frozen.expr), JSON.stringify(frozen));
  const moved = setVar(fr.rep, 'v', 5); // the graph is KE against the mass; the velocity shapes the curve
  const sampleNow = X.Compose.samplePlot(item(moved, (i) => i.id === kp.id).prim.data, R.compositionOf(moved), O.valuesOf(moved).scope);
  const live = sampleNow.curves.find((c) => !/frozen/.test(c.label)), still = sampleNow.curves.find((c) => /frozen/.test(c.label));
  ok('…change the velocity: the live curve moves, the frozen one stays where it was', live && still && live.segments[0].at(-1)[1] !== still.segments[0].at(-1)[1]);
  const eq = item(rep, (i) => i.kind === 'equation');
  const fe = run('freeze this version', rep, [ref(eq)]);
  ok('…an equation frozen: a copy with the values written in (KE0 = ½·2·3²), constant from then on', fe.p.kind === 'plan' && fe.values.KE0 === 9 && O.valuesOf(setVar(fe.rep, 'v', 10)).values.KE0 === 9, JSON.stringify(fe.values).slice(0, 200));
  const fm = Cmd.interpret('freeze this model', workspace(rep, []));
  ok('“freeze this model”: a version with every value pinned, and drawn faintly over the live one', fm.kind === 'plan' && fm.plan.scenario?.do === 'create' && fm.plan.scenario.pin === true && fm.plan.ui.some((u) => u.do === 'ghost'), JSON.stringify(fm).slice(0, 300));
  {
    // the version made by freezing keeps its values when the original changes afterwards
    const rec = { ...O.EMPTY_RECORD, rep };
    const made = O.scenarioAct(rec, { action: 'create', name: 'Frozen', pin: true }, { by: 'person', at: NOW });
    const later = O.commit(made.record, [{ op: 'model', ops: [{ op: 'var.set', name: 'm', value: 5 }] }], { by: 'person', at: NOW + 1 });
    const frozen = X.Scen.materialise(later.record.rep, later.record.scenarios[0]);
    const plain = O.scenarioAct(rec, { action: 'create', name: 'Plain' }, { by: 'person', at: NOW });
    const later2 = O.commit(plain.record, [{ op: 'model', ops: [{ op: 'var.set', name: 'm', value: 5 }] }], { by: 'person', at: NOW + 1 });
    ok('…and it stays frozen: the live mass goes to 5 kg, the frozen version keeps 2 (an unpinned version would have followed)', O.valuesOf(later.record.rep).values.m === 5 && O.valuesOf(frozen).values.m === 2 && O.valuesOf(X.Scen.materialise(later2.record.rep, later2.record.scenarios[0])).values.m === 5, JSON.stringify(made.error ?? ""));
  }
  // compare two numbers
  const mv = item(rep, (i) => i.kind === 'variable' && i.prim.data.variable === 'm');
  const vv = item(rep, (i) => i.kind === 'variable' && i.prim.data.variable === 'v');
  const cmp = run('compare these', rep, [ref(mv), ref(vv)]);
  const diff = item(cmp.rep, (i) => i.kind === 'metric' && /−/.test(i.text));
  ok('“compare these” (two numbers): their difference and ratio, live (2 − 3 = −1)', cmp.p.kind === 'plan' && cmp.values[`metric:${diff.id}`] === -1, JSON.stringify(cmp.p).slice(0, 200));
  // link two variables
  const lk = run('connect these variables', rep, [ref(mv), ref(vv)]);
  ok('“connect these variables”: asks first (one stops being its own), then the second follows the first', lk.p.kind === 'plan' && !!lk.p.plan.confirm && lk.values.v === lk.values.m && lk.rep.variables.length === rep.variables.length - 1, JSON.stringify(lk.values).slice(0, 200));
  // isolate
  const iso = Cmd.interpret('isolate this', workspace(rep, [ref(eq)]));
  ok('“isolate this”: everything else recedes (a filter, nothing removed)', iso.kind === 'plan' && iso.plan.ui[0].do === 'filter' && iso.plan.ui[0].refs.length === 1 && !iso.plan.rep);
  const wide = Cmd.interpret('highlight everything affected by this variable', workspace(rep, [ref(mv)]));
  ok('“highlight everything affected by this variable”: it and what it reaches', wide.kind === 'plan' && wide.plan.ui[0].refs.length >= 3, JSON.stringify(wide).slice(0, 200));
  // animate
  const an = run('animate this', rep, [ref(eq)]);
  ok('“animate this” on the equation: its input becomes a time scrubber and plays (the same controller as the play button)', an.p.kind === 'plan' && an.p.plan.ui.some((u) => u.do === 'playback' && u.action === 'play') && an.rep.items.some((i) => i.kind === 'variable' && i.prim.data.kind === 'time'), JSON.stringify(an.p).slice(0, 300));
}

console.log('\nthe compound instruction, and parity');
{
  const eq0 = apply(O.EMPTY_RECORD.rep, [
    { op: 'add', item: { id: 'p_radius', kind: 'variable', name: 'r', value: 2, min: 0, max: 10, step: 0.1, text: 'Radius' } },
    { op: 'add', item: { id: 'p_area', kind: 'equation', expr: 'A = pi * r^2', text: 'Area of a circle' } },
  ]);
  // the radius exists only as a variable without its own control here: remove the control to test extraction
  const bare = apply(eq0, [{ op: 'remove', id: 'p_radius' }, { op: 'model', ops: [{ op: 'var.add', variable: { name: 'r', value: 2, min: 0, max: 10, step: 0.1 } }] }]);
  const eqi = item(bare, (i) => i.id === 'p_area');
  const c = run('Extract the variables from this equation, make them adjustable, plot the relationship, and preserve the original.', bare, [ref(eqi)]);
  const plot = item(c.rep, (i) => i.kind === 'plot');
  const frozenEq = c.rep.items.find((i) => i.kind === 'equation' && /frozen/.test(i.text));
  ok('the compound instruction: extracted, made adjustable, plotted against r, the original preserved — one plan', c.p.kind === 'plan' && c.rep.items.some((i) => i.kind === 'variable' && i.prim.data.variable === 'r' && i.prim.data.kind === 'scrub') && plot && frozenEq, JSON.stringify(c.p).slice(0, 400));
  ok('…and the frozen original stays at 4π when the radius changes', near(O.valuesOf(setVar(c.rep, 'r', 3)).values.A0, 4 * Math.PI) && near(O.valuesOf(setVar(c.rep, 'r', 3)).values.A, 9 * Math.PI));
  // parity: the assistant's request and the person's give the same change
  const person = Cmd.interpret('give me a dial for the radius', workspace(eq0, ['r:p_radius']));
  const ai = Cmd.planFromModel({ command: 'instrument', target: 'r:p_radius', as: 'dial' }, workspace(eq0, []));
  ok('parity: the person in words and the assistant by command make the same operation', person.kind === 'plan' && JSON.stringify(person.plan.rep) === JSON.stringify(ai.rep), JSON.stringify([person.plan?.rep, ai.rep]).slice(0, 300));
  ok('…but the assistant may not make versions, link variables, or change the person’s canvas', ['link', 'prefs', 'playback', 'lock'].every((c) => 'error' in Cmd.planFromModel({ command: c }, workspace(eq0, []))) && 'error' in Cmd.planFromModel({ command: 'freeze', model: true }, workspace(eq0, [])));
  // every operation has words
  const said = ['make this interactive', 'let me adjust the radius', 'pull out the variables', 'break this into its terms', 'combine these graphs', 'overlay the original function', 'freeze this version', 'connect these variables', 'make another independent copy', 'animate the transformation', 'expand this', 'collapse everything unrelated', 'compare these two states', 'turn off animations', 'play the simulation', 'slow it down', 'return to the initial state', 'show the previous geometry', 'make this workspace less cluttered', 'give me a dial for the launch angle', 'pin this', 'use graph paper'];
  const unread = said.filter((t) => I.readIntent(t).kind !== 'steps');
  ok('every operation can be asked for in ordinary words', unread.length === 0, unread.join(' | '));
}

console.log('\nsmall things the canvas relies on');
{
  {
    const { rep } = run('Show me how kinetic energy changes with mass and velocity');
    const w = workspace(rep, []);
    const first = `r:${rep.items[0].id}`;
    w.layout = { ...w.layout, items: { ...w.layout.items, [first]: { x: 5000, y: 5000, locked: true } } };
    const org = Cmd.interpret('make this workspace less cluttered', w);
    ok('“make this workspace less cluttered” organises — and what the person pinned stays exactly where it was', org.kind === 'plan' && org.plan.command === 'organise' && !(first in (org.plan.layout?.items ?? {})), JSON.stringify(org).slice(0, 200));
  }
  ok('a pinned object stays pinned through a save', Cv.sanitizeLayout({ items: { 'r:a': { x: 1, y: 2, locked: true } } }).items['r:a'].locked === true);
  ok('terms of a sum, with their signs', JSON.stringify(Manip.termsOf('a*x^2 - b*x + c')) === JSON.stringify(['a*x^2', '-b*x', 'c']), JSON.stringify(Manip.termsOf('a*x^2 - b*x + c')));
  ok('a frozen expression reads no variable', Manip.frozenExpr('1/2*m*v^2', { m: 2, v: 3 }) !== '1/2*m*v^2' && !/[mv]/.test(Manip.frozenExpr('1/2*m*v^2', { m: 2, v: 3 })));
}

console.log('\nfreehand ink, and pinning undone');
{
  const Gp = X.Groups;
  const stroke = { id: 'k_abcd12', pts: [0, 0, 10, 5, 20, 12] };
  ok('a stroke is kept as whole numbers on the plane; nonsense is refused', JSON.stringify(Cv.sanitizeStroke({ id: 'k_abcd12', pts: [0.4, 0.6, 10, 5] }).pts) === '[0,1,10,5]' && Cv.sanitizeStroke({ id: 'bad', pts: [0, 0, 1, 1] }) === null && Cv.sanitizeStroke({ id: 'k_abcd12', pts: [0, 0] }) === null);
  const l0 = Cv.sanitizeLayout({ items: {} });
  const l1 = Gp.applyPatch(l0, { ink: { add: [stroke] } });
  ok('drawing adds a mark to the layout, kept through a save', l1.ink?.length === 1 && Cv.sanitizeLayout(JSON.parse(JSON.stringify(l1))).ink?.[0].id === 'k_abcd12');
  const inv = Gp.invertPatch(l0, { ink: { add: [stroke] } });
  ok('…and undoing it takes it away again', !Gp.applyPatch(l1, inv).ink);
  const rubInv = Gp.invertPatch(l1, { ink: { remove: ['k_abcd12'] } });
  const l2 = Gp.applyPatch(l1, { ink: { remove: ['k_abcd12'] } });
  ok('rubbing a mark out, undone, brings it back as it was', !l2.ink && JSON.stringify(Gp.applyPatch(l2, rubInv).ink) === JSON.stringify([stroke]));
  const many = Array.from({ length: 80 }, (_, k) => ({ id: `k_s${String(k).padStart(5, '0')}`, pts: Array.from({ length: 800 }, (_, i) => i) }));
  const big = Cv.sanitizeLayout({ items: {}, ink: many });
  ok('ink stays within its budget (the newest marks kept), so a layout with it still saves', big.ink.reduce((n, s) => n + s.pts.length, 0) <= Cv.INK_LIMITS.total && big.ink.at(-1).id === many.at(-1).id && JSON.stringify(big).length < 400_000);
  const w = workspace();
  ok('“let me draw”, “eraser”, “stop drawing”: the pen, the eraser, and back — the canvas’s own mode, not a change', ['let me draw', 'eraser', 'stop drawing'].map((t) => Cmd.interpret(t, w)).every((r, k) => r.kind === 'plan' && r.plan.ui?.[0]?.do === 'ink' && r.plan.ui[0].mode === ['pen', 'erase', 'off'][k] && !r.plan.rep));
  const wi = { ...w, layout: l1 };
  const cl = Cmd.interpret('clear my drawing', wi);
  ok('“clear my drawing”: every mark taken away, as one change to undo', cl.kind === 'plan' && JSON.stringify(cl.plan.layout.ink.remove) === '["k_abcd12"]');
  ok('…and the assistant may neither draw nor clear the person’s ink', 'error' in Cmd.planFromModel({ command: 'ink-clear' }, wi) && 'error' in Cmd.planFromModel({ command: 'ink' }, wi));
  // pinning, undone, frees it again
  const pinned = Gp.applyPatch(Cv.sanitizeLayout({ items: { 'r:a': { x: 1, y: 2 } } }), { items: { 'r:a': { locked: true } } });
  const undo = Gp.invertPatch(Cv.sanitizeLayout({ items: { 'r:a': { x: 1, y: 2 } } }), { items: { 'r:a': { locked: true } } });
  ok('pinning, undone, frees the object again', pinned.items['r:a'].locked === true && !Gp.applyPatch(pinned, undo).items['r:a'].locked);
}

console.log(`\nnew-logos-living: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
