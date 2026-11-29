'use client';
// components/new-logos/represent/RepPreview.tsx — A CONVERSATION'S REPRESENTATION, IN SMALL: where the conversation is
// shown inside another workspace (an objective's canvas, its card). The few components that matter most — the answer,
// what is known, the possibilities with their standing, the measures, what is still open — each marked as it is on
// its own canvas; the whole picture is a click away. Read only: it is changed where it lives.

import { useEffect, useState } from 'react';
import { KIND_WORD, STATUS_WORD, sanitizeRepresentation, type RepItem, type Representation } from '@/lib/new-logos/representation';
import { deviceRep } from '@/lib/new-logos/device-record';

const ORDER: RepItem['kind'][] = ['statement', 'observation', 'hypothesis', 'metric', 'unknown', 'caveat', 'timeline', 'sequence', 'equation', 'variable', 'plot', 'matrix', 'entity', 'document', 'diagram', 'media', 'space'];

export function useRepPreview(convId: string | null | undefined, nonce = 0): Representation | null {
  const [rep, setRep] = useState<Representation | null>(null);
  useEffect(() => {
    if (!convId) return;
    let gone = false;
    void fetch(`/api/new-logos/representations?key=${encodeURIComponent(`c:${convId}`)}`, { cache: 'no-store' })
      .then((r) => r.json().catch(() => null))
      .then((j) => {
        if (gone) return;
        if (j?.ok) setRep(sanitizeRepresentation(j.representation));
        // no table for it yet: the picture this device holds
        else if (j?.setup === false) setRep(deviceRep(`c:${convId}`));
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [convId, nonce]);
  return rep;
}

/** A conversation's picture in brief: what was composed, never the question asked (the card's title names it). */
export function RepPreview({ rep, max = 5 }: { rep: Representation; max?: number }) {
  const rest = rep.items.filter((i) => i.kind !== 'question').sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const shown = rest.slice(0, max);
  return (
    <div className="nl-rprev">
      <ul>
        {shown.map((it) => (
          <li key={it.id} className={`is-${it.kind}${it.kind === 'hypothesis' ? ` is-${it.status}` : ''}`}>
            <span className="nl-rprev-kind">{it.kind === 'hypothesis' ? (it.status === 'open' ? 'Possibly' : STATUS_WORD[it.status]) : KIND_WORD[it.kind]}</span>
            <span>{it.text || KIND_WORD[it.kind]}</span>
          </li>
        ))}
      </ul>
      {rest.length > shown.length ? <p className="nl-hint">and {rest.length - shown.length} more</p> : null}
    </div>
  );
}
