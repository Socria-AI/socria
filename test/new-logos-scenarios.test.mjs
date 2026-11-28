// test/new-logos-scenarios.test.mjs — other versions of a line of reasoning, and how it came to be
// (lib/new-logos/scenarios.ts, replay.ts, and their service functions over the in-memory store).
//
// A strategic decision branched into scenarios: each a delta over the original (structural sharing — what it has not
// changed is read from the original, later changes there included), changed independently (by the person and by the
// assistant's turns), compared (what differs, and the numbers worked out differently), brought back selectively,
// discarded — every one of those logged and undoable, the original never touched. And cognitive replay: the log read
// as meaningful events, any moment reconstructed exactly, restored as a change of its own, or explored as a scenario.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, RepSvc: S, Scen: Sc, Replay: Rp } = X;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
let t = 1_800_000_000_000;
const now = () => (t += 60_000);
const item = (rep, id) => rep.items.find((i) => i.id === id);
const U = 'una';
const KEY = 'c:lg_plan';
const store = X.memoryRepresentationStore({ conversations: [{ id: 'lg_plan', user_id: U }] });
const load = async () => (await S.loadRepresentation(store, U, KEY)).value;
const batch = async (ops, scenario) => {
  const l = await load();
  const r = await S.personBatch(store, U, KEY, ops, l.version, now(), undefined, scenario);
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
};
const act = async (a) => {
  const l = await load();
  const r = await S.scenarioAction(store, U, KEY, a, l.version, now());
  return r;
};

console.log('a decision, branched');
await batch([
  { op: 'add', item: { id: 'g_growth', kind: 'goal', text: 'Reach 1,000 paying customers within a year' } },
  { op: 'add', item: { id: 'a_market', kind: 'assumption', text: 'Our target market is university students' } },
  { op: 'add', item: { id: 'a_price', kind: 'assumption', text: 'Students will pay £6 a month' } },
  { op: 'add', item: { id: 'p_price', kind: 'variable', name: 'price', value: 6, min: 0, max: 60, text: 'Price' } },
  { op: 'add', item: { id: 'p_customers', kind: 'variable', name: 'customers', value: 500, min: 0, max: 5000, text: 'Customers' } },
  { op: 'add', item: { id: 'p_revenue', kind: 'equation', expr: 'revenue = price * customers * 12', text: 'Annual revenue' } },
  { op: 'add', item: { id: 'd_launch', kind: 'decision', text: 'Launch in September', status: 'made' } },
  { op: 'relate', from: 'a_price', to: 'a_market', kind: 'depends_on' },
  { op: 'relate', from: 'd_launch', to: 'p_revenue', kind: 'depends_on' },
]);
const firstEntry = (await load()).record.log.at(-1).id;
const made = await act({ action: 'create', name: Sc.scenarioName('What if we target startups instead of students?'), assuming: 'we target startups instead of students' });
ok('a scenario is made from a question in plain words, named from it', made.ok && made.value.loaded.record.scenarios[0].name === 'We target startups instead of students', JSON.stringify(made.value?.loaded.record.scenarios?.[0]?.name));
const scId = made.value.id;
ok('…it starts as nothing but a pointer at the original: an empty delta', Sc.deltaSize(made.value.loaded.record.scenarios[0].delta) === 0);
const inSc = await batch([{ op: 'update', id: 'a_market', set: { text: 'Our target market is early-stage startups' } }, { op: 'model', ops: [{ op: 'var.set', name: 'price', value: 40 }] }, { op: 'model', ops: [{ op: 'var.set', name: 'customers', value: 120 }] }], scId);
const rec1 = (await load()).record;
const shown = Sc.materialise(rec1.rep, rec1.scenarios[0]);
ok('changed in the scenario: the market, the price and the customers there…', item(shown, 'a_market').text.includes('startups') && shown.variables.find((v) => v.name === 'price').value === 40);
ok('…and the original untouched', item(rec1.rep, 'a_market').text.includes('university students') && rec1.rep.variables.find((v) => v.name === 'price').value === 6);
ok('…kept as a delta of only what differs (structural sharing, not a copy)', Object.keys(rec1.scenarios[0].delta.items).length < rec1.rep.items.length && !('g_growth' in rec1.scenarios[0].delta.items));
ok('…reconsider marks work in the scenario too: the price assumption, there', !!item(shown, 'a_price').review && !item(rec1.rep, 'a_price').review);
ok('…logged as a change in the scenario', inSc.entry.scenario === scId && /^In ‘We target startups/.test(inSc.entry.summary), inSc.entry.summary);
await batch([{ op: 'update', id: 'g_growth', set: { text: 'Reach 2,000 paying customers within a year' } }]);
const rec2 = (await load()).record;
ok('a later change to the original reaches the scenario where it has not changed that component (inheritance)', item(Sc.materialise(rec2.rep, rec2.scenarios[0]), 'g_growth').text.includes('2,000'));

console.log('\ncomparing');
const c = Sc.compareReps(rec2.rep, Sc.materialise(rec2.rep, rec2.scenarios[0]));
ok('the comparison: the market changed in words, numbers worked out differently (revenue 36,000 and 57,600)', c.changed.some((x) => x.id === 'a_market' && x.how.includes('words')) && c.numbers.some((n) => n.id === 'p_revenue' && n.a === 36000 && n.b === 57600), JSON.stringify(c.numbers));
ok('…and what is marked to reconsider in one only', c.marked.some((m) => m.id === 'a_price' && m.in === 'b'));
ok('…in words', /changed/.test(Sc.comparisonWords(c, Sc.materialise(rec2.rep, rec2.scenarios[0]), { a: 'The original', b: 'The scenario' })));
ok('two identical versions are the same', Sc.compareReps(rec2.rep, rec2.rep).same);

console.log('\nbringing findings back');
const bring = Sc.bringOps(rec2.rep, Sc.materialise(rec2.rep, rec2.scenarios[0]), ['p_price']);
ok('bringing the price back: the variable’s value, as the person’s ordinary operations', bring.some((o) => o.op === 'model' && JSON.stringify(o).includes('"value":40')) && !bring.some((o) => o.op === 'put' && o.item.id === 'a_market'), JSON.stringify(bring).slice(0, 300));
const merged = await batch(bring);
const rec3 = (await load()).record;
ok('…the original now has that finding and nothing else from the scenario', rec3.rep.variables.find((v) => v.name === 'price').value === 40 && item(rec3.rep, 'a_market').text.includes('university'));
ok('…logged and undoable like any change', !!merged.entry);
await S.undoBatch(store, U, KEY, merged.entry.id, now());
ok('…undone: the original’s price is back', (await load()).record.rep.variables.find((v) => v.name === 'price').value === 6);

console.log('\nthe assistant in a scenario');
const before = (await load()).record;
const turn = await S.assistantTurn(store, U, KEY, [{ op: 'add', item: { id: 'c_budget', kind: 'caveat', text: 'Startups have small budgets', weight: 'note' } }], { at: now(), turn: 'm_sc1', scenario: scId });
const rec4 = (await load()).record;
ok('the assistant’s turn in a scenario changes the scenario only', turn.ok && !item(rec4.rep, 'c_budget') && !!item(Sc.materialise(rec4.rep, rec4.scenarios[0]), 'c_budget'));
ok('…while the conversation still takes the message in (one conversation)', rec4.rep.turns.includes('m_sc1') && !before.rep.turns.includes('m_sc1'));

console.log('\nscenarios are logged: undo, discard, a limit');
const second = await act({ action: 'create', name: 'Revenue grows more slowly', assuming: 'revenue grows more slowly' });
ok('a second scenario beside the first', second.ok && (await load()).record.scenarios.length === 2);
const gone = await act({ action: 'discard', id: second.value.id });
ok('discarded: gone, the original as it was', gone.ok && (await load()).record.scenarios.length === 1 && /original is as it was/.test(gone.value.entry.summary));
await S.undoBatch(store, U, KEY, gone.value.entry.id, now());
ok('…and undone: it is back, whole', (await load()).record.scenarios.length === 2);
const bad = await S.personBatch(store, U, KEY, [{ op: 'reviewed', id: 'a_price' }], (await load()).version, now(), undefined, 'sc_nothere');
ok('a change in a scenario that is not there is refused', !bad.ok);
ok('a malformed action is refused', !(await act({ action: 'explode' })).ok);

console.log('\nhow it came to be: replay');
await batch([{ op: 'add', item: { id: 'o_survey', kind: 'observation', text: 'In a survey, 40% of students said they would pay' } }, { op: 'relate', from: 'o_survey', to: 'a_price', kind: 'supports', status: 'established' }]);
await batch([{ op: 'add', item: { id: 'h_churn', kind: 'hypothesis', text: 'Students churn in summer' } }]);
await batch([{ op: 'status', id: 'h_churn', status: 'ruled_out', because: 'Annual plans' }]);
await batch([{ op: 'status', id: 'a_price', status: 'questioned' }]);
const hist = await S.historyOf(store, U, KEY);
const ev = hist.value.events;
const kinds = (summaryRe) => ev.find((e) => summaryRe.test(e.summary))?.kinds ?? [];
ok('every logged change, oldest first, as events — not messages', ev.length === (await load()).record.log.length && ev[0].at <= ev.at(-1).at);
ok('…an observation made, with a connection established', kinds(/Added an observation/).includes('observation') && kinds(/Added an observation/).includes('relation'), JSON.stringify(ev.map((e) => [e.summary, e.kinds])).slice(0, 600));
ok('…an interpretation rejected (a possibility ruled out)', kinds(/Ruled out/).includes('rejected'));
ok('…an assumption changed', kinds(/questioned/).includes('assumption'));
ok('…a scenario explored, and changes made in it', ev.some((e) => e.kinds.includes('scenario') && e.scenario === scId));
ok('…the model changed', ev.some((e) => e.kinds.includes('model')));
const at = await S.historyOf(store, U, KEY, firstEntry);
ok('any moment, reconstructed exactly: just after the first change, before the survey existed', at.ok && !item(at.value.state, 'o_survey') && !!item(at.value.state, 'a_market') && item(at.value.state, 'g_growth').text.includes('1,000'));
const cur = (await load());
const restored = await S.restoreTo(store, U, KEY, firstEntry, cur.version, now());
const rec5 = (await load()).record;
ok('restored to that moment, as a change of its own: the survey and the possibility gone, the goal as it was', restored.ok && !item(rec5.rep, 'o_survey') && !item(rec5.rep, 'h_churn') && item(rec5.rep, 'g_growth').text.includes('1,000') && /^Restored/.test(restored.value.entry.summary));
ok('…the scenarios are untouched by it', rec5.scenarios.length === 2);
await S.undoBatch(store, U, KEY, restored.value.entry.id, now());
ok('…and the restore undone: everything since is back', !!item((await load()).record.rep, 'o_survey') && !!item((await load()).record.rep, 'h_churn'));
const fromThen = await act({ action: 'create', name: 'From the start', from: firstEntry });
const rec6 = (await load()).record;
const branch = rec6.scenarios.find((s) => s.id === fromThen.value.id);
ok('explored from an earlier state: a scenario holding how it was then, the original as it is now', fromThen.ok && !item(Sc.materialise(rec6.rep, branch), 'o_survey') && !!item(rec6.rep, 'o_survey'));
ok('a moment no longer in the history is said to be gone', !(await S.historyOf(store, U, KEY, 'bnothere')).ok);

console.log('\nchecked when read back');
ok('scenarios survive cleaning; malformed ones are dropped', S.cleanRecord(JSON.parse(JSON.stringify(rec6))).scenarios.length === 3 && Sc.sanitizeScenarios([{ id: 'bad id', delta: {} }, { id: 'sc_good1', name: 'x', delta: { items: { a_x: { id: 'zz', kind: 'goal', text: 'mismatched id' } } } }])[0]?.delta.items.a_x === undefined);
ok('at most eight scenarios', Sc.SCENARIO_LIMITS.scenarios === 8);

console.log('\nin plain words, through the operation engine');
{
  const { Cmd, Intent: I, Canvas: C } = X;
  const one = (t) => I.readIntent(t).steps?.[0];
  ok('“What if we target startups instead of students?” explores a scenario', one('What if we target startups instead of students?')?.command === 'explore' && one('What if we target startups instead of students?').args.assuming === 'we target startups instead of students');
  ok('“Create another scenario where revenue grows more slowly” explores one', one('Create another scenario where revenue grows more slowly')?.command === 'explore' && one('Create another scenario where revenue grows more slowly').args.assuming === 'revenue grows more slowly');
  ok('“What if this assumption is wrong?” explores it as wrong', one('What if this assumption is wrong?')?.command === 'explore' && one('What if this assumption is wrong?').args.wrong === true);
  ok('“Compare these two scenarios”', one('Compare these two scenarios')?.command === 'compare-scenarios' && one('Compare these two scenarios').args.two === true);
  ok('“Compare this with the original”', one('Compare this with the original')?.command === 'compare-scenarios');
  ok('“Bring this back into the original” and “merge this back”', one('Bring this back into the original')?.command === 'merge-scenario' && one('merge this back')?.command === 'merge-scenario');
  ok('“Discard this scenario”', one('Discard this scenario')?.command === 'discard-scenario');
  ok('“Switch to the original” and “show the startups scenario”', one('Switch to the original')?.command === 'switch-scenario' && one('show the startups scenario')?.command === 'switch-scenario' && one('show the startups scenario').args.target === 'startups');
  ok('“Show how my thinking has changed” looks back', one('Show how my thinking has changed')?.command === 'replay' && one('how did we get here')?.command === 'replay');
  ok('“Show me how it was this morning” looks back to a moment', one('Show me how it was this morning')?.command === 'replay' && one('Show me how it was this morning').args.when === 'this morning');
  ok('“Restore the previous version”', one('Restore the previous version')?.command === 'restore-previous');
  ok('a number to set stays a preview, not a scenario', one('What happens if we raise the price to 10')?.command === 'impact' && one('what if the price were 12')?.command === 'impact');
  ok('a plain question is still a question', I.readIntent('What if the universe is infinite, does that change anything?').kind !== 'steps' || one('What if the universe is infinite, does that change anything?')?.command !== 'explore');
  ok('no technical words: no branch, fork or checkout in any rule', !/branch|fork|checkout|commit/i.test(JSON.stringify(['explore', 'switch-scenario', 'compare-scenarios', 'merge-scenario', 'discard-scenario', 'replay', 'restore-previous'].map((id) => Cmd.commandById(id)?.title + ' ' + Cmd.commandById(id)?.hint))));

  const rec = (await load()).record;
  const scs = rec.scenarios;
  const layout = C.sanitizeLayout({ items: Object.fromEntries(rec.rep.items.map((it, k) => [`r:${it.id}`, { x: k * 300, y: 0 }])), view: { x: 0, y: 0, k: 1 } });
  const ctx = (over = {}) => ({ key: KEY, rep: rec.rep, base: rec.rep, scenarios: scs, active: null, layout, selection: [], recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 260, h: 100 }), now: t, ...over });
  const plan = (text, over) => Cmd.interpret(text, ctx(over));

  const ex = plan('What if we target startups instead of students?');
  ok('exploring: a scenario made (logged), looked at once made, and the assistant asked to work out what follows in it', ex.kind === 'plan' && ex.plan.scenario?.do === 'create' && ex.plan.ui?.some((u) => u.do === 'scenario' && u.id === '__made') && /suppose we target startups/i.test(ex.plan.ask?.text ?? ''), JSON.stringify(ex).slice(0, 300));
  ok('…the original is untouched: no operation on it', !ex.plan.rep);
  const ws = plan('What if this assumption is wrong?', { selection: ['r:a_market'] });
  ok('an assumption supposed wrong: a scenario where it is, begun with exactly that change', ws.kind === 'plan' && ws.plan.scenario?.ops?.[0]?.op === 'status' && ws.plan.scenario.ops[0].status === 'wrong' && ws.plan.scenario.ops[0].id === 'a_market');
  ok('…what rests on it marked to reconsider, said in the label (worked out as the server will)', /marked to reconsider/.test(ws.plan.label), ws.plan.label);
  const named = plan('What if the market assumption is wrong?');
  ok('…named in words, found', named.kind === 'plan' && named.plan.scenario?.ops?.[0]?.id === 'a_market', JSON.stringify(named).slice(0, 200));
  const vague = plan('What if the weather forecast is wrong?');
  ok('…naming nothing here: a scenario in words, for the assistant to work out', vague.kind === 'plan' && vague.plan.scenario?.do === 'create' && !vague.plan.scenario.ops && !!vague.plan.ask);
  const inObjective = plan('What if we target startups instead of students?', { key: 'o:n_space' });
  ok('in an objective’s space (no conversation): the scenario made, nothing sent to the assistant', inObjective.kind === 'plan' && inObjective.plan.scenario && !inObjective.plan.ask);

  const startups = scs.find((x) => /startups/i.test(x.name));
  const shown = Sc.materialise(rec.rep, startups);
  const cmp = plan('Compare this with the original', { rep: shown, active: startups.id });
  const e = cmp.kind === 'plan' ? cmp.plan.ui?.find((u) => u.do === 'emphasis')?.e : null;
  ok('compared with the original: what differs stands out, each saying how it is in the original', e?.kind === 'compare' && e.tiers['r:a_market'] === 'strong' && /^The original: our target market is university/i.test(e.badges['r:a_market']), JSON.stringify(e?.badges));
  ok('…numbers worked out differently said with the original’s value', Object.values(e.badges).some((b) => /in the original$/.test(b)));
  ok('…presentation only', !cmp.plan.rep && !cmp.plan.scenario);
  const two = plan('Compare these two scenarios', { rep: shown, active: startups.id });
  ok('two scenarios compared: the one looked at against the other', two.kind === 'plan' && two.plan.ui?.some((u) => u.do === 'emphasis' && u.e.kind === 'compare'), JSON.stringify(two).slice(0, 200));

  const bringOne = plan('Bring this back into the original', { rep: shown, active: startups.id, selection: ['r:a_market'] });
  ok('bringing one finding back: only it, put into the original (operations on the original)', bringOne.kind === 'plan' && bringOne.plan.original === true && bringOne.plan.rep.every((o) => (o.id ?? o.item?.id) === 'a_market' || o.op === 'relate' || o.op === 'unrelate'), JSON.stringify(bringOne.plan?.rep).slice(0, 300));
  const after = O.applyRepOps(rec.rep, bringOne.plan.rep, { by: 'person', at: t }).rep;
  ok('…applied: the original now holds the startups market, and nothing else of the scenario', item(after, 'a_market').text.includes('startups') && after.variables.find((v) => v.name === 'price').value === rec.rep.variables.find((v) => v.name === 'price').value);
  const bringAll = plan('merge this back', { rep: shown, active: startups.id });
  ok('bringing everything back: the numbers too', bringAll.kind === 'plan' && bringAll.plan.rep.some((o) => o.op === 'model' || o.op === 'var.update' || /var/.test(JSON.stringify(o))), JSON.stringify(bringAll.plan?.rep).slice(0, 300));
  ok('…not offered outside a scenario', plan('merge this back').kind === 'unclear' || !!(plan('merge this back').plan === undefined) || /Look at a scenario first/.test(JSON.stringify(plan('merge this back'))));

  const dis = plan('Discard this scenario', { rep: shown, active: startups.id });
  ok('discarding asks first, says the original is untouched, and goes back to it', dis.kind === 'plan' && !!dis.plan.confirm && /original is not touched/.test(dis.plan.confirm) && dis.plan.scenario?.do === 'discard' && dis.plan.ui?.some((u) => u.do === 'scenario' && u.id === null));
  const sw = plan('show the startups scenario');
  ok('switching by name', sw.kind === 'plan' && sw.plan.ui?.some((u) => u.do === 'scenario' && u.id === startups.id), JSON.stringify(sw).slice(0, 200));
  ok('…and back to the original', plan('Switch to the original', { active: startups.id }).plan.ui.some((u) => u.do === 'scenario' && u.id === null));
  const rp = plan('Show how my thinking has changed');
  ok('looking back: opened in the interface (nothing changed)', rp.kind === 'plan' && rp.plan.ui?.[0]?.do === 'replay' && !rp.plan.rep);
  const morning = plan('Show me how it was this morning');
  ok('…at a moment named in words', morning.kind === 'plan' && typeof morning.plan.ui?.[0]?.when === 'number' && morning.plan.ui[0].when <= t);
  ok('the assistant cannot make, bring back, discard or restore versions', !!Cmd.planFromModel({ command: 'merge-scenario' }, ctx()).error && !!Cmd.planFromModel({ command: 'discard-scenario' }, ctx()).error && !!Cmd.planFromModel({ command: 'explore' }, ctx()).error && !!Cmd.planFromModel({ command: 'restore-previous' }, ctx()).error);
  const then = Sc.materialise(rec.rep, null);
  const em2 = Cmd.compareEmphasis(O.stateAfter(rec, firstEntry), rec.rep, { a: 'then', b: 'now' }, 'a');
  ok('a moment compared with now: what has gone since or changed, said with how it is now', em2.kind === 'compare' && Object.values(em2.badges).some((b) => /^Now: |^Not in now$|now$/.test(b)) && then === rec.rep, JSON.stringify(em2.badges).slice(0, 300));
}

console.log(`\nnew-logos-scenarios: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
