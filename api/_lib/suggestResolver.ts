/**
 * Shared server-side live search suggestions proxy.
 *
 * NOTE: Uses unofficial public autocomplete endpoints for supported engines:
 *   - google:     https://suggestqueries.google.com/complete/search?client=firefox&q=
 *   - duckduckgo: https://duckduckgo.com/ac/?type=list&q=
 *   - bing:       https://api.bing.com/osjson.aspx?query=
 *   - brave:      https://search.brave.com/api/suggest?q=
 * Engines without a supported endpoint (yahoo, ecosia, startpage, custom)
 * return an empty array `[]` with no outbound request.
 *
 * These endpoints are unofficial and may change without notice; all upstream
 * failures degrade silently to `[]`. Query text is NEVER logged and no cookies
 * are sent upstream.
 */

export const MAX_SUGGEST_QUERY_LEN = 100;
export const MIN_SUGGEST_QUERY_LEN = 1;
export const MAX_SUGGEST_RESULTS = 10;
export const MAX_SUGGEST_RESPONSE_BYTES = 64 * 1024;
const UPSTREAM_TIMEOUT_MS = 2000;
const CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

// Basic per-user sliding-window rate limit (30 requests per 10s window)
const RATE_WINDOW_MS = 10 * 1000;
const RATE_MAX_REQUESTS = 30;
const MAX_RATE_USERS = 2000;

export type SupportedSuggestEngine = 'google' | 'duckduckgo' | 'bing' | 'brave';

const ENGINE_ENDPOINTS: Readonly<Record<SupportedSuggestEngine, (encodedQuery: string) => string>> =
  {
    google: (q) => `https://suggestqueries.google.com/complete/search?client=firefox&q=${q}`,
    duckduckgo: (q) => `https://duckduckgo.com/ac/?type=list&q=${q}`,
    bing: (q) => `https://api.bing.com/osjson.aspx?query=${q}`,
    brave: (q) => `https://search.brave.com/api/suggest?q=${q}`,
  };

export function resolveSuggestEndpoint(
  engineId: string | null | undefined,
  query: string,
): { engine: SupportedSuggestEngine; url: string } | null {
  const normalized = (engineId ?? 'google').trim().toLowerCase();
  if (
    normalized !== 'google' &&
    normalized !== 'duckduckgo' &&
    normalized !== 'bing' &&
    normalized !== 'brave'
  ) {
    return null;
  }
  const encoded = encodeURIComponent(query);
  return {
    engine: normalized,
    url: ENGINE_ENDPOINTS[normalized](encoded),
  };
}

interface CacheEntry {
  items: string[];
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const rateBuckets = new Map<string, number[]>();

export interface SuggestResult {
  status: number;
  items: string[];
  cacheControl: string;
}

export function checkSuggestRateLimit(uid: string, now = Date.now()): boolean {
  if (rateBuckets.size > MAX_RATE_USERS) {
    for (const [key, stamps] of rateBuckets) {
      const fresh = stamps.filter((t) => now - t < RATE_WINDOW_MS);
      if (fresh.length === 0) rateBuckets.delete(key);
      else rateBuckets.set(key, fresh);
    }
  }

  const prev = rateBuckets.get(uid) ?? [];
  const fresh = prev.filter((t) => now - t < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(uid, fresh);
    return false;
  }
  fresh.push(now);
  rateBuckets.set(uid, fresh);
  return true;
}

function sanitizeSuggestion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // Strip control characters and collapse whitespace; never pass HTML markup through
  const stripped = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped || stripped.length > 200) return null;
  return stripped;
}

export function sanitizeSuggestQuery(
  raw: string,
): { ok: true; query: string } | { ok: false; reason: 'too-long' } {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length > MAX_SUGGEST_QUERY_LEN) {
    return { ok: false, reason: 'too-long' };
  }
  return { ok: true, query: cleaned };
}

function getCached(key: string, now = Date.now()): string[] | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(key);
    return null;
  }
  return entry.items;
}

function setCached(key: string, items: string[], now = Date.now()): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { items, expiresAt: now + CACHE_TTL_MS });
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string | null> {
  const contentLength = res.headers.get('content-length');
  if (contentLength) {
    const declared = Number.parseInt(contentLength, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return null;
    }
  }
  const text = await res.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    return null;
  }
  return text;
}

export async function fetchSuggestionsForEngine(
  rawQuery: string,
  engineId: string,
  uid: string,
  fetchImpl: typeof fetch = fetch,
  maxResults = MAX_SUGGEST_RESULTS,
): Promise<SuggestResult> {
  if (!checkSuggestRateLimit(uid)) {
    return { status: 429, items: [], cacheControl: 'no-store' };
  }

  const sanitized = sanitizeSuggestQuery(rawQuery);
  if (!sanitized.ok) {
    return { status: 400, items: [], cacheControl: 'no-store' };
  }

  const query = sanitized.query;
  if (query.length < MIN_SUGGEST_QUERY_LEN) {
    return { status: 200, items: [], cacheControl: 'no-store' };
  }

  const endpoint = resolveSuggestEndpoint(engineId, query);
  if (!endpoint) {
    // Unsupported engine (Yahoo, Ecosia, Startpage, custom) -> history only
    return { status: 200, items: [], cacheControl: 'private, max-age=60' };
  }

  const safeLimit = Math.max(1, Math.min(MAX_SUGGEST_RESULTS, Math.floor(maxResults)));
  const cacheKey = `${endpoint.engine}:${query.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return { status: 200, items: cached.slice(0, safeLimit), cacheControl: 'private, max-age=60' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    // Strict allowlisted origin only — zero user-controlled host/path, no cookies sent
    const res = await fetchImpl(endpoint.url, {
      method: 'GET',
      signal: controller.signal,
      redirect: 'error',
      credentials: 'omit',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'BrowserDashboard/1.0',
      },
    });

    if (!res.ok) {
      return { status: 200, items: [], cacheControl: 'no-store' };
    }

    const rawText = await readBoundedText(res, MAX_SUGGEST_RESPONSE_BYTES);
    if (!rawText) {
      return { status: 200, items: [], cacheControl: 'no-store' };
    }

    const payload = JSON.parse(rawText) as unknown;
    // All 4 endpoints return OpenSearch JSON format: [query, string[], ...]
    if (!Array.isArray(payload) || !Array.isArray(payload[1])) {
      return { status: 200, items: [], cacheControl: 'no-store' };
    }

    const seen = new Set<string>();
    const items: string[] = [];
    for (const candidate of payload[1]) {
      const clean = sanitizeSuggestion(candidate);
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      items.push(clean);
      if (items.length >= MAX_SUGGEST_RESULTS) break;
    }

    setCached(cacheKey, items);
    return { status: 200, items: items.slice(0, safeLimit), cacheControl: 'private, max-age=60' };
  } catch {
    // Upstream timeout, abort, network failure, or malformed payload -> silent empty array
    return { status: 200, items: [], cacheControl: 'no-store' };
  } finally {
    clearTimeout(timer);
  }
}

/** Backwards-compatible helper for Google suggestions (capped at 8). */
export async function fetchGoogleSuggestions(
  rawQuery: string,
  uid: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SuggestResult> {
  return fetchSuggestionsForEngine(rawQuery, 'google', uid, fetchImpl, 8);
}

export function __resetSuggestStateForTests(): void {
  cache.clear();
  rateBuckets.clear();
}
