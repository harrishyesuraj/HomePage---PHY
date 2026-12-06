const CACHE_VERSION = 'bd-shell-v2';
const RUNTIME_CACHE = 'bd-assets-v1';

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/pwa-192.png',
  '/icons/pwa-512.png',
  '/icons/apple-touch-icon-180.png',
  '/developer/profile.webp',
  '/developer/profile-128.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin requests (Firebase Auth/Firestore, Open-Meteo, etc.)
  if (url.origin !== self.location.origin) return;

  // Never cache authenticated server API routes
  if (url.pathname.startsWith('/api/')) return;

  // App shell navigations: network-first with fast cache fallback for instant Back / offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  // Hashed Vite assets, self-hosted fonts, and local official icons: cache-first
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:woff2?|png|jpe?g|svg|ico|webp)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
  }
});

// Cache the user's active same-origin wallpaper so it stays available offline
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_WALLPAPER') return;
  const targets = [data.url, data.thumb].filter(
    (u) => typeof u === 'string' && u.startsWith('/') && !u.startsWith('/api/'),
  );
  if (targets.length === 0) return;
  event.waitUntil(
    caches.open(RUNTIME_CACHE).then((cache) =>
      Promise.allSettled(
        targets.map((target) =>
          cache.match(target).then((hit) => (hit ? hit : cache.add(target))),
        ),
      ),
    ),
  );
});
