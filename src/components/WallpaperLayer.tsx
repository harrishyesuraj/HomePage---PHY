import React, { useEffect, useState } from 'react';
import type {
  DeviceWallpaperRecord,
  LibraryWallpaperItem,
  SyncedWallpaperMeta,
  WallpaperAdjustments,
  WallpaperChoice,
} from '../types';
import { WALLPAPER_PRESET_MAP } from '../data/themePresets';
import { attachSmoothScrollVars } from '../utils/scrollTransition';

interface WallpaperLayerProps {
  choice: WallpaperChoice;
  adjustments: WallpaperAdjustments;
  backgroundColor: string;
  minAutoScrim: number;
  forceReducedMotion?: boolean;
  libraryItems: readonly LibraryWallpaperItem[];
  syncedMetas: readonly SyncedWallpaperMeta[];
  deviceWallpapers: readonly DeviceWallpaperRecord[];
  activeBlobUrl: string | null;
}

export const WallpaperLayer: React.FC<WallpaperLayerProps> = ({
  choice,
  adjustments,
  backgroundColor,
  minAutoScrim,
  forceReducedMotion = false,
  libraryItems,
  syncedMetas,
  deviceWallpapers,
  activeBlobUrl,
}) => {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  // Resolve active preset / library / synced / device imagery
  let fullSrc: string | null = null;
  let srcSet: string | undefined;
  let thumbSrc: string | null = null;
  let dominant = backgroundColor || '#06080d';
  let solidOrGradientBg: string | null = null;

  if (choice.type === 'preset') {
    const preset = WALLPAPER_PRESET_MAP.get(choice.id);
    if (preset) {
      dominant = preset.dominantColor;
      thumbSrc = preset.thumb;
      fullSrc = preset.sources['1920'];
      srcSet = `${preset.sources['1280']} 1280w, ${preset.sources['1920']} 1920w, ${preset.sources['2560']} 2560w`;
    }
  } else if (choice.type === 'library') {
    const item = libraryItems.find((l) => l.id === choice.id);
    if (item) {
      dominant = item.dominantColor;
      thumbSrc = item.thumb;
      fullSrc = item.sources['1920'];
      srcSet = `${item.sources['1280']} 1280w, ${item.sources['1920']} 1920w, ${item.sources['2560']} 2560w`;
    }
  } else if (choice.type === 'synced') {
    const meta = syncedMetas.find((m) => m.id === choice.id);
    if (meta) {
      dominant = meta.dominantColor;
      thumbSrc = meta.thumb;
      fullSrc = activeBlobUrl;
    }
  } else if (choice.type === 'device') {
    const rec = deviceWallpapers.find((d) => d.id === choice.id);
    if (rec) {
      dominant = rec.dominantColor;
      thumbSrc = rec.thumb;
      fullSrc = activeBlobUrl;
    }
  } else if (choice.type === 'solid') {
    dominant = choice.color;
    solidOrGradientBg = choice.color;
  } else if (choice.type === 'gradient') {
    dominant = choice.colorA;
    solidOrGradientBg = `linear-gradient(${choice.angle}deg, ${choice.colorA}, ${choice.colorB})`;
  } else {
    solidOrGradientBg = backgroundColor || '#06080d';
  }

  // Single passive scroll + rAF listener updating CSS custom properties only (ZERO React setState)
  useEffect(() => {
    return attachSmoothScrollVars({
      minAutoScrim,
      forceReducedMotion,
    });
  }, [minAutoScrim, forceReducedMotion]);

  // Ask service worker to cache the currently selected preset/library wallpaper for offline use
  useEffect(() => {
    if (!fullSrc || !fullSrc.startsWith('/wallpapers/')) return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready
      .then((reg) => {
        reg.active?.postMessage({ type: 'CACHE_WALLPAPER', url: fullSrc, thumb: thumbSrc });
      })
      .catch(() => {});
  }, [fullSrc, thumbSrc]);

  const objectPosition = adjustments.position === 'top' ? 'object-top' : 'object-center';
  const filterStyle = `blur(${adjustments.blur}px) brightness(${adjustments.brightness}%)`;
  const scaleTransform = adjustments.blur > 0 ? 'scale(1.06)' : 'scale(1)';
  const baseDimAlpha = Math.max(0, Math.min(0.85, adjustments.dim / 100));
  const isFullLoaded = Boolean(fullSrc && loadedSrc === fullSrc);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
      style={{ backgroundColor: dominant }}
    >
      {/* Oversized fixed parallax wrapper (136% tall) so 0.3x upward drift never reveals edges */}
      <div className="wallpaper-parallax-layer absolute left-0 right-0 -top-[4%] h-[136%]">
        {solidOrGradientBg ? (
          <div
            className="absolute inset-0 transition-[background] duration-300 motion-reduce:transition-none"
            style={{
              background: solidOrGradientBg,
              filter: `brightness(${adjustments.brightness}%)`,
            }}
          />
        ) : (
          <>
            {/* Immediate blur-up thumbnail placeholder (no flash, no layout shift) */}
            {thumbSrc && (
              <img
                src={thumbSrc}
                alt=""
                decoding="async"
                className={`absolute inset-0 w-full h-full object-cover ${objectPosition} scale-110 blur-xl transition-opacity duration-300 motion-reduce:transition-none ${
                  isFullLoaded ? 'opacity-0' : 'opacity-100'
                }`}
                style={{ filter: `blur(24px) brightness(${adjustments.brightness}%)` }}
              />
            )}

            {/* Full-resolution responsive wallpaper */}
            {fullSrc && (
              <img
                src={fullSrc}
                srcSet={srcSet}
                sizes="100vw"
                alt=""
                decoding="async"
                fetchPriority="high"
                onLoad={() => setLoadedSrc(fullSrc)}
                className={`absolute inset-0 w-full h-full object-cover ${objectPosition} transition-opacity duration-300 motion-reduce:transition-none ${
                  isFullLoaded ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  filter: filterStyle,
                  transform: scaleTransform,
                }}
              />
            )}
          </>
        )}
      </div>

      {/* User base dim layer */}
      <div
        className="absolute inset-0"
        style={{ backgroundColor: `rgba(4, 6, 12, ${baseDimAlpha})` }}
      />

      {/* Subtle top/bottom vignette for top bar and scroll cue readability */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(4,6,12,0.22) 0%, rgba(4,6,12,0.02) 28%, rgba(4,6,12,0.06) 72%, rgba(4,6,12,0.34) 100%)',
        }}
      />

      {/* Dynamic scroll-progress scrim driven purely by --scroll-scrim CSS variable */}
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: 'rgba(4, 6, 12, var(--scroll-scrim, 0))',
        }}
      />
    </div>
  );
};
