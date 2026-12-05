import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { formatFolderPath, isAllowedHttpUrl, splitFolderPath } from '../utils/chromeBranchSync';
import { chunkSnapshotItemsForFirestore } from '../utils/extensionBridge';
import type {
  ChromeSnapshotItem,
  ChromeSnapshotPayload,
  ChromeSyncPreview,
  ConflictChoice,
  FolderItem,
} from '../types';

function normalizeStoredSnapshotItems(rawItems: unknown[]): ChromeSnapshotItem[] {
  const out: ChromeSnapshotItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const x = raw as Record<string, unknown>;
    const url = typeof x.url === 'string' ? x.url.trim() : '';
    if (!isAllowedHttpUrl(url)) continue;
    const item: ChromeSnapshotItem = {
      chromeId: String(x.chromeId ?? ''),
      title: String(x.title ?? ''),
      url,
      folderPath: Array.isArray(x.folderPath)
        ? x.folderPath.filter((p): p is string => typeof p === 'string')
        : typeof x.folderPath === 'string'
          ? splitFolderPath(x.folderPath)
          : [],
    };
    if (typeof x.dateAdded === 'number') item.dateAdded = x.dateAdded;
    if (typeof x.index === 'number') item.index = x.index;
    out.push(item);
  }
  return out;
}

/**
 * Uploads the bookmark tree read from the extension into the user's own Firestore
 * account at users/{uid}/snapshots/latest with flattened subcollection chunks
 * (users/{uid}/snapshots/latest/chunks/chunk_{i}) so even 5,000+ bookmark trees
 * stay well below Firestore's 1 MB document limit.
 */
export async function uploadChromeSnapshot(
  uid: string,
  payload: ChromeSnapshotPayload,
): Promise<{ itemCount: number; chunkCount: number; readAt: number }> {
  const metaRef = doc(db, 'users', uid, 'snapshots', 'latest');
  const readAt = typeof payload.capturedAt === 'number' ? payload.capturedAt : Date.now();
  const browserLabel = (payload.browserLabel || 'Chrome').slice(0, 80);

  // Strip oversized fields and keep only valid http(s) bookmarks
  const cleanItems: ChromeSnapshotItem[] = payload.items
    .filter((i) => isAllowedHttpUrl(i.url))
    .map((i) => {
      const compact: ChromeSnapshotItem = {
        chromeId: (i.chromeId ?? '').slice(0, 128),
        title: (i.title ?? '').trim().slice(0, 300),
        url: i.url.trim().slice(0, 2048),
        folderPath: (i.folderPath ?? []).map((p) => p.trim().slice(0, 150)).filter(Boolean),
      };
      if (typeof i.dateAdded === 'number') compact.dateAdded = i.dateAdded;
      if (typeof i.index === 'number') compact.index = i.index;
      return compact;
    });

  const chunks = chunkSnapshotItemsForFirestore(cleanItems);
  const chunkCount = chunks.length;

  // Check previous chunkCount so we can delete any stale excess chunks
  let prevChunkCount = 0;
  try {
    const prevSnap = await getDoc(metaRef);
    if (prevSnap.exists()) {
      const prev = prevSnap.data();
      if (typeof prev.chunkCount === 'number' && prev.chunkCount > 0) {
        prevChunkCount = Math.min(200, prev.chunkCount);
      }
    }
  } catch {
    // Ignore read error when checking previous count
  }

  // Write each chunk in small batches (1 chunk per batch to keep total RPC payload small)
  for (let i = 0; i < chunks.length; i += 1) {
    const batch = writeBatch(db);
    const chunkRef = doc(db, 'users', uid, 'snapshots', 'latest', 'chunks', `chunk_${i}`);
    batch.set(chunkRef, {
      ownerId: uid,
      chunkIndex: i,
      items: chunks[i],
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/snapshots/latest/chunks/chunk_${i}`);
    }
  }

  // Update metadata doc and clean up stale chunks if the new snapshot is smaller
  const metaBatch = writeBatch(db);
  metaBatch.set(metaRef, {
    ownerId: uid,
    readAt,
    itemCount: cleanItems.length,
    folderCount: typeof payload.folderCount === 'number' ? payload.folderCount : 0,
    chunkCount,
    browserLabel,
    updatedAt: serverTimestamp(),
  });
  for (let i = chunkCount; i < prevChunkCount; i += 1) {
    metaBatch.delete(doc(db, 'users', uid, 'snapshots', 'latest', 'chunks', `chunk_${i}`));
  }
  try {
    await metaBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/snapshots/latest`);
  }

  return { itemCount: cleanItems.length, chunkCount, readAt };
}

/**
 * Reads the latest cloud snapshot from users/{uid}/snapshots/latest (and reassembles
 * all subcollection chunks). Falls back to legacy users/{uid}/chromeSync/latest if present.
 */
export async function readLatestChromeSnapshot(
  uid: string,
): Promise<ChromeSnapshotPayload | null> {
  const path = `users/${uid}/snapshots/latest`;
  try {
    const metaSnap = await getDoc(doc(db, 'users', uid, 'snapshots', 'latest'));
    if (metaSnap.exists()) {
      const d = metaSnap.data();
      const chunkCount = typeof d.chunkCount === 'number' ? Math.min(200, Math.max(0, d.chunkCount)) : 0;
      const chunkPromises = Array.from({ length: chunkCount }, (_, i) =>
        getDoc(doc(db, 'users', uid, 'snapshots', 'latest', 'chunks', `chunk_${i}`)),
      );
      const chunkSnaps = await Promise.all(chunkPromises);
      const items: ChromeSnapshotItem[] = [];
      for (const cs of chunkSnaps) {
        if (!cs.exists()) continue;
        const cd = cs.data();
        if (Array.isArray(cd.items)) {
          items.push(...normalizeStoredSnapshotItems(cd.items));
        }
      }
      return {
        capturedAt: typeof d.readAt === 'number' ? d.readAt : Date.now(),
        browserLabel: typeof d.browserLabel === 'string' ? d.browserLabel : 'Chrome',
        folderCount: typeof d.folderCount === 'number' ? d.folderCount : undefined,
        items,
      };
    }

    // Legacy fallback: users/{uid}/chromeSync/latest
    const legacySnap = await getDoc(doc(db, 'users', uid, 'chromeSync', 'latest'));
    if (!legacySnap.exists()) return null;
    const ld = legacySnap.data();
    const rawItems = Array.isArray(ld.items) ? ld.items : [];
    return {
      capturedAt: typeof ld.capturedAt === 'number' ? ld.capturedAt : Date.now(),
      browserLabel: typeof ld.browserLabel === 'string' ? ld.browserLabel : 'Chrome',
      items: normalizeStoredSnapshotItems(rawItems),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function ensureFolderPathOps(
  folderPath: string[],
  folderLookup: Map<string, string>,
  nextFolderOrderRef: { value: number },
  pendingFolders: Array<{ id: string; name: string; parentId: string; order: number; fullPath: string }>,
): string {
  let parentId = '';
  const walked: string[] = [];
  for (const rawSeg of folderPath) {
    const name = rawSeg.trim().slice(0, 150);
    if (!name) continue;
    walked.push(name);
    const key = `${parentId}::${name.toLowerCase()}`;
    let folderId = folderLookup.get(key);
    if (!folderId) {
      folderId = crypto.randomUUID();
      folderLookup.set(key, folderId);
      pendingFolders.push({
        id: folderId,
        name,
        parentId,
        order: nextFolderOrderRef.value++,
        fullPath: formatFolderPath(walked).slice(0, 1024),
      });
    }
    parentId = folderId;
  }
  return parentId;
}

export async function commitChromeSyncPreview(params: {
  uid: string;
  preview: ChromeSyncPreview;
  conflictChoices: Record<string, ConflictChoice>;
  existingFolders: FolderItem[];
  startingBookmarkOrder: number;
}): Promise<{ added: number; updated: number; conflictsKept: number; conflictsTaken: number; removedMarked: number }> {
  const { uid, preview, conflictChoices, existingFolders, startingBookmarkOrder } = params;

  const activeFolders = existingFolders.filter((f) => f.deletedAt === null && !f.dismissed);
  const folderLookup = new Map<string, string>();
  for (const f of activeFolders) {
    folderLookup.set(`${f.parentId}::${f.name.toLowerCase()}`, f.id);
  }

  const nextFolderOrderRef = {
    value: activeFolders.reduce((m, f) => Math.max(m, f.order), 0) + 1,
  };
  let nextBookmarkOrder = startingBookmarkOrder;

  const pendingFolders: Array<{ id: string; name: string; parentId: string; order: number; fullPath: string }> = [];
  const pendingWrites: Array<() => { ref: ReturnType<typeof doc>; kind: 'set' | 'update'; data: Record<string, unknown> }> = [];

  // 1. New in Chrome -> add at the end of the matching folder
  for (const item of preview.toAdd) {
    const folderId = ensureFolderPathOps(
      item.folderPath,
      folderLookup,
      nextFolderOrderRef,
      pendingFolders,
    );
    const id = crypto.randomUUID();
    const order = nextBookmarkOrder++;
    pendingWrites.push(() => ({
      ref: doc(db, 'users', uid, 'bookmarks', id),
      kind: 'set',
      data: {
        id,
        ownerId: uid,
        title: item.title,
        url: item.url,
        normalizedUrl: item.normalizedUrl,
        folderId,
        faviconUrl: '',
        order,
        source: 'chrome',
        chromeId: item.chromeId,
        base: {
          title: item.title,
          url: item.url,
          folderPath: item.folderPathStr,
        },
        userModified: false,
        dismissed: false,
        conflict: null,
        removedInChrome: false,
        lastSyncedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        deletedAt: null,
      },
    }));
  }

  // 2. Changed in Chrome, user did NOT modify -> update to Chrome's version
  for (const item of preview.toAutoUpdate) {
    const folderId = ensureFolderPathOps(
      item.folderPath,
      folderLookup,
      nextFolderOrderRef,
      pendingFolders,
    );
    pendingWrites.push(() => ({
      ref: doc(db, 'users', uid, 'bookmarks', item.bookmark.id),
      kind: 'update',
      data: {
        title: item.incoming.title,
        url: item.incoming.url,
        normalizedUrl: item.normalizedUrl,
        folderId,
        chromeId: item.incomingChromeId,
        base: item.incoming,
        userModified: false,
        conflict: null,
        removedInChrome: false,
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    }));
  }

  // 3. Conflicts (changed in Chrome AND edited by user)
  let conflictsKept = 0;
  let conflictsTaken = 0;
  for (const item of preview.conflicts) {
    const choice = conflictChoices[item.bookmark.id] ?? 'keep-mine';
    if (choice === 'take-chrome') {
      conflictsTaken++;
      const folderId = ensureFolderPathOps(
        item.folderPath,
        folderLookup,
        nextFolderOrderRef,
        pendingFolders,
      );
      pendingWrites.push(() => ({
        ref: doc(db, 'users', uid, 'bookmarks', item.bookmark.id),
        kind: 'update',
        data: {
          title: item.incoming.title,
          url: item.incoming.url,
          normalizedUrl: item.normalizedUrl,
          folderId,
          chromeId: item.incomingChromeId,
          base: item.incoming,
          userModified: false,
          conflict: null,
          removedInChrome: false,
          lastSyncedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    } else {
      // Keep user's copy by default and flag "Chrome has a newer version"
      conflictsKept++;
      pendingWrites.push(() => ({
        ref: doc(db, 'users', uid, 'bookmarks', item.bookmark.id),
        kind: 'update',
        data: {
          chromeId: item.incomingChromeId,
          conflict: item.incoming,
          removedInChrome: false,
          lastSyncedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      }));
    }
  }

  // 4. Removed in Chrome -> keep in dashboard, mark "No longer in Chrome"
  for (const bm of preview.removedInChrome) {
    pendingWrites.push(() => ({
      ref: doc(db, 'users', uid, 'bookmarks', bm.id),
      kind: 'update',
      data: {
        removedInChrome: true,
        conflict: null,
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    }));
  }

  // 5. Previously removed in Chrome, now present again -> clear flag
  for (const bm of preview.restoredInChrome) {
    pendingWrites.push(() => ({
      ref: doc(db, 'users', uid, 'bookmarks', bm.id),
      kind: 'update',
      data: {
        removedInChrome: false,
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    }));
  }

  // Combine folder creations first, then bookmark writes, then profile lastChromeSyncAt
  const allOps: Array<{ ref: ReturnType<typeof doc>; kind: 'set' | 'update'; data: Record<string, unknown> }> = [
    ...pendingFolders.map((f) => ({
      ref: doc(db, 'users', uid, 'folders', f.id),
      kind: 'set' as const,
      data: {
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
      },
    })),
    ...pendingWrites.map((fn) => fn()),
    {
      ref: doc(db, 'users', uid),
      kind: 'update',
      data: {
        lastChromeSyncAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    },
  ];

  const CHUNK = 400;
  for (let i = 0; i < allOps.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of allOps.slice(i, i + CHUNK)) {
      if (op.kind === 'set') batch.set(op.ref, op.data);
      else batch.update(op.ref, op.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/bookmarks`);
    }
  }

  return {
    added: preview.toAdd.length,
    updated: preview.toAutoUpdate.length,
    conflictsKept,
    conflictsTaken,
    removedMarked: preview.removedInChrome.length,
  };
}
