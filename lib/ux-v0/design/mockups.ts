// lib/ux-v0/design/mockups.ts — a finished design shown on the things it will live on: a phone, a laptop, a tablet,
// a poster on a wall, a billboard, a hanging shop sign, a product box, a tote, a t-shirt, business cards and a can.
//
// A designer judges branding in its place: whether a mark holds at the size of a card, whether a colour still reads
// on canvas, how a poster sits on a wall. SocriaUX has no photographs to put a design into and fetches none, so every
// scene here is drawn on a 2D canvas: shapes, gradients, soft shadows and procedural texture, lit from one side, in
// quiet neutrals that leave the design the only strong colour in the picture. Every picture is a drawn mockup and says
// so in its corner; it is never passed off as a photograph.
//
// The design is not pasted on as a flat rectangle. It is mapped onto each surface with true perspective (a homography
// from the unit square to the surface's four corners, drawn as a grid of small triangles), wrapped around a cylinder
// on the can, and bent with the cloth on the tote and the t-shirt, so its straight lines converge, curve and fold as
// they would on the thing itself. Light and material lie over it (glare on glass, grain in paper, weave and folds
// multiplied into a print) so that it reads as printed on, not floating above.
//
// Where a surface's shape differs from the design's (fitRect), a screen shows the top of a tall design, as a page
// opens at its start; anything printed holds the whole design on its own ground colour. That ground colour is carried
// onto the object where it helps: the sides of the box, the backs of the cards, the cloth of the shirt, the can.
//
// Where each scene puts the design is a pure function of the design's size (mockupLayout), so where any point of the
// design lands in the picture is known exactly. The browser check uses that to prove the mapping is real.

export type MockupId = 'phone' | 'laptop' | 'tablet' | 'poster-wall' | 'billboard' | 'shop-sign' | 'box' | 'tote' | 'tshirt' | 'business-cards' | 'can';

/** A point in pixels, [x, y], y down. */
export type Pt = [number, number];

export interface MockupInfo {
  id: MockupId;
  name: string;
  group: 'devices' | 'print' | 'packaging' | 'clothing' | 'signage';
  note: string;
  /** the design aspect (w/h) this scene suits best */
  aspect: number;
}

export const MOCKUPS: readonly MockupInfo[] = [
  { id: 'phone', name: 'Phone', group: 'devices', note: 'A phone turned three-quarters to the light. The screen shows the top of the design, as a page opens at its start.', aspect: 390 / 844 },
  { id: 'laptop', name: 'Laptop', group: 'devices', note: 'An open laptop on a desk, seen from the front and above. The screen shows the top of the design.', aspect: 1440 / 900 },
  { id: 'tablet', name: 'Tablet', group: 'devices', note: 'A tablet lying on a desk at an angle. The screen shows the top of the design.', aspect: 834 / 1194 },
  { id: 'poster-wall', name: 'Poster on a wall', group: 'print', note: 'A paper poster taped to a plaster wall, seen at an angle. The whole design, on its ground colour.', aspect: 1 / Math.SQRT2 },
  { id: 'billboard', name: 'Billboard', group: 'signage', note: 'A 2:1 billboard on steel posts against the sky. The whole design, on its ground colour.', aspect: 2 },
  { id: 'shop-sign', name: 'Hanging shop sign', group: 'signage', note: 'A painted sign hanging from an iron bracket on a brick shopfront, the street behind it. The whole design, on its ground colour.', aspect: 1 },
  { id: 'box', name: 'Product box', group: 'packaging', note: 'A carton standing at an angle. The design on its front; the side and top in its ground colour.', aspect: 0.75 },
  { id: 'tote', name: 'Tote bag', group: 'clothing', note: 'A canvas tote hanging from a peg. The design printed on its front, the weave and folds running through it.', aspect: 0.85 },
  { id: 'tshirt', name: 'T-shirt', group: 'clothing', note: 'A t-shirt laid flat, dyed the design’s ground colour. The design printed on the chest, folds and all.', aspect: 0.8 },
  { id: 'business-cards', name: 'Business cards', group: 'print', note: 'A small fanned stack of cards on a desk. The top card shows the design; the others their backs, in its ground colour.', aspect: 85 / 55 },
  { id: 'can', name: 'Can', group: 'packaging', note: 'An aluminium can. The design wrapped around its front, its ground colour carried all the way round.', aspect: 0.78 },
];

// ── projective mapping ──────────────────────────────────────────────────────────────────────────────────────────────

/** 3×3 homography mapping the unit square (0,0)-(1,0)-(1,1)-(0,1) to a quad given as four points in that order. */
export function homography(quad: readonly [Pt, Pt, Pt, Pt]): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  let g = 0;
  let h = 0;
  if (sx !== 0 || sy !== 0) {
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const den = dx1 * dy2 - dx2 * dy1;
    // (three corners in a line have no projective map: the parallelogram on the first, second and fourth stands in)
    if (Math.abs(den) > 1e-12) {
      g = (sx * dy2 - dx2 * sy) / den;
      h = (dx1 * sy - sx * dy1) / den;
    }
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

/** Where the homography `h` carries the point (x, y) of the unit square. */
export function applyHomography(h: readonly number[], x: number, y: number): Pt {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

/** The map back: from a point in the quad to the unit square (a point of a mockup to a point of the design). */
export function invertHomography(h: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, i, k] = h;
  const m = [e * k - f * i, c * i - b * k, b * f - c * e, f * g - d * k, a * k - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d];
  const s = m[8] !== 0 ? m[8] : 1;
  return m.map((v) => v / s);
}

/**
 * Draw `img` (its whole area, or `src` rect) onto `quad` with true perspective, by subdividing into a grid of triangles
 * each drawn with an affine transform and clip (grid default 16×16; seams must not show: overlap each triangle slightly).
 *
 * Each triangle's clip is grown by about a device pixel, so the antialiased edge of one lies over the solid inside of
 * its neighbour and no line of background shows between them; the quad's own outline is clipped exactly, so the
 * overlap never reaches past its edge. Draw an opaque picture with an ordinary composite: a translucent one, or a
 * blend mode, would be applied twice where triangles overlap.
 */
export function drawToQuad(ctx: CanvasRenderingContext2D, img: CanvasImageSource, iw: number, ih: number, quad: readonly [Pt, Pt, Pt, Pt], opts: { grid?: number; src?: { x: number; y: number; w: number; h: number } } = {}): void {
  const src = opts.src ?? { x: 0, y: 0, w: iw, h: ih };
  if (!(iw > 0 && ih > 0 && src.w > 0 && src.h > 0)) return;
  const g = clamp(Math.round(opts.grid ?? 16), 1, 96);
  const H = homography(quad);
  if (!H.every(Number.isFinite)) return;
  const pts: Pt[] = [];
  for (let j = 0; j <= g; j++) {
    for (let i = 0; i <= g; i++) {
      const u = i / g;
      const v = j / g;
      // (a quad folded over itself has no inside to draw)
      if (H[6] * u + H[7] * v + H[8] <= 0) return;
      pts.push(applyHomography(H, u, v));
    }
  }
  drawMesh(ctx, img, iw, ih, src, g, g, pts);
}

/**
 * Draw `img` wrapped around a vertical cylinder seen from the front (a can): column strips foreshortened by cos, with
 * shading. `arc` is how far round the cylinder the picture reaches (radians), centred on the front; what would fall
 * behind the cylinder is not drawn. `top` and `bottom` are where the picture's edges meet the cylinder's axis.
 * `view.tilt` looks down onto the cylinder a little (the ratio of a circle's height to its width as seen), so the
 * picture's top and bottom edges bow the way a label's do; `view.shade` sets how much light and shade lie over it.
 */
export function drawToCylinder(ctx: CanvasRenderingContext2D, img: CanvasImageSource, iw: number, ih: number, c: { cx: number; top: number; bottom: number; radius: number; arc: number }, view: { tilt?: number; shade?: number; src?: { x: number; y: number; w: number; h: number } } = {}): void {
  const { cx, top, bottom, radius: r } = c;
  const arc = Math.min(TAU, Math.abs(c.arc));
  const src = view.src ?? { x: 0, y: 0, w: iw, h: ih };
  if (!(iw > 0 && ih > 0 && r > 0 && arc > 0 && bottom > top && src.w > 0 && src.h > 0)) return;
  const tilt = view.tilt ?? 0;
  const shade = clamp(view.shade ?? 1, 0, 1);
  const a0 = Math.max(-arc / 2, -Math.PI / 2);
  const a1 = Math.min(arc / 2, Math.PI / 2);
  const px = devicePx(ctx);
  const hgt = bottom - top;
  const bow = Math.abs(r * tilt);
  const X = (a: number) => cx + r * Math.sin(a);
  const O = (a: number) => r * tilt * Math.cos(a);
  const U = (a: number) => src.x + (a / arc + 0.5) * src.w;
  // the label's visible outline, exact: the strips overlap inside it and nowhere else
  const outline: Pt[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = a0 + ((a1 - a0) * i) / 64;
    outline.push([X(a), top + O(a)]);
  }
  for (let i = 64; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / 64;
    outline.push([X(a), bottom + O(a)]);
  }
  ctx.save();
  trace(ctx, outline);
  ctx.clip();
  // strips even in angle: narrow where the surface turns away, where both the squeeze and the bow change fastest
  const n = clamp(Math.ceil((r * (a1 - a0)) / (2.5 * px)), 12, 900);
  const sy0 = clamp(Math.floor(src.y - 2), 0, ih);
  const sy1 = clamp(Math.ceil(src.y + src.h + 2), 0, ih);
  for (let i = 0; i < n; i++) {
    const aa = a0 + ((a1 - a0) * i) / n;
    const ab = a0 + ((a1 - a0) * (i + 1)) / n;
    const ua = U(aa);
    const ub = U(ab);
    const du = ub - ua;
    if (du <= 0) continue;
    const xa = X(aa);
    const xb = X(ab);
    const oa = O(aa);
    const ob = O(ab);
    // a strip is a parallelogram: its two upright edges are the same height, so one affine map draws it exactly
    const ma = (xb - xa) / du;
    const mb = (ob - oa) / du;
    const md = hgt / src.h;
    const sx0 = clamp(Math.floor(ua - du - 2), 0, iw);
    const sx1 = clamp(Math.ceil(ub + du + 2), 0, iw);
    if (sx1 <= sx0 || sy1 <= sy0) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(xa - px, top - bow - 2, xb - xa + 2 * px, hgt + 2 * bow + 4);
    ctx.clip();
    ctx.transform(ma, mb, 0, md, xa - ma * ua, top + oa - mb * ua - md * src.y);
    ctx.drawImage(img, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0, sy0, sx1 - sx0, sy1 - sy0);
    ctx.restore();
  }
  if (shade > 0) {
    // light from the front left: the far side turns into shade, and a soft sheen runs where the light glances off
    const g = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
    const sheen = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
    for (let i = 0; i <= 32; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / 32;
      const t = (1 + Math.sin(a)) / 2;
      const lambert = 0.34 + 0.66 * Math.max(0, Math.cos(a + 0.5));
      g.addColorStop(t, grey(lerp(1, lambert, shade)));
      const s = Math.exp(-(((a + 0.62) / 0.2) ** 2)) * 0.32 + Math.exp(-(((a - 1.05) / 0.12) ** 2)) * 0.1;
      sheen.addColorStop(t, `rgba(255,255,255,${(s * shade).toFixed(3)})`);
    }
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = g;
    ctx.fillRect(cx - r - 2, top - bow - 2, 2 * r + 4, hgt + 2 * bow + 4);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = sheen;
    ctx.fillRect(cx - r - 2, top - bow - 2, 2 * r + 4, hgt + 2 * bow + 4);
  }
  ctx.restore();
}

/** A picture's `src` rect drawn onto a grid of nx × ny cells whose (nx+1)(ny+1) corners are `pts`, row by row. */
function drawMesh(ctx: Ctx, img: CanvasImageSource, iw: number, ih: number, src: Rect, nx: number, ny: number, pts: readonly Pt[]): void {
  const at = (i: number, j: number) => pts[j * (nx + 1) + i];
  const px = devicePx(ctx);
  ctx.save();
  // the mesh's own outline, exactly: what overlaps between triangles stays inside it
  ctx.beginPath();
  ctx.moveTo(at(0, 0)[0], at(0, 0)[1]);
  for (let i = 1; i <= nx; i++) ctx.lineTo(at(i, 0)[0], at(i, 0)[1]);
  for (let j = 1; j <= ny; j++) ctx.lineTo(at(nx, j)[0], at(nx, j)[1]);
  for (let i = nx - 1; i >= 0; i--) ctx.lineTo(at(i, ny)[0], at(i, ny)[1]);
  for (let j = ny - 1; j > 0; j--) ctx.lineTo(at(0, j)[0], at(0, j)[1]);
  ctx.closePath();
  ctx.clip();
  const cw = src.w / nx;
  const ch = src.h / ny;
  const margin = 2 + 0.3 * Math.max(cw, ch);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const s0: Pt = [src.x + i * cw, src.y + j * ch];
      const s1: Pt = [s0[0] + cw, s0[1]];
      const s2: Pt = [s0[0] + cw, s0[1] + ch];
      const s3: Pt = [s0[0], s0[1] + ch];
      // (each triangle samples only the neighbourhood of its own cell: quicker, and nothing from afar bleeds in)
      const bx = clamp(Math.floor(s0[0] - margin), 0, iw);
      const by = clamp(Math.floor(s0[1] - margin), 0, ih);
      const bw = clamp(Math.ceil(s2[0] + margin), 0, iw) - bx;
      const bh = clamp(Math.ceil(s2[1] + margin), 0, ih) - by;
      if (bw <= 0 || bh <= 0) continue;
      const d0 = at(i, j);
      const d1 = at(i + 1, j);
      const d2 = at(i + 1, j + 1);
      const d3 = at(i, j + 1);
      if ((i + j) % 2 === 0) {
        triangle(ctx, img, s0, s1, s2, d0, d1, d2, px, bx, by, bw, bh);
        triangle(ctx, img, s0, s2, s3, d0, d2, d3, px, bx, by, bw, bh);
      } else {
        triangle(ctx, img, s0, s1, s3, d0, d1, d3, px, bx, by, bw, bh);
        triangle(ctx, img, s1, s2, s3, d1, d2, d3, px, bx, by, bw, bh);
      }
    }
  }
  ctx.restore();
}

function triangle(ctx: Ctx, img: CanvasImageSource, s0: Pt, s1: Pt, s2: Pt, d0: Pt, d1: Pt, d2: Pt, px: number, bx: number, by: number, bw: number, bh: number): void {
  const m = affine(s0, s1, s2, d0, d1, d2);
  const e = m && grown(d0, d1, d2, px);
  if (!m || !e) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e[0][0], e[0][1]);
  ctx.lineTo(e[1][0], e[1][1]);
  ctx.lineTo(e[2][0], e[2][1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
  ctx.drawImage(img, bx, by, bw, bh, bx, by, bw, bh);
  ctx.restore();
}

/** The affine map [a b c d e f] (as canvas's transform takes it) carrying triangle s onto triangle d. */
function affine(s0: Pt, s1: Pt, s2: Pt, d0: Pt, d1: Pt, d2: Pt): [number, number, number, number, number, number] | null {
  const x1 = s1[0] - s0[0];
  const y1 = s1[1] - s0[1];
  const x2 = s2[0] - s0[0];
  const y2 = s2[1] - s0[1];
  const den = x1 * y2 - x2 * y1;
  if (Math.abs(den) < 1e-12) return null;
  const u1 = d1[0] - d0[0];
  const v1 = d1[1] - d0[1];
  const u2 = d2[0] - d0[0];
  const v2 = d2[1] - d0[1];
  const a = (u1 * y2 - u2 * y1) / den;
  const c = (u2 * x1 - u1 * x2) / den;
  const b = (v1 * y2 - v2 * y1) / den;
  const d = (v2 * x1 - v1 * x2) / den;
  return [a, b, c, d, d0[0] - a * s0[0] - c * s0[1], d0[1] - b * s0[0] - d * s0[1]];
}

/**
 * A triangle with every edge pushed out by `by`: the same triangle scaled about its incentre, since moving all three
 * edges out by one distance keeps its shape. (Slivers are grown at most threefold.)
 */
function grown(a: Pt, b: Pt, c: Pt, by: number): [Pt, Pt, Pt] | null {
  const la = Math.hypot(b[0] - c[0], b[1] - c[1]);
  const lb = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const lc = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const per = la + lb + lc;
  const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  if (per <= 0 || area2 <= 1e-9) return null;
  const r = area2 / per;
  const ix = (la * a[0] + lb * b[0] + lc * c[0]) / per;
  const iy = (la * a[1] + lb * b[1] + lc * c[1]) / per;
  const f = Math.min(3, (r + by) / r);
  const out = (p: Pt): Pt => [ix + (p[0] - ix) * f, iy + (p[1] - iy) * f];
  return [out(a), out(b), out(c)];
}

/** How long one device pixel is in the context's current units. */
function devicePx(ctx: Ctx): number {
  if (typeof ctx.getTransform !== 'function') return 1;
  const t = ctx.getTransform();
  const s = Math.sqrt(Math.abs(t.a * t.d - t.b * t.c));
  return s > 0 ? 1 / s : 1;
}

// ── fitting a design to a surface ────────────────────────────────────────────────────────────────────────────────

/**
 * How the design is fitted to a surface of aspect `sa`: devices show the TOP of a tall design (cover, top-aligned,
 * like a scrolled page); print/packaging/clothing CONTAIN it within the surface on the design's ground colour. Returns
 * the source rect to sample. A contained rect reaches past the design where it is padded (`pad`, in design pixels,
 * on each side); what lies there is the ground colour.
 */
export function fitRect(aw: number, ah: number, sa: number, mode: 'cover-top' | 'contain'): { x: number; y: number; w: number; h: number; pad?: { x: number; y: number } } {
  if (!(aw > 0 && ah > 0 && sa > 0 && Number.isFinite(aw) && Number.isFinite(ah) && Number.isFinite(sa))) {
    const w = aw > 0 && Number.isFinite(aw) ? aw : 0;
    const h = ah > 0 && Number.isFinite(ah) ? ah : 0;
    return mode === 'contain' ? { x: 0, y: 0, w, h, pad: { x: 0, y: 0 } } : { x: 0, y: 0, w, h };
  }
  const da = aw / ah;
  if (mode === 'cover-top') {
    if (da > sa) {
      // wider than the screen: the sides go, evenly
      const w = ah * sa;
      return { x: (aw - w) / 2, y: 0, w, h: ah };
    }
    return { x: 0, y: 0, w: aw, h: aw / sa };
  }
  if (da > sa) {
    const h = aw / sa;
    const py = snap((h - ah) / 2);
    return { x: 0, y: -py, w: aw, h: ah + 2 * py, pad: { x: 0, y: py } };
  }
  const w = ah * sa;
  const pxx = snap((w - aw) / 2);
  return { x: -pxx, y: 0, w: aw + 2 * pxx, h: ah, pad: { x: pxx, y: 0 } };
}

const snap = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);

// ── rendering ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface RenderOpts {
  /** output width in pixels, default 1600 */
  width?: number;
  /** the design's own ground colour, for letterboxing (when not given, read from the design's edge) */
  ground?: string;
  makeCanvas?: (w: number, h: number) => HTMLCanvasElement | OffscreenCanvas;
}

/** Where the design lands in a rendered scene, in output pixels. */
export interface MockupSurface {
  /** the four corners the sampled rect is mapped to: its top-left, top-right, bottom-right, bottom-left */
  quad?: [Pt, Pt, Pt, Pt];
  /** a wrapped surface (the can), as drawToCylinder takes it, with its tilt */
  cylinder?: { cx: number; top: number; bottom: number; radius: number; arc: number; tilt: number };
  /** the rect of the design drawn there (fitRect), in design pixels */
  src: { x: number; y: number; w: number; h: number; pad?: { x: number; y: number } };
  fit: 'cover-top' | 'contain';
}

export interface MockupLayout {
  width: number;
  height: number;
  surfaces: MockupSurface[];
}

/** Where a scene puts the design, for a design of aw × ah pixels: the same geometry renderMockup draws. */
export function mockupLayout(id: MockupId, aw: number, ah: number, opts: { width?: number } = {}): MockupLayout {
  const { w, h } = designSize(id, aw, ah);
  const built = sceneOf(id)(w, h);
  const W = outputWidth(opts.width);
  const k = W / BASE;
  const sc = (p: Pt): Pt => [p[0] * k, p[1] * k];
  return {
    width: W,
    height: Math.max(1, Math.round(built.h * k)),
    surfaces: built.surfaces.map((s) => ({
      ...(s.quad ? { quad: [sc(s.quad[0]), sc(s.quad[1]), sc(s.quad[2]), sc(s.quad[3])] as [Pt, Pt, Pt, Pt] } : {}),
      ...(s.cyl ? { cylinder: { cx: s.cyl.cx * k, top: s.cyl.top * k, bottom: s.cyl.bottom * k, radius: s.cyl.radius * k, arc: s.cyl.arc, tilt: s.cyl.tilt } } : {}),
      src: { ...s.src, ...(s.src.pad ? { pad: { ...s.src.pad } } : {}) },
      fit: s.fit,
    })),
  };
}

/** The scene with the design on it. `art` is the artboard's picture; aw/ah its pixel size. */
export function renderMockup(id: MockupId, art: CanvasImageSource, aw: number, ah: number, opts: RenderOpts = {}): HTMLCanvasElement | OffscreenCanvas {
  const scene = sceneOf(id);
  const valid = aw > 0 && ah > 0 && Number.isFinite(aw) && Number.isFinite(ah);
  const { w, h } = designSize(id, aw, ah);
  const built = scene(w, h);
  const W = outputWidth(opts.width);
  const k = W / BASE;
  const Hpx = Math.max(1, Math.round(built.h * k));
  const make: Make = opts.makeCanvas ?? defaultCanvas;
  const { c, x } = blank(make, W, Hpx);
  const S: Stage = { x, k, w: BASE, h: built.h, W, H: Hpx, make, ground: [255, 255, 255], art: valid ? art : null, aw: w, ah: h };
  S.ground = groundOf(S, opts.ground);
  x.save();
  x.scale(k, k);
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  built.draw(S);
  x.restore();
  finish(S, built.ink);
  return c;
}

const BASE = 1600;
const outputWidth = (w: number | undefined) => clamp(Math.round(w && Number.isFinite(w) ? w : BASE), 160, 8000);
const infoOf = (id: MockupId) => MOCKUPS.find((m) => m.id === id);

function sceneOf(id: MockupId): Scene {
  const s = SCENES[id];
  if (!s) throw new Error(`There is no mockup scene called “${String(id)}”.`);
  return s;
}

/** The design's size, or, for a size that is no size, one of the scene's own proportion (the scene is drawn empty). */
function designSize(id: MockupId, aw: number, ah: number): { w: number; h: number } {
  if (aw > 0 && ah > 0 && Number.isFinite(aw) && Number.isFinite(ah)) return { w: aw, h: ah };
  return { w: Math.round((infoOf(id)?.aspect ?? 1) * 1000), h: 1000 };
}

// ── internals: the stage a scene is drawn on ─────────────────────────────────────────────────────────────────────

type Ctx = CanvasRenderingContext2D;
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Make = (w: number, h: number) => AnyCanvas;
type Rgb = [number, number, number];
type Quad = readonly [Pt, Pt, Pt, Pt];
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A scene being drawn: its context is scaled so that one unit is one pixel of a scene BASE wide. */
interface Stage {
  x: Ctx;
  /** output pixels per scene unit */
  k: number;
  /** the scene's size in units */
  w: number;
  h: number;
  /** the output's size in pixels */
  W: number;
  H: number;
  make: Make;
  ground: Rgb;
  art: CanvasImageSource | null;
  aw: number;
  ah: number;
}

interface Surface {
  quad?: Quad;
  cyl?: { cx: number; top: number; bottom: number; radius: number; arc: number; tilt: number };
  fit: 'cover-top' | 'contain';
  src: { x: number; y: number; w: number; h: number; pad?: { x: number; y: number } };
}

/** A scene laid out for one design: its height in units, where the design goes, and how to draw it. */
interface Built {
  h: number;
  surfaces: Surface[];
  /** the tone of the corner the label sits in */
  ink: 'dark' | 'light';
  draw: (S: Stage) => void;
}
type Scene = (aw: number, ah: number) => Built;

const surfaceOn = (quad: Quad, aspect: number, fit: 'cover-top' | 'contain', aw: number, ah: number): Surface => ({ quad, fit, src: fitRect(aw, ah, aspect, fit) });

function defaultCanvas(w: number, h: number): AnyCanvas {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  throw new Error('There is no canvas here to draw the mockup on.');
}

function blank(make: Make, w: number, h: number): { c: AnyCanvas; x: Ctx } {
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  const c = make(W, H);
  if (c.width !== W) c.width = W;
  if (c.height !== H) c.height = H;
  // (an OffscreenCanvas's context draws exactly as a canvas element's does)
  const x = (c as HTMLCanvasElement).getContext('2d') as Ctx | null;
  if (!x) throw new Error('This browser cannot draw the mockup.');
  return { c, x };
}

/** The finishing pass: a breath of grain (it keeps long gradients from banding), and the words that say what this is. */
function finish(S: Stage, ink: 'dark' | 'light'): void {
  const { x, W, H, k } = S;
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  const p = x.createPattern(grain(S.make, 128, 30, 11), 'repeat');
  if (p) {
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.06;
    x.fillStyle = p;
    x.fillRect(0, 0, W, H);
  }
  x.globalCompositeOperation = 'source-over';
  x.globalAlpha = 1;
  x.font = `500 ${Math.max(9, Math.round(12.5 * k))}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  x.textAlign = 'right';
  x.textBaseline = 'alphabetic';
  x.fillStyle = ink === 'light' ? 'rgba(255,255,255,0.62)' : 'rgba(24,22,20,0.42)';
  x.fillText('Drawn mockup', W - 20 * k, H - 18 * k);
  x.restore();
}

// ── internals: numbers and colour ────────────────────────────────────────────────────────────────────────────────

const TAU = Math.PI * 2;
const rad = (d: number) => (d * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const css = (c: Rgb, a = 1) => (a >= 1 ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})` : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.max(0, a).toFixed(3)})`);
const grey = (v: number) => {
  const g = Math.round(clamp(v, 0, 1) * 255);
  return `rgb(${g},${g},${g})`;
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A colour toward white (t > 0) or black (t < 0). */
const toward = (c: Rgb, t: number): Rgb => (t >= 0 ? mix(c, [255, 255, 255], t) : mix(c, [0, 0, 0], -t));
const scaleRgb = (c: Rgb, f: number): Rgb => [clamp(c[0] * f, 0, 255), clamp(c[1] * f, 0, 255), clamp(c[2] * f, 0, 255)];

function luminance(c: Rgb): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}

/** Any CSS colour as RGB, read back through the canvas (which knows every way of writing one); null when it is none. */
function parseColour(x: Ctx, s: string): Rgb | null {
  const probe = '#010203';
  x.save();
  x.fillStyle = probe;
  x.fillStyle = s;
  const v = String(x.fillStyle);
  x.restore();
  if (v === probe && s.trim().toLowerCase() !== probe) return null;
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) return [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16)];
  const fn = /^rgba?\(([^)]+)\)$/i.exec(v);
  if (fn) {
    const p = fn[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (p.length >= 3 && p.slice(0, 3).every(Number.isFinite)) {
      // (a translucent ground is seen over white, as a printed one is)
      const a = p.length > 3 && Number.isFinite(p[3]) ? clamp(p[3], 0, 1) : 1;
      return [p[0] * a + 255 * (1 - a), p[1] * a + 255 * (1 - a), p[2] * a + 255 * (1 - a)];
    }
  }
  return null;
}

/** The ground colour: as given, else the commonest colour along the design's edge, else white. */
function groundOf(S: Stage, given: string | undefined): Rgb {
  if (given) {
    const c = parseColour(S.x, given);
    if (c) return c;
  }
  if (S.art) {
    try {
      const n = 24;
      const { x } = blank(S.make, n, n);
      x.drawImage(S.art, 0, 0, S.aw, S.ah, 0, 0, n, n);
      const d = x.getImageData(0, 0, n, n).data;
      const ch: [number[], number[], number[]] = [[], [], []];
      for (let i = 0; i < n; i++) {
        for (const [px, py] of [[i, 0], [i, n - 1], [0, i], [n - 1, i]]) {
          const o = (py * n + px) * 4;
          const a = d[o + 3] / 255;
          for (let k = 0; k < 3; k++) ch[k].push(d[o + k] * a + 255 * (1 - a));
        }
      }
      const med = (v: number[]) => v.sort((p, q) => p - q)[v.length >> 1];
      return [med(ch[0]), med(ch[1]), med(ch[2])];
    } catch {
      // (a picture from another origin cannot be read: white stands in)
    }
  }
  return [255, 255, 255];
}

// ── internals: texture ───────────────────────────────────────────────────────────────────────────────────────────

/** A small fast generator of numbers in [0, 1), the same every time for the same seed: every scene draws alike. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Grain centred on middle grey, `spread` levels either way, tiling: laid on with 'overlay' it adds tooth, not tone. */
function grain(make: Make, size: number, spread: number, seed: number, streak = 0): AnyCanvas {
  const { c, x } = blank(make, size, size);
  const im = x.createImageData(size, size);
  const r = prng(seed);
  const v = new Float32Array(size * size);
  for (let i = 0; i < v.length; i++) v[i] = r() + r() - 1;
  if (streak > 0) {
    // fibres: the noise drawn out along the rows (wrapping, so it still tiles)
    const out = new Float32Array(v.length);
    for (let y = 0; y < size; y++) {
      for (let xx = 0; xx < size; xx++) {
        let s = 0;
        for (let k = -streak; k <= streak; k++) s += v[y * size + ((xx + k + size) % size)];
        out[y * size + xx] = (s / Math.sqrt(2 * streak + 1)) * 0.7 + v[y * size + xx] * 0.5;
      }
    }
    v.set(out);
  }
  for (let i = 0; i < v.length; i++) {
    const g = clamp(128 + v[i] * spread, 0, 255);
    im.data[i * 4] = g;
    im.data[i * 4 + 1] = g;
    im.data[i * 4 + 2] = g;
    im.data[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** Soft, cloudy noise in [0, 1] (octaves of smoothed lattice noise), tiling: plaster, mottled card, cloud, haze. */
function cloudyValues(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const r = prng(seed);
  const layers: Float32Array[] = [];
  for (let o = 0, n = cells; o < octaves; o++, n *= 2) {
    const L = new Float32Array(n * n);
    for (let i = 0; i < L.length; i++) L[i] = r();
    layers.push(L);
  }
  const out = new Float32Array(size * size);
  let lo = Infinity;
  let hi = -Infinity;
  for (let y = 0; y < size; y++) {
    for (let xx = 0; xx < size; xx++) {
      let v = 0;
      let amp = 1;
      for (let o = 0, n = cells; o < octaves; o++, n *= 2, amp *= 0.52) {
        const fx = (xx / size) * n;
        const fy = (y / size) * n;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const L = layers[o];
        const g = (i: number, j: number) => L[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
        const a = g(ix, iy);
        const b = g(ix + 1, iy);
        const c = g(ix, iy + 1);
        const d = g(ix + 1, iy + 1);
        v += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
      out[y * size + xx] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const span = hi - lo || 1;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / span;
  return out;
}

/** Values as a grey picture: each value v becomes the grey lerp(dark, light, v), opaque. */
function greyCanvas(make: Make, size: number, v: Float32Array, dark: number, light: number): AnyCanvas {
  const { c, x } = blank(make, size, size);
  const im = x.createImageData(size, size);
  for (let i = 0; i < v.length; i++) {
    const g = clamp(lerp(dark, light, v[i]), 0, 255);
    im.data[i * 4] = g;
    im.data[i * 4 + 1] = g;
    im.data[i * 4 + 2] = g;
    im.data[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** A canvas blurred in place: three box passes each way, which is near enough a gaussian. */
function blur(c: AnyCanvas, r: number): void {
  const x = (c as HTMLCanvasElement).getContext('2d') as Ctx | null;
  if (!x || r < 1) return;
  const w = c.width;
  const h = c.height;
  const im = x.getImageData(0, 0, w, h);
  const d = im.data;
  const tmp = new Float32Array(Math.max(w, h));
  const run = (start: number, stride: number, n: number) => {
    for (let ch = 0; ch < 4; ch++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += d[start + clamp(i, 0, n - 1) * stride + ch];
      for (let i = 0; i < n; i++) {
        tmp[i] = sum / (2 * r + 1);
        sum += d[start + clamp(i + r + 1, 0, n - 1) * stride + ch] - d[start + clamp(i - r, 0, n - 1) * stride + ch];
      }
      for (let i = 0; i < n; i++) d[start + i * stride + ch] = tmp[i];
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) run(y * w * 4, 4, w);
    for (let xx = 0; xx < w; xx++) run(xx * 4, w * 4, h);
  }
  x.putImageData(im, 0, 0);
}

/** A texture laid over everything inside the current clip, in scene units (one texel is one unit at `scale` 1). */
function overlay(S: Stage, tex: AnyCanvas, alpha: number, op: GlobalCompositeOperation, scale = 1, area?: Rect): void {
  const { x } = S;
  const p = x.createPattern(tex, 'repeat');
  if (!p) return;
  const a = area ?? { x: 0, y: 0, w: S.w, h: S.h };
  x.save();
  x.globalCompositeOperation = op;
  x.globalAlpha = alpha;
  x.fillStyle = p;
  x.scale(scale, scale);
  x.fillRect(a.x / scale, a.y / scale, a.w / scale, a.h / scale);
  x.restore();
}

/**
 * The design as a texture for one surface: its sampled rect, at about the resolution the surface is seen at (never
 * more than the design has), on its ground colour, with what the surface's material adds baked in. Everything that
 * belongs to the surface goes in here, so that the perspective carries it; light that belongs to the room is laid
 * over the drawn surface afterwards, once.
 */
function designTexture(S: Stage, sf: Surface, span: number, bake?: (x: Ctx, w: number, h: number) => void): { c: AnyCanvas; w: number; h: number } {
  const src = sf.src;
  const want = clamp(Math.round(span * S.k * 1.3), 32, 3600);
  const s = Math.min(1, want / Math.max(src.w, src.h));
  const tw = Math.max(2, Math.round(src.w * s));
  const th = Math.max(2, Math.round(src.h * s));
  const { c, x } = blank(S.make, tw, th);
  x.fillStyle = css(S.ground);
  x.fillRect(0, 0, tw, th);
  if (S.art) {
    const ix0 = Math.max(0, src.x);
    const iy0 = Math.max(0, src.y);
    const ix1 = Math.min(S.aw, src.x + src.w);
    const iy1 = Math.min(S.ah, src.y + src.h);
    if (ix1 > ix0 && iy1 > iy0) {
      const fx = tw / src.w;
      const fy = th / src.h;
      resample(S.make, x, S.art, ix0, iy0, ix1 - ix0, iy1 - iy0, (ix0 - src.x) * fx, (iy0 - src.y) * fy, (ix1 - ix0) * fx, (iy1 - iy0) * fy);
    }
  }
  bake?.(x, tw, th);
  return { c, w: tw, h: th };
}

/** A picture drawn smaller in halving steps: each step averages four pixels, so fine lines and small type survive. */
function resample(make: Make, x: Ctx, img: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void {
  let cur: CanvasImageSource = img;
  let cx = sx;
  let cy = sy;
  let cw = sw;
  let ch = sh;
  while (cw > dw * 2 && ch > dh * 2 && cw >= 4 && ch >= 4) {
    const nw = Math.max(1, Math.round(cw / 2));
    const nh = Math.max(1, Math.round(ch / 2));
    const t = blank(make, nw, nh);
    t.x.imageSmoothingEnabled = true;
    t.x.imageSmoothingQuality = 'high';
    t.x.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
    cur = t.c;
    cx = 0;
    cy = 0;
    cw = nw;
    ch = nh;
  }
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.drawImage(cur, cx, cy, cw, ch, dx, dy, dw, dh);
}

const quadSpan = (q: Quad) => Math.max(dist(q[0], q[1]), dist(q[1], q[2]), dist(q[2], q[3]), dist(q[3], q[0]));
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The design on a surface's quad, with its material baked in; `bend` moves the mesh's points (cloth). */
function paintDesign(S: Stage, sf: Surface, o: { bake?: (x: Ctx, w: number, h: number) => void; grid?: number; bend?: (p: Pt) => Pt } = {}): void {
  if (!sf.quad) return;
  const tex = designTexture(S, sf, quadSpan(sf.quad), o.bake);
  if (!o.bend) {
    drawToQuad(S.x, tex.c, tex.w, tex.h, sf.quad, { grid: o.grid });
    return;
  }
  const g = clamp(o.grid ?? 24, 2, 96);
  const H = homography(sf.quad);
  const pts: Pt[] = [];
  for (let j = 0; j <= g; j++) for (let i = 0; i <= g; i++) pts.push(o.bend(applyHomography(H, i / g, j / g)));
  drawMesh(S.x, tex.c, tex.w, tex.h, { x: 0, y: 0, w: tex.w, h: tex.h }, g, g, pts);
}

// ── internals: shape, light and shadow ───────────────────────────────────────────────────────────────────────────

function trace(x: Ctx, pts: readonly Pt[]): void {
  x.beginPath();
  if (!pts.length) return;
  x.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]);
  x.closePath();
}

function bounds(pts: readonly Pt[]): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The convex hull of points (the outline of a solid seen from anywhere is the hull of its corners' images). */
function hull(pts: readonly Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Points drawn toward their centre by `f` (1 is unchanged). */
function shrink(pts: readonly Pt[], f: number): Pt[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]);
}

/**
 * A soft shadow of a shape without the shape: the shape is drawn far off the canvas and only its blurred shadow is
 * thrown back into view. (A canvas shadow's blur and offset are in device pixels, so they are scaled here.)
 */
function castShadow(S: Stage, shape: readonly Pt[] | ((x: Ctx) => void), blurBy: number, colour: string, dx = 0, dy = 0): void {
  const { x, k } = S;
  x.save();
  const t = x.getTransform();
  const far = 4 * (S.w + S.h);
  x.translate(far, 0);
  x.shadowColor = colour;
  x.shadowBlur = blurBy * k;
  x.shadowOffsetX = -far * t.a + dx * k;
  x.shadowOffsetY = -far * t.b + dy * k;
  x.fillStyle = '#000';
  if (typeof shape === 'function') {
    x.beginPath();
    shape(x);
  } else trace(x, shape);
  x.fill();
  x.restore();
}

/** A shadow thrown inward from a shape's edge (cloth turning under, a recess): its outline's shadow, seen from inside. */
function innerShadow(S: Stage, shape: (x: Ctx) => void, blurBy: number, colour: string, dx = 0, dy = 0): void {
  const { x, k } = S;
  x.save();
  x.beginPath();
  shape(x);
  x.clip();
  const far = 4 * (S.w + S.h);
  x.beginPath();
  x.rect(-far, -far, 3 * far, 3 * far);
  shape(x);
  x.shadowColor = colour;
  x.shadowBlur = blurBy * k;
  x.shadowOffsetX = dx * k;
  x.shadowOffsetY = dy * k;
  x.fillStyle = '#000';
  x.fill('evenodd');
  x.restore();
}

/** A seamless studio backdrop: a sweep from wall to floor, a pool of light behind the subject, a soft vignette. */
function backdrop(S: Stage, top: Rgb, bottom: Rgb, o: { horizon?: number; pool?: [number, number, number]; vignette?: number } = {}): void {
  const { x, w, h } = S;
  const g = x.createLinearGradient(0, 0, 0, h);
  const hz = o.horizon ?? 0.56;
  g.addColorStop(0, css(top));
  g.addColorStop(hz * 0.7, css(mix(top, bottom, 0.18)));
  g.addColorStop(hz, css(mix(top, bottom, 0.5)));
  g.addColorStop(1, css(bottom));
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  if (o.pool) {
    const [px, py, pr] = o.pool;
    const r = x.createRadialGradient(px, py, 0, px, py, pr);
    r.addColorStop(0, 'rgba(255,255,255,0.5)');
    r.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = r;
    x.fillRect(0, 0, w, h);
  }
  vignette(S, o.vignette ?? 0.14);
}

function vignette(S: Stage, a: number): void {
  const { x, w, h } = S;
  const r = x.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.32, w / 2, h * 0.46, Math.hypot(w, h) * 0.62);
  r.addColorStop(0, 'rgba(30,24,18,0)');
  r.addColorStop(1, `rgba(30,24,18,${a})`);
  x.fillStyle = r;
  x.fillRect(0, 0, w, h);
}

/** Light falling off across a shape: `a0` of darkness at `from`, `a1` at `to` (a multiply of warm grey). */
function falloff(S: Stage, pts: readonly Pt[], from: Pt, to: Pt, a0: number, a1: number): void {
  const { x } = S;
  x.save();
  trace(x, pts);
  x.clip();
  const g = x.createLinearGradient(from[0], from[1], to[0], to[1]);
  g.addColorStop(0, grey(1 - a0));
  g.addColorStop(1, grey(1 - a1));
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = g;
  const b = bounds(pts);
  x.fillRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
  x.restore();
}

/** A sheet of light across glass, brightest at `a`, with a crisp edge part of the way to `b`: a window, reflected. */
function glare(S: Stage, pts: readonly Pt[], a: Pt, b: Pt, strength: number): void {
  const { x } = S;
  x.save();
  trace(x, pts);
  x.clip();
  const g = x.createLinearGradient(a[0], a[1], b[0], b[1]);
  g.addColorStop(0, `rgba(255,255,255,${(0.2 * strength).toFixed(3)})`);
  g.addColorStop(0.38, `rgba(255,255,255,${(0.085 * strength).toFixed(3)})`);
  g.addColorStop(0.385, `rgba(255,255,255,${(0.03 * strength).toFixed(3)})`);
  g.addColorStop(0.75, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  const r = bounds(pts);
  x.fillRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
  x.restore();
}

/** A thin line of light along an outline's lit side (an edge of glass or metal catching the light). */
function rim(S: Stage, pts: readonly Pt[], width: number, alpha: number, from?: Pt, to?: Pt): void {
  const { x } = S;
  const b = bounds(pts);
  const g = x.createLinearGradient(from?.[0] ?? b.x, from?.[1] ?? b.y, to?.[0] ?? b.x + b.w, to?.[1] ?? b.y + b.h);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.45, `rgba(255,255,255,${alpha * 0.25})`);
  g.addColorStop(1, `rgba(255,255,255,${alpha * 0.08})`);
  x.save();
  x.strokeStyle = g;
  x.lineWidth = width;
  x.lineJoin = 'round';
  trace(x, pts);
  x.stroke();
  x.restore();
}

// ── internals: a small camera ────────────────────────────────────────────────────────────────────────────────────
//
// The solid things (the devices, the box, the cards, the billboard, the sign, the wall) are built in millimetres in
// a world with y up, and seen through a pinhole camera, so that every edge of one object shares the same vanishing
// points and the design's corners land exactly where the object's do.

type V3 = [number, number, number];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A turn about x, then y, then z (radians). */
function rotation(rx: number, ry: number, rz: number): (p: V3) => V3 {
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  return ([x, y, z]) => {
    const y1 = y * cx - z * sx;
    const z1 = y * sx + z * cx;
    const x2 = x * cy + z1 * sy;
    const z2 = -x * sy + z1 * cy;
    return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
  };
}

interface Camera {
  eye: V3;
  p: (v: V3) => Pt;
  /** the direction from the eye through a point of the picture */
  ray: (s: Pt) => V3;
}

function camera(eye: V3, target: V3, focal: number, cx: number, cy: number): Camera {
  const f = unit3(sub3(target, eye));
  const r = unit3(cross3(f, [0, 1, 0]));
  const u = cross3(r, f);
  return {
    eye,
    p: (v) => {
      const d = sub3(v, eye);
      const z = Math.max(1e-6, dot3(d, f));
      return [cx + (focal * dot3(d, r)) / z, cy - (focal * dot3(d, u)) / z];
    },
    ray: ([sx, sy]) => unit3(add3(add3(f, mul3(r, (sx - cx) / focal)), mul3(u, -(sy - cy) / focal))),
  };
}

/**
 * The rectangle of floor (the plane y = `y`) that fills a picture of w × h units, as four corners (far left, far
 * right, near right, near left): a floor's texture is mapped onto just what is seen of it, so its detail is spent
 * where it shows. Null when the picture looks above the horizon.
 */
function floorUnder(cam: Camera, w: number, h: number, y = 0): V3[] | null {
  const hits: V3[] = [];
  for (const s of [[-0.05 * w, -0.05 * h], [1.05 * w, -0.05 * h], [1.05 * w, 1.05 * h], [-0.05 * w, 1.05 * h]] as Pt[]) {
    const d = cam.ray(s);
    if (d[1] > -1e-3) return null;
    hits.push(add3(cam.eye, mul3(d, (y - cam.eye[1]) / d[1])));
  }
  const xs = hits.map((p) => p[0]);
  const zs = hits.map((p) => p[2]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  return [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
}

/** A camera at `eye` looking at `target`, its lens and centre chosen so that `pts` fill `box`, centred in it. */
function framed(eye: V3, target: V3, pts: readonly V3[], box: Rect): Camera {
  const b = bounds(pts.map(camera(eye, target, 1, 0, 0).p));
  const focal = Math.min(box.w / b.w, box.h / b.h);
  return camera(eye, target, focal, box.x + box.w / 2 - focal * (b.x + b.w / 2), box.y + box.h / 2 - focal * (b.y + b.h / 2));
}

/** Where an eye is that looks at `target` from `az` round (0 straight on, from +z), `el` up, `d` away. */
const orbit = (target: V3, az: number, el: number, d: number): V3 => add3(target, [d * Math.sin(az) * Math.cos(el), d * Math.sin(el), d * Math.cos(az) * Math.cos(el)]);

/** A rounded rectangle's outline, centred, as points (y up). */
function roundedRect(w: number, h: number, r: number, seg = 10): Pt[] {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const out: Pt[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - rr, h / 2 - rr, 0],
    [-w / 2 + rr, h / 2 - rr, Math.PI / 2],
    [-w / 2 + rr, -h / 2 + rr, Math.PI],
    [w / 2 - rr, -h / 2 + rr, 1.5 * Math.PI],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
    }
  }
  return out;
}

interface Material {
  base: Rgb;
  ambient: number;
  diffuse: number;
  spec: number;
  shine: number;
  /** how much of the room a polished surface mirrors (0 for paint and paper) */
  env?: number;
}

/** The room as a polished surface mirrors it, by the direction it looks: a large soft light above left, the pale sweep, a darker floor. */
function room(r: V3): number {
  const box = Math.max(0, dot3(r, unit3([-0.5, 0.8, 0.35])));
  return 0.5 + 0.32 * smoothstep(-0.25, 0.55, r[1]) - 0.22 * smoothstep(0, 0.6, -r[1]) + 0.7 * box ** 5;
}

/** A surface's colour lit from `l` and seen along `v`: ambient, Lambert, a Blinn highlight, and the room mirrored in metal. */
function lit(m: Material, n: V3, l: V3, v: V3): Rgb {
  const d = Math.max(0, dot3(n, l));
  const s = Math.max(0, dot3(n, unit3(add3(l, v)))) ** m.shine * m.spec;
  const k = m.ambient + m.diffuse * d;
  const e = m.env ?? 0;
  const seen = e > 0 ? room(sub3(mul3(n, 2 * dot3(n, v)), v)) * 255 : 0;
  const ch = (c: number) => clamp(c * k * (1 - e) + seen * e * (0.4 + (0.6 * c) / 255) + 255 * s, 0, 255);
  return [ch(m.base[0]), ch(m.base[1]), ch(m.base[2])];
}

/**
 * The band of a slab's edge between its front and back outlines (same number of points), each facet lit by its own
 * normal: the light runs round rounded corners as it does on a real one.
 */
function litBand(S: Stage, cam: Camera, front: readonly V3[], back: readonly V3[], light: V3, m: Material): void {
  const { x } = S;
  const P = front.map(cam.p);
  const Q = back.map(cam.p);
  const n = front.length;
  const centre = mul3([...front, ...back].reduce((s, p) => add3(s, p), [0, 0, 0] as V3), 1 / (2 * n));
  // under the facets, the whole outline in a middle tone: any hairline between facets shows only that
  x.fillStyle = css(scaleRgb(m.base, m.ambient + m.diffuse * 0.3));
  trace(x, hull([...P, ...Q]));
  x.fill();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = front[i];
    const b = front[j];
    const c = back[j];
    const d = back[i];
    let nrm = unit3(cross3(sub3(b, a), sub3(d, a)));
    const mid = mul3(add3(add3(a, b), add3(c, d)), 0.25);
    if (dot3(nrm, sub3(mid, centre)) < 0) nrm = mul3(nrm, -1);
    const view = unit3(sub3(cam.eye, mid));
    if (dot3(nrm, view) <= 0) continue;
    const col = css(lit(m, nrm, light, view));
    x.fillStyle = col;
    x.strokeStyle = col;
    x.lineWidth = 0.7;
    trace(x, [P[i], P[j], Q[j], Q[i]]);
    x.fill();
    x.stroke();
  }
}

/** The visible faces of a box (eight corners: the four of one end, then the four of the other, in the same order). */
function litBox(S: Stage, cam: Camera, c: readonly V3[], light: V3, m: Material): void {
  const { x } = S;
  const faces = [
    [0, 1, 2, 3],
    [4, 7, 6, 5],
    [0, 4, 5, 1],
    [1, 5, 6, 2],
    [2, 6, 7, 3],
    [3, 7, 4, 0],
  ];
  const centre = mul3(c.reduce((s, p) => add3(s, p), [0, 0, 0] as V3), 1 / 8);
  for (const f of faces) {
    const [a, b, , d] = f.map((i) => c[i]);
    let nrm = unit3(cross3(sub3(b, a), sub3(d, a)));
    const mid = mul3(f.reduce((s, i) => add3(s, c[i]), [0, 0, 0] as V3), 0.25);
    if (dot3(nrm, sub3(mid, centre)) < 0) nrm = mul3(nrm, -1);
    const view = unit3(sub3(cam.eye, mid));
    if (dot3(nrm, view) <= 0) continue;
    const col = css(lit(m, nrm, light, view));
    x.fillStyle = col;
    x.strokeStyle = col;
    x.lineWidth = 0.6;
    trace(x, f.map((i) => cam.p(c[i])));
    x.fill();
    x.stroke();
  }
}

/** A box's eight corners from its extent, in the order litBox reads them. */
const boxCorners = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, at: (p: V3) => V3 = (p) => p): V3[] =>
  ([[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]] as V3[]).map(at);

/** Where a point's shadow falls on the plane y = `floor`, for light coming from `l`. */
const onFloor = (p: V3, l: V3, floor: number): V3 => {
  const t = (p[1] - floor) / l[1];
  return [p[0] - l[0] * t, floor, p[2] - l[2] * t];
};

const GRAPHITE: Material = { base: [78, 79, 84], ambient: 0.62, diffuse: 0.5, spec: 0.55, shine: 26, env: 0.45 };
const SILVER: Material = { base: [200, 202, 206], ambient: 0.66, diffuse: 0.36, spec: 0.3, shine: 16, env: 0.35 };

// ── the scenes ───────────────────────────────────────────────────────────────────────────────────────────────────

/** A phone held upright and turned three-quarters toward the light, above a soft shadow. */
function phoneScene(aw: number, ah: number): Built {
  const SW = 64.4;
  const SH = (SW * 844) / 390;
  const B = 3.3;
  const T = 7.8;
  const R = 11.6;
  const PW = SW + 2 * B;
  const PH = SH + 2 * B;
  const turn = rotation(rad(-7), rad(-27), rad(2));
  const at = (x: number, y: number, z: number): V3 => turn([x, y, z]);
  const ring = (w: number, h: number, r: number, z: number, dy = 0) => roundedRect(w, h, r, 12).map(([x, y]): V3 => at(x, y + dy, z));
  const front3 = ring(PW, PH, R, T / 2);
  const back3 = ring(PW - 1, PH - 1, R - 0.5, -T / 2);
  const screen3 = ring(SW, SH, R - B, T / 2);
  const island3 = roundedRect(19.6, 5.7, 2.85, 8).map(([x, y]): V3 => at(x, y + SH / 2 - 10.4, T / 2));
  const light = unit3([-0.55, 0.9, 0.5]);
  // (the shadow is thrown by the broad light overhead, so it pools under the phone rather than streaming away)
  const overhead = unit3([-0.3, 1, 0.18]);
  const floor = Math.min(...front3.map((p) => p[1]), ...back3.map((p) => p[1])) - 16;
  const cam = framed([30, 34, 620], [0, -2, 0], [...front3, ...back3], { x: 470, y: 110, w: 600, h: 900 });
  const quad: Quad = [cam.p(at(-SW / 2, SH / 2, T / 2)), cam.p(at(SW / 2, SH / 2, T / 2)), cam.p(at(SW / 2, -SH / 2, T / 2)), cam.p(at(-SW / 2, -SH / 2, T / 2))];
  const sf = surfaceOn(quad, SW / SH, 'cover-top', aw, ah);
  return {
    h: 1200,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      backdrop(S, [241, 239, 235], [219, 216, 210], { pool: [690, 380, 900] });
      // the shadow on the floor below: soft, because the phone is held above it
      const shadow = hull([...front3, ...back3].map((p) => cam.p(onFloor(p, overhead, floor))));
      castShadow(S, shadow, 56, 'rgba(48,40,32,0.26)');
      castShadow(S, shrink(shadow, 0.7), 20, 'rgba(48,40,32,0.2)');
      litBand(S, cam, front3, back3, light, GRAPHITE);
      const front = front3.map(cam.p);
      x.fillStyle = '#09090b';
      trace(x, front);
      x.fill();
      const screen = screen3.map(cam.p);
      x.save();
      trace(x, screen);
      x.clip();
      x.fillStyle = css(S.ground);
      x.fill();
      paintDesign(S, sf);
      x.restore();
      x.fillStyle = '#040405';
      trace(x, island3.map(cam.p));
      x.fill();
      // the side button, standing proud of the frame where the light can find it
      const btn = [at(PW / 2 + 0.55, PH / 2 - 44, -1.5), at(PW / 2 + 0.55, PH / 2 - 27, -1.5), at(PW / 2 + 0.55, PH / 2 - 27, 1.5), at(PW / 2 + 0.55, PH / 2 - 44, 1.5)];
      x.fillStyle = css(lit(GRAPHITE, at(1, 0, 0), light, unit3(sub3(cam.eye, btn[0]))));
      trace(x, btn.map(cam.p));
      x.fill();
      const b = bounds(front);
      glare(S, front, [b.x, b.y], [b.x + b.w * 0.9, b.y + b.h * 0.55], 1.3);
      rim(S, front, 1.3, 0.55, [b.x, b.y], [b.x + b.w, b.y + b.h]);
    },
  };
}

/** An open laptop on a desk, seen from the front right and above. */
function laptopScene(aw: number, ah: number): Built {
  const BW = 304;
  const BD = 214;
  const BT = 10.5;
  const LH = 200;
  const LT = 4.6;
  const R = 9;
  const DW = 290;
  const DH = DW / 1.6;
  const chin = 11;
  const lean = rad(17);
  const hz = -BD / 2 + 3;
  const lid = (x: number, v: number, w: number): V3 => [x, BT + v * Math.cos(lean) + w * Math.sin(lean), hz - v * Math.sin(lean) + w * Math.cos(lean)];
  const deckTop = roundedRect(BW, BD, R, 8).map(([x, z]): V3 => [x, BT, z]);
  const deckBottom = roundedRect(BW - 5, BD - 5, R - 2.5, 8).map(([x, z]): V3 => [x, 0, z]);
  const lidFront = roundedRect(BW - 1, LH, R - 1, 8).map(([x, v]): V3 => lid(x, v + LH / 2, 0));
  const lidBack = roundedRect(BW - 1, LH, R - 1, 8).map(([x, v]): V3 => lid(x, v + LH / 2, -LT));
  const target: V3 = [0, 70, -10];
  const cam = framed(orbit(target, rad(27), rad(23), 900), target, [...deckTop, ...lidFront, ...lidBack], { x: 200, y: 110, w: 1200, h: 840 });
  const quad: Quad = [cam.p(lid(-DW / 2, chin + DH, 0.05)), cam.p(lid(DW / 2, chin + DH, 0.05)), cam.p(lid(DW / 2, chin, 0.05)), cam.p(lid(-DW / 2, chin, 0.05))];
  const sf = surfaceOn(quad, 1.6, 'cover-top', aw, ah);
  const light = unit3([-0.38, 1, 0.78]);
  return {
    h: 1100,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      backdrop(S, [239, 237, 233], [213, 210, 204], { horizon: 0.5, pool: [740, 300, 950] });
      const deckP = (p: V3) => cam.p(p);
      const foot = deckBottom.map(deckP);
      // the lid's shadow falls back across the desk; the base sits in its own
      castShadow(S, hull([...lidFront, ...lidBack].map((p) => cam.p(onFloor(p, light, 0))).concat(foot)), 50, 'rgba(46,38,30,0.1)');
      castShadow(S, foot, 26, 'rgba(46,38,30,0.26)');
      castShadow(S, foot, 6, 'rgba(36,30,24,0.42)');
      litBand(S, cam, deckTop, deckBottom, light, SILVER);
      const deck = deckTop.map(deckP);
      x.fillStyle = css(lit(SILVER, [0, 1, 0], light, unit3(sub3(cam.eye, [0, BT, 0]))));
      trace(x, deck);
      x.fill();
      const db = bounds(deck);
      falloff(S, deck, [db.x, db.y], [db.x + db.w, db.y + db.h], 0, 0.1);
      // the keyboard: a shallow well, and the keys in it
      const onDeck = (px: number, pz: number): Pt => cam.p([px, BT + 0.05, pz]);
      const well = roundedRect(276, 110, 4, 4).map(([px, pz]) => onDeck(px, pz - BD / 2 + 12 + 55));
      x.fillStyle = css(lit({ ...SILVER, base: [176, 178, 182] }, [0, 1, 0], light, unit3(sub3(cam.eye, [0, BT, 0]))));
      trace(x, well);
      x.fill();
      const rows: number[][] = [
        Array(14).fill(1),
        [...Array(13).fill(1), 1.5],
        [1.5, ...Array(13).fill(1)],
        [1.8, ...Array(11).fill(1), 1.8],
        [2.35, ...Array(10).fill(1), 2.35],
        [1, 1, 1, 1.25, 5.3, 1.25, 1, 1, 1, 1],
      ];
      const gap = 2.1;
      const span = 266;
      let z = -BD / 2 + 16;
      x.fillStyle = '#2a2b2e';
      rows.forEach((row, ri) => {
        const depth = ri === 0 ? 8.5 : 15.6;
        const unit = (span - gap * (row.length - 1)) / row.reduce((s, v) => s + v, 0);
        let px = -span / 2;
        for (const wgt of row) {
          const kw = wgt * unit;
          trace(x, [onDeck(px, z), onDeck(px + kw, z), onDeck(px + kw, z + depth), onDeck(px, z + depth)]);
          x.fill();
          px += kw + gap;
        }
        z += depth + gap;
      });
      const pad = roundedRect(124, 76, 4, 6).map(([px, pz]) => onDeck(px, pz + BD / 2 - 12 - 38));
      x.fillStyle = css(lit({ ...SILVER, base: [206, 208, 212] }, [0, 1, 0], light, unit3(sub3(cam.eye, [0, BT, 0]))));
      trace(x, pad);
      x.fill();
      x.strokeStyle = 'rgba(0,0,0,0.12)';
      x.lineWidth = 1;
      x.stroke();
      // the hinge, a dark gap where the lid meets the base
      x.fillStyle = '#1b1c1e';
      trace(x, [cam.p(lid(-BW / 2 + 14, 0, 0)), cam.p(lid(BW / 2 - 14, 0, 0)), cam.p([BW / 2 - 14, BT, hz + 1]), cam.p([-BW / 2 + 14, BT, hz + 1])]);
      x.fill();
      litBand(S, cam, lidFront, lidBack, light, SILVER);
      const face = lidFront.map(cam.p);
      x.fillStyle = '#0b0b0d';
      trace(x, face);
      x.fill();
      x.save();
      trace(x, [...quad]);
      x.clip();
      x.fillStyle = css(S.ground);
      x.fill();
      x.restore();
      paintDesign(S, sf);
      x.fillStyle = '#1d2026';
      const camDot = cam.p(lid(0, LH - 4, 0.05));
      x.beginPath();
      x.arc(camDot[0], camDot[1], 2.2, 0, TAU);
      x.fill();
      const fb = bounds(face);
      glare(S, face, [fb.x, fb.y], [fb.x + fb.w * 0.75, fb.y + fb.h], 0.85);
      rim(S, face, 1.1, 0.35);
    },
  };
}

/** A tablet lying on a pale wooden desk, turned at an angle, a stylus beside it. */
function tabletScene(aw: number, ah: number): Built {
  const SW = 160;
  const SH = (SW * 1194) / 834;
  const B = 9.4;
  const T = 6.1;
  const R = 18;
  const TW = SW + 2 * B;
  const TH = SH + 2 * B;
  const turn = rotation(0, rad(-27), 0);
  // the tablet's own x runs across its screen, its own y up the screen (away from us), h above the desk
  const at = (x: number, y: number, h: number): V3 => turn([x, h, -y]);
  const top3 = roundedRect(TW, TH, R, 12).map(([x, y]) => at(x, y, T));
  const bottom3 = roundedRect(TW - 1.6, TH - 1.6, R - 0.8, 12).map(([x, y]) => at(x, y, 0));
  const screen3 = roundedRect(SW, SH, R - B, 10).map(([x, y]) => at(x, y, T));
  const stylusX = TW / 2 + 24;
  const target: V3 = [10, 0, 0];
  const cam = framed(orbit(target, rad(4), rad(52), 760), target, [...top3, at(stylusX + 6, 0, 0)], { x: 330, y: 120, w: 940, h: 940 });
  const quad: Quad = [cam.p(at(-SW / 2, SH / 2, T)), cam.p(at(SW / 2, SH / 2, T)), cam.p(at(SW / 2, -SH / 2, T)), cam.p(at(-SW / 2, -SH / 2, T))];
  const sf = surfaceOn(quad, SW / SH, 'cover-top', aw, ah);
  const light = unit3([-0.5, 1, 0.35]);
  const deskW = floorUnder(cam, BASE, 1200) ?? [[-900, 0, -1200], [900, 0, -1200], [900, 0, 330], [-900, 0, 330]];
  const desk: Quad = [cam.p(deskW[0]), cam.p(deskW[1]), cam.p(deskW[2]), cam.p(deskW[3])];
  return {
    h: 1200,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      // the desk's texture at about the density it is seen at nearest the eye (millimetres to texels)
      const per = clamp(2.2 * S.k, 1, 4);
      const tw = clamp(Math.round((deskW[1][0] - deskW[0][0]) * per), 256, 4096);
      const th = clamp(Math.round((deskW[2][2] - deskW[1][2]) * per), 256, 4096);
      const wood = woodTexture(S.make, tw, th, 5, [214, 202, 184], 165 * per);
      drawToQuad(x, wood, tw, th, desk, { grid: 32 });
      // the light from a window at the left, and the room darker toward its corners
      const lg = x.createLinearGradient(0, 0, S.w, S.h);
      lg.addColorStop(0, 'rgba(255,250,240,0.18)');
      lg.addColorStop(0.55, 'rgba(255,250,240,0)');
      lg.addColorStop(1, 'rgba(40,30,20,0.16)');
      x.fillStyle = lg;
      x.fillRect(0, 0, S.w, S.h);
      vignette(S, 0.2);
      const foot = bottom3.map(cam.p);
      castShadow(S, foot, 70, 'rgba(50,36,22,0.16)', 14, 18);
      castShadow(S, foot, 22, 'rgba(50,36,22,0.26)', 5, 7);
      castShadow(S, foot, 5, 'rgba(40,28,18,0.45)', 1, 2);
      // the stylus, a matte white rod resting on the desk
      stylus(S, cam, at(stylusX, -112, 4.6), at(stylusX, 66, 4.6), 4.6);
      litBand(S, cam, top3, bottom3, light, SILVER);
      const top = top3.map(cam.p);
      x.fillStyle = '#0b0b0d';
      trace(x, top);
      x.fill();
      x.save();
      trace(x, screen3.map(cam.p));
      x.clip();
      x.fillStyle = css(S.ground);
      x.fill();
      paintDesign(S, sf, { grid: 20 });
      x.restore();
      const lens = cam.p(at(0, TH / 2 - B / 2, T));
      x.fillStyle = '#1b1e24';
      x.beginPath();
      x.arc(lens[0], lens[1], 2.4, 0, TAU);
      x.fill();
      // glass lying flat: the far half catches more of the room (a grazing view reflects more), and a window crosses it
      const tb = bounds(top);
      const far = cam.p(at(0, TH / 2, T));
      const near = cam.p(at(0, -TH / 2, T));
      x.save();
      trace(x, top);
      x.clip();
      const fr = x.createLinearGradient(far[0], far[1], near[0], near[1]);
      fr.addColorStop(0, 'rgba(255,255,255,0.13)');
      fr.addColorStop(0.6, 'rgba(255,255,255,0.02)');
      fr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = fr;
      x.fillRect(tb.x, tb.y, tb.w, tb.h);
      x.restore();
      glare(S, top, [tb.x, tb.y + tb.h * 0.1], [tb.x + tb.w * 0.8, tb.y + tb.h * 0.7], 0.7);
      rim(S, top, 1.2, 0.45);
    },
  };
}

/** A rod lying on the desk: a body shaded across its round, a cone at the writing end, a shadow beside it. */
function stylus(S: Stage, cam: Camera, a: V3, b: V3, r: number): void {
  const { x } = S;
  const tipLen = 16;
  const dir = unit3(sub3(b, a));
  const tipBase = add3(a, mul3(dir, tipLen));
  const pa = cam.p(tipBase);
  const pb = cam.p(b);
  const tip = cam.p(sub3(a, mul3(dir, 1)));
  // the screen radius at each end, from how far a point r to the side of the axis lands
  const side = unit3(cross3(dir, [0, 1, 0]));
  const ra = dist(cam.p(add3(tipBase, mul3(side, r))), pa);
  const rb = dist(cam.p(add3(b, mul3(side, r))), pb);
  const ax = pb[0] - pa[0];
  const ay = pb[1] - pa[1];
  const len = Math.hypot(ax, ay) || 1;
  const nx = -ay / len;
  const ny = ax / len;
  const shadowOff: Pt = [r * 1.5, r * 0.9];
  castShadow(S, [[pa[0] + nx * ra, pa[1] + ny * ra], [pb[0] + nx * rb, pb[1] + ny * rb], [pb[0] - nx * rb, pb[1] - ny * rb], [pa[0] - nx * ra, pa[1] - ny * ra], tip], 9, 'rgba(50,36,22,0.32)', shadowOff[0], shadowOff[1]);
  const body: Pt[] = [[pa[0] + nx * ra, pa[1] + ny * ra], [pb[0] + nx * rb, pb[1] + ny * rb], [pb[0] - nx * rb, pb[1] - ny * rb], [pa[0] - nx * ra, pa[1] - ny * ra]];
  const g = x.createLinearGradient(pa[0] + nx * ra, pa[1] + ny * ra, pa[0] - nx * ra, pa[1] - ny * ra);
  const lightSide = nx * -0.7 + ny * -0.7 > 0;
  const stops: [number, string][] = [
    [0, '#c9c9c6'],
    [0.28, '#f2f2ef'],
    [0.42, '#fbfbf9'],
    [0.75, '#dcdcd8'],
    [1, '#a9a9a5'],
  ];
  for (const [t, c] of stops) g.addColorStop(lightSide ? t : 1 - t, c);
  x.fillStyle = g;
  trace(x, body);
  x.fill();
  // the cone at the end, and the flat cap at the other
  x.fillStyle = '#e4e4e0';
  trace(x, [[pa[0] + nx * ra, pa[1] + ny * ra], tip, [pa[0] - nx * ra, pa[1] - ny * ra]]);
  x.fill();
  x.fillStyle = '#d6d6d2';
  x.beginPath();
  x.ellipse(pb[0], pb[1], rb, rb * 0.55, Math.atan2(ny, nx), 0, TAU);
  x.fill();
}

/** A pale wood texture, in planks `plank` texels wide running along x: grain lines that wander, darker seams between. */
function woodTexture(make: Make, w: number, h: number, seed: number, base: Rgb, plank: number): AnyCanvas {
  const { c, x } = blank(make, w, h);
  const r = prng(seed);
  const planks = Math.max(2, Math.round(h / plank));
  const ph = h / planks;
  // (one "fine" is a sixty-fourth of a plank: every grain measure is in it, so the wood looks alike at any density)
  const fine = ph / 64;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const tone = toward(base, (r() - 0.5) * 0.08);
    x.save();
    x.beginPath();
    x.rect(0, y0, w, ph);
    x.clip();
    x.fillStyle = css(tone);
    x.fillRect(0, y0, w, ph);
    // the figure: broad soft bands a little darker or lighter, as the growth rings were cut through
    for (let i = 0; i < 7; i++) {
      const yy = y0 + r() * ph;
      const half = (4 + r() * 10) * fine;
      const g = x.createLinearGradient(0, yy - half, 0, yy + half);
      const edge = css(tone, 0);
      g.addColorStop(0, edge);
      g.addColorStop(0.5, css(toward(tone, r() < 0.6 ? -0.06 - r() * 0.05 : 0.05), 0.6));
      g.addColorStop(1, edge);
      x.fillStyle = g;
      x.fillRect(0, yy - half, w, 2 * half);
    }
    // the grain: long fine lines, drifting together and apart; and short dark pores along some of them
    const lines = 70;
    for (let i = 0; i < lines; i++) {
      const yy = y0 + ((i + r() * 0.8) / lines) * ph;
      const amp = (0.4 + r() * 2.2) * fine;
      const phase = r() * TAU;
      const freq = ((0.4 + r() * 1.4) * TAU) / w;
      x.strokeStyle = css(toward(tone, -0.12 - r() * 0.18), 0.1 + r() * 0.22);
      x.lineWidth = (0.18 + r() * 0.5) * fine;
      x.beginPath();
      for (let xx = 0; xx <= w + 8; xx += 8) {
        const y = yy + Math.sin(xx * freq + phase) * amp + Math.sin(xx * freq * 2.7 + phase * 3) * amp * 0.3;
        if (xx) x.lineTo(xx, y);
        else x.moveTo(xx, y);
      }
      x.stroke();
    }
    x.fillStyle = css(toward(tone, -0.3), 0.5);
    for (let i = 0; i < 260; i++) x.fillRect(r() * w, y0 + r() * ph, (2 + r() * 9) * fine, 0.35 * fine);
    x.restore();
    // the seam between this plank and the next: a dark hairline with a lit lip
    x.fillStyle = css(toward(tone, -0.38), 0.6);
    x.fillRect(0, y0, w, Math.max(1, 0.5 * fine));
    x.fillStyle = css(toward(tone, 0.2), 0.3);
    x.fillRect(0, y0 + Math.max(1, 0.5 * fine), w, Math.max(1, 0.35 * fine));
  }
  const p = x.createPattern(grain(make, 128, 24, seed + 1, 3), 'repeat');
  if (p) {
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.3;
    x.fillStyle = p;
    x.fillRect(0, 0, w, h);
  }
  return c;
}

/** A paper poster taped to a plaster wall, seen at an angle, lit from a window at the left. */
function posterScene(aw: number, ah: number): Built {
  const a = clamp(aw / ah, 0.6, 1.5);
  const area = 420 * 594;
  const PW = Math.sqrt(area * a);
  const PH = Math.sqrt(area / a);
  const cy = 1480;
  const zp = 1.5;
  const corners: V3[] = [[-PW / 2, cy + PH / 2, zp], [PW / 2, cy + PH / 2, zp], [PW / 2, cy - PH / 2, zp], [-PW / 2, cy - PH / 2, zp]];
  const cam = framed([1850, 1560, 2050], [-90, 1470, 0], corners, { x: 470, y: 180, w: 680, h: 800 });
  const quad: Quad = [cam.p(corners[0]), cam.p(corners[1]), cam.p(corners[2]), cam.p(corners[3])];
  const sf = surfaceOn(quad, PW / PH, 'contain', aw, ah);
  const wall: Quad = [cam.p([-5000, 4200, 0]), cam.p([5000, 4200, 0]), cam.p([5000, -600, 0]), cam.p([-5000, -600, 0])];
  const r = prng(31);
  // four strips of masking tape across the corners, each laid a little differently
  const tapes = corners.map((c, i) => {
    const sx = i === 0 || i === 3 ? 1 : -1;
    const sy = i < 2 ? -1 : 1;
    const ang = (i % 2 === 0 ? 1 : -1) * rad(38 + r() * 12);
    const len = 74 + r() * 12;
    const wid = 23;
    const cx = c[0] + sx * 7;
    const cyy = c[1] + sy * 7;
    const pts: [number, number][] = [];
    const teeth = 6;
    // a long edge, a torn end, the other long edge, the other torn end
    const along = (t: number, s: number): [number, number] => [cx + Math.cos(ang) * t - Math.sin(ang) * s, cyy + Math.sin(ang) * t + Math.cos(ang) * s];
    pts.push(along(-len / 2, -wid / 2), along(len / 2, -wid / 2));
    for (let k = 1; k < teeth; k++) pts.push(along(len / 2 + (r() - 0.5) * 2.6, -wid / 2 + (wid * k) / teeth));
    pts.push(along(len / 2, wid / 2), along(-len / 2, wid / 2));
    for (let k = teeth - 1; k > 0; k--) pts.push(along(-len / 2 + (r() - 0.5) * 2.6, -wid / 2 + (wid * k) / teeth));
    return pts.map(([px, py]): V3 => [px, py, zp + 0.6]);
  });
  return {
    h: 1200,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      const plaster = plasterTexture(S.make, 1024, 512, 17, [228, 224, 216]);
      drawToQuad(x, plaster, 1024, 512, wall, { grid: 24 });
      // the window's light: bright to the upper left, the room's corners darker
      const lg = x.createRadialGradient(S.w * 0.08, S.h * 0.1, 40, S.w * 0.2, S.h * 0.3, S.w * 1.05);
      lg.addColorStop(0, 'rgba(255,252,246,0.34)');
      lg.addColorStop(0.45, 'rgba(255,252,246,0.05)');
      lg.addColorStop(1, 'rgba(40,32,24,0.2)');
      x.fillStyle = lg;
      x.fillRect(0, 0, S.w, S.h);
      vignette(S, 0.14);
      // the paper stands a little off the wall: a close shadow, a soft one, and more where its foot lifts away
      const off = (p: V3, dx: number, dy: number): Pt => cam.p([p[0] + dx, p[1] + dy, 0]);
      castShadow(S, corners.map((p) => off(p, 7, -10)), 22, 'rgba(40,32,24,0.22)');
      castShadow(S, corners.map((p) => off(p, 3, -4)), 5, 'rgba(40,32,24,0.3)');
      castShadow(S, [off(corners[3], 6, -6), off(corners[2], 10, -6), off(corners[2], 12, -16), off(corners[3], 8, -16)], 10, 'rgba(40,32,24,0.2)');
      x.fillStyle = '#f6f4ef';
      trace(x, quad);
      x.fill();
      paintDesign(S, sf, { bake: (t, w, h) => paperBake(S, t, w, h, 41) });
      falloff(S, quad, quad[0], quad[2], 0, 0.12);
      for (const tape of tapes) {
        const pts = tape.map(cam.p);
        castShadow(S, pts, 3, 'rgba(40,32,24,0.16)', 0.8, 1.2);
        x.fillStyle = 'rgba(232,221,193,0.78)';
        trace(x, pts);
        x.fill();
        x.save();
        trace(x, pts);
        x.clip();
        overlay(S, grain(S.make, 64, 30, 7, 2), 0.25, 'overlay', 1, bounds(pts));
        x.restore();
      }
    },
  };
}

/** Paper, baked into a texture: a fibrous grain, and the slow waves of a sheet held at its corners. */
function paperBake(S: Stage, x: Ctx, w: number, h: number, seed: number): void {
  const p = x.createPattern(grain(S.make, 128, 34, seed, 2), 'repeat');
  if (p) {
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.22;
    x.fillStyle = p;
    const s = Math.max(1, w / 900);
    x.scale(s, s);
    x.fillRect(0, 0, w / s, h / s);
    x.restore();
  }
  x.save();
  const g = x.createLinearGradient(0, 0, w, h * 0.3);
  const waves = [0, 0.18, 0.33, 0.52, 0.7, 0.86, 1];
  waves.forEach((t, i) => g.addColorStop(t, i % 2 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.05)'));
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.restore();
}

/** Plaster: a warm off-white, mottled at two scales, with a fine tooth. */
function plasterTexture(make: Make, w: number, h: number, seed: number, base: Rgb): AnyCanvas {
  const { c, x } = blank(make, w, h);
  x.fillStyle = css(base);
  x.fillRect(0, 0, w, h);
  const mottle = greyCanvas(make, 256, cloudyValues(256, 4, 5, seed), 96, 160);
  const p1 = x.createPattern(mottle, 'repeat');
  if (p1) {
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.22;
    x.fillStyle = p1;
    x.scale(2, 2);
    x.fillRect(0, 0, w / 2, h / 2);
    x.restore();
  }
  const p2 = x.createPattern(grain(make, 128, 40, seed + 3), 'repeat');
  if (p2) {
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.2;
    x.fillStyle = p2;
    x.fillRect(0, 0, w, h);
  }
  return c;
}

/** A 2:1 billboard on two steel posts by a road, seen from below against a soft sky, fields to the horizon. */
function billboardScene(aw: number, ah: number): Built {
  const FW = 6000;
  const FH = 3000;
  const trim = 150;
  const depth = 420;
  const y0 = 3700;
  const y1 = y0 + FH;
  const face: V3[] = [[-FW / 2, y1, 0], [FW / 2, y1, 0], [FW / 2, y0, 0], [-FW / 2, y0, 0]];
  const outer = boxCorners(-FW / 2 - trim, FW / 2 + trim, y0 - trim, y1 + trim, -depth, 25);
  // the walkway hangs below the face, so neither it nor its rail ever crosses the design
  const walkTop = y0 - trim - 1150;
  const walk = boxCorners(-FW / 2 - 60, FW / 2 + 60, walkTop - 60, walkTop, -depth, 760);
  const eye: V3 = [5800, 1600, 22500];
  const target: V3 = [300, 4300, 0];
  const cam = framed(eye, target, outer, { x: 330, y: 64, w: 940, h: 450 });
  const quad: Quad = [cam.p(face[0]), cam.p(face[1]), cam.p(face[2]), cam.p(face[3])];
  const sf = surfaceOn(quad, FW / FH, 'contain', aw, ah);
  const sun = unit3([-0.55, 0.75, 0.5]);
  // the horizon: where the ground very far away meets the sky, at the eye's height
  const fwd = unit3([target[0] - eye[0], 0, target[2] - eye[2]]);
  const horizon = cam.p(add3(eye, mul3(fwd, 1e7)))[1];
  return {
    h: 1000,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      sky(S, horizon);
      fields(S, horizon);
      const steel: Material = { base: [108, 112, 118], ambient: 0.55, diffuse: 0.5, spec: 0.16, shine: 10, env: 0.15 };
      const line = (a: V3, b: V3, width: number, colour: string) => {
        const p = cam.p(a);
        const q = cam.p(b);
        x.strokeStyle = colour;
        x.lineWidth = width;
        x.lineCap = 'butt';
        x.beginPath();
        x.moveTo(p[0], p[1]);
        x.lineTo(q[0], q[1]);
        x.stroke();
      };
      // behind the board: two posts and the cross-bracing between them
      const pz0 = -depth - 520;
      const pz1 = -depth - 220;
      for (const px of [-1900, 1900]) litBox(S, cam, boxCorners(px - 150, px + 150, -600, y1 - 400, pz0, pz1), sun, steel);
      const bz = (pz0 + pz1) / 2;
      line([-1750, 700, bz], [1750, walkTop - 350, bz], 3.2, 'rgb(96,100,106)');
      line([1750, 700, bz], [-1750, walkTop - 350, bz], 3.2, 'rgb(96,100,106)');
      line([-1750, walkTop - 350, bz], [1750, walkTop - 350, bz], 3.6, 'rgb(96,100,106)');
      // the board, then its face
      litBox(S, cam, outer, sun, { ...steel, base: [62, 64, 69] });
      x.save();
      trace(x, quad);
      x.clip();
      x.fillStyle = css(S.ground);
      x.fill();
      x.restore();
      paintDesign(S, sf, { bake: (t, tw, th) => vinylBake(S, t, tw, th) });
      // sunlight across the face, and the soft shade its frame's lip throws along the top and left
      falloff(S, quad, quad[0], quad[2], 0, 0.1);
      innerShadow(S, (c) => {
        c.moveTo(quad[0][0], quad[0][1]);
        for (let i = 1; i < 4; i++) c.lineTo(quad[i][0], quad[i][1]);
        c.closePath();
      }, 7, 'rgba(20,20,24,0.34)', 2.5, 3);
      // in front: the walkway, its rail, and the lamps that light the face at night
      litBox(S, cam, walk, sun, steel);
      for (let px = -FW / 2; px <= FW / 2 + 1; px += FW / 6) line([px, walkTop, 740], [px, walkTop + 1000, 740], 2, 'rgb(84,88,94)');
      line([-FW / 2 - 40, walkTop + 1000, 740], [FW / 2 + 40, walkTop + 1000, 740], 2.4, 'rgb(84,88,94)');
      line([-FW / 2 - 40, walkTop + 520, 740], [FW / 2 + 40, walkTop + 520, 740], 1.6, 'rgb(84,88,94)');
      for (const px of [-2000, 0, 2000]) {
        line([px, walkTop, 700], [px, walkTop + 300, 1500], 3, 'rgb(70,73,78)');
        litBox(S, cam, boxCorners(px - 230, px + 230, walkTop + 260, walkTop + 430, 1420, 1680), sun, { ...steel, base: [72, 75, 80] });
      }
    },
  };
}

/** Printed vinyl, baked in: a faint sheen, and the texture of a print seen from far off. */
function vinylBake(S: Stage, x: Ctx, w: number, h: number): void {
  const p = x.createPattern(grain(S.make, 96, 22, 5), 'repeat');
  if (p) {
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.14;
    x.fillStyle = p;
    x.fillRect(0, 0, w, h);
    x.restore();
  }
}

/** A sky: blue overhead, paling to haze at the horizon, with soft high cloud that thins and flattens toward it. */
function sky(S: Stage, horizon: number): void {
  const { x, w, h } = S;
  const hz = Math.max(horizon, 10);
  const g = x.createLinearGradient(0, 0, 0, hz);
  g.addColorStop(0, 'rgb(120,158,192)');
  g.addColorStop(0.45, 'rgb(160,188,210)');
  g.addColorStop(0.82, 'rgb(204,217,226)');
  g.addColorStop(1, 'rgb(226,231,232)');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  const size = 256;
  const v = cloudyValues(size, 3, 6, 23);
  const { c, x: cx } = blank(S.make, size, size);
  const im = cx.createImageData(size, size);
  for (let i = 0; i < v.length; i++) {
    const row = Math.floor(i / size) / size;
    const a = smoothstep(0.5, 0.84, v[i]) * (1 - smoothstep(0.45, 0.95, row));
    im.data[i * 4] = 255;
    im.data[i * 4 + 1] = 255;
    im.data[i * 4 + 2] = 255;
    im.data[i * 4 + 3] = Math.round(a * 215);
  }
  cx.putImageData(im, 0, 0);
  x.save();
  x.globalAlpha = 0.9;
  x.drawImage(c, -40, -30, w + 80, hz * 0.98 + 30);
  x.restore();
}

/** Land to the horizon: two tree lines lost in haze, then fields in bands that narrow with distance. */
function fields(S: Stage, horizon: number): void {
  const { x, w, h } = S;
  const hz = clamp(horizon, 0, h);
  if (hz >= h) return;
  const r = prng(77);
  const ridge = (lift: number, amp: number, colour: string, seed: number) => {
    x.fillStyle = colour;
    x.beginPath();
    x.moveTo(0, hz + 3);
    for (let px = 0; px <= w; px += 6) {
      const crown = amp * (0.55 + 0.45 * Math.abs(Math.sin(px * 0.019 + seed)) + 0.3 * Math.abs(Math.sin(px * 0.071 + seed * 3)));
      x.lineTo(px, hz - lift - crown - r() * 1.6);
    }
    x.lineTo(w, hz + 3);
    x.closePath();
    x.fill();
  };
  ridge(2, 10, 'rgb(176,186,186)', 1.3);
  ridge(0, 6, 'rgb(150,160,152)', 4.1);
  const fg = x.createLinearGradient(0, hz, 0, h);
  fg.addColorStop(0, 'rgb(172,176,158)');
  fg.addColorStop(0.35, 'rgb(158,162,138)');
  fg.addColorStop(1, 'rgb(132,138,108)');
  x.fillStyle = fg;
  x.fillRect(0, hz, w, h - hz);
  // fields in patches, flattened by distance; hedgerows between them, crowding together toward the horizon
  x.save();
  x.beginPath();
  x.rect(0, hz, w, h - hz);
  x.clip();
  const patches = greyCanvas(S.make, 256, cloudyValues(256, 4, 5, 78), 70, 190);
  x.globalCompositeOperation = 'overlay';
  x.globalAlpha = 0.3;
  x.drawImage(patches, -60, hz, w + 120, (h - hz) * 1.1);
  x.globalCompositeOperation = 'source-over';
  x.globalAlpha = 1;
  for (let i = 1; i < 14; i++) {
    const t = i / 14;
    const y = hz + (h - hz) * t * t;
    x.strokeStyle = `rgba(92,98,74,${(0.1 + 0.18 * t).toFixed(3)})`;
    x.lineWidth = 0.6 + 2.2 * t * t;
    x.beginPath();
    x.moveTo(0, y + (r() - 0.5) * 3 * t);
    for (let px = 0; px <= w; px += 40) x.lineTo(px, y + Math.sin(px * 0.004 + i) * 2.5 * t + (r() - 0.5) * 1.2 * t);
    x.stroke();
  }
  x.restore();
  const haze = x.createLinearGradient(0, hz - 30, 0, hz + 24);
  haze.addColorStop(0, 'rgba(226,231,232,0)');
  haze.addColorStop(0.6, 'rgba(226,231,232,0.4)');
  haze.addColorStop(1, 'rgba(226,231,232,0)');
  x.fillStyle = haze;
  x.fillRect(0, hz - 30, w, 54);
}

/** A painted sign hanging from an iron bracket on a whitewashed brick shopfront, seen from the pavement below it. */
function signScene(aw: number, ah: number): Built {
  const a = clamp(aw / ah, 0.75, 1.34);
  const area = 620 * 620;
  const SW = Math.sqrt(area * a);
  const SH = Math.sqrt(area / a);
  const frame = 34;
  const thick = 40;
  const barY = 3000;
  const x0 = 170;
  const top = barY - 95;
  const bottom = top - SH;
  const fz = thick / 2;
  const sign = boxCorners(x0, x0 + SW, bottom, top, -fz, fz);
  const inner: V3[] = [[x0 + frame, top - frame, fz + 0.5], [x0 + SW - frame, top - frame, fz + 0.5], [x0 + SW - frame, bottom + frame, fz + 0.5], [x0 + frame, bottom + frame, fz + 0.5]];
  const barEnd = x0 + SW + 120;
  // standing on the pavement close to the wall, a few steps short of the sign, looking up at it: the street runs
  // away behind it, out of focus
  const eye: V3 = [x0 + SW * 0.8, 1600, 4800];
  const target: V3 = [x0 + SW * 0.52, (top + bottom) / 2 + 60, 0];
  const cam = framed(eye, target, [...sign, [0, barY + 150, 0], [barEnd + 30, barY, 0]], { x: 420, y: 140, w: 760, h: 800 });
  const quad: Quad = [cam.p(inner[0]), cam.p(inner[1]), cam.p(inner[2]), cam.p(inner[3])];
  const sf = surfaceOn(quad, (SW - 2 * frame) / (SH - 2 * frame), 'contain', aw, ah);
  // the sun from across the street and ahead: the sign's face is in light, the brick is raked by it
  const sun = unit3([0.45, 0.66, 0.6]);
  const onWall = (p: V3): V3 => {
    const t = p[0] / sun[0];
    return [0, p[1] - sun[1] * t, p[2] - sun[2] * t];
  };
  return {
    h: 1200,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      street(S, cam, eye);
      nearWall(S, cam, eye, sun);
      // the sign and its bracket in shadow on the brick, thrown back along the wall by the sun
      // (the sign stands edge-on to the wall, so its shadow there is a narrow band: kept faint and soft)
      const shade = 'rgba(70,52,34,0.3)';
      castShadow(S, hull(sign.map((p) => cam.p(onWall(p)))), 14, 'rgba(70,52,34,0.16)');
      castShadow(S, ([[0, barY + 10, 0], [barEnd, barY + 10, 0], [barEnd, barY - 10, 0], [0, barY - 10, 0]] as V3[]).map((p) => cam.p(onWall(p))), 3, shade);
      const iron: Material = { base: [46, 46, 48], ambient: 0.6, diffuse: 0.5, spec: 0.4, shine: 16, env: 0.2 };
      bracket(S, cam, barY, barEnd, sun, iron);
      // two oval links from the bar down to eyes on the sign's top
      for (const px of [x0 + 52, x0 + SW - 52]) {
        const c = cam.p([px, barY - 10 - 38, 0]);
        const ry = dist(cam.p([px, barY - 10, 0]), cam.p([px, barY - 10 - 76, 0])) / 2;
        x.lineWidth = Math.max(1.6, ry * 0.2);
        x.strokeStyle = 'rgb(36,36,38)';
        x.beginPath();
        x.ellipse(c[0], c[1], ry * 0.5, ry, 0, 0, TAU);
        x.stroke();
        x.lineWidth = Math.max(0.8, ry * 0.07);
        x.strokeStyle = 'rgba(255,255,255,0.3)';
        x.beginPath();
        x.ellipse(c[0], c[1], ry * 0.5, ry, 0, Math.PI * 1.05, Math.PI * 1.6);
        x.stroke();
      }
      const paint: Material = { base: [44, 43, 41], ambient: 0.6, diffuse: 0.5, spec: 0.25, shine: 14 };
      litBox(S, cam, sign, sun, paint);
      // the frame's moulding: a bevel that catches the light along its inner edge
      x.save();
      trace(x, [sign[0], sign[1], sign[2], sign[3]].map(cam.p));
      x.clip();
      x.strokeStyle = 'rgba(255,255,255,0.18)';
      x.lineWidth = 1.6;
      trace(x, [cam.p([x0 + frame - 9, top - frame + 9, fz]), cam.p([x0 + SW - frame + 9, top - frame + 9, fz]), cam.p([x0 + SW - frame + 9, bottom + frame - 9, fz]), cam.p([x0 + frame - 9, bottom + frame - 9, fz])]);
      x.stroke();
      x.restore();
      paintDesign(S, sf, { bake: (t, tw, th) => paintBake(S, t, tw, th) });
      falloff(S, quad, quad[1], quad[3], 0, 0.08);
      innerShadow(S, (c) => {
        c.moveTo(quad[0][0], quad[0][1]);
        for (let i = 1; i < 4; i++) c.lineTo(quad[i][0], quad[i][1]);
        c.closePath();
      }, 5, 'rgba(0,0,0,0.4)', 1.2, 1.8);
    },
  };
}

/** Sign paint, baked in: a fine brushed tooth and a little unevenness, as on a hand-finished panel. */
function paintBake(S: Stage, x: Ctx, w: number, h: number): void {
  const p = x.createPattern(grain(S.make, 128, 26, 13, 2), 'repeat');
  if (p) {
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.16;
    x.fillStyle = p;
    x.fillRect(0, 0, w, h);
    x.restore();
  }
}

/**
 * The street behind the sign, out of focus as a lens focused on the sign would leave it: sky, the facades on both
 * sides running away to the vanishing point, the pavements and the road. Drawn small and blurred.
 */
function street(S: Stage, cam: Camera, eye: V3): void {
  const f = 5;
  const { c, x } = blank(S.make, Math.ceil(S.w / f), Math.ceil(S.h / f));
  x.scale(1 / f, 1 / f);
  const g = x.createLinearGradient(0, 0, 0, S.h);
  g.addColorStop(0, 'rgb(140,174,204)');
  g.addColorStop(0.6, 'rgb(198,214,226)');
  g.addColorStop(1, 'rgb(224,228,228)');
  x.fillStyle = g;
  x.fillRect(0, 0, S.w, S.h);
  const near = eye[2] - 400;
  const far = -150000;
  const across = 8500;
  const flat = (pts: V3[], colour: string) => {
    x.fillStyle = colour;
    trace(x, pts.map(cam.p));
    x.fill();
  };
  flat([[0, 0, far], [across, 0, far], [across, 0, near], [0, 0, near]], 'rgb(150,148,144)');
  flat([[0, 0, far], [2400, 0, far], [2400, 0, near], [0, 0, near]], 'rgb(196,190,180)');
  flat([[across - 2400, 0, far], [across, 0, far], [across, 0, near], [across - 2400, 0, near]], 'rgb(190,184,174)');
  const fronts = facadeTexture(S.make, 2048, 256, 3);
  drawToQuad(x, fronts, 2048, 256, [cam.p([across, 15000, far]), cam.p([across, 15000, near]), cam.p([across, 0, near]), cam.p([across, 0, far])], { grid: 24 });
  const ours = facadeTexture(S.make, 2048, 256, 8);
  drawToQuad(x, ours, 2048, 256, [cam.p([0, 9000, far]), cam.p([0, 9000, -2000]), cam.p([0, 0, -2000]), cam.p([0, 0, far])], { grid: 24 });
  const vp = cam.p([eye[0], eye[1], -1e8]);
  const haze = x.createRadialGradient(vp[0], vp[1], 0, vp[0], vp[1], S.w * 0.9);
  haze.addColorStop(0, 'rgba(226,231,234,0.7)');
  haze.addColorStop(0.5, 'rgba(226,231,234,0.35)');
  haze.addColorStop(1, 'rgba(226,231,234,0)');
  x.fillStyle = haze;
  x.fillRect(0, 0, S.w, S.h);
  blur(c, 4);
  S.x.drawImage(c, 0, 0, c.width * f, c.height * f);
}

/** Facades along a street: storeys of windows in muted render colours. */
function facadeTexture(make: Make, w: number, h: number, seed: number): AnyCanvas {
  const { c, x } = blank(make, w, h);
  const r = prng(seed);
  const tones: Rgb[] = [[220, 210, 194], [200, 194, 184], [226, 218, 204], [190, 184, 176], [212, 202, 184]];
  let px = 0;
  while (px < w) {
    const bw = 40 + r() * 70;
    const tone = tones[Math.floor(r() * tones.length)];
    x.fillStyle = css(tone);
    x.fillRect(px, 0, bw, h);
    const storeys = 5;
    for (let s = 0; s < storeys; s++) {
      for (let k = 0; k < Math.floor(bw / 16); k++) {
        x.fillStyle = css(toward(tone, -0.3 - r() * 0.15));
        x.fillRect(px + 5 + k * 16, 14 + s * (h / storeys), 8, h / storeys - 26);
      }
    }
    px += bw;
  }
  return c;
}

/**
 * The shopfront the sign hangs from, sharp where it is as near as the sign and melting into the blurred street
 * beyond: whitewashed brick laid course by course in perspective (each brick its own quad, so the courses converge
 * exactly and stay crisp at any size).
 */
function nearWall(S: Stage, cam: Camera, eye: V3, sun: V3): void {
  const near = eye[2] - 500;
  const fade0 = -1200;
  const fade1 = -5200;
  const L = blank(S.make, S.W, S.H);
  L.x.scale(S.k, S.k);
  const T: Stage = { ...S, x: L.x };
  const { x } = T;
  const top = 9000;
  const wall = [cam.p([0, top, fade1]), cam.p([0, top, near]), cam.p([0, -200, near]), cam.p([0, -200, fade1])];
  const lime: Rgb = [228, 222, 210];
  const lit = 0.86 + 0.14 * sun[0];
  x.fillStyle = css(scaleRgb(lime, lit * 0.86));
  trace(x, wall);
  x.fill();
  const r = prng(91);
  const course = 75;
  const brick = 215;
  const pitch = brick + 10;
  x.save();
  trace(x, wall);
  x.clip();
  for (let row = 0; row * course < top; row++) {
    const y0 = row * course + 10;
    const y1 = (row + 1) * course;
    // (a course wholly out of the picture is skipped)
    const ya = cam.p([0, y1, fade0])[1];
    const yb = cam.p([0, y1, near])[1];
    if (Math.min(ya, yb) > S.h + 40 || Math.max(ya, yb) < -40) continue;
    const off = row % 2 ? pitch / 2 : 0;
    for (let z = near - off; z > fade1 - pitch; z -= pitch) {
      const p0 = cam.p([0, y1, z]);
      const p1 = cam.p([0, y1, z - brick]);
      x.fillStyle = css(scaleRgb(lime, lit * (0.96 + r() * 0.06)));
      trace(x, [p0, p1, cam.p([0, y0, z - brick]), cam.p([0, y0, z])]);
      x.fill();
    }
  }
  x.restore();
  // the wall sharp near the sign, dissolving into the out-of-focus street further along
  const m0 = cam.p([0, eye[1] + 1200, fade0]);
  const m1 = cam.p([0, eye[1] + 1200, fade1]);
  const mask = x.createLinearGradient(m0[0], m0[1], m1[0], m1[1]);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  x.globalCompositeOperation = 'destination-in';
  x.fillStyle = mask;
  x.fillRect(0, 0, S.w, S.h);
  S.x.drawImage(L.c, 0, 0, S.w, S.h);
}

/** A wrought-iron bracket: a plate on the wall, a bar out from it, a curved brace with a small scroll, a ball at the end. */
function bracket(S: Stage, cam: Camera, barY: number, barEnd: number, sun: V3, iron: Material): void {
  const { x } = S;
  litBox(S, cam, boxCorners(0, 14, barY - 300, barY + 130, -60, 60), sun, iron);
  const stroke = (pts: readonly V3[], wmm: number) => {
    const p = pts.map(cam.p);
    const mid = pts[pts.length >> 1];
    const w = dist(cam.p(mid), cam.p([mid[0], mid[1] + wmm, mid[2]]));
    x.lineCap = 'round';
    x.lineJoin = 'round';
    x.strokeStyle = 'rgb(34,34,36)';
    x.lineWidth = w;
    x.beginPath();
    p.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])));
    x.stroke();
    x.strokeStyle = 'rgba(255,255,255,0.22)';
    x.lineWidth = Math.max(0.8, w * 0.22);
    x.beginPath();
    p.forEach((q, i) => (i ? x.lineTo(q[0], q[1] - w * 0.25) : x.moveTo(q[0], q[1] - w * 0.25)));
    x.stroke();
  };
  // the brace: a quarter curve from low on the plate up into the bar, and a small scroll in the corner it makes
  const xm = barEnd * 0.6;
  const brace: V3[] = [];
  for (let i = 0; i <= 32; i++) {
    const t = (i / 32) * (Math.PI / 2);
    brace.push([14 + (xm - 14) * Math.sin(t), barY - 10 - 250 * Math.cos(t), 0]);
  }
  stroke(brace, 16);
  const scroll: V3[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const ang = Math.PI * 0.5 + t * Math.PI * 2.4;
    const rr = 62 * (1 - 0.75 * t);
    scroll.push([150 + rr * Math.cos(ang), barY - 80 + rr * Math.sin(ang) * 0.9, 0]);
  }
  stroke(scroll, 10);
  litBox(S, cam, boxCorners(14, barEnd, barY - 10, barY + 10, -10, 10), sun, iron);
  const end = cam.p([barEnd + 20, barY, 0]);
  const er = dist(cam.p([barEnd + 20, barY + 21, 0]), end);
  const g = x.createRadialGradient(end[0] - er * 0.35, end[1] - er * 0.35, er * 0.1, end[0], end[1], er);
  g.addColorStop(0, 'rgb(140,140,144)');
  g.addColorStop(0.5, 'rgb(60,60,62)');
  g.addColorStop(1, 'rgb(30,30,32)');
  x.fillStyle = g;
  x.beginPath();
  x.arc(end[0], end[1], er, 0, TAU);
  x.fill();
}

/** A carton standing on a studio floor, turned to show its front and one side. */
function boxScene(aw: number, ah: number): Built {
  const a = clamp(aw / ah, 0.6, 1.25);
  const BH = 190;
  const BW = BH * a;
  const BD = clamp(BW * 0.42, 52, 92);
  const turn = rotation(0, rad(-31), 0);
  const c = boxCorners(-BW / 2, BW / 2, 0, BH, -BD / 2, BD / 2, turn);
  // c: 0 front top left, 1 front top right, 2 front bottom right, 3 front bottom left; 4–7 the same at the back
  const target: V3 = [0, BH * 0.44, 0];
  const cam = framed(orbit(target, 0, rad(20), 800), target, c, { x: 560, y: 180, w: 500, h: 760 });
  const P = c.map(cam.p);
  const quad: Quad = [P[0], P[1], P[2], P[3]];
  const sf = surfaceOn(quad, BW / BH, 'contain', aw, ah);
  const light = unit3([-0.6, 0.9, 0.6]);
  return {
    h: 1200,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      backdrop(S, [240, 238, 234], [218, 215, 209], { horizon: 0.6, pool: [700, 360, 900] });
      const foot = [c[3], c[2], c[6], c[7]].map(cam.p);
      const cast = hull([...[c[3], c[2], c[6], c[7]], ...[c[0], c[1], c[5], c[4]].map((p) => onFloor(p, light, 0))].map(cam.p));
      castShadow(S, cast, 40, 'rgba(46,38,30,0.2)');
      castShadow(S, foot, 14, 'rgba(46,38,30,0.3)');
      castShadow(S, foot, 3, 'rgba(36,30,24,0.5)');
      const board = (n: V3, f = 1): Rgb => scaleRgb(S.ground, (0.64 + 0.4 * Math.max(0, dot3(n, light))) * f);
      const side = [P[1], P[5], P[6], P[2]];
      const topFace = [P[4], P[5], P[1], P[0]];
      x.fillStyle = css(board(turn([1, 0, 0])));
      trace(x, side);
      x.fill();
      falloff(S, side, P[1], P[5], 0, 0.1);
      x.fillStyle = css(toward(board([0, 1, 0], 0.97), 0.04));
      trace(x, topFace);
      x.fill();
      x.fillStyle = css(S.ground);
      trace(x, quad);
      x.fill();
      paintDesign(S, sf, { bake: (t, w, h) => paperBake(S, t, w, h, 3) });
      const lf = clamp(0.74 + 0.3 * Math.max(0, dot3(turn([0, 0, 1]), light)), 0, 1);
      falloff(S, quad, P[0], P[2], 1 - lf, 1 - lf + 0.08);
      for (const f of [side, topFace]) {
        x.save();
        trace(x, f);
        x.clip();
        overlay(S, grain(S.make, 96, 28, 19), 0.2, 'overlay', 1, bounds(f));
        x.restore();
      }
      // crushed paperboard edges catch the light; a fine dark line where faces meet
      x.lineCap = 'round';
      const edge = (p: Pt, q: Pt, col: string, wdt: number) => {
        x.strokeStyle = col;
        x.lineWidth = wdt;
        x.beginPath();
        x.moveTo(p[0], p[1]);
        x.lineTo(q[0], q[1]);
        x.stroke();
      };
      edge(P[1], P[2], 'rgba(255,255,255,0.4)', 1.6);
      edge(P[0], P[1], 'rgba(255,255,255,0.5)', 1.4);
      edge(P[1], P[5], 'rgba(255,255,255,0.3)', 1.2);
      // a tuck flap's line across the top, close to its front edge
      const along = (p: Pt, q: Pt, t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      edge(along(P[0], P[4], 0.14), along(P[1], P[5], 0.14), 'rgba(0,0,0,0.1)', 1);
    },
  };
}

// ── cloth ──
//
// The tote and the t-shirt are drawn flat on, as they hang or lie. Their folds are a height field (soft ridges and
// valleys along segments); its slope lights the cloth, its valleys darken it, and the same slope moves the print's
// mesh a little, so a fold that crosses the print bends it as it shades it.

interface Crease {
  /** the fold runs from a to b, bowing toward c */
  a: Pt;
  b: Pt;
  c?: Pt;
  /** half-width at its middle */
  w: number;
  /** height at its middle: up for a ridge, down for a hollow */
  d: number;
}

/**
 * The height of cloth folded along creases: each a soft ridge or hollow along a gentle curve, widest and deepest in
 * its middle and dying away at both ends, as a fold does.
 */
function creaseField(cs: readonly Crease[]): (x: number, y: number) => number {
  const N = 16;
  const lines = cs.map((c) => {
    const k = c.c ?? [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
    const pts: Pt[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const u = 1 - t;
      pts.push([u * u * c.a[0] + 2 * u * t * k[0] + t * t * c.b[0], u * u * c.a[1] + 2 * u * t * k[1] + t * t * c.b[1]]);
    }
    const b = bounds(pts);
    const pad = 3 * c.w;
    return { c, pts, x0: b.x - pad, y0: b.y - pad, x1: b.x + b.w + pad, y1: b.y + b.h + pad };
  });
  return (x, y) => {
    let h = 0;
    for (const L of lines) {
      if (x < L.x0 || x > L.x1 || y < L.y0 || y > L.y1) continue;
      // the nearest point of the fold's line, and how far along the fold it lies
      let best = Infinity;
      let along = 0;
      for (let i = 0; i < N; i++) {
        const p = L.pts[i];
        const q = L.pts[i + 1];
        const vx = q[0] - p[0];
        const vy = q[1] - p[1];
        const t = clamp(((x - p[0]) * vx + (y - p[1]) * vy) / (vx * vx + vy * vy || 1), 0, 1);
        const dx = x - (p[0] + vx * t);
        const dy = y - (p[1] + vy * t);
        const d2 = dx * dx + dy * dy;
        if (d2 < best) {
          best = d2;
          along = (i + t) / N;
        }
      }
      const swell = Math.sin(Math.PI * along);
      const w = L.c.w * (0.5 + 0.5 * swell);
      h += L.c.d * Math.exp(-best / (w * w)) * swell ** 1.5;
    }
    return h;
  };
}

/** A cloth surface's light, as two pictures over its bounds: what multiplies it darker, and what lightens it. */
function clothLight(S: Stage, area: Rect, height: (x: number, y: number) => number, o: { relief: number; ao: number; sheen: number }): { mul: AnyCanvas; hi: AnyCanvas } {
  const step = 4;
  const gw = Math.max(2, Math.ceil(area.w / step) + 1);
  const gh = Math.max(2, Math.ceil(area.h / step) + 1);
  const hs = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) hs[j * gw + i] = height(area.x + i * step, area.y + j * step);
  const L = unit3([-0.45, -0.68, 0.58]);
  const m = blank(S.make, gw, gh);
  const h = blank(S.make, gw, gh);
  const mi = m.x.createImageData(gw, gh);
  const hi = h.x.createImageData(gw, gh);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      const at = (ii: number, jj: number) => hs[clamp(jj, 0, gh - 1) * gw + clamp(ii, 0, gw - 1)];
      const hx = (at(i + 1, j) - at(i - 1, j)) / (2 * step);
      const hy = (at(i, j + 1) - at(i, j - 1)) / (2 * step);
      const n = unit3([-hx * o.relief, -hy * o.relief, 1]);
      const r = dot3(n, L) / L[2];
      // a fold reads by its slope, lit on one side and shaded on the other; only the deepest creases are darker for depth
      const occl = Math.exp(Math.min(0, at(i, j)) * o.ao);
      const dark = clamp(Math.min(1, r) * occl, 0, 1);
      const k = (j * gw + i) * 4;
      mi.data[k] = mi.data[k + 1] = mi.data[k + 2] = Math.round(dark * 255);
      mi.data[k + 3] = 255;
      hi.data[k] = hi.data[k + 1] = hi.data[k + 2] = 255;
      hi.data[k + 3] = Math.round(clamp((r - 1) * o.sheen, 0, 0.6) * 255);
    }
  }
  m.x.putImageData(mi, 0, 0);
  h.x.putImageData(hi, 0, 0);
  return { mul: m.c, hi: h.c };
}

/** The cloth's light laid over whatever is inside `shape`, the print included. */
function clothShade(S: Stage, shape: (x: Ctx) => void, area: Rect, light: { mul: AnyCanvas; hi: AnyCanvas }): void {
  const { x } = S;
  x.save();
  x.beginPath();
  shape(x);
  x.clip();
  x.globalCompositeOperation = 'multiply';
  x.drawImage(light.mul, area.x, area.y, area.w + 4, area.h + 4);
  x.globalCompositeOperation = 'screen';
  x.drawImage(light.hi, area.x, area.y, area.w + 4, area.h + 4);
  x.restore();
}

/** The slope of a height field, as a small push: the print's mesh is drawn into the folds. */
const bendBy = (height: (x: number, y: number) => number, k: number) => (p: Pt): Pt => {
  const e = 2;
  const hx = (height(p[0] + e, p[1]) - height(p[0] - e, p[1])) / (2 * e);
  const hy = (height(p[0], p[1] + e) - height(p[0], p[1] - e)) / (2 * e);
  return [p[0] - hx * k, p[1] - hy * k];
};

/** Woven canvas, as a multiply texture: threads across and down, and their slubs. */
function weaveTexture(make: Make, seed: number): AnyCanvas {
  const size = 128;
  const { c, x } = blank(make, size, size);
  const im = x.createImageData(size, size);
  const r = prng(seed);
  const rows = Array.from({ length: size }, () => r());
  const cols = Array.from({ length: size }, () => r());
  for (let y = 0; y < size; y++) {
    for (let xx = 0; xx < size; xx++) {
      const over = ((xx >> 1) + (y >> 1)) % 2 === 0;
      const thread = over ? rows[y] : cols[xx];
      const edge = over ? (y % 2) * 0.5 : (xx % 2) * 0.5;
      const v = 240 - edge * 10 - thread * 12 + (r() - 0.5) * 8;
      const k = (y * size + xx) * 4;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = clamp(v, 0, 255);
      im.data[k + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** A canvas tote hanging from a wooden peg on a plaster wall, the design printed on its front. */
function toteScene(aw: number, ah: number): Built {
  const cx = 800;
  const bw = 560;
  const bh = 600;
  const left = cx - bw / 2;
  const right = cx + bw / 2;
  const top = 480;
  const bottom = top + bh;
  const peg: Pt = [cx, 168];
  const attachL = left + bw * 0.27;
  const attachR = right - bw * 0.27;
  const a = clamp(aw / ah, 0.7, 1.3);
  const maxW = 330;
  const maxH = 345;
  const pw = Math.min(maxW, maxH * a);
  const ph = pw / a;
  const px0 = cx - pw / 2;
  const py0 = top + 122 + (maxH - ph) * 0.35;
  const quad: Quad = [[px0, py0], [px0 + pw, py0], [px0 + pw, py0 + ph], [px0, py0 + ph]];
  const sf = surfaceOn(quad, pw / ph, 'contain', aw, ah);
  const outline: Pt[] = [
    [left + 6, top + 14],
    [attachL, top - 2],
    [cx, top + 6],
    [attachR, top - 2],
    [right - 6, top + 14],
    [right - 2, top + bh * 0.3],
    [right + 3, top + bh * 0.72],
    [right - 2, bottom - 4],
    [cx, bottom + 8],
    [left + 2, bottom - 4],
    [left - 3, top + bh * 0.72],
    [left + 2, top + bh * 0.3],
  ];
  const bag = (x: Ctx) => {
    const [tl, al, mid, ar, tr] = outline;
    x.moveTo(tl[0], tl[1]);
    x.quadraticCurveTo(left + bw * 0.12, top + 2, al[0], al[1]);
    x.quadraticCurveTo(cx - 60, mid[1], mid[0], mid[1]);
    x.quadraticCurveTo(cx + 60, mid[1], ar[0], ar[1]);
    x.quadraticCurveTo(right - bw * 0.12, top + 2, tr[0], tr[1]);
    x.quadraticCurveTo(right + 1, top + bh * 0.5, right + 2, bottom - 8);
    x.quadraticCurveTo(right + 2, bottom + 1, right - 9, bottom + 1);
    x.quadraticCurveTo(cx, bottom + 6, left + 9, bottom + 1);
    x.quadraticCurveTo(left - 2, bottom + 1, left - 2, bottom - 8);
    x.quadraticCurveTo(left - 1, top + bh * 0.5, tl[0], tl[1]);
    x.closePath();
  };
  // canvas is stiff: a few tension folds down from where the handles pull, a soft belly, a crease along the bottom
  const folds = creaseField([
    { a: [attachL + 4, top + 46], c: [attachL + 36, top + 190], b: [cx - 34, top + 310], w: 15, d: -3 },
    { a: [attachR - 4, top + 46], c: [attachR - 34, top + 180], b: [cx + 30, top + 300], w: 15, d: -3 },
    { a: [attachL - 22, top + 36], c: [left + 70, top + 110], b: [left + 36, top + 240], w: 12, d: -2.2 },
    { a: [attachR + 22, top + 36], c: [right - 70, top + 120], b: [right - 36, top + 250], w: 12, d: -2.2 },
    { a: [cx - 150, top + 80], c: [cx - 126, top + 300], b: [cx - 96, top + 530], w: 22, d: 2.4 },
    { a: [cx + 140, top + 100], c: [cx + 118, top + 320], b: [cx + 84, top + 520], w: 22, d: 2 },
    { a: [left + 40, bottom - 60], c: [cx, bottom - 50], b: [right - 40, bottom - 58], w: 16, d: -2.4 },
    { a: [left + 80, top + 396], c: [cx - 10, top + 412], b: [cx + 170, top + 482], w: 18, d: 1.5 },
  ]);
  const height = (x: number, y: number) => folds(x, y) + 7 * Math.exp(-(((x - cx) / (bw * 0.42)) ** 2)) * Math.sin(clamp((y - top) / bh, 0, 1) * Math.PI) ** 0.5;
  const strap = 26;
  const strapPath = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0 - strap / 2, y0], [x0 + strap / 2, y0], [x1 + strap / 2 - 3, y1], [x1 - strap / 2 + 3, y1]];
  return {
    h: 1200,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      x.drawImage(plasterTexture(S.make, 1024, 768, 29, [230, 226, 219]), 0, 0, S.w, S.h);
      backdropLight(S, [520, 260]);
      const dark = luminance(S.ground) < 0.05;
      const tone: Rgb = dark ? [48, 46, 43] : [232, 224, 206];
      const weave = weaveTexture(S.make, 61);
      const woven = (shape: (c: Ctx) => void, area: Rect, alpha: number) => {
        x.save();
        x.beginPath();
        shape(x);
        x.clip();
        overlay(S, weave, alpha, 'multiply', 1, area);
        x.restore();
      };
      // the back handle, just showing behind the front one, in the bag's shadow
      for (const [ax, bx] of [[attachL - 9, cx - 13], [attachR + 9, cx + 13]]) {
        x.fillStyle = css(scaleRgb(tone, 0.74));
        trace(x, strapPath(ax, top + 6, bx, peg[1] + 2));
        x.fill();
      }
      castShadow(S, bag, 30, 'rgba(46,38,30,0.24)', 16, 22);
      castShadow(S, bag, 8, 'rgba(46,38,30,0.2)', 3, 5);
      castShadow(S, (c) => c.arc(peg[0], peg[1] + 4, 18, 0, TAU), 8, 'rgba(46,38,30,0.35)', 6, 8);
      x.fillStyle = css(tone);
      x.beginPath();
      bag(x);
      x.fill();
      paintDesign(S, sf, { bend: bendBy(height, 8), bake: (t, w, h) => inkBake(S, t, w, h) });
      const area = bounds(outline);
      area.x -= 10;
      area.y -= 20;
      area.w += 20;
      area.h += 40;
      woven(bag, area, 0.8);
      // flecks of raw cotton, scattered (never repeating as a tiled texture would)
      const fr = prng(62);
      x.save();
      x.beginPath();
      bag(x);
      x.clip();
      x.fillStyle = css(scaleRgb(tone, dark ? 1.35 : 0.72), 0.5);
      for (let i = 0; i < 140; i++) x.fillRect(area.x + fr() * area.w, area.y + fr() * area.h, 1.2 + fr() * 2.4, 0.9);
      x.restore();
      clothShade(S, bag, area, clothLight(S, area, height, { relief: 1.6, ao: 0.02, sheen: dark ? 1.4 : 0.9 }));
      falloffShape(S, bag, [area.x, area.y], [area.x + area.w, area.y + area.h], 0, 0.1);
      innerShadow(S, bag, 12, dark ? 'rgba(0,0,0,0.45)' : 'rgba(60,46,30,0.2)');
      hemStitch(S, outline, tone);
      // the front handle: two straps sewn on below the hem with boxed crosses, up to the peg
      for (const [ax, bx] of [[attachL, cx - 11], [attachR, cx + 11]]) {
        const s = strapPath(ax, top + 58, bx, peg[1] + 2);
        castShadow(S, s, 6, 'rgba(46,38,30,0.25)', 3, 4);
        const g = x.createLinearGradient(s[0][0], s[0][1], s[2][0], s[2][1]);
        g.addColorStop(0, css(scaleRgb(tone, 0.94)));
        g.addColorStop(1, css(toward(tone, 0.05)));
        x.fillStyle = g;
        trace(x, s);
        x.fill();
        woven((c) => {
          c.moveTo(s[0][0], s[0][1]);
          for (let i = 1; i < 4; i++) c.lineTo(s[i][0], s[i][1]);
          c.closePath();
        }, bounds(s), 0.7);
        // the strap's folded edges, one lit and one in shade
        x.lineWidth = 1.1;
        x.strokeStyle = 'rgba(255,255,255,0.3)';
        x.beginPath();
        x.moveTo(s[0][0] + 0.8, s[0][1]);
        x.lineTo(s[3][0] + 0.8, s[3][1]);
        x.stroke();
        x.strokeStyle = 'rgba(60,46,30,0.25)';
        x.beginPath();
        x.moveTo(s[1][0] - 0.8, s[1][1]);
        x.lineTo(s[2][0] - 0.8, s[2][1]);
        x.stroke();
        x.strokeStyle = css(scaleRgb(tone, 0.7), 0.8);
        x.lineWidth = 1;
        x.setLineDash([3, 2.5]);
        for (const side of [-1, 1]) {
          x.beginPath();
          x.moveTo(ax + side * (strap / 2 - 4), top + 52);
          x.lineTo(bx + side * (strap / 2 - 6), peg[1] + 18);
          x.stroke();
        }
        x.setLineDash([]);
        const bx0 = ax - strap / 2 + 4;
        const by0 = top + 16;
        x.strokeStyle = css(scaleRgb(tone, 0.66), 0.8);
        x.strokeRect(bx0, by0, strap - 8, 30);
        x.beginPath();
        x.moveTo(bx0, by0);
        x.lineTo(bx0 + strap - 8, by0 + 30);
        x.moveTo(bx0 + strap - 8, by0);
        x.lineTo(bx0, by0 + 30);
        x.stroke();
      }
      // over the peg the two straps fold together round its shaft; the knob's turned end sits in front of them
      const capTop = peg[1] - 20;
      x.fillStyle = css(toward(tone, 0.03));
      x.beginPath();
      x.moveTo(peg[0] - strap - 1, peg[1] + 4);
      x.bezierCurveTo(peg[0] - strap, capTop - 4, peg[0] + strap, capTop - 4, peg[0] + strap + 1, peg[1] + 4);
      x.closePath();
      x.fill();
      x.strokeStyle = 'rgba(255,255,255,0.32)';
      x.lineWidth = 1.2;
      x.beginPath();
      x.moveTo(peg[0] - strap + 3, peg[1] - 2);
      x.bezierCurveTo(peg[0] - strap + 4, capTop + 1, peg[0] + strap - 4, capTop + 1, peg[0] + strap - 3, peg[1] - 2);
      x.stroke();
      castShadow(S, (c) => c.arc(peg[0], peg[1] + 6, 14, 0, TAU), 4, 'rgba(46,38,30,0.35)', 2, 3);
      const kg = x.createRadialGradient(peg[0] - 5, peg[1] + 1, 2, peg[0], peg[1] + 6, 15);
      kg.addColorStop(0, 'rgb(200,166,124)');
      kg.addColorStop(0.7, 'rgb(150,112,74)');
      kg.addColorStop(1, 'rgb(118,86,54)');
      x.fillStyle = kg;
      x.beginPath();
      x.arc(peg[0], peg[1] + 6, 14, 0, TAU);
      x.fill();
    },
  };
}

/** Light falling off across a shape given as a path (cloth): `a0` of darkness at `from`, `a1` at `to`. */
function falloffShape(S: Stage, shape: (x: Ctx) => void, from: Pt, to: Pt, a0: number, a1: number): void {
  const { x } = S;
  x.save();
  x.beginPath();
  shape(x);
  x.clip();
  const g = x.createLinearGradient(from[0], from[1], to[0], to[1]);
  g.addColorStop(0, grey(1 - a0));
  g.addColorStop(1, grey(1 - a1));
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = g;
  x.fillRect(Math.min(from[0], to[0]) - 2, Math.min(from[1], to[1]) - 2, Math.abs(to[0] - from[0]) + 4, Math.abs(to[1] - from[1]) + 4);
  x.restore();
}

/** Screen-printed ink, baked in: the weave shows through it a little, as ink sits in cloth. */
function inkBake(S: Stage, x: Ctx, w: number, h: number): void {
  const p = x.createPattern(grain(S.make, 96, 40, 21), 'repeat');
  if (p) {
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.22;
    x.fillStyle = p;
    x.fillRect(0, 0, w, h);
    x.restore();
  }
}

/** Light from a window at the upper left falling across a wall. */
function backdropLight(S: Stage, at: Pt): void {
  const { x } = S;
  const g = x.createRadialGradient(at[0], at[1], 30, at[0] + 200, at[1] + 200, S.w * 0.95);
  g.addColorStop(0, 'rgba(255,252,246,0.3)');
  g.addColorStop(0.5, 'rgba(255,252,246,0.02)');
  g.addColorStop(1, 'rgba(40,32,24,0.18)');
  x.fillStyle = g;
  x.fillRect(0, 0, S.w, S.h);
  vignette(S, 0.12);
}

/** Two rows of stitches following the bag's top edge, and the fold of the hem between them. */
function hemStitch(S: Stage, outline: readonly Pt[], tone: Rgb): void {
  const { x } = S;
  // the top edge as the bag's outline draws it: a smooth curve through its first five points
  const edge = outline.slice(0, 5);
  const along = (dy: number, inset: number) => {
    const pts = edge.map(([px, py], i): Pt => [px + (i === 0 ? inset : i === edge.length - 1 ? -inset : 0), py + dy]);
    x.beginPath();
    x.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const t = 0.35 / 3;
      x.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t, p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t, p2[0], p2[1]);
    }
    x.stroke();
  };
  x.save();
  x.strokeStyle = css(scaleRgb(tone, 0.7), 0.8);
  x.lineWidth = 1;
  x.setLineDash([3.2, 2.6]);
  along(9, 6);
  along(31, 5);
  x.setLineDash([]);
  x.strokeStyle = 'rgba(255,255,255,0.24)';
  x.lineWidth = 2;
  along(3, 6);
  x.strokeStyle = 'rgba(60,46,30,0.16)';
  along(38, 5);
  x.restore();
}

/** A t-shirt laid flat on a pale surface, in the design's ground colour, the design printed on its chest. */
function tshirtScene(aw: number, ah: number): Built {
  const s = 1.36;
  const ox = 800;
  const oy = 112;
  const P = (x: number, y: number): Pt => [ox + x * s, oy + y * s];
  const half: Pt[] = [
    [100, 2],
    [248, 50],
    [402, 212],
    [322, 300],
    [262, 258],
    [252, 480],
    [266, 716],
  ];
  const mirror = (p: Pt): Pt => [-p[0], p[1]];
  // the outline: back collar over the top, down the right side, along the hem, up the left
  const shirt = (x: Ctx) => {
    const m = (p: Pt) => P(p[0], p[1]);
    const [n, sh, o, i, ar, wst, e] = half.map(m);
    const [n2, sh2, o2, i2, ar2, wst2, e2] = half.map(mirror).map(m);
    x.moveTo(n2[0], n2[1]);
    x.quadraticCurveTo(P(0, -14)[0], P(0, -14)[1], n[0], n[1]);
    x.quadraticCurveTo(P(176, 16)[0], P(176, 16)[1], sh[0], sh[1]);
    x.quadraticCurveTo(P(334, 118)[0], P(334, 118)[1], o[0], o[1]);
    x.lineTo(i[0], i[1]);
    x.quadraticCurveTo(P(288, 270)[0], P(288, 270)[1], ar[0], ar[1]);
    x.quadraticCurveTo(P(248, 380)[0], P(248, 380)[1], wst[0], wst[1]);
    x.quadraticCurveTo(P(256, 600)[0], P(256, 600)[1], e[0], e[1]);
    x.quadraticCurveTo(P(0, 730)[0], P(0, 730)[1], e2[0], e2[1]);
    x.quadraticCurveTo(P(-256, 600)[0], P(-256, 600)[1], wst2[0], wst2[1]);
    x.quadraticCurveTo(P(-248, 380)[0], P(-248, 380)[1], ar2[0], ar2[1]);
    x.quadraticCurveTo(P(-288, 270)[0], P(-288, 270)[1], i2[0], i2[1]);
    x.lineTo(o2[0], o2[1]);
    x.quadraticCurveTo(P(-334, 118)[0], P(-334, 118)[1], sh2[0], sh2[1]);
    x.quadraticCurveTo(P(-176, 16)[0], P(-176, 16)[1], n2[0], n2[1]);
    x.closePath();
  };
  // the neck: the opening shows the inside of the back; the front's rib band sits below it
  const neckFront = (x: Ctx, depth: number, wdt: number) => {
    const a = P(-wdt, 2);
    const b = P(wdt, 2);
    x.moveTo(a[0], a[1]);
    x.bezierCurveTo(P(-wdt + 8, depth * 0.66)[0], P(-wdt + 8, depth * 0.66)[1], P(-wdt * 0.5, depth)[0], P(-wdt * 0.5, depth)[1], P(0, depth)[0], P(0, depth)[1]);
    x.bezierCurveTo(P(wdt * 0.5, depth)[0], P(wdt * 0.5, depth)[1], P(wdt - 8, depth * 0.66)[0], P(wdt - 8, depth * 0.66)[1], b[0], b[1]);
  };
  const opening = (x: Ctx) => {
    neckFront(x, 92, 100);
    x.quadraticCurveTo(P(0, 22)[0], P(0, 22)[1], P(-100, 2)[0], P(-100, 2)[1]);
    x.closePath();
  };
  const band = (x: Ctx) => {
    neckFront(x, 92, 100);
    const b = P(112, 6);
    x.lineTo(b[0], b[1]);
    const a = P(-112, 6);
    x.bezierCurveTo(P(102, 80)[0], P(102, 80)[1], P(58, 116)[0], P(58, 116)[1], P(0, 116)[0], P(0, 116)[1]);
    x.bezierCurveTo(P(-58, 116)[0], P(-58, 116)[1], P(-102, 80)[0], P(-102, 80)[1], a[0], a[1]);
    x.closePath();
  };
  const a = clamp(aw / ah, 0.6, 1.4);
  const maxW = 280 * s;
  const maxH = 330 * s;
  const pw = Math.min(maxW, maxH * a);
  const ph = pw / a;
  const top = oy + 158 * s;
  const quad: Quad = [[ox - pw / 2, top], [ox + pw / 2, top], [ox + pw / 2, top + ph], [ox - pw / 2, top + ph]];
  const sf = surfaceOn(quad, pw / ph, 'contain', aw, ah);
  // the wrinkles of a shirt smoothed flat by hand: soft curved ridges, lit on the side toward the window
  const height = creaseField([
    { a: P(-236, 300), c: P(-60, 352), b: P(140, 522), w: 17, d: 2.8 },
    { a: P(-200, 344), c: P(-40, 414), b: P(118, 566), w: 11, d: -1.3 },
    { a: P(240, 290), c: P(166, 420), b: P(204, 566), w: 15, d: 2.2 },
    { a: P(-222, 592), c: P(0, 568), b: P(212, 612), w: 17, d: 2.4 },
    { a: P(-170, 662), c: P(10, 690), b: P(190, 668), w: 11, d: -1.4 },
    { a: P(266, 252), c: P(318, 212), b: P(374, 188), w: 10, d: 2 },
    { a: P(-266, 252), c: P(-318, 214), b: P(-374, 190), w: 10, d: 2 },
    { a: P(-112, 168), c: P(-14, 282), b: P(112, 418), w: 19, d: 2.2 },
  ]);
  return {
    h: 1200,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      const fabric = S.ground;
      const L = luminance(fabric);
      const surface: Rgb = L > 0.7 ? [222, 219, 213] : [236, 234, 230];
      x.fillStyle = css(surface);
      x.fillRect(0, 0, S.w, S.h);
      overlay(S, greyCanvas(S.make, 256, cloudyValues(256, 4, 5, 51), 100, 156), 0.18, 'overlay', 3);
      overlay(S, grain(S.make, 128, 30, 52), 0.2, 'overlay');
      backdropLight(S, [380, 200]);
      castShadow(S, shirt, 26, 'rgba(46,38,30,0.2)', 8, 14);
      castShadow(S, shirt, 6, 'rgba(46,38,30,0.24)', 2, 3);
      x.fillStyle = css(fabric);
      x.beginPath();
      shirt(x);
      x.fill();
      // the inside of the back, through the neck: lit at the back collar, in the front's shadow lower down
      x.fillStyle = css(scaleRgb(fabric, 0.88));
      x.beginPath();
      opening(x);
      x.fill();
      x.save();
      x.beginPath();
      opening(x);
      x.clip();
      const og = x.createLinearGradient(0, P(0, 4)[1], 0, P(0, 92)[1]);
      og.addColorStop(0, grey(1));
      og.addColorStop(1, grey(0.74));
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = og;
      x.fillRect(P(-110, 0)[0], P(0, -10)[1], 220 * s, 110 * s);
      x.restore();
      innerShadow(S, opening, 8, 'rgba(0,0,0,0.22)', 0, 4);
      paintDesign(S, sf, { bend: bendBy(height, 8), bake: (t, w, h) => inkBake(S, t, w, h) });
      x.fillStyle = css(toward(fabric, -0.02));
      x.beginPath();
      band(x);
      x.fill();
      const area = bounds([P(-410, -20), P(410, 740)]);
      const light = clothLight(S, area, height, { relief: 1.25, ao: 0.02, sheen: L < 0.15 ? 1.2 : 0.8 });
      x.save();
      x.beginPath();
      shirt(x);
      x.clip();
      overlay(S, grain(S.make, 96, 26, 53, 1), L < 0.15 ? 0.3 : 0.18, 'overlay');
      x.restore();
      clothShade(S, shirt, area, light);
      falloffShape(S, shirt, P(-400, 0), P(400, 740), 0, 0.08);
      innerShadow(S, shirt, 16, L < 0.15 ? 'rgba(0,0,0,0.45)' : 'rgba(40,30,20,0.18)');
      // the rib band's edge, the seams where the sleeves are set in, the hems' stitching
      const seam = L < 0.15 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.13)';
      const lit2 = L < 0.15 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.35)';
      x.save();
      x.lineWidth = 1.3;
      x.strokeStyle = seam;
      x.beginPath();
      band(x);
      x.stroke();
      for (const sgn of [1, -1]) {
        x.beginPath();
        const a0 = P(248 * sgn, 50);
        x.moveTo(a0[0], a0[1]);
        x.bezierCurveTo(P(230 * sgn, 120)[0], P(230 * sgn, 120)[1], P(236 * sgn, 210)[0], P(236 * sgn, 210)[1], P(262 * sgn, 258)[0], P(262 * sgn, 258)[1]);
        x.strokeStyle = seam;
        x.stroke();
        x.translate(1.2, 1.2);
        x.strokeStyle = lit2;
        x.stroke();
        x.translate(-1.2, -1.2);
      }
      x.setLineDash([3, 2.4]);
      x.strokeStyle = seam;
      x.lineWidth = 1;
      for (const off of [20, 26]) {
        x.beginPath();
        const e = P(-262, 716 - off);
        x.moveTo(e[0], e[1]);
        x.quadraticCurveTo(P(0, 730 - off)[0], P(0, 730 - off)[1], P(262, 716 - off)[0], P(262, 716 - off)[1]);
        x.stroke();
      }
      for (const sgn of [1, -1]) {
        for (const off of [16, 21]) {
          const o = P(402 * sgn, 212);
          const i = P(322 * sgn, 300);
          const nx = (i[1] - o[1]) * sgn;
          const ny = -(i[0] - o[0]) * sgn;
          const l = Math.hypot(nx, ny);
          const k = (off * s) / l;
          x.beginPath();
          x.moveTo(o[0] - nx * k, o[1] - ny * k);
          x.lineTo(i[0] - nx * k, i[1] - ny * k);
          x.stroke();
        }
      }
      x.restore();
    },
  };
}

/** Card stock, baked in: an even fine tooth (a card is too small and stiff to wave). */
function cardBake(S: Stage, x: Ctx, w: number, h: number): void {
  const p = x.createPattern(grain(S.make, 128, 30, 83, 1), 'repeat');
  if (p) {
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.2;
    x.fillStyle = p;
    const k = Math.max(1, w / 1000);
    x.scale(k, k);
    x.fillRect(0, 0, w / k, h / k);
    x.restore();
  }
}

/** A small fanned stack of business cards on a desk; the top card shows the design, the others their backs. */
function cardsScene(aw: number, ah: number): Built {
  const portrait = aw / ah < 1;
  const CW = portrait ? 55 : 85;
  const CH = portrait ? 85 : 55;
  const t = 0.45;
  const n = 4;
  const pivot: Pt = [-CW / 2 + 8, -CH / 2 + 8];
  const angles = Array.from({ length: n }, (_, i) => rad(-6 + (n - 1 - i) * 9));
  // each card: its own x across it, its own y up it (away from us), lifted by the cards beneath
  const cardAt = (i: number) => {
    const c = Math.cos(angles[i]);
    const sn = Math.sin(angles[i]);
    return (u: number, v: number, lift: number): V3 => {
      const du = u - pivot[0];
      const dv = v - pivot[1];
      const X = pivot[0] + du * c - dv * sn;
      const Y = pivot[1] + du * sn + dv * c;
      return [X, i * t + lift, -Y];
    };
  };
  const cards = angles.map((_, i) => {
    const f = cardAt(i);
    const top3: V3[] = [f(-CW / 2, CH / 2, t), f(CW / 2, CH / 2, t), f(CW / 2, -CH / 2, t), f(-CW / 2, -CH / 2, t)];
    const bottom3: V3[] = [f(-CW / 2, CH / 2, 0), f(CW / 2, CH / 2, 0), f(CW / 2, -CH / 2, 0), f(-CW / 2, -CH / 2, 0)];
    return { top3, bottom3 };
  });
  const all = cards.flatMap((c) => c.top3);
  const centre = mul3(all.reduce((s, p) => add3(s, p), [0, 0, 0] as V3), 1 / all.length);
  const cam = framed(orbit(centre, rad(-8), rad(56), 480), centre, all, { x: 360, y: 170, w: 880, h: 760 });
  const topCard = cards[n - 1].top3.map(cam.p);
  const quad: Quad = [topCard[0], topCard[1], topCard[2], topCard[3]];
  const sf = surfaceOn(quad, CW / CH, 'contain', aw, ah);
  const light = unit3([-0.5, 1, 0.45]);
  const deskW = floorUnder(cam, BASE, 1100) ?? [[-900, 0, -900], [900, 0, -900], [900, 0, 240], [-900, 0, 240]];
  const desk: Quad = [cam.p(deskW[0]), cam.p(deskW[1]), cam.p(deskW[2]), cam.p(deskW[3])];
  return {
    h: 1100,
    surfaces: [sf],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      const L = luminance(S.ground);
      const deskTone: Rgb = L > 0.55 ? [196, 191, 183] : [226, 222, 215];
      // a honed stone desk: a quiet mottle at two scales and a fine tooth, at the density it is seen at
      const per = clamp(5 * S.k, 2, 10);
      const sw = clamp(Math.round((deskW[1][0] - deskW[0][0]) * per), 256, 4096);
      const sh = clamp(Math.round((deskW[2][2] - deskW[1][2]) * per), 256, 4096);
      const stone = blank(S.make, sw, sh);
      stone.x.fillStyle = css(deskTone);
      stone.x.fillRect(0, 0, sw, sh);
      const mottle = stone.x.createPattern(greyCanvas(S.make, 256, cloudyValues(256, 4, 6, 71), 100, 156), 'repeat');
      if (mottle) {
        stone.x.globalCompositeOperation = 'overlay';
        stone.x.globalAlpha = 0.16;
        stone.x.fillStyle = mottle;
        stone.x.scale(3, 3);
        stone.x.fillRect(0, 0, sw / 3, sh / 3);
        stone.x.setTransform(1, 0, 0, 1, 0, 0);
      }
      const fine = stone.x.createPattern(grain(S.make, 128, 36, 72), 'repeat');
      if (fine) {
        stone.x.globalAlpha = 0.22;
        stone.x.fillStyle = fine;
        stone.x.fillRect(0, 0, sw, sh);
      }
      drawToQuad(x, stone.c, sw, sh, desk, { grid: 28 });
      backdropLight(S, [340, 160]);
      const edgeTone = L > 0.85 ? ([222, 220, 214] as Rgb) : scaleRgb(S.ground, 0.85);
      cards.forEach((card, i) => {
        const below = card.bottom3.map(cam.p);
        if (i === 0) {
          castShadow(S, below, 20, 'rgba(40,32,24,0.22)', 6, 9);
          castShadow(S, below, 4, 'rgba(40,32,24,0.32)', 1, 2);
        } else castShadow(S, below, 7, 'rgba(40,32,24,0.22)', 3, 5);
        litBand(S, cam, card.top3, card.bottom3, light, { base: edgeTone, ambient: 0.7, diffuse: 0.35, spec: 0.05, shine: 8 });
        const face = card.top3.map(cam.p);
        if (i === n - 1) {
          x.fillStyle = css(S.ground);
          trace(x, face);
          x.fill();
          paintDesign(S, sf, { bake: (tx, w, h) => cardBake(S, tx, w, h) });
        } else {
          x.fillStyle = css(S.ground);
          trace(x, face);
          x.fill();
          x.save();
          trace(x, face);
          x.clip();
          overlay(S, grain(S.make, 96, 34, 84 + i, 2), 0.22, 'overlay', 1, bounds(face));
          x.restore();
        }
        falloff(S, face, face[0], face[2], 0, 0.1);
        rim(S, face, 0.9, 0.3);
      });
    },
  };
}

/** An aluminium can on a studio floor, the design wrapped round its front. */
function canScene(aw: number, ah: number): Built {
  const cx = 800;
  const R = 226;
  const tilt = 0.13;
  const rimR = R * 0.868;
  const lidR = R * 0.8;
  const yRim = 178;
  const yNeck = yRim + 22;
  const yWallTop = yNeck + 96;
  const yWallBottom = yWallTop + 680;
  const yBase = yWallBottom + 58;
  const baseR = R * 0.78;
  const hgt = yWallBottom - yWallTop;
  const a = clamp(aw / ah, 0.4, 1.2);
  const arc = clamp((a * hgt) / R, Math.PI * 0.55, Math.PI * 0.92);
  const cyl = { cx, top: yWallTop, bottom: yWallBottom, radius: R, arc, tilt };
  const src = fitRect(aw, ah, (R * arc) / hgt, 'contain');
  const ry = (r: number) => r * tilt;
  return {
    h: 1200,
    surfaces: [{ cyl, fit: 'contain', src }],
    ink: 'dark',
    draw(S) {
      const { x } = S;
      backdrop(S, [238, 237, 234], [214, 212, 207], { horizon: 0.66, pool: [700, 420, 820] });
      // the shadow it stands in, and the longer one the light throws to the right
      x.save();
      const fy = yBase + ry(baseR);
      castShadow(S, (c) => c.ellipse(cx + 110, fy + 6, R * 1.25, ry(R) * 1.7, 0, 0, TAU), 40, 'rgba(46,38,30,0.2)');
      castShadow(S, (c) => c.ellipse(cx + 8, fy - 2, R * 0.98, ry(R) * 1.05, 0, 0, TAU), 10, 'rgba(36,30,24,0.42)');
      x.restore();
      // the body, wall to base: aluminium where it is bare, the ground colour where it is printed
      const band = (y0: number, r0: number, y1: number, r1: number) => {
        x.beginPath();
        x.ellipse(cx, y0, r0, ry(r0), 0, 0, Math.PI);
        x.lineTo(cx - r1, y1);
        x.ellipse(cx, y1, r1, ry(r1), 0, Math.PI, 0, true);
        x.closePath();
      };
      const metal = (r: number, dark = 0) => {
        const g = x.createLinearGradient(cx - r, 0, cx + r, 0);
        const st: [number, number][] = [
          [0, 0.42],
          [0.06, 0.62],
          [0.16, 0.95],
          [0.24, 0.78],
          [0.42, 0.62],
          [0.58, 0.82],
          [0.7, 0.58],
          [0.84, 0.42],
          [0.93, 0.7],
          [1, 0.5],
        ];
        for (const [t, v] of st) g.addColorStop(t, grey(v * (1 - dark) * 0.92 + 0.04));
        return g;
      };
      // the foot: a short taper in to the standing ring
      x.fillStyle = metal(R, 0.08);
      band(yWallBottom - 2, R, yBase, baseR);
      x.fill();
      // the printed wall, the design over it, the metal's light over both
      x.fillStyle = css(S.ground);
      band(yWallTop - 1, R, yWallBottom, R);
      x.fill();
      if (S.art) {
        const tex = designTexture(S, { cyl, fit: 'contain', src }, R * 2, (t, w, h) => inkBake(S, t, w, h));
        drawToCylinder(x, tex.c, tex.w, tex.h, cyl, { tilt, shade: 0 });
      }
      // the neck, printed too, tapering in to the rim
      x.fillStyle = css(S.ground);
      x.beginPath();
      x.ellipse(cx, yNeck, rimR, ry(rimR), 0, 0, Math.PI);
      x.bezierCurveTo(cx - rimR - 4, yNeck + 40, cx - R, yWallTop - 40, cx - R, yWallTop);
      x.ellipse(cx, yWallTop, R, ry(R), 0, Math.PI, 0, true);
      x.bezierCurveTo(cx + R, yWallTop - 40, cx + rimR + 4, yNeck + 40, cx + rimR, yNeck);
      x.closePath();
      x.fill();
      x.save();
      x.beginPath();
      x.ellipse(cx, yNeck, rimR, ry(rimR), 0, 0, Math.PI);
      x.lineTo(cx - R - 2, yWallTop);
      x.lineTo(cx - R - 2, yWallBottom);
      x.ellipse(cx, yWallBottom, R + 2, ry(R + 2), 0, Math.PI, 0, true);
      x.lineTo(cx + R + 2, yWallTop);
      x.closePath();
      x.clip();
      canLight(S, cx, R, yNeck - 30, yWallBottom + ry(R) + 4);
      // the shoulder turns up toward the light: a soft bright band across the neck
      const sh = x.createLinearGradient(0, yNeck, 0, yWallTop + 10);
      sh.addColorStop(0, 'rgba(255,255,255,0.0)');
      sh.addColorStop(0.35, 'rgba(255,255,255,0.22)');
      sh.addColorStop(0.75, 'rgba(0,0,0,0.12)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = sh;
      x.fillRect(cx - R - 4, yNeck - 10, 2 * R + 8, yWallTop - yNeck + 20);
      x.restore();
      // the rim: a rolled lip of bright metal, and the lid sunk inside it
      x.fillStyle = metal(rimR);
      band(yRim, rimR, yNeck, rimR);
      x.fill();
      x.fillStyle = 'rgb(186,188,190)';
      x.beginPath();
      x.ellipse(cx, yRim, rimR, ry(rimR), 0, 0, TAU);
      x.fill();
      const lg = x.createLinearGradient(cx - lidR, yRim - ry(lidR), cx + lidR, yRim + ry(lidR));
      lg.addColorStop(0, 'rgb(150,152,155)');
      lg.addColorStop(0.5, 'rgb(196,198,200)');
      lg.addColorStop(1, 'rgb(132,134,137)');
      x.fillStyle = lg;
      x.beginPath();
      x.ellipse(cx, yRim + 2.5, lidR, ry(lidR), 0, 0, TAU);
      x.fill();
      x.strokeStyle = 'rgba(70,72,76,0.5)';
      x.lineWidth = 1.2;
      x.beginPath();
      x.ellipse(cx, yRim + 3, lidR * 0.82, ry(lidR * 0.82), 0, 0, TAU);
      x.stroke();
      // the tab, lying flat on the lid, seen nearly edge on
      x.fillStyle = 'rgb(170,172,176)';
      x.strokeStyle = 'rgba(60,62,66,0.6)';
      x.beginPath();
      x.ellipse(cx + 18, yRim + 4, 64, ry(64) * 0.9, 0, 0, TAU);
      x.fill();
      x.stroke();
      x.fillStyle = 'rgb(120,122,126)';
      x.beginPath();
      x.ellipse(cx + 34, yRim + 4, 24, ry(24) * 0.8, 0, 0, TAU);
      x.fill();
      x.fillStyle = 'rgb(206,208,210)';
      x.beginPath();
      x.ellipse(cx - 18, yRim + 3.5, 6, 2.2, 0, 0, TAU);
      x.fill();
      // the rim's front catches the light: a hard bright line, strongest at the left of centre
      const hl = x.createLinearGradient(cx - rimR, 0, cx + rimR, 0);
      hl.addColorStop(0, 'rgba(255,255,255,0)');
      hl.addColorStop(0.22, 'rgba(255,255,255,0.95)');
      hl.addColorStop(0.42, 'rgba(255,255,255,0.55)');
      hl.addColorStop(0.7, 'rgba(255,255,255,0.15)');
      hl.addColorStop(0.9, 'rgba(255,255,255,0.6)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      x.strokeStyle = hl;
      x.lineWidth = 2.6;
      x.beginPath();
      x.ellipse(cx, yRim + 1, rimR - 2, ry(rimR - 2), 0, 0.02, Math.PI - 0.02);
      x.stroke();
      x.lineWidth = 1.2;
      x.strokeStyle = 'rgba(255,255,255,0.5)';
      x.beginPath();
      x.ellipse(cx, yRim - 1, rimR - 3, ry(rimR - 3), 0, Math.PI + 0.3, TAU - 0.3);
      x.stroke();
    },
  };
}

/** Light on a can's printed metal: shade turning away at the sides, bright vertical streaks where it reflects the light. */
function canLight(S: Stage, cx: number, R: number, y0: number, y1: number): void {
  const { x } = S;
  const mul = x.createLinearGradient(cx - R, 0, cx + R, 0);
  const scr = x.createLinearGradient(cx - R, 0, cx + R, 0);
  for (let i = 0; i <= 48; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / 48;
    const t = (1 + Math.sin(a)) / 2;
    const diffuse = 0.4 + 0.6 * Math.max(0, Math.cos(a + 0.55));
    // a dark band of reflected room near each side, then the thin bright edge of the silhouette
    const room = 1 - 0.35 * Math.exp(-(((a - 0.95) / 0.22) ** 2)) - 0.3 * Math.exp(-(((a + 1.2) / 0.18) ** 2));
    mul.addColorStop(t, grey(diffuse * room));
    const streak = 0.5 * Math.exp(-(((a + 0.62) / 0.09) ** 2)) + 0.28 * Math.exp(-(((a + 0.5) / 0.3) ** 2)) + 0.22 * Math.exp(-(((a - 1.25) / 0.08) ** 2)) + 0.1 * Math.exp(-(((a - 0.3) / 0.25) ** 2));
    scr.addColorStop(t, `rgba(255,255,255,${clamp(streak, 0, 1).toFixed(3)})`);
  }
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = mul;
  x.fillRect(cx - R - 4, y0, 2 * R + 8, y1 - y0);
  x.globalCompositeOperation = 'screen';
  x.fillStyle = scr;
  x.fillRect(cx - R - 4, y0, 2 * R + 8, y1 - y0);
  x.restore();
}

const SCENES: Record<MockupId, Scene> = {
  phone: phoneScene,
  laptop: laptopScene,
  tablet: tabletScene,
  'poster-wall': posterScene,
  billboard: billboardScene,
  'shop-sign': signScene,
  box: boxScene,
  tote: toteScene,
  tshirt: tshirtScene,
  'business-cards': cardsScene,
  can: canScene,
};
