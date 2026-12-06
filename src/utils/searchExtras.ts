import type {
  AiAgentView,
  BookmarkItem,
  CustomAppItem,
  FolderItem,
  GoogleAppDef,
  RecentSearchItem,
  SearchProvider,
  SearchShortcut,
} from '../types';
import { buildAgentLaunchPlan } from './aiAgentLinks';
import { extractDomain } from './urlAndBookmarks';

export const MAX_LOCAL_MATCHES = 5;
export const MAX_RECENT_SEARCHES = 20;

export interface LocalSearchMatch {
  id: string;
  kind: 'bookmark' | 'google-app' | 'custom-app' | 'ai-agent';
  title: string;
  subtitle: string;
  domain: string;
  url: string;
  iconSrc: string;
  invertOnDark?: boolean;
  score: number;
}

export interface ParsedShortcut {
  shortcut: SearchShortcut;
  query: string;
  /** True when user typed `<prefix> ` even before typing the query (shows chip). */
  hasTrailingSpace: boolean;
  /** True only when prefix is followed by a space AND non-empty query text (triggers shortcut). */
  canTrigger: boolean;
}

export interface SearchShortcutValidation {
  ok: boolean;
  error?: string;
  normalizedPrefix?: string;
  normalizedName?: string;
  normalizedTemplate?: string;
}

const PREFIX_PATTERN = /^[a-z0-9][a-z0-9_-]{0,15}$/;

export function isValidShortcutTemplate(rawTemplate: string): boolean {
  const trimmed = rawTemplate.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (!trimmed.includes('{query}')) return false;
  const testUrl = trimmed.replace(/\{query\}/g, 'test');
  try {
    const parsed = new URL(testUrl);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      Boolean(parsed.hostname) &&
      (parsed.hostname.includes('.') || parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

export function validateSearchShortcut(
  input: { prefix: string; name: string; urlTemplate: string },
  existing: readonly SearchShortcut[] = [],
  editingId?: string,
): SearchShortcutValidation {
  const normalizedPrefix = input.prefix.trim().toLowerCase();
  const normalizedName = input.name.trim();
  const normalizedTemplate = input.urlTemplate.trim();

  if (!normalizedPrefix || !PREFIX_PATTERN.test(normalizedPrefix)) {
    return {
      ok: false,
      error: 'Prefix must be 1–16 lowercase letters, numbers, hyphens, or underscores (no spaces).',
    };
  }
  const conflict = existing.find(
    (s) => s.prefix.toLowerCase() === normalizedPrefix && s.id !== editingId,
  );
  if (conflict) {
    return {
      ok: false,
      error: `Prefix "${normalizedPrefix}" is already used by ${conflict.name}.`,
    };
  }
  if (!normalizedName || normalizedName.length > 40) {
    return { ok: false, error: 'Name must be 1–40 characters.' };
  }
  if (!isValidShortcutTemplate(normalizedTemplate)) {
    return {
      ok: false,
      error: 'URL template must start with http:// or https:// and include {query}.',
    };
  }

  return { ok: true, normalizedPrefix, normalizedName, normalizedTemplate };
}

/**
 * Parses a leading search shortcut prefix ("bang").
 * Recognizes `<prefix> <rest>` (case-insensitive prefix).
 * `canTrigger` is true ONLY when followed by whitespace AND non-empty query text.
 */
export function parseSearchShortcut(
  rawInput: string,
  shortcuts: readonly SearchShortcut[],
): ParsedShortcut | null {
  const leadingTrimmed = rawInput.replace(/^\s+/, '');
  const spaceIdx = leadingTrimmed.search(/\s/);
  if (spaceIdx <= 0) return null;

  const prefix = leadingTrimmed.slice(0, spaceIdx).toLowerCase();
  const match = shortcuts.find((s) => s.prefix.toLowerCase() === prefix);
  if (!match) return null;

  const rest = leadingTrimmed.slice(spaceIdx + 1).trim();
  return {
    shortcut: match,
    query: rest,
    hasTrailingSpace: true,
    canTrigger: rest.length > 0,
  };
}

/**
 * Detects whether a query looks like a direct URL (e.g. `https://example.com`,
 * `example.com/path`, `localhost:3000`). Spaces disqualify it as a URL.
 */
export function detectDirectUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      return null;
    }
    return null;
  }

  // Reject other explicit schemes (javascript:, data:, mailto:, chrome:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^localhost:\d+/i.test(trimmed)) {
    return null;
  }

  // Bare localhost or domain.tld(/path)
  if (/^localhost(:\d+)?(\/.*)?$/i.test(trimmed)) {
    try {
      return new URL(`http://${trimmed}`).toString();
    } catch {
      return null;
    }
  }

  if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d+)?(\/.*)?$/.test(trimmed)) {
    const tld = trimmed.split('/')[0].split(':')[0].split('.').pop() ?? '';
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

export function buildProviderSearchUrl(provider: SearchProvider, query: string): string {
  const encoded = encodeURIComponent(query);
  switch (provider) {
    case 'duckduckgo':
      return `https://duckduckgo.com/?q=${encoded}`;
    case 'bing':
      return `https://www.bing.com/search?q=${encoded}`;
    case 'github':
      return `https://github.com/search?q=${encoded}`;
    case 'google':
    default:
      return `https://www.google.com/search?q=${encoded}`;
  }
}

export interface SearchLaunchResult {
  url: string;
  engineLabel: string;
  savedText: string;
  needsClipboardCopy: boolean;
  clipboardText: string;
}

export function resolveSearchSubmission(
  rawInput: string,
  provider: SearchProvider,
  shortcuts: readonly SearchShortcut[],
  agents: readonly AiAgentView[],
): SearchLaunchResult | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. Trigger shortcut if `<prefix> <non-empty text>`
  const parsedShortcut = parseSearchShortcut(trimmed, shortcuts);
  if (parsedShortcut && parsedShortcut.canTrigger) {
    const { shortcut, query } = parsedShortcut;
    if (shortcut.agentId) {
      const agent = agents.find((a) => a.id === shortcut.agentId);
      if (agent) {
        const plan = buildAgentLaunchPlan(agent, query);
        return {
          url: plan.targetUrl,
          engineLabel: shortcut.name,
          savedText: trimmed,
          needsClipboardCopy: plan.needsClipboardCopy,
          clipboardText: plan.promptText,
        };
      }
    }
    if (isValidShortcutTemplate(shortcut.urlTemplate)) {
      const url = shortcut.urlTemplate.replace(/\{query\}/g, encodeURIComponent(query));
      return {
        url,
        engineLabel: shortcut.name,
        savedText: trimmed,
        needsClipboardCopy: false,
        clipboardText: '',
      };
    }
  }

  // 2. Direct URL input opens directly
  const directUrl = detectDirectUrl(trimmed);
  if (directUrl) {
    return {
      url: directUrl,
      engineLabel: 'url',
      savedText: trimmed,
      needsClipboardCopy: false,
      clipboardText: '',
    };
  }

  // 3. Default search engine
  return {
    url: buildProviderSearchUrl(provider, trimmed),
    engineLabel: provider,
    savedText: trimmed,
    needsClipboardCopy: false,
    clipboardText: '',
  };
}

/**
 * Simple fuzzy/prefix field score:
 * - exact full match: 120
 * - exact prefix match: 100
 * - word-start match: 70
 * - substring contains match: 40
 * - ordered fuzzy character match (for queries >= 2 chars): 15
 * - no match: 0
 */
export function scoreField(field: string, needleLower: string): number {
  if (!field || !needleLower) return 0;
  const hay = field.toLowerCase();
  if (hay === needleLower) return 120;
  if (hay.startsWith(needleLower)) return 100;

  // Word-start match (after space, hyphen, underscore, dot, slash)
  const words = hay.split(/[\s\-_./]+/);
  for (const w of words) {
    if (w.startsWith(needleLower)) return 70;
  }

  if (hay.includes(needleLower)) return 40;

  // Lightweight subsequence fuzzy match for typos/abbreviations
  if (needleLower.length >= 2) {
    let qi = 0;
    for (let hi = 0; hi < hay.length && qi < needleLower.length; hi++) {
      if (hay[hi] === needleLower[qi]) qi++;
    }
    if (qi === needleLower.length) return 15;
  }

  return 0;
}

export interface LocalSearchCorpus {
  bookmarks: readonly BookmarkItem[];
  folders: readonly FolderItem[];
  googleApps: readonly GoogleAppDef[];
  customApps: readonly CustomAppItem[];
  agents: readonly AiAgentView[];
}

/**
 * Computes up to `limit` (default 5) local instant matches purely on the client.
 * Never makes any network calls or sends bookmark data to any server.
 */
export function computeLocalMatches(
  rawQuery: string,
  corpus: LocalSearchCorpus,
  limit = MAX_LOCAL_MATCHES,
): LocalSearchMatch[] {
  const needle = rawQuery.trim().toLowerCase();
  if (!needle) return [];

  const folderNameById = new Map<string, string>();
  for (const f of corpus.folders) {
    folderNameById.set(f.id, f.name);
  }

  const results: LocalSearchMatch[] = [];

  for (const app of corpus.googleApps) {
    const domain = extractDomain(app.url);
    const titleScore = scoreField(app.title, needle);
    const domainScore = scoreField(domain, needle) * 0.8;
    const best = Math.max(titleScore, domainScore);
    if (best > 0) {
      results.push({
        id: `google:${app.id}`,
        kind: 'google-app',
        title: app.title,
        subtitle: 'Google App',
        domain,
        url: app.url,
        iconSrc: app.iconSrc,
        score: best + 4, // slight tie-breaker for pinned apps
      });
    }
  }

  for (const app of corpus.customApps) {
    const domain = extractDomain(app.url);
    const titleScore = scoreField(app.title, needle);
    const domainScore = scoreField(domain, needle) * 0.8;
    const best = Math.max(titleScore, domainScore);
    if (best > 0) {
      results.push({
        id: `custom:${app.id}`,
        kind: 'custom-app',
        title: app.title,
        subtitle: 'App',
        domain,
        url: app.url,
        iconSrc: app.iconUrl,
        score: best + 3,
      });
    }
  }

  for (const agent of corpus.agents) {
    const domain = extractDomain(agent.url);
    const titleScore = scoreField(agent.name, needle);
    const domainScore = scoreField(domain, needle) * 0.8;
    const best = Math.max(titleScore, domainScore);
    if (best > 0) {
      results.push({
        id: `agent:${agent.id}`,
        kind: 'ai-agent',
        title: agent.name,
        subtitle: 'AI Agent',
        domain,
        url: agent.newChatUrl || agent.url,
        iconSrc: agent.iconSrc,
        invertOnDark: agent.invertOnDark,
        score: best + 2,
      });
    }
  }

  for (const b of corpus.bookmarks) {
    const domain = extractDomain(b.url);
    const folderName = b.folderId ? folderNameById.get(b.folderId) ?? '' : '';
    const titleScore = scoreField(b.title, needle);
    const domainScore = scoreField(domain, needle) * 0.85;
    const folderScore = folderName ? scoreField(folderName, needle) * 0.6 : 0;
    const best = Math.max(titleScore, domainScore, folderScore);
    if (best > 0) {
      results.push({
        id: `bookmark:${b.id}`,
        kind: 'bookmark',
        title: b.title,
        subtitle: folderName || domain,
        domain,
        url: b.url,
        iconSrc: b.faviconUrl,
        score: best,
      });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.title.localeCompare(b.title);
  });

  return results.slice(0, limit);
}

/**
 * Pure helper for deduplicating, ordering newest-first, and capping recent searches to 20.
 */
export function mergeRecentSearchList(
  existing: readonly RecentSearchItem[],
  incoming: { id: string; ownerId: string; text: string; engine: string; now: number },
  maxItems = MAX_RECENT_SEARCHES,
): { next: RecentSearchItem[]; updatedExistingId: string | null; evictedIds: string[] } {
  const cleanText = incoming.text.trim().slice(0, 200);
  const normalized = cleanText.toLowerCase();
  if (!normalized) {
    return { next: [...existing], updatedExistingId: null, evictedIds: [] };
  }

  const matched = existing.find((item) => item.normalizedText === normalized) ?? null;
  const others = existing.filter((item) => item.normalizedText !== normalized);

  const top: RecentSearchItem = matched
    ? {
        ...matched,
        text: cleanText,
        engine: incoming.engine.slice(0, 40) || 'google',
        updatedAt: incoming.now,
      }
    : {
        id: incoming.id,
        ownerId: incoming.ownerId,
        text: cleanText,
        normalizedText: normalized,
        engine: incoming.engine.slice(0, 40) || 'google',
        createdAt: incoming.now,
        updatedAt: incoming.now,
      };

  const ordered = [top, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
  const kept = ordered.slice(0, maxItems);
  const evictedIds = ordered.slice(maxItems).map((item) => item.id);

  return {
    next: kept,
    updatedExistingId: matched ? matched.id : null,
    evictedIds,
  };
}
