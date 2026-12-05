import type { ImportedBookmarkEntry, WeatherData } from '../types';
import { ensureHttpUrl, normalizeUrl } from '../utils/urlAndBookmarks';

const STORAGE_KEY = 'browser_dashboard_v1';
const STORAGE_VERSION = 1;

export interface LocalStoreState {
  version: number;
  cachedWeather: WeatherData | null;
  collapsedFolderIds: string[];
  bookmarkSort: 'custom' | 'recent' | 'alpha';
  lastLauncherPage: number;
  geoPromptDismissed: boolean;
  legacyDismissed: boolean;
}

const DEFAULT_STATE: LocalStoreState = {
  version: STORAGE_VERSION,
  cachedWeather: null,
  collapsedFolderIds: [],
  bookmarkSort: 'custom',
  lastLauncherPage: 0,
  geoPromptDismissed: false,
  legacyDismissed: false,
};

export function readLocalStore(): LocalStoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== STORAGE_VERSION) {
      return { ...DEFAULT_STATE };
    }
    return {
      ...DEFAULT_STATE,
      ...parsed,
      collapsedFolderIds: Array.isArray(parsed.collapsedFolderIds)
        ? parsed.collapsedFolderIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function patchLocalStore(patch: Partial<Omit<LocalStoreState, 'version'>>): void {
  try {
    const current = readLocalStore();
    const next: LocalStoreState = { ...current, ...patch, version: STORAGE_VERSION };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota or private browsing storage errors
  }
}

const LEGACY_BOOKMARK_KEYS = [
  'homepage_bookmarks',
  'homepage_bookmarks_v1',
  'dashboard_bookmarks',
  'bookmarks',
];

interface RawLegacyBookmark {
  title?: unknown;
  name?: unknown;
  url?: unknown;
  category?: unknown;
  folder?: unknown;
  createdAt?: unknown;
}

/**
 * Inspects legacy localStorage keys from the previous version of Browser Dashboard
 * for the one-time "Import from old version" option.
 */
export function detectLegacyLocalStorageBookmarks(): ImportedBookmarkEntry[] {
  const results: ImportedBookmarkEntry[] = [];
  const seen = new Set<string>();

  for (const key of LEGACY_BOOKMARK_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) continue;

      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as RawLegacyBookmark;
        const rawUrl = typeof rec.url === 'string' ? rec.url.trim() : '';
        const safeUrl = ensureHttpUrl(rawUrl);
        if (!safeUrl) continue;

        const normalizedUrl = normalizeUrl(safeUrl);
        if (!normalizedUrl || seen.has(normalizedUrl)) continue;
        seen.add(normalizedUrl);

        const rawTitle =
          typeof rec.title === 'string' && rec.title.trim()
            ? rec.title.trim()
            : typeof rec.name === 'string' && rec.name.trim()
              ? rec.name.trim()
              : safeUrl;

        const folderPath: string[] = [];
        if (typeof rec.category === 'string' && rec.category.trim() && rec.category.trim().toLowerCase() !== 'general') {
          folderPath.push(rec.category.trim().slice(0, 150));
        }
        if (typeof rec.folder === 'string' && rec.folder.trim()) {
          for (const part of rec.folder.split('/').map((s) => s.trim()).filter(Boolean)) {
            folderPath.push(part.slice(0, 150));
          }
        }

        results.push({
          title: rawTitle.slice(0, 300),
          url: safeUrl.slice(0, 2048),
          normalizedUrl: normalizedUrl.slice(0, 2048),
          folderPath,
          createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : undefined,
        });
      }
    } catch {
      // Ignore malformed legacy entries
    }
  }

  return results;
}
