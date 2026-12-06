import { detectDirectNavigationUrl } from './webSearch';

export const LOCAL_SEARCH_HISTORY_KEY = 'bd.searchHistory.v1';
export const LOCAL_SEARCH_PREFS_KEY = 'bd.searchPrefs.v1';
export const MAX_LOCAL_SEARCH_HISTORY = 100;
export const MAX_SEARCH_HISTORY_TEXT_LEN = 200;

export const MAX_EMPTY_RECENT_ROWS = 8;
export const MAX_TYPED_RECENT_ROWS = 4;
export const MAX_TYPED_SUGGESTION_ROWS = 6;
export const MAX_TYPED_PAGE_ROWS = 4;
export const MAX_TOTAL_DROPDOWN_ROWS = 10;

export const SEARCH_PREFS_EVENT = 'bd:search-prefs-changed';
export const SEARCH_HISTORY_EVENT = 'bd:search-history-changed';

export interface LocalSearchHistoryItem {
  text: string;
  engine: string;
  lastUsed: number;
  count: number;
}

export interface LocalSearchPrefs {
  liveSuggestions: boolean;
  rememberSearches: boolean;
  includeChromeHistory: boolean;
  includeChromePages: boolean;
}

export const DEFAULT_LOCAL_SEARCH_PREFS: LocalSearchPrefs = {
  liveSuggestions: true,
  rememberSearches: true,
  includeChromeHistory: true,
  includeChromePages: false,
};

export interface ChromeHistoryQueryItem {
  text: string;
  lastVisitTime: number;
  count: number;
  engine: string;
}

export interface ChromeHistoryPageItem {
  title: string;
  url: string;
  lastVisitTime: number;
}

export type DropdownRowGroup = 'recent' | 'suggestions' | 'pages';

export interface SearchDropdownRow {
  id: string;
  kind: 'app-history' | 'chrome-history' | 'suggestion' | 'chrome-page';
  group: DropdownRowGroup;
  text: string;
  url?: string;
  engine?: string;
  removable: boolean;
}

export interface HighlightSegment {
  text: string;
  bold: boolean;
}

export function normalizeSearchQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Extracts a search query and engine id from a known search engine history URL.
 * Strictly ignores non-http(s) URLs (chrome://, file:, javascript:, data:, etc.).
 */
export function extractSearchQueryFromUrl(
  rawUrl: string,
): { text: string; engine: string } | null {
  if (!isSafeHttpUrl(rawUrl)) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();
  let engine: string | null = null;
  let rawQuery: string | null = null;

  if (/(^|\.)google\.[a-z.]{2,}$/.test(host) && pathname === '/search') {
    engine = 'google';
    rawQuery = parsed.searchParams.get('q');
  } else if (/(^|\.)bing\.com$/.test(host) && pathname.startsWith('/search')) {
    engine = 'bing';
    rawQuery = parsed.searchParams.get('q');
  } else if (host === 'duckduckgo.com' || host.endsWith('.duckduckgo.com')) {
    engine = 'duckduckgo';
    rawQuery = parsed.searchParams.get('q');
  } else if (host === 'search.brave.com') {
    engine = 'brave';
    rawQuery = parsed.searchParams.get('q');
  } else if (host === 'search.yahoo.com' || host.endsWith('.search.yahoo.com')) {
    engine = 'yahoo';
    rawQuery = parsed.searchParams.get('p');
  } else if (host === 'ecosia.org' || host === 'www.ecosia.org') {
    engine = 'ecosia';
    rawQuery = parsed.searchParams.get('q');
  } else if (host === 'startpage.com' || host === 'www.startpage.com') {
    engine = 'startpage';
    rawQuery = parsed.searchParams.get('query') ?? parsed.searchParams.get('q');
  }

  if (!engine || !rawQuery) return null;
  const cleaned = rawQuery.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > MAX_SEARCH_HISTORY_TEXT_LEN) return null;
  return { text: cleaned, engine };
}

function getStorage(
  custom?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (custom !== undefined) return custom;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function dispatchWindowEvent(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(name));
  } catch {
    // ignore
  }
}

export function readLocalSearchHistory(
  customStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): LocalSearchHistoryItem[] {
  const store = getStorage(customStorage);
  if (!store) return [];
  try {
    const raw = store.getItem(LOCAL_SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return [];
    const obj = parsed as Record<string, unknown>;
    if (obj.v !== 1 || !Array.isArray(obj.items)) return [];

    const seen = new Set<string>();
    const out: LocalSearchHistoryItem[] = [];
    for (const entry of obj.items) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      if (typeof e.text !== 'string') continue;
      const text = e.text.replace(/\s+/g, ' ').trim().slice(0, MAX_SEARCH_HISTORY_TEXT_LEN);
      if (!text) continue;
      const norm = normalizeSearchQuery(text);
      if (seen.has(norm)) continue;
      seen.add(norm);
      const engine =
        typeof e.engine === 'string' && e.engine.trim()
          ? e.engine.trim().slice(0, 64)
          : 'google';
      const lastUsed =
        typeof e.lastUsed === 'number' && Number.isFinite(e.lastUsed) && e.lastUsed >= 0
          ? e.lastUsed
          : 0;
      const count =
        typeof e.count === 'number' && Number.isFinite(e.count) && e.count >= 1
          ? Math.floor(e.count)
          : 1;
      out.push({ text, engine, lastUsed, count });
      if (out.length >= MAX_LOCAL_SEARCH_HISTORY) break;
    }
    return out.sort((a, b) => b.lastUsed - a.lastUsed);
  } catch {
    return [];
  }
}

function writeLocalSearchHistory(
  items: LocalSearchHistoryItem[],
  customStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): void {
  const store = getStorage(customStorage);
  if (!store) return;
  try {
    const capped = items.slice(0, MAX_LOCAL_SEARCH_HISTORY);
    store.setItem(LOCAL_SEARCH_HISTORY_KEY, JSON.stringify({ v: 1, items: capped }));
    if (customStorage === undefined) dispatchWindowEvent(SEARCH_HISTORY_EVENT);
  } catch {
    // ignore quota / private browsing errors
  }
}

export function recordLocalSearch(
  rawText: string,
  engine: string,
  customStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
  now = Date.now(),
): LocalSearchHistoryItem[] {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > MAX_SEARCH_HISTORY_TEXT_LEN) {
    return readLocalSearchHistory(customStorage);
  }
  // Never store direct URL navigations in search history
  if (detectDirectNavigationUrl(cleaned) !== null) {
    return readLocalSearchHistory(customStorage);
  }

  const norm = normalizeSearchQuery(cleaned);
  const cleanEngine = (engine.trim() || 'google').slice(0, 64);
  const existing = readLocalSearchHistory(customStorage);
  const match = existing.find((item) => normalizeSearchQuery(item.text) === norm);
  const rest = existing.filter((item) => normalizeSearchQuery(item.text) !== norm);

  const nextEntry: LocalSearchHistoryItem = {
    text: cleaned,
    engine: cleanEngine,
    lastUsed: now,
    count: match ? match.count + 1 : 1,
  };

  const next = [nextEntry, ...rest].slice(0, MAX_LOCAL_SEARCH_HISTORY);
  writeLocalSearchHistory(next, customStorage);
  return next;
}

export function removeLocalSearch(
  rawText: string,
  customStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): LocalSearchHistoryItem[] {
  const norm = normalizeSearchQuery(rawText);
  const existing = readLocalSearchHistory(customStorage);
  const next = existing.filter((item) => normalizeSearchQuery(item.text) !== norm);
  writeLocalSearchHistory(next, customStorage);
  return next;
}

export function clearLocalSearchHistory(
  customStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): void {
  const store = getStorage(customStorage);
  if (!store) return;
  try {
    store.removeItem(LOCAL_SEARCH_HISTORY_KEY);
    if (customStorage === undefined) dispatchWindowEvent(SEARCH_HISTORY_EVENT);
  } catch {
    // ignore
  }
}

export function readLocalSearchPrefs(
  customStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): LocalSearchPrefs {
  const store = getStorage(customStorage);
  if (!store) return { ...DEFAULT_LOCAL_SEARCH_PREFS };
  try {
    const raw = store.getItem(LOCAL_SEARCH_PREFS_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_SEARCH_PREFS };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_LOCAL_SEARCH_PREFS };
    const obj = parsed as Record<string, unknown>;
    if (obj.v !== 1) return { ...DEFAULT_LOCAL_SEARCH_PREFS };
    return {
      liveSuggestions:
        typeof obj.liveSuggestions === 'boolean'
          ? obj.liveSuggestions
          : DEFAULT_LOCAL_SEARCH_PREFS.liveSuggestions,
      rememberSearches:
        typeof obj.rememberSearches === 'boolean'
          ? obj.rememberSearches
          : DEFAULT_LOCAL_SEARCH_PREFS.rememberSearches,
      includeChromeHistory:
        typeof obj.includeChromeHistory === 'boolean'
          ? obj.includeChromeHistory
          : DEFAULT_LOCAL_SEARCH_PREFS.includeChromeHistory,
      includeChromePages:
        typeof obj.includeChromePages === 'boolean'
          ? obj.includeChromePages
          : DEFAULT_LOCAL_SEARCH_PREFS.includeChromePages,
    };
  } catch {
    return { ...DEFAULT_LOCAL_SEARCH_PREFS };
  }
}

export function writeLocalSearchPrefs(
  patch: Partial<LocalSearchPrefs>,
  customStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): LocalSearchPrefs {
  const prev = readLocalSearchPrefs(customStorage);
  const next: LocalSearchPrefs = {
    liveSuggestions:
      typeof patch.liveSuggestions === 'boolean' ? patch.liveSuggestions : prev.liveSuggestions,
    rememberSearches:
      typeof patch.rememberSearches === 'boolean' ? patch.rememberSearches : prev.rememberSearches,
    includeChromeHistory:
      typeof patch.includeChromeHistory === 'boolean'
        ? patch.includeChromeHistory
        : prev.includeChromeHistory,
    includeChromePages:
      typeof patch.includeChromePages === 'boolean'
        ? patch.includeChromePages
        : prev.includeChromePages,
  };
  const store = getStorage(customStorage);
  if (store) {
    try {
      store.setItem(LOCAL_SEARCH_PREFS_KEY, JSON.stringify({ v: 1, ...next }));
      if (customStorage === undefined) dispatchWindowEvent(SEARCH_PREFS_EVENT);
    } catch {
      // ignore
    }
  }
  return next;
}

interface MergedHistoryCandidate {
  text: string;
  norm: string;
  source: 'app-history' | 'chrome-history';
  lastUsed: number;
  count: number;
  engine: string;
}

/**
 * Merges app local search history + Chrome extension history queries +
 * live engine suggestions (+ optional Chrome visited pages) with strict
 * case-insensitive deduplication, ranking, and row limits:
 * - Empty query: up to 8 recent searches (newest first).
 * - Non-empty query: up to 4 matching recent searches (prefix > contains,
 *   then recency & count), up to 6 live suggestions, optional up to 4 pages,
 *   total at most 10 rows.
 */
export function buildSearchDropdownRows(params: {
  query: string;
  appHistory: readonly LocalSearchHistoryItem[];
  chromeQueries: readonly ChromeHistoryQueryItem[];
  chromePages?: readonly ChromeHistoryPageItem[];
  suggestions: readonly string[];
  includeChromePages?: boolean;
}): { rows: SearchDropdownRow[]; showGroupHeadings: boolean } {
  const normQuery = normalizeSearchQuery(params.query);

  // Merge app history + Chrome queries (deduped by normalized text)
  const mergedMap = new Map<string, MergedHistoryCandidate>();
  for (const item of params.appHistory) {
    const norm = normalizeSearchQuery(item.text);
    if (!norm) continue;
    mergedMap.set(norm, {
      text: item.text,
      norm,
      source: 'app-history',
      lastUsed: item.lastUsed,
      count: item.count,
      engine: item.engine,
    });
  }
  for (const item of params.chromeQueries) {
    const norm = normalizeSearchQuery(item.text);
    if (!norm) continue;
    const prev = mergedMap.get(norm);
    if (prev) {
      // Keep app-history source so user can still remove their own saved copy,
      // while reflecting the newest visit timestamp and combined count.
      prev.lastUsed = Math.max(prev.lastUsed, item.lastVisitTime);
      prev.count += Math.max(1, item.count);
    } else {
      mergedMap.set(norm, {
        text: item.text,
        norm,
        source: 'chrome-history',
        lastUsed: item.lastVisitTime,
        count: Math.max(1, item.count),
        engine: item.engine,
      });
    }
  }

  const allHistory = Array.from(mergedMap.values());

  if (!normQuery) {
    const recent = allHistory
      .sort((a, b) => b.lastUsed - a.lastUsed || b.count - a.count)
      .slice(0, MAX_EMPTY_RECENT_ROWS)
      .map<SearchDropdownRow>((item) => ({
        id: `${item.source}:${item.norm}`,
        kind: item.source,
        group: 'recent',
        text: item.text,
        engine: item.engine,
        removable: item.source === 'app-history',
      }));
    return { rows: recent, showGroupHeadings: false };
  }

  // Filter and rank history matches: prefix (0) > contains (1), then count + recency
  const nowMs = Date.now();
  const ONE_DAY_MS = 86_400_000;
  const matchingHistory = allHistory
    .filter((item) => item.norm.includes(normQuery))
    .sort((a, b) => {
      const aPrefix = a.norm.startsWith(normQuery) ? 0 : 1;
      const bPrefix = b.norm.startsWith(normQuery) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      if (a.lastUsed !== b.lastUsed) {
        // Combine recency (primary) with a frequency boost when visits are close
        const aDays = Math.max(0, (nowMs - a.lastUsed) / ONE_DAY_MS);
        const bDays = Math.max(0, (nowMs - b.lastUsed) / ONE_DAY_MS);
        const aScore = Math.log2(a.count + 1) * 2 - aDays * 0.25;
        const bScore = Math.log2(b.count + 1) * 2 - bDays * 0.25;
        if (Math.abs(bScore - aScore) > 0.001) return bScore - aScore;
        return b.lastUsed - a.lastUsed;
      }
      return b.count - a.count;
    })
    .slice(0, MAX_TYPED_RECENT_ROWS);

  const usedNorms = new Set<string>();
  const rows: SearchDropdownRow[] = [];

  for (const item of matchingHistory) {
    usedNorms.add(item.norm);
    rows.push({
      id: `${item.source}:${item.norm}`,
      kind: item.source,
      group: 'recent',
      text: item.text,
      engine: item.engine,
      removable: item.source === 'app-history',
    });
  }

  // Up to 6 live suggestions (deduplicated case-insensitively)
  let addedSuggestions = 0;
  for (const rawSug of params.suggestions) {
    if (addedSuggestions >= MAX_TYPED_SUGGESTION_ROWS) break;
    if (rows.length >= MAX_TOTAL_DROPDOWN_ROWS) break;
    const text = rawSug.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const norm = normalizeSearchQuery(text);
    if (usedNorms.has(norm)) continue;
    usedNorms.add(norm);
    addedSuggestions += 1;
    rows.push({
      id: `suggestion:${norm}`,
      kind: 'suggestion',
      group: 'suggestions',
      text,
      removable: false,
    });
  }

  // Optional Chrome visited pages (only when enabled, capped at 4 and total 10)
  if (params.includeChromePages && params.chromePages && params.chromePages.length > 0) {
    const seenUrls = new Set<string>();
    let addedPages = 0;
    for (const page of params.chromePages) {
      if (addedPages >= MAX_TYPED_PAGE_ROWS) break;
      if (rows.length >= MAX_TOTAL_DROPDOWN_ROWS) break;
      if (!isSafeHttpUrl(page.url)) continue;
      const urlKey = page.url.trim().toLowerCase();
      if (seenUrls.has(urlKey)) continue;
      seenUrls.add(urlKey);
      addedPages += 1;
      rows.push({
        id: `chrome-page:${urlKey}`,
        kind: 'chrome-page',
        group: 'pages',
        text: page.title.trim() || page.url.trim(),
        url: page.url.trim(),
        removable: false,
      });
    }
  }

  const distinctGroups = new Set(rows.map((r) => r.group));
  return {
    rows,
    showGroupHeadings: distinctGroups.size >= 2,
  };
}

/**
 * Splits a row label into Google-style highlight segments:
 * - Matching typed portion: normal weight (`bold: false`)
 * - Completed / extra portion: bold (`bold: true`)
 * - Empty query: entire string normal weight.
 */
export function splitMatchHighlight(text: string, rawQuery: string): HighlightSegment[] {
  const query = rawQuery.replace(/\s+/g, ' ').trim();
  if (!query) return [{ text, bold: false }];

  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return [{ text, bold: false }];

  const segments: HighlightSegment[] = [];
  if (idx > 0) {
    segments.push({ text: text.slice(0, idx), bold: true });
  }
  segments.push({ text: text.slice(idx, idx + query.length), bold: false });
  if (idx + query.length < text.length) {
    segments.push({ text: text.slice(idx + query.length), bold: true });
  }
  return segments;
}
