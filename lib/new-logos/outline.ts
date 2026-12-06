// lib/new-logos/outline.ts — THE OUTLINE OF A CANVAS: a live structural view of the spatial work, worked out from the
// workspace's own state each time it changes. Never stored, never edited as a list of its own: rename, regroup, pin
// or remove something on the canvas (by hand, in words, or from the outline itself, through the operation engine) and
// the outline follows, because it is read from what is there.
//
// What it shows, in reading order (top to bottom, left to right, as the canvas is laid out):
//   • the workspace itself, and any objectives inside it;
//   • the person's groups, nested as they nest, with what is in them;
//   • models — the components one calculation joins (variables, equations, measures, graphs, 3D views) — as one
//     entry named for what they work out, their parts folded inside;
//   • the other components and artifacts, each under its own name;
//   • what is still open (unanswered unknowns), and what is pinned, gathered at the end.
// It is not the conversation's history: nothing here is ordered by time.
//
// Pure: no I/O.

import type { CanvasLayout } from './canvas';
import { linksOf, type PrimitiveLink } from './compose';
import { referencesOf, tryParse } from './expr';
import { KIND_WORD, compositionOf, type RepItem, type Representation } from './representation';

export type OutlineKind = 'workspace' | 'objective' | 'group' | 'model' | 'section' | 'artifact' | 'node' | 'source' | 'exchange' | 'deferred' | RepItem['kind'];

export interface OutlineNode {
  /** the object it stands for (r:, n:, s:, x:, g:), or a section's own id (@open, @pinned) */
  ref: string;
  label: string;
  kind: OutlineKind;
  children: OutlineNode[];
  /** pinned on the canvas */
  pinned?: boolean;
  /** a group folded into a tile on the canvas */
  collapsed?: boolean;
  /** a part of a model (a variable, a measure): shown only when its model is opened */
  minor?: boolean;
  /** every object it covers (a group's members, a model's parts): what locating it brings into view */
  refs: string[];
}

export interface OutlineInput {
  title: string;
  layout: CanvasLayout;
  rep: Representation;
  /** nodes placed on the canvas (an objective's space): id, type, title */
  nodes?: readonly { id: string; type: string; title: string }[];
  sources?: readonly { id: string; name: string }[];
  /** what the person has called each exchange, when there are any on the canvas */
  exchangeLabel?: (key: string) => string;
}

const clip = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const MODEL = new Set<RepItem['kind']>(['equation', 'variable', 'plot', 'matrix', 'space']);
const MINOR = new Set<RepItem['kind']>(['variable', 'metric']);

/** A component's name for the outline: its own words, else what it is. */
export function labelOfItem(it: RepItem): string {
  if (it.text) return clip(it.text);
  if ('prim' in it) {
    const p = it.prim;
    if (p.type === 'equation') return clip(`${p.data.name ? `${p.data.name} = ` : ''}${p.data.expr}`);
    if (p.type === 'control') return p.data.variable || 'A variable';
  }
  return KIND_WORD[it.kind];
}

/** The outline of a workspace, from what it holds and how it is laid out. */
export function outlineOf(input: OutlineInput): OutlineNode {
  const { layout, rep } = input;
  const at = (ref: string) => layout.items[ref] ?? null;
  const placed = (ref: string) => !!at(ref);
  const pos = (ref: string) => {
    const p = at(ref);
    return p ? p.y * 1e6 + p.x : Number.MAX_SAFE_INTEGER;
  };
  const items = new Map(rep.items.map((i) => [i.id, i]));
  const node = new Map((input.nodes ?? []).map((n) => [n.id, n]));
  const source = new Map((input.sources ?? []).map((s) => [s.id, s]));

  const leaf = (ref: string, minor = false): OutlineNode | null => {
    const pinned = !!at(ref)?.locked;
    const base = { ref, children: [], refs: [ref], ...(pinned ? { pinned } : {}), ...(minor ? { minor } : {}) };
    if (ref.startsWith('r:')) {
      const it = items.get(ref.slice(2));
      return it ? { ...base, label: labelOfItem(it), kind: it.kind } : null;
    }
    if (ref.startsWith('n:')) {
      const n = node.get(ref.slice(2));
      if (!n) return null;
      return { ...base, label: clip(n.title || 'Untitled'), kind: n.type === 'objective' ? 'objective' : n.type === 'artifact' ? 'artifact' : 'node' };
    }
    if (ref.startsWith('s:')) {
      const s = source.get(ref.slice(2));
      return { ...base, label: clip(s?.name ?? 'A source'), kind: 'source' };
    }
    if (ref.startsWith('x:')) return { ...base, label: clip(input.exchangeLabel?.(ref.slice(2)) ?? 'An exchange'), kind: 'exchange' };
    return null;
  };

  // models: the model's components joined by the calculation (names one provides and another reads)
  const comp = compositionOf(rep);
  const links: PrimitiveLink[] = linksOf(comp);
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  const join = (a: string, b: string) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const it of rep.items) if (MODEL.has(it.kind) || (it.kind === 'metric' && it.expr)) parent.set(it.id, it.id);
  for (const l of links) if (parent.has(l.from) && parent.has(l.to)) join(l.from, l.to);
  // a measure reads the names the model defines
  const definer = new Map<string, string>();
  for (const p of comp.primitives) {
    if (p.type === 'control' && p.data.variable) definer.set(p.data.variable, p.id);
    if (p.type === 'equation' && p.data.name) definer.set(p.data.name, p.id);
  }
  for (const it of rep.items) {
    if (it.kind !== 'metric' || !it.expr) continue;
    const ast = tryParse(it.expr).ast;
    if (ast) for (const name of referencesOf(ast).names) if (definer.has(name)) join(it.id, definer.get(name)!);
  }

  // what each group holds directly
  const groups = layout.groups ?? {};
  const inGroup = (ref: string) => at(ref)?.group;
  const memberRefs = Object.keys(layout.items).filter((r) => (r.startsWith('r:') ? items.has(r.slice(2)) : true));

  /** the entries for a set of refs: models joined into one entry (when two or more of their parts are here) */
  const entries = (refs: string[]): OutlineNode[] => {
    const byModel = new Map<string, string[]>();
    const singles: string[] = [];
    for (const r of refs) {
      const id = r.startsWith('r:') ? r.slice(2) : '';
      if (id && parent.has(id)) {
        const k = find(id);
        byModel.set(k, [...(byModel.get(k) ?? []), r]);
      } else singles.push(r);
    }
    const out: { at: number; node: OutlineNode }[] = [];
    for (const r of singles) {
      const l = leaf(r);
      if (l) out.push({ at: pos(r), node: l });
    }
    for (const parts of byModel.values()) {
      if (parts.length === 1) {
        const l = leaf(parts[0]);
        if (l) out.push({ at: pos(parts[0]), node: l });
        continue;
      }
      const sorted = [...parts].sort((a, b) => pos(a) - pos(b));
      const its = sorted.map((r) => items.get(r.slice(2))!).filter(Boolean);
      // named for what it works out: its graph, its 3D view or its first equation with words, else its first equation
      const lead = its.find((i) => (i.kind === 'plot' || i.kind === 'space') && i.text) ?? its.find((i) => i.kind === 'equation' && i.text) ?? its.find((i) => i.kind === 'equation') ?? its[0];
      const children = sorted.map((r) => leaf(r, MINOR.has(items.get(r.slice(2))?.kind as RepItem['kind']))).filter((x): x is OutlineNode => !!x);
      out.push({ at: Math.min(...sorted.map(pos)), node: { ref: `r:${lead.id}`, label: labelOfItem(lead), kind: 'model', children, refs: sorted, ...(children.some((c) => c.pinned) ? {} : {}) } });
    }
    return out.sort((a, b) => a.at - b.at).map((x) => x.node);
  };

  const groupNode = (gid: string, seen: Set<string>): OutlineNode | null => {
    if (seen.has(gid)) return null;
    seen.add(gid);
    const g = groups[gid];
    if (!g) return null;
    const direct = memberRefs.filter((r) => inGroup(r) === gid);
    const inner = Object.entries(groups)
      .filter(([, x]) => x.parent === gid)
      .map(([id]) => groupNode(id, seen))
      .filter((x): x is OutlineNode => !!x);
    const children = [...inner, ...entries(direct)].sort((a, b) => firstPos(a) - firstPos(b));
    // a group that holds nothing any more is not part of the structure
    if (!children.length) return null;
    const refs = [...new Set(children.flatMap((c) => c.refs))];
    return { ref: `g:${gid}`, label: g.name || `A group of ${refs.length}`, kind: 'group', children, refs, ...(g.collapsed ? { collapsed: true } : {}) };
  };
  const firstPos = (n: OutlineNode) => (n.refs.length ? Math.min(...n.refs.map(pos)) : Number.MAX_SAFE_INTEGER);

  const seen = new Set<string>();
  const topGroups = Object.entries(groups)
    .filter(([, g]) => !g.parent || !groups[g.parent])
    .map(([id]) => groupNode(id, seen))
    .filter((x): x is OutlineNode => !!x);
  const loose = entries(memberRefs.filter((r) => !inGroup(r) || !groups[inGroup(r) as string]));
  const top = [...topGroups, ...loose].sort((a, b) => firstPos(a) - firstPos(b));
  // objectives first: they say what the work is for
  top.sort((a, b) => Number(b.kind === 'objective' || b.kind === 'goal') - Number(a.kind === 'objective' || a.kind === 'goal'));

  const sections: OutlineNode[] = [];
  const open = rep.items.filter((i) => i.kind === 'unknown' && !i.answer && placed(`r:${i.id}`)).sort((a, b) => pos(`r:${a.id}`) - pos(`r:${b.id}`));
  if (open.length) sections.push({ ref: '@open', label: 'Unresolved questions', kind: 'section', children: open.map((i) => leaf(`r:${i.id}`)!).filter(Boolean), refs: open.map((i) => `r:${i.id}`) });
  const pinned = Object.keys(layout.items).filter((r) => layout.items[r].locked && (r.startsWith('r:') ? items.has(r.slice(2)) : true)).sort((a, b) => pos(a) - pos(b));
  if (pinned.length) sections.push({ ref: '@pinned', label: 'Pinned', kind: 'section', children: pinned.map((r) => leaf(r)).filter((x): x is OutlineNode => !!x), refs: pinned });
  // a creative collection's shortlist: always within reach, wherever the exploration has gone
  const shortlist = rep.items.filter((i) => i.kind === 'candidate' && i.status === 'shortlisted' && placed(`r:${i.id}`)).map((i) => `r:${i.id}`);
  if (shortlist.length) sections.push({ ref: '@shortlist', label: 'Shortlist', kind: 'section', children: shortlist.map((r) => leaf(r)).filter((x): x is OutlineNode => !!x), refs: shortlist });
  // concepts kept for later by the allocation: within reach, off the canvas (taken up from here, they are explored)
  const later = input.rep.allocation?.deferred ?? [];
  if (later.length)
    sections.push({
      ref: '@later',
      label: 'Kept for later',
      kind: 'section',
      children: later.map((d, k) => ({ ref: `@later:${k}`, label: clip(d.concept), kind: 'deferred' as const, children: [], refs: d.near && input.rep.items.some((i) => i.id === d.near) ? [`r:${d.near}`] : [] })),
      refs: [],
    });

  const all = [...top, ...sections];
  return { ref: '@workspace', label: clip(input.title || 'This workspace'), kind: 'workspace', children: all, refs: [...new Set(top.flatMap((c) => c.refs))] };
}

/** The outline cut to what matches a search (every word, in any order), with the way down to each match kept. */
export function filterOutline(root: OutlineNode, query: string): { node: OutlineNode; matches: number } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { node: root, matches: 0 };
  let matches = 0;
  const hit = (n: OutlineNode) => words.every((w) => n.label.toLowerCase().includes(w));
  const walk = (n: OutlineNode): OutlineNode | null => {
    const kids = n.children.map(walk).filter((x): x is OutlineNode => !!x);
    const me = hit(n) && n.kind !== 'workspace' && n.kind !== 'section';
    if (me) matches++;
    // a match's own parts stay (a model found by name shows what it holds)
    if (me) return { ...n, children: kids.length ? kids : n.children };
    return kids.length ? { ...n, children: kids } : null;
  };
  const out = walk(root);
  return { node: out ?? { ...root, children: [] }, matches };
}

/** Every entry, depth first, with how deep it sits (for keyboard movement and for tests). */
export function flatten(root: OutlineNode, open: (n: OutlineNode) => boolean = () => true): { node: OutlineNode; depth: number }[] {
  const out: { node: OutlineNode; depth: number }[] = [];
  const walk = (n: OutlineNode, d: number) => {
    out.push({ node: n, depth: d });
    if (n.children.length && open(n)) for (const c of n.children) walk(c, d + 1);
  };
  for (const c of root.children) walk(c, 0);
  return out;
}

/** The entry for an object, wherever it sits (a model's part, a group's member). */
export function findInOutline(root: OutlineNode, ref: string): OutlineNode[] {
  const path: OutlineNode[] = [];
  const walk = (n: OutlineNode): boolean => {
    if (n.ref === ref && n.kind !== 'model') return true;
    for (const c of n.children) {
      path.push(c);
      if (walk(c)) return true;
      path.pop();
    }
    return false;
  };
  return walk(root) ? path : [];
}

/** The words of a search, as the outline and the search across workspaces read them. */
export function searchWords(q: string): string[] {
  return [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))].slice(0, 6);
}

/** Components in the person's workspaces whose words hold every search word: the newest workspaces first. */
export function findAcross(workspaces: readonly { key: string; rep: Representation }[], words: readonly string[], limit = 30): { key: string; id: string; kind: string; text: string }[] {
  if (!words.length) return [];
  const out: { key: string; id: string; kind: string; text: string }[] = [];
  for (const w of workspaces)
    for (const it of w.rep.items) {
      const label = labelOfItem(it);
      const hay = `${label} ${'detail' in it && typeof it.detail === 'string' ? it.detail : ''}`.toLowerCase();
      if (!words.every((x) => hay.includes(x))) continue;
      out.push({ key: w.key, id: it.id, kind: KIND_WORD[it.kind].toLowerCase(), text: label });
      if (out.length >= limit) return out;
    }
  return out;
}
