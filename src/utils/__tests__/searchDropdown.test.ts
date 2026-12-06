import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetSuggestStateForTests,
  fetchSuggestionsForEngine,
  MAX_SUGGEST_RESPONSE_BYTES,
  resolveSuggestEndpoint,
} from '../../../api/_lib/suggestResolver';
import {
  createDebouncedSuggestionController,
  SUGGEST_DEBOUNCE_MS,
} from '../../hooks/useSearchSuggestions';
import { engineSupportsLiveSuggestions } from '../../lib/suggestClient';
import { isValidExtensionMessage } from '../extensionBridge';
import {
  buildSearchDropdownRows,
  clearLocalSearchHistory,
  DEFAULT_LOCAL_SEARCH_PREFS,
  extractSearchQueryFromUrl,
  isSafeHttpUrl,
  LOCAL_SEARCH_HISTORY_KEY,
  LOCAL_SEARCH_PREFS_KEY,
  MAX_LOCAL_SEARCH_HISTORY,
  normalizeSearchQuery,
  readLocalSearchHistory,
  readLocalSearchPrefs,
  recordLocalSearch,
  removeLocalSearch,
  splitMatchHighlight,
  writeLocalSearchPrefs,
} from '../localSearchHistory';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('normalizeSearchQuery & isSafeHttpUrl', () => {
  it('collapses whitespace, trims, and lowercases queries', () => {
    expect(normalizeSearchQuery('   React   Hooks  ')).toBe('react hooks');
    expect(normalizeSearchQuery('C++\tTemplates')).toBe('c++ templates');
  });

  it('allows only http and https URLs and rejects unsafe schemes', () => {
    expect(isSafeHttpUrl('https://example.com/path?a=1')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:3000')).toBe(true);
    expect(isSafeHttpUrl('chrome://settings')).toBe(false);
    expect(isSafeHttpUrl('edge://history')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,hi')).toBe(false);
    expect(isSafeHttpUrl('about:blank')).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
  });
});

describe('extractSearchQueryFromUrl (all 7 engines)', () => {
  it('parses Google, Bing, DuckDuckGo, Brave, Yahoo, Ecosia, and Startpage', () => {
    expect(extractSearchQueryFromUrl('https://www.google.com/search?q=vite+react&oq=vite')).toEqual({
      text: 'vite react',
      engine: 'google',
    });
    expect(extractSearchQueryFromUrl('https://www.google.co.uk/search?q=c%2B%2B+guide')).toEqual({
      text: 'c++ guide',
      engine: 'google',
    });
    expect(extractSearchQueryFromUrl('https://www.bing.com/search?q=typescript+5')).toEqual({
      text: 'typescript 5',
      engine: 'bing',
    });
    expect(extractSearchQueryFromUrl('https://duckduckgo.com/?q=tailwind+css&ia=web')).toEqual({
      text: 'tailwind css',
      engine: 'duckduckgo',
    });
    expect(extractSearchQueryFromUrl('https://search.brave.com/search?q=brave+autocomplete')).toEqual({
      text: 'brave autocomplete',
      engine: 'brave',
    });
    expect(extractSearchQueryFromUrl('https://search.yahoo.com/search?p=weather+tokyo')).toEqual({
      text: 'weather tokyo',
      engine: 'yahoo',
    });
    expect(extractSearchQueryFromUrl('https://www.ecosia.org/search?q=reforestation')).toEqual({
      text: 'reforestation',
      engine: 'ecosia',
    });
    expect(extractSearchQueryFromUrl('https://www.startpage.com/do/search?query=privacy+tips')).toEqual({
      text: 'privacy tips',
      engine: 'startpage',
    });
    expect(extractSearchQueryFromUrl('https://startpage.com/sp/search?q=fallback+param')).toEqual({
      text: 'fallback param',
      engine: 'startpage',
    });
  });

  it('returns null for non-search pages and unsafe schemes', () => {
    expect(extractSearchQueryFromUrl('https://example.com/search?q=nope')).toBeNull();
    expect(extractSearchQueryFromUrl('https://www.google.com/maps?q=cafe')).toBeNull();
    expect(extractSearchQueryFromUrl('chrome://history/?q=secret')).toBeNull();
    expect(extractSearchQueryFromUrl('javascript:alert(1)')).toBeNull();
    expect(extractSearchQueryFromUrl('file:///Users/me/search.html?q=a')).toBeNull();
    expect(extractSearchQueryFromUrl('data:text/plain,hello')).toBeNull();
  });
});

describe('localSearchHistory storage operations', () => {
  it('records, deduplicates case-insensitively, increments count, removes, and clears', () => {
    const store = createMemoryStorage();
    recordLocalSearch('TypeScript tips', 'google', store, 1000);
    recordLocalSearch('  typescript   TIPS ', 'bing', store, 2000);
    recordLocalSearch('React query', 'google', store, 3000);

    const items = readLocalSearchHistory(store);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ text: 'React query', engine: 'google', lastUsed: 3000, count: 1 });
    expect(items[1]).toEqual({ text: 'typescript TIPS', engine: 'bing', lastUsed: 2000, count: 2 });

    removeLocalSearch('REACT QUERY', store);
    expect(readLocalSearchHistory(store)).toHaveLength(1);

    // Sign-out clears local search history
    clearLocalSearchHistory(store);
    expect(readLocalSearchHistory(store)).toEqual([]);
    expect(store.getItem(LOCAL_SEARCH_HISTORY_KEY)).toBeNull();
  });

  it('skips empty strings, overlong strings, and direct URLs', () => {
    const store = createMemoryStorage();
    recordLocalSearch('   ', 'google', store, 1);
    recordLocalSearch('a'.repeat(201), 'google', store, 2);
    recordLocalSearch('https://example.com', 'google', store, 3);
    recordLocalSearch('github.com/org/repo', 'google', store, 4);
    expect(readLocalSearchHistory(store)).toEqual([]);
  });

  it('caps stored entries at 100 keeping newest', () => {
    const store = createMemoryStorage();
    for (let i = 0; i < MAX_LOCAL_SEARCH_HISTORY + 15; i += 1) {
      recordLocalSearch(`query ${i}`, 'google', store, 1000 + i);
    }
    const items = readLocalSearchHistory(store);
    expect(items).toHaveLength(MAX_LOCAL_SEARCH_HISTORY);
    expect(items[0].text).toBe(`query ${MAX_LOCAL_SEARCH_HISTORY + 14}`);
    expect(items[MAX_LOCAL_SEARCH_HISTORY - 1].text).toBe('query 15');
  });

  it('falls back to [] on corrupted or wrong-version storage data', () => {
    const store = createMemoryStorage();
    store.setItem(LOCAL_SEARCH_HISTORY_KEY, '{not-json');
    expect(readLocalSearchHistory(store)).toEqual([]);
    store.setItem(LOCAL_SEARCH_HISTORY_KEY, JSON.stringify({ v: 99, items: [] }));
    expect(readLocalSearchHistory(store)).toEqual([]);
  });

  it('reads defaults and updates device-local search prefs', () => {
    const store = createMemoryStorage();
    expect(readLocalSearchPrefs(store)).toEqual(DEFAULT_LOCAL_SEARCH_PREFS);

    const updated = writeLocalSearchPrefs(
      { liveSuggestions: false, includeChromePages: true },
      store,
    );
    expect(updated).toEqual({
      liveSuggestions: false,
      rememberSearches: true,
      includeChromeHistory: true,
      includeChromePages: true,
    });
    expect(readLocalSearchPrefs(store)).toEqual(updated);

    store.setItem(LOCAL_SEARCH_PREFS_KEY, 'corrupt');
    expect(readLocalSearchPrefs(store)).toEqual(DEFAULT_LOCAL_SEARCH_PREFS);
  });
});

describe('buildSearchDropdownRows & splitMatchHighlight', () => {
  it('shows up to 8 merged recent searches (newest first) when query is empty', () => {
    const appHistory = Array.from({ length: 6 }, (_, i) => ({
      text: `app ${i}`,
      engine: 'google',
      lastUsed: 1000 + i * 10,
      count: 1,
    }));
    const chromeQueries = [
      { text: 'APP 5', engine: 'google', lastVisitTime: 5000, count: 3 }, // dup of app 5 -> keeps app-history removable
      ...Array.from({ length: 5 }, (_, i) => ({
        text: `chrome ${i}`,
        engine: 'google',
        lastVisitTime: 2000 + i * 10,
        count: 1,
      })),
    ];

    const { rows, showGroupHeadings } = buildSearchDropdownRows({
      query: '',
      appHistory,
      chromeQueries,
      suggestions: ['ignored when empty'],
    });

    expect(rows).toHaveLength(8);
    expect(showGroupHeadings).toBe(false);
    expect(rows[0].text).toBe('app 5');
    expect(rows[0].kind).toBe('app-history');
    expect(rows[0].removable).toBe(true);
    expect(rows[1].kind).toBe('chrome-history');
    expect(rows[1].removable).toBe(false);
  });

  it('ranks prefix matches before contains matches and enforces typed row limits', () => {
    const now = Date.now();
    const appHistory = [
      { text: 'best react tutorials', engine: 'google', lastUsed: now, count: 10 },
      { text: 'react router', engine: 'google', lastUsed: now - 1000, count: 1 },
      { text: 'react query', engine: 'google', lastUsed: now - 2000, count: 5 },
      { text: 'react testing', engine: 'google', lastUsed: now - 3000, count: 1 },
      { text: 'react compiler', engine: 'google', lastUsed: now - 4000, count: 1 },
    ];
    const suggestions = [
      'REACT ROUTER', // dup of history -> skipped
      'react 19',
      'react docs',
      'react hooks',
      'react native',
      'react vite',
      'react tailwind',
      'react extra 7th',
    ];
    const chromePages = [
      { title: 'React Docs', url: 'https://react.dev', lastVisitTime: now },
      { title: 'Unsafe', url: 'chrome://extensions', lastVisitTime: now },
    ];

    const { rows, showGroupHeadings } = buildSearchDropdownRows({
      query: 'react',
      appHistory,
      chromeQueries: [],
      suggestions,
      chromePages,
      includeChromePages: true,
    });

    const recentRows = rows.filter((r) => r.group === 'recent');
    const sugRows = rows.filter((r) => r.group === 'suggestions');
    const pageRows = rows.filter((r) => r.group === 'pages');

    expect(recentRows).toHaveLength(4);
    expect(recentRows.every((r) => r.text.startsWith('react'))).toBe(true);
    expect(recentRows[0].text).toBe('react query'); // higher count boosts close recency
    expect(sugRows).toHaveLength(6);
    expect(sugRows.some((r) => r.text.toLowerCase() === 'react router')).toBe(false);
    // 4 recent + 6 suggestions already hits total cap of 10
    expect(pageRows).toHaveLength(0);
    expect(rows).toHaveLength(10);
    expect(showGroupHeadings).toBe(true);
  });

  it('includes up to 4 safe Chrome pages when room remains and skips unsafe URLs', () => {
    const chromePages = [
      { title: 'Bad', url: 'javascript:void(0)', lastVisitTime: 5 },
      { title: 'One', url: 'https://one.example', lastVisitTime: 4 },
      { title: 'Two', url: 'https://two.example', lastVisitTime: 3 },
      { title: 'Three', url: 'https://three.example', lastVisitTime: 2 },
      { title: 'Four', url: 'https://four.example', lastVisitTime: 1 },
      { title: 'Five', url: 'https://five.example', lastVisitTime: 0 },
    ];
    const { rows, showGroupHeadings } = buildSearchDropdownRows({
      query: 'ex',
      appHistory: [],
      chromeQueries: [],
      suggestions: ['example'],
      chromePages,
      includeChromePages: true,
    });
    const pages = rows.filter((r) => r.group === 'pages');
    expect(pages).toHaveLength(4);
    expect(pages.map((p) => p.url)).not.toContain('javascript:void(0)');
    expect(showGroupHeadings).toBe(true);
  });

  it('splits typed match as normal weight and completion as bold', () => {
    expect(splitMatchHighlight('weather tokyo', 'wea')).toEqual([
      { text: 'wea', bold: false },
      { text: 'ther tokyo', bold: true },
    ]);
    expect(splitMatchHighlight('best react docs', 'react')).toEqual([
      { text: 'best ', bold: true },
      { text: 'react', bold: false },
      { text: ' docs', bold: true },
    ]);
    expect(splitMatchHighlight('weather', '')).toEqual([{ text: 'weather', bold: false }]);
  });
});

describe('suggestResolver & debounced controller', () => {
  beforeEach(() => {
    __resetSuggestStateForTests();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves only allowlisted engines and rejects unsupported/custom engines', () => {
    expect(resolveSuggestEndpoint('google', 'cat')?.url).toContain(
      'https://suggestqueries.google.com/complete/search',
    );
    expect(resolveSuggestEndpoint('duckduckgo', 'cat')?.url).toContain(
      'https://duckduckgo.com/ac/?type=list&q=cat',
    );
    expect(resolveSuggestEndpoint('bing', 'cat')?.url).toContain(
      'https://api.bing.com/osjson.aspx?query=cat',
    );
    expect(resolveSuggestEndpoint('brave', 'cat')?.url).toContain(
      'https://search.brave.com/api/suggest?q=cat',
    );
    expect(resolveSuggestEndpoint('yahoo', 'cat')).toBeNull();
    expect(resolveSuggestEndpoint('ecosia', 'cat')).toBeNull();
    expect(resolveSuggestEndpoint('startpage', 'cat')).toBeNull();
    expect(resolveSuggestEndpoint('custom-123', 'cat')).toBeNull();

    expect(engineSupportsLiveSuggestions('google')).toBe(true);
    expect(engineSupportsLiveSuggestions('brave')).toBe(true);
    expect(engineSupportsLiveSuggestions('yahoo')).toBe(false);
    expect(engineSupportsLiveSuggestions('custom')).toBe(false);
  });

  it('returns [] with no upstream fetch for unsupported engines, and strips HTML / caps at 10', async () => {
    const mockFetch = vi.fn();
    const unsupported = await fetchSuggestionsForEngine('hello', 'yahoo', 'u1', mockFetch);
    expect(unsupported).toEqual({ status: 200, items: [], cacheControl: 'private, max-age=60' });
    expect(mockFetch).not.toHaveBeenCalled();

    const list = Array.from({ length: 12 }, (_, i) => `<b>item ${i}</b>`);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify(['it', list]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const res = await fetchSuggestionsForEngine('it', 'duckduckgo', 'u1', mockFetch);
    expect(res.status).toBe(200);
    expect(res.items).toHaveLength(10);
    expect(res.items[0]).toBe('item 0');
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('https://duckduckgo.com/ac/'),
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    );
  });

  it('rejects oversized (>64KB) upstream responses and degrades silently on failure', async () => {
    const oversized = JSON.stringify(['a', ['x'.repeat(MAX_SUGGEST_RESPONSE_BYTES + 100)]]);
    const bigFetch = vi.fn().mockResolvedValueOnce(new Response(oversized, { status: 200 }));
    const bigRes = await fetchSuggestionsForEngine('a', 'bing', 'u2', bigFetch);
    expect(bigRes).toEqual({ status: 200, items: [], cacheControl: 'no-store' });

    const failingFetch = vi.fn().mockRejectedValueOnce(new Error('network down'));
    const failRes = await fetchSuggestionsForEngine('b', 'brave', 'u2', failingFetch);
    expect(failRes).toEqual({ status: 200, items: [], cacheControl: 'no-store' });
  });

  it('debounces 150ms, switches engine, and aborts stale in-flight requests', async () => {
    expect(SUGGEST_DEBOUNCE_MS).toBe(150);
    const signals: AbortSignal[] = [];
    const engines: Array<string | undefined> = [];
    let resolveFirst!: (v: string[]) => void;

    const fetcher = vi.fn((_q: string, signal: AbortSignal, engineId?: string) => {
      signals.push(signal);
      engines.push(engineId);
      if (signals.length === 1) {
        return new Promise<string[]>((r) => {
          resolveFirst = r;
        });
      }
      return Promise.resolve(['fresh result']);
    });

    const received: string[][] = [];
    const ctrl = createDebouncedSuggestionController(fetcher, (items) => received.push(items));

    ctrl.schedule('re', true, 'google');
    vi.advanceTimersByTime(100);
    ctrl.schedule('rea', true, 'google');
    vi.advanceTimersByTime(150);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(engines[0]).toBe('google');

    // Switch engine while first request is still pending -> aborts first
    ctrl.schedule('rea', true, 'brave');
    expect(signals[0].aborted).toBe(true);
    vi.advanceTimersByTime(150);
    await vi.runAllTimersAsync();

    resolveFirst(['stale result']);
    await Promise.resolve();

    expect(engines[1]).toBe('brave');
    expect(received[received.length - 1]).toEqual(['fresh result']);
    expect(received).not.toContainEqual(['stale result']);
  });
});

describe('companion extension security & read-only guarantees', () => {
  const extDir = resolve(process.cwd(), 'extension');
  const manifest = JSON.parse(readFileSync(resolve(extDir, 'manifest.json'), 'utf8')) as {
    version: string;
    permissions: string[];
    host_permissions?: string[];
  };
  const backgroundSrc = readFileSync(resolve(extDir, 'background.js'), 'utf8');
  const contentSrc = readFileSync(resolve(extDir, 'content.js'), 'utf8');

  it('requests exact minimal permissions ["bookmarks", "storage", "history"] with no host_permissions', () => {
    expect(manifest.version).toBe('1.1');
    expect(manifest.permissions).toEqual(['bookmarks', 'storage', 'history']);
    expect(manifest.host_permissions).toBeUndefined();
  });

  it('contains ZERO chrome.history write/delete API calls in background.js and content.js', () => {
    const combined = `${backgroundSrc}\n${contentSrc}`;
    expect(combined).not.toMatch(/\bchrome\.history\.(deleteUrl|deleteAll|deleteRange|addUrl)\b/);
    expect(combined).not.toMatch(/\b(deleteUrl|deleteAll|deleteRange|addUrl)\s*\(/);
    expect(backgroundSrc).toMatch(/chrome\.history\.search\(/);
    expect(backgroundSrc).toContain('HISTORY_MAX_RESULTS = 500');
    expect(backgroundSrc).toContain('MAX_HISTORY_QUERIES = 8');
    expect(backgroundSrc).toContain('MAX_HISTORY_PAGES = 4');
  });

  it('rejects BD_SEARCH_HISTORY_RESULT messages from wrong origin or wrong source', () => {
    const win = {};
    const valid = {
      origin: 'https://homepagephy.vercel.app',
      source: win,
      data: { type: 'BD_SEARCH_HISTORY_RESULT', requestId: '1', queries: [], pages: [] },
    };
    expect(isValidExtensionMessage(valid, 'https://homepagephy.vercel.app', win)).not.toBeNull();
    expect(
      isValidExtensionMessage(
        { ...valid, origin: 'https://evil.example' },
        'https://homepagephy.vercel.app',
        win,
      ),
    ).toBeNull();
    expect(
      isValidExtensionMessage(
        { ...valid, source: {} },
        'https://homepagephy.vercel.app',
        win,
      ),
    ).toBeNull();
  });
});
