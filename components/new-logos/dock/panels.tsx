'use client';
// components/new-logos/dock/panels.tsx — WHAT THE DOCK'S ICONS OPEN: small panels over the canvas, each doing one thing.
// Workspaces (the objectives, and the whole matrix), Create (a workspace, a component on this canvas, an artifact),
// Search (this canvas, your workspaces, what you kept, your sources, and what is inside your other workspaces), Saved
// (what you kept from your work), Settings (how the canvas looks and moves, and the dock itself), Account.
// No conversation history, no timestamps: these panels find things by what they are, not by when they were said.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useClerk, useUser } from '@clerk/nextjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { displayTitle } from '@/lib/new-logos/convo';
import type { NodeRow, NodeType } from '@/lib/new-logos/model';
import { flatten } from '@/lib/new-logos/outline';
import { starterComposition } from '@/lib/new-logos/primitives';
import { useNL } from '../state';
import { nodeHref } from '../ui';
import { usePrefs } from '../living/prefs';
import { ViewSettingsBody } from '../living/ViewSettings';
import { useSources } from '../sources/state';
import { useDock } from './state';

const live = (n: NodeRow) => n.archived_at === null;
const byTitle = (a: NodeRow, b: NodeRow) => (a.title || '').localeCompare(b.title || '');

// ── Workspaces ───────────────────────────────────────────────────────

export function WorkspacesPanel() {
  const { nodes } = useNL();
  const dock = useDock();
  const objectives = useMemo(() => nodes.filter((n) => live(n) && n.type === 'objective' && !n.parent_id).sort((a, b) => a.position - b.position || byTitle(a, b)), [nodes]);
  const inside = (id: string) => nodes.filter((n) => live(n) && n.parent_id === id).length;
  return (
    <>
      <div className="nl-dp-head">Workspaces</div>
      <Link href="/new-logos" className="nl-dp-row is-strong" onClick={() => dock?.close()}>
        All workspaces
      </Link>
      {objectives.length ? (
        <ul className="nl-dp-list" aria-label="Objectives">
          {objectives.map((o) => (
            <li key={o.id}>
              <Link href={`/new-logos/w/${encodeURIComponent(o.id)}`} className="nl-dp-row" onClick={() => dock?.close()}>
                <span className="nl-dp-label">{o.title || 'Untitled objective'}</span>
                {inside(o.id) ? <span className="nl-dp-count">{inside(o.id)}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="nl-dp-empty">No objectives yet. Create one to gather workspaces under it.</p>
      )}
      <Link href="/new-logos/archive" className="nl-dp-row is-quiet" onClick={() => dock?.close()}>
        Archive
      </Link>
    </>
  );
}

// ── Create ───────────────────────────────────────────────────────────

const MAKE: { kind: string; label: string }[] = [
  { kind: 'thought', label: 'A thought' },
  { kind: 'question', label: 'A question' },
  { kind: 'table', label: 'A table' },
  { kind: 'model', label: 'A model' },
  { kind: 'plot', label: 'A plot' },
  { kind: 'timeline', label: 'A timeline' },
  { kind: 'diagram', label: 'A diagram' },
];

export function CreatePanel() {
  const { createNode, setup, say } = useNL();
  const dock = useDock();
  const router = useRouter();
  const [naming, setNaming] = useState<'objective' | 'artifact' | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const canvas = dock?.canvas ?? null;
  const make = async (type: 'objective' | 'artifact') => {
    if (!title.trim()) return;
    setBusy(true);
    const r = await createNode({ type, title: title.trim(), parentId: null, ...(type === 'artifact' ? { content: starterComposition('text') } : {}) });
    setBusy(false);
    if (!r.ok || !r.node) return say(r.error ?? 'Could not create it.');
    dock?.close();
    router.push(type === 'objective' ? `/new-logos/w/${encodeURIComponent(r.node.id)}` : nodeHref(r.node));
  };
  return (
    <>
      <div className="nl-dp-head">Create</div>
      <div className="nl-dp-sec">A workspace</div>
      <Link href="/new-logos/c/new" className="nl-dp-row" onClick={() => dock?.close()}>
        A new workspace
      </Link>
      {setup !== false ? (
        naming === 'objective' ? (
          <form className="nl-dp-form" onSubmit={(e) => (e.preventDefault(), void make('objective'))}>
            <input className="nl-in" autoFocus placeholder="What is the objective?" aria-label="The objective's name" value={title} onChange={(e) => setTitle(e.target.value)} />
            <button className="nl-btn is-small" disabled={busy || !title.trim()}>
              Create
            </button>
          </form>
        ) : (
          <button type="button" className="nl-dp-row" onClick={() => (setNaming('objective'), setTitle(''))}>
            An objective, to gather workspaces under
          </button>
        )
      ) : null}
      {canvas ? (
        <>
          <div className="nl-dp-sec">On this canvas</div>
          <div className="nl-dp-chips">
            {MAKE.map((m) => (
              <button key={m.kind} type="button" className="nl-dp-chip" onClick={() => (canvas.make(m.kind), dock?.close())}>
                {m.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {setup !== false ? (
        <>
          <div className="nl-dp-sec">An artifact</div>
          {naming === 'artifact' ? (
            <form className="nl-dp-form" onSubmit={(e) => (e.preventDefault(), void make('artifact'))}>
              <input className="nl-in" autoFocus placeholder="Its name" aria-label="The artifact's name" value={title} onChange={(e) => setTitle(e.target.value)} />
              <button className="nl-btn is-small" disabled={busy || !title.trim()}>
                Create
              </button>
            </form>
          ) : (
            <button type="button" className="nl-dp-row" onClick={() => (setNaming('artifact'), setTitle(''))}>
              A new artifact (a document, a model, a diagram)
            </button>
          )}
        </>
      ) : null}
    </>
  );
}

// ── Search ───────────────────────────────────────────────────────────

interface Elsewhere {
  key: string;
  id: string;
  kind: string;
  text: string;
}
const KIND_TYPE: Record<NodeType, string> = { objective: 'Objective', conversation: 'Workspace', question: 'Question', knowledge: 'Knowledge', decision: 'Decision', artifact: 'Artifact' };
const matchesAll = (words: string[], s: string) => {
  const t = s.toLowerCase();
  return words.every((w) => t.includes(w));
};

export function SearchPanel() {
  const { nodes, conversations } = useNL();
  const { sources, openViewer } = useSources();
  const dock = useDock();
  const router = useRouter();
  const [q, setQ] = useState(dock?.ask?.panel === 'search' ? dock.ask.query ?? '' : '');
  const [elsewhere, setElsewhere] = useState<Elsewhere[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    if (dock?.ask?.panel === 'search' && dock.ask.query) setQ(dock.ask.query);
  }, [dock?.ask]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // inside the other workspaces: asked of the server (only this person's own), after a pause in typing
  useEffect(() => {
    if (q.trim().length < 2) return setElsewhere(null);
    const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/new-logos/representations/search?q=${encodeURIComponent(q.trim())}`, { signal: ctl.signal });
        const j = await res.json().catch(() => null);
        setElsewhere(res.ok && j?.ok && Array.isArray(j.found) ? (j.found as Elsewhere[]) : []);
      } catch {
        /* a newer search replaced it */
      }
    }, 220);
    return () => (window.clearTimeout(t), ctl.abort());
  }, [q]);

  const canvas = dock?.canvas ?? null;
  const here = useMemo(() => (canvas && words.length ? flatten(canvas.outline).filter(({ node }) => node.kind !== 'section' && matchesAll(words, node.label)).slice(0, 12) : []), [canvas, words.join(' ')]);
  const saved = useMemo(() => (words.length ? nodes.filter((n) => live(n) && n.type !== 'conversation' && matchesAll(words, `${n.title} ${n.description}`)).sort(byTitle).slice(0, 10) : []), [nodes, words.join(' ')]);
  const convs = useMemo(() => (words.length ? [...conversations.values()].filter((c) => matchesAll(words, displayTitle(c.title))).slice(0, 8) : []), [conversations, words.join(' ')]);
  const srcs = useMemo(() => (words.length ? sources.filter((s) => matchesAll(words, `${s.name} ${s.file_name}`)).slice(0, 6) : []), [sources, words.join(' ')]);
  const titleOf = (key: string) => (key.startsWith('c:') ? displayTitle(conversations.get(key.slice(2))?.title) : nodes.find((n) => n.id === key.slice(2))?.title || 'A workspace');
  const hrefOf = (key: string, id?: string) => `${key.startsWith('o:') ? `/new-logos/w/${encodeURIComponent(key.slice(2))}` : `/new-logos/c/${encodeURIComponent(key.slice(2))}`}${id ? `?focus=${encodeURIComponent(`r:${id}`)}` : ''}`;
  const other = (elsewhere ?? []).filter((e) => e.key !== canvas?.key);
  const go = (href: string) => (dock?.close(), router.push(href));
  const nothing = words.length > 0 && !here.length && !saved.length && !convs.length && !srcs.length && elsewhere !== null && !other.length;

  return (
    <>
      <input ref={input} className="nl-in nl-dp-search" type="search" placeholder="Search your workspaces" aria-label="Search your workspaces" value={q} onChange={(e) => setQ(e.target.value)} />
      {!words.length ? <p className="nl-dp-empty">Components on this canvas, workspaces, what you kept, your sources, and what is inside your other workspaces.</p> : null}
      {here.length ? (
        <>
          <div className="nl-dp-sec">On this canvas</div>
          <ul className="nl-dp-list">
            {here.map(({ node }) => (
              <li key={`h-${node.ref}-${node.kind}`}>
                <button type="button" className="nl-dp-row" onClick={() => (canvas?.act({ do: 'locate', ref: node.ref, refs: node.refs }), dock?.close())}>
                  <span className="nl-dp-label">{node.label}</span>
                  <span className="nl-dp-kind">{node.kind === 'model' ? 'model' : node.kind}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {convs.length || saved.length ? (
        <>
          <div className="nl-dp-sec">Workspaces and what you kept</div>
          <ul className="nl-dp-list">
            {convs.map((c) => (
              <li key={`c-${c.id}`}>
                <button type="button" className="nl-dp-row" onClick={() => go(`/new-logos/c/${encodeURIComponent(c.id)}`)}>
                  <span className="nl-dp-label">{displayTitle(c.title)}</span>
                  <span className="nl-dp-kind">Workspace</span>
                </button>
              </li>
            ))}
            {saved.map((n) => (
              <li key={`n-${n.id}`}>
                <button type="button" className="nl-dp-row" onClick={() => go(n.type === 'objective' ? `/new-logos/w/${encodeURIComponent(n.id)}` : nodeHref(n))}>
                  <span className="nl-dp-label">{n.title || 'Untitled'}</span>
                  <span className="nl-dp-kind">{KIND_TYPE[n.type]}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {srcs.length ? (
        <>
          <div className="nl-dp-sec">Sources</div>
          <ul className="nl-dp-list">
            {srcs.map((s) => (
              <li key={`s-${s.id}`}>
                <button type="button" className="nl-dp-row" onClick={() => (openViewer({ sourceId: s.id }), dock?.close())}>
                  <span className="nl-dp-label">{s.name}</span>
                  <span className="nl-dp-kind">Source</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {other.length ? (
        <>
          <div className="nl-dp-sec">Inside your other workspaces</div>
          <ul className="nl-dp-list">
            {other.slice(0, 12).map((e) => (
              <li key={`e-${e.key}-${e.id}`}>
                <button type="button" className="nl-dp-row is-two" onClick={() => go(hrefOf(e.key, e.id))}>
                  <span className="nl-dp-label">{e.text}</span>
                  <span className="nl-dp-where">in {titleOf(e.key)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {nothing ? <p className="nl-dp-empty">Nothing here matches “{q.trim()}”.</p> : null}
    </>
  );
}

// ── Saved ────────────────────────────────────────────────────────────

type SavedFilter = 'all' | 'artifact' | 'knowledge' | 'decision' | 'question';
const SAVED_WORD: Record<SavedFilter, string> = { all: 'All', artifact: 'Artifacts', knowledge: 'Knowledge', decision: 'Decisions', question: 'Questions' };

export function SavedPanel() {
  const { nodes } = useNL();
  const dock = useDock();
  const router = useRouter();
  const asked = dock?.ask?.panel === 'saved' ? dock.ask.filter : undefined;
  const [filter, setFilter] = useState<SavedFilter>((['artifact', 'knowledge', 'decision', 'question'] as const).find((f) => f === asked) ?? 'all');
  useEffect(() => {
    const f = (['artifact', 'knowledge', 'decision', 'question'] as const).find((x) => x === asked);
    if (f) setFilter(f);
  }, [asked, dock?.ask]);
  const kept = useMemo(() => nodes.filter((n) => live(n) && (n.type === 'artifact' || n.type === 'knowledge' || n.type === 'decision' || n.type === 'question') && (filter === 'all' || n.type === filter)).sort((a, b) => Number(b.type === 'artifact') - Number(a.type === 'artifact') || byTitle(a, b)), [nodes, filter]);
  const canvas = dock?.canvas ?? null;
  return (
    <>
      <div className="nl-dp-head">Saved</div>
      <div className="nl-dp-chips" role="group" aria-label="Show">
        {(Object.keys(SAVED_WORD) as SavedFilter[]).map((f) => (
          <button key={f} type="button" className={`nl-dp-chip${filter === f ? ' is-on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {SAVED_WORD[f]}
          </button>
        ))}
      </div>
      {kept.length ? (
        <ul className="nl-dp-list" aria-label="Saved">
          {kept.map((n) => {
            const here = canvas ? `n:${n.id}` : null;
            const onCanvas = !!here && canvas!.outline.refs.includes(here);
            return (
              <li key={n.id} className="nl-dp-li">
                <button type="button" className="nl-dp-row" onClick={() => (dock?.close(), router.push(nodeHref(n)))}>
                  <span className="nl-dp-label">{n.title || 'Untitled'}</span>
                  <span className="nl-dp-kind">{KIND_TYPE[n.type]}</span>
                </button>
                {onCanvas ? (
                  <button type="button" className="nl-linkish nl-dp-side" onClick={() => (canvas!.act({ do: 'locate', ref: here! }), dock?.close())}>
                    Locate
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="nl-dp-empty">{filter === 'all' ? 'Nothing kept yet. Keep a component from its menu (Keep…) and it will be here, linked to where it came from.' : `No ${SAVED_WORD[filter].toLowerCase()} kept yet.`}</p>
      )}
    </>
  );
}

// ── Settings and account ─────────────────────────────────────────────

export function SettingsPanel() {
  const { prefs, set } = usePrefs();
  return (
    <div className="nl-dp-settings">
      <div className="nl-dp-head">Settings</div>
      <ViewSettingsBody />
      <fieldset>
        <legend>Navigation</legend>
        <label>
          <input type="checkbox" checked={prefs.dock} onChange={(e) => set({ dock: e.target.checked })} /> Show the navigation dock <span className="nl-hint">(Ctrl+\ hides and shows it)</span>
        </label>
      </fieldset>
    </div>
  );
}

export function AccountPanel() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const email = user?.primaryEmailAddress?.emailAddress ?? '';
  return (
    <>
      <div className="nl-dp-head">Account</div>
      {email ? <p className="nl-dp-who">{email}</p> : null}
      <button type="button" className="nl-dp-row" onClick={() => void signOut({ redirectUrl: '/new-logos/sign-in' })}>
        Sign out
      </button>
    </>
  );
}
