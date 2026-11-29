#!/usr/bin/env node
// scripts/knowledge/fonts-upgrade.mjs — bring lib/ux-v0/fonts.ts in line with the faces' source records.
//
//   node scripts/knowledge/fonts-upgrade.mjs [--dry]
//
// Reads lib/ux-v0/knowledge/data/font-sources.json (scripts/knowledge/font-metadata.mjs) and, for graphics only:
//   - a website face whose source record supports more than the website loads (more weights, optical size, width)
//     gets that request in GRAPHIC_AXES — the website's own request is untouched
//   - a graphics-only face is loaded with what its record supports, under the same rule
//   - the faces added for range (NEW below) are appended to GRAPHIC_ONLY_FONTS, each request served by Google Fonts
// Only requests that fonts.googleapis.com answered are used, and a request is replaced only by one that keeps every
// axis the old one had (a face's custom axes are never dropped).

import { readFileSync, writeFileSync } from 'node:fs';

const SRC = 'lib/ux-v0/fonts.ts';
const rec = JSON.parse(readFileSync('lib/ux-v0/knowledge/data/font-sources.json', 'utf8')).faces;
let s = readFileSync(SRC, 'utf8');

const NEW = {
  'IM Fell English': ['serif', 'a revival of the seventeenth-century Fell types: irregular, warm, bookish old-style'],
  'IM Fell Double Pica': ['serif', 'a larger-size Fell type revival: rough old-style with the spread of ink, for headings'],
  'Sorts Mill Goudy': ['serif', 'a revival of Goudy Oldstyle: a warm American book face'],
  Cardo: ['serif', 'a scholarly old-style serif with wide coverage for classical and medieval texts'],
  Alegreya: ['serif', 'a calligraphic, rhythmic book serif with a wide weight range'],
  'Goudy Bookletter 1911': ['serif', 'a revival of Goudy’s Kennerley: dark, early-twentieth-century book type'],
  'Linden Hill': ['serif', 'a revival of Goudy’s Deepdene: a light, elegant old-style'],
  Baskervville: ['serif', 'a revival of Baskerville’s transitional types'],
  'Libre Bodoni': ['serif', 'a Bodoni for text sizes: Didone contrast tempered for reading'],
  Besley: ['serif', 'a Clarendon revival: a bold, bracketed nineteenth-century slab'],
  'Brygada 1918': ['serif', 'a revival of a 1918 Polish book type: crisp and slightly condensed'],
  'Fanwood Text': ['serif', 'a revival of Ruzicka’s Fairfield: a refined, crisp book serif'],
  Rokkitt: ['serif', 'a geometric slab serif with a wide weight range'],
  Bitter: ['serif', 'a sturdy slab serif drawn for reading on screens'],
  'Josefin Slab': ['serif', 'a geometric slab with tall ascenders and a period feel'],
  'Libre Franklin': ['sans', 'a revival of Franklin Gothic: the American gothic of newspapers'],
  'League Gothic': ['sans', 'a revival of Alternate Gothic: a tall, condensed wood-type gothic', true],
  'Encode Sans': ['sans', 'a grotesk with width and weight axes, from compressed to expanded'],
  Saira: ['sans', 'a technical sans with a deep width axis'],
  'Fira Sans': ['sans', 'a humanist sans drawn for screens'],
  'Source Sans 3': ['sans', 'a clear humanist-gothic sans for interfaces and text'],
  'Alegreya Sans': ['sans', 'a humanist sans with calligraphic rhythm, companion to Alegreya'],
  'PT Sans': ['sans', 'a humanist sans drawn for public type, with full Cyrillic'],
  'League Spartan': ['sans', 'a geometric sans after early twentieth-century geometrics'],
  Barlow: ['sans', 'a slightly rounded grotesk after Californian public signage'],
  'Pinyon Script': ['serif', 'a formal copperplate script', true],
  'Grenze Gotisch': ['serif', 'a variable blackletter mixing textura and roman forms', true],
  'Pirata One': ['serif', 'a contemporary blackletter display face', true],
  'Cutive Mono': ['mono', 'a typewriter monospace after office typewriters'],
  'Azeret Mono': ['mono', 'a variable monospace with a wide weight range'],
  'Xanh Mono': ['mono', 'a serifed monospace with Vietnamese coverage'],
  Amiri: ['serif', 'a Naskh after the Bulaq Press types, for Arabic text, with Latin'],
  'Reem Kufi': ['sans', 'a geometric Kufic Arabic with a Latin companion'],
  'Aref Ruqaa': ['serif', 'Arabic in the Ruqʿah style, with Latin'],
  'Markazi Text': ['serif', 'a Naskh-inspired Arabic text face with Latin, for reading'],
  'Tiro Devanagari Hindi': ['serif', 'a Devanagari text face with matching Latin'],
  Martel: ['serif', 'a Devanagari and Latin serif with a wide weight range'],
  'Zen Kaku Gothic New': ['sans', 'a Japanese gothic with clean Latin'],
  'Zen Old Mincho': ['serif', 'a Japanese Mincho with old-style warmth'],
  'Noto Serif SC': ['serif', 'a Song/Ming serif for Simplified Chinese, with Latin'],
  'Ma Shan Zheng': ['serif', 'a Chinese brush-script display face', true],
  'Nanum Myeongjo': ['serif', 'a Korean Myeongjo with Latin'],
  'Black Han Sans': ['sans', 'a heavy Korean display gothic', true],
  Sarabun: ['sans', 'a Thai and Latin sans for documents'],
  'Frank Ruhl Libre': ['serif', 'a revival of Frank-Rühl, the classic Hebrew text face'],
};

const tags = (q) => (q && q.includes('@') ? q.split('@')[0].split(',') : []);
const better = (old, neu) => {
  if (!neu || neu === old) return false;
  if (/[A-Z]{4}/.test(tags(old).join(','))) return false; // custom axes are never dropped
  return tags(old).every((t) => tags(neu).includes(t)) && (tags(neu).length > tags(old).length || neu.length > old.length);
};
const weightsOf = (r) => {
  const w = r.axes.find((a) => a.tag === 'wght');
  if (w) return `...V(${w.min}, ${w.max})`;
  const ws = [...new Set(r.styles.map((x) => Number(x.replace('i', ''))))].sort((a, b) => a - b);
  return `weights: [${ws.join(', ')}]`;
};

const changes = [];
// website faces: richer graphics requests
const entries = [...s.matchAll(/\{ name: '([^']+)', kind: '(\w+)', axes: '([^']*)'/g)];
const graphicOnlyStart = s.indexOf('export const GRAPHIC_ONLY_FONTS');
const axesAdds = [];
for (const m of entries) {
  const [whole, name, , axes] = m;
  const r = rec[name];
  if (!r?.served || name === 'Fraunces' || !better(axes, r.query)) continue;
  if (m.index < graphicOnlyStart) axesAdds.push(`  '${name.replace(/'/g, "\\'")}': '${r.query}',`);
  else {
    s = s.replace(whole, whole.replace(`axes: '${axes}'`, `axes: '${r.query}'`));
    changes.push(`graphics-only ${name}: ${axes || '(none)'} → ${r.query}`);
  }
}
if (axesAdds.length) {
  s = s.replace(/const GRAPHIC_AXES: Readonly<Record<string, string>> = \{\n/, (h) => `${h}${axesAdds.join('\n')}\n`);
  changes.push(`GRAPHIC_AXES: ${axesAdds.length} website faces load their full range in graphics`);
}
// new faces
const have = new Set(entries.map((m) => m[1]));
const lines = [];
for (const [name, [kind, note, display]] of Object.entries(NEW)) {
  const r = rec[name];
  if (have.has(name) || !r?.served) continue;
  const italic = r.styles.some((x) => x.endsWith('i'));
  lines.push(`  { name: '${name}', kind: '${kind}', axes: '${r.query}', note: '${note.replace(/'/g, "\\'")}', ${weightsOf(r)}${italic ? ', italic: true' : ''}${display ? ', displayOnly: true' : ''} },`);
}
if (lines.length) {
  const close = s.indexOf('\n];', graphicOnlyStart);
  s = `${s.slice(0, close)}\n  // faces added for range — traditions and writing systems the library lacked (historical book types, wood-type gothics,\n  // blackletter, Arabic, Devanagari, CJK, Hebrew, Thai): each request read from the face's source record and answered\n  // by Google Fonts' CSS2 API (scripts/knowledge/font-metadata.mjs, 29 November 2026)\n${lines.join('\n')}${s.slice(close)}`;
  changes.push(`added ${lines.length} faces to GRAPHIC_ONLY_FONTS`);
}
if (!process.argv.includes('--dry')) writeFileSync(SRC, s);
console.log(changes.join('\n'));
