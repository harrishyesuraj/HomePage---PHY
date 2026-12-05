import { auth } from './firebase';

const pendingRequests = new Map<string, Promise<string | null>>();

/**
 * Calls our own authenticated backend endpoint (/api/favicon) so custom URLs
 * are never leaked directly to third-party favicon APIs.
 */
export async function resolveSiteFavicon(siteUrl: string): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;

  let originKey: string;
  try {
    const parsed = new URL(siteUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    originKey = parsed.origin.toLowerCase();
  } catch {
    return null;
  }

  const existing = pendingRequests.get(originKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/favicon?url=${encodeURIComponent(siteUrl)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { iconUrl?: string | null };
      return typeof body.iconUrl === 'string' && body.iconUrl.startsWith('http')
        ? body.iconUrl
        : null;
    } catch {
      return null;
    } finally {
      pendingRequests.delete(originKey);
    }
  })();

  pendingRequests.set(originKey, task);
  return task;
}
