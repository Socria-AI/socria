'use client';
// components/new-logos/represent/RepObject.tsx — AN ITEM OF A REPRESENTATION, AS IT SITS ON THE CANVAS.
//
// The minimum useful form of each kind (inspection and Focus hold the rest):
//   a question reads as the problem, in larger words, unboxed; a statement is a sentence with a rule beside it (solid
//   when it rests on something, dashed when it is an interpretation); a possibility is a short phrase in a dashed
//   outline, its standing in words when it is not open; an observation is solid, with a filled mark; a person or
//   thing is a name; an open question is hollow, and its answer appears under it; a caveat carries its mark; a
//   measure is its number; a timeline is its events in order (uncertain ones hollow); steps are numbered; a document
//   is a reference that opens it; the model's equations, variables, plots and comparisons are the live primitives
//   (a slider moves everything that uses it, a cell takes typing) — no further question to the assistant needed.
// Never colour alone: outline (solid, dashed, dotted), marks and words carry the meaning, and each item says what it
// is when read aloud.

import { useMemo } from 'react';
import type { ArtifactOp } from '@/lib/new-logos/artifact-ops';
import type { Composition } from '@/lib/new-logos/primitives';
import type { Scope } from '@/lib/new-logos/compose';
import { formatNumber } from '@/lib/new-logos/expr';
import { ASSUMPTION_WORD, BASIS_WORD, DECISION_WORD, IDEA_BASIS_WORD, KIND_WORD, STATUS_WORD, VERDICT_WORD, clip, standingWords, whenKey, type ItemOf, type RepItem } from '@/lib/new-logos/representation';
import { PROVENANCE_WORD, originOf } from '@/lib/new-logos/reasoning';
import { PrimitiveBody } from '../primitives/Primitive';
import { SourceGlyph } from '../sources/Library';
import { EquationAsPlot, PlotAsTable, TableAsBars, TableAsMetrics, TableAsPlot } from './Views';

export interface RepModel {
  comp: Composition;
  scope: Scope;
  values: Record<string, number>;
}

const pageOf = (passage?: string) => (passage ? Number(/^p(\d+)\./.exec(passage)?.[1] ?? 0) : 0);

/** The item's value when it is a measure: as written, or worked out from the model. */
export function metricValue(it: ItemOf<'metric'>, values: Record<string, number>): string {
  if (it.value) return it.value;
  const v = values[`metric:${it.id}`];
  return v === undefined || !Number.isFinite(v) ? '—' : formatNumber(v, 4);
}

/** Events in time order when every one can be placed in time; otherwise as written. */
export function orderedEvents(it: ItemOf<'timeline'>) {
  const keyed = it.events.map((e, k) => ({ e, k, t: whenKey(e.when) }));
  return keyed.every((x) => x.t !== null) ? keyed.sort((a, b) => (a.t as number) - (b.t as number) || a.k - b.k).map((x) => x.e) : it.events;
}

/** What the item says, read aloud: its kind, its standing, its words. */
export function spokenOf(it: RepItem): string {
  const standing = standingWords(it);
  return `${KIND_WORD[it.kind]}${standing ? `, ${standing.toLowerCase()}` : ''}: ${it.text || (it.kind === 'timeline' ? 'events in order' : '')}`;
}

export function RepObject({
  item,
  model,
  ghost,
  fresh,
  selected,
  run,
  onSource,
  sourceName,
  badge,
  tension,
  fromWords,
  onAttend,
}: {
  item: RepItem;
  model: RepModel;
  /** another state, drawn faintly where it differs (a frozen version, the values before a change) */
  ghost?: (RepModel & { label: string }) | null;
  /** changed by the latest batch */
  fresh: 'added' | 'revised' | null;
  selected: boolean;
  /** artifact operations on the model: a slider moved, a cell typed */
  run: (ops: ArtifactOp[]) => void;
  onSource: (sourceId: string, passage?: string) => void;
  sourceName: (id: string) => string | null;
  /** a word or two from a lens, a trace or an impact ("No evidence", "36,000 → 48,000") */
  badge?: string;
  /** in tension with something: open, or kept open by the person */
  tension?: 'open' | 'kept';
  /** when marked to reconsider: what changed, in words */
  fromWords?: string[];
  /** its place in the person's attention changed by the person (opened, folded, the answer shown) */
  onAttend?: (attention: 'visible' | 'expandable') => void;
}) {
  const it = item;
  const cls = [
    'nl-r',
    `is-${it.kind}`,
    it.kind === 'hypothesis' ? `is-${it.status}` : '',
    it.kind === 'statement' ? `is-basis-${it.basis} is-role-${it.role}` : '',
    it.kind === 'caveat' ? `is-${it.weight}` : '',
    it.kind === 'unknown' && it.answer ? 'is-answered' : '',
    it.kind === 'assumption' || it.kind === 'decision' ? `is-${it.status}` : '',
    it.kind === 'candidate' ? `is-form-${it.form} is-${it.status}` : '',
    it.by === 'person' ? 'is-mine' : '',
    fresh ? `is-fresh is-${fresh}` : '',
    selected ? 'is-on' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const events = useMemo(() => (it.kind === 'timeline' ? orderedEvents(it) : []), [it]);
  const cites = it.cites?.length ? (
    <button type="button" className="nl-r-cite" title={`Drawn from ${it.cites.length} passage${it.cites.length === 1 ? '' : 's'}`} aria-label={`Open the source it is drawn from`} onClick={() => onSource(it.cites![0].sourceId, it.cites![0].passage)}>
      <SourceGlyph kind="document" size={10} />
      {it.cites.length > 1 ? <span>{it.cites.length}</span> : null}
    </button>
  ) : null;

  // folded to its name, kept for inspection, or an answer held back: a line that opens when the person wants it
  const folded = it.alloc?.attention;
  if (folded) {
    const held = folded === 'concealed';
    return (
      <div className={`nl-r nl-r-fold is-${it.kind} is-fold-${folded}${selected ? ' is-on' : ''}`} data-drag>
        <span className="nl-r-fold-name">{held ? 'An answer, held back until you want it' : `${KIND_WORD[it.kind]} · ${it.text || 'details'}`}</span>
        {/* a lens, a trace or an impact still reaches it while it is folded */}
        {badge && !held ? <span className="nl-r-badge">{badge}</span> : null}
        <button type="button" className="nl-linkish nl-r-fold-open" onClick={() => onAttend?.('visible')} aria-label={held ? 'Show the answer' : `Open ${spokenOf(it)}`}>
          {held ? 'Show' : 'Open'}
        </button>
      </div>
    );
  }
  let body: React.ReactNode;
  switch (it.kind) {
    case 'question':
      body = <p className="nl-r-text">{it.text}</p>;
      break;
    case 'statement':
    case 'observation':
      body = (
        <p className="nl-r-text">
          {it.text}
          {cites}
        </p>
      );
      break;
    case 'hypothesis':
      body = (
        <>
          <p className="nl-r-text">
            {it.text}
            {cites}
          </p>
          {it.status !== 'open' ? <span className="nl-r-standing">{STATUS_WORD[it.status]}</span> : null}
        </>
      );
      break;
    case 'entity':
      body = <span className="nl-r-text">{it.text}</span>;
      break;
    case 'assumption':
      body = (
        <>
          <p className="nl-r-text">
            <span className="nl-r-mark is-assume" aria-hidden="true">
              A
            </span>
            {it.text}
            {cites}
          </p>
          {it.status !== 'held' ? <span className="nl-r-standing">{ASSUMPTION_WORD[it.status]}</span> : null}
        </>
      );
      break;
    case 'decision':
      body = (
        <>
          <p className="nl-r-text">{it.text}</p>
          <span className={`nl-r-standing is-decision-${it.status}`}>{DECISION_WORD[it.status]}</span>
        </>
      );
      break;
    case 'goal':
      body = (
        <p className="nl-r-text">
          <span className="nl-r-mark is-goal" aria-hidden="true">
            ◎
          </span>
          {it.text}
        </p>
      );
      break;
    case 'idea':
      // a phrase, with where it comes from said quietly: the person's own, drawn from their other work, from
      // research (the pages it rests on, a click away), or a suggestion to explore (never presented as validated)
      body = (
        <>
          <p className="nl-r-text">
            {it.text}
            {cites}
          </p>
          {it.by !== 'person' && it.basis !== 'suggested' ? (
            <span className={`nl-r-from is-${it.basis}`}>
              {it.basis === 'project' && it.from ? (
                <a href={it.from.key.startsWith('n:') ? `/new-logos/n/${encodeURIComponent(it.from.id)}` : `/new-logos/${it.from.key.startsWith('o:') ? 'w' : 'c'}/${encodeURIComponent(it.from.key.slice(2))}?focus=${encodeURIComponent(`r:${it.from.id}`)}`} title={it.from.text}>
                  From your work
                </a>
              ) : it.basis === 'researched' && it.links?.length ? (
                it.links.slice(0, 2).map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" title={l.title}>
                    {l.site}
                  </a>
                ))
              ) : (
                IDEA_BASIS_WORD[it.basis]
              )}
            </span>
          ) : null}
        </>
      );
      break;
    case 'candidate':
      // a possibility set in type by what it is (a name a word, a line a line, a concept a short title); what it is
      // like and what it means only when it is selected, the meaning said as checked or not
      body = (
        <>
          <p className="nl-cand-text">
            {it.text}
            {cites}
          </p>
          {it.status === 'shortlisted' ? <span className="nl-cand-mark">Shortlisted</span> : null}
          {selected && (it.traits?.length || it.meaning) ? (
            <div className="nl-cand-more">
              {it.traits?.length ? <span className="nl-cand-traits">{it.traits.join(' · ')}</span> : null}
              {it.meaning ? (
                <span className={`nl-cand-meaning${it.meaning.checked ? ' is-checked' : ''}`}>
                  {it.meaning.text} <em>{it.meaning.checked ? 'Checked' : 'Not checked'}</em>
                </span>
              ) : null}
            </div>
          ) : null}
          {it.links?.length || (it.basis === 'project' && it.from) ? (
            <span className={`nl-r-from is-${it.basis}`}>
              {it.basis === 'project' && it.from ? (
                <a href={it.from.key.startsWith('n:') ? `/new-logos/n/${encodeURIComponent(it.from.id)}` : `/new-logos/${it.from.key.startsWith('o:') ? 'w' : 'c'}/${encodeURIComponent(it.from.key.slice(2))}?focus=${encodeURIComponent(`r:${it.from.id}`)}`} title={it.from.text}>
                  From your work
                </a>
              ) : (
                it.links!.slice(0, 2).map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" title={l.title}>
                    {l.site}
                  </a>
                ))
              )}
            </span>
          ) : null}
        </>
      );
      break;
    case 'unknown':
      body = (
        <>
          <p className="nl-r-text">
            <span className="nl-r-mark" aria-hidden="true">
              ?
            </span>
            {it.text}
          </p>
          {it.answer ? <p className="nl-r-answer">{it.answer}</p> : null}
        </>
      );
      break;
    case 'caveat':
      body = (
        <p className="nl-r-text">
          <span className="nl-r-mark" aria-hidden="true">
            {it.weight === 'important' ? '!' : 'i'}
          </span>
          {it.text}
        </p>
      );
      break;
    case 'metric':
      body = (
        <>
          {/* a figure is shown as one; a value still in words (what is to be measured) is said quietly */}
          <div className={`nl-r-value${/\d/.test(metricValue(it, model.values)) || metricValue(it, model.values) === '—' ? '' : ' is-words'}`}>
            {metricValue(it, model.values)}
            {it.unit && !it.value ? <span className="nl-r-unit"> {it.unit}</span> : null}
          </div>
          {ghost && !it.value && metricValue(it, ghost.values) !== metricValue(it, model.values) ? (
            <div className="nl-r-ghost" title={`In “${ghost.label}”`}>
              was {metricValue(it, ghost.values)}
              {it.unit ? ` ${it.unit}` : ''}
            </div>
          ) : null}
          <div className="nl-r-label">
            {it.text}
            {cites}
          </div>
        </>
      );
      break;
    case 'timeline':
      body = it.view?.as === 'steps' ? (
        <>
          {it.text ? <div className="nl-r-title">{it.text}</div> : null}
          <ol className="nl-r-steps">
            {events.map((e) => (
              <li key={e.id}>
                {e.when ? <span className="nl-r-when">{e.when}: </span> : null}
                {e.text}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          {it.text ? <div className="nl-r-title">{it.text}</div> : null}
          <ol className="nl-r-tl">
            {events.map((e) => (
              <li key={e.id} className={e.sure ? '' : 'is-unsure'}>
                <span className="nl-r-when">{e.when}</span>
                <span className="nl-r-dot" aria-hidden="true" />
                <span className="nl-r-event">
                  {e.text}
                  {e.sure ? '' : <span className="nl-sr"> (uncertain)</span>}
                </span>
              </li>
            ))}
          </ol>
        </>
      );
      break;
    case 'sequence':
      body = it.view?.as === 'timeline' ? (
        <>
          {it.text ? <div className="nl-r-title">{it.text}</div> : null}
          <ol className="nl-r-tl">
            {it.steps.map((st, k) => (
              <li key={st.id}>
                <span className="nl-r-when">Step {k + 1}</span>
                <span className="nl-r-dot" aria-hidden="true" />
                <span className="nl-r-event">{st.text}</span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          {it.text ? <div className="nl-r-title">{it.text}</div> : null}
          <ol className="nl-r-steps">
            {it.steps.map((s) => (
              <li key={s.id} title={s.detail}>
                {s.text}
              </li>
            ))}
          </ol>
        </>
      );
      break;
    case 'document': {
      const page = pageOf(it.passage);
      body = (
        <>
          <button type="button" className="nl-r-doc" onClick={() => onSource(it.sourceId, it.passage)}>
            <SourceGlyph kind="document" size={13} />
            <span>{sourceName(it.sourceId) ?? 'A source no longer in the library'}</span>
            {page ? <span className="nl-r-page">p. {page}</span> : null}
          </button>
          {it.text ? <p className="nl-r-text">{it.text}</p> : null}
        </>
      );
      break;
    }
    case 'equation':
    case 'variable':
    case 'plot':
    case 'matrix':
    case 'diagram':
    case 'media':
    case 'space': {
      const as = it.view?.as;
      const view =
        it.kind === 'matrix' && as === 'plot' ? <TableAsPlot it={it} model={model} selected={selected} run={run} />
        : it.kind === 'matrix' && as === 'bars' ? <TableAsBars it={it} model={model} />
        : it.kind === 'matrix' && as === 'metrics' ? <TableAsMetrics it={it} model={model} />
        : it.kind === 'plot' && as === 'table' ? <PlotAsTable it={it} model={model} />
        : it.kind === 'equation' && as === 'plot' ? (
          <>
            <div className="nl-r-prim is-line">
              <PrimitiveBody p={it.prim} comp={model.comp} scope={model.scope} editable selected={selected} run={run} />
            </div>
            <EquationAsPlot it={it} model={model} selected={selected} run={run} />
          </>
        )
        : null;
      const prim = it.kind === 'variable' && as === 'number' && it.prim.type === 'control' ? ({ ...it.prim, data: { ...it.prim.data, kind: 'number' } } as typeof it.prim) : it.prim;
      body = (
        <>
          {it.text && it.kind !== 'variable' ? <div className="nl-r-title">{it.text}</div> : null}
          {view ?? (
            <div className={`nl-r-prim is-${it.kind}`}>
              <PrimitiveBody p={prim} comp={model.comp} scope={model.scope} editable selected={selected} run={run} ghost={ghost ? { comp: ghost.comp, scope: ghost.scope, label: ghost.label } : null} />
            </div>
          )}
        </>
      );
      break;
    }
  }
  const origin = originOf(it);
  const review = it.review;
  return (
    <div className={cls} data-drag title={selected ? undefined : 'Drag to move; double-click to open it up'} aria-label={`${spokenOf(it)}${review ? '. Marked to reconsider' : ''}${tension === 'open' ? '. In tension with something' : ''}`}>
      {/* the overview: a few words, the same size on screen whatever the zoom (what matters at a glance) */}
      {/* a handle to move it by, when its body is itself something to touch */}
      {'prim' in it ? <span className="nl-r-grip" aria-hidden="true" /> : null}
      <span className="nl-r-ov" aria-hidden="true">
        {clip(it.text || KIND_WORD[it.kind], 64)}
      </span>
      {body}
      {review || tension || badge ? (
        <div className="nl-r-marks">
          {review ? (
            <span className={`nl-r-review is-${review.flow}`} title={fromWords?.length ? `${review.flow === 'evidential' ? 'Its evidence changed' : review.flow === 'computational' ? 'The numbers it rests on changed' : 'Something it rests on changed'}: ${fromWords.join('; ')}` : 'Something it rests on changed'}>
              Reconsider{review.verdict ? ` · ${VERDICT_WORD[review.verdict].toLowerCase()}` : ''}
            </span>
          ) : null}
          {tension ? (
            <span className={`nl-r-tension is-${tension}`} title={tension === 'kept' ? 'A tension you keep open' : 'In tension with something here'}>
              {tension === 'kept' ? 'Tension kept open' : 'In tension'}
            </span>
          ) : null}
          {badge ? <span className="nl-r-badge">{badge}</span> : null}
        </div>
      ) : null}
      {/* the detailed scale: where it comes from, its reasoning, its evidence */}
      <div className="nl-r-more">
        <span className={`nl-r-origin is-${origin}`}>
          {PROVENANCE_WORD[origin]}
          {it.kind === 'statement' ? ` · ${BASIS_WORD[it.basis].toLowerCase()}` : ''}
          {it.edited && it.by === 'person' && it.was?.length ? ' · revised by you' : ''}
        </span>
        {it.detail ? <p className="nl-r-detail">{clip(it.detail, 280, true)}</p> : null}
        {it.cites?.length ? (
          <div className="nl-r-evidence">
            {it.cites.slice(0, 3).map((c, k) => (
              <button key={k} type="button" className="nl-linkish" onClick={() => onSource(c.sourceId, c.passage)}>
                {sourceName(c.sourceId) ?? 'A source'}
                {pageOf(c.passage) ? `, p. ${pageOf(c.passage)}` : ''}
              </button>
            ))}
          </div>
        ) : null}
        {review?.note ? <p className="nl-r-detail is-note">The assistant: {clip(review.note, 200)}</p> : null}
      </div>
      {it.kept ? <span className="nl-r-kept" title="Kept in the workspace" aria-label="Kept in the workspace" /> : null}
    </div>
  );
}
