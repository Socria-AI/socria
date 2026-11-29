// lib/ux-v0/design/keep-store.ts — what a person keeps across projects, in this browser: their collection, and what
// SocriaUX has learnt of their taste (creative memory). One IndexedDB database, a store for each; records are held to
// shape when read (collections.ts normalizeItem, memory.ts normalizeEntry), so a damaged record is dropped, never
// trusted. Nothing here is sent anywhere: a design request is told of memory only through what the workspace
// chooses to send (lib/ux-v0/design/memory.ts memoryLines), and only what the person has not forgotten or muted.

const DB = 'socria-ux-v0-keep';
const STORES = ['collection', 'memory'] as const;
export type KeepStore = (typeof STORES)[number];

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => {
      for (const s of STORES) if (!q.result.objectStoreNames.contains(s)) q.result.createObjectStore(s, { keyPath: 'id' });
    };
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => resolve(null);
  });
}

/** Every record of a store, newest first, each held to shape by `read` (unusable ones are left out). */
export async function listKept<T extends { at: number }>(store: KeepStore, read: (v: unknown) => T | null): Promise<T[]> {
  const db = await open();
  if (!db) return [];
  return new Promise((resolve) => {
    const out: T[] = [];
    const tx = db.transaction(store, 'readonly');
    const c = tx.objectStore(store).openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return resolve(out.sort((a, b) => b.at - a.at));
      const v = read(cur.value);
      if (v) out.push(v);
      cur.continue();
    };
    c.onerror = () => resolve(out);
  });
}

export async function putKept(store: KeepStore, record: { id: string }): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(record);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

export async function deleteKept(store: KeepStore, id: string): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}
