import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeLocalMatches,
  detectDirectUrl,
  isValidShortcutTemplate,
  MAX_LOCAL_MATCHES,
  MAX_RECENT_SEARCHES,
  mergeRecentSearchList,
  parseSearchShortcut,
  resolveSearchSubmission,
  scoreField,
  validateSearchShortcut,
} from '../searchExtras';
import { DEFAULT_SEARCH_SHORTCUTS } from '../../data/searchShortcuts';
import {
  isVoiceSearchSupported,
  mapSpeechErrorMessage,
  resolveVoiceLanguage,
} from '../voiceSearch';
import { createDebouncedSuggestionController } from '../../hooks/useSearchSuggestions';
import {
  __resetSuggestStateForTests,
  fetchGoogleSuggestions,
} from '../../../api/_lib/suggestResolver';
import type {
  AiAgentView,
  BookmarkItem,
  FolderItem,
  RecentSearchItem,
} from '../../types';

function makeBookmark(overrides: Partial<BookmarkItem>): BookmarkItem {
  return {
    id: overrides.id ?? 'b1',
    ownerId: 'u1',
    title: overrides.title ?? 'Example',
    url: overrides.url ?? 'https://example.com',
    normalizedUrl: overrides.normalizedUrl ?? 'example.com',
    folderId: overrides.folderId ?? '',
    faviconUrl: '',
    order: 1,
    source: 'local',
    chromeId: '',
    base: null,
    userModified: false,
    dismissed: false,
    conflict: null,
    removedInChrome: false,
    lastSyncedAt: null,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  };
}

describe('local instant match scoring and ordering', () => {
  it('ranks exact prefix > word-start > substring contains', () => {
    const prefix = scoreField('React Docs', 'react');
    const wordStart = scoreField('Awesome React Guide', 'react');
    const contains = scoreField('Preaction Toolkit', 'react');
    const miss = scoreField('Vue Handbook', 'react');

    expect(prefix).toBeGreaterThan(wordStart);
    expect(wordStart).toBeGreaterThan(contains);
    expect(contains).toBeGreaterThan(miss);
    expect(miss).toBe(0);
  });

  it('matches bookmarks by title, domain, and folder name and caps at 5 results', () => {
    const folders: FolderItem[] = [
      {
        id: 'f-dev',
        ownerId: 'u1',
        name: 'Kubernetes',
        parentId: '',
        order: 1,
        source: 'local',
        chromeId: '',
        base: null,
        userModified: false,
        dismissed: false,
        removedInChrome: false,
        lastSyncedAt: null,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ];

    const bookmarks: BookmarkItem[] = [
      makeBookmark({ id: '1', title: 'Cluster notes', url: 'https://notes.local/a', folderId: 'f-dev' }),
      makeBookmark({ id: '2', title: 'Kube Proxy', url: 'https://kubernetes.io/docs' }),
      makeBookmark({ id: '3', title: 'Kubernetes Dashboard', url: 'https://dash.example.com' }),
      makeBookmark({ id: '4', title: 'My Kubernetes Lab', url: 'https://lab.example.com' }),
      makeBookmark({ id: '5', title: 'Intro to kubernetesctl', url: 'https://ctl.example.com' }),
      makeBookmark({ id: '6', title: 'Extra Kubernetes Link', url: 'https://extra.example.com' }),
    ];

    const matches = computeLocalMatches('kube', {
      bookmarks,
      folders,
      googleApps: [],
      customApps: [],
      agents: [],
    });

    expect(matches).toHaveLength(MAX_LOCAL_MATCHES);
    expect(matches[0].title).toBe('Kube Proxy');
    expect(matches[1].title).toBe('Kubernetes Dashboard');
  });

  it('includes Google apps, custom apps, and AI agents with zero network calls', () => {
    const agents: AiAgentView[] = [
      {
        id: 'claude',
        name: 'Claude',
        url: 'https://claude.ai/',
        newChatUrl: 'https://claude.ai/new',
        promptUrlTemplate: 'https://claude.ai/new?q={query}',
        supportsPrefill: true,
        iconSrc: '/icons/agents/claude.png',
        isBuiltIn: true,
      },
    ];
    const matches = computeLocalMatches('clau', {
      bookmarks: [],
      folders: [],
      googleApps: [],
      customApps: [],
      agents,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].kind).toBe('ai-agent');
    expect(matches[0].url).toBe('https://claude.ai/new');
  });
});

describe('search shortcuts ("bangs") parsing and submission', () => {
  it('recognizes a valid prefix followed by a space and query text', () => {
    const parsed = parseSearchShortcut('yt lo-fi cats', DEFAULT_SEARCH_SHORTCUTS);
    expect(parsed).not.toBeNull();
    expect(parsed?.shortcut.name).toBe('YouTube');
    expect(parsed?.query).toBe('lo-fi cats');
    expect(parsed?.canTrigger).toBe(true);
  });

  it('does NOT trigger when there is no space or no text after prefix', () => {
    expect(parseSearchShortcut('yt', DEFAULT_SEARCH_SHORTCUTS)).toBeNull();
    expect(parseSearchShortcut('unknown cats', DEFAULT_SEARCH_SHORTCUTS)).toBeNull();

    const emptyAfterSpace = parseSearchShortcut('yt   ', DEFAULT_SEARCH_SHORTCUTS);
    expect(emptyAfterSpace?.hasTrailingSpace).toBe(true);
    expect(emptyAfterSpace?.canTrigger).toBe(false);
  });

  it('reuses AI agent URL builder for gpt / claude shortcuts', () => {
    const agents: AiAgentView[] = [
      {
        id: 'chatgpt',
        name: 'ChatGPT',
        url: 'https://chatgpt.com/',
        newChatUrl: 'https://chatgpt.com/',
        promptUrlTemplate: 'https://chatgpt.com/?q={query}',
        supportsPrefill: true,
        iconSrc: '/icons/agents/chatgpt.png',
        isBuiltIn: true,
      },
    ];
    const resolved = resolveSearchSubmission(
      'gpt explain closures & scope',
      'google',
      DEFAULT_SEARCH_SHORTCUTS,
      agents,
    );
    expect(resolved?.url).toBe('https://chatgpt.com/?q=explain%20closures%20%26%20scope');
    expect(resolved?.engineLabel).toBe('ChatGPT');
    expect(resolved?.needsClipboardCopy).toBe(false);
  });

  it('opens URL-like input directly without sending to search engine', () => {
    expect(detectDirectUrl('vite.dev/guide')).toBe('https://vite.dev/guide');
    expect(detectDirectUrl('javascript:alert(1)')).toBeNull();
    expect(detectDirectUrl('two words.com')).toBeNull();
  });
});

describe('shortcut URL template validation', () => {
  it('accepts valid http(s) templates with {query}', () => {
    expect(isValidShortcutTemplate('https://developer.mozilla.org/search?q={query}')).toBe(true);
    expect(isValidShortcutTemplate('http://localhost:8080/search?term={query}')).toBe(true);
  });

  it('rejects non-http(s) schemes and templates missing {query}', () => {
    expect(isValidShortcutTemplate('javascript:alert({query})')).toBe(false);
    expect(isValidShortcutTemplate('data:text/html,{query}')).toBe(false);
    expect(isValidShortcutTemplate('https://example.com/search')).toBe(false);
  });

  it('rejects duplicate prefixes and invalid prefix characters', () => {
    const dup = validateSearchShortcut(
      { prefix: 'yt', name: 'Other YT', urlTemplate: 'https://example.com/?q={query}' },
      DEFAULT_SEARCH_SHORTCUTS,
    );
    expect(dup.ok).toBe(false);

    const badPrefix = validateSearchShortcut(
      { prefix: 'bad prefix', name: 'Test', urlTemplate: 'https://example.com/?q={query}' },
      DEFAULT_SEARCH_SHORTCUTS,
    );
    expect(badPrefix.ok).toBe(false);

    const valid = validateSearchShortcut(
      { prefix: 'MDN', name: 'MDN Docs', urlTemplate: 'https://developer.mozilla.org/search?q={query}' },
      DEFAULT_SEARCH_SHORTCUTS,
    );
    expect(valid.ok).toBe(true);
    expect(valid.normalizedPrefix).toBe('mdn');
  });
});

describe('suggestion debouncing, stale cancellation, and API failure fallback', () => {
  afterEach(() => {
    vi.useRealTimers();
    __resetSuggestStateForTests();
  });

  it('debounces rapid typing and aborts stale in-flight requests', async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    const resolvers: Array<(val: string[]) => void> = [];

    const fetcher = vi.fn((_q: string, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string[]>((resolve) => {
        resolvers.push(resolve);
      });
    });

    const received: string[][] = [];
    const ctrl = createDebouncedSuggestionController(fetcher, (items) => received.push(items), 200);

    ctrl.schedule('re', true);
    vi.advanceTimersByTime(100);
    ctrl.schedule('rea', true);
    vi.advanceTimersByTime(200);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenLastCalledWith('rea', expect.any(AbortSignal));

    // Type a newer query while first request is still pending
    ctrl.schedule('react', true);
    expect(signals[0].aborted).toBe(true);
    vi.advanceTimersByTime(200);
    expect(fetcher).toHaveBeenCalledTimes(2);

    // Resolve stale request AFTER newer request was issued -> must be ignored
    resolvers[0](['stale result']);
    await Promise.resolve();
    resolvers[1](['react router', 'react query']);
    await Promise.resolve();

    expect(received[received.length - 1]).toEqual(['react router', 'react query']);
    expect(received.some((arr) => arr.includes('stale result'))).toBe(false);
  });

  it('silently falls back to [] when fetcher throws', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => {
      throw new Error('network down');
    });
    const received: string[][] = [];
    const ctrl = createDebouncedSuggestionController(fetcher, (items) => received.push(items), 200);

    ctrl.schedule('cats', true);
    vi.advanceTimersByTime(200);
    await Promise.resolve();
    await Promise.resolve();

    expect(received[received.length - 1]).toEqual([]);
  });

  it('server fetchGoogleSuggestions strips HTML, caps at 8, caches, enforces 100-char limit, and falls back on error', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify([
          'cats',
          [
            '<b>cats</b> videos',
            'cats 2',
            'cats 3',
            'cats 4',
            'cats 5',
            'cats 6',
            'cats 7',
            'cats 8',
            'cats 9 overflow',
          ],
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const ok = await fetchGoogleSuggestions('cats', 'user-1', mockFetch);
    expect(ok.status).toBe(200);
    expect(ok.items).toHaveLength(8);
    expect(ok.items[0]).toBe('cats videos');

    // Second call hits 60s in-memory cache
    const cached = await fetchGoogleSuggestions('CATS', 'user-1', mockFetch);
    expect(cached.items).toHaveLength(8);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Rejects query > 100 chars
    const tooLong = await fetchGoogleSuggestions('a'.repeat(101), 'user-1', mockFetch);
    expect(tooLong.status).toBe(400);
    expect(tooLong.items).toEqual([]);

    // Silent [] on upstream failure
    const failingFetch = vi.fn(async () => {
      throw new Error('upstream timeout');
    }) as unknown as typeof fetch;
    const failed = await fetchGoogleSuggestions('dogs', 'user-1', failingFetch);
    expect(failed.status).toBe(200);
    expect(failed.items).toEqual([]);
  });
});

describe('recent searches dedupe, newest-first ordering, and 20-item limit', () => {
  it('deduplicates case-insensitively and bumps timestamp to top', () => {
    const initial: RecentSearchItem[] = [
      { id: 'r1', ownerId: 'u1', text: 'first', normalizedText: 'first', engine: 'google', createdAt: 10, updatedAt: 10 },
      { id: 'r2', ownerId: 'u1', text: 'React', normalizedText: 'react', engine: 'google', createdAt: 20, updatedAt: 20 },
    ];
    const res = mergeRecentSearchList(initial, {
      id: 'r3',
      ownerId: 'u1',
      text: 'react',
      engine: 'github',
      now: 50,
    });
    expect(res.updatedExistingId).toBe('r2');
    expect(res.next).toHaveLength(2);
    expect(res.next[0].id).toBe('r2');
    expect(res.next[0].engine).toBe('github');
    expect(res.evictedIds).toEqual([]);
  });

  it('evicts oldest entries beyond 20 items', () => {
    const twenty: RecentSearchItem[] = Array.from({ length: MAX_RECENT_SEARCHES }, (_, i) => ({
      id: `r-${i}`,
      ownerId: 'u1',
      text: `query ${i}`,
      normalizedText: `query ${i}`,
      engine: 'google',
      createdAt: i + 1,
      updatedAt: i + 1,
    }));

    const res = mergeRecentSearchList(twenty, {
      id: 'r-new',
      ownerId: 'u1',
      text: 'brand new query',
      engine: 'google',
      now: 999,
    });
    expect(res.next).toHaveLength(MAX_RECENT_SEARCHES);
    expect(res.next[0].id).toBe('r-new');
    expect(res.evictedIds).toEqual(['r-0']);
  });
});

describe('voice search support detection and language fallback', () => {
  it('returns false when neither SpeechRecognition nor webkitSpeechRecognition exists', () => {
    expect(isVoiceSearchSupported({})).toBe(false);
    expect(isVoiceSearchSupported(undefined)).toBe(false);
  });

  it('returns true for standard or webkit-prefixed SpeechRecognition', () => {
    const FakeCtor = function FakeSpeech() {};
    expect(isVoiceSearchSupported({ SpeechRecognition: FakeCtor })).toBe(true);
    expect(isVoiceSearchSupported({ webkitSpeechRecognition: FakeCtor })).toBe(true);
  });

  it('resolves browser language with en-IN fallback and explicit override', () => {
    expect(resolveVoiceLanguage('ta-IN', 'en-US')).toBe('ta-IN');
    expect(resolveVoiceLanguage('auto', 'hi-IN')).toBe('hi-IN');
    expect(resolveVoiceLanguage('auto', '')).toBe('en-IN');
  });

  it('maps speech errors to friendly messages', () => {
    expect(mapSpeechErrorMessage('not-allowed')).toContain('Allow microphone access');
    expect(mapSpeechErrorMessage('no-speech')).toContain('No speech heard');
    expect(mapSpeechErrorMessage('network')).toContain('internet connection');
    expect(mapSpeechErrorMessage('aborted')).toBeNull();
  });
});
