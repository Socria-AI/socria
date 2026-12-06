// lib/new-logos/engine/math-commands.ts — QUANTITATIVE REASONING THROUGH THE OPERATION ENGINE.
//
// Every capability of the computation engine (lib/new-logos/math/*) and every living model (lib/new-logos/models/*)
// as a command, planned deterministically and run like any other change: undoable, logged, the same whether it was
// typed in plain English, chosen from a menu, or asked for by the assistant. Each plan writes ordinary components —
// equations, variables, measures, plots, statements — so what it makes is live afterwards: moving a variable updates
// the plot without asking anyone. Results say whether they are exact or numerical; what is unsupported is said to be,
// never approximated silently.
//
// Pure: no I/O.

import { groupPatch, newGroupId, type LayoutPatch } from '../groups';
import { formatNumber, referencesOf, tryParse, type Ast } from '../expr';
import { freshId, itemById, type RepItem } from '../representation';
import type { Primitive } from '../primitives';
import type { RepOp } from '../representation-ops';
import { repRef } from '../rep-layout';
import * as S from '../math/symbolic';
import * as C from '../math/calculus';
import * as U from '../math/units';
import * as LA from '../math/linalg';
import * as ST from '../math/stats';
import { checkSteps } from '../math/verify';
import * as M from '../models/templates';
import { valuesIn } from '../models/algorithms';
import { formulaFor } from '../models/formulas';
import type { WorkspaceCtx } from './resolve';

type Args = Record<string, unknown> & { refs?: string[] };
type Plan = { label: string; rep?: RepOp[]; result?: string[]; ui?: unknown[]; command?: string; layout?: { items: Record<string, { x: number; y: number }>; groups?: LayoutPatch['groups'] } };

/** Where a model's parts go, around the middle of the view: its plot (or diagram) in the centre, the inputs to its
 *  left, the definitions to its right, the measures in a row beneath, what it assumes below them. One glance shows
 *  the whole model; nothing already on the canvas moves. */
function arrange(ctx: WorkspaceCtx, ops: RepOp[]): { items: Record<string, { x: number; y: number }> } {
  const v = ctx.layout.view;
  const cx = v ? Math.round((640 - v.x) / v.k) : 0, cy = v ? Math.round((300 - v.y) / v.k) : 0;
  const kinds = new Map<string, string[]>();
  const tall = new Map<string, number>();
  for (const o of ops) if (o.op === 'add') {
    const it = (o as unknown as { item: { id: string; kind: string; prim?: { type: string; data?: { series?: unknown[] } } } }).item;
    // a plot's height grows with its legend (two to a row); anything else in the centre takes a plot's usual room
    if (it.prim?.type === 'plot') tall.set(it.id, 300 + Math.ceil((it.prim.data?.series?.length ?? 1) / 2) * 28);
    const group = ['plot', 'diagram'].includes(it.kind) ? 'centre' : it.kind === 'variable' ? 'inputs' : it.kind === 'equation' ? 'defs' : it.kind === 'metric' ? 'measures' : it.kind === 'matrix' || it.kind === 'sequence' ? 'centre' : 'notes';
    (kinds.get(group) ?? kinds.set(group, []).get(group)!).push(it.id);
  }
  const items: Record<string, { x: number; y: number }> = {};
  const centre = kinds.get('centre') ?? [];
  const PW = 540, PH = 380;
  let y = cy;
  centre.forEach((id) => {
    items[`r:${id}`] = { x: cx, y };
    y += (tall.get(id) ?? PH) + 28;
  });
  const bottom = centre.length ? y : cy + PH + 28;
  (kinds.get('inputs') ?? []).forEach((id, k) => (items[`r:${id}`] = { x: cx - 340, y: cy + k * 118 }));
  (kinds.get('defs') ?? []).forEach((id, k) => (items[`r:${id}`] = { x: cx + PW + 36, y: cy + k * 96 }));
  // measures two to a row under the plot, so they stay clear of the definitions column beside it
  (kinds.get('measures') ?? []).forEach((id, k) => (items[`r:${id}`] = { x: cx + (k % 2) * 240, y: bottom + Math.floor(k / 2) * 110 }));
  const mRows = Math.ceil((kinds.get('measures') ?? []).length / 2);
  (kinds.get('notes') ?? []).forEach((id, k) => (items[`r:${id}`] = { x: cx + (k % 2) * 380, y: bottom + mRows * 110 + 20 + Math.floor(k / 2) * 110 }));
  // beside what is already on the canvas, never over it: the whole block moves right of anything it would cover
  const block = Object.values(items);
  if (block.length) {
    const minX = Math.min(...block.map((p) => p.x)), maxX = Math.max(...block.map((p) => p.x)) + 420;
    const minY = Math.min(...block.map((p) => p.y)), maxY = Math.max(...block.map((p) => p.y)) + 160;
    let right = -Infinity;
    for (const [ref, at] of Object.entries(ctx.layout.items)) {
      if (!at || items[ref]) continue;
      const sz = ctx.sizeOf(ref);
      const overlaps = at.x < maxX && at.x + sz.w > minX && at.y < maxY && at.y + sz.h > minY;
      if (overlaps) right = Math.max(right, at.x + sz.w);
    }
    if (right > -Infinity) {
      const dx = Math.round(right + 160 - minX);
      for (const k of Object.keys(items)) items[k] = { x: items[k].x + dx, y: items[k].y };
    }
  }
  return { items };
}
/** Where an evolving model's new parts go: each under its own kind's column, beside the parts already there (new
 *  controls under the controls, new relationships under the relationships, new measures after the measures), never on
 *  top of them; a part with no column of its own yet is arranged as a fresh model's would be. */
function arrangeBeside(ctx: WorkspaceCtx, ops: RepOp[], have: readonly string[]): { items: Record<string, { x: number; y: number }> } {
  const classOf = (kind: string) => (['plot', 'diagram', 'matrix', 'sequence'].includes(kind) ? 'centre' : kind === 'variable' ? 'inputs' : kind === 'equation' ? 'defs' : kind === 'metric' ? 'measures' : 'notes');
  const tall = (item: Record<string, unknown>) => ((item.alloc as { attention?: string } | undefined)?.attention ? 40 : item.kind === 'variable' ? 92 : item.kind === 'equation' ? 120 : item.kind === 'metric' ? 84 : 110);
  const cols = new Map<string, { x: number; bottom: number }>();
  for (const id of have) {
    const ref = repRef(id);
    const at = ctx.layout.items[ref];
    const it = itemById(ctx.rep, id);
    if (!at || !it) continue;
    const c = classOf(it.kind);
    const col = cols.get(c);
    cols.set(c, { x: col ? Math.min(col.x, at.x) : at.x, bottom: Math.max(col?.bottom ?? -Infinity, at.y + ctx.sizeOf(ref).h) });
  }
  const items: Record<string, { x: number; y: number }> = {};
  const rest: RepOp[] = [];
  for (const o of ops) {
    if (o.op !== 'add') continue;
    const item = (o as { item: Record<string, unknown> }).item;
    const col = cols.get(classOf(String(item.kind)));
    if (!col) {
      rest.push(o);
      continue;
    }
    items[repRef(String(item.id))] = { x: col.x, y: col.bottom + 16 };
    col.bottom += 16 + tall(item);
  }
  if (rest.length) Object.assign(items, arrange({ ...ctx, layout: { ...ctx.layout, items: { ...ctx.layout.items, ...Object.fromEntries(Object.entries(items).map(([r, p]) => [r, { ...p }])) } } } as WorkspaceCtx, rest).items);
  return { items };
}

/** The model's parts the allocation folded away, kept together in one collapsed tile ("Details"): a new tile for a new
 *  model with three or more of them, or the tile the model's earlier parts are already in. */
function foldedTile(ctx: WorkspaceCtx, items: Record<string, { x: number; y: number }>, ops: RepOp[], have: readonly string[]): LayoutPatch | null {
  const folded = ops.filter((o) => o.op === 'add' && !!((o as { item: Record<string, unknown> }).item.alloc as { attention?: string } | undefined)?.attention).map((o) => repRef(String((o as { item: Record<string, unknown> }).item.id)));
  if (!folded.length) return null;
  const existing = have.map((id) => ctx.layout.items[repRef(id)]?.group).find((g): g is string => !!g && ctx.layout.groups?.[g]?.name === 'Details');
  if (existing) return { items: Object.fromEntries(folded.map((r) => [r, { ...(items[r] ?? {}), group: existing }])) };
  if (folded.length < 3) return null;
  const merged = { ...ctx.layout, items: { ...ctx.layout.items, ...Object.fromEntries(Object.entries(items).map(([r, p]) => [r, { ...p }])) } } as typeof ctx.layout;
  return groupPatch(merged, folded, { gid: newGroupId(new Set(Object.keys(ctx.layout.groups ?? {}))), name: 'Details', collapsed: true });
}

type Def = { id: string; title: string; hint: string; needs: 'none'; available: (ctx: WorkspaceCtx, sel: { items: RepItem[] }) => boolean; plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } };
const err = (error: string) => ({ error });
/** A model component's primitive, if it has one. */
const primOf = (it: RepItem | undefined): Primitive | null => (it && 'prim' in it ? (it as { prim: Primitive }).prim : null);

// ── reading what the person means ───────────────────────────────────

/** Mathematics as people type it, into the expression language: ² → ^2, √ → sqrt, e^x → exp(x), ln, "x squared". */
export function tidyMath(src: string): string {
  return src
    .trim()
    .replace(/[“”"]/g, '')
    .replace(/\s+(?:please|for me)$/i, '')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([A-Za-z0-9.]+)/g, 'sqrt($1)')
    .replace(/\bsquared\b/gi, '^2')
    .replace(/\bcubed\b/gi, '^3')
    .replace(/\bsquare root of\s+([A-Za-z0-9.()+\-*/^]+)/gi, 'sqrt($1)')
    .replace(/\be\s*\^\s*\(([^()]+)\)/g, 'exp($1)')
    .replace(/\be\s*\^\s*(-?[A-Za-z0-9.]+)/g, 'exp($1)')
    .replace(/\bln\s+([A-Za-z0-9]+)/g, 'ln($1)')
    .replace(/\b(sin|cos|tan)\s+([A-Za-z0-9]+)/g, '$1($2)')
    .replace(/^(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, '');
}

function readExpr(src: string): { e: S.E; ast: Ast } | { error: string } {
  const t = tidyMath(src);
  const r = tryParse(t);
  if (!r.ast) return err(`“${src}” is not something this can read as mathematics: ${r.error}`);
  try {
    return { e: S.fromAst(r.ast), ast: r.ast };
  } catch (e) {
    return err(e instanceof Error ? e.message : 'That cannot be worked with here.');
  }
}

/** An equation as typed: "x^2 - 5x + 6 = 0" (or an expression, meaning "= 0"). */
function readEquation(src: string): { lhs: S.E; rhs: S.E; text: string } | { error: string } {
  const t = tidyMath(src);
  const parts = t.split(/(?<![<>!=])=(?!=)/);
  if (parts.length > 2) return err('One equals sign, please.');
  const l = readExpr(parts[0]);
  if ('error' in l) return l;
  const r = parts.length === 2 ? readExpr(parts[1]) : { e: S.ZERO, ast: { t: 'num', v: 0 } as Ast };
  if ('error' in r) return r;
  return { lhs: l.e, rhs: r.e, text: t };
}

/** The variable an expression is in: x if it has one, else its only name, else t, else the first. */
function mainVar(e: S.E, values: Record<string, number>, prefer?: string): string {
  const names = [...S.symbols(e)].filter((n) => !(n in values));
  if (prefer && names.includes(prefer)) return prefer;
  for (const n of ['x', 't', 'n']) if (names.includes(n)) return n;
  return names[0] ?? 'x';
}

/** What is selected, as an expression: an equation's right-hand side (and its name), or a plot's first function. */
function selectedExpr(ctx: WorkspaceCtx): { expr: string; name?: string; id: string } | null {
  for (const ref of ctx.selection) {
    if (!ref.startsWith('r:')) continue;
    const it = itemById(ctx.rep, ref.slice(2));
    if (!it) continue;
    if (it.kind === 'equation' && it.prim.type === 'equation') return { expr: it.prim.data.expr, ...(it.prim.data.name ? { name: it.prim.data.name } : {}), id: it.id };
    if (it.kind === 'plot' && it.prim.type === 'plot') {
      const s = it.prim.data.series.find((x) => x.kind === 'fn');
      if (s && s.kind === 'fn') return { expr: s.expr, id: it.id };
    }
  }
  return null;
}
function exprArg(ctx: WorkspaceCtx, a: Args): { e: S.E; ast: Ast; text: string; name?: string } | { error: string } {
  const raw = String(a.expr ?? '').trim();
  if (raw && !/^(?:this|it|that|the function|this function|the equation|this equation|the selected one)$/i.test(raw)) {
    const r = readExpr(raw);
    return 'error' in r ? r : { ...r, text: tidyMath(raw) };
  }
  const s = selectedExpr(ctx);
  if (!s) return err('Which function? Write it, or select an equation or a graph first.');
  const r = readExpr(s.expr);
  return 'error' in r ? r : { ...r, text: s.expr, ...(s.name ? { name: s.name } : {}) };
}

const taken = (ctx: WorkspaceCtx) => new Set(ctx.rep.items.map((i) => i.id));
const namesTaken = (ctx: WorkspaceCtx) => new Set([...ctx.rep.variables.map((v) => v.name), ...ctx.rep.items.flatMap((i) => (i.kind === 'equation' && i.prim.type === 'equation' && i.prim.data.name ? [i.prim.data.name] : []))]);
const freshName = (ctx: WorkspaceCtx, base: string) => {
  const t = namesTaken(ctx);
  if (!t.has(base)) return base;
  for (let k = 2; k < 100; k++) if (!t.has(`${base}${k}`)) return `${base}${k}`;
  return `${base}x`;
};
const values = (ctx: WorkspaceCtx) => Object.fromEntries(ctx.rep.variables.map((v) => [v.name, v.value]));
const txt = (e: S.E) => S.show(e).replace(/\*/g, '·').replace(/ \/ /g, '/');

function addItem(ctx: WorkspaceCtx, used: Set<string>, kind: Parameters<typeof freshId>[0], wanted: string, item: Record<string, unknown>): { op: RepOp; id: string } {
  const id = freshId(kind, wanted, used);
  used.add(id);
  return { op: { op: 'add', item: { id, kind, ...item } } as RepOp, id };
}
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : d);
const bound = (v: unknown): C.Bound | null => {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^(?:inf|infinity|∞|\+∞|\+inf)$/.test(s)) return 'inf';
  if (/^(?:-inf|-infinity|−∞|-∞)$/.test(s)) return '-inf';
  const r = readExpr(s);
  if ('error' in r) return null;
  return S.symbols(r.e).size ? null : r.e;
};
const boundValue = (b: C.Bound) => (b === 'inf' ? Infinity : b === '-inf' ? -Infinity : typeof b === 'number' ? b : S.value(b));

/** A list of numbers, given as numbers or written out ("5, 3, 8, 1"). */
const listOf = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : valuesIn(String(v ?? '')));
/** dy/dx = f(x, y) (or dy/dt, read with t as the horizontal variable), checked before a model is made of it. */
function odeFrom(a: Args, mctx: M.ModelCtx): M.BuiltModel | { error: string } {
  const raw = tidyMath(String(a.f ?? a.expr ?? '')).replace(/^\s*(?:dy\s*\/\s*d[xt]|y')\s*=\s*/i, '');
  const usesT = /\bt\b/.test(raw) || a.var === 't';
  const f = usesT ? raw.replace(/\bt\b/g, 'x') : raw;
  const r = tryParse(f);
  if (!f.trim() || !r.ast) return err('Write the equation as dy/dx = something in x and y, for example “dy/dx = x − y”.');
  const unknown = [...referencesOf(r.ast).names].filter((n) => !['x', 'y', 'e', 'pi', 'tau'].includes(n));
  if (unknown.length) return err(`dy/dx should use only x and y here (it also uses ${unknown.join(', ')}).`);
  return M.odeModel({ f, ...(a.x0 !== undefined ? { x0: num(a.x0, 0) } : {}), ...(a.y0 !== undefined ? { y0: num(a.y0, 1) } : {}), t: usesT }, mctx);
}

/** A market, as far as asked: built, or — when one is already on the canvas — extended in place (its values and the
 *  person's changes kept, its curves revised). */
function marketFrom(ctx: WorkspaceCtx, a: Args): M.BuiltModel {
  // taken further (a level asked for: demand shifting, a tax, its welfare cost) the market here evolves; asked for
  // again as a whole, a second market is built beside the first
  const evolving = a.level !== undefined || a.evolve === true;
  const have = new Set(evolving ? ctx.rep.items.map((i) => i.id).filter((id) => id in M.MARKET_IDS) : []);
  const fixed = new Map<string, string>();
  for (const it of ctx.rep.items) {
    if (!have.has(it.id)) continue;
    const tname = M.MARKET_IDS[it.id];
    if (!tname || !('prim' in it)) continue;
    const p = it.prim;
    const actual = p.type === 'control' ? p.data.variable : p.type === 'equation' ? p.data.name : '';
    if (actual) fixed.set(tname, actual);
  }
  const features: M.MarketFeature[] = [...(have.has('p_mktS') ? ['shift' as const] : []), ...(have.has('p_mktT') ? ['tax' as const] : []), ...(have.has('p_mktDWL') ? ['welfare' as const] : [])];
  const level = (M.MARKET_LEVELS as readonly string[]).includes(String(a.level)) ? (a.level as M.MarketLevel) : a.tax !== undefined ? 'tax' : 'basic';
  const own = new Set(fixed.values());
  const takenNames = new Set([...namesTaken(ctx)].filter((n) => !own.has(n)));
  return M.market(
    { level, features, have, ...(a.tax !== undefined ? { tax: num(a.tax, 0) } : {}), ...(a.on === 'buyers' ? { on: 'buyers' } : {}), ...(a.shift !== undefined && !have.has('p_mktS') ? { shift: num(a.shift, 20) } : {}) },
    { taken: takenNames, fixed }
  );
}

/** The kinds of a model's parts added folded to their names ("variable equation"): opened on inspection. */
function allocOf(raw: unknown): Record<string, 'inspect'> {
  const out: Record<string, 'inspect'> = {};
  for (const k of typeof raw === 'string' ? raw.split(/[\s,]+/) : []) if (/^(variable|equation|metric)$/.test(k)) out[k] = 'inspect';
  return out;
}

// ── the commands ─────────────────────────────────────────────────────

export function MATH_COMMANDS(): Def[] {
  return [
    {
      id: 'model-of',
      title: 'Build a living model',
      hint: 'A market, AD–AS, a projectile, a beam, a circuit, a ladder…',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const mctx = { taken: namesTaken(ctx) };
        const which = String(a.model ?? '');
        const built: M.BuiltModel | { error: string } =
          which === 'market' ? marketFrom(ctx, a)
          : which === 'adas' ? M.adas({ ...(a.shock === 'rate' || a.shock === 'spending' ? { shock: a.shock } : {}) }, mctx)
          : which === 'newton' ? M.newton({}, mctx)
          : which === 'projectile' ? M.projectile({ ...(a.v0 !== undefined ? { v0: num(a.v0, 20) } : {}), ...(a.angle !== undefined ? { angle: num(a.angle, 45) } : {}) }, mctx)
          : which === 'ladder' ? M.ladder({ reveal: a.reveal === true }, mctx)
          : which === 'beam' ? M.beam({ solve: a.solve === true }, mctx)
          : which === 'resistors' ? M.resistors({}, mctx)
          : which === 'logic' ? M.logic({ expr: String(a.expr ?? 'A and B') }, mctx)
          : which === 'linear-map' ? M.linearMap({}, mctx)
          : which === 'money' ? M.money({}, mctx)
          : which === 'reaction' ? M.reaction({ equation: String(a.equation ?? '') }, mctx)
          : which === 'sort' ? M.sortModel({ algorithm: (['bubble', 'insertion', 'selection'] as const).find((k) => k === a.algorithm) ?? 'bubble', values: listOf(a.values) }, mctx)
          : which === 'search' ? M.searchModel({ values: listOf(a.values), target: num(a.find, NaN) }, mctx)
          : which === 'binomial' ? M.binomialModel({ ...(a.n !== undefined ? { n: num(a.n, 10) } : {}), ...(a.p !== undefined ? { p: num(a.p, 0.5) } : {}) }, mctx)
          : which === 'normal' ? M.normalModel({ ...(a.mu !== undefined ? { mu: num(a.mu, 0) } : {}), ...(a.sigma !== undefined ? { sigma: num(a.sigma, 1) } : {}), ...(a.lo !== undefined ? { a: num(a.lo, -1) } : {}), ...(a.hi !== undefined ? { b: num(a.hi, 1) } : {}) }, mctx)
          : which === 'ode' ? odeFrom(a, mctx)
          : which === 'rc' ? M.rcModel({}, mctx)
          : which === 'depreciation' ? M.depreciationModel({}, mctx)
          : which === 'accounting' ? M.accountingModel({}, mctx)
          : which === 'circle' ? M.circleModel({ ...(a.r !== undefined ? { r: num(a.r, 2) } : {}) }, mctx)
          : which === 'solid' ? solidFrom(a, ctx, mctx)
          : which === 'formula' ? (() => {
              const f = formulaFor(String(a.expr ?? a.f ?? ''));
              return f ? M.formulaModel({ formula: f, ...(typeof a.var === 'string' ? { against: a.var } : {}) }, mctx) : err('There is no formula of that here yet.');
            })()
          : err('There is no model of that here yet.');
        if ('error' in built) return built;
        // where the allocation folds a kind of part away (controls, equations not asked for): added folded to its
        // name, opened on inspection — present, computed, and out of the way
        const fold = allocOf(a.fold);
        // the template's ids, made unique here so the plan knows what it made
        const used = taken(ctx);
        const remap = new Map<string, string>();
        const ops = built.ops.map((o) => {
          if (o.op !== 'add') return o;
          const item = (o as { item: Record<string, unknown> }).item;
          const id = freshId(item.kind as Parameters<typeof freshId>[0], String(item.id), used);
          used.add(id);
          remap.set(String(item.id), id);
          const attention = built.primary?.includes(String(item.id)) ? undefined : fold[String(item.kind)];
          return { ...o, item: { ...item, id, ...(attention ? { alloc: { attention, role: 'supporting' } } : {}) } } as RepOp;
        }).map((o) => (o.op === 'relate' ? ({ ...o, from: remap.get((o as { from: string }).from) ?? (o as { from: string }).from, to: remap.get((o as { to: string }).to) ?? (o as { to: string }).to } as RepOp) : o));
        const focus = remap.get(built.focus) ?? built.focus;
        // an evolving model's new parts go beside their own kind; folded parts sit together in one tile
        const have = (built.evolves ?? []).filter((id) => !!itemById(ctx.rep, id));
        const layoutItems = have.length ? arrangeBeside(ctx, ops, have).items : arrange(ctx, ops).items;
        const tile = foldedTile(ctx, layoutItems, ops, have);
        const items: Record<string, Record<string, unknown>> = Object.fromEntries(Object.entries(layoutItems).map(([r, p]) => [r, { ...p }]));
        for (const [r, v] of Object.entries(tile?.items ?? {})) items[r] = { ...(items[r] ?? {}), ...(v ?? {}) };
        const refs = ops.filter((o) => o.op === 'add').map((o) => repRef(String((o as { item: Record<string, unknown> }).item.id)));
        const focusRef = repRef(have.includes(built.focus) ? built.focus : focus);
        return { label: built.label, rep: ops, layout: { items, ...(tile?.groups ? { groups: tile.groups } : {}) } as Plan['layout'], result: [focusRef], ui: [{ do: 'focus', ref: focusRef, refs: refs.length ? refs : [focusRef], top: true }] };
      },
    },
    {
      id: 'graph',
      title: 'Graph a function',
      hint: 'Plot it on axes',
      needs: 'none',
      available: (_, s) => s.items.length === 1 && s.items[0].kind === 'equation',
      plan(ctx, a) {
        const sel = selectedExpr(ctx);
        const raw = String(a.expr ?? '').trim();
        const useSel = !raw || /^(?:this|it|that|this function|the function)$/i.test(raw);
        if (useSel && !sel) return err('Graph which function? Write it, or select an equation.');
        const fnExpr = useSel && sel ? (sel.name ? `${sel.name}(x)` : sel.expr) : tidyMath(raw);
        const check = readExpr(useSel && sel ? sel.expr : fnExpr);
        if ('error' in check) return check;
        const used = taken(ctx);
        const ops: RepOp[] = [];
        // names it uses that mean nothing here yet become sliders: "a x² + b" can be explored at once
        const free = [...S.symbols(check.e)].filter((n) => n !== 'x' && !(n in values(ctx)) && !namesTaken(ctx).has(n)).slice(0, 4);
        for (const n of free) ops.push(addItem(ctx, used, 'variable', n, { name: n, value: 1, min: -10, max: 10, step: 0.1, text: n }).op);
        const p = addItem(ctx, used, 'plot', 'graph', { text: useSel ? '' : `y = ${fnExpr}`, prim: { type: 'plot', data: { x: { min: -10, max: 10, label: 'x' }, y: { min: -10, max: 10, label: 'y', auto: true }, grid: true, series: [{ kind: 'fn', expr: fnExpr, label: '', style: 'solid' }] } } });
        ops.push(p.op);
        return { label: `Graphed y = ${fnExpr}${free.length ? `, with ${free.join(', ')} to adjust` : ''}`, rep: ops, result: [repRef(p.id)] };
      },
    },
    {
      id: 'differentiate',
      title: 'Differentiate',
      hint: 'The derivative, exactly, by the rules',
      needs: 'none',
      available: (_, s) => s.items.length === 1 && s.items[0].kind === 'equation',
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const x = mainVar(r.e, values(ctx), typeof a.by === 'string' ? a.by : undefined);
        let d: S.E;
        try {
          d = S.simplify(S.derivative(r.e, x));
          const combined = S.together(d);
          if (S.show(combined).length < S.show(d).length + 4) d = combined;
        } catch (e) {
          return err(e instanceof Error ? e.message : 'That derivative cannot be worked out here.');
        }
        const used = taken(ctx);
        const base = r.name ? `${r.name}p` : 'dfdx';
        const name = freshName(ctx, base);
        const eq = addItem(ctx, used, 'equation', name, { expr: `${name}(${x}) = ${S.show(d)}`, text: `The derivative of ${r.name ? `${r.name}` : r.text}` });
        const ops: RepOp[] = [eq.op];
        const result = [repRef(eq.id)];
        if (a.plot === true) {
          const fexpr = r.name ? `${r.name}(x)` : r.text;
          const p = addItem(ctx, used, 'plot', 'derivative', { text: 'The function and its derivative', prim: { type: 'plot', data: { x: { min: -10, max: 10, label: x }, y: { min: -10, max: 10, label: '', auto: true }, grid: true, series: [{ kind: 'fn', expr: x === 'x' ? fexpr : fexpr.replace(new RegExp(`\\b${x}\\b`, 'g'), 'x'), label: 'f', style: 'solid' }, { kind: 'fn', expr: `${name}(x)`, label: "f′", style: 'dashed' }] } } });
          ops.push(p.op);
          result.push(repRef(p.id));
        }
        return { label: `The derivative${r.name ? ` of ${r.name}` : ''}, exactly: ${txt(d)}${a.plot ? ', plotted with the function' : ''}`, rep: ops, result };
      },
    },
    {
      id: 'integrate',
      title: 'Integrate',
      hint: 'An antiderivative, or the area over an interval',
      needs: 'none',
      available: (_, s) => s.items.length === 1 && s.items[0].kind === 'equation',
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const x = mainVar(r.e, values(ctx));
        const used = taken(ctx);
        const lo = bound(a.lo), hi = bound(a.hi);
        if ((a.lo !== undefined && !lo) || (a.hi !== undefined && !hi)) return err('The interval’s ends need to be numbers (or ∞).');
        if (lo !== null && hi !== null) {
          const res = C.definiteIntegral(r.e, x, lo, hi);
          if (res.kind === 'unsupported') return err(res.note);
          if (res.kind === 'diverges') {
            const st = addItem(ctx, used, 'statement', 'integral', { role: 'answer', basis: 'derived', text: `∫ ${r.text} d${x} from ${a.lo} to ${a.hi} diverges.`, detail: res.note });
            return { label: res.note, rep: [st.op], result: [repRef(st.id)] };
          }
          const valueText = res.kind === 'exact' ? `${txt(res.value)}${S.symbols(res.value).size || res.value.k !== 'num' || !Number.isInteger(S.value(res.value)) ? ` ≈ ${formatNumber(S.value(res.value), 6)}` : ''}` : `≈ ${formatNumber(res.value, 6)}`;
          const how = res.kind === 'exact' ? 'exactly, by the Fundamental Theorem of Calculus' : res.note;
          const ops: RepOp[] = [];
          const st = addItem(ctx, used, 'statement', 'integral', { role: 'answer', basis: res.kind === 'exact' ? 'derived' : 'derived', text: `∫ from ${a.lo} to ${a.hi} of ${r.text} d${x} = ${valueText}`, detail: how });
          ops.push(st.op);
          const lv = boundValue(lo), hv = boundValue(hi);
          if (Number.isFinite(lv) && Number.isFinite(hv)) {
            const fx = x === 'x' ? r.text : r.text.replace(new RegExp(`\\b${x}\\b`, 'g'), 'x');
            const pad = Math.max(1, (hv - lv) * 0.3);
            const p = addItem(ctx, used, 'plot', 'area', { text: 'The area', prim: { type: 'plot', data: { x: { min: lv - pad, max: hv + pad, label: x }, y: { min: -10, max: 10, label: '', auto: true }, grid: true, series: [{ kind: 'fn', expr: fx, label: '', style: 'solid' }, { kind: 'area', top: fx, bottom: '0', from: String(lv), to: String(hv), label: 'Signed area' }] } } });
            ops.push(p.op);
          }
          return { label: `The integral ${valueText} (${res.kind === 'exact' ? 'exact' : 'numerical'})`, rep: ops, result: [repRef(st.id)] };
        }
        const F = C.integrate(r.e, x);
        if (!F) return err('No antiderivative found by the rules here (substitution and partial fractions are not yet among them). A definite integral can still be found numerically: give the interval.');
        const name = freshName(ctx, r.name ? r.name.toUpperCase() : 'F');
        const eq = addItem(ctx, used, 'equation', name, { expr: `${name}(${x}) = ${S.show(F)}`, text: `An antiderivative of ${r.text} (add any constant C)` });
        return { label: `An antiderivative, by the rules: ${txt(F)} + C`, rep: [eq.op], result: [repRef(eq.id)] };
      },
    },
    {
      id: 'solve',
      title: 'Solve',
      hint: 'Exactly where the rules allow, numerically otherwise',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const q = readEquation(String(a.equation ?? ''));
        if ('error' in q) return q;
        const x = typeof a.for === 'string' && a.for ? a.for : mainVar(S.sub(q.lhs, q.rhs), values(ctx));
        const s = S.solve(q.lhs, q.rhs, x);
        if (s.kind === 'unsupported') return err(s.note);
        const answer =
          s.kind === 'exact' ? (s.values.length ? s.values.map((v) => `${x} = ${txt(v)}`).join(' or ') : s.note ?? 'No real solutions.')
          : s.kind === 'approx' ? `${s.values.map((v) => `${x} ≈ ${formatNumber(v, 8)}`).join(' or ') || 'No real solutions'}`
          : s.note;
        const used = taken(ctx);
        const st = addItem(ctx, used, 'statement', 'solution', { role: 'answer', basis: 'derived', text: `${q.text.replace(/\*/g, '·')}: ${answer}`, detail: s.kind === 'exact' ? `Exact${s.note ? `. ${s.note}` : ''}` : s.note });
        return { label: answer + (s.kind === 'approx' ? ' (numerical)' : s.kind === 'exact' && s.values.length ? ' (exact)' : ''), rep: [st.op], result: [repRef(st.id)] };
      },
    },
    {
      id: 'rewrite',
      title: 'Simplify, expand or factor',
      hint: 'The same expression, rewritten',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const how = String(a.how ?? 'simplify');
        let out: S.E;
        try {
          out = how === 'expand' ? S.expand(r.e) : how === 'factor' ? factorOf(r.e, mainVar(r.e, values(ctx))) ?? S.simplify(r.e) : S.together(S.simplify(r.e));
        } catch (e) {
          return err(e instanceof Error ? e.message : 'That cannot be rewritten here.');
        }
        const same = S.sameExpr(r.e, out);
        if (same.same === false) return err('Rewriting changed its value: refused (this should not happen; nothing was changed).');
        const used = taken(ctx);
        const text = how === 'factor' && S.show(out) === S.show(S.simplify(r.e)) ? `${r.text} does not factor further over the rationals here.` : `${r.text} = ${txt(out)}`;
        const st = addItem(ctx, used, 'statement', how, { role: 'answer', basis: 'derived', text, detail: 'Checked equal to the original.' });
        return { label: text, rep: [st.op], result: [repRef(st.id)] };
      },
    },
    {
      id: 'limit',
      title: 'Limit',
      hint: 'As a variable approaches a value',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const x = typeof a.var === 'string' && a.var ? a.var : mainVar(r.e, values(ctx));
        const atRaw = String(a.at ?? '').trim().toLowerCase();
        const at: C.Approach = /^(?:inf|infinity|∞|\+∞)$/.test(atRaw) ? 'inf' : /^(?:-inf|-infinity|−∞|-∞)$/.test(atRaw) ? '-inf' : (() => { const b = bound(atRaw); return b && typeof b !== 'string' ? S.value(b as S.E) : NaN; })();
        if (typeof at === 'number' && !Number.isFinite(at)) return err('Approaching what value?');
        const side = a.side === 'left' || a.side === 'right' ? a.side : 'both';
        const L = C.limit(r.e, x, at, side);
        const atText = at === 'inf' ? '∞' : at === '-inf' ? '−∞' : String(at);
        const answer = L.kind === 'exact' ? `= ${txt(L.value)}` : L.kind === 'approx' ? `≈ ${formatNumber(L.value, 8)}` : L.kind === 'infinite' ? (L.sign > 0 ? '= ∞' : '= −∞') : 'does not exist';
        const how = L.kind === 'exact' ? (L.how === 'lhopital' ? L.note ?? "By L'Hôpital's rule." : 'By substitution (the function is continuous there).') : L.note;
        const used = taken(ctx);
        const st = addItem(ctx, used, 'statement', 'limit', { role: 'answer', basis: 'derived', text: `The limit of ${r.text} as ${x} → ${atText}${side === 'both' ? '' : ` from the ${side}`} ${answer}`, detail: how });
        return { label: `The limit ${answer}${L.kind === 'approx' ? ' (numerical)' : ''}: ${how}`, rep: [st.op], result: [repRef(st.id)] };
      },
    },
    {
      id: 'features',
      title: 'Roots, extrema, inflection points',
      hint: 'Where it crosses, turns and bends',
      needs: 'none',
      available: (_, s) => s.items.length === 1 && (s.items[0].kind === 'equation' || s.items[0].kind === 'plot'),
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const x = mainVar(r.e, values(ctx));
        const lo = num(a.lo, -10), hi = num(a.hi, 10);
        let an: C.Analysis;
        try {
          an = C.analyse(r.e, x, lo, hi, values(ctx));
        } catch (e) {
          return err(e instanceof Error ? e.message : 'That cannot be analysed here.');
        }
        const f = (v: number) => formatNumber(v, 5);
        const parts = [
          `roots ${an.roots.length ? an.roots.map(f).join(', ') : 'none'}`,
          ...an.critical.map((c) => `${c.kind === 'max' ? 'a maximum' : c.kind === 'min' ? 'a minimum' : 'a flat point'} at (${f(c.x)}, ${f(c.y)})`),
          ...an.inflections.map((p) => `an inflection point at (${f(p.x)}, ${f(p.y)})`),
        ];
        const used = taken(ctx);
        const fx = r.name ? `${r.name}(x)` : x === 'x' ? r.text : r.text.replace(new RegExp(`\\b${x}\\b`, 'g'), 'x');
        const series: Record<string, unknown>[] = [{ kind: 'fn', expr: fx, label: '', style: 'solid' }];
        for (const c of an.critical.slice(0, 4)) series.push({ kind: 'point', x: String(Number(c.x.toPrecision(10))), y: String(Number(c.y.toPrecision(10))), label: c.kind === 'max' ? 'max' : c.kind === 'min' ? 'min' : '' });
        for (const p of an.inflections.slice(0, 2)) series.push({ kind: 'point', x: String(Number(p.x.toPrecision(10))), y: String(Number(p.y.toPrecision(10))), label: 'inflection' });
        const st = addItem(ctx, used, 'statement', 'features', { role: 'answer', basis: 'derived', text: `${r.text} between ${lo} and ${hi}: ${parts.join('; ')}.`, detail: `From f′ = ${txt(an.derivative)} (roots found numerically within the interval; classified by the sign of f′ either side).` });
        const p = addItem(ctx, used, 'plot', 'features', { text: 'Where it turns', prim: { type: 'plot', data: { x: { min: lo, max: hi, label: x }, y: { min: -10, max: 10, label: '', auto: true }, grid: true, series } } });
        return { label: parts.join('; '), rep: [st.op, p.op], result: [repRef(st.id), repRef(p.id)] };
      },
    },
    {
      id: 'tangent',
      title: 'Tangent line',
      hint: 'At a point, with its slope',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const x = mainVar(r.e, values(ctx));
        const at = num(a.at, NaN);
        if (!Number.isFinite(at)) return err('At which x?');
        const t = C.tangent(r.e, x, at);
        if (!t) return err(`The function has no tangent at ${x} = ${at} (it is undefined or not differentiable there).`);
        const used = taken(ctx);
        const k = freshName(ctx, 'x0');
        const v = addItem(ctx, used, 'variable', k, { name: k, value: at, min: at - 10, max: at + 10, step: 0.05, text: 'Where the tangent touches' });
        const fx = x === 'x' ? r.text : r.text.replace(new RegExp(`\\b${x}\\b`, 'g'), 'x');
        // the tangent moves with the point: its slope is the derivative there, worked out live
        let d: S.E;
        try {
          d = S.simplify(S.derivative(S.substitute(r.e, x, S.sym('x')), 'x'));
        } catch {
          return err('That function has no derivative here.');
        }
        const dName = freshName(ctx, 'slope');
        const dEq = addItem(ctx, used, 'equation', dName, { expr: `${dName}(x) = ${S.show(d)}`, text: 'Its derivative (the slope of the tangent)' });
        const fName = freshName(ctx, 'g');
        const fEq = addItem(ctx, used, 'equation', fName, { expr: `${fName}(x) = ${fx}`, text: 'The function' });
        const p = addItem(ctx, used, 'plot', 'tangent', { text: 'The tangent line (drag the point)', prim: { type: 'plot', data: { x: { min: at - 6, max: at + 6, label: 'x' }, y: { min: -10, max: 10, label: '', auto: true }, grid: true, series: [{ kind: 'fn', expr: `${fName}(x)`, label: '', style: 'solid' }, { kind: 'fn', expr: `${dName}(${k}) * (x - ${k}) + ${fName}(${k})`, label: 'Tangent', style: 'dashed' }, { kind: 'point', x: k, y: `${fName}(${k})`, label: '' }] } } });
        const m = addItem(ctx, used, 'metric', 'slope', { text: 'Slope of the tangent', expr: `${dName}(${k})`, basis: 'derived' });
        return { label: `The tangent at ${x} = ${at}: y = ${txt(t.line)} (slope ${formatNumber(t.slope, 6)}); drag the point along the curve`, rep: [v.op, fEq.op, dEq.op, p.op, m.op], result: [repRef(p.id)] };
      },
    },
    {
      id: 'taylor',
      title: 'Taylor polynomials',
      hint: 'Approximations of rising degree',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const x = mainVar(r.e, values(ctx));
        const at = num(a.at, 0);
        const top = Math.max(4, Math.min(10, num(a.degree, 8)));
        const polys: string[] = [];
        try {
          for (let k = 0; k <= top; k++) polys.push(S.show(S.substitute(C.taylor(r.e, x, at, k).poly, x, S.sym('x'))));
        } catch (e) {
          return err(e instanceof Error ? e.message : 'That function has no Taylor polynomial here.');
        }
        const fx = x === 'x' ? r.text : r.text.replace(new RegExp(`\\b${x}\\b`, 'g'), 'x');
        const built = M.taylorExplorer({ f: fx, polys, a: at, label: r.text }, { taken: namesTaken(ctx) });
        return planFrom(ctx, built);
      },
    },
    {
      id: 'riemann',
      title: 'Riemann sum',
      hint: 'Rectangles under a curve',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const r = exprArg(ctx, a);
        if ('error' in r) return r;
        const x = mainVar(r.e, values(ctx));
        const lo = num(a.lo, 0), hi = num(a.hi, 1), n = Math.max(1, Math.min(40, Math.round(num(a.n, 8))));
        const rule = (['left', 'right', 'midpoint', 'trapezoid'].includes(String(a.rule)) ? a.rule : 'left') as C.RiemannRule;
        if (!(hi > lo)) return err('The interval needs its larger end second.');
        const rs = C.riemann(r.e, x, lo, hi, n, rule === 'trapezoid' ? 'left' : rule);
        const exactish = C.definiteIntegral(r.e, x, lo, hi);
        const fx = x === 'x' ? r.text : r.text.replace(new RegExp(`\\b${x}\\b`, 'g'), 'x');
        // the rectangles as one outline (a staircase), at most 40 of them
        const pts: { x: string; y: string }[] = [{ x: String(lo), y: '0' }];
        for (const pc of rs.pieces) pts.push({ x: String(pc.x0), y: String(Number(pc.h.toPrecision(10))) }, { x: String(pc.x1), y: String(Number(pc.h.toPrecision(10))) });
        pts.push({ x: String(hi), y: '0' });
        const used = taken(ctx);
        const p = addItem(ctx, used, 'plot', 'riemann', { text: `${n} ${rule} rectangles`, prim: { type: 'plot', data: { x: { min: lo - (hi - lo) * 0.2, max: hi + (hi - lo) * 0.2, label: x }, y: { min: -10, max: 10, label: '', auto: true }, grid: true, series: [{ kind: 'fn', expr: fx, label: '', style: 'solid' }, { kind: 'path', pts, closed: false, arrow: false, label: 'Rectangles', style: 'dashed' }] } } });
        const exactText = exactish.kind === 'exact' ? `${txt(exactish.value)} ≈ ${formatNumber(S.value(exactish.value), 6)}` : exactish.kind === 'approx' ? `≈ ${formatNumber(exactish.value, 6)}` : 'not found';
        const st = addItem(ctx, used, 'statement', 'riemann', { role: 'answer', basis: 'derived', text: `${n} ${rule} rectangles give ${formatNumber(rs.sum, 6)}; the integral is ${exactText}.`, detail: 'Ask for more rectangles to watch the sum close in on the integral.' });
        return { label: `${n} ${rule} rectangles: ${formatNumber(rs.sum, 6)} (the integral is ${exactText})`, rep: [p.op, st.op], result: [repRef(p.id)] };
      },
    },
    {
      id: 'convert',
      title: 'Convert units',
      hint: 'Between compatible units',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const v = num(a.value, NaN);
        if (!Number.isFinite(v)) return err('Convert what amount?');
        let out: number;
        try {
          out = U.convert(v, String(a.from ?? ''), String(a.to ?? ''));
        } catch (e) {
          return err(e instanceof Error ? e.message : 'Those units do not convert.');
        }
        const used = taken(ctx);
        const text = `${formatNumber(v, 10)} ${a.from} = ${formatNumber(out, 6)} ${a.to}`;
        const st = addItem(ctx, used, 'statement', 'conversion', { role: 'answer', basis: 'derived', text, detail: `Both are ${U.dimsWord(U.parseUnit(String(a.from)).dims)}.` });
        return { label: text, rep: [st.op], result: [repRef(st.id)] };
      },
    },
    {
      id: 'check-work',
      title: 'Check my work',
      hint: 'Where the working first goes wrong (without the answer)',
      needs: 'none',
      available: (_, s) => s.items.length >= 2 && s.items.every((i) => i.kind === 'statement' || i.kind === 'equation' || i.kind === 'observation'),
      plan(ctx, a) {
        let steps = Array.isArray(a.steps) ? (a.steps as unknown[]).map(String).filter(Boolean) : String(a.steps ?? '').split(/\s*(?:;|\n|,\s*then\s*|\s+then\s+)\s*/).filter(Boolean);
        let refs: string[] = [];
        if (!steps.length) {
          // the selected components, top to bottom on the canvas
          const sel = ctx.selection.filter((r) => r.startsWith('r:')).map((r) => ({ r, it: itemById(ctx.rep, r.slice(2)), y: ctx.layout.items[r]?.y ?? 0 })).filter((x) => x.it).sort((p, q) => p.y - q.y);
          steps = sel.map(({ it }) => (it!.kind === 'equation' && it!.prim.type === 'equation' ? (it!.prim.data.name ? `${it!.prim.data.name} = ${it!.prim.data.expr}` : it!.prim.data.expr) : it!.text));
          refs = sel.map((x) => x.r);
        }
        if (steps.length < 1) return err('Which working? Select your steps, or write them after “check:”, separated by semicolons.');
        const res = checkSteps(steps.map(tidyMath));
        const bad = res.firstError;
        const badges: Record<string, string> = {};
        const tiers: Record<string, 'strong' | 'medium' | 'question'> = {};
        res.checks.forEach((c) => {
          const ref = refs[c.index];
          if (!ref) return;
          tiers[ref] = c.status === 'invalid' ? 'strong' : c.status === 'unverified' ? 'question' : 'medium';
          badges[ref] = c.status === 'valid' ? 'Checks out' : c.status === 'invalid' ? (c.index === bad ? 'Goes wrong here' : 'Also wrong') : 'Not checked';
        });
        const first = bad !== null ? res.checks.find((c) => c.index === bad) : null;
        const label = first ? `Step ${bad! + 1} is where it first goes wrong: ${first.message}${first.cause ? ` Possibly: ${first.cause}` : ''}` : res.checks.every((c) => c.status === 'valid') ? 'Every step checks out.' : 'No step was found wrong, but some could not be checked.';
        return { label, ...(refs.length ? { ui: [{ do: 'emphasis', e: { kind: 'lens', label: 'Your working, checked', tiers, badges, summary: label } }] } : {}) };
      },
    },
    {
      id: 'parametrise',
      title: 'Make the coefficients adjustable',
      hint: 'Numbers into sliders',
      needs: 'none',
      available: (_, s) => s.items.length === 1 && s.items[0].kind === 'equation',
      plan(ctx) {
        const sel = ctx.selection.map((r) => (r.startsWith('r:') ? itemById(ctx.rep, r.slice(2)) : undefined)).find((it) => it && (it.kind === 'equation' || it.kind === 'plot'));
        const prim = primOf(sel);
        if (!sel || !prim) return err('Select the equation (or graph) whose numbers should become sliders.');
        const firstFn = prim.type === 'plot' ? prim.data.series.findIndex((x) => x.kind === 'fn') : -1;
        const exprOf = prim.type === 'equation' ? prim.data.expr : prim.type === 'plot' && firstFn >= 0 ? (prim.data.series[firstFn] as { expr: string }).expr : '';
        const ast = tryParse(exprOf).ast;
        if (!ast) return err('That has no expression to adjust.');
        const names = ['a', 'b', 'c', 'd', 'k', 'm'].filter((n) => !namesTaken(ctx).has(n));
        const found: number[] = [];
        const swap = (n: Ast, inPower = false): Ast => {
          if (n.t === 'num') {
            if (inPower || found.length >= names.length || n.v === 0) return n;
            found.push(n.v);
            return { t: 'id', n: names[found.length - 1] };
          }
          if (n.t === 'un') return { ...n, a: swap(n.a, inPower) };
          if (n.t === 'bin') return { ...n, a: swap(n.a, inPower), b: swap(n.b, inPower || n.op === '^') };
          if (n.t === 'call') return { ...n, args: n.args.map((x) => swap(x, inPower)) };
          return n;
        };
        const out = swap(ast);
        if (!found.length) return err('There are no numbers in it to turn into sliders.');
        const newExpr = S.toText(out);
        const used = taken(ctx);
        const ops: RepOp[] = found.map((v, k) => addItem(ctx, used, 'variable', names[k], { name: names[k], value: v, min: Math.min(-10, v - Math.abs(v) * 2), max: Math.max(10, v + Math.abs(v) * 2), step: 0.1, text: names[k] }).op);
        if (prim.type === 'equation') ops.push({ op: 'model', ops: [{ op: 'update', id: sel.id, data: { ...prim.data, expr: newExpr } }] } as unknown as RepOp);
        else if (prim.type === 'plot') ops.push({ op: 'model', ops: [{ op: 'update', id: sel.id, data: { ...prim.data, series: prim.data.series.map((sr, i) => (i === firstFn ? { ...sr, expr: newExpr } : sr)) } }] } as unknown as RepOp);
        return { label: `${found.length === 1 ? 'Its number is' : 'Its numbers are'} now ${found.length === 1 ? 'a slider' : 'sliders'} (${found.map((v, k) => `${names[k]} = ${v}`).join(', ')})`, rep: ops, result: [repRef(sel.id)] };
      },
    },
    {
      id: 'regression',
      title: 'Run a regression',
      hint: 'Least squares on a table’s first two numeric columns',
      needs: 'none',
      available: (_, s) => s.items.length === 1 && s.items[0].kind === 'matrix',
      plan(ctx) {
        const it = ctx.selection.map((r) => (r.startsWith('r:') ? itemById(ctx.rep, r.slice(2)) : undefined)).find((x) => x && x.kind === 'matrix');
        const tp = primOf(it);
        if (!it || !tp || tp.type !== 'table') return err('Select the table of data first.');
        const cols = tp.data.columns;
        const rows = tp.data.rows;
        const numeric = cols.filter((c) => rows.filter((r) => Number.isFinite(Number(String(r.cells[c.id] ?? '').replace(/,/g, '')))).length >= 3);
        if (numeric.length < 2) return err('The table needs two columns of numbers (at least three rows each).');
        const [cx, cy] = numeric;
        const pairs = rows.map((r) => [Number(String(r.cells[cx.id] ?? '').replace(/,/g, '')), Number(String(r.cells[cy.id] ?? '').replace(/,/g, ''))]).filter(([p, q]) => Number.isFinite(p) && Number.isFinite(q) && String(p) !== '' );
        let reg: ST.Regression;
        try {
          reg = ST.regress(pairs.map((p) => p[1]), { [cx.key]: pairs.map((p) => p[0]) });
        } catch (e) {
          return err(e instanceof Error ? e.message : 'That regression cannot be run.');
        }
        const [b0, b1] = reg.coefficients;
        const used = taken(ctx);
        const xs = pairs.map((p) => p[0]);
        const lo = Math.min(...xs), hi = Math.max(...xs), pad = (hi - lo) * 0.1 || 1;
        const p = addItem(ctx, used, 'plot', 'regression', { text: `${cy.name} against ${cx.name}`, prim: { type: 'plot', data: { x: { min: lo - pad, max: hi + pad, label: cx.name }, y: { min: 0, max: 10, label: cy.name, auto: true }, grid: true, series: [{ kind: 'table', table: it.id, x: cx.id, y: cy.id, label: 'Data', mark: 'points', style: 'solid' }, { kind: 'fn', expr: `${Number(b0.value.toPrecision(8))} + ${Number(b1.value.toPrecision(8))} * x`, label: 'Least-squares line', style: 'solid' }] } } });
        const st = addItem(ctx, used, 'statement', 'regression', { role: 'answer', basis: 'derived', text: `${cy.name} ≈ ${formatNumber(b0.value, 5)} + ${formatNumber(b1.value, 5)}·${cx.name} (R² = ${formatNumber(reg.r2, 4)}, n = ${reg.n}; slope 95% CI ${formatNumber(b1.lo, 4)} to ${formatNumber(b1.hi, 4)}, p = ${formatNumber(b1.p, 3)})`, detail: reg.notes.join(' ') });
        const c = addItem(ctx, used, 'caveat', 'causation', { text: ST.CAUTION.causation, weight: 'important' });
        return { label: `Least squares: slope ${formatNumber(b1.value, 5)}, R² ${formatNumber(reg.r2, 4)}`, rep: [p.op, st.op, c.op], result: [repRef(p.id)] };
      },
    },
    {
      id: 'matrix-op',
      title: 'Matrix operations',
      hint: 'Determinant, inverse, row reduction, eigenvalues',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        let m: LA.Matrix;
        try {
          m = LA.fromNumbers(JSON.parse(String(a.matrix ?? '').replace(/;/g, '],[').replace(/^\[(?!\[)/, '[[').replace(/(?<!\])\]$/, ']]')) as number[][]);
        } catch {
          return err('Write the matrix by rows, for example [[2, 1], [1, 3]].');
        }
        const op = String(a.op ?? 'rref');
        const used = taken(ctx);
        try {
          if (op === 'det') {
            const d = LA.det(m);
            const st = addItem(ctx, used, 'statement', 'determinant', { role: 'answer', basis: 'derived', text: `det = ${LA.ratText(d)}`, detail: 'Exact, by elimination.' });
            return { label: `The determinant is ${LA.ratText(d)}`, rep: [st.op], result: [repRef(st.id)] };
          }
          if (op === 'eigen') {
            const ev = LA.eigen(m);
            const text = ev.values.map((v) => (v.im ? `${formatNumber(v.re, 6)} ${v.im < 0 ? '−' : '+'} ${formatNumber(Math.abs(v.im), 6)}i` : formatNumber(v.re, 8))).join(', ');
            const st = addItem(ctx, used, 'statement', 'eigenvalues', { role: 'answer', basis: 'derived', text: `Eigenvalues: ${text}`, detail: ev.note });
            return { label: `Eigenvalues: ${text}`, rep: [st.op], result: [repRef(st.id)] };
          }
          const r = op === 'inverse' ? LA.inverse(m) : LA.rref(m);
          const result = 'inverse' in r ? r.inverse : r.result;
          const steps = r.steps.map((s) => LA.rowOpText(s.op));
          const seq = addItem(ctx, used, 'sequence', 'rowops', { text: op === 'inverse' ? 'Row operations on [A | I]' : 'Row operations', steps: steps.length ? steps.slice(0, 40) : ['Already in reduced form'] });
          const tab = addItem(ctx, used, 'matrix', op === 'inverse' ? 'inverse' : 'rref', { text: op === 'inverse' ? 'The inverse' : 'Reduced row echelon form', columns: result[0].map((_, j) => `c${j + 1}`), rows: result.map((row) => row.map(LA.ratText)) });
          return { label: `${op === 'inverse' ? 'The inverse' : 'Reduced row echelon form'}, exactly, in ${steps.length} row operation${steps.length === 1 ? '' : 's'} (each shown)`, rep: [seq.op, tab.op], result: [repRef(tab.id)] };
        } catch (e) {
          return err(e instanceof Error ? e.message : 'That cannot be done to this matrix.');
        }
      },
    },
    {
      id: 'describe-data',
      title: 'Describe data',
      hint: 'Mean, median, spread',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const xs = String(a.data ?? '').split(/[\s,;]+/).map((s) => Number(s)).filter((v) => Number.isFinite(v));
        if (xs.length < 2) return err('Give at least two numbers.');
        const f = ST.fiveNumber(xs);
        const text = `n = ${xs.length}; mean ${formatNumber(ST.mean(xs), 6)}; median ${formatNumber(f.median, 6)}; sample standard deviation ${formatNumber(ST.sd(xs), 6)}; quartiles ${formatNumber(f.q1, 5)} and ${formatNumber(f.q3, 5)}${ST.mode(xs).length ? `; mode ${ST.mode(xs).join(', ')}` : ''}${f.outliers.length ? `; possible outliers ${f.outliers.join(', ')}` : ''}`;
        const used = taken(ctx);
        const st = addItem(ctx, used, 'statement', 'summary', { role: 'answer', basis: 'derived', text, detail: 'Sample standard deviation (n − 1); quartiles by linear interpolation; outliers beyond 1.5 × IQR.' });
        return { label: text, rep: [st.op], result: [repRef(st.id)] };
      },
    },
  ];
}

/** A template's operations as a plan (ids made unique, the focus known). */
function planFrom(ctx: WorkspaceCtx, built: M.BuiltModel): Plan {
  const used = taken(ctx);
  const remap = new Map<string, string>();
  const ops = built.ops.map((o) => {
    if (o.op !== 'add') return o;
    const item = (o as { item: Record<string, unknown> }).item;
    const id = freshId(item.kind as Parameters<typeof freshId>[0], String(item.id), used);
    used.add(id);
    remap.set(String(item.id), id);
    return { ...o, item: { ...item, id } } as RepOp;
  });
  const focus = remap.get(built.focus) ?? built.focus;
  return placed(ctx, built.label, ops, focus);
}

/** A built model as a plan: laid out together, and the whole of it brought into view (its top, when it is tall). */
function placed(ctx: WorkspaceCtx, label: string, ops: RepOp[], focus: string): Plan {
  const refs = ops.filter((o) => o.op === 'add').map((o) => repRef(String((o as { item: Record<string, unknown> }).item.id)));
  return { label, rep: ops, layout: arrange(ctx, ops), result: [repRef(focus)], ui: [{ do: 'focus', ref: repRef(focus), refs, top: true }] };
}

/** A solid from the words: its kind, the dimensions given, and — for "the same radius" — the variable already here. */
function solidFrom(a: Args, ctx: WorkspaceCtx, mctx: { taken: Set<string> }): M.BuiltModel | { error: string } {
  const kind = (['sphere', 'cube', 'box', 'cylinder', 'cone', 'prism', 'vector', 'surface'] as const).find((k) => k === a.solid);
  if (!kind) return err('Which solid? A sphere, cube, box, cylinder, cone, prism, a vector or a surface.');
  const dims: Partial<Record<'r' | 'h' | 'a' | 'w' | 'd' | 'n', number>> = {};
  for (const k of ['r', 'h', 'a', 'w', 'd', 'n'] as const) if (a[k] !== undefined && Number.isFinite(Number(a[k]))) dims[k] = Number(a[k]);
  // "the same radius": the variable that is the radius here already (named r, or labelled a radius)
  const reuse: string[] = [];
  if (a.same === true) {
    const radius = ctx.rep.variables.find((v) => v.name === 'r') ?? ctx.rep.variables.find((v) => /radius/i.test(v.label ?? ''));
    const side = ctx.rep.variables.find((v) => v.name === 'a' && /side/i.test(v.label ?? ''));
    if (radius && kind !== 'cube' && kind !== 'box') reuse.push(radius.name);
    else if (side && kind === 'cube') reuse.push(side.name);
    else return err('The same as what? There is no radius here yet to share — make a circle first, or give the size.');
    if (reuse[0] !== 'r' && reuse[0] !== 'a') return err(`The radius here is called ${reuse[0]}; a solid made from it would need r. Rename it to r first.`);
  }
  if (kind === 'surface') {
    const expr = String(a.expr ?? '').replace(/^\s*z\s*=\s*/i, '').trim() || 'sin(x) * cos(y)';
    const r = tryParse(expr);
    if (!r.ast) return err(`That surface cannot be read: ${r.error}`);
    const reads = [...referencesOf(r.ast).names].filter((n) => n !== 'x' && n !== 'y' && !mctx.taken.has(n));
    return M.solidModel({ kind, expr, reads }, mctx);
  }
  if (kind === 'vector') {
    const t = [a.tx, a.ty, a.tz].map((v) => Number(v));
    return M.solidModel({ kind, ...(t.every(Number.isFinite) ? { tip: t as [number, number, number] } : {}) }, mctx);
  }
  return M.solidModel({ kind, dims, reuse }, mctx);
}

/** A polynomial factored over the rationals, from its rational roots: x² − 5x + 6 → (x − 2)(x − 3). */
export function factorOf(e: S.E, x: string): S.E | null {
  const cs = S.coefficients(e, x);
  if (!cs || cs.length < 3 || !cs.every((c) => c.k === 'num')) return null;
  const sol = S.solve(e, S.ZERO, x);
  if (sol.kind !== 'exact') return null;
  const rational = sol.values.filter((v) => v.k === 'num');
  if (!rational.length) return null;
  let rest = e;
  const factors: S.E[] = [];
  for (const r of rational) {
    factors.push(S.sub(S.sym(x), r));
    // divide out (x − r) by synthetic division on the coefficients
    const c = S.coefficients(rest, x)!;
    const out: S.E[] = [];
    let carry: S.E = S.ZERO;
    for (let i = c.length - 1; i >= 1; i--) {
      carry = S.simplify(S.add(S.mul(carry, r), c[i]));
      out.unshift(carry);
    }
    rest = S.add(...out.map((ci, i) => S.mul(ci, S.pow(S.sym(x), S.num(i)))));
  }
  const restC = S.coefficients(rest, x);
  const remaining = restC && restC.length === 1 ? null : rest;
  const leadOnly = S.simplify(restC && restC.length === 1 ? restC[0] : S.ONE);
  return { k: 'mul', c: S.Q.of(1), fs: [...(leadOnly.k === 'num' && S.value(leadOnly) === 1 ? [] : [leadOnly]), ...factors, ...(remaining ? [remaining] : [])] } as S.E;
}
