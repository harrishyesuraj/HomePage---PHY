import { describe, expect, it } from 'vitest';
import { buildLauncherPages, computeLauncherGrid } from '../launcherPaging';
import { getExternalLinkAttrs } from '../linkAttrs';
import { agentSupportsPrefill, buildAgentLaunchPlan } from '../aiAgentLinks';
import {
  buildImportPreview,
  ensureHttpUrl,
  normalizeUrl,
  parseJsonBookmarks,
} from '../urlAndBookmarks';
import { CHENNAI_FALLBACK, formatTemp, mapWmoCode } from '../weather';
import { DEFAULT_AI_AGENTS } from '../../data/aiAgents';

describe('launcher paging math', () => {
  it('selects responsive column counts for mobile, tablet, desktop, wide, and ultra-wide', () => {
    expect(computeLauncherGrid(390)).toEqual({ cols: 4, rows: 2, perPage: 8 });
    expect(computeLauncherGrid(640)).toEqual({ cols: 6, rows: 2, perPage: 12 });
    expect(computeLauncherGrid(960)).toEqual({ cols: 8, rows: 2, perPage: 16 });
    expect(computeLauncherGrid(1200)).toEqual({ cols: 9, rows: 2, perPage: 18 });
    expect(computeLauncherGrid(1440)).toEqual({ cols: 10, rows: 2, perPage: 20 });
  });

  it('keeps 25 locked Google apps on leading pages and appends custom apps + add slot', () => {
    const google = Array.from({ length: 25 }, (_, i) => `g${i + 1}`);
    const custom = Array.from({ length: 3 }, (_, i) => `c${i + 1}`);

    const pages = buildLauncherPages(google, custom, 16);
    expect(pages).toHaveLength(3);
    expect(pages[0].layer).toBe('google');
    expect(pages[0].googleItems).toHaveLength(16);
    expect(pages[0].showAddTile).toBe(false);
    expect(pages[1].layer).toBe('google');
    expect(pages[1].googleItems).toHaveLength(9);
    expect(pages[1].showAddTile).toBe(false);
    expect(pages[2].layer).toBe('custom');
    expect(pages[2].customItems).toEqual(['c1', 'c2', 'c3']);
    expect(pages[2].showAddTile).toBe(true);
  });

  it('spills the trailing add slot onto a new page when custom apps fill a page exactly', () => {
    const google = ['g1'];
    const custom = Array.from({ length: 8 }, (_, i) => `c${i + 1}`);
    const pages = buildLauncherPages(google, custom, 8);
    expect(pages).toHaveLength(3);
    expect(pages[1].customItems).toHaveLength(8);
    expect(pages[1].showAddTile).toBe(false);
    expect(pages[2].customItems).toHaveLength(0);
    expect(pages[2].showAddTile).toBe(true);
  });
});

describe('external link target setting', () => {
  it('defaults to same-tab with empty anchor attributes', () => {
    expect(getExternalLinkAttrs(false)).toEqual({});
  });

  it('returns target="_blank" and rel="noopener noreferrer" when new-tab is enabled', () => {
    expect(getExternalLinkAttrs(true)).toEqual({
      target: '_blank',
      rel: 'noopener noreferrer',
    });
  });
});

describe('AI agent URL builder', () => {
  it('includes 10 preloaded built-in agents with official local icons', () => {
    expect(DEFAULT_AI_AGENTS).toHaveLength(10);
    for (const agent of DEFAULT_AI_AGENTS) {
      expect(agent.iconSrc.startsWith('/icons/')).toBe(true);
    }
  });

  it('detects valid {query} prompt URL templates', () => {
    expect(agentSupportsPrefill('https://chatgpt.com/?q={query}')).toBe(true);
    expect(agentSupportsPrefill('')).toBe(false);
    expect(agentSupportsPrefill('https://gemini.google.com/app')).toBe(false);
    expect(agentSupportsPrefill('javascript:alert({query})')).toBe(false);
  });

  it('opens newChatUrl without clipboard copy when prompt is empty', () => {
    const plan = buildAgentLaunchPlan(
      {
        url: 'https://claude.ai/',
        newChatUrl: 'https://claude.ai/new',
        promptUrlTemplate: 'https://claude.ai/new?q={query}',
      },
      '   ',
    );
    expect(plan).toEqual({
      targetUrl: 'https://claude.ai/new',
      usedPrefill: false,
      needsClipboardCopy: false,
      promptText: '',
    });
  });

  it('URL-encodes special characters when {query} template is supported', () => {
    const plan = buildAgentLaunchPlan(
      {
        url: 'https://chatgpt.com/',
        promptUrlTemplate: 'https://chatgpt.com/?q={query}',
      },
      'What is 2 + 2 & why? #math',
    );
    expect(plan.usedPrefill).toBe(true);
    expect(plan.needsClipboardCopy).toBe(false);
    expect(plan.targetUrl).toBe(
      'https://chatgpt.com/?q=What%20is%202%20%2B%202%20%26%20why%3F%20%23math',
    );
  });

  it('falls back to newChatUrl + clipboard copy when agent has no prompt template', () => {
    const plan = buildAgentLaunchPlan(
      {
        url: 'https://gemini.google.com/',
        newChatUrl: 'https://gemini.google.com/app',
        promptUrlTemplate: '',
      },
      'Summarize this article',
    );
    expect(plan).toEqual({
      targetUrl: 'https://gemini.google.com/app',
      usedPrefill: false,
      needsClipboardCopy: true,
      promptText: 'Summarize this article',
    });
  });
});

describe('URL normalization, JSON import parsing, and deduplication', () => {
  it('strips www, trailing slash, fragment, tracking params, and sorts query params', () => {
    const a = normalizeUrl(
      'https://www.Example.com/docs/?b=2&utm_source=twitter&fbclid=123&a=1#section',
    );
    const b = normalizeUrl('https://example.com/docs?a=1&b=2&gclid=xyz');
    expect(a).toBe('example.com/docs?a=1&b=2');
    expect(a).toBe(b);
  });

  it('rejects unsafe protocols', () => {
    expect(ensureHttpUrl('javascript:alert(1)')).toBeNull();
    expect(ensureHttpUrl('chrome://settings')).toBeNull();
    expect(ensureHttpUrl('https://github.com/openai')).toBe('https://github.com/openai');
  });

  it('parses JSON bookmarks and deduplicates against existing and duplicate entries', () => {
    const json = JSON.stringify([
      { title: 'Existing', url: 'https://www.github.com/?utm_medium=social', folder: 'Dev' },
      { title: 'New One', url: 'https://vite.dev/guide/', folder: 'Dev / Tools' },
      { title: 'Duplicate New', url: 'https://vite.dev/guide#intro', folder: 'Dev / Tools' },
      { title: 'Bad Link', url: 'javascript:void(0)', folder: 'Dev' },
    ]);

    const parsed = parseJsonBookmarks(json);
    expect(parsed.invalidCount).toBe(1);
    expect(parsed.entries).toHaveLength(3);

    const preview = buildImportPreview(
      parsed.entries,
      parsed.invalidCount,
      new Set([normalizeUrl('https://github.com')]),
    );
    expect(preview.uniqueToAdd).toHaveLength(1);
    expect(preview.uniqueToAdd[0].title).toBe('New One');
    expect(preview.duplicateCount).toBe(2);
    expect(preview.folderPaths).toEqual(['Dev / Tools']);
  });
});

describe('weather fallback and formatting', () => {
  it('uses Tamil Nadu (Chennai) directly as the fallback location', () => {
    expect(CHENNAI_FALLBACK).toEqual({
      city: 'Tamil Nadu',
      region: 'Chennai',
      lat: 13.0827,
      lon: 80.2707,
    });
  });

  it('converts Celsius and Fahrenheit accurately and maps WMO codes', () => {
    expect(formatTemp(30.4, true)).toBe(30);
    expect(formatTemp(0, false)).toBe(32);
    expect(formatTemp(30, false)).toBe(86);
    expect(mapWmoCode(0).condition).toBe('clear');
    expect(mapWmoCode(95).condition).toBe('storm');
  });
});
