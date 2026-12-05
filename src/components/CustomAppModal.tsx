import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CustomAppItem } from '../types';
import { ensureHttpUrl } from '../utils/urlAndBookmarks';

interface CustomAppModalProps {
  open: boolean;
  editing: CustomAppItem | null;
  onClose: () => void;
  onSave: (input: { title: string; url: string }) => Promise<void>;
}

export const CustomAppModal: React.FC<CustomAppModalProps> = ({
  open,
  editing,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(editing?.title ?? '');
    setUrl(editing?.url ?? '');
    setError(null);
    setSaving(false);
  }, [open, editing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanTitle = title.trim();
    const safeUrl = ensureHttpUrl(url);
    if (!cleanTitle) {
      setError('Please enter a name for the app.');
      return;
    }
    if (!safeUrl) {
      setError('Please enter a valid web address (e.g. https://github.com).');
      return;
    }
    setSaving(true);
    try {
      await onSave({ title: cleanTitle.slice(0, 80), url: safeUrl });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save app.');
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
        aria-labelledby="custom-app-modal-title"
        className="glass-popover w-full max-w-sm rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 id="custom-app-modal-title" className="font-display text-base font-semibold text-zinc-100">
            {editing ? 'Edit custom app' : 'Add custom app'}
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
            <label htmlFor="custom-app-name" className="block text-xs font-medium text-zinc-300">
              Name
            </label>
            <input
              id="custom-app-name"
              type="text"
              autoFocus
              maxLength={80}
              placeholder="GitHub"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="custom-app-url" className="block text-xs font-medium text-zinc-300">
              URL
            </label>
            <input
              id="custom-app-url"
              type="text"
              maxLength={2048}
              placeholder="https://github.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
            <p className="text-[11px] text-zinc-500">
              The site&apos;s real icon is fetched automatically through our private server resolver.
            </p>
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
              {saving ? 'Saving…' : editing ? 'Save' : 'Add app'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
