'use client';
// components/new-logos/living/sound.ts — SMALL SOUNDS for a snap, a connection, a step: off unless the person turns
// them on (their own preference, on this device). Made with the Web Audio API on the spot, so there is nothing to
// download; quiet, short, and never the only way anything is said.

let ctx: AudioContext | null = null;
const TONES = { snap: [880, 0.035], connect: [660, 0.06], step: [520, 0.025], done: [990, 0.08] } as const;

export function play(kind: keyof typeof TONES) {
  if (typeof document === 'undefined' || document.documentElement.dataset.nlSound !== 'on') return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    const [freq, dur] = TONES[kind];
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur + 0.01);
  } catch {
    /* no sound: nothing depends on it */
  }
}
