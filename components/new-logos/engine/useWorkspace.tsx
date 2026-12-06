'use client';
// components/new-logos/engine/useWorkspace.tsx — A WORKSPACE: its components on the canvas, and everything that acts on
// them, shared by a conversation's space and an objective's.
//
// It holds the workspace's components (useRepresentation), runs every change through the operation engine
// (useEngine: one path for the Smart Omnibox, slash commands, the action bar, the context menu, shortcuts, drags and
// the assistant), and gives the page what to draw: the components as native objects, their relations (established
// solid, unverified dashed, labels only for what is selected), groups as frames or collapsed tiles, and what a filter
// leaves out shown faint. The Smart Omnibox's words are read here first (lib/new-logos/engine/commands.ts interpret):
// a command runs at once (or after a yes, when it is destructive); words naming something unclear are said so, with
// what they might mean; a question, a thought, or an instruction not read here goes to the intelligence layer
// (`think`: in a conversation, a turn; in an objective's space, a new conversation).

import { groupPatch, newGroupId } from '@/lib/new-logos/groups';
import { recordEvent } from '../allocator/session';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SIZE, type CanvasLayout, type Stroke } from '@/lib/new-logos/canvas';
import { materialise } from '@/lib/new-logos/scenarios';
import { dropFor } from '@/lib/new-logos/capabilities';
import { compositionOf, itemById, KIND_COUNT, KIND_WORD, REL_WORD, sanitizeRepresentation, standingWords, type RepItem, type Representation } from '@/lib/new-logos/representation';
import { valuesOf } from '@/lib/new-logos/representation-ops';
import { estimateSize, isDirection, isRepRef, placeRep, repRef } from '@/lib/new-logos/rep-layout';
import { contentsInWords, frames as framesOf, groupBounds, groupsAround, hiddenBy, membersOf, movePatch, tiles } from '@/lib/new-logos/groups';
import { COMMANDS, SLASH, commandById, compareEmphasis, interpret, planFromModel, selInfo, type Args, type AskTask, type Emphasis, type Plan, type UiIntent } from '@/lib/new-logos/engine/commands';
import { compareReps } from '@/lib/new-logos/scenarios';
import { eventAt, type ReplayEvent } from '@/lib/new-logos/replay';
import { ACROSS_WORD, type Across } from '@/lib/new-logos/across';
import { displayTitle } from '@/lib/new-logos/convo';
import { contextOf, importanceOf, withValues } from '@/lib/new-logos/reasoning';
import { tensionsOf } from '@/lib/new-logos/tensions';
import { catalogue, type WorkspaceCtx } from '@/lib/new-logos/engine/resolve';
import { linksOf } from '@/lib/new-logos/compose';
import { rippleEdges, rippleOrder } from '@/lib/new-logos/living';
import { referencesOf, tryParse } from '@/lib/new-logos/expr';
import { motionMs, setCanvasPrefs } from '../living/prefs';
import { useDock, type DockPanel, type OutlineAction } from '../dock/state';
import { outlineOf } from '@/lib/new-logos/outline';
import { control, hasPlayer } from '../living/playback';
import type { NodeRow } from '@/lib/new-logos/model';
import type { CanvasFrame, CanvasLine, CanvasObject } from '../canvas/Canvas';
import type { LayoutApi } from '../canvas/useLayout';
import type { About } from '../ask';
import type { Mention } from '../sources/Omnibox';
import { useNL } from '../state';
import { useSources } from '../sources/state';
import { useRepresentation } from '../represent/useRepresentation';
import { RepObject, spokenOf } from '../represent/RepObject';
import { Steer } from '../represent/Steer';
import { prefsOf } from '@/lib/new-logos/generation/prefs';
import { RepInspector } from '../represent/RepInspector';
import { ChangeNote, RepConnectChooser, RepFocus, Working, type Note } from '../represent/RepChrome';
import { ActionBar, ContextMenu, dockWidth, type Act } from './Actions';
import { ReplayStrip, VersionChip } from '../represent/Versions';
import { useStudy } from '../study';
import { studyFlags } from '@/lib/new-logos/study';
import { useEngine } from './useEngine';

export interface WorkspaceOpts {
  /** c:<conversation id> or o:<objective node id> */
  wsKey: string;
  /** what the workspace is called (the outline's root) */
  title?: string;
  enabled: boolean;
  /** the objective what is kept here goes into: the conversation's objective, or the objective whose space this is */
  container?: string | null;
  L: LayoutApi;
  measured: React.MutableRefObject<Record<string, { w: number; h: number }>>;
  /** exchanges shown on this canvas (said elsewhere, not yet represented), for references */
  exchanges?: { key: string; text: string }[];
  /** a question, a thought, or an instruction for the intelligence layer, with what it is about (the refs: what is
   *  selected or named), and, for an analytical request, what kind of answer is wanted */
  think: (text: string, about: About | undefined, refs: string[], kind: 'question' | 'instruction', task?: AskTask) => void;
  /** a workspace not yet kept (a new conversation): make it exist, from the words that began it, before a change */
  begin?: (text: string) => Promise<string | false | true>;
  setFocus: (f: { ref: string; nonce: number; ifHidden?: boolean; refs?: string[]; top?: boolean }) => void;
  openHistory: () => void;
  /** a drawer (the history) is open where the inspector would sit: one panel at a time */
  drawerOpen?: boolean;
  /** the page is waiting for the assistant */
  busy: boolean;
  working?: { text: string; stop?: () => void } | null;
}

const LOOKING_BACK = 'This is an earlier moment, shown as it was. Go back to now to change things, or restore this moment.';
const READ_ONLY = 'In your version of the study, the picture is there to read: it is not changed or explored here. Ask in words instead.';
const HISTORY_URL = '/api/new-logos/representations/history';
const ACROSS_URL = '/api/new-logos/representations/across';
const clockOf = (at: number) => new Date(at).toLocaleString('en-GB', new Date().toDateString() === new Date(at).toDateString() ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const words = (k: string, n: number) => {
  const c = KIND_COUNT[k as keyof typeof KIND_COUNT];
  return c ? (n === 1 ? `${/^[aeiou]/.test(c[0]) ? 'an' : 'a'} ${c[0]}` : `${n} ${c[1]}`) : `${n} ${k}`;
};

export function useWorkspace(o: WorkspaceOpts) {
  const router = useRouter();
  const dock = useDock();
  const dockRef = useRef(dock);
  dockRef.current = dock;
  const { nodes, relations, createNode, nodeAction, link, unlink, say, conversations } = useNL();
  const { sources, openViewer, openLibrary } = useSources();
  const R = useRepresentation(o.wsKey, o.enabled);
  /** keeping a component as a node, reachable from the engine's interface intents (declared before it is defined) */
  const keepRef = useRef<(it: RepItem, as: 'knowledge' | 'question' | 'decision', o?: { place?: boolean }) => Promise<void>>(async () => {});
  /** two ideas (or candidates) brought together: the offer to combine (or blend) them, waiting for the person's choice */
  const [combineOffer, setCombineOffer] = useState<{ refs: string[]; x: number; y: number; op: string; label: string } | null>(null);
  /** a creative collection's steering, opened beside what is selected */
  const [steering, setSteering] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!combineOffer) return;
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.('.nl-offer') && setCombineOffer(null);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setCombineOffer(null);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => (window.removeEventListener('pointerdown', away, true), window.removeEventListener('keydown', esc, true));
  }, [combineOffer]);
  // a consented study's condition (outside the study: everything, as usual)
  const study = useStudy();
  const flags = studyFlags(study.state.condition);
  const flagsRef = useRef(flags);
  flagsRef.current = flags;
  useEffect(() => {
    if (study.state.taking && o.enabled) study.record({ kind: 'session' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study.state.taking, o.wsKey, o.enabled]);
  const [sel, setSel] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [filter, setFilter] = useState<{ refs: Set<string>; label: string } | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [menu, setMenu] = useState<{ screen: { x: number; y: number }; at: { x: number; y: number } } | null>(null);
  const [connecting, setConnecting] = useState<{ from: string; to: string; screen: { x: number; y: number } } | null>(null);
  const [focusItem, setFocusItem] = useState<string | null>(null);
  const [inspect, setInspect] = useState<{ ref: string; section?: 'backlinks' | 'provenance' } | null>(null);
  // a lens, a trace, or what a change would reach: what stands out, for now (presentation only)
  const [emphasisSet, setEmphasis] = useState<Emphasis | null>(null);
  // looking back at an earlier moment: the canvas shows it, read only, until "Back to now"
  const [replay, setReplay] = useState<{ events: ReplayEvent[] | null; at: string | null; state: Representation | null; comparing: boolean; busy: boolean; error?: string | null } | null>(null);
  /** what the canvas shows: the moment looked back at, or the version looked at (the original or a scenario) */
  const V = replay?.state ?? R.rep;
  const replayRef = useRef(replay);
  replayRef.current = replay;
  // in a scenario: what differs from the original (marked quietly on the canvas)
  const diverged = useMemo(() => {
    if (!R.active) return null;
    const c = compareReps(R.base, R.rep);
    return new Set([...c.added, ...c.changed.map((x) => x.id), ...c.numbers.map((x) => x.id)]);
  }, [R.active, R.base, R.rep]);
  // a moment compared with now, or whatever was asked to stand out
  const emphasis = useMemo<Emphasis | null>(
    () => (replay?.comparing && replay.state ? compareEmphasis(replay.state, R.base, { a: 'then', b: 'now' }, 'a') : emphasisSet),
    [replay?.comparing, replay?.state, R.base, emphasisSet]
  );
  const [pointing, setPointing] = useState<{ ref: string; label: string; about: About } | null>(null);
  const [, setTick] = useState(0);
  const nearRef = useRef<[string, string][]>([]);
  const L = o.L;

  const sizeOf = useCallback(
    (ref: string) => {
      const m = o.measured.current[ref];
      if (m) return m;
      if (isRepRef(ref)) {
        const it = itemById(R.rep, ref.slice(2)) ?? itemById(replayRef.current?.state ?? R.rep, ref.slice(2));
        return it ? estimateSize(it) : { w: DEFAULT_SIZE.w, h: DEFAULT_SIZE.h };
      }
      return { w: DEFAULT_SIZE.w, h: DEFAULT_SIZE.h };
    },
    [o.measured, R.rep]
  );

  // ── where new components go: beside what they belong to, once, never moving what is placed ──
  useEffect(() => {
    if (!L.loaded || !R.loaded) return;
    const missing = R.rep.items.filter((i) => !L.layout.items[repRef(i.id)]).map((i) => i.id);
    if (!missing.length) return;
    const v = L.layout.view;
    const origin = v ? { x: Math.round((window.innerWidth / 2 - v.x) / v.k - 210), y: Math.round((window.innerHeight / 2 - 120 - v.y) / v.k) } : { x: 0, y: 0 };
    const placed = placeRep(L.layout, R.rep, missing, nearRef.current, sizeOf, origin);
    const patch = Object.fromEntries(missing.filter((id) => placed.items[repRef(id)]).map((id) => [repRef(id), placed.items[repRef(id)]]));
    if (!Object.keys(patch).length) return;
    // the parts of a model the allocation folded away (controls and equations not asked for) sit together in one
    // collapsed tile beside it, not as a line each: present, computed, opened when wanted
    const parts = missing.filter((id) => {
      const it = R.rep.items.find((i) => i.id === id);
      return !!it && it.alloc?.attention === 'inspect' && (it.kind === 'variable' || it.kind === 'equation') && !!patch[repRef(id)];
    });
    if (parts.length >= 3) {
      // the tile beside what is shown, never under the dock or over it: the parts' block moves right of the visible
      // components placed with them
      const shown = Object.keys(patch).filter((r) => !parts.includes(r.slice(2)));
      if (shown.length) {
        const right = Math.max(...shown.map((r) => patch[r].x + sizeOf(r).w));
        const top = Math.min(...shown.map((r) => patch[r].y));
        const px = Math.min(...parts.map((id) => patch[repRef(id)].x));
        const py = Math.min(...parts.map((id) => patch[repRef(id)].y));
        for (const id of parts) patch[repRef(id)] = { ...patch[repRef(id)], x: patch[repRef(id)].x - px + right + 48, y: patch[repRef(id)].y - py + top };
      }
      const next = { ...L.layout, items: { ...L.layout.items, ...patch } } as typeof L.layout;
      const gp = groupPatch(next, parts.map(repRef), { gid: newGroupId(new Set(Object.keys(L.layout.groups ?? {}))), name: 'Details', collapsed: true });
      if (gp) {
        const items = { ...patch } as Record<string, Partial<(typeof patch)[string]> | null>;
        for (const [r, v] of Object.entries(gp.items ?? {})) items[r] = { ...(items[r] ?? {}), ...(v ?? {}) };
        L.apply({ items: items as never, groups: gp.groups });
        return;
      }
    }
    L.setItems(patch);
  }, [L, R.loaded, R.rep, sizeOf]);

  // what changed fades after a moment
  useEffect(() => {
    if (!R.fresh.at) return;
    const t = window.setTimeout(() => setTick((x) => x + 1), 4200);
    return () => window.clearTimeout(t);
  }, [R.fresh.at]);

  // the model as drawn: with previewed values while a change is being inspected (nothing saved until it is made)
  const shownRep = useMemo(() => (emphasis?.preview ? withValues(V, emphasis.preview) : V), [V, emphasis?.preview]);
  const model = useMemo(() => {
    const comp = compositionOf(shownRep);
    const { scope, values } = valuesOf(shownRep);
    return { comp, scope, values };
  }, [shownRep]);
  // ── a change spreading: what a moved variable reaches lights up in order of distance, then the canvas is quiet ──
  // (deterministic computation only: a qualitative reconsideration is marked separately, never rippled as a consequence)
  const prevVars = useRef<Map<string, number> | null>(null);
  /** the values before the latest burst of changes (for "show the previous one", drawn as a ghost) */
  const beforeChange = useRef<Record<string, number> | null>(null);
  // another state, drawn faintly over this one: a scenario (a frozen version), or the values before the last change.
  // Presentation only: a ghost is never an input to anything.
  const [ghost, setGhost] = useState<string | 'previous' | null>(null);
  // freehand ink: the pointer draws, or rubs out, until the person stops
  const [inkMode, setInkMode] = useState<'off' | 'pen' | 'erase'>('off');
  const inkModeRef = useRef(inkMode);
  inkModeRef.current = inkMode;
  const [ripple, setRipple] = useState<{ order: Map<string, number>; edges: { from: string; to: string; at: number }[]; at: number } | null>(null);
  const rippleTimer = useRef<number | null>(null);
  useEffect(() => {
    const now = new Map(model.comp.variables.map((v) => [v.name, v.value] as const));
    const was = prevVars.current;
    prevVars.current = now;
    if (!was) return;
    const changed = new Set([...now].filter(([n, v]) => was.has(n) && was.get(n) !== v).map(([n]) => n));
    if (!changed.size) return;
    // what computes from what: the model's own links, and the measures that read a name
    const links: { from: string; to: string }[] = [...linksOf(model.comp)];
    const providers = (name: string) => [
      ...model.comp.primitives.filter((p) => p.type === 'control' && p.data.variable === name).map((p) => p.id),
      ...model.comp.primitives.filter((p) => p.type === 'equation' && p.data.name === name).map((p) => p.id),
    ];
    for (const it of shownRep.items)
      if (it.kind === 'metric' && it.expr) {
        const r = tryParse(it.expr);
        if (r.ast) for (const n of referencesOf(r.ast).names) for (const from of providers(n)) links.push({ from, to: it.id });
      }
    const starts = model.comp.primitives.filter((p) => p.type === 'control' && changed.has(p.data.variable)).map((p) => p.id);
    if (!starts.length) return;
    const order = rippleOrder(links, starts);
    const depth = Math.max(0, ...order.values());
    // what it was before this burst (a drag is one change): what "the previous one" means
    if (!ripple || Date.now() - ripple.at >= 400) beforeChange.current = Object.fromEntries(was);
    // a burst of changes (a drag) ripples once, at its start; the marks stay while it goes on, then go
    setRipple((r) => (r && Date.now() - r.at < 400 ? { ...r, at: Date.now() } : { order, edges: rippleEdges(links, order), at: Date.now() }));
    if (rippleTimer.current) window.clearTimeout(rippleTimer.current);
    rippleTimer.current = window.setTimeout(() => setRipple(null), Math.max(700, depth * motionMs('ripple') + motionMs('slow') + 400));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  useEffect(() => () => void (rippleTimer.current && window.clearTimeout(rippleTimer.current)), []);
  const ghostModel = useMemo(() => {
    if (!ghost) return null;
    const rep = ghost === 'previous' ? (beforeChange.current ? withValues(V, beforeChange.current) : null) : (() => {
      const sc = R.scenarios.find((x) => x.id === ghost);
      return sc ? materialise(R.base, sc) : null;
    })();
    if (!rep) return null;
    const { scope, values } = valuesOf(rep);
    return { comp: compositionOf(rep), scope, values, label: ghost === 'previous' ? 'Before the last change' : R.scenarios.find((x) => x.id === ghost)?.name ?? 'Another version' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghost, V, R.base, R.scenarios]);
  const importance = useMemo(() => importanceOf(V), [V]);
  const tensions = useMemo(() => tensionsOf(V), [V]);
  const inTension = useMemo(() => {
    const m = new Map<string, boolean>();
    for (const t of tensions) if (t.weight >= 2) for (const id of [t.a, t.b]) m.set(id, (m.get(id) ?? false) || !t.kept);
    return m;
  }, [tensions]);

  const nodeById = useCallback((id: string) => nodes.find((n) => n.id === id), [nodes]);
  const sourceName = useCallback((id: string) => sources.find((s) => s.id === id)?.name ?? null, [sources]);
  const openSource = useCallback((sourceId: string, passage?: string) => openViewer({ sourceId, passage: passage ?? null }), [openViewer]);

  // ── the workspace, as the engine reads it ──
  const ctx: WorkspaceCtx = useMemo(
    () => ({
      key: o.wsKey,
      rep: V,
      base: R.base,
      scenarios: R.scenarios,
      active: R.active,
      layout: L.layout,
      selection: sel,
      recent,
      nodes: nodes.filter((n) => n.archived_at === null && (L.layout.items[`n:${n.id}`] || n.type === 'objective')).map((n) => ({ id: n.id, type: n.type, title: n.title, created_at: n.created_at })),
      sources: sources.map((s) => ({ id: s.id, name: s.name, created_at: s.created_at })),
      exchanges: o.exchanges,
      sizeOf,
      now: Date.now(),
    }),
    [o.wsKey, V, R.base, R.scenarios, R.active, L.layout, sel, recent, nodes, sources, o.exchanges, sizeOf]
  );

  // the workspace as it is now (for what runs after a wait: the assistant's commands)
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const touch = useCallback((refs: string[]) => setRecent((r) => [...r.filter((x) => !refs.includes(x)), ...refs].slice(-20)), []);
  const select = useCallback(
    (refs: string[], how: 'replace' | 'add' | 'toggle' = 'replace') => {
      setSel((s) => (how === 'replace' ? refs : how === 'add' ? [...new Set([...s, ...refs])] : refs.reduce((acc, r) => (acc.includes(r) ? acc.filter((x) => x !== r) : [...acc, r]), s)));
      if (refs.length) touch(refs);
      setInspect(null);
    },
    [touch]
  );

  // ── the engine ──
  const ui = useCallback(
    (u: UiIntent) => {
      switch (u.do) {
        case 'select':
          return select(u.refs);
        case 'focus':
          return o.setFocus({ ref: u.ref, ...(u.refs?.length ? { refs: u.refs } : {}), ...(u.top ? { top: true } : {}), nonce: Date.now() });
        case 'filter':
          return setFilter(u.refs ? { refs: new Set(u.refs), label: u.label ?? '' } : null);
        case 'navigate':
          return router.push(u.href);
        case 'library':
          return openLibrary({ ...(u.query ? { query: u.query } : {}), ...(u.since ? { since: u.since } : {}) });
        case 'viewer':
          return openViewer({ sourceId: u.sourceId, passage: u.passage ?? null });
        case 'inspect':
          setSel([u.ref]);
          return setInspect({ ref: u.ref, ...(u.section ? { section: u.section } : {}) });
        case 'emphasis':
          if (u.e) setFilter(null);
          return setEmphasis(u.e);
        case 'scenario':
          setReplay(null);
          return R.setActive(u.id);
        case 'replay':
          return void openReplayRef.current(u.when, u.restore);
        case 'across':
          return void showAcrossRef.current(u.refs);
        case 'history':
          return o.openHistory();
        case 'playback': {
          // the instrument may have just become a time scrubber: give it a moment to be drawn, then play it
          let tries = 0;
          const go = () => {
            if (u.name && !hasPlayer(u.name) && tries++ < 15) return void window.setTimeout(go, 80);
            setNote({ summary: control(u.action, u.name, u.speed) });
          };
          return go();
        }
        case 'prefs':
          return setCanvasPrefs(u.patch as never);
        case 'ghost':
          return setGhost(u.of);
        case 'ink':
          setSel([]);
          return setInkMode(u.mode);
        case 'dock': {
          // the navigation dock: hidden, shown, or a panel opened (which shows it)
          const d = dockRef.current;
          if (u.show === false) {
            setCanvasPrefs({ dock: false } as never);
            return d?.close();
          }
          if (u.show === true || u.panel) setCanvasPrefs({ dock: true } as never);
          if (u.panel && d) d.open(u.panel as DockPanel, { ...(u.query ? { query: u.query } : {}), ...(u.filter ? { filter: u.filter } : {}) });
          return;
        }
        case 'steer': {
          // beside the first thing selected, kept on the screen
          const first = ctxRef.current.selection.find((r) => r.startsWith('r:'));
          const el = first ? document.querySelector(`[data-ref="${CSS.escape(first)}"]`)?.getBoundingClientRect() : null;
          const x = Math.min(window.innerWidth - 300, Math.max(dockWidth() + 8, el ? el.left : window.innerWidth / 2 - 140));
          const y = Math.min(window.innerHeight - 320, Math.max(64, el ? el.bottom + 10 : window.innerHeight / 3));
          setSteering({ x: Math.round(x), y: Math.round(y) });
          return;
        }
        case 'keep': {
          // kept as a node (Saved): searchable, referenceable, there to explore again later
          // (in Saved and linked to the idea, which shows it is kept; no second card beside it on the canvas)
          const it = u.ref.startsWith('r:') ? itemById(V, u.ref.slice(2)) : undefined;
          if (it) void keepRef.current(it, u.as, { place: false });
          return;
        }
        case 'connect': {
          const el = document.querySelector(`[data-ref="${CSS.escape(u.to)}"]`)?.getBoundingClientRect();
          return setConnecting({ from: u.from, to: u.to, screen: { x: el ? el.left : window.innerWidth / 2, y: el ? el.top : window.innerHeight / 2 } });
        }
        case 'transform': {
          const el = document.querySelector(`[data-ref="${CSS.escape(u.ref)}"]`)?.getBoundingClientRect();
          setSel([u.ref]);
          return setMenu({ screen: { x: el ? el.left : 200, y: el ? el.bottom + 8 : 200 }, at: { x: 0, y: 0 } });
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [select, o, router, openLibrary, openViewer, R.setActive]
  );

  const aboutOf = useCallback(
    (refs: string[]): About | undefined => {
      const lines: string[] = [];
      const ids = refs.filter((r) => r.startsWith('r:')).map((r) => r.slice(2));
      if (ids.length) lines.push(...contextOf(R.rep, ids).lines.slice(0, 24));
      for (const r of refs.slice(0, 6)) {
        if (r.startsWith('g:')) {
          const g = L.layout.groups?.[r.slice(2)];
          const m = membersOf(L.layout, r.slice(2)).filter((x) => x.startsWith('r:'));
          lines.push(`Group “${g?.name ?? 'unnamed'}” of ${m.length}: ${m.map((x) => itemById(R.rep, x.slice(2))?.text ?? '').filter(Boolean).slice(0, 6).join('; ')}`);
        }
      }
      if (!lines.length) return undefined;
      const label = refs.length === 1 ? (catalogue(ctx).find((t) => t.ref === refs[0])?.label ?? 'this') : `${refs.length} things`;
      return { label: label.slice(0, 80), of: 'this workspace', lines: lines.slice(0, 24) };
    },
    [R.rep, L.layout, ctx]
  );

  const engine = useEngine({
    R,
    layout: { apply: L.apply, current: L.current },
    nodes: {
      create: async (type, title) => {
        const r = await createNode({ type, title, parentId: null, provenance: { origin: 'human' } });
        return r.ok && r.node ? { ok: true, id: r.node.id } : { ok: false, error: r.error ?? 'Not made.' };
      },
      action: async (id, action, fields) => {
        const r = await nodeAction(id, action, fields ?? {});
        return r.ok ? { ok: true } : { ok: false, error: r.error ?? undefined };
      },
      link: async (from, to, kind) => {
        const r = await link(from, to, kind);
        return r.ok ? { ok: true } : { ok: false, error: r.error ?? undefined };
      },
      unlink: async (from, to) => {
        const rel = relations.find((x) => (x.from_id === from && x.to_id === to) || (x.from_id === to && x.to_id === from));
        if (!rel) return { ok: true };
        const r = await unlink(rel.id);
        return r.ok ? { ok: true } : { ok: false, error: r.error ?? undefined };
      },
      titleOf: (id) => nodeById(id)?.title ?? '',
    },
    ui,
    ask: (text, refs, task) => o.think(text, aboutOf(refs), refs, 'instruction', task),
  });

  /** A command by id, planned against the workspace as it is, and run. */
  const runCmd = useCallback(
    (id: string, args: Record<string, unknown>) => {
      const p = commandById(id)?.plan(ctx, args as never);
      if (!p) return;
      if ('error' in p) return setNote({ summary: p.error });
      void runPlan(p);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctx]
  );

  /** While a change is being inspected, moving its variable moves the preview (worked out again), not the model. */
  const previewEdit = useCallback(
    (ops: unknown[]) => {
      const e = emphasis;
      if (!e?.preview) return;
      const set = (ops as { op?: string; name?: string; value?: unknown }[]).find((x) => x.op === 'var.set' && typeof x.name === 'string' && x.name in (e.preview ?? {}) && typeof x.value === 'number');
      if (!set || !e.target) return;
      const p = commandById('impact')!.plan(ctx, { refs: [e.target], target: e.target, how: 'set', amount: set.value as number });
      if ('error' in p) return;
      const next = p.ui?.find((u) => u.do === 'emphasis');
      if (next && next.do === 'emphasis') setEmphasis(next.e);
      setNote({ summary: p.label });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [emphasis, ctx]
  );

  /** Run a plan, asking first when it says to; say what happened, with Undo. */
  const runPlan = useCallback(
    async (plan: Plan, by: 'person' | 'ai' = 'person', confirmed = false): Promise<boolean> => {
      // an earlier moment is looked at, not changed: changes wait for "Back to now" (or restoring it)
      if (replayRef.current?.state && (plan.rep?.length || plan.layout || plan.nodes?.length || plan.scenario)) {
        if (by === 'person') setNote({ summary: LOOKING_BACK });
        return false;
      }
      // the study's read-only version: the person's changes and explorations are not offered (the assistant's are)
      if (!flagsRef.current.interactive && by === 'person' && (plan.rep?.length || plan.layout || plan.nodes?.length || plan.scenario || plan.history || plan.ui?.some((u) => (u.do === 'emphasis' && u.e) || u.do === 'scenario' || u.do === 'replay' || u.do === 'across' || u.do === 'connect' || u.do === 'transform'))) {
        study.record({ kind: 'refused', ...(plan.command ? { command: plan.command } : {}) });
        setNote({ summary: READ_ONLY });
        return false;
      }
      if (by === 'person' && plan.command) study.record({ kind: plan.history?.undo !== undefined ? 'undo' : 'command', command: plan.command });
      // folding away by hand, through the Omnibox or the action bar: a tentative signal for this session
      if (by === 'person' && plan.command === 'fold-away') recordEvent(o.wsKey, { type: 'signal', kind: 'fold', ...(plan.result?.[0] ? { ref: plan.result[0] } : {}), at: Date.now() });
      const r = await engine.run(plan, { by, confirmed });
      if (r.confirm) {
        setNote({ summary: r.confirm, confirm: { yes: () => (setNote(null), void runPlan(plan, by, true)), no: () => setNote(null) } });
        return false;
      }
      if (!r.ok) {
        setNote({ summary: r.error ?? 'That could not be done.' });
        return false;
      }
      if (r.label && !plan.ask) setNote({ summary: r.label, undoable: !!r.recorded });
      if (plan.result?.length) touch(plan.result);
      return true;
    },
    [engine, touch]
  );

  // ── the person's other workspaces ──
  /** A workspace the person can open now, by its key: its name and address (none: not one of theirs to show). */
  const whereOf = useCallback(
    (key: string): { title: string; href: string } | null => {
      const id = key.slice(2);
      if (key.startsWith('c:')) {
        const c = conversations.get(id);
        return c ? { title: displayTitle(c.title), href: `/new-logos/c/${encodeURIComponent(id)}` } : null;
      }
      const n = nodes.find((x) => x.id === id && x.type === 'objective' && x.archived_at === null);
      return n ? { title: n.title, href: `/new-logos/w/${encodeURIComponent(id)}` } : null;
    },
    [conversations, nodes]
  );
  const readAcross = useCallback(
    async (ids: string[]): Promise<{ found: (Across & { where: string; href: string })[] } | { error: string }> => {
      const res = await fetch(`${ACROSS_URL}?key=${encodeURIComponent(o.wsKey)}${ids.length ? `&ids=${encodeURIComponent(ids.join(','))}` : ''}`, { cache: 'no-store' }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!j?.ok || !Array.isArray(j.found)) return { error: typeof j?.error === 'string' ? j.error : 'Your other workspaces could not be read.' };
      // only workspaces the person can open now (a deleted conversation's leftovers are never shown)
      const found = (j.found as Across[]).flatMap((a) => {
        const w = whereOf(a.key);
        return w ? [{ ...a, where: w.title, href: w.href }] : [];
      });
      return { found };
    },
    [o.wsKey, whereOf]
  );
  /** What the other workspaces have to do with these (or everything here), shown as what stands out, with words. */
  const showAcross = useCallback(
    async (refs: string[]) => {
      const ids = refs.filter((r) => r.startsWith('r:')).map((r) => r.slice(2));
      const r = await readAcross(ids);
      if ('error' in r) return setNote({ summary: r.error });
      if (!r.found.length) return setNote({ summary: ids.length ? 'Nothing in your other workspaces bears on this.' : 'Nothing in your other workspaces bears on this one.' });
      const tiers: Emphasis['tiers'] = {};
      const badges: Record<string, string> = {};
      for (const a of r.found) {
        const ref = repRef(a.here);
        if (!tiers[ref] || a.weight >= 3) tiers[ref] = a.weight >= 3 ? 'strong' : 'medium';
        badges[ref] ??= `${ACROSS_WORD[a.kind]}: ${a.where.slice(0, 28)}`;
      }
      const bears = r.found.filter((a) => a.weight >= 3).length;
      setFilter(null);
      setEmphasis({ kind: 'across', label: 'What your other workspaces have to do with this', tiers, badges, summary: '' });
      setNote({ summary: `${r.found.length} ${r.found.length === 1 ? 'thing' : 'things'} in your other workspaces${bears ? `, ${bears} bearing on whether this holds` : ''}: ${r.found[0].why} (in ‘${r.found[0].where}’).` });
    },
    [readAcross]
  );
  const showAcrossRef = useRef(showAcross);
  showAcrossRef.current = showAcross;

  // ── looking back: how the reasoning came to be ──
  const loadMoment = useCallback(
    async (entry: string) => {
      setReplay((r) => (r ? { ...r, at: entry, busy: true, error: null } : r));
      const res = await fetch(`${HISTORY_URL}?key=${encodeURIComponent(o.wsKey)}&entry=${encodeURIComponent(entry)}`, { cache: 'no-store' }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!j?.ok || !j.state) return setReplay((r) => (r && r.at === entry ? { ...r, busy: false, error: typeof j?.error === 'string' ? j.error : 'That moment could not be read.' } : r));
      const state = sanitizeRepresentation(j.state);
      setReplay((r) => (r && r.at === entry ? { ...r, state, busy: false, events: Array.isArray(j.events) ? (j.events as ReplayEvent[]) : r.events } : r));
    },
    [o.wsKey]
  );

  /** A logged moment restored, as a change of its own (undoable like any other). */
  const restoreMoment = useCallback(
    async (entry: string) => {
      const r = await R.restore(entry);
      if (!r.ok) return setNote({ summary: r.error ?? 'Not restored.' });
      setReplay(null);
      if (!r.entry) return setNote({ summary: 'That is how it is already.' });
      engine.record(r.entry.summary, r.entry.id, 'person');
      setNote({ summary: r.entry.summary, undoable: true });
    },
    [R, engine]
  );

  /** A scenario that starts from an earlier moment (the original untouched). */
  const exploreMoment = useCallback(
    async (entry: string) => {
      const ev = replayRef.current?.events?.find((e) => e.id === entry);
      const name = `As it was at ${ev ? clockOf(ev.at) : 'an earlier moment'}`;
      const r = await R.scenarioAction({ action: 'create', name, from: entry });
      if (!r.ok) return setNote({ summary: r.error ?? 'That could not be done.' });
      setReplay(null);
      if (r.entry) engine.record(r.entry.summary, r.entry.id, 'person');
      if (r.id) R.setActive(r.id);
      setNote({ summary: `Exploring ‘${name}’: the original is untouched`, undoable: !!r.entry });
    },
    [R, engine]
  );

  /** Open the look back (at a moment, when one is named), or restore the version before the latest change. */
  const openReplay = useCallback(
    async (when?: number, restore?: boolean) => {
      setEmphasis(null);
      setFilter(null);
      setInspect(null);
      if (!restore) setReplay({ events: null, at: null, state: null, comparing: false, busy: true });
      const res = await fetch(`${HISTORY_URL}?key=${encodeURIComponent(o.wsKey)}`, { cache: 'no-store' }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      const events: ReplayEvent[] = Array.isArray(j?.events) ? j.events : [];
      if (restore) {
        // the original as it was before its latest change (what happened inside scenarios left aside)
        const own = events.filter((e) => !e.scenario);
        if (!j?.ok) return setNote({ summary: typeof j?.error === 'string' ? j.error : 'The history could not be read.' });
        if (own.length < 2) return setNote({ summary: 'There is no earlier version to restore.' });
        return void restoreMoment(own[own.length - 2].id);
      }
      if (!j?.ok) return setReplay((r) => (r ? { ...r, events: [], busy: false, error: typeof j?.error === 'string' ? j.error : 'The history could not be read.' } : r));
      const first = when !== undefined ? (eventAt(events, when) ?? events[0]) : events[events.length - 1];
      setReplay((r) => (r ? { ...r, events, at: first?.id ?? null, busy: false } : r));
      if (first) void loadMoment(first.id);
    },
    [o.wsKey, loadMoment, restoreMoment]
  );
  const openReplayRef = useRef(openReplay);
  openReplayRef.current = openReplay;

  /** What was typed in the Smart Omnibox: a command here, or something for the intelligence layer. */
  const submit = useCallback(
    (text: string, mentions: Mention[]) => {
      const m = mentions.map((x) => ({ label: x.label, ref: x.kind === 'source' ? `s:${x.id}` : x.kind === 'component' ? `r:${x.id}` : x.kind === 'group' ? `g:${x.id}` : `n:${x.id}` }));
      const pointed = pointing ? [{ label: pointing.label, ref: pointing.ref }] : [];
      const c: WorkspaceCtx = { ...ctx, mentions: [...m, ...pointed], ...(pointing && !sel.length ? { selection: [pointing.ref] } : {}) };
      const r = interpret(text, c);
      setPointing(null);
      if (r.kind === 'plan') {
        // a new conversation is kept first (its first message is these words), then the change is made in it
        if (!o.enabled && o.begin && (r.plan.rep?.length || r.plan.scenario || r.plan.layout)) {
          const plan = r.plan;
          void o.begin(text).then((made) => {
            if (!made) return;
            // the message is taken in only with the change made in answer to it (the server refuses it alone)
            void runPlan(typeof made === 'string' && plan.rep?.length ? { ...plan, rep: [{ op: 'turn', message: made } as never, ...plan.rep] } : plan);
          });
          return;
        }
        return void runPlan(r.plan);
      }
      if (r.kind === 'unclear') {
        const cands = (r.candidates ?? []).map((ref) => ({ ref, label: catalogue(c).find((t) => t.ref === ref)?.label ?? ref }));
        return setNote({ summary: cands.length ? `${r.why} Which one?` : r.why, ...(cands.length ? { candidates: cands } : {}) });
      }
      const refs = [...new Set([...m.map((x) => x.ref), ...pointed.map((p) => p.ref)])];
      // the assistant works on how things are now
      if (replayRef.current) setReplay(null);
      o.think(text, pointing ? pointing.about : aboutOf(refs.length ? refs : sel), refs.length ? refs : sel, r.kind);
    },
    [ctx, pointing, sel, runPlan, aboutOf, o]
  );

  /** The assistant's commands: planned by the same rules, run as its changes (undoable), destructive ones asked first. */
  const runFromModel = useCallback(
    async (commands: unknown[]) => {
      // what the turn itself made is placed first, so the commands can name it
      await new Promise((r) => window.setTimeout(r, 300));
      for (const c of commands.slice(0, 12)) {
        const p = planFromModel(c, ctxRef.current);
        if ('error' in p) continue;
        await runPlan(p, 'ai');
        await new Promise((r) => window.setTimeout(r, 0));
      }
    },
    [runPlan]
  );

  const act = useCallback(
    (a: Act) => {
      if (a.kind === 'view') return void runPlan({ label: `Showed ${catalogue(ctx).find((t) => t.ref === a.ref)?.label ?? 'it'} ${a.view.label.toLowerCase()}`, rep: [{ op: 'view', id: a.ref.slice(2), as: a.view.as, ...(a.view.x ? { x: a.view.x } : {}), ...(a.view.y ? { y: a.view.y } : {}) }], result: [a.ref] });
      if (a.kind === 'ask') return o.think(a.text, aboutOf(a.refs), a.refs, 'instruction');
      if (a.kind === 'make') return;
      const cmd = commandById(a.id);
      if (!cmd) return;
      const p = cmd.plan(ctx, { refs: sel, target: sel[0], ...(a.args ?? {}) });
      if ('error' in p) return setNote({ summary: p.error });
      void runPlan(p);
    },
    [ctx, sel, runPlan, aboutOf, o]
  );

  const makeAt = useCallback(
    (kind: string, at?: { x: number; y: number }, text = '') => {
      const needsWords = ['thought', 'text', 'question', 'unknown', 'hypothesis', 'observation', 'caveat'].includes(kind);
      const p = commandById('create')!.plan(ctx, { kind, text: text || (needsWords ? (kind === 'question' ? 'A question' : kind === 'thought' ? 'A thought' : 'Something to say') : ''), ...(at ? { at } : {}) });
      if ('error' in p) return setNote({ summary: p.error });
      void runPlan(p).then((ok) => ok && p.result?.[0] && needsWords && setInspect({ ref: p.result[0] }));
    },
    [ctx, runPlan]
  );

  // ── shortcuts: the same commands from the keyboard ──
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const run = (id: string, args: Record<string, unknown> = {}) => {
        const cmd = commandById(id);
        if (!cmd) return;
        e.preventDefault();
        const p = cmd.plan(ctx, { refs: sel, target: sel[0], ...args });
        if ('error' in p) return setNote({ summary: p.error });
        void runPlan(p);
      };
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) return run('undo');
      if ((mod && e.key.toLowerCase() === 'z' && e.shiftKey) || (mod && e.key.toLowerCase() === 'y')) return run('redo');
      if (mod && e.key.toLowerCase() === 'g' && !e.shiftKey && sel.length) return run('group');
      if (mod && e.key.toLowerCase() === 'g' && e.shiftKey && sel.some((r) => r.startsWith('g:'))) return run('ungroup', { target: sel.find((r) => r.startsWith('g:')) });
      if (mod && e.key.toLowerCase() === 'd' && sel.some((r) => r.startsWith('r:'))) return run('duplicate');
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        return select(catalogue(ctx).map((x) => x.ref).filter((r) => L.layout.items[r] || r.startsWith('g:')));
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) return run('delete');
      if (e.key === 'Escape') {
        if (inkModeRef.current !== 'off') return setInkMode('off');
        if (replayRef.current) return; // the look back's own keys: Escape is "Back to now"
        if (emphasis) return setEmphasis(null);
        if (filter) return setFilter(null);
        if (sel.length) return setSel([]);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [ctx, sel, runPlan, select, filter, emphasis, L.layout.items]);

  // ── what to draw ──
  const hidden = useMemo(() => hiddenBy(L.layout), [L.layout]);
  const tileIds = useMemo(() => tiles(L.layout), [L.layout]);
  const freshOf = (id: string) => (Date.now() - R.fresh.at < 4000 ? (R.fresh.added.has(id) ? 'added' : R.fresh.revised.has(id) ? 'revised' : null) : null);
  /** classes saying which groups an object sits in, so a frame moves its members */
  const classOf = useCallback((ref: string) => groupsAround(L.layout, ref).map((g) => `in-${g}`).join(' '), [L.layout]);

  const objects: CanvasObject[] = useMemo(() => {
    const out: CanvasObject[] = [];
    const looking = !!replay?.state;
    for (const it of V.items) {
      const ref = repRef(it.id);
      if (hidden.has(ref)) continue;
      const tier = emphasis?.tiers[ref];
      out.push({
        ref,
        width: estimateSize(it).w,
        label: spokenOf(it),
        connectable: true,
        importance: importance.get(it.id) ?? 1,
        className: `is-rep is-rep-${it.kind} ${classOf(ref)}${it.kind === 'idea' && isDirection(V, it.id) ? ' is-direction' : ''}${it.kind === 'candidate' ? ` is-cand-${it.form} is-cand-${it.status}` : ''}${ripple?.order.has(it.id) ? ` is-ripple is-rd-${Math.min(8, ripple.order.get(it.id) ?? 0)}` : ''}${'prim' in it && model.scope.errors[it.prim.id] ? ' is-invalid' : ''}${tier ? ` is-em is-em-${tier}` : ''}${it.review ? ' has-review' : ''}${inTension.get(it.id) ? ' has-tension' : inTension.has(it.id) ? ' has-tension-kept' : ''}${diverged?.has(it.id) && !looking ? ' is-diverged' : ''}`,
        content: (
          <RepObject
            item={it}
            model={model}
            ghost={ghostModel}
            fresh={freshOf(it.id)}
            selected={sel.includes(ref)}
            badge={emphasis?.badges[ref]}
            tension={inTension.has(it.id) ? (inTension.get(it.id) ? 'open' : 'kept') : undefined}
            fromWords={it.review ? it.review.from.map((f) => itemById(V, f)?.text).filter((x): x is string => !!x) : undefined}
            run={(ops) => {
              if (looking) return setNote({ summary: LOOKING_BACK });
              if (!flags.interactive) return setNote({ summary: READ_ONLY });
              if (emphasis?.preview) return previewEdit(ops);
              // a variable moved: a tentative signal for this session (never a conclusion about the person)
              if (ops.some((x) => x.op === 'var.set')) recordEvent(o.wsKey, { type: 'signal', kind: 'vary', ref, at: Date.now() });
              R.modelEdit(ops, (entry) => engine.record(entry.summary, entry.id, 'person'));
            }}
            onAttend={(attention) => {
              recordEvent(o.wsKey, { type: 'signal', kind: attention === 'visible' ? 'open' : 'fold', ref, at: Date.now() });
              void runPlan({ label: attention === 'visible' ? (it.alloc?.attention === 'concealed' ? 'Showing the answer' : `Opened ‘${it.text.slice(0, 40) || 'it'}’`) : 'Folded away', command: attention === 'visible' ? 'open-up' : 'fold-away', rep: [{ op: 'attend', id: it.id, attention }], result: [ref] });
            }}
            onSource={openSource}
            sourceName={sourceName}
          />
        ),
      });
    }
    for (const gid of tileIds) {
      const ref = `g:${gid}`;
      const g = L.layout.groups?.[gid];
      const members = membersOf(L.layout, gid).filter((r) => r.startsWith('r:'));
      const kinds = members.map((r) => itemById(V, r.slice(2))?.kind ?? '').filter(Boolean);
      const what = contentsInWords(kinds, words);
      out.push({
        ref,
        width: 240,
        label: `Group${g?.name ? ` ${g.name}` : ''}, collapsed: ${what}`,
        className: `is-group-tile ${classOf(ref)}`,
        content: (
          <div className="nl-gtile" data-drag>
            <div className="nl-gtile-name">{g?.name || 'A group'}</div>
            <div className="nl-gtile-what">{what || 'Empty'}</div>
            <button type="button" className="nl-linkish" onClick={() => void runPlan(commandById('expand')!.plan(ctx, { target: ref }) as Plan)}>
              Expand
            </button>
          </div>
        ),
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [V, replay?.state, diverged, R.fresh, model, sel, hidden, tileIds, L.layout, classOf, sourceName, openSource, emphasis, importance, inTension, ripple, ghostModel]);

  /** the layout with each collapsed group's tile where its members are */
  const shownLayout: CanvasLayout = useMemo(() => {
    // looking back: what has since gone is shown where it would have gone (for now only, nothing saved)
    const gone = replay?.state ? replay.state.items.filter((i) => !L.layout.items[repRef(i.id)]).map((i) => i.id) : [];
    if (!tileIds.length && !gone.length) return L.layout;
    const items = { ...L.layout.items };
    if (gone.length) {
      const placed = placeRep(L.layout, replay!.state!, gone, [], sizeOf, { x: 0, y: 0 });
      for (const id of gone) if (placed.items[repRef(id)]) items[repRef(id)] = placed.items[repRef(id)];
    }
    for (const gid of tileIds) {
      const members = membersOf(L.layout, gid);
      const xs = members.map((r) => L.layout.items[r]).filter(Boolean);
      if (xs.length) items[`g:${gid}`] = { x: Math.min(...xs.map((p) => p.x)), y: Math.min(...xs.map((p) => p.y)) };
    }
    return { ...L.layout, items };
  }, [L.layout, tileIds, replay?.state, sizeOf]);
  const tilePlaces = useMemo(() => Object.fromEntries(Object.entries(shownLayout.items).filter(([r]) => r.startsWith('g:'))), [shownLayout]);

  const frames: CanvasFrame[] = useMemo(
    () =>
      framesOf(L.layout).flatMap((gid): CanvasFrame[] => {
        const box = groupBounds(L.layout, gid, sizeOf);
        const g = L.layout.groups?.[gid];
        return box ? [{ id: gid, box, label: g?.name || `${membersOf(L.layout, gid).length} together`, depth: groupsAround(L.layout, membersOf(L.layout, gid, false)[0] ?? '').length, selected: sel.includes(`g:${gid}`) }] : [];
      }),
    [L.layout, sizeOf, sel]
  );

  /** an object hidden in a collapsed group is drawn as that group's tile (connections too) */
  const shownRef = useCallback((ref: string) => (hidden.has(ref) ? `g:${hidden.get(ref)}` : ref), [hidden]);
  const lines: CanvasLine[] = useMemo(() => {
    const out: CanvasLine[] = [];
    const seen = new Set<string>();
    const selected = new Set(sel);
    // in a creative collection the columns already say what belongs to what: a candidate in its direction's column, and
    // a direction beneath what it serves, need no line (drawn again when either end is selected, or once moved away)
    const at = (id: string) => L.layout.items[repRef(id)];
    const impliedByColumn = (r: (typeof V.relations)[number]) => {
      if (r.kind !== 'part_of' || selected.has(repRef(r.from)) || selected.has(repRef(r.to))) return false;
      const a = at(r.from), b = at(r.to);
      if (!a || !b) return false;
      const fromKind = itemById(V, r.from)?.kind;
      if (fromKind === 'candidate' && itemById(V, r.to)?.kind === 'idea') return Math.abs(a.x - b.x) < 24 && a.y > b.y;
      if (fromKind === 'idea' && isDirection(V, r.from)) return a.y > b.y;
      return false;
    };
    for (const r of V.relations) {
      const from = shownRef(repRef(r.from)), to = shownRef(repRef(r.to));
      if (from === to || seen.has(`${from}>${to}`)) continue;
      if (impliedByColumn(r)) continue;
      seen.add(`${from}>${to}`);
      const onPath = emphasis?.path?.includes(r.id) || (emphasis && emphasis.kind !== 'trace' && emphasis.tiers[repRef(r.from)] && emphasis.tiers[repRef(r.to)]);
      const minor = (importance.get(r.from) ?? 1) < 2 || (importance.get(r.to) ?? 1) < 2;
      out.push({ id: `rel-${r.id}`, from, to, label: r.label || REL_WORD[r.kind], style: r.status === 'established' ? 'solid' : 'dashed', quiet: !onPath, minor, className: `${r.kind === 'contradicts' ? (r.kept ? 'is-tension-kept' : 'is-tension') : ''}${onPath ? ' is-em-path' : ''}`.trim() || undefined });
    }
    // computational links (what a variable drives, what an equation defines), drawn only for the selection
    const selIds = new Set(sel.filter((x) => x.startsWith('r:')).map((x) => x.slice(2)));
    if (selIds.size)
      for (const l of linksOf(model.comp)) {
        if (!selIds.has(l.from) && !selIds.has(l.to)) continue;
        const from = shownRef(repRef(l.from)), to = shownRef(repRef(l.to));
        if (from !== to) out.push({ id: `calc-${l.from}-${l.to}`, from, to, label: l.via ? `${l.via}` : 'computes', style: 'dotted', quiet: true });
      }
    // the path a change just took, traced briefly
    if (ripple) for (const e of ripple.edges) {
      const from = shownRef(repRef(e.from)), to = shownRef(repRef(e.to));
      if (from !== to) out.push({ id: `flow-${e.from}-${e.to}`, from, to, label: '', style: 'dotted', quiet: true, className: `is-flow is-rd-${Math.min(8, e.at)}` });
    }
    return out;
  }, [V, shownRef, sel, model.comp, emphasis, importance, ripple, L.layout.items]);

  const faded = useMemo(() => {
    if (!emphasis) return undefined;
    const keep = new Set(Object.keys(emphasis.tiers));
    for (const r of [...keep]) for (const g of groupsAround(L.layout, r)) keep.add(`g:${g}`);
    const all = [...Object.keys(L.layout.items), ...tileIds.map((g) => `g:${g}`)];
    return new Set(all.filter((r) => !keep.has(r)));
  }, [emphasis, L.layout, tileIds]);
  const dimmed = useMemo(() => {
    if (!filter) return undefined;
    const keep = new Set(filter.refs);
    // a group shown when something in it is
    for (const r of filter.refs) for (const g of groupsAround(L.layout, r)) keep.add(`g:${g}`);
    const all = [...Object.keys(L.layout.items), ...tileIds.map((g) => `g:${g}`)];
    return new Set(all.filter((r) => !keep.has(r)));
  }, [filter, L.layout, tileIds]);

  const canvasProps = {
    selection: sel,
    onSelectMany: (refs: string[], how: 'toggle' | 'add' | 'replace') => select(refs, how),
    onMoveMany: (refs: string[], dx: number, dy: number) => {
      if (replayRef.current?.state) return dx || dy ? setNote({ summary: LOOKING_BACK }) : undefined;
      if (!flagsRef.current.interactive) return dx || dy ? setNote({ summary: READ_ONLY }) : undefined;
      const p = movePatch(L.current(), refs, dx, dy);
      if (p) void engine.run({ label: `Moved ${refs.length} things`, layout: p, result: refs });
    },
    frames,
    onFrameMove: (gid: string, dx: number, dy: number) => {
      const p = movePatch(L.current(), [`g:${gid}`], dx, dy);
      if (p) void engine.run({ label: 'Moved the group', layout: p, result: [`g:${gid}`] });
    },
    onFrameSelect: (gid: string) => select([`g:${gid}`]),
    // dropping one thing on another: the operation that joins them, if any (the registry says which), previewed
    dropFor: (ref: string, target: string) => {
      if (!ref.startsWith('r:') || !target.startsWith('r:') || !flagsRef.current.interactive || replayRef.current?.state) return null;
      const a = itemById(V, ref.slice(2)), b = itemById(V, target.slice(2));
      return a && b ? dropFor(a, b)?.label ?? null : null;
    },
    onDropOn: (ref: string, target: string) => {
      const a = itemById(V, ref.slice(2)), b = itemById(V, target.slice(2));
      const d = a && b ? dropFor(a, b) : null;
      if (!d) return;
      // a candidate dropped on a direction: moved into it (as plain a move as any other, and undone like one)
      if (d.op === 'move-to-direction') {
        const p = commandById('generate')?.plan({ ...ctx, selection: [ref] }, { act: 'regroup', refs: [ref], into: target } as never);
        if (!p) return;
        if ('error' in p) return setNote({ summary: p.error });
        return void runPlan(p as Plan);
      }
      // ideas are combined (and candidates blended) only when the person says so: the drop offers it, beside the one
      // it was brought to
      if (d.op === 'combine-ideas' || d.op === 'blend-candidates') {
        const el = document.querySelector(`[data-ref="${CSS.escape(target)}"]`)?.getBoundingClientRect();
        // centred under the idea it was brought to, kept on the screen (a phone's edge included)
        const half = Math.min(150, window.innerWidth / 2 - 8);
        const x = Math.min(window.innerWidth - half, Math.max(half, el ? el.left + el.width / 2 : window.innerWidth / 2));
        const y = Math.min(window.innerHeight - 64, el ? el.bottom + 8 : window.innerHeight / 2);
        return setCombineOffer({ refs: [target, ref], x: Math.round(x), y: Math.round(y), op: d.op, label: d.op === 'blend-candidates' ? 'Blend these' : 'Combine these ideas' });
      }
      const args: Record<string, unknown> = d.op === 'overlay' ? { refs: [target, ref], into: target } : d.op === 'connect' ? { from: ref, to: target, kind: 'supports', direct: true } : d.op === 'link' ? { refs: [target, ref] } : { refs: [ref, target] };
      const p = commandById(d.op)?.plan({ ...ctx, selection: [target, ref] }, args as never);
      if (!p) return;
      if ('error' in p) return setNote({ summary: p.error });
      void runPlan(p as Plan);
    },
    // a double-click: the expanded state (what it is, where it is used, what it rests on, what can be done)
    onExpand: (ref: string) => {
      if (!ref.startsWith('r:')) return;
      setSel([ref]);
      setInspect({ ref });
    },
    onContext: (ref: string | null, screen: { x: number; y: number }, at: { x: number; y: number }) => {
      if (ref && !sel.includes(ref)) setSel([ref]);
      if (!ref) setSel([]);
      setMenu({ screen, at });
    },
    dimmed,
    faded,
    ink: L.layout.ink,
    inkMode,
    onInkMode: setInkMode,
    onInk: (patch: { add?: Stroke[]; remove?: string[] }) => {
      if (replayRef.current?.state) return setNote({ summary: LOOKING_BACK });
      void runPlan({ label: patch.add ? 'Drew on the canvas' : `Rubbed out ${patch.remove?.length === 1 ? 'a mark' : `${patch.remove?.length} marks`}`, layout: { ink: patch } } as Plan);
    },
  };

  /** a single object moved by dragging: through the engine (so undo reaches it); a tile moves its whole group */
  const onMove = useCallback(
    (ref: string, x: number, y: number) => {
      const was = L.current().items[ref];
      // an earlier moment is not moved about (a click is not a move)
      if (replayRef.current?.state) return was && (was.x !== x || was.y !== y) ? setNote({ summary: LOOKING_BACK }) : undefined;
      if (!flagsRef.current.interactive) return was && (was.x !== x || was.y !== y) ? setNote({ summary: READ_ONLY }) : undefined;
      if (ref.startsWith('g:')) {
        const at = shownLayout.items[ref];
        const p = at ? movePatch(L.current(), [ref], x - at.x, y - at.y) : null;
        if (p) void engine.run({ label: 'Moved the group', layout: p, result: [ref] });
        return;
      }
      if (!was || (was.x === x && was.y === y)) return;
      void engine.run({ label: 'Moved it', layout: { items: { [ref]: { x, y } } }, result: [ref] });
    },
    [L, shownLayout, engine]
  );

  const mentionables: Mention[] = useMemo(
    () => [
      ...R.rep.items.map((it) => ({ kind: 'component' as const, id: it.id, label: (it.text || KIND_WORD[it.kind]).slice(0, 80), hint: it.kind === 'variable' && it.prim.type === 'control' ? `Variable ${it.prim.data.variable}` : KIND_WORD[it.kind] })),
      ...Object.entries(L.layout.groups ?? {}).map(([gid, g]) => ({ kind: 'group' as const, id: gid, label: g.name || 'A group', hint: 'Group' })),
    ],
    [R.rep.items, L.layout.groups]
  );
  const slash = useMemo(() => {
    const s = selInfo(ctx);
    return SLASH.filter((x) => !x.available || x.available(ctx, s)).map((x) => ({ name: x.name, hint: x.hint, now: ['undo', 'group', 'connect', 'transform', 'source'].includes(x.name) }));
  }, [ctx]);

  const primary = sel.length === 1 ? sel[0] : null;
  // the expanded state is asked for (a double-click, "inspect", "expand this"); a selection alone stays light
  const inspected = inspect?.ref ?? null;
  const selItem = inspected?.startsWith('r:') ? itemById(V, inspected.slice(2)) : undefined;
  const anchor = inspected && typeof document !== 'undefined' ? document.querySelector<HTMLElement>(`[data-ref="${CSS.escape(inspected)}"]`) : null;

  // what the other workspaces have to do with the component inspected (read when it is opened; null while reading)
  const [elsewhere, setElsewhere] = useState<{ id: string; v: number; found: (Across & { where: string; href: string })[] | null } | null>(null);
  const selId = selItem?.id ?? null;
  useEffect(() => {
    if (!selId || replay || !R.loaded) return;
    let live = true;
    setElsewhere((e) => (e && e.id === selId && e.v === R.version ? e : { id: selId, v: R.version, found: null }));
    const t = window.setTimeout(() => {
      void readAcross([selId]).then((r) => live && setElsewhere({ id: selId, v: R.version, found: 'error' in r ? [] : r.found }));
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId, R.version, !!replay, R.loaded]);
  const elsewhereRows = useMemo(() => {
    if (!selItem || !elsewhere || elsewhere.id !== selItem.id) return undefined;
    if (!elsewhere.found) return null;
    const it = selItem;
    return elsewhere.found.map((a) => {
      const actions: { label: string; run: () => void }[] = [];
      const to = a.there ? { key: a.key, id: a.there.id, text: a.there.text, at: Date.now() } : null;
      if (a.kind === 'same-assumption' && to) actions.push({ label: 'Keep in step', run: () => void runPlan({ label: `Kept ‘${it.text.slice(0, 40)}’ in step with ‘${a.where}’`, rep: [{ op: 'link', id: it.id, to }], result: [repRef(it.id)] }) });
      if (a.kind === 'changed-there' && to) actions.push({ label: 'Take the change', run: () => void runPlan({ label: `Took the wording from ‘${a.where}’`, rep: [{ op: 'update', id: it.id, set: { text: to.text } }, { op: 'link', id: it.id, to }], result: [repRef(it.id)] }) });
      if ((a.kind === 'linked' || a.kind === 'changed-there' || a.kind === 'gone-there') && it.linked) actions.push({ label: 'Stop keeping in step', run: () => void runPlan({ label: 'No longer kept in step', rep: [{ op: 'unlink', id: it.id }], result: [repRef(it.id)] }) });
      if (a.kind === 'different-value' && typeof a.there?.value === 'number' && it.kind === 'variable') {
        const value = a.there.value;
        actions.push({ label: `Use ${value}`, run: () => runCmd('set', { target: repRef(it.id), value }) });
      }
      return { why: a.why, where: a.where, href: a.href, weight: a.weight, actions };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selItem, elsewhere]);

  // backlinks: everything that points at an item — connections, the model computing from it, nodes kept from it,
  // other workspaces holding it
  const backlinksOf = useCallback(
    (it: RepItem) => {
      const out: { label: string; ref?: string; href?: string }[] = [];
      for (const r of V.relations) if (r.to === it.id || r.from === it.id) {
        const other = itemById(V, r.to === it.id ? r.from : r.to);
        if (other) out.push({ label: `${other.text || KIND_WORD[other.kind]} — ${r.to === it.id ? `${REL_WORD[r.kind]} it` : `it ${REL_WORD[r.kind]} this`}`, ref: repRef(other.id) });
      }
      for (const l of linksOf(model.comp)) if (l.from === it.id) {
        const other = itemById(V, l.to);
        if (other) out.push({ label: `${other.text || KIND_WORD[other.kind]} — computed from it${l.via ? ` (${l.via})` : ''}`, ref: repRef(other.id) });
      }
      for (const m of V.items) if (m.kind === 'metric' && m.expr && it.kind === 'variable' && it.prim.type === 'control' && new RegExp(`(^|[^A-Za-z0-9_])${it.prim.data.variable}([^A-Za-z0-9_]|$)`).test(m.expr)) out.push({ label: `${m.text} — measured from it`, ref: repRef(m.id) });
      if (it.kept) {
        const n = nodeById(it.kept);
        if (n) {
          out.push({ label: `Kept in the workspace as ${n.type === 'knowledge' ? 'knowledge' : n.type}: ${n.title}`, href: `/new-logos/n/${encodeURIComponent(n.id)}` });
          const parent = n.parent_id ? nodeById(n.parent_id) : undefined;
          if (parent) out.push({ label: `Shown in the workspace ‘${parent.title}’`, href: `/new-logos/w/${encodeURIComponent(parent.id)}` });
          for (const rel of relations.filter((x) => x.to_id === n.id || x.from_id === n.id)) {
            const other = nodeById(rel.to_id === n.id ? rel.from_id : rel.to_id);
            if (other) out.push({ label: `${other.type === 'decision' ? 'A decision relies on it' : 'Connected'}: ${other.title}`, href: `/new-logos/n/${encodeURIComponent(other.id)}` });
          }
        }
      }
      return out;
    },
    [V, model.comp, nodeById, relations]
  );

  const offerCombine = () => {
    const o2 = combineOffer;
    setCombineOffer(null);
    if (!o2) return;
    const p = commandById(o2.op)?.plan({ ...ctx, selection: o2.refs }, { refs: o2.refs } as never);
    if (!p) return;
    if ('error' in p) return setNote({ summary: p.error });
    void runPlan(p as Plan);
  };
  const overlays: ReactNode = (
    <>
      <ActionBar ctx={ctx} onAct={act} hidden={!!menu || !!connecting || !!focusItem || !!replay || !flags.interactive || !!combineOffer} />
      {combineOffer ? (
        <div className="nl-offer nl-cv-ui" style={{ left: combineOffer.x, top: combineOffer.y }} role="group" aria-label={`${combineOffer.label}?`}>
          <button type="button" className="nl-offer-go" onClick={offerCombine} autoFocus>
            {combineOffer.label}
          </button>
          <button type="button" className="nl-linkish" onClick={() => setCombineOffer(null)}>
            Not now
          </button>
        </div>
      ) : null}
      {steering ? (
        <Steer
          prefs={R.rep.allocation?.creative}
          view={prefsOf(R.rep)}
          at={steering}
          onPole={(id, value) => {
            const d = R.rep.allocation?.creative?.dims.find((x) => x.id === id);
            void runPlan({ label: d ? (value > 0.6 ? `Leaning ${d.high.toLowerCase()}` : value < 0.4 ? `Leaning ${d.low.toLowerCase()}` : `Neither ${d.low.toLowerCase()} nor ${d.high.toLowerCase()}`) : 'Steered', command: 'generate', rep: [{ op: 'allocate', set: { creative: { at: { [id]: value } } } }] });
          }}
          onUnsay={(p) => void runPlan({ label: `Took back “${p}”`, command: 'generate', rep: [{ op: 'allocate', set: { creative: { unsay: [p] } } }] })}
          onUnavoid={(p) => void runPlan({ label: `No longer avoiding “${p}”`, command: 'generate', rep: [{ op: 'allocate', set: { creative: { unavoid: [p] } } }] })}
          onDisregard={() => void runPlan({ label: 'What was inferred from your choices is set aside', command: 'generate', rep: [{ op: 'allocate', set: { creative: { reset: 'inferred' } } }] })}
          onGenerate={() => {
            setSteering(null);
            const p = commandById('generate')?.plan(ctx, { act: 'more' } as never);
            if (!p) return;
            if ('error' in p) return setNote({ summary: p.error });
            void runPlan(p as Plan);
          }}
          onClose={() => setSteering(null)}
        />
      ) : null}
      {inkMode !== 'off' ? (
        <div className="nl-ink-chip nl-cv-ui" role="toolbar" aria-label="Drawing on the canvas">
          <button type="button" className={`nl-linkish${inkMode === 'pen' ? ' is-on' : ''}`} aria-pressed={inkMode === 'pen'} onClick={() => setInkMode('pen')}>
            Pen
          </button>
          <button type="button" className={`nl-linkish${inkMode === 'erase' ? ' is-on' : ''}`} aria-pressed={inkMode === 'erase'} onClick={() => setInkMode('erase')}>
            Eraser
          </button>
          {L.layout.ink?.length ? (
            <button type="button" className="nl-linkish" onClick={() => void runPlan({ label: 'Cleared the ink', layout: { ink: { remove: (L.layout.ink ?? []).map((s) => s.id) } } } as Plan)}>
              Clear ink
            </button>
          ) : null}
          <button type="button" className="nl-btn is-small" onClick={() => setInkMode('off')}>
            Done
          </button>
        </div>
      ) : null}
      {ghostModel ? (
        <div className="nl-ghost-chip nl-cv-ui" role="status">
          <span className="nl-ghost-swatch" aria-hidden="true" />
          Drawn faintly: {ghostModel.label}
          <button type="button" className="nl-linkish" onClick={() => setGhost(null)}>
            Hide
          </button>
        </div>
      ) : null}
      {menu ? <ContextMenu ctx={ctx} screen={menu.screen} onAct={act} onMake={(k) => makeAt(k, menu.at)} onClose={() => setMenu(null)} /> : null}
      {connecting ? (
        <RepConnectChooser
          screen={connecting.screen}
          onClose={() => setConnecting(null)}
          onPick={(kind, status) => {
            const c = connecting;
            setConnecting(null);
            const p = commandById('connect')!.plan(ctx, { from: c.from, to: c.to, kind, status, direct: true });
            if ('error' in p) return setNote({ summary: p.error });
            void runPlan(p);
          }}
        />
      ) : null}
      {selItem && !focusItem && !menu && !o.drawerOpen ? (
        <RepInspector
          item={selItem}
          rep={V}
          anchor={anchor}
          busy={o.busy}
          backlinks={backlinksOf(selItem)}
          openBacklinks={inspect?.section === 'backlinks'}
          section={inspect?.section}
          tensions={tensions}
          elsewhere={replay ? undefined : elsewhereRows}
          onTrace={(id) => runCmd('trace', { target: repRef(id) })}
          onImpact={(id) => runCmd('impact', { refs: [repRef(id)], target: repRef(id) })}
          onReviewed={(id) => runCmd('reviewed', { refs: [repRef(id)] })}
          onAssess={(id) => runCmd('assess', { refs: [repRef(id)] })}
          onTension={(t, action) => {
            const r = V.relations.find((x) => x.id === t.relId);
            if (!r) return;
            void runPlan(
              action === 'reject'
                ? { label: 'Rejected the suggested tension: it will not be suggested again', rep: [{ op: 'reject', from: r.from, to: r.to, kind: 'contradicts' }], result: [repRef(selItem.id)] }
                : { label: action === 'keep' ? 'Kept the tension open' : 'No longer keeping the tension open', rep: [{ op: 'tension', from: r.from, to: r.to, keep: action === 'keep' }], result: [repRef(selItem.id)] }
            );
          }}
          onClose={() => (setSel([]), setInspect(null))}
          change={(ops, summary) => void runPlan({ label: summary ?? 'Changed', rep: ops, result: [repRef(selItem.id)] })}
          onSelect={(id) => (select([repRef(id)]), o.setFocus({ ref: repRef(id), nonce: Date.now(), ifHidden: true }))}
          onAskAbout={(it) => (setPointing({ ref: repRef(it.id), label: (it.text || KIND_WORD[it.kind]).slice(0, 60), about: aboutOf([repRef(it.id)]) as About }), setSel([]))}
          onAnswer={(it, answer) => {
            void runPlan({ label: `Answered ‘${it.text.slice(0, 40)}’`, rep: [{ op: 'answer', id: it.id, answer }], result: [repRef(it.id)] }).then(() => o.think(answer, aboutOf([repRef(it.id)]), [repRef(it.id)], 'question'));
            setSel([]);
          }}
          onKeep={(it, as) => void keepItem(it, as)}
          onFocus={(it) => setFocusItem(it.id)}
          onSource={openSource}
          sourceName={sourceName}
          onNavigate={(href) => router.push(href)}
        />
      ) : null}
      {focusItem && itemById(V, focusItem) ? (
        <RepFocus
          it={itemById(V, focusItem) as RepItem}
          rep={V}
          model={model}
          run={(ops) => R.modelEdit(ops, (entry) => engine.record(entry.summary, entry.id, 'person'))}
          onClose={() => setFocusItem(null)}
          onSelect={(id) => setFocusItem(id)}
          onSource={openSource}
          sourceName={sourceName}
        />
      ) : null}
      {replay ? (
        <ReplayStrip
          events={replay.events}
          at={replay.at}
          scenarioName={(id) => R.scenarios.find((x) => x.id === id)?.name ?? null}
          comparing={replay.comparing}
          busy={replay.busy}
          error={replay.error}
          onPick={(id) => void loadMoment(id)}
          onNow={() => setReplay(null)}
          onCompare={() => setReplay((r) => (r ? { ...r, comparing: !r.comparing } : r))}
          onRestore={() => replay.at && void restoreMoment(replay.at)}
          onExplore={() => replay.at && void exploreMoment(replay.at)}
        />
      ) : null}
      <div className="nl-cv-status">
      {!replay ? (
        <VersionChip
          scenarios={R.scenarios}
          active={R.active}
          diverged={diverged?.size ?? 0}
          onSwitch={(id) => (setEmphasis(null), R.setActive(id))}
          onCompare={() => runCmd('compare-scenarios', {})}
          onBring={() => runCmd('merge-scenario', { refs: [] })}
          onDiscard={() => runCmd('discard-scenario', {})}
          onReplay={() => void openReplay()}
        />
      ) : null}
      {emphasis ? (
        <div className={`nl-rfilter nl-rem is-${emphasis.kind} nl-cv-ui`} role="status">
          <span>{emphasis.label}</span>
          {emphasis.commit ? (
            <button
              type="button"
              className="nl-linkish"
              onClick={() => {
                const c = emphasis.commit!;
                const p = commandById(c.command)?.plan(ctx, c.args as never);
                if (!p || 'error' in p) return setNote({ summary: p && 'error' in p ? p.error : 'That could not be done.' });
                void runPlan(p).then((ok) => ok && setEmphasis(null));
              }}
            >
              Make this change
            </button>
          ) : null}
          <button type="button" className="nl-linkish" onClick={() => (replay?.comparing ? setReplay((r) => (r ? { ...r, comparing: false } : r)) : setEmphasis(null))}>
            {emphasis.commit ? 'Leave it as it is' : replay?.comparing ? 'Stop comparing' : 'Show everything'}
          </button>
        </div>
      ) : filter ? (
        <div className="nl-rfilter nl-cv-ui" role="status">
          <span>Showing {filter.label ? `what relates to ${filter.label}` : 'a part'}</span>
          <button type="button" className="nl-linkish" onClick={() => setFilter(null)}>
            Show everything
          </button>
        </div>
      ) : null}
      </div>
      {o.working ? <Working text={o.working.text} onStop={o.working.stop} /> : note ? <ChangeNote note={note} onUndo={() => void engine.undo(1).then((r) => setNote({ summary: r.ok ? r.label ?? 'Undone.' : r.error ?? '' }))} onAsk={(t) => submit(t, [])} onHistory={o.openHistory} onClose={() => setNote(null)} onPick={(ref) => (select([ref]), o.setFocus({ ref, nonce: Date.now() }), setNote(null))} /> : null}
    </>
  );

  keepRef.current = keepItem;
  /** Keep a component in the workspace as a node: the canonical object other workspaces can show (synchronised). */
  async function keepItem(it: RepItem, as: 'knowledge' | 'question' | 'decision', opts: { place?: boolean } = {}) {
    const title = (it.text || KIND_WORD[it.kind]).slice(0, 200);
    const content =
      as === 'knowledge'
        ? { body: [it.kind === 'hypothesis' ? `A possibility, not established: ${it.text}` : it.text, it.detail].filter(Boolean).join('\n\n'), kind: it.kind === 'observation' ? 'observation' : it.kind === 'hypothesis' ? 'understanding' : 'finding' }
        : as === 'decision'
          ? { rationale: it.detail ?? '' }
          : undefined;
    const r = await createNode({ type: as, title, parentId: o.container ?? null, provenance: { origin: it.by === 'person' ? 'human' : 'ai', ...(o.wsKey.startsWith('c:') ? { conversationId: o.wsKey.slice(2) } : {}), ...(it.turn ? { messageId: it.turn } : {}) }, ...(content ? { content } : {}) });
    if (!r.ok || !r.node) return setNote({ summary: r.error ?? 'Not kept.' });
    const at = opts.place === false ? undefined : L.current().items[repRef(it.id)];
    // one change: the node, the component's link to it, and its place; undoing it archives the node (never deletes)
    const ok = await runPlan({
      label: opts.place === false ? `Kept ‘${title.slice(0, 40)}’ for later, in Saved` : `Kept ‘${title.slice(0, 40)}’ in the workspace`,
      rep: [{ op: 'keep', id: it.id, node: r.node.id }],
      nodes: [{ do: 'adopt', id: r.node.id }],
      ...(at ? { layout: { items: { [`n:${r.node.id}`]: { x: at.x + sizeOf(repRef(it.id)).w + 40, y: at.y } } } } : {}),
      result: [repRef(it.id)],
    });
    if (!ok) await nodeAction(r.node.id, 'archive');
  }

  // ── the navigation dock: this workspace's outline (read from what is here, never stored), acted on through the
  //    same engine as everything else, so each change is checked, saved and undone like any other ──
  const outline = useMemo(
    () =>
      outlineOf({
        title: o.title ?? '',
        layout: L.layout,
        rep: R.rep,
        nodes: nodes.filter((n) => !!L.layout.items[`n:${n.id}`]).map((n) => ({ id: n.id, type: n.type, title: n.title })),
        sources: sources.filter((x) => !!L.layout.items[`s:${x.id}`]).map((x) => ({ id: x.id, name: x.name })),
      }),
    [o.title, L.layout, R.rep, nodes, sources]
  );
  const outlineAct = useRef<(a: OutlineAction) => void>(() => {});
  outlineAct.current = (a: OutlineAction) => {
    const c = ctxRef.current;
    const run = (id: string, args: Args, selection: string[]) => {
      const cmd = commandById(id);
      if (!cmd) return;
      const p = cmd.plan({ ...c, selection }, args);
      if ('error' in p) return setNote({ summary: p.error });
      void runPlan(p);
    };
    switch (a.do) {
      case 'locate':
        if (!a.ref.startsWith('@')) select([a.ref]);
        return o.setFocus({ ref: a.refs?.[0] ?? a.ref, ...(a.refs?.length ? { refs: a.refs } : {}), nonce: Date.now() });
      case 'select':
        return select([a.ref]);
      case 'rename':
        return run('rename', { target: a.ref, name: a.name }, [a.ref]);
      case 'regroup': {
        // a group named by its id (a drop on its entry) or by its ref
        const into = a.into ? (a.into.startsWith('g:') ? a.into : `g:${a.into}`) : null;
        return run('regroup', { refs: a.refs, ...(into ? { into } : {}) }, a.refs);
      }
      case 'pin':
        return run('lock', { target: a.ref }, [a.ref]);
      case 'unpin':
        return run('lock', { target: a.ref, unlock: true }, [a.ref]);
      case 'collapse':
      case 'expand':
        return run(a.do, { target: a.ref }, [a.ref]);
      case 'ungroup':
        return run('ungroup', { target: a.ref }, [a.ref]);
      case 'inspect':
        setSel([a.ref]);
        return setInspect({ ref: a.ref });
      case 'remove':
        return run('delete', { refs: [a.ref] }, [a.ref]);
      case 'explore': {
        const refs = a.near ? [a.near] : [];
        return o.think(`Go deeper into ${a.concept}`, aboutOf(refs), refs, 'instruction', { adjust: { move: 'explore', target: refs, concept: a.concept } });
      }
    }
  };
  const makeRef = useRef(makeAt);
  makeRef.current = makeAt;
  const stableAct = useCallback((a: OutlineAction) => outlineAct.current(a), []);
  const stableMake = useCallback((kind: string) => {
    const v = L.layout.view ?? { x: window.innerWidth / 2, y: window.innerHeight / 2, k: 1 };
    makeRef.current(kind, { x: Math.round((window.innerWidth / 2 - v.x) / v.k), y: Math.round((window.innerHeight / 2 - 48 - v.y) / v.k) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L.layout.view]);
  const layoutRef = useRef(L.layout);
  layoutRef.current = L.layout;
  const groupOf = useCallback((ref: string) => {
    const l = layoutRef.current;
    if (ref.startsWith('g:')) return l.groups?.[ref.slice(2)]?.parent ? `g:${l.groups[ref.slice(2)].parent}` : null;
    const g = l.items[ref]?.group;
    return g ? `g:${g}` : null;
  }, []);
  // a link straight to a component (?focus=r:<id>, from a search across workspaces): selected and brought into view, once
  const focusedFromLink = useRef(false);
  useEffect(() => {
    if (focusedFromLink.current || !R.loaded || !L.loaded) return;
    const want = new URLSearchParams(window.location.search).get('focus');
    if (!want || !/^r:[a-z0-9_]{1,60}$/i.test(want)) return void (focusedFromLink.current = true);
    if (!R.rep.items.some((i) => `r:${i.id}` === want)) return;
    focusedFromLink.current = true;
    select([want]);
    window.setTimeout(() => o.setFocus({ ref: want, nonce: Date.now() }), 120);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [R.loaded, L.loaded, R.rep.items]);
  const setDockCanvas = dock?.setCanvas;
  useEffect(() => {
    if (!setDockCanvas || !o.enabled) return;
    setDockCanvas({ key: o.wsKey, title: o.title ?? '', outline, selection: sel, groupOf, act: stableAct, make: stableMake });
  }, [setDockCanvas, o.enabled, o.wsKey, o.title, outline, sel, groupOf, stableAct, stableMake]);
  useEffect(() => () => setDockCanvas?.(null), [setDockCanvas]);

  return {
    R,
    engine,
    ctx,
    sel,
    select,
    primary,
    objects,
    shownLayout,
    tilePlaces,
    lines,
    hidden,
    classOf,
    canvasProps,
    onMove,
    submit,
    runPlan,
    runFromModel,
    mentionables,
    slash,
    pointing: pointing ? { label: pointing.label } : null,
    context: sel.length
      ? {
          count: sel.length,
          names: sel.map((r) => catalogue(ctx).find((t) => t.ref === r)?.label ?? r).slice(0, 12),
          label: sel.length === 1 ? (catalogue(ctx).find((t) => t.ref === sel[0])?.label ?? 'one thing').slice(0, 40) : `${sel.length} things`,
          onClear: () => setSel([]),
        }
      : null,
    emphasis,
    /** looking back at how the reasoning came to be */
    replay: () => void openReplay(),
    looking: !!replay,
    unpoint: () => setPointing(null),
    overlays,
    setNote,
    makeAt,
    sizeOf,
    nearRef,
    commands: COMMANDS,
  };
}
