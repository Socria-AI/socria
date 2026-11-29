'use client';
// components/new-logos/primitives/Space.tsx — A 3D SPACE ON THE CANVAS: solids sized by the model's variables, what
// they measure beneath them in words and numbers, and the cross-section a slicing plane cuts.
//
// Everything shown is worked out by lib/new-logos/space.ts from the shared scope, so dragging r in the circle beside
// a sphere grows the sphere and its volume together. The drawing itself (Three.js) is loaded only in the browser, only
// while the space is on screen, and only where WebGL exists; without it the measures and a description remain.
// Selected, the camera can be turned, zoomed and set to a view; unselected, the space is moved like anything else.

import dynamic from 'next/dynamic';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { evalIn } from '@/lib/new-logos/compose';
import { formatNumber } from '@/lib/new-logos/expr';
import type { Axis3, PrimitiveOf } from '@/lib/new-logos/primitives';
import { crossSection, describeSpace, evalSolid, measureSolid, profile, solidWord, surfaceGrid, type Ev, type EvalSolid, type Section, type Vec3 } from '@/lib/new-logos/space';
import type { Drawn, DrawnSection, SpaceCanvasProps } from './SpaceCanvas';
import type { PrimProps } from './common';

const SpaceCanvas = dynamic(() => import('./SpaceCanvas').then((m) => m.SpaceCanvas), {
  ssr: false,
  loading: () => <div className="nl-space-wait">Drawing in 3D…</div>,
});

class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function themeColors(): SpaceCanvasProps['colors'] {
  const fallback = { ink: '#1f2328', faint: '#9aa0a6', accent: '#3a6fd4', fill: '#9fb4d6', ghost: '#3a6fd4', bg: '#ffffff' };
  if (typeof document === 'undefined') return fallback;
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  return { ink: v('--nl-text', fallback.ink), faint: v('--nl-faint', fallback.faint), accent: v('--nl-focus', fallback.accent), fill: v('--nl-solid', fallback.fill), ghost: v('--nl-focus', fallback.ghost), bg: v('--nl-bg', fallback.bg) };
}

const IX: Record<Axis3, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };
const AXES: Axis3[] = ['x', 'y', 'z'];

/** Where a cross-section sits, for its outline. */
function placeSection(es: EvalSolid, axis: Axis3, at: number, sec: Section): DrawnSection {
  const c: Vec3 = [...es.pos] as Vec3;
  c[IX[axis]] = at;
  if ((es.kind === 'cylinder' || es.kind === 'cone' || es.kind === 'prism') && axis !== 'z') c[2] = es.pos[2] + es.dims.h / 2;
  if (es.kind === 'revolve') return { section: sec, at: [at, 0, 0], axis };
  const others = AXES.filter((a) => a !== axis) as [Axis3, Axis3];
  const along: [Axis3, Axis3] = (es.kind === 'cylinder' || es.kind === 'prism') && axis !== 'z' ? [others.find((a) => a !== 'z') as Axis3, 'z'] : others;
  return { section: sec, at: c, axis, along };
}

const f = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : formatNumber(v, 4));

export function SpacePrim({ p, scope, selected, ghost }: PrimProps<'space'>) {
  const d = p.data;
  const ev: Ev = useMemo(() => (src, locals) => evalIn(scope, src, locals), [scope]);
  const solids = useMemo(() => d.solids.map((s) => evalSolid(s, ev)), [d.solids, ev]);
  const drawn: Drawn[] = useMemo(
    () => solids.map((es) => ({ es, ...(es.kind === 'surface' && !es.error ? { grid: surfaceGrid(es, ev) } : {}), ...((es.kind === 'revolve' || es.kind === 'curve') && !es.error ? { profile: profile(es, ev) } : {}) })),
    [solids, ev]
  );
  // another version, faintly: the same space as it is there (a frozen model, the values before a change)
  const ghosts: Drawn[] = useMemo(() => {
    if (!ghost) return [];
    const gp = ghost.comp.primitives.find((x): x is PrimitiveOf<'space'> => x.id === p.id && x.type === 'space');
    if (!gp) return [];
    const gev: Ev = (src, locals) => evalIn(ghost.scope, src, locals);
    return gp.data.solids
      .map((s) => evalSolid(s, gev))
      .filter((es) => !es.error && es.style !== 'ghost')
      .map((es) => ({ es, ...(es.kind === 'surface' ? { grid: surfaceGrid(es, gev) } : {}), ...(es.kind === 'revolve' || es.kind === 'curve' ? { profile: profile(es, gev) } : {}) }));
  }, [ghost, p.id]);
  const slice = useMemo(() => {
    if (!d.slice) return null;
    const at = ev(d.slice.at);
    if (at.error || !Number.isFinite(at.value)) return { axis: d.slice.axis, at: NaN, sections: [] as DrawnSection[], cuts: [] as { es: EvalSolid; c: Section | null | 'unsupported' }[] };
    const cuts = solids.filter((es) => es.style !== 'ghost' && es.kind !== 'plane' && es.kind !== 'vector' && es.kind !== 'point' && es.kind !== 'curve').map((es) => ({ es, c: crossSection(es, d.slice!.axis, at.value, ev) }));
    return { axis: d.slice.axis, at: at.value, sections: cuts.filter((x): x is { es: EvalSolid; c: Section } => !!x.c && x.c !== 'unsupported').map((x) => placeSection(x.es, d.slice!.axis, at.value, x.c)), cuts };
  }, [d.slice, solids, ev]);

  const box = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  const [gl, setGl] = useState<boolean | null>(null);
  const [view, setView] = useState(d.view);
  const [resetKey, setResetKey] = useState(0);
  const [colors, setColors] = useState<SpaceCanvasProps['colors'] | null>(null);
  useEffect(() => {
    setGl(hasWebGL());
    setColors(themeColors());
  }, []);
  useEffect(() => setView(d.view), [d.view]);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setOnScreen(true);
    const io = new IntersectionObserver((es) => setOnScreen(es.some((e) => e.isIntersecting)), { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // turning the camera inside a selected space is not a canvas pan or zoom
  useEffect(() => {
    const el = box.current;
    if (!el || !selected) return;
    const stop = (e: WheelEvent) => e.stopPropagation();
    el.addEventListener('wheel', stop, { passive: true });
    return () => el.removeEventListener('wheel', stop);
  }, [selected]);

  const words = useMemo(() => describeSpace(d, ev), [d, ev]);
  const measures = solids.filter((es) => es.style !== 'ghost' && !es.error).map((es) => ({ es, m: measureSolid(es, ev) })).filter(({ m }) => m.volume !== undefined || m.length !== undefined);
  const problems = solids.filter((es) => es.error);
  const fallback = <div className="nl-space-none">{gl === false ? 'This browser cannot draw in 3D here; the measures below are worked out all the same.' : 'The 3D view could not be drawn; the measures below are worked out all the same.'}</div>;

  return (
    <div className={`nl-space${selected ? ' is-live' : ''}`} ref={box}>
      <div className={`nl-space-view${selected ? ' nl-cv-noDrag' : ''}`} role="img" aria-label={`3D: ${words}`}>
        {gl && onScreen && colors ? (
          <Guard fallback={fallback}>
            <SpaceCanvas solids={drawn} ghosts={ghosts} slice={slice && Number.isFinite(slice.at) ? { axis: slice.axis, at: slice.at, sections: slice.sections } : null} extent={d.extent} axes={d.axes} view={view} resetKey={resetKey} interactive={selected} colors={colors} />
          </Guard>
        ) : gl === false ? (
          fallback
        ) : (
          <div className="nl-space-wait">Drawing in 3D…</div>
        )}
        {selected ? (
          <div className="nl-space-views" role="group" aria-label="Camera">
            {(['iso', 'front', 'top', 'side'] as const).map((v) => (
              <button key={v} type="button" className={`nl-linkish${view === v ? ' is-on' : ''}`} aria-pressed={view === v} onClick={() => (setView(v), setResetKey((k) => k + 1))}>
                {v === 'iso' ? '3D' : v[0].toUpperCase() + v.slice(1)}
              </button>
            ))}
            <button type="button" className="nl-linkish" onClick={() => setResetKey((k) => k + 1)}>
              Reset
            </button>
          </div>
        ) : null}
        {ghost && ghosts.length ? <div className="nl-space-ghostnote">Faintly: {ghost.label}</div> : null}
      </div>
      <dl className="nl-space-read">
        {measures.map(({ es, m }) => (
          <div key={es.id} className="nl-space-m" data-solid={es.kind}>
            <dt>{es.label || solidWord(es.kind)[0].toUpperCase() + solidWord(es.kind).slice(1)}</dt>
            <dd>
              {m.volume !== undefined ? (
                <span>
                  V = <b data-measure="volume">{f(m.volume)}</b>
                </span>
              ) : null}
              {m.area !== undefined ? (
                <span>
                  S = <b data-measure="area">{f(m.area)}</b>
                </span>
              ) : null}
              {m.length !== undefined ? (
                <span>
                  |v| = <b data-measure="length">{f(m.length)}</b>
                </span>
              ) : null}
            </dd>
          </div>
        ))}
        {slice ? (
          <div className="nl-space-m is-slice">
            <dt>
              Cross-section at {slice.axis} = {f(slice.at)}
            </dt>
            <dd>
              {slice.cuts.length === 0 ? (
                <span>nothing to cut</span>
              ) : (
                slice.cuts.map(({ es, c }) => (
                  <span key={es.id}>
                    {c === 'unsupported' ? `${solidWord(es.kind)}: not worked out for this slice` : c ? (
                      <>
                        {c.shape === 'sector' ? 'part of a circle' : c.shape === 'region' ? 'a curved region' : `a ${c.shape}`}, area <b data-measure="section">{f(c.area)}</b>
                      </>
                    ) : (
                      `misses the ${solidWord(es.kind)}`
                    )}
                  </span>
                ))
              )}
            </dd>
          </div>
        ) : null}
        {problems.map((es) => (
          <div key={es.id} className="nl-space-m is-problem">
            <dt>{solidWord(es.kind)}</dt>
            <dd>{es.error}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
