import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type {
  CustomSearchEngine,
  SearchBarPosition,
  SearchOpenInMode,
  UserProfile,
} from '../types';
import { BUILT_IN_SEARCH_ENGINES, DEFAULT_SEARCH_ENGINE_ID } from '../data/searchEngines';
import {
  getVisibleSearchEngines,
  resolveActiveSearchEngine,
  validateCustomSearchEngine,
} from '../utils/webSearch';
import {
  SEARCH_HISTORY_EVENT,
  SEARCH_PREFS_EVENT,
  clearLocalSearchHistory,
  readLocalSearchHistory,
  readLocalSearchPrefs,
  writeLocalSearchPrefs,
  type LocalSearchPrefs,
} from '../utils/localSearchHistory';
import {
  getExtensionHistoryStatus,
  type ExtensionHistoryStatus,
} from '../utils/extensionBridge';
import { resolveSiteFavicon } from '../lib/faviconClient';
import { EngineLogo } from './SearchBarWidget';

interface SearchSettingsSectionProps {
  profile: UserProfile;
  onUpdatePreferences: (
    patch: Partial<{
      showSearch: boolean;
      searchEngineId: string;
      hiddenSearchEngineIds: string[];
      customSearchEngines: CustomSearchEngine[];
      searchOpenIn: SearchOpenInMode;
      searchBarPosition: SearchBarPosition;
    }>,
  ) => Promise<void>;
}

const OPEN_IN_OPTIONS: Array<{ id: SearchOpenInMode; label: string }> = [
  { id: 'default', label: 'Follow global' },
  { id: 'same-tab', label: 'Same tab' },
  { id: 'new-tab', label: 'New tab' },
];

const POSITION_OPTIONS: Array<{ id: SearchBarPosition; label: string }> = [
  { id: 'top', label: 'Top' },
  { id: 'below-launcher', label: 'Below launcher' },
  { id: 'below-bookmarks', label: 'Below bookmarks' },
  { id: 'bottom', label: 'Bottom' },
];

export const SearchSettingsSection: React.FC<SearchSettingsSectionProps> = ({
  profile,
  onUpdatePreferences,
}) => {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [urlTemplate, setUrlTemplate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [localPrefs, setLocalPrefs] = useState<LocalSearchPrefs>(() => readLocalSearchPrefs());
  const [historyCount, setHistoryCount] = useState<number>(() => readLocalSearchHistory().length);
  const [confirmClear, setConfirmClear] = useState(false);
  const [extHistoryStatus, setExtHistoryStatus] = useState<ExtensionHistoryStatus | null>(null);

  useEffect(() => {
    const syncPrefs = () => setLocalPrefs(readLocalSearchPrefs());
    const syncHistory = () => setHistoryCount(readLocalSearchHistory().length);
    window.addEventListener(SEARCH_PREFS_EVENT, syncPrefs);
    window.addEventListener(SEARCH_HISTORY_EVENT, syncHistory);
    let active = true;
    getExtensionHistoryStatus().then((res) => {
      if (active) setExtHistoryStatus(res.status);
    });
    return () => {
      active = false;
      window.removeEventListener(SEARCH_PREFS_EVENT, syncPrefs);
      window.removeEventListener(SEARCH_HISTORY_EVENT, syncHistory);
    };
  }, []);

  const updateLocalPref = (patch: Partial<LocalSearchPrefs>) => {
    setLocalPrefs(writeLocalSearchPrefs(patch));
  };

  const hiddenIds = profile.hiddenSearchEngineIds ?? [];
  const customEngines = profile.customSearchEngines ?? [];

  const visibleEngines = useMemo(
    () => getVisibleSearchEngines(hiddenIds, customEngines),
    [hiddenIds, customEngines],
  );
  const activeEngine = useMemo(
    () => resolveActiveSearchEngine(profile.searchEngineId, visibleEngines),
    [profile.searchEngineId, visibleEngines],
  );
  const hiddenBuiltIns = useMemo(
    () => BUILT_IN_SEARCH_ENGINES.filter((e) => hiddenIds.includes(e.id)),
    [hiddenIds],
  );

  const openAddForm = () => {
    setEditingId(null);
    setAdding(true);
    setName('');
    setUrlTemplate('');
    setFormError(null);
  };

  const openEditForm = (engine: CustomSearchEngine) => {
    setAdding(false);
    setEditingId(engine.id);
    setName(engine.name);
    setUrlTemplate(engine.urlTemplate);
    setFormError(null);
  };

  const closeForm = () => {
    setAdding(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleSaveCustomEngine = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCustomSearchEngine({ name, urlTemplate });
    if (!check.ok || !check.name || !check.urlTemplate) {
      setFormError(check.error ?? 'Invalid search engine.');
      return;
    }

    const templateUrlForFavicon = check.urlTemplate.replace(/\{query\}/g, 'test');

    if (editingId) {
      const prev = customEngines.find((c) => c.id === editingId);
      const urlChanged = prev && prev.urlTemplate !== check.urlTemplate;
      const next = customEngines.map((c) =>
        c.id === editingId
          ? {
              ...c,
              name: check.name!,
              urlTemplate: check.urlTemplate!,
              iconUrl: urlChanged ? '' : c.iconUrl,
            }
          : c,
      );
      await onUpdatePreferences({ customSearchEngines: next });
      closeForm();

      if (urlChanged || !prev?.iconUrl) {
        resolveSiteFavicon(templateUrlForFavicon).then((iconUrl) => {
          if (!iconUrl) return;
          const updated = next.map((c) => (c.id === editingId ? { ...c, iconUrl } : c));
          onUpdatePreferences({ customSearchEngines: updated }).catch(() => {});
        });
      }
      return;
    }

    if (customEngines.length >= 30) {
      setFormError('You can add up to 30 custom search engines.');
      return;
    }

    const newId = `eng-${Date.now().toString(36)}`;
    const newEntry: CustomSearchEngine = {
      id: newId,
      name: check.name,
      urlTemplate: check.urlTemplate,
      iconUrl: '',
    };
    const next = [...customEngines, newEntry];
    await onUpdatePreferences({ customSearchEngines: next });
    closeForm();

    // Fetch and cache the real official favicon through our authenticated /api/favicon route
    resolveSiteFavicon(templateUrlForFavicon).then((iconUrl) => {
      if (!iconUrl) return;
      const updated = next.map((c) => (c.id === newId ? { ...c, iconUrl } : c));
      onUpdatePreferences({ customSearchEngines: updated }).catch(() => {});
    });
  };

  const handleRemoveEngine = async (engineId: string, isBuiltIn: boolean) => {
    if (visibleEngines.length <= 1) return;

    const remaining = visibleEngines.filter((e) => e.id !== engineId);
    const nextActiveId =
      activeEngine.id === engineId ? remaining[0]?.id ?? DEFAULT_SEARCH_ENGINE_ID : activeEngine.id;

    if (isBuiltIn) {
      const nextHidden = Array.from(new Set([...hiddenIds, engineId]));
      await onUpdatePreferences({
        hiddenSearchEngineIds: nextHidden,
        searchEngineId: nextActiveId,
      });
    } else {
      const nextCustom = customEngines.filter((c) => c.id !== engineId);
      await onUpdatePreferences({
        customSearchEngines: nextCustom,
        searchEngineId: nextActiveId,
      });
      if (editingId === engineId) closeForm();
    }
  };

  const handleRestoreBuiltIn = async (engineId: string) => {
    await onUpdatePreferences({
      hiddenSearchEngineIds: hiddenIds.filter((id) => id !== engineId),
    });
  };

  const handleResetBuiltIns = async () => {
    await onUpdatePreferences({
      hiddenSearchEngineIds: [],
      searchEngineId: DEFAULT_SEARCH_ENGINE_ID,
    });
  };

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-zinc-100 font-medium">Show search bar</p>
            <p className="text-xs text-zinc-400">
              Web search only. Press{' '}
              <kbd className="px-1 py-0.5 rounded bg-white/10 text-[10px]">/</kbd> to focus and{' '}
              <kbd className="px-1 py-0.5 rounded bg-white/10 text-[10px]">Esc</kbd> to clear.
            </p>
          </div>
          <input
            type="checkbox"
            checked={profile.showSearch}
            onChange={(e) => onUpdatePreferences({ showSearch: e.target.checked })}
            className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-zinc-100 font-medium">Default engine</p>
            <p className="text-xs text-zinc-400">Syncs automatically across your signed-in devices.</p>
          </div>
          <select
            aria-label="Default search engine"
            value={activeEngine.id}
            onChange={(e) => onUpdatePreferences({ searchEngineId: e.target.value })}
            className="glass-input rounded-xl px-3 py-1.5 text-xs font-medium text-zinc-100 bg-zinc-950 min-h-[36px] cursor-pointer"
          >
            {visibleEngines.map((engine) => (
              <option key={engine.id} value={engine.id}>
                {engine.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-zinc-100 font-medium">Open search results in</p>
            <p className="text-xs text-zinc-400">
              Global default is currently{' '}
              <span className="text-zinc-200">
                {profile.openLinksInNewTab ? 'New tab' : 'Same tab'}
              </span>
              . Ctrl/Cmd+Enter always opens in a new tab.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-white/[0.05] border border-white/[0.08] shrink-0">
            {OPEN_IN_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={profile.searchOpenIn === opt.id}
                onClick={() => onUpdatePreferences({ searchOpenIn: opt.id })}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  profile.searchOpenIn === opt.id
                    ? 'bg-white/[0.16] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-zinc-100 font-medium">Search bar position</p>
            <p className="text-xs text-zinc-400">Move the search bar relative to other sections.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {POSITION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={profile.searchBarPosition === opt.id}
                onClick={() => onUpdatePreferences({ searchBarPosition: opt.id })}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  profile.searchBarPosition === opt.id
                    ? 'bg-white/[0.16] text-white'
                    : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.08] space-y-4">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-zinc-100 font-medium">Live suggestions</p>
              <p className="text-xs text-zinc-400">
                What you type is sent to the search engine&apos;s suggestion service through this
                app&apos;s server.
              </p>
            </div>
            <input
              type="checkbox"
              checked={localPrefs.liveSuggestions}
              onChange={(e) => updateLocalPref({ liveSuggestions: e.target.checked })}
              className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-zinc-100 font-medium">Remember my searches on this device</p>
              <p className="text-xs text-zinc-400">
                Stored only in this browser (up to 100 searches, never synced to Firestore). Cleared
                when you sign out.
              </p>
            </div>
            <input
              type="checkbox"
              checked={localPrefs.rememberSearches}
              onChange={(e) => updateLocalPref({ rememberSearches: e.target.checked })}
              className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-zinc-100 font-medium">Clear search history</p>
              <p className="text-xs text-zinc-400">
                {historyCount === 0
                  ? 'No saved searches on this device.'
                  : `${historyCount} saved ${historyCount === 1 ? 'search' : 'searches'} on this device.`}
              </p>
            </div>
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearLocalSearchHistory();
                    setHistoryCount(0);
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/80 hover:bg-rose-500 text-xs font-medium text-white cursor-pointer"
                >
                  Confirm clear
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={historyCount === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium text-zinc-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear search history
              </button>
            )}
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-zinc-100 font-medium">Include Chrome search history</p>
              <p className="text-xs text-zinc-400">
                Read-only via the companion extension. Kept in memory only for the open dropdown.
                {extHistoryStatus === 'needs-update'
                  ? ' Reload the extension to approve the History permission.'
                  : extHistoryStatus === 'not-installed'
                    ? ' Extension not detected.'
                    : ''}
              </p>
            </div>
            <input
              type="checkbox"
              checked={localPrefs.includeChromeHistory}
              onChange={(e) => updateLocalPref({ includeChromeHistory: e.target.checked })}
              className="w-4 h-4 accent-indigo-500 cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-zinc-100 font-medium">Include visited pages from Chrome</p>
              <p className="text-xs text-zinc-400">
                Show up to 4 matching http/https pages from your Chrome history while typing.
              </p>
            </div>
            <input
              type="checkbox"
              disabled={!localPrefs.includeChromeHistory}
              checked={localPrefs.includeChromePages}
              onChange={(e) => updateLocalPref({ includeChromePages: e.target.checked })}
              className="w-4 h-4 accent-indigo-500 cursor-pointer disabled:opacity-40 shrink-0"
            />
          </label>
        </div>
      </div>

      <div className="border-t border-white/[0.08] pt-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-zinc-100 font-medium">Search engines</p>
            <p className="text-xs text-zinc-400">
              Add custom HTTPS engines (must include <code>&#123;query&#125;</code>) or hide engines you don&apos;t use.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {hiddenBuiltIns.length > 0 && (
              <button
                type="button"
                onClick={handleResetBuiltIns}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-300 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-xs font-medium text-zinc-950 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add engine
            </button>
          </div>
        </div>

        {(adding || editingId) && (
          <form
            onSubmit={handleSaveCustomEngine}
            className="rounded-xl bg-white/[0.04] border border-white/[0.1] p-3 space-y-2.5"
          >
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (e.g. Kagi, Perplexity, MDN)"
              aria-label="Custom engine name"
              className="glass-input w-full rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
            <input
              type="url"
              value={urlTemplate}
              onChange={(e) => setUrlTemplate(e.target.value)}
              placeholder="https://kagi.com/search?q={query}"
              aria-label="Custom engine URL template"
              className="glass-input w-full rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 font-mono"
            />
            {formError && <p className="text-xs text-rose-300">{formError}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="px-3 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1 rounded-lg bg-zinc-100 hover:bg-white text-xs font-medium text-zinc-950 cursor-pointer"
              >
                {editingId ? 'Save changes' : 'Add engine'}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-1.5 max-h-60 overflow-y-auto scrollbar-thin pr-0.5">
          {visibleEngines.map((engine) => {
            const customRecord = engine.isBuiltIn
              ? undefined
              : customEngines.find((c) => c.id === engine.id);
            const canRemove = visibleEngines.length > 1;
            const isDefault = engine.id === activeEngine.id;
            return (
              <div
                key={engine.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <EngineLogo engine={engine} sizeClass="w-4 h-4" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-100 font-medium truncate">{engine.name}</span>
                      {isDefault && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.12] text-zinc-200">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 truncate font-mono">
                      {engine.urlTemplate}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isDefault && (
                    <button
                      type="button"
                      onClick={() => onUpdatePreferences({ searchEngineId: engine.id })}
                      className="px-2 py-1 rounded-lg text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
                    >
                      Use
                    </button>
                  )}
                  {customRecord && (
                    <button
                      type="button"
                      onClick={() => openEditForm(customRecord)}
                      aria-label={`Edit ${engine.name}`}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canRemove}
                    onClick={() => handleRemoveEngine(engine.id, engine.isBuiltIn)}
                    aria-label={`Remove ${engine.name}`}
                    title={canRemove ? `Remove ${engine.name}` : 'At least one engine is required'}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-200 hover:bg-rose-500/15 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {hiddenBuiltIns.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <p className="text-[11px] uppercase tracking-wider text-zinc-500">Hidden built-in engines</p>
            <div className="flex flex-wrap gap-1.5">
              {hiddenBuiltIns.map((engine) => (
                <button
                  key={engine.id}
                  type="button"
                  onClick={() => handleRestoreBuiltIn(engine.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-300 cursor-pointer"
                >
                  <EngineLogo engine={engine} sizeClass="w-3.5 h-3.5" />
                  <span>Restore {engine.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
