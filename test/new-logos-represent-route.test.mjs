// NEW LOGOS — THE REPRESENTATION ROUTES, END TO END (docs/NEW-LOGOS.md, "Representations").
//
// The turn route (POST /api/new-logos/represent), the representation's own routes (read, the person's changes,
// undo) and the existing conversations route, bundled with the fake database, the fake Clerk and a scripted model, so
// what is checked is what production runs:
//   • a turn becomes operations on the representation, never a reply: the person's message is taken in, the record
//     for the conversation is built from the items, and the representation is kept per person and conversation;
//   • the assistant is told what the representation holds (with ids), what was said elsewhere and not yet
//     represented, what is pointed at, and passages (never whole documents) of the documents named;
//   • its answer is read leniently and applied strictly; an unreadable answer is asked for once more, and an answer
//     that leaves nothing to show is never saved; a model that is down changes nothing;
//   • the person's changes are made on the version they saw (stale: refused with the current state); undo reverses
//     exactly; another account reads nothing and changes nothing; before the migration, { setup: false };
//   • it is gated as every route that asks a model for the person (statically: the trial's gate, the meter, the
//     month's conversations, the rate limit, the takeover list).

import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve as res } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const OUT = join(here, '.tmp', 'represent-route');
const H = (f) => join(here, 'helpers', f);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const swap = {
  name: 'swap',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => {
      const p = a.path.startsWith('@/') ? join(root, a.path.slice(2)) : res(a.resolveDir, a.path);
      if (p === join(root, 'lib', 'supabase')) return { path: pathToFileURL(H('fake-supabase.mjs')).href, external: true };
      return undefined;
    });
    b.onResolve({ filter: /^@clerk\/nextjs\/server$/ }, () => ({ path: pathToFileURL(H('fake-clerk.mjs')).href, external: true }));
    b.onResolve({ filter: /^openai$/ }, () => ({ path: pathToFileURL(H('fake-openai-logos.mjs')).href, external: true }));
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: H('server-only-shim.mjs') }));
    b.onResolve({ filter: /^next\/(server|headers)$/ }, (a) => ({ path: `${a.path}.js`, external: true }));
  },
};
const ROUTES = [
  ['convs', 'app/api/conversations/route.ts'],
  ['turn', 'app/api/new-logos/represent/route.ts'],
  ['rep', 'app/api/new-logos/representations/route.ts'],
  ['undo', 'app/api/new-logos/representations/undo/route.ts'],
  ['nodes', 'app/api/new-logos/nodes/route.ts'],
  ['srcs', 'app/api/new-logos/sources/route.ts'],
];
for (const [name, file] of ROUTES)
  await build({ entryPoints: [join(root, file)], bundle: true, format: 'esm', platform: 'node', outfile: join(OUT, `${name}.mjs`), tsconfig: join(root, 'tsconfig.json'), plugins: [swap], external: ['next', 'next/*', 'undici', '@supabase/*', 'stripe', 'resend'], logLevel: 'error' });
const quiet = () => {};
console.error = quiet;
console.warn = quiet;
console.info = quiet;
process.env.RATE_LIMIT_DISABLED = '1';
process.env.OPENAI_API_KEY = 'test';

const { db } = await import(pathToFileURL(H('fake-supabase.mjs')).href);
const { NextRequest } = await import('next/server.js');
const X = await import('./.tmp/new-logos-under-test.mjs');
const R = {};
for (const [name] of ROUTES) R[name] = await import(pathToFileURL(join(OUT, `${name}.mjs`)).href);

let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n + '  ' + String(x).slice(0, 400))));
globalThis.__users = { una: { firstName: 'Una', emails: ['una@example.com'] }, vic: { firstName: 'Vic', emails: ['vic@example.com'] } };
const as = (u) => (globalThis.__uid = u);
const req = (method, url, body) => new NextRequest(`http://localhost${url}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
const call = async (fn, method, url, body, params) => {
  const r = await fn(req(method, url, body), params ? { params } : undefined);
  return { status: r.status, json: await r.json().catch(() => null) };
};
const script = (...answers) => {
  globalThis.__logosScript = answers;
  globalThis.__logosCalls = [];
  globalThis.__logosOptions = [];
};
const calls = () => globalThis.__logosCalls ?? [];
const userOf = (c) => c?.messages?.find((m) => m.role === 'user')?.content ?? '';
const putConv = (conversation) => call(R.convs.PUT, 'PUT', '/api/conversations', { conversation });
const turn = (body) => call(R.turn.POST, 'POST', '/api/new-logos/represent', body);
// a conversation's workspace by its id; any workspace by its key (c:… or o:…)
const keyOf = (id) => (/^(c|o):/.test(id) ? id : `c:${id}`);
const getRep = (id) => call(R.rep.GET, 'GET', `/api/new-logos/representations?key=${encodeURIComponent(keyOf(id))}`);
const ops = (id, b) => call(R.rep.POST, 'POST', '/api/new-logos/representations', { key: keyOf(id), ...b });
const undo = (id, entry) => call(R.undo.POST, 'POST', '/api/new-logos/representations/undo', { key: keyOf(id), entry });
const t0 = 1_700_000_000_000;

const FIRST = {
  read: { kind: 'interpersonal', goal: 'why she left her partner for him', needs: 'explore' },
  ops: [
    { op: 'add', id: 'q_main', kind: 'question', text: 'Why did she cheat on her boyfriend to get with me?' },
    { op: 'add', id: 'o_overlap', kind: 'observation', from: 'person', text: 'She began seeing you while still with him.' },
    { op: 'add', id: 'h_attraction', kind: 'hypothesis', text: 'Attraction to you', detail: 'A strong pull to someone new.', near: 'q_main' },
    { op: 'add', id: 'h_unhappy', kind: 'hypothesis', text: 'Unhappy in that relationship' },
    { op: 'add', id: 'h_avoid', kind: 'hypothesis', text: 'Avoiding a hard conversation' },
    { op: 'relate', from: 'h_attraction', to: 'o_overlap', kind: 'explains' },
    { op: 'relate', from: 'h_unhappy', to: 'o_overlap', kind: 'explains' },
    { op: 'add', id: 'u_long', kind: 'unknown', text: 'How long had things been difficult between them?' },
    { op: 'add', id: 'c_only', kind: 'caveat', weight: 'important', text: 'Only she knows her reasons.' },
  ],
  alternatives: [{ label: 'As a timeline', ask: 'Show how it unfolded' }],
};

console.log('=== signed out, and before the migration ===');
{
  db.reset();
  as(null);
  ok('a turn: 401', (await turn({ conversationId: 'lg_x', message: { id: 'm_1', content: 'Hi' } })).status === 401);
  ok('reading and changing: 401', (await getRep('lg_x')).status === 401 && (await ops('lg_x', { ops: [], version: 0 })).status === 401 && (await undo('lg_x', 'b1')).status === 401);
  as('una');
  await putConv({ id: 'lg_pre', title: 'Before', messages: [{ id: 'm_pre1', at: t0, role: 'user', content: 'Why?' }], updatedAt: t0, base: null, known: false });
  db.absent.add('nl_representations');
  const g = await getRep('lg_pre');
  ok('reading answers setup:false (200), not an error', g.status === 200 && g.json.setup === false);
  ok('changing answers setup:false (503)', (await ops('lg_pre', { ops: [{ op: 'add', item: { kind: 'question', text: 'x' } }], version: 0 })).status === 503);
  script(FIRST);
  const t = await turn({ conversationId: 'lg_pre', message: { id: 'm_pre1', content: 'Why?' } });
  ok('a turn answers setup:false (503) and asks no model', t.status === 503 && t.json.setup === false && calls().length === 0, JSON.stringify(t.json));
  // the page then sends the picture it holds on the device: the turn is composed all the same, never a reply
  script(FIRST);
  const held = await turn({ conversationId: 'lg_pre', message: { id: 'm_pre1', content: 'Why did she cheat on her boyfriend to get with me?' }, local: { representation: { items: [], relations: [], variables: [], turns: [] } } });
  ok('before the migration, a turn with the picture the device holds is composed (never answered as a message)', held.status === 200 && held.json.ok && held.json.persisted === false && held.json.representation.items.length === 6 && calls().length === 1, JSON.stringify(held.json).slice(0, 300));
  ok('…nothing is written to the database, and the operations come back for the device to apply', db.rows('nl_representations').length === 0 && Array.isArray(held.json.local?.ops) && held.json.local.ops[0]?.op === 'turn' && held.json.local.turn === 'm_pre1');
  const onDevice = X.Device.deviceTurn({ rep: X.Rep.sanitizeRepresentation({}), log: [] }, held.json.local.ops, { at: held.json.local.at, turn: held.json.local.turn, read: held.json.local.read });
  ok('…applied on the device, the same picture, with a history entry to undo', JSON.stringify(onDevice.record.rep.items.map((i) => i.id)) === JSON.stringify(held.json.representation.items.map((i) => i.id)) && onDevice.entry !== null && X.Device.deviceUndo(onDevice.record, onDevice.entry.id, t0 + 5)?.record.rep.items.length === 0);
  ok('…the scenario of a held picture is refused, not lost', (await turn({ conversationId: 'lg_pre', scenario: 'sc_abcd', message: { id: 'm_pre1', content: 'x' }, local: { representation: {} } })).json.setup === false);
}

let entry1;
console.log('\n=== a first turn: a representation, not a reply ===');
{
  db.reset();
  as('una');
  const said = 'Why did she cheat on her boyfriend to get with me?';
  await putConv({ id: 'lg_rel', title: 'Her', messages: [{ id: 'm_ask1', at: t0, role: 'user', content: said }], updatedAt: t0, base: null, known: false });
  script('```json\n' + JSON.stringify(FIRST).replace(/}]/, '},]') + '\n```');
  const t = await turn({ conversationId: 'lg_rel', message: { id: 'm_ask1', content: said }, history: [{ id: 'm_ask1', role: 'user', content: said }] });
  ok('the turn is taken in (fenced, with a trailing comma)', t.status === 200 && t.json.ok, JSON.stringify(t.json).slice(0, 300));
  const rep = t.json.representation;
  ok('the representation holds what was asked for, without the person’s question repeated back', rep.items.length === 6 && !X.Rep.itemById(rep, 'q_main') && rep.relations.length === 2 && rep.items.filter((i) => i.kind === 'hypothesis').length === 3);
  ok('…the person’s message taken in', rep.turns.includes('m_ask1'));
  ok('…kept per person and conversation, at version 1', t.json.version === 1 && db.rows('nl_representations').length === 1 && db.rows('nl_representations')[0].user_id === 'una');
  ok('the record for the conversation is built from the items: possibilities marked as such', /\*\*Possibilities\*\* \(not established\)/.test(t.json.record) && /What would help/.test(t.json.record));
  ok('how the turn was read, and the change in words', t.json.entry.read === 'interpersonal: why she left her partner for him' && /Added .*3 possibilities/.test(t.json.entry.summary), JSON.stringify(t.json.entry));
  ok('nothing is placed beside the dropped echo', !t.json.near.some(([, n]) => n === 'q_main'));
  ok('other views are offered, quietly', t.json.alternatives.length === 1 && t.json.alternatives[0].label === 'As a timeline');
  const c = calls()[0];
  ok('one model call: JSON, the representation instructions, within a time limit', calls().length === 1 && c.response_format?.type === 'json_object' && /COMPOSING THE CANVAS/.test(c.messages[0].content) && globalThis.__logosOptions[0]?.timeout > 0);
  ok('…told the representation is empty and what the person says', /The representation is empty/.test(userOf(c)) && userOf(c).includes(said));
  entry1 = t.json.entry.id;
  const g = await getRep('lg_rel');
  ok('reading it back gives the same, with the log in words (never before-images)', g.json.version === 1 && g.json.representation.items.length === 6 && g.json.log.length === 1 && !('before' in g.json.log[0]));
}

let v2;
console.log('\n=== a second turn revises ===');
{
  as('una');
  const said = 'She told me she had been unhappy for months.';
  script({
    read: { kind: 'interpersonal', goal: 'update' },
    ops: [
      { op: 'add', id: 'o_unhappy', kind: 'evidence', from: 'user', text: said },
      { op: 'answer', id: 'u_long', answer: 'Months, by her account.' },
      { op: 'update', id: 'h_unhappy', status: 'more likely', because: 'She said so.' },
      { op: 'connect', from: 'o_unhappy', to: 'h_unhappy', kind: 'supports', status: 'established' },
    ],
  });
  const history = [
    { id: 'm_ask1', role: 'user', content: 'Why did she cheat on her boyfriend to get with me?' },
    { id: 'm_rep1', role: 'assistant', content: 'record of the first turn' },
    { id: 'm_ask2', role: 'user', content: said },
  ];
  const t = await turn({ conversationId: 'lg_rel', message: { id: 'm_ask2', content: said }, history });
  ok('the second turn is taken in', t.status === 200, JSON.stringify(t.json).slice(0, 300));
  const rep = t.json.representation;
  ok('one observation added; the rest revised in place', rep.items.length === 7 && X.Rep.itemById(rep, 'h_unhappy').status === 'stronger' && X.Rep.itemById(rep, 'u_long').answer === 'Months, by her account.');
  ok('the record is the change', /\*\*Revised\*\*/.test(t.json.record) && !/Attraction to you/.test(t.json.record), t.json.record);
  const u = userOf(calls()[0]);
  ok('the assistant is told what is there, with ids and standings', /h_attraction · possibility \(open\) · "Attraction to you"/.test(u) && /u_long · open question/.test(u), u.slice(0, 600));
  ok('…and the last represented turns, for continuity', /MOST RECENT TURNS \(already represented\)/.test(u) && !/EARLIER IN THE CONVERSATION/.test(u));
  v2 = t.json.version;
}

console.log('\n=== what the person changes, and undo ===');
{
  as('una');
  const stale = await ops('lg_rel', { ops: [{ op: 'status', id: 'h_avoid', status: 'ruled_out', because: 'She talked to him first.' }], version: 1 });
  ok('a change made on a stale version is refused, with the current state to merge', stale.status === 409 && stale.json.code === 'conflict' && stale.json.version === v2 && stale.json.representation.items.length === 7);
  const mine = await ops('lg_rel', { ops: [{ op: 'status', id: 'h_avoid', status: 'ruled_out', because: 'She talked to him first.' }, { op: 'add', item: { id: 'h_mine', kind: 'hypothesis', text: 'She wanted a way out anyway' } }], version: v2 });
  ok('the person’s changes apply on the version they saw', mine.status === 200 && X.Rep.itemById(mine.json.representation, 'h_avoid').status === 'ruled_out' && X.Rep.itemById(mine.json.representation, 'h_mine').by === 'person');
  ok('…and are logged in words', /Ruled out ‘Avoiding a hard conversation’/.test(mine.json.entry.summary), mine.json.entry.summary);
  const bad = await ops('lg_rel', { ops: [{ op: 'turn', message: 'm_fake' }], version: mine.json.version });
  ok('the person cannot mark a message as taken in', bad.status === 400);
  const two = await ops('lg_rel', { ops: [{ op: 'turn', message: 'm_a' }, { op: 'turn', message: 'm_b' }, { op: 'add', item: { id: 'q_two', kind: 'question', text: 'Two at once?' } }], version: mine.json.version });
  ok('…nor several at once, even with a change', two.status === 400);
  const withChange = await ops('lg_rel', { ops: [{ op: 'turn', message: 'm_cmd' }, { op: 'add', item: { id: 'q_cmd', kind: 'question', text: 'What does the model say?' } }], version: mine.json.version });
  ok('…only the one message a command carried out, with the change made in answer to it', withChange.status === 200 && withChange.json.representation.turns.includes('m_cmd'));
  mine.json.version = withChange.json.version;
  const back = await undo('lg_rel', mine.json.entry.id);
  ok('undo reverses exactly', back.status === 200 && !X.Rep.itemById(back.json.representation, 'h_mine') && X.Rep.itemById(back.json.representation, 'h_avoid').status === 'open' && /^Undid/.test(back.json.entry.summary));
  const toStart = await undo('lg_rel', entry1);
  ok('back to before the first turn: empty again', toStart.status === 200 && toStart.json.representation.items.length === 0, JSON.stringify(toStart.json).slice(0, 200));
  ok('an entry no longer in the history is refused', (await undo('lg_rel', 'bnothere')).status === 404);
}

console.log('\n=== an objective’s workspace ===');
{
  as('una');
  const made = await call(R.nodes.POST, 'POST', '/api/new-logos/nodes', { type: 'objective', title: 'Market research' });
  const oid = made.json.node.id;
  const key = `o:${oid}`;
  const empty = await getRep(key);
  ok('an objective’s workspace starts empty', empty.status === 200 && empty.json.version === 0 && empty.json.representation.items.length === 0);
  const add = await ops(key, { ops: [{ op: 'add', item: { id: 'v_price', kind: 'variable', name: 'price', value: 20, min: 0, max: 50, text: 'Price' } }, { op: 'add', item: { id: 'v_customers', kind: 'variable', name: 'customers', value: 300, min: 0, max: 2000, text: 'Customers' } }, { op: 'add', item: { id: 'mrr', kind: 'equation', expr: 'mrr = price * customers', text: 'Monthly recurring revenue' } }, { op: 'add', item: { id: 'm_mrr', kind: 'metric', text: 'Monthly recurring revenue', expr: 'mrr', unit: '£' } }], version: 0 });
  ok('components are made in it directly, by the person, with no assistant', add.status === 200 && add.json.representation.items.length === 4 && add.json.representation.items.every((i) => i.by === 'person'), JSON.stringify(add.json).slice(0, 300));
  const v = X.RepOps.valuesOf(X.Rep.sanitizeRepresentation(add.json.representation)).values;
  ok('…and compute as one model (price × customers = recurring revenue)', v.mrr === 6000 && v['metric:m_mrr'] === 6000, JSON.stringify(v));
  const moved = await ops(key, { ops: [{ op: 'model', ops: [{ op: 'var.set', name: 'customers', value: 500 }] }], version: add.json.version });
  ok('changing an input changes the result, with no assistant', moved.status === 200 && X.RepOps.valuesOf(X.Rep.sanitizeRepresentation(moved.json.representation)).values['metric:m_mrr'] === 10_000);
  ok('the assistant takes no turns in an objective’s workspace (turns belong to conversations)', (await turn({ conversationId: `o:${oid}`, message: { id: 'm_x', content: 'x' } })).status === 400);
  as('vic');
  ok('another account reads nothing of it and changes nothing', (await getRep(key)).json.version === 0 && (await ops(key, { ops: [{ op: 'add', item: { kind: 'question', text: 'Mine?' } }], version: 0 })).status === 404);
  as('una');
  ok('a workspace that is not an objective of theirs is refused', (await ops('o:n_nothere', { ops: [{ op: 'add', item: { kind: 'question', text: 'x' } }], version: 0 })).status === 404 && (await getRep('x:lg_rel')).status === 400);
}

console.log('\n=== another account ===');
{
  as('vic');
  const g = await getRep('lg_rel');
  ok('reads nothing of it', g.status === 200 && g.json.version === 0 && g.json.representation.items.length === 0);
  ok('changes nothing', (await ops('lg_rel', { ops: [{ op: 'add', item: { kind: 'question', text: 'Mine?' } }], version: 0 })).status === 404);
  script(FIRST);
  const t = await turn({ conversationId: 'lg_rel', message: { id: 'm_ask9', content: 'Why?' } });
  ok('takes no turn in it, and no model is asked', t.status === 404 && calls().length === 0);
  ok('undoes nothing', (await undo('lg_rel', entry1)).status === 404);
}

console.log('\n=== what was said elsewhere, pointing, documents ===');
{
  as('una');
  const old = [
    { id: 'm_o1', at: t0, role: 'user', content: 'I am choosing between selling to shops and selling online.' },
    { id: 'm_o2', at: t0 + 1, role: 'assistant', content: 'Shops give reach; online gives margin.' },
  ];
  await putConv({ id: 'lg_biz', title: 'Channels', messages: [...old, { id: 'm_o3', at: t0 + 2, role: 'user', content: 'Which should I pick?' }], updatedAt: t0 + 2, base: null, known: false });
  const reading = X.sanitizeSourceDoc(X.readPlain('Plan.md', '# Plan\n\n## Pricing\n\nEach kit sells for £24 wholesale.\n\n## Risks\n\nShops pay late.', { id: 'fedcba9876543210' }).doc);
  const src = await call(R.srcs.POST, 'POST', '/api/new-logos/sources', { name: 'Plan.md', mime: 'text/markdown', size: 99, fileId: 'd'.repeat(32), reading });
  const sid = src.json.source.id;
  script({ read: { kind: 'decision', goal: 'pick a channel' }, ops: [{ op: 'add', id: 'q_pick', kind: 'question', text: 'Which channel should I pick?' }, { op: 'add', id: 's_price', kind: 'statement', basis: 'sourced', text: 'A kit sells for £24 wholesale.', cites: [{ sourceId: sid, passage: 'p1.4' }] }] });
  const t = await turn({
    conversationId: 'lg_biz',
    message: { id: 'm_o3', content: 'Which should I pick?' },
    history: old.map(({ id, role, content }) => ({ id, role, content })),
    about: { label: 'Pricing model', of: 'this workspace', lines: ['price = 24', 'cost = 18'] },
    sourceIds: [sid],
  });
  ok('the turn is taken in', t.status === 200, JSON.stringify(t.json).slice(0, 300));
  const u = userOf(calls()[0]);
  ok('what was said elsewhere and not yet represented is given to take in', /EARLIER IN THE CONVERSATION \(not yet represented/.test(u) && u.includes('selling to shops'));
  ok('what the person points at is said', /THE PERSON IS POINTING AT: Pricing model/.test(u) && u.includes('- price = 24'));
  ok('documents come as passages with their ids, not whole', new RegExp(`SOURCE ${sid} "Plan.md"`).test(u) && /\[p\d+\.\d+\] Each kit sells for £24 wholesale\./.test(u), u.slice(u.indexOf('DOCUMENTS'), u.indexOf('DOCUMENTS') + 400));
  ok('what was said elsewhere is taken in with the turn, so it is not shown again as unrepresented', t.json.representation.turns.includes('m_o1') && t.json.representation.turns.includes('m_o3'));
  ok('a statement from a document keeps its citation', (X.Rep.itemById(t.json.representation, 's_price').cites ?? [])[0]?.sourceId === sid);
}

console.log('\n=== answers that cannot be used ===');
{
  as('una');
  await putConv({ id: 'lg_bad', title: 'Bad', messages: [{ id: 'm_b1', at: t0, role: 'user', content: 'What is 2 + 2?' }], updatedAt: t0, base: null, known: false });
  script('Four, obviously.', JSON.stringify({ read: { kind: 'factual' }, ops: [{ op: 'add', id: 'q', kind: 'question', text: 'What is 2 + 2?' }, { op: 'add', id: 'a', kind: 'answer', basis: 'known', text: '4.' }] }));
  const t = await turn({ conversationId: 'lg_bad', message: { id: 'm_b1', content: 'What is 2 + 2?' } });
  ok('an unreadable answer is asked for once more, and the second is used (the question it repeated left out)', t.status === 200 && calls().length === 2 && t.json.representation.items.length === 1 && t.json.record === '4.', JSON.stringify(t.json).slice(0, 200));
  ok('…the second ask shows what was sent and asks for the object', calls()[1].messages.length === 4 && /could not be read/.test(calls()[1].messages[3].content));
  await putConv({ id: 'lg_bad2', title: 'Bad 2', messages: [{ id: 'm_b2', at: t0, role: 'user', content: 'Hello?' }], updatedAt: t0, base: null, known: false });
  script('No JSON here.', '{"ops": [{"op": "add", "kind": "question"}]}');
  const t2 = await turn({ conversationId: 'lg_bad2', message: { id: 'm_b2', content: 'Hello?' } });
  ok('two answers that leave nothing to show: refused in neutral words, nothing saved', t2.status === 502 && /could not be used/.test(t2.json.error) && !db.rows('nl_representations').some((r) => r.key === 'c:lg_bad2'), JSON.stringify(t2.json));
  script(Object.assign(new Error('Connection error.'), { name: 'APIConnectionError' }), Object.assign(new Error('Connection error.'), { name: 'APIConnectionError' }), Object.assign(new Error('Connection error.'), { name: 'APIConnectionError' }));
  const t3 = await turn({ conversationId: 'lg_bad2', message: { id: 'm_b2', content: 'Hello?' } });
  ok('a model that is down: a neutral failure that names no provider, nothing saved', t3.status >= 500 && !/openai|gpt|model_not_found/i.test(JSON.stringify(t3.json)) && !db.rows('nl_representations').some((r) => r.key === 'c:lg_bad2'), JSON.stringify(t3.json));
  ok('a message that is too long is refused before any model', (await turn({ conversationId: 'lg_bad2', message: { id: 'm_b3', content: 'x'.repeat(12_001) } })).status === 413);
  ok('a malformed turn is refused', (await turn({ conversationId: 'lg bad', message: { id: 'm_b3', content: 'x' } })).status === 400 && (await turn({ conversationId: 'lg_bad2', message: { id: '', content: 'x' } })).status === 400);
}

console.log('\n=== composed, never described: a question about quantities gets the relationship itself ===');
{
  as('una');
  const said = 'What are the shifters of demand?';
  await putConv({ id: 'lg_dem', title: 'Demand', messages: [{ id: 'm_d1', at: t0, role: 'user', content: said }], updatedAt: t0, base: null, known: false });
  // the first answer describes in words what should be built; the second builds it
  const inWords = {
    read: { kind: 'factual', goal: 'what shifts demand' },
    ops: [
      { op: 'add', id: 'q_dem', kind: 'question', text: 'What are the shifters of demand?' },
      { op: 'add', id: 's_dem', kind: 'statement', role: 'answer', basis: 'known', text: 'Demand shifts when income, the prices of related goods, tastes, expectations or the number of buyers change. A change in the good’s own price moves along the curve instead of shifting it, which is the distinction most students miss.' },
    ],
  };
  const built = {
    read: { kind: 'factual', goal: 'what shifts demand', show: 'move each shifter and watch the curve move' },
    ops: [
      { op: 'add', id: 'v_income', kind: 'variable', name: 'income', value: 30, min: 0, max: 60, text: 'Income' },
      { op: 'add', id: 'v_sub', kind: 'variable', name: 'psub', value: 10, min: 0, max: 20, text: 'Price of a substitute' },
      { op: 'add', id: 'v_taste', kind: 'variable', name: 'taste', value: 0, min: -20, max: 20, text: 'Tastes' },
      { op: 'add', id: 'v_price', kind: 'variable', name: 'price', value: 40, min: 0, max: 100, text: 'Price' },
      { op: 'add', id: 'e_qd', kind: 'equation', expr: 'Qd = 60 + 0.5 * income + psub + taste - price', text: 'Quantity demanded' },
      {
        op: 'add', id: 'p_dem', kind: 'plot', text: 'Demand', x: { min: 0, max: 140, label: 'Quantity' }, y: { min: 0, max: 140, label: 'Price' },
        series: [
          { expr: '60 + 0.5*income + psub + taste - x', label: 'Demand' },
          { expr: '60 + 0.5*30 + 10 + 0 - x', label: 'Demand at the start', style: 'dashed' },
          { kind: 'point', x: 'Qd', y: 'price', label: 'Now' },
        ],
      },
      { op: 'add', id: 'm_qd', kind: 'metric', text: 'Quantity demanded', expr: 'Qd' },
      { op: 'add', id: 's_along', kind: 'statement', role: 'answer', basis: 'known', text: 'A change in price moves along the curve; anything else shifts it.' },
      { op: 'add', id: 'a_line', kind: 'assumption', text: 'Demand drawn as a straight line', status: 'held' },
    ],
  };
  script(JSON.stringify(inWords), JSON.stringify(built));
  const t = await turn({ conversationId: 'lg_dem', message: { id: 'm_d1', content: said }, history: [{ id: 'm_d1', role: 'user', content: said }] });
  const rep = t.json.representation;
  ok('an answer that only describes quantities in words is asked for once more, composed', t.status === 200 && calls().length === 2 && /quantities that change together/.test(calls()[1].messages.at(-1).content) && calls()[1].messages.at(-2).role === 'assistant', JSON.stringify(t.json).slice(0, 300));
  const plot = X.Rep.itemById(rep, 'p_dem');
  const series = plot?.prim?.data?.series ?? [];
  ok('…and the canvas holds the relationship: the shifters as variables, a live curve, a dashed reference, a point on the curve', ['income', 'psub', 'taste', 'price'].every((n) => rep.variables.some((v) => v.name === n)) && series.length === 3 && series[1].style === 'dashed' && series[2].kind === 'point');
  ok('…no question repeated back, words to one line', !rep.items.some((i) => i.kind === 'question') && rep.items.filter((i) => i.kind === 'statement').every((i) => i.text.split(/\s+/).length <= 20));
  ok('…the quantity is the engine’s to compute, never the assistant’s number', X.RepOps.valuesOf(rep).values.Qd === 60 + 15 + 10 + 0 - 40);
  // a second answer no better than the first: the first stands, its echo dropped and its long line moved into detail
  await putConv({ id: 'lg_dem2', title: 'Demand 2', messages: [{ id: 'm_d2', at: t0, role: 'user', content: said }], updatedAt: t0, base: null, known: false });
  script(JSON.stringify(inWords), JSON.stringify(inWords));
  const t2 = await turn({ conversationId: 'lg_dem2', message: { id: 'm_d2', content: said } });
  const s2 = X.Rep.itemById(t2.json.representation, 's_dem');
  ok('a second answer no better: the first stands, without the echo, its first sentence on the canvas and the rest in detail', t2.status === 200 && calls().length === 2 && !X.Rep.itemById(t2.json.representation, 'q_dem') && /^Demand shifts when income/.test(s2?.text ?? '') && !/most students/.test(s2.text) && /most students miss/.test(s2.detail ?? ''), JSON.stringify(s2));
  // a feeling is never pushed into a model
  await putConv({ id: 'lg_feel', title: 'Feel', messages: [{ id: 'm_f1', at: t0, role: 'user', content: 'Prices keep rising and I feel awful about money.' }], updatedAt: t0, base: null, known: false });
  script(JSON.stringify({ read: { kind: 'emotional', goal: 'be heard' }, ops: [{ op: 'add', id: 's_care', kind: 'statement', role: 'support', text: 'That sounds exhausting, and it makes sense to feel worn down.' }] }));
  const t3 = await turn({ conversationId: 'lg_feel', message: { id: 'm_f1', content: 'Prices keep rising and I feel awful about money.' } });
  ok('an emotional turn is not asked again for a model, even with quantity words in it', t3.status === 200 && calls().length === 1);
}

console.log('\n=== what is selected, contradictions, and assessing what is marked ===');
{
  db.reset();
  as('una');
  const said1 = 'Help me think through launching a study app for students.';
  await putConv({ id: 'lg_biz', title: 'Launch', messages: [{ id: 'm_b1', at: t0, role: 'user', content: said1 }], updatedAt: t0, base: null, known: false });
  script({
    read: { kind: 'strategic', goal: 'launch plan' },
    ops: [
      { op: 'add', id: 'a_market', kind: 'premise', text: 'Our target market is university students' },
      { op: 'add', id: 'a_price', kind: 'assumption', text: 'Students will pay £6 a month' },
      { op: 'add', id: 'd_launch', kind: 'decision', status: 'made', text: 'Launch in September' },
      { op: 'add', id: 'g_growth', kind: 'objective', text: 'Reach 1,000 paying customers' },
      { op: 'relate', from: 'a_price', to: 'a_market', kind: 'depends_on' },
      { op: 'relate', from: 'd_launch', to: 'a_price', kind: 'depends_on' },
    ],
  });
  const t1 = await turn({ conversationId: 'lg_biz', message: { id: 'm_b1', content: said1 }, history: [{ id: 'm_b1', role: 'user', content: said1 }] });
  const rep1 = t1.json.representation;
  ok('assumptions, a goal and a decision are read from the assistant’s words (premise, objective)', X.Rep.itemById(rep1, 'a_market')?.kind === 'assumption' && X.Rep.itemById(rep1, 'g_growth')?.kind === 'goal', JSON.stringify(rep1.items.map((i) => i.kind)));
  ok('…a decision the assistant adds is only proposed', X.Rep.itemById(rep1, 'd_launch').status === 'proposed');
  // the person makes the decision and revises the market
  const v = t1.json.version;
  const mine = await ops('lg_biz', { ops: [{ op: 'status', id: 'd_launch', status: 'made' }, { op: 'update', id: 'a_market', set: { text: 'Our target market is early-stage startups' } }], version: v });
  const rep2 = mine.json.representation;
  ok('the person’s revision marks what rests on it to reconsider (the price assumption), saved', X.Rep.itemById(rep2, 'a_price').review?.from?.includes('a_market'));
  // a turn about a selection, asking for contradictions
  const said2 = 'Find contradictions between these';
  script({
    read: { kind: 'strategic', goal: 'contradictions' },
    ops: [
      { op: 'relate', from: 'a_price', to: 'a_market', kind: 'contradicts', status: 'established', why: 'Startups pay far more than students do' },
      { op: 'status', id: 'd_launch', status: 'reversed' },
      { op: 'assess', id: 'a_price', verdict: 'doubtful', note: 'Startups pay more than students' },
    ],
  });
  const t2 = await turn({ conversationId: 'lg_biz', message: { id: 'm_b2', content: said2 }, history: [{ id: 'm_b1', role: 'user', content: said1 }, { id: 'm_b2', role: 'user', content: said2 }], selection: ['a_price', 'a_market', 'not_here'], task: 'contradictions' });
  const u = userOf(calls()[0]);
  ok('the assistant is told what is selected, from what is stored: kinds, standings, provenance, how they relate', /SELECTED ON THE CANVAS \(2\)/.test(u) && /a_price · assumption \(assumption · held\) · the assistant’s interpretation · Students will pay £6 a month · marked to reconsider/.test(u) && /a_price depends on a_market/.test(u), u.slice(u.indexOf('SELECTED'), u.indexOf('SELECTED') + 500));
  ok('…and what kind of answer is wanted, without resolving anything', /TASK: suggest contradictions/.test(u) && /Do not resolve them/.test(u));
  ok('…a component not in this representation is not invented into the context', !/not_here/.test(u.slice(u.indexOf('SELECTED'))));
  const rep3 = t2.json.representation;
  const c = rep3.relations.find((r) => r.kind === 'contradicts');
  ok('a suggested contradiction is never established by the assistant’s say-so… it is kept as it said, with its reason', !!c && c.by === 'ai' && c.why === 'Startups pay far more than students do');
  ok('the assistant cannot reverse the person’s decision', X.Rep.itemById(rep3, 'd_launch').status === 'made');
  ok('its assessment of the marked assumption is beside it: the words unchanged, still marked', X.Rep.itemById(rep3, 'a_price').review?.verdict === 'doubtful' && X.Rep.itemById(rep3, 'a_price').text === 'Students will pay £6 a month');
  ok('…and it is found as a tension, said to be the assistant’s', X.Tensions.tensionsOf(rep3).some((x) => x.found === 'assistant'));
  // rejecting it: never suggested again
  const rej = await ops('lg_biz', { ops: [{ op: 'reject', from: 'a_price', to: 'a_market', kind: 'contradicts' }], version: t2.json.version });
  ok('the person rejects the suggestion: gone, and remembered', rej.status === 200 && !rej.json.representation.relations.some((r) => r.kind === 'contradicts') && rej.json.representation.rejected?.length === 1);
  script({ read: { kind: 'strategic', goal: 'again' }, ops: [{ op: 'relate', from: 'a_price', to: 'a_market', kind: 'contradicts' }, { op: 'add', id: 'c_x', kind: 'caveat', text: 'Startup budgets vary widely' }] });
  const t3 = await turn({ conversationId: 'lg_biz', message: { id: 'm_b3', content: 'Look again' }, history: [{ id: 'm_b3', role: 'user', content: 'Look again' }] });
  ok('…the assistant is told it was rejected, and cannot suggest it again', /REJECTED BY THE PERSON/.test(userOf(calls()[0])) && !t3.json.representation.relations.some((r) => r.kind === 'contradicts'));
  const ass = await ops('lg_biz', { ops: [{ op: 'assess', id: 'a_price', verdict: 'holds' }], version: t3.json.version });
  ok('the person cannot write the assistant’s assessment', ass.status === 200 ? X.Rep.itemById(ass.json.representation, 'a_price').review?.verdict === 'doubtful' : ass.status === 400);
}

console.log('\n=== the allocation: proportional, validated, repaired at most once ===');
{
  as('una');
  // the over-built answer the earlier pipeline gave to a simple question: a full tax-and-welfare simulation
  const said = 'Explain supply and demand';
  await putConv({ id: 'lg_sd', title: 'Markets', messages: [{ id: 'm_sd1', at: t0, role: 'user', content: said }], updatedAt: t0, base: null, known: false });
  const overbuilt = {
    allocation: { objective: 'how prices are set', essential: ['demand', 'supply', 'equilibrium'], levels: { visual: 'diagram', interaction: 'inspect' } },
    read: { kind: 'scientific', goal: 'understand supply and demand' },
    ops: [
      { op: 'add', id: 'v_a', kind: 'variable', name: 'a', value: 100, min: 20, max: 200, text: 'Demand intercept' },
      { op: 'add', id: 'v_b', kind: 'variable', name: 'b', value: 1, min: 0.1, max: 5, text: 'Demand slope' },
      { op: 'add', id: 'v_c', kind: 'variable', name: 'c', value: 10, min: 0, max: 100, text: 'Supply intercept' },
      { op: 'add', id: 'v_d', kind: 'variable', name: 'd', value: 1, min: 0.1, max: 5, text: 'Supply slope' },
      { op: 'add', id: 'v_t', kind: 'variable', name: 'tax', value: 10, min: 0, max: 60, text: 'Tax per unit' },
      { op: 'add', id: 'e_q', kind: 'equation', expr: 'Q = (a - c - tax) / (b + d)', text: 'Quantity traded' },
      { op: 'add', id: 'e_q0', kind: 'equation', expr: 'Q0 = (a - c) / (b + d)', text: 'Quantity with no tax' },
      { op: 'add', id: 'e_dwl', kind: 'equation', expr: 'DWL = tax * (Q0 - Q) / 2', text: 'Deadweight loss' },
      { op: 'add', id: 'm_dwl', kind: 'metric', text: 'Deadweight loss', expr: 'DWL' },
      { op: 'add', id: 'p_m', kind: 'plot', text: 'The market', x: { min: 0, max: 110, label: 'Quantity' }, series: [{ expr: 'a - b*x', label: 'Demand' }, { expr: 'c + d*x', label: 'Supply' }, { expr: 'c + d*x + tax', label: 'Supply with the tax', style: 'dashed' }, { kind: 'area', top: 'a - b*x', bottom: 'c + d*x', from: 'Q', to: 'Q0', label: 'Deadweight loss' }, { kind: 'point', x: 'Q0', y: 'a - b*Q0', label: 'Equilibrium' }] },
      { op: 'add', id: 's_dem', kind: 'statement', text: 'Demand is how much buyers want at each price.' },
      { op: 'add', id: 's_sup', kind: 'statement', text: 'Supply is how much sellers offer at each price.' },
      { op: 'add', id: 's_eq', kind: 'statement', text: 'At equilibrium the two meet and the market clears.' },
    ],
  };
  script(overbuilt);
  const t = await turn({ conversationId: 'lg_sd', message: { id: 'm_sd1', content: said } });
  const budgetOf = (c) => c?.max_completion_tokens ?? c?.max_tokens ?? 0;
  const sdBudget = budgetOf(calls()[0]);
  const rep = t.json.representation;
  const shown = rep.items.filter((i) => !i.alloc?.attention);
  ok('a simple question: one model call, and the answer it gave held to the allocation', t.status === 200 && calls().length === 1 && t.json.allocation?.intent === 'concept' && t.json.allocation.responsibility === 'explain', JSON.stringify(t.json).slice(0, 300));
  ok('…the model was told the allocation, binding, before what was said', /ALLOCATION \(binding/.test(userOf(calls()[0])) && /visual diagram/.test(userOf(calls()[0])) && /responsibility \(explain\)/.test(userOf(calls()[0])));
  ok('…no controls and no equations in front of the person (folded to their names, all still there)', shown.every((i) => i.kind !== 'variable' && i.kind !== 'equation') && rep.items.filter((i) => i.kind === 'variable').length === 5);
  ok('…the graph shows demand, supply and the equilibrium; the tax and the deadweight loss are not shown', rep.items.find((i) => i.kind === 'plot').prim.data.series.map((x) => x.label).join('|') === 'Demand|Supply|Equilibrium' && !shown.some((i) => /tax|deadweight/i.test(i.text)));
  ok('…what was kept back stays within reach, off the canvas', (rep.allocation?.deferred ?? []).some((d) => /deadweight/i.test(d.concept)) && rep.allocation.objective === 'how prices are set');
  ok('…the narrowing is recorded in the metrics (allocation latency, calls, repairs, findings)', t.json.allocation.metrics.calls === 1 && t.json.allocation.metrics.repairs === 0 && t.json.allocation.metrics.narrowed > 0 && typeof t.json.allocation.metrics.ms === 'number');
  const u = await undo('lg_sd', t.json.entry.id);
  ok('…and undone as one change, the workspace’s allocation with it', u.status === 200 && u.json.representation.items.length === 0 && !u.json.representation.allocation);

  // a fact: one small call, nothing more
  await putConv({ id: 'lg_jp', title: 'Japan', messages: [{ id: 'm_jp1', at: t0, role: 'user', content: 'What is the capital of Japan?' }], updatedAt: t0, base: null, known: false });
  script({ read: { kind: 'factual' }, ops: [{ op: 'add', id: 's_tokyo', kind: 'statement', role: 'answer', basis: 'known', text: 'Tokyo.' }] });
  const jp = await turn({ conversationId: 'lg_jp', message: { id: 'm_jp1', content: 'What is the capital of Japan?' } });
  ok('the capital of Japan: one call with a small budget (2,000 tokens below an explanation’s), the answer in a sentence', jp.status === 200 && calls().length === 1 && sdBudget - budgetOf(calls()[0]) >= 2000 && jp.json.representation.items.length === 1 && jp.json.allocation.responsibility === 'answer', JSON.stringify({ sd: sdBudget, jp: budgetOf(calls()[0]) }));

  // the person's own place in attention, and a standing instruction, through the representation's route
  const v0 = jp.json.version;
  const folded = await ops('lg_jp', { ops: [{ op: 'attend', id: 's_tokyo', attention: 'expandable' }], version: v0 });
  ok('the person folds a component away through the representation route (presentation only, undoable)', folded.status === 200 && X.Rep.itemById(folded.json.representation, 's_tokyo').alloc?.attention === 'expandable' && X.Rep.itemById(folded.json.representation, 's_tokyo').text === 'Tokyo.', JSON.stringify(folded.json).slice(0, 200));
  const standing = await ops('lg_jp', { ops: [{ op: 'allocate', set: { explicit: { depth: 'core' } } }], version: folded.json.version });
  ok('…and gives the workspace a standing instruction', standing.status === 200 && standing.json.representation.allocation?.explicit?.depth === 'core');
  const back = await undo('lg_jp', standing.json.entry.id);
  ok('…undone like any change', back.status === 200 && !back.json.representation.allocation?.explicit);

  // a decision described in words: asked once more, for the comparison
  const dq = 'Should we target startups or university students?';
  await putConv({ id: 'lg_dq', title: 'Market', messages: [{ id: 'm_dq1', at: t0, role: 'user', content: dq }], updatedAt: t0, base: null, known: false });
  const words = { read: { kind: 'decision' }, ops: [{ op: 'add', id: 's_1', kind: 'statement', text: 'Startups pay more.' }, { op: 'add', id: 's_2', kind: 'statement', text: 'Students are easier to reach.' }] };
  const composed = { allocation: { essential: ['willingness to pay', 'reach'] }, read: { kind: 'decision' }, ops: [{ op: 'add', id: 'p_cmp', kind: 'matrix', text: 'Startups or university students', columns: ['Option', 'Willingness to pay', 'Reach'], rows: [['Startups', 'High', 'Low'], ['University students', 'Low', 'High']] }, { op: 'add', id: 'a_budget', kind: 'assumption', text: 'Startups have budget for tools', status: 'held' }, { op: 'add', id: 'u_goal', kind: 'unknown', text: 'Is revenue or growth the goal this year?' }, { op: 'add', id: 's_crit', kind: 'statement', text: 'The criteria that decide between them: willingness to pay and reach.' }] };
  script(words, composed);
  const d = await turn({ conversationId: 'lg_dq', message: { id: 'm_dq1', content: dq } });
  ok('a choice described in words: asked once more (uncounted), told what does not fit, the comparison kept', d.status === 200 && calls().length === 2 && /does not fit/.test(calls()[1].messages.at(-1).content) && d.json.representation.items.some((i) => i.kind === 'matrix') && d.json.allocation.metrics.repairs === 1, JSON.stringify(d.json.allocation?.metrics));
  ok('…the decision stays the person’s: options, criteria and assumptions, nothing decided', d.json.allocation.responsibility === 'collaborate' && !d.json.representation.items.some((i) => i.kind === 'decision' && i.status === 'made'));

  // an Omnibox control reaching the route: the components it is about, made simpler
  script({ allocation: { essential: ['demand'] }, read: { kind: 'scientific' }, ops: [{ op: 'update', id: 's_dem', text: 'Demand: how much people want to buy.' }] });
  await putConv({ id: 'lg_sd', title: 'Markets', messages: [{ id: 'm_sd1', at: t0, role: 'user', content: said }, { id: 'm_sd2', at: t0 + 1, role: 'user', content: 'Make this simpler' }], updatedAt: t0 + 1, base: null, known: false });
  script(overbuilt);
  const again = await turn({ conversationId: 'lg_sd', message: { id: 'm_sd1', content: said } });
  script({ read: { kind: 'scientific' }, ops: [{ op: 'update', id: 's_dem', text: 'Demand: how much people want to buy.' }] });
  const simp = await turn({ conversationId: 'lg_sd', message: { id: 'm_sd2', content: 'Make this simpler' }, selection: ['s_dem'], adjust: { move: 'simpler', target: ['r:s_dem'] }, state: { tendency: { detail: 'less' } } });
  ok('“make this simpler” on a selection: a reallocation of that component, simpler on every dimension it has', again.status === 200 && simp.status === 200 && simp.json.allocation.intent === 'refine' && simp.json.allocation.target.join() === 'r:s_dem' && /target|about these components only/.test(userOf(calls()[0])) && simp.json.allocation.explicit?.depth, JSON.stringify(simp.json.allocation).slice(0, 400));
  script({ read: { kind: 'scientific' }, ops: [{ op: 'update', id: 's_dem', text: 'Demand: what people want to buy at each price.' }] });
  const bogus = await turn({ conversationId: 'lg_sd', message: { id: 'm_sd2', content: 'Make this simpler' }, adjust: { move: 'take over', target: ['javascript:x'] }, state: { tendency: { detail: 'genius' } } });
  ok('…an unknown control or a malformed session state is ignored, never trusted', bogus.status === 200 && bogus.json.allocation.intent !== 'refine', JSON.stringify({ s: bogus.status, j: bogus.json }).slice(0, 300));
}

console.log('\n=== exploring: the person’s other work, provenance checked, never another account’s ===');
{
  // their other work: a conversation's workspace about pricing; another account's work about the same thing
  as('una');
  await putConv({ id: 'lg_price', title: 'Pricing', messages: [{ id: 'm_p1', at: t0, role: 'user', content: 'Pricing' }], updatedAt: t0, base: null, known: false });
  const priced = await ops('lg_price', { ops: [{ op: 'add', item: { id: 's_tiers', kind: 'statement', text: 'Team pricing tiers for product teams' } }], version: 0 });
  const tiers = priced.json?.representation?.items?.find((i) => /Team pricing/.test(i.text))?.id;
  as('vic');
  await putConv({ id: 'lg_vicp', title: 'Vic’s product', messages: [{ id: 'm_v1', at: t0, role: 'user', content: 'Mine' }], updatedAt: t0, base: null, known: false });
  const vics = await ops('lg_vicp', { ops: [{ op: 'add', item: { id: 's_vic', kind: 'statement', text: 'Vic’s secret product roadmap' } }], version: 0 });
  const vicId = vics.json?.representation?.items?.[0]?.id;
  as('una');
  const said = 'Explore new product opportunities for Socria.';
  await putConv({ id: 'lg_br', title: 'Opportunities', messages: [{ id: 'm_br1', at: t0, role: 'user', content: said }], updatedAt: t0, base: null, known: false });
  script({
    allocation: { objective: 'product opportunities' },
    read: { kind: 'strategic' },
    ops: [
      { op: 'add', id: 'g_opps', kind: 'goal', text: 'New product opportunities for Socria' },
      { op: 'add', id: 'i_teams', kind: 'idea', text: 'Socria for product teams', basis: 'your work', from: { key: 'c:lg_price', id: tiers }, detail: 'Builds on the team pricing already worked out.' },
      { op: 'add', id: 'i_vic', kind: 'idea', text: 'A product roadmap service', basis: 'project', from: { key: 'c:lg_vicp', id: vicId } },
      { op: 'add', id: 'i_web', kind: 'idea', text: 'Lab notebooks for product teams', basis: 'research', links: [{ url: 'https://invented.example/study', title: 'A study' }] },
      { op: 'add', id: 'i_tutor', kind: 'idea', text: 'Socratic tutoring for exam revision' },
      { op: 'add', id: 'u_pay', kind: 'unknown', text: 'Who would pay first?' },
    ],
  });
  const t = await turn({ conversationId: 'lg_br', message: { id: 'm_br1', content: said } });
  const prompt = userOf(calls()[0]);
  const rep = t.json?.representation;
  const idea = (re) => rep?.items?.find((i) => i.kind === 'idea' && re.test(i.text));
  ok('recognised as an exploration, with nothing switched on: divergent, from the start', t.status === 200 && t.json.allocation?.exploration?.move === 'start' && t.json.allocation.exploration.thinking === 'diverge', JSON.stringify(t.json?.allocation ?? t.json).slice(0, 300));
  ok('the model is shown the person’s related work by workspace and id, as data', !!tiers && prompt.includes('WHAT THE PERSON ALREADY HAS') && prompt.includes(`[key c:lg_price · id ${tiers}]`), prompt.slice(0, 600));
  ok('…never another account’s work', !prompt.includes('Vic’s secret') && !prompt.includes('lg_vicp'));
  ok('…no research section where no search is available, and told every other idea is a suggestion', !prompt.includes('RESEARCH (web results') && /no research is available for this/.test(prompt) && t.json.allocation.exploration.research !== 'external');
  ok('an idea drawn from their work keeps where it came from', idea(/^Socria for product teams/)?.basis === 'project' && idea(/^Socria for product teams/)?.from?.id === tiers, JSON.stringify(idea(/^Socria for product teams/)));
  ok('an idea claiming another account’s component: the claim removed, shown as a suggestion', idea(/roadmap/)?.basis === 'suggested' && !idea(/roadmap/)?.from);
  ok('an idea claiming research it was not given: the page dropped, shown as a suggestion', idea(/Lab notebooks/)?.basis === 'suggested' && !idea(/Lab notebooks/)?.links);
  ok('each direction is part of the goal it serves (placed with it)', rep.items.filter((i) => i.kind === 'idea').every((i) => rep.relations.some((r) => r.from === i.id && r.kind === 'part_of')));

  // an exploratory move from the Omnibox or the action bar reaches the route as a move on named components
  const ids = rep.items.filter((i) => i.kind === 'idea').map((i) => i.id);
  await putConv({ id: 'lg_br', title: 'Opportunities', messages: [{ id: 'm_br1', at: t0, role: 'user', content: said }, { id: 'm_br2', at: t0 + 1, role: 'user', content: 'Combine these two ideas.' }], updatedAt: t0 + 1, base: null, known: false });
  script({ read: { kind: 'strategic' }, ops: [{ op: 'add', id: 'i_both', kind: 'idea', text: 'Revision rooms for product teams', detail: 'Tutoring’s questioning, run on a team’s own product decisions.' }] });
  const cb = await turn({ conversationId: 'lg_br', message: { id: 'm_br2', content: 'Combine these two ideas.' }, idea: { move: 'combine', target: [`r:${ids[0]}`, `r:${ids[3]}`, 'javascript:x'] } });
  const both = cb.json?.representation?.items?.find((i) => i.text === 'Revision rooms for product teams');
  ok('combine: one call, the move and its components allocated (anything malformed left out)', cb.status === 200 && calls().length === 1 && cb.json.allocation.exploration?.move === 'combine' && cb.json.allocation.target.join() === `r:${ids[0]},r:${ids[3]}`, JSON.stringify({ calls: calls().length, ex: cb.json?.allocation?.exploration, target: cb.json?.allocation?.target, ids, f: cb.json?.allocation?.findings }).slice(0, 600));
  ok('…the new concept derived from both, the originals untouched', !!both && [ids[0], ids[3]].every((p) => cb.json.representation.relations.some((r) => r.from === both.id && r.to === p && r.kind === 'derives')) && ids.every((id) => cb.json.representation.items.some((i) => i.id === id)));
  ok('…the model was told the move in the allocation', /move: combine on r:/.test(userOf(calls()[0])) && /never their descriptions joined/.test(userOf(calls()[0])));
  script({ read: { kind: 'strategic' }, ops: [{ op: 'add', id: 'i_other', kind: 'idea', text: 'Decision diaries for small firms' }, { op: 'add', id: 'i_other2', kind: 'idea', text: 'Peer review circles for founders' }] });
  const bogus = await turn({ conversationId: 'lg_br', message: { id: 'm_br2', content: 'Combine these two ideas.' }, idea: { move: 'take over', target: ['r:g_opps'] } });
  ok('…an unknown move is ignored, never trusted', bogus.status === 200 && bogus.json.allocation.exploration?.move !== 'take over', JSON.stringify(bogus.json).slice(0, 400));
}

console.log('\n=== generating: a collection of candidates, steered, checked honestly ===');
{
  as('una');
  const said = 'I need a name for a new creative software product. Something sophisticated, short, and memorable.';
  await putConv({ id: 'lg_gen', title: 'Naming', messages: [{ id: 'm_g1', at: t0, role: 'user', content: said }], updatedAt: t0, base: null, known: false });
  const collection = { read: { kind: 'creative' }, steer: [{ low: 'Playful', high: 'Sophisticated' }, { low: 'Literal', high: 'Abstract' }], ops: [{ op: 'add', id: 'g_name', kind: 'goal', text: 'A name for a creative software product' }] };
  for (const [d, names] of [['Classical', ['Lumen', 'Opus', 'Aurea']], ['Abstract', ['Ovo', 'Tessel', 'Mira']]]) {
    collection.ops.push({ op: 'add', id: `i_${d.toLowerCase()}`, kind: 'idea', text: d });
    names.forEach((n) => collection.ops.push({ op: 'add', id: `c_${n.toLowerCase()}`, kind: 'candidate', text: n, form: 'name', traits: ['short'] }, { op: 'relate', from: `c_${n.toLowerCase()}`, to: `i_${d.toLowerCase()}`, kind: 'part_of' }));
  }
  script(collection);
  const t = await turn({ conversationId: 'lg_gen', message: { id: 'm_g1', content: said } });
  const rep = t.json?.representation;
  ok('asking for a name is generation, recognised from the words: a collection of name candidates', t.status === 200 && t.json.allocation?.generation?.move === 'generate' && t.json.allocation.generation.form === 'name' && rep.items.filter((i) => i.kind === 'candidate').length === 6, JSON.stringify(t.json?.allocation ?? t.json).slice(0, 300));
  ok('…the model was told the generation, in words, before what was said', /generation \(generate\)/.test(userOf(calls()[0])) && /candidates are names/.test(userOf(calls()[0])));
  ok('…the steering poles it chose for this task, kept with the workspace (one exploration’s, never the person’s)', rep.allocation?.creative?.dims?.map((d) => d.low).join() === 'Playful,Literal');
  // the person shortlists and steers: their own changes, on the version they saw
  const v1 = t.json.version;
  const mine = await ops('lg_gen', { ops: [{ op: 'status', id: 'c_lumen', status: 'shortlisted' }, { op: 'allocate', set: { creative: { say: ['shorter'], avoid: ['corporate'] } } }], version: v1 });
  ok('shortlisting and saying what is wanted: the person’s changes, kept', mine.status === 200 && X.Rep.itemById(mine.json.representation, 'c_lumen').status === 'shortlisted' && mine.json.representation.allocation.creative.said.join() === 'shorter');
  // a steered variation from the Omnibox: the move and what it carries
  await putConv({ id: 'lg_gen', title: 'Naming', messages: [{ id: 'm_g1', at: t0, role: 'user', content: said }, { id: 'm_g2', at: t0 + 1, role: 'user', content: 'Similar to this, but less obvious' }], updatedAt: t0 + 1, base: null, known: false });
  script({ read: { kind: 'creative' }, ops: [{ op: 'add', id: 'c_lume', kind: 'candidate', text: 'Lume' }, { op: 'add', id: 'c_luxa', kind: 'candidate', text: 'Luxa' }] });
  const vy = await turn({ conversationId: 'lg_gen', message: { id: 'm_g2', content: 'Similar to this, but less obvious' }, idea: { move: 'vary', target: ['r:c_lumen', 'javascript:x'], change: ['less obvious', 7], form: 'name' } });
  const vr = vy.json?.representation;
  ok('a variation asked for: one call, the move, its component and what changes (anything malformed left out)', vy.status === 200 && calls().length === 1 && vy.json.allocation.generation?.move === 'vary' && vy.json.allocation.generation.change.join() === 'less obvious' && vy.json.allocation.target.join() === 'r:c_lumen', JSON.stringify(vy.json?.allocation ?? vy.json).slice(0, 300));
  ok('…the model told what was said first and what to avoid', /steering \(what the person said comes first; follow it\): shorter/.test(userOf(calls()[0])) && /never propose: corporate/.test(userOf(calls()[0])));
  ok('…variations derived from it; the shortlist untouched', ['c_lume', 'c_luxa'].every((id) => vr.relations.some((r) => r.from === id && r.to === 'c_lumen' && r.kind === 'derives')) && X.Rep.itemById(vr, 'c_lumen').status === 'shortlisted');
  // whether names are in use: never asked of the model, and said plainly when there is no search to ask
  await putConv({ id: 'lg_gen', title: 'Naming', messages: [{ id: 'm_g1', at: t0, role: 'user', content: said }, { id: 'm_g2', at: t0 + 1, role: 'user', content: 'Similar to this, but less obvious' }, { id: 'm_g3', at: t0 + 2, role: 'user', content: 'Check whether these names are already being used.' }], updatedAt: t0 + 2, base: null, known: false });
  script();
  const ck = await turn({ conversationId: 'lg_gen', message: { id: 'm_g3', content: 'Check whether these names are already being used.' }, idea: { move: 'check', target: ['r:c_lumen', 'r:c_opus'] } });
  ok('checking names: never asked of the model; what a search found (here, nothing) said plainly, never "available" or "cleared"', ck.status === 200 && calls().filter((c) => /COMPOSING THE CANVAS/.test(c.messages?.[0]?.content ?? '')).length === 0 && /nothing has been checked|not a trademark or domain check/.test(ck.json.notice) && !/\b(is|are) available|cleared/i.test(ck.json.notice) && !X.Rep.itemById(ck.json.representation, 'c_lumen').links && ck.json.representation.turns.includes('m_g3'), JSON.stringify(ck.json?.notice));
  const bogus = await turn({ conversationId: 'lg_gen', message: { id: 'm_g3', content: 'x' }, idea: { move: 'take over', target: ['r:c_lumen'] } });
  ok('…an unknown move is never trusted', bogus.json?.allocation?.generation?.move !== 'take over');
}

console.log('\n=== gated as every route that asks a model for the person ===');
{
  const src = readFileSync(join(root, 'app/api/new-logos/represent/route.ts'), 'utf8');
  ok('the trial’s gate, word for word', /const sleep = await sleepGate\(req, userId[^)]*\);\s*if \(sleep\.refuse\) return sleep\.refuse;\s*if \(sleep\.meter\) meterFor\(sleep\.meter\);/.test(src));
  ok('metered in a context of its own, and a refusal mid-request said as resting', /export const POST = withMeter\(async function POST\(/.test(src) && /sleepAnswer\(e\)/.test(src));
  ok('rate-limited as a chat turn', /enforceRateLimit\(req, userId, 'chat'\)/.test(src));
  ok('a new conversation counted against the month’s conversations, once, as the chat route counts it', /chatAlreadyCounted\(userId, convId\)/.test(src) && /checkAllowance\(userId, plan, 'chats'\)/.test(src) && /claimUnit\(userId, plan, 'chats', convId\)/.test(src));
  ok('the second attempt is ours: uncounted', /uncounted\(\(\) => firstAccepted\(/.test(src));
  ok('behind the takeover gate with the other routes that think', /'\/api\/new-logos\/represent'/.test(readFileSync(join(root, 'lib/takeover.ts'), 'utf8')));
  ok('the person’s message is saved before the turn is asked (the route takes in a message already in the conversation)', /owns\(userId, key\)/.test(src));
}

console.log(`\nnew-logos-represent-route: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
