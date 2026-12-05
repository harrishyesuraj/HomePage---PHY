import React, { useEffect, useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import type { BookmarkItem, FolderItem } from '../types';
import { ensureHttpUrl } from '../utils/urlAndBookmarks';
import { buildFolderOptions } from '../utils/bookmarkTree';

interface BookmarkFormModalProps {
  open: boolean;
  editing: BookmarkItem | null;
  folders: FolderItem[];
  defaultFolderId?: string;
  onClose: () => void;
  onSave: (input: { title: string; url: string; folderId: string }) => Promise<void>;
  onCreateFolder: (name: string, parentId?: string) => Promise<string>;
}

export const BookmarkFormModal: React.FC<BookmarkFormModalProps> = ({
  open,
  editing,
  folders,
  defaultFolderId = '',
  onClose,
  onSave,
  onCreateFolder,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [folderId, setFolderId] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(editing?.title ?? '');
    setUrl(editing?.url ?? '');
    setFolderId(editing?.folderId ?? defaultFolderId);
    setCreatingFolder(false);
    setNewFolderName('');
    setError(null);
    setSaving(false);
  }, [open, editing, defaultFolderId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const folderOptions = buildFolderOptions(folders);

  const handleQuickFolder = async () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    try {
      const id = await onCreateFolder(clean, folderId);
      if (id) setFolderId(id);
      setNewFolderName('');
      setCreatingFolder(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create folder.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanTitle = title.trim();
    const safeUrl = ensureHttpUrl(url);
    if (!cleanTitle) {
      setError('Please enter a title.');
      return;
    }
    if (!safeUrl) {
      setError('Please enter a valid http(s) URL.');
      return;
    }
    setSaving(true);
    try {
      await onSave({ title: cleanTitle.slice(0, 300), url: safeUrl, folderId });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save bookmark.');
      setSaving(false);
    }
  };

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
        aria-labelledby="bookmark-modal-title"
        className="glass-popover w-full max-w-md rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 id="bookmark-modal-title" className="font-display text-base font-semibold text-zinc-100">
            {editing ? 'Edit bookmark' : 'Add bookmark'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="bm-title" className="block text-xs font-medium text-zinc-300">
              Title
            </label>
            <input
              id="bm-title"
              type="text"
              autoFocus
              maxLength={300}
              placeholder="MDN Web Docs"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bm-url" className="block text-xs font-medium text-zinc-300">
              URL
            </label>
            <input
              id="bm-url"
              type="text"
              maxLength={2048}
              placeholder="https://developer.mozilla.org"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="bm-folder" className="block text-xs font-medium text-zinc-300">
                Folder
              </label>
              <button
                type="button"
                onClick={() => setCreatingFolder((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                New folder
              </button>
            </div>
            <select
              id="bm-folder"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 bg-zinc-950"
            >
              <option value="">Unfiled (Root)</option>
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            {creatingFolder && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  maxLength={150}
                  placeholder="Folder name"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickFolder();
                    }
                  }}
                  className="glass-input flex-1 rounded-lg px-3 py-1.5 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleQuickFolder}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/15 hover:bg-white/20 text-zinc-100 cursor-pointer"
                >
                  Create
                </button>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm text-zinc-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-zinc-100 text-zinc-950 hover:bg-white transition-colors disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add bookmark'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
