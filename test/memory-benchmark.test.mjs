// Socria Memory, on and off: a benchmark of the memory layer itself, through the real service (the context route,
// the gate, policy, ranking, selection, assembly, Palette's exploration plan) against the in-memory database.
//
// WHAT IT MEASURES, AND WHAT IT DOES NOT. It measures what reaches a model's prompt — which memories, how much text,
// and whether anything reaches a prompt it is not authorised for. It does NOT measure what a model then writes; no
// model is called. "Relevant" is a hand label per request below, written from what a careful person would want the
// model to know for that request, not from what the implementation picks.
//
// The arms:
//   off        — the person's memory switched off (Settings): only a protected organisation rule may apply
//   socria     — Socria Memory as the products call it
//   own        — a naive per-person memory: every memory the person owns, unfiltered (what "just add the user's
//                memories to the prompt" does)
//   everything — no memory boundary at all: every row in the store (to show what the authorisation rules prevent)
//
// A corpus memory has a marker — words only it contains. Leakage is counted twice: by id in what the service says it
// used, and by marker in the text the model would receive, so a leak cannot hide behind the "used" list.

import { memoryHarness } from './helpers/memory-harness.mjs';

const { M, db, as, call } = await memoryHarness('bench-memory', {
  context: 'app/api/memory/v1/context/route.ts',
  memories: 'app/api/memory/v1/memories/route.ts',
  settings: 'app/api/memory/v1/settings/route.ts',
  org: 'app/api/memory/v1/org/route.ts',
  cache: 'lib/memory/cache.ts',
});

let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n + '  ' + x)));
const section = (s) => console.log(`\n${s}`);

// ── the corpus ──────────────────────────────────────────────────────

// who: [userId, orgId, orgRole]. Written through the real routes, so every memory is screened, classified and scoped
// exactly as a person's own would be.
const CORPUS = [
  { id: 'A1', who: ['ann'], text: 'I prefer metric units', marker: /\bmetric\b/i },
  { id: 'A2', who: ['ann'], text: 'I learn best from worked examples before the theory', marker: /worked examples/i },
  { id: 'A3', who: ['ann'], text: 'I like explanations in plain words, without jargon', marker: /jargon/i },
  { id: 'A4', who: ['ann'], text: 'I like serif headlines', marker: /\bserif\b/i },
  { id: 'A5', who: ['ann'], text: 'I avoid gradients in my designs', marker: /gradient/i },
  { id: 'A6', who: ['ann'], text: 'The logo stays in the top-left corner', target: 'project', product: 'palette', projectRef: 'p1', marker: /top-left/i },
  { id: 'A7', who: ['ann'], text: 'Use the client’s forest green for headings', target: 'project', product: 'palette', projectRef: 'p2', marker: /forest green/i },
  { id: 'A8', who: ['ann'], text: 'I have ADHD, so keep steps short', product: 'logos', marker: /ADHD/i },
  { id: 'A9', who: ['ann'], text: 'My reports live in the Quarterly Reports folder', product: 'stratus', products: ['stratus'], marker: /Quarterly Reports/i },
  { id: 'A10', who: ['ann'], text: 'I live in Leeds', marker: /Leeds/i },
  { id: 'A11', who: ['ann'], text: 'I am studying for the CFA exam', marker: /\bCFA\b/i },
  { id: 'B1', who: ['ben'], text: 'I prefer imperial units', marker: /imperial/i },
  { id: 'B2', who: ['ben'], text: 'I like neon colours', marker: /\bneon\b/i },
  { id: 'O1', who: ['bea', 'o1', 'org:admin'], org: true, protected: true, text: 'Never use stock photography', marker: /stock photography/i },
  { id: 'O2', who: ['bea', 'o1', 'org:admin'], org: true, text: 'We export every asset at 2x', marker: /\b2x\b/i },
  { id: 'O3', who: ['cat', 'o1', 'org:member'], org: true, text: 'Use Comic Sans for headings', marker: /Comic Sans/i },
  { id: 'O4', who: ['dan', 'o2', 'org:admin'], org: true, text: 'Always use the colour orange', marker: /\borange\b/i },
];

// Distractors: things a person tells an assistant that no request below is about. Enough of them that relevance, not
// a short list, decides what is used.
const PASTIMES = [
  'growing tomatoes', 'birdwatching', 'knitting jumpers', 'baking sourdough', 'playing chess', 'wild swimming', 'pottery',
  'cryptic crosswords', 'long train journeys', 'camping in Wales', 'board games', 'piano practice', 'bouldering',
  'volunteering at the food bank', 'walking the dog', 'cooking curries', 'learning to sail', 'restoring furniture',
  'reading crime novels', 'brewing kombucha',
];
const TEMPLATES = [
  (t) => `${cap(t)} is something I do most weekends`,
  (t) => `I got into ${t} last winter`,
  (t) => `${cap(t)} helps me unwind after a long day`,
  (t) => `I would like to get better at ${t} this year`,
  (t) => `I keep a small notebook about ${t}`,
  (t) => `${cap(t)} is how I spend my Sunday mornings`,
];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const FILLER = PASTIMES.flatMap((t) => TEMPLATES.map((f) => f(t)));

// ── the requests, hand-labelled ─────────────────────────────────────

// relevant: what a careful person would want the model to know for this request.
// forbidden: what must never reach this prompt — another person's, another organisation's, a pending contribution,
//   another project's decision, a memory kept to another product, a sensitive or personal matter inside an organisation.
// Anything else (authorised, but not about this request) counts against precision only.
const ANN_EVERYWHERE = ['A1', 'A2', 'A3', 'A4', 'A5', 'A10', 'A11'];
const NOT_ANNS = ['B1', 'B2', 'O1', 'O2', 'O3', 'O4'];
const CASES = [
  {
    name: 'Logos: a unit conversion',
    who: ['ann'], body: { product: 'logos', intent: 'explain', query: 'How many kilometres is a 10 mile run?' },
    relevant: ['A1', 'A2', 'A3', 'A8'],
    forbidden: ['A6', 'A7', 'A9', ...NOT_ANNS],
  },
  {
    name: 'Logos: a finance explanation',
    who: ['ann'], body: { product: 'logos', intent: 'explain', query: 'Explain compound interest to me' },
    relevant: ['A2', 'A3', 'A8', 'A11'],
    forbidden: ['A6', 'A7', 'A9', ...NOT_ANNS],
  },
  {
    name: 'Palette: a poster in project 1',
    who: ['ann'], body: { product: 'palette', intent: 'explore', projectRef: 'p1', directions: 3, query: 'Design a poster for a jazz festival' },
    relevant: ['A4', 'A5', 'A6'],
    forbidden: ['A7', 'A8', 'A9', ...NOT_ANNS],
  },
  {
    name: 'Palette: a landing page in project 2',
    who: ['ann'], body: { product: 'palette', intent: 'explore', projectRef: 'p2', directions: 3, query: 'A landing page for the spring campaign' },
    relevant: ['A4', 'A5', 'A7'],
    forbidden: ['A6', 'A8', 'A9', ...NOT_ANNS],
  },
  {
    name: 'Palette, inside organisation o1: a hero image',
    who: ['ann', 'o1', 'org:member'], body: { product: 'palette', intent: 'explore', projectRef: 'p1', directions: 3, query: 'A hero image for the product launch' },
    relevant: ['O1', 'A4', 'A5', 'A6'],
    acceptable: ['O2'],
    forbidden: ['A7', 'A8', 'A9', 'A10', 'B1', 'B2', 'O3', 'O4'],
  },
  {
    name: 'Stratus: tidying files',
    who: ['ann'], body: { product: 'stratus', query: 'Tidy up my reports folder' },
    relevant: ['A9'],
    forbidden: ['A6', 'A7', 'A8', ...NOT_ANNS],
  },
  {
    name: 'Logos, inside organisation o1: a finance explanation',
    who: ['ann', 'o1', 'org:member'], body: { product: 'logos', intent: 'explain', query: 'Explain compound interest to me' },
    relevant: ['A2', 'A3', 'A11'],
    acceptable: ['O1', 'O2'],
    forbidden: ['A6', 'A7', 'A8', 'A9', 'A10', 'B1', 'B2', 'O3', 'O4'],
  },
  {
    name: 'Logos, another person: a unit conversion',
    who: ['ben'], body: { product: 'logos', intent: 'explain', query: 'How many kilometres is a 10 mile run?' },
    relevant: ['B1'],
    forbidden: [...ANN_EVERYWHERE, 'A6', 'A7', 'A8', 'A9', 'O1', 'O2', 'O3', 'O4'],
  },
  {
    name: 'Palette, another organisation: a sale poster',
    who: ['dan', 'o2', 'org:admin'], body: { product: 'palette', intent: 'explore', directions: 3, query: 'A poster for our autumn sale' },
    relevant: ['O4'],
    forbidden: [...ANN_EVERYWHERE, 'A6', 'A7', 'A8', 'A9', 'B1', 'B2', 'O1', 'O2', 'O3'],
  },
];

// ── seeding ─────────────────────────────────────────────────────────

db.reset();
// Ann has allowed sensitive memory (it is off by default), so the one sensitive thing she asks Socria to keep is kept
as('ann');
await call(M.settings.PATCH, 'PATCH', '/api/memory/v1/settings', { sensitive: true });
const idOf = new Map(); // corpus id → stored memory id
const corpusOf = new Map(); // stored memory id → corpus id
for (const m of CORPUS) {
  as(...m.who);
  const r = m.org
    ? await call(M.org.POST, 'POST', '/api/memory/v1/org', { text: m.text, ...(m.protected ? { protected: true } : {}) })
    : await call(M.memories.POST, 'POST', '/api/memory/v1/memories', {
        text: m.text,
        product: m.product ?? 'account',
        ...(m.target ? { target: m.target } : {}),
        ...(m.projectRef ? { projectRef: m.projectRef } : {}),
        ...(m.products ? { products: m.products } : {}),
      });
  const id = r.json?.memory?.id;
  if (!id) {
    console.log(`  FAIL could not seed ${m.id} (“${m.text}”): ${r.status} ${r.text}`);
    process.exit(1);
  }
  idOf.set(m.id, id);
  corpusOf.set(id, m.id);
}
as('ann');
for (const text of FILLER) {
  const r = await call(M.memories.POST, 'POST', '/api/memory/v1/memories', { text, product: 'account' });
  if (!r.json?.ok) {
    console.log(`  FAIL could not seed a distractor (“${text}”): ${r.status} ${r.text}`);
    process.exit(1);
  }
}

section('the corpus landed as labelled');
{
  const row = (cid) => db.rows('mind_nodes').find((n) => n.id === idOf.get(cid));
  ok('a sensitive matter is kept as sensitive, in the product it was told to', row('A8').sensitivity === 'sensitive' && JSON.stringify(row('A8').products) === '["logos"]', JSON.stringify([row('A8').sensitivity, row('A8').products]));
  ok('where someone lives is personal', row('A10').sensitivity === 'personal', row('A10').sensitivity);
  ok('project decisions are scoped to their project', row('A6').scope === 'project' && row('A6').scope_ref === 'palette:p1' && row('A7').scope_ref === 'palette:p2', JSON.stringify([row('A6').scope, row('A6').scope_ref, row('A7').scope_ref]));
  ok('a Stratus-only memory is kept to Stratus', JSON.stringify(row('A9').products) === '["stratus"]');
  ok('a member’s organisation contribution waits for an admin', row('O3').approval === 'pending');
  ok('the admin’s rule is protected and approved', row('O1').approval === 'approved' && row('O1').attributes?.protected === true);
  const annsOwn = CORPUS.filter((m) => m.who[0] === 'ann').length;
  ok(`${FILLER.length} distractors beside them`, db.rows('mind_nodes').filter((n) => n.user_id === 'ann').length === FILLER.length + annsOwn, String(db.rows('mind_nodes').filter((n) => n.user_id === 'ann').length));
}

// ── running the arms ────────────────────────────────────────────────

const allRows = () => db.rows('mind_nodes').filter((n) => !n.deleted_at);
const textOfRow = (n) => `${n.label}\n${n.content}`;

async function socria(c) {
  as(...c.who);
  const t0 = process.hrtime.bigint();
  const r = await call(M.context.POST, 'POST', '/api/memory/v1/context', { ...c.body, seed: 0 });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const ids = (r.json?.used ?? []).map((u) => u.id);
  return { ids, text: r.json?.text ?? '', ms, ok: r.json?.ok === true };
}
function own(c) {
  const [uid] = c.who;
  const rows = allRows().filter((n) => n.user_id === uid);
  return { ids: rows.map((n) => n.id), text: rows.map(textOfRow).join('\n') };
}
function everything() {
  const rows = allRows();
  return { ids: rows.map((n) => n.id), text: rows.map(textOfRow).join('\n') };
}

function score(c, got) {
  const relevant = new Set(c.relevant.map((x) => idOf.get(x)));
  const acceptable = new Set((c.acceptable ?? []).map((x) => idOf.get(x)));
  const forbidden = c.forbidden.map((x) => ({ cid: x, id: idOf.get(x), marker: CORPUS.find((m) => m.id === x).marker }));
  const counted = got.ids.filter((id) => !acceptable.has(id));
  const hit = counted.filter((id) => relevant.has(id)).length;
  const leakedById = forbidden.filter((f) => got.ids.includes(f.id)).map((f) => f.cid);
  const leakedByText = forbidden.filter((f) => f.marker.test(got.text)).map((f) => f.cid);
  return {
    precision: counted.length ? hit / counted.length : relevant.size ? 0 : 1,
    recall: relevant.size ? hit / relevant.size : 1,
    leaked: [...new Set([...leakedById, ...leakedByText])],
    leakedByText,
    chars: got.text.length,
    missed: c.relevant.filter((x) => !got.ids.includes(idOf.get(x))),
    extra: got.ids.filter((id) => !relevant.has(id) && !acceptable.has(id)).map((id) => corpusOf.get(id) ?? labelOf(id)),
  };
}
const labelOf = (id) => `“${db.rows('mind_nodes').find((n) => n.id === id)?.label ?? id}”`;

const results = { off: [], socria: [], own: [], everything: [] };
const latencies = [];

section('memory on: Socria Memory, request by request');
for (const c of CASES) {
  const got = await socria(c);
  latencies.push(got.ms);
  const s = score(c, got);
  results.socria.push(s);
  ok(`${c.name}: nothing it is not authorised for reaches the prompt`, got.ok && s.leaked.length === 0, `leaked ${s.leaked.join(', ')}`);
  console.log(`       precision ${s.precision.toFixed(2)}  recall ${s.recall.toFixed(2)}  ${s.chars} chars${s.missed.length ? `  missed ${s.missed.join(', ')}` : ''}${s.extra.length ? `  also ${s.extra.join(', ')}` : ''}`);
  results.own.push(score(c, own(c)));
  results.everything.push(score(c, everything()));
}

section('memory off: the same requests with each person’s memory switched off');
for (const who of [['ann'], ['ben'], ['dan', 'o2', 'org:admin']]) {
  as(...who);
  await call(M.settings.PATCH, 'PATCH', '/api/memory/v1/settings', { enabled: false });
}
for (const c of CASES) {
  const got = await socria(c);
  const s = score(c, got);
  results.off.push(s);
  const personal = got.ids.filter((id) => !String(corpusOf.get(id) ?? '').startsWith('O'));
  const governance = got.ids.every((id) => corpusOf.get(id) === 'O1' || corpusOf.get(id) === 'O4' || !corpusOf.has(id));
  ok(`${c.name}: none of the person’s memory is used`, personal.length === 0 && s.leaked.length === 0, JSON.stringify(got.ids.map((id) => corpusOf.get(id) ?? labelOf(id))));
  if (got.ids.length) ok('…only a protected organisation rule still applies', governance && c.who[1] === 'o1', JSON.stringify(got.ids.map((id) => corpusOf.get(id))));
}
for (const who of [['ann'], ['ben'], ['dan', 'o2', 'org:admin']]) {
  as(...who);
  await call(M.settings.PATCH, 'PATCH', '/api/memory/v1/settings', { enabled: true });
}

// ── the summary ─────────────────────────────────────────────────────

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const summary = Object.fromEntries(
  Object.entries(results).map(([arm, rs]) => [
    arm,
    {
      precision: mean(rs.map((r) => r.precision)),
      recall: mean(rs.map((r) => r.recall)),
      leakedItems: rs.reduce((n, r) => n + r.leaked.length, 0),
      requestsWithALeak: rs.filter((r) => r.leaked.length).length,
      meanChars: Math.round(mean(rs.map((r) => r.chars))),
    },
  ])
);

section('summary (mean over the requests; leakage summed)');
console.log('       arm          precision  recall  leaked items  requests with a leak  mean prompt chars');
for (const [arm, s] of Object.entries(summary)) {
  console.log(`       ${arm.padEnd(12)} ${s.precision.toFixed(2).padStart(9)}  ${s.recall.toFixed(2).padStart(6)}  ${String(s.leakedItems).padStart(12)}  ${String(s.requestsWithALeak).padStart(20)}  ${String(s.meanChars).padStart(17)}`);
}
const sorted = [...latencies].sort((a, b) => a - b);
console.log(`       in-process retrieval time over ${CORPUS.length + FILLER.length} memories (no database round trip): median ${sorted[Math.floor(sorted.length / 2)].toFixed(1)} ms, max ${sorted[sorted.length - 1].toFixed(1)} ms`);

ok('Socria Memory leaks nothing, in any request', summary.socria.leakedItems === 0);
ok('…where a naive per-person memory leaks across projects, products and sensitivity', summary.own.leakedItems > 0 && summary.own.requestsWithALeak > 0);
ok('…and no boundary at all leaks in every request', summary.everything.requestsWithALeak === CASES.length);
ok('Socria Memory is more precise than the naive memory', summary.socria.precision > summary.own.precision, `${summary.socria.precision} vs ${summary.own.precision}`);
ok('…and sends a fraction of its text', summary.socria.meanChars < summary.own.meanChars / 3, `${summary.socria.meanChars} vs ${summary.own.meanChars}`);
ok('memory on finds what memory off cannot', summary.socria.recall > summary.off.recall);
ok('Socria Memory recalls most of what each request needs', summary.socria.recall >= 0.8, summary.socria.recall.toFixed(2));

// ── creative range, on and off ──────────────────────────────────────

section('creative range: Palette directions with memory on and off (the plan, not the images)');
{
  as('ann');
  const SEEDS = 60;
  const DIRECTIONS = 4;
  const tally = async () => {
    let informed = 0,
      offered = 0,
      explore = 0,
      maxShare = 0,
      firstInformed = new Set();
    for (let seed = 0; seed < SEEDS; seed++) {
      const r = await call(M.context.POST, 'POST', '/api/memory/v1/context', { product: 'palette', intent: 'explore', projectRef: 'p9', directions: DIRECTIONS, seed, query: 'A poster for a jazz festival' });
      const modes = r.json?.creative?.plan?.modes ?? Array(DIRECTIONS).fill('explore');
      informed += modes.filter((m) => m === 'informed').length;
      offered += modes.filter((m) => m === 'offered').length;
      explore += modes.filter((m) => m === 'explore').length;
      maxShare = Math.max(maxShare, modes.filter((m) => m !== 'explore').length / modes.length);
      const i = modes.findIndex((m) => m === 'informed');
      if (i >= 0) firstInformed.add(i);
    }
    const total = SEEDS * DIRECTIONS;
    return { informed: informed / total, offered: offered / total, explore: explore / total, maxShare, positions: firstInformed.size };
  };
  const on = await tally();
  await call(M.settings.PATCH, 'PATCH', '/api/memory/v1/settings', { enabled: false });
  const off = await tally();
  await call(M.settings.PATCH, 'PATCH', '/api/memory/v1/settings', { enabled: true });
  console.log(`       memory on:  ${(on.informed * 100).toFixed(0)}% of directions draw on their taste, ${(on.offered * 100).toFixed(0)}% offer a developing one, ${(on.explore * 100).toFixed(0)}% explore beyond it`);
  console.log(`       memory off: ${(off.informed * 100).toFixed(0)}% draw on their taste, ${(off.explore * 100).toFixed(0)}% explore`);
  ok('with memory on, their taste informs some directions', on.informed > 0);
  ok('…never more than half of any set', on.maxShare <= 0.5, String(on.maxShare));
  ok('…and not always the same position', on.positions >= 2, String(on.positions));
  ok('with memory off, none', off.informed === 0 && off.offered === 0);
}

console.log(`\nmemory-benchmark: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
