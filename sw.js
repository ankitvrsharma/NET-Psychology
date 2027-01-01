/* Cache-first, versioned. Bump VERSION when shell/data change.
   Only the app shell (root / index.html) is cached as shell;
   static subpages are cached under their own URLs, never as shell. */
const VERSION = 'netpsy-v4-2027-01-01';
const SHELL = ['./', './index.html', './404.html', './manifest.webmanifest',
  './assets/icons/icon.svg', './assets/og-image.svg'];
/* Only the boot payload is precached; full data files are cached
   cache-first as routes actually fetch them (lazy loading). */
const DATA = ['assets/data/syllabus.js', 'assets/data/meta.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll([...SHELL, ...DATA].map(u => new Request(u, {cache:'reload'}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (
    url.searchParams.has('preview')
    || url.searchParams.has('previewQuestion')
    || url.searchParams.has('previewData')
    || url.searchParams.has('adminRead')
    || e.request.cache === 'no-store'
  ) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }));
    return;
  }
  if (url.pathname.endsWith('exam-date.json') || url.pathname.endsWith('verification-state.json')) { /* always fresh */
    e.respondWith(fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(VERSION).then(c => c.put(e.request, copy)));
      }
      return res;
    }).catch(() => caches.match(e.request)));
    return;
  }
  if (e.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    e.respondWith(fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(VERSION).then(c => c.put(e.request, copy)));
      }
      return res;
    }).catch(() => caches.match(e.request, {ignoreSearch:true})
      .then(hit => hit || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(e.request, {ignoreSearch:true}).then(hit => {
    if (hit) return hit; /* cache-first: no revalidation writes on return visits */
    return fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(VERSION).then(c => c.put(e.request, copy)));
      }
      return res;
    }).catch(() => {
      if (e.request.mode === 'navigate') return caches.match('./index.html');
    });
  }));
});
