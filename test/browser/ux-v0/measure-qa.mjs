// test/browser/ux-v0/measure-qa.mjs — what is measured on an artboard, in a real browser.
//
// The facts a look or a review is told (components/ux-v0/design/runtime.ts browserBench.measure) are measured here on
// artboards made to have exactly one thing wrong, and on the same artboards put right. A measurement that says
// nothing about a real fault lets it through unseen; one that speaks of a fault that is not there sends the designer
// to fix what is fine. Both are checked.
//
//   UXV0_OUT=<dir> node test/browser/ux-v0/measure-qa.mjs
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { chromium, S, ROOT } from './env.mjs';
import { buildHarness } from './design-harness/build.mjs';

const OUT = `${S}measure-qa/`;
const BUNDLE = `${OUT}bundle/`;
mkdirSync(OUT, { recursive: true });
await buildHarness(ROOT, BUNDLE);
let pass = 0;
let fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok  ', n)) : (fail++, console.log('  FAIL', n, String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 700))));

const b = await chromium.launch();
const ORIGIN = 'http://localhost:4992';
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/entry.css"><script>window.__HARNESS__=${JSON.stringify({ signedIn: false })}</script></head><body><div id="root"></div><script type="module" src="/entry.js"></script></body></html>` });
  if (u.pathname === '/entry.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(`${BUNDLE}entry.js`) });
  if (u.pathname === '/entry.css') return route.fulfill({ status: 200, contentType: 'text/css', body: existsSync(`${BUNDLE}entry.css`) ? readFileSync(`${BUNDLE}entry.css`) : '' });
  return route.fulfill({ status: 404, body: '' });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
await page.goto(`${ORIGIN}/`);
await page.waitForSelector('.dx', { timeout: 30000 });

const board = (id, html, o = {}) => ({ id, name: id, format: o.format ?? 'instagram-square', width: o.width ?? 1080, height: o.height ?? 1080, medium: o.medium ?? 'social', html, x: 0, y: 0 });
const facts = async (a) => (await page.evaluate(([doc, ids]) => window.__facts(doc, ids), [{ artboards: [a], tokens: '' }, [a.id]]))[a.id] ?? [];
const sx = (html) => html; // (ids are written by hand below: data-sx="eN")

console.log('\n=== words that run past the edge of the artboard ===');
// a box that fits the artboard, holding a line too long for it: the box is inside, the words are not
const long = (size) => board('past', `<style>.sx-root{background:#f1bdb2;font-family:'Anton',sans-serif}.box{position:absolute;left:64px;top:40px;width:952px}.h{margin:0;font-size:${size}px;line-height:.9;white-space:nowrap;color:#1b2db3}</style><div class="box" data-sx="e1"><h1 class="h" data-sx="e2">The machines work for us.</h1></div>`);
let f = await facts(long(200));
ok('a line too long for its box, cut at the artboard’s edge, is measured — with by how much', f.some((x) => /words run past the edge of the artboard by \d+ px and are cut there, in data-sx="e2"/.test(x)), f);
f = await facts(long(72));
ok('the same line set to fit is not spoken of', !f.some((x) => /run past|outside|cut off/.test(x)), f);
f = await facts(board('wrap', `<style>.sx-root{background:#fff;font-family:'Inter',sans-serif}.box{position:absolute;left:64px;top:40px;width:952px}.h{margin:0;font-size:120px;line-height:1}</style><div class="box" data-sx="e1"><h1 class="h" data-sx="e2">The machines work for us, not the other way around.</h1></div>`));
ok('a long line that wraps inside its box is not spoken of', !f.some((x) => /run past|outside|cut off/.test(x)), f);

console.log('\n=== the measurements that were there before still hold ===');
f = await facts(board('outside', `<style>.sx-root{background:#fff;font-family:'Inter',sans-serif}.p{position:absolute;left:900px;top:1040px;width:400px;font-size:40px}</style><p class="p" data-sx="e1">Off the sheet</p>`));
ok('a box placed past the edge is words outside the artboard', f.some((x) => /words outside the artboard in data-sx="e1"/.test(x)), f);
f = await facts(board('cut', `<style>.sx-root{background:#fff;font-family:'Inter',sans-serif}.p{position:absolute;left:60px;top:60px;width:300px;height:60px;overflow:hidden;font-size:40px;line-height:1.2}</style><p class="p" data-sx="e1">A sentence much longer than the little box it was given to live in</p>`));
ok('words clipped by their own box are words cut off', f.some((x) => /words cut off in data-sx="e1"/.test(x)), f);
f = await facts(board('faint', `<style>.sx-root{background:#ffffff;font-family:'Inter',sans-serif}.p{position:absolute;left:60px;top:60px;font-size:28px;color:#b9b9b9}</style><p class="p" data-sx="e1">Hard to read on white</p>`));
ok('faint words are low contrast, measured on the picture', f.some((x) => /low contrast, measured: “Hard to read on white”/.test(x)), f);

console.log('\n=== a page is opened as a phone opens it; an app screen is not ===');
const fixed = `<style>.sx-root{background:#fff;font-family:'Inter',sans-serif}.wrap{width:1200px;margin:0 auto;padding:60px 0}.h{font-size:64px;margin:0}</style><div class="wrap" data-sx="e1"><h1 class="h" data-sx="e2">A page with a fixed width</h1><p data-sx="e3">It does not change for a narrow screen.</p></div>`;
f = await facts(board('page', fixed, { format: 'web-page', width: 1440, height: 2400, medium: 'web' }));
ok('a web page that stays 1200 px wide on a phone is said to scroll sideways there', f.some((x) => /on a phone, measured: opened 390 px wide, the page is \d+ px wide, so it scrolls sideways/.test(x)), f);
f = await facts(board('screen', fixed, { format: 'desktop-screen', width: 1440, height: 900, medium: 'web' }));
ok('the same markup as a desktop app screen is not asked to be a phone', !f.some((x) => /on a phone/.test(x)), f);
const fluid = `<style>.sx-root{background:#fff;font-family:'Inter',sans-serif}.wrap{max-width:1200px;margin:0 auto;padding:60px 24px}.h{font-size:64px;margin:0}@media (max-width:720px){.h{font-size:36px}}</style><div class="wrap" data-sx="e1"><h1 class="h" data-sx="e2">A page that changes</h1><p data-sx="e3">It fits a narrow screen.</p></div>`;
f = await facts(board('fluid', fluid, { format: 'web-page', width: 1440, height: 2400, medium: 'web' }));
ok('a web page written to change for a phone is not spoken of', !f.some((x) => /on a phone/.test(x)), f);

console.log('\n=== an artboard that moves is drawn, and measured, at rest ===');
// its words start off the sheet and unseen, and arrive: at its first instant there is nothing to see or to measure
const moving = (color) => ({ ...board('moves', `<style>.sx-root{background:#ffffff;font-family:'Inter',sans-serif}.h{position:absolute;left:80px;top:400px;margin:0;font-size:120px;font-weight:800;color:${color};opacity:0;transform:translateX(-2400px);animation:in 1s .5s cubic-bezier(.2,.7,.2,1) forwards}@keyframes in{to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){.h{animation:none;opacity:1;transform:none}}</style><h1 class="h" data-sx="e1">Arrived.</h1>`), seconds: 3 });
const dark = async (a) => page.evaluate(async ([a]) => { const url = await window.__picture(a, '', [], 540); const img = new Image(); await new Promise((res) => { img.onload = res; img.src = url; }); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; }, [a]);
const seen = await dark(moving('#111111'));
ok('a still of it shows what it looks like when everything has arrived — not the empty sheet it starts as', seen > 2000, seen);
f = await facts(moving('#111111'));
ok('it is measured there too: words that start off the sheet and arrive are not “outside the artboard”', !f.some((x) => /outside the artboard|run past/.test(x)), f);
f = await facts(moving('#c4c4c4'));
ok('…and words that are unseen at its first instant are still measured for contrast, as they rest', f.some((x) => /low contrast, measured: “Arrived\.”/.test(x)), f);

console.log('\n=== more than four artboards are all measured ===');
const many = Array.from({ length: 7 }, (_, i) => ({ ...long(i === 5 ? 200 : 72), id: `m${i}`, name: `m${i}` }));
const all = await page.evaluate(([doc, ids]) => window.__facts(doc, ids), [{ artboards: many, tokens: '' }, many.map((a) => a.id)]);
ok('the sixth of seven artboards, the only one with a fault, is the one found', Object.keys(all).join() === 'm5' && /run past the edge/.test(all.m5[0]), all);
ok('no errors on the page', errors.length === 0, errors);
void sx;
await b.close();
console.log(`\nmeasure-qa: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
