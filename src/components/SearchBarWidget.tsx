import React, { useState } from 'react';
import { Search } from 'lucide-react';
import type { SearchProvider } from '../types';

interface SearchBarWidgetProps {
  provider: SearchProvider;
  openLinksInNewTab: boolean;
  onChangeProvider: (provider: SearchProvider) => void;
}

const PROVIDERS: Record<SearchProvider, { label: string; buildUrl: (q: string) => string }> = {
  google: {
    label: 'Google',
    buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  duckduckgo: {
    label: 'DuckDuckGo',
    buildUrl: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  },
  bing: {
    label: 'Bing',
    buildUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
  },
  github: {
    label: 'GitHub',
    buildUrl: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
  },
};

export const SearchBarWidget: React.FC<SearchBarWidgetProps> = ({
  provider,
  openLinksInNewTab,
  onChangeProvider,
}) => {
  const [query, setQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    const def = PROVIDERS[provider] ?? PROVIDERS.google;
    const url = def.buildUrl(clean);
    const a = document.createElement('a');
    a.href = url;
    if (openLinksInNewTab) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <section aria-label="Web search" className="glass-surface rounded-2xl px-4 py-2.5">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <select
          aria-label="Search engine"
          value={provider}
          onChange={(e) => onChangeProvider(e.target.value as SearchProvider)}
          className="glass-input rounded-xl px-2.5 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-950 shrink-0 cursor-pointer"
        >
          {Object.entries(PROVIDERS).map(([id, p]) => (
            <option key={id} value={id}>
              {p.label}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${PROVIDERS[provider]?.label ?? 'the web'}…`}
            aria-label="Web search query"
            className="glass-input w-full rounded-xl pl-9 pr-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        </div>

        <button
          type="submit"
          className="px-3.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium cursor-pointer shrink-0"
        >
          Search
        </button>
      </form>
    </section>
  );
};
