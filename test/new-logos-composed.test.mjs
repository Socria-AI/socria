// test/new-logos-composed.test.mjs — COMPOSED, NEVER REPLIED (docs/NEW-LOGOS.md, "The canvas is the answer").
//
// The parts of the representation intelligence held in code, whatever the subject: the person's question is never
// echoed back as a component; long lines keep their first sentence with the rest in detail; an answer that describes
// in words what should be built is a gap, asked for once more (route test); a later turn revises the plot or
// equation it made rather than adding another; and before the workspaces' table exists, the record is kept on the
// device and changed by the same pure functions (person's changes, the assistant's turns, undo, redo, restore). The
// prompt's contract is checked too: no instruction to restate the question, native components first.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Rep: R, RepModel: M, CompCheck: C, Device: D, Prompt: P, RepSvc: S } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const NOW = 1_800_000_000_000;
const empty = () => R.sanitizeRepresentation({});
const add = (item, near) => ({ op: 'add', item, ...(near ? { near } : {}) });

console.log('=== the person’s question is never echoed back ===');
{
  ok('a question restating what was said is recognised', C.restates('What are the shifters of demand?', 'what are the shifters of demand') && C.restates('Why did the Roman Republic fall?', 'why did the roman republic fall, in short?'));
  ok('…a different question is not', !C.restates('What would settle which explanation holds?', 'Why did she leave him?') && !C.restates('How long had things been difficult?', 'Why did she cheat?'));
  ok('…numbers count as words (2 + 2)', C.restates('What is 2 + 2?', 'What is 2 + 2?'));
  const ops = [
    add({ id: 'q_main', kind: 'question', text: 'What shifts demand?' }),
    add({ id: 's_a', kind: 'statement', text: 'Income, related prices, tastes.' }, 'q_main'),
    { op: 'relate', from: 's_a', to: 'q_main', kind: 'answers' },
    add({ id: 'q_more', kind: 'question', text: 'Is the good normal or inferior?' }),
  ];
  const c = C.checkComposition(ops, { said: 'what shifts demand', read: 'factual: demand', rep: empty() });
  ok('the echo is dropped, with what was joined to it and placed beside it', c.echoes.join() === 'q_main' && !c.ops.some((o) => o.op === 'relate') && c.ops.find((o) => o.item?.id === 's_a') && !('near' in c.ops.find((o) => o.item?.id === 's_a')));
  ok('…a further question the person did not ask stays', c.ops.some((o) => o.item?.id === 'q_more'));
  const mine = R.sanitizeRepresentation({ items: [{ id: 'q_main', kind: 'question', text: 'What shifts demand?', by: 'person' }] });
  ok('…an existing question (the person’s own) is never touched', C.checkComposition([add({ id: 'q_main', kind: 'question', text: 'What shifts demand?' })], { said: 'what shifts demand', read: '', rep: mine }).echoes.length === 0);
}

console.log('\n=== words to a line; the rest in detail ===');
{
  const long = 'A change in the good’s own price moves along the demand curve. Anything else that changes what buyers want at every price shifts the whole curve, left or right, and that is the distinction this question turns on.';
  const s = C.shorten(long, 24);
  ok('the first sentence stays on the canvas, the rest goes to detail', s?.text === 'A change in the good’s own price moves along the demand curve.' && /^Anything else/.test(s.rest));
  ok('…a short line is left alone', C.shorten('Price moves along the curve.', 24) === null);
  const run = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone twentytwo twentythree twentyfour twentyfive twentysix twentyseven twentyeight twentynine thirty thirtyone thirtytwo';
  const cut = C.shorten(run, 24);
  ok('…with no sentence short enough, the line is cut at a word and the whole kept in detail', cut?.text.endsWith('…') && cut.text.split(' ').length === 24 && cut.rest === run);
  const c = C.checkComposition([add({ id: 's_long', kind: 'statement', text: long, detail: 'Shifters: income, related prices, tastes, expectations, buyers.' })], { said: 'x', read: '', rep: empty() });
  const it = c.ops[0].item;
  ok('in a turn, the statement keeps its first sentence and its detail grows', c.shortened.join() === 's_long' && it.text.endsWith('curve.') && /^Anything else/.test(it.detail) && /Shifters: income/.test(it.detail));
  const h = C.checkComposition([add({ id: 'h', kind: 'hypothesis', text: 'She was unhappy for a long time and did not know how to say so to him' })], { said: 'x', read: '', rep: empty() });
  ok('…a possibility’s label is kept short too', h.ops[0].item.text.split(' ').length <= 13 && h.ops[0].item.detail.length > 0);
}

console.log('\n=== what is missing, by the shape of the answer (never its subject) ===');
{
  const words = [add({ id: 's1', kind: 'statement', text: 'Higher interest rates reduce borrowing.' })];
  const gap = (said, read, ops = words, rep = empty(), commands = []) => C.checkComposition(ops, { said, read, rep, commands }).gaps.map((g) => g.kind);
  ok('quantities answered in words alone are a visual gap, in any field', gap('How does the interest rate affect borrowing?', 'factual: rates') .includes('visual') && gap('How does temperature change the reaction rate?', 'scientific: rates').includes('visual') && gap('How fast does a population grow?', 'other: growth').includes('visual'));
  ok('…not when a model is built, or asked of the engine', gap('How does the interest rate affect borrowing?', 'factual', [...words, add({ id: 'v', kind: 'variable', name: 'rate', value: 5 })]).length === 0 && gap('How does the interest rate affect borrowing?', 'factual', words, empty(), [{ command: 'model-of', model: 'money' }]).length === 0);
  ok('…not for feelings or relationships, whatever words they use', gap('Prices keep rising and I feel awful', 'emotional: be heard').length === 0 && gap('Why does my rent conversation with my partner affect me so much?', 'interpersonal: rent').length === 0);
  const withPlot = O.applyRepOps(empty(), [add({ id: 'p_rate', kind: 'plot', series: [{ expr: 'x' }] })], { by: 'ai', at: NOW }).rep;
  ok('…not when the canvas already holds a model the words build on', withPlot.items.length === 1 && gap('What if the rate rises?', 'factual', words, withPlot).length === 0);
  ok('…a plain factual question is not a gap', gap('What is the capital of Australia?', 'factual: capital', [add({ id: 'a', kind: 'statement', text: 'Canberra.' })]).length === 0);
  const stack = Array.from({ length: 6 }, (_, k) => add({ id: `s${k}`, kind: 'statement', text: `Point ${k}.` }));
  ok('a stack of sentences with no structure is a gap', gap('Tell me about the causes of the war', 'historical', stack).includes('text_heavy'));
  ok('…possibilities and relations are structure', gap('Tell me about the causes of the war', 'historical', [...stack, add({ id: 'h', kind: 'hypothesis', text: 'Alliances' })]).length === 0);
  const note = C.composeNote([{ kind: 'visual', say: 'Build it.' }]);
  ok('the note asks for the whole object again, composed, without the echo', /whole JSON object/.test(note) && /Build it\./.test(note) && /Never repeat the person’s question/.test(note));
  const f = (ops, cmds) => C.checkComposition(ops, { said: 'x', read: '', rep: empty(), commands: cmds });
  ok('a second answer is better with fewer gaps, or the same gaps and more built', C.better({ gaps: [], forms: { model: 0, structure: 0 } }, { gaps: [{}], forms: { model: 0, structure: 0 } }) && C.better(f([add({ id: 'v', kind: 'variable', name: 'a', value: 1 })]), f([])) && !C.better(f([]), f([])));
}

console.log('\n=== a later turn evolves what it built ===');
{
  const base = O.applyRepOps(empty(), [
    { op: 'add', item: { id: 'v_inc', kind: 'variable', name: 'income', value: 30, min: 0, max: 60 } },
    { op: 'add', item: { id: 'p_dem', kind: 'plot', text: 'Demand', series: [{ expr: '100 + income - x', label: 'Demand' }], x: { min: 0, max: 150, label: 'Quantity' } } },
    { op: 'add', item: { id: 'e_q', kind: 'equation', expr: 'Q = 100 + income' } },
  ], { by: 'ai', at: NOW }).rep;
  // a model component's id is as the representation lists it (the assistant is shown it in the brief)
  const eqId = base.items.find((i) => i.kind === 'equation').id;
  const turn = M.readModelOutput(JSON.stringify({ read: { kind: 'factual' }, ops: [{ op: 'update', id: 'p_dem', series: [{ expr: '100 + income - x', label: 'Demand' }, { expr: '20 + x', label: 'Supply' }, { kind: 'point', x: '40', y: '60', label: 'Where they meet' }] }, { op: 'update', id: eqId, expr: 'Q = 120 + income' }] }));
  const after = O.applyRepOps(base, turn.ops, { by: 'ai', at: NOW + 1 }).rep;
  const d = R.itemById(after, 'p_dem').prim.data;
  ok('an update with series revises the plot in place: a curve and a point added, the axes kept', d.series.length === 3 && d.series[1].expr === '20 + x' && d.series[2].kind === 'point' && d.x.max === 150 && after.items.filter((i) => i.kind === 'plot').length === 1);
  ok('…an update with expr revises the equation, computed live', O.valuesOf(after).values.Q === 150);
  const styled = O.applyRepOps(empty(), [{ op: 'add', item: { id: 'p_style', kind: 'plot', series: [{ expr: 'x', label: 'Now' }, { expr: 'x + 1', label: 'Before', style: 'dotted' }, { expr: 'x + 2', label: 'Ref', style: 'dashed' }] } }], { by: 'ai', at: NOW }).rep;
  ok('a style asked for is kept (a dashed reference curve)', R.itemById(styled, 'p_style').prim.data.series.map((s) => s.style).join() === 'solid,dotted,dashed');
  const persons = O.applyRepOps(empty(), [{ op: 'add', item: { id: 'p_mine', kind: 'plot', series: [{ expr: 'x' }] } }], { by: 'person', at: NOW }).rep;
  const r = O.applyRepOps(persons, M.readModelOutput(JSON.stringify({ ops: [{ op: 'update', id: 'p_mine', series: [{ expr: 'x^2' }] }] })).ops, { by: 'ai', at: NOW + 1 });
  ok('…never the person’s plot', R.itemById(r.rep, 'p_mine').prim.data.series[0].expr === 'x' && r.skipped.length > 0);
}

console.log('\n=== kept on the device before storage exists: the same rules ===');
{
  let rec = D.readDeviceRecord(null);
  ok('nothing held: an empty record', rec.rep.items.length === 0 && rec.log.length === 0);
  const t1 = D.deviceTurn(rec, S.turnOps([{ op: 'add', item: { id: 's_a', kind: 'statement', text: 'Canberra.' } }], { turn: 'm_1' }), { at: NOW, turn: 'm_1', read: 'factual: capital' });
  ok('an assistant turn applied on the device: the message taken in, a history entry', t1.record.rep.turns.includes('m_1') && t1.entry?.by === 'ai' && t1.record.log.length === 1);
  const p1 = D.devicePerson(t1.record, [{ op: 'add', item: { id: 'h_mine', kind: 'hypothesis', text: 'Mine' } }], NOW + 1, 'Added mine');
  ok('the person’s change too, as theirs', R.itemById(p1.record.rep, 'h_mine')?.by === 'person' && p1.entry?.summary === 'Added mine');
  const u = D.deviceUndo(p1.record, p1.entry.id, NOW + 2);
  ok('undo reverses it exactly, as a change of its own', !R.itemById(u.record.rep, 'h_mine') && u.record.log.length === 3);
  const redo = D.deviceUndo(u.record, u.entry.id, NOW + 3);
  ok('…and undoing the undo brings it back (redo)', !!R.itemById(redo.record.rep, 'h_mine'));
  const back = D.deviceRestore(redo.record, t1.entry.id, NOW + 4);
  ok('restoring to just after a change', !R.itemById(back.record.rep, 'h_mine') && !!R.itemById(back.record.rep, 's_a') && /Restored the picture/.test(back.entry.summary));
  const text = D.deviceRecordText(back.record);
  const again = D.readDeviceRecord(text);
  ok('written and read back, the same', JSON.stringify(again.rep) === JSON.stringify(back.record.rep) && again.log.length === back.record.log.length);
  ok('…unreadable storage gives an empty record, never an error', D.readDeviceRecord('{nope').rep.items.length === 0);
  const big = { rep: back.record.rep, log: Array.from({ length: 400 }, (_, k) => ({ ...back.record.log[0], id: `e${k}`, summary: 'x'.repeat(5000) })) };
  ok('…too much history: the oldest is let go, the representation always kept', D.deviceRecordText(big).length <= 1_500_000 && D.readDeviceRecord(D.deviceRecordText(big)).rep.items.length === back.record.rep.items.length);
  const server = S.localTurn({ rep: back.record.rep, log: [] }, [{ op: 'add', item: { id: 'u_x', kind: 'unknown', text: 'Which state?' } }], { at: NOW + 5, turn: 'm_2', alsoTaken: ['m_o1'] });
  const device = D.deviceTurn(back.record, server.all, { at: NOW + 5, turn: 'm_2' });
  ok('the route’s local turn and the device give the same picture (the messages said elsewhere taken in too)', JSON.stringify(server.loaded.record.rep) === JSON.stringify(device.record.rep) && device.record.rep.turns.includes('m_o1'));
}

console.log('\n=== a composition, laid out around what it builds ===');
{
  const { RepLayout: L, Canvas: Cv } = X;
  const rep = O.applyRepOps(empty(), [
    add({ id: 'v_income', kind: 'variable', name: 'income', value: 30, min: 0, max: 60, text: 'Income' }),
    add({ id: 'v_sub', kind: 'variable', name: 'psub', value: 10, min: 0, max: 20, text: 'Price of a substitute' }),
    add({ id: 'v_price', kind: 'variable', name: 'price', value: 40, min: 0, max: 100, text: 'Price' }),
    add({ id: 'e_qd', kind: 'equation', expr: 'Qd = 60 + 0.5 * income + psub - price' }),
    add({ id: 'p_dem', kind: 'plot', text: 'Demand', series: [{ expr: '60 + 0.5*income + psub - x' }, { expr: '85 - x', style: 'dashed' }, { kind: 'point', x: 'Qd', y: 'price' }], x: { min: 0, max: 140 } }),
    add({ id: 'm_qd', kind: 'metric', text: 'Quantity demanded', expr: 'Qd' }),
    add({ id: 's_along', kind: 'statement', role: 'answer', text: 'A change in price moves along the curve; anything else shifts it.' }),
    add({ id: 'a_line', kind: 'assumption', text: 'Demand drawn as a straight line', status: 'held' }),
  ], { by: 'ai', at: NOW }).rep;
  const sizeOf = (ref) => L.estimateSize(R.itemById(rep, ref.slice(2)));
  const laid = L.placeRep(Cv.sanitizeLayout({}), rep, rep.items.map((i) => i.id), [], sizeOf);
  const box = (it) => ({ ...laid.items[`r:${it.id}`], ...sizeOf(`r:${it.id}`) });
  const plot = box(rep.items.find((i) => i.kind === 'plot'));
  const vars = rep.items.filter((i) => i.kind === 'variable').map(box);
  const right = rep.items.filter((i) => i.kind === 'metric' || i.kind === 'equation').map(box);
  const words = rep.items.filter((i) => i.kind === 'statement' || i.kind === 'assumption').map(box);
  ok('the plot leads; the controls sit at its left', L.leadOf(rep.items)?.kind === 'plot' && vars.every((v) => v.x + v.w <= plot.x));
  ok('…what it measures and the relation behind it at its right', right.every((b) => b.x >= plot.x + plot.w));
  ok('…the few words below it', words.every((b) => b.y >= plot.y + plot.h));
  const all = rep.items.map(box);
  const overlap = all.some((a, i) => all.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
  const w = Math.max(...all.map((b) => b.x + b.w)) - Math.min(...all.map((b) => b.x));
  const h = Math.max(...all.map((b) => b.y + b.h)) - Math.min(...all.map((b) => b.y));
  ok('…nothing overlaps, and the whole is one compact composition (not a column of cards)', !overlap && w < 1500 && h < 1000 && w > h * 0.9, `${w} × ${h}`);
}

console.log('\n=== the prompt’s contract ===');
{
  const sys = P.REPRESENT_SYSTEM;
  ok('it composes the canvas, never a reply', /COMPOSING THE CANVAS/.test(sys) && /never write a reply/.test(sys));
  ok('it never asks for the person’s question as a component', !/the question and one statement/i.test(sys) && !/A new question gets its own question item/.test(sys) && /Never repeat the person's question/.test(sys) && /NEVER the person's own question/.test(sys));
  ok('native components first: variables, curves with points and dashed references, regions, revising a plot', /"kind": "point"/.test(sys) && /"style": "dashed"/.test(sys) && /"kind": "area"/.test(sys) && /revise a plot you made/.test(sys));
  ok('movement along versus a shift, as a general rule across fields', /CHANGE ALONG VERSUS CHANGE OF A RELATIONSHIP/.test(sys) && /dose-response/.test(sys) && /projectile/.test(sys));
  ok('examples across fields, none a template', ['shifts demand', 'drag', 'compound interest', 'Roman Republic', 'database', 'vaccines', 'stopped replying', 'lost my job'].every((w) => sys.includes(w)) && /not templates/.test(sys));
  ok('never its own arithmetic; illustrative values labelled', /Never do arithmetic/.test(sys) && /Illustrative values/.test(sys));
}

console.log(`\nnew-logos-composed: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
