// lib/new-logos/engine/geometry-commands.ts — FROM THE PLANE INTO SPACE: turning a curve into a solid, slicing a
// solid with a plane, and showing a thing in 3D — the same commands the Omnibox, the action bar and the assistant use.
//
//   revolve   a function y = f(x) turned about the x-axis: a solid whose bounds and sweep are variables, with its volume
//             as a living equation, V = π∫f(x)² dx (the expression language's integral, worked out as values change)
//   slice     a plane perpendicular to an axis, at a position that is a variable; the cross-section it cuts is
//             measured, and for the simple solids its area is an equation too
//   to-3d     a circle becomes a sphere of the same radius; z = f(x, y) becomes a surface; a curve becomes a solid of
//             revolution
//
// Nothing here works out a number: it writes expressions over the model's variables, and the model works them out.
//
// Pure: no I/O.

import { referencesOf, renameIn, tryParse } from '../expr';
import { evaluateScope, evalIn } from '../compose';
import { compositionOf, itemById, type RepItem } from '../representation';
import type { RepOp } from '../representation-ops';
import { repRef } from '../rep-layout';
import type { Axis3, Primitive, PrimitiveOf } from '../primitives';
import { evalSolid } from '../space';
import { add, freshName, many, modelOp, namesTaken, one, originOf, placeBeside, primOf, relate, taken } from './manipulate-commands';
import type { WorkspaceCtx } from './resolve';

type Args = Record<string, unknown>;
type Ui = { do: string; [k: string]: unknown };
type Plan = { label: string; rep?: RepOp[]; layout?: { items: Record<string, { x: number; y: number }> }; result?: string[]; ui?: Ui[] };
type Def = { id: string; title: string; hint: string; needs: 'none'; available: (ctx: WorkspaceCtx, sel: { items: RepItem[] }) => boolean; plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } };
const err = (error: string) => ({ error });
const num = (v: unknown): number | null => (v === undefined || v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

let lookup: (id: string) => { plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } } | undefined = () => undefined;
/** How these commands reach the others (the template that makes a solid), set where the registry is assembled. */
export const setGeometryLookup = (f: typeof lookup) => (lookup = f);

/** The function a thing draws, in x: a graph's first curve, an equation f(x) = … or y = …, or the words given. */
function functionOf(ctx: WorkspaceCtx, it: RepItem | null, words?: string): { expr: string; from: RepItem | null; range?: [number, number] } | { error: string } {
  if (words) {
    const src = words.replace(/^\s*(?:y|f\(x\))\s*=\s*/i, '').trim();
    const r = tryParse(src);
    if (!r.ast) return err(`That function cannot be read: ${r.error}`);
    return { expr: src, from: null };
  }
  if (!it) return err('Turn which function? Select a graph or an equation, or say it: “revolve y = sqrt(x) about the x-axis”.');
  const p = primOf(it);
  if (p?.type === 'plot') {
    const s = p.data.series.find((x) => x.kind === 'fn');
    if (!s || s.kind !== 'fn') return err('That graph has no function y = f(x) to turn.');
    return { expr: s.expr, from: it, range: [p.data.x.min, p.data.x.max] };
  }
  if (p?.type === 'equation') {
    const d = p.data;
    if (d.params.length === 1 && d.name) return { expr: `${d.name}(x)`, from: it };
    const r = tryParse(d.expr);
    if (!r.ast) return err('That equation cannot be read.');
    if (!referencesOf(r.ast).names.has('x')) return err(`${d.name || 'That equation'} is not a function of x.`);
    return { expr: d.expr, from: it };
  }
  return err(`${it.text || 'That'} is not a function to turn into a solid: select a graph or an equation.`);
}

/** The space meant: named or selected, else the only one in the workspace. */
function spaceOf(ctx: WorkspaceCtx, a: Args): { it: RepItem; p: PrimitiveOf<'space'> } | { error: string } {
  const picked = typeof a.target === 'string' || ctx.selection.length ? one(ctx, a) : err('none');
  const isSpace = (x: RepItem) => primOf(x)?.type === 'space';
  let it = !('error' in picked) && isSpace(picked) ? picked : null;
  if (!it && !('error' in picked)) it = originOf(ctx, [picked], isSpace) ?? ctx.rep.items.find((x) => isSpace(x) && ctx.rep.relations.some((r) => (r.from === x.id && r.to === picked.id) || (r.to === x.id && r.from === picked.id))) ?? null;
  if (!it) {
    const all = ctx.rep.items.filter(isSpace);
    if (all.length === 1) it = all[0];
    else return err(all.length ? 'Slice which 3D view? Select it first.' : 'There is no solid here to slice: make one first (“make a sphere with radius 2”).');
  }
  return { it, p: primOf(it) as PrimitiveOf<'space'> };
}

const AXIS_WORD: Record<Axis3, string> = { x: 'x', y: 'y', z: 'z' };

export function GEOMETRY_COMMANDS(): Def[] {
  return [
    {
      id: 'revolve',
      title: 'Revolve',
      hint: 'Turn a function about the x-axis: a solid, with its volume',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        if (a.axis === 'y') return err('Turning about the y-axis is not drawn here yet; about the x-axis it is (“rotate this around the x-axis”).');
        const sel = typeof a.expr === 'string' && a.expr.trim() ? null : (() => {
          const o = one(ctx, a);
          return 'error' in o ? null : o;
        })();
        const fnOf = functionOf(ctx, sel, typeof a.expr === 'string' && a.expr.trim() ? a.expr : undefined);
        if ('error' in fnOf) return fnOf;
        const used = taken(ctx);
        const names = namesTaken(ctx);
        // the function in x, with the model's names as they are
        const lo0 = num(a.from) ?? (fnOf.range ? Math.max(fnOf.range[0], 0) : 0);
        const hi0 = num(a.to) ?? (fnOf.range ? Math.min(fnOf.range[1], Math.max(lo0 + 1, 4)) : 2);
        if (!(hi0 > lo0)) return err('From where to where? The second bound must be larger than the first.');
        const xa = freshName(names, 'x_a'), xb = freshName(names, 'x_b'), turn = freshName(names, 'turn'), V = freshName(names, 'V');
        const span = Math.max(1, hi0 - lo0);
        const vA = add(used, 'variable', 'p_from', { name: xa, value: lo0, min: Math.min(lo0, lo0 - span), max: hi0, step: 0.1, text: 'From x =' });
        const vB = add(used, 'variable', 'p_to', { name: xb, value: hi0, min: lo0, max: Math.max(hi0, hi0 + span), step: 0.1, text: 'To x =' });
        const vT = add(used, 'variable', 'p_turn', { name: turn, value: 1, min: 0, max: 1, step: 0.01, text: 'How much of a full turn', control: 'time' });
        const extent = Math.max(2, Math.ceil(Math.max(Math.abs(lo0), Math.abs(hi0)) * 1.1));
        const sp = add(used, 'space', 'p_revolved', {
          text: `y = ${fnOf.expr}, turned about the x-axis`,
          prim: { type: 'space', data: { solids: [{ id: 's1', kind: 'revolve', label: '', expr: fnOf.expr, x0: xa, x1: xb, turn, axis: 'x', style: 'solid' }], slice: null, view: 'iso', axes: true, extent } },
        });
        const eq = add(used, 'equation', 'p_volume', { expr: `${V} = pi * integral((${fnOf.expr})^2, x, ${xa}, ${xb})`, text: 'Volume of the solid (a full turn): π∫f(x)² dx' });
        const met = add(used, 'metric', 'm_volume', { text: 'Volume', expr: V, basis: 'derived' });
        const made = [sp, eq, met, vA, vB, vT];
        const ops: RepOp[] = [...made.map((m) => m.op), relate(met.id, eq.id, 'derives'), relate(eq.id, sp.id, 'derives')];
        if (fnOf.from) ops.push(relate(sp.id, fnOf.from.id, 'derives'));
        const near = fnOf.from;
        return {
          label: `y = ${fnOf.expr} turned about the x-axis, from x = ${lo0} to ${hi0}: its volume V = π∫f(x)² dx follows the bounds as you drag them — play the turn to watch it sweep`,
          rep: ops,
          ...(near ? { layout: { items: placeBeside(ctx, near, made, 'right') } } : {}),
          result: [repRef(sp.id)],
          ui: [{ do: 'focus', ref: repRef(sp.id), refs: made.map((m) => repRef(m.id)), top: true }],
        };
      },
    },
    {
      id: 'slice',
      title: 'Slice',
      hint: 'A plane through a solid, and the cross-section it cuts',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const s = spaceOf(ctx, a);
        if ('error' in s) return s;
        const axis: Axis3 = a.axis === 'x' || a.axis === 'y' ? a.axis : 'z';
        const scope = evaluateScope(compositionOf(ctx.rep));
        const ev = (src: string, locals?: Record<string, number>) => evalIn(scope, src, locals);
        const solids = s.p.data.solids.map((x) => evalSolid(x, ev)).filter((x) => !x.error && x.style !== 'ghost');
        const main = solids.find((x) => x.kind !== 'plane' && x.kind !== 'vector' && x.kind !== 'point');
        if (!main) return err('There is nothing in that view a plane can cut.');
        const k = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
        const middle = (main.kind === 'cylinder' || main.kind === 'cone' || main.kind === 'prism') && axis === 'z' ? main.pos[2] + main.dims.h / 2 : main.kind === 'revolve' ? (main.dims.x0 + main.dims.x1) / 2 : main.pos[k];
        const at0 = num(a.at) ?? Math.round(middle * 10) / 10;
        const ext = s.p.data.extent;
        const used = taken(ctx);
        const names = namesTaken(ctx);
        const pos = freshName(names, `${AXIS_WORD[axis]}_s`);
        const v = add(used, 'variable', 'p_slice', { name: pos, value: at0, min: Math.min(-ext, at0), max: Math.max(ext, at0), step: 0.05, text: `Slice at ${axis} =` });
        const ops: RepOp[] = [v.op, modelOp([{ op: 'update', id: s.p.id, data: { ...s.p.data, slice: { axis, at: pos } } }])];
        const made = [v];
        // for the simple solids standing at the origin, the area as an equation too (so it can be graphed and dragged)
        const sol = s.p.data.solids.find((x) => x.id === main.id);
        const atOrigin = sol && !sol.x && !sol.y && !sol.z;
        const area: string | null = !sol || !atOrigin ? null
          : main.kind === 'sphere' && sol.r ? `pi * max(0, (${sol.r})^2 - ${pos}^2)`
          : main.kind === 'cylinder' && axis === 'z' && sol.r && sol.h ? `pi * (${sol.r})^2 * (${pos} >= 0 && ${pos} <= ${sol.h})`
          : main.kind === 'cone' && axis === 'z' && sol.r && sol.h ? `pi * ((${sol.r}) * (1 - ${pos} / (${sol.h})))^2 * (${pos} >= 0 && ${pos} <= ${sol.h})`
          : main.kind === 'cube' && sol.a ? `(${sol.a})^2 * (abs(${pos}) <= (${sol.a}) / 2)`
          : main.kind === 'revolve' && axis === 'x' && sol.expr && sol.x0 && sol.x1 && !/\bt\b/.test(sol.expr) ? `pi * (${renameIn(sol.expr, 'x', pos)})^2 * (${pos} >= ${sol.x0} && ${pos} <= ${sol.x1})`
          : null;
        if (area) {
          const A = freshName(names, 'A_s');
          const eq = add(used, 'equation', `p_${A}`, { expr: `${A} = ${area}`, text: `Area of the cross-section at ${axis} = ${pos}` });
          ops.push(eq.op, relate(eq.id, s.it.id, 'derives'));
          made.push(eq);
        }
        return {
          label: `Sliced at ${axis} = ${at0}: drag ${pos} to move the plane, and the cross-section's area follows${area ? ' (an equation beside it, too)' : ''}`,
          rep: ops,
          layout: { items: placeBeside(ctx, s.it, made, 'right') },
          result: [repRef(s.it.id)],
          ui: [{ do: 'select', refs: [repRef(s.it.id)] }],
        };
      },
    },
    {
      id: 'to-3d',
      title: 'Show in 3D',
      hint: 'A circle as a sphere, z = f(x, y) as a surface, a curve as a solid of revolution',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const named = typeof a.target === 'string' && /^r:/.test(a.target) ? one(ctx, a) : null;
        const it = named && !('error' in named) ? named : (many(ctx, { refs: ctx.selection })[0] ?? null);
        const modelOf = lookup('model-of');
        if (!modelOf) return err('Nothing here can make solids.');
        const hasRadius = ctx.rep.variables.some((v) => v.name === 'r' || /radius/i.test(v.label ?? ''));
        const p: Primitive | null = it ? primOf(it) : null;
        // a circle (a curve r·cos t, r·sin t, or anything reading the radius): a sphere of the same radius
        const isCircle = p?.type === 'plot' && p.data.series.some((s) => s.kind === 'param' && /cos\(t\)/.test(s.x) && /sin\(t\)/.test(s.y));
        if ((isCircle || (!it && hasRadius) || a.solid === 'sphere') && hasRadius) return modelOf.plan(ctx, { model: 'solid', solid: 'sphere', same: true });
        if (p?.type === 'equation') {
          const r = tryParse(p.data.expr);
          const reads = r.ast ? referencesOf(r.ast).names : new Set<string>();
          if (p.data.params.length === 2 || (reads.has('x') && reads.has('y'))) return modelOf.plan(ctx, { model: 'solid', solid: 'surface', expr: p.data.params.length === 2 && p.data.name ? `${p.data.name}(x, y)` : p.data.expr });
        }
        if (p?.type === 'plot' || p?.type === 'equation') return lookup('revolve')?.plan(ctx, { target: repRef(it!.id) }) ?? err('Nothing here can turn a curve into a solid.');
        return err('Show what in 3D? A circle (as a sphere with the same radius), z = f(x, y) (as a surface), or a curve (turned into a solid).');
      },
    },
    {
      id: 'ink',
      title: 'Draw',
      hint: 'Freehand marks on the canvas: a pen, an eraser',
      needs: 'none',
      available: () => false,
      plan(_ctx, a) {
        const mode = a.mode === 'erase' ? 'erase' : a.mode === 'off' ? 'off' : 'pen';
        return { label: mode === 'pen' ? 'Drawing: the pointer draws on the canvas (Esc or Done to stop)' : mode === 'erase' ? 'The eraser: pass over a mark to rub it out' : 'Stopped drawing', ui: [{ do: 'ink', mode }] };
      },
    },
    {
      id: 'ink-clear',
      title: 'Clear the ink',
      hint: 'Take away every freehand mark here (undoable)',
      needs: 'none',
      available: () => false,
      plan(ctx) {
        const ids = (ctx.layout.ink ?? []).map((s) => s.id);
        if (!ids.length) return err('There is no ink here to clear.');
        return { label: `Cleared the ink (${ids.length} mark${ids.length === 1 ? '' : 's'})`, layout: { ink: { remove: ids } } as never };
      },
    },
  ];
}

/** Whether an item is a 3D space (for the registry and the Omnibox). */
export const isSpace = (ctx: WorkspaceCtx, ref: string) => {
  const it = itemById(ctx.rep, ref.replace(/^r:/, ''));
  return !!it && primOf(it)?.type === 'space';
};
