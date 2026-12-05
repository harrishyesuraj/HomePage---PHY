import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileUp, Folder, Loader2, X } from 'lucide-react';
import type { ImportedBookmarkEntry, ImportPreview } from '../types';
import {
  buildImportPreview,
  parseJsonBookmarks,
  parseNetscapeHtml,
} from '../utils/urlAndBookmarks';

interface ImportBookmarksModalProps {
  open: boolean;
  existingNormalizedUrls: Set<string>;
  onClose: () => void;
  onCommitImport: (
    entries: ImportedBookmarkEntry[],
  ) => Promise<{ addedBookmarks: number; addedFolders: number }>;
}

const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ImportBookmarksModal: React.FC<ImportBookmarksModalProps> = ({
  open,
  existingNormalizedUrls,
  onClose,
  onCommitImport,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [doneSummary, setDoneSummary] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setPreview(null);
    setError(null);
    setImporting(false);
    setDoneSummary(null);
  }, [open]);

  if (!open) return null;

  const handleFile = async (file: File) => {
    setError(null);
    setDoneSummary(null);
    setPreview(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError('File exceeds the 10 MB size limit.');
      return;
    }
    setFileName(file.name);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const parsed =
        lower.endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[')
          ? parseJsonBookmarks(text)
          : parseNetscapeHtml(text);

      if (parsed.entries.length === 0) {
        setError('No valid http(s) bookmarks were found in that file.');
        return;
      }

      setPreview(buildImportPreview(parsed.entries, parsed.invalidCount, existingNormalizedUrls));
    } catch {
      setError('Could not read that bookmark file. Please select a valid Netscape HTML or JSON export.');
    }
  };

  const handleCommit = async () => {
    if (!preview || preview.uniqueToAdd.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const res = await onCommitImport(preview.uniqueToAdd);
      setDoneSummary(
        `Imported ${res.addedBookmarks} bookmark${res.addedBookmarks === 1 ? '' : 's'}${
          res.addedFolders > 0 ? ` across ${res.addedFolders} new folder${res.addedFolders === 1 ? '' : 's'}` : ''
        }.`,
      );
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !importing) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        className="glass-popover w-full max-w-lg rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 id="import-modal-title" className="font-display text-base font-semibold text-zinc-100">
              Import bookmarks
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Upload a Netscape HTML export from Chrome, Edge, Firefox, or Safari, or a JSON file.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".html,.htm,.json,text/html,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />

        {!doneSummary && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={importing}
            className="w-full rounded-2xl border border-dashed border-white/20 hover:border-white/40 bg-white/[0.02] hover:bg-white/[0.04] py-7 px-4 flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FileUp className="w-6 h-6 text-zinc-300" />
            <span className="text-sm font-medium text-zinc-200">
              {fileName ? `Selected: ${fileName}` : 'Choose HTML or JSON file'}
            </span>
            <span className="text-xs text-zinc-500">
              Duplicates are removed automatically by normalized URL (ignores www., trailing slash, #hash, and tracking params)
            </span>
          </button>
        )}

        {preview && (
          <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
              <span className="text-zinc-100 font-medium">
                {preview.uniqueToAdd.length} new to import
              </span>
              <span className="text-zinc-500">·</span>
              <span className="text-zinc-400">{preview.totalFound} total found</span>
              <span className="text-zinc-500">·</span>
              <span className="text-amber-300/90">{preview.duplicateCount} duplicates skipped</span>
              {preview.invalidCount > 0 && (
                <>
                  <span className="text-zinc-500">·</span>
                  <span className="text-zinc-500">{preview.invalidCount} non-http skipped</span>
                </>
              )}
            </div>

            {preview.folderPaths.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs text-zinc-400">
                  Folders to preserve ({preview.folderPaths.length}):
                </p>
                <div className="max-h-28 overflow-y-auto scrollbar-thin space-y-1 pr-1">
                  {preview.folderPaths.slice(0, 30).map((fp) => (
                    <div key={fp} className="flex items-center gap-2 text-xs text-zinc-300 truncate">
                      <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="truncate">{fp}</span>
                    </div>
                  ))}
                  {preview.folderPaths.length > 30 && (
                    <p className="text-[11px] text-zinc-500">
                      and {preview.folderPaths.length - 30} more folders…
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {doneSummary && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-4 flex items-center gap-3 text-sm text-emerald-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{doneSummary}</span>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-rose-300">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="px-4 py-2 rounded-xl text-sm text-zinc-300 hover:text-white hover:bg-white/[0.07] cursor-pointer disabled:opacity-40"
          >
            {doneSummary ? 'Done' : 'Cancel'}
          </button>
          {preview && !doneSummary && (
            <button
              type="button"
              onClick={handleCommit}
              disabled={importing || preview.uniqueToAdd.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-50 cursor-pointer"
            >
              {importing && <Loader2 className="w-4 h-4 animate-spin" />}
              {importing
                ? 'Importing…'
                : `Import ${preview.uniqueToAdd.length} bookmark${preview.uniqueToAdd.length === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
