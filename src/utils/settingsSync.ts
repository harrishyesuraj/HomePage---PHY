import type { AppearanceSettings, WallpaperChoice } from '../types';

export interface SnapshotDecisionParams {
  hasPendingWrites: boolean;
  fromCache: boolean;
  remoteUpdatedAt: number;
  inFlightCount: number;
  lastLocalMutationAt: number;
  hasLocalProfile: boolean;
}

/**
 * Prevents stale cached snapshots or older server snapshots from overwriting
 * newer optimistic local settings changes (e.g. selecting a theme or wallpaper).
 */
export function shouldAcceptRemoteProfileSnapshot(params: SnapshotDecisionParams): boolean {
  const {
    hasPendingWrites,
    fromCache,
    remoteUpdatedAt,
    inFlightCount,
    lastLocalMutationAt,
    hasLocalProfile,
  } = params;

  // Always accept the very first snapshot so initial paint gets cached or server data
  if (!hasLocalProfile) return true;

  // While we have an unconfirmed local write in flight, ignore local echo/cached snapshots
  // so optimistic React state remains the single source of truth until confirmed or rolled back.
  if (inFlightCount > 0 && (hasPendingWrites || fromCache)) {
    return false;
  }

  // After a local mutation, ignore snapshots strictly older than the mutation timestamp
  // (allow small clock skew when the snapshot is a confirmed non-cache server ack).
  if (lastLocalMutationAt > 0) {
    if (fromCache && remoteUpdatedAt <= lastLocalMutationAt) {
      return false;
    }
    if (inFlightCount > 0 && remoteUpdatedAt > 0 && remoteUpdatedAt < lastLocalMutationAt - 5000) {
      return false;
    }
  }

  return true;
}

/**
 * Fills ONLY truly missing (`undefined`) fields with defaults.
 * Never overwrites an existing saved value (even falsy values like `false`, `0`, or `""`).
 */
export function mergeDefaultsOnlyForMissing<T extends Record<string, unknown>>(
  stored: Partial<T> | null | undefined,
  defaults: T,
): T {
  const out: Record<string, unknown> = { ...defaults };
  if (!stored || typeof stored !== 'object') return out as T;
  for (const key of Object.keys(defaults)) {
    const val = stored[key];
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out as T;
}

function clamp(n: number, min: number, max: number): number {
  if (typeof n !== 'number' || Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function safeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim().toLowerCase();
  }
  return fallback;
}

function sanitizeWallpaperChoice(wp: WallpaperChoice): WallpaperChoice {
  if (!wp || typeof wp !== 'object') return { type: 'preset', id: 'obsidian-ridge' };
  switch (wp.type) {
    case 'none':
      return { type: 'none' };
    case 'solid':
      return { type: 'solid', color: safeHex(wp.color, '#06080d') };
    case 'gradient':
      return {
        type: 'gradient',
        colorA: safeHex(wp.colorA, '#1b2244'),
        colorB: safeHex(wp.colorB, '#06080d'),
        angle: Math.round(clamp(wp.angle, 0, 360)),
      };
    case 'preset':
    case 'library':
    case 'synced':
    case 'device':
      return {
        type: wp.type,
        id: String(wp.id || 'obsidian-ridge').slice(0, 128),
      };
    default:
      return { type: 'preset', id: 'obsidian-ridge' };
  }
}

/**
 * Guarantees that the `appearance` payload written to Firestore strictly matches
 * `isValidAppearance` in firestore.rules (exact keys, clamped ranges, valid hex colors,
 * zero `undefined` values).
 */
export function sanitizeAppearanceForFirestore(app: AppearanceSettings): AppearanceSettings {
  const swatches = Array.isArray(app.palette?.swatches)
    ? app.palette.swatches
        .filter((s): s is string => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s))
        .slice(0, 5)
    : [];

  // Cap per-wallpaper maps at 50 entries (Firestore rule limit)
  const rawPerAdj = app.perWallpaperAdjustments ?? {};
  const perWallpaperAdjustments: AppearanceSettings['perWallpaperAdjustments'] = {};
  for (const key of Object.keys(rawPerAdj).slice(0, 50)) {
    const a = rawPerAdj[key];
    if (!a || typeof a !== 'object') continue;
    perWallpaperAdjustments[key] = {
      blur: Math.round(clamp(a.blur, 0, 24)),
      dim: Math.round(clamp(a.dim, 0, 85)),
      brightness: Math.round(clamp(a.brightness, 60, 130)),
      position: a.position === 'center' || a.position === 'top' ? a.position : 'cover',
    };
  }

  const rawPerPal = app.perWallpaperPalettes ?? {};
  const perWallpaperPalettes: AppearanceSettings['perWallpaperPalettes'] = {};
  for (const key of Object.keys(rawPerPal).slice(0, 50)) {
    const p = rawPerPal[key];
    if (!p || typeof p !== 'object') continue;
    perWallpaperPalettes[key] = {
      mode: p.mode === 'palette' || p.mode === 'manual' ? p.mode : 'auto',
      matchWallpaper: Boolean(p.matchWallpaper),
      backgroundColor: safeHex(p.backgroundColor, '#06080d'),
      accentHex: safeHex(p.accentHex, '#6366f1'),
      surfaceTint: safeHex(p.surfaceTint, '#0f131c'),
      textMode: p.textMode === 'light' || p.textMode === 'dark' ? p.textMode : 'auto',
      swatches: Array.isArray(p.swatches)
        ? p.swatches
            .filter((s): s is string => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s))
            .slice(0, 5)
        : [],
    };
  }

  return {
    selectedThemeId: String(app.selectedThemeId || 'obsidian-ridge').slice(0, 64),
    wallpaper: sanitizeWallpaperChoice(app.wallpaper),
    adjustments: {
      blur: Math.round(clamp(app.adjustments?.blur ?? 0, 0, 24)),
      dim: Math.round(clamp(app.adjustments?.dim ?? 12, 0, 85)),
      brightness: Math.round(clamp(app.adjustments?.brightness ?? 100, 60, 130)),
      position:
        app.adjustments?.position === 'center' || app.adjustments?.position === 'top'
          ? app.adjustments.position
          : 'cover',
    },
    glass: {
      opacity: Math.round(clamp(app.glass?.opacity ?? 72, 40, 95)),
      blur: Math.round(clamp(app.glass?.blur ?? 22, 8, 36)),
      radius: Math.round(clamp(app.glass?.radius ?? 16, 10, 28)),
    },
    palette: {
      mode:
        app.palette?.mode === 'palette' || app.palette?.mode === 'manual'
          ? app.palette.mode
          : 'auto',
      matchWallpaper: Boolean(app.palette?.matchWallpaper ?? true),
      backgroundColor: safeHex(app.palette?.backgroundColor, '#06080d'),
      accentHex: safeHex(app.palette?.accentHex, '#6366f1'),
      surfaceTint: safeHex(app.palette?.surfaceTint, '#0f131c'),
      textMode:
        app.palette?.textMode === 'light' || app.palette?.textMode === 'dark'
          ? app.palette.textMode
          : 'auto',
      swatches,
    },
    favoriteWallpaperKeys: Array.isArray(app.favoriteWallpaperKeys)
      ? app.favoriteWallpaperKeys.filter((k): k is string => typeof k === 'string').slice(0, 60)
      : [],
    rotationMode:
      app.rotationMode === 'daily' || app.rotationMode === 'new-tab' ? app.rotationMode : 'off',
    rotationPool:
      app.rotationPool === 'library' || app.rotationPool === 'favorites'
        ? app.rotationPool
        : 'presets',
    perWallpaperAdjustments,
    perWallpaperPalettes,
    showShortcuts: Boolean(app.showShortcuts ?? true),
    shortcutsExpanded: Boolean(app.shortcutsExpanded ?? false),
    sectionVisibility: {
      apps: Boolean(app.sectionVisibility?.apps ?? true),
      bookmarks: Boolean(app.sectionVisibility?.bookmarks ?? true),
      aiAgents: Boolean(app.sectionVisibility?.aiAgents ?? true),
    },
  };
}

/**
 * Turns a Firestore or network write error into a short, readable toast message.
 */
export function formatSaveError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let inner = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (typeof parsed.error === 'string') inner = parsed.error;
  } catch {
    // plain string error
  }
  const lower = inner.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Could not save changes — permission denied by database rules. Your previous setting was restored.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Could not save changes — daily cloud sync quota reached.';
  }
  if (lower.includes('invalid-argument') || lower.includes('exceeds the maximum allowed size')) {
    return 'Could not save changes — data format or size limit exceeded. Previous setting restored.';
  }
  if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
    return 'Offline — unable to reach cloud sync right now.';
  }
  return 'Could not save changes. Your previous setting was restored.';
}

/**
 * Monotonic debounced patch queue: merges sequential patches so an older change
 * can never overwrite a newer one, and exposes `flush()` for unmount / pagehide.
 */
export function createDebouncedPatchQueue<TPatch extends Record<string, unknown>>(
  commit: (merged: TPatch) => Promise<void>,
  delayMs = 200,
) {
  let pending: TPatch | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = (): Promise<void> => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (!pending) return Promise.resolve();
    const toSend = pending;
    pending = null;
    return commit(toSend);
  };

  const enqueue = (patch: TPatch, immediate = false): Promise<void> => {
    pending = pending ? ({ ...pending, ...patch } as TPatch) : ({ ...patch } as TPatch);
    if (immediate) {
      return flush();
    }
    if (timer !== null) clearTimeout(timer);
    return new Promise<void>((resolve, reject) => {
      timer = setTimeout(() => {
        flush().then(resolve, reject);
      }, delayMs);
    });
  };

  const hasPending = () => pending !== null;

  return { enqueue, flush, hasPending };
}
