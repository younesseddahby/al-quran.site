// Al Quran Web service worker.
// Strategy: network-first HTML (never trap users on a stale bundle),
// stale-while-revalidate for same-origin assets and QuranEnc/alquran APIs
// (last surahs/translations stay readable offline), cache-first audio.
const VERSION = 'v29-2026-12-25-compact-header-prayer-band';
const SHELL_CACHE = `al-quran-shell-${VERSION}`;
const RUNTIME_CACHE = `al-quran-runtime-${VERSION}`;
const AUDIO_CACHE = `al-quran-audio-${VERSION}`;
const SHELL_URLS = ['/', '/index.html', '/site.webmanifest',
  '/android-chrome-192x192.png', '/android-chrome-512x512.png', '/favicon.ico'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL_URLS)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => ![SHELL_CACHE, RUNTIME_CACHE, AUDIO_CACHE].includes(k)).map(k => caches.delete(k))
  )));
  self.clients.claim();
});
const put = async (cacheName, request, response) => {
  if (response && (response.ok || response.type === 'opaque')) {
    const cache = await caches.open(cacheName);
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
};
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // HTML / navigation: network-first, cached shell offline.
  if (request.mode === 'navigate' || (url.origin === self.location.origin && url.pathname.endsWith('.html'))) {
    // cache:'no-cache' so a stale HTTP-cached index.html can never pin
    // the tab to an old bundle (the daily-card caps shipped in rounds
    // 2-3 never reached the rendered cards in a long-lived tab).
    event.respondWith(fetch(request, { cache: 'no-cache' }).then(r => put(SHELL_CACHE, '/index.html', r))
      .catch(async () => (await caches.match('/index.html')) || (await caches.match('/'))));
    return;
  }
  // Audio: cache-first.
  if (/mp3quran\.net|everyayah\.com/.test(url.hostname)) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(r => put(AUDIO_CACHE, request, r))));
    return;
  }
  // APIs (translations, surahs, prayer): stale-while-revalidate = offline last-read.
  if (/quranenc\.com|hadeethenc\.com|api\.alquran\.cloud|api\.aladhan\.com/.test(url.hostname)) {
    event.respondWith(caches.open(RUNTIME_CACHE).then(async cache => {
      const hit = await cache.match(request);
      const network = fetch(request).then(r => put(RUNTIME_CACHE, request, r)).catch(() => hit);
      return hit || network;
    }));
    return;
  }
  // Same-origin assets: stale-while-revalidate.
  if (url.origin === self.location.origin) {
    event.respondWith(caches.open(RUNTIME_CACHE).then(async cache => {
      const hit = await cache.match(request);
      const network = fetch(request).then(r => put(RUNTIME_CACHE, request, r)).catch(() => hit);
      return hit || network;
    }));
  }
});
