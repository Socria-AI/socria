'use client';
// components/new-logos/living/playback.ts — PLAYING A VARIABLE THROUGH TIME: one controller per time variable on the
// page, so the play button on a time scrubber and "play the simulation" in the Omnibox start the very same playback.
//
// Playback is how the interface moves a variable forward (simulation time, the step of a trace); what the model does
// at each value is the model's own computation, so the picture at any moment is exactly what scrubbing to that moment
// would show. It is presentation state: playing, the speed and looping are not saved; the variable's value is, as any
// other change (coalesced, so a whole play is one change to undo).

export interface Player {
  /** the variable it plays */
  name: string;
  label: string;
  play: () => void;
  pause: () => void;
  reset: () => void;
  step: (dir: 1 | -1) => void;
  setSpeed: (speed: number) => void;
  isPlaying: () => boolean;
  speed: () => number;
}

const players = new Map<string, Player>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

export function registerPlayer(p: Player): () => void {
  players.set(p.name, p);
  changed();
  return () => {
    if (players.get(p.name) === p) players.delete(p.name);
    changed();
  };
}
export const onPlayers = (f: () => void) => (listeners.add(f), () => listeners.delete(f));
export const playerCount = () => players.size;
export const hasPlayer = (name: string) => players.has(name);

export type PlaybackAction = 'play' | 'pause' | 'toggle' | 'reset' | 'forward' | 'back' | 'faster' | 'slower' | 'speed';
export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

/** Do something to a player: the one named, else the only one (or the first) on the page. What happened, in words. */
export function control(action: PlaybackAction, name?: string, speed?: number): string {
  const p = (name && players.get(name)) || [...players.values()][0];
  if (!p) return 'There is nothing here to play: a model with time (or the steps of a trace) has a time scrubber.';
  const at = SPEEDS.indexOf(p.speed() as (typeof SPEEDS)[number]);
  switch (action) {
    case 'play':
      p.play();
      return `Playing ${p.label}.`;
    case 'pause':
      p.pause();
      return `Paused ${p.label}.`;
    case 'toggle':
      if (p.isPlaying()) p.pause();
      else p.play();
      return p.isPlaying() ? `Playing ${p.label}.` : `Paused ${p.label}.`;
    case 'reset':
      p.reset();
      return `${p.label}: back to the start.`;
    case 'forward':
    case 'back':
      p.step(action === 'forward' ? 1 : -1);
      return `${p.label}: one step ${action === 'forward' ? 'on' : 'back'}.`;
    case 'faster':
    case 'slower': {
      const k = Math.max(0, Math.min(SPEEDS.length - 1, (at < 0 ? 2 : at) + (action === 'faster' ? 1 : -1)));
      p.setSpeed(SPEEDS[k]);
      return `${p.label} at ${SPEEDS[k]}× speed.`;
    }
    case 'speed': {
      const s = SPEEDS.reduce((b, x) => (Math.abs(x - (speed ?? 1)) < Math.abs(b - (speed ?? 1)) ? x : b), 1 as number);
      p.setSpeed(s);
      return `${p.label} at ${s}× speed.`;
    }
  }
}
