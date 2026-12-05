import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { BookmarkItem } from '../types';
import { extractDomain } from '../utils/urlAndBookmarks';
import { SiteFavicon } from './SiteFavicon';

interface HiddenChromeModalProps {
  open: boolean;
  items: BookmarkItem[];
  onClose: () => void;
  onRestore: (id: string) => Promise<void>;
}

export const HiddenChromeModal: React.FC<HiddenChromeModalProps> = ({
  open,
  items,
  onClose,
  onRestore,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hidden-chrome-title"
        className="glass-popover w-full max-w-lg rounded-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2 id="hidden-chrome-title" className="font-display text-base font-semibold text-zinc-100">
              Hidden from Chrome ({items.length})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Chrome bookmarks you deleted here stay hidden on future syncs until restored.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto scrollbar-thin space-y-1.5">
          {items.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">
              No Chrome bookmarks are hidden.
            </p>
          ) : (
            items.map((bm) => (
              <div
                key={bm.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <SiteFavicon
                    title={bm.title}
                    url={bm.url}
                    iconUrl={bm.faviconUrl}
                    sizeClass="w-4 h-4"
                    textClass="text-[10px]"
                    roundedClass="rounded"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-200 truncate">{bm.title}</p>
                    <p className="text-[11px] text-zinc-500 truncate">
                      {extractDomain(bm.url)}
                      {bm.base?.folderPath ? ` · ${bm.base.folderPath}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestore(bm.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-zinc-100 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
