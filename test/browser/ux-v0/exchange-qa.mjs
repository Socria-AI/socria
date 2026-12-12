// test/browser/ux-v0/exchange-qa.mjs — Import, Export and Hand off, in a real browser, through the real workspace.
//
// The workspace is opened on a design made here (three artboards, tokens, a picture, a drawing, parts it repeats), and
// everything is done the way a person would do it — the "Import / Export" menu, the panel's own controls, files
// chosen and dropped — and checked in what comes out:
//   export     every format downloaded and opened: pictures decoded by the browser at the size asked, SVG loaded as
//              an image, PDFs read by pdf.js, ZIPs unpacked, JSON parsed, fonts loaded as faces; an element alone
//   import     many files at once, each previewed before anything changes (a JPEG and WebP the browser made, a
//              transparent PNG, an SVG with a script in it, a two-page PDF, a font, a site in a ZIP with a path that
//              climbs out of it, tokens, a brief, a program and a damaged picture refused), then brought in and found
//              in the project as the browser keeps it; a file dropped anywhere on the workspace
//   tokens     exported as W3C JSON, edited, brought back with one change ticked of two
//   handoff    the package for Claude Code, Codex and any agent: its files, checksums, previews that decode, the
//              prompt on the clipboard, a file downloaded on its own
//   returning  a page the agent changed, compared pixel by pixel with its artboard, refused until replacing is
//              ticked, then the next version — the old one kept; a project bundle reopened as a project of its own
// Nothing is answered by a model: no request is made to one.
//
//   node test/run.mjs exchange && node test/browser/ux-v0/exchange-qa.mjs     (files in $UXV0_OUT/exchange-qa/)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, S, ROOT } from './env.mjs';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const { JSDOM } = require('jsdom');
const parse = (h) => new JSDOM(h).window.document;
const T = await import(pathToFileURL(join(ROOT, 'test/.tmp/design-under-test.mjs')).href);
const { getDocumentProxy } = await import('unpdf');
const OUT = `${S}exchange-qa/`;
mkdirSync(OUT, { recursive: true });
const BUNDLE = `${OUT}bundle/`;
await build({ entryPoints: [join(ROOT, 'test/browser/ux-v0/design-harness/entry.tsx')], bundle: true, format: 'esm', platform: 'browser', outdir: BUNDLE, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.png': 'dataurl' }, logLevel: 'error' });

let pass = 0;
let fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok  ', n)) : (fail++, console.log('  FAIL', n, String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 700))));
const section = (s) => console.log(`\n=== ${s} ===`);

// ── fixtures, as real bytes ──
function crc32(b) {
  let c = 0xffffffff;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function png(w, h, alpha, px) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, c]);
  };
  const ch = alpha ? 4 : 3;
  const raw = Buffer.alloc((w * ch + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y).slice(0, ch), y * (w * ch + 1) + 1 + x * ch);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function pdf(pages, title) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`];
  pages.forEach((text, i) => {
    const stream = `BT /F1 28 Tf 30 120 Td (${text}) Tj ET 0.85 0.31 0.19 rg 30 30 240 40 re f`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${3 + pages.length * 2} 0 R >> >> >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objs.push(`<< /Title (${title}) >>`);
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}
const TTF = readFileSync(join(ROOT, 'node_modules/katex/dist/fonts/KaTeX_Main-Bold.ttf'));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const zipOf = async (files) => {
  const z = new JSZip();
  for (const [p, d] of files) z.file(p, d);
  return z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

// ── the design: a poster, a story and a web page, in one campaign ──
const D = T.doc;
const PHOTO = png(64, 48, false, (x, y) => [20 + x * 3, 40 + y * 3, 90]);
const card = (t) => `<div class="card"><h3 class="card-title">${t}</h3><p class="card-body">Sailings for ${t}.</p></div>`;
const POSTER = `<style>.sx-root{background:var(--paper);color:var(--ink)} .headline{position:absolute;left:80px;top:120px;margin:0;width:700px;font:800 96px/1 Georgia,serif;color:var(--ink)} .mark{position:absolute;right:80px;top:120px} .photo{position:absolute;left:80px;top:420px;width:640px;height:480px;object-fit:cover} .cards{position:absolute;left:80px;top:960px;display:flex;gap:var(--space-m)} .card{width:260px;padding:16px;background:#fff} .card-title{margin:0 0 6px;font:600 26px/1.2 'KaTeX_Main',Georgia,serif} .card-body{margin:0;font-size:18px}</style><h1 class="headline">Cross the water</h1><svg class="mark" viewBox="0 0 100 100" width="160" height="160"><circle cx="50" cy="50" r="44" fill="#d94f30"/><path d="M20 60 Q50 30 80 60" stroke="#1b2a3a" stroke-width="8" fill="none"/></svg><img class="photo" src="asset:imgPHOTO" alt="The harbour at dusk"><div class="cards">${card('Hourly')}${card('Night')}${card('Islands')}</div>`;
const STORY = `<style>.sx-root{background:var(--ink);color:var(--paper)} .big{position:absolute;left:72px;top:300px;margin:0;font:400 140px/0.9 Georgia,serif} .cta{position:absolute;left:72px;top:1500px;margin:0;padding:24px 40px;border-radius:999px;background:var(--accent);color:#fff;font-size:40px;transition:transform .2s ease} .cta:hover{transform:scale(1.04)}</style><h2 class="big">Every hour</h2><p class="cta" data-go="abPOSTER">Book now</p>`;
const HOME = `<style>body{margin:0;background:var(--paper);color:var(--ink);font-family:Georgia,serif} .wrap{padding:64px} .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-m)} @media (max-width: 720px){ .grid{grid-template-columns:1fr} }</style><main class="wrap"><h1>Ferries, every hour</h1><div class="grid">${card('North')}${card('South')}${card('East')}</div></main>`;
const TOKENS = ':root { --ink: #1b2a3a; --paper: #f2ede4; --accent: #d94f30; --space-m: 24px; }';
let state = D.emptyState('campaign', 'ig-portrait', 'In their words: “A campaign for a harbour ferry: a poster, a story and its web page.”');
state = { ...state, memory: { ...state.memory, decisions: ['Keep the serif headline'], rejected: ['A neon palette'] }, assets: [{ id: 'imgPHOTO', name: 'Harbour', src: `data:image/png;base64,${PHOTO.toString('base64')}`, width: 64, height: 48 }] };
const board = (id, name, format, width, height, medium, html, x) => D.normalizeArtboard({ id, name, format, width, height, medium, html: T.elements.prepareFragment(html, parse), x, y: 0 });
state = D.commit(state, { tokens: TOKENS, artboards: [board('abPOSTER', 'Poster', 'ig-portrait', 1080, 1350, 'screen', POSTER, 0), board('abSTORY', 'Story', 'story', 1080, 1920, 'screen', STORY, 1200), board('abHOME', 'Home', 'web-page', 1440, 900, 'web', HOME, 2400)] }, 'First design', 'model', 1000);

// ── the page ──
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
const ORIGIN = 'http://localhost:4997';
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
const html = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/entry.css"><script>window.__HARNESS__=${JSON.stringify({ name: 'Ferry campaign', design: state }).replace(/</g, '\\u003c')}</script></head><body><div id="root"></div><script type="module" src="/entry.js"></script></body></html>`;
const asked = [];
await ctx.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html', body: html });
  if (u.pathname === '/entry.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(`${BUNDLE}entry.js`) });
  if (u.pathname === '/entry.css') return route.fulfill({ status: 200, contentType: 'text/css', body: existsSync(`${BUNDLE}entry.css`) ? readFileSync(`${BUNDLE}entry.css`) : '' });
  if (u.pathname.startsWith('/api/')) {
    asked.push(u.pathname);
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  }
  return route.fulfill({ status: 404, body: '' });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|favicon|404|standardFontDataUrl|fetchStandardFontData/.test(m.text()) && errors.push(`console: ${m.text().slice(0, 200)}`));
const settle = (ms = 400) => page.waitForTimeout(ms);
const stateOf = async () => {
  await settle(800);
  return page.evaluate(() => new Promise((res) => { const r = indexedDB.open('socria-ux-v0'); r.onsuccess = () => { const g = r.result.transaction('projects', 'readonly').objectStore('projects').get(window.__PROJECT_ID__); g.onsuccess = () => res(g.result?.design ?? null); }; }));
};
await page.goto(ORIGIN + '/');
await page.waitForSelector('.dx-board', { timeout: 30000 });
await settle(1500);

// in the browser: decode a picture, load an SVG, load a font
const decode = (buf, type) =>
  page.evaluate(
    async ([b64, type]) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      try {
        const bmp = await createImageBitmap(new Blob([bytes], { type }));
        return [bmp.width, bmp.height];
      } catch (e) {
        return String(e);
      }
    },
    [Buffer.from(buf).toString('base64'), type]
  );
const loadSvg = (text) =>
  page.evaluate(async (t) => {
    const url = URL.createObjectURL(new Blob([t], { type: 'image/svg+xml' }));
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    } catch (e) {
      return String(e);
    }
  }, text);
const loadFont = (buf) =>
  page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    try {
      const f = await new FontFace('qa-check', bytes.buffer).load();
      return f.status;
    } catch (e) {
      return String(e);
    }
  }, Buffer.from(buf).toString('base64'));
const pdfPages = async (buf) => (await getDocumentProxy(new Uint8Array(buf))).numPages;
const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

// ── the one way in ──
section('one entry point');
const menuBtn = page.locator('.dx-head button:text-is("Import / Export")');
ok('the top bar has “Import / Export”', (await menuBtn.count()) === 1);
await menuBtn.click();
await settle(200);
const items = await page.locator('.dx-menu[aria-label="Import, export and hand off"] button b').allTextContents();
ok('its menu: Import, Export, Hand off, then the quick exports', items[0] === 'Import…' && items[1] === 'Export…' && items[2] === 'Hand off to a coding agent…' && items.includes('Export PDF') && items.includes('PNG files (ZIP)'), items);
await page.locator('.dx-menu button:has(b:text-is("Export…"))').click();
await settle(300);
ok('Export… opens the panel on its Export tab', (await page.locator('.dx-drawer.is-wide [role=tab][aria-selected=true]').textContent()) === 'Export');
ok('the Tools menu does not list it a second time', !(await page.locator('.dx-menu[aria-label="Tools"]').count()));

// ── export ──
section('export: every format, opened');
const visible = (sel) => page.locator(`${sel}:visible`);
const scope = async (label) => {
  await page.locator(`.dx-ex-scope label:has(span:text-is("${label}")) input`).check();
  await settle(150);
};
const allBoards = async () => {
  const d = page.locator('.dx-ex-pane:visible details.dx-ex-boards');
  if (!(await d.getAttribute('open'))) await d.locator('summary').click();
  for (const c of await d.locator('input[type=checkbox]').all()) if (!(await c.isChecked())) await c.check();
};
const exportAs = async (name, before) => {
  await page.locator(`.dx-ex-format:visible:has(b:text-is("${name}")) input`).check();
  await settle(100);
  if (before) await before();
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), visible('.dx-ex-foot .dx-primary').first().click()]);
  const file = `${OUT}${d.suggestedFilename()}`;
  await d.saveAs(file);
  await settle(200);
  return { file, name: d.suggestedFilename(), bytes: readFileSync(file) };
};
await scope('Artboards');
// the selected artboard is the first: Poster
let r = await exportAs('PNG', async () => page.locator('.dx-ex-settings select').selectOption('2'));
ok('PNG: the poster at 2×, 2160 × 2700', r.name === 'poster.png' && pngSize(r.bytes).join() === '2160,2700', [r.name, pngSize(r.bytes)]);
ok('…and the browser decodes it', (await decode(r.bytes, 'image/png')).join?.() === '2160,2700');
r = await exportAs('PNG', async () => {
  await page.locator('.dx-ex-settings select').selectOption('1');
  await page.locator('.dx-ex-settings label:has(span:text-is("Transparent ground")) input').check();
});
ok('PNG with a transparent ground: RGBA (colour type 6) at 1×', r.bytes[25] === 6 && pngSize(r.bytes).join() === '1080,1350', [r.bytes[25], pngSize(r.bytes)]);
r = await exportAs('JPEG', async () => page.locator('.dx-ex-settings input[type=range]').fill('70'));
ok('JPEG: a JPEG the browser decodes at its size', r.bytes[0] === 0xff && r.bytes[1] === 0xd8 && (await decode(r.bytes, 'image/jpeg')).join?.() === '1080,1350', await decode(r.bytes, 'image/jpeg'));
const jpegAt70 = r.bytes.length;
r = await exportAs('JPEG', async () => page.locator('.dx-ex-settings input[type=range]').fill('100'));
ok('…its quality setting changes the file (70 smaller than 100)', jpegAt70 < r.bytes.length, [jpegAt70, r.bytes.length]);
r = await exportAs('WebP');
ok('WebP: RIFF/WEBP, decoded at its size', r.bytes.subarray(0, 4).toString() === 'RIFF' && r.bytes.subarray(8, 12).toString() === 'WEBP' && (await decode(r.bytes, 'image/webp')).join?.() === '1080,1350', [r.bytes.subarray(0, 12).toString(), await decode(r.bytes, 'image/webp')]);
r = await exportAs('SVG');
const svgText = r.bytes.toString();
ok('SVG: an SVG with the words in it as text', /^<svg[\s>]/.test(svgText.trim()) && svgText.includes('Cross the water'), svgText.slice(0, 200));
ok('…that loads as a picture', (await loadSvg(svgText)).join?.() === '1080,1350', await loadSvg(svgText));
r = await exportAs('HTML page');
const pageDoc = parse(r.bytes.toString());
ok('HTML page: the poster as a page, the picture inside it, no script', pageDoc.querySelector('.headline')?.textContent === 'Cross the water' && /^data:image\/png/.test(pageDoc.querySelector('img.photo')?.getAttribute('src') ?? '') && !pageDoc.querySelector('script'));
await allBoards();
r = await exportAs('PNGs in one ZIP');
let z = await JSZip.loadAsync(r.bytes);
let names = Object.keys(z.files).filter((n) => !z.files[n].dir);
ok('PNGs in one ZIP: one per artboard, numbered', names.length === 3 && names.every((n) => /^\d+-.*\.png$/.test(n)), names);
ok('…each decodes (at 2×)', (await decode(await z.file(names[2]).async('nodebuffer'), 'image/png')).join?.() === '2880,1800', await decode(await z.file(names[2]).async('nodebuffer'), 'image/png'));
r = await exportAs('PDF');
ok('PDF: pdf.js reads it, a page per artboard', (await pdfPages(r.bytes)) === 3);
r = await exportAs('Print PDF');
ok('Print PDF: a sheet per artboard', (await pdfPages(r.bytes)) === 3);
r = await exportAs('Click-through HTML');
const walk = parse(r.bytes.toString());
const slides = [...walk.querySelectorAll('section iframe')].map((f) => parse(f.getAttribute('srcdoc') ?? '').body.textContent);
ok('Click-through HTML: every artboard in one file, a slide each', slides.length === 3 && ['Cross the water', 'Every hour', 'Ferries, every hour'].every((t) => slides.some((x) => x.includes(t))), slides.length);
r = await exportAs('Developer handoff');
z = await JSZip.loadAsync(r.bytes);
names = Object.keys(z.files);
ok('Developer handoff: README, tokens, a page and spec per artboard', names.includes('README.md') && names.some((n) => n.startsWith('tokens/')) && names.filter((n) => /^spec\/.*\.md$/.test(n)).length === 3, names);
r = await exportAs('SVG assets');
z = await JSZip.loadAsync(r.bytes);
names = Object.keys(z.files).filter((n) => n.endsWith('.svg'));
const drawing = names.length ? await z.file(names[0]).async('string') : '';
ok('SVG assets: the drawing on the poster as its own file', /<circle/.test(drawing) && !/<script|onload/i.test(drawing), names);
ok('…a vector editor’s SVG: it loads as a picture', Array.isArray(await loadSvg(drawing)));
await scope('The project');
r = await exportAs('Tokens (CSS)');
ok('Tokens (CSS): the :root tokens', r.bytes.toString().includes('--accent: #d94f30'));
r = await exportAs('Tokens (W3C JSON)');
const dtcg = JSON.parse(r.bytes.toString());
const flatTokens = (o, out = []) => (o && typeof o === 'object' ? ('$value' in o ? (out.push(o), out) : (Object.values(o).forEach((v) => flatTokens(v, out)), out)) : out);
ok('Tokens (W3C JSON): every token with $value and $type', flatTokens(dtcg).length === 4 && flatTokens(dtcg).every((t) => t.$type), flatTokens(dtcg));
const TOKENS_JSON = r.bytes.toString();
r = await exportAs('Design system');
const ds = JSON.parse(r.bytes.toString());
ok('Design system: versioned, its colours exact', ds.format === 'palette.design-system' && ds.version === 1 && JSON.stringify(ds.colours).includes('#1b2a3a'), Object.keys(ds));
r = await exportAs('Components');
z = await JSZip.loadAsync(r.bytes);
const comps = JSON.parse(await z.file('components.json').async('string'));
ok('Components: the card the design repeats, in a JSON Palette reads back', comps.format === 'palette.components' && comps.components.length >= 1 && comps.components.some((c) => /card/.test(c.html)), comps.components?.map((c) => c.name));
const COMPONENTS_JSON = await z.file('components.json').async('nodebuffer');
await page.locator('.dx-ex-format:visible:has(b:text-is("Fonts")) input').check();
await visible('.dx-ex-foot .dx-primary').first().click();
await settle(500);
ok('Fonts, with none of the project’s own: says so instead of a download', /holds no font files/.test((await visible('.dx-ex-pane .dx-ex-err').first().textContent()) ?? ''));
// an element alone
await page.locator('.dx-drawer-head button').click();
await page.frameLocator('.dx-board:has(.dx-label-name:text-is("Poster")) iframe').locator('.headline').click();
await settle(600);
const headBox = await page.frameLocator('.dx-board:has(.dx-label-name:text-is("Poster")) iframe').locator('.headline').evaluate((e) => [e.offsetWidth, e.offsetHeight]);
await menuBtn.click();
await page.locator('.dx-menu button:has(b:text-is("Export…"))').click();
await settle(300);
ok('with an element selected, “The selected element” is offered and chosen', await page.locator('.dx-ex-scope label:has(span:text-is("The selected element")) input').isChecked());
r = await exportAs('PNG', async () => page.locator('.dx-ex-settings select').selectOption('2'));
const [ew, eh] = pngSize(r.bytes);
ok('the element as PNG: cut to its box, at 2×', Math.abs(ew - headBox[0] * 2) <= 4 && Math.abs(eh - headBox[1] * 2) <= 4 && ew < 2160, [ew, eh, headBox]);
r = await exportAs('SVG');
ok('the element as SVG: its box as the viewBox', new RegExp(`width="${Math.round(headBox[0])}"`).test(r.bytes.toString().slice(0, 400)), r.bytes.toString().slice(0, 300));
r = await exportAs('HTML page');
const elDoc = parse(r.bytes.toString());
ok('the element as HTML: only it, with its styles', elDoc.querySelector('.headline') && !elDoc.querySelector('.cards') && !elDoc.querySelector('img.photo'));

// ── import: many files at once ──
section('import: previewed, then brought in');
const made = await page.evaluate(async () => {
  const c = document.createElement('canvas');
  c.width = 90;
  c.height = 60;
  const g = c.getContext('2d');
  g.fillStyle = '#2a6f97';
  g.fillRect(0, 0, 90, 60);
  g.fillStyle = '#f4d35e';
  g.fillRect(20, 15, 40, 30);
  const bytes = async (type) => [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, type, 0.9))).arrayBuffer())];
  return { jpeg: await bytes('image/jpeg'), webp: await bytes('image/webp') };
});
const SHAPE = png(120, 80, true, (x, y) => ((x - 60) ** 2 + (y - 40) ** 2 < 900 ? [217, 79, 48, 255] : [0, 0, 0, 0]));
const SVG_EVIL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100" onload="alert(1)"><script>alert(2)</script><rect x="10" y="10" width="180" height="80" rx="16" fill="#1b2a3a"/><text x="30" y="62" fill="#f2ede4" font-size="28">Tide</text></svg>';
const SITE = await zipOf([
  ['site/index.html', '<!doctype html><html><head><title>Old timetable</title><link rel="stylesheet" href="css/site.css"><script>document.body.innerHTML="x"</script></head><body><header class="top"><h1>Timetable</h1><a href="https://example.com/book">Book</a></header><img src="img/bg.png" alt="Sea"><p onclick="steal()">Daily sailings.</p></body></html>'],
  ['site/css/site.css', 'body{margin:0;font-family:Georgia,serif;background:#eef} .top{padding:40px;background:url(https://tracker.example/p.gif)} h1{color:#1b2a3a}'],
  ['site/img/bg.png', png(40, 20, false, () => [100, 150, 200])],
]);
// a path that climbs out of the archive, added by hand (JSZip keeps the raw name)
const evilZip = await JSZip.loadAsync(SITE);
evilZip.file('../../outside.txt', 'escape');
const SITE_ZIP = await evilZip.generateAsync({ type: 'nodebuffer' });
const tokensIn = JSON.parse(TOKENS_JSON);
const setTok = (o, name, v) => {
  for (const t of flatTokens(o)) if (t.$extensions?.['com.socriaux']?.cssVariable === name || t.$extensions?.['com.palette']?.cssVariable === name) t.$value = v;
};
setTok(tokensIn, '--accent', '#c0392b');
setTok(tokensIn, '--space-m', '32px');
const files = [
  { name: 'shape.png', mimeType: 'image/png', buffer: SHAPE },
  { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(made.jpeg) },
  { name: 'photo.webp', mimeType: 'image/webp', buffer: Buffer.from(made.webp) },
  { name: 'tide.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG_EVIL) },
  { name: 'brochure.pdf', mimeType: 'application/pdf', buffer: pdf(['Ferry brochure', 'Page two'], 'Ferry brochure') },
  { name: 'KaTeX_Main-Bold.ttf', mimeType: 'font/ttf', buffer: TTF },
  { name: 'site.zip', mimeType: 'application/zip', buffer: SITE_ZIP },
  { name: 'tokens.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(tokensIn)) },
  { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Notes\nThe sea is always on the left.') },
  { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ\x90\x00 program') },
  { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) },
];
await page.locator('.dx-drawer-head button').click();
await menuBtn.click();
await page.locator('.dx-menu button:has(b:text-is("Import…"))').click();
await settle(300);
await page.locator('.dx-ex-drop input[type=file]').setInputFiles(files);
await page.waitForFunction(() => document.querySelectorAll('.dx-ex-item').length >= 12 && !document.querySelector('.dx-ex-progress'), null, { timeout: 120000 });
await settle(500);
const row = (name) => page.locator(`.dx-ex-item:has(.dx-ex-what b:text-is("${name}"))`);
const rowText = async (name) => (await row(name).textContent()) ?? '';
ok('every file is listed (the ZIP opened into its page, stylesheet and picture)', (await page.locator('.dx-ex-item').count()) === 13, await page.locator('.dx-ex-what b').allTextContents());
ok('the PNG: its size, that it is transparent, a preview', /120 × 80 px, transparent/.test(await rowText('shape.png')) && /^data:image\/png/.test((await row('shape.png').locator('.dx-ex-thumb img').getAttribute('src')) ?? ''));
ok('the JPEG and the WebP: their sizes, opaque', /90 × 60 px, opaque/.test(await rowText('photo.jpg')) && /90 × 60 px/.test(await rowText('photo.webp')), [await rowText('photo.jpg'), await rowText('photo.webp')]);
ok('the previews are pictures the browser can show', await page.evaluate(() => [...document.querySelectorAll('.dx-ex-thumb img')].every((i) => i.complete && i.naturalWidth > 0)));
await row('tide.svg').locator('details.dx-ex-notes summary').click();
ok('the SVG: made safe before anything (its script and handler removed), an editable drawing', /Made safe: removed/.test(await rowText('tide.svg')) && (await row('tide.svg').locator('select').inputValue()) === 'vector-artboard', await rowText('tide.svg'));
ok('the PDF: its pages counted, the first drawn as its preview', /2 pages — Ferry brochure/.test(await rowText('brochure.pdf')) && /^data:image\/png/.test((await row('brochure.pdf').locator('.dx-ex-thumb img').getAttribute('src')) ?? ''));
ok('the font: set in itself, family and weight read from the file', (await row('KaTeX_Main-Bold.ttf').locator('input').first().inputValue()) === 'KaTeX_Main' && (await row('KaTeX_Main-Bold.ttf').locator('select').nth(1).inputValue()) === '700');
await page.waitForFunction(() => [...document.querySelectorAll('.dx-ex-thumb span')].some((s) => s.style.fontFamily.includes('pl-preview')), null, { timeout: 10000 }).catch(() => null);
ok('…its sample drawn in the font itself', await page.evaluate(() => [...document.querySelectorAll('.dx-ex-thumb span')].some((s) => s.style.fontFamily.includes('pl-preview'))));
const pageRow = row('index.html');
await pageRow.locator('details.dx-ex-notes summary').click();
const pageNotes = await pageRow.textContent();
ok('the web page: drawn as a preview, its script and handler and remote addresses removed, said', /^blob:/.test((await pageRow.locator('.dx-ex-thumb img').getAttribute('src')) ?? '') && /script/i.test(pageNotes) && /remote|address/i.test(pageNotes), pageNotes);
ok('…its stylesheet and picture are its dependencies', /Used by index\.html/.test(await rowText('site.css')) && /Used by index\.html/.test(await rowText('bg.png')), [await rowText('site.css'), await rowText('bg.png')]);
ok('the path climbing out of the archive is left out, said where it is seen', /Left out of site\.zip: \.\.\/\.\.\/outside\.txt/.test((await page.locator('.dx-ex-warn').allTextContents()).join(' ')), await page.locator('.dx-ex-warn').allTextContents());
ok('the tokens: the two changes listed, with before and after', (await row('tokens.json').locator('tbody tr').count()) === 2 && /#d94f30/.test(await rowText('tokens.json')) && /#c0392b/.test(await rowText('tokens.json')));
await row('tokens.json').locator('tr:has(code:text-is("--space-m")) input').uncheck();
ok('the program is refused', /program|not brought in|dangerous|cannot be imported/i.test(await row('setup.exe').locator('.dx-ex-err').textContent()), await rowText('setup.exe'));
ok('the damaged picture is refused, saying why', /damaged|size/i.test(await row('broken.png').locator('.dx-ex-err').textContent()));
await page.screenshot({ path: `${OUT}import-previews.png` });
const before = await stateOf();
ok('nothing has changed yet', before.doc.artboards.length === 3 && before.assets.length === 1 && !(before.fonts ?? []).length);
await page.locator('.dx-ex-foot button:has-text("Bring in")').click();
await page.waitForSelector('.dx-ex-result', { timeout: 60000 });
const after = await stateOf();
const added = after.doc.artboards.filter((a) => !before.doc.artboards.some((x) => x.id === a.id));
ok('brought in: artboards for the PNG, JPEG, WebP, the drawing, two PDF pages and the page', added.length === 7, added.map((a) => `${a.name} ${a.width}×${a.height}`));
ok('…each picture at its own size', added.some((a) => a.width === 120 && a.height === 80) && added.some((a) => a.width === 90 && a.height === 60));
const vec = added.find((a) => /<svg/.test(a.html) && /Tide/.test(a.html));
ok('the drawing is editable markup on its artboard, with no script or handler', vec && !/<script|onload|alert/i.test(vec.html), vec?.html.slice(0, 300));
const web = added.find((a) => /Timetable/.test(a.html));
ok('the page: no script, no handler, nothing fetched from elsewhere, links inert; its picture is the project’s', web && !/<script|onclick|tracker\.example|\shref=/i.test(web.html) && /asset:/.test(web.html) && /data-href="https:\/\/example\.com\/book"/.test(web.html), web?.html.slice(0, 400));
ok('the pictures are kept in this browser (upload:)', after.assets.filter((a) => a.src.startsWith('upload:')).length >= 5, after.assets.map((a) => a.src.slice(0, 12)));
ok('the font is the project’s, with its licence and checksum', after.fonts?.length === 1 && after.fonts[0].family === 'KaTeX_Main' && after.fonts[0].weight === 700 && /^[0-9a-f]{64}$/.test(after.fonts[0].sha256), after.fonts);
ok('the ticked token changed; the unticked one did not', /--accent:\s*#c0392b/.test(after.doc.tokens) && /--space-m:\s*24px/.test(after.doc.tokens), after.doc.tokens);
ok('the brief has the notes', /always on the left/.test(after.memory.brief));
ok('one version for the whole import, and it is in the history', after.versions.length === before.versions.length + 1 && after.exchange?.at(-1)?.dir === 'import', [before.versions.length, after.versions.length, after.exchange]);
ok('the new artboards are on the canvas', (await page.locator('.dx-board').count()) === 10);
// the project's font goes out again
await page.locator('.dx-ex-tabs button:text-is("Export")').click();
await scope('The project');
r = await exportAs('Fonts');
z = await JSZip.loadAsync(r.bytes);
const fontFile = Object.keys(z.files).find((n) => n.endsWith('.ttf'));
const fontBytes = fontFile ? await z.file(fontFile).async('nodebuffer') : Buffer.alloc(0);
ok('Fonts: the file as it came in, byte for byte, with fonts.json', fontBytes.equals(TTF) && JSON.parse(await z.file('fonts.json').async('string')).fonts?.length === 1);
ok('…and it loads as a face', (await loadFont(fontBytes)) === 'loaded');

// ── a file dropped anywhere ──
section('a file dropped on the workspace');
await page.locator('.dx-drawer-head button').click();
await settle(200);
await page.evaluate(() => {
  const dt = new DataTransfer();
  dt.items.add(new File(['Bring the timetable up front.'], 'more-notes.md', { type: 'text/markdown' }));
  document.querySelector('.dx').dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: dt }));
  window.__dt = dt;
});
await page.waitForSelector('.dx-dropping', { timeout: 5000 });
ok('dragging files over the workspace says where they go', /Drop to import/.test(await page.locator('.dx-dropping').textContent()));
await page.evaluate(() => document.querySelector('.dx-dropping').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt })));
await page.waitForSelector('.dx-ex-item', { timeout: 20000 });
ok('dropped: the panel opens on Import with the file read', (await page.locator('.dx-drawer [role=tab][aria-selected=true]').textContent()) === 'Import' && (await page.locator('.dx-ex-what b:text-is("more-notes.md")').count()) === 1);
await page.locator('.dx-ex-foot button:text-is("Clear")').click();

// ── the hand off ──
section('hand off to a coding agent');
await page.locator('.dx-ex-tabs button:text-is("Hand off")').click();
await settle(200);
ok('the panel says nothing leaves this computer', /nothing leaves this computer/.test(await visible('.dx-ex-pane .dx-tool-lede').first().textContent()));
const makePackage = async (agent) => {
  await page.locator(`.dx-ex-agents label:has(b:text-is("${agent}")) input`).check();
  await visible('.dx-ex-foot .dx-primary').first().click();
  await page.waitForSelector('.dx-ex-made', { timeout: 180000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.dx-ex-made button:text-is("Download the package")').click()]);
  const file = `${OUT}${d.suggestedFilename()}`;
  await d.saveAs(file);
  const zip = await JSZip.loadAsync(readFileSync(file));
  return { zip, name: d.suggestedFilename(), paths: Object.keys(zip.files).filter((n) => !zip.files[n].dir) };
};
await page.locator('.dx-ex-note textarea').fill('It goes into our existing Next.js site under /ferries.');
const claude = await makePackage('Claude Code');
const need = ['PALETTE_HANDOFF.md', 'CREATIVE_BRIEF.md', 'DESIGN_SYSTEM.json', 'COMPONENTS.md', 'RESPONSIVE_SPEC.md', 'INTERACTIONS.md', 'project-manifest.json', 'PROMPT.md', 'CLAUDE.md'];
const boardsNow = (await stateOf()).doc.artboards.length;
ok('Claude Code: every file it needs, a preview per artboard', need.every((p) => claude.paths.includes(p)) && claude.paths.some((p) => p.startsWith('ASSETS/')) && claude.paths.some((p) => p.startsWith('FONTS/')) && claude.paths.filter((p) => p.startsWith('PREVIEWS/')).length === boardsNow, need.filter((p) => !claude.paths.includes(p)).concat(String(claude.paths.filter((p) => p.startsWith('PREVIEWS/')).length), String(boardsNow)));
ok('…no AGENTS.md, and no empty file', !claude.paths.includes('AGENTS.md') && (await Promise.all(claude.paths.map(async (p) => (await claude.zip.file(p).async('nodebuffer')).length))).every((n) => n > 0));
const manifest = JSON.parse(await claude.zip.file('project-manifest.json').async('string'));
const sums = await Promise.all(Object.entries(manifest.files ?? {}).map(async ([path, sum]) => sha(await claude.zip.file(path).async('nodebuffer')) === sum));
ok('the manifest lists every other file with its checksum, and they match', manifest.format === 'palette.handoff' && sums.length === claude.paths.length - 1 && sums.every(Boolean), [manifest.format, sums.length, claude.paths.length]);
const guide = await claude.zip.file('PALETTE_HANDOFF.md').async('string');
ok('PALETTE_HANDOFF.md: the exact colours, what must not change, the note in the person’s words', guide.includes('#1b2a3a') && guide.includes('#c0392b') && /must not change/i.test(guide) && guide.includes('/ferries'));
const preview = await claude.zip.file(claude.paths.find((p) => p.startsWith('PREVIEWS/'))).async('nodebuffer');
ok('a preview decodes', Array.isArray(await decode(preview, 'image/png')));
const src = await claude.zip.file('SOURCE/poster/index.html')?.async('string');
ok('each page’s source says which artboard it is', /<html[^>]*data-palette-artboard="abPOSTER"/.test(src ?? ''), src?.slice(0, 200));
ok('the font file is in FONTS/', claude.paths.some((p) => /^FONTS\/.*\.ttf$/.test(p)));
await page.locator('.dx-ex-made button:has-text("Copy the prompt")').click();
await settle(300);
const clip = await page.evaluate(() => navigator.clipboard.readText());
const promptFile = await claude.zip.file('PROMPT.md').async('string');
ok('Copy the prompt: the prompt on the clipboard is PROMPT.md', clip.trim() === promptFile.trim() && clip.length > 100, [clip.length, promptFile.length, clip.slice(0, 80), promptFile.slice(0, 80)]);
ok('the command to start it is shown', /claude "\$\(cat PROMPT\.md\)"/.test(await page.locator('.dx-ex-steps').textContent()));
const [one] = await Promise.all([page.waitForEvent('download'), page.locator('.dx-ex-files button:text-is("PALETTE_HANDOFF.md")').click()]);
await one.saveAs(`${OUT}one-PALETTE_HANDOFF.md`);
ok('a file on its own downloads as it is in the package', readFileSync(`${OUT}one-PALETTE_HANDOFF.md`, 'utf8') === guide);
await page.screenshot({ path: `${OUT}handoff.png` });
const codex = await makePackage('OpenAI Codex');
ok('Codex: AGENTS.md, no CLAUDE.md, its command', codex.paths.includes('AGENTS.md') && !codex.paths.includes('CLAUDE.md') && /codex "\$\(cat PROMPT\.md\)"/.test(await page.locator('.dx-ex-steps').textContent()));
const generic = await makePackage('Another coding agent');
ok('any other agent: neither start file, the prompt to paste', !generic.paths.includes('AGENTS.md') && !generic.paths.includes('CLAUDE.md') && generic.paths.includes('PROMPT.md') && /paste the prompt/.test(await page.locator('.dx-ex-steps').textContent()));
const handed = await stateOf();
ok('each handoff is in the history, with where it was for', (handed.exchange ?? []).filter((e) => e.dir === 'handoff').map((e) => e.to).join() === 'claude-code,codex,generic', handed.exchange);

// ── work coming back ──
section('work coming back from the agent');
const returned = await zipOf([
  ['returned/poster/index.html', src.replace('Cross the water', 'Cross the river')],
  ['returned/poster/styles.css', (await claude.zip.file('SOURCE/poster/styles.css').async('string')).replace('font:800 96px/1 Georgia', 'font:800 80px/1 Georgia')],
  ['returned/poster.png', await claude.zip.file('PREVIEWS/poster.png').async('nodebuffer')],
  ['PALETTE_RETURN.md', '# Built\nThe poster, in Next.js. The headline is smaller on purpose.'],
]);
await page.locator('.dx-ex-tabs button:text-is("Import")').click();
await page.locator('.dx-ex-drop input[type=file]').setInputFiles([{ name: 'built.zip', mimeType: 'application/zip', buffer: returned }]);
await page.waitForFunction(() => document.querySelectorAll('.dx-ex-item').length === 4 && !document.querySelector('.dx-ex-progress'), null, { timeout: 60000 });
const back = row('index.html');
ok('its stylesheet is read in with it', /Used by .*index\.html/.test(await rowText('styles.css')) && !(await row('styles.css').locator('select').count()));
ok('the returned page is matched to its artboard', /Coming back: it is marked as the artboard “Poster”/.test(await back.textContent()));
await back.locator('details.dx-ex-notes summary').click().catch(() => null);
ok('…its links to the package’s tokens, fonts and pictures are the project’s own: nothing said missing', !/not in this import/.test(await back.textContent()), await back.textContent());
ok('…kept beside the original unless chosen otherwise', (await back.locator('select').inputValue()) === 'return-beside');
ok('the agent’s report is shown', /smaller on purpose/.test(await rowText('PALETTE_RETURN.md')));
await back.locator('button:has-text("Compare with")').click();
await back.locator('.dx-ex-compare').waitFor({ timeout: 60000 });
const differs = await back.locator('.dx-ex-compare b').first().textContent();
const pct = Number(/([\d.]+)%/.exec(differs)?.[1] ?? NaN);
ok('compared pixel by pixel: how much differs, said — the headline only, not the whole page', pct > 0.5 && pct < 25, differs);
await back.locator('.dx-qual:text-is("Differences")').click();
ok('…and where, as a picture', /^data:image\/png/.test((await back.locator('.dx-ex-stack img').nth(1).getAttribute('src')) ?? ''));
await page.screenshot({ path: `${OUT}compare.png` });
const shot = row('poster.png');
await shot.locator('button:has-text("Compare with")').click();
await shot.locator('.dx-ex-compare').waitFor({ timeout: 60000 });
const shotSaid = await shot.locator('.dx-ex-compare b').first().textContent();
ok('the screenshot of the design itself compares as (nearly) the same', /The same as the design|^[0-4](\.\d)?% of/.test(shotSaid), shotSaid);
await shot.locator('select').selectOption('');
await back.locator('select').selectOption('return-replace');
ok('replacing is refused until it is ticked', await page.locator('.dx-ex-foot button:has-text("Bring in")').isDisabled());
await back.locator('.dx-ex-approve input').check();
ok('…ticked, it can be brought in', await page.locator('.dx-ex-foot button:has-text("Bring in")').isEnabled());
const preReturn = await stateOf();
await page.locator('.dx-ex-foot button:has-text("Bring in")').click();
await page.waitForSelector('.dx-ex-result', { timeout: 60000 });
const post = await stateOf();
const poster = post.doc.artboards.find((a) => a.id === 'abPOSTER');
ok('the poster is now the returned implementation', /Cross the river/.test(poster.html));
ok('…the design before it kept as the previous version', post.versions.length === preReturn.versions.length + 1 && /Cross the water/.test(JSON.stringify(post.versions.at(-2))), post.versions.length);
ok('…said in the history as work that came back', post.exchange.at(-1).dir === 'return');
ok('no request was made to a model', !asked.some((p) => p === '/api/ux-v0/design'), asked);

// ── a whole project, out and back ──
section('the project bundle, out and back');
await page.locator('.dx-ex-tabs button:text-is("Export")').click();
await scope('The project');
r = await exportAs('Palette project');
z = await JSZip.loadAsync(r.bytes);
const pm = JSON.parse(await z.file('palette-project.json').async('string'));
ok('a .palette file: versioned manifest, the state, assets, fonts and previews', r.name.endsWith('.palette') && pm.format === 'palette.project' && pm.version === 1 && z.file('design/state.json') && Object.keys(z.files).some((n) => n.startsWith('fonts/')) && Object.keys(z.files).some((n) => n.startsWith('previews/')), Object.keys(z.files).slice(0, 20));
await page.locator('.dx-ex-tabs button:text-is("Import")').click();
await page.locator('.dx-ex-drop input[type=file]').setInputFiles([
  { name: r.name, mimeType: 'application/zip', buffer: r.bytes },
  { name: 'components.json', mimeType: 'application/json', buffer: COMPONENTS_JSON },
]);
await page.waitForFunction(() => document.querySelectorAll('.dx-ex-item').length === 2 && !document.querySelector('.dx-ex-progress'), null, { timeout: 60000 });
const bundleRow = row(r.name);
ok('the bundle is compared with this project, artboard by artboard', /the same/.test(await bundleRow.textContent()) && (await bundleRow.locator('.dx-ex-bundle li').count()) === post.doc.artboards.length);
ok('the components file becomes a component sheet', (await row('components.json').locator('select').inputValue()) === 'components');
await bundleRow.locator('select').selectOption('project');
await row('components.json').locator('select').selectOption('');
await page.locator('.dx-ex-foot button:has-text("Bring in")').click();
await page.waitForFunction(() => !!window.__OPENED_BUNDLE__, null, { timeout: 60000 });
const opened = await page.evaluate(() => window.__OPENED_BUNDLE__);
ok('opened as a project of its own: every artboard, the tokens, the fonts, the pictures', opened.state.doc.artboards.length === post.doc.artboards.length && opened.state.doc.tokens === post.doc.tokens && opened.state.fonts?.length === 1 && opened.state.assets.length === post.assets.length, [opened.state.doc.artboards.length, post.doc.artboards.length, opened.state.assets.length, post.assets.length]);
ok('…its typography and words exactly as they were', opened.state.doc.artboards.every((a) => a.html === post.doc.artboards.find((x) => x.id === a.id)?.html));
ok('…and its history', opened.state.versions.length === post.versions.length);
const tampered = await JSZip.loadAsync(r.bytes);
tampered.file('design/state.json', (await tampered.file('design/state.json').async('string')).replace('Cross the river', 'Cross the sea'));
await page.locator('.dx-ex-drop input[type=file]').setInputFiles([{ name: 'tampered.palette', mimeType: 'application/zip', buffer: await tampered.generateAsync({ type: 'nodebuffer' }) }]);
await page.waitForFunction(() => document.querySelectorAll('.dx-ex-item').length === 1 && !document.querySelector('.dx-ex-progress'), null, { timeout: 60000 });
ok('a bundle whose state does not match its checksum is refused', /checksum|changed|damaged/i.test(await row('tampered.palette').locator('.dx-ex-err').textContent()));

// ── the history ──
const hist = page.locator('.dx-ex-history');
await hist.locator('summary').click();
const histText = (await hist.textContent()) ?? '';
ok('the history lists imports, exports, handoffs and returns', ['Imported', 'Exported', 'Handed off', 'Came back'].every((w) => histText.includes(w)) && (await hist.locator('li').count()) >= 10, histText.slice(0, 300));
await page.screenshot({ path: `${OUT}history.png` });

ok('no error on the page', !errors.length, errors);
await b.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
