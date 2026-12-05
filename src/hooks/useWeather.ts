import { useCallback, useEffect, useState } from 'react';
import type { WeatherData } from '../types';
import { resolveAndFetchWeather, WEATHER_REFRESH_MS } from '../utils/weather';
import { readLocalStore } from '../lib/storage';

export function useWeather(options: {
  enabled: boolean;
  manualCity?: string;
  manualLat?: number | null;
  manualLon?: number | null;
}) {
  const { enabled, manualCity, manualLat, manualLon } = options;
  const [weather, setWeather] = useState<WeatherData | null>(
    () => readLocalStore().cachedWeather,
  );
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await resolveAndFetchWeather({
        manualCity,
        manualLat,
        manualLon,
      });
      setWeather(result.data);
      setFromCache(result.fromCache);
    } catch {
      setError('Unable to load live weather forecast.');
    } finally {
      setLoading(false);
    }
  }, [manualCity, manualLat, manualLon]);

  useEffect(() => {
    if (!enabled) return;
    refresh();

    const interval = setInterval(refresh, WEATHER_REFRESH_MS);
    const onFocus = () => {
      const last = readLocalStore().cachedWeather?.updatedAt ?? 0;
      if (Date.now() - last > 5 * 60 * 1000) {
        refresh();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, refresh]);

  return { weather, fromCache, loading, error, refresh };
}
