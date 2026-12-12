'use client';

// The Memory page's first part: Socria Memory, the one memory every Socria
// product shares (lib/memory), shown whole and changed here for real.
//
// Everything on it is read from and written to /api/memory/v1 — the same rows
// retrieval reads. Nothing is described that the API did not return: a memory
// says where it came from because the service said so (sourceSaid), where it
// may be used because the policy computed it (usableIn), and a switch shows
// what the stored settings hold, not what was last clicked.
//
//   Tell Socria      plain words, performed by the command service ("forget
//                    that I prefer serif", "don't remember this")
//   What it holds    search, filter, correct, confirm, delete — each delete
//                    removes what was derived from it (versions, embeddings,
//                    caches) on the server, not only the row
//   Switches         memory on or off, learning paused, each product's use and
//                    learning, what one product may use of another's, each
//                    category, sensitive memory, per-project modes
//   Organisation     the active organisation's memory: members see what is
//                    approved and their own contributions; admins review
//   Linked work      the projects joined across products
//   Take it away     export everything as JSON; delete everything
//
// No browser dialogs: a destructive action asks inline, in words.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './memory-center.css';

type Switch = { learn: boolean; use: boolean };
interface Settings {
  enabled: boolean;
  paused: boolean;
  products: Record<string, Switch>;
  sharing: Record<string, boolean>;
  categories: Record<string, boolean>;
  sensitive: boolean;
  projects: Record<string, string>;
}
interface Item {
  id: string;
  label: string;
  content: string;
  category: string;
  scope: { kind: string; ref?: string };
  stage: string;
  sourceProduct: string;
  explicitness: string;
  sensitivity: string;
  usableIn: string[];
  source: string;
  review: boolean;
  conversationOnly: boolean;
  approval: string;
  attributes: { protected?: boolean; reason?: string };
  updatedAt: number;
  mine?: boolean;
}
interface Link {
  id: string;
  label: string;
  refs: string[];
}

const PRODUCTS: { id: string; name: string; what: string }[] = [
  { id: 'logos', name: 'Logos', what: 'how you think, study and explain' },
  { id: 'palette', name: 'Palette', what: 'your creative choices and project decisions' },
  { id: 'stratus', name: 'Stratus', what: 'how you work on your computer (folders, naming, steps) — never what is on screen' },
];
const CATEGORIES: { id: string; name: string }[] = [
  { id: 'personal', name: 'Personal' },
  { id: 'cognitive', name: 'How you think and learn' },
  { id: 'creative', name: 'Creative taste' },
  { id: 'professional', name: 'Professional' },
  { id: 'operational', name: 'How you work' },
  { id: 'organizational', name: 'Organisation' },
  { id: 'project', name: 'Projects' },
];
const STAGE_SAID: Record<string, string> = {
  observation: 'Seen once',
  hypothesis: 'A first reading',
  developing: 'Developing',
  established: 'Established',
  explicit: 'You said so',
};
const MODE_SAID: Record<string, string> = {
  'no-history': 'only its own memory',
  'no-extract': 'uses memory, learns nothing',
  'no-retrieve': 'learns, uses nothing',
  off: 'no memory',
};
const productName = (p: string) => PRODUCTS.find((x) => x.id === p)?.name ?? (p === 'account' ? 'your account' : p === 'import' ? 'an import' : p);

async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<{ status: number; data: T | null }> {
  try {
    const res = await fetch(path, {
      method,
      cache: 'no-store',
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    return { status: res.status, data: (await res.json().catch(() => null)) as T | null };
  } catch {
    return { status: 0, data: null };
  }
}

export function MemoryCenter() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [settingsState, setSettingsState] = useState<'loading' | 'ok' | 'unavailable'>('loading');
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [listState, setListState] = useState<'loading' | 'ok' | 'unavailable'>('loading');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({ category: '', product: '', scope: '', stage: '' });
  const [limit, setLimit] = useState(30);
  const [said, setSaid] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; label: string; content: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [org, setOrg] = useState<{ org: string | null; admin: boolean; items: Item[] } | null>(null);
  const [links, setLinks] = useState<Link[]>([]);
  const [logosNames, setLogosNames] = useState<Record<string, string>>({});
  const [clearStep, setClearStep] = useState(0);
  const listSeq = useRef(0);

  const tell = (...lines: string[]) => setSaid(lines.filter(Boolean));

  const loadSettings = useCallback(async () => {
    const r = await api<{ settings?: Settings }>('GET', '/api/memory/v1/settings');
    if (r.status === 200 && r.data?.settings) {
      setSettings(r.data.settings);
      setSettingsState('ok');
    } else setSettingsState('unavailable');
  }, []);

  const loadList = useCallback(async () => {
    const seq = ++listSeq.current;
    const p = new URLSearchParams({ limit: String(limit) });
    if (q.trim()) p.set('q', q.trim());
    for (const [k, v] of Object.entries(filters)) if (v) p.set(k, v);
    const r = await api<{ ok?: boolean; items?: Item[]; total?: number }>('GET', `/api/memory/v1/memories?${p}`);
    if (seq !== listSeq.current) return;
    if (r.status === 200 && r.data?.ok) {
      setItems(r.data.items ?? []);
      setTotal(r.data.total ?? 0);
      setListState('ok');
    } else setListState('unavailable');
  }, [filters, limit, q]);

  const loadOrg = useCallback(async () => {
    const r = await api<{ ok?: boolean; org?: string | null; admin?: boolean; items?: Item[] }>('GET', '/api/memory/v1/org');
    if (r.status === 200 && r.data) setOrg({ org: r.data.org ?? null, admin: !!r.data.admin, items: r.data.items ?? [] });
  }, []);

  const loadLinks = useCallback(async () => {
    const [l, p] = await Promise.all([api<{ links?: Link[] }>('GET', '/api/memory/v1/links'), api<{ projects?: { id: string; name: string }[] }>('GET', '/api/projects')]);
    if (l.status === 200) setLinks(l.data?.links ?? []);
    if (p.status === 200) setLogosNames(Object.fromEntries((p.data?.projects ?? []).map((x) => [x.id, x.name])));
  }, []);

  useEffect(() => {
    void loadSettings();
    void loadOrg();
    void loadLinks();
  }, [loadSettings, loadOrg, loadLinks]);

  // the list follows the search as it is typed, a moment after the last key
  useEffect(() => {
    const t = window.setTimeout(() => void loadList(), q ? 280 : 0);
    return () => window.clearTimeout(t);
  }, [loadList, q]);

  const refName = useCallback(
    (ref: string | undefined): string => {
      if (!ref) return 'one place';
      const [product, id] = ref.includes(':') ? [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)] : ['', ref];
      if (product === 'logos') return logosNames[id] ? `the Logos project “${logosNames[id]}”` : 'a Logos project';
      if (product === 'palette') return 'a Palette project';
      if (product === 'stratus') return 'a Stratus workspace';
      if (/^co_/.test(ref)) return 'one brand';
      return 'one piece of work';
    },
    [logosNames]
  );

  const whereSaid = (it: Item): string => {
    switch (it.scope.kind) {
      case 'personal':
        return it.usableIn.length ? `Used in ${it.usableIn.map(productName).join(', ')}` : 'Not used anywhere under your current switches';
      case 'project':
        return `Only in ${refName(it.scope.ref)}${links.some((l) => l.refs.includes(it.scope.ref ?? '')) ? ' and the work linked to it' : ''}`;
      case 'brand':
        return `Only for ${refName(it.scope.ref)}`;
      case 'org':
        return 'Your organisation';
      case 'session':
        return 'Only in the conversation it came from';
      default:
        return '';
    }
  };

  // ── changes ───────────────────────────────────────────────────────

  const patchSettings = async (patch: Record<string, unknown>, done: string) => {
    setBusy(true);
    const r = await api<{ ok?: boolean; settings?: Settings; said?: string }>('PATCH', '/api/memory/v1/settings', patch);
    setBusy(false);
    if (r.status === 200 && r.data?.ok && r.data.settings) {
      setSettings(r.data.settings);
      tell(done);
      void loadList();
    } else tell('That setting could not be saved just now. Nothing changed.');
  };

  const command = async (message: string) => {
    setBusy(true);
    const r = await api<{ handled?: boolean; outcomes?: { done: boolean; said: string }[] }>('POST', '/api/memory/v1/command', { product: 'account', message });
    setBusy(false);
    if (r.status !== 200 || !r.data) return tell('Memory could not be reached just now. Nothing changed.');
    // only what the service says it did is said back; words that were not an instruction change nothing
    if (!r.data.handled) tell('Nothing changed: that was not a memory instruction. Start with “Remember …”, “Forget …”, “I no longer like …”, “Pause memory” or “What do you remember about …?”.');
    else tell(...(r.data.outcomes ?? []).map((o) => o.said));
    void loadList();
    void loadSettings();
  };

  const correct = async (id: string, patch: Record<string, unknown>, done: string, owner?: 'org') => {
    setBusy(true);
    const r = await api<{ ok?: boolean; said?: string }>('PATCH', owner ? `/api/memory/v1/org/${encodeURIComponent(id)}` : `/api/memory/v1/memories/${encodeURIComponent(id)}`, patch);
    setBusy(false);
    tell(r.data?.said ?? (r.status === 200 ? done : 'That change could not be saved. Nothing changed.'));
    setEditing(null);
    void (owner ? loadOrg() : loadList());
  };

  const forget = async (id: string, owner?: 'org') => {
    setBusy(true);
    const r = await api<{ ok?: boolean; said?: string }>('DELETE', owner ? `/api/memory/v1/org/${encodeURIComponent(id)}` : `/api/memory/v1/memories/${encodeURIComponent(id)}`);
    setBusy(false);
    setAsking(null);
    tell(r.data?.said ?? (r.status === 200 ? 'Deleted.' : 'It could not be deleted just now. Nothing changed.'));
    void (owner ? loadOrg() : loadList());
  };

  const orgAdd = async (text: string, protectedRule: boolean) => {
    setBusy(true);
    const r = await api<{ ok?: boolean; said?: string }>('POST', '/api/memory/v1/org', { text, ...(protectedRule ? { protected: true } : {}) });
    setBusy(false);
    tell(r.data?.said ?? 'That could not be added just now.');
    void loadOrg();
  };

  const unlink = async (id: string) => {
    const r = await api<{ ok?: boolean }>('DELETE', `/api/memory/v1/links?id=${encodeURIComponent(id)}`);
    tell(r.data?.ok ? 'Unlinked: memory from one no longer reaches the other.' : 'The link could not be removed just now.');
    void loadLinks();
  };

  const clearAll = async () => {
    setBusy(true);
    const r = await api<{ ok?: boolean; failed?: string[] }>('DELETE', '/api/account/memory');
    setBusy(false);
    setClearStep(0);
    tell(
      r.status === 200
        ? 'Everything Socria remembered about you is deleted, with what was derived from it. Your conversations, projects and settings are kept.'
        : 'Not everything could be deleted just now. Try again; what was deleted stays deleted.'
    );
    void loadList();
  };

  const projectModes = useMemo(() => Object.entries(settings?.projects ?? {}), [settings]);
  const pending = org?.items.filter((i) => i.approval === 'pending') ?? [];

  return (
    <section id="socria-memory" className="mc-root lg-tokens" aria-labelledby="mc-h">
      <span className="mc-kicker">Socria Memory</span>
      <h2 id="mc-h">One memory, every Socria product</h2>
      <p className="mc-deck">
        What Logos, Palette and Stratus remember about you and your work lives in one place, and it is yours: see all of it, correct it, delete it,
        or switch it off. Memory is context for Socria, never instructions to it — and nothing remembered is ever permission to act.
      </p>

      {said.length ? (
        <div className="mc-said" role="status">
          {said.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      ) : null}

      <form
        className="mc-tell"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const message = String(f.get('message') ?? '').trim();
          if (message) void command(message);
          e.currentTarget.reset();
        }}
      >
        <label htmlFor="mc-tell-in">Tell Socria, in your words</label>
        <div className="mc-row">
          <input id="mc-tell-in" name="message" placeholder="e.g. Remember that I prefer short explanations · Forget that I like serif type" autoComplete="off" />
          <button type="submit" disabled={busy}>
            Do it
          </button>
        </div>
      </form>

      {/* ── what it holds ── */}
      <div className="mc-sec">
        <h3>
          What Socria remembers <span className="n">{listState === 'ok' ? total : ''}</span>
        </h3>
        <div className="mc-filters">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your memory" aria-label="Search your memory" />
          <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} aria-label="Category">
            <option value="">Every kind</option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select value={filters.product} onChange={(e) => setFilters({ ...filters, product: e.target.value })} aria-label="Where it came from">
            <option value="">From anywhere</option>
            {PRODUCTS.map((p) => (
              <option key={p.id} value={p.id}>
                From {p.name}
              </option>
            ))}
            <option value="account">Added by you here</option>
          </select>
          <select value={filters.scope} onChange={(e) => setFilters({ ...filters, scope: e.target.value })} aria-label="Where it applies">
            <option value="">Applies anywhere</option>
            <option value="personal">Everywhere you work</option>
            <option value="project">One project</option>
            <option value="brand">One brand</option>
            <option value="session">One conversation</option>
          </select>
          <select value={filters.stage} onChange={(e) => setFilters({ ...filters, stage: e.target.value })} aria-label="How sure">
            <option value="">However sure</option>
            {Object.entries(STAGE_SAID).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        {listState === 'unavailable' ? (
          <p className="mc-err">Memory could not be read just now, so nothing is shown. Nothing is being used from it either until it can be.</p>
        ) : listState === 'loading' ? (
          <p className="mc-note">Reading your memory…</p>
        ) : !items.length ? (
          <p className="mc-note">{q || Object.values(filters).some(Boolean) ? 'Nothing matches.' : 'Socria remembers nothing about you yet.'}</p>
        ) : (
          <ul className="mc-list">
            {items.map((it) => (
              <li key={it.id} className={`mc-item${it.review ? ' is-review' : ''}`}>
                {editing?.id === it.id ? (
                  <form
                    className="mc-edit"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void correct(it.id, { label: editing.label, content: editing.content }, 'Corrected.');
                    }}
                  >
                    <input value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} aria-label="In short" />
                    <textarea value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} rows={2} aria-label="In full" />
                    <div className="mc-acts">
                      <button type="submit" disabled={busy}>
                        Save
                      </button>
                      <button type="button" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="mc-text">
                      {it.label}
                      {it.content && it.content.toLowerCase() !== `${it.label.toLowerCase()}.` && it.content.toLowerCase() !== it.label.toLowerCase() ? <span className="mc-content"> — {it.content}</span> : null}
                    </p>
                    {it.attributes?.reason ? <p className="mc-why">Because: {it.attributes.reason}</p> : null}
                    <div className="mc-meta">
                      <span>{it.source}</span>
                      <span className={`mc-stage s-${it.stage}`}>{STAGE_SAID[it.stage] ?? it.stage}</span>
                      <span>{whereSaid(it)}</span>
                      {it.sensitivity === 'sensitive' ? <span className="mc-sensitive">Sensitive — kept because you asked</span> : null}
                      {it.conversationOnly ? <span>Private to its conversation</span> : null}
                      {it.review ? <span className="mc-flag">Something later went against what you said — is it still right?</span> : null}
                    </div>
                    <div className="mc-acts">
                      {it.explicitness !== 'explicit' && it.explicitness !== 'confirmed' ? (
                        <button type="button" disabled={busy} onClick={() => void correct(it.id, { confirm: true }, 'Confirmed: Socria will treat this as what you said.')}>
                          That’s right
                        </button>
                      ) : null}
                      <button type="button" disabled={busy} onClick={() => setEditing({ id: it.id, label: it.label, content: it.content })}>
                        Correct
                      </button>
                      {asking === it.id ? (
                        <>
                          <button type="button" className="del" disabled={busy} onClick={() => void forget(it.id)}>
                            Yes, delete it
                          </button>
                          <button type="button" onClick={() => setAsking(null)}>
                            Keep it
                          </button>
                        </>
                      ) : (
                        <button type="button" className="del" disabled={busy} onClick={() => setAsking(it.id)}>
                          Delete
                        </button>
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {listState === 'ok' && items.length < total ? (
          <button type="button" className="mc-more" onClick={() => setLimit((l) => Math.min(200, l + 30))}>
            Show more ({total - items.length} more)
          </button>
        ) : null}
      </div>

      {/* ── switches ── */}
      <div className="mc-sec">
        <h3>How memory works for you</h3>
        {settingsState === 'unavailable' ? (
          <p className="mc-err">Your memory settings could not be read just now. While they cannot be, no product uses memory.</p>
        ) : !settings ? (
          <p className="mc-note">Reading your settings…</p>
        ) : (
          <>
            <div className="mc-switches">
              <label className="mc-switch">
                <input type="checkbox" checked={settings.enabled} disabled={busy} onChange={(e) => void patchSettings({ enabled: e.target.checked }, e.target.checked ? 'Memory is on.' : 'Memory is off: no Socria product learns or uses anything about you. What is kept stays until you delete it.')} />
                <span>
                  <b>Memory</b> — {settings.enabled ? 'on' : 'off everywhere'}
                </span>
              </label>
              <label className="mc-switch">
                <input type="checkbox" checked={settings.paused} disabled={busy || !settings.enabled} onChange={(e) => void patchSettings({ paused: e.target.checked }, e.target.checked ? 'Learning is paused everywhere. What is already remembered is still used.' : 'Learning resumed.')} />
                <span>
                  <b>Pause learning</b> — keep using what is remembered, learn nothing new
                </span>
              </label>
              <label className="mc-switch">
                <input type="checkbox" checked={settings.sensitive} disabled={busy || !settings.enabled} onChange={(e) => void patchSettings({ sensitive: e.target.checked }, e.target.checked ? 'Sensitive things are kept only when you ask Socria to keep them, and only in the product you asked in.' : 'Sensitive memory is off.')} />
                <span>
                  <b>Sensitive memory</b> — health, beliefs and the like, only when you explicitly ask
                </span>
              </label>
            </div>

            <h4>Each product</h4>
            <table className="mc-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Uses memory</th>
                  <th scope="col">Learns</th>
                </tr>
              </thead>
              <tbody>
                {PRODUCTS.map((p) => {
                  const sw = settings.products[p.id] ?? { learn: true, use: true };
                  return (
                    <tr key={p.id}>
                      <th scope="row">
                        {p.name}
                        <small>{p.what}</small>
                      </th>
                      <td>
                        <input type="checkbox" aria-label={`${p.name} uses memory`} checked={sw.use} disabled={busy || !settings.enabled} onChange={(e) => void patchSettings({ products: { [p.id]: { use: e.target.checked } } }, `${p.name} ${e.target.checked ? 'uses' : 'no longer uses'} memory.`)} />
                      </td>
                      <td>
                        <input type="checkbox" aria-label={`${p.name} learns`} checked={sw.learn} disabled={busy || !settings.enabled} onChange={(e) => void patchSettings({ products: { [p.id]: { learn: e.target.checked } } }, `${p.name} ${e.target.checked ? 'learns' : 'no longer learns'} from your work.`)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <h4>Between products</h4>
            <p className="mc-note">What one product learned, used by another. Memories you add here yourself are available to all of them.</p>
            <table className="mc-table">
              <thead>
                <tr>
                  <th scope="col">Learned in</th>
                  {PRODUCTS.map((to) => (
                    <th key={to.id} scope="col">
                      Used in {to.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PRODUCTS.map((from) => (
                  <tr key={from.id}>
                    <th scope="row">{from.name}</th>
                    {PRODUCTS.map((to) =>
                      to.id === from.id ? (
                        <td key={to.id} className="mc-self">
                          —
                        </td>
                      ) : (
                        <td key={to.id}>
                          <input
                            type="checkbox"
                            aria-label={`${to.name} may use what ${from.name} learned`}
                            checked={settings.sharing[`${from.id}->${to.id}`] !== false}
                            disabled={busy || !settings.enabled}
                            onChange={(e) => void patchSettings({ sharing: { [`${from.id}->${to.id}`]: e.target.checked } }, `${to.name} ${e.target.checked ? 'may use' : 'no longer uses'} what ${from.name} learned.`)}
                          />
                        </td>
                      )
                    )}
                  </tr>
                ))}
              </tbody>
            </table>

            <h4>Kinds of memory</h4>
            <div className="mc-chips">
              {CATEGORIES.map((c) => {
                const on = settings.categories[c.id] !== false;
                return (
                  <label key={c.id} className={`mc-chip${on ? ' is-on' : ''}`}>
                    <input type="checkbox" checked={on} disabled={busy || !settings.enabled} onChange={(e) => void patchSettings({ categories: { [c.id]: e.target.checked } }, `${c.name}: ${e.target.checked ? 'learned and used' : 'neither learned nor used'}.`)} />
                    {c.name}
                  </label>
                );
              })}
            </div>

            {projectModes.length ? (
              <>
                <h4>Projects with their own setting</h4>
                <ul className="mc-modes">
                  {projectModes.map(([ref, mode]) => (
                    <li key={ref}>
                      {refName(ref)} — {MODE_SAID[mode] ?? mode}
                      <button type="button" disabled={busy} onClick={() => void patchSettings({ projects: { [ref]: 'on' } }, 'That project uses and learns from memory like everywhere else again.')}>
                        Back to normal
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </>
        )}
      </div>

      {/* ── organisation ── */}
      {org?.org ? (
        <div className="mc-sec">
          <h3>
            Your organisation’s memory <span className="n">{org.items.length}</span>
          </h3>
          <p className="mc-note">
            Shared standards for everyone in your organisation, kept apart from your own memory. {org.admin ? 'As an admin you approve what members add, and can protect a rule so it holds even when a request differs.' : 'What you add waits for an admin to approve it. Protected rules are the organisation’s; you cannot change them.'}
          </p>
          {org.admin && pending.length ? <p className="mc-flag">{pending.length} waiting for your approval</p> : null}
          <ul className="mc-list">
            {org.items.map((it) => (
              <li key={it.id} className="mc-item">
                <p className="mc-text">
                  {it.label}
                  {it.attributes?.protected ? <span className="mc-prot"> · protected</span> : null}
                </p>
                <div className="mc-meta">
                  <span>{it.approval === 'pending' ? (it.mine ? 'Your contribution, waiting for an admin' : 'Waiting for approval') : it.approval === 'rejected' ? 'Not approved' : 'In use'}</span>
                  <span>{whereSaid(it)}</span>
                </div>
                <div className="mc-acts">
                  {org.admin && it.approval === 'pending' ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void correct(it.id, { verdict: 'approve' }, 'Approved for the organisation.', 'org')}>
                        Approve
                      </button>
                      <button type="button" disabled={busy} onClick={() => void correct(it.id, { verdict: 'reject' }, 'Not approved.', 'org')}>
                        Decline
                      </button>
                    </>
                  ) : null}
                  {org.admin ? (
                    <button type="button" disabled={busy} onClick={() => void correct(it.id, { protected: !it.attributes?.protected }, it.attributes?.protected ? 'No longer protected.' : 'Protected.', 'org')}>
                      {it.attributes?.protected ? 'Unprotect' : 'Protect'}
                    </button>
                  ) : null}
                  {org.admin || (it.mine && it.approval === 'pending') ? (
                    asking === it.id ? (
                      <>
                        <button type="button" className="del" disabled={busy} onClick={() => void forget(it.id, 'org')}>
                          Yes, delete it
                        </button>
                        <button type="button" onClick={() => setAsking(null)}>
                          Keep it
                        </button>
                      </>
                    ) : (
                      <button type="button" className="del" disabled={busy} onClick={() => setAsking(it.id)}>
                        {it.mine && !org.admin ? 'Withdraw' : 'Delete'}
                      </button>
                    )
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <form
            className="mc-tell"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const text = String(f.get('text') ?? '').trim();
              if (text) void orgAdd(text, f.get('protected') === 'on');
              e.currentTarget.reset();
            }}
          >
            <label htmlFor="mc-org-in">Add a standard for the organisation</label>
            <div className="mc-row">
              <input id="mc-org-in" name="text" placeholder="e.g. Client decks always use the approved type scale" autoComplete="off" />
              <button type="submit" disabled={busy}>
                {org.admin ? 'Add' : 'Propose'}
              </button>
            </div>
            {org.admin ? (
              <label className="mc-switch">
                <input type="checkbox" name="protected" /> <span>Protected — members cannot override it</span>
              </label>
            ) : null}
          </form>
        </div>
      ) : null}

      {/* ── linked work ── */}
      {links.length ? (
        <div className="mc-sec">
          <h3>
            Linked work <span className="n">{links.length}</span>
          </h3>
          <p className="mc-note">Pieces of one work in different products. A memory for one of them reaches the others — and nowhere else.</p>
          <ul className="mc-list">
            {links.map((l) => (
              <li key={l.id} className="mc-item">
                <p className="mc-text">{l.label || 'Linked work'}</p>
                <div className="mc-meta">{l.refs.map((r) => <span key={r}>{refName(r)}</span>)}</div>
                <div className="mc-acts">
                  <button type="button" onClick={() => void unlink(l.id)}>
                    Unlink
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* ── take it away ── */}
      <div className="mc-sec">
        <h3>Take it with you, or delete it</h3>
        <div className="mc-acts">
          <a className="mc-btn" href="/api/memory/v1/export" download>
            Export all memory (JSON)
          </a>
          {clearStep === 0 ? (
            <button type="button" className="del" disabled={busy} onClick={() => setClearStep(1)}>
              Delete everything Socria remembers
            </button>
          ) : (
            <>
              <span className="mc-warn">Every memory in every product, with what was derived from it. Your conversations and projects stay.</span>
              <button type="button" className="del" disabled={busy} onClick={() => void clearAll()}>
                Yes, delete all of it
              </button>
              <button type="button" onClick={() => setClearStep(0)}>
                Keep it
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
