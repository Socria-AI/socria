'use client';
// components/new-logos/living/ViewSettings.tsx — HOW THIS PERSON'S CANVAS LOOKS AND MOVES: one small menu in the top
// bar (also reachable in words: "turn off animations", "use graph paper"). Choices are this device's own.

import { useEffect, useRef, useState } from 'react';
import { BACKGROUNDS, BACKGROUND_WORD, type MotionPref } from '@/lib/new-logos/living';
import { usePrefs } from './prefs';

const MOTION_WORD: Record<MotionPref, string> = { system: 'As the system sets', full: 'Full', subtle: 'Subtle', reduced: 'Reduced' };

export function ViewSettings() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [open]);
  return (
    <div className="nl-viewset" ref={box}>
      <button type="button" className="nl-top-link nl-linkish" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
        View
      </button>
      {open ? (
        <div className="nl-viewset-panel" role="dialog" aria-label="How the canvas looks and moves">
          <ViewSettingsBody />
        </div>
      ) : null}
    </div>
  );
}

/** The choices themselves: how the canvas moves, looks and behaves while working (in the dock's Settings, too). */
export function ViewSettingsBody() {
  const { prefs, set, motion } = usePrefs();
  return (
    <>
    <fieldset>
      <legend>Motion</legend>
      {(['system', 'full', 'subtle', 'reduced'] as const).map((m) => (
        <label key={m}>
          <input type="radio" name="nl-motion" checked={prefs.motion === m} onChange={() => set({ motion: m })} /> {MOTION_WORD[m]}
          {m === 'system' && prefs.motion === 'system' ? <span className="nl-hint"> (now {motion})</span> : null}
        </label>
      ))}
    </fieldset>
    <fieldset>
      <legend>Background</legend>
      <div className="nl-viewset-bgs">
        {BACKGROUNDS.map((b) => (
          <button key={b} type="button" className={`nl-viewset-bg is-${b}`} aria-pressed={prefs.background === b} onClick={() => set({ background: b })}>
            <span className="nl-viewset-swatch" aria-hidden="true" />
            {BACKGROUND_WORD[b]}
          </button>
        ))}
      </div>
    </fieldset>
    <fieldset>
      <legend>While working</legend>
      <label>
        <input type="checkbox" checked={prefs.snapping} onChange={(e) => set({ snapping: e.target.checked })} /> Snap to line things up (hold Alt to drag freely)
      </label>
      <label>
        <input type="checkbox" checked={prefs.relations === 'all'} onChange={(e) => set({ relations: e.target.checked ? 'all' : 'quiet' })} /> Always show connections in full
      </label>
      <label>
        <input type="checkbox" checked={prefs.sound} onChange={(e) => set({ sound: e.target.checked })} /> Small sounds when things snap or connect
      </label>
    </fieldset>
    </>
  );
}
