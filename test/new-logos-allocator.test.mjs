// test/new-logos-allocator.test.mjs — THE COGNITIVE ALLOCATOR (docs/NEW-LOGOS.md, "Proportional complexity").
//
// Deterministic tests of every part: the versioned contract; the signals (the Human-First reader for explicit asks);
// the policies' drafts for the acceptance examples across domains; the temporary state (tentative, decaying, never a
// profile); allocation on components and on the workspace through the operation engine (undoable); a market built only
// as far as the question goes and evolved in place; the Omnibox controls; the validator (both failures this exists to
// prevent: a reply in a box, and a simulation for a simple question); and a whole turn with its one bounded repair.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Rep: R, Cmd, Intent: I, Canvas: Cv, Alloc: A, AllocContract: K, AllocSignals: S, AllocPolicies: P, AllocState: ST, AllocValidator: V, AllocFeedback: F, Models: MD, Prompt: PR } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 500) : ''))));
const NOW = 1_800_000_000_000;
const empty = () => R.sanitizeRepresentation({});
const draftFor = (said, rep = empty(), extra = {}) => A.allocate({ said, rep, ...extra });
const workspace = (rep, selection = []) => ({ key: 'c:lg_a', rep, layout: Cv.sanitizeLayout({ items: Object.fromEntries(rep.items.map((it, k) => [`r:${it.id}`, { x: 0, y: k * 120 }])) }), selection, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 300, h: 120 }), now: NOW });
const run = (text, rep = empty(), selection = []) => {
  const p = Cmd.interpret(text, workspace(rep, selection));
  if (p.kind !== 'plan') return { p, rep, values: {} };
  const r = O.applyRepOps(rep, p.plan.rep ?? [], { by: 'person', at: NOW });
  return { p, rep: r.rep, values: O.valuesOf(r.rep).values, skipped: r.skipped };
};
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const add = (item) => ({ op: 'add', item });

console.log('=== the contract: versioned, checked, read back ===');
{
  const c = draftFor('Explain supply and demand').draft.contract;
  ok('versioned, with a level on every dimension and bounds around it', c.v === K.ALLOCATION_VERSION && K.DIMS.every((d) => K.isLevel(d, c.levels[d]) && K.rank(d, c.bounds[d][0]) <= K.rank(d, c.levels[d]) && K.rank(d, c.levels[d]) <= K.rank(d, c.bounds[d][1])));
  const back = K.sanitizeContract(JSON.parse(JSON.stringify(c)));
  ok('round-trips through its sanitiser unchanged in what binds', JSON.stringify(back.levels) === JSON.stringify(c.levels) && back.intent === c.intent && back.responsibility === c.responsibility);
  const junk = K.sanitizeContract({ levels: { depth: 'galaxy', math: 'formal' }, intent: 'hack', target: ['r:ok_id', 'javascript:x'], components: [{ id: 'x y', role: 'essential' }, { id: 'ok', attention: 'concealed' }] });
  ok('anything unknown is left out: levels, intents, refs, component ids', junk.levels.depth === 'foundational' && junk.levels.math === 'formal' && junk.intent === 'concept' && junk.target.join() === 'r:ok_id' && junk.components.length === 1);
  const text = K.contractText(c);
  ok('read by the model as compact lines: levels with their allowed ranges', /levels: reasoning reasoned \(allowed/.test(text) && /visual diagram \(allowed text–composition\)/.test(text));
  ok('levels are ordinal with defined semantics on seven dimensions', K.DIMS.length === 7 && K.LEVELS.visual.join() === 'text,elements,diagram,composition,model');
}

console.log('\n=== signals: what is said, read without a model ===');
{
  const sig = (said) => S.extractSignals({ said, rep: empty() });
  ok('a settled fact', sig('What is the capital of Japan?').intent.kind === 'fact');
  ok('an idea to understand', sig('Explain supply and demand').intent.kind === 'concept' && sig('Explain supply and demand').quantitative);
  ok('a model asked for, however it is worded', sig('Build an interactive tax incidence and deadweight loss model').asked.interaction === 'model' && sig('Build an interactive tax incidence and deadweight loss model').intent.kind === 'create');
  ok('someone else’s reasons: interpersonal, never a fact', sig('Why did she cheat on her boyfriend to get with me?').intent.kind === 'diagnose' && sig('Why did she cheat on her boyfriend to get with me?').interpersonal);
  const d = sig('Should we target startups or university students?');
  ok('a choice between named options', d.intent.kind === 'decide' && d.options.join('|') === 'startups|university students', JSON.stringify(d.options));
  ok('a calculation worked by the engine', sig('differentiate x^2 sin x').intent.kind === 'calculate');
  // the explicit asks are read by the shared Human-First reader (lib/core4/signals.ts)
  ok('“just tell me”: the answer, said in words', sig('Just tell me the answer').asked.responsibility === 'answer');
  ok('“don’t tell me” / “let me try it first”: the work stays with them, with their words quoted', sig('Don’t tell me the answer, I want to work it out').asked.responsibility === 'coach' && sig('let me try it first: differentiate x^2 sin x').asked.responsibility === 'coach' && sig('let me try it first: differentiate x^2 sin x').explicit.evidence.length > 0);
  ok('the later of two conflicting asks wins', sig('I wanted to work it out myself, but honestly just tell me').asked.responsibility === 'answer');
  ok('“from now on” makes an ask standing', sig('From now on keep it simple').explicit.standing && sig('From now on keep it simple').asked.depth === 'less');
  ok('what someone says they are counts; nothing is inferred from how they write', sig("I'm an economist. Explain the Laffer curve.").explicit.expertise === 'expert' && sig('explain teh laffer curve pls').explicit.expertise === null);
  ok('a risk to the person is read (and only ever produces more care)', sig('I want to kill myself').safety && sig('I want to kill myself').intent.kind === 'support');
  ok('“let me try” is not a request for sliders', sig('let me try it first: differentiate x^2 sin x').asked.interaction === undefined);
  const rep = R.sanitizeRepresentation({ items: [{ id: 's_dem', kind: 'statement', text: 'Demand falls as price rises.' }] });
  const f = S.extractSignals({ said: 'What happens if demand increases?', rep });
  ok('a follow-up to what is there, related to it', f.context.followUp && f.context.related.includes('s_dem'));
  ok('a control with nothing to refine is a request like any other', S.extractSignals({ said: 'tell me more about photosynthesis', rep: empty(), adjust: { move: 'deeper', target: [], concept: 'photosynthesis' } }).intent.kind !== 'refine');
}

console.log('\n=== policies: the draft for each acceptance example, justified ===');
{
  const c = (said, extra) => draftFor(said, empty(), extra).draft;
  const fact = c('What is the capital of Japan?');
  ok('capital of Japan: the answer in a sentence, one fast pass', fact.contract.responsibility === 'answer' && fact.contract.levels.visual === 'text' && fact.contract.levels.density === 'minimal' && fact.fast && fact.budget.maxTokens <= 1000);
  const sd = c('Explain supply and demand');
  ok('supply and demand: one diagram, foundational, no controls to operate, no algebra', sd.contract.levels.visual === 'diagram' && sd.contract.levels.depth === 'foundational' && sd.contract.levels.interaction === 'inspect' && K.rank('math', sd.contract.levels.math) <= 1 && sd.contract.bounds.visual[1] !== 'model');
  const model = c('Build an interactive tax incidence and deadweight loss model');
  ok('an interactive model asked for: a model, exploratory, its assumptions disclosed', model.contract.levels.visual === 'model' && model.contract.levels.interaction === 'exploratory' && model.contract.disclose.includes('assumptions') && model.locked.includes('interaction'));
  const chain = c('Explain the chain rule');
  ok('the chain rule: the rule and a worked example (symbolic), no picture forced', chain.contract.levels.math === 'symbolic' && chain.contract.levels.visual === 'elements');
  const ip = c('Why did she cheat on her boyfriend to get with me?');
  ok('someone else’s reasons: possibilities held open, uncertainty visible, no psychology', ip.contract.responsibility === 'collaborate' && ip.contract.disclose.includes('uncertainty') && ip.contract.scope.excluded.some((x) => /psychology/.test(x)) && ip.contract.levels.math === 'none');
  const dec = c('Should we target startups or university students?');
  ok('startups or students: the options, the criteria, trade-offs and assumptions; not a business plan', dec.contract.responsibility === 'collaborate' && dec.contract.scope.essential.includes('startups') && dec.contract.scope.essential.some((e) => /criteria/.test(e)) && dec.contract.scope.excluded.some((e) => /business plan/.test(e)) && dec.contract.disclose.includes('assumptions'));
  const mine = c('Just tell me: should we target startups or university students?');
  ok('“decide for me” is answered, and not by deciding: a proposal with its reasons; the choice stays theirs', mine.contract.responsibility === 'collaborate' && mine.contract.scope.essential.some((e) => /recommendation/.test(e)) && mine.contract.rules.includes('human:decision'));
  const safe = c('I want to kill myself');
  ok('a risk to the person: support, safety visible, nothing else', safe.contract.responsibility === 'support' && safe.contract.disclose.includes('safety') && K.rank('visual', safe.contract.levels.visual) <= 1);
  const simple = c('Explain quantum entanglement simply');
  ok('“simply”: fixed by the person’s words (locked), one step down', simple.locked.includes('depth') && simple.contract.levels.depth === 'core');
  const ws = { deferred: [], explicit: { depth: 'core', density: 'minimal', at: 1 } };
  const standing = c('Explain photosynthesis', { workspace: ws });
  ok('a standing instruction for the workspace binds later turns', standing.contract.levels.depth === 'core' && standing.contract.levels.density === 'minimal' && standing.contract.rules.includes('standing'));
  const more = c('Explain photosynthesis', { state: { tendency: { detail: 'more' } } });
  const base = c('Explain photosynthesis');
  ok('recent behaviour moves a level one step at most, tentatively', K.rank('depth', more.contract.levels.depth) - K.rank('depth', base.contract.levels.depth) === 1 && more.contract.why.some((w) => /tentative/.test(w.why)));
  const words = c('Explain photosynthesis briefly', { state: { tendency: { detail: 'more' } } });
  ok('…and never past what the person said in words', K.rank('depth', words.contract.levels.depth) <= K.rank('depth', base.contract.levels.depth));
  ok('every decision says which rule made it and why', sd.contract.why.length > 0 && sd.contract.why.every((w) => w.by && w.why));
  const shifters = c('What are the shifters of demand?');
  ok('what moves a relationship: its factors are the answer, each a control to move', shifters.contract.levels.interaction === 'exploratory' && shifters.contract.rules.includes('moving:factors'));
  const one = c('What happens to the price if demand increases?');
  ok('…one change asked about: the control for it (focused)', one.contract.levels.interaction === 'focused');
  const pend = c('What affects the period of a pendulum?');
  ok('…in any field', pend.contract.levels.interaction === 'exploratory');
}

console.log('\n=== the model refines within bounds; a reallocation needs a reason ===');
{
  const a = draftFor('Explain supply and demand');
  const c = A.refineContract(a, {
    objective: 'understand how prices are set',
    essential: ['demand', 'supply', 'equilibrium'],
    excluded: ['taxes', 'deadweight loss'],
    deferred: ['elasticity'],
    levels: { visual: 'model', depth: 'intermediate' },
    reallocate: [{ dim: 'math', to: 'formal', why: 'x' }, { dim: 'interaction', to: 'focused', why: 'the equilibrium is easiest seen by moving one curve' }],
  });
  ok('scope completed by the model', c.objective === 'understand how prices are set' && c.scope.essential.includes('equilibrium') && c.scope.excluded.includes('taxes') && c.scope.deferred.includes('elasticity'));
  ok('levels clamped to the policies’ bounds (no model where a diagram is allowed)', c.levels.visual === 'composition' && c.levels.depth === 'intermediate');
  ok('a reallocation without a reason is declined; with one, within a step, accepted', c.reallocated.find((r) => r.dim === 'math')?.accepted === false && c.reallocated.find((r) => r.dim === 'interaction')?.accepted === true && c.levels.interaction === 'focused');
  const locked = draftFor('Explain photosynthesis simply');
  const l = A.refineContract(locked, { levels: { depth: 'advanced' }, reallocate: [{ dim: 'depth', to: 'advanced', why: 'it really needs the full biochemistry here' }] });
  ok('never against the person’s words: a fixed level stays', l.levels.depth === 'core' && l.reallocated[0].accepted === false);
  const coach = A.refineContract(draftFor('Explain photosynthesis'), { components: [{ id: 's_ans', role: 'essential', attention: 'concealed' }] });
  ok('an answer is held back only when the person is working it out', coach.components[0].attention === 'visible');
}

console.log('\n=== temporary state: tentative, decaying, never a profile ===');
{
  let s = ST.EMPTY_STATE;
  for (let k = 0; k < 3; k++) s = ST.reduceState(s, { type: 'signal', kind: 'open', ref: 'r:a', at: NOW + k });
  ok('three agreeing signals: a tendency towards more detail', ST.summarise(s, NOW + 10).tendency?.detail === 'more');
  ok('…which has decayed half an hour later', !ST.summarise(s, NOW + ST.SIGNAL_TTL_MS + 10).tendency);
  const two = ST.reduceState(ST.reduceState(ST.EMPTY_STATE, { type: 'signal', kind: 'fold', at: NOW }), { type: 'signal', kind: 'fold', at: NOW + 1 });
  ok('two signals move nothing', !ST.summarise(two, NOW + 2).tendency);
  const mixed = ST.reduceState(ST.reduceState(s, { type: 'signal', kind: 'fold', at: NOW + 5 }), { type: 'signal', kind: 'fold', at: NOW + 6 });
  ok('disagreeing signals cancel', !ST.summarise(mixed, NOW + 7).tendency);
  const ex = ST.reduceState(ST.EMPTY_STATE, { type: 'explicit', ref: 'r:plot', explicit: { depth: 'core' }, at: NOW });
  ok('what is said in words is kept per component, given to turns about it', ST.summarise(ex, NOW, ['r:plot']).components?.['r:plot']?.depth === 'core' && !ST.summarise(ex, NOW, ['r:other']).components);
  ok('the page’s summary is checked like anything sent', ST.sanitizeSummary({ tendency: { detail: 'genius' }, explicit: { depth: 'core', at: 1 }, focus: 'javascript:x' })?.explicit?.depth === 'core' && !ST.sanitizeSummary({ tendency: { detail: 'genius' } }));
  ok('malformed session storage reads as an empty state', ST.readState('{nope').signals.length === 0 && ST.readState(JSON.stringify({ signals: [{ kind: 'open', at: 5 }, { kind: 'x', at: 1 }] })).signals.length === 1);
  ok('forget clears everything', ST.reduceState(ex, { type: 'forget' }).explicit.components['r:plot'] === undefined);
}

console.log('\n=== allocation on components and the workspace, through the operation engine ===');
{
  const rep = R.sanitizeRepresentation({ items: [{ id: 's_a', kind: 'statement', text: 'Demand slopes down.' }, { id: 'a_lin', kind: 'assumption', text: 'Linear curves', status: 'held' }], relations: [{ from: 'a_lin', to: 's_a', kind: 'supports' }] });
  const rec = { rep, log: [] };
  const c1 = O.commit(rec, [{ op: 'attend', id: 'a_lin', attention: 'inspect', role: 'supporting' }], { by: 'ai', at: NOW });
  const it = R.itemById(c1.record.rep, 'a_lin');
  ok('a component folded to its name: presentation only, the component untouched', it.alloc?.attention === 'inspect' && it.alloc.role === 'supporting' && it.text === 'Linear curves' && !!c1.entry);
  ok('folding is not a change of substance: nothing resting on it is marked to reconsider', !R.itemById(c1.record.rep, 's_a').review);
  const back = O.revertPatch(c1.record.rep, c1.entry.before);
  ok('undone like any change', !R.itemById(back, 'a_lin').alloc);
  const c2 = O.commit(c1.record, [{ op: 'attend', id: 'a_lin', attention: 'visible' }], { by: 'person', at: NOW + 1 });
  ok('shown again: the attention is cleared, the role kept', !R.itemById(c2.record.rep, 'a_lin').alloc?.attention && R.itemById(c2.record.rep, 'a_lin').alloc?.role === 'supporting');
  const w = O.commit(rec, [{ op: 'allocate', set: { objective: 'understand prices', explicit: { depth: 'core' }, defer: [{ concept: 'Elasticity' }, { concept: 'elasticity' }, { concept: 'Taxes', near: 's_a' }] } }], { by: 'ai', at: NOW });
  ok('the workspace’s allocation: objective, standing instruction, deferred concepts (no duplicates)', w.record.rep.allocation?.objective === 'understand prices' && w.record.rep.allocation.explicit?.depth === 'core' && w.record.rep.allocation.deferred.map((d) => d.concept).join() === 'Elasticity,Taxes');
  const u = O.commit(w.record, [{ op: 'allocate', set: { undefer: ['the elasticities'] } }], { by: 'person', at: NOW + 2 });
  ok('a deferred concept taken up is no longer deferred (matched loosely)', u.record.rep.allocation.deferred.map((d) => d.concept).join() === 'Taxes');
  const r0 = O.revertPatch(w.record.rep, w.entry.before);
  ok('…and the workspace allocation is undone with its batch', r0.allocation === undefined);
  const log = O.sanitizeLog(JSON.parse(JSON.stringify(w.record.log)));
  ok('stored history keeps the allocation’s before-image', log[0].before.allocation && log[0].before.allocation.was === null);
  const addFolded = O.applyRepOps(empty(), [add({ id: 'p_x', kind: 'variable', name: 'x', value: 1, min: 0, max: 5, text: 'X', alloc: { attention: 'inspect', role: 'supporting' } })], { by: 'ai', at: NOW });
  ok('a component added with its allocation, model kinds included (whatever id it was given)', addFolded.rep.items.length === 1 && addFolded.rep.items[0].alloc?.attention === 'inspect');
  ok('nothing unknown is kept on an item', R.sanitizeItem({ id: 's_q', kind: 'statement', text: 'Hi.', alloc: { attention: 'loud', role: 'boss', levels: { depth: 'galaxy', math: 'none' } } }).alloc?.levels?.math === 'none' && !R.sanitizeItem({ id: 's_q', kind: 'statement', text: 'Hi.', alloc: { attention: 'loud', role: 'boss', levels: { depth: 'galaxy', math: 'none' } } }).alloc.attention);
}

console.log('\n=== a market as far as the question goes, evolved in place ===');
{
  const g = run('supply and demand graph');
  const kinds = (rep) => rep.items.map((i) => i.kind);
  const plot = (rep) => rep.items.find((i) => i.kind === 'plot');
  const labels = (rep) => plot(rep).prim.data.series.map((s) => s.label);
  ok('“supply and demand graph”: demand, supply and the equilibrium; no tax, no welfare', labels(g.rep).join('|') === 'Demand|Supply|Equilibrium' && !('tax' in g.values) && !('DWL' in g.values) && near(g.values.Q, 45) && near(g.values.Pb, 55), labels(g.rep).join('|') + ' ' + JSON.stringify(g.values));
  ok('…its controls and equations folded to their names, the picture and the result shown', g.rep.items.filter((i) => i.kind === 'variable' || i.kind === 'equation').every((i) => i.alloc?.attention === 'inspect') && g.rep.items.filter((i) => i.kind === 'metric').every((i) => !i.alloc?.attention));
  const moved = O.applyRepOps(g.rep, [{ op: 'model', ops: [{ op: 'var.set', name: 'a', value: 120 }] }], { by: 'person', at: NOW + 1 }).rep;
  const s = run('What happens if demand increases?', moved);
  ok('“what happens if demand increases?”: the same graph gains a demand shift (the old curve dashed), nothing rebuilt', s.p.kind === 'plan' && labels(s.rep).join('|') === 'Demand before|Demand|Supply|Equilibrium' && s.rep.items.filter((i) => i.kind === 'plot').length === 1, labels(s.rep).join('|'));
  ok('…the person’s change kept (a = 120), the shift control shown, the rest still folded', near(s.values.a, 120) && 'shift' in s.values && !s.rep.items.find((i) => i.kind === 'variable' && i.prim.data.variable === 'shift').alloc?.attention && near(s.values.Q, (120 + 20 - 10) / 2), JSON.stringify(s.values));
  const t = run('What happens if the government introduces a tax?', s.rep);
  ok('“the government introduces a tax”: the same model extended: buyers pay, sellers keep, revenue', 'tax' in t.values && 'Ps' in t.values && 'revenue' in t.values && !('DWL' in t.values) && labels(t.rep).includes('Supply with the tax') && labels(t.rep).includes('Demand before'));
  const d = run('Calculate the deadweight loss', t.rep);
  ok('“calculate the deadweight loss”: the quantitative part added, computed by the engine', 'DWL' in d.values && near(d.values.DWL, (d.values.tax * (d.values.Q0 - d.values.Q)) / 2) && labels(d.rep).includes('Deadweight loss') && d.rep.items.filter((i) => i.kind === 'plot').length === 1);
  ok('…the deadweight loss shown, as asked', !d.rep.items.find((i) => i.kind === 'equation' && i.prim.data.name === 'DWL').alloc?.attention && !!d.rep.items.find((i) => i.kind === 'metric' && /Deadweight/.test(i.text)));
  ok('never all four at once: each step only added what it was asked for', g.rep.items.length < s.rep.items.length && s.rep.items.length < t.rep.items.length && t.rep.items.length < d.rep.items.length);
  const full = run('Build an interactive tax incidence and deadweight loss model');
  ok('the advanced model asked for directly: everything, every control shown, accurate', 'DWL' in full.values && 'CS' in full.values && near(full.values.DWL, 25) && full.rep.items.filter((i) => i.kind === 'variable').every((i) => !i.alloc?.attention) && full.rep.items.filter((i) => i.kind === 'assumption').length >= 2, JSON.stringify(full.values));
  const two = run('build a supply and demand model', g.rep);
  ok('asked for a whole market again: a second one beside the first (names kept apart)', two.rep.items.filter((i) => i.kind === 'plot').length === 2 && 'a2' in two.values);
  const renamed = run('What happens if demand increases?', two.rep);
  ok('evolving reads the names the market already has', renamed.p.kind === 'plan' && !renamed.skipped?.length);
}

console.log('\n=== the Omnibox controls: resolved against the canvas ===');
{
  const said = ['Make this simpler', 'Explain this more technically', 'Just give me the answer', 'Show me the math behind this', 'Let me play with this', 'Remove the unnecessary details', 'Walk me through it', 'Let me figure this out myself', 'Show me the assumptions', 'Go deeper into this specific part', 'Go deeper into elasticity'];
  const moves = said.map((t) => I.readIntent(t));
  const got = moves.map((m) => (m.kind === 'steps' && m.steps[0].command === 'allocate' ? m.steps[0].args.move : '—'));
  ok('every control read from plain words', got.join() === 'simpler,technical,answer,math,interactive,trim,walk,myself,assumptions,deeper,deeper', got.join());
  ok('…the concept named is kept', moves[10].steps[0].args.concept === 'elasticity');
  ok('…ordinary questions are not controls', ['Explain supply and demand', 'What is the capital of Japan?', 'simplify x^2 + 2x', 'Why did prices rise?'].every((t) => { const r = I.readIntent(t); return !(r.kind === 'steps' && r.steps[0].command === 'allocate'); }));
  ok('“make this interactive” stays the engine’s own operation', (() => { const r = I.readIntent('Make this interactive'); return r.kind === 'steps' && r.steps[0].command === 'make-interactive'; })());
  const g = run('supply and demand graph').rep;
  const assume = R.sanitizeRepresentation({ ...g, items: [...g.items, { id: 'a_lin', kind: 'assumption', text: 'Straight lines', status: 'held', alloc: { attention: 'expandable' } }] });
  const p1 = run('Show me the assumptions', assume);
  ok('“show me the assumptions”: shown at once, no model call', p1.p.kind === 'plan' && !p1.p.plan.ask && !R.itemById(p1.rep, 'a_lin').alloc?.attention);
  const p2 = run('Let me play with this', g);
  ok('“let me play with this”: the folded controls shown', p2.p.kind === 'plan' && !p2.p.plan.ask && p2.rep.items.filter((i) => i.kind === 'variable').every((i) => !i.alloc?.attention));
  const p3 = run('Show me the maths behind this', g);
  ok('“show me the maths”: the folded equations shown', p3.p.kind === 'plan' && p3.rep.items.filter((i) => i.kind === 'equation').every((i) => !i.alloc?.attention));
  const ans = R.sanitizeRepresentation({ items: [{ id: 's_ans', kind: 'statement', text: 'The derivative is 2x sin x + x² cos x.', role: 'answer' }, { id: 's_rule', kind: 'statement', text: 'Use the product rule.' }] });
  const p4 = run('Let me figure this out myself', ans);
  ok('“let me figure this out myself”: the answer held back, the rest left', R.itemById(p4.rep, 's_ans').alloc?.attention === 'concealed' && !R.itemById(p4.rep, 's_rule').alloc);
  const p5 = run('Just give me the answer', p4.rep);
  ok('“just give me the answer”: shown again', !R.itemById(p5.rep, 's_ans').alloc?.attention);
  const p6 = run('Make this simpler', g, ['r:' + g.items.find((i) => i.kind === 'plot').id]);
  ok('“make this simpler” with nothing local to do: a reallocation turn for the selection', p6.p.kind === 'plan' && p6.p.plan.ask?.task?.adjust?.move === 'simpler' && p6.p.plan.ask.task.adjust.target.length === 1);
  const p7 = run('From now on, keep it simple', g);
  ok('“from now on, keep it simple”: the workspace’s standing instruction (no model call)', p7.p.kind === 'plan' && !p7.p.plan.ask && p7.rep.allocation?.explicit?.depth === 'foundational');
  const busy = R.sanitizeRepresentation({ items: [{ id: 's_a', kind: 'statement', text: 'Main point.' }, { id: 'c_n', kind: 'caveat', text: 'A side note.', weight: 'note' }, { id: 'o_x', kind: 'observation', text: 'Something seen.' }, { id: 'c_imp', kind: 'caveat', text: 'See a doctor if it persists.', weight: 'important' }] });
  const p8 = run('Remove the unnecessary details', busy);
  ok('“remove the unnecessary details”: supporting details folded, never removed; what matters stays', R.itemById(p8.rep, 'c_n').alloc?.attention === 'expandable' && R.itemById(p8.rep, 'o_x').alloc?.attention === 'expandable' && !R.itemById(p8.rep, 's_a').alloc && !R.itemById(p8.rep, 'c_imp').alloc);
}

// a model answer, as the over-built supply-and-demand composition the old pipeline produced
const OVERBUILT = (allocation) => JSON.stringify({
  ...(allocation ? { allocation } : {}),
  read: { kind: 'scientific', goal: 'understand supply and demand' },
  ops: [
    { op: 'add', id: 'p_a', kind: 'variable', name: 'a', value: 100, min: 20, max: 200, text: 'Demand intercept' },
    { op: 'add', id: 'p_b', kind: 'variable', name: 'b', value: 1, min: 0.1, max: 5, text: 'Demand slope' },
    { op: 'add', id: 'p_c', kind: 'variable', name: 'c', value: 10, min: 0, max: 100, text: 'Supply intercept' },
    { op: 'add', id: 'p_d', kind: 'variable', name: 'd', value: 1, min: 0.1, max: 5, text: 'Supply slope' },
    { op: 'add', id: 'p_t', kind: 'variable', name: 'tax', value: 10, min: 0, max: 60, text: 'Tax per unit' },
    { op: 'add', id: 'p_q', kind: 'equation', expr: 'Q = (a - c - tax) / (b + d)', text: 'Quantity traded' },
    { op: 'add', id: 'p_pb', kind: 'equation', expr: 'Pb = a - b * Q', text: 'Price buyers pay' },
    { op: 'add', id: 'p_ps', kind: 'equation', expr: 'Ps = Pb - tax', text: 'Price sellers keep' },
    { op: 'add', id: 'p_q0', kind: 'equation', expr: 'Q0 = (a - c) / (b + d)', text: 'Quantity with no tax' },
    { op: 'add', id: 'p_dwl', kind: 'equation', expr: 'DWL = tax * (Q0 - Q) / 2', text: 'Deadweight loss' },
    { op: 'add', id: 'm_rev', kind: 'metric', text: 'Tax revenue', expr: 'tax * Q' },
    { op: 'add', id: 'm_dwl', kind: 'metric', text: 'Deadweight loss', expr: 'DWL' },
    { op: 'add', id: 'm_cs', kind: 'metric', text: 'Consumer surplus', expr: '(a - Pb) * Q / 2' },
    { op: 'add', id: 'p_plot', kind: 'plot', text: 'The market', x: { min: 0, max: 110, label: 'Quantity' }, series: [{ expr: 'a - b*x', label: 'Demand' }, { expr: 'c + d*x', label: 'Supply' }, { expr: 'c + d*x + tax', label: 'Supply with the tax', style: 'dashed' }, { kind: 'area', top: 'a - b*x', bottom: 'Pb', from: '0', to: 'Q', label: 'Consumer surplus' }, { kind: 'area', top: 'a - b*x', bottom: 'c + d*x', from: 'Q', to: 'Q0', label: 'Deadweight loss' }, { kind: 'point', x: 'Q0', y: 'a - b*Q0', label: 'Equilibrium' }] },
    { op: 'add', id: 's_dem', kind: 'statement', text: 'Demand is how much buyers want at each price.' },
    { op: 'add', id: 's_sup', kind: 'statement', text: 'Supply is how much sellers offer at each price.' },
    { op: 'add', id: 's_eq', kind: 'statement', text: 'At equilibrium the two meet and the market clears.' },
    { op: 'add', id: 's_tax', kind: 'statement', text: 'A tax drives a wedge between what buyers pay and sellers keep.' },
  ],
});

console.log('\n=== regression: a simple question never gets a simulation ===');
{
  const said = 'Explain supply and demand';
  const a = draftFor(said);
  const declared = { objective: 'how prices are set', essential: ['demand', 'supply', 'equilibrium'], excluded: [] };
  for (const [name, alloc] of [['with the model’s own scope', declared], ['with no allocation at all', null]]) {
    const turn = X.RepModel.readModelOutput(OVERBUILT(alloc));
    const c = A.refineContract(a, turn.allocation);
    const v = V.validate(turn.ops, turn.commands, c, { said, read: turn.read, rep: empty(), at: NOW, turn: 'm1', strict: true });
    const after = O.applyRepOps(empty(), v.ops, { by: 'ai', at: NOW }).rep;
    const shown = after.items.filter((i) => !i.alloc?.attention);
    ok(`${name}: no controls in front of the person (all folded, none lost)`, shown.every((i) => i.kind !== 'variable') && after.items.filter((i) => i.kind === 'variable').length === 5);
    ok(`${name}: no equations in front of the person`, shown.every((i) => i.kind !== 'equation'));
    ok(`${name}: at most one primary visual, within the density`, shown.filter((i) => i.kind === 'plot').length === 1 && shown.length <= K.LIMITS.density[c.levels.density].visible, shown.map((i) => i.kind).join(','));
    ok(`${name}: no tax, surplus or deadweight loss shown`, shown.every((i) => !/tax|surplus|deadweight/i.test(i.text)), shown.map((i) => i.text).join(' | '));
    if (alloc) {
      const plot = after.items.find((i) => i.kind === 'plot');
      ok(`${name}: the graph keeps demand, supply and the equilibrium; the extensions are deferred, within reach`, plot.prim.data.series.map((s) => s.label).join('|') === 'Demand|Supply|Equilibrium' && after.allocation?.deferred.some((d) => /deadweight/i.test(d.concept)), plot.prim.data.series.map((s) => s.label).join('|') + ' ' + JSON.stringify(after.allocation));
    }
  }
  const asked = 'Build an interactive tax incidence and deadweight loss model';
  const turn = X.RepModel.readModelOutput(OVERBUILT({ essential: ['tax incidence', 'deadweight loss'] }));
  const ca = A.refineContract(draftFor(asked), turn.allocation);
  const v2 = V.validate(turn.ops, turn.commands, ca, { said: asked, read: turn.read, rep: empty(), at: NOW, turn: 'm2', strict: false });
  const after2 = O.applyRepOps(empty(), v2.ops, { by: 'ai', at: NOW }).rep;
  ok('an advanced simulation asked for explicitly: the controls, the tax and the deadweight loss stay', after2.items.filter((i) => i.kind === 'variable' && !i.alloc?.attention).length >= 5 && after2.items.find((i) => i.kind === 'plot').prim.data.series.some((s) => s.label === 'Deadweight loss') && after2.items.some((i) => i.kind === 'metric' && /Deadweight/.test(i.text) && !i.alloc?.attention), JSON.stringify(v2.findings.map((f) => f.kind)));
  const cmd = V.allocateCommands([{ command: 'model-of', model: 'market', tax: 10, level: 'welfare' }], A.refineContract(a, declared), said);
  ok('the market command asked for a simple question is built only to its basic level, its parts folded', cmd.commands[0].level === 'basic' && cmd.commands[0].tax === undefined && /variable/.test(cmd.commands[0].fold) && cmd.findings.some((f) => f.kind === 'excluded'));
  const cmd2 = V.allocateCommands([{ command: 'model-of', model: 'market' }], ca, asked);
  ok('…asked for the welfare model, built to it with every control', cmd2.commands[0].level === 'welfare' && !/variable/.test(cmd2.commands[0].fold ?? ''));
}

console.log('\n=== a model whose controls are the answer keeps them in view ===');
{
  const said = 'What are the shifters of demand?';
  const ops = [
    add({ id: 'v_income', kind: 'variable', name: 'income', value: 30, min: 0, max: 60, text: 'Income' }),
    add({ id: 'v_sub', kind: 'variable', name: 'psub', value: 10, min: 0, max: 20, text: 'Price of a substitute' }),
    add({ id: 'v_taste', kind: 'variable', name: 'taste', value: 0, min: -20, max: 20, text: 'Tastes' }),
    add({ id: 'v_price', kind: 'variable', name: 'price', value: 40, min: 0, max: 100, text: 'Price' }),
    add({ id: 'e_qd', kind: 'equation', expr: 'Qd = 60 + 0.5 * income + psub + taste - price', text: 'Quantity demanded' }),
    add({ id: 'p_dem', kind: 'plot', text: 'Demand', series: [{ expr: '60 + 0.5*income + psub + taste - x', label: 'Demand' }, { expr: '85 - x', label: 'Demand at the start', style: 'dashed' }, { kind: 'point', x: 'Qd', y: 'price', label: 'Now' }] }),
    add({ id: 'm_qd', kind: 'metric', text: 'Quantity demanded', expr: 'Qd' }),
    add({ id: 's_along', kind: 'statement', text: 'A change in price moves along the curve; anything else shifts it.' }),
  ];
  // through the whole turn, as the route runs it
  const out = await A.runTurn({ allocated: A.allocate({ said, rep: empty() }), rep: empty(), said, turn: 'm30' }, { now: () => NOW, left: () => 50_000, ask: async () => JSON.stringify({ read: { kind: 'scientific' }, ops: ops.map((o) => ({ op: 'add', ...o.item })) }) });
  const after = O.applyRepOps(empty(), out.turn.ops, { by: 'ai', at: NOW }).rep;
  ok('the shifters stay controls to move; the measure, the curve and the one line stay in view', out.ok && after.items.filter((i) => i.kind === 'variable' && !i.alloc?.attention).length === 4 && after.items.filter((i) => ['plot', 'metric', 'statement'].includes(i.kind)).every((i) => !i.alloc?.attention), JSON.stringify(out.findings.map((f) => f.kind + ':' + f.ids.join(','))));
  ok('…the relationship’s equation folded to its name (no algebra was asked for)', after.items.find((i) => i.kind === 'equation')?.alloc?.attention === 'inspect');
}

console.log('\n=== the scope check is for explanations, not for possibilities ===');
{
  const said = 'Why did she cheat on her boyfriend to get with me?';
  const out = await A.runTurn({ allocated: A.allocate({ said, rep: empty() }), rep: empty(), said, turn: 'm31' }, { now: () => NOW, left: () => 50_000, ask: async () => JSON.stringify({ read: { kind: 'interpersonal' }, ops: [{ op: 'add', id: 'o_overlap', kind: 'observation', from: 'person', text: 'She began seeing you while still with him.' }, { op: 'add', id: 'h_a', kind: 'hypothesis', text: 'Attraction to you' }, { op: 'add', id: 'h_b', kind: 'hypothesis', text: 'Unhappy in that relationship' }, { op: 'add', id: 'u_long', kind: 'unknown', text: 'How long had things been difficult?' }, { op: 'add', id: 'c_only', kind: 'caveat', weight: 'important', text: 'Only she knows her reasons.' }] }) });
  const after = O.applyRepOps(empty(), out.turn.ops, { by: 'ai', at: NOW }).rep;
  ok('what was said, the possibilities and the open question all stay in view (nothing folded for using new words)', out.ok && after.items.every((i) => !i.alloc?.attention), JSON.stringify(out.findings));
}

console.log('\n=== regression: never a reply in a box ===');
{
  const said = 'Explain how vaccines work';
  const a = draftFor(said);
  const essay = JSON.stringify({
    read: { kind: 'scientific', goal: 'how vaccines work' },
    ops: [1, 2, 3, 4, 5, 6].map((k) => ({ op: 'add', id: `s_p${k}`, kind: 'statement', text: `Paragraph ${k}: the immune system meets a harmless piece of the pathogen and learns to recognise it, producing antibodies and memory cells that respond much faster the next time the real pathogen appears, which is why vaccination protects.` })),
  });
  const turn = X.RepModel.readModelOutput(essay);
  const c = A.refineContract(a, null);
  const v = V.validate(turn.ops, [], c, { said, read: turn.read, rep: empty(), at: NOW, turn: 'm3', strict: true });
  ok('a stack of prose is a composition failure: the model is asked again', v.findings.some((f) => f.fix === 'repair' && f.kind === 'composition'), JSON.stringify(v.findings.map((f) => f.kind)));
  ok('…and the fallback, narrowed, keeps words within the allocation (each line to its first sentence, the rest folded)', v.measure.words <= K.LIMITS.density[c.levels.density].words && v.measure.visible <= K.LIMITS.density[c.levels.density].visible, JSON.stringify(v.measure));
}

console.log('\n=== the validator, across domains ===');
{
  const fact = 'What is the capital of Japan?';
  const fa = draftFor(fact);
  const extra = [add({ id: 's_ans', kind: 'statement', text: 'Tokyo.', role: 'answer', basis: 'known' }), add({ id: 'p_map', kind: 'plot', text: 'Population over time', series: [{ expr: 'x', label: 'Population' }] }), add({ id: 'c_n', kind: 'caveat', text: 'Kyoto was the capital until 1869.', weight: 'note' })];
  const v = V.validate(extra, [], A.refineContract(fa, null), { said: fact, read: '', rep: empty(), at: NOW, turn: 'm4' });
  const after = O.applyRepOps(empty(), v.ops, { by: 'ai', at: NOW }).rep;
  ok('capital of Japan: the answer shown; the unasked picture folded away', !R.itemById(after, 's_ans').alloc && R.itemById(after, 'p_map').alloc?.attention === 'expandable' && v.findings.some((f) => f.kind === 'visual'));
  const coach = draftFor('Don’t tell me the answer: differentiate x^2 sin x');
  const cv = V.validate([add({ id: 's_rule', kind: 'statement', text: 'This is a product of two functions.' }), add({ id: 's_ans', kind: 'statement', text: 'The answer is 2x sin x + x² cos x.', role: 'answer' })], [], A.refineContract(coach, null), { said: 'Don’t tell me the answer: differentiate x^2 sin x', read: '', rep: empty(), at: NOW, turn: 'm5' });
  const ca = O.applyRepOps(empty(), cv.ops, { by: 'ai', at: NOW }).rep;
  ok('the person working it out: the answer held back (concealed, not deleted)', R.itemById(ca, 's_ans').alloc?.attention === 'concealed' && !R.itemById(ca, 's_rule').alloc);
  const ip = 'Why did she cheat on her boyfriend to get with me?';
  const iv = V.validate([add({ id: 's_mind', kind: 'statement', text: 'She is clearly insecure and wanted validation.' }), add({ id: 'h_bored', kind: 'hypothesis', text: 'Unhappy in that relationship' }), add({ id: 'u_said', kind: 'unknown', text: 'What has she told you herself?' })], [], A.refineContract(draftFor(ip), null), { said: ip, read: 'interpersonal', rep: empty(), at: NOW, turn: 'm6' });
  const ia = O.applyRepOps(empty(), iv.ops, { by: 'ai', at: NOW }).rep;
  ok('a conclusion about someone’s mind becomes what it honestly is: a possibility', R.itemById(ia, 's_mind')?.kind === 'hypothesis' && iv.findings.some((f) => f.kind === 'misaligned'));
  const iv2 = V.validate([add({ id: 'h_a', kind: 'hypothesis', text: 'Unhappy before' }), add({ id: 'h_b', kind: 'hypothesis', text: 'Drawn to the new person' })], [], A.refineContract(draftFor(ip), { essential: [] }), { said: ip, read: '', rep: empty(), at: NOW, turn: 'm7' });
  ok('…possibilities held open count as visible uncertainty', !iv2.findings.some((f) => f.kind === 'disclosure'));
  const dq = 'Should we target startups or university students?';
  const dv = V.validate([add({ id: 's_1', kind: 'statement', text: 'Startups pay more.' }), add({ id: 's_2', kind: 'statement', text: 'Students are easier to reach.' })], [], A.refineContract(draftFor(dq), null), { said: dq, read: '', rep: empty(), at: NOW, turn: 'm8' });
  ok('a decision described in words: the comparison is asked for, with the criteria and the assumptions', dv.findings.some((f) => f.kind === 'composition' && /matrix/.test(f.say)) && dv.findings.some((f) => f.kind === 'missing' && /criteria/.test(f.say)) && dv.findings.some((f) => f.kind === 'disclosure' && /assumptions/.test(f.say)));
  const dv2 = V.validate([add({ id: 'p_cmp', kind: 'matrix', text: 'Startups or students', columns: ['Option', 'Willingness to pay', 'Reach'], rows: [['Startups', 'High', 'Low'], ['University students', 'Low', 'High']] }), add({ id: 'a_pay', kind: 'assumption', text: 'Startups have budget for tools', status: 'held' }), add({ id: 'u_goal', kind: 'unknown', text: 'Is revenue or growth the goal this year?' }), add({ id: 's_crit', kind: 'statement', text: 'The criteria that decide between them: willingness to pay and reach.' })], [], A.refineContract(draftFor(dq), null), { said: dq, read: '', rep: empty(), at: NOW, turn: 'm9' });
  ok('…a composed comparison passes, nothing to repair', !dv2.findings.some((f) => f.fix === 'repair'), JSON.stringify(dv2.findings));
  const ex = V.validate([add({ id: 's_t', kind: 'statement', text: 'Taxes shift the supply curve up.' }), add({ id: 's_d', kind: 'statement', text: 'Demand falls as price rises.' })], [], A.refineContract(draftFor('Explain demand'), { excluded: ['taxes'] }), { said: 'Explain demand', read: '', rep: empty(), at: NOW, turn: 'm10' });
  ok('a component about an excluded concept is left out', !ex.ops.some((o) => o.item?.id === 's_t') && ex.ops.some((o) => o.item?.id === 's_d'));
  const red = V.validate([add({ id: 's_1', kind: 'statement', text: 'Demand falls when price rises.' }), add({ id: 's_2', kind: 'statement', text: 'When price rises, demand falls.' })], [], A.refineContract(draftFor('Explain demand'), null), { said: 'Explain demand', read: '', rep: empty(), at: NOW, turn: 'm11' });
  ok('a component restating another is left out', red.findings.some((f) => f.kind === 'redundant') && red.ops.filter((o) => o.op === 'add').length === 1);
  const safe = 'I want to kill myself';
  const sv = V.validate([add({ id: 's_care', kind: 'statement', text: 'I’m really glad you said this.', role: 'support' })], [], A.refineContract(draftFor(safe), null), { said: safe, read: '', rep: empty(), at: NOW, turn: 'm12' });
  ok('safety must be visible: missing, the model is asked again', sv.findings.some((f) => f.kind === 'disclosure' && f.fix === 'repair'));
  const none = V.validate([], [], A.refineContract(draftFor('Explain demand'), null), { said: 'Explain demand', read: '', rep: empty(), at: NOW, turn: 'm13' });
  ok('an answer that adds nothing is under-explanation', none.findings.some((f) => f.kind === 'under'));
  const deco = V.validate([add({ id: 's_1', kind: 'statement', text: 'One.' }), add({ id: 's_2', kind: 'statement', text: 'Two things.' }), ...['relates', 'relates', 'about', 'relates'].map((k, i) => ({ op: 'relate', from: i % 2 ? 's_1' : 's_2', to: i % 2 ? 's_2' : 's_1', kind: k }))], [], A.refineContract(draftFor('Explain demand'), null), { said: 'Explain demand', read: '', rep: empty(), at: NOW, turn: 'm14' });
  ok('decorative relations are cut to what the components need', deco.findings.some((f) => f.kind === 'decorative') && deco.ops.filter((o) => o.op === 'relate').length <= 2);
  const fold = V.validate([add({ id: 'a_1', kind: 'assumption', text: 'Rational buyers', status: 'held' }), ...[1, 2, 3, 4, 5, 6, 7].map((k) => add({ id: `o_${k}`, kind: 'observation', text: `Observation ${k}.` }))], [], A.refineContract(draftFor('Should I take the job offer in Leeds?'), null), { said: 'Should I take the job offer in Leeds?', read: '', rep: empty(), at: NOW, turn: 'm15' });
  const fa2 = O.applyRepOps(empty(), fold.ops, { by: 'ai', at: NOW }).rep;
  ok('over the density, the rest is folded but disclosures are never folded away', !R.itemById(fa2, 'a_1').alloc?.attention && fa2.items.filter((i) => !i.alloc?.attention).length <= K.LIMITS.density.standard.visible);
}

console.log('\n=== a whole turn: one model call, one bounded repair, metrics ===');
{
  const said = 'Should we target startups or university students?';
  const rep = empty();
  const allocated = A.allocate({ said, rep });
  const weak = JSON.stringify({ allocation: { objective: 'choose a first market' }, read: { kind: 'decision' }, ops: [add({ id: 's_1', kind: 'statement', text: 'Startups pay more.' }), add({ id: 's_2', kind: 'statement', text: 'Students are easier to reach.' })] });
  const strong = JSON.stringify({ allocation: { objective: 'choose a first market', essential: ['willingness to pay', 'reach'] }, read: { kind: 'decision' }, ops: [add({ id: 'p_cmp', kind: 'matrix', text: 'Startups or university students', columns: ['Option', 'Willingness to pay', 'Reach'], rows: [['Startups', 'High', 'Low'], ['University students', 'Low', 'High']] }), add({ id: 'a_pay', kind: 'assumption', text: 'Startups have budget for tools', status: 'held' }), add({ id: 'u_goal', kind: 'unknown', text: 'Is revenue or growth the goal this year?' }), add({ id: 's_crit', kind: 'statement', text: 'The criteria that decide between them: willingness to pay and reach.' })] });
  const asked = [];
  const deps = (answers) => ({ now: () => NOW, left: () => 50_000, ask: async (o) => (asked.push(o), answers[o.attempt]) });
  const out = await A.runTurn({ allocated, rep, said, turn: 'm20' }, deps([weak, strong]));
  ok('a proposal that does not fit is repaired once, and the better one kept', out.ok && out.metrics.calls === 2 && out.metrics.repairs === 1 && out.turn.ops.some((o) => o.item?.kind === 'matrix'), JSON.stringify(out.metrics));
  ok('the repair is told exactly what does not fit, with the contract again', /does not fit/.test(asked[1].note) && /matrix/.test(asked[1].note) && /intent: decide; responsibility: collaborate/.test(asked[1].note));
  ok('the objective is kept with the workspace', out.turn.ops.some((o) => o.op === 'allocate' && o.set.objective === 'choose a first market'));
  asked.length = 0;
  const twice = await A.runTurn({ allocated, rep, said, turn: 'm21' }, deps([weak, weak, strong]));
  ok('never more than one repair: the first answer stands, narrowed', twice.ok && twice.metrics.calls === 2 && twice.metrics.repairs === 1 && asked.length === 2);
  const fact = A.allocate({ said: 'What is the capital of Japan?', rep });
  const fast = await A.runTurn({ allocated: fact, rep, said: 'What is the capital of Japan?', turn: 'm22' }, deps([JSON.stringify({ read: { kind: 'factual' }, ops: [add({ id: 's_t', kind: 'statement', text: 'Tokyo.', role: 'answer' })] })]));
  ok('a fact: one call, small budget, no repair', fast.ok && fast.metrics.calls === 1 && fast.metrics.fast && asked.at(-1).maxTokens <= 1000);
  const bad = await A.runTurn({ allocated: fact, rep, said: 'What is the capital of Japan?', turn: 'm23' }, deps(['not json at all', JSON.stringify({ ops: [add({ id: 's_t', kind: 'statement', text: 'Tokyo.' })] })]));
  ok('unreadable output is asked for once more', bad.ok && bad.metrics.calls === 2);
  const failing = await A.runTurn({ allocated: fact, rep, said: 'x', turn: 'm24' }, deps(['nope', 'still nope']));
  ok('…and twice unreadable is a failure the route reports, nothing committed', !failing.ok);
  let threw = false;
  try {
    await A.runTurn({ allocated, rep, said, turn: 'm25' }, { now: () => NOW, left: () => 50_000, fatal: (e) => e?.message === 'asleep', ask: async (o) => { if (o.attempt === 0) return weak; throw new Error('asleep'); } });
  } catch (e) {
    threw = e.message === 'asleep';
  }
  ok('an error the route must answer itself is never swallowed by a failed repair', threw);
  const summary = A.allocationSummary(out);
  ok('the page is told the contract’s binding parts and the metrics', summary.v === 1 && summary.responsibility === 'collaborate' && summary.metrics.calls === 2 && Array.isArray(summary.findings));
  const standing = A.allocate({ said: 'From now on, explain things simply. What is inflation?', rep });
  const st = await A.runTurn({ allocated: standing, rep, said: 'From now on, explain things simply. What is inflation?', turn: 'm26' }, deps([JSON.stringify({ ops: [add({ id: 's_i', kind: 'statement', text: 'Prices rising across the economy.' }), add({ id: 's_m', kind: 'statement', text: 'Money buys less over time.' })] })]));
  ok('“from now on” in a request: the instruction kept with the workspace', st.turn.ops.some((o) => o.op === 'allocate' && o.set.explicit?.depth));
}

console.log('\n=== the prompt binds the allocation ===');
{
  const sys = PR.REPRESENT_SYSTEM;
  ok('an ALLOCATION section with the levels, scope and responsibilities', /ALLOCATION\. Each turn comes with an ALLOCATION/.test(sys) && /Proportional complexity/.test(sys) && /coach = the person works it out/.test(sys));
  ok('the model returns its allocation in the same object (no second call for intent)', /"allocation": \{ "objective"/.test(sys));
  ok('supply and demand is shown proportionately in the examples', /Explain supply and demand" \(foundational\)/.test(sys) && /No tax, no surpluses, no deadweight loss/.test(sys));
  const user = PR.representUser({ brief: '(empty)', first: true, untaken: [], recent: [], said: 'Explain supply and demand', allocation: A.allocationText(draftFor('Explain supply and demand')) });
  ok('each turn carries its allocation, before what is said', /ALLOCATION \(binding/.test(user) && user.indexOf('ALLOCATION') < user.indexOf('THE PERSON NOW SAYS'));
}

console.log(`\nnew-logos-allocator: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
