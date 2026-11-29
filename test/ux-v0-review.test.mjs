// SOCRIAUX COLLABORATIVE REVIEW — ITS ROUTES, THROUGH THEIR REAL HANDLERS (Clerk and Supabase faked), AND ITS RULES.
//
// Held down: only a signed-in owner shares a round, and only theirs are listed or changed; the link is derived and
// never stored (only its hash), opens the round for anyone holding it, and stops working when replaced or deleted;
// a reviewer needs no account, but needs a name; a note sits at a point inside the artboard or on it as a whole, of a
// kind, about a decision; a reviewer can take back only what their browser wrote, and their key is never shown; a
// closed round takes no more notes; the owner resolves with a reply the reviewer sees; a deployment without the
// tables says so instead of failing; and what a round decides is every reviewer's latest stance, a resolved request
// no longer standing.

import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve as res } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const OUT = join(here, '.tmp', 'e2e-review');
const FAKE_DB = join(here, 'helpers', 'fake-supabase.mjs');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const swap = {
  name: 'swap',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => {
      const p = a.path.startsWith('@/') ? join(root, a.path.slice(2)) : res(a.resolveDir, a.path);
      if (p === join(root, 'lib', 'supabase')) return { path: pathToFileURL(FAKE_DB).href, external: true };
      return undefined;
    });
    b.onResolve({ filter: /^@clerk\/nextjs\/server$/ }, () => ({ path: pathToFileURL(join(here, 'helpers', 'fake-clerk.mjs')).href, external: true }));
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: join(here, 'helpers', 'server-only-shim.mjs') }));
    b.onResolve({ filter: /^next\/(server|headers)$/ }, (a) => ({ path: `${a.path}.js`, external: true }));
  },
};
const opts = { bundle: true, format: 'esm', platform: 'node', tsconfig: join(root, 'tsconfig.json'), plugins: [swap], external: ['next', 'next/*', 'undici', '@supabase/*'], logLevel: 'error' };
await Promise.all([
  build({ ...opts, entryPoints: [join(root, 'app/api/ux-v0/review/route.ts')], outfile: join(OUT, 'owner.mjs') }),
  build({ ...opts, entryPoints: [join(root, 'app/api/ux-v0/review/open/route.ts')], outfile: join(OUT, 'open.mjs') }),
  build({ ...opts, entryPoints: [join(root, 'lib/ux-v0/design/review.ts')], outfile: join(OUT, 'review.mjs') }),
]);

console.warn = () => {};
console.error = () => {};
process.env.RATE_LIMIT_DISABLED = '1';
process.env.SHARE_SECRET = 'test-share-secret-for-review';
const A = 'user_review_owner';
const B = 'user_review_other';
const C = 'user_review_signed_in_reviewer';
globalThis.__users = { [A]: { firstName: 'Ada', emails: ['a@example.com'] }, [B]: { firstName: 'Bo', emails: ['b@example.com'] }, [C]: { firstName: 'Cleo', emails: ['c@example.com'] } };
const owner = await import(pathToFileURL(join(OUT, 'owner.mjs')).href);
const open = await import(pathToFileURL(join(OUT, 'open.mjs')).href);
const R = await import(pathToFileURL(join(OUT, 'review.mjs')).href);
const { db } = await import(pathToFileURL(FAKE_DB).href);
const { NextRequest } = await import('next/server.js');

let pass = 0;
let fail = 0;
const ok = (n, c, x = '') => (c ? pass++ : (fail++, console.log('FAIL', n, String(x).slice(0, 600))));
const J = JSON.stringify;
async function call(mod, method, { body, uid = null, query = '' } = {}) {
  globalThis.__uid = uid;
  const init = method === 'GET' || (method === 'DELETE' && body === undefined) ? { method } : { method, headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : J(body) };
  const r = await mod[method](new NextRequest(`http://localhost/api/ux-v0/review${mod === open ? '/open' : ''}${query}`, init));
  let json = null;
  try {
    json = await r.json();
  } catch {
    /* not json */
  }
  return { status: r.status, json, text: J(json) };
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const boards = [
  { id: 'ab1', name: 'Launch poster', width: 1080, height: 1350, picture: PNG },
  { id: 'ab2', name: 'Story', width: 1080, height: 1920, picture: PNG },
];
const tokenOf = (url) => url.split('/').pop();
const sha = (s) => createHash('sha256').update(s).digest('hex');
const KEY1 = 'reviewer-key-one-abcdefgh';
const KEY2 = 'reviewer-key-two-abcdefgh';

console.log('\n=== sharing a round ===');
let token = '';
let roundId = '';
{
  ok('signed out: refused', (await call(owner, 'POST', { body: { project: { id: 'p1', name: 'Ferry' }, artboards: boards } })).status === 401);
  const bad = await call(owner, 'POST', { uid: A, body: { project: { id: 'p1', name: 'Ferry' }, artboards: [{ ...boards[0], picture: 'javascript:alert(1)' }] } });
  ok('a picture that is not one: refused', bad.status === 400, bad.text);
  const none = await call(owner, 'POST', { uid: A, body: { project: { id: 'p1', name: 'Ferry' }, artboards: [] } });
  ok('nothing to share: refused', none.status === 400);
  const r = await call(owner, 'POST', { uid: A, body: { project: { id: 'p1', name: 'Ferry campaign' }, message: 'Is the headline strong enough?', artboards: boards } });
  ok('shared: a round and its link', r.status === 200 && r.json.round === 1 && /^\/ux-v0\/review\/[A-Za-z0-9_-]{16,64}$/.test(r.json.url), r.text);
  token = tokenOf(r.json.url);
  roundId = r.json.id;
  const row = db.rows('ux_v0_reviews').find((x) => x.id === roundId);
  ok('kept for its owner, with the artboards as shared', row && row.user_id === A && row.project_id === 'p1' && row.snapshot.artboards.length === 2 && row.boards.every((b) => !('picture' in b)));
  ok('the link is never stored: only its hash', row && row.token_hash === sha(token) && !J(row).includes(token));
  ok('shared by their first name, never their address', row && row.by_name === 'Ada' && !J(row).includes('a@example.com'));
  const second = await call(owner, 'POST', { uid: A, body: { project: { id: 'p1', name: 'Ferry campaign' }, artboards: boards.slice(0, 1) } });
  ok('a second round is round 2', second.status === 200 && second.json.round === 2);
}

console.log('\n=== reviewing by the link ===');
{
  const r = await call(open, 'GET', { query: `?t=${token}&k=${KEY1}` });
  ok('anyone with the link opens it, without an account', r.status === 200 && r.json.review.name === 'Ferry campaign' && r.json.review.round === 1 && r.json.review.by === 'Ada' && r.json.review.artboards.length === 2 && r.json.review.message === 'Is the headline strong enough?', r.text);
  ok('a wrong link opens nothing', (await call(open, 'GET', { query: `?t=${token.slice(0, -2)}xx` })).status === 404);
  ok('a malformed link opens nothing', (await call(open, 'GET', { query: '?t=../../etc' })).status === 404);

  const rev = await call(open, 'POST', { body: { t: token, k: KEY1, author: 'Mina (client)', note: { artboard: 'ab1', x: 5000, y: 300, kind: 'revision', decision: 'type', text: 'The headline needs to be larger.' } } });
  ok('a revision at a point: kept, the point held inside the artboard', rev.status === 200 && rev.json.note.x === 1080 && rev.json.note.y === 300 && rev.json.note.kind === 'revision' && rev.json.note.decision === 'type' && rev.json.note.mine === true, rev.text);
  const stored = db.rows('ux_v0_review_notes').find((n) => n.id === rev.json.note.id);
  ok('kept for the round’s owner, the key only as a hash', stored && stored.user_id === A && stored.review_id === roundId && stored.author_key_hash && stored.author_key_hash !== KEY1 && !J(stored).includes(KEY1));
  const appr = await call(open, 'POST', { body: { t: token, k: KEY2, author: 'Jun', note: { artboard: 'ab1', kind: 'approve', text: '' } } });
  ok('an approval with neither point nor decision approves the whole artboard', appr.status === 200 && appr.json.note.decision === 'whole' && appr.json.note.x === undefined, appr.text);
  const ty = await call(open, 'POST', { body: { t: token, k: KEY2, author: 'Jun', note: { artboard: 'ab1', kind: 'approve', decision: 'colour', text: 'Love this palette' } } });
  ok('an approval of one decision', ty.status === 200 && ty.json.note.decision === 'colour');
  ok('a comment needs words', (await call(open, 'POST', { body: { t: token, k: KEY1, author: 'Mina', note: { artboard: 'ab1', kind: 'comment', text: '   ' } } })).status === 400);
  const noName = await call(open, 'POST', { body: { t: token, k: KEY1, author: ' ', note: { artboard: 'ab1', kind: 'comment', text: 'Hello' } } });
  ok('a reviewer without an account needs a name', noName.status === 400 && /name/i.test(noName.json.error), noName.text);
  ok('only the round’s artboards', (await call(open, 'POST', { body: { t: token, k: KEY1, author: 'Mina', note: { artboard: 'nope', kind: 'comment', text: 'Hi' } } })).status === 400);
  ok('a kind it knows', (await call(open, 'POST', { body: { t: token, k: KEY1, author: 'Mina', note: { artboard: 'ab1', kind: 'shout', text: 'Hi' } } })).status === 400);
  const signed = await call(open, 'POST', { uid: C, body: { t: token, k: KEY1, author: '', note: { artboard: 'ab2', kind: 'comment', text: 'Nice motion.' } } });
  ok('a signed-in reviewer: named from their account, the account noted', signed.status === 200 && signed.json.note.author === 'Cleo' && db.rows('ux_v0_review_notes').some((n) => n.id === signed.json.note.id && n.author_user === C), signed.text);

  const mine = await call(open, 'GET', { query: `?t=${token}&k=${KEY1}` });
  const theirs = await call(open, 'GET', { query: `?t=${token}&k=${KEY2}` });
  ok('each browser sees which notes are its own', mine.json.notes.filter((n) => n.mine).length === 2 && theirs.json.notes.filter((n) => n.mine).length === 2 && mine.json.notes.length === 4);
  ok('no key, and no account, is ever shown', !/author_key_hash|author_user|reviewer-key/.test(mine.text) && !mine.text.includes(C));
  const light = await call(open, 'GET', { query: `?t=${token}&k=${KEY1}&since=1` });
  ok('the page’s polling reads only the notes and whether the round is closed: never the pictures again', light.status === 200 && light.json.notes.length === 4 && light.json.closed === false && !('review' in light.json) && !light.text.includes('data:image'), light.text.slice(0, 200));
  const steal = await call(open, 'DELETE', { body: { t: token, k: KEY2, id: rev.json.note.id } });
  ok('nobody takes back another reviewer’s note', steal.status === 403 && db.rows('ux_v0_review_notes').some((n) => n.id === rev.json.note.id));
  const extra = await call(open, 'POST', { body: { t: token, k: KEY1, author: 'Mina', note: { artboard: 'ab2', kind: 'comment', text: 'Typo in the date' } } });
  const back = await call(open, 'DELETE', { body: { t: token, k: KEY1, id: extra.json.note.id } });
  ok('a reviewer takes back their own', back.status === 200 && !db.rows('ux_v0_review_notes').some((n) => n.id === extra.json.note.id));
}

console.log('\n=== the owner’s side ===');
{
  const list = await call(owner, 'GET', { uid: A, query: '?project=p1' });
  const r1 = list.json?.reviews?.find((r) => r.id === roundId);
  ok('the owner lists their rounds, newest first, with the notes', list.status === 200 && list.json.reviews.length === 2 && list.json.reviews[0].round === 2 && r1 && r1.notes.length === 4, list.text);
  ok('the link can be copied again: the same link, derived again', r1 && tokenOf(r1.url) === token);
  ok('the owner is shown no reviewer’s key', !/author_key_hash|reviewer-key/.test(list.text));
  ok('the list of rounds carries the message but never the pictures', r1.message === 'Is the headline strong enough?' && !list.text.includes('data:image'));
  ok('another account sees none of them', (await call(owner, 'GET', { uid: B, query: '?project=p1' })).json.reviews.length === 0);
  ok('another account changes nothing', (await call(owner, 'PATCH', { uid: B, body: { id: roundId, close: true } })).status === 404 && (await call(owner, 'DELETE', { uid: B, query: `?id=${roundId}` })).status === 200 && db.rows('ux_v0_reviews').some((r) => r.id === roundId));

  const note = r1.notes.find((n) => n.kind === 'revision');
  const res1 = await call(owner, 'PATCH', { uid: A, body: { id: roundId, note: note.id, resolved: true, reply: 'Made it 20% larger.' } });
  ok('the owner resolves a request, with a reply', res1.status === 200, res1.text);
  const seen = await call(open, 'GET', { query: `?t=${token}` });
  const n2 = seen.json.notes.find((n) => n.id === note.id);
  ok('…which the reviewer sees', n2?.resolved?.reply === 'Made it 20% larger.' && n2.resolved.at > 0);
  ok('a note not in that round: not found', (await call(owner, 'PATCH', { uid: A, body: { id: roundId, note: 'rn_nope', resolved: true } })).status === 404);

  ok('closed: no more notes', (await call(owner, 'PATCH', { uid: A, body: { id: roundId, close: true } })).status === 200 && (await call(open, 'POST', { body: { t: token, k: KEY1, author: 'Mina', note: { artboard: 'ab1', kind: 'comment', text: 'One more' } } })).status === 409);
  ok('…but it can still be read', (await call(open, 'GET', { query: `?t=${token}` })).json.review.closed === true);
  ok('opened again: notes again', (await call(owner, 'PATCH', { uid: A, body: { id: roundId, close: false } })).status === 200 && (await call(open, 'POST', { body: { t: token, k: KEY1, author: 'Mina', note: { artboard: 'ab1', kind: 'comment', text: 'One more' } } })).status === 200);

  const reset = await call(owner, 'PATCH', { uid: A, body: { id: roundId, reset: true } });
  const fresh = tokenOf(reset.json?.url ?? '');
  ok('a new link: the old one opens nothing, the new one does', reset.status === 200 && fresh !== token && (await call(open, 'GET', { query: `?t=${token}` })).status === 404 && (await call(open, 'GET', { query: `?t=${fresh}` })).status === 200, reset.text);

  const del = await call(owner, 'DELETE', { uid: A, query: `?id=${roundId}` });
  ok('deleted: the round, its notes, and its link', del.status === 200 && !db.rows('ux_v0_reviews').some((r) => r.id === roundId) && !db.rows('ux_v0_review_notes').some((n) => n.review_id === roundId) && (await call(open, 'GET', { query: `?t=${fresh}` })).status === 404);
}

console.log('\n=== a deployment without the tables ===');
{
  db.absent.add('ux_v0_reviews');
  db.absent.add('ux_v0_review_notes');
  const r = await call(owner, 'POST', { uid: A, body: { project: { id: 'p2', name: 'X' }, artboards: boards } });
  ok('sharing says it is not set up, rather than failing', r.status === 503 && /not set up/i.test(r.json.error), r.text);
  const l = await call(owner, 'GET', { uid: A, query: '?project=p2' });
  ok('the list is empty, and says why', l.status === 200 && l.json.reviews.length === 0 && l.json.setup === false);
  ok('a link opens nothing', (await call(open, 'GET', { query: `?t=${'a'.repeat(32)}` })).status === 404);
  db.absent.delete('ux_v0_reviews');
  db.absent.delete('ux_v0_review_notes');
}

console.log('\n=== what a round decides ===');
{
  const N = (o) => ({ id: `n${Math.random().toString(36).slice(2, 8)}`, artboard: 'ab1', kind: 'comment', text: 'x', author: 'A', at: 1, ...o });
  const rows = (notes) => Object.fromEntries(R.decisionsOf(notes, 'ab1').map((d) => [d.decision, d]));
  let d = rows([N({ kind: 'approve', decision: 'type', author: 'Ana', at: 1 }), N({ kind: 'revision', decision: 'type', author: 'Ben', at: 2 })]);
  ok('one approval and one open request: the request stands', d.type.state === 'revision' && d.type.approvedBy.join() === 'Ana' && d.type.revisionBy.join() === 'Ben');
  d = rows([N({ kind: 'approve', decision: 'type', author: 'Ana', at: 1 }), N({ kind: 'revision', decision: 'type', author: 'Ben', at: 2, resolved: { at: 5 } })]);
  ok('a resolved request no longer stands', d.type.state === 'approved');
  d = rows([N({ kind: 'revision', decision: 'colour', author: 'Ana', at: 1 }), N({ kind: 'approve', decision: 'colour', author: 'ana', at: 3 })]);
  ok('a reviewer’s later approval replaces their earlier request', d.colour.state === 'approved' && d.colour.revisionBy.length === 0);
  d = rows([N({ kind: 'approve', decision: 'colour', author: 'Ana', at: 1 }), N({ kind: 'revision', decision: 'colour', author: 'Ana', at: 4 })]);
  ok('…and a later request their approval', d.colour.state === 'revision' && d.colour.approvedBy.length === 0);
  d = rows([N({ kind: 'approve', x: 10, y: 10, author: 'Ana' })]);
  ok('an approval at a point is about an element, not a decision', Object.values(d).every((r) => r.state === 'open'));
  const n = R.numbered([N({ at: 5, id: 'b' }), N({ at: 1, id: 'a' }), N({ artboard: 'ab2', at: 2, id: 'c' })], 'ab1');
  ok('pins are numbered in the order notes were left, per artboard', n.map((x) => `${x.id}${x.n}`).join() === 'a1,b2');
  const sum = R.reviewSummary([N({ kind: 'revision' }), N({ kind: 'revision', resolved: { at: 1 } }), N({ kind: 'approve' }), N({ kind: 'comment' })]);
  ok('a round summed up', sum.open === 1 && sum.approvals === 1 && sum.comments === 1 && sum.said === '1 revision open · 1 approval · 1 comment', sum.said);
  const w = R.revisionWords(N({ kind: 'revision', decision: 'type', author: 'Mina', text: 'Bigger, please.', x: 300, y: 200 }), 'Launch poster', null);
  ok('a revision as the designer is asked it: who, about what, where, the words exactly', /Mina/.test(w) && /typography/.test(w) && /300 px from the left and 200 px from the top/.test(w) && /“Bigger, please\.”/.test(w) && /keep everything they did not mention/.test(w), w);
  ok('…on the element at the point when there is one', /the selected element/.test(R.revisionWords(N({ kind: 'revision', x: 3, y: 4, text: 'x' }), 'P', 'e12')));
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, name: `A${i}`, width: 100, height: 100, picture: PNG }));
  ok('a round holds 24 artboards at most', R.normalizeSnapshot({ name: 'x', artboards: many }).artboards.length === 24);
  ok('a picture too heavy is refused', R.normalizeSnapshot({ name: 'x', artboards: [{ ...boards[0], picture: `data:image/jpeg;base64,${'A'.repeat(1_700_000)}` }] }) === null);
  ok('an artboard of no size is refused', R.normalizeSnapshot({ name: 'x', artboards: [{ ...boards[0], width: 0 }] }) === null);
  const rn = R.readNote({ artboard: 'ab1', kind: 'revision', x: -40, y: 99999, text: ' line one\n\n\n\nline two ' }, boards, ' Mina ');
  ok('a note held to shape: point inside, lines kept, name trimmed', rn.ok && rn.note.x === 0 && rn.note.y === 1350 && rn.note.text === 'line one\n\nline two' && rn.note.author === 'Mina', J(rn));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
