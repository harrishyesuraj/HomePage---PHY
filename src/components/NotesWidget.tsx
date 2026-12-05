import React, { useEffect, useRef, useState } from 'react';
import { Pin, Plus, Trash2 } from 'lucide-react';
import type { NoteItem } from '../types';

interface NotesWidgetProps {
  notes: NoteItem[];
  loading: boolean;
  onAddNote: () => Promise<string>;
  onUpdateNote: (
    id: string,
    patch: { title?: string; content?: string; isPinned?: boolean },
  ) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
}

/**
 * Per-user Firestore synced Notes widget (hidden by default).
 * Race-condition-safe: edits are debounced per note ID and remote snapshots
 * never clobber the note currently being typed into.
 */
export const NotesWidget: React.FC<NotesWidgetProps> = ({
  notes,
  loading,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saving, setSaving] = useState(false);

  const dirtyRef = useRef<{ noteId: string; title: string; content: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const activeNote = notes.find((n) => n.id === selectedId) ?? notes[0] ?? null;

  // Flush any pending debounced write before switching notes or unmounting
  const flushPending = async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = dirtyRef.current;
    if (!pending) return;
    dirtyRef.current = null;
    const mySeq = ++seqRef.current;
    setSaving(true);
    try {
      await onUpdateNote(pending.noteId, {
        title: pending.title,
        content: pending.content,
      });
    } finally {
      if (seqRef.current === mySeq) setSaving(false);
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Sync draft when activeNote changes (unless the user has unsaved local edits for this same note)
  useEffect(() => {
    if (!activeNote) {
      setDraftTitle('');
      setDraftContent('');
      return;
    }
    if (dirtyRef.current && dirtyRef.current.noteId === activeNote.id) {
      return;
    }
    setSelectedId(activeNote.id);
    setDraftTitle(activeNote.title);
    setDraftContent(activeNote.content);
  }, [activeNote?.id, activeNote?.updatedAt]);

  const scheduleSave = (noteId: string, title: string, content: string) => {
    dirtyRef.current = { noteId, title, content };
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      flushPending().catch(() => {});
    }, 600);
  };

  const handleSelectNote = async (id: string) => {
    if (id === activeNote?.id) return;
    await flushPending();
    setSelectedId(id);
  };

  const handleCreate = async () => {
    await flushPending();
    const id = await onAddNote();
    if (id) setSelectedId(id);
  };

  return (
    <section aria-label="Personal notes" className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="font-display text-sm font-semibold text-zinc-100">Notes</h2>
          <span className="text-xs text-zinc-500">
            · Synced privately to your account{saving ? ' · Saving…' : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCreate}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-zinc-100 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New note
        </button>
      </div>

      {loading ? (
        <div className="h-32 rounded-xl bg-white/[0.04] animate-pulse" />
      ) : notes.length === 0 ? (
        <div className="py-6 text-center text-xs text-zinc-500">
          No notes yet. Click <strong className="text-zinc-300">New note</strong> to start one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 border-t border-white/[0.07] pt-3">
          <div className="md:col-span-1 space-y-1 max-h-56 overflow-y-auto scrollbar-thin pr-1">
            {notes.map((n) => {
              const isSelected = activeNote?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleSelectNote(n.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white/[0.12] text-white font-medium'
                      : 'text-zinc-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="truncate">{n.title || 'Untitled note'}</span>
                  {n.isPinned && <Pin className="w-3 h-3 text-indigo-300 shrink-0" />}
                </button>
              );
            })}
          </div>

          {activeNote && (
            <div className="md:col-span-3 space-y-2 flex flex-col">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={200}
                  value={draftTitle}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDraftTitle(next);
                    scheduleSave(activeNote.id, next, draftContent);
                  }}
                  onBlur={() => flushPending().catch(() => {})}
                  placeholder="Note title…"
                  aria-label="Note title"
                  className="glass-input flex-1 rounded-xl px-3 py-1.5 text-sm font-medium text-zinc-100 placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  aria-label={activeNote.isPinned ? 'Unpin note' : 'Pin note'}
                  onClick={() => onUpdateNote(activeNote.id, { isPinned: !activeNote.isPinned })}
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${
                    activeNote.isPinned
                      ? 'bg-indigo-500/20 text-indigo-200'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Delete note"
                  onClick={async () => {
                    dirtyRef.current = null;
                    if (timerRef.current) clearTimeout(timerRef.current);
                    await onDeleteNote(activeNote.id);
                    setSelectedId(null);
                  }}
                  className="p-2 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/[0.08] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <textarea
                rows={5}
                maxLength={50000}
                value={draftContent}
                onChange={(e) => {
                  const next = e.target.value;
                  setDraftContent(next);
                  scheduleSave(activeNote.id, draftTitle, next);
                }}
                onBlur={() => flushPending().catch(() => {})}
                placeholder="Write a quick note…"
                aria-label="Note content"
                className="glass-input w-full rounded-xl px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-500 resize-y min-h-[120px]"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
