'use client';
// components/new-logos/represent/Steer.tsx — STEERING A CREATIVE COLLECTION, by hand.
//
// Opened from the action bar beside what is selected, and gone when it is not wanted: the poles this task can be
// steered between (chosen for it, never a fixed set of sliders), what the person has said they want, what they asked
// to avoid, and what has been inferred from what they shortlisted and set aside (which they can disregard). Moving a
// pole changes the exploration's preferences at once, here, with no request; new candidates come only when the person
// asks for them ("Generate with these"). Everything here can also be said in words.

import { useEffect, useRef, useState } from 'react';
import type { CreativePrefs } from '@/lib/new-logos/allocator/state';
import type { PrefsView } from '@/lib/new-logos/generation/prefs';

export function Steer({
  prefs,
  view,
  at,
  onPole,
  onUnsay,
  onUnavoid,
  onDisregard,
  onGenerate,
  onClose,
}: {
  prefs: CreativePrefs | undefined;
  view: PrefsView;
  at: { x: number; y: number };
  onPole: (id: string, value: number) => void;
  onUnsay: (phrase: string) => void;
  onUnavoid: (phrase: string) => void;
  onDisregard: () => void;
  onGenerate: () => void;
  onClose: () => void;
}) {
  const dims = prefs?.dims ?? [];
  // where each pole sits while it is being moved (committed when it is let go)
  const [moving, setMoving] = useState<Record<string, number>>({});
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.nl-actbar') && onClose();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => (window.removeEventListener('pointerdown', away, true), window.removeEventListener('keydown', esc, true));
  }, [onClose]);
  const commit = (id: string) => {
    const v = moving[id];
    if (v === undefined) return;
    setMoving(({ [id]: _, ...rest }) => rest);
    onPole(id, v);
  };
  const inferred = view.inferred && (view.likes.length > 0 || view.dislikes.length > 0);
  return (
    <div ref={box} className="nl-steer nl-cv-ui" role="dialog" aria-label="Steer the next candidates" style={{ left: at.x, top: at.y }}>
      {dims.length ? (
        <div className="nl-steer-dims">
          {dims.map((d) => {
            const v = moving[d.id] ?? d.at;
            return (
              <label key={d.id} className="nl-steer-dim">
                <span className="nl-steer-pole">{d.low}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(v * 100)}
                  aria-label={`${d.low} to ${d.high}`}
                  aria-valuetext={v < 0.4 ? `leaning ${d.low.toLowerCase()}` : v > 0.6 ? `leaning ${d.high.toLowerCase()}` : 'neither way'}
                  onChange={(e) => setMoving((m) => ({ ...m, [d.id]: Number(e.target.value) / 100 }))}
                  onPointerUp={() => commit(d.id)}
                  onKeyUp={() => commit(d.id)}
                  onBlur={() => commit(d.id)}
                />
                <span className="nl-steer-pole">{d.high}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <p className="nl-steer-none">Say how to steer it (“shorter”, “less corporate”), or ask for more first.</p>
      )}
      {view.said.length || view.avoid.length ? (
        <div className="nl-steer-said" aria-label="What you said">
          {view.said.map((p) => (
            <button key={`s:${p}`} type="button" className="nl-steer-chip" onClick={() => onUnsay(p)} aria-label={`Take back “${p}”`}>
              {p} <span aria-hidden="true">×</span>
            </button>
          ))}
          {view.avoid.map((p) => (
            <button key={`a:${p}`} type="button" className="nl-steer-chip is-avoid" onClick={() => onUnavoid(p)} aria-label={`Stop avoiding “${p}”`}>
              not {p} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : null}
      {inferred ? (
        <p className="nl-steer-inferred">
          From what you kept: {[...view.likes, ...view.dislikes.map((t) => `not ${t}`)].join(', ')}.{' '}
          <button type="button" className="nl-linkish" onClick={onDisregard}>
            Disregard
          </button>
        </p>
      ) : null}
      <button type="button" className="nl-steer-go" onClick={onGenerate}>
        Generate with these
      </button>
    </div>
  );
}
