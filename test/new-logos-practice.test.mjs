// test/new-logos-practice.test.mjs — adaptive practice: problems made from a seed, checked by the engine, mistakes
// diagnosed, mastery estimated from the attempts, and practice sent back to an earlier skill when mistakes point there.
// Everything deterministic: no request to anyone.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Cmd, Canvas: Cv, Practice: P } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const NOW = 1_800_000_000_000;

function workspace(rep = O.EMPTY_RECORD.rep, selection = [], now = NOW) {
  return { key: 'c:lg_p', rep, layout: Cv.sanitizeLayout({ items: Object.fromEntries(rep.items.map((it, k) => [`r:${it.id}`, { x: 0, y: k * 120 }])) }), selection, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 300, h: 120 }), now };
}
let clock = NOW;
function run(text, rep = O.EMPTY_RECORD.rep, selection = []) {
  clock += 7000;
  const p = Cmd.interpret(text, workspace(rep, selection, clock));
  if (p.kind !== 'plan') return { p, rep };
  const r = O.applyRepOps(rep, p.plan.rep ?? [], { by: 'person', at: clock });
  return { p, rep: r.rep, skipped: r.skipped };
}
const open = (rep) => rep.items.filter((i) => i.kind === 'unknown' && i.id.startsWith('u_pr_'));

console.log('\nproblems from a seed');
{
  const a = P.makeProblem('chain', 2, 4242), b = P.makeProblem('chain', 2, 4242);
  ok('the same skill, level and seed make the same problem (so the answer is never stored)', a.prompt === b.prompt && a.answer === b.answer);
  ok('the id carries what makes it again', P.problemOf(P.problemId(a))?.prompt === a.prompt);
  let allOk = true, bad = '';
  for (const s of Object.keys(P.SKILLS))
    for (const lv of [1, 2, 3])
      for (const seed of [1, 2, 3, 77, 901]) {
        const p = P.makeProblem(s, lv, seed);
        const v = P.checkAnswer(p, p.kind === 'set' ? p.answer.replace(', ', ' or ') : p.answer);
        if (v.correct !== true) ((allOk = false), (bad = `${s} ${lv} ${seed}: ${p.prompt} → ${p.answer}: ${v.message}`));
        for (const w of p.wrong)
          if (P.checkAnswer(p, w.answer).correct === true && w.answer !== p.answer) ((allOk = false), (bad = `${s} ${lv} ${seed}: a listed mistake (${w.answer}) is accepted as correct`));
      }
  ok('every skill, every level, several seeds: the engine accepts its own answer and no listed mistake is accepted', allOk, bad);
}

console.log('\nchecking answers');
{
  const p = { ...P.makeProblem('power', 1, 5), answer: '12*x^3', prompt: 'Differentiate y = 3x^4.', wrong: [{ answer: '12*x^4', cause: 'The power has not been lowered.' }, { answer: '3*x^3', cause: 'The power has not been brought down in front.' }] };
  ok('an equivalent form is accepted (3·4x³)', P.checkAnswer(p, 'my answer is 3*4*x^3').correct === true);
  const w = P.checkAnswer(p, '12x^4');
  ok('a common mistake is named, without giving the answer', w.correct === false && /not been lowered/.test(w.message) && !/12\*?x\^3/.test(w.message), w.message);
  ok('nonsense is said to be unreadable, not wrong', P.checkAnswer(p, 'banana(').correct === null);
  const ch = P.makeProblem('chain', 1, 11);
  const noInner = ch.wrong.find((x) => x.gap === 'chain');
  ok('the chain rule without the inner derivative: named as the chain-rule step', P.checkAnswer(ch, noInner.answer).message.includes('inside'));
  const num = { ...P.makeProblem('integral', 1, 3), answer: '8/3', wrong: [] };
  ok('an exact number, or a decimal to the places given (2.67 for 8/3)', P.checkAnswer(num, '8/3').correct === true && P.checkAnswer(num, '2.67').correct === true && P.checkAnswer(num, '2.6').correct === false);
  const q = { ...P.makeProblem('quadratic', 1, 9), answer: '2, 3', wrong: [{ answer: '-3, -2', cause: 'The signs are the wrong way round.' }] };
  ok('solutions as a set, in any order and form (“x = 3 or x = 2”)', P.checkAnswer(q, 'x = 3 or x = 2').correct === true);
  ok('…signs the wrong way round are named', /wrong way round/.test(P.checkAnswer(q, 'x = -2, x = -3').message));
  ok('…one missing is said so', /missing/.test(P.checkAnswer(q, 'x = 2').message));
}

console.log('\nmastery and level from the attempts');
{
  ok('mastery rises with right answers and falls with wrong ones (Bayesian knowledge tracing)', P.masteryAfter([true, true, true]) > P.masteryAfter([true]) && P.masteryAfter([true, false]) < P.masteryAfter([true]));
  const line = (n, ans, correct) => `Attempt ${n}: ${ans} — ${correct ? 'correct' : 'not yet: x'}`;
  const p1 = P.makeProblem('power', 1, 10), p2 = P.makeProblem('power', 1, 11);
  const recs = P.records([{ id: P.problemId(p1), detail: line(1, p1.answer, true) }, { id: P.problemId(p2), detail: line(1, p2.answer, true) }]);
  ok('two right in a row at level 1: the next problem is level 2', recs[0].level === 2 && recs[0].attempts === 2);
  const p3 = P.makeProblem('power', 2, 12);
  const down = P.records([{ id: P.problemId(p1), detail: line(1, p1.answer, true) }, { id: P.problemId(p2), detail: line(1, p2.answer, true) }, { id: P.problemId(p3), detail: line(1, '0', false) }]);
  ok('a wrong answer at level 2: back to level 1', down[0].level === 1);
  const shown = P.records([{ id: P.problemId(p1), detail: `Solution shown.\n${line(1, p1.answer, true)}` }]);
  ok('attempts after the solution was shown do not count', shown[0].attempts === 0);
  // the chain rule missed twice in a way that points to the power rule: practice goes back to the power rule
  const c1 = P.makeProblem('chain', 1, 21), c2 = P.makeProblem('chain', 1, 22);
  const pw1 = c1.wrong.find((w) => w.gap === 'power'), pw2 = c2.wrong.find((w) => w.gap === 'power');
  const next = P.nextProblem([{ id: P.problemId(c1), detail: line(1, pw1.answer, false) }, { id: P.problemId(c2), detail: line(1, pw2.answer, false) }], null);
  ok('two chain-rule answers whose mistake is the power rule: the next problem is on the power rule (a gap found)', next.skill === 'power' && /power rule/.test(next.why), JSON.stringify(next));
}

console.log('\nin the workspace, through the Omnibox');
{
  const a = run('practise the chain rule');
  const pr = open(a.rep)[0];
  ok('“practise the chain rule”: an open practice problem, level 1, no request to anyone', a.p.kind === 'plan' && pr && /chain rule, level 1/.test(pr.text) && !a.p.plan.ask, JSON.stringify(a.p).slice(0, 300));
  ok('…its answer is nowhere in the workspace', !JSON.stringify(a.rep).includes(P.problemOf(pr.id).answer));
  const wrong = run('my answer is 0', a.rep);
  const after = open(wrong.rep)[0];
  ok('a wrong answer: “Not yet”, recorded on the problem, which stays open', wrong.p.kind === 'plan' && /^Not yet/.test(wrong.p.plan.label) && /Attempt 1: 0 — not yet/.test(after.detail ?? '') && !after.answer, wrong.p.plan?.label);
  const hint = run('give me a hint', wrong.rep);
  ok('a hint on request: a nudge, not the answer', hint.p.kind === 'plan' && /^Hint:/.test(hint.p.plan.label) && !hint.p.plan.label.includes(P.problemOf(pr.id).answer));
  const right = run(`my answer is ${P.problemOf(pr.id).answer}`, hint.rep);
  const done = open(right.rep)[0];
  ok('the right answer: “Correct”, the problem answered, mastery estimated', right.p.kind === 'plan' && /^Correct/.test(right.p.plan.label) && /estimated mastery/.test(right.p.plan.label) && done.answer, right.p.plan?.label);
  const another = run('another one', right.rep);
  ok('“another one”: the next problem on the same skill', another.p.kind === 'plan' && open(another.rep).length === 2 && /chain rule/.test(open(another.rep)[1].text));
  const sol = run('show the solution', another.rep);
  ok('the worked solution only when asked: beside the problem, linked to it', sol.p.kind === 'plan' && sol.rep.items.some((i) => i.kind === 'sequence' && /Worked solution/.test(i.text)) && sol.rep.relations.some((r) => r.kind === 'answers'));
  const prog = run('how am I doing?', sol.rep);
  ok('“how am I doing?”: a table of skills, attempts, estimated mastery and gaps', prog.p.kind === 'plan' && prog.rep.items.some((i) => i.kind === 'matrix' && /Practice so far/.test(i.text)), prog.p.plan?.label ?? prog.p.error);
  const byAi = O.applyRepOps(a.rep, [{ op: 'answer', id: pr.id, answer: P.problemOf(pr.id).answer }], { by: 'ai', at: clock });
  ok('the assistant cannot answer a practice problem for the student', !open(byAi.rep)[0].answer && byAi.skipped.length === 1);
  ok('…nor ask for an answer, a hint or the solution on their behalf', ['practice-answer', 'practice-hint', 'practice-solution'].every((c) => 'error' in Cmd.planFromModel({ command: c, answer: '1' }, workspace(a.rep))) && !('error' in Cmd.planFromModel({ command: 'practice', topic: 'integrals' }, workspace(a.rep))));
  const none = run('my answer is 4');
  ok('an answer with no problem open is refused in words', none.p.kind !== 'plan' || !none.p.plan.rep);
  const unknown = run('practise underwater basket weaving');
  ok('a topic there is no practice for: said so, with what there is', unknown.p.kind !== 'plan' && /no practice/.test(unknown.p.error ?? JSON.stringify(unknown.p)), JSON.stringify(unknown.p).slice(0, 200));
  for (const [t, sk] of [['give me practice problems on integrals', 'definite integrals'], ['quiz me on market equilibrium', 'market equilibrium'], ['practice kinematics', 'kinematics'], ['test me on determinants', 'determinants']]) {
    const r = run(t);
    ok(`“${t}”: practice on ${sk}`, r.p.kind === 'plan' && open(r.rep).some((i) => i.text.includes(sk)), JSON.stringify(r.p).slice(0, 200));
  }
}

console.log(`\nnew-logos-practice: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
