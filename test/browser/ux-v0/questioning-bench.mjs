// test/browser/ux-v0/questioning-bench.mjs — the questioning benchmark: what the creative director asks, and how, when
// a person reacts to a real rendered design in plain words.
//
// For one rendered design from the design-intelligence benchmark (test/.bench/ibench/<run>/<config>/<brief>/, drawn
// by intelligence-bench.mjs with the product's own frame), each of the benchmark's reactions ("This feels too basic.",
// "The font looks like something AI always uses." …) goes through the product's own path exactly as the workspace
// sends it: isVague decides whether the words are a feeling to triage or an instruction for the designer; the context
// is the one the workspace builds (the picture, what was measured, the faces it is really set in, its elements);
// the knowledge is retrieved on the server as the explore route retrieves it; the question model (GPT-6 Luna, through
// askRouted on routeFor('design-explore') with its JSON schema enforced) answers; normalizeExplored holds the answer to
// shape. One more call with no words is the moment after something is made (explore: is anything worth asking?).
//
//   NODE_USE_ENV_PROXY=1 node test/browser/ux-v0/questioning-bench.mjs <design-dir> [out-name]
//
// Writes test/.bench/questioning/<out-name>/: report.md (every reaction, what was asked, through which interface, with
// which options and the direction each stands for, or the direction given at once), report.json, and each exchange.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { ROOT } from './env.mjs';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const [dir, name] = process.argv.slice(2);
if (!dir || !existsSync(join(dir, 'metrics.json'))) {
  console.log('usage: questioning-bench.mjs <rendered design dir> [out-name]');
  process.exit(1);
}
const BENCH = process.env.IBENCH_DIR ?? join(ROOT, 'test', '.bench');
const OUT = join(BENCH, 'questioning', name ?? basename(dir));
mkdirSync(OUT, { recursive: true });

const { bundled } = await import('./bench-bundle.mjs');
const T = await bundled('test/helpers/design-under-test.ts');
const V = await bundled('test/helpers/ux-v0-under-test.ts');
const { tracked } = await bundled('lib/openai-usage.ts');
const { default: OpenAI } = await import('openai');

// QB_REACTIONS="a|b" asks only those (the Socria refinement: "This feels too boxy and simple.")
const ONLY = process.env.QB_REACTIONS ? process.env.QB_REACTIONS.split('|').map((x) => x.trim()).filter(Boolean) : null;
const ALL_REACTIONS = [
  'I want it to feel more expensive.',
  'This feels too basic.',
  'Make it more interesting.',
  'I don’t like how boxy it looks.',
  'The font looks like something AI always uses.',
  'I want it to look thoughtful, but not boring.',
  'I want something historical but still futuristic.',
  'I don’t know what I want, but this isn’t it.',
];
const REACTIONS = ONLY ?? ALL_REACTIONS;

const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
const metrics = JSON.parse(readFileSync(join(dir, 'metrics.json'), 'utf8'));
const doc = JSON.parse(readFileSync(join(dir, 'doc.json'), 'utf8'));
const a = metrics.artboards[0];
const board = doc.artboards.find((b) => b.id === a.id);

// the picture as the workspace sends it: the rendered artboard, scaled to fit 1000 px, as a JPEG
const { chromium } = require('playwright');
const browser = await chromium.launch();
const pg = await browser.newPage();
const png = readFileSync(join(dir, `${a.id}.png`)).toString('base64');
const picture = await pg.evaluate(async (src) => {
  const im = new Image();
  im.src = src;
  await im.decode();
  const k = Math.min(1, 1000 / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(im.naturalWidth * k);
  c.height = Math.round(im.naturalHeight * k);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}, `data:image/png;base64,${png}`);
await browser.close();

// its elements, as the workspace lists them: the marked elements with their words
const dom = new JSDOM(`<body>${board.html}</body>`).window.document;
const elements = [...dom.querySelectorAll('[data-sx]')]
  .map((el) => ({ id: el.getAttribute('data-sx'), label: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || el.tagName.toLowerCase() }))
  .filter((d) => /^[\w-]{1,40}$/.test(d.id))
  .slice(0, 16);

const client = tracked(new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-proxy-injected', maxRetries: 0, timeout: 90000, fetch: globalThis.fetch }), 'ux-v0/design-explore');
const route = V.routeFor('design-explore');

async function ask(mode, words) {
  const context = T.explore.normalizeExploreContext({
    mode,
    artboard: { id: a.id, name: a.name, format: a.format },
    brief: meta.brief.prompt,
    words,
    measured: [T.form.formSaid(a.form)].filter(Boolean),
    signs: a.signs,
    faces: a.faces.map((f) => f.name),
    elements,
    others: [],
    decided: [],
    said: [meta.brief.prompt],
    recentFaces: [],
  });
  // the knowledge exactly as the explore route retrieves it
  const k = T.kretrieve.retrieve({ words: [context.words, ...context.signs].join(' . '), brief: context.brief, format: context.artboard.format, artboards: 1, seen: { faces: context.recentFaces }, purpose: 'explore' });
  const cards = T.kcontext.directorCards(k);
  context.knowledge = { notes: cards.notes, faces: cards.faces, refs: cards.precedents.map(({ lesson, ...card }) => ({ ...card, lesson })) };
  const user = T.explore.exploreUser(context);
  const t0 = Date.now();
  const asked = await V.askRouted(client, route, { system: T.explore.exploreSystem(), user, maxTokens: V.MAX_TOKENS['design-explore'], temperature: 0.5, format: V.formatFor('design-explore'), label: 'bench/design-explore', images: [{ url: picture, detail: 'high' }] }, null);
  const ms = Date.now() - t0;
  let json = asked.json ?? null;
  if (!json) {
    try {
      json = JSON.parse(asked.raw);
    } catch {
      json = null;
    }
  }
  const explored = T.explore.normalizeExplored(json, context);
  return { context, user, raw: asked.raw, explored, model: asked.model, ms, cost: asked.usage?.cost ?? 0 };
}

const rows = [];
const lines = [`# The questioning benchmark — ${meta.brief.id}, configuration ${meta.config}`, '', `The design: “${meta.brief.prompt}” — artboard ${a.id} (${a.format}), set in ${a.faces.map((f) => f.name).join(', ') || 'no measured face'}; measured signs: ${a.signs.join('; ') || 'none'}.`, '', 'Each reaction went through the product’s own path (isVague → triage, else straight to the designer; the explore context; the knowledge the route retrieves; the question model with its schema; normalizeExplored). Answers are the live question model’s, unedited.', ''];
const said = (m) => {
  const opts = m.options?.length ? m.options.map((o) => (typeof o === 'string' ? o : o.name ?? JSON.stringify(o))).join(' / ') : m.slider ? `${m.slider.low} ↔ ${m.slider.high}` : m.refs?.length ? m.refs.map((r) => r.id).join(', ') : m.details?.length ? m.details.map((d) => d.id).join(', ') : '';
  return `**${m.kind}** (${m.size ?? 'm'}): “${m.question}”${opts ? ` — ${opts}` : ''}`;
};
for (const w of ONLY ? REACTIONS : [null, ...REACTIONS]) {
  const vague = w ? T.explore.isVague(w) : null;
  const mode = w ? (vague ? 'triage' : null) : 'explore';
  if (!mode) {
    rows.push({ words: w, vague, path: 'straight to the designer (not a feeling to triage)' });
    lines.push(`## “${w}”`, '', '- path: an instruction, sent straight to the designer as the person said it (isVague: false)', '');
    continue;
  }
  let r;
  try {
    r = await ask(mode, w ?? '');
  } catch (e) {
    rows.push({ words: w, vague, mode, error: String(e?.message ?? e) });
    lines.push(`## ${w ? `“${w}”` : 'After the design was made (no words)'}`, '', `- failed: ${String(e?.message ?? e).slice(0, 200)}`, '');
    continue;
  }
  const slug = (w ?? 'after-made').toLowerCase().replace(/[^a-z]+/g, '-').slice(0, 40);
  writeFileSync(join(OUT, `${slug}.user.txt`), r.user);
  writeFileSync(join(OUT, `${slug}.answer.json`), r.raw ?? '');
  const e = r.explored;
  rows.push({ words: w, vague, mode, model: r.model, ms: r.ms, cost: r.cost, explored: e });
  lines.push(`## ${w ? `“${w}”` : 'After the design was made (no words)'}`, '', `- path: ${mode}; ${r.model}, ${(r.ms / 1000).toFixed(1)} s, $${r.cost.toFixed(4)}`);
  if (!e) lines.push('- the answer could not be used (normalizeExplored refused it): the person’s words would go to the designer as they are');
  else {
    lines.push(`- act: **${e.act}**${e.note ? ` — note: “${e.note}”` : ''}; scope: ${e.scope}${e.remember ? `; remember: “${e.remember}”` : ''}`);
    for (const m of e.modules) {
      lines.push(`- asks ${said(m)}`);
      (m.directions ?? []).forEach((d, i) => lines.push(`  - direction ${i + 1}: ${d}`));
    }
    if (e.direction) lines.push(`- direction${e.act === 'ask' ? ' (if they would rather it decided)' : ''}: ${e.direction}`);
  }
  lines.push('');
}
const total = rows.reduce((s, r) => s + (r.cost ?? 0), 0);
lines.push(`Total: ${rows.filter((r) => r.mode).length} calls, $${total.toFixed(4)}.`);
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ design: { brief: meta.brief, config: meta.config, artboard: a.id, faces: a.faces.map((f) => f.name), signs: a.signs }, rows }, null, 1));
writeFileSync(join(OUT, 'report.md'), lines.join('\n'));
console.log(lines.join('\n'));
