'use client';
// components/ux-v0/design/Preflight.tsx — every artboard checked before it leaves (lib/ux-v0/design/preflight.ts).
//
// One button checks the whole project as drawn; what comes back is grouped by artboard, the serious first, each with
// what it means and what would fix it. "Show" selects the element on the canvas; "Ask the designer" sends that one
// item as a request about that element; nothing is changed by the check itself.

import { KIND_LABEL, preflightSummary, type PreflightItem } from '@/lib/ux-v0/design/preflight';

const SEV: Record<PreflightItem['severity'], string> = { error: 'Will come out wrong', warning: 'Check it', note: 'Worth knowing' };

export function PreflightPanel(p: {
  items: PreflightItem[] | null;
  running: string | null;
  at: number | null;
  names: Record<string, string>;
  busy: boolean;
  onRun: () => void;
  onShow: (artboard: string, element: string | null) => void;
  onFix: (item: PreflightItem) => void;
}) {
  const sum = p.items ? preflightSummary(p.items) : null;
  const by = new Map<string, PreflightItem[]>();
  for (const it of p.items ?? []) by.set(it.artboard, [...(by.get(it.artboard) ?? []), it]);
  return (
    <div className="dx-tool dx-preflight">
      <p className="dx-tool-lede">Every artboard drawn and measured: typefaces, overlaps, pictures, accessibility, what a platform or a print sheet does to it, its brand, and its export. Nothing is changed by checking.</p>
      <button type="button" className="dx-btn dx-primary" onClick={p.onRun} disabled={!!p.running || p.busy}>
        {p.running ?? (p.items ? 'Check again' : 'Check everything')}
      </button>
      {sum ? (
        <p className={`dx-pf-sum${sum.clean ? ' is-clean' : ''}`} role="status">
          {sum.clean ? 'Nothing will come out wrong.' : `${sum.errors} to fix, ${sum.warnings} to check`}
          {sum.notes ? ` · ${sum.notes} worth knowing` : ''}
          {p.at ? <small> — checked {new Date(p.at).toLocaleTimeString()}</small> : null}
        </p>
      ) : null}
      {[...by.entries()].map(([ab, list]) => (
        <section key={ab} className="dx-pf-board">
          <h4>{p.names[ab] ?? 'An artboard'}</h4>
          <ul>
            {list.map((it, i) => (
              <li key={i} className={`dx-pf-item is-${it.severity}`}>
                <span className="dx-pf-tag">
                  {KIND_LABEL[it.kind]} · {SEV[it.severity]}
                </span>
                <span className="dx-pf-text">{it.text}</span>
                {it.fix ? <span className="dx-pf-fix">{it.fix}</span> : null}
                <span className="dx-pf-acts">
                  <button type="button" className="dx-link" onClick={() => p.onShow(it.artboard, it.element)}>
                    Show
                  </button>
                  <button type="button" className="dx-link" onClick={() => p.onFix(it)} disabled={p.busy}>
                    Ask the designer
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
