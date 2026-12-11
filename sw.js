const CACHE='netpsych-shell-v1.12.0';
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
  './admin.html',
  './admin.js',
  './revision.html',
  './daily3.html',
  './daily-practice.html',
  './style.css',
  './app.js',
  './app/runtime.js',
  './feedback-config.js',
  './content-version.js',
  './manifest.webmanifest'
];
// Cache only explicitly listed learner shell files and public study-data pools.
// Authentication and preview requests remain outside this allowlist by default.
const RUNTIME_DATA=new Set([
  'syllabus-index.json',
  'active_recall.json',
  'quick_cards.json',
  'micro_topics.json',
  'deep_dive.json',
  'questions.json',
  'questions-index.json',
  'home-learning.json',
  'mcq_mapping.json',
  'verification-state.json'
]);
const UNIT_SHARD_PATTERN=/\/content\/(?:microtopics|deep-dive|active-recall|questions)\/units\/unit-(?:\d+|unmapped)\.json$/;
const isUnitShard=pathname=>UNIT_SHARD_PATTERN.test(pathname);
const canonicalRequest=url=>new Request(url.origin+url.pathname,{method:'GET'});
const cacheKeyFor=(url,isRuntimeData)=>isRuntimeData&&url.searchParams.has('v')
  ? new Request(url.origin+url.pathname+'?v='+encodeURIComponent(url.searchParams.get('v')),{method:'GET'})
  : canonicalRequest(url);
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
        const url=new URL(raw,self.location.origin);
        if(url.origin!==self.location.origin)continue;
        if(url.searchParams.has('preview')||url.searchParams.has('previewQuestion')||url.searchParams.has('previewData'))continue;
        const name=url.pathname.split('/').pop();
        const isRuntimeData=RUNTIME_DATA.has(name)||isUnitShard(url.pathname);
        const cacheKey=cacheKeyFor(url,isRuntimeData);
        if(await cache.match(cacheKey))continue;
        const request=new Request(url.href);
        const response=await fetch(request);
        if(response.ok)await cache.put(cacheKey,response.clone());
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
  const name=url.pathname.split('/').pop();
  const isShell=SHELL.some(path=>new URL(path,self.location.href).pathname===url.pathname);
  const isRuntimeData=RUNTIME_DATA.has(name)||isUnitShard(url.pathname);
  if(!isShell&&!isRuntimeData)return;
  const cacheKey=cacheKeyFor(url,isRuntimeData);
  event.respondWith((async()=>{
    const cached=await caches.match(cacheKey);
    if(cached&&isRuntimeData&&url.searchParams.has('v'))return cached;
    const refresh=fetch(req).then(res=>{
      if(!res.ok)throw new Error('Network response '+res.status);
      const copy=res.clone();
      event.waitUntil(caches.open(CACHE).then(cache=>cache.put(cacheKey,copy)));
      return res;
    }).catch(()=>null);
    if(cached){
      event.waitUntil(refresh.then(()=>undefined));
      return cached;
    }
    const fresh=await refresh;
    if(fresh)return fresh;
    throw new Error('Cached resource unavailable and network request failed');
  })());
});
