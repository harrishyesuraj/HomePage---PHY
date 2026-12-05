import dns from 'node:dns/promises';
import net from 'node:net';

// =========================================================
// NETWORK SAFETY GUARD (blocks loopback, private & metadata IPs)
// =========================================================
function isBlockedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // Unique local
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true; // Link-local fe80::/10
  }
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) return isBlockedIPv4(v4);
  }
  return false;
}

export async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }

  const ipType = net.isIP(hostname);
  if (ipType === 4 && isBlockedIPv4(hostname)) {
    throw new Error('Private IPv4 address blocked.');
  }
  if (ipType === 6 && isBlockedIPv6(hostname)) {
    throw new Error('Private IPv6 address blocked.');
  }
  if (ipType === 0) {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length) {
      throw new Error('Unable to resolve hostname.');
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

async function safeFetch(
  rawUrl: string,
  timeoutMs = 4500,
  maxRedirects = 3,
): Promise<globalThis.Response> {
  let currentUrl = rawUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    const safeUrl = await assertPublicHttpUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; BrowserDashboardIconResolver/1.0)',
          Accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.5',
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || i === maxRedirects) {
          throw new Error('Too many redirects.');
        }
        currentUrl = new URL(location, safeUrl).toString();
        continue;
      }
      return response;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Redirect limit reached.');
}

async function readTextLimited(
  response: globalThis.Response,
  maxBytes = 256 * 1024,
): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks));
}

function parseIconCandidates(html: string, baseUrl: URL): string[] {
  const linkRegex = /<link\b[^>]*>/gi;
  const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;

  const appleIcons: Array<{ href: string; score: number }> = [];
  const standardIcons: Array<{ href: string; score: number }> = [];

  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) !== null) {
    const tag = match[0];
    const attrs: Record<string, string> = {};
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(tag)) !== null) {
      attrs[attrMatch[1].toLowerCase()] = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
    }

    const rel = (attrs.rel ?? '').toLowerCase();
    const href = (attrs.href ?? '').trim();
    if (!href || href.startsWith('data:') || href.startsWith('javascript:')) continue;

    let resolved: string;
    try {
      const u = new URL(href, baseUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
      resolved = u.toString();
    } catch {
      continue;
    }

    let sizeScore = 32;
    const sizes = (attrs.sizes ?? '').toLowerCase();
    if (sizes === 'any') {
      sizeScore = 256;
    } else {
      const dimMatch = sizes.match(/(\d+)\s*x\s*(\d+)/);
      if (dimMatch) sizeScore = Math.max(parseInt(dimMatch[1], 10), parseInt(dimMatch[2], 10));
    }
    if (resolved.toLowerCase().endsWith('.svg')) sizeScore += 120;
    if (resolved.toLowerCase().endsWith('.png')) sizeScore += 20;

    if (rel.includes('apple-touch-icon')) {
      appleIcons.push({ href: resolved, score: sizeScore });
    } else if (rel === 'icon' || rel === 'shortcut icon' || rel.split(/\s+/).includes('icon')) {
      standardIcons.push({ href: resolved, score: sizeScore });
    }
  }

  appleIcons.sort((a, b) => b.score - a.score);
  standardIcons.sort((a, b) => b.score - a.score);

  const fallbackIco = new URL('/favicon.ico', baseUrl.origin).toString();
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const candidate of [
    ...appleIcons.map((i) => i.href),
    ...standardIcons.map((i) => i.href),
    fallbackIco,
  ]) {
    if (!seen.has(candidate)) {
      seen.add(candidate);
      ordered.push(candidate);
    }
  }
  return ordered;
}

async function verifyIconReachable(iconUrl: string): Promise<boolean> {
  try {
    const res = await safeFetch(iconUrl, 3000, 2);
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    if (
      contentType.startsWith('image/') ||
      contentType.includes('icon') ||
      contentType.includes('svg')
    ) {
      res.body?.cancel().catch(() => {});
      return true;
    }
    res.body?.cancel().catch(() => {});
    return iconUrl.toLowerCase().endsWith('.ico');
  } catch {
    return false;
  }
}

interface FaviconCacheEntry {
  iconUrl: string | null;
  expiresAt: number;
}

const FAVICON_CACHE = new Map<string, FaviconCacheEntry>();
const FAVICON_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FAVICON_NEGATIVE_TTL_MS = 30 * 60 * 1000;
const FAVICON_CACHE_MAX = 600;

function setFaviconCache(origin: string, iconUrl: string | null): void {
  if (FAVICON_CACHE.size >= FAVICON_CACHE_MAX) {
    const oldestKey = FAVICON_CACHE.keys().next().value;
    if (oldestKey) FAVICON_CACHE.delete(oldestKey);
  }
  FAVICON_CACHE.set(origin, {
    iconUrl,
    expiresAt: Date.now() + (iconUrl ? FAVICON_CACHE_TTL_MS : FAVICON_NEGATIVE_TTL_MS),
  });
}

export interface FaviconResolutionResult {
  status: number;
  body: { iconUrl: string | null; cached: boolean } | { error: string };
  cacheControl: string;
}

/**
 * Resolves the highest-quality reachable favicon for a validated public http(s) URL.
 */
export async function resolveFaviconForUrl(rawUrl: string): Promise<FaviconResolutionResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return {
      status: 400,
      body: { error: 'Missing or invalid url parameter.' },
      cacheControl: 'no-store',
    };
  }

  let target: URL;
  try {
    target = await assertPublicHttpUrl(trimmed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid URL.';
    return {
      status: 400,
      body: { error: message },
      cacheControl: 'no-store',
    };
  }

  const cacheKey = target.origin.toLowerCase();
  const cached = FAVICON_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      status: 200,
      body: { iconUrl: cached.iconUrl, cached: true },
      cacheControl: cached.iconUrl ? 'private, max-age=3600' : 'private, max-age=300',
    };
  }

  try {
    const pageRes = await safeFetch(target.origin, 4500, 3);
    let candidates: string[] = [new URL('/favicon.ico', target.origin).toString()];

    if (pageRes.ok) {
      const contentType = (pageRes.headers.get('content-type') ?? '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
        const html = await readTextLimited(pageRes, 256 * 1024);
        candidates = parseIconCandidates(html, target);
      } else {
        pageRes.body?.cancel().catch(() => {});
      }
    } else {
      pageRes.body?.cancel().catch(() => {});
    }

    let resolved: string | null = null;
    for (const candidate of candidates.slice(0, 6)) {
      if (await verifyIconReachable(candidate)) {
        resolved = candidate;
        break;
      }
    }

    setFaviconCache(cacheKey, resolved);
    return {
      status: 200,
      body: { iconUrl: resolved, cached: false },
      cacheControl: resolved ? 'private, max-age=3600' : 'private, max-age=300',
    };
  } catch {
    const fallbackIco = new URL('/favicon.ico', target.origin).toString();
    const ok = await verifyIconReachable(fallbackIco);
    const resolved = ok ? fallbackIco : null;
    setFaviconCache(cacheKey, resolved);
    return {
      status: 200,
      body: { iconUrl: resolved, cached: false },
      cacheControl: resolved ? 'private, max-age=3600' : 'private, max-age=300',
    };
  }
}
