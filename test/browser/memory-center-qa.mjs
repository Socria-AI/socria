// test/browser/memory-center-qa.mjs — the Memory page's Socria Memory section (components/mind/MemoryCenter.tsx) in a
// real browser, against the real memory routes.
//
// The component is bundled as the app bundles it; every request it makes is answered by the real route handlers
// (app/api/memory/v1/*, app/api/account/memory), bundled with test/helpers/memory-harness.mjs against the in-memory
// database and a fake Clerk session for one person. Nothing goes over the network. What is checked is what a person
// does on the page, and what that did in the database:
//
//   the memories they have are listed with where they came from; search narrows the list
//   "Tell Socria" performs what it says (a memory is kept)
//   Correct changes the words and keeps the old version as history
//   Delete asks inline, in words — never a browser dialog — and removes the memory and leaves a tombstone
//   a product switch is stored
//   Export downloads everything as JSON
//
//   node test/browser/memory-center-qa.mjs      (screenshots in $UXV0_OUT/memory-center-qa/ or the system temp dir)

import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { memoryHarness } from '../helpers/memory-harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..');
const OUT = join(process.env.UXV0_OUT || tmpdir(), 'memory-center-qa');
mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');

let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n + '  ' + x)));

// ── the server side: the real routes ───────────────────────────────

const { M, db, as, call } = await memoryHarness('qa-memory-center', {
  memories: 'app/api/memory/v1/memories/route.ts',
  memory: 'app/api/memory/v1/memories/[id]/route.ts',
  settings: 'app/api/memory/v1/settings/route.ts',
  command: 'app/api/memory/v1/command/route.ts',
  exported: 'app/api/memory/v1/export/route.ts',
  links: 'app/api/memory/v1/links/route.ts',
  org: 'app/api/memory/v1/org/route.ts',
  orgItem: 'app/api/memory/v1/org/[id]/route.ts',
  clear: 'app/api/account/memory/route.ts',
  // the page names linked projects by their Logos project names
  projects: 'app/api/projects/route.ts',
});

/** The route handler and params for an API path, as Next.js's file routing would find them. */
function routeOf(pathname) {
  const p = pathname.replace(/\/+$/, '');
  const one = /^\/api\/memory\/v1\/memories\/([^/]+)$/.exec(p);
  if (one) return { mod: M.memory, params: { id: decodeURIComponent(one[1]) } };
  const orgOne = /^\/api\/memory\/v1\/org\/([^/]+)$/.exec(p);
  if (orgOne) return { mod: M.orgItem, params: { id: decodeURIComponent(orgOne[1]) } };
  const fixed = {
    '/api/memory/v1/memories': M.memories,
    '/api/memory/v1/settings': M.settings,
    '/api/memory/v1/command': M.command,
    '/api/memory/v1/export': M.exported,
    '/api/memory/v1/links': M.links,
    '/api/memory/v1/org': M.org,
    '/api/account/memory': M.clear,
    '/api/projects': M.projects,
  }[p];
  return fixed ? { mod: fixed } : null;
}

// ── the page: the component, bundled ───────────────────────────────

// inside the repository, so the component's imports (react, react-dom) resolve from its node_modules
const BUNDLE = join(ROOT, 'test', '.tmp', 'memory-center-qa-bundle');
mkdirSync(BUNDLE, { recursive: true });
writeFileSync(
  join(BUNDLE, 'entry.tsx'),
  `import { createRoot } from 'react-dom/client';\nimport { MemoryCenter } from ${JSON.stringify(join(ROOT, 'components/mind/MemoryCenter.tsx'))};\ncreateRoot(document.getElementById('root')!).render(<MemoryCenter />);\n`
);
await build({
  entryPoints: [join(BUNDLE, 'entry.tsx')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outdir: BUNDLE,
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  tsconfig: join(ROOT, 'tsconfig.json'),
  logLevel: 'error',
});
// the app's design tokens (the :root blocks of app/globals.css), so the page looks as it does in the app
const globals = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
const rootBlocks = [];
for (const m of globals.matchAll(/(^|\n):root\s*,?[^{]*\{/g)) {
  let depth = 0;
  let i = m.index + m[0].length - 1;
  const start = m.index;
  for (; i < globals.length; i++) {
    if (globals[i] === '{') depth++;
    else if (globals[i] === '}' && --depth === 0) break;
  }
  rootBlocks.push(globals.slice(start, i + 1));
}
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Memory</title><style>${rootBlocks.join('\n')}\nbody{margin:0;padding:32px 16px;background:var(--paper,#fbfaf7);font-family:var(--sans,system-ui,sans-serif)} #root{max-width:880px;margin:0 auto}</style>
<link rel="stylesheet" href="/bundle/entry.css"></head><body><div id="root"></div><script type="module" src="/bundle/entry.js"></script></body></html>`;

// ── a person with a memory ─────────────────────────────────────────

db.reset();
as('ann');
const remember = (text, extra = {}) => call(M.memories.POST, 'POST', '/api/memory/v1/memories', { text, product: 'account', ...extra });
for (const t of ['I like serif headlines', 'I prefer metric units', 'I live in Leeds']) {
  const r = await remember(t);
  if (!r.json?.ok) throw new Error(`could not seed “${t}”: ${r.text}`);
}
await remember('The logo stays in the top-left corner', { product: 'palette', target: 'project', projectRef: 'p1' });

// ── the browser ────────────────────────────────────────────────────

const browser = await chromium.launch();
// MEMORY_QA_SCALE=2 for screenshots a person will look at
const page = await browser.newPage({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: Number(process.env.MEMORY_QA_SCALE) || 1, acceptDownloads: true });
const dialogs = [];
const unanswered = [];
const errors = [];
page.on('dialog', (d) => {
  dialogs.push(d.message());
  void d.dismiss();
});
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.route('**/*', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  if (url.pathname === '/' || url.pathname === '/memory') return route.fulfill({ status: 200, contentType: 'text/html', body: PAGE });
  if (url.pathname.startsWith('/bundle/')) {
    const file = join(BUNDLE, url.pathname.slice('/bundle/'.length));
    try {
      return route.fulfill({ status: 200, contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  }
  if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204, body: '' });
  const found = routeOf(url.pathname);
  if (!found) {
    unanswered.push(`${req.method()} ${url.pathname}`);
    return route.fulfill({ status: 404, body: '' });
  }
  const handler = found.mod[req.method()];
  if (!handler) return route.fulfill({ status: 405, body: '' });
  const body = req.postData();
  const r = await call(handler, req.method(), url.pathname + url.search, body ?? undefined, found.params, body ? { 'content-type': 'application/json' } : {});
  const headers = {};
  r.headers.forEach((v, k) => {
    if (!['content-length', 'content-encoding', 'transfer-encoding'].includes(k)) headers[k] = v;
  });
  return route.fulfill({ status: r.status, headers, body: r.text });
});

const rows = (owner = 'ann') => db.rows('mind_nodes').filter((n) => n.user_id === owner && !n.deleted_at);
const item = (text) => page.locator('.mc-item', { hasText: text });

await page.goto('http://memory.test/memory');
await page.waitForSelector('.mc-list .mc-item', { timeout: 15000 });

ok('the page lists every memory they have', (await page.locator('.mc-list .mc-item').count()) >= 4, String(await page.locator('.mc-list .mc-item').count()));
ok('…each saying where it came from', /You added this yourself/.test(await item('metric').innerText()), await item('metric').innerText());
ok('…and a project decision says where it applies', /project/i.test(await item('top-left').innerText()), await item('top-left').innerText());
await page.screenshot({ path: join(OUT, '1-listed.png'), fullPage: true });

await page.fill('input[aria-label="Search your memory"]', 'metric');
await page.waitForFunction(() => document.querySelectorAll('.mc-list .mc-item').length === 1, null, { timeout: 5000 }).catch(() => {});
ok('search narrows the list', (await page.locator('.mc-list .mc-item').count()) === 1 && (await item('metric').count()) === 1, String(await page.locator('.mc-list .mc-item').count()));
await page.fill('input[aria-label="Search your memory"]', '');

// Tell Socria, in plain words
await page.fill('#mc-tell-in', 'Remember that I prefer short explanations');
await page.click('.mc-tell button[type="submit"]');
await page.waitForFunction(() => /short explanations/i.test(document.querySelector('.mc-said')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
ok('“Tell Socria” performs it: the memory is kept', rows().some((n) => /short explanations/i.test(n.content)), JSON.stringify(rows().map((n) => n.content)));
ok('…and the page says what was done', /short explanations/i.test((await page.locator('.mc-said').innerText().catch(() => '')) ?? ''), await page.locator('.mc-said').innerText().catch(() => '(none)'));
await page.waitForFunction(() => /short explanations/i.test(document.querySelector('.mc-list')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
ok('…and lists it', (await item('short explanations').count()) === 1);

// Correct
const metricId = rows().find((n) => /metric/i.test(n.content)).id;
await item('metric').getByRole('button', { name: 'Correct' }).click();
await page.fill('textarea[aria-label="In full"]', 'I prefer metric units, except for road distances in miles.');
await page.locator('.mc-edit').getByRole('button', { name: 'Save' }).click();
await page.waitForFunction(() => /road distances/.test(document.querySelector('.mc-list')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
const corrected = db.rows('mind_nodes').find((n) => n.id === metricId);
ok('Correct changes their words', /road distances in miles/.test(corrected?.content ?? ''), corrected?.content);
ok('…and keeps the earlier wording as history', db.rows('memory_versions').some((v) => v.memory_id === metricId), JSON.stringify(db.rows('memory_versions').map((v) => v.memory_id)));

// Delete — asked inline, never in a dialog
const leedsId = rows().find((n) => /Leeds/.test(n.content)).id;
await item('Leeds').getByRole('button', { name: 'Delete' }).click();
ok('Delete asks first, in words on the page', (await item('Leeds').getByRole('button', { name: 'Yes, delete it' }).count()) === 1);
ok('…and has not deleted anything yet', rows().some((n) => n.id === leedsId));
await item('Leeds').getByRole('button', { name: 'Yes, delete it' }).click();
await page.waitForFunction(() => !/Leeds/.test(document.querySelector('.mc-list')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
ok('confirmed, the memory is gone from the database', !db.rows('mind_nodes').some((n) => n.id === leedsId));
ok('…and from the page', (await item('Leeds').count()) === 0);
ok('…and a tombstone keeps it from being learned back', db.rows('mind_tombstones').some((t) => t.user_id === 'ann'));

// A product switch
// the switch shows what the stored settings hold, so it changes once the server has stored it — not on the click
await page.locator('input[aria-label="Palette uses memory"]').click();
await page.waitForFunction(() => !document.querySelector('input[aria-label="Palette uses memory"]')?.checked, null, { timeout: 8000 }).catch(() => {});
ok('the switch shows the stored state once it is stored', !(await page.locator('input[aria-label="Palette uses memory"]').isChecked()));
const stored = db.rows('user_profiles').find((r) => r.user_id === 'ann')?.memory_settings;
ok('switching Palette off is stored', stored?.products?.palette?.use === false, JSON.stringify(stored?.products));
await page.screenshot({ path: join(OUT, '2-after.png'), fullPage: true });

// Export
// The link is what the person clicks; what it answers is read through the page itself (a download answered by a
// routed response is not saved by the browser under test, so the file is fetched the way the link fetches it).
const link = page.locator('a[href="/api/memory/v1/export"]');
ok('the export link downloads rather than navigates', (await link.getAttribute('download')) !== null);
const answer = await page.evaluate(async () => {
  const r = await fetch('/api/memory/v1/export');
  return { disposition: r.headers.get('content-disposition'), cache: r.headers.get('cache-control'), text: await r.text() };
});
ok('…and is answered as a file, never cached', /attachment; filename="socria-memory-/.test(answer.disposition ?? '') && answer.cache === 'no-store', JSON.stringify([answer.disposition, answer.cache]));
const exported = JSON.parse(answer.text);
ok('Export downloads everything as JSON', exported.format === 'socria-memory' && exported.memories.length === rows().length, `${exported.memories?.length} vs ${rows().length}`);
ok('…with the corrected words, without the deleted memory', exported.memories.some((m) => /road distances/.test(m.content)) && !exported.memories.some((m) => /Leeds/.test(m.content)));

ok('no browser dialog was ever opened', dialogs.length === 0, JSON.stringify(dialogs));
ok('every request the page made has a route', unanswered.length === 0, JSON.stringify(unanswered));
ok('no error in the page', errors.length === 0, JSON.stringify(errors.slice(0, 5)));

// the page at phone width
await page.setViewportSize({ width: 390, height: 900 });
await page.waitForTimeout(150);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok('at phone width nothing scrolls sideways', overflow <= 1, `${overflow}px`);
await page.screenshot({ path: join(OUT, '3-phone.png'), fullPage: true });

await browser.close();
console.log(`\nscreenshots: ${OUT}`);
console.log(`memory-center-qa: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
