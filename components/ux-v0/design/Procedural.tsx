'use client';
// components/ux-v0/design/Procedural.tsx — patterns, textures and parametric artwork, generated for an artboard.
//
// A generator (lib/ux-v0/design/procedural.ts), its parameters and a seed, drawn in the artboard's own colours, seen
// before it is placed; placed behind the work or over it, on the whole artboard or the selected element's box. A
// pattern already placed is opened again by selecting it: its recipe comes back here, and "Redraw" replaces it in
// place. Nothing here asks a model; the drawing is code.

import { useMemo, useState } from 'react';
import { GENERATORS, GENERATOR_GROUPS, TEXTURES, coloursOf, generatedSvg, genStats, normalizeGen, type GenSpec, type Texture } from '@/lib/ux-v0/design/procedural';

export function ProceduralPanel(p: {
  tokens: string;
  artboard: { id: string; name: string; width: number; height: number; locked: boolean } | null;
  /** the selected element's box, and its recipe when it is a pattern placed before */
  target: { id: string; box: { x: number; y: number; w: number; h: number } | null; spec: GenSpec | null } | null;
  onPlace: (spec: GenSpec, where: 'artboard' | 'element', layer: 'back' | 'front') => void;
  onRedraw: (spec: GenSpec) => void;
}) {
  const colours = useMemo(() => coloursOf(p.tokens), [p.tokens]);
  const start = p.target?.spec ?? null;
  const [kind, setKind] = useState(start?.kind ?? 'flow');
  const gen = GENERATORS.find((g) => g.kind === kind) ?? GENERATORS[0];
  const [params, setParams] = useState<Record<string, number>>(start?.params ?? {});
  const [inks, setInks] = useState<string[]>(start?.inks ?? colours.slice(1, 3).map((c) => c.value));
  const [ground, setGround] = useState<string | null>(start?.ground ?? null);
  const [texture, setTexture] = useState<Texture>(start?.texture ?? 'none');
  const [layer, setLayer] = useState<'back' | 'front'>('back');
  const [where, setWhere] = useState<'artboard' | 'element'>('artboard');
  const box = where === 'element' && p.target?.box ? p.target.box : p.artboard ? { x: 0, y: 0, w: p.artboard.width, h: p.artboard.height } : { x: 0, y: 0, w: 600, h: 600 };
  const spec = normalizeGen({ kind: gen.kind, params, inks: inks.length ? inks : ['#1c1b18'], ground, texture, w: box.w, h: box.h });
  // the preview: the same recipe drawn at the panel's width, in the placement's proportions
  const preview = useMemo(() => (spec ? generatedSvg({ ...spec, w: 360, h: Math.max(60, Math.min(480, Math.round((360 * spec.h) / Math.max(1, spec.w)))) }, 'preview') : ''), [spec]);
  const stats = useMemo(() => (spec ? genStats(spec) : null), [spec]);
  const val = (k: string, def: number) => params[k] ?? def;
  const toggleInk = (c: string) => setInks((xs) => (xs.includes(c) ? xs.filter((x) => x !== c) : [...xs, c].slice(-4)));

  return (
    <div className="dx-tool dx-proc">
      <p className="dx-tool-lede">Generated in code from a seed and its settings — never a stored picture — in the artboard’s own colours. Placed behind the work or over it; select a placed pattern to change it.</p>
      <label className="dx-field">
        <span>Generator</span>
        <select value={gen.kind} onChange={(e) => (setKind(e.target.value), setParams({}))} aria-label="Generator">
          {GENERATOR_GROUPS.map((g) => (
            <optgroup key={g.id} label={g.label}>
              {GENERATORS.filter((x) => x.category === g.id).map((x) => (
                <option key={x.kind} value={x.kind}>
                  {x.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <small>{gen.says}</small>
      </label>
      <div className="dx-proc-preview" aria-label="Preview" dangerouslySetInnerHTML={{ __html: preview }} />
      {stats ? <small className="dx-muted">{stats.count} marks{stats.capped ? ' — the most it draws; fewer would show the whole pattern' : ''}</small> : null}
      <div className="dx-proc-params">
        {gen.params.map((q) => (
          <label key={q.key} className="dx-range">
            <span>{q.label}</span>
            <input type="range" min={q.min} max={q.max} step={q.step} value={val(q.key, q.def)} onChange={(e) => setParams((x) => ({ ...x, [q.key]: Number(e.target.value) }))} aria-label={q.label} />
            <output>{val(q.key, q.def)}</output>
          </label>
        ))}
      </div>
      <button type="button" className="dx-btn dx-ghost" onClick={() => setParams((x) => ({ ...x, seed: 1 + Math.floor(Math.random() * 9998) }))}>
        Another one (new seed)
      </button>
      <fieldset className="dx-proc-inks">
        <legend>Inks, from this design’s colours</legend>
        {colours.length ? (
          colours.map((c) => (
            <button key={c.name} type="button" className={`dx-swatch${inks.includes(c.value) ? ' is-on' : ''}`} style={{ background: c.value }} title={`--${c.name} ${c.value}`} aria-pressed={inks.includes(c.value)} onClick={() => toggleInk(c.value)} />
          ))
        ) : (
          <small>This design declares no colours in its shared styles yet.</small>
        )}
      </fieldset>
      <label className="dx-field">
        <span>Ground</span>
        <select value={ground ?? ''} onChange={(e) => setGround(e.target.value || null)} aria-label="Ground">
          <option value="">None (the artboard shows through)</option>
          {colours.map((c) => (
            <option key={c.name} value={c.value}>
              --{c.name} {c.value}
            </option>
          ))}
        </select>
      </label>
      <label className="dx-field">
        <span>Texture</span>
        <select value={texture} onChange={(e) => setTexture(e.target.value as Texture)} aria-label="Texture">
          {TEXTURES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <div className="dx-row">
        <label className="dx-check">
          <input type="radio" name="proc-layer" checked={layer === 'back'} onChange={() => setLayer('back')} /> Behind the work
        </label>
        <label className="dx-check">
          <input type="radio" name="proc-layer" checked={layer === 'front'} onChange={() => setLayer('front')} /> Over it
        </label>
      </div>
      <div className="dx-row">
        <label className="dx-check">
          <input type="radio" name="proc-where" checked={where === 'artboard'} onChange={() => setWhere('artboard')} /> The whole artboard
        </label>
        <label className="dx-check">
          <input type="radio" name="proc-where" checked={where === 'element'} disabled={!p.target?.box} onChange={() => setWhere('element')} /> The selected element’s box
        </label>
      </div>
      <div className="dx-row">
        <button type="button" className="dx-btn dx-primary" disabled={!spec || !p.artboard || p.artboard.locked} onClick={() => spec && p.onPlace(spec, where, layer)} title={p.artboard?.locked ? 'This artboard is locked' : undefined}>
          {p.artboard ? `Place on “${p.artboard.name}”` : 'Select an artboard'}
        </button>
        {p.target?.spec ? (
          <button type="button" className="dx-btn" disabled={!spec} onClick={() => spec && p.onRedraw(spec)}>
            Redraw the selected pattern
          </button>
        ) : null}
      </div>
    </div>
  );
}
