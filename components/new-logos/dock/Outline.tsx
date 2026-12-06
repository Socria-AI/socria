'use client';
// components/new-logos/dock/Outline.tsx — THE OUTLINE PANEL: the structure of the canvas as a tree, live. Choosing an
// entry takes the canvas there (pan and zoom; nothing else moves); the entry for what is selected on the canvas is
// marked, and the tree opens to it. Entries can be renamed in place, dragged into a group (or out to the top), pinned,
// opened, folded on the canvas, or removed — each through the workspace's own operation engine, so validated, saved and
// undoable like any other change. Search narrows a large outline to what matches. The tree's own folding is only a
// way of looking: folding an entry here changes nothing on the canvas.

import { useEffect, useMemo, useRef, useState } from 'react';
import { filterOutline, findInOutline, type OutlineNode } from '@/lib/new-logos/outline';
import { useDock, type CanvasLink } from './state';

const DRAG = 'application/x-nl-outline';
const RENAMEABLE = (ref: string) => /^(r|g|n):/.test(ref);
const MOVABLE = (n: OutlineNode) => n.kind !== 'workspace' && n.kind !== 'section' && n.kind !== 'deferred' && n.refs.length > 0;
const dragRefsOf = (n: OutlineNode) => (n.kind === 'group' ? [n.ref] : n.kind === 'model' ? n.refs : [n.ref]);

function Glyph({ kind }: { kind: OutlineNode['kind'] }) {
  const p = { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, 'aria-hidden': true } as const;
  switch (kind) {
    case 'group':
      return (
        <svg {...p}>
          <rect x="1.5" y="2.5" width="9" height="7" rx="1.2" strokeDasharray="2 1.4" />
        </svg>
      );
    case 'model':
      return (
        <svg {...p}>
          <path d="M3 2.5h6M3 2.5l3 3.5-3 3.5h6" strokeLinejoin="round" />
        </svg>
      );
    case 'question':
    case 'unknown':
      return (
        <svg {...p}>
          <path d="M4.3 4.3a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.7-.9 1.3M6 9.3v.2" strokeLinecap="round" />
        </svg>
      );
    case 'objective':
    case 'goal':
      return (
        <svg {...p}>
          <circle cx="6" cy="6" r="4" />
          <circle cx="6" cy="6" r="1.4" />
        </svg>
      );
    case 'artifact':
    case 'node':
      return (
        <svg {...p}>
          <path d="M3 1.5h4l2 2v7H3z" strokeLinejoin="round" />
        </svg>
      );
    case 'source':
    case 'document':
      return (
        <svg {...p}>
          <path d="M3 1.5h4l2 2v7H3zM4.5 6h3M4.5 8h2" strokeLinejoin="round" />
        </svg>
      );
    case 'section':
      return (
        <svg {...p}>
          <path d="M2 3h8M2 6h8M2 9h5" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg {...p}>
          <circle cx="6" cy="6" r="1.7" fill="currentColor" stroke="none" />
        </svg>
      );
  }
}

const KIND_SAY: Partial<Record<OutlineNode['kind'], string>> = { group: 'group', model: 'model', objective: 'objective', artifact: 'artifact', section: '' };

export function OutlinePanel() {
  const dock = useDock();
  const canvas = dock?.canvas ?? null;
  if (!canvas)
    return (
      <>
        <div className="nl-dp-head">Outline</div>
        <p className="nl-dp-empty">The outline shows the structure of a canvas. Open a workspace to see its outline.</p>
        <button type="button" className="nl-dp-row" onClick={() => dock?.open('workspaces')}>
          Go to your workspaces
        </button>
      </>
    );
  return <OutlineTree key={canvas.key} canvas={canvas} />;
}

function OutlineTree({ canvas }: { canvas: CanvasLink }) {
  const [q, setQ] = useState('');
  // the tree's own folding: groups and sections open, models (their parts) folded, until the person changes it
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ node: OutlineNode; x: number; y: number } | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const { node: root, matches } = useMemo(() => filterOutline(canvas.outline, q), [canvas.outline, q]);
  const searching = q.trim().length > 0;
  const isOpen = (n: OutlineNode) => (searching ? true : open[n.ref + n.kind] ?? (n.kind === 'group' || n.kind === 'section'));
  const selected = useMemo(() => new Set(canvas.selection), [canvas.selection]);
  const isSelected = (n: OutlineNode) => (n.kind === 'model' ? n.refs.some((r) => selected.has(r)) && !n.children.some((c) => selected.has(c.ref)) : selected.has(n.ref));

  // the canvas's selection, found in the tree: everything above it opened, and the entry brought into view
  useEffect(() => {
    const ref = canvas.selection[0];
    if (!ref) return;
    const path = findInOutline(canvas.outline, ref);
    if (!path.length) return;
    setOpen((o) => {
      const next = { ...o };
      for (const p of path.slice(0, -1)) next[p.ref + p.kind] = true;
      return next;
    });
    window.requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-oref="${CSS.escape(ref)}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [canvas.selection, canvas.outline]);

  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => !(e.target as HTMLElement).closest?.('.nl-ol-menu') && setMenu(null);
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenu(null);
      }
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc, true);
    return () => (document.removeEventListener('pointerdown', away, true), document.removeEventListener('keydown', esc, true));
  }, [menu]);

  const locate = (n: OutlineNode) => {
    if (n.kind === 'section' || n.kind === 'workspace') return;
    // a concept kept for later is taken up: explored, beside what it belongs to
    if (n.kind === 'deferred') return canvas.act({ do: 'explore', concept: n.label, ...(n.refs[0] ? { near: n.refs[0] } : {}) });
    canvas.act({ do: 'locate', ref: n.ref, refs: n.refs });
  };
  const fold = (n: OutlineNode, to?: boolean) => setOpen((o) => ({ ...o, [n.ref + n.kind]: to ?? !isOpen(n) }));
  const setAll = (to: boolean) => {
    const next: Record<string, boolean> = {};
    const walk = (n: OutlineNode) => {
      if (n.children.length) next[n.ref + n.kind] = to;
      n.children.forEach(walk);
    };
    canvas.outline.children.forEach(walk);
    setOpen(next);
  };

  // moving between entries with the keyboard, as in a file tree
  const onKey = (e: React.KeyboardEvent, n: OutlineNode) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-orow]') ?? [])];
    const k = rows.indexOf(e.currentTarget as HTMLElement);
    if (e.key === 'ArrowDown') (e.preventDefault(), rows[k + 1]?.focus());
    else if (e.key === 'ArrowUp') (e.preventDefault(), rows[k - 1]?.focus());
    else if (e.key === 'ArrowRight' && n.children.length && !isOpen(n)) (e.preventDefault(), fold(n, true));
    else if (e.key === 'ArrowLeft' && n.children.length && isOpen(n)) (e.preventDefault(), fold(n, false));
    else if (e.key === 'F2' && RENAMEABLE(n.ref)) (e.preventDefault(), setRenaming(n.ref + n.kind));
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setMenu({ node: n, x: r.right - 160, y: r.bottom });
    }
  };

  const drop = (target: string | null, e: React.DragEvent) => {
    e.preventDefault();
    setDropOn(null);
    const raw = e.dataTransfer.getData(DRAG);
    if (!raw) return;
    try {
      const refs = (JSON.parse(raw) as string[]).filter((r) => r !== (target ? `g:${target}` : ''));
      if (refs.length) canvas.act({ do: 'regroup', refs, into: target });
    } catch {
      /* not one of ours */
    }
  };

  const row = (n: OutlineNode, depth: number): React.ReactNode => {
    const key = n.ref + n.kind;
    const kids = n.children.length > 0;
    const isGroup = n.kind === 'group';
    const gid = isGroup ? n.ref.slice(2) : null;
    const editing = renaming === key;
    return (
      <li key={key} role="none">
        <div
          role="treeitem"
          aria-level={depth + 1}
          aria-expanded={kids ? isOpen(n) : undefined}
          aria-selected={isSelected(n)}
          tabIndex={0}
          data-orow
          data-oref={n.ref}
          data-okind={n.kind}
          className={`nl-ol-row${isSelected(n) ? ' is-selected' : ''}${n.minor ? ' is-minor' : ''}${n.kind === 'section' ? ' is-section' : ''}${dropOn === key ? ' is-drop' : ''}`}
          style={{ paddingLeft: 6 + depth * 14 }}
          draggable={MOVABLE(n) && !editing}
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG, JSON.stringify(dragRefsOf(n)));
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            if (!isGroup || !e.dataTransfer.types.includes(DRAG)) return;
            e.preventDefault();
            setDropOn(key);
          }}
          onDragLeave={() => dropOn === key && setDropOn(null)}
          onDrop={(e) => isGroup && drop(gid, e)}
          onClick={() => !editing && locate(n)}
          onDoubleClick={(e) => {
            if (!RENAMEABLE(n.ref) || n.kind === 'section') return;
            e.preventDefault();
            setRenaming(key);
          }}
          onContextMenu={(e) => {
            if (n.kind === 'section') return;
            e.preventDefault();
            setMenu({ node: n, x: e.clientX, y: e.clientY });
          }}
          onKeyDown={(e) => {
            if (editing) return;
            if (e.key === 'Enter') return locate(n);
            onKey(e, n);
          }}
        >
          {kids ? (
            <button
              type="button"
              className={`nl-ol-twist${isOpen(n) ? ' is-open' : ''}`}
              aria-label={isOpen(n) ? 'Fold' : 'Unfold'}
              tabIndex={-1}
              onClick={(e) => (e.stopPropagation(), fold(n))}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="m3.5 2 3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : (
            <span className="nl-ol-twist is-leaf" aria-hidden="true" />
          )}
          <span className="nl-ol-glyph">
            <Glyph kind={n.kind} />
          </span>
          {editing ? (
            <input
              className="nl-in nl-ol-rename"
              defaultValue={n.label}
              autoFocus
              data-renaming
              aria-label={`Rename ${n.label}`}
              onClick={(e) => e.stopPropagation()}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenaming(null);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const name = e.currentTarget.value.trim();
                  setRenaming(null);
                  if (name && name !== n.label) canvas.act({ do: 'rename', ref: n.ref, name });
                }
              }}
              onBlur={(e) => {
                const name = e.currentTarget.value.trim();
                setRenaming(null);
                if (name && name !== n.label) canvas.act({ do: 'rename', ref: n.ref, name });
              }}
            />
          ) : (
            <span className="nl-ol-label">{n.label}</span>
          )}
          {n.pinned ? (
            <span className="nl-ol-mark" title="Pinned" aria-label="Pinned">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M3.5 1.5h3l-.4 3 1.6 1.4H2.3L3.9 4.5zM5 6v2.6" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
              </svg>
            </span>
          ) : null}
          {n.collapsed ? <span className="nl-ol-tag">folded</span> : null}
          {(n.kind === 'group' || n.kind === 'model' || n.kind === 'section') && n.children.length ? <span className="nl-ol-count">{n.children.length}</span> : null}
          {n.kind !== 'section' ? (
            <button
              type="button"
              className="nl-ol-more"
              aria-label={`Actions for ${n.label}`}
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setMenu({ node: n, x: r.left, y: r.bottom + 2 });
              }}
            >
              ⋯
            </button>
          ) : null}
        </div>
        {kids && isOpen(n) ? (
          <ul role="group" className="nl-ol-kids">
            {n.children.map((c) => row(c, depth + 1))}
          </ul>
        ) : null}
      </li>
    );
  };

  const m = menu?.node;
  const inGroup = m ? canvas.groupOf(m.kind === 'group' ? m.ref : m.kind === 'model' ? m.refs[0] : m.ref) : null;
  const act = (f: () => void) => () => (setMenu(null), f());
  return (
    <div className="nl-ol" data-dock-keep>
      <div
        className={`nl-ol-top${dropOn === '@top' ? ' is-drop' : ''}`}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG)) return;
          e.preventDefault();
          setDropOn('@top');
        }}
        onDragLeave={() => dropOn === '@top' && setDropOn(null)}
        onDrop={(e) => drop(null, e)}
        title="Drop here to take it out of its group"
      >
        <span className="nl-dp-head is-inline">{canvas.title}</span>
        <span className="nl-ol-tools">
          <button type="button" className="nl-linkish" onClick={() => setAll(true)}>
            Unfold all
          </button>
          <button type="button" className="nl-linkish" onClick={() => setAll(false)}>
            Fold all
          </button>
        </span>
      </div>
      <input className="nl-in nl-dp-search" type="search" placeholder="Find in this outline" aria-label="Find in this outline" value={q} onChange={(e) => setQ(e.target.value)} />
      {searching ? <p className="nl-dp-note">{matches ? `${matches} found` : 'Nothing in this outline matches.'}</p> : null}
      <div className="nl-ol-scroll nl-cv-scroll" ref={list}>
        {root.children.length ? (
          <ul role="tree" aria-label="Outline of this canvas" className="nl-ol-tree">
            {root.children.map((c) => row(c, 0))}
          </ul>
        ) : !searching ? (
          <p className="nl-dp-empty">Nothing on this canvas yet. What you make, group and keep here will be outlined as you go.</p>
        ) : null}
      </div>
      {m ? (
        <div className="nl-ol-menu nl-menu-pop" role="menu" style={{ left: Math.min(menu!.x, window.innerWidth - 200), top: Math.min(menu!.y, window.innerHeight - 260) }}>
          <button type="button" role="menuitem" onClick={act(() => locate(m))}>
            Go to it
          </button>
          {RENAMEABLE(m.ref) ? (
            <button type="button" role="menuitem" onClick={act(() => setRenaming(m.ref + m.kind))}>
              Rename
            </button>
          ) : null}
          {m.kind !== 'group' && m.kind !== 'model' && /^(r|n|s):/.test(m.ref) ? (
            <button type="button" role="menuitem" onClick={act(() => canvas.act({ do: m.pinned ? 'unpin' : 'pin', ref: m.ref }))}>
              {m.pinned ? 'Unpin' : 'Pin where it is'}
            </button>
          ) : null}
          {m.ref.startsWith('r:') ? (
            <button type="button" role="menuitem" onClick={act(() => canvas.act({ do: 'inspect', ref: m.ref }))}>
              Open it up
            </button>
          ) : null}
          {m.kind === 'group' ? (
            <>
              <button type="button" role="menuitem" onClick={act(() => canvas.act({ do: m.collapsed ? 'expand' : 'collapse', ref: m.ref }))}>
                {m.collapsed ? 'Unfold on the canvas' : 'Fold on the canvas'}
              </button>
              <button type="button" role="menuitem" onClick={act(() => canvas.act({ do: 'ungroup', ref: m.ref }))}>
                Ungroup
              </button>
            </>
          ) : null}
          {inGroup ? (
            <button type="button" role="menuitem" onClick={act(() => canvas.act({ do: 'regroup', refs: dragRefsOf(m), into: null }))}>
              Take out of its group
            </button>
          ) : null}
          {m.kind !== 'model' && m.kind !== 'group' ? (
            <button type="button" role="menuitem" className="is-danger" onClick={act(() => canvas.act({ do: 'remove', ref: m.ref }))}>
              Remove
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="nl-dp-foot">Drag an entry onto a group to put it there, or onto the workspace’s name to take it out.</p>
    </div>
  );
}

export { KIND_SAY };
