import type {
  GeocodingResult,
  WeatherCondition,
  WeatherData,
  WeatherForecastDay,
  WeatherSource,
} from '../types';
import { patchLocalStore, readLocalStore } from '../lib/storage';

export const CHENNAI_FALLBACK = {
  city: 'Tamil Nadu',
  region: 'Chennai',
  lat: 13.0827,
  lon: 80.2707,
} as const;

export const WEATHER_REFRESH_MS = 30 * 60 * 1000; // 30 minutes
const FETCH_TIMEOUT_MS = 8000;

export function mapWmoCode(code: number): { condition: WeatherCondition; description: string } {
  if (code === 0) return { condition: 'clear', description: 'Clear sky' };
  if (code === 1) return { condition: 'partly-cloudy', description: 'Mainly clear' };
  if (code === 2) return { condition: 'partly-cloudy', description: 'Partly cloudy' };
  if (code === 3) return { condition: 'cloudy', description: 'Overcast' };
  if (code === 45 || code === 48) return { condition: 'fog', description: 'Foggy' };
  if (code >= 51 && code <= 67) return { condition: 'rain', description: 'Drizzle / Rain' };
  if (code >= 71 && code <= 77) return { condition: 'snow', description: 'Snow' };
  if (code >= 80 && code <= 82) return { condition: 'rain', description: 'Rain showers' };
  if (code >= 85 && code <= 86) return { condition: 'snow', description: 'Snow showers' };
  if (code >= 95 && code <= 99) return { condition: 'storm', description: 'Thunderstorm' };
  return { condition: 'cloudy', description: 'Cloudy' };
}

export function formatTemp(celsius: number, useCelsius: boolean): number {
  return useCelsius ? Math.round(celsius) : Math.round((celsius * 9) / 5 + 32);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    relative_humidity_2m?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
  };
}

export async function fetchOpenMeteoForecast(
  lat: number,
  lon: number,
  cityLabel: string,
  source: WeatherSource,
  region?: string,
): Promise<WeatherData> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
    `&timezone=auto&forecast_days=5`;

  const data = await fetchJsonWithTimeout<OpenMeteoResponse>(url);
  if (!data.current || typeof data.current.temperature_2m !== 'number' || !data.daily?.time?.length) {
    throw new Error('Incomplete forecast response from Open-Meteo.');
  }

  const currentWmo = mapWmoCode(data.current.weather_code ?? 0);
  const times = data.daily.time;
  const forecast: WeatherForecastDay[] = times.slice(0, 5).map((dateStr, idx) => {
    const dt = new Date(`${dateStr}T12:00:00`);
    const dayLabel =
      idx === 0 ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short' });
    const mapped = mapWmoCode(data.daily?.weather_code?.[idx] ?? 0);
    return {
      date: dateStr,
      dayLabel,
      tempMax: data.daily?.temperature_2m_max?.[idx] ?? data.current?.temperature_2m ?? 0,
      tempMin: data.daily?.temperature_2m_min?.[idx] ?? data.current?.temperature_2m ?? 0,
      condition: mapped.condition,
    };
  });

  const weather: WeatherData = {
    city: cityLabel,
    region,
    lat,
    lon,
    temp: data.current.temperature_2m,
    tempMax: forecast[0]?.tempMax ?? data.current.temperature_2m,
    tempMin: forecast[0]?.tempMin ?? data.current.temperature_2m,
    humidity: Math.round(data.current.relative_humidity_2m ?? 0),
    windSpeed: Math.round(data.current.wind_speed_10m ?? 0),
    condition: currentWmo.condition,
    description: currentWmo.description,
    source,
    updatedAt: Date.now(),
    forecast,
  };

  patchLocalStore({ cachedWeather: weather });
  return weather;
}

async function reverseGeocodeLabel(lat: number, lon: number): Promise<string> {
  try {
    const res = await fetchJsonWithTimeout<{
      city?: string;
      locality?: string;
      principalSubdivision?: string;
    }>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`,
      4000,
    );
    return res.city || res.locality || res.principalSubdivision || 'Current Location';
  } catch {
    return 'Current Location';
  }
}

export function requestBrowserCoordinates(timeoutMs = 7000): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10 * 60 * 1000 },
    );
  });
}

/**
 * Direct 2-tier weather resolution chain (no IP lookup):
 * - Manual override (if configured in user Settings)
 * - Tier 1: Browser geolocation
 * - Tier 2: Tamil Nadu (Chennai: 13.0827, 80.2707)
 * Never returns fake/mock weather.
 */
export async function resolveAndFetchWeather(options: {
  manualCity?: string;
  manualLat?: number | null;
  manualLon?: number | null;
}): Promise<{ data: WeatherData; fromCache: boolean }> {
  try {
    if (
      options.manualCity &&
      typeof options.manualLat === 'number' &&
      typeof options.manualLon === 'number'
    ) {
      const data = await fetchOpenMeteoForecast(
        options.manualLat,
        options.manualLon,
        options.manualCity,
        'manual',
      );
      return { data, fromCache: false };
    }

    const coords = await requestBrowserCoordinates();
    if (coords) {
      const label = await reverseGeocodeLabel(coords.lat, coords.lon);
      const data = await fetchOpenMeteoForecast(coords.lat, coords.lon, label, 'geolocation');
      return { data, fromCache: false };
    }

    const fallback = await fetchOpenMeteoForecast(
      CHENNAI_FALLBACK.lat,
      CHENNAI_FALLBACK.lon,
      CHENNAI_FALLBACK.city,
      'fallback-chennai',
      CHENNAI_FALLBACK.region,
    );
    return { data: fallback, fromCache: false };
  } catch (err) {
    const cached = readLocalStore().cachedWeather;
    if (cached) {
      return { data: cached, fromCache: true };
    }
    throw err;
  }
}

export async function searchCities(queryText: string): Promise<GeocodingResult[]> {
  const q = queryText.trim();
  if (q.length < 2) return [];
  const res = await fetchJsonWithTimeout<{ results?: GeocodingResult[] }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`,
    6000,
  );
  return Array.isArray(res.results) ? res.results : [];
}
