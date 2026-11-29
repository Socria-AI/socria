// components/new-logos/represent/composeInto.ts — A TURN COMPOSED ONTO A CONVERSATION'S CANVAS FROM ELSEWHERE (an
// objective's canvas, where a conversation is started or continued from its card). The same route as on the
// conversation's own canvas (POST /api/new-logos/represent); before the workspaces' table exists, composed against the
// picture this device holds and kept here (lib/new-logos/device-record.ts). Never answered as a message.

import { deviceTurn, loadDevice, saveDevice } from '@/lib/new-logos/device-record';

export type Composed = { ok: true; record: string } | { ok: false; status: number; error: string };

export async function composeInto(convId: string, body: Record<string, unknown>): Promise<Composed> {
  const key = `c:${convId}`;
  let held: ReturnType<typeof loadDevice> | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch('/api/new-logos/represent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convId, ...body, ...(held ? { local: { representation: held.rep } } : {}) }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (res?.ok && j?.ok) {
      if (held && j.persisted === false && j.local && Array.isArray(j.local.ops)) {
        const made = deviceTurn(held, j.local.ops, { at: Number(j.local.at) || Date.now(), turn: String(j.local.turn ?? ''), ...(typeof j.local.read === 'string' ? { read: j.local.read } : {}) });
        saveDevice(key, made.record);
      }
      return { ok: true, record: String(j.record ?? '') };
    }
    if (j?.setup === false && !held) {
      held = loadDevice(key);
      continue;
    }
    return { ok: false, status: res?.status ?? 0, error: typeof j?.error === 'string' ? j.error : '' };
  }
  return { ok: false, status: 503, error: '' };
}
