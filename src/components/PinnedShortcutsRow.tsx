import React, { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronDown, MoreVertical, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { PinnedShortcut } from '../types';
import { SiteFavicon } from './SiteFavicon';
import { getExternalLinkAttrs } from '../utils/linkAttrs';
import {
  MAX_PINNED_SHORTCUTS,
  reorderPinnedShortcuts,
  validatePinnedShortcutInput,
} from '../utils/wallpaperUtils';

interface PinnedShortcutsRowProps {
  shortcuts: readonly PinnedShortcut[];
  expanded: boolean;
  openLinksInNewTab: boolean;
  isDarkText: boolean;
  onToggleExpanded: (next: boolean) => void;
  onAddShortcut: (input: { title: string; url: string }) => Promise<string | null>;
  onUpdateShortcut: (id: string, input: { title: string; url: string }) => Promise<string | null>;
  onRemoveShortcut: (id: string) => Promise<void>;
  onReorderShortcuts: (next: PinnedShortcut[]) => Promise<void>;
}

const DEFAULT_ROW_DESKTOP = 8;
const DEFAULT_ROW_MOBILE = 9; // +1 "Add" tile = up to 2 rows of 5 on mobile

interface SortableTileProps {
  shortcut: PinnedShortcut;
  openLinksInNewTab: boolean;
  isDarkText: boolean;
  onEdit: (item: PinnedShortcut) => void;
  onRemove: (id: string) => void;
}

const SortableShortcutTile: React.FC<SortableTileProps> = ({
  shortcut,
  openLinksInNewTab,
  isDarkText,
  onEdit,
  onRemove,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: shortcut.id,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : menuOpen ? 25 : undefined,
    opacity: isDragging ? 0.85 : 1,
  };

  const linkAttrs = getExternalLinkAttrs(openLinksInNewTab);
  const labelShadow = isDarkText ? 'hero-text-shadow-light' : 'hero-text-shadow';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group relative flex flex-col items-center w-[72px] sm:w-[84px]"
    >
      <a
        href={shortcut.url}
        {...linkAttrs}
        {...attributes}
        {...listeners}
        className="w-full flex flex-col items-center gap-2 py-2 px-1 rounded-2xl hover:bg-white/[0.1] active:scale-[0.97] transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 touch-manipulation"
      >
        <span className="w-12 h-12 rounded-full glass-surface shadow-[0_6px_20px_rgba(0,0,0,0.28)] flex items-center justify-center group-hover:scale-[1.04] transition-transform duration-150 motion-reduce:transition-none">
          <SiteFavicon
            title={shortcut.title}
            url={shortcut.url}
            iconUrl={shortcut.iconUrl}
            sizeClass="w-6 h-6"
            textClass="text-xs"
            roundedClass="rounded-md"
          />
        </span>
        <span
          className={`text-[11px] sm:text-xs font-medium truncate max-w-full leading-tight ${labelShadow}`}
          style={{ color: 'var(--hero-text, #f8fafc)' }}
        >
          {shortcut.title}
        </span>
      </a>

      <button
        type="button"
        aria-label={`More actions for ${shortcut.title}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setMenuOpen((v) => !v);
        }}
        className="absolute top-1 right-0.5 w-6 h-6 rounded-full bg-zinc-900/80 border border-white/15 text-zinc-200 hover:bg-zinc-800 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 inline-flex items-center justify-center transition-opacity cursor-pointer"
      >
        <MoreVertical className="w-3 h-3" aria-hidden="true" />
      </button>

      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            className="absolute top-8 right-0 z-30 glass-popover rounded-xl p-1 w-32 shadow-xl space-y-0.5"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onEdit(shortcut);
              }}
              className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/[0.1] cursor-pointer"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onRemove(shortcut.id);
              }}
              className="w-full min-h-[36px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              Remove
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export const PinnedShortcutsRow: React.FC<PinnedShortcutsRowProps> = ({
  shortcuts,
  expanded,
  openLinksInNewTab,
  isDarkText,
  onToggleExpanded,
  onAddShortcut,
  onUpdateShortcut,
  onRemoveShortcut,
  onReorderShortcuts,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PinnedShortcut | null>(null);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
  );

  const collapsedLimit = isMobile ? DEFAULT_ROW_MOBILE : DEFAULT_ROW_DESKTOP;
  const hasOverflow = shortcuts.length > collapsedLimit;
  const visibleShortcuts = useMemo(
    () => (expanded ? shortcuts : shortcuts.slice(0, collapsedLimit)),
    [shortcuts, expanded, collapsedLimit],
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = shortcuts.findIndex((s) => s.id === active.id);
    const newIdx = shortcuts.findIndex((s) => s.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    onReorderShortcuts(reorderPinnedShortcuts(shortcuts, oldIdx, newIdx)).catch(() => {});
  };

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setUrl('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (item: PinnedShortcut) => {
    setEditing(item);
    setTitle(item.title);
    setUrl(item.url);
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePinnedShortcutInput(title, url);
    if (check.ok === false) {
      setError(check.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const errMsg = editing
        ? await onUpdateShortcut(editing.id, { title: check.title, url: check.url })
        : await onAddShortcut({ title: check.title, url: check.url });
      if (errMsg) {
        setError(errMsg);
      } else {
        setModalOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const labelShadow = isDarkText ? 'hero-text-shadow-light' : 'hero-text-shadow';

  return (
    <div className="w-full max-w-[820px] mx-auto flex flex-col items-center">
      {shortcuts.length === 0 ? (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={openAdd}
            className="flex flex-col items-center gap-2 py-2 px-3 rounded-2xl hover:bg-white/[0.1] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          >
            <span className="w-12 h-12 rounded-full glass-surface flex items-center justify-center text-zinc-100">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </span>
            <span
              className={`text-xs font-medium ${labelShadow}`}
              style={{ color: 'var(--hero-text, #f8fafc)' }}
            >
              Add shortcut
            </span>
          </button>
          <p
            className={`text-xs ${labelShadow}`}
            style={{ color: 'var(--hero-subtext, rgba(244,244,245,0.75))' }}
          >
            Pin your favorite sites here
          </p>
        </div>
      ) : (
        <>
          <div
            className="w-full overflow-hidden transition-[max-height] duration-200 ease-out motion-reduce:transition-none"
            style={{ maxHeight: expanded ? '560px' : isMobile ? '220px' : '116px' }}
          >
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={visibleShortcuts.map((s) => s.id)}
                strategy={rectSortingStrategy}
              >
                <div className="flex flex-wrap items-start justify-center gap-x-1.5 sm:gap-x-2 gap-y-2">
                  {visibleShortcuts.map((shortcut) => (
                    <SortableShortcutTile
                      key={shortcut.id}
                      shortcut={shortcut}
                      openLinksInNewTab={openLinksInNewTab}
                      isDarkText={isDarkText}
                      onEdit={openEdit}
                      onRemove={(id) => {
                        onRemoveShortcut(id).catch(() => {});
                      }}
                    />
                  ))}

                  {shortcuts.length < MAX_PINNED_SHORTCUTS && (
                    <button
                      type="button"
                      onClick={openAdd}
                      aria-label="Add shortcut"
                      className="flex flex-col items-center gap-2 py-2 px-1 w-[72px] sm:w-[84px] rounded-2xl hover:bg-white/[0.1] active:scale-[0.97] transition-all duration-150 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                    >
                      <span className="w-12 h-12 rounded-full glass-surface flex items-center justify-center text-zinc-200">
                        <Plus className="w-5 h-5" aria-hidden="true" />
                      </span>
                      <span
                        className={`text-[11px] sm:text-xs font-medium truncate max-w-full leading-tight ${labelShadow}`}
                        style={{ color: 'var(--hero-text, #f8fafc)' }}
                      >
                        Add
                      </span>
                    </button>
                  )}
                </div>
              </SortableContext>
            </DndContext>
          </div>

          {hasOverflow && (
            <button
              type="button"
              onClick={() => onToggleExpanded(!expanded)}
              aria-expanded={expanded}
              className="mt-2 min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full glass-surface hover:bg-white/[0.14] text-xs font-medium text-zinc-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              {expanded ? 'Show less' : `Show more (${shortcuts.length - collapsedLimit})`}
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 motion-reduce:transition-none ${
                  expanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          )}
        </>
      )}

      {/* Add / Edit Shortcut Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Edit shortcut' : 'Add shortcut'}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="glass-popover w-full max-w-sm rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-zinc-100">
                {editing ? 'Edit shortcut' : 'Add shortcut'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Name</label>
                <input
                  type="text"
                  maxLength={40}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="GitHub"
                  autoFocus
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">URL (https:// only)</label>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://github.com"
                  className="glass-input w-full rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
                />
              </div>
              {error && <p className="text-xs text-rose-300">{error}</p>}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving…' : editing ? 'Save' : 'Add'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
