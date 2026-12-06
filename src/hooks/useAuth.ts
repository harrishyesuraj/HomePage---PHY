import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  FIREBASE_PROJECT_ID,
  googleProvider,
  testFirestoreConnection,
} from '../lib/firebase';
import { clearUserWallpaperCachesOnSignOut } from '../lib/wallpaperDb';
import { clearCachedAppearance } from '../utils/themeColors';
import { clearLocalSearchHistory } from '../utils/localSearchHistory';

export interface AuthErrorState {
  code: string;
  message: string;
  unauthorizedDomain?: string;
}

export interface CachedUserHint {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

const AUTH_HINT_KEY = 'bd_auth_hint_v1';

function readCachedUserHint(): CachedUserHint | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTH_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedUserHint>;
    if (typeof parsed.uid === 'string' && parsed.uid.length > 0) {
      return {
        uid: parsed.uid,
        displayName: typeof parsed.displayName === 'string' ? parsed.displayName : null,
        email: typeof parsed.email === 'string' ? parsed.email : null,
        photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedUserHint(user: User | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      window.localStorage.removeItem(AUTH_HINT_KEY);
      return;
    }
    const hint: CachedUserHint = {
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
    };
    window.localStorage.setItem(AUTH_HINT_KEY, JSON.stringify(hint));
  } catch {
    // ignore storage errors
  }
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [cachedHint, setCachedHint] = useState<CachedUserHint | null>(() =>
    auth.currentUser ? null : readCachedUserHint(),
  );
  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(auth.currentUser));
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorState | null>(null);

  useEffect(() => {
    testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      writeCachedUserHint(nextUser);
      if (!nextUser) {
        setCachedHint(null);
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : 'auth/unknown';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError({
          code,
          unauthorizedDomain: host,
          message: `The domain "${host}" is not authorized for Firebase sign-in yet. Add it in Firebase Console → Project "${FIREBASE_PROJECT_ID}" → Authentication → Settings → Authorized domains.`,
        });
      } else if (code === 'auth/popup-blocked') {
        setAuthError({
          code,
          message: 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.',
        });
      } else if (code === 'auth/network-request-failed') {
        setAuthError({
          code,
          message: 'Unable to reach Google Sign-In. Check your internet connection and try again.',
        });
      } else {
        setAuthError({
          code,
          message: err instanceof Error ? err.message : 'Sign-in failed. Please try again.',
        });
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    const prevUid = auth.currentUser?.uid ?? cachedHint?.uid ?? null;
    writeCachedUserHint(null);
    clearCachedAppearance();
    clearLocalSearchHistory();
    setCachedHint(null);
    await clearUserWallpaperCachesOnSignOut(prevUid).catch(() => {});
    await signOut(auth);
  }, [cachedHint?.uid]);

  // Expose optimistic user identity during instant back-navigation while Firebase confirms session
  const displayUser: CachedUserHint | User | null = user ?? (!authReady ? cachedHint : null);

  return {
    user,
    displayUser,
    authReady,
    signingIn,
    authError,
    clearAuthError: () => setAuthError(null),
    signInWithGoogle,
    signOutUser,
  };
}
