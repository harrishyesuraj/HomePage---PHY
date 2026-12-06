import { auth } from './firebase';

export async function downloadWallpaperViaProxy(url: string): Promise<
  | { ok: true; blob: Blob; contentType: string }
  | { ok: false; error: string; isTooLarge?: boolean }
> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, error: 'Sign in to import a wallpaper from a URL.' };
  }
  try {
    const token = await user.getIdToken();
    const res = await fetch(`/api/wallpaper-import?url=${encodeURIComponent(url.trim())}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      let message = 'Could not import that image URL.';
      let isTooLarge = res.status === 413;
      try {
        const data = (await res.json()) as { error?: string; code?: string };
        if (data.error) message = data.error;
        if (data.code === 'too-large') isTooLarge = true;
      } catch {
        // ignore JSON parse failure
      }
      return { ok: false, error: message, isTooLarge };
    }
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const blob = await res.blob();
    return { ok: true, blob, contentType };
  } catch {
    return { ok: false, error: 'Network error while importing image.' };
  }
}
