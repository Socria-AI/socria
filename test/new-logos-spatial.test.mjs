// test/new-logos-spatial.test.mjs — spatial reasoning through the one operation engine (lib/new-logos/engine).
//
// Every capability reachable in plain English and run as a validated plan: lenses ("show me the risks"), tracing
// ("trace this conclusion back to its evidence"), impact before a change ("what happens if we raise the price to £8"),
// selecting by structure ("select everything that depends on the market"), contradictions (those in the picture shown,
// the intelligence layer asked for more, with the selection), reconsidering ("it still holds", "check whether these
// still hold"), keeping or rejecting tensions. A question naming nothing here goes to the intelligence layer.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Cmd, Intent: I, Canvas: C } = X;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NOW = 1_800_000_000_000;

// ── reading plain English ──
console.log('reading plain English');
const read = (t) => {
  const r = I.readIntent(t);
  return r.kind === 'steps' ? r.steps : r.kind;
};
const one = (t) => {
  const r = read(t);
  return Array.isArray(r) ? r[0] : { command: r };
};
const cases = [
  ['Show me the risks', 'lens', { lens: 'risk' }],
  ['Highlight everything that isn’t supported by evidence', 'lens', { lens: 'unsupported' }],
  ["highlight everything that isn't supported by evidence", 'lens', { lens: 'unsupported' }],
  ['Find the weakest assumptions', 'lens', { lens: 'weakest' }],
  ['Show me what still needs to be resolved', 'lens', { lens: 'unresolved' }],
  ['Highlight the most important unresolved questions', 'lens', { lens: 'unresolved' }],
  ['show me the evidence', 'lens', { lens: 'evidence' }],
  ['show the financial implications', 'lens', { lens: 'financial' }],
  ['Show what depends on this decision', 'lens', { lens: 'dependencies', target: 'this decision' }],
  ['Find contradictions in this area', 'contradictions', { targets: 'this area' }],
  ['Find contradictions between these', 'contradictions', { targets: 'these' }],
  ['Trace this conclusion back to its evidence', 'trace', { target: 'this conclusion' }],
  ['Where does the revenue figure come from?', 'trace', { target: 'the revenue figure' }],
  ['What happens if we increase our subscription price?', 'impact', { target: 'subscription price', how: 'increase' }],
  ['what happens if we raise the price to 8', 'impact', { target: 'price', how: 'raise', amount: 8, by: false }],
  ['what would happen if we cut the price by 10%', 'impact', { target: 'price', how: 'cut', amount: 10, by: true, unit: '%' }],
  ['What if the price were 40?', 'impact', { target: 'price', how: 'set', amount: 40 }],
  ['Show me what would change', 'impact', { target: 'this' }],
  ['select everything connected to this', 'select-connected', { target: 'this' }],
  ['select everything that depends on the target market', 'select-downstream', { target: 'the target market' }],
  ['It still holds', 'reviewed', {}],
  ['Check whether these still hold', 'assess', { targets: 'these' }],
  ['keep this tension open', 'keep-tension', {}],
  ["that's not a contradiction", 'reject-suggestion', {}],
  ['clear the lens', 'lens', { clear: true }],
];
for (const [t, command, args] of cases) {
  const s = one(t);
  const fits = s.command === command && Object.entries(args).every(([k, v]) => s.args?.[k] === v);
  ok(`“${t}” → ${command}`, fits, JSON.stringify(s));
}
ok('a plain question stays a question', read('What is the capital of Australia?') === 'question' && read('What happens if she leaves him?') === 'question');
ok('“show me the plot” still brings the plot into view', one('show me the plot').command === 'focus');

// ── a workspace to act on: a business strategy with a live model ──
let rec = O.commit(O.EMPTY_RECORD, [
  { op: 'add', item: { id: 'g_growth', kind: 'goal', text: 'Reach 1,000 paying customers within a year' } },
  { op: 'add', item: { id: 'a_market', kind: 'assumption', text: 'Our target market is university students' } },
  { op: 'add', item: { id: 'a_price', kind: 'assumption', text: 'Students will pay £6 a month' } },
  { op: 'add', item: { id: 's_dist', kind: 'statement', text: 'Sell through campus ambassadors', basis: 'interpretation', role: 'point' } },
  { op: 'add', item: { id: 'p_price', kind: 'variable', name: 'price', value: 6, min: 0, max: 30, text: 'Subscription price' } },
  { op: 'add', item: { id: 'p_customers', kind: 'variable', name: 'customers', value: 500, min: 0, max: 5000, text: 'Customers' } },
  { op: 'add', item: { id: 'p_revenue', kind: 'equation', expr: 'revenue = price * customers * 12', text: 'Annual revenue' } },
  { op: 'add', item: { id: 'd_launch', kind: 'decision', text: 'Launch in September', status: 'made' } },
  { op: 'add', item: { id: 'o_survey', kind: 'observation', text: 'In a survey, 40% of students said they would pay' } },
  { op: 'add', item: { id: 'c_summer', kind: 'caveat', text: 'Demand may drop over the summer', weight: 'important' } },
  { op: 'add', item: { id: 'a_premium', kind: 'assumption', text: 'We position as a premium product' } },
  { op: 'relate', from: 'a_price', to: 'a_market', kind: 'depends_on' },
  { op: 'relate', from: 's_dist', to: 'a_market', kind: 'depends_on' },
  { op: 'relate', from: 'd_launch', to: 's_dist', kind: 'depends_on' },
  { op: 'relate', from: 'd_launch', to: 'p_revenue', kind: 'depends_on' },
  { op: 'relate', from: 'o_survey', to: 'a_price', kind: 'supports' },
  { op: 'relate', from: 'a_premium', to: 'a_price', kind: 'contradicts' },
], { by: 'person', at: NOW - 86_400_000 }).record;
const layout0 = C.sanitizeLayout({ items: Object.fromEntries(rec.rep.items.map((it, k) => [`r:${it.id}`, { x: (k % 4) * 320, y: Math.floor(k / 4) * 200 }])), view: { x: 0, y: 0, k: 1 } });
const ctx = (over = {}) => ({ key: 'c:lg_test', rep: rec.rep, layout: layout0, selection: [], recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 260, h: 100 }), now: NOW, ...over });
const plan = (t, over) => Cmd.interpret(t, ctx(over));
const em = (p) => p.kind === 'plan' ? p.plan.ui?.find((u) => u.do === 'emphasis')?.e : undefined;

console.log('\nlenses, as plans');
{
  const p = plan('Show me the risks');
  const e = em(p);
  ok('the risks: brought forward with words on each — the important caveat, the tension, the weak assumption', e?.kind === 'lens' && e.badges['r:c_summer'] === 'Important risk' && e.tiers['r:a_premium'] && e.tiers['r:a_market'], JSON.stringify(e?.badges));
  ok('…nothing changed: a lens is presentation only', !p.plan.rep && !p.plan.layout && !p.plan.nodes);
  const u = em(plan('highlight everything that isn’t supported by evidence'));
  ok('what is not supported by evidence: the market and the distribution, not the price the survey supports', u.badges['r:a_market'] === 'No evidence' && u.badges['r:s_dist'] === 'No evidence' && !u.tiers['r:a_price']);
  const d = em(plan('show what depends on this decision', { selection: ['r:d_launch'] }));
  ok('what depends on this decision (selected): the decision, what it rests on', d.tiers['r:d_launch'] === 'target' && d.badges['r:s_dist'] === 'It rests on this');
  const none = plan('show me the decisions', { rep: O.EMPTY_RECORD.rep });
  ok('a lens with nothing to show says so', none.kind === 'plan' && /no decisions/i.test(none.plan.label));
  const clr = plan('clear the lens');
  ok('clearing takes the emphasis (and any filter) away', clr.kind === 'plan' && clr.plan.ui.some((u) => u.do === 'emphasis' && u.e === null));
}

console.log('\ntracing');
{
  const p = plan('trace this back to its evidence', { selection: ['r:a_price'] });
  const e = em(p);
  ok('trace: the price assumption, what it rests on (up), what rests on it (down), with provenance', e.kind === 'trace' && e.tiers['r:a_price'] === 'target' && e.tiers['r:a_market'] === 'up' && e.tiers['r:o_survey'] === 'up' && /Yours/.test(e.badges['r:o_survey']), JSON.stringify(e.badges));
  ok('…the path’s relations are drawn strongly', e.path.includes('a_price>depends_on>a_market') && e.path.includes('o_survey>supports>a_price'));
  ok('…and the inspector opens at where it comes from', p.plan.ui.some((u) => u.do === 'inspect' && u.section === 'provenance'));
  const named = plan('where does the subscription price come from');
  ok('a component named in words is traced too', named.kind === 'plan' && em(named).tiers['r:p_price'] === 'target');
  ok('where something unknown here comes from is a question for the intelligence layer', plan('where does inflation come from?').kind === 'question');
}

console.log('\nimpact, before a change');
{
  const p = plan('what happens if we raise the price to 8');
  const e = em(p);
  ok('raising the price to £8: a preview, worked out exactly, nothing saved', e.kind === 'impact' && eq(e.preview, { price: 8 }) && e.badges['r:p_revenue'] === '36,000 → 48,000' && !p.plan.rep, JSON.stringify(e.badges));
  ok('…the decision resting on revenue: may be affected, not "will"', /may be affected/i.test(e.badges['r:d_launch']) && e.tiers['r:d_launch']);
  ok('…the change can be made for real from the preview: the same set command', eq(e.commit, { command: 'set', args: { target: 'r:p_price', value: 8 } }));
  ok('…said in a sentence', /If subscription price were 8 instead of 6/.test(p.plan.label) && /Annual revenue 36,000 → 48,000/.test(p.plan.label), p.plan.label);
  const pct = em(plan('what would happen if we cut the price by 50%'));
  ok('by a percentage', eq(pct.preview, { price: 3 }));
  const inc = em(plan('What happens if we increase our subscription price?'));
  ok('no amount: 10% more, said to be an example', eq(inc.preview, { price: 6.6 }) && /for example/.test(inc.label));
  const m = em(plan('what would change if we changed the target market'));
  ok('a qualitative change: direct and further consequences, an assumption and a decision that may be affected', m.tiers['r:a_price'] === 'strong' && m.tiers['r:s_dist'] === 'strong' && m.tiers['r:d_launch'] === 'medium' && !m.preview);
  ok('…unrelated components are left out (they recede on the canvas)', !m.tiers['r:g_growth'] && !m.tiers['r:p_customers']);
  ok('a question about changing what is not here goes to the intelligence layer', plan('what happens if we change our hiring plan?').kind === 'question');
  ok('the next value: to, by, percentages, doubling, halving', Cmd.nextValue(10, { how: 'double' }).value === 20 && Cmd.nextValue(10, { how: 'halve' }).value === 5 && Cmd.nextValue(10, { how: 'raise', amount: 2, by: true }).value === 12 && Cmd.nextValue(10, { how: 'lower', amount: 20, by: true, unit: '%' }).value === 8 && Cmd.nextValue(10, { how: 'set', amount: 3, unit: 'k' }).value === 3000);
}

console.log('\nselecting by structure');
{
  const down = plan('select everything that depends on the target market');
  ok('everything that depends on the target market: the price assumption, the distribution, the launch', down.kind === 'plan' && eq(down.plan.ui[0].refs.sort(), ['r:a_price', 'r:d_launch', 'r:s_dist'].sort()), JSON.stringify(down.plan?.ui));
  const up = plan('select everything this rests on', { selection: ['r:d_launch'] });
  ok('what the launch rests on, further back too', up.kind === 'plan' && ['r:s_dist', 'r:a_market', 'r:p_revenue', 'r:p_price'].every((r) => up.plan.ui[0].refs.includes(r)), JSON.stringify(up));
  const conn = plan('select everything connected to this', { selection: ['r:o_survey'] });
  ok('everything connected to the survey', conn.kind === 'plan' && conn.plan.ui[0].refs.includes('r:a_premium') && conn.plan.ui[0].refs.includes('r:d_launch'));
  ok('…and these are offered for a selection (the action bar and context menu draw from the same registry)', Cmd.offered(ctx({ selection: ['r:a_market'] })).some((c) => c.id === 'select-downstream') && Cmd.offered(ctx({ selection: ['r:a_market'] })).some((c) => c.id === 'trace'));
}

console.log('\ntensions and reconsidering');
{
  const p = plan('find contradictions between these', { selection: ['r:a_price', 'r:a_premium', 'r:s_dist'] });
  ok('the tension already in the picture is shown at once', em(p)?.tiers['r:a_premium'] === 'strong');
  ok('…and the intelligence layer is asked for more, about exactly the selection, not resolving anything', p.plan.ask.task === 'contradictions' && eq(p.plan.ask.refs, ['r:a_price', 'r:a_premium', 'r:s_dist']) && /Do not resolve them/.test(p.plan.ask.text));
  const area = plan('find contradictions in this area', { selection: ['r:a_price', 'r:a_premium'] });
  ok('“this area” is what is selected', eq(area.plan.ask.refs, ['r:a_price', 'r:a_premium']));
  const kept = plan('keep this tension open', { selection: ['r:a_premium'] });
  ok('keeping a tension open is a change of its own (undoable)', kept.kind === 'plan' && eq(kept.plan.rep, [{ op: 'tension', from: 'a_premium', to: 'a_price', keep: true }]));
  ok('rejecting needs a suggestion of the assistant’s (the person’s own contradiction is theirs)', plan("that's not a contradiction", { selection: ['r:a_premium'] }).kind === 'unclear');
  const marked = O.applyRepOps(rec.rep, [{ op: 'update', id: 'a_market', set: { text: 'Our target market is early-stage startups' } }], { by: 'person', at: NOW });
  const still = plan('it still holds', { rep: marked.rep, selection: ['r:a_price'] });
  ok('“it still holds”: the mark comes off, as a change', still.kind === 'plan' && eq(still.plan.rep, [{ op: 'reviewed', id: 'a_price' }]));
  const ass = plan('check whether these still hold', { rep: marked.rep, selection: ['r:a_price', 'r:s_dist'] });
  ok('“check whether these still hold”: the assistant is asked to assess, given what changed too', ass.kind === 'plan' && ass.plan.ask.task === 'assess' && ass.plan.ask.refs.includes('r:a_market') && /the person decides/.test(ass.plan.ask.text));
  ok('…with nothing marked, it says so', plan('check whether these still hold', { selection: ['r:a_price'] }).kind === 'unclear' || plan('check whether these still hold', { selection: ['r:a_price'] }).kind === 'question');
  ok('“still holds” is offered on a marked component', Cmd.offered(ctx({ rep: marked.rep, selection: ['r:a_price'] }))[0]?.id === 'reviewed');
}

console.log('\nthe assistant uses the same commands');
{
  const p = Cmd.planFromModel({ command: 'lens', lens: 'risk' }, ctx());
  ok('a lens the assistant asks for is planned by the same rules', !p.error && p.ui.some((u) => u.do === 'emphasis' && u.e.kind === 'lens'));
  const t = Cmd.planFromModel({ command: 'trace', target: 'r:a_price' }, ctx());
  ok('…a trace too', !t.error && t.ui[0].e.kind === 'trace');
  ok('…and nothing not here', !!Cmd.planFromModel({ command: 'trace', target: 'r:nothing' }, ctx()).error);
}

console.log(`\nnew-logos-spatial: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
