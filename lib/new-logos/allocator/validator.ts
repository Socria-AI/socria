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
import { itemById, type RepItem, type Representation } from '../representation';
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

const TEXT_KINDS = new Set(['statement', 'observation', 'caveat', 'assumption', 'unknown', 'question', 'document', 'hypothesis', 'decision', 'goal', 'entity', 'idea', 'candidate']);
const PRIMARY_KINDS = new Set(['plot', 'matrix', 'timeline', 'sequence', 'diagram', 'space', 'media']);
const MODEL_COMMANDS = /^(model-of|graph|differentiate|integrate|solve|limit|features|tangent|taylor|revolve|to-3d|transform)$/;
/** the order in which components give way when there is too much (first to fold first) */
const GIVES_WAY = ['caveat', 'observation', 'entity', 'question', 'statement', 'metric', 'equation', 'variable', 'idea', 'hypothesis', 'assumption', 'unknown', 'decision', 'goal'];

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
  /** what discovery was given to draw on: components of the person's other work (key:id) and research pages (urls);
   *  an idea may claim to come from these and nothing else */
  provenance?: { drawn: ReadonlySet<string>; urls: ReadonlySet<string> };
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

  // 2c. an exploration (or a creative collection) held to its allocation
  if (c.exploration || c.generation) {
    const r = c.generation ? genRules(ops, c, ctx, { before, added, nameOf, dropped, attend, findings }) : ideaRules(ops, c, ctx, { before, added, nameOf, dropped, attend, findings });
    ops = r.ops;
    if (r.changed) {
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

  // 4. load: the levels' limits, by what the turn adds (a creative collection's candidates and directions are held to
  // the generation's own caps, above)
  const live = () => added.filter((it) => !dropped.has(it.id) && visible(it));
  const governed = (it: RepItem) => !!c.generation && (it.kind === 'candidate' || it.kind === 'idea');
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
  const texts = live().filter((it) => TEXT_KINDS.has(it.kind) && !governed(it));
  for (let i = 0; i < texts.length; i++)
    for (let j = 0; j < i; j++)
      if (!dropped.has(texts[j].id) && !dropped.has(texts[i].id) && !protectedItem(texts[i]) && restates(texts[i].text, texts[j].text) && restates(texts[j].text, texts[i].text)) {
        dropped.add(texts[i].id);
        findings.push({ kind: 'redundant', fix: 'narrow', ids: [nameOf(texts[i].id)], say: `“${texts[i].text.slice(0, 60)}” restates “${texts[j].text.slice(0, 60)}”` });
      }
  // the rest of what is shown, by density (controls and equations are held to their own dimensions above)
  foldWhere((it) => it.kind !== 'variable' && it.kind !== 'equation' && !governed(it), lim.density.visible, 'expandable', 'excess', `more on the canvas at once than this question calls for (${lim.density.visible} at most shown)`);
  // words: the supporting text gives way first
  const wordCount = () => live().filter((it) => !governed(it)).reduce((n, it) => n + (TEXT_KINDS.has(it.kind) || it.kind === 'metric' ? wordsIn(it.text) : 2), 0);
  if (wordCount() > lim.density.words) {
    const order = (it: RepItem) => (needed(it) ? 100 : 0) + (roleOf(it) === 'supporting' ? -100 : 0) + GIVES_WAY.indexOf(it.kind);
    const xs = live().filter((it) => TEXT_KINDS.has(it.kind) && !unfoldable(it) && !governed(it)).sort((a, b) => order(a) - order(b));
    const folded: string[] = [];
    for (const it of xs) {
      if (wordCount() <= lim.density.words || live().length <= 1) break;
      attend(it.id, 'expandable');
      folded.push(nameOf(it.id));
    }
    if (folded.length) findings.push({ kind: 'words', fix: 'narrow', ids: folded, say: `more words than this question calls for (about ${lim.density.words})` });
  }

  // decorative relations: more connections than components to connect, the generic ones first
  const drawn = new Set(live().map((it) => nameOf(it.id)));
  const shownEnd = (id: string) => drawn.has(id) || (before.has(id) && !itemById(res.rep, id)?.alloc?.attention);
  const lineage = (r: Extract<RepOp, { op: 'relate' }>) => (!!c.exploration || !!c.generation) && (r.kind === 'derives' || r.kind === 'part_of');
  const newRelations = (ops.filter((o) => o.op === 'relate') as Extract<RepOp, { op: 'relate' }>[]).filter((r) => shownEnd(r.from) && shownEnd(r.to) && !lineage(r));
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
  const connects = ops.filter((o) => o.op === 'relate' || o.op === 'merge').length;
  const quietMove = (c.exploration && ['connect', 'organise', 'dedupe'].includes(c.exploration.move)) || (c.generation && c.generation.move === 'exclude');
  // (setting aside what matches something unwanted may find nothing to set aside: that is an answer too)
  if (!n && !updates && !commands.length && !(quietMove && (connects || c.generation?.move === 'exclude'))) findings.push({ kind: 'under', fix: 'repair', ids: [], say: quietMove ? 'nothing was connected, grouped or merged' : 'the answer adds nothing the person can see' });
  // (an exploratory move on what is here — one alternative, one combination, one challenge — can be one component)
  else if ((c.intent === 'concept' || c.intent === 'diagnose' || c.intent === 'decide' || c.intent === 'explore') && n + building < 2 && !updates && !c.evolve && !(quietMove && connects) && !(c.exploration && c.exploration.move !== 'start') && !(c.generation && c.generation.move !== 'generate'))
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

const DIVERGENT_KINDS = new Set(['idea', 'hypothesis']);
const ADD_ONLY_OPS = new Set(['update', 'remove', 'merge', 'status', 'answer', 'model', 'unrelate', 'put']);
/** moves whose new components have no single parent: a comparison, a grouping, a merge, a connection */
const NO_PARENT_MOVES = new Set(['practical', 'organise', 'dedupe', 'connect']);
const MOVE_LABEL: Partial<Record<string, string>> = { explore: 'explored', branch: 'alternative', diverge: 'different direction', discover: 'from another field', develop: 'developed', combine: 'combined', challenge: 'challenges' };

/**
 * A brainstorm held to its allocation, deterministically:
 *  - the original is kept: an exploratory move adds; it never rewrites, removes or merges what is there (merging is
 *    only for removing repetition);
 *  - provenance is real: an idea "from research" cites a page it was given, an idea "from your work" points at a
 *    component it was given; otherwise it is a suggestion;
 *  - directions are distinct: one that restates an idea already here is left out;
 *  - the breadth holds: directions beyond it are folded, within reach;
 *  - a combination combines: derived from every idea it combines, and more than their descriptions joined;
 *  - new directions sit with what they came from (connected to the idea they explore, the goal they serve);
 *  - convergent work does not keep diverging: fresh directions not derived from what is being judged are folded.
 */
function ideaRules(
  input: RepOp[],
  c: AllocationContract,
  ctx: Ctx,
  k: { before: ReadonlySet<string>; added: RepItem[]; nameOf: (id: string) => string; dropped: Set<string>; attend: (id: string, a: Attention) => void; findings: Finding[] }
): { ops: RepOp[]; changed: boolean } {
  const e = c.exploration!;
  let ops = input;
  let changed = false;
  const targets = c.target.map((r) => r.replace(/^r:/, '')).filter((id) => k.before.has(id));
  const itemOf = (o: RepOp) => (o.op === 'add' ? obj((o as { item: unknown }).item) : null);
  // the original is kept
  if (e.move !== 'dedupe') {
    const kept = ops.filter((o) => {
      if (!ADD_ONLY_OPS.has(o.op)) return true;
      const id = String((o as { id?: unknown }).id ?? (o as { ids?: unknown[] }).ids?.[0] ?? (o as { from?: unknown }).from ?? '');
      return !k.before.has(id) && o.op !== 'merge' && o.op !== 'unrelate';
    });
    if (kept.length !== ops.length) {
      k.findings.push({ kind: 'misaligned', fix: 'narrow', ids: [], say: `${ops.length - kept.length} change${ops.length - kept.length === 1 ? '' : 's'} to what was already here: an exploration adds beside the original, it never rewrites or removes it` });
      ops = kept;
      changed = true;
    }
  }
  // provenance is real
  ops = ops.map((o) => {
    const item = itemOf(o);
    if (!item) return o;
    const next = { ...item };
    if (!fixProvenance(next, ctx.provenance, k.findings)) return o;
    changed = true;
    return { ...o, item: next } as RepOp;
  });
  // what this turn adds, as ideas
  const newIdeas = () => k.added.filter((it) => DIVERGENT_KINDS.has(it.kind) && !k.dropped.has(it.id));
  // distinct: a direction restating an idea already here is left out
  const existing = ctx.rep.items.filter((it) => (it.kind === 'idea' || it.kind === 'hypothesis') && !k.added.some((a) => a.id === it.id));
  const earlier: RepItem[] = [];
  for (const it of newIdeas()) {
    const twin = existing.find((x) => restates(it.text, x.text) && restates(x.text, it.text));
    const sibling = twin ? undefined : earlier.find((x) => restates(it.text, x.text) && restates(x.text, it.text));
    if (twin || sibling) {
      k.dropped.add(it.id);
      k.findings.push({ kind: 'redundant', fix: 'narrow', ids: [k.nameOf(it.id)], say: twin ? `“${it.text.slice(0, 60)}” is “${twin.text.slice(0, 60)}”, already here` : `“${it.text.slice(0, 60)}” repeats another direction given with it` });
    } else earlier.push(it);
  }
  // a combination combines
  if (e.move === 'combine' && targets.length >= 2) {
    const made = newIdeas();
    if (!made.length) k.findings.push({ kind: 'missing', fix: 'repair', ids: [], say: 'no new concept was made from the selected ideas: add one idea that arises from them together' });
    const parents = targets.map((id) => itemById(ctx.rep, id)).filter((x): x is RepItem => !!x);
    for (const it of made) {
      const mine = new Set(termsOf(it.text));
      const joined = parents.every((p) => {
        const t = termsOf(p.text);
        return t.length > 0 && t.filter((w) => mine.has(w)).length / t.length >= 0.7;
      });
      if (joined) k.findings.push({ kind: 'misaligned', fix: 'repair', ids: [k.nameOf(it.id)], say: `“${it.text.slice(0, 60)}” joins the ideas’ descriptions: say the new concept their combination makes possible` });
    }
  }
  // convergent work does not keep diverging: a fresh direction the model did not tie to what is being judged is
  // folded, within reach (decided before anything is tied for it)
  // (with nothing selected, every idea already here is what is being judged)
  const judged = targets.length ? targets : ctx.rep.items.filter((it) => DIVERGENT_KINDS.has(it.kind)).map((it) => it.id);
  const tied = (it: RepItem) => ops.some((o) => o.op === 'relate' && ((o as { from: string }).from === k.nameOf(it.id) || (o as { from: string }).from === it.id) && judged.includes((o as { to: string }).to));
  const unparented = NO_PARENT_MOVES.has(e.move);
  const strays = new Set<string>();
  if (e.thinking === 'converge' && judged.length && unparented) {
    const fresh = newIdeas().filter((it) => !tied(it));
    for (const it of fresh) {
      k.attend(it.id, 'expandable');
      strays.add(it.id);
    }
    if (fresh.length) k.findings.push({ kind: 'excess', fix: 'narrow', ids: fresh.map((i) => k.nameOf(i.id)), say: 'new possibilities while the person is judging and developing: kept within reach, not in view' });
  }
  // developed into something concrete: what that thing is made of
  if (e.move === 'develop' && e.toward) {
    const made = k.added.filter((it) => !k.dropped.has(it.id));
    const has = (...kinds: string[]) => made.some((it) => kinds.includes(it.kind));
    const need =
      e.toward === 'experiment'
        ? [!has('hypothesis') && 'the hypothesis being tested (a hypothesis component)', !has('metric', 'variable') && 'what to measure (a metric or variable component)'].filter(Boolean)
        : e.toward === 'business'
          ? [!has('variable', 'equation', 'metric') && 'the key numbers (variables and equations, computed live)'].filter(Boolean)
          : e.toward === 'plan'
            ? [!has('sequence', 'timeline') && 'the steps (a sequence or timeline)'].filter(Boolean)
            : e.toward === 'decision'
              ? [!has('matrix', 'table') && 'the options against the criteria (a comparison)'].filter(Boolean)
              : [];
    if (need.length) k.findings.push({ kind: 'missing', fix: 'repair', ids: [], say: `developed into ${e.toward === 'experiment' ? 'an experiment' : e.toward === 'business' ? 'a business model' : e.toward === 'plan' ? 'a plan' : 'a decision framework'}, it does not yet show ${need.join(' or ')}` });
  }
  // judged for practicality: by criteria the person can see
  if (e.move === 'practical' && !k.added.some((it) => !k.dropped.has(it.id) && it.kind === 'matrix')) {
    k.findings.push({ kind: 'missing', fix: 'repair', ids: [], say: 'the ideas are judged without visible criteria: compare them in a matrix (ideas against the criteria that matter)' });
  }
  // new directions sit with what they came from (a comparison, a grouping or a connection has no single parent)
  const linked = (id: string) => ops.some((o) => o.op === 'relate' && ((o as { from: string }).from === k.nameOf(id) || (o as { to: string }).to === k.nameOf(id) || (o as { from: string }).from === id || (o as { to: string }).to === id));
  const goal = k.added.find((it) => it.kind === 'goal');
  const relates: RepOp[] = [];
  for (const it of k.added) {
    if (k.dropped.has(it.id) || strays.has(it.id) || it === goal || linked(it.id) || (unparented && targets.length)) continue;
    const label = MOVE_LABEL[e.move];
    if (e.move === 'combine' && targets.length >= 2 && DIVERGENT_KINDS.has(it.kind)) {
      for (const t of targets) relates.push({ op: 'relate', from: k.nameOf(it.id), to: t, kind: 'derives', label: 'combined' });
    } else if (targets.length) {
      relates.push(e.move === 'challenge' ? { op: 'relate', from: k.nameOf(it.id), to: targets[0], kind: it.kind === 'assumption' ? 'supports' : 'about', ...(label ? { label } : {}) } : { op: 'relate', from: k.nameOf(it.id), to: targets[0], kind: 'derives', ...(label ? { label } : {}) });
    } else if (goal && DIVERGENT_KINDS.has(it.kind)) {
      relates.push({ op: 'relate', from: k.nameOf(it.id), to: k.nameOf(goal.id), kind: 'part_of' });
    }
  }
  if (e.move === 'combine' && targets.length >= 2)
    for (const it of newIdeas())
      for (const t of targets)
        if (!ops.some((o) => o.op === 'relate' && ((o as { from: string }).from === k.nameOf(it.id) || (o as { from: string }).from === it.id) && (o as { to: string }).to === t) && !relates.some((r) => (r as { from: string }).from === k.nameOf(it.id) && (r as { to: string }).to === t))
          relates.push({ op: 'relate', from: k.nameOf(it.id), to: t, kind: 'derives', label: 'combined' });
  if (relates.length) {
    ops = [...ops, ...relates];
    changed = true;
  }
  // the breadth holds
  const limit = LIMITS.breadth[e.breadth];
  const shown = newIdeas().filter((it) => !it.alloc?.attention && !strays.has(it.id));
  if (shown.length > limit) {
    const extra = shown.slice(limit);
    for (const it of extra) k.attend(it.id, 'expandable');
    k.findings.push({ kind: 'excess', fix: 'narrow', ids: extra.map((i) => k.nameOf(i.id)), say: `more directions than this exploration calls for (${limit} in view; the rest folded, within reach)` });
  }
  return { ops, changed };
}

const GEN_LABEL: Partial<Record<string, string>> = { vary: 'variation', blend: 'blend', steer: 'steered', refine: 'refined' };
/** A score without a basis: "8/10", "92%", "4.5", "★★★★". */
const SCORE = /^(\d+(\.\d+)?\s*(\/\s*\d+|%|out of \d+)?|[★☆✦*]{2,})$/;
const sameText = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const lettersIn = (t: string) => (t.match(/\p{L}/gu) ?? []).length;
/** How alike two short texts are (pairs of letters in common): which of several candidates a variation comes from. */
function alike(a: string, b: string): number {
  const pairs = (t: string) => {
    const x = sameText(t).replace(/ /g, '');
    const out: string[] = [];
    for (let k = 0; k < x.length - 1; k++) out.push(x.slice(k, k + 2));
    return out;
  };
  const pa = pairs(a), pb = pairs(b);
  if (!pa.length || !pb.length) return 0;
  const rest = [...pb];
  let n = 0;
  for (const p of pa) {
    const k = rest.indexOf(p);
    if (k >= 0) {
      n++;
      rest.splice(k, 1);
    }
  }
  return (2 * n) / (pa.length + pb.length);
}

/**
 * A creative collection held to its allocation, deterministically:
 *  - what is here stays: a generative move adds; it changes nothing already here, except setting aside what the person
 *    asked to have set aside (and only open candidates), or saying what a selected candidate means;
 *  - new candidates are new: never one already here (in any standing), never one the person set aside, never one with
 *    what they asked to avoid, never two alike in one turn;
 *  - provenance is real (shared with ideas), and a meaning is checked only on research given;
 *  - every candidate is the form asked for, open (only the person shortlists or sets aside), with the steering it was
 *    made under recorded as its generation context;
 *  - each sits where it belongs: in a direction (part_of), the directions part of the objective; a variation, blend,
 *    steer or refinement derived from what it comes from;
 *  - the counts hold (directions, candidates per direction or per candidate varied; the rest folded within reach), and
 *    a first collection really has several directions;
 *  - "shorter" is shorter; a comparison is a table with no invented scores, and what can be counted is counted by the
 *    engine (letters, for names and terms).
 */
function genRules(
  input: RepOp[],
  c: AllocationContract,
  ctx: Ctx,
  k: { before: ReadonlySet<string>; added: RepItem[]; nameOf: (id: string) => string; dropped: Set<string>; attend: (id: string, a: Attention) => void; findings: Finding[] }
): { ops: RepOp[]; changed: boolean } {
  const g = c.generation!;
  let ops = input;
  let changed = false;
  const targets = c.target.map((r) => r.replace(/^r:/, '')).filter((id) => k.before.has(id));
  const existing = (id: string) => itemById(ctx.rep, id);
  // what is here stays
  const kept = ops.filter((o) => {
    if (o.op === 'status') {
      const it = existing(String((o as { id?: unknown }).id ?? ''));
      const to = (o as { status?: unknown }).status;
      return g.move === 'exclude' && it?.kind === 'candidate' && it.status === 'open' && (to === 'rejected' || to === 'ruled_out');
    }
    if (o.op === 'update' && g.move === 'meaning') {
      const it = existing(String((o as { id?: unknown }).id ?? ''));
      return it?.kind === 'candidate' && targets.includes(it.id);
    }
    if (!ADD_ONLY_OPS.has(o.op)) return true;
    return false;
  });
  if (kept.length !== ops.length) {
    k.findings.push({ kind: 'misaligned', fix: 'narrow', ids: [], say: `${ops.length - kept.length} change${ops.length - kept.length === 1 ? '' : 's'} to what was already here: generation adds candidates beside what is there; only the person shortlists, sets aside or rewords` });
    ops = kept;
    changed = true;
  }
  // setting aside, saying what something means and checking add nothing; a comparison adds its table, no candidates
  const addsNothing = g.move === 'exclude' || g.move === 'meaning' || g.move === 'check';
  const extra = k.added.filter((it) => !k.dropped.has(it.id) && (addsNothing || (g.move === 'compare' && it.kind === 'candidate')));
  for (const it of extra) k.dropped.add(it.id);
  if (extra.length) k.findings.push({ kind: 'misaligned', fix: 'narrow', ids: extra.map((i) => k.nameOf(i.id)), say: `${extra.length} new component${extra.length === 1 ? '' : 's'} where this move adds none` });
  // a meaning: only what it means (and the pages it rests on), checked only on research given
  if (g.move === 'meaning') {
    ops = ops.map((o) => {
      if (o.op !== 'update') return o;
      const set = obj((o as { set?: unknown }).set) ?? {};
      const next: Record<string, unknown> = { kind: 'candidate', ...(set.meaning !== undefined ? { meaning: set.meaning } : {}), ...(set.links !== undefined ? { links: set.links } : {}) };
      fixProvenance(next, ctx.provenance, k.findings);
      const m = obj(next.meaning);
      const clean: Record<string, unknown> = { ...(m ? { meaning: { text: String(m.text ?? ''), checked: m.checked === true && !!next.links } } : typeof next.meaning === 'string' ? { meaning: { text: next.meaning, checked: false } } : {}), ...(next.links ? { links: next.links } : {}) };
      changed = true;
      return { ...o, set: clean } as RepOp;
    });
    if (!ops.some((o) => o.op === 'update')) k.findings.push({ kind: 'missing', fix: 'repair', ids: [], say: 'nothing says what it means: set its "meaning" (checked only from research given), or say it was not checked' });
  }
  // new candidates: the form asked for, open, their generation context, real provenance
  const context = `${g.move}${g.steer.length ? ` · ${g.steer.slice(0, 3).join('; ')}` : ''}`.slice(0, 120);
  ops = ops.map((o) => {
    if (o.op !== 'add') return o;
    const item = obj((o as { item: unknown }).item);
    if (!item || item.kind !== 'candidate') return o;
    const next: Record<string, unknown> = { ...item, form: ['name', 'phrase', 'term', 'concept', 'narrative', 'solution'].includes(String(item.form)) ? item.form : g.form, status: 'open', gen: context };
    fixProvenance(next, ctx.provenance, k.findings);
    changed = true;
    return { ...o, item: next } as RepOp;
  });
  const newCands = () => k.added.filter((it) => it.kind === 'candidate' && !k.dropped.has(it.id));
  const newDirs = () => k.added.filter((it) => it.kind === 'idea' && !k.dropped.has(it.id));
  // new candidates are new
  const here = ctx.rep.items.filter((it) => it.kind === 'candidate');
  const seen = new Map<string, RepItem>(here.map((it) => [sameText(it.text), it] as const));
  const avoid = g.avoid.map((a) => termsOf(a)).filter((t) => t.length);
  for (const it of newCands()) {
    const n = sameText(it.text);
    const twin = seen.get(n);
    const traits = 'traits' in it && Array.isArray(it.traits) ? it.traits.join(' ') : '';
    const words = new Set(termsOf(`${it.text} ${traits}`));
    const unwanted = avoid.find((t) => t.every((w) => words.has(w)));
    if (twin) {
      k.dropped.add(it.id);
      k.findings.push({ kind: 'redundant', fix: 'narrow', ids: [k.nameOf(it.id)], say: twin.kind === 'candidate' && twin.status === 'rejected' ? `“${it.text.slice(0, 40)}” was set aside by the person: never proposed again` : `“${it.text.slice(0, 40)}” is here already` });
    } else if (unwanted) {
      k.dropped.add(it.id);
      k.findings.push({ kind: 'misaligned', fix: 'narrow', ids: [k.nameOf(it.id)], say: `“${it.text.slice(0, 40)}” is what the person asked to avoid (${unwanted.join(' ')})` });
    } else seen.set(n, it);
  }
  // "shorter" is shorter
  const wantsShorter = [...g.change, ...(g.move === 'steer' ? g.steer.slice(-1) : [])].some((x) => /\bshort(er)?\b/i.test(x));
  if (wantsShorter && targets.length && (g.form === 'name' || g.form === 'term')) {
    const shortest = Math.min(...targets.map((t) => lettersIn(existing(t)?.text ?? '')).filter((x) => x > 0));
    for (const it of newCands())
      if (lettersIn(it.text) >= shortest) {
        k.dropped.add(it.id);
        k.findings.push({ kind: 'misaligned', fix: 'narrow', ids: [k.nameOf(it.id)], say: `“${it.text.slice(0, 40)}” is not shorter than what it was asked to be shorter than` });
      }
  }
  // where each belongs
  const relatesFrom = (id: string, kind?: string) => ops.filter((o) => o.op === 'relate' && ((o as { from: string }).from === k.nameOf(id) || (o as { from: string }).from === id) && (!kind || (o as { kind: string }).kind === kind));
  const goal = k.added.find((it) => it.kind === 'goal' && !k.dropped.has(it.id)) ?? ctx.rep.items.find((it) => it.kind === 'goal');
  const relates: RepOp[] = [];
  const dirs = newDirs();
  if (goal) for (const d of dirs) if (!relatesFrom(d.id, 'part_of').length) relates.push({ op: 'relate', from: k.nameOf(d.id), to: k.added.includes(goal) ? k.nameOf(goal.id) : goal.id, kind: 'part_of' });
  const label = GEN_LABEL[g.move];
  for (const it of newCands()) {
    if (g.move === 'blend' && targets.length >= 2) {
      for (const t of targets) if (!relatesFrom(it.id, 'derives').some((o) => (o as { to: string }).to === t)) relates.push({ op: 'relate', from: k.nameOf(it.id), to: t, kind: 'derives', label: 'blend' });
      continue;
    }
    if (relatesFrom(it.id).length) continue;
    if (label && targets.length) {
      // from the one it is most like (several were varied together)
      const from = [...targets].sort((a, b) => alike(it.text, existing(b)?.text ?? '') - alike(it.text, existing(a)?.text ?? ''))[0];
      relates.push({ op: 'relate', from: k.nameOf(it.id), to: from, kind: 'derives', label });
    } else if (dirs.length === 1) relates.push({ op: 'relate', from: k.nameOf(it.id), to: k.nameOf(dirs[0].id), kind: 'part_of' });
  }
  if (relates.length) {
    ops = [...ops, ...relates];
    changed = true;
  }
  // the counts hold: directions, then candidates per direction (or per candidate varied); the rest kept within reach
  const dirOf = (id: string) => (relatesFrom(id, 'part_of')[0] as { to?: string } | undefined)?.to ?? (relates.find((r) => (r as { from: string }).from === k.nameOf(id) && (r as { kind: string }).kind === 'part_of') as { to?: string } | undefined)?.to;
  if (['generate', 'direction', 'surprise'].includes(g.move)) {
    const extraDirs = dirs.slice(Math.max(1, g.directions));
    for (const d of extraDirs) k.attend(d.id, 'expandable');
    if (extraDirs.length) k.findings.push({ kind: 'excess', fix: 'narrow', ids: extraDirs.map((d) => k.nameOf(d.id)), say: `more directions than this collection calls for (${g.directions} in view; the rest folded, within reach)` });
  }
  const byGroup = new Map<string, RepItem[]>();
  for (const it of newCands()) {
    const key = g.move === 'vary' || g.move === 'steer' || g.move === 'refine' || g.move === 'blend' ? (targets.length > 1 && g.move !== 'blend' ? String((relatesFrom(it.id, 'derives')[0] as { to?: string } | undefined)?.to ?? (relates.find((r) => (r as { from: string }).from === k.nameOf(it.id)) as { to?: string } | undefined)?.to ?? '') : '*') : dirOf(it.id) ?? '*';
    byGroup.set(key, [...(byGroup.get(key) ?? []), it]);
  }
  const cap = Math.max(1, g.each);
  const folded: RepItem[] = [];
  for (const [, xs] of byGroup) for (const it of xs.slice(cap)) folded.push(it);
  for (const it of folded) k.attend(it.id, 'expandable');
  if (folded.length) k.findings.push({ kind: 'excess', fix: 'narrow', ids: folded.map((i) => k.nameOf(i.id)), say: `more candidates than this calls for (${cap} at a time; the rest folded, within reach)` });
  // a first collection has several directions, really
  if (g.move === 'generate' && g.directions >= 2) {
    const used = new Set(newCands().map((it) => dirOf(it.id)).filter(Boolean));
    if (used.size < 2) k.findings.push({ kind: 'missing', fix: 'repair', ids: [], say: `the collection has ${used.size ? 'one direction' : 'no directions'}: give ${g.directions} genuinely different creative directions (each an idea, part_of the goal), each with its candidates part_of it` });
  }
  if (['generate', 'direction', 'surprise', 'vary', 'blend', 'steer', 'refine'].includes(g.move) && !newCands().length) k.findings.push({ kind: 'missing', fix: 'repair', ids: [], say: 'no new candidates: add them as components (kind "candidate"), never as words' });
  // a comparison: one table, no invented scores, and what can be counted counted by the engine
  if (g.move === 'compare') {
    const tableOp = ops.find((o) => o.op === 'add' && obj((o as { item: unknown }).item)?.kind === 'matrix') as Extract<RepOp, { op: 'add' }> | undefined;
    if (!tableOp) k.findings.push({ kind: 'missing', fix: 'repair', ids: [], say: 'no comparison: one matrix, the candidates against the criteria that matter, in words' });
    else {
      const t = obj(tableOp.item)!;
      const rows = Array.isArray(t.rows) ? (t.rows as unknown[]).filter(Array.isArray) as unknown[][] : [];
      const scored = rows.some((r) => r.slice(1).some((cell) => SCORE.test(String(cell ?? '').trim())));
      if (scored) k.findings.push({ kind: 'misaligned', fix: 'repair', ids: [], say: 'the comparison gives scores with nothing behind them: say it in words (how it sounds, what it suggests), never as numbers or ratings' });
      const cols = Array.isArray(t.columns) ? (t.columns as unknown[]).map((x) => String(x)) : [];
      if ((g.form === 'name' || g.form === 'term') && rows.length && !cols.some((x) => /^letters$/i.test(x))) {
        const named = new Map(targets.map((id) => existing(id)).filter((x): x is RepItem => !!x).map((x) => [sameText(x.text), x.text] as const));
        const counted = rows.map((r) => {
          const name = named.get(sameText(String(r[0] ?? ''))) ?? String(r[0] ?? '');
          return [...r, String(lettersIn(name))];
        });
        ops = ops.map((o) => (o === tableOp ? ({ ...o, item: { ...t, columns: [...cols, 'Letters'], rows: counted } } as RepOp) : o));
        changed = true;
      }
    }
  }
  return { ops, changed };
}

/**
 * Provenance is real (ideas and candidates alike): a page is cited only if it was given; a component of the person's
 * work is claimed only if it was given; "from research" and "from your work" stand only on those; a meaning is checked
 * only when it rests on a page given. What claims more is shown as what it is: a suggestion. Changes `next` in place;
 * whether anything changed.
 */
function fixProvenance(next: Record<string, unknown>, provenance: Ctx['provenance'], findings: Finding[]): boolean {
  const prov = provenance ?? { drawn: new Set<string>(), urls: new Set<string>() };
  let touched = false;
  if (Array.isArray(next.links)) {
    const ok = next.links.filter((l) => prov.urls.has(String(obj(l)?.url ?? '')));
    if (ok.length !== next.links.length) {
      touched = true;
      if (ok.length) next.links = ok;
      else delete next.links;
    }
  }
  if (next.kind === 'idea' || next.kind === 'candidate') {
    const f = obj(next.from);
    const fromOk = !!f && prov.drawn.has(`${f.key}:${f.id}`);
    if (next.from && !fromOk) {
      delete next.from;
      touched = true;
    }
    const basis = String(next.basis ?? 'suggested');
    const backed = basis === 'researched' ? !!next.links || (Array.isArray(next.cites) && next.cites.length > 0) : basis === 'project' ? !!next.from : true;
    if (!backed) {
      next.basis = 'suggested';
      touched = true;
      findings.push({ kind: 'misaligned', fix: 'narrow', ids: [String(next.id ?? '')], say: `“${String(next.text ?? '').slice(0, 60)}” claimed to come from ${basis === 'project' ? 'the person’s work' : 'research'} without anything given to back it: shown as a suggestion` });
    }
    const m = obj(next.meaning);
    if (m && m.checked === true && !next.links) {
      next.meaning = { ...m, checked: false };
      touched = true;
      findings.push({ kind: 'misaligned', fix: 'narrow', ids: [String(next.id ?? '')], say: `what “${String(next.text ?? '').slice(0, 40)}” means was called checked without research given: shown as not checked` });
    }
  }
  return touched;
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
