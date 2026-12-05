/**
 * Single source of truth for the companion extension's dashboard URL.
 *
 * Edit DASHBOARD_URL to your deployed Browser Dashboard URL (no trailing slash),
 * then run `npm run extension:config` (or update the matching entry in
 * manifest.json -> content_scripts[0].matches) and reload the extension in
 * chrome://extensions or edge://extensions.
 */
(function initExtensionConfig(globalScope) {
  const DASHBOARD_URL =
    'https://homepagephy.vercel.app/';

  const EXTRA_DASHBOARD_URLS = [
    'https://ais-dev-paz7jhthnmizcybrraphao-438535501615.asia-southeast1.run.app',
    'http://localhost:3000',
  ];

  function toOrigin(rawUrl) {
    try {
      return new URL(rawUrl).origin;
    } catch {
      return null;
    }
  }

  const ALLOWED_ORIGINS = Array.from(
    new Set([DASHBOARD_URL, ...EXTRA_DASHBOARD_URLS].map(toOrigin).filter(Boolean)),
  );

  globalScope.BD_EXTENSION_CONFIG = Object.freeze({
    DASHBOARD_URL: toOrigin(DASHBOARD_URL) || DASHBOARD_URL,
    EXTRA_DASHBOARD_URLS,
    ALLOWED_ORIGINS,
    CHUNK_SIZE: 1000,
  });
})(typeof self !== 'undefined' ? self : window);
