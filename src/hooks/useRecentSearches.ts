import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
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
import { timestampToMillis } from '../lib/firestoreWrites';
import { MAX_RECENT_SEARCHES, mergeRecentSearchList } from '../utils/searchExtras';
import type { RecentSearchItem } from '../types';

/**
 * Per-user opt-in recent search history (`users/{uid}/recentSearches`).
 * - When `enabled` (`saveRecentSearches`) is false, nothing is subscribed or written.
 * - `clearAllRecentSearches` still works even when disabled (for Settings "Delete all").
 */
export function useRecentSearches(uid: string | null, authReady: boolean, enabled: boolean) {
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>([]);

  useEffect(() => {
    if (!authReady || !uid || !enabled) {
      setRecentSearches([]);
      return;
    }

    const q = query(
      collection(db, 'users', uid, 'recentSearches'),
      where('ownerId', '==', uid),
      limit(50),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: RecentSearchItem[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: String(d.ownerId ?? uid),
              text: String(d.text ?? ''),
              normalizedText: String(d.normalizedText ?? String(d.text ?? '').toLowerCase()),
              engine: String(d.engine ?? 'google'),
              createdAt: timestampToMillis(d.createdAt),
              updatedAt: timestampToMillis(d.updatedAt),
            };
          })
          .filter((item) => item.text.length > 0)
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, MAX_RECENT_SEARCHES);
        setRecentSearches(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/recentSearches`);
      },
    );

    return unsub;
  }, [uid, authReady, enabled]);

  const recordSearch = useCallback(
    async (text: string, engine: string) => {
      if (!uid || !enabled) return;
      const cleanText = text.trim().slice(0, 200);
      if (!cleanText) return;
      const cleanEngine = (engine.trim() || 'google').slice(0, 40);
      const now = Date.now();
      const newId = crypto.randomUUID();

      const merged = mergeRecentSearchList(recentSearches, {
        id: newId,
        ownerId: uid,
        text: cleanText,
        engine: cleanEngine,
        now,
      });

      try {
        if (merged.updatedExistingId) {
          await updateDoc(doc(db, 'users', uid, 'recentSearches', merged.updatedExistingId), {
            text: cleanText,
            engine: cleanEngine,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'recentSearches', newId), {
            id: newId,
            ownerId: uid,
            text: cleanText,
            normalizedText: cleanText.toLowerCase(),
            engine: cleanEngine,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (merged.evictedIds.length > 0) {
          const batch = writeBatch(db);
          for (const evictId of merged.evictedIds) {
            batch.delete(doc(db, 'users', uid, 'recentSearches', evictId));
          }
          await batch.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/recentSearches`);
      }
    },
    [uid, enabled, recentSearches],
  );

  const removeRecentSearch = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'users', uid, 'recentSearches', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/recentSearches/${id}`);
      }
    },
    [uid],
  );

  const clearAllRecentSearches = useCallback(async () => {
    if (!uid) return;
    try {
      const q = query(
        collection(db, 'users', uid, 'recentSearches'),
        where('ownerId', '==', uid),
        limit(200),
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        setRecentSearches([]);
        return;
      }
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
      setRecentSearches([]);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/recentSearches`);
    }
  }, [uid]);

  return {
    recentSearches,
    recordSearch,
    removeRecentSearch,
    clearAllRecentSearches,
  };
}
