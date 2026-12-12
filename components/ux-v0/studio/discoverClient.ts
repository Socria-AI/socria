'use client';
// components/ux-v0/studio/discoverClient.ts — who updates the spatial brief: the question model when it can be
// reached, the reader always.
//
// The brief as it stands (and up to two of the person's pictures, made small, so they are actually looked at) goes to
// /api/ux-v0/studio-questions; its plan — the considerations worth showing now, a short line, the brief in their words —
// is held to shape again here. When the model cannot be reached (signed out, not configured, busy, over a limit, the
// connection lost) the reader in lib/ux-v0/studio/discover.ts plans instead, and the model is left alone for a while.
// The person never hears about any of this: the brief simply updates.

import { operationId, post } from '../api';
import { getArtifact } from '@/lib/ux-v0/store';
import type { StudioState } from '@/lib/ux-v0/studio/schema';
import { readerPlan, spaceContextOf } from '@/lib/ux-v0/studio/discover';
import { revivePlan, type Plan } from '@/lib/ux-v0/studio/discover-model';
import { loadSeen } from '@/lib/ux-v0/design/seen';

let quietUntil = 0;
export const modelWorthAsking = (now = Date.now()) => now >= quietUntil;

/** A picture kept in this browser, made small enough to send (a JPEG of at most 768 px on its longer side). */
async function smallPicture(upload: string): Promise<string | null> {
  try {
    const rec = await getArtifact(upload);
    if (!rec) return null;
    const bmp = await createImageBitmap(rec.data);
    const k = Math.min(1, 768 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.8);
    return url.length <= 590_000 ? url : null;
  } catch {
    return null;
  }
}

export class TurnCancelled extends Error {}

/** The brief updated: the model's plan, or the reader's when the model cannot be reached. */
export async function planBrief(st: StudioState, o: { systemName?: string; projectId?: string; companyId?: string; signal?: AbortSignal } = {}): Promise<Plan> {
  if (modelWorthAsking()) {
    // the faces this person's recent work was set in travel with the brief, so what is shown can vary from them
    const context = spaceContextOf(st, { ...(o.systemName ? { systemName: o.systemName } : {}), recentFaces: loadSeen().faces.slice(0, 12) });
    const pics = st.attachments.filter((a) => a.kind === 'image' && a.upload).slice(-2);
    const images = (await Promise.all(pics.map((a) => smallPicture(a.upload!)))).filter((x): x is string => !!x);
    // (the company the project is for: Socria Memory reads what is already decided for that brand, so it is not asked again)
    const r = await post<{ plan?: unknown }>('/api/ux-v0/studio-questions', { context, images, projectId: o.projectId, ...(o.companyId ? { companyId: o.companyId } : {}) }, { signal: o.signal, operationId: operationId('question'), timeoutMs: 30_000 });
    if (r.ok) {
      const p = revivePlan(r.data?.plan, context);
      if (p) return p;
    } else if (r.cancelled) {
      throw new TurnCancelled();
    } else {
      // not reachable: the reader plans; the model is left alone for a while (long when it cannot answer at all)
      quietUntil = Date.now() + (r.signIn || r.limit || r.status === 401 || r.status === 403 || r.status === 500 ? 30 * 60_000 : 2 * 60_000);
    }
  }
  return readerPlan(st);
}
