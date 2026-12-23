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
  './assets/icons/apple-touch-icon.png'
];
// Cache only explicitly listed learner shell files and public study-data pools.
// Authentication, preview requests, and build-time authoring assets (e.g. data/mcq_mapping.json)
// remain outside this allowlist by default.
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
  'revision_guidance.json',
  'practice_mcqs.json'
]);
const UNIT_SHARD_PATTERN=/\/content\/(?:microtopics|deep-dive|active-recall|questions)\/units\/unit-(?:\d+|unmapped)\.json$/;
const isUnitShard=pathname=>UNIT_SHARD_PATTERN.test(pathname);
const RUNTIME_SHARD_PATTERN=/\/content\/(?:availability\.json|(?:microtopics\/(?:items|topics)|deep-dive\/items|active-recall\/items)\/[0-9]+-[0-9]+(?:-[0-9]+)?\.json)$/;
const isRuntimeShard=pathname=>RUNTIME_SHARD_PATTERN.test(pathname);
const canonicalRequest=url=>new Request(url.origin+url.pathname,{method:'GET'});
const isRuntimeDataUrl=url=>RUNTIME_DATA.has(url.pathname.split('/').pop())||isUnitShard(url.pathname)||isRuntimeShard(url.pathname);
const pathKeyForUrl=url=>url.origin+url.pathname;
const cacheKeyForUrl=url=>{
  const version=url.searchParams.get('v');
  if(isRuntimeDataUrl(url)&&version){
    const keyUrl=new URL(url.origin+url.pathname);
    keyUrl.searchParams.set('v',version);
    return new Request(keyUrl.href,{method:'GET'});
  }
  return canonicalRequest(url);
};
let runtimeKeyIndex=null;
let runtimeKeyIndexPromise=null;
function recordRuntimeKey(url,href){
  if(!runtimeKeyIndex)return;
  const pathKey=pathKeyForUrl(url);
  let set=runtimeKeyIndex.get(pathKey);
  if(!set){set=new Set();runtimeKeyIndex.set(pathKey,set);}
  set.add(href);
}
async function ensureRuntimeKeyIndex(cache){
  if(runtimeKeyIndex)return runtimeKeyIndex;
  if(!runtimeKeyIndexPromise){
    runtimeKeyIndexPromise=cache.keys().then(keys=>{
      const index=new Map();
      for(const key of keys){
        try{
          const keyUrl=new URL(key.url);
          const pathKey=pathKeyForUrl(keyUrl);
          let set=index.get(pathKey);
          if(!set){set=new Set();index.set(pathKey,set);}
          set.add(key.url);
        }catch(e){}
      }
      runtimeKeyIndex=index;
      return index;
    }).catch(err=>{
      runtimeKeyIndexPromise=null;
      throw err;
    });
  }
  return runtimeKeyIndexPromise;
}
async function pruneRuntimeVersionsBatch(cache,keepByPath){
  if(!keepByPath||!keepByPath.size)return;
  const index=await ensureRuntimeKeyIndex(cache);
  const deletions=[];
  for(const [pathKey,keepHref] of keepByPath.entries()){
    const existing=index.get(pathKey);
    if(existing){
      for(const href of existing){
        if(href!==keepHref)deletions.push(cache.delete(href));
      }
    }
    index.set(pathKey,new Set([keepHref]));
  }
  if(deletions.length)await Promise.all(deletions);
}
async function pruneOldRuntimeVersions(cache,url,keepHref){
  recordRuntimeKey(url,keepHref);
  await pruneRuntimeVersionsBatch(cache,new Map([[pathKeyForUrl(url),keepHref]]));
}
async function findRuntimeFallback(url){
  const cache=await caches.open(CACHE);
  const index=await ensureRuntimeKeyIndex(cache);
  const indexed=index.get(pathKeyForUrl(url));
  if(indexed&&indexed.size){
    const candidates=Array.from(indexed);
    for(let i=candidates.length-1;i>=0;i--){
      const match=await cache.match(candidates[i]);
      if(match)return match;
    }
  }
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
  runtimeKeyIndex=null;
  runtimeKeyIndexPromise=null;
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
  const data=event.data;
  if(!data||data.type!=='NETPSY_PREFETCH'||!Array.isArray(data.urls)||!data.urls.length)return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const writtenRuntime=new Map();
    await Promise.all(data.urls.slice(0,4).map(async raw=>{
      try{
        const url=new URL(raw,self.location.href);
        if(url.origin!==self.location.origin)return;
        if(url.searchParams.has('preview')||url.searchParams.has('previewQuestion')||url.searchParams.has('previewData'))return;
        const cacheKey=cacheKeyForUrl(url);
        if(await cache.match(cacheKey))return;
        const request=new Request(url.href);
        const response=await fetch(request);
        if(response.ok){
          await cache.put(cacheKey,response.clone());
          if(isRuntimeDataUrl(url)){
            recordRuntimeKey(url,cacheKey.url);
            writtenRuntime.set(pathKeyForUrl(url),cacheKey.url);
          }
        }
      }catch(e){}
    }));
    if(writtenRuntime.size)await pruneRuntimeVersionsBatch(cache,writtenRuntime);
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
  if(!isShell&&!isRuntimeData)return;
  const cacheKey=cacheKeyForUrl(url);
  event.respondWith((async()=>{
    const cached=await caches.match(cacheKey);
    if(cached&&isRuntimeData&&url.searchParams.has('v'))return cached;
    const refresh=fetch(req).then(res=>{
      if(!res.ok)throw new Error('Network response '+res.status);
      const copy=res.clone();
      event.waitUntil(caches.open(CACHE).then(async cache=>{
        await cache.put(cacheKey,copy);
        if(isRuntimeData)await pruneOldRuntimeVersions(cache,url,cacheKey.url);
      }));
      return res;
    }).catch(()=>null);
    if(cached){
      event.waitUntil(refresh.then(()=>undefined));
      return cached;
    }
    const fresh=await refresh;
    if(fresh)return fresh;
    if(isRuntimeData){
      const fallback=await findRuntimeFallback(url);
      if(fallback)return fallback;
    }
    throw new Error('Cached resource unavailable and network request failed');
  })());
});
