import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Plus, Search, Settings, X } from 'lucide-react';
import type { SearchEngineView, SearchOpenInMode } from '../types';
import {
  buildWebSearchUrl,
  resolveActiveSearchEngine,
  resolveSearchOpenInNewTab,
} from '../utils/webSearch';
import { SiteFavicon } from './SiteFavicon';
import {
  OptionPicker,
  type OptionPickerFooterAction,
  type OptionPickerItem,
} from './OptionPicker';

interface SearchBarWidgetProps {
  engines: readonly SearchEngineView[];
  activeEngineId: string;
  openLinksInNewTab: boolean;
  searchOpenIn: SearchOpenInMode;
  isTopPlacement?: boolean;
  onSelectEngine: (engineId: string) => void;
  onOpenSearchSettings?: () => void;
}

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
  const inputRef = useRef<HTMLInputElement | null>(null);
  const inputId = useId();

  const activeEngine = useMemo(
    () => resolveActiveSearchEngine(activeEngineId, engines),
    [activeEngineId, engines],
  );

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

  // Global "/" focuses the search bar from anywhere on the page (never auto-focus on load)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const submitQuery = useCallback(
    (ctrlOrMeta = false) => {
      const result = buildWebSearchUrl(query, activeEngine);
      if (!result) return;
      const shouldOpenNewTab = resolveSearchOpenInNewTab(
        searchOpenIn,
        openLinksInNewTab,
        ctrlOrMeta,
      );
      navigateToUrl(result.url, shouldOpenNewTab);
    },
    [query, activeEngine, searchOpenIn, openLinksInNewTab],
  );

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitQuery(false);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submitQuery(true);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setQuery('');
      inputRef.current?.blur();
    }
  };

  const placeholder = `Search ${activeEngine.name} or type a URL`;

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
        <div className="glass-surface rounded-full h-12 sm:h-14 pl-1.5 pr-1.5 sm:pl-2 sm:pr-2 flex items-center gap-1 sm:gap-1.5 shadow-[0_8px_32px_rgba(0,0,0,0.32)] transition-shadow duration-150 motion-reduce:transition-none focus-within:ring-2 focus-within:ring-white/30">
          <OptionPicker
            items={pickerItems}
            value={activeEngine.id}
            onChange={onSelectEngine}
            label="Search engine"
            footerActions={footerActions}
            onAfterSelect={() => inputRef.current?.focus()}
          />

          <span className="h-5 w-px bg-white/[0.1] shrink-0" aria-hidden="true" />

          <label htmlFor={inputId} className="sr-only">
            {placeholder}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            name={activeEngine.queryParam}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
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
                inputRef.current?.focus();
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
      </form>
    </div>
  );
};
