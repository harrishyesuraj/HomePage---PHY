import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AiAgentView,
  AppearanceSettings,
  BookmarksColumnsMode,
  BookmarksFoldersDefault,
  BookmarksLoadBehavior,
  BookmarkSortMode,
  BuiltInAiAgentDef,
  CustomAppItem,
  GeocodingResult,
  PinnedShortcut,
  UserProfile,
} from '../../types';
import { DEFAULT_GOOGLE_APP_ORDER, GOOGLE_APPS } from '../../data/googleApps';
import { searchCities } from '../../utils/weather';
import type { UserPreferencesPatch } from '../../lib/firestoreWrites';
import { SiteFavicon } from '../SiteFavicon';
import { SearchSettingsSection } from '../SearchSettingsSection';
import {
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsToggle,
} from './SettingsControls';

export const SearchPanel: React.FC<{
  profile: UserProfile;
  highlightedId: string | null;
  onUpdatePreferences: (patch: UserPreferencesPatch) => Promise<void>;
}> = ({ profile, highlightedId, onUpdatePreferences }) => (
  <div
    id="setting-search.engines"
    className={`rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 transition-colors ${
      highlightedId === 'search.engines' ? 'ring-1 ring-white/30' : ''
    }`}
  >
    <SearchSettingsSection profile={profile} onUpdatePreferences={onUpdatePreferences} />
  </div>
);

export const ShortcutsPanel: React.FC<{
  appearance: AppearanceSettings;
  shortcuts: readonly PinnedShortcut[];
  highlightedId: string | null;
  onUpdateAppearance: (next: AppearanceSettings, immediate?: boolean) => void;
  onAddShortcut: (input: { title: string; url: string }) => Promise<string | null>;
  onRemoveShortcut: (id: string) => Promise<void>;
  onReorderShortcuts: (next: PinnedShortcut[]) => Promise<void>;
}> = ({
  appearance,
  shortcuts,
  highlightedId,
  onUpdateAppearance,
  onAddShortcut,
  onRemoveShortcut,
  onReorderShortcuts,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await onAddShortcut({ title, url });
    if (res) setErr(res);
    else {
      setTitle('');
      setUrl('');
    }
  };

  const move = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= shortcuts.length) return;
    const next = [...shortcuts];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onReorderShortcuts(next.map((s, i) => ({ ...s, order: i }))).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <SettingsSection title="Pinned hero row">
        <SettingsRow
          id="shortcuts.manage"
          highlighted={highlightedId === 'shortcuts.manage'}
          title="Show shortcuts below search bar"
          description="Displays one row of quick-access tiles centered on your hero screen."
        >
          <SettingsToggle
            label="Show shortcuts below search bar"
            checked={appearance.showShortcuts}
            onChange={(showShortcuts) =>
              onUpdateAppearance({ ...appearance, showShortcuts }, true)
            }
          />
        </SettingsRow>

        <SettingsRow title="Add a shortcut" vertical>
          <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              maxLength={40}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. GitHub)"
              className="sm:w-44 rounded-lg bg-black/30 border border-white/[0.12] px-3 py-1.5 text-xs text-zinc-100"
            />
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com"
              className="flex-1 rounded-lg bg-black/30 border border-white/[0.12] px-3 py-1.5 text-xs text-zinc-100"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>
          {err && <p className="text-xs text-rose-300">{err}</p>}
        </SettingsRow>

        {shortcuts.map((s, idx) => (
          <SettingsRow key={s.id} title={s.title} description={s.url}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => move(idx, -1)}
                aria-label={`Move ${s.title} up`}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === shortcuts.length - 1}
                onClick={() => move(idx, 1)}
                aria-label={`Move ${s.title} down`}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onRemoveShortcut(s.id)}
                aria-label={`Remove ${s.title}`}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/[0.08] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </SettingsRow>
        ))}

        {shortcuts.length === 0 && (
          <div className="px-4 py-6 text-center text-xs text-zinc-500">
            No pinned shortcuts yet. Add one above or click the pin icon on any bookmark or app.
          </div>
        )}
      </SettingsSection>
    </div>
  );
};

export const AppsPanel: React.FC<{
  customApps: readonly CustomAppItem[];
  highlightedId: string | null;
  onResetGoogleOrder: (order: string[]) => Promise<void>;
  onDeleteCustomApp: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}> = ({ customApps, highlightedId, onResetGoogleOrder, onDeleteCustomApp, onNotify }) => (
  <div className="space-y-6">
    <SettingsSection
      title={`Google apps (${GOOGLE_APPS.length} locked)`}
      description="Official Google apps are permanently locked so they can never be accidentally deleted or hidden. Reorder them directly in the launcher."
    >
      <SettingsRow
        id="apps.googleOrder"
        highlighted={highlightedId === 'apps.googleOrder'}
        title="Default Google apps order"
        description="Restore all 25 Google apps to their original sequence."
      >
        <button
          type="button"
          onClick={async () => {
            await onResetGoogleOrder([...DEFAULT_GOOGLE_APP_ORDER]);
            onNotify('Reset Google apps order.');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset order
        </button>
      </SettingsRow>

      <div className="px-4 py-3 flex flex-wrap gap-2">
        {GOOGLE_APPS.map((app) => (
          <span
            key={app.id}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07] text-xs text-zinc-200"
          >
            <img src={app.iconSrc} alt="" className="w-3.5 h-3.5" />
            <span>{app.title}</span>
            <Lock className="w-2.5 h-2.5 text-zinc-500" />
          </span>
        ))}
      </div>
    </SettingsSection>

    <SettingsSection title={`Custom apps (${customApps.length})`}>
      {customApps.length === 0 ? (
        <div
          id="setting-apps.customApps"
          className="px-4 py-6 text-center text-xs text-zinc-500"
        >
          No custom apps added yet. Use the &ldquo;+ Add app&rdquo; button inside the launcher.
        </div>
      ) : (
        customApps.map((app, idx) => (
          <SettingsRow
            key={app.id}
            id={idx === 0 ? 'apps.customApps' : undefined}
            highlighted={highlightedId === 'apps.customApps' && idx === 0}
            title={app.title}
            description={app.url}
          >
            <div className="flex items-center gap-2">
              <SiteFavicon
                title={app.title}
                url={app.url}
                iconUrl={app.iconUrl}
                sizeClass="w-5 h-5"
                textClass="text-[10px]"
              />
              <button
                type="button"
                onClick={() => onDeleteCustomApp(app.id)}
                aria-label={`Delete ${app.title}`}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/[0.08] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </SettingsRow>
        ))
      )}
    </SettingsSection>
  </div>
);

export const AiAgentsPanel: React.FC<{
  profile: UserProfile;
  visibleAgents: readonly AiAgentView[];
  hiddenBuiltInAgents: readonly BuiltInAiAgentDef[];
  highlightedId: string | null;
  onPatch: (patch: UserPreferencesPatch) => void;
  onHideBuiltIn: (id: string) => Promise<void>;
  onRestoreBuiltIn: (id: string) => Promise<void>;
  onDeleteCustomAgent: (id: string) => Promise<void>;
}> = ({
  profile,
  visibleAgents,
  hiddenBuiltInAgents,
  highlightedId,
  onPatch,
  onHideBuiltIn,
  onRestoreBuiltIn,
  onDeleteCustomAgent,
}) => (
  <div className="space-y-6">
    <SettingsSection title="Prompt history">
      <SettingsRow
        id="ai.manage"
        highlighted={highlightedId === 'ai.manage'}
        title="Save recent prompts"
        description="Stores your recent AI prompt launches privately in your Firebase account."
      >
        <SettingsToggle
          label="Save recent prompts"
          checked={profile.saveRecentPrompts}
          onChange={(saveRecentPrompts) => onPatch({ saveRecentPrompts })}
        />
      </SettingsRow>
    </SettingsSection>

    <SettingsSection title={`Visible agents (${visibleAgents.length})`}>
      {visibleAgents.map((agent) => (
        <SettingsRow key={agent.id} title={agent.name} description={agent.url}>
          <div className="flex items-center gap-2">
            <img
              src={agent.iconSrc}
              alt=""
              className={`w-4 h-4 rounded ${agent.invertOnDark ? 'invert' : ''}`}
            />
            {agent.isBuiltIn ? (
              <button
                type="button"
                onClick={() => onHideBuiltIn(agent.id)}
                className="px-2.5 py-1 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                Hide
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onDeleteCustomAgent(agent.id)}
                aria-label={`Delete ${agent.name}`}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/[0.08] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </SettingsRow>
      ))}
    </SettingsSection>

    {hiddenBuiltInAgents.length > 0 && (
      <SettingsSection title={`Hidden built-in agents (${hiddenBuiltInAgents.length})`}>
        {hiddenBuiltInAgents.map((agent) => (
          <SettingsRow key={agent.id} title={agent.name} description={agent.url}>
            <button
              type="button"
              onClick={() => onRestoreBuiltIn(agent.id)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
            >
              Restore
            </button>
          </SettingsRow>
        ))}
      </SettingsSection>
    )}
  </div>
);

export const BookmarksSettingsPanel: React.FC<{
  profile: UserProfile;
  highlightedId: string | null;
  bookmarkCount: number;
  folderCount: number;
  onPatch: (patch: UserPreferencesPatch) => void;
  onOpenChromeSync: () => void;
  onOpenImportModal: () => void;
  onExportHtml: () => void;
  onExportJson: () => void;
}> = ({
  profile,
  highlightedId,
  bookmarkCount,
  folderCount,
  onPatch,
  onOpenChromeSync,
  onOpenImportModal,
  onExportHtml,
  onExportJson,
}) => (
  <div className="space-y-6">
    <SettingsSection title="Startup & folding">
      <SettingsRow
        id="bookmarks.loadBehavior"
        highlighted={highlightedId === 'bookmarks.loadBehavior'}
        title="When page loads"
        description="Starts closed by default so your home page stays fast and uncluttered."
      >
        <SettingsSegmented<BookmarksLoadBehavior>
          ariaLabel="Bookmarks load behavior"
          value={profile.bookmarksLoadBehavior ?? 'closed'}
          options={[
            { value: 'closed', label: 'Always closed' },
            { value: 'remember', label: 'Remember' },
            { value: 'open', label: 'Always open' },
          ]}
          onChange={(bookmarksLoadBehavior) => onPatch({ bookmarksLoadBehavior })}
        />
      </SettingsRow>

      <SettingsRow
        id="bookmarks.foldersDefault"
        highlighted={highlightedId === 'bookmarks.foldersDefault'}
        title="Folders when opened"
        description="Default expand/collapse state for bookmark folders."
      >
        <SettingsSegmented<BookmarksFoldersDefault>
          ariaLabel="Folders default state"
          value={profile.bookmarksFoldersDefault ?? 'collapsed'}
          options={[
            { value: 'collapsed', label: 'All collapsed' },
            { value: 'expanded', label: 'All expanded' },
          ]}
          onChange={(bookmarksFoldersDefault) => onPatch({ bookmarksFoldersDefault })}
        />
      </SettingsRow>
    </SettingsSection>

    <SettingsSection title="Display & columns">
      <SettingsRow
        id="bookmarks.display"
        highlighted={highlightedId === 'bookmarks.display'}
        title="Default sort order"
      >
        <SettingsSegmented<BookmarkSortMode>
          ariaLabel="Default bookmark sort"
          value={profile.bookmarksDefaultSort ?? 'custom'}
          options={[
            { value: 'custom', label: 'Custom' },
            { value: 'recent', label: 'Recent' },
            { value: 'alpha', label: 'A–Z' },
          ]}
          onChange={(bookmarksDefaultSort) => onPatch({ bookmarksDefaultSort })}
        />
      </SettingsRow>

      <SettingsRow
        title="Desktop folder columns"
        description="Auto uses 3 columns at ≥1280px and 4 columns at ≥1700px."
      >
        <SettingsSegmented<BookmarksColumnsMode>
          ariaLabel="Bookmark columns"
          value={profile.bookmarksColumns ?? 'auto'}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
            { value: '4', label: '4' },
          ]}
          onChange={(bookmarksColumns) => onPatch({ bookmarksColumns })}
        />
      </SettingsRow>

      <SettingsRow title="Show website favicons">
        <SettingsToggle
          label="Show website favicons"
          checked={profile.bookmarksShowFavicons ?? true}
          onChange={(bookmarksShowFavicons) => onPatch({ bookmarksShowFavicons })}
        />
      </SettingsRow>

      <SettingsRow title="Show domain names">
        <SettingsToggle
          label="Show domain names"
          checked={profile.bookmarksShowDomains ?? true}
          onChange={(bookmarksShowDomains) => onPatch({ bookmarksShowDomains })}
        />
      </SettingsRow>
    </SettingsSection>

    <SettingsSection
      title="Sync, import & export"
      description={`${bookmarkCount} links across ${folderCount} folders. Last Chrome sync: ${
        profile.lastChromeSyncAt
          ? new Date(profile.lastChromeSyncAt).toLocaleString()
          : 'Never'
      }.`}
    >
      <SettingsRow
        id="bookmarks.importExport"
        highlighted={highlightedId === 'bookmarks.importExport'}
        title="Manage bookmark data"
        vertical
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenChromeSync}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync from Chrome
          </button>
          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import HTML / JSON
          </button>
          <button
            type="button"
            onClick={onExportHtml}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export HTML
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-100 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>
      </SettingsRow>
    </SettingsSection>
  </div>
);

export const WeatherPanel: React.FC<{
  profile: UserProfile;
  highlightedId: string | null;
  onPatch: (patch: UserPreferencesPatch) => void;
  onUpdateManualCity: (city: string, lat: number | null, lon: number | null) => Promise<void>;
  onRefreshWeather: () => void;
  onNotify: (msg: string) => void;
}> = ({
  profile,
  highlightedId,
  onPatch,
  onUpdateManualCity,
  onRefreshWeather,
  onNotify,
}) => {
  const [cityQuery, setCityQuery] = useState(profile.manualCity || '');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cityQuery.trim().length < 2) return;
    setSearching(true);
    try {
      const list = await searchCities(cityQuery.trim());
      setResults(list);
      if (list.length === 0) onNotify('No matching cities found.');
    } catch {
      onNotify('City lookup failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      <SettingsSection title="Weather preferences">
        <SettingsRow
          id="weather.location"
          highlighted={highlightedId === 'weather.location'}
          title="Temperature unit"
        >
          <SettingsSegmented<'c' | 'f'>
            ariaLabel="Temperature unit"
            value={profile.useCelsius ? 'c' : 'f'}
            options={[
              { value: 'c', label: '°C Celsius' },
              { value: 'f', label: '°F Fahrenheit' },
            ]}
            onChange={(v) => onPatch({ useCelsius: v === 'c' })}
          />
        </SettingsRow>

        <SettingsRow
          title="Current location mode"
          description={
            profile.manualCity
              ? `Manual city: ${profile.manualCity}`
              : 'Automatic geolocation (falls back to Chennai, Tamil Nadu if unavailable).'
          }
        >
          <div className="flex items-center gap-2">
            {profile.manualCity && (
              <button
                type="button"
                onClick={async () => {
                  await onUpdateManualCity('', null, null);
                  setCityQuery('');
                  setResults([]);
                  onNotify('Switched to automatic location.');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs text-zinc-100 cursor-pointer"
              >
                Use automatic
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onRefreshWeather();
                onNotify('Refreshing weather…');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs text-zinc-100 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
        </SettingsRow>

        <SettingsRow title="Set manual city" vertical>
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Search city (e.g. Coimbatore, Bengaluru)…"
                className="w-full rounded-lg bg-black/30 border border-white/[0.12] pl-8 pr-3 py-1.5 text-xs text-zinc-100"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Search'}
            </button>
          </form>

          {results.length > 0 && (
            <div className="rounded-lg border border-white/[0.08] divide-y divide-white/[0.06] overflow-hidden">
              {results.map((r, i) => {
                const label = [r.name, r.admin1, r.country].filter(Boolean).join(', ');
                return (
                  <button
                    key={`${r.latitude}-${r.longitude}-${i}`}
                    type="button"
                    onClick={async () => {
                      await onUpdateManualCity(r.name, r.latitude, r.longitude);
                      setCityQuery(r.name);
                      setResults([]);
                      onNotify(`Weather location set to ${r.name}.`);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </SettingsRow>
      </SettingsSection>
    </div>
  );
};
