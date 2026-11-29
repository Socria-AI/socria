// lib/ux-v0/design/batch.ts — one piece made into many formats at once, each composed for its own shape.
//
// A campaign is rarely one size: a post, a story, a banner, a poster, a slide. Making them all from one approved piece
// is asked of the designer as ONE request (so they are composed together and agree), routed as the coordinated work it
// is (lib/ux-v0/design/routing.ts: four or more formats at once is the deep tier's work). What comes back is then
// checked against the source, measured, for the one way batch production goes wrong: a format that is only the source
// scaled to a new size — the same arrangement stretched or shrunk, its words in the same relative places — when a
// wide banner and a tall story each need their own composition. Such a format is named to the person with an offer to
// recompose it; formats close to the source's own shape are expected to look alike and are not judged.

import { FORMATS, formatOf } from './formats';
import type { DesignArtboard } from './doc';
import type { TextBox } from './contrast';

/** Sets of formats asked for together (the person can still pick any formats one by one). */
export const FORMAT_SETS: readonly { id: string; name: string; note: string; formats: string[] }[] = [
  { id: 'social', name: 'Social set', note: 'feed post, portrait post, story, LinkedIn and X', formats: ['instagram-square', 'instagram-portrait', 'story', 'linkedin', 'x-post'] },
  { id: 'launch', name: 'Launch set', note: 'story, link preview, web banner, LinkedIn banner and a slide', formats: ['story', 'open-graph', 'banner-wide', 'linkedin-banner', 'presentation'] },
  { id: 'print', name: 'Print set', note: 'A3 and A4 posters, a flyer and a business card', formats: ['a3', 'a4', 'letter', 'business-card'] },
  { id: 'ads', name: 'Display ads', note: 'leaderboard, medium rectangle and wide banner', formats: ['leaderboard', 'rectangle-ad', 'banner-wide'] },
];

/** The formats of a set that exist (and are not the source's own). */
export const setFormats = (setId: string, except?: string): string[] => (FORMAT_SETS.find((x) => x.id === setId)?.formats ?? []).filter((id) => id !== except && FORMATS.some((f) => f.id === id));

/** The request for a batch: one group of new artboards, each recomposed for its shape, agreeing with each other. */
export function batchWords(a: Pick<DesignArtboard, 'name'>, formats: readonly string[]): string {
  const list = formats.map((id) => formatOf(id)).filter(Boolean).map((f) => `${f!.label} (format="${f!.id}", ${f!.width} × ${f!.height})`);
  return [
    `Make “${a.name}” in ${list.length} formats at once: ${list.join('; ')}.`,
    'One new artboard each, in one group beside it. Keep its idea, its words, its palette and its faces exactly; compose each for its own shape — what leads in a tall story is not what leads in a wide banner — so none is the original scaled to a new size. They are one campaign: let them agree with each other.',
  ].join(' ');
}

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();

export interface ScaledRead {
  /** the adaptation is the source scaled: the same arrangement at a new size */
  scaled: boolean;
  /** words found in both, and of those, how many sit in the same relative place at the same relative size */
  matched: number;
  same: number;
  /** how different the two shapes are (1 = the same aspect) */
  aspect: number;
}

/**
 * Whether `dst` is `src` scaled (see the head of this file). Their words are matched by what they say; then each
 * matched word's box is read as a share of the box that holds all of them (the composition), in each artboard — so a
 * copy stretched to the new shape, one shrunk to fit inside it (letterboxed), or one moved down the page with its type
 * scaled are all read as what they are: the same arrangement, at a new size. A format composed for its shape puts its
 * words in other places relative to each other, and is not. Formats whose shapes are within 15% of each other are
 * never judged; three words found in both are needed to judge at all.
 */
export function scaledCopy(src: { w: number; h: number; texts: readonly TextBox[] }, dst: { w: number; h: number; texts: readonly TextBox[] }): ScaledRead {
  const ra = src.w / src.h;
  const rb = dst.w / dst.h;
  const aspect = Math.max(ra, rb) / Math.min(ra, rb);
  const pool = new Map<string, TextBox[]>();
  for (const t of src.texts) if (norm(t.text).length >= 2) pool.set(norm(t.text), [...(pool.get(norm(t.text)) ?? []), t]);
  const pairs: [TextBox, TextBox][] = [];
  for (const t of dst.texts) {
    const hit = pool.get(norm(t.text))?.shift();
    if (hit) pairs.push([hit, t]);
  }
  const frame = (bs: TextBox[]) => {
    const x0 = Math.min(...bs.map((b) => b.x));
    const y0 = Math.min(...bs.map((b) => b.y));
    return { x0, y0, w: Math.max(1, Math.max(...bs.map((b) => b.x + b.w)) - x0), h: Math.max(1, Math.max(...bs.map((b) => b.y + b.h)) - y0) };
  };
  let same = 0;
  if (pairs.length >= 3) {
    const fa = frame(pairs.map((p) => p[0]));
    const fb = frame(pairs.map((p) => p[1]));
    const rel = (b: TextBox, f: ReturnType<typeof frame>) => ({ cx: (b.x + b.w / 2 - f.x0) / f.w, cy: (b.y + b.h / 2 - f.y0) / f.h, w: b.w / f.w, h: b.h / f.h });
    for (const [a, b] of pairs) {
      const p = rel(a, fa);
      const q = rel(b, fb);
      if (Math.abs(p.cx - q.cx) < 0.06 && Math.abs(p.cy - q.cy) < 0.06 && Math.abs(p.w - q.w) < 0.08 && Math.abs(p.h - q.h) < 0.08) same++;
    }
  }
  const matched = pairs.length;
  const scaled = aspect >= 1.15 && matched >= 3 && same / matched >= 0.75;
  return { scaled, matched, same, aspect: Math.round(aspect * 100) / 100 };
}

/** What the person is told of a scaled format, with the request that would recompose it. */
export function scaledSaid(name: string, sourceName: string, r: ScaledRead): { text: string; ask: string } {
  return {
    text: `“${name}” is “${sourceName}” scaled: ${r.same} of the ${r.matched} words found in both keep the same places relative to each other, though the shapes differ (${r.aspect}×).`,
    ask: `“${name}” is only “${sourceName}” scaled to a new shape. Recompose it for its own format — a new arrangement of the same idea, words, palette and faces — and change nothing else.`,
  };
}
