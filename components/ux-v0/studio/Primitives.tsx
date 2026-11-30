'use client';
// components/ux-v0/studio/Primitives.tsx — the interaction primitives a question can be answered through, drawn from
// the data the creative director chose and SocriaUX checked (lib/ux-v0/studio/modules.ts).
//
// Nothing here runs code the model wrote: each primitive is a component of ours, filled with validated data. Every
// control changes the brief itself (lib/ux-v0/studio/discover.ts): a slider sets a dimension the designer is told,
// approved colours become colours the design must use, a liked reference carries what was liked in it, a study is the
// spatial idea preferred. Previews are drawn by code from the same data the designer will be told — a composition
// study is its boxes on the sheet, a motif is drawn from its kind and density, a texture is the SVG filter it names —
// so what is shown is what can be made. Keyboard first: every control is a button, a checkbox or a range.

import { useMemo, useState } from 'react';
import type { BriefModule } from '@/lib/ux-v0/studio/brief';
import { REF_ASPECTS, type Motif, type RefAspect, type Study, type Swatch, type Texture } from '@/lib/ux-v0/studio/modules';

const seeded = (key: string) => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0), (h % 10000) / 10000);
};

// ── bubbles: several qualities at once ──

export function MultiBubbles({ m, busy, onPicks }: { m: BriefModule; busy: boolean; onPicks: (picks: number[]) => void }) {
  const [on, setOn] = useState<number[]>([]);
  return (
    <div className="sbx-multi">
      <div className="sbx-options" role="group" aria-label={m.question}>
        {m.options.map((o, i) => (
          <button key={o} type="button" className={`sbx-option${on.includes(i) ? ' is-on' : ''}`} aria-pressed={on.includes(i)} disabled={busy} onClick={() => setOn((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))}>
            {o}
          </button>
        ))}
      </div>
      <button type="button" className="sbx-commit" disabled={busy || !on.length} onClick={() => onPicks(on)}>
        Use {on.length > 1 ? 'these' : 'this'}
      </button>
    </div>
  );
}

// ── a creative dimension between two poles ──

export function SliderControl({ m, busy, onSet }: { m: BriefModule; busy: boolean; onSet: (value: number) => void }) {
  const sl = m.slider!;
  const [v, setV] = useState(m.answer?.value ?? sl.value);
  return (
    <div className="sbx-slider">
      <div className="sbx-slider-row">
        <span className="sbx-pole">{sl.low}</span>
        <input type="range" min={0} max={100} step={1} value={v} disabled={busy} aria-label={`${m.topic}: from ${sl.low} to ${sl.high}`} aria-valuetext={`${v}% towards ${sl.high}`} onChange={(e) => setV(Number(e.target.value))} />
        <span className="sbx-pole is-high">{sl.high}</span>
      </div>
      <button type="button" className="sbx-commit" disabled={busy} onClick={() => onSet(v)}>
        Set it here
      </button>
    </div>
  );
}

// ── single colours to approve, change or add to ──

export function SwatchPicker({ m, busy, onApprove }: { m: BriefModule; busy: boolean; onApprove: (colours: Swatch[]) => void }) {
  const [sw, setSw] = useState<(Swatch & { on: boolean })[]>((m.swatches ?? []).map((s) => ({ ...s, on: false })));
  const chosen = sw.filter((s) => s.on);
  return (
    <div className="sbx-swatches">
      <ul className="sbx-sw-list" role="list" aria-label="Colours to approve">
        {sw.map((s, i) => (
          <li key={`${s.hex}-${i}`} className={`sbx-sw${s.on ? ' is-on' : ''}`}>
            <button type="button" className="sbx-sw-chip" style={{ background: s.hex }} aria-pressed={s.on} aria-label={`${s.name || 'Colour'} ${s.hex}${s.on ? ', approved' : ''}`} disabled={busy} onClick={() => setSw((x) => x.map((y, j) => (j === i ? { ...y, on: !y.on } : y)))} />
            <label className="sbx-sw-edit">
              <span className="sbx-sw-name">{s.name || 'Colour'}</span>
              <span className="sbx-sw-hex">{s.hex}</span>
              <input type="color" value={s.hex} aria-label={`Change ${s.name || 'this colour'}`} disabled={busy} onChange={(e) => setSw((x) => x.map((y, j) => (j === i ? { ...y, hex: e.target.value.toLowerCase(), on: true } : y)))} />
            </label>
          </li>
        ))}
        <li className="sbx-sw is-add">
          <label className="sbx-sw-edit">
            <span className="sbx-sw-name">Your own</span>
            <input type="color" defaultValue="#7a5a2b" aria-label="Add a colour of your own" disabled={busy} onChange={(e) => setSw((x) => [...x.filter((y) => y.name !== 'Your own'), { hex: e.target.value.toLowerCase(), name: 'Your own', on: true }])} />
          </label>
        </li>
      </ul>
      <button type="button" className="sbx-commit" disabled={busy || !chosen.length} onClick={() => onApprove(chosen.map(({ hex, name }) => ({ hex, name })))}>
        Approve {chosen.length ? `${chosen.length} colour${chosen.length > 1 ? 's' : ''}` : 'colours'}
      </button>
    </div>
  );
}

// ── real works from the library, with what each demonstrates ──

const ASPECT_LABEL: Record<RefAspect, string> = { colour: 'Colour', type: 'Lettering', composition: 'Composition', texture: 'Texture', detail: 'Detail', mood: 'Mood' };

export function ReferenceCards({ m, busy, onPick }: { m: BriefModule; busy: boolean; onPick: (picks: { index: number; aspects: RefAspect[] }[]) => void }) {
  const refs = m.refs ?? [];
  const [liked, setLiked] = useState<Record<number, RefAspect[]>>({});
  const picks = Object.entries(liked).filter(([, a]) => a.length).map(([i, aspects]) => ({ index: Number(i), aspects }));
  return (
    <div className="sbx-refs">
      <ul className="sbx-ref-list" role="list" aria-label="Works to look at">
        {refs.map((r, i) => (
          <li key={r.id} className={`sbx-ref${liked[i]?.length ? ' is-on' : ''}`}>
            <figure>
              <a href={r.url} target="_blank" rel="noreferrer noopener" className="sbx-ref-img" aria-label={`${r.title} at ${r.institution} (opens the collection’s record)`}>
                {/* the collection's own image, linked: nothing is stored or copied */}
                <img src={r.image} alt={`${r.title}${r.creator ? `, ${r.creator}` : ''}`} loading="lazy" referrerPolicy="no-referrer" />
              </a>
              <figcaption>
                <span className="sbx-ref-shows">{r.shows}</span>
                <span className="sbx-ref-meta">
                  {r.title}
                  {r.creator ? ` — ${r.creator}` : ''}
                  {r.date ? `, ${r.date}` : ''} · {r.institution}
                </span>
                <span className="sbx-ref-rights">{r.rights}</span>
              </figcaption>
            </figure>
            <div className="sbx-ref-aspects" role="group" aria-label={`What you like in ${r.title}`}>
              {REF_ASPECTS.map((a) => {
                const on = liked[i]?.includes(a) ?? false;
                return (
                  <button key={a} type="button" className={`sbx-chip${on ? ' is-on' : ''}`} aria-pressed={on} disabled={busy} onClick={() => setLiked((x) => ({ ...x, [i]: on ? (x[i] ?? []).filter((y) => y !== a) : [...(x[i] ?? []), a] }))}>
                    {ASPECT_LABEL[a]}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="sbx-commit" disabled={busy || !picks.length} onClick={() => onPick(picks)}>
        Take these qualities
      </button>
    </div>
  );
}

// ── composition studies: a few boxes on the sheet ──

function StudySketch({ st, ratio }: { st: Study; ratio: number }) {
  const H = 100 * ratio;
  return (
    <svg viewBox={`0 0 100 ${H}`} className="sbx-study-svg" role="img" aria-label={`${st.name}: ${st.note}`}>
      <defs>
        <pattern id={`hatch-${st.name.replace(/\W/g, '')}`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="3" stroke="currentColor" strokeWidth="0.6" opacity="0.45" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="100" height={H} fill="var(--sbx-sheet, #fbfaf6)" stroke="currentColor" strokeWidth="0.4" opacity="0.9" />
      {st.boxes.map((b, i) => {
        const x = b.x;
        const y = (b.y / 100) * H;
        const w = b.w;
        const h = (b.h / 100) * H;
        const t = b.r ? `rotate(${b.r} ${x + w / 2} ${y + h / 2})` : undefined;
        if (b.role === 'title') {
          const n = Math.max(1, Math.min(4, Math.round(h / 7)));
          const bar = (h / n) * 0.62;
          return (
            <g key={i} transform={t}>
              {Array.from({ length: n }, (_, k) => (
                <rect key={k} x={x} y={y + (k * h) / n} width={w * (k === n - 1 && n > 1 ? 0.7 : 1)} height={bar} fill="currentColor" />
              ))}
            </g>
          );
        }
        if (b.role === 'text') {
          const n = Math.max(1, Math.floor(h / 2.6));
          return (
            <g key={i} transform={t} opacity="0.55">
              {Array.from({ length: n }, (_, k) => (
                <rect key={k} x={x} y={y + k * 2.6} width={w * (k % 4 === 3 ? 0.6 : 1)} height={0.9} fill="currentColor" />
              ))}
            </g>
          );
        }
        if (b.role === 'image') return <rect key={i} x={x} y={y} width={w} height={h} fill={`url(#hatch-${st.name.replace(/\W/g, '')})`} stroke="currentColor" strokeWidth="0.4" transform={t} />;
        if (b.role === 'mark') return <circle key={i} cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) / 2} fill="none" stroke="currentColor" strokeWidth="1.2" transform={t} />;
        if (b.role === 'field') return <rect key={i} x={x} y={y} width={w} height={h} fill="var(--sbx-accent, #c2410c)" opacity="0.28" transform={t} />;
        if (b.role === 'line') return <line key={i} x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} stroke="currentColor" strokeWidth="0.5" transform={t} />;
        return (
          <g key={i} transform={t} opacity="0.8">
            {Array.from({ length: Math.max(2, Math.round(w / 6)) }, (_, k) => (
              <rect key={k} x={x + k * 6} y={y} width={2.4} height={Math.max(0.8, Math.min(h, 2))} fill="currentColor" />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// ── graphic-language motifs and surfaces, drawn from their kind ──

function MotifSketch({ mo }: { mo: Motif }) {
  const W = 120;
  const H = 80;
  const gap = 3 + (1 - mo.density) * 12;
  const rnd = useMemo(() => seeded(mo.name), [mo.name]);
  const els: JSX.Element[] = [];
  const line = (k: number, x1: number, y1: number, x2: number, y2: number, w = 0.8) => els.push(<line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={w} />);
  switch (mo.motif) {
    case 'lines':
    case 'stripes':
    case 'crosshatch': {
      // upright lines over a field wide enough to cover the sheet at any turn, turned to the angle (0 lies them flat,
      // 90 stands them up); a slope computed with tan() collapsed every line onto the top edge at 0
      const family = (from: number, turn: number) => {
        const lines: JSX.Element[] = [];
        for (let x = -W; x <= W * 2; x += gap) lines.push(<line key={from + x} x1={x} y1={-W} x2={x} y2={H + W} stroke="currentColor" strokeWidth={mo.motif === 'stripes' ? gap * 0.45 : 0.8} />);
        els.push(<g key={`g${from}`} transform={`rotate(${turn} ${W / 2} ${H / 2})`}>{lines}</g>);
      };
      family(0, mo.angle - 90);
      if (mo.motif === 'crosshatch') family(10000, mo.angle);
      break;
    }
    case 'grid':
      for (let x = 0; x <= W; x += gap) line(x, x, 0, x, H, 0.5);
      for (let y = 0; y <= H; y += gap) line(500 + y, 0, y, W, y, 0.5);
      break;
    case 'dots':
      for (let x = gap / 2; x < W; x += gap) for (let y = gap / 2; y < H; y += gap) els.push(<circle key={`${x}-${y}`} cx={x} cy={y} r={gap * 0.18} fill="currentColor" />);
      break;
    case 'concentric':
    case 'contour':
      for (let r = gap; r < W; r += gap) els.push(mo.motif === 'concentric' ? <circle key={r} cx={W / 2} cy={H / 2} r={r} fill="none" stroke="currentColor" strokeWidth="0.7" /> : <ellipse key={r} cx={W * 0.45 + Math.sin(r) * 4} cy={H / 2 + Math.cos(r) * 3} rx={r * 1.3} ry={r * 0.8} fill="none" stroke="currentColor" strokeWidth="0.7" transform={`rotate(${mo.angle} ${W / 2} ${H / 2})`} />);
      break;
    case 'arcs':
      for (let x = 0; x < W + gap * 2; x += gap * 2) for (let y = 0; y < H + gap * 2; y += gap * 2) els.push(<path key={`${x}-${y}`} d={`M ${x} ${y + gap * 2} A ${gap * 2} ${gap * 2} 0 0 1 ${x + gap * 2} ${y}`} fill="none" stroke="currentColor" strokeWidth="0.7" />);
      break;
    case 'waves':
      for (let y = gap; y < H; y += gap) {
        let d = `M 0 ${y}`;
        for (let x = 0; x <= W; x += 4) d += ` L ${x} ${y + Math.sin((x / W) * Math.PI * 4 + y) * gap * 0.35}`;
        els.push(<path key={y} d={d} fill="none" stroke="currentColor" strokeWidth="0.8" />);
      }
      break;
    case 'rays':
      for (let a = 0; a < 360; a += 4 + (1 - mo.density) * 16) line(a, W * 0.2, H, W * 0.2 + Math.cos((a * Math.PI) / 180) * 200, H + Math.sin((a * Math.PI) / 180) * 200, 0.6);
      break;
    case 'tessellation':
      for (let x = 0; x < W + gap * 2; x += gap * 2) for (let y = 0, row = 0; y < H + gap * 2; y += gap * 1.7, row++) els.push(<path key={`${x}-${y}`} d={`M ${x + (row % 2) * gap} ${y} l ${gap} ${gap * 1.7} l ${-gap * 2} 0 z`} fill="none" stroke="currentColor" strokeWidth="0.6" />);
      break;
    case 'scatter':
      for (let i = 0; i < 40 + mo.density * 160; i++) els.push(<circle key={i} cx={rnd() * W} cy={rnd() * H} r={0.6 + rnd() * 1.6} fill="currentColor" />);
      break;
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sbx-motif-svg" role="img" aria-label={`${mo.name}: ${mo.note}`}>
      <rect width={W} height={H} fill="var(--sbx-sheet, #fbfaf6)" />
      <g opacity="0.8">{els}</g>
    </svg>
  );
}

function TextureSketch({ tx }: { tx: Texture }) {
  const id = `tx-${tx.kind}-${Math.round(tx.strength * 100)}`;
  const k = tx.strength;
  return (
    <svg viewBox="0 0 120 80" className="sbx-texture-svg" role="img" aria-label={`${tx.name}: ${tx.note}`}>
      <defs>
        <filter id={`${id}-n`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency={tx.kind === 'paper' ? 0.04 : tx.kind === 'linen' ? '0.9 0.05' : 0.85} numOctaves={tx.kind === 'paper' ? 4 : 2} seed="3" />
          <feColorMatrix type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${0.25 + k * 0.6} 0`} />
        </filter>
        <pattern id={`${id}-dot`} width={4 + (1 - k) * 4} height={4 + (1 - k) * 4} patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r={1 + k} fill="currentColor" />
        </pattern>
        <pattern id={`${id}-hatch`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
          <line x1="0" y1="0" x2="0" y2="3" stroke="currentColor" strokeWidth={0.4 + k * 0.6} />
        </pattern>
      </defs>
      <rect width="120" height="80" fill="var(--sbx-sheet, #fbfaf6)" />
      {tx.kind === 'halftone' && <rect width="120" height="80" fill={`url(#${id}-dot)`} opacity={0.35 + k * 0.4} />}
      {tx.kind === 'hatch' && <rect width="120" height="80" fill={`url(#${id}-hatch)`} opacity={0.4 + k * 0.4} />}
      {tx.kind === 'misregister' && (
        <g style={{ mixBlendMode: 'multiply' }}>
          <rect x="22" y="18" width="60" height="40" fill="#d0312d" opacity="0.75" />
          <rect x={22 + 2 + k * 5} y={18 + 1 + k * 3} width="60" height="40" fill="#1f5fa8" opacity="0.7" />
        </g>
      )}
      {tx.kind === 'stipple' && Array.from({ length: Math.round(120 + k * 380) }, (_, i) => <circle key={i} cx={(i * 37.7) % 120} cy={(i * 19.3 + (i % 7) * 11) % 80} r="0.55" fill="currentColor" opacity="0.7" />)}
      {tx.kind === 'smooth' && <rect width="120" height="80" fill="currentColor" opacity="0.06" />}
      {(tx.kind === 'grain' || tx.kind === 'paper' || tx.kind === 'linen') && <rect width="120" height="80" filter={`url(#${id}-n)`} />}
    </svg>
  );
}

export function VisualCards({ m, ratio, busy, onPick }: { m: BriefModule; ratio: number; busy: boolean; onPick: (index: number) => void }) {
  const items: { name: string; note: string; draw: JSX.Element }[] =
    m.kind === 'studies'
      ? (m.studies ?? []).map((st) => ({ name: st.name, note: st.note, draw: <StudySketch st={st} ratio={ratio} /> }))
      : m.kind === 'motifs'
        ? (m.motifs ?? []).map((mo) => ({ name: mo.name, note: mo.note, draw: <MotifSketch mo={mo} /> }))
        : (m.textures ?? []).map((tx) => ({ name: tx.name, note: tx.note, draw: <TextureSketch tx={tx} /> }));
  return (
    <ul className={`sbx-visuals is-${m.kind}`} role="list" aria-label={m.question}>
      {items.map((it, i) => (
        <li key={`${it.name}-${i}`} style={{ ['--i' as string]: i }}>
          <button type="button" className="sbx-visual" disabled={busy} onClick={() => onPick(i)} aria-label={`${it.name}: ${it.note}`}>
            {it.draw}
            <span className="sbx-visual-name">{it.name}</span>
            {it.note && <span className="sbx-visual-note">{it.note}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The sheet's proportion for studies, read from what is being made (portrait unless the words say otherwise). */
export function sheetRatio(kind: string): number {
  const k = kind.toLowerCase();
  if (/\b(story|stories|reel|vertical)\b/.test(k)) return 16 / 9;
  if (/\b(post|square|logo|album|cover art)\b/.test(k)) return 1;
  if (/\b(web|site|landing|banner|slide|deck|presentation|landscape|screen)\b/.test(k)) return 9 / 16;
  return 1.414;
}
