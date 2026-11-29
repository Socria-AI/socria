// SOCRIAUX DEVELOPER HANDOFF — lib/ux-v0/design/handoff.ts, bundled with esbuild, parsed with jsdom, zipped and unzipped
// with JSZip, the generated React components type-checked (tsc --strict) and rendered with React. With HANDOFF_BROWSER=1
// the pages are also opened in Chromium and their pictures, tokens and type checked as drawn (screenshots kept in
// test/.tmp/handoff).
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const here0 = dirname(fileURLToPath(import.meta.url));
const REPO = join(here0, '..');
const here = join(here0, '.tmp', 'handoff');
mkdirSync(here, { recursive: true });
const require = createRequire(join(REPO, 'package.json'));
const { JSDOM } = require('jsdom');
const JSZip = require('jszip');
const esbuild = require('esbuild');

await esbuild.build({ entryPoints: [join(REPO, 'lib/ux-v0/design/handoff.ts')], bundle: true, format: 'esm', platform: 'node', outfile: join(here, 'handoff.mjs'), tsconfig: join(REPO, 'tsconfig.json'), logLevel: 'error' });
const H = await import(`${pathToFileURL(join(here, 'handoff.mjs')).href}?t=${Date.now()}`);

let pass = 0;
let fail = 0;
const failures = [];
const ok = (name, cond, info = '') => {
  if (cond) pass++;
  else {
    fail++;
    failures.push(name);
    console.log('FAIL', name, typeof info === 'string' ? info.slice(0, 900) : JSON.stringify(info).slice(0, 900));
  }
};
const sec = (s) => console.log(`\n=== ${s} ===`);
const parse = (html) => new JSDOM(html).window.document;
const norm = (s) => s.replace(/\s+/g, ' ').trim();

// ── a real PNG (a warm 48×32 gradient) and an SVG logo as a percent-encoded data URL ──
function crc32(buf) {
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    let c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(w, h, px) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const [r, g, b] = px(x, y);
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = png(48, 32, (x, y) => [Math.round(240 - y * 3), Math.round(170 + x * 1.2), Math.round(90 + x + y)]);
const PNG_URL = `data:image/png;base64,${PNG.toString('base64')}`;
const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="8" fill="#1a1a2e"/><path d="M10 28V12h12a6 6 0 0 1 0 12h-6l8 4" stroke="#f7f3ec" stroke-width="3" fill="none"/></svg>';
const LOGO_URL = `data:image/svg+xml,${encodeURIComponent(LOGO_SVG)}`;

// ── the design ──
const TOKENS = `/* Rooms — shared styles */
:root {
  --color-ink: #1a1a2e;
  --color-paper: #f7f3ec;
  --color-accent: #e4572e;
  --color-muted: rgb(90 90 110);
  --accent-soft: var(--color-accent);
  --font-display: "Fraunces", Georgia, serif;
  --font-body: "Inter", system-ui, sans-serif;
  --weight-bold: 700;
  --size-display: 72px;
  --size-body: 1.125rem;
  --space-4: 16px;
  --space-8: 32px;
  --radius-card: 12px;
  --leading-tight: 1.1;
  --shadow-card: 0 8px 24px rgba(26, 26, 46, 0.12);
  --duration-fast: 160ms;
  --ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
  --measure: 60ch;
}
.btn{display:inline-block;padding:14px 28px;border-radius:999px;background:var(--color-accent);color:#fff;font:600 18px/1 var(--font-body);text-decoration:none}`;

const LANDING = `<style>
:root{background:var(--color-paper);color:var(--color-ink);font-family:var(--font-body)}
.top{display:flex;align-items:center;gap:12px;padding:32px 120px 0;font-weight:var(--weight-bold)}
.top img{width:40px;height:40px}
.hero{position:relative;padding:72px 120px 64px;min-height:520px}
.hero h1{font-family:var(--font-display);font-size:var(--size-display);line-height:var(--leading-tight);margin:0 0 24px;max-width:620px}
.hero p{font-size:var(--size-body);max-width:var(--measure);margin:0 0 32px;color:#5a5a6e;line-height:1.5}
.hero img{position:absolute;right:120px;top:72px;width:480px;height:320px;object-fit:cover;border-radius:var(--radius-card)}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-8);padding:0 120px 96px}
.card{background:#fff;border-radius:var(--radius-card);padding:var(--space-8);box-shadow:var(--shadow-card);animation:rise var(--duration-fast) var(--ease-out) both}
.card-title{font-family:var(--font-display);font-size:28px;margin:0 0 var(--space-4);color:var(--color-ink)}
.card-text{margin:0;line-height:1.5;color:#e4572e}
@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (max-width: 600px){.cards{grid-template-columns:1fr}}
@media (prefers-color-scheme: dark){.card{background:#222}}
</style>
<header class="top" data-sx="e1"><img src="asset:logo" alt="Rooms" data-sx="e2"><span data-sx="e3">Rooms</span></header>
<section class="hero" data-sx="e4">
<h1 data-sx="e5">Rooms for<br data-sx="e6">Living</h1>
<p data-sx="e7">Plan every room before you build — with the people who will live in it.</p>
<a class="btn" href="#start" data-sx="e8">Start planning</a>
<img src="asset:img1" alt="A sunlit living room" data-sx="e9">
</section>
<section class="cards" data-sx="e10">
<article class="card" data-sx="e11"><h3 class="card-title" data-sx="e12">Measure</h3><p class="card-text" data-sx="e13">Every wall, window and door, to the centimetre.</p></article>
<article class="card" data-sx="e14"><h3 class="card-title" data-sx="e15">Arrange</h3><p class="card-text" data-sx="e16">Move furniture &amp; light until it feels like home.</p></article>
<article class="card" data-sx="e17" style="translate: 0px 12px"><h3 class="card-title" data-sx="e18">Share</h3><p class="card-text" data-sx="e19">Invite family to comment on the plan.</p></article>
</section>`;

const POST = `<style>
.post{position:absolute;inset:0;background:var(--color-ink);color:var(--color-paper);padding:88px;display:flex;flex-direction:column;justify-content:space-between}
.post h2{font-family:var(--font-display);font-size:96px;line-height:1;margin:0;color:var(--color-paper)}
.post .tag{font-family:var(--font-body);font-weight:var(--weight-bold);font-size:24px;letter-spacing:.08em;text-transform:uppercase;color:var(--accent-soft)}
.post img{width:100%;height:400px;object-fit:cover;border-radius:var(--radius-card)}
.post .btn{align-self:flex-start}
</style>
<div class="post" data-sx="e1">
<span class="tag" data-sx="e2">New</span>
<h2 data-sx="e3">Rooms for Living</h2>
<img src="asset:img1" alt="A sunlit living room" data-sx="e4">
<a class="btn" href="#start" data-sx="e5">Start planning</a>
</div>`;

const landing = { id: 'ab1', name: 'Landing page', format: 'web-page', width: 1440, height: 1500, medium: 'web', html: LANDING, x: 0, y: 0 };
const post = { id: 'ab2', name: 'Launch post', format: 'instagram-square', width: 1080, height: 1080, medium: 'screen', html: POST, x: 1600, y: 0 };
const doc = { artboards: [landing, post], tokens: TOKENS };
const assets = new Map([
  ['img1', PNG_URL],
  ['logo', LOGO_URL],
  ['unused', PNG_URL],
]);
const measured = { ab2: { e1: { x: 0, y: 0, w: 1080, h: 1080 }, e2: { x: 88, y: 88, w: 61.5, h: 29 }, e3: { x: 88, y: 238.25, w: 904, h: 192 }, e4: { x: 88, y: 497, w: 904, h: 400 }, e5: { x: 88, y: 935, w: 211, h: 46 } } };
const computed = { ab2: { e5: { 'font-family': 'Inter, system-ui, sans-serif', 'font-size': '18px', 'font-weight': '600', color: 'rgb(255, 255, 255)', 'background-color': 'rgb(228, 87, 46)' }, e3: { 'font-family': 'Fraunces, Georgia, serif', 'font-size': '96px', 'font-weight': '400', color: 'rgb(247, 243, 236)', 'line-height': '96px', 'letter-spacing': 'normal', opacity: '1', position: 'static', 'background-color': 'rgba(0, 0, 0, 0)', width: '904px', height: '192px', margin: '0px', padding: '0px', display: 'block' } } };

// ── tokens ──
sec('tokensOf: every custom property, typed from its value');
const tokens = H.tokensOf(TOKENS);
const T = Object.fromEntries(tokens.map((t) => [t.name, t]));
ok('all 18 custom properties read, in order, values as written', tokens.length === 18 && tokens[0].name === '--color-ink' && T['--font-display'].value === '"Fraunces", Georgia, serif' && T['--accent-soft'].value === 'var(--color-accent)', tokens);
const expect = { '--color-ink': 'color', '--color-muted': 'color', '--accent-soft': 'color', '--font-display': 'fontFamily', '--font-body': 'fontFamily', '--weight-bold': 'fontWeight', '--size-display': 'dimension', '--size-body': 'dimension', '--space-4': 'dimension', '--radius-card': 'dimension', '--leading-tight': 'number', '--shadow-card': 'other', '--duration-fast': 'other', '--ease-out': 'other', '--measure': 'dimension' };
for (const [n, t] of Object.entries(expect)) ok(`${n} is ${t}`, T[n]?.type === t, T[n]);
ok('a class in the shared styles is no token', !tokens.some((t) => /btn/.test(t.name)));
ok('a theme in @media and a scoped variable are not default tokens', H.tokensOf(':root{--a:#fff}@media (prefers-color-scheme:dark){:root{--a:#000}}.card{--b:1px}').map((t) => `${t.name}=${t.value}`).join() === '--a=#fff');
ok('set twice: the later value, in its first place', H.tokensOf(':root{--a:#111;--b:2px}:root{--a:#222}').map((t) => `${t.name}=${t.value}`).join() === '--a=#222,--b=2px');

sec('dtcgOf: W3C design tokens');
const dt = H.dtcgOf(tokens);
const DTCG_TYPES = new Set(['color', 'dimension', 'fontFamily', 'fontWeight', 'duration', 'cubicBezier', 'number', 'shadow', 'strokeStyle', 'border', 'transition', 'gradient', 'typography']);
const leaves = [];
const walk = (o, path, groupType) => {
  for (const [k, v] of Object.entries(o)) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && '$value' in v) leaves.push({ path: [...path, k].join('.'), node: v, groupType });
    else if (v && typeof v === 'object') walk(v, [...path, k], v.$type ?? groupType);
  }
};
walk(JSON.parse(JSON.stringify(dt)), [], undefined);
ok('valid JSON with one leaf per token', leaves.length === tokens.length, leaves.map((l) => l.path));
ok('every leaf has $value; every typed leaf a W3C $type; untyped only in "other"', leaves.every((l) => '$value' in l.node && (l.node.$type ? DTCG_TYPES.has(l.node.$type) : l.path.startsWith('other.'))), leaves.filter((l) => !l.node.$type).map((l) => l.path));
ok('names are DTCG-safe (no $, {, }, . in a key)', leaves.every((l) => l.path.split('.').every((s) => s && !/[{}$.]/.test(s))));
const leaf = (p) => leaves.find((l) => l.path === p)?.node;
ok('a colour: colour object in sRGB with its hex', leaf('color.ink')?.$type === 'color' && leaf('color.ink').$value.colorSpace === 'srgb' && leaf('color.ink').$value.hex === '#1a1a2e' && leaf('color.ink').$value.components.length === 3, leaf('color.ink'));
ok('rgb() with spaces read as the same colour', leaf('color.muted')?.$value.hex === '#5a5a6e', leaf('color.muted'));
ok('a reference stays a reference, typed by what it leads to', leaf('color.accent-soft')?.$value === '{color.accent}' && leaf('color.accent-soft').$type === 'color', leaf('color.accent-soft'));
ok('a face list as an array of names', JSON.stringify(leaf('fontFamily.display')?.$value) === '["Fraunces","Georgia","serif"]', leaf('fontFamily.display'));
ok('a weight as a number', leaf('fontWeight.bold')?.$value === 700 && leaf('fontWeight.bold').$type === 'fontWeight', leaves.map((l) => l.path));
ok('px and rem dimensions as { value, unit }', JSON.stringify(leaf('dimension.size-display')?.$value) === '{"value":72,"unit":"px"}' && JSON.stringify(leaf('dimension.size-body')?.$value) === '{"value":1.125,"unit":"rem"}');
ok('a shadow as a W3C shadow, its colour a colour object with alpha', leaf('shadow.shadow-card')?.$type === 'shadow' && leaf('shadow.shadow-card').$value.color.alpha === 0.12 && leaf('shadow.shadow-card').$value.blur.value === 24, leaf('shadow.shadow-card'));
ok('a duration and an easing curve typed as such', leaf('duration.duration-fast')?.$value.value === 160 && JSON.stringify(leaf('cubicBezier.ease-out')?.$value) === '[0.2,0.8,0.2,1]');
ok('60ch (no W3C unit): kept as CSS text without a type, and said why', leaf('other.measure')?.$value === '60ch' && !leaf('other.measure').$type && /px or rem/.test(leaf('other.measure').$description ?? ''), leaf('other.measure'));
ok('every token keeps its CSS name', leaves.every((l) => /^--/.test(l.node.$extensions?.['com.socriaux']?.cssVariable ?? '')));
{
  const d2 = H.dtcgOf(H.tokensOf(':root{--ink:#111;--ink-soft:#444;--color-ink:#222;--a:var(--b);--b:var(--a);--c:var(--nowhere, 4px);--d:oklch(0.7 0.15 30)}'));
  const all = [];
  walk(d2, [], undefined);
  const flat = JSON.stringify(d2);
  ok('a token and a token named after it (--ink, --ink-soft) are both kept', /"#111111"/.test(flat) && /"#444444"/.test(flat) && /"#222222"/.test(flat), d2);
  ok('references that go round in a circle are CSS text, said', /circle/.test(JSON.stringify(d2.other ?? {})), d2.other);
  ok('a reference to nothing with a fallback: the fallback, said', d2.dimension?.c?.$value?.value === 4 && /fallback/.test(d2.dimension.c.$description), d2.dimension);
  ok('a colour written in oklch: converted to sRGB, said', d2.color?.d?.$value?.colorSpace === 'srgb' && /converted to sRGB/.test(d2.color.d.$description ?? ''), d2.color?.d);
  void all;
}

sec('the Tailwind theme');
const files = H.handoffFiles({ doc, name: 'Rooms', assets, measured, computed }, parse);
const F = new Map(files.map((f) => [f.path, f.data]));
{
  const mod = { exports: {} };
  new Function('module', String(F.get('tokens/tailwind.theme.js')))(mod);
  const th = mod.exports;
  ok('evaluates as a module; colours as var() with their value as fallback', th.colors?.ink === 'var(--color-ink, #1a1a2e)' && th.colors?.['accent-soft'] === 'var(--accent-soft, #e4572e)', th.colors);
  ok('faces, weights, type sizes, radii, spacing, line heights, shadows, durations placed', th.fontFamily?.display === 'var(--font-display, "Fraunces", Georgia, serif)' && th.fontWeight?.bold && th.fontSize?.display === 'var(--size-display, 72px)' && th.borderRadius?.card && th.spacing?.['4'] === 'var(--space-4, 16px)' && th.lineHeight?.tight && th.boxShadow?.card && th.transitionDuration?.fast && th.transitionTimingFunction?.out, th);
  ok('the measure (60ch) has no sure Tailwind scale... placed in spacing as a size', th.spacing?.measure === 'var(--measure, 60ch)', th.spacing);
}

// ── components ──
sec('componentsOf: the parts the design repeats');
const comps = H.componentsOf(doc, parse);
const card = comps.find((c) => c.name === 'Card');
const btn = comps.find((c) => c.name === 'Btn');
ok('the card is found: 3 uses, on the landing page', card && card.count === 3 && card.artboards.join() === 'ab1', comps.map((c) => [c.name, c.count, c.artboards]));
ok('its title and text are part of it, not components of their own', !comps.some((c) => /CardTitle|CardText/.test(c.name)), comps.map((c) => c.name));
ok('the button, once on each artboard, is found across artboards', btn && btn.count === 2 && btn.artboards.join() === 'ab1,ab2', comps.map((c) => [c.name, c.count, c.artboards]));
ok('nothing else is called a component', comps.length === 2, comps.map((c) => c.name));
ok('its HTML: the markup of its first use, ids out, words exact', /<article class="card"><h3 class="card-title">Measure<\/h3><p class="card-text">Every wall, window and door, to the centimetre\.<\/p><\/article>/.test(card.html) && !/data-sx/.test(card.html), card.html);
ok('its CSS: the rules that name its classes, as written, with its keyframes; the dark-mode rule kept in its @media', /\.card \{[\s\S]*box-shadow: var\(--shadow-card\)/.test(card.css) && /\.card-title \{/.test(card.css) && /\.card-text \{[\s\S]*color: #e4572e/.test(card.css) && /@keyframes rise/.test(card.css) && /@media \(prefers-color-scheme: dark\) \{\s*\.card \{/.test(card.css) && !/\.hero/.test(card.css), card.css);
ok('the button\'s CSS comes from the shared styles (tokens.css)', /from tokens\/tokens\.css[\s\S]*\.btn \{[\s\S]*background: var\(--color-accent\)/.test(btn.css), btn.css);
ok('its TSX says what its props are (words: no pictures, no links here)', /its words are props\./.test(card.tsx) && !/links/.test(card.tsx.split('import')[0]) && /where its links lead are props/.test(btn.tsx), [card.tsx.split('import')[0], btn.tsx.split('import')[0]]);
ok('its TSX: words as props, the one that differs only by position noted', /export function Card\(\{ heading, text \}: CardProps\)/.test(card.tsx) || /export function Card\(\{ title, text \}: CardProps\)/.test(card.tsx), card.tsx);
ok('…the inline translate of one use is not baked in, and said', !/translate/.test(card.tsx.split('export function')[1]) && /inline styles \(positions set on the canvas\)/.test(card.tsx), card.tsx);
ok('…how the design uses it, use by use', /<Card title="Measure" text="Every wall, window and door, to the centimetre\." \/>/.test(card.tsx) && /<Card title="Arrange" text=\{?"Move furniture & light until it feels like home\."\}? \/>/.test(card.tsx), card.tsx);
ok('the button: href and label as props with the shared values as defaults', /href = "#start"/.test(btn.tsx) && /label = "Start planning"/.test(btn.tsx), btn.tsx);
for (const c of comps) {
  try {
    await esbuild.transform(c.tsx, { loader: 'tsx', jsx: 'automatic' });
    ok(`${c.name}.tsx compiles (esbuild, tsx)`, true);
  } catch (e) {
    ok(`${c.name}.tsx compiles (esbuild, tsx)`, false, String(e));
  }
}

// ── specs ──
sec('specOf / specMarkdown');
const sl = H.specOf(landing, TOKENS, parse);
const S = Object.fromEntries(sl.map((s) => [s.id, s]));
ok('every element on the artboard (a <br> is part of its text), with its id and tag', sl.length === 18 && !S.e6 && S.e5.tag === 'h1' && S.e11.classes === 'card', sl.map((s) => s.id));
ok('the h1: its words with the line break, its face as a token it uses', S.e5.text === 'Rooms for\nLiving' && S.e5.css['font-family'] === 'var(--font-display)' && S.e5.tokens['font-family'] === 'var(--font-display)' && S.e5.tokens['font-size'] === 'var(--size-display)', S.e5);
ok('…its colour inherited from the root, with the token', S.e5.css.color === 'var(--color-ink)' && S.e5.inherited?.includes('color') && S.e5.tokens.color === 'var(--color-ink)', S.e5);
ok('a colour written out that equals a token: matched, and said to be the same value (not used)', S.e13.css.color === '#e4572e' && S.e13.tokens.color === 'var(--color-accent)' && S.e13.sameValue?.join() === 'color', S.e13);
ok('a token named with var() is not "same value"', !S.e5.sameValue, S.e5);
ok('rgb(90 90 110) as a token matches #5a5a6e written out', S.e7.tokens.color === 'var(--color-muted)', S.e7);
ok('the body face reaches the card text by inheritance, with its token', S.e13.css['font-family'] === 'var(--font-body)' && S.e13.tokens['font-family'] === 'var(--font-body)', S.e13);
ok('a media query judged at the artboard\'s size (max-width: 600px is not applied at 1440)', S.e10.css['grid-template-columns'] === 'repeat(3,1fr)', S.e10.css);
ok('the dark-mode rule cannot be judged: left out of the card\'s styles', S.e11.css.background === '#fff', S.e11.css);
ok('a shared class (.btn in tokens.css) styles its element; shorthand font read whole', S.e8.css.background === 'var(--color-accent)' && /var\(--font-body\)/.test(S.e8.css.font) && S.e8.tokens.font === 'var(--font-body)', S.e8);
ok('an inline style wins and is listed', S.e17.css.translate === '0px 12px', S.e17.css);
ok('a picture says what it shows', S.e9.attrs?.src === 'asset:img1' && S.e9.attrs?.alt === 'A sunlit living room', S.e9);
ok('nothing measured: no boxes, CSS as written', sl.every((s) => !s.box && s.from === 'written'));
const md = H.specMarkdown(landing, sl);
ok('the spec says boxes were not measured', /Boxes were not measured/.test(md) && /not measured/.test(md), md.slice(0, 1200));
ok('…and that one rule could not be judged', /1 rule sits under a condition that cannot be judged/.test(md), md.slice(0, 1500));
ok('…lists tokens used, values that are no token, every element', /## Tokens on this artboard/.test(md) && /`--font-display`/.test(md) && /## Values written out that are no token/.test(md) && /`#fff`/.test(md) && (md.match(/^### /gm) ?? []).length === 18, md.slice(0, 3000));
ok('…shows text exactly, Markdown-safe', /Move furniture & light until it feels like home\./.test(md) && /Rooms for<br>Living/.test(md), md);
const sp = H.specOf(post, TOKENS, parse, measured.ab2, computed.ab2);
const P = Object.fromEntries(sp.map((s) => [s.id, s]));
ok('measured boxes are carried', P.e3.box?.y === 238.25 && P.e1.box?.w === 1080, P.e3);
ok('computed styles: initial values and box sizes left out', P.e3.from === 'computed' && P.e3.css['font-size'] === '96px' && P.e3.css.color === 'rgb(247, 243, 236)' && !('opacity' in P.e3.css) && !('width' in P.e3.css) && !('display' in P.e3.css) && !('background-color' in P.e3.css), P.e3.css);
ok('…tokens from what the design wrote (var) for computed values, as uses', P.e3.tokens['font-family'] === 'var(--font-display)' && P.e3.tokens.color === 'var(--color-paper)' && !P.e3.sameValue, P.e3);
ok('…a token named in a shorthand (font, background) is used by the computed longhand, not just equal', P.e5.tokens['font-family'] === 'var(--font-body)' && P.e5.tokens['background-color'] === 'var(--color-accent)' && P.e5.sameValue?.join() === 'font-size' && P.e5.tokens['font-size'] === 'var(--size-body)', P.e5);
ok('an element without computed styles keeps the CSS as written: an alias token named as written', P.e2.from === 'written' && P.e2.tokens.color === 'var(--accent-soft)' && P.e2.tokens['font-weight'] === 'var(--weight-bold)', P.e2);
const mdp = H.specMarkdown(post, sp);
ok('the post\'s spec says boxes were measured, and gives them', /Boxes\*\* were measured in the browser/.test(mdp) && /x 88 · y 238\.3 · 904 × 192 px/.test(mdp), mdp.slice(0, 2500));
ok('…a computed value the design names as a token is shown as used; a white written nowhere as a token is listed', /\| font-family \| `Fraunces, Georgia, serif` \| `--font-display` \|/.test(mdp) && /colour `rgb\(255, 255, 255\)`/.test(mdp), mdp);
{
  // computed styles matched by value when nothing was written as a token
  const a = { id: 'x', name: 'X', format: 'custom', width: 400, height: 300, medium: 'screen', html: '<p data-sx="e1" style="color:#1a1a2e">Hi</p>', x: 0, y: 0 };
  const s = H.specOf(a, TOKENS, parse, undefined, { e1: { color: 'rgb(26, 26, 46)', 'font-size': '16px' } });
  ok('a computed colour equal to a token is matched to it', s[0].tokens.color === 'var(--color-ink)', s[0]);
}

sec('specificity, as browsers count it');
const spc = (s) => H.specificity(s).join(',');
ok('#a .b c → 1,1,1', spc('#a .b c') === '1,1,1');
ok(':is(#a, .b) p → 1,0,1; :where(#a) p → 0,0,1', spc(':is(#a, .b) p') === '1,0,1' && spc(':where(#a) p') === '0,0,1');
ok('a::before → 0,0,2; li:nth-child(2n+1 of .x) → 0,2,1; [type="a b"].c → 0,2,0', spc('a::before') === '0,0,2' && spc('li:nth-child(2n+1 of .x)') === '0,2,1' && spc('[type="a b"].c') === '0,2,0');
{
  const a = { id: 'x', name: 'X', format: 'custom', width: 400, height: 300, medium: 'screen', html: '<style>#t{color:red}.a.b{color:blue}p{color:green!important}.a{font-size:20px}</style><p id="t" class="a b" data-sx="e1">x</p>', x: 0, y: 0 };
  const s = H.specOf(a, '', parse)[0];
  ok('the cascade: !important beats an id, an id beats classes', s.css.color === 'green !important' && s.css['font-size'] === '20px', s.css);
  const b = { ...a, html: '<style>.a{margin-top:8px}.a{margin:0}.b{padding:0}.b{padding-left:4px}</style><p class="a b" data-sx="e1">x</p>' };
  const sb = H.specOf(b, '', parse)[0];
  ok('a later shorthand resets its longhands; a later longhand stays beside its shorthand', !('margin-top' in sb.css) && sb.css.margin === '0' && sb.css.padding === '0' && sb.css['padding-left'] === '4px', sb.css);
}

// ── the package ──
sec('handoffFiles: the package');
const paths = files.map((f) => f.path);
const want = ['README.md', 'fonts.md', 'tokens/tokens.css', 'tokens/tokens.json', 'tokens/tailwind.theme.js', 'artboards/landing-page/index.html', 'artboards/landing-page/styles.css', 'artboards/launch-post/index.html', 'artboards/launch-post/styles.css', 'spec/landing-page.md', 'spec/launch-post.md', 'components/Card.html', 'components/Card.css', 'components/Card.tsx', 'components/Btn.html', 'components/Btn.css', 'components/Btn.tsx', 'assets/img1.png', 'assets/logo.svg'];
ok('every file of the layout is there', want.every((p) => paths.includes(p)), want.filter((p) => !paths.includes(p)));
ok('only the pictures the design uses (not "unused"), no duplicate paths, every path safe', !paths.some((p) => /unused/.test(p)) && new Set(paths).size === paths.length && paths.every((p) => !p.startsWith('/') && !p.includes('..') && /^[\w./-]+$/.test(p)), paths);
ok('tokens.css is the design\'s, exactly', String(F.get('tokens/tokens.css')).includes(TOKENS.trim()));
ok('tokens.json parses', (() => { try { return JSON.parse(F.get('tokens/tokens.json')).color.ink.$value.hex === '#1a1a2e'; } catch { return false; } })());
const png1 = F.get('assets/img1.png');
ok('the PNG is decoded to its real bytes (signature, and byte for byte)', png1 instanceof Uint8Array && [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => png1[i] === b) && Buffer.from(png1).equals(PNG));
ok('the SVG (percent-encoded, not base64) is decoded to its markup', new TextDecoder().decode(F.get('assets/logo.svg')) === LOGO_SVG);
for (const [a, slug] of [[landing, 'landing-page'], [post, 'launch-post']]) {
  const html = String(F.get(`artboards/${slug}/index.html`));
  const d = parse(html);
  const src = parse(`<body>${a.html}</body>`);
  for (const s of Array.from(src.querySelectorAll('style'))) s.remove();
  const texts = [];
  const tw = src.createTreeWalker(src.body, 4);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.textContent.trim()) texts.push(norm(n.textContent));
  const body = norm(d.body.textContent);
  ok(`${slug}: the page parses, holds every text of the artboard exactly`, texts.length >= 3 && texts.every((t) => body.includes(t)), texts.filter((t) => !body.includes(t)));
  ok(`${slug}: no canvas ids, no <style> left in the markup, one root`, !/data-sx/.test(html) && !d.body.querySelector('style') && d.querySelectorAll('.sx-root').length === 1);
  ok(`${slug}: links its faces, the tokens and its styles, in that order`, /fonts\.googleapis\.com\/css2\?family=Fraunces/.test(html) && html.indexOf('tokens/tokens.css') < html.indexOf('styles.css') && /<link rel="stylesheet" href="\.\.\/\.\.\/tokens\/tokens\.css">/.test(html));
  ok(`${slug}: pictures referenced from ../../assets`, d.querySelector('img[src="../../assets/img1.png"]') && !/asset:/.test(html));
  const css = String(F.get(`artboards/${slug}/styles.css`));
  ok(`${slug}: styles.css has the page, then the design's own styles read against .sx-root`, /\.sx-root\{position:relative;width:\d+px/.test(css) && (slug === 'landing-page' ? /\.sx-root\{background:var\(--color-paper\)/.test(css) && /@keyframes rise/.test(css) : /\.post\{/.test(css)), css.slice(0, 1500));
}
ok('a web page fits the device; a post is its own size', /width=device-width/.test(F.get('artboards/landing-page/index.html')) && /content="width=1080, initial-scale=1"/.test(F.get('artboards/launch-post/index.html')));
const readme = String(F.get('README.md'));
ok('README: folders, artboards, components, pictures', /## What is here/.test(readme) && /\| Landing page \| Web page \(desktop\) \| 1440 × 1500 px/.test(readme) && /\| Card \| 3 \| Landing page \|/.test(readme) && /\| Btn \| 2 \| Landing page, Launch post \|/.test(readme) && /assets\/img1\.png/.test(readme), readme);
ok('README: lists the fonts with their licences and sources', /\*\*Fraunces\*\* — from Google Fonts[^\n]*open licence[^\n]*Landing page, Launch post/.test(readme) && /\*\*Inter\*\*/.test(readme) && /fonts\.md/.test(readme), readme);
ok('README: says what was measured and what written', /measured in the browser for 1 of 2 artboards/.test(readme) && /as the browser computed them on 1 of 2 artboards/.test(readme), readme);
ok('README: its examples are the design\'s own tokens', /`var\(--color-ink\)`/.test(readme) && /`--accent-soft` is `\{color\.accent\}`/.test(readme) && /`bg-ink`, `font-display`, `p-4`/.test(readme), readme.split('## Using the tokens')[1]);
ok('README: how to use the tokens, and what is approximate', /## Using the tokens/.test(readme) && /tailwind\.config\.js/.test(readme) && /## What is approximate/.test(readme) && /1 rule under conditions/.test(readme), readme);
const fontsMd = String(F.get('fonts.md'));
ok('fonts.md: each face, where used, its stylesheet and licence', /## Fraunces/.test(fontsMd) && /https:\/\/fonts\.google\.com\/specimen\/Fraunces/.test(fontsMd) && /SIL Open Font License/.test(fontsMd) && /## Inter/.test(fontsMd) && /Weights it has: 100–900 \(variable\)/.test(fontsMd), fontsMd);
ok('the spec files point at their pages', /\.\.\/artboards\/landing-page\/index\.html/.test(F.get('spec/landing-page.md')));
ok('components in the package refer to pictures in ../assets (none here) and keep words exact', /Every wall, window and door/.test(F.get('components/Card.html')));

sec('edge cases');
{
  const same = { ...post, id: 'ab3', html: '<p data-sx="e1">One</p>' };
  const odd = { ...post, id: 'ab4', name: 'Café — menu!', html: '<p data-sx="e1">Two</p><img data-sx="e2" src="asset:nope"><script>alert(1)</script><p data-sx="e3" onclick="x()">Three</p>' };
  const blank = { ...post, id: 'ab5', name: '???', html: '<p data-sx="e1">Four</p>' };
  const con = { ...post, id: 'ab6', name: 'CON', html: '<p data-sx="e1">Five</p>' };
  const f2 = H.handoffFiles({ doc: { artboards: [post, same, odd, blank, con], tokens: '' }, name: 'Edge', assets: new Map() }, parse);
  const p2 = f2.map((f) => f.path);
  ok('same names get unique folders; accents kept as letters; a name with no letters uses the id; reserved names avoided', ['artboards/launch-post/index.html', 'artboards/launch-post-2/index.html', 'artboards/cafe-menu/index.html', 'artboards/ab5/index.html', 'artboards/con-artboard/index.html'].every((p) => p2.includes(p)), p2);
  const oddHtml = String(f2.find((f) => f.path === 'artboards/cafe-menu/index.html').data);
  ok('scripts and handlers never reach a page', !/<script|onclick/.test(oddHtml) && /Three/.test(oddHtml), oddHtml);
  const r2 = String(f2.find((f) => f.path === 'README.md').data);
  ok('a picture the design refers to but that was not handed over is said missing; the reference kept as written', /Missing:[^\n]*`asset:nope` \(on Café — menu!\)/.test(r2) && /src="asset:nope"/.test(oddHtml), r2);
  ok('no tokens: tokens.css says so, tokens.json is an empty object, no components folder', /has no shared tokens/.test(String(f2.find((f) => f.path === 'tokens/tokens.css').data)) && String(f2.find((f) => f.path === 'tokens/tokens.json').data).trim() === '{}' && !p2.some((p) => p.startsWith('components/')) && /No repeated part was found/.test(r2));
  ok('nothing measured anywhere: README says so', /not measured: no browser measured the artboards/.test(r2), r2);
  // root rules of the shared styles reach the artboard as SocriaUX draws them
  const f3 = H.handoffFiles({ doc: { artboards: [post], tokens: 'body{background:#f0e;margin:0}:root{--x:1px}.k{color:red}' }, name: 'Root', assets: new Map() }, parse);
  const css3 = String(f3.find((f) => f.path === 'artboards/launch-post/styles.css').data);
  ok('a body rule in tokens.css is written again for .sx-root (custom properties are not)', /from tokens\/tokens\.css[\s\S]*\.sx-root \{\s*background: #f0e;\s*margin: 0;\s*\}/.test(css3) && !/--x/.test(css3), css3);
  // a component whose uses show different icons and pictures
  const icons = `<style>.f{padding:8px}</style>${[1, 2].map((i) => `<div class="f" data-sx="e${i}0"><svg viewBox="0 0 10 10" data-sx="e${i}1"><path d="M${i} 0L10 10" stroke-width="2" data-sx="e${i}2"></path></svg><img class="f-pic" src="asset:p${i}" alt="Pic ${i}" data-sx="e${i}3"><b data-sx="e${i}4">Feature ${i}</b> <i data-sx="e${i}5">more</i></div>`).join('')}`;
  const cx = H.componentsOf({ artboards: [{ ...post, html: icons }], tokens: '' }, parse, { asset: (id) => `../assets/${id}.png` });
  const fx = cx.find((c) => c.name === 'F');
  ok('different drawings are passed in whole (ReactNode) with the first as default; pictures as props', fx && /icon\?: ReactNode/.test(fx.tsx) && /icon = <svg viewBox="0 0 10 10"><path d="M1 0L10 10" strokeWidth="2" \/><\/svg>/.test(fx.tsx) && /src=\{picSrc\}/.test(fx.tsx) && /alt=\{picAlt\}/.test(fx.tsx), fx?.tsx);
  ok('a space between two inline elements survives as {\' \'}', fx && /\{' '\}/.test(fx.tsx), fx?.tsx);
  ok('picture paths resolved where the files sit', fx && /<F picSrc="\.\.\/assets\/p1\.png" picAlt="Pic 1" strong="Feature 1" \/>/.test(fx.tsx), fx?.tsx);
  try {
    await esbuild.transform(fx.tsx, { loader: 'tsx', jsx: 'automatic' });
    ok('…and it compiles', true);
  } catch (e) {
    ok('…and it compiles', false, String(e));
  }
}

sec('the company\'s own fonts, pictures in tokens, ids named by styles, drawings with words, cleaning');
{
  writeFileSync(join(here, 'entry-own.ts'), `export * from '${REPO}/lib/ux-v0/design/handoff';\nexport { setOwnFonts } from '${REPO}/lib/ux-v0/design/typefaces';\n`);
  await esbuild.build({ entryPoints: [join(here, 'entry-own.ts')], bundle: true, format: 'esm', platform: 'node', outfile: join(here, 'handoff-own.mjs'), tsconfig: join(REPO, 'tsconfig.json'), logLevel: 'error' });
  const O = await import(`${pathToFileURL(join(here, 'handoff-own.mjs')).href}?t=${Date.now()}`);
  const FONT = Buffer.from('wOF2-not-a-real-font-but-real-bytes');
  O.setOwnFonts([{ family: 'Northlight Grotesk', weight: 700, italic: false, data: `data:font/woff2;base64,${FONT.toString('base64')}`, format: 'woff2', licence: 'Licensed to Rooms Ltd for its websites and apps' }]);
  const a = { ...post, id: 'ownab', name: 'Own face', html: '<style>h2{font-family:"Northlight Grotesk",sans-serif;font-weight:700}</style><h2 data-sx="e1">Ours</h2>' };
  const b = { ...post, id: 'other', name: 'Library face', html: '<style>h2{font-family:Inter}</style><h2 data-sx="e1">Theirs</h2>' };
  const f = O.handoffFiles({ doc: { artboards: [a, b], tokens: '' }, name: 'Own', assets: new Map() }, parse);
  const G = new Map(f.map((x) => [x.path, x.data]));
  ok('the company\'s font file is in fonts/, byte for byte, with its @font-face', G.get('fonts/northlight-grotesk-700.woff2') && Buffer.from(G.get('fonts/northlight-grotesk-700.woff2')).equals(FONT) && /font-family: 'Northlight Grotesk';\s*font-weight: 700;[\s\S]*src: url\(northlight-grotesk-700\.woff2\) format\('woff2'\)/.test(G.get('fonts/fonts.css')), [...G.keys()]);
  ok('the page set in it links fonts/fonts.css; the one that is not, does not', /href="\.\.\/\.\.\/fonts\/fonts\.css"/.test(G.get('artboards/own-face/index.html')) && !/fonts\.css/.test(G.get('artboards/library-face/index.html')));
  ok('fonts.md gives its licence as the file states it, and says the licence decides', /Licensed to Rooms Ltd for its websites and apps/.test(G.get('fonts.md')) && /check it before you ship them/.test(G.get('fonts.md')), G.get('fonts.md'));
  ok('README: the own face, and the fonts/ folder', /\*\*Northlight Grotesk\*\* — the company’s own font file/.test(G.get('README.md')) && /\| `fonts\/` \|/.test(G.get('README.md')), G.get('README.md'));
  O.setOwnFonts([]);
  const unknown = O.handoffFiles({ doc: { artboards: [{ ...a, html: '<style>h2{font-family:"Northlight Grotesk",sans-serif}</style><h2 data-sx="e1">Ours</h2>' }], tokens: '' }, name: 'Gone', assets: new Map() }, parse);
  ok('a face neither in the library nor given as a file is said to draw in a fallback', /not available: drawn in a fallback face/.test(unknown.find((x) => x.path === 'README.md').data) && /Source: none/.test(unknown.find((x) => x.path === 'fonts.md').data));
}
{
  const f = H.handoffFiles({ doc: { artboards: [{ ...post, html: '<style>.p{background:var(--hero) center/cover}</style><div class="p" data-sx="e1">x</div>' }], tokens: ':root{--hero:url(asset:img1)}' }, name: 'T', assets }, parse);
  ok('a picture the tokens refer to: decoded, and tokens.css points at it', /url\(\.\.\/assets\/img1\.png\)/.test(f.find((x) => x.path === 'tokens/tokens.css').data) && f.some((x) => x.path === 'assets/img1.png'));
  const g = H.handoffFiles({ doc: { artboards: [{ ...post, html: '<style>[data-sx="e2"]{color:red}</style><p data-sx="e1">a</p><p data-sx="e2">b</p>' }], tokens: '' }, name: 'I', assets }, parse);
  ok('styles that name canvas ids keep them on that page, and say so', /data-sx="e2"/.test(g.find((x) => x.path === 'artboards/launch-post/index.html').data) && /keep the ids/.test(g.find((x) => x.path === 'README.md').data));
  const sv = H.specOf({ ...post, html: '<svg data-sx="e1" viewBox="0 0 100 20"><text data-sx="e2" x="0" y="15">Rooms <tspan data-sx="e3">Ltd</tspan></text></svg>' }, '', parse);
  ok('an inline drawing is one entry, its words its text', sv.length === 1 && sv[0].tag === 'svg' && sv[0].text === 'Rooms Ltd', sv);
  const dirty = H.componentsOf({ artboards: [{ ...post, html: '<div class="x" data-sx="e1" onclick="steal()"><b data-sx="e2">A</b></div><div class="x" data-sx="e3" onclick="steal()"><b data-sx="e4">B</b><script>alert(1)</script></div>' }], tokens: '' }, parse);
  ok('a component is made from the cleaned markup: no handler, no script', dirty.length === 1 && !/onclick|steal|script/i.test(dirty[0].html + dirty[0].tsx), dirty[0]);
  const pseudo = H.specOf({ ...post, html: '<style>::selection{color:red}.q::before{content:"“"}.q:hover::after{content:"x"}</style><p class="q" data-sx="e1">Hi</p>' }, '', parse);
  ok('::before is listed with its element; ::selection and a hover-only pseudo-element are not', pseudo[0].css['::before content'] === '"“"' && !Object.keys(pseudo[0].css).some((k) => /selection|after/.test(k)), pseudo[0].css);
}

// ── the generated components: type-checked and rendered ──
sec('the generated components, type-checked and rendered with React');
const out = join(here, 'out');
rmSync(out, { recursive: true, force: true });
const zip = await H.handoffZip(files);
ok('handoffZip gives bytes in Node', zip instanceof Uint8Array && zip.length > 1000);
const z = await JSZip.loadAsync(zip);
const inZip = Object.keys(z.files).filter((p) => !z.files[p].dir);
ok('the zip opens with every path', inZip.length === files.length && files.every((f) => inZip.includes(f.path)), inZip);
for (const p of inZip) {
  const target = join(out, p);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, await z.file(p).async('nodebuffer'));
}
ok('the PNG comes back out of the zip byte for byte', readFileSync(join(out, 'assets/img1.png')).equals(PNG));
ok('the text files come back as written (UTF-8)', readFileSync(join(out, 'README.md'), 'utf8') === readme && readFileSync(join(out, 'components/Card.tsx'), 'utf8') === String(F.get('components/Card.tsx')));
{
  const tsconfig = { compilerOptions: { strict: true, jsx: 'react-jsx', module: 'esnext', moduleResolution: 'bundler', target: 'es2022', noEmit: true, skipLibCheck: true, types: [], baseUrl: '.', paths: { react: [`${REPO}/node_modules/@types/react/index.d.ts`], 'react/jsx-runtime': [`${REPO}/node_modules/@types/react/jsx-runtime.d.ts`] } }, files: comps.map((c) => `components/${c.name}.tsx`) };
  writeFileSync(join(out, 'tsconfig.json'), JSON.stringify(tsconfig));
  try {
    execSync(`${REPO}/node_modules/.bin/tsc -p ${join(out, 'tsconfig.json')}`, { stdio: 'pipe' });
    ok('the components type-check (tsc --strict, React types)', true);
  } catch (e) {
    ok('the components type-check (tsc --strict, React types)', false, String(e.stdout ?? e));
  }
  rmSync(join(out, 'tsconfig.json'));
  writeFileSync(join(here, 'render-entry.jsx'), `import { renderToStaticMarkup } from 'react-dom/server';\nimport { createElement } from 'react';\nimport Card from './out/components/Card.tsx';\nimport Btn from './out/components/Btn.tsx';\nexport const card = (p) => renderToStaticMarkup(createElement(Card, p));\nexport const btn = (p) => renderToStaticMarkup(createElement(Btn, p));\n`);
  await esbuild.build({ entryPoints: [join(here, 'render-entry.jsx')], bundle: true, format: 'cjs', platform: 'node', outfile: join(here, 'render.cjs'), loader: { '.css': 'empty' }, jsx: 'automatic', nodePaths: [`${REPO}/node_modules`], logLevel: 'error' });
  const R = createRequire(import.meta.url)(join(here, 'render.cjs'));
  const firstCard = parse(`<body>${LANDING}</body>`).querySelector('.card');
  const strip = (h) => { const d = parse(`<body>${h}</body>`); for (const e of d.querySelectorAll('[data-sx]')) e.removeAttribute('data-sx'); return d.body.innerHTML; };
  ok('Card rendered with its first use\'s words is that use\'s markup exactly', R.card({ title: 'Measure', text: 'Every wall, window and door, to the centimetre.' }) === strip(firstCard.outerHTML), R.card({ title: 'Measure', text: 'Every wall, window and door, to the centimetre.' }));
  ok('Btn rendered with no props is the design\'s button', R.btn({}) === '<a class="btn" href="#start">Start planning</a>', R.btn({}));
}

// ── one page in a browser ──
if (process.env.HANDOFF_BROWSER === '1') {
  sec('a page in Chromium');
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    for (const [slug, w, h] of [['landing-page', 1440, 900], ['launch-post', 1080, 1080]]) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      // (offline: the faces' stylesheet is not fetched, so the fallbacks draw — the page must still read as the design)
      await page.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()));
      await page.goto(pathToFileURL(join(out, `artboards/${slug}/index.html`)).href, { waitUntil: 'load' });
      await page.waitForTimeout(400);
      const facts = await page.evaluate(() => {
        const root = document.querySelector('.sx-root');
        const imgs = [...document.images].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 }));
        const bg = getComputedStyle(root).backgroundColor;
        const h1 = document.querySelector('h1, h2');
        return { w: root.getBoundingClientRect().width, h: root.getBoundingClientRect().height, imgs, bg, h1: h1 && getComputedStyle(h1).fontSize, tokens: getComputedStyle(root).getPropertyValue('--color-accent').trim(), cards: document.querySelectorAll('.card').length, cardCols: document.querySelector('.cards') ? getComputedStyle(document.querySelector('.cards')).gridTemplateColumns : '' };
      });
      ok(`${slug}: drawn at its designed width, its tokens and styles loaded`, facts.w === w && facts.tokens === '#e4572e', facts);
      ok(`${slug}: every picture loaded from ../../assets`, facts.imgs.length > 0 && facts.imgs.every((i) => i.ok), facts.imgs);
      ok(`${slug}: the root drawn as the design draws it`, slug === 'landing-page' ? facts.bg === 'rgb(247, 243, 236)' && facts.h1 === '72px' && facts.cards === 3 && facts.cardCols.split(' ').length === 3 : facts.h === 1080 && facts.h1 === '96px', facts);
      await page.screenshot({ path: join(here, `${slug}.png`), fullPage: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
  ok('screenshots written', existsSync(join(here, 'landing-page.png')) && existsSync(join(here, 'launch-post.png')));
}

console.log(`\n${pass} passed, ${fail} failed${fail ? `\nFailed: ${failures.join(' | ')}` : ''}`);
process.exit(fail ? 1 : 0);
