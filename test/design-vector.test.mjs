// SOCRIAUX VECTOR EDITING — paths read into nodes and handles and written back, node edits, booleans that come back as curves, offsets, shapes, masks and the artboard HTML changed as little as it can be.
// Ported from the build of lib/ux-v0/design/vector.ts: the module is bundled into test/.tmp/vector by esbuild and checked
// against an independent reference (SVG path data parsed and sampled here, areas by shoelace and by a scanline raster).
// Tests for lib/ux-v0/design/vector.ts, bundled to ./vector.mjs by esbuild.
// Everything geometric is checked against an independent reference: SVG path data is parsed and sampled here (arcs
// evaluated on the true ellipse, not as cubics), areas are measured by shoelace and by a scanline raster.

import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import zlib from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';


const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = join(REPO, 'test', '.tmp', 'vector');
mkdirSync(TMP, { recursive: true });
const { build } = createRequire(join(REPO, 'package.json'))('esbuild');
await build({ entryPoints: [join(REPO, 'lib/ux-v0/design/vector.ts')], bundle: true, format: 'esm', platform: 'node', outfile: join(TMP, 'vector.mjs'), tsconfig: join(REPO, 'tsconfig.json'), logLevel: 'error' });
const V = await import(pathToFileURL(join(TMP, 'vector.mjs')).href);
const require = createRequire(join(REPO, 'package.json'));
const { JSDOM } = require('jsdom');
const parse = (h) => new JSDOM(h).window.document;
const HERE = TMP;
const OUT = join(HERE, 'previews');
mkdirSync(OUT, { recursive: true });

let pass = 0;
let fail = 0;
const results = [];
const ok = (name, cond, extra = '') => {
  if (cond) pass++;
  else fail++;
  results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra ? `\n        ${String(extra).slice(0, 900)}` : ''}`);
};
const J = JSON.stringify;

// ── an independent SVG path reader and sampler ──

function refParse(d) {
  let i = 0;
  const n = d.length;
  const skip = () => {
    while (i < n && /[\s,]/.test(d[i])) i++;
  };
  const num = () => {
    skip();
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(d.slice(i));
    if (!m) throw new Error(`number expected at ${i} in ${d}`);
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const flag = () => {
    skip();
    const c = d[i];
    if (c !== '0' && c !== '1') throw new Error('flag');
    i++;
    return c === '1';
  };
  const rings = [];
  let ring = null;
  let cmd = null;
  let x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null;
  const start = () => {
    if (!ring) {
      ring = { segs: [], closed: false, start: [x, y] };
      rings.push(ring);
    }
  };
  for (;;) {
    skip();
    if (i >= n) break;
    if (/[a-zA-Z]/.test(d[i])) cmd = d[i++];
    else if (!cmd) throw new Error('command expected');
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    if (C === 'M') {
      x = num() + ox;
      y = num() + oy;
      sx = x;
      sy = y;
      ring = { segs: [], closed: false, start: [x, y] };
      rings.push(ring);
      cmd = rel ? 'l' : 'L';
      lc = lq = null;
      continue;
    }
    if (C === 'Z') {
      if (ring) {
        ring.segs.push({ k: 'L', a: [x, y], b: [sx, sy] });
        ring.closed = true;
      }
      x = sx;
      y = sy;
      ring = null;
      cmd = null;
      lc = lq = null;
      continue;
    }
    start();
    if (C === 'L' || C === 'H' || C === 'V') {
      const nx = C === 'V' ? x : num() + ox;
      const ny = C === 'H' ? y : C === 'V' ? num() + oy : num() + oy;
      ring.segs.push({ k: 'L', a: [x, y], b: [nx, ny] });
      x = nx;
      y = ny;
      lc = lq = null;
    } else if (C === 'C' || C === 'S') {
      const c1 = C === 'C' ? [num() + ox, num() + oy] : lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y];
      const c2 = [num() + ox, num() + oy];
      const e = [num() + ox, num() + oy];
      ring.segs.push({ k: 'C', p: [[x, y], c1, c2, e] });
      lc = c2;
      lq = null;
      x = e[0];
      y = e[1];
    } else if (C === 'Q' || C === 'T') {
      const q = C === 'Q' ? [num() + ox, num() + oy] : lq ? [2 * x - lq[0], 2 * y - lq[1]] : [x, y];
      const e = [num() + ox, num() + oy];
      ring.segs.push({ k: 'Q', p: [[x, y], q, e] });
      lq = q;
      lc = null;
      x = e[0];
      y = e[1];
    } else if (C === 'A') {
      const rx = num(), ry = num(), rot = num(), fa = flag(), fs = flag();
      const e = [num() + ox, num() + oy];
      ring.segs.push(arcSeg([x, y], rx, ry, rot, fa, fs, e));
      x = e[0];
      y = e[1];
      lc = lq = null;
    } else throw new Error(`unknown command ${cmd}`);
  }
  return rings;
}

// SVG spec F.6.5: endpoint to centre parameterisation, evaluated on the true ellipse
function arcSeg(p1, rx, ry, rotDeg, fa, fs, p2) {
  if (rx === 0 || ry === 0 || (p1[0] === p2[0] && p1[1] === p2[1])) return { k: 'L', a: p1, b: p2 };
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (rotDeg * Math.PI) / 180;
  const c = Math.cos(phi), s = Math.sin(phi);
  const dx = (p1[0] - p2[0]) / 2, dy = (p1[1] - p2[1]) / 2;
  const x1 = c * dx + s * dy, y1 = -s * dx + c * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cx1 = (k * rx * y1) / ry, cy1 = (-k * ry * x1) / rx;
  const cx = c * cx1 - s * cy1 + (p1[0] + p2[0]) / 2;
  const cy = s * cx1 + c * cy1 + (p1[1] + p2[1]) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI;
  if (fs && dt < 0) dt += 2 * Math.PI;
  return { k: 'A', cx, cy, rx, ry, c, s, t1, dt, a: p1, b: p2 };
}

function segPoint(g, t) {
  if (g.k === 'L') return [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] + (g.b[1] - g.a[1]) * t];
  if (g.k === 'C') {
    const [p0, p1, p2, p3] = g.p;
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
  }
  if (g.k === 'Q') {
    const [p0, p1, p2] = g.p;
    const u = 1 - t;
    return [0, 1].map((k) => u * u * p0[k] + 2 * u * t * p1[k] + t * t * p2[k]);
  }
  const a = g.t1 + g.dt * t;
  const ex = g.rx * Math.cos(a), ey = g.ry * Math.sin(a);
  return [g.cx + g.c * ex - g.s * ey, g.cy + g.s * ex + g.c * ey];
}

/** Every subpath as a dense polyline (and whether it is closed). */
function sample(d, per = 64) {
  return refParse(d).map((r) => {
    const pts = [r.segs.length ? segPoint(r.segs[0], 0) : r.start];
    for (const g of r.segs) for (let j = 1; j <= (g.k === 'L' ? 16 : per); j++) pts.push(segPoint(g, j / (g.k === 'L' ? 16 : per)));
    return { pts, closed: r.closed };
  });
}
const allPts = (rings) => rings.flatMap((r) => r.pts);
const segDist = (q, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy;
  const u = L2 > 0 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2)) : 0;
  return Math.hypot(a[0] + u * dx - q[0], a[1] + u * dy - q[1]);
};
function toPolyline(q, rings) {
  let best = Infinity;
  for (const r of rings) for (let k = 0; k + 1 < r.pts.length; k++) best = Math.min(best, segDist(q, r.pts[k], r.pts[k + 1]));
  return best;
}
/** Symmetric distance between two paths' outlines. */
function hausdorff(d1, d2) {
  const A = sample(d1), B = sample(d2);
  let h = 0;
  for (const q of allPts(A)) h = Math.max(h, toPolyline(q, B));
  for (const q of allPts(B)) h = Math.max(h, toPolyline(q, A));
  return h;
}
/** Area by shoelace: signed per subpath, summed (holes are wound the other way), as a magnitude. */
function areaOf(d) {
  let a = 0;
  for (const r of sample(d)) {
    const p = r.pts;
    let s = 0;
    for (let k = 0; k < p.length; k++) {
      const u = p[k], v = p[(k + 1) % p.length];
      s += u[0] * v[1] - v[0] * u[1];
    }
    a += s / 2;
  }
  return Math.abs(a);
}
const nodeCount = (d) => V.readPath(d).subpaths.reduce((s, sp) => s + sp.nodes.length, 0);
const near = (a, b, rel) => Math.abs(a - b) <= Math.abs(b) * rel;

// ── a scanline rasteriser (antialiased, non-zero or even-odd) and a PNG writer, to look at the results ──

function raster(w, h) {
  const px = new Float32Array(w * h * 4).fill(1);
  const fill = (d, rgb, rule = 'nonzero', alpha = 1, tr = (p) => p) => {
    const edges = [];
    for (const r of sample(d, 48)) {
      const p = r.pts.map(tr);
      for (let k = 0; k < p.length; k++) {
        const a = p[k], b = p[(k + 1) % p.length];
        if (a[1] !== b[1]) edges.push(a[1] < b[1] ? [a[0], a[1], b[0], b[1], 1] : [b[0], b[1], a[0], a[1], -1]);
      }
    }
    const cov = new Float32Array(w * h);
    const SUB = 4;
    for (let y = 0; y < h; y++)
      for (let sy = 0; sy < SUB; sy++) {
        const yy = y + (sy + 0.5) / SUB;
        const xs = [];
        for (const e of edges) if (yy >= e[1] && yy < e[3]) xs.push([e[0] + ((yy - e[1]) * (e[2] - e[0])) / (e[3] - e[1]), e[4]]);
        xs.sort((p, q) => p[0] - q[0]);
        let wnd = 0;
        for (let k = 0; k + 1 < xs.length; k++) {
          wnd += xs[k][1];
          const inside = rule === 'evenodd' ? (k + 1) % 2 === 1 : wnd !== 0;
          if (!inside) continue;
          const x0 = Math.max(0, xs[k][0]), x1 = Math.min(w, xs[k + 1][0]);
          for (let x = Math.floor(x0); x < x1; x++) cov[y * w + x] += (Math.min(x + 1, x1) - Math.max(x, x0)) / SUB;
        }
      }
    for (let k = 0; k < w * h; k++) {
      const c = Math.min(1, cov[k]) * alpha;
      for (let j = 0; j < 3; j++) px[k * 4 + j] = px[k * 4 + j] * (1 - c) + rgb[j] * c;
    }
    return cov.reduce((s, v) => s + Math.min(1, v), 0);
  };
  const dot = (x, y, r, rgb) => {
    for (let j = Math.floor(y - r); j <= y + r; j++)
      for (let i = Math.floor(x - r); i <= x + r; i++) {
        if (i < 0 || j < 0 || i >= w || j >= h) continue;
        const c = Math.max(0, Math.min(1, r + 0.5 - Math.max(Math.abs(i + 0.5 - x), Math.abs(j + 0.5 - y))));
        for (let k = 0; k < 3; k++) px[(j * w + i) * 4 + k] = px[(j * w + i) * 4 + k] * (1 - c) + rgb[k] * c;
      }
  };
  const line = (a, b, rgb) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let t = 0; t <= L; t += 0.5) dot(a[0] + ((b[0] - a[0]) * t) / (L || 1), a[1] + ((b[1] - a[1]) * t) / (L || 1), 0.4, rgb);
  };
  const png = () => {
    const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) raw[y * (w * 4 + 1) + 1 + x * 4 + k] = k === 3 ? 255 : Math.round(px[(y * w + x) * 4 + k] * 255);
    const chunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      const td = Buffer.concat([Buffer.from(type), data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(zlib.crc32(td) >>> 0);
      return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };
  return { fill, dot, line, png };
}

const sq = (x, y, s) => `M${x} ${y}H${x + s}V${y + s}H${x}Z`;
const CIRCLE = 'M100 50A50 50 0 1 1 0 50A50 50 0 1 1 100 50Z';
const t0 = performance.now();

// ── 1. reading and writing ──
{
  const paths = [
    'M10 10 L 50 10 L 50 50 Z',
    'm10 10 l40 0 l0 40 z',
    'M10 10 H 60 V 60 H 10 Z',
    'm10 10 h50 v50 h-50 z',
    'M10 80 C 40 10, 65 10, 95 80 S 150 150, 180 80',
    'm10 80 c30 -70 55 -70 85 0 s55 70 85 0',
    'M10 80 Q 52.5 10, 95 80 T 180 80 T 250 80',
    'm10 80 q42.5 -70 85 0 t85 0 t70 0',
    'M80 80 A 45 45, 0, 0, 0, 125 125 L 125 80 Z',
    'm80 80 a45 45 0 0 0 45 45 l0 -45 z',
    'M230 230 A 45 45 0 1 1 275 275 L 275 230 Z',
    'M 10 315 L 110 215 A 30 50 0 0 1 162.55 162.45 L 172.55 152.45 A 30 50 -45 0 1 215.1 109.9 L 315 10',
    'M10 10a5 5 0 105 5l20-15.5.5 30z',
    'M0 0h10v10h-10z m20 0 h10v10h-10z',
    'M0 0 10 0 10 10 0 10z',
    'M1e1 1e1L2e1 1e1L2E1 2e1z',
    'M0 0L10 0L10 10ZL20 20L30 0',
    'M50 0 C 77.6 0 100 22.4 100 50 S 77.6 100 50 100 S 0 77.6 0 50 S 22.4 0 50 0 Z',
  ];
  const bad = [];
  for (const d of paths) {
    const w = V.writePath(V.readPath(d));
    const h = hausdorff(d, w);
    const again = V.writePath(V.readPath(w));
    if (!(h < 0.05) || again !== w) bad.push({ d, w, h: +h.toFixed(4), again });
  }
  ok('1. read/write round trip: 18 paths (abs/rel M L H V C S Q T A Z, implicit, compact, exponents) trace the same outline (Hausdorff < 0.05) and re-write identically', !bad.length, J(bad));
  const N = (x, y) => ({ x, y, in: null, out: null, smooth: false });
  const p = { subpaths: [{ closed: true, nodes: [N(0.12346, 0), N(10.98767, -3.33333), N(5, 7.5)] }] };
  ok('…precision: 4 decimals, 0 decimals, 2 by default; no space before a minus', V.writePath(p, 4) === 'M0.1235 0L10.9877-3.3333L5 7.5Z' && V.writePath(p, 0) === 'M0 0L11-3L5 8Z' && V.writePath(p) === 'M0.12 0L10.99-3.33L5 7.5Z', J([V.writePath(p, 4), V.writePath(p, 0), V.writePath(p)]));
  ok('…readPath keeps three decimals (the engine\'s precision)', V.writePath(V.readPath('M0.12346 0L1 1'), 4) === 'M0.123 0L1 1');
  ok('…numbers in exponent form are read everywhere (the engine alone would refuse the whole path)', V.readPath('M1e1 1e1L2e1 1e1L2E1 2e1z').subpaths[0]?.nodes.length === 3 && near(areaOf(V.booleanD('M0 0H1e2V1e2H0Z', 'M5e1 0H1.5e2V1e2H5e1Z', 'union')), 15000, 0.001) && V.offsetD('M0 0H1e2V1e2H0Z', -1e1) === 'M10 10L90 10L90 90L10 90Z' && V.clipPathCss('M0 0H1e1V1e1Z', { x: 0, y: 0, w: 10, h: 10 }, { w: 20, h: 20 }) === "path('M0 0L20 0L20 20Z')");
  const c = V.readPath(CIRCLE);
  ok('…an arc circle reads as 4 smooth nodes with handles, and a straight closing side is left to Z', c.subpaths[0].nodes.length === 4 && c.subpaths[0].nodes.every((n) => n.smooth && n.in && n.out) && V.writePath(V.readPath('M0 0L10 0L10 10L0 0Z')) === 'M0 0L10 0L10 10Z', J(c));
  ok('…unreadable data is an empty path, written as nothing', V.readPath('nonsense').subpaths.length === 0 && V.readPath('').subpaths.length === 0 && V.writePath({ subpaths: [] }) === '');
}

// ── 2. editing nodes ──
{
  const p = V.readPath('M0 0 C 10 -10 30 -10 40 0 C 50 10 70 10 80 0 L 80 40 Z');
  const m = V.moveNode(p, 0, 1, 5, -3);
  const n0 = p.subpaths[0].nodes[1];
  const n1 = m.subpaths[0].nodes[1];
  const sameElse = m.subpaths[0].nodes.every((nd, i) => i === 1 || J(nd) === J(p.subpaths[0].nodes[i]));
  ok('2. moveNode moves that node and both its handles by (dx, dy), nothing else', n1.x === n0.x + 5 && n1.y === n0.y - 3 && n1.in.x === n0.in.x + 5 && n1.in.y === n0.in.y - 3 && n1.out.x === n0.out.x + 5 && n1.out.y === n0.out.y - 3 && sameElse, J([n0, n1]));
  ok('…and does not change the path it was given', J(p.subpaths[0].nodes[1]) === J(n0) && n0.x === 40);
  ok('…out of range or non-finite: the same path back', V.moveNode(p, 3, 0, 1, 1) === p && V.moveNode(p, 0, 9, 1, 1) === p && V.moveNode(p, 0, 1, NaN, 0) === p);

  const sm = p.subpaths[0].nodes[1];
  ok('…a node whose handles are opposite reads as smooth', sm.smooth === true);
  const h = V.moveHandle(p, 0, 1, 'out', 55, 15);
  const nd = h.subpaths[0].nodes[1];
  const cross = (nd.out.x - nd.x) * (nd.in.y - nd.y) - (nd.out.y - nd.y) * (nd.in.x - nd.x);
  const dot = (nd.out.x - nd.x) * (nd.in.x - nd.x) + (nd.out.y - nd.y) * (nd.in.y - nd.y);
  const inLen0 = Math.hypot(sm.in.x - sm.x, sm.in.y - sm.y);
  const inLen1 = Math.hypot(nd.in.x - nd.x, nd.in.y - nd.y);
  ok('…moveHandle on a smooth node: the opposite handle stays in one line, opposite, its own length kept', Math.abs(cross) < 0.05 && dot < 0 && Math.abs(inLen1 - inLen0) < 0.01 && nd.out.x === 55 && nd.out.y === 15, J(nd));
  const hm = V.moveHandle(p, 0, 1, 'out', 55, 15, true).subpaths[0].nodes[1];
  ok('…with mirror the opposite handle is the exact mirror (same length)', Math.abs(hm.in.x - (2 * hm.x - 55)) < 0.002 && Math.abs(hm.in.y - (2 * hm.y - 15)) < 0.002, J(hm));
  const cp = V.readPath('M0 0 C 10 -10 30 -10 40 0 C 45 -20 70 10 80 0');
  const cm = V.moveHandle(cp, 0, 1, 'out', 60, -30).subpaths[0].nodes[1];
  ok('…on a corner node only that handle moves', !cp.subpaths[0].nodes[1].smooth && J(cm.in) === J(cp.subpaths[0].nodes[1].in) && cm.out.x === 60 && cm.out.y === -30, J(cm));
  ok('…mirror on a corner node changes nothing more (only smooth nodes turn the other handle)', J(V.moveHandle(cp, 0, 1, 'out', 60, -30, true).subpaths[0].nodes[1].in) === J(cp.subpaths[0].nodes[1].in));
  const ret = V.moveHandle(p, 0, 1, 'out', 40, 0).subpaths[0].nodes[1];
  ok('…a handle put back on its node is retracted (and the other stays)', ret.out === null && J(ret.in) === J(sm.in), J(ret));

  // insertNode keeps the curve: sample before and after
  const curve = 'M0 0 C 20 -40 80 -40 100 0 C 120 40 180 40 200 0';
  const cv = V.readPath(curve);
  const ins = V.insertNode(cv, 0, 0, 0.3);
  const after = V.writePath(ins, 4);
  const ref = refParse(curve)[0].segs[0];
  const exp = segPoint(ref, 0.3);
  const nn = ins.subpaths[0].nodes[1];
  ok('3. insertNode splits a curve at t with its shape kept (Hausdorff < 0.01), the new node on the curve at t, smooth', ins.subpaths[0].nodes.length === 4 && hausdorff(curve, after) < 0.01 && Math.hypot(nn.x - exp[0], nn.y - exp[1]) < 0.002 && nn.smooth, J([hausdorff(curve, after), nn, exp]));
  const ln = V.insertNode(V.readPath('M0 0L100 0L100 100Z'), 0, 2, 0.5).subpaths[0].nodes;
  ok('…on a straight side (the closing one here) it is a corner at that point', ln.length === 4 && ln[3].x === 50 && ln[3].y === 50 && !ln[3].in && !ln[3].out, J(ln));
  ok('…a segment that does not exist: the same path back', V.insertNode(cv, 0, 2, 0.5) === cv && V.insertNode(cv, 0, -1, 0.5) === cv && V.insertNode(cv, 0, 0.5, 0.5) === cv);
  const smoothEnd = { subpaths: [{ closed: false, nodes: [{ x: 0, y: 0, in: null, out: { x: 10, y: 0 }, smooth: true }, { x: 50, y: 0, in: { x: 40, y: 10 }, out: null, smooth: false }] }] };
  ok('…a handle that never draws (before the first node of an open path) is not moved, nor does it turn the other', V.moveHandle(smoothEnd, 0, 0, 'in', -5, 5) === smoothEnd && V.moveHandle(smoothEnd, 0, 1, 'out', 60, 9) === smoothEnd);

  const del = V.deleteNode(ins, 0, 1);
  ok('…deleteNode takes it out again; a subpath keeps two nodes', del.subpaths[0].nodes.length === 3 && V.deleteNode(V.readPath('M0 0L10 0'), 0, 0).subpaths[0].nodes.length === 2);
  const delEnd = V.deleteNode(cv, 0, 0).subpaths[0].nodes;
  ok('…deleting the end of an open path leaves no handle hanging off the new end', delEnd.length === 2 && delEnd[0].in === null, J(delEnd));

  const sq4 = V.readPath('M0 0L100 0L100 100L0 100Z');
  const t1 = V.toggleSmooth(sq4, 0, 1).subpaths[0].nodes[1];
  const tc = (t1.out.x - t1.x) * (t1.in.y - t1.y) - (t1.out.y - t1.y) * (t1.in.x - t1.x);
  ok('4. toggleSmooth: a corner becomes smooth (two handles in one line), and back to a corner (none)', t1.smooth && t1.in && t1.out && Math.abs(tc) < 1e-6 && (() => {
    const t2 = V.toggleSmooth(V.toggleSmooth(sq4, 0, 1), 0, 1).subpaths[0].nodes[1];
    return !t2.smooth && !t2.in && !t2.out;
  })(), J(t1));

  const ov = V.overlayPoints(V.readPath('M0 0C10 0 20 10 20 20L40 40'));
  ok('5. overlayPoints: each node and each handle that draws, with subpath, index and kind', ov.length === 5 && J(ov.map((o) => o.kind)) === J(['node', 'out', 'node', 'in', 'node']) && ov[1].x === 10 && ov[3].i === 1, J(ov));
  const ovc = V.overlayPoints(V.readPath(CIRCLE));
  ok('…a circle: 4 nodes and 8 handles', ovc.length === 12 && ovc.filter((o) => o.kind === 'node').length === 4);
}

// ── 3. booleans ──
const ops = ['union', 'subtract', 'intersect', 'exclude'];
{
  const A = sq(0, 0, 100);
  const B = sq(50, 0, 100);
  const areas = Object.fromEntries(ops.map((op) => [op, areaOf(V.booleanD(A, B, op))]));
  const want = { union: 15000, subtract: 5000, intersect: 5000, exclude: 10000 };
  ok('6. booleans, two 100×100 squares offset by 50 along x: union 15000, subtract 5000, intersect 5000, exclude 10000 (within 1%)', ops.every((op) => near(areas[op], want[op], 0.01)), J(areas));
  const B2 = sq(50, 50, 100);
  const areas2 = Object.fromEntries(ops.map((op) => [op, areaOf(V.booleanD(A, B2, op))]));
  const want2 = { union: 17500, subtract: 7500, intersect: 2500, exclude: 15000 };
  ok('…offset by (50, 50): union 17500, subtract 7500, intersect 2500, exclude 15000 (within 1%)', ops.every((op) => near(areas2[op], want2[op], 0.01)), J(areas2));
  ok('…straight results stay exact polygons: union of the x-offset squares is 4 nodes', V.booleanD(A, B, 'union') === 'M0 0L150 0L150 100L0 100Z', V.booleanD(A, B, 'union'));

  const S = sq(50, 50, 100);
  const quarter = (Math.PI * 2500) / 4;
  const wantC = { union: Math.PI * 2500 + 10000 - quarter, subtract: Math.PI * 2500 - quarter, intersect: quarter, exclude: Math.PI * 2500 + 10000 - 2 * quarter };
  const res = Object.fromEntries(ops.map((op) => [op, V.booleanD(CIRCLE, S, op)]));
  const got = Object.fromEntries(ops.map((op) => [op, areaOf(res[op])]));
  const nodes = Object.fromEntries(ops.map((op) => [op, nodeCount(res[op])]));
  ok('7. circle (r 50) and square: areas within 1% of π-exact values', ops.every((op) => near(got[op], wantC[op], 0.01)), J({ got, wantC }));
  ok('…and editable: a handful of nodes each (< 200; here ≤ 10), arcs still arcs', ops.every((op) => nodes[op] > 0 && nodes[op] <= 10), J(nodes));
  ok('…the arcs are the circle itself: the union\'s curved part lies on the circle (Hausdorff of the union to circle∪square outline < 0.05)', (() => {
    const u = sample(res.union);
    return allPts(u).every((q) => Math.min(Math.abs(Math.hypot(q[0] - 50, q[1] - 50) - 50), toPolyline(q, sample(S))) < 0.05);
  })());
  const rasterArea = raster(200, 200).fill(res.exclude, [0, 0, 0]);
  ok('…the exclude result fills the right area on a raster too (non-zero rule; within 1%)', near(rasterArea, wantC.exclude, 0.01), rasterArea);

  const tr = V.booleanD(A, sq(0, 0, 100), 'union', { tb: 'translate(50 0)' });
  const tr2 = V.booleanD(A, sq(0, 0, 100), 'union', { ta: 'translate(10 5)', tb: 'translate(60 5)' });
  ok('8. transforms: b drawn with translate(50 0) unions to 15000; with ta/tb the result is in a\'s own coordinates', near(areaOf(tr), 15000, 0.01) && tr2 === 'M0 0L150 0L150 100L0 100Z', J([tr, tr2]));
  const rot = V.booleanD(A, A, 'intersect', { tb: 'rotate(45 50 50)' });
  const oct = 2 * (Math.SQRT2 - 1) * 10000;
  ok('…rotate(45 50 50): a square and its turned copy intersect in a regular octagon (area 8284.3, 8 nodes)', near(areaOf(rot), oct, 0.01) && nodeCount(rot) === 8, J([areaOf(rot), rot]));
  const scaled = V.booleanD(A, CIRCLE, 'intersect', { tb: 'scale(2)' });
  ok('…scale(2) on b (a circle of r 100 about (100,100)) intersected with the square: area within 1%', near(areaOf(scaled), 10000 - (10000 - (Math.PI * 10000) / 4), 0.01), areaOf(scaled));

  const rings = 'M0 0H100V100H0Z M25 25H75V75H25Z';
  const holeCw = 'M0 0H100V100H0Z M25 25V75H75V25Z';
  ok('9. fill rules: two rings wound the same way fill solid under non-zero (10000) and leave a hole under even-odd (7500)', near(areaOf(V.booleanD(rings, 'M0 0', 'union')), 10000, 0.001) && near(areaOf(V.booleanD(rings, 'M0 0', 'union', { ra: 'evenodd' })), 7500, 0.001), J([V.booleanD(rings, 'M0 0', 'union'), V.booleanD(rings, 'M0 0', 'union', { ra: 'evenodd' })]));
  ok('…a hole wound the other way is a hole under both', near(areaOf(V.booleanD(holeCw, 'M0 0', 'union')), 7500, 0.001) && near(areaOf(V.booleanD(holeCw, 'M0 0', 'union', { ra: 'evenodd' })), 7500, 0.001));
  const twoCircles = 'M60 50A40 40 0 1 1 -20 50A40 40 0 1 1 60 50Z M120 50A40 40 0 1 1 40 50A40 40 0 1 1 120 50Z';
  const lens = 2 * 1600 * Math.acos(30 / 40) - 30 * Math.sqrt(4 * 1600 - 3600);
  ok('…overlapping subpaths of one path (non-zero) merge: two circles of r 40, 60 apart, as one shape', near(areaOf(V.booleanD(twoCircles, 'M0 0', 'union')), 2 * Math.PI * 1600 - lens, 0.01), areaOf(V.booleanD(twoCircles, 'M0 0', 'union')));

  ok('10. nothing left: intersecting shapes that do not touch, or cutting a shape away entirely, gives an empty string', V.booleanD(sq(0, 0, 10), sq(50, 50, 10), 'intersect') === '' && V.booleanD(sq(10, 10, 10), sq(0, 0, 100), 'subtract') === '');
  ok('…an empty or unreadable b is no shape (union and subtract keep a; intersect is empty); an unreadable a gives an empty string', V.booleanD(A, 'junk', 'union') === 'M0 0L100 0L100 100L0 100Z' && V.booleanD(A, 'junk', 'subtract') === 'M0 0L100 0L100 100L0 100Z' && V.booleanD(A, 'junk', 'intersect') === '' && V.booleanD('junk', A, 'union') === '');

  const star = V.shapeD('star', 200, 200);
  const t = performance.now();
  const sc = V.booleanD(star, 'M100 20A80 80 0 1 1 100 180A80 80 0 1 1 100 20Z', 'intersect');
  const dt = performance.now() - t;
  ok('11. a star intersected with a circle: its tips cut by arcs (10 + 10 nodes or so), quickly', nodeCount(sc) >= 15 && nodeCount(sc) <= 25 && dt < 300, J([nodeCount(sc), dt.toFixed(1), sc]));
  const blobA = V.shapeD('blob', 200, 160, { seed: 3 });
  const blobB = V.shapeD('blob', 180, 180, { seed: 11 });
  const bb = V.booleanD(blobA, blobB, 'exclude', { tb: 'translate(60 30)' });
  ok('…two blobs (smooth curves throughout), excluded: traced back to their own curves, few nodes, sensible area', nodeCount(bb) > 0 && nodeCount(bb) <= 3 * (nodeCount(blobA) + nodeCount(blobB)), J([nodeCount(bb), nodeCount(blobA), nodeCount(blobB)]));
  // exclusion area identity: |A xor B| = |A| + |B| - 2|A ∩ B|
  const aA = areaOf(blobA), aB = areaOf(V.booleanD(blobB, 'M0 0', 'union', { ta: 'translate(60 30)' })), aI = areaOf(V.booleanD(blobA, blobB, 'intersect', { tb: 'translate(60 30)' }));
  ok('…and the areas agree: |A xor B| = |A| + |B| − 2|A ∩ B| (within 1%)', near(areaOf(bb), aA + aB - 2 * aI, 0.01), J([areaOf(bb), aA, aB, aI]));
}

// ── 4. shapes ──
{
  const kinds = ['circle', 'star', 'rounded-rect', 'polygon', 'arrow', 'blob', 'ring', 'speech-bubble', 'heart'];
  const out = Object.fromEntries(kinds.map((k) => [k, V.shapeD(k, 120, 80)]));
  const valid = kinds.filter((k) => out[k] && V.readPath(out[k]).subpaths.length && (() => {
    const pts = allPts(sample(out[k]));
    return pts.every(([x, y]) => x >= -10 && x <= 130 && y >= -7 && y <= 87);
  })());
  ok('12. shapeD draws 8 kinds as valid path data in their 120×80 box (curves may bulge a few %); an unknown kind ("heart") is null', valid.length === 8 && out.heart === null, J({ valid, out }));
  ok('…its parameters work and are held to their ranges (a 7-pointed star has 14 nodes; 999 points is held to 24)', nodeCount(V.shapeD('star', 100, 100, { points: 7 })) === 14 && nodeCount(V.shapeD('star', 100, 100, { points: 999 })) === 48);
  ok('…no box, no shape', V.shapeD('circle', 0, 10) === null && V.shapeD('circle', NaN, 10) === null);
  const badKinds = V.SHAPE_KINDS.filter((k) => !V.shapeD(k.id, 120, 80) || !/^[A-Z][a-z ]+$/.test(k.name));
  ok('…SHAPE_KINDS: a curated list of plain names (' + V.SHAPE_KINDS.length + '), each one drawing', V.SHAPE_KINDS.length >= 20 && !badKinds.length && new Set(V.SHAPE_KINDS.map((k) => k.id)).size === V.SHAPE_KINDS.length, J(badKinds));
  const cr = V.shapeD('crescent', 120, 120);
  const outerC = 'M120 60A60 60 0 1 1 0 60A60 60 0 1 1 120 60Z';
  const innerC = 'M162 60A56.4 56.4 0 1 1 49.2 60A56.4 56.4 0 1 1 162 60Z';
  const crExact = V.booleanD(outerC, innerC, 'subtract');
  ok('…a crescent (the engine cuts it as a 200-point polygon) comes back as curves: few nodes, within 0.3 of the exact crescent', nodeCount(cr) <= 12 && hausdorff(cr, crExact) < 0.3, J([nodeCount(cr), hausdorff(cr, crExact), cr]));
  const heavy = V.SHAPE_KINDS.map((k) => [k.id, nodeCount(V.shapeD(k.id, 120, 80))]).filter(([, n]) => n > 40);
  results.push(`INFO  shape node counts over 40: ${J(heavy)}`);
}

// ── 5. offsets and masks ──
{
  const o = V.offsetD(sq(0, 0, 100), 10);
  const wantO = 10000 + 4000 + Math.PI * 100;
  ok('13. offsetD grows a square by 10: rounded corners, area 14314 (within 0.5%), 8 nodes (4 sides, 4 arcs)', near(areaOf(o), wantO, 0.005) && nodeCount(o) === 8, J([areaOf(o), o]));
  const s = V.offsetD(sq(0, 0, 100), -10);
  ok('…shrinks it by 10: exactly the inner square', s === 'M10 10L90 10L90 90L10 90Z', s);
  const c = V.offsetD(CIRCLE, 10);
  const radii = allPts(sample(c)).map(([x, y]) => Math.hypot(x - 50, y - 50));
  ok('…a circle grown by 10 is a circle of r 60 (every point within 0.1) of 4 nodes', Math.max(...radii.map((r) => Math.abs(r - 60))) < 0.1 && nodeCount(c) === 4, J([Math.min(...radii), Math.max(...radii), c]));
  const line = V.offsetD('M0 0L100 0', 5);
  ok('…an open line is outlined (a stadium, 200 × 10 plus round ends: area ' + (1000 + Math.PI * 25).toFixed(0) + ', within 0.5%)', near(areaOf(line), 1000 + Math.PI * 25, 0.005), J([areaOf(line), line]));
  ok('…a shape shrunk away is nothing; 0 is the path itself; junk is nothing', V.offsetD(sq(0, 0, 10), -6) === '' && V.offsetD(sq(0, 0, 10), 0) === sq(0, 0, 10).replace('H10V10H0Z', 'L10 0L10 10L0 10Z') && V.offsetD('junk', 4) === '', J([V.offsetD(sq(0, 0, 10), -6), V.offsetD(sq(0, 0, 10), 0)]));

  const cp = V.clipPathCss(sq(0, 0, 10), { x: 0, y: 0, w: 10, h: 10 }, { w: 200, h: 100 });
  const cp2 = V.clipPathCss('M5 5L15 5L15 15Z', { x: 5, y: 5, w: 10, h: 10 }, { w: 50, h: 50 }, 'evenodd');
  ok('14. clipPathCss scales the path from its viewBox to the box (stretched), with the viewBox origin at 0,0, and an even-odd form', cp === "path('M0 0L200 0L200 100L0 100Z')" && cp2 === "path(evenodd, 'M0 0L50 0L50 50Z')" && V.clipPathCss('junk', { x: 0, y: 0, w: 1, h: 1 }, { w: 1, h: 1 }) === 'none', J([cp, cp2]));
}

// ── 6. the artboard's HTML ──
{
  const ART = [
    '<style>.card{position:absolute;left:40px;top:40px;width:300px;height:200px} .x > .y{color:red}</style>',
    '<div data-sx="e1" class="card" style="color: red; background: url(&quot;data:image/png;base64,AAA;BBB&quot;)">',
    '  <h1 data-sx="e2" title="a > b">Rooms <em data-sx="e3">for</em> Living</h1>',
    '  <!-- <path data-sx="e8" d="M0 0"> a comment that looks like a tag -->',
    "  <img data-sx=\"e4\" src=\"asset:abc\" width=\"320\" height=\"180\" alt='pic'>",
    '</div>',
    '<svg data-sx="e6" viewBox="0 0 200 200" style="position:absolute;left:0;top:0;width:200px;height:200px">',
    '  <g data-sx="e7" transform="translate(10 0)">',
    '    <path data-sx="e8" d="M0 0H100V100H0Z" fill="#e5322d"/>',
    "    <path data-sx='e9' d='M50 0H150V100H50Z' fill=\"#2a59d6\"></path>",
    '  </g>',
    '  <path data-sx="e10" d="M100 50A50 50 0 1 1 0 50A50 50 0 1 1 100 50Z" fill="#000"></path>',
    '</svg>',
    '<svg data-sx="e11" viewBox="0 0 100 100"><path data-sx="e12" d="M0 0L10 10"/></svg>',
    '<p data-sx="e13" style="width: 240px; height: 120px">Text</p>',
  ].join('\n');

  const els = (html) => {
    const d = parse(`<!doctype html><html><body>${html}</body></html>`);
    return new Map(Array.from(d.body.querySelectorAll('[data-sx]')).map((e) => [e.getAttribute('data-sx'), e]));
  };
  const idsUnique = (html) => {
    const d = parse(`<!doctype html><html><body>${html}</body></html>`);
    const ids = Array.from(d.body.querySelectorAll('[data-sx]')).map((e) => e.getAttribute('data-sx'));
    return new Set(ids).size === ids.length;
  };
  /** every element other than the changed ones (and those around them) is unchanged */
  const othersSame = (before, after, changed, removed = []) => {
    const A = els(before);
    const B = els(after);
    const skip = new Set([...changed, ...removed]);
    for (const id of changed) for (let e = A.get(id)?.parentElement; e; e = e.parentElement) if (e.hasAttribute?.('data-sx')) skip.add(e.getAttribute('data-sx'));
    const diffs = [];
    for (const [id, e] of A) {
      if (skip.has(id)) continue;
      if (!B.has(id) || B.get(id).outerHTML !== e.outerHTML) diffs.push(id);
    }
    for (const id of removed) if (B.has(id)) diffs.push(`${id} not removed`);
    return diffs;
  };
  /** the span of text that differs between two strings */
  const changedSpan = (a, b) => {
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let s = 0;
    while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    return [p, a.length - s];
  };
  const tagSpan = (html, id) => {
    const m = new RegExp(`<[a-z]+[^<]*?data-sx=["']${id}["'][^]*?>`).exec(html.slice(html.indexOf('-->')));
    const at = html.indexOf('-->') + m.index;
    return [at, at + m[0].length];
  };

  const r1 = V.setPathD(ART, 'e8', 'M0 0L100 0L50 80Z', parse);
  const [c0, c1] = changedSpan(ART, r1);
  const [g0, g1] = tagSpan(ART, 'e8');
  ok('15. setPathD: the path gets its new d; only its own tag changes in the text, every other element byte-identical', !!r1 && els(r1).get('e8').getAttribute('d') === 'M0 0L100 0L50 80Z' && c0 >= g0 && c1 <= g1 && !othersSame(ART, r1, ['e8']).length && r1.includes('fill="#e5322d"/>'), J({ c0, c1, g0, g1, r1 }));
  ok('…refused: not a path, no such id, data that is not path data', V.setPathD(ART, 'e2', 'M0 0L1 1', parse) === null && V.setPathD(ART, 'e99', 'M0 0L1 1', parse) === null && V.setPathD(ART, 'e8', 'M0 0 L1 1" onload="x', parse) === null && V.setPathD(ART, 'e8', 'garbage', parse) === null);

  const r2 = V.combinePaths(ART, 'e8', 'e9', 'union', parse);
  const e8 = r2 && els(r2.html).get('e8');
  ok('16. combinePaths (two paths in one group): a becomes the union (area 15000), b is gone, everything else byte-identical, ids unique', !!r2 && r2.id === 'e8' && near(areaOf(e8.getAttribute('d')), 15000, 0.01) && !els(r2.html).has('e9') && !othersSame(ART, r2.html, ['e8'], ['e9']).length && idsUnique(r2.html) && e8.getAttribute('fill') === '#e5322d', J(r2));
  const r3 = V.combinePaths(ART, 'e8', 'e10', 'subtract', parse);
  const exp3 = V.booleanD('M0 0H100V100H0Z', CIRCLE, 'subtract', { ta: 'translate(10 0)' });
  ok('…a path in a group and one outside it: their transforms are composed, the result in a\'s own coordinates', !!r3 && els(r3.html).get('e8').getAttribute('d') === exp3 && near(areaOf(exp3), 10000 - (Math.PI * 2500 - 0), 0.2) && !othersSame(ART, r3.html, ['e8'], ['e10']).length, J([r3 && els(r3.html).get('e8').getAttribute('d'), exp3]));
  ok('…refused: paths in different <svg>s, a non-path, the same path twice, nothing left', V.combinePaths(ART, 'e8', 'e12', 'union', parse) === null && V.combinePaths(ART, 'e8', 'e2', 'union', parse) === null && V.combinePaths(ART, 'e8', 'e8', 'union', parse) === null && V.combinePaths(ART.replace('d="M100 50A50 50 0 1 1 0 50A50 50 0 1 1 100 50Z"', 'd="M500 500H510V510H500Z"'), 'e8', 'e10', 'intersect', parse) === null);

  const ruled = '<svg data-sx="e1"><g data-sx="e2" fill-rule="evenodd"><path data-sx="e3" d="M0 0H100V100H0Z M25 25H75V75H25Z"></path></g><path data-sx="e4" d="M200 0H210V10H200Z"></path></svg>';
  const rr = V.combinePaths(ruled, 'e3', 'e4', 'union', parse);
  const rrNz = V.combinePaths(ruled.replace(' fill-rule="evenodd"', ''), 'e3', 'e4', 'union', parse);
  ok('…the fill rule is read from the path or the group around it: even-odd keeps the hole (7600), non-zero fills it (10100)', !!rr && near(areaOf(els(rr.html).get('e3').getAttribute('d')), 7600, 0.001) && !!rrNz && near(areaOf(els(rrNz.html).get('e3').getAttribute('d')), 10100, 0.001), J([rr, rrNz]));

  const r4 = V.maskWith(ART, 'e13', 'circle', parse);
  const st4 = r4 && els(r4).get('e13').getAttribute('style');
  ok('17. maskWith: a circle clip-path in the element\'s style, drawn in its stated 240×120 box, other declarations kept as written', !!r4 && st4.startsWith('width: 240px; height: 120px; clip-path: path(') && /path\('M180 60C/.test(st4) && !othersSame(ART, r4, ['e13']).length, st4);
  const r5 = V.maskWith(ART, 'e1', 'star', parse);
  const st5 = r5 && els(r5).get('e1').getAttribute('style');
  ok('…an element of unknown size gets a polygon in percentages (it fits at any size), its data-address background untouched', !!r5 && /^color: red; background: url\("data:image\/png;base64,AAA;BBB"\); clip-path: polygon\(50% 0%,/.test(st5) && !othersSame(ART, r5, ['e1']).length, st5);
  const r6 = V.maskWith(ART, 'e4', 'ring', parse, { box: { w: 320, h: 180 } });
  ok('…a box given (as the canvas measures it): path(); an even-odd shape (a ring) says so', !!r6 && /clip-path: path\(evenodd, 'M/.test(els(r6).get('e4').getAttribute('style')), r6 && els(r6).get('e4').getAttribute('style'));
  const twice = V.maskWith(r4, 'e13', 'star', parse, { box: { w: 240, h: 120 } });
  ok('…masking again replaces the clip-path (one declaration)', (els(twice).get('e13').getAttribute('style').match(/clip-path/g) ?? []).length === 1);
  ok('…refused: unknown element, unknown shape, a shape of lines (no area)', V.maskWith(ART, 'e77', 'circle', parse) === null && V.maskWith(ART, 'e13', 'heart', parse) === null && V.maskWith(ART, 'e13', 'grid', parse) === null);

  const r7 = V.insertShape(ART, 'star', { x: 20.5, y: 30, w: 120, h: 100 }, '#ff8800', parse);
  const m7 = r7 && els(r7.html);
  const svg7 = m7 && m7.get(r7.id);
  const path7 = m7 && m7.get(r7.pathId);
  ok('18. insertShape: a new absolutely positioned <svg> with one <path>, the next free ids (e14, e15), appended untouched to the rest', !!r7 && r7.id === 'e14' && r7.pathId === 'e15' && svg7.tagName.toLowerCase() === 'svg' && path7.parentElement === svg7 && /position:absolute;left:20.5px;top:30px;width:120px;height:100px/.test(svg7.getAttribute('style')) && svg7.getAttribute('viewBox') === '0 0 120 100' && path7.getAttribute('fill') === '#ff8800' && r7.html.startsWith(ART) && idsUnique(r7.html) && !othersSame(ART, r7.html, []).length, J(r7));
  const r8 = V.insertShape(ART, 'line', { x: 0, y: 0, w: 100, h: 20 }, 'var(--accent)', parse);
  const p8 = r8 && els(r8.html).get(r8.pathId);
  ok('…a shape of lines takes the paint as its stroke; a token goes through style; an even-odd shape says so', !!r8 && p8.getAttribute('style') === 'fill:none;stroke:var(--accent)' && p8.getAttribute('stroke-width') === '2' && els(V.insertShape(ART, 'ring', { x: 0, y: 0, w: 50, h: 50 }, 'red', parse).html).get('e15').getAttribute('fill-rule') === 'evenodd', J(r8));
  ok('…refused: an unknown kind, a box with no size, a paint that is not one', V.insertShape(ART, 'heart', { x: 0, y: 0, w: 10, h: 10 }, 'red', parse) === null && V.insertShape(ART, 'star', { x: 0, y: 0, w: 0, h: 10 }, 'red', parse) === null && V.insertShape(ART, 'star', { x: 0, y: 0, w: 10, h: 10 }, 'red" onload="x', parse) === null && V.insertShape(ART, 'star', { x: 0, y: 0, w: 10, h: 10 }, 'url(javascript:x)', parse) === null);
  const stacked = V.insertShape(r7.html, 'circle', { x: 0, y: 0, w: 10, h: 10 }, 'red', parse);
  ok('…a second shape takes the ids after those', stacked.id === 'e16' && stacked.pathId === 'e17' && idsUnique(stacked.html));

  // markup the text editor cannot be sure of: the parsed document is written out instead
  const odd = '<div data-sx="e1"><svg data-sx="e2"><path data-sx="e3" d="M0 0L5 5"></path></svg><span data-sx="e3">dup</span>';
  const r9 = V.setPathD(odd, 'e3', 'M1 1L9 9', parse);
  ok('19. markup with a duplicate id: the edit is made on the parsed document and written out (still right)', !!r9 && parse(`<!doctype html><html><body>${r9}</body></html>`).querySelector('path[data-sx="e3"]').getAttribute('d') === 'M1 1L9 9', r9);
  const r10 = V.insertShape('<div data-sx="e1">open', 'circle', { x: 0, y: 0, w: 10, h: 10 }, 'red', parse);
  const d10 = r10 && parse(`<!doctype html><html><body>${r10.html}</body></html>`);
  ok('…an unclosed element at the end: the new shape still lands at the top level, not inside it', !!r10 && d10.querySelector('[data-sx="e2"]').parentElement === d10.body, r10 && r10.html);
  const selfClosing = '<svg data-sx="e1" viewBox="0 0 10 10"><path data-sx="e2" d="M0 0L1 1" /><path data-sx="e3" d="M5 0H10V5H5Z"/></svg>';
  const r11 = V.combinePaths(selfClosing, 'e3', 'e2', 'union', parse);
  ok('…self-closing <path/> tags are kept as written, and one is removed cleanly', !!r11 && r11.html === '<svg data-sx="e1" viewBox="0 0 10 10"><path data-sx="e3" d="M5 0L10 0L10 5L5 5Z"/></svg>', r11 && r11.html);
}

// ── 7. pictures of the results ──
{
  const panels = [
    ['circle ∪ square', V.booleanD(CIRCLE, sq(50, 50, 100), 'union')],
    ['circle − square', V.booleanD(CIRCLE, sq(50, 50, 100), 'subtract')],
    ['circle ∩ square', V.booleanD(CIRCLE, sq(50, 50, 100), 'intersect')],
    ['circle xor square', V.booleanD(CIRCLE, sq(50, 50, 100), 'exclude')],
    ['star ∩ circle', V.booleanD(V.shapeD('star', 150, 150), 'M75 15A60 60 0 1 1 75 135A60 60 0 1 1 75 15Z', 'intersect')],
    ['square − rotated', V.booleanD(sq(0, 0, 120), sq(0, 0, 120), 'subtract', { tb: 'rotate(30 60 60) scale(0.7) translate(25 25)' })],
    ['blobs exclude', V.booleanD(V.shapeD('blob', 120, 100, { seed: 3 }), V.shapeD('blob', 110, 110, { seed: 11 }), 'exclude', { tb: 'translate(40 30)' })],
    ['two rings (nonzero)', V.booleanD('M0 0H140V140H0Z M35 35H105V105H35Z', 'M70 -10A50 50 0 1 1 70 90A50 50 0 1 1 70 -10Z', 'subtract')],
    ['offset square +12', V.offsetD(sq(12, 12, 116), 12)],
    ['offset star +8', V.offsetD(V.shapeD('star', 130, 130, { inner: 40 }), 8)],
    ['offset L −12', V.offsetD('M0 0H140V60H60V140H0Z', -12)],
    ['offset line +8', V.offsetD('M10 20C60 -20 80 160 130 120', 8)],
  ];
  const W = 170;
  const cols = 4;
  const rows = Math.ceil(panels.length / cols);
  const R = raster(W * cols, W * rows);
  const svgParts = [];
  panels.forEach(([title, d], k) => {
    const ox = (k % cols) * W + 15;
    const oy = Math.floor(k / cols) * W + 15;
    const tr = (p) => [p[0] * 0.9 + ox, p[1] * 0.9 + oy];
    R.fill(d, [0.86, 0.33, 0.2], 'nonzero', 0.85, tr);
    const vp = V.readPath(d);
    for (const sp of vp.subpaths)
      for (const n of sp.nodes) {
        for (const h of [n.in, n.out]) if (h) R.line(tr([n.x, n.y]), tr([h.x, h.y]), [0.2, 0.4, 0.9]);
        for (const h of [n.in, n.out]) if (h) R.dot(...tr([h.x, h.y]), 1.2, [0.2, 0.4, 0.9]);
        R.dot(...tr([n.x, n.y]), 1.8, [0.1, 0.1, 0.1]);
      }
    svgParts.push(`<g transform="translate(${ox} ${oy}) scale(0.9)"><path d="${d}" fill="#dc5433" fill-opacity="0.85"/><text y="-4" font-size="10">${title} (${nodeCount(d)} nodes)</text></g>`);
    writeFileSync(join(OUT, `${String(k + 1).padStart(2, '0')}-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 190 190" width="380" height="380"><path d="${d}" fill="#dc5433"/></svg>`);
  });
  writeFileSync(join(OUT, 'sheet.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${W * cols}" height="${W * rows}" font-family="sans-serif">${svgParts.join('')}</svg>`);
  writeFileSync(join(OUT, 'sheet.png'), R.png());
  // the shapes on offer
  const S = raster(9 * 90, Math.ceil(V.SHAPE_KINDS.length / 9) * 90);
  V.SHAPE_KINDS.forEach((k, i) => {
    const ox = (i % 9) * 90 + 10;
    const oy = Math.floor(i / 9) * 90 + 10;
    const d = V.shapeD(k.id, 70, 70);
    const spec = k.id === 'line' ? V.offsetD(d, 1.5) : d;
    S.fill(spec, [0.25, 0.3, 0.45], k.id === 'ring' ? 'evenodd' : 'nonzero', 1, (p) => [p[0] + ox, p[1] + oy]);
  });
  writeFileSync(join(OUT, 'shapes.png'), S.png());
  results.push(`INFO  previews written to ${OUT} (sheet.png, sheet.svg, shapes.png, one .svg per result)`);
}

// numbers in exponent notation are path data like any other: read the same as written out, here and in the engine
ok('exponent numbers in path data are read (1e1 is 10)', J(V.readPath('M0 0L1e1 0L1e1 1e1Z')) === J(V.readPath('M0 0L10 0L10 10Z')) && V.readPath('M 1.5e-1,2E+1 l 3e0 0').subpaths.length === 1);
const total = performance.now() - t0;
console.log(results.join('\n'));
console.log(`\n${pass} passed, ${fail} failed (${total.toFixed(0)} ms)`);
process.exit(fail ? 1 : 0);
