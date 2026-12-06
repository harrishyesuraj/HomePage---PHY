import type { ClockFormat, GreetingLanguage } from '../types';
import { CREATIVE_GREETINGS, type DayPeriod } from '../data/creativeGreetings';

export type { DayPeriod };

export const MAX_GREETING_NAME_LENGTH = 24;
export const GREETING_STORAGE_KEY = 'bd.greeting.v1';

export const ROTATING_SUBLINES_EN: readonly string[] = [
  'Welcome back',
  "What's up today?",
  'Ready when you are',
  'What are we working on?',
];

export const ROTATING_SUBLINES_TA: readonly string[] = [
  'மீண்டும் வருக',
  'இன்று என்ன திட்டம்?',
  'நீங்கள் தயாராக உள்ளீர்களா?',
  'இன்று எதில் கவனம் செலுத்தலாம்?',
];

const SESSION_SUBLINE_INDEX_KEY = 'bd_greeting_subline_idx_v1';
let memorySublineIdx: number | null = null;

export interface GreetingStorageState {
  v: 1;
  lastPeriodKey: string;
  bag: number[];
  lastIndex: number | null;
}

export interface GreetingDecision {
  kind: 'time' | 'creative';
  period: DayPeriod;
  periodKey: string;
  hour: number;
  /** Template containing `{name}` placeholder (English). */
  template: string;
  /** Index inside `CREATIVE_GREETINGS` when `kind === 'creative'`, otherwise `null`. */
  creativeIndex: number | null;
}

interface CachedPageLoadDecision {
  decision: GreetingDecision;
  nextState: GreetingStorageState | null;
  persisted: boolean;
}

let pageLoadCache: CachedPageLoadDecision | null = null;

/**
 * Parts of the day (device local time):
 * - 05:00-11:59 morning
 * - 12:00-16:59 afternoon
 * - 17:00-20:59 evening
 * - 21:00-23:59 night
 * - 00:00-04:59 midnight
 */
export function getDayPeriod(dateOrHour: Date | number): DayPeriod {
  const rawHour = dateOrHour instanceof Date ? dateOrHour.getHours() : dateOrHour;
  const hour = ((Math.floor(rawHour) % 24) + 24) % 24;
  if (hour >= 5 && hour <= 11) return 'morning';
  if (hour >= 12 && hour <= 16) return 'afternoon';
  if (hour >= 17 && hour <= 20) return 'evening';
  if (hour >= 21 && hour <= 23) return 'night';
  return 'midnight';
}

/**
 * Formats a Date into local `YYYY-MM-DD`.
 */
export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Builds the period key combining local date and part of the day (`YYYY-MM-DD:period`).
 */
export function buildPeriodKey(date: Date): string {
  return `${formatLocalDateKey(date)}:${getDayPeriod(date)}`;
}

/**
 * Time-of-day greeting by device local hour (0..23):
 * - 05:00-11:59 Good morning
 * - 12:00-16:59 Good afternoon
 * - 17:00-20:59 Good evening
 * - 21:00-04:59 Good night (both night and midnight)
 */
export function getTimeGreeting(hour: number, language: GreetingLanguage = 'en'): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (language === 'ta') {
    if (normalized >= 5 && normalized <= 11) return 'காலை வணக்கம்';
    if (normalized >= 12 && normalized <= 16) return 'மதிய வணக்கம்';
    if (normalized >= 17 && normalized <= 20) return 'மாலை வணக்கம்';
    return 'இனிய இரவு';
  }
  if (normalized >= 5 && normalized <= 11) return 'Good morning';
  if (normalized >= 12 && normalized <= 16) return 'Good afternoon';
  if (normalized >= 17 && normalized <= 20) return 'Good evening';
  return 'Good night';
}

/**
 * Returns all indices inside `CREATIVE_GREETINGS` eligible for the given part of the day.
 */
export function getEligibleCreativeIndices(period: DayPeriod): number[] {
  const indices: number[] = [];
  for (let i = 0; i < CREATIVE_GREETINGS.length; i++) {
    const scope = CREATIVE_GREETINGS[i].scope;
    if (scope === 'any' || scope === period) {
      indices.push(i);
    }
  }
  return indices;
}

function shuffleIndices(indices: readonly number[], randomFn: () => number): number[] {
  const copy = [...indices];
  for (let i = copy.length - 1; i > 0; i--) {
    const r = randomFn();
    const clamped = Number.isFinite(r) ? Math.min(0.9999999999, Math.max(0, r)) : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function parseStoredGreetingState(raw: string | null): GreetingStorageState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (obj.v !== 1) return null;
    if (typeof obj.lastPeriodKey !== 'string' || obj.lastPeriodKey.length > 64) return null;

    const total = CREATIVE_GREETINGS.length;
    const seen = new Set<number>();
    const bag: number[] = [];
    if (Array.isArray(obj.bag)) {
      for (const item of obj.bag) {
        if (
          typeof item === 'number' &&
          Number.isInteger(item) &&
          item >= 0 &&
          item < total &&
          !seen.has(item)
        ) {
          seen.add(item);
          bag.push(item);
        }
      }
    }

    const lastIndex =
      typeof obj.lastIndex === 'number' &&
      Number.isInteger(obj.lastIndex) &&
      obj.lastIndex >= 0 &&
      obj.lastIndex < total
        ? obj.lastIndex
        : null;

    return {
      v: 1,
      lastPeriodKey: obj.lastPeriodKey,
      bag,
      lastIndex,
    };
  } catch {
    return null;
  }
}

function getDefaultLocalStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Pure greeting decision (does NOT write to localStorage; returns `nextState` to persist after render).
 * If storage is unavailable or throws on read, returns the time-based greeting with `nextState: null`.
 */
export function computeGreetingDecision(options?: {
  now?: Date;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  randomFn?: () => number;
}): { decision: GreetingDecision; nextState: GreetingStorageState | null } {
  const now = options?.now ?? new Date();
  const randomFn = options?.randomFn ?? Math.random;
  const hour = now.getHours();
  const period = getDayPeriod(now);
  const periodKey = buildPeriodKey(now);
  const timeTemplate = `${getTimeGreeting(hour, 'en')}, {name}`;

  const store = options && 'storage' in options ? options.storage : getDefaultLocalStorage();
  if (!store) {
    return {
      decision: {
        kind: 'time',
        period,
        periodKey,
        hour,
        template: timeTemplate,
        creativeIndex: null,
      },
      nextState: null,
    };
  }

  let raw: string | null = null;
  try {
    raw = store.getItem(GREETING_STORAGE_KEY);
  } catch {
    return {
      decision: {
        kind: 'time',
        period,
        periodKey,
        hour,
        template: timeTemplate,
        creativeIndex: null,
      },
      nextState: null,
    };
  }

  const stored = parseStoredGreetingState(raw);

  // First open in this part of the day (or missing/corrupted storage entry)
  if (!stored || stored.lastPeriodKey !== periodKey) {
    return {
      decision: {
        kind: 'time',
        period,
        periodKey,
        hour,
        template: timeTemplate,
        creativeIndex: null,
      },
      nextState: {
        v: 1,
        lastPeriodKey: periodKey,
        bag: [],
        lastIndex: stored?.lastIndex ?? null,
      },
    };
  }

  // Subsequent open in the same part of the day -> draw from shuffle bag
  const eligible = getEligibleCreativeIndices(period);
  const eligibleSet = new Set<number>(eligible);
  let bag = stored.bag.filter((idx) => eligibleSet.has(idx));

  if (bag.length === 0) {
    bag = shuffleIndices(eligible, randomFn);
  }

  // Never repeat the same line twice in a row (including across reshuffle boundaries)
  if (bag.length > 1 && stored.lastIndex !== null && bag[0] === stored.lastIndex) {
    const swapIdx = bag.length - 1;
    const tmp = bag[0];
    bag[0] = bag[swapIdx];
    bag[swapIdx] = tmp;
  }

  const drawn = bag[0];
  const remaining = bag.slice(1);

  return {
    decision: {
      kind: 'creative',
      period,
      periodKey,
      hour,
      template: CREATIVE_GREETINGS[drawn].template,
      creativeIndex: drawn,
    },
    nextState: {
      v: 1,
      lastPeriodKey: periodKey,
      bag: remaining,
      lastIndex: drawn,
    },
  };
}

/**
 * Decides the greeting ONCE per page load (module-level singleton).
 * Safe to call during render (including React StrictMode double-renders):
 * never flips text, re-rolls random lines, or writes to localStorage.
 * Call `persistPageLoadGreeting()` in an effect afterward.
 */
export function decidePageLoadGreeting(options?: {
  now?: Date;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  randomFn?: () => number;
}): GreetingDecision {
  if (!pageLoadCache) {
    const { decision, nextState } = computeGreetingDecision(options);
    pageLoadCache = { decision, nextState, persisted: false };
  }
  return pageLoadCache.decision;
}

/**
 * Persists the cached page-load greeting state to localStorage once (call inside useEffect).
 */
export function persistPageLoadGreeting(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): void {
  if (!pageLoadCache || pageLoadCache.persisted || !pageLoadCache.nextState) return;
  const store = storage !== undefined ? storage : getDefaultLocalStorage();
  if (!store) return;
  try {
    store.setItem(GREETING_STORAGE_KEY, JSON.stringify(pageLoadCache.nextState));
    pageLoadCache.persisted = true;
  } catch {
    // Storage quota/privacy mode — keep decision without throwing
  }
}

/**
 * Resets the module-level page-load singleton (for unit tests simulating new page loads).
 */
export function resetPageLoadGreetingForTests(): void {
  pageLoadCache = null;
}

/**
 * Formats a greeting template by replacing `{name}` with the resolved first name.
 */
export function formatGreetingHeadline(template: string, firstName: string): string {
  return template.replace(/\{name\}/g, firstName);
}

/**
 * Extracts a clean first name from optional user override -> Firebase displayName -> email prefix -> "there".
 * Trimmed and capped at 24 characters so the hero never overflows.
 */
export function extractFirstName(
  displayName?: string | null,
  email?: string | null,
  override?: string | null,
): string {
  const cleanOverride = (override ?? '').trim();
  if (cleanOverride) {
    return cleanOverride.slice(0, MAX_GREETING_NAME_LENGTH).trim() || 'there';
  }
  const cleanDisplay = (displayName ?? '').trim();
  if (cleanDisplay) {
    const firstToken = cleanDisplay.split(/\s+/)[0];
    if (firstToken) return firstToken.slice(0, MAX_GREETING_NAME_LENGTH);
  }
  const cleanEmail = (email ?? '').trim();
  if (cleanEmail && cleanEmail.includes('@')) {
    const localPart = cleanEmail.split('@')[0] ?? '';
    const candidate = localPart.split(/[._+-]/).find((part) => part.trim().length > 0) ?? localPart;
    const trimmed = candidate.replace(/[^a-zA-Z0-9\u0B80-\u0BFF]/g, '').trim();
    if (trimmed) {
      return (trimmed.charAt(0).toUpperCase() + trimmed.slice(1)).slice(
        0,
        MAX_GREETING_NAME_LENGTH,
      );
    }
  }
  return 'there';
}

/**
 * Chooses a rotating subline once per browser tab/session (stable across re-renders).
 */
export function getStableSessionSublineIndex(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
  randomFn: () => number = Math.random,
): number {
  const count = ROTATING_SUBLINES_EN.length;
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.sessionStorage;
            } catch {
              return null;
            }
          })()
        : null;

  if (store) {
    try {
      const existing = store.getItem(SESSION_SUBLINE_INDEX_KEY);
      if (existing !== null) {
        const parsed = Number.parseInt(existing, 10);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed < count) {
          return parsed;
        }
      }
      const picked = Math.floor(randomFn() * count) % count;
      store.setItem(SESSION_SUBLINE_INDEX_KEY, String(picked));
      return picked;
    } catch {
      // fall through to memory cache
    }
  }

  if (memorySublineIdx === null) {
    memorySublineIdx = Math.floor(randomFn() * count) % count;
  }
  return memorySublineIdx;
}

export function getGreetingSubline(
  index: number,
  language: GreetingLanguage = 'en',
): string {
  const list = language === 'ta' ? ROTATING_SUBLINES_TA : ROTATING_SUBLINES_EN;
  const safe = ((Math.floor(index) % list.length) + list.length) % list.length;
  return list[safe];
}

export function formatClockTime(
  date: Date,
  format: ClockFormat = '12h',
  showSeconds = false,
): string {
  return date.toLocaleTimeString([], {
    hour: format === '24h' ? '2-digit' : 'numeric',
    minute: '2-digit',
    ...(showSeconds ? { second: '2-digit' } : {}),
    hour12: format === '12h',
  });
}

export function msUntilNextMinute(date: Date = new Date()): number {
  const ms = (60 - date.getSeconds()) * 1000 - date.getMilliseconds();
  return Math.max(250, ms);
}
