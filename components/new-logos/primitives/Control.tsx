'use client';
// components/new-logos/primitives/Control.tsx — a variable, shown as an instrument: a number to drag, a dial, a slider,
// a switch, a time scrubber, choices, a typed number, a coordinate pad or a vector. Which one is the control's own
// choice, or (when it says 'auto') the one that suits the variable (lib/new-logos/living.ts instrumentFor). Moving any
// of them sets the variable, and everything that reads it follows at once: the change is an operation like any other
// (var.set), shown immediately and saved shortly after, one change to undo however long the drag.

import { instrumentFor, type Instrument } from '@/lib/new-logos/living';
import type { ControlKind, Variable } from '@/lib/new-logos/primitives';
import { NumberInput, setOrWiden, type PrimProps } from './common';
import { Dial, Lever, Pad, ScrubNumber, Switch, TimeScrubber, VectorPad } from './Instruments';

/** The instrument a control draws: as chosen, or the one that suits its variable. */
export function instrumentOf(kind: ControlKind, v: Variable): Instrument {
  switch (kind) {
    case 'auto':
      return instrumentFor(v);
    case 'slider':
      return v.kind === 'boolean' ? 'switch' : 'lever';
    case 'toggle':
      return 'switch';
    default:
      return kind;
  }
}

export function ControlPrim({ p, comp, editable, run }: PrimProps<'control'>) {
  const v = comp.variables.find((x) => x.name === p.data.variable);
  if (!v) {
    return (
      <div className="nl-prim-ctl is-missing">
        <p className="nl-prim-hint">{p.data.variable ? `There is no variable called ${p.data.variable}.` : 'Not bound to a variable yet.'}</p>
        {editable && p.data.variable ? (
          <button type="button" className="nl-btn is-small" onClick={() => run([{ op: 'var.add', variable: { name: p.data.variable, value: 1, min: 0, max: 10, step: 0.1 } }])}>
            Make {p.data.variable} a variable
          </button>
        ) : null}
        {editable && comp.variables.length ? (
          <select className="nl-select nl-cv-noDrag" aria-label="Bind to a variable" value="" onChange={(e) => e.target.value && run([{ op: 'update', id: p.id, data: { variable: e.target.value } }])}>
            <option value="">Bind to…</option>
            {comp.variables.map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
    );
  }
  // where the artifact cannot be changed (archived), an instrument shows its value and does nothing
  const set = (value: number) => editable && run([setOrWiden(v, value)]);
  const name = v.label || v.name;
  const range = { min: v.min, max: v.max, step: v.step };
  const kind = instrumentOf(p.data.kind, v);
  const v2 = p.data.variable2 ? comp.variables.find((x) => x.name === p.data.variable2) : undefined;
  const head = <span className="nl-ctl-name">{name}</span>;
  switch (kind) {
    case 'switch':
      return (
        <div className="nl-prim-ctl is-switch">
          {head}
          <Switch on={v.value !== 0} label={name} disabled={!editable} onChange={(on) => set(on ? 1 : 0)} />
        </div>
      );
    case 'choice':
      return (
        <div className="nl-prim-ctl">
          {head}
          {p.data.options.length ? (
            <div className="nl-seg nl-cv-noDrag" role="radiogroup" aria-label={name} data-instrument="choice">
              {p.data.options.map((o) => (
                <button key={`${o.label}-${o.value}`} type="button" role="radio" aria-checked={v.value === o.value} disabled={!editable} onClick={() => set(o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="nl-prim-hint">No choices yet. Add them in the panel on the right.</p>
          )}
        </div>
      );
    case 'number':
      return (
        <div className="nl-prim-ctl">
          <label className="nl-ctl-row" data-instrument="number">
            {head}
            <NumberInput className="nl-in nl-ctl-num" aria-label={name} value={v.value} onCommit={set} disabled={!editable} />
            {v.unit ? <span className="nl-ctl-unit">{v.unit}</span> : null}
          </label>
        </div>
      );
    case 'dial':
      return (
        <div className="nl-prim-ctl is-dial">
          {head}
          <Dial value={v.value} range={range} unit={v.unit} label={name} disabled={!editable} onChange={set} />
        </div>
      );
    case 'lever':
      return (
        <div className="nl-prim-ctl is-lever">
          {head}
          <Lever value={v.value} range={range} unit={v.unit} label={name} disabled={!editable} onChange={set} />
        </div>
      );
    case 'time':
      return (
        <div className="nl-prim-ctl is-time">
          {head}
          <TimeScrubber v={v} label={name} disabled={!editable} onChange={set} />
        </div>
      );
    case 'pad':
    case 'vector':
      if (v2)
        return (
          <div className={`nl-prim-ctl is-${kind}`}>
            {(() => {
              const Comp = kind === 'pad' ? Pad : VectorPad;
              return <Comp a={v} b={v2} disabled={!editable} onChange={(va, vb) => editable && run([setOrWiden(v, va), setOrWiden(v2, vb)])} />;
            })()}
          </div>
        );
    // a pad without its second variable is a number to drag
    // eslint-disable-next-line no-fallthrough
    default:
      return (
        <div className="nl-prim-ctl is-scrub">
          {head}
          <ScrubNumber value={v.value} range={range} unit={v.unit} label={name} disabled={!editable} onChange={set} big />
        </div>
      );
  }
}
