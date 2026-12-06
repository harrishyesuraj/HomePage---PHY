# Browser Dashboard

A personal, dark-glass browser home dashboard built with React 19, Vite, TypeScript, Tailwind CSS v4, Firebase Authentication (Google Sign-In), Cloud Firestore offline persistence, and a strictly read-only Chrome/Edge Manifest V3 companion extension.

## Features

- **Fluid, wide desktop layout**: Centered container (`max-width: 1600px`, responsive padding), adaptive Google Apps launcher (`4` cols mobile, `6` tablet, `8–10` desktop × 2 rows) with drag-and-drop reordering and high-contrast pagination dots.
- **25 locked Google Apps + custom apps**: Official local icons bundled under `public/icons/google/` (including full-color Google AI Studio logo), plus editable custom app tiles.
- **One-way Chrome → Dashboard bookmark sync**: Collapsible multi-column folder cards on wide screens (`3` cols `>=1280px`, `4` cols `>=1700px`) with virtualized scroll areas, search, sort, filters, bulk select, soft-delete tombstones, conflict resolution (`Keep mine` / `Take Chrome's`), hidden-from-Chrome restore list, HTML/JSON import & export, and legacy `localStorage` migration.
- **Same-tab links by default**: All external links use native `<a href>` elements opening in the same tab (Ctrl/Cmd+click and middle-click open new tabs). Switchable to New tab (`rel="noopener noreferrer"`) in **Settings → General**. Fast browser Back navigation uses Firestore offline cache and a non-sensitive auth hint to avoid sign-in flashes.
- **AI Agents launcher**: 10 preloaded agents with official local logos (ChatGPT, Claude, Gemini, Perplexity, Copilot, Grok, Meta AI, DeepSeek, Mistral Le Chat, NotebookLM), custom agent CRUD, single `"Ask anything"` prompt bar with `{query}` URL prefill or clipboard fallback, and optional OFF-by-default recent prompts history with **Delete all**.
- **Weather widget**: Browser geolocation → **Tamil Nadu (Chennai)** fallback directly (no IP lookup), manual city override, `°C`/`°F` toggle.
- **Top web search bar**: Large, centered pill-shaped search bar (`56px` desktop / `48px` mobile, `max-width: 760px`) placed directly below the top bar above the Google Apps launcher (repositionable or toggleable in **Settings → Search**).
  - **Pure web search only**: Does not filter bookmarks, apps, or folders (the Bookmarks panel keeps its own separate filter box). No suggestions dropdown, no recent searches, no tracking, no analytics, no third-party scripts, and no API keys.
  - **7 official search engines**: Google (default), Brave, DuckDuckGo, Bing, Yahoo (`p` parameter), Ecosia, and Startpage — each with its real official logo bundled locally. Chosen engine syncs via Firestore.
  - **Custom engines & management**: Add/edit custom **HTTPS-only** engines (must include `{query}`) in **Settings → Search** (favicons fetched and cached via your authenticated `/api/favicon` route), hide unused built-in engines, and restore them anytime.
  - **Native form & smart URL detection**: Real `<form method="get">` with `q` (or `p` for Yahoo). Direct URLs/domains (e.g. `github.com/foo`, `localhost:3000`) open directly (`http`/`https` only; blocks `javascript:`/`data:`). Respects global **Open links in** setting with an optional search-only override (`Ctrl/Cmd+Enter` always opens in a new tab).
  - **Keyboard shortcuts**: Press `/` from anywhere to focus (never auto-focuses on load), `Esc` to clear and blur.
- **Full-screen Hero & Scroll-Reveal sections**: The first screen fills one viewport (`100dvh`) over a fixed-position wallpaper with a slim top bar (floats transparently at top, becomes frosted sticky on scroll), personalized time-of-day greeting (`English` and `தமிழ்`, rotating per-session subline), centered web search bar, one row of drag-reorderable **Pinned Shortcuts** (plus **Pin to home** on bookmarks and app tiles), and a subtle bottom scroll cue. Below the hero, the Apps launcher, Bookmarks, AI Agents, and optional Notes fade/slide in smoothly as a dynamic dark scrim ensures readability.
- **Synced Wallpaper & Theme System (Customize drawer)**: Click the round pencil button (bottom-right) to open the live-preview Customize side drawer (bottom sheet on mobile):
  - **12 built-in royalty-free CC0 presets** bundled in responsive WebP (`1280`, `1920`, `2560`, preview, thumb) under `public/wallpapers/presets/`.
  - **Save up to 10 custom themes** (rename, duplicate, delete, reset to preset), per-wallpaper adjustments (blur, dim, brightness, focus position), glass opacity/blur/radius controls, palette extraction with 5 swatches, WCAG AA contrast check with automatic scrim, favorites, and daily / every-new-tab rotation.
  - **Cloud-synced uploads (default)**: Up to **8** uploaded wallpapers per account are resized and compressed automatically in your browser to `<= 700 KB` WebP and synced privately via Firestore (`users/{uid}/wallpaperMeta` + on-demand `users/{uid}/wallpapers`), cached in IndexedDB for instant offline loads, and cleared on sign-out.
  - **This device only option**: Upload full-quality images (up to `10 MB`) stored only in this browser's IndexedDB, plus an optional **"Use a different wallpaper on this device"** toggle.
  - **Import options**: Drag-and-drop image files onto the drawer, import an `https://` image URL via the authenticated `/api/wallpaper-import` route (`4 MB` limit), or extract background images locally from a Chrome theme `.crx` / `.zip` archive (no code is ever executed).
  - **Repo wallpaper library**: Drop your own images into `public/wallpapers/library/` and run `npm run wallpapers:index` to regenerate `public/wallpapers/library/manifest.json` (up to **40** images; keep source images around `<= 1.5 MB` each). **Licensing note:** only commit royalty-free, CC0, or self-owned images if your Git repository is public — do not commit copyrighted wallpapers.
- **Optional widgets (hidden by default)**: Synced personal Notes scratchpad and legacy Wallpaper tuning bar under **Settings → Widgets**.
- **Installable PWA**: Web App Manifest (`public/manifest.webmanifest`), 192/512/maskable-512/Apple-180 PNG icons, offline-capable service worker (`public/sw.js`, also caches the active preset/library wallpaper), in-app **Install app** button in the profile menu, and offline indicator.
- **Self-hosted fonts**: `Plus Jakarta Sans` and `DM Sans` bundled via `@fontsource`.

## Privacy Notes

- **Top web search bar**: Sends queries **only** when you submit the form, directly to your selected search engine. No live autocomplete requests, no recent-search logging, no tracking, and zero bookmark/app data leaves your browser.
- **Synced wallpapers & appearance**: Private to your Firebase account (`owner-only` Firestore rules). Signing out clears local synced wallpaper and first-paint appearance caches. You can export your appearance settings as JSON or **Delete all my wallpapers** anytime in **Settings → General**.
- **Settings migration**: Existing signed-in accounts are upgraded automatically via a versioned settings migration (`settingsVersion: 3`) that preserves all existing preferences and bookmarks.

## Local Development

```bash
npm install
npm run dev
```

Runs the Express server with Vite middleware on `http://localhost:3000`.

### Useful Scripts

- `npm run dev` — Start local dev server (`server.ts`, port 3000)
- `npm run build` — Build production frontend bundle (`dist/`)
- `npm run lint` — Run TypeScript typecheck (`tsc --noEmit`)
- `npm test` — Run Vitest unit tests
- `npm run wallpapers:index` — Scan `public/wallpapers/library/`, generate WebP sizes, and rebuild `manifest.json`
- `npm run extension:config` — Sync `DASHBOARD_URL` into `extension/config.js` and `extension/manifest.json`

## Deploying to Vercel

This repository includes Vercel serverless functions in `/api`:
- `/api/health` — Health check endpoint
- `/api/favicon` — Authenticated site favicon resolver (requires a valid Firebase ID token via `Authorization: Bearer <token>`)
- `/api/suggest` — Authenticated live Google search suggestions proxy (requires a valid Firebase ID token via `Authorization: Bearer <token>`, 100-char max query, 2s timeout, 60s in-memory cache, per-user rate limit)
- `/api/wallpaper-import` — Authenticated `https://` raster image importer for the Customize drawer (`4 MB` max response size, max 3 redirects, 10s timeout, blocks local/private network targets, per-user rate limit)

`vercel.json` bundles `firebase-applet-config.json` with the serverless functions and configures SPA fallback routing.

### Manual Steps After Deploying

1. **Firebase Auth Authorized Domains (required for Google Sign-In)**
   - Open Firebase Console → project `gen-lang-client-0514967965` → **Authentication → Settings → Authorized domains**.
   - Click **Add domain** and add your deployed hostname (for example, `homepagephy.vercel.app` — hostname only, no `https://`).
2. **Optional Vercel Environment Variable**
   - `FIREBASE_PROJECT_ID`: Optional override if you ever move to a different Firebase project. By default `/api/*` reads `projectId` from `firebase-applet-config.json`.
3. **Reload the Companion Extension (Chrome / Edge)**
   - If your deployed URL changed, update `DASHBOARD_URL` in `.env` (or `extension/config.js`), run `npm run extension:config`, then go to `chrome://extensions` (or `edge://extensions`) and click **Reload** on the extension.
   - See `extension/README.md` for full load-unpacked install steps and troubleshooting.

## Installing as a PWA

- **Desktop Chrome / Edge**: Open the profile menu (top right) and click **Install app**, or use the browser address bar install icon.
- **iOS Safari**: Tap **Share → Add to Home Screen**.
- **Set as home page**: Open the profile menu and click **Set as home page** for browser-specific instructions.
