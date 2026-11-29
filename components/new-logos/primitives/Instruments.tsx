'use client';
// components/new-logos/primitives/Instruments.tsx — INSTRUMENTS: a variable, made something to take hold of.
//
// A number to drag (sideways; Shift for fine, Alt for coarse; a tap or Enter to type it exactly), a dial for an angle
// or a phase, a slider, a switch, a time scrubber that plays, a coordinate pad that moves two variables together, and
// a vector whose tip is dragged. Each is only a view of the variable: what it sets is the one value the variable holds,
// through the same operation everything else uses (var.set), so any number of instruments, a typed command and the
// assistant all move the same thing. Every instrument also takes the keyboard (arrows, Page Up/Down, Home/End) and says
// its value aloud, so nothing needs a precise drag.

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { formatNumber, tryParse } from '@/lib/new-logos/expr';
import type { Variable } from '@/lib/new-logos/primitives';
import { clampTo, dialAngle, dialSweep, dialValue, nudge, scrubTo, snapToStep, stepOf, type Range } from '@/lib/new-logos/living';
import { registerPlayer, SPEEDS } from '../living/playback';
import { play as sound } from '../living/sound';

/** A typed value read as mathematics ("2/3", "1e3", "-4.5"), or null. */
export function readTyped(text: string): number | null {
  const t = text.trim().replace(/[−–]/g, '-').replace(/,/g, '');
  if (!t) return null;
  const n = Number(t);
  if (Number.isFinite(n)) return n;
  const r = tryParse(t);
  if (!r.ast) return null;
  try {
    // a constant expression only: no names
    const ev = (a: typeof r.ast): number => {
      if (!a) return NaN;
      switch (a.t) {
        case 'num':
          return a.v;
        case 'un':
          return a.op === '-' ? -ev(a.a) : ev(a.a);
        case 'bin': {
          const x = ev(a.a), y = ev(a.b);
          return a.op === '+' ? x + y : a.op === '-' ? x - y : a.op === '*' ? x * y : a.op === '/' ? x / y : a.op === '^' ? x ** y : NaN;
        }
        default:
          return NaN;
      }
    };
    const v = ev(r.ast);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

const rangeOf = (v: Variable): Range => ({ min: v.min, max: v.max, step: v.step });
const shown = (n: number, unit?: string) => `${formatNumber(n)}${unit ? ` ${unit}` : ''}`;

/** Keyboard for any one-dimensional instrument: arrows step (Shift a tenth, Alt ten), Page keys ten, Home/End the ends. */
function keyNudge(e: ReactKeyboardEvent, value: number, r: Range): number | null {
  const mods = { fine: e.shiftKey, coarse: e.altKey };
  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return nudge(value, 1, r, mods);
    case 'ArrowLeft':
    case 'ArrowDown':
      return nudge(value, -1, r, mods);
    case 'PageUp':
      return nudge(value, 1, r, { coarse: true });
    case 'PageDown':
      return nudge(value, -1, r, { coarse: true });
    case 'Home':
      return r.min;
    case 'End':
      return r.max;
    default:
      return null;
  }
}

// ── a number to drag ────────────────────────────────────────────────

export function ScrubNumber({
  value,
  range,
  unit,
  label,
  disabled,
  onChange,
  big,
}: {
  value: number;
  range: Range;
  unit?: string;
  label: string;
  disabled?: boolean;
  /** the new value (outside the range when typed: the caller widens the range to hold it) */
  onChange: (n: number) => void;
  big?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const start = useRef<{ x: number; v: number; moved: boolean; last: number } | null>(null);
  const done = (text: string) => {
    setEditing(false);
    const n = readTyped(text);
    if (n !== null && n !== value) onChange(n);
  };
  if (editing && !disabled)
    return (
      <input
        className={`nl-scrub-in nl-cv-noDrag${big ? ' is-big' : ''}`}
        autoFocus
        defaultValue={String(Number(value.toPrecision(12)))}
        aria-label={`${label}: type a value`}
        inputMode="decimal"
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => done(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done(e.currentTarget.value);
          if (e.key === 'Escape') setEditing(false);
          e.stopPropagation();
        }}
      />
    );
  return (
    <span
      role="spinbutton"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      aria-valuetext={shown(value, unit)}
      aria-disabled={disabled || undefined}
      data-instrument="scrub"
      title={disabled ? undefined : 'Drag sideways to change (Shift: finer, Alt: coarser); click to type'}
      className={`nl-scrub nl-cv-noDrag${scrubbing ? ' is-scrubbing' : ''}${big ? ' is-big' : ''}${disabled ? ' is-disabled' : ''}`}
      onPointerDown={(e: ReactPointerEvent) => {
        if (disabled || e.button !== 0) return;
        e.stopPropagation();
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        start.current = { x: e.clientX, v: value, moved: false, last: value };
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const dx = e.clientX - s.x;
        if (!s.moved && Math.abs(dx) < 3) return;
        if (!s.moved) setScrubbing(true);
        s.moved = true;
        const n = scrubTo(s.v, dx, range, { fine: e.shiftKey, coarse: e.altKey });
        if (n !== s.last) {
          s.last = n;
          onChange(n);
        }
      }}
      onPointerUp={() => {
        const s = start.current;
        start.current = null;
        setScrubbing(false);
        if (s && !s.moved) setEditing(true);
      }}
      onPointerCancel={() => ((start.current = null), setScrubbing(false))}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          return setEditing(true);
        }
        const n = keyNudge(e, value, range);
        if (n !== null) {
          e.preventDefault();
          e.stopPropagation();
          if (n !== value) onChange(n);
        }
      }}
    >
      {formatNumber(value)}
      {unit ? <span className="nl-scrub-unit"> {unit}</span> : null}
    </span>
  );
}

// ── a dial ──────────────────────────────────────────────────────────

export function Dial({ value, range, unit, label, disabled, onChange }: { value: number; range: Range; unit?: string; label: string; disabled?: boolean; onChange: (n: number) => void }) {
  const R = 30, C = 36;
  const { start, sweep } = dialSweep(range, unit);
  const at = dialAngle(value, range, unit);
  const pt = (deg: number, r = R) => [C + r * Math.cos((deg * Math.PI) / 180), C + r * Math.sin((deg * Math.PI) / 180)];
  const arc = (a0: number, a1: number) => {
    const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
    return Math.abs(a1 - a0) < 0.01 ? '' : `M${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1}`;
  };
  const drag = useRef(false);
  const fromPointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const deg = (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
    const n = dialValue(deg, range, unit);
    if (n !== value) onChange(n);
  };
  const [kx, ky] = pt(at, R - 9);
  const [tx, ty] = pt(at, R + 1);
  return (
    <span className="nl-dial" data-instrument="dial">
      <svg
        width={C * 2}
        height={C * 2}
        viewBox={`0 0 ${C * 2} ${C * 2}`}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={range.min}
        aria-valuemax={range.max}
        aria-valuetext={shown(value, unit)}
        className="nl-cv-noDrag"
        onPointerDown={(e) => {
          if (disabled) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag.current = true;
          fromPointer(e);
        }}
        onPointerMove={(e) => drag.current && fromPointer(e)}
        onPointerUp={() => (drag.current = false)}
        onKeyDown={(e) => {
          if (disabled) return;
          const n = keyNudge(e, value, range);
          if (n !== null) {
            e.preventDefault();
            e.stopPropagation();
            if (n !== value) onChange(n);
          }
        }}
      >
        <path d={arc(start, start + sweep - (sweep === 360 ? 0.01 : 0))} className="nl-dial-track" />
        <path d={arc(start, at)} className="nl-dial-fill" />
        {Array.from({ length: 13 }, (_, k) => {
          const d = start + (sweep * k) / 12;
          const [a, b] = pt(d, R + 4), [c, f] = pt(d, R + (k % 3 === 0 ? 8 : 6));
          return <line key={k} x1={a} y1={b} x2={c} y2={f} className="nl-dial-tick" />;
        })}
        <circle cx={C} cy={C} r={R - 6} className="nl-dial-knob" />
        <line x1={C} y1={C} x2={kx} y2={ky} className="nl-dial-mark" />
        <circle cx={tx} cy={ty} r={3.2} className="nl-dial-dot" />
      </svg>
      <ScrubNumber value={value} range={range} unit={unit} label={`${label}, exactly`} disabled={disabled} onChange={onChange} />
    </span>
  );
}

// ── a switch ────────────────────────────────────────────────────────

export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} data-instrument="switch" className={`nl-rocker nl-cv-noDrag${on ? ' is-on' : ''}`} onClick={() => (onChange(!on), sound('snap'))}>
      <span className="nl-rocker-body" aria-hidden="true">
        <span className="nl-rocker-cap" />
      </span>
      <span className="nl-rocker-state">{on ? 'On' : 'Off'}</span>
    </button>
  );
}

// ── a slider (a lever) ──────────────────────────────────────────────

export function Lever({ value, range, unit, label, disabled, onChange }: { value: number; range: Range; unit?: string; label: string; disabled?: boolean; onChange: (n: number) => void }) {
  return (
    <span className="nl-lever" data-instrument="lever">
      <input
        type="range"
        className="nl-range nl-cv-noDrag"
        aria-label={label}
        aria-valuetext={shown(value, unit)}
        min={range.min}
        max={range.max}
        step={stepOf(range)}
        value={clampTo(value, range)}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <ScrubNumber value={value} range={range} unit={unit} label={`${label}, exactly`} disabled={disabled} onChange={onChange} />
    </span>
  );
}

// ── a time scrubber that plays ──────────────────────────────────────

const Icon = ({ d }: { d: string }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d={d} />
  </svg>
);
const ICON = {
  play: 'M3 1.5 L10.5 6 L3 10.5 Z',
  pause: 'M2.5 1.5 H5 V10.5 H2.5 Z M7 1.5 H9.5 V10.5 H7 Z',
  reset: 'M2 1.5 H3.6 V10.5 H2 Z M10.5 1.5 L4.5 6 L10.5 10.5 Z',
  back: 'M9.5 1.5 L3 6 L9.5 10.5 Z',
  fwd: 'M2.5 1.5 L9 6 L2.5 10.5 Z',
};

/** How fast a variable plays at 1×: a step every half second for a trace's steps; one unit a second for seconds over a
 *  short span; otherwise the whole range in eight seconds. */
export function playRate(v: Pick<Variable, 'min' | 'max' | 'step' | 'unit'>): { discrete: boolean; perSecond: number } {
  const span = v.max - v.min;
  const discrete = v.step >= 1 && Number.isInteger(v.step) && span / v.step <= 400;
  if (discrete) return { discrete, perSecond: 2 * v.step };
  return { discrete, perSecond: v.unit === 's' && span <= 60 ? 1 : span / 8 };
}

export function TimeScrubber({ v, label, disabled, onChange }: { v: Variable; label: string; disabled?: boolean; onChange: (n: number) => void }) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const value = useRef(v.value);
  value.current = v.value;
  const playingRef = useRef(false);
  const speedRef = useRef(1);
  speedRef.current = speed;
  const set = useRef(onChange);
  set.current = onChange;
  const raf = useRef<number | null>(null);
  const range = rangeOf(v);

  const stop = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
  }, []);
  const start = useCallback(() => {
    if (disabled || playingRef.current) return;
    // at the end: play again from the start
    if (value.current >= v.max - 1e-12) set.current(v.min);
    playingRef.current = true;
    setPlaying(true);
    const { discrete, perSecond } = playRate(v);
    let last = performance.now(), acc = 0;
    let cur = value.current >= v.max - 1e-12 ? v.min : value.current;
    const tick = (now: number) => {
      if (!playingRef.current) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt * perSecond * speedRef.current;
      let next = cur;
      if (discrete) {
        const steps = Math.floor(acc / v.step);
        if (steps > 0) {
          acc -= steps * v.step;
          next = cur + steps * v.step;
        }
      } else {
        next = cur + acc;
        acc = 0;
      }
      if (next !== cur) {
        cur = Math.min(v.max, discrete ? next : Number(next.toPrecision(10)));
        set.current(discrete ? cur : snapToStep(cur, { ...range, step: stepOf(range) / 10 }));
      }
      if (cur >= v.max - 1e-12) return stop();
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, v.min, v.max, v.step, v.unit, stop]);
  useEffect(() => () => stop(), [stop]);
  useEffect(
    () =>
      registerPlayer({
        name: v.name,
        label,
        play: start,
        pause: stop,
        reset: () => (stop(), set.current(v.min)),
        step: (dir) => (stop(), set.current(nudge(value.current, dir, range))),
        setSpeed: (s) => setSpeed(s),
        isPlaying: () => playingRef.current,
        speed: () => speedRef.current,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v.name, label, start, stop, v.min, v.max, v.step]
  );
  return (
    <span className={`nl-time${playing ? ' is-playing' : ''}`} data-instrument="time">
      <span className="nl-time-keys nl-cv-noDrag" role="group" aria-label={`${label}: playback`}>
        <button type="button" className="nl-time-key" aria-label="Back to the start" disabled={disabled} onClick={() => (stop(), onChange(v.min))}>
          <Icon d={ICON.reset} />
        </button>
        <button type="button" className="nl-time-key" aria-label="One step back" disabled={disabled} onClick={() => (stop(), onChange(nudge(v.value, -1, range)))}>
          <Icon d={ICON.back} />
        </button>
        <button type="button" className="nl-time-key is-main" aria-label={playing ? 'Pause' : 'Play'} aria-pressed={playing} disabled={disabled} onClick={() => (playing ? stop() : start())}>
          <Icon d={playing ? ICON.pause : ICON.play} />
        </button>
        <button type="button" className="nl-time-key" aria-label="One step on" disabled={disabled} onClick={() => (stop(), onChange(nudge(v.value, 1, range)))}>
          <Icon d={ICON.fwd} />
        </button>
      </span>
      <input
        type="range"
        className="nl-range nl-time-track nl-cv-noDrag"
        aria-label={label}
        aria-valuetext={shown(v.value, v.unit)}
        min={v.min}
        max={v.max}
        step={stepOf(range) / (playRate(v).discrete ? 1 : 10)}
        value={clampTo(v.value, range)}
        disabled={disabled}
        onChange={(e) => (stop(), onChange(Number(e.target.value)))}
      />
      <ScrubNumber value={v.value} range={range} unit={v.unit} label={`${label}, exactly`} disabled={disabled} onChange={(n) => (stop(), onChange(n))} />
      <select className="nl-time-speed nl-cv-noDrag" aria-label="Playback speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
    </span>
  );
}

// ── two variables at once: a coordinate pad, a vector ───────────────

function usePadDrag(onPoint: (fx: number, fy: number) => void) {
  const drag = useRef(false);
  const at = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPoint(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)));
  };
  return {
    onPointerDown: (e: ReactPointerEvent<SVGSVGElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      drag.current = true;
      at(e);
    },
    onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => drag.current && at(e),
    onPointerUp: () => (drag.current = false),
  };
}

export function Pad({ a, b, disabled, onChange }: { a: Variable; b: Variable; disabled?: boolean; onChange: (va: number, vb: number) => void }) {
  const S = 132;
  const ra = rangeOf(a), rb = rangeOf(b);
  const fx = (clampTo(a.value, ra) - a.min) / ((a.max - a.min) || 1), fy = (clampTo(b.value, rb) - b.min) / ((b.max - b.min) || 1);
  const handlers = usePadDrag((x, y) => !disabled && onChange(snapToStep(a.min + x * (a.max - a.min), ra), snapToStep(b.min + y * (b.max - b.min), rb)));
  return (
    <span className="nl-pad" data-instrument="pad">
      <svg
        width={S}
        height={S}
        role="group"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${a.label || a.name} and ${b.label || b.name}: ${shown(a.value, a.unit)}, ${shown(b.value, b.unit)}. Arrow keys move it.`}
        className="nl-cv-noDrag"
        {...handlers}
        onKeyDown={(e) => {
          if (disabled) return;
          const mods = { fine: e.shiftKey, coarse: e.altKey };
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') onChange(nudge(a.value, e.key === 'ArrowRight' ? 1 : -1, ra, mods), b.value);
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') onChange(a.value, nudge(b.value, e.key === 'ArrowUp' ? 1 : -1, rb, mods));
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <rect x={0.5} y={0.5} width={S - 1} height={S - 1} rx={10} className="nl-pad-bed" />
        <line x1={fx * S} x2={fx * S} y1={0} y2={S} className="nl-pad-cross" />
        <line y1={(1 - fy) * S} y2={(1 - fy) * S} x1={0} x2={S} className="nl-pad-cross" />
        <circle cx={fx * S} cy={(1 - fy) * S} r={7} className="nl-pad-puck" />
      </svg>
      <span className="nl-pad-read">
        <span>
          {a.label || a.name} <ScrubNumber value={a.value} range={ra} unit={a.unit} label={a.label || a.name} disabled={disabled} onChange={(n) => onChange(n, b.value)} />
        </span>
        <span>
          {b.label || b.name} <ScrubNumber value={b.value} range={rb} unit={b.unit} label={b.label || b.name} disabled={disabled} onChange={(n) => onChange(a.value, n)} />
        </span>
      </span>
    </span>
  );
}

/** A vector by its tip: two components (x, y), or a magnitude and a direction when the second variable is an angle. */
export function VectorPad({ a, b, disabled, onChange }: { a: Variable; b: Variable; disabled?: boolean; onChange: (va: number, vb: number) => void }) {
  const S = 132, C = S / 2;
  const polar = /^(?:°|deg|degrees?|rad|radians?)$/i.test(b.unit ?? '');
  const rad = /^rad/i.test(b.unit ?? '');
  const reach = Math.max(Math.abs(a.min), Math.abs(a.max), polar ? 0 : Math.abs(b.min), polar ? 0 : Math.abs(b.max)) || 1;
  const toXY = () => (polar ? [a.value * Math.cos(rad ? b.value : (b.value * Math.PI) / 180), a.value * Math.sin(rad ? b.value : (b.value * Math.PI) / 180)] : [a.value, b.value]);
  const [x, y] = toXY();
  const px = C + (x / reach) * (C - 10), py = C - (y / reach) * (C - 10);
  const handlers = usePadDrag((fx, fy) => {
    if (disabled) return;
    const X = ((fx * S - C) / (C - 10)) * reach, Y = ((fy * S - C) / (C - 10)) * reach;
    if (polar) {
      const m = Math.hypot(X, Y), ang = Math.atan2(Y, X);
      onChange(clampTo(snapToStep(m, rangeOf(a)), rangeOf(a)), clampTo(snapToStep(rad ? ang : ((ang * 180) / Math.PI + 360) % 360, rangeOf(b)), rangeOf(b)));
    } else onChange(clampTo(snapToStep(X, rangeOf(a)), rangeOf(a)), clampTo(snapToStep(Y, rangeOf(b)), rangeOf(b)));
  });
  return (
    <span className="nl-pad is-vector" data-instrument="vector">
      <svg width={S} height={S} role="group" tabIndex={disabled ? -1 : 0} aria-label={`A vector: ${polar ? `magnitude ${shown(a.value, a.unit)}, direction ${shown(b.value, b.unit)}` : `(${shown(a.value, a.unit)}, ${shown(b.value, b.unit)})`}. Drag its tip; or set each part below.`} className="nl-cv-noDrag" {...handlers}>
        <defs>
          <marker id={`vh-${a.name}-${b.name}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" className="nl-pad-head" />
          </marker>
        </defs>
        <circle cx={C} cy={C} r={C - 10} className="nl-pad-bed is-round" />
        <line x1={10} x2={S - 10} y1={C} y2={C} className="nl-pad-cross" />
        <line y1={10} y2={S - 10} x1={C} x2={C} className="nl-pad-cross" />
        <line x1={C} y1={C} x2={px} y2={py} className="nl-pad-arrow" markerEnd={`url(#vh-${a.name}-${b.name})`} />
        <circle cx={px} cy={py} r={9} className="nl-pad-tip" />
      </svg>
      <span className="nl-pad-read">
        <span>
          {a.label || a.name} <ScrubNumber value={a.value} range={rangeOf(a)} unit={a.unit} label={a.label || a.name} disabled={disabled} onChange={(n) => onChange(n, b.value)} />
        </span>
        <span>
          {b.label || b.name} <ScrubNumber value={b.value} range={rangeOf(b)} unit={b.unit} label={b.label || b.name} disabled={disabled} onChange={(n) => onChange(a.value, n)} />
        </span>
      </span>
    </span>
  );
}
