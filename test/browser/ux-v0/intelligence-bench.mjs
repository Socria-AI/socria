// test/browser/ux-v0/intelligence-bench.mjs — the design-intelligence benchmark: what each configuration of the engine
// asks the designer, the designer's answers drawn exactly as the canvas draws them, and what was measured.
//
//   node test/browser/ux-v0/intelligence-bench.mjs prepare <run> <config> [briefs…] [--seen <run>/<config>]
//   node test/browser/ux-v0/intelligence-bench.mjs render  <run> <config>
//   node test/browser/ux-v0/intelligence-bench.mjs look    <run> <config>           (prepares the look pass for E)
//   node test/browser/ux-v0/intelligence-bench.mjs apply-look <run> <config>        (applies the looks, renders again)
//   node test/browser/ux-v0/intelligence-bench.mjs report  <run> [configs…]
//   node test/browser/ux-v0/intelligence-bench.mjs habits                           (every rendered design, every run)
//
// CONFIGURATIONS
//   A  the previous engine (commit 0d081f6): its instructions and request, no retrieved knowledge
//   P  this engine's instructions (the causes of bias removed), no retrieved knowledge
//   B  P + design heuristics only (principles, comparisons, the medium)
//   C  P + visual precedents only
//   D  P + heuristics and precedents (and history when named) — no typography candidates
//   E  the whole system: D + typography candidates and recent-use variation, then the contextual look pass
//
// WHO DESIGNS. In this environment Claude cannot be called through the product (no ANTHROPIC_API_KEY): each answer is
// written by a separate Claude session given exactly the instructions (system.txt) and message (user.txt) the product
// would send, with nothing else — so each generation is independent. Rendering and measurement are the product's own
// code: protocol.parseAnswer, apply.applyAnswer, frame.frameDoc in a sandboxed iframe with real fonts, and the frame's
// own measure (lib/ux-v0/design/form.ts reads its counts).
//
// Output: test/.bench/ibench/<run>/<config>/<brief>/ — system.txt, user.txt, meta.json, answer.txt, <artboard>.png,
// metrics.json; and test/.bench/ibench/<run>/report.{json,md}, sheet-<config>.png. (Not test/.tmp: the suite's
// builder clears that folder on every full run. IBENCH_DIR moves it.)

import { build } from 'esbuild';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { ROOT } from './env.mjs';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const parse = (html) => new JSDOM(html).window.document;
const [cmd, run, config, ...rest] = process.argv.slice(2);
const flag = (k) => {
  const i = rest.indexOf(k);
  return i >= 0 ? rest[i + 1] : null;
};
const BENCH = process.env.IBENCH_DIR ?? join(ROOT, 'test', '.bench');
const OUT = join(BENCH, 'ibench', run ?? 'x');
const BRIEFS = JSON.parse(readFileSync(join(ROOT, 'test/browser/ux-v0/intelligence-briefs.json'), 'utf8')).briefs;

const T = await (await import('./bench-bundle.mjs')).bundled('test/helpers/design-under-test.ts');

const BUDGET = {
  B: { precedents: 0, faces: 0, history: 0 },
  C: { heuristics: 0, comparisons: 0, faces: 0, history: 0, media: 0 },
  D: { faces: 0 },
  E: {},
};

/** The previous engine's request builder, bundled from the commit before this work. */
async function baseline() {
  const tree = join(BENCH, 'base-0d081f6');
  if (!existsSync(tree)) execSync(`git worktree add --detach ${tree} 0d081f6`, { cwd: ROOT, stdio: 'ignore' });
  const out = join(BENCH, 'ibench-base.mjs');
  if (!existsSync(out)) await build({ entryPoints: [join(tree, 'lib/ux-v0/design/request.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, tsconfig: join(tree, 'tsconfig.json'), logLevel: 'error', external: ['jsdom'] });
  return import(pathToFileURL(out).href);
}

/** A brief as discovery hands it to the design engine: the project's state, and its first request. */
function bodyOf(b, seen) {
  const st = { ...T.emptyStudio(b.mode, b.prompt) };
  const started = T.startFrom(T.conversationProject(b.mode, b.prompt, { modeBy: 'person', attachments: [] }), st, { systems: [], websiteSystems: [] });
  if (!started.ok || started.kind !== 'project' || !started.project.design) throw new Error(`${b.id}: not a design project`);
  const s = started.project.design;
  return { mode: 'write', words: T.start.firstRequest(s.kind), doc: s.doc, kind: s.kind, format: s.format, memory: s.memory, turns: [], comments: [], assets: [], selection: null, answering: null, system: null, ...(seen ? { seen } : {}) };
}

/** What the previous runs of this configuration were set in and offered (the product's recent-use ledger). */
function seenFrom(dirs) {
  let s = T.seen.emptySeen();
  for (const d of dirs) {
    if (!existsSync(join(d, 'metrics.json'))) continue;
    const m = JSON.parse(readFileSync(join(d, 'metrics.json'), 'utf8'));
    const meta = JSON.parse(readFileSync(join(d, 'meta.json'), 'utf8'));
    s = T.seen.addSeen(s, { faces: m.artboards.flatMap((a) => a.faces.map((f) => f.name)), precedents: meta.told?.precedents?.map((p) => p.id), heuristics: meta.told?.heuristics, idea: m.said });
  }
  return s;
}

async function prepare() {
  const ids = rest.filter((x) => !x.startsWith('--') && x !== flag('--seen'));
  const pick = ids.length ? BRIEFS.filter((b) => ids.includes(b.id)) : BRIEFS.filter((b) => b.id.startsWith('b'));
  const old = config === 'A' ? await baseline() : null;
  const seenRuns = flag('--seen') ? flag('--seen').split(',').map((x) => join(BENCH, 'ibench', x)) : [];
  for (const b of pick) {
    const dir = join(OUT, config, b.id);
    mkdirSync(dir, { recursive: true });
    // the ledger of this configuration's earlier runs of the same brief, as the browser would have kept it
    const seen = config === 'E' && seenRuns.length ? seenFrom(seenRuns.map((r) => join(r, config, b.id))) : undefined;
    const body = bodyOf(b, seen);
    const know = BUDGET[config] ? (x, signs) => T.kdesign.knowledgeFor(x, signs, BUDGET[config]) : undefined;
    const r = old ? old.readDesignRequest(body, () => null) : T.request.readDesignRequest(body, () => null, know);
    if (!r.ok) throw new Error(`${b.id}: ${r.error}`);
    writeFileSync(join(dir, 'system.txt'), r.system);
    writeFileSync(join(dir, 'user.txt'), r.user);
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({ brief: b, config, kind: body.kind, format: body.format, tier: r.tier, effort: r.effort, why: r.reasons, model: r.tier === 'deep' ? 'opus' : 'sonnet', told: r.told ?? null, seen: seen ?? null, chars: { system: r.system.length, user: r.user.length } }, null, 1));
    console.log(`${config}/${b.id}: ${r.tier}/${r.effort} → ${r.tier === 'deep' ? 'opus' : 'sonnet'}; user ${r.user.length} chars${r.told ? `; told ${r.told.precedents.length} precedents, ${r.told.faces.length} faces, ${r.told.heuristics.length} principles` : ''}`);
  }
}

// ── drawing and measuring, exactly as the canvas does ──

let browser = null;
async function page() {
  if (!browser) browser = await require('playwright').chromium.launch();
  const p = await browser.newPage({ viewport: { width: 2200, height: 2600 } });
  return p;
}

async function draw(p, a, tokens) {
  const doc = T.frame.frameDoc(a, tokens, { parse, nonce: 'bench', assets: new Map(), interactive: true });
  await p.setContent(`<!doctype html><html><body style="margin:0;background:#888"><iframe id="f" sandbox="allow-scripts" style="border:0;display:block;width:${a.width}px;height:${a.height}px"></iframe><script>window.__m=[];addEventListener('message',(e)=>window.__m.push(e.data));</script></body></html>`);
  await p.$eval('#f', (f, d) => (f.srcdoc = d), doc);
  const ready = await p
    .waitForFunction(() => window.__m.find((m) => m && m.sx === 'ready' && !m.passive), null, { timeout: 25_000 })
    .then((h) => h.jsonValue())
    .catch(() => null);
  await p.waitForTimeout(500);
  const shot = await (await p.$('#f')).screenshot({ type: 'png' });
  return { ready, shot };
}

/** The picture's difference hash and palette, read in the page (no image library). */
async function pixels(p, png) {
  return p.evaluate(async (src) => {
    const im = new Image();
    im.src = src;
    await im.decode();
    const k = Math.min(1, 320 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * k));
    c.height = Math.max(1, Math.round(im.naturalHeight * k));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return { w: c.width, h: c.height, data: Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data) };
  }, `data:image/png;base64,${png.toString('base64')}`);
}

const ubiquity = (() => {
  const m = new Map();
  for (const f of ['typefaces-a.json', 'typefaces-b.json']) {
    const p = join(ROOT, 'lib/ux-v0/knowledge/data', f);
    if (existsSync(p)) for (const r of JSON.parse(readFileSync(p, 'utf8'))) m.set(r.name.toLowerCase(), { ubiquity: r.ubiquity, tradition: r.tradition[0] });
  }
  return m;
})();

async function renderDir(dir, file = 'answer.txt', suffix = '') {
  const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
  if (!existsSync(join(dir, file))) return null;
  const raw = readFileSync(join(dir, file), 'utf8');
  const base = suffix && existsSync(join(dir, 'doc.json')) ? JSON.parse(readFileSync(join(dir, 'doc.json'), 'utf8')) : { artboards: [], tokens: '' };
  const answer = T.protocol.parseAnswer(raw);
  const applied = T.apply.applyAnswer(base, answer, { parse, format: meta.format });
  writeFileSync(join(dir, `doc${suffix}.json`), JSON.stringify(applied.doc));
  const p = await page();
  const boards = [];
  for (const a of applied.doc.artboards.slice(0, 6)) {
    const { ready, shot } = await draw(p, a, applied.doc.tokens);
    writeFileSync(join(dir, `${a.id}${suffix}.png`), shot);
    const px = await pixels(p, shot);
    const form = T.form.normalizeForm(ready?.form);
    const texts = Array.isArray(ready?.texts) ? ready.texts : [];
    const faces = (form?.faces ?? []).map((f) => ({ ...f, ...(ubiquity.get(f.name.toLowerCase()) ?? { ubiquity: 'unknown', tradition: 'unknown' }) }));
    const measured = T.references.measurePixels(new Uint8ClampedArray(px.data), px.w, px.h);
    boards.push({
      id: a.id,
      name: a.name,
      format: a.format,
      size: [a.width, a.height],
      faces,
      named: T.frame.faceHeads(a, applied.doc.tokens),
      form,
      signs: T.form.developmentSigns(form, texts.length),
      texts: texts.length,
      issues: (ready?.issues ?? []).map((x) => x.kind),
      hash: measured.hash,
      palette: measured.palette.slice(0, 6).map((c) => c.hex ?? c),
      key: measured.key,
      htmlChars: a.html.length,
    });
  }
  await p.close();
  const metrics = { said: answer.say, failed: applied.failed, artboards: boards };
  writeFileSync(join(dir, `metrics${suffix}.json`), JSON.stringify(metrics, null, 1));
  return metrics;
}

async function render() {
  for (const id of readdirSync(join(OUT, config)).sort()) {
    const m = await renderDir(join(OUT, config, id));
    if (m) console.log(`${config}/${id}: ${m.artboards.length} artboard(s); faces ${[...new Set(m.artboards.flatMap((a) => a.faces.map((f) => `${f.name}${f.loaded ? '' : '(!)'}`)))].join(', ')}; signs ${m.artboards.reduce((s, a) => s + a.signs.length, 0)}`);
    else console.log(`${config}/${id}: no answer yet`);
  }
}

/** The look pass: the product's look request (contextual criteria and measured signs) for each rendered first artboard. */
async function look() {
  for (const id of readdirSync(join(OUT, config)).sort()) {
    const dir = join(OUT, config, id);
    if (!existsSync(join(dir, 'metrics.json'))) continue;
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
    const m = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8'));
    const doc = JSON.parse(readFileSync(join(dir, 'doc.json'), 'utf8'));
    const a = m.artboards[0];
    if (!a) continue;
    const body = bodyOf(meta.brief);
    const png = readFileSync(join(dir, `${a.id}.png`));
    const measured = { [a.id]: [T.form.formSaid(a.form)].filter(Boolean) };
    const r = T.request.readDesignRequest({ ...body, mode: 'look', doc, artboards: [a.id], pictures: [`data:image/png;base64,${png.toString('base64')}`], made: m.said || 'the first design', measured, signs: a.signs }, (v) => v, (x, signs) => T.kdesign.knowledgeFor(x, signs));
    if (!r.ok) throw new Error(r.error);
    writeFileSync(join(dir, 'look-system.txt'), r.system);
    writeFileSync(join(dir, 'look-user.txt'), r.user);
    writeFileSync(join(dir, 'look-picture.txt'), `${a.id}.png`);
    console.log(`${config}/${id}: look prepared for ${a.id} (${a.signs.length} signs)`);
  }
}

/** A refinement as the workspace sends it after the creative director's triage: the person's words, and the direction
 *  read from them (DesignWorkspace: "Art direction from SocriaUX's creative director …"), on the design as drawn. */
async function refine() {
  const id = rest.find((x) => !x.startsWith('--'));
  const dir = join(OUT, config, id);
  const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
  const doc = JSON.parse(readFileSync(join(dir, 'doc.json'), 'utf8'));
  const words = flag('--words');
  const direction = flag('--direction-file') ? readFileSync(flag('--direction-file'), 'utf8').trim() : '';
  const designerWords = direction ? `${words}\n\nArt direction from SocriaUX's creative director, read from what the person chose or said (carry it out; it keeps every locked element and every kept face and colour): ${direction}` : words;
  const body = { ...bodyOf(meta.brief), doc, words: designerWords, ...(direction ? { say: words } : {}) };
  const know = BUDGET[config] ? (x, signs) => T.kdesign.knowledgeFor(x, signs, BUDGET[config]) : undefined;
  const r = T.request.readDesignRequest(body, () => null, know);
  if (!r.ok) throw new Error(r.error);
  writeFileSync(join(dir, 'refine-system.txt'), r.system);
  writeFileSync(join(dir, 'refine-user.txt'), r.user);
  console.log(`${config}/${id}: refinement prepared (${r.tier}/${r.effort}; user ${r.user.length} chars)`);
}

async function applyRefine() {
  const id = rest.find((x) => !x.startsWith('--'));
  const dir = join(OUT, config, id);
  const m = await renderDir(dir, 'refine-answer.txt', '-refined');
  console.log(`${config}/${id}: refined — ${m.artboards.length} artboard(s), signs ${m.artboards.reduce((s, a) => s + a.signs.length, 0)}`);
}

async function applyLook() {
  for (const id of readdirSync(join(OUT, config)).sort()) {
    const dir = join(OUT, config, id);
    if (!existsSync(join(dir, 'look-answer.txt'))) continue;
    const m = await renderDir(dir, 'look-answer.txt', '-after');
    console.log(`${config}/${id}: after the look — signs ${m.artboards.reduce((s, a) => s + a.signs.length, 0)}`);
  }
}

// ── the report ──

const hamming = (x, y) => {
  let d = 0;
  for (let i = 0; i < 16; i++) {
    let v = parseInt(x[i], 16) ^ parseInt(y[i], 16);
    while (v) (d += v & 1), (v >>= 1);
  }
  return d;
};
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

function stats(cfgDir, suffix = '') {
  const rows = [];
  for (const id of existsSync(cfgDir) ? readdirSync(cfgDir).sort() : []) {
    const f = join(cfgDir, id, `metrics${suffix}.json`);
    if (!existsSync(f)) continue;
    const m = JSON.parse(readFileSync(f, 'utf8'));
    const a = m.artboards[0];
    if (!a) continue;
    rows.push({ id, a, all: m.artboards });
  }
  // each face as the records describe it now (a record relabelled on later evidence counts as relabelled), not as it
  // was described when the design was drawn
  const faces = rows.flatMap((r) => r.all.flatMap((a) => a.faces)).map((f) => ({ ...f, ...(ubiquity.get(f.name.toLowerCase()) ?? {}) }));
  const names = faces.map((f) => f.name.toLowerCase());
  const counts = names.reduce((o, n) => ((o[n] = (o[n] ?? 0) + 1), o), {});
  const pairs = rows.map((r) => [...new Set(r.a.faces.map((f) => f.name))].sort().join(' + '));
  const dists = [];
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) dists.push(hamming(rows[i].a.hash, rows[j].a.hash));
  const F = (k) => mean(rows.map((r) => r.a.form?.[k] ?? 0));
  return {
    n: rows.length,
    faces: { distinct: new Set(names).size, uses: names.length, ubiquitous: faces.filter((f) => f.ubiquity === 'ubiquitous').length, common: faces.filter((f) => f.ubiquity === 'common').length, notLoaded: faces.filter((f) => !f.loaded).length, top: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8), traditions: new Set(faces.map((f) => f.tradition)).size },
    pairings: { distinct: new Set(pairs).size, list: pairs },
    structure: { meanHashDistance: Math.round(mean(dists) * 10) / 10, minHashDistance: dists.length ? Math.min(...dists) : null },
    form: { blockArea: Math.round(F('blockArea') * 100) / 100, svg: Math.round(F('svg') * 10) / 10, layered: Math.round(F('layered') * 10) / 10, small: Math.round(F('small') * 10) / 10, sizes: Math.round(mean(rows.map((r) => r.a.form?.sizes?.length ?? 0)) * 10) / 10, treatments: Math.round(mean(rows.map((r) => (r.a.form ? r.a.form.patterns + r.a.form.filters + r.a.form.masks + r.a.form.gradients + r.a.form.blends : 0))) * 10) / 10 },
    signs: { mean: Math.round(mean(rows.map((r) => r.a.signs.length)) * 100) / 100, any: rows.filter((r) => r.a.signs.length).length },
    keys: rows.map((r) => r.a.key).reduce((o, k) => ((o[k] = (o[k] ?? 0) + 1), o), {}),
    rows: rows.map((r) => ({ id: r.id, faces: r.a.faces.map((f) => `${f.name}${f.loaded ? '' : ' (fallback!)'}`), signs: r.a.signs, form: r.a.form, key: r.a.key, palette: r.a.palette, hash: r.a.hash })),
  };
}

async function sheet(cfg, suffix = '') {
  const dir = join(OUT, cfg);
  if (!existsSync(dir)) return;
  const cells = [];
  for (const id of readdirSync(dir).sort()) {
    const mf = join(dir, id, `metrics${suffix}.json`);
    if (!existsSync(mf)) continue;
    const m = JSON.parse(readFileSync(mf, 'utf8'));
    const a = m.artboards[0];
    if (!a) continue;
    const png = readFileSync(join(dir, id, `${a.id}${suffix}.png`)).toString('base64');
    cells.push(`<figure><img src="data:image/png;base64,${png}"><figcaption><b>${id}</b> ${a.faces.map((f) => f.name).join(' · ') || '—'}</figcaption></figure>`);
  }
  if (!cells.length) return;
  const p = await page();
  await p.setViewportSize({ width: 1800, height: 1200 });
  await p.setContent(`<!doctype html><html><body style="margin:0;padding:24px;background:#ddd;font:13px/1.3 sans-serif"><h1 style="font:600 20px sans-serif;margin:0 0 16px">Configuration ${cfg}${suffix ? ' (after the look)' : ''}</h1><div style="display:grid;grid-template-columns:repeat(5,1fr);gap:18px;align-items:start">${cells.join('')}</div><style>figure{margin:0}img{width:100%;height:auto;display:block;background:#fff;box-shadow:0 1px 3px #0003}figcaption{margin-top:6px}</style></body></html>`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: join(OUT, `sheet-${cfg}${suffix}.png`), fullPage: true });
  await p.close();
}

async function report() {
  const cfgs = [config, ...rest].filter(Boolean);
  const out = {};
  const lines = [`# Design-intelligence benchmark: run ${run}`, '', 'Answers written by independent Claude sessions given exactly the product\'s instructions and message for each configuration (Claude cannot be called through the product here); drawn and measured by the product\'s own code with real fonts.', ''];
  for (const c of cfgs) {
    for (const suffix of ['', '-after']) {
      const s = stats(join(OUT, c), suffix);
      if (!s.n) continue;
      const key = `${c}${suffix}`;
      out[key] = s;
      await sheet(c, suffix);
      lines.push(`## ${key} — ${s.n} designs`, '', `- faces: ${s.faces.distinct} distinct in ${s.faces.uses} uses; ${s.faces.ubiquitous} uses of ubiquitous faces, ${s.faces.common} of common; ${s.faces.traditions} traditions; ${s.faces.notLoaded} drawn in a fallback`, `- most used: ${s.faces.top.map(([n, k]) => `${n} ×${k}`).join(', ')}`, `- pairings: ${s.pairings.distinct} distinct of ${s.n}`, `- structure: mean dHash distance ${s.structure.meanHashDistance} (min ${s.structure.minHashDistance})`, `- form (means): plain-rectangle cover ${s.form.blockArea}, SVG forms ${s.form.svg}, text over form ${s.form.layered}, small elements ${s.form.small}, type sizes ${s.form.sizes}, treatments ${s.form.treatments}`, `- development signs: mean ${s.signs.mean}; designs with any ${s.signs.any}/${s.n}`, `- light/dark key: ${Object.entries(s.keys).map(([k, v]) => `${k} ${v}`).join(', ')}`, '');
    }
  }
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(out, null, 1));
  writeFileSync(join(OUT, 'report.md'), lines.join('\n'));
  console.log(lines.join('\n'));
}

try {
/** The designer's own habits, from every design rendered in every run: the faces it drew, how often each was drawn
 *  without having been offered for that brief, and how many designs set words in a monospace. A face drawn unoffered in
 *  a large share of designs is a default, not a choice: the evidence for a record's ubiquity (and its [c] mark). */
function habits() {
  const root = join(BENCH, 'ibench');
  const mono = /mono|courier|cutive|special elite|vt323/i;
  const drawn = new Map();
  const unoffered = new Map();
  const runs = [];
  const answers = new Set();
  let designs = 0;
  const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
  for (const r of readdirSync(root).sort().filter((x) => isDir(join(root, x)))) {
    for (const c of readdirSync(join(root, r)).sort()) {
      const dir = join(root, r, c);
      if (!isDir(dir) || existsSync(join(dir, 'meta.json'))) continue;
      let n = 0;
      let monos = 0;
      for (const b of readdirSync(dir)) {
        const m = join(dir, b, 'metrics.json');
        if (!existsSync(m) || !existsSync(join(dir, b, 'meta.json'))) continue;
        // a run may reuse another run's answer for a shared brief: the same design counts once
        const answer = existsSync(join(dir, b, 'answer.txt')) ? readFileSync(join(dir, b, 'answer.txt'), 'utf8') : `${r}/${c}/${b}`;
        if (answers.has(answer)) continue;
        answers.add(answer);
        const metrics = JSON.parse(readFileSync(m, 'utf8'));
        const meta = JSON.parse(readFileSync(join(dir, b, 'meta.json'), 'utf8'));
        const told = new Set((meta.told?.faces ?? []).map((f) => (typeof f === 'string' ? f : f.name)));
        const faces = [...new Set(metrics.artboards.flatMap((a) => a.faces.filter((f) => f.loaded).map((f) => f.name)))];
        n++;
        if (faces.some((f) => mono.test(f))) monos++;
        for (const f of faces) {
          drawn.set(f, (drawn.get(f) ?? 0) + 1);
          if (!told.has(f)) unoffered.set(f, (unoffered.get(f) ?? 0) + 1);
        }
      }
      if (n) runs.push(`${r}/${c} ${monos}/${n}`), (designs += n);
    }
  }
  const rows = [...drawn].sort((a, b) => b[1] - a[1]).slice(0, 20);
  const lines = [
    `# The designer's habits — ${designs} rendered designs`,
    '',
    `Designs setting words in a monospace, by run: ${runs.join(', ')}.`,
    '',
    '| face | designs | drawn without being offered | share of all designs | the records say |',
    '|---|---|---|---|---|',
    ...rows.map(([f, k]) => `| ${f} | ${k} | ${unoffered.get(f) ?? 0} | ${Math.round(((unoffered.get(f) ?? 0) / designs) * 100)}% | ${ubiquity.get(f.toLowerCase())?.ubiquity ?? 'not in the library'} |`),
    '',
    'A face drawn unoffered in at least a tenth of the designs is a default rather than a choice: its record should say so (ubiquity "ubiquitous", the evidence as its first caution), which marks it [c] in the library list.',
  ];
  writeFileSync(join(root, 'habits.md'), lines.join('\n'));
  console.log(lines.join('\n'));
}

  if (cmd === 'prepare') await prepare();
  else if (cmd === 'render') await render();
  else if (cmd === 'look') await look();
  else if (cmd === 'apply-look') await applyLook();
  else if (cmd === 'refine') await refine();
  else if (cmd === 'apply-refine') await applyRefine();
  else if (cmd === 'report') await report();
  else if (cmd === 'habits') habits();
  else console.log('prepare | render | look | apply-look | refine | apply-refine | report | habits');
} finally {
  if (browser) await browser.close();
}
