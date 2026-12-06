import { auth } from './firebase';

const MAX_QUERY_LEN = 100;
const MIN_QUERY_LEN = 1;
const SUPPORTED_SUGGEST_ENGINES = new Set(['google', 'duckduckgo', 'bing', 'brave']);

export type SuggestFetcher = (
  query: string,
  signal: AbortSignal,
  engineId?: string,
) => Promise<string[]>;

export function engineSupportsLiveSuggestions(engineId: string): boolean {
  return SUPPORTED_SUGGEST_ENGINES.has(engineId.trim().toLowerCase());
}

/**
 * Fetches live search suggestions through our own authenticated backend
 * endpoint (`/api/suggest?q=...&engine=...`). Silently returns `[]` on any
 * failure, timeout, offline state, unsupported engine, or abort so search
 * continues working normally with zero error banners.
 */
export async function fetchSuggestionsFromApi(
  rawQuery: string,
  signal: AbortSignal,
  engineId = 'google',
): Promise<string[]> {
  const clean = rawQuery.trim();
  if (clean.length < MIN_QUERY_LEN || clean.length > MAX_QUERY_LEN) return [];
  if (signal.aborted) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];

  const normalizedEngine = engineId.trim().toLowerCase();
  if (!SUPPORTED_SUGGEST_ENGINES.has(normalizedEngine)) return [];

  const user = auth.currentUser;
  if (!user) return [];

  try {
    const idToken = await user.getIdToken();
    if (signal.aborted) return [];

    const res = await fetch(
      `/api/suggest?q=${encodeURIComponent(clean)}&engine=${encodeURIComponent(normalizedEngine)}`,
      {
        method: 'GET',
        signal,
        headers: {
          Authorization: `Bearer ${idToken}`,
          Accept: 'application/json',
        },
      },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) return [];
    return data
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 10);
  } catch {
    return [];
  }
}
