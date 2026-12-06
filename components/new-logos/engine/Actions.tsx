'use client';
// components/new-logos/engine/Actions.tsx — WHAT CAN BE DONE WITH WHAT IS SELECTED, where it is.
//
//   • the ACTION BAR: a small floating row over the selection with only what applies to it (two selected: group,
//     connect, compare; a table: show it as a plot, bars or measures; a group: collapse, ungroup…), the rest a
//     press away under More;
//   • the CONTEXT MENU: the same commands, at the pointer (right-click, or a long press on a touch screen); on the
//     empty plane, what can be made there.
// Both draw from the operation engine's registry (lib/new-logos/engine/commands.ts), so every entry is also what the
// Smart Omnibox does when asked in words, and runs through the same engine.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { offered, selInfo, type CommandDef } from '@/lib/new-logos/engine/commands';
import { viewsFor, analyticalFor, type ViewOption } from '@/lib/new-logos/engine/transforms';
import type { WorkspaceCtx } from '@/lib/new-logos/engine/resolve';
import { LENS_WORD, type Lens } from '@/lib/new-logos/lenses';

/** Ways of looking at the whole picture, offered when nothing is selected: for now, never a panel. */
const LOOK: Lens[] = ['risk', 'evidence', 'unsupported', 'weakest', 'unresolved', 'decisions', 'contradictions'];

export type Act = { kind: 'command'; id: string; args?: Record<string, unknown> } | { kind: 'view'; view: ViewOption; ref: string } | { kind: 'ask'; text: string; refs: string[] } | { kind: 'make'; what: string };

const SHORT: Record<string, string> = {
  group: 'Group', connect: 'Connect', compare: 'Compare', transform: 'Show as…', duplicate: 'Duplicate', delete: 'Remove', ungroup: 'Ungroup', collapse: 'Collapse', expand: 'Expand', enter: 'Enter', backlinks: 'Where used', inspect: 'Inspect', version: 'New version', disconnect: 'Disconnect',
  trace: 'Trace', impact: 'What would change', reviewed: 'Still holds', assess: 'Ask if it holds', contradictions: 'Find contradictions', 'keep-tension': 'Keep open', 'reject-suggestion': 'Not a contradiction',
  'select-connected': 'Select connected', 'select-upstream': 'Select what it rests on', 'select-downstream': 'Select what depends on it',
  explore: 'What if it is wrong?', across: 'Elsewhere', 'merge-scenario': 'Bring into the original', 'restore-previous': 'Earlier wording',
  instrument: 'Control with…', extract: 'Pull out', decompose: 'Break into parts', overlay: 'Overlay', combine: 'Combine', freeze: 'Freeze', 'compare-values': 'Compare', link: 'Link',
  'combine-ideas': 'Combine', 'explore-idea': 'Explore', 'challenge-idea': 'Challenge', 'develop-idea': 'Develop', 'keep-idea': 'Keep', 'branch-idea': 'Branch', 'discover-idea': 'Across fields',
  'vary-candidates': 'More like this', 'blend-candidates': 'Blend', 'shortlist-candidates': 'Shortlist', 'reject-candidates': 'Set aside', 'steer-candidates': 'Steer', 'compare-candidates': 'Compare', 'develop-candidate': 'Develop', 'meaning-candidate': 'What it means',
  isolate: 'Isolate', animate: 'Animate', 'copy-independent': 'Independent copy', lock: 'Pin', graph: 'Plot it', differentiate: 'Derivative', solve: 'Solve', regression: 'Fit a line', slice: 'Slice', revolve: 'Revolve', 'to-3d': 'Show in 3D',
};
const INSTRUMENT_LABEL: Record<string, string> = { scrub: 'As a number to drag', dial: 'As a dial', lever: 'As a slider', time: 'As a time scrubber', number: 'As a typed number', switch: 'As a switch' };

/** The selection's place on screen: the box around its objects. */
function useSelectionBox(refs: readonly string[]) {
  const [box, setBox] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!refs.length) return setBox(null);
    let raf = 0;
    let last = '';
    const tick = () => {
      const els = refs.map((r) => document.querySelector<HTMLElement>(`[data-ref="${CSS.escape(r)}"]`)).filter((e): e is HTMLElement => !!e);
      if (els.length) {
        const rs = els.map((e) => e.getBoundingClientRect());
        const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top)), rr = Math.max(...rs.map((r) => r.right)), b = Math.max(...rs.map((r) => r.bottom));
        const key = `${Math.round(l)},${Math.round(t)},${Math.round(rr)},${Math.round(b)}`;
        if (key !== last) {
          last = key;
          setBox(new DOMRect(l, t, rr - l, b - t));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [refs]);
  return box;
}

function entries(ctx: WorkspaceCtx): { primary: Act[]; more: { label: string; act: Act }[]; label: (a: Act) => string } {
  const sel = selInfo(ctx);
  const cmds: CommandDef[] = offered(ctx);
  const views = sel.items.length === 1 && sel.refs.length === 1 ? viewsFor(sel.items[0]).filter((v) => v.as !== (sel.items[0].view?.as ?? viewsFor(sel.items[0])[0]?.as)) : [];
  const analytic = analyticalFor(sel.items);
  const primary: Act[] = [];
  for (const v of views.slice(0, 2)) primary.push({ kind: 'view', view: v, ref: sel.refs[0] });
  // an instrument is chosen by name ("as a dial"), not by a command that asks which
  const plain = cmds.filter((c) => c.id !== 'transform' && c.id !== 'instrument');
  for (const c of plain.slice(0, Math.max(1, 4 - primary.length))) primary.push({ kind: 'command', id: c.id });
  const more: { label: string; act: Act }[] = [];
  // opening it up, without a double-click (a touch screen, a keyboard): the same as Enter or a second tap
  if (sel.refs.length === 1 && sel.refs[0].startsWith('r:')) more.push({ label: 'Open', act: { kind: 'command', id: 'expand-item', args: { target: sel.refs[0] } } });
  if (cmds.some((c) => c.id === 'instrument'))
    for (const k of ['scrub', 'dial', 'lever', 'time', 'number']) more.push({ label: INSTRUMENT_LABEL[k], act: { kind: 'command', id: 'instrument', args: { as: k, target: sel.refs[0] } } });
  for (const v of views.slice(2)) more.push({ label: v.label, act: { kind: 'view', view: v, ref: sel.refs[0] } });
  for (const c of plain.filter((c) => !primary.some((p) => p.kind === 'command' && p.id === c.id))) more.push({ label: c.title, act: { kind: 'command', id: c.id } });
  for (const a of analytic) more.push({ label: a.label, act: { kind: 'ask', text: a.ask, refs: sel.refs } });
  const label = (a: Act) => (a.kind === 'view' ? a.view.label : a.kind === 'ask' ? 'Ask' : a.kind === 'make' ? a.what : SHORT[a.id] ?? a.id);
  return { primary, more, label };
}

/** The navigation dock's width as drawn (none when it is hidden): what floats over the canvas starts beside it. */
export function dockWidth(): number {
  if (typeof document === 'undefined') return 0;
  const root = document.querySelector('.nl-root');
  return root ? parseFloat(getComputedStyle(root).getPropertyValue('--nl-dock-w')) || 0 : 0;
}

export function ActionBar({ ctx, onAct, hidden }: { ctx: WorkspaceCtx; onAct: (a: Act) => void; hidden?: boolean }) {
  const box = useSelectionBox(ctx.selection);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [ctx.selection]);
  if (hidden || !box || !ctx.selection.length) return null;
  const { primary, more: rest, label } = entries(ctx);
  if (!primary.length && !rest.length) return null;
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  const top = box.top > 140 ? box.top - 44 : Math.min(window.innerHeight - 150, box.bottom + 10);
  // never under the navigation dock (it sits above the canvas and would take the bar's presses)
  const edge = dockWidth() + 8;
  const left = narrow ? edge : Math.max(edge, Math.min(window.innerWidth - 360, box.left));
  return (
    <div className="nl-actbar nl-cv-ui" role="toolbar" aria-label={`Actions for what is selected (${ctx.selection.length})`} style={narrow ? { left, right: 8, top } : { left, top }}>
      {ctx.selection.length > 1 ? <span className="nl-actbar-count">{ctx.selection.length} selected</span> : null}
      {primary.map((a, k) => (
        <button key={k} type="button" className="nl-actbar-btn" onClick={() => onAct(a)}>
          {label(a)}
        </button>
      ))}
      {rest.length ? (
        <span className="nl-actbar-more">
          <button type="button" className="nl-actbar-btn" aria-expanded={more} aria-haspopup="menu" onClick={() => setMore((m) => !m)}>
            More
          </button>
          {more ? (
            <div className="nl-menu-pop" role="menu">
              {rest.map((r, k) => (
                <button key={k} type="button" role="menuitem" onClick={() => (setMore(false), onAct(r.act))}>
                  {r.label}
                </button>
              ))}
            </div>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

const MAKE = [
  { what: 'A thought', kind: 'thought' },
  { what: 'A question', kind: 'question' },
  { what: 'A table', kind: 'table' },
  { what: 'A model', kind: 'model' },
  { what: 'A plot', kind: 'plot' },
  { what: 'A timeline', kind: 'timeline' },
  { what: 'A diagram', kind: 'diagram' },
];

export function ContextMenu({ ctx, screen, onAct, onMake, onClose }: { ctx: WorkspaceCtx; screen: { x: number; y: number }; onAct: (a: Act) => void; onMake: (kind: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  const left = Math.max(8, Math.min(screen.x, (typeof window === 'undefined' ? 1200 : window.innerWidth) - 232));
  const top = Math.max(56, Math.min(screen.y, (typeof window === 'undefined' ? 800 : window.innerHeight) - 360));
  const list = ctx.selection.length ? entries(ctx) : null;
  return (
    <div ref={ref} className="nl-ctxmenu nl-cv-ui" role="menu" aria-label={ctx.selection.length ? 'Actions' : 'Make something here'} style={{ left, top }}>
      {list
        ? [...list.primary.map((a) => ({ label: list.label(a), act: a })), ...list.more].map((e, k) => (
            <button key={k} type="button" role="menuitem" onClick={() => (onClose(), onAct(e.act))}>
              {e.label}
            </button>
          ))
        : MAKE.map((m) => (
            <button key={m.kind} type="button" role="menuitem" onClick={() => (onClose(), onMake(m.kind))}>
              {m.what}
            </button>
          ))}
      {!list && ctx.rep.items.length ? (
        <>
          <div className="nl-ctxmenu-h" role="presentation">
            Look at
          </div>
          {LOOK.map((l) => (
            <button key={l} type="button" role="menuitem" onClick={() => (onClose(), onAct({ kind: 'command', id: 'lens', args: { lens: l } }))}>
              {LENS_WORD[l].charAt(0).toUpperCase() + LENS_WORD[l].slice(1)}
            </button>
          ))}
          <button type="button" role="menuitem" onClick={() => (onClose(), onAct({ kind: 'command', id: 'across', args: { refs: [] } }))}>
            What my other workspaces say
          </button>
          <button type="button" role="menuitem" onClick={() => (onClose(), onAct({ kind: 'command', id: 'replay' }))}>
            How it came to be
          </button>
        </>
      ) : null}
    </div>
  );
}
