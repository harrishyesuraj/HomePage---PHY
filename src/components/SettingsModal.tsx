import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  AccentColor,
  GeocodingResult,
  ImportedBookmarkEntry,
  SearchProvider,
  UserProfile,
  WallpaperPreset,
} from '../types';
import { searchCities } from '../utils/weather';
import { getExternalLinkAttrs } from '../utils/linkAttrs';
import { DEFAULT_GOOGLE_APP_ORDER } from '../data/googleApps';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';

export type SettingsTab = 'general' | 'bookmarks' | 'widgets' | 'weather' | 'sync' | 'domain';

export type UserPreferencesPatch = Partial<{
  accentColor: AccentColor;
  useCelsius: boolean;
  showClock: boolean;
  showGreeting: boolean;
  showNotes: boolean;
  showSearch: boolean;
  searchProvider: SearchProvider;
  openLinksInNewTab: boolean;
  saveRecentPrompts: boolean;
  showWallpaperTuning: boolean;
  wallpaperPreset: WallpaperPreset;
  glassOpacity: number;
  hiddenAiAgentIds: string[];
}>;

interface SettingsModalProps {
  open: boolean;
  initialTab: SettingsTab;
  profile: UserProfile | null;
  legacyBookmarks: ImportedBookmarkEntry[];
  onClose: () => void;
  onUpdatePreferences: (patch: UserPreferencesPatch) => Promise<void>;
  onResetGoogleOrder: (order: string[]) => Promise<void>;
  onUpdateManualCity: (city: string, lat: number | null, lon: number | null) => Promise<void>;
  onOpenImportModal: () => void;
  onImportLegacy: () => Promise<void>;
  onExportJson: () => void;
  onExportHtml: () => void;
}

const ACCENTS: Array<{ id: AccentColor; label: string; swatch: string }> = [
  { id: 'indigo', label: 'Indigo', swatch: '#6366f1' },
  { id: 'sky', label: 'Sky', swatch: '#38bdf8' },
  { id: 'emerald', label: 'Emerald', swatch: '#10b981' },
  { id: 'violet', label: 'Violet', swatch: '#8b5cf6' },
  { id: 'amber', label: 'Amber', swatch: '#f59e0b' },
  { id: 'rose', label: 'Rose', swatch: '#f43f5e' },
];

const WALLPAPERS: Array<{ id: WallpaperPreset; label: string; preview: string }> = [
  { id: 'midnight', label: 'Midnight', preview: 'linear-gradient(135deg, #1b2244, #06080d)' },
  { id: 'aurora', label: 'Aurora', preview: 'linear-gradient(135deg, #0d3a36, #1f2251)' },
  { id: 'ocean', label: 'Ocean', preview: 'linear-gradient(135deg, #0a3156, #040914)' },
  { id: 'ember', label: 'Ember', preview: 'linear-gradient(135deg, #431823, #0b0708)' },
  { id: 'graphite', label: 'Graphite', preview: 'linear-gradient(135deg, #272930, #090a0d)' },
];

const SEARCH_PROVIDERS: Array<{ id: SearchProvider; label: string }> = [
  { id: 'google', label: 'Google' },
  { id: 'duckduckgo', label: 'DuckDuckGo' },
  { id: 'bing', label: 'Bing' },
  { id: 'github', label: 'GitHub' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab,
  profile,
  legacyBookmarks,
  onClose,
  onUpdatePreferences,
  onResetGoogleOrder,
  onUpdateManualCity,
  onOpenImportModal,
  onImportLegacy,
  onExportJson,
  onExportHtml,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodingResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [migratingLegacy, setMigratingLegacy] = useState(false);
  const [legacyDone, setLegacyDone] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setCityResults([]);
      setCityQuery('');
      setLegacyDone(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !profile) return null;

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const firebaseAuthConsoleUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
  const externalLinkAttrs = getExternalLinkAttrs(profile.openLinksInNewTab);

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cityQuery.trim().length < 2) return;
    setSearchingCity(true);
    try {
      setCityResults(await searchCities(cityQuery));
    } finally {
      setSearchingCity(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'general', label: 'General' },
    { id: 'widgets', label: 'Widgets' },
    { id: 'bookmarks', label: 'Bookmarks' },
    { id: 'weather', label: 'Weather' },
    { id: 'sync', label: 'Extension sync' },
    { id: 'domain', label: 'Deployed domain' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="glass-popover w-full max-w-xl rounded-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 id="settings-modal-title" className="font-display text-base font-semibold text-zinc-100">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex items-center gap-1 px-4 py-2.5 border-b border-white/[0.08] overflow-x-auto scrollbar-none"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-white/[0.14] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6 overflow-y-auto scrollbar-thin space-y-5 text-sm">
          {tab === 'general' && (
            <>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-zinc-100 font-medium">Open links in</p>
                  <p className="text-xs text-zinc-400">
                    Ctrl/Cmd+click and middle-click always open in a new tab.
                  </p>
                </div>
                <div className="inline-flex p-1 rounded-xl bg-white/[0.05] border border-white/[0.08] shrink-0">
                  <button
                    type="button"
                    aria-pressed={!profile.openLinksInNewTab}
                    onClick={() => onUpdatePreferences({ openLinksInNewTab: false })}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      !profile.openLinksInNewTab
                        ? 'bg-white/[0.16] text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Same tab
                  </button>
                  <button
                    type="button"
                    aria-pressed={profile.openLinksInNewTab}
                    onClick={() => onUpdatePreferences({ openLinksInNewTab: true })}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      profile.openLinksInNewTab
                        ? 'bg-white/[0.16] text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    New tab
                  </button>
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-4 space-y-3">
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-zinc-100 font-medium">Top bar clock</p>
                    <p className="text-xs text-zinc-400">Display the current time in the header.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.showClock}
                    onChange={(e) => onUpdatePreferences({ showClock: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-zinc-100 font-medium">Greeting</p>
                    <p className="text-xs text-zinc-400">Show time-of-day greeting next to the clock.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.showGreeting}
                    onChange={(e) => onUpdatePreferences({ showGreeting: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 cursor-pointer"
                  />
                </label>
              </div>

              <div className="border-t border-white/[0.08] pt-4 space-y-2.5">
                <p className="text-zinc-100 font-medium">Accent color</p>
                <div className="flex flex-wrap gap-2">
                  {ACCENTS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ accentColor: a.id })}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs border transition-colors cursor-pointer ${
                        profile.accentColor === a.id
                          ? 'bg-white/[0.12] border-white/35 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: a.swatch }}
                      />
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-zinc-100 font-medium">Google apps order</p>
                  <p className="text-xs text-zinc-400">
                    All 25 official Google apps are locked and drag-reorderable.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onResetGoogleOrder(DEFAULT_GOOGLE_APP_ORDER)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-zinc-200 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset order
                </button>
              </div>
            </>
          )}

          {tab === 'widgets' && (
            <div className="space-y-4">
              <p className="text-xs text-zinc-400">
                Optional widgets are hidden by default to keep the dashboard clean and fast.
              </p>

              <div className="space-y-3.5">
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-zinc-100 font-medium">Web search bar</p>
                    <p className="text-xs text-zinc-400">Quick search across Google, DuckDuckGo, Bing, or GitHub.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.showSearch}
                    onChange={(e) => onUpdatePreferences({ showSearch: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 cursor-pointer"
                  />
                </label>

                {profile.showSearch && (
                  <div className="flex items-center justify-between gap-3 pl-3 border-l border-white/[0.08]">
                    <span className="text-xs text-zinc-400">Default search engine</span>
                    <div className="flex flex-wrap gap-1.5">
                      {SEARCH_PROVIDERS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onUpdatePreferences({ searchProvider: p.id })}
                          className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                            profile.searchProvider === p.id
                              ? 'bg-white/[0.16] text-white'
                              : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-zinc-100 font-medium">Personal notes</p>
                    <p className="text-xs text-zinc-400">Synced scratchpad notes stored privately in your account.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.showNotes}
                    onChange={(e) => onUpdatePreferences({ showNotes: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-zinc-100 font-medium">Wallpaper &amp; glass tuning bar</p>
                    <p className="text-xs text-zinc-400">Pin quick backdrop and glass opacity controls on the page.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.showWallpaperTuning}
                    onChange={(e) => onUpdatePreferences({ showWallpaperTuning: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 cursor-pointer pt-2 border-t border-white/[0.08]">
                  <div>
                    <p className="text-zinc-100 font-medium">Save recent AI prompts</p>
                    <p className="text-xs text-zinc-400">
                      Off by default. When enabled, prompts sent from the AI Agents bar are saved to your account with a one-click Delete all button.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={profile.saveRecentPrompts}
                    onChange={(e) => onUpdatePreferences({ saveRecentPrompts: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
                  />
                </label>
              </div>

              <div className="border-t border-white/[0.08] pt-4 space-y-3">
                <p className="text-zinc-100 font-medium">Backdrop &amp; glass</p>
                <div className="flex flex-wrap gap-2">
                  {WALLPAPERS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ wallpaperPreset: w.id })}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs border transition-colors cursor-pointer ${
                        profile.wallpaperPreset === w.id
                          ? 'bg-white/[0.12] border-white/35 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/20"
                        style={{ background: w.preview }}
                      />
                      {w.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center justify-between gap-4 pt-1">
                  <span className="text-xs text-zinc-400">Glass surface opacity</span>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={35}
                      max={95}
                      step={1}
                      value={profile.glassOpacity}
                      onChange={(e) =>
                        onUpdatePreferences({ glassOpacity: Number(e.target.value) })
                      }
                      className="w-32 accent-indigo-500 cursor-pointer"
                    />
                    <span className="text-xs tabular-nums text-zinc-200 w-9 text-right">
                      {profile.glassOpacity}%
                    </span>
                  </div>
                </label>
              </div>
            </div>
          )}

          {tab === 'bookmarks' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <p className="text-zinc-100 font-medium">Import</p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Import a Netscape HTML export from Chrome, Edge, Firefox, or Safari, or a JSON file.
                  The web app cannot read Chrome Sync directly — use this import flow or the companion
                  Chrome/Edge extension.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenImportModal();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import HTML / JSON
                  </button>
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-4 space-y-2">
                <p className="text-zinc-100 font-medium">One-time migration from old version</p>
                <p className="text-xs text-zinc-400">
                  {legacyBookmarks.length > 0
                    ? `Detected ${legacyBookmarks.length} bookmark${legacyBookmarks.length === 1 ? '' : 's'} in this browser's previous localStorage.`
                    : 'No legacy localStorage bookmarks found in this browser.'}
                </p>
                {legacyBookmarks.length > 0 && (
                  <button
                    type="button"
                    disabled={migratingLegacy || legacyDone}
                    onClick={async () => {
                      setMigratingLegacy(true);
                      try {
                        await onImportLegacy();
                        setLegacyDone(true);
                      } finally {
                        setMigratingLegacy(false);
                      }
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] text-xs font-medium text-zinc-100 disabled:opacity-50 cursor-pointer"
                  >
                    {migratingLegacy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {legacyDone ? 'Imported to cloud' : `Import ${legacyBookmarks.length} old bookmarks`}
                  </button>
                )}
              </div>

              <div className="border-t border-white/[0.08] pt-4 space-y-2">
                <p className="text-zinc-100 font-medium">Export all my data</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onExportJson}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs text-zinc-100 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export JSON backup
                  </button>
                  <button
                    type="button"
                    onClick={onExportHtml}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs text-zinc-100 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Netscape HTML
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'weather' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-zinc-100 font-medium">Temperature unit</p>
                  <p className="text-xs text-zinc-400">Applies across your signed-in devices.</p>
                </div>
                <div className="inline-flex p-1 rounded-xl bg-white/[0.05] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => onUpdatePreferences({ useCelsius: true })}
                    className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      profile.useCelsius ? 'bg-white/[0.16] text-white' : 'text-zinc-400'
                    }`}
                  >
                    °C
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdatePreferences({ useCelsius: false })}
                    className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      !profile.useCelsius ? 'bg-white/[0.16] text-white' : 'text-zinc-400'
                    }`}
                  >
                    °F
                  </button>
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-zinc-100 font-medium">Location override</p>
                    <p className="text-xs text-zinc-400">
                      {profile.manualCity
                        ? `Pinned to ${profile.manualCity}`
                        : 'Automatic: browser location → Chennai, Tamil Nadu fallback'}
                    </p>
                  </div>
                  {profile.manualCity && (
                    <button
                      type="button"
                      onClick={() => onUpdateManualCity('', null, null)}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs text-zinc-200 cursor-pointer"
                    >
                      Use auto
                    </button>
                  )}
                </div>

                <form onSubmit={handleCitySearch} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={cityQuery}
                      onChange={(e) => setCityQuery(e.target.value)}
                      placeholder="Search city (e.g. Coimbatore, Madurai, Tokyo)…"
                      className="glass-input w-full rounded-xl pl-8 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchingCity}
                    className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/20 text-xs font-medium text-zinc-100 cursor-pointer"
                  >
                    {searchingCity ? 'Searching…' : 'Search'}
                  </button>
                </form>

                {cityResults.length > 0 && (
                  <div className="space-y-1 border border-white/[0.08] rounded-xl p-1.5 bg-white/[0.02]">
                    {cityResults.map((c, idx) => {
                      const label = [c.name, c.admin1, c.country].filter(Boolean).join(', ');
                      return (
                        <button
                          key={`${c.latitude}-${c.longitude}-${idx}`}
                          type="button"
                          onClick={async () => {
                            await onUpdateManualCity(c.name, c.latitude, c.longitude);
                            setCityResults([]);
                            setCityQuery('');
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="truncate">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'sync' && (
            <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
              <p className="text-sm font-medium text-zinc-100">
                One-way Extension sync (Chrome &amp; Edge)
              </p>
              <p className="text-zinc-400">
                Your dashboard holds its own editable copy of your bookmarks. Syncing is strictly{' '}
                <strong className="text-zinc-200">one-way (Chrome → Dashboard)</strong> and only
                runs when you click <strong className="text-zinc-200">Sync from Chrome</strong>.
                Bookmarks added or edited here never modify Chrome.
              </p>
              <p className="text-zinc-400">
                The companion Manifest V3 extension (in the <code>/extension</code> folder) is{' '}
                <strong className="text-zinc-200">read-only toward Chrome</strong> — it requests
                only <code>bookmarks</code> and <code>storage</code> permissions, never signs into
                Firebase, and passes your bookmark tree directly to this already-signed-in tab. No
                Google Cloud OAuth setup is required.
              </p>
              <p className="text-zinc-400">
                To sync on a device without the extension, click{' '}
                <strong className="text-zinc-200">Upload snapshot</strong> inside the{' '}
                <strong className="text-zinc-200">Sync from Chrome</strong> modal to save a private,
                chunked copy under your Firestore account (<code>users/&#123;uid&#125;/snapshots/latest</code>).
                See <code>extension/README.md</code> for Chrome &amp; Edge load-unpacked steps.
              </p>
            </div>
          )}

          {tab === 'domain' && (
            <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
              <p className="text-sm font-medium text-zinc-100">
                Enable Google Sign-In on your deployed URL
              </p>
              <p className="text-zinc-400">
                Firebase blocks popup sign-in on unrecognized hostnames. Whenever you deploy to a
                shared or custom domain, add that hostname to your Firebase project&apos;s authorized
                domains list:
              </p>

              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/[0.09] px-3 py-2">
                <code className="text-zinc-100 truncate">{currentHost}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(currentHost).then(() => {
                      setCopiedHost(true);
                      setTimeout(() => setCopiedHost(false), 2000);
                    }).catch(() => {});
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 shrink-0 cursor-pointer"
                >
                  {copiedHost ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                  {copiedHost ? 'Copied' : 'Copy'}
                </button>
              </div>

              <ol className="list-decimal list-inside space-y-1.5 text-zinc-400">
                <li>
                  Open Firebase Console for project <code className="text-zinc-200">{FIREBASE_PROJECT_ID}</code>.
                </li>
                <li>
                  Go to <strong className="text-zinc-200">Authentication → Settings → Authorized domains</strong>.
                </li>
                <li>
                  Click <strong className="text-zinc-200">Add domain</strong> and paste your deployed hostname (no <code>https://</code> or path).
                </li>
                <li>Save and refresh your deployed dashboard — Google Sign-In will work immediately.</li>
              </ol>

              <a
                href={firebaseAuthConsoleUrl}
                {...externalLinkAttrs}
                className="inline-flex items-center gap-1.5 text-zinc-100 hover:underline pt-1"
              >
                Open Firebase Authorized Domains
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
