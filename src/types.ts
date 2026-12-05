export type AccentColor = 'indigo' | 'emerald' | 'violet' | 'rose' | 'amber' | 'sky';
export type SearchProvider = 'google' | 'duckduckgo' | 'bing' | 'github';
export type WallpaperPreset = 'midnight' | 'aurora' | 'ocean' | 'ember' | 'graphite';
export type BookmarkSortMode = 'custom' | 'recent' | 'alpha';
export type BookmarkSource = 'chrome' | 'local';
export type BookmarkSourceFilter = 'all' | 'chrome' | 'local';

export interface BookmarkBaseSnapshot {
  title: string;
  url: string;
  folderPath: string; // e.g. "Work / Docs" or "" for root
}

export interface FolderBaseSnapshot {
  name: string;
  folderPath: string;
}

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
