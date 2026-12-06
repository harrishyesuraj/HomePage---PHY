import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Home,
  LogOut,
  Settings,
  Smartphone,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CachedUserHint } from '../hooks/useAuth';
import type { ClockFormat, WeatherData } from '../types';
import { formatTemp } from '../utils/weather';
import { formatClockTime, msUntilNextMinute } from '../utils/greeting';
import { WeatherConditionIcon, WeatherPopover } from './WeatherPopover';

interface TopBarProps {
  user: User | CachedUserHint;
  showClock: boolean;
  clockFormat?: ClockFormat;
  showClockSeconds?: boolean;
  scrolled?: boolean;
  isDarkHeroText?: boolean;
  useCelsius: boolean;
  weather: WeatherData | null;
  weatherFromCache: boolean;
  weatherLoading: boolean;
  weatherError: string | null;
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  onInstallPwa: () => void;
  onToggleUnit: () => void;
  onRefreshWeather: () => void;
  onOpenSettings: (tab?: 'general' | 'search' | 'bookmarks' | 'widgets' | 'weather' | 'sync' | 'domain') => void;
  onOpenHomeGuide: () => void;
  onExportJson: () => void;
  onExportHtml: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  user,
  showClock,
  clockFormat = '12h',
  showClockSeconds = false,
  scrolled = false,
  isDarkHeroText = false,
  useCelsius,
  weather,
  weatherFromCache,
  weatherLoading,
  weatherError,
  canInstallPwa,
  isPwaInstalled,
  onInstallPwa,
  onToggleUnit,
  onRefreshWeather,
  onOpenSettings,
  onOpenHomeGuide,
  onExportJson,
  onExportHtml,
  onSignOut,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const weatherRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showClockSeconds) {
      setNow(new Date());
      const id = window.setInterval(() => setNow(new Date()), 1000);
      return () => window.clearInterval(id);
    }
    let timerId = 0;
    const schedule = () => {
      const current = new Date();
      setNow(current);
      timerId = window.setTimeout(schedule, msUntilNextMinute(current));
    };
    schedule();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timerId);
        schedule();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [showClockSeconds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWeatherOpen(false);
        setMenuOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (weatherRef.current && !weatherRef.current.contains(e.target as Node)) {
        setWeatherOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  const timeStr = formatClockTime(now, clockFormat === '24h' ? '24h' : '12h', showClockSeconds);
  const dateStr = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const initials = (user.displayName || user.email || 'U').slice(0, 1).toUpperCase();
  const useDarkTone = isDarkHeroText;

  return (
    <header className="topbar-shell sticky top-0 z-40 w-full">
      <div className="dashboard-container h-14 flex items-center justify-between gap-4">
        {/* Left: optional slim clock over wallpaper */}
        <div className="min-w-0 flex items-baseline gap-2.5">
          {showClock ? (
            <>
              <span
                className={`font-display text-base sm:text-lg font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                  useDarkTone
                    ? 'text-slate-900 hero-text-shadow-light'
                    : 'text-zinc-100 hero-text-shadow'
                }`}
              >
                {timeStr}
              </span>
              <span
                className={`hidden sm:inline text-xs whitespace-nowrap ${
                  useDarkTone ? 'text-slate-700' : 'text-zinc-300/80'
                }`}
              >
                · {dateStr}
              </span>
            </>
          ) : (
            <span className="sr-only">Home</span>
          )}
        </div>

        {/* Right: weather chip + profile avatar menu */}
        <div className="flex items-center gap-2 shrink-0">
          <div ref={weatherRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setWeatherOpen((prev) => !prev);
                setMenuOpen(false);
              }}
              aria-expanded={weatherOpen}
              aria-label="Open weather forecast"
              className={`min-h-[40px] inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-sm transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100 backdrop-blur-md ${
                useDarkTone
                  ? 'bg-white/60 hover:bg-white/75 border-slate-900/15 text-slate-900'
                  : 'bg-black/30 hover:bg-black/45 border-white/[0.14] text-zinc-100'
              }`}
            >
              {weather ? (
                <>
                  <WeatherConditionIcon condition={weather.condition} className="w-4 h-4 shrink-0" />
                  <span className="font-medium tabular-nums">
                    {formatTemp(weather.temp, useCelsius)}°{useCelsius ? 'C' : 'F'}
                  </span>
                  <span
                    className={`hidden md:inline text-xs max-w-[140px] truncate ${
                      useDarkTone ? 'text-slate-700' : 'text-zinc-300'
                    }`}
                  >
                    {weather.source === 'fallback-chennai' ? 'Tamil Nadu' : weather.city}
                  </span>
                </>
              ) : weatherError ? (
                <>
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                  <span className="text-xs">Weather</span>
                </>
              ) : (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin opacity-75" />
                  <span className="text-xs opacity-75">Weather</span>
                </>
              )}
            </button>

          {weatherOpen && (
            <div className="absolute right-0 mt-2 z-50">
              <WeatherPopover
                weather={weather}
                fromCache={weatherFromCache}
                loading={weatherLoading}
                error={weatherError}
                useCelsius={useCelsius}
                onToggleUnit={onToggleUnit}
                onRefresh={onRefreshWeather}
                onOpenLocationSettings={() => {
                  setWeatherOpen(false);
                  onOpenSettings('weather');
                }}
              />
            </div>
          )}
        </div>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((prev) => !prev);
              setWeatherOpen(false);
            }}
            aria-expanded={menuOpen}
            aria-label="Account and settings menu"
            className="w-10 h-10 rounded-full overflow-hidden border border-white/[0.14] hover:border-white/30 bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Profile'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-sm font-semibold text-zinc-200">{initials}</span>
            )}
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="glass-popover absolute right-0 mt-2 w-64 rounded-2xl p-2 z-50 space-y-1"
            >
              <div className="px-3 py-2 border-b border-white/[0.08] mb-1">
                <p className="text-sm font-medium text-zinc-100 truncate">
                  {user.displayName || 'Signed in'}
                </p>
                <p className="text-xs text-zinc-400 truncate">{user.email}</p>
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings('general');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-zinc-200 hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4 text-zinc-400" />
                Settings
              </button>

              {canInstallPwa && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onInstallPwa();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-indigo-200 hover:bg-indigo-500/15 transition-colors cursor-pointer"
                >
                  <Smartphone className="w-4 h-4 text-indigo-300" />
                  Install app
                </button>
              )}

              {isPwaInstalled && (
                <div className="px-3 py-1.5 text-[11px] text-zinc-500 flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5" />
                  Installed as app
                </div>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenHomeGuide();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-zinc-200 hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <Home className="w-4 h-4 text-zinc-400" />
                Set as home page
              </button>

              <div className="border-t border-white/[0.08] my-1 pt-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onExportJson();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-zinc-200 hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 text-zinc-400" />
                  Export all data (JSON)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onExportHtml();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-zinc-200 hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 text-zinc-400" />
                  Export bookmarks (HTML)
                </button>
              </div>

              <div className="border-t border-white/[0.08] my-1 pt-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </header>
  );
};
