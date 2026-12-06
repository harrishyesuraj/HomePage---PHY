import { describe, expect, it, vi } from 'vitest';
import {
  createDebouncedPatchQueue,
  formatSaveError,
  mergeDefaultsOnlyForMissing,
  sanitizeAppearanceForFirestore,
  shouldAcceptRemoteProfileSnapshot,
} from '../settingsSync';
import { computeScrollTransition } from '../scrollTransition';
import {
  buildInitialCollapsedFolderIds,
  getBookmarksGridClass,
  normalizeBookmarkSortMode,
  resolveInitialBookmarksOpen,
} from '../bookmarksUi';
import {
  buildSettingsPath,
  getCategoryDefaultPatch,
  parseSettingsRoute,
  searchSettingsRegistry,
  SETTINGS_CATEGORY_MAP,
  SETTINGS_REGISTRY,
} from '../../data/settingsRegistry';
import { buildDefaultAppearance } from '../../data/themePresets';

describe('Stage 1 — settingsSync stability & anti-revert guards', () => {
  it('always accepts the first snapshot when no local profile exists yet', () => {
    expect(
      shouldAcceptRemoteProfileSnapshot({
        hasPendingWrites: true,
        fromCache: true,
        remoteUpdatedAt: 1000,
        inFlightCount: 1,
        lastLocalMutationAt: 5000,
        hasLocalProfile: false,
      }),
    ).toBe(true);
  });

  it('rejects cached or pending-write snapshots while a local write is in flight', () => {
    expect(
      shouldAcceptRemoteProfileSnapshot({
        hasPendingWrites: true,
        fromCache: false,
        remoteUpdatedAt: 6000,
        inFlightCount: 1,
        lastLocalMutationAt: 5000,
        hasLocalProfile: true,
      }),
    ).toBe(false);

    expect(
      shouldAcceptRemoteProfileSnapshot({
        hasPendingWrites: false,
        fromCache: true,
        remoteUpdatedAt: 6000,
        inFlightCount: 1,
        lastLocalMutationAt: 5000,
        hasLocalProfile: true,
      }),
    ).toBe(false);
  });

  it('ignores stale cached snapshots older than lastLocalMutationAt after write settles', () => {
    expect(
      shouldAcceptRemoteProfileSnapshot({
        hasPendingWrites: false,
        fromCache: true,
        remoteUpdatedAt: 4500,
        inFlightCount: 0,
        lastLocalMutationAt: 5000,
        hasLocalProfile: true,
      }),
    ).toBe(false);

    expect(
      shouldAcceptRemoteProfileSnapshot({
        hasPendingWrites: false,
        fromCache: false,
        remoteUpdatedAt: 5200,
        inFlightCount: 0,
        lastLocalMutationAt: 5000,
        hasLocalProfile: true,
      }),
    ).toBe(true);
  });

  it('mergeDefaultsOnlyForMissing preserves existing falsy values (false, 0, "")', () => {
    const merged = mergeDefaultsOnlyForMissing(
      { flag: false, count: 0, name: '' },
      { flag: true, count: 42, name: 'Default', added: 'new' },
    );
    expect(merged).toEqual({ flag: false, count: 0, name: '', added: 'new' });
  });

  it('sanitizeAppearanceForFirestore clamps out-of-range values and keeps valid hex', () => {
    const base = buildDefaultAppearance();
    const dirty = {
      ...base,
      adjustments: { blur: 999, dim: -10, brightness: 500, position: 'cover' as const },
      glass: { opacity: 5, blur: 100, radius: 1 },
      palette: { ...base.palette, accentHex: 'not-a-color', swatches: ['#112233', 'bad'] },
    };
    const clean = sanitizeAppearanceForFirestore(dirty);
    expect(clean.adjustments.blur).toBeLessThanOrEqual(24);
    expect(clean.adjustments.dim).toBeGreaterThanOrEqual(0);
    expect(clean.adjustments.brightness).toBeLessThanOrEqual(130);
    expect(clean.glass.opacity).toBeGreaterThanOrEqual(40);
    expect(clean.glass.blur).toBeLessThanOrEqual(36);
    expect(clean.glass.radius).toBeGreaterThanOrEqual(10);
    expect(clean.palette.accentHex).toMatch(/^#[0-9a-f]{6}$/);
    expect(clean.palette.swatches).toEqual(['#112233']);
  });

  it('formatSaveError maps permission-denied, quota, and offline to readable messages', () => {
    expect(formatSaveError(new Error('permission-denied'))).toMatch(/permission denied/i);
    expect(formatSaveError(new Error('resource-exhausted quota'))).toMatch(/quota/i);
    expect(formatSaveError(new Error('unavailable offline'))).toMatch(/offline/i);
  });

  it('createDebouncedPatchQueue merges sequential patches monotonically and flushes immediately', async () => {
    const commits: Array<Record<string, unknown>> = [];
    const queue = createDebouncedPatchQueue<Record<string, unknown>>(async (merged) => {
      commits.push(merged);
    }, 500);

    queue.enqueue({ a: 1, theme: 'first' });
    queue.enqueue({ b: 2, theme: 'second' });
    expect(queue.hasPending()).toBe(true);
    await queue.flush();
    expect(queue.hasPending()).toBe(false);
    expect(commits).toEqual([{ a: 1, b: 2, theme: 'second' }]);
  });

  it('propagates rejection from immediate enqueue so callers can show error toast', async () => {
    const commit = vi.fn().mockRejectedValue(new Error('permission-denied'));
    const queue = createDebouncedPatchQueue<Record<string, unknown>>(commit, 200);
    await expect(queue.enqueue({ x: 1 }, true)).rejects.toThrow('permission-denied');
  });
});

describe('Stage 2 — smooth GPU scroll transition math', () => {
  it('clamps progress to [0, 1] and starts at top with zero shift & full hero opacity', () => {
    const top = computeScrollTransition(0, 1000, 0, false);
    expect(top.progress).toBe(0);
    expect(top.wallpaperShiftPx).toBe(-0);
    expect(top.heroShiftPx).toBe(-0);
    expect(top.heroOpacity).toBe(1);
    expect(top.scrolled).toBe(false);
    expect(top.pastHero).toBe(false);

    const neg = computeScrollTransition(-200, 1000, 0, false);
    expect(neg.progress).toBe(0);
  });

  it('drifts wallpaper at 0.3x scroll speed capped at 28% vh so edges never show', () => {
    const mid = computeScrollTransition(300, 1000, 0, false);
    expect(mid.wallpaperShiftPx).toBe(-90);
    expect(mid.scrolled).toBe(true);

    const deep = computeScrollTransition(5000, 1000, 0, false);
    expect(deep.progress).toBe(1);
    expect(deep.wallpaperShiftPx).toBe(-280);
    expect(deep.heroOpacity).toBe(0);
    expect(deep.pastHero).toBe(true);
    expect(deep.scrimOpacity).toBeGreaterThanOrEqual(0.5);
  });

  it('disables vertical parallax and hero shift under reducedMotion while preserving fade', () => {
    const mid = computeScrollTransition(425, 1000, 0, true);
    expect(mid.wallpaperShiftPx).toBe(0);
    expect(mid.heroShiftPx).toBe(0);
    expect(mid.heroOpacity).toBeLessThan(1);
    expect(mid.heroOpacity).toBeGreaterThan(0);
  });
});

describe('Stage 3 — Bookmarks defaults & Settings Registry', () => {
  it('defaults Bookmarks to closed on every load regardless of remembered value', () => {
    expect(resolveInitialBookmarksOpen(undefined, true)).toBe(false);
    expect(resolveInitialBookmarksOpen('closed', true)).toBe(false);
    expect(resolveInitialBookmarksOpen('remember', true)).toBe(true);
    expect(resolveInitialBookmarksOpen('remember', false)).toBe(false);
    expect(resolveInitialBookmarksOpen('open', false)).toBe(true);
  });

  it('collapses all folders by default when foldersDefault is collapsed', () => {
    const collapsed = buildInitialCollapsedFolderIds(['f1', 'f2'], 'collapsed', true);
    expect(collapsed.has('f1')).toBe(true);
    expect(collapsed.has('f2')).toBe(true);
    expect(collapsed.has('__unfiled__')).toBe(true);

    const expanded = buildInitialCollapsedFolderIds(['f1', 'f2'], 'expanded', true);
    expect(expanded.size).toBe(0);
  });

  it('normalizes sort modes and desktop column grid classes cleanly', () => {
    expect(normalizeBookmarkSortMode('manual')).toBe('custom');
    expect(normalizeBookmarkSortMode('alpha')).toBe('alpha');
    expect(normalizeBookmarkSortMode('recent')).toBe('recent');
    expect(getBookmarksGridClass('2')).toContain('md:grid-cols-2');
    expect(getBookmarksGridClass('4')).toContain('xl:grid-cols-4');
  });

  it('SETTINGS_REGISTRY has unique IDs and every entry belongs to a valid category', () => {
    const ids = new Set<string>();
    for (const entry of SETTINGS_REGISTRY) {
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      expect(SETTINGS_CATEGORY_MAP.has(entry.category)).toBe(true);
    }
  });

  it('parses and builds /settings routes including legacy aliases', () => {
    expect(parseSettingsRoute('/')).toEqual({
      isSettings: false,
      category: 'general',
      hasExplicitCategory: false,
    });
    expect(parseSettingsRoute('/settings')).toEqual({
      isSettings: true,
      category: 'general',
      hasExplicitCategory: false,
    });
    expect(parseSettingsRoute('/settings/wallpaper')).toEqual({
      isSettings: true,
      category: 'wallpaper',
      hasExplicitCategory: true,
    });
    expect(parseSettingsRoute('/settings/widgets').category).toBe('layout');
    expect(parseSettingsRoute('/settings/domain').category).toBe('sync');
    expect(buildSettingsPath('bookmarks')).toBe('/settings/bookmarks');
    expect(buildSettingsPath()).toBe('/settings');
  });

  it('searches settings by title and keyword and builds clean reset patches', () => {
    const hits = searchSettingsRegistry('tamil');
    expect(hits.some((h) => h.category === 'greeting')).toBe(true);

    const bmHits = searchSettingsRegistry('collapsed');
    expect(bmHits.some((h) => h.category === 'bookmarks')).toBe(true);

    const bmReset = getCategoryDefaultPatch('bookmarks');
    expect(bmReset.bookmarksLoadBehavior).toBe('closed');
    expect(bmReset.bookmarksFoldersDefault).toBe('collapsed');
  });
});
