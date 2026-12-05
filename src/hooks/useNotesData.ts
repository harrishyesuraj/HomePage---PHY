import { useCallback, useEffect, useState } from 'react';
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
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { timestampOrNullToMillis, timestampToMillis } from '../lib/firestoreWrites';
import type { NoteItem } from '../types';

export function useNotesData(uid: string | null, authReady: boolean, enabled: boolean) {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!authReady || !uid || !enabled) {
      setNotes([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = query(
      collection(db, 'users', uid, 'notes'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: NoteItem[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: String(x.id ?? d.id),
              ownerId: String(x.ownerId ?? uid),
              title: String(x.title ?? ''),
              content: String(x.content ?? ''),
              isPinned: Boolean(x.isPinned),
              createdAt: timestampToMillis(x.createdAt),
              updatedAt: timestampToMillis(x.updatedAt),
              deletedAt: timestampOrNullToMillis(x.deletedAt),
            };
          })
          .filter((n) => n.deletedAt === null)
          .sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return b.updatedAt - a.updatedAt;
          });
        setNotes(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );
    return unsub;
  }, [uid, authReady, enabled]);

  const addNote = useCallback(async () => {
    if (!uid) return '';
    const id = crypto.randomUUID();
    try {
      await setDoc(doc(db, 'users', uid, 'notes', id), {
        id,
        ownerId: uid,
        title: 'Untitled note',
        content: '',
        isPinned: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        deletedAt: null,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/notes/${id}`);
    }
    return id;
  }, [uid]);

  const updateNote = useCallback(
    async (id: string, patch: { title?: string; content?: string; isPinned?: boolean }) => {
      if (!uid) return;
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.title !== undefined) payload.title = patch.title.slice(0, 200);
      if (patch.content !== undefined) payload.content = patch.content.slice(0, 50000);
      if (patch.isPinned !== undefined) payload.isPinned = patch.isPinned;
      try {
        await updateDoc(doc(db, 'users', uid, 'notes', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notes/${id}`);
      }
    },
    [uid],
  );

  const softDeleteNote = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'notes', id), {
          deletedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notes/${id}`);
      }
    },
    [uid],
  );

  return { notes, loading, addNote, updateNote, softDeleteNote };
}
