// lib/new-logos/engine/allocate-commands.ts — THE ALLOCATION CONTROLS, AS COMMANDS OF THE OPERATION ENGINE.
//
// "Make this simpler", "show me the assumptions", "let me figure this out myself": said in the Omnibox, resolved
// against what is selected (or the whole canvas), applied at once when the canvas already holds what they need
// (lib/new-logos/allocator/feedback.ts localAdjust: an undoable allocation operation, no model call), and otherwise
// handed to the representation intelligence as a reallocation of the components they are about.

import { localAdjust, standingOf } from '../allocator/feedback';
import { ADJUST_MOVES, type AdjustMove, type Adjustment } from '../allocator/signals';
import { itemById, type RepItem } from '../representation';
import type { RepOp } from '../representation-ops';
import type { WorkspaceCtx } from './resolve';
import { lookupCommand } from './manipulate-commands';
import type { LayoutPatch } from '../groups';

type Args = Record<string, unknown> & { refs?: string[]; target?: string };
type Plan = { label: string; command?: string; rep?: RepOp[]; layout?: LayoutPatch; result?: string[]; ui?: unknown[]; ask?: { text: string; refs: string[]; task?: { adjust: Adjustment } } };
type Sel = { refs: string[]; items: RepItem[] };
type Def = { id: string; title: string; hint: string; needs: 'none' | 'some'; available: (ctx: WorkspaceCtx, sel: Sel) => boolean; plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } };
const short = (it: RepItem) => (it.text.length > 40 ? `${it.text.slice(0, 39).trimEnd()}…` : it.text || 'it');
/** The components a command acts on: those named, else the selection. */
const chosen = (ctx: WorkspaceCtx, a: Args): RepItem[] =>
  (a.refs?.length ? a.refs : a.target ? [a.target] : ctx.selection)
    .filter((r) => r.startsWith('r:'))
    .map((r) => itemById(ctx.rep, r.slice(2)))
    .filter((x): x is RepItem => !!x);

/** What the control asks for, in words (when the person's own are not to hand). */
const SAID: Record<AdjustMove, string> = {
  simpler: 'Make this simpler',
  deeper: 'Go deeper into this',
  technical: 'Explain this more technically',
  answer: 'Just give me the answer',
  math: 'Show me the maths behind this',
  interactive: 'Make this interactive',
  trim: 'Remove the unnecessary details',
  walk: 'Walk me through it',
  myself: 'Let me figure this out myself',
  assumptions: 'Show me the assumptions',
  explore: 'Explore this further',
};
const DOING: Record<AdjustMove, string> = {
  simpler: 'Making it simpler',
  deeper: 'Going deeper',
  technical: 'Putting it more technically',
  answer: 'Giving the answer',
  math: 'Showing the mathematics',
  interactive: 'Making it interactive',
  trim: 'Taking out what is not needed',
  walk: 'Taking it step by step',
  myself: 'Setting it up for you to work out',
  assumptions: 'Setting out the assumptions',
  explore: 'Exploring it further',
};

/** Collapsed groups holding any of these components, opened: what a control shows is seen, not left in a tile. */
function openGroupsOf(ctx: WorkspaceCtx, refs: readonly string[]): LayoutPatch | null {
  const groups: NonNullable<LayoutPatch['groups']> = {};
  for (const r of refs) {
    let gid = ctx.layout.items[r]?.group;
    while (gid) {
      const g = ctx.layout.groups?.[gid];
      if (!g) break;
      if (g.collapsed) groups[gid] = { ...g, collapsed: undefined };
      gid = g.parent;
    }
  }
  return Object.keys(groups).length ? { groups } : null;
}

export function ALLOCATE_COMMANDS(): Def[] {
  return [
    {
      id: 'allocate',
      title: 'Adjust the answer',
      hint: 'Simpler, deeper, the maths, the assumptions, the answer, or room to work it out',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const move = (ADJUST_MOVES as readonly string[]).includes(String(a.move)) ? (a.move as AdjustMove) : null;
        if (!move) return { error: 'Not a way of adjusting the answer.' };
        const asked = a.refs?.length ? a.refs : a.target ? [a.target] : ctx.selection;
        const refs = asked.filter((r) => r.startsWith('r:') && !!itemById(ctx.rep, r.slice(2)));
        const concept = typeof a.concept === 'string' && a.concept.trim() ? a.concept.trim().slice(0, 60) : undefined;
        // made standing ("from now on, keep it simple"): the workspace's instruction, kept with it and undone like any
        // change; every later turn here is drafted with it (nothing is asked of the model now)
        if (a.standing === true) {
          const explicit = standingOf(move);
          if (!explicit) return { error: 'That cannot be made to stand for the workspace.' };
          return { label: `From now on: ${SAID[move].toLowerCase()}`, command: 'allocate', rep: [{ op: 'allocate', set: { explicit } }] };
        }
        // candidates are steered, not reallocated: "make these simpler" asks for simpler ones beside them
        // (lib/new-logos/engine/generate-commands.ts), never their words rewritten
        if (refs.length && refs.every((r) => itemById(ctx.rep, r.slice(2))?.kind === 'candidate') && (move === 'simpler' || move === 'technical' || move === 'trim')) {
          const steer = move === 'simpler' ? 'simpler' : move === 'technical' ? 'more technical' : 'shorter';
          const gen = (lookupCommand('generate') as unknown as { plan: (c: WorkspaceCtx, x: Args) => Plan | { error: string } } | undefined)?.plan(ctx, { act: 'steer', steer, refs, said: typeof a.said === 'string' ? a.said : steer });
          if (gen) return gen;
        }
        const adjust: Adjustment = { move, target: refs, ...(concept ? { concept } : {}) };
        const local = localAdjust(ctx.rep, adjust);
        if (local) {
          const layout = openGroupsOf(ctx, local.refs);
          return { label: local.label, command: 'allocate', rep: local.ops, ...(layout ? { layout } : {}), result: local.refs, ...(local.refs.length ? { ui: [{ do: 'focus', ref: local.refs[0], refs: local.refs }] } : {}) };
        }
        const said = typeof a.said === 'string' && a.said.trim() ? a.said.trim().slice(0, 400) : `${SAID[move]}${concept ? `: ${concept}` : ''}`;
        return { label: DOING[move], command: 'allocate', ask: { text: said, refs, task: { adjust } } };
      },
    },
    {
      id: 'fold-away',
      title: 'Fold away',
      hint: 'Keep it as a line on the canvas, opened when wanted',
      needs: 'some',
      available: (_ctx, sel) => sel.items.some((i) => !i.alloc?.attention),
      plan(ctx, a) {
        const items = chosen(ctx, a).filter((i) => !i.alloc?.attention);
        if (!items.length) return { error: 'Select what to fold away.' };
        return { label: items.length === 1 ? `Folded away ‘${short(items[0])}’` : `Folded away ${items.length} components`, command: 'fold-away', rep: items.map((i) => ({ op: 'attend', id: i.id, attention: 'expandable' })), result: items.map((i) => `r:${i.id}`) };
      },
    },
    {
      id: 'open-up',
      title: 'Open up',
      hint: 'Show it in full again',
      needs: 'some',
      available: (_ctx, sel) => sel.items.some((i) => !!i.alloc?.attention),
      plan(ctx, a) {
        const items = chosen(ctx, a).filter((i) => !!i.alloc?.attention);
        if (!items.length) return { error: 'Nothing selected is folded away.' };
        const refs = items.map((i) => `r:${i.id}`);
        const layout = openGroupsOf(ctx, refs);
        return { label: items.length === 1 ? `Opened ‘${short(items[0])}’` : `Opened ${items.length} components`, command: 'open-up', rep: items.map((i) => ({ op: 'attend', id: i.id, attention: 'visible' })), ...(layout ? { layout } : {}), result: refs };
      },
    },
  ];
}
