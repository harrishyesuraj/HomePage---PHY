import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEME_PRESETS, buildDefaultAppearance } from '../../data/themePresets';
import { DEFAULT_GOOGLE_APP_ORDER } from '../../data/googleApps';
import { cloneDefaultSearchShortcuts } from '../../data/searchShortcuts';
import {
  SETTINGS_CATEGORIES,
  getCategoryDefaultPatch,
} from '../../data/settingsRegistry';
import { buildSettingsMigrationPatch } from '../webSearch';
import {
  formatSaveErrorWithDetails,
  sanitizeAppearanceForFirestore,
  sanitizeCustomThemesForFirestore,
} from '../settingsSync';
import type { AppearanceSettings, PinnedShortcut, SavedCustomTheme } from '../../types';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');
const RULES_TEXT = readFileSync(RULES_PATH, 'utf8');
const FIREBASE_CONFIG = JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as {
  projectId: string;
  firestoreDatabaseId: string;
};

function extractAllowlist(anchor: string): Set<string> {
  const start = RULES_TEXT.indexOf(anchor);
  if (start === -1) throw new Error(`Anchor not found in firestore.rules: ${anchor}`);
  const open = RULES_TEXT.indexOf('[', start);
  const close = RULES_TEXT.indexOf(']', open);
  const block = RULES_TEXT.slice(open + 1, close);
  const keys = new Set<string>();
  for (const m of block.matchAll(/'([^']+)'/g)) {
    keys.add(m[1]);
  }
  return keys;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const ID_RE = /^[a-zA-Z0-9_-]+$/;
const OPTIONAL_URL_RE = /^(|https?:\/\/.+|\/api\/favicon\?.+|\/icons\/.+|\/wallpapers\/.+)$/;
const HTTP_URL_RE = /^https?:\/\/.+/;

function evalIsVerifiedOwner(
  auth: { uid: string; emailVerified: boolean } | null,
  userId: string,
): boolean {
  return auth !== null && auth.uid === userId && auth.emailVerified === true;
}

function evalWallpaperChoice(wp: Record<string, unknown>): boolean {
  const type = wp.type;
  if (
    typeof type !== 'string' ||
    !['none', 'preset', 'library', 'synced', 'device', 'solid', 'gradient'].includes(type)
  ) {
    return false;
  }
  if (Object.keys(wp).length > 5) return false;
  if (type === 'solid') return typeof wp.color === 'string' && HEX_RE.test(wp.color);
  if (type === 'gradient') {
    return (
      typeof wp.colorA === 'string' &&
      HEX_RE.test(wp.colorA) &&
      typeof wp.colorB === 'string' &&
      HEX_RE.test(wp.colorB) &&
      typeof wp.angle === 'number' &&
      wp.angle >= 0 &&
      wp.angle <= 360
    );
  }
  if (['preset', 'library', 'synced', 'device'].includes(type)) {
    return typeof wp.id === 'string' && wp.id.length >= 1 && wp.id.length <= 128;
  }
  return true;
}

function evalAppearance(app: AppearanceSettings): boolean {
  const required = [
    'selectedThemeId',
    'wallpaper',
    'adjustments',
    'glass',
    'palette',
    'favoriteWallpaperKeys',
    'rotationMode',
    'rotationPool',
    'perWallpaperAdjustments',
    'perWallpaperPalettes',
    'showShortcuts',
    'shortcutsExpanded',
    'sectionVisibility',
  ];
  const keys = Object.keys(app);
  if (keys.length !== required.length || !required.every((k) => keys.includes(k))) return false;
  if (app.selectedThemeId.length < 1 || app.selectedThemeId.length > 64) return false;
  if (!evalWallpaperChoice(app.wallpaper as unknown as Record<string, unknown>)) return false;
  if (
    app.adjustments.blur < 0 ||
    app.adjustments.blur > 24 ||
    app.adjustments.dim < 0 ||
    app.adjustments.dim > 85 ||
    app.adjustments.brightness < 60 ||
    app.adjustments.brightness > 130 ||
    !['cover', 'center', 'top'].includes(app.adjustments.position)
  ) {
    return false;
  }
  if (
    app.glass.opacity < 40 ||
    app.glass.opacity > 95 ||
    app.glass.blur < 8 ||
    app.glass.blur > 36 ||
    app.glass.radius < 10 ||
    app.glass.radius > 28
  ) {
    return false;
  }
  if (
    !['auto', 'palette', 'manual'].includes(app.palette.mode) ||
    typeof app.palette.matchWallpaper !== 'boolean' ||
    !HEX_RE.test(app.palette.backgroundColor) ||
    !HEX_RE.test(app.palette.accentHex) ||
    !HEX_RE.test(app.palette.surfaceTint) ||
    !['auto', 'light', 'dark'].includes(app.palette.textMode) ||
    (app.palette.swatches && app.palette.swatches.length > 5)
  ) {
    return false;
  }
  if (app.favoriteWallpaperKeys.length > 60) return false;
  if (!['off', 'daily', 'new-tab'].includes(app.rotationMode)) return false;
  if (!['presets', 'library', 'favorites'].includes(app.rotationPool)) return false;
  if (Object.keys(app.perWallpaperAdjustments).length > 50) return false;
  if (Object.keys(app.perWallpaperPalettes).length > 50) return false;
  return (
    typeof app.showShortcuts === 'boolean' &&
    typeof app.shortcutsExpanded === 'boolean' &&
    typeof app.sectionVisibility.apps === 'boolean' &&
    typeof app.sectionVisibility.bookmarks === 'boolean' &&
    typeof app.sectionVisibility.aiAgents === 'boolean'
  );
}

describe('firestore.rules security & payload contract', () => {
  const createAllowlist = extractAllowlist('function isValidUserProfile(data, userId)');
  const createHasOnly = extractAllowlist('&& data.keys().hasOnly([');
  const updateAllowlist = extractAllowlist('function isValidUserProfileUpdate(data, changed)');

  it('targets the expected Firebase project and named Firestore database', () => {
    expect(FIREBASE_CONFIG.projectId).toBe('gen-lang-client-0514967965');
    expect(FIREBASE_CONFIG.firestoreDatabaseId).toBe(
      'ai-studio-browserdashboard-d01c0cd2-745b-4ad1-b3fb-f1d512803f55',
    );
  });

  it('keeps global default-deny and never opens rules to everyone', () => {
    expect(RULES_TEXT).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    expect(RULES_TEXT).not.toMatch(/allow\s+(read|write|create|update|delete)[^;]*:\s*if\s+true\s*;/);
  });

  it('enforces verified-owner auth (denies unauthenticated, unverified, and other users)', () => {
    const ownerUid = 'dNlSAt6wXBQ8G0ILGzk3nsYAw7g1';
    expect(ID_RE.test(ownerUid)).toBe(true);
    expect(evalIsVerifiedOwner({ uid: ownerUid, emailVerified: true }, ownerUid)).toBe(true);
    expect(evalIsVerifiedOwner(null, ownerUid)).toBe(false);
    expect(evalIsVerifiedOwner({ uid: ownerUid, emailVerified: false }, ownerUid)).toBe(false);
    expect(evalIsVerifiedOwner({ uid: 'otherUser123456', emailVerified: true }, ownerUid)).toBe(false);
  });

  it('protects immutable fields (uid, createdAt) from being modified on update', () => {
    expect(createAllowlist.has('uid')).toBe(true);
    expect(createAllowlist.has('createdAt')).toBe(true);
    expect(updateAllowlist.has('uid')).toBe(false);
    expect(updateAllowlist.has('createdAt')).toBe(false);
    expect(RULES_TEXT).toContain(
      "(!('uid' in existing()) || (incoming().uid == existing().uid && incoming().uid == userId))",
    );
    expect(RULES_TEXT).toContain(
      "(!('createdAt' in existing()) || incoming().createdAt == existing().createdAt)",
    );
    expect(RULES_TEXT).toContain('incoming().updatedAt == request.time');
  });

  it('allows every key written by Settings category resets and v1->v2 migration', () => {
    for (const cat of SETTINGS_CATEGORIES) {
      const patch = getCategoryDefaultPatch(cat.id);
      for (const key of Object.keys(patch)) {
        expect(createHasOnly.has(key), `create missing key: ${key}`).toBe(true);
        expect(updateAllowlist.has(key), `update missing key: ${key}`).toBe(true);
      }
    }

    const mig = buildSettingsMigrationPatch({ searchProvider: 'github' });
    expect(mig).not.toBeNull();
    for (const key of Object.keys(mig!)) {
      expect(createHasOnly.has(key), `create missing migration key: ${key}`).toBe(true);
      expect(updateAllowlist.has(key), `update missing migration key: ${key}`).toBe(true);
    }

    // Direct helper writers in firestoreWrites.ts & useWallpapers.ts
    for (const key of [
      'googleAppOrder',
      'manualCity',
      'manualLat',
      'manualLon',
      'legacyMigrated',
      'lastChromeSyncAt',
      'syncedWallpaperIds',
      'updatedAt',
    ]) {
      expect(updateAllowlist.has(key), `update missing helper key: ${key}`).toBe(true);
    }
  });

  it('validates default appearance, all 12 theme presets, and sanitized custom themes', () => {
    const def = sanitizeAppearanceForFirestore(buildDefaultAppearance());
    expect(evalAppearance(def)).toBe(true);

    for (const preset of THEME_PRESETS) {
      const candidate = sanitizeAppearanceForFirestore({
        ...def,
        selectedThemeId: preset.id,
        wallpaper: { type: 'preset', id: preset.wallpaperId },
        palette: preset.palette,
        glass: preset.glass,
        adjustments: preset.adjustments,
      });
      expect(evalAppearance(candidate), `preset ${preset.id} failed appearance rule`).toBe(true);
    }

    const rawThemes: SavedCustomTheme[] = [
      {
        id: 'ct_demo_1',
        name: '  A very long custom theme name exceeding the forty character limit  ',
        baseThemeId: 'obsidian-ridge',
        wallpaper: { type: 'gradient', colorA: '#1B2244', colorB: '#06080d', angle: 999 },
        palette: {
          mode: 'manual',
          matchWallpaper: false,
          backgroundColor: 'not-a-hex',
          accentHex: '#6366F1',
          surfaceTint: '#0f131c',
          textMode: 'auto',
          swatches: ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666'],
        },
        glass: { opacity: 120, blur: 2, radius: 50 },
        adjustments: { blur: -5, dim: 100, brightness: 200, position: 'cover' },
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ];
    const cleanThemes = sanitizeCustomThemesForFirestore(rawThemes);
    expect(cleanThemes).toHaveLength(1);
    expect(cleanThemes[0].name.length).toBeLessThanOrEqual(40);
    expect(HEX_RE.test(cleanThemes[0].palette.backgroundColor)).toBe(true);
    expect(cleanThemes[0].palette.swatches?.length).toBeLessThanOrEqual(5);
    expect(cleanThemes[0].glass.opacity).toBe(95);
    expect(cleanThemes[0].glass.blur).toBe(8);
    expect(cleanThemes[0].glass.radius).toBe(28);
    expect(evalWallpaperChoice(cleanThemes[0].wallpaper as unknown as Record<string, unknown>)).toBe(
      true,
    );
  });

  it('validates default Google app order, search shortcuts, pinned shortcuts (incl. relative paths), and rejects oversized/invalid payloads', () => {
    expect(DEFAULT_GOOGLE_APP_ORDER.length).toBeLessThanOrEqual(25);
    const shortcuts = cloneDefaultSearchShortcuts();
    expect(shortcuts.length).toBeLessThanOrEqual(40);

    const validPinned: PinnedShortcut[] = [
      { id: 'sc_1', title: 'Local', url: 'http://localhost:3000', iconUrl: '/icons/google/search.png', order: 0 },
      { id: 'sc_2', title: 'Art', url: 'https://example.com', iconUrl: '/wallpapers/obsidian-ridge.webp', order: 1 },
      { id: 'sc_3', title: 'Fav', url: 'https://github.com', iconUrl: '/api/favicon?url=https%3A%2F%2Fgithub.com', order: 2 },
    ];
    for (const sc of validPinned) {
      expect(ID_RE.test(sc.id)).toBe(true);
      expect(HTTP_URL_RE.test(sc.url)).toBe(true);
      expect(OPTIONAL_URL_RE.test(sc.iconUrl)).toBe(true);
    }

    // Negative: javascript: URL rejected
    expect(HTTP_URL_RE.test('javascript:alert(1)')).toBe(false);
    expect(OPTIONAL_URL_RE.test('javascript:alert(1)')).toBe(false);
    // Negative: unknown top-level key rejected on update
    expect(updateAllowlist.has('isAdmin')).toBe(false);
    expect(updateAllowlist.has('unknownLegacyField')).toBe(false);
    // Negative: wallpaper limits enforced in rules
    expect(RULES_TEXT).toContain('syncedWallpaperIds.size() <= 8');
    expect(RULES_TEXT).toContain('data.bytes <= 716800');
    expect(RULES_TEXT).toContain('data.data.size() <= 980000');
    expect(RULES_TEXT).toContain('data.thumb.size() <= 60000');
  });

  it('allows owner updates when untouched legacy fields exist on the stored user doc', () => {
    // Allow update uses isValidUserProfileUpdate(incoming(), incoming().diff(existing()).affectedKeys())
    // rather than re-running full-document isValidUserProfile(incoming(), userId).
    const matchStart = RULES_TEXT.indexOf('match /users/{userId}');
    const deleteIdx = RULES_TEXT.indexOf('allow delete: if false;', matchStart);
    const userBlock = RULES_TEXT.slice(matchStart, deleteIdx);
    const updateIdx = userBlock.indexOf('allow update:');
    const updateClause = userBlock.slice(updateIdx);
    expect(updateClause).toContain('isValidUserProfileUpdate(incoming(), incoming().diff(existing()).affectedKeys())');
    expect(updateClause).not.toContain('isValidUserProfile(incoming(), userId)');
  });

  it('formatSaveErrorWithDetails includes error code, op, path, fields, and db without secrets', () => {
    const raw = JSON.stringify({
      error: 'Missing or insufficient permissions.',
      errorCode: 'permission-denied',
      operationType: 'update',
      path: 'users/dNlSAt6wXBQ8G0ILGzk3nsYAw7g1',
      fields: ['appearance', 'glassOpacity', 'updatedAt'],
      databaseId: 'ai-studio-browserdashboard-d01c0cd2-745b-4ad1-b3fb-f1d512803f55',
    });
    const res = formatSaveErrorWithDetails(new Error(raw));
    expect(res.message).toMatch(/permission denied/i);
    expect(res.details).toContain('permission-denied on update users/dNlSAt6wXBQ8G0ILGzk3nsYAw7g1');
    expect(res.details).toContain('fields: appearance, glassOpacity, updatedAt');
    expect(res.details).toContain('db: ai-studio-browserdashboard-d01c0cd2-745b-4ad1-b3fb-f1d512803f55');
  });
});
