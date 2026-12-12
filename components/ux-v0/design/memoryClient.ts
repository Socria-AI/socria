'use client';
// components/ux-v0/design/memoryClient.ts — the workspace's calls to Socria Memory (app/api/memory/v1).
//
// What is sent is decided in lib/ux-v0/design/memory-sync.ts; this only sends it, and never lets memory failing stop
// the design: every call answers, and an answer that could not be had is said as such, never guessed.
//
// Taking back what an entry taught must not be lost to a dropped connection: a forget or a mute that could not reach
// memory is queued in this browser and sent again on the next load — before anything is taught, so a retried
// take-back can never remove what was taught after it.

import { outcomes, teachings, type FaceKind, type Teaching } from '@/lib/ux-v0/design/memory-sync';
import type { MemoryEntry } from '@/lib/ux-v0/design/memory';
import { graphicFont } from '@/lib/ux-v0/fonts';

const UNTAUGHT_KEY = 'socria-palette-untaught';

export const faceKind = (name: string): FaceKind | null => graphicFont(name)?.kind ?? null;

async function call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<{ status: number; data: any } | null> {
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

/** One teaching sent: what each of its entries now is, or null when memory could not be reached at all. */
async function sendTeaching(t: Teaching): Promise<{ result: Record<string, 'held' | 'local'>; stop: boolean; learning: boolean }> {
  const r = await call('POST', '/api/memory/v1/signals', {
    product: 'palette',
    ...(t.projectRef ? { projectRef: t.projectRef } : {}),
    ...(t.brandRef ? { brandRef: t.brandRef } : {}),
    ...(t.sessionRef ? { sessionRef: t.sessionRef } : {}),
    signals: t.signals,
  });
  // signed out, limited or down: stop for now; entries stay untaught and go next time
  if (!r || r.status === 401 || r.status === 429 || r.status >= 500) return { result: {}, stop: true, learning: true };
  const learning = r.data?.reason !== 'not-learning';
  return { result: outcomes(t, r.data), stop: !learning, learning };
}

/**
 * Teach Socria Memory these entries (those not muted and not yet taught). Returns what each now is; entries absent
 * from the answer are untaught still (memory not learning, or not reachable).
 */
export async function teach(entries: readonly MemoryEntry[]): Promise<{ sync: Record<string, 'held' | 'local'>; learning: boolean }> {
  const queued = new Set(pendingUntaught());
  const { teach: groups, nothing } = teachings(entries.filter((e) => !queued.has(e.id)), faceKind);
  const sync: Record<string, 'held' | 'local'> = {};
  let learning = true;
  for (const g of groups) {
    const r = await sendTeaching(g);
    Object.assign(sync, r.result);
    learning = r.learning;
    if (r.stop) break;
    // an entry Palette could not put into signals is this browser's own — but only once memory answered at all
  }
  if (Object.keys(sync).length || !groups.length) for (const id of nothing) sync[id] = 'local';
  return { sync, learning };
}

function pendingUntaught(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(UNTAUGHT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[\w:-]{1,80}$/.test(x)).slice(0, 200) : [];
  } catch {
    return [];
  }
}

function setPendingUntaught(ids: string[]) {
  try {
    if (ids.length) localStorage.setItem(UNTAUGHT_KEY, JSON.stringify([...new Set(ids)].slice(-200)));
    else localStorage.removeItem(UNTAUGHT_KEY);
  } catch {
    /* a browser that keeps nothing: the take-back is tried once, now */
  }
}

/**
 * Take back what an entry taught (forgotten, muted or rewritten here). Queued first, so a take-back that cannot reach
 * memory now is sent on the next load. True when memory confirmed it.
 */
export async function untaught(id: string): Promise<boolean> {
  setPendingUntaught([...pendingUntaught(), id]);
  return flushUntaught().then((left) => !left.includes(id));
}

/** Send every queued take-back. Returns the ids still waiting. */
export async function flushUntaught(): Promise<string[]> {
  const left: string[] = [];
  for (const id of pendingUntaught()) {
    const r = await call('DELETE', `/api/memory/v1/memories?artifactRef=${encodeURIComponent(`keep:${id}`)}&product=palette`);
    // (signed out: kept for when they are back; a bad request will never succeed and is dropped)
    if (!r || r.status === 401 || r.status === 429 || r.status >= 500) left.push(id);
  }
  setPendingUntaught(left);
  return left;
}

export type ProjectMemoryMode = 'on' | 'no-history' | 'no-extract' | 'no-retrieve' | 'off';

/** How memory is set for this project, and whether memory is on at all. Null when it could not be read. */
export async function projectMemory(projectId: string): Promise<{ mode: ProjectMemoryMode; enabled: boolean; paused: boolean } | null> {
  const r = await call('GET', '/api/memory/v1/settings');
  const s = r?.status === 200 ? r.data?.settings : null;
  if (!s || typeof s !== 'object') return null;
  const m = s.projects?.[`palette:${projectId}`];
  return { mode: ['no-history', 'no-extract', 'no-retrieve', 'off'].includes(m) ? m : 'on', enabled: s.enabled !== false, paused: !!s.paused };
}

/** Set how memory works for this project. True when it was saved. */
export async function setProjectMemory(projectId: string, mode: ProjectMemoryMode): Promise<boolean> {
  const r = await call('PATCH', '/api/memory/v1/settings', { projects: { [`palette:${projectId}`]: mode } });
  return r?.status === 200 && r.data?.ok === true;
}

// ── linked work: this Palette project and the Logos projects it belongs with ──

export interface WorkLink {
  id: string;
  label: string;
  refs: string[];
}

/**
 * The links that include this project, and the person's Logos projects to link it to. Null when memory could not be
 * read. (Palette projects live in the browser first, so Logos cannot list them: the link is made from here.)
 */
export async function projectLinks(projectId: string): Promise<{ links: WorkLink[]; logos: { id: string; name: string }[] } | null> {
  const [l, p] = await Promise.all([call('GET', '/api/memory/v1/links'), call('GET', '/api/projects')]);
  if (!l || l.status !== 200) return null;
  const mine = `palette:${projectId}`;
  const links: WorkLink[] = (Array.isArray(l.data?.links) ? l.data.links : []).filter((x: WorkLink) => Array.isArray(x?.refs) && x.refs.includes(mine));
  const logos = p?.status === 200 && Array.isArray(p.data?.projects) ? p.data.projects.filter((x: { archived?: boolean }) => !x.archived).map((x: { id: string; name: string }) => ({ id: String(x.id), name: String(x.name ?? '') })) : [];
  return { links, logos };
}

/** Link this project to a Logos project (added to the link it already has, if any). True when it was saved. */
export async function linkToLogos(projectId: string, projectName: string, logos: { id: string; name: string }, existing: WorkLink | null): Promise<boolean> {
  const refs = [...new Set([...(existing?.refs ?? []), `palette:${projectId}`, `logos:${logos.id}`])];
  const r = await call('POST', '/api/memory/v1/links', {
    ...(existing ? { id: existing.id } : {}),
    refs,
    label: existing?.label || `${projectName} — ${logos.name}`.slice(0, 80),
  });
  return r?.status === 200 && r.data?.ok === true;
}

export async function unlink(linkId: string): Promise<boolean> {
  const r = await call('DELETE', `/api/memory/v1/links?id=${encodeURIComponent(linkId)}`);
  return r?.status === 200 && r.data?.ok === true;
}
