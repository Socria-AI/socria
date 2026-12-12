// lib/memory/cache.ts
//
// The memory service's short cache of assembled context, on its own so the Mind Graph's store can drop an owner's
// entries when it deletes or changes their memories (lib/mind/store.ts) without importing the service.
//
// Keyed by everything that can change the answer, including the settings' rev — so a change made in another process
// (which bumps the rev) is never served from here either. Never used for organisation context (lib/memory/service.ts).

const CACHE_TTL_MS = 15_000;
const CACHE_MAX = 300;
const cache = new Map<string, { at: number; value: unknown }>();

export function cacheGet<T>(key: string, now: number): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (now - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

export function cachePut(key: string, value: unknown, now: number): void {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: now, value });
}

/** Drop everything cached for an owner in this process. Keys start with '<owner>|'. */
export function forgetCached(owner: string): void {
  for (const k of cache.keys()) if (k.startsWith(`${owner}|`)) cache.delete(k);
}

/** For tests. */
export function cacheSize(): number {
  return cache.size;
}
