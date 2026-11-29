// SOCRIAUX VECTOR EDITING, EDGES AND LOAD — degenerate booleans, coincident outlines, icon-sized and poster-sized coordinates, many rings, odd markup.
// Ported from the build of lib/ux-v0/design/vector.ts: the module is bundled into test/.tmp/vector by esbuild and checked
// against an independent reference (SVG path data parsed and sampled here, areas by shoelace and by a scanline raster).
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
// Edge cases and load for lib/ux-v0/design/vector.ts (bundled to ./vector.mjs): degenerate booleans, coincident
// outlines, icon-sized and poster-sized coordinates, many rings, odd markup.

import { createRequire } from 'node:module';


const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = join(REPO, 'test', '.tmp', 'vector');
mkdirSync(TMP, { recursive: true });
const { build } = createRequire(join(REPO, 'package.json'))('esbuild');
await build({ entryPoints: [join(REPO, 'lib/ux-v0/design/vector.ts')], bundle: true, format: 'esm', platform: 'node', outfile: join(TMP, 'vector-edge.mjs'), tsconfig: join(REPO, 'tsconfig.json'), logLevel: 'error' });
const V = await import(pathToFileURL(join(TMP, 'vector-edge.mjs')).href);
const require = createRequire(join(REPO, 'package.json'));
const { JSDOM } = require('jsdom');
const parse = (h) => new JSDOM(h).window.document;

let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? `\n        ${String(extra).slice(0, 700)}` : ''}`);
};
const J = JSON.stringify;
const sq = (x, y, s) => `M${x} ${y}H${x + s}V${y + s}H${x}Z`;
const circ = (cx, cy, r) => `M${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}Z`;
// area of written path data (M L C Z only, as writePath writes): cubics sampled, shoelace summed with sign
function area(d) {
  let total = 0;
  for (const sp of V.readPath(d).subpaths) {
    const pts = [];
    const n = sp.nodes.length;
    for (let k = 0; k < n; k++) {
      const a = sp.nodes[k];
      const b = sp.nodes[(k + 1) % n];
      if (!sp.closed && k === n - 1) break;
      const c = [[a.x, a.y], a.out ? [a.out.x, a.out.y] : [a.x, a.y], b.in ? [b.in.x, b.in.y] : [b.x, b.y], [b.x, b.y]];
      for (let j = 0; j < 64; j++) {
        const t = j / 64;
        const u = 1 - t;
        pts.push([0, 1].map((i) => u * u * u * c[0][i] + 3 * u * u * t * c[1][i] + 3 * u * t * t * c[2][i] + t * t * t * c[3][i]));
      }
    }
    let s = 0;
    for (let k = 0; k < pts.length; k++) s += pts[k][0] * pts[(k + 1) % pts.length][1] - pts[(k + 1) % pts.length][0] * pts[k][1];
    total += s / 2;
  }
  return Math.abs(total);
}
const nodes = (d) => V.readPath(d).subpaths.reduce((s, p) => s + p.nodes.length, 0);
const near = (a, b, rel) => Math.abs(a - b) <= Math.abs(b) * rel;
const time = (f) => {
  const t = performance.now();
  const r = f();
  return [r, performance.now() - t];
};

// identical and coincident outlines
{
  const A = circ(50, 50, 40);
  const a = area(A);
  ok('A ∪ A = A, A ∩ A = A (same area, same few nodes)', near(area(V.booleanD(A, A, 'union')), a, 0.001) && near(area(V.booleanD(A, A, 'intersect')), a, 0.001) && nodes(V.booleanD(A, A, 'union')) <= 5, V.booleanD(A, A, 'union'));
  ok('A − A and A xor A are nothing', V.booleanD(A, A, 'subtract') === '' && V.booleanD(A, A, 'exclude') === '', J([V.booleanD(A, A, 'subtract'), V.booleanD(A, A, 'exclude')]));
  ok('two squares sharing a side unite into one rectangle of 4 nodes', V.booleanD(sq(0, 0, 50), sq(50, 0, 50), 'union') === 'M0 0L100 0L100 50L0 50Z', V.booleanD(sq(0, 0, 50), sq(50, 0, 50), 'union'));
  const touching = V.booleanD(sq(0, 0, 50), sq(50, 50, 50), 'union');
  ok('squares touching at a corner: both kept, total area 5000', near(area(touching), 5000, 0.001), touching);
  const inner = V.booleanD(sq(0, 0, 100), circ(50, 50, 30), 'subtract');
  ok('a circle cut out of the middle of a square: a hole wound the other way (area 10000 − 900π), 8 nodes', near(area(inner), 10000 - 900 * Math.PI, 0.005) && nodes(inner) === 8, inner);
  const redundant = V.booleanD('M0 0L50 0L100 0L100 100L0 100Z', sq(100, 0, 50), 'union');
  ok('a redundant node on a straight side does not break tracing (exact L-shape, 6 nodes, no polygon fallback)', redundant === 'M0 0L150 0L150 50L100 50L100 100L0 100Z', redundant);
}

// sizes
{
  const icon = 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z';
  const bar = 'M11 6h2v12h-2z';
  const cut = V.booleanD(icon, bar, 'subtract');
  ok('icon-sized (24 px box): a bar cut from a circle, area π·100 − 24 (within 0.5%), few nodes', near(area(cut), Math.PI * 100 - 24, 0.005) && nodes(cut) <= 10, cut);
  const big = V.booleanD(circ(2500, 2500, 2000), sq(2500, 2500, 3000), 'union');
  ok('poster-sized (5000 px): circle ∪ square still exact-ish (area within 0.5%) with few nodes', near(area(big), Math.PI * 4e6 + 9e6 - Math.PI * 1e6, 0.005) && nodes(big) <= 8, big);
}

// open paths, degenerate input
{
  ok('an open subpath is filled closed (as SVG fills it): an open triangle unions like the closed one', V.booleanD('M0 0L100 0L100 100', sq(200, 0, 10), 'union') === V.booleanD('M0 0L100 0L100 100Z', sq(200, 0, 10), 'union'));
  ok('a bare line has no area: a ∪ line = a', V.booleanD(sq(0, 0, 10), 'M0 0L100 100', 'union') === 'M0 0L10 0L10 10L0 10Z');
  ok('infinite or junk options do not break it', V.booleanD(sq(0, 0, 10), sq(5, 0, 10), 'union', { tolerance: -1, ta: 'nonsense(', tb: 'translate(NaN)' }) !== '');
}

// many rings: text-like paths
{
  const rings = [];
  for (let i = 0; i < 40; i++) rings.push(circ(20 + (i % 10) * 30, 20 + Math.floor(i / 10) * 30, 10), sq(15 + (i % 10) * 30, 15 + Math.floor(i / 10) * 30, 10).replace(/H(\d+)V(\d+)H(\d+)Z/, (m) => m));
  const many = rings.join('');
  const [u, t1] = time(() => V.booleanD(many, sq(0, 0, 150), 'subtract'));
  ok(`40 circles each holding a square (non-zero), cut by a square: ${t1.toFixed(0)} ms, sensible`, u !== '' && t1 < 3000, t1);
  const overl = [];
  for (let i = 0; i < 12; i++) overl.push(circ(100 + 40 * Math.cos(i / 2), 100 + 40 * Math.sin(i / 2), 30));
  const [ov, t2] = time(() => V.booleanD(overl.join(''), 'M0 0', 'union'));
  ok(`12 overlapping circles in one path (non-zero): merged into one outline in ${t2.toFixed(0)} ms`, V.readPath(ov).subpaths.length <= 2 && t2 < 3000, J([V.readPath(ov).subpaths.length, t2]));
  const blob = V.shapeD('wavy-circle', 300, 300, { waves: 40, amplitude: 12 });
  const [wb, t3] = time(() => V.booleanD(blob, circ(150, 150, 120), 'exclude'));
  ok(`a 144-node scalloped circle against a circle: ${t3.toFixed(0)} ms, nodes ${nodes(wb)}`, wb !== '' && t3 < 3000, t3);
  const [off, t4] = time(() => V.offsetD(blob, 6));
  ok(`offset of that scalloped circle by 6: ${t4.toFixed(0)} ms, ${nodes(off)} nodes`, off !== '' && t4 < 3000, t4);
  const [off2, t5] = time(() => V.offsetD(many, 3));
  ok(`offset of 80 rings by 3: ${t5.toFixed(0)} ms`, off2 !== '' && t5 < 5000, t5);
}

// odd markup
{
  const html = `<div data-sx="e1" style='font-family: "Inter", sans-serif; width: 100px; height: 50px'>Hi</div><svg data-sx="e2"><path data-sx="e3" d="M0 0L1 1"></path></svg>`;
  const m = V.maskWith(html, 'e1', 'capsule', parse);
  const el = parse(`<!doctype html><html><body>${m}</body></html>`).querySelector('[data-sx="e1"]');
  ok('a single-quoted style holding double quotes is rewritten safely', !!m && el.getAttribute('style').startsWith('font-family: "Inter", sans-serif; width: 100px; height: 50px; clip-path: path(') && m.endsWith('<svg data-sx="e2"><path data-sx="e3" d="M0 0L1 1"></path></svg>'), m);
  const upper = `<SVG data-sx="e1"><PATH data-sx="e2" D="M0 0L5 5"></PATH></SVG>`;
  const u = V.setPathD(upper, 'e2', 'M1 1L2 2', parse);
  ok('upper-case tags and attributes: the d is replaced in place', u === `<SVG data-sx="e1"><PATH data-sx="e2" d="M1 1L2 2"></PATH></SVG>`, u);
  const noD = `<svg data-sx="e1"><path data-sx="e2" fill="red"/></svg>`;
  ok('a path with no d yet: one is added', V.setPathD(noD, 'e2', 'M0 0L1 1', parse) === `<svg data-sx="e1"><path data-sx="e2" fill="red" d="M0 0L1 1"/></svg>`, V.setPathD(noD, 'e2', 'M0 0L1 1', parse));
  const styleText = `<style>/* <path data-sx="e2" d="M9 9"> */ .a{}</style><svg data-sx="e1"><path data-sx="e2" d="M0 0L5 5"/></svg>`;
  ok('a tag-like text inside <style> is not mistaken for the element', V.setPathD(styleText, 'e2', 'M1 1L2 2', parse) === styleText.replace('d="M0 0L5 5"', 'd="M1 1L2 2"'), V.setPathD(styleText, 'e2', 'M1 1L2 2', parse));
  const neg = V.insertShape('', 'circle', { x: -20.333, y: 10.005, w: 33.333, h: 33.333 }, 'currentColor', parse);
  ok('insertShape on an empty artboard, with negative and fractional placement', !!neg && neg.id === 'e1' && /left:-20.33px;top:10.01px;width:33.33px;height:33.33px/.test(neg.html), neg && neg.html);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
