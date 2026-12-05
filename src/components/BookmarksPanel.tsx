import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BookmarkItem,
  BookmarkSortMode,
  BookmarkSourceFilter,
  ConflictChoice,
  FolderItem,
  ImportedBookmarkEntry,
} from '../types';
import { buildFolderOptions, flattenBookmarkTree } from '../utils/bookmarkTree';
import { extractDomain } from '../utils/urlAndBookmarks';
import { patchLocalStore, readLocalStore } from '../lib/storage';
import { resolveSiteFavicon } from '../lib/faviconClient';
import { SiteFavicon } from './SiteFavicon';
import { BookmarkFormModal } from './BookmarkFormModal';

interface BookmarksPanelProps {
  bookmarks: BookmarkItem[];
  dismissedChromeCount: number;
  folders: FolderItem[];
  loading: boolean;
  lastChromeSyncAt: number | null;
  legacyBookmarks: ImportedBookmarkEntry[];
  showLegacyBanner: boolean;
  onImportLegacy: () => Promise<void>;
  onDismissLegacy: () => void;
  onOpenChromeSync: () => void;
  onOpenHiddenChrome: () => void;
  onOpenImportModal: () => void;
  onOpenSettings: () => void;
  onAddBookmark: (input: { title: string; url: string; folderId?: string }) => Promise<void>;
  onUpdateBookmark: (
    id: string,
    patch: { title?: string; url?: string; folderId?: string; faviconUrl?: string },
  ) => Promise<void>;
  onSoftDeleteBookmarks: (ids: string[]) => Promise<void>;
  onResetBookmarkToChrome: (id: string) => Promise<void>;
  onResolveBookmarkConflict: (id: string, choice: ConflictChoice) => Promise<void>;
  onMoveBookmarks: (ids: string[], folderId: string) => Promise<void>;
  onAddFolder: (name: string, parentId?: string) => Promise<string>;
  onRenameFolder: (id: string, name: string) => Promise<void>;
  onSoftDeleteFolder: (id: string) => Promise<void>;
}

function formatLastSynced(ts: number | null): string {
  if (!ts) return 'Never synced';
  const d = new Date(ts);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? `Last synced: ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : `Last synced: ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export const BookmarksPanel: React.FC<BookmarksPanelProps> = ({
  bookmarks,
  dismissedChromeCount,
  folders,
  loading,
  lastChromeSyncAt,
  legacyBookmarks,
  showLegacyBanner,
  onImportLegacy,
  onDismissLegacy,
  onOpenChromeSync,
  onOpenHiddenChrome,
  onOpenImportModal,
  onOpenSettings,
  onAddBookmark,
  onUpdateBookmark,
  onSoftDeleteBookmarks,
  onResetBookmarkToChrome,
  onResolveBookmarkConflict,
  onMoveBookmarks,
  onAddFolder,
  onRenameFolder,
  onSoftDeleteFolder,
}) => {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<BookmarkSourceFilter>('all');
  const [sortMode, setSortMode] = useState<BookmarkSortMode>(
    () => readLocalStore().bookmarkSort || 'custom',
  );
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(
    () => new Set<string>(readLocalStore().collapsedFolderIds),
  );
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set<string>());
  const [bulkMoveTarget, setBulkMoveTarget] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingBm, setEditingBm] = useState<BookmarkItem | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [migratingLegacy, setMigratingLegacy] = useState(false);

  const listParentRef = useRef<HTMLDivElement>(null);
  const attemptedFaviconsRef = useRef<Set<string>>(new Set());

  const removedInChromeIds = useMemo(
    () => bookmarks.filter((b) => b.source === 'chrome' && b.removedInChrome).map((b) => b.id),
    [bookmarks],
  );

  const rows = useMemo(
    () =>
      flattenBookmarkTree({
        bookmarks,
        folders,
        collapsedIds,
        searchQuery: search,
        sortMode,
        sourceFilter,
      }),
    [bookmarks, folders, collapsedIds, search, sortMode, sourceFilter],
  );

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: (index) => {
      const r = rows[index];
      if (r?.kind === 'bookmark' && (r.bookmark.conflict || r.bookmark.removedInChrome)) {
        return 64;
      }
      return 44;
    },
    overscan: 12,
  });

  const virtualItems = virtualizer.getVirtualItems();
  useEffect(() => {
    let active = true;
    const toResolve: BookmarkItem[] = [];
    for (const v of virtualItems) {
      const row = rows[v.index];
      if (row?.kind === 'bookmark' && !row.bookmark.faviconUrl) {
        if (!attemptedFaviconsRef.current.has(row.bookmark.id)) {
          attemptedFaviconsRef.current.add(row.bookmark.id);
          toResolve.push(row.bookmark);
          if (toResolve.length >= 4) break;
        }
      }
    }
    if (toResolve.length === 0) return;

    (async () => {
      for (const bm of toResolve) {
        if (!active) return;
        const iconUrl = await resolveSiteFavicon(bm.url);
        if (active && iconUrl) {
          onUpdateBookmark(bm.id, { faviconUrl: iconUrl }).catch(() => {});
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [virtualItems, rows, onUpdateBookmark]);

  const toggleFolder = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set<string>(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      patchLocalStore({ collapsedFolderIds: Array.from(next) });
      return next;
    });
  };

  const changeSort = (mode: BookmarkSortMode) => {
    setSortMode(mode);
    patchLocalStore({ bookmarkSort: mode });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set<string>(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    await onAddFolder(clean, '');
    setNewFolderName('');
    setNewFolderOpen(false);
  };

  const handleBulkDelete = async () => {
    const ids = Array.from<string>(selectedIds);
    if (!ids.length) return;
    await onSoftDeleteBookmarks(ids);
    setSelectedIds(new Set<string>());
    setSelectMode(false);
  };

  const handleBulkMove = async () => {
    const ids = Array.from<string>(selectedIds);
    if (!ids.length) return;
    await onMoveBookmarks(ids, bulkMoveTarget);
    setSelectedIds(new Set<string>());
    setSelectMode(false);
  };

  const folderOptions = useMemo(() => buildFolderOptions(folders), [folders]);

  return (
    <section
      aria-label="Synced bookmarks"
      className="glass-surface rounded-3xl p-4 sm:p-6 space-y-4"
    >
      {/* One-time legacy localStorage import banner */}
      {showLegacyBanner && legacyBookmarks.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-indigo-500/10 border border-indigo-400/25 px-4 py-3 text-xs">
          <div className="text-zinc-200 leading-relaxed">
            Found <strong className="tabular-nums">{legacyBookmarks.length}</strong> bookmark
            {legacyBookmarks.length === 1 ? '' : 's'} saved in this browser from an older version.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={migratingLegacy}
              onClick={async () => {
                setMigratingLegacy(true);
                try {
                  await onImportLegacy();
                } finally {
                  setMigratingLegacy(false);
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 font-medium hover:bg-white cursor-pointer disabled:opacity-50"
            >
              {migratingLegacy ? 'Importing…' : 'Import from old version'}
            </button>
            <button
              type="button"
              onClick={onDismissLegacy}
              aria-label="Dismiss legacy import"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Header row with Sync from Chrome button + Last synced label */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="font-display text-base font-semibold text-zinc-100">Bookmarks</h2>
            <span className="text-xs text-zinc-500 tabular-nums">
              · {bookmarks.length} link{bookmarks.length === 1 ? '' : 's'}
              {folders.length > 0
                ? ` · ${folders.length} folder${folders.length === 1 ? '' : 's'}`
                : ''}
              {' · '}
              {formatLastSynced(lastChromeSyncAt)}
            </span>
          </div>
          <p className="text-[11px] text-zinc-500">
            Your dashboard is a copy. Changes here do not affect Chrome.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenChromeSync}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-zinc-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync from Chrome
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectMode((v) => !v);
              setSelectedIds(new Set<string>());
            }}
            aria-pressed={selectMode}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              selectMode
                ? 'bg-zinc-100 text-zinc-950'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.07]'
            }`}
          >
            {selectMode ? 'Cancel' : 'Select'}
          </button>

          <button
            type="button"
            onClick={() => setNewFolderOpen((v) => !v)}
            aria-label="New folder"
            className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingBm(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Bookmark settings and import/export"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Removed-in-Chrome bulk notice */}
      {removedInChromeIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/[0.09] px-3.5 py-2 text-xs text-zinc-300">
          <span className="tabular-nums">
            {removedInChromeIds.length} bookmark{removedInChromeIds.length === 1 ? ' is' : 's are'}{' '}
            no longer in Chrome.
          </span>
          <button
            type="button"
            onClick={() => onSoftDeleteBookmarks(removedInChromeIds)}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium cursor-pointer"
          >
            Remove all
          </button>
        </div>
      )}

      {/* Inline New Folder input */}
      {newFolderOpen && (
        <form onSubmit={handleCreateFolder} className="flex items-center gap-2">
          <input
            type="text"
            autoFocus
            maxLength={150}
            placeholder="New folder name…"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            className="glass-input flex-1 rounded-xl px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/20 text-xs font-medium text-zinc-100 cursor-pointer"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => {
              setNewFolderOpen(false);
              setNewFolderName('');
            }}
            className="p-2 rounded-xl text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </form>
      )}

      {/* Search, source filter (All / From Chrome / Added here), Hidden count & sort */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter bookmarks or folders…"
              aria-label="Search bookmarks"
              className="glass-input w-full rounded-xl pl-9 pr-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div
            role="group"
            aria-label="Sort bookmarks"
            className="inline-flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] shrink-0"
          >
            {(
              [
                { id: 'custom', label: 'Custom' },
                { id: 'recent', label: 'Recent' },
                { id: 'alpha', label: 'A–Z' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => changeSort(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  sortMode === opt.id
                    ? 'bg-white/[0.14] text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Filter bookmark source"
            className="inline-flex items-center p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.07]"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'chrome', label: 'From Chrome' },
                { id: 'local', label: 'Added here' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSourceFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  sourceFilter === opt.id
                    ? 'bg-white/[0.13] text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {dismissedChromeCount > 0 && (
            <button
              type="button"
              onClick={onOpenHiddenChrome}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer tabular-nums"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Hidden from Chrome ({dismissedChromeCount})
            </button>
          )}
        </div>
      </div>

      {/* Multi-select bulk actions */}
      {selectMode && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.06] border border-white/[0.12] px-3.5 py-2 text-xs">
          <span className="text-zinc-200 font-medium tabular-nums">
            {selectedIds.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target folder for move"
              value={bulkMoveTarget}
              onChange={(e) => setBulkMoveTarget(e.target.value)}
              className="glass-input rounded-lg px-2.5 py-1 text-xs text-zinc-100 bg-zinc-950"
            >
              <option value="">Unfiled (Root)</option>
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBulkMove}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-zinc-100 font-medium cursor-pointer"
            >
              Move
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Virtualized collapsible folder list */}
      {loading ? (
        <div className="space-y-2 py-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-11 rounded-xl bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-zinc-300">
            {search || sourceFilter !== 'all'
              ? 'No bookmarks match your current filter.'
              : 'No synced bookmarks yet.'}
          </p>
          <p className="text-xs text-zinc-500">
            {search || sourceFilter !== 'all'
              ? 'Try clearing your search or switching to All.'
              : 'Add a local bookmark, sync a one-way copy from Chrome, or import an HTML/JSON file.'}
          </p>
          {!search && sourceFilter === 'all' && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={onOpenChromeSync}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync from Chrome
              </button>
              <button
                type="button"
                onClick={onOpenImportModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-medium cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import file
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          ref={listParentRef}
          className="max-h-[58vh] min-h-[160px] overflow-y-auto scrollbar-thin border-t border-white/[0.07] pt-1"
        >
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              position: 'relative',
              width: '100%',
            }}
          >
            {virtualItems.map((vItem) => {
              const row = rows[vItem.index];
              if (!row) return null;
              const indentPx = Math.min(row.depth, 5) * 20;

              return (
                <div
                  key={row.key}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${vItem.size}px`,
                    transform: `translateY(${vItem.start}px)`,
                    paddingLeft: `${indentPx}px`,
                  }}
                  className="flex items-center"
                >
                  {row.kind === 'folder' ? (
                    <div className="group w-full h-10 flex items-center justify-between gap-2 px-2 rounded-xl hover:bg-white/[0.05] transition-colors">
                      {renamingFolderId === row.folder.id ? (
                        <form
                          className="flex-1 flex items-center gap-2"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            await onRenameFolder(row.folder.id, renameValue);
                            setRenamingFolderId(null);
                          }}
                        >
                          <input
                            type="text"
                            autoFocus
                            maxLength={150}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => setRenamingFolderId(null)}
                            className="glass-input flex-1 rounded-lg px-2 py-1 text-xs text-zinc-100"
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleFolder(row.folder.id)}
                          aria-expanded={!row.collapsed}
                          className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-zinc-300 rounded-lg py-1"
                        >
                          {row.collapsed ? (
                            <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                          )}
                          {row.collapsed ? (
                            <Folder className="w-4 h-4 text-zinc-400 shrink-0" />
                          ) : (
                            <FolderOpen className="w-4 h-4 text-zinc-200 shrink-0" />
                          )}
                          <span className="text-sm font-medium text-zinc-100 truncate">
                            {row.folder.name}
                          </span>
                          <span className="text-xs text-zinc-500 tabular-nums shrink-0">
                            · {row.totalCount}
                          </span>
                        </button>
                      )}

                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          aria-label={`Rename folder ${row.folder.name}`}
                          onClick={() => {
                            setRenamingFolderId(row.folder.id);
                            setRenameValue(row.folder.name);
                          }}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete folder ${row.folder.name}`}
                          onClick={() => onSoftDeleteFolder(row.folder.id)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="group w-full flex flex-col justify-center px-2 py-1 rounded-xl hover:bg-white/[0.05] transition-colors">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex-1 min-w-0 flex items-center gap-2.5">
                          {selectMode && (
                            <button
                              type="button"
                              onClick={() => toggleSelect(row.bookmark.id)}
                              aria-label={`Select ${row.bookmark.title}`}
                              className="text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                            >
                              {selectedIds.has(row.bookmark.id) ? (
                                <CheckSquare className="w-4 h-4 text-zinc-100" />
                              ) : (
                                <Square className="w-4 h-4 text-zinc-500" />
                              )}
                            </button>
                          )}
                          <SiteFavicon
                            title={row.bookmark.title}
                            url={row.bookmark.url}
                            iconUrl={row.bookmark.faviconUrl}
                            sizeClass="w-4 h-4"
                            textClass="text-[10px]"
                            roundedClass="rounded"
                          />
                          <a
                            href={row.bookmark.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              if (selectMode) {
                                e.preventDefault();
                                toggleSelect(row.bookmark.id);
                              }
                            }}
                            className="flex-1 min-w-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-zinc-300 rounded"
                          >
                            <span className="text-sm text-zinc-200 group-hover:text-white truncate">
                              {row.bookmark.title}
                            </span>
                            {row.bookmark.source === 'chrome' && (
                              <img
                                src="/icons/google/chrome.svg"
                                alt="From Chrome"
                                title={
                                  row.bookmark.userModified
                                    ? 'Copied from Chrome (edited here)'
                                    : 'Copied from Chrome'
                                }
                                className="w-3 h-3 opacity-60 shrink-0"
                              />
                            )}
                            <span className="hidden sm:inline text-xs text-zinc-500 truncate">
                              · {extractDomain(row.bookmark.url)}
                              {row.folderLabel ? ` · ${row.folderLabel}` : ''}
                            </span>
                          </a>
                        </div>

                        {!selectMode && (
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity shrink-0">
                            {row.bookmark.source === 'chrome' &&
                              row.bookmark.userModified &&
                              row.bookmark.base &&
                              !row.bookmark.conflict && (
                                <button
                                  type="button"
                                  title="Reset to Chrome version"
                                  aria-label={`Reset ${row.bookmark.title} to Chrome version`}
                                  onClick={() => onResetBookmarkToChrome(row.bookmark.id)}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-sky-300 hover:bg-white/10 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            <a
                              href={row.bookmark.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${row.bookmark.title} in new tab`}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              aria-label={`Edit ${row.bookmark.title}`}
                              onClick={() => {
                                setEditingBm(row.bookmark);
                                setFormOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${row.bookmark.title}`}
                              onClick={() => onSoftDeleteBookmarks([row.bookmark.id])}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {row.bookmark.conflict && (
                        <div className="flex items-center gap-2 pl-6 pt-0.5 text-[11px] text-amber-300">
                          <span className="truncate">
                            Chrome has a newer version ({row.bookmark.conflict.title})
                          </span>
                          <button
                            type="button"
                            onClick={() => onResolveBookmarkConflict(row.bookmark.id, 'keep-mine')}
                            className="text-zinc-200 hover:text-white underline underline-offset-2 shrink-0 cursor-pointer"
                          >
                            Keep mine
                          </button>
                          <span className="text-zinc-600">·</span>
                          <button
                            type="button"
                            onClick={() =>
                              onResolveBookmarkConflict(row.bookmark.id, 'take-chrome')
                            }
                            className="text-amber-200 hover:text-white underline underline-offset-2 shrink-0 cursor-pointer"
                          >
                            Take Chrome&apos;s
                          </button>
                        </div>
                      )}

                      {!row.bookmark.conflict && row.bookmark.removedInChrome && (
                        <div className="flex items-center gap-2 pl-6 pt-0.5 text-[11px] text-zinc-400">
                          <span>No longer in Chrome</span>
                          <span className="text-zinc-600">·</span>
                          <button
                            type="button"
                            onClick={() => onSoftDeleteBookmarks([row.bookmark.id])}
                            className="text-rose-300 hover:text-rose-200 underline underline-offset-2 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <BookmarkFormModal
        open={formOpen}
        editing={editingBm}
        folders={folders}
        onClose={() => {
          setFormOpen(false);
          setEditingBm(null);
        }}
        onCreateFolder={onAddFolder}
        onSave={async (input) => {
          if (editingBm) {
            await onUpdateBookmark(editingBm.id, input);
          } else {
            await onAddBookmark(input);
          }
        }}
      />
    </section>
  );
};
