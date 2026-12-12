import 'server-only';
// lib/mind/pipeline.ts
//
// The two things the rest of Socria actually calls.
//
//   recall()   — before a reply: load, activate, render, and note that these
//                memories were used.
//   remember() — after a turn: extract, gate, resolve, apply, persist.
//
// Both are deliberately narrow. Everything interesting is in the pure modules
// or in the store; this file is the seam where they meet, and keeping it thin
// is what lets Logos use the same graph later by calling the same two
// functions with a different surface.

import { activate, touch, type ActivatedSubgraph } from './activate';
import { nameCandidate, nameFrom, renderProfile, standingProfile } from './self';
import { projectIndex } from './projects';
import { affectedBy, changesBlock, changesOf, detectContradictions, impactView, selectForPrompt } from './evolve';
import { recordChangeImpact } from './waiting';
import { applyCandidates, type ApplyReport, type EdgeCandidate, type NodeCandidate } from './apply';
import { extract } from './extract';
import { uncounted } from '../token-meter';
import { FILE_BUDGET, TURN_BUDGET, type Budget } from './gate';
import { fromFile, groundCandidates } from './ground';
import { renderMindGraph } from './serialize';
import {
  associate, projectGoals, renderProjectContext, type ProjectContainer,
} from './projects';
import { isIncognito,
  getProject, listProjects, listSources, loadGraph, persistGraph, touchNodes,
} from './store';
import { MAX_EDGES, MAX_NODES, type MindGraph, type ProvenanceSurface } from './types';
import { filterGraph, memoryGate, type Gate } from '../memory/gate';
import { screenCandidates } from '../memory/mind';
import { modeOfBits } from '../memory/settings';
import { linkedRefsFor } from '../memory/store';
import type { MemoryContext } from '../memory/types';

/**
 * Socria Memory's reference for a Logos Project. Memories a product scoped to one of the person's projects carry it
 * (lib/memory/types.ts projectRefFor), and a link the person made between this Project and work in another product
 * is found by it.
 */
export function logosProjectRef(projectId: string | null | undefined): string | null {
  return typeof projectId === 'string' && /^[A-Za-z0-9][A-Za-z0-9_\-.]{0,95}$/.test(projectId) ? `logos:${projectId}` : null;
}

/** What Logos and Core 4 may do with memory this turn: Socria Memory's gate, read from the person's own settings. */
function mindGate(userId: string, projectId: string | null | undefined, conversationId: string | undefined): Promise<Gate> {
  return memoryGate(userId, 'logos', { projectRef: logosProjectRef(projectId), sessionRef: conversationId ?? null });
}

/**
 * How much of the graph reaches a conversation.
 *
 * A plan is a WINDOW, never a deletion — the rule the rest of Socria's memory
 * already follows. Both accounts store the same graph; a member simply sees
 * more of it at once.
 */
export interface RecallWindow {
  nodes: number;
  tokens: number;
}
export const FREE_WINDOW: RecallWindow = { nodes: 15, tokens: 500 };
export const ONE_WINDOW: RecallWindow = { nodes: 40, tokens: 1200 };

export function windowFor(plan: 'free' | 'one'): RecallWindow {
  return plan === 'one' ? ONE_WINDOW : FREE_WINDOW;
}

/**
 * How long a reply will wait for memory before going without it.
 *
 * recall() sits on the hot path of every Core 4 turn and reads a whole
 * graph. A failure it already survives; SLOWNESS it did not — a database
 * having a bad minute would have held every reply for as long as the
 * connection took to give up, which is the same outage from the person's
 * side and harder to diagnose. Two seconds, then the turn goes on without
 * memory, which is how Socria worked until recently.
 */
export const RECALL_TIMEOUT_MS = 2_000;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      console.warn(`[socria/mind] recall exceeded ${ms}ms; replying without memory`);
      resolve(fallback);
    }, ms);
    p.then(
      (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } },
      () => { if (!settled) { settled = true; clearTimeout(timer); resolve(fallback); } }
    );
  });
}

export interface RecallResult {
  /** the block for the system prompt; '' when nothing was activated */
  block: string;
  subgraph: ActivatedSubgraph;
  graph: MindGraph;
  /** the Project frame for the system prompt; '' outside a Project */
  projectBlock: string;
  /** the Project this conversation is in — verified to be theirs, or null */
  project: ProjectContainer | null;
}

/**
 * What this person's graph has to say about what they just said.
 *
 * Never throws. A graph that cannot be read means a conversation without
 * memory, which is how Socria worked until recently; a conversation that
 * breaks because memory failed is a regression nobody accepts.
 */
export async function recall(
  userId: string,
  message: string,
  opts: {
    now: number;
    plan: 'free' | 'one';
    surface: ProvenanceSurface;
    focus?: string[];
    /** the conversation, so what it already wrote is recalled on its next turn */
    conversationId?: string;
    /**
     * The Project the conversation is in. A WEIGHTING on retrieval, never a
     * filter: see lib/mind/projects.ts. An id that is not this person's —
     * or no longer exists — reads as no Project, never as an error.
     */
    projectId?: string | null;
  }
): Promise<RecallResult> {
  const none: MindGraph = { nodes: [], edges: [], tombstones: [], pending: [] };
  const empty: RecallResult = {
    block: '',
    subgraph: { nodes: [], edges: [], seeds: [], scores: {} },
    graph: none,
    projectBlock: '',
    project: null,
  };
  try {
    // Everything retrieval needs, in one round of reads under one deadline.
    // The Project list is read even outside a Project: retrieval needs to
    // know which nodes ARE Projects so that none of them can flood a
    // conversation with its whole neighbourhood (the hub rule).
    //
    // listProjects throws when mind_projects is missing — a database that
    // has not re-run schema.sql since Projects arrived. That must cost this
    // turn its Projects, not its memory, so it is caught on its own.
    const projectRef = logosProjectRef(opts.projectId);
    const loaded = await withTimeout(
      Promise.all([
        loadGraph(userId),
        listProjects(userId).catch(() => [] as ProjectContainer[]),
        opts.projectId
          ? listSources(userId, { projectId: opts.projectId }).catch(() => [])
          : Promise.resolve([]),
        mindGate(userId, opts.projectId, opts.conversationId),
        projectRef ? linkedRefsFor(userId, projectRef) : Promise.resolve([] as string[]),
      ]),
      RECALL_TIMEOUT_MS,
      null
    );
    if (!loaded) return empty;
    const [whole, projects, files, gate, linkedRefs] = loaded;

    // SOCRIA MEMORY'S POLICY, BEFORE ANYTHING IS ACTIVATED (lib/memory/gate.ts): memory switched off for Logos, for
    // this Project or this conversation; a category switched off; sharing from another product turned off; another
    // product's project memory with no link to this Project; anything sensitive. Settings that could not be read mean
    // no memory this turn — their "off" may be exactly what could not be read. The Project frame is their own words
    // and is built either way.
    const ctx: MemoryContext = {
      userId,
      orgId: null,
      orgRole: null,
      product: 'logos',
      projectRef,
      linkedRefs,
      brandRef: null,
      sessionRef: opts.conversationId ?? null,
      mode: modeOfBits(gate.bits),
    };
    const anchorIds = new Set(projects.map((p) => p.nodeId));
    const graph = filterGraph(whole, ctx, gate.settings, gate.ok ? gate.bits : { learn: false, use: false, history: false }, opts.now, anchorIds);

    const present = new Set(graph.nodes.map((n) => n.id));
    const anchors = new Set(projects.map((p) => p.nodeId).filter((id) => present.has(id)));
    const project = opts.projectId ? projects.find((p) => p.id === opts.projectId) ?? null : null;
    const current = project && anchors.has(project.nodeId) ? project.nodeId : null;

    // The frame is built whether or not anything else is remembered: a new
    // Project with no memories yet still has a name, instructions and goals.
    const projectBlock = project
      ? renderProjectContext(project, current ? projectGoals(graph, current) : [], files)
      : '';

    if (!graph.nodes.length) return { ...empty, graph, projectBlock, project };

    const win = windowFor(opts.plan);
    const subgraph = activate(graph, message, {
      now: opts.now,
      limit: win.nodes,
      // Logos never receives private nodes: its map can be exported as an
      // image and shown to someone.
      excludePrivate: opts.surface === 'logos',
      focus: opts.focus,
      conversationId: opts.conversationId,
      project: anchors.size ? { current, anchors } : undefined,
    });

    // WHO THEY ARE, ON EVERY TURN. Association lights what the message
    // touches, which is right for a memory and wrong for an introduction:
    // "hey" in a new conversation touches nothing, so nothing lights, and
    // Socria meets somebody it knows as a stranger. The standing profile is
    // the part association can never supply — you do not mention your own
    // name — so it travels whatever the message says.
    //
    // Project isolation applies to it like everything else: anything belonging
    // to a Project that is not this turn's is left out, or the header would be
    // the one channel by which another Project's material arrived on every
    // turn (projects-e2e caught exactly that — a Calculus tutor introducing a
    // conversation inside Socria).
    const elsewhere = new Set<string>();
    if (anchors.size) {
      for (const [nodeId, owners] of projectIndex(graph, anchors)) {
        const foreign = [...owners].some((a) => a !== current);
        const ours = current ? owners.has(current) : false;
        if (foreign && !ours) elsewhere.add(nodeId);
      }
      for (const a of anchors) if (a !== current) elsewhere.add(a);
    }
    const profile = renderProfile(
      standingProfile(graph, {
        now: opts.now,
        excludePrivate: opts.surface === 'logos',
        here: opts.conversationId,
        elsewhere,
      })
    );

    // Anchor ids -> Project names, for anything that surfaced from a Project
    // other than this one.
    const names = new Map(projects.map((p) => [p.nodeId, p.name]));
    const origin: Record<string, string> = {};
    for (const [id, from] of Object.entries(subgraph.elsewhere ?? {})) {
      const label = from.map((a) => names.get(a)).filter(Boolean).join(', ');
      if (label) origin[id] = label;
    }

    // Recall strengthens memory. Best-effort and not awaited on the hot path.
    void touchNodes(userId, touch(subgraph, opts.now));

    // HOW THEIR THINKING HAS BEEN CHANGING — the changes touching what was
    // recalled, then the recent unconfirmed ones (lib/mind/evolve.ts). Private
    // memories stay out of Logos here exactly as they do everywhere else.
    const changes = changesOf(graph, { excludePrivate: opts.surface === 'logos', here: opts.conversationId, withAffected: false });
    const picked = selectForPrompt(changes, new Set(subgraph.nodes.map((n) => n.id)), { now: opts.now });
    const view = picked.length ? impactView(graph) : null;
    const living = changesBlock(picked.map((c) => ({ ...c, affected: view ? affectedBy(graph, c.from.id, 4, view).filter((a) => !(opts.surface === 'logos' && graph.nodes.find((n) => n.id === a.id)?.private)) : [] })));

    return {
      block: profile + renderMindGraph(subgraph, { now: opts.now, maxTokens: win.tokens, origin }) + living,
      subgraph,
      graph,
      projectBlock,
      project,
    };
  } catch (e) {
    // Still swallowed — a conversation must never break because memory did —
    // but no longer SILENT. The store logs the specific table and reason; this
    // records that a turn went out with no memory behind it, which is the
    // line somebody reads when asking why Socria does not remember anything.
    console.error('[socria/mind] recall failed; this turn has no memory', e);
    return empty;
  }
}

export interface RememberResult {
  report: ApplyReport | null;
  persisted: boolean;
}

/**
 * Learn from a turn.
 *
 * Fire-and-forget by design. A failure here means the graph did not learn
 * from one turn — recoverable, and invisible. The only thing that must never
 * happen is a reply failing because of it.
 */
export async function remember(
  userId: string,
  text: string,
  opts: {
    now: number;
    apiKey: string;
    surface: ProvenanceSurface;
    conversationId?: string;
    /** what was activated for this turn, so the extractor sees what exists */
    existing?: ActivatedSubgraph | null;
    /** pre-extracted candidates — the TXT path supplies its own */
    candidates?: { nodes: NodeCandidate[]; edges: EdgeCandidate[] };
    budget?: Budget;
    sourceNodeId?: string;
    private?: boolean;
    /** the Project the turn happened in; what it touched is tied to it */
    projectId?: string | null;
  }
): Promise<RememberResult> {
  try {
    // INCOGNITO MEANS NEVER REMEMBERED — read here, where every surface's
    // write passes, rather than left to each caller to remember to ask.
    if (opts.conversationId && (await isIncognito(userId, opts.conversationId))) {
      return { report: null, persisted: false };
    }
    // THEIR SETTINGS, read on the server (lib/memory/gate.ts): memory off, learning paused, Logos not to learn, this
    // Project or conversation kept off the record. A file they chose to read into Memory is their own act rather than
    // something learned in passing, so only memory being off altogether stops it. Settings that cannot be read stop
    // everything: their "off" may be exactly what could not be read.
    const gate = await mindGate(userId, opts.projectId, opts.conversationId);
    if (!gate.ok || !gate.settings.enabled) return { report: null, persisted: false };
    if (opts.surface !== 'file' && !gate.bits.learn) return { report: null, persisted: false };
    const [before, project] = await Promise.all([
      loadGraph(userId),
      // Scoped to the owner inside getProject, so a foreign id is null here.
      opts.projectId ? getProject(userId, opts.projectId).catch(() => null) : Promise.resolve(null),
    ]);

    // A ceiling, not a plan boundary: nobody reaches it, and no tier stores
    // more than another.
    if (before.nodes.length >= MAX_NODES || before.edges.length >= MAX_EDGES) {
      return { report: null, persisted: false };
    }

    // The memory kept from a turn is ours, not something they asked for: never counted against a free
    // account's week of tokens (lib/sleep.ts, lib/token-meter.ts). A file they read into Memory is — that
    // path extracts in lib/mind/ingest-text.ts and hands its candidates in.
    const extracted =
      opts.candidates ?? (await uncounted(() => extract(opts.apiKey, text, opts.existing ?? null)));
    // A FILE IS NOT THE PERSON SPEAKING, and a model's "stated" is not a record
    // of what they said: a claim is held to their own words in this turn, or
    // to the file it came from, before any register decides it (lib/mind/ground.ts).
    const candidates =
      opts.surface === 'file'
        ? fromFile(extracted.nodes, extracted.edges)
        : (() => {
            const g = groundCandidates(extracted.nodes, extracted.edges, text);
            return { nodes: g.nodes, edges: g.edges };
          })();

    // ── WHAT THEY SAID ABOUT THEMSELVES, WITHOUT ASKING A MODEL ──────
    //
    // "My name is X" is a regex, and a regex cannot be talked out of it, cost
    // a call, or decide the turn was not worth remembering. The extractor
    // frequently answered {} for exactly this turn — its own instructions say
    // most turns add nothing and name pleasantries as the example — and the
    // name was then lost while the reply said "Got it, Pradeep."
    //
    // Only the USER's half of the turn is read: `text` is "User: …\n\nSocria: …",
    // and a name Socria used in its reply is Socria repeating them, not a
    // second source.
    const saidByThem = text.split(/\n\nSocria:/)[0];
    const name = nameFrom(saidByThem);
    if (name) {
      // ALWAYS, even when the extractor named them too. Skipping it in that
      // case was the bug: the extractor's node carries no self alias, so the
      // one hinge of cross-chat identity silently failed to exist precisely
      // when the model had done its job. Two candidates for the same person
      // resolve to one node (resolve.ts), and the reinforcement now merges
      // this one's aliases (apply.ts).
      candidates.nodes.unshift(nameCandidate(name));
    }

    // WHAT MUST NEVER BECOME MEMORY, by the rules every product's writes pass (lib/memory/mind.ts): secrets,
    // instructions dressed as memory (from a file, anything addressed to the assistant), a category they switched off,
    // and sensitive facts about them that they did not ask to be kept. Other people's contact details are taken out.
    const screened = screenCandidates(candidates.nodes, candidates.edges, { trusted: opts.surface !== 'file', settings: gate.settings });
    candidates.nodes = screened.nodes;
    candidates.edges = screened.edges;

    if (!candidates.nodes.length && !candidates.edges.length) {
      return { report: null, persisted: false };
    }

    let n = 0;
    const { graph: after, report } = applyCandidates(
      before,
      opts.private ? candidates.nodes.map((c) => ({ ...c, private: true })) : candidates.nodes,
      candidates.edges,
      {
        now: opts.now,
        nextId: () => `m_${opts.now.toString(36)}_${(n++).toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        budget: opts.budget ?? TURN_BUDGET,
        provenance: {
          surface: opts.surface,
          // Bounded like any other field off a request body. It is the key
          // the isolation rule counts distinct conversations by, so an
          // unbounded string would sit in the pending ledger for ever and a
          // varying one would let a single conversation pose as many.
          conversationId:
            typeof opts.conversationId === 'string' && opts.conversationId.trim()
              ? opts.conversationId.trim().slice(0, 120)
              : undefined,
          sourceNodeId: opts.sourceNodeId,
        },
      }
    );

    // The ONE graph learns normally — everything above is identical inside a
    // Project and out of it. What the Project adds is only this: what the
    // turn touched is tied to the Project it happened in, so next time the
    // Project is open, attention starts there.
    let graph = after;
    if (project && after.nodes.some((node) => node.id === project.nodeId)) {
      graph = associate(
        after,
        project.nodeId,
        report.nodes.map((r) => ({ id: r.id, action: r.action })),
        {
          now: opts.now,
          nextId: () => `m_${opts.now.toString(36)}_p${(n++).toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          provenance: { surface: opts.surface, conversationId: opts.conversationId },
        }
      ).graph;
    }

    // POSSIBLE CONTRADICTIONS, by plain rules — between what this turn touched
    // and what was already held. Proposed only: neither claim changes until
    // the person confirms it (lib/mind/evolve.ts).
    const touched = report.nodes.map((r) => r.id);
    const detected = detectContradictions(graph, touched, {
      now: opts.now,
      nextId: () => `m_${opts.now.toString(36)}_c${(n++).toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      provenance: { surface: opts.surface, conversationId: opts.conversationId },
    });
    graph = detected.graph;

    const saved = await persistGraph(userId, before, graph);
    if (saved.ok) {
      // WHAT EACH CHANGE REACHED, marked for the person to look at — the claims
      // resting on the position that moved, or on either side of a tension.
      // Best-effort: a mark not written costs a hint, never the turn.
      const changed = new Set<string>();
      for (const e of graph.edges) {
        if (e.createdAt !== opts.now) continue;
        if (e.relationship === 'superseded_by' || e.relationship === 'contradicts') changed.add(e.sourceId);
      }
      for (const r of report.nodes) if (r.action === 'revised') changed.add(r.id);
      void Promise.all([...changed].slice(0, 6).map((id) => recordChangeImpact(userId, graph, id, opts.now).catch(() => 0)));
    }
    if (!saved.ok) {
      // persistGraph has already logged which write failed and why. This says
      // what was lost, which is the part that matters when a whole session of
      // conversation has apparently taught Socria nothing.
      console.error(
        `[socria/mind] nothing was saved from this turn: ${report.nodes.length} node change(s) dropped`
      );
    }
    return { report, persisted: saved.ok };
  } catch (e) {
    console.error('[socria/mind] remember failed; the graph did not learn from this turn', e);
    return { report: null, persisted: false };
  }
}

export { FILE_BUDGET, TURN_BUDGET };
