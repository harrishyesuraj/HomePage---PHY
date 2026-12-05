import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  commitImportBatch,
  createDefaultUserProfile,
  timestampOrNullToMillis,
  timestampToMillis,
  writeGoogleAppOrder,
  writeLegacyMigrated,
  writeManualCity,
  writeUserPreferences,
} from '../lib/firestoreWrites';
import {
  commitChromeSyncPreview,
  ensureFolderPathOps,
  readLatestChromeSnapshot,
  uploadChromeSnapshot as writeChromeSnapshot,
} from '../lib/chromeSyncWrites';
import { resolveSiteFavicon } from '../lib/faviconClient';
import { DEFAULT_GOOGLE_APP_ORDER } from '../data/googleApps';
import { ensureHttpUrl, normalizeUrl } from '../utils/urlAndBookmarks';
import { splitFolderPath } from '../utils/chromeBranchSync';
import type {
  AccentColor,
  BookmarkBaseSnapshot,
  BookmarkItem,
  ChromeSnapshotPayload,
  ChromeSyncPreview,
  ConflictChoice,
  CustomAppItem,
  FolderBaseSnapshot,
  FolderItem,
  ImportedBookmarkEntry,
  SearchProvider,
  UserProfile,
  WallpaperPreset,
} from '../types';

const MAX_SYNC_DOCS = 5000;

function parseBookmarkBase(raw: unknown): BookmarkBaseSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.title === 'string' && typeof r.url === 'string' && typeof r.folderPath === 'string') {
    return { title: r.title, url: r.url, folderPath: r.folderPath };
  }
  return null;
}

function parseFolderBase(raw: unknown): FolderBaseSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.name === 'string' && typeof r.folderPath === 'string') {
    return { name: r.name, folderPath: r.folderPath };
  }
  return null;
}

export function useUserData(uid: string | null, authReady: boolean) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [allBookmarks, setAllBookmarks] = useState<BookmarkItem[]>([]);
  const [allFolders, setAllFolders] = useState<FolderItem[]>([]);
  const [allCustomApps, setAllCustomApps] = useState<CustomAppItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const profileBootstrappedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setProfile(null);
      setAllBookmarks([]);
      setAllFolders([]);
      setAllCustomApps([]);
      setLoading(false);
      profileBootstrappedRef.current = null;
      return;
    }

    setLoading(true);
    setSyncError(null);
    let readyCount = 0;
    const seenReady = new Set<string>();
    const markReady = (key: string) => {
      if (!seenReady.has(key)) {
        seenReady.add(key);
        readyCount++;
        if (readyCount >= 4) setLoading(false);
      }
    };

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) {
          if (profileBootstrappedRef.current !== uid) {
            profileBootstrappedRef.current = uid;
            createDefaultUserProfile(uid).catch((err) => {
              setSyncError(err instanceof Error ? err.message : 'Failed to initialize profile.');
            });
          }
          setProfile({
            uid,
            accentColor: 'indigo',
            useCelsius: true,
            showClock: true,
            showGreeting: true,
            showNotes: false,
            showSearch: false,
            searchProvider: 'google',
            googleAppOrder: DEFAULT_GOOGLE_APP_ORDER,
            manualCity: '',
            manualLat: null,
            manualLon: null,
            legacyMigrated: false,
            lastChromeSyncAt: null,
            openLinksInNewTab: false,
            saveRecentPrompts: false,
            showWallpaperTuning: false,
            wallpaperPreset: 'midnight',
            glassOpacity: 72,
            hiddenAiAgentIds: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
        } else {
          const d = snap.data();
          const rawOpacity = typeof d.glassOpacity === 'number' ? d.glassOpacity : 72;
          setProfile({
            uid: String(d.uid ?? uid),
            accentColor: (d.accentColor as AccentColor) ?? 'indigo',
            useCelsius: Boolean(d.useCelsius ?? true),
            showClock: Boolean(d.showClock ?? true),
            showGreeting: Boolean(d.showGreeting ?? true),
            showNotes: Boolean(d.showNotes ?? false),
            showSearch: Boolean(d.showSearch ?? false),
            searchProvider: (d.searchProvider as SearchProvider) ?? 'google',
            googleAppOrder: Array.isArray(d.googleAppOrder)
              ? d.googleAppOrder.filter((x): x is string => typeof x === 'string')
              : DEFAULT_GOOGLE_APP_ORDER,
            manualCity: typeof d.manualCity === 'string' ? d.manualCity : '',
            manualLat: typeof d.manualLat === 'number' ? d.manualLat : null,
            manualLon: typeof d.manualLon === 'number' ? d.manualLon : null,
            legacyMigrated: Boolean(d.legacyMigrated ?? false),
            lastChromeSyncAt: timestampOrNullToMillis(d.lastChromeSyncAt),
            openLinksInNewTab: Boolean(d.openLinksInNewTab ?? false),
            saveRecentPrompts: Boolean(d.saveRecentPrompts ?? false),
            showWallpaperTuning: Boolean(d.showWallpaperTuning ?? false),
            wallpaperPreset: (['midnight', 'aurora', 'ocean', 'ember', 'graphite'].includes(
              String(d.wallpaperPreset),
            )
              ? (d.wallpaperPreset as WallpaperPreset)
              : 'midnight'),
            glassOpacity: Math.min(95, Math.max(40, rawOpacity)),
            hiddenAiAgentIds: Array.isArray(d.hiddenAiAgentIds)
              ? d.hiddenAiAgentIds.filter((x): x is string => typeof x === 'string')
              : [],
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
          });
        }
        markReady('profile');
      },
      (err) => {
        setSyncError('Unable to sync profile settings.');
        setLoading(false);
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      },
    );

    const unsubBookmarks = onSnapshot(
      query(collection(db, 'users', uid, 'bookmarks'), where('ownerId', '==', uid), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items: BookmarkItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId ?? uid),
            title: String(d.title ?? ''),
            url: String(d.url ?? ''),
            normalizedUrl: String(d.normalizedUrl ?? ''),
            folderId: typeof d.folderId === 'string' ? d.folderId : '',
            faviconUrl: typeof d.faviconUrl === 'string' ? d.faviconUrl : '',
            order: typeof d.order === 'number' ? d.order : 0,
            source: d.source === 'chrome' ? 'chrome' : 'local',
            chromeId: typeof d.chromeId === 'string' ? d.chromeId : '',
            base: parseBookmarkBase(d.base),
            userModified: Boolean(d.userModified ?? false),
            dismissed: Boolean(d.dismissed ?? false),
            conflict: parseBookmarkBase(d.conflict),
            removedInChrome: Boolean(d.removedInChrome ?? false),
            lastSyncedAt: timestampOrNullToMillis(d.lastSyncedAt),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
            deletedAt: timestampOrNullToMillis(d.deletedAt),
          };
        });
        setAllBookmarks(items);
        markReady('bookmarks');
      },
      (err) => {
        setSyncError('Unable to sync bookmarks.');
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/bookmarks`);
      },
    );

    const unsubFolders = onSnapshot(
      query(collection(db, 'users', uid, 'folders'), where('ownerId', '==', uid), limit(1000)),
      (snap) => {
        const items: FolderItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId ?? uid),
            name: String(d.name ?? ''),
            parentId: typeof d.parentId === 'string' ? d.parentId : '',
            order: typeof d.order === 'number' ? d.order : 0,
            source: d.source === 'chrome' ? 'chrome' : 'local',
            chromeId: typeof d.chromeId === 'string' ? d.chromeId : '',
            base: parseFolderBase(d.base),
            userModified: Boolean(d.userModified ?? false),
            dismissed: Boolean(d.dismissed ?? false),
            removedInChrome: Boolean(d.removedInChrome ?? false),
            lastSyncedAt: timestampOrNullToMillis(d.lastSyncedAt),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
            deletedAt: timestampOrNullToMillis(d.deletedAt),
          };
        });
        setAllFolders(items);
        markReady('folders');
      },
      (err) => {
        setSyncError('Unable to sync folders.');
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/folders`);
      },
    );

    const unsubApps = onSnapshot(
      query(collection(db, 'users', uid, 'customApps'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const items: CustomAppItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId ?? uid),
            title: String(d.title ?? ''),
            url: String(d.url ?? ''),
            iconUrl: typeof d.iconUrl === 'string' ? d.iconUrl : '',
            order: typeof d.order === 'number' ? d.order : 0,
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
            deletedAt: timestampOrNullToMillis(d.deletedAt),
          };
        });
        setAllCustomApps(items);
        markReady('customApps');
      },
      (err) => {
        setSyncError('Unable to sync custom apps.');
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/customApps`);
      },
    );

    return () => {
      unsubProfile();
      unsubBookmarks();
      unsubFolders();
      unsubApps();
    };
  }, [uid, authReady]);

  // Visible active bookmarks (excludes both deletedAt and dismissed Chrome tombstones)
  const bookmarks = useMemo(
    () => allBookmarks.filter((b) => b.deletedAt === null && !b.dismissed),
    [allBookmarks],
  );
  const dismissedChromeBookmarks = useMemo(
    () =>
      allBookmarks
        .filter((b) => b.source === 'chrome' && b.deletedAt === null && b.dismissed)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [allBookmarks],
  );
  const folders = useMemo(
    () =>
      allFolders
        .filter((f) => f.deletedAt === null && !f.dismissed)
        .sort((a, b) => a.order - b.order),
    [allFolders],
  );
  const customApps = useMemo(
    () => allCustomApps.filter((a) => a.deletedAt === null).sort((a, b) => a.order - b.order),
    [allCustomApps],
  );

  // Local-only bookmark creation (never pushed to Chrome)
  const addBookmark = useCallback(
    async (input: { title: string; url: string; folderId?: string }) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const normalizedUrl = normalizeUrl(safeUrl);
      const id = crypto.randomUUID();
      const nextOrder = allBookmarks.reduce((m, b) => Math.max(m, b.order), 0) + 1;
      try {
        await setDoc(doc(db, 'users', uid, 'bookmarks', id), {
          id,
          ownerId: uid,
          title: (input.title.trim() || safeUrl).slice(0, 300),
          url: safeUrl.slice(0, 2048),
          normalizedUrl: normalizedUrl.slice(0, 2048),
          folderId: (input.folderId ?? '').slice(0, 128),
          faviconUrl: '',
          order: nextOrder,
          source: 'local',
          chromeId: '',
          base: null,
          userModified: false,
          dismissed: false,
          conflict: null,
          removedInChrome: false,
          lastSyncedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/bookmarks/${id}`);
      }
      resolveSiteFavicon(safeUrl).then((iconUrl) => {
        if (!iconUrl) return;
        updateDoc(doc(db, 'users', uid, 'bookmarks', id), {
          faviconUrl: iconUrl.slice(0, 2048),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      });
    },
    [uid, allBookmarks],
  );

  // Editing title/url/folder on a Chrome-sourced item automatically sets userModified = true
  const updateBookmark = useCallback(
    async (id: string, patch: { title?: string; url?: string; folderId?: string; faviconUrl?: string }) => {
      if (!uid) return;
      const existing = allBookmarks.find((b) => b.id === id);
      const isUserEdit =
        patch.title !== undefined || patch.url !== undefined || patch.folderId !== undefined;
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 300);
      if (patch.url !== undefined) {
        const safeUrl = ensureHttpUrl(patch.url);
        if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
        payload.url = safeUrl.slice(0, 2048);
        payload.normalizedUrl = normalizeUrl(safeUrl).slice(0, 2048);
      }
      if (patch.folderId !== undefined) payload.folderId = patch.folderId.slice(0, 128);
      if (patch.faviconUrl !== undefined) payload.faviconUrl = patch.faviconUrl.slice(0, 2048);
      if (existing?.source === 'chrome' && isUserEdit) {
        payload.userModified = true;
      }
      try {
        await updateDoc(doc(db, 'users', uid, 'bookmarks', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${id}`);
      }
    },
    [uid, allBookmarks],
  );

  // Deleting a Chrome-sourced bookmark sets dismissed: true (tombstone so sync won't bring it back);
  // Deleting a local bookmark sets deletedAt: serverTimestamp().
  const softDeleteBookmarks = useCallback(
    async (ids: string[]) => {
      if (!uid || ids.length === 0) return;
      const byId = new Map<string, BookmarkItem>(allBookmarks.map((b) => [b.id, b]));
      const CHUNK = 400;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + CHUNK)) {
          const item = byId.get(id);
          if (item?.source === 'chrome') {
            batch.update(doc(db, 'users', uid, 'bookmarks', id), {
              dismissed: true,
              conflict: null,
              removedInChrome: false,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.update(doc(db, 'users', uid, 'bookmarks', id), {
              deletedAt: serverTimestamp(),
              dismissed: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks`);
        }
      }
    },
    [uid, allBookmarks],
  );

  const restoreDismissedBookmark = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'bookmarks', id), {
          dismissed: false,
          deletedAt: null,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${id}`);
      }
    },
    [uid],
  );

  const applyChromeVersionToBookmark = useCallback(
    async (bm: BookmarkItem, target: BookmarkBaseSnapshot) => {
      if (!uid) return;
      const folderLookup = new Map<string, string>();
      for (const f of folders) folderLookup.set(`${f.parentId}::${f.name.toLowerCase()}`, f.id);
      const nextOrderRef = { value: folders.reduce((m, f) => Math.max(m, f.order), 0) + 1 };
      const pendingFolders: Array<{ id: string; name: string; parentId: string; order: number; fullPath: string }> = [];
      const targetFolderId = ensureFolderPathOps(
        splitFolderPath(target.folderPath),
        folderLookup,
        nextOrderRef,
        pendingFolders,
      );

      const batch = writeBatch(db);
      for (const f of pendingFolders) {
        batch.set(doc(db, 'users', uid, 'folders', f.id), {
          id: f.id,
          ownerId: uid,
          name: f.name,
          parentId: f.parentId,
          order: f.order,
          source: 'chrome',
          chromeId: '',
          base: { name: f.name, folderPath: f.fullPath },
          userModified: false,
          dismissed: false,
          removedInChrome: false,
          lastSyncedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      }
      batch.update(doc(db, 'users', uid, 'bookmarks', bm.id), {
        title: target.title.slice(0, 300),
        url: target.url.slice(0, 2048),
        normalizedUrl: normalizeUrl(target.url).slice(0, 2048),
        folderId: targetFolderId,
        base: target,
        userModified: false,
        conflict: null,
        removedInChrome: false,
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${bm.id}`);
      }
    },
    [uid, folders],
  );

  const resetBookmarkToChrome = useCallback(
    async (id: string) => {
      const bm = allBookmarks.find((b) => b.id === id);
      if (!bm || bm.source !== 'chrome' || !bm.base) return;
      await applyChromeVersionToBookmark(bm, bm.base);
    },
    [allBookmarks, applyChromeVersionToBookmark],
  );

  const resolveBookmarkConflict = useCallback(
    async (id: string, choice: ConflictChoice) => {
      if (!uid) return;
      const bm = allBookmarks.find((b) => b.id === id);
      if (!bm || !bm.conflict) return;
      if (choice === 'take-chrome') {
        await applyChromeVersionToBookmark(bm, bm.conflict);
      } else {
        // Keep mine: update base to Chrome's version so we don't re-flag the same Chrome edit
        try {
          await updateDoc(doc(db, 'users', uid, 'bookmarks', id), {
            base: bm.conflict,
            conflict: null,
            userModified: true,
            lastSyncedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${id}`);
        }
      }
    },
    [uid, allBookmarks, applyChromeVersionToBookmark],
  );

  const moveBookmarks = useCallback(
    async (ids: string[], folderId: string) => {
      if (!uid || ids.length === 0) return;
      const byId = new Map<string, BookmarkItem>(allBookmarks.map((b) => [b.id, b]));
      const CHUNK = 400;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + CHUNK)) {
          const item = byId.get(id);
          batch.update(doc(db, 'users', uid, 'bookmarks', id), {
            folderId: folderId.slice(0, 128),
            ...(item?.source === 'chrome' ? { userModified: true } : {}),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks`);
        }
      }
    },
    [uid, allBookmarks],
  );

  const addFolder = useCallback(
    async (name: string, parentId = '') => {
      if (!uid) return '';
      const trimmed = name.trim().slice(0, 150);
      if (!trimmed) throw new Error('Folder name is required.');
      const id = crypto.randomUUID();
      const nextOrder = allFolders.reduce((m, f) => Math.max(m, f.order), 0) + 1;
      try {
        await setDoc(doc(db, 'users', uid, 'folders', id), {
          id,
          ownerId: uid,
          name: trimmed,
          parentId: parentId.slice(0, 128),
          order: nextOrder,
          source: 'local',
          chromeId: '',
          base: null,
          userModified: false,
          dismissed: false,
          removedInChrome: false,
          lastSyncedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/folders/${id}`);
      }
      return id;
    },
    [uid, allFolders],
  );

  const renameFolder = useCallback(
    async (id: string, name: string) => {
      if (!uid) return;
      const trimmed = name.trim().slice(0, 150);
      if (!trimmed) return;
      const existing = allFolders.find((f) => f.id === id);
      try {
        await updateDoc(doc(db, 'users', uid, 'folders', id), {
          name: trimmed,
          ...(existing?.source === 'chrome' ? { userModified: true } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/folders/${id}`);
      }
    },
    [uid, allFolders],
  );

  const softDeleteFolder = useCallback(
    async (id: string) => {
      if (!uid) return;
      const target = folders.find((f) => f.id === id);
      const fallbackParent = target?.parentId ?? '';
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid, 'folders', id), {
        deletedAt: serverTimestamp(),
        dismissed: target?.source === 'chrome',
        updatedAt: serverTimestamp(),
      });
      for (const child of folders.filter((f) => f.parentId === id)) {
        batch.update(doc(db, 'users', uid, 'folders', child.id), {
          parentId: fallbackParent,
          ...(child.source === 'chrome' ? { userModified: true } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      for (const bm of bookmarks.filter((b) => b.folderId === id)) {
        batch.update(doc(db, 'users', uid, 'bookmarks', bm.id), {
          folderId: fallbackParent,
          ...(bm.source === 'chrome' ? { userModified: true } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/folders/${id}`);
      }
    },
    [uid, folders, bookmarks],
  );

  const addCustomApp = useCallback(
    async (input: { title: string; url: string }) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const id = crypto.randomUUID();
      const nextOrder = customApps.reduce((m, a) => Math.max(m, a.order), 0) + 1;
      try {
        await setDoc(doc(db, 'users', uid, 'customApps', id), {
          id,
          ownerId: uid,
          title: (input.title.trim() || safeUrl).slice(0, 80),
          url: safeUrl.slice(0, 2048),
          iconUrl: '',
          order: nextOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/customApps/${id}`);
      }
      resolveSiteFavicon(safeUrl).then((iconUrl) => {
        if (!iconUrl) return;
        updateDoc(doc(db, 'users', uid, 'customApps', id), {
          iconUrl: iconUrl.slice(0, 2048),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      });
    },
    [uid, customApps],
  );

  const updateCustomApp = useCallback(
    async (id: string, input: { title: string; url: string }) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const prev = customApps.find((a) => a.id === id);
      const urlChanged = prev && prev.url !== safeUrl;
      try {
        await updateDoc(doc(db, 'users', uid, 'customApps', id), {
          title: (input.title.trim() || safeUrl).slice(0, 80),
          url: safeUrl.slice(0, 2048),
          ...(urlChanged ? { iconUrl: '' } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/customApps/${id}`);
      }
      if (urlChanged) {
        resolveSiteFavicon(safeUrl).then((iconUrl) => {
          if (!iconUrl) return;
          updateDoc(doc(db, 'users', uid, 'customApps', id), {
            iconUrl: iconUrl.slice(0, 2048),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        });
      }
    },
    [uid, customApps],
  );

  const softDeleteCustomApp = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'customApps', id), {
          deletedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/customApps/${id}`);
      }
    },
    [uid],
  );

  const reorderCustomApps = useCallback(
    async (orderedIds: string[]) => {
      if (!uid) return;
      const batch = writeBatch(db);
      orderedIds.forEach((id, index) => {
        batch.update(doc(db, 'users', uid, 'customApps', id), {
          order: index + 1,
          updatedAt: serverTimestamp(),
        });
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/customApps`);
      }
    },
    [uid],
  );

  const importBookmarks = useCallback(
    async (entries: ImportedBookmarkEntry[]) => {
      if (!uid) return { addedBookmarks: 0, addedFolders: 0 };
      const startOrder = allBookmarks.reduce((m, b) => Math.max(m, b.order), 0) + 1;
      return commitImportBatch(uid, entries, allFolders, startOrder);
    },
    [uid, allBookmarks, allFolders],
  );

  const applyChromeSync = useCallback(
    async (preview: ChromeSyncPreview, conflictChoices: Record<string, ConflictChoice>) => {
      if (!uid) return { added: 0, updated: 0, conflictsKept: 0, conflictsTaken: 0, removedMarked: 0 };
      const startOrder = allBookmarks.reduce((m, b) => Math.max(m, b.order), 0) + 1;
      return commitChromeSyncPreview({
        uid,
        preview,
        conflictChoices,
        existingFolders: allFolders,
        startingBookmarkOrder: startOrder,
      });
    },
    [uid, allBookmarks, allFolders],
  );

  const fetchLatestChromeSnapshot = useCallback(
    () => (uid ? readLatestChromeSnapshot(uid) : Promise.resolve(null)),
    [uid],
  );

  const uploadChromeSnapshot = useCallback(
    (payload: ChromeSnapshotPayload) => {
      if (!uid) return Promise.reject(new Error('Sign in required to upload a snapshot.'));
      return writeChromeSnapshot(uid, payload);
    },
    [uid],
  );

  return {
    profile,
    bookmarks,
    allBookmarks,
    dismissedChromeBookmarks,
    folders,
    allFolders,
    customApps,
    loading,
    syncError,
    updatePreferences: (patch: Parameters<typeof writeUserPreferences>[1]) =>
      uid ? writeUserPreferences(uid, patch) : Promise.resolve(),
    updateGoogleAppOrder: (order: string[]) =>
      uid ? writeGoogleAppOrder(uid, order) : Promise.resolve(),
    updateManualCity: (city: string, lat: number | null, lon: number | null) =>
      uid ? writeManualCity(uid, city, lat, lon) : Promise.resolve(),
    markLegacyMigrated: () => (uid ? writeLegacyMigrated(uid) : Promise.resolve()),
    addBookmark,
    updateBookmark,
    softDeleteBookmarks,
    restoreDismissedBookmark,
    resetBookmarkToChrome,
    resolveBookmarkConflict,
    moveBookmarks,
    addFolder,
    renameFolder,
    softDeleteFolder,
    addCustomApp,
    updateCustomApp,
    softDeleteCustomApp,
    reorderCustomApps,
    importBookmarks,
    applyChromeSync,
    fetchLatestChromeSnapshot,
    uploadChromeSnapshot,
  };
}
