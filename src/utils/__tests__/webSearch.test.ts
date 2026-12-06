import { describe, expect, it } from 'vitest';
import { BUILT_IN_SEARCH_ENGINES } from '../../data/searchEngines';
import {
  buildSettingsMigrationPatch,
  buildWebSearchUrl,
  CURRENT_SETTINGS_VERSION,
  detectDirectNavigationUrl,
  getSearchFormSpec,
  getVisibleSearchEngines,
  isValidHttpsEngineTemplate,
  resolveActiveSearchEngine,
  resolveSearchOpenInNewTab,
  validateCustomSearchEngine,
} from '../webSearch';
import type { CustomSearchEngine } from '../../types';

describe('built-in search engines & URL templates', () => {
  it('provides all 7 official built-in engines with local icon files', () => {
    expect(BUILT_IN_SEARCH_ENGINES.map((e) => e.id)).toEqual([
      'google',
      'brave',
      'duckduckgo',
      'bing',
      'yahoo',
      'ecosia',
      'startpage',
    ]);
    for (const engine of BUILT_IN_SEARCH_ENGINES) {
      expect(engine.iconSrc.startsWith('/icons/')).toBe(true);
      expect(engine.urlTemplate.startsWith('https://')).toBe(true);
      expect(engine.urlTemplate).toContain('{query}');
    }
  });

  it('uses parameter "p" for Yahoo and "q" for the other 6 engines', () => {
    const yahoo = BUILT_IN_SEARCH_ENGINES.find((e) => e.id === 'yahoo')!;
    expect(yahoo.queryParam).toBe('p');
    expect(getSearchFormSpec(yahoo.urlTemplate)).toEqual({
      formAction: 'https://search.yahoo.com/search',
      queryParam: 'p',
    });

    const built = buildWebSearchUrl('hello world', yahoo);
    expect(built).toEqual({
      url: 'https://search.yahoo.com/search?p=hello%20world',
      isDirectUrl: false,
    });

    for (const engine of BUILT_IN_SEARCH_ENGINES.filter((e) => e.id !== 'yahoo')) {
      expect(engine.queryParam).toBe('q');
      const spec = getSearchFormSpec(engine.urlTemplate);
      expect(spec.queryParam).toBe('q');
    }
  });

  it('builds exact search URLs for Brave, DuckDuckGo, Bing, Ecosia, and Startpage', () => {
    const byId = Object.fromEntries(BUILT_IN_SEARCH_ENGINES.map((e) => [e.id, e]));
    expect(buildWebSearchUrl('cats', byId.google)?.url).toBe('https://www.google.com/search?q=cats');
    expect(buildWebSearchUrl('cats', byId.brave)?.url).toBe('https://search.brave.com/search?q=cats');
    expect(buildWebSearchUrl('cats', byId.duckduckgo)?.url).toBe('https://duckduckgo.com/?q=cats');
    expect(buildWebSearchUrl('cats', byId.bing)?.url).toBe('https://www.bing.com/search?q=cats');
    expect(buildWebSearchUrl('cats', byId.ecosia)?.url).toBe('https://www.ecosia.org/search?q=cats');
    expect(buildWebSearchUrl('cats', byId.startpage)?.url).toBe(
      'https://www.startpage.com/do/search?q=cats',
    );
  });
});

describe('URL-vs-search detection & query encoding', () => {
  const google = BUILT_IN_SEARCH_ENGINES[0];

  it('opens direct URLs and domains with https:// added when missing', () => {
    expect(detectDirectNavigationUrl('github.com/foo')).toBe('https://github.com/foo');
    expect(detectDirectNavigationUrl('https://vite.dev/guide/')).toBe('https://vite.dev/guide/');
    expect(detectDirectNavigationUrl('http://example.com/test')).toBe('http://example.com/test');
    expect(detectDirectNavigationUrl('localhost:3000')).toBe('http://localhost:3000/');
    expect(detectDirectNavigationUrl('localhost:3000/api/health')).toBe(
      'http://localhost:3000/api/health',
    );
    expect(detectDirectNavigationUrl('127.0.0.1:8080')).toBe('http://127.0.0.1:8080/');

    const direct = buildWebSearchUrl('  github.com/foo  ', google);
    expect(direct).toEqual({ url: 'https://github.com/foo', isDirectUrl: true });
  });

  it('rejects javascript:, data:, vbscript:, and file: schemes', () => {
    expect(detectDirectNavigationUrl('javascript:alert(1)')).toBeNull();
    expect(detectDirectNavigationUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(buildWebSearchUrl('javascript:alert(1)', google)).toBeNull();
    expect(buildWebSearchUrl('data:text/plain,hello', google)).toBeNull();
    expect(buildWebSearchUrl('file:///etc/passwd', google)).toBeNull();
  });

  it('treats plain text and multi-word queries as searches and URL-encodes special characters', () => {
    expect(detectDirectNavigationUrl('react router docs')).toBeNull();
    expect(detectDirectNavigationUrl('two words.com')).toBeNull();

    const encoded = buildWebSearchUrl('  c++ & rust? #1  ', google);
    expect(encoded).toEqual({
      url: 'https://www.google.com/search?q=c%2B%2B%20%26%20rust%3F%20%231',
      isDirectUrl: false,
    });
  });

  it('ignores empty and whitespace-only input', () => {
    expect(buildWebSearchUrl('', google)).toBeNull();
    expect(buildWebSearchUrl('     \t\n  ', google)).toBeNull();
  });
});

describe('custom search engine validation (HTTPS only + {query})', () => {
  it('accepts valid https:// templates containing {query}', () => {
    expect(isValidHttpsEngineTemplate('https://kagi.com/search?q={query}')).toBe(true);
    const res = validateCustomSearchEngine({
      name: '  Kagi  ',
      urlTemplate: '  https://kagi.com/search?q={query}  ',
    });
    expect(res).toEqual({
      ok: true,
      name: 'Kagi',
      urlTemplate: 'https://kagi.com/search?q={query}',
    });
  });

  it('rejects http://, non-http schemes, missing {query}, and blank names', () => {
    expect(isValidHttpsEngineTemplate('http://example.com/search?q={query}')).toBe(false);
    expect(isValidHttpsEngineTemplate('javascript:alert({query})')).toBe(false);
    expect(isValidHttpsEngineTemplate('data:text/html,{query}')).toBe(false);
    expect(isValidHttpsEngineTemplate('https://kagi.com/search?q=test')).toBe(false);

    expect(
      validateCustomSearchEngine({
        name: 'Insecure',
        urlTemplate: 'http://example.com/?q={query}',
      }).ok,
    ).toBe(false);
    expect(
      validateCustomSearchEngine({
        name: 'No placeholder',
        urlTemplate: 'https://example.com/?q=',
      }).ok,
    ).toBe(false);
    expect(
      validateCustomSearchEngine({
        name: '   ',
        urlTemplate: 'https://example.com/?q={query}',
      }).ok,
    ).toBe(false);
  });
});

describe('same-tab / new-tab link behavior', () => {
  it('follows global openLinksInNewTab when searchOpenIn is default', () => {
    expect(resolveSearchOpenInNewTab('default', false, false)).toBe(false);
    expect(resolveSearchOpenInNewTab('default', true, false)).toBe(true);
  });

  it('respects explicit same-tab and new-tab overrides', () => {
    expect(resolveSearchOpenInNewTab('same-tab', true, false)).toBe(false);
    expect(resolveSearchOpenInNewTab('new-tab', false, false)).toBe(true);
  });

  it('always opens in a new tab when Ctrl/Cmd+Enter is pressed', () => {
    expect(resolveSearchOpenInNewTab('default', false, true)).toBe(true);
    expect(resolveSearchOpenInNewTab('same-tab', false, true)).toBe(true);
  });
});

describe('saved engine restore & versioned settings migration', () => {
  const custom: CustomSearchEngine[] = [
    {
      id: 'eng-kagi',
      name: 'Kagi',
      urlTemplate: 'https://kagi.com/search?q={query}',
      iconUrl: 'https://kagi.com/favicon.ico',
    },
  ];

  it('restores saved built-in or custom engine and falls back safely if removed', () => {
    const visible = getVisibleSearchEngines(['bing'], custom);
    expect(visible.some((e) => e.id === 'bing')).toBe(false);
    expect(resolveActiveSearchEngine('brave', visible).id).toBe('brave');
    expect(resolveActiveSearchEngine('eng-kagi', visible).id).toBe('eng-kagi');
    expect(resolveActiveSearchEngine('bing', visible).id).toBe('google');
  });

  it('never returns an empty engine list even if all built-ins are hidden', () => {
    const allIds = BUILT_IN_SEARCH_ENGINES.map((e) => e.id);
    const visible = getVisibleSearchEngines(allIds, []);
    expect(visible).toHaveLength(1);
    expect(visible[0].id).toBe('google');
  });

  it('migrates v1 user profiles safely to v2 while preserving legacy engine preference', () => {
    const v1Duck = buildSettingsMigrationPatch({
      showSearch: false,
      searchProvider: 'duckduckgo',
      accentColor: 'sky',
    });
    expect(v1Duck).toEqual({
      settingsVersion: CURRENT_SETTINGS_VERSION,
      showSearch: true,
      searchEngineId: 'duckduckgo',
      hiddenSearchEngineIds: [],
      customSearchEngines: [],
      searchOpenIn: 'default',
      searchBarPosition: 'top',
    });

    const v1Github = buildSettingsMigrationPatch({
      showSearch: true,
      searchProvider: 'github',
    });
    expect(v1Github?.searchEngineId).toBe('github');
    expect(v1Github?.customSearchEngines).toHaveLength(1);
    expect(v1Github?.customSearchEngines[0].urlTemplate).toBe(
      'https://github.com/search?q={query}',
    );

    // Already migrated profiles return null
    expect(buildSettingsMigrationPatch({ settingsVersion: CURRENT_SETTINGS_VERSION })).toBeNull();
  });
});
