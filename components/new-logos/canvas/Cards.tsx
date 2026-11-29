'use client';
// components/new-logos/canvas/Cards.tsx — the objects that live on a canvas.
//
// Every object shares one frame: a handle to move it by (its top bar), what kind of thing it is (glyph and word, never
// colour alone), its title, and a control to open or close it. Closed, an object is a compact summary; open, it is the
// thing itself, worked on in place: a question's resolution, a decision to accept, a composed artifact, live (its
// controls move, its tables take typing). Nothing here holds a box to type a question into: "Ask about this" selects
// the object and hands the question to the one Omnibox, with the object as its "this"; the answer is composed on the
// canvas. (An exchange card exists only for a consented study's conversation-only condition, its control.)

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KNOWLEDGE_KINDS, STATES, type NodeRow, type NodeType } from '@/lib/new-logos/model';
import { sanitizeComposition } from '@/lib/new-logos/primitives';
import { summarize } from '@/lib/new-logos/compose';
import { Surface } from '../primitives/Surface';
import { ExchangeSources, NodeSources } from '../sources/SourceBadge';
import { useSources } from '../sources/state';
import { standingOf } from '@/lib/new-logos/sources';
import { displayTitle, type Conversation } from '@/lib/new-logos/convo';
import { excerpt, type Exchange } from '@/lib/new-logos/canvas';
import { Prose } from '../Prose';
import { Glyph, Menu, nodeHref, typeLabel } from '../ui';
import { useNL } from '../state';
import { RepPreview, useRepPreview } from '../represent/RepPreview';

export function CardFrame({
  type,
  kicker,
  title,
  open,
  onToggle,
  menu,
  children,
  foot,
  linked,
  badge,
}: {
  type: NodeType | 'exchange';
  kicker: string;
  title: ReactNode;
  open: boolean;
  onToggle: () => void;
  menu?: ReactNode;
  children?: ReactNode;
  foot?: ReactNode;
  linked?: boolean;
  /** a small indicator in the head (its sources) */
  badge?: ReactNode;
}) {
  return (
    <div className={`nl-card is-${type}${open ? ' is-open' : ''}${linked ? ' is-linked' : ''}`}>
      <div className="nl-card-head" data-drag title="Drag to move">
        <span className="nl-card-grip" aria-hidden="true" />
        <Glyph type={type === 'exchange' ? 'conversation' : type} size={14} />
        <span className="nl-card-kicker">{kicker}</span>
        <span className="nl-grow" />
        {badge}
        {menu}
        <button type="button" className="nl-icon-btn nl-card-toggle" aria-expanded={open} aria-label={open ? 'Close' : 'Open'} onClick={onToggle}>
          {open ? '−' : '+'}
        </button>
      </div>
      <div className="nl-card-title">{title}</div>
      {children}
      {foot ? <div className="nl-card-foot">{foot}</div> : null}
    </div>
  );
}

/** Text saved as it is edited: on leaving the field, or shortly after typing stops. */
export function EditText({ value, onSave, label, placeholder, rows = 3, mono, debounce = 900 }: { value: string; onSave: (v: string) => void; label: string; placeholder?: string; rows?: number; mono?: boolean; debounce?: number }) {
  const [v, setV] = useState(value);
  const dirty = useRef(false);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (!dirty.current) setV(value);
  }, [value]);
  const flush = (t: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    dirty.current = false;
    if (t !== value) onSave(t);
  };
  return (
    <textarea
      className={`nl-textarea nl-cv-scroll${mono ? ' nl-doc-inline' : ''}`}
      aria-label={label}
      rows={rows}
      value={v}
      placeholder={placeholder}
      onChange={(e) => {
        setV(e.target.value);
        dirty.current = true;
        const t = e.target.value;
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => flush(t), debounce);
      }}
      onBlur={() => dirty.current && flush(v)}
    />
  );
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** A closed artifact in a few words: its first words of text, or what it is made of. */
function artifactExcerpt(n: NodeRow): string {
  const c = sanitizeComposition(n.content);
  const text = c.primitives.find((p) => p.type === 'text' && p.data.body.trim());
  return text && text.type === 'text' ? excerpt(text.data.body.replace(/\{\{[^}]*\}\}/g, '…'), 160) : n.description ? excerpt(n.description, 160) : summarize(c);
}

// ── an exchange: a person's turn and the replies to it ──

export function ExchangeCard({
  ex,
  open,
  streaming,
  note,
  onToggle,
  onKeep,
  onRetry,
  busy,
  docs,
}: {
  ex: Exchange;
  open: boolean;
  /** the reply as it arrives, for the exchange being answered */
  streaming?: string | null;
  note?: { text: string; retry: boolean } | null;
  onToggle: () => void;
  onKeep: (type: NodeType, which: 'ask' | 'reply') => void;
  onRetry?: () => void;
  busy: boolean;
  /** the documents it draws on: attached to its question, cited in its replies */
  docs?: { doc_id: string; name: string; passages: string[] }[];
}) {
  const reply = ex.replies.map((r) => r.content).join('\n\n');
  const thought = !ex.replies.length && ex.ask?.via === 'thought';
  const title = ex.ask ? excerpt(ex.ask.content, 120) || 'Untitled' : 'From the assistant';
  return (
    <CardFrame
      type="exchange"
      kicker={thought ? 'Thought' : 'Exchange'}
      title={title}
      open={open}
      onToggle={onToggle}
      badge={docs?.length ? <ExchangeSources docs={docs} /> : null}
      menu={
        <Menu label="Exchange actions">
          {(close) => (
            <>
              {(['knowledge', 'question', 'decision', 'artifact'] as NodeType[]).map((t) => (
                <button key={t} type="button" role="menuitem" disabled={!reply && t !== 'question'} onClick={() => (close(), onKeep(t, reply ? 'reply' : 'ask'))}>
                  Keep as {typeLabel(t).toLowerCase()}
                </button>
              ))}
            </>
          )}
        </Menu>
      }
    >
      {open ? (
        <div className="nl-card-body nl-cv-scroll">
          {ex.ask ? <div className="nl-card-ask">{ex.ask.content}</div> : null}
          {streaming !== undefined && streaming !== null ? (
            streaming ? <Prose text={streaming} streaming /> : <p className="nl-hint nl-typing">Thinking</p>
          ) : reply ? (
            <Prose text={reply} />
          ) : thought ? (
            <p className="nl-hint">Kept as a thought, without a reply.</p>
          ) : null}
        </div>
      ) : reply || streaming ? (
        <div className="nl-card-summary">{excerpt(streaming || reply, 200)}</div>
      ) : null}
      {note ? (
        <div className="nl-card-note" role="status">
          {note.text}
          {note.retry && onRetry ? (
            <button type="button" className="nl-btn is-small" onClick={onRetry} disabled={busy}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
    </CardFrame>
  );
}

// ── a node ──

export function NodeCard({
  node,
  open,
  onToggle,
  onPoint,
  linked,
  extra,
}: {
  node: NodeRow;
  open: boolean;
  onToggle: () => void;
  /** "Ask about this": the object selected, the Omnibox ready for the question */
  onPoint?: () => void;
  busy?: boolean;
  linked?: boolean;
  extra?: ReactNode;
}) {
  const { nodeAction, nodes, say } = useNL();
  const { refs } = useSources();
  const [addingSource, setAddingSource] = useState(false);
  const myRefs = refs.filter((r) => r.node_id === node.id);
  const saveRef = useRef(nodeAction);
  saveRef.current = nodeAction;
  const save = async (fields: Record<string, unknown>) => {
    const r = await saveRef.current(node.id, 'update', fields);
    if (!r.ok) say(r.error ?? 'Not saved.');
  };
  const act = async (a: string) => {
    const r = await saveRef.current(node.id, a);
    if (!r.ok) say(r.error ?? null);
  };
  const c = node.content as Record<string, unknown>;
  const body = String(c.body ?? '');
  const kids = node.type === 'objective' ? nodes.filter((n) => n.parent_id === node.id && n.archived_at === null).length : 0;
  const origin = node.provenance.origin === 'ai' ? 'AI-generated' : node.provenance.origin === 'external' ? `Source: ${node.provenance.source?.label || 'external'}` : 'Yours';
  const kicker =
    node.type === 'decision'
      ? `Decision · ${node.state === 'accepted' ? 'accepted' : node.state}`
      : node.type === 'question'
        ? `Question · ${node.state}`
        : node.type === 'knowledge'
          ? `Knowledge · ${myRefs.length || node.provenance.origin === 'ai' ? standingOf(node, myRefs) : origin}`
          : node.type === 'artifact'
            ? `Artifact · ${summarize(sanitizeComposition(c)).toLowerCase()}`
            : node.type === 'objective'
              ? `Objective · ${kids} inside`
              : typeLabel(node.type);
  return (
    <CardFrame
      type={node.type}
      kicker={`${kicker}${linked ? ' · linked' : ''}`}
      title={node.title}
      open={open}
      onToggle={onToggle}
      linked={linked}
      badge={node.type !== 'conversation' ? <NodeSources nodeId={node.id} adding={addingSource} onAddingDone={() => setAddingSource(false)} /> : null}
      menu={
        <Menu label={`${typeLabel(node.type)} actions`}>
          {(close) => (
            <>
              {node.type !== 'conversation' ? (
                <button type="button" role="menuitem" onClick={() => (close(), setAddingSource(true))}>
                  Add a source…
                </button>
              ) : null}
              {onPoint ? (
                <button type="button" role="menuitem" onClick={() => (close(), onPoint())}>
                  Ask about this
                </button>
              ) : null}
              <Link href={nodeHref(node)} role="menuitem" className="nl-menu-link" onClick={close}>
                {node.type === 'artifact' ? 'Open the artifact' : 'Open details'}
              </Link>
              {node.type === 'objective' ? (
                <Link href={`/new-logos/w/${encodeURIComponent(node.id)}`} role="menuitem" className="nl-menu-link" onClick={close}>
                  Open its workspace
                </Link>
              ) : null}
            </>
          )}
        </Menu>
      }
    >
      {!open ? (
        node.type === 'artifact' ? (
          <div className="nl-card-summary">{artifactExcerpt(node) || 'Open it to see it.'}</div>
        ) : node.type === 'knowledge' ? (
          <div className="nl-card-summary">{excerpt(body, 160)}</div>
        ) : node.type === 'decision' && c.rationale ? (
          <div className="nl-card-summary">{excerpt(String(c.rationale), 160)}</div>
        ) : node.description ? (
          <div className="nl-card-summary">{excerpt(node.description, 160)}</div>
        ) : null
      ) : (
        <div className="nl-card-body nl-card-form nl-cv-noDrag">
          {node.type === 'question' ? (
            <>
              <div className="nl-seg" role="group" aria-label="State">
                {STATES.question.map((s) => (
                  <button key={s} type="button" aria-pressed={node.state === s} onClick={() => node.state !== s && void save({ state: s })}>
                    {cap(s)}
                  </button>
                ))}
              </div>
              <EditText label="Resolution" value={String(c.resolution ?? '')} placeholder="What settles it, once you know" onSave={(v) => void save({ content: { resolution: v } })} />
            </>
          ) : null}
          {node.type === 'knowledge' ? (
            <>
              <select className="nl-select" value={String(c.kind ?? 'finding')} aria-label="Kind" onChange={(e) => void save({ content: { kind: e.target.value } })}>
                {KNOWLEDGE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {cap(k)}
                  </option>
                ))}
              </select>
              <EditText label="What is known" value={body} rows={6} onSave={(v) => void save({ content: { body: v } })} />
            </>
          ) : null}
          {node.type === 'decision' ? (
            <>
              <div className="nl-row">
                <span className="nl-hint nl-grow">
                  {node.state === 'accepted' ? 'Accepted by you.' : node.provenance.origin === 'ai' ? 'Proposed by the assistant: not yours until you accept it.' : 'Proposed.'}
                </span>
                {node.state !== 'accepted' ? (
                  <button type="button" className="nl-btn is-primary is-small" onClick={() => void act('accept')}>
                    Accept
                  </button>
                ) : (
                  <button type="button" className="nl-btn is-small" onClick={() => void act('reopen')}>
                    Reopen
                  </button>
                )}
                {node.state === 'proposed' ? (
                  <button type="button" className="nl-btn is-small" onClick={() => void act('reject')}>
                    Reject
                  </button>
                ) : null}
              </div>
              <EditText label="Rationale" value={String(c.rationale ?? '')} rows={4} placeholder="Why this, and not the alternatives" onSave={(v) => void save({ content: { rationale: v } })} />
            </>
          ) : null}
          {node.type === 'artifact' ? (
            <>
              <Surface node={node} />
              <div className="nl-row">
                <Link className="nl-btn is-small" href={nodeHref(node)}>
                  Open the artifact
                </Link>
                <span className="nl-hint">to arrange, add or remove what it holds</span>
              </div>
            </>
          ) : null}
          {node.type === 'objective' ? (
            <>
              {c.outcome ? <p className="nl-hint">Outcome: {String(c.outcome)}</p> : null}
              <div className="nl-row">
                <Link className="nl-btn is-small" href={`/new-logos/w/${encodeURIComponent(node.id)}`}>
                  Open its workspace
                </Link>
                <Link className="nl-btn is-quiet is-small" href={nodeHref(node)}>
                  Its matrix
                </Link>
              </div>
            </>
          ) : null}
          {extra}
        </div>
      )}
    </CardFrame>
  );
}

// ── a conversation, on an objective's canvas ──

/** A conversation inside an objective: its picture (what was composed on its canvas), never its transcript. Asking
 *  about it is done in the one Omnibox with it selected; its canvas opens for the whole of it. */
export function ConversationCard({
  node,
  conv,
  open,
  onToggle,
  composing,
  note,
  onPoint,
}: {
  node: NodeRow;
  conv: Conversation | undefined;
  open: boolean;
  onToggle: () => void;
  /** a turn being composed onto it now */
  composing?: boolean;
  note: string | null;
  onPoint?: () => void;
}) {
  const title = conv ? displayTitle(conv.title) : 'Conversation unavailable';
  // a conversation is shown by its picture, not its words
  const rep = useRepPreview(conv?.id, conv?.updatedAt ?? 0);
  const pictured = !!rep && rep.items.length > 0;
  return (
    <CardFrame
      type="conversation"
      kicker="Conversation"
      title={title}
      open={open}
      onToggle={onToggle}
      menu={
        conv ? (
          <Menu label="Conversation actions">
            {(close) => (
              <>
                {onPoint ? (
                  <button type="button" role="menuitem" onClick={() => (close(), onPoint())}>
                    Ask about this
                  </button>
                ) : null}
                <Link href={`/new-logos/c/${encodeURIComponent(conv.id)}`} role="menuitem" className="nl-menu-link" onClick={close}>
                  Open its canvas
                </Link>
              </>
            )}
          </Menu>
        ) : null
      }
    >
      <div className={`nl-card-body${open ? ' nl-cv-scroll' : ''}`}>
        {pictured ? <RepPreview rep={rep!} max={open ? 8 : 3} /> : null}
        {composing ? (
          <div className="nl-composing" role="status" aria-label="Composing">
            <span className="nl-rwork" aria-hidden="true" />
          </div>
        ) : null}
        {open && conv ? (
          <Link className="nl-btn is-quiet is-small" href={`/new-logos/c/${encodeURIComponent(conv.id)}`}>
            Open its canvas
          </Link>
        ) : null}
      </div>
      {note ? (
        <div className="nl-card-note" role="status">
          {note}
        </div>
      ) : null}
    </CardFrame>
  );
}
