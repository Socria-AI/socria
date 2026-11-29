// lib/ux-v0/knowledge/store.ts — the design knowledge, loaded once on the server and indexed for retrieval.
//
// Read by the server only (the design route, the creative director's routes, the benchmark): the browser never
// receives the library, only the few records retrieved for a request, already written into the model's message.
//
// THE INDEX. Each record becomes a bag of words drawn from the fields that say what it is about — its title or name
// and tags weigh most, then its principle, context and uses — scored with BM25 against the words of a request. Words
// people use about a problem ("boxy", "basic", "looks like AI") are in the records' own tags, so a plain complaint
// finds the knowledge about its likely causes. Each record also carries facets (its domain; a precedent's collection,
// kind, region, century, maker and density; a face's tradition) that retrieval spreads across, so the few chosen are
// not all alike.
//
// Records that fail validation are left out and counted (problems()), never trusted. A face's source record (its
// designers, axes, scripts, licence) is joined to the reading of it by name; a face of the font library with no
// reading yet is still known from the library's own entry.

import { GRAPHIC_FONTS, type FontEntry } from '../fonts';
import { FILES, FONT_RENDERS, FONT_SOURCES, MANIFEST, PRECEDENTS } from './data/index';
import { recordProblems, type AnyRecord, type Comparison, type HistoryEntry, type Heuristic, type MediumProfile, type Precedent, type Typeface } from './schema';

// ── words ──

const STOP = new Set('a an and are as at be but by for from has have in into is it its of on or that the their this to was were with without not no can may when where which who how what why than then them they these those it’s it\'s you your our we us i me my very more most less much many such so too also just only one two three'.split(' '));
/** A word reduced to a common stem, so "grids", "gridded" and "grid" meet. */
export function stem(w: string): string {
  if (w.length <= 3) return w;
  let s = w;
  // plurals: "boxes" and "box", "classes" and "class", "rules" and "rule", "stories" and "story"
  if (s.length > 4 && s.endsWith('ies')) s = `${s.slice(0, -3)}y`;
  else if (/(?:ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith('s') && !/(?:ss|us|is)$/.test(s)) s = s.slice(0, -1);
  // endings of verbs and nouns made from them: "underdeveloped" and "underdevelopment" meet
  const end = /(?:ments|ment|ingly|edly|ing|ed|ly)$/.exec(s);
  if (end && s.length - end[0].length >= 4) s = s.slice(0, -end[0].length);
  // a final e ("texture", "textures"), a doubled final consonant ("gridded", "grid")
  if (s.length > 4 && s.endsWith('e')) s = s.slice(0, -1);
  return s.replace(/([^aeiou])\1$/, '$1');
}
// comparatives people use when asking for change ("louder", "heavier") find what is written in the plain form
const COMPARATIVE: Record<string, string> = Object.fromEntries(
  'loud bold dark light quiet soft warm cool rich strange old new big small wide narrow bright sharp clean calm hard strong thin thick fine rough deep plain dense sparse tight loose slow fast high low tall short weird odd crisp fresh raw bleak lean vast'
    .split(' ')
    .flatMap((w) => {
      const double = /[^aeiou][aeiou][bdgmnpt]$/.test(w) ? w + w.slice(-1) : w;
      const base = w.endsWith('e') ? w.slice(0, -1) : double;
      return [[`${base}er`, w], [`${base}est`, w]];
    })
    .concat([['heavier', 'heavy'], ['heaviest', 'heavy'], ['busier', 'busy'], ['noisier', 'noisy'], ['simpler', 'simple'], ['simplest', 'simple'], ['gentler', 'gentle'], ['subtler', 'subtle'], ['earthier', 'earthy'], ['moodier', 'moody'], ['grittier', 'gritty'], ['livelier', 'lively'], ['friendlier', 'friendly'], ['warmer', 'warm']])
);
/** The words of a text, stemmed, without the commonest ones; and the pairs of neighbouring words. */
export function terms(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[’']/g, '')
    // one spelling for words people write both ways, so "color" finds what is written as "colour"
    .replace(/\bcolor/g, 'colour')
    .replace(/\bgray/g, 'grey')
    .replace(/\bcenter/g, 'centre')
    .replace(/\b(optimi|organi|emphasi|harmoni|stylis|minimali)z/g, '$1s')
    .split(/[^a-z0-9À-ɏ]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => stem(COMPARATIVE[w] ?? w));
  const pairs: string[] = [];
  for (let i = 0; i + 1 < words.length; i++) pairs.push(`${words[i]}_${words[i + 1]}`);
  return [...words, ...pairs];
}

// ── records ──

export interface Indexed<T = AnyRecord> {
  rec: T;
  tf: Map<string, number>;
  len: number;
  facets: Record<string, string>;
}

export interface FaceRecord {
  name: string;
  font: FontEntry;
  reading: Typeface | null;
  source: { designers?: string[]; license?: string; category?: string; subsets?: string[]; axes?: { tag: string; min: number; max: number }[]; styles?: string[]; url?: string; served?: boolean } | null;
  /** seen to load and draw as itself in the last font audit (null: not audited) */
  renders: boolean | null;
}

interface Store {
  heuristics: Indexed<Heuristic>[];
  history: Indexed<HistoryEntry>[];
  comparisons: Indexed<Comparison>[];
  media: Indexed<MediumProfile>[];
  precedents: Indexed<Precedent>[];
  faces: Indexed<FaceRecord>[];
  byId: Map<string, AnyRecord>;
  df: Map<string, number>;
  docs: number;
  avgLen: Record<string, number>;
  problems: string[];
}

let store: Store | null = null;

const century = (y?: number) => (y ? `${Math.floor(y / 100) + 1}c` : 'undated');

function bag(fields: [string | string[] | undefined | null, number][]): { tf: Map<string, number>; len: number } {
  const tf = new Map<string, number>();
  let len = 0;
  for (const [v, weight] of fields) {
    const text = Array.isArray(v) ? v.join(' . ') : v ?? '';
    for (const t of terms(text)) {
      tf.set(t, (tf.get(t) ?? 0) + weight);
      len += weight;
    }
  }
  return { tf, len };
}

function build(): Store {
  const problems: string[] = [];
  const heuristics: Indexed<Heuristic>[] = [];
  const history: Indexed<HistoryEntry>[] = [];
  const comparisons: Indexed<Comparison>[] = [];
  const media: Indexed<MediumProfile>[] = [];
  const readings = new Map<string, Typeface>();
  const byId = new Map<string, AnyRecord>();

  for (const [file, list] of Object.entries(FILES)) {
    for (const raw of Array.isArray(list) ? list : []) {
      const p = recordProblems(raw);
      const id = (raw as { id?: string })?.id ?? '?';
      if (p.length) {
        problems.push(`${file}: ${p[0]}`);
        continue;
      }
      if (byId.has(id)) {
        problems.push(`${file}: duplicate id ${id}`);
        continue;
      }
      const r = raw as AnyRecord;
      byId.set(id, r);
      if (r.type === 'heuristic') {
        const media_ = Object.keys(r.media);
        heuristics.push({ rec: r, ...bag([[r.title, 4], [r.tags, 3], [r.principle, 1], [r.why, 1], [r.useful_when, 1], [r.failure_modes, 1], [media_, 1], [r.domain, 2]]), facets: { domain: r.domain } });
      } else if (r.type === 'history') {
        history.push({ rec: r, ...bag([[r.name, 5], [r.aka ?? [], 4], [r.tags, 3], [r.places, 3], [r.context, 1], [r.principles, 1], [r.characteristics, 1]]), facets: { region: r.region, century: century(r.period.from) } });
      } else if (r.type === 'comparison') {
        comparisons.push({ rec: r, ...bag([[r.problem, 4], [r.tags, 3], [r.context, 1], [r.why, 1]]), facets: { problem: r.problem } });
      } else if (r.type === 'medium') {
        media.push({ rec: r, ...bag([[r.medium, 6], [r.title, 3], [r.tags, 2], [r.considerations, 1]]), facets: { medium: r.medium } });
      } else if (r.type === 'typeface') {
        readings.set(r.name.toLowerCase(), r);
      }
    }
  }

  const precedents: Indexed<Precedent>[] = [];
  for (const raw of PRECEDENTS) {
    const p = recordProblems(raw);
    if (p.length) {
      problems.push(`precedents.json: ${p[0]}`);
      continue;
    }
    const r = raw as Precedent;
    if (r.status !== 'active' || !r.analysis) continue;
    byId.set(r.id, r);
    const a = r.analysis;
    precedents.push({
      rec: r,
      ...bag([[r.source.title, 3], [r.category, 4], [r.tags, 3], [r.source.classification, 2], [r.source.culture, 2], [r.source.medium, 1], [a.lessons, 2], [Object.values(a.observed), 1]]),
      facets: { institution: r.source.institution, category: r.category[0] ?? '', region: r.region, century: century(r.period.from), creator: (r.source.creator ?? 'unrecorded').split(/[(\n;,]/)[0].trim().toLowerCase(), complexity: a.complexity },
    });
  }

  const sources = FONT_SOURCES as Record<string, FaceRecord['source']>;
  const faces: Indexed<FaceRecord>[] = GRAPHIC_FONTS.map((font) => {
    const reading = readings.get(font.name.toLowerCase()) ?? null;
    const source = sources[font.name] ?? null;
    const audited = FONT_RENDERS.faces[font.name];
    const rec: FaceRecord = { name: font.name, font, reading, source, renders: audited ? audited.ok : null };
    const words = reading ? [[reading.tradition, 4], [reading.voice, 3], [reading.evokes, 2], [reading.tags, 3], [reading.construction, 1], [reading.pairing, 1]] : [[font.note, 3], [font.kind, 2]];
    // a face is found by what its letters are and do, never by its name (Rock Salt is not an answer to a label called SALT)
    const b = bag(words as [string | string[], number][]);
    if (reading) byId.set(reading.id, reading);
    return { rec, ...b, facets: { tradition: (reading?.tradition[0] ?? font.kind).toLowerCase(), kind: font.kind } };
  });

  const all = [...heuristics, ...history, ...comparisons, ...media, ...precedents, ...faces] as Indexed[];
  const df = new Map<string, number>();
  for (const d of all) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avg = (xs: Indexed[]) => (xs.length ? xs.reduce((s, d) => s + d.len, 0) / xs.length : 1);
  return {
    heuristics,
    history,
    comparisons,
    media,
    precedents,
    faces,
    byId,
    df,
    docs: all.length || 1,
    avgLen: { heuristic: avg(heuristics as Indexed[]), history: avg(history as Indexed[]), comparison: avg(comparisons as Indexed[]), medium: avg(media as Indexed[]), precedent: avg(precedents as Indexed[]), face: avg(faces as unknown as Indexed[]) },
    problems,
  };
}

/** The store, built on first use. */
export function knowledge(): Store {
  return (store ??= build());
}

/** BM25 of one record against a query's terms. */
export function bm25(d: Indexed<unknown>, q: readonly string[], avgLen: number): number {
  const s = knowledge();
  const k1 = 1.2;
  const b = 0.72;
  let score = 0;
  for (const t of q) {
    const f = d.tf.get(t);
    if (!f) continue;
    const n = s.df.get(t) ?? 0;
    const idf = Math.log(1 + (s.docs - n + 0.5) / (n + 0.5));
    score += (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + (b * d.len) / avgLen));
  }
  return score;
}

/** One record by id, of any kind. */
export const recordById = (id: string): AnyRecord | undefined => knowledge().byId.get(id);

/** What the library holds, counted — for the report, the tests and the diagnostics. */
export function libraryCounts() {
  const s = knowledge();
  return {
    heuristics: s.heuristics.length,
    history: s.history.length,
    comparisons: s.comparisons.length,
    media: s.media.length,
    precedents: s.precedents.length,
    faces: s.faces.length,
    facesRead: s.faces.filter((f) => f.rec.reading).length,
    problems: s.problems.length,
    manifest: MANIFEST,
  };
}
