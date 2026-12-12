import 'server-only';
// lib/ux-v0/memory-server.ts
//
// Palette's side of Socria Memory, on the server: what the person's memory has to say about this request, decided
// here from their own settings — never from what the browser sends.
//
// The browser used to be the only keeper of Palette's creative memory (lib/ux-v0/design/memory.ts, in IndexedDB) and
// sent its lines with every request as `taste`. It now teaches Socria Memory instead (signals, lib/memory/learn.ts),
// and sends as `taste` only entries not yet taught — so nothing is said twice. Here:
//
//   memory off, Palette not to use it, this project set to use none  → no memory at all: the browser's lines are
//                                                                       dropped too, not only the server's
//   this project set to use only its own memory (no-history)         → the person's general taste (the browser's
//                                                                       lines included) stays out
//   settings that cannot be read                                     → no memory this request: their "off" may be
//                                                                       exactly what could not be read
//   otherwise                                                        → the assembled context: decided things for
//                                                                       this project and brand honoured, taste per
//                                                                       direction as the exploration plan says
//                                                                       (lib/memory/creative.ts), the browser's
//                                                                       untaught lines kept
//
// `used` goes back to the browser, so "Memory used" can show what was used and why — built from the ranking's own
// reasons, never written after the fact.

import { auth } from '@clerk/nextjs/server';
import type { UsedMemory } from '../memory/assemble';
import { getContext } from '../memory/service';
import { projectRefFor, type MemoryMode } from '../memory/types';

export interface PaletteMemory {
  /** the browser's own lines: null to keep them as sent, [] to drop them */
  taste: string[] | null;
  /** Socria Memory's context for the prompt ('' when none) */
  remembered: string;
  used: UsedMemory[];
  mode: MemoryMode | 'unavailable';
  /** decided things discovery need not ask again */
  answered: { facet: string; answer: string }[];
}

/** A company (brand) reference the browser may name: only the shape of Palette's own company ids. */
export function brandRefOf(v: unknown): string | null {
  return typeof v === 'string' && /^co_[\w-]{4,64}$/.test(v) ? v : null;
}

function orgRole(): string | null {
  try {
    const a = auth() as { orgRole?: string | null };
    return typeof a.orgRole === 'string' ? a.orgRole : null;
  } catch {
    return null;
  }
}

/**
 * Socria Memory for one Palette request. Never throws and never waits long: memory failing costs this request its
 * memory, never the request.
 */
export async function paletteMemory(
  who: { userId: string; orgId: string | null },
  o: { intent: 'discover' | 'explore' | 'write' | 'critique' | 'export'; projectId?: unknown; companyId?: unknown; query: string; directions?: number; seed?: number }
): Promise<PaletteMemory> {
  const closed: PaletteMemory = { taste: [], remembered: '', used: [], mode: 'unavailable', answered: [] };
  try {
    const projectId = typeof o.projectId === 'string' && o.projectId !== 'unknown' ? o.projectId : null;
    const r = await getContext(
      { userId: who.userId, orgId: who.orgId, orgRole: orgRole() },
      {
        product: 'palette',
        intent: o.intent,
        projectRef: projectId ? projectRefFor('palette', projectId) : null,
        brandRef: brandRefOf(o.companyId),
        query: o.query.slice(0, 4000),
        directions: o.directions,
        seed: o.seed,
      }
    );
    if (!r.ok) return closed;
    const use = r.mode !== 'off' && r.mode !== 'no-retrieve';
    const history = r.mode !== 'no-history';
    return {
      taste: use && history ? null : [],
      remembered: r.text,
      used: r.used,
      mode: r.mode,
      answered: r.creative?.answered ?? [],
    };
  } catch {
    return closed;
  }
}

/** What was used, for the browser: labels and reasons only (never another owner's identity). */
export function usedForBrowser(used: readonly UsedMemory[]): { id: string; label: string; scope: string; product: string; why: string[] }[] {
  return used.slice(0, 24).map((u) => ({ id: u.id, label: u.label, scope: u.scope, product: u.product, why: u.why.slice(0, 4) }));
}

/** Socria Memory's lines for a discovery or exploration prompt: decided things not to ask again, then the context. */
export function memoryPromptLines(m: PaletteMemory): string {
  const lines: string[] = [];
  if (m.answered.length) {
    lines.push(
      `Already decided for this project or brand (do not ask about these again; build on them): ${m.answered.map((a) => `${a.facet}: ${a.answer}`).join('; ')}.`
    );
  }
  if (m.remembered.trim()) lines.push(m.remembered.trim());
  return lines.length ? `\n\n${lines.join('\n\n')}\n` : '';
}
