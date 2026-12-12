'use client';
// components/ux-v0/design/Keep.tsx — what the person keeps across projects: their collection, and their creative
// memory (lib/ux-v0/design/collections.ts, memory.ts). Both are theirs to see whole and to change: every collection
// item can be applied, handed to the designer, renamed or deleted; every memory entry says where it came from and can
// be edited, muted or forgotten. What the designer will be told of memory is shown, exactly.

import { useEffect, useState } from 'react';
import { COLLECTION_KINDS, typeSaid, type CollectionItem, type CollectionKind } from '@/lib/ux-v0/design/collections';
import { MEMORY_KINDS, memoryLines, type MemoryEntry, type MemoryKind } from '@/lib/ux-v0/design/memory';
import type { ProjectMemoryMode, WorkLink } from './memoryClient';

export function CollectionPanel(p: {
  items: CollectionItem[];
  can: { type: boolean; element: boolean; palette: boolean; composition: boolean };
  busy: boolean;
  onSave: (kind: CollectionKind) => void;
  onApply: (item: CollectionItem) => void;
  onGive: (item: CollectionItem) => void;
  onRename: (item: CollectionItem, name: string) => void;
  onDelete: (item: CollectionItem) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const applyLabel: Record<CollectionKind, string> = { type: 'Apply to the selected words', palette: 'Add to shared styles', element: 'Place on the selected artboard', composition: 'Add as a new artboard' };
  return (
    <div className="dx-tool dx-keep">
      <p className="dx-tool-lede">Yours across every project: kept exactly as it was, used when you choose. Kept in this browser.</p>
      <div className="dx-row dx-wrap">
        <button type="button" className="dx-btn" disabled={!p.can.type} onClick={() => p.onSave('type')} title={p.can.type ? undefined : 'Select some words on the canvas'}>
          Save the type treatment
        </button>
        <button type="button" className="dx-btn" disabled={!p.can.element} onClick={() => p.onSave('element')} title={p.can.element ? undefined : 'Select an element on the canvas'}>
          Save the element
        </button>
        <button type="button" className="dx-btn" disabled={!p.can.palette} onClick={() => p.onSave('palette')}>
          Save this palette
        </button>
        <button type="button" className="dx-btn" disabled={!p.can.composition} onClick={() => p.onSave('composition')} title={p.can.composition ? undefined : 'Select an artboard'}>
          Save the composition
        </button>
      </div>
      {COLLECTION_KINDS.map((k) => {
        const list = p.items.filter((i) => i.kind === k.id);
        if (!list.length) return null;
        return (
          <section key={k.id} className="dx-keep-group">
            <h4>{k.name}</h4>
            <ul>
              {list.map((i) => (
                <li key={i.id} className="dx-keep-item">
                  {renaming === i.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const v = String(new FormData(e.currentTarget).get('name') ?? '').trim();
                        if (v) p.onRename(i, v);
                        setRenaming(null);
                      }}
                    >
                      <input name="name" defaultValue={i.name} autoFocus aria-label="Name" />
                    </form>
                  ) : (
                    <b>{i.name}</b>
                  )}
                  <small>from {i.from}</small>
                  {i.type ? <span className="dx-keep-type" style={{ fontFamily: i.type.family, fontWeight: Number(i.type.weight) || 400, fontStyle: i.type.style, textTransform: i.type.transform as 'none' }}>Aa — {typeSaid(i.type)}</span> : null}
                  {i.palette ? (
                    <span className="dx-keep-pal">
                      {i.palette.map((c, n) => (
                        <i key={n} style={{ background: c.value }} title={`${c.name} ${c.value}`} />
                      ))}
                    </span>
                  ) : null}
                  {i.element ? <span className="dx-muted">“{i.element.text.slice(0, 60) || 'an element'}”</span> : null}
                  {i.composition ? <span className="dx-muted">{i.composition.width} × {i.composition.height}, {i.composition.format}</span> : null}
                  <span className="dx-pf-acts">
                    <button type="button" className="dx-link" disabled={p.busy} onClick={() => p.onApply(i)}>
                      {applyLabel[i.kind]}
                    </button>
                    <button type="button" className="dx-link" disabled={p.busy} onClick={() => p.onGive(i)}>
                      Give to the designer
                    </button>
                    <button type="button" className="dx-link" onClick={() => setRenaming(i.id)}>
                      Rename
                    </button>
                    <button type="button" className="dx-link" onClick={() => p.onDelete(i)}>
                      Delete
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!p.items.length ? <p className="dx-muted">Nothing kept yet. Select words, an element or an artboard, then save it here.</p> : null}
    </div>
  );
}

/** How memory works in this project, in words (Socria Memory's per-project modes). */
const PROJECT_MODES: { id: ProjectMemoryMode; name: string }[] = [
  { id: 'on', name: 'Use and learn from memory' },
  { id: 'no-history', name: 'Use only this project’s own memory' },
  { id: 'no-extract', name: 'Use memory, but learn nothing from this project' },
  { id: 'no-retrieve', name: 'Learn from this project, but use no memory here' },
  { id: 'off', name: 'No memory at all in this project' },
];

const SYNC_SAID: Record<string, string> = {
  held: 'taught to Socria Memory',
  local: 'kept in this browser only',
};

export function MemoryPanel(p: {
  entries: MemoryEntry[];
  company: string | null;
  projectMode: { mode: ProjectMemoryMode; enabled: boolean; paused: boolean } | null;
  onProjectMode: (mode: ProjectMemoryMode) => void;
  /** undefined while it is read; null when it could not be */
  links: { links: WorkLink[]; logos: { id: string; name: string }[] } | null | undefined;
  onLoadLinks: () => void;
  onLink: (logosProjectId: string) => void;
  onUnlink: (linkId: string) => void;
  onAdd: (kind: MemoryKind, text: string) => void;
  onEdit: (e: MemoryEntry, text: string) => void;
  onMute: (e: MemoryEntry) => void;
  onForget: (e: MemoryEntry) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const { onLoadLinks } = p;
  useEffect(() => onLoadLinks(), [onLoadLinks]);
  const linkedLogos = new Set((p.links?.links ?? []).flatMap((l) => l.refs.filter((r) => r.startsWith('logos:')).map((r) => r.slice(6))));
  const logosName = (id: string) => p.links?.logos.find((l) => l.id === id)?.name ?? 'a Logos project';
  // what goes from this browser with a request: only what Socria Memory does not already carry
  const told = memoryLines(p.entries, { company: p.company, untaughtOnly: true });
  const pm = p.projectMode;
  return (
    <div className="dx-tool dx-memory">
      <p className="dx-tool-lede">What SocriaUX has learnt of your taste from what you did — never a style of its own. The designer is told it as tendencies, under one rule: this brief comes first. Edit, mute or forget anything.</p>
      <section className="dx-keep-group">
        <h4>
          Memory in this project <small className="dx-muted">Socria Memory is shared by every Socria product, and yours to see and change</small>
        </h4>
        {pm ? (
          !pm.enabled ? (
            <p className="dx-muted">Memory is switched off for your account: nothing is learnt or used anywhere.</p>
          ) : (
            <>
              <select aria-label="How memory works in this project" value={pm.mode} onChange={(e) => p.onProjectMode(e.target.value as ProjectMemoryMode)}>
                {PROJECT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              {pm.paused ? <p className="dx-muted">Learning is paused for your account: what is already remembered is still used.</p> : null}
            </>
          )
        ) : (
          <p className="dx-muted">This project’s memory setting could not be read just now.</p>
        )}
        <p>
          <a href="/memory#socria-memory" target="_blank" rel="noopener">
            See and change everything Socria remembers
          </a>
        </p>
      </section>
      <section className="dx-keep-group">
        <h4>
          Linked work <small className="dx-muted">a Logos project this belongs with: memory for one is available in the other, and nowhere else</small>
        </h4>
        {p.links === undefined ? (
          <p className="dx-muted">Reading linked work…</p>
        ) : p.links === null ? (
          <p className="dx-muted">Linked work could not be read just now.</p>
        ) : (
          <>
            {linkedLogos.size ? (
              <ul>
                {(p.links?.links ?? []).map((l) => (
                  <li key={l.id} className="dx-keep-item">
                    <span>{l.refs.filter((r) => r.startsWith('logos:')).map((r) => logosName(r.slice(6))).join(', ') || l.label}</span>
                    <span className="dx-pf-acts">
                      <button type="button" className="dx-link" onClick={() => p.onUnlink(l.id)}>
                        Unlink
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {(p.links?.logos ?? []).some((l) => !linkedLogos.has(l.id)) ? (
              <select
                aria-label="Link to a Logos project"
                value=""
                onChange={(e) => {
                  if (e.target.value) p.onLink(e.target.value);
                }}
              >
                <option value="">Link to a Logos project…</option>
                {(p.links?.logos ?? [])
                  .filter((l) => !linkedLogos.has(l.id))
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            ) : !linkedLogos.size ? (
              <p className="dx-muted">You have no Logos projects to link to yet.</p>
            ) : null}
          </>
        )}
      </section>
      {MEMORY_KINDS.map((k) => {
        const list = p.entries.filter((e) => e.kind === k.id);
        return (
          <section key={k.id} className="dx-keep-group">
            <h4>
              {k.name} <small className="dx-muted">{k.note}</small>
            </h4>
            {list.length ? (
              <ul>
                {list.map((e) => (
                  <li key={e.id} className={`dx-keep-item${e.muted ? ' is-muted' : ''}`}>
                    {editing === e.id ? (
                      <form
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          const v = String(new FormData(ev.currentTarget).get('text') ?? '').trim();
                          if (v) p.onEdit(e, v);
                          setEditing(null);
                        }}
                      >
                        <input name="text" defaultValue={e.text} autoFocus aria-label="What to remember" />
                      </form>
                    ) : (
                      <span>{e.kind === 'said' ? `“${e.text}”` : e.text}</span>
                    )}
                    <small>
                      {e.from ? `from ${e.from}` : ''}
                      {e.seen > 1 ? ` · ${e.seen} times` : ''}
                      {e.muted ? ' · muted: not told to the designer, nor used by memory' : e.sync ? ` · ${SYNC_SAID[e.sync]}` : ''}
                    </small>
                    <span className="dx-pf-acts">
                      <button type="button" className="dx-link" onClick={() => setEditing(e.id)}>
                        Edit
                      </button>
                      <button type="button" className="dx-link" onClick={() => p.onMute(e)}>
                        {e.muted ? 'Unmute' : 'Mute'}
                      </button>
                      <button type="button" className="dx-link" onClick={() => p.onForget(e)}>
                        Forget
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dx-muted">Nothing yet.</p>
            )}
          </section>
        );
      })}
      <form
        className="dx-row"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const text = String(f.get('text') ?? '').trim();
          if (text) p.onAdd(String(f.get('kind')) === 'avoided' ? 'avoided' : 'said', text);
          e.currentTarget.reset();
        }}
      >
        <select name="kind" aria-label="Kind">
          <option value="said">Remember that I said</option>
          <option value="avoided">Keep this out of my work</option>
        </select>
        <input name="text" placeholder="e.g. I never want stock-photo smiles" aria-label="What to remember" />
        <button type="submit" className="dx-btn">
          Remember
        </button>
      </form>
      <details className="dx-told">
        <summary>What goes from this browser with each request ({told.length} {told.length === 1 ? 'line' : 'lines'})</summary>
        {told.length ? (
          <ul>
            {told.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        ) : (
          <p className="dx-muted">Nothing from this browser.</p>
        )}
        <p className="dx-muted">What Socria Memory holds is told from there — decided things for this project or brand honoured, your taste only offered — and each design says what it used, under “Memory used”.</p>
      </details>
    </div>
  );
}
