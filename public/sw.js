// Realfeed service worker (v3): installable app, quick re-opens, offline page, update notice,
// and phone notifications for calls and messages (Web Push).
//
// Privacy: only this site's own public, static files are stored (app code, icons, the offline page).
// Pages are always fetched fresh. Supabase data, sign-in tokens, messages, photos and videos come
// from other origins or POST requests, which this worker never touches or stores. Notifications are
// shown and then forgotten; their text is never stored here.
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

// ----------------------------------------------------------------------------------------------
// Notifications: a call rings (Answer / Decline), a missed call, a new message.
// ----------------------------------------------------------------------------------------------
const RING_MS = 45000;
const BADGE = '/badge-96.png';

async function appWindows() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}

function show(title, options) {
  return self.registration.showNotification(title, { badge: BADGE, ...options });
}

async function onPush(data) {
  const from = data.from || {};
  const name = from.name || 'Someone';
  const icon = typeof from.avatar === 'string' && from.avatar.startsWith('https://') ? from.avatar : '/icon-192.png';
  const when = Date.parse(data.created_at || '') || Date.now();
  const windows = await appWindows();
  const onScreen = windows.some((client) => client.visibilityState === 'visible');
  const kind = data.kind === 'video' ? 'video' : 'voice';

  if (data.type === 'call') {
    if (Date.now() - when > RING_MS) {
      if (onScreen) return undefined;
      return show(`Missed ${kind} call`, { body: name, tag: `call-${data.call_id}`, icon, data: { ...data, type: 'missed_call' }, timestamp: when });
    }
    if (onScreen) return undefined; // Realfeed is open on the screen: it rings by itself
    return show(name, {
      body: `Incoming ${kind} call · Realfeed`,
      tag: `call-${data.call_id}`,
      renotify: true,
      requireInteraction: true,
      icon,
      vibrate: [500, 250, 500, 250, 500, 250, 500, 250, 500],
      actions: [
        { action: 'decline', title: 'Decline' },
        { action: 'answer', title: kind === 'video' ? 'Answer video' : 'Answer' },
      ],
      data,
      timestamp: when,
    });
  }

  if (data.type === 'missed_call') {
    if (onScreen) return undefined;
    return show(`Missed ${kind} call`, { body: `${name}${from.handle ? ` (@${from.handle})` : ''}`, tag: `call-${data.call_id}`, icon, data, timestamp: when });
  }

  if (data.type === 'message') {
    if (onScreen) return undefined; // the open app shows it
    const tag = `chat-${data.conversation_id}`;
    const earlier = await self.registration.getNotifications({ tag });
    const count = ((earlier[0] && earlier[0].data && earlier[0].data.count) || 0) + 1;
    return show(name, {
      body: count > 1 ? `${data.text}\n${count} new messages` : data.text,
      tag,
      renotify: true,
      icon,
      data: { ...data, count },
      timestamp: when,
    });
  }

  if (!onScreen) return show('Realfeed', { body: 'You have something new.', tag: 'realfeed', icon: '/icon-192.png', data: {} });
  return undefined;
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(onPush(data));
});

// Opens Realfeed (or brings the open one to the front) and tells it what to do.
async function openApp(url, message) {
  const windows = await appWindows();
  const client = windows.find((item) => new URL(item.url).origin === self.location.origin);
  if (client) {
    try {
      await client.focus();
    } catch {
      /* ignore */
    }
    client.postMessage(message || { type: 'realfeed-open', url });
    return;
  }
  await self.clients.openWindow(url);
}

async function declineFromNotification(data) {
  if (!data.decline || !data.decline.url) return;
  try {
    await fetch(data.decline.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'decline', call_id: data.call_id, callee_id: data.callee_id, token: data.decline.token }),
    });
  } catch {
    /* offline: the call stops ringing on its own after 45 s */
  }
}

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  notification.close();
  if (data.type === 'call') {
    if (event.action === 'decline') {
      event.waitUntil(declineFromNotification(data));
      return;
    }
    const answer = event.action === 'answer';
    const url = `/messages/${data.conversation_id}?call=${data.call_id}${answer ? '&answer=1' : ''}`;
    event.waitUntil(openApp(url, { type: 'realfeed-call', action: answer ? 'answer' : 'show', callId: data.call_id, url }));
    return;
  }
  event.waitUntil(openApp(data.conversation_id ? `/messages/${data.conversation_id}` : '/'));
});
