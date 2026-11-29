// lib/ux-v0/design/references.ts — inspiration the person brings: what they like about it, translated, never copied.
//
// A reference is one of the project's pictures that the person marks as inspiration, with what they like about it —
// its colour, its type, its composition, its texture, its mood, its light, its density, its shapes or its imagery —
// in their words, and what they do not want from it. SocriaUX measures each one in code: its palette (the colours
// that cover most of it, by share), whether it is light or dark in key, how strong its contrast is, how saturated it
// is, and a fingerprint of its structure (a difference hash of the picture, 64 bits). The designer is shown the
// pictures and told the qualities the person named, with the measurements — and that a reference is translated into
// original work: its qualities carried over, never its layout, imagery, marks or words.
//
// The fingerprint keeps that honest after the fact: each artboard made is fingerprinted the same way, and one whose
// structure is very close to a reference's (most of its 64 bits the same) is said to the person as too close to be
// its own — with an offer to have it reworked.

export type Quality = 'colour' | 'type' | 'composition' | 'texture' | 'mood' | 'light' | 'density' | 'shapes' | 'imagery';
export const QUALITIES: readonly { id: Quality; name: string }[] = [
  { id: 'colour', name: 'Colour' },
  { id: 'type', name: 'Type' },
  { id: 'composition', name: 'Composition' },
  { id: 'texture', name: 'Texture' },
  { id: 'mood', name: 'Mood' },
  { id: 'light', name: 'Light' },
  { id: 'density', name: 'Density' },
  { id: 'shapes', name: 'Shapes' },
  { id: 'imagery', name: 'Imagery' },
];

export interface Measured {
  /** the colours covering most of it, largest share first, with their share (0–1) */
  palette: { hex: string; share: number }[];
  key: 'light' | 'mid' | 'dark';
  /** spread between its darkest and lightest tenth (0–1) */
  contrast: number;
  /** mean chroma (0–1) */
  saturation: number;
  /** 64-bit difference hash of its structure, as 16 hex digits */
  hash: string;
}

export interface ReferenceNote {
  asset: string;
  likes: Quality[];
  /** what they like about it, in their words */
  words: string;
  /** what they do not want from it */
  avoid: string;
  measured?: Measured;
}

const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** A picture's pixels (RGBA, row by row) measured: palette, key, contrast, saturation and its structure's hash. */
export function measurePixels(data: Uint8ClampedArray | Uint8Array, w: number, h: number): Measured {
  // sample at most ~4,000 pixels evenly
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 4000)));
  const px: [number, number, number][] = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 4;
    if ((data[i + 3] ?? 255) < 16) continue;
    px.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (!px.length) px.push([255, 255, 255]);
  // k-means, five clusters, seeded across the luminance range so the result is the same every time
  const sorted = [...px].sort((a, b) => lum(...a) - lum(...b));
  let centres = [0.05, 0.27, 0.5, 0.73, 0.95].map((q) => [...sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]] as [number, number, number]);
  let counts = new Array(centres.length).fill(0);
  for (let it = 0; it < 8; it++) {
    const sums = centres.map(() => [0, 0, 0]);
    counts = new Array(centres.length).fill(0);
    for (const p of px) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < centres.length; c++) {
        const d = (p[0] - centres[c][0]) ** 2 + (p[1] - centres[c][1]) ** 2 + (p[2] - centres[c][2]) ** 2;
        if (d < bd) (bd = d), (best = c);
      }
      sums[best][0] += p[0];
      sums[best][1] += p[1];
      sums[best][2] += p[2];
      counts[best]++;
    }
    centres = centres.map((c, i) => (counts[i] ? [sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]] : c)) as [number, number, number][];
  }
  // near-identical clusters merged
  const merged: { c: [number, number, number]; n: number }[] = [];
  centres.forEach((c, i) => {
    if (!counts[i]) return;
    const same = merged.find((m) => Math.hypot(m.c[0] - c[0], m.c[1] - c[1], m.c[2] - c[2]) < 18);
    if (same) same.n += counts[i];
    else merged.push({ c, n: counts[i] });
  });
  const total = merged.reduce((s, m) => s + m.n, 0) || 1;
  const palette = merged.sort((a, b) => b.n - a.n).map((m) => ({ hex: hex(...m.c), share: Math.round((m.n / total) * 100) / 100 }));
  const ls = px.map((p) => lum(...p)).sort((a, b) => a - b);
  const mean = ls.reduce((s, v) => s + v, 0) / ls.length;
  const contrast = Math.round((ls[Math.floor(ls.length * 0.9)] - ls[Math.floor(ls.length * 0.1)]) * 100) / 100;
  const sat = px.reduce((s, p) => s + (Math.max(...p) - Math.min(...p)) / 255, 0) / px.length;
  return { palette, key: mean > 0.62 ? 'light' : mean < 0.38 ? 'dark' : 'mid', contrast, saturation: Math.round(sat * 100) / 100, hash: dHash(data, w, h) };
}

/** The difference hash: the picture shrunk to 9 × 8 in grey, each bit whether a cell is brighter than its right neighbour. */
export function dHash(data: Uint8ClampedArray | Uint8Array, w: number, h: number): string {
  const cells: number[] = [];
  for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 9; gx++) {
    const x0 = Math.floor((gx * w) / 9);
    const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / 9));
    const y0 = Math.floor((gy * h) / 8);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / 8));
    let s = 0;
    let n = 0;
    const sx = Math.max(1, Math.floor((x1 - x0) / 6));
    const sy = Math.max(1, Math.floor((y1 - y0) / 6));
    for (let y = y0; y < y1; y += sy) for (let x = x0; x < x1; x += sx) {
      const i = (y * w + x) * 4;
      s += lum(data[i], data[i + 1], data[i + 2]);
      n++;
    }
    cells.push(n ? s / n : 0);
  }
  let bits = '';
  for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 8; gx++) bits += cells[gy * 9 + gx] > cells[gy * 9 + gx + 1] ? '1' : '0';
  let out = '';
  for (let i = 0; i < 64; i += 4) out += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return out;
}

export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) (d += x & 1), (x >>= 1);
  }
  return d + Math.abs(a.length - b.length) * 4;
}

/** A design too close in structure to a reference: at most 10 of the 64 bits differ (and neither is a flat field). */
export const tooClose = (art: string, ref: string): boolean => /[1-9a-f]/.test(art) && /[1-9a-f]/.test(ref) && hamming(art, ref) <= 10;

/** The references, as the designer is told of them (see the head). */
export function referenceLines(notes: readonly ReferenceNote[], names: Readonly<Record<string, string>>): string[] {
  return notes
    .filter((n) => n.likes.length || n.words.trim())
    .slice(0, 6)
    .map((n) => {
      const m = n.measured;
      const name = names[n.asset] ?? n.asset;
      const likes = n.likes.map((q) => QUALITIES.find((x) => x.id === q)?.name.toLowerCase() ?? q);
      return [
        `asset:${n.asset} (${name}): they like its ${likes.length ? likes.join(', ') : 'qualities in their words'}`,
        n.words.trim() ? `in their words: “${n.words.trim().slice(0, 240)}”` : '',
        n.avoid.trim() ? `not wanted from it: “${n.avoid.trim().slice(0, 160)}”` : '',
        m ? `measured: ${m.key} in key, ${m.contrast >= 0.6 ? 'strong' : m.contrast >= 0.3 ? 'moderate' : 'soft'} contrast, ${m.saturation >= 0.45 ? 'saturated' : m.saturation >= 0.2 ? 'moderate' : 'muted'} colour; its colours by share ${m.palette.slice(0, 5).map((p) => `${p.hex} ${Math.round(p.share * 100)}%`).join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('; ');
    });
}

export function normalizeNotes(v: unknown): ReferenceNote[] {
  return (Array.isArray(v) ? v : [])
    .map((x): ReferenceNote | null => {
      const r = x && typeof x === 'object' ? (x as Record<string, any>) : null;
      if (!r || typeof r.asset !== 'string' || !/^[\w-]{1,40}$/.test(r.asset)) return null;
      const m = r.measured && typeof r.measured === 'object' ? r.measured : null;
      return {
        asset: r.asset,
        likes: (Array.isArray(r.likes) ? r.likes : []).filter((q: unknown): q is Quality => QUALITIES.some((x) => x.id === q)).slice(0, 9),
        words: String(r.words ?? '').slice(0, 400),
        avoid: String(r.avoid ?? '').slice(0, 300),
        ...(m && typeof m.hash === 'string' && /^[0-9a-f]{16}$/.test(m.hash)
          ? {
              measured: {
                palette: (Array.isArray(m.palette) ? m.palette : []).filter((p: any) => /^#[0-9a-f]{6}$/.test(String(p?.hex))).slice(0, 6).map((p: any) => ({ hex: String(p.hex), share: Math.max(0, Math.min(1, Number(p.share) || 0)) })),
                key: m.key === 'light' || m.key === 'dark' ? m.key : 'mid',
                contrast: Math.max(0, Math.min(1, Number(m.contrast) || 0)),
                saturation: Math.max(0, Math.min(1, Number(m.saturation) || 0)),
                hash: m.hash,
              },
            }
          : {}),
      };
    })
    .filter((n): n is ReferenceNote => !!n)
    .slice(0, 12);
}
