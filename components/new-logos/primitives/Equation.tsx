'use client';
// components/new-logos/primitives/Equation.tsx — an equation: a definition (revenue = price · quantity), a function
// (f(x) = a x² + b) or a bare expression, drawn as mathematics from its structure, with its value now. Click it to
// edit the line as text; a name it uses that nothing defines can be made a variable, with a control, in one step.

import { useMemo, useRef, useState } from 'react';
import { formatNumber, isIdent, nameTex, referencesOf, toTex } from '@/lib/new-logos/expr';
import { newPrimitive, type EquationData } from '@/lib/new-logos/primitives';
import { parseCached, undefinedNames } from '@/lib/new-logos/compose';
import { scrubTo } from '@/lib/new-logos/living';
import { CommitInput, Tex, setOrWiden, type PrimProps } from './common';
import { ScrubNumber } from './Instruments';

/** The line as a person writes it. */
export const equationLine = (d: EquationData) => (d.name ? `${d.name}${d.params.length ? `(${d.params.join(', ')})` : ''} = ${d.expr}` : d.expr);

/** A line read back: "f(x, y) = …", "name = …", or an expression on its own. */
export function readEquationLine(line: string): { ok: true; data: EquationData } | { ok: false; error: string } {
  const m = /^\s*([A-Za-z_]\w*)\s*(?:\(\s*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)?\s*\))?\s*=(?!=)\s*([\s\S]*)$/.exec(line);
  if (!m) return { ok: true, data: { name: '', params: [], expr: line.trim() } };
  const [, name, params, expr] = m;
  if (!isIdent(name)) return { ok: false, error: `“${name}” already means something (a function or a constant). Choose another name.` };
  const ps = params ? params.split(',').map((x) => x.trim()) : [];
  const bad = ps.find((x) => !isIdent(x) || x === name);
  if (bad) return { ok: false, error: `“${bad}” cannot be a parameter.` };
  return { ok: true, data: { name, params: [...new Set(ps)], expr: expr.trim() } };
}

export function EquationPrim({ p, comp, scope, editable, selected, run }: PrimProps<'equation'>) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const d = p.data;
  const parsed = d.expr.trim() ? parseCached(d.expr) : null;
  // the names it uses, in the order they appear: inputs (variables, to drag) and results it reads
  const names = useMemo(() => (parsed?.ast ? [...referencesOf(parsed.ast).names].filter((n) => !d.params.includes(n)) : []), [parsed?.ast, d.params]);
  const inputs = useMemo(() => new Set(names.filter((n) => comp.variables.some((v) => v.name === n && v.kind === 'number'))), [names, comp.variables]);
  const gesture = useRef<{ name: string; x: number; v: number; moved: boolean; last: number } | null>(null);
  const symbolUsed = useRef(false);
  const varOf = (n: string) => comp.variables.find((v) => v.name === n);
  const lhs = d.name ? `${nameTex(d.name)}${d.params.length ? `\\left(${d.params.map(nameTex).join(', ')}\\right)` : ''} = ` : '';
  const value = scope.results[p.id];
  const showValue = !d.params.length && Number.isFinite(value) && !(parsed?.ast && parsed.ast.t === 'num');
  const error = problem ?? scope.errors[p.id];
  const missing = editable ? undefinedNames(scope, d.expr, d.params).slice(0, 4) : [];

  const makeVariable = (name: string, k: number) => {
    run([
      { op: 'var.add', variable: { name, value: 1, min: 0, max: 10, step: 0.1, kind: 'number' } },
      { op: 'add', primitive: newPrimitive('control', { x: p.x + k * 24, y: p.y + p.h + 16 + k * 104 }, { variable: name }) as unknown as Record<string, unknown> },
    ]);
  };

  return (
    <div className="nl-prim-eq">
      {editing && editable ? (
        <CommitInput
          autoFocus
          className="nl-in nl-eq-input"
          aria-label="Equation"
          placeholder="revenue = price * quantity"
          value={equationLine(d)}
          onCommit={(line) => {
            const r = readEquationLine(line);
            if (!r.ok) return setProblem(r.error);
            setProblem(null);
            run([{ op: 'update', id: p.id, data: r.data as unknown as Record<string, unknown> }]);
          }}
          onBlur={() => setEditing(false)}
        />
      ) : (
        <button
          type="button"
          className={`nl-eq-show nl-cv-noDrag${inputs.size ? ' is-living' : ''}`}
          disabled={!editable}
          onClick={() => (symbolUsed.current ? (symbolUsed.current = false) : setEditing(true))}
          aria-label={`Equation ${equationLine(d) || 'empty'}${editable ? '. Click to edit' : ''}${inputs.size ? `. Its inputs (${[...inputs].join(', ')}) can be dragged, or set below.` : ''}`}
          // a living equation: an input's symbol is taken hold of and dragged sideways to change it
          onPointerDown={(e) => {
            const sym = (e.target as HTMLElement).closest<HTMLElement>('[data-nlvar]');
            const n = sym?.dataset.nlvar;
            const v = n ? varOf(n) : undefined;
            if (!n || !v || !editable) return;
            e.stopPropagation();
            (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
            gesture.current = { name: n, x: e.clientX, v: v.value, moved: false, last: v.value };
            symbolUsed.current = true;
          }}
          onPointerMove={(e) => {
            const g = gesture.current;
            if (!g) {
              const n = (e.target as HTMLElement).closest<HTMLElement>('[data-nlvar]')?.dataset.nlvar ?? null;
              if (n !== hover) setHover(n);
              return;
            }
            const dx = e.clientX - g.x;
            if (!g.moved && Math.abs(dx) < 3) return;
            g.moved = true;
            const v = varOf(g.name);
            if (!v) return;
            const next = scrubTo(g.v, dx, { min: v.min, max: v.max, step: v.step }, { fine: e.shiftKey, coarse: e.altKey });
            if (next !== g.last) {
              g.last = next;
              run([setOrWiden(v, next)]);
            }
          }}
          onPointerUp={() => {
            const g = gesture.current;
            gesture.current = null;
            // a tap on a symbol picks it: its value is offered below to set exactly
            if (g && !g.moved) setPicked((x) => (x === g.name ? null : g.name));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {parsed?.ast ? <Tex living={inputs.size > 0} src={`${lhs}${toTex(parsed.ast, { mark: (n) => inputs.has(n) })}`} display /> : <span className="nl-prim-hint">{d.expr.trim() ? equationLine(d) : editable ? 'Click to write an equation' : 'Empty'}</span>}
          {showValue ? <span className="nl-eq-value">= {formatNumber(value)}</span> : null}
        </button>
      )}
      {/* the values it works with: shown when it is selected, pointed at or a symbol is picked; inputs to drag, results read */}
      {!editing && names.length && (selected || picked || hover) ? (
        <div className="nl-eq-values" role="group" aria-label="The values in this equation">
          {names.map((n) => {
            const v = varOf(n);
            const val = scope.values[n];
            return (
              <span key={n} className={`nl-eq-val${picked === n || hover === n ? ' is-picked' : ''}${inputs.has(n) ? ' is-input' : ' is-output'}`}>
                <Tex src={nameTex(n)} />
                <span className="nl-eq-eq">=</span>
                {v && inputs.has(n) ? (
                  <ScrubNumber value={v.value} range={{ min: v.min, max: v.max, step: v.step }} unit={v.unit} label={v.label || n} disabled={!editable} onChange={(x) => run([setOrWiden(v, x)])} />
                ) : (
                  <span className="nl-eq-out">{Number.isFinite(val) ? formatNumber(val) : '—'}</span>
                )}
              </span>
            );
          })}
        </div>
      ) : null}
      {error ? (
        <p className="nl-prim-error" role="status">
          {error}
        </p>
      ) : null}
      {missing.length ? (
        <div className="nl-eq-missing">
          {missing.map((n, k) => (
            <button key={n} type="button" className="nl-btn is-small" onClick={() => makeVariable(n, k)}>
              Make {n} a variable
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
