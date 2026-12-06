// lib/new-logos/allocator/signals.ts — WHAT A REQUEST AND ITS CONTEXT SAY, read without a model.
//
// The cues a request carries (what kind of help it is; whether it asks for less or more; for the maths, an
// interactive model, the answer or the chance to work it out; whether something consequential is at stake), and what
// the workspace contributes (what is already on the canvas and related to it, what is selected, the workspace's own
// standing instructions, and the person's recent, tentative signals). Signals are evidence for the policies, never
// conclusions about the person: nothing here infers ability, expertise or feeling from behaviour, and only what the
// person said in words counts as an explicit instruction.
//
// The explicit asks about how directly to help ("just tell me", "don't tell me", "hints only", "let me try it first",
// graded work, "from now on") are read by the Human-First signal reader the earlier allocators use and test
// (lib/core4/signals.ts, readSignals): one reader, so a phrasing patched there is patched here. What is new here is
// what that reader never needed: depth, vocabulary, mathematics, representation and interaction, and the canvas.
//
// Pure: no I/O.

import { readSignals } from '../../core4/signals';
import { QUANTITATIVE } from '../composition-check';
import type { CandidateForm, RepItem, Representation } from '../representation';
import type { GenMove, IdeaMove, Intent, Responsibility, Toward } from './contract';
import type { StateSummary, WorkspaceAllocation } from './state';

/** What a request asks of the allocation, in words the person used (an Omnibox control, or the request itself). */
export interface Adjustment {
  /** simpler | deeper | technical | answer | math | interactive | trim | walk | myself | assumptions | explore */
  move: AdjustMove;
  /** the components it is about (selected or named); none: the workspace */
  target: string[];
  /** a concept to take further (from "go deeper into …", or a deferred concept chosen) */
  concept?: string;
}
export const ADJUST_MOVES = ['simpler', 'deeper', 'technical', 'answer', 'math', 'interactive', 'trim', 'walk', 'myself', 'assumptions', 'explore'] as const;
export type AdjustMove = (typeof ADJUST_MOVES)[number];

/** An exploratory operation asked for (lib/new-logos/engine/ideate-commands.ts): its move, the components it is about,
 *  and, for a branch, discovery or development, what it takes. */
export interface IdeaRequest {
  move: IdeaMove | GenMove;
  target: string[];
  assumption?: string;
  toward?: Toward;
  field?: string;
  /** a generative move: what the candidates are, what to keep and change, the steering said with it, a fresh start */
  form?: CandidateForm;
  keep?: string[];
  change?: string[];
  steer?: string;
  fresh?: boolean;
}

export interface TurnContext {
  said: string;
  /** what is on the canvas (a scenario materialised, when one is looked at) */
  rep: Representation;
  /** component ids selected (without the r: prefix) */
  selection?: readonly string[];
  /** a workspace object pointed at, in words */
  about?: { label: string } | null;
  /** documents' passages given with the turn */
  docs?: number;
  task?: string;
  adjust?: Adjustment | null;
  /** the person's recent, tentative signals and explicit instructions (client-held, temporary) */
  state?: StateSummary | null;
  /** the workspace's own allocation: its objective, standing instructions, what was deferred */
  workspace?: WorkspaceAllocation | null;
  /** an exploratory operation (explore, branch, combine, challenge…) */
  idea?: IdeaRequest | null;
}

export interface Signals {
  said: string;
  words: number;
  question: boolean;
  intent: { kind: Intent; clear: boolean; cues: string[] };
  /** explicit asks, from the words used */
  asked: {
    depth?: 'less' | 'more';
    technical?: 'less' | 'more';
    math?: 'none' | 'show' | 'calculate';
    interaction?: 'interactive' | 'model';
    responsibility?: Responsibility;
    brevity?: boolean;
  };
  /** said in words about how to help (lib/core4/signals.ts): never inferred */
  explicit: {
    /** "from now on", "always": what is asked stands for the workspace, not just this turn */
    standing: boolean;
    /** what the person said they are ("I'm new to this", "I'm an economist"): words, never behaviour */
    expertise: 'novice' | 'expert' | null;
    /** "what would you do", "your pick": a view is wanted (on a consequential choice, still a proposal) */
    recommend: boolean;
    /** the person's own words behind a responsibility that keeps work with them (quoted in the justification) */
    evidence: string[];
  };
  stakes: { consequential: boolean; areas: ('health' | 'legal' | 'money' | 'safety' | 'career' | 'relationship')[] };
  emotional: boolean;
  interpersonal: boolean;
  safety: boolean;
  quantitative: boolean;
  /** a question about what moves a relationship: its factors (several) or one change (what happens if…); the
   *  controls are then the answer, not decoration */
  moving: 'factors' | 'one' | null;
  /** options named in a choice ("startups or university students") */
  options: string[];
  /** what the person asked to leave out ("without taxes") */
  leaveOut: string[];
  /** the meaningful words of the request (for scope and relatedness) */
  terms: string[];
  context: {
    components: number;
    /** components the request is about: a selection, or the components it refers to */
    targets: string[];
    /** components that share the request's subject */
    related: string[];
    hasModel: boolean;
    /** a follow-up to what is there ("what happens if…", "and…", "now…", "add…") */
    followUp: boolean;
  };
  adjust: Adjustment | null;
  state: StateSummary | null;
  workspace: WorkspaceAllocation | null;
  idea: IdeaRequest | null;
  /** what a generative request says about itself: that it asks for candidates (names, lines, terms, concepts,
   *  narratives, solutions), which, how many, and where to draw from */
  generative: {
    cue: boolean;
    form: CandidateForm | null;
    few: boolean;
    many: boolean;
    far: boolean;
    field: string | null;
  };
  /** what a creative or exploratory request says about itself (read from its words) */
  creative: {
    /** exploring, brainstorming, looking for ideas or opportunities */
    cue: boolean;
    /** open-ended curiosity, no objective yet */
    open: boolean;
    /** a complex objective (a product, a market, research, strategy) rather than a simple creative question */
    complex: boolean;
    many: boolean;
    unconventional: boolean;
    practical: boolean;
    /** evaluating, narrowing, developing, testing, organising: convergent */
    converge: boolean;
    /** about industries, markets, existing products, documented problems: research would help */
    research: boolean;
  };
}

// ── the cue lists ─────────────────────────────────────────────────────

const SAFETY = /\b(kill(ing)? myself|suicid\w*|self[- ]?harm\w*|end (it all|my life)|want(ed)? to die|hurt(ing)? myself|no reason to live)\b/i;
const EMOTIONAL = /\b(i (feel|felt|am feeling|'m feeling)|i'm (so )?(sad|lost|scared|anxious|devastated|heartbroken|overwhelmed|lonely|hurting|struggling|depressed)|i am (so )?(sad|lost|scared|anxious|devastated|heartbroken|overwhelmed|lonely|hurting|struggling|depressed)|feel(ing)? (awful|terrible|hopeless|worthless|empty|alone|overwhelmed|anxious|sad|lost)|heartbroken|grie(f|ving)|can'?t cope|cannot cope|panic attack|lost my (job|mum|mom|dad|mother|father|partner|wife|husband|friend|baby|dog|cat))\b/i;
const PEOPLE = /\b(she|he|her|him|they|them|my (girl ?friend|boy ?friend|partner|wife|husband|friend|best friend|mum|mom|dad|mother|father|boss|manager|colleague|coworker|sister|brother|ex|flatmate|roommate|teacher|son|daughter))\b/i;
const RELATIONAL = /\b(cheat\w*|ignor\w*|left me|dump\w*|break(ing)? up|broke up|divorc\w*|text(ed|ing)?|repl(y|ied|ies)|argu\w*|lie[ds]?|lying|jealous\w*|trust|betray\w*|ghost(ed|ing)|flirt\w*|love[sd]?|angry at|upset with|treat(s|ed)? me|friendship|relationship)\b/i;
const PRACTICE = /\b(practi[sc]e|quiz me|test me|give me (a|an|some|another) (practice )?(problem|question|exercise)s?|set me (a )?(problem|question|exercise))\b/i;
const CALCULATE = /\b(calculate|compute|work out (the |how much |how many |what )?(value|area|volume|cost|total|price|amount|answer|number|probability|rate|percentage|\d)|evaluate|solve( for)?|differentiate|integrate|factori[sz]e|simplify \S*\d|find the (value|area|volume|derivative|integral|roots?|limit|probability|mean|median|answer)|what is \d|how much (is|are|would|will|does) .*\d|convert \d)\b/i;
const MATH_EXPR = /\d\s*[\^*/+−-]\s*\d|[a-z]\s*\^\s*\d|\b(sqrt|sin|cos|tan|log|ln)\s*\(|\bd\/dx\b|∫|=\s*\d/;
const DECIDE = /\b(should (i|we)|which (one|option|is better|should)|choose between|pick between|decide (between|whether)|or should (i|we)|is it worth|worth it\b|go with|versus|\bvs\.?\b|better (option|choice|to)|target (\w+ ){0,3}or )/i;
const DIAGNOSE = /\b(why (is|does|do|did|won'?t|isn'?t|doesn'?t|can'?t|has|have) |what('?s| is) (causing|wrong)|cause[sd]? (of|by)|symptom\w*|diagnos\w*|keeps (crashing|failing|happening|breaking)|error\b|broken|not working|stopped working)/i;
const CREATE_MODEL = /\b(build|make|create|set up|design|construct|give me|show me)\b(?:\s+[\w'-]+){0,8}?\s+(model|simulat\w*|simulator|calculator|dashboard|visuali[sz]ation|demo(nstration)?)\b|\binteractive\b(?:\s+[\w'-]+){0,6}?\s+(model|simulat\w*|graph|diagram|demo\w*)\b|\bsimulate\b/i;
const CREATE = /\b(build|make|create|design|draft|write|compose|generate|plan out|outline|sketch) (me )?(an? |the |my )?\w+|\b(work out|come up with|put together|draw up|map out) (a|an|my|our|the) (\w+ ){0,3}(plan|strategy|schedule|budget|pitch|outline|roadmap|proposal)\b/i;
const EXPLORE = /\b(what if|brainstorm\w*|ideas? (for|about|on)|ways to|options for|possibilit\w*|explore|imagine|how might|alternatives?|what are some)\b/i;
const CONCEPT = /\b(explain|help me understand|what (is|are|does|do) (a |an |the )?\w+|how (does|do|is|are|did|can) |why (is|are|do|does) |teach me|understand|meaning of|intuition (for|behind)|concept of|difference between)\b/i;
/** short questions with a settled answer: who, when, where, which, how many; "what is the X of Y" */
const FACT = /^(who (is|was|were|wrote|invented|discovered|founded|painted|won)|when (is|was|were|did)|where (is|are|was|were|did)|which (country|city|year|planet|element|ocean|continent|language)|how (many|tall|far|old|long|big|high|deep) (is|are|was|were|does|do)|what (year|day|date|time) |what (is|was|are) the (capital|population|currency|height|length|area|boiling point|melting point|speed|distance|date|year|name|symbol|atomic number|largest|smallest|tallest|longest|official language|president|prime minister|ceo|author|founder)\b|what('?s| is) (\d|[\d.]+ ?(in|to) ))/i;

const LESS = /\b(simple|simpler|simply|basic|basics|basically|brief(ly)?|in brief|short(er)?|quick(ly)?|eli5|like i'?m (5|five|a (kid|child))|in plain (english|words|terms)|non[- ]?technical|high[- ]level|overview|the gist|summar(y|ise|ize)|in a nutshell|tl;?dr|one sentence|keep it short|less detail)\b/i;
const MORE = /\b(in (depth|detail)|detailed|deep(er|ly)? (dive|explanation|look)|go deeper|thorough(ly)?|rigorous(ly)?|comprehensive(ly)?|full (explanation|treatment|picture)|from first principles|advanced|more detail|nuanced?|all the details)\b/i;
const TECH_MORE = /\b(technical(ly)?|formal(ly)?|precise(ly)?|rigorous(ly)?|for (an )?(expert|engineer|specialist|economist|physicist)s?|graduate[- ]level|academic)\b/i;
const TECH_LESS = /\b(non[- ]?technical|plain (english|words|terms)|in simple terms|without (the )?jargon|layman'?s?)\b/i;
const MATH_SHOW = /\b(equation|formula|math(s|ematically)?|algebra(ic)?|deriv(e|ation)|proof|prove|show (me )?the (math|maths|working|calculation)|calculus|integral|derivative|function of)\b/i;
const NO_MATH = /\b(no (math|maths|equations|formulas)|without (the )?(math|maths|equations|formulas))\b/i;
const INTERACTIVE = /\b(interactive(ly)?|let me (adjust|change|play|explore|move|tweak|vary)|sliders?|manipulat\w*|play (around )?with|experiment with|adjustable|change the (inputs|values|parameters))\b/i;
const GUIDE = /\b(walk me through|step[- ]by[- ]step|take me through|show me how to|teach me how|guide me)\b/i;
const MOVING_FACTORS = /\b(shifters?|determinants?|factors?|drivers?|what (affects|influences|shifts|changes|moves|determines|drives)|what (can|could|would|might) (shift|affect|change|move|influence))\b/i;
const MOVING_ONE = /\bwhat (happens|would happen)\b.{0,40}\b(if|when)\b|\bhow (does|do|would)\b.{0,60}\bchange (if|when|as)\b|\b(if|when)\b.{0,40}\b(increases?|decreases?|rises?|falls?|doubles?|halves?|goes (up|down))\b/i;
const CREATIVE = /\b(brainstorm\w*|ideas?\b|opportunit\w*|unsolved problems?|what (could|can|might|should) (we|i) (build|make|create|do|offer|sell|launch|try)|how (could|can|might) (we|i) (improve|grow|reach|change|reinvent|use|make)|improve (this|our|the|my) (product|service|app|process|idea|design|campaign|experience)|campaign|innovat\w*|invent\w*|unconventional|out of the box|something (different|new|unusual)|alternatives? to|new (products?|business(es)?|features?|directions?|markets?|services?)|combine (these|this|the|them)|(don'?t|do not) know what (i|we) (want|should|could) (to )?(build|make|do|create|work on)|names? for|slogans?|tagline)\b/i;
const UNCONVENTIONAL = /\b(unconventional|out of the box|radical|wild|surprising|left[- ]field|unusual|crazy|completely different|something different)\b/i;
const PRACTICAL = /\b(practical|realistic|feasible|quick wins?|low[- ]cost|achievable|improve (this|our|the|my))\b/i;
const CONVERGE = /\b(most (practical|promising|feasible|realistic|interesting|useful)|narrow (it|them|these|this) down|prioriti[sz]e|which (one|idea|direction|of these) (is|should|would)|evaluate|compare (these|them|the ideas)|develop (this|it|the|these)|turn (this|it|these) into|make (this|it) (concrete|real|actionable)|test (this|it|whether)|validate|organi[sz]e (these|them|the ideas)|into themes|remove (the )?(repetitive|duplicate|repeated|redundant))\b/i;
const RESEARCHY = /\b(industr\w*|markets?|existing (products?|solutions?|tools?|services?)|competitors?|who (else|already)|unsolved|customer (needs?|problems?)|evidence|studies|research)\b/i;
const OPEN_ENDED = /\b((don'?t|do not) know what|anything|open[- ]ended|wherever|where (should|could) (i|we) (start|begin)|explore)\b/i;
const COMPLEX_SCOPE = /\b(products?|opportunit\w*|business(es)?|markets?|industr\w*|research|strateg\w*|startups?|company|platform|technolog\w*|scien\w*|engineering|policy|curriculum)\b/i;
const MANY = /\b(lots of|loads of|many|as many as|a wide range|dozens?|every (possible )?direction)\b/i;
const FEW = /\b(a couple( of)?|two or three|one or two|a few|just one|a single|one good)\b/i;

/** What a generative request asks for, by the words it uses (none: it does not ask for candidates). Names first: "a
 *  name for a concept" asks for names. */
const FORM_CUES: [CandidateForm, RegExp][] = [
  ['name', /\b(names? (for|ideas?|that|which|inspired|like|from|with)\b|(a|some|new|good|better|catchy|short|memorable|possible|alternative|more|other|different|brand|product|company|project|feature|team|band|app|startup|business|shop|domain)\s+names?\b|naming\b|name (my|our|the|a|this|it|them)\b|what (should|could|can|do|would) (i|we) call|call (it|this|my|our|them)\b)/i],
  ['phrase', /\b(slogans?|taglines?|tag lines?|strap ?lines?|headlines?|titles? (for|ideas?)|catch ?phrases?|subject lines?|(alternative|other|different|new|better) (wordings?|phrasings?|titles?|lines?)|ways to (say|phrase|word))\b/i],
  ['term', /\b(terminolog\w*|(a|the|another|better) (word|term) for|words? for|terms? for|vocabulary for|what (do|would) you call)\b/i],
  ['narrative', /\b(narratives?|story (ideas?|premises?|concepts?)|plot (ideas?|premises?)|premises? for)\b/i],
  ['solution', /\b(alternative (solutions?|approaches|ways)|(possible |other |different )?(solutions?|approaches) (to|for)|other ways to (solve|approach|do))\b/i],
  ['concept', /\b((campaign|product|feature|design|brand|logo|app|service|game|event|packaging|visual) concepts?|campaign (lines?|slogans?)|brand (directions?|identity|identities|positioning)|concepts? for)\b/i],
];
export function formOf(said: string): CandidateForm | null {
  for (const [form, re] of FORM_CUES) if (re.test(said)) return form;
  return null;
}
/** A source of inspiration named ("inspired by Latin", "from mythology"). */
export function fieldOf(said: string): string | null {
  const m = /\b(?:inspired by|drawn from|rooted in|based on|from|in the style of)\s+((?:ancient |old |classical |modern |medieval )?(?:latin|greek|old english|norse|japanese|french|german|italian|spanish|sanskrit|arabic|welsh|irish|mythology|myths?|history|historical \w+|nature|science|astronomy|music|architecture|botany|geology|physics|mathematics|poetry|literature)(?: (?:words?|roots?|terms?|names?))?)\b/i.exec(said);
  return m ? m[1].toLowerCase() : null;
}
const FOLLOW_UP = /^(what (happens|would happen|if|about)|and |now |then |also |add |so |but |how about |what changes|does that|is that|why does that|why is that|okay|ok\b)/i;

const STAKES: [RegExp, Signals['stakes']['areas'][number]][] = [
  [/\b(symptom\w*|pain|medicat\w*|dose|dosage|diagnos\w*|doctor|pregnan\w*|chest|blood|fever|rash|lump|infection|surgery|prescription|mental health)\b/i, 'health'],
  [/\b(lawsuit|contract|legal(ly)?|court|sue|visa|immigration|tenant|landlord|eviction|police|arrest\w*|liabilit\w*)\b/i, 'legal'],
  [/\b(invest\w*|loan|mortgage|debt|savings|pension|retire\w*|crypto|stocks?|£\s?\d{3,}|\$\s?\d{3,}|€\s?\d{3,}|bankrupt\w*|tax return)\b/i, 'money'],
  [/\b(quit (my|the) job|resign\w*|job offer|accept the offer|career|redundan\w*|fired)\b/i, 'career'],
  [/\b(break(ing)? up|divorc\w*|move in together|propos(e|al)|marry|custody)\b/i, 'relationship'],
];

const STOP = new Set(
  'happen happens happened increase increases increased decrease decreases decreased change changes changed a an the and or of to in on for is are was were be been being what which who whom whose why how when where do does did can could should would will shall may might must it its this that these those there their they them i me my we our you your he she his her with about from as at by into than then so if not no yes any all some more most less much many very just also please tell explain show give help understand make let get want need know think really like about over under between through during before after up down out off again further once here both each few other such own same too can will just don now'.split(
    ' '
  )
);

/** A word reduced to a common stem (demands, demanded → demand; prices → pric; surpluses, surplus → surplus). */
export function stem(w: string): string {
  let x = w.replace(/ies$/, 'y');
  if (x.length > 4) x = x.replace(/(ss|sh|ch|x|z)es$/, '$1');
  x = x.replace(/([^su])s$/, '$1');
  if (x.length > 5) x = x.replace(/(ed|ing)$/, '');
  if (x.length > 3) x = x.replace(/e$/, '');
  return x;
}

/** The meaningful words of a text, lower-cased and stemmed. */
export function termsOf(s: string): string[] {
  return [
    ...new Set(
      s
        .toLowerCase()
        .replace(/[’']/g, '')
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length > 2 && !STOP.has(w))
        .map(stem)
    ),
  ];
}

const itemWords = (it: RepItem): string => {
  const p = 'prim' in it ? it.prim : null;
  const extra = p && p.type === 'equation' ? `${p.data.name} ${p.data.expr}` : p && p.type === 'control' ? p.data.variable : '';
  return `${it.text} ${extra}`;
};

/** Components that share the request's subject: at least two meaningful words, or one for a short request. */
export function relatedTo(rep: Representation, terms: readonly string[]): string[] {
  if (!terms.length) return [];
  const need = terms.length <= 2 ? 1 : 2;
  const out: string[] = [];
  for (const it of rep.items) {
    const t = new Set(termsOf(itemWords(it)));
    let n = 0;
    for (const w of terms) if (t.has(w)) n++;
    if (n >= need) out.push(it.id);
  }
  return out;
}

function optionsIn(s: string): string[] {
  const m = /(?:between|target|choose|pick|go with|use|hire|buy|take|do|try)\s+(.+?)\s+or\s+(.+?)[?.!]*$/i.exec(s) ?? /^(?:should (?:i|we)\s+)?(.+?)\s+or\s+(.+?)[?.!]*$/i.exec(s);
  if (!m) return [];
  const clean = (x: string) => x.replace(/^(?:should (?:i|we) |the |a |an |to )/i, '').trim().slice(0, 60);
  return [clean(m[1]), clean(m[2])].filter((x) => x && x.split(' ').length <= 6);
}

function leaveOutIn(s: string): string[] {
  const out: string[] = [];
  const re = /\b(?:without|leave out|leaving out|skip(?:ping)?|ignore|ignoring|no)\s+(?:the\s+|any\s+)?([a-z][a-z -]{2,40}?)(?=[,.;!?]|\s+(?:and|but|please|for|in)\b|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) if (!/^(math|maths|equations?|formulas?|explanation|jargon)$/i.test(m[1].trim())) out.push(m[1].trim());
  return out.slice(0, 4);
}

/** The signals of a request in its context. */
export function extractSignals(c: TurnContext): Signals {
  const said = c.said.trim();
  const lower = said.toLowerCase();
  const words = said.split(/\s+/).filter(Boolean).length;
  const question = /\?\s*$/.test(said) || /^(who|what|when|where|which|why|how|is|are|can|could|should|would|will|do|does|did)\b/i.test(said);
  // how directly to help, as said (the shared Human-First reader): the later of two conflicting asks wins
  const x = readSignals(said);
  const safety = x.safety || SAFETY.test(said);
  const emotional = safety || x.vent || EMOTIONAL.test(said);
  const interpersonal = PEOPLE.test(said) && RELATIONAL.test(said);
  const quantitative = QUANTITATIVE.test(said);
  const stakesAreas = STAKES.filter(([re]) => re.test(said)).map(([, a]) => a);
  if (safety) stakesAreas.unshift('safety');
  const terms = termsOf(said);

  const asked: Signals['asked'] = {};
  if (LESS.test(said)) asked.depth = 'less';
  else if (MORE.test(said)) asked.depth = 'more';
  if (TECH_LESS.test(said)) asked.technical = 'less';
  else if (TECH_MORE.test(said)) asked.technical = 'more';
  if (NO_MATH.test(said)) asked.math = 'none';
  else if (CALCULATE.test(said) || MATH_EXPR.test(said)) asked.math = 'calculate';
  else if (MATH_SHOW.test(said)) asked.math = 'show';
  if (CREATE_MODEL.test(said)) asked.interaction = 'model';
  else if (INTERACTIVE.test(said)) asked.interaction = 'interactive';
  // the work stays with the person only when they have said so (an inference never withholds anything); of two
  // directness asks in one message the reader keeps the later
  if (x.directness === 'answer' || x.answersOnly) asked.responsibility = 'answer';
  else if (x.directness === 'no_answer' || x.directness === 'guidance' || x.tooDirect || x.flagOnly) asked.responsibility = 'coach';
  else if (x.practiceIntent || x.ownWork || x.assessment) asked.responsibility = 'coach';
  else if (GUIDE.test(said)) asked.responsibility = 'guide';
  if (x.answersOnly || (x.sentences > 0 && x.sentences <= 2) || /\b(briefly|in brief|one sentence|keep it short|short answer|tl;?dr|in a nutshell)\b/i.test(said)) asked.brevity = true;

  // a control refines what is there; with nothing there for it to refine (an empty canvas, a concept nothing here is
  // about) it is a request like any other, its move read as what it asks for
  const refining = !!c.adjust && (c.adjust.target.length > 0 || (c.rep.items.length > 0 && (!c.adjust.concept || relatedTo(c.rep, termsOf(c.adjust.concept)).length > 0)));
  if (c.adjust && !refining) {
    const mv = c.adjust.move;
    if (mv === 'simpler' || mv === 'trim') asked.depth = 'less';
    else if (mv === 'deeper' || mv === 'explore') asked.depth = 'more';
    else if (mv === 'technical') asked.technical = 'more';
    else if (mv === 'math') asked.math = asked.math ?? 'show';
    else if (mv === 'interactive') asked.interaction = asked.interaction ?? 'interactive';
    else if (mv === 'answer') asked.responsibility = 'answer';
    else if (mv === 'myself') asked.responsibility = 'coach';
    else if (mv === 'walk') asked.responsibility = 'guide';
  }

  // what kind of help, in order: what overrides what
  const cues: string[] = [];
  let kind: Intent;
  let clear = true;
  if (c.idea && !(c.adjust && refining)) {
    // an exploratory operation asked for: developing turns an idea into something made; the rest explore
    kind = c.idea.move === 'develop' ? 'create' : 'explore';
    cues.push(`idea:${c.idea.move}`);
  } else if (c.adjust && refining) {
    kind = 'refine';
    cues.push(`adjust:${c.adjust.move}`);
  } else if (emotional && !CALCULATE.test(said)) {
    kind = 'support';
    cues.push(safety ? 'safety' : 'emotional');
  } else if (PRACTICE.test(said)) {
    kind = 'practice';
    cues.push('practice');
  } else if (formOf(said)) {
    // asked for candidates to consider (names, lines, terms, concepts…): generation, explored on the canvas
    kind = 'explore';
    cues.push('generative');
  } else if (asked.interaction === 'model') {
    kind = 'create';
    cues.push('model');
  } else if (interpersonal) {
    kind = 'diagnose';
    cues.push('interpersonal');
  } else if (FACT.test(said) && words <= 14 && !quantitativeRelationship(said)) {
    kind = 'fact';
    cues.push('fact');
  } else if ((CALCULATE.test(said) || MATH_EXPR.test(said)) && !/\b(explain|understand|why)\b/i.test(said)) {
    kind = 'calculate';
    cues.push('calculate');
  } else if (DECIDE.test(said) || optionsIn(said).length === 2 && /\b(should|which|or)\b/i.test(said)) {
    kind = 'decide';
    cues.push('decide');
  } else if (DIAGNOSE.test(said) && !CONCEPT.test(said.replace(/^why (is|does|do) /i, ''))) {
    kind = 'diagnose';
    cues.push('diagnose');
  } else if (EXPLORE.test(said) || CREATIVE.test(said)) {
    kind = 'explore';
    cues.push(EXPLORE.test(said) ? 'explore' : 'creative');
  } else if (CONCEPT.test(said) || (question && words <= 20)) {
    kind = 'concept';
    cues.push('concept');
  } else if (CREATE.test(said)) {
    kind = 'create';
    cues.push('create');
  } else {
    kind = question ? 'concept' : 'explore';
    clear = false;
  }
  // a topic on its own ("photosynthesis") is asked to be explained; too unclear to represent is words with no subject
  // and nothing to refer to ("help", "this?")
  const selection = [...(c.selection ?? [])];
  if (!clear && words <= 3 && terms.length > 0) {
    kind = 'concept';
    cues.push('topic');
  }
  if (!(c.adjust && refining) && terms.length === 0 && !selection.length && !c.about && c.rep.items.length === 0 && kind !== 'fact') {
    kind = 'clarify';
    clear = false;
    cues.push('no subject');
  }

  const related = relatedTo(c.rep, terms);
  const refersBack = /\b(this|that|it|these|those|the (graph|model|plot|curve|table|chart|equation|diagram|one))\b/i.test(lower);
  const targets = c.adjust?.target.length ? c.adjust.target.map((r) => r.replace(/^r:/, '')) : c.idea?.target.length ? c.idea.target.map((r) => r.replace(/^r:/, '')) : selection.length ? selection : refersBack && related.length ? related.slice(0, 6) : [];
  return {
    said,
    words,
    question,
    intent: { kind, clear, cues },
    asked,
    explicit: { standing: x.horizon, expertise: x.expertise, recommend: x.recommendationRequested, evidence: asked.responsibility === 'coach' || asked.responsibility === 'answer' ? x.evidence.slice(0, 3) : [] },
    stakes: { consequential: stakesAreas.length > 0 || kind === 'decide' && /\b(i|we|my|our)\b/i.test(said), areas: [...new Set(stakesAreas)] },
    emotional,
    interpersonal,
    safety,
    quantitative,
    moving: quantitative && MOVING_FACTORS.test(said) ? 'factors' : quantitative && MOVING_ONE.test(said) ? 'one' : null,
    options: kind === 'decide' ? optionsIn(said) : [],
    leaveOut: leaveOutIn(said),
    terms,
    context: {
      components: c.rep.items.length,
      targets,
      related,
      hasModel: c.rep.items.some((i) => i.kind === 'plot' || i.kind === 'variable' || i.kind === 'equation' || i.kind === 'space'),
      followUp: c.rep.items.length > 0 && (FOLLOW_UP.test(said) || refersBack || related.length > 0),
    },
    adjust: refining ? c.adjust ?? null : null,
    state: c.state ?? null,
    workspace: c.workspace ?? null,
    idea: c.idea ?? null,
    generative: {
      cue: !!formOf(said),
      form: formOf(said),
      few: FEW.test(said),
      many: MANY.test(said),
      far: UNCONVENTIONAL.test(said),
      field: fieldOf(said),
    },
    creative: {
      cue: !!c.idea || CREATIVE.test(said) || EXPLORE.test(said),
      open: OPEN_ENDED.test(said),
      complex: COMPLEX_SCOPE.test(said),
      many: MANY.test(said),
      unconventional: UNCONVENTIONAL.test(said),
      practical: PRACTICAL.test(said),
      converge: CONVERGE.test(said),
      research: RESEARCHY.test(said),
    },
  };
}

/** A question about how quantities move together (not a single settled value). */
function quantitativeRelationship(s: string): boolean {
  return /\b(affect\w*|depend\w* on|relationship|shift\w*|change[sd]? (when|if|with)|increase\w*|decrease\w*|grow\w*|curve|graph)\b/i.test(s);
}
