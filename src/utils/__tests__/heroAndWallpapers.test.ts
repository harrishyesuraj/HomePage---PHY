import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import {
  extractFirstName,
  formatClockTime,
  getGreetingSubline,
  getTimeGreeting,
} from '../greeting';
import {
  computeScrollScrimOpacity,
  deriveThemeFromPalette,
  evaluateHeroContrast,
  extractPaletteFromRgbSamples,
  getContrastRatio,
} from '../themeColors';
import {
  addPinnedShortcutItem,
  buildV3AppearanceFromLegacy,
  buildWallpaperCacheKey,
  canAddSyncedWallpaper,
  compressWithQualitySteps,
  computeResizeDimensions,
  extractImagesFromThemeArchive,
  MAX_CUSTOM_THEMES,
  MAX_PINNED_SHORTCUTS,
  MAX_SYNCED_WALLPAPER_BYTES,
  MAX_SYNCED_WALLPAPERS,
  parseLibraryManifest,
  pickRotatedWallpaper,
  reorderPinnedShortcuts,
  resolveEffectiveWallpaper,
  saveCustomThemeList,
  stripCrxHeader,
  validatePinnedShortcutInput,
} from '../wallpaperUtils';
import { buildDefaultAppearance, THEME_PRESETS, WALLPAPER_PRESETS } from '../../data/themePresets';
import {
  isAllowedImageContentType,
  validateWallpaperImportUrlSyntax,
} from '../../../api/_lib/wallpaperImport';
import type { PinnedShortcut, SavedCustomTheme } from '../../types';

describe('Hero Greeting & Clock utilities', () => {
  it('maps time-of-day greeting boundaries accurately in English', () => {
    expect(getTimeGreeting(4, 'en')).toBe('Good night');
    expect(getTimeGreeting(5, 'en')).toBe('Good morning');
    expect(getTimeGreeting(11, 'en')).toBe('Good morning');
    expect(getTimeGreeting(12, 'en')).toBe('Good afternoon');
    expect(getTimeGreeting(16, 'en')).toBe('Good afternoon');
    expect(getTimeGreeting(17, 'en')).toBe('Good evening');
    expect(getTimeGreeting(20, 'en')).toBe('Good evening');
    expect(getTimeGreeting(21, 'en')).toBe('Good night');
    expect(getTimeGreeting(0, 'en')).toBe('Good night');
  });

  it('supports Tamil greeting localization', () => {
    expect(getTimeGreeting(8, 'ta')).toContain('வணக்கம்');
    expect(getTimeGreeting(14, 'ta')).toContain('வணக்கம்');
    expect(getTimeGreeting(18, 'ta')).toContain('வணக்கம்');
    expect(getTimeGreeting(22, 'ta')).toContain('இரவு');
  });

  it('extracts first name with override -> displayName -> email prefix -> fallback', () => {
    expect(extractFirstName('Alex Mercer', 'alex@example.com', 'Captain')).toBe('Captain');
    expect(extractFirstName('Priya Sharma', 'priya@example.com', '')).toBe('Priya');
    expect(extractFirstName('', 'ravi.kumar@example.com', '')).toBe('Ravi');
    expect(extractFirstName(null, null, '')).toBe('there');
  });

  it('returns stable subline text for a given index', () => {
    const first = getGreetingSubline(1, 'en');
    expect(first.length).toBeGreaterThan(0);
    expect(getGreetingSubline(1, 'en')).toBe(first);
    expect(getGreetingSubline(2, 'ta').length).toBeGreaterThan(0);
  });

  it('formats 12h and 24h clock strings with optional seconds', () => {
    const sample = new Date(2026, 11, 6, 15, 7, 9);
    expect(formatClockTime(sample, '24h', false)).toContain('15:07');
    expect(formatClockTime(sample, '24h', true)).toContain('15:07:09');
    expect(formatClockTime(sample, '12h', false)).toMatch(/3:07/);
  });
});

describe('Theme Catalog, Palette Extraction, Contrast & Scroll Scrim', () => {
  it('provides at least 12 royalty-free wallpaper and theme presets', () => {
    expect(WALLPAPER_PRESETS.length).toBeGreaterThanOrEqual(12);
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(12);
  });

  it('extracts dominant color and up to 5 swatches from RGB samples', () => {
    const samples = [
      ...Array.from({ length: 40 }, () => ({ r: 16, g: 34, b: 84 })),
      ...Array.from({ length: 25 }, () => ({ r: 99, g: 102, b: 241 })),
      ...Array.from({ length: 15 }, () => ({ r: 56, g: 189, b: 248 })),
    ];
    const { dominantColor, swatches } = extractPaletteFromRgbSamples(samples);
    expect(dominantColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(swatches.length).toBeGreaterThanOrEqual(1);
    expect(swatches.length).toBeLessThanOrEqual(5);
    const derived = deriveThemeFromPalette(dominantColor, swatches);
    expect(derived.accentHex).toMatch(/^#[0-9a-f]{6}$/);
    expect(derived.surfaceTint).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('auto-increases scrim when forced light text sits on a bright wallpaper', () => {
    const res = evaluateHeroContrast('#f1f5f9', 'light', 0);
    expect(res.meetsWcagAa).toBe(false);
    expect(res.recommendedMinScrim).toBeGreaterThan(0.3);
    expect(res.warning).toBeTruthy();

    // Dark text on bright wallpaper in auto mode passes WCAG AA directly
    const autoLight = evaluateHeroContrast('#f1f5f9', 'auto', 0);
    expect(autoLight.isDarkText).toBe(true);
    expect(autoLight.meetsWcagAa).toBe(true);
    expect(getContrastRatio('#f8fafc', '#06080d')).toBeGreaterThan(15);
  });

  it('maps scroll position to clamped scrim opacity respecting minAutoScrim', () => {
    expect(computeScrollScrimOpacity(0, 1000, 0)).toBe(0);
    expect(computeScrollScrimOpacity(0, 1000, 0.25)).toBe(0.25);
    const mid = computeScrollScrimOpacity(500, 1000, 0);
    expect(mid).toBeGreaterThan(0.1);
    expect(mid).toBeLessThanOrEqual(0.55);
    expect(computeScrollScrimOpacity(2000, 1000, 0)).toBeLessThanOrEqual(0.55);
  });
});

describe('Wallpaper Resize, Compression, Limits & Cache Keys', () => {
  it('resizes preserving aspect ratio and never upscales smaller images', () => {
    expect(computeResizeDimensions(3840, 2160, 1920)).toEqual({ width: 1920, height: 1080 });
    expect(computeResizeDimensions(1200, 800, 1920)).toEqual({ width: 1200, height: 800 });
    expect(computeResizeDimensions(1600, 3200, 1920)).toEqual({ width: 960, height: 1920 });
  });

  it('steps down quality iteratively until encoded size <= 700 KB', async () => {
    const mockEncode = async (quality: number) => {
      const size = Math.round(quality * 1_100_000);
      return new Blob([new Uint8Array(size)], { type: 'image/webp' });
    };
    const res = await compressWithQualitySteps(mockEncode, MAX_SYNCED_WALLPAPER_BYTES);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bytes).toBeLessThanOrEqual(MAX_SYNCED_WALLPAPER_BYTES);
      expect(res.quality).toBeLessThan(0.86);
    }
  });

  it('returns too-large gracefully when even minimum quality exceeds cap', async () => {
    const alwaysHuge = async () => new Blob([new Uint8Array(900_000)], { type: 'image/webp' });
    const res = await compressWithQualitySteps(alwaysHuge, MAX_SYNCED_WALLPAPER_BYTES);
    expect(res.ok).toBe(false);
    if ('reason' in res) {
      expect(res.reason).toBe('too-large');
    }
  });

  it('enforces max 8 synced wallpapers per account', () => {
    expect(MAX_SYNCED_WALLPAPERS).toBe(8);
    expect(canAddSyncedWallpaper(0).allowed).toBe(true);
    expect(canAddSyncedWallpaper(7).allowed).toBe(true);
    expect(canAddSyncedWallpaper(8).allowed).toBe(false);
  });

  it('invalidates IndexedDB cache key when updatedAt changes', () => {
    const k1 = buildWallpaperCacheKey('wp_abc', 1700000001000);
    const k2 = buildWallpaperCacheKey('wp_abc', 1700000002000);
    expect(k1).not.toBe(k2);
  });
});

describe('Library Manifest, CRX/ZIP Theme Import & URL Safety', () => {
  it('parses valid library manifest entries, ignores malformed ones, and caps at 40', () => {
    const many = Array.from({ length: 45 }, (_, i) => ({
      id: `item-${i}`,
      title: `Wall ${i}`,
      category: 'Nature',
      dominantColor: '#112233',
      thumb: `/wallpapers/library/item-${i}.webp`,
      preview: `/wallpapers/library/item-${i}.webp`,
      sources: {
        '1280': `/wallpapers/library/item-${i}.webp`,
        '1920': `/wallpapers/library/item-${i}.webp`,
        '2560': `/wallpapers/library/item-${i}.webp`,
      },
    }));
    const parsed = parseLibraryManifest({
      version: 1,
      items: [{ bad: true }, ...many],
    });
    expect(parsed.items.length).toBe(40);
    expect(parsed.items[0].id).toBe('item-0');
  });

  it('strips CRX2 and CRX3 headers to locate the embedded ZIP payload', () => {
    const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    // CRX3: "Cr24" + version(3) + headerLen(4) + 4 dummy header bytes + zip
    const crx3 = new Uint8Array(12 + 4 + zipBytes.length);
    crx3.set([0x43, 0x72, 0x32, 0x34]); // Cr24
    const view3 = new DataView(crx3.buffer);
    view3.setUint32(4, 3, true);
    view3.setUint32(8, 4, true);
    crx3.set(zipBytes, 16);
    expect(Array.from(stripCrxHeader(crx3).slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    // CRX2: "Cr24" + version(2) + pubKeyLen(2) + sigLen(2) + 4 dummy bytes + zip
    const crx2 = new Uint8Array(16 + 4 + zipBytes.length);
    crx2.set([0x43, 0x72, 0x32, 0x34]);
    const view2 = new DataView(crx2.buffer);
    view2.setUint32(4, 2, true);
    view2.setUint32(8, 2, true);
    view2.setUint32(12, 2, true);
    crx2.set(zipBytes, 20);
    expect(Array.from(stripCrxHeader(crx2).slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  it('extracts only safe raster images from a ZIP archive and filters out scripts/SVGs', async () => {
    const zip = new JSZip();
    zip.file('images/bg.png', new Uint8Array(2048));
    zip.file('background.js', 'alert(1)');
    zip.file('__MACOSX/._bg.png', new Uint8Array(2048));
    zip.file('vector.svg', '<svg></svg>');
    const buf = await zip.generateAsync({ type: 'uint8array' });
    const extracted = await extractImagesFromThemeArchive(buf);
    expect(extracted.map((e) => e.path)).toEqual(['images/bg.png']);
  });

  it('validates wallpaper import URLs strictly (https only, blocks private/loopback/metadata)', () => {
    expect(validateWallpaperImportUrlSyntax('https://images.unsplash.com/photo.jpg').hostname).toBe(
      'images.unsplash.com',
    );
    expect(() => validateWallpaperImportUrlSyntax('http://example.com/a.jpg')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://localhost/a.jpg')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://127.0.0.1/a.jpg')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://10.0.0.1/a.jpg')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://169.254.169.254/latest')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://172.16.5.1/a.jpg')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://192.168.1.5/a.jpg')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://[::1]/a.jpg')).toThrow();
    expect(() => validateWallpaperImportUrlSyntax('https://user:pass@example.com/a.jpg')).toThrow();

    expect(isAllowedImageContentType('image/webp; charset=utf-8')).toBe('image/webp');
    expect(isAllowedImageContentType('image/svg+xml')).toBeNull();
    expect(isAllowedImageContentType('text/html')).toBeNull();
  });
});

describe('Pinned Shortcuts, Rotation, Override Fallback & Custom Themes', () => {
  it('validates https-only shortcuts, prevents duplicates, reorders, and enforces 40 cap', () => {
    expect(validatePinnedShortcutInput('GitHub', 'http://github.com').ok).toBe(false);
    expect(validatePinnedShortcutInput('GitHub', 'github.com').ok).toBe(true);

    const r1 = addPinnedShortcutItem([], { id: '1', title: 'GitHub', url: 'https://github.com' });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    const dup = addPinnedShortcutItem(r1.next, {
      id: '2',
      title: 'GitHub Copy',
      url: 'https://github.com/',
    });
    expect(dup.ok).toBe(false);

    const r2 = addPinnedShortcutItem(r1.next, { id: '2', title: 'Docs', url: 'https://docs.dev' });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    const moved = reorderPinnedShortcuts(r2.next, 0, 1);
    expect(moved.map((s) => s.id)).toEqual(['2', '1']);
    expect(moved.map((s) => s.order)).toEqual([0, 1]);

    const fullList: PinnedShortcut[] = Array.from({ length: MAX_PINNED_SHORTCUTS }, (_, i) => ({
      id: `s${i}`,
      title: `Site ${i}`,
      url: `https://site${i}.example.com`,
      iconUrl: '',
      order: i,
    }));
    expect(
      addPinnedShortcutItem(fullList, { id: 'overflow', title: 'Extra', url: 'https://extra.dev' })
        .ok,
    ).toBe(false);
  });

  it('rotates deterministically for daily mode and avoids immediate repeat on new-tab', () => {
    const current = { type: 'preset' as const, id: WALLPAPER_PRESETS[0].id };
    expect(
      pickRotatedWallpaper({
        mode: 'off',
        pool: 'presets',
        current,
        favorites: [],
        libraryItems: [],
        dateKey: '2026-12-06',
      }),
    ).toEqual(current);

    const d1 = pickRotatedWallpaper({
      mode: 'daily',
      pool: 'presets',
      current,
      favorites: [],
      libraryItems: [],
      dateKey: '2026-12-06',
    });
    const d2 = pickRotatedWallpaper({
      mode: 'daily',
      pool: 'presets',
      current,
      favorites: [],
      libraryItems: [],
      dateKey: '2026-12-06',
    });
    expect(d1).toEqual(d2);

    const next = pickRotatedWallpaper({
      mode: 'new-tab',
      pool: 'presets',
      current,
      favorites: [],
      libraryItems: [],
      dateKey: '2026-12-06',
      randomFn: () => 0,
    });
    expect(next).not.toEqual(current);
  });

  it('applies per-device override and falls back with a notice when wallpaper is missing', () => {
    const base = buildDefaultAppearance();
    const overrideRes = resolveEffectiveWallpaper({
      syncedAppearance: base,
      useDeviceOverride: true,
      deviceOverrideChoice: { type: 'solid', color: '#111827' },
      availableSyncedIds: new Set(),
      availableDeviceIds: new Set(),
      availableLibraryIds: new Set(),
      syncedLoaded: true,
      deviceLoaded: true,
      libraryLoaded: true,
    });
    expect(overrideRes.choice).toEqual({ type: 'solid', color: '#111827' });
    expect(overrideRes.missingNotice).toBeNull();

    const missingSynced = resolveEffectiveWallpaper({
      syncedAppearance: { ...base, wallpaper: { type: 'synced', id: 'wp_deleted' } },
      useDeviceOverride: false,
      deviceOverrideChoice: null,
      availableSyncedIds: new Set(),
      availableDeviceIds: new Set(),
      availableLibraryIds: new Set(),
      syncedLoaded: true,
      deviceLoaded: true,
      libraryLoaded: true,
    });
    expect(missingSynced.isFallback).toBe(true);
    expect(missingSynced.missingNotice).toContain('deleted');
  });

  it('caps saved custom themes at 10 and supports legacy v2->v3 appearance migration', () => {
    const base = buildDefaultAppearance();
    const existing: SavedCustomTheme[] = Array.from({ length: MAX_CUSTOM_THEMES }, (_, i) => ({
      id: `ct_${i}`,
      name: `Theme ${i}`,
      baseThemeId: base.selectedThemeId,
      wallpaper: base.wallpaper,
      palette: base.palette,
      glass: base.glass,
      adjustments: base.adjustments,
      createdAt: i,
      updatedAt: i,
    }));
    const overflow = saveCustomThemeList(existing, {
      id: 'ct_new',
      name: 'Eleventh',
      baseThemeId: base.selectedThemeId,
      wallpaper: base.wallpaper,
      palette: base.palette,
      glass: base.glass,
      adjustments: base.adjustments,
      createdAt: 99,
      updatedAt: 99,
    });
    expect(overflow.ok).toBe(false);

    const migrated = buildV3AppearanceFromLegacy({
      wallpaperPreset: 'aurora',
      glassOpacity: 80,
    });
    expect(migrated.glass.opacity).toBe(80);
    expect(migrated.selectedThemeId).toBeTruthy();
  });
});

describe('Firestore security rules constraints for synced wallpapers & shortcuts', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('enforces owner-only access, list: if false on full wallpapers, byte/string caps, and 8-wallpaper limit', () => {
    expect(rulesText).toContain('match /wallpaperMeta/{wallpaperId}');
    expect(rulesText).toContain('match /wallpapers/{wallpaperId}');
    expect(rulesText).toContain('allow list: if false;');
    expect(rulesText).toContain('716800');
    expect(rulesText).toContain('980000');
    expect(rulesText).toContain('syncedWallpaperIds.size() <= 8');
    expect(rulesText).toContain('https://');
  });
});
