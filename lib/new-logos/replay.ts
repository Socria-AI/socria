// lib/new-logos/replay.ts — HOW A LINE OF REASONING CAME TO BE WHAT IT IS.
//
// Not a feed of messages: the meaningful events in the reasoning itself — an observation made, a possibility revised,
// an assumption changed, a connection established, an interpretation rejected, a decision made, the model changed, a
// scenario explored or brought back — each read from what a logged change actually did (the state before it and after
// it, reconstructed exactly from the log's before-images). Any moment can be looked at again, compared with now,
// restored (as a change of its own), or explored as a scenario. Pure: no I/O.

import { diff, revertPatch, type LogEntry, type RepRecord } from './representation-ops';
import { clip, itemById, type Representation } from './representation';

export const EVENT_KINDS = ['observation', 'hypothesis', 'assumption', 'relation', 'rejected', 'decision', 'model', 'scenario', 'question', 'restored', 'undo', 'other'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const EVENT_WORD: Record<EventKind, string> = {
  observation: 'Something observed',
  hypothesis: 'A possibility revised',
  assumption: 'An assumption changed',
  relation: 'A connection established',
  rejected: 'An interpretation rejected',
  decision: 'A decision',
  model: 'The model changed',
  scenario: 'A scenario',
  question: 'A question',
  restored: 'Restored',
  undo: 'Undone',
  other: 'A change',
};

export interface ReplayEvent {
  id: string;
  at: number;
  by: 'person' | 'ai';
  summary: string;
  kinds: EventKind[];
  /** the components it touched */
  touched: string[];
  scenario?: string;
}

/** What one logged change did, in kinds of event. */
function kindsOf(e: LogEntry, before: Representation, after: Representation): { kinds: EventKind[]; touched: string[] } {
  const k = new Set<EventKind>();
  if (e.undoes) k.add('undo');
  if (/^Restored/.test(e.summary)) k.add('restored');
  if (e.scenarios) k.add('scenario');
  const { changes } = diff(before, after);
  const touched = [...changes.added, ...changes.revised, ...changes.removed.map((r) => r.id)];
  for (const id of changes.added) {
    const it = itemById(after, id);
    if (!it) continue;
    if (it.kind === 'observation' || it.kind === 'document') k.add('observation');
    else if (it.kind === 'hypothesis') k.add('hypothesis');
    else if (it.kind === 'assumption') k.add('assumption');
    else if (it.kind === 'decision') k.add('decision');
    else if (it.kind === 'question' || it.kind === 'unknown') k.add('question');
    else if (it.kind === 'variable' || it.kind === 'equation' || it.kind === 'plot' || it.kind === 'matrix' || it.kind === 'metric') k.add('model');
  }
  for (const id of changes.revised) {
    const a = itemById(after, id);
    const b = itemById(before, id);
    if (!a || !b) continue;
    if (a.kind === 'hypothesis' && b.kind === 'hypothesis') k.add(a.status === 'ruled_out' && b.status !== 'ruled_out' ? 'rejected' : 'hypothesis');
    else if (a.kind === 'assumption') k.add('assumption');
    else if (a.kind === 'decision') k.add('decision');
    else if ('prim' in a) k.add('model');
    else if (a.kind === 'unknown') k.add('question');
  }
  if (JSON.stringify(before.variables) !== JSON.stringify(after.variables)) k.add('model');
  const bRel = new Map(before.relations.map((r) => [r.id, r]));
  const aRel = new Set(after.relations.map((r) => r.id));
  for (const r of after.relations) {
    const was = bRel.get(r.id);
    if ((!was && r.status === 'established') || (was && was.status !== 'established' && r.status === 'established')) k.add('relation');
  }
  // a suggestion of the assistant's the person rejected
  if ((after.rejected?.length ?? 0) > (before.rejected?.length ?? 0) || before.relations.some((r) => !aRel.has(r.id) && r.by === 'ai' && r.kind === 'contradicts')) k.add('rejected');
  if (!k.size) k.add('other');
  return { kinds: [...k], touched };
}

/** Every logged change, oldest first, as meaningful events. */
export function timelineOf(record: RepRecord): ReplayEvent[] {
  const out: ReplayEvent[] = [];
  let after = record.rep;
  for (let i = record.log.length - 1; i >= 0; i--) {
    const e = record.log[i];
    const before = revertPatch(after, e.before);
    const { kinds, touched } = kindsOf(e, before, after);
    out.push({ id: e.id, at: e.at, by: e.by, summary: clip(e.summary, 200), kinds, touched, ...(e.scenario ? { scenario: e.scenario } : {}) });
    after = before;
  }
  return out.reverse();
}

/** The latest event at or before a moment (for "how it was this morning"). */
export function eventAt(events: readonly ReplayEvent[], at: number): ReplayEvent | null {
  let best: ReplayEvent | null = null;
  for (const e of events) if (e.at <= at) best = e;
  return best;
}
