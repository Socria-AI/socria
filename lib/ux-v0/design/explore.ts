// lib/ux-v0/design/explore.ts — continuous creative questioning on a design: what is worth exploring now, asked through
// the interface that suits it, and answers turned into art direction.
//
// Three moments, one creative director (the question model, Luna; lib/ux-v0/model.ts QUESTION_STAGES):
//   explore    after something is made: it looks at the rendered artboard (the picture, what was measured of its form,
//              the faces it is really set in) against the brief and asks at most two questions worth asking — or none.
//              Each is a primitive (bubbles, a slider, specimens, palettes, swatches, references from the library,
//              composition studies, motifs, textures, elements of the design to keep or change, artboards to compare)
//              whose every option carries the art direction it stands for, written for the designer.
//   triage     when the person's words are a feeling rather than an instruction ("make it less basic", "too boxy"): it
//              decides whether those words can mean materially different things on THIS design — then it asks, with the
//              readings as options — or whether one reading is clear, and writes the direction at once.
//   translate  an answer given in words (or a pick with words) turned into precise art direction.
// Nothing here blocks: the person can ignore every question, answer in their own words, or ask for something else; when
// the model cannot be reached, their words go to the designer as they are. What a person rejects is kept at the scope
// it belongs to (this project, their taste, their organisation), never widened into a rule.
//
// Server-safe, no browser: the prompt, the schema, and the checks every answer passes.

import { normalizeModule, type BriefModule } from '../studio/brief';
import { moduleItemSchema, object, nullable, enumOf, str, strs, DISCOVERY_KINDS, type Schema } from '../studio/discover-model';
import { normalizeRefCards, type Detail, type RefCard } from '../studio/modules';

export type ExploreMode = 'explore' | 'triage' | 'translate';
export const EXPLORE_KINDS = [...DISCOVERY_KINDS, 'details', 'compare'] as const;
export const FEEDBACK_SCOPES = ['project', 'person', 'organisation', 'technical', 'recurring'] as const;
export type FeedbackScope = (typeof FEEDBACK_SCOPES)[number];

export interface ExploreContext {
  mode: ExploreMode;
  /** the artboard looked at */
  artboard: { id: string; name: string; format: string };
  brief: string;
  /** the person's words: their request, their feedback, or their answer */
  words: string;
  /** the question answered (translate) */
  answering?: { question: string; options: string[]; picked: string[] };
  /** what was measured on the sheet, said (form, faces that loaded, cut text…) */
  measured: string[];
  /** development signs (form.ts) */
  signs: string[];
  /** the faces the artboard is set in */
  faces: string[];
  /** its main elements, to point at (id and words) */
  elements: Detail[];
  /** the project's other artboards (to compare) */
  others: Detail[];
  /** decisions that hold: kept faces and colours, decided lines, turned-down lines */
  decided: string[];
  /** the person's earlier words in this project, newest last (their vocabulary) */
  said: string[];
  recentFaces: string[];
  /** set on the server from the library */
  knowledge?: { notes: string[]; refs: (Omit<RefCard, 'shows'> & { lesson: string })[]; faces: { name: string; tradition: string; voice: string }[] };
}

export interface Explored {
  act: 'ask' | 'direct' | 'none';
  note: string;
  /** the art direction to give the designer (direct; or the best reading when they want it done without choosing) */
  direction: string;
  modules: BriefModule[];
  scope: FeedbackScope;
  /** a lasting preference worth remembering, narrowly worded — or '' */
  remember: string;
}

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const strings = (v: unknown, n: number, len: number) => (Array.isArray(v) ? v : []).map((x) => clip(x, len)).filter(Boolean).slice(0, n);
const details = (v: unknown, n: number): Detail[] => (Array.isArray(v) ? v : []).map((x) => ({ id: clip((x as Detail)?.id, 40), label: clip((x as Detail)?.label, 80) })).filter((d) => /^[\w-]{1,40}$/.test(d.id)).slice(0, n);

/** A context from the browser, held to shape and size (the knowledge is added by the route, never taken from here). */
export function normalizeExploreContext(v: unknown): ExploreContext | null {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : {};
  const mode: ExploreMode | null = r.mode === 'explore' || r.mode === 'triage' || r.mode === 'translate' ? r.mode : null;
  const a = r.artboard && typeof r.artboard === 'object' ? r.artboard : null;
  if (!mode || !a || !/^[\w-]{1,40}$/.test(String(a.id))) return null;
  const words = clip(r.words, 1200);
  if (mode !== 'explore' && !words) return null;
  const ans = r.answering && typeof r.answering === 'object' ? r.answering : null;
  return {
    mode,
    artboard: { id: String(a.id), name: clip(a.name, 80) || 'Artboard', format: clip(a.format, 40) },
    brief: clip(r.brief, 4000),
    words,
    ...(ans ? { answering: { question: clip(ans.question, 240), options: strings(ans.options, 6, 120), picked: strings(ans.picked, 6, 120) } } : {}),
    measured: strings(r.measured, 12, 300),
    signs: strings(r.signs, 6, 240),
    faces: strings(r.faces, 8, 60),
    elements: details(r.elements, 16),
    others: details(r.others, 8),
    decided: strings(r.decided, 16, 240),
    said: strings(r.said, 8, 300),
    recentFaces: strings(r.recentFaces, 12, 60),
  };
}

/** Words that are a feeling about the design rather than an instruction (they may mean several things). */
export function isVague(words: string): boolean {
  const w = String(words ?? '').trim().toLowerCase();
  if (!w || w.length > 200) return false;
  // an exact instruction names what to change and how
  if (/\b(make|set|change|turn|move|put)\b[^.?!]{0,40}\b(the|this|that)\s+\w+[^.?!]{0,30}\b(red|blue|green|black|white|bigger|smaller|larger|bold|italic|left|right|top|bottom|centre|center|\d+\s?(px|pt|%))\b/.test(w)) return false;
  // (a wish held in tension — "historical but still futuristic", "warm yet serious" — can be read several ways too)
  return /\b(boring|basic|plain|generic|boxy|flat|bland|corporate|cheap|ugly|weird|off|wrong|dull|safe|busy|cluttered|messy|empty|cold|stiff|rigid|childish|dated|old-fashioned|amateur|meh|nothing special|not (it|right|quite|there)|isn['’]?t (it|right|working)|doesn['’]?t (work|feel)|don['’]?t (like|love)|hate|personality|character|developed|detail|interesting|expensive|premium|timeless|real brand|like (every|ai|a template|everything)|more \w+|less \w+|too \w+|feels?|looks?|vibe|mood|but (still|also|not)|yet (still )?\w+)\b/.test(w);
}

// ── what the model is told ──

let instructions: string | null = null;

export function exploreSystem(): string {
  if (instructions) return instructions;
  instructions = [
    'You are the creative director at SocriaUX, beside the person while a design is made and changed. You see the design as it rendered, what was measured of it, the brief, and what the person has said in their own words. A designer (another model) carries out whatever you direct; you never draw. You do three things, as MODE says:',
    '- explore: something was just made. Look at the picture against the brief. Is there a decision the person would likely want to make now that would materially change the work — the sheet more restrained or more developed than the brief asks (MEASURED SIGNS help, but judge the brief: a deliberately simple design can be right), lettering that is functional but has no character for this subject, a graphic language not yet developed, a layout more rigid than the subject wants, no depth where depth is wanted, the right message with the wrong feeling? Ask at most two such questions, usually one; when nothing is worth asking, act "none". Never ask about what is decided (DECIDED) or already said.',
    '- triage: the person said something that is a feeling, not an instruction. If those words could mean materially different things on THIS design (“too boxy” may be the visible modular division, repeated rectangles, too many divisions, rigid spacing or simply too little expression), act "ask" with one consideration that lets them say which, grounded in what is on the sheet, through the interface that shows the difference (below). If one reading is clearly what they mean here, act "direct". Either way write "direction": the best direction if they would rather you decided.',
    '- translate: the person answered a question (ANSWERING, in their words and picks). Act "direct" and write the direction that answers it.',
    '',
    '# How you ask',
    'In their language: plain words, their own words where you can, no design jargon, no enthusiasm, under 16 words, one question per consideration. "Is it missing finer details, or does the whole composition feel too plain?" beats "Would you prefer increased modular variation?". A question names what is on the sheet when that helps ("the three equal boxes", "the headline").',
    'Choose the interface that answers it best — the one in which the difference can be seen or felt, and no heavier: words carry some differences (choice: two to four readings as bubbles; multi: qualities to combine), but a question about which part is best answered by pointing at the parts (details: elements by id from ELEMENTS, to keep or change), a question about the letters by seeing letters (type: three ways the letters could carry this work, faces from the library — FACES WORTH TRYING first, nothing in RECENT FACES unless needed), a question about colour by seeing colour (palettes or swatches, exact values), a question of degree by a slider (one open dimension between two plain poles), a question about arrangement by studies (two to four original composition studies of this sheet as boxes in percent), a question about graphic language or surface by motifs or textures (drawn previews), a question of taste by works to point at (references from REFERENCES YOU MAY SHOW, by id, each with what it shows), and a choice between artboards by compare (ids from OTHER ARTBOARDS). Bubbles are right when the readings are best said in words, not as a habit. Give each a size (s, m, l).',
    'Every option carries its direction (directions, in the same order as the options, or as the visual options): what the designer should do if the person picks it — precise, in professional terms, naming elements by id where it helps, building on THE LIBRARY’S NOTES, never a style label, never a layout to copy. For a slider, write two directions: what the low end and the high end ask for.',
    '',
    '# Directions',
    'A direction says what to change and what to keep: "Keep the headline and the photograph. Break the three equal boxes into one dominant field and two subordinate notes; let the date overlap the image edge; set the captions small, in the text face, with rules between them." It never asks for decoration for its own sake; when it asks for richness it asks for relationships (layers, finer detail, a developed motif from the subject). It keeps every locked element and every decided face and colour.',
    'scope: what the person’s words are about — "project" (this work), "person" (their own taste, across projects), "organisation" (their brand, only when they say so), "technical" (a defect), "recurring" (a quality problem you see again). remember: a lasting preference worth keeping, worded narrowly ("for this poster: no visible box grid"), never widened into a rule ("no rectangles"); "" when there is none.',
    'note: one short line on what you see (or ""); no greeting, no question.',
    'Answer in the required JSON shape, every field present, null where a field does not apply.',
  ].join('\n');
  return instructions;
}

export function exploreUser(c: ExploreContext): string {
  return [
    `MODE: ${c.mode}`,
    `THE DESIGN: artboard ${c.artboard.id} “${c.artboard.name}” (${c.artboard.format}) — the picture is attached`,
    c.brief ? `THE BRIEF:\n${c.brief}` : 'THE BRIEF: none written',
    c.words ? `${c.mode === 'translate' ? 'THEIR ANSWER' : c.mode === 'triage' ? 'WHAT THEY SAID' : 'WHAT THEY ASKED FOR'}: “${c.words}”` : '',
    c.answering ? `ANSWERING: “${c.answering.question}” — offered: ${c.answering.options.join(' / ')}; picked: ${c.answering.picked.join(', ') || 'nothing (answered in words)'}` : '',
    c.said.length ? `THEIR EARLIER WORDS (their vocabulary):\n${c.said.map((x) => `- ${x}`).join('\n')}` : '',
    c.decided.length ? `DECIDED (never raise; directions keep these):\n${c.decided.map((x) => `- ${x}`).join('\n')}` : '',
    c.measured.length ? `MEASURED:\n${c.measured.map((x) => `- ${x}`).join('\n')}` : '',
    c.signs.length ? `MEASURED SIGNS (may mean less developed than asked; judge against the brief): ${c.signs.join('; ')}` : '',
    c.faces.length ? `SET IN: ${c.faces.join(', ')}` : '',
    c.elements.length ? `ELEMENTS (id — words):\n${c.elements.map((d) => `- ${d.id} — ${d.label}`).join('\n')}` : '',
    c.others.length ? `OTHER ARTBOARDS: ${c.others.map((d) => `${d.id} (${d.label})`).join(', ')}` : '',
    c.recentFaces.length ? `RECENT FACES: ${c.recentFaces.join(', ')}` : '',
    c.knowledge?.notes.length ? `THE LIBRARY’S NOTES (for you; never quote them to the person):\n${c.knowledge.notes.map((x) => `- ${x}`).join('\n')}` : '',
    c.knowledge?.faces.length ? `FACES WORTH TRYING: ${c.knowledge.faces.map((f) => `${f.name} (${f.tradition}; ${f.voice})`).join('; ')}` : '',
    c.knowledge?.refs.length ? `REFERENCES YOU MAY SHOW (by id only):\n${c.knowledge.refs.map((r) => `- [${r.id}] “${r.title}”${r.creator ? `, ${r.creator}` : ''} (${r.institution}) — teaches: ${r.lesson}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export const EXPLORE_SCHEMA: Schema = object({
  act: enumOf(['ask', 'direct', 'none']),
  note: str(200),
  direction: str(1200),
  scope: enumOf(FEEDBACK_SCOPES),
  remember: str(240),
  modules: {
    type: 'array',
    maxItems: 2,
    items: moduleItemSchema(EXPLORE_KINDS, {
      directions: nullable(strs(6, 600)),
      details: nullable({ type: 'array', maxItems: 6, items: object({ id: str(40), label: str(60) }) }),
      compare: nullable({ type: 'array', maxItems: 3, items: object({ id: str(40), label: str(60) }) }),
    }),
  },
});

/** The model's answer held to shape: every module checked like a brief's, references and elements against what was offered. */
export function normalizeExplored(v: unknown, c: ExploreContext): Explored | null {
  const r = v && typeof v === 'object' ? (v as Record<string, any>) : null;
  if (!r) return null;
  const act: Explored['act'] = r.act === 'ask' || r.act === 'direct' ? r.act : 'none';
  const offered = new Map((c.knowledge?.refs ?? []).map(({ lesson: _l, ...card }) => [card.id, card]));
  const elementIds = new Map(c.elements.map((d) => [d.id, d.label]));
  const boardIds = new Map(c.others.map((d) => [d.id, d.label]));
  const modules: BriefModule[] = [];
  for (const q of Array.isArray(r.modules) ? r.modules.slice(0, 2) : []) {
    if (!q || typeof q !== 'object') continue;
    const visual = q.kind === 'palettes' || q.kind === 'type' || q.kind === 'moods';
    const m = normalizeModule({
      ...q,
      options: q.kind === 'choice' || q.kind === 'multi' ? q.options : visual ? (q.kind === 'palettes' ? q.palettes : q.kind === 'type' ? q.faces : q.moods) : null,
      slider: q.kind === 'slider' ? { low: q.low, high: q.high, value: q.value } : undefined,
      refs: q.kind === 'references' ? normalizeRefCards(q.refs, offered) : undefined,
      details: q.kind === 'details' ? (Array.isArray(q.details) ? q.details : []).filter((d: Detail) => elementIds.has(d?.id)) : undefined,
      compare: q.kind === 'compare' ? (Array.isArray(q.compare) ? q.compare : []).filter((d: Detail) => boardIds.has(d?.id) || d?.id === c.artboard.id) : undefined,
      status: 'open',
      answer: null,
    });
    if (m && !modules.some((x) => x.id === m.id)) modules.push(m);
  }
  const direction = clip(r.direction, 1200);
  const out: Explored = {
    act: act === 'ask' && !modules.length ? (direction ? 'direct' : 'none') : act,
    note: clip(r.note, 200),
    direction,
    modules: act === 'ask' ? modules : [],
    scope: (FEEDBACK_SCOPES as readonly string[]).includes(r.scope) ? r.scope : 'project',
    remember: clip(r.remember, 240),
  };
  if (out.act === 'direct' && !out.direction) return null;
  return out;
}

/** The direction an answer stands for: the option's own direction when it was written, else the answer itself. */
export function directionOf(m: BriefModule, picks: number[], words: string): string {
  const own = picks.map((i) => m.directions?.[i]).filter((x): x is string => !!x);
  return [own.join(' '), words.trim() ? `In their words: “${words.trim()}”` : ''].filter(Boolean).join(' ');
}
