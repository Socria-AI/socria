// test/new-logos-study.test.mjs — the consented study of interface conditions (lib/new-logos/study.ts, study-store.ts).
//
// Nobody is in it unless they join; the condition is stable and spread across accounts; only kinds of action, times
// and counts are kept — never words — and only while taking part; leaving deletes what was kept.

import * as X from './.tmp/new-logos-under-test.mjs';

const { Study: St, StudyStore: SS, Cmd } = X;
let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const NOW = 1_800_000_000_000;

console.log('conditions');
ok('three conditions: the conversation only, a picture to read, the full workspace', St.CONDITIONS.join() === 'conversation,static,interactive');
ok('what each allows; outside the study, everything', JSON.stringify(St.studyFlags('conversation')) === '{"picture":false,"interactive":false}' && JSON.stringify(St.studyFlags('static')) === '{"picture":true,"interactive":false}' && JSON.stringify(St.studyFlags(null)) === '{"picture":true,"interactive":true}');
ok('the same account is always given the same condition', St.assignCondition('user_abc') === St.assignCondition('user_abc'));
{
  const n = { conversation: 0, static: 0, interactive: 0 };
  for (let i = 0; i < 3000; i++) n[St.assignCondition(`user_${i.toString(36)}x${(i * 7919).toString(36)}`)]++;
  ok('…and accounts spread evenly across them (within 10%)', Object.values(n).every((c) => Math.abs(c - 1000) < 100), JSON.stringify(n));
}

console.log('\nonly kinds of action, never words');
ok('a command, by its id', JSON.stringify(St.sanitizeStudyEvent({ kind: 'command', command: 'compare-scenarios', at: NOW }, NOW)) === JSON.stringify({ kind: 'command', at: NOW, command: 'compare-scenarios' }));
ok('words are dropped: a text field is not kept', !('text' in (St.sanitizeStudyEvent({ kind: 'asked', at: NOW, text: 'my secret plan' }, NOW) ?? {})));
ok('a command id that is not one (spaces, capitals, words) is dropped', St.sanitizeStudyEvent({ kind: 'command', command: 'Tell them my plan', at: NOW }, NOW) === null);
ok('a kind not on the list is dropped', St.sanitizeStudyEvent({ kind: 'keystrokes', at: NOW }, NOW) === null);
ok('times from the future or long ago are replaced by now; durations are capped', St.sanitizeStudyEvent({ kind: 'answered', at: NOW + 86_400_000, ms: 1e12 }, NOW).at === NOW && St.sanitizeStudyEvent({ kind: 'answered', at: NOW, ms: 1e12 }, NOW).ms === St.STUDY_LIMITS.ms);

console.log('\njoining, recording, leaving');
{
  const store = SS.memoryStudyStore();
  ok('outside the study: nothing is recorded', (await SS.recordStudyEvents(store, 'una', [{ kind: 'asked' }], NOW)) === 0 && store.events.length === 0);
  const p = await SS.joinStudy(store, 'una', NOW);
  ok('joining records consent (this version) and the assigned condition', p.consentVersion === St.STUDY.consentVersion && p.condition === St.assignCondition('una') && p.withdrawnAt === null);
  ok('…taking part', (await SS.studyStatus(store, 'una')).taking);
  const kept = await SS.recordStudyEvents(store, 'una', [{ kind: 'asked' }, { kind: 'command', command: 'explore' }, { kind: 'nonsense' }, 'x'], NOW);
  ok('events kept while taking part, each checked; the condition kept with them', kept === 2 && store.events.every((e) => e.condition === p.condition && e.user_id === 'una'));
  ok('at most so many a request', (await SS.recordStudyEvents(store, 'una', Array.from({ length: 200 }, () => ({ kind: 'asked' })), NOW)) === St.STUDY_LIMITS.perRequest);
  ok('someone else’s events are not theirs', (await SS.recordStudyEvents(store, 'vic', [{ kind: 'asked' }], NOW)) === 0);
  await SS.leaveStudy(store, 'una', NOW + 1000);
  ok('leaving deletes everything recorded for the study', store.events.filter((e) => e.user_id === 'una').length === 0);
  ok('…and stops recording', (await SS.recordStudyEvents(store, 'una', [{ kind: 'asked' }], NOW + 2000)) === 0 && !(await SS.studyStatus(store, 'una')).taking);
  const again = await SS.joinStudy(store, 'una', NOW + 3000);
  ok('joining again: consent again, the same condition', again.condition === p.condition && again.consentedAt === NOW + 3000 && again.withdrawnAt === null);
  const old = SS.memoryStudyStore();
  await old.setParticipant('ola', { study: St.STUDY.id, condition: 'static', consentVersion: 0, consentedAt: NOW, withdrawnAt: null });
  ok('consent to an earlier version does not count', !(await SS.studyStatus(old, 'ola')).taking && (await SS.recordStudyEvents(old, 'ola', [{ kind: 'asked' }], NOW)) === 0);
  const busy = SS.memoryStudyStore();
  await SS.joinStudy(busy, 'bo', NOW);
  for (let i = 0; i < St.STUDY_LIMITS.perDay / 50; i++) await SS.recordStudyEvents(busy, 'bo', Array.from({ length: 50 }, () => ({ kind: 'asked', at: NOW })), NOW);
  ok('at most so many a day', (await SS.recordStudyEvents(busy, 'bo', [{ kind: 'asked', at: NOW }], NOW)) === 0 && busy.events.length === St.STUDY_LIMITS.perDay);
}

console.log('\nwhat a study can say about an action');
{
  const ctx = { key: 'c:x', rep: X.RepOps.EMPTY_RECORD.rep, layout: { items: {} }, selection: [], recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 260, h: 100 }), now: NOW };
  const p = Cmd.interpret('Show me the risks', ctx);
  ok('every plan says which command made it (what is recorded, not the words typed)', p.kind === 'plan' && p.plan.command === 'lens');
  const u = Cmd.interpret('undo', ctx);
  ok('…undo too', u.kind === 'plan' && u.plan.command === 'undo');
}

console.log(`\nnew-logos-study: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
