import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Clock, Globe, Plus, Search, Settings, X } from 'lucide-react';
import type { SearchEngineView, SearchOpenInMode } from '../types';
import {
  buildWebSearchUrl,
  resolveActiveSearchEngine,
  resolveSearchOpenInNewTab,
} from '../utils/webSearch';
import {
  SEARCH_HISTORY_EVENT,
  SEARCH_PREFS_EVENT,
  buildSearchDropdownRows,
  readLocalSearchHistory,
  readLocalSearchPrefs,
  recordLocalSearch,
  removeLocalSearch,
  splitMatchHighlight,
  type ChromeHistoryPageItem,
  type ChromeHistoryQueryItem,
  type DropdownRowGroup,
  type LocalSearchHistoryItem,
  type LocalSearchPrefs,
  type SearchDropdownRow,
} from '../utils/localSearchHistory';
import { searchHistory as queryExtensionHistory } from '../utils/extensionBridge';
import { useSearchSuggestions } from '../hooks/useSearchSuggestions';
import { engineSupportsLiveSuggestions } from '../lib/suggestClient';
import { SiteFavicon } from './SiteFavicon';
import {
  OptionPicker,
  type OptionPickerFooterAction,
  type OptionPickerItem,
} from './OptionPicker';
import {
  DROPDOWN_ROW_BASE_CLASS,
  DROPDOWN_ROW_HIGHLIGHT_CLASS,
  DROPDOWN_ROW_IDLE_CLASS,
  DropdownPanel,
} from './DropdownPanel';

interface SearchBarWidgetProps {
  engines: readonly SearchEngineView[];
  activeEngineId: string;
  openLinksInNewTab: boolean;
  searchOpenIn: SearchOpenInMode;
  isTopPlacement?: boolean;
  onSelectEngine: (engineId: string) => void;
  onOpenSearchSettings?: () => void;
}

interface PanelRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

const ANIMATION_MS = 150;
const CHROME_HISTORY_DEBOUNCE_MS = 120;

const GROUP_LABELS: Readonly<Record<DropdownRowGroup, string>> = {
  recent: 'Recent',
  suggestions: 'Suggestions',
  pages: 'Visited pages',
};

function navigateToUrl(url: string, openInNewTab: boolean): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  if (openInNewTab) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export const EngineLogo: React.FC<{
  engine: Pick<SearchEngineView, 'name' | 'urlTemplate' | 'iconSrc'>;
  sizeClass?: string;
}> = ({ engine, sizeClass = 'w-5 h-5' }) => {
  if (engine.iconSrc.startsWith('/')) {
    return (
      <img
        src={engine.iconSrc}
        alt=""
        aria-hidden="true"
        className={`${sizeClass} rounded-sm object-contain shrink-0`}
      />
    );
  }
  const fallbackUrl = engine.urlTemplate.replace(/\{query\}/g, 'test');
  return (
    <SiteFavicon
      title={engine.name}
      url={fallbackUrl}
      iconUrl={engine.iconSrc}
      sizeClass={sizeClass}
      textClass="text-[11px]"
      roundedClass="rounded-sm"
    />
  );
};

export const SearchBarWidget: React.FC<SearchBarWidgetProps> = ({
  engines,
  activeEngineId,
  openLinksInNewTab,
  searchOpenIn,
  isTopPlacement = true,
  onSelectEngine,
  onOpenSearchSettings,
}) => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);

  const [prefs, setPrefs] = useState<LocalSearchPrefs>(() => readLocalSearchPrefs());
  const [appHistory, setAppHistory] = useState<LocalSearchHistoryItem[]>(() =>
    readLocalSearchHistory(),
  );
  const [chromeQueries, setChromeQueries] = useState<ChromeHistoryQueryItem[]>([]);
  const [chromePages, setChromePages] = useState<ChromeHistoryPageItem[]>([]);

  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [panelRect, setPanelRect] = useState<PanelRect | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const chromeReqSeqRef = useRef(0);

  const inputId = useId();
  const listboxId = useId();

  const activeEngine = useMemo(
    () => resolveActiveSearchEngine(activeEngineId, engines),
    [activeEngineId, engines],
  );

  // Sync device-local search preferences & history if changed in Settings or on sign-out
  useEffect(() => {
    const syncPrefs = () => setPrefs(readLocalSearchPrefs());
    const syncHistory = () => setAppHistory(readLocalSearchHistory());
    window.addEventListener(SEARCH_PREFS_EVENT, syncPrefs);
    window.addEventListener(SEARCH_HISTORY_EVENT, syncHistory);
    window.addEventListener('storage', syncPrefs);
    window.addEventListener('storage', syncHistory);
    return () => {
      window.removeEventListener(SEARCH_PREFS_EVENT, syncPrefs);
      window.removeEventListener(SEARCH_HISTORY_EVENT, syncHistory);
      window.removeEventListener('storage', syncPrefs);
      window.removeEventListener('storage', syncHistory);
    };
  }, []);

  // Fetch live engine suggestions (150ms debounce, min 1 char, AbortController)
  const shouldFetchSuggestions =
    focused &&
    !dismissed &&
    prefs.liveSuggestions &&
    query.trim().length >= 1 &&
    engineSupportsLiveSuggestions(activeEngine.id);

  const suggestions = useSearchSuggestions(query, shouldFetchSuggestions, activeEngine.id);

  // Query read-only Chrome history via companion extension (in-memory only, 1s timeout)
  useEffect(() => {
    if (!focused || dismissed || !prefs.includeChromeHistory) {
      if (!prefs.includeChromeHistory) {
        setChromeQueries([]);
        setChromePages([]);
      }
      return;
    }

    const mySeq = ++chromeReqSeqRef.current;
    const includePages = prefs.includeChromePages && query.trim().length >= 1;
    const timer = window.setTimeout(() => {
      queryExtensionHistory(query, 8, includePages, 1000).then((res) => {
        if (mySeq !== chromeReqSeqRef.current) return;
        setChromeQueries(res.queries);
        setChromePages(includePages ? res.pages : []);
      });
    }, query.trim().length === 0 ? 0 : CHROME_HISTORY_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [focused, dismissed, query, prefs.includeChromeHistory, prefs.includeChromePages]);

  const { rows, showGroupHeadings } = useMemo(
    () =>
      buildSearchDropdownRows({
        query,
        appHistory: prefs.rememberSearches ? appHistory : [],
        chromeQueries: prefs.includeChromeHistory ? chromeQueries : [],
        chromePages: prefs.includeChromeHistory && prefs.includeChromePages ? chromePages : [],
        suggestions: prefs.liveSuggestions ? suggestions : [],
        includeChromePages: prefs.includeChromeHistory && prefs.includeChromePages,
      }),
    [query, appHistory, chromeQueries, chromePages, suggestions, prefs],
  );

  const hasChromeItems = useMemo(
    () => rows.some((r) => r.kind === 'chrome-history' || r.kind === 'chrome-page'),
    [rows],
  );

  const isOpen = focused && !dismissed && rows.length > 0;

  // Keep highlight valid when rows change
  useEffect(() => {
    setHighlightedIdx(-1);
  }, [query, activeEngine.id, rows.length]);

  const computePanelRect = useCallback((): PanelRect | null => {
    const bar = barRef.current;
    if (!bar || typeof window === 'undefined') return null;
    const rect = bar.getBoundingClientRect();
    const gap = 8;
    const margin = 12;
    const visibleHeight = window.visualViewport?.height ?? window.innerHeight;
    const spaceBelow = visibleHeight - rect.bottom - gap - margin;
    const maxHeight = Math.max(140, Math.min(420, Math.floor(spaceBelow)));
    return {
      top: rect.bottom + gap,
      left: rect.left,
      width: rect.width,
      maxHeight,
    };
  }, []);

  // Mount/unmount & enter/exit animation (matches OptionPicker's 150ms transform/opacity)
  useEffect(() => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isOpen) {
      setPanelRect(computePanelRect());
      setMounted(true);
      const raf = window.requestAnimationFrame(() => {
        setEntered(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }

    setEntered(false);
    if (mounted) {
      closeTimerRef.current = window.setTimeout(() => {
        setMounted(false);
        closeTimerRef.current = null;
      }, ANIMATION_MS);
    }
    return undefined;
  }, [isOpen, mounted, computePanelRect]);

  // Reposition portal on resize / scroll / mobile virtual keyboard resize without causing scroll
  useEffect(() => {
    if (!mounted) return;
    const update = () => {
      const next = computePanelRect();
      if (next) setPanelRect(next);
    };
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('scroll', update, { passive: true });
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, [mounted, computePanelRect]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (barRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setDismissed(true);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [isOpen]);

  const pickerItems = useMemo<OptionPickerItem[]>(
    () =>
      engines.map((engine) => ({
        id: engine.id,
        name: engine.name,
        logoUrl: engine.iconSrc,
        fallbackUrl: engine.urlTemplate.replace(/\{query\}/g, 'test'),
      })),
    [engines],
  );

  const footerActions = useMemo<OptionPickerFooterAction[] | undefined>(() => {
    if (!onOpenSearchSettings) return undefined;
    return [
      {
        id: 'add-custom-engine',
        label: 'Add custom…',
        icon: <Plus className="w-3.5 h-3.5" />,
        onClick: onOpenSearchSettings,
      },
      {
        id: 'edit-search-settings',
        label: 'Edit in Settings',
        icon: <Settings className="w-3.5 h-3.5" />,
        onClick: onOpenSearchSettings,
      },
    ];
  }, [onOpenSearchSettings]);

  // Global "/" focuses the search bar from anywhere on the page (never scrolls or auto-focuses on load)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const executeSearchText = useCallback(
    (rawText: string, ctrlOrMeta = false) => {
      const result = buildWebSearchUrl(rawText, activeEngine);
      if (!result) return;
      if (!result.isDirectUrl && prefs.rememberSearches) {
        const next = recordLocalSearch(rawText, activeEngine.id);
        setAppHistory(next);
      }
      setDismissed(true);
      setHighlightedIdx(-1);
      const shouldOpenNewTab = resolveSearchOpenInNewTab(
        searchOpenIn,
        openLinksInNewTab,
        ctrlOrMeta,
      );
      navigateToUrl(result.url, shouldOpenNewTab);
    },
    [activeEngine, prefs.rememberSearches, searchOpenIn, openLinksInNewTab],
  );

  const executeRow = useCallback(
    (row: SearchDropdownRow, ctrlOrMeta = false) => {
      if (row.kind === 'chrome-page' && row.url) {
        setDismissed(true);
        setHighlightedIdx(-1);
        const shouldOpenNewTab = resolveSearchOpenInNewTab(
          searchOpenIn,
          openLinksInNewTab,
          ctrlOrMeta,
        );
        navigateToUrl(row.url, shouldOpenNewTab);
        return;
      }
      executeSearchText(row.text, ctrlOrMeta);
    },
    [executeSearchText, searchOpenIn, openLinksInNewTab],
  );

  const handleRemoveHistoryRow = useCallback((text: string) => {
    const next = removeLocalSearch(text);
    setAppHistory(next);
  }, []);

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isOpen && highlightedIdx >= 0 && rows[highlightedIdx]) {
      executeRow(rows[highlightedIdx], false);
      return;
    }
    executeSearchText(query, false);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (rows.length === 0) return;
      e.preventDefault();
      if (dismissed) {
        setDismissed(false);
        setHighlightedIdx(0);
      } else {
        setHighlightedIdx((prev) => (prev + 1 >= rows.length ? 0 : prev + 1));
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      if (rows.length === 0) return;
      e.preventDefault();
      if (dismissed) {
        setDismissed(false);
        setHighlightedIdx(rows.length - 1);
      } else {
        setHighlightedIdx((prev) => (prev <= 0 ? rows.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Home' && isOpen && rows.length > 0) {
      e.preventDefault();
      setHighlightedIdx(0);
      return;
    }

    if (e.key === 'End' && isOpen && rows.length > 0) {
      e.preventDefault();
      setHighlightedIdx(rows.length - 1);
      return;
    }

    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (isOpen && highlightedIdx >= 0 && rows[highlightedIdx]) {
        executeRow(rows[highlightedIdx], true);
      } else {
        executeSearchText(query, true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      if (isOpen) {
        // First Esc closes the dropdown without wiping text
        setDismissed(true);
        setHighlightedIdx(-1);
        return;
      }
      if (query.length > 0) {
        // Second Esc clears the text
        setQuery('');
        return;
      }
      inputRef.current?.blur();
    }
  };

  const placeholder = `Search ${activeEngine.name} or type a URL`;
  const activeDescendantId =
    isOpen && highlightedIdx >= 0 && rows[highlightedIdx]
      ? `${listboxId}-opt-${highlightedIdx}`
      : undefined;

  return (
    <div
      className={
        isTopPlacement
          ? 'w-full pt-3 pb-2 sm:pt-7 sm:pb-4'
          : 'w-full py-1 sm:py-2'
      }
    >
      <form
        role="search"
        method="get"
        action={activeEngine.formAction}
        onSubmit={handleFormSubmit}
        className="w-full max-w-[760px] mx-auto"
      >
        <div
          ref={barRef}
          className="glass-surface rounded-full h-12 sm:h-14 pl-1.5 pr-1.5 sm:pl-2 sm:pr-2 flex items-center gap-1 sm:gap-1.5 shadow-[0_8px_32px_rgba(0,0,0,0.32)] transition-shadow duration-150 motion-reduce:transition-none focus-within:ring-2 focus-within:ring-white/30"
        >
          <OptionPicker
            items={pickerItems}
            value={activeEngine.id}
            onChange={(id) => {
              onSelectEngine(id);
              setDismissed(false);
            }}
            label="Search engine"
            footerActions={footerActions}
            onAfterSelect={() => inputRef.current?.focus({ preventScroll: true })}
          />

          <span className="h-5 w-px bg-white/[0.1] shrink-0" aria-hidden="true" />

          <label htmlFor={inputId} className="sr-only">
            {placeholder}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-controls={mounted ? listboxId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeDescendantId}
            name={activeEngine.queryParam}
            value={query}
            onFocus={() => {
              setFocused(true);
              setDismissed(false);
            }}
            onBlur={(e) => {
              const nextTarget = e.relatedTarget as Node | null;
              if (nextTarget && panelRef.current?.contains(nextTarget)) return;
              setFocused(false);
              setDismissed(false);
              setHighlightedIdx(-1);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setDismissed(false);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={placeholder}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            inputMode="search"
            enterKeyHint="search"
            className="flex-1 min-w-0 h-full bg-transparent px-2 sm:px-3 text-sm sm:text-base text-zinc-100 placeholder:text-zinc-400/80 focus:outline-none"
          />

          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDismissed(false);
                setHighlightedIdx(-1);
                inputRef.current?.focus({ preventScroll: true });
              }}
              aria-label="Clear search text"
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full inline-flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors duration-150 motion-reduce:transition-none cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="submit"
            aria-label={`Search ${activeEngine.name}`}
            className="min-w-[44px] min-h-[44px] h-10 sm:h-11 px-3 sm:px-4 rounded-full inline-flex items-center justify-center gap-1.5 bg-white/[0.12] hover:bg-white/[0.2] text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45 transition-colors duration-150 motion-reduce:transition-none cursor-pointer shrink-0"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span className="sr-only">Search</span>
          </button>
        </div>

        {/* Polite screen-reader announcement of dropdown result count */}
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {isOpen
            ? `${rows.length} ${rows.length === 1 ? 'result' : 'results'} available. Use up and down arrows to navigate.`
            : ''}
        </span>
      </form>

      {mounted && panelRect && rows.length > 0 && (
        <DropdownPanel
          panelRef={panelRef}
          entered={entered}
          placement="bottom"
          onMouseDown={(e) => {
            // Keep input focused when clicking rows or remove buttons
            e.preventDefault();
          }}
          style={{
            position: 'fixed',
            top: panelRect.top,
            left: panelRect.left,
            width: panelRect.width,
            maxHeight: panelRect.maxHeight,
          }}
        >
          <div
            id={listboxId}
            role="listbox"
            aria-label="Search suggestions and recent searches"
            className="overflow-y-auto scrollbar-thin flex-1 space-y-0.5"
          >
            {rows.map((row, idx) => {
              const prevGroup = idx > 0 ? rows[idx - 1].group : null;
              const showHeading = showGroupHeadings && row.group !== prevGroup;
              const isHighlighted = idx === highlightedIdx;
              const segments = splitMatchHighlight(row.text, query);
              const isChrome = row.kind === 'chrome-history' || row.kind === 'chrome-page';

              return (
                <React.Fragment key={row.id}>
                  {showHeading && (
                    <div
                      role="presentation"
                      className={`px-3 pt-2 pb-1 text-xs font-medium text-zinc-400 select-none ${
                        idx > 0 ? 'mt-1 border-t border-white/[0.07]' : ''
                      }`}
                    >
                      {GROUP_LABELS[row.group]}
                    </div>
                  )}
                  <div
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isHighlighted}
                    title={isChrome ? 'From Chrome history — manage in Chrome' : undefined}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onClick={(e) => executeRow(row, e.ctrlKey || e.metaKey)}
                    className={`group ${DROPDOWN_ROW_BASE_CLASS} ${
                      isHighlighted ? DROPDOWN_ROW_HIGHLIGHT_CLASS : DROPDOWN_ROW_IDLE_CLASS
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.06] flex items-center justify-center shrink-0 text-zinc-400"
                        aria-hidden="true"
                      >
                        {row.kind === 'app-history' ? (
                          <Clock className="w-3.5 h-3.5" />
                        ) : row.kind === 'chrome-history' ? (
                          <img
                            src="/icons/google/chrome.svg"
                            alt=""
                            className="w-3.5 h-3.5 object-contain"
                          />
                        ) : row.kind === 'chrome-page' ? (
                          <Globe className="w-3.5 h-3.5" />
                        ) : (
                          <Search className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm truncate leading-tight">
                          {segments.map((seg, sIdx) => (
                            <span
                              key={sIdx}
                              className={seg.bold ? 'font-semibold text-white' : 'font-normal'}
                            >
                              {seg.text}
                            </span>
                          ))}
                        </span>
                        {row.kind === 'chrome-page' && row.url && (
                          <span className="block text-[11px] text-zinc-400 truncate leading-tight mt-0.5">
                            {row.url}
                          </span>
                        )}
                      </span>
                    </span>

                    {row.removable && (
                      <button
                        type="button"
                        aria-label={`Remove "${row.text}" from search history`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveHistoryRow(row.text);
                        }}
                        className="min-w-[32px] min-h-[32px] w-8 h-8 rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.12] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-opacity duration-150 motion-reduce:transition-none cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>

          {hasChromeItems && (
            <div className="border-t border-white/[0.08] mt-1 pt-1.5 px-3 pb-1 flex items-center justify-between text-[11px] text-zinc-400 shrink-0 select-none">
              <span className="inline-flex items-center gap-1.5">
                <img
                  src="/icons/google/chrome.svg"
                  alt=""
                  aria-hidden="true"
                  className="w-3 h-3 opacity-80"
                />
                Chrome items are read-only
              </span>
              <span className="text-zinc-500">Manage in Chrome</span>
            </div>
          )}
        </DropdownPanel>
      )}
    </div>
  );
};
