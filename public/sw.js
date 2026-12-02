// Realfeed service worker (v2): installable app, quick re-opens, offline page, update notice.
//
// Privacy: only this site's own public, static files are stored (app code, icons, the offline page).
// Pages are always fetched fresh. Supabase data, sign-in tokens, messages, photos and videos come
// from other origins or POST requests, which this worker never touches or stores.
//
// BUILD is replaced with a hash of the build by scripts/postbuild.mjs, so every deploy is a new
// worker version: the app notices it and offers "Refresh" (see src/lib/pwa.ts).
const BUILD = '__BUILD_ID__';
const SHELL = `realfeed-shell-${BUILD}`;
const ASSETS = 'realfeed-assets-v2';
const MAX_ASSETS = 80;
const OFFLINE = '/offline.html';
const PRECACHE = [OFFLINE, '/favicon.svg', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  // No skipWaiting here: a new version waits until the person taps "Refresh" (first install activates at once).
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(PRECACHE.map((path) => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL && key !== ASSETS).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function trimAssets() {
  const cache = await caches.open(ASSETS);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase, media, fonts, ads: straight to the network, never stored
  if (request.headers.has('authorization')) return;

  // Pages: always from the network (never stored); when offline, the offline page.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE, { cacheName: SHELL })));
    return;
  }

  // Fingerprinted app code (/assets/name-hash.js|css): stored after first use, then instant.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request, { cacheName: ASSETS }).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok && response.type === 'basic') {
              const copy = response.clone();
              event.waitUntil(caches.open(ASSETS).then((cache) => cache.put(request, copy)).then(trimAssets));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Icons and the manifest: network first so new icons show up, stored copy when offline.
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(request, { cacheName: SHELL })));
  }
});
