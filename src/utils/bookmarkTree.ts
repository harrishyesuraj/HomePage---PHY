import type { BookmarkItem, BookmarkSortMode, FolderItem } from '../types';

export type FlatBookmarkRow =
  | {
      kind: 'folder';
      key: string;
      folder: FolderItem;
      depth: number;
      totalCount: number;
      collapsed: boolean;
    }
  | {
      kind: 'bookmark';
      key: string;
      bookmark: BookmarkItem;
      depth: number;
      folderLabel?: string;
    };

function sortBookmarks(items: BookmarkItem[], mode: BookmarkSortMode): BookmarkItem[] {
  const copy = [...items];
  if (mode === 'recent') {
    copy.sort((a, b) => b.createdAt - a.createdAt);
  } else if (mode === 'alpha') {
    copy.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  } else {
    copy.sort((a, b) => a.order - b.order);
  }
  return copy;
}

export function buildFolderOptions(
  folders: FolderItem[],
): Array<{ id: string; label: string }> {
  const byParent = new Map<string, FolderItem[]>();
  for (const f of folders) {
    const key = f.parentId || '';
    const arr = byParent.get(key) ?? [];
    arr.push(f);
    byParent.set(key, arr);
  }
  byParent.forEach((arr) => arr.sort((a, b) => a.name.localeCompare(b.name)));

  const out: Array<{ id: string; label: string }> = [];
  const visited = new Set<string>();

  const walk = (parentId: string, prefix: string) => {
    for (const f of byParent.get(parentId) ?? []) {
      if (visited.has(f.id)) continue;
      visited.add(f.id);
      const label = prefix ? `${prefix} / ${f.name}` : f.name;
      out.push({ id: f.id, label });
      walk(f.id, label);
    }
  };
  walk('', '');
  return out;
}

export function flattenBookmarkTree(params: {
  bookmarks: BookmarkItem[];
  folders: FolderItem[];
  collapsedIds: Set<string>;
  searchQuery: string;
  sortMode: BookmarkSortMode;
  sourceFilter?: 'all' | 'chrome' | 'local';
}): FlatBookmarkRow[] {
  const {
    bookmarks: rawBookmarks,
    folders,
    collapsedIds,
    searchQuery,
    sortMode,
    sourceFilter = 'all',
  } = params;
  const bookmarks =
    sourceFilter === 'all'
      ? rawBookmarks
      : rawBookmarks.filter((b) => b.source === sourceFilter);
  const q = searchQuery.trim().toLowerCase();

  const folderById = new Map<string, FolderItem>(folders.map((f) => [f.id, f]));

  // When searching, show a clean flat filtered list with inline folder path context
  if (q) {
    const resolvePath = (folderId: string): string => {
      const parts: string[] = [];
      const seen = new Set<string>();
      let curr = folderId;
      while (curr && !seen.has(curr)) {
        seen.add(curr);
        const f = folderById.get(curr);
        if (!f) break;
        parts.unshift(f.name);
        curr = f.parentId;
      }
      return parts.join(' / ');
    };

    const matched = bookmarks.filter((b) => {
      const pathStr = b.folderId ? resolvePath(b.folderId).toLowerCase() : '';
      return (
        b.title.toLowerCase().includes(q) ||
        b.url.toLowerCase().includes(q) ||
        pathStr.includes(q)
      );
    });

    return sortBookmarks(matched, sortMode).map((bookmark) => ({
      kind: 'bookmark',
      key: `bm:${bookmark.id}`,
      bookmark,
      depth: 0,
      folderLabel: bookmark.folderId ? resolvePath(bookmark.folderId) : undefined,
    }));
  }

  // Group folders & bookmarks by parent
  const childFolders = new Map<string, FolderItem[]>();
  for (const f of folders) {
    const parent = f.parentId && folderById.has(f.parentId) ? f.parentId : '';
    const arr = childFolders.get(parent) ?? [];
    arr.push(f);
    childFolders.set(parent, arr);
  }
  childFolders.forEach((arr) => {
    if (sortMode === 'alpha') {
      arr.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    } else {
      arr.sort((a, b) => a.order - b.order);
    }
  });

  const childBookmarks = new Map<string, BookmarkItem[]>();
  for (const b of bookmarks) {
    const parent = b.folderId && folderById.has(b.folderId) ? b.folderId : '';
    const arr = childBookmarks.get(parent) ?? [];
    arr.push(b);
    childBookmarks.set(parent, arr);
  }

  // Recursive count memoization (guarding against cycles)
  const countCache = new Map<string, number>();
  const getFolderCount = (folderId: string, stack = new Set<string>()): number => {
    const hit = countCache.get(folderId);
    if (hit !== undefined) return hit;
    if (stack.has(folderId)) return 0;
    stack.add(folderId);
    let total = (childBookmarks.get(folderId) ?? []).length;
    for (const sub of childFolders.get(folderId) ?? []) {
      total += getFolderCount(sub.id, stack);
    }
    countCache.set(folderId, total);
    return total;
  };

  const rows: FlatBookmarkRow[] = [];
  const visitedFolders = new Set<string>();

  const walk = (parentId: string, depth: number) => {
    for (const folder of childFolders.get(parentId) ?? []) {
      if (visitedFolders.has(folder.id)) continue;
      visitedFolders.add(folder.id);
      const collapsed = collapsedIds.has(folder.id);
      rows.push({
        kind: 'folder',
        key: `folder:${folder.id}`,
        folder,
        depth,
        totalCount: getFolderCount(folder.id),
        collapsed,
      });
      if (!collapsed) {
        walk(folder.id, depth + 1);
      }
    }

    const sortedBms = sortBookmarks(childBookmarks.get(parentId) ?? [], sortMode);
    for (const bookmark of sortedBms) {
      rows.push({
        kind: 'bookmark',
        key: `bm:${bookmark.id}`,
        bookmark,
        depth,
      });
    }
  };

  walk('', 0);
  return rows;
}
