import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp, ChevronDown, Pencil, WifiOff, X } from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { useUserData } from './hooks/useUserData';
import { useWeather } from './hooks/useWeather';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePwaInstall } from './hooks/usePwaInstall';
import { useAiAgentsData } from './hooks/useAiAgentsData';
import { useNotesData } from './hooks/useNotesData';
import { useWallpapers } from './hooks/useWallpapers';
import { reconcileGoogleAppOrder } from './data/googleApps';
import { DEFAULT_SEARCH_ENGINE_ID } from './data/searchEngines';
import {
  buildDefaultAppearance,
  WALLPAPER_PRESET_MAP,
} from './data/themePresets';
import {
  buildSettingsPath,
  parseSettingsRoute,
  type SettingsCategoryId,
} from './data/settingsRegistry';
import { getVisibleSearchEngines } from './utils/webSearch';
import {
  applyAppearanceCssVars,
  evaluateHeroContrast,
  writeCachedAppearance,
} from './utils/themeColors';
import {
  addPinnedShortcutItem,
  buildWallpaperKey,
  pickRotatedWallpaper,
  resolveEffectiveWallpaper,
  validatePinnedShortcutInput,
} from './utils/wallpaperUtils';
import {
  createDebouncedPatchQueue,
  formatSaveErrorWithDetails,
} from './utils/settingsSync';
import type { UserPreferencesPatch } from './lib/firestoreWrites';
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
import type {
  AppearanceSettings,
  BookmarkItem,
  PinnedShortcut,
  SavedCustomTheme,
  SectionId,
  WallpaperChoice,
} from './types';
import { SignInScreen } from './components/SignInScreen';
import { TopBar } from './components/TopBar';
import { WallpaperLayer } from './components/WallpaperLayer';
import { HeroGreeting } from './components/HeroGreeting';
import { PinnedShortcutsRow } from './components/PinnedShortcutsRow';
import { ScrollReveal } from './components/ScrollReveal';
import { SectionErrorBoundary } from './components/ErrorBoundary';
import { SettingsPage } from './components/settings/SettingsPage';
import { AppLauncher } from './components/AppLauncher';
import { BookmarksPanel } from './components/BookmarksPanel';
import { AiAgentsSection } from './components/AiAgentsSection';
import { SearchBarWidget } from './components/SearchBarWidget';
import { NotesWidget } from './components/NotesWidget';
import { WallpaperTuningBar } from './components/WallpaperTuningBar';
import { ImportBookmarksModal } from './components/ImportBookmarksModal';
import { SetHomePageModal } from './components/SetHomePageModal';
import { ChromeSyncModal } from './components/ChromeSyncModal';
import { HiddenChromeModal } from './components/HiddenChromeModal';

const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_SHORTCUTS: PinnedShortcut[] = [];
const EMPTY_CUSTOM_THEMES: SavedCustomTheme[] = [];

function makeShortcutId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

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
  const showSearch = data.profile?.showSearch ?? true;
  const showGreeting = data.profile?.showGreeting ?? true;
  const showClock = data.profile?.showClock ?? true;
  const greetingStyle = data.profile?.greetingStyle ?? 'hero';
  const greetingNameOverride = data.profile?.greetingNameOverride ?? '';
  const greetingLanguage = data.profile?.greetingLanguage ?? 'en';
  const clockFormat = data.profile?.clockFormat ?? '12h';
  const showClockSeconds = data.profile?.showClockSeconds ?? false;
  const showWallpaperTuning = data.profile?.showWallpaperTuning ?? false;
  const openLinksInNewTab = data.profile?.openLinksInNewTab ?? false;
  const searchEngineId = data.profile?.searchEngineId ?? DEFAULT_SEARCH_ENGINE_ID;
  const hiddenSearchEngineIds = data.profile?.hiddenSearchEngineIds ?? EMPTY_STRING_ARRAY;
  const customSearchEngines = data.profile?.customSearchEngines;
  const searchOpenIn = data.profile?.searchOpenIn ?? 'default';
  const searchBarPosition = data.profile?.searchBarPosition ?? 'top';
  const wallpaperPreset = data.profile?.wallpaperPreset ?? 'midnight';
  const glassOpacity = data.profile?.glassOpacity ?? 72;
  const pinnedShortcuts = data.profile?.pinnedShortcuts ?? EMPTY_SHORTCUTS;
  const customThemes = data.profile?.customThemes ?? EMPTY_CUSTOM_THEMES;
  const syncedWallpaperIds = data.profile?.syncedWallpaperIds ?? EMPTY_STRING_ARRAY;

  const syncedAppearance = useMemo<AppearanceSettings>(
    () => data.profile?.appearance ?? buildDefaultAppearance(),
    [data.profile?.appearance],
  );
  const shortcutsExpanded = syncedAppearance.shortcutsExpanded;

  const wallpapers = useWallpapers(activeUid, authReady, syncedWallpaperIds);

  const visibleSearchEngines = useMemo(
    () => getVisibleSearchEngines(hiddenSearchEngineIds, customSearchEngines ?? []),
    [hiddenSearchEngineIds, customSearchEngines],
  );

  const aiAgentsData = useAiAgentsData(
    activeUid,
    authReady,
    hiddenBuiltInIds,
    saveRecentPrompts,
  );
  const notesData = useNotesData(activeUid, authReady, showNotes);

  const [savedIndicator, setSavedIndicator] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const [routeState, setRouteState] = useState(() =>
    typeof window !== 'undefined'
      ? parseSettingsRoute(window.location.pathname)
      : { isSettings: false, category: 'general' as SettingsCategoryId, hasExplicitCategory: false },
  );
  const [previewReturnCategory, setPreviewReturnCategory] = useState<SettingsCategoryId | null>(
    null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [chromeSyncOpen, setChromeSyncOpen] = useState(false);
  const [hiddenChromeOpen, setHiddenChromeOpen] = useState(false);
  const [homeGuideOpen, setHomeGuideOpen] = useState(false);
  const [legacyDismissed, setLegacyDismissed] = useState(
    () => readLocalStore().legacyDismissed,
  );
  const [dismissedMissingNotice, setDismissedMissingNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; details?: string | null } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // One-time per-load rotated wallpaper choice (when rotation mode is active & no per-device override)
  const [rotatedChoice, setRotatedChoice] = useState<WallpaperChoice | null>(null);
  const rotationAppliedKeyRef = useRef<string>('');

  const belowHeroRef = useRef<HTMLDivElement>(null);

  const legacyBookmarks = useMemo(() => detectLegacyLocalStorageBookmarks(), []);

  const weatherState = useWeather({
    enabled: Boolean(user && authReady),
    manualCity: data.profile?.manualCity,
    manualLat: data.profile?.manualLat,
    manualLon: data.profile?.manualLon,
  });

  // Sync client-side /settings routes with browser Back / Forward buttons
  useEffect(() => {
    const onPop = () => {
      setRouteState(parseSettingsRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigateToSettings = useCallback(
    (rawTab?: string) => {
      const alias: Record<string, SettingsCategoryId> = {
        widgets: 'layout',
        domain: 'sync',
        themes: 'appearance',
        colors: 'appearance',
        ai: 'ai-agents',
      };
      const nextCat = rawTab
        ? parseSettingsRoute(`/settings/${alias[rawTab] ?? rawTab}`).category
        : undefined;
      const targetPath = buildSettingsPath(nextCat);
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      setPreviewReturnCategory(null);
      setRouteState(parseSettingsRoute(targetPath));
    },
    [],
  );

  const navigateToDashboard = useCallback((returnTo?: SettingsCategoryId | null) => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setPreviewReturnCategory(returnTo ?? null);
    setRouteState({ isSettings: false, category: 'general', hasExplicitCategory: false });
  }, []);

  // Apply v4 root layout & typography attributes cleanly to <html>
  const contentWidth = data.profile?.contentWidth ?? 'wide';
  const uiDensity = data.profile?.uiDensity ?? 'comfortable';
  const textScale = data.profile?.textScale ?? 'md';
  const reducedMotionPref = data.profile?.reducedMotion ?? false;
  const themeFont = data.profile?.themeFont ?? 'jakarta';
  const surfaceStyle = data.profile?.surfaceStyle ?? 'glass';

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.width = contentWidth;
    root.dataset.density = uiDensity;
    root.dataset.textScale = textScale;
    root.dataset.font = themeFont;
    root.dataset.surface = surfaceStyle;
    root.dataset.reducedMotion = reducedMotionPref ? 'true' : 'false';
  }, [contentWidth, uiDensity, textScale, themeFont, surfaceStyle, reducedMotionPref]);

  // Apply wallpaper rotation once per load when enabled
  useEffect(() => {
    if (!authReady || data.loading) return;
    if (wallpapers.deviceOverride.enabled && wallpapers.deviceOverride.choice) {
      setRotatedChoice(null);
      return;
    }
    const mode = syncedAppearance.rotationMode ?? 'off';
    const pool = syncedAppearance.rotationPool ?? 'presets';
    if (mode === 'off') {
      setRotatedChoice(null);
      rotationAppliedKeyRef.current = '';
      return;
    }
    const dateKey = new Date().toISOString().slice(0, 10);
    const runKey = `${mode}:${pool}:${dateKey}:${wallpapers.libraryLoaded ? 1 : 0}`;
    if (rotationAppliedKeyRef.current === runKey) return;
    if (pool === 'library' && !wallpapers.libraryLoaded) return;
    rotationAppliedKeyRef.current = runKey;

    const picked = pickRotatedWallpaper({
      mode,
      pool,
      current: syncedAppearance.wallpaper,
      favorites: syncedAppearance.favoriteWallpaperKeys ?? EMPTY_STRING_ARRAY,
      libraryItems: wallpapers.libraryItems,
      dateKey,
    });
    setRotatedChoice(picked);
  }, [
    authReady,
    data.loading,
    syncedAppearance.rotationMode,
    syncedAppearance.rotationPool,
    syncedAppearance.wallpaper,
    syncedAppearance.favoriteWallpaperKeys,
    wallpapers.deviceOverride.enabled,
    wallpapers.deviceOverride.choice,
    wallpapers.libraryItems,
    wallpapers.libraryLoaded,
  ]);

  // Resolve effective wallpaper (device override > rotation > synced) with missing fallback detection
  const effectiveWallpaper = useMemo(() => {
    const baseAppearance: AppearanceSettings =
      rotatedChoice && !wallpapers.deviceOverride.enabled
        ? { ...syncedAppearance, wallpaper: rotatedChoice }
        : syncedAppearance;

    return resolveEffectiveWallpaper({
      syncedAppearance: baseAppearance,
      useDeviceOverride: wallpapers.deviceOverride.enabled,
      deviceOverrideChoice: wallpapers.deviceOverride.choice,
      availableSyncedIds: wallpapers.availableSyncedIds,
      availableDeviceIds: wallpapers.availableDeviceIds,
      availableLibraryIds: wallpapers.availableLibraryIds,
      syncedLoaded: wallpapers.syncedLoaded,
      deviceLoaded: wallpapers.deviceLoaded,
      libraryLoaded: wallpapers.libraryLoaded,
    });
  }, [
    rotatedChoice,
    syncedAppearance,
    wallpapers.deviceOverride.enabled,
    wallpapers.deviceOverride.choice,
    wallpapers.availableSyncedIds,
    wallpapers.availableDeviceIds,
    wallpapers.availableLibraryIds,
    wallpapers.syncedLoaded,
    wallpapers.deviceLoaded,
    wallpapers.libraryLoaded,
  ]);

  const activeChoice = effectiveWallpaper.choice;
  const activeWallpaperKey = buildWallpaperKey(activeChoice);

  const activeAdjustments = useMemo(() => {
    const perMap = syncedAppearance.perWallpaperAdjustments;
    return perMap?.[activeWallpaperKey] ?? syncedAppearance.adjustments;
  }, [syncedAppearance.perWallpaperAdjustments, syncedAppearance.adjustments, activeWallpaperKey]);

  // Load full-resolution blob on demand when active wallpaper is synced or device-only
  useEffect(() => {
    if (!activeUid || !authReady) return;
    if (activeChoice.type === 'synced' || activeChoice.type === 'device') {
      wallpapers.loadActiveCustomBlob(activeChoice).catch(() => {});
    }
  }, [activeUid, authReady, activeChoice, wallpapers.loadActiveCustomBlob]);

  // Compute dominant backdrop hex for WCAG AA contrast check & auto-scrim
  const backdropHex = useMemo(() => {
    if (activeChoice.type === 'preset') {
      return WALLPAPER_PRESET_MAP.get(activeChoice.id)?.dominantColor ?? '#06080d';
    }
    if (activeChoice.type === 'library') {
      return (
        wallpapers.libraryItems.find((l) => l.id === activeChoice.id)?.dominantColor ?? '#06080d'
      );
    }
    if (activeChoice.type === 'synced') {
      return (
        wallpapers.syncedMetas.find((m) => m.id === activeChoice.id)?.dominantColor ?? '#06080d'
      );
    }
    if (activeChoice.type === 'device') {
      return (
        wallpapers.deviceWallpapers.find((d) => d.id === activeChoice.id)?.dominantColor ??
        '#06080d'
      );
    }
    if (activeChoice.type === 'solid') return activeChoice.color;
    return syncedAppearance.palette.backgroundColor || '#06080d';
  }, [
    activeChoice,
    wallpapers.libraryItems,
    wallpapers.syncedMetas,
    wallpapers.deviceWallpapers,
    syncedAppearance.palette.backgroundColor,
  ]);

  const contrast = useMemo(
    () =>
      evaluateHeroContrast(
        backdropHex,
        syncedAppearance.palette.textMode,
        activeAdjustments.dim,
      ),
    [backdropHex, syncedAppearance.palette.textMode, activeAdjustments.dim],
  );

  // Apply CSS variables live & persist tiny non-sensitive first-paint appearance cache
  useEffect(() => {
    applyAppearanceCssVars(syncedAppearance, contrast.textColor);
    if (activeUid) {
      writeCachedAppearance(activeUid, syncedAppearance, contrast.textColor);
    }
  }, [activeUid, syncedAppearance, contrast.textColor]);

  const showToast = useCallback((msg: string, details?: string | null) => {
    const next = { message: msg, details: details ?? null };
    setToast(next);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const duration = details ? 10000 : 4000;
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr === next ? null : curr));
    }, duration);
  }, []);

  const flashSaved = useCallback(() => {
    setSavedIndicator(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedIndicator(false), 1800);
  }, []);

  const updatePreferencesSafe = useCallback(
    async (patch: UserPreferencesPatch): Promise<void> => {
      try {
        await data.updatePreferences(patch);
        flashSaved();
      } catch (err) {
        const formatted = formatSaveErrorWithDetails(err);
        showToast(formatted.message, formatted.details);
      }
    },
    [data.updatePreferences, flashSaved, showToast],
  );

  // Monotonic debounced patch queue for continuous sliders — flushes on unmount / pagehide
  const patchQueueRef = useRef<ReturnType<typeof createDebouncedPatchQueue<UserPreferencesPatch>> | null>(
    null,
  );
  const updatePrefRef = useRef(updatePreferencesSafe);
  updatePrefRef.current = updatePreferencesSafe;

  if (!patchQueueRef.current) {
    patchQueueRef.current = createDebouncedPatchQueue<UserPreferencesPatch>(
      (merged) => updatePrefRef.current(merged),
      180,
    );
  }

  useEffect(() => {
    const flushPending = () => {
      patchQueueRef.current?.flush().catch(() => {});
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      document.removeEventListener('visibilitychange', onVis);
      flushPending();
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const handleUpdateAppearance = useCallback(
    (next: AppearanceSettings, immediate = false) => {
      // If user explicitly changed wallpaper while rotation was displaying a rotated one, clear local override
      if (buildWallpaperKey(next.wallpaper) !== buildWallpaperKey(syncedAppearance.wallpaper)) {
        setRotatedChoice(null);
      }
      // Apply immediately to CSS vars for snappy feedback
      const previewContrast = evaluateHeroContrast(
        backdropHex,
        next.palette.textMode,
        next.adjustments.dim,
      );
      applyAppearanceCssVars(next, previewContrast.textColor);

      patchQueueRef.current
        ?.enqueue(
          {
            appearance: next,
            glassOpacity: next.glass.opacity,
          },
          immediate,
        )
        .catch(() => {});
    },
    [syncedAppearance.wallpaper, backdropHex],
  );

  const handleUpdateCustomThemes = useCallback(
    (next: SavedCustomTheme[]) => {
      updatePreferencesSafe({ customThemes: next }).catch(() => {});
    },
    [updatePreferencesSafe],
  );

  const googleApps = useMemo(
    () => reconcileGoogleAppOrder(data.profile?.googleAppOrder),
    [data.profile?.googleAppOrder],
  );

  const existingNormalizedUrls = useMemo(
    () => new Set(data.bookmarks.map((b) => b.normalizedUrl)),
    [data.bookmarks],
  );

  const handleAddPinnedShortcut = useCallback(
    async (input: { title: string; url: string; iconUrl?: string }): Promise<string | null> => {
      const res = addPinnedShortcutItem(pinnedShortcuts, {
        id: makeShortcutId(),
        title: input.title,
        url: input.url,
        iconUrl: input.iconUrl,
      });
      if ('error' in res) return res.error;
      try {
        await data.updatePreferences({ pinnedShortcuts: res.next });
        flashSaved();
        return null;
      } catch (err) {
        const formatted = formatSaveErrorWithDetails(err);
        showToast(formatted.message, formatted.details);
        return formatted.message;
      }
    },
    [pinnedShortcuts, data, flashSaved, showToast],
  );

  const handlePinToHome = useCallback(
    (item: { title: string; url: string; iconUrl?: string }) => {
      handleAddPinnedShortcut(item).then((err) => {
        if (err) {
          showToast(err);
        } else {
          showToast(`Pinned "${item.title}" to home.`);
        }
      });
    },
    [handleAddPinnedShortcut, showToast],
  );

  const handlePinBookmarkToHome = useCallback(
    (bm: BookmarkItem) => {
      handlePinToHome({
        title: bm.title.slice(0, 40),
        url: bm.url,
        iconUrl: bm.faviconUrl || undefined,
      });
    },
    [handlePinToHome],
  );

  const handleUpdatePinnedShortcut = useCallback(
    async (id: string, input: { title: string; url: string }): Promise<string | null> => {
      const validated = validatePinnedShortcutInput(input.title, input.url);
      if ('error' in validated) return validated.error;
      const duplicate = pinnedShortcuts.some(
        (s) => s.id !== id && s.url.toLowerCase() === validated.url.toLowerCase(),
      );
      if (duplicate) return 'Another shortcut already uses that URL.';
      const next = pinnedShortcuts.map((s) =>
        s.id === id ? { ...s, title: validated.title, url: validated.url } : s,
      );
      try {
        await data.updatePreferences({ pinnedShortcuts: next });
        flashSaved();
        return null;
      } catch (err) {
        const formatted = formatSaveErrorWithDetails(err);
        showToast(formatted.message, formatted.details);
        return formatted.message;
      }
    },
    [pinnedShortcuts, data, flashSaved, showToast],
  );

  const handleRemovePinnedShortcut = useCallback(
    async (id: string) => {
      const next = pinnedShortcuts
        .filter((s) => s.id !== id)
        .map((s, idx) => ({ ...s, order: idx }));
      try {
        await data.updatePreferences({ pinnedShortcuts: next });
        flashSaved();
      } catch (err) {
        const formatted = formatSaveErrorWithDetails(err);
        showToast(formatted.message, formatted.details);
      }
    },
    [pinnedShortcuts, data, flashSaved, showToast],
  );

  const handleReorderPinnedShortcuts = useCallback(
    async (next: PinnedShortcut[]) => {
      try {
        await data.updatePreferences({ pinnedShortcuts: next });
        flashSaved();
      } catch (err) {
        const formatted = formatSaveErrorWithDetails(err);
        showToast(formatted.message, formatted.details);
      }
    },
    [data, flashSaved, showToast],
  );

  const handleExportAppearance = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 3,
      appearance: syncedAppearance,
      customThemes,
      greeting: {
        showGreeting,
        greetingStyle,
        greetingNameOverride,
        greetingLanguage,
        showClock,
        clockFormat,
        showClockSeconds,
      },
      pinnedShortcuts,
      syncedWallpapers: wallpapers.syncedMetas.map((m) => ({
        id: m.id,
        name: m.name,
        width: m.width,
        height: m.height,
        bytes: m.bytes,
        dominantColor: m.dominantColor,
        palette: m.palette,
        thumb: m.thumb,
        updatedAt: m.updatedAt,
      })),
      deviceWallpapers: wallpapers.deviceWallpapers.map((d) => ({
        id: d.id,
        name: d.name,
        width: d.width,
        height: d.height,
        bytes: d.bytes,
        dominantColor: d.dominantColor,
        palette: d.palette,
        thumb: d.thumb,
      })),
    };
    const date = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      JSON.stringify(payload, null, 2),
      `browser-dashboard-appearance-${date}.json`,
      'application/json',
    );
    showToast('Exported appearance settings.');
  }, [
    syncedAppearance,
    customThemes,
    showGreeting,
    greetingStyle,
    greetingNameOverride,
    greetingLanguage,
    showClock,
    clockFormat,
    showClockSeconds,
    pinnedShortcuts,
    wallpapers.syncedMetas,
    wallpapers.deviceWallpapers,
    showToast,
  ]);

  const handleDeleteAllWallpapers = useCallback(async () => {
    await wallpapers.deleteAllMyWallpapers();
    if (
      syncedAppearance.wallpaper.type === 'synced' ||
      syncedAppearance.wallpaper.type === 'device'
    ) {
      const defaults = buildDefaultAppearance();
      await data.updatePreferences({
        appearance: { ...syncedAppearance, wallpaper: defaults.wallpaper },
      });
    }
    if (wallpapers.deviceOverride.enabled) {
      wallpapers.updateDeviceOverride({ enabled: false, choice: null });
    }
    showToast('Deleted all uploaded wallpapers.');
  }, [wallpapers, syncedAppearance, data, showToast]);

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

  const activePresetMeta =
    activeChoice.type === 'preset' ? WALLPAPER_PRESET_MAP.get(activeChoice.id) : undefined;
  const activeLibraryMeta =
    activeChoice.type === 'library'
      ? wallpapers.libraryItems.find((l) => l.id === activeChoice.id)
      : undefined;
  const authorCredit = activePresetMeta?.author
    ? `${activePresetMeta.title} · ${activePresetMeta.author}`
    : activeLibraryMeta?.title
      ? `${activeLibraryMeta.title} · Library`
      : null;

  const missingNotice =
    effectiveWallpaper.missingNotice && effectiveWallpaper.missingNotice !== dismissedMissingNotice
      ? effectiveWallpaper.missingNotice
      : null;

  const sections = syncedAppearance.sectionVisibility;
  const hasBelowHeroSections =
    sections.apps ||
    sections.bookmarks ||
    sections.aiAgents ||
    showNotes ||
    (showSearch && searchBarPosition !== 'top') ||
    showWallpaperTuning;

  const sectionOrder: SectionId[] =
    data.profile?.sectionOrder && data.profile.sectionOrder.length === 3
      ? data.profile.sectionOrder
      : ['apps', 'bookmarks', 'aiAgents'];

  const firstName =
    greetingNameOverride.trim() ||
    (effectiveUser.displayName || '').trim().split(/\s+/)[0] ||
    (effectiveUser.email || '').split('@')[0] ||
    '';
  const greetingSample =
    greetingLanguage === 'ta'
      ? `வணக்கம்${firstName ? `, ${firstName}` : ''}`
      : `Welcome back${firstName ? `, ${firstName}` : ''}`;

  return (
    <div
      data-wallpaper={wallpaperPreset}
      className="relative min-h-screen flex flex-col"
    >
      {/* Fixed-position wallpaper background + GPU-accelerated scroll parallax & scrim */}
      <WallpaperLayer
        choice={activeChoice}
        adjustments={activeAdjustments}
        backgroundColor={syncedAppearance.palette.backgroundColor}
        minAutoScrim={contrast.recommendedMinScrim}
        libraryItems={wallpapers.libraryItems}
        syncedMetas={wallpapers.syncedMetas}
        deviceWallpapers={wallpapers.deviceWallpapers}
        activeBlobUrl={wallpapers.activeBlobUrl}
        forceReducedMotion={reducedMotionPref}
      />

      {routeState.isSettings ? (
        <SectionErrorBoundary sectionName="Settings">
          <SettingsPage
            category={routeState.category}
            hasExplicitCategory={routeState.hasExplicitCategory}
            user={effectiveUser}
            profile={data.profile}
            appearance={syncedAppearance}
            activeChoice={activeChoice}
            activeAdjustments={activeAdjustments}
            isDarkHeroText={contrast.isDarkText}
            greetingSample={greetingSample}
            customThemes={customThemes}
            pinnedShortcuts={pinnedShortcuts}
            customApps={data.customApps}
            visibleAgents={aiAgentsData.visibleAgents}
            hiddenBuiltInAgents={aiAgentsData.hiddenBuiltInAgents}
            bookmarkCount={data.bookmarks.length}
            folderCount={data.folders.length}
            legacyBookmarks={legacyBookmarks}
            libraryItems={wallpapers.libraryItems}
            syncedMetas={wallpapers.syncedMetas}
            deviceWallpapers={wallpapers.deviceWallpapers}
            deviceOverride={wallpapers.deviceOverride}
            activeBlobUrl={wallpapers.activeBlobUrl}
            isOnline={isOnline}
            lastSyncedAt={data.lastSyncedAt}
            savedIndicator={savedIndicator}
            canInstallPwa={pwa.canInstall}
            isPwaInstalled={pwa.isInstalled}
            onSelectCategory={(id) => navigateToSettings(id)}
            onBackToDashboard={() => navigateToDashboard(null)}
            onPreviewOnHome={() => navigateToDashboard(routeState.category)}
            onPatchPreferences={updatePreferencesSafe}
            onUpdateAppearance={handleUpdateAppearance}
            onUpdateCustomThemes={handleUpdateCustomThemes}
            onUpdateDeviceOverride={(next) => {
              wallpapers.updateDeviceOverride(next);
              flashSaved();
            }}
            onUploadWallpaper={wallpapers.uploadWallpaper}
            onDeleteWallpaper={wallpapers.deleteWallpaper}
            onAddShortcut={handleAddPinnedShortcut}
            onRemoveShortcut={handleRemovePinnedShortcut}
            onReorderShortcuts={handleReorderPinnedShortcuts}
            onResetGoogleOrder={data.updateGoogleAppOrder}
            onDeleteCustomApp={data.softDeleteCustomApp}
            onHideBuiltInAgent={handleHideBuiltInAgent}
            onRestoreBuiltInAgent={handleRestoreBuiltInAgent}
            onDeleteCustomAgent={aiAgentsData.deleteCustomAgent}
            onUpdateManualCity={data.updateManualCity}
            onRefreshWeather={weatherState.refresh}
            onOpenChromeSync={() => setChromeSyncOpen(true)}
            onOpenImportModal={() => setImportOpen(true)}
            onImportLegacy={handleImportLegacy}
            onExportJson={handleExportJson}
            onExportHtml={handleExportHtml}
            onExportAppearance={handleExportAppearance}
            onDeleteAllWallpapers={handleDeleteAllWallpapers}
            onInstallPwa={handleInstallPwa}
            onOpenHomeGuide={() => setHomeGuideOpen(true)}
            onSignOut={signOutUser}
            onNotify={showToast}
          />
        </SectionErrorBoundary>
      ) : (
        <>
          {/* Slim sticky top bar: CSS-only frosted transition via html[data-scrolled="true"] */}
          <TopBar
            user={effectiveUser}
            showClock={showClock}
            clockFormat={clockFormat}
            showClockSeconds={showClockSeconds}
            isDarkHeroText={contrast.isDarkText}
            useCelsius={data.profile?.useCelsius ?? true}
            weather={weatherState.weather}
            weatherFromCache={weatherState.fromCache}
            weatherLoading={weatherState.loading}
            weatherError={weatherState.error}
            canInstallPwa={pwa.canInstall}
            isPwaInstalled={pwa.isInstalled}
            onInstallPwa={handleInstallPwa}
            onToggleUnit={() =>
              updatePreferencesSafe({ useCelsius: !(data.profile?.useCelsius ?? true) })
            }
            onRefreshWeather={weatherState.refresh}
            onOpenSettings={(tab = 'general') => navigateToSettings(tab)}
            onOpenHomeGuide={() => setHomeGuideOpen(true)}
            onExportJson={handleExportJson}
            onExportHtml={handleExportHtml}
            onSignOut={signOutUser}
          />

          {/* FULL-SCREEN HERO (completes 100dvh together with the 56px TopBar) */}
          <SectionErrorBoundary sectionName="Hero">
            <section
              aria-label="Home hero"
              className="hero-snap-section relative z-10 min-h-[calc(100dvh-3.5rem)] flex flex-col justify-between dashboard-container pt-4 pb-6"
            >
              {/* Top alerts inside hero (if any) */}
              <div className="space-y-2 max-w-[760px] w-full mx-auto">
                {data.syncError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-500/15 backdrop-blur-md border border-rose-500/30 px-4 py-2.5 text-xs text-rose-100"
                  >
                    {data.syncError}
                  </div>
                )}
                {missingNotice && (
                  <div
                    role="status"
                    className="flex items-center justify-between gap-3 rounded-xl bg-black/55 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs text-zinc-100"
                  >
                    <span>{missingNotice}</span>
                    <button
                      type="button"
                      onClick={() => setDismissedMissingNotice(missingNotice)}
                      aria-label="Dismiss wallpaper notice"
                      className="p-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Centered Hero Stack: CSS parallax drift & fade (zero setState on scroll) */}
              <div className="hero-parallax-content flex-1 flex flex-col items-center justify-center gap-6 py-8 -mt-6 w-full">
                {showGreeting && (
                  <HeroGreeting
                    displayName={effectiveUser.displayName}
                    email={effectiveUser.email}
                    nameOverride={greetingNameOverride}
                    language={greetingLanguage}
                    styleVariant={greetingStyle}
                    isLoadingIdentity={!authReady && !effectiveUser.displayName && !effectiveUser.email}
                    isDarkText={contrast.isDarkText}
                  />
                )}

                {showSearch && searchBarPosition === 'top' && (
                  <div className="w-full max-w-[760px] mx-auto">
                    <SearchBarWidget
                      engines={visibleSearchEngines}
                      activeEngineId={searchEngineId}
                      openLinksInNewTab={openLinksInNewTab}
                      searchOpenIn={searchOpenIn}
                      isTopPlacement
                      onSelectEngine={(id) => updatePreferencesSafe({ searchEngineId: id })}
                      onOpenSearchSettings={() => navigateToSettings('search')}
                    />
                  </div>
                )}

                {syncedAppearance.showShortcuts && (
                  <div className="w-full max-w-[820px] mx-auto pt-1">
                    <PinnedShortcutsRow
                      shortcuts={pinnedShortcuts}
                      expanded={shortcutsExpanded}
                      openLinksInNewTab={openLinksInNewTab}
                      isDarkText={contrast.isDarkText}
                      onToggleExpanded={(next) =>
                        handleUpdateAppearance(
                          { ...syncedAppearance, shortcutsExpanded: next },
                          true,
                        )
                      }
                      onAddShortcut={handleAddPinnedShortcut}
                      onUpdateShortcut={handleUpdatePinnedShortcut}
                      onRemoveShortcut={handleRemovePinnedShortcut}
                      onReorderShortcuts={handleReorderPinnedShortcuts}
                    />
                  </div>
                )}
              </div>

              {/* Bottom row of hero: subtle author credit left + scroll chevron cue center */}
              <div className="relative flex items-center justify-center min-h-[32px]">
                {authorCredit && (
                  <div
                    className={`hide-when-scrolled hidden sm:block absolute left-0 bottom-0 text-[11px] px-2.5 py-1 rounded-lg backdrop-blur-sm transition-opacity duration-300 opacity-80 ${
                      contrast.isDarkText
                        ? 'text-slate-900 bg-white/40'
                        : 'text-zinc-200 bg-black/25'
                    }`}
                  >
                    {authorCredit}
                  </div>
                )}

                {hasBelowHeroSections && (
                  <button
                    type="button"
                    onClick={() => belowHeroRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    aria-label="Scroll to dashboard sections"
                    className={`hide-when-scrolled inline-flex flex-col items-center gap-0.5 px-3 py-1 rounded-full transition-opacity duration-300 opacity-75 hover:opacity-100 cursor-pointer focus-visible:outline-2 focus-visible:outline-white ${
                      contrast.isDarkText ? 'text-slate-800' : 'text-zinc-200'
                    }`}
                  >
                    <span className="text-[10px] uppercase tracking-[0.18em] font-medium">
                      Scroll
                    </span>
                    <ChevronDown className="w-4 h-4 animate-bounce" />
                  </button>
                )}
              </div>
            </section>
          </SectionErrorBoundary>

          {/* BELOW-THE-FOLD DASHBOARD SECTIONS (scroll-reveal once, respects user sectionOrder) */}
          {hasBelowHeroSections && (
            <main
              ref={belowHeroRef}
              className="below-hero-snap relative z-10 dashboard-container pt-6 pb-20 space-y-6 flex-1"
            >
              {showWallpaperTuning && (
                <ScrollReveal>
                  <WallpaperTuningBar
                    preset={wallpaperPreset}
                    glassOpacity={glassOpacity}
                    onChangePreset={(preset) => updatePreferencesSafe({ wallpaperPreset: preset })}
                    onChangeGlassOpacity={(value) => updatePreferencesSafe({ glassOpacity: value })}
                  />
                </ScrollReveal>
              )}

              {sectionOrder.map((secId, idx) => {
                if (secId === 'apps' && sections.apps) {
                  return (
                    <React.Fragment key="apps">
                      <ScrollReveal delayMs={idx * 25}>
                        <SectionErrorBoundary sectionName="App launcher">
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
                            onPinToHome={handlePinToHome}
                          />
                        </SectionErrorBoundary>
                      </ScrollReveal>
                      {showSearch && searchBarPosition === 'below-launcher' && (
                        <ScrollReveal>
                          <SearchBarWidget
                            engines={visibleSearchEngines}
                            activeEngineId={searchEngineId}
                            openLinksInNewTab={openLinksInNewTab}
                            searchOpenIn={searchOpenIn}
                            isTopPlacement={false}
                            onSelectEngine={(id) => updatePreferencesSafe({ searchEngineId: id })}
                            onOpenSearchSettings={() => navigateToSettings('search')}
                          />
                        </ScrollReveal>
                      )}
                    </React.Fragment>
                  );
                }

                if (secId === 'bookmarks' && sections.bookmarks) {
                  return (
                    <React.Fragment key="bookmarks">
                      <ScrollReveal delayMs={idx * 25}>
                        <SectionErrorBoundary sectionName="Bookmarks">
                          <BookmarksPanel
                            bookmarks={data.bookmarks}
                            dismissedChromeCount={data.dismissedChromeBookmarks.length}
                            folders={data.folders}
                            loading={authReady ? data.loading : false}
                            openLinksInNewTab={openLinksInNewTab}
                            lastChromeSyncAt={data.profile?.lastChromeSyncAt ?? null}
                            loadBehavior={data.profile?.bookmarksLoadBehavior ?? 'closed'}
                            foldersDefault={data.profile?.bookmarksFoldersDefault ?? 'collapsed'}
                            showFavicons={data.profile?.bookmarksShowFavicons ?? true}
                            showDomains={data.profile?.bookmarksShowDomains ?? true}
                            defaultSort={data.profile?.bookmarksDefaultSort}
                            columnsMode={data.profile?.bookmarksColumns ?? 'auto'}
                            legacyBookmarks={legacyBookmarks}
                            showLegacyBanner={showLegacyBanner}
                            onImportLegacy={handleImportLegacy}
                            onDismissLegacy={handleDismissLegacy}
                            onOpenChromeSync={() => setChromeSyncOpen(true)}
                            onOpenHiddenChrome={() => setHiddenChromeOpen(true)}
                            onOpenImportModal={() => setImportOpen(true)}
                            onOpenSettings={() => navigateToSettings('bookmarks')}
                            onAddBookmark={data.addBookmark}
                            onUpdateBookmark={data.updateBookmark}
                            onSoftDeleteBookmarks={data.softDeleteBookmarks}
                            onResetBookmarkToChrome={async (id) => {
                              await data.resetBookmarkToChrome(id);
                              showToast('Reset to Chrome version.');
                            }}
                            onResolveBookmarkConflict={async (id, choice) => {
                              await data.resolveBookmarkConflict(id, choice);
                              showToast(
                                choice === 'take-chrome'
                                  ? 'Updated to Chrome version.'
                                  : 'Kept your version.',
                              );
                            }}
                            onMoveBookmarks={data.moveBookmarks}
                            onAddFolder={data.addFolder}
                            onRenameFolder={data.renameFolder}
                            onSoftDeleteFolder={data.softDeleteFolder}
                            onPinToHome={handlePinBookmarkToHome}
                          />
                        </SectionErrorBoundary>
                      </ScrollReveal>
                      {showSearch && searchBarPosition === 'below-bookmarks' && (
                        <ScrollReveal>
                          <SearchBarWidget
                            engines={visibleSearchEngines}
                            activeEngineId={searchEngineId}
                            openLinksInNewTab={openLinksInNewTab}
                            searchOpenIn={searchOpenIn}
                            isTopPlacement={false}
                            onSelectEngine={(id) => updatePreferencesSafe({ searchEngineId: id })}
                            onOpenSearchSettings={() => navigateToSettings('search')}
                          />
                        </ScrollReveal>
                      )}
                    </React.Fragment>
                  );
                }

                if (secId === 'aiAgents' && sections.aiAgents) {
                  return (
                    <ScrollReveal key="aiAgents" delayMs={idx * 25}>
                      <SectionErrorBoundary sectionName="AI agents">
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
                          onOpenSettings={() => navigateToSettings('ai-agents')}
                          onNotify={showToast}
                        />
                      </SectionErrorBoundary>
                    </ScrollReveal>
                  );
                }

                return null;
              })}

              {showNotes && (
                <ScrollReveal delayMs={80}>
                  <SectionErrorBoundary sectionName="Notes">
                    <NotesWidget
                      notes={notesData.notes}
                      loading={notesData.loading}
                      onAddNote={notesData.addNote}
                      onUpdateNote={notesData.updateNote}
                      onDeleteNote={notesData.softDeleteNote}
                    />
                  </SectionErrorBoundary>
                </ScrollReveal>
              )}

              {showSearch && searchBarPosition === 'bottom' && (
                <ScrollReveal>
                  <SearchBarWidget
                    engines={visibleSearchEngines}
                    activeEngineId={searchEngineId}
                    openLinksInNewTab={openLinksInNewTab}
                    searchOpenIn={searchOpenIn}
                    isTopPlacement={false}
                    onSelectEngine={(id) => updatePreferencesSafe({ searchEngineId: id })}
                    onOpenSearchSettings={() => navigateToSettings('search')}
                  />
                </ScrollReveal>
              )}
            </main>
          )}

          {/* Floating "Back to settings" button when previewing from Appearance / Wallpaper */}
          {previewReturnCategory && (
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40">
              <button
                type="button"
                onClick={() => navigateToSettings(previewReturnCategory)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-zinc-900/90 hover:bg-zinc-800 backdrop-blur-md border border-white/20 text-xs font-medium text-white shadow-xl cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to settings
              </button>
            </div>
          )}

          {/* Fixed bottom-right actions: CSS-only Back to top (past hero) + Customize pencil -> /settings/appearance */}
          <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to top"
              title="Back to top"
              className="show-past-hero w-11 h-11 rounded-full bg-zinc-900/80 hover:bg-zinc-800/95 backdrop-blur-md border border-white/15 text-zinc-200 hover:text-white shadow-lg flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigateToSettings('appearance')}
              aria-label="Customize appearance"
              title="Customize appearance"
              className="w-11 h-11 rounded-full bg-zinc-900/85 hover:bg-zinc-800 backdrop-blur-md border border-white/20 text-zinc-100 hover:text-white shadow-lg flex items-center justify-center transition-all hover:scale-[1.03] active:scale-[0.97] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>
        </>
      )}

      {!isOnline && !routeState.isSettings && (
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
          className="fixed bottom-16 right-4 z-50 max-w-sm glass-popover rounded-xl px-4 py-2.5 text-xs text-zinc-100 shadow-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <span>{toast.message}</span>
            {toast.details && (
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
                className="text-zinc-400 hover:text-white shrink-0 leading-none px-1 cursor-pointer"
              >
                ×
              </button>
            )}
          </div>
          {toast.details && (
            <details
              className="mt-1.5 text-[11px] text-zinc-300"
              onToggle={(e) => {
                if ((e.currentTarget as HTMLDetailsElement).open && toastTimerRef.current) {
                  window.clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = null;
                }
              }}
            >
              <summary className="cursor-pointer select-none text-zinc-400 hover:text-zinc-200">
                Details
              </summary>
              <p className="mt-1 break-all font-mono text-[10px] leading-snug text-zinc-300 bg-black/30 rounded-md px-2 py-1.5 select-all">
                {toast.details}
              </p>
            </details>
          )}
        </div>
      )}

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
