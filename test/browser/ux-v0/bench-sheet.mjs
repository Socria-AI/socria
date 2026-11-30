// test/browser/ux-v0/bench-sheet.mjs — a labelled comparison sheet of rendered benchmark designs, as a small JPEG.
//
//   node test/browser/ux-v0/bench-sheet.mjs <out.jpg> "<title>" <label>=<design-dir>[#<suffix>] …
//
// Each design dir is one drawn by intelligence-bench.mjs (its metrics.json names the first artboard's picture).
// A suffix picks a later state of the same design: #-after (the look pass) or #-refined (a refinement).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const [out, title, ...cells] = process.argv.slice(2);
const items = cells.map((c) => {
  const i = c.indexOf('=');
  const label = c.slice(0, i);
  const [dir, suffix = ''] = c.slice(i + 1).split('#');
  const m = JSON.parse(readFileSync(join(dir, `metrics${suffix}.json`), 'utf8'));
  const a = m.artboards[0];
  return { label, faces: a.faces.map((f) => f.name).join(' · '), png: readFileSync(join(dir, `${a.id}${suffix}.png`)).toString('base64') };
});
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = `<!doctype html><html><body style="margin:0;padding:22px;background:#e9e7e2;font:13px/1.35 system-ui,sans-serif;color:#1a1a1a"><h1 style="font:600 18px system-ui;margin:0 0 14px">${esc(title)}</h1><div style="display:grid;grid-template-columns:repeat(${items.length},1fr);gap:16px;align-items:start">${items.map((x) => `<figure style="margin:0"><img style="width:100%;display:block;box-shadow:0 1px 3px #0003" src="data:image/png;base64,${x.png}"><figcaption style="margin-top:6px"><b>${esc(x.label)}</b><br><span style="color:#555">${esc(x.faces)}</span></figcaption></figure>`).join('')}</div></body></html>`;
const { chromium } = require('playwright');
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: Math.min(2000, 330 * items.length + 60), height: 640 } });
await p.setContent(html);
await p.waitForTimeout(300);
writeFileSync(out, await p.screenshot({ type: 'jpeg', quality: 78, fullPage: true }));
await browser.close();
console.log(`${out}: ${items.length} designs`);
