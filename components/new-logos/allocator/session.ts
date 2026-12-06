// components/new-logos/allocator/session.ts — THE COGNITIVE STATE, held in the page for the session only.
//
// The person's recent, tentative signals (what they opened, folded away, varied, asked about again) and the
// instructions they gave in words this session, per workspace, in sessionStorage: gone when the tab closes, never sent
// anywhere but with the next turn (as a summary, lib/new-logos/allocator/state.ts summarise), never a profile.
// Storage that is unavailable (private windows, blocked site data) leaves the allocation to what is said and what is
// on the canvas.

import { readState, reduceState, summarise, type StateEvent, type StateSummary } from '@/lib/new-logos/allocator/state';

const KEY = (workspace: string) => `nl.alloc.${workspace}`;

/** Record an event in the workspace's session state. */
export function recordEvent(workspace: string, e: StateEvent): void {
  try {
    const s = readState(window.sessionStorage.getItem(KEY(workspace)));
    window.sessionStorage.setItem(KEY(workspace), JSON.stringify(reduceState(s, e)));
  } catch {
    // no session storage: nothing is remembered, and nothing needs to be
  }
}

/** What the next turn is told of the session: explicit instructions as given, behaviour only as a tendency. */
export function summaryFor(workspace: string, refs: readonly string[]): StateSummary | null {
  try {
    const s = summarise(readState(window.sessionStorage.getItem(KEY(workspace))), Date.now(), refs);
    return Object.keys(s).length ? s : null;
  } catch {
    return null;
  }
}
