// lib/ux-v0/design/seen.ts — what recent work used, so the next design can vary from it for a reason.
//
// The designer has no memory between calls: asked the same brief twice, it lands on the same faces and the same
// precedents. SocriaUX remembers instead, in this browser, across projects: the faces each design was really set in
// (read from the artboards made), and the precedents and principles the library offered. Retrieval weighs these down
// (lib/ux-v0/knowledge/retrieve.ts) and the designer is told the faces used lately — so independent generations
// explore different typography whenever the brief allows, by knowing what was done, not by chance. Nothing here is
// a rule: a face the brief or the brand needs is still required, and a weighed-down record can still be chosen.
// The designer's own one-line account of what it made is kept too (ideas): asked for the same brief again, it is
// told the ideas it used, so a second design is a second idea rather than the first one redrawn.

export interface Seen {
  precedents: string[];
  faces: string[];
  heuristics: string[];
  /** what recent designs were, in the designer's own first sentence (newest first) */
  ideas: string[];
}

const KEY = 'socria-ux-v0-seen';
const CAP = 24;
const IDEAS = 6;
export const emptySeen = (): Seen => ({ precedents: [], faces: [], heuristics: [], ideas: [] });

/** A design's idea, as the designer said it: its first sentence, short. */
export const ideaOf = (said: string): string => {
  const t = String(said ?? '').replace(/\s+/g, ' ').trim();
  const first = (t.match(/^.+?[.!?](?=\s|$)/) ?? [t])[0];
  return first.length > 160 ? `${first.slice(0, first.lastIndexOf(' ', 157) > 80 ? first.lastIndexOf(' ', 157) : 157)}…` : first;
};

const merge = (fresh: readonly string[], old: readonly string[]) => {
  const out: string[] = [];
  for (const x of [...fresh, ...old]) if (x && !out.some((y) => y.toLowerCase() === x.toLowerCase())) out.push(x);
  return out.slice(0, CAP);
};

/** The ledger with one design's faces and what the library offered for it, most recent first. */
export function addSeen(prev: Seen, o: { faces?: readonly string[]; precedents?: readonly string[]; heuristics?: readonly string[]; idea?: string }): Seen {
  const idea = o.idea ? ideaOf(o.idea) : '';
  return {
    faces: merge(o.faces ?? [], prev.faces),
    precedents: merge(o.precedents ?? [], prev.precedents),
    heuristics: merge(o.heuristics ?? [], prev.heuristics),
    ideas: merge(idea ? [idea] : [], prev.ideas ?? []).slice(0, IDEAS),
  };
}

/** A stored ledger, held to shape. */
export function normalizeSeen(v: unknown): Seen {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const strs = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string' && y.length <= 90).slice(0, CAP) : []);
  const ideas = Array.isArray(o.ideas) ? o.ideas.filter((y): y is string => typeof y === 'string' && y.length <= 170).slice(0, IDEAS) : [];
  return { precedents: strs(o.precedents), faces: strs(o.faces), heuristics: strs(o.heuristics), ideas };
}

export function loadSeen(): Seen {
  try {
    return normalizeSeen(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return emptySeen();
  }
}

export function saveSeen(s: Seen): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private window or full storage: the next design simply does not vary from this one */
  }
}
