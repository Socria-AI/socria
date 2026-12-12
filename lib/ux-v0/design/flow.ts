// lib/ux-v0/design/flow.ts — one request, start to finish: written, drawn as it streams, carried out, looked at once.
//
//   the person's words ──► the designer writes (streamed) ──► drawn as it grows (applyAnswer, partial)
//                                   │ complete
//                                   ▼
//                       carried out (applyAnswer): cleaned, ids given, what failed listed
//                                   │ an artboard made or rewritten?
//                                   ▼
//                       one look at the rendered pictures ──► precise edits to those artboards only, or "ok"
//                                   ▼
//                       a version, and a turn that says what really changed
//
// The transport is the browser's route call (components/ux-v0/design/useDesigner.ts) or the benchmark's; the bench
// is whatever can draw an artboard as a picture and say what it measured. No loop: at most one look per request.

import { applyAnswer, changedSentence, type Applied } from './apply';
import { annotate, artboardOf, commit, newId, normalizeFindings, type DesignDoc, type DesignFinding, type DesignState, type DesignTurn } from './doc';
import { earlierFor, type EarlierVersion } from './history';
import { mergePins, pinNotes, pinsFrom } from './pins';
import type { Parse } from './elements';
import { parseAnswer, type Answer } from './protocol';
import { requestTier } from './request';
import type { Engine } from './routing';
import { unservedFaces } from './frame';
import { unsupportedClaims } from './production';
import type { Seen } from './seen';

export interface WriteBody {
  mode: 'write' | 'look' | 'review';
  words: string;
  doc: DesignDoc;
  kind: string;
  format: string;
  memory: DesignState['memory'];
  turns: DesignTurn[];
  comments: DesignState['comments'];
  assets: { id: string; name: string; width: number; height: number; note?: string }[];
  selection?: DesignTurn['selection'];
  answering?: { text: string; options: string[] } | null;
  system?: { name: string; rules: string[] } | null;
  measured?: Record<string, string[]>;
  /** look: the artboards looked at, their pictures in the same order, and what was done */
  artboards?: string[];
  pictures?: string[];
  made?: string;
  picture?: string | null;
  /** the earlier versions the words point at, with the artboards in question as they were */
  earlier?: EarlierVersion[];
  /** the pictures the request is about, shown to the designer (two at most: just attached, or pointed at in words) */
  shown?: { id: string; name: string; src: string }[];
  /** the company the project belongs to, as the designer is told of it (lib/ux-v0/company) */
  company?: unknown;
  /** its id: the brand Socria Memory reads this work's decisions and standards for (lib/ux-v0/memory-server.ts) */
  companyId?: string;
  /** the model the person chose for the designer: automatic (read from the request), Sonnet or Opus (lib/ux-v0/design/routing.ts) */
  engine?: Engine;
  /** a request the workspace made for a known kind of work, and how many formats at once (routing reads these) */
  kind_of?: 'remix' | 'batch' | 'branch';
  formats?: number;
  /** what was learnt of the person's taste across projects (memory.ts memoryLines), and the references they brought */
  taste?: string[];
  references?: string[];
  /** material the person chose for this request, exactly as it is: collection items, elements picked to remix */
  material?: string[];
  /** what was retrieved and used in recent work (seen.ts), so this one can vary from it */
  seen?: Seen;
  /** a look: measured signs that the design may be less developed than its brief asks (form.ts developmentSigns) */
  signs?: string[];
}

/** What the route told the designer from the knowledge library, as the browser keeps it (lib/ux-v0/knowledge/for-design.ts). */
export interface Told {
  precedents: { id: string; title: string; institution: string; url: string; dhash?: string }[];
  faces: string[];
  heuristics: string[];
}

export type Sent = { ok: true; text: string; model: string | null; usage: Record<string, unknown> | null; tier?: string | null; effort?: string | null; why?: string[]; notice?: string | null; told?: Told | null; memory?: MadeMemory | null } | { ok: false; error: string; cancelled?: boolean; signIn?: boolean; limit?: boolean };

/** What Socria Memory gave the designer for a request, as the route said (shown as "Memory used"). */
export type MadeMemory = NonNullable<NonNullable<DesignTurn['made']>['memory']>;

export interface Transport {
  send(body: WriteBody, onText: (delta: string, reset?: boolean) => void, signal?: AbortSignal): Promise<Sent>;
}

export interface Bench {
  /** the artboard as a picture (a data URL), or null */
  picture(a: DesignDoc['artboards'][number], tokens: string): Promise<string | null>;
  /** what was measured on these artboards as drawn (cut text, things outside), said */
  measure(doc: DesignDoc, ids: string[]): Promise<Record<string, string[]>>;
  /** the development signs found by the last measure of these artboards (form.ts), when the bench counts form */
  signs?(ids: string[]): string[];
}

export interface Request {
  words: string;
  selection?: DesignTurn['selection'];
  answering?: { text: string; options: string[] } | null;
  system?: { name: string; rules: string[] } | null;
  /** send a picture of the selected artboard with the request (a change of look) */
  withPicture?: boolean;
  /** no look after (variations made in bulk, the benchmark's control) */
  noLook?: boolean;
  /** the company the project belongs to, as the designer is told of it */
  company?: unknown;
  /** its id, for Socria Memory (the brand this work is for) */
  companyId?: string | null;
  /** pictures the project may use beyond its own (the company's library), told to the designer with how each may be used */
  library?: { id: string; name: string; width: number; height: number; note?: string }[];
  /**
   * The pictures this request is about, for the designer to look at (a screenshot to rethink, a photograph to build
   * around): each a picture the project or the library holds, as a data address, two at most.
   */
  shown?: { id: string; name: string; src: string }[];
  /** the model the person chose: automatic, Sonnet or Opus */
  engine?: Engine;
  /** a request for a known kind of work (a remix, a batch of formats, a branch), and how many formats */
  kindOf?: 'remix' | 'batch' | 'branch';
  formats?: number;
  /** what was learnt of the person's taste across projects, and the references they brought, in words */
  taste?: string[];
  references?: string[];
  /** material the person chose for this request (collections.ts itemMaterial, snippets.ts snippetMaterial) */
  material?: string[];
  /** what was retrieved and used in recent work, to vary from (seen.ts) */
  seen?: Seen;
  /** what the conversation shows as the person's turn, when the designer is sent more (an answer turned into art direction) */
  say?: string;
}

export type Outcome =
  | { kind: 'done'; state: DesignState; turn: DesignTurn; applied: Applied; looked: Looked | null; usage: Record<string, unknown>[]; told?: Told | null }
  | { kind: 'question'; state: DesignState; turn: DesignTurn; question: { text: string; options: string[] }; usage: Record<string, unknown>[] }
  | { kind: 'failed'; error: string; cancelled?: boolean; signIn?: boolean; limit?: boolean };

export interface Looked {
  ok: boolean;
  said: string;
  /** edits the look made, carried out */
  fixed: number;
  /** edits it made to artboards it was not shown, set aside */
  held: number;
  failed: string[];
}

const now = () => Date.now();

/** Which model made a turn, at what effort and why, as the route said it (absent when it did not say). */
const madeOf = (sent: { model?: string | null; tier?: string | null; effort?: string | null; why?: string[]; notice?: string | null; memory?: MadeMemory | null }): Pick<DesignTurn, 'made'> =>
  sent.model ? { made: { model: sent.model, ...(sent.tier ? { tier: sent.tier } : {}), ...(sent.effort ? { effort: sent.effort } : {}), ...(sent.why?.length ? { why: sent.why } : {}), ...(sent.notice ? { notice: sent.notice } : {}), ...(sent.memory ? { memory: sent.memory } : {}) } } : {};

function bodyOf(s: DesignState, r: Request, extra: Partial<WriteBody> = {}): WriteBody {
  return {
    mode: 'write',
    words: r.words,
    doc: s.doc,
    kind: s.kind,
    format: s.format,
    memory: s.memory,
    turns: s.turns.slice(-12),
    comments: s.comments.filter((c) => !c.resolved).slice(-20),
    assets: [...s.assets.map((a) => ({ id: a.id, name: a.name, width: a.width, height: a.height, ...(a.note ? { note: a.note } : {}) })), ...(r.library ?? []).filter((l) => !s.assets.some((a) => a.id === l.id)).map((l) => ({ id: l.id, name: l.name, width: l.width, height: l.height, ...(l.note ? { note: l.note } : {}) }))].slice(0, 40),
    selection: r.selection ?? null,
    answering: r.answering ?? null,
    system: r.system ?? null,
    ...(r.company ? { company: r.company } : {}),
    ...(r.companyId ? { companyId: r.companyId } : {}),
    ...(r.engine && r.engine !== 'auto' ? { engine: r.engine } : {}),
    ...(r.kindOf ? { kind_of: r.kindOf } : {}),
    ...(r.formats ? { formats: r.formats } : {}),
    ...(r.taste?.length ? { taste: r.taste } : {}),
    ...(r.references?.length ? { references: r.references } : {}),
    ...(r.material?.length ? { material: r.material } : {}),
    ...(r.seen ? { seen: r.seen } : {}),
    ...extra,
  };
}

/** What each artboard does against what the person said to keep (pins.ts), in words, by artboard. */
function pinFacts(doc: DesignDoc, ids: readonly string[], pins: DesignState['memory']['pins']): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!pins) return out;
  for (const id of ids) {
    const a = doc.artboards.find((x) => x.id === id);
    const notes = a && !a.locked ? pinNotes(a, doc.tokens, pins) : [];
    if (notes.length) out[id] = notes;
  }
  return out;
}

/** Everything the person has given: the brief, what they said, what was decided, the company's facts. */
const givenOf = (s: DesignState, words: string, company: unknown): string =>
  [s.memory.brief, words, ...s.memory.decisions, ...s.turns.filter((t) => t.role === 'person').map((t) => t.text), company ? JSON.stringify(company) : ''].join(' \n ');

/** Figures and attributed quotations on these artboards that nobody gave (production.ts), by artboard. */
function claimFacts(doc: DesignDoc, ids: readonly string[], given: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const id of ids) {
    const a = doc.artboards.find((x) => x.id === id);
    if (!a || a.locked) continue;
    const text = a.html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<svg[\s\S]*?<\/svg>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');
    const found = unsupportedClaims(text, given);
    if (found.length) out[id] = found;
  }
  return out;
}

const mergeFacts = (...all: Record<string, string[]>[]): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const m of all) for (const [k, v] of Object.entries(m)) out[k] = [...(out[k] ?? []), ...v];
  return out;
};

/** A request in words, carried out (see the head of this file). */
export async function runRequest(
  s0: DesignState,
  r: Request,
  t: Transport,
  b: Bench,
  o: { parse: Parse; onDraft?: (doc: DesignDoc, answer: Answer) => void; onPhase?: (p: 'writing' | 'looking' | 'fixing') => void; signal?: AbortSignal; now?: number }
): Promise<Outcome> {
  const at = o.now ?? now();
  const person: DesignTurn = { id: newId('t'), role: 'person', text: r.say ?? r.words, at, ...(r.selection ? { selection: r.selection } : {}) };
  // measured facts and a picture of the selected artboard travel with a request about it
  const sel = artboardOf(s0.doc, r.selection?.artboard);
  const measured = sel ? mergeFacts(withFaces(await b.measure(s0.doc, [sel.id]).catch(() => ({})), s0.doc, [sel.id]), pinFacts(s0.doc, [sel.id], s0.memory.pins)) : {};
  const picture = sel && r.withPicture ? await b.picture(sel, s0.doc.tokens).catch(() => null) : null;
  // the earlier versions the words point at ("the colours from before", "the type from version 3")
  const earlier = earlierFor(s0, r.words, sel ? [sel.id] : s0.doc.artboards.length <= 2 ? s0.doc.artboards.map((a) => a.id) : []);
  let raw = '';
  let lastDraw = 0;
  // one id for each new artboard, from its first drawn line to the answer's end
  const names: Record<string, string> = {};
  const draw = () => {
    if (!o.onDraft) return;
    const ans = parseAnswer(raw);
    o.onDraft(applyAnswer(s0.doc, ans, { parse: o.parse, format: s0.format, partial: true, names }).doc, ans);
  };
  o.onPhase?.('writing');
  const sent = await t.send(
    bodyOf(s0, r, { measured, ...(picture ? { picture } : {}), ...(earlier.length ? { earlier } : {}), ...(r.shown?.length ? { shown: r.shown.slice(0, 2) } : {}) }),
    (d, reset) => {
      raw = reset ? '' : raw + d;
      if (Date.now() - lastDraw > 350) {
        lastDraw = Date.now();
        draw();
      }
    },
    o.signal
  );
  if (!sent.ok) return { kind: 'failed', error: sent.error, cancelled: sent.cancelled, signIn: sent.signIn, limit: sent.limit };
  const usage: Record<string, unknown>[] = sent.usage ? [sent.usage] : [];
  const answer = parseAnswer(sent.text);
  const applied = applyAnswer(s0.doc, answer, { parse: o.parse, format: s0.format, names });
  let memory = applied.remember.length ? { ...s0.memory, decisions: [...new Set([...s0.memory.decisions, ...applied.remember])].slice(-30) } : s0.memory;
  // typography or colour the person said to keep: taken from the artboard named, as it is, and held from now on
  for (const k of applied.keep) {
    const a = artboardOf(applied.doc, k.artboard) ?? artboardOf(s0.doc, k.artboard);
    if (a) memory = { ...memory, pins: mergePins(memory.pins, pinsFrom(a, applied.doc.tokens, k.what)) };
  }

  // an exception to the brand the person authorized: held for this project, and no longer reported
  for (const x of applied.allow) {
    const had = memory.allowed?.[x.what] ?? [];
    if (!had.some((v) => v.toLowerCase() === x.value.toLowerCase())) memory = { ...memory, allowed: { ...(memory.allowed ?? {}), [x.what]: [...had, x.value].slice(-12) } };
  }

  // a question, and nothing made: asked as a question
  if (applied.question && !applied.touched.length && !applied.removed.length && !applied.tokensChanged) {
    const turn: DesignTurn = { id: newId('t'), role: 'designer', text: [answer.say, applied.question.text].filter(Boolean).join('\n\n'), at: at + 1, options: applied.question.options, ...madeOf(sent) };
    return { kind: 'question', state: { ...s0, memory, turns: [...s0.turns, person, turn] }, turn, question: applied.question, usage };
  }

  let doc = applied.doc;
  let looked: Looked | null = null;
  // one look, at the artboards made or rewritten whole — and at those edited for a change of feel or of the whole
  // (premium work: is the change there to see?). An exact edit to something named is not looked at.
  const rewritten = answer.blocks.filter((x) => x.kind === 'artboard').map((x) => applied.ids[(x as { id: string }).id] ?? (x as { id: string }).id);
  const broad = requestTier(r.words, s0.doc.artboards.length > 0).tier === 'premium';
  const edited = broad ? applied.touched.filter((id) => s0.doc.artboards.some((a) => a.id === id)) : [];
  const candidates = [...new Set([...rewritten, ...edited])].filter((id) => doc.artboards.some((a) => a.id === id));
  // (three artboards to a look. When more were made, the ones with something measured wrong on them are looked at
  // first; a second look is taken only where a measured fault would otherwise go unseen; what is still unseen and
  // not clean is said to the person — never passed off as checked)
  const unseen: string[] = [];
  if (candidates.length && !r.noLook && !o.signal?.aborted) {
    o.onPhase?.('looking');
    const facts = candidates.length > 3 ? withFaces(await b.measure(doc, candidates).catch(() => ({})), doc, candidates) : null;
    const troubled = (id: string) => (facts?.[id]?.length ?? 0) > 0;
    // (of those with nothing measured wrong, one of each kind before a second of any: a slide of a carousel and the
    // story beside it tell a look more than three slides of the carousel)
    const kindOf = (id: string) => {
      const a = artboardOf(doc, id);
      return a ? `${a.format}${a.seconds ? ' moving' : ''}` : '';
    };
    const clean = candidates.filter((id) => !troubled(id));
    const kinds = new Set(candidates.filter(troubled).map(kindOf));
    const fresh = clean.filter((id) => !kinds.has(kindOf(id)) && !!kinds.add(kindOf(id)));
    const ranked = facts ? [...candidates.filter(troubled), ...fresh, ...clean.filter((id) => !fresh.includes(id))] : candidates;
    const rounds = [ranked.slice(0, 3), ranked.slice(3).filter(troubled).slice(0, 3)].filter((ids) => ids.length);
    const made = changedSentence(applied, doc);
    for (const ids of rounds) {
      if (o.signal?.aborted) break;
      const l = await lookOnce(doc, ids, r.words, made, { ...s0, memory }, t, b, { ...o, system: r.system, company: r.company, library: r.library });
      if (!l) break;
      looked = looked ? { ok: looked.ok && l.looked.ok, said: [looked.said, l.looked.said].filter(Boolean).join(' '), fixed: looked.fixed + l.looked.fixed, held: looked.held + l.looked.held, failed: [...looked.failed, ...l.looked.failed] } : l.looked;
      doc = l.doc;
      if (l.usage) usage.push(l.usage);
    }
    const seen = new Set(rounds.flat());
    for (const id of ranked) if (!seen.has(id) && troubled(id)) unseen.push(`“${artboardOf(doc, id)?.name ?? 'An artboard'}” was not looked at as drawn (a look takes three artboards at a time, twice at most). Measured on it: ${facts![id].slice(0, 2).join('; ')}.`);
  }

  const changed = changedSentence(applied, doc);
  // what was made against what the person said to keep, as it stands after the look: said, never hidden
  const offPins = Object.entries(pinFacts(doc, [...new Set([...applied.touched, ...applied.made])], memory.pins)).map(([id, notes]) => `“${artboardOf(doc, id)?.name ?? 'An artboard'}” is ${notes.join('; and ')}.`);
  const failed = [...applied.failed, ...(looked?.failed ?? []), ...offPins, ...unseen.slice(0, 4)];
  const designChanged = applied.touched.length > 0 || applied.removed.length > 0 || applied.tokensChanged;
  const noted = applied.locked.length > 0 || applied.keep.length > 0 || applied.allow.length > 0;
  const said = designChanged || noted ? answer.say || changed : `${answer.say ? `${answer.say}\n\n` : ''}Nothing on the design changed.`;
  // (a lock or a kept decision alone is a note on the design, not a new version of it)
  const s1 = designChanged ? commit({ ...s0, memory }, doc, r.words, 'model', at + 2) : applied.locked.length ? annotate({ ...s0, memory }, doc) : { ...s0, memory };
  const turn: DesignTurn = {
    id: newId('t'),
    role: 'designer',
    text: said,
    at: at + 2,
    ...(s1.at !== s0.at ? { version: s1.at } : {}),
    touched: [...new Set([...applied.touched, ...applied.made])],
    ...(failed.length ? { failed } : {}),
    ...madeOf(sent),
  };
  return { kind: 'done', state: { ...s1, turns: [...s1.turns, person, turn] }, turn, applied, looked, usage, told: sent.told ?? null };
}

/** What was measured, with any face the artboard asks for that the library cannot serve (drawn in a fallback). */
function withFaces(measured: Record<string, string[]>, doc: DesignDoc, ids: string[]): Record<string, string[]> {
  const out = { ...measured };
  for (const id of ids) {
    const a = doc.artboards.find((x) => x.id === id);
    const missing = a ? unservedFaces(a, doc.tokens) : [];
    if (missing.length) out[id] = [...(out[id] ?? []), `not in the font library, so drawn in a fallback face: ${missing.join(', ')} — use a library face`];
  }
  return out;
}

async function lookOnce(
  doc: DesignDoc,
  ids: string[],
  words: string,
  made: string,
  s: DesignState,
  t: Transport,
  b: Bench,
  o: { parse: Parse; signal?: AbortSignal; onPhase?: (p: 'writing' | 'looking' | 'fixing') => void; system?: Request['system']; company?: unknown; library?: Request['library'] }
): Promise<{ looked: Looked; doc: DesignDoc; usage: Record<string, unknown> | null } | null> {
  const boards = ids.map((id) => doc.artboards.find((a) => a.id === id)!).filter(Boolean);
  const pictures: string[] = [];
  for (const a of boards) {
    const p = await b.picture(a, doc.tokens).catch(() => null);
    if (!p) return null;
    pictures.push(p);
  }
  const measured = mergeFacts(withFaces(await b.measure(doc, ids).catch(() => ({})), doc, ids), pinFacts(doc, ids, s.memory.pins), claimFacts(doc, ids, givenOf(s, words, o.company)));
  // what the frame counted of each sheet's form, as signs to weigh against the brief (never a verdict: form.ts)
  const signs = b.signs ? b.signs(ids) : [];
  const sent = await t.send(bodyOf({ ...s, doc }, { words, system: o.system ?? null, company: o.company, library: o.library }, { mode: 'look', artboards: ids, pictures, made, measured, ...(signs.length ? { signs } : {}) }), () => {}, o.signal);
  if (!sent.ok) return null;
  const ans = parseAnswer(sent.text);
  // a look corrects what was just made: edits to the artboards it was shown, nothing else
  const kept = ans.blocks.filter((x) => x.kind === 'edit' && ids.includes(x.artboard));
  const held = ans.blocks.length - kept.length - ans.blocks.filter((x) => x.kind === 'remember').length;
  if (!kept.length) return { looked: { ok: ans.ok || !ans.blocks.length, said: ans.say, fixed: 0, held: Math.max(0, held), failed: [] }, doc, usage: sent.usage };
  o.onPhase?.('fixing');
  const fixed = applyAnswer(doc, { ...ans, blocks: kept }, { parse: o.parse, format: s.format });
  return { looked: { ok: false, said: ans.say, fixed: fixed.touched.length, held: Math.max(0, held), failed: fixed.failed }, doc: fixed.doc, usage: sent.usage };
}

// ── a review: what a critical eye finds, for the person to act on or set aside ──

export type ReviewOutcome = { kind: 'done'; state: DesignState; turn: DesignTurn; findings: DesignFinding[]; usage: Record<string, unknown>[] } | { kind: 'failed'; error: string; cancelled?: boolean; signIn?: boolean; limit?: boolean };

/**
 * The artboards looked at critically (at most three, with their pictures and what was measured on them), against
 * what the person asked for, the brief, the brand and what they said to keep. Nothing on the design changes: the
 * findings are kept on the designer's turn, each to be applied or set aside by the person.
 */
export async function runReview(
  s0: DesignState,
  r: { words: string; artboards: string[]; system?: Request['system']; company?: unknown; library?: Request['library']; facts?: Record<string, string[]>; engine?: Engine },
  t: Transport,
  b: Bench,
  o: { signal?: AbortSignal; now?: number; onPhase?: (p: 'writing' | 'looking' | 'fixing') => void }
): Promise<ReviewOutcome> {
  const at = o.now ?? now();
  const ids = r.artboards.filter((id) => s0.doc.artboards.some((a) => a.id === id)).slice(0, 3);
  if (!ids.length) return { kind: 'failed', error: 'Select the artboard to review.' };
  const words = r.words.trim() || 'Review this design.';
  const pictures: string[] = [];
  for (const id of ids) {
    const p = await b.picture(artboardOf(s0.doc, id)!, s0.doc.tokens).catch(() => null);
    if (!p) return { kind: 'failed', error: 'The design could not be drawn to be looked at.' };
    pictures.push(p);
  }
  o.onPhase?.('looking');
  const measured = mergeFacts(withFaces(await b.measure(s0.doc, ids).catch(() => ({})), s0.doc, ids), pinFacts(s0.doc, ids, s0.memory.pins), claimFacts(s0.doc, ids, givenOf(s0, words, r.company)), r.facts ?? {});
  const sent = await t.send(bodyOf(s0, { words, system: r.system ?? null, company: r.company, library: r.library, engine: r.engine }, { mode: 'review', artboards: ids, pictures, measured }), () => {}, o.signal);
  if (!sent.ok) return { kind: 'failed', error: sent.error, cancelled: sent.cancelled, signIn: sent.signIn, limit: sent.limit };
  const answer = parseAnswer(sent.text);
  // (a review changes nothing: only what it found is read, and only about artboards it was shown)
  const found = answer.blocks.filter((x): x is Extract<typeof x, { kind: 'finding' }> => x.kind === 'finding');
  const findings = normalizeFindings(
    found
      .map((f) => ({ id: newId('f'), kind: f.type, artboard: ids.includes(f.artboard) ? f.artboard : ids.length === 1 ? ids[0] : '', element: f.element, text: f.text, fix: f.fix, status: 'open' }))
      .filter((f) => f.artboard)
      .map((f) => ({ ...f, element: f.element && artboardOf(s0.doc, f.artboard)?.html.includes(`data-sx="${f.element}"`) ? f.element : null }))
  );
  const person: DesignTurn = { id: newId('t'), role: 'person', text: words, at, selection: { artboard: ids[0], element: null, label: `“${artboardOf(s0.doc, ids[0])?.name ?? 'the design'}”` } };
  const turn: DesignTurn = { id: newId('t'), role: 'designer', text: answer.say || (findings.length ? 'Here is what I see.' : 'I found nothing that needs changing.'), at: at + 1, ...(findings.length ? { findings } : {}), ...madeOf(sent) };
  return { kind: 'done', state: { ...s0, turns: [...s0.turns, person, turn] }, turn, findings, usage: sent.usage ? [sent.usage] : [] };
}

/** A finding marked as applied or set aside, on the turn that holds it. */
export function markFinding(s: DesignState, id: string, status: DesignFinding['status']): DesignState {
  return { ...s, turns: s.turns.map((t) => (t.findings?.some((f) => f.id === id) ? { ...t, findings: t.findings.map((f) => (f.id === id ? { ...f, status } : f)) } : t)) };
}
