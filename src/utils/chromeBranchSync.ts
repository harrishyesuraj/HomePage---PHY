import type {
  BookmarkBaseSnapshot,
  BookmarkItem,
  ChromeSnapshotItem,
  ChromeSyncAddItem,
  ChromeSyncAutoUpdateItem,
  ChromeSyncConflictItem,
  ChromeSyncPreview,
  FolderItem,
} from '../types';
import { ensureHttpUrl, extractDomain, normalizeUrl } from './urlAndBookmarks';

const SKIP_ROOT_FOLDERS = new Set([
  'bookmarks bar',
  'bookmarks toolbar',
  'favorites bar',
  'other bookmarks',
  'mobile bookmarks',
  'bookmarks menu',
  'bookmarks',
]);

export function formatFolderPath(parts: string[]): string {
  return parts.map((p) => p.trim()).filter(Boolean).join(' / ');
}

export function splitFolderPath(pathStr: string): string[] {
  return pathStr
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
}

export function resolveFolderPathForId(folderId: string, folders: FolderItem[]): string {
  if (!folderId) return '';
  const byId = new Map<string, FolderItem>(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  const visited = new Set<string>();
  let curr = folderId;
  while (curr && !visited.has(curr)) {
    visited.add(curr);
    const f = byId.get(curr);
    if (!f || f.deletedAt !== null) break;
    parts.unshift(f.name.trim());
    curr = f.parentId;
  }
  return formatFolderPath(parts);
}

function baseChanged(a: BookmarkBaseSnapshot, b: BookmarkBaseSnapshot): boolean {
  return (
    a.title.trim() !== b.title.trim() ||
    normalizeUrl(a.url) !== normalizeUrl(b.url) ||
    a.folderPath.trim().toLowerCase() !== b.folderPath.trim().toLowerCase()
  );
}

/**
 * Pure one-way Chrome -> Dashboard copy/branch diff engine.
 *
 * Guarantees:
 * - Local-only bookmarks (source === 'local') are NEVER modified, reordered, or removed.
 * - Matches Chrome items by chromeId first, falling back to normalized URL.
 * - New in Chrome -> added into matching folder (at the end).
 * - Changed in Chrome, NOT locally edited -> auto-updated to Chrome's version.
 * - Changed in Chrome AND locally edited -> CONFLICT (keeps user's version by default).
 * - Deleted in Chrome -> kept in dashboard, flagged removedInChrome ("No longer in Chrome").
 * - Deleted by user in dashboard (dismissed) -> NEVER resurrected.
 */
export function computeChromeSyncPreview(
  snapshotItems: ChromeSnapshotItem[],
  allBookmarks: BookmarkItem[],
  allFolders: FolderItem[],
): ChromeSyncPreview {
  const activeLocal = allBookmarks.filter(
    (b) => b.source === 'local' && b.deletedAt === null && !b.dismissed,
  );
  const chromeRecords = allBookmarks.filter(
    (b) => b.source === 'chrome' && b.deletedAt === null,
  );

  const chromeByChromeId = new Map<string, BookmarkItem>();
  const chromeByNormUrl = new Map<string, BookmarkItem>();
  for (const b of chromeRecords) {
    if (b.chromeId) chromeByChromeId.set(b.chromeId, b);
    if (b.normalizedUrl && !chromeByNormUrl.has(b.normalizedUrl)) {
      chromeByNormUrl.set(b.normalizedUrl, b);
    }
  }

  // Track local normalized URLs so we don't duplicate an already-existing local bookmark
  const localNormUrls = new Set<string>(activeLocal.map((b) => b.normalizedUrl));

  const seenSnapshotNormUrls = new Set<string>();
  const matchedChromeIds = new Set<string>();

  const toAdd: ChromeSyncAddItem[] = [];
  const toAutoUpdate: ChromeSyncAutoUpdateItem[] = [];
  const conflicts: ChromeSyncConflictItem[] = [];
  const restoredInChrome: BookmarkItem[] = [];
  let dismissedSkipped = 0;
  let duplicateInSnapshot = 0;
  let unchangedCount = 0;

  for (const raw of snapshotItems) {
    const safeUrl = ensureHttpUrl(raw.url);
    if (!safeUrl) continue;
    const norm = normalizeUrl(safeUrl);
    if (!norm) continue;

    if (seenSnapshotNormUrls.has(norm)) {
      duplicateInSnapshot++;
      continue;
    }
    seenSnapshotNormUrls.add(norm);

    const cleanFolderPath = (raw.folderPath ?? [])
      .map((s) => s.trim().slice(0, 150))
      .filter(Boolean);
    const folderPathStr = formatFolderPath(cleanFolderPath).slice(0, 1024);
    const cleanTitle = (raw.title.trim() || extractDomain(safeUrl) || safeUrl).slice(0, 300);
    const incomingChromeId = (raw.chromeId ?? '').trim().slice(0, 128);

    const incomingBase: BookmarkBaseSnapshot = {
      title: cleanTitle,
      url: safeUrl.slice(0, 2048),
      folderPath: folderPathStr,
    };

    // Match 1: chromeId, Match 2: normalized URL among Chrome records
    const existing =
      (incomingChromeId ? chromeByChromeId.get(incomingChromeId) : undefined) ??
      chromeByNormUrl.get(norm);

    if (existing) {
      matchedChromeIds.add(existing.id);

      // Deleted by user in dashboard (dismissed tombstone) -> do NOT resurrect
      if (existing.dismissed) {
        dismissedSkipped++;
        continue;
      }

      const currentFolderPath = resolveFolderPathForId(existing.folderId, allFolders);
      const baseline: BookmarkBaseSnapshot = existing.base ?? {
        title: existing.title,
        url: existing.url,
        folderPath: currentFolderPath,
      };

      const changedInChrome = baseChanged(baseline, incomingBase);

      if (changedInChrome) {
        if (existing.userModified) {
          // Changed in Chrome AND user modified -> conflict (keep mine by default)
          conflicts.push({
            bookmark: existing,
            currentFolderPath,
            incoming: incomingBase,
            incomingChromeId: incomingChromeId || existing.chromeId,
            normalizedUrl: norm.slice(0, 2048),
            folderPath: cleanFolderPath,
          });
        } else {
          // Changed in Chrome, user did NOT edit -> auto-update to Chrome's version
          toAutoUpdate.push({
            bookmark: existing,
            incoming: incomingBase,
            incomingChromeId: incomingChromeId || existing.chromeId,
            normalizedUrl: norm.slice(0, 2048),
            folderPath: cleanFolderPath,
          });
        }
      } else if (existing.removedInChrome) {
        restoredInChrome.push(existing);
      } else {
        unchangedCount++;
      }
      continue;
    }

    // If a local-only bookmark already holds this normalized URL, leave the local item untouched & don't duplicate
    if (localNormUrls.has(norm)) {
      unchangedCount++;
      continue;
    }

    // New in Chrome
    toAdd.push({
      chromeId: incomingChromeId,
      title: cleanTitle,
      url: safeUrl.slice(0, 2048),
      normalizedUrl: norm.slice(0, 2048),
      folderPath: cleanFolderPath,
      folderPathStr,
    });
  }

  // Active Chrome-sourced bookmarks absent from incoming snapshot -> mark "No longer in Chrome"
  const removedInChrome: BookmarkItem[] = [];
  for (const b of chromeRecords) {
    if (b.dismissed) continue;
    if (!matchedChromeIds.has(b.id) && !b.removedInChrome) {
      removedInChrome.push(b);
    }
  }

  return {
    toAdd,
    toAutoUpdate,
    conflicts,
    removedInChrome,
    restoredInChrome,
    dismissedSkipped,
    localUntouched: activeLocal.length,
    duplicateInSnapshot,
    unchangedCount,
    summary: {
      newCount: toAdd.length,
      updatedCount: toAutoUpdate.length,
      removedCount: removedInChrome.length,
      conflictCount: conflicts.length,
    },
  };
}

/**
 * Returns true only for http:// and https:// URLs.
 * Rejects chrome://, edge://, javascript:, file:, data:, about:, etc.
 */
export function isAllowedHttpUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Flattens a native chrome.bookmarks.getTree() array into ChromeSnapshotItem[].
 * - Skips non-http(s) URLs (chrome://, javascript:, file:, etc.).
 * - Preserves folder hierarchy, chromeId, title, url, dateAdded, and index.
 */
export function flattenChromeBookmarkTree(nodes: unknown[]): ChromeSnapshotItem[] {
  const out: ChromeSnapshotItem[] = [];

  const walk = (node: unknown, pathStack: string[]) => {
    if (!node || typeof node !== 'object') return;
    const n = node as {
      id?: string;
      chromeId?: string;
      title?: string;
      url?: string;
      dateAdded?: number;
      index?: number;
      children?: unknown[];
    };
    if (typeof n.url === 'string' && n.url.trim()) {
      const trimmedUrl = n.url.trim();
      if (!isAllowedHttpUrl(trimmedUrl)) return;
      const item: ChromeSnapshotItem = {
        chromeId: String(n.chromeId ?? n.id ?? ''),
        title: String(n.title ?? '').trim(),
        url: trimmedUrl,
        folderPath: [...pathStack],
      };
      if (typeof n.dateAdded === 'number') item.dateAdded = n.dateAdded;
      if (typeof n.index === 'number') item.index = n.index;
      out.push(item);
    } else if (Array.isArray(n.children)) {
      const name = typeof n.title === 'string' ? n.title.trim() : '';
      const nextStack =
        name && !(pathStack.length === 0 && SKIP_ROOT_FOLDERS.has(name.toLowerCase()))
          ? [...pathStack, name]
          : pathStack;
      for (const child of n.children) {
        walk(child, nextStack);
      }
    }
  };

  for (const root of nodes) walk(root, []);
  return out;
}

