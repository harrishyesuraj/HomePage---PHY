import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  CloudUpload,
  FileUp,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  BookmarkItem,
  ChromeSnapshotItem,
  ChromeSnapshotPayload,
  ChromeSyncPreview,
  ConflictChoice,
  FolderItem,
} from '../types';
import { computeChromeSyncPreview } from '../utils/chromeBranchSync';
import {
  detectBrowserLabel,
  pingExtension,
  requestBookmarksFromExtension,
} from '../utils/extensionBridge';
import { parseJsonBookmarks, parseNetscapeHtml } from '../utils/urlAndBookmarks';

interface ChromeSyncModalProps {
  open: boolean;
  allBookmarks: BookmarkItem[];
  allFolders: FolderItem[];
  onClose: () => void;
  onFetchCloudSnapshot: () => Promise<ChromeSnapshotPayload | null>;
  onUploadCloudSnapshot: (
    payload: ChromeSnapshotPayload,
  ) => Promise<{ itemCount: number; chunkCount: number; readAt: number }>;
  onApplySync: (
    preview: ChromeSyncPreview,
    conflictChoices: Record<string, ConflictChoice>,
  ) => Promise<{
    added: number;
    updated: number;
    conflictsKept: number;
    conflictsTaken: number;
    removedMarked: number;
  }>;
}

export const ChromeSyncModal: React.FC<ChromeSyncModalProps> = ({
  open,
  allBookmarks,
  allFolders,
  onClose,
  onFetchCloudSnapshot,
  onUploadCloudSnapshot,
  onApplySync,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [sourceLabel, setSourceLabel] = useState('');
  const [loadingSource, setLoadingSource] = useState(false);
  const [streamProgress, setStreamProgress] = useState<number | null>(null);
  const [extensionStatus, setExtensionStatus] = useState<'checking' | 'connected' | 'not-found'>(
    'checking',
  );
  const [extensionVersion, setExtensionVersion] = useState<string | null>(null);
  const [showInstallSteps, setShowInstallSteps] = useState(false);
  const [lastExtensionPayload, setLastExtensionPayload] = useState<ChromeSnapshotPayload | null>(
    null,
  );
  const [uploadingSnapshot, setUploadingSnapshot] = useState(false);
  const [snapshotMsg, setSnapshotMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<ChromeSyncPreview | null>(null);
  const [conflictChoices, setConflictChoices] = useState<Record<string, ConflictChoice>>({});
  const [applying, setApplying] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buildPreviewFromItems = useCallback(
    (items: ChromeSnapshotItem[], label: string) => {
      const next = computeChromeSyncPreview(items, allBookmarks, allFolders);
      const defaults: Record<string, ConflictChoice> = {};
      for (const c of next.conflicts) defaults[c.bookmark.id] = 'keep-mine';
      setConflictChoices(defaults);
      setPreview(next);
      setSourceLabel(label);
      setError(null);
    },
    [allBookmarks, allFolders],
  );

  const detectAndReadExtension = useCallback(async () => {
    setExtensionStatus('checking');
    setExtensionVersion(null);
    setLoadingSource(true);
    setStreamProgress(null);
    setError(null);
    setDoneMsg(null);
    setSnapshotMsg(null);

    try {
      const ping = await pingExtension(2000);
      if (!ping.connected) {
        setExtensionStatus('not-found');
        return;
      }

      const ver = ping.version || '1.0';
      setExtensionStatus('connected');
      setExtensionVersion(ver);

      const res = await requestBookmarksFromExtension(15000, (received) => {
        setStreamProgress(received);
      });
      const payload: ChromeSnapshotPayload = {
        capturedAt: res.readAt,
        browserLabel: detectBrowserLabel(),
        folderCount: res.folderCount,
        items: res.items,
      };
      setLastExtensionPayload(payload);
      buildPreviewFromItems(res.items, `Live from ${payload.browserLabel} extension (v${ver})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read bookmarks from the extension.');
    } finally {
      setLoadingSource(false);
      setStreamProgress(null);
    }
  }, [buildPreviewFromItems]);

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setDoneMsg(null);
    setError(null);
    setSnapshotMsg(null);
    setSourceLabel('');
    setShowInstallSteps(false);
    setLastExtensionPayload(null);
    detectAndReadExtension();
  }, [open, detectAndReadExtension]);

  if (!open) return null;

  const handleLoadCloudSnapshot = async () => {
    setLoadingSource(true);
    setError(null);
    setDoneMsg(null);
    setSnapshotMsg(null);
    try {
      const snap = await onFetchCloudSnapshot();
      if (!snap || snap.items.length === 0) {
        setError(
          'No cloud snapshot found yet. On a browser with the extension installed, open "Sync from Chrome" and click "Upload snapshot".',
        );
        return;
      }
      const when = new Date(snap.capturedAt).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
      buildPreviewFromItems(
        snap.items,
        `${snap.browserLabel || 'Chrome'} cloud snapshot (${when})`,
      );
    } catch {
      setError('Unable to read cloud snapshot.');
    } finally {
      setLoadingSource(false);
    }
  };

  const handleUploadSnapshot = async () => {
    if (!lastExtensionPayload) return;
    setUploadingSnapshot(true);
    setError(null);
    setSnapshotMsg(null);
    try {
      const res = await onUploadCloudSnapshot(lastExtensionPayload);
      const chunkNote = res.chunkCount > 1 ? ` across ${res.chunkCount} chunks` : '';
      setSnapshotMsg(
        `Cloud snapshot uploaded (${res.itemCount.toLocaleString()} bookmarks${chunkNote}). You can now pull it from "Other device".`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload cloud snapshot.');
    } finally {
      setUploadingSnapshot(false);
    }
  };

  const handleLoadFile = async (file: File) => {
    setLoadingSource(true);
    setError(null);
    setDoneMsg(null);
    setSnapshotMsg(null);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const parsed =
        lower.endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[')
          ? parseJsonBookmarks(text)
          : parseNetscapeHtml(text);
      if (parsed.entries.length === 0) {
        setError('No valid http(s) bookmarks found in that file.');
        return;
      }
      const items: ChromeSnapshotItem[] = parsed.entries.map((e) => ({
        chromeId: '',
        title: e.title,
        url: e.url,
        folderPath: e.folderPath,
      }));
      buildPreviewFromItems(items, `File: ${file.name}`);
    } catch {
      setError('Could not read that Chrome export file.');
    } finally {
      setLoadingSource(false);
    }
  };

  const handleConfirmApply = async () => {
    if (!preview) return;
    setApplying(true);
    setError(null);
    try {
      const res = await onApplySync(preview, conflictChoices);
      const parts: string[] = [];
      if (res.added > 0) parts.push(`${res.added} added`);
      if (res.updated > 0) parts.push(`${res.updated} updated`);
      if (res.conflictsTaken > 0) parts.push(`${res.conflictsTaken} took Chrome's`);
      if (res.conflictsKept > 0) parts.push(`${res.conflictsKept} kept yours (flagged)`);
      if (res.removedMarked > 0) parts.push(`${res.removedMarked} marked no longer in Chrome`);
      setDoneMsg(parts.length > 0 ? `Sync applied: ${parts.join(' · ')}.` : 'Already up to date with Chrome.');
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setApplying(false);
    }
  };

  const s = preview?.summary;
  const hasChanges =
    Boolean(preview) &&
    ((s?.newCount ?? 0) > 0 ||
      (s?.updatedCount ?? 0) > 0 ||
      (s?.removedCount ?? 0) > 0 ||
      (s?.conflictCount ?? 0) > 0 ||
      (preview?.restoredInChrome.length ?? 0) > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !applying && !uploadingSnapshot) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="chrome-sync-title"
        className="glass-popover w-full max-w-xl rounded-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <img src="/icons/google/chrome.svg" alt="" className="w-5 h-5" />
            <div>
              <h2 id="chrome-sync-title" className="font-display text-base font-semibold text-zinc-100">
                Sync from Chrome
              </h2>
              <p className="text-xs text-zinc-400">
                One-way read-only copy. Changes here never affect Chrome.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={applying || uploadingSnapshot}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto scrollbar-thin space-y-4 text-sm">
          <input
            ref={fileRef}
            type="file"
            accept=".html,.htm,.json,text/html,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleLoadFile(f);
              e.target.value = '';
            }}
          />

          {/* Extension connection status strip */}
          {extensionStatus === 'connected' && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/[0.08] border border-emerald-400/20 px-3.5 py-2 text-xs text-emerald-200">
              <span className="inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                Extension connected (v{extensionVersion || '1.0'})
              </span>
              {lastExtensionPayload && (
                <button
                  type="button"
                  onClick={handleUploadSnapshot}
                  disabled={uploadingSnapshot || applying}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.1] hover:bg-white/[0.18] text-zinc-100 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                >
                  {uploadingSnapshot ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <CloudUpload className="w-3 h-3" />
                  )}
                  {uploadingSnapshot ? 'Uploading…' : 'Upload snapshot'}
                </button>
              )}
            </div>
          )}

          {loadingSource && (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-5 h-5 animate-spin text-zinc-200" />
              <span>
                {extensionStatus === 'checking'
                  ? 'Checking for companion extension…'
                  : streamProgress !== null
                    ? `Reading bookmarks (${streamProgress.toLocaleString()} received)…`
                    : 'Reading Chrome bookmarks…'}
              </span>
            </div>
          )}

          {!loadingSource && !preview && !doneMsg && (
            <div className="space-y-3">
              {extensionStatus === 'not-found' && (
                <div className="rounded-xl bg-white/[0.035] border border-white/[0.08] p-3.5 space-y-2.5">
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    The companion read-only Chrome/Edge extension wasn&apos;t detected on this tab.
                    Make sure it&apos;s loaded and matches this URL, then click{' '}
                    <strong className="text-zinc-100">Retry</strong> — or use a cloud snapshot or
                    export file below.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={detectAndReadExtension}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowInstallSteps((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] text-zinc-200 text-xs cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Install steps
                      {showInstallSteps ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {showInstallSteps && (
                    <ol className="list-decimal list-inside space-y-1.5 pt-2 border-t border-white/[0.07] text-[11.5px] text-zinc-400 leading-relaxed">
                      <li>
                        Download the <code className="text-zinc-200">/extension</code> folder and
                        keep it somewhere permanent.
                      </li>
                      <li>
                        Set your deployed dashboard URL in{' '}
                        <code className="text-zinc-200">extension/config.js</code> (current origin:{' '}
                        <code className="text-zinc-200">{window.location.origin}</code>) and run{' '}
                        <code className="text-zinc-200">npm run extension:config</code> (or add it
                        to <code className="text-zinc-200">extension/manifest.json</code>).
                      </li>
                      <li>
                        Open <code className="text-zinc-200">chrome://extensions</code> (or{' '}
                        <code className="text-zinc-200">edge://extensions</code>), enable{' '}
                        <strong className="text-zinc-200">Developer mode</strong>, click{' '}
                        <strong className="text-zinc-200">Load unpacked</strong>, and select the{' '}
                        <code className="text-zinc-200">extension</code> folder containing{' '}
                        <code className="text-zinc-200">manifest.json</code>.
                      </li>
                      <li>
                        Refresh this dashboard tab and click{' '}
                        <strong className="text-zinc-200">Retry</strong> above. No Google Cloud
                        OAuth setup is required.
                      </li>
                    </ol>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={detectAndReadExtension}
                  className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] px-3 py-4 text-xs text-zinc-200 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-zinc-300" />
                  <span className="font-medium">Read extension</span>
                  <span className="text-[11px] text-zinc-500">This browser</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadCloudSnapshot}
                  className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] px-3 py-4 text-xs text-zinc-200 cursor-pointer"
                >
                  <CloudDownload className="w-4 h-4 text-zinc-300" />
                  <span className="font-medium">Cloud snapshot</span>
                  <span className="text-[11px] text-zinc-500">Other device</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] px-3 py-4 text-xs text-zinc-200 cursor-pointer"
                >
                  <FileUp className="w-4 h-4 text-zinc-300" />
                  <span className="font-medium">Compare file</span>
                  <span className="text-[11px] text-zinc-500">HTML or JSON</span>
                </button>
              </div>
            </div>
          )}

          {preview && s && (
            <div className="space-y-4">
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.09] p-4 space-y-2">
                <p className="text-xs text-zinc-400">{sourceLabel}</p>
                <p className="text-sm font-medium text-zinc-100 tabular-nums">
                  {s.newCount} new · {s.updatedCount} updated in Chrome · {s.removedCount} removed in
                  Chrome · {s.conflictCount} conflict{s.conflictCount === 1 ? '' : 's'}
                </p>
                <p className="text-[11px] text-zinc-500 tabular-nums">
                  {preview.localUntouched} local-only untouched
                  {preview.dismissedSkipped > 0
                    ? ` · ${preview.dismissedSkipped} hidden from Chrome kept hidden`
                    : ''}
                  {preview.unchangedCount > 0 ? ` · ${preview.unchangedCount} unchanged` : ''}
                </p>
              </div>

              {/* Conflicts with per-item Keep mine / Take Chrome's toggle */}
              {preview.conflicts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-amber-300">
                    Conflicts ({preview.conflicts.length}) — default keeps yours
                  </h3>
                  <div className="space-y-2 max-h-48 overflow-y-auto scrollbar-thin pr-1">
                    {preview.conflicts.map((c) => {
                      const choice = conflictChoices[c.bookmark.id] ?? 'keep-mine';
                      return (
                        <div
                          key={c.bookmark.id}
                          className="rounded-xl bg-amber-500/[0.07] border border-amber-400/20 p-3 space-y-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="text-zinc-200 truncate">
                              <span className="text-zinc-500">Yours:</span> {c.bookmark.title}
                            </p>
                            <p className="text-amber-200 truncate">
                              <span className="text-amber-400/80">Chrome:</span> {c.incoming.title}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setConflictChoices((prev) => ({
                                  ...prev,
                                  [c.bookmark.id]: 'keep-mine',
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                                choice === 'keep-mine'
                                  ? 'bg-zinc-100 text-zinc-950'
                                  : 'bg-white/[0.08] text-zinc-300 hover:bg-white/[0.14]'
                              }`}
                            >
                              Keep mine
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConflictChoices((prev) => ({
                                  ...prev,
                                  [c.bookmark.id]: 'take-chrome',
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                                choice === 'take-chrome'
                                  ? 'bg-zinc-100 text-zinc-950'
                                  : 'bg-white/[0.08] text-zinc-300 hover:bg-white/[0.14]'
                              }`}
                            >
                              Take Chrome&apos;s
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {preview.toAdd.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-emerald-300">
                    New in Chrome ({preview.toAdd.length})
                  </p>
                  <div className="max-h-24 overflow-y-auto scrollbar-thin text-xs text-zinc-300 space-y-0.5">
                    {preview.toAdd.slice(0, 12).map((item, i) => (
                      <p key={i} className="truncate">
                        + {item.title}
                        {item.folderPathStr ? ` · ${item.folderPathStr}` : ''}
                      </p>
                    ))}
                    {preview.toAdd.length > 12 && (
                      <p className="text-zinc-500">and {preview.toAdd.length - 12} more…</p>
                    )}
                  </div>
                </div>
              )}

              {preview.toAutoUpdate.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-sky-300">
                    Auto-updates ({preview.toAutoUpdate.length} unmodified items)
                  </p>
                  <div className="max-h-20 overflow-y-auto scrollbar-thin text-xs text-zinc-300 space-y-0.5">
                    {preview.toAutoUpdate.slice(0, 8).map((item) => (
                      <p key={item.bookmark.id} className="truncate">
                        ↻ {item.incoming.title}
                      </p>
                    ))}
                    {preview.toAutoUpdate.length > 8 && (
                      <p className="text-zinc-500">and {preview.toAutoUpdate.length - 8} more…</p>
                    )}
                  </div>
                </div>
              )}

              {preview.removedInChrome.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-zinc-300">
                    Removed in Chrome ({preview.removedInChrome.length}) — kept &amp; flagged for you
                  </p>
                  <div className="max-h-20 overflow-y-auto scrollbar-thin text-xs text-zinc-400 space-y-0.5">
                    {preview.removedInChrome.slice(0, 8).map((bm) => (
                      <p key={bm.id} className="truncate">
                        − {bm.title}
                      </p>
                    ))}
                    {preview.removedInChrome.length > 8 && (
                      <p className="text-zinc-500">and {preview.removedInChrome.length - 8} more…</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {doneMsg && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-4 flex items-center gap-3 text-xs text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{doneMsg}</span>
            </div>
          )}

          {snapshotMsg && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-400/25 px-3.5 py-2.5 text-xs text-sky-200 leading-relaxed">
              {snapshotMsg}
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-rose-300 leading-relaxed">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-6 py-3.5 border-t border-white/[0.08]">
          {preview ? (
            <button
              type="button"
              onClick={() => setPreview(null)}
              disabled={applying || uploadingSnapshot}
              className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              Change source
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={applying || uploadingSnapshot}
              className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              {doneMsg ? 'Done' : 'Cancel'}
            </button>
            {preview && (
              <button
                type="button"
                onClick={handleConfirmApply}
                disabled={applying || uploadingSnapshot}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 cursor-pointer"
              >
                {applying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {applying ? 'Applying…' : hasChanges ? 'Apply sync' : 'Mark synced'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
