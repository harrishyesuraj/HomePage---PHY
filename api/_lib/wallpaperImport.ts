import dns from 'node:dns/promises';
import net from 'node:net';

export const MAX_WALLPAPER_IMPORT_BYTES = 4 * 1024 * 1024; // 4 MB cap for Vercel serverless functions
export const MAX_WALLPAPER_REDIRECTS = 3;
export const WALLPAPER_IMPORT_TIMEOUT_MS = 10_000;

const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 15;
const userBuckets = new Map<string, number[]>();

export function checkWallpaperImportRateLimit(uid: string, now = Date.now()): boolean {
  const history = userBuckets.get(uid) ?? [];
  const recent = history.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    userBuckets.set(uid, recent);
    return false;
  }
  recent.push(now);
  userBuckets.set(uid, recent);
  return true;
}

export function isBlockedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 169 && b === 254) return true;           // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12
  if (a === 192 && b === 168) return true;           // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 192 && b === 0) return true;             // IETF protocol / TEST-NET-1
  if (a >= 224) return true;                         // Multicast & reserved
  return false;
}

export function isBlockedIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // Unique local fc00::/7
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true; // Link-local fe80::/10
  }
  if (normalized.startsWith('ff')) return true; // Multicast
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) return isBlockedIPv4(v4);
    // Hex-encoded IPv4-mapped IPv6 (e.g. ::ffff:7f00:1)
    const hexParts = v4.split(':');
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0], 16);
      const lo = Number.parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        return isBlockedIPv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
      }
    }
    return true;
  }
  return false;
}

/** Synchronous syntax & literal-IP validation for wallpaper import URLs (testable without DNS). */
export function validateWallpaperImportUrlSyntax(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('Provide a valid https:// image URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Malformed URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only https:// image URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata'
  ) {
    throw new Error('Local or internal hostnames are blocked.');
  }

  const ipType = net.isIP(hostname);
  if (ipType === 4 && isBlockedIPv4(hostname)) {
    throw new Error('Private or loopback IPv4 addresses are blocked.');
  }
  if (ipType === 6 && isBlockedIPv6(hostname)) {
    throw new Error('Private or loopback IPv6 addresses are blocked.');
  }
  return parsed;
}

export async function assertPublicHttpsImageUrl(rawUrl: string): Promise<URL> {
  const parsed = validateWallpaperImportUrlSyntax(rawUrl);
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(hostname) === 0) {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length) {
      throw new Error('Could not resolve hostname.');
    }
    for (const rec of records) {
      if (rec.family === 4 && isBlockedIPv4(rec.address)) {
        throw new Error('Resolved private IPv4 address blocked.');
      }
      if (rec.family === 6 && isBlockedIPv6(rec.address)) {
        throw new Error('Resolved private IPv6 address blocked.');
      }
    }
  }
  return parsed;
}

export function isAllowedImageContentType(header: string | null): string | null {
  if (!header) return null;
  const mime = header.split(';')[0]?.trim().toLowerCase() ?? '';
  if (ALLOWED_IMAGE_CONTENT_TYPES.has(mime)) {
    return mime === 'image/jpg' ? 'image/jpeg' : mime;
  }
  return null;
}

export type WallpaperImportResult =
  | { ok: true; status: 200; contentType: string; buffer: Buffer }
  | { ok: false; status: number; error: string; code?: 'too-large' };

export async function fetchImportedWallpaper(
  rawUrl: string,
  uid: string,
): Promise<WallpaperImportResult> {
  if (!checkWallpaperImportRateLimit(uid)) {
    return { ok: false, status: 429, error: 'Too many import requests. Please wait a minute.' };
  }

  let currentUrl = rawUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WALLPAPER_IMPORT_TIMEOUT_MS);

  try {
    let response: globalThis.Response | null = null;

    for (let hop = 0; hop <= MAX_WALLPAPER_REDIRECTS; hop++) {
      let safeUrl: URL;
      try {
        safeUrl = await assertPublicHttpsImageUrl(currentUrl);
      } catch (err) {
        return {
          ok: false,
          status: 400,
          error: err instanceof Error ? err.message : 'Invalid image URL.',
        };
      }

      const res = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; BrowserDashboardWallpaperImport/1.0)',
          Accept: 'image/webp,image/jpeg,image/png,image/avif;q=0.9,*/*;q=0.1',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          return { ok: false, status: 400, error: 'Redirect missing location header.' };
        }
        if (hop === MAX_WALLPAPER_REDIRECTS) {
          return { ok: false, status: 400, error: 'Too many redirects (maximum 3).' };
        }
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }

      response = res;
      break;
    }

    if (!response) {
      return { ok: false, status: 502, error: 'No response from image host.' };
    }

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error: `Image host returned HTTP ${response.status}.`,
      };
    }

    const mime = isAllowedImageContentType(response.headers.get('content-type'));
    if (!mime) {
      return {
        ok: false,
        status: 415,
        error: 'URL did not return a supported image (JPG, PNG, WebP, AVIF, or GIF).',
      };
    }

    const declaredLength = Number.parseInt(response.headers.get('content-length') || '', 10);
    if (!Number.isNaN(declaredLength) && declaredLength > MAX_WALLPAPER_IMPORT_BYTES) {
      return {
        ok: false,
        status: 413,
        code: 'too-large',
        error: 'Image is larger than 4 MB. Download the image and upload it from your device.',
      };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const ab = await response.arrayBuffer();
      if (ab.byteLength > MAX_WALLPAPER_IMPORT_BYTES) {
        return {
          ok: false,
          status: 413,
          code: 'too-large',
          error: 'Image is larger than 4 MB. Download the image and upload it from your device.',
        };
      }
      return { ok: true, status: 200, contentType: mime, buffer: Buffer.from(ab) };
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_WALLPAPER_IMPORT_BYTES) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          code: 'too-large',
          error: 'Image is larger than 4 MB. Download the image and upload it from your device.',
        };
      }
      chunks.push(value);
    }

    if (total === 0) {
      return { ok: false, status: 502, error: 'Image response was empty.' };
    }

    return {
      ok: true,
      status: 200,
      contentType: mime,
      buffer: Buffer.concat(chunks, total),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, status: 504, error: 'Image download timed out (10s limit).' };
    }
    return { ok: false, status: 502, error: 'Failed to download image from that URL.' };
  } finally {
    clearTimeout(timer);
  }
}
