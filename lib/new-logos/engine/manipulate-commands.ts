// lib/new-logos/engine/manipulate-commands.ts — UNIVERSAL MANIPULATION: the operations every component can take part
// in, as commands of the one engine.
//
//   instrument   show a variable as a dial, a number to drag, a slider, a switch, a time scrubber, a pad or a vector
//   extract      pull the variables out of an equation (linked, or as an independent copy); a curve out of a graph
//   decompose    split an equation into its terms; a vector into its components (linked equations, and the picture)
//   combine      graphs overlay; equations make a system (solved when it is linear); vectors add; two variables share
//                a pad
//   overlay      put a graph's curves (or an equation, or a table's data) on another graph; the originals untouched
//   freeze       keep things as they are now: a graph's curves (as fixed copies on it), an equation (a fixed copy), a
//                measure (its value), or a whole model (a version with every value pinned, drawn faintly over the live
//                one for comparison)
//   compare-values  two numbers: their difference and ratio, live; two graphs: one graph with both; else in words
//   link         make one variable follow another (the shared variable from then on)
//   isolate      everything else recedes (nothing removed); wider, to include what is connected
//   animate      play an input through its range, the model worked out at every moment
//   copy-independent  a copy with variables of its own
//   lock         pin a thing where it is: not dragged by accident, and left alone when the workspace is organised
//   prefs / playback / ghost  how this person's canvas moves and looks; play, pause, step; draw another state faintly
// Each checks the capability registry first (lib/new-logos/capabilities.ts) and says in words what it cannot do.
// Everything they make is placed beside what it came from, with the relationship kept ("derived from", "part of"),
// and everything is undoable: they are ordinary plans of representation operations.
//
// Pure: no I/O.

import { GAP, placeNear } from '../canvas';
import { canDo, capabilitiesFor, representationOf } from '../capabilities';
import { formatNumber, referencesOf, tryParse, type Ast } from '../expr';
import { INSTRUMENTS, instrumentNamed, type Instrument } from '../living';
import { compositionOf, freshId, itemById, type RepItem } from '../representation';
import { valuesOf, type RepOp } from '../representation-ops';
import { REP_WIDTH, estimateSize, repRef } from '../rep-layout';
import type { Primitive, PlotSeries } from '../primitives';
import * as S from '../math/symbolic';
import * as LA from '../math/linalg';
import { resolve, type WorkspaceCtx } from './resolve';

type Args = Record<string, unknown>;
type Ui = { do: string; [k: string]: unknown };
type Plan = { label: string; rep?: RepOp[]; layout?: { items: Record<string, { x: number; y: number; locked?: boolean }> }; result?: string[]; ui?: Ui[]; confirm?: string; scenario?: { do: 'create'; name: string; assuming?: string; ops?: RepOp[]; pin?: boolean } };
type Def = { id: string; title: string; hint: string; needs: 'none'; available: (ctx: WorkspaceCtx, sel: { items: RepItem[] }) => boolean; primary?: (sel: { items: RepItem[] }) => boolean; plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } };
const err = (error: string) => ({ error });

// ── finding what is meant ───────────────────────────────────────────

/** The one thing meant: named in words, else the selection. */
export function one(ctx: WorkspaceCtx, a: Args): RepItem | { error: string } {
  const phrase = typeof a.target === 'string' && a.target.trim() ? a.target : '';
  let ref: string | undefined;
  if (phrase && /^r:/.test(phrase)) ref = phrase;
  else if (phrase && !/^(?:this|it|that|the selection|this one)$/i.test(phrase)) {
    const r = resolve(phrase, ctx);
    if (r.how === 'none') return err(r.why);
    ref = r.refs[0];
  } else ref = ctx.selection.find((s) => s.startsWith('r:'));
  const it = ref?.startsWith('r:') ? itemById(ctx.rep, ref.slice(2)) : undefined;
  return it ?? err('Select it first, or name it.');
}
/** Several things meant: named, else the selection. */
export function many(ctx: WorkspaceCtx, a: Args): RepItem[] {
  const refs = Array.isArray(a.refs) ? (a.refs as string[]) : typeof a.targets === 'string' && a.targets.trim() && !/^(?:these|them|those|the selection|both|all of them)$/i.test(a.targets) ? (() => {
    const r = resolve(a.targets as string, ctx, { many: true });
    return r.how === 'none' ? [] : r.refs;
  })() : ctx.selection;
  return refs.filter((r) => r.startsWith('r:')).map((r) => itemById(ctx.rep, r.slice(2))).filter((x): x is RepItem => !!x);
}

export const primOf = (it: RepItem): Primitive | null => ('prim' in it ? (it as { prim: Primitive }).prim : null);
const nameOfItem = (it: RepItem) => it.text || representationOf(it);
export const taken = (ctx: WorkspaceCtx) => new Set(ctx.rep.items.map((i) => i.id));
export const namesTaken = (ctx: WorkspaceCtx, extra: Iterable<string> = []) => new Set([...ctx.rep.variables.map((v) => v.name), ...ctx.rep.items.flatMap((i) => (i.kind === 'equation' && i.prim.type === 'equation' && i.prim.data.name ? [i.prim.data.name] : [])), ...extra]);
export function freshName(used: Set<string>, base: string): string {
  const b = base.replace(/[^A-Za-z0-9_]/g, '').replace(/^[^A-Za-z_]+/, '') || 'v';
  let n = b;
  for (let k = 2; used.has(n) && k < 200; k++) n = `${b}${k}`;
  used.add(n);
  return n;
}
export function add(used: Set<string>, kind: Parameters<typeof freshId>[0], wanted: string, item: Record<string, unknown>): { op: RepOp; id: string; item: Record<string, unknown> } {
  const id = freshId(kind, wanted, used);
  used.add(id);
  return { op: { op: 'add', item: { id, kind, ...item } } as RepOp, id, item: { id, kind, ...item } };
}
export const relate = (from: string, to: string, kind: 'derives' | 'part_of' | 'relates'): RepOp => ({ op: 'relate', from, to, kind, status: 'established' }) as RepOp;

/** Places for new things beside `near`: to its right, one under another, never over anything. */
/** The size an item will have, from the shorthand that makes it (no primitive yet: an equation, a plot or a table is
 *  sized by its kind, which is what the layout needs to keep it clear of its neighbours). */
function shorthandSize(item: Record<string, unknown>): { w: number; h: number } {
  const kind = String(item.kind ?? 'statement');
  const w = REP_WIDTH[kind as keyof typeof REP_WIDTH] ?? 300;
  if (kind === 'equation') return { w, h: 120 };
  if (kind === 'plot') return { w, h: 330 };
  if (kind === 'matrix' || kind === 'diagram' || kind === 'media') return { w, h: 260 };
  try {
    return estimateSize({ text: '', ...(item as object) } as unknown as RepItem);
  } catch {
    return { w: 300, h: 120 };
  }
}

export function placeBeside(ctx: WorkspaceCtx, near: RepItem, made: { id: string; item: Record<string, unknown> }[], side: 'right' | 'below' | 'left' = 'right'): Record<string, { x: number; y: number }> {
  const at = ctx.layout.items[repRef(near.id)];
  if (!at) return {};
  const sz = ctx.sizeOf(repRef(near.id));
  let layout = ctx.layout;
  const out: Record<string, { x: number; y: number }> = {};
  let y = at.y;
  for (const m of made) {
    const size = shorthandSize(m.item);
    const want = side === 'right' ? { x: at.x + sz.w + GAP * 2, y } : side === 'left' ? { x: at.x - size.w - GAP * 2, y } : { x: at.x, y: at.y + sz.h + GAP * 2 + (y - at.y) };
    const p = placeNear(layout, want, size, ctx.sizeOf);
    out[repRef(m.id)] = p;
    layout = { ...layout, items: { ...layout.items, [repRef(m.id)]: p } };
    y += size.h + GAP;
  }
  return out;
}

/** An expression with the variables' present values written in (the frozen form: it reads nothing any more). */
export function frozenExpr(expr: string, values: Record<string, number>, keep: readonly string[] = []): string {
  const r = tryParse(expr);
  if (!r.ast) return expr;
  const sub = (n: Ast): Ast => {
    switch (n.t) {
      case 'id':
        return !keep.includes(n.n) && Object.prototype.hasOwnProperty.call(values, n.n) && Number.isFinite(values[n.n]) ? { t: 'num', v: Number(values[n.n].toPrecision(12)) } : n;
      case 'un':
        return { ...n, a: sub(n.a) };
      case 'bin':
        return { ...n, a: sub(n.a), b: sub(n.b) };
      case 'call':
        return { ...n, args: n.args.map(sub) };
      default:
        return n;
    }
  };
  return S.toText(sub(r.ast));
}

/** The top-level terms of a sum, with their signs: a·x² + b·x − c → [a·x², b·x, −c]. */
export function termsOf(expr: string): string[] {
  const r = tryParse(expr);
  if (!r.ast) return [];
  const out: string[] = [];
  const walk = (n: Ast, sign: 1 | -1) => {
    if (n.t === 'bin' && (n.op === '+' || n.op === '-')) {
      walk(n.a, sign);
      walk(n.b, n.op === '-' ? (-sign as 1 | -1) : sign);
    } else out.push(sign === 1 ? S.toText(n) : `-(${S.toText(n)})`);
  };
  walk(r.ast, 1);
  return out.map((t) => t.replace(/^-\(([^()]*)\)$/, (m, inner) => (/^[\w.^*/ ]+$/.test(inner) ? `-${inner}` : m)));
}

/** A variable's two parts when shown as a vector: magnitude and direction (polar), or components. */
function vectorOf(ctx: WorkspaceCtx, it: RepItem): { a: string; b: string; polar: boolean; rad: boolean } | null {
  const p = primOf(it);
  if (!p || p.type !== 'control' || !p.data.variable2) return null;
  const b = ctx.rep.variables.find((v) => v.name === p.data.variable2);
  const polar = /^(?:°|deg|degrees?|rad|radians?)$/i.test(b?.unit ?? '');
  return { a: p.data.variable, b: p.data.variable2, polar, rad: /^rad/i.test(b?.unit ?? '') };
}

const plotSeries = (it: RepItem): PlotSeries[] => {
  const p = primOf(it);
  return p?.type === 'plot' ? p.data.series : [];
};
export const modelOp = (ops: Record<string, unknown>[]): RepOp => ({ op: 'model', ops }) as RepOp;
const sid = (k: number) => `s${Date.now().toString(36).slice(-4)}${k}`;

// ── the commands ────────────────────────────────────────────────────

export function MANIPULATE_COMMANDS(): Def[] {
  const cap = (op: string) => (ctx: WorkspaceCtx, s: { items: RepItem[] }) => canDo(op, s.items, compOf(ctx));
  const top = (op: string, n = 2) => (s: { items: RepItem[] }) => capabilitiesFor(s.items).slice(0, n).includes(op);
  return [
    {
      id: 'instrument',
      title: 'Control with…',
      hint: 'A dial, a number to drag, a slider, a switch, a time scrubber…',
      needs: 'none',
      available: cap('instrument'),
      plan(ctx, a) {
        // several at once ("make them adjustable"): each variable among them, the same way
        if (typeof a.target === 'string' && /^(?:them|these|those|all of them|both|the variables|these variables)$/i.test(a.target.trim())) {
          const vs = many(ctx, { refs: ctx.selection }).filter((i) => primOf(i)?.type === 'control');
          if (!vs.length) return err('Select the variables first.');
          const plans = vs.map((v) => MANIPULATE_COMMANDS().find((c) => c.id === 'instrument')!.plan({ ...ctx, selection: [repRef(v.id)] }, { ...a, target: repRef(v.id) }));
          const okPlans = plans.filter((x): x is Plan => !('error' in x));
          if (!okPlans.length) return plans[0];
          return { label: `${okPlans.length === 1 ? okPlans[0].label : `${okPlans.length} variables made adjustable`}`, rep: okPlans.flatMap((x) => x.rep ?? []), result: okPlans.flatMap((x) => x.result ?? []) };
        }
        const it = one(ctx, a);
        if ('error' in it) return it;
        const p = primOf(it);
        if (!p || p.type !== 'control') return err(`${nameOfItem(it)} is not a variable: only a variable takes an instrument.`);
        const as: Instrument | null = (INSTRUMENTS as readonly string[]).includes(String(a.as)) ? (a.as as Instrument) : instrumentNamed(String(a.as ?? ''));
        if (!as) return err('Which kind: a dial, a number to drag, a slider, a switch, a time scrubber, a pad or a vector?');
        const v = ctx.rep.variables.find((x) => x.name === p.data.variable);
        if (as === 'switch' && v?.kind !== 'boolean') return err(`${v?.label || p.data.variable} is a number, not a yes-or-no: a switch would not suit it.`);
        if ((as === 'pad' || as === 'vector') && !p.data.variable2 && typeof a.with !== 'string') return err(`A ${as} moves two variables: say which other one (“with the height”).`);
        let v2 = p.data.variable2;
        if (typeof a.with === 'string') {
          const w = ctx.rep.variables.find((x) => x.name === a.with || (x.label ?? '').toLowerCase() === String(a.with).toLowerCase());
          if (!w) return err(`There is no variable called ${a.with} here.`);
          v2 = w.name;
        }
        const kind = as === 'lever' ? 'slider' : as === 'switch' ? 'toggle' : as;
        return { label: `${v?.label || p.data.variable}: now ${({ scrub: 'a number to drag', dial: 'a dial', lever: 'a slider', switch: 'a switch', time: 'a time scrubber', number: 'a number to type', choice: 'choices', pad: 'a coordinate pad', vector: 'a vector to drag' } as Record<string, string>)[as]}`, rep: [modelOp([{ op: 'update', id: p.id, data: { kind, ...(v2 ? { variable2: v2 } : {}) } }])], result: [repRef(it.id)] };
      },
    },
    {
      id: 'extract',
      title: 'Pull out',
      hint: 'The variables of an equation; a curve of a graph; a column of a table',
      needs: 'none',
      available: cap('extract'),
      primary: top('extract'),
      plan(ctx, a) {
        const it = one(ctx, a);
        if ('error' in it) return it;
        const p = primOf(it);
        const used = taken(ctx);
        const names = namesTaken(ctx);
        if (p?.type === 'equation') {
          const r = tryParse(p.data.expr);
          if (!r.ast) return err('That equation cannot be read.');
          const refs = [...referencesOf(r.ast).names].filter((n) => !p.data.params.includes(n) && !['pi', 'e', 'tau'].includes(n));
          const derived = new Set(ctx.rep.items.flatMap((i) => (i.kind === 'equation' && i.prim.type === 'equation' && i.prim.data.name ? [i.prim.data.name] : [])));
          const inputs = refs.filter((n) => !derived.has(n));
          if (!inputs.length) return err('Everything this equation uses is worked out from something else: there is no input to pull out.');
          // independent: a copy of the equation reading variables of its own
          if (a.independent === true) {
            const map = new Map(inputs.map((n) => [n, freshName(names, n)] as const));
            const ops: RepOp[] = [];
            const made: { id: string; item: Record<string, unknown> }[] = [];
            for (const n of inputs) {
              const v = ctx.rep.variables.find((x) => x.name === n);
              const m = add(used, 'variable', `p_${map.get(n)}`, { name: map.get(n), value: v?.value ?? 1, min: v?.min ?? 0, max: v?.max ?? 10, ...(v?.step ? { step: v.step } : {}), ...(v?.unit ? { unit: v.unit } : {}), text: `${v?.label || n} (copy)` });
              ops.push(m.op);
              made.push(m);
            }
            const copyName = p.data.name ? freshName(names, `${p.data.name}2`) : '';
            const expr = [...map].reduce((e, [from, to]) => S.toText(renameAst(tryParse(e).ast!, from, to)), p.data.expr);
            const eq = add(used, 'equation', 'p_copy', { expr: copyName ? `${copyName}${p.data.params.length ? `(${p.data.params.join(', ')})` : ''} = ${expr}` : expr, text: `${it.text || 'Equation'} (independent copy)` });
            ops.push(eq.op, relate(eq.id, it.id, 'derives'));
            made.unshift(eq);
            return { label: `An independent copy of ${nameOfItem(it)}, with ${inputs.join(', ')} of its own: change them without touching the original`, rep: ops, layout: { items: placeBeside(ctx, it, made, 'below') }, result: made.map((m) => repRef(m.id)) };
          }
          // linked: instruments for the very same variables (made where a name means nothing yet)
          const ops: RepOp[] = [];
          const made: { id: string; item: Record<string, unknown> }[] = [];
          const shown = new Set(ctx.rep.items.flatMap((i) => (i.kind === 'variable' && i.prim.type === 'control' ? [i.prim.data.variable, i.prim.data.variable2 ?? ''] : [])));
          for (const n of inputs) {
            if (shown.has(n)) continue;
            const v = ctx.rep.variables.find((x) => x.name === n);
            const m = add(used, 'variable', `p_${n}`, v ? { name: n, value: v.value, min: v.min, max: v.max, text: v.label || n } : { name: n, value: 1, min: 0, max: 10, text: n });
            ops.push(m.op, relate(m.id, it.id, 'part_of'));
            made.push(m);
          }
          if (!made.length) return { label: `${inputs.join(', ')} are already out on the canvas: drag them there, or their symbols in the equation`, result: ctx.rep.items.filter((i) => i.kind === 'variable' && i.prim.type === 'control' && inputs.includes(i.prim.data.variable)).map((i) => repRef(i.id)), ui: [{ do: 'select', refs: ctx.rep.items.filter((i) => i.kind === 'variable' && i.prim.type === 'control' && inputs.includes(i.prim.data.variable)).map((i) => repRef(i.id)) }] };
          return { label: `Pulled out ${made.map((m) => m.item.name).join(', ')}: the same variables, linked — drag them, or their symbols in the equation`, rep: ops, layout: { items: placeBeside(ctx, it, made, 'left') }, result: made.map((m) => repRef(m.id)) };
        }
        if (p?.type === 'plot') {
          const series = p.data.series;
          const want = typeof a.which === 'string' ? a.which.toLowerCase() : '';
          const pickS = series.find((s) => want && (s.label.toLowerCase().includes(want) || (s.kind === 'fn' && s.expr.toLowerCase() === want))) ?? series.find((s) => s.kind === 'fn') ?? series[0];
          if (!pickS) return err('That graph has nothing on it to pull out.');
          const m = add(used, 'plot', 'p_curve', { text: `${pickS.label || 'A curve'} (from ${it.text || 'the graph'})`, prim: { type: 'plot', data: { ...p.data, series: [{ ...pickS, id: 's1' }] } } });
          return { label: `Pulled out ${pickS.label || 'the curve'} on a graph of its own, still reading the same variables`, rep: [m.op, relate(m.id, it.id, 'derives')], layout: { items: placeBeside(ctx, it, [m], 'below') }, result: [repRef(m.id)] };
        }
        if (p?.type === 'table') {
          const cols = p.data.columns;
          if (cols.length < 2) return err('That table has one column: there is nothing to plot it against.');
          const want = typeof a.which === 'string' ? a.which.toLowerCase() : '';
          const y = cols.find((c) => want && c.name.toLowerCase().includes(want)) ?? cols[1];
          const m = add(used, 'plot', 'p_series', { text: `${y.name} against ${cols[0].name}`, prim: { type: 'plot', data: { x: { min: 0, max: 10, label: cols[0].name }, y: { min: 0, max: 10, label: y.name, auto: true }, grid: true, series: [{ id: 's1', kind: 'table', table: p.id, x: cols[0].id, y: y.id, label: y.name, mark: 'line', style: 'solid' }] } } });
          return { label: `${y.name} pulled out as a series, plotted against ${cols[0].name} (the table stays the source)`, rep: [m.op, relate(m.id, it.id, 'derives')], layout: { items: placeBeside(ctx, it, [m], 'right') }, result: [repRef(m.id)] };
        }
        return err(`Nothing can be pulled out of ${nameOfItem(it).toLowerCase()} here.`);
      },
    },
    {
      id: 'decompose',
      title: 'Break into parts',
      hint: 'An equation into its terms; a vector into its components',
      needs: 'none',
      available: cap('decompose'),
      primary: top('decompose'),
      plan(ctx, a) {
        const it = one(ctx, a);
        if ('error' in it) return it;
        const p = primOf(it);
        const used = taken(ctx);
        const names = namesTaken(ctx);
        const vec = vectorOf(ctx, it);
        if (vec || (p?.type === 'plot' && p.data.series.some((s) => s.kind === 'path' && s.arrow))) {
          // the vector's ends, as expressions
          let ex: string, ey: string, label: string;
          if (vec) {
            label = vec.a;
            const ang = vec.rad ? vec.b : `${vec.b} * pi / 180`;
            [ex, ey] = vec.polar ? [`${vec.a} * cos(${ang})`, `${vec.a} * sin(${ang})`] : [vec.a, vec.b];
          } else {
            const arrow = (p as Extract<Primitive, { type: 'plot' }>).data.series.find((s): s is Extract<PlotSeries, { kind: 'path' }> => s.kind === 'path' && s.arrow)!;
            const [s0, s1] = [arrow.pts[0], arrow.pts[arrow.pts.length - 1]];
            ex = s0.x === '0' ? s1.x : `(${s1.x}) - (${s0.x})`;
            ey = s0.y === '0' ? s1.y : `(${s1.y}) - (${s0.y})`;
            label = arrow.label || 'v';
          }
          const base = label.replace(/[^A-Za-z0-9_]/g, '') || 'v';
          const nx = freshName(names, `${base}x`), ny = freshName(names, `${base}y`);
          const ops: RepOp[] = [];
          const made: { id: string; item: Record<string, unknown> }[] = [];
          const eqx = add(used, 'equation', `p_${nx}`, { expr: `${nx} = ${ex}`, text: 'Horizontal component' });
          const eqy = add(used, 'equation', `p_${ny}`, { expr: `${ny} = ${ey}`, text: 'Vertical component' });
          const reach = 1.15;
          const pic = add(used, 'plot', 'p_parts', {
            text: `${label} and its components`,
            prim: { type: 'plot', data: { x: { min: -10, max: 10, label: 'x' }, y: { min: -10, max: 10, label: 'y', auto: true }, grid: true, series: [
              { id: 's1', kind: 'path', pts: [{ x: '0', y: '0' }, { x: nx, y: ny }], closed: false, arrow: true, label, style: 'solid' },
              { id: 's2', kind: 'path', pts: [{ x: '0', y: '0' }, { x: nx, y: '0' }], closed: false, arrow: true, label: 'Horizontal', style: 'dashed' },
              { id: 's3', kind: 'path', pts: [{ x: nx, y: '0' }, { x: nx, y: ny }], closed: false, arrow: true, label: 'Vertical', style: 'dashed' },
            ] } },
          });
          void reach;
          ops.push(eqx.op, eqy.op, pic.op, relate(eqx.id, it.id, 'part_of'), relate(eqy.id, it.id, 'part_of'), relate(pic.id, it.id, 'derives'));
          made.push(eqx, eqy, pic);
          return { label: `${label} split into its components ${nx} and ${ny}: linked, so changing the vector changes them`, rep: ops, layout: { items: placeBeside(ctx, it, made, 'right') }, result: made.map((m) => repRef(m.id)) };
        }
        if (p?.type === 'equation') {
          const terms = termsOf(p.data.expr);
          if (terms.length < 2) return err('That equation is a single term: there is nothing to split.');
          const base = p.data.name || 'term';
          const ops: RepOp[] = [];
          const made: { id: string; item: Record<string, unknown> }[] = [];
          terms.forEach((t, k) => {
            const n = freshName(names, `${base}_${k + 1}`);
            const m = add(used, 'equation', `p_${n}`, { expr: `${n}${p.data.params.length ? `(${p.data.params.join(', ')})` : ''} = ${t}`, text: `Term ${k + 1}` });
            ops.push(m.op, relate(m.id, it.id, 'part_of'));
            made.push(m);
          });
          return { label: `${p.data.name || 'The equation'} split into ${terms.length} terms, each live: together they add up to it`, rep: ops, layout: { items: placeBeside(ctx, it, made, 'below') }, result: made.map((m) => repRef(m.id)) };
        }
        return err(`${nameOfItem(it)} cannot be broken into parts here: a sum of terms, or a vector, can.`);
      },
    },
    {
      id: 'overlay',
      title: 'Overlay',
      hint: 'Put curves, an equation or data on a graph; the originals stay as they are',
      needs: 'none',
      available: cap('overlay'),
      primary: top('overlay', 1),
      plan(ctx, a) {
        const items = many(ctx, a);
        const intoRef = typeof a.into === 'string' ? a.into : null;
        const into = (intoRef ? itemById(ctx.rep, intoRef.replace(/^r:/, '')) : undefined) ?? items.find((i) => primOf(i)?.type === 'plot');
        const ip = into ? primOf(into) : null;
        if (!into || ip?.type !== 'plot') return err('Overlay onto which graph? Select a graph and what to put on it.');
        const others = items.filter((i) => i.id !== into.id);
        if (!others.length) return err('Overlay what on it? Select another graph, an equation, or a table too.');
        const added: PlotSeries[] = [];
        const names: string[] = [];
        let k = 0;
        for (const o of others) {
          const op = primOf(o);
          if (op?.type === 'plot') for (const s of op.data.series) {
            added.push({ ...s, id: sid(k++), label: s.label || o.text || 'From the other graph' } as PlotSeries);
            names.push(s.label || o.text || 'a curve');
          }
          else if (op?.type === 'equation') {
            const d = op.data;
            // drawn against what the graph runs along: a graph of KE against the mass (its present point at x = m)
            // takes ½mv² as ½xv², not as a flat line at today's value
            const along = ip.data.series.map((s) => (s.kind === 'point' && /^[A-Za-z_]\w*$/.test(s.x) && ctx.rep.variables.some((v) => v.name === s.x) ? s.x : '')).find(Boolean);
            const r = d.params.length ? null : tryParse(d.expr);
            const reads = r?.ast ? referencesOf(r.ast).names : null;
            const expr = d.params.length === 1 && d.name ? `${d.name}(x)` : r?.ast && along && reads?.has(along) && !reads.has('x') ? S.toText(renameAst(r.ast, along, 'x')) : d.expr;
            added.push({ id: sid(k++), kind: 'fn', expr, label: o.text || `y = ${d.expr}`, style: 'dashed' });
            names.push(o.text || d.expr);
          } else if (op?.type === 'table' && op.data.columns.length >= 2) {
            added.push({ id: sid(k++), kind: 'table', table: op.id, x: op.data.columns[0].id, y: op.data.columns[1].id, label: o.text || 'Data', mark: 'points', style: 'solid' });
            names.push(o.text || 'the data');
          } else return err(`${nameOfItem(o)} cannot be put on a graph.`);
        }
        const series = [...ip.data.series, ...added].slice(0, 8);
        if (series.length < ip.data.series.length + added.length) return err('A graph holds at most eight things: this would be more.');
        return { label: `On ${into.text || 'the graph'} now: ${names.join(', ')} (overlaid; ${others.length === 1 ? 'the original stays' : 'the originals stay'} as ${others.length === 1 ? 'it was' : 'they were'})`, rep: [modelOp([{ op: 'update', id: ip.id, data: { series } }]), ...others.map((o) => relate(into.id, o.id, 'derives'))], result: [repRef(into.id)], ui: [{ do: 'select', refs: [repRef(into.id)] }] };
      },
    },
    {
      id: 'combine',
      title: 'Combine',
      hint: 'Equations into a system; vectors added; graphs overlaid; two variables on one pad',
      needs: 'none',
      available: cap('combine'),
      primary: top('combine', 1),
      plan(ctx, a) {
        const items = many(ctx, a);
        if (items.length < 2) return err('Combine what with what? Select two or more.');
        // ideas (and the claims and possibilities they grow from) combine into a new concept: an exploratory move
        if (items.some((i) => i.kind === 'idea') && items.every((i) => ['idea', 'hypothesis', 'goal', 'statement', 'question', 'decision', 'assumption', 'observation', 'entity', 'unknown'].includes(i.kind)))
          return commandsByIdLocal('ideate')?.plan(ctx, { act: 'combine', refs: items.map((i) => repRef(i.id)), ...(typeof a.said === 'string' ? { said: a.said } : {}) }) ?? err('Those cannot be combined here.');
        const reps = items.map(representationOf);
        if (reps.every((r) => r === 'plot') || (reps.includes('plot') && reps.every((r) => r === 'plot' || r === 'equation' || r === 'function'))) return commandsByIdLocal('overlay')!.plan(ctx, { refs: items.map((i) => repRef(i.id)) });
        const used = taken(ctx);
        const names = namesTaken(ctx);
        if (reps.every((r) => r === 'vector')) {
          const vs = items.map((i) => vectorOf(ctx, i)!).filter(Boolean);
          const comp = (v: { a: string; b: string; polar: boolean; rad: boolean }) => {
            const ang = v.rad ? v.b : `${v.b} * pi / 180`;
            return v.polar ? [`${v.a} * cos(${ang})`, `${v.a} * sin(${ang})`] : [v.a, v.b];
          };
          const rx = freshName(names, 'Rx'), ry = freshName(names, 'Ry'), rm = freshName(names, 'R');
          const xs = vs.map((v) => comp(v)[0]), ys = vs.map((v) => comp(v)[1]);
          const e1 = add(used, 'equation', `p_${rx}`, { expr: `${rx} = ${xs.join(' + ')}`, text: 'Resultant, horizontal' });
          const e2 = add(used, 'equation', `p_${ry}`, { expr: `${ry} = ${ys.join(' + ')}`, text: 'Resultant, vertical' });
          const e3 = add(used, 'equation', `p_${rm}`, { expr: `${rm} = sqrt(${rx}^2 + ${ry}^2)`, text: 'Resultant, magnitude' });
          let x = '0', y = '0';
          const tip: PlotSeries[] = vs.map((v, k) => {
            const [cx, cy] = comp(v);
            const from = { x, y };
            x = x === '0' ? cx : `${x} + ${cx}`;
            y = y === '0' ? cy : `${y} + ${cy}`;
            return { id: `s${k + 1}`, kind: 'path', pts: [from, { x, y }], closed: false, arrow: true, label: `${v.a}`, style: 'dashed' } as PlotSeries;
          });
          const pic = add(used, 'plot', 'p_resultant', { text: 'The vectors, tip to tail, and their resultant', prim: { type: 'plot', data: { x: { min: -10, max: 10, label: 'x' }, y: { min: -10, max: 10, label: 'y', auto: true }, grid: true, series: [...tip, { id: 'sR', kind: 'path', pts: [{ x: '0', y: '0' }, { x: rx, y: ry }], closed: false, arrow: true, label: 'Resultant', style: 'solid' }] } } });
          const made = [e1, e2, e3, pic];
          return { label: `Added: the resultant ${rm} (${rx}, ${ry}), live as the vectors change`, rep: [...made.map((m) => m.op), ...items.flatMap((i) => [relate(e1.id, i.id, 'derives')])], layout: { items: placeBeside(ctx, items[0], made, 'right') }, result: made.map((m) => repRef(m.id)) };
        }
        if (items.length === 2 && reps.every((r) => r === 'variable')) {
          const [p1, p2] = items.map(primOf);
          if (p1?.type !== 'control' || p2?.type !== 'control') return err('Those are not variables.');
          const m = add(used, 'variable', 'p_pad', { name: p1.data.variable, control: 'pad', control2: p2.data.variable, text: `${p1.data.variable} and ${p2.data.variable}` });
          return { label: `${p1.data.variable} and ${p2.data.variable} on one pad: move both at once (each still has its own instrument)`, rep: [m.op], layout: { items: placeBeside(ctx, items[1], [m], 'right') }, result: [repRef(m.id)] };
        }
        if (reps.every((r) => r === 'equation' || r === 'function')) {
          // a system: each equation as (its name) − (its expression) = 0, in the names that are not variables
          const varNames = new Set(ctx.rep.variables.map((v) => v.name));
          const eqs = items.map((i) => primOf(i)).filter((p): p is Extract<Primitive, { type: 'equation' }> => p?.type === 'equation');
          const rows: string[] = eqs.map((d) => (d.data.name ? `${d.data.name} - (${d.data.expr})` : d.data.expr));
          const unknowns = [...new Set(rows.flatMap((r) => [...referencesOf(tryParse(r).ast!).names]).filter((n) => !varNames.has(n) && !['pi', 'e', 'tau'].includes(n)))];
          let solved = '';
          if (unknowns.length === rows.length && unknowns.length >= 2 && unknowns.length <= 4) {
            try {
              const values = Object.fromEntries(ctx.rep.variables.map((v) => [v.name, v.value]));
              const A: number[][] = [], bvec: number[] = [];
              let linear = true;
              for (const r of rows) {
                const e = S.simplify(S.read(frozenExpr(r, values, unknowns)));
                const row = unknowns.map((u) => {
                  const c = S.coefficients(e, u);
                  if (!c || c.length > 2) linear = false;
                  return c && c[1] ? S.value(c[1], Object.fromEntries(unknowns.map((x) => [x, 0]))) : 0;
                });
                const k0 = S.value(e, Object.fromEntries(unknowns.map((x) => [x, 0])));
                A.push(row);
                bvec.push(-k0);
              }
              if (linear) {
                const sol = LA.solveSystem(LA.fromNumbers(A), bvec.map((v) => S.Q.fromNumber(v)));
                if (sol.kind === 'unique') solved = unknowns.map((u, k) => `${u} = ${formatNumber(S.Q.value(sol.x[k]))}`).join(', ');
                else solved = sol.kind === 'none' ? 'no solution (the equations contradict each other)' : 'infinitely many solutions';
              }
            } catch {
              /* not solvable here: said below */
            }
          }
          const st = add(used, 'statement', 'system', { role: 'answer', basis: 'derived', text: `As a system in ${unknowns.join(', ') || 'its names'}: ${solved || (unknowns.length !== rows.length ? `${rows.length} equations in ${unknowns.length} unknowns — not solved here` : 'not a linear system — not solved here')}` });
          return { label: `Combined into a system${solved ? `: ${solved}` : ''}`, rep: [st.op, ...items.map((i) => relate(st.id, i.id, 'derives'))], layout: { items: placeBeside(ctx, items[items.length - 1], [st], 'below') }, result: [repRef(st.id)] };
        }
        return err('These do not combine into one thing here: try grouping them, or comparing them.');
      },
    },
    {
      id: 'freeze',
      title: 'Freeze',
      hint: 'Keep it as it is now, to compare with what it becomes',
      needs: 'none',
      available: cap('freeze'),
      primary: top('freeze'),
      plan(ctx, a) {
        const values = Object.fromEntries(ctx.rep.variables.map((v) => [v.name, v.value]));
        const stamp = new Date(ctx.now).toTimeString().slice(0, 5);
        // a whole model: a version with every value pinned, drawn faintly over the live one
        if (a.model === true || (ctx.selection.length > 1 && !a.target)) {
          if (!ctx.rep.variables.length) return err('There are no values here to freeze.');
          const name = `Frozen at ${stamp}`;
          return {
            label: `${name}: every value kept as it is now, drawn faintly over the live model — change anything and compare`,
            // pinned: a version holds only what differs, so without pinning, values that are the same now would follow
            // every later change and the frozen version would move with the live one
            scenario: { do: 'create', name, assuming: 'the values as they were', pin: true },
            ui: [{ do: 'ghost', of: '__made' }],
          };
        }
        // "the original": what the selection came from — an equation before a graph drawn from it, so "plot the
        // relationship and preserve the original" keeps the equation, not the graph just made
        const from = typeof a.target === 'string' && /original/i.test(a.target) ? many(ctx, { refs: ctx.selection }) : null;
        const original = from ? (originOf(ctx, from, (x) => primOf(x)?.type === 'equation') ?? originOf(ctx, from, (x) => primOf(x)?.type === 'plot')) : null;
        const it = original ?? one(ctx, a);
        if ('error' in it) return it;
        const p = primOf(it);
        const used = taken(ctx);
        if (p?.type === 'plot') {
          const frozen: PlotSeries[] = [];
          p.data.series.forEach((s, k) => {
            if (s.kind === 'fn') frozen.push({ ...s, id: sid(k), expr: frozenExpr(s.expr, values), label: `${s.label || `y = ${s.expr}`} (frozen)`, style: 'dotted' });
            else if (s.kind === 'param') frozen.push({ ...s, id: sid(k), x: frozenExpr(s.x, values), y: frozenExpr(s.y, values), t0: frozenExpr(s.t0, values), t1: frozenExpr(s.t1, values), label: `${s.label || 'Curve'} (frozen)`, style: 'dotted' });
            else if (s.kind === 'path') frozen.push({ ...s, id: sid(k), pts: s.pts.map((q) => ({ x: frozenExpr(q.x, values), y: frozenExpr(q.y, values) })), label: `${s.label || 'Path'} (frozen)`, style: 'dotted' });
          });
          if (!frozen.length) return err('Nothing on that graph changes with the values: it is as frozen as it can be.');
          const series = [...p.data.series, ...frozen].slice(0, 8);
          return { label: `${it.text || 'The graph'}: its curves frozen as they are now (dotted) — change the inputs and compare`, rep: [modelOp([{ op: 'update', id: p.id, data: { series } }])], result: [repRef(it.id)] };
        }
        if (p?.type === 'equation') {
          const names = namesTaken(ctx);
          const n = p.data.name ? freshName(names, `${p.data.name}0`) : '';
          const m = add(used, 'equation', `p_${n || 'frozen'}`, { expr: `${n ? `${n}${p.data.params.length ? `(${p.data.params.join(', ')})` : ''} = ` : ''}${frozenExpr(p.data.expr, values, p.data.params)}`, text: `${it.text || 'Equation'} (frozen at ${stamp})` });
          return { label: `${p.data.name || 'The equation'} frozen as ${n || 'a copy'}: it reads no variables, so it stays as it is`, rep: [m.op, relate(m.id, it.id, 'derives')], layout: { items: placeBeside(ctx, it, [m], 'below') }, result: [repRef(m.id)] };
        }
        if (it.kind === 'metric') {
          const v = valueOfMetric(ctx, it);
          if (v === null || !Number.isFinite(v)) return err('That measure has no value to freeze yet.');
          const m = add(used, 'metric', `m_frozen`, { text: `${it.text} (frozen at ${stamp})`, value: `${formatNumber(v)}${it.unit ? ` ${it.unit}` : ''}`, basis: 'derived' });
          return { label: `${it.text}: ${formatNumber(v)} kept as a frozen measure`, rep: [m.op, relate(m.id, it.id, 'derives')], layout: { items: placeBeside(ctx, it, [m], 'right') }, result: [repRef(m.id)] };
        }
        return err(`${nameOfItem(it)} has nothing that changes: there is nothing to freeze.`);
      },
    },
    {
      id: 'compare-values',
      title: 'Compare',
      hint: 'Two numbers: their difference and ratio; two graphs: on one graph',
      needs: 'none',
      available: cap('compare-values'),
      plan(ctx, a) {
        const items = many(ctx, a);
        if (items.length !== 2) return err('Compare which two? Select two things.');
        const [x, y] = items;
        const used = taken(ctx);
        const numeric = (i: RepItem): string | null => {
          const p = primOf(i);
          if (i.kind === 'metric' && i.expr) return `(${i.expr})`;
          if (p?.type === 'control') return p.data.variable;
          if (p?.type === 'equation' && p.data.name && !p.data.params.length) return p.data.name;
          return null;
        };
        const ex = numeric(x), ey = numeric(y);
        if (ex && ey) {
          const d = add(used, 'metric', 'm_difference', { text: `${x.text || ex} − ${y.text || ey}`, expr: `${ex} - ${ey}`, basis: 'derived' });
          const r = add(used, 'metric', 'm_ratio', { text: `${x.text || ex} ÷ ${y.text || ey}`, expr: `${ex} / ${ey}`, basis: 'derived' });
          return { label: `Compared: their difference and ratio, live as either changes`, rep: [d.op, r.op, relate(d.id, x.id, 'derives'), relate(d.id, y.id, 'derives')], layout: { items: placeBeside(ctx, y, [d, r], 'right') }, result: [repRef(d.id), repRef(r.id)] };
        }
        if (primOf(x)?.type === 'plot' && primOf(y)?.type === 'plot') {
          const px = primOf(x) as Extract<Primitive, { type: 'plot' }>, py = primOf(y) as Extract<Primitive, { type: 'plot' }>;
          const series = [...px.data.series.map((s, k) => ({ ...s, id: `a${k}`, label: `${s.label || 'Curve'} (${x.text || 'first'})` })), ...py.data.series.map((s, k) => ({ ...s, id: `b${k}`, label: `${s.label || 'Curve'} (${y.text || 'second'})`, style: 'dashed' as const }))].slice(0, 8) as PlotSeries[];
          const m = add(used, 'plot', 'p_compare', { text: `${x.text || 'One'} and ${y.text || 'the other'}, together`, prim: { type: 'plot', data: { ...px.data, series } } });
          return { label: 'Both on one graph, to compare (the two originals stay as they are)', rep: [m.op, relate(m.id, x.id, 'derives'), relate(m.id, y.id, 'derives')], layout: { items: placeBeside(ctx, y, [m], 'below') }, result: [repRef(m.id)] };
        }
        // words, ideas, findings: compared in words (what is the same, what differs), both kept as they are
        return commandsByIdLocal('compare')?.plan(ctx, { refs: items.map((i) => repRef(i.id)) }) ?? err('Those two cannot be compared here.');
      },
    },
    {
      id: 'link',
      title: 'Link',
      hint: 'Make one variable follow another (one shared value from now on)',
      needs: 'none',
      available: cap('link'),
      primary: top('link', 1),
      plan(ctx, a) {
        const items = many(ctx, a);
        const vars = items.map(primOf).filter((p): p is Extract<Primitive, { type: 'control' }> => p?.type === 'control');
        if (vars.length !== 2) return err('Link which two variables? Select two.');
        const [lead, follow] = typeof a.lead === 'string' && vars[1].data.variable === a.lead ? [vars[1], vars[0]] : [vars[0], vars[1]];
        if (lead.data.variable === follow.data.variable) return err('Those are already the same variable.');
        const fv = ctx.rep.variables.find((v) => v.name === follow.data.variable);
        const followItem = items.find((i) => primOf(i) === follow)!;
        const used = taken(ctx);
        // the follower becomes an equation reading the leader: everything that used it now reads the shared value
        const eq = add(used, 'equation', `p_${follow.data.variable}_link`, { expr: `${follow.data.variable} = ${lead.data.variable}`, text: `${fv?.label || follow.data.variable} follows ${lead.data.variable}` });
        return {
          label: `${follow.data.variable} now follows ${lead.data.variable}: one value, shared (undo to separate them again)`,
          confirm: `${follow.data.variable} will stop being a variable of its own and follow ${lead.data.variable}. Link them?`,
          rep: [{ op: 'remove', id: followItem.id } as RepOp, modelOp([{ op: 'var.remove', name: follow.data.variable }]), eq.op],
          layout: { items: { [repRef(eq.id)]: ctx.layout.items[repRef(followItem.id)] ?? { x: 0, y: 0 } } },
          result: [repRef(eq.id)],
        };
      },
    },
    {
      id: 'isolate',
      title: 'Isolate',
      hint: 'Let everything else recede (nothing is removed); wider, to include what it is connected to',
      needs: 'none',
      available: cap('isolate'),
      plan(ctx, a) {
        const start = many(ctx, a);
        const it = start.length ? start : (() => {
          const o = one(ctx, a);
          return 'error' in o ? [] : [o];
        })();
        if (!it.length) return err('Isolate what? Select it first.');
        const depth = Math.max(0, Math.min(4, Number(a.depth ?? 1) || 0));
        const keep = new Set(it.map((i) => i.id));
        const comp = compOf(ctx);
        const edges: [string, string][] = [...ctx.rep.relations.map((r) => [r.from, r.to] as [string, string])];
        if (comp) for (const p of comp.primitives) for (const q of comp.primitives) if (p !== q && dependsOn(q, p)) edges.push([p.id, q.id]);
        let frontier = [...keep];
        for (let d = 0; d < depth; d++) {
          const next: string[] = [];
          for (const [x, y] of edges) {
            if (frontier.includes(x) && !keep.has(y)) (keep.add(y), next.push(y));
            if (frontier.includes(y) && !keep.has(x)) (keep.add(x), next.push(x));
          }
          frontier = next;
        }
        const refs = [...keep].map(repRef);
        return { label: `Isolated ${it.length === 1 ? nameOfItem(it[0]) : `${it.length} things`}${depth ? ` and what ${it.length === 1 ? 'it is' : 'they are'} connected to` : ''}: the rest recedes (“show everything” brings it back)`, ui: [{ do: 'filter', refs, label: it.length === 1 ? nameOfItem(it[0]) : 'the selection' }], result: refs };
      },
    },
    {
      id: 'animate',
      title: 'Animate',
      hint: 'Play an input through its range; every moment is the model worked out exactly',
      needs: 'none',
      available: cap('animate'),
      plan(ctx, a) {
        const it = one(ctx, a);
        if ('error' in it) return it;
        const p = primOf(it);
        let name = '';
        if (p?.type === 'control') name = p.data.variable;
        else {
          const want = typeof a.var === 'string' ? a.var : '';
          const exprs = p?.type === 'equation' ? [p.data.expr] : p?.type === 'plot' ? p.data.series.flatMap((s) => (s.kind === 'fn' ? [s.expr] : s.kind === 'point' ? [s.x, s.y] : s.kind === 'path' ? s.pts.flatMap((q) => [q.x, q.y]) : s.kind === 'param' ? [s.x, s.y, s.t1] : [])) : [];
          const used = [...new Set(exprs.flatMap((e) => {
            const r = tryParse(e);
            return r.ast ? [...referencesOf(r.ast).names] : [];
          }))].filter((n) => ctx.rep.variables.some((v) => v.name === n && v.kind === 'number'));
          name = used.find((n) => n === want) ?? used.find((n) => /^(?:t|time|step|theta|angle|s)$/i.test(n)) ?? used[0] ?? '';
        }
        const v = ctx.rep.variables.find((x) => x.name === name);
        if (!v) return err('There is no input here to play: something to animate reads a variable.');
        const ctl = ctx.rep.items.find((i): i is Extract<RepItem, { kind: 'variable' }> => i.kind === 'variable' && i.prim.type === 'control' && i.prim.data.variable === name);
        const ops: RepOp[] = [];
        const used = taken(ctx);
        let layout: Record<string, { x: number; y: number }> = {};
        if (ctl && ctl.prim.type === 'control' && ctl.prim.data.kind !== 'time') ops.push(modelOp([{ op: 'update', id: ctl.prim.id, data: { kind: 'time' } }]));
        if (!ctl) {
          const m = add(used, 'variable', `p_${name}_time`, { name, control: 'time', text: v.label || name });
          ops.push(m.op);
          layout = placeBeside(ctx, it, [m], 'below');
        }
        return { label: `Playing ${v.label || name} from ${formatNumber(v.min)} to ${formatNumber(v.max)}: each moment is the model worked out exactly (not a simulation beyond its equations)`, rep: ops, layout: { items: layout }, ui: [{ do: 'playback', action: 'play', name }], result: [repRef(it.id)] };
      },
    },
    {
      id: 'copy-independent',
      title: 'Independent copy',
      hint: 'A copy with variables of its own, to change without touching the original',
      needs: 'none',
      available: cap('copy-independent'),
      plan(ctx, a) {
        const it = one(ctx, a);
        if ('error' in it) return it;
        const p = primOf(it);
        if (p?.type === 'equation') return commandsByIdLocal('extract')!.plan(ctx, { ...a, independent: true });
        if (p?.type === 'plot') {
          const names = namesTaken(ctx);
          const usedVars = new Set(p.data.series.flatMap((s) => (s.kind === 'fn' ? [s.expr] : s.kind === 'point' ? [s.x, s.y] : [])).flatMap((e) => {
            const r = tryParse(e);
            return r.ast ? [...referencesOf(r.ast).names] : [];
          }).filter((n) => ctx.rep.variables.some((v) => v.name === n)));
          const map = new Map([...usedVars].map((n) => [n, freshName(names, n)] as const));
          const used = taken(ctx);
          const ops: RepOp[] = [];
          const made: { id: string; item: Record<string, unknown> }[] = [];
          for (const [from, to] of map) {
            const v = ctx.rep.variables.find((x) => x.name === from)!;
            const m = add(used, 'variable', `p_${to}`, { name: to, value: v.value, min: v.min, max: v.max, ...(v.unit ? { unit: v.unit } : {}), text: `${v.label || from} (copy)` });
            ops.push(m.op);
            made.push(m);
          }
          const rn = (e: string) => [...map].reduce((acc, [f, t]) => {
            const r = tryParse(acc);
            return r.ast ? S.toText(renameAst(r.ast, f, t)) : acc;
          }, e);
          const series = p.data.series.map((s) => (s.kind === 'fn' ? { ...s, expr: rn(s.expr) } : s.kind === 'point' ? { ...s, x: rn(s.x), y: rn(s.y) } : s));
          const g = add(used, 'plot', 'p_copy', { text: `${it.text || 'Graph'} (independent copy)`, prim: { type: 'plot', data: { ...p.data, series } } });
          ops.push(g.op, relate(g.id, it.id, 'derives'));
          made.unshift(g);
          return { label: `An independent copy of ${it.text || 'the graph'}, with its own ${[...map.values()].join(', ') || 'values'}`, rep: ops, layout: { items: placeBeside(ctx, it, made, 'below') }, result: made.map((m) => repRef(m.id)) };
        }
        return err(`An independent copy is made of an equation or a graph; ${nameOfItem(it).toLowerCase()} can be duplicated instead.`);
      },
    },
    {
      id: 'lock',
      title: 'Pin in place',
      hint: 'Not moved by accident, nor by organising',
      needs: 'none',
      available: cap('lock'),
      plan(ctx, a) {
        const refs = ctx.selection.length ? ctx.selection : (() => {
          const o = one(ctx, a);
          return 'error' in o ? [] : [repRef(o.id)];
        })();
        if (!refs.length) return err('Pin what? Select it first.');
        const unlock = a.unlock === true;
        const items: Record<string, { x: number; y: number; locked?: boolean }> = {};
        for (const r of refs) {
          const at = ctx.layout.items[r];
          if (at) items[r] = { ...at, locked: !unlock };
        }
        return { label: unlock ? 'Free to move again' : 'Pinned where it is: it will not be dragged by accident or moved when organising', layout: { items }, result: refs };
      },
    },
    {
      id: 'plot-relationship',
      title: 'Plot the relationship',
      hint: 'An equation plotted against one of its inputs, with the present point on it',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const sel = many(ctx, { refs: ctx.selection });
        const eqItem = originOf(ctx, sel, (x) => primOf(x)?.type === 'equation');
        const p = eqItem ? primOf(eqItem) : null;
        if (!eqItem || p?.type !== 'equation') return err('Plot which relationship? Select an equation (or what was pulled out of one).');
        const d = p.data;
        const r = tryParse(d.expr);
        if (!r.ast) return err('That equation cannot be read.');
        const inputs = [...referencesOf(r.ast).names].filter((n) => ctx.rep.variables.some((v) => v.name === n && v.kind === 'number'));
        const pickedVar = sel.map(primOf).find((x): x is Extract<Primitive, { type: 'control' }> => x?.type === 'control' && inputs.includes(x.data.variable))?.data.variable;
        const along = (typeof a.var === 'string' && inputs.includes(a.var) ? a.var : pickedVar) ?? inputs[0];
        if (!along && !d.params.length) return err('That equation reads no variable to plot it against.');
        const v = ctx.rep.variables.find((x) => x.name === along);
        const fnExpr = d.params.length === 1 && d.name ? `${d.name}(x)` : S.toText(renameAst(r.ast, along, 'x'));
        const used = taken(ctx);
        const label = d.name || 'y';
        const m = add(used, 'plot', 'p_relationship', {
          text: `${eqItem.text || label} against ${v?.label || along || 'x'}`,
          prim: { type: 'plot', data: { x: { min: v?.min ?? -10, max: v?.max ?? 10, label: v ? `${v.label || along}${v.unit ? ` (${v.unit})` : ''}` : 'x' }, y: { min: 0, max: 10, label, auto: true }, grid: true, series: [{ id: 's1', kind: 'fn', expr: fnExpr, label, style: 'solid' }, ...(along && d.name && !d.params.length ? [{ id: 's2', kind: 'point', x: along, y: d.name, label: 'Now' }] : [])] } },
        });
        return { label: `${label} plotted against ${along || 'x'}, with where it is now: drag ${along || 'it'} and the point moves along the curve`, rep: [m.op, relate(m.id, eqItem.id, 'derives')], layout: { items: placeBeside(ctx, eqItem, [m], 'right') }, result: [repRef(m.id)] };
      },
    },
    {
      id: 'make-interactive',
      title: 'Make it interactive',
      hint: 'Whatever suits it: inputs to drag, coefficients made sliders, an instrument',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const it = one(ctx, a);
        if ('error' in it) return it;
        const p = primOf(it);
        const look = (id: string, args: Args) => commandsByIdLocal(id)?.plan(ctx, args) ?? err('Not available here.');
        if (p?.type === 'control') return look('instrument', { target: repRef(it.id), as: 'scrub' });
        if (p?.type === 'equation') {
          const r = look('extract', { target: repRef(it.id) });
          // nothing to pull out: its numbers become sliders instead
          return 'error' in r ? look('parametrise', {}) : r;
        }
        if (p?.type === 'plot') return readsVariablesHere(ctx, it) ? look('extract', { target: repRef(it.id) }) : look('parametrise', {});
        return err(`${nameOfItem(it)} has nothing to manipulate: an equation, a graph or a variable does.`);
      },
    },
    {
      id: 'expand-item',
      title: 'Expand',
      hint: 'More of it: where it comes from, where it is used, what can be done',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const sel = ctx.selection[0];
        if (sel?.startsWith('g:')) return commandsByIdLocal('expand')?.plan(ctx, { target: sel }) ?? err('Not available here.');
        const it = one(ctx, a);
        if ('error' in it) return it;
        return { label: `${nameOfItem(it)}, expanded`, ui: [{ do: 'inspect', ref: repRef(it.id) }], result: [repRef(it.id)] };
      },
    },
    {
      id: 'prefs',
      title: 'Canvas preferences',
      hint: 'Motion, sound, background, snapping, connections',
      needs: 'none',
      available: () => false,
      plan(_ctx, a) {
        const patch: Record<string, unknown> = a.patch && typeof a.patch === 'object' ? { ...(a.patch as Record<string, unknown>) } : {};
        for (const k of ['motion', 'sound', 'background', 'snapping', 'relations']) if (a[k] !== undefined) patch[k] = a[k];
        if (!Object.keys(patch).length) return err('Change what about how the canvas looks or moves?');
        const words: string[] = [];
        if (patch.motion) words.push(patch.motion === 'reduced' ? 'motion reduced' : patch.motion === 'subtle' ? 'motion subtle' : patch.motion === 'system' ? 'motion as the system sets' : 'full motion');
        if (patch.sound !== undefined) words.push(patch.sound ? 'small sounds on' : 'sounds off');
        if (patch.background) words.push(`${patch.background === 'graph' ? 'graph paper' : patch.background === 'iso' ? 'an isometric grid' : patch.background} background`);
        if (patch.snapping !== undefined) words.push(patch.snapping ? 'snapping on' : 'snapping off');
        if (patch.relations) words.push(patch.relations === 'all' ? 'connections always shown' : 'connections quiet until needed');
        return { label: `On this device: ${words.join(', ')}`, ui: [{ do: 'prefs', patch }] };
      },
    },
    {
      id: 'playback',
      title: 'Play',
      hint: 'Play, pause, step, speed or reset what plays',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const action = String(a.action ?? 'play');
        let name: string | undefined;
        const it = one(ctx, a);
        if (!('error' in it)) {
          const p = primOf(it);
          if (p?.type === 'control') name = p.data.variable;
        }
        return { label: 'Playback', ui: [{ do: 'playback', action, ...(name ? { name } : {}), ...(typeof a.speed === 'number' ? { speed: a.speed } : {}) }] };
      },
    },
    {
      id: 'ghost',
      title: 'Show another state faintly',
      hint: 'A frozen version, or before the last change, drawn over this one',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const of = String(a.of ?? '');
        if (!of || of === 'off') return { label: 'No ghost drawn', ui: [{ do: 'ghost', of: null }] };
        if (of === 'previous') return { label: 'Before the last change, drawn faintly', ui: [{ do: 'ghost', of: 'previous' }] };
        const sc = (ctx.scenarios ?? []).filter((s) => of === 'frozen' ? /^Frozen/.test(s.name) : s.name.toLowerCase().includes(of.toLowerCase())).slice(-1)[0] ?? (ctx.scenarios ?? []).slice(-1)[0];
        if (!sc) return err('There is no other version to draw: freeze this one first (“freeze this model”).');
        return { label: `${sc.name}, drawn faintly over the live model`, ui: [{ do: 'ghost', of: sc.id }] };
      },
    },
  ];
}

// ── small helpers the commands share ────────────────────────────────

let LOOKUP: ((id: string) => { plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } } | undefined) | null = null;
/** The engine's own lookup, given once it is built (so these commands can hand over to one another). */
export function setCommandLookup(f: typeof LOOKUP) {
  LOOKUP = f;
}
const commandsByIdLocal = (id: string) => LOOKUP?.(id);
/** Another command by id, for commands defined elsewhere that hand an operation back to one of these. */
export const lookupCommand = (id: string) => LOOKUP?.(id);

const compOf = (ctx: WorkspaceCtx) => compositionOf(ctx.rep);

function valueOfMetric(ctx: WorkspaceCtx, it: RepItem): number | null {
  if (it.kind !== 'metric' || !it.expr) return null;
  const v = valuesOf(ctx.rep).values[`metric:${it.id}`];
  return Number.isFinite(v) ? v : null;
}

/** What the selected things came from (a variable pulled out of an equation, a graph derived from one): followed
 *  along "part of" and "derived from", for "the original" and "the relationship". */
export function originOf(ctx: WorkspaceCtx, items: readonly RepItem[], want: (it: RepItem) => boolean): RepItem | null {
  for (const it of items) if (want(it)) return it;
  for (const it of items)
    for (const r of ctx.rep.relations)
      if (r.from === it.id && (r.kind === 'part_of' || r.kind === 'derives')) {
        const t = itemById(ctx.rep, r.to);
        if (t && want(t)) return t;
      }
  return null;
}

const readsVariablesHere = (ctx: WorkspaceCtx, it: RepItem) => capabilitiesFor([it], compOf(ctx)).includes('animate');

/** Whether primitive q reads what p provides (a variable p's control drives, a name p's equation defines). */
function dependsOn(q: Primitive, p: Primitive): boolean {
  const provided = p.type === 'control' ? p.data.variable : p.type === 'equation' ? p.data.name : '';
  if (!provided) return false;
  const exprs = q.type === 'equation' ? [q.data.expr] : q.type === 'plot' ? q.data.series.flatMap((s) => (s.kind === 'fn' ? [s.expr] : s.kind === 'point' ? [s.x, s.y] : [])) : [];
  return exprs.some((e) => {
    const r = tryParse(e);
    return !!r.ast && referencesOf(r.ast).names.has(provided);
  });
}

/** A name renamed throughout a tree. */
export function renameAst(n: Ast, from: string, to: string): Ast {
  switch (n.t) {
    case 'id':
      return n.n === from ? { ...n, n: to } : n;
    case 'un':
      return { ...n, a: renameAst(n.a, from, to) };
    case 'bin':
      return { ...n, a: renameAst(n.a, from, to), b: renameAst(n.b, from, to) };
    case 'call':
      return { ...n, args: n.args.map((x) => renameAst(x, from, to)) };
    default:
      return n;
  }
}
