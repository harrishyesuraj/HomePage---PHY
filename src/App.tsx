import React, { useEffect, useMemo, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { useUserData } from './hooks/useUserData';
import { useWeather } from './hooks/useWeather';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useAiAgentsData } from './hooks/useAiAgentsData';
import { useNotesData } from './hooks/useNotesData';
import { reconcileGoogleAppOrder } from './data/googleApps';
import {
  detectLegacyLocalStorageBookmarks,
  patchLocalStore,
  readLocalStore,
} from './lib/storage';
import {
  buildImportPreview,
  exportFullJson,
  exportNetscapeHtml,
  triggerFileDownload,
} from './utils/urlAndBookmarks';
import type { AccentColor } from './types';
import { SignInScreen } from './components/SignInScreen';
import { TopBar } from './components/TopBar';
import { AppLauncher } from './components/AppLauncher';
import { BookmarksPanel } from './components/BookmarksPanel';
import { AiAgentsSection } from './components/AiAgentsSection';
import { SearchBarWidget } from './components/SearchBarWidget';
import { NotesWidget } from './components/NotesWidget';
import { WallpaperTuningBar } from './components/WallpaperTuningBar';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { ImportBookmarksModal } from './components/ImportBookmarksModal';
import { SetHomePageModal } from './components/SetHomePageModal';
import { ChromeSyncModal } from './components/ChromeSyncModal';
import { HiddenChromeModal } from './components/HiddenChromeModal';

const ACCENT_MAP: Record<AccentColor, { rgb: string; hex: string }> = {
  indigo: { rgb: '99 102 241', hex: '#6366f1' },
  sky: { rgb: '56 189 248', hex: '#38bdf8' },
  emerald: { rgb: '16 185 129', hex: '#10b981' },
  violet: { rgb: '139 92 246', hex: '#8b5cf6' },
  amber: { rgb: '245 158 11', hex: '#f59e0b' },
  rose: { rgb: '244 63 94', hex: '#f43f5e' },
};

const EMPTY_STRING_ARRAY: string[] = [];

export default function App() {
  const { user, displayUser, authReady, signingIn, authError, signInWithGoogle, signOutUser } =
    useAuth();
  const isOnline = useOnlineStatus();
  const pwa = usePwaInstall();

  const activeUid = user?.uid ?? null;
  const data = useUserData(activeUid, authReady);

  const hiddenBuiltInIds = data.profile?.hiddenAiAgentIds ?? EMPTY_STRING_ARRAY;
  const saveRecentPrompts = data.profile?.saveRecentPrompts ?? false;
  const showNotes = data.profile?.showNotes ?? false;
  const showSearch = data.profile?.showSearch ?? false;
  const showWallpaperTuning = data.profile?.showWallpaperTuning ?? false;
  const openLinksInNewTab = data.profile?.openLinksInNewTab ?? false;
  const wallpaperPreset = data.profile?.wallpaperPreset ?? 'midnight';
  const glassOpacity = data.profile?.glassOpacity ?? 72;

  const aiAgentsData = useAiAgentsData(
    activeUid,
    authReady,
    hiddenBuiltInIds,
    saveRecentPrompts,
  );
  const notesData = useNotesData(activeUid, authReady, showNotes);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [importOpen, setImportOpen] = useState(false);
  const [chromeSyncOpen, setChromeSyncOpen] = useState(false);
  const [hiddenChromeOpen, setHiddenChromeOpen] = useState(false);
  const [homeGuideOpen, setHomeGuideOpen] = useState(false);
  const [legacyDismissed, setLegacyDismissed] = useState(
    () => readLocalStore().legacyDismissed,
  );
  const [toast, setToast] = useState<string | null>(null);

  const legacyBookmarks = useMemo(() => detectLegacyLocalStorageBookmarks(), []);

  const weatherState = useWeather({
    enabled: Boolean(user && authReady),
    manualCity: data.profile?.manualCity,
    manualLat: data.profile?.manualLat,
    manualLon: data.profile?.manualLon,
  });

  useEffect(() => {
    const token = ACCENT_MAP[data.profile?.accentColor ?? 'indigo'] ?? ACCENT_MAP.indigo;
    document.documentElement.style.setProperty('--accent-rgb', token.rgb);
    document.documentElement.style.setProperty('--accent-hex', token.hex);
  }, [data.profile?.accentColor]);

  useEffect(() => {
    const alpha = Math.min(0.95, Math.max(0.35, glassOpacity / 100));
    document.documentElement.style.setProperty('--glass-alpha', alpha.toFixed(2));
  }, [glassOpacity]);

  const googleApps = useMemo(
    () => reconcileGoogleAppOrder(data.profile?.googleAppOrder),
    [data.profile?.googleAppOrder],
  );

  const existingNormalizedUrls = useMemo(
    () => new Set(data.bookmarks.map((b) => b.normalizedUrl)),
    [data.bookmarks],
  );

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  };

  const handleInstallPwa = async () => {
    const outcome = await pwa.promptInstall();
    if (outcome === 'accepted') {
      showToast('Browser Dashboard installed.');
    }
  };

  const handleHideBuiltInAgent = async (id: string) => {
    if (hiddenBuiltInIds.includes(id)) return;
    await data.updatePreferences({ hiddenAiAgentIds: [...hiddenBuiltInIds, id] });
  };

  const handleRestoreBuiltInAgent = async (id: string) => {
    await data.updatePreferences({
      hiddenAiAgentIds: hiddenBuiltInIds.filter((item) => item !== id),
    });
  };

  const handleExportJson = () => {
    const content = exportFullJson({
      profile: data.profile,
      bookmarks: data.bookmarks,
      folders: data.folders,
      customApps: data.customApps,
    });
    const date = new Date().toISOString().slice(0, 10);
    triggerFileDownload(content, `browser-dashboard-backup-${date}.json`, 'application/json');
    showToast('Exported JSON backup.');
  };

  const handleExportHtml = () => {
    const content = exportNetscapeHtml(data.bookmarks, data.folders);
    const date = new Date().toISOString().slice(0, 10);
    triggerFileDownload(content, `browser-dashboard-bookmarks-${date}.html`, 'text/html');
    showToast('Exported Netscape HTML bookmarks.');
  };

  const handleImportLegacy = async () => {
    const preview = buildImportPreview(legacyBookmarks, 0, existingNormalizedUrls);
    if (preview.uniqueToAdd.length > 0) {
      const res = await data.importBookmarks(preview.uniqueToAdd);
      showToast(
        `Imported ${res.addedBookmarks} bookmark${res.addedBookmarks === 1 ? '' : 's'} from old version.`,
      );
    } else {
      showToast('All bookmarks from the old version are already synced.');
    }
    await data.markLegacyMigrated();
    patchLocalStore({ legacyDismissed: true });
    setLegacyDismissed(true);
  };

  const handleDismissLegacy = () => {
    patchLocalStore({ legacyDismissed: true });
    setLegacyDismissed(true);
    data.markLegacyMigrated().catch(() => {});
  };

  // Avoid flashing the sign-in screen or a full-page spinner on instant Back navigation
  // when a cached non-sensitive user hint exists from the active session.
  if (!authReady && !displayUser) {
    return (
      <div className="ambient-canvas min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-white/15 border-t-zinc-200 animate-spin" />
      </div>
    );
  }

  if (authReady && !user) {
    return (
      <SignInScreen
        signingIn={signingIn}
        authError={authError}
        onSignIn={signInWithGoogle}
      />
    );
  }

  const effectiveUser = user ?? displayUser!;
  const showLegacyBanner =
    authReady &&
    !data.loading &&
    !legacyDismissed &&
    !data.profile?.legacyMigrated &&
    legacyBookmarks.length > 0;

  return (
    <div
      data-wallpaper={wallpaperPreset}
      className="ambient-canvas min-h-screen flex flex-col"
    >
      <TopBar
        user={effectiveUser}
        showClock={data.profile?.showClock ?? true}
        showGreeting={data.profile?.showGreeting ?? true}
        useCelsius={data.profile?.useCelsius ?? true}
        weather={weatherState.weather}
        weatherFromCache={weatherState.fromCache}
        weatherLoading={weatherState.loading}
        weatherError={weatherState.error}
        canInstallPwa={pwa.canInstall}
        isPwaInstalled={pwa.isInstalled}
        onInstallPwa={handleInstallPwa}
        onToggleUnit={() =>
          data.updatePreferences({ useCelsius: !(data.profile?.useCelsius ?? true) })
        }
        onRefreshWeather={weatherState.refresh}
        onOpenSettings={(tab = 'general') => {
          setSettingsTab(tab);
          setSettingsOpen(true);
        }}
        onOpenHomeGuide={() => setHomeGuideOpen(true)}
        onExportJson={handleExportJson}
        onExportHtml={handleExportHtml}
        onSignOut={signOutUser}
      />

      <main className="dashboard-container pt-2.5 pb-14 space-y-5 flex-1">
        {data.syncError && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-4 py-2.5 text-xs text-rose-200"
          >
            {data.syncError}
          </div>
        )}

        {showSearch && (
          <SearchBarWidget
            provider={data.profile?.searchProvider ?? 'google'}
            openLinksInNewTab={openLinksInNewTab}
            onChangeProvider={(provider) =>
              data.updatePreferences({ searchProvider: provider })
            }
          />
        )}

        {showWallpaperTuning && (
          <WallpaperTuningBar
            preset={wallpaperPreset}
            glassOpacity={glassOpacity}
            onChangePreset={(preset) => data.updatePreferences({ wallpaperPreset: preset })}
            onChangeGlassOpacity={(value) => data.updatePreferences({ glassOpacity: value })}
          />
        )}

        <AppLauncher
          googleApps={googleApps}
          customApps={data.customApps}
          loading={authReady ? data.loading : false}
          openLinksInNewTab={openLinksInNewTab}
          onReorderGoogleApps={data.updateGoogleAppOrder}
          onAddCustomApp={data.addCustomApp}
          onUpdateCustomApp={data.updateCustomApp}
          onDeleteCustomApp={data.softDeleteCustomApp}
          onReorderCustomApps={data.reorderCustomApps}
        />

        <BookmarksPanel
          bookmarks={data.bookmarks}
          dismissedChromeCount={data.dismissedChromeBookmarks.length}
          folders={data.folders}
          loading={authReady ? data.loading : false}
          openLinksInNewTab={openLinksInNewTab}
          lastChromeSyncAt={data.profile?.lastChromeSyncAt ?? null}
          legacyBookmarks={legacyBookmarks}
          showLegacyBanner={showLegacyBanner}
          onImportLegacy={handleImportLegacy}
          onDismissLegacy={handleDismissLegacy}
          onOpenChromeSync={() => setChromeSyncOpen(true)}
          onOpenHiddenChrome={() => setHiddenChromeOpen(true)}
          onOpenImportModal={() => setImportOpen(true)}
          onOpenSettings={() => {
            setSettingsTab('bookmarks');
            setSettingsOpen(true);
          }}
          onAddBookmark={data.addBookmark}
          onUpdateBookmark={data.updateBookmark}
          onSoftDeleteBookmarks={data.softDeleteBookmarks}
          onResetBookmarkToChrome={async (id) => {
            await data.resetBookmarkToChrome(id);
            showToast('Reset to Chrome version.');
          }}
          onResolveBookmarkConflict={async (id, choice) => {
            await data.resolveBookmarkConflict(id, choice);
            showToast(choice === 'take-chrome' ? 'Updated to Chrome version.' : 'Kept your version.');
          }}
          onMoveBookmarks={data.moveBookmarks}
          onAddFolder={data.addFolder}
          onRenameFolder={data.renameFolder}
          onSoftDeleteFolder={data.softDeleteFolder}
        />

        <AiAgentsSection
          agents={aiAgentsData.visibleAgents}
          hiddenBuiltInAgents={aiAgentsData.hiddenBuiltInAgents}
          openLinksInNewTab={openLinksInNewTab}
          saveRecentPrompts={saveRecentPrompts}
          recentPrompts={aiAgentsData.recentPrompts}
          onHideBuiltIn={handleHideBuiltInAgent}
          onRestoreBuiltIn={handleRestoreBuiltInAgent}
          onAddCustomAgent={aiAgentsData.addCustomAgent}
          onUpdateCustomAgent={aiAgentsData.updateCustomAgent}
          onDeleteCustomAgent={aiAgentsData.deleteCustomAgent}
          onRecordPrompt={aiAgentsData.recordRecentPrompt}
          onDeletePrompt={aiAgentsData.deleteRecentPrompt}
          onClearAllPrompts={aiAgentsData.clearAllRecentPrompts}
          onNotify={showToast}
        />

        {showNotes && (
          <NotesWidget
            notes={notesData.notes}
            loading={notesData.loading}
            onAddNote={notesData.addNote}
            onUpdateNote={notesData.updateNote}
            onDeleteNote={notesData.softDeleteNote}
          />
        )}
      </main>

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-xl bg-amber-500/90 text-zinc-950 px-3.5 py-2 text-xs font-medium shadow-lg"
        >
          <WifiOff className="w-3.5 h-3.5" />
          Offline — showing cached data. Changes will sync when reconnected.
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-40 glass-popover rounded-xl px-4 py-2.5 text-xs text-zinc-100"
        >
          {toast}
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        profile={data.profile}
        legacyBookmarks={legacyBookmarks}
        onClose={() => setSettingsOpen(false)}
        onUpdatePreferences={data.updatePreferences}
        onResetGoogleOrder={data.updateGoogleAppOrder}
        onUpdateManualCity={data.updateManualCity}
        onOpenImportModal={() => setImportOpen(true)}
        onImportLegacy={handleImportLegacy}
        onExportJson={handleExportJson}
        onExportHtml={handleExportHtml}
      />

      <ImportBookmarksModal
        open={importOpen}
        existingNormalizedUrls={existingNormalizedUrls}
        onClose={() => setImportOpen(false)}
        onCommitImport={data.importBookmarks}
      />

      <ChromeSyncModal
        open={chromeSyncOpen}
        allBookmarks={data.allBookmarks}
        allFolders={data.allFolders}
        onClose={() => setChromeSyncOpen(false)}
        onFetchCloudSnapshot={data.fetchLatestChromeSnapshot}
        onUploadCloudSnapshot={data.uploadChromeSnapshot}
        onApplySync={data.applyChromeSync}
      />

      <HiddenChromeModal
        open={hiddenChromeOpen}
        items={data.dismissedChromeBookmarks}
        onClose={() => setHiddenChromeOpen(false)}
        onRestore={async (id) => {
          await data.restoreDismissedBookmark(id);
          showToast('Restored bookmark from hidden list.');
        }}
      />

      <SetHomePageModal open={homeGuideOpen} onClose={() => setHomeGuideOpen(false)} />
    </div>
  );
}
