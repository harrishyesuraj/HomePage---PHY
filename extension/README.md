# Browser Dashboard — Read-Only Companion Extension (Chrome & Edge)

A lightweight **Manifest V3** extension that reads your Chrome or Edge bookmarks and hands them to your already-signed-in **Browser Dashboard** tab over a same-origin `window.postMessage` bridge.

- **Strictly read-only:** Only calls `chrome.bookmarks.getTree()`. Never creates, edits, moves, or deletes anything in Chrome or Edge.
- **Minimal permissions:** `["bookmarks", "storage"]` only — no broad host permissions and no background network requests.
- **No Google Cloud OAuth setup needed:** You sign in with Google directly on your dashboard page. The extension never touches Firebase or Firestore.
- **URL safety:** Automatically skips `chrome://`, `edge://`, `javascript:`, `file:`, `data:`, and `about:` URLs — only `http://` and `https://` bookmarks are shared.
- **Large tree friendly:** Trees with more than 1,000 bookmarks (including 5,000+) are streamed in 1,000-item chunks so your browser never freezes.

---

## Setup Guide (Chrome & Edge)

### 1. Download the `/extension` folder
Download or clone this repository and keep the `extension/` folder somewhere permanent on your computer (Chrome and Edge load unpacked extensions directly from that folder — do not delete or move it afterwards).

### 2. Set your deployed dashboard URL
Open `extension/config.js` and set `DASHBOARD_URL` to your deployed dashboard URL (no trailing slash):

```js
const DASHBOARD_URL = 'https://your-deployed-dashboard.example.com';
```

Then update `manifest.json` so `content_scripts[0].matches` includes your URL (or run this helper from the repo root):

```bash
# Option A: sync from extension/config.js
npm run extension:config

# Option B: set via .env (DASHBOARD_URL=https://...) and run
npm run extension:config
```

`http://localhost:3000/*` is always included for local development.

### 3. Load unpacked in Chrome
1. Open **`chrome://extensions`** in Chrome.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the **`extension`** folder (the folder that directly contains `manifest.json`).

### 3 (alt). Load unpacked in Microsoft Edge
1. Open **`edge://extensions`** in Edge.
2. Turn on **Developer mode** (left sidebar toggle).
3. Click **Load unpacked**.
4. Select the **`extension`** folder (the folder that directly contains `manifest.json`).

### 4. Connect to the dashboard
1. Open (or **refresh**) your Browser Dashboard tab.
2. Click **Sync from Chrome** in the Bookmarks toolbar.
3. If the modal was already open, click **Retry**.
4. You should see **`Extension connected (v1.0)`** and a preview of any new, updated, removed, or conflicting bookmarks.
5. *(Optional, for syncing on another device without the extension)* Click **Upload snapshot** inside the dashboard's **Sync from Chrome** modal to store a private copy under your own Firestore account (`users/{uid}/snapshots/latest`).

---

## Manual Steps Checklist

No Google Cloud Console or OAuth configuration is required for this extension. The only manual steps are:

1. Keep the downloaded `extension/` folder in a permanent local directory.
2. Put your deployed dashboard URL in `extension/config.js` and run `npm run extension:config` (or add `"https://your-domain/*"` to `extension/manifest.json` under `content_scripts[0].matches`).
3. Load the `extension/` folder unpacked in `chrome://extensions` (or `edge://extensions`) with Developer mode enabled.
4. Reload the extension whenever you edit `manifest.json` or `config.js`, then refresh the dashboard tab and click **Retry** in **Sync from Chrome**.

---

## Stable Extension ID (`"key"` in `manifest.json`)

`manifest.json` includes a fixed RSA-2048 public `"key"` so your unpacked extension keeps the same ID (`bjmmjeefonhifmnpndhimlcnibmogdff`) across Chrome/Edge profiles and machines.

If you prefer your own unique ID (or plan to publish privately to the Chrome Web Store), generate a new key pair and replace the `"key"` value with the base64-encoded SPKI public key:

```bash
openssl genrsa 2048 | openssl pkcs8 -topk8 -nocrypt -out ext-key.pem
openssl rsa -in ext-key.pem -pubout -outform DER | base64 -w 0
```

Keep `ext-key.pem` private and never commit it to git. Only the public key goes into `manifest.json`.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| **Dashboard says extension not detected** | Make sure you refreshed the dashboard tab *after* loading/reloading the extension, then click **Retry**. |
| **Still not detected on your deployed URL** | Verify your exact origin (`https://hostname`, including subdomain) is in **both** `extension/config.js` (`DASHBOARD_URL` or `EXTRA_DASHBOARD_URLS`) and `extension/manifest.json` (`content_scripts[0].matches`), then click the reload icon in `chrome://extensions` and refresh the dashboard tab. |
| **Chrome says "Manifest file is missing or unreadable"** | Select the `extension/` folder itself (the directory containing `manifest.json`), not the parent project folder. |
| **Bookmarks count looks lower than in Chrome's Bookmark Manager** | Internal browser pages (`chrome://`, `edge://`, `about:`), bookmarklets (`javascript:`), and local `file://` links are intentionally skipped for security. Only `http://` and `https://` bookmarks are included. |
| **Very large bookmark collection (5,000+)** | Wait a few seconds while chunks stream in 1,000-item batches. Cloud snapshots automatically split large trees into sub-1 MB Firestore chunks. |
| **Popup says "Ready · Waiting for dashboard tab"** | Normal until your dashboard tab pings the extension. Click **Open dashboard** and open **Sync from Chrome** to connect. |
