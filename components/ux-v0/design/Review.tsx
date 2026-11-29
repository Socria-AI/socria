'use client';
// components/ux-v0/design/Review.tsx — the owner's side of a review, in the workspace's drawer (lib/ux-v0/design/review.ts).
//
// Share the artboards chosen as a round, with a message; copy its link; close it or replace its link. What reviewers
// left arrives here and on the canvas, where they put it (numbered pins): each revision request can be given to the
// designer exactly as written — on the element at its point when the canvas finds one — and resolved with a reply;
// each approval can be held: an approved artboard approved and locked, approved typography or colour kept from then
// on, an approved element protected. Nothing is changed for the owner without their act.

import { useMemo, useState } from 'react';
import { DECISIONS, REVIEW_KINDS, decisionName, decisionsOf, numbered, reviewSummary, type ReviewNote } from '@/lib/ux-v0/design/review';

export interface Round {
  id: string;
  round: number;
  name: string;
  message: string;
  createdAt: number;
  closedAt: number | null;
  url: string;
  boards: { id: string; name: string; width: number; height: number }[];
  notes: ReviewNote[];
}

const when = (t: number) => (t ? new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export function ReviewPanel(p: {
  rounds: Round[] | null;
  status: string | null;
  artboards: { id: string; name: string }[];
  selected: string | null;
  busy: boolean;
  sharing: string | null;
  lit: string | null;
  /** the round whose notes are shown (and pinned on the canvas) */
  onActive?: (id: string) => void;
  onShare: (ids: string[], message: string) => void;
  onRefresh: () => void;
  onClose: (r: Round, close: boolean) => void;
  onReset: (r: Round) => void;
  onDelete: (r: Round) => void;
  onResolve: (r: Round, n: ReviewNote, resolved: boolean, reply?: string) => void;
  onShow: (n: ReviewNote) => void;
  onApply: (r: Round, n: ReviewNote) => void;
  onHold: (r: Round, n: ReviewNote) => void;
}) {
  const [picked, setPicked] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [replying, setReplying] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const chosen = picked ?? (p.selected ? [p.selected] : p.artboards.map((a) => a.id));
  const rounds = p.rounds ?? [];
  const active = rounds.find((r) => r.id === open) ?? rounds[0] ?? null;
  const here = new Set(p.artboards.map((a) => a.id));
  const copy = async (r: Round) => {
    const href = `${window.location.origin}${r.url}`;
    try {
      await navigator.clipboard.writeText(href);
      setCopied(r.id);
      setTimeout(() => setCopied((c) => (c === r.id ? null : c)), 2500);
    } catch {
      /* no clipboard here: the link is shown under the round, to copy by hand */
      setOpen(r.id);
    }
  };
  return (
    <div className="dx-tool dx-review">
      <p className="dx-tool-lede">Share artboards for review: anyone with the link can leave notes where they point — a comment, a change they ask for, an approval — and approve or question each decision on its own. No account needed to review. What they leave comes back here and onto the canvas.</p>
      <section className="dx-rv-share">
        <h4>Share a round</h4>
        <div className="dx-rv-boards">
          {p.artboards.map((a) => (
            <label key={a.id} className="dx-check">
              <input type="checkbox" checked={chosen.includes(a.id)} onChange={(e) => setPicked(e.target.checked ? [...new Set([...chosen, a.id])] : chosen.filter((x) => x !== a.id))} />
              <span>{a.name}</span>
            </label>
          ))}
        </div>
        <textarea className="dx-in" rows={2} value={message} maxLength={1000} placeholder="What you would like them to look at (optional): “Is the headline strong enough? Which of the two directions?”" onChange={(e) => setMessage(e.target.value)} aria-label="Message to the reviewers" />
        <button type="button" className="dx-btn dx-primary" disabled={!chosen.length || !!p.sharing || p.busy} onClick={() => p.onShare(chosen, message)}>
          {p.sharing ?? `Share ${chosen.length} artboard${chosen.length === 1 ? '' : 's'} for review`}
        </button>
        {p.status ? <p className="dx-muted">{p.status}</p> : null}
      </section>
      {rounds.length ? (
        <section className="dx-rv-rounds">
          <h4>
            Rounds{' '}
            <button type="button" className="dx-link" onClick={p.onRefresh}>
              Refresh
            </button>
          </h4>
          <ul>
            {rounds.map((r) => {
              const sum = reviewSummary(r.notes);
              return (
                <li key={r.id} className={`dx-rv-round${active?.id === r.id ? ' is-on' : ''}${r.closedAt ? ' is-closed' : ''}`}>
                  <button type="button" className="dx-rv-round-head" onClick={() => (setOpen(r.id), p.onActive?.(r.id))} aria-pressed={active?.id === r.id}>
                    <b>Round {r.round}</b> <small>{when(r.createdAt)} · {r.boards.length} artboard{r.boards.length === 1 ? '' : 's'}{r.closedAt ? ' · closed' : ''}</small>
                    <span className={sum.open ? 'dx-rv-open' : ''}>{sum.said}</span>
                  </button>
                  <span className="dx-pf-acts dx-wrap">
                    <button type="button" className="dx-link" onClick={() => void copy(r)}>
                      {copied === r.id ? 'Link copied' : 'Copy link'}
                    </button>
                    <a className="dx-link" href={r.url} target="_blank" rel="noreferrer">
                      Open
                    </a>
                    <button type="button" className="dx-link" onClick={() => p.onClose(r, !r.closedAt)}>
                      {r.closedAt ? 'Reopen' : 'Close'}
                    </button>
                    <button type="button" className="dx-link" onClick={() => p.onReset(r)} title="A new link: every copy of the old one stops working">
                      New link
                    </button>
                    {sure === r.id ? (
                      <>
                        <span className="dx-muted">Delete round {r.round} and its notes?</span>
                        <button type="button" className="dx-link is-danger" onClick={() => (setSure(null), p.onDelete(r))}>
                          Delete
                        </button>
                        <button type="button" className="dx-link" onClick={() => setSure(null)}>
                          Keep
                        </button>
                      </>
                    ) : (
                      <button type="button" className="dx-link" onClick={() => setSure(r.id)}>
                        Delete
                      </button>
                    )}
                  </span>
                  {active?.id === r.id ? <input className="dx-in dx-rv-url" readOnly value={typeof window === 'undefined' ? r.url : `${window.location.origin}${r.url}`} onFocus={(e) => e.target.select()} aria-label={`Link to round ${r.round}`} /> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {active ? (
        <section className="dx-rv-notes">
          {active.message ? <p className="dx-muted">You asked: “{active.message}”</p> : null}
          {active.boards.map((b) => (
            <BoardNotes key={b.id} r={active} board={b} here={here.has(b.id)} lit={p.lit} replying={replying} setReplying={setReplying} busy={p.busy} on={p} />
          ))}
        </section>
      ) : null}
    </div>
  );
}

function BoardNotes({ r, board, here, lit, replying, setReplying, busy, on }: { r: Round; board: Round['boards'][number]; here: boolean; lit: string | null; replying: string | null; setReplying: (id: string | null) => void; busy: boolean; on: Parameters<typeof ReviewPanel>[0] }) {
  const list = useMemo(() => numbered(r.notes, board.id), [r.notes, board.id]);
  const rows = useMemo(() => decisionsOf(r.notes, board.id).filter((d) => d.state !== 'open'), [r.notes, board.id]);
  if (!list.length) return null;
  return (
    <div className="dx-rv-board">
      <h4>
        {board.name} {!here ? <small className="dx-muted">— no longer in the design</small> : null}
      </h4>
      {rows.length ? (
        <div className="dx-rv-decs">
          {rows.map((d) => (
            <span key={d.decision} className={`dx-rv-dec is-${d.state}`} title={[d.approvedBy.length ? `Approved by ${d.approvedBy.join(', ')}` : '', d.revisionBy.length ? `Change asked by ${d.revisionBy.join(', ')}` : ''].filter(Boolean).join(' · ')}>
              {DECISIONS.find((x) => x.id === d.decision)?.short}: {d.state === 'approved' ? 'approved' : 'change asked'}
            </span>
          ))}
        </div>
      ) : null}
      <ol className="dx-rv-list">
        {list.map((n) => (
          <li key={n.id} className={`dx-rv-note is-${n.kind}${n.resolved ? ' is-resolved' : ''}${lit === n.id ? ' is-lit' : ''}`}>
            <span className="dx-rv-n">{n.n}</span>
            <div>
              <p>
                <b>{n.author}</b> {REVIEW_KINDS.find((k) => k.id === n.kind)?.verb}
                {n.decision ? ` — ${decisionName(n.decision).toLowerCase()}` : n.x != null ? ' — at a point' : ''} <small className="dx-muted">{when(n.at)}</small>
              </p>
              {n.text ? <p className="dx-rv-text">{n.text}</p> : null}
              {n.resolved ? <p className="dx-rv-reply">Resolved{n.resolved.reply ? `: ${n.resolved.reply}` : ''}</p> : null}
              {replying === n.id ? (
                <form
                  className="dx-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    on.onResolve(r, n, true, String(new FormData(e.currentTarget).get('reply') ?? ''));
                    setReplying(null);
                  }}
                >
                  <input name="reply" className="dx-in" placeholder="What you did (optional): they see it" autoFocus aria-label="Reply" />
                  <button type="submit" className="dx-btn">
                    Resolve
                  </button>
                </form>
              ) : null}
              <span className="dx-pf-acts dx-wrap">
                {here ? (
                  <button type="button" className="dx-link" onClick={() => on.onShow(n)}>
                    Show
                  </button>
                ) : null}
                {here && n.kind === 'revision' && !n.resolved ? (
                  <button type="button" className="dx-link" disabled={busy} onClick={() => on.onApply(r, n)} title="Asked of the designer exactly as written; nothing else changes">
                    Give to the designer
                  </button>
                ) : null}
                {here && n.kind === 'approve' && (n.decision || n.x != null) ? (
                  <button type="button" className="dx-link" onClick={() => on.onHold(r, n)} title={holdNote(n)}>
                    Hold it
                  </button>
                ) : null}
                {n.kind !== 'approve' ? (
                  n.resolved ? (
                    <button type="button" className="dx-link" onClick={() => on.onResolve(r, n, false)}>
                      Reopen
                    </button>
                  ) : (
                    <button type="button" className="dx-link" onClick={() => setReplying(replying === n.id ? null : n.id)}>
                      Resolve…
                    </button>
                  )
                ) : null}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What holding an approval does, said before it is done. */
export function holdNote(n: ReviewNote): string {
  if (n.decision === 'whole') return 'Approve and lock this artboard: this version is kept for good';
  if (n.decision === 'type') return 'Keep its typefaces: everything made from now on is held to them';
  if (n.decision === 'colour') return 'Keep its colours: everything made from now on is held to them';
  if (n.decision) return `Record it as decided — the designer is told to keep ${decisionName(n.decision).toLowerCase()} from now on`;
  return 'Protect the element they approved: it is not changed until you unlock it';
}
