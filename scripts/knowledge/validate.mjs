#!/usr/bin/env node
// scripts/knowledge/validate.mjs — check knowledge files against lib/ux-v0/knowledge/schema.ts.
//
//   node scripts/knowledge/validate.mjs                      every file under lib/ux-v0/knowledge/data
//   node scripts/knowledge/validate.mjs path/to/file.json    one file (its records alone; links to other files are
//                                                            reported as warnings)
//
// Prints each problem and exits 1 when there is any. Also reports near-duplicates (two records whose titles or
// principles share most of their words), which are refused as filler.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { recordProblems, setProblems } from '../../lib/ux-v0/knowledge/schema.ts';

const ROOT = 'lib/ux-v0/knowledge/data';
const files = process.argv.slice(2);
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith('.json') && !['font-sources.json', 'font-renders.json', 'manifest.json'].includes(f) ? [join(d, f)] : []));
const targets = files.length ? files : walk(ROOT);

const records = [];
let problems = [];
for (const f of targets) {
  let data;
  try {
    data = JSON.parse(readFileSync(f, 'utf8'));
  } catch (e) {
    problems.push(`${f}: not JSON (${e.message})`);
    continue;
  }
  const list = Array.isArray(data) ? data : Array.isArray(data.records) ? data.records : null;
  if (!list) {
    problems.push(`${f}: expected an array of records (or { records: [...] })`);
    continue;
  }
  for (const r of list) records.push(r);
}

const single = files.length > 0;
if (single) {
  for (const r of records) problems.push(...recordProblems(r));
  const ids = new Set(records.map((r) => r.id));
  const warnings = [];
  for (const r of records) for (const id of r.related ?? []) if (!ids.has(id)) warnings.push(`${r.id}: related ${id} is not in this file`);
  const dup = new Map();
  for (const r of records) dup.set(r.id, (dup.get(r.id) ?? 0) + 1);
  for (const [id, n] of dup) if (n > 1) problems.push(`duplicate id ${id}`);
  if (warnings.length) console.log(`warnings (${warnings.length}):\n  ${warnings.slice(0, 40).join('\n  ')}`);
} else {
  problems.push(...setProblems(records));
}

// near-duplicates: most of the words of one title or principle are another's
const words = (s) => new Set(String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3));
const overlap = (a, b) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size);
};
const heur = records.filter((r) => r.type === 'heuristic');
for (let i = 0; i < heur.length; i++)
  for (let j = i + 1; j < heur.length; j++) {
    const t = overlap(words(heur[i].title), words(heur[j].title));
    const p = overlap(words(heur[i].principle), words(heur[j].principle));
    if ((t >= 0.99 && words(heur[i].title).size >= 2) || p >= 0.7) problems.push(`near-duplicate: ${heur[i].id} and ${heur[j].id} (title ${t.toFixed(2)}, principle ${p.toFixed(2)})`);
  }

const byType = records.reduce((m, r) => ((m[r.type] = (m[r.type] ?? 0) + 1), m), {});
console.log(`${records.length} records: ${Object.entries(byType).map(([k, v]) => `${v} ${k}`).join(', ')}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):\n  ${problems.slice(0, 200).join('\n  ')}`);
  process.exit(1);
}
console.log('no problems');
