import React, { useState } from 'react';
import { Check, Save, Trash2 } from 'lucide-react';
import type {
  AppearanceSettings,
  SavedCustomTheme,
  SurfaceStyle,
  ThemeColorMode,
  ThemeFont,
  ThemePresetDef,
  ThemeTextMode,
  UserProfile,
} from '../../types';
import { THEME_PRESETS, WALLPAPER_PRESET_MAP } from '../../data/themePresets';
import { MAX_CUSTOM_THEMES, saveCustomThemeList } from '../../utils/wallpaperUtils';
import type { UserPreferencesPatch } from '../../lib/firestoreWrites';
import {
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsSlider,
  SettingsToggle,
} from './SettingsControls';

const ACCENT_SWATCHES = [
  '#818cf8',
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#fbbf24',
  '#f472b6',
  '#60a5fa',
];

interface AppearancePanelProps {
  profile: UserProfile;
  appearance: AppearanceSettings;
  customThemes: readonly SavedCustomTheme[];
  highlightedId: string | null;
  livePreview: React.ReactNode;
  onPatch: (patch: UserPreferencesPatch) => void;
  onUpdateAppearance: (next: AppearanceSettings, immediate?: boolean) => void;
  onUpdateCustomThemes: (next: SavedCustomTheme[]) => void;
  onNotify: (msg: string) => void;
}

export const AppearancePanel: React.FC<AppearancePanelProps> = ({
  profile,
  appearance,
  customThemes,
  highlightedId,
  livePreview,
  onPatch,
  onUpdateAppearance,
  onUpdateCustomThemes,
  onNotify,
}) => {
  const [themeName, setThemeName] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  const applyThemePreset = (preset: ThemePresetDef) => {
    onUpdateAppearance(
      {
        ...appearance,
        selectedThemeId: preset.id,
        wallpaper: { type: 'preset', id: preset.wallpaperId },
        palette: { ...preset.palette },
        glass: { ...preset.glass },
        adjustments: { ...preset.adjustments },
      },
      true,
    );
  };

  const applyCustomTheme = (ct: SavedCustomTheme) => {
    onUpdateAppearance(
      {
        ...appearance,
        selectedThemeId: ct.id,
        wallpaper: ct.wallpaper,
        palette: { ...ct.palette },
        glass: { ...ct.glass },
        adjustments: { ...ct.adjustments },
      },
      true,
    );
  };

  const handleSaveCustomTheme = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = themeName.trim();
    if (!clean) return;
    const now = Date.now();
    const item: SavedCustomTheme = {
      id: `ct_${now.toString(36)}`,
      name: clean.slice(0, 40),
      baseThemeId: appearance.selectedThemeId,
      wallpaper: appearance.wallpaper,
      palette: { ...appearance.palette },
      glass: { ...appearance.glass },
      adjustments: { ...appearance.adjustments },
      createdAt: now,
      updatedAt: now,
    };
    const res = saveCustomThemeList(customThemes, item);
    if ('error' in res) {
      onNotify(res.error);
      return;
    }
    onUpdateCustomThemes(res.next);
    setThemeName('');
    setSavingForm(false);
    onNotify(`Saved theme "${item.name}".`);
  };

  const handleDeleteCustomTheme = (id: string) => {
    onUpdateCustomThemes(customThemes.filter((t) => t.id !== id));
    onNotify('Removed saved theme.');
  };

  return (
    <div className="space-y-6">
      {livePreview}

      <SettingsSection
        title="Theme presets"
        description="Clicking a theme updates wallpaper, palette, and glass finish immediately."
      >
        <SettingsRow
          id="appearance.themePreset"
          highlighted={highlightedId === 'appearance.themePreset'}
          title="Curated themes"
          vertical
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {THEME_PRESETS.map((preset) => {
              const active = appearance.selectedThemeId === preset.id;
              const wp = WALLPAPER_PRESET_MAP.get(preset.wallpaperId);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyThemePreset(preset)}
                  className={`group relative overflow-hidden rounded-lg border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-white ring-1 ring-white/50'
                      : 'border-white/[0.1] hover:border-white/30'
                  }`}
                >
                  <div
                    className="h-16 w-full relative"
                    style={{ backgroundColor: preset.palette.backgroundColor }}
                  >
                    {wp?.thumb && (
                      <img
                        src={wp.thumb}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                    <span
                      className="absolute top-1.5 right-1.5 w-3 h-3 rounded-full border border-white/40"
                      style={{ backgroundColor: preset.palette.accentHex }}
                    />
                    {active && (
                      <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-white text-zinc-950 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                  <div className="px-2 py-1.5 bg-zinc-950/90 text-[11px] font-medium text-zinc-100 truncate">
                    {preset.name}
                  </div>
                </button>
              );
            })}
          </div>
        </SettingsRow>

        <SettingsRow
          title={`Saved custom themes (${customThemes.length}/${MAX_CUSTOM_THEMES})`}
          description="Snapshot your current wallpaper, palette, and glass settings."
          vertical={customThemes.length > 0 || savingForm}
        >
          <div className="space-y-2.5">
            {!savingForm ? (
              <button
                type="button"
                disabled={customThemes.length >= MAX_CUSTOM_THEMES}
                onClick={() => setSavingForm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-zinc-100 cursor-pointer disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                Save current look
              </button>
            ) : (
              <form onSubmit={handleSaveCustomTheme} className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  maxLength={40}
                  value={themeName}
                  onChange={(e) => setThemeName(e.target.value)}
                  placeholder="Theme name…"
                  className="flex-1 rounded-lg bg-black/30 border border-white/[0.14] px-3 py-1.5 text-xs text-zinc-100"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 text-xs font-medium cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setSavingForm(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            )}

            {customThemes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {customThemes.map((ct) => (
                  <div
                    key={ct.id}
                    className={`inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-lg border text-xs ${
                      appearance.selectedThemeId === ct.id
                        ? 'bg-white/[0.12] border-white/40 text-white'
                        : 'bg-white/[0.04] border-white/[0.08] text-zinc-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applyCustomTheme(ct)}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: ct.palette.accentHex }}
                      />
                      <span>{ct.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomTheme(ct.id)}
                      aria-label={`Delete saved theme ${ct.name}`}
                      className="p-1 rounded text-zinc-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Colors & contrast">
        <SettingsRow
          id="appearance.accentColor"
          highlighted={highlightedId === 'appearance.accentColor'}
          title="Color mode"
          description="Match your active wallpaper automatically or pick custom colors."
        >
          <SettingsSegmented<ThemeColorMode>
            ariaLabel="Color mode"
            value={appearance.palette.mode}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'palette', label: 'Palette' },
              { value: 'manual', label: 'Manual' },
            ]}
            onChange={(mode) =>
              onUpdateAppearance(
                {
                  ...appearance,
                  palette: { ...appearance.palette, mode, matchWallpaper: mode === 'auto' },
                },
                true,
              )
            }
          />
        </SettingsRow>

        <SettingsRow
          title="Accent color"
          description="Used for active indicators, toggles, focus rings, and highlights."
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {ACCENT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Accent ${hex}`}
                onClick={() =>
                  onUpdateAppearance(
                    {
                      ...appearance,
                      palette: {
                        ...appearance.palette,
                        mode: 'manual',
                        matchWallpaper: false,
                        accentHex: hex,
                      },
                    },
                    true,
                  )
                }
                className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                  appearance.palette.accentHex.toLowerCase() === hex
                    ? 'border-white scale-110'
                    : 'border-white/25 hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <input
              type="color"
              aria-label="Custom accent color"
              value={appearance.palette.accentHex}
              onChange={(e) =>
                onUpdateAppearance({
                  ...appearance,
                  palette: {
                    ...appearance.palette,
                    mode: 'manual',
                    matchWallpaper: false,
                    accentHex: e.target.value,
                  },
                })
              }
              className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
            />
          </div>
        </SettingsRow>

        <SettingsRow
          title="Match wallpaper automatically"
          description="Updates accent suggestions when you pick a new wallpaper."
        >
          <SettingsToggle
            label="Match wallpaper automatically"
            checked={appearance.palette.matchWallpaper}
            onChange={(matchWallpaper) =>
              onUpdateAppearance(
                { ...appearance, palette: { ...appearance.palette, matchWallpaper } },
                true,
              )
            }
          />
        </SettingsRow>

        <SettingsRow
          title="Hero text contrast"
          description="Auto picks light or dark hero text for WCAG AA legibility."
        >
          <SettingsSegmented<ThemeTextMode>
            ariaLabel="Hero text contrast"
            value={appearance.palette.textMode}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            onChange={(textMode) =>
              onUpdateAppearance(
                { ...appearance, palette: { ...appearance.palette, textMode } },
                true,
              )
            }
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Glass surface & typography">
        <SettingsRow
          id="appearance.surfaceStyle"
          highlighted={highlightedId === 'appearance.surfaceStyle'}
          title="Surface style"
          description="Switch panel material between translucent glass, heavy frost, or solid."
        >
          <SettingsSegmented<SurfaceStyle>
            ariaLabel="Surface style"
            value={profile.surfaceStyle ?? 'glass'}
            options={[
              { value: 'glass', label: 'Glass' },
              { value: 'frosted', label: 'Frosted' },
              { value: 'solid', label: 'Solid' },
            ]}
            onChange={(surfaceStyle) => onPatch({ surfaceStyle })}
          />
        </SettingsRow>

        <SettingsRow
          id="appearance.glassOpacity"
          highlighted={highlightedId === 'appearance.glassOpacity'}
          title="Panel finish"
          vertical
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SettingsSlider
              label="Opacity"
              value={appearance.glass.opacity}
              min={40}
              max={95}
              unit="%"
              onChange={(opacity) =>
                onUpdateAppearance({ ...appearance, glass: { ...appearance.glass, opacity } })
              }
            />
            <SettingsSlider
              label="Blur"
              value={appearance.glass.blur}
              min={8}
              max={36}
              unit="px"
              onChange={(blur) =>
                onUpdateAppearance({ ...appearance, glass: { ...appearance.glass, blur } })
              }
            />
            <SettingsSlider
              label="Corner radius"
              value={appearance.glass.radius}
              min={10}
              max={28}
              unit="px"
              onChange={(radius) =>
                onUpdateAppearance({ ...appearance, glass: { ...appearance.glass, radius } })
              }
            />
          </div>
        </SettingsRow>

        <SettingsRow
          id="appearance.themeFont"
          highlighted={highlightedId === 'appearance.themeFont'}
          title="Interface font"
          description="Applies cleanly across headings, buttons, and bookmark labels."
        >
          <SettingsSegmented<ThemeFont>
            ariaLabel="Interface font"
            value={profile.themeFont ?? 'jakarta'}
            options={[
              { value: 'jakarta', label: 'Jakarta' },
              { value: 'dm-sans', label: 'DM Sans' },
              { value: 'system', label: 'System' },
            ]}
            onChange={(themeFont) => onPatch({ themeFont })}
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  );
};
