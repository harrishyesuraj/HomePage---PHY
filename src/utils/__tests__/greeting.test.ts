import { beforeEach, describe, expect, it } from 'vitest';
import { CREATIVE_GREETINGS, type DayPeriod } from '../../data/creativeGreetings';
import {
  GREETING_STORAGE_KEY,
  MAX_GREETING_NAME_LENGTH,
  buildPeriodKey,
  decidePageLoadGreeting,
  extractFirstName,
  formatGreetingHeadline,
  getDayPeriod,
  getEligibleCreativeIndices,
  getTimeGreeting,
  persistPageLoadGreeting,
  resetPageLoadGreetingForTests,
} from '../greeting';

function createMemoryStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: (key: string) => map.get(key) ?? null,
  };
}

function makeLocalDate(year: number, month: number, day: number, hour: number, minute: number) {
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

function createSeededRandom(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('creative greeting pool & logic', () => {
  beforeEach(() => {
    resetPageLoadGreetingForTests();
  });

  it('has exactly 30 creative lines, every line contains {name}, and every period has >= 23 eligible lines', () => {
    expect(CREATIVE_GREETINGS).toHaveLength(30);
    for (const entry of CREATIVE_GREETINGS) {
      expect(entry.template).toContain('{name}');
    }
    const periods: DayPeriod[] = ['morning', 'afternoon', 'evening', 'night', 'midnight'];
    for (const period of periods) {
      const eligible = getEligibleCreativeIndices(period);
      expect(eligible.length, `${period} eligible count`).toBeGreaterThanOrEqual(23);
      for (const idx of eligible) {
        const scope = CREATIVE_GREETINGS[idx].scope;
        expect(scope === 'any' || scope === period).toBe(true);
      }
    }
  });

  it('classifies all exact period boundaries correctly', () => {
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 4, 59))).toBe('midnight');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 5, 0))).toBe('morning');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 11, 59))).toBe('morning');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 12, 0))).toBe('afternoon');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 16, 59))).toBe('afternoon');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 17, 0))).toBe('evening');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 20, 59))).toBe('evening');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 21, 0))).toBe('night');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 23, 59))).toBe('night');
    expect(getDayPeriod(makeLocalDate(2026, 12, 6, 0, 0))).toBe('midnight');

    // Time-based English headline phrases (midnight uses "Good night")
    expect(getTimeGreeting(4, 'en')).toBe('Good night');
    expect(getTimeGreeting(0, 'en')).toBe('Good night');
    expect(getTimeGreeting(5, 'en')).toBe('Good morning');
    expect(getTimeGreeting(12, 'en')).toBe('Good afternoon');
    expect(getTimeGreeting(17, 'en')).toBe('Good evening');
    expect(getTimeGreeting(21, 'en')).toBe('Good night');
  });

  it('shows time-based greeting on first open, creative lines on 2nd/3rd, and resets on new period or new date', () => {
    const storage = createMemoryStorage();
    const rng = createSeededRandom(7);
    const morning = makeLocalDate(2026, 12, 6, 8, 30);

    // 1st open (morning) -> time-based
    const first = decidePageLoadGreeting({ now: morning, storage, randomFn: rng });
    expect(first.kind).toBe('time');
    expect(formatGreetingHeadline(first.template, 'Harrish')).toBe('Good morning, Harrish');
    // Not written during render/decision
    expect(storage.dump(GREETING_STORAGE_KEY)).toBeNull();
    persistPageLoadGreeting(storage);
    expect(storage.dump(GREETING_STORAGE_KEY)).not.toBeNull();

    // 2nd open (same morning) -> creative
    resetPageLoadGreetingForTests();
    const second = decidePageLoadGreeting({ now: morning, storage, randomFn: rng });
    persistPageLoadGreeting(storage);
    expect(second.kind).toBe('creative');
    expect(second.creativeIndex).not.toBeNull();

    // 3rd open (same morning) -> different creative
    resetPageLoadGreetingForTests();
    const third = decidePageLoadGreeting({ now: morning, storage, randomFn: rng });
    persistPageLoadGreeting(storage);
    expect(third.kind).toBe('creative');
    expect(third.creativeIndex).not.toBe(second.creativeIndex);

    // New period (afternoon same day) -> time-based again
    resetPageLoadGreetingForTests();
    const afternoon = makeLocalDate(2026, 12, 6, 13, 0);
    const fourth = decidePageLoadGreeting({ now: afternoon, storage, randomFn: rng });
    persistPageLoadGreeting(storage);
    expect(fourth.kind).toBe('time');
    expect(formatGreetingHeadline(fourth.template, 'Harrish')).toBe('Good afternoon, Harrish');

    // New date (next day afternoon) -> time-based again
    resetPageLoadGreetingForTests();
    const nextDayAfternoon = makeLocalDate(2026, 12, 7, 13, 0);
    const fifth = decidePageLoadGreeting({ now: nextDayAfternoon, storage, randomFn: rng });
    expect(fifth.kind).toBe('time');
    expect(fifth.periodKey).toBe(buildPeriodKey(nextDayAfternoon));
  });

  it('is idempotent within a single page load (StrictMode / re-renders never re-roll)', () => {
    const storage = createMemoryStorage();
    const morning = makeLocalDate(2026, 12, 6, 9, 0);

    // Seed first open so next load is creative
    decidePageLoadGreeting({ now: morning, storage });
    persistPageLoadGreeting(storage);

    resetPageLoadGreetingForTests();
    const a = decidePageLoadGreeting({ now: morning, storage, randomFn: () => 0.1 });
    const b = decidePageLoadGreeting({ now: morning, storage, randomFn: () => 0.9 });
    expect(a).toBe(b);
    expect(a.template).toBe(b.template);
    expect(a.creativeIndex).toBe(b.creativeIndex);

    // Calling persist twice is a no-op the second time
    persistPageLoadGreeting(storage);
    const savedOnce = storage.dump(GREETING_STORAGE_KEY);
    persistPageLoadGreeting(storage);
    expect(storage.dump(GREETING_STORAGE_KEY)).toBe(savedOnce);
  });

  it('shuffle bag has no repeats until empty, never repeats across reshuffle boundary, and uses only eligible lines', () => {
    const periods: Array<{ period: DayPeriod; hour: number }> = [
      { period: 'morning', hour: 7 },
      { period: 'afternoon', hour: 14 },
      { period: 'evening', hour: 19 },
      { period: 'night', hour: 22 },
      { period: 'midnight', hour: 2 },
    ];

    for (const { period, hour } of periods) {
      const storage = createMemoryStorage();
      const rng = createSeededRandom(hour * 101 + 13);
      const now = makeLocalDate(2026, 12, 6, hour, 15);
      const eligible = new Set(getEligibleCreativeIndices(period));

      // Consume first open (time-based)
      resetPageLoadGreetingForTests();
      decidePageLoadGreeting({ now, storage, randomFn: rng });
      persistPageLoadGreeting(storage);

      // Draw 3 full bags worth of creative greetings
      let prevIdx: number | null = null;
      for (let cycle = 0; cycle < 3; cycle++) {
        const seenInCycle = new Set<number>();
        for (let i = 0; i < eligible.size; i++) {
          resetPageLoadGreetingForTests();
          const d = decidePageLoadGreeting({ now, storage, randomFn: rng });
          persistPageLoadGreeting(storage);
          expect(d.kind).toBe('creative');
          expect(d.creativeIndex).not.toBeNull();
          const idx = d.creativeIndex!;
          expect(eligible.has(idx), `${period} drew ineligible index ${idx}`).toBe(true);
          expect(seenInCycle.has(idx), `${period} repeated index ${idx} within bag`).toBe(false);
          expect(idx, `${period} repeated index ${idx} consecutively`).not.toBe(prevIdx);
          seenInCycle.add(idx);
          prevIdx = idx;
        }
        expect(seenInCycle.size).toBe(eligible.size);
      }
    }
  });

  it('prevents immediate repeat across reshuffle even with adversarial constant RNG', () => {
    const storage = createMemoryStorage();
    const now = makeLocalDate(2026, 12, 6, 14, 0); // afternoon
    const constantZero = () => 0;

    // 1st open
    decidePageLoadGreeting({ now, storage, randomFn: constantZero });
    persistPageLoadGreeting(storage);

    const eligibleCount = getEligibleCreativeIndices('afternoon').length;
    let prev: number | null = null;
    for (let i = 0; i < eligibleCount * 2 + 5; i++) {
      resetPageLoadGreetingForTests();
      const d = decidePageLoadGreeting({ now, storage, randomFn: constantZero });
      persistPageLoadGreeting(storage);
      expect(d.creativeIndex).not.toBe(prev);
      prev = d.creativeIndex;
    }
  });

  it('handles name fallbacks, override, trimming, and 24-character cap', () => {
    expect(extractFirstName('Alex Mercer', 'alex@example.com', '  Captain  ')).toBe('Captain');
    expect(extractFirstName('  Priya Sharma ', 'priya@example.com', '')).toBe('Priya');
    expect(extractFirstName('', 'ravi.kumar@example.com', '')).toBe('Ravi');
    expect(extractFirstName(null, 'harrish@gmail.com', null)).toBe('Harrish');
    expect(extractFirstName(null, null, '')).toBe('there');
    expect(extractFirstName('   ', '   ', '   ')).toBe('there');

    const longName = 'Alexanderthegreatsecondsonofmacedon';
    expect(extractFirstName(longName, null, null).length).toBe(MAX_GREETING_NAME_LENGTH);
    expect(extractFirstName(null, null, longName).length).toBe(MAX_GREETING_NAME_LENGTH);
    expect(extractFirstName(null, `${longName}@example.com`, null).length).toBe(
      MAX_GREETING_NAME_LENGTH,
    );
  });

  it('falls back safely without throwing when localStorage is corrupted, missing, or throws', () => {
    const now = makeLocalDate(2026, 12, 6, 10, 0);

    // Null storage -> time-based greeting
    const noStore = decidePageLoadGreeting({ now, storage: null });
    expect(noStore.kind).toBe('time');
    expect(() => persistPageLoadGreeting(null)).not.toThrow();

    // Throwing storage -> time-based greeting, never throws
    resetPageLoadGreetingForTests();
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const threw = decidePageLoadGreeting({ now, storage: throwingStorage });
    expect(threw.kind).toBe('time');
    expect(() => persistPageLoadGreeting(throwingStorage)).not.toThrow();

    // Corrupted JSON -> recovers cleanly as first open
    resetPageLoadGreetingForTests();
    const corrupt = createMemoryStorage({ [GREETING_STORAGE_KEY]: '{not valid json' });
    const recovered = decidePageLoadGreeting({ now, storage: corrupt });
    expect(recovered.kind).toBe('time');
    expect(() => persistPageLoadGreeting(corrupt)).not.toThrow();

    // Wrong version / invalid bag entries -> recovers cleanly
    resetPageLoadGreetingForTests();
    const wrongVer = createMemoryStorage({
      [GREETING_STORAGE_KEY]: JSON.stringify({
        v: 99,
        lastPeriodKey: buildPeriodKey(now),
        bag: [999, -1, 'bad'],
        lastIndex: 'oops',
      }),
    });
    expect(decidePageLoadGreeting({ now, storage: wrongVer }).kind).toBe('time');

    // Valid version with corrupted bag entries -> filters them out and reshuffles safely
    resetPageLoadGreetingForTests();
    const badBag = createMemoryStorage({
      [GREETING_STORAGE_KEY]: JSON.stringify({
        v: 1,
        lastPeriodKey: buildPeriodKey(now),
        bag: [999, -3, 1.5, 'x'],
        lastIndex: 999,
      }),
    });
    const drawn = decidePageLoadGreeting({ now, storage: badBag });
    expect(drawn.kind).toBe('creative');
    expect(drawn.creativeIndex).toBeGreaterThanOrEqual(0);
    expect(drawn.creativeIndex).toBeLessThan(30);
  });
});
