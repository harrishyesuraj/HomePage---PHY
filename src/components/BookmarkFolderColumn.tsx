import React, { useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Pencil,
  Pin,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type { BookmarkItem, ConflictChoice, FolderItem } from '../types';
import { extractDomain } from '../utils/urlAndBookmarks';
import { getExternalLinkAttrs } from '../utils/linkAttrs';
import { SiteFavicon } from './SiteFavicon';

export interface BookmarkFolderGroupEntry {
  key: string;
  kind: 'subfolder' | 'bookmark';
  depth: number;
  folder?: FolderItem;
  bookmark?: BookmarkItem;
  subLabel?: string;
}

export interface BookmarkFolderColumnProps {
  groupKey: string;
  folder: FolderItem | null; // null = Unfiled (Root)
  title: string;
  entries: BookmarkFolderGroupEntry[];
  totalBookmarks: number;
  collapsed: boolean;
  selectMode: boolean;
  selectedIds: Set<string>;
  openLinksInNewTab: boolean;
  showFavicons?: boolean;
  showDomains?: boolean;
  renamingFolderId: string | null;
  renameValue: string;
  onRenameValueChange: (val: string) => void;
  onStartRenameFolder: (folder: FolderItem) => void;
  onCommitRenameFolder: (id: string, name: string) => Promise<void>;
  onCancelRenameFolder: () => void;
  onDeleteFolder: (id: string) => Promise<void>;
  onToggleCollapse: (key: string) => void;
  onToggleSelect: (id: string) => void;
  onEditBookmark: (bm: BookmarkItem) => void;
  onDeleteBookmark: (id: string) => Promise<void>;
  onResetBookmarkToChrome: (id: string) => Promise<void>;
  onResolveBookmarkConflict: (id: string, choice: ConflictChoice) => Promise<void>;
  onPinToHome?: (bm: BookmarkItem) => void;
}

export const BookmarkFolderColumn: React.FC<BookmarkFolderColumnProps> = ({
  groupKey,
  folder,
  title,
  entries,
  totalBookmarks,
  collapsed,
  selectMode,
  selectedIds,
  openLinksInNewTab,
  showFavicons = true,
  showDomains = true,
  renamingFolderId,
  renameValue,
  onRenameValueChange,
  onStartRenameFolder,
  onCommitRenameFolder,
  onCancelRenameFolder,
  onDeleteFolder,
  onToggleCollapse,
  onToggleSelect,
  onEditBookmark,
  onDeleteBookmark,
  onResetBookmarkToChrome,
  onResolveBookmarkConflict,
  onPinToHome,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const linkAttrs = useMemo(() => getExternalLinkAttrs(openLinksInNewTab), [openLinksInNewTab]);

  const virtualizer = useVirtualizer({
    count: collapsed ? 0 : entries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => {
      const e = entries[index];
      if (e?.kind === 'bookmark' && (e.bookmark?.conflict || e.bookmark?.removedInChrome)) {
        return 56;
      }
      if (e?.kind === 'subfolder') return 30;
      return 36;
    },
    overscan: 8,
  });

  const isRenaming = Boolean(folder && renamingFolderId === folder.id);

  return (
    <div className="flex flex-col min-w-0 border-t border-white/[0.08] pt-2.5 pb-1">
      {/* Folder group header */}
      <div className="group/hdr flex items-center justify-between gap-1.5 px-1.5 pb-1.5 min-w-0">
        {isRenaming && folder ? (
          <form
            className="flex-1 flex items-center gap-1.5 min-w-0"
            onSubmit={async (e) => {
              e.preventDefault();
              await onCommitRenameFolder(folder.id, renameValue);
            }}
          >
            <input
              type="text"
              autoFocus
              maxLength={150}
              value={renameValue}
              onChange={(e) => onRenameValueChange(e.target.value)}
              onBlur={onCancelRenameFolder}
              className="glass-input flex-1 min-w-0 rounded-lg px-2 py-0.5 text-xs text-zinc-100"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => onToggleCollapse(groupKey)}
            aria-expanded={!collapsed}
            className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer rounded-md py-0.5 focus-visible:outline-2 focus-visible:outline-zinc-300"
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            )}
            {collapsed ? (
              <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 text-zinc-200 shrink-0" />
            )}
            <span className="text-[13px] font-semibold text-zinc-100 truncate">{title}</span>
            <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
              {totalBookmarks}
            </span>
          </button>
        )}

        {folder && !isRenaming && (
          <div className="flex items-center gap-0.5 opacity-0 group-hover/hdr:opacity-100 group-focus-within/hdr:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              aria-label={`Rename folder ${folder.name}`}
              onClick={() => onStartRenameFolder(folder)}
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label={`Delete folder ${folder.name}`}
              onClick={() => onDeleteFolder(folder.id)}
              className="p-1 rounded-md text-zinc-400 hover:text-rose-300 hover:bg-white/10 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Scrollable virtualized folder items */}
      {!collapsed && (
        <div
          ref={scrollRef}
          className="max-h-[290px] overflow-y-auto overflow-x-hidden scrollbar-thin pr-0.5"
        >
          {entries.length === 0 ? (
            <p className="px-2 py-2 text-[11px] text-zinc-600">Empty folder</p>
          ) : (
            <div
              style={{
                height: `${virtualizer.getTotalSize()}px`,
                position: 'relative',
                width: '100%',
              }}
            >
              {virtualizer.getVirtualItems().map((vItem) => {
                const entry = entries[vItem.index];
                if (!entry) return null;

                if (entry.kind === 'subfolder' && entry.folder) {
                  return (
                    <div
                      key={entry.key}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${vItem.size}px`,
                        transform: `translateY(${vItem.start}px)`,
                        paddingLeft: `${Math.min(entry.depth, 3) * 12}px`,
                      }}
                      className="flex items-center px-1.5 text-[11px] font-medium text-zinc-400 truncate"
                    >
                      <Folder className="w-3 h-3 text-zinc-500 mr-1.5 shrink-0" />
                      <span className="truncate">{entry.folder.name}</span>
                    </div>
                  );
                }

                const bm = entry.bookmark;
                if (!bm) return null;
                const indentPx = Math.min(entry.depth, 3) * 12;

                return (
                  <div
                    key={entry.key}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${vItem.size}px`,
                      transform: `translateY(${vItem.start}px)`,
                      paddingLeft: `${indentPx}px`,
                    }}
                    className="flex items-center overflow-hidden"
                  >
                    <div className="group/row w-full flex flex-col justify-center px-1.5 py-0.5 rounded-lg hover:bg-white/[0.06] transition-colors min-w-0">
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <div className="flex-1 min-w-0 flex items-center gap-2">
                          {selectMode && (
                            <button
                              type="button"
                              onClick={() => onToggleSelect(bm.id)}
                              aria-label={`Select ${bm.title}`}
                              className="text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                            >
                              {selectedIds.has(bm.id) ? (
                                <CheckSquare className="w-3.5 h-3.5 text-zinc-100" />
                              ) : (
                                <Square className="w-3.5 h-3.5 text-zinc-500" />
                              )}
                            </button>
                          )}
                          {showFavicons && (
                            <SiteFavicon
                              title={bm.title}
                              url={bm.url}
                              iconUrl={bm.faviconUrl}
                              sizeClass="w-3.5 h-3.5"
                              textClass="text-[9px]"
                              roundedClass="rounded"
                            />
                          )}
                          <a
                            href={bm.url}
                            {...linkAttrs}
                            onClick={(e) => {
                              if (selectMode) {
                                e.preventDefault();
                                onToggleSelect(bm.id);
                              }
                            }}
                            className="flex-1 min-w-0 flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-zinc-300 rounded"
                          >
                            <span className="text-[13px] text-zinc-200 group-hover/row:text-white truncate">
                              {bm.title}
                            </span>
                            {bm.source === 'chrome' && (
                              <img
                                src="/icons/google/chrome.svg"
                                alt=""
                                aria-hidden="true"
                                className="w-2.5 h-2.5 opacity-50 shrink-0"
                              />
                            )}
                            {showDomains && (
                              <span className="hidden 2xl:inline text-[11px] text-zinc-500 truncate ml-0.5">
                                {extractDomain(bm.url)}
                              </span>
                            )}
                          </a>
                        </div>

                        {!selectMode && (
                          <div className="hidden group-hover/row:flex group-focus-within/row:flex items-center gap-0.5 shrink-0">
                            {bm.source === 'chrome' && bm.userModified && bm.base && !bm.conflict && (
                              <button
                                type="button"
                                aria-label={`Reset ${bm.title} to Chrome version`}
                                onClick={() => onResetBookmarkToChrome(bm.id)}
                                className="p-1 rounded-md text-zinc-400 hover:text-sky-300 hover:bg-white/10 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                            {onPinToHome && (
                              <button
                                type="button"
                                title="Pin to home"
                                aria-label={`Pin ${bm.title} to home`}
                                onClick={() => onPinToHome(bm)}
                                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                              >
                                <Pin className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Edit ${bm.title}`}
                              onClick={() => onEditBookmark(bm)}
                              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${bm.title}`}
                              onClick={() => onDeleteBookmark(bm.id)}
                              className="p-1 rounded-md text-zinc-400 hover:text-rose-300 hover:bg-white/10 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {bm.conflict && (
                        <div className="flex items-center gap-1.5 pl-5 text-[10.5px] text-amber-300 truncate">
                          <span className="truncate">Updated in Chrome</span>
                          <button
                            type="button"
                            onClick={() => onResolveBookmarkConflict(bm.id, 'keep-mine')}
                            className="text-zinc-200 hover:text-white underline shrink-0 cursor-pointer"
                          >
                            Keep
                          </button>
                          <button
                            type="button"
                            onClick={() => onResolveBookmarkConflict(bm.id, 'take-chrome')}
                            className="text-amber-200 hover:text-white underline shrink-0 cursor-pointer"
                          >
                            Take
                          </button>
                        </div>
                      )}

                      {!bm.conflict && bm.removedInChrome && (
                        <div className="flex items-center gap-1.5 pl-5 text-[10.5px] text-zinc-400 truncate">
                          <span>Removed in Chrome</span>
                          <button
                            type="button"
                            onClick={() => onDeleteBookmark(bm.id)}
                            className="text-rose-300 hover:text-rose-200 underline shrink-0 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
