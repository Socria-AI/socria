'use client';
// components/ux-v0/design/ReviewRoom.tsx — a design shared for review, as a reviewer sees it (lib/ux-v0/design/review.ts).
//
// Everything a reviewer does is on the work itself: a click on an artboard leaves a note at that point — a comment, a
// revision they ask for, or an approval — and under each artboard every decision (the idea, the composition, the
// typography, the colour, the imagery, the words, the whole) can be approved or questioned on its own. Other
// reviewers' notes appear as they arrive; a note this browser wrote can be taken back. No account: a name.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DECISIONS, REVIEW_KINDS, decisionName, decisionsOf, numbered, type Decision, type ReviewArtboard, type ReviewKind, type ReviewNote } from '@/lib/ux-v0/design/review';
import '@/components/brand/socria-brand.css';
import './review.css';

interface Round {
  name: string;
  round: number;
  by: string;
  message: string;
  createdAt: number;
  closed: boolean;
  artboards: ReviewArtboard[];
}
type Draft = { artboard: string; x?: number; y?: number; kind: ReviewKind; decision?: Decision; text: string };

const store = {
  get(k: string): string {
    try {
      return localStorage.getItem(k) ?? '';
    } catch {
      return '';
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* a private window: for this visit only */
    }
  },
};
function reviewerKey(): string {
  let k = store.get('sx-reviewer-key');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(k)) {
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    k = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    store.set('sx-reviewer-key', k);
  }
  return k;
}
const when = (t: number) => (t ? new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export function ReviewRoom({ token }: { token: string }) {
  const [round, setRound] = useState<Round | null>(null);
  const [notes, setNotes] = useState<ReviewNote[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const key = useRef('');

  const load = useCallback(async () => {
    const r = await fetch(`/api/ux-v0/review/open?t=${encodeURIComponent(token)}&k=${encodeURIComponent(key.current)}`, { cache: 'no-store' }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r || !r.ok || !j?.review) {
      setError(j?.error ?? 'This review could not be opened. Check the link, or try again in a moment.');
      return;
    }
    setError(null);
    setRound(j.review);
    setNotes(j.notes ?? []);
  }, [token]);
  const poll = useCallback(async () => {
    const r = await fetch(`/api/ux-v0/review/open?t=${encodeURIComponent(token)}&k=${encodeURIComponent(key.current)}&since=1`, { cache: 'no-store' }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (!j || !Array.isArray(j.notes)) return;
    setNotes(j.notes);
    setRound((x) => (x && x.closed !== !!j.closed ? { ...x, closed: !!j.closed } : x));
  }, [token]);
  useEffect(() => {
    key.current = reviewerKey();
    setName(store.get('sx-reviewer-name'));
    void load();
    // other reviewers' notes, as they arrive (while this page is in view): only the notes, never the pictures again
    const t = setInterval(() => document.visibilityState === 'visible' && void poll(), 20_000);
    return () => clearInterval(t);
  }, [load, poll]);

  const send = async (d: Draft) => {
    if (!name.trim()) {
      setSaid('Give your name first (top right), so the designer knows who said it.');
      return false;
    }
    setSending(true);
    const r = await fetch('/api/ux-v0/review/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: token, k: key.current, author: name.trim(), note: d }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setSending(false);
    if (!r || !r.ok || !j?.note) {
      setSaid(j?.error ?? 'The note could not be sent. Try again in a moment.');
      return false;
    }
    setNotes((n) => [...n, j.note]);
    setSaid(null);
    return true;
  };
  const takeBack = async (id: string) => {
    const r = await fetch('/api/ux-v0/review/open', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: token, k: key.current, id }) }).catch(() => null);
    if (r?.ok) setNotes((n) => n.filter((x) => x.id !== id));
    else setSaid('That note could not be taken back.');
  };
  const show = (id: string) => {
    setLit(id);
    document.getElementById(`note-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  if (error && !round)
    return (
      <main className="rv sb">
        <header className="rv-head">
          <span className="rv-brand">
            Socria<em>UX</em>
          </span>
        </header>
        <p className="rv-gone">{error}</p>
      </main>
    );
  if (!round)
    return (
      <main className="rv sb">
        <p className="rv-gone">Opening the review…</p>
      </main>
    );

  return (
    <main className="rv sb">
      <header className="rv-head">
        <span className="rv-brand">
          Socria<em>UX</em>
        </span>
        <div className="rv-title">
          <b>{round.name}</b>
          <small>
            Review round {round.round} · shared by {round.by} · {when(round.createdAt)}
          </small>
        </div>
        <label className="rv-name">
          <span>Reviewing as</span>
          <input
            value={name}
            placeholder="Your name"
            maxLength={60}
            onChange={(e) => {
              setName(e.target.value);
              store.set('sx-reviewer-name', e.target.value);
            }}
          />
        </label>
      </header>
      <div className="rv-body">
        {round.message ? (
          <blockquote className="rv-message">
            <span>{round.by} asks:</span> {round.message}
          </blockquote>
        ) : null}
        {round.closed ? <p className="rv-closed">This round is closed: you can read it, but it takes no more notes.</p> : <p className="rv-how">Click anywhere on an artboard to leave a note at that point. Under each one, approve or question every decision on its own.</p>}
        {said ? (
          <p className="rv-said" role="status">
            {said}
          </p>
        ) : null}
        {round.artboards.map((a) => (
          <Board key={a.id} a={a} notes={notes} closed={round.closed} draft={draft?.artboard === a.id ? draft : null} sending={sending} lit={lit} onDraft={setDraft} onSend={async (d) => (await send(d)) && setDraft(null)} onApprove={(decision) => void send({ artboard: a.id, kind: 'approve', decision, text: '' })} onTakeBack={(id) => void takeBack(id)} onShow={show} />
        ))}
      </div>
    </main>
  );
}

function Board(p: { a: ReviewArtboard; notes: ReviewNote[]; closed: boolean; draft: Draft | null; sending: boolean; lit: string | null; onDraft: (d: Draft | null) => void; onSend: (d: Draft) => void; onApprove: (d: Decision) => void; onTakeBack: (id: string) => void; onShow: (id: string) => void }) {
  const { a } = p;
  const list = useMemo(() => numbered(p.notes, a.id), [p.notes, a.id]);
  const rows = useMemo(() => decisionsOf(p.notes, a.id), [p.notes, a.id]);
  const pic = useRef<HTMLDivElement>(null);
  const place = (e: React.MouseEvent) => {
    if (p.closed || !pic.current) return;
    const r = pic.current.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * a.width);
    const y = Math.round(((e.clientY - r.top) / r.height) * a.height);
    p.onDraft({ artboard: a.id, x, y, kind: p.draft?.kind ?? 'comment', text: p.draft?.text ?? '', ...(p.draft?.decision ? { decision: p.draft.decision } : {}) });
  };
  const pinned = p.draft && p.draft.x != null && p.draft.y != null;
  return (
    <section className="rv-board" aria-label={a.name}>
      <h2>
        {a.name} <small>{a.width} × {a.height}</small>
      </h2>
      <div className="rv-figure">
        {/* (the box is the picture, exactly: as wide as the column allows and no taller than most of the screen, at the
            artboard's own proportions — so a click and a pin are always the same point of the design) */}
        <div ref={pic} className={`rv-pic${p.closed ? '' : ' is-open'}`} onClick={place} style={{ aspectRatio: `${a.width} / ${a.height}`, width: `min(100%, calc(82vh * ${(a.width / a.height).toFixed(5)}))` }}>
          <img src={a.picture} alt={a.name} draggable={false} />
          {list
            .filter((n) => n.x != null && n.y != null)
            .map((n) => (
              <button
                key={n.id}
                type="button"
                className={`rv-pin is-${n.kind}${n.resolved ? ' is-resolved' : ''}${p.lit === n.id ? ' is-lit' : ''}`}
                style={{ left: `${(n.x! / a.width) * 100}%`, top: `${(n.y! / a.height) * 100}%` }}
                onClick={(e) => {
                  e.stopPropagation();
                  p.onShow(n.id);
                }}
                aria-label={`Note ${n.n} by ${n.author}`}
                title={`${n.author}: ${n.text || REVIEW_KINDS.find((k) => k.id === n.kind)?.verb}`}
              >
                {n.n}
              </button>
            ))}
          {pinned ? <span className="rv-pin is-draft" style={{ left: `${(p.draft!.x! / a.width) * 100}%`, top: `${(p.draft!.y! / a.height) * 100}%` }} aria-hidden="true" /> : null}
        </div>
        {p.draft ? <Composer d={p.draft} sending={p.sending} onChange={p.onDraft} onSend={p.onSend} /> : null}
      </div>
      <div className="rv-decisions" role="group" aria-label={`Decisions on ${a.name}`}>
        {rows.map((r) => (
          <div key={r.decision} className={`rv-dec is-${r.state}`}>
            <span className="rv-dec-name">{DECISIONS.find((d) => d.id === r.decision)?.short}</span>
            <span className="rv-dec-state" title={[r.approvedBy.length ? `Approved by ${r.approvedBy.join(', ')}` : '', r.revisionBy.length ? `Change asked by ${r.revisionBy.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Nobody has said yet'}>
              {r.state === 'approved' ? `Approved${r.approvedBy.length > 1 ? ` ×${r.approvedBy.length}` : ''}` : r.state === 'revision' ? 'Change asked' : '—'}
            </span>
            {!p.closed ? (
              <span className="rv-dec-acts">
                <button type="button" onClick={() => p.onApprove(r.decision)} title={`Approve ${decisionName(r.decision).toLowerCase()}`} disabled={p.sending}>
                  Approve
                </button>
                <button type="button" onClick={() => p.onDraft({ artboard: a.id, kind: 'revision', decision: r.decision, text: '' })} title={`Ask for a change to ${decisionName(r.decision).toLowerCase()}`}>
                  Change…
                </button>
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {list.length ? (
        <ol className="rv-notes">
          {list.map((n) => (
            <li key={n.id} id={`note-${n.id}`} className={`rv-note is-${n.kind}${n.resolved ? ' is-resolved' : ''}${p.lit === n.id ? ' is-lit' : ''}`}>
              <span className="rv-note-n">{n.n}</span>
              <div>
                <p className="rv-note-head">
                  <b>{n.author}</b> {REVIEW_KINDS.find((k) => k.id === n.kind)?.verb}
                  {n.decision ? ` — ${decisionName(n.decision).toLowerCase()}` : n.x != null ? ' — at this point' : ''} <small>{when(n.at)}</small>
                </p>
                {n.text ? <p className="rv-note-text">{n.text}</p> : null}
                {n.resolved ? <p className="rv-note-reply">Done{n.resolved.reply ? `: ${n.resolved.reply}` : ''}</p> : null}
                {n.mine && !p.closed ? (
                  <button type="button" className="rv-link" onClick={() => p.onTakeBack(n.id)}>
                    Take back
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {!p.closed && !p.draft ? (
        <button type="button" className="rv-btn rv-ghost" onClick={() => p.onDraft({ artboard: a.id, kind: 'comment', text: '' })}>
          A note on the whole artboard
        </button>
      ) : null}
    </section>
  );
}

function Composer({ d, sending, onChange, onSend }: { d: Draft; sending: boolean; onChange: (d: Draft | null) => void; onSend: (d: Draft) => void }) {
  const at = d.x != null && d.y != null;
  return (
    <form
      className="rv-compose"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(d);
      }}
    >
      <p className="rv-compose-where">{at ? 'A note at the point you marked' : 'A note on the whole artboard'}</p>
      <div className="rv-kinds" role="radiogroup" aria-label="What kind of note">
        {REVIEW_KINDS.map((k) => (
          <button key={k.id} type="button" role="radio" aria-checked={d.kind === k.id} className={d.kind === k.id ? 'is-on' : ''} onClick={() => onChange({ ...d, kind: k.id })}>
            {k.name}
          </button>
        ))}
      </div>
      <div className="rv-about" role="group" aria-label="About which decision">
        <span>About</span>
        {DECISIONS.map((x) => (
          <button key={x.id} type="button" aria-pressed={d.decision === x.id} className={d.decision === x.id ? 'is-on' : ''} onClick={() => onChange({ ...d, decision: d.decision === x.id ? undefined : x.id })}>
            {x.short}
          </button>
        ))}
      </div>
      <textarea autoFocus rows={3} value={d.text} maxLength={2000} placeholder={d.kind === 'revision' ? 'What should change, and why?' : d.kind === 'approve' ? 'Anything to add? (optional)' : 'Your comment'} onChange={(e) => onChange({ ...d, text: e.target.value })} aria-label="Your note" />
      <div className="rv-compose-row">
        <button type="button" className="rv-btn rv-ghost" onClick={() => onChange(null)}>
          Cancel
        </button>
        <button type="submit" className="rv-btn rv-primary" disabled={sending || (d.kind !== 'approve' && !d.text.trim())}>
          {sending ? 'Sending…' : d.kind === 'approve' ? 'Approve' : d.kind === 'revision' ? 'Ask for this change' : 'Comment'}
        </button>
      </div>
    </form>
  );
}
