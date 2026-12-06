import { useEffect, useRef, useState } from 'react';
import { fetchSuggestionsFromApi, type SuggestFetcher } from '../lib/suggestClient';

export const SUGGEST_DEBOUNCE_MS = 150;

/**
 * Pure controller helper used by both `useSearchSuggestions` and unit tests
 * to verify 150ms debouncing, AbortController cancellation of stale requests,
 * engine switching, and silent empty-array fallback on errors.
 */
export function createDebouncedSuggestionController(
  fetcher: SuggestFetcher,
  onResults: (items: string[]) => void,
  debounceMs = SUGGEST_DEBOUNCE_MS,
) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeController: AbortController | null = null;
  let requestSeq = 0;

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    requestSeq++;
  };

  const schedule = (rawQuery: string, enabled: boolean, engineId?: string) => {
    cancel();
    const clean = rawQuery.trim();
    if (!enabled || clean.length < 1 || clean.length > 100) {
      onResults([]);
      return;
    }

    const mySeq = ++requestSeq;
    timer = setTimeout(async () => {
      timer = null;
      const controller = new AbortController();
      activeController = controller;
      try {
        const items =
          engineId !== undefined
            ? await fetcher(clean, controller.signal, engineId)
            : await fetcher(clean, controller.signal);
        if (controller.signal.aborted || mySeq !== requestSeq) return;
        onResults(Array.isArray(items) ? items.slice(0, 10) : []);
      } catch {
        if (controller.signal.aborted || mySeq !== requestSeq) return;
        onResults([]);
      } finally {
        if (activeController === controller) {
          activeController = null;
        }
      }
    }, debounceMs);
  };

  return { schedule, cancel };
}

export function useSearchSuggestions(
  query: string,
  enabled: boolean,
  engineId = 'google',
  fetcher: SuggestFetcher = fetchSuggestionsFromApi,
): string[] {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const controllerRef = useRef<ReturnType<typeof createDebouncedSuggestionController> | null>(null);

  useEffect(() => {
    const ctrl = createDebouncedSuggestionController(fetcher, setSuggestions, SUGGEST_DEBOUNCE_MS);
    controllerRef.current = ctrl;
    return () => {
      ctrl.cancel();
      controllerRef.current = null;
    };
  }, [fetcher]);

  useEffect(() => {
    controllerRef.current?.schedule(query, enabled, engineId);
  }, [query, enabled, engineId]);

  return suggestions;
}
