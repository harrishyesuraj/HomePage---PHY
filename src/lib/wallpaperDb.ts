import type { DeviceWallpaperRecord, WallpaperChoice } from '../types';
import { buildWallpaperCacheKey } from '../utils/wallpaperUtils';

const DB_NAME = 'bd_wallpapers_v1';
const DB_VERSION = 1;
const STORE_DEVICE = 'deviceWallpapers';
const STORE_SYNCED_CACHE = 'syncedCache';

export interface SyncedWallpaperCacheEntry {
  cacheKey: string; // `${id}::${updatedAt}`
  id: string;
  ownerId: string;
  updatedAt: number;
  mime: string;
  blob: Blob;
  cachedAt: number;
}

export interface DeviceOverrideState {
  enabled: boolean;
  choice: WallpaperChoice | null;
}

function overrideStorageKey(uid: string): string {
  return `bd_wp_device_override_v1_${uid}`;
}

export function readDeviceWallpaperOverride(uid: string | null): DeviceOverrideState {
  if (!uid || typeof window === 'undefined') return { enabled: false, choice: null };
  try {
    const raw = window.localStorage.getItem(overrideStorageKey(uid));
    if (!raw) return { enabled: false, choice: null };
    const parsed = JSON.parse(raw) as Partial<DeviceOverrideState>;
    return {
      enabled: Boolean(parsed.enabled),
      choice: parsed.choice && typeof parsed.choice === 'object' ? (parsed.choice as WallpaperChoice) : null,
    };
  } catch {
    return { enabled: false, choice: null };
  }
}

export function writeDeviceWallpaperOverride(uid: string, state: DeviceOverrideState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(overrideStorageKey(uid), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DEVICE)) {
          const store = db.createObjectStore(STORE_DEVICE, { keyPath: 'id' });
          store.createIndex('ownerId', 'ownerId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SYNCED_CACHE)) {
          const store = db.createObjectStore(STORE_SYNCED_CACHE, { keyPath: 'cacheKey' });
          store.createIndex('ownerId', 'ownerId', { unique: false });
          store.createIndex('id', 'id', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function runTx<T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

// =========================================================
// DEVICE-ONLY UPLOADS (IndexedDB, stays on this device)
// =========================================================
export async function listDeviceWallpapers(uid: string): Promise<DeviceWallpaperRecord[]> {
  const db = await openDb();
  if (!db) return [];
  const all = await runTx<DeviceWallpaperRecord[]>(db, STORE_DEVICE, 'readonly', (store) =>
    store.index('ownerId').getAll(uid),
  );
  return (all ?? []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function getDeviceWallpaper(
  uid: string,
  id: string,
): Promise<DeviceWallpaperRecord | null> {
  const db = await openDb();
  if (!db) return null;
  const rec = await runTx<DeviceWallpaperRecord | undefined>(db, STORE_DEVICE, 'readonly', (s) =>
    s.get(id),
  );
  if (!rec || rec.ownerId !== uid) return null;
  return rec;
}

export async function putDeviceWallpaper(record: DeviceWallpaperRecord): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await runTx(db, STORE_DEVICE, 'readwrite', (store) => store.put(record));
}

export async function renameDeviceWallpaper(
  uid: string,
  id: string,
  name: string,
): Promise<void> {
  const existing = await getDeviceWallpaper(uid, id);
  if (!existing) return;
  await putDeviceWallpaper({
    ...existing,
    name: name.trim().slice(0, 60) || existing.name,
    updatedAt: Date.now(),
  });
}

export async function deleteDeviceWallpaper(uid: string, id: string): Promise<void> {
  const existing = await getDeviceWallpaper(uid, id);
  if (!existing) return;
  const db = await openDb();
  if (!db) return;
  await runTx(db, STORE_DEVICE, 'readwrite', (store) => store.delete(id));
}

export async function clearUserDeviceWallpapers(uid: string): Promise<void> {
  const list = await listDeviceWallpapers(uid);
  if (!list.length) return;
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_DEVICE, 'readwrite');
      const store = tx.objectStore(STORE_DEVICE);
      for (const item of list) store.delete(item.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// =========================================================
// SYNCED WALLPAPER CACHE (keyed by id + updatedAt)
// =========================================================
export async function getCachedSyncedBlob(
  uid: string,
  id: string,
  updatedAt: number,
): Promise<Blob | null> {
  const db = await openDb();
  if (!db) return null;
  const key = buildWallpaperCacheKey(id, updatedAt);
  const entry = await runTx<SyncedWallpaperCacheEntry | undefined>(
    db,
    STORE_SYNCED_CACHE,
    'readonly',
    (store) => store.get(key),
  );
  if (!entry || entry.ownerId !== uid) return null;
  return entry.blob;
}

export async function putCachedSyncedBlob(
  uid: string,
  id: string,
  updatedAt: number,
  blob: Blob,
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const cacheKey = buildWallpaperCacheKey(id, updatedAt);
  const entry: SyncedWallpaperCacheEntry = {
    cacheKey,
    id,
    ownerId: uid,
    updatedAt,
    mime: blob.type || 'image/webp',
    blob,
    cachedAt: Date.now(),
  };
  await runTx(db, STORE_SYNCED_CACHE, 'readwrite', (store) => store.put(entry));
}

export async function deleteSyncedCacheById(uid: string, id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const entries = await runTx<SyncedWallpaperCacheEntry[]>(
    db,
    STORE_SYNCED_CACHE,
    'readonly',
    (store) => store.index('id').getAll(id),
  );
  if (!entries?.length) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SYNCED_CACHE, 'readwrite');
      const store = tx.objectStore(STORE_SYNCED_CACHE);
      for (const entry of entries) {
        if (entry.ownerId === uid) store.delete(entry.cacheKey);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function pruneSyncedCache(
  uid: string,
  validCacheKeys: ReadonlySet<string>,
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const entries = await runTx<SyncedWallpaperCacheEntry[]>(
    db,
    STORE_SYNCED_CACHE,
    'readonly',
    (store) => store.index('ownerId').getAll(uid),
  );
  if (!entries?.length) return;
  const stale = entries.filter((e) => !validCacheKeys.has(e.cacheKey));
  if (!stale.length) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SYNCED_CACHE, 'readwrite');
      const store = tx.objectStore(STORE_SYNCED_CACHE);
      for (const entry of stale) store.delete(entry.cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearUserSyncedCache(uid: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const entries = await runTx<SyncedWallpaperCacheEntry[]>(
    db,
    STORE_SYNCED_CACHE,
    'readonly',
    (store) => store.index('ownerId').getAll(uid),
  );
  if (!entries?.length) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SYNCED_CACHE, 'readwrite');
      const store = tx.objectStore(STORE_SYNCED_CACHE);
      for (const entry of entries) store.delete(entry.cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Pure cache-store abstraction for sign-out cleanup & cache invalidation (also easily unit tested).
 */
export async function clearUserWallpaperCachesOnSignOut(uid: string | null): Promise<void> {
  if (!uid) return;
  await clearUserSyncedCache(uid);
}
