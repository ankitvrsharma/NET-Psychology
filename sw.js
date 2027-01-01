/* Cache-first, versioned. Bump VERSION when shell/data change.
   Only the app shell (root / index.html) is cached as shell;
   static subpages are cached under their own URLs, never as shell.
   Versioned runtime data pools and content shards use versioned ?v=
   cache keys with lazy-indexed batched pruning and bounded parallel prefetch. */
const VERSION = 'netpsy-v4-2027-01-01';
const SHELL = ['./', './index.html', './404.html', './manifest.webmanifest',
  './assets/icons/icon.svg', './assets/og-image.svg'];
/* Only the boot payload is precached; full data files are cached
   cache-first as routes actually fetch them (lazy loading). */
const DATA = ['assets/data/syllabus.js', 'assets/data/meta.js'];

// Cache only explicitly listed public study-data pools and generated shards
// under versioned ?v= runtime cache keys. Authentication, preview requests,
// and build-time authoring assets remain outside versioned runtime caching.
const RUNTIME_DATA = new Set([
  'syllabus-index.json',
  'availability.json',
  'active_recall.json',
  'quick_cards.json',
  'micro_topics.json',
  'deep_dive.json',
  'practice_mcqs.json',
  'questions.json',
  'questions-index.json',
  'home-learning.json',
  'mcq_mapping.json',
  'question-counts.json',
  'verification-state.json',
  'revision_guidance.json'
]);
const UNIT_SHARD_PATTERN = /\/content\/(?:microtopics|deep-dive|active-recall|questions)\/units\/unit-(?:\d+|unmapped)\.json$/;
const isUnitShard = (pathname) => UNIT_SHARD_PATTERN.test(pathname);
const RUNTIME_SHARD_PATTERN = /\/content\/(?:availability\.json|(?:microtopics\/(?:items|topics)|deep-dive\/items|active-recall\/items)\/[0-9]+-[0-9]+(?:-[0-9]+)?\.json)$/;
const isRuntimeShard = (pathname) => RUNTIME_SHARD_PATTERN.test(pathname);
const canonicalRequest = (url) => new Request(url.origin + url.pathname, { method: 'GET' });
const isRuntimeDataUrl = (url) => RUNTIME_DATA.has(url.pathname.split('/').pop()) || isUnitShard(url.pathname) || isRuntimeShard(url.pathname);
const pathKeyForUrl = (url) => url.origin + url.pathname;
const cacheKeyForUrl = (url) => {
  const version = url.searchParams.get('v');
  if (isRuntimeDataUrl(url) && version) {
    const keyUrl = new URL(url.origin + url.pathname);
    keyUrl.searchParams.set('v', version);
    return new Request(keyUrl.href, { method: 'GET' });
  }
  return canonicalRequest(url);
};

let runtimeKeyIndex = null;
let runtimeKeyIndexPromise = null;

function recordRuntimeKey(url, href) {
  if (!runtimeKeyIndex) return;
  const pathKey = pathKeyForUrl(url);
  let set = runtimeKeyIndex.get(pathKey);
  if (!set) {
    set = new Set();
    runtimeKeyIndex.set(pathKey, set);
  }
  set.add(href);
}

async function ensureRuntimeKeyIndex(cache) {
  if (runtimeKeyIndex) return runtimeKeyIndex;
  if (!runtimeKeyIndexPromise) {
    runtimeKeyIndexPromise = cache.keys().then((keys) => {
      const index = new Map();
      for (const key of keys) {
        try {
          const keyUrl = new URL(key.url);
          const pathKey = pathKeyForUrl(keyUrl);
          let set = index.get(pathKey);
          if (!set) {
            set = new Set();
            index.set(pathKey, set);
          }
          set.add(key.url);
        } catch (e) {}
      }
      runtimeKeyIndex = index;
      return index;
    }).catch((err) => {
      runtimeKeyIndexPromise = null;
      throw err;
    });
  }
  return runtimeKeyIndexPromise;
}

async function pruneRuntimeVersionsBatch(cache, keepByPath) {
  if (!keepByPath || !keepByPath.size) return;
  const index = await ensureRuntimeKeyIndex(cache);
  const deletions = [];
  for (const [pathKey, keepHref] of keepByPath.entries()) {
    const existing = index.get(pathKey);
    if (existing) {
      for (const href of existing) {
        if (href !== keepHref) deletions.push(cache.delete(href));
      }
    }
    index.set(pathKey, new Set([keepHref]));
  }
  if (deletions.length) await Promise.all(deletions);
}

async function pruneOldRuntimeVersions(cache, url, keepHref) {
  recordRuntimeKey(url, keepHref);
  await pruneRuntimeVersionsBatch(cache, new Map([[pathKeyForUrl(url), keepHref]]));
}

async function findRuntimeFallback(url) {
  const cache = await caches.open(VERSION);
  const index = await ensureRuntimeKeyIndex(cache);
  const indexed = index.get(pathKeyForUrl(url));
  if (indexed && indexed.size) {
    const candidates = Array.from(indexed);
    for (let i = candidates.length - 1; i >= 0; i--) {
      const match = await cache.match(candidates[i]);
      if (match) return match;
    }
  }
  const keys = await cache.keys();
  for (let i = keys.length - 1; i >= 0; i--) {
    try {
      const keyUrl = new URL(keys[i].url);
      if (keyUrl.origin === url.origin && keyUrl.pathname === url.pathname) {
        const match = await cache.match(keys[i]);
        if (match) return match;
      }
    } catch (e) {}
  }
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll([...SHELL, ...DATA].map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  runtimeKeyIndex = null;
  runtimeKeyIndexPromise = null;
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'NETPSY_PREFETCH' || !Array.isArray(data.urls) || !data.urls.length) return;
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const writtenRuntime = new Map();
    await Promise.all(data.urls.slice(0, 4).map(async (raw) => {
      try {
        const url = new URL(raw, self.location.href);
        if (url.origin !== self.location.origin) return;
        if (url.searchParams.has('preview') || url.searchParams.has('previewQuestion') || url.searchParams.has('previewData')) return;
        const cacheKey = cacheKeyForUrl(url);
        if (await cache.match(cacheKey)) return;
        const request = new Request(url.href);
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(cacheKey, response.clone());
          if (isRuntimeDataUrl(url)) {
            recordRuntimeKey(url, cacheKey.url);
            writtenRuntime.set(pathKeyForUrl(url), cacheKey.url);
          }
        }
      } catch (e) {}
    }));
    if (writtenRuntime.size) await pruneRuntimeVersionsBatch(cache, writtenRuntime);
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.searchParams.has('preview') || url.searchParams.has('previewQuestion') || url.searchParams.has('previewData')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  if (url.pathname.endsWith('exam-date.json')) { /* always fresh */
    event.respondWith(fetch(request).catch(() => caches.match(request)));
    return;
  }

  const isContentVersion = new URL('./content-version.js', self.location.href).pathname === url.pathname;
  if (isContentVersion) {
    const cacheKey = canonicalRequest(url);
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request, { cache: 'no-store' });
        if (fresh.ok) {
          const copy = fresh.clone();
          event.waitUntil(caches.open(VERSION).then((cache) => cache.put(cacheKey, copy)));
          return fresh;
        }
      } catch (e) {}
      const cached = await caches.match(cacheKey);
      if (cached) return cached;
      throw new Error('Cached resource unavailable and network request failed');
    })());
    return;
  }

  if (request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    event.respondWith(fetch(request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        event.waitUntil(caches.open(VERSION).then((cache) => cache.put(request, copy)));
      }
      return res;
    }).catch(() => caches.match(request, { ignoreSearch: true })
      .then((hit) => hit || caches.match('./index.html'))));
    return;
  }

  if (isRuntimeDataUrl(url)) {
    const cacheKey = cacheKeyForUrl(url);
    event.respondWith((async () => {
      const cached = await caches.match(cacheKey);
      if (cached && url.searchParams.has('v')) return cached;
      const refresh = fetch(request).then((res) => {
        if (!res.ok) throw new Error('Network response ' + res.status);
        const copy = res.clone();
        event.waitUntil(caches.open(VERSION).then(async (cache) => {
          await cache.put(cacheKey, copy);
          await pruneOldRuntimeVersions(cache, url, cacheKey.url);
        }));
        return res;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(refresh.then(() => undefined));
        return cached;
      }
      const fresh = await refresh;
      if (fresh) return fresh;
      const fallback = await findRuntimeFallback(url);
      if (fallback) return fallback;
      throw new Error('Cached resource unavailable and network request failed');
    })());
    return;
  }

  event.respondWith(caches.match(request, { ignoreSearch: true }).then((hit) => {
    if (hit) return hit; /* cache-first: no revalidation writes on return visits */
    return fetch(request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        event.waitUntil(caches.open(VERSION).then((cache) => cache.put(request, copy)));
      }
      return res;
    }).catch(() => {
      if (request.mode === 'navigate') return caches.match('./index.html');
    });
  }));
});
