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

export interface AuthErrorState {
  code: string;
  message: string;
  unauthorizedDomain?: string;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorState | null>(null);

  useEffect(() => {
    testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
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
    await signOut(auth);
  }, []);

  return {
    user,
    authReady,
    signingIn,
    authError,
    clearAuthError: () => setAuthError(null),
    signInWithGoogle,
    signOutUser,
  };
}
