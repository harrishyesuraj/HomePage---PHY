import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_GOOGLE_APP_ORDER } from '../data/googleApps';
import { DEFAULT_SEARCH_ENGINE_ID } from '../data/searchEngines';
import { cloneDefaultSearchShortcuts } from '../data/searchShortcuts';
import { ensureHttpUrl, normalizeUrl } from '../utils/urlAndBookmarks';
import { buildDefaultAppearance } from '../data/themePresets';
import { SETTINGS_VERSION_V3 } from '../utils/wallpaperUtils';
import {
  sanitizeAppearanceForFirestore,
  sanitizeCustomThemesForFirestore,
} from '../utils/settingsSync';
import type {
  AccentColor,
  AppearanceSettings,
  BookmarksColumnsMode,
  BookmarksFoldersDefault,
  BookmarksLoadBehavior,
  BookmarkSortMode,
  ClockFormat,
  ContentWidthMode,
  CustomSearchEngine,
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
  SectionId,
  SurfaceStyle,
  TextScale,
  ThemeFont,
  UiDensity,
  VoiceSearchLang,
  WallpaperPreset,
} from '../types';

export type UserPreferencesPatch = Partial<{
  accentColor: AccentColor;
  useCelsius: boolean;
  showClock: boolean;
  showGreeting: boolean;
  showNotes: boolean;
  showSearch: boolean;
  searchProvider: SearchProvider;
  openLinksInNewTab: boolean;
  saveRecentPrompts: boolean;
  showWallpaperTuning: boolean;
  wallpaperPreset: WallpaperPreset;
  glassOpacity: number;
  hiddenAiAgentIds: string[];
  showLiveSuggestions: boolean;
  saveRecentSearches: boolean;
  voiceSearchLang: VoiceSearchLang;
  searchShortcuts: SearchShortcut[];
  settingsVersion: number;
  searchEngineId: string;
  hiddenSearchEngineIds: string[];
  customSearchEngines: CustomSearchEngine[];
  searchOpenIn: SearchOpenInMode;
  searchBarPosition: SearchBarPosition;
  greetingStyle: GreetingStyle;
  greetingNameOverride: string;
  greetingLanguage: GreetingLanguage;
  clockFormat: ClockFormat;
  showClockSeconds: boolean;
  pinnedShortcuts: PinnedShortcut[];
  appearance: AppearanceSettings;
  customThemes: SavedCustomTheme[];
  syncedWallpaperIds: string[];
  bookmarksLoadBehavior: BookmarksLoadBehavior;
  bookmarksFoldersDefault: BookmarksFoldersDefault;
  bookmarksShowFavicons: boolean;
  bookmarksShowDomains: boolean;
  bookmarksDefaultSort: BookmarkSortMode;
  bookmarksColumns: BookmarksColumnsMode;
  contentWidth: ContentWidthMode;
  uiDensity: UiDensity;
  textScale: TextScale;
  reducedMotion: boolean;
  sectionOrder: SectionId[];
  launcherRows: number;
  themeFont: ThemeFont;
  surfaceStyle: SurfaceStyle;
  showGreetingSubline: boolean;
}>;

export function timestampToMillis(value: unknown, fallback = Date.now()): number {
  if (value && typeof value === 'object' && 'toMillis' in value) {
    try {
      return (value as Timestamp).toMillis();
    } catch {
      return fallback;
    }
  }
  if (typeof value === 'number') return value;
  return fallback;
}

export function timestampOrNullToMillis(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return timestampToMillis(value);
}

export async function createDefaultUserProfile(uid: string): Promise<void> {
  const path = `users/${uid}`;
  const payload = {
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
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path, Object.keys(payload));
  }
}

export async function writeUserPreferences(
  uid: string,
  patch: UserPreferencesPatch,
): Promise<void> {
  const path = `users/${uid}`;
  const cleanPayload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (k === 'appearance' && v && typeof v === 'object') {
      cleanPayload[k] = sanitizeAppearanceForFirestore(v as AppearanceSettings);
    } else if (k === 'customThemes' && Array.isArray(v)) {
      cleanPayload[k] = sanitizeCustomThemesForFirestore(v as SavedCustomTheme[]);
    } else if (k === 'greetingNameOverride' && typeof v === 'string') {
      cleanPayload[k] = v.slice(0, 40);
    } else {
      cleanPayload[k] = v;
    }
  }
  const keys = Object.keys(cleanPayload);
  if (keys.length === 0) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...cleanPayload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path, [...keys, 'updatedAt']);
  }
}

export async function writeGoogleAppOrder(uid: string, order: string[]): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      googleAppOrder: order.slice(0, 25),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path, ['googleAppOrder', 'updatedAt']);
  }
}

export async function writeManualCity(
  uid: string,
  city: string,
  lat: number | null,
  lon: number | null,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      manualCity: city.trim().slice(0, 120),
      manualLat: lat,
      manualLon: lon,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path, [
      'manualCity',
      'manualLat',
      'manualLon',
      'updatedAt',
    ]);
  }
}

export async function writeLegacyMigrated(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      legacyMigrated: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path, ['legacyMigrated', 'updatedAt']);
  }
}

export async function commitImportBatch(
  uid: string,
  entries: ImportedBookmarkEntry[],
  existingFolders: FolderItem[],
  startingBookmarkOrder: number,
): Promise<{ addedBookmarks: number; addedFolders: number }> {
  const activeFolders = existingFolders.filter((f) => f.deletedAt === null);
  // Key: `${parentId}::${lowercaseName}` -> folderId
  const folderLookup = new Map<string, string>();
  for (const f of activeFolders) {
    folderLookup.set(`${f.parentId}::${f.name.toLowerCase()}`, f.id);
  }

  let nextFolderOrder =
    activeFolders.reduce((max, f) => Math.max(max, f.order), 0) + 1;
  let nextBookmarkOrder = startingBookmarkOrder;

  type PendingOp =
    | { kind: 'folder'; id: string; name: string; parentId: string; order: number }
    | {
        kind: 'bookmark';
        id: string;
        title: string;
        url: string;
        normalizedUrl: string;
        folderId: string;
        order: number;
      };

  const ops: PendingOp[] = [];
  let addedFolders = 0;
  let addedBookmarks = 0;

  for (const entry of entries) {
    const safeUrl = ensureHttpUrl(entry.url);
    if (!safeUrl) continue;
    const normalized = normalizeUrl(safeUrl);
    if (!normalized) continue;

    let parentId = '';
    for (const rawSegment of entry.folderPath) {
      const name = rawSegment.trim().slice(0, 150);
      if (!name) continue;
      const key = `${parentId}::${name.toLowerCase()}`;
      let folderId = folderLookup.get(key);
      if (!folderId) {
        folderId = crypto.randomUUID();
        folderLookup.set(key, folderId);
        ops.push({ kind: 'folder', id: folderId, name, parentId, order: nextFolderOrder++ });
        addedFolders++;
      }
      parentId = folderId;
    }

    ops.push({
      kind: 'bookmark',
      id: crypto.randomUUID(),
      title: (entry.title.trim() || safeUrl).slice(0, 300),
      url: safeUrl.slice(0, 2048),
      normalizedUrl: normalized.slice(0, 2048),
      folderId: parentId,
      order: nextBookmarkOrder++,
    });
    addedBookmarks++;
  }

  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      if (op.kind === 'folder') {
        batch.set(doc(db, 'users', uid, 'folders', op.id), {
          id: op.id,
          ownerId: uid,
          name: op.name,
          parentId: op.parentId,
          order: op.order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      } else {
        batch.set(doc(db, 'users', uid, 'bookmarks', op.id), {
          id: op.id,
          ownerId: uid,
          title: op.title,
          url: op.url,
          normalizedUrl: op.normalizedUrl,
          folderId: op.folderId,
          faviconUrl: '',
          order: op.order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          deletedAt: null,
        });
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/bookmarks`);
    }
  }

  return { addedBookmarks, addedFolders };
}
