import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  commitImportBatch,
  createDefaultUserProfile,
  timestampOrNullToMillis,
  timestampToMillis,
  writeGoogleAppOrder,
  writeLegacyMigrated,
  writeManualCity,
  writeUserPreferences,
  type UserPreferencesPatch,
} from '../lib/firestoreWrites';
import {
  sanitizeAppearanceForFirestore,
  shouldAcceptRemoteProfileSnapshot,
} from '../utils/settingsSync';
import {
  commitChromeSyncPreview,
  ensureFolderPathOps,
  readLatestChromeSnapshot,
  uploadChromeSnapshot as writeChromeSnapshot,
} from '../lib/chromeSyncWrites';
import { resolveSiteFavicon } from '../lib/faviconClient';
import { DEFAULT_GOOGLE_APP_ORDER } from '../data/googleApps';
import { ensureHttpUrl, normalizeUrl } from '../utils/urlAndBookmarks';
import { splitFolderPath } from '../utils/chromeBranchSync';
import type {
  AccentColor,
  AppearanceSettings,
  BookmarkBaseSnapshot,
  BookmarkItem,
  ChromeSnapshotPayload,
  ChromeSyncPreview,
  ClockFormat,
  ConflictChoice,
  CustomAppItem,
  CustomSearchEngine,
  FolderBaseSnapshot,
  FolderItem,
  GreetingLanguage,
  GreetingStyle,
  ImportedBookmarkEntry,
  PinnedShortcut,
  SavedCustomTheme,
  SearchBarPosition,
  SearchOpenInMode,
  SearchProvider,
  SearchShortcut,
  BookmarkSortMode,
  BookmarksColumnsMode,
  BookmarksFoldersDefault,
  BookmarksLoadBehavior,
  ContentWidthMode,
  SectionId,
  SurfaceStyle,
  TextScale,
  ThemeFont,
  UiDensity,
  UserProfile,
  VoiceSearchLang,
  WallpaperPreset,
} from '../types';
import { DEFAULT_SEARCH_ENGINE_ID } from '../data/searchEngines';
import { cloneDefaultSearchShortcuts } from '../data/searchShortcuts';
import { buildDefaultAppearance } from '../data/themePresets';
import {
  buildSettingsMigrationPatch,
  isValidHttpsEngineTemplate,
} from '../utils/webSearch';
import {
  buildV3AppearanceFromLegacy,
  MAX_CUSTOM_THEMES,
  MAX_PINNED_SHORTCUTS,
  MAX_SYNCED_WALLPAPERS,
  SETTINGS_VERSION_V3,
} from '../utils/wallpaperUtils';

const VALID_VOICE_LANGS = new Set<string>(['auto', 'en-IN', 'ta-IN', 'hi-IN', 'en-US']);
const VALID_SEARCH_OPEN_IN = new Set<string>(['default', 'same-tab', 'new-tab']);
const VALID_SEARCH_POSITIONS = new Set<string>([
  'top',
  'below-launcher',
  'below-bookmarks',
  'bottom',
]);

function parseCustomSearchEngines(raw: unknown): CustomSearchEngine[] {
  if (!Array.isArray(raw)) return [];
  const parsed: CustomSearchEngine[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (
      typeof r.id === 'string' &&
      typeof r.name === 'string' &&
      typeof r.urlTemplate === 'string' &&
      r.id.trim() &&
      r.name.trim() &&
      isValidHttpsEngineTemplate(r.urlTemplate)
    ) {
      parsed.push({
        id: r.id.trim().slice(0, 64),
        name: r.name.trim().slice(0, 40),
        urlTemplate: r.urlTemplate.trim().slice(0, 2048),
        iconUrl: typeof r.iconUrl === 'string' ? r.iconUrl.trim().slice(0, 2048) : '',
      });
    }
    if (parsed.length >= 30) break;
  }
  return parsed;
}

function parseSearchShortcuts(raw: unknown): SearchShortcut[] {
  if (!Array.isArray(raw)) return cloneDefaultSearchShortcuts();
  const parsed: SearchShortcut[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (
      typeof r.id === 'string' &&
      typeof r.prefix === 'string' &&
      typeof r.name === 'string' &&
      typeof r.urlTemplate === 'string' &&
      r.id.trim() &&
      r.prefix.trim() &&
      r.name.trim()
    ) {
      const entry: SearchShortcut = {
        id: r.id.trim().slice(0, 64),
        prefix: r.prefix.trim().toLowerCase().slice(0, 16),
        name: r.name.trim().slice(0, 40),
        urlTemplate: r.urlTemplate.trim().slice(0, 2048),
      };
      if (typeof r.agentId === 'string' && r.agentId.trim()) {
        entry.agentId = r.agentId.trim().slice(0, 64);
      }
      parsed.push(entry);
    }
    if (parsed.length >= 40) break;
  }
  return parsed;
}

function parsePinnedShortcuts(raw: unknown): PinnedShortcut[] {
  if (!Array.isArray(raw)) return [];
  const out: PinnedShortcut[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (
      typeof r.id === 'string' &&
      typeof r.title === 'string' &&
      typeof r.url === 'string' &&
      r.id.trim() &&
      r.title.trim() &&
      r.url.startsWith('https://')
    ) {
      out.push({
        id: r.id.trim().slice(0, 64),
        title: r.title.trim().slice(0, 40),
        url: r.url.trim().slice(0, 2048),
        iconUrl: typeof r.iconUrl === 'string' ? r.iconUrl.trim().slice(0, 2048) : '',
        order: typeof r.order === 'number' ? r.order : out.length,
      });
    }
    if (out.length >= MAX_PINNED_SHORTCUTS) break;
  }
  return out.sort((a, b) => a.order - b.order);
}

function parseAppearance(raw: unknown, fallback: AppearanceSettings): AppearanceSettings {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  const adj = (r.adjustments as Record<string, unknown> | undefined) ?? {};
  const glass = (r.glass as Record<string, unknown> | undefined) ?? {};
  const pal = (r.palette as Record<string, unknown> | undefined) ?? {};
  const sec = (r.sectionVisibility as Record<string, unknown> | undefined) ?? {};
  const wp = (r.wallpaper as Record<string, unknown> | undefined) ?? fallback.wallpaper;
  return {
    selectedThemeId:
      typeof r.selectedThemeId === 'string' && r.selectedThemeId.trim()
        ? r.selectedThemeId.trim().slice(0, 64)
        : fallback.selectedThemeId,
    wallpaper: (wp && typeof wp === 'object' && 'type' in wp
      ? wp
      : fallback.wallpaper) as AppearanceSettings['wallpaper'],
    adjustments: {
      blur: typeof adj.blur === 'number' ? Math.min(24, Math.max(0, adj.blur)) : fallback.adjustments.blur,
      dim: typeof adj.dim === 'number' ? Math.min(85, Math.max(0, adj.dim)) : fallback.adjustments.dim,
      brightness:
        typeof adj.brightness === 'number'
          ? Math.min(130, Math.max(60, adj.brightness))
          : fallback.adjustments.brightness,
      position:
        adj.position === 'cover' || adj.position === 'center' || adj.position === 'top'
          ? adj.position
          : fallback.adjustments.position,
    },
    glass: {
      opacity:
        typeof glass.opacity === 'number'
          ? Math.min(95, Math.max(40, glass.opacity))
          : fallback.glass.opacity,
      blur:
        typeof glass.blur === 'number'
          ? Math.min(36, Math.max(8, glass.blur))
          : fallback.glass.blur,
      radius:
        typeof glass.radius === 'number'
          ? Math.min(28, Math.max(10, glass.radius))
          : fallback.glass.radius,
    },
    palette: {
      mode:
        pal.mode === 'auto' || pal.mode === 'palette' || pal.mode === 'manual'
          ? pal.mode
          : fallback.palette.mode,
      matchWallpaper:
        typeof pal.matchWallpaper === 'boolean'
          ? pal.matchWallpaper
          : fallback.palette.matchWallpaper,
      backgroundColor:
        typeof pal.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(pal.backgroundColor)
          ? pal.backgroundColor
          : fallback.palette.backgroundColor,
      accentHex:
        typeof pal.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(pal.accentHex)
          ? pal.accentHex
          : fallback.palette.accentHex,
      surfaceTint:
        typeof pal.surfaceTint === 'string' && /^#[0-9a-fA-F]{6}$/.test(pal.surfaceTint)
          ? pal.surfaceTint
          : fallback.palette.surfaceTint,
      textMode:
        pal.textMode === 'auto' || pal.textMode === 'light' || pal.textMode === 'dark'
          ? pal.textMode
          : fallback.palette.textMode,
      swatches: Array.isArray(pal.swatches)
        ? pal.swatches.filter((x): x is string => typeof x === 'string').slice(0, 5)
        : fallback.palette.swatches,
    },
    favoriteWallpaperKeys: Array.isArray(r.favoriteWallpaperKeys)
      ? r.favoriteWallpaperKeys.filter((x): x is string => typeof x === 'string').slice(0, 60)
      : [],
    rotationMode:
      r.rotationMode === 'off' || r.rotationMode === 'daily' || r.rotationMode === 'new-tab'
        ? r.rotationMode
        : 'off',
    rotationPool:
      r.rotationPool === 'presets' || r.rotationPool === 'library' || r.rotationPool === 'favorites'
        ? r.rotationPool
        : 'presets',
    perWallpaperAdjustments:
      r.perWallpaperAdjustments && typeof r.perWallpaperAdjustments === 'object'
        ? (r.perWallpaperAdjustments as AppearanceSettings['perWallpaperAdjustments'])
        : {},
    perWallpaperPalettes:
      r.perWallpaperPalettes && typeof r.perWallpaperPalettes === 'object'
        ? (r.perWallpaperPalettes as AppearanceSettings['perWallpaperPalettes'])
        : {},
    showShortcuts: typeof r.showShortcuts === 'boolean' ? r.showShortcuts : true,
    shortcutsExpanded: typeof r.shortcutsExpanded === 'boolean' ? r.shortcutsExpanded : false,
    sectionVisibility: {
      apps: typeof sec.apps === 'boolean' ? sec.apps : true,
      bookmarks: typeof sec.bookmarks === 'boolean' ? sec.bookmarks : true,
      aiAgents: typeof sec.aiAgents === 'boolean' ? sec.aiAgents : true,
    },
  };
}

function parseCustomThemes(raw: unknown): SavedCustomTheme[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is SavedCustomTheme => Boolean(item && typeof item === 'object' && 'id' in item && 'name' in item))
    .slice(0, MAX_CUSTOM_THEMES);
}

const MAX_SYNC_DOCS = 5000;

function parseBookmarkBase(raw: unknown): BookmarkBaseSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.title === 'string' && typeof r.url === 'string' && typeof r.folderPath === 'string') {
    return { title: r.title, url: r.url, folderPath: r.folderPath };
  }
  return null;
}

function parseFolderBase(raw: unknown): FolderBaseSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.name === 'string' && typeof r.folderPath === 'string') {
    return { name: r.name, folderPath: r.folderPath };
  }
  return null;
}

export function useUserData(uid: string | null, authReady: boolean) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [allBookmarks, setAllBookmarks] = useState<BookmarkItem[]>([]);
  const [allFolders, setAllFolders] = useState<FolderItem[]>([]);
  const [allCustomApps, setAllCustomApps] = useState<CustomAppItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const profileBootstrappedRef = useRef<string | null>(null);
  const profileMigratedRef = useRef<string | null>(null);

  const profileRef = useRef<UserProfile | null>(null);
  const inFlightWritesRef = useRef(0);
  const lastLocalMutationAtRef = useRef(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      setProfile(null);
      profileRef.current = null;
      setAllBookmarks([]);
      setAllFolders([]);
      setAllCustomApps([]);
      setLoading(false);
      inFlightWritesRef.current = 0;
      lastLocalMutationAtRef.current = 0;
      setLastSyncedAt(null);
      profileBootstrappedRef.current = null;
      profileMigratedRef.current = null;
      return;
    }

    setLoading(true);
    setSyncError(null);
    let readyCount = 0;
    const seenReady = new Set<string>();
    const markReady = (key: string) => {
      if (!seenReady.has(key)) {
        seenReady.add(key);
        readyCount++;
        if (readyCount >= 4) setLoading(false);
      }
    };

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) {
          if (profileBootstrappedRef.current !== uid) {
            profileBootstrappedRef.current = uid;
            createDefaultUserProfile(uid).catch((err) => {
              setSyncError(err instanceof Error ? err.message : 'Failed to initialize profile.');
            });
          }
          setProfile({
            uid,
            accentColor: 'indigo',
            useCelsius: true,
            showClock: true,
            showGreeting: true,
            showNotes: false,
            showSearch: true,
            searchProvider: 'google',
            googleAppOrder: DEFAULT_GOOGLE_APP_ORDER,
            manualCity: '',
            manualLat: null,
            manualLon: null,
            legacyMigrated: false,
            lastChromeSyncAt: null,
            openLinksInNewTab: false,
            saveRecentPrompts: false,
            showWallpaperTuning: false,
            wallpaperPreset: 'midnight',
            glassOpacity: 72,
            hiddenAiAgentIds: [],
            showLiveSuggestions: true,
            saveRecentSearches: false,
            voiceSearchLang: 'auto',
            searchShortcuts: cloneDefaultSearchShortcuts(),
            settingsVersion: SETTINGS_VERSION_V3,
            searchEngineId: DEFAULT_SEARCH_ENGINE_ID,
            hiddenSearchEngineIds: [],
            customSearchEngines: [],
            searchOpenIn: 'default',
            searchBarPosition: 'top',
            greetingStyle: 'hero',
            greetingNameOverride: '',
            greetingLanguage: 'en',
            clockFormat: '12h',
            showClockSeconds: false,
            pinnedShortcuts: [],
            appearance: buildDefaultAppearance(),
            customThemes: [],
            syncedWallpaperIds: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
        } else {
          const d = snap.data();
          const remoteUpdatedAt = timestampToMillis(d.updatedAt, 0);
          const accept = shouldAcceptRemoteProfileSnapshot({
            hasPendingWrites: snap.metadata.hasPendingWrites,
            fromCache: snap.metadata.fromCache,
            remoteUpdatedAt,
            inFlightCount: inFlightWritesRef.current,
            lastLocalMutationAt: lastLocalMutationAtRef.current,
            hasLocalProfile: profileRef.current !== null,
          });
          if (!accept) {
            markReady('profile');
            return;
          }

          const legacyFallbackAppearance = buildV3AppearanceFromLegacy(d);
          const v2Patch = buildSettingsMigrationPatch(d);
          const currentVer = typeof d.settingsVersion === 'number' ? d.settingsVersion : 1;
          const needsV3 = currentVer < SETTINGS_VERSION_V3 || !d.appearance;
          const hydratedAppearance = parseAppearance(d.appearance, legacyFallbackAppearance);
          const hydratedShortcuts = parsePinnedShortcuts(d.pinnedShortcuts);
          const hydratedCustomThemes = parseCustomThemes(d.customThemes);
          const hydratedSyncedIds = Array.isArray(d.syncedWallpaperIds)
            ? d.syncedWallpaperIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_SYNCED_WALLPAPERS)
            : [];
          const greetingStyle: GreetingStyle = d.greetingStyle === 'small' ? 'small' : 'hero';
          const greetingNameOverride =
            typeof d.greetingNameOverride === 'string' ? d.greetingNameOverride.slice(0, 40) : '';
          const greetingLanguage: GreetingLanguage = d.greetingLanguage === 'ta' ? 'ta' : 'en';
          const clockFormat: ClockFormat = d.clockFormat === '24h' ? '24h' : '12h';
          const showClockSeconds = Boolean(d.showClockSeconds ?? false);

          // Only run one-time migration on a confirmed server snapshot (never from stale cache)
          // so a second device's saved theme/wallpaper is never overwritten by legacy defaults.
          if (
            (v2Patch || needsV3) &&
            !snap.metadata.fromCache &&
            !snap.metadata.hasPendingWrites &&
            profileMigratedRef.current !== uid
          ) {
            profileMigratedRef.current = uid;
            const migPayload: UserPreferencesPatch = {
              ...(v2Patch ?? {}),
              settingsVersion: SETTINGS_VERSION_V3,
            };
            if (d.greetingStyle === undefined) migPayload.greetingStyle = greetingStyle;
            if (d.greetingNameOverride === undefined) migPayload.greetingNameOverride = greetingNameOverride;
            if (d.greetingLanguage === undefined) migPayload.greetingLanguage = greetingLanguage;
            if (d.clockFormat === undefined) migPayload.clockFormat = clockFormat;
            if (d.showClockSeconds === undefined) migPayload.showClockSeconds = showClockSeconds;
            if (d.pinnedShortcuts === undefined) migPayload.pinnedShortcuts = hydratedShortcuts;
            if (d.appearance === undefined) migPayload.appearance = hydratedAppearance;
            if (d.customThemes === undefined) migPayload.customThemes = hydratedCustomThemes;
            if (d.syncedWallpaperIds === undefined) migPayload.syncedWallpaperIds = hydratedSyncedIds;
            writeUserPreferences(uid, migPayload).catch(() => {
              // Offline or transient write failure — local hydrated state already uses migrated defaults
            });
          }
          if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
            setLastSyncedAt(Date.now());
          }
          const migrationPatch = v2Patch;
          const rawOpacity = typeof d.glassOpacity === 'number' ? d.glassOpacity : 72;
          setProfile({
            uid: String(d.uid ?? uid),
            accentColor: (d.accentColor as AccentColor) ?? 'indigo',
            useCelsius: Boolean(d.useCelsius ?? true),
            showClock: Boolean(d.showClock ?? true),
            showGreeting: Boolean(d.showGreeting ?? true),
            showNotes: Boolean(d.showNotes ?? false),
            showSearch: migrationPatch
              ? Boolean(migrationPatch.showSearch)
              : Boolean(d.showSearch ?? true),
            searchProvider: (d.searchProvider as SearchProvider) ?? 'google',
            googleAppOrder: Array.isArray(d.googleAppOrder)
              ? d.googleAppOrder.filter((x): x is string => typeof x === 'string')
              : DEFAULT_GOOGLE_APP_ORDER,
            manualCity: typeof d.manualCity === 'string' ? d.manualCity : '',
            manualLat: typeof d.manualLat === 'number' ? d.manualLat : null,
            manualLon: typeof d.manualLon === 'number' ? d.manualLon : null,
            legacyMigrated: Boolean(d.legacyMigrated ?? false),
            lastChromeSyncAt: timestampOrNullToMillis(d.lastChromeSyncAt),
            openLinksInNewTab: Boolean(d.openLinksInNewTab ?? false),
            saveRecentPrompts: Boolean(d.saveRecentPrompts ?? false),
            showWallpaperTuning: Boolean(d.showWallpaperTuning ?? false),
            wallpaperPreset: (['midnight', 'aurora', 'ocean', 'ember', 'graphite'].includes(
              String(d.wallpaperPreset),
            )
              ? (d.wallpaperPreset as WallpaperPreset)
              : 'midnight'),
            glassOpacity: Math.min(95, Math.max(40, rawOpacity)),
            hiddenAiAgentIds: Array.isArray(d.hiddenAiAgentIds)
              ? d.hiddenAiAgentIds.filter((x): x is string => typeof x === 'string')
              : [],
            showLiveSuggestions:
              typeof d.showLiveSuggestions === 'boolean' ? d.showLiveSuggestions : true,
            saveRecentSearches: Boolean(d.saveRecentSearches ?? false),
            voiceSearchLang: VALID_VOICE_LANGS.has(String(d.voiceSearchLang))
              ? (d.voiceSearchLang as VoiceSearchLang)
              : 'auto',
            searchShortcuts:
              d.searchShortcuts !== undefined
                ? parseSearchShortcuts(d.searchShortcuts)
                : cloneDefaultSearchShortcuts(),
            settingsVersion: SETTINGS_VERSION_V3,
            searchEngineId: migrationPatch
              ? migrationPatch.searchEngineId
              : typeof d.searchEngineId === 'string' && d.searchEngineId.trim()
                ? d.searchEngineId.trim().slice(0, 64)
                : DEFAULT_SEARCH_ENGINE_ID,
            hiddenSearchEngineIds: migrationPatch
              ? migrationPatch.hiddenSearchEngineIds
              : Array.isArray(d.hiddenSearchEngineIds)
                ? d.hiddenSearchEngineIds.filter((x): x is string => typeof x === 'string')
                : [],
            customSearchEngines: migrationPatch
              ? migrationPatch.customSearchEngines
              : parseCustomSearchEngines(d.customSearchEngines),
            searchOpenIn: migrationPatch
              ? migrationPatch.searchOpenIn
              : VALID_SEARCH_OPEN_IN.has(String(d.searchOpenIn))
                ? (d.searchOpenIn as SearchOpenInMode)
                : 'default',
            searchBarPosition: migrationPatch
              ? migrationPatch.searchBarPosition
              : VALID_SEARCH_POSITIONS.has(String(d.searchBarPosition))
                ? (d.searchBarPosition as SearchBarPosition)
                : 'top',
            greetingStyle,
            greetingNameOverride,
            greetingLanguage,
            clockFormat,
            showClockSeconds,
            pinnedShortcuts: hydratedShortcuts,
            appearance: hydratedAppearance,
            customThemes: hydratedCustomThemes,
            syncedWallpaperIds: hydratedSyncedIds,
            bookmarksLoadBehavior:
              d.bookmarksLoadBehavior === 'remember' || d.bookmarksLoadBehavior === 'open'
                ? (d.bookmarksLoadBehavior as BookmarksLoadBehavior)
                : 'closed',
            bookmarksFoldersDefault:
              d.bookmarksFoldersDefault === 'expanded'
                ? ('expanded' as BookmarksFoldersDefault)
                : 'collapsed',
            bookmarksShowFavicons:
              typeof d.bookmarksShowFavicons === 'boolean' ? d.bookmarksShowFavicons : true,
            bookmarksShowDomains:
              typeof d.bookmarksShowDomains === 'boolean' ? d.bookmarksShowDomains : true,
            bookmarksDefaultSort:
              d.bookmarksDefaultSort === 'alpha' || d.bookmarksDefaultSort === 'recent'
                ? (d.bookmarksDefaultSort as BookmarkSortMode)
                : 'manual',
            bookmarksColumns:
              d.bookmarksColumns === '1' ||
              d.bookmarksColumns === '2' ||
              d.bookmarksColumns === '3' ||
              d.bookmarksColumns === '4'
                ? (d.bookmarksColumns as BookmarksColumnsMode)
                : 'auto',
            contentWidth:
              d.contentWidth === 'normal' || d.contentWidth === 'full'
                ? (d.contentWidth as ContentWidthMode)
                : 'wide',
            uiDensity:
              d.uiDensity === 'compact' ? ('compact' as UiDensity) : 'comfortable',
            textScale:
              d.textScale === 'sm' || d.textScale === 'lg' ? (d.textScale as TextScale) : 'md',
            reducedMotion: Boolean(d.reducedMotion ?? false),
            sectionOrder: Array.isArray(d.sectionOrder)
              ? (d.sectionOrder.filter(
                  (x): x is SectionId => x === 'apps' || x === 'bookmarks' || x === 'aiAgents',
                ) as SectionId[])
              : ['apps', 'bookmarks', 'aiAgents'],
            launcherRows:
              typeof d.launcherRows === 'number'
                ? Math.min(4, Math.max(1, Math.round(d.launcherRows)))
                : 2,
            themeFont:
              d.themeFont === 'dm-sans' || d.themeFont === 'system'
                ? (d.themeFont as ThemeFont)
                : 'jakarta',
            surfaceStyle:
              d.surfaceStyle === 'frosted' || d.surfaceStyle === 'solid'
                ? (d.surfaceStyle as SurfaceStyle)
                : 'glass',
            showGreetingSubline:
              typeof d.showGreetingSubline === 'boolean' ? d.showGreetingSubline : true,
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: remoteUpdatedAt || Date.now(),
          });
        }
        markReady('profile');
      },
      (err) => {
        setSyncError('Unable to sync profile settings.');
        setLoading(false);
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      },
    );

    const unsubBookmarks = onSnapshot(
      query(collection(db, 'users', uid, 'bookmarks'), where('ownerId', '==', uid), limit(MAX_SYNC_DOCS)),
      (snap) => {
        const items: BookmarkItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId ?? uid),
            title: String(d.title ?? ''),
            url: String(d.url ?? ''),
            normalizedUrl: String(d.normalizedUrl ?? ''),
            folderId: typeof d.folderId === 'string' ? d.folderId : '',
            faviconUrl: typeof d.faviconUrl === 'string' ? d.faviconUrl : '',
            order: typeof d.order === 'number' ? d.order : 0,
            source: d.source === 'chrome' ? 'chrome' : 'local',
            chromeId: typeof d.chromeId === 'string' ? d.chromeId : '',
            base: parseBookmarkBase(d.base),
            userModified: Boolean(d.userModified ?? false),
            dismissed: Boolean(d.dismissed ?? false),
            conflict: parseBookmarkBase(d.conflict),
            removedInChrome: Boolean(d.removedInChrome ?? false),
            lastSyncedAt: timestampOrNullToMillis(d.lastSyncedAt),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
            deletedAt: timestampOrNullToMillis(d.deletedAt),
          };
        });
        setAllBookmarks(items);
        markReady('bookmarks');
      },
      (err) => {
        setSyncError('Unable to sync bookmarks.');
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/bookmarks`);
      },
    );

    const unsubFolders = onSnapshot(
      query(collection(db, 'users', uid, 'folders'), where('ownerId', '==', uid), limit(1000)),
      (snap) => {
        const items: FolderItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId ?? uid),
            name: String(d.name ?? ''),
            parentId: typeof d.parentId === 'string' ? d.parentId : '',
            order: typeof d.order === 'number' ? d.order : 0,
            source: d.source === 'chrome' ? 'chrome' : 'local',
            chromeId: typeof d.chromeId === 'string' ? d.chromeId : '',
            base: parseFolderBase(d.base),
            userModified: Boolean(d.userModified ?? false),
            dismissed: Boolean(d.dismissed ?? false),
            removedInChrome: Boolean(d.removedInChrome ?? false),
            lastSyncedAt: timestampOrNullToMillis(d.lastSyncedAt),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
            deletedAt: timestampOrNullToMillis(d.deletedAt),
          };
        });
        setAllFolders(items);
        markReady('folders');
      },
      (err) => {
        setSyncError('Unable to sync folders.');
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/folders`);
      },
    );

    const unsubApps = onSnapshot(
      query(collection(db, 'users', uid, 'customApps'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const items: CustomAppItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: String(d.ownerId ?? uid),
            title: String(d.title ?? ''),
            url: String(d.url ?? ''),
            iconUrl: typeof d.iconUrl === 'string' ? d.iconUrl : '',
            order: typeof d.order === 'number' ? d.order : 0,
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
            deletedAt: timestampOrNullToMillis(d.deletedAt),
          };
        });
        setAllCustomApps(items);
        markReady('customApps');
      },
      (err) => {
        setSyncError('Unable to sync custom apps.');
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/customApps`);
      },
    );

    return () => {
      unsubProfile();
      unsubBookmarks();
      unsubFolders();
      unsubApps();
    };
  }, [uid, authReady]);

  // Visible active bookmarks (excludes both deletedAt and dismissed Chrome tombstones)
  const bookmarks = useMemo(
    () => allBookmarks.filter((b) => b.deletedAt === null && !b.dismissed),
    [allBookmarks],
  );
  const dismissedChromeBookmarks = useMemo(
    () =>
      allBookmarks
        .filter((b) => b.source === 'chrome' && b.deletedAt === null && b.dismissed)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [allBookmarks],
  );
  const folders = useMemo(
    () =>
      allFolders
        .filter((f) => f.deletedAt === null && !f.dismissed)
        .sort((a, b) => a.order - b.order),
    [allFolders],
  );
  const customApps = useMemo(
    () => allCustomApps.filter((a) => a.deletedAt === null).sort((a, b) => a.order - b.order),
    [allCustomApps],
  );

  // Local-only bookmark creation (never pushed to Chrome)
  const addBookmark = useCallback(
    async (input: { title: string; url: string; folderId?: string }) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const normalizedUrl = normalizeUrl(safeUrl);
      const id = crypto.randomUUID();
      const nextOrder = allBookmarks.reduce((m, b) => Math.max(m, b.order), 0) + 1;
      try {
        await setDoc(doc(db, 'users', uid, 'bookmarks', id), {
          id,
          ownerId: uid,
          title: (input.title.trim() || safeUrl).slice(0, 300),
          url: safeUrl.slice(0, 2048),
          normalizedUrl: normalizedUrl.slice(0, 2048),
          folderId: (input.folderId ?? '').slice(0, 128),
          faviconUrl: '',
          order: nextOrder,
          source: 'local',
          chromeId: '',
          base: null,
          userModified: false,
          dismissed: false,
          conflict: null,
          removedInChrome: false,
          lastSyncedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/bookmarks/${id}`);
      }
      resolveSiteFavicon(safeUrl).then((iconUrl) => {
        if (!iconUrl) return;
        updateDoc(doc(db, 'users', uid, 'bookmarks', id), {
          faviconUrl: iconUrl.slice(0, 2048),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      });
    },
    [uid, allBookmarks],
  );

  // Editing title/url/folder on a Chrome-sourced item automatically sets userModified = true
  const updateBookmark = useCallback(
    async (id: string, patch: { title?: string; url?: string; folderId?: string; faviconUrl?: string }) => {
      if (!uid) return;
      const existing = allBookmarks.find((b) => b.id === id);
      const isUserEdit =
        patch.title !== undefined || patch.url !== undefined || patch.folderId !== undefined;
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 300);
      if (patch.url !== undefined) {
        const safeUrl = ensureHttpUrl(patch.url);
        if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
        payload.url = safeUrl.slice(0, 2048);
        payload.normalizedUrl = normalizeUrl(safeUrl).slice(0, 2048);
      }
      if (patch.folderId !== undefined) payload.folderId = patch.folderId.slice(0, 128);
      if (patch.faviconUrl !== undefined) payload.faviconUrl = patch.faviconUrl.slice(0, 2048);
      if (existing?.source === 'chrome' && isUserEdit) {
        payload.userModified = true;
      }
      try {
        await updateDoc(doc(db, 'users', uid, 'bookmarks', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${id}`);
      }
    },
    [uid, allBookmarks],
  );

  // Deleting a Chrome-sourced bookmark sets dismissed: true (tombstone so sync won't bring it back);
  // Deleting a local bookmark sets deletedAt: serverTimestamp().
  const softDeleteBookmarks = useCallback(
    async (ids: string[]) => {
      if (!uid || ids.length === 0) return;
      const byId = new Map<string, BookmarkItem>(allBookmarks.map((b) => [b.id, b]));
      const CHUNK = 400;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + CHUNK)) {
          const item = byId.get(id);
          if (item?.source === 'chrome') {
            batch.update(doc(db, 'users', uid, 'bookmarks', id), {
              dismissed: true,
              conflict: null,
              removedInChrome: false,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.update(doc(db, 'users', uid, 'bookmarks', id), {
              deletedAt: serverTimestamp(),
              dismissed: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks`);
        }
      }
    },
    [uid, allBookmarks],
  );

  const restoreDismissedBookmark = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'bookmarks', id), {
          dismissed: false,
          deletedAt: null,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${id}`);
      }
    },
    [uid],
  );

  const applyChromeVersionToBookmark = useCallback(
    async (bm: BookmarkItem, target: BookmarkBaseSnapshot) => {
      if (!uid) return;
      const folderLookup = new Map<string, string>();
      for (const f of folders) folderLookup.set(`${f.parentId}::${f.name.toLowerCase()}`, f.id);
      const nextOrderRef = { value: folders.reduce((m, f) => Math.max(m, f.order), 0) + 1 };
      const pendingFolders: Array<{ id: string; name: string; parentId: string; order: number; fullPath: string }> = [];
      const targetFolderId = ensureFolderPathOps(
        splitFolderPath(target.folderPath),
        folderLookup,
        nextOrderRef,
        pendingFolders,
      );

      const batch = writeBatch(db);
      for (const f of pendingFolders) {
        batch.set(doc(db, 'users', uid, 'folders', f.id), {
          id: f.id,
          ownerId: uid,
          name: f.name,
          parentId: f.parentId,
          order: f.order,
          source: 'chrome',
          chromeId: '',
          base: { name: f.name, folderPath: f.fullPath },
          userModified: false,
          dismissed: false,
          removedInChrome: false,
          lastSyncedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      }
      batch.update(doc(db, 'users', uid, 'bookmarks', bm.id), {
        title: target.title.slice(0, 300),
        url: target.url.slice(0, 2048),
        normalizedUrl: normalizeUrl(target.url).slice(0, 2048),
        folderId: targetFolderId,
        base: target,
        userModified: false,
        conflict: null,
        removedInChrome: false,
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${bm.id}`);
      }
    },
    [uid, folders],
  );

  const resetBookmarkToChrome = useCallback(
    async (id: string) => {
      const bm = allBookmarks.find((b) => b.id === id);
      if (!bm || bm.source !== 'chrome' || !bm.base) return;
      await applyChromeVersionToBookmark(bm, bm.base);
    },
    [allBookmarks, applyChromeVersionToBookmark],
  );

  const resolveBookmarkConflict = useCallback(
    async (id: string, choice: ConflictChoice) => {
      if (!uid) return;
      const bm = allBookmarks.find((b) => b.id === id);
      if (!bm || !bm.conflict) return;
      if (choice === 'take-chrome') {
        await applyChromeVersionToBookmark(bm, bm.conflict);
      } else {
        // Keep mine: update base to Chrome's version so we don't re-flag the same Chrome edit
        try {
          await updateDoc(doc(db, 'users', uid, 'bookmarks', id), {
            base: bm.conflict,
            conflict: null,
            userModified: true,
            lastSyncedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks/${id}`);
        }
      }
    },
    [uid, allBookmarks, applyChromeVersionToBookmark],
  );

  const moveBookmarks = useCallback(
    async (ids: string[], folderId: string) => {
      if (!uid || ids.length === 0) return;
      const byId = new Map<string, BookmarkItem>(allBookmarks.map((b) => [b.id, b]));
      const CHUNK = 400;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + CHUNK)) {
          const item = byId.get(id);
          batch.update(doc(db, 'users', uid, 'bookmarks', id), {
            folderId: folderId.slice(0, 128),
            ...(item?.source === 'chrome' ? { userModified: true } : {}),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/bookmarks`);
        }
      }
    },
    [uid, allBookmarks],
  );

  const addFolder = useCallback(
    async (name: string, parentId = '') => {
      if (!uid) return '';
      const trimmed = name.trim().slice(0, 150);
      if (!trimmed) throw new Error('Folder name is required.');
      const id = crypto.randomUUID();
      const nextOrder = allFolders.reduce((m, f) => Math.max(m, f.order), 0) + 1;
      try {
        await setDoc(doc(db, 'users', uid, 'folders', id), {
          id,
          ownerId: uid,
          name: trimmed,
          parentId: parentId.slice(0, 128),
          order: nextOrder,
          source: 'local',
          chromeId: '',
          base: null,
          userModified: false,
          dismissed: false,
          removedInChrome: false,
          lastSyncedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/folders/${id}`);
      }
      return id;
    },
    [uid, allFolders],
  );

  const renameFolder = useCallback(
    async (id: string, name: string) => {
      if (!uid) return;
      const trimmed = name.trim().slice(0, 150);
      if (!trimmed) return;
      const existing = allFolders.find((f) => f.id === id);
      try {
        await updateDoc(doc(db, 'users', uid, 'folders', id), {
          name: trimmed,
          ...(existing?.source === 'chrome' ? { userModified: true } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/folders/${id}`);
      }
    },
    [uid, allFolders],
  );

  const softDeleteFolder = useCallback(
    async (id: string) => {
      if (!uid) return;
      const target = folders.find((f) => f.id === id);
      const fallbackParent = target?.parentId ?? '';
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid, 'folders', id), {
        deletedAt: serverTimestamp(),
        dismissed: target?.source === 'chrome',
        updatedAt: serverTimestamp(),
      });
      for (const child of folders.filter((f) => f.parentId === id)) {
        batch.update(doc(db, 'users', uid, 'folders', child.id), {
          parentId: fallbackParent,
          ...(child.source === 'chrome' ? { userModified: true } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      for (const bm of bookmarks.filter((b) => b.folderId === id)) {
        batch.update(doc(db, 'users', uid, 'bookmarks', bm.id), {
          folderId: fallbackParent,
          ...(bm.source === 'chrome' ? { userModified: true } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/folders/${id}`);
      }
    },
    [uid, folders, bookmarks],
  );

  const addCustomApp = useCallback(
    async (input: { title: string; url: string }) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const id = crypto.randomUUID();
      const nextOrder = customApps.reduce((m, a) => Math.max(m, a.order), 0) + 1;
      try {
        await setDoc(doc(db, 'users', uid, 'customApps', id), {
          id,
          ownerId: uid,
          title: (input.title.trim() || safeUrl).slice(0, 80),
          url: safeUrl.slice(0, 2048),
          iconUrl: '',
          order: nextOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/customApps/${id}`);
      }
      resolveSiteFavicon(safeUrl).then((iconUrl) => {
        if (!iconUrl) return;
        updateDoc(doc(db, 'users', uid, 'customApps', id), {
          iconUrl: iconUrl.slice(0, 2048),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      });
    },
    [uid, customApps],
  );

  const updateCustomApp = useCallback(
    async (id: string, input: { title: string; url: string }) => {
      if (!uid) return;
      const safeUrl = ensureHttpUrl(input.url);
      if (!safeUrl) throw new Error('Please enter a valid http(s) URL.');
      const prev = customApps.find((a) => a.id === id);
      const urlChanged = prev && prev.url !== safeUrl;
      try {
        await updateDoc(doc(db, 'users', uid, 'customApps', id), {
          title: (input.title.trim() || safeUrl).slice(0, 80),
          url: safeUrl.slice(0, 2048),
          ...(urlChanged ? { iconUrl: '' } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/customApps/${id}`);
      }
      if (urlChanged) {
        resolveSiteFavicon(safeUrl).then((iconUrl) => {
          if (!iconUrl) return;
          updateDoc(doc(db, 'users', uid, 'customApps', id), {
            iconUrl: iconUrl.slice(0, 2048),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        });
      }
    },
    [uid, customApps],
  );

  const softDeleteCustomApp = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'customApps', id), {
          deletedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/customApps/${id}`);
      }
    },
    [uid],
  );

  const reorderCustomApps = useCallback(
    async (orderedIds: string[]) => {
      if (!uid) return;
      const batch = writeBatch(db);
      orderedIds.forEach((id, index) => {
        batch.update(doc(db, 'users', uid, 'customApps', id), {
          order: index + 1,
          updatedAt: serverTimestamp(),
        });
      });
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/customApps`);
      }
    },
    [uid],
  );

  const importBookmarks = useCallback(
    async (entries: ImportedBookmarkEntry[]) => {
      if (!uid) return { addedBookmarks: 0, addedFolders: 0 };
      const startOrder = allBookmarks.reduce((m, b) => Math.max(m, b.order), 0) + 1;
      return commitImportBatch(uid, entries, allFolders, startOrder);
    },
    [uid, allBookmarks, allFolders],
  );

  const applyChromeSync = useCallback(
    async (preview: ChromeSyncPreview, conflictChoices: Record<string, ConflictChoice>) => {
      if (!uid) return { added: 0, updated: 0, conflictsKept: 0, conflictsTaken: 0, removedMarked: 0 };
      const startOrder = allBookmarks.reduce((m, b) => Math.max(m, b.order), 0) + 1;
      return commitChromeSyncPreview({
        uid,
        preview,
        conflictChoices,
        existingFolders: allFolders,
        startingBookmarkOrder: startOrder,
      });
    },
    [uid, allBookmarks, allFolders],
  );

  const fetchLatestChromeSnapshot = useCallback(
    () => (uid ? readLatestChromeSnapshot(uid) : Promise.resolve(null)),
    [uid],
  );

  const uploadChromeSnapshot = useCallback(
    (payload: ChromeSnapshotPayload) => {
      if (!uid) return Promise.reject(new Error('Sign in required to upload a snapshot.'));
      return writeChromeSnapshot(uid, payload);
    },
    [uid],
  );

  const updatePreferences = useCallback(
    async (patch: UserPreferencesPatch) => {
      if (!uid) return;
      const normalizedPatch: UserPreferencesPatch = { ...patch };
      if (normalizedPatch.appearance) {
        normalizedPatch.appearance = sanitizeAppearanceForFirestore(normalizedPatch.appearance);
      }

      const prevProfile = profileRef.current;
      const mutationTs = Date.now();
      inFlightWritesRef.current += 1;
      lastLocalMutationAtRef.current = mutationTs;

      // Single-writer optimistic update: immediately reflects user choice in React state
      setProfile((curr) => {
        if (!curr) return curr;
        const next: UserProfile = {
          ...curr,
          ...normalizedPatch,
          updatedAt: mutationTs,
        };
        profileRef.current = next;
        return next;
      });

      try {
        await writeUserPreferences(uid, normalizedPatch);
        setLastSyncedAt(Date.now());
      } catch (err) {
        // Only roll back if no newer mutation has superseded this one
        if (lastLocalMutationAtRef.current === mutationTs && prevProfile) {
          profileRef.current = prevProfile;
          setProfile(prevProfile);
        }
        throw err;
      } finally {
        inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
      }
    },
    [uid],
  );

  const updateGoogleAppOrder = useCallback(
    (order: string[]) => (uid ? writeGoogleAppOrder(uid, order) : Promise.resolve()),
    [uid],
  );

  const updateManualCity = useCallback(
    (city: string, lat: number | null, lon: number | null) =>
      uid ? writeManualCity(uid, city, lat, lon) : Promise.resolve(),
    [uid],
  );

  const markLegacyMigrated = useCallback(
    () => (uid ? writeLegacyMigrated(uid) : Promise.resolve()),
    [uid],
  );

  return {
    profile,
    bookmarks,
    allBookmarks,
    dismissedChromeBookmarks,
    folders,
    allFolders,
    customApps,
    loading,
    syncError,
    lastSyncedAt,
    updatePreferences,
    updateGoogleAppOrder,
    updateManualCity,
    markLegacyMigrated,
    addBookmark,
    updateBookmark,
    softDeleteBookmarks,
    restoreDismissedBookmark,
    resetBookmarkToChrome,
    resolveBookmarkConflict,
    moveBookmarks,
    addFolder,
    renameFolder,
    softDeleteFolder,
    addCustomApp,
    updateCustomApp,
    softDeleteCustomApp,
    reorderCustomApps,
    importBookmarks,
    applyChromeSync,
    fetchLatestChromeSnapshot,
    uploadChromeSnapshot,
  };
}
