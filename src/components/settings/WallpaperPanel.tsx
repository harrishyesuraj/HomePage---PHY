import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Cloud,
  HardDrive,
  Link as LinkIcon,
  Loader2,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppearanceSettings,
  DeviceWallpaperRecord,
  LibraryWallpaperItem,
  SyncedWallpaperMeta,
  WallpaperAdjustments,
  WallpaperCategory,
  WallpaperChoice,
  WallpaperPosition,
  WallpaperRotationMode,
  WallpaperRotationPool,
} from '../../types';
import {
  GRADIENT_PRESETS,
  SOLID_COLOR_PRESETS,
  WALLPAPER_CATEGORIES,
  WALLPAPER_PRESETS,
} from '../../data/themePresets';
import { deriveThemeFromPalette } from '../../utils/themeColors';
import {
  buildWallpaperKey,
  extractImagesFromThemeArchive,
  MAX_SYNCED_WALLPAPERS,
  type ExtractedThemeImage,
} from '../../utils/wallpaperUtils';
import { downloadWallpaperViaProxy } from '../../lib/wallpaperImportClient';
import type { DeviceOverrideState } from '../../lib/wallpaperDb';
import type { UploadWallpaperResult } from '../../hooks/useWallpapers';
import {
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsSlider,
  SettingsToggle,
} from './SettingsControls';

type SourceTab = 'presets' | 'uploads' | 'import' | 'colors';

interface WallpaperPanelProps {
  appearance: AppearanceSettings;
  activeChoice: WallpaperChoice;
  activeAdjustments: WallpaperAdjustments;
  libraryItems: readonly LibraryWallpaperItem[];
  syncedMetas: readonly SyncedWallpaperMeta[];
  deviceWallpapers: readonly DeviceWallpaperRecord[];
  deviceOverride: DeviceOverrideState;
  highlightedId: string | null;
  livePreview: React.ReactNode;
  onUpdateAppearance: (next: AppearanceSettings, immediate?: boolean) => void;
  onUpdateDeviceOverride: (next: DeviceOverrideState) => void;
  onUploadWallpaper: (
    file: Blob,
    name: string,
    storage: 'synced' | 'device',
  ) => Promise<UploadWallpaperResult>;
  onDeleteWallpaper: (id: string, storage: 'synced' | 'device') => Promise<void>;
  onNotify: (msg: string) => void;
}

export const WallpaperPanel: React.FC<WallpaperPanelProps> = ({
  appearance,
  activeChoice,
  activeAdjustments,
  libraryItems,
  syncedMetas,
  deviceWallpapers,
  deviceOverride,
  highlightedId,
  livePreview,
  onUpdateAppearance,
  onUpdateDeviceOverride,
  onUploadWallpaper,
  onDeleteWallpaper,
  onNotify,
}) => {
  const [tab, setTab] = useState<SourceTab>('presets');
  const [category, setCategory] = useState<WallpaperCategory | 'All' | 'Favorites'>('All');
  const [uploadMode, setUploadMode] = useState<'synced' | 'device'>('synced');
  const [uploading, setUploading] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [archiveImages, setArchiveImages] = useState<
    Array<ExtractedThemeImage & { previewUrl: string }>
  >([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const archiveInputRef = useRef<HTMLInputElement>(null);

  const activeKey = buildWallpaperKey(activeChoice);
  const favSet = useMemo(
    () => new Set(appearance.favoriteWallpaperKeys ?? []),
    [appearance.favoriteWallpaperKeys],
  );

  const selectChoice = (choice: WallpaperChoice, dominantColor?: string, paletteSwatches?: string[]) => {
    if (deviceOverride.enabled) {
      onUpdateDeviceOverride({ enabled: true, choice });
      return;
    }
    let nextPalette = appearance.palette;
    if (appearance.palette.matchWallpaper && paletteSwatches && paletteSwatches.length > 0) {
      nextPalette = deriveThemeFromPalette(
        dominantColor || paletteSwatches[0],
        paletteSwatches,
        undefined,
        appearance.palette.textMode,
      );
    }
    onUpdateAppearance(
      {
        ...appearance,
        wallpaper: choice,
        palette: nextPalette,
      },
      true,
    );
  };

  const toggleFavorite = (key: string) => {
    const next = favSet.has(key)
      ? appearance.favoriteWallpaperKeys.filter((k) => k !== key)
      : [...appearance.favoriteWallpaperKeys, key];
    onUpdateAppearance({ ...appearance, favoriteWallpaperKeys: next }, true);
  };

  const updateAdjustment = (patch: Partial<WallpaperAdjustments>) => {
    const nextAdj = { ...activeAdjustments, ...patch };
    onUpdateAppearance({
      ...appearance,
      adjustments: nextAdj,
      perWallpaperAdjustments: {
        ...appearance.perWallpaperAdjustments,
        [activeKey]: nextAdj,
      },
    });
  };

  const filteredPresets = useMemo(() => {
    if (category === 'All') return WALLPAPER_PRESETS;
    if (category === 'Favorites') {
      return WALLPAPER_PRESETS.filter((p) => favSet.has(buildWallpaperKey({ type: 'preset', id: p.id })));
    }
    return WALLPAPER_PRESETS.filter((p) => p.category === category);
  }, [category, favSet]);

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    try {
      const res = await onUploadWallpaper(file, file.name.replace(/\.[^.]+$/, ''), uploadMode);
      if (!res.ok || !res.id) {
        onNotify(res.error || 'Could not upload wallpaper.');
      } else {
        selectChoice(
          { type: uploadMode, id: res.id },
          res.dominantColor,
          res.palette?.length ? res.palette : undefined,
        );
        onNotify(`Uploaded "${file.name}".`);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setImportingUrl(true);
    try {
      const res = await downloadWallpaperViaProxy(importUrl.trim());
      if ('error' in res) {
        onNotify(res.error);
        return;
      }
      const up = await onUploadWallpaper(res.blob, 'Imported wallpaper', uploadMode);
      if (!up.ok || !up.id) {
        onNotify(up.error || 'Could not save imported wallpaper.');
        return;
      }
      selectChoice({ type: uploadMode, id: up.id }, up.dominantColor, up.palette);
      setImportUrl('');
      onNotify('Imported wallpaper from URL.');
    } finally {
      setImportingUrl(false);
    }
  };

  const handleArchivePick = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const images = await extractImagesFromThemeArchive(buf);
      if (images.length === 0) {
        onNotify('No supported images found in that archive.');
        return;
      }
      setArchiveImages((prev) => {
        for (const p of prev) URL.revokeObjectURL(p.previewUrl);
        return images.map((img) => ({ ...img, previewUrl: URL.createObjectURL(img.blob) }));
      });
      onNotify(`Found ${images.length} image(s) in archive.`);
    } catch {
      onNotify('Could not read that theme archive.');
    }
  };

  return (
    <div className="space-y-6">
      {livePreview}

      <SettingsSection title="Wallpaper source">
        <SettingsRow
          id="wallpaper.presets"
          highlighted={
            highlightedId === 'wallpaper.presets' ||
            highlightedId === 'wallpaper.uploads' ||
            highlightedId === 'wallpaper.import'
          }
          title="Choose background"
          vertical
        >
          <SettingsSegmented<SourceTab>
            ariaLabel="Wallpaper source tab"
            value={tab}
            options={[
              { value: 'presets', label: 'Presets' },
              { value: 'uploads', label: `Uploads (${syncedMetas.length + deviceWallpapers.length})` },
              { value: 'import', label: 'URL / Theme' },
              { value: 'colors', label: 'Solid / Gradient' },
            ]}
            onChange={setTab}
          />

          {tab === 'presets' && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {(['All', 'Favorites', ...WALLPAPER_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                      category === cat
                        ? 'bg-white/[0.16] text-white'
                        : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {filteredPresets.map((p) => {
                  const key = buildWallpaperKey({ type: 'preset', id: p.id });
                  const active = activeKey === key;
                  const isFav = favSet.has(key);
                  return (
                    <div
                      key={p.id}
                      className={`group relative overflow-hidden rounded-lg border ${
                        active ? 'border-white ring-1 ring-white/50' : 'border-white/[0.1]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          selectChoice({ type: 'preset', id: p.id }, p.dominantColor, p.palette)
                        }
                        className="block w-full text-left cursor-pointer"
                      >
                        <div className="h-20 w-full bg-zinc-900 relative">
                          <img
                            src={p.thumb}
                            alt={p.title}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                          {active && (
                            <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-white text-zinc-950 flex items-center justify-center">
                              <Check className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        <div className="px-2 py-1 bg-zinc-950/90 text-[11px] text-zinc-200 truncate">
                          {p.title}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavorite(key)}
                        aria-label={isFav ? `Unfavorite ${p.title}` : `Favorite ${p.title}`}
                        className={`absolute top-1.5 right-1.5 p-1 rounded-md bg-black/55 cursor-pointer ${
                          isFav ? 'text-amber-300' : 'text-zinc-300 opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        <Star className={`w-3 h-3 ${isFav ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>

              {libraryItems.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="text-[11px] font-medium text-zinc-400">Bundled library</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {libraryItems.map((item) => {
                      const key = buildWallpaperKey({ type: 'library', id: item.id });
                      const active = activeKey === key;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectChoice({ type: 'library', id: item.id })}
                          className={`overflow-hidden rounded-lg border text-left cursor-pointer ${
                            active ? 'border-white ring-1 ring-white/50' : 'border-white/[0.1]'
                          }`}
                        >
                          <img
                            src={item.thumb}
                            alt={item.title}
                            loading="lazy"
                            className="h-20 w-full object-cover"
                          />
                          <div className="px-2 py-1 bg-zinc-950/90 text-[11px] text-zinc-200 truncate">
                            {item.title}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'uploads' && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SettingsSegmented<'synced' | 'device'>
                  ariaLabel="Upload storage mode"
                  value={uploadMode}
                  options={[
                    { value: 'synced', label: `Synced (${syncedMetas.length}/${MAX_SYNCED_WALLPAPERS})` },
                    { value: 'device', label: `This device (${deviceWallpapers.length})` },
                  ]}
                  onChange={setUploadMode}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload image
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {syncedMetas.map((m) => (
                  <div
                    key={m.id}
                    className={`relative overflow-hidden rounded-lg border ${
                      activeKey === buildWallpaperKey({ type: 'synced', id: m.id })
                        ? 'border-white'
                        : 'border-white/[0.1]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        selectChoice({ type: 'synced', id: m.id }, m.dominantColor, m.palette)
                      }
                      className="block w-full text-left cursor-pointer"
                    >
                      <img src={m.thumb} alt={m.name} className="h-20 w-full object-cover" />
                      <div className="px-2 py-1 bg-zinc-950/90 text-[11px] text-zinc-200 flex items-center gap-1">
                        <Cloud className="w-3 h-3 text-sky-400 shrink-0" />
                        <span className="truncate">{m.name}</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteWallpaper(m.id, 'synced')}
                      aria-label={`Delete ${m.name}`}
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-black/60 text-zinc-300 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {deviceWallpapers.map((d) => (
                  <div
                    key={d.id}
                    className={`relative overflow-hidden rounded-lg border ${
                      activeKey === buildWallpaperKey({ type: 'device', id: d.id })
                        ? 'border-white'
                        : 'border-white/[0.1]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        selectChoice({ type: 'device', id: d.id }, d.dominantColor, d.palette)
                      }
                      className="block w-full text-left cursor-pointer"
                    >
                      <img src={d.thumb} alt={d.name} className="h-20 w-full object-cover" />
                      <div className="px-2 py-1 bg-zinc-950/90 text-[11px] text-zinc-200 flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-zinc-400 shrink-0" />
                        <span className="truncate">{d.name}</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteWallpaper(d.id, 'device')}
                      aria-label={`Delete ${d.name}`}
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-black/60 text-zinc-300 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
              {syncedMetas.length === 0 && deviceWallpapers.length === 0 && (
                <p className="text-xs text-zinc-500 py-4 text-center">
                  No uploaded wallpapers yet. Choose Synced (up to {MAX_SYNCED_WALLPAPERS} across devices) or This device.
                </p>
              )}
            </div>
          )}

          {tab === 'import' && (
            <div className="space-y-4 pt-1">
              <form onSubmit={handleUrlImport} className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <LinkIcon className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    required
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://example.com/wallpaper.jpg"
                    className="w-full rounded-lg bg-black/30 border border-white/[0.12] pl-8 pr-3 py-1.5 text-xs text-zinc-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={importingUrl}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {importingUrl ? 'Importing…' : 'Import URL'}
                </button>
              </form>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                <span className="text-xs text-zinc-400">
                  Extract images from a Chrome theme (.crx or .zip) locally in your browser.
                </span>
                <input
                  ref={archiveInputRef}
                  type="file"
                  accept=".crx,.zip"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleArchivePick(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => archiveInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer shrink-0"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Choose file
                </button>
              </div>

              {archiveImages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {archiveImages.map((img, i) => (
                    <button
                      key={`${img.name}-${i}`}
                      type="button"
                      onClick={async () => {
                        const res = await onUploadWallpaper(img.blob, img.name, uploadMode);
                        if (!res.ok || !res.id) onNotify(res.error || 'Upload failed.');
                        else {
                          selectChoice(
                            { type: uploadMode, id: res.id },
                            res.dominantColor,
                            res.palette,
                          );
                          onNotify(`Applied "${img.name}".`);
                        }
                      }}
                      className="overflow-hidden rounded-lg border border-white/10 hover:border-white/40 text-left cursor-pointer"
                    >
                      <img src={img.previewUrl} alt={img.name} className="h-16 w-full object-cover" />
                      <div className="px-2 py-1 text-[10px] text-zinc-300 truncate">{img.name}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'colors' && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => selectChoice({ type: 'none' })}
                  className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    activeChoice.type === 'none'
                      ? 'border-white bg-white/15 text-white'
                      : 'border-white/10 text-zinc-300'
                  }`}
                >
                  None (Base dark)
                </button>
                {SOLID_COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    title={hex}
                    aria-label={`Solid color ${hex}`}
                    onClick={() => selectChoice({ type: 'solid', color: hex })}
                    className={`w-8 h-8 rounded-lg border cursor-pointer ${
                      activeChoice.type === 'solid' && activeChoice.color === hex
                        ? 'border-white ring-1 ring-white/50'
                        : 'border-white/20'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {GRADIENT_PRESETS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      selectChoice({
                        type: 'gradient',
                        colorA: g.colorA,
                        colorB: g.colorB,
                        angle: g.angle,
                        presetId: g.id,
                      })
                    }
                    className={`h-14 rounded-lg border text-[11px] font-medium text-white/90 flex items-end p-2 cursor-pointer ${
                      activeChoice.type === 'gradient' && activeChoice.presetId === g.id
                        ? 'border-white ring-1 ring-white/50'
                        : 'border-white/15'
                    }`}
                    style={{
                      background: `linear-gradient(${g.angle}deg, ${g.colorA}, ${g.colorB})`,
                    }}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Adjustments & rotation">
        <SettingsRow
          id="wallpaper.adjustments"
          highlighted={highlightedId === 'wallpaper.adjustments'}
          title="Dim, blur & brightness"
          vertical
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SettingsSlider
              label="Dim overlay"
              value={activeAdjustments.dim}
              min={0}
              max={85}
              unit="%"
              onChange={(dim) => updateAdjustment({ dim })}
            />
            <SettingsSlider
              label="Blur"
              value={activeAdjustments.blur}
              min={0}
              max={24}
              unit="px"
              onChange={(blur) => updateAdjustment({ blur })}
            />
            <SettingsSlider
              label="Brightness"
              value={activeAdjustments.brightness}
              min={60}
              max={130}
              unit="%"
              onChange={(brightness) => updateAdjustment({ brightness })}
            />
          </div>
        </SettingsRow>

        <SettingsRow title="Image crop position">
          <SettingsSegmented<WallpaperPosition>
            ariaLabel="Wallpaper position"
            value={activeAdjustments.position}
            options={[
              { value: 'cover', label: 'Cover' },
              { value: 'center', label: 'Center' },
              { value: 'top', label: 'Top' },
            ]}
            onChange={(position) => updateAdjustment({ position })}
          />
        </SettingsRow>

        <SettingsRow
          id="wallpaper.rotation"
          highlighted={highlightedId === 'wallpaper.rotation'}
          title="Automatic rotation"
          description="Cycle wallpapers daily or on each new load."
        >
          <SettingsSegmented<WallpaperRotationMode>
            ariaLabel="Wallpaper rotation mode"
            value={appearance.rotationMode}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'daily', label: 'Daily' },
              { value: 'new-tab', label: 'New tab' },
            ]}
            onChange={(rotationMode) =>
              onUpdateAppearance({ ...appearance, rotationMode }, true)
            }
          />
        </SettingsRow>

        {appearance.rotationMode !== 'off' && (
          <SettingsRow title="Rotation pool">
            <SettingsSegmented<WallpaperRotationPool>
              ariaLabel="Wallpaper rotation pool"
              value={appearance.rotationPool}
              options={[
                { value: 'presets', label: 'Presets' },
                { value: 'library', label: 'Library' },
                { value: 'favorites', label: 'Favorites' },
              ]}
              onChange={(rotationPool) =>
                onUpdateAppearance({ ...appearance, rotationPool }, true)
              }
            />
          </SettingsRow>
        )}

        <SettingsRow
          id="wallpaper.deviceOverride"
          highlighted={highlightedId === 'wallpaper.deviceOverride'}
          title="Per-device wallpaper override"
          description="Keep a separate wallpaper on this browser without syncing it to other devices."
        >
          <SettingsToggle
            label="Per-device wallpaper override"
            checked={deviceOverride.enabled}
            onChange={(enabled) =>
              onUpdateDeviceOverride({
                enabled,
                choice: enabled ? activeChoice : null,
              })
            }
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  );
};
