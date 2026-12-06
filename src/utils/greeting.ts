import type { ClockFormat, GreetingLanguage } from '../types';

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

/**
 * Time-of-day greeting by device local hour (0..23):
 * - 05:00-11:59 Good morning
 * - 12:00-16:59 Good afternoon
 * - 17:00-20:59 Good evening
 * - 21:00-04:59 Good night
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
 * Extracts a clean first name from optional user override -> Firebase displayName -> email prefix -> "there".
 */
export function extractFirstName(
  displayName?: string | null,
  email?: string | null,
  override?: string | null,
): string {
  const cleanOverride = (override ?? '').trim();
  if (cleanOverride) {
    return cleanOverride.slice(0, 40);
  }
  const cleanDisplay = (displayName ?? '').trim();
  if (cleanDisplay) {
    const firstToken = cleanDisplay.split(/\s+/)[0];
    if (firstToken) return firstToken.slice(0, 40);
  }
  const cleanEmail = (email ?? '').trim();
  if (cleanEmail && cleanEmail.includes('@')) {
    const localPart = cleanEmail.split('@')[0] ?? '';
    const candidate = localPart.split(/[._+-]/).find((part) => part.trim().length > 0) ?? localPart;
    const trimmed = candidate.replace(/[^a-zA-Z0-9\u0B80-\u0BFF]/g, '').trim();
    if (trimmed) {
      return (trimmed.charAt(0).toUpperCase() + trimmed.slice(1)).slice(0, 40);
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
