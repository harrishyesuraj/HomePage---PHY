import type {
  BookmarksColumnsMode,
  BookmarksFoldersDefault,
  BookmarksLoadBehavior,
  BookmarkSortMode,
} from '../types';

export const BOOKMARKS_OPEN_STORAGE_KEY = 'bd_bookmarks_open_v1';

/**
 * Determine whether the Bookmarks section should start expanded on page load.
 * Default ('closed') ALWAYS returns false on every page load so the home page stays calm.
 */
export function resolveInitialBookmarksOpen(
  loadBehavior: BookmarksLoadBehavior = 'closed',
  rememberedOpen?: boolean | null,
): boolean {
  if (loadBehavior === 'open') return true;
  if (loadBehavior === 'remember') return Boolean(rememberedOpen);
  return false;
}

export function readRememberedBookmarksOpen(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(BOOKMARKS_OPEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeRememberedBookmarksOpen(open: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOOKMARKS_OPEN_STORAGE_KEY, open ? 'true' : 'false');
  } catch {
    // ignore storage quota / private mode
  }
}

/**
 * Compute initial collapsed folder keys given the current folder IDs and preference.
 * Default ('collapsed') collapses every folder and the unfiled group on load.
 */
export function buildInitialCollapsedFolderIds(
  folderIds: string[],
  foldersDefault: BookmarksFoldersDefault = 'collapsed',
  includeUnfiledKey = true,
): Set<string> {
  if (foldersDefault === 'expanded') return new Set<string>();
  const next = new Set<string>(folderIds);
  if (includeUnfiledKey) {
    next.add('__unfiled__');
  }
  return next;
}

/**
 * Map a Firestore-safe sort value ('manual' | 'custom' | 'alpha' | 'recent') to UI BookmarkSortMode.
 */
export function normalizeBookmarkSortMode(raw?: string | null): BookmarkSortMode {
  if (raw === 'alpha' || raw === 'recent') return raw;
  return 'custom';
}

/**
 * Compute CSS grid class for multi-column desktop bookmark folder cards.
 */
export function getBookmarksGridClass(columnsMode: BookmarksColumnsMode = 'auto'): string {
  switch (columnsMode) {
    case '2':
      return 'grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4';
    case '3':
      return 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-4';
    case '4':
      return 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-4';
    case 'auto':
    default:
      return 'grid grid-cols-3 min-[1700px]:grid-cols-4 gap-x-6 gap-y-4';
  }
}
