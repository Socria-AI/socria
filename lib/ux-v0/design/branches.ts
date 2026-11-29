// lib/ux-v0/design/branches.ts — exploring a design in a branch, without touching the original.
//
// A branch is an artboard of its own, made from another one as it is now and placed beside it: the person (or the
// designer) can take it anywhere — rework it in words, edit it by hand, branch it again — and the original does not
// move. Then the person decides:
//   adopt    the original takes the branch's design (its markup, its motion length); everything else about the
//            original stays — its name, its place, its id, so links and comments still point at it. The original's
//            design before is kept in the history as the version it was, and the branch is gone (its work now lives
//            in the original). An approved or locked original is never overwritten: it has to be reopened first.
//   discard  the branch goes; the original never knew it existed.
// Branches are explorations, so they start as explorations: never approved, never locked, whatever the original was.
// Several branches of one artboard can exist at once; each says what it was made from and when.

import { newId, type DesignArtboard, type DesignDoc } from './doc';

/** The artboards that are branches of `id`, oldest first. */
export const branchesOf = (doc: DesignDoc, id: string): DesignArtboard[] =>
  doc.artboards.filter((a) => a.branch?.of === id).sort((a, b) => (a.branch?.at ?? 0) - (b.branch?.at ?? 0));

/** The artboard a branch was made from, if it is still there. */
export const originOf = (doc: DesignDoc, branch: DesignArtboard): DesignArtboard | null => (branch.branch ? doc.artboards.find((a) => a.id === branch.branch!.of) ?? null : null);

/** A name for the next branch of `a`: "Poster — branch 2". */
export function branchName(doc: DesignDoc, a: DesignArtboard): string {
  const n = branchesOf(doc, a.id).length + 1;
  return `${a.name} — branch ${n}`.slice(0, 80);
}

/**
 * Where a new branch sits: to the right of the original and its other branches, on the same row — and past any other
 * artboard that is already there, so a branch never lands on top of other work.
 */
function placeFor(doc: DesignDoc, a: DesignArtboard): { x: number; y: number } {
  const gap = Math.max(80, Math.round(a.width * 0.08));
  const row = [a, ...branchesOf(doc, a.id)];
  let x = Math.max(...row.map((b) => b.x + b.width)) + gap;
  const hits = (b: DesignArtboard) => b.x < x + a.width + gap / 2 && b.x + b.width + gap / 2 > x && b.y < a.y + a.height && b.y + b.height > a.y;
  for (let guard = 0; guard < doc.artboards.length + 1; guard++) {
    const blocking = doc.artboards.filter(hits);
    if (!blocking.length) break;
    x = Math.max(...blocking.map((b) => b.x + b.width)) + gap;
  }
  return { x, y: a.y };
}

/** A branch of artboard `id`, beside it: the same design, free to change. Null when there is no such artboard. */
export function branchArtboard(doc: DesignDoc, id: string, o: { name?: string; now?: number } = {}): { doc: DesignDoc; branch: DesignArtboard } | null {
  const a = doc.artboards.find((x) => x.id === id);
  if (!a) return null;
  // a branch of a branch is a branch of what that one was made from? No: it is a branch of the branch — the person
  // asked to explore from here, and adopting it later should bring it here.
  const { state: _s, locked: _l, locks: _k, branch: _b, ...plain } = a;
  void _s, _l, _k, _b;
  const at = placeFor(doc, a);
  const branch: DesignArtboard = { ...plain, id: newId('ab'), name: (o.name?.trim() || branchName(doc, a)).slice(0, 80), x: at.x, y: at.y, state: 'exploration', branch: { of: a.id, name: (o.name?.trim() || `branch ${branchesOf(doc, a.id).length + 1}`).slice(0, 60), at: o.now ?? Date.now() } };
  return { doc: { ...doc, artboards: [...doc.artboards, branch] }, branch };
}

export type AdoptResult = { ok: true; doc: DesignDoc; origin: DesignArtboard } | { ok: false; error: string };

/**
 * The original takes the branch's design (see the head of this file). Refused when the original is approved or locked
 * (reopen it first), when either is missing, or when the branch is locked itself (its work is held as it is).
 */
export function adoptBranch(doc: DesignDoc, branchId: string): AdoptResult {
  const b = doc.artboards.find((x) => x.id === branchId);
  if (!b?.branch) return { ok: false, error: 'That artboard is not a branch.' };
  const o = originOf(doc, b);
  if (!o) return { ok: false, error: 'The artboard this branch was made from is no longer here: keep the branch as an artboard of its own.' };
  if (o.locked || o.state === 'approved') return { ok: false, error: `“${o.name}” is ${o.state === 'approved' ? 'approved' : 'locked'}: reopen it first, then adopt the branch.` };
  if ((o.locks ?? []).length) return { ok: false, error: `“${o.name}” has protected elements: adopting a branch would replace them. Release them first, or carry the change over by hand.` };
  const adopted: DesignArtboard = {
    ...o,
    html: b.html,
    // the branch's size and length travel with its design (it may have been recomposed); its place stays the original's
    width: b.width,
    height: b.height,
    format: b.format,
    medium: b.medium,
    ...(b.seconds ? { seconds: b.seconds } : {}),
    state: o.state === 'exploration' ? 'exploration' : 'draft',
  };
  if (!b.seconds) delete adopted.seconds;
  if (adopted.state === 'draft') delete adopted.state;
  // the branches of the branch now belong to the original
  const artboards = doc.artboards
    .filter((x) => x.id !== b.id)
    .map((x) => (x.id === o.id ? adopted : x.branch?.of === b.id ? { ...x, branch: { ...x.branch, of: o.id } } : x));
  return { ok: true, doc: { ...doc, artboards }, origin: adopted };
}

/** The branch goes (and any branch made from it becomes a branch of its original). */
export function discardBranch(doc: DesignDoc, branchId: string): DesignDoc {
  const b = doc.artboards.find((x) => x.id === branchId);
  if (!b?.branch) return doc;
  return { ...doc, artboards: doc.artboards.filter((x) => x.id !== b.id).map((x) => (x.branch?.of === b.id ? { ...x, branch: { ...x.branch, of: b.branch!.of } } : x)) };
}

/** A branch kept as an artboard of its own: no longer tied to the original. */
export function detachBranch(doc: DesignDoc, branchId: string): DesignDoc {
  return {
    ...doc,
    artboards: doc.artboards.map((x) => {
      if (x.id !== branchId || !x.branch) return x;
      const { branch: _b, ...rest } = x;
      void _b;
      return rest;
    }),
  };
}
