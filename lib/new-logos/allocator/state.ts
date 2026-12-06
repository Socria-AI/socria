// lib/new-logos/allocator/state.ts — WHAT THE ALLOCATION REMEMBERS, and for how long.
//
// Two kinds of state, kept apart on purpose:
//
//  - The WORKSPACE ALLOCATION belongs to the work, not the person: the workspace's objective, the standing
//    instructions given for it in words ("keep this simple", "let me work it out"), and the concepts deferred for later
//    exploration. It is kept with the workspace's representation, changed through the operation engine like anything
//    else (so it is undone like anything else), and read by every turn.
//
//  - The COGNITIVE STATE is temporary and held only in the page, for the session: the person's recent signals (what
//    they opened, folded away, varied, asked about again). Behavioural signals are tentative and reversible: they decay
//    within half an hour, need to agree several times before they move anything, move it by one step at most, and never
//    outweigh what the person said in words. Nothing here is a profile of the person: no ability, expertise or feeling
//    is inferred, and nothing outlives the session.
//
// Pure: no I/O (the page keeps the cognitive state in sessionStorage through components/new-logos/allocator).

import { clip } from '../clip';
import { isLevel, RESPONSIBILITIES, type LevelName, type Responsibility } from './contract';

// ── the workspace's allocation ─────────────────────────────────────────

export interface Explicit {
  depth?: LevelName<'depth'>;
  math?: LevelName<'math'>;
  technical?: LevelName<'technical'>;
  interaction?: LevelName<'interaction'>;
  density?: LevelName<'density'>;
  responsibility?: Responsibility;
  /** when it was said */
  at: number;
}

export interface Deferred {
  concept: string;
  /** why it was kept back, in a few words */
  why?: string;
  /** the component it belongs beside */
  near?: string;
  at: number;
}

export interface WorkspaceAllocation {
  /** what the workspace is for, resolved from the first turns */
  objective?: string;
  /** standing instructions given in words for this workspace */
  explicit?: Explicit;
  /** concepts kept within reach without occupying the canvas */
  deferred: Deferred[];
  /** a creative exploration's preferences (lib/new-logos/generation/prefs.ts): this workspace's only, never the person's */
  creative?: CreativePrefs;
}

// ── a creative exploration's preferences ──────────────────────────────
//
// Kept with the workspace (so they belong to this exploration, never to the person: preferring classical names for one
// product says nothing about the next), changed through the operation engine like anything else, and undone like
// anything else. What the person said is kept as said; what is inferred from what they shortlisted and set aside is
// never stored, only read from the canvas when needed (lib/new-logos/generation/prefs.ts), so a reset needs only a time.

/** A direction generation can be steered in, between two poles the task makes meaningful ("Playful" and
 *  "Sophisticated" for a name), and where it sits: 0 at the first pole, 1 at the second, 0.5 leaning neither way. */
export interface SteerDim {
  id: string;
  low: string;
  high: string;
  at: number;
  /** moved by the person: their lean, kept when new poles are proposed */
  set?: boolean;
}
export interface CreativePrefs {
  /** the poles this exploration can be steered between (two to four, chosen for the task) */
  dims: SteerDim[];
  /** preferences and constraints said in words ("shorter", "less corporate"), newest last */
  said: string[];
  /** what not to propose: characteristics, words and directions the person set aside */
  avoid: string[];
  /** what was shortlisted and set aside before this counts for nothing inferred (a reset) */
  since?: number;
  /** the person asked that nothing be inferred */
  noInference?: boolean;
}
export const CREATIVE_LIMITS = { dims: 4, pole: 24, said: 8, avoid: 12, phrase: 60 } as const;

const phraseList = (v: unknown, n: number): string[] => {
  const out: string[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    const t = clip(x, CREATIVE_LIMITS.phrase);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.slice(-n);
};
const dimId = (low: string, high: string) => `${low}-${high}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'dim';

export function sanitizeSteerDims(raw: unknown): SteerDim[] {
  const out: SteerDim[] = [];
  for (const d of Array.isArray(raw) ? raw : []) {
    const x = obj(d);
    const low = clip(x?.low, CREATIVE_LIMITS.pole);
    const high = clip(x?.high, CREATIVE_LIMITS.pole);
    if (!low || !high || low.toLowerCase() === high.toLowerCase()) continue;
    const id = typeof x?.id === 'string' && /^[a-z0-9-]{1,40}$/.test(x.id) ? x.id : dimId(low, high);
    if (out.some((o) => o.id === id || (o.low.toLowerCase() === low.toLowerCase() && o.high.toLowerCase() === high.toLowerCase()))) continue;
    const at = finite(x?.at) ? Math.min(1, Math.max(0, x!.at as number)) : 0.5;
    out.push({ id, low, high, at: Math.round(at * 100) / 100, ...(x?.set === true ? { set: true } : {}) });
    if (out.length >= CREATIVE_LIMITS.dims) break;
  }
  return out;
}

export function sanitizeCreative(raw: unknown): CreativePrefs | undefined {
  const o = obj(raw);
  if (!o) return undefined;
  const dims = sanitizeSteerDims(o.dims);
  const said = phraseList(o.said, CREATIVE_LIMITS.said);
  const avoid = phraseList(o.avoid, CREATIVE_LIMITS.avoid);
  const since = finite(o.since) ? Math.round(o.since) : undefined;
  if (!dims.length && !said.length && !avoid.length && since === undefined && o.noInference !== true) return undefined;
  return { dims, said, avoid, ...(since !== undefined ? { since } : {}), ...(o.noInference === true ? { noInference: true } : {}) };
}

/** "more X" and "less X" are one preference said two ways: the newer replaces the older. */
const opposite = (a: string, b: string) => {
  const m = (s: string) => /^(more|less|a bit more|a bit less|much more|much less)\s+(.+)$/i.exec(s.trim());
  const x = m(a), y = m(b);
  return !!x && !!y && x[2].toLowerCase() === y[2].toLowerCase();
};

/**
 * A change to the creative preferences (the allocate operation's `creative`):
 *  - dims: poles proposed for this task (the person's own leans are kept; new poles take the places of unmoved ones)
 *  - at: where the person put a pole ({ id: 0..1 })
 *  - say / unsay: preferences said in words, added or taken back ("more X" replaces "less X")
 *  - avoid / unavoid: what not to propose, added or taken back
 *  - reset: 'inferred' (what was shortlisted and set aside until now counts for nothing) or 'all' (everything said too)
 *  - noInference: infer nothing
 */
export function mergeCreative(cur: CreativePrefs | undefined, set: Record<string, unknown>, at: number): CreativePrefs | undefined {
  const base: CreativePrefs = cur ? { ...cur, dims: cur.dims.map((d) => ({ ...d })), said: [...cur.said], avoid: [...cur.avoid] } : { dims: [], said: [], avoid: [] };
  if (set.reset === 'all') {
    base.dims = base.dims.map((d) => ({ id: d.id, low: d.low, high: d.high, at: 0.5 }));
    base.said = [];
    base.avoid = [];
    base.since = at;
  } else if (set.reset === 'inferred') base.since = at;
  if (Array.isArray(set.dims)) {
    const proposed = sanitizeSteerDims(set.dims);
    const kept = base.dims.filter((d) => d.set);
    const next = [...kept];
    for (const d of proposed) if (!next.some((k) => k.id === d.id || (k.low.toLowerCase() === d.low.toLowerCase() && k.high.toLowerCase() === d.high.toLowerCase()))) next.push({ ...d, at: base.dims.find((b) => b.id === d.id)?.at ?? 0.5 });
    base.dims = next.slice(0, CREATIVE_LIMITS.dims);
  }
  const ats = obj(set.at);
  if (ats) base.dims = base.dims.map((d) => (finite(ats[d.id]) ? { ...d, at: Math.round(Math.min(1, Math.max(0, ats[d.id] as number)) * 100) / 100, set: true } : d));
  for (const t of phraseList(set.say, CREATIVE_LIMITS.said)) {
    base.said = base.said.filter((x) => x.toLowerCase() !== t.toLowerCase() && !opposite(x, t));
    base.said.push(t);
  }
  const unsay = new Set(phraseList(set.unsay, CREATIVE_LIMITS.said).map((x) => x.toLowerCase()));
  base.said = base.said.filter((x) => !unsay.has(x.toLowerCase())).slice(-CREATIVE_LIMITS.said);
  for (const t of phraseList(set.avoid, CREATIVE_LIMITS.avoid)) if (!base.avoid.some((x) => x.toLowerCase() === t.toLowerCase())) base.avoid.push(t);
  const unavoid = new Set(phraseList(set.unavoid, CREATIVE_LIMITS.avoid).map((x) => x.toLowerCase()));
  base.avoid = base.avoid.filter((x) => !unavoid.has(x.toLowerCase())).slice(-CREATIVE_LIMITS.avoid);
  if (set.noInference === true) base.noInference = true;
  else if (set.noInference === false) delete base.noInference;
  return sanitizeCreative(base);
}

export const WORKSPACE_LIMITS = { deferred: 24, objective: 140, concept: 60, why: 120 } as const;

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function sanitizeExplicit(raw: unknown): Explicit | undefined {
  const o = obj(raw);
  if (!o) return undefined;
  const e: Explicit = { at: finite(o.at) ? Math.round(o.at) : 0 };
  if (isLevel('depth', o.depth)) e.depth = o.depth;
  if (isLevel('math', o.math)) e.math = o.math;
  if (isLevel('technical', o.technical)) e.technical = o.technical;
  if (isLevel('interaction', o.interaction)) e.interaction = o.interaction;
  if (isLevel('density', o.density)) e.density = o.density;
  if (typeof o.responsibility === 'string' && (RESPONSIBILITIES as readonly string[]).includes(o.responsibility)) e.responsibility = o.responsibility as Responsibility;
  return Object.keys(e).length > 1 ? e : undefined;
}

export function sanitizeWorkspaceAllocation(raw: unknown): WorkspaceAllocation | undefined {
  const o = obj(raw);
  if (!o) return undefined;
  const deferred: Deferred[] = [];
  const seen = new Set<string>();
  for (const d of Array.isArray(o.deferred) ? o.deferred : []) {
    const x = obj(d);
    const concept = x ? clip(x.concept, WORKSPACE_LIMITS.concept) : '';
    if (!concept || seen.has(concept.toLowerCase())) continue;
    seen.add(concept.toLowerCase());
    const why = clip(x?.why, WORKSPACE_LIMITS.why);
    const near = typeof x?.near === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(x.near) ? x.near : undefined;
    deferred.push({ concept, ...(why ? { why } : {}), ...(near ? { near } : {}), at: finite(x?.at) ? Math.round(x!.at as number) : 0 });
    if (deferred.length >= WORKSPACE_LIMITS.deferred) break;
  }
  const objective = clip(o.objective, WORKSPACE_LIMITS.objective);
  const explicit = sanitizeExplicit(o.explicit);
  const creative = sanitizeCreative(o.creative);
  if (!objective && !explicit && !deferred.length && !creative) return undefined;
  return { ...(objective ? { objective } : {}), ...(explicit ? { explicit } : {}), deferred, ...(creative ? { creative } : {}) };
}

/** A deferred concept matched loosely (case, articles, plural). */
export const sameConcept = (a: string, b: string) => {
  const n = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !['the', 'a', 'an', 'of'].includes(w))
      .map((w) => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'))
      .join(' ');
  return n(a) === n(b);
};

// ── the temporary cognitive state ──────────────────────────────────────

export type SignalKind =
  /** a component opened up, unfolded or inspected */
  | 'open'
  /** a component folded away, collapsed or removed by the person */
  | 'fold'
  /** a variable moved */
  | 'vary'
  /** a question about something already shown */
  | 'clarify'
  /** asked, in words, for more or for less (also recorded as explicit) */
  | 'more'
  | 'less';

export interface CognitiveSignal {
  kind: SignalKind;
  ref?: string;
  at: number;
}

export interface CognitiveState {
  v: 1;
  signals: CognitiveSignal[];
  /** explicit instructions given in words this session, per component (ref → explicit) and for the whole workspace */
  explicit: { workspace?: Explicit; components: Record<string, Explicit> };
  /** what the person is looking at now */
  focus?: string;
}

export const EMPTY_STATE: CognitiveState = { v: 1, signals: [], explicit: { components: {} } };
/** signals older than this no longer count */
export const SIGNAL_TTL_MS = 30 * 60 * 1000;
/** how many agreeing signals it takes to move anything (by one step) */
export const SIGNAL_QUORUM = 3;
const MAX_SIGNALS = 40;

export type StateEvent =
  | { type: 'signal'; kind: SignalKind; ref?: string; at: number }
  | { type: 'explicit'; ref?: string; explicit: Omit<Explicit, 'at'>; at: number }
  | { type: 'focus'; ref: string | null }
  | { type: 'forget' };

/** The state after an event (pure). Old signals fall away as new ones come. */
export function reduceState(s: CognitiveState, e: StateEvent): CognitiveState {
  switch (e.type) {
    case 'signal': {
      const signals = [...s.signals.filter((x) => e.at - x.at < SIGNAL_TTL_MS), { kind: e.kind, ...(e.ref ? { ref: e.ref } : {}), at: e.at }].slice(-MAX_SIGNALS);
      return { ...s, signals };
    }
    case 'explicit': {
      const next: Explicit = { ...e.explicit, at: e.at };
      if (e.ref) return { ...s, explicit: { ...s.explicit, components: { ...s.explicit.components, [e.ref]: { ...(s.explicit.components[e.ref] ?? {}), ...next } } } };
      return { ...s, explicit: { ...s.explicit, workspace: { ...(s.explicit.workspace ?? { at: e.at }), ...next } } };
    }
    case 'focus':
      return e.ref ? { ...s, focus: e.ref } : (({ focus: _f, ...rest }) => rest)(s);
    case 'forget':
      return EMPTY_STATE;
  }
}

/** What a turn is told of the state: explicit instructions as they are; behaviour only as a tentative tendency. */
export interface StateSummary {
  explicit?: Explicit;
  /** explicit instructions for the components this turn is about */
  components?: Record<string, Explicit>;
  /** a tendency shown by several recent, agreeing signals: never a fact about the person */
  tendency?: { detail?: 'more' | 'less'; clarifying?: boolean };
  focus?: string;
}

export function summarise(s: CognitiveState, now: number, refs: readonly string[] = []): StateSummary {
  const recent = s.signals.filter((x) => now - x.at < SIGNAL_TTL_MS);
  const count = (k: SignalKind) => recent.filter((x) => x.kind === k).length;
  const more = count('open') + count('more') * 2;
  const less = count('fold') + count('less') * 2;
  const tendency: StateSummary['tendency'] = {};
  // agreeing signals, clearly more of one than the other
  if (more >= SIGNAL_QUORUM && more >= less * 2) tendency.detail = 'more';
  else if (less >= SIGNAL_QUORUM && less >= more * 2) tendency.detail = 'less';
  if (count('clarify') >= SIGNAL_QUORUM - 1) tendency.clarifying = true;
  const components: Record<string, Explicit> = {};
  for (const r of refs) if (s.explicit.components[r]) components[r] = s.explicit.components[r];
  return {
    ...(s.explicit.workspace ? { explicit: s.explicit.workspace } : {}),
    ...(Object.keys(components).length ? { components } : {}),
    ...(tendency.detail || tendency.clarifying ? { tendency } : {}),
    ...(s.focus ? { focus: s.focus } : {}),
  };
}

/** A state summary read back from a request (the page sends it; nothing in it is trusted beyond its shape). */
export function sanitizeSummary(raw: unknown): StateSummary | null {
  const o = obj(raw);
  if (!o) return null;
  const explicit = sanitizeExplicit(o.explicit);
  const components: Record<string, Explicit> = {};
  const co = obj(o.components);
  if (co) for (const [k, v] of Object.entries(co).slice(0, 20)) if (/^[rgn]:[A-Za-z0-9_-]{1,60}$/.test(k)) {
    const e = sanitizeExplicit(v);
    if (e) components[k] = e;
  }
  const t = obj(o.tendency);
  const tendency: StateSummary['tendency'] = {};
  if (t?.detail === 'more' || t?.detail === 'less') tendency.detail = t.detail;
  if (t?.clarifying === true) tendency.clarifying = true;
  const focus = typeof o.focus === 'string' && /^[rgn]:[A-Za-z0-9_-]{1,60}$/.test(o.focus) ? o.focus : undefined;
  const out: StateSummary = { ...(explicit ? { explicit } : {}), ...(Object.keys(components).length ? { components } : {}), ...(tendency.detail || tendency.clarifying ? { tendency } : {}), ...(focus ? { focus } : {}) };
  return Object.keys(out).length ? out : null;
}

/** The cognitive state read back from session storage (malformed: an empty state). */
export function readState(raw: string | null | undefined): CognitiveState {
  if (!raw) return EMPTY_STATE;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const signals = (Array.isArray(o.signals) ? o.signals : [])
      .map((x) => obj(x))
      .filter((x): x is Record<string, unknown> => !!x && ['open', 'fold', 'vary', 'clarify', 'more', 'less'].includes(String(x.kind)) && finite(x.at))
      .map((x) => ({ kind: x.kind as SignalKind, ...(typeof x.ref === 'string' && x.ref.length <= 70 ? { ref: x.ref } : {}), at: x.at as number }))
      .slice(-MAX_SIGNALS);
    const ex = obj(o.explicit) ?? {};
    const comps: Record<string, Explicit> = {};
    const co = obj(ex.components);
    if (co) for (const [k, v] of Object.entries(co).slice(0, 60)) {
      const e = sanitizeExplicit(v);
      if (e && k.length <= 70) comps[k] = e;
    }
    const ws = sanitizeExplicit(ex.workspace);
    return { v: 1, signals, explicit: { ...(ws ? { workspace: ws } : {}), components: comps }, ...(typeof o.focus === 'string' && o.focus.length <= 70 ? { focus: o.focus } : {}) };
  } catch {
    return EMPTY_STATE;
  }
}
