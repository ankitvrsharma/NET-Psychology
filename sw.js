const CACHE='netpsych-shell-v1.11.21';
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
  './assets/icons/apple-touch-icon.png'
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
  'home-learning.json',
  'mcq_mapping.json',
  'verification-state.json',
  'revision_guidance.json',
  'practice_mcqs.json'
]);
const versionParam=url=>url.searchParams.get('v')||'';
const canonicalRequest=url=>{
  const v=versionParam(url);
  return new Request(url.origin+url.pathname+(v?'?v='+encodeURIComponent(v):''),{method:'GET'});
};
const isPreviewUrl=url=>url.searchParams.has('preview')||url.searchParams.has('previewQuestion')||url.searchParams.has('previewData');
const isShellPath=pathname=>SHELL.some(path=>new URL(path,self.location.href).pathname===pathname);
const pruneOlderVersions=async(cache,url,keepKey,isShell)=>{
  const keys=await cache.keys();
  await Promise.all(keys.map(key=>{
    const keyUrl=new URL(key.url);
    if(keyUrl.origin===url.origin&&keyUrl.pathname===url.pathname&&key.url!==keepKey.url&&(keyUrl.searchParams.has('v')||!isShell)){
      return cache.delete(key);
    }
    return Promise.resolve();
  }));
};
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
        if(url.origin!==self.location.origin||isPreviewUrl(url))continue;
        const cacheKey=canonicalRequest(url);
        if(await cache.match(cacheKey))continue;
        const request=new Request(url.href,{cache:'default'});
        const response=await fetch(request);
        if(response.ok){
          await cache.put(cacheKey,response.clone());
          if(versionParam(url))await pruneOlderVersions(cache,url,cacheKey,isShellPath(url.pathname));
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
  if(isPreviewUrl(url)){event.respondWith(fetch(req,{cache:'no-store'}));return;}
  const name=url.pathname.split('/').pop();
  const isShell=isShellPath(url.pathname);
  const isRuntimeData=RUNTIME_DATA.has(name);
  if(!isShell&&!isRuntimeData)return;
  const cacheKey=canonicalRequest(url);
  if(versionParam(url)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      const cached=await cache.match(cacheKey);
      if(cached)return cached;
      try{
        const fresh=await fetch(req,{cache:'default'});
        if(!fresh.ok)throw new Error('Network response '+fresh.status);
        const copy=fresh.clone();
        event.waitUntil((async()=>{
          await cache.put(cacheKey,copy);
          await pruneOlderVersions(cache,url,cacheKey,isShell);
        })());
        return fresh;
      }catch(err){
        if(isShell){
          const fallback=await cache.match(new Request(url.origin+url.pathname,{method:'GET'}));
          if(fallback)return fallback;
        }
        throw err;
      }
    })());
    return;
  }
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const fresh=await fetch(cacheKey,{cache:'no-cache'});
      if(!fresh.ok)throw new Error('Network response '+fresh.status);
      const copy=fresh.clone();
      event.waitUntil(cache.put(cacheKey,copy));
      return fresh;
    }catch(err){
      const cached=await cache.match(cacheKey);
      if(cached)return cached;
      throw new Error('Cached resource unavailable and network request failed');
    }
  })());
});
