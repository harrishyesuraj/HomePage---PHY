import type { ChromeSnapshotItem } from '../types';
import { flattenChromeBookmarkTree, isAllowedHttpUrl } from './chromeBranchSync';

export const DEFAULT_CHUNK_SIZE = 1000;
// Keep each Firestore snapshot chunk well below the 1,048,576-byte document limit
export const MAX_FIRESTORE_CHUNK_BYTES = 600_000;

export interface ExtensionMessageEventLike {
  origin: string;
  source: unknown;
  data: unknown;
}

export interface ValidatedExtensionMessage {
  type: string;
  requestId?: string;
  version?: string;
  hasHistory?: boolean;
  tree?: unknown[];
  items?: ChromeSnapshotItem[];
  queries?: Array<{ text: string; lastVisitTime: number; count: number; engine: string }>;
  pages?: Array<{ title: string; url: string; lastVisitTime: number }>;
  readAt?: number;
  bookmarkCount?: number;
  folderCount?: number;
  chunked?: boolean;
  chunkIndex?: number;
  totalChunks?: number;
  error?: string;
}

const VALID_EXTENSION_RESPONSE_TYPES = new Set([
  'BD_PONG',
  'BD_BOOKMARKS',
  'BD_BOOKMARKS_CHUNK',
  'BD_BOOKMARKS_ERROR',
  'BD_SEARCH_HISTORY_RESULT',
]);

/**
 * Strictly validates an incoming window.postMessage event from the companion
 * extension content script:
 * - event.source must be the current window
 * - event.origin must match expectedOrigin (window.location.origin)
 * - event.data must be a plain object with a known extension response type
 */
export function isValidExtensionMessage(
  event: ExtensionMessageEventLike,
  expectedOrigin: string,
  expectedSource: unknown,
): ValidatedExtensionMessage | null {
  if (!event || !expectedOrigin) return null;
  if (event.source !== expectedSource) return null;
  if (event.origin !== expectedOrigin) return null;
  const data = event.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const msg = data as ValidatedExtensionMessage;
  if (typeof msg.type !== 'string' || !VALID_EXTENSION_RESPONSE_TYPES.has(msg.type)) return null;
  return msg;
}

/**
 * Splits any array into fixed-size chunks (default 1,000 items) without mutating input.
 */
export function chunkItems<T>(items: readonly T[], chunkSize = DEFAULT_CHUNK_SIZE): T[][] {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length * 2;
}

/**
 * Splits flattened bookmark items into Firestore-safe chunks constrained by both
 * max item count (default 1,000) and estimated UTF-8 JSON size (default 600 KB)
 * so every chunk stays well below Firestore's 1 MB document limit.
 */
export function chunkSnapshotItemsForFirestore(
  items: readonly ChromeSnapshotItem[],
  maxItemsPerChunk = DEFAULT_CHUNK_SIZE,
  maxBytesPerChunk = MAX_FIRESTORE_CHUNK_BYTES,
): ChromeSnapshotItem[][] {
  const safeMaxItems = Math.max(1, Math.min(1000, Math.floor(maxItemsPerChunk)));
  const safeMaxBytes = Math.max(2048, Math.floor(maxBytesPerChunk));

  const chunks: ChromeSnapshotItem[][] = [];
  let current: ChromeSnapshotItem[] = [];
  let currentBytes = 64; // base metadata overhead

  for (const item of items) {
    const itemBytes = utf8ByteLength(JSON.stringify(item)) + 32; // map/array overhead
    if (
      current.length > 0 &&
      (current.length >= safeMaxItems || currentBytes + itemBytes > safeMaxBytes)
    ) {
      chunks.push(current);
      current = [];
      currentBytes = 64;
    }
    current.push(item);
    currentBytes += itemBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export interface ExtensionPingResult {
  connected: boolean;
  version: string | null;
  hasHistory?: boolean;
}

/**
 * Sends { type: "BD_PING" } to the content script and waits for { type: "BD_PONG", version, hasHistory? }.
 */
export function pingExtension(timeoutMs = 2000): Promise<ExtensionPingResult> {
  return new Promise((resolve) => {
    const requestId = crypto.randomUUID();
    const expectedOrigin = window.location.origin;

    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve({ connected: false, version: null, hasHistory: false });
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      const msg = isValidExtensionMessage(event, expectedOrigin, window);
      if (!msg || msg.type !== 'BD_PONG') return;
      if (msg.requestId && msg.requestId !== requestId) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve({
        connected: true,
        version: typeof msg.version === 'string' && msg.version.trim() ? msg.version.trim() : '1.0',
        hasHistory: msg.hasHistory === true,
      });
    };

    window.addEventListener('message', onMessage);
    window.postMessage({ type: 'BD_PING', requestId }, expectedOrigin);
  });
}

export interface ExtensionSearchHistoryResult {
  queries: Array<{ text: string; lastVisitTime: number; count: number; engine: string }>;
  pages: Array<{ title: string; url: string; lastVisitTime: number }>;
  hasHistory: boolean;
}

const EMPTY_HISTORY_RESULT: ExtensionSearchHistoryResult = {
  queries: [],
  pages: [],
  hasHistory: false,
};

/**
 * Requests read-only Chrome search history via `{ type: "BD_SEARCH_HISTORY" }`.
 * Resolves to empty results after `timeoutMs` (default 1000ms) when the extension
 * is missing, outdated (no history permission), or slow. Never throws or blocks typing.
 */
export function searchHistory(
  query: string,
  limit = 8,
  includePages = false,
  timeoutMs = 1000,
): Promise<ExtensionSearchHistoryResult> {
  if (typeof window === 'undefined') return Promise.resolve(EMPTY_HISTORY_RESULT);
  const safeLimit = Math.max(1, Math.min(8, Math.floor(limit)));
  const cleanQuery = query.replace(/\s+/g, ' ').trim().slice(0, 100);

  return new Promise((resolve) => {
    const requestId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const expectedOrigin = window.location.origin;

    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve(EMPTY_HISTORY_RESULT);
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      const msg = isValidExtensionMessage(event, expectedOrigin, window);
      if (!msg || msg.type !== 'BD_SEARCH_HISTORY_RESULT') return;
      if (msg.requestId !== requestId) return;
      cleanup();

      const queries = Array.isArray(msg.queries)
        ? msg.queries
            .filter(
              (q): q is { text: string; lastVisitTime: number; count: number; engine: string } =>
                Boolean(
                  q &&
                    typeof q === 'object' &&
                    typeof q.text === 'string' &&
                    q.text.trim().length > 0,
                ),
            )
            .slice(0, safeLimit)
            .map((q) => ({
              text: q.text.trim().slice(0, 200),
              lastVisitTime:
                typeof q.lastVisitTime === 'number' && Number.isFinite(q.lastVisitTime)
                  ? q.lastVisitTime
                  : 0,
              count:
                typeof q.count === 'number' && Number.isFinite(q.count) && q.count >= 1
                  ? Math.floor(q.count)
                  : 1,
              engine: typeof q.engine === 'string' && q.engine.trim() ? q.engine.trim() : 'google',
            }))
        : [];

      const pages =
        includePages && Array.isArray(msg.pages)
          ? msg.pages
              .filter(
                (p): p is { title: string; url: string; lastVisitTime: number } =>
                  Boolean(
                    p &&
                      typeof p === 'object' &&
                      typeof p.url === 'string' &&
                      isAllowedHttpUrl(p.url),
                  ),
              )
              .slice(0, 4)
              .map((p) => ({
                title: typeof p.title === 'string' ? p.title.trim().slice(0, 200) : '',
                url: p.url.trim(),
                lastVisitTime:
                  typeof p.lastVisitTime === 'number' && Number.isFinite(p.lastVisitTime)
                    ? p.lastVisitTime
                    : 0,
              }))
          : [];

      resolve({
        queries,
        pages,
        hasHistory: msg.hasHistory !== false,
      });
    };

    window.addEventListener('message', onMessage);
    window.postMessage(
      {
        type: 'BD_SEARCH_HISTORY',
        requestId,
        query: cleanQuery,
        limit: safeLimit,
        includePages: Boolean(includePages),
      },
      expectedOrigin,
    );
  });
}

export type ExtensionHistoryStatus = 'connected' | 'needs-update' | 'not-installed';

export async function getExtensionHistoryStatus(): Promise<{
  status: ExtensionHistoryStatus;
  version: string | null;
}> {
  const ping = await pingExtension(1000);
  if (!ping.connected) {
    return { status: 'not-installed', version: null };
  }
  if (ping.hasHistory) {
    return { status: 'connected', version: ping.version };
  }
  return { status: 'needs-update', version: ping.version };
}

export interface ExtensionBookmarksResult {
  items: ChromeSnapshotItem[];
  readAt: number;
  bookmarkCount: number;
  folderCount: number;
}

function sanitizeIncomingFlatItem(raw: unknown): ChromeSnapshotItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const url = typeof r.url === 'string' ? r.url.trim() : '';
  if (!isAllowedHttpUrl(url)) return null;
  const item: ChromeSnapshotItem = {
    chromeId: String(r.chromeId ?? r.id ?? ''),
    title: typeof r.title === 'string' ? r.title.trim() : '',
    url,
    folderPath: Array.isArray(r.folderPath)
      ? r.folderPath.filter((p): p is string => typeof p === 'string')
      : [],
  };
  if (typeof r.dateAdded === 'number') item.dateAdded = r.dateAdded;
  if (typeof r.index === 'number') item.index = r.index;
  return item;
}

/**
 * Requests bookmarks from the extension via { type: "BD_GET_BOOKMARKS" }.
 * Handles both single-message { type: "BD_BOOKMARKS", tree, readAt } and
 * chunked streaming ({ type: "BD_BOOKMARKS_CHUNK" } followed by { type: "BD_BOOKMARKS", chunked: true })
 * for large 5,000+ bookmark trees.
 */
export function requestBookmarksFromExtension(
  timeoutMs = 15000,
  onProgress?: (received: number) => void,
): Promise<ExtensionBookmarksResult> {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID();
    const expectedOrigin = window.location.origin;
    const chunkMap = new Map<number, ChromeSnapshotItem[]>();
    let receivedCount = 0;

    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };

    let timer = setTimeout(() => {
      cleanup();
      reject(new Error('Extension timed out while reading bookmarks.'));
    }, timeoutMs);

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        cleanup();
        reject(new Error('Extension timed out while streaming bookmark chunks.'));
      }, timeoutMs);
    };

    const onMessage = (event: MessageEvent) => {
      const msg = isValidExtensionMessage(event, expectedOrigin, window);
      if (!msg) return;
      if (msg.requestId && msg.requestId !== requestId) return;

      if (msg.type === 'BD_BOOKMARKS_ERROR') {
        cleanup();
        reject(new Error(msg.error || 'Extension failed to read browser bookmarks.'));
        return;
      }

      if (msg.type === 'BD_BOOKMARKS_CHUNK') {
        resetTimer();
        const idx = typeof msg.chunkIndex === 'number' ? msg.chunkIndex : chunkMap.size;
        const cleaned = (Array.isArray(msg.items) ? msg.items : [])
          .map(sanitizeIncomingFlatItem)
          .filter((x): x is ChromeSnapshotItem => x !== null);
        chunkMap.set(idx, cleaned);
        receivedCount += cleaned.length;
        onProgress?.(receivedCount);
        return;
      }

      if (msg.type === 'BD_BOOKMARKS') {
        cleanup();
        const readAt = typeof msg.readAt === 'number' ? msg.readAt : Date.now();
        let items: ChromeSnapshotItem[];
        if (msg.chunked || chunkMap.size > 0) {
          const orderedKeys = Array.from(chunkMap.keys()).sort((a, b) => a - b);
          items = orderedKeys.flatMap((k) => chunkMap.get(k) ?? []);
        } else if (Array.isArray(msg.tree)) {
          items = flattenChromeBookmarkTree(msg.tree);
        } else if (Array.isArray(msg.items)) {
          items = msg.items
            .map(sanitizeIncomingFlatItem)
            .filter((x): x is ChromeSnapshotItem => x !== null);
        } else {
          items = [];
        }

        resolve({
          items,
          readAt,
          bookmarkCount: typeof msg.bookmarkCount === 'number' ? msg.bookmarkCount : items.length,
          folderCount: typeof msg.folderCount === 'number' ? msg.folderCount : 0,
        });
      }
    };

    window.addEventListener('message', onMessage);
    window.postMessage({ type: 'BD_GET_BOOKMARKS', requestId }, expectedOrigin);
  });
}

export function detectBrowserLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/\bEdg\//.test(ua)) return 'Microsoft Edge';
  if (/\bBrave\b/.test(ua)) return 'Brave';
  if (/\bOPR\//.test(ua)) return 'Opera';
  if (/\bChrome\//.test(ua)) return 'Google Chrome';
  return 'Browser';
}
