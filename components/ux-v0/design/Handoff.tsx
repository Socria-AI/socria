'use client';
// components/ux-v0/design/Handoff.tsx — the design handed to developers, from the drawer (lib/ux-v0/design/handoff.ts).
//
// What the package holds is shown before it is made, read from the design itself: its tokens by type (with their
// colours), the parts it repeats as components (each one's markup, CSS and React component can be copied on its own),
// and the artboards that become pages and specs. The package itself is one ZIP: tokens (CSS, W3C design tokens, a
// Tailwind theme), a page and its styles per artboard, a spec of every element (with where the canvas measured it),
// the components, the pictures and the faces with their licences. Nothing in it is invented.

import { useMemo, useState } from 'react';
import { componentsOf, tokensOf, type HandoffComponent, type HandoffTokenType } from '@/lib/ux-v0/design/handoff';
import type { DesignDoc } from '@/lib/ux-v0/design/doc';
import type { Parse } from '@/lib/ux-v0/design/elements';

const TYPE_NAME: Record<HandoffTokenType, string> = { color: 'Colours', dimension: 'Sizes', fontFamily: 'Typefaces', fontWeight: 'Weights', number: 'Numbers', other: 'Other' };

export function HandoffPanel(p: { doc: DesignDoc; parse: Parse; selected: string | null; working: string | null; onDownload: (ids: string[]) => void }) {
  const tokens = useMemo(() => tokensOf(p.doc.tokens), [p.doc.tokens]);
  const comps = useMemo(() => {
    try {
      return componentsOf(p.doc, p.parse);
    } catch {
      return [];
    }
  }, [p.doc, p.parse]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const chosen = picked ?? p.doc.artboards.map((a) => a.id);
  const byType = useMemo(() => {
    const m = new Map<HandoffTokenType, typeof tokens>();
    for (const t of tokens) m.set(t.type, [...(m.get(t.type) ?? []), t]);
    return [...m.entries()];
  }, [tokens]);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
    } catch {
      setOpen(key.split(':')[0]);
    }
  };
  return (
    <div className="dx-tool dx-handoff">
      <p className="dx-tool-lede">Everything a developer needs to build this design, read from the design itself: its tokens, each artboard as a page with its styles, a spec of every element, the parts it repeats as components, the pictures and the faces with their licences.</p>
      <section>
        <h4>Tokens {tokens.length ? <small className="dx-muted">{tokens.length}</small> : null}</h4>
        {tokens.length ? (
          <div className="dx-ho-tokens">
            {byType.map(([type, list]) => (
              <div key={type}>
                <b>{TYPE_NAME[type]}</b>
                <ul>
                  {list.slice(0, 10).map((t) => (
                    <li key={t.name}>
                      {type === 'color' ? <i className="dx-ho-sw" style={{ background: t.value }} /> : null}
                      <code>{t.name}</code> <span className="dx-muted">{t.value.length > 34 ? `${t.value.slice(0, 34)}…` : t.value}</span>
                    </li>
                  ))}
                  {list.length > 10 ? <li className="dx-muted">and {list.length - 10} more</li> : null}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="dx-muted">This design has no shared tokens: its colours and type are written on each artboard, and the specs say so element by element.</p>
        )}
      </section>
      <section>
        <h4>Components {comps.length ? <small className="dx-muted">{comps.length}</small> : null}</h4>
        {comps.length ? (
          <ul className="dx-ho-comps">
            {comps.map((c) => (
              <Comp key={c.name} c={c} open={open === c.name} names={Object.fromEntries(p.doc.artboards.map((a) => [a.id, a.name]))} copied={copied} onOpen={() => setOpen(open === c.name ? null : c.name)} onCopy={copy} />
            ))}
          </ul>
        ) : (
          <p className="dx-muted">No part of the markup repeats (the same element holding the same children twice or more), so no component is made — the pages and specs carry everything.</p>
        )}
      </section>
      <section>
        <h4>Pages and specs</h4>
        <div className="dx-rv-boards">
          {p.doc.artboards.map((a) => (
            <label key={a.id} className="dx-check">
              <input type="checkbox" checked={chosen.includes(a.id)} onChange={(e) => setPicked(e.target.checked ? [...new Set([...chosen, a.id])] : chosen.filter((x) => x !== a.id))} />
              <span>{a.name}</span>
              <small>
                {a.width} × {a.height}
              </small>
            </label>
          ))}
        </div>
        <button type="button" className="dx-btn dx-primary" disabled={!chosen.length || !!p.working} onClick={() => p.onDownload(chosen)}>
          {p.working ?? `Download the handoff package (${chosen.length} artboard${chosen.length === 1 ? '' : 's'})`}
        </button>
        <p className="dx-muted">One ZIP: README, tokens (CSS, W3C design tokens, Tailwind), a page and styles per artboard, a spec per artboard, components, pictures, faces and licences.</p>
      </section>
    </div>
  );
}

function Comp({ c, open, names, copied, onOpen, onCopy }: { c: HandoffComponent; open: boolean; names: Record<string, string>; copied: string | null; onOpen: () => void; onCopy: (key: string, text: string) => void }) {
  const [tab, setTab] = useState<'tsx' | 'html' | 'css'>('tsx');
  const text = tab === 'tsx' ? c.tsx : tab === 'html' ? c.html : c.css;
  return (
    <li className="dx-ho-comp">
      <button type="button" className="dx-ho-comp-head" onClick={onOpen} aria-expanded={open}>
        <b>{c.name}</b>{' '}
        <small className="dx-muted">
          used {c.count} times, on {c.artboards.map((id) => names[id] ?? 'an artboard').join(', ')}
        </small>
      </button>
      {open ? (
        <div className="dx-ho-code">
          <div className="dx-row">
            {(['tsx', 'html', 'css'] as const).map((t) => (
              <button key={t} type="button" className={`dx-qual${tab === t ? ' is-on' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t === 'tsx' ? 'React' : t.toUpperCase()}
              </button>
            ))}
            <button type="button" className="dx-link" onClick={() => onCopy(`${c.name}:${tab}`, text)}>
              {copied === `${c.name}:${tab}` ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre>
            <code>{text}</code>
          </pre>
        </div>
      ) : null}
    </li>
  );
}
