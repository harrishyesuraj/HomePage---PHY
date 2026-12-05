import React from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
  AlertCircle,
} from 'lucide-react';
import type { WeatherCondition, WeatherData } from '../types';
import { formatTemp } from '../utils/weather';

export function WeatherConditionIcon({
  condition,
  className = 'w-4 h-4',
}: {
  condition: WeatherCondition;
  className?: string;
}) {
  switch (condition) {
    case 'clear':
      return <Sun className={`${className} text-amber-300`} />;
    case 'partly-cloudy':
      return <CloudSun className={`${className} text-amber-200`} />;
    case 'cloudy':
      return <Cloud className={`${className} text-zinc-300`} />;
    case 'fog':
      return <CloudFog className={`${className} text-zinc-400`} />;
    case 'rain':
      return <CloudRain className={`${className} text-sky-300`} />;
    case 'snow':
      return <CloudSnow className={`${className} text-blue-200`} />;
    case 'storm':
      return <CloudLightning className={`${className} text-amber-300`} />;
  }
}

interface WeatherPopoverProps {
  weather: WeatherData | null;
  fromCache: boolean;
  loading: boolean;
  error: string | null;
  useCelsius: boolean;
  onToggleUnit: () => void;
  onRefresh: () => void;
  onOpenLocationSettings: () => void;
}

export const WeatherPopover: React.FC<WeatherPopoverProps> = ({
  weather,
  fromCache,
  loading,
  error,
  useCelsius,
  onToggleUnit,
  onRefresh,
  onOpenLocationSettings,
}) => {
  const unit = useCelsius ? '°C' : '°F';

  if (error && !weather) {
    return (
      <div className="glass-popover w-80 rounded-2xl p-5 space-y-3">
        <div className="flex items-start gap-2.5 text-sm text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Retry forecast
        </button>
      </div>
    );
  }

  if (!weather) {
    return (
      <div className="glass-popover w-80 rounded-2xl p-5 space-y-3">
        <div className="h-5 w-36 bg-white/10 rounded animate-pulse" />
        <div className="h-10 w-24 bg-white/10 rounded animate-pulse" />
        <div className="h-20 w-full bg-white/5 rounded-xl animate-pulse" />
      </div>
    );
  }

  const updatedLabel = new Date(weather.updatedAt).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <div className="glass-popover w-80 sm:w-[340px] rounded-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-medium text-zinc-100 truncate">
            <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span className="truncate">
              {weather.source === 'fallback-chennai' ? 'Chennai, Tamil Nadu' : weather.city}
            </span>
          </div>
          {weather.source === 'fallback-chennai' && (
            <p className="text-xs text-amber-300/90 mt-0.5">
              Showing Tamil Nadu (location unavailable)
            </p>
          )}
          <p className="text-xs text-zinc-400 mt-0.5">
            {weather.description}
            {fromCache ? ` · Cached (${updatedLabel})` : ` · Updated ${updatedLabel}`}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleUnit}
            aria-label={`Switch to ${useCelsius ? 'Fahrenheit' : 'Celsius'}`}
            className="px-2 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer tabular-nums"
          >
            {unit}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh weather"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between py-1">
        <div className="flex items-center gap-3">
          <WeatherConditionIcon condition={weather.condition} className="w-9 h-9" />
          <span className="font-display text-4xl font-semibold text-zinc-100 tabular-nums">
            {formatTemp(weather.temp, useCelsius)}°
          </span>
        </div>
        <div className="text-right text-xs text-zinc-400 space-y-1 tabular-nums">
          <div>
            H {formatTemp(weather.tempMax, useCelsius)}° · L {formatTemp(weather.tempMin, useCelsius)}°
          </div>
          <div className="flex items-center justify-end gap-3">
            <span className="inline-flex items-center gap-1">
              <Droplets className="w-3 h-3" />
              {weather.humidity}%
            </span>
            <span className="inline-flex items-center gap-1">
              <Wind className="w-3 h-3" />
              {weather.windSpeed} km/h
            </span>
          </div>
        </div>
      </div>

      <div className="border-t border-white/[0.08] pt-3 space-y-1.5">
        {weather.forecast.map((day) => (
          <div
            key={day.date}
            className="flex items-center justify-between text-xs py-1 text-zinc-300 tabular-nums"
          >
            <span className="w-12 text-zinc-400">{day.dayLabel}</span>
            <WeatherConditionIcon condition={day.condition} className="w-4 h-4" />
            <span className="w-20 text-right">
              <span className="text-zinc-100 font-medium">
                {formatTemp(day.tempMax, useCelsius)}°
              </span>
              <span className="text-zinc-500 mx-1">/</span>
              <span className="text-zinc-400">{formatTemp(day.tempMin, useCelsius)}°</span>
            </span>
          </div>
        ))}
      </div>

      <div className="border-t border-white/[0.08] pt-2.5 flex items-center justify-between text-xs">
        <span className="text-zinc-500">Data via Open-Meteo</span>
        <button
          type="button"
          onClick={onOpenLocationSettings}
          className="text-zinc-300 hover:text-white underline-offset-4 hover:underline cursor-pointer"
        >
          Change location
        </button>
      </div>
    </div>
  );
};
