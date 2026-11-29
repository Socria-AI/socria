// lib/ux-v0/knowledge/for-design.ts — the knowledge for one design call, as the design route and the benchmark use it.
//
// Server only (it reads the library: lib/ux-v0/knowledge/store.ts). The design request (lib/ux-v0/design/request.ts)
// is given this function by its caller, so the browser bundle never holds the library and the benchmark asks exactly
// what the route asks. What comes back is written for the model (lines, judging) and, for the browser, only what it
// needs afterwards: the precedents shown (their links and fingerprints, to check a result is not too close to one)
// and the faces and principles offered (to vary from them next time).

import { judgingLines, knowledgeLines } from './context';
import { retrieve, type Budget, type ProblemInput } from './retrieve';

export interface DesignKnowledge {
  lines: string[];
  judging: string[];
  /** what the browser keeps: precedents shown, with their fingerprints; faces and principles offered */
  told: { precedents: { id: string; title: string; institution: string; url: string; dhash?: string }[]; faces: string[]; heuristics: string[] };
}

/** The knowledge for a design call (see the head of this file); signs are the measured development signs, for a look. */
export function knowledgeFor(x: ProblemInput, signs: string[] = [], budget?: Partial<Budget>): DesignKnowledge {
  const k = retrieve(x, budget);
  const purpose = x.purpose ?? 'write';
  return {
    lines: purpose === 'write' ? knowledgeLines(k) : [],
    judging: purpose === 'look' || purpose === 'review' ? judgingLines(k, signs) : [],
    told: {
      precedents: k.precedents.map((p) => ({ id: p.id, title: p.source.title.slice(0, 120), institution: p.source.institution, url: p.source.url, ...(p.dhash ? { dhash: p.dhash } : {}) })),
      faces: k.faces.filter((f) => !f.required).map((f) => f.name),
      heuristics: k.heuristics.map((h) => h.id),
    },
  };
}
