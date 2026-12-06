import React from 'react';
import { ExternalLink, Search } from 'lucide-react';
import type {
  AppearanceSettings,
  DeviceWallpaperRecord,
  LibraryWallpaperItem,
  SyncedWallpaperMeta,
  WallpaperAdjustments,
  WallpaperChoice,
} from '../../types';
import { WALLPAPER_PRESET_MAP } from '../../data/themePresets';

interface SettingsLivePreviewProps {
  choice: WallpaperChoice;
  adjustments: WallpaperAdjustments;
  appearance: AppearanceSettings;
  isDarkText: boolean;
  libraryItems: readonly LibraryWallpaperItem[];
  syncedMetas: readonly SyncedWallpaperMeta[];
  deviceWallpapers: readonly DeviceWallpaperRecord[];
  activeBlobUrl: string | null;
  greetingSample: string;
  onPreviewOnHome: () => void;
}

function resolvePreviewBg(
  choice: WallpaperChoice,
  backgroundColor: string,
  libraryItems: readonly LibraryWallpaperItem[],
  syncedMetas: readonly SyncedWallpaperMeta[],
  deviceWallpapers: readonly DeviceWallpaperRecord[],
  activeBlobUrl: string | null,
): { imgUrl: string | null; cssBg: string } {
  if (choice.type === 'none') return { imgUrl: null, cssBg: backgroundColor || '#06080d' };
  if (choice.type === 'solid') return { imgUrl: null, cssBg: choice.color };
  if (choice.type === 'gradient') {
    return {
      imgUrl: null,
      cssBg: `linear-gradient(${choice.angle}deg, ${choice.colorA}, ${choice.colorB})`,
    };
  }
  if (choice.type === 'preset') {
    const p = WALLPAPER_PRESET_MAP.get(choice.id);
    return { imgUrl: p?.preview || p?.thumb || null, cssBg: p?.dominantColor || '#06080d' };
  }
  if (choice.type === 'library') {
    const l = libraryItems.find((i) => i.id === choice.id);
    return { imgUrl: l?.preview || l?.thumb || null, cssBg: l?.dominantColor || '#06080d' };
  }
  if (choice.type === 'synced') {
    const m = syncedMetas.find((i) => i.id === choice.id);
    return { imgUrl: activeBlobUrl || m?.thumb || null, cssBg: m?.dominantColor || '#06080d' };
  }
  if (choice.type === 'device') {
    const d = deviceWallpapers.find((i) => i.id === choice.id);
    return { imgUrl: activeBlobUrl || d?.thumb || null, cssBg: d?.dominantColor || '#06080d' };
  }
  return { imgUrl: null, cssBg: '#06080d' };
}

export const SettingsLivePreview: React.FC<SettingsLivePreviewProps> = ({
  choice,
  adjustments,
  appearance,
  isDarkText,
  libraryItems,
  syncedMetas,
  deviceWallpapers,
  activeBlobUrl,
  greetingSample,
  onPreviewOnHome,
}) => {
  const { imgUrl, cssBg } = resolvePreviewBg(
    choice,
    appearance.palette.backgroundColor,
    libraryItems,
    syncedMetas,
    deviceWallpapers,
    activeBlobUrl,
  );
  const pos =
    adjustments.position === 'top'
      ? 'object-top'
      : adjustments.position === 'center'
        ? 'object-center'
        : 'object-center';

  const glassAlpha = Math.max(0.25, Math.min(0.95, appearance.glass.opacity / 100));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
          Live preview
        </span>
        <button
          type="button"
          onClick={onPreviewOnHome}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-200 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] transition-colors cursor-pointer"
        >
          <ExternalLink className="w-3 h-3" />
          Preview on home page
        </button>
      </div>

      <div
        className="relative h-44 sm:h-48 w-full overflow-hidden rounded-xl border border-white/[0.12] select-none"
        style={{ background: cssBg }}
      >
        {imgUrl && (
          <img
            src={imgUrl}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 w-full h-full object-cover ${pos} scale-105`}
            style={{
              filter: `blur(${Math.round(adjustments.blur * 0.45)}px) brightness(${adjustments.brightness}%)`,
            }}
          />
        )}

        {/* Dim overlay */}
        <div
          className="absolute inset-0"
          style={{ backgroundColor: `rgba(0, 0, 0, ${adjustments.dim / 100})` }}
        />

        {/* Mini top bar */}
        <div className="relative z-10 flex items-center justify-between px-4 pt-2.5 text-[10px]">
          <span className={isDarkText ? 'text-slate-900/80 font-medium' : 'text-white/80 font-medium'}>
            9:41 AM
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className={`px-2 py-0.5 rounded-full text-[9px] ${
                isDarkText ? 'bg-white/40 text-slate-900' : 'bg-black/35 text-white/90'
              }`}
            >
              29° Chennai
            </span>
            <span
              className="w-4 h-4 rounded-full border border-white/30"
              style={{ backgroundColor: appearance.palette.accentHex }}
            />
          </div>
        </div>

        {/* Mini centered hero stack */}
        <div className="relative z-10 flex flex-col items-center justify-center gap-2.5 h-[calc(100%-2.25rem)] px-6 -mt-1">
          <div
            className={`font-display text-lg sm:text-xl font-semibold tracking-tight truncate max-w-full ${
              isDarkText ? 'text-slate-950' : 'text-white drop-shadow-sm'
            }`}
          >
            {greetingSample}
          </div>

          <div
            className="w-full max-w-[290px] h-8 rounded-full border border-white/20 flex items-center gap-2 px-3 text-[11px] text-zinc-300 backdrop-blur-md"
            style={{
              backgroundColor: `rgba(18, 22, 31, ${glassAlpha})`,
            }}
          >
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0"
              style={{ backgroundColor: appearance.palette.accentHex }}
            />
            <span className="truncate opacity-75">Search the web…</span>
            <Search className="w-3 h-3 ml-auto opacity-60 shrink-0" />
          </div>

          {/* Mini shortcut tiles */}
          <div className="flex items-center gap-2 pt-0.5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="w-6 h-6 border border-white/15 backdrop-blur-md"
                style={{
                  borderRadius: `${Math.max(4, Math.round(appearance.glass.radius * 0.45))}px`,
                  backgroundColor: `rgba(18, 22, 31, ${glassAlpha})`,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
