'use client';
// components/new-logos/living/prefs.tsx — THE PERSON'S CANVAS PREFERENCES, on this device: motion, sound, background,
// snapping, how loud connections are. Read and written through one hook, shared across tabs, and applied to the page
// as data attributes so the stylesheet does the rest (lib/new-logos/living.ts holds the choices and their meaning).
//
// Motion follows the system's reduced-motion setting until the person chooses otherwise. Nothing here is shared with
// anyone else or stored with a workspace: it changes how this person's canvas looks and moves, never what it holds.

import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PREFS, MOTION, motionLevel, sanitizePrefs, type CanvasPrefs, type MotionLevel } from '@/lib/new-logos/living';

const KEY = 'nl.prefs';
const EVENT = 'nl-prefs';

function read(): CanvasPrefs {
  try {
    return sanitizePrefs(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_PREFS;
  }
}
const systemReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The motion level now, for code outside React (a ripple's timing, a sound). */
export function currentMotion(): MotionLevel {
  if (typeof document === 'undefined') return 'full';
  const m = document.documentElement.dataset.nlMotion;
  return m === 'subtle' || m === 'reduced' ? m : 'full';
}
export const motionMs = (k: keyof (typeof MOTION)['full']) => MOTION[currentMotion()][k];

/** Apply the preferences to the page (as attributes the stylesheet reads). */
function apply(p: CanvasPrefs) {
  const el = document.documentElement;
  el.dataset.nlMotion = motionLevel(p.motion, systemReduced());
  el.dataset.nlBg = p.background;
  el.dataset.nlRelations = p.relations;
  el.dataset.nlSound = p.sound ? 'on' : 'off';
  el.dataset.nlSnap = p.snapping ? 'on' : 'off';
  el.dataset.nlDock = p.dock ? 'shown' : 'hidden';
}

export function usePrefs(): { prefs: CanvasPrefs; set: (patch: Partial<CanvasPrefs>) => void; motion: MotionLevel } {
  const [prefs, setPrefs] = useState<CanvasPrefs>(DEFAULT_PREFS);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const p = read();
    setPrefs(p);
    setReduced(systemReduced());
    apply(p);
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMq = () => (setReduced(systemReduced()), apply(read()));
    const onChange = () => {
      const q = read();
      setPrefs(q);
      apply(q);
    };
    mq?.addEventListener?.('change', onMq);
    window.addEventListener('storage', onChange);
    window.addEventListener(EVENT, onChange);
    return () => {
      mq?.removeEventListener?.('change', onMq);
      window.removeEventListener('storage', onChange);
      window.removeEventListener(EVENT, onChange);
    };
  }, []);
  const set = useCallback((patch: Partial<CanvasPrefs>) => setCanvasPrefs(patch), []);
  return { prefs, set, motion: motionLevel(prefs.motion, reduced) };
}

/** Change the preferences from anywhere (a command, a menu): saved on this device and applied at once. */
export function setCanvasPrefs(patch: Partial<CanvasPrefs>) {
  const next = sanitizePrefs({ ...read(), ...patch });
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage refused: applied for this visit */
  }
  apply(next);
  window.dispatchEvent(new Event(EVENT));
}
