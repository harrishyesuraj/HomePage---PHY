import { auth } from './firebase';

const MAX_QUERY_LEN = 100;
const MIN_QUERY_LEN = 2;

export type SuggestFetcher = (query: string, signal: AbortSignal) => Promise<string[]>;

/**
 * Fetches live search suggestions through our own authenticated backend
 * endpoint (`/api/suggest`). Silently returns `[]` on any failure, timeout,
 * or abort so search continues working normally with zero error banners.
 */
export async function fetchSuggestionsFromApi(
  rawQuery: string,
  signal: AbortSignal,
): Promise<string[]> {
  const clean = rawQuery.trim();
  if (clean.length < MIN_QUERY_LEN || clean.length > MAX_QUERY_LEN) return [];
  if (signal.aborted) return [];

  const user = auth.currentUser;
  if (!user) return [];

  try {
    const idToken = await user.getIdToken();
    if (signal.aborted) return [];

    const res = await fetch(`/api/suggest?q=${encodeURIComponent(clean)}`, {
      method: 'GET',
      signal,
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 8);
  } catch {
    return [];
  }
}
