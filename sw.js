// UGC NET Psychology service worker.
// Navigations and HTML are network-first so a new release on GitHub
// Pages reaches returning learners on their next visit instead of
// being pinned to a stale cached shell; the cache is only the
// offline fallback. Versioned runtime pools use cache-first with
// version-keyed entries and 404 pass-through; static assets use
// stale-while-revalidate.
const CACHE='netpsych-shell-v1.11.22';
const SHELL=[
  './',
  './index.html',
  './learn.html',
  './learner.html',
  './practice.html',
  './practice-session.html',
  './microtopic.html',
  './deep-dive.html',
  './active-recall.html',
  './topic.html',
  './unit.html',
  './start.html',
  './progress.html',
  './revision.html',
  './daily3.html',
  './daily-practice.html',
  './style.css',
  './home.css',
  './admin.css',
  './app.js',
  './app/mobile-nav.js',
  './app/runtime.js',
  './feedback-config.js',
  './content-version.js',
  './manifest.webmanifest',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png',
  './assets/icons/apple-touch-icon.png',
  './assets/og-image.svg'
];
// Cache only explicitly listed learner shell files, public study-data pools,
// and static book-engine assets. Authentication, preview requests, and admin
// assets remain outside this cache.
const RUNTIME_DATA=new Set([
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
const UNIT_SHARD_PATTERN=/\/content\/(?:microtopics|deep-dive|active-recall|questions)\/units\/unit-(?:\d+|unmapped)\.json$/;
const isUnitShard=pathname=>UNIT_SHARD_PATTERN.test(pathname);
const RUNTIME_SHARD_PATTERN=/\/content\/(?:availability\.json|(?:microtopics\/(?:items|topics)|deep-dive\/items|active-recall\/items)\/[0-9]+-[0-9]+(?:-[0-9]+)?\.json)$/;
const isRuntimeShard=pathname=>RUNTIME_SHARD_PATTERN.test(pathname);
const canonicalRequest=url=>new Request(url.origin+url.pathname,{method:'GET'});
const isRuntimeDataUrl=url=>RUNTIME_DATA.has(url.pathname.split('/').pop())||isUnitShard(url.pathname);
const isHTMLRequest=(request,url)=>request.mode==='navigate'||url.pathname.endsWith('/')||url.pathname.endsWith('.html');
const isStaticAssetUrl=url=>url.pathname.includes('/assets/');
const cacheKeyForUrl=url=>{
  const version=url.searchParams.get('v');
  if(isRuntimeDataUrl(url)&&version){
    const keyUrl=new URL(url.origin+url.pathname);
    keyUrl.searchParams.set('v',version);
    return new Request(keyUrl.href,{method:'GET'});
  }
  return canonicalRequest(url);
};
async function pruneOldRuntimeVersions(cache,url,keepHref){
  const keys=await cache.keys();
  await Promise.all(keys.filter(key=>{
    try{
      const keyUrl=new URL(key.url);
      return keyUrl.origin===url.origin&&keyUrl.pathname===url.pathname&&key.url!==keepHref;
    }catch(e){return false;}
  }).map(key=>cache.delete(key)));
}
async function findRuntimeFallback(url){
  const cache=await caches.open(CACHE);
  const keys=await cache.keys();
  for(let i=keys.length-1;i>=0;i--){
    try{
      const keyUrl=new URL(keys[i].url);
      if(keyUrl.origin===url.origin&&keyUrl.pathname===url.pathname){
        const match=await cache.match(keys[i]);
        if(match)return match;
      }
    }catch(e){}
  }
  return null;
}
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
  const data=event.data;
  if(!data||data.type!=='NETPSY_PREFETCH'||!Array.isArray(data.urls)||!data.urls.length)return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    for(const raw of data.urls.slice(0,4)){
      try{
        const url=new URL(raw,self.location.href);
        if(url.origin!==self.location.origin)continue;
        if(url.searchParams.has('preview')||url.searchParams.has('previewQuestion')||url.searchParams.has('previewData'))continue;
        const cacheKey=cacheKeyForUrl(url);
        if(await cache.match(cacheKey))continue;
        const request=new Request(url.href);
        const response=await fetch(request);
        if(response.ok){
          await cache.put(cacheKey,response.clone());
          if(isRuntimeDataUrl(url))await pruneOldRuntimeVersions(cache,url,cacheKey.url);
        }
      }catch(e){}
    }
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  if(url.searchParams.has('preview')||url.searchParams.has('previewQuestion')||url.searchParams.has('previewData')){event.respondWith(fetch(req,{cache:'no-store'}));return;}
  const isContentVersion=new URL('./content-version.js',self.location.href).pathname===url.pathname;
  if(isContentVersion){
    const cacheKey=canonicalRequest(url);
    event.respondWith((async()=>{
      try{
        const fresh=await fetch(req,{cache:'no-store'});
        if(fresh.ok){
          const copy=fresh.clone();
          event.waitUntil(caches.open(CACHE).then(cache=>cache.put(cacheKey,copy)));
          return fresh;
        }
      }catch(e){}
      const cached=await caches.match(cacheKey);
      if(cached)return cached;
      throw new Error('Cached resource unavailable and network request failed');
    })());
    return;
  }
  const isShell=SHELL.some(path=>new URL(path,self.location.href).pathname===url.pathname);
  const isRuntimeData=isRuntimeDataUrl(url);
  if(isHTMLRequest(req,url)){
    const cacheKey=canonicalRequest(url);
    event.respondWith(
      fetch(req)
        .then(response=>{
          if(response.ok&&isShell){
            const copy=response.clone();
            event.waitUntil(caches.open(CACHE).then(cache=>cache.put(cacheKey,copy)));
          }
          return response;
        })
        .catch(()=>caches.match(cacheKey).then(cached=>cached||caches.match('./index.html')).then(cached=>cached||caches.match('./')))
    );
    return;
  }
  if(!isShell&&!isRuntimeData){
    if(!isStaticAssetUrl(url))return;
    event.respondWith(
      caches.match(req).then(cached=>{
        const network=fetch(req)
          .then(response=>{
            if(response.ok){
              const copy=response.clone();
              event.waitUntil(caches.open(CACHE).then(cache=>cache.put(req,copy)));
            }
            return response;
          })
          .catch(()=>cached);
        return cached||network;
      })
    );
    return;
  }
  const cacheKey=cacheKeyForUrl(url);
  event.respondWith((async()=>{
    const cached=await caches.match(cacheKey);
    if(cached&&isRuntimeData&&url.searchParams.has('v'))return cached;
    const refresh=fetch(req).then(res=>{
      if(res.ok){
        const copy=res.clone();
        event.waitUntil(caches.open(CACHE).then(async cache=>{
          await cache.put(cacheKey,copy);
          if(isRuntimeData)await pruneOldRuntimeVersions(cache,url,cacheKey.url);
        }));
        return res;
      }
      if(res.status===404)return res;
      throw new Error('Network response '+res.status);
    }).catch(()=>null);
    if(cached){
      event.waitUntil(refresh.then(()=>undefined));
      return cached;
    }
    const fresh=await refresh;
    if(fresh&&fresh.ok)return fresh;
    if(isRuntimeData){
      const fallback=await findRuntimeFallback(url);
      if(fallback)return fallback;
    }
    if(fresh&&fresh.status===404)return fresh;
    throw new Error('Cached resource unavailable and network request failed');
  })());
});
