// UGC NET Psychology service worker.
// Navigations and HTML are network-first so a new release on GitHub
// Pages reaches returning learners on their next visit instead of
// being pinned to a stale cached shell; the cache is only the
// offline fallback. Static assets use stale-while-revalidate.
// Bump CACHE on every release that changes the shell files.
const CACHE = 'net-psychology-v3';
const SHELL = ['./', './index.html', './manifest.webmanifest', './assets/icons/icon.svg', './assets/og-image.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isHTMLRequest(request, url) {
  return request.mode === 'navigate'
    || url.pathname.endsWith('/')
    || url.pathname.endsWith('.html');
}
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (
    url.searchParams.has('preview')
    || url.searchParams.has('previewQuestion')
    || url.searchParams.has('previewData')
    || url.searchParams.has('adminRead')
    || request.cache === 'no-store'
  ) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  if (isHTMLRequest(request, url)) {
    // Network-first: fresh HTML when online, cached shell offline.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Static assets: serve cache immediately, refresh in background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
