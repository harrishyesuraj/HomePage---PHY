export type AccentColor = 'indigo' | 'emerald' | 'violet' | 'rose' | 'amber' | 'sky';
export type SearchProvider = 'google' | 'duckduckgo' | 'bing' | 'github';
export type SearchOpenInMode = 'default' | 'same-tab' | 'new-tab';
export type SearchBarPosition = 'top' | 'below-launcher' | 'below-bookmarks' | 'bottom';
export type VoiceSearchLang = 'auto' | 'en-IN' | 'ta-IN' | 'hi-IN' | 'en-US';
export type WallpaperPreset = 'midnight' | 'aurora' | 'ocean' | 'ember' | 'graphite';
export type BookmarkSortMode = 'custom' | 'recent' | 'alpha';
export type BookmarkSource = 'chrome' | 'local';
export type BookmarkSourceFilter = 'all' | 'chrome' | 'local';

export interface BuiltInSearchEngineDef {
  id: string;
  name: string;
  urlTemplate: string; // e.g. https://www.google.com/search?q={query}
  formAction: string;  // e.g. https://www.google.com/search
  queryParam: string;  // 'q' or 'p' (Yahoo)
  iconSrc: string;     // local official icon path under /icons/
}

export interface CustomSearchEngine {
  id: string;
  name: string;
  urlTemplate: string; // https:// only, must contain {query}
  iconUrl: string;     // cached via /api/favicon or '' for letter tile fallback
}

export interface SearchEngineView {
  id: string;
  name: string;
  urlTemplate: string;
  formAction: string;
  queryParam: string;
  iconSrc: string;
  isBuiltIn: boolean;
}

export interface SearchShortcut {
  id: string;
  prefix: string;
  name: string;
  urlTemplate: string;
  agentId?: string;
}

export interface RecentSearchItem {
  id: string;
  ownerId: string;
  text: string;
  normalizedText: string;
  engine: string;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkBaseSnapshot {
  title: string;
  url: string;
  folderPath: string; // e.g. "Work / Docs" or "" for root
}

export interface FolderBaseSnapshot {
  name: string;
  folderPath: string;
}

export type GreetingStyle = 'hero' | 'small';
export type GreetingLanguage = 'en' | 'ta';
export type ClockFormat = '12h' | '24h';

export type WallpaperCategory = 'Dark' | 'Nature' | 'Space' | 'City' | 'Abstract' | 'Minimal';
export type WallpaperPosition = 'cover' | 'center' | 'top';
export type WallpaperRotationMode = 'off' | 'daily' | 'new-tab';
export type WallpaperRotationPool = 'presets' | 'library' | 'favorites';
export type ThemeColorMode = 'auto' | 'palette' | 'manual';
export type ThemeTextMode = 'auto' | 'light' | 'dark';

export interface PinnedShortcut {
  id: string;
  title: string; // max 40 chars
  url: string;   // https:// only
  iconUrl: string;
  order: number;
}

export interface WallpaperAdjustments {
  blur: number;       // 0..24 px
  dim: number;        // 0..85 %
  brightness: number; // 60..130 %
  position: WallpaperPosition;
}

export interface GlassSettings {
  opacity: number; // 40..95 %
  blur: number;    // 8..36 px
  radius: number;  // 10..28 px
}

export interface ThemePaletteConfig {
  mode: ThemeColorMode;
  matchWallpaper: boolean;
  backgroundColor: string; // #rrggbb
  accentHex: string;       // #rrggbb
  surfaceTint: string;     // #rrggbb
  textMode: ThemeTextMode;
  swatches?: string[];     // up to 5 suggested #rrggbb swatches
}

export type WallpaperChoice =
  | { type: 'none' }
  | { type: 'preset'; id: string }
  | { type: 'library'; id: string }
  | { type: 'synced'; id: string }
  | { type: 'device'; id: string }
  | { type: 'solid'; color: string }
  | { type: 'gradient'; colorA: string; colorB: string; angle: number; presetId?: string };

export interface SectionVisibility {
  apps: boolean;
  bookmarks: boolean;
  aiAgents: boolean;
}

export interface SavedCustomTheme {
  id: string;
  name: string; // max 40 chars
  baseThemeId: string;
  wallpaper: WallpaperChoice;
  palette: ThemePaletteConfig;
  glass: GlassSettings;
  adjustments: WallpaperAdjustments;
  createdAt: number;
  updatedAt: number;
}

export interface AppearanceSettings {
  selectedThemeId: string;
  wallpaper: WallpaperChoice;
  adjustments: WallpaperAdjustments;
  glass: GlassSettings;
  palette: ThemePaletteConfig;
  favoriteWallpaperKeys: string[];
  rotationMode: WallpaperRotationMode;
  rotationPool: WallpaperRotationPool;
  perWallpaperAdjustments: Record<string, WallpaperAdjustments>;
  perWallpaperPalettes: Record<string, ThemePaletteConfig>;
  showShortcuts: boolean;
  shortcutsExpanded: boolean;
  sectionVisibility: SectionVisibility;
}

export interface WallpaperPresetDef {
  id: string;
  title: string;
  category: WallpaperCategory;
  author: string;
  sourceUrl: string;
  license: string;
  dominantColor: string;
  palette: string[]; // 5 #rrggbb hex colors
  isLight: boolean;
  thumb: string;
  preview: string;
  sources: {
    '1280': string;
    '1920': string;
    '2560': string;
  };
}

export interface ThemePresetDef {
  id: string;
  name: string;
  category: WallpaperCategory;
  wallpaperId: string;
  palette: ThemePaletteConfig;
  glass: GlassSettings;
  adjustments: WallpaperAdjustments;
}

export interface LibraryWallpaperItem {
  id: string;
  title: string;
  filename: string;
  width: number;
  height: number;
  dominantColor: string;
  thumb: string;
  preview: string;
  sources: {
    '1280': string;
    '1920': string;
    '2560': string;
  };
}

export interface LibraryWallpaperManifest {
  version: number;
  generatedAt: string;
  items: LibraryWallpaperItem[];
}

export interface SyncedWallpaperMeta {
  id: string;
  ownerId: string;
  name: string;
  mime: string;
  width: number;
  height: number;
  dominantColor: string;
  palette: string[];
  bytes: number;
  thumb: string; // base64 data URL (~15 KB)
  createdAt: number;
  updatedAt: number;
}

export interface SyncedWallpaperDoc extends SyncedWallpaperMeta {
  data: string; // base64 data URL (<= 700 KB binary)
}

export interface DeviceWallpaperRecord {
  id: string;
  ownerId: string;
  name: string;
  mime: string;
  width: number;
  height: number;
  dominantColor: string;
  palette: string[];
  bytes: number;
  blob: Blob;
  thumb: string; // data URL
  createdAt: number;
  updatedAt: number;
}

export type BookmarksLoadBehavior = 'closed' | 'remember' | 'open';
export type BookmarksFoldersDefault = 'collapsed' | 'expanded';
export type BookmarksColumnsMode = 'auto' | '1' | '2' | '3' | '4';
export type ContentWidthMode = 'normal' | 'wide' | 'full';
export type UiDensity = 'comfortable' | 'compact';
export type TextScale = 'sm' | 'md' | 'lg';
export type ThemeFont = 'jakarta' | 'dm-sans' | 'system';
export type SurfaceStyle = 'glass' | 'frosted' | 'solid';
export type SectionId = 'apps' | 'bookmarks' | 'aiAgents';

export interface UserProfile {
  uid: string;
  accentColor: AccentColor;
  useCelsius: boolean;
  showClock: boolean;
  showGreeting: boolean;
  showNotes: boolean;
  showSearch: boolean;
  searchProvider: SearchProvider;
  googleAppOrder: string[];
  manualCity: string;
  manualLat?: number | null;
  manualLon?: number | null;
  legacyMigrated: boolean;
  lastChromeSyncAt: number | null;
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
  // v3 Hero, Greeting, Shortcuts, Themes & Synced Wallpapers
  greetingStyle: GreetingStyle;
  greetingNameOverride: string;
  greetingLanguage: GreetingLanguage;
  clockFormat: ClockFormat;
  showClockSeconds: boolean;
  pinnedShortcuts: PinnedShortcut[];
  appearance: AppearanceSettings;
  customThemes: SavedCustomTheme[];
  syncedWallpaperIds: string[];
  // v4 Bookmarks collapse behavior, layout & full-screen Settings options
  bookmarksLoadBehavior?: BookmarksLoadBehavior;
  bookmarksFoldersDefault?: BookmarksFoldersDefault;
  bookmarksShowFavicons?: boolean;
  bookmarksShowDomains?: boolean;
  bookmarksDefaultSort?: BookmarkSortMode;
  bookmarksColumns?: BookmarksColumnsMode;
  contentWidth?: ContentWidthMode;
  uiDensity?: UiDensity;
  textScale?: TextScale;
  reducedMotion?: boolean;
  sectionOrder?: SectionId[];
  launcherRows?: number;
  themeFont?: ThemeFont;
  surfaceStyle?: SurfaceStyle;
  showGreetingSubline?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BuiltInAiAgentDef {
  id: string;
  name: string;
  url: string;
  newChatUrl: string;
  promptUrlTemplate: string; // empty string if prefill via URL is not supported
  iconSrc: string;
  invertOnDark?: boolean;
}

export interface CustomAiAgentItem {
  id: string;
  ownerId: string;
  name: string;
  url: string;
  newChatUrl: string;
  promptUrlTemplate: string;
  iconUrl: string;
  order: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface AiAgentView {
  id: string;
  name: string;
  url: string;
  newChatUrl: string;
  promptUrlTemplate: string;
  supportsPrefill: boolean;
  iconSrc: string;
  invertOnDark?: boolean;
  isBuiltIn: boolean;
  customRecord?: CustomAiAgentItem;
}

export interface RecentPromptItem {
  id: string;
  ownerId: string;
  agentId: string;
  agentName: string;
  prompt: string;
  createdAt: number;
  updatedAt: number;
}

export interface NoteItem {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface BookmarkItem {
  id: string;
  ownerId: string;
  title: string;
  url: string;
  normalizedUrl: string;
  folderId: string; // "" for root / unfiled
  faviconUrl: string;
  order: number;
  source: BookmarkSource;
  chromeId: string;
  base: BookmarkBaseSnapshot | null;
  userModified: boolean;
  dismissed: boolean; // tombstone when user deletes a Chrome-sourced item
  conflict: BookmarkBaseSnapshot | null; // newer Chrome version when both edited
  removedInChrome: boolean; // kept in dashboard with notice when deleted in Chrome
  lastSyncedAt: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null; // soft-delete tombstone for cross-device sync
}

export interface FolderItem {
  id: string;
  ownerId: string;
  name: string;
  parentId: string; // "" for top-level
  order: number;
  source: BookmarkSource;
  chromeId: string;
  base: FolderBaseSnapshot | null;
  userModified: boolean;
  dismissed: boolean;
  removedInChrome: boolean;
  lastSyncedAt: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface CustomAppItem {
  id: string;
  ownerId: string;
  title: string;
  url: string;
  iconUrl: string;
  order: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface GoogleAppDef {
  id: string;
  title: string;
  url: string;
  iconSrc: string;
}

export interface ChromeSnapshotItem {
  chromeId: string;
  title: string;
  url: string;
  folderPath: string[]; // e.g. ["Work", "Docs"]
  dateAdded?: number;
  index?: number;
}

export interface ChromeSnapshotPayload {
  capturedAt: number;
  browserLabel?: string;
  folderCount?: number;
  items: ChromeSnapshotItem[];
}

export interface ChromeSyncAddItem {
  chromeId: string;
  title: string;
  url: string;
  normalizedUrl: string;
  folderPath: string[];
  folderPathStr: string;
}

export interface ChromeSyncAutoUpdateItem {
  bookmark: BookmarkItem;
  incoming: BookmarkBaseSnapshot;
  incomingChromeId: string;
  normalizedUrl: string;
  folderPath: string[];
}

export interface ChromeSyncConflictItem {
  bookmark: BookmarkItem;
  currentFolderPath: string;
  incoming: BookmarkBaseSnapshot;
  incomingChromeId: string;
  normalizedUrl: string;
  folderPath: string[];
}

export interface ChromeSyncPreview {
  toAdd: ChromeSyncAddItem[];
  toAutoUpdate: ChromeSyncAutoUpdateItem[];
  conflicts: ChromeSyncConflictItem[];
  removedInChrome: BookmarkItem[];
  restoredInChrome: BookmarkItem[];
  dismissedSkipped: number;
  localUntouched: number;
  duplicateInSnapshot: number;
  unchangedCount: number;
  summary: {
    newCount: number;
    updatedCount: number;
    removedCount: number;
    conflictCount: number;
  };
}

export type ConflictChoice = 'keep-mine' | 'take-chrome';

export interface ImportedBookmarkEntry {
  title: string;
  url: string;
  normalizedUrl: string;
  folderPath: string[];
  createdAt?: number;
}

export interface ImportPreview {
  totalFound: number;
  uniqueToAdd: ImportedBookmarkEntry[];
  duplicateCount: number;
  invalidCount: number;
  folderPaths: string[];
}

export type WeatherSource = 'geolocation' | 'manual' | 'fallback-chennai';

export type WeatherCondition =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'storm';

export interface WeatherForecastDay {
  date: string;
  dayLabel: string;
  tempMax: number;
  tempMin: number;
  condition: WeatherCondition;
}

export interface WeatherData {
  city: string;
  region?: string;
  lat: number;
  lon: number;
  temp: number;
  tempMax: number;
  tempMin: number;
  humidity: number;
  windSpeed: number;
  condition: WeatherCondition;
  description: string;
  source: WeatherSource;
  updatedAt: number;
  forecast: WeatherForecastDay[];
}

export interface GeocodingResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}
