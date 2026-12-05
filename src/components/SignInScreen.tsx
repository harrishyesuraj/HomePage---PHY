import React from 'react';
import { AlertCircle, Copy, Check, Loader2 } from 'lucide-react';
import type { AuthErrorState } from '../hooks/useAuth';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';

interface SignInScreenProps {
  signingIn: boolean;
  authError: AuthErrorState | null;
  onSignIn: () => void;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  signingIn,
  authError,
  onSignIn,
}) => {
  const [copied, setCopied] = React.useState(false);

  const copyHost = () => {
    if (!authError?.unauthorizedDomain) return;
    navigator.clipboard?.writeText(authError.unauthorizedDomain).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="ambient-canvas min-h-screen flex items-center justify-center px-4 py-12">
      <div className="glass-surface w-full max-w-sm rounded-3xl p-8 space-y-7">
        <div className="space-y-2.5 text-center">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-100 text-balance">
            Browser Dashboard
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Your Google apps, synced bookmarks, and local weather on every device.
          </p>
        </div>

        {authError && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3.5 text-left space-y-2"
          >
            <div className="flex items-start gap-2.5 text-rose-200 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{authError.message}</span>
            </div>
            {authError.unauthorizedDomain && (
              <div className="flex items-center justify-between gap-2 pt-1 pl-6">
                <code className="text-[11px] text-zinc-200 truncate">
                  {authError.unauthorizedDomain}
                </code>
                <button
                  type="button"
                  onClick={copyHost}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-200 hover:text-white shrink-0 px-2 py-1 rounded-md bg-white/10"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy host'}
                </button>
              </div>
            )}
            {authError.unauthorizedDomain && (
              <p className="text-[11px] text-zinc-400 pl-6">
                Console: console.firebase.google.com/project/{FIREBASE_PROJECT_ID}/authentication/settings
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onSignIn}
          disabled={signingIn}
          className="w-full min-h-[48px] flex items-center justify-center gap-3 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-sm px-5 py-3 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100"
        >
          {signingIn ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Signing in…</span>
            </>
          ) : (
            <>
              <img
                src="/icons/google/search.png"
                alt=""
                aria-hidden="true"
                className="w-5 h-5 object-contain"
              />
              <span>Continue with Google</span>
            </>
          )}
        </button>

        <p className="text-center text-xs text-zinc-500">
          Private per-account sync · Works offline after first load
        </p>
      </div>
    </div>
  );
};
