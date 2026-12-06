import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { timestampToMillis } from '../lib/firestoreWrites';
import {
  clearUserDeviceWallpapers,
  clearUserSyncedCache,
  deleteDeviceWallpaper,
  deleteSyncedCacheById,
  getCachedSyncedBlob,
  getDeviceWallpaper,
  listDeviceWallpapers,
  pruneSyncedCache,
  putCachedSyncedBlob,
  putDeviceWallpaper,
  readDeviceWallpaperOverride,
  renameDeviceWallpaper,
  writeDeviceWallpaperOverride,
  type DeviceOverrideState,
} from '../lib/wallpaperDb';
import { extractPaletteFromImageUrl } from '../utils/themeColors';
import {
  buildWallpaperCacheKey,
  canAddSyncedWallpaper,
  MAX_SYNCED_WALLPAPERS,
  parseLibraryManifest,
  processImageFileForStorage,
} from '../utils/wallpaperUtils';
import type {
  DeviceWallpaperRecord,
  LibraryWallpaperItem,
  SyncedWallpaperMeta,
  WallpaperChoice,
} from '../types';

function makeWallpaperId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `wp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function dataUrlToBlob(dataUrl: string, fallbackMime = 'image/webp'): Promise<Blob> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  if (blob.type) return blob;
  return new Blob([blob], { type: fallbackMime });
}

export interface UploadWallpaperResult {
  ok: boolean;
  id?: string;
  storage?: 'synced' | 'device';
  dominantColor?: string;
  palette?: string[];
  needsDeviceOnlyFallback?: boolean;
  error?: string;
}

export function useWallpapers(
  uid: string | null,
  authReady: boolean,
  syncedWallpaperIds: readonly string[],
) {
  const [libraryItems, setLibraryItems] = useState<LibraryWallpaperItem[]>([]);
  const [libraryLoaded, setLibraryLoaded] = useState(false);

  const [syncedMetas, setSyncedMetas] = useState<SyncedWallpaperMeta[]>([]);
  const [syncedLoaded, setSyncedLoaded] = useState(false);

  const [deviceWallpapers, setDeviceWallpapers] = useState<DeviceWallpaperRecord[]>([]);
  const [deviceLoaded, setDeviceLoaded] = useState(false);

  const [deviceOverride, setDeviceOverride] = useState<DeviceOverrideState>(() =>
    readDeviceWallpaperOverride(uid),
  );

  // Active full-image object URL cache (revoked cleanly when swapped or unmounted)
  const [activeBlobUrl, setActiveBlobUrl] = useState<string | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const setManagedBlobUrl = useCallback((blob: Blob | null) => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    if (!blob) {
      setActiveBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    activeObjectUrlRef.current = url;
    setActiveBlobUrl(url);
  }, []);

  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  // Load repo library manifest once
  useEffect(() => {
    let cancelled = false;
    fetch('/wallpapers/library/manifest.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((raw) => {
        if (cancelled) return;
        setLibraryItems(parseLibraryManifest(raw).items);
        setLibraryLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setLibraryItems([]);
          setLibraryLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh per-device override state when uid changes
  useEffect(() => {
    setDeviceOverride(readDeviceWallpaperOverride(uid));
  }, [uid]);

  // Subscribe to lightweight wallpaperMeta (never downloads full image bytes in bulk)
  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setSyncedMetas([]);
      setSyncedLoaded(false);
      setDeviceWallpapers([]);
      setDeviceLoaded(false);
      setManagedBlobUrl(null);
      return;
    }

    let cancelled = false;
    listDeviceWallpapers(uid)
      .then((list) => {
        if (!cancelled) {
          setDeviceWallpapers(list);
          setDeviceLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDeviceWallpapers([]);
          setDeviceLoaded(true);
        }
      });

    const metaQuery = query(
      collection(db, 'users', uid, 'wallpaperMeta'),
      where('ownerId', '==', uid),
      limit(MAX_SYNCED_WALLPAPERS),
    );
    const unsub = onSnapshot(
      metaQuery,
      (snap) => {
        const items: SyncedWallpaperMeta[] = snap.docs
          .map((d) => {
            const r = d.data();
            return {
              id: d.id,
              ownerId: String(r.ownerId ?? uid),
              name: String(r.name ?? 'Wallpaper'),
              mime: String(r.mime ?? 'image/webp'),
              width: Number(r.width ?? 1920),
              height: Number(r.height ?? 1080),
              dominantColor: String(r.dominantColor ?? '#0b1222'),
              palette: Array.isArray(r.palette) ? r.palette.slice(0, 5).map(String) : ['#0b1222'],
              bytes: Number(r.bytes ?? 0),
              thumb: String(r.thumb ?? ''),
              createdAt: timestampToMillis(r.createdAt),
              updatedAt: timestampToMillis(r.updatedAt),
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt);

        setSyncedMetas(items);
        setSyncedLoaded(true);

        // Remove deleted or outdated synced wallpaper blobs from IndexedDB cache automatically
        const validKeys = new Set(items.map((m) => buildWallpaperCacheKey(m.id, m.updatedAt)));
        pruneSyncedCache(uid, validKeys).catch(() => {});
      },
      () => {
        setSyncedLoaded(true);
      },
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [uid, authReady, setManagedBlobUrl]);

  const updateDeviceOverride = useCallback(
    (next: DeviceOverrideState) => {
      setDeviceOverride(next);
      if (uid) {
        writeDeviceWallpaperOverride(uid, next);
      }
    },
    [uid],
  );

  // On-demand full image loader for active synced or device wallpaper (uses IndexedDB cache first)
  const loadActiveCustomBlob = useCallback(
    async (choice: WallpaperChoice) => {
      if (!uid) {
        setManagedBlobUrl(null);
        return;
      }
      if (choice.type === 'device') {
        const rec = await getDeviceWallpaper(uid, choice.id);
        setManagedBlobUrl(rec?.blob ?? null);
        return;
      }
      if (choice.type === 'synced') {
        const meta = syncedMetas.find((m) => m.id === choice.id);
        if (!meta) {
          setManagedBlobUrl(null);
          return;
        }
        const cached = await getCachedSyncedBlob(uid, meta.id, meta.updatedAt);
        if (cached) {
          setManagedBlobUrl(cached);
          return;
        }
        try {
          const snap = await getDoc(doc(db, 'users', uid, 'wallpapers', meta.id));
          if (!snap.exists()) {
            setManagedBlobUrl(null);
            return;
          }
          const dataUrl = String(snap.data().data ?? '');
          if (!dataUrl) {
            setManagedBlobUrl(null);
            return;
          }
          const blob = await dataUrlToBlob(dataUrl, meta.mime);
          await putCachedSyncedBlob(uid, meta.id, meta.updatedAt, blob);
          setManagedBlobUrl(blob);
        } catch {
          setManagedBlobUrl(null);
        }
        return;
      }
      setManagedBlobUrl(null);
    },
    [uid, syncedMetas, setManagedBlobUrl],
  );

  const uploadWallpaper = useCallback(
    async (
      file: Blob,
      rawName: string,
      storage: 'synced' | 'device',
    ): Promise<UploadWallpaperResult> => {
      if (!uid) return { ok: false, error: 'Sign in required.' };
      const cleanName = rawName.replace(/\.[^.]+$/, '').trim().slice(0, 60) || 'Custom wallpaper';

      if (storage === 'synced') {
        const currentCount = Math.max(syncedMetas.length, syncedWallpaperIds.length);
        const check = canAddSyncedWallpaper(currentCount);
        if (!check.allowed) {
          return { ok: false, error: check.reason, needsDeviceOnlyFallback: true };
        }
      }

      const processed = await processImageFileForStorage(file, storage);
      if (processed.ok === false) {
        return {
          ok: false,
          error: processed.message,
          needsDeviceOnlyFallback: processed.reason === 'too-large',
        };
      }

      const extracted = await extractPaletteFromImageUrl(processed.thumbDataUrl);
      const dominantColor = extracted?.dominantColor ?? '#0b1222';
      const palette = extracted?.swatches ?? [dominantColor];
      const id = makeWallpaperId();
      const now = Date.now();

      if (storage === 'device') {
        const record: DeviceWallpaperRecord = {
          id,
          ownerId: uid,
          name: cleanName,
          mime: processed.mime,
          width: processed.width,
          height: processed.height,
          dominantColor,
          palette,
          bytes: processed.bytes,
          blob: processed.blob,
          thumb: processed.thumbDataUrl,
          createdAt: now,
          updatedAt: now,
        };
        await putDeviceWallpaper(record);
        setDeviceWallpapers((prev) => [record, ...prev]);
        return { ok: true, id, storage: 'device', dominantColor, palette };
      }

      // Synced upload: atomic batch updating users/{uid}.syncedWallpaperIds (<=8),
      // wallpaperMeta/{id}, and wallpapers/{id}
      const nextIds = Array.from(new Set([...syncedMetas.map((m) => m.id), id]));
      if (nextIds.length > MAX_SYNCED_WALLPAPERS) {
        return {
          ok: false,
          error: `Limit of ${MAX_SYNCED_WALLPAPERS} synced wallpapers reached.`,
          needsDeviceOnlyFallback: true,
        };
      }

      const path = `users/${uid}/wallpapers/${id}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', uid), {
          syncedWallpaperIds: nextIds,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'wallpaperMeta', id), {
          id,
          ownerId: uid,
          name: cleanName,
          mime: processed.mime,
          width: processed.width,
          height: processed.height,
          dominantColor,
          palette,
          bytes: processed.bytes,
          thumb: processed.thumbDataUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', uid, 'wallpapers', id), {
          id,
          ownerId: uid,
          name: cleanName,
          mime: processed.mime,
          width: processed.width,
          height: processed.height,
          dominantColor,
          palette,
          bytes: processed.bytes,
          thumb: processed.thumbDataUrl,
          data: processed.dataUrl!,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        // Pre-populate IndexedDB cache so this device displays immediately without re-downloading
        await putCachedSyncedBlob(uid, id, now, processed.blob);
        return { ok: true, id, storage: 'synced', dominantColor, palette };
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path, [
            'users.syncedWallpaperIds',
            'id',
            'ownerId',
            'name',
            'mime',
            'width',
            'height',
            'dominantColor',
            'palette',
            'bytes',
            'thumb',
            'data',
            'createdAt',
            'updatedAt',
          ]);
        } catch (wrapped) {
          return {
            ok: false,
            error:
              wrapped instanceof Error
                ? wrapped.message
                : 'Failed to sync wallpaper. Try "This device only".',
            needsDeviceOnlyFallback: true,
          };
        }
        return { ok: false, error: 'Failed to sync wallpaper.' };
      }
    },
    [uid, syncedMetas, syncedWallpaperIds],
  );

  const renameWallpaper = useCallback(
    async (id: string, storage: 'synced' | 'device', newName: string) => {
      if (!uid) return;
      const clean = newName.trim().slice(0, 60);
      if (!clean) return;
      if (storage === 'device') {
        await renameDeviceWallpaper(uid, id, clean);
        setDeviceWallpapers((prev) =>
          prev.map((item) => (item.id === id ? { ...item, name: clean, updatedAt: Date.now() } : item)),
        );
        return;
      }
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid, 'wallpaperMeta', id), {
        name: clean,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', uid, 'wallpapers', id), {
        name: clean,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/wallpapers/${id}`, [
          'name',
          'updatedAt',
        ]);
      }
    },
    [uid],
  );

  const deleteWallpaper = useCallback(
    async (id: string, storage: 'synced' | 'device') => {
      if (!uid) return;
      if (storage === 'device') {
        await deleteDeviceWallpaper(uid, id);
        setDeviceWallpapers((prev) => prev.filter((item) => item.id !== id));
        return;
      }
      const nextIds = syncedMetas.map((m) => m.id).filter((existingId) => existingId !== id);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid, 'wallpaperMeta', id));
      batch.delete(doc(db, 'users', uid, 'wallpapers', id));
      batch.update(doc(db, 'users', uid), {
        syncedWallpaperIds: nextIds,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/wallpapers/${id}`, [
          'syncedWallpaperIds',
          'updatedAt',
        ]);
      }
      await deleteSyncedCacheById(uid, id);
    },
    [uid, syncedMetas],
  );

  const deleteAllMyWallpapers = useCallback(async () => {
    if (!uid) return;
    if (syncedMetas.length > 0 || syncedWallpaperIds.length > 0) {
      const ids = Array.from(new Set([...syncedMetas.map((m) => m.id), ...syncedWallpaperIds]));
      const batch = writeBatch(db);
      for (const id of ids) {
        batch.delete(doc(db, 'users', uid, 'wallpaperMeta', id));
        batch.delete(doc(db, 'users', uid, 'wallpapers', id));
      }
      batch.update(doc(db, 'users', uid), {
        syncedWallpaperIds: [],
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/wallpapers`, [
          'syncedWallpaperIds',
          'updatedAt',
        ]);
      }
    }
    await clearUserSyncedCache(uid);
    await clearUserDeviceWallpapers(uid);
    setDeviceWallpapers([]);
    setManagedBlobUrl(null);
  }, [uid, syncedMetas, syncedWallpaperIds, setManagedBlobUrl]);

  const availableSyncedIds = useMemo(() => new Set(syncedMetas.map((m) => m.id)), [syncedMetas]);
  const availableDeviceIds = useMemo(
    () => new Set(deviceWallpapers.map((d) => d.id)),
    [deviceWallpapers],
  );
  const availableLibraryIds = useMemo(() => new Set(libraryItems.map((l) => l.id)), [libraryItems]);

  return {
    libraryItems,
    libraryLoaded,
    syncedMetas,
    syncedLoaded,
    deviceWallpapers,
    deviceLoaded,
    deviceOverride,
    updateDeviceOverride,
    activeBlobUrl,
    loadActiveCustomBlob,
    uploadWallpaper,
    renameWallpaper,
    deleteWallpaper,
    deleteAllMyWallpapers,
    availableSyncedIds,
    availableDeviceIds,
    availableLibraryIds,
    syncedCount: syncedMetas.length,
    syncedLimit: MAX_SYNCED_WALLPAPERS,
  };
}
