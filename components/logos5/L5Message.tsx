'use client';
// components/logos5/L5Message.tsx — ONE TURN OF A LOGOS 5 CONVERSATION.
//
// Socria's words sit on the page in a reading measure; the person's sit in a
// quiet card on the right. What a turn did to the workspace is said under the
// reply that did it — "+3 on the map", "Chart · Expenses" — and pressing it
// shows the workspace on exactly that. When a card on the map is selected,
// the turns it came from are marked here (lib/logos5/linking.ts).
//
// Every action is a real button in reading order, shown on hover and focus,
// always on a touch screen and on the latest reply: copy; reply; retry the
// latest answer; edit what you sent (in place, saying plainly what that
// replaces). Nothing here holds conversation state: it says what was pressed.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { LogosMsg } from '@/lib/logos-sessions';
import { contentAsText, sanitizeInlineState, specsIn, type InlineSpec, type InlineState } from '@/lib/inline-ui';
import { VisReplyContext, type VisReply } from '@/components/inline/VisRef';
import type { InlineHost } from '@/components/inline/InlineUI';
import './reply.css';
import { copyText } from '@/lib/copy-text';
import { initialOf } from '@/lib/collab';
import { AttachmentList } from '@/components/LogosComposer';
import { SaidText, useCiteRender, type Side } from '@/components/LogosMessage';
import { TeX, TexPick } from '@/components/TeX';
import { RichText, StreamingRichText } from '@/components/RichText';
import type { DocRef } from '@/lib/docs/render';
import { writeUpParts } from '@/lib/logos5/content';
import { sliceOf, type SliceCard } from '@/lib/logos5/mapSlice';

const I = {
  copy: <path d="M9 9h11v11H9zM5 15V6a2 2 0 0 1 2-2h9" />,
  done: <path d="M5 12.5 10 17 19 7" />,
  reply: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 6 6v4" />
    </>
  ),
  retry: (
    <>
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7" />
      <path d="M20 4v4.7h-4.7" />
      <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3" />
    </>
  ),
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />,
  map: (
    <>
      <circle cx="6" cy="7" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <circle cx="12" cy="17" r="2.2" />
      <path d="M8 8l3 7M16.5 7.5 13 15" />
    </>
  ),
  web: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.4 5.3 3.4 8.5S14.4 18.1 12 20.5M12 3.5C9.6 5.9 8.6 8.8 8.6 12s1 6.1 3.4 8.5" />
    </>
  ),
};

function Icon({ d }: { d: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d}
    </svg>
  );
}

export interface L5Effect {
  /** "+3 on the map" — what the turn did to the map, when it did anything; `cards`, the ideas it added, drawn under the reply */
  map?: { said: string; nodes: string[]; cards?: SliceCard[] } | null;
  /** displays, documents and models this turn opened */
  objects?: { id: string; label: string; kind: string }[];
}

export interface L5MessageProps {
  m: LogosMsg;
  /** the reply whose graph this one's numbers point at (lib/inline-ui.ts markScopes); its own id when absent */
  markScope?: string;
  side: Side;
  who: string;
  group: boolean;
  cont: boolean;
  hue?: string;
  showQuote: boolean;
  toLabel?: string;
  docRefs?: DocRef[];
  onOpenCite?: (docId: string, blockId: string) => void;
  onOpenDoc?: (docId: string) => void;
  onPickTex?: (tex: string) => void;
  onJump?: (id: string) => void;
  canReply: boolean;
  onReply?: (m: LogosMsg) => void;
  /** the latest reply: its actions are always shown, and it can be asked again */
  latest?: boolean;
  /** more actions at the end of the row (Logos 6: Simpler, Deeper) */
  extra?: ReactNode;
  onRetry?: (m: LogosMsg) => void;
  /** your own message: it can be edited and sent again; `after` is how many messages that replaces */
  onEdit?: (m: LogosMsg, text: string) => void;
  after?: number;
  /** marked because the card selected on the map came from it */
  linked?: boolean;
  effect?: L5Effect | null;
  /** hover over an effect: light those cards; null puts them out */
  onHoverNodes?: (ids: string[] | null) => void;
  /** press an effect: show the workspace on it */
  onShowNodes?: (ids: string[]) => void;
  onOpenObject?: (id: string) => void;
  /** what was done with one of the reply's inline elements — a slider moved, a choice tapped, a draft edited — kept with it */
  onInline?: (m: LogosMsg, n: number, s: InlineState) => void;
  /** a choice tapped in the latest reply, sent as their next message */
  onChoose?: (text: string) => void;
  /** going deeper from this reply, whichever it is (a way it could go, a decision talked through): sent as their next message */
  onExplore?: (text: string) => void;
  /** an inline element opened in Artifacts as a full artifact */
  onOpenInline?: (m: LogosMsg, n: number, spec: InlineSpec) => void;
  /** a reply's diagram, opened on the Logic Map as a drawing (Logos 5) */
  onMapInline?: (m: LogosMsg, n: number, spec: InlineSpec) => void;
  /** a kept element's own version, drawn in its place (one identity, Logos 6) */
  onResolveInline?: (m: LogosMsg, n: number) => { spec: InlineSpec; state?: InlineState; edits: number } | null;
  /** Edit under an element: opened in Artifacts with its editor */
  onEditInline?: (m: LogosMsg, n: number, spec: InlineSpec) => void;
  /** a change Socria made in place (an edit block): the artifact it changed, as it stands, and whether it can be undone */
  onResolveEdit?: (m: LogosMsg, n: number, of: string) => { spec: InlineSpec; state?: InlineState; id: string; made: boolean; applied: boolean; undo: boolean } | null;
  onUndoEdit?: (m: LogosMsg, n: number, of: string) => void;
  /** a kept artifact drawn on an edit card, worked with there: done to the artifact */
  onArtifactState?: (id: string, s: InlineState) => void;
  /**
   * A write-up they asked to read and keep (lib/logos5/content.ts): filed in
   * Content and read there, so the conversation shows its title and opening and
   * a way in — never the same pages twice.
   */
  writeUp?: { id: string; title: string; opening: string; words: number } | null;
  onOpenContent?: (id: string) => void;
  /**
   * Something that could be made from this, offered — never made unasked
   * (lib/logos5/artifacts.ts madeOffer): what it is, the button that takes it,
   * and "Not now", which is not asked again.
   */
  offer?: { said: string; take: string; onTake: () => void; onDecline: () => void } | null;
  /**
   * Whether the reply's longer stretches may be folded (lib/reply-layout.ts).
   * False when the message it answers asked for depth — "in detail", "step by
   * step", going deeper — or the length setting is Detailed (depthAsked): what
   * someone asked to read in full is shown in full. Folding by default.
   */
  disclose?: boolean;
  /** on the page (the one view), first in the actions row: the way to what this turn made — "Open the live graph beside this →" */
  go?: ReactNode;
  /** Listen (Revision IV, the open idea in the space): Socria's reply read aloud by the browser's own voice */
  listen?: boolean;
}

/**
 * LISTEN: the reply read aloud by the browser's speech synthesis, as the easy-view artifacts read theirs
 * (components/display/EasyFigure.tsx) — no account, no allowance, nothing sent anywhere. Pressed again, it stops.
 * Where the browser has no voice, there is no button.
 */
function ListenButton({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const has = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
    setOk(has);
    return () => {
      if (has) window.speechSynthesis.cancel();
    };
  }, []);
  if (!ok || !text.trim()) return null;
  return (
    <button
      type="button"
      className={`l5-act l5-listen${on ? ' is-on' : ''}`}
      aria-pressed={on}
      aria-label={on ? 'Stop reading aloud' : 'Read this aloud'}
      title={on ? 'Stop' : 'Listen'}
      onClick={() => {
        const synth = window.speechSynthesis;
        synth.cancel();
        if (on) return setOn(false);
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.95;
        u.onend = () => setOn(false);
        u.onerror = () => setOn(false);
        setOn(true);
        synth.speak(u);
      }}
    >
      <span className="l5-act-l">{on ? 'Stop' : 'Listen'}</span>
    </button>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <button
      type="button"
      className="l5-act"
      onClick={async () => {
        if (await copyText(text)) {
          setCopied(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1500);
        }
      }}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : 'Copy'}
    >
      <Icon d={copied ? I.done : I.copy} />
      <span className="l5-act-l">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

function EditBox({ initial, after, onSave, onCancel }: { initial: string; after: number; onSave: (t: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  }, [text]);
  const changed = text.trim() && text.trim() !== initial.trim();
  return (
    <div className="l5-edit">
      <textarea
        ref={ref}
        value={text}
        aria-label="Edit your message"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
          if (e.key === 'Enter' && !e.shiftKey && changed) {
            e.preventDefault();
            onSave(text.trim());
          }
        }}
      />
      {after > 0 && (
        <p className="l5-edit-note">
          Sending this replaces the {after === 1 ? 'reply' : `${after} messages`} after it. The map keeps what it has.
        </p>
      )}
      <div className="l5-edit-acts">
        <button type="button" className="l5-btn is-sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="l5-btn is-sm is-primary" disabled={!changed} onClick={() => changed && onSave(text.trim())}>
          Send
        </button>
      </div>
    </div>
  );
}

export function L5Message(p: L5MessageProps) {
  const { m, side, group } = p;
  const [editing, setEditing] = useState(false);
  const cite = useCiteRender(m.content, m.role, p.docRefs, p.onOpenCite);
  const style = p.hue ? ({ '--by': p.hue } as CSSProperties) : undefined;
  const to = group && side === 'socria' && m.replyTo?.role === 'user' ? p.toLabel ?? m.replyTo.who : null;
  const quote = p.showQuote ? m.replyTo : undefined;
  const mapFx = m.role === 'assistant' ? p.effect?.map : null;
  const objFx = m.role === 'assistant' ? p.effect?.objects ?? [] : [];
  const whose = p.who === 'You' ? 'your' : `${p.who}’s`;
  // the reply's inline elements: what was done with them, and where their actions go
  const { onInline, onChoose, onExplore, onOpenInline, onMapInline, onResolveInline, onEditInline, onResolveEdit, onUndoEdit, onOpenObject, onArtifactState, latest } = p;
  // a reply just written: what it points at is done as it is first read, once (components/inline/VisRef.tsx)
  const fresh = !!latest && m.role === 'assistant' && typeof m.at === 'number' && Date.now() - m.at < 180_000;
  const visReply = useMemo<VisReply | null>(() => (m.role === 'assistant' && m.id ? { id: m.id, keys: specsIn(m.content ?? '').map((_, n) => `${m.id}:${n}`), fresh } : null), [m.id, m.content, m.role, fresh]);
  const inline = useMemo<InlineHost | undefined>(
    () =>
      m.role === 'assistant'
        ? {
            // the reply's elements share a scope: what one points at lights in the others (components/inline/marks.ts)
            ...(p.markScope || m.id ? { scope: p.markScope || m.id } : {}),
            // each element addressable as "<id>:<n>" (lib/visual): pointed at, moved, kept for Socria
            ...(m.id ? { id: m.id, fresh } : {}),
            state: sanitizeInlineState(m.ui),
            onState: onInline ? (n, s) => onInline(m, n, s) : undefined,
            onChoose: latest ? onChoose : undefined,
            onExplore,
            onOpen: onOpenInline ? (n, spec) => onOpenInline(m, n, spec) : undefined,
            onMap: onMapInline ? (n, spec) => onMapInline(m, n, spec) : undefined,
            resolve: onResolveInline ? (n) => onResolveInline(m, n) : undefined,
            onEdit: onEditInline ? (n, spec) => onEditInline(m, n, spec) : undefined,
            resolveEdit: onResolveEdit ? (n, of) => onResolveEdit(m, n, of) : undefined,
            onUndoEdit: onUndoEdit ? (n, of) => onUndoEdit(m, n, of) : undefined,
            onOpenArtifact: onOpenObject,
            onArtifactState,
            live: !!latest,
          }
        : undefined,
    [m, p.markScope, onInline, onChoose, onExplore, onOpenInline, onMapInline, onResolveInline, onEditInline, onResolveEdit, onUndoEdit, onOpenObject, onArtifactState, latest, fresh]
  );

  return (
    <article
      id={m.id ? `lg-m-${m.id}` : undefined}
      className={`l5-msg l5-${m.role === 'assistant' ? 'a' : 'u'} is-${side}${group ? ' is-group' : ''}${p.cont ? ' is-cont' : ''}${p.linked ? ' is-linked' : ''}${p.latest ? ' is-latest' : ''}`}
      style={style}
      aria-label={m.role === 'assistant' ? 'Socria' : p.who === 'You' ? 'You' : p.who}
    >
      {/* who is speaking — in a group, everyone but you; alone, you and Socria too, so the two are never confused */}
      {!p.cont && !(group && side === 'mine') && (
        <div className="l5-who">
          {side === 'mine' ? null : side === 'socria' ? (
            <span className="l5-av is-socria" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/socria-mark.png" alt="" width={14} height={14} />
            </span>
          ) : (
            <span className="l5-av" aria-hidden="true">
              {initialOf(p.who)}
            </span>
          )}
          <span>
            {p.who}
            {to && <span className="l5-to"> → {to}</span>}
          </span>
        </div>
      )}

      {quote && (
        <button
          type="button"
          className="l5-quote"
          onClick={() => quote.id && p.onJump?.(quote.id)}
          disabled={!quote.id || !p.onJump}
          aria-label={`Replying to ${quote.who}: ${quote.excerpt}`}
        >
          <b>{quote.who}</b> <span>{quote.excerpt}</span>
        </button>
      )}

      {m.role === 'user' && m.about && (
        <span className="l5-about">
          <span className="l5-label l5-about-k">Asked about</span> {m.about.kind === 'expression' ? <TeX tex={m.about.label} /> : <b>{m.about.label}</b>}
          {m.about.of ? <span className="l5-about-of"> · {m.about.of}</span> : null}
        </span>
      )}

      {m.role === 'user' && m.via === 'thought' && (
        <span className="l5-thought" title="Kept as your thought on the Mind Map — Socria answers only if you ask">
          Your thought · on the Mind Map
        </span>
      )}

      {m.role === 'user' && m.via === 'voice' && (
        <span className="l5-spoken" title="Said with Socria Voice">
          <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
          </svg>
          Said
        </span>
      )}

      {m.role === 'user' && !!m.did?.length && (
        <div className="l5-did" aria-label="What was done with the replies, sent with this message">
          {m.did.map((d, i) => (
            <p key={i} className="l5-did-row">
              <span className="l5-did-k">From {d.from}</span>
              <span className="l5-did-t">{d.said}</span>
            </p>
          ))}
        </div>
      )}

      {!!m.attachments?.length && (
        <div className="l5-atts">
          <AttachmentList items={m.attachments} onOpenDoc={p.onOpenDoc} />
        </div>
      )}

      {editing && p.onEdit ? (
        <EditBox
          initial={m.content}
          after={p.after ?? 0}
          onCancel={() => setEditing(false)}
          onSave={(t) => {
            setEditing(false);
            p.onEdit!(m, t);
          }}
        />
      ) : !m.content && m.role === 'assistant' && !m.attachments?.length ? (
        // an answer that came back with no words (held back by its own checks) says so, and can be asked again
        <p className="l5-empty">No words came back this time.</p>
      ) : m.role === 'assistant' && p.writeUp ? (
        <WriteUpCard w={p.writeUp} onOpen={p.onOpenContent} />
      ) : (
        m.content && (
          <div className={m.role === 'assistant' ? 'l5-prose is-reply' : 'l5-said'}>
            {m.role === 'assistant' ? (
              <TexPick.Provider value={p.onPickTex ?? null}>
                <VisReplyContext.Provider value={visReply}>
                  <RichText text={m.content} math rich cite={cite} askLast inline={inline} editorial disclose={p.disclose !== false} />
                </VisReplyContext.Provider>
              </TexPick.Provider>
            ) : (
              <SaidText text={m.content} />
            )}
          </div>
        )
      )}

      {/* the web pages this reply read, so its [1], [2] name something that can be opened */}
      {m.role === 'assistant' && !!m.sources?.list.length && (
        <details className="l5-web">
          <summary>
            <Icon d={I.web} />
            Checked the web · {m.sources.list.length} {m.sources.list.length === 1 ? 'source' : 'sources'}
          </summary>
          <ol className="l5-web-list">
            {m.sources.list.map((x) => (
              <li key={x.n} value={x.n}>
                <a href={x.url} target="_blank" rel="noopener noreferrer nofollow">
                  {x.title}
                </a>
                <span className="l5-web-site">
                  {' '}
                  — {x.site}
                  {x.published ? ` · ${x.published}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}

      {/* what memory this reply was given — names and the ranking's reasons, each the person's to change */}
      {m.role === 'assistant' && !!(m.memory?.graph.length || m.memory?.elsewhere.length) && (
        <details className="l5-web l5-memory">
          <summary>
            Memory used · {(m.memory?.graph.length ?? 0) + (m.memory?.elsewhere.length ?? 0)}
          </summary>
          <ul className="l5-web-list">
            {m.memory!.graph.map((g, i) => (
              <li key={`g${i}`}>{g}</li>
            ))}
            {m.memory!.elsewhere.map((e, i) => (
              <li key={`e${i}`}>
                {e.label}
                <span className="l5-web-site">
                  {' '}
                  — from {e.product}
                  {e.why.length ? ` · ${e.why.join('; ')}` : ''}
                </span>
              </li>
            ))}
          </ul>
          <a className="l5-memory-link" href="/memory#socria-memory" target="_blank" rel="noopener">
            See or change what Socria remembers
          </a>
        </details>
      )}

      {m.role === 'assistant' && p.offer && (
        <div className="l5-offer" role="group" aria-label="Something that could be made from this">
          <span className="l5-offer-s">{p.offer.said}</span>
          <button type="button" className="l5-offer-take" onClick={p.offer.onTake}>
            {p.offer.take}
          </button>
          <button type="button" className="l5-offer-no" onClick={p.offer.onDecline}>
            Not now
          </button>
        </div>
      )}

      {mapFx && (mapFx.cards?.length ?? 0) >= 2 && (
        <MapSlice
          cards={mapFx.cards!}
          onOpen={() => p.onShowNodes?.(mapFx.nodes)}
          onOne={(id) => p.onShowNodes?.([id])}
          onHover={(ids) => p.onHoverNodes?.(ids)}
        />
      )}

      {((mapFx && (mapFx.cards?.length ?? 0) < 2) || objFx.length > 0) && (
        <div className="l5-fx" aria-label="What this turn did in the workspace">
          {mapFx && (mapFx.cards?.length ?? 0) < 2 && (
            <button
              type="button"
              className="l5-fx-chip"
              onMouseEnter={() => p.onHoverNodes?.(mapFx.nodes)}
              onMouseLeave={() => p.onHoverNodes?.(null)}
              onFocus={() => p.onHoverNodes?.(mapFx.nodes)}
              onBlur={() => p.onHoverNodes?.(null)}
              onClick={() => p.onShowNodes?.(mapFx.nodes)}
              title="Show these on the map"
            >
              <Icon d={I.map} />
              {mapFx.said}
            </button>
          )}
          {objFx.map((o) => (
            <button key={o.id} type="button" className="l5-fx-chip is-obj" onClick={() => p.onOpenObject?.(o.id)} title={`Open ${o.label}`}>
              <span className="l5-fx-kind">{o.kind}</span>
              {o.label}
            </button>
          ))}
        </div>
      )}

      {(m.content || p.onRetry || p.go) && !editing && (
        <div className="l5-acts" role="group" aria-label={`Actions for ${whose} message`}>
          {p.go}
          {m.content && <CopyButton text={m.role === 'assistant' ? contentAsText(m.content) : m.content} label={`Copy ${whose} message`} />}
          {p.canReply && p.onReply && (
            <button type="button" className="l5-act" onClick={() => p.onReply!(m)} aria-label={`Reply to ${whose} message`} title="Reply">
              <Icon d={I.reply} />
              <span className="l5-act-l">Reply</span>
            </button>
          )}
          {p.onRetry && (
            <button type="button" className="l5-act" onClick={() => p.onRetry!(m)} aria-label="Ask again" title="Ask again">
              <Icon d={I.retry} />
              <span className="l5-act-l">Retry</span>
            </button>
          )}
          {p.listen && m.role === 'assistant' && m.content && <ListenButton text={contentAsText(m.content)} />}
          {p.onEdit && (
            <button type="button" className="l5-act" onClick={() => setEditing(true)} aria-label="Edit your message" title="Edit">
              <Icon d={I.edit} />
              <span className="l5-act-l">Edit</span>
            </button>
          )}
          {p.extra}
        </div>
      )}
    </article>
  );
}

/**
 * THE LOGIC MAP, IN THE CONVERSATION: the ideas this turn added to the
 * person's map (lib/logos5/mapSlice.ts), at most four, in the map's shapes —
 * each a press from itself on the map, all of them a press from the map.
 */
function MapSlice({ cards, onOpen, onOne, onHover }: { cards: SliceCard[]; onOpen: () => void; onOne: (id: string) => void; onHover: (ids: string[] | null) => void }) {
  const { shown, more } = sliceOf(cards);
  return (
    <div className="l5-slice" role="group" aria-label="What this turn added to your Mind Map">
      <div className="l5-slice-head">
        <span className="l5-slice-k">On your Mind Map</span>
        <button type="button" className="l5-slice-open" onClick={onOpen}>
          Open in Mind Map <span aria-hidden="true">→</span>
        </button>
      </div>
      <ol className="l5-slice-cards">
        {shown.map((c) => (
          <li key={c.id}>
            <button type="button" className={`l5-slice-card is-${c.shape}`} onClick={() => onOne(c.id)} onMouseEnter={() => onHover([c.id])} onMouseLeave={() => onHover(null)} onFocus={() => onHover([c.id])} onBlur={() => onHover(null)} title="Show it on the Logic Map">
              <span className="l5-slice-ck">{c.said}</span>
              <span className="l5-slice-ct">{c.label}</span>
            </button>
          </li>
        ))}
      </ol>
      {more > 0 && <span className="l5-slice-more">and {more} more on the map</span>}
    </div>
  );
}

/** A write-up, in the conversation: what it is, how it opens, and the way to it in Content. */
function WriteUpCard({ w, onOpen }: { w: { id: string; title: string; opening: string; words: number }; onOpen?: (id: string) => void }) {
  return (
    <div className="l5-writeup" role="group" aria-label={`Written in Files: ${w.title}`}>
      <span className="l5-writeup-k">Written in Files</span>
      <b className="l5-writeup-t">{w.title}</b>
      {w.opening && <p className="l5-writeup-o">{w.opening}</p>}
      {onOpen && (
        <button type="button" className="l5-writeup-open" onClick={() => onOpen(w.id)}>
          Read it in Files · {w.words} {w.words === 1 ? 'word' : 'words'} <span aria-hidden="true">→</span>
        </button>
      )}
    </div>
  );
}

/** Socria, still writing — formatted as it arrives (finished paragraphs as blocks), or thinking. A write-up is written in Content, and said so here. */
export function L5Pending({ text, group, to, mapping, onStop, place, disclose }: { text: string; group: boolean; to?: string | null; mapping?: boolean; onStop?: () => void; place?: 'chat' | 'content'; disclose?: boolean }) {
  return (
    <article className={`l5-msg l5-a is-socria is-pending${group ? ' is-group' : ''}`} aria-live="polite" aria-busy="true">
      {group && (
        <div className="l5-who">
          <span className="l5-av is-socria" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/socria-mark.png" alt="" width={14} height={14} />
          </span>
          <span>
            Socria{to && <span className="l5-to"> → {to}</span>}
          </span>
        </div>
      )}
      {text && place === 'content' ? (
        <div className="l5-writeup is-writing" role="status">
          <span className="l5-writeup-k">Writing in Files</span>
          <b className="l5-writeup-t">{writeUpParts(text).title}</b>
          <span className="l5-writeup-n">
            {writeUpParts(text).words} words so far
            <span className="l5-caret" aria-hidden="true" />
          </span>
        </div>
      ) : text ? (
        <div className="l5-prose is-reply is-streaming">
          {/* folded as it will be once it lands — and, when they asked for depth, folded not at all */}
          <StreamingRichText text={text} math rich editorial disclose={disclose !== false} />
          <span className="l5-caret" aria-hidden="true" />
        </div>
      ) : (
        <div className="l5-thinking">
          <span className="l5-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>{mapping ? 'Thinking, and reading the map…' : 'Thinking…'}</span>
          {onStop && (
            <button type="button" className="l5-link" onClick={onStop}>
              Stop
            </button>
          )}
        </div>
      )}
    </article>
  );
}
