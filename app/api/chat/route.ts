// app/api/chat/route.ts
// POST /api/chat
// Body: { messages: [{role, content}, ...] }
// Returns a streaming plain-text response.

import { roleBlock } from '@/lib/onboarding-roles';
import { nameBlock } from '@/lib/onboarding-name';
import { resolveConversationStyle } from '@/lib/conversation-style';
import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import { tracked } from '@/lib/openai-usage';
import { auth } from '@clerk/nextjs/server';
import {
  buildSystemPrompt,
  resolveOpenAIModel,
  SOCRIA_MODELS,
  SOCRIA_PROMPT_VERSION,
  CORE_3_FALLBACK_MODEL,
  CORE_4_PROMPT_VERSION,
  fallbackOpenAIModel,
  resolveModel,
  sanitizeUserUnderstanding,
  hasJourneyContent,
  renderJourneyBrief,
  buildConversationStatePrompt,
  sanitizeConversationState,
  renderTranscriptForState,
  type ConversationState,
} from '@/lib/socria-prompt';
import { logosProjectRef, recall, remember } from '@/lib/mind/pipeline';
import { memoryGate } from '@/lib/memory/gate';
import { runCommand } from '@/lib/memory/service';
import { sharedTurn } from '@/lib/share/turn';
import { getProject } from '@/lib/mind/store';
import { extractionContext, type ActivatedSubgraph } from '@/lib/mind/activate';
import type { MindNode } from '@/lib/mind/types';
import { prepareTurn, guardReply, fallbackReply, finishTurn, SentenceGate, type PreparedTurn } from '@/lib/core4/turn';
import { checkDraft, correctionFor } from '@/lib/accuracy/accuracy';
import { fabricatedToolClaim } from '@/lib/core4/guard2';
import { chatAlreadyCounted, checkAllowance } from '@/lib/usage';
import { claimUnit, refusal } from '@/lib/quota';
import { encodeActivity, type Activity } from '@/lib/core4/activity';
import { renderDisclosure } from '@/lib/core4/web';
import { modelClient, collect, type ChatTurn } from '@/lib/core4/model';
import type { GuardOutcome, NoveltyVerdict } from '@/lib/core4/types';
import { waitUntil } from '@vercel/functions';
import {
  computeGuidance,
  renderTurnDirective,
  renderStateDirective,
} from '@/lib/conversation-controller';
import { enforceRateLimit } from '@/lib/rate-limit';
import { eggFor } from '@/lib/easter-eggs';
import { isModelRejection, reportUpstream, streamFailureNotice } from '@/lib/upstream-error';
import { resolvePlanForRequest } from '@/lib/socria-one-server';
import { meterFor, sleepAnswer, sleepGate } from '@/lib/sleep-server';
import { uncounted, withMeter } from '@/lib/token-meter';
import { memoryCaps, selectRelevant, visibleEntries } from '@/lib/person-memory';
import { mayUse } from '@/lib/route-guard';
import {
  briefly,
  forMemory,
  hasSubstance,
  renderForModel,
  sanitizeChatMessages,
  withQuote,
  type ChatMsg,
} from '@/lib/chat-attachments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Core 4's own deadlines sum past 8 s before the reply model is called — store
// 2000 + state 2000 + check 1500 + measure 2500 — and a guarded turn buffers
// the whole reply before sending a byte. On the platform default this route was
// killed mid-stream: the person saw a reply stop dead, and because the state and
// ledger writes finish before the stream closes, a kill could lose the turn's
// memory as well. The cron route declared a duration and the one route that
// needed it did not.
export const maxDuration = 60;

const MAX_INPUT_LEN = 8000;
const MAX_HISTORY = 30;
// Cap how long we wait for the semantic state pass before falling back to the
// deterministic directive, so a slow mini-call never stalls the reply.
const STATE_TIMEOUT_MS = 4500;

// Semantic living-understanding pass. Reads the thread with a cheap model and
// returns how the latest message updated the assistant's understanding. Any
// failure/timeout resolves null so the caller falls back gracefully.
async function computeConversationState(
  openai: OpenAI,
  messages: { role: string; content: string }[],
  priorUnderstanding: string | null,
  journeyBrief?: string | null
): Promise<ConversationState | null> {
  const model =
    process.env.OPENAI_STATE_MODEL ||
    process.env.OPENAI_MEMORY_MODEL ||
    'gpt-4o-mini';
  // reading the conversation's state steers our reply — ours, never counted against a free account's
  // week of tokens (lib/token-meter.ts uncounted)
  const run = uncounted(() =>
    openai.chat.completions.create({
      model,
      temperature: 0,
      max_tokens: 220,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: buildConversationStatePrompt(priorUnderstanding, journeyBrief),
        },
        { role: 'user', content: renderTranscriptForState(messages) },
      ],
    })
  )
    .then((c) => {
      const raw = c.choices?.[0]?.message?.content;
      if (!raw) return null;
      try {
        return sanitizeConversationState(JSON.parse(raw));
      } catch {
        return null;
      }
    })
    .catch(() => null);
  const timeout = new Promise<null>((resolve) =>
    setTimeout(() => resolve(null), STATE_TIMEOUT_MS)
  );
  return Promise.race([run, timeout]);
}

export const POST = withMeter(async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'OpenAI key not configured on server' },
        { status: 500 }
      );
    }

    const body = await req.json().catch(() => null);
    const messages = body?.messages;

    // Server-side gate: models flagged requiresAuth need a Clerk session OR a
    // verified unlock grant. The grant is an httpOnly cookie this server
    // signed (lib/access-codes-server.ts) after checking a typed code against
    // the environment — not, as before, a constant the browser also carried,
    // accepted from a header or from `body.accessKey`. Both of those inputs
    // are caller-composed and are no longer read.
    const { userId } = auth();
    const keyUnlocked = mayUse(req, userId);
    const requestedModelId = body?.model;
    // Read the config of the model actually asked for. Written as a ternary
    // pair it silently answered "Core 2" for any Core added later — which
    // meant a new model both skipped its own auth requirement and ran on the
    // wrong prompt. resolveModel is the single place that decides.
    const requestedConfig = SOCRIA_MODELS[resolveModel(requestedModelId)];
    // A WITHDRAWN Core answers only where it is still read — a shared Core
    // thread, which takes an account to open — and is no longer anyone's way
    // in: the way in without an account is Logos 5's one guest line of
    // thinking, with its own signed pass and limit. Core 2 and Core 3.1 keep
    // `requiresAuth: false` from the days they were that door, and while this
    // read only that flag, anyone with curl was served them here, around the
    // guest limit and with no account behind the cost.
    const needsAccount = requestedConfig.requiresAuth || !!requestedConfig.withdrawn;
    if (needsAccount && !userId && !keyUnlocked) {
      return NextResponse.json(
        {
          error: `Sign in to use ${requestedConfig.label}.`,
          requiresAuth: true,
        },
        { status: 401 }
      );
    }

    // Rate limit before any expensive work — the main defense against
    // cost-abuse. Anonymous callers (open Core 2 / access key) get a stricter
    // budget; the aux background routes have their own pool.
    const limited = await enforceRateLimit(req, userId, 'chat');
    if (limited) return limited;

    // ── "Can you?" ───────────────────────────────────────────────────
    //
    // Answered here, before the model and before any counter is spent: it is
    // a fixed two-word reply, so paying OpenAI for it — or charging one of a
    // free day's messages for it — would both be absurd. After the rate
    // limit, though, so it cannot be used to get around one.
    //
    // See lib/easter-eggs.ts for why this is a real answer in Socria's voice
    // rather than a gag, and for the care taken to keep it from firing on
    // somebody's genuine question.
    const lastUser = Array.isArray(messages)
      ? [...messages].reverse().find((m: { role?: string }) => m?.role === 'user')
      : null;
    // Not when something is attached: "can you?" over a PDF is a real question.
    const attachedToLast =
      Array.isArray((lastUser as { attachments?: unknown } | undefined)?.attachments) &&
      ((lastUser as { attachments: unknown[] }).attachments.length > 0);
    const egg = attachedToLast ? null : eggFor((lastUser as { content?: unknown } | undefined)?.content);
    if (egg) {
      // The same content type the streamed replies use, so every client reads
      // it the way it reads any other turn — one chunk instead of many.
      return new Response(egg.reply, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // How they asked Socria to talk with them (Manage Account →
    // Personalization), carried by the client like depth and the reply
    // length. Resolved once, here: anything unknown is the Thinker.
    const conversationStyle = resolveConversationStyle(body?.conversationStyle);

    // Cross-conversation journey: the client sends the user's evolving
    // understanding; a fresh conversation (first user turn) may open with a
    // natural check-in on an unfinished thread.
    const understanding = body?.understanding
      ? sanitizeUserUnderstanding(body.understanding)
      : null;
    const rawUserTurns = Array.isArray(messages)
      ? messages.filter((m: any) => m?.role === 'user').length
      : 0;
    // What this plan carries of the person into the conversation. The plan
    // is resolved here rather than trusted from the body: a modified free
    // client could otherwise hand itself a member's memory. The store is one
    // store for every plan; the plan is a window onto it (lib/person-memory.ts).
    const plan = userId ? await resolvePlanForRequest(req, userId) : 'free';
    // A SHARED CONVERSATION (lib/share/turn.ts): nobody's personal memory in
    // or out, the Project's own context kept, and a guest needs `ask`.
    const sharedCtx = await sharedTurn(userId ?? null, body?.conversationId);
    if (sharedCtx.refuse) {
      return NextResponse.json(
        { error: sharedCtx.refuse.error, ...(sharedCtx.refuse.upgrade ? { upgrade: sharedCtx.refuse.upgrade } : {}) },
        { status: sharedCtx.refuse.status }
      );
    }
    // THE WEEK'S TOKENS (lib/sleep-server.ts): a free account whose week is spent rests until Monday
    // 00:00 UTC here as on Logos 5 — no model is asked; one that is awake is metered from here, so the
    // reply this request makes is held against its week and settled at what it cost (reading the
    // conversation's state, the guard and the checker, a retry and the memory kept are ours, not counted).
    const sleep = await sleepGate(req, userId ?? null, plan);
    if (sleep.refuse) return sleep.refuse;
    if (sleep.meter) meterFor(sleep.meter);
    const caps = memoryCaps(plan);
    const now = Date.now();
    const contextText = Array.isArray(messages)
      ? messages
          .slice(-4)
          .map((m: any) => (typeof m?.content === 'string' ? m.content : ''))
          .join('\n')
          .slice(0, 2_000)
      : '';
    // Not computed for Core 4 at all. Its memory is the Mind Graph; selecting
    // top-k flat entries for it would be the replaced architecture running
    // alongside the new one, and paying for it.
    const personMemory =
      understanding && !sharedCtx.shared && resolveModel(body?.model) !== 'core-4'
        ? selectRelevant(visibleEntries(understanding.entries, plan, now), contextText, {
            now,
            n: caps.injectCore,
          })
        : null;
    const journey =
      understanding && !sharedCtx.shared && hasJourneyContent(understanding)
        ? {
            understanding,
            conversationStart: rawUserTurns <= 1,
            limits: { narrative: caps.narrative, threads: caps.threads, timeline: Math.min(caps.timeline, 14) },
          }
        : null;



    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: 'messages array required' },
        { status: 400 }
      );
    }

    // Validate the last user message
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'user' || typeof last.content !== 'string') {
      return NextResponse.json(
        { error: 'last message must be from user' },
        { status: 400 }
      );
    }
    if (last.content.length > MAX_INPUT_LEN) {
      return NextResponse.json(
        { error: `Message too long (max ${MAX_INPUT_LEN} chars).` },
        { status: 400 }
      );
    }

    // Clean / clip the message history
    const clean = messages
      .filter(
        (m: any) =>
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string'
      )
      .slice(-MAX_HISTORY)
      // a turn that replies to a particular message says which, in one quoted line —
      // and the earlier turns are bounded too: only the newest was checked, so any
      // amount of "history" could ride along with one message, at Socria's cost
      .map((m: any, i: number, all: any[]) => ({
        role: m.role,
        content: i === all.length - 1 ? withQuote(m) : withQuote(m).slice(0, m.role === 'user' ? MAX_INPUT_LEN : MAX_INPUT_LEN * 3),
      }));

    const socriaModel = resolveModel(body?.model);

    // ── attachments (Core 4) ──────────────────────────────────────
    //
    // Files and images arrive already reduced to text (lib/file-extract.ts,
    // /api/logos/read). They ride on the user turns they were attached to;
    // `clean` above keeps only the words, for everything that must not be
    // swamped by a 40-page PDF — the state reader, the question count. What
    // the model itself receives is `modelMessages`, where the files are.
    // Other Cores do not take attachments, and their requests are unchanged.
    const withFiles: ChatMsg[] | null =
      socriaModel === 'core-4' ? sanitizeChatMessages(messages).slice(-MAX_HISTORY) : null;
    const lastTurn = withFiles && withFiles.length ? withFiles[withFiles.length - 1] : null;
    if (!last.content.trim() && !(lastTurn && hasSubstance(lastTurn))) {
      return NextResponse.json({ error: 'Say something, or attach something.' }, { status: 400 });
    }
    const modelMessages = withFiles ? renderForModel(withFiles) : clean;
    /** The latest turn as one line — words plus the names of what came with it. */
    const lastBrief = lastTurn ? briefly(lastTurn) : last.content;

    // The Project this conversation is in, if any. Bounded like every other
    // field off a request body; whether it is actually THEIR Project is
    // settled inside recall() and remember(), where every lookup is scoped
    // to the owner — an id that is not theirs reads as no Project at all.
    const projectId =
      typeof body?.projectId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(body.projectId)
        ? body.projectId
        : null;

    // ── Core 4: understand, allocate, choose the move ──────────────
    //
    // The Project is looked up first (its instructions are the person's
    // standing agency contract). Then the Mind Graph recall and the Core 4
    // turn preparation run IN PARALLEL: recall is seeded by what they said
    // and what they handed over; the turn preparation reads their explicit
    // words, carries the Cognitive State forward, reads the ledger, and
    // chooses the move (lib/core4/turn.ts). Neither can break the reply: each
    // fails soft on its own line.
    let prepared: PreparedTurn | null = null;
    let mindBlock: string | null = null;
    let mindSubgraph: ActivatedSubgraph | null = null;
    let mindGraphNodes: { nodes: MindNode[] } | null = null;
    let projectBlock: string | null = null;
    let inProject = false;
    const conversationId =
      typeof body?.conversationId === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(body.conversationId)
        ? body.conversationId
        : null;

    // ── SOCRIA MEMORY: ONE SET OF SWITCHES, AND MEMORY IN PLAIN WORDS ──
    //
    // The person's own memory settings (lib/memory/gate.ts), read on the server, cover the older memories this route
    // carries as well as the Mind Graph (whose recall applies them itself): memory off, Core not to use it, this
    // Project or this conversation set to use none, or only the Project's own — then the flat list, the journey and the
    // imported profile stay out too. Settings that cannot be read mean no memory this turn.
    //
    // "Remember that…", "forget what I said about…", "keep this conversation out of memory" (lib/memory/commands.ts)
    // are PERFORMED here, before recall, and the reply is told exactly what was done so it claims nothing else.
    const ownMemory = !!userId && !sharedCtx.shared;
    const memGate = ownMemory
      ? await memoryGate(userId!, 'logos', { projectRef: logosProjectRef(projectId), sessionRef: conversationId }).catch(() => null)
      : null;
    const memoryUsable = !ownMemory || (!!memGate && memGate.ok && memGate.bits.use && memGate.bits.history);
    const memoryCommands = ownMemory
      ? await runCommand(
          { userId: userId!, orgId: null, orgRole: null },
          { product: 'logos', message: last.content.slice(0, 4000), projectRef: logosProjectRef(projectId), sessionRef: conversationId }
        ).catch(() => null)
      : null;
    // ── THE DAY'S CHATS AND MESSAGES (lib/entitlements.ts) ─────────
    //
    // Every Core model — everything but Logos — on the free plan: four new
    // chats a day and twenty messages. Checked here, before any model call,
    // Core 4's preparation included; CHARGED only once the model has taken the
    // turn (`charge`, below), because a turn that never produced an answer must
    // not cost one — the rule app/api/logos/chat/route.ts learned the hard way.
    //
    // A CHAT is counted when a conversation begins — its first user turn — and
    // once per conversation: a retried first turn is not charged again (the
    // marker in lib/usage.ts), and going back to a chat already started never
    // costs a chat, only its messages. A guest's turn in somebody else's shared
    // conversation is one of their messages and never one of their chats.
    //
    // Signed out there is no account to count against: the open model is
    // bounded by the rate limiter. A store that cannot answer lets the turn
    // through (lib/usage.ts fails open) — a limit that eats somebody's
    // conversation during a database blip is worse than a few turns over.
    const metered = !!userId && plan !== 'one';
    // One count for conversations wherever they begin (lib/entitlements.ts):
    // a Core conversation is one of the month's conversations, under the same
    // marker as a Logos one, so a conversation carried from one to the other
    // is never counted twice. There are no Core limits of their own any more,
    // and no daily count of messages (October 31, 2026).
    const beginsChat = metered && !sharedCtx.guest && rawUserTurns <= 1 && !(await chatAlreadyCounted(userId, conversationId));
    if (beginsChat) {
      const room = await checkAllowance(userId, plan, 'chats');
      if (!room.ok) {
        // the counter's own name, so the client raises the Socria One prompt it has for exactly
        // this boundary — or, with the usage table missing, a pause that offers nothing (lib/quota.ts)
        const r = refusal('chats', room);
        return NextResponse.json(r.body, { status: r.status });
      }
    }
    const leftHeader: Record<string, string> = {};
    const charge = async () => {
      if (!beginsChat || !userId) return;
      // atomic, and once per conversation (lib/quota.ts)
      await claimUnit(userId, plan, 'chats', conversationId ?? `core:${Date.now()}`);
    };

    if (socriaModel === 'core-4') {
      const project = userId && projectId ? await getProject(userId, projectId).catch(() => null) : null;
      const brief = (withFiles ?? clean).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: withFiles ? briefly(m as ChatMsg) : m.content,
      }));
      const [recalled, prep] = await Promise.all([
        userId && !sharedCtx.shared
          ? recall(userId, lastTurn ? forMemory(lastTurn).slice(0, 2000) : last.content, {
              now: Date.now(),
              plan,
              surface: 'core',
              projectId,
              conversationId: conversationId ?? undefined,
            }).catch((e) => {
              console.error('[socria/chat] mind graph recall failed; continuing without it', e);
              return null;
            })
          : Promise.resolve(null),
        apiKey
          ? prepareTurn({
              apiKey,
              userId: userId ?? null,
              conversationId,
              projectId: project ? projectId : null,
              brief,
              lastUserText: last.content,
              instructions: project?.instructions ?? '',
              // Communication preferences: how the answer is expressed, never
              // how hard the thinking goes. Validated here rather than trusted,
              // because an unknown value silently falling through would change
              // behaviour with no symptom.
              prefs: {
                readability: ['simple', 'standard', 'advanced'].includes(String(body?.readability))
                  ? (body.readability as 'simple' | 'standard' | 'advanced')
                  : 'standard',
                length: ['concise', 'standard', 'detailed'].includes(String(body?.length))
                  ? (body.length as 'concise' | 'standard' | 'detailed')
                  : 'standard',
                // Their Conversation Style: the register and, for the Direct,
                // the proportion — the same reach as the two above.
                style: conversationStyle,
              },
              now: Date.now(),
            }).catch((e) => {
              console.error('[socria/chat] core 4 turn preparation failed; replying from the prompt alone', e);
              return null;
            })
          : Promise.resolve(null),
      ]);
      prepared = prep;
      if (recalled) {
        mindBlock = recalled.block || null;
        mindSubgraph = recalled.subgraph;
        mindGraphNodes = recalled.graph;
        projectBlock = recalled.projectBlock || null;
        inProject = !!recalled.project;
      }
      if (sharedCtx.shared) {
        projectBlock = sharedCtx.projectBlock || null;
        inProject = !!sharedCtx.projectBlock;
      }
    }

    const { prompt: basePrompt, model, depth } = buildSystemPrompt(
      body?.model,
      body?.depth,
      body?.memory,
      memoryUsable && typeof body?.profile === 'string' ? body.profile : null,
      memoryUsable ? journey : null,
      memoryUsable ? personMemory : null,
      mindBlock,
      prepared
        ? { state: prepared.blocks.state + prepared.blocks.verify, move: prepared.blocks.move }
        : null,
      projectBlock,
      conversationStyle
    );


    // Core 3.1 per-turn conversation controller: compute compact guidance from
    // the thread (what changed this turn, anti-loop "do not" list) and append
    // it to the END of the system prompt, where the model attends most. This
    // is the forcing function that keeps 3.1 from falling into the generic
    // reassure → paraphrase → broad-question loop. Deterministic — no extra
    // model call. Core 2 is untouched.
    // Dev-only A/B knob: the eval harness sends this to compare controller-on
    // vs controller-off replies against the same server. Ignored in production.
    const controllerDisabled =
      process.env.NODE_ENV !== 'production' &&
      req.headers.get('x-socria-no-controller') === '1';

    const openai = tracked(new OpenAI({ apiKey }), 'core/chat');

    let systemPrompt = basePrompt;
    // what the person's memory commands did this turn, to report truthfully (above)
    if (memoryCommands?.handled) systemPrompt += `\n\n${memoryCommands.note}`;
    let guidance: ReturnType<typeof computeGuidance> | null = null;
    let state: ConversationState | null = null;
    if (model === 'core-3' && !controllerDisabled) {
      guidance = computeGuidance(clean, body?.memory, depth);

      // Living-understanding pass — the semantic layer. Runs from the 2nd
      // user turn on (nothing to compare against on turn 1), unless disabled.
      // Prior understanding seeds continuity from last turn's memory.
      const userTurns = clean.filter((m) => m.role === 'user').length;
      const stateEnabled =
        process.env.SOCRIA_DISABLE_STATE !== '1' &&
        !(
          process.env.NODE_ENV !== 'production' &&
          req.headers.get('x-socria-no-state') === '1'
        );
      if (stateEnabled && userTurns >= 2) {
        const priorUnderstanding =
          (Array.isArray(body?.memory?.emergingUnderstanding) &&
            body.memory.emergingUnderstanding[0]) ||
          null;
        state = await computeConversationState(
          openai,
          clean,
          priorUnderstanding,
          journey ? renderJourneyBrief(journey.understanding) : null
        );
      }

      const parts = [basePrompt];
      if (state) parts.push(renderStateDirective(state));
      parts.push(
        renderTurnDirective(guidance, {
          hasSemanticState: !!state,
          journeyCheckIn:
            !!journey &&
            journey.conversationStart &&
            journey.understanding.openThreads.length > 0,
        })
      );
      systemPrompt = parts.join('\n\n');
    }
    // What they told onboarding they mostly think about — a known id, worded
    // by us, used only to pick examples that land (lib/onboarding-roles.ts).
    systemPrompt += roleBlock(body?.role) + nameBlock(body?.name);

    if (process.env.NODE_ENV !== 'production') {
      const userTurns = clean.filter((m) => m.role === 'user').length;
      const assistantTurns = clean.filter((m) => m.role === 'assistant').length;
      // Dev-only. Never logs conversation content — only routing + shape.
      console.log('[socria/chat]', {
        socriaModel: model,
        openaiModel: resolveOpenAIModel(model),
        depth,
        promptVersion:
          model === 'core-3'
            ? SOCRIA_PROMPT_VERSION
            : model === 'core-4'
              ? CORE_4_PROMPT_VERSION
              : 'core-2',
        promptChars: systemPrompt.length,
        approxPromptTokens: Math.round(systemPrompt.length / 4),
        // Core 4 receives context too — its own prompt says to expect it —
        // so these can no longer mean "Core 3.1 and nothing else".
        memoryInjected: model !== 'core-2' && !!body?.memory,
        profileInjected: model !== 'core-2' && !!body?.profile,
        // Which Conversation Style shaped the voice (Core 4 only; the
        // Thinker is the prompt as written).
        conversationStyle: model === 'core-4' ? conversationStyle : null,
        journeyInjected: model !== 'core-2' && !!journey,
        mindNodes: mindSubgraph?.nodes.length ?? 0,
        mindEdges: mindSubgraph?.edges.length ?? 0,
        // Whether this turn was inside a Project, and how much came across
        // from other Projects. The second number is the one to watch: if it
        // is routinely high, cross-project retrieval is flooding.
        inProject,
        crossProject: Object.keys(mindSubgraph?.elsewhere ?? {}).length,
        // Which move was chosen, and why. The reason is the point: when
        // Socria asks instead of answering there should be a nameable cause,
        // not a shrug about model judgement.
        allocation: prepared?.allocation.mode ?? null,
        allocationReason: prepared?.allocation.reasonCode ?? null,
        withhold: prepared?.allocation.withhold?.reason ?? null,
        intervention: prepared?.decision.type ?? null,
        because: prepared?.decision.reasonCode ?? null,
        questionBudget: prepared?.budget.allowed ?? null,
        questionStreak: prepared?.budget.streak ?? null,
        diminishing: prepared?.diminishing.detected ?? null,
        guarded: prepared?.decision.guardRequired ?? null,
        work: prepared?.state.work ?? null,
        attempt: prepared?.state.attempt ?? null,
        userTurns,
        assistantTurns,
        stage: guidance?.stage ?? null,
        previousMove: guidance?.previousMove ?? null,
        avoidNext: guidance?.avoidNext ?? null,
        stateDelta: state?.delta ?? null,
        stateStakes: state?.stakes ?? null,
        stateResolved: state?.resolved ?? null,
        stateActive: !!state,
      });
    }

    const openaiModel = resolveOpenAIModel(model);

    if (model === 'core-4') {
      return core4Reply({
        apiKey,
        systemPrompt,
        messages: modelMessages as ChatTurn[],
        prepared,
        openaiModel,
        fallbackModel: fallbackOpenAIModel(model),
        charge,
        headers: leftHeader,
        after: (reply: string) => {
          if (!userId) return;
          // a shared conversation teaches nobody's memory (lib/share/turn.ts)
          if (sharedCtx.shared) return;
          // Off the record (council D15): nothing from this conversation goes
          // into the Mind Graph.
          //
          // `!prepared` fails CLOSED. Read through an optional chain this was
          // `undefined === 'none'` — false — so a turn whose preparation threw
          // wrote the conversation to durable memory without ever having read
          // whether it was allowed to. The one case where we know least is the
          // one where we were writing anyway.
          if (!prepared || prepared.state.persistPolicy === 'none') return;
          // waitUntil keeps the function alive past the response on Vercel. On
          // a runtime that has no request context it throws instead, and a
          // thrown registration must not be the difference between having a
          // memory and not having one — so the work is started either way.
          const write = () =>
            remember(userId, `User: ${lastTurn ? forMemory(lastTurn) : last.content}\n\nSocria: ${reply}`, {
              now: Date.now(),
              apiKey,
              surface: 'core',
              conversationId: conversationId ?? undefined,
              existing: extractionContext(mindSubgraph, mindGraphNodes, conversationId),
              projectId,
              ...(prepared?.state.persistPolicy === 'conversation_only' ? { private: true } : {}),
            }).catch((err: unknown) => {
              console.error('[socria/chat] mind graph remember failed', err);
            });
          try {
            waitUntil(write());
          } catch (e) {
            console.error('[socria/chat] waitUntil unavailable; writing memory inline', e);
            void write();
          }
        },
      });
    }

    const makeCompletion = (modelId: string) =>
      openai.chat.completions.create({
        model: modelId,
        messages: [
          { role: 'system', content: systemPrompt },
          ...modelMessages,
        ],
        temperature: 0.7,
        max_tokens: 500,
        stream: true,
      });

    // If the configured Core 3.1 model id is unknown/unavailable, OpenAI
    // rejects the request before streaming starts. Retry once with a known-
    // good fallback so a mis-set model id never takes chat down.
    let completion;
    try {
      completion = await makeCompletion(openaiModel);
    } catch (e: any) {
      const status = e?.status ?? e?.response?.status;
      // Registry-driven, not `model === 'core-3'`. Written that way, Core 4
      // inherited the same model id and none of the protection — so a
      // deployment where Core 3.1 silently fell back and worked would fail on
      // Core 4 and look like Core 4 was broken. The rule itself now lives in
      // one place for the same reason: written out twice, the two copies
      // drifted and produced that failure a second time.
      const fallback = fallbackOpenAIModel(model);
      if (fallback && isModelRejection(e) && openaiModel !== fallback) {
        // Logged in production too. A model quietly answering as something
        // other than what the person picked is worth knowing about, and the
        // dev-only warning meant nobody found out for weeks.
        console.warn(
          `[socria/chat] model "${openaiModel}" rejected for ${model} (${e?.message || status}); falling back to ${fallback}`
        );
        completion = await makeCompletion(fallback);
      } else {
        throw e;
      }
    }
    // The model has the turn: from here it is a message they sent.
    await charge();

    const encoder = new TextEncoder();

    // ── the Answer Guard ──────────────────────────────────────────
    //
    // A guarded move CANNOT STREAM. The guard's whole value is that the
    // person does not see the leaked work — checking it after they have read
    // it would be theatre. So the draft is collected, read, and only then
    // emitted.
    //
    // The latency that costs is small and lands where it is cheapest: the
    // moves that need guarding are the ones Core 4's own Response Discipline
    // keeps short — a question, a nudge, an acknowledgement. The long replies,
    // where streaming actually matters, are the ones where the work is
    // legitimately ours and there is nothing to withhold.
    // Core 4 has its own path (core4Reply); every other Core streams as is.
    const guarded = false;

    const stream = new ReadableStream({
      async start(controller) {
        let reply = '';
        try {
          for await (const chunk of completion) {
            const delta = chunk.choices?.[0]?.delta?.content ?? '';
            if (delta) {
              reply += delta;
              // Held back when the move withholds something. Nothing reaches
              // the person until the guard has read it.
              if (!guarded) controller.enqueue(encoder.encode(delta));
            }
          }

        } catch (e) {
          // On a guarded turn nothing has been sent yet, so whatever was
          // collected before the failure goes out with the notice rather
          // than being lost entirely.
          // Either it streamed as it arrived, or it is being sent now: the
          // person has words in front of them iff anything was collected.
          if (guarded && reply.trim()) controller.enqueue(encoder.encode(reply));
          controller.enqueue(
            encoder.encode(streamFailureNotice('core chat stream', e, !!reply.trim()))
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Content-Type-Options': 'nosniff',
        ...leftHeader,
      },
    });
  } catch (e: any) {
    // the week's last tokens taken by another request first: said as Sleep Mode, never as a failure
    const resting = sleepAnswer(e);
    if (resting) return resting;
    // It used to forward `e?.message` straight to the browser. More useful
    // than Logos's opaque string, but an upstream error object carries things
    // a browser should never see, and "Internal error" when the message was
    // empty put it back in the same hole. Classified instead: a sentence the
    // person can act on, and a reference that appears in the server log.
    const f = reportUpstream('core chat', e);
    return NextResponse.json(
      { error: f.reason, code: f.code, ref: f.ref },
      { status: f.status }
    );
  }
});

// ── the Core 4 reply ────────────────────────────────────────────────────

/**
 * Generate, guard and send one Core 4 reply.
 *
 * Moves that must be read before anybody sees them (anything that holds
 * something back, anything that raises a perspective) are generated whole,
 * checked by Answer Guard 2.0, regenerated ONCE if needed — and the retry is
 * checked again; a retry that still fails is never shipped as it stands (the
 * deterministic fallback is). Every other move streams through the sentence
 * gate, which holds back questions and a sycophantic opener until the end,
 * where the question budget decides.
 *
 * Before the stream closes, the turn is written back (state, ledger,
 * outcome, trace, capability evidence). The Mind Graph extraction runs after
 * the response, kept alive by waitUntil.
 */
function core4Reply(x: {
  apiKey: string;
  systemPrompt: string;
  messages: ChatTurn[];
  prepared: PreparedTurn | null;
  openaiModel: string;
  fallbackModel: string | null;
  /** spend the day's message (and chat) — once the model has taken the turn */
  charge: () => Promise<void>;
  /** what the free day holds after this turn, for the page (X-Socria-Left) */
  headers: Record<string, string>;
  after: (reply: string) => void;
}): Response {
  const encoder = new TextEncoder();
  const client = modelClient(x.apiKey);
  const p = x.prepared;
  const maxTokens = p?.decision.maxTokens ?? 700;
  const req = (modelId: string, system: string, role: 'reply' | 'retry' = 'reply') => ({
    role,
    model: modelId,
    system,
    messages: x.messages,
    maxTokens,
    temperature: 0.7,
  });

  const stream = new ReadableStream({
    async start(controller) {
      let reply = '';
      let served: string | null = null;
      let guard: GuardOutcome | null = null;
      let novelty: NoveltyVerdict[] = [];
      let regenerated = false;
      const t0 = Date.now();
      try {
        // THE DISCLOSURE, FIRST — before the model has written a word.
        //
        // tools-contract.ts says a query is shown to the person as it runs,
        // not confessed afterwards, and this is the only place that can honour
        // it: by the time a reply exists the search is long over. It is
        // written here, in code, from what actually left the machine — a model
        // asked what it searched for answers from memory, which is exactly the
        // sentence a person must be able to trust.
        //
        // It is deliberately not part of `reply`: the guard reads the model's
        // draft, and the ledger records what Socria said, neither of which
        // this is.
        const disclosure = renderDisclosure(p?.research ?? null);
        if (disclosure) controller.enqueue(encoder.encode(disclosure));

        // ── THE WORD UNDER THE DOTS ────────────────────────────────────
        //
        // A control line the client strips before a character of it can be
        // read as prose. It is emitted only where the operation actually runs,
        // so it can never claim a search that did not happen.
        //
        // WHAT CAN BE SAID FROM HERE, AND WHAT CANNOT. Everything before this
        // point — the record being read, a search going out, their work being
        // checked, premises being ablated — happens before the stream exists,
        // and a marker has nowhere to go until a controller does. turn.ts and
        // web-server.ts already call onActivity at each of those points; the
        // route has to open its stream before it prepares the turn for them to
        // arrive live, which is a restructure of this function and not of the
        // indicator. Until then the honest set from here is: reading the reply
        // before it is sent, and thinking.
        const say = (a: Activity) => {
          try { controller.enqueue(encoder.encode(encodeActivity(a))); } catch {}
        };

        const buffered = !p || p.decision.guardRequired;
        // The first delta decides the model: a rejected model id falls back once.
        const open = async (modelId: string) => {
          const s = client.stream(req(modelId, x.systemPrompt));
          const it = s.deltas[Symbol.asyncIterator]();
          const first = await it.next();
          return { s, it, first };
        };
        let opened;
        try {
          opened = await open(x.openaiModel);
          served = x.openaiModel;
        } catch (e) {
          if (x.fallbackModel && x.fallbackModel !== x.openaiModel && isModelRejection(e)) {
            console.warn(`[socria/chat] model "${x.openaiModel}" rejected for core-4; falling back to ${x.fallbackModel}`);
            opened = await open(x.fallbackModel);
            served = x.fallbackModel;
          } else {
            throw e;
          }
        }
        // The first word is in: the model has the turn, and it is a message
        // they sent. Never the reason a reply fails.
        await x.charge().catch((e) => console.error('[socria/chat] usage charge failed', e));
        const { s, it } = opened;
        const deltas = (async function* () {
          if (!opened.first.done) yield opened.first.value as string;
          for (;;) {
            const n = await it.next();
            if (n.done) return;
            yield n.value as string;
          }
        })();

        if (buffered) {
          for await (const d of deltas) reply += d;
          const done = await s.done.catch(() => null);
          served = done?.served ?? served;
          if (p) {
            if (p) p.ms.generate = Date.now() - t0;
            say('verifying');
            const first = await guardReply(p, reply);
            guard = first.outcome;
            novelty = first.novelty;
            reply = first.text;
            if (first.retryNote) {
              regenerated = true;
              let retry: string | null = null;
              try {
                const note = `\n\n=== Your previous draft was rejected ===\nWHY: ${first.retryNote}\nWrite the reply again. Do not apologise, do not mention this instruction, and do not reference a previous attempt — the person has not seen one.\n`;
                const c = await client.complete(req(served ?? x.openaiModel, x.systemPrompt + note, 'retry'));
                retry = c.text?.trim() || null;
              } catch (e) {
                console.error('[socria/chat] guard retry failed', e);
              }
              // The retry is checked again. Nothing ships unchecked.
              const second = retry ? await guardReply(p, retry) : null;
              if (second && !second.retryNote) {
                reply = second.text;
                guard = { ...second.outcome, findings: [...(first.outcome.findings ?? []), ...second.outcome.findings] };
                novelty = [...novelty, ...second.novelty];
              } else {
                const fb = fallbackReply(p, first.text, retry);
                reply = fb.text;
                guard = { ...first.outcome, findings: [...first.outcome.findings, ...fb.codes.map((c) => ({ side: 'underhelp' as const, code: c, detail: c }))] };
              }
            }
          }
          controller.enqueue(encoder.encode(reply));
        } else {
          const gate = new SentenceGate((chunk) => controller.enqueue(encoder.encode(chunk)), {
            passQuestions: p?.decision.questionsAreContent,
            // A claimed tool run that did not happen never streams out.
            drop: (sentence) => fabricatedToolClaim(sentence, { searched: (p?.research?.sources?.length ?? 0) > 0, computed: !!p?.accuracy?.context.computed }),
          });
          for await (const d of deltas) gate.push(d);
          // Quiz items are the content: never dropped as "re-asked" (run 2,
          // learning-006 — the next drill item was deleted as a repeat).
          const dropped = gate.finish(p!.decision.maxQuestions, p!.decision.reasonCode === 'quiz.contract' ? [] : p!.considered.items);
          reply = gate.out;
          const done = await s.done.catch(() => null);
          served = done?.served ?? served;
          if (dropped.length) {
            guard = { action: 'MODIFY_FOR_MORE_HELP', findings: dropped.map(() => ({ side: 'underhelp' as const, code: 'stream_gate', detail: 'held-back question dropped' })), by: 'structure' };
          }
          // A TURN THAT WAS NOT HELD CAN STILL STATE MATHEMATICS. It streamed
          // because nothing in their message was risky; if the finished reply
          // turns out to contain a claim the engine refutes, the correction
          // goes out now, in plain words, rather than the error standing.
          if (p?.accuracy) {
            const late = checkDraft(reply, p.accuracy.context);
            const note = late.refuted.length ? correctionFor(late, p.accuracy.context.withhold) : '';
            if (note) {
              const add = `\n\n${note}`;
              controller.enqueue(encoder.encode(add));
              reply += add;
              guard = {
                action: 'MODIFY_FOR_MORE_HELP',
                findings: [...(guard?.findings ?? []), ...late.refuted.map(() => ({ side: 'underhelp' as const, code: 'math_corrected_after', detail: 'a streamed claim the engine refuted, corrected after it' }))],
                by: 'structure',
              };
            }
          }
          if (p) p.ms.generate = Date.now() - t0;
        }
      } catch (e) {
        const buffered = !p || p.decision.guardRequired;
        let sent = !buffered && !!reply.trim();
        if (reply.trim() && buffered) {
          // Nothing has been sent on a buffered turn; send only what the
          // deterministic guard accepts, never the raw draft.
          //
          // Wrapped because this runs while already handling a failure, and
          // the guard is the part most likely to have been the failure. A
          // reply the person could have read must not be lost to a second
          // throw inside the handler for the first — the visible result of
          // that is a turn that produces nothing at all.
          try {
            const safe = p ? fallbackReply(p, reply, null).text : reply;
            controller.enqueue(encoder.encode(safe));
            reply = safe;
            sent = !!safe.trim();
          } catch (inner) {
            console.error('[socria/chat] core 4 fallback reply threw', inner);
          }
        }
        try {
          controller.enqueue(encoder.encode(streamFailureNotice('core 4 stream', e, sent)));
        } catch (inner) {
          console.error('[socria/chat] core 4 failure notice threw', inner);
        }
      } finally {
        try {
          if (p) await finishTurn(p, reply, guard, regenerated, novelty, served, CORE_4_PROMPT_VERSION);
        } catch (e) {
          console.error('[socria/chat] core 4 writeback failed', e);
        }
        // BEFORE THE STREAM CLOSES, not after.
        //
        // `after` registers the Mind Graph write with waitUntil, and waitUntil
        // needs the request context it is registered from. Called after
        // controller.close() it is registered against a response that has
        // already finished — on Vercel that is documented as unreliable, and
        // an unreliable memory write is indistinguishable from no memory at
        // all: the reply is perfect, the next conversation knows nothing, and
        // nothing in the log says why. It returns immediately (it registers a
        // promise; it does not await it), so nothing is held open by moving
        // it.
        try {
          if (reply.trim()) x.after(reply);
        } catch (e) {
          console.error('[socria/chat] mind graph remember threw', e);
        }
        try {
          controller.close();
        } catch (e) {
          console.error('[socria/chat] core 4 stream close threw', e);
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Content-Type-Options': 'nosniff',
      ...x.headers,
    },
  });
}
