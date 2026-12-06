// test/new-logos-ideas.test.mjs — SPATIAL BRAINSTORMING (docs/NEW-LOGOS.md, "Spatial brainstorming").
//
// Exploration is not a mode: it is recognised from what is said and done, allocated by the cognitive allocator
// (divergent or convergent, how many directions, how far from the obvious, whether to judge yet, where discovery may
// draw from), carried out through the shared operation engine, and held by the validator to its allocation. These are
// the deterministic tests: the idea as a component (with where it comes from), the allocation across domains, every
// phrasing of the exploratory operations, what is done locally and undoably, the idea rules of the validator through
// a whole turn, placement beside what an idea grew from, and discovery.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Rep: R, Cmd, Intent: I, Canvas: Cv, Alloc: A, AllocContract: K, AllocValidator: V, Ideate: D, Ideas: Disc, Caps, RepLayout: L, Prompt: PR } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 500) : ''))));
const NOW = 1_800_000_000_000;
const empty = () => R.sanitizeRepresentation({});
const workspace = (rep, selection = []) => ({ key: 'c:lg_i', rep, layout: Cv.sanitizeLayout({ items: Object.fromEntries(rep.items.map((it, k) => [`r:${it.id}`, { x: 0, y: k * 120 }])) }), selection, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 250, h: 80 }), now: NOW });
const interpret = (text, rep, selection = []) => Cmd.interpret(text, workspace(rep, selection));
const add = (item) => ({ op: 'add', item });
const turnOf = (said, rep, answer, idea = null, provenance) =>
  A.runTurn({ allocated: A.allocate({ said, rep, ...(idea ? { idea } : {}) }), rep, said, turn: 'm1', ...(provenance ? { provenance } : {}) }, { now: () => NOW, left: () => 50_000, ask: async (o) => (typeof answer === 'function' ? answer(o) : JSON.stringify(answer)) });
const applied = (rep, out) => O.applyRepOps(rep, out.turn.ops, { by: 'ai', at: NOW }).rep;

// a small brainstorm on the canvas
const BOARD = () =>
  R.sanitizeRepresentation({
    items: [
      { id: 'g_opps', kind: 'goal', text: 'New product opportunities' },
      { id: 'i_decide', kind: 'idea', text: 'Business decision-making', basis: 'suggested' },
      { id: 'i_learn', kind: 'idea', text: 'Learning that sticks', basis: 'suggested' },
      { id: 'i_research', kind: 'idea', text: 'Research synthesis for teams', basis: 'suggested' },
      { id: 'i_mine', kind: 'idea', text: 'A thinking partner for founders', basis: 'suggested', by: 'person' },
    ],
    relations: [
      { from: 'i_decide', to: 'g_opps', kind: 'part_of' },
      { from: 'i_learn', to: 'g_opps', kind: 'part_of' },
      { from: 'i_research', to: 'g_opps', kind: 'part_of' },
    ],
  });

console.log('=== the idea: a component with where it comes from ===');
{
  const it = R.sanitizeItem({ id: 'i_x', kind: 'idea', text: 'Decision journals for teams' });
  ok('an idea is a short phrase; with nothing behind it, a suggestion', it?.kind === 'idea' && it.basis === 'suggested');
  const drawn = R.sanitizeItem({ id: 'i_y', kind: 'idea', text: 'Reuse the pricing model', basis: 'project', from: { key: 'c:lg_other', id: 's_price', text: 'Pricing model' } });
  ok('drawn from the person’s other work: the component it comes from, by workspace and id', drawn.basis === 'project' && drawn.from?.key === 'c:lg_other' && drawn.from.id === 's_price');
  ok('…a kept node counts as their work too; nothing else does', R.sanitizeItem({ id: 'i_k', kind: 'idea', text: 'x', from: { key: 'n:abc', id: 'abc' } }).from?.key === 'n:abc' && !R.sanitizeItem({ id: 'i_z', kind: 'idea', text: 'x', from: { key: 'javascript:1', id: 'a' } }).from);
  const web = R.sanitizeItem({ id: 'i_w', kind: 'idea', text: 'Lab notebooks for product teams', basis: 'researched', links: [{ url: 'https://example.org/a', title: 'A study' }, { url: 'http://insecure.example', title: 'no' }, { url: 'javascript:alert(1)' }] });
  ok('researched: real pages only (https), their site named', web.links?.length === 1 && web.links[0].site === 'example.org');
  const brief = R.briefOf(R.sanitizeRepresentation({ items: [drawn, web, { id: 'i_m', kind: 'idea', text: 'Mine', by: 'person' }] }), {});
  ok('the model is told each idea’s provenance', /from the person’s other work/.test(brief) && /from research/.test(brief) && /\[by the person\]/.test(brief), brief);
  ok('in words, quietly: the person’s idea is theirs', R.standingWords(R.sanitizeItem({ id: 'i_m', kind: 'idea', text: 'Mine', by: 'person' })) === 'Your idea' && /suggestion/.test(R.standingWords(it)));
}

console.log('\n=== recognised, not switched on: exploration across domains ===');
{
  const ex = (said, rep = empty(), extra = {}) => A.allocate({ said, rep, ...extra }).draft.contract.exploration;
  const domains = [
    ['product development', 'I want to explore new product opportunities.'],
    ['business strategy', 'What could we build using this technology?'],
    ['creative design', 'Help me think of something unconventional for the shop window.'],
    ['scientific research', 'What industries have interesting unsolved problems?'],
    ['marketing', 'I need ideas for a marketing campaign.'],
    ['engineering', 'Explore alternatives to this approach for cooling the battery pack.'],
    ['personal exploration', "I don't know what I want to build yet."],
    ['academic research', 'Brainstorm research directions for my dissertation on urban heat.'],
  ];
  for (const [domain, said] of domains) {
    const e = ex(said);
    ok(`${domain}: “${said}” is an exploration, divergent`, e && e.thinking === 'diverge' && e.evaluate === false, JSON.stringify(e));
  }
  ok('a simple creative question: a few possibilities', ex('Give me some ideas for a bakery window').breadth === 'few');
  ok('…while asking for names is generation, not a brainstorm (lib/new-logos/allocator/policies.ts generationFor)', !ex('Give me names for a bakery') && !!A.allocate({ said: 'Give me names for a bakery', rep: empty() }).draft.contract.generation);
  ok('a complex objective: several directions', ex('Explore new product opportunities for Socria.').breadth === 'several');
  ok('asked for many: many', ex('Give me lots of ideas for new products').breadth === 'many');
  ok('unconventional: far from the obvious', ex('Help me think of something unconventional.').novelty === 'far');
  ok('practical improvement: close to what exists', ex('How could we improve this product?').novelty === 'familiar');
  ok('about industries and markets: research would help (where it is available)', ex('What industries have interesting unsolved problems?').research === 'external');
  ok('no mode to switch on: ordinary questions are not explorations', !ex('Explain supply and demand') && !ex('What is the capital of Japan?') && !ex('I lost my job and I feel awful'));
  const board = BOARD();
  ok('on a board of ideas, “develop the most practical ones” turns convergent', ex('Develop the most practical ideas', board, { idea: { move: 'practical', target: [] } }).thinking === 'converge');
  const c = A.allocate({ said: 'Combine these', rep: board, idea: { move: 'combine', target: ['r:i_decide', 'r:i_research'] } }).draft.contract;
  ok('combining: divergent and convergent together, a few results, told it is a new concept (checked by structure, never by echoed words)', c.exploration.thinking === 'both' && c.exploration.breadth === 'few' && /never their descriptions joined/.test(K.contractText(c)) && !c.scope.essential.length);
  const ch = A.allocate({ said: 'Challenge this', rep: board, idea: { move: 'challenge', target: ['r:i_decide'] } }).draft.contract;
  ok('challenging: convergent, assumptions and uncertainty in view', ch.exploration.thinking === 'converge' && ch.disclose.includes('assumptions') && ch.disclose.includes('uncertainty'));
  const dv = A.allocate({ said: 'Help me find a way to test this', rep: board, idea: { move: 'develop', target: ['r:i_decide'], toward: 'experiment' } }).draft.contract;
  ok('developing into an experiment: told what one is made of; numbers allowed', dv.exploration.toward === 'experiment' && /what to measure/.test(K.contractText(dv)) && K.rank('math', dv.bounds.math[1]) >= K.rank('math', 'symbolic'));
  ok('…its measure and its steps may be shown (a computed measure, one primary visual), not folded away', K.rank('math', dv.levels.math) >= K.rank('math', 'numeric') && K.rank('visual', dv.levels.visual) >= K.rank('visual', 'diagram'));
  const pr = A.allocate({ said: 'Develop the most practical ideas', rep: board, idea: { move: 'practical', target: [] } }).draft.contract;
  ok('judging practicality: the criteria visible, a comparison expected', /criteria you make visible/.test(K.contractText(pr)) && K.rank('visual', pr.levels.visual) >= K.rank('visual', 'diagram'));
  ok('the person stays the author: possibilities laid out, never a winner chosen', pr.responsibility === 'collaborate' && pr.rules.includes('human:creative'));
  const text = K.contractText(c);
  ok('the model is told the move and its limits in words', /exploration: divergent and convergent together/.test(text) && /move: combine on r:i_decide, r:i_research/.test(text) && /never their descriptions joined/.test(text), text);
}

console.log('\n=== every exploratory operation, in ordinary words ===');
{
  const cases = [
    ['Explore this idea further.', 'explore'],
    ['Give me a completely different direction.', 'diverge'],
    ['Combine these two ideas.', 'combine'],
    ['What industries use something similar?', 'discover'],
    ['Challenge this assumption.', 'challenge'],
    ['Find opportunities related to this.', 'explore'],
    ['Develop the most practical ideas.', 'practical'],
    ['Keep this idea for later.', 'collect'],
    ['Make a separate branch assuming we target businesses.', 'branch'],
    ["Show me connections I haven't considered.", 'connect'],
    ['Remove the repetitive ideas.', 'dedupe'],
    ['Organize these ideas into themes.', 'organise'],
    ['Turn this into a product concept.', 'develop'],
    ['Help me find a way to test this.', 'develop'],
    ['Find connections between this and scientific experimentation', 'discover'],
    ['Explore opportunities involving business decision-making', 'explore'],
    ['What happens if we combine these ideas?', 'combine'],
    ['Collapse this branch', 'collapse'],
    ['Expand this branch', 'expand'],
  ];
  const read = cases.map(([t]) => D.readIdea(t)?.act ?? '—');
  ok('each read from plain words, with no special syntax', read.join() === cases.map((c) => c[1]).join(), read.join());
  ok('…with what each takes: the branch’s assumption, the field to look in, what to develop into, the direction named', D.readIdea('Make a separate branch assuming we target businesses.').assumption === 'we target businesses' && D.readIdea('Find connections between this and scientific experimentation').field === 'scientific experimentation' && D.readIdea('Turn this into a product concept.').toward === 'concept' && D.readIdea('Help me find a way to test this.').toward === 'experiment' && D.readIdea('Explore opportunities involving business decision-making').focus === 'business decision-making');
  ok('…and through the one Omnibox reader, to the one command', I.readIntent('Combine these two ideas.').steps?.[0]?.command === 'ideate');
  ok('ordinary requests are not exploratory operations', ['Explain supply and demand', 'Make this simpler', 'keep it simple', 'What is the capital of Japan?', 'combine these graphs'].every((t) => !D.readIdea(t)));
}

console.log('\n=== resolved against the canvas; done here when nothing needs thought ===');
{
  const board = BOARD();
  const ex = interpret('Explore this idea further.', board, ['r:i_decide']);
  ok('explore: a move on the selected idea, for the representation intelligence', ex.kind === 'plan' && ex.plan.ask?.task?.idea?.move === 'explore' && ex.plan.ask.task.idea.target.join() === 'r:i_decide', JSON.stringify(ex).slice(0, 300));
  const named = interpret('Explore opportunities involving business decision-making', board);
  ok('a direction named in words resolves to the idea it is', named.kind === 'plan' && named.plan.ask?.task?.idea?.target.join() === 'r:i_decide', JSON.stringify(named).slice(0, 300));
  ok('combining needs two ideas', interpret('Combine these two ideas.', board, ['r:i_decide']).kind !== 'plan' || 'error' in (interpret('Combine these two ideas.', board, ['r:i_decide']).plan ?? {}));
  const cb = interpret('Combine these two ideas.', board, ['r:i_decide', 'r:i_research']);
  const proj = interpret('Turn this idea into a project', board, ['r:i_decide']);
  ok('“Turn this idea into a project”: a workspace of its own, named for the idea, with no request', proj.kind === 'plan' && !proj.plan.ask && proj.plan.nodes?.[0]?.do === 'create' && proj.plan.nodes[0].title === 'Business decision-making' && proj.plan.nodes[0].then === 'navigate', JSON.stringify(proj).slice(0, 300));
  ok('…and “start a workspace for this idea” is the same, never a workspace called “this idea”', interpret('Start a workspace for this idea', board, ['r:i_decide']).plan?.nodes?.[0]?.title === 'Business decision-making');
  ok('combine with two selected: a move on both', cb.kind === 'plan' && cb.plan.ask?.task?.idea?.move === 'combine' && cb.plan.ask.task.idea.target.length === 2);
  // “combine these” is not taken from what it always meant: two equations become a system, by the engine, with no request
  const eqs = O.applyRepOps(empty(), [add({ id: 'p_l1', kind: 'equation', expr: 'y = 2*x + 1', text: 'First line' }), add({ id: 'p_l2', kind: 'equation', expr: 'y = 7 - x', text: 'Second line' })], { by: 'person', at: NOW }).rep;
  const both = interpret('Combine these', eqs, ['r:p_l1', 'r:p_l2']);
  ok('“Combine these” on two equations: a system, as before, with no exploratory request', eqs.items.length === 2 && both.kind === 'plan' && !both.plan.ask && (both.plan.rep ?? []).length > 0, JSON.stringify(both).slice(0, 300));
  const viaCombine = interpret('combine these', board, ['r:i_decide', 'r:i_learn']);
  ok('the general “combine these” hands ideas to the same operation', viaCombine.kind === 'plan' && viaCombine.plan.ask?.task?.idea?.move === 'combine');
  const br = interpret('Make a separate branch assuming we target businesses.', board, ['r:i_learn']);
  ok('a branch carries its assumption; the original is not touched', br.kind === 'plan' && br.plan.ask?.task?.idea?.assumption === 'we target businesses' && !br.plan.rep);
  const keep = interpret('Keep this idea for later.', board, ['r:i_research']);
  ok('keep for later: no model, kept as a node (Saved), searchable and referenceable', keep.kind === 'plan' && !keep.plan.ask && keep.plan.ui?.[0]?.do === 'keep' && keep.plan.ui[0].ref === 'r:i_research' && keep.plan.ui[0].as === 'knowledge');
  const dup = R.sanitizeRepresentation({ ...board, items: [...board.items, { id: 'i_decide2', kind: 'idea', text: 'Decision-making for businesses', basis: 'suggested' }] });
  const dd = interpret('Remove the repetitive ideas.', dup);
  ok('remove repetition: merged here, no model call, the earlier kept', dd.kind === 'plan' && !dd.plan.ask && dd.plan.rep?.[0]?.op === 'merge' && dd.plan.rep[0].into === 'i_decide' && dd.plan.rep[0].ids.join() === 'i_decide2', JSON.stringify(dd).slice(0, 300));
  const merged = O.applyRepOps(dup, dd.plan.rep, { by: 'person', at: NOW });
  ok('…undoable like any change', merged.rep.items.filter((i) => i.kind === 'idea').length === 4 && O.revertPatch(merged.rep, merged.before).items.length === dup.items.length);
  const none = interpret('Remove the repetitive ideas.', board);
  ok('…when nothing repeats word for word, the assistant looks for repetition in meaning', none.kind === 'plan' && none.plan.ask?.task?.idea?.move === 'dedupe');
  const grown = R.sanitizeRepresentation({ ...board, items: [...board.items, { id: 'i_journal', kind: 'idea', text: 'Decision journals' }, { id: 'i_review', kind: 'idea', text: 'Pre-mortems' }], relations: [...board.relations, { from: 'i_journal', to: 'i_decide', kind: 'derives' }, { from: 'i_review', to: 'i_decide', kind: 'derives' }] });
  ok('what grew from an idea, however deep', D.descendantsOf(grown, 'i_decide').sort().join() === 'i_journal,i_review');
  const col = interpret('Collapse this branch', grown, ['r:i_decide']);
  const gid = col.kind === 'plan' ? Object.keys(col.plan.layout?.groups ?? {})[0] : null;
  ok('collapse a branch: its ideas into one collapsed tile, the idea itself left in view (no model)', col.kind === 'plan' && !col.plan.ask && gid && col.plan.layout.groups[gid].collapsed === true && col.plan.layout.items['r:i_journal']?.group === gid && !col.plan.layout.items['r:i_decide'], JSON.stringify(col).slice(0, 300));
  const after = { ...workspace(grown, ['r:i_decide']) };
  after.layout = Cv.sanitizeLayout({ items: { ...after.layout.items, 'r:i_journal': { x: 300, y: 0, group: gid }, 'r:i_review': { x: 300, y: 100, group: gid } }, groups: col.plan.layout.groups });
  const ex2 = Cmd.interpret('Expand this branch', after);
  ok('…and opened again', ex2.kind === 'plan' && ex2.plan.layout?.groups?.[gid] && !ex2.plan.layout.groups[gid].collapsed, JSON.stringify(ex2).slice(0, 300));
  const dv = interpret('Turn this into a product concept.', board, ['r:i_mine']);
  ok('develop: toward what it becomes, from the person’s own idea', dv.kind === 'plan' && dv.plan.ask?.task?.idea?.toward === 'concept' && dv.plan.ask.task.idea.target.join() === 'r:i_mine');
  const sel = Cmd.selInfo(workspace(board, ['r:i_decide']));
  const offered = Cmd.offered(workspace(board, ['r:i_decide'])).map((c) => c.id);
  ok('selected, an idea offers its operations first (Explore, Challenge, Develop)', ['explore-idea', 'challenge-idea', 'develop-idea'].every((id) => offered.slice(0, 6).includes(id)) && sel.items.length === 1, offered.join());
  ok('two selected ideas offer Combine', Cmd.offered(workspace(board, ['r:i_decide', 'r:i_learn'])).map((c) => c.id).includes('combine-ideas'));
  const dropped = Caps.dropFor(board.items[1], board.items[2]);
  ok('dropping one idea on another offers the combination (a choice, never an automatic merge)', dropped?.op === 'combine-ideas' && /…$/.test(dropped.label));
  ok('the action bar and the Omnibox make the same move', JSON.stringify(Cmd.commandById('combine-ideas').plan(workspace(board, ['r:i_decide', 'r:i_research']), { refs: ['r:i_decide', 'r:i_research'] }).ask.task) === JSON.stringify(cb.plan.ask.task));
}

console.log('\n=== a whole turn: the validator holds a brainstorm to its allocation ===');
{
  const said = 'Explore new product opportunities for Socria.';
  const ideas = ['Decision rooms for leadership teams', 'Research synthesis for product teams', 'Learning that sticks for students', 'A thinking partner for founders', 'Evidence maps for policy teams', 'Scenario planning for small businesses', 'Socratic tutoring for exam revision'];
  const start = {
    allocation: { objective: 'product opportunities', deferred: ['Enterprise knowledge bases'] },
    read: { kind: 'strategic' },
    ops: [
      add({ id: 'g_opps', kind: 'goal', text: 'New product opportunities for Socria' }),
      ...ideas.map((t, k) => add({ id: `i_${k}`, kind: 'idea', text: t })),
      add({ id: 'i_dup', kind: 'idea', text: 'Decision rooms for leadership teams' }),
      add({ id: 'i_web', kind: 'idea', text: 'Lab notebook habits for product teams', basis: 'researched', links: [{ url: 'https://invented.example/paper', title: 'Made up' }] }),
      add({ id: 'i_proj', kind: 'idea', text: 'Reuse the pricing work', basis: 'project', from: { key: 'c:lg_pricing', id: 's_price' } }),
      add({ id: 'u_who', kind: 'unknown', text: 'Who would pay first?' }),
    ],
  };
  const prov = { drawn: new Set(['c:lg_pricing:s_price']), urls: new Set() };
  const out = await turnOf(said, empty(), start, null, prov);
  const rep = applied(empty(), out);
  const shownIdeas = rep.items.filter((i) => i.kind === 'idea' && !i.alloc?.attention);
  ok('lightweight at first: at most the breadth in view, the rest folded within reach', out.ok && out.contract.exploration.breadth === 'several' && shownIdeas.length === 5 && rep.items.filter((i) => i.kind === 'idea' && i.alloc?.attention === 'expandable').length >= 3, JSON.stringify(out.metrics.measure));
  ok('directions distinct: the repeated one left out', !rep.items.some((i) => i.id === 'i_dup') && out.findings.some((f) => f.kind === 'redundant'));
  ok('provenance is real: “researched” with a page it was not given becomes a suggestion, the page dropped', rep.items.find((i) => i.text.startsWith('Lab notebook'))?.basis === 'suggested' && !rep.items.find((i) => i.text.startsWith('Lab notebook'))?.links);
  ok('…“from your work” pointing at a component it was given stands', rep.items.find((i) => i.text.startsWith('Reuse'))?.basis === 'project' && rep.items.find((i) => i.text.startsWith('Reuse'))?.from?.id === 's_price');
  ok('every direction connected to the goal it serves (placement follows)', rep.items.filter((i) => i.kind === 'idea').every((i) => rep.relations.some((r) => r.from === i.id && r.kind === 'part_of' && r.to === 'g_opps')));
  ok('further directions kept for later, off the canvas', rep.allocation?.deferred.some((d) => /Enterprise/.test(d.concept)));

  const board = BOARD();
  const exploreAnswer = {
    read: { kind: 'strategic' },
    ops: [
      { op: 'update', id: 'i_decide', text: 'Decisions, rewritten by the assistant' },
      { op: 'remove', id: 'i_learn' },
      add({ id: 'i_premortem', kind: 'idea', text: 'Pre-mortems before big bets' }),
      add({ id: 'i_journal', kind: 'idea', text: 'Decision journals that learn' }),
      add({ id: 'u_who', kind: 'unknown', text: 'Who owns the decision?' }),
    ],
  };
  const ex = await turnOf('Explore this idea further.', board, exploreAnswer, { move: 'explore', target: ['r:i_decide'] });
  const after = applied(board, ex);
  ok('explore: the original kept exactly (no rewording, nothing removed)', itemTextOf(after, 'i_decide') === 'Business decision-making' && !!R.itemById(after, 'i_learn') && ex.findings.some((f) => f.kind === 'misaligned' && /adds beside the original/.test(f.say)));
  ok('…new directions derived from it (placed beside it)', ['Pre-mortems before big bets', 'Decision journals that learn'].every((t) => after.relations.some((r) => r.kind === 'derives' && r.to === 'i_decide' && R.itemById(after, r.from)?.text === t)));
  ok('…only the selected area grows (a few)', ex.contract.exploration.breadth === 'few');

  const joined = { read: { kind: 'strategic' }, ops: [add({ id: 'i_both', kind: 'idea', text: 'Business decision-making and research synthesis for teams' })] };
  const real = { read: { kind: 'strategic' }, ops: [add({ id: 'i_both', kind: 'idea', text: 'Decisions that cite their evidence', detail: 'Research synthesis supplies the evidence; decision rooms supply the moment it is needed.' })] };
  const calls = [];
  const cb = await turnOf('Combine these two ideas.', board, (o) => (calls.push(o), JSON.stringify(o.attempt === 0 ? joined : real)), { move: 'combine', target: ['r:i_decide', 'r:i_research'] });
  const cbRep = applied(board, cb);
  ok('combine: the descriptions joined is sent back once; the real combination kept', calls.length === 2 && /joins the ideas’ descriptions/.test(calls[1].note) && R.itemById(cbRep, 'i_both')?.text === 'Decisions that cite their evidence', JSON.stringify(cb.findings));
  ok('…derived from both ideas it combines', ['i_decide', 'i_research'].every((p) => cbRep.relations.some((r) => r.from === 'i_both' && r.to === p && r.kind === 'derives')));

  const practical = { read: { kind: 'strategic' }, ops: [add({ id: 'p_cmp', kind: 'matrix', text: 'How practical', columns: ['Idea', 'Effort', 'Evidence'], rows: [['Business decision-making', 'Medium', 'Some'], ['Research synthesis for teams', 'High', 'Strong']] }), add({ id: 'a_buyer', kind: 'assumption', text: 'Teams have budget for tools', status: 'held' }), add({ id: 's_crit', kind: 'statement', text: 'The criteria the ideas are judged by: effort and evidence.' }), add({ id: 'i_new', kind: 'idea', text: 'A brand new direction nobody asked for' })] };
  const pr = await turnOf('Develop the most practical ideas', board, practical, { move: 'practical', target: ['r:i_decide', 'r:i_research'] });
  const prRep = applied(board, pr);
  ok('converging: a fresh direction while judging is folded away, the comparison stays', R.itemById(prRep, 'i_new')?.alloc?.attention === 'expandable' && !R.itemById(prRep, 'p_cmp')?.alloc?.attention, JSON.stringify(pr.findings.map((f) => f.kind)));
  ok('…nothing decided for the person', !prRep.items.some((i) => i.kind === 'decision' && i.status === 'made'));
  const prAll = await turnOf('Develop the most practical ideas', board, practical, { move: 'practical', target: [] });
  ok('…with nothing selected, every idea here is what is judged: a fresh direction still folded', R.itemById(applied(board, prAll), 'i_new')?.alloc?.attention === 'expandable' && !R.itemById(applied(board, prAll), 'p_cmp')?.alloc?.attention);

  const exp = { read: { kind: 'strategic' }, ops: [add({ id: 'h_x', kind: 'hypothesis', text: 'Teams decide faster with journals' })] };
  const exp2 = { read: { kind: 'strategic' }, ops: [add({ id: 'h_x', kind: 'hypothesis', text: 'Teams decide faster with journals' }), add({ id: 'm_time', kind: 'metric', text: 'What to measure: days to decide', value: 'baseline' }), add({ id: 'q_steps', kind: 'sequence', text: 'How to run it', steps: [{ text: 'Pick two teams' }, { text: 'Measure for a month' }] }), add({ id: 'a_same', kind: 'assumption', text: 'The teams are comparable', status: 'held' })] };
  const dvCalls = [];
  const dv = await turnOf('Help me find a way to test this', board, (o) => (dvCalls.push(o), JSON.stringify(o.attempt === 0 ? exp : exp2)), { move: 'develop', target: ['r:i_decide'], toward: 'experiment' });
  ok('develop into an experiment: missing what to measure, asked for once; the testable version kept', dvCalls.length === 2 && /what to measure/.test(dvCalls[1].note) && applied(board, dv).items.some((i) => i.kind === 'metric'), JSON.stringify(dv.findings));
  ok('…the hypothesis, the measure and the steps in view, none folded', ['h_x', 'm_time', 'q_steps'].every((id) => R.itemById(applied(board, dv), id) && !R.itemById(applied(board, dv), id).alloc?.attention), JSON.stringify(applied(board, dv).items.filter((i) => i.alloc).map((i) => [i.id, i.alloc.attention])));

  const conn = { read: { kind: 'strategic' }, ops: [{ op: 'relate', from: 'i_decide', to: 'i_research', kind: 'relates', label: 'evidence for the decision' }] };
  const cn = await turnOf("Show me connections I haven't considered", board, conn, { move: 'connect', target: [] });
  ok('connect: relations alone are a contribution (nothing else needed)', cn.ok && !cn.findings.some((f) => f.kind === 'under') && applied(board, cn).relations.some((r) => r.label === 'evidence for the decision'));
}

function itemTextOf(rep, id) {
  return R.itemById(rep, id)?.text;
}

console.log('\n=== spatial: a direction sits with what it grew from ===');
{
  const rep = R.sanitizeRepresentation({ items: [{ id: 'g_root', kind: 'goal', text: 'Root' }, { id: 'i_a', kind: 'idea', text: 'Direction A' }, { id: 'i_b', kind: 'idea', text: 'Grown from A' }], relations: [{ from: 'i_a', to: 'g_root', kind: 'part_of' }, { from: 'i_b', to: 'i_a', kind: 'derives' }] });
  const layout = Cv.sanitizeLayout({ items: { 'r:g_root': { x: 0, y: 0 }, 'r:i_a': { x: 400, y: 0 }, 'r:x_far': { x: 2000, y: 2000 } } });
  const placed = L.placeRep(layout, rep, ['i_b'], [], () => ({ w: 250, h: 80 }));
  const at = placed.items['r:i_b'];
  ok('placed to the right of the idea it was derived from, not beside anything else', at && at.x > 400 + 250 && Math.abs(at.y - 0) < 300, JSON.stringify(at));
  ok('existing positions untouched', placed.items['r:i_a'].x === 400 && placed.items['r:g_root'].x === 0);
}

console.log('\n=== discovery: the person’s own work first, research only where it is real ===');
{
  const words = Disc.discoveryWords('I want to explore new product opportunities for Socria', empty(), []);
  ok('search words without filler', words.includes('product') && words.includes('opportunities') && words.includes('Socria') && !words.includes('want') && !words.includes('explore'), words.join());
  const work = Disc.workFrom(
    [{ key: 'c:here', id: 's_a', kind: 'statement', text: 'Here' }, { key: 'c:lg_other', id: 'i_old', kind: 'idea', text: 'Decision rooms' }, { key: 'o:obj1', id: 's_q', kind: 'statement', text: 'Pricing model' }],
    [{ id: 'n1', type: 'knowledge', title: 'Product opportunities we parked' }, { id: 'n2', type: 'knowledge', title: 'Unrelated recipe' }, { id: 'n3', type: 'artifact', title: 'Opportunities deck', archived: true }],
    'c:here',
    words
  );
  ok('other workspaces’ components (never this one), with identities', work.lines.length === 3 && !work.lines.some((l) => l.includes('c:here')) && work.drawn.has('c:lg_other:i_old') && work.drawn.has('o:obj1:s_q'), work.lines.join(' | '));
  ok('what they kept, when it bears on this (archived left out)', work.drawn.has('n:n1:n1') && !work.drawn.has('n:n2:n2') && !work.drawn.has('n:n3:n3'));
  // retrieval from the person's other workspaces: what bears on it, most related first; never the whole of their work
  const spaces = [
    { key: 'c:here', rep: R.sanitizeRepresentation({ items: [{ id: 's_here', kind: 'statement', text: 'Business decisions here' }] }) },
    { key: 'c:lg_ops', rep: R.sanitizeRepresentation({ items: [{ id: 's_journal', kind: 'statement', text: 'A decision journal for the leadership team', detail: 'Business decisions written down before they are made.' }, { id: 's_recipe', kind: 'statement', text: 'Sourdough starter feeding times' }] }) },
    { key: 'o:n_lab', rep: R.sanitizeRepresentation({ items: [{ id: 'h_trial', kind: 'hypothesis', text: 'Small trials beat big launches for decisions' }, { id: 's_secret', kind: 'statement', text: 'Business decision notes', alloc: { attention: 'concealed' } }] }) },
  ];
  const ranked = Disc.rankWork(spaces, Disc.discoveryWords('Explore opportunities involving business decision-making', empty(), []), 'c:here');
  ok('related work: the components that share its terms, most related first', ranked[0]?.id === 's_journal' && ranked.some((h) => h.id === 'h_trial'), JSON.stringify(ranked));
  ok('…never this workspace, never the unrelated, never what was held back', !ranked.some((h) => h.key === 'c:here' || h.id === 's_recipe' || h.id === 's_secret'));
  ok('…and nothing at all for words that name nothing', Disc.rankWork(spaces, [], 'c:here').length === 0);
  const research = Disc.researchFrom([{ title: 'A', url: 'https://a.example/x', snippet: 's', site: 'a.example' }, { title: 'B', url: 'http://b.example', snippet: 's', site: 'b.example' }]);
  ok('research: https pages only, each citable by address', research.lines.length === 1 && research.urls.has('https://a.example/x'));
  const user = PR.representUser({ brief: '(empty)', first: true, untaken: [], recent: [], said: 'Explore', discovery: { work: work.lines, research: research.lines } });
  ok('the model is told what the person already has, and the research, as data', /WHAT THE PERSON ALREADY HAS/.test(user) && /RESEARCH \(web results/.test(user) && /never cite anything else/.test(user));
  ok('the prompt defines the idea and how to explore', /- idea: a possibility to explore/.test(PR.REPRESENT_SYSTEM) && /EXPLORING\./.test(PR.REPRESENT_SYSTEM) && /never pick a winner/.test(PR.REPRESENT_SYSTEM));
  const told = (research) => K.contractText({ ...A.allocate({ said: 'Explore new product opportunities for Socria.', rep: empty() }).draft.contract, exploration: { ...A.allocate({ said: 'Explore new product opportunities for Socria.', rep: empty() }).draft.contract.exploration, research } });
  ok('the contract says what the ideas may draw on: with no research, every other idea is a suggestion', /no research is available for this, so every other idea is your suggestion/.test(told('workspace')) && /cite nothing else/.test(told('external')));
}

console.log('\n=== divergent, then convergent, on the same canvas ===');
{
  const board = BOARD();
  const first = A.allocate({ said: 'Explore new product opportunities for Socria.', rep: empty() }).draft.contract.exploration;
  const later = A.allocate({ said: 'Develop the most practical ideas', rep: board, idea: { move: 'practical', target: [] } }).draft.contract.exploration;
  ok('it begins divergent and turns convergent when the person starts judging', first.thinking === 'diverge' && later.thinking === 'converge' && later.evaluate === true && first.evaluate === false);
  const back = A.allocate({ said: 'Give me a completely different direction.', rep: board, idea: { move: 'diverge', target: [] } }).draft.contract.exploration;
  ok('…and the person can turn it back at any time', back.thinking === 'diverge' && back.novelty === 'far');
}

console.log(`\nnew-logos-ideas: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
