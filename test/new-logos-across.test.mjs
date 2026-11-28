// test/new-logos-across.test.mjs — what a workspace's reasoning has to do with the person's other workspaces
// (lib/new-logos/across.ts, and acrossFor over the in-memory store).
//
// Only what is relevant: the same assumption elsewhere (and when it is marked wrong there), the same quantity with a
// different figure, a component kept in step that has since changed there (or gone), components elsewhere kept in step
// with one here. Never anyone else's workspaces; never a change made by looking.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, RepSvc: S, Across: A, Cmd, Intent: I } = X;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
let t = 1_800_000_000_000;
const now = () => (t += 60_000);

const plan = O.commit(O.EMPTY_RECORD, [
  { op: 'add', item: { id: 'a_market', kind: 'assumption', text: 'Our target market is university students' } },
  { op: 'add', item: { id: 'a_price', kind: 'assumption', text: 'Students will pay £6 a month' } },
  { op: 'add', item: { id: 'p_price', kind: 'variable', name: 'price', value: 6, min: 0, max: 60, text: 'Price' } },
  { op: 'add', item: { id: 'd_launch', kind: 'decision', text: 'Launch in September', status: 'made' } },
  { op: 'add', item: { id: 's_weather', kind: 'statement', text: 'The weather in September is mild' } },
], { by: 'person', at: now() }).record;
const budget = O.commit(O.EMPTY_RECORD, [
  { op: 'add', item: { id: 'b_market', kind: 'assumption', text: 'Our target market is university students', status: 'wrong' } },
  { op: 'add', item: { id: 'b_price', kind: 'variable', name: 'price', value: 8, min: 0, max: 60, text: 'Price' } },
  { op: 'add', item: { id: 'b_other', kind: 'statement', text: 'Office rent rises in January' } },
  { op: 'add', item: { id: 'b_launch', kind: 'decision', text: 'Launch in September', status: 'made' } },
], { by: 'person', at: now() }).record;

console.log('the same reasoning, elsewhere');
{
  const found = A.acrossOf(plan.rep, 'c:plan', [{ key: 'c:budget', rep: budget.rep }]);
  const by = (here, kind) => found.find((f) => f.here === here && f.kind === kind);
  ok('the same assumption, marked wrong there: said first, as bearing on whether it holds', by('a_market', 'wrong-there')?.weight === 3 && /marked wrong there/.test(by('a_market', 'wrong-there').why), JSON.stringify(found));
  ok('the same quantity with a different figure: price 8 there, 6 here', by('p_price', 'different-value')?.there?.value === 8 && /8 there, 6 here/.test(by('p_price', 'different-value').why));
  ok('the same decision there: worth knowing, not alarming', by('d_launch', 'same-assumption')?.weight === 2);
  ok('…and nothing that merely shares a word (September, the weather)', !found.some((f) => f.here === 's_weather'));
  ok('ordered by what bears on whether this holds', found[0].weight === 3 && found.at(-1).weight <= found[0].weight);
  ok('only the selection, when there is one', A.acrossOf(plan.rep, 'c:plan', [{ key: 'c:budget', rep: budget.rep }], { ids: ['p_price'] }).every((f) => f.here === 'p_price'));
  ok('a workspace is never compared with itself', A.acrossOf(plan.rep, 'c:plan', [{ key: 'c:plan', rep: plan.rep }]).length === 0);
  ok('likeness: most of the meaningful words, not one', A.likeness('Our target market is university students', 'The target market: university students') >= 0.6 && A.likeness('Launch in September', 'The weather in September is mild') < 0.6);
}

console.log('\nkept in step');
{
  const linked = O.applyRepOps(plan.rep, [{ op: 'link', id: 'a_price', to: { key: 'c:budget', id: 'b_other', text: 'Office rent rises in January', at: t } }], { by: 'person', at: now() }).rep;
  ok('only the person keeps components in step', O.applyRepOps(plan.rep, [{ op: 'link', id: 'a_price', to: { key: 'c:budget', id: 'b_other', text: 'x', at: t } }], { by: 'ai', at: now() }).skipped.length === 1);
  const same = A.acrossOf(linked, 'c:plan', [{ key: 'c:budget', rep: budget.rep }], { ids: ['a_price'] });
  ok('kept in step and unchanged there: for reference', same[0]?.kind === 'linked' && same[0].weight === 1);
  const changedThere = O.applyRepOps(budget.rep, [{ op: 'update', id: 'b_other', set: { text: 'Office rent rises in March' } }], { by: 'person', at: now() }).rep;
  const ch = A.acrossOf(linked, 'c:plan', [{ key: 'c:budget', rep: changedThere }], { ids: ['a_price'] });
  ok('changed there since: said, with its new words', ch[0]?.kind === 'changed-there' && /rises in March/.test(ch[0].why) && ch[0].weight === 3);
  const goneThere = O.applyRepOps(budget.rep, [{ op: 'remove', id: 'b_other' }], { by: 'person', at: now() }).rep;
  ok('gone there: said', A.acrossOf(linked, 'c:plan', [{ key: 'c:budget', rep: goneThere }], { ids: ['a_price'] })[0]?.kind === 'gone-there');
  const otherLinked = O.applyRepOps(budget.rep, [{ op: 'link', id: 'b_other', to: { key: 'c:plan', id: 's_weather', text: 'The weather in September is mild', at: t } }], { by: 'person', at: now() }).rep;
  ok('a component elsewhere kept in step with one here: said on the one here', A.acrossOf(plan.rep, 'c:plan', [{ key: 'c:budget', rep: otherLinked }]).some((f) => f.kind === 'kept-there' && f.here === 's_weather'));
}

console.log('\nonly the person’s own workspaces, through the service');
{
  const U = 'una', V = 'vic';
  const store = X.memoryRepresentationStore({ conversations: [{ id: 'plan', user_id: U }, { id: 'budget', user_id: U }, { id: 'theirs', user_id: V }] });
  await store.write(U, 'c:plan', plan, 0, now());
  await store.write(U, 'c:budget', budget, 0, now());
  await store.write(V, 'c:theirs', budget, 0, now());
  const r = await S.acrossFor(store, U, 'c:plan');
  ok('found across the person’s workspaces', r.ok && r.value.found.some((f) => f.key === 'c:budget' && f.kind === 'wrong-there'), JSON.stringify(r));
  ok('…never anyone else’s', r.ok && !r.value.found.some((f) => f.key === 'c:theirs') && r.value.looked === 1);
  ok('another person cannot ask about this workspace', !(await S.acrossFor(store, V, 'c:plan')).ok);
  ok('a malformed key is refused', !(await S.acrossFor(store, U, 'x:nope')).ok);
  const before = JSON.stringify([...store.rows.values()].map((x) => [x.key, x.version]));
  await S.acrossFor(store, U, 'c:plan', ['p_price']);
  ok('looking changes nothing', JSON.stringify([...store.rows.values()].map((x) => [x.key, x.version])) === before);
  ok('the store lists one person’s rows, newest first', (await store.list(U, 10)).map((x) => x.key).join() === 'c:budget,c:plan');
}

console.log('\nin plain words');
{
  const one = (s) => I.readIntent(s).steps?.[0];
  ok('“Does this contradict anything in my other workspaces?”', one('Does this contradict anything in my other workspaces?')?.command === 'across');
  ok('“Check these against my other workspaces”', one('Check these against my other workspaces')?.command === 'across');
  ok('“Where else do I assume this?”', one('Where else do I assume this?')?.command === 'across');
  const ctx = { key: 'c:plan', rep: plan.rep, layout: { items: {} }, selection: ['r:a_market'], recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 260, h: 100 }), now: t };
  const p = Cmd.interpret('Does this contradict anything in my other workspaces?', ctx);
  ok('…planned as a look across, for the selection, changing nothing', p.kind === 'plan' && p.plan.ui?.[0]?.do === 'across' && p.plan.ui[0].refs.join() === 'r:a_market' && !p.plan.rep);
  ok('the assistant cannot ask for it', !!Cmd.planFromModel({ command: 'across' }, ctx).error);
}

console.log(`\nnew-logos-across: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
