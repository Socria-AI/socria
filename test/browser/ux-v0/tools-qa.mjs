// test/browser/ux-v0/tools-qa.mjs — the workspace's professional tools, in a real browser, through the real workspace.
//
// Every tool is used the way a person would use it, and what it did is checked in the design itself (the project as
// the browser keeps it), in what the designer is sent (the request bodies), in the files it makes, and on screen:
//   collections   a type treatment, a palette, an element and a composition kept, applied and handed to the designer
//   memory        taste said in words learnt verbatim, told to the designer, muted, forgotten, kept across a reload
//   references    a picture marked as inspiration, measured, told and shown to the designer; a design too close to it
//                 found by its structure
//   remix         elements picked from two artboards, given to the designer as they are; one placed as it is
//   branching     a branch changed by hand, compared, adopted into its original; another discarded
//   preflight     small words on a story found, with what would fix them
//   procedural    a pattern placed behind the work in the design's colours, kept as its recipe, redrawn
//   batch         formats made at once, the one that is only the source scaled found
//   handoff       the package downloaded and unpacked: tokens, pages, specs with measured boxes
//   review        a round shared as pictures; a reviewer pins a revision and approves decisions on the reviewer's page;
//                 the owner sees the pins on the canvas, gives the revision to the designer on the element pointed at,
//                 holds an approval, resolves with a reply the reviewer then reads, closes the round
// The design API and the review API are answered here; nothing else of the app is loaded.
//
//   node test/browser/ux-v0/tools-qa.mjs            (screenshots in $UXV0_OUT/tools-qa/)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import { chromium, S, ROOT } from './env.mjs';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const { JSDOM } = require('jsdom');
const bodyOf = (html) => new JSDOM(`<!doctype html><body>${html}</body>`).window.document.body;
const OUT = `${S}tools-qa/`;
mkdirSync(OUT, { recursive: true });
const BUNDLE = `${OUT}bundle/`;
await build({ entryPoints: [join(ROOT, 'test/browser/ux-v0/design-harness/entry.tsx')], bundle: true, format: 'esm', platform: 'browser', outdir: BUNDLE, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.png': 'dataurl' }, logLevel: 'error' });

let pass = 0;
let fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok  ', n)) : (fail++, console.log('  FAIL', n, String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 700))));

// ── a PNG drawn here, pixel by pixel ──
function pngOf(w, h, px) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// a night harbour: a dark sky in bands, a lit shore that fades to the right, a bright column of reflections
const REF = pngOf(216, 270, (x, y) => (y < 120 ? (Math.floor(x / 18) % 2 ? [18, 26, 44] : [44, 56, 84]) : x > 90 && x < 126 ? [250, 214, 120] : [Math.max(20, 240 - x), Math.max(20, 150 - x / 2), 60]));

const CANNED = `<say>Two pieces for the ferry.</say>
<tokens>:root{--ink:#1b2a3a;--paper:#f2ede4;--accent:#d94f30}</tokens>
<artboard id="new-1" name="Poster" format="ig-portrait" group="c">
<style>
.sx-root{background:var(--paper);color:var(--ink);font-family:'Inter',sans-serif}
.headline{position:absolute;left:80px;top:140px;width:900px;margin:0;font:800 120px/0.95 'Literata',serif;letter-spacing:-0.02em;color:var(--ink)}
.sub{position:absolute;left:84px;top:560px;margin:0;font-size:36px;line-height:1.3;width:700px}
.wave{position:absolute;left:0;bottom:0;width:100%;height:320px;background:var(--accent)}
</style>
<h1 class="headline">Cross the water</h1>
<p class="sub">Ferries every hour, from first light.</p>
<div class="wave"></div>
</artboard>
<artboard id="new-2" name="Story" format="story" group="c">
<style>
.sx-root{background:var(--ink);color:var(--paper);font-family:'Inter',sans-serif}
.big{position:absolute;left:72px;top:300px;margin:0;font:400 140px/0.9 'Instrument Serif',serif}
.cta{position:absolute;left:72px;top:1500px;margin:0;padding:24px 40px;border-radius:999px;background:var(--accent);color:#fff;font-size:40px}
.fine{position:absolute;left:72px;top:1800px;margin:0;font-size:12px}
</style>
<h2 class="big">Every hour</h2>
<p class="cta">Book now</p>
<p class="fine">Timetable subject to tides and weather.</p>
</artboard>`;

const requests = [];
let next = [];
const answer = (body) => {
  if (body.mode === 'look') return '<say>Seen.</say><ok/>';
  if (body.mode === 'review') return '<say>Looked.</say>';
  if (!body.doc.artboards.length) return CANNED;
  return next.shift() ?? '<say>Noted.</say><ok/>';
};
// the review API, kept here: rounds and their notes, as the routes keep them (app/api/ux-v0/review)
const rounds = [];
const TOKEN = 'qa-token-0123456789abcdef';
const ownerList = () => rounds.map((r) => ({ id: r.id, round: r.round, name: r.name, message: r.message, createdAt: r.createdAt, closedAt: r.closedAt, url: `/ux-v0/review/${r.token}`, boards: r.boards.map(({ picture: _p, ...b }) => b), notes: r.notes.map(({ key: _k, ...n }) => n) }));
const patches = [];

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:4998' });
const errors = [];
const ORIGIN = 'http://localhost:4998';
const cfgFor = (c) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/entry.css"><script>window.__HARNESS__=${JSON.stringify(c)}</script></head><body><div id="root"></div><script type="module" src="/entry.js"></script></body></html>`;
const design = { brief: 'Two pieces for a harbour ferry: a poster and a story.', kind: 'campaign', format: 'ig-portrait', name: 'Tools QA' };
await ctx.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url());
  const method = route.request().method();
  if (u.pathname === '/' || u.pathname.startsWith('/ux-v0/review/')) return route.fulfill({ status: 200, contentType: 'text/html', body: cfgFor(u.pathname === '/' ? design : { page: 'review', token: u.pathname.split('/').pop() }) });
  if (u.pathname === '/entry.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(`${BUNDLE}entry.js`) });
  if (u.pathname === '/entry.css') return route.fulfill({ status: 200, contentType: 'text/css', body: existsSync(`${BUNDLE}entry.css`) ? readFileSync(`${BUNDLE}entry.css`) : '' });
  if (u.pathname === '/socria-mark.png') return route.fulfill({ status: 200, contentType: 'image/png', body: readFileSync(join(ROOT, 'public/socria-mark.png')) });
  if (u.pathname === '/api/ux-v0/design') {
    const body = JSON.parse(route.request().postData() ?? '{}');
    requests.push(body);
    const text = answer(body);
    const lines = [{ type: 'accepted', op: 'x' }, ...text.match(/[\s\S]{1,400}/g).map((d) => ({ type: 'text', delta: d })), { type: 'result', status: 200, body: { text, model: 'scripted', usage: { input: 0, output: 0, cost: 0 } } }];
    return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: lines.map((l) => JSON.stringify(l)).join('\n') + '\n' });
  }
  if (u.pathname === '/api/ux-v0/review') {
    const body = method === 'GET' || method === 'DELETE' ? null : JSON.parse(route.request().postData() ?? '{}');
    if (method === 'POST') {
      const r = { id: `rv_${rounds.length + 1}`, round: rounds.length + 1, name: body.project.name, message: body.message ?? '', createdAt: Date.now(), closedAt: null, token: TOKEN, boards: body.artboards, notes: [] };
      rounds.unshift(r);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: r.id, round: r.round, url: `/ux-v0/review/${r.token}` }) });
    }
    if (method === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reviews: ownerList() }) });
    if (method === 'PATCH') {
      patches.push(body);
      const r = rounds.find((x) => x.id === body.id);
      if (typeof body.close === 'boolean') r.closedAt = body.close ? Date.now() : null;
      if (body.note) {
        const n = r.notes.find((x) => x.id === body.note);
        if (body.resolved) n.resolved = { at: Date.now(), ...(body.reply ? { reply: body.reply } : {}) };
        else delete n.resolved;
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    }
  }
  if (u.pathname === '/api/ux-v0/review/open') {
    const r = rounds.find((x) => x.token === (u.searchParams.get('t') ?? JSON.parse(route.request().postData() ?? '{}').t));
    if (!r) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"gone"}' });
    if (method === 'GET') {
      const k = u.searchParams.get('k');
      // the page's polling: only the notes and whether the round is closed, as the route answers it
      if (u.searchParams.get('since') === '1') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ closed: r.closedAt != null, notes: r.notes.map(({ key, ...n }) => ({ ...n, mine: key === k })) }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ review: { name: r.name, round: r.round, by: 'Ada', message: r.message, createdAt: r.createdAt, closed: r.closedAt != null, artboards: r.boards }, notes: r.notes.map(({ key, ...n }) => ({ ...n, mine: key === k })) }) });
    }
    const body = JSON.parse(route.request().postData() ?? '{}');
    if (method === 'POST') {
      if (r.closedAt) return route.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"closed"}' });
      const n = { id: `rn_${r.notes.length + 1}`, ...body.note, author: body.author, at: Date.now(), key: body.k };
      if (n.kind === 'approve' && !n.decision && n.x == null) n.decision = 'whole';
      r.notes.push(n);
      const { key: _k, ...out } = n;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ note: { ...out, mine: true } }) });
    }
    if (method === 'DELETE') {
      const i = r.notes.findIndex((x) => x.id === body.id && x.key === body.k);
      if (i < 0) return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"not yours"}' });
      r.notes.splice(i, 1);
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    }
  }
  if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  return route.fulfill({ status: 404, body: '' });
});

const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|favicon|404/.test(m.text()) && errors.push(`console: ${m.text().slice(0, 200)}`));
const settle = (ms = 500) => page.waitForTimeout(ms);
const idle = () => page.waitForFunction(() => !document.querySelector('.dx-phase'), null, { timeout: 60000 });
const stateOf = () => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('socria-ux-v0', 1); r.onsuccess = () => { const g = r.result.transaction('projects', 'readonly').objectStore('projects').get(window.__PROJECT_ID__); g.onsuccess = () => res(g.result?.design ?? null); }; }));
const fresh = async () => {
  await settle(700);
  return stateOf();
};
const board = (name) => page.locator(`.dx-board:has(.dx-label-name:text-is("${name}"))`);
const frame = (name) => page.frameLocator(`.dx-board:has(.dx-label-name:text-is("${name}")) iframe`);
const pickArtboard = async (name) => {
  await board(name).locator('.dx-label-name').click();
  await settle(300);
};
const pickElement = async (name, selector) => {
  await frame(name).locator(selector).first().click();
  await settle(500);
};
const tool = async (name) => {
  if (await page.locator('.dx-drawer').count()) await page.locator('.dx-drawer-head button').click();
  await page.locator('.dx-head button:text-is("Tools")').click();
  await settle(200);
  await page.locator(`.dx-menu[aria-label="Tools"] button:has(b:text-is("${name}"))`).click();
  await settle(400);
};
const send = async (words) => {
  // (a request is only taken when the designer is not already at work)
  await idle();
  await page.locator('.dx-input').fill(words);
  await page.locator('.dx-input').press('Enter');
  await settle(300);
  await idle();
  await settle(600);
};
const shot = (name) => page.screenshot({ path: `${OUT}${name}.png` });
/** After an act that asks the designer (perhaps after measuring first): the request it sent, once it has been answered. */
const requested = async (before, ms = 30000) => {
  for (let t = 0; t < ms && !requests.slice(before).some((r) => r.mode === 'write'); t += 250) await settle(250);
  await idle();
  await settle(500);
  return requests.slice(before).find((r) => r.mode === 'write');
};
const byName = (st, n) => st.doc.artboards.find((a) => a.name === n);

console.log('\n=== the design, and the tools beside it ===');
await page.goto(`${ORIGIN}/`);
await page.waitForSelector('.dx-board iframe', { timeout: 30000 });
await idle();
await settle(1500);
let st = await stateOf();
ok('the design is made: a poster and a story, with shared tokens', st.doc.artboards.length === 2 && /--accent:#d94f30/.test(st.doc.tokens), st.doc.artboards.map((a) => a.name));
await page.locator('.dx-head button:text-is("Tools")').click();
await settle(200);
const toolNames = await page.locator('.dx-menu[aria-label="Tools"] button b').allTextContents();
ok('every tool is in the workspace’s one Tools menu', ['Preflight', 'Patterns & textures', 'Formats at once', 'Remix', 'References', 'Collection', 'Creative memory', 'Developer handoff', 'Review'].every((t) => toolNames.includes(t)), toolNames);
await page.keyboard.press('Escape');
await page.locator('.dx-head button:text-is("Tools")').click();
await settle(200);

console.log('\n=== collections ===');
await tool('Collection');
await pickElement('Poster', 'h1');
await page.locator('.dx-drawer button:text-is("Save the type treatment")').click();
await settle(500);
let items = await page.locator('.dx-keep-item').allTextContents();
ok('a type treatment kept from the words selected, as measured', items.some((t) => /Literata 120px/.test(t)), items);
await page.locator('.dx-drawer button:text-is("Save this palette")').click();
await settle(400);
items = await page.locator('.dx-keep-item').allTextContents();
ok('the palette kept from the shared styles', (await page.locator('.dx-keep-pal i').count()) >= 3);
await pickElement('Poster', 'p.sub');
await page.locator('.dx-drawer button:text-is("Save the element")').click();
await settle(400);
await pickArtboard('Poster');
await page.locator('.dx-drawer button:text-is("Save the composition")').click();
await settle(400);
items = await page.locator('.dx-keep-item').allTextContents();
ok('an element and a composition kept too', items.some((t) => /Ferries every hour/.test(t)) && items.some((t) => /1080 × 1350/.test(t)), items);
await shot('collection');
// apply the type treatment to the story's headline
await pickElement('Story', 'h2');
await page.locator('.dx-keep-item:has-text("Literata 120px") button:text-is("Apply to the selected words")').click();
st = await fresh();
ok('a kept treatment applied to other words, exactly', /font-size:\s*120px/.test(byName(st, 'Story').html) && /font-weight:\s*800/.test(byName(st, 'Story').html), byName(st, 'Story').html.slice(0, 800));
// place the kept element on the story
await pickArtboard('Story');
await page.locator('.dx-keep-item:has-text("Ferries every hour") button:text-is("Place on the selected artboard")').click();
st = await fresh();
ok('a kept element placed on another artboard as it was, in a scope of its own', /sx-snip/.test(byName(st, 'Story').html) && /Ferries every hour/.test(byName(st, 'Story').html));
const storyLooksAfter = await frame('Story').locator('.sx-snip p').evaluate((el) => getComputedStyle(el).fontSize).catch(() => null);
ok('…and it looks as it did (36 px), the story’s own rules untouched', storyLooksAfter === '36px', storyLooksAfter);
// the composition back as a new artboard
await page.locator('.dx-keep-item:has-text("1080 × 1350") button:text-is("Add as a new artboard")').click();
st = await fresh();
ok('a kept composition comes back as a new artboard', st.doc.artboards.length === 3 && st.doc.artboards[2].html.includes('Cross the water'));
await page.locator('.dx-keep-item:has-text("Tools QA colours") button:text-is("Add to shared styles")').click();
st = await fresh();
ok('a kept palette joins the shared styles under its own names', /--tools-qa-colours-1:\s*#1b2a3a/.test(st.doc.tokens), st.doc.tokens.slice(-300));
// handed to the designer
await page.locator('.dx-keep-item:has-text("Literata 120px") button:text-is("Give to the designer")').click();
await settle(300);
ok('what is handed over is shown above the composer', (await page.locator('.dx-chip.is-given').count()) === 1);
let before = requests.length;
await send('Use it for the story’s headline.');
let req = requests.slice(before).find((r) => r.mode === 'write');
ok('the designer is given it exactly, as the person’s own choice', req?.material?.some((m) => /chosen by them for this work/.test(m) && /font-size: 120px/.test(m)), req?.material);
ok('…once: the chip is gone after the request', (await page.locator('.dx-chip.is-given').count()) === 0);

console.log('\n=== creative memory ===');
before = requests.length;
await send('Make the story calmer. It feels too corporate.');
req = requests.slice(before).find((r) => r.mode === 'write');
ok('taste said in words is learnt verbatim and told with that very request', req?.taste?.some((t) => /It feels too corporate\./.test(t)), req?.taste);
await tool('Creative memory');
let mem = await page.locator('.dx-memory .dx-keep-item').allTextContents();
ok('shown whole, with where it came from', mem.some((t) => /It feels too corporate/.test(t) && /from Tools QA/.test(t)), mem);
await page.locator('.dx-memory form.dx-row input[name="text"]').fill('I never want drop shadows');
await page.locator('.dx-memory form.dx-row button:text-is("Remember")').click();
await settle(300);
await page.locator('.dx-memory .dx-keep-item:has-text("too corporate") button:text-is("Mute")').click();
await settle(300);
ok('muted entries say so', (await page.locator('.dx-memory .dx-keep-item.is-muted').count()) === 1);
await shot('memory');
before = requests.length;
await send('Push the poster further.');
req = requests.slice(before).find((r) => r.mode === 'write');
ok('a muted entry is not told; one added by hand is', !req?.taste?.some((t) => /corporate/.test(t)) && req?.taste?.some((t) => /drop shadows/.test(t)), req?.taste);
await page.reload();
await page.waitForSelector('.dx-board iframe', { timeout: 30000 });
// (the harness opens a new project on a reload, and its first design is asked for at once: let it finish)
await idle();
await settle(1500);
await tool('Creative memory');
mem = await page.locator('.dx-memory .dx-keep-item').allTextContents();
ok('memory is kept across a reload (and across projects: it is the person’s, not the project’s)', mem.some((t) => /drop shadows/.test(t)) && mem.some((t) => /corporate/.test(t)), mem);
await page.locator('.dx-memory .dx-keep-item:has-text("too corporate") button:text-is("Forget")').click();
await settle(300);
ok('forgotten is gone', !(await page.locator('.dx-memory .dx-keep-item').allTextContents()).some((t) => /corporate/.test(t)));
await tool('Collection');
ok('the collection is kept across a reload too', (await page.locator('.dx-keep-item').count()) === 4);

console.log('\n=== references ===');
await tool('References');
await page.locator('.dx-refs input[type="file"]').setInputFiles({ name: 'night-harbour.png', mimeType: 'image/png', buffer: REF });
await page.waitForSelector('.dx-ref.is-on small:has-text("Measured")', { timeout: 15000 }).catch(() => null);
const measuredLine = await page.locator('.dx-ref.is-on small').first().textContent().catch(() => '');
ok('a picture brought as a reference is measured in code: key, contrast, colours', /Measured: (dark|mid|light) in key, contrast \d+%/.test(measuredLine) && (await page.locator('.dx-ref.is-on .dx-keep-pal i').count()) >= 2, measuredLine);
await page.locator('.dx-ref.is-on .dx-qual:text-is("Light")').click();
await page.locator('.dx-ref.is-on .dx-qual:text-is("Colour")').click();
await page.locator('.dx-ref.is-on input[aria-label="What you like about it"]').fill('the glow of the lamps on the water');
await page.locator('.dx-ref.is-on input[aria-label="What you do not want from it"]').fill('the boats themselves');
await page.locator('.dx-drawer-head').click();
await settle(400);
await shot('references');
st = await fresh();
const refAsset = st.memory.references?.[0]?.asset;
ok('the reference is kept on the project with what they said', st.memory.references?.[0]?.likes?.join() === 'light,colour' && /glow of the lamps/.test(st.memory.references[0].words), st.memory.references);
// a whole-work request: told and shown; the designer answers with something too close to the reference
await page.locator('.dx-chip button[aria-label="Clear the selection"]').click().catch(() => {});
await settle(200);
next.push(`<say>A night version.</say><artboard id="new-1" name="Night ferry" format="ig-portrait"><style>.sx-root{background:#000}.ph{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}</style><img class="ph" src="asset:${refAsset}" alt="harbour"></artboard>`);
before = requests.length;
await send('A night version of the poster for the late ferries.');
req = requests.slice(before).find((r) => r.mode === 'write');
ok('the designer is told the reference: what they like, in their words, what they do not want, what was measured', req?.references?.some((l) => /they like its light, colour/.test(l) && /glow of the lamps/.test(l) && /not wanted from it: “the boats themselves”/.test(l) && /measured:/.test(l)), req?.references);
ok('…and shown it', req?.shown?.some((x) => x.id === refAsset && /^data:image\//.test(x.src)), req?.shown?.map((x) => x.id));
await page.waitForFunction(() => /very close in structure/.test(document.body.textContent ?? ''), null, { timeout: 15000 }).catch(() => null);
await tool('References');
const close = await page.locator('.dx-refs .dx-batch li').allTextContents();
ok('a design too close to the reference in structure is found, with an offer to rework it', close.some((t) => /“Night ferry” is very close in structure to the reference/.test(t) && /Make it its own/.test(t)), close);

console.log('\n=== remix ===');
await tool('Remix');
await pickElement('Poster', 'h1');
await page.locator('.dx-remix > button.dx-btn').click();
await pickElement('Story', 'p.cta');
await page.locator('.dx-remix > button.dx-btn').click();
await settle(300);
ok('elements picked from two artboards', (await page.locator('.dx-remix-list li').count()) === 2);
await shot('remix');
next.push('<say>Composed.</say><artboard id="new-1" name="Remix" format="ig-square"><style>.sx-root{background:#f2ede4}</style><h1>Cross the water</h1></artboard>');
before = requests.length;
await page.locator('.dx-remix textarea').fill('as a square post');
await page.locator('.dx-remix button[type="submit"]').click();
await settle(300);
await idle();
await settle(600);
req = requests.slice(before).find((r) => r.mode === 'write');
ok('the designer is given both elements exactly as they are (markup and rules), as a remix', req?.kind_of === 'remix' && req?.material?.length === 2 && req.material.some((m) => /Cross the water/.test(m) && /<style>/.test(m)) && req.material.some((m) => /Book now/.test(m)) && /as a square post/.test(req.words), req && { kind: req.kind_of, n: req.material?.length, words: req.words });
st = await fresh();
ok('…and the new artboard is made', st.doc.artboards.some((a) => a.name === 'Remix'));
await pickArtboard('Story');
// (the harness starts a new project on a reload, so the story is counted as it is now)
const snipsBefore = (byName(await stateOf(), 'Story').html.match(/sx-snip/g) ?? []).length;
const placeBtn = page.locator('.dx-remix-list li').first().locator('button:text-is("Place a copy")');
const placeState = { disabled: await placeBtn.isDisabled(), title: await placeBtn.getAttribute('title') };
await placeBtn.click();
st = await fresh();
const storyNow = byName(st, 'Story').html;
ok('one picked element placed as it is on another artboard, beside its work', (storyNow.match(/sx-snip/g) ?? []).length === snipsBefore + 1 && /<\/p>\s*<div class="sx-snip[^"]*"[^>]*>[\s\S]*Cross the water<\/h1><\/div>\s*$/.test(storyNow), { ...placeState, snipsBefore, snips: (storyNow.match(/sx-snip/g) ?? []).length, html: storyNow.slice(-500) });
if (process.env.QA_DEBUG) console.log('story snips by request:', requests.map((r) => `${r.mode}:${(r.words ?? '').slice(0, 24)}:${(r.doc?.artboards?.find((x) => x.name === 'Story')?.html.match(/sx-snip/g) ?? []).length}`));

console.log('\n=== branching ===');
await pickArtboard('Poster');
await board('Poster').locator('.dx-label-acts button:text-is("Branch")').click();
st = await fresh();
const branch = st.doc.artboards.find((a) => a.branch?.of === byName(st, 'Poster').id);
ok('a branch is made beside the poster, the poster untouched', !!branch && byName(st, 'Poster').html === st.doc.artboards.find((a) => a.name === 'Poster').html);
const posterBefore = byName(st, 'Poster').html;
await pickElement(branch.name, 'h1');
await tool('Collection');
await pickElement(branch.name, 'h1');
await page.locator('.dx-keep-item:has-text("Literata 120px") button:text-is("Apply to the selected words")').click();
await page.keyboard.press('Delete');
st = await fresh();
ok('changing the branch never changes the original', byName(st, 'Poster').html === posterBefore && st.doc.artboards.find((a) => a.id === branch.id).html !== posterBefore);
await pickArtboard(branch.name);
await board(branch.name).locator('.dx-label-acts button:text-is("Compare")').click();
await settle(600);
ok('a branch compared side by side with its original', (await page.locator('.dx-modal iframe').count()) >= 2);
await shot('branch-compare');
await page.keyboard.press('Escape');
await page.locator('.dx-modal button:text-is("Close")').click().catch(() => {});
await settle(300);
await pickArtboard(branch.name);
await board(branch.name).locator('.dx-label-acts button:text-is("Adopt")').click();
st = await fresh();
ok('adopted: the original takes the branch’s design, keeps its id, the branch goes', !st.doc.artboards.some((a) => a.id === branch.id) && byName(st, 'Poster').html !== posterBefore);
await page.locator('.dx-head button:text-is("Undo")').click();
st = await fresh();
ok('…and undo brings the original’s own design back', byName(st, 'Poster')?.html === posterBefore);

console.log('\n=== preflight ===');
await tool('Preflight');
await page.locator('.dx-drawer button:has-text("Check")').first().click();
await page.waitForSelector('.dx-pf-sum', { timeout: 30000 });
await settle(500);
const pf = await page.locator('.dx-pf-item').allTextContents();
ok('the story’s 12 px small print is found, with what would fix it', pf.some((t) => /Timetable subject to tides/.test(t) && /12 px/.test(t)), pf.slice(0, 8));
ok('the night poster’s alternative text is accepted; the reference picture is held', !pf.some((t) => /does not hold here/.test(t)), pf.filter((t) => /picture/.test(t)));
await shot('preflight');

console.log('\n=== procedural graphics ===');
await pickArtboard('Poster');
await tool('Patterns & textures');
await page.locator('.dx-drawer button:has-text("Place")').first().click();
st = await fresh();
ok('a generated pattern placed on the poster, its recipe kept on it', /data-gen=/.test(byName(st, 'Poster').html) && /<svg/.test(byName(st, 'Poster').html));
ok('…behind the work at the artboard’s top level, never inside its headline', /^\s*<style[\s\S]*?<\/style>\s*<div class="sx-gen"/.test(byName(st, 'Poster').html) && !/<h1[^>]*>[^<]*<div class="sx-gen"/.test(byName(st, 'Poster').html), byName(st, 'Poster').html.slice(0, 400));
const gen = /data-gen="([^"]+)"/.exec(byName(st, 'Poster').html)?.[1]?.replace(/&quot;/g, '"');
ok('…in the design’s own colours', gen && /#1b2a3a|#d94f30|#f2ede4|var\(--/.test(gen), gen?.slice(0, 200));
await shot('procedural');

console.log('\n=== vector editing ===');
await pickArtboard('Poster');
await tool('Vector & shapes');
await page.locator('.dx-vector select[aria-label="Shape"]').selectOption('circle');
await page.locator('.dx-vector button:has-text("Put it on")').click();
st = await fresh();
let pb = bodyOf(byName(st, 'Poster').html);
const drawings = Array.from(pb.querySelectorAll(':scope > svg'));
const drawing = drawings[drawings.length - 1];
const drawingId = drawing?.getAttribute('data-sx');
ok('a circle is put on the poster as a drawing of its own, at the artboard’s top level', drawing && drawing.querySelectorAll('path').length === 1 && /C/.test(drawing.querySelector('path').getAttribute('d')));
await page.locator('.dx-vector button:text-is("Use as the first")').click();
await page.locator('.dx-vector select[aria-label="Shape"]').selectOption('rounded-rect');
await page.locator('.dx-vector button:text-is("Add it to the selected drawing")').click();
st = await fresh();
pb = bodyOf(byName(st, 'Poster').html);
ok('a second shape added to the same drawing, overlapping it', pb.querySelector(`svg[data-sx="${drawingId}"]`)?.querySelectorAll('path').length === 2);
const circleD = pb.querySelector(`svg[data-sx="${drawingId}"] path`).getAttribute('d');
await page.locator('.dx-vector button:text-is("Use as the second")').click();
await page.locator('.dx-vector button:text-is("Join")').click();
st = await fresh();
pb = bodyOf(byName(st, 'Poster').html);
const joined = pb.querySelector(`svg[data-sx="${drawingId}"]`)?.querySelectorAll('path');
ok('joined: one path, made of the circle’s arcs and the rectangle’s sides', joined?.length === 1 && joined[0].getAttribute('d') !== circleD && /C/.test(joined[0].getAttribute('d')) && /L/.test(joined[0].getAttribute('d')), joined && joined[0]?.getAttribute('d')?.slice(0, 160));
const beforeEdit = joined[0].getAttribute('d');
await page.locator('.dx-vector button:text-is("Edit its nodes and curves")').click();
await page.waitForSelector('.dx-vx-editor', { timeout: 10000 });
const nodes = await page.locator('.dx-vx-pt.is-node').count();
ok('the path editor shows every node, with its handles', nodes >= 6 && (await page.locator('.dx-vx-pt.is-in, .dx-vx-pt.is-out').count()) >= 4, nodes);
const nb = await page.locator('.dx-vx-pt.is-node').first().boundingBox();
await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2);
await page.mouse.down();
await page.mouse.move(nb.x + nb.width / 2 + 40, nb.y + nb.height / 2 + 30, { steps: 6 });
await page.mouse.up();
await shot('vector-editor');
await page.locator('.dx-vx-editor button:text-is("Apply")').click();
st = await fresh();
pb = bodyOf(byName(st, 'Poster').html);
const edited = pb.querySelector(`svg[data-sx="${drawingId}"] path`).getAttribute('d');
ok('a node dragged in the editor moves on the artboard, the rest of the path as it was', edited !== beforeEdit && edited.split(/[MLCZ]/).length === beforeEdit.split(/[MLCZ]/).length, { before: beforeEdit.slice(0, 120), after: edited.slice(0, 120) });
await page.locator('.dx-vector button:text-is("Grow outline")').click();
st = await fresh();
ok('its outline grown', bodyOf(byName(st, 'Poster').html).querySelector(`svg[data-sx="${drawingId}"] path`).getAttribute('d') !== edited);
await pickElement('Poster', '.wave');
await page.locator('.dx-vector select[aria-label="Mask shape"]').selectOption('circle');
await page.locator('.dx-vector button:text-is("Mask the selection")').click();
st = await fresh();
ok('anything masked with a shape', /clip-path/.test(bodyOf(byName(st, 'Poster').html).querySelector('.wave')?.getAttribute('style') ?? ''), bodyOf(byName(st, 'Poster').html).querySelector('.wave')?.outerHTML.slice(0, 200));
await shot('vector');

console.log('\n=== mockups ===');
await pickArtboard('Story');
await tool('Mockups');
await page.waitForFunction(() => document.querySelectorAll('.dx-mk-thumb img').length === 11, null, { timeout: 90000 }).catch(() => null);
ok('the story drawn on every scene: devices, print, signage, packaging, clothing', (await page.locator('.dx-mk-thumb img').count()) === 11 && (await page.locator('.dx-mockups h4').allTextContents()).length >= 4);
await shot('mockups');
await page.locator('.dx-mk-thumb:has-text("Phone")').click();
await page.waitForSelector('.dx-mk-big img', { timeout: 30000 });
await shot('mockups-phone');
const [mk] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.dx-mk-big button:text-is("Download PNG")').click()]);
const mkPath = `${OUT}mockup-phone.png`;
await mk.saveAs(mkPath);
const mkBytes = readFileSync(mkPath);
ok('one scene downloaded as a PNG at full size', mkBytes.slice(1, 4).toString() === 'PNG' && mkBytes.readUInt32BE(16) === 2400, mkBytes.readUInt32BE(16));
await page.locator('.dx-mk-big button:text-is("Back to all")').click();
const [mz] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.locator('.dx-mockups button:has-text("Download all")').click()]);
const mzPath = `${OUT}mockups.zip`;
await mz.saveAs(mzPath);
const mzip = await JSZip.loadAsync(readFileSync(mzPath));
ok('…and all of them at once, in one ZIP', Object.keys(mzip.files).filter((f) => f.endsWith('.png')).length === 11);

console.log('\n=== formats at once ===');
await pickArtboard('Story');
const story = byName(st, 'Story');
// two formats: one only the story scaled, one composed for its shape
next.push(`<say>Two formats.</say>
<artboard id="new-1" name="Story — portrait" format="instagram-portrait"><style>.sx-root{background:#1b2a3a;color:#f2ede4}.big{position:absolute;left:72px;top:211px;margin:0;font:400 99px/0.9 'Instrument Serif',serif}.cta{position:absolute;left:72px;top:1055px;margin:0;padding:17px 28px;background:#d94f30;font-size:28px}.fine{position:absolute;left:72px;top:1266px;margin:0;font-size:12px}</style><h2 class="big">Every hour</h2><p class="cta">Book now</p><p class="fine">Timetable subject to tides and weather.</p></artboard>
<artboard id="new-2" name="Story — landscape" format="x-post"><style>.sx-root{background:#1b2a3a;color:#f2ede4}.big{position:absolute;right:60px;top:60px;margin:0;font:400 160px/0.9 'Instrument Serif',serif}.cta{position:absolute;left:60px;bottom:60px;margin:0;padding:20px 32px;background:#d94f30;font-size:36px}.fine{position:absolute;left:60px;top:60px;margin:0;font-size:22px;width:300px}</style><h2 class="big">Every hour</h2><p class="cta">Book now</p><p class="fine">Timetable subject to tides and weather.</p></artboard>`);
await tool('Formats at once');
await page.locator('.dx-drawer button:has-text("Choose formats for")').click();
await settle(300);
await page.locator('.dx-modal .dx-formats label:has(span:text-is("Instagram post (portrait)")) input').check();
await page.locator('.dx-modal .dx-formats label:has(span:text-is("X post (16:9)")) input').check();
before = requests.length;
await page.locator('.dx-modal button:has-text("Make")').click();
await settle(500);
await idle();
await page.waitForSelector('.dx-batch li', { timeout: 30000 }).catch(() => null);
await settle(800);
req = requests.slice(before).find((r) => r.mode === 'write');
ok('the formats are asked for at once, as a batch', req?.kind_of === 'batch' && req?.formats >= 2, req && { kind: req.kind_of, formats: req.formats });
const batch = await page.locator('.dx-batch li').allTextContents();
ok('the format that is only the story scaled is found; the one composed for its shape is not', batch.some((t) => /Story — portrait/.test(t) && /scaled/.test(t) && /Recompose it/.test(t)) && batch.some((t) => /Story — landscape/.test(t) && /composed for its own shape/.test(t)), batch);
if (batch.some((t) => /Recompose it/.test(t))) {
  before = requests.length;
  await page.locator('.dx-batch li:has-text("Story — portrait") button:text-is("Recompose it")').click();
  await settle(300);
  await idle();
  await settle(500);
  req = requests.slice(before).find((r) => r.mode === 'write');
  ok('…and recomposed on request: the designer is asked on that artboard alone', req && /only “Story” scaled/.test(req.words) && req.selection?.label && /Story — portrait/.test(req.selection.label), req && { words: req.words, sel: req.selection });
}
await shot('batch');
void story;

console.log('\n=== developer handoff ===');
await tool('Developer handoff');
const tokenRows = await page.locator('.dx-ho-tokens li').allTextContents();
ok('the tokens are read from the design, by type', tokenRows.some((t) => /--accent/.test(t)) && (await page.locator('.dx-ho-sw').count()) >= 3, tokenRows);
await shot('handoff');
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.locator('.dx-handoff button.dx-primary').click()]);
const zipPath = `${OUT}handoff.zip`;
await dl.saveAs(zipPath);
const zip = await JSZip.loadAsync(readFileSync(zipPath));
const paths = Object.keys(zip.files).filter((p) => !zip.files[p].dir);
ok('the package: README, tokens three ways, a page and a spec per artboard, the pictures', ['README.md', 'tokens/tokens.css', 'tokens/tokens.json', 'tokens/tailwind.theme.js', 'artboards/poster/index.html', 'spec/poster.md'].every((p) => paths.includes(p)) && paths.some((p) => /^assets\//.test(p)), paths);
const spec = await zip.file('spec/poster.md').async('string');
ok('the spec carries the words, the styles with their tokens, and where the canvas drew them', /Cross the water/.test(spec) && /--ink/.test(spec) && /\b\d+ × \d+\b|x: ?\d+/.test(spec), spec.slice(0, 600));
const tj = JSON.parse(await zip.file('tokens/tokens.json').async('string'));
ok('tokens.json is W3C design tokens', JSON.stringify(tj).includes('"$type":"color"') && JSON.stringify(tj).includes('#d94f30'));

console.log('\n=== review: the owner shares a round ===');
await tool('Review');
await page.locator('.dx-review textarea').fill('Is the headline strong enough?');
for (const label of await page.locator('.dx-review .dx-rv-boards label.dx-check').all()) {
  const want = ['Poster', 'Story'].includes(((await label.locator('span').textContent()) ?? '').trim());
  if ((await label.locator('input').isChecked()) !== want) await label.locator('input').click();
}
await settle(200);
await page.locator('.dx-review .dx-rv-share button.dx-primary').click();
for (let i = 0; i < 120 && !rounds.length; i++) await settle(500);
await settle(800);
const shared = rounds[0];
ok('the person is told it is shared, and its link is copied', /Round 1 is shared: its link is copied/.test(await page.locator('.dx-review').textContent()) && (await page.evaluate(() => navigator.clipboard.readText())).endsWith(`/ux-v0/review/${TOKEN}`));
ok('shared as pictures of the artboards chosen, with the message', shared && shared.boards.length === 2 && shared.boards.every((x) => /^data:image\/jpeg;base64,/.test(x.picture)) && shared.boards.some((x) => x.name === 'Poster' && x.width === 1080 && x.height === 1350) && shared.message === 'Is the headline strong enough?', shared && shared.boards.map((x) => [x.name, x.width, x.height, x.picture.slice(0, 30)]));
await shot('review-owner-shared');

console.log('\n=== review: a reviewer, by the link ===');
const rp = await ctx.newPage();
rp.on('pageerror', (e) => errors.push(`review page: ${String(e).slice(0, 300)}`));
await rp.goto(`${ORIGIN}/ux-v0/review/${TOKEN}`);
await rp.waitForSelector('.rv-board img', { timeout: 20000 });
ok('the reviewer sees the round: its name, who shared it, the message, the artboards', (await rp.locator('.rv-board').count()) === 2 && /shared by Ada/.test(await rp.locator('.rv-title').textContent()) && /Is the headline strong enough/.test(await rp.locator('.rv-message').textContent()));
await rp.locator('.rv-name input').fill('Mina');
// a revision pinned on the poster's headline
const pic = rp.locator('.rv-board:has(h2:has-text("Poster")) .rv-pic');
const box = await pic.boundingBox();
const imgBox = await pic.locator('img').boundingBox();
ok('the picture fills its box exactly, at the artboard’s proportions: a click is a point of the design', Math.abs(box.width / box.height - 1080 / 1350) < 0.01 && Math.abs(imgBox.width - box.width) < 1 && Math.abs(imgBox.height - box.height) < 1, { box, imgBox });
await rp.mouse.click(box.x + box.width * (300 / 1080), box.y + box.height * (220 / 1350));
await rp.locator('.rv-kinds button:text-is("Request a revision")').click();
await rp.locator('.rv-about button:text-is("Type")').click();
await rp.locator('.rv-compose textarea').fill('Headline bigger, please.');
await rp.locator('.rv-compose button[type="submit"]').click();
await rp.waitForSelector('.rv-board:has(h2:has-text("Poster")) .rv-pin.is-revision', { timeout: 10000 });
const note = rounds[0].notes[0];
ok('the revision is pinned where the reviewer clicked, in the artboard’s own pixels', note && Math.abs(note.x - 300) <= 3 && Math.abs(note.y - 220) <= 3 && note.kind === 'revision' && note.decision === 'type', note);
await rp.locator('.rv-board:has(h2:has-text("Poster")) .rv-dec:has(.rv-dec-name:text-is("Colour")) button:text-is("Approve")').click();
await rp.locator('.rv-board:has(h2:has-text("Story")) .rv-dec:has(.rv-dec-name:text-is("Whole")) button:text-is("Approve")').click();
await rp.waitForTimeout(800);
ok('decisions approved one by one, on the page as they are', /Approved/.test(await rp.locator('.rv-board:has(h2:has-text("Poster")) .rv-dec:has(.rv-dec-name:text-is("Colour")) .rv-dec-state').textContent()) && /Change asked/.test(await rp.locator('.rv-board:has(h2:has-text("Poster")) .rv-dec:has(.rv-dec-name:text-is("Type")) .rv-dec-state').textContent()));
await rp.locator('.rv-board:has(h2:has-text("Story")) button:text-is("A note on the whole artboard")').click();
await rp.locator('.rv-board:has(h2:has-text("Story")) .rv-compose textarea').fill('Lovely.');
await rp.locator('.rv-board:has(h2:has-text("Story")) .rv-compose button[type="submit"]').click();
await rp.waitForTimeout(600);
await rp.locator('.rv-note:has-text("Lovely.") button:text-is("Take back")').click();
await rp.waitForTimeout(600);
ok('a reviewer takes back their own note', !rounds[0].notes.some((n) => n.text === 'Lovely.') && (await rp.locator('.rv-note:has-text("Lovely.")').count()) === 0);
await rp.screenshot({ path: `${OUT}review-reviewer.png`, fullPage: true });

console.log('\n=== review: what came back, on the canvas ===');
await page.locator('.dx-review .dx-rv-rounds h4 button:text-is("Refresh")').click();
await settle(800);
ok('the notes are back in the workspace, the decisions summed up', (await page.locator('.dx-rv-note').count()) === 3 && (await page.locator('.dx-rv-dec.is-approved').count()) >= 2 && (await page.locator('.dx-rv-dec.is-revision').count()) >= 1);
ok('the revision is pinned on the poster, on the canvas, where the reviewer put it', (await board('Poster').locator('.dx-mark.is-revision').count()) === 1);
await shot('review-owner-notes');
before = requests.length;
await page.locator('.dx-rv-note.is-revision button:text-is("Give to the designer")').click();
req = await requested(before);
st = await fresh();
const h1id = /<h1[^>]*data-sx="(e\d+)"/.exec(byName(st, 'Poster').html)?.[1];
ok('given to the designer as written, on the element the reviewer pointed at', req && /Mina, reviewing “Poster”, asked for a revision about its typography/.test(req.words) && /“Headline bigger, please\.”/.test(req.words) && req.selection?.element === h1id, req && { words: req.words, sel: req.selection, h1id });
await page.locator('.dx-rv-note.is-approve:has-text("colour") button:text-is("Hold it")').click();
st = await fresh();
ok('an approved colour held: everything made from now on keeps it', (st.memory.pins?.colours ?? []).length > 0, st.memory.pins);
await page.locator('.dx-rv-note.is-approve:has-text("whole artboard") button:text-is("Hold it")').click();
st = await fresh();
ok('an approved artboard held: approved and locked', byName(st, 'Story')?.state === 'approved' && byName(st, 'Story')?.locked === true);
await page.locator('.dx-rv-note.is-revision button:text-is("Resolve…")').click();
await page.locator('.dx-rv-note.is-revision input[name="reply"]').fill('Made it 15% larger.');
await page.locator('.dx-rv-note.is-revision button:text-is("Resolve")').click();
await settle(600);
ok('resolved with a reply', patches.some((p) => p.note === note.id && p.resolved === true && p.reply === 'Made it 15% larger.'));
await rp.reload();
await rp.waitForSelector('.rv-note', { timeout: 10000 });
ok('…which the reviewer reads', /Done: Made it 15% larger\./.test(await rp.locator('.rv-note.is-revision').textContent()));
await page.locator('.dx-rv-round button:text-is("Close")').click();
await settle(500);
await rp.reload();
await rp.waitForSelector('.rv-closed', { timeout: 10000 });
ok('a closed round is read-only for the reviewer', (await rp.locator('.rv-closed').count()) === 1 && (await rp.locator('.rv-dec-acts').count()) === 0);
await rp.close();

console.log('\n=== nothing broke ===');
ok('no page errors', errors.length === 0, errors);
await b.close();
writeFileSync(`${OUT}requests.json`, JSON.stringify(requests.map((r) => ({ mode: r.mode, words: r.words, kind_of: r.kind_of, material: r.material?.length, taste: r.taste, references: r.references })), null, 2));
console.log(`\nscreenshots: ${OUT}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
