import 'server-only';
// lib/memory/metrics.ts
//
// What memory is doing, counted without what it holds: retrievals by product and outcome, how many memories a
// request used, learning outcomes, commands by kind, deletions, latency buckets. Each is a counter in product_events
// (env, day, event, kind, n) — no user id, no memory id, no words. Best-effort: a count not taken never costs a turn.

import { supabaseAdmin } from '../supabase';
import { currentEnv } from '../environment';
import { dayOf } from '../product-event-kinds';

const KIND = /^[a-z0-9:_\-]{1,60}$/;

export function latencyBucket(ms: number): string {
  if (ms < 50) return 'lt50';
  if (ms < 150) return 'lt150';
  if (ms < 400) return 'lt400';
  if (ms < 1000) return 'lt1000';
  return 'ge1000';
}

export function sizeBucket(n: number): string {
  if (n === 0) return '0';
  if (n <= 3) return '1-3';
  if (n <= 8) return '4-8';
  return '9+';
}

/** Count `kinds` under the 'memory' event. */
export function count(kinds: readonly string[]): void {
  const now = Date.now();
  const clean = kinds.filter((k) => KIND.test(k)).slice(0, 8);
  if (!clean.length) return;
  void (async () => {
    try {
      const env = currentEnv();
      const day = dayOf(now);
      for (const kind of clean) {
        await supabaseAdmin().rpc('bump_product_event', { p_env: env, p_day: day, p_event: 'memory', p_kind: kind, p_by: 1 });
      }
    } catch {
      // counting is never worth a failure
    }
  })();
}
