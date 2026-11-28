// test/new-logos-reasoning.test.mjs — reasoning as a living system (lib/new-logos/reasoning.ts, tensions.ts, lenses.ts).
//
// Realistic workspaces — a business strategy with a live model, an interpersonal question, a scientific experiment —
// checked for: which way dependencies run; what a change reaches (exact numbers through the model, "may be affected"
// for everything else); the reconsider marks a batch leaves, and that they never rewrite anything; who may change what
// (the person's decisions and assumptions are theirs); tensions found by rule and suggested, kept open or rejected;
// provenance; the context a selection gives; importance for semantic zoom; and the lenses.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Reason: G, Tensions: T, Lenses: L } = X;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let t = 1_000_000;
const now = () => (t += 1000);
const P = { by: 'person' };
const A = { by: 'ai' };
const apply = (rep, ops, who = P) => O.applyRepOps(rep, ops, { ...who, at: now() });
const item = (rep, id) => rep.items.find((i) => i.id === id);

// ── a business strategy, with a live model ──
console.log('a business strategy');
let biz = X.Rep.EMPTY_REPRESENTATION;
biz = apply(biz, [
  { op: 'add', item: { id: 'g_growth', kind: 'goal', text: 'Reach 1,000 paying customers within a year' } },
  { op: 'add', item: { id: 'a_market', kind: 'assumption', text: 'Our target market is university students' } },
  { op: 'add', item: { id: 'a_price', kind: 'assumption', text: 'Students will pay £6 a month' } },
  { op: 'add', item: { id: 's_dist', kind: 'statement', text: 'Sell through campus ambassadors', basis: 'interpretation', role: 'point' } },
  { op: 'add', item: { id: 'p_price', kind: 'variable', name: 'price', value: 6, min: 0, max: 30, text: 'Price' } },
  { op: 'add', item: { id: 'p_customers', kind: 'variable', name: 'customers', value: 500, min: 0, max: 5000, text: 'Customers' } },
  { op: 'add', item: { id: 'p_revenue', kind: 'equation', expr: 'revenue = price * customers * 12', text: 'Annual revenue' } },
  { op: 'add', item: { id: 'm_revenue', kind: 'metric', text: 'Revenue in year one', expr: 'revenue', unit: '£' } },
  { op: 'add', item: { id: 'd_launch', kind: 'decision', text: 'Launch in September', status: 'made' } },
  { op: 'add', item: { id: 'o_survey', kind: 'observation', text: 'In a survey, 40% of students said they would pay', from: 'person' } },
  { op: 'add', item: { id: 'u_summer', kind: 'unknown', text: 'Do students keep paying over the summer?' } },
  { op: 'add', item: { id: 'c_seasonal', kind: 'caveat', text: 'Term-time demand may drop in summer', weight: 'important' } },
  { op: 'relate', from: 'a_price', to: 'a_market', kind: 'depends_on' },
  { op: 'relate', from: 's_dist', to: 'a_market', kind: 'depends_on' },
  { op: 'relate', from: 'd_launch', to: 's_dist', kind: 'depends_on' },
  { op: 'relate', from: 'd_launch', to: 'm_revenue', kind: 'depends_on' },
  { op: 'relate', from: 'o_survey', to: 'a_price', kind: 'supports' },
  { op: 'relate', from: 'u_summer', to: 'a_price', kind: 'about' },
]).rep;
ok('the workspace is built: a goal, assumptions, a decision made by the person, a live model', biz.items.length === 12 && item(biz, 'd_launch').status === 'made' && item(biz, 'a_market').status === 'held', biz.items.map((i) => i.id).join(','));

const g = G.graphOf(biz);
const has = (from, to, flow) => g.edges.some((e) => e.from === from && e.to === to && e.flow === flow);
ok('“depends on” runs from what is depended on: the market reaches the price assumption and the distribution', has('a_market', 'a_price', 'semantic') && has('a_market', 's_dist', 'semantic'));
ok('evidence runs to what it supports; an open question to what it is about', has('o_survey', 'a_price', 'evidential') && has('u_summer', 'a_price', 'evidential'));
ok('the model’s own references are computational: variables → equation → measure', has('p_price', 'p_revenue', 'computational') && has('p_customers', 'p_revenue', 'computational') && has('p_revenue', 'm_revenue', 'computational'));

// impact of changing the target market
const im = G.impactOf(biz, ['a_market']);
ok('changing the target market reaches the price assumption and the distribution directly', eq([...im.direct].sort(), ['a_price', 's_dist']), im.direct);
ok('…and the launch decision further on', im.indirect.includes('d_launch'), im.indirect);
ok('…named by kind: an assumption, a decision, a conclusion', im.assumptions.includes('a_price') && im.decisions.includes('d_launch') && im.conclusions.includes('s_dist'));
ok('…as what MAY be affected, never as what will happen', im.certainty.a_price === 'may change' && im.certainty.d_launch === 'may change');
ok('…the open question about the price comes up again; the goal and the model are not reached', im.questions.includes('u_summer') && im.unaffected.includes('g_growth') && im.unaffected.includes('p_price'));

// impact of a price change, with the numbers worked out both ways
const ip = G.impactOf(biz, ['p_price'], { values: { price: 8 } });
const revNum = ip.numbers.find((n) => n.id === 'p_revenue');
ok('raising the price to £8: revenue recalculated exactly, before and after, nothing saved', revNum && revNum.before === 36000 && revNum.after === 48000 && G.numbersOf(biz).p_revenue === 36000, JSON.stringify(ip.numbers));
ok('…the measure is computed; the decision resting on it may be affected', ip.certainty.m_revenue === 'computed' && ip.certainty.d_launch === 'may change' && ip.direct.includes('p_revenue'));

// reconsider marks
console.log('\nreconsider marks');
const r1 = apply(biz, [{ op: 'update', id: 'a_market', set: { text: 'Our target market is early-stage startups' } }]);
ok('the person changes the target market: what rests on it directly is marked to reconsider', item(r1.rep, 'a_price').review?.flow === 'semantic' && eq(item(r1.rep, 'a_price').review.from, ['a_market']) && !!item(r1.rep, 's_dist').review);
ok('…nothing is rewritten: the words and standings of what is marked are as they were', item(r1.rep, 'a_price').text === item(biz, 'a_price').text && item(r1.rep, 'a_price').status === 'held');
ok('…the launch (further on) is not marked yet: it is reached when what it rests on is revised', !item(r1.rep, 'd_launch').review);
ok('…the changed assumption itself is not marked', !item(r1.rep, 'a_market').review);
const rec1 = O.commit({ rep: biz, log: [] }, [{ op: 'update', id: 'a_market', set: { text: 'Our target market is early-stage startups' } }], { by: 'person', at: now() });
const und1 = O.revertTo(rec1.record, rec1.entry.id, 'person', now());
ok('…the marks are the batch’s: undoing it takes them away with the change', !item(und1.record.rep, 'a_price').review && !item(und1.record.rep, 's_dist').review && item(und1.record.rep, 'a_market').text === item(biz, 'a_market').text);

const r2 = apply(r1.rep, [{ op: 'update', id: 's_dist', set: { text: 'Sell through startup accelerators' } }]);
ok('revising the distribution clears its own mark and marks the launch that rests on it', !item(r2.rep, 's_dist').review && item(r2.rep, 'd_launch').review?.from.includes('s_dist'));
const r3 = apply(r2.rep, [{ op: 'reviewed', id: 'a_price' }]);
ok('“still holds”: the person clears a mark, and nothing further is marked by it', !item(r3.rep, 'a_price').review && eq(r3.rep.items.filter((i) => i.review).map((i) => i.id), ['d_launch']));

const r4 = apply(biz, [{ op: 'model', ops: [{ op: 'var.set', name: 'price', value: 9 }] }]);
ok('a new price: the decision resting on the revenue it feeds is marked, through the calculation', item(r4.rep, 'd_launch').review?.flow === 'computational', JSON.stringify(item(r4.rep, 'd_launch').review));
ok('…and the model itself recalculated (nothing to judge there)', G.numbersOf(r4.rep).p_revenue === 54000 && !item(r4.rep, 'p_revenue').review);

const r5 = apply(biz, [{ op: 'update', id: 'a_market', set: { text: 'Our target market is retirees' } }], A);
ok('the assistant’s batch marks only what the person made', true);
// (the person made everything above: check an assistant-made item is left alone)
let mixed = apply(biz, [{ op: 'add', item: { id: 'h_ai', kind: 'hypothesis', text: 'Word of mouth will drive growth' } }], A).rep;
mixed = apply(mixed, [{ op: 'relate', from: 'h_ai', to: 'a_market', kind: 'depends_on' }], P).rep;
const r6 = apply(mixed, [{ op: 'add', item: { id: 'o_new', kind: 'observation', text: 'Startups churn quickly', from: 'record' } }, { op: 'relate', from: 'o_new', to: 'h_ai', kind: 'contradicts' }], A);
ok('…an assistant item reached by the assistant’s own change is not marked (it revises its own in its turn)', !item(r6.rep, 'h_ai').review);
const r7 = apply(mixed, [{ op: 'add', item: { id: 'o_mine', kind: 'observation', text: 'Two startups said they would pay £20' } }, { op: 'relate', from: 'o_mine', to: 'a_price', kind: 'supports' }], P);
ok('new evidence from the person: the claim it bears on is marked for its evidence', item(r7.rep, 'a_price').review?.flow === 'evidential' && item(r7.rep, 'a_price').status === 'held');
ok('r5 (the assistant rewording the person’s assumption) is refused', r5.skipped.length === 1 && item(r5.rep, 'a_market').text === item(biz, 'a_market').text);

// who may change what
console.log('\nwho may change what');
const ai1 = apply(biz, [{ op: 'status', id: 'd_launch', status: 'reversed' }], A);
ok('the assistant cannot reverse the person’s decision', ai1.skipped.length === 1 && item(ai1.rep, 'd_launch').status === 'made');
const ai2 = apply(biz, [{ op: 'add', item: { id: 'd_ai', kind: 'decision', text: 'Offer a student discount', status: 'made' } }], A);
ok('a decision the assistant adds is only proposed', item(ai2.rep, 'd_ai').status === 'proposed');
const ai3 = apply(biz, [{ op: 'status', id: 'a_price', status: 'wrong' }], A);
ok('the assistant cannot mark the person’s assumption wrong', ai3.skipped.length === 1 && item(ai3.rep, 'a_price').status === 'held');
const p1 = apply(biz, [{ op: 'status', id: 'a_price', status: 'questioned', because: 'the survey was small' }]);
ok('the person questions their own assumption, and what rests on it is not rewritten', item(p1.rep, 'a_price').status === 'questioned' && item(p1.rep, 'a_price').was?.length === 1);
const asA = apply(r1.rep, [{ op: 'assess', id: 'a_price', verdict: 'doubtful', note: 'Startups pay more than students' }], A);
ok('the assistant assesses a marked item: a suggestion beside it, the item unchanged and still marked', item(asA.rep, 'a_price').review?.verdict === 'doubtful' && item(asA.rep, 'a_price').text === item(biz, 'a_price').text);
ok('…but not an item no change has reached', apply(biz, [{ op: 'assess', id: 'a_price', verdict: 'fails' }], A).skipped.length === 1);
ok('only the person says it still holds', apply(r1.rep, [{ op: 'reviewed', id: 'a_price' }], A).skipped.length === 1);

// tensions
console.log('\ntensions');
let ten = apply(biz, [
  { op: 'add', item: { id: 'a_premium', kind: 'assumption', text: 'We will position as a premium product' } },
  { op: 'relate', from: 'a_premium', to: 'a_price', kind: 'contradicts' },
  { op: 'add', item: { id: 'd_ads', kind: 'decision', text: 'Spend the budget on paid ads', status: 'proposed' } },
  { op: 'relate', from: 'd_ads', to: 'g_growth', kind: 'contradicts' },
  { op: 'add', item: { id: 'm_price', kind: 'metric', text: 'Price', value: '£8' } },
]).rep;
const ts = T.tensionsOf(ten);
ok('two held assumptions that go against each other are a tension, said by the person', ts.some((x) => x.kind === 'contradiction' && x.found === 'person' && [x.a, x.b].sort().join() === 'a_premium,a_price'));
ok('a decision against a goal is called that', ts.some((x) => x.kind === 'against-goal' && x.weight === 3));
ok('two figures for one quantity (a price of 6 and a price of £8) are found by rule', ts.some((x) => x.kind === 'inconsistent-values' && x.found === 'rule'), JSON.stringify(ts.map((x) => x.key)));
const fallen = apply(ten, [{ op: 'status', id: 'a_market', status: 'wrong' }]).rep;
ok('an assumption marked wrong: what still rests on it is found in tension with it', T.tensionsOf(fallen).some((x) => x.kind === 'rests-on-fallen' && x.a === 'a_price' && x.b === 'a_market'));
const kept = apply(ten, [{ op: 'tension', from: 'a_price', to: 'a_premium', keep: true }]).rep;
ok('the person keeps a tension open: it stays, marked as kept', T.tensionsOf(kept).find((x) => x.kind === 'contradiction')?.kept === true);
let sug = apply(biz, [{ op: 'relate', from: 's_dist', to: 'a_price', kind: 'contradicts', why: 'Ambassadors expect commission the price cannot cover' }], A).rep;
ok('a contradiction the assistant suggests is not established, with its reason, and said to be its suggestion', (() => { const x = T.tensionsOf(sug).find((y) => y.kind === 'contradiction'); return x && x.found === 'assistant' && x.why?.startsWith('Ambassadors') && sug.relations.find((r) => r.kind === 'contradicts').status === 'unverified'; })());
sug = apply(sug, [{ op: 'reject', from: 's_dist', to: 'a_price', kind: 'contradicts' }]).rep;
ok('rejected: the suggestion goes', !sug.relations.some((r) => r.kind === 'contradicts') && sug.rejected?.length === 1);
const again = apply(sug, [{ op: 'relate', from: 's_dist', to: 'a_price', kind: 'contradicts' }], A);
ok('…and the assistant cannot suggest it again', again.skipped[0]?.why.includes('rejected') && !again.rep.relations.some((r) => r.kind === 'contradicts'));
ok('…the person still can, if they come to think so', apply(sug, [{ op: 'relate', from: 's_dist', to: 'a_price', kind: 'contradicts' }]).rep.relations.some((r) => r.kind === 'contradicts'));
ok('rejecting is the person’s only', apply(biz, [{ op: 'reject', from: 'a', to: 'b' }], A).skipped.length === 1);

// an interpersonal question: evidence against competing possibilities, no invented certainty
console.log('\nan interpersonal question');
let ip2 = apply(X.Rep.EMPTY_REPRESENTATION, [
  { op: 'add', item: { id: 'q_main', kind: 'question', text: 'Why did she cheat on her boyfriend?' } },
  { op: 'add', item: { id: 'h_unhappy', kind: 'hypothesis', text: 'Unhappy in that relationship', status: 'open' } },
  { op: 'add', item: { id: 'h_attraction', kind: 'hypothesis', text: 'Attraction to you', status: 'open' } },
], A).rep;
const ipAdd = apply(ip2, [
  { op: 'add', item: { id: 'o_said', kind: 'observation', text: 'She told me she had been unhappy for months' } },
  { op: 'relate', from: 'o_said', to: 'h_unhappy', kind: 'supports' },
]);
ok('the person adds evidence for one possibility: nothing is ruled in or out by itself', item(ipAdd.rep, 'h_unhappy').status === 'open' && item(ipAdd.rep, 'h_attraction').status === 'open');
ok('…the possibility is the assistant’s, reached by the person’s evidence: marked to reassess for its evidence', item(ipAdd.rep, 'h_unhappy').review?.flow === 'evidential' && !item(ipAdd.rep, 'h_attraction').review);
const evView = L.lensOf(ipAdd.rep, 'evidence');
ok('the evidence lens: what supports each possibility, in counts — not percentages', evView.badges.h_unhappy === '1 for' && !Object.values(evView.badges).some((b) => /%/.test(b)));

// a scientific experiment: an assumption changed reaches hypotheses and conclusions
console.log('\na scientific experiment');
let sci = apply(X.Rep.EMPTY_REPRESENTATION, [
  { op: 'add', item: { id: 'a_temp', kind: 'assumption', text: 'Samples were kept at 4°C throughout' } },
  { op: 'add', item: { id: 'h_enzyme', kind: 'hypothesis', text: 'The mutation lowers enzyme activity', status: 'stronger' } },
  { op: 'add', item: { id: 's_concl', kind: 'statement', text: 'The mutation explains the weaker phenotype', basis: 'derived', role: 'answer' } },
  { op: 'add', item: { id: 'o_assay', kind: 'observation', text: 'Assay activity fell by half in mutants', from: 'record' } },
  { op: 'relate', from: 'h_enzyme', to: 'a_temp', kind: 'depends_on' },
  { op: 'relate', from: 's_concl', to: 'h_enzyme', kind: 'derives' },
  { op: 'relate', from: 'o_assay', to: 'h_enzyme', kind: 'supports' },
]).rep;
const sciImp = G.impactOf(sci, ['a_temp']);
ok('the storage assumption reaches the hypothesis directly and the conclusion derived from it', sciImp.direct.includes('h_enzyme') && sciImp.indirect.includes('s_concl') && sciImp.conclusions.includes('s_concl'));
const sciWrong = apply(sci, [{ op: 'status', id: 'a_temp', status: 'wrong', because: 'the freezer failed overnight' }]);
ok('the assumption marked wrong: the hypothesis is marked, and found resting on something wrong', item(sciWrong.rep, 'h_enzyme').review && T.tensionsOf(sciWrong.rep).some((x) => x.kind === 'rests-on-fallen' && x.a === 'h_enzyme'));
const tr = G.traceOf(sciWrong.rep, 's_concl');
ok('tracing the conclusion back: the hypothesis, then its evidence and the assumption under it', tr.foundations.get('h_enzyme')?.depth === 1 && tr.foundations.has('a_temp') && tr.foundations.has('o_assay') && G.layers(tr.foundations).length === 2);
ok('tracing the assumption forward: the hypothesis, then the conclusion', (() => { const f = G.traceOf(sci, 'a_temp'); return f.consequences.get('h_enzyme')?.depth === 1 && f.consequences.get('s_concl')?.depth === 2; })());

// provenance
console.log('\nprovenance and context');
ok('provenance: the person’s, a source’s, a calculation, the assistant’s interpretation', G.originOf(item(biz, 'a_market')) === 'person' && G.originOf({ ...item(sci, 'o_assay'), from: 'source' }) === 'source' && G.originOf(item(biz, 'p_revenue')) === 'calculated' && G.originOf(item(ip2, 'h_unhappy')) === 'assistant');
ok('a worked-out measure is calculated whoever wrote it', G.originOf(item(biz, 'm_revenue')) === 'calculated');
const cx = G.contextOf(biz, ['a_price', 'o_survey', 'u_summer']);
ok('a selection’s context: each component with kind, standing and provenance, how they relate, what lies outside', cx.lines.some((l) => l.startsWith('a_price · assumption (assumption · held) · yours')) && cx.lines.some((l) => l.includes('o_survey supports a_price')) && cx.lines.some((l) => l.includes('a_market')), cx.lines.join(' | '));
ok('…with the model’s numbers for selected model components', G.contextOf(biz, ['p_revenue']).lines[0].includes('= 36000'));

// importance for semantic zoom; connected
const imp = G.importanceOf(sciWrong.rep);
ok('importance is deterministic: the answer and decisions carry the most, a ruled-out possibility the least', G.importanceOf(biz).get('d_launch') === 3 && G.importanceOf(biz).get('g_growth') === 3 && imp.get('s_concl') === 3 && G.importanceOf(apply(sci, [{ op: 'status', id: 'h_enzyme', status: 'ruled_out' }]).rep).get('h_enzyme') <= 2);
ok('…and the same picture always ranks the same way', eq([...G.importanceOf(biz)], [...G.importanceOf(biz)]));
ok('connected: everything joined to the survey, either way', eq([...G.connected(biz, ['o_survey'])].sort(), ['a_market', 'a_price', 'd_launch', 'm_revenue', 'o_survey', 'p_customers', 'p_price', 'p_revenue', 's_dist', 'u_summer'].sort()), [...G.connected(biz, ['o_survey'])].sort().join(','));

// lenses
console.log('\nlenses');
const un = L.lensOf(biz, 'unsupported');
ok('not supported by evidence: the distribution and the market assumption, not the price (the survey supports it)', un.focus.includes('s_dist') && un.focus.includes('a_market') && !un.focus.includes('a_price') && un.badges.s_dist === 'No evidence');
const weak = L.weakestAssumptions(ten);
ok('the weakest assumptions, with why: the market (no evidence, much rests on it) before the price (supported)', weak[0].id === 'a_market' && weak[0].why.includes('no evidence') && weak.findIndex((w) => w.id === 'a_market') < weak.findIndex((w) => w.id === 'a_price'), JSON.stringify(weak));
const risk = L.lensOf(ten, 'risk');
ok('the risks: the important caveat, the tension, the weak assumptions', risk.badges.c_seasonal === 'Important risk' && risk.focus.includes('a_premium') && risk.focus.includes('a_market'));
const unres = L.lensOf(ten, 'unresolved');
ok('what still needs resolving: the open question, the proposed decision, the unresolved tension — most depended on first', unres.focus.includes('u_summer') && unres.badges.d_ads === 'Not decided' && unres.focus.includes('a_premium'));
const fin = L.lensOf(biz, 'financial');
ok('the financial side: the model, the price assumption, and what the numbers reach', fin.focus.includes('p_price') && fin.focus.includes('a_price') && fin.focus.includes('d_launch'));
const dep = L.lensOf(biz, 'dependencies', { target: ['a_market'] });
ok('what depends on the target market: marked as depending on it, and further on', dep.badges.a_price === 'Depends on it' && dep.badges.d_launch === 'Further on' && dep.badges.a_market === 'This');
const dec = L.lensOf(biz, 'decisions');
ok('the decisions and what they rest on', dec.badges.d_launch === 'Decided' && dec.focus.includes('s_dist') && dec.focus.includes('p_price'));
ok('a lens changes nothing: the representation is the same object before and after', (() => { const before = JSON.stringify(biz); for (const l of L.LENSES) L.lensOf(biz, l); return JSON.stringify(biz) === before; })());
ok('every lens says something when nothing matches', L.LENSES.every((l) => L.lensOf(X.Rep.EMPTY_REPRESENTATION, l).empty.length > 5 && L.lensOf(X.Rep.EMPTY_REPRESENTATION, l).focus.length === 0));

// the kinds round-trip
console.log('\nthe new kinds');
const clean = X.Rep.sanitizeRepresentation(JSON.parse(JSON.stringify(r1.rep)));
ok('assumptions, decisions, goals, reconsider marks, kept tensions and rejections survive cleaning', item(clean, 'a_price').review?.from[0] === 'a_market' && item(clean, 'd_launch').status === 'made' && item(clean, 'g_growth').kind === 'goal');
ok('a malformed mark is dropped, not trusted', !X.Rep.sanitizeItem({ id: 'a_x', kind: 'assumption', text: 'x', review: { from: ['<script>'] } }).review);
ok('the assistant is told what is marked and what was rejected', X.Rep.briefOf(r1.rep).includes('RECONSIDER: semantic change in a_market') && X.Rep.briefOf(sug).includes('REJECTED BY THE PERSON'));
ok('a decision made is said in the record of a turn', X.Rep.recordOf(biz, { added: ['d_launch'], revised: [], removed: [], related: 0, unrelated: 0 }).includes('Launch in September (made)'));

console.log(`\nnew-logos-reasoning: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
