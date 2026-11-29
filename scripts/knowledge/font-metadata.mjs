#!/usr/bin/env node
// scripts/knowledge/font-metadata.mjs — each face's source record, read from the Google Fonts repository.
//
//   node scripts/knowledge/font-metadata.mjs [--add "Family A,Family B"] [--out lib/ux-v0/knowledge/data/font-sources.json]
//
// For every face in the font library (lib/ux-v0/fonts.ts), and any named with --add, reads its METADATA.pb from
// github.com/google/fonts (ofl/, apache/ or ufl/) and keeps what it states: designers, licence, category, date added,
// subsets (the writing systems it covers), variable axes and the styles it has — and builds the CSS2 axis request the
// family really supports, then asks fonts.googleapis.com for it to be sure it is served. Nothing is guessed: a family
// whose record cannot be read is listed as missing, never filled in.

import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const out = opt('--out', 'lib/ux-v0/knowledge/data/font-sources.json');
const extra = (opt('--add', '') || '').split(',').map((s) => s.trim()).filter(Boolean);

const src = readFileSync('lib/ux-v0/fonts.ts', 'utf8');
const library = [...src.matchAll(/\{ name: '([^']+)', kind: '(\w+)'/g)].map((m) => m[1]);
const names = [...new Set([...library, ...extra])];

const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
async function get(url) {
  const r = await fetch(url);
  return r.ok ? await r.text() : null;
}

function parse(pb) {
  const one = (k) => (pb.match(new RegExp(`^${k}:\\s*"([^"]*)"`, 'm')) || [])[1];
  const fonts = [...pb.matchAll(/fonts\s*\{([\s\S]*?)\n\}/g)].map((m) => ({
    style: (m[1].match(/style:\s*"(\w+)"/) || [])[1] || 'normal',
    weight: Number((m[1].match(/weight:\s*(\d+)/) || [])[1] || 400),
  }));
  const axes = [...pb.matchAll(/axes\s*\{([\s\S]*?)\n\}/g)].map((m) => ({
    tag: (m[1].match(/tag:\s*"(\w+)"/) || [])[1],
    min: Number((m[1].match(/min_value:\s*(-?[\d.]+)/) || [])[1]),
    max: Number((m[1].match(/max_value:\s*(-?[\d.]+)/) || [])[1]),
  }));
  return {
    name: one('name'),
    designers: (one('designer') || '').split(/,\s*|\s+and\s+/).map((s) => s.trim()).filter(Boolean),
    license: one('license') || '',
    category: one('category') || '',
    added: one('date_added') || undefined,
    subsets: [...pb.matchAll(/^subsets:\s*"([^"]+)"/gm)].map((m) => m[1]).filter((s) => s !== 'menu'),
    axes,
    styles: [...new Set(fonts.map((f) => `${f.weight}${f.style === 'italic' ? 'i' : ''}`))],
    fonts,
  };
}

/** The CSS2 axis request this family supports (what fonts.ts writes as `axes`). */
function axisQuery(m) {
  const italic = m.fonts.some((f) => f.style === 'italic');
  const wght = m.axes.find((a) => a.tag === 'wght');
  const others = m.axes.filter((a) => a.tag !== 'wght' && a.tag !== 'ital' && /^[a-z]{4}$/.test(a.tag));
  // only lowercase registered axes are requested; custom (uppercase) axes are left at their defaults
  const tags = [...(italic ? ['ital'] : []), ...others.map((a) => a.tag), ...(wght ? ['wght'] : [])];
  if (wght || others.length) {
    const range = (a) => `${a.min}..${a.max}`;
    const tuple = (i) => [...(italic ? [String(i)] : []), ...others.map(range), ...(wght ? [range(wght)] : [])].join(',');
    const sorted = [...tags].sort();
    // CSS2 wants the axis tags in alphabetical order (lowercase first), with each tuple in the same order
    const order = sorted.map((t) => tags.indexOf(t));
    const reorder = (i) => {
      const parts = tuple(i).split(',');
      return order.map((k) => parts[k]).join(',');
    };
    return `${sorted.join(',')}@${italic ? `${reorder(0)};${reorder(1)}` : reorder(0)}`;
  }
  const weights = [...new Set(m.fonts.map((f) => f.weight))].sort((a, b) => a - b);
  if (italic) {
    const rows = [...m.fonts].sort((a, b) => (a.style === b.style ? a.weight - b.weight : a.style === 'normal' ? -1 : 1)).map((f) => `${f.style === 'italic' ? 1 : 0},${f.weight}`);
    return `ital,wght@${[...new Set(rows)].join(';')}`;
  }
  if (weights.length === 1 && weights[0] === 400) return '';
  return `wght@${weights.join(';')}`;
}

const result = {};
const missing = [];
for (const name of names) {
  let pb = null;
  let url = '';
  for (const dir of ['ofl', 'apache', 'ufl']) {
    url = `https://raw.githubusercontent.com/google/fonts/main/${dir}/${slug(name)}/METADATA.pb`;
    pb = await get(url);
    if (pb) break;
  }
  if (!pb) {
    missing.push(name);
    continue;
  }
  const m = parse(pb);
  if (m.name && m.name !== name) {
    missing.push(`${name} (the record names "${m.name}")`);
    continue;
  }
  const query = axisQuery(m);
  const css = await get(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}${query ? `:${query}` : ''}&display=block`);
  result[name] = {
    designers: m.designers,
    license: m.license,
    category: m.category,
    added: m.added,
    subsets: m.subsets,
    axes: m.axes,
    styles: m.styles,
    url: `https://fonts.google.com/specimen/${name.replace(/ /g, '+')}`,
    record: url,
    query,
    served: !!css && /@font-face/.test(css),
  };
  process.stdout.write(`${result[name].served ? '✓' : '✗'} ${name} ${query}\n`);
}
writeFileSync(out, JSON.stringify({ read: new Date().toISOString().slice(0, 10), source: 'github.com/google/fonts METADATA.pb; served check against fonts.googleapis.com/css2', faces: result, missing }, null, 1) + '\n');
console.log(`\n${Object.keys(result).length} read, ${Object.values(result).filter((r) => r.served).length} served, ${missing.length} missing: ${missing.join('; ')}`);
