// lib/ux-v0/knowledge/retrieve.ts — the knowledge a request needs, chosen from the library: few, relevant, varied.
//
//   the request (words, brief, kind, format, company, what was turned down, what is kept, the design as it is)
//        │  readProblem: the medium, the challenges, the words it uses about qualities, any history it names,
//        │  the writing systems its words need, how much it asks (a property change asks for nothing)
//        ▼
//   retrieve: each kind of record scored against the problem (BM25 over its words, plus its medium and its tags),
//        │  the recently used ones weighed down, then chosen one at a time so that the chosen differ (domain,
//        │  collection, region, century, maker, density, typographic tradition) while staying relevant
//        ▼
//   a pack within a budget: principles, precedents, history only when the request names it, faces for the
//   brief, a comparison when the request is a criticism, and what to judge the result by
//
// Nothing here decides a design. A principle comes with when it is wrong; a precedent comes as a lesson, never a
// layout; a face is offered for what its letters do, with familiar faces weighed down (the library knows which faces
// generated design converges on) but never excluded; a face the person or their brand chose is required, not
// suggested. Retrieval is deterministic for a given request and memory: what varies between generations is what was
// used before (seen), not chance.

import { bm25, knowledge, terms, type FaceRecord, type Indexed } from './store';
import type { Comparison, HistoryEntry, Heuristic, Medium, MediumProfile, Precedent } from './schema';

// ── reading the problem ──

export interface ProblemInput {
  /** what the person asked, in their words */
  words: string;
  /** the brief as understood (their words), when there is one */
  brief?: string;
  /** the project's kind and the artboard format and medium */
  kind?: string;
  format?: string;
  medium?: string;
  /** what the person turned down */
  rejected?: string[];
  /** made inside a design system (its faces and colours are decided) */
  system?: boolean;
  /** who the company is, in a line */
  company?: string;
  /** the words to set, for the writing systems they need */
  content?: string;
  /** faces that are required: kept, approved, the brand's, or picked by the person */
  required?: string[];
  /** artboards already made, and whether something is selected */
  artboards?: number;
  selected?: boolean;
  /** routing read the request as an exact change to something named */
  exact?: boolean;
  /** what was retrieved and used before, most recent first (precedent ids, face names, heuristic ids) */
  seen?: { precedents?: string[]; faces?: string[]; heuristics?: string[]; ideas?: string[] };
  /** the moment the knowledge is for */
  purpose?: 'write' | 'look' | 'review' | 'explore';
}

export interface Problem {
  text: string;
  media: Medium[];
  /** how much the request asks: nothing (a property), a light change, a design, a criticism */
  scope: 'property' | 'light' | 'design' | 'critique';
  richness: 'rich' | 'restrained' | 'open';
  /** history or culture the request names (it is then retrieved; never otherwise) */
  historical: boolean;
  scripts: string[];
  required: string[];
  /** the request mentions typography or lettering */
  typeAsked: boolean;
  /** the work is an interface, where a neutral, ubiquitous text face can be the right answer */
  interfaceWork: boolean;
  terms: string[];
  /** the brief's own words a face may answer: without the retrieval bridge, and without what is turned away from */
  faceTerms: string[];
  /** words in what the person turns away from ("not … like another AI startup") */
  rejected: string[];
}

const MEDIUM_WORDS: [Medium, RegExp][] = [
  ['poster', /\b(poster|flyer|placard|billboard|a[0-4]\b|bill|gig|concert|festival poster)\b/],
  ['editorial', /\b(magazine|journal|spread|editorial|publication|article|newspaper|zine|issue|feature|review)\b/],
  ['book', /\b(book|cover|novel|anthology|catalogue|catalog|monograph)\b/],
  ['identity', /\b(identity|identities|brand(?:ing)?|rebrand\w*|logo\w*|wordmark|monogram|visual (?:language|system)|guidelines)\b/],
  ['web', /\b(website|web ?site|web page|landing|homepage|site)\b/],
  ['product', /\b(app|dashboard|screen|interface|\bui\b|onboarding|settings|checkout|product design)\b/],
  ['packaging', /\b(packag\w*|label|bottle|box|tin|wrapper|can design|pouch)\b/],
  ['motion', /\b(animat\w*|motion|moving|video|title sequence)\b/],
  ['presentation', /\b(deck|slides?|presentation|pitch)\b/],
  ['social', /\b(instagram|post|story|stories|carousel|linkedin|tiktok|social|twitter|feed)\b/],
  ['signage', /\b(sign(?:age|s)?|wayfinding|signpost)\b/],
  ['data', /\b(chart|graph|data|infographic|statistics|visuali[sz]ation|map)\b/],
  ['exhibition', /\b(exhibition|museum|gallery show|retrospective|exhibit)\b/],
  ['illustration', /\b(illustrat\w*|drawing|drawn)\b/],
];
const FORMAT_MEDIUM: Record<string, Medium> = {
  'instagram-square': 'social', 'instagram-portrait': 'social', story: 'social', linkedin: 'social', landscape: 'social', 'x-post': 'social', 'open-graph': 'social', 'youtube-thumbnail': 'social',
  'linkedin-banner': 'identity', 'banner-wide': 'web', leaderboard: 'web', 'rectangle-ad': 'web',
  presentation: 'presentation', album: 'book', a4: 'poster', a3: 'poster', letter: 'poster', 'poster-18x24': 'poster', magazine: 'editorial', book: 'book',
  'business-card': 'identity', label: 'packaging', 'brochure-page': 'editorial', 'logo-sheet': 'identity', 'logo-square': 'identity',
  'web-page': 'web', 'mobile-screen': 'product', 'tablet-screen': 'product', 'desktop-screen': 'product',
};

const RICH = /\b(rich(?:ly)?|detail(?:ed|s)?|intricate|layered|ornate|dense|developed|elaborate|complex|textur\w*|lavish|maximal\w*|less basic|more (?:detail|depth|developed)|too (?:basic|plain|simple|flat|boxy)|underdeveloped|unfinished)\b/;
const RESTRAINED = /\b(minimal\w*|calm|quiet|restrained|sparse|understated|simple|clean|austere|reduced)\b/;
const CRITIQUE = /\b(too|not|isn['’]?t|doesn['’]?t|don['’]?t|hate|dislike|feels?|looks?|boring|generic|basic|bland|cheap|wrong|off|boxy|flat|busy|cluttered|ugly|weak|safe|corporate|like (?:every|ai|a template))\b/;
const TYPE_WORDS = /\b(type|typeface|font|fonts|lettering|letters|typography|serif|sans|wordmark|headline face)\b/;
const HISTORY = /\b(1[0-9]{3}s?|[2-9]0s|victorian|edwardian|medieval|renaissance|baroque|arts and crafts|kelmscott|art nouveau|jugendstil|secession|plakatstil|art deco|deco|bauhaus|constructivis\w*|suprematis\w*|de stijl|futuris\w*|dada\w*|surreal\w*|swiss|international typographic|new typography|new wave|modernis\w*|mid-?century|polish poster|psychedelic|pop art|push pin|postmodern\w*|punk|zine|memphis|deconstruct\w*|emigre|brutalis\w*|early web|vintage|retro|historic\w*|heritage|traditional|antique|old[- ]fashioned|timeless|classical|ukiyo|edo|meiji|taisho|mughal|ottoman|persian|islamic|calligraph\w*|aztec|mayan|soviet|wpa|letterpress|wood ?type|woodblock|lithograph\w*|chromolitho\w*|manuscript|illuminated|gothic|blackletter|japanese|chinese|korean|indian|arabic|african|mexican|cuban|brazilian|peruvian|ethiopian|ghanaian|nigerian|thai|filipino|indonesian|hebrew|yiddish|adinkra|batik|kente)\b/;
const INTERFACE = /\b(app|dashboard|interface|\bui\b|settings|form|checkout|admin|saas|product screen)\b/;

const SCRIPTS: [string, RegExp][] = [
  ['arabic', /[؀-ۿݐ-ݿ]/],
  ['hebrew', /[֐-׿]/],
  ['devanagari', /[ऀ-ॿ]/],
  ['japanese', /[぀-ヿ]/],
  ['korean', /[가-힯ᄀ-ᇿ]/],
  ['chinese', /[一-鿿]/],
  ['cyrillic', /[Ѐ-ӿ]/],
  ['greek', /[Ͱ-Ͽ]/],
  ['thai', /[฀-๿]/],
  ['vietnamese', /[ơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđ]/i],
];

// a few plain words widened to the vocabulary the records use (a bridge for retrieval, never a style)
const WIDEN: [RegExp, string][] = [
  [/\bboxy\b/, 'grid modular rectangle container card rigid division'],
  [/\b(basic|plain|bland|simple|flat|boring)\b/, 'underdeveloped detail richness depth develop'],
  [/\b(busy|cluttered|messy|chaotic|too much)\b/, 'density hierarchy grouping clutter'],
  [/\b(expensive|premium|luxur\w*|high[- ]end)\b/, 'craft material finish restraint detail quality'],
  [/\b(timeless|classic)\b/, 'history durable convention classical'],
  [/\b(corporate|institutional)\b/, 'convention institution generic'],
  [/\b(ai|vibecoded|template|generic|startup)\b/, 'convergence default generic familiar'],
  [/\bpop\b/, 'contrast focal hierarchy scale'],
  [/\b(old|vintage|retro|older)\b/, 'history period print'],
  [/\b(weird|strange|odd|experimental)\b/, 'experimental unconventional tension'],
  [/\b(fun|playful|joyful)\b/, 'play expressive rhythm'],
  [/\b(thoughtful|considered)\b/, 'detail restraint relationship'],
  [/\b(personality|character)\b/, 'distinctive voice character'],
  [/\b(heavier|bolder|weight)\b/, 'weight contrast'],
];

/** The problem a request poses, read in code (see the head of this file). */
export function readProblem(x: ProblemInput): Problem {
  const words = String(x.words ?? '');
  const text = [words, x.brief ?? '', x.kind ?? '', x.company ?? ''].join(' . ').slice(0, 6000);
  const low = text.toLowerCase();
  const media = new Set<Medium>();
  if (x.format && FORMAT_MEDIUM[x.format] && !(x.artboards ?? 0)) media.add(FORMAT_MEDIUM[x.format]);
  for (const [m, re] of MEDIUM_WORDS) if (re.test(low)) media.add(m);
  if (x.format && FORMAT_MEDIUM[x.format]) media.add(FORMAT_MEDIUM[x.format]);
  if (x.medium === 'web') media.add('web');
  if (x.medium === 'print' && !media.size) media.add('poster');
  if (!media.size) media.add('poster');
  const wl = words.toLowerCase();
  const critique = (x.artboards ?? 0) > 0 && CRITIQUE.test(wl) && wl.length < 400;
  const scope: Problem['scope'] = x.exact ? 'property' : critique ? 'critique' : (x.artboards ?? 0) > 0 && x.selected && wl.length < 120 ? 'light' : 'design';
  const found = SCRIPTS.filter(([, re]) => re.test(`${x.content ?? ''} ${words}`)).map(([s]) => s);
  // Han characters are written in Chinese and also within Japanese and Korean: beside kana they are Japanese text,
  // beside hangul Korean, and a face is then judged by the language's own subset (which covers what it uses)
  const scripts = found.includes('japanese') || found.includes('korean') ? found.filter((sc) => sc !== 'chinese') : found;
  const widened = WIDEN.filter(([re]) => re.test(wl)).map(([, w]) => w).join(' ');
  // what the person turns away from ("not another AI startup", "nothing corporate", "avoid gradients"): still a reason
  // to retrieve the knowledge about it, never a reason to offer a face that answers it
  const rejected = new Set<string>();
  for (const m of low.matchAll(/\b(?:not|never|no|nothing|without|avoid\w*|don'?t|doesn'?t|isn'?t|rather than|instead of|anything but|unlike|less)\b([^.;:!?—–()]{1,60})/g)) {
    // the turn ends where a contrast begins ("not loud, but warm")
    for (const t of terms(m[1].split(/\b(?:but|yet|rather|instead|so)\b/)[0])) rejected.add(t);
  }
  const own = terms(text);
  return {
    text,
    media: [...media].slice(0, 3),
    scope,
    richness: RICH.test(low) ? 'rich' : RESTRAINED.test(low) ? 'restrained' : 'open',
    historical: HISTORY.test(low),
    scripts,
    required: [...new Set((x.required ?? []).filter(Boolean))].slice(0, 6),
    typeAsked: TYPE_WORDS.test(wl),
    interfaceWork: INTERFACE.test(low),
    terms: terms(`${text} ${widened}`),
    faceTerms: own.filter((t) => !rejected.has(t)),
    rejected: [...rejected],
  };
}

// ── choosing: relevant first, then different from what is already chosen ──

interface Scored<T> {
  d: Indexed<T>;
  s: number;
}

const similar = (a: Record<string, string>, b: Record<string, string>) => {
  const keys = Object.keys(a);
  if (!keys.length) return 0;
  return keys.filter((k) => a[k] && a[k] === b[k]).length / keys.length;
};

const facetSim = <T,>(a: Scored<T>, b: Scored<T>) => similar(a.d.facets, b.d.facets);

/** Greedy maximal marginal relevance: each next pick is relevant and unlike those already picked. */
function pick<T, S extends Scored<T> = Scored<T>>(scored: S[], n: number, lambda = 0.55, floor = 0, sim: (a: S, b: S) => number = facetSim): S[] {
  const pool = scored.filter((x) => x.s > floor).sort((a, b) => b.s - a.s);
  if (!pool.length) return [];
  const top = pool[0].s || 1;
  const out: S[] = [];
  while (out.length < n && pool.length) {
    let best = 0;
    let bestV = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const near = out.length ? Math.max(...out.map((o) => sim(pool[i], o))) : 0;
      const v = (1 - lambda) * (pool[i].s / top) - lambda * near * 0.6 + lambda * (pool[i].s / top) * 0.4;
      if (v > bestV) (bestV = v), (best = i);
    }
    out.push(pool.splice(best, 1)[0]);
  }
  return out;
}

const mediumBoost = (media: readonly Medium[], has: (m: Medium) => boolean) => (media.some(has) ? 1.35 : 1);
const seenWeight = (id: string, seen?: string[]) => {
  const i = seen ? seen.indexOf(id) : -1;
  return i < 0 ? 1 : i < 8 ? 0.35 : 0.6;
};

interface FaceScored extends Scored<FaceRecord> {
  hit: Set<string>;
  /** the face's own weight (how common it is, its writing system, what the person turned away from, recent use),
   *  apart from how well its description answers the words — kinship is scored with it too */
  w: number;
}

export interface FaceCandidate {
  /** why it is offered: required by the person, pointed to by the brief's words, able to set its supporting text, or range */
  basis: 'required' | 'brief' | 'text' | 'range';
  name: string;
  tradition: string[];
  voice: string[];
  why: string;
  required: boolean;
  ubiquity: string;
  cautions: string[];
  displayOnly: boolean;
  scripts: string[];
  axes: string[];
}

export interface KnowledgePack {
  problem: Problem;
  heuristics: Heuristic[];
  precedents: Precedent[];
  history: HistoryEntry[];
  comparisons: Comparison[];
  media: MediumProfile[];
  faces: FaceCandidate[];
  /** faces used in recent work, to vary from */
  recentFaces: string[];
  /** what recent designs were (the designer's own first sentence), to find another idea for the same brief */
  recentIdeas: string[];
}

export interface Budget {
  heuristics: number;
  precedents: number;
  history: number;
  comparisons: number;
  faces: number;
  /** medium profiles (one or two; 0 leaves them out) */
  media?: number;
}

export const BUDGETS: Record<NonNullable<ProblemInput['purpose']>, Budget> = {
  write: { heuristics: 7, precedents: 3, history: 2, comparisons: 1, faces: 12 },
  look: { heuristics: 4, precedents: 0, history: 0, comparisons: 1, faces: 0 },
  review: { heuristics: 6, precedents: 0, history: 1, comparisons: 2, faces: 0 },
  explore: { heuristics: 5, precedents: 4, history: 1, comparisons: 1, faces: 8 },
};

const ubiquityWeight: Record<string, number> = { rare: 1.12, uncommon: 1.06, common: 0.82, ubiquitous: 0.55 };

// a writing system found in the words, met by any of these font subsets (Chinese: simplified, traditional or Hong Kong)
const SCRIPT_SUBSETS: Record<string, string[]> = { chinese: ['chinese-simplified', 'chinese-traditional', 'chinese-hongkong'] };
const covers = (have: readonly string[], need: string) => (SCRIPT_SUBSETS[need] ?? [need]).some((sc) => have.includes(sc));
// the writing systems whose faces carry a Latin only as a companion (a record lists its own system first)
const OTHER_SCRIPT_FIRST = new Set(['japanese', 'korean', 'chinese-simplified', 'chinese-traditional', 'chinese-hongkong', 'arabic']);
// words that sit in face labels in another sense than a brief's ("till late" against "late medieval"), and the
// formats a face has been used on ("magazine covers"): the medium is weighed by the face's roles, not by these words
const FACE_NOISE = new Set(
  'late early mid centuri century era contemporary cover magazin poster post instagram flyer page issu volum headlin display logo identity brand campaign launch websit web app screen social feed story packag label print digital'
    .split(' ')
    .flatMap((w) => terms(w)),
);
let faceDfCache: Map<string, number> | null = null;
/** how many faces carry each label term: a word on many faces' labels ("poster", "headline") picks none out */
const faceDf = () => {
  if (faceDfCache) return faceDfCache;
  const df = new Map<string, number>();
  for (const f of knowledge().faces) if (f.rec.reading) for (const t of labelTerms(f.rec.reading)) df.set(t, (df.get(t) ?? 0) + 1);
  return (faceDfCache = df);
};
const labelCache = new WeakMap<object, Set<string>>();
/** the terms of a face's labels: its traditions, voice, what it evokes and its tags */
const labelTerms = (r: NonNullable<FaceRecord['reading']>) => {
  let t = labelCache.get(r);
  if (!t) labelCache.set(r, (t = new Set(terms([...r.tradition, ...r.voice, ...r.evokes, ...r.tags].join(' . ')))));
  return t;
};

/** The faces to consider for this problem (see the head of this file). */
export function castFaces(p: Problem, n: number, seenFaces: readonly string[] = []): FaceCandidate[] {
  if (n <= 0) return [];
  const s = knowledge();
  const avg = s.avgLen.face;
  const required = new Set(p.required.map((x) => x.toLowerCase()));
  const textNeeded = p.media.some((m) => m === 'editorial' || m === 'book' || m === 'web' || m === 'product' || m === 'presentation' || m === 'data');
  const none = new Set<string>();
  const scored: FaceScored[] = s.faces.map((d) => {
    const r = d.rec.reading;
    const scripts = r?.scripts ?? d.rec.source?.subsets ?? ['latin'];
    if (p.scripts.length && !p.scripts.every((sc) => covers(scripts, sc))) return { d, s: 0, hit: none, w: 0 };
    // a face seen to draw as a fallback in the render audit (which loads exactly the library's own request) is never
    // offered, unless the person requires it; the source record's own fullest request being refused is not that
    if (d.rec.renders === false && !required.has(d.rec.name.toLowerCase())) return { d, s: 0, hit: none, w: 0 };
    // which of the brief's words this face answers: two faces that answer the same words are alternatives, not range
    // (by its labels — tradition, voice, what it evokes, its tags — not by chance words in a paragraph about it)
    const labels = r ? labelTerms(r) : none;
    const hit = new Set(p.faceTerms.filter((t) => labels.has(t) && !FACE_NOISE.has(t) && (faceDf().get(t) ?? 0) <= s.faces.length * 0.1));
    const answers = 0.25 + bm25(d, p.faceTerms, avg);
    let score = answers;
    if (r) {
      // what the person turned away from counts against a face whose own description answers it
      if (p.rejected.some((t) => labelTerms(r).has(t) && (s.df.get(t) ?? 0) < s.docs * 0.25)) score *= 0.5;
      // a face drawn first for another writing system (its Latin a companion) is offered for Latin words only rarely
      if (!p.scripts.length && OTHER_SCRIPT_FIRST.has(r.scripts[0] ?? '')) score *= 0.35;
      score *= ubiquityWeight[r.ubiquity] ?? 1;
      // an interface may want a quiet, well-made text face: ubiquity is not held against it there
      if (p.interfaceWork && (r.ubiquity === 'common' || r.ubiquity === 'ubiquitous') && r.roles.ui) score /= ubiquityWeight[r.ubiquity];
      if (textNeeded && r.roles.text) score *= 1.12;
      if (p.historical && r.evokes.length) score *= 1.08;
    }
    const recent = seenFaces.findIndex((f) => f.toLowerCase() === d.rec.name.toLowerCase());
    if (recent >= 0) score *= recent < 6 ? 0.4 : 0.7;
    return { d, s: score, hit, w: score / answers };
  });
  // range across the brief: a face is near one already chosen when it shares its tradition or answers the same words
  // (a "techno" brief is not offered six techno faces, but faces for its other words too: the night, the depot, the beat)
  const answersAlike = (a: FaceScored, b: FaceScored) => {
    if (!a.hit.size || !b.hit.size) return facetSim(a, b);
    const shared = [...a.hit].filter((t) => b.hit.has(t)).length;
    return Math.max(facetSim(a, b), shared / Math.min(a.hit.size, b.hit.size));
  };
  const req = scored.filter((x) => required.has(x.d.rec.name.toLowerCase()));
  const pool = scored.filter((x) => !required.has(x.d.rec.name.toLowerCase()));
  // the faces the brief's own words point to first; at most three answer the same word, so a genre word ("techno",
  // "luxury") gives its three best answers and the rest of the room goes to the brief's other words
  const textWanted = n >= 8 ? 3 : n >= 5 ? 1 : 0;
  const room = Math.max(0, n - req.length - textWanted);
  const briefPicks = pick(pool.filter((x) => x.hit.size), room + 6, 0.7, 0.05, answersAlike);
  const perWord = new Map<string, number>();
  const brief = briefPicks
    .filter((x) => {
      const key = [...x.hit].sort((a, b) => (faceDf().get(a) ?? 0) - (faceDf().get(b) ?? 0))[0];
      const k = perWord.get(key) ?? 0;
      perWord.set(key, k + 1);
      return k < 3;
    })
    .slice(0, room);
  // nearly every piece has supporting words (a date, a caption, a paragraph) as well as a voice, so a few candidates
  // can set them — but only for a reason: the brief's own words point to them, or they share a distinctive trait
  // (a tradition, a period, a construction) with the faces this brief was offered. With neither, none are offered:
  // a fixed fallback would hand every brief the same few text faces, a favourite list by another name.
  // kinship is with one face: the traits a candidate shares with the single offered face it is closest to (summed
  // over all of them, a face loosely like several would beat one that truly pairs with one, and turn up everywhere)
  const distinctive = (x: FaceScored) => new Set(x.d.rec.reading ? [...labelTerms(x.d.rec.reading)].filter((t) => (faceDf().get(t) ?? 0) <= s.faces.length * 0.1 && !FACE_NOISE.has(t)) : []);
  const offered = brief.map(distinctive);
  const idf = (t: string) => Math.log(1 + s.faces.length / (faceDf().get(t) ?? 1));
  const textPool = pool
    // (a face excluded above — it cannot set the writing system, or did not draw as itself — scored 0 and stays out)
    .filter((x) => x.s > 0 && !brief.includes(x) && x.d.rec.reading?.roles.text && !x.d.rec.font.displayOnly)
    .map((x) => {
      const own = distinctive(x);
      let shared: string[] = [];
      let kin = 0;
      for (const o of offered) {
        const both = [...own].filter((t) => o.has(t));
        const k = both.reduce((sum, t) => sum + idf(t), 0);
        if (k > kin) (kin = k), (shared = both);
      }
      // weighed like any other score: a face common in generated design, drawn first for another writing system or
      // turned away from is not let back in by a shared label
      return { ...x, s: (x.hit.size ? x.s : 0) + x.w * kin, hit: x.hit.size ? x.hit : new Set(shared) };
    })
    .filter((x) => x.s > 0);
  const texts = textWanted ? pick(textPool, textWanted, 0.7, 0.05, answersAlike) : [];
  // when the words point at almost nothing, a few faces from other traditions, offered as range and said to be so
  // (so the field is not left to habit), never presented as answers to the brief
  const rangeWanted = Math.min(Math.max(0, n - req.length - brief.length - texts.length), Math.max(0, 4 - brief.length));
  const taken = new Set([...brief, ...texts].map((x) => x.d.rec.name));
  const range = rangeWanted > 0 ? pick(pool.filter((x) => x.s > 0 && !x.hit.size && !taken.has(x.d.rec.name)), rangeWanted, 0.8, 0.05) : [];
  const basis = new Map<FaceScored, FaceCandidate['basis']>([...brief.map((x) => [x, 'brief'] as const), ...texts.map((x) => [x, 'text'] as const), ...range.map((x) => [x, 'range'] as const)]);
  const rest = [...brief, ...texts].sort((a, b) => b.s - a.s).concat(range);
  return [...req, ...rest].map((x) => {
    const { d } = x;
    const r = d.rec.reading;
    return {
      basis: required.has(d.rec.name.toLowerCase()) ? 'required' : basis.get(x) ?? 'brief',
      name: d.rec.name,
      tradition: r?.tradition ?? [d.rec.font.kind],
      voice: r?.voice.slice(0, 4) ?? [d.rec.font.note],
      // what its letters do (the record's construction, first sentence): the designer chooses by that, not by labels
      why: required.has(d.rec.name.toLowerCase()) ? 'required: kept, approved or chosen by the person' : r ? (r.construction.match(/^.+?[.;](?=\s|$)/)?.[0] ?? r.construction) : d.rec.font.note,
      required: required.has(d.rec.name.toLowerCase()),
      ubiquity: r?.ubiquity ?? 'unknown',
      cautions: r?.cautions.slice(0, 2) ?? [],
      displayOnly: !!d.rec.font.displayOnly,
      scripts: r?.scripts ?? d.rec.source?.subsets ?? [],
      axes: (d.rec.source?.axes ?? []).map((a) => `${a.tag} ${a.min}–${a.max}`),
    };
  });
}

/** The pack for a request (see the head of this file). */
export function retrieve(x: ProblemInput, budget?: Partial<Budget>): KnowledgePack {
  const p = readProblem(x);
  const purpose = x.purpose ?? 'write';
  const b: Budget = { ...BUDGETS[purpose], ...budget };
  const empty: KnowledgePack = { problem: p, heuristics: [], precedents: [], history: [], comparisons: [], media: [], faces: [], recentFaces: (x.seen?.faces ?? []).slice(0, 8), recentIdeas: [] };
  if (p.scope === 'property') return empty;
  const s = knowledge();
  // a light change gets only what it is about
  if (p.scope === 'light') {
    b.heuristics = Math.min(b.heuristics, 2);
    b.precedents = 0;
    b.history = 0;
    b.faces = p.typeAsked ? Math.min(b.faces, 6) : 0;
  }
  if (p.scope === 'critique') b.comparisons = Math.max(b.comparisons, 1);
  if (x.system && !p.typeAsked) b.faces = Math.min(b.faces, p.required.length);

  const q = p.terms;
  const heur: Scored<Heuristic>[] = s.heuristics.map((d) => {
    let sc = bm25(d, q, s.avgLen.heuristic) * mediumBoost(p.media, (m) => m in d.rec.media);
    if (d.rec.domain === 'medium' && !p.media.some((m) => d.rec.id.startsWith(`med.${m}.`))) sc *= 0.5;
    if (purpose === 'look' || purpose === 'review') sc *= d.rec.domain === 'evaluation' ? 1.6 : 0.8;
    // a first design has nothing to judge or feedback to read yet: how to critique is for the look, the review and critique
    else if (purpose === 'write' && p.scope === 'design' && !(x.artboards ?? 0) && d.rec.domain === 'evaluation') sc *= 0.4;
    if (p.richness === 'rich' && d.rec.domain === 'richness') sc *= 1.3;
    if (p.scope === 'critique' && (d.rec.domain === 'evaluation' || d.rec.domain === 'art-direction')) sc *= 1.2;
    return { d, s: sc * seenWeight(d.rec.id, x.seen?.heuristics) };
  });
  const prec: Scored<Precedent>[] = s.precedents.map((d) => {
    let sc = bm25(d, q, s.avgLen.precedent);
    if (p.richness === 'rich' && d.rec.analysis?.complexity === 'dense') sc *= 1.15;
    if (p.richness === 'restrained' && d.rec.analysis?.complexity === 'sparse') sc *= 1.15;
    return { d, s: sc * seenWeight(d.rec.id, x.seen?.precedents) };
  });
  const hist: Scored<HistoryEntry>[] = p.historical ? s.history.map((d) => ({ d, s: bm25(d, q, s.avgLen.history) })) : [];
  const comp: Scored<Comparison>[] = s.comparisons.map((d) => ({ d, s: bm25(d, q, s.avgLen.comparison) }));

  // a floor relative to the best: nothing weakly related is added to fill a budget
  const floorOf = <T,>(xs: Scored<T>[], f: number) => (xs.length ? Math.max(...xs.map((x) => x.s)) * f : 0);
  return {
    problem: p,
    heuristics: pick(heur, b.heuristics, 0.5, floorOf(heur, 0.22)).map((x) => x.d.rec),
    precedents: pick(prec, b.precedents, 0.7, Math.max(1.2, floorOf(prec, 0.35))).map((x) => x.d.rec),
    history: pick(hist, b.history, 0.5, Math.max(2.5, floorOf(hist, 0.5))).map((x) => x.d.rec),
    comparisons: (p.scope === 'critique' || purpose === 'review' || p.richness === 'rich' ? pick(comp, b.comparisons, 0.5, Math.max(1.5, floorOf(comp, 0.5))) : []).map((x) => x.d.rec),
    media: s.media.filter((d) => p.media.includes(d.rec.medium)).slice(0, b.media ?? 2).map((d) => d.rec),
    faces: castFaces(p, b.faces, x.seen?.faces ?? []),
    recentFaces: (x.seen?.faces ?? []).slice(0, 8),
    recentIdeas: (x.seen?.ideas ?? []).slice(0, 4),
  };
}
