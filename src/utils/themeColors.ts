import type { AppearanceSettings, ThemePaletteConfig, ThemeTextMode } from '../types';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface ContrastAdjustmentResult {
  textColor: '#f8fafc' | '#0f172a';
  isDarkText: boolean;
  contrastRatio: number;
  meetsWcagAa: boolean;
  recommendedMinScrim: number; // 0..0.75 extra scrim alpha to ensure WCAG AA
  warning: string | null;
}

export const APPEARANCE_CACHE_KEY = 'bd_appearance_paint_v1';

export interface CachedFirstPaintAppearance {
  uid: string;
  backgroundColor: string;
  accentHex: string;
  surfaceTint: string;
  glassOpacity: number;
  glassBlur: number;
  glassRadius: number;
  heroTextColor: string;
  updatedAt: number;
}

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

export function normalizeHexColor(hex: string, fallback = '#06080d'): string {
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): RgbColor {
  const safe = normalizeHexColor(hex, '#06080d');
  return {
    r: Number.parseInt(safe.slice(1, 3), 16),
    g: Number.parseInt(safe.slice(3, 5), 16),
    b: Number.parseInt(safe.slice(5, 7), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

/** WCAG 2.1 relative luminance (0 = black, 1 = white). */
export function relativeLuminance(rgb: RgbColor): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexToRgb(hexA));
  const lumB = relativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function blendOverBlack(hex: string, scrimAlpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const keep = Math.max(0, Math.min(1, 1 - scrimAlpha));
  return rgbToHex(r * keep, g * keep, b * keep);
}

export function blendHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

export function isLightHex(hex: string): boolean {
  return relativeLuminance(hexToRgb(hex)) > 0.42;
}

/**
 * Evaluates text readability over a wallpaper dominant color + current dim %,
 * returning WCAG AA compliance and an auto-adjusted minimum scrim if needed.
 */
export function evaluateHeroContrast(
  backdropHex: string,
  textMode: ThemeTextMode,
  dimPercent: number,
): ContrastAdjustmentResult {
  const safeHex = normalizeHexColor(backdropHex, '#0b1222');
  const dimAlpha = Math.max(0, Math.min(0.85, dimPercent / 100));
  const effectiveBg = blendOverBlack(safeHex, dimAlpha);

  const whiteContrast = getContrastRatio('#f8fafc', effectiveBg);
  const darkContrast = getContrastRatio('#0f172a', effectiveBg);

  let isDarkText = false;
  if (textMode === 'dark') {
    isDarkText = true;
  } else if (textMode === 'light') {
    isDarkText = false;
  } else {
    // Auto: prefer light text unless wallpaper is clearly bright and dark text has stronger contrast
    isDarkText = darkContrast >= 5.2 && darkContrast > whiteContrast;
  }

  const chosenText: '#f8fafc' | '#0f172a' = isDarkText ? '#0f172a' : '#f8fafc';
  const contrastRatio = isDarkText ? darkContrast : whiteContrast;
  const meetsWcagAa = contrastRatio >= 4.5;

  if (meetsWcagAa) {
    return {
      textColor: chosenText,
      isDarkText,
      contrastRatio: Number(contrastRatio.toFixed(2)),
      meetsWcagAa: true,
      recommendedMinScrim: 0,
      warning: null,
    };
  }

  // If light text lacks contrast, compute the extra dark scrim alpha needed to hit >= 4.5:1
  if (!isDarkText) {
    let extra = 0.08;
    while (extra <= 0.72) {
      const combined = 1 - (1 - dimAlpha) * (1 - extra);
      const ratio = getContrastRatio('#f8fafc', blendOverBlack(safeHex, combined));
      if (ratio >= 4.6) break;
      extra += 0.06;
    }
    return {
      textColor: '#f8fafc',
      isDarkText: false,
      contrastRatio: Number(contrastRatio.toFixed(2)),
      meetsWcagAa: false,
      recommendedMinScrim: Number(Math.min(0.72, extra).toFixed(2)),
      warning: 'Light wallpaper detected — scrim automatically increased to keep text readable (WCAG AA).',
    };
  }

  return {
    textColor: '#0f172a',
    isDarkText: true,
    contrastRatio: Number(contrastRatio.toFixed(2)),
    meetsWcagAa: false,
    recommendedMinScrim: 0,
    warning: 'Dark text has low contrast on this wallpaper. Switch text mode to Auto or Light.',
  };
}

/**
 * Quantizes RGB pixel samples into dominant color + up to 5 distinct representative swatches.
 */
export function extractPaletteFromRgbSamples(samples: ReadonlyArray<RgbColor>): {
  dominantColor: string;
  swatches: string[];
  accentHex: string;
  isLight: boolean;
} {
  if (!samples.length) {
    return {
      dominantColor: '#0b1222',
      swatches: ['#0b1222', '#172542', '#6366f1', '#38bdf8', '#94a3b8'],
      accentHex: '#6366f1',
      isLight: false,
    };
  }

  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;

  for (const s of samples) {
    sumR += s.r;
    sumG += s.g;
    sumB += s.b;
    const key = `${s.r >> 4},${s.g >> 4},${s.b >> 4}`;
    const prev = buckets.get(key);
    if (prev) {
      prev.r += s.r;
      prev.g += s.g;
      prev.b += s.b;
      prev.count += 1;
    } else {
      buckets.set(key, { r: s.r, g: s.g, b: s.b, count: 1 });
    }
  }

  const dominantColor = rgbToHex(
    sumR / samples.length,
    sumG / samples.length,
    sumB / samples.length,
  );

  const sorted = Array.from(buckets.values())
    .map((b) => ({
      r: b.r / b.count,
      g: b.g / b.count,
      b: b.b / b.count,
      count: b.count,
    }))
    .sort((a, b) => b.count - a.count);

  const picked: Array<{ r: number; g: number; b: number }> = [];
  const dist = (a: RgbColor, b: RgbColor) =>
    Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);

  for (const cand of sorted) {
    if (picked.every((p) => dist(p, cand) >= 42)) {
      picked.push(cand);
    }
    if (picked.length >= 5) break;
  }
  for (const cand of sorted) {
    if (picked.length >= 5) break;
    if (picked.every((p) => dist(p, cand) >= 18)) {
      picked.push(cand);
    }
  }

  const swatches = picked.map((c) => rgbToHex(c.r, c.g, c.b));
  while (swatches.length < 5) {
    swatches.push(dominantColor);
  }

  // Pick most vibrant swatch with reasonable luminance as accent
  let bestAccent = swatches[0];
  let bestScore = -1;
  for (const hex of swatches) {
    const c = hexToRgb(hex);
    const max = Math.max(c.r, c.g, c.b);
    const min = Math.min(c.r, c.g, c.b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = relativeLuminance(c);
    const lumPenalty = lum < 0.05 || lum > 0.85 ? 0.35 : 1;
    const score = sat * lumPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestAccent = hex;
    }
  }

  return {
    dominantColor,
    swatches: swatches.slice(0, 5),
    accentHex: bestScore < 0.14 ? '#6366f1' : bestAccent,
    isLight: isLightHex(dominantColor),
  };
}

/**
 * Downscales an image or blob to 64×64 in an offscreen canvas and extracts its palette.
 * Safe for local assets, blob URLs, and data URLs (never taints canvas on cross-origin URLs).
 */
export async function extractPaletteFromImageUrl(src: string): Promise<{
  dominantColor: string;
  swatches: string[];
  accentHex: string;
  isLight: boolean;
} | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const samples: RgbColor[] = [];
        // Step by 4 pixels for speed while keeping full spatial coverage
        for (let i = 0; i < data.length; i += 16) {
          if (data[i + 3] < 128) continue;
          samples.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
        }
        resolve(extractPaletteFromRgbSamples(samples));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function deriveThemeFromPalette(
  dominantColor: string,
  swatches: string[],
  accentHex?: string,
  textMode: ThemeTextMode = 'auto',
): ThemePaletteConfig {
  const safeDom = normalizeHexColor(dominantColor, '#0b1222');
  const light = isLightHex(safeDom);
  const bg = light ? blendHex(safeDom, '#f8fafc', 0.25) : blendHex(safeDom, '#04060c', 0.45);
  const surface = light ? blendHex(safeDom, '#0f172a', 0.78) : blendHex(safeDom, '#0b101b', 0.3);
  const chosenAccent = normalizeHexColor(accentHex || swatches[2] || swatches[0] || '#6366f1', '#6366f1');

  return {
    mode: 'auto',
    matchWallpaper: true,
    backgroundColor: bg,
    accentHex: chosenAccent,
    surfaceTint: surface,
    textMode,
    swatches: swatches.slice(0, 5),
  };
}

/**
 * Maps vertical scroll offset to the dynamic dark scrim alpha (0 at top -> ~0.55 when scrolled into sections).
 * Clamped cleanly between 0 and 0.85.
 */
export function computeScrollScrimOpacity(
  scrollY: number,
  viewportHeight: number,
  minAutoScrim = 0,
): number {
  const vh = Math.max(1, viewportHeight);
  const progress = Math.max(0, Math.min(1, scrollY / (vh * 0.75)));
  const scrollScrim = progress * 0.55;
  return Number(Math.max(minAutoScrim, Math.min(0.82, scrollScrim)).toFixed(3));
}

export function applyAppearanceCssVars(
  appearance: AppearanceSettings,
  heroTextColor: string,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const bg = normalizeHexColor(appearance.palette.backgroundColor, '#06080d');
  const accent = normalizeHexColor(appearance.palette.accentHex, '#6366f1');
  const surface = normalizeHexColor(appearance.palette.surfaceTint, '#0f131c');

  const accentRgb = hexToRgb(accent);
  const surfaceRgb = hexToRgb(surface);
  const alpha = Math.min(0.95, Math.max(0.4, appearance.glass.opacity / 100));
  const blur = Math.min(36, Math.max(8, appearance.glass.blur));
  const radius = Math.min(28, Math.max(10, appearance.glass.radius));

  root.style.setProperty('--page-bg', bg);
  root.style.setProperty('--accent-hex', accent);
  root.style.setProperty('--accent-rgb', `${accentRgb.r} ${accentRgb.g} ${accentRgb.b}`);
  root.style.setProperty('--glass-rgb', `${surfaceRgb.r} ${surfaceRgb.g} ${surfaceRgb.b}`);
  root.style.setProperty('--glass-alpha', alpha.toFixed(2));
  root.style.setProperty('--glass-blur', `${blur}px`);
  root.style.setProperty('--glass-radius', `${radius}px`);
  root.style.setProperty('--hero-text', heroTextColor);
  root.style.setProperty(
    '--hero-subtext',
    heroTextColor === '#0f172a' ? 'rgba(15, 23, 42, 0.78)' : 'rgba(244, 244, 245, 0.84)',
  );

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', bg);
}

export function writeCachedAppearance(
  uid: string,
  appearance: AppearanceSettings,
  heroTextColor: string,
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedFirstPaintAppearance = {
      uid,
      backgroundColor: appearance.palette.backgroundColor,
      accentHex: appearance.palette.accentHex,
      surfaceTint: appearance.palette.surfaceTint,
      glassOpacity: appearance.glass.opacity,
      glassBlur: appearance.glass.blur,
      glassRadius: appearance.glass.radius,
      heroTextColor,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function clearCachedAppearance(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(APPEARANCE_CACHE_KEY);
  } catch {
    // ignore
  }
}
