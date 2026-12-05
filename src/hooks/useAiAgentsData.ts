import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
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
import { timestampOrNullToMillis, timestampToMillis } from '../lib/firestoreWrites';
import { resolveSiteFavicon } from '../lib/faviconClient';
import { ensureHttpUrl } from '../utils/urlAndBookmarks';
import { DEFAULT_AI_AGENTS } from '../data/aiAgents';
import { agentSupportsPrefill } from '../utils/aiAgentLinks';
import type { AiAgentView, CustomAiAgentItem, RecentPromptItem } from '../types';

export function useAiAgentsData(
  uid: string | null,
  authReady: boolean,
  hiddenBuiltInIds: string[],
  saveRecentPrompts: boolean,
) {
  const [customAgents, setCustomAgents] = useState<CustomAiAgentItem[]>([]);
  const [recentPrompts, setRecentPrompts] = useState<RecentPromptItem[]>([]);

  useEffect(() => {
    if (!authReady || !uid) {
      setCustomAgents([]);
      return;
    }

    const q = query(
      collection(db, 'users', uid, 'aiAgents'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CustomAiAgentItem[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: String(x.id ?? d.id),
              ownerId: String(x.ownerId ?? uid),
              name: String(x.name ?? ''),
              url: String(x.url ?? ''),
              newChatUrl: String(x.newChatUrl ?? x.url ?? ''),
              promptUrlTemplate: String(x.promptUrlTemplate ?? ''),
              iconUrl: String(x.iconUrl ?? ''),
              order: typeof x.order === 'number' ? x.order : 0,
              createdAt: timestampToMillis(x.createdAt),
              updatedAt: timestampToMillis(x.updatedAt),
              deletedAt: timestampOrNullToMillis(x.deletedAt),
            };
          })
          .filter((a) => a.deletedAt === null)
          .sort((a, b) => a.order - b.order);
        setCustomAgents(list);
      },
      () => {
        // Non-blocking: built-in agents always remain available
      },
    );

    return unsub;
  }, [uid, authReady]);

  useEffect(() => {
    if (!authReady || !uid || !saveRecentPrompts) {
      setRecentPrompts([]);
      return;
    }

    const q = query(
      collection(db, 'users', uid, 'recentPrompts'),
      where('ownerId', '==', uid),
      limit(30),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: RecentPromptItem[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: String(x.id ?? d.id),
              ownerId: String(x.ownerId ?? uid),
              agentId: String(x.agentId ?? ''),
              agentName: String(x.agentName ?? ''),
              prompt: String(x.prompt ?? ''),
              createdAt: timestampToMillis(x.createdAt),
              updatedAt: timestampToMillis(x.updatedAt),
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setRecentPrompts(list);
      },
      () => {},
    );

    return unsub;
  }, [uid, authReady, saveRecentPrompts]);

  const visibleAgents = useMemo<AiAgentView[]>(() => {
    const hiddenSet = new Set(hiddenBuiltInIds);
    const builtIn: AiAgentView[] = DEFAULT_AI_AGENTS.filter((a) => !hiddenSet.has(a.id)).map(
      (a) => ({
        id: a.id,
        name: a.name,
        url: a.url,
        newChatUrl: a.newChatUrl,
        promptUrlTemplate: a.promptUrlTemplate,
        supportsPrefill: agentSupportsPrefill(a.promptUrlTemplate),
        iconSrc: a.iconSrc,
        invertOnDark: a.invertOnDark,
        isBuiltIn: true,
      }),
    );

    const custom: AiAgentView[] = customAgents.map((a) => ({
      id: a.id,
      name: a.name,
      url: a.url,
      newChatUrl: a.newChatUrl || a.url,
      promptUrlTemplate: a.promptUrlTemplate,
      supportsPrefill: agentSupportsPrefill(a.promptUrlTemplate),
      iconSrc: a.iconUrl,
      isBuiltIn: false,
      customRecord: a,
    }));

    return [...builtIn, ...custom];
  }, [hiddenBuiltInIds, customAgents]);

  const hiddenBuiltInAgents = useMemo(
    () => DEFAULT_AI_AGENTS.filter((a) => hiddenBuiltInIds.includes(a.id)),
    [hiddenBuiltInIds],
  );

  const addCustomAgent = useCallback(
    async (input: {
      name: string;
      url: string;
      newChatUrl?: string;
      promptUrlTemplate?: string;
    }) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const safeNewChat = input.newChatUrl?.trim()
        ? ensureHttpUrl(input.newChatUrl.trim())
        : safeUrl;
      if (!safeNewChat) throw new Error('Please enter a valid http(s) New Chat URL.');
      const rawTemplate = (input.promptUrlTemplate ?? '').trim();
      if (rawTemplate && !rawTemplate.startsWith('http://') && !rawTemplate.startsWith('https://')) {
        throw new Error('Prompt URL template must start with http:// or https://');
      }

      const id = crypto.randomUUID();
      const nextOrder = customAgents.reduce((m, a) => Math.max(m, a.order), 0) + 1;

      try {
        await setDoc(doc(db, 'users', uid, 'aiAgents', id), {
          id,
          ownerId: uid,
          name: (input.name.trim() || safeUrl).slice(0, 80),
          url: safeUrl.slice(0, 2048),
          newChatUrl: safeNewChat.slice(0, 2048),
          promptUrlTemplate: rawTemplate.slice(0, 2048),
          iconUrl: '',
          order: nextOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/aiAgents/${id}`);
      }

      resolveSiteFavicon(safeUrl).then((iconUrl) => {
        if (!iconUrl) return;
        updateDoc(doc(db, 'users', uid, 'aiAgents', id), {
          iconUrl: iconUrl.slice(0, 2048),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      });
    },
    [uid, customAgents],
  );

  const updateCustomAgent = useCallback(
    async (
      id: string,
      input: { name: string; url: string; newChatUrl?: string; promptUrlTemplate?: string },
    ) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const safeNewChat = input.newChatUrl?.trim()
        ? ensureHttpUrl(input.newChatUrl.trim())
        : safeUrl;
      if (!safeNewChat) throw new Error('Please enter a valid http(s) New Chat URL.');
      const rawTemplate = (input.promptUrlTemplate ?? '').trim();
      if (rawTemplate && !rawTemplate.startsWith('http://') && !rawTemplate.startsWith('https://')) {
        throw new Error('Prompt URL template must start with http:// or https://');
      }

      const prev = customAgents.find((a) => a.id === id);
      const urlChanged = prev && prev.url !== safeUrl;

      try {
        await updateDoc(doc(db, 'users', uid, 'aiAgents', id), {
          name: (input.name.trim() || safeUrl).slice(0, 80),
          url: safeUrl.slice(0, 2048),
          newChatUrl: safeNewChat.slice(0, 2048),
          promptUrlTemplate: rawTemplate.slice(0, 2048),
          ...(urlChanged ? { iconUrl: '' } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/aiAgents/${id}`);
      }

      if (urlChanged) {
        resolveSiteFavicon(safeUrl).then((iconUrl) => {
          if (!iconUrl) return;
          updateDoc(doc(db, 'users', uid, 'aiAgents', id), {
            iconUrl: iconUrl.slice(0, 2048),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        });
      }
    },
    [uid, customAgents],
  );

  const deleteCustomAgent = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'aiAgents', id), {
          deletedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/aiAgents/${id}`);
      }
    },
    [uid],
  );

  const recordRecentPrompt = useCallback(
    async (agentId: string, agentName: string, prompt: string) => {
      if (!uid || !saveRecentPrompts) return;
      const clean = prompt.trim().slice(0, 4000);
      if (!clean) return;
      const id = crypto.randomUUID();
      try {
        await setDoc(doc(db, 'users', uid, 'recentPrompts', id), {
          id,
          ownerId: uid,
          agentId: agentId.slice(0, 128),
          agentName: agentName.slice(0, 80),
          prompt: clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking: never stop navigation on prompt log failure
      }
    },
    [uid, saveRecentPrompts],
  );

  const deleteRecentPrompt = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'users', uid, 'recentPrompts', id));
      } catch {
        // ignore
      }
    },
    [uid],
  );

  const clearAllRecentPrompts = useCallback(async () => {
    if (!uid || recentPrompts.length === 0) return;
    const batch = writeBatch(db);
    for (const p of recentPrompts) {
      batch.delete(doc(db, 'users', uid, 'recentPrompts', p.id));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/recentPrompts`);
    }
  }, [uid, recentPrompts]);

  return {
    visibleAgents,
    hiddenBuiltInAgents,
    recentPrompts,
    addCustomAgent,
    updateCustomAgent,
    deleteCustomAgent,
    recordRecentPrompt,
    deleteRecentPrompt,
    clearAllRecentPrompts,
  };
}
