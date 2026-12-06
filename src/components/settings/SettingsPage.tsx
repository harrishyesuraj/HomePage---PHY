import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CachedUserHint } from '../../hooks/useAuth';
import type {
  AiAgentView,
  AppearanceSettings,
  BuiltInAiAgentDef,
  CustomAppItem,
  DeviceWallpaperRecord,
  ImportedBookmarkEntry,
  LibraryWallpaperItem,
  PinnedShortcut,
  SavedCustomTheme,
  SyncedWallpaperMeta,
  UserProfile,
  WallpaperAdjustments,
  WallpaperChoice,
} from '../../types';
import {
  getCategoryDefaultPatch,
  SETTINGS_CATEGORY_MAP,
  type SettingsCategoryId,
  type SettingsRegistryEntry,
} from '../../data/settingsRegistry';
import { DEFAULT_GOOGLE_APP_ORDER } from '../../data/googleApps';
import type { UserPreferencesPatch } from '../../lib/firestoreWrites';
import type { DeviceOverrideState } from '../../lib/wallpaperDb';
import type { UploadWallpaperResult } from '../../hooks/useWallpapers';
import { SettingsSidebar } from './SettingsSidebar';
import { SettingsLivePreview } from './SettingsLivePreview';
import { GeneralPanel, GreetingPanel, LayoutPanel } from './GeneralAndLayoutPanels';
import { AppearancePanel } from './AppearancePanel';
import { WallpaperPanel } from './WallpaperPanel';
import {
  AiAgentsPanel,
  AppsPanel,
  BookmarksSettingsPanel,
  SearchPanel,
  ShortcutsPanel,
  WeatherPanel,
} from './HomePanels';
import { AboutPanel, PrivacyPanel, SyncPanel } from './AccountPanels';

export interface SettingsPageProps {
  category: SettingsCategoryId;
  hasExplicitCategory: boolean;
  user: User | CachedUserHint;
  profile: UserProfile | null;
  appearance: AppearanceSettings;
  activeChoice: WallpaperChoice;
  activeAdjustments: WallpaperAdjustments;
  isDarkHeroText: boolean;
  greetingSample: string;
  customThemes: readonly SavedCustomTheme[];
  pinnedShortcuts: readonly PinnedShortcut[];
  customApps: readonly CustomAppItem[];
  visibleAgents: readonly AiAgentView[];
  hiddenBuiltInAgents: readonly BuiltInAiAgentDef[];
  bookmarkCount: number;
  folderCount: number;
  legacyBookmarks: readonly ImportedBookmarkEntry[];
  libraryItems: readonly LibraryWallpaperItem[];
  syncedMetas: readonly SyncedWallpaperMeta[];
  deviceWallpapers: readonly DeviceWallpaperRecord[];
  deviceOverride: DeviceOverrideState;
  activeBlobUrl: string | null;
  isOnline: boolean;
  lastSyncedAt: number | null;
  savedIndicator: boolean;
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  onSelectCategory: (id: SettingsCategoryId) => void;
  onBackToDashboard: () => void;
  onPreviewOnHome: () => void;
  onPatchPreferences: (patch: UserPreferencesPatch) => Promise<void>;
  onUpdateAppearance: (next: AppearanceSettings, immediate?: boolean) => void;
  onUpdateCustomThemes: (next: SavedCustomTheme[]) => void;
  onUpdateDeviceOverride: (next: DeviceOverrideState) => void;
  onUploadWallpaper: (
    file: Blob,
    name: string,
    storage: 'synced' | 'device',
  ) => Promise<UploadWallpaperResult>;
  onDeleteWallpaper: (id: string, storage: 'synced' | 'device') => Promise<void>;
  onAddShortcut: (input: { title: string; url: string }) => Promise<string | null>;
  onRemoveShortcut: (id: string) => Promise<void>;
  onReorderShortcuts: (next: PinnedShortcut[]) => Promise<void>;
  onResetGoogleOrder: (order: string[]) => Promise<void>;
  onDeleteCustomApp: (id: string) => Promise<void>;
  onHideBuiltInAgent: (id: string) => Promise<void>;
  onRestoreBuiltInAgent: (id: string) => Promise<void>;
  onDeleteCustomAgent: (id: string) => Promise<void>;
  onUpdateManualCity: (city: string, lat: number | null, lon: number | null) => Promise<void>;
  onRefreshWeather: () => void;
  onOpenChromeSync: () => void;
  onOpenImportModal: () => void;
  onImportLegacy: () => Promise<void>;
  onExportJson: () => void;
  onExportHtml: () => void;
  onExportAppearance: () => void;
  onDeleteAllWallpapers: () => Promise<void>;
  onInstallPwa: () => void;
  onOpenHomeGuide: () => void;
  onSignOut: () => void;
  onNotify: (msg: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = (props) => {
  const {
    category,
    hasExplicitCategory,
    profile,
    appearance,
    savedIndicator,
    onSelectCategory,
    onBackToDashboard,
    onPreviewOnHome,
    onPatchPreferences,
    onUpdateAppearance,
    onResetGoogleOrder,
    onNotify,
  } = props;

  // On mobile (<768px), '/settings' shows the category list first; tapping opens detail
  const [mobileShowDetail, setMobileShowDetail] = useState(hasExplicitCategory);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileShowDetail(hasExplicitCategory);
  }, [hasExplicitCategory, category]);

  // Esc returns to dashboard unless typing inside an input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
        t.blur();
        return;
      }
      onBackToDashboard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBackToDashboard]);

  const handleSelect = (id: SettingsCategoryId) => {
    onSelectCategory(id);
    setMobileShowDetail(true);
    contentRef.current?.scrollTo({ top: 0 });
  };

  const handleJump = (entry: SettingsRegistryEntry) => {
    handleSelect(entry.category);
    setHighlightedId(entry.id);
    window.setTimeout(() => {
      const el = document.getElementById(`setting-${entry.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    window.setTimeout(() => {
      setHighlightedId((curr) => (curr === entry.id ? null : curr));
    }, 2000);
  };

  const handleResetCategory = async () => {
    if (category === 'apps') {
      await onResetGoogleOrder([...DEFAULT_GOOGLE_APP_ORDER]);
      onNotify('Reset Google apps order.');
      return;
    }
    const patch = getCategoryDefaultPatch(category);
    if (Object.keys(patch).length === 0) return;
    await onPatchPreferences(patch);
    if (category === 'wallpaper' && props.deviceOverride.enabled) {
      props.onUpdateDeviceOverride({ enabled: false, choice: null });
    }
    onNotify(`Reset ${SETTINGS_CATEGORY_MAP.get(category)?.label ?? 'section'} to defaults.`);
  };

  const catMeta = SETTINGS_CATEGORY_MAP.get(category) ?? SETTINGS_CATEGORY_MAP.get('general')!;

  const livePreview = (
    <SettingsLivePreview
      choice={props.activeChoice}
      adjustments={props.activeAdjustments}
      appearance={appearance}
      isDarkText={props.isDarkHeroText}
      libraryItems={props.libraryItems}
      syncedMetas={props.syncedMetas}
      deviceWallpapers={props.deviceWallpapers}
      activeBlobUrl={props.activeBlobUrl}
      greetingSample={props.greetingSample}
      onPreviewOnHome={onPreviewOnHome}
    />
  );

  const firePatch = (patch: UserPreferencesPatch) => {
    onPatchPreferences(patch).catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-40 flex bg-[#07090f] text-zinc-100 overflow-hidden">
      {/* Left sidebar: always visible on md+, shown when !mobileShowDetail on mobile */}
      <SettingsSidebar
        activeCategory={category}
        user={props.user}
        isOnline={props.isOnline}
        lastSyncedAt={props.lastSyncedAt}
        onSelectCategory={handleSelect}
        onJumpToSetting={handleJump}
        onBackToDashboard={onBackToDashboard}
        onSignOut={props.onSignOut}
        className={`w-full md:w-[272px] shrink-0 ${
          mobileShowDetail ? 'hidden md:flex' : 'flex'
        }`}
      />

      {/* Right content column */}
      <div
        ref={contentRef}
        className={`flex-1 min-w-0 h-full overflow-y-auto scrollbar-thin ${
          mobileShowDetail ? 'flex flex-col' : 'hidden md:flex md:flex-col'
        }`}
      >
        {/* Sticky category header */}
        <header className="sticky top-0 z-20 bg-[#07090f]/90 backdrop-blur-md border-b border-white/[0.08]">
          <div className="max-w-[820px] mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileShowDetail(false)}
                aria-label="Back to settings categories"
                className="md:hidden p-2 -ml-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 className="font-display text-[22px] sm:text-2xl font-semibold text-white tracking-tight truncate">
                  {catMeta.label}
                </h2>
                <p className="text-xs text-zinc-400 truncate mt-0.5">{catMeta.description}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                role="status"
                aria-live="polite"
                className={`inline-flex items-center gap-1 text-xs text-emerald-300 transition-opacity duration-200 ${
                  savedIndicator ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
              {catMeta.canReset && (
                <button
                  type="button"
                  onClick={handleResetCategory}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden sm:inline">Reset this section</span>
                  <span className="sm:hidden">Reset</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Centered category body (150ms fade swap keyed by category) */}
        <main
          key={category}
          className="max-w-[820px] w-full mx-auto px-4 sm:px-8 py-6 pb-20 animate-fade-in"
        >
          {!profile ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-16 rounded-xl bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {category === 'general' && (
                <GeneralPanel profile={profile} highlightedId={highlightedId} onPatch={firePatch} />
              )}
              {category === 'appearance' && (
                <AppearancePanel
                  profile={profile}
                  appearance={appearance}
                  customThemes={props.customThemes}
                  highlightedId={highlightedId}
                  livePreview={livePreview}
                  onPatch={firePatch}
                  onUpdateAppearance={onUpdateAppearance}
                  onUpdateCustomThemes={props.onUpdateCustomThemes}
                  onNotify={onNotify}
                />
              )}
              {category === 'wallpaper' && (
                <WallpaperPanel
                  appearance={appearance}
                  activeChoice={props.activeChoice}
                  activeAdjustments={props.activeAdjustments}
                  libraryItems={props.libraryItems}
                  syncedMetas={props.syncedMetas}
                  deviceWallpapers={props.deviceWallpapers}
                  deviceOverride={props.deviceOverride}
                  highlightedId={highlightedId}
                  livePreview={livePreview}
                  onUpdateAppearance={onUpdateAppearance}
                  onUpdateDeviceOverride={props.onUpdateDeviceOverride}
                  onUploadWallpaper={props.onUploadWallpaper}
                  onDeleteWallpaper={props.onDeleteWallpaper}
                  onNotify={onNotify}
                />
              )}
              {category === 'layout' && (
                <LayoutPanel
                  profile={profile}
                  appearance={appearance}
                  highlightedId={highlightedId}
                  onPatch={firePatch}
                  onUpdateAppearance={onUpdateAppearance}
                />
              )}
              {category === 'greeting' && (
                <GreetingPanel profile={profile} highlightedId={highlightedId} onPatch={firePatch} />
              )}
              {category === 'search' && (
                <SearchPanel
                  profile={profile}
                  highlightedId={highlightedId}
                  onUpdatePreferences={onPatchPreferences}
                />
              )}
              {category === 'shortcuts' && (
                <ShortcutsPanel
                  appearance={appearance}
                  shortcuts={props.pinnedShortcuts}
                  highlightedId={highlightedId}
                  onUpdateAppearance={onUpdateAppearance}
                  onAddShortcut={props.onAddShortcut}
                  onRemoveShortcut={props.onRemoveShortcut}
                  onReorderShortcuts={props.onReorderShortcuts}
                />
              )}
              {category === 'apps' && (
                <AppsPanel
                  customApps={props.customApps}
                  highlightedId={highlightedId}
                  onResetGoogleOrder={onResetGoogleOrder}
                  onDeleteCustomApp={props.onDeleteCustomApp}
                  onNotify={onNotify}
                />
              )}
              {category === 'ai-agents' && (
                <AiAgentsPanel
                  profile={profile}
                  visibleAgents={props.visibleAgents}
                  hiddenBuiltInAgents={props.hiddenBuiltInAgents}
                  highlightedId={highlightedId}
                  onPatch={firePatch}
                  onHideBuiltIn={props.onHideBuiltInAgent}
                  onRestoreBuiltIn={props.onRestoreBuiltInAgent}
                  onDeleteCustomAgent={props.onDeleteCustomAgent}
                />
              )}
              {category === 'bookmarks' && (
                <BookmarksSettingsPanel
                  profile={profile}
                  highlightedId={highlightedId}
                  bookmarkCount={props.bookmarkCount}
                  folderCount={props.folderCount}
                  onPatch={firePatch}
                  onOpenChromeSync={props.onOpenChromeSync}
                  onOpenImportModal={props.onOpenImportModal}
                  onExportHtml={props.onExportHtml}
                  onExportJson={props.onExportJson}
                />
              )}
              {category === 'weather' && (
                <WeatherPanel
                  profile={profile}
                  highlightedId={highlightedId}
                  onPatch={firePatch}
                  onUpdateManualCity={props.onUpdateManualCity}
                  onRefreshWeather={props.onRefreshWeather}
                  onNotify={onNotify}
                />
              )}
              {category === 'sync' && (
                <SyncPanel
                  profile={profile}
                  highlightedId={highlightedId}
                  onOpenChromeSync={props.onOpenChromeSync}
                />
              )}
              {category === 'privacy' && (
                <PrivacyPanel
                  syncedWallpaperCount={props.syncedMetas.length}
                  deviceWallpaperCount={props.deviceWallpapers.length}
                  legacyBookmarks={props.legacyBookmarks}
                  highlightedId={highlightedId}
                  onExportJson={props.onExportJson}
                  onExportHtml={props.onExportHtml}
                  onExportAppearance={props.onExportAppearance}
                  onImportLegacy={props.onImportLegacy}
                  onDeleteAllWallpapers={props.onDeleteAllWallpapers}
                />
              )}
              {category === 'about' && (
                <AboutPanel
                  canInstallPwa={props.canInstallPwa}
                  isPwaInstalled={props.isPwaInstalled}
                  openLinksInNewTab={props.profile.openLinksInNewTab}
                  highlightedId={highlightedId}
                  onInstallPwa={props.onInstallPwa}
                  onOpenHomeGuide={props.onOpenHomeGuide}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
