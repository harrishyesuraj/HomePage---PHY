import React, { useState } from 'react';
import { Download, Home, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import type { ImportedBookmarkEntry, UserProfile } from '../../types';
import {
  SettingsDangerZone,
  SettingsRow,
  SettingsSection,
} from './SettingsControls';

export const SyncPanel: React.FC<{
  profile: UserProfile;
  highlightedId: string | null;
  onOpenChromeSync: () => void;
}> = ({ profile, highlightedId, onOpenChromeSync }) => (
  <div className="space-y-6">
    <SettingsSection
      title="Chrome bookmark sync (one-way, read-only)"
      description="Your dashboard keeps its own editable copy. Changes here never modify Chrome."
    >
      <SettingsRow
        id="sync.extension"
        highlighted={highlightedId === 'sync.extension'}
        title="Sync from Chrome"
        description={
          profile.lastChromeSyncAt
            ? `Last synced ${new Date(profile.lastChromeSyncAt).toLocaleString()}.`
            : 'No Chrome snapshot imported yet.'
        }
      >
        <button
          type="button"
          onClick={onOpenChromeSync}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Open sync dialog
        </button>
      </SettingsRow>

      <SettingsRow title="How to install the companion extension" vertical>
        <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-300 leading-relaxed">
          <li>
            Open <code className="px-1.5 py-0.5 rounded bg-white/10 text-[11px]">chrome://extensions</code> and turn on <strong>Developer mode</strong>.
          </li>
          <li>
            Click <strong>Load unpacked</strong> and select the <code className="px-1.5 py-0.5 rounded bg-white/10 text-[11px]">extension/</code> folder.
          </li>
          <li>
            Refresh your dashboard tab and click <strong>Sync from Chrome</strong>.
          </li>
        </ol>
        <p className="text-[11px] text-zinc-500">
          When hosting on a custom domain, add your domain to Firebase Authentication → Authorized domains and run <code className="px-1 rounded bg-white/10">npm run extension:config</code>.
        </p>
      </SettingsRow>
    </SettingsSection>
  </div>
);

export const PrivacyPanel: React.FC<{
  syncedWallpaperCount: number;
  deviceWallpaperCount: number;
  legacyBookmarks: readonly ImportedBookmarkEntry[];
  highlightedId: string | null;
  onExportJson: () => void;
  onExportHtml: () => void;
  onExportAppearance: () => void;
  onImportLegacy: () => Promise<void>;
  onDeleteAllWallpapers: () => Promise<void>;
}> = ({
  syncedWallpaperCount,
  deviceWallpaperCount,
  legacyBookmarks,
  highlightedId,
  onExportJson,
  onExportHtml,
  onExportAppearance,
  onImportLegacy,
  onDeleteAllWallpapers,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Exports & backups"
        description="Your data is stored privately under your Google account in Firebase Firestore."
      >
        <SettingsRow
          id="privacy.backups"
          highlighted={highlightedId === 'privacy.backups'}
          title="Download backups"
          description="Export all settings, bookmarks, folders, custom apps, or appearance presets."
          vertical
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Full JSON backup
            </button>
            <button
              type="button"
              onClick={onExportHtml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Bookmarks HTML
            </button>
            <button
              type="button"
              onClick={onExportAppearance}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Appearance JSON
            </button>
          </div>
        </SettingsRow>

        {legacyBookmarks.length > 0 && (
          <SettingsRow
            title={`Legacy browser bookmarks (${legacyBookmarks.length})`}
            description="Import bookmarks found in local browser storage from an older version."
          >
            <button
              type="button"
              onClick={() => onImportLegacy()}
              className="px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-xs font-medium text-indigo-100 cursor-pointer"
            >
              Import legacy
            </button>
          </SettingsRow>
        )}
      </SettingsSection>

      <SettingsSection title="Privacy notes">
        <div className="px-4 py-3 text-xs text-zinc-400 space-y-1.5 leading-relaxed">
          <p>• Web searches go straight to your selected search engine when you submit.</p>
          <p>• Weather uses Open-Meteo with either browser geolocation, your chosen city, or Chennai fallback.</p>
          <p>• Uploaded device-only wallpapers stay in this browser&apos;s IndexedDB and are never sent to the cloud.</p>
        </div>
      </SettingsSection>

      <SettingsDangerZone>
        <SettingsRow
          id="privacy.dangerWallpapers"
          highlighted={highlightedId === 'privacy.dangerWallpapers'}
          title="Delete all uploaded wallpapers"
          description={`Currently storing ${syncedWallpaperCount} synced and ${deviceWallpaperCount} device-only wallpaper(s).`}
        >
          {!confirmDelete ? (
            <button
              type="button"
              disabled={syncedWallpaperCount === 0 && deviceWallpaperCount === 0}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-medium cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete all
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteAllWallpapers();
                    setConfirmDelete(false);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Confirm delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </SettingsRow>
      </SettingsDangerZone>
    </div>
  );
};

export const AboutPanel: React.FC<{
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  highlightedId: string | null;
  onInstallPwa: () => void;
  onOpenHomeGuide: () => void;
}> = ({ canInstallPwa, isPwaInstalled, highlightedId, onInstallPwa, onOpenHomeGuide }) => (
  <div className="space-y-6">
    <SettingsSection title="Browser Dashboard">
      <SettingsRow
        id="about.info"
        highlighted={highlightedId === 'about.info'}
        title="Version"
        description="Personal new-tab & synced bookmarks dashboard with offline PWA support."
      >
        <span className="text-xs font-medium text-zinc-300 tabular-nums">v4.0</span>
      </SettingsRow>

      <SettingsRow
        title="Set as browser home page"
        description="Step-by-step guide for Chrome, Edge, Brave, and Safari."
      >
        <button
          type="button"
          onClick={onOpenHomeGuide}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
        >
          <Home className="w-3.5 h-3.5" />
          View guide
        </button>
      </SettingsRow>

      <SettingsRow
        title="Install as app (PWA)"
        description={
          isPwaInstalled
            ? 'Already installed on this device.'
            : canInstallPwa
              ? 'Install Browser Dashboard for fast launch and offline access.'
              : 'Use your browser menu → Install app / Add to Home Screen.'
        }
      >
        {canInstallPwa && !isPwaInstalled && (
          <button
            type="button"
            onClick={onInstallPwa}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5" />
            Install app
          </button>
        )}
      </SettingsRow>
    </SettingsSection>

    <SettingsSection title="Keyboard shortcuts">
      <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        {[
          ['Ctrl / ⌘ + K', 'Search settings'],
          ['/', 'Focus search bar or settings search'],
          ['Esc', 'Return to dashboard from Settings'],
          ['Enter / Space', 'Toggle Bookmarks or folders'],
        ].map(([key, label]) => (
          <div key={key} className="flex items-center justify-between gap-2">
            <span className="text-zinc-400">{label}</span>
            <kbd className="px-2 py-0.5 rounded bg-white/[0.08] border border-white/[0.12] text-[11px] text-zinc-200 font-mono">
              {key}
            </kbd>
          </div>
        ))}
      </div>
    </SettingsSection>
  </div>
);
