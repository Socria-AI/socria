// app/api/new-logos/represent/route.ts
// POST { conversationId, message: { id, content }, history?, about?, sourceIds?, docIds?, local?: { representation } }
//   → { representation, version, log, entry, record, changes, near, alternatives, persisted }
//
// THE REPRESENTATION INTELLIGENCE. What the person says on a conversation's canvas is not answered with a message: it
// changes the conversation's REPRESENTATION (lib/new-logos/representation.ts). This reads the turn with what the
// representation already holds, what was said before (including turns made in the other interface and not yet
// represented), what the person is pointing at, and the passages of their documents that bear on it; asks the model
// for operations (lib/new-logos/represent-prompt.ts); reads its answer leniently (represent-model.ts) and applies it
// strictly (representation-ops.ts) as the assistant's, with the person's message taken in. The person's message was
// saved to the conversation before this was asked; the page saves `record` — the turn in words, built from the
// items — as the reply, so the other interface shows the same conversation.
//
// Gated as every route that asks a model for the person: signed in, rate-limited as a chat turn, a new conversation
// counted against the month's conversations as the chat route counts it, the trial's tokens (Sleep Mode), each call
// metered. A second attempt after an unreadable answer is ours, uncounted. Nothing is saved from an answer that
// leaves the representation empty.
//
// THE ANSWER IS COMPOSED, NEVER A REPLY. What comes back is checked as a composition (composition-check.ts): the
// person's question restated as a component is dropped, long lines keep their first sentence with the rest moved into
// detail, and an answer that describes in words what should be built (quantities answered in prose; a stack of
// sentences with no structure) is asked for once more, composed (ours, uncounted; the first stands if the second is
// no better). There is no reply to fall back to.
//
// BEFORE THE WORKSPACES' TABLE EXISTS the turn is still composed: the page sends the representation it holds
// (`local`), the same rules apply to it, nothing is written, and the page keeps the result on the device
// (`persisted: false`). The conversation's messages are saved through the conversation API as always.

import { NextRequest, NextResponse } from 'next/server';
import { contextOf } from '@/lib/new-logos/reasoning';
import { materialise } from '@/lib/new-logos/scenarios';
import OpenAI from 'openai';
import { tracked } from '@/lib/openai-usage';
import { chooseAuxModel, firstAccepted, tierOf } from '@/lib/model-router';
import { meterFor, sleepAnswer, sleepGate } from '@/lib/sleep-server';
import { uncounted, withMeter } from '@/lib/token-meter';
import { resolvePlanForRequest } from '@/lib/socria-one-server';
import { limitOf } from '@/lib/entitlements';
import { chatAlreadyCounted, checkAllowance } from '@/lib/usage';
import { claimUnit, refusal } from '@/lib/quota';
import { enforceRateLimit } from '@/lib/rate-limit';
import { reportUpstream } from '@/lib/upstream-error';
import { LOGOS_MODEL } from '@/lib/logos';
import { bodyUpTo, signedIn, unauthorized } from '@/lib/new-logos/http';
import { NlSetupError } from '@/lib/new-logos/store';
import { statusOf } from '@/lib/new-logos/ops';
import { supabaseRepresentationStore } from '@/lib/new-logos/representation-store-supabase';
import { supabaseSourceStore } from '@/lib/new-logos/source-store-supabase';
import { passagesFor } from '@/lib/new-logos/source-ops';
import { outlineOf } from '@/lib/new-logos/sources';
import { CANDIDATE_FORMS, briefOf, clip, itemById, recordOf, sanitizeRepresentation, type CandidateForm, type ItemOf } from '@/lib/new-logos/representation';
import { applyRepOps, valuesOf, type RepOp } from '@/lib/new-logos/representation-ops';
import { readModelOutput } from '@/lib/new-logos/represent-model';
import { REPAIR_NOTE, REPRESENT_SYSTEM, representUser, type TurnContext } from '@/lib/new-logos/represent-prompt';
import { CONVERSATION_ID_RE, assistantTurn, loadRepresentation, localTurn, logLines, relatedWork } from '@/lib/new-logos/representation-service';
import { allocate, allocationSummary, allocationText, runTurn } from '@/lib/new-logos/allocator/allocator';
import { ADJUST_MOVES, type Adjustment, type IdeaRequest } from '@/lib/new-logos/allocator/signals';
import { GEN_MOVES, IDEA_MOVES, TOWARDS, type Toward } from '@/lib/new-logos/allocator/contract';
import { discoveryOf, discoveryWords, researchFrom, workFrom, type KeptNode } from '@/lib/new-logos/ideas/discovery';
import { runSearch, searchConfigured } from '@/lib/logos-explore';
import { supabaseStore } from '@/lib/new-logos/store-supabase';
import { sanitizeSummary } from '@/lib/new-logos/allocator/state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MSG_ID_RE = /^[A-Za-z0-9_-]{1,120}$/;
const SOURCE_ID_RE = /^s_[A-Za-z0-9]{6,40}$/;
const DOC_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const LIMITS = { said: 12_000, history: 60, message: 4000 } as const;
/** answer within the route's time: every model call gets what is left of this */
const DEADLINE_MS = 52_000;

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export const POST = withMeter(async function POST(req: NextRequest) {
  const started = Date.now();
  const userId = signedIn();
  if (!userId) return unauthorized();
  const limited = await enforceRateLimit(req, userId, 'chat');
  if (limited) return limited;
  const b = await bodyUpTo(req, 400_000);
  if (!b) return NextResponse.json({ ok: false, error: 'That is too long to take in at once.', code: 'limit' }, { status: 413 });

  const convId = typeof b.conversationId === 'string' ? b.conversationId : '';
  const m = obj(b.message);
  const msgId = m && typeof m.id === 'string' && MSG_ID_RE.test(m.id) ? m.id : '';
  const said = m && typeof m.content === 'string' ? m.content.trim() : '';
  if (!CONVERSATION_ID_RE.test(convId) || !msgId || !said) return NextResponse.json({ ok: false, error: 'What should be taken in?', code: 'invalid' }, { status: 400 });
  if (said.length > LIMITS.said) return NextResponse.json({ ok: false, error: 'That is too long to take in at once.', code: 'limit' }, { status: 413 });

  const history = (Array.isArray(b.history) ? b.history : [])
    .slice(-LIMITS.history)
    .map((x) => obj(x))
    .filter((x): x is Record<string, unknown> => !!x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string' && !!(x.content as string).trim())
    .map((x) => ({ id: typeof x.id === 'string' && MSG_ID_RE.test(x.id) ? x.id : '', role: x.role as 'user' | 'assistant', content: (x.content as string).slice(0, LIMITS.message) }))
    .filter((x) => x.id !== msgId);
  const a = obj(b.about);
  const about = a && typeof a.label === 'string' && a.label.trim() ? { label: clip(a.label, 80), of: clip(a.of, 90), lines: (Array.isArray(a.lines) ? a.lines : []).filter((l): l is string => typeof l === 'string').slice(0, 24).map((l) => clip(l, 300)) } : null;
  let sourceIds = (Array.isArray(b.sourceIds) ? b.sourceIds : []).filter((x): x is string => typeof x === 'string' && SOURCE_ID_RE.test(x)).slice(0, 6);
  // what is selected on the canvas: the request is about these (ids of this representation's components), and a
  // task when the request is analytical (assess what is marked; suggest contradictions)
  const selection = [...new Set((Array.isArray(b.selection) ? b.selection : []).filter((x): x is string => typeof x === 'string' && /^[a-z][a-z0-9_]{1,39}$|^p_[A-Za-z0-9]{1,30}$/.test(x)))].slice(0, 40);
  const task = b.task === 'assess' || b.task === 'contradictions' ? (b.task as 'assess' | 'contradictions') : undefined;
  // a turn in a scenario: read and changed there, the original untouched (its message still taken in by the conversation)
  const scenario = typeof b.scenario === 'string' && /^sc_[a-z0-9]{4,24}$/.test(b.scenario) ? b.scenario : undefined;
  const docIds = (Array.isArray(b.docIds) ? b.docIds : []).filter((x): x is string => typeof x === 'string' && DOC_ID_RE.test(x)).slice(0, 6);
  // an allocation control said in the Omnibox ("make this simpler", "show me the maths"), and the page's temporary
  // session signals (lib/new-logos/allocator/state.ts): shapes checked, nothing in them trusted beyond that
  const adj = obj(b.adjust);
  const adjust: Adjustment | null =
    adj && typeof adj.move === 'string' && (ADJUST_MOVES as readonly string[]).includes(adj.move)
      ? {
          move: adj.move as Adjustment['move'],
          target: (Array.isArray(adj.target) ? adj.target : []).filter((x): x is string => typeof x === 'string' && /^r:([a-z][a-z0-9_]{1,39}|p_[A-Za-z0-9]{1,30})$/.test(x)).slice(0, 40),
          ...(clip(adj.concept, 60) ? { concept: clip(adj.concept, 60) } : {}),
        }
      : null;
  const cognitive = sanitizeSummary(b.state);
  // an exploratory or generative move (explore, branch, combine… vary, blend, steer, compare…) on the components it names
  const iq = obj(b.idea);
  const phrases = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => clip(x, 40)).filter(Boolean).slice(0, 4);
  const idea: IdeaRequest | null =
    iq && typeof iq.move === 'string' && ((IDEA_MOVES as readonly string[]).includes(iq.move) || (GEN_MOVES as readonly string[]).includes(iq.move))
      ? {
          move: iq.move as IdeaRequest['move'],
          target: (Array.isArray(iq.target) ? iq.target : []).filter((x): x is string => typeof x === 'string' && /^r:([a-z][a-z0-9_]{1,39}|p_[A-Za-z0-9]{1,30})$/.test(x)).slice(0, 12),
          ...(clip(iq.assumption, 160) ? { assumption: clip(iq.assumption, 160) } : {}),
          ...(typeof iq.toward === 'string' && (TOWARDS as readonly string[]).includes(iq.toward) ? { toward: iq.toward as Toward } : {}),
          ...(clip(iq.field, 80) ? { field: clip(iq.field, 80) } : {}),
          ...(typeof iq.form === 'string' && (CANDIDATE_FORMS as readonly string[]).includes(iq.form) ? { form: iq.form as CandidateForm } : {}),
          ...(phrases(iq.keep).length ? { keep: phrases(iq.keep) } : {}),
          ...(phrases(iq.change).length ? { change: phrases(iq.change) } : {}),
          ...(clip(iq.steer, 80) ? { steer: clip(iq.steer, 80) } : {}),
          ...(iq.fresh === true ? { fresh: true } : {}),
        }
      : null;

  const store = supabaseRepresentationStore();
  const key = `c:${convId}`;
  // the representation the page holds, sent when the workspaces' table does not exist yet (checked like any other)
  const sent = obj(b.local);
  let loaded;
  let local = false;
  try {
    if (!(await store.owns(userId, key))) return NextResponse.json({ ok: false, error: 'This conversation is not on this account.', code: 'conversation_unknown' }, { status: 404 });
    const r = await loadRepresentation(store, userId, key);
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
    loaded = r.value;
  } catch (e) {
    if (!(e instanceof NlSetupError)) throw e;
    if (!sent) return NextResponse.json({ ok: false, setup: false, error: 'Representations are not set up on this database yet.', code: 'setup' }, { status: 503 });
    loaded = { record: { rep: sanitizeRepresentation(sent.representation), log: [] }, version: 0 };
    local = true;
  }
  if (local && scenario) return NextResponse.json({ ok: false, setup: false, error: 'Scenarios are kept once workspace storage is set up.', code: 'setup' }, { status: 503 });
  const sc = scenario ? (loaded.record.scenarios ?? []).find((x) => x.id === scenario) : undefined;
  if (scenario && !sc) return NextResponse.json({ ok: false, error: 'That scenario is no longer here.', code: 'not_found' }, { status: 404 });
  const rep = sc ? materialise(loaded.record.rep, sc) : loaded.record.rep;
  // the selection's meaning, from what is stored (never the screen): its components, how they relate, the documents
  // they cite (whose passages are drawn below)
  const chosen = selection.filter((id) => rep.items.some((i) => i.id === id));
  const selected = chosen.length ? contextOf(rep, chosen) : null;
  if (selected) sourceIds = [...new Set([...sourceIds, ...selected.sourceIds])].slice(0, 6);

  // what was said and is not yet represented (turns made in the other interface), and the last turns that are
  const untaken: TurnContext['untaken'] = [];
  const recent: TurnContext['recent'] = [];
  const alsoTaken: string[] = [];
  let taken = false;
  for (const h of history) {
    if (h.role === 'user') {
      taken = !!h.id && rep.turns.includes(h.id);
      // read now, so taken in with this turn: it is not shown again as something said and not represented
      if (!taken && h.id) alsoTaken.push(h.id);
    }
    (taken ? recent : untaken).push({ role: h.role, content: h.content });
  }

  const plan = await resolvePlanForRequest(req, userId);
  // the month's conversations: counted once per conversation, at its first turn, as the chat route counts them
  const isNewChat = !rep.turns.length && history.filter((h) => h.role === 'user').length === 0;
  const willCharge = isNewChat && !(await chatAlreadyCounted(userId, convId));
  if (willCharge) {
    const allowance = await checkAllowance(userId, plan, 'chats');
    if (!allowance.ok) {
      const r = refusal('chats', allowance);
      return NextResponse.json(r.body, { status: r.status });
    }
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ ok: false, error: 'The assistant is not available here.', code: 'unavailable' }, { status: 503 });

  try {
    // THE WEEK'S TOKENS, and the trial's day (lib/sleep-server.ts): spent, it rests — said as Sleep Mode, as every
    // route that asks a model for the person says it; awake, every call this request makes is metered
    const sleep = await sleepGate(req, userId, plan);
    if (sleep.refuse) return sleep.refuse;
    if (sleep.meter) meterFor(sleep.meter);

    // the passages of their documents that bear on what is said (never whole documents)
    let docs: TurnContext['docs'] = [];
    if (sourceIds.length || docIds.length) {
      try {
        const p = await passagesFor(supabaseSourceStore(), userId, { ids: sourceIds, docIds, query: said });
        if (p.ok)
          docs = p.value.docs.map((d, k) => {
            const s = p.value.sources[k];
            const heads = new Set(outlineOf(d, 24).map((h) => h.id));
            return { sourceId: s.id, name: s.name, outline: outlineOf(d, 12).map((h) => h.text), passages: d.blocks.filter((x) => !heads.has(x.id) && x.text.trim()).map((x) => ({ id: x.id, text: x.text })) };
          });
      } catch (e) {
        // documents help; without their table the turn goes on without them
        if (!(e instanceof NlSetupError)) throw e;
      }
    }

    const { values } = valuesOf(rep);
    // THE ALLOCATION (lib/new-logos/allocator): what this turn is for and how far it goes, drafted by deterministic
    // policies from what is said and what is here; the model refines it in the same call that composes the answer
    const allocated = allocate({ said, rep, selection: chosen, about, docs: docs?.length ?? 0, ...(task ? { task } : {}), adjust, state: cognitive, workspace: rep.allocation ?? null, idea });
    // DISCOVERY (lib/new-logos/ideas/discovery.ts): an exploration draws on the person's other work and what they
    // kept, and — only where it is warranted and a search provider is configured — on real web results
    // NAMES IN USE (a generative check): looked for in real web results only, never declared available or cleared, and
    // said plainly when no search is set up; no model is asked
    const gen = allocated.draft.contract.generation;
    if (gen?.move === 'check') {
      const targets = allocated.draft.contract.target.map((r) => itemById(rep, r.replace(/^r:/, ''))).filter((i): i is ItemOf<'candidate'> => i?.kind === 'candidate').slice(0, 6);
      const ops: RepOp[] = [];
      const seen: string[] = [];
      let notice = 'Checking whether names are in use needs a web search, which is not set up here: nothing has been checked.';
      if (searchConfigured()) {
        for (const c of targets) {
          const found = await runSearch(`"${c.text}"`, { images: false }).catch(() => null);
          const links = (found?.results ?? []).filter((x) => /^https:\/\//i.test(x.url)).slice(0, 3).map((x) => ({ url: x.url, title: x.title, site: x.site }));
          if (links.length) {
            ops.push({ op: 'update', id: c.id, set: { links } } as RepOp);
            seen.push(c.text);
          }
        }
        notice = seen.length ? `Found in web search results: ${seen.join(', ')} (the pages are with each). A search is not a trademark or domain check.` : 'A web search found none of these in use. That is not a trademark or domain check.';
      }
      const cctx = { at: Date.now(), turn: msgId, read: 'whether names are in use', alsoTaken: alsoTaken.slice(-40) };
      const held = local ? localTurn({ rep, log: [] }, ops, cctx) : null;
      const r = held ? { ok: true as const, value: held } : await assistantTurn(store, userId, key, ops, cctx);
      if (!r.ok) return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
      const { loaded: now, entry, result } = r.value;
      return NextResponse.json({
        ok: true,
        representation: now.record.rep,
        version: now.version,
        log: logLines(now.record.log),
        scenarios: now.record.scenarios ?? [],
        entry: entry ? { id: entry.id, summary: entry.summary, read: entry.read ?? '' } : null,
        record: recordOf(now.record.rep, result.changes, valuesOf(now.record.rep).values),
        changes: result.changes,
        near: result.near,
        skipped: result.skipped.length,
        alternatives: [],
        commands: [],
        allocation: null,
        notice,
        persisted: !local,
        ...(held ? { local: { ops: held.all, at: cctx.at, turn: msgId, read: cctx.read } } : {}),
      });
    }
    const ex = allocated.draft.contract.exploration ?? allocated.draft.contract.generation;
    let discovery: { work: string[]; research: string[] } | undefined;
    let provenance: { drawn: Set<string>; urls: Set<string> } | undefined;
    if (ex && ex.research !== 'none') {
      const words = discoveryWords(said, rep, allocated.draft.contract.target);
      const [hits, nodes] = await Promise.all([
        relatedWork(store, userId, words, key).catch(() => []),
        supabaseStore().nodes(userId).catch(() => []),
      ]);
      const kept: KeptNode[] = nodes.map((n) => ({ id: n.id, type: n.type, title: n.title, archived: n.archived_at !== null }));
      const work = workFrom(hits, kept, key, words);
      let research = { lines: [] as string[], urls: new Set<string>() };
      if (ex.research === 'external' && words.length && searchConfigured()) {
        const found = await runSearch(words.join(' '), { images: false }).catch(() => null);
        if (found) research = researchFrom(found.results);
      }
      // research not available here: the model is told so, and every idea not drawn from the person's work is a suggestion
      if (ex.research === 'external' && !research.lines.length) ex.research = 'workspace';
      const d = discoveryOf(work, research);
      discovery = { work: d.work, research: d.research };
      provenance = { drawn: d.drawn, urls: d.urls };
    }
    const user = representUser({ brief: briefOf(rep, values), first: !rep.items.length, untaken, recent: recent.slice(-4), about, docs, said, ...(selected ? { selected: { ids: chosen, lines: selected.lines } } : {}), ...(task ? { task } : {}), ...(sc ? { scenario: { name: sc.name, ...(sc.assuming ? { assuming: sc.assuming } : {}) } } : {}), allocation: allocationText(allocated), ...(discovery ? { discovery } : {}) });
    const openai = tracked(new OpenAI({ apiKey }), 'new-logos/represent');
    // by tier (lib/model-router.ts), as the other aux routes choose; deeper only where the allocation asks for rigour
    const routed = chooseAuxModel(tierOf(userId, plan), allocated.draft.budget.reasoning, process.env, process.env.OPENAI_MODEL_LOGOS_REPRESENT || process.env.OPENAI_MODEL_LOGOS || LOGOS_MODEL);
    const warn = (from: string, to: string, why: string) => console.warn('new-logos represent: %s refused (%s); asking %s', from, why, to);
    const ask = (previous?: string, note: string = REPAIR_NOTE, maxTokens = 3600) => (model: string) =>
      openai.chat.completions.create(
        {
          model,
          temperature: 0.3,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: REPRESENT_SYSTEM },
            { role: 'user', content: user },
            ...(previous !== undefined ? [{ role: 'assistant' as const, content: previous.slice(0, 8000) || '(nothing)' }, { role: 'user' as const, content: note }] : []),
          ],
        },
        { timeout: Math.max(8000, DEADLINE_MS - (Date.now() - started)), maxRetries: 0 }
      );
    // one turn through the allocator: the person's call, then at most one of our own (unreadable, or not fitting its
    // allocation), never counted against them
    let firstModel = '';
    const outcome = await runTurn(
      { allocated, rep, said, turn: msgId, ...(provenance ? { provenance } : {}) },
      {
        now: Date.now,
        left: () => DEADLINE_MS - (Date.now() - started),
        fatal: (e) => !!sleepAnswer(e),
        ask: async ({ attempt, previous, note, maxTokens }) => {
          if (attempt === 0 || !firstModel) {
            const r = await firstAccepted(routed.ladder, ask(previous, note, maxTokens), warn);
            firstModel = r.model;
            return r.result.choices?.[0]?.message?.content ?? '';
          }
          const r = await uncounted(() => firstAccepted([firstModel], ask(previous, note, maxTokens), warn));
          return r.result.choices?.[0]?.message?.content ?? '';
        },
      }
    );
    const turn = outcome.turn;
    if (!outcome.ok) {
      console.warn('new-logos represent: no usable answer (%d operations read, %d unreadable)', turn.ops.length, turn.dropped);
      return NextResponse.json({ ok: false, error: 'The assistant’s answer could not be used. Your message is kept; try again.', code: 'model' }, { status: 502 });
    }
    const am = outcome.metrics;
    console.info('new-logos allocation: %s', JSON.stringify({ intent: am.intent, responsibility: outcome.contract.responsibility, levels: outcome.contract.levels, ms: am.ms, calls: am.calls, repairs: am.repairs, needed: am.needed, narrowed: am.narrowed, fast: am.fast, measure: am.measure, rules: outcome.contract.rules.slice(0, 8) }));

    const tctx = { at: Date.now(), turn: msgId, read: turn.read, alsoTaken: alsoTaken.slice(-40) };
    const held = local ? localTurn({ rep, log: [] }, turn.ops, tctx) : null;
    const r = held ? { ok: true as const, value: held } : await assistantTurn(store, userId, key, turn.ops, { ...tctx, ...(scenario ? { scenario } : {}) });
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error.message, code: r.error.code }, { status: statusOf(r.error.code) });
    if (willCharge && limitOf(plan, 'chats') !== null) {
      // atomic: two first turns racing for the month's last conversation cannot both be counted within it
      const claim = await claimUnit(userId, plan, 'chats', convId);
      if (!claim.ok) console.warn('[quota] a first turn lost the race for the last conversation of the month');
    }
    const { loaded: now, entry, result } = r.value;
    const after = valuesOf(now.record.rep).values;
    return NextResponse.json({
      ok: true,
      representation: now.record.rep,
      version: now.version,
      log: logLines(now.record.log),
      scenarios: now.record.scenarios ?? [],
      entry: entry ? { id: entry.id, summary: entry.summary, read: entry.read ?? '' } : null,
      record: recordOf(now.record.rep, result.changes, after),
      changes: result.changes,
      near: result.near,
      skipped: result.skipped.length,
      alternatives: turn.alternatives,
      commands: turn.commands,
      allocation: allocationSummary(outcome),
      persisted: !local,
      // kept on the device: the page applies the same operations to the record it holds (its history, its undo)
      ...(held ? { local: { ops: held.all, at: tctx.at, turn: msgId, read: turn.read } } : {}),
    });
  } catch (e) {
    // the week's last tokens taken by another request first: said as Sleep Mode, never as a failure
    const resting = sleepAnswer(e);
    if (resting) return resting;
    if (e instanceof NlSetupError) return NextResponse.json({ ok: false, setup: false, error: 'Representations are not set up on this database yet.', code: 'setup' }, { status: 503 });
    const f = reportUpstream('new-logos/represent', e);
    return NextResponse.json({ ok: false, error: 'The assistant could not take this in just now. Your message is kept; try again.', code: f.code, ref: f.ref }, { status: f.status });
  }
});
