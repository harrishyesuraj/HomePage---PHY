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
  tree?: unknown[];
  items?: ChromeSnapshotItem[];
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
}

/**
 * Sends { type: "BD_PING" } to the content script and waits for { type: "BD_PONG", version }.
 */
export function pingExtension(timeoutMs = 2000): Promise<ExtensionPingResult> {
  return new Promise((resolve) => {
    const requestId = crypto.randomUUID();
    const expectedOrigin = window.location.origin;

    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve({ connected: false, version: null });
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
      });
    };

    window.addEventListener('message', onMessage);
    window.postMessage({ type: 'BD_PING', requestId }, expectedOrigin);
  });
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
