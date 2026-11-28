'use client';
// components/new-logos/represent/Versions.tsx — OTHER VERSIONS OF THE REASONING, AND LOOKING BACK.
//
// Two small floating pieces, never panels:
//   - VersionChip: which version is on the canvas (the original, or a scenario), with what can be done with it —
//     look at another, compare it with the original, bring what it found into the original, discard it. Shown only
//     once a scenario exists.
//   - ReplayStrip: how the reasoning came to be what it is — its meaningful events on one thin line (not a feed of
//     messages); any moment can be looked at on the canvas (read only), compared with now, restored (a change of its
//     own, so undoable) or explored as a scenario.
// Everything here is also reachable in words through the Smart Omnibox; these only make it visible.

import { useEffect, useRef, useState } from 'react';
import type { Scenario } from '@/lib/new-logos/scenarios';
import { EVENT_WORD, type ReplayEvent } from '@/lib/new-logos/replay';

export function VersionChip(p: {
  scenarios: Scenario[];
  active: string | null;
  /** how many components differ from the original, in the scenario looked at */
  diverged: number;
  onSwitch: (id: string | null) => void;
  onCompare: () => void;
  onBring: () => void;
  onDiscard: () => void;
  onReplay: () => void;
}) {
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
  const sc = p.scenarios.find((x) => x.id === p.active);
  if (!p.scenarios.length) return null;
  const pick = (f: () => void) => () => (setOpen(false), f());
  return (
    <div className={`nl-versions nl-cv-ui${sc ? ' is-scenario' : ''}`} ref={box}>
      <button type="button" className="nl-versions-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        {sc ? (
          <>
            <span className="nl-versions-k">Scenario</span>
            <span className="nl-versions-name">{sc.name}</span>
            {p.diverged ? <span className="nl-versions-n">{p.diverged === 1 ? '1 difference' : `${p.diverged} differences`}</span> : null}
          </>
        ) : (
          <span className="nl-versions-name">The original</span>
        )}
        <span aria-hidden="true" className="nl-versions-caret">▾</span>
      </button>
      {open ? (
        <div className="nl-versions-menu" role="menu" aria-label="Versions of this reasoning">
          <button type="button" role="menuitemradio" aria-checked={!sc} onClick={pick(() => p.onSwitch(null))}>
            The original
          </button>
          {p.scenarios.map((x) => (
            <button key={x.id} type="button" role="menuitemradio" aria-checked={x.id === p.active} onClick={pick(() => p.onSwitch(x.id))} title={x.assuming ?? x.name}>
              {x.name}
              {x.assuming ? <span className="nl-hint">Supposing {x.assuming.replace(/^(?:that )/i, '')}</span> : null}
            </button>
          ))}
          <div className="nl-versions-sep" role="separator" />
          {sc ? (
            <>
              <button type="button" role="menuitem" onClick={pick(p.onCompare)}>
                Compare with the original
              </button>
              <button type="button" role="menuitem" onClick={pick(p.onBring)} disabled={!p.diverged}>
                Bring everything into the original
              </button>
              <button type="button" role="menuitem" onClick={pick(p.onDiscard)}>
                Discard this scenario
              </button>
            </>
          ) : null}
          <button type="button" role="menuitem" onClick={pick(p.onReplay)}>
            How it came to be
          </button>
        </div>
      ) : null}
    </div>
  );
}

const clock = (at: number) => {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString('en-GB', today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export function ReplayStrip(p: {
  events: ReplayEvent[] | null;
  at: string | null;
  /** names of scenarios, for the events made in one */
  scenarioName: (id: string) => string | null;
  comparing: boolean;
  busy: boolean;
  error?: string | null;
  onPick: (id: string) => void;
  onNow: () => void;
  onCompare: () => void;
  onRestore: () => void;
  onExplore: () => void;
}) {
  const line = useRef<HTMLDivElement>(null);
  const evs = p.events ?? [];
  const k = evs.findIndex((e) => e.id === p.at);
  const ev = k >= 0 ? evs[k] : null;
  const latest = k === evs.length - 1;
  useEffect(() => {
    const el = line.current?.querySelector<HTMLElement>('.is-on');
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [p.at]);
  // left and right step through the moments (not while typing)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowLeft' && k > 0) (e.preventDefault(), p.onPick(evs[k - 1].id));
      if (e.key === 'ArrowRight' && k >= 0 && k < evs.length - 1) (e.preventDefault(), p.onPick(evs[k + 1].id));
      if (e.key === 'Escape') p.onNow();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [k, evs, p]);
  return (
    <section className="nl-replay nl-cv-ui" aria-label="How the reasoning came to be">
      <div className="nl-replay-head">
        <strong>Looking back</strong>
        <span className="nl-hint">{ev ? `${clock(ev.at)} · ${k + 1} of ${evs.length}${latest ? ' · as it is now' : ''}` : p.events ? (evs.length ? 'Choose a moment' : 'No changes yet') : 'Reading the history…'}</span>
        <button type="button" className="nl-linkish nl-replay-now" onClick={p.onNow}>
          Back to now
        </button>
      </div>
      {evs.length ? (
        <div className="nl-replay-line" ref={line} role="listbox" aria-label="Moments, oldest first">
          {evs.map((e, i) => (
            <button
              key={e.id}
              type="button"
              role="option"
              aria-selected={e.id === p.at}
              className={`nl-replay-dot is-${e.kinds[0]}${e.by === 'ai' ? ' is-ai' : ''}${e.id === p.at ? ' is-on' : ''}`}
              title={`${clock(e.at)}: ${e.summary}`}
              aria-label={`${i + 1}. ${e.summary}`}
              onClick={() => p.onPick(e.id)}
            />
          ))}
        </div>
      ) : null}
      {ev ? (
        <div className="nl-replay-what">
          <span className="nl-replay-kind">{ev.kinds.filter((x) => x !== 'other').map((x) => EVENT_WORD[x]).join(' · ') || EVENT_WORD.other}</span>
          <span>{ev.summary}</span>
          <span className="nl-hint">
            {ev.by === 'person' ? 'By you' : 'By the assistant'}
            {ev.scenario && p.scenarioName(ev.scenario) ? ` · in ‘${p.scenarioName(ev.scenario)}’` : ''}
          </span>
        </div>
      ) : null}
      {p.error ? <div className="nl-hint nl-replay-err">{p.error}</div> : null}
      {ev ? (
        <div className="nl-replay-acts">
          <button type="button" className="nl-btn is-quiet is-small" disabled={k <= 0 || p.busy} onClick={() => p.onPick(evs[k - 1].id)} aria-label="An earlier moment">
            ‹ Earlier
          </button>
          <button type="button" className="nl-btn is-quiet is-small" disabled={latest || p.busy} onClick={() => p.onPick(evs[k + 1].id)} aria-label="A later moment">
            Later ›
          </button>
          <span className="nl-replay-gap" />
          <button type="button" className="nl-btn is-quiet is-small" aria-pressed={p.comparing} disabled={latest || p.busy} onClick={p.onCompare}>
            {p.comparing ? 'Stop comparing' : 'Compare with now'}
          </button>
          <button type="button" className="nl-btn is-quiet is-small" disabled={latest || p.busy} onClick={p.onExplore}>
            Explore from here
          </button>
          <button type="button" className="nl-btn is-small" disabled={latest || p.busy} onClick={p.onRestore}>
            Restore this
          </button>
        </div>
      ) : null}
    </section>
  );
}
