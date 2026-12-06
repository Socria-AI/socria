// lib/new-logos/composition-check.ts — WHAT A TURN BUILDS, CHECKED BEFORE IT REACHES THE CANVAS.
//
// The representation intelligence answers a question by composing the canvas out of native components (variables,
// equations, plots with points, regions and reference curves, metrics, timelines, steps, comparisons, people and
// possibilities, relations), with words only where nothing else carries the meaning. The prompt says so; this holds the
// parts of it that can be held in code, whatever the domain:
//
//   - the person's own question is never echoed back as a component (it is already theirs, in the Omnibox and the
//     history): an added question that restates what was just said is dropped, with what was joined to it;
//   - words stay short: a statement longer than a line keeps its first sentence and the rest moves into its detail,
//     shown only when the person opens it (progressive disclosure);
//   - a question about quantities that change together answered in words alone, or an answer that is a stack of
//     sentences with no structure, is a GAP: the route asks the model once more to compose it (the answer it already
//     gave stands if the second is no better).
//
// Nothing here knows any subject: the rules are about the shape of the answer, never its content. Pure: no I/O.

import type { RepOp } from './representation-ops';
import type { Representation } from './representation';

export type GapKind = 'visual' | 'text_heavy';
export interface Gap {
  kind: GapKind;
  /** said to the model when it is asked again */
  say: string;
}
export interface CompositionCheck {
  ops: RepOp[];
  /** questions dropped because they restated what the person said */
  echoes: string[];
  /** components whose words were cut to a line, the rest moved into their detail */
  shortened: string[];
  gaps: Gap[];
  /** what the turn builds, by form */
  forms: Record<Form, number>;
}

/** The forms an answer can take. */
export type Form = 'model' | 'structure' | 'relational' | 'text';
const MODEL_KINDS = new Set(['variable', 'equation', 'plot', 'space']);
const STRUCTURE_KINDS = new Set(['matrix', 'timeline', 'sequence', 'diagram', 'media']);
const RELATIONAL_KINDS = new Set(['entity', 'hypothesis', 'decision', 'goal', 'idea', 'candidate']);
const TEXT_KINDS = new Set(['statement', 'observation', 'caveat', 'assumption', 'unknown', 'question', 'document']);

/** Words a line may hold before the rest belongs in the detail, by kind. */
const LINE: Record<string, number> = { statement: 24, observation: 26, caveat: 26, assumption: 18, unknown: 22, decision: 16, goal: 16, hypothesis: 12, idea: 14, candidate: 16, question: 22 };

const STOP = new Set('the a an and or of to in on for is are was were be been being what which who whom whose why how when where do does did can could should would will shall may might must it its this that these those there their they them i me my we our you your he she his her with about from as at by into than then so if not no yes any all some more most less much many very just also please tell explain show give'.split(' '));
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const content = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[’']/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => (w.length > 2 || /^\d+$/.test(w)) && !STOP.has(w))
      .map((w) => w.replace(/(ies|es|s)$/, (m) => (m === 'ies' ? 'y' : '')))
  );

/** Whether a question restates what the person said: most of its meaningful words are theirs. */
export function restates(question: string, said: string): boolean {
  const q = content(question);
  if (!q.size) return false;
  const s = content(said);
  let shared = 0;
  for (const w of q) if (s.has(w)) shared++;
  return shared / q.size >= 0.6;
}

/** A line and what follows it: the first sentence, when the words run long. */
export function shorten(text: string, limit: number): { text: string; rest: string } | null {
  const t = text.trim();
  if (words(t).length <= limit) return null;
  const m = /^(.+?[.!?;])\s+(.+)$/s.exec(t);
  if (m && words(m[1]).length <= limit + 6) return { text: m[1].replace(/;$/, '.'), rest: m[2].trim() };
  // no sentence short enough to stand alone: the line is cut at a word, and the whole kept in the detail
  return { text: `${words(t).slice(0, limit).join(' ')}…`, rest: t };
}

/** Questions about quantities that move together, in any field: amounts, rates, change, dependence, curves. */
export const QUANTITATIVE =
  /\b(how (much|many|fast|far|long|quickly)|rates?|grow(s|th|ing)?|declin\w*|increas\w*|decreas\w*|ris(e|es|ing)|fall(s|ing)?|shift\w*|curves?|graphs?|plot\w*|slopes?|proportional|inversely|exponential\w*|linear(ly)?|functions? of|equilibri\w*|elastic\w*|marginal|depends? on|affect\w*|effects? of|impact of|relationship between|trade-?offs?|sensitiv\w*|per ?cent\w*|percentage|prices?|costs?|revenue|profit|interest|returns?|demand|supply|speed|velocity|accelerat\w*|force|energy|power|pressure|temperature|concentration|dose|probabilit\w*|distribution|population|volume|area|yield|output|wages?|inflation|rate of)\b|%/i;
const NOT_VISUAL_KINDS = /^(emotional|interpersonal|creative|philosophical)\b/i;

/** What the turn builds, by form. */
export function formsOf(ops: readonly RepOp[], commands: readonly unknown[] = []): Record<Form, number> {
  const f: Record<Form, number> = { model: 0, structure: 0, relational: 0, text: 0 };
  for (const o of ops) {
    if (o.op === 'model') f.model++;
    if (o.op !== 'add') continue;
    const it = (o as { item: Record<string, unknown> }).item;
    const k = String(it.kind);
    if (MODEL_KINDS.has(k) || (k === 'metric' && typeof it.expr === 'string' && it.expr.trim())) f.model++;
    else if (STRUCTURE_KINDS.has(k)) f.structure++;
    else if (RELATIONAL_KINDS.has(k)) f.relational++;
    else if (TEXT_KINDS.has(k) || k === 'metric') f.text++;
  }
  // a model or a computation asked of the engine builds one (lib/new-logos/engine/commands.ts)
  for (const c of commands) {
    const id = String((c as { command?: unknown })?.command ?? '');
    if (/^(model-of|graph|differentiate|integrate|solve|limit|features|tangent|taylor|revolve|to-3d|transform)$/.test(id)) f.model++;
  }
  return f;
}

const hasVisual = (rep: Representation) => rep.items.some((i) => MODEL_KINDS.has(i.kind) || STRUCTURE_KINDS.has(i.kind) || (i.kind === 'metric' && !!(i as { expr?: string }).expr));

/**
 * A turn's operations, checked: echoes dropped, long lines moved into their detail, and what is missing named.
 * `read` is how the model read the turn ("mathematical: …"); `rep` is the representation the turn changes.
 */
export function checkComposition(ops: readonly RepOp[], ctx: { said: string; read: string; rep: Representation; commands?: readonly unknown[] }): CompositionCheck {
  const echoes: string[] = [];
  const shortened: string[] = [];
  const existing = new Set(ctx.rep.items.map((i) => i.id));
  // 1. the person's question, restated: dropped (an existing question the person wrote is never touched)
  for (const o of ops) {
    if (o.op !== 'add') continue;
    const it = (o as { item: Record<string, unknown> }).item;
    const id = String(it.id ?? '');
    if (it.kind === 'question' && id && !existing.has(id) && restates(String(it.text ?? ''), ctx.said)) echoes.push(id);
  }
  const gone = new Set(echoes);
  const kept: RepOp[] = [];
  for (const o of ops) {
    if (o.op === 'add') {
      const a = o as { op: 'add'; item: Record<string, unknown>; near?: string };
      if (gone.has(String(a.item.id ?? ''))) continue;
      // 2. words to a line; the rest in the detail
      const item = { ...a.item };
      const limit = LINE[String(item.kind)];
      if (limit && typeof item.text === 'string') {
        const s = shorten(item.text, limit);
        if (s) {
          item.text = s.text;
          item.detail = [s.rest, typeof item.detail === 'string' ? item.detail : ''].filter(Boolean).join(' ').slice(0, 2000);
          shortened.push(String(item.id ?? ''));
        }
      }
      const next: { op: 'add'; item: Record<string, unknown>; near?: string } = { ...a, item };
      if (next.near && gone.has(next.near)) delete next.near;
      kept.push(next as RepOp);
      continue;
    }
    if ((o.op === 'relate' || o.op === 'unrelate') && (gone.has((o as { from: string }).from) || gone.has((o as { to: string }).to))) continue;
    kept.push(o);
  }

  // 3. what is missing
  const forms = formsOf(kept, ctx.commands ?? []);
  const gaps: Gap[] = [];
  const kind = ctx.read.split(':')[0]?.trim() ?? '';
  const visualFitting = !NOT_VISUAL_KINDS.test(kind);
  const quantitative = visualFitting && (/^(mathematical|scientific)$/i.test(kind) || QUANTITATIVE.test(ctx.said));
  const building = forms.model + forms.structure;
  if (quantitative && forms.text > 0 && building === 0 && !hasVisual(ctx.rep))
    gaps.push({
      kind: 'visual',
      say: 'The question is about quantities that change together, and the answer only describes them in words. Build the relationship itself: the quantities the person can change as variables (sensible ranges and units), the relationship as an equation or as plot series over those variables, a point on the curve at the current value (it moves ALONG the curve when that variable changes), a dashed reference curve at the starting values when other factors SHIFT the curve, metrics for what results. One short statement at most; the explanation goes in detail.',
    });
  if (visualFitting && forms.text >= 5 && building === 0 && forms.relational === 0)
    gaps.push({
      kind: 'text_heavy',
      say: 'The answer is a stack of sentences. Give it a structure that shows what the words list: a comparison (matrix) for options against criteria, a timeline for events, a sequence for steps, entities and relations for who or what acts on what, possibilities as hypotheses, a model for quantities. Keep at most two short statements.',
    });
  return { ops: kept, echoes, shortened, gaps, forms };
}

/** Said to the model when its answer left a gap: the whole answer again, composed. */
export function composeNote(gaps: readonly Gap[]): string {
  return [
    'Your answer cannot be used as it is: it puts into words what the canvas should show. Answer again with the whole JSON object (read, ops, and anything else), composing the answer from native components:',
    ...gaps.map((g) => `- ${g.say}`),
    'Never repeat the person’s question as a component. Words only where no component can carry the meaning: labels name, a statement is one sentence, explanations go in "detail".',
  ].join('\n');
}

/** Whether a second answer is better than the first: fewer gaps, or the same gaps with more built. */
export function better(second: CompositionCheck, first: CompositionCheck): boolean {
  if (second.gaps.length !== first.gaps.length) return second.gaps.length < first.gaps.length;
  return second.forms.model + second.forms.structure > first.forms.model + first.forms.structure;
}
