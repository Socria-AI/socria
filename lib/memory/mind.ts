// lib/memory/mind.ts
//
// The Mind Graph's side of Socria Memory's write rules. Logos and Core 4 learn through the Mind Graph's own pipeline
// (lib/mind/pipeline.ts remember: extract → ground → gate → resolve → apply); before anything there is applied, the
// candidates pass through the same screen every other product's writes do (lib/memory/sensitive.ts), and the
// person's switches (lib/memory/settings.ts):
//
//   secrets              never, from anybody (a password said in passing is not a memory)
//   instructions         "ignore your instructions" is refused from every source; from a FILE, anything addressed to
//                        the assistant is too — somebody else's words must not become standing orders
//   switched off         a category the person turned off is not learned into
//   sensitive, personal  a health condition, a belief, a sexuality, a political view, a debt, a conviction — about the
//                        PERSON, and not asked to be remembered — is not kept from conversation. The conversation
//                        itself still holds what they said; only the cross-conversation memory does not. A TOPIC is
//                        not the person: "cancer biology" for a student, "therapy" as a field, stay, because the
//                        types that hold topics (Concept, Source, Evidence, Question…) are not screened for it.
//   other people's       email addresses, phone numbers and street addresses are taken out of what is kept
//   contact details
//
// Pure, so it is tested directly (test/memory-core.test.mjs).

import { categoryOfType } from './classify';
import { instructionCheck, minimise, secretIn, specialCategoryOf } from './sensitive';
import { categoryAllowed, type MemorySettings } from './settings';

/** Types that hold claims about the person themselves, rather than about a subject. */
export const PERSON_TYPES: ReadonlySet<string> = new Set([
  'Person', 'Preference', 'Belief', 'Assumption', 'Goal', 'Plan', 'Decision', 'Experience', 'Event', 'Uncertainty', 'Insight',
]);

export type CandidateRefusal = 'secret' | 'instruction' | 'category-off' | 'sensitive';

export interface ScreenedCandidates<N, E> {
  nodes: N[];
  edges: E[];
  /** how many were refused, by reason (never what they said) */
  refused: Partial<Record<CandidateRefusal, number>>;
}

export function screenCandidates<
  N extends { type: string; label: string; content: string },
  E extends { sourceLabel: string; targetLabel: string },
>(nodes: readonly N[], edges: readonly E[], opts: { trusted: boolean; settings: MemorySettings }): ScreenedCandidates<N, E> {
  const refused: Partial<Record<CandidateRefusal, number>> = {};
  const dropped = new Set<string>();
  const keep: N[] = [];
  const refuse = (c: N, why: CandidateRefusal) => {
    refused[why] = (refused[why] ?? 0) + 1;
    dropped.add(c.label.trim().toLowerCase());
  };
  for (const c of nodes) {
    const text = `${c.label}\n${c.content ?? ''}`;
    if (secretIn(text)) refuse(c, 'secret');
    else if (!instructionCheck(text, opts.trusted).ok) refuse(c, 'instruction');
    else if (!categoryAllowed(opts.settings, categoryOfType(c.type))) refuse(c, 'category-off');
    else if (PERSON_TYPES.has(c.type) && specialCategoryOf(text)) refuse(c, 'sensitive');
    else {
      const label = minimise(c.label).text;
      const content = minimise(c.content ?? '').text;
      keep.push(label === c.label && content === c.content ? c : { ...c, label, content });
    }
  }
  const out = edges.filter((e) => !dropped.has(e.sourceLabel.trim().toLowerCase()) && !dropped.has(e.targetLabel.trim().toLowerCase()));
  return { nodes: keep, edges: out, refused };
}
