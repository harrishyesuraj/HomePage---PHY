import JSZip from 'jszip';
import type {
  AppearanceSettings,
  LibraryWallpaperItem,
  LibraryWallpaperManifest,
  PinnedShortcut,
  SavedCustomTheme,
  WallpaperChoice,
  WallpaperRotationMode,
  WallpaperRotationPool,
} from '../types';
import {
  buildDefaultAppearance,
  DEFAULT_THEME_ID,
  THEME_PRESET_MAP,
  WALLPAPER_PRESET_MAP,
  WALLPAPER_PRESETS,
} from '../data/themePresets';

export const MAX_SYNCED_WALLPAPERS = 8;
export const MAX_SYNCED_WALLPAPER_BYTES = 700 * 1024; // 700 KB binary cap (well under 1 MiB Firestore doc limit)
export const MAX_SYNCED_THUMB_BYTES = 35 * 1024;      // ~15 KB target, 35 KB hard ceiling
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;     // 10 MB original file limit
export const MAX_IMPORT_URL_BYTES = 4 * 1024 * 1024;  // 4 MB Vercel serverless limit
export const MAX_PINNED_SHORTCUTS = 40;
export const MAX_CUSTOM_THEMES = 10;
export const SETTINGS_VERSION_V3 = 3;

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_ARCHIVE_IMAGE_EXT = /\.(?:jpe?g|png|webp)$/i;

export function buildWallpaperKey(choice: WallpaperChoice): string {
  switch (choice.type) {
    case 'preset':
      return `preset:${choice.id}`;
    case 'library':
      return `library:${choice.id}`;
    case 'synced':
      return `synced:${choice.id}`;
    case 'device':
      return `device:${choice.id}`;
    case 'solid':
      return `solid:${choice.color.toLowerCase()}`;
    case 'gradient':
      return `gradient:${choice.colorA.toLowerCase()}:${choice.colorB.toLowerCase()}:${choice.angle}`;
    case 'none':
      return 'none';
  }
}

export function buildWallpaperCacheKey(id: string, updatedAt: number): string {
  return `${id}::${updatedAt}`;
}

export function canAddSyncedWallpaper(currentCount: number): { allowed: boolean; reason?: string } {
  if (currentCount >= MAX_SYNCED_WALLPAPERS) {
    return {
      allowed: false,
      reason: `You have reached the limit of ${MAX_SYNCED_WALLPAPERS} synced wallpapers. Delete one or save this upload to "This device only".`,
    };
  }
  return { allowed: true };
}

/** Computes target dimensions fitting inside maxLongSide without upscaling. */
export function computeResizeDimensions(
  srcWidth: number,
  srcHeight: number,
  maxLongSide: number,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(srcWidth));
  const h = Math.max(1, Math.round(srcHeight));
  const limit = Math.max(1, Math.round(maxLongSide));
  const longSide = Math.max(w, h);
  if (longSide <= limit) {
    return { width: w, height: h };
  }
  const scale = limit / longSide;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

export interface CompressionStepResult {
  ok: true;
  blob: Blob;
  quality: number;
  bytes: number;
  mime: string;
}

export interface CompressionFailureResult {
  ok: false;
  reason: 'too-large' | 'encode-failed';
  smallestBytes: number;
}

/**
 * Pure iterative quality-stepping compression loop (testable with a mock encoder in Node/Vitest).
 * Lowers quality step by step until encoded bytes <= maxBytes or returns failure.
 */
export async function compressWithQualitySteps(
  encode: (quality: number) => Promise<Blob | null>,
  maxBytes = MAX_SYNCED_WALLPAPER_BYTES,
  qualities: readonly number[] = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38, 0.3],
): Promise<CompressionStepResult | CompressionFailureResult> {
  let smallest = Number.POSITIVE_INFINITY;
  let lastValid: { blob: Blob; quality: number } | null = null;

  for (const q of qualities) {
    const blob = await encode(q);
    if (!blob || blob.size === 0) continue;
    if (blob.size < smallest) {
      smallest = blob.size;
      lastValid = { blob, quality: q };
    }
    if (blob.size <= maxBytes) {
      return {
        ok: true,
        blob,
        quality: q,
        bytes: blob.size,
        mime: blob.type || 'image/webp',
      };
    }
  }

  if (!lastValid) {
    return { ok: false, reason: 'encode-failed', smallestBytes: 0 };
  }
  return { ok: false, reason: 'too-large', smallestBytes: smallest };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image bytes.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image bytes.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlByteLength(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return dataUrl.length;
  const b64 = dataUrl.slice(comma + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/** Browser image resize + encode helper using Canvas. */
export async function processImageFileForStorage(
  file: Blob,
  mode: 'synced' | 'device',
): Promise<
  | {
      ok: true;
      blob: Blob;
      dataUrl?: string;
      thumbDataUrl: string;
      width: number;
      height: number;
      bytes: number;
      mime: string;
    }
  | { ok: false; reason: 'invalid-type' | 'file-too-large' | 'too-large' | 'decode-failed'; message: string }
> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      reason: 'file-too-large',
      message: 'Image exceeds the 10 MB upload limit.',
    };
  }
  if (file.type && !ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      reason: 'invalid-type',
      message: 'Only JPG, PNG, and WebP images are supported.',
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = objectUrl;
    });

    const maxLongSide = mode === 'synced' ? 1920 : 2560;
    const { width, height } = computeResizeDimensions(img.naturalWidth, img.naturalHeight, maxLongSide);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, reason: 'decode-failed', message: 'Canvas unavailable.' };
    }
    ctx.drawImage(img, 0, 0, width, height);

    const encodeAt = (q: number, mime = 'image/webp') =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), mime, q));

    // Generate 320px thumbnail (~15 KB)
    const thumbDims = computeResizeDimensions(img.naturalWidth, img.naturalHeight, 320);
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbDims.width;
    thumbCanvas.height = thumbDims.height;
    const thumbCtx = thumbCanvas.getContext('2d');
    let thumbDataUrl = '';
    if (thumbCtx) {
      thumbCtx.drawImage(img, 0, 0, thumbDims.width, thumbDims.height);
      const thumbBlob = await new Promise<Blob | null>((resolve) =>
        thumbCanvas.toBlob((b) => resolve(b), 'image/webp', 0.68),
      );
      if (thumbBlob) {
        thumbDataUrl = await blobToDataUrl(thumbBlob);
      } else {
        thumbDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
      }
    }

    if (mode === 'device') {
      const blob = (await encodeAt(0.85, 'image/webp')) ?? (await encodeAt(0.85, 'image/jpeg'));
      if (!blob) {
        return { ok: false, reason: 'decode-failed', message: 'Failed to encode image.' };
      }
      return {
        ok: true,
        blob,
        thumbDataUrl,
        width,
        height,
        bytes: blob.size,
        mime: blob.type || 'image/webp',
      };
    }

    // Synced mode: step down WebP quality until <= 700 KB
    let res = await compressWithQualitySteps((q) => encodeAt(q, 'image/webp'), MAX_SYNCED_WALLPAPER_BYTES);
    // If still too large at 1920px, retry at 1440px before asking user for device-only
    if ('reason' in res && res.reason === 'too-large' && Math.max(width, height) > 1440) {
      const smaller = computeResizeDimensions(img.naturalWidth, img.naturalHeight, 1440);
      canvas.width = smaller.width;
      canvas.height = smaller.height;
      ctx.drawImage(img, 0, 0, smaller.width, smaller.height);
      res = await compressWithQualitySteps((q) => encodeAt(q, 'image/webp'), MAX_SYNCED_WALLPAPER_BYTES);
      if (res.ok) {
        const dataUrl = await blobToDataUrl(res.blob);
        return {
          ok: true,
          blob: res.blob,
          dataUrl,
          thumbDataUrl,
          width: smaller.width,
          height: smaller.height,
          bytes: res.bytes,
          mime: res.mime,
        };
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        reason: 'too-large',
        message: 'Could not compress below 700 KB for cloud sync. Choose "This device only" to keep it in full quality.',
      };
    }

    const dataUrl = await blobToDataUrl(res.blob);
    return {
      ok: true,
      blob: res.blob,
      dataUrl,
      thumbDataUrl,
      width,
      height,
      bytes: res.bytes,
      mime: res.mime,
    };
  } catch {
    return { ok: false, reason: 'decode-failed', message: 'Could not read that image file.' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Validates and parses /public/wallpapers/library/manifest.json safely. */
export function parseLibraryManifest(raw: unknown): LibraryWallpaperManifest {
  if (!raw || typeof raw !== 'object') {
    return { version: 1, generatedAt: '', items: [] };
  }
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'number' ? obj.version : 1;
  const generatedAt = typeof obj.generatedAt === 'string' ? obj.generatedAt : '';
  const items: LibraryWallpaperItem[] = [];

  if (Array.isArray(obj.items)) {
    for (const entry of obj.items) {
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      const sources = r.sources as Record<string, unknown> | undefined;
      if (
        typeof r.id === 'string' &&
        typeof r.title === 'string' &&
        typeof r.thumb === 'string' &&
        typeof r.preview === 'string' &&
        sources &&
        typeof sources['1280'] === 'string' &&
        typeof sources['1920'] === 'string' &&
        typeof sources['2560'] === 'string' &&
        r.thumb.startsWith('/') &&
        r.preview.startsWith('/') &&
        sources['1280'].startsWith('/')
      ) {
        items.push({
          id: r.id.slice(0, 64),
          title: r.title.slice(0, 60),
          filename: typeof r.filename === 'string' ? r.filename.slice(0, 120) : r.title,
          width: typeof r.width === 'number' ? r.width : 1920,
          height: typeof r.height === 'number' ? r.height : 1080,
          dominantColor:
            typeof r.dominantColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.dominantColor)
              ? r.dominantColor
              : '#0f131c',
          thumb: r.thumb,
          preview: r.preview,
          sources: {
            '1280': sources['1280'],
            '1920': sources['1920'],
            '2560': sources['2560'],
          },
        });
      }
      if (items.length >= 40) break;
    }
  }

  return { version, generatedAt, items };
}

/**
 * Strips a Chrome extension CRX2 or CRX3 binary header to expose the raw ZIP payload.
 * Returns the original bytes unchanged if it already starts with the PK ZIP signature.
 */
export function stripCrxHeader(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4) {
    throw new Error('Archive file is empty or truncated.');
  }
  // Already a raw ZIP ("PK\x03\x04" or "PK\x05\x06")
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return bytes;
  }
  // Check "Cr24" magic
  if (bytes[0] === 0x43 && bytes[1] === 0x72 && bytes[2] === 0x32 && bytes[3] === 0x34) {
    if (bytes.length < 12) throw new Error('Invalid CRX header.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint32(4, true);

    if (version === 2) {
      if (bytes.length < 16) throw new Error('Invalid CRX2 header.');
      const pubKeyLen = view.getUint32(8, true);
      const sigLen = view.getUint32(12, true);
      const offset = 16 + pubKeyLen + sigLen;
      if (offset >= bytes.length) throw new Error('CRX2 payload offset out of range.');
      return bytes.subarray(offset);
    }

    if (version === 3) {
      const headerLen = view.getUint32(8, true);
      const offset = 12 + headerLen;
      if (offset >= bytes.length) throw new Error('CRX3 payload offset out of range.');
      return bytes.subarray(offset);
    }

    throw new Error(`Unsupported CRX version (${version}).`);
  }

  throw new Error('File is not a valid .zip or .crx Chrome theme package.');
}

export interface ExtractedThemeImage {
  path: string;
  name: string;
  mime: string;
  size: number;
  isLikelyBackground: boolean;
  blob: Blob;
}

function guessImageMime(filePath: string): string | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

/**
 * Safely extracts raster image files (.jpg, .png, .webp) from a .zip or .crx Chrome theme.
 * Never executes any code or parses HTML/SVG. Blocks path traversal entries.
 */
export async function extractImagesFromThemeArchive(
  buffer: ArrayBuffer | Uint8Array,
): Promise<ExtractedThemeImage[]> {
  const raw = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const zipBytes = stripCrxHeader(raw);
  const zip = await JSZip.loadAsync(zipBytes);

  // Best-effort read of manifest.json purely as JSON data to prioritize theme_ntp_background
  let bgHintPath = '';
  const manifestFile = zip.file('manifest.json');
  if (manifestFile && !manifestFile.dir) {
    try {
      const text = await manifestFile.async('string');
      if (text.length <= 200_000) {
        const parsed = JSON.parse(text) as {
          theme?: { images?: Record<string, unknown> };
        };
        const candidate = parsed?.theme?.images?.theme_ntp_background;
        if (typeof candidate === 'string') {
          bgHintPath = candidate.replace(/^\/+/, '').toLowerCase();
        }
      }
    } catch {
      // ignore malformed manifest.json
    }
  }

  const results: ExtractedThemeImage[] = [];
  const entries = Object.values(zip.files);

  for (const entry of entries) {
    if (entry.dir) continue;
    const cleanPath = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (cleanPath.includes('..') || cleanPath.startsWith('__MACOSX/')) continue;
    if (!ALLOWED_ARCHIVE_IMAGE_EXT.test(cleanPath)) continue;

    const mime = guessImageMime(cleanPath);
    if (!mime) continue;

    const u8 = await entry.async('uint8array');
    if (u8.byteLength < 128 || u8.byteLength > MAX_UPLOAD_BYTES) continue;

    const baseName = cleanPath.split('/').pop() || 'image';
    const lower = cleanPath.toLowerCase();
    const isLikelyBackground =
      (bgHintPath !== '' && lower === bgHintPath) ||
      lower.includes('ntp_background') ||
      lower.includes('background') ||
      lower.includes('wallpaper');

    const copy = new Uint8Array(u8.byteLength);
    copy.set(u8);
    results.push({
      path: cleanPath,
      name: baseName.replace(/\.[^.]+$/, '').slice(0, 50),
      mime,
      size: u8.byteLength,
      isLikelyBackground,
      blob: new Blob([copy], { type: mime }),
    });

    if (results.length >= 25) break;
  }

  // Sort likely backgrounds first, then larger images first
  results.sort((a, b) => {
    if (a.isLikelyBackground !== b.isLikelyBackground) {
      return a.isLikelyBackground ? -1 : 1;
    }
    return b.size - a.size;
  });

  return results;
}

/** Deterministic daily / per-new-tab wallpaper rotation picker. */
export function pickRotatedWallpaper(params: {
  mode: WallpaperRotationMode;
  pool: WallpaperRotationPool;
  current: WallpaperChoice;
  favorites: readonly string[];
  libraryItems: readonly LibraryWallpaperItem[];
  dateKey: string; // e.g. "2026-12-06"
  randomFn?: () => number;
}): WallpaperChoice {
  const { mode, pool, current, favorites, libraryItems, dateKey, randomFn = Math.random } = params;
  if (mode === 'off') return current;

  let candidates: WallpaperChoice[] = [];
  if (pool === 'presets') {
    candidates = WALLPAPER_PRESETS.map((p) => ({ type: 'preset', id: p.id }));
  } else if (pool === 'library') {
    candidates = libraryItems.map((l) => ({ type: 'library', id: l.id }));
  } else if (pool === 'favorites') {
    candidates = favorites
      .map((key): WallpaperChoice | null => {
        if (key.startsWith('preset:')) return { type: 'preset', id: key.slice(7) };
        if (key.startsWith('library:')) return { type: 'library', id: key.slice(8) };
        if (key.startsWith('synced:')) return { type: 'synced', id: key.slice(7) };
        if (key.startsWith('device:')) return { type: 'device', id: key.slice(7) };
        return null;
      })
      .filter((x): x is WallpaperChoice => x !== null);
  }

  if (candidates.length === 0) return current;

  if (mode === 'daily') {
    let hash = 2166136261;
    for (let i = 0; i < dateKey.length; i++) {
      hash ^= dateKey.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = (hash >>> 0) % candidates.length;
    return candidates[idx];
  }

  // Every new tab: avoid repeating current when >= 2 candidates exist
  const currentKey = buildWallpaperKey(current);
  const filtered =
    candidates.length > 1
      ? candidates.filter((c) => buildWallpaperKey(c) !== currentKey)
      : candidates;
  const idx = Math.floor(randomFn() * filtered.length) % filtered.length;
  return filtered[idx];
}

export function validatePinnedShortcutInput(
  title: string,
  rawUrl: string,
): { ok: true; title: string; url: string } | { ok: false; error: string } {
  const cleanTitle = title.trim();
  if (!cleanTitle) return { ok: false, error: 'Enter a shortcut name.' };
  if (cleanTitle.length > 40) return { ok: false, error: 'Name must be 40 characters or fewer.' };

  let candidate = rawUrl.trim();
  if (!candidate) return { ok: false, error: 'Enter a URL.' };
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only https:// URLs are allowed for pinned shortcuts.' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { ok: false, error: 'Enter a valid domain (e.g. https://github.com).' };
    }
    return { ok: true, title: cleanTitle.slice(0, 40), url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Enter a valid https:// URL.' };
  }
}

export function reorderPinnedShortcuts(
  list: readonly PinnedShortcut[],
  fromIndex: number,
  toIndex: number,
): PinnedShortcut[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return [...list];
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.map((item, idx) => ({ ...item, order: idx }));
}

export function addPinnedShortcutItem(
  list: readonly PinnedShortcut[],
  input: { id: string; title: string; url: string; iconUrl?: string },
): { ok: true; next: PinnedShortcut[] } | { ok: false; error: string } {
  if (list.length >= MAX_PINNED_SHORTCUTS) {
    return { ok: false, error: `Maximum of ${MAX_PINNED_SHORTCUTS} pinned shortcuts reached.` };
  }
  const validated = validatePinnedShortcutInput(input.title, input.url);
  if ('error' in validated) return { ok: false, error: validated.error };

  const duplicate = list.some((s) => s.url.toLowerCase() === validated.url.toLowerCase());
  if (duplicate) {
    return { ok: false, error: 'This site is already pinned to your home screen.' };
  }
  return {
    ok: true,
    next: [
      ...list,
      {
        id: input.id,
        title: validated.title,
        url: validated.url,
        iconUrl: input.iconUrl ?? '',
        order: list.length,
      },
    ],
  };
}

/**
 * Resolves the effective appearance combining synced account settings with an optional
 * per-device wallpaper override, and detects missing synced/device wallpapers with a fallback notice.
 */
export function resolveEffectiveWallpaper(params: {
  syncedAppearance: AppearanceSettings;
  useDeviceOverride: boolean;
  deviceOverrideChoice: WallpaperChoice | null;
  availableSyncedIds: ReadonlySet<string>;
  availableDeviceIds: ReadonlySet<string>;
  availableLibraryIds: ReadonlySet<string>;
  syncedLoaded: boolean;
  deviceLoaded: boolean;
  libraryLoaded: boolean;
}): {
  choice: WallpaperChoice;
  missingNotice: string | null;
  isFallback: boolean;
} {
  const activeChoice =
    params.useDeviceOverride && params.deviceOverrideChoice
      ? params.deviceOverrideChoice
      : params.syncedAppearance.wallpaper;

  const theme =
    THEME_PRESET_MAP.get(params.syncedAppearance.selectedThemeId) ??
    THEME_PRESET_MAP.get(DEFAULT_THEME_ID)!;
  const fallbackChoice: WallpaperChoice = { type: 'preset', id: theme.wallpaperId };

  if (activeChoice.type === 'preset' && !WALLPAPER_PRESET_MAP.has(activeChoice.id)) {
    return {
      choice: fallbackChoice,
      missingNotice: 'The previously selected preset wallpaper was unavailable. Restored the theme default.',
      isFallback: true,
    };
  }
  if (activeChoice.type === 'synced' && params.syncedLoaded && !params.availableSyncedIds.has(activeChoice.id)) {
    return {
      choice: fallbackChoice,
      missingNotice: 'Your previously selected synced wallpaper was deleted. Restored the theme default.',
      isFallback: true,
    };
  }
  if (activeChoice.type === 'device' && params.deviceLoaded && !params.availableDeviceIds.has(activeChoice.id)) {
    return {
      choice: fallbackChoice,
      missingNotice: 'Your active wallpaper is stored on another device only. Showing the theme default here.',
      isFallback: true,
    };
  }
  if (activeChoice.type === 'library' && params.libraryLoaded && !params.availableLibraryIds.has(activeChoice.id)) {
    return {
      choice: fallbackChoice,
      missingNotice: 'A library wallpaper could not be found in manifest.json. Showing the theme default.',
      isFallback: true,
    };
  }

  return { choice: activeChoice, missingNotice: null, isFallback: false };
}

/** Helper to manage user's up to 10 saved custom themes cleanly (pure, testable). */
export function saveCustomThemeList(
  existing: readonly SavedCustomTheme[],
  newTheme: SavedCustomTheme,
): { ok: true; next: SavedCustomTheme[] } | { ok: false; error: string } {
  const idx = existing.findIndex((t) => t.id === newTheme.id);
  if (idx >= 0) {
    const next = [...existing];
    next[idx] = { ...newTheme, name: newTheme.name.trim().slice(0, 40) || 'My theme' };
    return { ok: true, next };
  }
  if (existing.length >= MAX_CUSTOM_THEMES) {
    return { ok: false, error: `You can save up to ${MAX_CUSTOM_THEMES} custom themes.` };
  }
  return {
    ok: true,
    next: [...existing, { ...newTheme, name: newTheme.name.trim().slice(0, 40) || 'My theme' }],
  };
}

export function mapLegacyWallpaperPresetToThemeId(legacy?: string): string {
  switch (legacy) {
    case 'aurora':
      return 'aurora-silk';
    case 'ocean':
      return 'nebula-drift';
    case 'ember':
      return 'ember-flow';
    case 'graphite':
      return 'graphite-glass';
    default:
      return DEFAULT_THEME_ID;
  }
}

export function buildV3AppearanceFromLegacy(raw: {
  wallpaperPreset?: unknown;
  glassOpacity?: unknown;
}): AppearanceSettings {
  const legacyId = typeof raw.wallpaperPreset === 'string' ? raw.wallpaperPreset : 'midnight';
  const themeId = mapLegacyWallpaperPresetToThemeId(legacyId);
  const base = buildDefaultAppearance(themeId);
  if (typeof raw.glassOpacity === 'number' && raw.glassOpacity >= 40 && raw.glassOpacity <= 95) {
    base.glass.opacity = Math.round(raw.glassOpacity);
  }
  return base;
}
