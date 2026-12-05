# Browser Dashboard

A personal, dark-glass browser home dashboard built with React 19, Vite, TypeScript, Tailwind CSS v4, Firebase Authentication (Google Sign-In), Cloud Firestore offline persistence, and a strictly read-only Chrome/Edge Manifest V3 companion extension.

## Features

- **Fluid, wide desktop layout**: Centered container (`max-width: 1600px`, responsive padding), adaptive Google Apps launcher (`4` cols mobile, `6` tablet, `8–10` desktop × 2 rows) with drag-and-drop reordering and high-contrast pagination dots.
- **25 locked Google Apps + custom apps**: Official local icons bundled under `public/icons/google/` (including full-color Google AI Studio logo), plus editable custom app tiles.
- **One-way Chrome → Dashboard bookmark sync**: Collapsible multi-column folder cards on wide screens (`3` cols `>=1280px`, `4` cols `>=1700px`) with virtualized scroll areas, search, sort, filters, bulk select, soft-delete tombstones, conflict resolution (`Keep mine` / `Take Chrome's`), hidden-from-Chrome restore list, HTML/JSON import & export, and legacy `localStorage` migration.
- **Same-tab links by default**: All external links use native `<a href>` elements opening in the same tab (Ctrl/Cmd+click and middle-click open new tabs). Switchable to New tab (`rel="noopener noreferrer"`) in **Settings → General**. Fast browser Back navigation uses Firestore offline cache and a non-sensitive auth hint to avoid sign-in flashes.
- **AI Agents launcher**: 10 preloaded agents with official local logos (ChatGPT, Claude, Gemini, Perplexity, Copilot, Grok, Meta AI, DeepSeek, Mistral Le Chat, NotebookLM), custom agent CRUD, single `"Ask anything"` prompt bar with `{query}` URL prefill or clipboard fallback, and optional OFF-by-default recent prompts history with **Delete all**.
- **Weather widget**: Browser geolocation → **Tamil Nadu (Chennai)** fallback directly (no IP lookup), manual city override, `°C`/`°F` toggle.
- **Optional widgets (hidden by default)**: Web search bar, synced personal Notes scratchpad, and Wallpaper & glass opacity tuning bar under **Settings → Widgets**.
- **Installable PWA**: Web App Manifest (`public/manifest.webmanifest`), 192/512/maskable-512/Apple-180 PNG icons, offline-capable service worker (`public/sw.js`), in-app **Install app** button in the profile menu, and offline indicator.
- **Self-hosted fonts**: `Plus Jakarta Sans` and `DM Sans` bundled via `@fontsource`.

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
- `npm run extension:config` — Sync `DASHBOARD_URL` into `extension/config.js` and `extension/manifest.json`

## Deploying to Vercel

This repository includes Vercel serverless functions in `/api`:
- `/api/health` — Health check endpoint
- `/api/favicon` — Authenticated SSRF-guarded site favicon resolver (requires a valid Firebase ID token via `Authorization: Bearer <token>`)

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
