// test/browser/ux-v0/systems-qa.mjs — the design-system manager, in a real browser, with Socria's own stylesheet.
//
// The real component (design-harness, page 'systems') with a system imported from app/globals.css by the product's
// importer. Checked: what the system's own values show (lib/ux-v0/dsi/audit.ts) is listed where the system is
// managed; a product's system is made within it and says what is its own; an experiment is branched and comes back
// only as a draft; guidelines are asked for from a published version. No model is involved anywhere here.
//
//   UXV0_OUT=<dir> node test/browser/ux-v0/systems-qa.mjs
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, S, ROOT } from './env.mjs';
import { buildHarness } from './design-harness/build.mjs';
import { buildOnly } from '../../helpers/build.mjs';

const OUT = `${S}systems-qa/`;
const BUNDLE = `${OUT}bundle/`;
mkdirSync(OUT, { recursive: true });
await buildOnly(['dsi-under-test']);
await buildHarness(ROOT, BUNDLE);
const D = await import(pathToFileURL(join(ROOT, 'test/.tmp/dsi-under-test.mjs')).href);

let pass = 0;
let fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok  ', n)) : (fail++, console.log('  FAIL', n, String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 600))));

// Socria's stylesheet, as the import wizard would keep it: a draft, then published
const imported = D.importCss([{ name: 'globals.css', text: readFileSync(join(ROOT, 'app/globals.css'), 'utf8') }], { ref: 'app/globals.css', now: 1 });
const content = D.analyzeBrand(imported.content);
content.identity = { name: 'Socria', description: 'Socria exists to build artificial intelligence for one purpose: human enhancement.' };
const NOW = Date.UTC(2026, 10, 28, 9);
const imp = { id: 'im_css', kind: 'css', ref: 'app/globals.css', at: NOW, files: ['globals.css'], counts: { tokens: Object.keys(content.tokens).length, assets: 0, components: 0, rules: content.intelligence.length }, notes: imported.notes.slice(0, 20), issues: imported.issues.length };
let rec = D.newRecord(content, { now: NOW, id: 'dsys_socria_qa', source: { kind: 'css', ref: 'app/globals.css' }, importRecord: imp });
rec = D.publish(rec, { confirm: true, now: NOW + 1 }).record;
const measured = D.auditSystem(rec.draft);

const b = await chromium.launch();
const ORIGIN = 'http://localhost:4991';
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
const cfg = { page: 'systems', systemId: rec.id };
await ctx.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/entry.css"><script>window.__HARNESS__=${JSON.stringify(cfg)}</script></head><body><div id="root"></div><script type="module" src="/entry.js"></script></body></html>` });
  if (u.pathname === '/blank') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>blank</title>' });
  if (u.pathname === '/entry.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(`${BUNDLE}entry.js`) });
  if (u.pathname === '/entry.css') return route.fulfill({ status: 200, contentType: 'text/css', body: existsSync(`${BUNDLE}entry.css`) ? readFileSync(`${BUNDLE}entry.css`) : '' });
  if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  return route.fulfill({ status: 404, body: '' });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text()) && errors.push(`console: ${m.text().slice(0, 200)}`));
// the app asks in place, never in a browser box: any box that opens is a fault (dismissed, and counted)
const boxes = [];
page.on('dialog', async (d) => {
  boxes.push(`${d.type()}: ${d.message().slice(0, 120)}`);
  await d.dismiss();
});
await page.goto(`${ORIGIN}/blank`);
await page.evaluate((value) => new Promise((res, rej) => { const q = indexedDB.open('socria-ux-v0-systems', 1); q.onupgradeneeded = () => q.result.createObjectStore('systems', { keyPath: 'id' }); q.onsuccess = () => { const t = q.result.transaction('systems', 'readwrite'); t.objectStore('systems').put(value); t.oncomplete = () => res(true); t.onerror = () => rej(t.error); }; q.onerror = () => rej(q.error); }), JSON.parse(JSON.stringify(rec)));
await page.goto(`${ORIGIN}/`);
await page.waitForSelector('.ds-overview', { timeout: 30000 });
const stored = () => page.evaluate(() => new Promise((res) => { const q = indexedDB.open('socria-ux-v0-systems', 1); q.onsuccess = () => { const g = q.result.transaction('systems', 'readonly').objectStore('systems').getAll(); g.onsuccess = () => res(g.result); }; }));

console.log('\n=== what the system’s own values show ===');
const card = page.locator('section[aria-label="What its own values show"]');
ok('the overview lists what the values show, as the audit measured it', (await card.count()) === 1 && (await card.locator('li').count()) === Math.min(12, measured.length), [await card.locator('li').count(), measured.length]);
const said = (await card.textContent()) ?? '';
ok('the findings are the measured ones: the moss under several names, the two steps of its scale', /#354620 is written out under five names \(moss, moss\.600, moss\.700, accent, accent\.700\)/.test(said) && /moss\.600 and moss\.700 are the same colour/.test(said), said.slice(0, 500));
ok('it says it is a reading, not a judgement, and that nothing is changed', /not a judgement of the identity\. Nothing is changed\./.test(said));
ok('where it came from is on the page', /from css/.test((await page.locator('.ds-sys-status').textContent()) ?? ''), await page.locator('.ds-sys-status').textContent());
await page.screenshot({ path: `${OUT}1-overview.png`, fullPage: true });

console.log('\n=== a product’s system within it ===');
await page.locator('.ds-actions button:text-is("Make a product system")').click();
ok('naming it is asked in place, in the page, with the field ready to type in', (await page.locator('form.ds-confirm input[name="name"]').count()) === 1 && (await page.evaluate(() => document.activeElement?.getAttribute('name'))) === 'name');
await page.locator('form.ds-confirm input[name="name"]').fill('Logos');
await page.locator('form.ds-confirm button[type="submit"]').click();
await page.waitForSelector('section[aria-label="Family"]', { timeout: 15000 });
const fam = (await page.locator('section[aria-label="Family"]').textContent()) ?? '';
ok('a product’s system is made within Socria, and says whose the rest is', /Product system made from\s*Socria v1\. Nothing is changed yet: it is Socria as it was\./.test(fam.replace(/\s+/g, ' ')), fam);
ok('it opens as the product’s own system', (await page.locator('.ds-sys-name').inputValue()) === 'Logos');
let all = await stored();
const child = all.find((r) => r.name === 'Logos');
ok('it is kept with what it was made from: Socria, at version 1', !!child && D.family.parentageOf(child)?.id === rec.id && D.family.parentageOf(child)?.version === 1 && D.family.ownChanges(child).length === 0, child && D.family.parentageOf(child));
// one thing of its own: its moss, changed in the Tokens tab
await page.locator('.ds-tabs button:text-is("Tokens")').click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}2-tokens.png` });
// (a value is edited where it is: typed, and kept when the field is left)
const edit = async (path, value) => {
  const input = page.locator(`input[aria-label="Value of ${path}"]`);
  await input.scrollIntoViewIfNeeded();
  await input.fill(value);
  await input.blur();
  await page.waitForTimeout(700);
};
await edit('moss.tone', '#4a6a2a');
all = await stored();
const child2 = all.find((r) => r.name === 'Logos');
const own = D.family.ownChanges(child2);
ok('changed in the Tokens tab, one thing is the product’s own and the rest stays the company’s', own.length === 1 && /moss\.tone/.test(own[0].summary) && D.publishedContent(all.find((r) => r.id === rec.id)).tokens['moss.tone'].value !== '#4a6a2a', own.map((c) => c.summary));
await page.locator('.ds-tabs button:text-is("Overview")').click();
await page.waitForTimeout(400);
ok('the overview says so in words', /1 thing is its own; the rest is Socria’s\./.test(((await page.locator('section[aria-label="Family"]').textContent()) ?? '').replace(/\s+/g, ' ')), await page.locator('section[aria-label="Family"]').textContent());
await page.screenshot({ path: `${OUT}3-product-system.png`, fullPage: true });
// back at the parent: its children are named
await page.locator('section[aria-label="Family"] button:text-is("Socria")').click();
await page.waitForTimeout(500);
ok('at Socria, what was made from it is listed', /Made from Socria:\s*Logos\s*— product system, on v1/.test(((await page.locator('section[aria-label="Family"]').textContent()) ?? '').replace(/\s+/g, ' ')), await page.locator('section[aria-label="Family"]').textContent());

console.log('\n=== an experiment, which comes back only as a draft ===');
await page.locator('.ds-actions button:text-is("Branch an experiment")').click();
await page.locator('form.ds-confirm input[name="name"]').fill('Warmer paper');
await page.locator('form.ds-confirm button[type="submit"]').click();
await page.waitForFunction(() => document.querySelector('.ds-sys-name')?.value === 'Warmer paper', null, { timeout: 15000 });
await page.locator('.ds-tabs button:text-is("Tokens")').click();
await page.waitForTimeout(400);
await edit('paper', '#f3ecdc');
await page.locator('.ds-tabs button:text-is("Overview")').click();
await page.waitForTimeout(400);
const bring = page.locator('section[aria-label="Family"] button:has-text("Bring it into Socria’s draft")');
ok('the experiment says how it differs from Socria now, and offers to bring that into Socria’s draft', (await bring.count()) === 1 && (await bring.isEnabled()) && /1 difference from Socria as it is now\./.test(((await page.locator('section[aria-label="Family"]').textContent()) ?? '').replace(/\s+/g, ' ')), await page.locator('section[aria-label="Family"]').textContent());
await bring.click();
const bringAsk = page.locator('.ds-confirm[role="group"]');
ok('bringing it back is asked in place: what it brings, that nothing is published, and "Not now" focused', (await bringAsk.count()) === 1 && /Bring 1 change from “Warmer paper” into the draft of Socria\? Nothing is published: Socria v1 stays as it is until you publish its draft\./.test((await bringAsk.textContent()) ?? '') && (await page.evaluate(() => document.activeElement?.textContent)) === 'Not now', await bringAsk.textContent());
await bringAsk.locator('button:text-is("Bring it in")').click();
await page.waitForFunction(() => document.querySelector('.ds-sys-name')?.value === 'Socria', null, { timeout: 15000 });
await page.waitForTimeout(500);
all = await stored();
const parentNow = all.find((r) => r.id === rec.id);
ok('brought back, Socria’s draft holds the change — and its published version is exactly as it was', parentNow.draft.tokens.paper.value === '#f3ecdc' && parentNow.published === 1 && D.publishedContent(parentNow).tokens.paper.value === rec.draft.tokens.paper.value, [parentNow.draft.tokens.paper.value, parentNow.published]);
ok('the page says there is a draft change waiting to be published', /Published v1 · 1 draft change/.test((await page.locator('.ds-sys-status').textContent()) ?? ''), await page.locator('.ds-sys-status').textContent());

console.log('\n=== guidelines, from what is published ===');
await page.locator('.ds-tabs button:text-is("Usage")').click();
await page.waitForTimeout(400);
await page.locator('button:has-text("Brand guidelines (v1)")').click();
await page.waitForTimeout(300);
const asked = await page.evaluate(() => window.__NEW__);
ok('guidelines are asked for from the published version of this system', asked?.kind === 'guidelines' && asked?.id === rec.id, asked);
await page.locator('button:text-is("Preview guidelines from the draft")').click();
await page.waitForTimeout(300);
ok('a preview from the draft is a different thing, and asked for as that', (await page.evaluate(() => window.__NEW__))?.kind === 'guidelines-draft');
ok('no browser box (confirm, alert or prompt) was ever opened', boxes.length === 0, boxes.join(' | '));
ok('no errors on the page', errors.length === 0, errors);
await b.close();
console.log(`\nsystems-qa: ${pass} passed, ${fail} failed · screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
