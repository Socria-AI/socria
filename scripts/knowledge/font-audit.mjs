#!/usr/bin/env node
// scripts/knowledge/font-audit.mjs — does every face of the library really load and draw as itself?
//
//   node scripts/knowledge/font-audit.mjs [--out lib/ux-v0/knowledge/data/font-renders.json]
//
// For each face, a page loads exactly the stylesheet a design artboard loads (fonts.ts graphicFontStylesheet), asks
// the browser to load the face for a sample in the scripts it covers, and checks two things: the document's font set
// says the face is loaded, and text set in it is drawn at a different width from the same text in the generic
// fallback (a face that "loads" but draws as the fallback is caught). The result is kept with the date, and joined to
// each face's record (lib/ux-v0/knowledge/store.ts), so the library can say which faces were seen to render.

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { GRAPHIC_FONTS, graphicFontStylesheet } from '../../lib/ux-v0/fonts.ts';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = (() => {
  const i = process.argv.indexOf('--out');
  return i >= 0 ? process.argv[i + 1] : 'lib/ux-v0/knowledge/data/font-renders.json';
})();
const sources = JSON.parse((await import('node:fs')).readFileSync('lib/ux-v0/knowledge/data/font-sources.json', 'utf8')).faces;
const SAMPLE = { 'chinese-simplified': '设计与排版', japanese: 'デザインと組版', korean: '디자인과 타이포', arabic: 'تصميم الحروف', hebrew: 'עיצוב אותיות', devanagari: 'डिज़ाइन अक्षर', thai: 'การออกแบบตัวอักษร' };

const browser = await chromium.launch();
const page = await browser.newPage();
const results = {};
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const f of GRAPHIC_FONTS) {
  if (only && !only.includes(f.name)) continue;
  const subsets = sources[f.name]?.subsets ?? ['latin'];
  const special = Object.keys(SAMPLE).find((k) => subsets.includes(k));
  const sample = `${special ? SAMPLE[special] : ''} Hamburgefonstiv 0123 ${special ? '' : 'Quixotic'}`.trim();
  const generic = f.kind === 'serif' ? 'serif' : f.kind === 'mono' ? 'monospace' : 'sans-serif';
  const css = graphicFontStylesheet([f.name]);
  await page.setContent(`<!doctype html><html><head><link rel="stylesheet" href="${css}"></head><body>
    <span id="a" style="font:400 48px '${f.name}', ${generic};white-space:nowrap">${sample}</span><br>
    <span id="b" style="font:400 48px ${generic};white-space:nowrap">${sample}</span></body></html>`);
  const r = await page
    .evaluate(
      async ({ name, sample }) => {
        try {
          await Promise.race([document.fonts.load(`400 48px "${name}"`, sample), new Promise((res) => setTimeout(res, 8000))]);
          await document.fonts.ready;
        } catch {}
        let loaded = false;
        document.fonts.forEach((ff) => {
          if (ff.status === 'loaded' && String(ff.family).replace(/['"]/g, '') === name) loaded = true;
        });
        const a = document.getElementById('a').getBoundingClientRect().width;
        const b = document.getElementById('b').getBoundingClientRect().width;
        return { loaded, differs: Math.abs(a - b) > 0.5, a: Math.round(a), b: Math.round(b) };
      },
      { name: f.name, sample }
    )
    .catch((e) => ({ loaded: false, differs: false, error: String(e.message).slice(0, 80) }));
  results[f.name] = { ok: r.loaded && r.differs, ...r };
  process.stdout.write(`${results[f.name].ok ? '✓' : '✗'} ${f.name}${results[f.name].ok ? '' : ` ${JSON.stringify(r)}`}\n`);
}
await browser.close();
const bad = Object.entries(results).filter(([, r]) => !r.ok).map(([n]) => n);
writeFileSync(out, JSON.stringify({ checked: new Date().toISOString().slice(0, 10), how: 'Chromium, fonts.googleapis.com, document.fonts + width against the generic fallback', faces: results, failed: bad }, null, 1) + '\n');
console.log(`\n${Object.keys(results).length - bad.length}/${Object.keys(results).length} render as themselves${bad.length ? `; failed: ${bad.join(', ')}` : ''}`);
