import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Bot,
  CloudSun,
  Grid,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  LogOut,
  MoreHorizontal,
  Palette,
  Pin,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CachedUserHint } from '../../hooks/useAuth';
import {
  SETTINGS_CATEGORIES,
  SETTINGS_GROUPS,
  searchSettingsRegistry,
  type SettingsCategoryId,
  type SettingsRegistryEntry,
} from '../../data/settingsRegistry';

const CATEGORY_ICONS: Record<SettingsCategoryId, React.ReactNode> = {
  general: <Sliders className="w-4 h-4" />,
  appearance: <Palette className="w-4 h-4" />,
  wallpaper: <ImageIcon className="w-4 h-4" />,
  layout: <LayoutGrid className="w-4 h-4" />,
  greeting: <Sparkles className="w-4 h-4" />,
  search: <Search className="w-4 h-4" />,
  shortcuts: <Pin className="w-4 h-4" />,
  apps: <Grid className="w-4 h-4" />,
  'ai-agents': <Bot className="w-4 h-4" />,
  bookmarks: <Bookmark className="w-4 h-4" />,
  weather: <CloudSun className="w-4 h-4" />,
  sync: <RefreshCw className="w-4 h-4" />,
  privacy: <Shield className="w-4 h-4" />,
  about: <Info className="w-4 h-4" />,
};

interface SettingsSidebarProps {
  activeCategory: SettingsCategoryId;
  user: User | CachedUserHint;
  isOnline: boolean;
  lastSyncedAt: number | null;
  onSelectCategory: (id: SettingsCategoryId) => void;
  onJumpToSetting: (entry: SettingsRegistryEntry) => void;
  onBackToDashboard: () => void;
  onSignOut: () => void;
  className?: string;
}

function formatSyncStatus(isOnline: boolean, lastSyncedAt: number | null): string {
  if (!isOnline) return 'Offline';
  if (!lastSyncedAt) return 'Synced';
  const diffSec = Math.floor((Date.now() - lastSyncedAt) / 1000);
  if (diffSec < 60) return 'Synced just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Synced ${diffMin}m ago`;
  return `Synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export const SettingsSidebar: React.FC<SettingsSidebarProps> = ({
  activeCategory,
  user,
  isOnline,
  lastSyncedAt,
  onSelectCategory,
  onJumpToSetting,
  onBackToDashboard,
  onSignOut,
  className = '',
}) => {
  const [query, setQuery] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => searchSettingsRegistry(query), [query]);

  // Ctrl/Cmd+K or '/' focuses Search settings
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === '/' && !inInput) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [profileMenuOpen]);

  const initials = (user.displayName || user.email || 'U').slice(0, 1).toUpperCase();

  return (
    <aside
      aria-label="Settings navigation"
      className={`flex flex-col h-full bg-zinc-950/95 border-r border-white/[0.08] ${className}`}
    >
      {/* Top header + Back to dashboard */}
      <div className="px-4 pt-4 pb-3 space-y-3 shrink-0">
        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 -ml-2 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer min-h-[36px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to dashboard
        </button>

        <h1 className="font-display text-lg font-semibold text-white tracking-tight px-0.5">
          Settings
        </h1>

        {/* Search settings input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search settings…"
            aria-label="Search settings"
            className="w-full rounded-lg bg-white/[0.05] border border-white/[0.09] focus:border-white/25 focus:outline-none pl-8 pr-8 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 min-h-[38px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable search results OR grouped category list */}
      <nav className="flex-1 overflow-y-auto scrollbar-thin px-2.5 pb-4 space-y-4">
        {query.trim() ? (
          results.length === 0 ? (
            <p className="px-3 py-6 text-xs text-zinc-500 text-center">
              No settings match &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <div className="space-y-1">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                Matches ({results.length})
              </div>
              {results.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    onJumpToSetting(entry);
                    setQuery('');
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/[0.07] transition-colors cursor-pointer space-y-0.5"
                >
                  <div className="text-xs font-medium text-zinc-100 truncate">{entry.title}</div>
                  <div className="text-[11px] text-zinc-500 line-clamp-1">{entry.description}</div>
                </button>
              ))}
            </div>
          )
        ) : (
          SETTINGS_GROUPS.map((group) => {
            const items = SETTINGS_CATEGORIES.filter((c) => c.group === group.id);
            return (
              <div key={group.id} className="space-y-0.5">
                <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                  {group.label}
                </div>
                {items.map((cat) => {
                  const active = cat.id === activeCategory;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => onSelectCategory(cat.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer min-h-[42px] md:min-h-[36px] text-left ${
                        active
                          ? 'bg-white/[0.09] text-white'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--bd-accent,#818cf8)]"
                        />
                      )}
                      <span className={active ? 'text-white' : 'text-zinc-500'}>
                        {CATEGORY_ICONS[cat.id]}
                      </span>
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })
        )}
      </nav>

      {/* Pinned bottom Profile card */}
      <div
        ref={profileMenuRef}
        className="relative px-3 py-3 border-t border-white/[0.08] bg-zinc-950/80 shrink-0"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-white/15 text-zinc-100 text-xs font-semibold flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium text-zinc-100 truncate">
              {user.displayName || 'Google account'}
            </div>
            <div className="text-[10.5px] text-zinc-500 truncate">
              {user.email || 'Signed in with Google'}
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5 flex items-center gap-1.5">
              <span>Signed in with Google</span>
              <span>·</span>
              <span className={isOnline ? 'text-zinc-400' : 'text-amber-400'}>
                {formatSyncStatus(isOnline, lastSyncedAt)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setProfileMenuOpen((v) => !v)}
            aria-label="Account actions"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        </div>

        {profileMenuOpen && (
          <div className="absolute bottom-full right-3 mb-2 w-44 rounded-xl bg-zinc-900 border border-white/[0.12] shadow-xl p-1 z-30">
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                onSignOut();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-rose-300 hover:bg-rose-500/15 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
