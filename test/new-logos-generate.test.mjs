// test/new-logos-generate.test.mjs — GENERATIVE EXPLORATION (docs/NEW-LOGOS.md, "Generative exploration").
//
// Generation is not a mode: asking for names, lines, terms, concepts, narratives or solutions is recognised from the
// words, allocated by the cognitive allocator (the move, what the candidates are, how many directions and candidates,
// the steering, what to avoid, the leanings and how open to keep it), carried out through the operation engine, and
// held by the validator to its allocation. These are the deterministic tests: the candidate component, the creative
// preferences (said and inferred), recognition across domains, every phrasing, what is done locally and undoably, the
// generation rules through whole turns, and where candidates are placed.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Rep: R, Cmd, Intent: I, Canvas: Cv, Alloc: A, AllocContract: K, AllocState: S, Gen: G, Prefs: P, Caps, RepLayout: L, Prompt: PR, Outline: OL } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 600) : ''))));
const NOW = 1_800_000_000_000;
const empty = () => R.sanitizeRepresentation({});
const add = (item) => ({ op: 'add', item });
const workspace = (rep, selection = []) => ({ key: 'c:lg_g', rep, layout: Cv.sanitizeLayout({ items: Object.fromEntries(rep.items.map((it, k) => [`r:${it.id}`, { x: (k % 4) * 260, y: Math.floor(k / 4) * 90 }])) }), selection, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 200, h: 56 }), now: NOW });
const interpret = (text, rep, selection = []) => Cmd.interpret(text, workspace(rep, selection));
const turnOf = (said, rep, answer, idea = null, provenance) =>
  A.runTurn({ allocated: A.allocate({ said, rep, ...(idea ? { idea } : {}) }), rep, said, turn: 'm1', ...(provenance ? { provenance } : {}) }, { now: () => NOW, left: () => 50_000, ask: async (o) => (typeof answer === 'function' ? answer(o) : JSON.stringify(answer)) });
const applied = (rep, out) => O.applyRepOps(rep, out.turn.ops, { by: 'ai', at: NOW }).rep;
const byPerson = (rep, ops) => O.applyRepOps(rep, ops, { by: 'person', at: NOW + 1 }).rep;

// a naming collection on the canvas: the objective, two directions, their names
const NAMES = () =>
  O.applyRepOps(
    empty(),
    [
      add({ id: 'g_name', kind: 'goal', text: 'A name for a creative software product' }),
      add({ id: 'i_classical', kind: 'idea', text: 'Classical' }),
      add({ id: 'i_technical', kind: 'idea', text: 'Technical' }),
      add({ id: 'c_lumen', kind: 'candidate', text: 'Lumen', form: 'name', traits: ['latin root', 'short', 'soft'] }),
      add({ id: 'c_opus', kind: 'candidate', text: 'Opus', form: 'name', traits: ['latin root', 'short', 'classical'] }),
      add({ id: 'c_vector', kind: 'candidate', text: 'Vectorworks', form: 'name', traits: ['corporate', 'technical'] }),
      add({ id: 'c_kernel', kind: 'candidate', text: 'Kernel', form: 'name', traits: ['technical', 'short'] }),
      { op: 'relate', from: 'i_classical', to: 'g_name', kind: 'part_of' },
      { op: 'relate', from: 'i_technical', to: 'g_name', kind: 'part_of' },
      { op: 'relate', from: 'c_lumen', to: 'i_classical', kind: 'part_of' },
      { op: 'relate', from: 'c_opus', to: 'i_classical', kind: 'part_of' },
      { op: 'relate', from: 'c_vector', to: 'i_technical', kind: 'part_of' },
      { op: 'relate', from: 'c_kernel', to: 'i_technical', kind: 'part_of' },
    ],
    { by: 'ai', at: NOW }
  ).rep;

console.log('=== the candidate: a possibility that keeps its identity, standing and characteristics ===');
{
  const c = R.sanitizeItem({ id: 'c_x', kind: 'candidate', text: 'Lumen' });
  ok('a candidate with nothing said: a few words read as a name, open, a suggestion', c?.kind === 'candidate' && c.form === 'name' && c.status === 'open' && c.basis === 'suggested');
  ok('…more words read as a concept', R.sanitizeItem({ id: 'c_y', kind: 'candidate', text: 'A studio that learns how you sketch' }).form === 'concept');
  const m = R.sanitizeItem({ id: 'c_m', kind: 'candidate', text: 'Lumen', form: 'name', traits: ['Latin root', 'Latin root', 'short'], meaning: { text: 'Latin for light', checked: true } });
  ok('traits kept short and once each; a meaning is "checked" only when the page it rests on is with it', m.traits.join() === 'latin root,short' && m.meaning.text === 'Latin for light' && m.meaning.checked === false);
  const w = R.sanitizeItem({ id: 'c_w', kind: 'candidate', text: 'Lumen', meaning: { text: 'Latin for light', checked: true }, links: [{ url: 'https://example.org/lumen', title: 'Lumen' }] });
  ok('…with a real page, checked', w.meaning.checked === true && w.links.length === 1);
  const brief = R.briefOf(NAMES(), {});
  ok('the model is told each candidate’s form, standing, direction and traits', /c_lumen · candidate name \[open\]/.test(brief) && /in i_classical/.test(brief) && /traits: latin root, short, soft/.test(brief), brief.slice(0, 800));
  const rep = NAMES();
  const mine = byPerson(rep, [{ op: 'status', id: 'c_lumen', status: 'shortlisted' }, { op: 'status', id: 'c_vector', status: 'rejected' }]);
  ok('the person shortlists and sets aside (each kept in its history)', R.itemById(mine, 'c_lumen').status === 'shortlisted' && R.itemById(mine, 'c_vector').status === 'rejected' && R.itemById(mine, 'c_vector').was?.length === 1);
  const ai = O.applyRepOps(rep, [{ op: 'status', id: 'c_opus', status: 'shortlisted' }, { op: 'status', id: 'c_kernel', status: 'rejected' }], { by: 'ai', at: NOW + 2 });
  ok('the assistant never shortlists; it sets aside only what it is asked to', R.itemById(ai.rep, 'c_opus').status === 'open' && ai.skipped.some((s) => /only the person shortlists/.test(s.why)) && R.itemById(ai.rep, 'c_kernel').status === 'rejected');
  ok('a set-aside candidate no longer stands; its standing in words', !R.stands(R.itemById(mine, 'c_vector')) && R.standingWords(R.itemById(mine, 'c_lumen')) === 'Shortlisted');
}

console.log('\n=== preferences: what was said, what is inferred, and never confused ===');
{
  let c = S.mergeCreative(undefined, { dims: [{ low: 'Playful', high: 'Sophisticated' }, { low: 'Literal', high: 'Abstract' }] }, NOW);
  ok('poles proposed for the task, each leaning neither way at first', c.dims.length === 2 && c.dims.every((d) => d.at === 0.5));
  c = S.mergeCreative(c, { at: { [c.dims[0].id]: 0.9 } }, NOW);
  ok('the person moves a pole: it is theirs', c.dims[0].at === 0.9 && c.dims[0].set === true);
  c = S.mergeCreative(c, { dims: [{ low: 'Soft', high: 'Assertive' }, { low: 'Modern', high: 'Classical' }] }, NOW);
  ok('new poles proposed later never replace the person’s own lean', c.dims.some((d) => d.low === 'Playful' && d.at === 0.9) && c.dims.some((d) => d.low === 'Soft') && !c.dims.some((d) => d.low === 'Literal'), JSON.stringify(c.dims));
  c = S.mergeCreative(c, { say: ['more sophisticated', 'shorter'] }, NOW);
  c = S.mergeCreative(c, { say: ['less sophisticated'] }, NOW);
  ok('said in words, kept as said; "less X" replaces "more X"', c.said.join('|') === 'shorter|less sophisticated', c.said.join('|'));
  c = S.mergeCreative(c, { avoid: ['corporate'], unsay: ['shorter'] }, NOW);
  ok('what to avoid, and taking something back', c.avoid.join() === 'corporate' && c.said.join() === 'less sophisticated');
  const rep = byPerson(NAMES(), [
    { op: 'status', id: 'c_lumen', status: 'shortlisted' },
    { op: 'status', id: 'c_opus', status: 'shortlisted' },
    { op: 'status', id: 'c_vector', status: 'rejected' },
    { op: 'status', id: 'c_kernel', status: 'rejected' },
  ]);
  const v = P.prefsOf(rep);
  ok('inferred: a leaning towards what was shortlisted', v.likes.includes('latin root') && v.likes.includes('short'), JSON.stringify(v));
  ok('…and away from what was set aside more than once and never kept (one rejection says nothing about every trait)', v.dislikes.join() === 'technical' && !v.dislikes.includes('corporate') && !v.dislikes.includes('short'), JSON.stringify(v.dislikes));
  const said = O.applyRepOps(rep, [{ op: 'allocate', set: { creative: { say: ['more technical'] } } }], { by: 'person', at: NOW + 5 }).rep;
  ok('what was said wins: an inferred leaning that conflicts with it is dropped', !P.prefsOf(said).dislikes.includes('technical'));
  const reset = O.applyRepOps(rep, [{ op: 'allocate', set: { creative: { reset: 'inferred' } } }], { by: 'person', at: NOW + 10 }).rep;
  ok('reset: what was inferred until now counts for nothing; what was said stays', P.prefsOf(reset).likes.length === 0 && P.prefsOf(reset).dislikes.length === 0);
  ok('the poles in words, only where they lean', P.steerWords([{ id: 'a', low: 'Playful', high: 'Sophisticated', at: 0.9 }, { id: 'b', low: 'Soft', high: 'Assertive', at: 0.55 }]).join() === 'clearly sophisticated rather than playful');
  ok('a characteristic named in words matches by traits or words', P.matchesTrait({ text: 'Vectorworks', traits: ['corporate'] }, 'corporate') && !P.matchesTrait({ text: 'Lumen', traits: ['soft'] }, 'corporate') && P.matchesTrait({ text: 'Lumen AI', traits: [] }, 'sounds like AI'));
  ok('preferences belong to the workspace (undone like anything else)', !!O.applyRepOps(empty(), [{ op: 'allocate', set: { creative: { say: ['shorter'] } } }], { by: 'person', at: NOW }).rep.allocation?.creative);
}

console.log('\n=== recognised, not switched on: generation across domains ===');
{
  const gen = (said, rep = empty(), extra = {}) => A.allocate({ said, rep, ...extra }).draft.contract.generation;
  const cases = [
    ['naming', 'I need a name for a new creative software product. Something sophisticated, short, and memorable.', 'name'],
    ['company name', 'What should we call our bakery?', 'name'],
    ['brand directions', 'Help me discover brand directions for a climbing gym.', 'concept'],
    ['campaign concepts', 'Generate campaign concepts for a new running shoe.', 'concept'],
    ['headlines', 'Give me alternative headlines for this article.', 'phrase'],
    ['terminology', 'Find terminology for the parts of our onboarding flow.', 'term'],
    ['design concepts', 'Explore design concepts for a reading app.', 'concept'],
    ['narratives', 'I need narratives for a short film about memory.', 'narrative'],
    ['slogans', 'Some slogans for a community garden?', 'phrase'],
    ['alternative solutions', 'Generate alternative solutions to our queueing problem.', 'solution'],
  ];
  for (const [domain, said, form] of cases) {
    const g = gen(said);
    ok(`${domain}: generation of ${form}s, a first collection`, g && g.move === 'generate' && g.form === form, JSON.stringify(g));
  }
  ok('not generation: a fact, an explanation, a brainstorm of ideas', !gen('What is the capital of Japan?') && !gen('Explain supply and demand') && !gen('I need ideas for a marketing campaign.') && !gen('What is the name of the largest moon of Saturn?'));
  const n = gen('I need a name for a new creative software product. Something sophisticated, short, and memorable.');
  ok('names: several directions of a few each, a light collection', n.directions === 4 && n.each === 4);
  const cc = gen('Generate campaign concepts for a new running shoe.');
  ok('concepts: fewer, because each says more', cc.directions === 3 && cc.each === 2);
  ok('asked for a couple: fewer directions; asked for lots: more', gen('Just a couple of names for my band').directions === 2 && gen('Give me lots of names for my band').directions === 5);
  ok('inspired by something: the field, and research where it is available', gen('Give me names inspired by Latin').field === 'latin' && gen('Give me names inspired by Latin').research === 'external');
  const withDims = O.applyRepOps(NAMES(), [{ op: 'allocate', set: { creative: { say: ['shorter'], avoid: ['corporate'], dims: [{ low: 'Playful', high: 'Sophisticated' }, { low: 'Modern', high: 'Classical' }] } } }], { by: 'ai', at: NOW }).rep;
  const rep = O.applyRepOps(withDims, [{ op: 'allocate', set: { creative: { at: { [withDims.allocation.creative.dims[0].id]: 0.85 } } } }], { by: 'person', at: NOW }).rep;
  const liked = byPerson(rep, [{ op: 'status', id: 'c_lumen', status: 'shortlisted' }, { op: 'status', id: 'c_opus', status: 'shortlisted' }]);
  const st = gen('More sophisticated', liked, { idea: { move: 'steer', target: [], steer: 'more sophisticated' } });
  ok('a steered round: what was said, then the poles, then the steer; what to avoid', st.move === 'steer' && st.steer[0] === 'shorter' && st.steer.some((x) => /sophisticated rather than playful/.test(x)) && st.steer.includes('more sophisticated') && st.avoid.join() === 'corporate', JSON.stringify(st));
  ok('…the leaning inferred from the shortlist, with one candidate kept outside it', st.lean.includes('latin root') && st.open === 1, JSON.stringify(st));
  const vy = gen('More like this one', NAMES(), { idea: { move: 'vary', target: ['r:c_lumen'] } });
  ok('variations: around the one selected, a few, close to it', vy.move === 'vary' && vy.directions === 0 && vy.each === 4 && vy.form === 'name' && vy.reach === 'close');
  const cp = A.allocate({ said: 'Compare my shortlisted names', rep: NAMES(), idea: { move: 'compare', target: ['r:c_lumen', 'r:c_opus'] } }).draft.contract;
  ok('a comparison: judging wanted now, one table allowed', cp.generation.evaluate === true && K.rank('visual', cp.levels.visual) >= K.rank('visual', 'diagram'));
  ok('the person chooses: candidates laid out, never one picked', n && A.allocate({ said: 'I need a name for my studio', rep: empty() }).draft.contract.responsibility === 'collaborate');
  const text = K.contractText({ ...A.allocate({ said: 'Make these sound less like AI companies', rep: liked, idea: { move: 'steer', target: ['r:c_kernel'], steer: 'less like AI companies' } }).draft.contract });
  ok('the model is told the move, the form, the steering, what to avoid and the leaning, in words', /generation \(steer\)/.test(text) && /candidates are names/.test(text) && /steering \(what the person said comes first/.test(text) && /never propose: corporate/.test(text) && /leaning \(inferred/.test(text) && /research: none is available|research: what is listed/.test(text), text);
  ok('exploration and generation never both: a request is one or the other', !A.allocate({ said: 'I need a name for my studio', rep: empty() }).draft.contract.exploration);
}

console.log('\n=== every generative operation, in ordinary words ===');
{
  const cases = [
    ['Give me names inspired by Latin.', 'generate'],
    ['More like this one.', 'vary'],
    ['Make these sound less like AI companies.', 'steer'],
    ['Combine these two.', 'blend'],
    ['Find something shorter.', 'steer'],
    ['Generate a completely different direction.', 'direction'],
    ['Remove everything that sounds corporate.', 'exclude'],
    ['Keep these five.', 'shortlist'],
    ['Compare my shortlisted names.', 'compare'],
    ['What does this word actually mean?', 'meaning'],
    ['Find historical terminology related to this concept.', 'generate'],
    ['Check whether these names are already being used.', 'check'],
    ['Start over without losing my shortlist.', 'restart'],
    ['More sophisticated', 'steer'],
    ['Less corporate', 'steer'],
    ['Similar to this, but less obvious', 'vary'],
    ['Surprise me', 'surprise'],
    ['Not this one', 'reject'],
    ['Bring this back', 'restore'],
    ['Drop the technical direction', 'drop-direction'],
    ['Reset my preferences', 'reset'],
    ['Combine the sophistication of this name with the simplicity of that one', 'blend'],
    ['Give me more', 'more'],
    ['Move these into the classical direction', 'regroup'],
  ];
  for (const [said, act] of cases) ok(`“${said}” → ${act}`, G.readGen(said)?.act === act, JSON.stringify(G.readGen(said)));
  ok('what is kept and what changes, read from the words', G.readGen('Similar to this, but less obvious').change === 'less obvious' && G.readGen('Keep the sound but change the meaning').keep === 'sound');
  ok('the source named, and what kind of candidate', G.readGen('Give me names inspired by Latin.').field === 'Latin' && G.readGen('Give me names inspired by Latin.').form === 'name' && G.readGen('Find historical terminology related to this concept.').form === 'term');
  ok('what to set aside, by its characteristic', G.readGen('Remove everything that sounds corporate.').what === 'corporate');
  ok('the shortlist named for a comparison', G.readGen('Compare my shortlisted names.').shortlist === true);
  ok('through the one Omnibox reader, to the one command', I.readIntent('More like this one.').steps?.[0]?.command === 'generate' && I.readIntent('Keep these five.').steps?.[0]?.command === 'generate');
  ok('ideas stay with the idea operations; ordinary words stay what they were', I.readIntent('Combine these two ideas.').steps?.[0]?.command === 'ideate' && I.readIntent('Keep this idea for later.').steps?.[0]?.command === 'ideate' && G.readGen('Explain supply and demand') === null && G.readGen('What is the capital of Japan?') === null);
}

console.log('\n=== resolved against the canvas: done here when nothing needs thought ===');
{
  const rep = NAMES();
  const sl = interpret('Keep these five.', rep, ['r:c_lumen', 'r:c_opus']);
  ok('“Keep these five”: shortlisted here, no request', sl.kind === 'plan' && !sl.plan.ask && sl.plan.rep.length === 2 && sl.plan.rep.every((o) => o.op === 'status' && o.status === 'shortlisted'));
  const rj = interpret('Not this one', rep, ['r:c_vector']);
  ok('“Not this one”: set aside, no request', rj.kind === 'plan' && !rj.plan.ask && rj.plan.rep[0].status === 'rejected');
  const back = byPerson(rep, [{ op: 'status', id: 'c_vector', status: 'rejected' }]);
  ok('“Bring this back”: open again', interpret('Bring this back', back, ['r:c_vector']).plan?.rep?.[0]?.status === 'open');
  const ex = interpret('Remove everything that sounds corporate.', rep, []);
  ok('“Remove everything that sounds corporate”: what matches by its traits set aside here, and avoided from now on', ex.kind === 'plan' && !ex.plan.ask && ex.plan.rep.some((o) => o.op === 'allocate' && o.set.creative.avoid[0] === 'corporate') && ex.plan.rep.filter((o) => o.op === 'status').map((o) => o.id).join() === 'c_vector', JSON.stringify(ex.plan));
  const ex2 = interpret('Remove everything that sounds old-fashioned.', rep, []);
  ok('…nothing matching by traits: noted, and the assistant asked which do', ex2.plan.ask?.task?.idea?.move === 'exclude' && ex2.plan.rep.some((o) => o.op === 'allocate'));
  const dd = interpret('Drop the technical direction', rep, []);
  ok('“Drop the technical direction”: its open candidates set aside, the direction avoided, the column folded away', dd.kind === 'plan' && dd.plan.rep.filter((o) => o.op === 'status').length === 2 && dd.plan.rep[0].set.creative.avoid[0] === 'Technical' && Object.values(dd.plan.layout.groups).some((g) => g?.collapsed && /Technical/.test(g.name)), JSON.stringify(dd.plan).slice(0, 300));
  const rg = Cmd.commandById('generate').plan(workspace(rep, ['r:c_kernel']), { act: 'regroup', refs: ['r:c_kernel'], into: 'r:i_classical' });
  ok('dropped on a direction: moved into it (its old direction let go), placed at the foot of the column', rg.rep.some((o) => o.op === 'unrelate' && o.to === 'i_technical') && rg.rep.some((o) => o.op === 'relate' && o.to === 'i_classical') && rg.layout.items['r:c_kernel'].x === workspace(rep).layout.items['r:i_classical'].x, JSON.stringify(rg));
  const rs = interpret('Reset my preferences', rep, []);
  ok('“Reset my preferences”: what was inferred set aside, here', rs.plan.rep[0].set.creative.reset === 'inferred' && !rs.plan.ask);
  const kept = byPerson(rep, [{ op: 'status', id: 'c_lumen', status: 'shortlisted' }]);
  const so = interpret('Start over without losing my shortlist.', kept, []);
  const folded = Object.values(so.plan.layout.groups).find((g) => g?.collapsed);
  ok('“Start over without losing my shortlist”: everything else folded into one tile, the shortlist kept in view, a fresh collection asked for', so.plan.ask?.task?.idea?.move === 'generate' && so.plan.ask.task.idea.fresh === true && folded?.name === 'Earlier round' && !so.plan.layout.items?.['r:c_lumen']?.group, JSON.stringify(so.plan).slice(0, 400));
  const steer = interpret('More sophisticated', O.applyRepOps(rep, [{ op: 'allocate', set: { creative: { dims: [{ low: 'Playful', high: 'Sophisticated' }] } } }], { by: 'ai', at: NOW }).rep, []);
  ok('“More sophisticated”: the preference noted and the pole nudged here, then a round steered by it', steer.plan.rep[0].set.creative.say[0] === 'more sophisticated' && Object.values(steer.plan.rep[0].set.creative.at)[0] === 0.75 && steer.plan.ask.task.idea.move === 'steer' && steer.plan.ask.task.idea.steer === 'more sophisticated');
  const lt = interpret('Make these sound less like AI companies.', rep, ['r:c_kernel', 'r:c_vector']);
  ok('“Make these sound less like AI companies”: steered around those two', lt.plan.ask.task.idea.move === 'steer' && lt.plan.ask.task.idea.target.length === 2 && lt.plan.ask.task.idea.steer === 'less like AI companies');
  const plain = R.sanitizeRepresentation({ items: [{ id: 's_x', kind: 'statement', text: 'Elasticity is how much demand responds to price.', role: 'answer', basis: 'known' }] });
  const lt2 = interpret('Less technical', plain, ['r:s_x']);
  ok('“Less technical” with nothing generative here: what it always was (words for the assistant, about the selection)', lt2.kind === 'plan' && lt2.plan.ask?.text === 'Less technical' && !lt2.plan.ask.task && lt2.plan.ask.refs.join() === 'r:s_x', JSON.stringify(lt2).slice(0, 200));
  ok('“Make this simpler” with nothing generative here: still the allocation control', interpret('Make this simpler', plain, ['r:s_x']).plan?.command === 'allocate', JSON.stringify(interpret('Make this simpler', plain, ['r:s_x'])).slice(0, 200));
  const ms = interpret('Make these simpler', rep, ['r:c_vector', 'r:c_kernel']);
  ok('“Make these simpler” on candidates: simpler ones asked for beside them, never their words rewritten', ms.kind === 'plan' && ms.plan.ask?.task?.idea?.move === 'steer' && ms.plan.ask.task.idea.steer === 'simpler' && ms.plan.ask.task.idea.target.length === 2, JSON.stringify(ms).slice(0, 300));
  const vy = interpret('More like this one.', rep, ['r:c_lumen']);
  ok('“More like this one”: variations of it asked for', vy.plan.ask.task.idea.move === 'vary' && vy.plan.ask.task.idea.target.join() === 'r:c_lumen');
  const bl = interpret('Combine these two.', rep, ['r:c_lumen', 'r:c_kernel']);
  ok('“Combine these two” on candidates: a blend of both', bl.plan.ask.task.idea.move === 'blend' && bl.plan.ask.task.idea.target.length === 2);
  const ideas = R.sanitizeRepresentation({ items: [{ id: 'i_a', kind: 'idea', text: 'Decision rooms' }, { id: 'i_b', kind: 'idea', text: 'Learning that sticks' }] });
  ok('…on ideas: the idea combination; on equations: the system it always was', interpret('Combine these two.', ideas, ['r:i_a', 'r:i_b']).plan?.ask?.task?.idea?.move === 'combine');
  ok('“Generate a completely different direction”: one new direction', interpret('Generate a completely different direction.', rep, []).plan.ask.task.idea.move === 'direction');
  ok('“Compare my shortlisted names”: needs two on the shortlist', 'error' in (interpret('Compare my shortlisted names.', kept, []).plan ?? { error: 1 }) || interpret('Compare my shortlisted names.', kept, []).kind !== 'plan');
  const two = byPerson(kept, [{ op: 'status', id: 'c_opus', status: 'shortlisted' }]);
  ok('…with two: compared', interpret('Compare my shortlisted names.', two, []).plan.ask.task.idea.target.join() === 'r:c_lumen,r:c_opus');
  ok('“What does this word actually mean?”: asked about the one selected', interpret('What does this word actually mean?', rep, ['r:c_lumen']).plan.ask.task.idea.move === 'meaning');
  ok('“Check whether these names are already being used”: the selection, or the shortlist', interpret('Check whether these names are already being used.', two, []).plan.ask.task.idea.target.join() === 'r:c_lumen,r:c_opus');
  ok('“Find historical terminology related to this concept”: terms, from that field, about what is selected', (() => { const p = interpret('Find historical terminology related to this concept.', rep, ['r:c_lumen']).plan.ask.task.idea; return p.move === 'generate' && p.form === 'term' && /historical/.test(p.field) && p.target.join() === 'r:c_lumen'; })());
  // the action bar and dropping one on another make the same moves
  const offered = Cmd.offered(workspace(rep, ['r:c_lumen'])).map((c) => c.id);
  ok('a selected candidate offers its operations first (More like this, Shortlist)', ['vary-candidates', 'shortlist-candidates'].every((id) => offered.slice(0, 5).includes(id)), offered.join());
  ok('two selected offer Blend and Compare', ['blend-candidates', 'compare-candidates'].every((id) => Cmd.offered(workspace(rep, ['r:c_lumen', 'r:c_opus'])).map((c) => c.id).includes(id)));
  ok('the action bar and the Omnibox make the same move', JSON.stringify(Cmd.commandById('vary-candidates').plan(workspace(rep, ['r:c_lumen']), { refs: ['r:c_lumen'] }).ask.task) === JSON.stringify(vy.plan.ask.task));
  ok('dropping one candidate on another offers a blend (never by overlap alone); on a direction, a move into it', Caps.dropFor(R.itemById(rep, 'c_lumen'), R.itemById(rep, 'c_opus'))?.op === 'blend-candidates' && Caps.dropFor(R.itemById(rep, 'c_kernel'), R.itemById(rep, 'i_classical'))?.op === 'move-to-direction');
  ok('“Develop this into a brand direction”: developed toward a brand', I.readIntent('Develop this into a brand direction.').steps?.[0]?.args?.toward === 'brand' && interpret('Develop this into a brand direction.', rep, ['r:c_lumen']).plan?.ask?.task?.idea?.toward === 'brand');
  ok('a name develops into a brand direction', Cmd.commandById('develop-candidate').plan(workspace(rep, ['r:c_lumen']), { refs: ['r:c_lumen'] }).ask?.task?.idea?.toward === 'brand');
  ok('Steer opens the steering beside the selection (no request)', Cmd.commandById('steer-candidates').plan(workspace(rep, ['r:c_lumen']), { refs: ['r:c_lumen'] }).ui?.[0]?.do === 'steer');
}

console.log('\n=== a whole turn: the validator holds a collection to its allocation ===');
{
  const said = 'I need a name for a new creative software product. Something sophisticated, short, and memorable.';
  const dirs = { Classical: ['Lumen', 'Opus', 'Aurea', 'Verso', 'Atrium'], Technical: ['Vector', 'Kernel', 'Lattice', 'Syntax'], Abstract: ['Ovo', 'Tessel', 'Ilo', 'Mira'], Expressive: ['Brio', 'Flourish', 'Verve', 'Spark'] };
  const ops = [add({ id: 'g_name', kind: 'goal', text: 'A name for a creative software product' })];
  for (const [d, names] of Object.entries(dirs)) {
    const did = `i_${d.toLowerCase()}`;
    ops.push(add({ id: did, kind: 'idea', text: d }));
    names.forEach((n, k) => {
      ops.push(add({ id: `c_${d.slice(0, 3).toLowerCase()}${k}`, kind: 'candidate', text: n, traits: ['short'], status: k === 0 ? 'shortlisted' : undefined }));
      ops.push({ op: 'relate', from: `c_${d.slice(0, 3).toLowerCase()}${k}`, to: did, kind: 'part_of' });
    });
  }
  ops.push(add({ id: 'c_dup', kind: 'candidate', text: 'lumen' }), { op: 'relate', from: 'c_dup', to: 'i_classical', kind: 'part_of' });
  ops.push(add({ id: 'c_corp', kind: 'candidate', text: 'Synergy Systems', traits: ['corporate'] }), { op: 'relate', from: 'c_corp', to: 'i_technical', kind: 'part_of' });
  ops.push(add({ id: 'c_mean', kind: 'candidate', text: 'Lucerna', meaning: { text: 'Latin for lamp', checked: true } }), { op: 'relate', from: 'c_mean', to: 'i_classical', kind: 'part_of' });
  const rep0 = O.applyRepOps(empty(), [{ op: 'allocate', set: { creative: { avoid: ['corporate'] } } }], { by: 'person', at: NOW }).rep;
  const answer = { read: { kind: 'creative' }, ops, steer: [{ low: 'Playful', high: 'Sophisticated' }, { low: 'Literal', high: 'Abstract' }, { low: 'Soft', high: 'Assertive' }] };
  const out = await turnOf(said, rep0, answer);
  const rep = applied(rep0, out);
  const cands = rep.items.filter((i) => i.kind === 'candidate');
  const shown = cands.filter((i) => !i.alloc?.attention);
  ok('a collection: the objective, four directions, the candidates in them', out.ok && rep.items.filter((i) => i.kind === 'idea').length === 4 && !!R.itemById(rep, 'g_name'), JSON.stringify(out.findings));
  ok('the counts hold: at most four in view in each direction, the rest folded within reach', ['i_classical', 'i_technical', 'i_abstract', 'i_expressive'].every((d) => shown.filter((c) => rep.relations.some((r) => r.from === c.id && r.to === d && r.kind === 'part_of')).length <= 4) && cands.some((c) => c.alloc?.attention === 'expandable'));
  ok('new candidates are new: the repeat left out', !R.itemById(rep, 'c_dup') && out.findings.some((f) => f.kind === 'redundant'));
  ok('…never what the person asked to avoid', !R.itemById(rep, 'c_corp') && out.findings.some((f) => /asked to avoid/.test(f.say)));
  ok('every candidate open (only the person shortlists), with the generation context it was made under', cands.every((c) => c.status === 'open') && cands.every((c) => /^generate/.test(c.gen ?? '')));
  ok('a meaning called checked with no research behind it: shown as not checked', R.itemById(rep, 'c_mean').meaning.checked === false);
  ok('directions part of the objective (placement follows)', rep.items.filter((i) => i.kind === 'idea').every((d) => rep.relations.some((r) => r.from === d.id && r.to === 'g_name' && r.kind === 'part_of')));
  ok('the steering poles the model chose for this task, kept with the workspace', rep.allocation?.creative?.dims?.length === 3 && rep.allocation.creative.dims[0].low === 'Playful' && rep.allocation.creative.avoid.join() === 'corporate', JSON.stringify(rep.allocation));
  ok('no density cap folds a collection of words: its own caps govern', !out.findings.some((f) => f.kind === 'excess' && /on the canvas at once/.test(f.say)));

  // one direction only: asked once more
  const lone = { read: { kind: 'creative' }, ops: [add({ id: 'i_one', kind: 'idea', text: 'Classical' }), add({ id: 'c_a', kind: 'candidate', text: 'Lumen' }), add({ id: 'c_b', kind: 'candidate', text: 'Opus' }), { op: 'relate', from: 'c_a', to: 'i_one', kind: 'part_of' }, { op: 'relate', from: 'c_b', to: 'i_one', kind: 'part_of' }] };
  const calls = [];
  await turnOf(said, empty(), (o) => (calls.push(o), JSON.stringify(lone)));
  ok('a first collection with one direction: asked once more for genuinely different ones', calls.length === 2 && /genuinely different creative directions/.test(calls[1].note));

  // variations
  const board = NAMES();
  const vary = { read: { kind: 'creative' }, ops: [add({ id: 'c_v1', kind: 'candidate', text: 'Lumina', status: 'shortlisted' }), add({ id: 'c_v2', kind: 'candidate', text: 'Luma' }), add({ id: 'c_v3', kind: 'candidate', text: 'Lumen' }), { op: 'update', id: 'c_lumen', text: 'Lumen Pro' }] };
  const vo = await turnOf('More like this one.', board, vary, { move: 'vary', target: ['r:c_lumen'] });
  const vr = applied(board, vo);
  ok('variations: each derived from what it varies (labelled), open, the original untouched', ['c_v1', 'c_v2'].every((id) => vr.relations.some((r) => r.from === id && r.to === 'c_lumen' && r.kind === 'derives' && r.label === 'variation')) && R.itemById(vr, 'c_v1').status === 'open' && R.itemById(vr, 'c_lumen').text === 'Lumen', JSON.stringify(vo.findings));
  ok('…never the one it varies, again', !R.itemById(vr, 'c_v3'));
  const two = { read: { kind: 'creative' }, ops: [add({ id: 'c_k1', kind: 'candidate', text: 'Kernal' }), add({ id: 'c_o1', kind: 'candidate', text: 'Opia' })] };
  const tw = applied(board, await turnOf('More like these', board, two, { move: 'vary', target: ['r:c_kernel', 'r:c_opus'] }));
  ok('several varied together: each new one derived from the one it is most like', tw.relations.some((r) => r.from === 'c_k1' && r.to === 'c_kernel') && tw.relations.some((r) => r.from === 'c_o1' && r.to === 'c_opus'));
  // a blend
  const blend = { read: { kind: 'creative' }, ops: [add({ id: 'c_bl', kind: 'candidate', text: 'Lumik', detail: 'The softness of Lumen with the precision of Kernel.' })] };
  const br = applied(board, await turnOf('Combine these two.', board, blend, { move: 'blend', target: ['r:c_lumen', 'r:c_kernel'] }));
  ok('a blend: derived from both', ['c_lumen', 'c_kernel'].every((p) => br.relations.some((r) => r.from === 'c_bl' && r.to === p && r.kind === 'derives' && r.label === 'blend')));
  // shorter
  const shorter = { read: { kind: 'creative' }, ops: [add({ id: 'c_s1', kind: 'candidate', text: 'Vex' }), add({ id: 'c_s2', kind: 'candidate', text: 'Vectorworksly' })] };
  const sr = applied(board, await turnOf('Find something shorter.', board, shorter, { move: 'steer', target: ['r:c_vector'], steer: 'shorter' }));
  ok('“shorter” is shorter: what is not is left out', !!R.itemById(sr, 'c_s1') && !R.itemById(sr, 'c_s2'));
  // a comparison
  const scored = { read: { kind: 'creative' }, ops: [add({ id: 'p_cmp', kind: 'matrix', text: 'Comparing the shortlist', columns: ['Name', 'Sound', 'Memorable'], rows: [['Lumen', '8/10', '9/10'], ['Opus', '7/10', '8/10']] })] };
  const worded = { read: { kind: 'creative' }, ops: [add({ id: 'p_cmp', kind: 'matrix', text: 'Comparing the shortlist', columns: ['Name', 'How it sounds', 'What it suggests'], rows: [['Lumen', 'Soft, two syllables', 'Light, clarity'], ['Opus', 'Round, emphatic', 'A body of work']] })] };
  const cmpCalls = [];
  const co = await turnOf('Compare my shortlisted names.', board, (o) => (cmpCalls.push(o), JSON.stringify(o.attempt === 0 ? scored : worded)), { move: 'compare', target: ['r:c_lumen', 'r:c_opus'] });
  const table = applied(board, co).items.find((i) => i.kind === 'matrix');
  ok('a comparison with invented scores: asked once more for words', cmpCalls.length === 2 && /scores with nothing behind them/.test(cmpCalls[1].note), JSON.stringify(co.findings));
  ok('…the letters counted by the engine, not the model', table && table.prim.data.columns.some((c) => c.name === 'Letters') && JSON.stringify(table.prim.data.rows).includes('"5"') && JSON.stringify(table.prim.data.rows).includes('"4"'), JSON.stringify(table?.prim?.data).slice(0, 400));
  // setting aside what matches
  const kept = byPerson(board, [{ op: 'status', id: 'c_kernel', status: 'shortlisted' }]);
  const exa = { read: { kind: 'creative' }, ops: [{ op: 'status', id: 'c_vector', status: 'rejected' }, { op: 'status', id: 'c_kernel', status: 'rejected' }, { op: 'update', id: 'c_lumen', text: 'Lumen X' }, add({ id: 'c_new', kind: 'candidate', text: 'Novel' })] };
  const eo = await turnOf('Remove everything that sounds old-fashioned.', kept, exa, { move: 'exclude', target: ['r:c_vector', 'r:c_lumen', 'r:c_opus'] });
  const er = applied(kept, eo);
  ok('setting aside: only open candidates, only set aside; nothing else changes, nothing added', R.itemById(er, 'c_vector').status === 'rejected' && R.itemById(er, 'c_kernel').status === 'shortlisted' && R.itemById(er, 'c_lumen').text === 'Lumen' && !R.itemById(er, 'c_new'), JSON.stringify(eo.findings));
  const none = await turnOf('Remove everything that sounds old-fashioned.', kept, { read: { kind: 'creative' }, ops: [] }, { move: 'exclude', target: ['r:c_opus'] });
  ok('…and finding nothing to set aside is an answer too', none.ok && !none.findings.some((f) => f.kind === 'under'));
  // what a word means
  const mean = { read: { kind: 'creative' }, ops: [{ op: 'update', id: 'c_lumen', set: { meaning: { text: 'From Latin lumen, light', checked: true }, text: 'Lumen!' } }] };
  const mo = await turnOf('What does this word actually mean?', board, mean, { move: 'meaning', target: ['r:c_lumen'] });
  const ml = R.itemById(applied(board, mo), 'c_lumen');
  ok('what it means: only its meaning set, and not checked without research', ml.meaning?.text === 'From Latin lumen, light' && ml.meaning.checked === false && ml.text === 'Lumen', JSON.stringify(ml));
  const prov = { drawn: new Set(), urls: new Set(['https://example.org/lumen']) };
  const mo2 = await turnOf('What does this word actually mean?', board, { read: { kind: 'creative' }, ops: [{ op: 'update', id: 'c_lumen', set: { meaning: { text: 'Latin: light, a source of light', checked: true }, links: [{ url: 'https://example.org/lumen', title: 'Lumen' }] } }] }, { move: 'meaning', target: ['r:c_lumen'] }, prov);
  ok('…checked when it rests on a page that was given', R.itemById(applied(board, mo2), 'c_lumen').meaning.checked === true);
}

console.log('\n=== spatial: directions as columns, variations beside what they grew from ===');
{
  const rep = NAMES();
  const lay = L.placeRep(Cv.sanitizeLayout({}), rep, rep.items.map((i) => i.id), [], (ref) => L.estimateSize(R.itemById(rep, ref.slice(2))));
  const at = (id) => lay.items[`r:${id}`];
  ok('the objective heads the collection; the directions run beneath it, left to right', at('i_classical').y > at('g_name').y && at('i_technical').x > at('i_classical').x && at('i_technical').y === at('i_classical').y, JSON.stringify(lay.items));
  ok('each direction’s candidates beneath it, in its column', at('c_lumen').x === at('i_classical').x && at('c_opus').y > at('c_lumen').y && at('c_kernel').x === at('i_technical').x);
  const more = O.applyRepOps(rep, [add({ id: 'c_v1', kind: 'candidate', text: 'Lumina' }), { op: 'relate', from: 'c_v1', to: 'c_lumen', kind: 'derives', label: 'variation' }], { by: 'ai', at: NOW }).rep;
  const lay2 = L.placeRep(lay, more, ['c_v1'], [], (ref) => L.estimateSize(R.itemById(more, ref.slice(2))));
  const v = lay2.items['r:c_v1'];
  const right = Math.max(...['i_classical', 'i_technical', 'c_lumen', 'c_opus', 'c_vector', 'c_kernel'].map((id) => at(id).x + L.estimateSize(R.itemById(rep, id)).w));
  ok('a variation in the lane to the right of the collection, level with what it grew from', v.x > right && v.y === at('c_lumen').y, JSON.stringify({ v, right, parent: at('c_lumen') }));
  ok('nothing already placed moved', Object.entries(lay.items).every(([r, p]) => lay2.items[r].x === p.x && lay2.items[r].y === p.y));
  const shortlisted = byPerson(rep, [{ op: 'status', id: 'c_lumen', status: 'shortlisted' }]);
  const tree = OL.outlineOf({ title: 'Names', layout: lay, rep: shortlisted, nodes: [], sources: [] });
  ok('the shortlist is always within reach, in the Outline', tree.children.some((n) => n.ref === '@shortlist' && n.refs.join() === 'r:c_lumen'), JSON.stringify(tree.children.map((n) => n.ref)));
  ok('the prompt defines a candidate, how to generate, and the steering poles', /- candidate: a generated possibility/.test(PR.REPRESENT_SYSTEM) && /GENERATING\./.test(PR.REPRESENT_SYSTEM) && /"steer" is optional/.test(PR.REPRESENT_SYSTEM) && /Never present a name as available/.test(PR.REPRESENT_SYSTEM));
}

console.log(`\nnew-logos-generate: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
