// lib/memory/creative.ts
//
// Creative memory: what Palette learns about how somebody makes things, and how that learning is used without
// becoming a cage.
//
// THE TWO HALVES.
//
//   Reading. A creative signal (a choice, an approval, a rejection with its reason, a revert, a critique in their
//   words) is read into a FACET — typography, colour, composition, complexity, imagery, tone, motion, detail,
//   hierarchy, texture, accessibility, creative workflow, how much they want the AI to do — with a value and a
//   polarity. Facets are what let "I hate how corporate this feels" and a rejected direction labelled "Corporate
//   clean" be recognised as the same thing, and what let a request for "geometric sans" be seen to overrule a
//   remembered "serif headlines".
//
//   Using. explorationPlan decides, for each direction Palette is about to make, whether it may draw on what the
//   person has liked before, should merely offer it, or must deliberately go somewhere else. Remembering a preference,
//   applying it, offering it and exploring beyond it are four different acts, and the plan names which one each
//   direction gets — so a person's taste informs the work without every direction converging on it. Rules, in order:
//
//     1. What was DECIDED for this project, and the brand's standards, are honoured: that is not taste, it is the job.
//     2. The current request outranks memory. A different value in the same facet overrules the remembered one; a
//        request for something new, unfamiliar or different puts every personal preference behind it.
//     3. At least half of any set of directions explores beyond personal preferences. A single direction may draw on
//        an explicit or established preference, and is still asked to push one quality somewhere new.
//     4. A developing preference is only ever offered, never assumed.
//     5. Personal preferences are passed as QUALITIES ("editorial serif headlines"), never as a particular font or
//        colour. A specific face reaches a prompt only when it was decided for this project or brand.
//
// Pure and deterministic: the plan's variety comes from a seed the caller supplies (a generation counter), so a test
// can run a thousand generations and count.

import { neutralise } from './sensitive';
import { STAGE_RANK, oneLine, type MemoryMode, type Stage } from './types';

// ── facets ──────────────────────────────────────────────────────────

export const FACETS = [
  'typography', 'color', 'composition', 'complexity', 'imagery', 'tone', 'motion', 'detail', 'hierarchy', 'texture',
  'accessibility', 'workflow', 'ai-involvement',
] as const;
export type Facet = (typeof FACETS)[number];

export const FACET_NAMES: Record<Facet, string> = {
  typography: 'Typography',
  color: 'Colour',
  composition: 'Composition',
  complexity: 'Simplicity and richness',
  imagery: 'Imagery',
  tone: 'Tone',
  motion: 'Motion',
  detail: 'Level of detail',
  hierarchy: 'Hierarchy',
  texture: 'Texture',
  accessibility: 'Accessibility',
  workflow: 'How they like to work',
  'ai-involvement': 'How much the AI does',
};

/**
 * Values each facet recognises, most specific first. A value is a quality, never a product: 'serif', not a font.
 * The first group of each list is what identifies the facet in a sentence.
 */
const LEXICON: Record<Facet, { values: [string, RegExp][]; cue: RegExp }> = {
  typography: {
    cue: /\b(?:fonts?|typefaces?|type(?:face)?s?|typograph(?:y|ic)|lettering|headlines?|letter-?spacing|kerning|type scale)\b/i,
    values: [
      ['slab serif', /\bslab[- ]serifs?\b/i],
      ['sans-serif', /\b(?:sans[- ]?serifs?|sans)\b/i],
      ['serif', /\bserifs?\b/i],
      ['monospace', /\bmono(?:space(?:d)?)?\b/i],
      ['script', /\bscript\b/i],
      ['grotesque', /\bgrot(?:esk|esque)\b/i],
      ['geometric', /\bgeometric\b/i],
      ['humanist', /\bhumanist\b/i],
      ['didone', /\bdid(?:one|ot)\b/i],
      ['condensed', /\bcondensed\b/i],
      ['editorial', /\beditorial\b/i],
      ['expressive', /\bexpressive\b/i],
      ['large type', /\b(?:big|bigger|large|larger|huge) (?:type|headlines?|text)\b/i],
      ['small type', /\b(?:small|smaller|tiny) (?:type|headlines?|text)\b/i],
    ],
  },
  color: {
    cue: /\b(?:colou?rs?|palettes?|hues?|tones? of|gradients?|saturat(?:ed|ion)|monochrome|black and white|dark mode|neon|pastels?)\b/i,
    values: [
      ['monochrome', /\b(?:monochrome|black and white|greyscale|grayscale)\b/i],
      ['muted', /\b(?:muted|desaturated|subdued|dusty)\b/i],
      ['pastel', /\bpastels?\b/i],
      ['neon', /\bneon\b/i],
      ['vibrant', /\b(?:vibrant|saturated|bold colou?rs?|bright colou?rs?)\b/i],
      ['earthy', /\b(?:earthy|earth tones?)\b/i],
      ['warm', /\bwarm (?:colou?rs?|palette|tones?)\b/i],
      ['cool', /\bcool (?:colou?rs?|palette|tones?)\b/i],
      ['gradients', /\bgradients?\b/i],
      ['dark', /\b(?:dark mode|dark backgrounds?|dark palette)\b/i],
      ['high contrast', /\bhigh[- ]contrast\b/i],
    ],
  },
  composition: {
    cue: /\b(?:layouts?|grids?|compositions?|white ?space|negative space|asymmetr(?:y|ic(?:al)?)|symmetr(?:y|ic(?:al)?)|rhythm|alignment|margins|columns|full[- ]bleed|overlapping|balance)\b/i,
    values: [
      ['asymmetric', /\basymmetr(?:y|ic(?:al)?)\b/i],
      ['symmetric', /\bsymmetr(?:y|ic(?:al)?)\b/i],
      ['generous whitespace', /\b(?:generous|lots of|more|plenty of) (?:white ?space|negative space|room|air)\b/i],
      ['strict grid', /\b(?:strict|rigid|tight|swiss) grids?\b/i],
      ['broken grid', /\b(?:broken|loose) grids?\b/i],
      ['full-bleed', /\bfull[- ]bleed\b/i],
      ['layered', /\b(?:layered|overlapping)\b/i],
      ['centred', /\bcent(?:red|ered)\b/i],
      ['visual rhythm', /\brhythm\b/i],
    ],
  },
  complexity: {
    cue: /\b(?:simple|simplistic|minimal(?:ist|ism)?|maximal(?:ist|ism)?|busy|clean|rich|intricate|dense|sparse|ornate|complex|plain|bare|cluttered)\b/i,
    values: [
      ['simplistic', /\b(?:simplistic|overly simple|too simple|plain|bare|basic)\b/i],
      ['minimal', /\b(?:minimal(?:ist|ism)?|clean|sparse|restrained)\b/i],
      ['maximal', /\b(?:maximal(?:ist|ism)?|ornate|lavish)\b/i],
      ['rich', /\b(?:rich|intricate|layered|complex|dense|detailed)\b/i],
      ['busy', /\b(?:busy|cluttered|noisy)\b/i],
    ],
  },
  imagery: {
    cue: /\b(?:photo(?:graph(?:y|s)?|s)?|illustrat(?:ion|ions|ed)|3d|renders?|icons?|iconography|stock (?:photos?|images?)|hand[- ]drawn|abstract shapes?|patterns?)\b/i,
    values: [
      // before 'photography': "never use stock photography" is about stock, not about photographs
      ['stock imagery', /\bstock[- ](?:photo(?:graph(?:y|s)?|s)?|images?|imagery|illustrations?)\b/i],
      ['photography', /\bphoto(?:graph(?:y|s)?|s)?\b/i],
      ['illustration', /\billustrat(?:ion|ions|ed)\b/i],
      ['hand-drawn', /\bhand[- ]drawn\b/i],
      ['3d', /\b3d\b|\brenders?\b/i],
      ['abstract shapes', /\babstract (?:shapes?|forms?)\b/i],
      ['iconography', /\bicons?|iconography\b/i],
      ['patterns', /\bpatterns?\b/i],
    ],
  },
  tone: {
    cue: /\b(?:feels?|looks?|vibe|tone|style|aesthetic|corporate|playful|editorial|brutalis[mt]|luxur(?:y|ious)|friendly|clinical|whimsical|retro|vintage|modernist|swiss|bauhaus|futuristic|organic|elegant|quirky|punk|art deco|memphis|y2k|techy|serious)\b/i,
    values: [
      ['corporate', /\bcorporate\b/i],
      ['playful', /\bplayful|whimsical|quirky|fun\b/i],
      ['editorial', /\beditorial|magazine\b/i],
      ['brutalist', /\bbrutalis[mt]\b/i],
      ['luxury', /\bluxur(?:y|ious)|premium|high-end\b/i],
      ['warm', /\b(?:warm|friendly|approachable|human)\b/i],
      ['clinical', /\b(?:clinical|cold|sterile)\b/i],
      ['technical', /\b(?:technical|techy|engineering)\b/i],
      ['retro', /\b(?:retro|vintage|nostalgic)\b/i],
      ['modernist', /\b(?:modernist|swiss|bauhaus|international style)\b/i],
      ['futuristic', /\bfuturistic|sci-?fi\b/i],
      ['organic', /\borganic|natural\b/i],
      ['elegant', /\belegant|refined|sophisticated\b/i],
      ['art deco', /\bart deco\b/i],
      ['memphis', /\bmemphis\b/i],
      ['y2k', /\by2k\b/i],
      ['punk', /\bpunk|zine\b/i],
      ['serious', /\bserious|sober|formal\b/i],
    ],
  },
  motion: {
    cue: /\b(?:animat(?:ion|ions|ed)|motion|transitions?|micro-?interactions?|parallax)\b/i,
    values: [
      ['subtle motion', /\b(?:subtle|gentle|minimal) (?:motion|animation|transitions?)\b/i],
      ['bold motion', /\b(?:bold|lots of|heavy|dramatic) (?:motion|animation)\b/i],
      ['parallax', /\bparallax\b/i],
      ['animation', /\banimat(?:ion|ions|ed)|motion|transitions?\b/i],
    ],
  },
  detail: {
    cue: /\b(?:level of detail|polish(?:ed)?|rough|sketchy|refined|pixel[- ]perfect|finished|unfinished|lo-?fi|hi-?fi)\b/i,
    values: [
      ['rough', /\b(?:rough|sketchy|lo-?fi|unfinished)\b/i],
      ['polished', /\b(?:polish(?:ed)?|refined|pixel[- ]perfect|finished|hi-?fi)\b/i],
    ],
  },
  hierarchy: {
    cue: /\b(?:hierarchy|emphasis|focal point|scale contrast|headline size|what reads first)\b/i,
    values: [
      ['strong hierarchy', /\b(?:strong|clear|dramatic) (?:hierarchy|scale contrast|emphasis)\b/i],
      ['flat hierarchy', /\b(?:flat|even|subtle) hierarchy\b/i],
    ],
  },
  texture: {
    cue: /\b(?:grain|noise|textures?|paper|gritty|glossy|flat design|tactile)\b/i,
    values: [
      ['grain', /\bgrain(?:y)?|noise\b/i],
      ['paper', /\bpaper\b/i],
      ['glossy', /\bglossy|shiny\b/i],
      ['flat', /\bflat design|flat\b/i],
      ['tactile', /\btactile|gritty\b/i],
    ],
  },
  accessibility: {
    cue: /\b(?:accessib(?:le|ility)|contrast ratio|wcag|legib(?:le|ility)|readab(?:le|ility)|dyslexi[ac]-friendly|screen readers?)\b/i,
    values: [
      ['wcag aa', /\bwcag\s*(?:2(?:\.\d)?)?\s*aa\b/i],
      ['wcag aaa', /\bwcag\s*(?:2(?:\.\d)?)?\s*aaa\b/i],
      ['high legibility', /\blegib(?:le|ility)|readab(?:le|ility)\b/i],
      ['accessible', /\baccessib(?:le|ility)\b/i],
    ],
  },
  workflow: {
    cue: /\b(?:moodboards?|sketch(?:es)?|wireframes?|questions? first|references? first|iterat(?:e|ion)|variations?|options|rounds?)\b/i,
    values: [
      ['references first', /\breferences? first|start(?:ing)? (?:from|with) references?\b/i],
      ['questions first', /\bquestions? first|ask (?:me )?(?:questions )?first\b/i],
      ['many variations', /\b(?:many|lots of|several|more) (?:variations?|options)\b/i],
      ['few variations', /\b(?:one|a single|fewer|few) (?:variations?|options?|direction)\b/i],
      ['moodboard', /\bmoodboards?\b/i],
      ['sketches', /\bsketch(?:es)?|wireframes?\b/i],
    ],
  },
  'ai-involvement': {
    cue: /\b(?:ai|you) (?:do|design|make|draw|decide)|(?:do it|design it|make it) for me|my own hand|suggest only|just (?:generate|make)|let me (?:draw|design|decide)\b/i,
    values: [
      ['ai leads', /\b(?:do it|design it|make it) for me|just (?:generate|make)|(?:ai|you) (?:design|decide)\b/i],
      ['person leads', /\bmy own hand|suggest only|let me (?:draw|design|decide)|don'?t design (?:it )?for me\b/i],
    ],
  },
};

const AVOID = /\b(?:hate|hated|dislike|disliked|don'?t (?:like|want|love)|do not (?:like|want)|not (?:a fan of|into)|can'?t stand|avoid|avoiding|never|no|no more|less|stop using|tired of|sick of|without|rather not|too|overly|reject(?:ed)?|turn(?:ed)? down|instead of)\b/i;

export interface FacetReading {
  facet: Facet;
  value: string;
  polarity: 'prefer' | 'avoid';
  /** a named font or colour, when the words name one ("Fraunces", "#0b3d91") */
  specific?: string;
}

/**
 * Which facet a sentence is about, with its value and polarity. Null when it is about none of them.
 *
 * Polarity is read from the words just BEFORE the value, inside the same clause: "too corporate" avoids, "more
 * expressive typography" prefers, and "this feels too corporate, I prefer warmth" avoids corporate — the "prefer"
 * belongs to the next clause and the next value.
 */
const SHARED_WITH_LANGUAGE: ReadonlySet<Facet> = new Set<Facet>(['complexity', 'tone', 'detail']);
const ABOUT_LANGUAGE = /\b(?:explanations?|explain(?:ed|ing|s)?|words?|wording|language|jargon|sentences?|prose|writing|terms|vocabulary|answers?|replies|responses?|definitions?)\b/i;
const ABOUT_LOOKS = /\b(?:designs?|layouts?|visuals?|looks?|aesthetics?|posters?|logos?|brand(?:ing)?|pages?|screens?|interfaces?|ui|slides?|decks?|graphics?|illustrations?|images?|imagery|typography|fonts?|type|colou?rs?|palettes?|compositions?|websites?|sites?|apps?|headlines?|copy)\b/i;

export function creativeFacetOf(text: string): FacetReading | null {
  if (!text) return null;
  let best: { facet: Facet; value: string; cued: boolean; index: number } | null = null;
  for (const facet of FACETS) {
    const lex = LEXICON[facet];
    for (const [value, re] of lex.values) {
      const m = re.exec(text);
      if (!m) continue;
      // A value in a sentence cued for its own facet beats one that merely shares a word with another facet; between
      // equals, the earlier mention is what the sentence is about.
      const cued = lex.cue.test(text);
      if (!best || (cued && !best.cued) || (cued === best.cued && m.index < best.index)) best = { facet, value, cued, index: m.index };
      break;
    }
  }
  if (!best) return null;
  // "explanations in plain words" is about language, not a design's complexity or tone: these facets share their
  // words with how people talk about writing, so a sentence about language reads as none of them
  if (SHARED_WITH_LANGUAGE.has(best.facet) && ABOUT_LANGUAGE.test(text) && !ABOUT_LOOKS.test(text)) return null;
  const lead = text.slice(Math.max(0, best.index - 40), best.index);
  const clause = lead.split(/[.;!?]|,\s|\bbut\b|\band\b/i).pop() ?? '';
  const polarity: 'prefer' | 'avoid' = AVOID.test(clause) ? 'avoid' : 'prefer';
  const specific = specificOf(text, best.facet);
  return { facet: best.facet, value: best.value, polarity, ...(specific ? { specific } : {}) };
}

/**
 * Which values of a facet exclude one another. A request for a value in a different family overrules a remembered
 * one ("geometric sans" against "serif"); a request for a qualifier ("editorial") combines with it instead. Tone,
 * imagery and texture values each stand alone: asking for "playful" sets a remembered "editorial" tone aside.
 */
const EXCLUSIVE: Partial<Record<Facet, string[][][]>> = {
  typography: [
    [['serif', 'slab serif', 'didone'], ['sans-serif', 'grotesque', 'geometric', 'humanist'], ['monospace'], ['script']],
    [['large type'], ['small type']],
  ],
  color: [[['monochrome'], ['vibrant', 'neon'], ['pastel'], ['muted', 'earthy']], [['warm'], ['cool']]],
  composition: [[['asymmetric'], ['symmetric', 'centred']], [['strict grid'], ['broken grid']]],
  complexity: [[['minimal', 'simplistic'], ['maximal', 'rich', 'busy']]],
  detail: [[['rough'], ['polished']]],
  hierarchy: [[['strong hierarchy'], ['flat hierarchy']]],
  motion: [[['subtle motion'], ['bold motion']]],
  workflow: [[['references first'], ['questions first']], [['many variations'], ['few variations']]],
  'ai-involvement': [[['ai leads'], ['person leads']]],
};
const EACH_ALONE: ReadonlySet<string> = new Set(['tone', 'imagery', 'texture']);

/** Whether two values of one facet exclude each other. */
export function conflicts(facet: string, a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y || x === y) return false;
  if (EACH_ALONE.has(facet)) {
    const known = new Set((LEXICON[facet as Facet]?.values ?? []).map(([v]) => norm(v)));
    return known.has(x) && known.has(y);
  }
  for (const group of EXCLUSIVE[facet as Facet] ?? []) {
    const fx = group.findIndex((fam) => fam.some((v) => norm(v) === x));
    const fy = group.findIndex((fam) => fam.some((v) => norm(v) === y));
    if (fx >= 0 && fy >= 0 && fx !== fy) return true;
  }
  return false;
}

/** Whether two values sit in the same family (a request for "didone" is a request in the serif family). */
function sameFamily(facet: string, a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (x === y) return true;
  for (const group of EXCLUSIVE[facet as Facet] ?? []) {
    const fam = group.find((f) => f.some((v) => norm(v) === x));
    if (fam && fam.some((v) => norm(v) === y)) return true;
  }
  return false;
}

/** A named face ("Fraunces", "Söhne Breit") or a hex colour, when the words name one. */
function specificOf(text: string, facet: Facet): string | undefined {
  if (facet === 'color') {
    const hex = /#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/i.exec(text);
    return hex ? hex[0].toLowerCase() : undefined;
  }
  if (facet === 'typography') {
    const quoted = /[“"']([A-Z][\p{L}\d ]{1,30})[”"']/u.exec(text);
    if (quoted) return quoted[1].trim();
    const named = /\b([A-Z][\p{L}\d]+(?: [A-Z][\p{L}\d]+){0,2}) (?:font|typeface|type)\b/u.exec(text);
    if (named && !/^(?:The|A|An|This|That|My|Your|Our|Serif|Sans)$/.test(named[1])) return named[1];
  }
  return undefined;
}

/** A facet value written the way a person reads it. */
export function sayPreference(p: { facet?: string; value?: string; polarity?: string }): string {
  const v = (p.value ?? '').trim();
  const f = p.facet && p.facet in FACET_NAMES ? FACET_NAMES[p.facet as Facet].toLowerCase() : '';
  const what = f && !v.includes(f) && p.facet !== 'tone' && p.facet !== 'complexity' ? `${v} ${f === 'typography' ? 'type' : f}` : v;
  return p.polarity === 'avoid' ? `avoids ${what}` : `likes ${what}`;
}

/** Whether two readings are the same claim: same facet, same value, same polarity. */
export function sameReading(a: { facet?: string; value?: string; polarity?: string }, b: { facet?: string; value?: string; polarity?: string }): boolean {
  return !!a.facet && a.facet === b.facet && norm(a.value) === norm(b.value) && (a.polarity ?? 'prefer') === (b.polarity ?? 'prefer');
}

function norm(s: unknown): string {
  return typeof s === 'string' ? s.toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim() : '';
}

// ── using it ────────────────────────────────────────────────────────

/** A creative memory as the plan takes it. */
export interface CreativePreference {
  id: string;
  label: string;
  facet: string;
  value: string;
  polarity: 'prefer' | 'avoid';
  stage: Stage;
  confidence: number;
  /** where it applies: decided for this project, a brand standard, an organisation's rule, or the person's taste */
  scope: 'personal' | 'project' | 'brand' | 'org';
  specific?: string;
  reason?: string;
  /** a protected organisation or brand rule */
  protected?: boolean;
  /**
   * An organisation's rule in the words it was written in. The facet reading is lossy ("never use stock photography
   * of people at laptops" reads as avoid stock imagery), and a rule is carried as written, never as a paraphrase.
   */
  words?: string;
  /** how much evidence: distinct pieces of their own work */
  contexts?: number;
}

export type DirectionMode = 'informed' | 'offered' | 'explore';

export interface ExplorationPlan {
  /** one per direction, in the order they will be made */
  modes: DirectionMode[];
  /** decided for this project, brand standards and organisation rules: honoured in every direction */
  honour: CreativePreference[];
  /** personal preferences an 'informed' direction may draw on, as qualities */
  inform: CreativePreference[];
  /** developing preferences: offered as one option, labelled, never assumed */
  offer: CreativePreference[];
  /** things they have said or shown they avoid */
  avoid: CreativePreference[];
  /** remembered preferences the current request overrules, and why */
  overridden: { pref: CreativePreference; by: string }[];
  /** the qualities 'explore' directions are to step away from */
  beyond: string[];
  /** what the plan did, in sentences built only from the above */
  reasons: string[];
}

/** Words that ask for something new: every personal preference goes behind the request. */
const NOVELTY = /\b(?:something (?:completely |totally |entirely )?(?:new|different|unexpected|unfamiliar)|surprise me|unfamiliar|out of my comfort zone|break (?:from|with) my (?:usual|style)|not my usual|new direction|never tried|experiment(?:al)?|ignore my (?:usual|preferences|taste)|fresh take|wild)\b/i;

export function asksForNovelty(request: string): boolean {
  return NOVELTY.test(request);
}

/**
 * Does the request overrule this preference? It does when it names a different value in the same facet ("geometric
 * sans" against a remembered "serif"), or asks for exactly what the preference avoids.
 */
export function overruledBy(request: string, p: CreativePreference): string | null {
  if (!request) return null;
  const lex = LEXICON[p.facet as Facet];
  if (!lex) return null;
  for (const [value, re] of lex.values) {
    const m = re.exec(request);
    if (!m) continue;
    const lead = request.slice(Math.max(0, m.index - 40), m.index).split(/[.;!?]|,\s|\bbut\b/i).pop() ?? '';
    const asked = !AVOID.test(lead);
    if (p.polarity === 'prefer' && asked && conflicts(p.facet, p.value, value)) return `the request asks for ${value}`;
    // asking for the very thing they usually avoid — not merely repeating the avoidance
    if (p.polarity === 'avoid' && asked && sameFamily(p.facet, p.value, value)) return `the request asks for ${value}`;
  }
  return null;
}

export interface PlanOptions {
  /** how many directions are about to be made */
  directions: number;
  mode: MemoryMode;
  /** varies which directions draw on memory between generations; any integer */
  seed: number;
}

export function explorationPlan(prefs: readonly CreativePreference[], request: string, opts: PlanOptions): ExplorationPlan {
  const n = Math.max(1, Math.min(12, Math.floor(opts.directions) || 1));
  const plan: ExplorationPlan = { modes: [], honour: [], inform: [], offer: [], avoid: [], overridden: [], beyond: [], reasons: [] };
  if (opts.mode === 'off') {
    plan.modes = Array.from({ length: n }, () => 'explore');
    // A protected organisation rule is governance, not the person's memory: their switches do not turn it off (the
    // policy lets only such rules through when their memory is off — lib/memory/policy.ts isGovernance).
    plan.honour = prefs.filter((p) => p.protected === true && p.scope !== 'personal');
    plan.reasons.push(plan.honour.length ? 'Memory is off for this work; only protected organisation rules apply.' : 'Memory is off for this work.');
    return plan;
  }
  const novelty = asksForNovelty(request);
  const personalAllowed = opts.mode !== 'no-history';

  for (const p of prefs) {
    if (p.scope !== 'personal') {
      // Decided for this work, or a standard it must meet. Even so the request may change a project decision (the
      // person is the one who made it) — but not a protected organisation rule, which needs authority to change.
      const by = p.protected ? null : overruledBy(request, p);
      if (by) plan.overridden.push({ pref: p, by });
      else plan.honour.push(p);
      continue;
    }
    if (!personalAllowed) continue;
    if (STAGE_RANK[p.stage] < STAGE_RANK.developing) continue; // kept, shown on the account page, never used
    const by = overruledBy(request, p);
    if (by) {
      plan.overridden.push({ pref: p, by });
      continue;
    }
    if (p.polarity === 'avoid') {
      // An avoidance they stated is respected even in exploration; an inferred one is relaxed when they ask for novelty.
      if (novelty && p.stage !== 'explicit') plan.overridden.push({ pref: p, by: 'the request asks for something new' });
      else plan.avoid.push(p);
      continue;
    }
    if (novelty) {
      plan.beyond.push(quality(p));
      plan.overridden.push({ pref: p, by: 'the request asks for something new' });
      continue;
    }
    if (p.stage === 'developing') plan.offer.push(p);
    else plan.inform.push(p);
  }

  // How many directions may draw on memory: never more than half of a set; one, at most, from developing preferences
  // alone; a single direction draws on an explicit or established preference and nothing weaker.
  let informed = 0;
  if (plan.inform.length) informed = n === 1 ? 1 : Math.floor(n / 2);
  else if (plan.offer.length && n >= 3) informed = 1;
  const informedModes: DirectionMode[] = plan.inform.length ? ['informed'] : ['offered'];
  const start = ((opts.seed % n) + n) % n;
  const modes: DirectionMode[] = Array.from({ length: n }, () => 'explore');
  for (let i = 0; i < informed; i++) modes[(start + i * 2) % n] = informedModes[0];
  // A collision (n small) leaves fewer informed than planned, never more.
  plan.modes = modes;

  for (const p of [...plan.inform, ...plan.offer]) {
    const q = quality(p);
    if (!plan.beyond.includes(q)) plan.beyond.push(q);
  }

  const k = plan.modes.filter((m) => m !== 'explore').length;
  if (novelty) plan.reasons.push('The request asks for something new, so no direction leans on what they have liked before.');
  else if (k) plan.reasons.push(`${k} of ${n} direction${n === 1 ? '' : 's'} may draw on what they have shown they like; ${n - k} deliberately explore${n - k === 1 ? 's' : ''} beyond it.`);
  else if (plan.inform.length || plan.offer.length) plan.reasons.push('Their preferences are offered, not applied, in this set.');
  if (plan.overridden.length) plan.reasons.push(`${plan.overridden.length} remembered preference${plan.overridden.length === 1 ? ' is' : 's are'} set aside because of what they asked for now.`);
  if (!personalAllowed) plan.reasons.push('Their earlier preferences are not used for this project.');
  return plan;
}

/** A preference as a quality a prompt may use: the value, never a specific font or colour. */
export function quality(p: Pick<CreativePreference, 'facet' | 'value' | 'polarity'>): string {
  const f = p.facet === 'typography' ? ' type' : p.facet === 'color' ? ' colour' : '';
  return `${p.value}${f && !p.value.includes(f.trim()) ? f : ''}`;
}

/**
 * The plan as lines for a creative model's prompt. Everything here is CONTEXT, introduced as such, and the request is
 * said to outrank it — the same framing the Mind Graph block uses, because a model reading confident lines about a
 * person treats them as settled.
 */
export function creativeMemoryLines(plan: ExplorationPlan, opts: { authority?: string | null } = {}): string {
  // Nothing remembered applies: no block at all (a direction plan "beyond" nothing says nothing).
  if (!plan.honour.length && !plan.inform.length && !plan.offer.length && !plan.avoid.length && !plan.overridden.length) return '';
  const lines: string[] = [];
  const say = (p: CreativePreference) => {
    const why = p.reason ? ` — ${oneLine(neutralise(p.reason), 120)}` : '';
    if (p.words && p.scope === 'org') return `“${oneLine(neutralise(p.words), 160)}”${why}`;
    const what = p.scope === 'personal' ? quality(p) : `${quality(p)}${p.specific ? ` (${p.specific})` : ''}`;
    return `${p.polarity === 'avoid' ? 'avoid ' : ''}${what}${why}`;
  };
  const decided = plan.honour.filter((p) => p.scope === 'project');
  const standards = plan.honour.filter((p) => p.scope !== 'project');
  if (decided.length) lines.push(`Decided for this project (honour these): ${decided.map(say).join('; ')}.`);
  if (standards.length) {
    lines.push(
      `Brand and organisation standards${opts.authority ? ` (authoritative source: ${opts.authority})` : ''}: ${standards
        .map((p) => `${say(p)}${p.protected ? ' [protected]' : ''}`)
        .join('; ')}.`
    );
  }
  if (plan.inform.length) {
    lines.push(
      `Across their own earlier work they have shown they like: ${plan.inform.map(say).join('; ')}. Inform, never impose: this is a reading of past work, not a brief.`
    );
  }
  if (plan.offer.length) lines.push(`Possibly developing (offer as one option among several; never assume): ${plan.offer.map(say).join('; ')}.`);
  if (plan.avoid.length) lines.push(`They tend to avoid: ${plan.avoid.map((p) => quality(p)).join('; ')} — respect this unless the request asks for it.`);
  if (plan.overridden.length) {
    lines.push(`Set aside for this request: ${plan.overridden.map((o) => `${quality(o.pref)} (${o.by})`).join('; ')}.`);
  }
  const n = plan.modes.length;
  const away = plan.beyond.length ? `somewhere other than ${plan.beyond.join(', ')} — different typography, colour and composition, not a variation of them` : '';
  const leans = plan.modes.some((m) => m !== 'explore');
  if (n > 1 && (leans || away)) {
    // (every direction exploring with nothing to go beyond is no plan at all: memory off, or nothing personal known)
    const order = plan.modes.map((m, i) => `${i + 1} ${m === 'informed' ? 'may draw on their taste' : m === 'offered' ? 'may offer a developing preference' : 'explores beyond it'}`);
    lines.push(`Direction plan: ${order.join(', ')}.${away && plan.modes.includes('explore') ? ` A direction that explores goes deliberately ${away}.` : ''}`);
  } else if (plan.modes[0] === 'informed' || plan.modes[0] === 'offered') {
    // one direction: it may lean on their taste, and is still asked to go somewhere new in one respect
    lines.push('Draw on what they like, and still take one quality somewhere they have not been before.');
  } else if (away) {
    lines.push(`This direction goes deliberately ${away}.`);
  }
  if (lines.length) {
    lines.push('Never treat earlier work as a template. Never reuse a particular font, colour or layout from another project unless it was decided for this one.');
  }
  return lines.length ? `Creative memory (context, not rules — what they ask for now outranks all of it):\n${lines.map((l) => `- ${l}`).join('\n')}` : '';
}

/**
 * What has already been answered for this brand or project, so discovery does not ask it again. Only decided things
 * (project and brand scope, explicit or established) — a developing preference is a reason to ASK, not to skip.
 */
export function alreadyAnswered(prefs: readonly CreativePreference[]): { facet: string; answer: string }[] {
  const out = new Map<string, string>();
  for (const p of prefs) {
    if (p.scope === 'personal') continue;
    if (STAGE_RANK[p.stage] < STAGE_RANK.established) continue;
    if (!out.has(p.facet)) out.set(p.facet, `${p.polarity === 'avoid' ? 'avoid ' : ''}${p.value}${p.specific ? ` (${p.specific})` : ''}`);
  }
  return [...out].map(([facet, answer]) => ({ facet, answer }));
}
