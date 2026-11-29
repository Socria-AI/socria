'use client';
// components/ux-v0/design/Vector.tsx — vector editing of the drawings on an artboard (lib/ux-v0/design/vector.ts).
//
// The panel acts on what is selected on the canvas: a path can have its nodes and handles edited (the path editor),
// its outline grown or shrunk, and be joined with, cut from, intersected with or excluded from another path of the
// same drawing; anything else can be masked with a shape; and a new shape can be put on the artboard, in one of the
// design's own colours. Every change is the person's, by hand, and a version like any other: undo brings it back.
//
// The path editor draws only what it reads as numbers — the path's nodes and handles, and the other paths of the same
// drawing as grey context — never the artboard's markup itself, which is only ever drawn in its sandboxed frame.

import { useEffect, useMemo, useRef, useState } from 'react';
import { SHAPE_KINDS, deleteNode, insertNode, moveHandle, moveNode, overlayPoints, readPath, toggleSmooth, writePath, type BoolOp, type VPath } from '@/lib/ux-v0/design/vector';

export interface VectorTarget {
  artboard: { id: string; name: string; locked: boolean } | null;
  /** the selected element: its id, its tag, its box on the artboard */
  element: { id: string; tag: string; box: { w: number; h: number } | null } | null;
  /** the drawing (<svg>) the selection is, or is in: a new shape can join it, to be combined with its paths */
  drawing: string | null;
}

export function VectorPanel(p: {
  target: VectorTarget;
  colours: { name: string; value: string }[];
  pair: { a: string | null; b: string | null };
  busy: boolean;
  onInsert: (kind: string, fill: string, into: string | null) => void;
  onEdit: () => void;
  onOffset: (by: number) => void;
  onPair: (which: 'a' | 'b') => void;
  onBoolean: (op: BoolOp) => void;
  onMask: (kind: string) => void;
}) {
  const [kind, setKind] = useState('blob');
  const [fill, setFill] = useState(p.colours[0]?.value ?? '#1c1b18');
  const [mask, setMask] = useState('circle');
  const el = p.target.element;
  const isPath = el?.tag === 'path';
  const locked = !!p.target.artboard?.locked;
  return (
    <div className="dx-tool dx-vector">
      <p className="dx-tool-lede">Draw and reshape on the artboard itself: put a shape on it, edit a path’s nodes and curves, join or cut shapes, mask anything with a shape. Select something on the canvas to work on it.</p>
      <section>
        <h4>A new shape</h4>
        <div className="dx-row dx-wrap">
          <select className="dx-in dx-vx-kind" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Shape">
            {SHAPE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
          <span className="dx-vx-swatches" role="radiogroup" aria-label="Its colour">
            {p.colours.slice(0, 8).map((c) => (
              <button key={c.value + c.name} type="button" role="radio" aria-checked={fill === (c.name ? `var(--${c.name})` : c.value)} className={`dx-swatch${fill === (c.name ? `var(--${c.name})` : c.value) ? ' is-on' : ''}`} style={{ background: c.value }} title={c.name ? `--${c.name} ${c.value}` : c.value} onClick={() => setFill(c.name ? `var(--${c.name})` : c.value)} />
            ))}
          </span>
        </div>
        <div className="dx-row dx-wrap">
          <button type="button" className="dx-btn" disabled={!p.target.artboard || locked || p.busy} onClick={() => p.onInsert(kind, fill, null)}>
            {p.target.artboard ? `Put it on “${p.target.artboard.name}”` : 'Select an artboard first'}
          </button>
          {p.target.drawing ? (
            <button type="button" className="dx-btn" disabled={locked || p.busy} onClick={() => p.onInsert(kind, fill, p.target.drawing)} title="Into the drawing selected, overlapping its middle: then join it, cut it out or intersect it with its other paths">
              Add it to the selected drawing
            </button>
          ) : null}
        </div>
      </section>
      <section>
        <h4>The selected path</h4>
        {isPath ? (
          <>
            <div className="dx-row dx-wrap">
              <button type="button" className="dx-btn dx-primary" disabled={locked || p.busy} onClick={p.onEdit}>
                Edit its nodes and curves
              </button>
              <button type="button" className="dx-btn" disabled={locked || p.busy} onClick={() => p.onOffset(1)} title="Its outline moved outward">
                Grow outline
              </button>
              <button type="button" className="dx-btn" disabled={locked || p.busy} onClick={() => p.onOffset(-1)} title="Its outline moved inward">
                Shrink outline
              </button>
            </div>
          </>
        ) : (
          <p className="dx-muted">{el ? 'The selection is not a path. Select a shape inside a drawing to edit it.' : 'Select a path on the canvas.'}</p>
        )}
      </section>
      <section>
        <h4>Join, cut, intersect</h4>
        <p className="dx-muted">Two paths of the same drawing: the first becomes the result, the second is used up.</p>
        <div className="dx-row dx-wrap">
          <button type="button" className="dx-btn" disabled={!isPath} onClick={() => p.onPair('a')}>
            {p.pair.a ? `First: ${p.pair.a}` : 'Use as the first'}
          </button>
          <button type="button" className="dx-btn" disabled={!isPath} onClick={() => p.onPair('b')}>
            {p.pair.b ? `Second: ${p.pair.b}` : 'Use as the second'}
          </button>
        </div>
        <div className="dx-row dx-wrap">
          {(
            [
              ['union', 'Join'],
              ['subtract', 'Cut out'],
              ['intersect', 'Intersect'],
              ['exclude', 'Exclude overlap'],
            ] as [BoolOp, string][]
          ).map(([op, name]) => (
            <button key={op} type="button" className="dx-btn" disabled={!p.pair.a || !p.pair.b || p.pair.a === p.pair.b || locked || p.busy} onClick={() => p.onBoolean(op)}>
              {name}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h4>Mask with a shape</h4>
        <div className="dx-row dx-wrap">
          <select className="dx-in dx-vx-kind" value={mask} onChange={(e) => setMask(e.target.value)} aria-label="Mask shape">
            {SHAPE_KINDS.filter((k) => !/^(line|arc|wave)$/.test(k.id)).map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
          <button type="button" className="dx-btn" disabled={!el || locked || p.busy} onClick={() => p.onMask(mask)}>
            {el ? 'Mask the selection' : 'Select something to mask'}
          </button>
        </div>
      </section>
    </div>
  );
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const cubic = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
};

/** Where on a path a double-click falls: the subpath, the segment and the point along it (sampled, nearest). */
function nearestOnPath(p: VPath, at: { x: number; y: number }): { s: number; seg: number; t: number; d: number } | null {
  let best: { s: number; seg: number; t: number; d: number } | null = null;
  p.subpaths.forEach((sp, s) => {
    const n = sp.nodes.length;
    const segs = sp.closed ? n : n - 1;
    for (let seg = 0; seg < segs; seg++) {
      const a = sp.nodes[seg];
      const b = sp.nodes[(seg + 1) % n];
      const c1 = a.out ?? a;
      const c2 = b.in ?? b;
      for (let k = 1; k < 32; k++) {
        const t = k / 32;
        const q = { x: cubic(a.x, c1.x, c2.x, b.x, t), y: cubic(a.y, c1.y, c2.y, b.y, t) };
        const d = dist(q, at);
        if (!best || d < best.d) best = { s, seg, t, d };
      }
    }
  });
  return best;
}

/**
 * The path editor: the path drawn large in its own coordinates, with every node and handle draggable. Drag a node to
 * move it (its handles go with it), a handle to shape its curve (a smooth node keeps its other handle in line); double-
 * click the path to add a node there; select a node and press Delete to remove it, or make it smooth or a corner.
 * Nothing reaches the artboard until Apply; Cancel leaves it as it was.
 */
export function PathEditor(p: { d: string; viewBox: { x: number; y: number; w: number; h: number }; context: { d: string; fill: string }[]; fill: string; name: string; onApply: (d: string) => void; onClose: () => void }) {
  const [path, setPath] = useState<VPath>(() => readPath(p.d));
  const [sel, setSel] = useState<{ s: number; i: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ kind: 'node' | 'in' | 'out'; s: number; i: number; last: { x: number; y: number } } | null>(null);
  const d = useMemo(() => writePath(path, 2), [path]);
  const pts = useMemo(() => overlayPoints(path), [path]);
  const vb = p.viewBox;
  const r = Math.max(vb.w, vb.h) / 110;
  const toUser = (e: { clientX: number; clientY: number }) => {
    const el = svg.current;
    const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: pt.x, y: pt.y };
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        setPath((x) => deleteNode(x, sel.s, sel.i));
        setSel(null);
      } else if (e.key === 'Escape') p.onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [sel, p]);
  const node = sel ? path.subpaths[sel.s]?.nodes[sel.i] : null;
  return (
    <div className="dx-modal" role="dialog" aria-label={`Edit the path ${p.name}`}>
      <div className="dx-modal-box dx-vx-editor">
        <header className="dx-row">
          <b>Edit the path</b>
          <span className="dx-muted">
            {path.subpaths.reduce((n, s) => n + s.nodes.length, 0)} nodes · drag a node or a handle · double-click the path to add a node · select a node and press Delete to remove it
          </span>
        </header>
        <svg
          ref={svg}
          className="dx-vx-stage"
          viewBox={`${vb.x - vb.w * 0.06} ${vb.y - vb.h * 0.06} ${vb.w * 1.12} ${vb.h * 1.12}`}
          onPointerMove={(e) => {
            const g = drag.current;
            const at = toUser(e);
            if (!g || !at) return;
            if (g.kind === 'node') {
              const dx = at.x - g.last.x;
              const dy = at.y - g.last.y;
              g.last = at;
              setPath((x) => moveNode(x, g.s, g.i, dx, dy));
            } else setPath((x) => moveHandle(x, g.s, g.i, g.kind as 'in' | 'out', at.x, at.y, x.subpaths[g.s]?.nodes[g.i]?.smooth ?? false));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerLeave={() => (drag.current = null)}
        >
          {p.context.map((c, i) => (
            <path key={i} d={c.d} fill="#e4e1d8" stroke="none" />
          ))}
          <path
            d={d}
            fill={p.fill}
            fillOpacity={0.55}
            stroke="#1c1b18"
            strokeWidth={r / 3}
            onDoubleClick={(e) => {
              const at = toUser(e);
              const hit = at ? nearestOnPath(path, at) : null;
              if (hit) setPath((x) => insertNode(x, hit.s, hit.seg, hit.t));
            }}
          />
          {pts
            .filter((q) => q.kind !== 'node')
            .map((q) => {
              const n = path.subpaths[q.s]?.nodes[q.i];
              return n ? <line key={`l${q.s}-${q.i}-${q.kind}`} x1={n.x} y1={n.y} x2={q.x} y2={q.y} stroke="#2f6bff" strokeWidth={r / 4} /> : null;
            })}
          {pts.map((q) => (
            <circle
              key={`${q.s}-${q.i}-${q.kind}`}
              cx={q.x}
              cy={q.y}
              r={q.kind === 'node' ? r : r * 0.75}
              className={`dx-vx-pt is-${q.kind}${sel && sel.s === q.s && sel.i === q.i && q.kind === 'node' ? ' is-sel' : ''}`}
              strokeWidth={r / 3}
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as Element).setPointerCapture?.(e.pointerId);
                const at = toUser(e);
                if (!at) return;
                drag.current = { kind: q.kind, s: q.s, i: q.i, last: at };
                if (q.kind === 'node') setSel({ s: q.s, i: q.i });
              }}
            />
          ))}
        </svg>
        <div className="dx-row dx-end">
          <button type="button" className="dx-btn" disabled={!node} onClick={() => sel && setPath((x) => toggleSmooth(x, sel.s, sel.i))}>
            {node?.smooth ? 'Make it a corner' : 'Make it smooth'}
          </button>
          <button type="button" className="dx-btn" disabled={!node} onClick={() => sel && (setPath((x) => deleteNode(x, sel.s, sel.i)), setSel(null))}>
            Remove the node
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="dx-btn dx-ghost" onClick={p.onClose}>
            Cancel
          </button>
          <button type="button" className="dx-btn dx-primary" onClick={() => p.onApply(d)} disabled={d === p.d}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
