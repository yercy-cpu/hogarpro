import { api, ApiError } from './api';

const DB_NAME = 'hogarpro_offline_v1';
const DB_VERSION = 1;
const STORES = ['api_cache', 'drafts', 'sync_queue'] as const;
const CACHE_LS_PREFIX = 'hp_cache:';
const DRAFT_LS_PREFIX = 'hp_draft:';
const QUEUE_LS_KEY = 'hp_queue:v1';
const CACHEABLE_PREFIXES = ['/categories', '/professionals', '/requests', '/me/agenda', '/me/profile-extras', '/admin/'];
const PRIVATE_PREFIXES = ['/requests', '/me/', '/admin/', '/auth/'];

export interface DraftRecord<T = unknown> {
  key: string;
  data: T;
  updatedAt: number;
}

export interface QueuedRequest {
  id: string;
  path: string;
  method: 'POST';
  body: Record<string, unknown>;
  userId: number;
  createdAt: number;
  status: 'pending' | 'failed';
  lastError?: string;
}

const memoryFallback = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let flushing: Promise<{ synced: number; failed: number; remaining: number }> | null = null;

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  } catch {}
  return memoryFallback.get(key) ?? null;
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return;
    }
  } catch {}
  memoryFallback.set(key, value);
}

function removeStorage(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {}
  memoryFallback.delete(key);
}

function listStorageKeys(prefix: string): string[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) keys.push(k);
      }
      return keys;
    }
  } catch {}
  return [...memoryFallback.keys()].filter((k) => k.startsWith(prefix));
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: name === 'sync_queue' ? 'id' : 'key' });
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGet<T>(storeName: (typeof STORES)[number], key: string): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function idbPut(storeName: (typeof STORES)[number], value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(storeName: (typeof STORES)[number], key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGetAll<T>(storeName: (typeof STORES)[number]): Promise<T[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export function canCachePath(path: string | null): path is string {
  if (!path) return false;
  return CACHEABLE_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function getCachedSync<T>(path: string | null): T | undefined {
  if (!canCachePath(path)) return undefined;
  try {
    const raw = readStorage(CACHE_LS_PREFIX + path);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { value?: T } | T;
    if (parsed && typeof parsed === 'object' && 'value' in parsed && 'updatedAt' in parsed) {
      return (parsed as { value: T }).value;
    }
    return parsed as T;
  } catch {
    return undefined;
  }
}

export async function getCached<T>(path: string | null): Promise<T | undefined> {
  if (!canCachePath(path)) return undefined;
  const syncValue = getCachedSync<T>(path);
  if (syncValue !== undefined) return syncValue;
  const row = await idbGet<{ key: string; value: T; updatedAt: number }>('api_cache', path);
  return row?.value;
}

export async function setCached<T>(path: string, value: T): Promise<void> {
  if (!canCachePath(path)) return;
  const entry = { key: path, value, updatedAt: Date.now() };
  try {
    writeStorage(CACHE_LS_PREFIX + path, JSON.stringify({ value, updatedAt: entry.updatedAt }));
  } catch {}
  await idbPut('api_cache', entry);
}

export async function clearPrivateCache(): Promise<void> {
  for (const lsKey of listStorageKeys(CACHE_LS_PREFIX)) {
    const path = lsKey.slice(CACHE_LS_PREFIX.length);
    if (PRIVATE_PREFIXES.some((p) => path.startsWith(p))) {
      removeStorage(lsKey);
    }
  }
  const rows = await idbGetAll<{ key: string }>('api_cache');
  await Promise.all(
    rows
      .filter((row) => PRIVATE_PREFIXES.some((p) => row.key.startsWith(p)))
      .map((row) => idbDelete('api_cache', row.key)),
  );
}

export async function saveDraft<T>(key: string, data: T): Promise<void> {
  const record: DraftRecord<T> = { key, data, updatedAt: Date.now() };
  try {
    writeStorage(DRAFT_LS_PREFIX + key, JSON.stringify(record));
  } catch {}
  await idbPut('drafts', record);
}

export async function loadDraft<T>(key: string): Promise<DraftRecord<T> | null> {
  const fromIdb = await idbGet<DraftRecord<T>>('drafts', key);
  if (fromIdb && fromIdb.data !== undefined) return fromIdb;
  try {
    const raw = readStorage(DRAFT_LS_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as DraftRecord<T>;
  } catch {
    return null;
  }
}

export async function clearDraft(key: string): Promise<void> {
  removeStorage(DRAFT_LS_PREFIX + key);
  await idbDelete('drafts', key);
}

function readQueueFallback(): QueuedRequest[] {
  try {
    const raw = readStorage(QUEUE_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedRequest[]) : [];
  } catch {
    return [];
  }
}

function writeQueueFallback(items: QueuedRequest[]): void {
  try {
    writeStorage(QUEUE_LS_KEY, JSON.stringify(items));
  } catch {}
}

export async function enqueueRequest(item: Omit<QueuedRequest, 'status'>): Promise<QueuedRequest> {
  const record: QueuedRequest = { ...item, status: 'pending' };
  const existing = readQueueFallback().filter((entry) => entry.id !== record.id);
  existing.push(record);
  writeQueueFallback(existing);
  await idbPut('sync_queue', record);
  return record;
}

export async function getQueuedRequests(userId?: number): Promise<QueuedRequest[]> {
  const fromIdb = await idbGetAll<QueuedRequest>('sync_queue');
  const fromLs = readQueueFallback();
  const merged = new Map<string, QueuedRequest>();
  for (const item of [...fromLs, ...fromIdb]) {
    merged.set(item.id, item);
  }
  const items = [...merged.values()].sort((a, b) => a.createdAt - b.createdAt);
  return userId === undefined ? items : items.filter((item) => item.userId === userId);
}

export async function removeQueuedRequest(id: string): Promise<void> {
  writeQueueFallback(readQueueFallback().filter((item) => item.id !== id));
  await idbDelete('sync_queue', id);
}

export async function updateQueuedRequest(id: string, patch: Partial<QueuedRequest>): Promise<void> {
  const all = await getQueuedRequests();
  const target = all.find((item) => item.id === id);
  if (!target) return;
  const updated: QueuedRequest = { ...target, ...patch };
  writeQueueFallback(all.map((item) => (item.id === id ? updated : item)));
  await idbPut('sync_queue', updated);
}

export type QueueSender = (path: string, body: Record<string, unknown>) => Promise<unknown>;

export async function flushOfflineQueue(
  sender: QueueSender = (path, body) => api(path, { method: 'POST', body, feedback: false }),
): Promise<{ synced: number; failed: number; remaining: number }> {
  if (flushing) return flushing;
  flushing = (async () => {
    const queue = await getQueuedRequests();
    const pending = queue.filter((item) => item.status === 'pending');
    let synced = 0;
    let failed = 0;
    for (const item of pending) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
      try {
        await sender(item.path, item.body);
        await removeQueuedRequest(item.id);
        synced++;
      } catch (err) {
        const status = err instanceof ApiError ? err.status : typeof (err as { status?: unknown })?.status === 'number' ? Number((err as { status: number }).status) : 0;
        if (status >= 400 && status < 500 && status !== 401 && status !== 429) {
          await updateQueuedRequest(item.id, {
            status: 'failed',
            lastError: err instanceof Error ? err.message : 'Error de validación.',
          });
          failed++;
        }
      }
    }
    const after = await getQueuedRequests();
    const remaining = after.filter((item) => item.status === 'pending').length;
    if (typeof window !== 'undefined' && synced > 0) {
      window.dispatchEvent(new CustomEvent('hogarpro:offline-synced', { detail: { synced, remaining } }));
      window.dispatchEvent(new CustomEvent('hogarpro:pwa-status', { detail: { kind: 'online-synced', count: synced } }));
    }
    return { synced, failed, remaining };
  })();
  try {
    return await flushing;
  } finally {
    flushing = null;
  }
}
