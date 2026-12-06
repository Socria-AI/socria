// lib/new-logos/models/templates.ts — LIVING MODELS of the systems a first- and second-year course studies.
//
// Not a separate application per course: each model is built from the same shared parts every workspace has —
// variables (sliders, with units and ranges), equations (named definitions the reactive scope recomputes), measures,
// plots (functions, points that can be dragged, shaded regions, curves, vectors) and the assumptions the model rests
// on, as components the person can question. So changing a tax, a launch angle or a load updates every dependent
// quantity at once, on the person's own device, with no request to the assistant. A model's names never collide with
// names already in the workspace (they are renamed, everywhere they appear).
//
// Where a course asks the student to reason before seeing the answer (statics reactions, related rates), the model
// sets up the problem and the checks, and leaves the solving to them unless they ask for it.
//
// Pure: no I/O.

import { renameIn } from '../expr';
import type { RepOp } from '../representation-ops';
import { CHEM, balance, formulaMass, type Balanced } from './chemistry';
import { binarySearchTrace, sortTrace, worstComparisons, type SortAlgorithm } from './algorithms';
import type { Formula } from './formulas';

export interface BuiltModel {
  /** what was made, in words */
  label: string;
  ops: RepOp[];
  /** the component to look at first */
  focus: string;
  /** the parts that carry this level of the question (its meaningful controls, the relationship asked about): never
   *  folded away when the rest of a kind is */
  primary?: string[];
  /** the template's parts already on the canvas when it evolves one there (their ids): new parts go beside them */
  evolves?: string[];
}
export interface ModelCtx {
  /** names already used in the workspace (variables and equation names) */
  taken: ReadonlySet<string>;
  /** the names an evolving model's parts already have on the canvas (template name → name there) */
  fixed?: ReadonlyMap<string, string>;
}

type Item = Record<string, unknown>;
const add = (item: Item): RepOp => ({ op: 'add', item } as RepOp);
const rel = (from: string, to: string, kind: string): RepOp => ({ op: 'relate', from, to, kind, status: 'established' } as RepOp);

/** Rename a model's names where the workspace already uses them, in every expression of every operation. */
function settle(ops: RepOp[], names: string[], taken: ReadonlySet<string>, fixed?: ReadonlyMap<string, string>): RepOp[] {
  const map = new Map<string, string>();
  const used = new Set(taken);
  // names an evolving model already has on the canvas keep the names they were given there
  for (const [n, to] of fixed ?? []) {
    if (n !== to) map.set(n, to);
    used.add(to);
  }
  for (const n of names) {
    if (fixed?.has(n)) continue;
    if (!used.has(n)) {
      used.add(n);
      continue;
    }
    let k = 2;
    while (used.has(`${n}${k}`)) k++;
    map.set(n, `${n}${k}`);
    used.add(`${n}${k}`);
  }
  if (!map.size) return ops;
  const renameAll = (e: string) => [...map].reduce((acc, [a, b]) => renameIn(acc, a, b), e);
  // an equation "Q = …" is renamed side by side (the expression language has no "=")
  const re = (s: unknown) => {
    if (typeof s !== 'string') return s;
    const k = s.search(/(?<![<>!=])=(?!=)/);
    return k > 0 ? `${renameAll(s.slice(0, k).trim())} = ${renameAll(s.slice(k + 1).trim())}` : renameAll(s);
  };
  const fix = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(o))
        out[k] = ['expr', 'x', 'y', 'top', 'bottom', 'from', 'to', 't0', 't1', 'formula', 'f', 'x0', 'y0', 'x1', 'y1', 'r', 'h', 'a', 'w', 'd', 'n', 'z', 'tx', 'ty', 'tz', 'turn', 'at'].includes(k)
          ? re(x)
          : ['ys', 'hi'].includes(k) && Array.isArray(x)
            ? x.map(re)
            : k === 'name' && typeof x === 'string' && map.has(x)
              ? map.get(x)
              : fix(x);
      return out;
    }
    return v;
  };
  return ops.map((o) => (o.op === 'add' ? ({ ...o, item: fix((o as { item: Item }).item) } as RepOp) : o));
}

const V = (id: string, name: string, value: number, min: number, max: number, text: string, unit?: string, step?: number): RepOp => add({ id, kind: 'variable', name, value, min, max, text, ...(unit ? { unit } : {}), ...(step ? { step } : {}) });
const EQ = (id: string, expr: string, text = ''): RepOp => add({ id, kind: 'equation', expr, text });
const MET = (id: string, text: string, expr: string, unit?: string): RepOp => add({ id, kind: 'metric', text, expr, basis: 'derived', ...(unit ? { unit } : {}) });
const PLOT = (id: string, text: string, data: Item): RepOp => add({ id, kind: 'plot', text, prim: { type: 'plot', data: { grid: true, ...data } } });
const ASSUME = (id: string, text: string): RepOp => add({ id, kind: 'assumption', text, status: 'held' });
const Q = (id: string, text: string): RepOp => add({ id, kind: 'unknown', text });
const NOTE = (id: string, text: string): RepOp => add({ id, kind: 'caveat', text, weight: 'note' });
const fn = (expr: string, label = '', style = 'solid') => ({ kind: 'fn', expr, label, style });
const pt = (x: string, y: string, label = '') => ({ kind: 'point', x, y, label });
const area = (top: string, bottom: string, from: string, to: string, label: string) => ({ kind: 'area', top, bottom, from, to, label });
const path = (pts: [string, string][], opts: { closed?: boolean; arrow?: boolean; label?: string; style?: string } = {}) => ({ kind: 'path', pts: pts.map(([x, y]) => ({ x, y })), closed: !!opts.closed, arrow: !!opts.arrow, label: opts.label ?? '', style: opts.style ?? 'solid' });

// ── microeconomics: a market, built up as far as the question goes ──

/**
 * A market is built as far as the question goes, and no further: supply and demand meeting at an equilibrium; demand
 * shifting, with where it was drawn dashed; a tax, with what buyers pay and sellers keep; and only when asked, the
 * welfare measures (surpluses and the deadweight loss). Asked again for more, the market already on the canvas is
 * extended in place (`have`): what is there keeps its values and the person's changes, the curves gain what is new.
 */
export type MarketFeature = 'shift' | 'tax' | 'welfare';
export const MARKET_LEVELS = ['basic', 'shift', 'tax', 'welfare'] as const;
export type MarketLevel = (typeof MARKET_LEVELS)[number];
export const featuresOf = (level: MarketLevel): MarketFeature[] => (level === 'shift' ? ['shift'] : level === 'tax' ? ['tax'] : level === 'welfare' ? ['tax', 'welfare'] : []);

/** The market template's components, by id, with the name each defines (what evolving a market reads back). */
export const MARKET_IDS: Record<string, string> = {
  p_mktA: 'a', p_mktB: 'b', p_mktC: 'c', p_mktD: 'd', p_mktS: 'shift', p_mktT: 'tax',
  p_mktQ0: 'Q0', p_mktQ: 'Q', p_mktPb: 'Pb', p_mktPs: 'Ps', p_mktRev: 'revenue', p_mktCS: 'CS', p_mktPS: 'PS', p_mktDWL: 'DWL',
  m_mkt_pb: '', m_mkt_ps: '', m_mkt_q: '', m_mkt_rev: '', m_mkt_dwl: '', p_mktPlot: '', a_mkt_linear: '', a_mkt_comp: '', c_mkt_incidence: '', c_mkt_nowedge: '',
};

export function market(
  o: { tax?: number; on?: 'sellers' | 'buyers'; level?: MarketLevel; features?: MarketFeature[]; shift?: number; have?: ReadonlySet<string> } = {},
  ctx: ModelCtx
): BuiltModel {
  const level: MarketLevel = o.level ?? (o.tax !== undefined ? 'tax' : 'basic');
  const f = new Set<MarketFeature>([...featuresOf(level), ...(o.features ?? [])]);
  if (o.shift !== undefined) f.add('shift');
  if (f.has('welfare')) f.add('tax');
  const shift = f.has('shift');
  const taxed = f.has('tax');
  const welfare = f.has('welfare');
  const tax = o.tax ?? (taxed ? 10 : 0);
  const on = o.on ?? 'sellers';
  const have = o.have ?? new Set<string>();
  const D = shift ? 'a + shift - b*x' : 'a - b*x';
  const intercept = shift ? 'a + shift' : 'a';
  const ops: RepOp[] = [
    V('p_mktA', 'a', 100, 20, 200, 'Demand: price at which nobody buys', '$'),
    V('p_mktB', 'b', 1, 0.1, 5, 'Demand: how steeply price falls per unit', '$', 0.05),
    V('p_mktC', 'c', 10, 0, 100, 'Supply: lowest price sellers accept', '$'),
    V('p_mktD', 'd', 1, 0.1, 5, 'Supply: how steeply price rises per unit', '$', 0.05),
    ...(shift ? [V('p_mktS', 'shift', o.shift ?? 20, -60, 60, 'Shift in demand: more (or less) wanted at every price', '$')] : []),
    ...(taxed ? [V('p_mktT', 'tax', tax, 0, 60, `Tax per unit (collected from ${on})`, '$', 0.5)] : []),
    ...(taxed ? [EQ('p_mktQ0', `Q0 = max(0, (${intercept} - c) / (b + d))`, 'Quantity with no tax')] : []),
    EQ('p_mktQ', `Q = max(0, (${intercept} - c${taxed ? ' - tax' : ''}) / (b + d))`, taxed ? 'Quantity traded' : 'Equilibrium quantity'),
    EQ('p_mktPb', `Pb = ${intercept} - b * Q`, taxed ? 'Price buyers pay' : 'Equilibrium price'),
    ...(taxed ? [EQ('p_mktPs', 'Ps = Pb - tax', 'Price sellers keep'), EQ('p_mktRev', 'revenue = tax * Q', 'Tax revenue')] : []),
    ...(welfare ? [EQ('p_mktCS', `CS = (${intercept} - Pb) * Q / 2`, 'Consumer surplus'), EQ('p_mktPS', 'PS = (Ps - c) * Q / 2', 'Producer surplus'), EQ('p_mktDWL', 'DWL = tax * (Q0 - Q) / 2', 'Deadweight loss')] : []),
    MET('m_mkt_pb', taxed ? 'Buyers pay' : 'Price', 'Pb', '$'),
    ...(taxed ? [MET('m_mkt_ps', 'Sellers keep', 'Ps', '$')] : []),
    MET('m_mkt_q', 'Quantity', 'Q'),
    ...(taxed ? [MET('m_mkt_rev', 'Tax revenue', 'revenue', '$')] : []),
    ...(welfare ? [MET('m_mkt_dwl', 'Deadweight loss', 'DWL', '$')] : []),
    PLOT('p_mktPlot', taxed ? 'The market' : shift ? 'Supply and demand: demand shifts' : 'Supply and demand', {
      x: { min: 0, max: 110, label: 'Quantity' },
      y: { min: 0, max: 110, label: 'Price ($)', auto: false },
      series: [
        ...(shift ? [fn('a - b*x', 'Demand before', 'dashed')] : []),
        fn(D, 'Demand'),
        fn('c + d*x', 'Supply'),
        ...(taxed ? [fn('c + d*x + tax', 'Supply with the tax', 'dashed')] : []),
        ...(welfare ? [area(D, 'Pb', '0', 'Q', 'Consumer surplus'), area('Ps', 'c + d*x', '0', 'Q', 'Producer surplus')] : []),
        ...(taxed ? [area('Pb', 'Ps', '0', 'Q', 'Tax revenue')] : []),
        ...(welfare ? [area(D, 'c + d*x', 'Q', 'Q0', 'Deadweight loss')] : []),
        pt('Q', 'Pb', taxed ? 'Buyers' : 'Equilibrium'),
      ],
    }),
    ...(taxed
      ? [
          ASSUME('a_mkt_linear', 'Demand and supply are straight lines'),
          ASSUME('a_mkt_comp', 'The market is competitive: no buyer or seller sets the price'),
          NOTE('c_mkt_incidence', 'Who bears a tax depends on the slopes, not on who hands it over: try moving b and d.'),
          rel('a_mkt_linear', 'p_mktQ', 'supports'),
          rel('a_mkt_comp', 'p_mktQ', 'supports'),
        ]
      : []),
    ...(welfare && tax === 0 && !have.has('p_mktT') ? [NOTE('c_mkt_nowedge', 'With no tax there is no deadweight loss: move the tax to see it open up.')] : []),
  ];
  const names = ['a', 'b', 'c', 'd', ...(shift ? ['shift'] : []), ...(taxed ? ['tax', 'Q0'] : []), 'Q', 'Pb', ...(taxed ? ['Ps', 'revenue'] : []), ...(welfare ? ['CS', 'PS', 'DWL'] : [])];
  const label = welfare
    ? 'What the tax costs: what buyers and sellers keep, the revenue raised, and the trades that no longer happen'
    : taxed
      ? `A $${tax} tax on ${on}: who bears it depends on the slopes, not on who hands it over`
      : shift
        ? 'Demand shifts: the dashed line is where it was; the equilibrium moves along supply'
        : 'Supply and demand: the market settles where the two curves cross';
  const primary = welfare ? ['p_mktT', 'p_mktB', 'p_mktD', 'p_mktDWL'] : taxed ? ['p_mktT'] : shift ? ['p_mktS'] : [];
  return { label, ops: evolveIn(settle(ops, names, ctx.taken, ctx.fixed), have), focus: 'p_mktPlot', primary, ...(have.size ? { evolves: [...have] } : {}) };
}

/**
 * A template's operations, applied to the parts of it already on the canvas: what is there is left as it is (its
 * values, the person's changes), except that a plot's curves and an equation's relationship are revised in place to
 * what the template now draws, and a measure's name follows. Nothing is added twice.
 */
function evolveIn(ops: RepOp[], have: ReadonlySet<string>): RepOp[] {
  if (!have.size) return ops;
  const out: RepOp[] = [];
  for (const o of ops) {
    if (o.op !== 'add') {
      out.push(o);
      continue;
    }
    const item = (o as { item: Item }).item;
    const id = String(item.id);
    if (!have.has(id)) {
      out.push(o);
      continue;
    }
    if (item.kind === 'plot') {
      const data = ((item.prim as Item | undefined)?.data ?? {}) as Item;
      out.push({ op: 'model', ops: [{ op: 'update', id, data: { series: data.series } }] } as RepOp);
      out.push({ op: 'update', id, set: { text: item.text } } as RepOp);
    } else if (item.kind === 'equation') {
      const expr = String(item.expr ?? '');
      const k = expr.indexOf('=');
      if (k > 0) out.push({ op: 'model', ops: [{ op: 'update', id, data: { name: expr.slice(0, k).trim(), params: [], expr: expr.slice(k + 1).trim() } }] } as RepOp);
      if (item.text) out.push({ op: 'update', id, set: { text: item.text } } as RepOp);
    } else if (item.kind === 'metric') out.push({ op: 'update', id, set: { text: item.text } } as RepOp);
    // variables, assumptions and notes already there are left exactly as they are
  }
  return out;
}

// ── macroeconomics: aggregate demand and supply ─────────────────────

export function adas(o: { shock?: 'rate' | 'spending' } = {}, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_adA', 'A0', 200, 100, 300, 'Autonomous demand (where the AD line starts)'),
    V('p_adG', 'G', 0, -50, 50, 'Change in government spending'),
    V('p_adR', 'r', 3, 0, 12, 'Policy interest rate', '%', 0.25),
    V('p_adK', 'k', 6, 0, 15, 'How strongly demand falls per point of interest'),
    V('p_adAl', 'alpha', 1, 0.2, 3, 'Slope of AD', '', 0.05),
    V('p_adPe', 'Pe', 100, 50, 150, 'Expected price level'),
    V('p_adBe', 'beta', 0.5, 0.1, 2, 'Slope of short-run AS', '', 0.05),
    V('p_adYp', 'Yp', 100, 50, 150, 'Potential output (long-run AS)'),
    EQ('p_adAD', 'D = A0 + G - k * r', 'Where AD sits (shifted by spending and interest rates)'),
    EQ('p_adY', 'Y = (D - Pe + beta * Yp) / (alpha + beta)', 'Short-run output'),
    EQ('p_adP', 'P = D - alpha * Y', 'Short-run price level'),
    EQ('p_adGap', 'gap = Y - Yp', 'Output gap'),
    MET('m_ad_y', 'Output', 'Y'),
    MET('m_ad_p', 'Price level', 'P'),
    MET('m_ad_gap', 'Output gap', 'gap'),
    PLOT('p_adPlot', 'Aggregate demand and supply', {
      x: { min: 40, max: 160, label: 'Output (Y)' },
      y: { min: 40, max: 200, label: 'Price level (P)', auto: false },
      series: [fn('D - alpha*x', 'AD'), fn('Pe + beta*(x - Yp)', 'Short-run AS'), path([['Yp', '40'], ['Yp', '200']], { label: 'Long-run AS', style: 'dashed' }), pt('Y', 'P', 'Short run')],
    }),
    ASSUME('a_ad_model', 'A simplified textbook model: straight AD and short-run AS lines, expectations fixed in the short run'),
    ASSUME('a_ad_rate', 'Higher interest rates lower investment and so shift AD left'),
    NOTE('c_ad_theory', 'These are the model’s implications, not a forecast: other models (and the real economy) can behave differently.'),
    rel('a_ad_rate', 'p_adAD', 'supports'),
  ];
  return { label: `An AD–AS model${o.shock === 'rate' ? ': raise r to see a rate rise' : o.shock === 'spending' ? ': move G to see a fiscal change' : ''}, with its assumptions shown`, ops: settle(ops, ['A0', 'G', 'r', 'k', 'alpha', 'Pe', 'beta', 'Yp', 'D', 'Y', 'P', 'gap'], ctx.taken), focus: 'p_adPlot' };
}

// ── mechanics ───────────────────────────────────────────────────────

export function newton(_o: unknown, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_nwF', 'F', 10, 0, 100, 'Net force', 'N'),
    V('p_nwM', 'm', 2, 0.5, 20, 'Mass', 'kg', 0.5),
    EQ('p_nwA', 'acc = F / m', 'Acceleration (Newton’s second law)'),
    MET('m_nw_a', 'Acceleration', 'acc', 'm/s²'),
    PLOT('p_nwPlot', 'Acceleration against force', { x: { min: 0, max: 100, label: 'Force (N)' }, y: { min: 0, max: 50, label: 'Acceleration (m/s²)', auto: false }, series: [fn('x / m', 'a = F/m'), pt('F', 'acc', 'Now')] }),
    ASSUME('a_nw_net', 'F is the net force, and the mass does not change'),
    rel('a_nw_net', 'p_nwA', 'supports'),
  ];
  return { label: 'Newton’s second law: drag the force or the mass and the acceleration follows', ops: settle(ops, ['F', 'm', 'acc'], ctx.taken), focus: 'p_nwPlot' };
}

export function projectile(o: { v0?: number; angle?: number } = {}, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_prV', 'v0', o.v0 ?? 20, 1, 60, 'Launch speed', 'm/s'),
    V('p_prTh', 'theta', o.angle ?? 45, 0, 90, 'Launch angle', 'deg'),
    V('p_prG', 'g', 9.81, 1, 25, 'Gravity', 'm/s²', 0.01),
    V('p_prH', 'h0', 0, 0, 50, 'Launch height', 'm'),
    V('p_prT', 't', 0.5, 0, 12, 'Time since launch', 's', 0.05),
    EQ('p_prVx', 'vx = v0 * cos(theta * pi / 180)', 'Horizontal velocity'),
    EQ('p_prVy', 'vy = v0 * sin(theta * pi / 180)', 'Initial vertical velocity'),
    EQ('p_prTf', 'T = (vy + sqrt(vy^2 + 2 * g * h0)) / g', 'Time of flight'),
    EQ('p_prR', 'range = vx * T', 'Range'),
    EQ('p_prHm', 'H = h0 + vy^2 / (2 * g)', 'Maximum height'),
    EQ('p_prX', 'xt = vx * min(t, T)', 'Horizontal position now'),
    EQ('p_prY', 'yt = max(0, h0 + vy * min(t, T) - g * min(t, T)^2 / 2)', 'Height now'),
    MET('m_pr_r', 'Range', 'range', 'm'),
    MET('m_pr_h', 'Maximum height', 'H', 'm'),
    MET('m_pr_t', 'Time of flight', 'T', 's'),
    PLOT('p_prPlot', 'The trajectory', {
      x: { min: 0, max: 100, label: 'Distance (m)' },
      y: { min: 0, max: 50, label: 'Height (m)', auto: false },
      series: [
        { kind: 'param', x: 'vx*t', y: 'h0 + vy*t - g*t^2/2', t0: '0', t1: 'T', label: 'Path', style: 'dashed' },
        pt('xt', 'yt', 'Now'),
        path([['xt', 'yt'], ['xt + vx/2', 'yt + (vy - g*min(t, T))/2']], { arrow: true, label: 'Velocity' }),
      ],
    }),
    ASSUME('a_pr_air', 'No air resistance'),
    ASSUME('a_pr_flat', 'Flat ground and constant gravity'),
    rel('a_pr_air', 'p_prR', 'supports'),
    rel('a_pr_flat', 'p_prTf', 'supports'),
  ];
  return { label: 'Projectile motion: change the angle, the speed or the time and the path, range and height follow (no air resistance)', ops: settle(ops, ['v0', 'theta', 'g', 'h0', 't', 'vx', 'vy', 'T', 'range', 'H', 'xt', 'yt'], ctx.taken), focus: 'p_prPlot' };
}

// ── calculus: related rates ─────────────────────────────────────────

export function ladder(o: { reveal?: boolean } = {}, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_ldL', 'L', 5, 1, 10, 'Ladder length', 'm', 0.1),
    V('p_ldX', 'x', 3, 0, 9.9, 'Foot of the ladder from the wall', 'm', 0.05),
    V('p_ldV', 'dxdt', 0.5, 0, 3, 'How fast the foot slides out', 'm/s', 0.05),
    EQ('p_ldY', 'y = sqrt(max(0, L^2 - x^2))', 'Height of the top (from x² + y² = L²)'),
    MET('m_ld_y', 'Height of the top', 'y', 'm'),
    PLOT('p_ldPlot', 'The ladder (drag its foot)', {
      x: { min: 0, max: 10, label: 'Along the ground (m)' },
      y: { min: 0, max: 10, label: 'Up the wall (m)', auto: false },
      series: [path([['0', '0'], ['0', '10']], { label: 'Wall' }), path([['x', '0'], ['0', 'y']], { label: 'Ladder' }), pt('x', '0', 'Foot'), pt('0', 'y', 'Top')],
    }),
    ASSUME('a_ld_rigid', 'The ladder keeps its length, against a vertical wall on level ground'),
    Q('u_ld_rate', 'How fast is the top sliding down when the foot is x metres out? Differentiate x² + y² = L² with respect to time.'),
    rel('u_ld_rate', 'p_ldY', 'about'),
  ];
  if (o.reveal) {
    ops.push(EQ('p_ldDy', 'dydt = -(x / y) * dxdt', 'Rate of the top (from 2x·dx/dt + 2y·dy/dt = 0)'), MET('m_ld_dy', 'Top moves at', 'dydt', 'm/s'));
  }
  return { label: o.reveal ? 'The sliding ladder, with the rate worked out: drag the foot and watch dy/dt' : 'The sliding ladder: drag its foot; the rate is left for you to work out (ask for it when you want it)', ops: settle(ops, ['L', 'x', 'dxdt', 'y', 'dydt'], ctx.taken), focus: 'p_ldPlot' };
}

// ── engineering statics: a simply supported beam ────────────────────

export function beam(o: { solve?: boolean } = {}, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_bmL', 'L', 6, 1, 20, 'Span', 'm', 0.1),
    V('p_bmP', 'P', 10, 0, 100, 'Point load', 'kN', 0.5),
    V('p_bmA', 'a', 2, 0, 20, 'Where the load sits, from the left support', 'm', 0.1),
    V('p_bmW', 'w', 0, 0, 20, 'Uniform load along the beam', 'kN/m', 0.5),
  ];
  if (o.solve) {
    ops.push(EQ('p_bmRA', 'RA = P * (L - a) / L + w * L / 2', 'Left reaction (from moments about B)'), EQ('p_bmRB', 'RB = P * a / L + w * L / 2', 'Right reaction (from moments about A)'));
  } else {
    ops.push(V('p_bmRA', 'RA', 0, 0, 200, 'Your left reaction', 'kN', 0.1), V('p_bmRB', 'RB', 0, 0, 200, 'Your right reaction', 'kN', 0.1), Q('u_bm_find', 'Find R_A and R_B so that both sums below are zero.'));
  }
  ops.push(
    EQ('p_bmFy', 'sumFy = RA + RB - P - w * L', 'Sum of vertical forces (must be 0)'),
    EQ('p_bmMA', 'sumMA = RB * L - P * a - w * L^2 / 2', 'Sum of moments about A (must be 0)'),
    MET('m_bm_fy', 'ΣF_y', 'sumFy', 'kN'),
    MET('m_bm_ma', 'ΣM_A', 'sumMA', 'kN·m'),
    PLOT('p_bmFbd', 'Free-body diagram', {
      x: { min: -1, max: 21, label: 'Along the beam (m)' },
      y: { min: -6, max: 6, label: '', auto: false },
      series: [path([['0', '0'], ['L', '0']], { label: 'Beam' }), path([['a', '4'], ['a', '0.2']], { arrow: true, label: 'P' }), path([['0', '-4'], ['0', '-0.2']], { arrow: true, label: 'R_A' }), path([['L', '-4'], ['L', '-0.2']], { arrow: true, label: 'R_B' })],
    }),
    PLOT('p_bmVM', 'Shear and bending moment', { x: { min: 0, max: 20, label: 'x (m)' }, y: { min: -60, max: 60, label: 'kN, kN·m', auto: true }, series: [fn('if(x <= L, RA - w*x - P*(x > a), 0)', 'Shear V(x)'), fn('if(x <= L, RA*x - w*x^2/2 - P*max(0, x - a), 0)', 'Moment M(x)', 'dashed')] }),
    ASSUME('a_bm_supports', 'A pin at the left and a roller at the right; the beam is rigid and weightless unless w is set'),
    ASSUME('a_bm_static', 'The beam is in static equilibrium (a classroom model, not a structural analysis)'),
    rel('a_bm_static', 'p_bmFy', 'supports'),
  );
  return { label: o.solve ? 'A simply supported beam with its reactions worked out, the equilibrium checks and the shear and moment diagrams' : 'A simply supported beam: set your reactions and the equilibrium checks tell you when they balance', ops: settle(ops, ['L', 'P', 'a', 'w', 'RA', 'RB', 'sumFy', 'sumMA'], ctx.taken), focus: 'p_bmFbd' };
}

// ── circuits ────────────────────────────────────────────────────────

export function resistors(_o: unknown, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_crV', 'Vs', 12, 0, 48, 'Source voltage', 'V', 0.5),
    V('p_crR1', 'R1', 100, 1, 1000, 'R1 (in series)', 'Ω'),
    V('p_crR2', 'R2', 220, 1, 1000, 'R2 (in parallel with R3)', 'Ω'),
    V('p_crR3', 'R3', 330, 1, 1000, 'R3 (in parallel with R2)', 'Ω'),
    EQ('p_crRp', 'Rp = R2 * R3 / (R2 + R3)', 'R2 and R3 in parallel'),
    EQ('p_crReq', 'Req = R1 + Rp', 'Equivalent resistance'),
    EQ('p_crI', 'I = Vs / Req', 'Current from the source (Ohm’s law)'),
    EQ('p_crV1', 'V1 = I * R1', 'Voltage across R1'),
    EQ('p_crVp', 'Vp = Vs - V1', 'Voltage across the parallel pair (KVL)'),
    EQ('p_crI2', 'I2 = Vp / R2', 'Current through R2'),
    EQ('p_crI3', 'I3 = Vp / R3', 'Current through R3'),
    EQ('p_crKcl', 'kcl = I - I2 - I3', 'KCL at the junction (must be 0)'),
    EQ('p_crP', 'Pw = Vs * I', 'Power from the source'),
    MET('m_cr_req', 'Equivalent resistance', 'Req', 'Ω'),
    MET('m_cr_i', 'Source current', 'I * 1000', 'mA'),
    MET('m_cr_p', 'Power', 'Pw', 'W'),
    MET('m_cr_kcl', 'KCL check', 'kcl', 'A'),
    add({ id: 'p_crDiagram', kind: 'diagram', text: 'The circuit', shapes: ['Source Vs', 'R1', 'R2 ∥ R3', 'Back to the source'], connectors: [{ from: 'Source Vs', to: 'R1' }, { from: 'R1', to: 'R2 ∥ R3' }, { from: 'R2 ∥ R3', to: 'Back to the source' }] }),
    ASSUME('a_cr_ideal', 'Ideal source and wires; resistors obey Ohm’s law (DC, steady state)'),
    rel('a_cr_ideal', 'p_crI', 'supports'),
  ];
  return { label: 'A resistor network (R1 in series with R2 ∥ R3): change any resistance or the voltage and every current, voltage and power follows', ops: settle(ops, ['Vs', 'R1', 'R2', 'R3', 'Rp', 'Req', 'I', 'V1', 'Vp', 'I2', 'I3', 'kcl', 'Pw'], ctx.taken), focus: 'p_crDiagram' };
}

// ── digital logic ───────────────────────────────────────────────────

/** "A and (B or not C)" → the expression language: A && (B || !C), and the input names. */
export function logicExpr(words: string): { expr: string; inputs: string[] } | null {
  let s = words
    .replace(/\bxnor\b/gi, ' XNOR ')
    .replace(/\bxor\b/gi, ' XOR ')
    .replace(/\bnand\b/gi, ' NAND ')
    .replace(/\bnor\b/gi, ' NOR ')
    .replace(/\band\b|&&|&|·/gi, ' && ')
    .replace(/\bor\b|\|\||\||\+/gi, ' || ')
    .replace(/\bnot\s+|¬|!|~/gi, ' ! ')
    .replace(/\s+/g, ' ')
    .trim();
  const inputs = [...new Set((s.match(/\b[A-Z]\b/g) ?? []))].sort();
  if (!inputs.length || inputs.length > 5 || /[a-z]{2,}/.test(s.replace(/\b(?:XOR|XNOR|NAND|NOR)\b/g, ''))) return null;
  // binary gates without a symbol: written as functions of their neighbours
  s = s.replace(/(\S+) XNOR (\S+)/g, '($1 == $2)').replace(/(\S+) XOR (\S+)/g, '($1 != $2)').replace(/(\S+) NAND (\S+)/g, '!($1 && $2)').replace(/(\S+) NOR (\S+)/g, '!($1 || $2)');
  return { expr: s, inputs };
}
export function logic(o: { expr: string }, ctx: ModelCtx): BuiltModel | { error: string } {
  const le = logicExpr(o.expr);
  if (!le) return { error: 'Write the circuit with single-letter inputs, for example “A and (B or not C)”.' };
  const ops: RepOp[] = le.inputs.map((n, k) => add({ id: `p_lg${n}`, kind: 'variable', name: n, value: k % 2, min: 0, max: 1, text: `Input ${n}`, control: 'toggle' }));
  const rows = 2 ** le.inputs.length;
  const table: (string | number)[][] = [];
  for (let r = 0; r < rows; r++) {
    const vals = le.inputs.map((_, i) => (r >> (le.inputs.length - 1 - i)) & 1);
    table.push([...vals, '']);
  }
  ops.push(
    EQ('p_lgOut', `out = ${le.expr}`, 'The circuit’s output'),
    MET('m_lg_out', 'Output', 'out'),
    add({ id: 'p_lgTable', kind: 'matrix', text: 'Truth table', columns: [...le.inputs.map((n) => ({ name: n })), { name: 'Output', formula: le.expr.replace(/\b([A-Z])\b/g, (m) => m.toLowerCase()) }], rows: table.map((r) => r.map(String)) }),
    ASSUME('a_lg_ideal', 'Ideal gates: outputs settle instantly and inputs are 0 or 1'),
  );
  return { label: `A logic circuit, ${o.expr}: toggle an input and the output follows; the truth table lists every case`, ops: settle(ops, [...le.inputs, 'out'], ctx.taken), focus: 'p_lgOut' };
}

// ── linear algebra: a transformation of the plane ───────────────────

export function linearMap(o: { m?: [number, number, number, number] } = {}, ctx: ModelCtx): BuiltModel {
  const [a, b, c, d] = o.m ?? [1, 1, 0, 1];
  const ops: RepOp[] = [
    V('p_lmA', 'm11', a, -3, 3, 'Row 1, column 1', '', 0.1),
    V('p_lmB', 'm12', b, -3, 3, 'Row 1, column 2', '', 0.1),
    V('p_lmC', 'm21', c, -3, 3, 'Row 2, column 1', '', 0.1),
    V('p_lmD', 'm22', d, -3, 3, 'Row 2, column 2', '', 0.1),
    EQ('p_lmDet', 'det = m11 * m22 - m12 * m21', 'Determinant: how areas scale (negative: flipped)'),
    MET('m_lm_det', 'Determinant', 'det'),
    PLOT('p_lmPlot', 'What the matrix does to the plane', {
      x: { min: -4, max: 4, label: 'x' },
      y: { min: -4, max: 4, label: 'y', auto: false },
      series: [
        path([['0', '0'], ['1', '0'], ['1', '1'], ['0', '1']], { closed: true, label: 'Unit square', style: 'dotted' }),
        path([['0', '0'], ['m11', 'm21'], ['m11 + m12', 'm21 + m22'], ['m12', 'm22']], { closed: true, label: 'Its image' }),
        path([['0', '0'], ['m11', 'm21']], { arrow: true, label: 'Image of e₁' }),
        path([['0', '0'], ['m12', 'm22']], { arrow: true, label: 'Image of e₂', style: 'dashed' }),
        pt('m11', 'm21', 'e₁ →'),
        pt('m12', 'm22', 'e₂ →'),
      ],
    }),
  ];
  return { label: 'A 2×2 matrix as a transformation: change an entry, or drag where e₁ and e₂ land, and the square follows', ops: settle(ops, ['m11', 'm12', 'm21', 'm22', 'det'], ctx.taken), focus: 'p_lmPlot' };
}

// ── finance and engineering economics ───────────────────────────────

export function money(_o: unknown, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_fnC0', 'C0', 1000, 0, 100000, 'Cost today', '$'),
    V('p_fnA', 'A', 300, 0, 50000, 'Cash flow at the end of each year', '$'),
    V('p_fnN', 'n', 5, 1, 40, 'Years', 'yr', 1),
    V('p_fnR', 'i', 8, 0, 30, 'Discount rate', '%', 0.25),
    EQ('p_fnPV', 'PVa = A * (1 - (1 + i/100)^(-n)) / (i/100)', 'Present value of the cash flows (annuity)'),
    EQ('p_fnNPV', 'NPV = PVa - C0', 'Net present value'),
    EQ('p_fnFV', 'FV = C0 * (1 + i/100)^n', 'What the cost would grow to at the same rate'),
    MET('m_fn_npv', 'Net present value', 'NPV', '$'),
    MET('m_fn_pv', 'Present value of the flows', 'PVa', '$'),
    PLOT('p_fnPlot', 'NPV against the discount rate', { x: { min: 0.5, max: 30, label: 'Discount rate (%)' }, y: { min: -1000, max: 1000, label: 'NPV ($)', auto: true }, series: [fn('A * (1 - (1 + x/100)^(-n)) / (x/100) - C0', 'NPV'), pt('i', 'NPV', 'Now')] }),
    ASSUME('a_fn_flows', 'Equal cash flows at the end of each year, at a constant rate'),
    NOTE('c_fn_irr', 'Where the NPV line crosses zero is the internal rate of return.'),
  ];
  return { label: 'Present value and NPV: change the rate, the years or the flows and the value follows; where it crosses zero is the IRR', ops: settle(ops, ['C0', 'A', 'n', 'i', 'PVa', 'NPV', 'FV'], ctx.taken), focus: 'p_fnPlot' };
}

// ── chemistry: a balanced reaction and its amounts ──────────────────

export function reaction(o: { equation: string }, ctx: ModelCtx): BuiltModel | { error: string } {
  let b: Balanced;
  try {
    b = balance(o.equation);
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'That reaction could not be read.' };
  }
  const species = [...b.reactants, ...b.products];
  const ops: RepOp[] = [add({ id: 's_rx_balanced', kind: 'statement', role: 'answer', basis: 'derived', text: `Balanced: ${b.text}` })];
  const varNames: string[] = [];
  b.reactants.forEach((r, k) => {
    const name = `n${k + 1}`;
    varNames.push(name);
    ops.push(V(`p_rxN${k + 1}`, name, r.coefficient * 1, 0, 50, `Moles of ${r.formula}`, 'mol', 0.1));
  });
  // the reaction extent the limiting reactant allows, then every product from it
  const extent = `min(${b.reactants.map((r, k) => `n${k + 1} / ${r.coefficient}`).join(', ')})`;
  ops.push(EQ('p_rxXi', `xi = ${extent}`, 'How far the reaction can go (set by the limiting reactant)'));
  b.reactants.forEach((r, k) => ops.push(MET(`m_rx_left${k + 1}`, `${r.formula} left over`, `n${k + 1} - ${r.coefficient} * xi`, 'mol')));
  b.products.forEach((p, k) => {
    const mass = formulaMass(p.formula);
    ops.push(MET(`m_rx_p${k + 1}`, `${p.formula} made`, `${p.coefficient} * xi`, 'mol'));
    if (mass) ops.push(MET(`m_rx_g${k + 1}`, `${p.formula} made (mass)`, `${p.coefficient} * xi * ${mass.toFixed(3)}`, 'g'));
  });
  ops.push(ASSUME('a_rx_complete', 'The reaction goes to completion; no side reactions'), NOTE('c_rx_masses', `Molar masses from standard atomic weights (${CHEM.source}).`));
  void species;
  return { label: `${b.text}: change the moles of a reactant and the limiting reactant, leftovers and products follow`, ops: settle(ops, [...varNames, 'xi'], ctx.taken), focus: 's_rx_balanced' };
}

// ── calculus: a function and its Taylor polynomials ─────────────────

export function taylorExplorer(o: { f: string; polys: string[]; a: number; label: string }, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [V('p_tyN', 'degree', Math.min(3, o.polys.length - 1), 0, o.polys.length - 1, 'Degree of the Taylor polynomial', '', 1)];
  o.polys.forEach((p, k) => ops.push(EQ(`p_tyT${k}`, `T${k}(x) = ${p}`, `Degree ${k}`)));
  const chain = o.polys.map((_, k) => k).reduceRight<string>((acc, k) => (k === o.polys.length - 1 ? `T${k}(x)` : `if(degree < ${k + 0.5}, T${k}(x), ${acc})`), '');
  ops.push(PLOT('p_tyPlot', `${o.label} and its Taylor polynomial about ${o.a}`, { x: { min: o.a - 6, max: o.a + 6, label: 'x' }, y: { min: -5, max: 5, label: 'y', auto: false }, series: [fn(o.f, o.label), fn(chain, 'Taylor polynomial', 'dashed')] }));
  return { label: `${o.label} with its Taylor polynomials about x = ${o.a}: raise the degree and watch the approximation close in`, ops: settle(ops, ['degree', ...o.polys.map((_, k) => `T${k}`)], ctx.taken), focus: 'p_tyPlot' };
}

// ── algorithms: a sort or a search, traced step by step ─────────────

const NAMES: Record<SortAlgorithm, string> = { bubble: 'Bubble sort', insertion: 'Insertion sort', selection: 'Selection sort' };
/** pick(step, …) over a recorded sequence: the value at the slider's step */
const picked = (vals: number[]) => `pick(step, ${vals.join(', ')})`;
const tooLong = (exprs: string[]) => exprs.some((e) => e.length > 480);

export function sortModel(o: { algorithm: SortAlgorithm; values: number[] }, ctx: ModelCtx): BuiltModel | { error: string } {
  const t = sortTrace(o.algorithm, o.values);
  if ('error' in t) return t;
  const n = t.input.length, last = t.steps.length - 1;
  const ys = Array.from({ length: n }, (_, i) => picked(t.steps.map((s) => s.state[i])));
  const marks = [0, 1].map((m) => picked(t.steps.map((s) => s.marks[m] ?? -1)));
  const counts = [picked(t.steps.map((s) => s.comparisons)), picked(t.steps.map((s) => s.swaps))];
  if (tooLong([...ys, ...marks, ...counts])) return { error: 'Those values make the trace too long to show: try fewer or shorter numbers.' };
  const top = Math.max(1, ...t.input) * 1.18, bottom = Math.min(0, ...t.input) * 1.18;
  const ops: RepOp[] = [
    add({ id: 'p_alStep', kind: 'variable', name: 'step', value: 0, min: 0, max: last, step: 1, text: `Step (0 to ${last}; each comparison is a step)` }),
    PLOT('p_alPlot', `${NAMES[o.algorithm]} of ${t.input.join(', ')}: the array at this step`, {
      x: { min: -0.6, max: n - 0.4, label: 'Position' },
      y: { min: bottom, max: top, label: 'Value', auto: false },
      series: [{ kind: 'bars', ys, start: 0, hi: marks, label: 'The array (the pair being looked at is dark)' }],
    }),
    MET('m_al_cmp', 'Comparisons so far', counts[0]),
    MET('m_al_swp', 'Swaps so far', counts[1]),
    add({ id: 'p_alTable', kind: 'matrix', text: 'Every step', columns: [{ name: 'Step' }, { name: 'What happens' }, { name: 'Array after' }], rows: t.steps.map((s, k) => [String(k), s.text, s.state.join(', ')]) }),
    NOTE('c_al_count', `${NAMES[o.algorithm]} needs at most n(n − 1)/2 = ${worstComparisons(o.algorithm, n)} comparisons for ${n} values; this run made ${t.comparisons} comparisons and ${t.swaps} swaps.`),
  ];
  return { label: `${NAMES[o.algorithm]} traced on ${t.input.join(', ')}: move the step and the bars move with it (${t.comparisons} comparisons, ${t.swaps} swaps)`, ops: settle(ops, ['step'], ctx.taken), focus: 'p_alPlot' };
}

export function searchModel(o: { values: number[]; target: number }, ctx: ModelCtx): BuiltModel | { error: string } {
  const t = binarySearchTrace(o.values, o.target);
  if ('error' in t) return t;
  const last = t.steps.length - 1;
  const lo = picked(t.steps.map((s) => s.lo)), hi = picked(t.steps.map((s) => s.hi)), mid = picked(t.steps.map((s) => s.mid));
  const top = Math.max(1, ...t.values) * 1.18, bottom = Math.min(0, ...t.values) * 1.18;
  const ops: RepOp[] = [
    add({ id: 'p_bsStep', kind: 'variable', name: 'step', value: 0, min: 0, max: last, step: 1, text: `Step (0 to ${last}; each look is a step)` }),
    PLOT('p_bsPlot', `Binary search for ${o.target}: the position looked at is dark`, {
      x: { min: -0.6, max: t.values.length - 0.4, label: 'Position' },
      y: { min: bottom, max: top, label: 'Value', auto: false },
      series: [{ kind: 'bars', ys: t.values.map(String), start: 0, hi: [mid], label: 'The sorted values' }, path([[`${lo} - 0.45`, String(top * 0.94)], [`${hi} + 0.45`, String(top * 0.94)]], { label: 'Still to search', style: 'solid' })],
    }),
    MET('m_bs_lo', 'Searching from position', lo),
    MET('m_bs_hi', 'to position', hi),
    MET('m_bs_mid', 'Looking at position', mid),
    add({ id: 'p_bsTable', kind: 'matrix', text: 'Every step', columns: [{ name: 'Step' }, { name: 'From' }, { name: 'To' }, { name: 'What happens' }], rows: t.steps.map((s, k) => [String(k), String(s.lo), String(s.hi), s.text]) }),
    NOTE('c_bs_count', `Each look halves what is left: at most ${worstComparisons('binary', t.values.length)} looks for ${t.values.length} values. ${t.found >= 0 ? `Found at position ${t.found}` : 'Not found'} after ${t.steps.filter((s) => s.mid >= 0).length}.`),
  ];
  return { label: `Binary search for ${o.target}: move the step and watch the range halve`, ops: settle(ops, ['step'], ctx.taken), focus: 'p_bsPlot' };
}

// ── probability: distributions to manipulate ────────────────────────

export function binomialModel(o: { n?: number; p?: number } = {}, ctx: ModelCtx): BuiltModel {
  const N = 20;
  const ops: RepOp[] = [
    V('p_bnN', 'n', Math.max(1, Math.min(N, Math.round(o.n ?? 10))), 1, N, 'Number of trials', '', 1),
    V('p_bnP', 'p', Math.max(0, Math.min(1, o.p ?? 0.5)), 0, 1, 'Probability of success on each trial', '', 0.01),
    V('p_bnK', 'k', 5, 0, N, 'Number of successes asked about', '', 1),
    PLOT('p_bnPlot', 'The binomial distribution: P(X = k) for each k', {
      x: { min: -0.6, max: N + 0.4, label: 'k (successes)' },
      y: { min: 0, max: 0.5, label: 'Probability', auto: true },
      series: [{ kind: 'bars', ys: Array.from({ length: N + 1 }, (_, k) => `binompdf(${k}, n, p)`), start: 0, hi: ['k'], label: 'P(X = k) (k itself is dark)' }],
    }),
    MET('m_bn_eq', 'P(X = k)', 'binompdf(k, n, p)'),
    MET('m_bn_le', 'P(X ≤ k)', 'binomcdf(k, n, p)'),
    MET('m_bn_ge', 'P(X ≥ k)', '1 - binomcdf(k - 1, n, p)'),
    EQ('p_bnMu', 'mu = n * p', 'Mean'),
    EQ('p_bnSd', 'sd = sqrt(n * p * (1 - p))', 'Standard deviation'),
    ASSUME('a_bn_iid', 'A fixed number of independent trials, each with the same probability of success'),
  ];
  return { label: 'The binomial distribution: change n, p or k and every probability follows', ops: settle(ops, ['n', 'p', 'k', 'mu', 'sd'], ctx.taken), focus: 'p_bnPlot' };
}

export function normalModel(o: { mu?: number; sigma?: number; a?: number; b?: number } = {}, ctx: ModelCtx): BuiltModel {
  const mu = o.mu ?? 0, sigma = o.sigma && o.sigma > 0 ? o.sigma : 1;
  const span = Math.max(4 * sigma, 1);
  const ops: RepOp[] = [
    V('p_nmMu', 'mu', mu, mu - 2 * span, mu + 2 * span, 'Mean', '', span / 40),
    V('p_nmSd', 'sigma', sigma, sigma / 10, sigma * 4, 'Standard deviation', '', sigma / 20),
    V('p_nmA', 'a', o.a ?? mu - sigma, mu - span, mu + span, 'From', '', span / 40),
    V('p_nmB', 'b', o.b ?? mu + sigma, mu - span, mu + span, 'To', '', span / 40),
    PLOT('p_nmPlot', 'The normal distribution: the shaded area is P(a < X < b)', {
      x: { min: mu - span, max: mu + span, label: 'x' },
      y: { min: 0, max: 0.5, label: 'Density', auto: true },
      series: [fn('normpdf(x, mu, sigma)', 'Density'), area('normpdf(x, mu, sigma)', '0', 'a', 'b', 'P(a < X < b)'), pt('a', '0', 'a'), pt('b', '0', 'b')],
    }),
    MET('m_nm_p', 'P(a < X < b)', 'normcdf(b, mu, sigma) - normcdf(a, mu, sigma)'),
    MET('m_nm_za', 'z for a', '(a - mu) / sigma'),
    MET('m_nm_zb', 'z for b', '(b - mu) / sigma'),
    ASSUME('a_nm_normal', 'The quantity is normally distributed with this mean and standard deviation'),
  ];
  return { label: 'The normal distribution: drag a or b, or change the mean and spread, and the probability follows', ops: settle(ops, ['mu', 'sigma', 'a', 'b'], ctx.taken), focus: 'p_nmPlot' };
}

// ── differential equations: a slope field and a solution ────────────

export function odeModel(o: { f: string; x0?: number; y0?: number; t?: boolean }, ctx: ModelCtx): BuiltModel {
  const x0 = o.x0 ?? 0, y0 = o.y0 ?? 1;
  const ops: RepOp[] = [
    V('p_odX0', 'x0', x0, -5, 5, o.t ? 'Starting time t₀' : 'Starting x₀', '', 0.1),
    V('p_odY0', 'y0', y0, -5, 5, 'Starting value y₀', '', 0.1),
    PLOT('p_odPlot', `dy/d${o.t ? 't' : 'x'} = ${o.t ? o.f.replace(/\bx\b/g, 't') : o.f}: the slope field and the solution through the starting point`, {
      x: { min: -5, max: 5, label: o.t ? 't' : 'x' },
      y: { min: -5, max: 5, label: 'y', auto: false },
      series: [{ kind: 'field', f: o.f, x0: 'x0', y0: 'y0', label: 'Solution through the starting point' }, pt('x0', 'y0', 'Start (drag me)')],
    }),
    NOTE('c_od_numeric', 'The solution curve is worked out numerically (fourth-order Runge–Kutta), step by step from the starting point: it is an approximation, drawn as far as it stays on the plot.'),
  ];
  return { label: `A slope field for dy/d${o.t ? 't' : 'x'} = ${o.t ? o.f.replace(/\bx\b/g, 't') : o.f}: drag the starting point and the solution through it follows`, ops: settle(ops, ['x0', 'y0'], ctx.taken), focus: 'p_odPlot' };
}

// ── circuits over time: an RC circuit charging ──────────────────────

export function rcModel(_o: unknown, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_rcV', 'Vs', 5, 0, 24, 'Source voltage', 'V', 0.5),
    V('p_rcR', 'R', 10, 0.1, 100, 'Resistance', 'kΩ', 0.1),
    V('p_rcC', 'C', 100, 1, 1000, 'Capacitance', 'µF', 1),
    V('p_rcT', 't', 1, 0, 10, 'Time since the switch closed', 's', 0.01),
    EQ('p_rcTau', 'tau_c = R * 1000 * C / 1000000', 'Time constant τ = RC (in seconds)'),
    EQ('p_rcVc', 'Vc = Vs * (1 - exp(-t / tau_c))', 'Voltage across the capacitor'),
    EQ('p_rcI', 'Ic = (Vs - Vc) / (R * 1000)', 'Current in the circuit'),
    MET('m_rc_tau', 'Time constant τ', 'tau_c', 's'),
    MET('m_rc_vc', 'Capacitor voltage now', 'Vc', 'V'),
    MET('m_rc_i', 'Current now', 'Ic * 1000', 'mA'),
    MET('m_rc_pct', 'Charged', '100 * Vc / Vs', '%'),
    PLOT('p_rcPlot', 'Charging: capacitor voltage over time', {
      x: { min: 0, max: 10, label: 'Time (s)' },
      y: { min: 0, max: 26, label: 'Voltage (V)', auto: true },
      series: [fn('Vs * (1 - exp(-x / tau_c))', 'Capacitor voltage'), fn('Vs', 'Source voltage', 'dotted'), pt('t', 'Vc', 'Now'), pt('tau_c', '0.632 * Vs', 'One τ: 63%')],
    }),
    ASSUME('a_rc_ideal', 'Ideal components; the capacitor starts uncharged when the switch closes'),
  ];
  return { label: 'An RC circuit charging: change R, C or the voltage and the time constant and the curve follow', ops: settle(ops, ['Vs', 'R', 'C', 't', 'tau_c', 'Vc', 'Ic'], ctx.taken), focus: 'p_rcPlot' };
}

// ── accounting: depreciation and the accounting equation ────────────

export function depreciationModel(_o: unknown, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_dpCost', 'cost', 50000, 0, 500000, 'Cost of the asset', '$', 500),
    V('p_dpSalv', 'salvage', 5000, 0, 100000, 'Salvage value at the end', '$', 500),
    V('p_dpLife', 'life', 5, 1, 30, 'Useful life', 'yr', 1),
    V('p_dpYear', 'year', 1, 0, 30, 'Year', 'yr', 1),
    EQ('p_dpDep', 'dep = (cost - salvage) / life', 'Straight-line depreciation each year'),
    EQ('p_dpAcc', 'accum = dep * min(year, life)', 'Accumulated depreciation'),
    EQ('p_dpBook', 'book = cost - accum', 'Book value (carrying amount)'),
    EQ('p_dpRate', 'ddbRate = 2 / life', 'Double-declining rate (for comparison)'),
    EQ('p_dpDdb', 'ddbBook = max(salvage, cost * (1 - ddbRate)^min(year, life))', 'Book value under double-declining balance'),
    MET('m_dp_dep', 'Depreciation expense each year', 'dep', '$'),
    MET('m_dp_book', 'Book value now', 'book', '$'),
    MET('m_dp_ddb', 'Book value (double-declining)', 'ddbBook', '$'),
    PLOT('p_dpPlot', 'Book value over the asset’s life', {
      x: { min: 0, max: 30, label: 'Year' },
      y: { min: 0, max: 500000, label: 'Book value ($)', auto: true },
      series: [fn('cost - dep * min(max(x, 0), life)', 'Straight line'), fn('max(salvage, cost * (1 - ddbRate)^min(max(x, 0), life))', 'Double-declining', 'dashed'), pt('year', 'book', 'Now')],
    }),
    ASSUME('a_dp_sl', 'Straight-line: the same expense each year; the asset is worth its salvage value at the end of its life'),
  ];
  return { label: 'Depreciation: change the cost, salvage value or life and the expense and book value follow, against double-declining balance', ops: settle(ops, ['cost', 'salvage', 'life', 'year', 'dep', 'accum', 'book', 'ddbRate', 'ddbBook'], ctx.taken), focus: 'p_dpPlot' };
}

export function accountingModel(_o: unknown, ctx: ModelCtx): BuiltModel {
  const ops: RepOp[] = [
    V('p_acCash', 'cash', 20000, 0, 200000, 'Cash', '$', 100),
    V('p_acRec', 'receivable', 5000, 0, 200000, 'Accounts receivable', '$', 100),
    V('p_acInv', 'inventory', 8000, 0, 200000, 'Inventory', '$', 100),
    V('p_acEq', 'equipment', 30000, 0, 500000, 'Equipment', '$', 100),
    V('p_acPay', 'payable', 6000, 0, 200000, 'Accounts payable', '$', 100),
    V('p_acLoan', 'loan', 25000, 0, 500000, 'Loans', '$', 100),
    V('p_acCap', 'capital', 30000, 0, 500000, 'Owner’s capital (contributed)', '$', 100),
    V('p_acRet', 'retained', 2000, -100000, 200000, 'Retained earnings', '$', 100),
    EQ('p_acAssets', 'assets = cash + receivable + inventory + equipment', 'Total assets'),
    EQ('p_acLiab', 'liabilities = payable + loan', 'Total liabilities'),
    EQ('p_acOE', 'equity = capital + retained', 'Owner’s equity'),
    EQ('p_acGap', 'gap = assets - liabilities - equity', 'Assets − (liabilities + equity): must be 0'),
    MET('m_ac_assets', 'Assets', 'assets', '$'),
    MET('m_ac_le', 'Liabilities + equity', 'liabilities + equity', '$'),
    MET('m_ac_gap', 'Out of balance by', 'gap', '$'),
    MET('m_ac_cr', 'Current ratio', '(cash + receivable + inventory) / payable'),
    NOTE('c_ac_double', 'Every transaction changes at least two accounts so the equation still balances: try buying inventory with cash (both on the assets side), or borrowing (cash and loans together).'),
    ASSUME('a_ac_cost', 'Assets recorded at historical cost; the figures are one moment in time (a balance sheet)'),
  ];
  return { label: 'The accounting equation: change an account and see whether assets still equal liabilities plus equity', ops: settle(ops, ['cash', 'receivable', 'inventory', 'equipment', 'payable', 'loan', 'capital', 'retained', 'assets', 'liabilities', 'equity', 'gap'], ctx.taken), focus: 'm_ac_gap' };
}

// ── a formula, made a living equation ───────────────────────────────

export function formulaModel(o: { formula: Formula; against?: string }, ctx: ModelCtx): BuiltModel {
  const f = o.formula;
  const first = f.vars.find((v) => v.name === o.against) ?? f.vars.find((v) => v.name === 'v') ?? f.vars[0];
  const ops: RepOp[] = f.vars.map((v, k) => add({ id: `p_fm${k}`, kind: 'variable', name: v.name, value: v.value, min: v.min, max: v.max, step: v.step, text: v.label, ...(v.unit ? { unit: v.unit } : {}) }));
  ops.push(EQ('p_fmEq', `${f.result.name} = ${f.expr}`, f.title));
  ops.push(MET('m_fm_result', f.result.label, f.result.name, f.result.unit || undefined));
  // the result against one input, the others held where they are; the present point on the curve
  ops.push(
    PLOT('p_fmPlot', `${f.result.label} against ${first.label.toLowerCase()}`, {
      x: { min: first.min, max: first.max, label: `${first.label}${first.unit ? ` (${first.unit})` : ''}` },
      y: { min: 0, max: 10, label: `${f.result.label}${f.result.unit ? ` (${f.result.unit})` : ''}`, auto: true },
      series: [fn(renameIn(f.expr, first.name, 'x'), f.result.label), pt(first.name, f.result.name, 'Now')],
    })
  );
  return { label: `${f.title}: ${f.result.name} = ${f.expr.replace(/\s*\*\s*/g, '·')} — drag any input (in the equation or beside it) and everything follows`, ops: settle(ops, [...f.vars.map((v) => v.name), f.result.name], ctx.taken), focus: 'p_fmEq' };
}

// ── living geometry: a circle, and solids in three dimensions ───────

/** A circle whose radius is a variable: drag its edge, or the number, or r in either equation, and the area, the
 *  circumference and the graph of area against radius all follow. */
export function circleModel(o: { r?: number }, ctx: ModelCtx): BuiltModel {
  const r = o.r !== undefined && o.r > 0 ? Math.min(o.r, 50) : 2;
  const top = Math.max(4.5, Math.ceil(r * 1.6));
  // the drawing's axes in the proportion of the plot's own area, so the circle is round
  const half = Math.max(5, r * 1.4);
  const ops: RepOp[] = [
    V('p_circR', 'r', r, 0, top, 'Radius', '', 0.1),
    EQ('p_circA', 'A = pi * r^2', 'Area of the circle'),
    EQ('p_circC', 'C = 2 * pi * r', 'Circumference'),
    MET('m_circA', 'Area', 'A'),
    MET('m_circC', 'Circumference', 'C'),
    PLOT('p_circle', 'The circle', {
      x: { min: -half, max: half, label: '' },
      y: { min: -half * 0.688, max: half * 0.688, label: '', auto: false },
      series: [{ kind: 'param', x: 'r * cos(t)', y: 'r * sin(t)', t0: '0', t1: '2 * pi', label: 'The circle', style: 'solid' }, pt('r', '0', 'Drag to change the radius')],
      equal: true,
    }),
    PLOT('p_circAr', 'Area against radius', {
      x: { min: 0, max: top, label: 'Radius' },
      y: { min: 0, max: 10, label: 'Area', auto: true },
      series: [fn('pi * x^2', 'Area'), pt('r', 'A', 'Now')],
    }),
    rel('m_circA', 'p_circA', 'derives'),
    rel('m_circC', 'p_circC', 'derives'),
  ];
  return { label: `A circle of radius ${r}: A = πr², C = 2πr — drag its edge (or r anywhere) and the area, the circumference and the graph follow`, ops: settle(ops, ['r', 'A', 'C'], ctx.taken), focus: 'p_circle' };
}

export type SolidChoice = 'sphere' | 'cube' | 'box' | 'cylinder' | 'cone' | 'prism' | 'vector' | 'surface';
const DIM: Record<string, { label: string; dflt: number; min: number; max: number; step: number }> = {
  r: { label: 'Radius', dflt: 2, min: 0.1, max: 5, step: 0.1 },
  h: { label: 'Height', dflt: 3, min: 0.1, max: 8, step: 0.1 },
  a: { label: 'Side', dflt: 2, min: 0.1, max: 5, step: 0.1 },
  w: { label: 'Width', dflt: 3, min: 0.1, max: 6, step: 0.1 },
  d: { label: 'Depth', dflt: 2, min: 0.1, max: 6, step: 0.1 },
  n: { label: 'Sides of the base', dflt: 6, min: 3, max: 12, step: 1 },
};
const SOLID_DIMS: Record<Exclude<SolidChoice, 'vector' | 'surface'>, string[]> = { sphere: ['r'], cube: ['a'], box: ['w', 'd', 'h'], cylinder: ['r', 'h'], cone: ['r', 'h'], prism: ['n', 'r', 'h'] };
/** Volume and surface area, as equations in the shared scope (so they can be graphed, pulled out, compared). */
const SOLID_MEASURES: Record<Exclude<SolidChoice, 'vector' | 'surface'>, [string, string]> = {
  sphere: ['4/3 * pi * r^3', '4 * pi * r^2'],
  cube: ['a^3', '6 * a^2'],
  box: ['w * d * h', '2 * (w * d + w * h + d * h)'],
  cylinder: ['pi * r^2 * h', '2 * pi * r * (r + h)'],
  cone: ['1/3 * pi * r^2 * h', 'pi * r * (r + sqrt(r^2 + h^2))'],
  prism: ['1/2 * n * r^2 * sin(2 * pi / n) * h', 'n * r^2 * sin(2 * pi / n) + 2 * n * r * sin(pi / n) * h'],
};
const SOLID_TITLE: Record<SolidChoice, string> = { sphere: 'Sphere', cube: 'Cube', box: 'Box', cylinder: 'Cylinder', cone: 'Cone', prism: 'Prism', vector: 'Vector', surface: 'Surface' };

/**
 * A solid in a 3D space, its dimensions variables (or ones already in the workspace — `reuse` — so "a sphere with
 * the same radius" grows with the circle), and its volume and surface area as living equations. A vector's
 * components are variables; a surface z = f(x, y) gets variables for any names its function reads.
 */
export function solidModel(o: { kind: SolidChoice; dims?: Partial<Record<'r' | 'h' | 'a' | 'w' | 'd' | 'n', number>>; reuse?: string[]; expr?: string; tip?: [number, number, number]; reads?: string[] }, ctx: ModelCtx): BuiltModel {
  const reuse = new Set(o.reuse ?? []);
  const ops: RepOp[] = [];
  const names: string[] = [];
  const title = SOLID_TITLE[o.kind];
  if (o.kind === 'vector') {
    const t = o.tip ?? [2, 1, 2];
    (['vx', 'vy', 'vz'] as const).forEach((n, k) => ops.push(V(`p_sv${k}`, n, t[k], -6, 6, `${'xyz'[k]} component`, '', 0.1)));
    ops.push(EQ('p_svLen', 'L = sqrt(vx^2 + vy^2 + vz^2)', 'Length of the vector'));
    ops.push(MET('m_svLen', 'Length', 'L'));
    const ext = Math.max(3, Math.ceil(Math.max(...t.map(Math.abs)) * 1.2));
    ops.push(add({ id: 'p_space', kind: 'space', text: 'The vector', prim: { type: 'space', data: { solids: [{ id: 's1', kind: 'vector', label: 'v', tx: 'vx', ty: 'vy', tz: 'vz', style: 'solid' }], slice: null, view: 'iso', axes: true, extent: ext } } }));
    return { label: `The vector (${t.join(', ')}): its components are numbers to drag, and its length L = √(x² + y² + z²) follows`, ops: settle(ops, ['vx', 'vy', 'vz', 'L'], ctx.taken), focus: 'p_space' };
  }
  if (o.kind === 'surface') {
    const expr = (o.expr ?? 'sin(x) * cos(y)').trim();
    (o.reads ?? []).forEach((n, k) => {
      ops.push(V(`p_ss${k}`, n, 1, -5, 5, n, '', 0.1));
      names.push(n);
    });
    ops.push(add({ id: 'p_space', kind: 'space', text: `z = ${expr}`, prim: { type: 'space', data: { solids: [{ id: 's1', kind: 'surface', label: '', expr, x0: '-3', x1: '3', y0: '-3', y1: '3', style: 'solid' }], slice: null, view: 'iso', axes: true, extent: 3.5 } } }));
    return { label: `The surface z = ${expr}, for x and y from −3 to 3${names.length ? ` — ${names.join(', ')} to drag` : ''}`, ops: settle(ops, names, ctx.taken), focus: 'p_space' };
  }
  const dims = SOLID_DIMS[o.kind];
  dims.forEach((k, i) => {
    if (reuse.has(k)) return;
    const spec = DIM[k];
    const given = (o.dims as Record<string, number | undefined> | undefined)?.[k];
    const value = given !== undefined && given > 0 ? (k === 'n' ? Math.max(3, Math.min(12, Math.round(given))) : given) : spec.dflt;
    // named for its solid, so a cone's height and a prism's are told apart on the canvas
    ops.push(V(`p_sd${i}`, k, value, Math.min(spec.min, value), Math.max(spec.max, value * 2), `${title} ${spec.label.toLowerCase()}`, '', spec.step));
    names.push(k);
  });
  const [vol, area] = SOLID_MEASURES[o.kind];
  ops.push(EQ('p_sV', `V = ${vol}`, `Volume of the ${title.toLowerCase()}`));
  ops.push(EQ('p_sS', `S = ${area}`, `Surface area of the ${title.toLowerCase()}`));
  ops.push(MET('m_sV', `${title} volume`, 'V'));
  ops.push(MET('m_sS', `${title} surface area`, 'S'));
  names.push('V', 'S');
  const solid: Record<string, unknown> = { id: 's1', kind: o.kind, label: '', style: 'solid' };
  for (const k of dims) solid[k] = k;
  const size = (k: string) => (reuse.has(k) ? 2 : (o.dims?.[k as 'r'] ?? DIM[k].dflt));
  const ext = Math.max(2.5, Math.ceil(Math.max(...dims.filter((k) => k !== 'n').map(size)) * 1.3));
  ops.push(add({ id: 'p_space', kind: 'space', text: title, prim: { type: 'space', data: { solids: [solid], slice: null, view: 'iso', axes: true, extent: ext } } }));
  ops.push(rel('m_sV', 'p_sV', 'derives'), rel('m_sS', 'p_sS', 'derives'), rel('p_sV', 'p_space', 'derives'));
  const shared = [...reuse].filter((k) => dims.includes(k));
  return {
    label: `${title}${shared.length ? ` with the same ${shared.map((k) => DIM[k].label.toLowerCase()).join(' and ')} (${shared.join(', ')}, shared: change it anywhere and both follow)` : ''}: V = ${vol.replace(/\s*\*\s*/g, '·')}, S = ${area.replace(/\s*\*\s*/g, '·')} — drag ${dims.filter((k) => !reuse.has(k)).join(', ') || shared.join(', ')} and the solid and its measures follow`,
    ops: settle(ops, names, ctx.taken),
    focus: 'p_space',
  };
}
