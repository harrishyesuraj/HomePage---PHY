import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Download, Home, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import {
  DEVELOPER_PROFILE,
  isAllowedDeveloperUrl,
  type DeveloperLinkId,
} from '../../data/developer';
import type { ImportedBookmarkEntry, UserProfile } from '../../types';
import {
  getExtensionHistoryStatus,
  type ExtensionHistoryStatus,
} from '../../utils/extensionBridge';
import { getExternalLinkAttrs } from '../../utils/linkAttrs';
import {
  SettingsDangerZone,
  SettingsRow,
  SettingsSection,
} from './SettingsControls';

export const SyncPanel: React.FC<{
  profile: UserProfile;
  highlightedId: string | null;
  onOpenChromeSync: () => void;
}> = ({ profile, highlightedId, onOpenChromeSync }) => {
  const [historyStatus, setHistoryStatus] = useState<ExtensionHistoryStatus | 'checking'>(
    'checking',
  );
  const [extVersion, setExtVersion] = useState<string | null>(null);

  const recheckStatus = () => {
    setHistoryStatus('checking');
    getExtensionHistoryStatus().then((res) => {
      setHistoryStatus(res.status);
      setExtVersion(res.version);
    });
  };

  useEffect(() => {
    let active = true;
    getExtensionHistoryStatus().then((res) => {
      if (!active) return;
      setHistoryStatus(res.status);
      setExtVersion(res.version);
    });
    return () => {
      active = false;
    };
  }, []);

  const statusText =
    historyStatus === 'checking'
      ? 'Checking…'
      : historyStatus === 'connected'
        ? `Connected${extVersion ? ` (v${extVersion})` : ''}`
        : historyStatus === 'needs-update'
          ? 'Needs update (reload the extension and accept the new History permission)'
          : 'Not installed';

  return (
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

        <SettingsRow
          title="Search history extension status"
          description={statusText}
        >
          <button
            type="button"
            onClick={recheckStatus}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Recheck
          </button>
        </SettingsRow>

        <SettingsRow title="How to install or reload the companion extension" vertical>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-300 leading-relaxed">
            <li>
              Open <code className="px-1.5 py-0.5 rounded bg-white/10 text-[11px]">chrome://extensions</code> (or <code className="px-1.5 py-0.5 rounded bg-white/10 text-[11px]">edge://extensions</code>) and turn on <strong>Developer mode</strong>.
            </li>
            <li>
              To install: click <strong>Load unpacked</strong> and select the <code className="px-1.5 py-0.5 rounded bg-white/10 text-[11px]">extension/</code> folder.
            </li>
            <li>
              To update: click the <strong>Reload</strong> icon on the extension card and approve the read-only <strong>History</strong> permission when prompted.
            </li>
            <li>
              Refresh your dashboard tab and click <strong>Recheck</strong> or <strong>Sync from Chrome</strong>.
            </li>
          </ol>
          <p className="text-[11px] text-zinc-500">
            Strictly read-only: history is never modified, stored, or sent to any server. Google Account &ldquo;My Activity&rdquo; data is not accessible.
          </p>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
};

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

const BrandMark: React.FC<{ id: DeveloperLinkId }> = ({ id }) => {
  if (id === 'linkedin') {
    // Official LinkedIn "in" glyph (bundled locally, zero network requests)
    return (
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="currentColor"
        aria-hidden="true"
        className="w-4 h-4 shrink-0"
      >
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    );
  }
  // Official GitHub Invertocat mark (bundled locally, zero network requests)
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="currentColor"
      aria-hidden="true"
      className="w-4 h-4 shrink-0"
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
};

export const DeveloperSection: React.FC<{ openLinksInNewTab?: boolean }> = ({
  openLinksInNewTab = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const linkAttrs = getExternalLinkAttrs(openLinksInNewTab);
  const safeLinks = DEVELOPER_PROFILE.links.filter((link) => isAllowedDeveloperUrl(link.url));

  return (
    <SettingsSection title="Developer">
      <div className="px-4 py-4 flex flex-col sm:flex-row items-center sm:items-center gap-4 text-center sm:text-left">
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border border-white/[0.14] ring-1 ring-white/[0.12] bg-white/[0.08] flex items-center justify-center shrink-0">
          {!imgFailed ? (
            <img
              src={DEVELOPER_PROFILE.photo.src}
              srcSet={`${DEVELOPER_PROFILE.photo.src128} 128w, ${DEVELOPER_PROFILE.photo.src} 512w`}
              sizes="(min-width: 640px) 96px, 80px"
              width={DEVELOPER_PROFILE.photo.width}
              height={DEVELOPER_PROFILE.photo.height}
              alt={DEVELOPER_PROFILE.photo.alt}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span
              role="img"
              aria-label={DEVELOPER_PROFILE.photo.alt}
              className="text-xl sm:text-2xl font-semibold text-zinc-100 select-none"
            >
              {DEVELOPER_PROFILE.initials}
            </span>
          )}
        </div>

        <div className="min-w-0 space-y-1">
          <h4 className="text-lg sm:text-xl font-semibold text-zinc-100 tracking-tight leading-snug">
            {DEVELOPER_PROFILE.name}
          </h4>
          <p className="text-xs sm:text-sm text-zinc-400">{DEVELOPER_PROFILE.title}</p>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed pt-1">
            {DEVELOPER_PROFILE.bio}
          </p>
        </div>
      </div>

      <div className="px-4 py-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {safeLinks.map((link) => (
            <a
              key={link.id}
              href={link.url}
              {...linkAttrs}
              aria-label={`${link.label} — ${DEVELOPER_PROFILE.name}`}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-sm font-medium text-zinc-100 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
            >
              <BrandMark id={link.id} />
              <span>{link.label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
            </a>
          ))}
        </div>

        <p className="text-xs text-zinc-400 text-center sm:text-left">
          Built with care by {DEVELOPER_PROFILE.name}
        </p>
      </div>
    </SettingsSection>
  );
};

export const AboutPanel: React.FC<{
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  openLinksInNewTab?: boolean;
  highlightedId: string | null;
  onInstallPwa: () => void;
  onOpenHomeGuide: () => void;
}> = ({
  canInstallPwa,
  isPwaInstalled,
  openLinksInNewTab = false,
  highlightedId,
  onInstallPwa,
  onOpenHomeGuide,
}) => (
  <div className="space-y-6">
    <DeveloperSection openLinksInNewTab={openLinksInNewTab} />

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
