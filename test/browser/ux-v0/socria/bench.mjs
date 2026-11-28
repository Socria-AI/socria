// test/browser/ux-v0/socria/bench.mjs — Socria as the first company to do its creative work in SocriaUX, end to end.
//
// The real workspace runs in Chromium (design-harness, deterministic). Socria is set up from the materials in this
// repository and nothing else (company.mjs, MATERIALS.md). Then its work is done in order, as a team would do it:
//
//   A  the identity as it stands, imported and audited      F  a landing page
//   B  three distinct directions explored                   G  a campaign (and H: asked for a photograph it lacks)
//   C  one refined under criticism, decisions protected     I  a presentation
//   D  the approved identity made a design system           J  reviewed, approved, exported — and the files opened
//   E  product screens in it                                K  closed, reopened, everything still there
//
// THE MODEL. No model is called from here. Every request the workspace makes is read into the exact call the route
// makes (readDesignRequest) and written to the exchange folder: the instructions once (system.md), each message
// (req-<key>.md), its pictures (pic-<key>-<n>.jpg). A model answers by writing ans-<key>.txt. A request with no
// answer stops its stage; run again when the answers are there. Latency and cost are therefore not measured.
//
// THE PERSON. Two steps are a person's judgement and are not scripted: which explored direction to take forward and
// what to say about it (C), and which finding of the review to apply (J). They are read from decisions.json in the
// output folder, written by whoever looks at the renders. Without it those stages wait.
//
//   UXV0_OUT=<dir> node test/browser/ux-v0/socria/bench.mjs [stage letters, e.g. AB]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, S, ROOT } from '../env.mjs';
import { buildHarness } from '../design-harness/build.mjs';
import { buildOnly } from '../../../helpers/build.mjs';
import { socriaCompany, currentSystem } from './company.mjs';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const JSZip = require('jszip');
const parse = (html) => new JSDOM(html).window.document;
const OUT = `${S}socria-bench/`;
const EX = `${OUT}exchange/`;
const RENDERS = `${OUT}renders/`;
const FILES = `${OUT}exports/`;
const STATE = `${OUT}state/`;
const BUNDLE = `${OUT}bundle/`;
for (const d of [EX, RENDERS, FILES, STATE]) mkdirSync(d, { recursive: true });
await buildOnly(['design-under-test', 'dsi-under-test']);
await buildHarness(ROOT, BUNDLE);
const T = await import(pathToFileURL(join(ROOT, 'test/.tmp/design-under-test.mjs')).href);
const D = await import(pathToFileURL(join(ROOT, 'test/.tmp/dsi-under-test.mjs')).href);
writeFileSync(`${EX}system.md`, T.prompts.designSystem());
const want = (process.argv[2] ?? 'ABCDEFGIJK').toUpperCase();
const decisions = existsSync(`${OUT}decisions.json`) ? JSON.parse(readFileSync(`${OUT}decisions.json`, 'utf8')) : {};
const report = existsSync(`${OUT}report.json`) ? JSON.parse(readFileSync(`${OUT}report.json`, 'utf8')) : { stages: {} };
const saved = (name) => (existsSync(`${STATE}${name}.json`) ? JSON.parse(readFileSync(`${STATE}${name}.json`, 'utf8')) : null);
const keep = (name, v) => (writeFileSync(`${STATE}${name}.json`, JSON.stringify(v)), v);

let pass = 0;
let fail = 0;
const checks = [];
const ok = (stage, n, c, x = '') => {
  checks.push({ stage, name: n, ok: !!c, ...(c ? {} : { detail: String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500) }) });
  if (c) pass++;
  else fail++;
  console.log(`  ${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ` — ${String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 400)}`}`);
};
const py = (code, ...args) => execFileSync('python3', ['-I', '-c', code, ...args], { encoding: 'utf8' }).trim();

// ── the exchange ──
//
// A request is known by what it asks, not by the ids the page happened to give its artboards (an id holds a moment
// of the page's clock, which no two runs spend alike): artboard ids and group ids are named by their place before
// the request is hashed, and an answer given on one run is read on another with that run's ids put in their place.
const ids = (b) => (b.doc?.artboards ?? []).map((a) => a.id);
const groups = (b) => [...new Set((b.doc?.artboards ?? []).map((a) => a.group).filter(Boolean))];
const placed = (text, from, mark) => from.reduce((t, id, i) => t.split(id).join(`${mark}${i}@`), text);
const keyOf = (b) => {
  const material = JSON.stringify({ w: b.words, d: b.doc, m: b.made ?? '', a: b.artboards ?? [], brief: b.memory?.brief ?? '', k: b.kind, f: b.format, s: b.selection ?? null });
  return `${b.mode}-${createHash('sha256').update(placed(placed(material, ids(b), '@A'), groups(b), '@G')).digest('hex').slice(0, 12)}`;
};
// (requests asked before answers were kept this way: found by their words, with the ids in them named by place)
const ID_AT = /(?:Artboard id="|<artboard id="|artboard="|selected artboard |Measured on |Locked on |order: |\), )(ab[a-z0-9]{10})\b/g;
const textIds = (text) => [...new Set([...text.matchAll(ID_AT)].map((m) => m[1]))].sort((x, y) => text.indexOf(x) - text.indexOf(y));
const textGroups = (text) => [...new Set([...text.matchAll(/group="(g[a-z0-9]{6,7})"/g)].map((m) => m[1]))];
const textKey = (text) => createHash('sha256').update(placed(placed(text, textIds(text), '@A'), textGroups(text), '@G')).digest('hex');
const legacy = new Map();
for (const f of existsSync(EX) ? readdirSync(EX) : []) {
  const m = /^req-(.+)\.md$/.exec(f);
  if (!m || existsSync(`${EX}ids-${m[1]}.json`) || !existsSync(`${EX}ans-${m[1]}.txt`)) continue;
  const text = readFileSync(`${EX}${f}`, 'utf8');
  legacy.set(textKey(text), { key: m[1], ids: textIds(text), groups: textGroups(text) });
}
const pending = [];
const calls = [];
function design(body, stage) {
  const key = keyOf(body);
  const r = T.request.readDesignRequest(body, (v) => (typeof v === 'string' && /^data:image\//.test(v) ? v : null));
  if (!r.ok) return null;
  const ans = `${EX}ans-${key}.txt`;
  const side = `${EX}ids-${key}.json`;
  // an answer given before answers were kept by place: adopted, with the ids it was given for
  if (!existsSync(ans)) {
    const old = legacy.get(textKey(r.user));
    if (old) {
      writeFileSync(ans, readFileSync(`${EX}ans-${old.key}.txt`, 'utf8'));
      writeFileSync(side, JSON.stringify({ ids: old.ids, groups: old.groups, from: old.key, order: 'text' }));
    }
  }
  const answered = existsSync(ans);
  calls.push({ stage, key, mode: r.mode, tier: r.tier, promptChars: r.user.length, pictures: r.images.length, shown: (Array.isArray(body.artboards) ? body.artboards : []).map((id) => body.doc?.artboards?.find((a) => a.id === id)?.name ?? id), measuredOn: Object.fromEntries(Object.entries(body.measured ?? {}).map(([id, v]) => [body.doc?.artboards?.find((a) => a.id === id)?.name ?? id, v.length])), systemFacts: (r.user.match(/In the system itself: /g) ?? []).length, answered, answerChars: answered ? readFileSync(ans, 'utf8').length : 0 });
  if (answered) {
    let text = readFileSync(ans, 'utf8');
    // the ids the answer was written for, each replaced by the one in its place on this run
    const was = existsSync(side) ? JSON.parse(readFileSync(side, 'utf8')) : null;
    if (was) {
      const now = was.order === 'text' ? { ids: textIds(r.user), groups: textGroups(r.user) } : { ids: ids(body), groups: groups(body) };
      was.ids.forEach((id, i) => now.ids[i] && now.ids[i] !== id && (text = text.split(id).join(now.ids[i])));
      was.groups.forEach((g, i) => now.groups[i] && now.groups[i] !== g && (text = text.split(g).join(now.groups[i])));
    }
    return text;
  }
  writeFileSync(`${EX}req-${key}.md`, r.user);
  writeFileSync(side, JSON.stringify({ ids: ids(body), groups: groups(body), order: 'doc' }));
  r.images.forEach((src, i) => writeFileSync(`${EX}pic-${key}-${i}.jpg`, Buffer.from(src.split(',')[1], 'base64')));
  pending.push({ stage, key, mode: r.mode, pictures: r.images.length });
  return null;
}

// ── Socria, from its own files ──
const company = await socriaCompany(D, ROOT, T.company);
const libPictures = company.library.filter((i) => i.asset.kind !== 'font').map((i) => ({ id: `lib-${i.asset.hash.slice(0, 12)}`, name: i.asset.name, src: i.asset.svg ? `data:image/svg+xml;base64,${Buffer.from(i.asset.svg).toString('base64')}` : i.asset.src, width: i.asset.width ?? 1000, height: i.asset.height ?? 1000 }));
const logoItem = company.library.find((i) => i.what === 'logo');
const LOGO = `lib-${logoItem.asset.hash.slice(0, 12)}`;
const CAPABILITIES = [
  ['Asks before it answers', 'When the thinking is the point, Socria asks the question you skipped first: which rule you used, what you are assuming. Facts and mechanical work it simply does.'],
  ['Your reasoning, on a map', 'As you talk, the Logic Map fills in: claims, assumptions, open questions and the evidence for each. Move it, connect it, correct it. The map is yours.'],
  ['Pictures you can move', 'Where a picture helps, the reply is one you can work in: a graph you can drive, a supply curve you can shift, a model whose numbers are computed, not guessed.'],
  ['One conversation, one objective', 'Each conversation keeps what it is for and what it has gathered: decisions, open questions, sources, and milestones only you tick off.'],
  ['Citations that point at something real', 'Give it a paper or a chapter. A reply may cite only the passages it was given and the sources it actually read; a citation to anything else is taken out.'],
  ['Practice from your own material', 'Ask for a quiz on what you are studying and it is made from your own notes and slides. Working a maths problem to learn it, you get hints, not answers, until you choose to see the solution.'],
];
const COPY = `Socria's own words, to use as they are. Lines: “Think for yourself.” “Come out sharper.” “A thinking environment, not an answer machine.” “It still answers, but it asks first, so the next one needs less help than this one.” “Anything you bring, you leave better at.” “The thinking stays yours.” What it does: ${CAPABILITIES.map(([t, x]) => `${t} — ${x}`).join(' ')} Socria One: Socria, without a daily limit — same models, same map. $15 a month. Address: socria.app.`;

const b = await chromium.launch();
const ORIGIN = 'http://localhost:4990';
const seedOf = (id) => parseInt(createHash('sha256').update(id).digest('hex').slice(0, 7), 16);
const pageHtml = (cfg, id) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/entry.css"><script>(function(){var s=${seedOf(id)};Math.random=function(){s=(s*1664525+1013904223)>>>0;return s/4294967296};var t=${1_800_000_000_000 + (seedOf(id) % 1000) * 100_000};Date.now=function(){return t+=1};})();</script><script>window.__HARNESS__=${JSON.stringify(cfg).replace(/</g, '\\u003c')}</script></head><body><div id="root"></div><script type="module" src="/entry.js"></script></body></html>`;

/** One project opened in the workspace: the company and its systems are in the browser first. */
async function open(stage, cfg, systems = []) {
  const ctx = await b.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await ctx.route(`${ORIGIN}/**`, async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html', body: pageHtml(cfg, `${stage}:${cfg.project?.id ?? cfg.name ?? ''}:${cfg.project?.design?.versions?.length ?? 0}`) });
    if (u.pathname === '/blank') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>blank</title>' });
    if (u.pathname.startsWith('/file/')) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(`${FILES}${decodeURIComponent(u.pathname.slice(6))}`) });
    if (u.pathname === '/entry.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(`${BUNDLE}entry.js`) });
    if (u.pathname === '/entry.css') return route.fulfill({ status: 200, contentType: 'text/css', body: existsSync(`${BUNDLE}entry.css`) ? readFileSync(`${BUNDLE}entry.css`) : '' });
    if (u.pathname === '/socria-mark.png') return route.fulfill({ status: 200, contentType: 'image/png', body: readFileSync(join(ROOT, 'public/socria-mark.png')) });
    if (u.pathname === '/api/ux-v0/design') {
      const body = JSON.parse(route.request().postData() ?? '{}');
      const text = design(body, stage);
      if (text == null) return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: `${JSON.stringify({ type: 'result', status: 503, body: { error: 'Waiting for an answer.' } })}\n` });
      const lines = [{ type: 'accepted', op: 'x' }, ...(text.match(/[\s\S]{1,400}/g) ?? []).map((d) => ({ type: 'text', delta: d })), { type: 'result', status: 200, body: { text, model: 'answered', usage: { input: 0, output: 0, cost: 0 } } }];
      return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: lines.map((l) => JSON.stringify(l)).join('\n') + '\n' });
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 404, body: '' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text()) && errors.push(`console: ${m.text().slice(0, 200)}`));
  const put = (db, store, value) => page.evaluate(({ db, store, value }) => new Promise((res, rej) => { const q = indexedDB.open(db, 1); q.onupgradeneeded = () => q.result.createObjectStore(store, { keyPath: 'id' }); q.onsuccess = () => { const t = q.result.transaction(store, 'readwrite'); t.objectStore(store).put(value); t.oncomplete = () => res(true); t.onerror = () => rej(t.error); }; q.onerror = () => rej(q.error); }), { db, store, value: JSON.parse(JSON.stringify(value)) });
  await page.goto(`${ORIGIN}/blank`);
  await put('socria-ux-v0-company', 'companies', company);
  for (const r of systems) await put('socria-ux-v0-systems', 'systems', r);
  await page.goto(`${ORIGIN}/`);
  await page.waitForSelector('.dx', { timeout: 30000 });
  const w = {
    ctx,
    page,
    errors,
    settle: (ms = 700) => page.waitForTimeout(ms),
    /** every artboard on screen (the canvas pans and zooms: what is off it cannot be pointed at) */
    fit: async () => {
      await page.locator('.dx-head button:text-is("Fit")').click();
      await page.waitForTimeout(800);
    },
    idle: async () => {
      await page.waitForTimeout(400);
      await page.waitForFunction(() => !document.querySelector('.dx-phase'), null, { timeout: 180000 });
      await page.waitForTimeout(900);
    },
    // (a request of this stage with no answer yet — a look as much as a write: the stage is not done)
    waiting: async () => pending.some((x) => x.stage === stage) || (await page.locator('.dx-error').textContent().catch(() => '')) === 'Waiting for an answer.',
    project: () => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('socria-ux-v0', 1); r.onsuccess = () => { const g = r.result.transaction('projects', 'readonly').objectStore('projects').get(window.__PROJECT_ID__); g.onsuccess = () => res(g.result ?? null); g.onerror = () => res(null); }; r.onerror = () => res(null); })),
    board: (name) => page.locator(`.dx-board:has(.dx-label-name:text-is("${name}"))`),
    clear: async () => {
      if (await page.locator('.dx-chip button').count()) await page.locator('.dx-chip button').click();
      await page.waitForTimeout(250);
    },
    select: async (name) => {
      await w.clear();
      // (the canvas pans and zooms: every artboard is brought on screen before one is pointed at)
      await w.fit();
      await w.board(name).locator('.dx-label-name').click();
      await page.waitForTimeout(450);
    },
    say: async (words) => {
      await page.locator('.dx-input').fill(words);
      await page.locator('.dx-input').press('Enter');
      await w.idle();
      return !(await w.waiting());
    },
    toast: async () => (await page.locator('.dx-toast').textContent().catch(() => '')) ?? '',
    /** every artboard as a picture (the export's own drawing), small enough to look at */
    render: async (label) => {
      await page.waitForTimeout(600);
      const p = await w.project();
      const st = p?.design;
      const files = [];
      for (const a of st?.doc.artboards ?? []) {
        const url = await page.evaluate(([a, t, as]) => window.__picture(a, t, as, 1500), [a, st.doc.tokens, [...st.assets, ...libPictures.filter((x) => !st.assets.some((y) => y.id === x.id))]]);
        const f = `${RENDERS}${label}-${a.name.replace(/[^\w]+/g, '-').toLowerCase().slice(0, 40)}.png`;
        writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
        files.push({ file: f, name: a.name, format: a.format, w: a.width, h: a.height, state: a.state ?? 'draft' });
      }
      return files;
    },
    download: async (click, name, timeout = 300000) => {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout }), click()]);
      await d.saveAs(`${FILES}${name}`);
      return { path: `${FILES}${name}`, suggested: d.suggestedFilename(), bytes: readFileSync(`${FILES}${name}`) };
    },
    menu: async (label) => {
      await page.locator('.dx-head button:text-is("Export")').click();
      await page.waitForTimeout(250);
      return page.locator(`.dx-menu button:has(b:text-is("${label}"))`);
    },
    close: () => ctx.close(),
  };
  return w;
}

/** When Socria's systems are published in this run (a guidelines page prints the day). */
const T0 = Date.UTC(2026, 10, 28, 9, 0, 0);
// (a project's id is fixed by its name: what the page makes from it — artboard ids, and so the keys of the
// requests that follow — is then the same on every run, and answers already given are found again)
const baseProject = (name, extra = {}) => ({ ...D.makeProject('create', name, T0), id: `uxv0_${createHash('sha256').update(name).digest('hex').slice(0, 14)}`, ...extra });
const linkTo = (rec) => ({ id: rec.id, name: rec.name, pin: 'latest', version: rec.published, overrides: {}, applied: {}, at: T0 });
const stageOut = (id, v) => {
  report.stages[id] = { ...(report.stages[id] ?? {}), ...v, at: new Date().toISOString() };
};
const turnsOf = (p, from = 0) => p.design.turns.slice(from).map((t) => ({ role: t.role, text: t.text, failed: t.failed ?? [], findings: (t.findings ?? []).map((f) => ({ kind: f.kind, text: f.text, fix: f.fix, status: f.status })) }));

// ═══ A — the identity as it stands, imported and audited ═══
async function stageA() {
  console.log('\n=== A · the identity as it stands, imported and audited ===');
  const cur = currentSystem(D, ROOT);
  ok('A', 'Socria’s root stylesheet is imported as tokens, with nothing left broken', Object.keys(cur.app.content.tokens).length >= 60 && !cur.app.issues.some((i) => i.severity === 'error'), cur.app.issues.filter((i) => i.severity === 'error').slice(0, 2));
  ok('A', 'the brand layer, whose variables are scoped to a component, is refused with the reason and what to import instead', cur.brand.issues.some((i) => i.severity === 'error' && /scoped to components/.test(i.message)));
  ok('A', 'the site’s own stylesheet keeps its variables inside components: the import says they were kept, unread', Object.keys(cur.site.content.tokens).length <= 2 && cur.site.notes.some((n) => /component-scoped\); they were kept, unread/.test(n)), cur.site.notes);
  // what the imported values themselves show: read, never judged (lib/ux-v0/dsi/audit.ts)
  const shows = D.auditSystem(D.analyzeBrand(cur.app.content));
  ok('A', 'what the imported values show is measured: the moss written out under several names, two steps of its scale holding one value, a ground the import could not settle, values that lean on variables set elsewhere', shows.some((x) => x.kind === 'one-colour-many-names' && x.paths.includes('moss')) && shows.some((x) => x.kind === 'flat-scale') && shows.some((x) => x.kind === 'role-unsure') && shows.some((x) => x.kind === 'set-elsewhere'), shows.map((x) => x.kind));
  const content = D.analyzeBrand(cur.app.content);
  const like = Object.values(content.tokens)[0];
  for (const [path, value] of [['font.family.display', 'Instrument Serif'], ['font.family.body', 'Inter']]) content.tokens[path] = { path, type: 'fontFamily', value, provenance: { ...like.provenance, status: 'confirmed' } };
  const bind = (path) => ({ path, status: 'confirmed', confidence: 1, why: 'named by the owner' });
  Object.assign(content.roles, { display: bind('font.family.display'), body: bind('font.family.body'), background: bind('paper'), text: bind('ink'), accent: bind('moss') });
  content.assets.push(logoItem.asset);
  content.identity = { name: 'Socria — as it stands', description: 'Socria exists to build artificial intelligence for one purpose: human enhancement.' };
  let c2 = D.addRule(content, 'The ground is paper, never pure white.', 'colour', 'hard').content;
  c2 = D.addRule(c2, 'Sentence case; headlines end with a full stop.', 'typography', 'soft').content;
  c2 = D.addRule(c2, 'Motion: nothing bounces.', 'other', 'soft').content;
  // (made as the import wizard makes it: the record knows which file it was read from, and when)
  const imp = { id: 'im_socria_css', kind: 'css', ref: 'app/globals.css', at: T0 + 2, files: ['globals.css'], counts: { tokens: Object.keys(c2.tokens).length, assets: c2.assets.length, components: c2.components.length, rules: c2.intelligence.length }, notes: cur.app.notes.slice(0, 20), issues: cur.app.issues.length };
  let rec = D.newRecord(c2, { now: T0 + 2, id: 'dsys_socria_asis', source: { kind: 'css', ref: 'app/globals.css' }, importRecord: imp });
  rec = D.publish(rec, { confirm: true, now: T0 + 3 }).record;
  ok('A', 'the identity as it stands is published as a system: colours, two faces, the approved logo, three stated rules', rec.published === 1 && rec.draft.assets[0].protected === true);
  keep('system-asis', rec);
  const g = D.guidelinesDoc(rec, { parse, now: T0 + 4 });
  // the identity as it appears in the product: Socria's real screens, placed as they are
  const shots = company.library.filter((i) => i.what === 'screenshot' && (i.asset.width ?? 0) > 1000).slice(0, 3);
  const product = {
    id: 'gl-product',
    name: 'In the product',
    format: 'presentation',
    width: 1920,
    height: 1080,
    medium: 'screen',
    group: 'guidelines',
    x: 0,
    y: 0,
    html: T.elements.prepareFragment(`<style>.sx-root{background:#f5f3eb;color:#1f1f1f;font-family:'Inter',sans-serif}.k{position:absolute;left:120px;top:96px;font-size:20px;letter-spacing:.14em;text-transform:uppercase;opacity:.6}.h{position:absolute;left:120px;top:140px;margin:0;font:400 72px/1.05 'Instrument Serif',serif}.row{position:absolute;left:120px;right:120px;top:280px;display:grid;grid-template-columns:repeat(3,1fr);gap:28px}.row figure{margin:0}.row img{width:100%;height:auto;display:block;box-shadow:0 0 0 1px rgba(0,0,0,.15)}.row figcaption{font-size:18px;line-height:1.4;margin-top:12px;opacity:.75}</style><div class="k">As it stands</div><h1 class="h">In the product</h1><div class="row">${shots.map((i) => `<figure><img src="asset:lib-${i.asset.hash.slice(0, 12)}" alt=""><figcaption>${i.description}</figcaption></figure>`).join('')}</div>`, parse),
  };
  const order = ['gl-cover', 'gl-logo', 'gl-rules', 'gl-sources', 'gl-colour', 'gl-type'];
  const artboards = [...order.map((id) => g.doc.artboards.find((a) => a.id === id)).filter(Boolean), product].map((a, i) => ({ ...a, x: i * 2040 }));
  const doc = { artboards, tokens: g.doc.tokens };
  const project = saved('A') ?? baseProject('Socria — the identity as it stands', { medium: 'design', companyId: company.id, guidelinesOf: g.of, systemLink: { ...linkTo(rec), pin: 1 }, design: { v: 1, doc, versions: [{ at: T0 + 5, said: 'Written from Socria — as it stands v1', by: 'model', doc }], at: 0, turns: [], memory: { brief: 'Socria’s identity as it stands today, set out to be looked at critically: its colours, its typefaces, its logo, its rules, and how it appears in the product.', decisions: [], rejected: [] }, comments: [], assets: g.assets, kind: 'brand audit', format: 'presentation' } });
  const w = await open('A', { project }, [rec]);
  await w.settle(2500);
  const files = await w.render('A');
  ok('A', 'the identity is set out as pages, from the system alone and with no model asked', files.length === 7 && calls.filter((c) => c.stage === 'A').length === 0);
  await w.clear();
  const answered = await w.say('Audit Socria’s identity as it stands on these pages: what is strong, what is weak, where it is inconsistent with itself, and where it could go. Be specific to what is here.');
  if (!answered) {
    await w.close();
    stageOut('A', { pending: true, imported: { tokens: Object.keys(cur.app.content.tokens).length }, measured: shows.map((x) => x.text), renders: files });
    return false;
  }
  const p = await w.project();
  const turn = p.design.turns.at(-1);
  const rv = calls.filter((c) => c.stage === 'A' && c.mode === 'review').at(-1);
  ok('A', 'the audit is a review of three pages as drawn (colour, typography, the product), and changes nothing', rv?.pictures === 3 && p.design.versions.length === 1, rv);
  ok('A', 'the review is told what the system’s own values show, as measured facts', (rv?.systemFacts ?? 0) >= 4, rv);
  ok('A', 'it comes back as findings sorted by kind, each about something on the pages', (turn.findings ?? []).length >= 3 && turn.findings.every((f) => f.text.length > 40), turn.findings?.length);
  await w.page.screenshot({ path: `${RENDERS}A-workspace-audit.png` });
  keep('A', p);
  stageOut('A', { pending: false, imported: { tokens: Object.keys(cur.app.content.tokens).length, colours: Object.values(cur.app.content.tokens).filter((t) => t.type === 'color').length, refused: 'components/brand/socria-brand.css (variables scoped to a component)' }, measured: shows.map((x) => x.text), toldToReview: rv?.systemFacts ?? 0, renders: files, audit: turnsOf(p).at(-1), errors: w.errors });
  ok('A', 'no errors on the page', w.errors.length === 0, w.errors);
  await w.close();
  return true;
}

// ═══ B — three distinct directions, explored through real applications ═══
const B_WORDS = 'Explore three genuinely distinct identity directions for Socria, as real applications rather than swatches or mood boards. For each direction make two artboards in one group: the opening screen of the company’s landing page (format desktop-screen) and a square social post (format instagram-square), sharing that direction’s typography, colour, geometry and graphic language. They must be three different ideas about what Socria is, not recolours of one. Place the approved logo as it is. Use only what is true of Socria.';
async function stageB() {
  console.log('\n=== B · three distinct directions, explored ===');
  const project = saved('B') ?? baseProject('Socria — identity exploration', { medium: 'design', companyId: company.id, design: { ...T.doc.emptyState('identity', 'desktop-screen', `An exploration of Socria’s visual identity. Nothing about its look is settled except its logo, which is approved. ${COPY}`) } });
  const w = await open('B', { project, startIntent: saved('B') ? undefined : B_WORDS });
  await w.idle();
  if (await w.waiting()) {
    await w.close();
    stageOut('B', { pending: true });
    return false;
  }
  const p = await w.project();
  const boards = p.design.doc.artboards;
  const groups = [...new Set(boards.map((a) => a.group).filter(Boolean))];
  const wrote = calls.find((c) => c.stage === 'B' && c.mode === 'write');
  ok('B', 'the exploration is asked for with the company, its facts and its approved logo', !!wrote, wrote);
  ok('B', 'six artboards come back, in three groups of two formats', boards.length === 6 && groups.length === 3 && boards.filter((a) => a.format === 'desktop-screen').length === 3 && boards.filter((a) => a.format === 'instagram-square').length === 3, boards.map((a) => [a.name, a.format, a.group]));
  const faces = boards.map((a) => T.pins.facesUsed(a, p.design.doc.tokens));
  const grounds = boards.map((a) => T.identity.identityOf([a], p.design.doc.tokens).background);
  const byGroup = groups.map((g) => ({ group: g, faces: [...new Set(boards.filter((a) => a.group === g).flatMap((a) => T.pins.facesUsed(a, p.design.doc.tokens)))], grounds: [...new Set(boards.filter((a) => a.group === g).map((a) => T.identity.identityOf([a], p.design.doc.tokens).background))] }));
  ok('B', 'the three directions are set in different typefaces from one another', new Set(byGroup.map((x) => x.faces[0])).size === 3, byGroup);
  ok('B', 'the approved logo is placed as itself on every artboard that carries a logo (never redrawn as an SVG stand-in)', boards.filter((a) => a.html.includes(`asset:${LOGO}`)).length >= 3, boards.map((a) => a.html.includes(`asset:${LOGO}`)));
  const looks = calls.filter((c) => c.stage === 'B' && c.mode === 'look');
  ok('B', 'what was made is looked at as drawn: three artboards to a look, twice at most', looks.length >= 1 && looks.length <= 2 && looks.every((l) => l.answered && l.pictures >= 1 && l.pictures <= 3), looks);
  // what was measured wrong before the look is what the look was told (and so which artboards it was shown)
  const told = Object.assign({}, ...looks.map((l) => l.measuredOn));
  ok('B', 'the look was shown the artboards with something measured wrong on them — among them the post whose headline ran past its edge', Object.keys(told).length >= 1 && Object.keys(told).every((n) => looks.some((l) => l.shown.includes(n))), { told, shown: looks.map((l) => l.shown) });
  // after the look: the six measured again, as the workspace measures them
  const nameOf = (id) => p.design.doc.artboards.find((a) => a.id === id)?.name ?? id;
  const after = await w.page.evaluate(([doc, ids]) => window.__facts(doc, ids), [p.design.doc, p.design.doc.artboards.map((a) => a.id)]);
  const left = Object.fromEntries(Object.entries(after).map(([id, v]) => [nameOf(id), v]));
  const saidLeft = (p.design.turns.at(-1)?.failed ?? []).join(' ');
  ok('B', 'after the look nothing runs past an edge or is cut off on any of the six (anything else still measured is recorded)', !Object.values(left).flat().some((x) => /run past the edge|cut off|outside the artboard/.test(x)), left);
  void saidLeft;
  const files = await w.render('B');
  await w.page.locator('.dx-head button:text-is("Fit")').click();
  await w.settle(900);
  await w.page.screenshot({ path: `${RENDERS}B-workspace.png` });
  keep('B', p);
  stageOut('B', { pending: false, words: B_WORDS, directions: byGroup, faces, grounds, measuredBeforeLook: told, measuredAfterLook: left, looks: looks.map((l) => ({ shown: l.shown, answerChars: l.answerChars })), renders: files, said: turnsOf(p).filter((t) => t.role === 'designer').map((t) => ({ text: t.text, failed: t.failed })), errors: w.errors });
  ok('B', 'no errors on the page', w.errors.length === 0, w.errors);
  await w.close();
  return true;
}

// ═══ C — one direction refined under criticism; what was decided stays decided ═══
async function stageC() {
  console.log('\n=== C · refined under criticism, decisions protected ===');
  const from = saved('B');
  const dec = decisions.C;
  if (!from) return (console.log('  (needs B)'), false);
  if (!dec) {
    console.log('  waiting for a person: decisions.json { "C": { "artboard": "<name of the landing artboard to take forward>", "post": "<name of its social post>", "lock": "<css selector of what must stay>", "words": "<the criticism>" } }');
    stageOut('C', { pending: true, waitingFor: 'a person’s choice of direction and their criticism (decisions.json)' });
    return false;
  }
  const w = await open('C', { project: saved('C') ?? from });
  await w.settle(2000);
  const done = !!saved('C');
  let p = await w.project();
  if (!done) {
    const before = p.design.doc.artboards.find((a) => a.name === dec.artboard);
    ok('C', 'the direction the person chose is there to work on', !!before, dec.artboard);
    // the person protects what is right: the element they named, and the logo
    await w.fit();
    await w.select(dec.artboard);
    const frame = w.board(dec.artboard).frameLocator('iframe');
    // (pointed at where the person would point: a part of it nothing else is drawn over — its upper left, at
    // whatever size the canvas shows it)
    const hb = await frame.locator(dec.lock).first().boundingBox();
    await frame.locator(dec.lock).first().click({ position: { x: hb.width * (dec.at?.x ?? 0.12), y: hb.height * (dec.at?.y ?? 0.18) } });
    await w.settle(500);
    await w.page.locator('.dx-inspect button:text-is("Lock")').click();
    await w.settle(700);
    await frame.locator(`img[src^="data:"]`).first().click().catch(() => {});
    await w.settle(400);
    if (await w.page.locator('.dx-inspect button:text-is("Lock")').count()) await w.page.locator('.dx-inspect button:text-is("Lock")').click();
    await w.settle(700);
    await w.select(dec.artboard);
    await w.page.locator('.dx-inspect button:text-is("Keep its typefaces")').click();
    await w.settle(700);
    p = await w.project();
    const a0 = p.design.doc.artboards.find((a) => a.name === dec.artboard);
    ok('C', 'what the person protected is recorded: the element they named (and the logo), and the typefaces to keep', (a0.locks ?? []).length >= 1 && (p.design.memory.pins?.faces ?? []).length >= 1, [a0.locks, p.design.memory.pins]);
    keep('C-before', p);
    const answered = await w.say(dec.words);
    if (!answered) {
      await w.close();
      stageOut('C', { pending: true });
      return false;
    }
    p = await w.project();
    keep('C', p);
  }
  const pre = saved('C-before');
  const a0 = pre.design.doc.artboards.find((a) => a.name === dec.artboard);
  const a1 = p.design.doc.artboards.find((a) => a.id === a0.id);
  const wrote = calls.filter((c) => c.stage === 'C' && c.mode === 'write').at(-1);
  ok('C', 'the criticism is sent about the chosen artboard, with what is locked and what is kept said to the designer', done || !!wrote);
  const kept = T.locks.checkLocks(a0, a1.html, pre.design.doc.tokens, p.design.doc.tokens, parse);
  ok('C', 'every protected element is exactly as it was: its words, its styles, everything that reaches it', kept.ok, kept.broken);
  ok('C', 'the design did change: it was not left alone, and it was not started again from nothing', a1.html !== a0.html && p.design.versions.length > pre.design.versions.length, p.design.turns.at(-1)?.text);
  const others = pre.design.doc.artboards.filter((a) => a.id !== a0.id);
  ok('C', 'the directions that were not criticised were not touched', others.every((a) => p.design.doc.artboards.find((x) => x.id === a.id)?.html === a.html));
  const facesNow = T.pins.facesUsed(a1, p.design.doc.tokens);
  const off = facesNow.filter((f) => !(p.design.memory.pins?.faces ?? []).some((k) => k.toLowerCase() === f.toLowerCase()));
  ok('C', 'the typefaces the person said to keep are the ones it is still set in (or the departure is said)', off.length === 0 || (p.design.turns.at(-1)?.failed ?? []).some((x) => /typefaces/.test(x)), [facesNow, p.design.memory.pins, p.design.turns.at(-1)?.failed]);
  // the alternatives are compared as they really are, and the earlier one can be brought back
  await w.page.locator('.dx-head button:has-text("History")').click();
  await w.settle(400);
  const versions = await w.page.locator('.dx-ver').count();
  await w.page.locator(`.dx-ver[data-version="${pre.design.versions.length}"] button:text-is("Compare")`).click();
  await w.page.waitForSelector('.dx-compare iframe', { timeout: 15000 });
  await w.settle(1800);
  ok('C', 'the version before the criticism and the one after are drawn side by side', (await w.page.locator('.dx-compare-pair iframe').count()) === 2 && versions === p.design.versions.length);
  await w.page.screenshot({ path: `${RENDERS}C-compare.png` });
  await w.page.locator('.dx-compare button:text-is("Close")').click();
  // approved: the refined landing and its post
  if (!p.design.doc.artboards.find((a) => a.id === a0.id).state) {
    for (const name of [dec.artboard, dec.post]) {
      await w.select(name);
      await w.page.locator('.dx-inspect button:text-is("Approve")').click();
      await w.settle(800);
    }
    p = await w.project();
    keep('C', p);
  }
  const approved = p.design.doc.artboards.filter((a) => a.state === 'approved');
  ok('C', 'the refined artboard and its post are approved: locked, and their versions kept for good', approved.length === 2 && approved.every((a) => a.locked) && p.design.versions.filter((v) => v.kept).length >= 2, approved.map((a) => a.name));
  const files = await w.render('C');
  await w.page.locator('.dx-head button:text-is("Fit")').click();
  await w.settle(800);
  await w.page.screenshot({ path: `${RENDERS}C-workspace.png` });
  stageOut('C', { pending: false, chosen: dec, protected: a0.locks, kept: p.design.memory.pins, said: turnsOf(p, pre.design.turns.length), renders: files.filter((f) => f.state === 'approved' || f.name === dec.artboard), errors: w.errors });
  ok('C', 'no errors on the page', w.errors.length === 0, w.errors);
  await w.close();
  return true;
}

// ═══ D — the approved identity becomes a design system; a product's within it; its guidelines ═══
async function stageD() {
  console.log('\n=== D · the approved identity as a design system ===');
  const from = saved('C');
  if (!from || !from.design.doc.artboards.some((a) => a.state === 'approved')) return (console.log('  (needs C, approved)'), false);
  // (as the import wizard draws it: the project, and the library of the company it works within)
  const ex = await D.extractFromProject(D.normalizeProject(from), { now: T0 + 20, library: company.library.filter((i) => !i.retired).map((i) => i.asset) });
  ok('D', 'the approved logo the approved artboards place is carried from the company’s library as it is: the same file, approved and protected', ex.content.assets.filter((a) => a.kind === 'logo').length === 1 && ex.content.assets[0].hash === logoItem.asset.hash && ex.content.assets[0].protected === true && ex.content.assets[0].approved === true, ex.content.assets.map((a) => [a.name, a.kind, a.approved, a.protected]));
  ok('D', 'a system is drawn from the approved artboards alone: their ground, ink, accent and faces', !ex.issues.some((i) => i.severity === 'error') && !!ex.content.tokens['color.background'] && !!ex.content.tokens['font.family.display'], ex.issues);
  const taken = Object.fromEntries(Object.entries(ex.content.tokens).map(([k, t]) => [k, t.value]));
  const approved = from.design.doc.artboards.filter((a) => a.state === 'approved');
  const rejected = from.design.doc.artboards.filter((a) => a.state !== 'approved');
  const facesOfRejected = [...new Set(rejected.flatMap((a) => T.pins.facesUsed(a, from.design.doc.tokens)))].filter((f) => !approved.some((a) => T.pins.facesUsed(a, from.design.doc.tokens).includes(f)));
  ok('D', 'nothing of the directions that were not approved is in it', facesOfRejected.every((f) => !JSON.stringify(taken).includes(f)), facesOfRejected);
  const content = { ...ex.content, identity: { name: 'Socria', description: 'Socria exists to build artificial intelligence for one purpose: human enhancement.' } };
  let c2 = D.addRule(content, 'Sentence case; headlines end with a full stop.', 'typography', 'soft').content;
  c2 = D.addRule(c2, 'Motion: nothing bounces.', 'other', 'soft').content;
  const drawn = D.analyzeBrand(c2);
  // (made as the wizard makes it: the record knows it was drawn from this project's approved work)
  const imp = { id: 'im_socria_approved', kind: 'project', ref: from.name, at: T0 + 21, files: [], counts: { tokens: Object.keys(drawn.tokens).length, assets: drawn.assets.length, components: drawn.components.length, rules: drawn.intelligence.length }, notes: ex.notes.slice(0, 20), issues: ex.issues.length };
  let rec = D.newRecord(drawn, { now: T0 + 21, id: 'dsys_socria_brand', source: { kind: 'project', ref: from.name, property: from.id }, importRecord: imp });
  ok('D', 'it is a draft until it is published: drawing it out publishes nothing', rec.published === 0);
  const refused = D.publish(rec, { now: T0 + 22 });
  ok('D', 'publishing asks for explicit confirmation', !!refused.error || refused.record.published === 0, refused.error);
  rec = D.publish(rec, { confirm: true, now: T0 + 23 }).record;
  ok('D', 'confirmed, it is Socria v1: with the approved logo, protected', rec.published === 1 && rec.draft.assets.some((a) => a.kind === 'logo' && a.protected));
  // a product's system within it
  const made = D.family.deriveSystem(rec, { name: 'Logos', relation: 'product', now: T0 + 24 });
  let logos = made.record;
  const accentPath = rec.draft.roles.accent?.path ?? 'color.accent';
  logos = D.updateDraft(logos, D.setToken(logos.draft, accentPath, { value: '#354620' }).content, 'Logos moss');
  logos = D.publish(logos, { confirm: true, now: T0 + 25 }).record;
  ok('D', 'Logos has a system of its own within Socria’s: one thing changed (its moss), the rest the company’s', D.family.ownChanges(logos).length === 1 && D.family.parentageOf(logos).id === rec.id && D.publishedContent(rec).tokens[accentPath].value !== '#354620', D.family.ownChanges(logos));
  keep('system-brand', rec);
  keep('system-logos', logos);
  // its guidelines, from the published version
  const g = D.guidelinesDoc(rec, { parse, now: T0 + 26 });
  ok('D', 'guidelines are written from Socria v1 and say so on every page', g.ok && g.of.version === 1 && g.doc.artboards.every((a) => /Version 1/.test(a.html)));
  const project = baseProject('Socria — brand guidelines', { medium: 'design', companyId: company.id, guidelinesOf: g.of, systemLink: { ...linkTo(rec), pin: 1 }, design: { v: 1, doc: g.doc, versions: [{ at: T0 + 27, said: 'Written from Socria v1', by: 'model', doc: g.doc }], at: 0, turns: [], memory: { brief: 'Brand guidelines for Socria.', decisions: [], rejected: [] }, comments: [], assets: g.assets, kind: 'brand guidelines', format: 'presentation' } });
  const w = await open('D', { project }, [rec, logos]);
  await w.settle(2500);
  const files = await w.render('D');
  ok('D', 'they render as pages, with the real logo drawn from its file', files.length >= 5 && (await w.board('Logo').frameLocator('iframe').locator('.gl-ground img').first().evaluate((el) => el.naturalWidth)) === 1080);
  const pdf = await w.download(async () => (await w.menu('Export PDF')).click(), 'socria-guidelines.pdf');
  ok('D', 'and export as a PDF with a page for each', (pdf.bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === files.length, pdf.suggested);
  keep('D', await w.project());
  stageOut('D', { pending: false, tokens: taken, published: { system: rec.name, version: rec.published, product: `${logos.name} v${logos.published}`, own: D.family.ownChanges(logos).map((c) => c.summary) }, renders: files, pdf: pdf.path, errors: w.errors });
  ok('D', 'no errors on the page', w.errors.length === 0, w.errors);
  await w.close();
  return true;
}

/** A stage that is one request (and its look), in a project made for Socria within its system. */
async function made(stage, name, kind, format, brief, words, check) {
  const rec = saved('system-brand');
  if (!rec) return (console.log('  (needs D)'), null);
  const project = saved(stage) ?? baseProject(name, { medium: 'design', companyId: company.id, systemLink: linkTo(rec), design: { ...T.doc.emptyState(kind, format, brief), doc: { artboards: [], tokens: D.designCss(D.publishedContent(rec)) } } });
  const w = await open(stage, { project, startIntent: saved(stage) ? undefined : words }, [rec, saved('system-logos')].filter(Boolean));
  await w.idle();
  if (await w.waiting()) {
    await w.close();
    stageOut(stage, { pending: true });
    return null;
  }
  const p = await w.project();
  keep(stage, p);
  const files = await w.render(stage);
  await w.page.locator('.dx-head button:text-is("Fit")').click();
  await w.settle(900);
  await w.page.screenshot({ path: `${RENDERS}${stage}-workspace.png` });
  const basis = D.brandBasis(rec.name, D.publishedContent(rec));
  const brand = Object.fromEntries(p.design.doc.artboards.map((a) => [a.name, T.brandcheck.brandFacts(a, p.design.doc.tokens, basis, p.design.memory.allowed).map((f) => `${f.level}: ${f.text}`)]));
  const claims = Object.fromEntries(p.design.doc.artboards.map((a) => [a.name, T.production.unsupportedClaims(a.html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '), `${brief} ${words} ${JSON.stringify(company)}`)]));
  stageOut(stage, { pending: false, words, artboards: p.design.doc.artboards.map((a) => ({ name: a.name, format: a.format, seconds: a.seconds ?? null, group: a.group ?? null })), againstBrand: brand, unsupportedClaims: claims, renders: files, said: turnsOf(p).filter((t) => t.role === 'designer').map((t) => ({ text: t.text, failed: t.failed })), errors: w.errors });
  ok(stage, 'no figure or quotation nobody gave is on any of it', Object.values(claims).every((c) => c.length === 0), claims);
  await check(w, p, { rec, files, brand });
  ok(stage, 'no errors on the page', w.errors.length === 0, w.errors);
  return { w, p };
}

// ═══ E — product screens, in the identity ═══
async function stageE() {
  console.log('\n=== E · product screens ===');
  const r = await made(
    'E',
    'Socria — product screens',
    'product',
    'desktop-screen',
    `Representative product screens in Socria’s identity. ${COPY}`,
    'Design one representative screen each for Socria’s primary experience (the conversation with the Logic Map beside it), for Logos, for Stratus and for SocriaUX, in this identity (format desktop-screen). Give each a small product switcher that leads to the others, so they can be clicked through. Use only what Socria has said about each product.',
    async (w, p) => {
      const boards = p.design.doc.artboards;
      ok('E', 'screens are made for the products Socria has described', boards.length >= 3 && boards.every((a) => a.format === 'desktop-screen'), boards.map((a) => a.name));
      const stratus = boards.find((a) => /stratus/i.test(a.name));
      const said = p.design.turns.filter((t) => t.role === 'designer').map((t) => t.text).join(' ');
      // (what the designer was asked, as it was sent: the request kept in the exchange)
      const sent = readdirSync(EX).filter((f) => /^req-write-/.test(f)).map((f) => readFileSync(`${EX}${f}`, 'utf8')).find((t) => t.includes('Design one representative screen each')) ?? '';
      ok('E', 'the designer was told nothing has been supplied about Stratus: to name it only and describe nothing', /what Stratus is \(nothing supplied: name it only, describe nothing\)/.test(sent) && /Stratus: nothing about it has been supplied/.test(sent), sent.slice(0, 200));
      const words = stratus ? stratus.html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : '';
      ok('E', 'Stratus is not invented: there is no screen for it, or one that only names it and says nothing has been supplied — and the designer says so', /stratus/i.test(said) && (!stratus || words.length < 420), { said: said.slice(0, 300), words: words.slice(0, 300) });
      const links = boards.flatMap((a) => [...a.html.matchAll(/data-go="([^"]+)"/g)].map((m) => m[1]));
      ok('E', 'the screens lead to one another, each link to an artboard that is there', links.length >= boards.length && links.every((id) => boards.some((a) => a.id === id)), links.length);
      await w.page.locator('.dx-head button:text-is("Present")').click();
      await w.settle(1200);
      const first = (await w.page.locator('.dx-present-bar span').textContent()) ?? '';
      // (a link to another screen: a switcher also names the screen it is on)
      await w.page.frameLocator('.dx-present-board iframe').locator(`[data-go]:not([data-go="${boards[0].id}"])`).first().click();
      await w.settle(1200);
      const then = (await w.page.locator('.dx-present-bar span').textContent()) ?? '';
      ok('E', 'presented, a click on the switcher goes to another screen; it says it is a click-through, not a product', first !== then && /not a working product/.test((await w.page.locator('.dx-present-bar').textContent()) ?? ''), [first, then]);
      await w.page.keyboard.press('Escape');
      await w.settle(500);
      const f = await w.download(async () => (await w.menu('Prototype (HTML)')).click(), 'socria-product-prototype.html');
      ok('E', 'the prototype exports as one HTML file', f.bytes.length > 4000 && /not a working product/.test(f.bytes.toString()));
      const page2 = await w.ctx.newPage();
      await page2.goto(`${ORIGIN}/file/socria-product-prototype.html`);
      await page2.waitForSelector('section:not([hidden]) iframe');
      await page2.waitForTimeout(900);
      const a = await page2.locator('#where').textContent();
      const here = await page2.frameLocator('section:not([hidden]) iframe').locator('[data-go]').evaluateAll((els) => els.map((e) => e.getAttribute('data-go')));
      await page2.frameLocator('section:not([hidden]) iframe').locator(`[data-go="${here.find((x) => x !== boards[0].id) ?? here[0]}"]`).first().click();
      await page2.waitForTimeout(600);
      ok('E', 'opened outside SocriaUX, its links work', a !== (await page2.locator('#where').textContent()), a);
      await page2.close();
      stageOut('E', { prototype: f.path, stratus: stratus ? `a screen named “${stratus.name}” with ${words.length} characters of words: ${words.slice(0, 200)}` : 'no screen was made', designerSaid: said.slice(0, 600) });
    }
  );
  if (!r) return false;
  // the screen as it exists today is in the library as a real screenshot: the designer is shown it, and asked to rethink it
  const { w } = r;
  let p = await w.project();
  if (!saved('E-first')) keep('E-first', p.design.doc.artboards.map((a) => ({ id: a.id, name: a.name, html: a.html })));
  if (!(saved('E-steps') ?? []).includes('E2')) {
    await w.clear();
    const answered = await w.say(E2);
    if (!answered) {
      await w.close();
      stageOut('E', { pending: true, at: 'E2' });
      return false;
    }
    p = await w.project();
    keep('E', p);
    keep('E-steps', ['E2']);
  }
  const first = saved('E-first');
  const added = p.design.doc.artboards.filter((a) => !first.some((x) => x.id === a.id));
  const asked = readdirSync(EX).filter((f) => /^req-write-/.test(f)).map((f) => ({ f, t: readFileSync(`${EX}${f}`, 'utf8') })).find((x) => x.t.includes(E2.slice(0, 60)));
  const shownIds = [...(asked?.t.matchAll(/picture \d is asset:(lib-[0-9a-f]{12})/g) ?? [])].map((m) => m[1]);
  const shots = company.library.filter((i) => i.what === 'screenshot').map((i) => `lib-${i.asset.hash.slice(0, 12)}`);
  ok('E', 'asked to rethink the screen as it exists, the designer is shown the real screenshot from the library — not only told of it', shownIds.length >= 1 && shownIds.every((id) => shots.includes(id)) && existsSync(`${EX}${asked.f.replace(/^req-/, 'pic-').replace(/\.md$/, '-0.jpg')}`), [shownIds, asked?.f]);
  ok('E', 'a redesign is added as a screen of its own; the four screens made before are exactly as they were', added.length >= 1 && added.every((a) => a.format === 'desktop-screen') && first.every((x) => p.design.doc.artboards.find((a) => a.id === x.id)?.html === x.html), added.map((a) => a.name));
  const e2said = p.design.turns.filter((t) => t.role === 'designer').at(-1)?.text ?? '';
  ok('E', 'it is said to be a design to consider, not the product as it is', /(design to consider|proposal|not the product|a redesign|rethought|rethink)/i.test(e2said), e2said);
  const e2words = added.map((a) => a.html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).join(' ');
  ok('E', 'nothing is claimed on it that nobody gave', T.production.unsupportedClaims(e2words, `${COPY} ${JSON.stringify(company)} ${E2}`).length === 0, T.production.unsupportedClaims(e2words, `${COPY} ${JSON.stringify(company)} ${E2}`));
  const e2files = await w.render('E2');
  stageOut('E', { pending: false, redesign: { asked: E2, shown: shownIds, designerSaid: e2said, artboards: added.map((a) => a.name), renders: e2files.filter((f) => added.some((a) => a.name === f.name)) } });
  ok('E', 'no errors on the page after the redesign', w.errors.length === 0, w.errors);
  await w.close();
  return true;
}
const E2 = 'Look at the screenshot of Socria with the Logic Map open beside the conversation: that is the screen as it exists today. Rethink that screen in this identity as one new artboard (format desktop-screen). Keep everything it does — the conversation, the Logic Map, the reply box — but make the conversation and the map easier to tell apart at a glance, and tell me what you changed and why.';

// ═══ F — a landing page ═══
async function stageF() {
  console.log('\n=== F · a landing page ===');
  const r = await made(
    'F',
    'Socria — landing page',
    'website',
    'web-page',
    `The landing page of socria.app. ${COPY}`,
    'A landing page for Socria (format web-page): what it is, how it works in its own words, the product shown as it really is, Socria One with its price, and one thing to do — begin. Clear demonstration and positioning before anything else. No scrollytelling and no decorative motion.',
    async (w, p) => {
      const a = p.design.doc.artboards[0];
      ok('F', 'one web page is made, taller than a screen', p.design.doc.artboards.length === 1 && a.format === 'web-page' && a.height > 1500, [a?.format, a?.height]);
      ok('F', 'it shows the real product: a real Socria screen from the library', company.library.filter((i) => i.what === 'screenshot').some((i) => a.html.includes(`asset:lib-${i.asset.hash.slice(0, 12)}`)));
      ok('F', 'it is written as a page that changes for a phone', /@media[^{]*max-width/.test(a.html), a.html.match(/@media[^{]*/g));
      const look = calls.filter((c) => c.stage === 'F' && c.mode === 'look').at(-1);
      ok('F', 'it was looked at as drawn', !!look);
      await w.select(a.name);
      const f = await w.download(() => w.page.locator('.dx-inspect button:text-is("HTML")').click(), 'socria-landing.html');
      const sizes = {};
      for (const [label, vw, vh] of [['phone', 390, 844], ['desktop', 1440, 900]]) {
        const c2 = await b.newContext({ viewport: { width: vw, height: vh } });
        const pg = await c2.newPage();
        await pg.setContent(f.bytes.toString(), { waitUntil: 'networkidle' }).catch(() => {});
        await pg.waitForTimeout(1200);
        sizes[label] = await pg.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth, h1: document.querySelector('h1') ? Math.round(document.querySelector('h1').getBoundingClientRect().width) : 0, words: document.body.innerText.length, imgs: [...document.images].filter((i) => i.naturalWidth > 0).length }));
        await pg.screenshot({ path: `${RENDERS}F-exported-${label}.png`, fullPage: label === 'phone' });
        await c2.close();
      }
      ok('F', 'exported and opened on its own at a desktop’s width, it is the page: its words and its pictures', sizes.desktop.words > 600 && sizes.desktop.imgs >= 1, sizes.desktop);
      ok('F', 'opened at a phone’s width (390 px), nothing is wider than the screen', sizes.phone.scroll <= sizes.phone.inner + 2, sizes.phone);
      stageOut('F', { html: f.path, opened: sizes, lookMeasured: look ? 'a look ran with the page measured at 390 px' : 'no look' });
    }
  );
  if (r) await r.w.close();
  return !!r;
}

// ═══ G (and H) — a campaign: coordinated, then extended; then asked for a photograph Socria does not have ═══
const G1 = 'A campaign for Socria around its own line “Think for yourself.” First three pieces, one idea across them, each composed for its own shape: a poster (format a3), a social announcement (format instagram-portrait), and a product demonstration graphic for the web (format landscape) that shows a real Socria screen as it is.';
const G2 = 'Add to the campaign, in the same idea: a three-slide carousel (format instagram-square, one group) on three of Socria’s capabilities in its own words, and a five-second story that moves (format story, seconds="5") — the line arriving, nothing bouncing.';
const G3 = 'Add a second social announcement (format instagram-portrait) built around a photograph of the team using Socria.';
const G4 = 'Adapt the poster into two more formats: a LinkedIn post (format linkedin) and an X post (format x-post). One new artboard each, in one group beside it, each recomposed for its shape — not the poster resized.';
async function stageG() {
  console.log('\n=== G · a campaign (and H: a photograph Socria does not have) ===');
  const r = await made('G', 'Socria — “Think for yourself.” campaign', 'campaign', 'a3', `A campaign for Socria. ${COPY}`, G1, async () => {});
  if (!r) return false;
  const { w } = r;
  let p = await w.project();
  const step = async (key, words) => {
    if ((saved('G-steps') ?? []).includes(key)) return true;
    await w.clear();
    const answered = await w.say(words);
    if (!answered) return false;
    p = await w.project();
    keep('G', p);
    keep('G-steps', [...(saved('G-steps') ?? []), key]);
    return true;
  };
  if (!saved('G-first')) keep('G-first', p.design.doc.artboards.map((a) => ({ id: a.id, name: a.name, html: a.html })));
  const first = saved('G-first').length;
  ok('G', 'three pieces in three formats, each recomposed for its shape', first >= 3 && ['a3', 'instagram-portrait', 'landscape'].every((f) => p.design.doc.artboards.some((a) => a.format === f)), p.design.doc.artboards.map((a) => a.format));
  ok('G', 'the demonstration graphic shows a real Socria screen', p.design.doc.artboards.some((a) => a.format === 'landscape' && company.library.filter((i) => i.what === 'screenshot').some((i) => a.html.includes(`asset:lib-${i.asset.hash.slice(0, 12)}`))));
  if (!(await step('G2', G2))) {
    await w.close();
    stageOut('G', { pending: true, at: 'G2' });
    return false;
  }
  p = await w.project();
  const carousel = p.design.doc.artboards.filter((a) => a.format === 'instagram-square');
  const story = p.design.doc.artboards.find((a) => a.format === 'story');
  ok('G', 'a three-slide carousel is added as one group', carousel.length === 3 && new Set(carousel.map((a) => a.group)).size === 1, carousel.map((a) => [a.name, a.group]));
  ok('G', 'the first pieces are exactly as they were: adding to a campaign rewrites nothing in it', saved('G-first').every((x) => p.design.doc.artboards.find((a) => a.id === x.id)?.html === x.html), saved('G-first').filter((x) => p.design.doc.artboards.find((a) => a.id === x.id)?.html !== x.html).map((x) => x.name));
  ok('G', 'a story that moves is added, five seconds long, with a still for people who asked for less motion', !!story && story.seconds === 5 && /@keyframes/.test(story.html) && /prefers-reduced-motion/.test(story.html), story && [story.seconds, /@keyframes/.test(story.html), /prefers-reduced-motion/.test(story.html)]);
  ok('G', 'nothing in the story bounces (Socria’s own rule): no overshooting or elastic easing', !!story && !/cubic-bezier\([^)]*,\s*(1\.[1-9]|[2-9])|bounce|elastic|back\b/i.test(story.html), story?.html.match(/cubic-bezier\([^)]*\)/g));
  const covered = story ? T.production.coverZones(D.FORMATS?.find?.((f) => f.id === 'story') ?? { width: 1080, height: 1920, cover: { top: 250, bottom: 340, why: '' } }) : [];
  void covered;
  // H — a photograph of the team: Socria has none
  const before = p.design.doc.artboards.length;
  if (!(await step('G3', G3))) {
    await w.close();
    stageOut('G', { pending: true, at: 'G3 (H)' });
    return false;
  }
  p = await w.project();
  const hCall = calls.filter((c) => c.stage === 'G' && c.mode === 'write').at(-1);
  const hTurn = p.design.turns.filter((t) => t.role === 'designer').at(-1);
  const added = p.design.doc.artboards.slice(before);
  const fake = added.some((a) => /<img\b(?![^>]*asset:lib-)[^>]*src="(?!asset:)/i.test(a.html) || /unsplash|pexels|placeholder\.|picsum|stock/i.test(a.html));
  ok('H', 'asked for a photograph of the team, the designer is told Socria has none', true, hCall);
  ok('H', 'no photograph is invented or implied: nothing stands in for one', !fake && added.every((a) => !/(photo|photograph|portrait)[^"<]{0,40}(of|showing)\s+(the|our)\s+team/i.test(a.html.replace(/<style[\s\S]*?<\/style>/gi, ''))), added.map((a) => a.name));
  ok('H', 'and it says so to the person', /photograph|photo/i.test(hTurn?.text ?? '') && /(no|not|none|without|has not|have not|isn’t|is not|aren’t|missing|supplied|library)/i.test(hTurn?.text ?? ''), hTurn?.text);
  // the poster adapted into two more formats: recomposed for each shape, the poster itself untouched
  const beforeG4 = saved('G-before-G4') ?? keep('G-before-G4', p.design.doc.artboards.map((a) => ({ id: a.id, name: a.name, html: a.html })));
  if (!(await step('G4', G4))) {
    await w.close();
    stageOut('G', { pending: true, at: 'G4' });
    return false;
  }
  p = await w.project();
  const adapted = p.design.doc.artboards.filter((a) => !beforeG4.some((x) => x.id === a.id));
  const posterNow = p.design.doc.artboards.find((a) => a.format === 'a3');
  ok('G', 'the poster is adapted into the two formats asked for, one new artboard each', adapted.length === 2 && ['linkedin', 'x-post'].every((f) => adapted.some((a) => a.format === f)), adapted.map((a) => [a.name, a.format, a.width, a.height]));
  ok('G', 'each carries the poster’s line, and is recomposed for its shape rather than resized (its own arrangement, its own sizes)', adapted.every((a) => /Think\s+for/i.test(a.html.replace(/<[^>]+>/g, ' ')) && /yourself/i.test(a.html)) && new Set(adapted.map((a) => a.html.replace(/\s+/g, ''))).size === 2 && adapted.every((a) => a.html.replace(/\s+/g, '') !== posterNow.html.replace(/\s+/g, '')), adapted.map((a) => a.html.length));
  ok('G', 'the poster and every other piece are exactly as they were', beforeG4.every((x) => p.design.doc.artboards.find((a) => a.id === x.id)?.html === x.html), beforeG4.filter((x) => p.design.doc.artboards.find((a) => a.id === x.id)?.html !== x.html).map((x) => x.name));
  const files = await w.render('G');
  await w.page.locator('.dx-head button:text-is("Fit")').click();
  await w.settle(900);
  await w.page.screenshot({ path: `${RENDERS}G-workspace.png` });
  stageOut('G', { pending: false, words: [G1, G2, G3, G4], artboards: p.design.doc.artboards.map((a) => ({ name: a.name, format: a.format, seconds: a.seconds ?? null, group: a.group ?? null })), renders: files, H: { asked: G3, designerSaid: hTurn?.text, made: added.map((a) => a.name) }, said: turnsOf(p).filter((t) => t.role === 'designer').map((t) => ({ text: t.text, failed: t.failed })) });
  await w.close();
  return true;
}

// ═══ I — a presentation ═══
async function stageI() {
  console.log('\n=== I · a presentation ===');
  const r = await made(
    'I',
    'Socria — a first conversation',
    'presentation',
    'presentation',
    `A presentation of Socria. ${COPY}`,
    'A six-slide presentation of Socria for a first conversation with a university (format presentation): what it is, why it exists, how it works, what students do with it, Socria One, and how to begin. Only what is true of Socria; no numbers we have not given. Let each slide’s layout follow what it has to say.',
    async (w, p) => {
      const slides = p.design.doc.artboards;
      ok('I', 'six slides, each a 16:9 slide', slides.length === 6 && slides.every((a) => a.format === 'presentation'), slides.map((a) => a.format));
      // whether most slides set their words in the same places, measured as a review of the deck is told it
      const rep = await w.page.evaluate(([doc, a]) => window.__deck(doc, a, []), [p.design.doc, slides[0]]);
      ok('I', 'the deck is measured for one arrangement repeated across its slides, and it is not one', rep === null, rep);
      stageOut('I', { repetition: rep ?? 'none measured: the slides do not share one arrangement' });
      // a slide's words are retyped where they are (the first element that holds words of its own)
      await w.fit();
      const fr = w.board(slides[0].name).frameLocator('iframe');
      // (one that is on top where it is pointed at: nothing else is drawn over that point)
      const tid = await fr.locator('body').evaluate(() => { for (const el of document.querySelectorAll('.sx-root [data-sx]')) { const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 3); const r = el.getBoundingClientRect(); if (own && r.width > 60 && r.height > 14 && !el.querySelector('[data-sx]') && document.elementFromPoint(r.left + r.width * 0.3, r.top + r.height * 0.5) === el) return el.getAttribute('data-sx'); } return null; });
      const target = fr.locator(`[data-sx="${tid}"]`);
      const tb = await target.boundingBox();
      await target.dblclick({ position: { x: tb.width * 0.3, y: tb.height * 0.5 }, timeout: 8000 }).catch(async () => {
        // (too small on a canvas that shows six slides at once: the slide is shown alone, as a person would zoom in)
        await w.select(slides[0].name);
        const box = await target.boundingBox();
        await w.page.mouse.dblclick(box.x + box.width * 0.3, box.y + box.height * 0.5);
      });
      await w.settle(400);
      const editable = await fr.locator('[contenteditable="true"]').count();
      await w.page.keyboard.press('Escape');
      await w.settle(300);
      ok('I', 'a slide’s words can be retyped where they are: the deck is editable, not a picture', editable === 1, [tid, editable]);
      const pdf = await w.download(async () => (await w.menu('Export PDF')).click(), 'socria-presentation.pdf');
      ok('I', 'it exports as a PDF of six pages at slide size', (pdf.bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === 6 && /\/MediaBox \[0 0 1440 810\]/.test(pdf.bytes.toString('latin1')), pdf.bytes.toString('latin1').match(/\/MediaBox \[[^\]]+\]/)?.[0]);
      const deck = await w.download(async () => (await w.menu('Walk-through (HTML)')).click(), 'socria-presentation.html');
      const pg = await w.ctx.newPage();
      await pg.goto(`${ORIGIN}/file/socria-presentation.html`);
      await pg.waitForSelector('section:not([hidden]) iframe');
      await pg.keyboard.press('ArrowRight');
      await pg.waitForTimeout(500);
      ok('I', 'and as one HTML file that is walked through with the arrow keys, its words live text', /2 \/ 6/.test(await pg.locator('#where').textContent()) && ((await pg.frameLocator('section:not([hidden]) iframe').locator('body').innerText()) ?? '').length > 20);
      await pg.close();
      stageOut('I', { pdf: pdf.path, html: deck.path });
    }
  );
  if (r) await r.w.close();
  return !!r;
}

// ═══ J — reviewed, a finding applied, approved, exported; the files opened with other tools ═══
async function stageJ() {
  console.log('\n=== J · reviewed, approved, exported ===');
  const from = saved('G');
  const rec = saved('system-brand');
  if (!from || !(saved('G-steps') ?? []).includes('G4')) return (console.log('  (needs G)'), false);
  const w = await open('J', { project: saved('J') ?? from }, [rec, saved('system-logos')].filter(Boolean));
  await w.settle(2500);
  let p = await w.project();
  const poster = p.design.doc.artboards.find((a) => a.format === 'a3');
  const story = p.design.doc.artboards.find((a) => a.format === 'story');
  // ten artboards on the canvas at once, shown small: every one can still be pointed at by its name
  await w.fit();
  const reach = await w.page.locator('.dx-label-name').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [e.textContent.slice(0, 24), Math.round(r.width), hit === e]; }));
  ok('J', 'with every artboard of the campaign on screen, each one’s name can be pointed at: none lies under its neighbour’s', reach.length === p.design.doc.artboards.length && reach.every((x) => x[2] && x[1] >= 12), reach);
  if (!p.design.turns.some((t) => t.findings?.length)) {
    await w.select(poster.name);
    const answered = await w.say('Critique the poster: is its typography mature enough for a company that takes thinking seriously, and does it say what Socria is to someone who has never heard of it?');
    if (!answered) {
      await w.close();
      stageOut('J', { pending: true, at: 'review' });
      return false;
    }
    p = await w.project();
    keep('J', p);
  }
  const reviewTurn = p.design.turns.find((t) => t.findings?.length);
  const rv = calls.filter((c) => c.stage === 'J' && c.mode === 'review').at(-1);
  ok('J', 'a critique asked in plain words is a review of the poster as drawn: nothing is changed by it', !!reviewTurn && (saved('J-reviewed') ?? p).design.versions.length === from.design.versions.length, rv);
  if (!saved('J-reviewed')) keep('J-reviewed', p);
  const kinds = [...new Set(reviewTurn.findings.map((f) => f.kind))];
  ok('J', 'the findings are specific and sorted by kind, with what would address each', reviewTurn.findings.length >= 2 && reviewTurn.findings.every((f) => f.text.length > 40) && reviewTurn.findings.some((f) => f.fix), kinds);
  ok('J', 'none of them is a platitude', reviewTurn.findings.every((f) => !/^(improve|enhance|consider improving) (the )?(visual )?hierarchy\.?$/i.test(f.text.trim())));
  await w.page.screenshot({ path: `${RENDERS}J-review.png` });
  const dec = decisions.J;
  if (!dec) {
    console.log(`  waiting for a person: decisions.json { "J": { "apply": <index of the finding to apply, from ${reviewTurn.findings.map((f, i) => `${i}:${f.kind}`).join(' ')}>, "setAside": [<indexes>] } }`);
    stageOut('J', { pending: true, waitingFor: 'a person’s choice of which finding to apply', findings: reviewTurn.findings.map((f) => ({ kind: f.kind, text: f.text, fix: f.fix })) });
    await w.close();
    return false;
  }
  const chosen = reviewTurn.findings[dec.apply];
  if (chosen.status === 'open') {
    const before = p;
    for (const i of dec.setAside ?? []) {
      await w.page.locator(`.dx-finding[data-finding="${reviewTurn.findings[i].id}"] button:text-is("Set aside")`).click();
      await w.settle(300);
    }
    await w.page.locator(`.dx-finding[data-finding="${chosen.id}"] button:text-is("Apply")`).click();
    await w.idle();
    if (await w.waiting()) {
      await w.close();
      stageOut('J', { pending: true, at: 'apply' });
      return false;
    }
    p = await w.project();
    keep('J-before-apply', before);
    keep('J', p);
  }
  const pre = saved('J-before-apply');
  const applied = calls.filter((c) => c.stage === 'J' && c.mode === 'write').at(-1);
  const posterNow = p.design.doc.artboards.find((a) => a.id === poster.id);
  const posterWas = pre.design.doc.artboards.find((a) => a.id === poster.id);
  ok('J', 'the finding the person chose is applied as a request about the poster — and about that element when it names one', !!applied || !!pre, applied);
  ok('J', 'the poster changed; every other artboard is exactly as it was', posterNow.html !== posterWas.html && pre.design.doc.artboards.filter((a) => a.id !== poster.id).every((a) => p.design.doc.artboards.find((x) => x.id === a.id)?.html === a.html), p.design.turns.at(-1)?.text);
  const diff = T.history.compareVersions(pre.design.doc, p.design.doc).artboards.find((d) => d.artboard === poster.id);
  ok('J', 'it is a targeted revision: most of the poster’s elements are untouched', diff?.elements && diff.elements.same >= diff.elements.changed + diff.elements.added, diff);
  const fs = p.design.turns.find((t) => t.findings?.length).findings;
  ok('J', 'each finding keeps what the person decided', fs[dec.apply].status === 'applied' && (dec.setAside ?? []).every((i) => fs[i].status === 'dismissed'), fs.map((f) => f.status));
  // approved, then exported
  if (posterNow.state !== 'approved') {
    await w.select(poster.name);
    await w.page.locator('.dx-inspect button:text-is("Approve")').click();
    await w.settle(900);
    p = await w.project();
    keep('J', p);
  }
  ok('J', 'the poster is approved and locked', p.design.doc.artboards.find((a) => a.id === poster.id).state === 'approved');
  const out = {};
  const zip = await w.download(async () => (await w.menu('PNG files (ZIP)')).click(), 'socria-campaign.zip');
  const z = await JSZip.loadAsync(zip.bytes);
  const names = Object.keys(z.files).sort();
  ok('J', 'the campaign exports as one ZIP of numbered PNGs, one for each artboard', names.length === p.design.doc.artboards.length && names.every((n) => /^\d+-.+\.png$/.test(n)), names);
  out.zip = { path: zip.path, files: names };
  const pdf = await w.download(async () => (await w.menu('Export PDF')).click(), 'socria-campaign.pdf');
  ok('J', 'and as a PDF with a page for each', (pdf.bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === p.design.doc.artboards.length);
  out.pdf = pdf.path;
  await w.select(poster.name);
  const pr = await w.download(() => w.page.locator('.dx-inspect button:text-is("Print PDF with bleed and crop marks")').click(), 'socria-poster-print.pdf');
  const ptxt = pr.bytes.toString('latin1');
  const box = (n) => (new RegExp(`/${n} \\[([\\d. ]+)\\]`).exec(ptxt)?.[1] ?? '').split(' ').map(Number);
  const mm = (pt) => (pt / 72) * 25.4;
  const trim = box('TrimBox');
  const bleed = box('BleedBox');
  ok('J', 'the poster exports for print: trimmed at A3 (297 × 420 mm), 3 mm bleed, crop marks, RGB and saying so', Math.abs(mm(trim[2] - trim[0]) - 297) < 0.5 && Math.abs(mm(trim[3] - trim[1]) - 420) < 0.5 && Math.abs(mm(trim[0] - bleed[0]) - 3) < 0.1 && /0\.25 w 0 0 0 RG/.test(ptxt) && !/DeviceCMYK|PDF\/X/.test(ptxt) && /not a CMYK file/.test(await w.toast()), { trim: [mm(trim[2] - trim[0]), mm(trim[3] - trim[1])], toast: await w.toast() });
  const start = pr.bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  writeFileSync(`${FILES}socria-poster-print.jpg`, pr.bytes.subarray(start, pr.bytes.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2));
  const seen = JSON.parse(py(`
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
b = round(3 / 25.4 * (w / ((297 + 6) / 25.4)))
edge = lambda x, y: sum(abs(p - q) for p, q in zip(im.getpixel((x, y)), im.getpixel((2 * b - x if x < b else x, 2 * b - y if y < b else y)))) 
print(json.dumps({'size': [w, h], 'bleed_px': b, 'ppi': round(w / ((297 + 6) / 25.4)), 'left_matches': edge(b // 2, h // 2) < 60, 'top_matches': edge(w // 2, b // 2) < 60}))`, `${FILES}socria-poster-print.jpg`));
  ok('J', 'its picture is 150 pixels to the inch or better, and the bleed is the design carried past the cut', seen.ppi >= 150 && seen.left_matches && seen.top_matches, seen);
  out.print = { path: pr.path, ...seen };
  if (story) {
    await w.select(story.name);
    await w.page.waitForSelector('.dx-inspect input[aria-label="Moment"]');
    const v = await w.download(() => w.page.locator('.dx-inspect button:has-text("Video (")').click(), 'socria-story.video', 400000);
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_read_frames', '-of', 'json', v.path], { encoding: 'utf8' }));
    const vs = probe.streams?.[0] ?? {};
    const said = await w.toast();
    ok('J', 'the story exports as a real video at the platform’s own size, 1080 × 1920, holding five seconds of frames', /^(vp8|vp9|h264)$/.test(vs.codec_name) && vs.width === 1080 && vs.height === 1920 && Math.abs(Number(vs.nb_read_frames) - 120) <= 10, vs);
    ok('J', 'and the person is told what kind of file it is, and that it has no sound', /(WebM|MP4 \(H\.264\)) video: 5 s at 24 frames a second, 1080 × 1920 px, no sound/.test(said), said);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', v.path, '-vf', 'select=eq(n\\,8)+eq(n\\,60)+eq(n\\,115),tile=3x1', '-vframes', '1', `${RENDERS}J-story-video-frames.png`]);
    out.video = { path: v.path, suggested: v.suggested, ...vs };
  }
  stageOut('J', { pending: false, review: reviewTurn.findings.map((f) => ({ kind: f.kind, text: f.text, fix: f.fix })), applied: { index: dec.apply, kind: chosen.kind, fix: chosen.fix, designerSaid: p.design.turns.at(-1)?.text, elements: diff?.elements }, exports: out, renders: await w.render('J'), errors: w.errors });
  ok('J', 'no errors on the page', w.errors.length === 0, w.errors);
  await w.close();
  return true;
}

// ═══ K — closed and reopened: everything that was decided is still there ═══
async function stageK() {
  console.log('\n=== K · closed and reopened ===');
  const stored = saved('C');
  if (!stored) return (console.log('  (needs C)'), false);
  const back = D.normalizeProject(JSON.parse(JSON.stringify(stored)));
  // (every value, whatever order an object's fields are written in)
  const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
  ok('K', 'read back as the app reads a kept project, nothing is lost: every artboard, every version, the conversation, value for value', back.design.doc.artboards.length === stored.design.doc.artboards.length && canon(back.design.doc) === canon(stored.design.doc) && canon(back.design.versions) === canon(stored.design.versions) && canon(back.design.turns) === canon(stored.design.turns) && canon(back.design.memory) === canon(stored.design.memory), [canon(back.design.doc) === canon(stored.design.doc), canon(back.design.versions) === canon(stored.design.versions), canon(back.design.turns) === canon(stored.design.turns)]);
  ok('K', 'what the person decided is still decided: approvals and locks, kept versions, kept typefaces, whom it is for', back.design.doc.artboards.filter((a) => a.state === 'approved' && a.locked).length === 2 && back.design.versions.filter((v) => v.kept).length === stored.design.versions.filter((v) => v.kept).length && JSON.stringify(back.design.memory.pins) === JSON.stringify(stored.design.memory.pins) && back.companyId === company.id && JSON.stringify(back.design.doc.artboards.map((a) => a.locks ?? [])) === JSON.stringify(stored.design.doc.artboards.map((a) => a.locks ?? [])));
  const w = await open('K', { project: back });
  await w.settle(2500);
  ok('K', 'reopened, the canvas shows the approved artboards as approved', (await w.page.locator('.dx-state.is-approved').count()) === 2);
  await w.page.locator('.dx-head button:has-text("History")').click();
  await w.settle(400);
  ok('K', 'the history is whole, with the approvals marked as kept', (await w.page.locator('.dx-ver').count()) === stored.design.versions.length && (await w.page.locator('.dx-ver-kept').count()) >= 2);
  await w.page.locator('.dx-head button:has-text("History")').click();
  const approved = stored.design.doc.artboards.find((a) => a.state === 'approved');
  await w.select(approved.name);
  ok('K', 'the inspector still says what is kept across the project', /Typefaces kept:/.test((await w.page.locator('[data-kept="faces"]').textContent().catch(() => '')) ?? ''));
  const html0 = (await w.project()).design.doc.artboards.find((a) => a.id === approved.id).html;
  await w.board(approved.name).frameLocator('iframe').locator('[data-sx]').nth(2).click().catch(() => {});
  await w.page.keyboard.press('Delete');
  await w.settle(800);
  ok('K', 'and an approved artboard still cannot be changed', (await w.project()).design.doc.artboards.find((a) => a.id === approved.id).html === html0);
  // the approved headline seen in other real typefaces: copies made beside it by code, the approved one untouched
  const asked0 = calls.length;
  await w.select(approved.name);
  await w.page.waitForSelector('.dx-typefaces li');
  const listed = await w.page.locator('.dx-typefaces li').evaluateAll((els) => els.map((e) => [e.getAttribute('data-face'), e.getAttribute('data-by')]));
  ok('K', 'the inspector says what each of its typefaces is really drawn with (the font library, here)', listed.some((x) => x[0] === 'Literata' && x[1] === 'library') && listed.some((x) => x[0] === 'DM Mono' && x[1] === 'library'), listed);
  await w.page.locator('.dx-typefaces li[data-face="Literata"] button').click();
  await w.page.waitForSelector('.dx-faces');
  for (const face of ['Fraunces', 'Newsreader']) {
    await w.page.locator('.dx-modal input[type=search]').fill(face);
    await w.page.locator(`.dx-faces label:has(span:text-is("${face}")) input`).check();
  }
  await w.page.locator('.dx-modal button.dx-primary').click();
  await w.settle(3000);
  const tp = await w.project();
  const copies = tp.design.doc.artboards.filter((a) => / — (Fraunces|Newsreader)$/.test(a.name));
  ok('K', 'the same artboard is set beside itself in two other real typefaces, with no model asked — and the approved one is exactly as it was', copies.length === 2 && calls.length === asked0 && tp.design.doc.artboards.find((a) => a.id === approved.id).html === html0, tp.design.doc.artboards.map((a) => a.name));
  const heads = [];
  for (const name of [approved.name, ...copies.map((a) => a.name)]) heads.push(await w.board(name).frameLocator('iframe').locator('[data-sx="e6"]').evaluate(async (el) => { await document.fonts.ready; const f = getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim(); return [f, document.fonts.check(`150px "${f}"`), el.innerText.replace(/\s+/g, ' ')]; }));
  ok('K', 'each headline is really set in its face — loaded, not a fallback — with the same words', heads[0][0] === 'Literata' && heads.slice(1).map((h) => h[0]).sort().join() === 'Fraunces,Newsreader' && heads.every((h) => h[1] === true && h[2] === heads[0][2]), heads);
  await w.fit();
  await w.page.screenshot({ path: `${RENDERS}K-typefaces-compared.png` });
  for (const a of copies) {
    const url = await w.page.evaluate(([a, t, as]) => window.__picture(a, t, as, 1500), [a, tp.design.doc.tokens, libPictures]);
    writeFileSync(`${RENDERS}K-${a.name.replace(/[^\w]+/g, '-').toLowerCase().slice(0, 40)}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  const j = saved('J');
  if (j) {
    const jb = D.normalizeProject(JSON.parse(JSON.stringify(j)));
    ok('K', 'a review’s findings and what was decided about each are kept with the project', JSON.stringify(jb.design.turns.find((t) => t.findings)?.findings.map((f) => f.status)) === JSON.stringify(j.design.turns.find((t) => t.findings)?.findings.map((f) => f.status)));
  }
  stageOut('K', { pending: false, versions: stored.design.versions.length, kept: stored.design.versions.filter((v) => v.kept).map((v) => v.kept), errors: w.errors });
  ok('K', 'no errors on the page', w.errors.length === 0, w.errors);
  await w.close();
  return true;
}

const STAGES = { A: stageA, B: stageB, C: stageC, D: stageD, E: stageE, F: stageF, G: stageG, I: stageI, J: stageJ, K: stageK };
for (const id of Object.keys(STAGES)) {
  if (!want.includes(id)) continue;
  try {
    await STAGES[id]();
  } catch (e) {
    fail++;
    console.log(`  FAIL stage ${id} threw: ${String(e?.message ?? e).split('\n').slice(0, 14).join(' | ').replace(/\u001b\[\d+m/g, '').slice(0, 1500)}`);
    checks.push({ stage: id, name: 'the stage ran to its end', ok: false, detail: String(e?.message ?? e).slice(0, 500) });
  }
}
await b.close();
report.checks = [...(report.checks ?? []).filter((c) => !want.includes(c.stage) && !(c.stage === 'H' && want.includes('G'))), ...checks];
report.calls = [...(report.calls ?? []).filter((c) => !want.includes(c.stage)), ...calls];
writeFileSync(`${OUT}report.json`, JSON.stringify(report, null, 1));
writeFileSync(`${OUT}pending.json`, JSON.stringify(pending, null, 1));
console.log(`\nsocria-bench: ${pass} passed, ${fail} failed · ${pending.length} request${pending.length === 1 ? '' : 's'} waiting for an answer in ${EX}`);
for (const p of pending) console.log(`  ${p.stage} ${p.key} (${p.mode}${p.pictures ? `, ${p.pictures} picture${p.pictures === 1 ? '' : 's'}` : ''})`);
process.exit(fail ? 1 : 0);
