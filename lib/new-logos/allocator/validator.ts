// lib/new-logos/allocator/validator.ts — WHAT A TURN PROPOSES, HELD TO ITS ALLOCATION BEFORE IT IS COMMITTED.
//
// The model proposes operations; the contract says what this turn is for. Before anything reaches the canvas the
// proposal is measured against the contract, structurally and in terms of the concepts it names:
//
//   - scope: components about something excluded, or deferred (kept off the canvas, within reach), essentials missing;
//   - load: more components, words, primary visuals, visible controls or equations than the levels allow;
//   - redundancy and decoration: a component restating another, relations that connect nothing worth connecting;
//   - responsibility: the answer shown when the person asked to work it out; conclusions about someone's mind stated
//     as fact; a choice made for the person;
//   - disclosure: assumptions, uncertainty or safety that must be visible and are not;
//   - sufficiency: too little to satisfy the objective, or words where the allocation calls for a picture.
//
// Each finding is either NARROWED here, deterministically (folded into the person's reach rather than shown, deferred,
// concealed until asked for, converted to what it honestly is, or — when it is outside the scope altogether — left out),
// or it needs a REPAIR: the model is asked once more, told exactly what does not fit. The better of the two answers is
// kept and narrowed; nothing is truncated mid-thought, and nothing the person made is touched.
//
// The checks are about the shape of the answer and the concepts named in the contract, never a subject's content.
// Pure: no I/O.

import { checkComposition, restates } from '../composition-check';
import type { RepItem, Representation } from '../representation';
import { applyRepOps, type RepOp } from '../representation-ops';
import { LIMITS, rank, type AllocationContract, type Attention, type Disclosure } from './contract';
import { termsOf } from './signals';
import { MARKET_LEVELS, type MarketLevel } from '../models/templates';

export type FindingKind =
  | 'excluded'
  | 'deferred'
  | 'missing'
  | 'excess'
  | 'words'
  | 'visual'
  | 'controls'
  | 'math'
  | 'redundant'
  | 'decorative'
  | 'under'
  | 'misaligned'
  | 'disclosure'
  | 'composition'
  | 'echo';

export interface Finding {
  kind: FindingKind;
  /** narrowed here, or the model asked again */
  fix: 'narrow' | 'repair';
  /** the components it is about (ids as the turn wrote them) */
  ids: string[];
  /** said to the model when it is asked again; recorded in the metrics */
  say: string;
}

export interface Validation {
  findings: Finding[];
  /** the operations, narrowed: what is committed when no repair is better */
  ops: RepOp[];
  /** the engine commands, held to the allocation (a model built to the level asked for, its parts folded as allowed) */
  commands: unknown[];
  /** lower is better: how far the proposal is from its contract */
  score: number;
  /** what the turn adds, as measured (after narrowing) */
  measure: Measure;
}

export interface Measure {
  added: number;
  visible: number;
  words: number;
  primary: number;
  controls: number;
  equations: number;
  relations: number;
}

const TEXT_KINDS = new Set(['statement', 'observation', 'caveat', 'assumption', 'unknown', 'question', 'document', 'hypothesis', 'decision', 'goal', 'entity']);
const PRIMARY_KINDS = new Set(['plot', 'matrix', 'timeline', 'sequence', 'diagram', 'space', 'media']);
const MODEL_COMMANDS = /^(model-of|graph|differentiate|integrate|solve|limit|features|tangent|taylor|revolve|to-3d|transform)$/;
/** the order in which components give way when there is too much (first to fold first) */
const GIVES_WAY = ['caveat', 'observation', 'entity', 'question', 'statement', 'metric', 'equation', 'variable', 'hypothesis', 'assumption', 'unknown', 'decision', 'goal'];

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const wordsIn = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** The words a component shows (its detail is on inspection, not on the canvas): its label, and the names in what it
 *  draws (a plot's curves, a table's cells, a timeline's events, a sequence's steps, a diagram's parts). */
export function shownWords(it: RepItem): string {
  const p = ('prim' in it ? it.prim : null) as { type: string; data: Record<string, unknown> } | null;
  const flat = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : Array.isArray(v) ? v.map(flat).join(' ') : v && typeof v === 'object' ? Object.values(v as Record<string, unknown>).map(flat).join(' ') : '');
  const extra = !p
    ? it.kind === 'timeline'
      ? (it as { events?: { text: string }[] }).events?.map((e) => e.text).join(' ') ?? ''
      : it.kind === 'sequence'
        ? (it as { steps?: { text: string }[] }).steps?.map((e) => e.text).join(' ') ?? ''
        : ''
    : p.type === 'equation'
      ? `${p.data.name ?? ''} ${p.data.expr ?? ''}`
      : p.type === 'control'
        ? String(p.data.variable ?? '')
        : p.type === 'plot'
          ? ((p.data.series as { label?: string }[] | undefined) ?? []).map((x) => String(x.label ?? '')).join(' ')
          : p.type === 'table'
            ? `${flat((p.data.columns as unknown[] | undefined)?.map((c) => (c && typeof c === 'object' ? (c as { label?: string }).label : c)))} ${flat(p.data.rows)}`.slice(0, 1200)
            : p.type === 'diagram'
              ? flat((p.data.shapes as unknown[] | undefined)?.map((x) => (x && typeof x === 'object' ? (x as { label?: string; text?: string }).label ?? (x as { text?: string }).text : x))).slice(0, 600)
              : '';
  return `${it.text} ${extra}`.trim();
}

/** Whether a component is about a concept: every meaningful word of a short concept, most words of a longer one. */
export function mentions(it: RepItem, concept: string): boolean {
  const c = termsOf(concept);
  if (!c.length) return false;
  const t = new Set(termsOf(`${shownWords(it)} ${it.detail ?? ''}`.slice(0, 1200)));
  const n = c.filter((w) => t.has(w)).length;
  return c.length <= 2 ? n === c.length : n >= Math.max(2, Math.ceil(c.length * 0.6));
}

const isDisclosure = (it: RepItem, disclose: readonly Disclosure[]) =>
  (disclose.includes('assumptions') && it.kind === 'assumption') ||
  (disclose.includes('uncertainty') && (it.kind === 'unknown' || it.kind === 'hypothesis' || (it.kind === 'caveat' && (it as { weight?: string }).weight !== 'note'))) ||
  (disclose.includes('safety') && it.kind === 'caveat');

/** Answer-like components: what working it out would find (held back under coaching). */
const answerLike = (it: RepItem) =>
  (it.kind === 'statement' && ['answer', 'conclusion', 'claim'].includes(String((it as { role?: string }).role))) ||
  (it.kind === 'metric' && /\b(answer|result|solution|total)\b/i.test(it.text)) ||
  (it.kind === 'statement' && /^(the answer is|so the answer|therefore|thus|answer:)/i.test(it.text));

/** A statement that asserts someone's inner life as fact (their motives, feelings, character, psychology). */
const MIND = /\b(she|he|they|her|his|their)\b.{0,40}\b(is|was|felt|feels|wanted|wants|needed|needs|has|had|must|clearly|obviously|definitely)\b.{0,40}\b(insecur\w*|narcissis\w*|attachment|trauma\w*|low self[- ]esteem|bored|unhappy|in love|jealous|manipulat\w*|toxic|depress\w*|anxious|avoidant|validation|attention|selfish|cheater|liar|disorder)\b/i;

/** The level of a market a contract calls for (as far as the question goes, never past what it excludes). */
export function marketLevel(c: AllocationContract, said: string): MarketLevel {
  const asked = [said, ...c.scope.essential, ...c.scope.supporting].join(' ').toLowerCase();
  const excluded = c.scope.excluded.join(' ').toLowerCase();
  let level: MarketLevel = /dead ?-?weight|welfare|surplus/.test(asked) ? 'welfare' : /\btax|incidence|subsid/.test(asked) ? 'tax' : /\bshift|change in demand|demand (increases|rises|grows|falls|decreases|drops)|increase in demand|decrease in demand/.test(asked) ? 'shift' : 'basic';
  if (level === 'welfare' && /surplus|dead ?-?weight|welfare/.test(excluded)) level = 'tax';
  if ((level === 'tax' || level === 'welfare') && /\btax/.test(excluded)) level = 'basic';
  return level;
}

/** How the parts of a model the engine builds are placed in attention, by kind, under a contract. */
export function foldFor(c: AllocationContract): Record<string, 'inspect'> {
  const fold: Record<string, 'inspect'> = {};
  if (LIMITS.interaction[c.levels.interaction] < LIMITS.interaction.exploratory || !LIMITS.visual[c.levels.visual].controls) fold.variable = 'inspect';
  if (LIMITS.math[c.levels.math].equations < LIMITS.math.formal.equations) fold.equation = 'inspect';
  return fold;
}

/** Engine commands held to the allocation: a model built only as far as asked, its parts folded as the levels allow. */
export function allocateCommands(commands: readonly unknown[], c: AllocationContract, said: string): { commands: unknown[]; findings: Finding[] } {
  const out: unknown[] = [];
  const findings: Finding[] = [];
  for (const raw of commands) {
    const cmd = obj(raw);
    if (!cmd) continue;
    const id = String(cmd.command ?? '');
    if (id !== 'model-of') {
      out.push(raw);
      continue;
    }
    if (c.levels.visual === 'text' || c.levels.visual === 'elements') {
      findings.push({ kind: 'visual', fix: 'narrow', ids: [], say: 'a model was built where the allocation calls for no primary visual' });
      continue;
    }
    // a model's command carries its arguments beside its id (lib/new-logos/engine/commands.ts planFromModel)
    const args: Record<string, unknown> = { ...cmd };
    if (args.model === 'market') {
      const want = marketLevel(c, said);
      const given = (MARKET_LEVELS as readonly string[]).includes(String(args.level)) ? (args.level as MarketLevel) : args.tax !== undefined ? 'tax' : 'basic';
      // as far as the question goes: never past it (a tax nobody asked about is left out), and up to it
      const level = want;
      if (MARKET_LEVELS.indexOf(given) > MARKET_LEVELS.indexOf(level)) findings.push({ kind: 'excluded', fix: 'narrow', ids: [], say: `the market was built to “${given}”; the question goes only as far as “${level}”` });
      args.level = level;
      if (level === 'basic' || level === 'shift') delete args.tax;
    }
    const fold = foldFor(c);
    const kinds = new Set([...(typeof args.fold === 'string' ? args.fold.split(/[\s,]+/).filter(Boolean) : []), ...Object.keys(fold)]);
    if (kinds.size) args.fold = [...kinds].join(' ');
    out.push(args);
  }
  return { commands: out, findings };
}

interface Ctx {
  said: string;
  read: string;
  rep: Representation;
  at: number;
  turn: string;
  /** hold the turn to the concepts in scope (a foundational allocation): what nobody asked about is deferred */
  strict?: boolean;
}

/** Words that name quantities and parts of any picture rather than concepts of a subject: never out of scope. */
const GENERIC = new Set(termsOf('price prices quantity quantities value values amount amounts cost costs time rate total level change changes point points line lines curve curves axis graph chart example examples definition definitions start initial current new old result results effect effects equilibrium'));

/** The terms a turn's scope covers: what was said, the objective and the scope the contract declares, the components
 *  the request is about. */
function scopeTerms(c: AllocationContract, ctx: Ctx): Set<string> {
  const about = ctx.rep.items.filter((it) => c.target.includes(`r:${it.id}`)).map((it) => shownWords(it));
  return new Set(termsOf([ctx.said, c.objective, ...c.scope.essential, ...c.scope.supporting, ...about].join(' ')));
}

/** The concepts a text introduces beyond the scope (none: it is within it). */
function beyond(text: string, scope: ReadonlySet<string>): string[] {
  return termsOf(text).filter((w) => !scope.has(w) && !GENERIC.has(w));
}

/** The turn's operations, measured against its contract: findings, and the operations narrowed. */
export function validate(inputOps: readonly RepOp[], commandsIn: readonly unknown[], c: AllocationContract, ctx: Ctx): Validation {
  const findings: Finding[] = [];
  // 1. the composition's own rules: the question never echoed, words to a line (the rest in detail)
  const composed = checkComposition(inputOps, { said: ctx.said, read: ctx.read, rep: ctx.rep, commands: commandsIn });
  if (composed.echoes.length) findings.push({ kind: 'echo', fix: 'narrow', ids: composed.echoes, say: 'the person’s question was repeated as a component' });
  let ops: RepOp[] = composed.ops;
  const held = allocateCommands(commandsIn, c, ctx.said);
  findings.push(...held.findings);
  const commands = held.commands;

  const before = new Set(ctx.rep.items.map((i) => i.id));
  const apply = (o: readonly RepOp[]) => applyRepOps(ctx.rep, o, { by: 'ai', at: ctx.at, turn: ctx.turn });
  let res = apply(ops);
  // the id each new component was asked for (the operations name it so), by the id it was given
  const wantedOf = (r: typeof res) => new Map(r.ids.map(([w, a]) => [a, w]));
  let wanted = wantedOf(res);
  const nameOf = (id: string) => wanted.get(id) ?? id;
  const addedOf = (r: typeof res) => r.rep.items.filter((i) => !before.has(i.id));
  let added = addedOf(res);

  const extra: RepOp[] = [];
  const dropped = new Set<string>();
  const attend = (id: string, attention: Attention) => extra.push({ op: 'attend', id: nameOf(id), attention });
  const visible = (it: RepItem) => !it.alloc?.attention && !extra.some((o) => o.op === 'attend' && o.id === nameOf(it.id) && o.attention !== 'visible');
  const roleOf = (it: RepItem) => c.components.find((x) => x.id === nameOf(it.id) || x.id === it.id)?.role ?? it.alloc?.role;
  // within the scope: what the contract needs is never left out or deferred
  const protectedItem = (it: RepItem) => isDisclosure(it, c.disclose) || roleOf(it) === 'essential' || c.scope.essential.some((e) => mentions(it, e));
  // under the load limits only disclosures are never folded; what the contract needs gives way last
  const unfoldable = (it: RepItem) => isDisclosure(it, c.disclose);
  const needed = (it: RepItem) => roleOf(it) === 'essential' || c.scope.essential.some((e) => mentions(it, e));

  // 2. scope: what is excluded is left out; what is deferred is kept within reach, off the canvas
  for (const it of added) {
    if (protectedItem(it)) continue;
    const ex = c.scope.excluded.find((e) => mentions(it, e));
    if (ex) {
      dropped.add(it.id);
      findings.push({ kind: 'excluded', fix: 'narrow', ids: [nameOf(it.id)], say: `“${it.text.slice(0, 60)}” is about ${ex}, which this answer leaves out` });
      continue;
    }
    const df = c.scope.deferred.find((d) => mentions(it, d));
    if (df) {
      dropped.add(it.id);
      findings.push({ kind: 'deferred', fix: 'narrow', ids: [nameOf(it.id)], say: `“${it.text.slice(0, 60)}” is about ${df}, kept for later rather than shown now` });
    }
  }

  // 2b. scope inflation, at a foundational allocation: concepts nobody asked about and the contract does not name are
  // kept within reach (deferred), not put in front of the person. Variables and equations are folded, never left out
  // (the model's calculation rests on them); a plot keeps the curves in scope and gives the rest up to the deferred.
  const deferredLabels: string[] = [];
  if (ctx.strict) {
    const scope = scopeTerms(c, ctx);
    const declared = c.scope.essential.length > 0;
    for (const it of added) {
      if (dropped.has(it.id)) continue;
      // a plot keeps its curves in scope however central it is; the curves nobody asked about go to the deferred
      if (it.kind === 'plot' && declared) {
        const keepSeries = (x: unknown) => {
          const label = String(obj(x)?.label ?? '');
          if (!label || !beyond(label, scope).length) return true;
          deferredLabels.push(label);
          return false;
        };
        ops = ops.map((o) => {
          if (o.op !== 'add') return o;
          const item = obj((o as { item: unknown }).item);
          if (!item || item.id !== nameOf(it.id)) return o;
          const prim = obj(item.prim);
          const data = prim ? obj(prim.data) : null;
          if (Array.isArray(item.series)) return { ...o, item: { ...item, series: item.series.filter(keepSeries) } } as RepOp;
          if (prim && data && Array.isArray(data.series)) return { ...o, item: { ...item, prim: { ...prim, data: { ...data, series: data.series.filter(keepSeries) } } } } as RepOp;
          return o;
        });
        continue;
      }
      if (protectedItem(it)) continue;
      const out = beyond(shownWords(it), scope);
      if (!out.length || termsOf(shownWords(it)).length === 0) continue;
      // with no scope declared, only what shares nothing with the request gives way (the request alone is a thin scope)
      if (!declared && termsOf(shownWords(it)).some((w) => scope.has(w))) continue;
      // labels (a measure, a person, a thing) go to the deferred; sentences and the model's own parts are folded
      if (!declared || !(it.kind === 'metric' || it.kind === 'entity')) {
        attend(it.id, it.kind === 'variable' || it.kind === 'equation' ? 'inspect' : 'expandable');
        findings.push({ kind: 'deferred', fix: 'narrow', ids: [nameOf(it.id)], say: `“${it.text.slice(0, 60)}” goes beyond what was asked (${out.slice(0, 3).join(', ')}): folded` });
      } else {
        dropped.add(it.id);
        deferredLabels.push(it.text.slice(0, 60));
        findings.push({ kind: 'deferred', fix: 'narrow', ids: [nameOf(it.id)], say: `“${it.text.slice(0, 60)}” goes beyond what was asked (${out.slice(0, 3).join(', ')}): kept for later` });
      }
    }
    if (deferredLabels.length) {
      res = apply(ops);
      wanted = wantedOf(res);
      added = addedOf(res);
    }
  }

  // 3. responsibility
  const coach = c.responsibility === 'coach';
  for (const it of added) {
    if (dropped.has(it.id)) continue;
    if (coach && answerLike(it)) {
      attend(it.id, 'concealed');
      findings.push({ kind: 'misaligned', fix: 'narrow', ids: [nameOf(it.id)], say: 'the answer was shown where the person asked to work it out: held back until they ask for it' });
    }
    if (c.intent === 'diagnose' && it.kind === 'statement' && MIND.test(it.text)) {
      findings.push({ kind: 'misaligned', fix: 'narrow', ids: [nameOf(it.id)], say: `“${it.text.slice(0, 60)}” states someone’s inner life as fact: it is a possibility, shown as one` });
      ops = ops.map((o) => (o.op === 'add' && obj((o as { item: unknown }).item)?.id === nameOf(it.id) ? ({ ...o, item: { ...(o as { item: Record<string, unknown> }).item, kind: 'hypothesis', status: 'open' } } as RepOp) : o));
    }
  }

  // 4. load: the levels' limits, by what the turn adds
  const live = () => added.filter((it) => !dropped.has(it.id) && visible(it));
  const lim = { density: LIMITS.density[c.levels.density], controls: LIMITS.interaction[c.levels.interaction], math: LIMITS.math[c.levels.math], visual: LIMITS.visual[c.levels.visual] };
  const foldWhere = (pick: (it: RepItem) => boolean, keep: number, attention: Attention, kind: FindingKind, why: string) => {
    const xs = live().filter(pick);
    if (xs.length <= keep) return;
    // disclosures stay; what the contract needs gives way last, supporting material first
    const order = (it: RepItem) => (unfoldable(it) ? 1000 : 0) + (needed(it) ? 100 : 0) + (roleOf(it) === 'supporting' ? -100 : 0) + GIVES_WAY.indexOf(it.kind);
    const keepers = new Set([...xs].sort((a, b) => order(b) - order(a)).slice(0, keep).map((i) => i.id));
    const folded = xs.filter((i) => !keepers.has(i.id) && !unfoldable(i));
    for (const it of folded) attend(it.id, attention);
    if (folded.length) findings.push({ kind, fix: 'narrow', ids: folded.map((i) => nameOf(i.id)), say: why });
  };
  foldWhere((it) => it.kind === 'variable', lim.visual.controls ? lim.controls : 0, 'inspect', 'controls', `more controls than this question calls for (${lim.controls} at most shown)`);
  foldWhere((it) => it.kind === 'equation', lim.math.equations, 'inspect', 'math', `more equations than this question calls for (${lim.math.equations} at most shown)`);
  if (!lim.math.metrics) foldWhere((it) => it.kind === 'metric', 0, 'inspect', 'math', 'computed measures this question does not call for');
  foldWhere((it) => PRIMARY_KINDS.has(it.kind), lim.visual.primary, 'expandable', 'visual', `more primary visuals than this question calls for (${lim.visual.primary} at most)`);
  // redundancy: a component restating another added with it
  const texts = live().filter((it) => TEXT_KINDS.has(it.kind));
  for (let i = 0; i < texts.length; i++)
    for (let j = 0; j < i; j++)
      if (!dropped.has(texts[j].id) && !dropped.has(texts[i].id) && !protectedItem(texts[i]) && restates(texts[i].text, texts[j].text) && restates(texts[j].text, texts[i].text)) {
        dropped.add(texts[i].id);
        findings.push({ kind: 'redundant', fix: 'narrow', ids: [nameOf(texts[i].id)], say: `“${texts[i].text.slice(0, 60)}” restates “${texts[j].text.slice(0, 60)}”` });
      }
  // the rest of what is shown, by density (controls and equations are held to their own dimensions above)
  foldWhere((it) => it.kind !== 'variable' && it.kind !== 'equation', lim.density.visible, 'expandable', 'excess', `more on the canvas at once than this question calls for (${lim.density.visible} at most shown)`);
  // words: the supporting text gives way first
  const wordCount = () => live().reduce((n, it) => n + (TEXT_KINDS.has(it.kind) || it.kind === 'metric' ? wordsIn(it.text) : 2), 0);
  if (wordCount() > lim.density.words) {
    const order = (it: RepItem) => (needed(it) ? 100 : 0) + (roleOf(it) === 'supporting' ? -100 : 0) + GIVES_WAY.indexOf(it.kind);
    const xs = live().filter((it) => TEXT_KINDS.has(it.kind) && !unfoldable(it)).sort((a, b) => order(a) - order(b));
    const folded: string[] = [];
    for (const it of xs) {
      if (wordCount() <= lim.density.words || live().length <= 1) break;
      attend(it.id, 'expandable');
      folded.push(nameOf(it.id));
    }
    if (folded.length) findings.push({ kind: 'words', fix: 'narrow', ids: folded, say: `more words than this question calls for (about ${lim.density.words})` });
  }

  // decorative relations: more connections than components to connect, the generic ones first
  const newRelations = ops.filter((o) => o.op === 'relate') as Extract<RepOp, { op: 'relate' }>[];
  const budget = Math.max(2, live().length);
  if (newRelations.length > budget) {
    const generic = newRelations.filter((r) => r.kind === 'relates' || r.kind === 'about');
    const cut = new Set([...generic, ...newRelations.filter((r) => !generic.includes(r))].slice(0, newRelations.length - budget));
    ops = ops.filter((o) => !cut.has(o as never));
    findings.push({ kind: 'decorative', fix: 'narrow', ids: [], say: `${cut.size} connections that add nothing to what is shown` });
  }

  // 5. what is missing (asked of the model again)
  const after = res.rep.items.filter((it) => !dropped.has(it.id));
  const shown = (it: RepItem) => (before.has(it.id) ? !it.alloc?.attention : visible(it));
  for (const e of c.scope.essential) {
    const hits = after.filter((it) => mentions(it, e));
    if (!hits.length) findings.push({ kind: 'missing', fix: 'repair', ids: [], say: `nothing shows ${e}, which the answer needs` });
    else if (!hits.some(shown)) for (const it of hits.slice(0, 2)) extra.push({ op: 'attend', id: nameOf(it.id), attention: 'visible' });
  }
  for (const d of c.disclose) {
    const ok = after.some((it) => isDisclosure(it, [d]) && shown(it)) || (d === 'uncertainty' && after.some((it) => it.kind === 'hypothesis' && shown(it)));
    if (!ok) findings.push({ kind: 'disclosure', fix: 'repair', ids: [], say: d === 'assumptions' ? 'the assumptions the answer rests on are not shown (as assumption components)' : d === 'uncertainty' ? 'what is uncertain or unknown is not shown (unknowns, possibilities held open, an important caveat)' : 'where to get help now is not shown (an important caveat)' });
  }
  const building = live().filter((it) => PRIMARY_KINDS.has(it.kind) || it.kind === 'variable' || it.kind === 'equation').length + commands.filter((x) => MODEL_COMMANDS.test(String(obj(x)?.command ?? ''))).length;
  const updates = ops.filter((o) => o.op === 'update' || o.op === 'model' || o.op === 'status' || o.op === 'answer').length;
  const n = live().length;
  if (!n && !updates && !commands.length) findings.push({ kind: 'under', fix: 'repair', ids: [], say: 'the answer adds nothing the person can see' });
  else if ((c.intent === 'concept' || c.intent === 'diagnose' || c.intent === 'decide' || c.intent === 'explore') && n + building < 2 && !updates && !c.evolve)
    findings.push({ kind: 'under', fix: 'repair', ids: [], say: 'too little to satisfy what was asked: one component cannot carry it' });
  if (coach && n > 0 && live().every((it) => it.kind === 'question'))
    findings.push({ kind: 'under', fix: 'repair', ids: [], say: 'only questions: set the problem up and give the person something to work with (a first step, a check), holding the answer back' });
  const wantsVisual = rank('visual', c.levels.visual) >= rank('visual', 'diagram');
  const hasVisual = res.rep.items.some((it) => PRIMARY_KINDS.has(it.kind));
  if (wantsVisual && !building && !hasVisual && !c.evolve) {
    const say =
      c.intent === 'decide'
        ? 'the options are described in words: compare them in a matrix (options against the criteria that decide between them), with the trade-offs and assumptions as components'
        : composed.gaps.find((g) => g.kind === 'visual')?.say ?? 'the allocation calls for one primary visual (a graph, table, timeline or diagram) and the answer has none: build it, with words only where nothing else carries the meaning';
    findings.push({ kind: 'composition', fix: 'repair', ids: [], say });
  } else if (rank('visual', c.levels.visual) >= rank('visual', 'elements') && rank('density', c.levels.density) >= rank('density', 'concise')) {
    const th = composed.gaps.find((g) => g.kind === 'text_heavy');
    if (th) findings.push({ kind: 'composition', fix: 'repair', ids: [], say: th.say });
  }

  // 6. the operations, narrowed
  const out: RepOp[] = [];
  const gone = new Set([...dropped].map(nameOf));
  for (const o of ops) {
    if (o.op === 'add' && gone.has(String(obj((o as { item: unknown }).item)?.id ?? ''))) continue;
    if ((o.op === 'relate' || o.op === 'unrelate') && (gone.has((o as { from: string }).from) || gone.has((o as { to: string }).to))) continue;
    out.push(o);
  }
  // a deferred concept is kept within reach
  const deferredNow = findings.filter((f) => f.kind === 'deferred').map((f) => /is about (.+?), kept for later/.exec(f.say)?.[1]).filter((x): x is string => !!x);
  const deferList = [...new Set([...c.scope.deferred, ...deferredNow, ...deferredLabels])].slice(0, 8);
  if (deferList.length) out.push({ op: 'allocate', set: { defer: deferList.map((concept) => ({ concept, ...(c.target[0] ? { near: c.target[0].replace(/^r:/, '') } : {}) })) } });
  out.push(...extra.filter((o) => !(o.op === 'attend' && gone.has(o.id))));
  res = apply(out);
  wanted = wantedOf(res);
  added = addedOf(res);
  const shownNow = added.filter((it) => !it.alloc?.attention);
  const measure: Measure = {
    added: added.length,
    visible: shownNow.length,
    words: shownNow.reduce((k, it) => k + (TEXT_KINDS.has(it.kind) || it.kind === 'metric' ? wordsIn(it.text) : 2), 0),
    primary: shownNow.filter((it) => PRIMARY_KINDS.has(it.kind)).length,
    controls: shownNow.filter((it) => it.kind === 'variable').length,
    equations: shownNow.filter((it) => it.kind === 'equation').length,
    relations: out.filter((o) => o.op === 'relate').length,
  };
  const score = findings.reduce((k, f) => k + (f.fix === 'repair' ? 10 : 1) * Math.max(1, f.ids.length), 0);
  return { findings, ops: out, commands, score, measure };
}

/** Said to the model when its proposal needs repair: what does not fit, and the contract again. */
export function repairNote(v: Validation, contractLines: string): string {
  const need = v.findings.filter((f) => f.fix === 'repair');
  const narrowed = v.findings.filter((f) => f.fix === 'narrow' && f.kind !== 'echo').slice(0, 6);
  return [
    'Your answer does not fit what this turn was allocated. Answer again with the whole JSON object (read, allocation, ops, and anything else), keeping to the allocation:',
    contractLines,
    'What must change:',
    ...need.map((f) => `- ${f.say}`),
    ...(narrowed.length ? ['Also (these were trimmed from your answer; leave them out):', ...narrowed.map((f) => `- ${f.say}`)] : []),
    'Never repeat the person’s question as a component. Words only where no component can carry the meaning; explanations go in "detail".',
  ].join('\n');
}
