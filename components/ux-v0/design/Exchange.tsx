'use client';
// components/ux-v0/design/Exchange.tsx — Import, Export and Hand off, in one place beside the work.
//
// Import: files are dropped (anywhere on the workspace, or here) or chosen; each is read, made safe and shown as what
// it would become — a picture with its size and transparency, a drawing, the pages of a PDF, a font set in itself, a
// web page drawn as it would be, token changes one by one, a project bundle compared with this one, work coming back
// from a coding agent beside the artboard it came from. Nothing changes until "Bring in", and nothing is replaced
// without its own tick: replacing keeps the original as the previous version.
//
// Export: what (the selected element, chosen artboards, the project), then the format and its settings; every export
// is made here, in this browser, and downloaded.
//
// Hand off: a folder of files a coding agent (Claude Code, Codex, any other) builds the design from, and the prompt to
// start it. Palette connects to no agent: nothing leaves this computer until the person gives the folder to one.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DesignAsset, DesignFont, DesignState } from '@/lib/ux-v0/design/doc';
import { logged } from '@/lib/ux-v0/design/doc';
import type { Parse } from '@/lib/ux-v0/design/elements';
import { download, fileName } from '@/lib/ux-v0/design/export';
import { facesUsed } from '@/lib/ux-v0/design/handoff';
import type { AgentPackage } from '@/lib/ux-v0/exchange/agent';
import { AGENTS, agentOf, STACKS, type AgentId, type StackId } from '@/lib/ux-v0/exchange/agents';
import { formatSaid } from '@/lib/ux-v0/exchange/files';
import { ACTION_LABEL, analyse, applyImport, type ActionId, type Candidate } from '@/lib/ux-v0/exchange/importer';
import { EXPORTS, exportOf, IMPORT_FORMATS, type ExportGroup, type ExportId, type ExportScope } from '@/lib/ux-v0/exchange/registry';
import { compareReturned, drawPdfPages, measuredHeight, packageSubset, readFiles, runExport, runHandoff, storeBytes, type Compared } from './exchange-run';

export type ExchangeTab = 'import' | 'export' | 'handoff';

export interface ExchangeProps {
  tab: ExchangeTab;
  onTab: (t: ExchangeTab) => void;
  state: DesignState;
  /** the state as it is this moment (imports are applied to it) */
  current: () => DesignState;
  name: string;
  /** the selected artboard and element (with its box on the artboard) */
  selection: { artboard: string | null; element: { id: string; label: string; box: { x: number; y: number; w: number; h: number } } | null };
  assets: ReadonlyMap<string, string>;
  assetsNow: () => Promise<Map<string, string>>;
  /** pictures shared from the brand and the company */
  shared: readonly DesignAsset[];
  /** the brand's and the company's font files, as project fonts (data URLs in src) */
  sharedFonts: () => Promise<DesignFont[]>;
  linkedSystem: { name: string; json: unknown } | null;
  parse: Parse;
  /** files dropped on the workspace, to read here */
  dropped: { files: File[]; at: number } | null;
  onApply: (fn: (st: DesignState) => DesignState) => void;
  /** artboards made by an import, to show */
  onMade: (ids: string[]) => void;
  onOpenProject: (name: string, state: DesignState) => void;
  /** the moving exports, made by the workspace's own export (they need its frames) */
  onMotion: (kind: 'video' | 'frames', ids: string[]) => void;
}

const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const REPLACING: readonly ActionId[] = ['return-replace', 'picture-replace'];
const toB64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const MIME_OF: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };

export function ExchangePanel(p: ExchangeProps) {
  return (
    <div className="dx-tool dx-ex">
      <div className="dx-seg dx-ex-tabs" role="tablist" aria-label="Import, export or hand off">
        {(['import', 'export', 'handoff'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={p.tab === t} className={`dx-btn${p.tab === t ? ' is-on' : ''}`} onClick={() => p.onTab(t)}>
            {t === 'import' ? 'Import' : t === 'export' ? 'Export' : 'Hand off'}
          </button>
        ))}
      </div>
      <div hidden={p.tab !== 'import'}>
        <ImportPane {...p} />
      </div>
      <div hidden={p.tab !== 'export'}>
        <ExportPane {...p} />
      </div>
      <div hidden={p.tab !== 'handoff'}>
        <HandoffPane {...p} />
      </div>
      <History state={p.state} />
    </div>
  );
}

// ── import ──

type Phase = { say: string } | null;

function ImportPane(p: ExchangeProps) {
  const [cands, setCands] = useState<Candidate[]>([]);
  const [phase, setPhase] = useState<Phase>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [result, setResult] = useState<{ done: string[]; failed: string[] } | null>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [previews, setPreviews] = useState<Map<string, string>>(new Map());
  const [heights, setHeights] = useState<Map<string, number>>(new Map());
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const seen = useRef(0);

  const take = async (list: File[]) => {
    if (!list.length || phase) return;
    setResult(null);
    setPhase({ say: `Reading ${plural(list.length, 'file')}…` });
    try {
      const read = await readFiles(list);
      const msgs = [...read.skipped];
      if (read.tooMany) msgs.push(`${plural(read.tooMany, 'file')} beyond the first 40 ${read.tooMany === 1 ? 'was' : 'were'} not read: import them next.`);
      const found = await analyse(read.files, { state: p.current(), parse: p.parse });
      // what each would look like: pictures as they are, PDF pages drawn, web pages drawn as artboards
      const pics = new Map<string, string>();
      for (const c of found) if (c.assetId && c.image && !c.error) pics.set(c.assetId, `data:${MIME_OF[c.c.format] ?? 'image/png'};base64,${toB64(c.bytes)}`);
      for (const c of found) if (c.assetId && c.svg && !c.error) pics.set(c.assetId, `data:image/svg+xml;base64,${toB64(new TextEncoder().encode(c.svg.svg))}`);
      const shown = new Map<string, string>();
      const tall = new Map<string, number>();
      const all = new Map([...(await p.assetsNow()), ...pics]);
      for (const c of found) {
        if (c.error) continue;
        if (c.assetId && pics.has(c.assetId)) shown.set(c.key, pics.get(c.assetId)!);
        if (c.pdf) {
          setPhase({ say: `Drawing the pages of “${c.name}”…` });
          try {
            await drawPdfPages(c, 20, (d, of) => setPhase({ say: `Drawing page ${d} of ${of} of “${c.name}”…` }));
            const first = c.pdf.renders?.[0];
            if (first) shown.set(c.key, `data:image/png;base64,${toB64(first.png)}`);
          } catch (e) {
            c.error = `The pages of “${c.name}” could not be drawn${e instanceof Error && e.message ? ` (${e.message})` : ''}.`;
            c.action = null;
          }
        }
        if (c.web) {
          setPhase({ say: `Drawing “${c.name}”…` });
          const target = c.match?.artboard ? p.current().doc.artboards.find((a) => a.id === c.match!.artboard) : null;
          const width = target?.width ?? c.web.width ?? 1440;
          const h = await measuredHeight(c.web.html, width, p.current().doc.tokens, all);
          if (h) tall.set(c.key, h);
          const { artboardPicture } = await import('@/lib/ux-v0/design/export');
          const pic = await artboardPicture({ id: 'preview', name: 'preview', format: 'custom', width, height: h ?? 900, medium: 'web', html: c.web.html, x: 0, y: 0 }, p.current().doc.tokens, all, { type: 'image/png', maxSide: 640 }).catch(() => null);
          if (pic) shown.set(c.key, URL.createObjectURL(pic.blob));
        }
      }
      setPreviews((m) => new Map([...m, ...shown]));
      setHeights((m) => new Map([...m, ...tall]));
      setCands((prev) => [...prev, ...found]);
      setMessages(msgs);
    } catch (e) {
      setMessages([e instanceof Error ? `The files could not be read: ${e.message}` : 'The files could not be read.']);
    } finally {
      setPhase(null);
    }
  };

  // files dropped on the workspace come here
  useEffect(() => {
    if (p.dropped && p.dropped.at !== seen.current) {
      seen.current = p.dropped.at;
      void take(p.dropped.files);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.dropped]);

  const set = (key: string, fn: (c: Candidate) => Candidate) => setCands((cs) => cs.map((c) => (c.key === key ? fn(c) : c)));
  // previews drawn as files in this page are let go with the list
  const forget = () =>
    setPreviews((m) => {
      for (const u of m.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
      return new Map();
    });
  const active = cands.filter((c) => !c.error && c.action);
  const needsApproval = active.filter((c) => REPLACING.includes(c.action!) && !approved.has(c.key));
  const bring = async () => {
    if (!active.length || needsApproval.length || phase) return;
    setPhase({ say: 'Bringing it in…' });
    try {
      const base = p.current();
      const r = await applyImport(base, active, { parse: p.parse, store: storeBytes, heights });
      p.onApply(() => r.state);
      if (r.made.length) p.onMade(r.made);
      setResult({ done: r.done, failed: r.failed });
      setCands([]);
      setApproved(new Set());
      forget();
      if (r.project) p.onOpenProject(r.project.name, r.project.state);
    } catch (e) {
      setResult({ done: [], failed: [e instanceof Error ? e.message : 'The import could not be finished.'] });
    } finally {
      setPhase(null);
    }
  };

  return (
    <div className="dx-ex-pane">
      <div
        className={`dx-ex-drop${over ? ' is-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          void take(Array.from(e.dataTransfer.files));
        }}
      >
        <p>
          <b>Drop files here</b> or{' '}
          <button type="button" className="dx-link" onClick={() => input.current?.click()} disabled={!!phase}>
            choose them
          </button>
        </p>
        <small>Pictures, SVG, PDF, fonts, web pages with their CSS, design tokens, briefs, ZIPs and .palette projects — several at once.</small>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,.ttf,.otf,.woff,.woff2,.html,.htm,.css,.json,.md,.markdown,.txt,.zip,.palette"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void take(files);
          }}
        />
      </div>
      <details className="dx-ex-help">
        <summary>What each file becomes</summary>
        <dl>
          {IMPORT_FORMATS.map((f) => (
            <div key={f.group}>
              <dt>{f.group}</dt>
              <dd>
                <b>{f.formats}</b> — {f.becomes}
              </dd>
            </div>
          ))}
        </dl>
        <p className="dx-muted">Scripts never run: they are taken out of pages and drawings. Linked addresses outside the import are removed, and nothing is fetched. Figma, Sketch, Illustrator and Photoshop files are not read; export SVG, PNG or PDF from them instead.</p>
      </details>
      {phase ? (
        <p className="dx-ex-progress" role="status">
          {phase.say}
        </p>
      ) : null}
      {messages.map((m) => (
        <p key={m} className="dx-ex-err">
          {m}
        </p>
      ))}
      {cands.length ? (
        <>
          <ul className="dx-ex-list">
            {cands.map((c) => (
              <CandidateRow
                key={c.key}
                c={c}
                p={p}
                preview={previews.get(c.key) ?? null}
                approved={approved.has(c.key)}
                onApprove={(v) => setApproved((s) => (v ? new Set([...s, c.key]) : new Set([...s].filter((k) => k !== c.key))))}
                onAction={(a) => set(c.key, (x) => ({ ...x, action: a }))}
                onPick={(names) => set(c.key, (x) => (x.tokens ? { ...x, tokens: { ...x.tokens, picked: names } } : x))}
                onFont={(f) => set(c.key, (x) => (x.font ? { ...x, font: { ...x.font, ...f } } : x))}
                onRemove={() => setCands((cs) => cs.filter((x) => x.key !== c.key))}
              />
            ))}
          </ul>
          <div className="dx-ex-foot">
            <button type="button" className="dx-btn dx-primary" disabled={!active.length || needsApproval.length > 0 || !!phase} onClick={() => void bring()}>
              {active.length ? `Bring in ${plural(active.length, 'file')}` : 'Nothing to bring in'}
            </button>
            <button type="button" className="dx-btn dx-ghost" disabled={!!phase} onClick={() => (setCands([]), setMessages([]), setApproved(new Set()), forget())}>
              Clear
            </button>
            {needsApproval.length ? <small className="dx-ex-err">Tick “replace” on {plural(needsApproval.length, 'file')} first, or choose to keep {needsApproval.length === 1 ? 'it' : 'them'} beside.</small> : <small className="dx-muted">Every import is one version: undo takes it back.</small>}
          </div>
        </>
      ) : null}
      {result ? (
        <div className="dx-ex-result" role="status">
          {result.done.map((d) => (
            <p key={d}>{d}</p>
          ))}
          {result.failed.map((d) => (
            <p key={d} className="dx-ex-err">
              {d}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CandidateRow({ c, p, preview, approved, onApprove, onAction, onPick, onFont, onRemove }: { c: Candidate; p: ExchangeProps; preview: string | null; approved: boolean; onApprove: (v: boolean) => void; onAction: (a: ActionId | null) => void; onPick: (names: string[]) => void; onFont: (f: { family?: string; weight?: number; italic?: boolean }) => void; onRemove: () => void }) {
  const target = c.match?.artboard ? p.state.doc.artboards.find((a) => a.id === c.match!.artboard) ?? null : null;
  const what = c.image
    ? `${c.image.width} × ${c.image.height} px${c.image.alpha ? ', transparent' : c.image.alpha === false ? ', opaque' : ''}`
    : c.svg
      ? `${Math.round(c.svg.width)} × ${Math.round(c.svg.height)}, ${plural(c.svg.elements, 'shape')}`
      : c.pdf
        ? `${plural(c.pdf.pages, 'page')}${c.pdf.title ? ` — ${c.pdf.title}` : ''}`
        : c.web
          ? `${c.web.title ? `${c.web.title}, ` : ''}${c.web.width ? `${c.web.width} px wide` : 'fluid width'}`
          : c.bundle
            ? `${plural(c.bundle.opened.summary.artboards, 'artboard')}, ${plural(c.bundle.opened.summary.versions, 'version')}`
            : c.components
              ? plural(c.components.length, 'component')
              : '';
  return (
    <li className={`dx-ex-item${c.error ? ' is-refused' : ''}`}>
      <div className="dx-ex-item-head">
        <div className="dx-ex-thumb" aria-hidden="true">
          {preview ? <img src={preview} alt="" /> : c.font ? <FontSample c={c} /> : <span>{formatSaid(c.c.format)}</span>}
        </div>
        <div className="dx-ex-what">
          <b title={c.name}>{c.name.split('/').pop()}</b>
          <small>
            {formatSaid(c.c.format)} · {kb(c.c.bytes)}
            {what ? ` · ${what}` : ''}
          </small>
          {c.match ? <small className="dx-ex-match">Coming back: {c.match.why}.</small> : null}
          {c.usedBy ? <small className="dx-muted">Used by {c.usedBy.map((u) => u.split('/').pop()).join(', ')}.</small> : null}
        </div>
        <button type="button" className="dx-link" onClick={onRemove} aria-label={`Leave out ${c.name}`}>
          Leave out
        </button>
      </div>
      {c.error ? <p className="dx-ex-err">{c.error}</p> : null}
      {!c.error && c.actions.length ? (
        <label className="dx-field dx-ex-action">
          <span>Becomes</span>
          <select value={c.action ?? ''} onChange={(e) => onAction((e.target.value || null) as ActionId | null)}>
            {c.actions.map((a) => (
              <option key={a} value={a}>
                {ACTION_LABEL[a]}
              </option>
            ))}
            <option value="">Leave it out</option>
          </select>
        </label>
      ) : null}
      {c.font && c.action === 'font' ? (
        <div className="dx-row dx-ex-font">
          <label className="dx-field">
            <span>Family</span>
            <input value={c.font.family} maxLength={80} onChange={(e) => onFont({ family: e.target.value.replace(/["'\\{};<>]/g, '') })} />
          </label>
          <label className="dx-field">
            <span>Weight</span>
            <select value={c.font.weight} onChange={(e) => onFont({ weight: Number(e.target.value) })}>
              {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>
          <label className="dx-check">
            <input type="checkbox" checked={c.font.italic} onChange={(e) => onFont({ italic: e.target.checked })} />
            <span>Italic</span>
          </label>
          {c.font.meta?.licence || c.font.meta?.licenceUrl ? <small className="dx-muted">Licence: {(c.font.meta.licence || c.font.meta.licenceUrl).slice(0, 140)}</small> : null}
        </div>
      ) : null}
      {c.tokens && c.action === 'tokens' ? <TokenRows c={c} onPick={onPick} /> : null}
      {c.bundle ? (
        <div className="dx-ex-bundle">
          <small>
            “{c.bundle.opened.name}” · exported {c.bundle.opened.summary.exported ? new Date(c.bundle.opened.summary.exported).toLocaleString() : 'at an unknown time'} · {plural(c.bundle.opened.summary.assets, 'picture')}, {plural(c.bundle.opened.summary.fonts, 'font')}
          </small>
          {c.match ? (
            <ul>
              {c.bundle.diff.map((d) => (
                <li key={d.id} className={`is-${d.kind}`}>
                  <span>{d.name}</span> <small>{d.kind === 'new' ? 'new in the bundle' : d.kind === 'changed' ? 'changed in the bundle: comes in beside yours' : d.kind === 'same' ? 'the same' : 'only here: stays'}</small>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {c.components && c.action === 'components' ? <small className="dx-muted">{c.components.map((x) => x.name).join(', ')}</small> : null}
      {c.brief && (c.action === 'brief' || c.action === 'report') ? <pre className="dx-ex-text">{c.brief.slice(0, 4000)}</pre> : null}
      {target && (c.web || c.image) ? <Compare c={c} target={target} p={p} /> : null}
      {c.match?.asset && c.action === 'picture-replace' ? (
        <div className="dx-ex-swap">
          <figure>
            <img src={p.assets.get(c.match.asset) ?? ''} alt="" />
            <figcaption>Now</figcaption>
          </figure>
          <figure>
            <img src={preview ?? ''} alt="" />
            <figcaption>Coming in</figcaption>
          </figure>
        </div>
      ) : null}
      {c.action && REPLACING.includes(c.action) ? (
        <label className="dx-check dx-ex-approve">
          <input type="checkbox" checked={approved} onChange={(e) => onApprove(e.target.checked)} />
          <span>{c.action === 'return-replace' ? `Replace “${target?.name ?? 'the artboard'}” with it. The design as it is stays in the versions, and undo brings it back.` : 'Use it in place of the picture on every artboard but approved or locked ones. The original picture stays in the project.'}</span>
        </label>
      ) : null}
      {c.notes
        .filter((n) => /^Left out/.test(n))
        .map((n) => (
          <p key={n} className="dx-ex-warn">
            {n}
          </p>
        ))}
      {c.notes.some((n) => !/^Left out/.test(n)) && !c.error ? (
        <details className="dx-ex-notes">
          <summary>{plural(c.notes.filter((n) => !/^Left out/.test(n)).length, 'note')}</summary>
          <ul>
            {c.notes
              .filter((n) => !/^Left out/.test(n))
              .map((n) => (
                <li key={n}>{n}</li>
              ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

function FontSample({ c }: { c: Candidate }) {
  const [family, setFamily] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const fam = `pl-preview-${c.key}`;
    const face = new FontFace(fam, c.bytes.slice().buffer as ArrayBuffer);
    face
      .load()
      .then((f) => {
        if (!live) return;
        document.fonts.add(f);
        setFamily(fam);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [c.key, c.bytes]);
  if (failed) return <span className="dx-ex-err">does not load</span>;
  return <span style={{ fontFamily: family ? `'${family}', serif` : undefined, fontSize: 22 }}>{family ? 'Aa' : '…'}</span>;
}

function TokenRows({ c, onPick }: { c: Candidate; onPick: (names: string[]) => void }) {
  const t = c.tokens!;
  const rows = t.rows.filter((r) => r.kind !== 'same');
  const same = t.rows.length - rows.length;
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 14);
  const colour = (v: string | null) => (v && /^(#|rgb|hsl|oklch|lab|color\()/i.test(v.trim()) ? v : null);
  return (
    <div className="dx-ex-tokens">
      <div className="dx-row">
        <small className="dx-muted">
          {t.picked.length} of {plural(rows.length, 'change')} ticked{same ? ` · ${same} already the same` : ''}
        </small>
        <button type="button" className="dx-link" onClick={() => onPick(t.picked.length === rows.length ? [] : rows.map((r) => r.name))}>
          {t.picked.length === rows.length ? 'Untick all' : 'Tick all'}
        </button>
      </div>
      <table>
        <tbody>
          {shown.map((r) => (
            <tr key={r.name} className={`is-${r.kind}`}>
              <td>
                <input type="checkbox" aria-label={`Bring in ${r.name}`} checked={t.picked.includes(r.name)} onChange={(e) => onPick(e.target.checked ? [...t.picked, r.name] : t.picked.filter((n) => n !== r.name))} />
              </td>
              <td>
                <code>{r.name}</code>
                <small>{r.kind}</small>
              </td>
              <td>
                {colour(r.before) ? <i className="dx-ho-sw" style={{ background: r.before! }} /> : null}
                <span className="dx-muted">{r.before ?? '—'}</span>
              </td>
              <td>
                {colour(r.after) ? <i className="dx-ho-sw" style={{ background: r.after! }} /> : null}
                <span>{r.after ?? 'removed'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 14 ? (
        <button type="button" className="dx-link" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      ) : null}
    </div>
  );
}

function Compare({ c, target, p }: { c: Candidate; target: DesignState['doc']['artboards'][number]; p: ExchangeProps }) {
  const [shown, setShown] = useState<Compared | null>(null);
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<'slide' | 'diff'>('slide');
  const [at, setAt] = useState(50);
  const run = async () => {
    setWorking(true);
    setErr(null);
    try {
      setShown(await compareReturned(target, p.state.doc.tokens, await p.assetsNow(), c.web ? { html: c.web.html } : { png: c.bytes }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'They could not be compared.');
    } finally {
      setWorking(false);
    }
  };
  if (!shown)
    return (
      <div className="dx-row">
        <button type="button" className="dx-btn" disabled={working} onClick={() => void run()}>
          {working ? 'Drawing both…' : `Compare with “${target.name}”`}
        </button>
        {err ? <small className="dx-ex-err">{err}</small> : null}
      </div>
    );
  return (
    <div className="dx-ex-compare">
      <div className="dx-row">
        <b>{shown.changed < 0.002 ? 'The same as the design, to the pixel.' : `${(shown.changed * 100).toFixed(shown.changed < 0.1 ? 1 : 0)}% of the picture differs from the design.`}</b>
        <div className="dx-quals">
          <button type="button" className={`dx-qual${mode === 'slide' ? ' is-on' : ''}`} aria-pressed={mode === 'slide'} onClick={() => setMode('slide')}>
            Side by side
          </button>
          <button type="button" className={`dx-qual${mode === 'diff' ? ' is-on' : ''}`} aria-pressed={mode === 'diff'} onClick={() => setMode('diff')}>
            Differences
          </button>
        </div>
      </div>
      {mode === 'slide' ? (
        <>
          <div className="dx-ex-stack" style={{ aspectRatio: `${shown.w} / ${shown.h}` }}>
            <img src={shown.before} alt={`“${target.name}” as designed`} />
            <img src={shown.after} alt="As returned" style={{ clipPath: `inset(0 0 0 ${at}%)` }} />
            <i style={{ left: `${at}%` }} />
          </div>
          <label className="dx-field">
            <span>Design ← → returned</span>
            <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} />
          </label>
        </>
      ) : (
        <div className="dx-ex-stack" style={{ aspectRatio: `${shown.w} / ${shown.h}` }}>
          <img src={shown.before} alt="" style={{ opacity: 0.35 }} />
          <img src={shown.heat} alt="Where they differ, in red" />
        </div>
      )}
    </div>
  );
}

// ── export ──

const GROUPS: readonly ExportGroup[] = ['Pictures', 'Documents', 'For developers', 'Design system', 'Typography', 'Project'];

function ExportPane(p: ExchangeProps) {
  const boards = p.state.doc.artboards;
  const el = p.selection.element && p.selection.artboard ? p.selection : null;
  const [scope, setScope] = useState<ExportScope>(el ? 'element' : 'artboards');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [id, setId] = useState<ExportId>('png');
  const [scale, setScale] = useState(2);
  const [quality, setQuality] = useState(0.9);
  const [transparent, setTransparent] = useState(false);
  const [withTalk, setWithTalk] = useState(true);
  const [withHistory, setWithHistory] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [done, setDone] = useState<{ file: string; said: string; size: number; url: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!el && scope === 'element') setScope('artboards');
  }, [el, scope]);
  useEffect(() => () => (done ? URL.revokeObjectURL(done.url) : undefined), [done]);
  const chosen = picked ?? (p.selection.artboard && boards.some((a) => a.id === p.selection.artboard) ? [p.selection.artboard] : boards.map((a) => a.id));
  const fmt = exportOf(id);
  const fits = (f: (typeof EXPORTS)[number]) => f.scopes.includes(scope);
  useEffect(() => {
    if (!fmt.scopes.includes(scope)) setId(EXPORTS.find((f) => f.scopes.includes(scope))!.id);
  }, [scope, fmt]);
  const first = boards.find((a) => a.id === chosen[0]);
  const dims = el?.element ? { w: el.element.box.w, h: el.element.box.h } : first ? { w: first.width, h: first.height } : null;
  const go = async () => {
    if (working) return;
    setErr(null);
    setDone(null);
    if (id === 'video' || id === 'frames') {
      p.onMotion(id, chosen);
      return;
    }
    setWorking('Making it…');
    try {
      const r = await runExport({
        id,
        state: p.state,
        name: p.name,
        ids: scope === 'project' ? boards.map((a) => a.id) : chosen,
        element: scope === 'element' && el?.element ? { artboard: el.artboard!, id: el.element.id, box: el.element.box } : null,
        settings: { scale, quality, transparent },
        assets: await p.assetsNow(),
        shared: p.shared,
        sharedFonts: await p.sharedFonts(),
        linkedSystem: p.linkedSystem,
        bundle: { conversation: withTalk, history: withHistory },
        parse: p.parse,
        onProgress: (s) => setWorking(s),
      });
      download(r.blob, r.file);
      setDone({ file: r.file, said: r.said, size: r.blob.size, url: URL.createObjectURL(r.blob) });
      p.onApply((st) => logged(st, { dir: 'export', said: `${fmt.name}: ${r.file}`, files: r.files }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'It could not be made.');
    } finally {
      setWorking(null);
    }
  };
  if (!boards.length) return <p className="dx-muted">There is nothing to export yet: the design has no artboards.</p>;
  return (
    <div className="dx-ex-pane">
      <div className="dx-ex-scope" role="radiogroup" aria-label="What to export">
        {el?.element ? (
          <label className="dx-check">
            <input type="radio" name="ex-scope" checked={scope === 'element'} onChange={() => setScope('element')} />
            <span>The selected element</span>
            <small>{el.element.label}</small>
          </label>
        ) : null}
        <label className="dx-check">
          <input type="radio" name="ex-scope" checked={scope === 'artboards'} onChange={() => setScope('artboards')} />
          <span>Artboards</span>
          <small>{chosen.length === boards.length ? `all ${boards.length}` : `${chosen.length} of ${boards.length}`}</small>
        </label>
        <label className="dx-check">
          <input type="radio" name="ex-scope" checked={scope === 'project'} onChange={() => setScope('project')} />
          <span>The project</span>
          <small>tokens, design system, fonts, the whole bundle</small>
        </label>
      </div>
      {scope === 'artboards' ? (
        <details className="dx-ex-boards">
          <summary>Choose artboards</summary>
          <div className="dx-rv-boards">
            {boards.map((a) => (
              <label key={a.id} className="dx-check">
                <input type="checkbox" checked={chosen.includes(a.id)} onChange={(e) => setPicked(e.target.checked ? boards.map((b) => b.id).filter((x) => x === a.id || chosen.includes(x)) : chosen.filter((x) => x !== a.id))} />
                <span>{a.name}</span>
                <small>
                  {a.width} × {a.height}
                </small>
              </label>
            ))}
          </div>
        </details>
      ) : null}
      <div className="dx-ex-formats">
        {GROUPS.map((g) => {
          const list = EXPORTS.filter((f) => f.group === g && fits(f));
          if (!list.length) return null;
          return (
            <fieldset key={g}>
              <legend>{g}</legend>
              {list.map((f) => (
                <label key={f.id} className={`dx-ex-format${id === f.id ? ' is-on' : ''}`}>
                  <input type="radio" name="ex-format" checked={id === f.id} onChange={() => setId(f.id)} />
                  <b>{f.name}</b>
                  <small>{f.note}</small>
                </label>
              ))}
            </fieldset>
          );
        })}
      </div>
      {fmt.settings.length || id === 'bundle' ? (
        <div className="dx-ex-settings">
          {fmt.settings.includes('scale') ? (
            <label className="dx-field">
              <span>Resolution</span>
              <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
                {[1, 2, 3, 4].map((k) => (
                  <option key={k} value={k}>
                    {k}×{dims ? ` — ${Math.round(dims.w * k)} × ${Math.round(dims.h * k)} px` : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {fmt.settings.includes('quality') ? (
            <label className="dx-field">
              <span>Quality {Math.round(quality * 100)}</span>
              <input type="range" min={40} max={100} value={Math.round(quality * 100)} onChange={(e) => setQuality(Number(e.target.value) / 100)} />
            </label>
          ) : null}
          {fmt.settings.includes('transparent') ? (
            <label className="dx-check">
              <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
              <span>Transparent ground</span>
              <small>where nothing is drawn behind the design</small>
            </label>
          ) : null}
          {id === 'bundle' ? (
            <>
              <label className="dx-check">
                <input type="checkbox" checked={withHistory} onChange={(e) => setWithHistory(e.target.checked)} />
                <span>Every version</span>
                <small>{plural(p.state.versions.length, 'version')}; without them only the design as it is now</small>
              </label>
              <label className="dx-check">
                <input type="checkbox" checked={withTalk} onChange={(e) => setWithTalk(e.target.checked)} />
                <span>The conversation</span>
                <small>what was asked and answered; the brief and decisions always go</small>
              </label>
            </>
          ) : null}
        </div>
      ) : null}
      {fmt.limits ? <p className="dx-muted dx-ex-limit">{fmt.limits}</p> : null}
      {id === 'fonts' && !(p.state.fonts ?? []).length ? <p className="dx-muted dx-ex-limit">The project has no font files of its own yet{facesUsed(p.state.doc).length ? ': its faces come from the font library' : ''}. Import TTF, OTF, WOFF or WOFF2 files to add some.</p> : null}
      <div className="dx-ex-foot">
        <button type="button" className="dx-btn dx-primary" disabled={!!working || (scope === 'artboards' && !chosen.length)} onClick={() => void go()}>
          {working ?? `Export ${fmt.name}`}
        </button>
      </div>
      {err ? <p className="dx-ex-err">{err}</p> : null}
      {done ? (
        <div className="dx-ex-result" role="status">
          <p>
            <b>{done.file}</b> <small className="dx-muted">{kb(done.size)}</small>
          </p>
          <p>{done.said}</p>
          <a className="dx-link" href={done.url} download={done.file}>
            Download again
          </a>
        </div>
      ) : null}
    </div>
  );
}

// ── hand off ──

const SPEC_FILES = ['PALETTE_HANDOFF.md', 'PROMPT.md', 'CREATIVE_BRIEF.md', 'DESIGN_SYSTEM.json', 'COMPONENTS.md', 'RESPONSIVE_SPEC.md', 'INTERACTIONS.md', 'project-manifest.json', 'CLAUDE.md', 'AGENTS.md'];

function HandoffPane(p: ExchangeProps) {
  const boards = p.state.doc.artboards;
  const [agent, setAgent] = useState<AgentId>('claude-code');
  const [stack, setStack] = useState<StackId>('match');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [note, setNote] = useState('');
  const [working, setWorking] = useState<string | null>(null);
  const [made, setMade] = useState<{ pkg: AgentPackage; zip: Blob; file: string; agent: AgentId } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const chosen = picked ?? boards.map((a) => a.id);
  const a = agentOf(agent);
  const library = useMemo(() => facesUsed(p.state.doc).filter((f) => f.by === 'library').map((f) => f.name), [p.state.doc]);
  const make = async () => {
    if (working || !chosen.length) return;
    setErr(null);
    setMade(null);
    setWorking('Starting…');
    try {
      const fonts = [...(p.state.fonts ?? []), ...(await p.sharedFonts())];
      const r = await runHandoff({ agent, stack, state: p.state, name: p.name, ids: chosen, assets: await p.assetsNow(), fonts, note, parse: p.parse, onProgress: (s) => setWorking(s) });
      const file = `${fileName(p.name)}-${agent === 'generic' ? 'agent' : agent}-handoff.zip`;
      setMade({ ...r, file, agent });
      p.onApply((st) => logged(st, { dir: 'handoff', said: `Handoff package for ${a.name}: ${plural(chosen.length, 'artboard')}`, to: agent, files: r.pkg.files.length }));
    } catch (e) {
      setErr(e instanceof Error ? `The package could not be made: ${e.message}` : 'The package could not be made.');
    } finally {
      setWorking(null);
    }
  };
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
    } catch {
      if (key === 'prompt') setShowPrompt(true);
      setErr('The clipboard is not available here: select the text and copy it.');
    }
  };
  const fileOf = (path: string) => made?.pkg.files.find((f) => f.path === path) ?? null;
  const saveOne = (path: string) => {
    const f = fileOf(path);
    if (!f) return;
    download(new Blob([f.data as BlobPart], { type: path.endsWith('.json') ? 'application/json' : 'text/markdown' }), path);
  };
  const saveSome = async (prefix: string, name: string) => {
    if (!made) return;
    const z = await packageSubset(made.pkg, prefix);
    if (z) download(z, `${fileName(p.name)}-${name}.zip`);
  };
  if (!boards.length) return <p className="dx-muted">There is nothing to hand off yet: the design has no artboards.</p>;
  const stale = made && made.agent !== agent;
  return (
    <div className="dx-ex-pane">
      <p className="dx-tool-lede">A folder of files a coding agent builds this design from: what it is for, the exact colours and type, each page’s source and preview, the components, how it moves and reflows, the pictures and font files — and what must not change. Palette connects to no agent: nothing leaves this computer until you give the folder to one.</p>
      <div className="dx-ex-agents" role="radiogroup" aria-label="Which agent">
        {AGENTS.map((x) => (
          <label key={x.id} className={`dx-ex-format${agent === x.id ? ' is-on' : ''}`}>
            <input type="radio" name="ex-agent" checked={agent === x.id} onChange={() => setAgent(x.id)} />
            <b>{x.name}</b>
            <small>{x.note}</small>
          </label>
        ))}
      </div>
      <label className="dx-field">
        <span>Build it in</span>
        <select value={stack} onChange={(e) => setStack(e.target.value as StackId)}>
          {STACKS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} — {s.note}
            </option>
          ))}
        </select>
      </label>
      <details className="dx-ex-boards">
        <summary>
          Artboards: {chosen.length === boards.length ? `all ${boards.length}` : `${chosen.length} of ${boards.length}`}
        </summary>
        <div className="dx-rv-boards">
          {boards.map((b) => (
            <label key={b.id} className="dx-check">
              <input type="checkbox" checked={chosen.includes(b.id)} onChange={(e) => setPicked(e.target.checked ? boards.map((x) => x.id).filter((x) => x === b.id || chosen.includes(x)) : chosen.filter((x) => x !== b.id))} />
              <span>{b.name}</span>
              <small>
                {b.width} × {b.height}
                {b.state === 'approved' ? ' · approved' : ''}
              </small>
            </label>
          ))}
        </div>
      </details>
      <label className="dx-field dx-ex-note">
        <span>For the agent, in your words (optional)</span>
        <textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Where it goes, what exists already, what matters most…" />
      </label>
      <details className="dx-ex-help">
        <summary>What goes in the package</summary>
        <ul>
          <li>The brief, the decisions you made and what you turned down; the artboards you chose, as source pages and pictures.</li>
          <li>The project’s pictures and font files{(p.state.fonts ?? []).length ? ` (${plural((p.state.fonts ?? []).length, 'font file')})` : ''}, and the brand’s and company’s fonts the design uses.</li>
          {library.length ? <li>The library faces ({library.join(', ')}) fetched from Google Fonts to include their files — the only request made.</li> : null}
          <li>Not the conversation, comments or version history.</li>
        </ul>
      </details>
      <div className="dx-ex-foot">
        <button type="button" className="dx-btn dx-primary" disabled={!!working || !chosen.length} onClick={() => void make()}>
          {working ?? `Make the package for ${a.name}`}
        </button>
      </div>
      {err ? <p className="dx-ex-err">{err}</p> : null}
      {made && !stale ? (
        <div className="dx-ex-made">
          <div className="dx-row">
            <button type="button" className="dx-btn dx-primary" onClick={() => download(made.zip, made.file)}>
              Download the package
            </button>
            <button type="button" className="dx-btn" onClick={() => void copy('prompt', made.pkg.prompt)}>
              {copied === 'prompt' ? 'Prompt copied' : 'Copy the prompt'}
            </button>
            <small className="dx-muted">
              {plural(made.pkg.files.length, 'file')}, {kb(made.zip.size)}
            </small>
          </div>
          <Steps agent={a} command={made.pkg.command} file={made.file} copied={copied} onCopy={(t) => void copy('command', t)} />
          {showPrompt ? <textarea className="dx-ex-prompt" readOnly rows={8} value={made.pkg.prompt} onFocus={(e) => e.currentTarget.select()} /> : null}
          <details className="dx-ex-help" open>
            <summary>Each file on its own</summary>
            <ul className="dx-ex-files">
              {SPEC_FILES.filter((f) => fileOf(f)).map((f) => (
                <li key={f}>
                  <button type="button" className="dx-link" onClick={() => saveOne(f)}>
                    {f}
                  </button>
                </li>
              ))}
              {made.pkg.files.some((f) => f.path.startsWith('ASSETS/')) ? (
                <li>
                  <button type="button" className="dx-link" onClick={() => void saveSome('ASSETS/', 'assets')}>
                    ASSETS/ (ZIP)
                  </button>
                </li>
              ) : null}
              {made.pkg.files.some((f) => f.path.startsWith('PREVIEWS/')) ? (
                <li>
                  <button type="button" className="dx-link" onClick={() => void saveSome('PREVIEWS/', 'previews')}>
                    PREVIEWS/ (ZIP)
                  </button>
                </li>
              ) : null}
              {made.pkg.files.some((f) => f.path.startsWith('FONTS/')) ? (
                <li>
                  <button type="button" className="dx-link" onClick={() => void saveSome('FONTS/', 'fonts')}>
                    FONTS/ (ZIP)
                  </button>
                </li>
              ) : null}
            </ul>
          </details>
        </div>
      ) : null}
    </div>
  );
}

function Steps({ agent, command, file, copied, onCopy }: { agent: ReturnType<typeof agentOf>; command: string | null; file: string; copied: string | null; onCopy: (t: string) => void }) {
  const folder = file.replace(/\.zip$/, '');
  const items: ReactNode[] = [<>Unzip {file} where you work (the folder is {folder}).</>];
  if (command)
    items.push(
      <>
        In a terminal in that folder, start {agent.name}:{' '}
        <span className="dx-ex-cmd">
          <code>{command}</code>
          <button type="button" className="dx-link" onClick={() => onCopy(command)}>
            {copied === 'command' ? 'Copied' : 'Copy'}
          </button>
        </span>
        {agent.startFile ? ` It also reads ${agent.startFile} by itself.` : ''}
        {agent.docs ? (
          <>
            {' '}
            <a className="dx-link" href={agent.docs} target="_blank" rel="noreferrer noopener">
              Installing {agent.name}
            </a>
          </>
        ) : null}
      </>
    );
  else items.push(<>Give the folder to the agent and paste the prompt (Copy the prompt, above).</>);
  items.push(<>It writes PALETTE_RETURN.md and puts screenshots in returned/. Zip what it built (or just those files) and drop it here: Import compares each page with its artboard before anything changes.</>);
  return (
    <ol className="dx-ex-steps">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ol>
  );
}

// ── history ──

function History({ state }: { state: DesignState }) {
  const list = [...(state.exchange ?? [])].reverse();
  if (!list.length) return null;
  const word = { import: 'Imported', export: 'Exported', handoff: 'Handed off', return: 'Came back' } as const;
  return (
    <details className="dx-ex-history">
      <summary>History · {list.length}</summary>
      <ul>
        {list.slice(0, 20).map((e) => (
          <li key={`${e.at}-${e.said}`}>
            <small>{new Date(e.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small>
            <span>
              <b>{word[e.dir]}</b> {e.said}
              {e.files ? <small className="dx-muted"> · {plural(e.files, 'file')}</small> : null}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
