import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { CustomAiAgentItem } from '../types';

interface AiAgentModalProps {
  open: boolean;
  editing: CustomAiAgentItem | null;
  onClose: () => void;
  onSave: (input: {
    name: string;
    url: string;
    newChatUrl?: string;
    promptUrlTemplate?: string;
  }) => Promise<void>;
}

export const AiAgentModal: React.FC<AiAgentModalProps> = ({ open, editing, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [newChatUrl, setNewChatUrl] = useState('');
  const [promptUrlTemplate, setPromptUrlTemplate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? '');
    setUrl(editing?.url ?? '');
    setNewChatUrl(editing?.newChatUrl ?? '');
    setPromptUrlTemplate(editing?.promptUrlTemplate ?? '');
    setError(null);
  }, [open, editing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) {
      setError('Name and URL are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: name.trim(),
        url: url.trim(),
        newChatUrl: newChatUrl.trim() || undefined,
        promptUrlTemplate: promptUrlTemplate.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save AI agent.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-agent-modal-title"
        className="glass-popover w-full max-w-md rounded-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08]">
          <h2 id="ai-agent-modal-title" className="font-display text-sm font-semibold text-zinc-100">
            {editing ? 'Edit AI agent' : 'Add AI agent'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-sm">
          <div className="space-y-1">
            <label htmlFor="agent-name" className="text-xs text-zinc-300 font-medium">
              Name
            </label>
            <input
              id="agent-name"
              type="text"
              autoFocus
              maxLength={80}
              required
              placeholder="e.g. Phind, Poe, Kagi Assistant"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="agent-url" className="text-xs text-zinc-300 font-medium">
              Site URL
            </label>
            <input
              id="agent-url"
              type="url"
              maxLength={2048}
              required
              placeholder="https://example.com/"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="agent-new-chat" className="text-xs text-zinc-300 font-medium">
              New chat URL <span className="text-zinc-500 font-normal">(optional)</span>
            </label>
            <input
              id="agent-new-chat"
              type="url"
              maxLength={2048}
              placeholder="Defaults to Site URL"
              value={newChatUrl}
              onChange={(e) => setNewChatUrl(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="agent-prompt-tpl" className="text-xs text-zinc-300 font-medium">
              Prompt URL template <span className="text-zinc-500 font-normal">(optional)</span>
            </label>
            <input
              id="agent-prompt-tpl"
              type="text"
              maxLength={2048}
              placeholder="https://example.com/new?q={query}"
              value={promptUrlTemplate}
              onChange={(e) => setPromptUrlTemplate(e.target.value)}
              className="glass-input w-full rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 font-mono"
            />
            <p className="text-[11px] text-zinc-500">
              Include <code>{'{query}'}</code> if the site supports prefilled prompts. Leave blank
              to copy your prompt to the clipboard instead.
            </p>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
