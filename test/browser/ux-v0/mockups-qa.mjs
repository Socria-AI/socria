// test/browser/ux-v0/mockups-qa.mjs — the drawn mockups (lib/ux-v0/design/mockups.ts) in a real browser.
//
// Every scene is drawn three times (a design of the proportions it suits, a 1080 × 1350 post, a dark design with no
// ground given); where the design's corner markers must land is computed independently (the homography, the cylinder)
// and the drawn picture is checked there; the projective maths is checked on random quads; seams, sizes and errors are
// checked. Contact sheets of every scene are written for a person to look at.
//
//   node test/browser/ux-v0/mockups-qa.mjs            (pictures in $UXV0_OUT/mockups-qa/)
// Browser check for lib/ux-v0/design/mockups.ts: bundles it, opens it in Chromium, renders every scene, and proves
// the mapping is real by finding the design's red and blue corner markers exactly where the scene's homography (or
// cylinder) says they land. Saves every scene's PNG and contact sheets next to this file.
//
//   node test.mjs            (from anywhere)

import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// (Playwright is installed globally: CommonJS resolution finds it where an ES import does not)
const { chromium } = createRequire(import.meta.url)('playwright');

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
// screenshots, contact sheets and the bundle go where the other browser checks put theirs ($UXV0_OUT, else the temp dir)
const HERE = join(process.env.UXV0_OUT || join(tmpdir(), 'ux-v0-browser'), 'mockups-qa');
mkdirSync(HERE, { recursive: true });

await createRequire(join(REPO, 'package.json'))('esbuild').build({ entryPoints: [join(REPO, 'lib/ux-v0/design/mockups.ts')], bundle: true, format: 'esm', platform: 'browser', outfile: join(HERE, 'mockups.js'), tsconfig: join(REPO, 'tsconfig.json'), logLevel: 'warning' });

const INDEX = `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module">import * as M from './mockups.js'; window.M = M; window.ready = true;</script></body></html>`;
const server = createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/' || path === '/index.html') return res.writeHead(200, { 'content-type': 'text/html' }).end(INDEX);
  if (path === '/mockups.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync(join(HERE, 'mockups.js')));
  res.writeHead(404).end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch();
const page = await browser.newPage();
const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('pageerror', (e) => consoleErrors.push(String(e)));
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => window.ready === true);

let pass = 0;
let fail = 0;
const failures = [];
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    failures.push(name);
  }
};

// ── unit tests: homography, its inverse, fitRect ──
const unit = await page.evaluate(() => {
  const M = window.M;
  const out = [];
  const t = (cond, name) => out.push([!!cond, name]);
  const close = (a, b, eps = 1e-9) => Math.abs(a[0] - b[0]) <= eps * Math.max(1, Math.abs(b[0])) && Math.abs(a[1] - b[1]) <= eps * Math.max(1, Math.abs(b[1]));
  const intersect = (p1, p2, p3, p4) => {
    // the diagonals p1-p3 and p2-p4 of a quad
    const d = (p1[0] - p3[0]) * (p2[1] - p4[1]) - (p1[1] - p3[1]) * (p2[0] - p4[0]);
    const a = p1[0] * p3[1] - p1[1] * p3[0];
    const b = p2[0] * p4[1] - p2[1] * p4[0];
    return [(a * (p2[0] - p4[0]) - (p1[0] - p3[0]) * b) / d, (a * (p2[1] - p4[1]) - (p1[1] - p3[1]) * b) / d];
  };
  const quads = [
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [[10, 20], [310, 20], [310, 220], [10, 220]],
    [[100, 50], [400, 80], [380, 300], [120, 260]],
    [[0, 0], [500, 40], [430, 380], [60, 300]],
    [[812.5, 117.25], [1204.9, 233.1], [1188.3, 979.6], [798.1, 1101.7]],
    [[-50, -20], [80, 10], [60, 140], [-40, 90]],
    [[200, 100], [300, 100], [380, 200], [120, 200]],
  ];
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) {
    // random convex quads: a jittered rectangle seen in perspective
    const cx = rnd() * 1000;
    const cy = rnd() * 1000;
    const w = 100 + rnd() * 600;
    const h = 100 + rnd() * 600;
    const j = () => (rnd() - 0.5) * Math.min(w, h) * 0.45;
    quads.push([[cx + j(), cy + j()], [cx + w + j(), cy + j()], [cx + w + j(), cy + h + j()], [cx + j(), cy + h + j()]]);
  }
  quads.forEach((q, qi) => {
    const H = M.homography(q);
    t(H.length === 9 && H.every(Number.isFinite), `homography ${qi}: nine finite numbers`);
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    corners.forEach((c, ci) => t(close(M.applyHomography(H, c[0], c[1]), q[ci]), `homography ${qi}: corner ${ci} maps exactly`));
    t(close(M.applyHomography(H, 0.5, 0.5), intersect(q[0], q[1], q[2], q[3]), 1e-8), `homography ${qi}: centre maps to the diagonals' crossing`);
    // straight lines stay straight: the midpoint of an edge of the unit square lands on the quad's edge
    const m = M.applyHomography(H, 0.5, 0);
    const cr = (q[1][0] - q[0][0]) * (m[1] - q[0][1]) - (q[1][1] - q[0][1]) * (m[0] - q[0][0]);
    t(Math.abs(cr) < 1e-6 * (1 + Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) ** 2), `homography ${qi}: an edge stays a line`);
    const inv = M.invertHomography(H);
    const p = M.applyHomography(H, 0.3, 0.7);
    t(close(M.applyHomography(inv, p[0], p[1]), [0.3, 0.7], 1e-7), `homography ${qi}: inverse round trip`);
  });
  // fitRect
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const near = (r, e) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(r[k] - e[k]) < 1e-9) && (!e.pad || (r.pad && Math.abs(r.pad.x - e.pad.x) < 1e-9 && Math.abs(r.pad.y - e.pad.y) < 1e-9)) && (!!e.pad === !!r.pad);
  t(near(M.fitRect(1000, 3000, 0.5, 'cover-top'), { x: 0, y: 0, w: 1000, h: 2000 }), 'fitRect cover-top: a tall page shows its top, full width');
  t(near(M.fitRect(1080, 1350, 390 / 844, 'cover-top'), { x: (1080 - (1350 * 390) / 844) / 2, y: 0, w: (1350 * 390) / 844, h: 1350 }), 'fitRect cover-top: a wider design loses its sides evenly');
  t(near(M.fitRect(1600, 1000, 1.6, 'cover-top'), { x: 0, y: 0, w: 1600, h: 1000 }), 'fitRect cover-top: same aspect is the whole design');
  t(near(M.fitRect(1600, 1000, 1.6, 'contain'), { x: 0, y: 0, w: 1600, h: 1000, pad: { x: 0, y: 0 } }), 'fitRect contain: same aspect, no pad');
  t(near(M.fitRect(1080, 1350, 2, 'contain'), { x: -810, y: 0, w: 2700, h: 1350, pad: { x: 810, y: 0 } }), 'fitRect contain: a portrait design on a 2:1 board is padded either side');
  t(near(M.fitRect(1920, 600, 0.8, 'contain'), { x: 0, y: -900, w: 1920, h: 2400, pad: { x: 0, y: 900 } }), 'fitRect contain: a wide banner on a 4:5 surface is padded above and below');
  const r1 = M.fitRect(1080, 1350, 0.62, 'contain');
  t(Math.abs(r1.w / r1.h - 0.62) < 1e-12 && r1.x <= 0 && r1.y <= 0 && r1.x + r1.w >= 1080 - 1e-9 && r1.y + r1.h >= 1350 - 1e-9, 'fitRect contain: the rect has the surface aspect and holds the whole design');
  const r2 = M.fitRect(1080, 1350, 0.62, 'cover-top');
  t(Math.abs(r2.w / r2.h - 0.62) < 1e-12 && r2.x >= 0 && r2.y === 0 && r2.x + r2.w <= 1080 + 1e-9 && r2.y + r2.h <= 1350 + 1e-9, 'fitRect cover-top: the rect has the surface aspect and lies inside the design, from its top');
  t(eq(Object.keys(M.fitRect(0, 100, 1, 'contain')).sort(), ['h', 'pad', 'w', 'x', 'y']) && M.fitRect(0, 100, 1, 'cover-top').w === 0, 'fitRect: no size gives no NaN');
  t(M.MOCKUPS.length === 11 && new Set(M.MOCKUPS.map((m) => m.id)).size === 11, 'MOCKUPS: eleven distinct scenes');
  t(M.MOCKUPS.every((m) => m.name && m.note && m.aspect > 0 && ['devices', 'print', 'packaging', 'clothing', 'signage'].includes(m.group)), 'MOCKUPS: every entry complete');
  return out;
});
for (const [cond, name] of unit) ok(cond, name);
console.log(`unit: ${unit.filter((u) => u[0]).length}/${unit.length} pass`);

// ── the scenes ──
const scenes = await page.evaluate(() => window.M.MOCKUPS.map((m) => ({ id: m.id, aspect: m.aspect, name: m.name })));

/** Renders one scene in the page with a test design, checks it, keeps the canvas for the contact sheet. */
async function renderScene(id, design, opts) {
  return page.evaluate(
    async ({ id, design, opts }) => {
      const M = window.M;
      const { w, h, ground, ink, accent, label } = design;
      // a test design: its ground, a grid, a headline, a disc, and the two markers in opposite corners
      const art = document.createElement('canvas');
      art.width = w;
      art.height = h;
      const a = art.getContext('2d');
      a.fillStyle = ground;
      a.fillRect(0, 0, w, h);
      a.strokeStyle = 'rgba(128,120,110,0.35)';
      a.lineWidth = Math.max(1, Math.min(w, h) / 540);
      const step = Math.min(w, h) / 12;
      for (let x = step; x < w; x += step) {
        a.beginPath();
        a.moveTo(x, 0);
        a.lineTo(x, h);
        a.stroke();
      }
      for (let y = step; y < h; y += step) {
        a.beginPath();
        a.moveTo(0, y);
        a.lineTo(w, y);
        a.stroke();
      }
      const m = Math.min(w, h);
      const side = m * 0.2;
      const inset = m * 0.035;
      a.fillStyle = accent;
      a.beginPath();
      a.arc(w * 0.5, h * 0.56, m * 0.2, 0, Math.PI * 2);
      a.fill();
      a.fillStyle = ink;
      a.font = `700 ${Math.round(m * 0.13)}px Georgia, serif`;
      a.textAlign = 'center';
      a.fillText(label, w / 2, h * 0.33);
      a.font = `500 ${Math.round(m * 0.042)}px system-ui, sans-serif`;
      a.fillText('Spring lecture series · 2027', w / 2, h * 0.33 + m * 0.09);
      a.fillText('Thursdays at seven', w / 2, h * 0.86);
      a.fillStyle = '#e3202a';
      a.fillRect(inset, inset, side, side);
      a.fillStyle = '#1f4fe0';
      a.fillRect(w - inset - side, h - inset - side, side, side);
      const markers = { red: [inset + side / 2, inset + side / 2], blue: [w - inset - side / 2, h - inset - side / 2] };

      const t0 = performance.now();
      let canvas;
      let error = null;
      try {
        canvas = M.renderMockup(id, art, w, h, opts);
      } catch (e) {
        error = String(e && e.stack ? e.stack : e);
      }
      const ms = performance.now() - t0;
      if (error) return { error };
      const layout = M.mockupLayout(id, w, h, { width: opts.width });
      const ctx = canvas.getContext('2d');
      const px = (p) => {
        // a 5×5 average around the point
        const x0 = Math.round(p[0]) - 2;
        const y0 = Math.round(p[1]) - 2;
        const d = ctx.getImageData(x0, y0, 5, 5).data;
        const s = [0, 0, 0];
        for (let i = 0; i < 25; i++) for (let k = 0; k < 3; k++) s[k] += d[i * 4 + k] / 25;
        return s;
      };
      const hsv = ([r, g, b]) => {
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const dd = mx - mn;
        let hh = 0;
        if (dd > 0) hh = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
        return [(hh * 60 + 360) % 360, mx ? dd / mx : 0, mx / 255];
      };
      const redish = (c) => {
        const [hh, s, v] = hsv(c);
        return (hh < 22 || hh > 338) && s > 0.42 && v > 0.12;
      };
      const blueish = (c) => {
        const [hh, s, v] = hsv(c);
        return hh > 205 && hh < 250 && s > 0.38 && v > 0.12;
      };
      // where a design pixel lands, worked out here from the layout alone: through the homography for a quad, round
      // the cylinder for the can — null when that pixel is not shown (cropped, or round the back)
      const land = (sf, p) => {
        const u = (p[0] - sf.src.x) / sf.src.w;
        const v = (p[1] - sf.src.y) / sf.src.h;
        if (u < 0 || u > 1 || v < 0 || v > 1) return null;
        if (sf.quad) return M.applyHomography(M.homography(sf.quad), u, v);
        const c = sf.cylinder;
        const ang = (u - 0.5) * c.arc;
        if (Math.abs(ang) >= Math.PI / 2) return null;
        return [c.cx + c.radius * Math.sin(ang), c.top + v * (c.bottom - c.top) + c.radius * c.tilt * Math.cos(ang)];
      };
      const sf = layout.surfaces[0];
      const checks = {};
      for (const [name, p] of Object.entries(markers)) {
        const at = land(sf, p);
        if (!at) {
          checks[name] = { shown: false };
          continue;
        }
        const c = px(at);
        checks[name] = { shown: true, at: at.map((v) => Math.round(v * 10) / 10), rgb: c.map(Math.round), ok: name === 'red' ? redish(c) : blueish(c) };
      }
      // control: the same colour test at the design's centre (the disc, the ground) must not read as a marker
      const mid = land(sf, [w * 0.5, h * 0.95]);
      const control = mid ? { rgb: px(mid).map(Math.round), red: redish(px(mid)), blue: blueish(px(mid)) } : null;
      window.kept = window.kept || {};
      window.kept[`${design.key}:${id}`] = canvas;
      let png = null;
      if (opts.png !== false) {
        const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/png' }) : await new Promise((r) => canvas.toBlob(r, 'image/png'));
        png = await new Promise((r) => {
          const fr = new FileReader();
          fr.onload = () => r(String(fr.result).split(',')[1]);
          fr.readAsDataURL(blob);
        });
      }
      return { size: [canvas.width, canvas.height], layoutSize: [layout.width, layout.height], ms: Math.round(ms), checks, control, src: sf.src, png, isOffscreen: typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas };
    },
    { id, design, opts },
  );
}

const designs = {
  light: { ground: '#f3ede2', ink: '#1d1b18', accent: '#2f5d4e', label: 'Hello, world' },
  dark: { ground: '#1f2b3a', ink: '#f2ede4', accent: '#d9a441', label: 'Hello, world' },
};
const report = [];
for (const s of scenes) {
  // a design of the proportions the scene suits: nothing is cropped, so both markers must be found
  const W = 1200;
  const fit = { key: 'fit', w: W, h: Math.round(W / s.aspect), ...designs.light };
  const r = await renderScene(s.id, fit, { ground: fit.ground });
  if (r.error) {
    ok(false, `${s.id}: renders without an exception (${r.error})`);
    report.push(`${s.id}: EXCEPTION ${r.error}`);
    continue;
  }
  ok(true, `${s.id}: renders without an exception`);
  const sceneH = r.layoutSize[1];
  ok(r.size[0] === 1600 && r.size[1] === sceneH && sceneH > 0, `${s.id}: output is 1600 wide at the scene's height (${r.size.join('×')})`);
  ok(r.checks.red.shown && r.checks.red.ok, `${s.id}: the red marker is red where the homography puts it (${JSON.stringify(r.checks.red)})`);
  ok(r.checks.blue.shown && r.checks.blue.ok, `${s.id}: the blue marker is blue where the homography puts it (${JSON.stringify(r.checks.blue)})`);
  ok(!r.control || (!r.control.red && !r.control.blue), `${s.id}: the colour test is not fooled elsewhere (${JSON.stringify(r.control)})`);
  writeFileSync(join(HERE, `${s.id}.png`), Buffer.from(r.png, 'base64'));
  report.push(`${s.id.padEnd(15)} ${r.size.join('×').padEnd(10)} ${String(r.ms).padStart(4)} ms  red ${r.checks.red.ok ? 'ok' : 'NO'} at ${r.checks.red.at}  blue ${r.checks.blue.ok ? 'ok' : 'NO'} at ${r.checks.blue.at}`);

  // a 4:5 social post, as most designs are: markers checked where shown; a cropped one must be outside the drawn rect
  const post = { key: 'post', w: 1080, h: 1350, ...designs.light };
  const p = await renderScene(s.id, post, { ground: post.ground });
  ok(!p.error, `${s.id}: renders a 1080×1350 post (${p.error ?? ''})`);
  if (!p.error) {
    for (const name of ['red', 'blue']) {
      const c = p.checks[name];
      if (c.shown) ok(c.ok, `${s.id} (post): the ${name} marker is where the homography puts it (${JSON.stringify(c)})`);
      else ok(p.src.x > 0 || p.src.y + p.src.h < 1350, `${s.id} (post): the ${name} marker is cropped only by a cover fit (${JSON.stringify(p.src)})`);
    }
    writeFileSync(join(HERE, `${s.id}-post.png`), Buffer.from(p.png, 'base64'));
  }

  // a dark design, its ground read from its own edge (no ground given), at another width
  const dark = { key: 'dark', w: 1080, h: Math.round(1080 / s.aspect), ...designs.dark };
  const d = await renderScene(s.id, dark, { width: 1000 });
  ok(!d.error, `${s.id}: renders a dark design with its ground read from its edge (${d.error ?? ''})`);
  if (!d.error) {
    ok(d.size[0] === 1000 && d.size[1] === d.layoutSize[1] && Math.abs(d.size[1] - Math.round((sceneH * 1000) / 1600)) <= 1, `${s.id}: width 1000 gives ${d.size.join('×')}`);
    ok(d.checks.red.ok && d.checks.blue.ok, `${s.id} (dark, 1000 wide): both markers where the mapping puts them (${JSON.stringify(d.checks)})`);
    writeFileSync(join(HERE, `${s.id}-dark.png`), Buffer.from(d.png, 'base64'));
  }
}

// an OffscreenCanvas from makeCanvas, a design of no size (drawn empty, no exception), an unknown id (a clear error)
const extra = await page.evaluate(async () => {
  const M = window.M;
  const art = document.createElement('canvas');
  art.width = 600;
  art.height = 600;
  const a = art.getContext('2d');
  a.fillStyle = '#3a7';
  a.fillRect(0, 0, 600, 600);
  const out = {};
  try {
    const c = M.renderMockup('box', art, 600, 600, { width: 640, makeCanvas: (w, h) => new OffscreenCanvas(w, h) });
    out.offscreen = c instanceof OffscreenCanvas && c.width === 640;
  } catch (e) {
    out.offscreen = String(e);
  }
  try {
    const c = M.renderMockup('phone', art, 0, 0, { width: 400 });
    out.empty = c.width === 400;
  } catch (e) {
    out.empty = String(e);
  }
  try {
    M.renderMockup('nope', art, 600, 600);
    out.unknown = 'no error';
  } catch (e) {
    out.unknown = /no mockup scene/.test(String(e));
  }
  // drawToQuad and drawToCylinder on their own: no seam inside a mapped solid colour
  const t = document.createElement('canvas');
  t.width = 400;
  t.height = 300;
  const tc = t.getContext('2d');
  tc.fillStyle = '#000';
  tc.fillRect(0, 0, 400, 300);
  const solid = document.createElement('canvas');
  solid.width = 64;
  solid.height = 64;
  const sc = solid.getContext('2d');
  sc.fillStyle = '#fff';
  sc.fillRect(0, 0, 64, 64);
  M.drawToQuad(tc, solid, 64, 64, [[40, 30], [360, 60], [330, 270], [70, 250]], { grid: 16 });
  const H = M.homography([[40, 30], [360, 60], [330, 270], [70, 250]]);
  let darkest = 255;
  for (let i = 0; i < 4000; i++) {
    const u = 0.04 + 0.92 * ((i * 0.618034) % 1);
    const v = 0.04 + 0.92 * ((i * 0.381966) % 1);
    const p = M.applyHomography(H, u, v);
    const d = tc.getImageData(Math.round(p[0]), Math.round(p[1]), 1, 1).data;
    darkest = Math.min(darkest, d[0]);
  }
  out.seamless = darkest;
  tc.fillStyle = '#000';
  tc.fillRect(0, 0, 400, 300);
  M.drawToCylinder(tc, solid, 64, 64, { cx: 200, top: 40, bottom: 260, radius: 150, arc: Math.PI * 0.8 }, { shade: 0, tilt: 0.1 });
  let cylDarkest = 255;
  for (let i = 0; i < 2000; i++) {
    const ang = (((i * 0.618034) % 1) - 0.5) * Math.PI * 0.76;
    const v = 0.03 + 0.94 * ((i * 0.381966) % 1);
    const x = 200 + 150 * Math.sin(ang);
    const y = 40 + v * 220 + 15 * Math.cos(ang);
    cylDarkest = Math.min(cylDarkest, tc.getImageData(Math.round(x), Math.round(y), 1, 1).data[0]);
  }
  out.cylSeamless = cylDarkest;
  return out;
});
ok(extra.offscreen === true, `makeCanvas returning an OffscreenCanvas works (${extra.offscreen})`);
ok(extra.empty === true, `a design of no size draws the scene empty without an exception (${extra.empty})`);
ok(extra.unknown === true, `an unknown scene id is a clear error (${extra.unknown})`);
ok(extra.seamless >= 250, `drawToQuad leaves no seam inside a mapped white square (darkest sample ${extra.seamless})`);
ok(extra.cylSeamless >= 250, `drawToCylinder leaves no seam inside a wrapped white square (darkest sample ${extra.cylSeamless})`);

// ── contact sheets: every scene, tiled ──
async function sheet(key, file, title) {
  const b64 = await page.evaluate(
    async ({ key, ids, title }) => {
      const cols = 4;
      const tw = 800;
      const th = 600;
      const head = 70;
      const rows = Math.ceil(ids.length / cols);
      const c = document.createElement('canvas');
      c.width = cols * tw;
      c.height = rows * th + head;
      const x = c.getContext('2d');
      x.fillStyle = '#fafaf8';
      x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#222';
      x.font = '600 28px system-ui, sans-serif';
      x.fillText(title, 24, 46);
      ids.forEach(({ id, name }, i) => {
        const cv = window.kept[`${key}:${id}`];
        if (!cv) return;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const k = Math.min((tw - 16) / cv.width, (th - 46) / cv.height);
        const w = cv.width * k;
        const h = cv.height * k;
        const ox = col * tw + (tw - w) / 2;
        const oy = head + row * th + 8;
        x.drawImage(cv, ox, oy, w, h);
        x.fillStyle = '#444';
        x.font = '500 18px system-ui, sans-serif';
        x.fillText(`${name} (${id})`, ox, oy + h + 24);
      });
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      return new Promise((r) => {
        const fr = new FileReader();
        fr.onload = () => r(String(fr.result).split(',')[1]);
        fr.readAsDataURL(blob);
      });
    },
    { key, ids: scenes, title },
  );
  writeFileSync(join(HERE, file), Buffer.from(b64, 'base64'));
}
await sheet('fit', 'contact-sheet.png', 'SocriaUX drawn mockups — each scene with a design of the proportions it suits');
await sheet('post', 'contact-sheet-post.png', 'The same scenes with a 1080 × 1350 post');
await sheet('dark', 'contact-sheet-dark.png', 'A dark design, its ground read from its edge, rendered 1000 wide');

ok(consoleErrors.length === 0, `no errors in the page console (${consoleErrors.slice(0, 3).join(' | ')})`);

await browser.close();
server.close();

console.log(report.join('\n'));
console.log(`\n${pass} passed, ${fail} failed`);
if (failures.length) console.log(`failed:\n  ${failures.join('\n  ')}`);
process.exit(fail ? 1 : 0);
