// test/browser/ux-v0/fidelity-bench.mjs — the hybrid chain end to end: briefs written by the discovery model, designed by
// Claude through SocriaUX's own design route, and checked against what the person asked for.
//
// The briefs are the discovery bench's (test/browser/ux-v0/discover-bench.mjs --live: GPT-6 Luna asking, the person's
// scripted answers, the brief handed over: brief-<id>.txt and state-<id>.json in its folder). Each is made into the
// project the workspace opens (components/ux-v0/studio/begin.ts startFrom), and its first design is asked of the
// design route (app/api/ux-v0/design: its routing — Sonnet or Opus, and how hard it thinks — its prompts, its budgets
// and its call log; Clerk and the database stood in for) exactly as the workspace asks it. The answer is carried out
// on the design (lib/ux-v0/design/apply.ts) and checked, in code, against the brief:
//   words      every line the person gave "to set, exactly as given" is set
//   colours    the palette they picked is used (most of its colours appear in the design's CSS)
//   faces      the faces they picked are the faces it is set in
//   refusals   what they turned down (gradients, shadows, a face, a colour named in "Avoid") is not there
//   intent     the kind of work they asked for came back (a logo sheet for a logo, at least one artboard)
// and what answered is recorded: the model, its tier and effort, why the route chose it, the cost and the time.
//
//   FIDELITY_BRIEFS=<discover-bench folder> node test/browser/ux-v0/fidelity-bench.mjs [scenario] [--fake] [--opus|--sonnet]
//
// Claude is called for real when ANTHROPIC_API_KEY is set (and api.anthropic.com is reachable); without it the bench
// says Claude is blocked and stops — it never stands in for Claude unless asked: --fake answers with the scripted
// Claude of the route tests (a canned design), to prove the bench itself, and its results say so. Writes report.json
// and fidelity.md beside the briefs (FIDELITY_OUT to change).
import { build } from 'esbuild';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve as res } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { ROOT, S } from './env.mjs';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const FAKE = process.argv.includes('--fake');
const ENGINE = process.argv.includes('--opus') ? 'opus' : process.argv.includes('--sonnet') ? 'sonnet' : null;
const only = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const BRIEFS = process.env.FIDELITY_BRIEFS || `${S}discover-bench/`;
const OUT = process.env.FIDELITY_OUT || join(BRIEFS, 'fidelity');
mkdirSync(OUT, { recursive: true });

if (!FAKE && !process.env.ANTHROPIC_API_KEY) {
  console.log('Claude is blocked here: ANTHROPIC_API_KEY is not set, so the design route cannot reach Claude. Set it (and allow api.anthropic.com) to run the bench for real, or pass --fake to prove the bench with the scripted Claude.');
  process.exit(2);
}
const ids = existsSync(BRIEFS) ? readdirSync(BRIEFS).filter((f) => /^state-.+\.json$/.test(f)).map((f) => f.slice(6, -5)).filter((id) => id.includes(only)) : [];
if (!ids.length) {
  console.log(`No briefs in ${BRIEFS}: run test/browser/ux-v0/discover-bench.mjs --live first (DISCOVER_OUT sets where it writes), then point FIDELITY_BRIEFS at that folder.`);
  process.exit(2);
}

// the design route, as the server runs it: only Clerk, the database and (with --fake) Claude stood in for
const here = join(ROOT, 'test');
// (built inside the repository, so its packages resolve from there, whatever folder the report goes to)
const BUILT = join(ROOT, 'test', '.tmp', 'fidelity');
mkdirSync(BUILT, { recursive: true });
const swap = {
  name: 'swap',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => {
      const p = a.path.startsWith('@/') ? join(ROOT, a.path.slice(2)) : res(a.resolveDir, a.path);
      if (p === join(ROOT, 'lib', 'supabase')) return { path: pathToFileURL(join(here, 'helpers', 'fake-supabase.mjs')).href, external: true };
      return undefined;
    });
    b.onResolve({ filter: /^@clerk\/nextjs\/server$/ }, () => ({ path: pathToFileURL(join(here, 'helpers', 'fake-clerk.mjs')).href, external: true }));
    if (FAKE) b.onResolve({ filter: /^@anthropic-ai\/sdk$/ }, () => ({ path: pathToFileURL(join(here, 'helpers', 'fake-anthropic.mjs')).href, external: true }));
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: join(here, 'helpers', 'server-only-shim.mjs') }));
    b.onResolve({ filter: /^next\/(server|headers)$/ }, (a) => ({ path: `${a.path}.js`, external: true }));
  },
};
await build({ entryPoints: [join(ROOT, 'app/api/ux-v0/design/route.ts')], bundle: true, format: 'esm', platform: 'node', outfile: join(BUILT, 'design.mjs'), tsconfig: join(ROOT, 'tsconfig.json'), plugins: [swap], external: ['next', 'next/*', 'undici', '@supabase/*', 'stripe', 'resend', 'openai', ...(FAKE ? [] : ['@anthropic-ai/sdk'])], logLevel: 'error' });
// the design core, built the way the unit tests build it (test/helpers/build.mjs: its shims and its aliases)
await (await import(pathToFileURL(join(here, 'helpers', 'build.mjs')).href)).buildAll(['design-under-test']);

console.warn = () => {};
process.env.RATE_LIMIT_DISABLED = '1';
const U = 'user_fidelity_bench';
process.env.SOCRIA_ONE_USER_IDS = U;
process.env.NODE_USE_ENV_PROXY ??= '1';
// (the scripted Claude needs no key; the route only checks that one is configured)
if (FAKE) process.env.ANTHROPIC_API_KEY ??= 'scripted-claude-no-key';
globalThis.__users = { [U]: { firstName: 'Bench', emails: ['bench@example.com'] } };
globalThis.__uid = U;
const route = await import(pathToFileURL(join(BUILT, 'design.mjs')).href);
const T = await import(pathToFileURL(join(here, '.tmp', 'design-under-test.mjs')).href);
const { db } = await import(pathToFileURL(join(here, 'helpers', 'fake-supabase.mjs')).href);
const { NextRequest } = await import('next/server.js');
db.rpcs.bump_ux_v0_usage = () => ({ data: null, error: null });
const parse = (html) => new JSDOM(html).window.document;

// ── what the brief asks, read from it ──
function asked(brief) {
  const words = (/Words to set, exactly as given:\n([\s\S]*?)(?:\n[A-Z][^\n]*:\n|\n[A-Z][^\n]*:|$)/.exec(brief)?.[1] ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^-/.test(l));
  const colours = [...new Set([...brief.matchAll(/they picked [^—\n]+ — ((?:#[0-9a-fA-F]{6}(?:, )?)+)/g)].flatMap((m) => m[1].match(/#[0-9a-fA-F]{6}/g) ?? []).map((c) => c.toLowerCase()))];
  const faces = [...new Set([...brief.matchAll(/they picked [^—\n]+ — ([A-Z][\w ]+?) with ([A-Z][\w ]+?)(?:[.;\n]|$)/g)].flatMap((m) => [m[1].trim(), m[2].trim()]))];
  const avoid = (/Avoid:\n((?:- [^\n]+\n?)+)/.exec(brief)?.[1] ?? '').split('\n').map((l) => l.replace(/^- /, '').trim()).filter(Boolean);
  const kind = /What it is: (\w+)/.exec(brief)?.[1] ?? '';
  return { words, colours, faces, avoid, kind };
}
const textOf = (html) => {
  const d = parse(`<!doctype html><body>${html}</body>`);
  for (const s of d.querySelectorAll('style')) s.remove();
  return (d.body.textContent ?? '').replace(/\s+/g, ' ').trim();
};
function judge(a, doc) {
  const html = doc.artboards.map((x) => x.html).join('\n');
  const css = `${doc.tokens}\n${html}`.toLowerCase();
  const words = doc.artboards.map((x) => textOf(x.html)).join(' ');
  const norm = (s) => s.replace(/[“”"’']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const checks = [];
  if (a.words.length) {
    const missing = a.words.filter((w) => !norm(words).includes(norm(w)));
    checks.push({ check: 'words', ok: !missing.length, said: missing.length ? `not set: ${missing.join(' | ')}` : `all ${a.words.length} set` });
  }
  if (a.colours.length) {
    const used = a.colours.filter((c) => css.includes(c));
    checks.push({ check: 'colours', ok: used.length >= Math.min(3, a.colours.length), said: `${used.length} of the ${a.colours.length} picked colours used` });
  }
  if (a.faces.length) {
    const used = a.faces.filter((f) => new RegExp(`font-family\\s*:[^;}]*${f.replace(/\s+/g, '\\s+')}`, 'i').test(css) || new RegExp(`font\\s*:[^;}]*${f.replace(/\s+/g, '\\s+')}`, 'i').test(css));
    checks.push({ check: 'faces', ok: used.length === a.faces.length, said: `${used.length} of ${a.faces.join(', ')} used` });
  }
  for (const line of a.avoid) {
    const l = line.toLowerCase();
    const probes = [
      [/gradient/, /gradient\(/],
      [/shadow/, /(box-shadow|drop-shadow|text-shadow)\s*:\s*(?!none)/],
      [/neon|glow/, /(text-shadow|drop-shadow)/],
    ];
    for (const [when, bad] of probes) if (when.test(l)) checks.push({ check: 'refusals', ok: !bad.test(css), said: `“${line}”: ${bad.test(css) ? 'found in the design' : 'kept out'}` });
    for (const hex of l.match(/#[0-9a-f]{6}/g) ?? []) checks.push({ check: 'refusals', ok: !css.includes(hex), said: `“${line}”: ${css.includes(hex) ? `${hex} used` : `${hex} kept out`}` });
  }
  checks.push({ check: 'intent', ok: doc.artboards.length >= 1 && (a.kind !== 'logo' || doc.artboards.some((x) => /logo|mark|wordmark/i.test(`${x.name} ${x.format}`))), said: `${doc.artboards.length} artboard(s): ${doc.artboards.map((x) => `${x.name} (${x.format})`).join(', ')}` });
  return checks;
}

// a canned design for --fake: proves the bench, says nothing of Claude
const CANNED = (a) => `<say>Scripted.</say><artboard id="new-1" name="${a.kind === 'logo' ? 'Logo sheet' : 'Poster'}" format="${a.kind === 'logo' ? 'logo-sheet' : 'a3'}"><style>.sx-root{background:${a.colours[0] ?? '#f4f1ea'};font-family:${a.faces[0] ? `'${a.faces[0]}'` : 'Inter'},serif}</style><h1>${a.words[0] ?? 'Stand-in title'}</h1></artboard>`;

const report = {};
const lines = [`# Creative fidelity: discovery briefs designed by ${FAKE ? 'the SCRIPTED Claude (--fake: proves the bench only)' : 'Claude, through the design route'}`, '', `Briefs from ${BRIEFS}`, ''];
for (const id of ids) {
  const st = JSON.parse(readFileSync(join(BRIEFS, `state-${id}.json`), 'utf8'));
  const brief = existsSync(join(BRIEFS, `brief-${id}.txt`)) ? readFileSync(join(BRIEFS, `brief-${id}.txt`), 'utf8') : '';
  const a = asked(brief);
  const started = T.startFrom(T.conversationProject(st.mode ?? 'graphic', st.prompt ?? '', { modeBy: 'person', attachments: [] }), st, { systems: [], websiteSystems: [] });
  if (!started.ok || started.kind !== 'project' || !started.project.design) {
    report[id] = { ok: false, error: 'the brief did not become a design project (not a graphic, a logo or a board)' };
    lines.push(`## ${id}`, '', '_Not a design project: skipped._', '');
    continue;
  }
  const s = started.project.design;
  const words = T.start.firstRequest(s.kind);
  const body = { projectId: started.project.id, mode: 'write', words, doc: s.doc, kind: s.kind, format: s.format, memory: s.memory, turns: [], comments: [], assets: [], selection: null, answering: null, system: null, ...(ENGINE ? { engine: ENGINE } : {}) };
  if (FAKE) globalThis.__logosScript = [CANNED(a)];
  const t0 = Date.now();
  const r = await route.POST(new NextRequest('http://localhost/api/ux-v0/design', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/x-ndjson, application/json' }, body: JSON.stringify(body) }));
  const ms = Date.now() - t0;
  const raw = await r.text();
  const events = raw.trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const result = events.find((e) => e.type === 'result') ?? (r.headers.get('content-type')?.includes('json') ? { status: r.status, body: JSON.parse(raw || '{}') } : null);
  if (!result || result.status !== 200 || !result.body?.text) {
    report[id] = { ok: false, status: result?.status ?? r.status, error: result?.body?.error ?? raw.slice(0, 300), ms };
    lines.push(`## ${id}`, '', `**Failed** (${result?.status ?? r.status}): ${report[id].error}`, '');
    console.log(`${id}: failed (${report[id].status}) ${report[id].error}`);
    continue;
  }
  const answer = T.protocol.parseAnswer(result.body.text);
  const applied = T.apply.applyAnswer(s.doc, answer, { parse, format: s.format });
  const checks = judge(a, applied.doc);
  const u = result.body.usage ?? {};
  report[id] = { ok: checks.every((c) => c.ok), model: result.body.model, tier: result.body.tier, effort: result.body.effort, why: result.body.why, costUsd: u.cost ?? u.costUsd ?? null, ms, asked: a, checks, artboards: applied.doc.artboards.map((x) => ({ name: x.name, format: x.format, width: x.width, height: x.height })), failed: applied.failed };
  writeFileSync(join(OUT, `design-${id}.json`), JSON.stringify(applied.doc, null, 1));
  lines.push(`## ${id} — ${report[id].ok ? 'faithful' : 'NOT faithful'}`, '', `Answered by **${result.body.model}**${result.body.tier ? ` (${result.body.tier}` : ''}${result.body.effort ? `, ${result.body.effort} effort` : ''}${result.body.tier ? ')' : ''}${result.body.why?.length ? ` — ${result.body.why.join('; ')}` : ''}; ${ms} ms${report[id].costUsd != null ? `, US$${report[id].costUsd}` : ''}.`, '', ...checks.map((c) => `- ${c.ok ? '✓' : '✗'} ${c.check}: ${c.said}`), '');
  console.log(`${id}: ${report[id].ok ? 'faithful' : 'NOT faithful'} on ${result.body.model} ${result.body.tier ?? ''}/${result.body.effort ?? ''} — ${checks.map((c) => `${c.check} ${c.ok ? 'ok' : 'NO'}`).join(', ')} (${ms} ms)`);
}
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), fake: FAKE, engine: ENGINE, scenarios: report }, null, 1));
writeFileSync(join(OUT, 'fidelity.md'), lines.join('\n'));
const done = Object.values(report).filter((r) => r.checks);
console.log(`\n${done.filter((r) => r.ok).length} of ${done.length} designs faithful to their brief${FAKE ? ' (SCRIPTED Claude: this proves the bench, not Claude)' : ''}; ${Object.values(report).filter((r) => !r.checks).length} could not be made. Report: ${join(OUT, 'fidelity.md')}`);
process.exit(0);
