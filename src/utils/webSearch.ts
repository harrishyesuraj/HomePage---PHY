import {
  BUILT_IN_SEARCH_ENGINES,
  DEFAULT_SEARCH_ENGINE_ID,
} from '../data/searchEngines';
import type {
  CustomSearchEngine,
  SearchBarPosition,
  SearchEngineView,
  SearchOpenInMode,
} from '../types';

export const CURRENT_SETTINGS_VERSION = 2;

export interface CustomEngineValidation {
  ok: boolean;
  error?: string;
  name?: string;
  urlTemplate?: string;
}

/**
 * Validates a custom search engine URL template:
 * - Strictly `https://` only (rejects `http://`, `javascript:`, `data:`, etc.)
 * - Must include the `{query}` placeholder
 * - Must resolve to a valid URL with a real hostname
 */
export function isValidHttpsEngineTemplate(rawTemplate: string): boolean {
  const trimmed = rawTemplate.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (!/^https:\/\//i.test(trimmed)) return false;
  if (!trimmed.includes('{query}')) return false;
  try {
    const parsed = new URL(trimmed.replace(/\{query\}/g, 'test'));
    if (parsed.protocol !== 'https:') return false;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return false;
    return true;
  } catch {
    return false;
  }
}

export function validateCustomSearchEngine(input: {
  name: string;
  urlTemplate: string;
}): CustomEngineValidation {
  const name = input.name.trim();
  const urlTemplate = input.urlTemplate.trim();

  if (!name || name.length > 40) {
    return { ok: false, error: 'Engine name must be 1–40 characters.' };
  }
  if (!/^https:\/\//i.test(urlTemplate)) {
    return { ok: false, error: 'URL template must start with https:// (HTTPS only).' };
  }
  if (!urlTemplate.includes('{query}')) {
    return { ok: false, error: 'URL template must include {query}.' };
  }
  if (!isValidHttpsEngineTemplate(urlTemplate)) {
    return { ok: false, error: 'Please enter a valid https:// URL template.' };
  }

  return { ok: true, name, urlTemplate };
}

/**
 * Extracts `<form method="get" action="...">` and `<input name="...">` metadata
 * from a search URL template (defaults to `q`, detects `p` for Yahoo, etc.).
 */
export function getSearchFormSpec(urlTemplate: string): {
  formAction: string;
  queryParam: string;
} {
  const fallback = { formAction: 'https://www.google.com/search', queryParam: 'q' };
  const sentinel = '__QUERY_TOKEN__';
  try {
    const parsed = new URL(urlTemplate.replace(/\{query\}/g, sentinel));
    let queryParam = 'q';
    for (const [key, value] of parsed.searchParams.entries()) {
      if (value === sentinel || value.includes(sentinel)) {
        queryParam = key;
        break;
      }
    }
    return {
      formAction: `${parsed.origin}${parsed.pathname}`,
      queryParam,
    };
  } catch {
    return fallback;
  }
}

export function toCustomEngineView(engine: CustomSearchEngine): SearchEngineView {
  const spec = getSearchFormSpec(engine.urlTemplate);
  return {
    id: engine.id,
    name: engine.name,
    urlTemplate: engine.urlTemplate,
    formAction: spec.formAction,
    queryParam: spec.queryParam,
    iconSrc: engine.iconUrl,
    isBuiltIn: false,
  };
}

/**
 * Returns the user's active list of visible search engines (non-hidden built-ins
 * followed by custom engines). Guarantees at least Google if every engine was hidden.
 */
export function getVisibleSearchEngines(
  hiddenIds: readonly string[],
  customEngines: readonly CustomSearchEngine[],
): SearchEngineView[] {
  const hidden = new Set(hiddenIds);
  const builtIns: SearchEngineView[] = BUILT_IN_SEARCH_ENGINES.filter(
    (e) => !hidden.has(e.id),
  ).map((e) => ({
    ...e,
    isBuiltIn: true,
  }));

  const customs: SearchEngineView[] = customEngines
    .filter((c) => isValidHttpsEngineTemplate(c.urlTemplate))
    .map(toCustomEngineView);

  const combined = [...builtIns, ...customs];
  if (combined.length === 0) {
    const google = BUILT_IN_SEARCH_ENGINES[0];
    return [{ ...google, isBuiltIn: true }];
  }
  return combined;
}

/**
 * Restores the user's saved engine ID (falling back to Google or the first visible engine).
 */
export function resolveActiveSearchEngine(
  savedEngineId: string | undefined | null,
  visibleEngines: readonly SearchEngineView[],
): SearchEngineView {
  if (savedEngineId) {
    const found = visibleEngines.find((e) => e.id === savedEngineId);
    if (found) return found;
  }
  const google = visibleEngines.find((e) => e.id === DEFAULT_SEARCH_ENGINE_ID);
  return google ?? visibleEngines[0] ?? { ...BUILT_IN_SEARCH_ENGINES[0], isBuiltIn: true };
}

/**
 * Detects whether the user's input looks like a direct URL or domain.
 * - `https://example.com` / `http://example.com` -> kept as-is
 * - `github.com/foo` -> `https://github.com/foo`
 * - `localhost:3000` -> `http://localhost:3000/`
 * - Explicitly blocks `javascript:`, `data:`, `file:`, `vbscript:`, etc.
 * - Rejects empty/whitespace or text containing spaces.
 */
export function detectDirectNavigationUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (!parsed.hostname) return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }

  // Reject any explicit non-http(s) scheme (e.g. javascript:, data:, mailto:, chrome:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^localhost:\d+/i.test(trimmed)) {
    return null;
  }

  // Bare localhost or localhost:port(/path)
  if (/^localhost(:\d+)?(\/.*)?$/i.test(trimmed)) {
    try {
      return new URL(`http://${trimmed}`).toString();
    } catch {
      return null;
    }
  }

  // Bare IPv4 with optional port/path (e.g. 127.0.0.1:8080)
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(trimmed)) {
    const hostPart = trimmed.split('/')[0].split(':')[0];
    const validOctets = hostPart.split('.').every((n) => Number(n) >= 0 && Number(n) <= 255);
    if (validOctets) {
      try {
        return new URL(`http://${trimmed}`).toString();
      } catch {
        return null;
      }
    }
  }

  // Domain name with at least one dot and valid alphabetic TLD (>= 2 chars)
  if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d+)?(\/.*)?(\?.*)?(#.*)?$/.test(trimmed)) {
    const hostPort = trimmed.split(/[/?#]/)[0];
    const host = hostPort.split(':')[0];
    const tld = host.split('.').pop() ?? '';
    if (tld.length >= 2 && /^[a-zA-Z]+$/.test(tld)) {
      try {
        return new URL(`https://${trimmed}`).toString();
      } catch {
        return null;
      }
    }
  }

  return null;
}

/**
 * Builds the final destination URL for a search bar submission.
 * Returns `null` for empty or whitespace-only input.
 */
export function buildWebSearchUrl(
  rawInput: string,
  engine: Pick<SearchEngineView, 'urlTemplate'>,
): { url: string; isDirectUrl: boolean } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const direct = detectDirectNavigationUrl(trimmed);
  if (direct) {
    return { url: direct, isDirectUrl: true };
  }

  // Block explicit dangerous schemes even if they didn't match as valid direct URLs
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return null;
  }

  const encoded = encodeURIComponent(trimmed);
  const url = engine.urlTemplate.replace(/\{query\}/g, encoded);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { url: parsed.toString(), isDirectUrl: false };
  } catch {
    return null;
  }
}

/**
 * Computes whether search results open in a new tab:
 * - Ctrl/Cmd+Enter always opens in a new tab.
 * - Otherwise `searchOpenIn`: `'same-tab'` -> false, `'new-tab'` -> true, `'default'` -> global setting.
 */
export function resolveSearchOpenInNewTab(
  searchOpenIn: SearchOpenInMode,
  globalOpenLinksInNewTab: boolean,
  ctrlOrMetaPressed = false,
): boolean {
  if (ctrlOrMetaPressed) return true;
  if (searchOpenIn === 'new-tab') return true;
  if (searchOpenIn === 'same-tab') return false;
  return globalOpenLinksInNewTab;
}

export interface SettingsMigrationPatch {
  settingsVersion: number;
  showSearch?: boolean;
  searchEngineId: string;
  hiddenSearchEngineIds: string[];
  customSearchEngines: CustomSearchEngine[];
  searchOpenIn: SearchOpenInMode;
  searchBarPosition: SearchBarPosition;
}

const VALID_OPEN_IN = new Set<string>(['default', 'same-tab', 'new-tab']);
const VALID_POSITIONS = new Set<string>(['top', 'below-launcher', 'below-bookmarks', 'bottom']);
const LEGACY_PROVIDER_TO_ENGINE: Record<string, string> = {
  google: 'google',
  duckduckgo: 'duckduckgo',
  bing: 'bing',
};

/**
 * Versioned settings migration (v1 -> v2) for existing Firestore user profiles.
 * Returns a minimal patch when `settingsVersion < CURRENT_SETTINGS_VERSION`,
 * preserving all existing user values while filling in safe defaults.
 * Returns `null` when the profile is already up to date.
 */
export function buildSettingsMigrationPatch(
  rawDoc: Record<string, unknown>,
): SettingsMigrationPatch | null {
  const version = typeof rawDoc.settingsVersion === 'number' ? rawDoc.settingsVersion : 1;
  if (version >= CURRENT_SETTINGS_VERSION) return null;

  const legacyProvider =
    typeof rawDoc.searchProvider === 'string' ? rawDoc.searchProvider.toLowerCase() : 'google';
  const existingEngineId =
    typeof rawDoc.searchEngineId === 'string' && rawDoc.searchEngineId.trim()
      ? rawDoc.searchEngineId.trim().slice(0, 64)
      : LEGACY_PROVIDER_TO_ENGINE[legacyProvider] ?? DEFAULT_SEARCH_ENGINE_ID;

  const customEngines: CustomSearchEngine[] = Array.isArray(rawDoc.customSearchEngines)
    ? (rawDoc.customSearchEngines as CustomSearchEngine[]).filter(
        (c) =>
          c &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          typeof c.name === 'string' &&
          typeof c.urlTemplate === 'string' &&
          isValidHttpsEngineTemplate(c.urlTemplate),
      )
    : [];

  // If the user previously picked GitHub as their default engine, preserve it as a custom engine
  let resolvedEngineId = existingEngineId;
  if (legacyProvider === 'github' && !rawDoc.searchEngineId) {
    const hasGithub = customEngines.some((e) => e.id === 'github');
    if (!hasGithub) {
      customEngines.push({
        id: 'github',
        name: 'GitHub',
        urlTemplate: 'https://github.com/search?q={query}',
        iconUrl: '',
      });
    }
    resolvedEngineId = 'github';
  }

  const hiddenIds = Array.isArray(rawDoc.hiddenSearchEngineIds)
    ? rawDoc.hiddenSearchEngineIds.filter((x): x is string => typeof x === 'string')
    : [];

  const searchOpenIn: SearchOpenInMode = VALID_OPEN_IN.has(String(rawDoc.searchOpenIn))
    ? (rawDoc.searchOpenIn as SearchOpenInMode)
    : 'default';

  const searchBarPosition: SearchBarPosition = VALID_POSITIONS.has(String(rawDoc.searchBarPosition))
    ? (rawDoc.searchBarPosition as SearchBarPosition)
    : 'top';

  return {
    settingsVersion: CURRENT_SETTINGS_VERSION,
    // Enable the new top web search bar by default during v1 -> v2 migration
    showSearch: true,
    searchEngineId: resolvedEngineId,
    hiddenSearchEngineIds: hiddenIds,
    customSearchEngines: customEngines,
    searchOpenIn,
    searchBarPosition,
  };
}
