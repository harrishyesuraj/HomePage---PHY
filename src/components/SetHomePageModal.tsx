import React, { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

interface SetHomePageModalProps {
  open: boolean;
  onClose: () => void;
}

const BROWSER_GUIDES = [
  {
    name: 'Google Chrome',
    steps: [
      'Open Settings → Appearance and turn on "Show home button", then paste the URL below.',
      'For startup: open Settings → On startup → "Open a specific page or set of pages" → Add this URL.',
    ],
  },
  {
    name: 'Microsoft Edge',
    steps: [
      'Open Settings → Start, home, and new tabs.',
      'Under "When Edge starts", choose "Open these pages" and add this URL. Also set it under "Home button".',
    ],
  },
  {
    name: 'Mozilla Firefox',
    steps: [
      'Open Settings → Home.',
      'Under "Homepage and new windows", choose "Custom URLs…" and paste the URL below.',
    ],
  },
  {
    name: 'Safari (Mac / iOS)',
    steps: [
      'On Mac: Safari → Settings → General → set "Homepage" to this URL.',
      'On iPhone / iPad: tap Share → "Add to Home Screen" for one-tap full-screen access.',
    ],
  },
];

export const SetHomePageModal: React.FC<SetHomePageModalProps> = ({ open, onClose }) => {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const copyUrl = () => {
    navigator.clipboard?.writeText(currentUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-guide-title"
        className="glass-popover w-full max-w-lg rounded-2xl p-6 space-y-5 max-h-[85vh] overflow-y-auto scrollbar-thin"
      >
        <div className="flex items-center justify-between">
          <h2 id="home-guide-title" className="font-display text-base font-semibold text-zinc-100">
            Set as home page
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/[0.09] px-3.5 py-2.5">
          <code className="text-xs text-zinc-200 truncate">{currentUrl}</code>
          <button
            type="button"
            onClick={copyUrl}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-zinc-100 shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy URL'}
          </button>
        </div>

        <div className="space-y-4 divide-y divide-white/[0.07]">
          {BROWSER_GUIDES.map((browser) => (
            <div key={browser.name} className="pt-3 first:pt-0 space-y-1.5">
              <h3 className="text-sm font-medium text-zinc-100">{browser.name}</h3>
              <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-400 leading-relaxed">
                {browser.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
