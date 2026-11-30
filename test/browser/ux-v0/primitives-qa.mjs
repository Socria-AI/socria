// test/browser/ux-v0/primitives-qa.mjs — the discovery primitives in a real browser: drawn from validated data, operated
// by keyboard and pointer as a person would, each reporting the decision the spatial brief records.
//
//   node test/browser/ux-v0/primitives-qa.mjs        (writes test/.bench/primitives-qa.png)
import { build } from 'esbuild';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './env.mjs';

const require = createRequire(import.meta.url);
const out = join(ROOT, 'test', '.bench', 'primitives-harness');
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(ROOT, 'test/browser/ux-v0/primitives-harness/entry.tsx')], bundle: true, format: 'esm', platform: 'browser', outdir: out, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.png': 'dataurl' }, logLevel: 'error' });
let pass = 0;
let fail = 0;
const ok = (name, cond, info) => (cond ? (pass++, console.log(`ok   ${name}`)) : (fail++, console.log(`FAIL ${name} ${info === undefined ? '' : JSON.stringify(info)}`)));
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const css = ['components/ux-v0/studio/spatial-brief.css'].map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n');
// the works' pictures come from the collections in the product; here a one-pixel stand-in, so nothing leaves the machine
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await page.route('https://images.example.test/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: pixel }));
await page.route('http://primitives.test/**', async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script type="module" src="/entry.js"></script></body></html>` });
  if (u.pathname === '/entry.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(join(out, 'entry.js')) });
  return route.fulfill({ status: 404, body: '' });
});
await page.goto('http://primitives.test/');
await page.waitForSelector('[data-q="motifs"]');
ok('every primitive was accepted by the product’s normalizers', (await page.evaluate(() => window.__MISSING__)) === 0);

// bubbles: two qualities picked, then committed
const multi = page.locator('[data-q="multi"]');
await multi.getByRole('button', { name: 'Warm' }).click();
await multi.getByRole('button', { name: 'Handmade' }).click();
await multi.locator('.sbx-commit').click();
ok('several qualities picked from bubbles are reported together', JSON.stringify(await page.evaluate(() => window.__ANSWERS__.multi)) === '[0,2]', await page.evaluate(() => window.__ANSWERS__.multi));

// slider: moved by keyboard, then committed
const range = page.locator('[data-q="slider"] input[type=range]');
await range.focus();
for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
await page.locator('[data-q="slider"] .sbx-commit').click();
ok('the slider, moved by keyboard, reports its setting', (await page.evaluate(() => window.__ANSWERS__.slider)) === 60, await page.evaluate(() => window.__ANSWERS__.slider));
ok('…and says what it means in words for a screen reader', /towards rich and layered/.test((await range.getAttribute('aria-valuetext')) ?? ''));

// swatches: two approved exactly
const sw = page.locator('[data-q="swatches"]');
await sw.getByRole('button', { name: /Moss #1f3d2b/ }).click();
await sw.getByRole('button', { name: /Rust #c4572a/ }).click();
await sw.locator('.sbx-commit').click();
const swa = await page.evaluate(() => window.__ANSWERS__.swatches);
ok('approved colours are reported as exact values', Array.isArray(swa) && swa.map((c) => c.hex).sort().join() === '#1f3d2b,#c4572a', swa);

// references: one liked for its composition
const refs = page.locator('[data-q="refs"]');
await refs.getByRole('group', { name: /What you like in A chart of the coast/ }).getByRole('button', { name: /composition/i }).click();
await refs.locator('.sbx-commit').click();
const ra = await page.evaluate(() => window.__ANSWERS__.refs);
ok('a liked work is reported with what was liked in it', Array.isArray(ra) && ra[0]?.index === 0 && ra[0]?.aspects.includes('composition'), ra);
ok('…and its collection record opens in a new tab, never inline', (await refs.locator('a.sbx-ref-img').first().getAttribute('target')) === '_blank');

// studies and motifs: drawn from their data, picked
const studies = page.locator('[data-q="studies"]');
ok('composition studies are drawn as boxes on the sheet', (await studies.locator('svg rect, svg [data-role], svg g').count()) > 0 || (await studies.locator('[style*="left"]').count()) > 0);
await studies.getByRole('button').nth(1).click();
ok('a study picked is reported', (await page.evaluate(() => window.__ANSWERS__.studies)) === 1, await page.evaluate(() => window.__ANSWERS__.studies));
const motifs = page.locator('[data-q="motifs"]');
ok('motifs are drawn as previews', (await motifs.locator('svg').count()) >= 2);
await motifs.getByRole('button').first().click();
ok('a motif picked is reported', (await page.evaluate(() => window.__ANSWERS__.motifs)) === 0);

ok('no script errors on the page', errors.length === 0, errors);
await page.screenshot({ path: join(ROOT, 'test', '.bench', 'primitives-qa.png'), fullPage: true });
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
