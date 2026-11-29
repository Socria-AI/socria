'use client';
// components/ux-v0/design/Explore.tsx — the creative director's questions on a design, beside it on the canvas.
//
// After something is made, or when the person's words are a feeling rather than an instruction, the creative director
// (lib/ux-v0/design/explore.ts) may ask — at most two questions, each through the interface it chose. They sit beside
// the work, never over it, and never block: the person can answer by picking, by setting, in their own words, ask for
// something else in the composer, or close them. Every answer becomes an instruction to the designer through the art
// direction its option carries (or, for words, through the creative director's reading of them); exact faces and
// colours picked here are used exactly. The same primitives as the brief (components/ux-v0/studio/Primitives.tsx).

import { useState } from 'react';
import type { BriefModule } from '@/lib/ux-v0/studio/brief';
import type { Explored } from '@/lib/ux-v0/design/explore';
import type { RefAspect, Swatch } from '@/lib/ux-v0/studio/modules';
import { AidPicker } from '../studio/AidPicker';
import { MultiBubbles, ReferenceCards, SliderControl, SwatchPicker, VisualCards, sheetRatio } from '../studio/Primitives';

export interface ExploreAnswer {
  module: BriefModule;
  /** what the person chose, as words for the conversation */
  said: string;
  picks: number[];
  value?: number;
  colours?: Swatch[];
  refs?: { index: number; aspects: RefAspect[] }[];
  /** elements to keep exactly (details) */
  keep?: string[];
  words?: string;
}

function Details({ m, busy, onAnswer }: { m: BriefModule; busy: boolean; onAnswer: (a: ExploreAnswer) => void }) {
  const [state, setState] = useState<Record<string, 'keep' | 'change'>>({});
  const items = m.details ?? [];
  const keep = items.filter((d) => state[d.id] === 'keep');
  const change = items.filter((d) => state[d.id] === 'change');
  return (
    <div className="dx-ex-details">
      <ul role="list">
        {items.map((d) => (
          <li key={d.id}>
            <span className="dx-ex-detail-l">{d.label}</span>
            <span className="dx-ex-detail-b" role="group" aria-label={`${d.label}: keep or change`}>
              {(['keep', 'change'] as const).map((k) => (
                <button key={k} type="button" className={`sbx-chip${state[d.id] === k ? ' is-on' : ''}`} aria-pressed={state[d.id] === k} disabled={busy} onClick={() => setState((x) => ({ ...x, [d.id]: k }))}>
                  {k === 'keep' ? 'Keep' : 'Change'}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className="sbx-commit" disabled={busy || (!keep.length && !change.length)} onClick={() => onAnswer({ module: m, said: [keep.length ? `keep ${keep.map((d) => `“${d.label}”`).join(', ')}` : '', change.length ? `change ${change.map((d) => `“${d.label}”`).join(', ')}` : ''].filter(Boolean).join('; '), picks: [], keep: keep.map((d) => d.id), words: change.length ? `Change these, keep the rest: ${change.map((d) => `[data-sx="${d.id}"] ${d.label}`).join('; ')}` : undefined })}>
        Go with this
      </button>
    </div>
  );
}

function Compare({ m, busy, onAnswer, names }: { m: BriefModule; busy: boolean; onAnswer: (a: ExploreAnswer) => void; names: Record<string, string> }) {
  return (
    <div className="sbx-options" role="group" aria-label={m.question}>
      {(m.compare ?? []).map((d, i) => (
        <button key={d.id} type="button" className="sbx-option" disabled={busy} onClick={() => onAnswer({ module: m, said: `closer: “${names[d.id] ?? d.label}”`, picks: [i] })}>
          {names[d.id] ?? d.label}
        </button>
      ))}
    </div>
  );
}

export function ExplorePanel({ explored, artboardName, format, said, busy, names, onAnswer, onWords, onDirect, onClose }: { explored: Explored; artboardName: string; format: string; said?: string; busy: boolean; names: Record<string, string>; onAnswer: (a: ExploreAnswer) => void; onWords: (m: BriefModule, words: string) => void; onDirect: () => void; onClose: () => void }) {
  const [words, setWords] = useState<Record<string, string>>({});
  const ratio = sheetRatio(format);
  return (
    <aside className="dx-explore" aria-label={`Questions about “${artboardName}”`} data-explore={explored.act}>
      <header className="dx-ex-head">
        <span className="dx-ex-k">{said ? 'You said' : 'Looking at'}</span>
        <span className="dx-ex-n">{said ? `“${said}”` : `“${artboardName}”`}</span>
        <button type="button" className="dx-ex-x" onClick={onClose} aria-label="Close these questions">
          ×
        </button>
      </header>
      {explored.note && <p className="dx-ex-note">{explored.note}</p>}
      {explored.modules.map((m) => (
        <section key={m.id} className={`dx-ex-q sbx-q is-${m.kind} is-size-${m.size}`} data-module={m.id} data-kind={m.kind}>
          <p className="sbx-topic">{m.topic}</p>
          <h3 className="sbx-question">{m.question}</h3>
          {m.kind === 'choice' && (
            <div className="sbx-options" role="group" aria-label={m.question}>
              {m.options.map((o, i) => (
                <button key={o} type="button" className="sbx-option" disabled={busy} onClick={() => onAnswer({ module: m, said: o, picks: [i] })}>
                  {o}
                </button>
              ))}
            </div>
          )}
          {m.aid && <AidPicker aid={m.aid} onPick={(i) => onAnswer({ module: m, said: m.aid!.options[i].name, picks: [i] })} />}
          {m.kind === 'multi' && <MultiBubbles m={m} busy={busy} onPicks={(p) => onAnswer({ module: m, said: p.map((i) => m.options[i]).join(', '), picks: p })} />}
          {m.kind === 'slider' && m.slider && <SliderControl m={m} busy={busy} onSet={(v) => onAnswer({ module: m, said: `${v}% towards “${m.slider!.high}”`, picks: [], value: v })} />}
          {m.kind === 'swatches' && <SwatchPicker m={m} busy={busy} onApprove={(c) => onAnswer({ module: m, said: `these colours: ${c.map((x) => x.hex).join(', ')}`, picks: [], colours: c })} />}
          {m.kind === 'references' && <ReferenceCards m={m} busy={busy} onPick={(p) => onAnswer({ module: m, said: p.map((x) => `“${m.refs![x.index].title}” (its ${x.aspects.join(', ')})`).join('; '), picks: p.map((x) => x.index), refs: p })} />}
          {(m.kind === 'studies' || m.kind === 'motifs' || m.kind === 'textures') && <VisualCards m={m} ratio={ratio} busy={busy} onPick={(i) => onAnswer({ module: m, said: (m.studies ?? m.motifs ?? m.textures ?? [])[i]?.name ?? 'that one', picks: [i] })} />}
          {m.kind === 'details' && <Details m={m} busy={busy} onAnswer={onAnswer} />}
          {m.kind === 'compare' && <Compare m={m} busy={busy} onAnswer={onAnswer} names={names} />}
          <form
            className="dx-ex-words"
            onSubmit={(e) => {
              e.preventDefault();
              const t = (words[m.id] ?? '').trim();
              if (t) onWords(m, t);
            }}
          >
            <input value={words[m.id] ?? ''} onChange={(e) => setWords((x) => ({ ...x, [m.id]: e.target.value }))} placeholder={m.kind === 'text' ? m.placeholder || 'In your own words' : 'Or say it your way'} aria-label={`Answer “${m.question}” in your own words`} disabled={busy} />
            <button type="submit" disabled={busy || !(words[m.id] ?? '').trim()}>
              Send
            </button>
          </form>
        </section>
      ))}
      {explored.direction && (
        <button type="button" className="dx-ex-direct" disabled={busy} onClick={onDirect}>
          {said ? 'Just make it better — your call' : 'Do what you’d suggest'}
        </button>
      )}
    </aside>
  );
}
