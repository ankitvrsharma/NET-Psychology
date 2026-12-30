/**
 * Shared browser runtime for the learner-facing site.
 * Owns route dispatch, study-data loading, learning interactions, local progress,
 * retrieval practice, spaced revision and progress summaries.
 * Keep syllabus/content contracts and approved mastery/revision rules stable during refactors.
 */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const qsa=s=>Array.from(document.querySelectorAll(s));
const BASE=(()=>{const b=document.body?.dataset?.base||window.NETPSY_BASE||'./';return b.endsWith('/')?b:b+'/';})();
const urlFor=p=>BASE+String(p||'').replace(/^\.\//,'');
const useStaticRoutes=()=>document.body?.dataset?.staticRoutes==='1'||Boolean(document.body?.dataset?.base);
const slugify=value=>String(value??'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80).replace(/-+$/g,'')||'item';
const unitHref=u=>useStaticRoutes()?urlFor(`units/unit-${u.id}-${slugify(u.title)}/`):urlFor(`unit.html?id=${encodeURIComponent(u.id)}`);
const topicHref=(u,t)=>useStaticRoutes()?urlFor(`topics/${u.id}-${t.id}-${slugify(t.title)}/`):urlFor(`topic.html?unit=${encodeURIComponent(u.id)}&topic=${encodeURIComponent(t.id)}`);
const microId=(u,t,m)=>{const raw=String(m?.id??'');const prefix=`${u?.id}-${t?.id}-`;return raw.startsWith(prefix)?raw.slice(prefix.length):raw;};
function initMobileNavigation(){
  window.NETPSY_MOBILE_NAV?.init?.();
}

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>{initMobileNavigation();initDataActions();initAdminNavigation()},{once:true}); else {initMobileNavigation();initDataActions();initAdminNavigation();}
initInstallPrompt();
function isStandaloneMode(){
  return !!(window.matchMedia?.('(display-mode: standalone)')?.matches||window.navigator?.standalone===true);
}
function isInstallDismissed(){
  try{return localStorage.getItem('netPsychInstallDismissed')==='1';}catch{return false;}
}
function markInstallDismissed(){
  try{localStorage.setItem('netPsychInstallDismissed','1');}catch{}
}
function initInstallPrompt(){
  if(document.documentElement.dataset.installPromptReady==='1') return;
  document.documentElement.dataset.installPromptReady='1';
  if(isStandaloneMode()||isInstallDismissed()) return;
  let deferredPrompt=null;
  const removeBanner=()=>{document.getElementById('pwaInstallBanner')?.remove();};
  const showBanner=()=>{
    if(!deferredPrompt||isStandaloneMode()||isInstallDismissed()) return;
    if(!document.body){document.addEventListener('DOMContentLoaded',showBanner,{once:true});return;}
    if(document.getElementById('pwaInstallBanner')) return;
    const banner=document.createElement('aside');
    banner.id='pwaInstallBanner';
    banner.className='pwa-install-banner';
    banner.setAttribute('role','region');
    banner.setAttribute('aria-label','Install NET Psychology app');
    banner.innerHTML='<div class="pwa-install-body"><span class="pwa-install-icon" aria-hidden="true">Ψ</span><div class="pwa-install-content"><h2 class="pwa-install-title">Install NET Psychology</h2><p class="pwa-install-desc">Add to your home screen for quick daily study.</p><div class="pwa-install-actions"><button class="pwa-install-dismiss" type="button">Not now</button><button class="pwa-install-btn" type="button">Install</button></div></div></div>';
    banner.querySelector('.pwa-install-dismiss')?.addEventListener('click',()=>{
      markInstallDismissed();
      deferredPrompt=null;
      removeBanner();
    });
    banner.querySelector('.pwa-install-btn')?.addEventListener('click',async()=>{
      const promptEvent=deferredPrompt;
      if(!promptEvent){removeBanner();return;}
      deferredPrompt=null;
      try{
        await promptEvent.prompt();
        await promptEvent.userChoice;
      }catch{}
      removeBanner();
    });
    document.body.appendChild(banner);
  };
  window.addEventListener('beforeinstallprompt',event=>{
    if(isStandaloneMode()||isInstallDismissed()) return;
    event.preventDefault();
    deferredPrompt=event;
    showBanner();
  });
  window.addEventListener('appinstalled',()=>{
    deferredPrompt=null;
    removeBanner();
  });
}
function initAdminNavigation(){
  const nav=document.querySelector('#site-navigation');
  if(!nav)return;
  const auth=window.NETPSY_AUTH;
  nav.querySelector('[data-nav="signin"]')?.remove();
  if(!auth?.getUser?.()&&!nav.querySelector('[data-nav="signin"]')){
    const a=document.createElement('a');
    a.className='nav-link';
    a.dataset.nav='signin';
    a.href=urlFor('login.html');
    a.textContent='Sign in';
    nav.appendChild(a);
  }
  if(auth?.getUser?.()&&!nav.querySelector('[data-nav="account"]')){
    const a=document.createElement('a');
    a.className='nav-link';
    a.dataset.nav='account';
    a.href=urlFor('account.html');
    a.textContent='Account';
    nav.appendChild(a);
  }
  if(sessionStorage.getItem('netPsychAdminAuthenticated')==='1'&&sessionStorage.getItem('netPsychAdminToken')&&!nav.querySelector('[data-nav="admin"]')){
    const a=document.createElement('a');
    a.className='nav-link';
    a.dataset.nav='admin';
    a.href=urlFor('admin.html');
    a.textContent='Admin';
    nav.appendChild(a);
  }
}
const SYNC_STORAGE_KEYS=new Set(['netPsychProgress','netPsychDaily3','netPsychDailyLearning','netPsychDailyPractice','netPsychPracticeSeen','netPsychQuickLearnCycle']);
const SYNC_RERENDER_PAGES=new Set(['home','learn','learner','daily3','unit','topic','revision','progress']);
function handleExternalStateUpdate(event){
  if(event?.type==='storage'&&event.key!==null&&!SYNC_STORAGE_KEYS.has(event.key))return;
  invalidateStateCache();
  if(!D)return;
  const page=document.body?.dataset?.page||'';
  if(!SYNC_RERENDER_PAGES.has(page))return;
  if(page==='home')prepareHomeDecision();
  safeRender();
}
window.addEventListener('netpsy-auth-ready',initAdminNavigation);
window.addEventListener('netpsy-state-synced',handleExternalStateUpdate);
window.addEventListener('storage',handleExternalStateUpdate);

function initDataActions(){
  if(document.documentElement.dataset.actionHandlersReady==='1') return;
  document.documentElement.dataset.actionHandlersReady='1';
  document.addEventListener('click',event=>{
    const action=event.target.closest('[data-action]');
    if(!action) return;
    if(action.dataset.action==='reload') location.reload();
  });
}

const Q=new URLSearchParams(location.search); let D=null,PRACTICE_QUESTIONS=[],PRACTICE_EXPLANATIONS={},QUESTION_COUNTS=null;
const DATA_VERSION=window.NETPSY_DATA_VERSION||'1.11.21';
const KEY='netPsychProgress';
const CONTENT_POOLS=Object.create(null);
const CONTENT_POOL_PROMISES=Object.create(null);
const CONTENT_POOL_PATHS=Object.freeze({
  microtopics:'content/microtopics/micro_topics.json',
  quickLearn:'content/quick-learn/quick_cards.json',
  deepDive:'content/deep-dive/deep_dive.json',
  activeRecall:'content/active-recall/active_recall.json',
  revisionGuidance:'content/revision/revision_guidance.json',
  practice:'content/practice/practice_mcqs.json',
  questions:'content/questions/questions.json',
  practiceMcqs:'content/practice/practice_mcqs.json',
  homeLearning:'content/home/home-learning.json'
});
const UNIT_SHARD_DIRS=Object.freeze({
  microtopics:'content/microtopics/units',
  deepDive:'content/deep-dive/units',
  activeRecall:'content/active-recall/units',
  questions:'content/questions/units'
});
const LOADED_UNIT_SHARDS=new Set();
const PENDING_UNIT_SHARDS=new Map();
const FULL_POOLS_LOADED=new Set();
const QUESTION_UNIT_SHARDS=Object.create(null);
let QUESTIONS_INDEX_CACHE=null;
let STATE_CACHE=null;
let AVAILABLE_KEYS=null;
function unitShardPath(poolName,unitId){
  const dir=UNIT_SHARD_DIRS[poolName];
  if(!dir||unitId==null||unitId==='')return '';
  return dir+'/unit-'+encodeURIComponent(String(unitId))+'.json';
}
async function fetchJSON(path,label){
  const previewRequest=Q.get('preview')==='1'||!!Q.get('previewQuestion')||!!Q.get('previewData');
  const response=await fetch(urlFor(path)+'?v='+DATA_VERSION+(previewRequest?'&previewData='+Date.now():''),{cache:previewRequest?'no-store':'default'});
  if(!response.ok){
    const err=new Error(label+' request failed: '+response.status);
    err.status=response.status;
    throw err;
  }
  return response.json();
}
async function loadPool(name){
  if(FULL_POOLS_LOADED.has(name)&&CONTENT_POOLS[name]!=null)return CONTENT_POOLS[name];
  if(CONTENT_POOL_PROMISES[name])return CONTENT_POOL_PROMISES[name];
  const path=CONTENT_POOL_PATHS[name];
  if(!path)throw new Error('Unknown content pool: '+name);
  const pending=fetchJSON(path,'Content pool '+name).then(value=>{
    CONTENT_POOLS[name]=value;
    FULL_POOLS_LOADED.add(name);
    if(name==='microtopics')invalidateAllCache();
    delete CONTENT_POOL_PROMISES[name];
    return value;
  },err=>{
    delete CONTENT_POOL_PROMISES[name];
    throw err;
  });
  CONTENT_POOL_PROMISES[name]=pending;
  return pending;
}
async function loadUnitShard(poolName,unitId){
  const normalizedUnit=unitId==null?'':String(unitId).trim();
  if(!normalizedUnit)return null;
  if(FULL_POOLS_LOADED.has(poolName)){
    return CONTENT_POOLS[poolName];
  }
  const shardKey=poolName+':'+normalizedUnit;
  if(LOADED_UNIT_SHARDS.has(shardKey)){
    return poolName==='questions'?QUESTION_UNIT_SHARDS[normalizedUnit]:CONTENT_POOLS[poolName];
  }
  if(PENDING_UNIT_SHARDS.has(shardKey))return PENDING_UNIT_SHARDS.get(shardKey);
  const path=unitShardPath(poolName,normalizedUnit);
  if(!path)return loadPool(poolName);
  const task=(async()=>{
    try{
      const shard=await fetchJSON(path,'Unit shard '+poolName+' '+normalizedUnit);
      if(poolName==='questions'){
        QUESTION_UNIT_SHARDS[normalizedUnit]=shard;
      }else{
        CONTENT_POOLS[poolName]=Object.assign(CONTENT_POOLS[poolName]||{},shard||{});
      }
      LOADED_UNIT_SHARDS.add(shardKey);
      return shard;
    }catch(err){
      if(err&&err.status===404){
        return loadPool(poolName);
      }
      throw err;
    }finally{
      PENDING_UNIT_SHARDS.delete(shardKey);
    }
  })();
  PENDING_UNIT_SHARDS.set(shardKey,task);
  return task;
}
function mergeNormalizedQuestions(pools){
  const seen=new Set();
  const out=[];
  for(const pool of pools){
    for(const q of normalizeQuestionPool(pool)){
      const id=String(q?.id??q?.question??'');
      if(id&&seen.has(id))continue;
      if(id)seen.add(id);
      out.push(q);
    }
  }
  return out;
}
async function loadQuestionsForUnits(unitIds){
  const unique=[...new Set((unitIds||[]).map(u=>String(u).trim()).filter(Boolean))];
  if(!unique.length)return [];
  const shards=await Promise.all(unique.map(u=>loadUnitShard('questions',u)));
  return mergeNormalizedQuestions(shards.filter(Boolean));
}
let QUESTION_COUNTS_PROMISE=null;
async function loadQuestionCounts(){
  if(QUESTION_COUNTS)return QUESTION_COUNTS;
  if(QUESTION_COUNTS_PROMISE)return QUESTION_COUNTS_PROMISE;
  QUESTION_COUNTS_PROMISE=(async()=>{
    try{
      const counts=await fetchJSON('data/question-counts.json','Question counts');
      if(counts&&typeof counts==='object'){
        QUESTION_COUNTS=counts;
        return QUESTION_COUNTS;
      }
      return null;
    }catch(err){
      if(err&&err.status===404){
        const pool=await loadPool('questions');
        PRACTICE_QUESTIONS=normalizeQuestionPool(pool);
        return null;
      }
      throw err;
    }finally{
      QUESTION_COUNTS_PROMISE=null;
    }
  })();
  return QUESTION_COUNTS_PROMISE;
}
async function loadAvailability(){
  if(AVAILABLE_KEYS)return AVAILABLE_KEYS;
  try{
    const manifest=await fetchJSON('content/availability.json','Content availability');
    const keys=Array.isArray(manifest)?manifest:Array.isArray(manifest?.available)?manifest.available:[];
    AVAILABLE_KEYS=new Set(keys.map(String));
    invalidateAllCache();
    return AVAILABLE_KEYS;
  }catch(err){
    if(err&&err.status===404){
      await loadPool('microtopics');
      return null;
    }
    throw err;
  }
}
async function loadMicrotopicShard(k){
  if(!k)return null;
  if(!CONTENT_POOLS.microtopics)CONTENT_POOLS.microtopics=Object.create(null);
  if(CONTENT_POOLS.microtopics[k]!=null)return CONTENT_POOLS.microtopics[k];
  if(FULL_POOLS_LOADED.has('microtopics'))return CONTENT_POOLS.microtopics[k]??null;
  try{
    const item=await fetchJSON('content/microtopics/items/'+k+'.json','Micro-topic '+k);
    CONTENT_POOLS.microtopics[k]=item;
    return item;
  }catch(err){
    if(err&&err.status===404){
      await loadPool('microtopics');
      return CONTENT_POOLS.microtopics?.[k]??null;
    }
    throw err;
  }
}
async function loadTopicShard(topicKey){
  if(!topicKey)return null;
  if(FULL_POOLS_LOADED.has('microtopics'))return CONTENT_POOLS.microtopics;
  try{
    const shard=await fetchJSON('content/microtopics/topics/'+topicKey+'.json','Topic '+topicKey);
    if(!CONTENT_POOLS.microtopics)CONTENT_POOLS.microtopics=Object.create(null);
    if(shard&&typeof shard==='object')Object.assign(CONTENT_POOLS.microtopics,shard);
    invalidateAllCache();
    return shard;
  }catch(err){
    if(err&&err.status===404){
      return loadPool('microtopics');
    }
    throw err;
  }
}
async function loadDeepDiveShard(k){
  if(!k)return null;
  if(!CONTENT_POOLS.deepDive)CONTENT_POOLS.deepDive=Object.create(null);
  if(CONTENT_POOLS.deepDive[k]!=null)return CONTENT_POOLS.deepDive[k];
  if(FULL_POOLS_LOADED.has('deepDive'))return CONTENT_POOLS.deepDive[k]??null;
  try{
    const item=await fetchJSON('content/deep-dive/items/'+k+'.json','Deep Dive '+k);
    CONTENT_POOLS.deepDive[k]=item;
    return item;
  }catch(err){
    if(err&&err.status===404){
      await loadPool('deepDive');
      return CONTENT_POOLS.deepDive?.[k]??null;
    }
    throw err;
  }
}
async function loadActiveRecallShard(k){
  if(!k)return null;
  if(!CONTENT_POOLS.activeRecall)CONTENT_POOLS.activeRecall=Object.create(null);
  if(CONTENT_POOLS.activeRecall[k]!=null)return CONTENT_POOLS.activeRecall[k];
  if(FULL_POOLS_LOADED.has('activeRecall'))return CONTENT_POOLS.activeRecall[k]??null;
  try{
    const item=await fetchJSON('content/active-recall/items/'+k+'.json','Active Recall '+k);
    CONTENT_POOLS.activeRecall[k]=item;
    return item;
  }catch(err){
    if(err&&err.status===404){
      await loadPool('activeRecall');
      return CONTENT_POOLS.activeRecall?.[k]??null;
    }
    throw err;
  }
}
function normalizeQuestionPool(pool){
  if(Array.isArray(pool))return pool.map(q=>({...q,questionCategory:questionCategory(q)}));
  const tag=(items,category)=>(Array.isArray(items)?items:[]).map(q=>({...q,questionCategory:category}));
  return [...tag(pool?.pyq,'pyq'),...tag(pool?.practice,'mcq')];
}
function normalizePracticePool(pool){
  if(!pool||typeof pool!=='object'||Array.isArray(pool))return [];
  const out=[];
  const entries=Object.entries(pool).sort(([a],[b])=>String(a).localeCompare(String(b),undefined,{numeric:true}));
  for(const [mid,pkg] of entries){
    if(!pkg||typeof pkg!=='object'||!Array.isArray(pkg.questions))continue;
    const microId=String(pkg.microtopic_id||mid||'').trim();
    const match=microId.match(/^(\d+)-(\d+)-(\d+)$/);
    if(!match)continue;
    const unit=Number(match[1]),topic=Number(match[2]),micro=Number(match[3]);
    pkg.questions.forEach((q,index)=>{
      if(!q||typeof q!=='object')return;
      const question=String(q.question||q.q||'').trim();
      const options=Array.isArray(q.options)?q.options.map(o=>String(o??'').trim()):[];
      if(!question||options.length<2)return;
      let answer=-1;
      if(typeof q.correct_answer==='string'){
        answer=options.indexOf(q.correct_answer);
        if(answer<0)answer=options.indexOf(q.correct_answer.trim());
      }
      if(answer<0&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<options.length)answer=q.answer;
      if(answer<0)return;
      const cleanTags=Array.isArray(q.source_tags)?q.source_tags.filter(t=>!/pyq/i.test(String(t))):[];
      const normalized={
        ...q,
        id:String(q.id||(microId+'-P'+(index+1))),
        question,
        options,
        answer,
        explanation:String(q.explanation||'').trim(),
        type:'MCQ',
        questionCategory:'mcq',
        kind:q.kind||'direct',
        unit,
        topic,
        micro,
        microtopic_id:microId,
        source_tags:cleanTags.length?cleanTags:['Practice MCQ']
      };
      delete normalized.session;
      out.push(normalized);
    });
  }
  return out;
}
function combineQuestionPools(questionsPool,practicePool){
  return [...normalizeQuestionPool(questionsPool),...normalizePracticePool(practicePool)];
}
async function loadAllQuestions(){
  const [qpool,ppool]=await Promise.all([loadPool('questions'),loadPool('practice').catch(()=>({}))]);
  return combineQuestionPools(qpool,ppool);
}
function questionCategory(q){
  const type=String(q?.questionCategory||q?.type||'').trim().toLowerCase();
  if(type==='pyq'||type.includes('previous year')||type.includes('previous-year'))return 'pyq';
  if(type==='mcq'||type==='practice'||type==='practice mcq')return 'mcq';
  return '';
}
function questionProvenanceLabel(q){
  return questionCategory(q)==='mcq'?'Practice MCQ':'PYQ';
}
function normalizePracticeMcqPool(pool){
  if(!pool||typeof pool!=='object'||Array.isArray(pool))return [];
  const out=[];
  for(const [mid,entry] of Object.entries(pool)){
    if(!entry||typeof entry!=='object')continue;
    const microId=String(entry.microtopic_id||mid||'').trim();
    const match=microId.match(/^(\d+)-(\d+)-(\d+)$/);
    if(!match)continue;
    const unit=Number(match[1]),topic=Number(match[2]),micro=Number(match[3]);
    const qs=Array.isArray(entry.questions)?entry.questions:[];
    qs.forEach((q,idx)=>{
      if(!q||typeof q!=='object')return;
      const options=Array.isArray(q.options)?q.options:(Array.isArray(q.o)?q.o:[]);
      if(options.length<2)return;
      let answer=Number.isInteger(q.answer)&&q.answer>=0&&q.answer<options.length?q.answer:-1;
      if(answer<0&&typeof q.correct_answer==='string'){
        const target=q.correct_answer.trim();
        answer=options.findIndex(o=>String(o)===q.correct_answer);
        if(answer<0)answer=options.findIndex(o=>String(o).trim()===target);
        if(answer<0)answer=options.findIndex(o=>String(o).trim().toLowerCase()===target.toLowerCase());
      }
      if(answer<0)return;
      out.push({
        ...q,
        id:q.id||`${microId}-MCQ-${idx+1}`,
        question:q.question||q.q||'',
        options,
        answer,
        explanation:q.explanation||'',
        unit,
        topic,
        micro,
        microtopic_id:microId,
        type:'Practice MCQ',
        questionCategory:'mcq',
        source_tags:Array.isArray(q.source_tags)&&q.source_tags.length?q.source_tags:['Practice MCQ']
      });
    });
  }
  return out;
}
async function loadMergedQuestions(){
  const [qpool,practicePool]=await Promise.all([
    loadPool('questions'),
    loadPool('practiceMcqs').catch(()=>({}))
  ]);
  const combined=[...normalizeQuestionPool(qpool),...normalizePracticeMcqPool(practicePool)];
  const seen=new Set();
  return combined.filter(q=>{
    const id=q?.id!=null?String(q.id):'';
    if(!id)return true;
    if(seen.has(id))return false;
    seen.add(id);
    return true;
  });
}
async function loadIndex(name){
  if(name!=='questions')throw new Error('Unknown content index: '+name);
  if(QUESTIONS_INDEX_CACHE)return QUESTIONS_INDEX_CACHE;
  try{
    const idx=await fetchJSON('content/questions/questions-index.json','Questions index');
    if(idx&&Array.isArray(idx.items)){
      QUESTIONS_INDEX_CACHE=idx;
      return idx;
    }
  }catch(err){
    if(!(err&&err.status===404))throw err;
  }
  const pool=await loadPool('questions');
  const questions=normalizeQuestionPool(pool);
  QUESTIONS_INDEX_CACHE={items:questions.filter(q=>q&&q.id!=null).map(q=>({id:q.id,unit:q.unit!=null&&q.unit!==''?String(q.unit):'unmapped',category:q.questionCategory}))};
  return QUESTIONS_INDEX_CACHE;
}
const syllabusItems=()=>units().flatMap(u=>(u.topics||[]).flatMap(t=>(t.microtopics||[]).map(m=>({u,t,m,k:key(u.id,t.id,m.id)}))));
const microtopicItems=(u,t)=>((t&&t.microtopics)||[]).map(ref=>microtopicItem(u,t,ref));
const MICROTOPIC_ITEM_CACHE=new WeakMap();
const microtopicItem=(u,t,m)=>{
  const entry=CONTENT_POOLS.microtopics?.[key(u.id,t.id,m.id)];
  if(!entry)return m;
  const pyqCount=m?.pyq_count??entry.pyq_count??0;
  const pyqBand=m?.pyq_frequency_band??entry.pyq_frequency_band??'none';
  const cached=MICROTOPIC_ITEM_CACHE.get(entry);
  if(cached&&cached.pyq_count===pyqCount&&cached.pyq_frequency_band===pyqBand)return cached;
  const merged={...entry,pyq_count:pyqCount,pyq_frequency_band:pyqBand};
  MICROTOPIC_ITEM_CACHE.set(entry,merged);
  return merged;
};
const YIELD_BAND_RANK=Object.freeze({A:0,B:1,C:2,D:3,none:4});
function yieldBand(item){
  const band=String(item?.pyq_frequency_band||'none');
  return Object.prototype.hasOwnProperty.call(YIELD_BAND_RANK,band)?band:'none';
}
function yieldCount(item){
  return Math.max(0,Number(item?.pyq_count)||0);
}
function yieldBadgeHTML(item,{compact=false}={}){
  const band=yieldBand(item),count=yieldCount(item);
  const pyqLabel=count===1?'1 PYQ':count+' PYQs';
  if(band==='none'||count===0){
    return '<span class="yield-badge yield-band-none">'+(compact?'0 PYQs':'0 PYQs')+'</span>';
  }
  return '<span class="yield-badge yield-band-'+band.toLowerCase()+'">BAND '+band+' · '+pyqLabel+'</span>';
}
function compareByYield(a,b){
  const ma=a?.m||a,mb=b?.m||b;
  const bandDiff=YIELD_BAND_RANK[yieldBand(ma)]-YIELD_BAND_RANK[yieldBand(mb)];
  if(bandDiff!==0)return bandDiff;
  const countDiff=yieldCount(mb)-yieldCount(ma);
  if(countDiff!==0)return countDiff;
  const ua=Number(a?.u?.id??a?.id??0),ub=Number(b?.u?.id??b?.id??0);
  if(ua!==ub)return ua-ub;
  const ta=Number(a?.t?.id??0),tb=Number(b?.t?.id??0);
  if(ta!==tb)return ta-tb;
  return Number(ma?.id??0)-Number(mb?.id??0);
}
function selectDaily3Session(allItems,served,dueList){
  const chosen=[];
  const addInterleaved=candidates=>{
    if(chosen.length>=3)return;
    const remaining=candidates.filter(x=>!chosen.some(y=>y.k===x.k));
    const picked=interleaveBy(remaining,x=>x.u.id,3-chosen.length);
    for(const item of picked)chosen.push(item);
  };
  addInterleaved(allItems.filter(x=>getP(x.k).status==='NEW'&&!served.includes(x.k)).sort(compareByYield));
  addInterleaved(allItems.filter(x=>getP(x.k).status==='NEW').sort(compareByYield));
  addInterleaved(allItems.filter(x=>!served.includes(x.k)).sort(compareByYield));
  addInterleaved(dueList||[]);
  addInterleaved(allItems.slice().sort(compareByYield));
  return chosen;
}
function todayKeyString(){
  const now=new Date();
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
function stableSeed(value){
  let hash=2166136261;
  for(let i=0;i<String(value).length;i++){hash^=String(value).charCodeAt(i);hash=Math.imul(hash,16777619)}
  return hash>>>0;
}
function seededShuffle(list,seed){
  const out=list.slice();let x=seed>>>0;
  const rand=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296};
  for(let i=out.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[out[i],out[j]]=[out[j],out[i]]}
  return out;
}
let EXAM_SCHEDULE_CACHE=null;
const ADAPTIVE_TARGETS=[3,5,8];
function defaultAdaptiveProfile(){
  return {version:1,dailyTarget:3,targetExamDate:'',diagnosticCompletedAt:null,diagnosticScores:{},unitFamiliarity:{},placementMode:null,updatedAt:null};
}
function getAdaptiveProfile(){
  const raw=state()._adaptiveProfile;
  const base=defaultAdaptiveProfile();
  if(!raw||typeof raw!=='object')return base;
  const target=ADAPTIVE_TARGETS.includes(Number(raw.dailyTarget))?Number(raw.dailyTarget):3;
  return {
    ...base,
    ...raw,
    dailyTarget:target,
    targetExamDate:typeof raw.targetExamDate==='string'?raw.targetExamDate:'',
    diagnosticScores:raw.diagnosticScores&&typeof raw.diagnosticScores==='object'?raw.diagnosticScores:{},
    unitFamiliarity:raw.unitFamiliarity&&typeof raw.unitFamiliarity==='object'?raw.unitFamiliarity:{}
  };
}
function saveAdaptiveProfile(patch){
  const s=state();
  const current=getAdaptiveProfile();
  const next={
    ...current,
    ...(patch||{}),
    version:1,
    updatedAt:new Date().toISOString()
  };
  if(!ADAPTIVE_TARGETS.includes(Number(next.dailyTarget)))next.dailyTarget=3;
  else next.dailyTarget=Number(next.dailyTarget);
  s._adaptiveProfile=next;
  save(s);
  return next;
}
function getDailyTarget(){
  return getAdaptiveProfile().dailyTarget;
}
function invalidateDailyQueue(){
  try{localStorage.removeItem('netPsychDaily3')}catch(e){}
}
function setDailyTarget(target){
  const valid=ADAPTIVE_TARGETS.includes(Number(target))?Number(target):3;
  const profile=saveAdaptiveProfile({dailyTarget:valid});
  buildAdaptiveDailyQueue(valid,true);
  return profile;
}
async function loadExamSchedule(){
  if(EXAM_SCHEDULE_CACHE)return EXAM_SCHEDULE_CACHE;
  try{
    const r=await fetch('./exam_schedule.json?v='+DATA_VERSION,{cache:'no-store'});
    if(r.ok){
      EXAM_SCHEDULE_CACHE=await r.json();
      return EXAM_SCHEDULE_CACHE;
    }
  }catch(e){}
  return null;
}
function getExamTargetInfo(profile=getAdaptiveProfile(),cfg=EXAM_SCHEDULE_CACHE){
  const now=new Date();
  const customDate=String(profile?.targetExamDate||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(customDate)){
    const customTarget=new Date(customDate+'T00:00:00+05:30');
    if(!Number.isNaN(customTarget.getTime())&&customTarget>now){
      const daysLeft=Math.max(1,Math.ceil((customTarget-now)/86400000));
      const dateText=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Kolkata'}).format(customTarget);
      return {label:'Custom Target Date',cycleLabel:'Custom Target',startDate:customDate,status:'custom',statusText:'Custom target',targetDate:customTarget,dateText,daysLeft,isCustom:true};
    }
  }
  const configured=cfg?.next_exam||{};
  let exam={...configured};
  let target=exam.start_date?new Date(exam.start_date+'T00:00:00+05:30'):null;
  if(!target||Number.isNaN(target.getTime())||target<=now){
    const future=now.getMonth()<6?new Date(now.getFullYear(),6,1):new Date(now.getFullYear(),11,1);
    if(future<=now)future.setFullYear(future.getFullYear()+1);
    const cycle=cycleForFallback(future);
    exam={label:'UGC NET '+cycle.label,start_date:future.getFullYear()+'-'+String(future.getMonth()+1).padStart(2,'0')+'-'+String(future.getDate()).padStart(2,'0'),status:'fallback'};
    target=future;
  }
  const cycleLabel=String(exam.label||'UGC NET cycle').replace(/^UGC NET\s*/i,'');
  const status=exam.status||(exam.tentative===true?'tentative':'confirmed');
  const statusText=status==='confirmed'?'Confirmed date':status==='tentative'?'Tentative date':'Reference date';
  const daysLeft=Math.max(1,Math.ceil(Math.max(0,target-now)/86400000));
  const dateText=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Kolkata'}).format(target);
  return {label:exam.label||('UGC NET '+cycleLabel),cycleLabel,startDate:exam.start_date||'',status,statusText,targetDate:target,dateText,daysLeft,isCustom:false};
}
function computeExamPace(examInfo=getExamTargetInfo(),summary=progressSummary(),profile=getAdaptiveProfile()){
  const total=summary.total||0;
  const mastered=summary.mastered||0;
  const unmastered=Math.max(0,total-mastered);
  const daysLeft=Math.max(1,Number(examInfo?.daysLeft)||1);
  const requiredPerDay=unmastered>0?Math.max(1,Math.ceil(unmastered/daysLeft)):0;
  const dailyTarget=ADAPTIVE_TARGETS.includes(Number(profile?.dailyTarget))?Number(profile.dailyTarget):3;
  const onTrack=unmastered===0||dailyTarget>=requiredPerDay;
  const statusLabel=unmastered===0?'All mastered':onTrack?('On track at '+dailyTarget+'/day'):('Behind at '+dailyTarget+'/day');
  return {total,mastered,unmastered,daysLeft,requiredPerDay,dailyTarget,onTrack,statusLabel};
}
function unitAnalytics(){
  const profile=getAdaptiveProfile(),now=Date.now(),list=units();
  const maxUnitSize=Math.max(1,...list.map(u=>countMicro(u)));
  return list.map(u=>{
    const items=(u.topics||[]).flatMap(t=>(t.microtopics||[]).map(ref=>{
      const k=key(u.id,t.id,ref.id);
      return {u,t,m:microtopicItem(u,t,ref),ref,k,p:getP(k)};
    }));
    const total=items.length;
    const available=items.filter(x=>hasLearningContent(x.m)).length;
    const started=items.filter(x=>isStartedProgress(x.p)).length;
    const learned=items.filter(x=>x.p.learnedAt||x.p.recallCompletedAt).length;
    const mastered=items.filter(x=>x.p.status==='MASTERED').length;
    const dueList=items.filter(x=>x.p.next&&Date.parse(x.p.next)<=now).sort((a,b)=>Date.parse(a.p.next)-Date.parse(b.p.next));
    const due=dueList.length;
    const overdueDaysMax=dueList.length?Math.max(0,...dueList.map(x=>(now-Date.parse(x.p.next))/86400000)):0;
    const mcqAll=items.flatMap(x=>Array.isArray(x.p.mcqHistory)?x.p.mcqHistory:[]);
    const diag=profile.diagnosticScores?.[String(u.id)]||null;
    const fam=profile.unitFamiliarity?.[String(u.id)]||null;
    const totalAnswers=mcqAll.length+(diag?Number(diag.total||1):0);
    const totalCorrect=mcqAll.filter(a=>a.correct===true).length+(diag?Number(diag.correct||0):0);
    const accuracy=totalAnswers>0?Math.round((totalCorrect/totalAnswers)*100):null;
    const errorRate=totalAnswers>0?1-(totalCorrect/totalAnswers):null;
    let weakness=null;
    if(diag&&typeof diag.score==='number')weakness=1-(Math.max(0,Math.min(100,diag.score))/100);
    if(fam){
      const famScore=fam==='weak'?1:fam==='moderate'?0.5:0.1;
      weakness=weakness===null?famScore:(weakness*0.6+famScore*0.4);
    }
    const unmastered=Math.max(0,total-mastered);
    const masteryPct=total?Math.round((mastered/total)*100):0;
    const coveragePct=total?Math.round((started/total)*100):0;
    const readinessPct=mastered>0?masteryPct:started>0?Math.min(65,Math.round((learned*0.8+started*0.4)/Math.max(1,total)*100)):weakness!==null?Math.round((1-weakness)*75):0;
    const errorComponent=(errorRate!==null?errorRate:0.35)*35;
    const weaknessComponent=(weakness!==null?weakness:0.45)*30;
    const dueComponent=Math.min(20,due*6+Math.min(8,overdueDaysMax*2));
    const sizeComponent=(unmastered/maxUnitSize)*15;
    const priorityScore=unmastered===0?-1:Number((errorComponent+weaknessComponent+dueComponent+sizeComponent).toFixed(2));
    const missedItems=items.filter(x=>{
      const hist=Array.isArray(x.p.mcqHistory)?x.p.mcqHistory:[];
      return hist.length>0&&hist[hist.length-1].correct===false&&x.p.status!=='MASTERED';
    });
    const inProgressItems=items.filter(x=>isStartedProgress(x.p)&&x.p.status!=='MASTERED');
    const newItems=items.filter(x=>x.p.status==='NEW');
    const recommendedItem=dueList[0]||missedItems[0]||inProgressItems[0]||newItems[0]||items[0]||null;
    let reason='High syllabus weight';
    if(due>0)reason=due+' due revision'+(due===1?'':'s');
    else if(errorRate!==null&&errorRate>=0.4)reason=Math.round(errorRate*100)+'% error rate';
    else if(weakness!==null&&weakness>=0.75)reason=diag?'Diagnostic focus area':'Marked weak';
    else if(accuracy!==null)reason=accuracy+'% unit accuracy';
    return {
      unit:u,id:u.id,title:u.title,total,available,started,learned,mastered,unmastered,due,overdueDaysMax,
      answers:totalAnswers,correct:totalCorrect,accuracy,errorRate,diagnostic:diag,familiarity:fam,weakness,
      masteryPct,coveragePct,readinessPct,priorityScore,recommendedItem,reason
    };
  });
}
function topRecommendedAction(){
  const ranked=unitAnalytics().slice().sort((a,b)=>b.priorityScore-a.priorityScore||a.id-b.id);
  const top=ranked[0]||null;
  if(!top)return {unit:null,item:null,unitHref:'learn.html',itemHref:'learn.html',reason:'Start learning'};
  const item=top.recommendedItem;
  const unitHref='unit.html?id='+encodeURIComponent(top.id);
  const itemHref=item?microtopicHref(item.u,item.t,item.m):unitHref;
  return {unit:top,item,unitHref,itemHref,reason:top.reason};
}
function buildAdaptiveDailyQueue(targetCount=getDailyTarget(),forceRebuild=false){
  const target=ADAPTIVE_TARGETS.includes(Number(targetCount))?Number(targetCount):3;
  const today=todayKeyString();
  const baseItems=all().length?all():syllabusItems();
  const itemByKey=new Map(baseItems.map(x=>[x.k,x]));
  let stored=null;
  try{stored=JSON.parse(localStorage.getItem('netPsychDaily3')||'null')}catch(e){}
  if(!forceRebuild&&stored?.date===today&&Number(stored.target)===target&&Array.isArray(stored.items)&&stored.items.length===target&&stored.items.every(k=>itemByKey.has(k))){
    return stored.items.map(k=>itemByKey.get(k));
  }
  const completedTodayKeys=(stored?.date===today&&Array.isArray(stored.items))
    ? stored.items.filter(k=>{if(!itemByKey.has(k))return false;const p=getP(k);return !!p.recallCompletedAt||p.status==='MASTERED'})
    : [];
  let rotation={served:[],cycle:0,lastDate:null};
  try{const saved=JSON.parse(localStorage.getItem('netPsychDailyLearning')||'null');if(saved&&Array.isArray(saved.served))rotation={served:saved.served,cycle:Number(saved.cycle)||0,lastDate:saved.lastDate||null}}catch(e){}
  const servedSet=new Set(rotation.served.filter(k=>itemByKey.has(k)));
  const analytics=unitAnalytics();
  const unitMap=new Map(analytics.map(a=>[Number(a.id),a]));
  const now=Date.now();
  const scored=baseItems.map(x=>{
    const p=getP(x.k);
    const ua=unitMap.get(Number(x.u.id));
    let score=ua?ua.priorityScore:20;
    const isDue=!!(p.next&&Date.parse(p.next)<=now);
    const hist=Array.isArray(p.mcqHistory)?p.mcqHistory:[];
    const recentlyMissed=hist.length>0&&hist[hist.length-1].correct===false;
    if(isDue)score+=25;
    if(recentlyMissed)score+=20;
    if(p.status==='NEW')score+=12;
    else if(p.status==='MASTERED')score-=50;
    else score+=8;
    if(!servedSet.has(x.k))score+=10;
    return {item:x,score,unitId:Number(x.u.id),isDue,recentlyMissed};
  }).sort((a,b)=>b.score-a.score||a.unitId-b.unitId||a.item.k.localeCompare(b.item.k));
  const chosen=[];
  const chosenKeys=new Set();
  const unitCounts=new Map();
  const maxPerUnit=Math.max(1,Math.ceil(target/2));
  for(const k of completedTodayKeys){
    if(chosen.length>=target)break;
    const item=itemByKey.get(k);
    if(item&&!chosenKeys.has(k)){
      chosen.push(item);
      chosenKeys.add(k);
      unitCounts.set(Number(item.u.id),(unitCounts.get(Number(item.u.id))||0)+1);
    }
  }
  for(const entry of scored){
    if(chosen.length>=target)break;
    if(chosenKeys.has(entry.item.k))continue;
    const count=unitCounts.get(entry.unitId)||0;
    if(count>=maxPerUnit)continue;
    chosen.push(entry.item);
    chosenKeys.add(entry.item.k);
    unitCounts.set(entry.unitId,count+1);
  }
  for(const entry of scored){
    if(chosen.length>=target)break;
    if(chosenKeys.has(entry.item.k))continue;
    chosen.push(entry.item);
    chosenKeys.add(entry.item.k);
  }
  const session=chosen.slice(0,target);
  if(session.length){
    const nextServed=[...servedSet,...session.map(x=>x.k)],completedCycle=nextServed.length>=baseItems.length;
    try{
      localStorage.setItem('netPsychDaily3',JSON.stringify({date:today,target,adaptive:true,items:session.map(x=>x.k)}));
      localStorage.setItem('netPsychDailyLearning',JSON.stringify({served:completedCycle?[]:nextServed,cycle:completedCycle?rotation.cycle+1:rotation.cycle,lastDate:today}));
    }catch(e){}
  }
  return session;
}
function selectAdaptiveDailyPracticeIds(allQuestions,today,seed){
  const list=Array.isArray(allQuestions)?allQuestions:[];
  if(list.length<=10)return list.map(q=>q.id);
  const analytics=unitAnalytics();
  const unitScoreMap=new Map(analytics.map(a=>[Number(a.id),Math.max(1,a.priorityScore+15)]));
  let x=(seed>>>0)||stableSeed(today);
  const rand=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return Math.max(1e-7,(x>>>0)/4294967296)};
  const weighted=list.map(q=>{
    let weight=unitScoreMap.get(Number(q.unit))||20;
    if(q.unit!=null&&q.topic!=null&&q.micro!=null){
      const p=getP(key(q.unit,q.topic,q.micro));
      const hist=Array.isArray(p.mcqHistory)?p.mcqHistory:[];
      if(hist.length&&hist[hist.length-1].correct===false)weight*=2.4;
      else if(p.status==='LEARNING'||p.status==='RETENTION')weight*=1.3;
      else if(p.status==='MASTERED')weight*=0.5;
    }
    const sortKey=Math.pow(rand(),1/Math.max(0.5,weight));
    return {id:q.id,sortKey};
  }).sort((a,b)=>b.sortKey-a.sortKey);
  return weighted.slice(0,10).map(item=>item.id);
}
function dailyPracticeSeed(today=todayKeyString()){
  const progress=state();
  const started=Object.keys(progress).filter(k=>!k.startsWith('_')&&progress[k]&&typeof progress[k]==='object'&&progress[k].status&&progress[k].status!=='NEW').length;
  const answers=Array.isArray(progress._practiceHistory)?progress._practiceHistory.length:0;
  const diagAt=progress._adaptiveProfile?.diagnosticCompletedAt||progress._adaptiveProfile?.placementMode||'';
  return stableSeed(today+'|'+started+'|'+answers+'|'+diagAt);
}
function prepareHomeDecision(){
  const today=todayKeyString();
  const session=buildAdaptiveDailyQueue(getDailyTarget(),false);
  const quickId=CONTENT_POOLS.homeLearning?.quick_learn?.id||'';
  const seed=dailyPracticeSeed(today);
  try{
    localStorage.setItem('netPsychHomeDecision',JSON.stringify({date:today,daily3:session.map(x=>x.k),practiceSeed:seed,quickLearnId:quickId}));
    const practice=JSON.parse(localStorage.getItem('netPsychDailyPractice')||'null');
    if(!(practice?.date===today&&Array.isArray(practice.ids)&&practice.ids.length===10)){
      localStorage.setItem('netPsychDailyPractice',JSON.stringify({date:today,seed}));
    }
  }catch(e){}
}
function updateHomeDecisionQuickLearn(quickId){
  if(!quickId)return;
  try{
    const decision=JSON.parse(localStorage.getItem('netPsychHomeDecision')||'null');
    if(decision&&typeof decision==='object'){
      localStorage.setItem('netPsychHomeDecision',JSON.stringify({...decision,quickLearnId:quickId}));
    }
  }catch(e){}
}
function progressivePrefetchAllowed(){
  const c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
  if(navigator.onLine===false)return false;
  if(navigator.saveData||c?.saveData)return false;
  const type=String(c?.effectiveType||'').toLowerCase();
  return !['slow-2g','2g'].includes(type);
}
let DAILY_PRACTICE_SCOPE=null;
function questionMicroKey(q){
  return q?.unit!=null&&q?.topic!=null&&q?.micro!=null?key(q.unit,q.topic,q.micro):'';
}
function resolveQuestionMicrotopic(q){
  if(q?.unit==null||q?.topic==null||q?.micro==null)return null;
  const u=units().find(x=>String(x.id)===String(q.unit));
  const t=u?.topics.find(x=>String(x.id)===String(q.topic));
  const m=t?.microtopics.find(x=>String(x.id)===String(q.micro));
  return u&&t&&m?{u,t,m,k:key(u.id,t.id,m.id)}:null;
}
function learningHrefForQuestion(q){
  const match=resolveQuestionMicrotopic(q);
  return match?microtopicHref(match.u,match.t,match.m):'learn.html';
}
function dueMicrotopicKeys(){
  const now=Date.now();
  const items=CONTENT_POOLS.microtopics?dueItems():syllabusItems().filter(x=>getP(x.k).next&&Date.parse(getP(x.k).next)<=now);
  return new Set(items.map(x=>x.k));
}
function dailyPracticeScopeContext(){
  const todayKeys=todayLearningKeys();
  const started=startedMicrotopics();
  const startedKeys=new Set(started.map(x=>x.k));
  const dueKeys=dueMicrotopicKeys();
  const tier2Keys=new Set([...startedKeys,...dueKeys]);
  const startedUnitIds=new Set();
  started.forEach(x=>startedUnitIds.add(String(x.u.id)));
  dueKeys.forEach(k=>{const u=String(k).split('-')[0];if(u)startedUnitIds.add(u)});
  todayKeys.forEach(k=>{const u=String(k).split('-')[0];if(u)startedUnitIds.add(u)});
  const scopeSignature=[
    Array.from(todayKeys).sort().join(','),
    Array.from(startedKeys).sort().join(','),
    Array.from(dueKeys).sort().join(',')
  ].join('|');
  return {todayKeys,startedKeys,dueKeys,tier2Keys,startedUnitIds,scopeSignature};
}
function selectDailyPracticeSet(allQuestions,seed,limit=10){
  const target=Math.min(limit,allQuestions.length);
  const ctx=dailyPracticeScopeContext();
  let seenList=[];try{seenList=JSON.parse(localStorage.getItem('netPsychPracticeSeen')||'[]')}catch(e){}
  const seen=new Set(Array.isArray(seenList)?seenList.map(String):[]);
  const chosen=[];
  const chosenIds=new Set();
  const idOf=q=>String(q?.id??'');
  const takeFrom=(candidates,tierSeed,balanced=false)=>{
    if(chosen.length>=target||!candidates.length)return 0;
    const remaining=candidates.filter(q=>{const id=idOf(q);return id&&!chosenIds.has(id)});
    if(!remaining.length)return 0;
    const unseen=seededShuffle(remaining.filter(q=>!seen.has(idOf(q))),tierSeed);
    const prevSeen=seededShuffle(remaining.filter(q=>seen.has(idOf(q))),tierSeed+7);
    const ordered=balanced
      ? [...interleaveBy(unseen,q=>String(q.unit??'unmapped'),target-chosen.length),...interleaveBy(prevSeen,q=>String(q.unit??'unmapped'),target-chosen.length)]
      : [...unseen,...prevSeen];
    let added=0;
    for(const q of ordered){
      const id=idOf(q);
      if(!id||chosenIds.has(id))continue;
      chosenIds.add(id);
      chosen.push(q);
      added++;
      if(chosen.length>=target)break;
    }
    return added;
  };
  const tier1Pool=allQuestions.filter(q=>ctx.todayKeys.has(questionMicroKey(q))&&Boolean(resolveQuestionMicrotopic(q)));
  const tier2Pool=allQuestions.filter(q=>ctx.tier2Keys.has(questionMicroKey(q))&&Boolean(resolveQuestionMicrotopic(q)));
  const tier3Pool=allQuestions.filter(q=>q?.unit!=null&&ctx.startedUnitIds.has(String(q.unit))&&Boolean(resolveQuestionMicrotopic(q)));
  const tier1Count=takeFrom(tier1Pool,seed+11,false);
  const tier2Count=takeFrom(tier2Pool,seed+23,false);
  const tier3Count=takeFrom(tier3Pool,seed+37,false);
  const unseenAll=allQuestions.filter(q=>!seen.has(idOf(q)));
  takeFrom(unseenAll,seed+53,true);
  takeFrom(allQuestions,seed+71,true);
  const focusedCount=tier1Count+tier2Count+tier3Count;
  const unitIds=Array.from(new Set(chosen.slice(0,focusedCount).map(q=>q?.unit).filter(u=>u!=null))).sort((a,b)=>Number(a)-Number(b));
  return {
    questions:chosen,
    scope:{
      focusedCount,
      tier1Count,
      tier2Count,
      tier3Count,
      backfillCount:Math.max(0,chosen.length-focusedCount),
      unitIds,
      hasDaily3:ctx.todayKeys.size>0&&tier1Count>0,
      hasStudiedScope:ctx.todayKeys.size>0||ctx.startedKeys.size>0||ctx.dueKeys.size>0,
      total:chosen.length
    },
    scopeSignature:ctx.scopeSignature
  };
}
function summarizeCachedScope(questions,ctx){
  let tier1Count=0,tier2Count=0,tier3Count=0;
  const unitSet=new Set();
  for(const q of questions){
    const mk=questionMicroKey(q),mapped=Boolean(resolveQuestionMicrotopic(q));
    if(mapped&&ctx.todayKeys.has(mk)){tier1Count++;unitSet.add(q.unit);}
    else if(mapped&&ctx.tier2Keys.has(mk)){tier2Count++;unitSet.add(q.unit);}
    else if(mapped&&q?.unit!=null&&ctx.startedUnitIds.has(String(q.unit))){tier3Count++;unitSet.add(q.unit);}
  }
  const focusedCount=tier1Count+tier2Count+tier3Count;
  return {
    focusedCount,
    tier1Count,
    tier2Count,
    tier3Count,
    backfillCount:Math.max(0,questions.length-focusedCount),
    unitIds:Array.from(unitSet).filter(u=>u!=null).sort((a,b)=>Number(a)-Number(b)),
    hasDaily3:ctx.todayKeys.size>0&&tier1Count>0,
    hasStudiedScope:ctx.todayKeys.size>0||ctx.startedKeys.size>0||ctx.dueKeys.size>0,
    total:questions.length
  };
}
function resolveDailyPracticeData(allQuestions,today=todayKeyString()){
  const target=Math.min(10,allQuestions.length);
  const ctx=dailyPracticeScopeContext();
  const byId=new Map(allQuestions.map(q=>[String(q.id),q]));
  const alreadyStarted=(()=>{try{return localStorage.getItem('netPsychDailyPracticeStarted')===today}catch{return false}})();
  let stored=null;try{stored=JSON.parse(localStorage.getItem('netPsychDailyPractice')||'null')}catch(e){}
  const cachedQuestions=stored?.date===today&&Array.isArray(stored.ids)?stored.ids.map(id=>byId.get(String(id))).filter(Boolean):[];
  const scopeUnchanged=stored?.scopeSignature===ctx.scopeSignature;
  if(cachedQuestions.length===target&&(alreadyStarted||scopeUnchanged)){
    const scope=stored?.scope&&typeof stored.scope.focusedCount==='number'?stored.scope:summarizeCachedScope(cachedQuestions,ctx);
    DAILY_PRACTICE_SCOPE=scope;
    return {questions:cachedQuestions,scope};
  }
  const seed=dailyPracticeSeed(today);
  const selected=selectDailyPracticeSet(allQuestions,seed,target);
  DAILY_PRACTICE_SCOPE=selected.scope;
  try{
    localStorage.setItem('netPsychDailyPractice',JSON.stringify({
      date:today,
      seed,
      ids:selected.questions.map(q=>q.id),
      scopeSignature:selected.scopeSignature,
      scope:selected.scope
    }));
  }catch(e){}
  return {questions:selected.questions,scope:selected.scope};
}
function questionIdOf(q){
  return String(q?.id??q?.question??'').trim();
}
function mappedSyllabusRef(q){
  if(q?.unit==null||q?.topic==null||q?.micro==null)return null;
  const u=units().find(x=>String(x.id)===String(q.unit));
  const t=u?.topics?.find(x=>String(x.id)===String(q.topic));
  const m=t?.microtopics?.find(x=>String(x.id)===String(q.micro));
  if(!u||!t||!m)return null;
  return {u,t,m,k:key(u.id,t.id,m.id)};
}
function collectPracticeSignals(extraSeenIds=null){
  const progress=state();
  const history=Array.isArray(progress._practiceHistory)?progress._practiceHistory:[];
  const questionStats=new Map();
  const conceptStats=new Map();
  const addConceptStat=(k,correct)=>{
    if(!k)return;
    const cur=conceptStats.get(k)||{correct:0,total:0};
    cur.total+=1;
    if(correct)cur.correct+=1;
    conceptStats.set(k,cur);
  };
  const seenPracticeSigs=new Map();
  const addSig=sig=>seenPracticeSigs.set(sig,(seenPracticeSigs.get(sig)||0)+1);
  const takeSig=sig=>{const n=seenPracticeSigs.get(sig)||0;if(n>0){seenPracticeSigs.set(sig,n-1);return true}return false};
  for(const item of history){
    if(!item||typeof item!=='object')continue;
    const correct=Boolean(item.correct);
    const qid=item.questionId!=null?String(item.questionId).trim():'';
    if(qid){
      const cur=questionStats.get(qid)||{seen:true,lastCorrect:correct,missCount:0,attempts:0,lastAt:item.at||''};
      cur.seen=true;
      cur.lastCorrect=correct;
      cur.attempts+=1;
      if(!correct)cur.missCount+=1;
      if(item.at)cur.lastAt=item.at;
      questionStats.set(qid,cur);
      if(item.at)addSig(`id|${item.source||''}|${item.at}|${qid}|${correct}`);
    }
    if(item.at)addSig(`at|${item.at}|${correct}`);
    const k=item.key||(item.unit!=null&&item.topic!=null&&item.micro!=null?key(item.unit,item.topic,item.micro):'');
    if(k)addConceptStat(k,correct);
  }
  const now=Date.now();
  const dueKeys=new Set();
  const startedKeys=new Set();
  for(const item of syllabusItems()){
    const p=getP(item.k);
    if(isStartedProgress(p))startedKeys.add(item.k);
    if(p.next&&Number.isFinite(Date.parse(p.next))&&Date.parse(p.next)<=now)dueKeys.add(item.k);
    for(const entry of (Array.isArray(p.mcqHistory)?p.mcqHistory:[])){
      if(!entry||typeof entry!=='object')continue;
      const correct=Boolean(entry.correct);
      if(entry.questionId!=null&&entry.at&&takeSig(`id|${entry.source||''}|${entry.at}|${String(entry.questionId).trim()}|${correct}`)){
        takeSig(`at|${entry.at}|${correct}`);
        continue;
      }
      if((entry.source==='practice'||entry.source==='daily')&&entry.at&&takeSig(`at|${entry.at}|${correct}`)){
        continue;
      }
      addConceptStat(item.k,correct);
    }
  }
  const weakKeys=new Set();
  for(const [k,stat] of conceptStats.entries()){
    if(stat.total>0&&(stat.correct/stat.total)<0.7)weakKeys.add(k);
  }
  const seenIds=new Set(questionStats.keys());
  if(extraSeenIds){
    for(const id of extraSeenIds){if(id)seenIds.add(String(id));}
  }
  return {questionStats,conceptStats,dueKeys,weakKeys,startedKeys,seenIds};
}
function orderTierCandidates(list,{seed=null,groupingKey='random',tierOffset=0}={}){
  if(!list.length)return [];
  const shuffled=seed!=null
    ? seededShuffle(list,stableSeed(String(seed)+'|tier|'+String(tierOffset)))
    : list.slice().sort(()=>Math.random()-0.5);
  if(groupingKey==='unit')return interleaveBy(shuffled,q=>q?.unit!=null?String(q.unit):'unmapped',shuffled.length);
  if(groupingKey==='topic')return interleaveBy(shuffled,q=>q?.topic!=null?`${q.unit??''}:${q.topic}`:'unmapped',shuffled.length);
  return shuffled;
}
function selectWeightedQuestions(candidates,{limit=10,focus='adaptive',seed=null,groupingKey='unit',seenIds=null}={}){
  const pool=Array.isArray(candidates)?candidates.filter(Boolean):[];
  const target=Math.min(limit,pool.length);
  if(target<=0)return [];
  const signals=collectPracticeSignals(seenIds);
  if(focus==='random'){
    const fresh=pool.filter(q=>{const id=questionIdOf(q);return id&&!signals.seenIds.has(id)});
    const sourcePool=fresh.length>=target?fresh:pool;
    return orderTierCandidates(sourcePool,{seed,groupingKey,tierOffset:99}).slice(0,target);
  }
  const tier1UnresolvedMissed=[];
  const tier1bResolvedMissed=[];
  const tier2DueOrWeakUnseen=[];
  const tier2bDueOrWeakSeen=[];
  const tier3StartedUnseen=[];
  const tier4GeneralUnseen=[];
  const tier4bGeneralSeen=[];
  for(const q of pool){
    const qid=questionIdOf(q);
    const qStat=qid?signals.questionStats.get(qid):null;
    const isSeen=Boolean(qid&&signals.seenIds.has(qid));
    const k=q?.unit!=null&&q?.topic!=null&&q?.micro!=null?key(q.unit,q.topic,q.micro):'';
    const isDueOrWeak=Boolean(k&&(signals.dueKeys.has(k)||signals.weakKeys.has(k)));
    const isStarted=Boolean(k&&signals.startedKeys.has(k));
    if(qStat&&qStat.lastCorrect===false){
      tier1UnresolvedMissed.push(q);
    }else if(focus==='missed'&&qStat&&qStat.missCount>0){
      tier1bResolvedMissed.push(q);
    }else if(isDueOrWeak){
      if(!isSeen)tier2DueOrWeakUnseen.push(q);
      else tier2bDueOrWeakSeen.push(q);
    }else if(isStarted&&!isSeen){
      tier3StartedUnseen.push(q);
    }else if(!isSeen){
      tier4GeneralUnseen.push(q);
    }else{
      tier4bGeneralSeen.push(q);
    }
  }
  const tierOrder=focus==='missed'
    ? [tier1UnresolvedMissed,tier1bResolvedMissed,tier2DueOrWeakUnseen,tier2bDueOrWeakSeen,tier3StartedUnseen,tier4GeneralUnseen,tier4bGeneralSeen]
    : focus==='weak'
      ? [tier2DueOrWeakUnseen,tier2bDueOrWeakSeen,tier1UnresolvedMissed,tier3StartedUnseen,tier4GeneralUnseen,tier4bGeneralSeen]
      : [tier1UnresolvedMissed,tier2DueOrWeakUnseen,tier2bDueOrWeakSeen,tier3StartedUnseen,tier4GeneralUnseen,tier4bGeneralSeen];
  const chosen=[];
  const chosenIds=new Set();
  tierOrder.forEach((tier,idx)=>{
    if(chosen.length>=target||!tier.length)return;
    const ordered=orderTierCandidates(tier,{seed,groupingKey,tierOffset:idx});
    for(const q of ordered){
      const id=questionIdOf(q);
      if(id&&chosenIds.has(id))continue;
      if(id)chosenIds.add(id);
      chosen.push(q);
      if(chosen.length>=target)break;
    }
  });
  return chosen;
}
async function prepareDailyPracticeQuestions(){
  const idx=await loadIndex('questions');
  const items=Array.isArray(idx?.items)?idx.items:[];
  const itemUnitById=new Map(items.map(x=>[String(x.id),x.unit!=null&&x.unit!==''?String(x.unit):'unmapped']));
  const today=todayKeyString();
  const currentSeed=dailyPracticeSeed(today);
  let stored=null;try{stored=JSON.parse(localStorage.getItem('netPsychDailyPractice')||'null')}catch(e){}
  const validStored=stored?.date===today&&Number(stored?.seed)===currentSeed&&Array.isArray(stored.ids)&&stored.ids.length===10&&stored.ids.every(id=>itemUnitById.has(String(id)));
  let selected=[];
  if(validStored){
    const neededUnits=[...new Set(stored.ids.map(id=>itemUnitById.get(String(id))||'unmapped'))];
    const loaded=neededUnits.length?await loadQuestionsForUnits(neededUnits):normalizeQuestionPool(await loadPool('questions'));
    const byId=new Map(loaded.map(q=>[String(q.id),q]));
    selected=stored.ids.map(id=>byId.get(String(id))).filter(Boolean);
  }else{
    const signals=collectPracticeSignals();
    const priorityUnits=[];
    const addUnit=u=>{const v=String(u||'').trim();if(v&&!priorityUnits.includes(v))priorityUnits.push(v);};
    for(const [qid,stat] of signals.questionStats.entries()){
      if(stat&&stat.lastCorrect===false&&itemUnitById.has(qid))addUnit(itemUnitById.get(qid));
    }
    for(const k of [...signals.dueKeys,...signals.weakKeys,...signals.startedKeys]){
      addUnit(String(k).split('-')[0]);
    }
    const availableUnits=[...new Set(items.map(x=>x.unit!=null&&x.unit!==''?String(x.unit):'unmapped'))];
    const primaryUnits=availableUnits.filter(u=>u!=='unmapped');
    const seededUnits=seededShuffle(primaryUnits.length?primaryUnits:availableUnits,stableSeed(String(currentSeed)+'|daily-units'));
    const orderedUnits=[...new Set([...priorityUnits,...seededUnits,...availableUnits])];
    const initialCount=Math.min(orderedUnits.length,Math.max(3,Math.min(5,priorityUnits.length)));
    let loadedUnits=orderedUnits.slice(0,initialCount);
    let candidates=loadedUnits.length?await loadQuestionsForUnits(loadedUnits):normalizeQuestionPool(await loadPool('questions'));
    selected=selectWeightedQuestions(candidates,{limit:10,focus:'adaptive',seed:currentSeed,groupingKey:'unit'});
    let cursor=initialCount;
    while(selected.length<10&&cursor<orderedUnits.length){
      const extraUnits=orderedUnits.slice(cursor,cursor+2);
      cursor+=extraUnits.length;
      const more=await loadQuestionsForUnits(extraUnits);
      candidates=mergeNormalizedQuestions([candidates,more]);
      selected=selectWeightedQuestions(candidates,{limit:10,focus:'adaptive',seed:currentSeed,groupingKey:'unit'});
    }
    try{localStorage.setItem('netPsychDailyPractice',JSON.stringify({date:today,seed:currentSeed,ids:selected.map(q=>q.id)}))}catch(e){}
  }
  PRACTICE_QUESTIONS=selected;
}
const PRACTICE_CHECKPOINT_KEY='netPsychActivePracticeSession';
const PRACTICE_CHECKPOINT_TTL_MS=24*60*60*1000;
const ACTIVE_RECALL_DRAFT_PREFIX='netPsychActiveRecallDraft:';
let BEFORE_UNLOAD_HANDLER=null;
function setBeforeUnloadGuard(active){
  if(active){
    if(!BEFORE_UNLOAD_HANDLER){
      BEFORE_UNLOAD_HANDLER=event=>{event.preventDefault();event.returnValue='';return '';};
      window.addEventListener('beforeunload',BEFORE_UNLOAD_HANDLER);
    }
  }else if(BEFORE_UNLOAD_HANDLER){
    window.removeEventListener('beforeunload',BEFORE_UNLOAD_HANDLER);
    BEFORE_UNLOAD_HANDLER=null;
  }
}
function readPracticeCheckpoint(){
  try{
    const raw=localStorage.getItem(PRACTICE_CHECKPOINT_KEY);
    if(!raw)return null;
    const data=JSON.parse(raw);
    const updatedAt=Number(data?.updatedAt||0);
    if(!data||data.version!==1||!Array.isArray(data.questionIds)||!data.questionIds.length||!data.setup||!updatedAt||Date.now()-updatedAt>PRACTICE_CHECKPOINT_TTL_MS){
      localStorage.removeItem(PRACTICE_CHECKPOINT_KEY);
      return null;
    }
    return data;
  }catch(e){return null}
}
function writePracticeCheckpoint(payload){
  try{
    localStorage.setItem(PRACTICE_CHECKPOINT_KEY,JSON.stringify({...payload,version:1,updatedAt:Date.now()}));
    return true;
  }catch(e){return false}
}
function clearPracticeCheckpoint(){
  try{localStorage.removeItem(PRACTICE_CHECKPOINT_KEY)}catch(e){}
}
function formatPracticeScopeLabel(setup){
  if(!setup)return '';
  const items=Array.isArray(setup.units)?setup.units:[];
  const hasAll=items.some(u=>u.scope==='all');
  const unitItems=items.filter(u=>u.scope==='unit');
  const partItems=items.filter(u=>u.scope==='part');
  const parts=[];
  if(hasAll||(!unitItems.length&&!partItems.length)){
    parts.push('All Units');
  }else if(partItems.length===1&&unitItems.length===0){
    const p=partItems[0];
    if(p.unit)parts.push('Unit '+p.unit);
    parts.push('Part '+p.value);
  }else if(unitItems.length===1&&partItems.length===0){
    parts.push('Unit '+unitItems[0].value);
  }else{
    const labels=[...unitItems.map(u=>'Unit '+u.value),...partItems.map(p=>'Part '+p.value)];
    parts.push(labels.length<=2?labels.join(', '):labels.length+' selections');
  }
  const types=String(setup.type||'').split(',').filter(Boolean);
  if(types.length===2)parts.push('MCQs & PYQs');
  else if(types[0]==='mcq')parts.push('MCQs');
  else if(types[0]==='pyq')parts.push('PYQs');
  if(setup.mode==='timed')parts.push('Timed');
  else if(setup.mode==='self-paced')parts.push('Self-Paced');
  return parts.join(' · ');
}
async function preparePracticeSessionQuestions(){
  const checkpoint=readPracticeCheckpoint();
  if(checkpoint&&Array.isArray(checkpoint.questionIds)&&checkpoint.questionIds.length){
    const idx=await loadIndex('questions');
    const items=Array.isArray(idx?.items)?idx.items:[];
    const itemUnitById=new Map(items.map(x=>[String(x.id),x.unit!=null&&x.unit!==''?String(x.unit):'unmapped']));
    const neededUnits=[...new Set(checkpoint.questionIds.map(id=>itemUnitById.get(String(id))||'unmapped'))];
    PRACTICE_QUESTIONS=neededUnits.length?await loadQuestionsForUnits(neededUnits):normalizeQuestionPool(await loadPool('questions'));
    return;
  }
  const microParams=practiceSessionMicroParams();
  if(microParams){
    PRACTICE_QUESTIONS=await loadQuestionsForUnits([String(microParams.unit)]);
    return;
  }
  const saved=(()=>{try{return JSON.parse(sessionStorage.getItem('netPsychPracticeSetup')||'null')}catch(e){return null}})();
  if(!saved)return;
  const unitEntries=Array.isArray(saved.units)?saved.units:[];
  const wantsAll=!unitEntries.length||unitEntries.some(u=>u.scope==='all');
  const allUnitIds=(D?.units?.length?D.units.map(u=>String(u.id)):['1','2','3','4','5','6','7','8','9','10']).concat(['unmapped']);
  const unitIds=wantsAll?allUnitIds:[...new Set(unitEntries.map(u=>String(u.scope==='unit'?u.value:u.unit||'')).filter(Boolean))];
  PRACTICE_QUESTIONS=await loadQuestionsForUnits(unitIds);
}
function routeTopicKey(){
  const u=Q.get('unit')??document.body?.dataset?.unit??'';
  const t=Q.get('topic')??document.body?.dataset?.topic??'';
  return /^\d+$/.test(String(u))&&/^\d+$/.test(String(t))?`${Number(u)}-${Number(t)}`:null;
}
function routeMicroKey(){
  const u=Q.get('unit')??document.body?.dataset?.unit??'';
  const t=Q.get('topic')??document.body?.dataset?.topic??'';
  const rawM=Q.get('micro')??document.body?.dataset?.micro??'';
  if(!/^\d+$/.test(String(u))||!/^\d+$/.test(String(t))||!rawM)return null;
  const prefix=`${Number(u)}-${Number(t)}-`;
  const mStr=String(rawM).trim();
  const tail=mStr.startsWith(prefix)?mStr.slice(prefix.length):mStr;
  return /^\d+$/.test(tail)?`${Number(u)}-${Number(t)}-${Number(tail)}`:null;
}
function progressivePrefetch(paths){
  if(!Array.isArray(paths)||!paths.length||!progressivePrefetchAllowed())return;
  const loadedPaths=new Set(Object.entries(CONTENT_POOL_PATHS).filter(([name])=>FULL_POOLS_LOADED.has(name)).map(([,path])=>path));
  const pending=[...new Set(paths)].filter(path=>!(path==='data/syllabus-index.json'&&D)&&!(path==='content/availability.json'&&AVAILABLE_KEYS)&&!loadedPaths.has(path));
  if(!pending.length)return;
  const urls=pending.map(path=>new URL(urlFor(path)+'?v='+DATA_VERSION,document.baseURI).href);
  const run=async()=>{
    try{
      if('serviceWorker' in navigator){
        const reg=await navigator.serviceWorker.ready;
        if(reg?.active){reg.active.postMessage({type:'NETPSY_PREFETCH',urls});return;}
      }
    }catch(e){}
    for(const url of urls){
      try{await fetch(url,{cache:'default',priority:'low'});}catch(e){}
    }
  };
  const idle=window.requestIdleCallback||((cb)=>setTimeout(cb,1200));
  idle(()=>run());
}
function scheduleProgressivePrefetch(page){
  const k=routeMicroKey();
  const firstDailyKey=page==='daily3'?firstIncompleteDailyItem()?.k:null;
  const firstDueKey=page==='revision'?dueItems()[0]?.k:null;
  const next={
    home:['data/syllabus-index.json','content/availability.json'],
    daily3:firstDailyKey?['content/microtopics/items/'+firstDailyKey+'.json']:[],
    'active-recall':k?['content/microtopics/items/'+k+'.json']:[],
    revision:firstDueKey?['content/active-recall/items/'+firstDueKey+'.json']:[],
    microtopic:k?['content/active-recall/items/'+k+'.json']:[],
    'deep-dive':k?['content/active-recall/items/'+k+'.json']:[]
  };
  progressivePrefetch(next[page]||[]);
}
const loadStudyData=async()=>{
  const page=document.body?.dataset?.page||'';
  const overviewPages=new Set(['learn','learner','daily3','unit','revision','progress']);
  const syllabusPromise=fetchJSON('data/syllabus-index.json','Syllabus index');
  const tasks=[syllabusPromise];
  if(overviewPages.has(page))tasks.push(loadAvailability());
  if(page==='topic'){
    const topicKey=routeTopicKey();
    if(topicKey)tasks.push(loadTopicShard(topicKey));
    tasks.push(loadQuestionCounts());
  }
  if(page==='microtopic'){
    const k=routeMicroKey();
    tasks.push(loadAvailability(),loadQuestionCounts());
    if(k)tasks.push(loadMicrotopicShard(k));
  }
  if(page==='deep-dive'){
    const k=routeMicroKey();
    if(k)tasks.push(loadDeepDiveShard(k));
  }
  if(page==='active-recall'){
    const k=routeMicroKey();
    tasks.push(loadAvailability());
    if(k)tasks.push(loadActiveRecallShard(k));
    if(Q.get('from')==='revision')tasks.push(loadPool('revisionGuidance').catch(()=>null));
  }
  if(page==='home')tasks.push(loadPool('homeLearning'));
  if(page==='practice'){
    if(Q.get('previewQuestion'))tasks.push(loadPool('questions'));
    else tasks.push(loadIndex('questions'));
  }
  if(page==='practice-session'&&Q.get('previewQuestion')){
    tasks.push(loadPool('questions'));
  }
  await Promise.all(tasks);
  D=await syllabusPromise;
  invalidateAllCache();
  if(!D||!Array.isArray(D.units))throw new Error('Syllabus index has an invalid structure');
  if(page==='practice'&&Q.get('previewQuestion')){
    PRACTICE_QUESTIONS=normalizeQuestionPool(CONTENT_POOLS.questions);
  }
  if(['home','start','learner','daily3','progress'].includes(page)){
    await loadExamSchedule().catch(()=>null);
  }
  if(page==='daily-practice')await prepareDailyPracticeQuestions();
  if(page==='practice-session'){
    if(Q.get('previewQuestion')){
      PRACTICE_QUESTIONS=normalizeQuestionPool(CONTENT_POOLS.questions);
    }else await preparePracticeSessionQuestions();
  }
  if(page==='home'||page==='start')prepareHomeDecision();
  safeRender();
  if(page==='home'){
    loadPool('quickLearn').then(()=>{renderQuickLearn();}).catch(()=>{});
  }
  scheduleProgressivePrefetch(page);
  return true;
};
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
function invalidateStateCache(){STATE_CACHE=null}
const state=()=>{if(STATE_CACHE)return STATE_CACHE;try{STATE_CACHE=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{STATE_CACHE={}}return STATE_CACHE};
const save=s=>{STATE_CACHE=s;localStorage.setItem(KEY,JSON.stringify(s));};
const key=(u,t,m)=>`${u}-${t}-${m}`;
const getP=k=>state()[k]||{status:'NEW',stage:0,lastCompletedStage:-1};
const setP=(k,patch)=>{const s=state();s[k]={...getP(k),...patch};save(s);return s[k]};
const feedbackKey=(type,id)=>'netPsychContentFeedback:'+type+':'+String(id)+':'+String(DATA_VERSION);
const feedbackState=(type,id)=>{try{return localStorage.getItem(feedbackKey(type,id))||''}catch{return ''}};
const submitLearnerFeedback=async(type,id,category,note='')=>{
  const cleanNote=String(note||'').trim();
  const cleanCategory=String(category||'other').trim()||'other';
  if(feedbackState(type,id))return {ok:false,duplicate:true,message:'You have already reported an issue for this item.'};
  if(cleanNote.length<5)return {ok:false,message:'Please add at least 5 characters describing the issue.'};
  const payload={content_id:String(id),content_type:type,category:cleanCategory,note:cleanNote.slice(0,1000),content_version:String(DATA_VERSION)};
  let delivered=false,lastError='';
  if(window.NETPSY_AUTH?.submitContentFeedback){
    try{await window.NETPSY_AUTH.submitContentFeedback(payload);delivered=true;}catch(e){lastError=String(e?.message||e||'');}
  }
  const endpoint=String(window.NETPSY_FEEDBACK_ENDPOINT||'').trim();
  if(!delivered&&endpoint){
    try{
      const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({...payload,at:new Date().toISOString()}),keepalive:true});
      if(r.ok)delivered=true;
    }catch(e){lastError=String(e?.message||e||'');}
  }
  if(!delivered)return {ok:false,message:lastError||'Could not submit your report right now. Please try again later.'};
  try{localStorage.setItem(feedbackKey(type,id),JSON.stringify({category:cleanCategory,at:new Date().toISOString()}))}catch(e){}
  return {ok:true,message:'Thank you. Your error report has been queued for editorial review.'};
};
function learnerFeedbackHTML(type,id,compact=false){
  if(!id)return '';
  const already=Boolean(feedbackState(type,id));
  if(already)return '<div class="learner-feedback-done'+(compact?' is-compact':'')+'" role="status">Error report submitted for review — thank you.</div>';
  return '<details class="learner-feedback-box'+(compact?' is-compact':'')+'"><summary>Report an error</summary>'+
    '<form class="learner-feedback-form" data-feedback-type="'+esc(type)+'" data-feedback-id="'+esc(id)+'">'+
    '<label class="learner-feedback-field"><span>Issue category</span><select name="category">'+
      '<option value="factual_error">Factual error</option>'+
      '<option value="wrong_answer">Wrong answer / distractor</option>'+
      '<option value="typo_formatting">Typo or formatting</option>'+
      '<option value="unclear_explanation">Unclear explanation</option>'+
      '<option value="other">Other</option>'+
    '</select></label>'+
    '<label class="learner-feedback-field"><span>Short note (no personal info)</span><textarea name="note" rows="3" maxlength="1000" required placeholder="Briefly describe what looks wrong…"></textarea></label>'+
    '<div class="learner-feedback-actions"><button class="btn" type="submit">SUBMIT REPORT</button></div>'+
    '<div class="learner-feedback-status" aria-live="polite"></div>'+
    '</form></details>';
}
function wireFeedbackForms(container){
  if(!container)return;
  container.querySelectorAll('.learner-feedback-form').forEach(form=>{
    if(form.dataset.wired==='1')return;
    form.dataset.wired='1';
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const btn=form.querySelector('button[type="submit"]'),status=form.querySelector('.learner-feedback-status');
      const category=form.querySelector('[name="category"]')?.value||'other';
      const note=form.querySelector('[name="note"]')?.value||'';
      if(btn){btn.disabled=true;btn.textContent='SUBMITTING…';}
      if(status)status.textContent='';
      const res=await submitLearnerFeedback(form.dataset.feedbackType,form.dataset.feedbackId,category,note);
      if(res.ok){
        const box=form.closest('.learner-feedback-box');
        if(box)box.outerHTML='<div class="learner-feedback-done" role="status">'+esc(res.message)+'</div>';
      }else{
        if(status)status.textContent=res.message||'Could not submit report.';
        if(btn){btn.disabled=false;btn.textContent='SUBMIT REPORT';}
      }
    });
  });
}
const units=()=>D?.units||[];
const placeholderPattern=/(?:source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material)/i;
const LEARNING_CONTENT_CACHE=new WeakMap();
const computeHasLearningContent=m=>{
  if(m?.has_learning_content===true)return true;
  if(m?.has_learning_content===false)return false;
  const values=[m.expert_explanation,m.detailed_explanation,m.deep_learning,m.deep,m.content_notes,m.study_notes,m.application_question,m.recall_cue,m.memory_hook,m.exam_takeaway];
  const text=values.map(v=>{
    if(Array.isArray(v))return v.map(x=>typeof x==='object'&&x?JSON.stringify(x):String(x||'')).join(' ');
    if(v&&typeof v==='object')return JSON.stringify(v);
    return String(v||'');
  }).join(' ').replace(/\s+/g,' ').trim();
  if(placeholderPattern.test(text))return false;
  return text.length>=80;
};
const hasLearningContent=m=>{
  if(!m||typeof m!=='object')return false;
  if(LEARNING_CONTENT_CACHE.has(m))return LEARNING_CONTENT_CACHE.get(m);
  const result=computeHasLearningContent(m);
  LEARNING_CONTENT_CACHE.set(m,result);
  return result;
};
let ALL_CACHE=null,ALL_BY_KEY_CACHE=null,ALL_CACHE_D=null,ALL_CACHE_POOL=null,ALL_CACHE_AVAIL=null;
function invalidateAllCache(){ALL_CACHE=null;ALL_BY_KEY_CACHE=null;ALL_CACHE_D=null;ALL_CACHE_POOL=null;ALL_CACHE_AVAIL=null;}
function ensureAllCache(){
  const pool=CONTENT_POOLS.microtopics??null;
  const avail=AVAILABLE_KEYS??null;
  if(ALL_CACHE&&ALL_CACHE_D===D&&ALL_CACHE_POOL===pool&&ALL_CACHE_AVAIL===avail)return;
  const useAvail=Boolean(avail&&!FULL_POOLS_LOADED.has('microtopics'));
  const items=Object.freeze(syllabusItems().map(x=>({...x,m:microtopicItem(x.u,x.t,x.m)})).filter(x=>useAvail?avail.has(x.k):hasLearningContent(x.m)));
  const byKey=new Map();
  for(const item of items)byKey.set(item.k,item);
  ALL_CACHE=items;
  ALL_BY_KEY_CACHE=byKey;
  ALL_CACHE_D=D;
  ALL_CACHE_POOL=pool;
  ALL_CACHE_AVAIL=avail;
}
const all=()=>{ensureAllCache();return ALL_CACHE;};
const allByKey=()=>{ensureAllCache();return ALL_BY_KEY_CACHE;};
const dailyLearningItems=()=>all();
const microAvailable=(u,t,m)=>{
  if(AVAILABLE_KEYS&&!FULL_POOLS_LOADED.has('microtopics')){
    const k=microKey(u?.id??u,t?.id??t,m?.id??m);
    return AVAILABLE_KEYS.has(k);
  }
  return hasLearningContent(microtopicItem(u,t,m));
};
function todayLearningKeys(){try{const stored=JSON.parse(localStorage.getItem('netPsychDaily3')||'null');const now=new Date(),todayKey=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');return stored?.date===todayKey&&Array.isArray(stored.items)?new Set(stored.items):new Set()}catch(e){return new Set()}}
function dailySessionKeys(){try{const stored=JSON.parse(localStorage.getItem('netPsychDaily3')||'null');return stored?.date===todayKeyString()&&Array.isArray(stored.items)?stored.items:[]}catch(e){return []}}
function dailySessionItems(){const pool=(CONTENT_POOLS.microtopics||AVAILABLE_KEYS)?dailyLearningItems():syllabusItems();return dailySessionKeys().map(k=>pool.find(x=>x.k===k)).filter(Boolean)}
function firstIncompleteDailyItem(){return dailySessionItems().find(x=>{const p=getP(x.k);return !p.recallCompletedAt&&p.status!=='MASTERED'})||null}
function dailyStartHref(){const item=firstIncompleteDailyItem();return item?microtopicHref(item.u,item.t,item.m,{from:'daily3'}):'daily3.html'}
const microtopicHref=(u,t,m,extra={})=>{if(u?.id==null||t?.id==null||m?.id==null)throw new Error('Cannot build a micro-topic route without unit, topic and micro-topic IDs');const url=new URL('microtopic.html',document.baseURI);url.searchParams.set('unit',String(u.id));url.searchParams.set('topic',String(t.id));url.searchParams.set('micro',String(m.id));Object.entries(extra).forEach(([name,value])=>{if(value!=null)url.searchParams.set(name,String(value))});return url.href};
const activeRecallHref=(u,t,m,extra={})=>{if(u?.id==null||t?.id==null||m?.id==null)throw new Error('Cannot build an active-recall route without unit, topic and micro-topic IDs');const url=new URL('active-recall.html',document.baseURI);url.searchParams.set('unit',String(u.id));url.searchParams.set('topic',String(t.id));url.searchParams.set('micro',String(m.id));Object.entries(extra).forEach(([name,value])=>{if(value!=null)url.searchParams.set(name,String(value))});return url.href};
const routeId=name=>{const value=Q.get(name);return value!==null&&/^\d+$/.test(value)?Number(value):null};
const find=()=>{const unitId=routeId('unit'),topicId=routeId('topic'),microParam=Q.get('micro'),u=unitId===null?null:units().find(x=>Number(x.id)===unitId),t=u&&topicId!==null?u.topics.find(x=>Number(x.id)===topicId):null,ref=t&&microParam!==null?t.microtopics.find(x=>String(x.id)===microParam||key(u.id,t.id,x.id)===microParam):null,k=u&&t&&ref?key(u.id,t.id,ref.id):null,m=k?microtopicItem(u,t,ref):null;return {u,t,m,k}};
const section=(s,a,b)=>{s=String(s||'');const i=s.indexOf(a);if(i<0)return '';const j=b?s.indexOf(b,i+a.length):-1;return s.slice(i+a.length,j<0?s.length:j).trim()};
const bullets=s=>String(s||'').split('\n').map(x=>x.trim().replace(/^[-•]\s*/,'')).filter(Boolean);
const date=x=>x?new Date(x).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'Not scheduled';
const countMicro=u=>u.topics.reduce((n,t)=>n+t.microtopics.length,0);
const unitParts=u=>Array.isArray(u?.parts)?u.parts:[];
const partForTopic=(u,t)=>unitParts(u).find(p=>Array.isArray(p.topic_ids)&&p.topic_ids.map(String).includes(String(t?.id)))||null;
function sourceEntries(m){return (m.sources||[]).map(id=>D.source_library?.find(s=>s.id===id)).filter(Boolean)}
function sourceNames(m){return sourceEntries(m).map(s=>s.title)}
function isStartedProgress(p){return !!(p&&((p.status&&p.status!=='NEW')||p.started===true||p.last||p.lastRevision))}
function startedMicrotopics(){return syllabusItems().filter(x=>isStartedProgress(getP(x.k))).map(x=>({...x,m:microtopicItem(x.u,x.t,x.m)}))}
function progressSummary(){
  const items=syllabusItems(),ps=items.map(x=>getP(x.k)),total=items.length,available=all().length,started=ps.filter(isStartedProgress).length,learned=ps.filter(p=>p.learnedAt||p.recallCompletedAt).length,activelyRecalled=ps.filter(p=>p.recallCompletedAt).length,revision=ps.filter(p=>p.revisionCount>0||p.lastRevision).length,mastered=ps.filter(p=>p.status==='MASTERED').length,overconfident=ps.filter(p=>p.calibrationFlag==='overconfident').length,underconfident=ps.filter(p=>p.calibrationFlag==='underconfident').length,calibrated=ps.filter(p=>p.calibrationFlag==='calibrated').length,answered=ps.flatMap(p=>(p.mcqHistory||[]).filter(item=>item.source!=='practice'&&item.source!=='daily')),practice=state()._practiceHistory||[],allAnswers=answered.concat(practice),correct=allAnswers.filter(x=>x.correct).length;
  return {total,available,contentPending:Math.max(0,total-available),started,learned,activelyRecalled,revision,mastered,overconfident,underconfident,calibrated,revisionScheduled:revision,coverage:total?Math.round(learned/total*100):0,mastery:total?Math.round(mastered/total*100):0,masteryAmongLearned:learned?Math.round(mastered/learned*100):0,retention:learned?Math.round(revision/learned*100):0,accuracy:allAnswers.length?Math.round(correct/allAnswers.length*100):0,answers:allAnswers.length};
}
function progressTopicSummary(){
  const topics=units().flatMap(u=>(u.topics||[]).map(t=>({u,t,microtopics:t.microtopics||[]})));
  const touched=topics.filter(x=>x.microtopics.some(m=>isStartedProgress(getP(key(x.u.id,x.t.id,m.id)))));
  const mastered=topics.filter(x=>x.microtopics.length>0&&x.microtopics.every(m=>getP(key(x.u.id,x.t.id,m.id)).status==='MASTERED'));
  const revised=topics.filter(x=>x.microtopics.some(m=>{const p=getP(key(x.u.id,x.t.id,m.id));return (p.revisionCount||0)>0||!!p.lastRevision}));
  const pending=topics.filter(x=>x.microtopics.some(m=>{const p=getP(key(x.u.id,x.t.id,m.id));return !!p.next&&Date.parse(p.next)<=Date.now()}));
  const notRevision=topics.filter(x=>x.microtopics.every(m=>{const p=getP(key(x.u.id,x.t.id,m.id));return !(p.revisionCount>0||p.next||p.lastRevision)}));
  return {total:topics.length,touched:touched.length,mastered:mastered.length,untouched:topics.length-touched.length,revised:revised.length,pending:pending.length,notRevision:notRevision.length};
}
function selectDiagnosticQuestions(){
  const allQuestions=normalizeQuestionPool(CONTENT_POOLS.questions||PRACTICE_QUESTIONS);
  return units().map(u=>{
    const unitQs=allQuestions.filter(q=>Number(q.unit)===Number(u.id)&&Array.isArray(q.options||q.o)&&(q.options||q.o).length>=4&&Number.isInteger(q.answer));
    const direct=unitQs.filter(q=>(q.kind||'direct')==='direct');
    const pool=direct.length?direct:unitQs;
    if(!pool.length)return null;
    const idx=stableSeed('diag-u'+u.id)%pool.length;
    return {unit:u,question:pool[idx]};
  }).filter(Boolean);
}
function startPage(){
  document.title='Start Learning — UGC NET Psychology';
  const root=$('#startPage');
  if(!root)return;
  let profile=getAdaptiveProfile();
  let mode=Q.get('mode')==='diagnostic'?'diagnostic':Q.get('mode')==='familiarity'?'familiarity':'overview';
  const diagnosticItems=selectDiagnosticQuestions();
  let diagIndex=0;
  const diagAnswers={};
  const famDraft={};
  units().forEach(u=>{famDraft[String(u.id)]=profile.unitFamiliarity?.[String(u.id)]||'moderate'});

  const renderPaceCard=()=>{
    profile=getAdaptiveProfile();
    const exam=getExamTargetInfo(profile);
    const pace=computeExamPace(exam,progressSummary(),profile);
    const dateValue=profile.targetExamDate||exam.startDate||'';
    return '<section class="adaptive-pace-card card">'+
      '<div class="adaptive-pace-head"><div><div class="eyebrow">EXAM TIMELINE &amp; DAILY LOAD</div><h2>Set your target exam date and study pace.</h2><p>Your daily queue and exam-readiness pace adjust automatically to these settings.</p></div>'+
      '<span class="adaptive-pace-pill '+(pace.onTrack?'on-track':'behind')+'">'+esc(pace.statusLabel)+'</span></div>'+
      '<div class="adaptive-pace-controls">'+
        '<label class="adaptive-date-field"><span>TARGET EXAM DATE</span><div class="adaptive-date-row"><input type="date" id="adaptiveExamDate" value="'+esc(dateValue)+'">'+(profile.targetExamDate?'<button class="btn adaptive-date-reset" type="button" id="resetExamDate">Use official cycle</button>':'')+'</div><small>'+esc(exam.cycleLabel)+' · '+exam.daysLeft+' days left · Pace needed: <b>'+pace.requiredPerDay+' concepts/day</b> ('+pace.unmastered+' unmastered)</small></label>'+
        '<div class="adaptive-load-field"><span>DAILY STUDY LOAD</span><div class="adaptive-pace-segmented" role="group" aria-label="Daily study load">'+
          ADAPTIVE_TARGETS.map(n=>'<button type="button" class="adaptive-pace-btn'+(pace.dailyTarget===n?' active':'')+'" data-pace-target="'+n+'" aria-pressed="'+(pace.dailyTarget===n?'true':'false')+'">'+n+' / day</button>').join('')+
        '</div><small>Applies across Home, My Learning, and Daily Learning.</small></div>'+
      '</div></section>';
  };

  const renderDiagnosticResult=()=>{
    const scores=Object.entries(getAdaptiveProfile().diagnosticScores||{});
    const correctCount=scores.filter(([,v])=>v.correct===1).length;
    const ranked=unitAnalytics().slice().sort((a,b)=>b.priorityScore-a.priorityScore||a.id-b.id);
    const weakest=ranked.slice(0,3);
    const top=topRecommendedAction();
    return '<section class="adaptive-diag-result card">'+
      '<div class="eyebrow">DIAGNOSTIC COMPLETE</div>'+
      '<h2>Your adaptive pathway is ready ('+correctCount+' of '+diagnosticItems.length+' correct).</h2>'+
      '<p>We scored all 10 units and prioritized your weakest areas first. You can jump straight into your personalized workspace or open your highest-priority unit now.</p>'+
      '<div class="adaptive-diag-summary">'+weakest.map((ua,i)=>'<div class="adaptive-diag-unit"><span class="eyebrow">PRIORITY 0'+(i+1)+' · UNIT '+ua.id+'</span><strong>'+esc(ua.title)+'</strong><small>'+esc(ua.reason)+'</small></div>').join('')+'</div>'+
      '<div class="hero-actions"><a class="btn primary" href="learner.html">START LEARNING →</a><a class="btn" href="'+top.unitHref+'">OPEN UNIT '+esc(top.unit?.id||1)+' →</a></div>'+
    '</section>';
  };

  const renderDiagnostic=()=>{
    if(!diagnosticItems.length){
      return '<section class="panel empty"><h2>Diagnostic questions unavailable.</h2><p>Rate your unit familiarity instead or go straight to My Learning.</p><a class="btn primary" href="learner.html">START LEARNING →</a></section>';
    }
    if(diagIndex>=diagnosticItems.length)return renderDiagnosticResult();
    const entry=diagnosticItems[diagIndex],q=entry.question,opts=q.options||q.o||[],chosen=diagAnswers[entry.unit.id];
    const pct=Math.round(((diagIndex+1)/diagnosticItems.length)*100);
    return '<section class="adaptive-diag-card card">'+
      '<div class="adaptive-diag-head"><div><div class="eyebrow">10-QUESTION DIAGNOSTIC · UNIT '+entry.unit.id+' OF '+diagnosticItems.length+'</div><h2>'+esc(entry.unit.title)+'</h2></div><button class="text-link" type="button" id="exitDiagnostic">Back to options</button></div>'+
      '<div class="session-progress"><i style="width:'+pct+'%"></i></div>'+
      '<div class="adaptive-diag-question">'+structuredQuestionHTML(q)+'</div>'+
      '<div class="mcq-options adaptive-diag-options">'+opts.map((o,j)=>'<button class="mcq-option'+(chosen===j?' selected':'')+'" type="button" data-diag-opt="'+j+'" aria-pressed="'+(chosen===j?'true':'false')+'"><span class="option-letter">'+String.fromCharCode(65+j)+'</span><span class="option-text">'+esc(o)+'</span></button>').join('')+'</div>'+
      '<div class="adaptive-diag-nav"><button class="btn" type="button" id="diagPrev"'+(diagIndex===0?' disabled':'')+'>← PREVIOUS</button><button class="btn primary" type="button" id="diagNext"'+(chosen==null?' disabled':'')+'>'+(diagIndex===diagnosticItems.length-1?'FINISH DIAGNOSTIC →':'NEXT UNIT →')+'</button></div>'+
    '</section>';
  };

  const renderFamiliarity=()=>{
    return '<section class="adaptive-fam-card card">'+
      '<div class="adaptive-diag-head"><div><div class="eyebrow">QUICK UNIT SELF-RATING</div><h2>Rate your familiarity across all 10 units.</h2><p>Mark weaker units so your daily queue and practice focus on them first.</p></div><button class="text-link" type="button" id="exitFamiliarity">Back to options</button></div>'+
      '<div class="adaptive-fam-list">'+units().map(u=>{
        const current=famDraft[String(u.id)]||'moderate';
        return '<div class="adaptive-fam-row" data-fam-unit="'+u.id+'"><div class="adaptive-fam-info"><span class="eyebrow">UNIT '+String(u.id).padStart(2,'0')+'</span><strong>'+esc(u.title)+'</strong></div><div class="adaptive-fam-choices" role="group" aria-label="Unit '+u.id+' familiarity">'+
          ['weak','moderate','strong'].map(level=>'<button type="button" class="adaptive-fam-btn'+(current===level?' active '+level:'')+'" data-fam-unit-id="'+u.id+'" data-fam-level="'+level+'" aria-pressed="'+(current===level?'true':'false')+'">'+level[0].toUpperCase()+level.slice(1)+'</button>').join('')+
        '</div></div>';
      }).join('')+'</div>'+
      '<div class="adaptive-diag-nav"><a class="start-skip" href="learner.html">Skip and start learning →</a><button class="btn primary" type="button" id="saveFamiliarity">SAVE &amp; START LEARNING →</button></div>'+
    '</section>';
  };

  const draw=()=>{
    profile=getAdaptiveProfile();
    let panel='';
    if(mode==='diagnostic')panel=renderDiagnostic();
    else if(mode==='familiarity')panel=renderFamiliarity();
    else{
      panel='<section class="adaptive-start-modes">'+
        '<article class="adaptive-mode-card card"><div class="eyebrow">OPTION 01 · RECOMMENDED (3 MIN)</div><h2>10-Question Cross-Unit Diagnostic</h2><p>Answer one UGC NET question from each of the 10 units so we can pinpoint your weakest areas and route your first lesson automatically.</p><button class="btn primary" type="button" id="openDiagnostic">TAKE 10-QUESTION DIAGNOSTIC →</button></article>'+
        '<article class="adaptive-mode-card card"><div class="eyebrow">OPTION 02 · FAST (30 SEC)</div><h2>Rate Your Unit Familiarity</h2><p>Skip the quiz and mark each of the 10 syllabus units as Weak, Moderate, or Strong to build a weakness-weighted study queue right away.</p><button class="btn" type="button" id="openFamiliarity">RATE UNIT FAMILIARITY →</button></article>'+
      '</section>';
    }
    root.innerHTML='<section class="start-hero"><div class="eyebrow">UGC NET PSYCHOLOGY · ADAPTIVE SETUP</div><h1>Start with the next concept.</h1><p>Take an optional 10-question diagnostic, rate your unit familiarity, or jump straight into your adaptive learning workspace.</p><div class="hero-actions"><a class="btn primary" href="learner.html" id="skipSetupPrimary">START LEARNING →</a><a class="start-skip" href="learner.html" id="skipSetupLink">Skip diagnostic and go to My Learning →</a></div></section>'+
      renderPaceCard()+panel;

    $('#adaptiveExamDate')?.addEventListener('change',e=>{
      saveAdaptiveProfile({targetExamDate:e.target.value||''});
      draw();
    });
    $('#resetExamDate')?.addEventListener('click',()=>{
      saveAdaptiveProfile({targetExamDate:''});
      draw();
    });
    root.querySelectorAll('[data-pace-target]').forEach(btn=>btn.addEventListener('click',()=>{
      setDailyTarget(Number(btn.dataset.paceTarget));
      draw();
    }));
    const markSkipped=()=>{
      const p=getAdaptiveProfile();
      if(!p.placementMode)saveAdaptiveProfile({placementMode:'skipped'});
    };
    $('#skipSetupPrimary')?.addEventListener('click',markSkipped);
    $('#skipSetupLink')?.addEventListener('click',markSkipped);
    $('#openDiagnostic')?.addEventListener('click',()=>{mode='diagnostic';diagIndex=0;draw()});
    $('#openFamiliarity')?.addEventListener('click',()=>{mode='familiarity';draw()});
    $('#exitDiagnostic')?.addEventListener('click',()=>{mode='overview';draw()});
    $('#exitFamiliarity')?.addEventListener('click',()=>{mode='overview';draw()});

    root.querySelectorAll('[data-diag-opt]').forEach(btn=>btn.addEventListener('click',()=>{
      const entry=diagnosticItems[diagIndex];
      if(!entry)return;
      diagAnswers[entry.unit.id]=Number(btn.dataset.diagOpt);
      draw();
    }));
    $('#diagPrev')?.addEventListener('click',()=>{if(diagIndex>0){diagIndex--;draw()}});
    $('#diagNext')?.addEventListener('click',()=>{
      const entry=diagnosticItems[diagIndex];
      if(!entry||diagAnswers[entry.unit.id]==null)return;
      if(diagIndex<diagnosticItems.length-1){
        diagIndex++;
        draw();
      }else{
        const scores={};
        diagnosticItems.forEach(item=>{
          const chosen=diagAnswers[item.unit.id];
          const isCorrect=chosen===Number(item.question.answer);
          scores[String(item.unit.id)]={correct:isCorrect?1:0,total:1,score:isCorrect?100:0,questionId:item.question.id};
        });
        saveAdaptiveProfile({diagnosticCompletedAt:new Date().toISOString(),diagnosticScores:scores,unitFamiliarity:{},placementMode:'diagnostic'});
        buildAdaptiveDailyQueue(getDailyTarget(),true);
        try{localStorage.removeItem('netPsychDailyPractice')}catch(e){}
        diagIndex=diagnosticItems.length;
        draw();
      }
    });

    root.querySelectorAll('[data-fam-unit-id]').forEach(btn=>btn.addEventListener('click',()=>{
      famDraft[String(btn.dataset.famUnitId)]=btn.dataset.famLevel;
      draw();
    }));
    $('#saveFamiliarity')?.addEventListener('click',()=>{
      saveAdaptiveProfile({unitFamiliarity:{...famDraft},diagnosticScores:{},placementMode:'manual'});
      buildAdaptiveDailyQueue(getDailyTarget(),true);
      try{localStorage.removeItem('netPsychDailyPractice')}catch(e){}
      location.href='learner.html';
    });
  };
  draw();
}
function learnPage(){
  document.title='Learn — UGC NET Psychology';
  const resume=all().filter(x=>{const p=getP(x.k);return p.status&&p.status!=='NEW'}).sort((a,b)=>new Date(getP(b.k).lastRevision||0)-new Date(getP(a.k).lastRevision||0))[0];
  const countNode=document.querySelector('#learnMicroCount');if(countNode)countNode.textContent=all().length+' micro-topics';
  const stats=u=>{
    const items=u.topics.flatMap(t=>t.microtopics.map(m=>getP(key(u.id,t.id,m.id))));
    const started=items.filter(p=>p.status&&p.status!=='NEW').length;
    const mastered=items.filter(p=>p.status==='MASTERED').length;
    const due=items.filter(p=>p.next&&new Date(p.next)<=new Date()).length;
    return {started,mastered,due,total:items.length,percent:items.length?Math.round(started/items.length*100):0};
  };
  const INITIAL_MICRO_LIMIT=12;
  let activeQuery='',showAllMicro=false;
  const rankTitle=(title,q)=>{
    const t=String(title||'').toLowerCase();
    if(t===q)return 0;
    if(t.startsWith(q))return 1;
    if((' '+t).includes(' '+q)||t.includes('-'+q))return 2;
    if(t.includes(q))return 3;
    return 4;
  };
  const renderUnitCard=u=>{
    const s=stats(u);
    return `<a class="learn-unit-card" href="unit.html?id=${u.id}"><div class="learn-unit-top"><span class="eyebrow">UNIT ${String(u.id).padStart(2,'0')}</span></div><h2>${esc(u.title)}</h2><div class="learn-unit-progress"><div><span>${s.started} of ${s.total} concepts explored</span><b>${s.percent}%</b></div><div class="bar"><i style="width:${s.percent}%"></i></div></div></a>`;
  };
  const renderTopicCard=({u,t})=>{
    const total=(t.microtopics||[]).length;
    const available=(t.microtopics||[]).some(m=>microAvailable(u,t,m));
    const meta=`Unit ${String(u.id).padStart(2,'0')} · Topic ${t.id} · ${total} ${total===1?'micro-topic':'micro-topics'}`;
    if(!available){
      return `<article class="learn-topic-card content-unavailable"><div><span class="eyebrow">MATCHING TOPIC</span><h3>${esc(t.title)}</h3><p class="learn-topic-meta">${esc(meta)}</p></div><span class="learn-topic-status">Coming soon</span></article>`;
    }
    return `<a class="learn-topic-card" href="topic.html?unit=${u.id}&topic=${t.id}"><div><span class="eyebrow">MATCHING TOPIC</span><h3>${esc(t.title)}</h3><p class="learn-topic-meta">${esc(meta)}</p></div><span class="learn-topic-cta">Open topic <span aria-hidden="true">→</span></span></a>`;
  };
  const renderMicroRow=({u,t,m})=>{
    const breadcrumb=`Unit ${String(u.id).padStart(2,'0')} · ${t.title}`;
    if(!microAvailable(u,t,m)){
      return `<li><div class="learn-micro-result-row is-unavailable"><span class="learn-micro-result-copy"><strong>${esc(m.title)}</strong><small>${esc(breadcrumb)}</small></span><span class="learn-micro-result-status">Coming soon</span></div></li>`;
    }
    return `<li><a class="learn-micro-result-row" href="${esc(microtopicHref(u,t,m))}"><span class="learn-micro-result-copy"><strong>${esc(m.title)}</strong><small>${esc(breadcrumb)}</small></span><span class="learn-micro-result-arrow" aria-hidden="true">→</span></a></li>`;
  };
  const clearBtn=document.querySelector('#learnSearchClear');
  const draw=raw=>{
    const nextQuery=String(raw||'').trim().toLowerCase();
    if(nextQuery!==activeQuery){activeQuery=nextQuery;showAllMicro=false;}
    const q=activeQuery;
    if(clearBtn)clearBtn.hidden=!String(raw||'').length;
    const container=$('#learnUnits');
    if(!container)return;
    container.classList.toggle('learn-search-active',Boolean(q));
    if(!q){
      container.innerHTML=units().map(renderUnitCard).join('')||'<div class="panel empty"><h3>No units found</h3><p>Try a different search.</p></div>';
      return;
    }
    const microMatches=[],topicMatches=[],unitMatches=[];
    units().forEach((u,uIdx)=>{
      let unitBestRank=5;
      if(String(u.title||'').toLowerCase().includes(q))unitBestRank=Math.min(unitBestRank,rankTitle(u.title,q));
      else if(String(u.description||'').toLowerCase().includes(q))unitBestRank=Math.min(unitBestRank,4);
      (u.topics||[]).forEach((t,tIdx)=>{
        let topicRank=5;
        if(String(t.title||'').toLowerCase().includes(q))topicRank=rankTitle(t.title,q);
        else if(String(t.explanation||'').toLowerCase().includes(q))topicRank=4;
        if(topicRank<5){
          topicMatches.push({u,t,rank:topicRank,uIdx,tIdx});
          unitBestRank=Math.min(unitBestRank,4);
        }
        (t.microtopics||[]).forEach((m,mIdx)=>{
          if(String(m.title||'').toLowerCase().includes(q)){
            microMatches.push({u,t,m,rank:rankTitle(m.title,q),uIdx,tIdx,mIdx});
            unitBestRank=Math.min(unitBestRank,4);
          }
        });
      });
      if(unitBestRank<5)unitMatches.push({u,rank:unitBestRank,uIdx});
    });
    microMatches.sort((a,b)=>a.rank-b.rank||a.uIdx-b.uIdx||a.tIdx-b.tIdx||a.mIdx-b.mIdx);
    topicMatches.sort((a,b)=>a.rank-b.rank||a.uIdx-b.uIdx||a.tIdx-b.tIdx);
    unitMatches.sort((a,b)=>a.rank-b.rank||a.uIdx-b.uIdx);
    if(!microMatches.length&&!topicMatches.length&&!unitMatches.length){
      container.innerHTML='<div class="panel empty learn-search-empty"><h3>No matching concepts found</h3><p>Try a different unit, topic, or micro-topic keyword.</p></div>';
      return;
    }
    const sections=[];
    if(microMatches.length){
      const visible=showAllMicro?microMatches:microMatches.slice(0,INITIAL_MICRO_LIMIT);
      const toggle=microMatches.length>INITIAL_MICRO_LIMIT
        ? `<div class="learn-micro-results-footer"><button type="button" class="learn-results-toggle" data-action="toggle-micro">${showAllMicro?'Show fewer micro-topics':'Show all '+microMatches.length+' micro-topics'}</button></div>`
        : '';
      sections.push(`<section class="learn-results-group" aria-label="Matching micro-topics"><h2 class="eyebrow learn-results-heading">MICRO-TOPICS (${microMatches.length})</h2><div class="learn-micro-results-card"><ul class="learn-micro-results-list">${visible.map(renderMicroRow).join('')}</ul>${toggle}</div></section>`);
    }
    if(topicMatches.length||unitMatches.length){
      const cards=[...topicMatches.map(renderTopicCard),...unitMatches.map(x=>renderUnitCard(x.u))].join('');
      sections.push(`<section class="learn-results-group" aria-label="Matching topics and units"><div class="learn-unit-grid">${cards}</div></section>`);
    }
    container.innerHTML=sections.join('');
    const toggleBtn=container.querySelector('[data-action="toggle-micro"]');
    if(toggleBtn)toggleBtn.onclick=()=>{showAllMicro=!showAllMicro;draw($('#learnSearch')?.value??activeQuery);};
  };
  const r=document.querySelector('#learnResume');
  if(r&&resume){
    r.innerHTML=`<div><div class="eyebrow">YOUR CURRENT POSITION</div><strong>${esc(resume.m.title)}</strong><span>${esc(resume.t.title)} · Unit ${esc(resume.u.id)}</span></div><a class="btn primary" href="microtopic.html?unit=${encodeURIComponent(resume.u.id)}&topic=${encodeURIComponent(resume.t.id)}&micro=${encodeURIComponent(resume.m.id)}">Resume →</a>`;
    r.hidden=false;
  }else if(r) r.hidden=true;
  draw('');
  const searchInput=$('#learnSearch');
  searchInput?.addEventListener('input',e=>draw(e.target.value));
  clearBtn?.addEventListener('click',()=>{if(searchInput){searchInput.value='';searchInput.focus();}draw('');});
}function learningAccountPrompt(context='learning'){
  const signedIn=Boolean(window.NETPSY_AUTH?.getUser?.());
  // When signed in, the shared navigation already provides the Account destination.
  // Keep the learner action queue focused on learning tasks rather than repeating sync status.
  if(signedIn) return '';
  const copy=context==='practice'
    ? {eyebrow:'SAVE YOUR PRACTICE',title:'Keep your practice history.',text:'Your results are currently saved only on this device. Sign in or create a free account if you want your practice history to follow you across devices.'}
    : context==='complete'
      ? {eyebrow:'SAVE YOUR PROGRESS',title:'Keep what you just completed.',text:'Your learning progress is currently saved only on this device. Sign in or create a free account so this progress can follow you across devices.'}
      : {eyebrow:'SAVE YOUR LEARNING',title:'Keep your learning progress.',text:'Your progress is currently saved only on this device. If you clear browser data or change devices, it may not be available there. Sign in or create a free account to keep it synced.'};
  return '<section class="learning-account-prompt card"><div><div class="eyebrow">'+copy.eyebrow+'</div><h2>'+copy.title+'</h2><p>'+copy.text+'</p></div><a class="btn" href="login.html">SIGN IN / CREATE ACCOUNT →</a></section>';
}
function learnerPage(){
  document.title='My Learning — UGC NET Psychology';
  const root=$('#learnJourney');
  if(!root)return;
  const draw=()=>{
    const profile=getAdaptiveProfile();
    const summary=progressSummary();
    const exam=getExamTargetInfo(profile);
    const pace=computeExamPace(exam,summary,profile);
    const analytics=unitAnalytics();
    const ranked=analytics.slice().sort((a,b)=>b.priorityScore-a.priorityScore||a.id-b.id);
    const focusUnit=ranked[0]||null;
    const queue=buildAdaptiveDailyQueue(pace.dailyTarget,false);
    const topAction=topRecommendedAction();
    const focusItem=topAction.item||queue[0]||all()[0];
    if(!focusItem){
      root.innerHTML='<section class="panel empty"><h2>Your learning path is ready.</h2><p>Start with Learn when you are ready.</p><a class="btn primary" href="learn.html">START LEARNING →</a></section>';
      return;
    }
    const due=dueItems();
    const dailyDone=queue.filter(x=>{const pp=getP(x.k);return !!pp.recallCompletedAt||pp.status==='MASTERED'}).length;
    let firstPendingAssigned=false;
    const queueRows=queue.map(x=>{
      const pp=getP(x.k);
      const done=!!pp.recallCompletedAt||pp.status==='MASTERED';
      const isNext=!done&&!firstPendingAssigned;
      if(isNext)firstPendingAssigned=true;
      const href=microtopicHref(x.u,x.t,x.m);
      return '<div class="adaptive-queue-row'+(done?' is-done':isNext?' is-active':'')+'">'+
        '<div class="adaptive-queue-copy"><span class="adaptive-queue-unit">Unit '+esc(x.u.id)+'</span><strong class="adaptive-queue-title">'+esc(x.m.title)+'</strong></div>'+
        (done
          ? '<a class="adaptive-queue-badge done" href="'+href+'">COMPLETED ✓</a>'
          : isNext
            ? '<a class="btn primary adaptive-queue-cta" href="'+href+'">START LEARNING</a>'
            : '<a class="btn adaptive-queue-cta subtle" href="'+href+'">UP NEXT</a>')+
      '</div>';
    }).join('');
    const heatmapRows=analytics.map(ua=>{
      const pct=ua.mastered>0?ua.masteryPct:ua.readinessPct;
      const tone=pct>=70?'strong':pct>=40?'mid':pct>=25?'amber':'weak';
      const isFocus=focusUnit&&ua.id===focusUnit.id;
      return '<a class="adaptive-heatmap-row" href="unit.html?id='+ua.id+'">'+
        '<div class="adaptive-heatmap-meta"><span class="adaptive-heatmap-label"><span>Unit '+ua.id+'</span>'+(isFocus?'<b class="adaptive-focus-badge">Focus</b>':'')+'</span><span class="adaptive-heatmap-pct '+tone+'">'+pct+'%</span></div>'+
        '<div class="adaptive-heatmap-bar"><i class="'+tone+'" style="width:'+Math.max(4,pct)+'%"></i></div>'+
      '</a>';
    }).join('');
    const focusSubtitle=esc(focusUnit?.title||focusItem.t.title)+' · '+(focusUnit?.accuracy!=null?(focusUnit.accuracy+'% unit accuracy'):esc(focusUnit?.reason||focusItem.t.title));

    root.innerHTML='<section class="adaptive-learner-header"><div class="eyebrow">MY LEARNING</div><h1>Your adaptive study pathway.</h1></section>'+
      '<section class="adaptive-pace-strip card" aria-label="Exam pace and daily load">'+
        '<div class="adaptive-pace-strip-left">'+
          '<div class="adaptive-pace-cycle">'+esc(exam.cycleLabel)+' · '+exam.daysLeft+' days left</div>'+
          '<div class="adaptive-pace-divider" aria-hidden="true"></div>'+
          '<div class="adaptive-pace-needed">Pace needed: <strong>'+pace.requiredPerDay+' concepts/day</strong> ('+pace.unmastered+' unmastered)</div>'+
          '<span class="adaptive-pace-pill '+(pace.onTrack?'on-track':'behind')+'">'+esc(pace.statusLabel)+'</span>'+
        '</div>'+
        '<div class="adaptive-pace-strip-right">'+
          '<div class="adaptive-pace-segmented" role="group" aria-label="Daily study load">'+
            ADAPTIVE_TARGETS.map(n=>'<button type="button" class="adaptive-pace-btn'+(pace.dailyTarget===n?' active':'')+'" data-learner-pace="'+n+'" aria-pressed="'+(pace.dailyTarget===n?'true':'false')+'">'+n+' / day</button>').join('')+
          '</div>'+
          '<a class="adaptive-retake-link" href="start.html?mode=diagnostic">Retake 10-question diagnostic</a>'+
        '</div>'+
      '</section>'+
      '<div class="adaptive-workspace-grid">'+
        '<div class="adaptive-workspace-main">'+
          '<section class="adaptive-focus-card card">'+
            '<div class="adaptive-focus-copy"><div class="eyebrow">HIGHEST PRIORITY · UNIT '+esc(focusItem.u.id)+'</div><h2>'+esc(focusItem.m.title)+'</h2><p>'+focusSubtitle+'</p></div>'+
            '<a class="btn primary adaptive-focus-btn" href="'+microtopicHref(focusItem.u,focusItem.t,focusItem.m)+'">START ADAPTIVE LESSON →</a>'+
          '</section>'+
          '<section class="adaptive-queue-card card">'+
            '<div class="adaptive-queue-head"><h3 class="eyebrow">TODAY’S ADAPTIVE QUEUE ('+dailyDone+' OF '+queue.length+' DONE)</h3><span class="adaptive-queue-tag">Weakness-prioritized</span></div>'+
            '<div class="adaptive-queue-list">'+queueRows+'</div>'+
          '</section>'+
          learningAccountPrompt('learning')+
        '</div>'+
        '<aside class="adaptive-workspace-side">'+
          '<section class="adaptive-heatmap-card card">'+
            '<div class="adaptive-heatmap-head"><h3 class="eyebrow">UNIT MASTERY HEATMAP</h3></div>'+
            '<div class="adaptive-heatmap-list">'+heatmapRows+'</div>'+
            '<div class="adaptive-heatmap-foot"><a class="text-link" href="progress.html#unitMasteryHeatmap">Open full breakdown →</a></div>'+
          '</section>'+
          '<section class="adaptive-side-actions card">'+
            '<h3 class="eyebrow">DUE REVISION &amp; PRACTICE</h3>'+
            '<div class="adaptive-side-row"><span>'+due.length+' concept'+(due.length===1?'':'s')+' due now</span><a class="btn adaptive-side-btn" href="revision.html">'+(due.length?'REVISE NOW →':'VIEW REVISION →')+'</a></div>'+
            '<div class="adaptive-side-row"><span>10 weakness-weighted questions</span><a class="btn adaptive-side-btn" href="daily-practice.html">DAILY PRACTICE →</a></div>'+
          '</section>'+
        '</aside>'+
      '</div>';

    root.querySelectorAll('[data-learner-pace]').forEach(btn=>btn.addEventListener('click',()=>{
      setDailyTarget(Number(btn.dataset.learnerPace));
      draw();
    }));
  };
  draw();
}
function renderLearningRichText(text){
  const lines=String(text||'').replace(/\r/g,'').split('\n');
  let html='',list=[];
  const flush=()=>{if(list.length){html+='<ul>'+list.map(x=>'<li>'+x+'</li>').join('')+'</ul>';list=[];}};
  for(const raw of lines){
    const line=raw.trim();
    if(!line){flush();continue}
    if(/^###\s+/.test(line)){flush();html+='<h3>'+esc(line.replace(/^###\s+/,''))+'</h3>';continue}
    if(/^##\s+/.test(line)){flush();html+='<h2>'+esc(line.replace(/^##\s+/,''))+'</h2>';continue}
    if(/^#\s+/.test(line)){flush();html+='<h2>'+esc(line.replace(/^#\s+/,''))+'</h2>';continue}
    if(/^[-•]\s+/.test(line)){list.push(esc(line.replace(/^[-•]\s+/,'')));continue}
    flush();html+='<p>'+esc(line)+'</p>';
  }
  flush();
  return html||'<p>Detailed learning content is not available yet.</p>';
}
function deepDive(){
  const {u,t,m,k}=find(),root=$('#deepDivePage');
  if(!root)return;
  if(!u||!t||!m){root.innerHTML='<section class="panel empty"><h2>Micro-topic not found.</h2><p>Return to Learn and choose a concept.</p></section>';return}
  document.title='Deep Dive — '+m.title+' — UGC NET Psychology';
  const fromParam=Q.get('from');
  const fromExtra=fromParam==='daily3'||fromParam==='revision'?{from:fromParam}:{};
  const backHref=microtopicHref(u,t,m,fromExtra);
  const recallHref=activeRecallHref(u,t,m,fromExtra);
  const entry=CONTENT_POOLS.deepDive?.[k]||{};
  const deep=String(entry.detailed_explanation||entry.deep_learning||entry.deep||'').trim();
  if(!deep){root.innerHTML='<section class="panel empty"><div class="eyebrow">DEEP DIVE</div><h1>This deeper explanation is not available yet.</h1><p>Return to the core Micro-topic explanation and continue learning from there.</p><a class="btn primary" href="'+backHref+'">BACK TO MICRO-TOPIC →</a></section>';return}
  root.innerHTML='<section class="micro-learn-page deep-dive-page">'+
    '<div class="micro-breadcrumb"><a href="'+backHref+'">Micro-topic</a><span>›</span><span>'+esc(t.title)+'</span></div>'+
    '<header class="micro-learn-header"><div class="eyebrow">DEEP DIVE · UNIT '+esc(u.id)+' · TOPIC '+esc(t.id)+'</div><h1>'+esc(m.title)+'</h1><p class="micro-parent">'+esc(t.title)+' · '+esc(u.title)+'</p></header>'+
    '<article class="micro-deep-dive-content"><div class="micro-deep-dive-copy">'+renderLearningRichText(deep)+'</div></article>'+
    learnerFeedbackHTML('deepDive',k)+
    '<section class="micro-learning-next-links" aria-label="Deep Dive next steps">'+
      '<a class="micro-learning-next-link" href="'+backHref+'"><span>BACK TO EXPLANATION</span><b>←</b></a>'+
      '<a class="micro-learning-next-link primary" href="'+recallHref+'"><span>CHECK ACTIVE RECALL</span><b>→</b></a>'+
      '<a class="micro-learning-next-link" href="'+backHref+'"><span>MICRO-TOPIC</span><b>→</b></a>'+
    '</section>'+
    '</section>';
  wireFeedbackForms(root);
}
function dailySessionNext(currentKey){
  try{
    const stored=JSON.parse(localStorage.getItem('netPsychDaily3')||'null');
    const now=new Date(),todayKey=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
    if(stored?.date!==todayKey||!Array.isArray(stored.items))return null;
    const currentIndex=stored.items.indexOf(currentKey);
    const candidates=currentIndex>=0?stored.items.slice(currentIndex+1):stored.items;
    const byKey=allByKey();
    for(const itemKey of candidates){
      const p=getP(itemKey);
      if(!p.recallCompletedAt&&p.status!=='MASTERED'){
        const item=byKey.get(itemKey);
        if(item)return item;
      }
    }
  }catch(e){}
  return null;
}
function normalizedRevisionGuidance(k){
  const entry=CONTENT_POOLS.revisionGuidance?.[k];
  if(!entry||typeof entry!=='object')return null;
  const selfCheck=String(entry.self_check||'').trim();
  const weakPoint=String(entry.weak_point_prompt||entry.weak_point||'').trim();
  const recallCue=String(entry.recall_before_review||entry.recall_first||'').trim();
  const ratingInstruction=String(entry.rating_instruction||'').trim();
  const nextStep=String(entry.next_step||'').trim();
  if(!selfCheck&&!weakPoint&&!recallCue&&!ratingInstruction&&!nextStep)return null;
  return {selfCheck,weakPoint,recallCue,ratingInstruction,nextStep};
}
function summarizeConfidence(ratings){
  const scores={low:1,medium:2,high:3};
  const valid=(Array.isArray(ratings)?ratings:[]).filter(v=>scores[v]);
  if(!valid.length)return null;
  const avg=valid.reduce((sum,v)=>sum+scores[v],0)/valid.length;
  if(avg>=2.5)return 'high';
  if(avg<=1.5)return 'low';
  return 'medium';
}
function confidenceLabel(level){
  if(level==='low')return 'Low';
  if(level==='medium')return 'Medium';
  if(level==='high')return 'High';
  return '';
}
function formatShortNoteDate(iso){
  if(!iso)return '';
  const ts=Date.parse(iso);
  if(!Number.isFinite(ts))return '';
  return new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short'}).format(new Date(ts));
}
function activeRecall(){
  const {u,t,m,k}=find(),root=$('#activeRecallPage');
  const fromRevision=Q.get('from')==='revision';
  if(!root)return;
  if(!u||!t||!m){root.innerHTML='<section class="panel empty"><h2>Micro-topic not found.</h2><p>Return to Learn and choose a concept.</p></section>';return}
  document.title=(fromRevision?'Revision Recall — ':'Recall — ')+m.title+' — UGC NET Psychology';
  const guidance=fromRevision?normalizedRevisionGuidance(k):null;
  const notesHref='microtopic.html?unit='+encodeURIComponent(u.id)+'&topic='+encodeURIComponent(t.id)+'&micro='+encodeURIComponent(m.id)+(fromRevision?'&from=revision':'');
  const guidanceRows=[
    guidance?.selfCheck?'<div class="revision-guidance-row"><span class="revision-guidance-label">Self-check</span><p>'+esc(guidance.selfCheck)+'</p></div>':'',
    guidance?.weakPoint?'<div class="revision-guidance-row"><span class="revision-guidance-label">Watch out for</span><p>'+esc(guidance.weakPoint)+'</p></div>':''
  ].filter(Boolean).join('');
  const guidanceCue=guidance?.recallCue
    ? '<details class="revision-guidance-cue"><summary>Show memory cue (open only after recall)</summary><div class="revision-guidance-cue-body"><p><strong>Cue:</strong> '+esc(guidance.recallCue)+'</p></div></details>'
    : '';
  const guidanceCard=fromRevision&&(guidanceRows||guidanceCue)
    ? '<section class="revision-guidance card" aria-label="Revision guidance"><div class="eyebrow">REVISION GUIDANCE</div>'+(guidanceRows?'<div class="revision-guidance-rows">'+guidanceRows+'</div>':'')+guidanceCue+'</section>'
    : '';
  const heroHtml=fromRevision
    ? '<section class="page-hero active-recall-hero"><div class="eyebrow">REVISION RECALL</div><h1>'+esc(m.title)+'</h1><p>Unit '+esc(u.id)+' · Topic '+esc(t.id)+' · Bring this idea back from memory before looking at the explanation.</p></section>'
    : '<section class="page-hero active-recall-hero"><div class="eyebrow">RECALL</div><h1>Bring this idea back from memory.</h1><p>Close your notes and recall the idea before you look again. Explain it or distinguish it, then check your answer against the concept you just learned.</p></section>';
  const ratingCopy=fromRevision&&guidance?.ratingInstruction
    ? guidance.ratingInstruction
    : 'Rate how well you brought the idea back from memory. Your rating determines when you will revisit it.';
  const prompts=Array.isArray(CONTENT_POOLS.activeRecall?.[k]?.prompts)?CONTENT_POOLS.activeRecall[k].prompts:[];
  const initialProgress=getP(k);
  const priorNotes=initialProgress.recallNotes&&typeof initialProgress.recallNotes==='object'?{...initialProgress.recallNotes}:{};
  const renderPriorNote=(note,index)=>{
    if(!note||typeof note!=='object')return '';
    const datePart=formatShortNoteDate(note.at),confPart=confidenceLabel(note.confidence);
    const meta=[datePart,confPart].filter(Boolean).join(' · ');
    const noteText=String(note.text||'').trim();
    return '<div class="recall-prior-note">'+
      '<button class="recall-prior-toggle" type="button" data-prior-toggle="'+index+'" aria-expanded="false" aria-controls="prior-note-'+index+'">'+
        '<span>View your previous recall note'+(meta?' ('+esc(meta)+')':'')+'</span>'+
        '<span class="recall-prior-chevron" aria-hidden="true">▾</span>'+
      '</button>'+
      '<div class="recall-prior-body" id="prior-note-'+index+'" hidden>'+(noteText?esc(noteText):'<em>No written note was saved on your previous attempt (recalled aloud).</em>')+'</div>'+
    '</div>';
  };
  const promptCards=prompts.map((item,index)=>{
    const prior=priorNotes[String(index)];
    return '<article class="active-recall-card card" data-recall-card="'+index+'">'+
      '<div class="active-recall-card-head"><span class="eyebrow">'+esc(item.type)+'</span><span class="active-recall-number">'+String(index+1).padStart(2,'0')+'</span></div>'+
      '<h2>'+esc(item.prompt)+'</h2>'+
      '<label class="active-recall-response"><span>WRITE OR SAY YOUR ANSWER BEFORE CHECKING</span><textarea rows="4" data-recall-input placeholder="Recall it in your own words..."></textarea></label>'+
      '<div class="confidence recall-confidence-row">'+
        '<span class="recall-confidence-label">CONFIDENCE BEFORE CHECKING</span>'+
        '<div class="confidence-group" role="group" aria-label="Confidence before checking">'+
          '<button class="confidence-btn" type="button" data-confidence="low" aria-pressed="false">Low</button>'+
          '<button class="confidence-btn" type="button" data-confidence="medium" aria-pressed="false">Medium</button>'+
          '<button class="confidence-btn" type="button" data-confidence="high" aria-pressed="false">High</button>'+
        '</div>'+
      '</div>'+
      '<div class="recall-check-row" data-recall-check-row><button class="btn" type="button" data-recall-check="'+index+'" disabled>CHECK MY RECALL →</button><small class="recall-confidence-hint" data-confidence-hint>Select Low, Medium, or High confidence before checking.</small></div>'+
      '<div class="active-recall-feedback" data-recall-feedback hidden><div class="eyebrow">CHECK</div><p>'+esc(item.answer)+'</p>'+renderPriorNote(prior,index)+'<div class="recall-done-row"><button class="text-link recall-done-btn" type="button" data-recall-done="'+index+'">I’VE CHECKED IT →</button></div></div>'+
    '</article>';
  }).join('');
  root.innerHTML=
    heroHtml+
    guidanceCard+
    (promptCards||'<section class="panel empty"><h2>Recall this concept from memory.</h2><p>This concept needs a little more source material before a recall set can be built.</p><button class="btn primary" type="button" id="confirmRecall">I RECALLED THIS CONCEPT</button></section>')+
    '<section class="revision-rating panel" id="revisionRating" hidden><div class="eyebrow">HOW WELL DID YOU RECALL IT?</div><p>Rate how well you brought the idea back from memory. Your rating and pre-reveal confidence determine when you will revisit it.</p><div class="revision-rating-actions" role="group" aria-label="Recall rating"><button class="btn" type="button" data-revision-rating="again">AGAIN</button><button class="btn" type="button" data-revision-rating="hard">HARD</button><button class="btn" type="button" data-revision-rating="good">GOOD</button><button class="btn primary" type="button" data-revision-rating="easy">EASY</button></div></section>'+
    '<section class="active-recall-complete card" id="activeRecallComplete" hidden></section>';
  const recallCards=Array.from(root.querySelectorAll('[data-recall-card]'));
  const sessionConfidences={};
  const draftKey=ACTIVE_RECALL_DRAFT_PREFIX+k;
  let ratingSubmitted=false;
  const readRecallDraft=()=>{
    try{
      const raw=localStorage.getItem(draftKey);
      if(!raw)return null;
      const data=JSON.parse(raw);
      return data&&typeof data==='object'?data:null;
    }catch(e){return null}
  };
  const savedDraft=readRecallDraft();
  const revealed=new Set(Array.isArray(savedDraft?.revealed)?savedDraft.revealed.map(Number).filter(Number.isInteger):[]);
  const checked=new Set(Array.isArray(savedDraft?.checked)?savedDraft.checked.map(Number).filter(Number.isInteger):[]);
  const hasUnsavedWork=()=>{
    if(ratingSubmitted)return false;
    if(revealed.size>0||checked.size>0)return true;
    return recallCards.some(card=>String(card.querySelector('[data-recall-input]')?.value||'').trim().length>0);
  };
  const saveRecallDraft=()=>{
    if(ratingSubmitted)return;
    const inputs={};
    recallCards.forEach(card=>{
      const index=Number(card.dataset.recallCard);
      const val=String(card.querySelector('[data-recall-input]')?.value||'');
      if(val)inputs[index]=val;
    });
    const dirty=hasUnsavedWork();
    setBeforeUnloadGuard(dirty);
    try{
      if(!dirty){localStorage.removeItem(draftKey);return;}
      localStorage.setItem(draftKey,JSON.stringify({version:1,inputs,revealed:Array.from(revealed).sort((a,b)=>a-b),checked:Array.from(checked).sort((a,b)=>a-b),updatedAt:Date.now()}));
    }catch(e){}
  };
  const clearRecallDraft=()=>{
    try{localStorage.removeItem(draftKey)}catch(e){}
    setBeforeUnloadGuard(false);
  };
  const finishRecall=(silent=false)=>{
    const pNow=getP(k);
    setP(k,{recallCompletedAt:pNow.recallCompletedAt||new Date().toISOString(),learnedAt:pNow.learnedAt||new Date().toISOString(),status:pNow.status==='MASTERED'?'MASTERED':'LEARNING',last:new Date().toISOString()});
    window.NETPSY_ANALYTICS?.trackMilestone?.('active_recall_complete',{unit:String(u.id),topic:String(t.id),micro:String(m.id)});
    const ratingBox=$('#revisionRating');if(ratingBox)ratingBox.hidden=false;
    if(!silent)ratingBox?.scrollIntoView({behavior:'smooth',block:'center'});
  };
  const maybeFinish=(silent=false)=>{if(recallCards.length&&checked.size===recallCards.length)finishRecall(silent)};
  recallCards.forEach(card=>{
    const index=Number(card.dataset.recallCard),check=card.querySelector('[data-recall-check]'),checkRow=card.querySelector('[data-recall-check-row]'),feedback=card.querySelector('[data-recall-feedback]'),done=card.querySelector('[data-recall-done]'),input=card.querySelector('[data-recall-input]'),hint=card.querySelector('[data-confidence-hint]'),confButtons=Array.from(card.querySelectorAll('[data-confidence]')),priorToggle=card.querySelector('[data-prior-toggle]');
    let selectedConfidence='';
    confButtons.forEach(btn=>btn.addEventListener('click',()=>{
      if(btn.disabled)return;
      selectedConfidence=btn.dataset.confidence||'';
      confButtons.forEach(b=>{
        const active=b===btn;
        b.setAttribute('aria-pressed',String(active));
        b.classList.toggle('selected',active);
      });
      if(check)check.disabled=!selectedConfidence;
      if(hint)hint.hidden=Boolean(selectedConfidence);
    }));
    priorToggle?.addEventListener('click',()=>{
      const expanded=priorToggle.getAttribute('aria-expanded')==='true';
      priorToggle.setAttribute('aria-expanded',String(!expanded));
      const body=card.querySelector('#prior-note-'+index);
      if(body)body.hidden=expanded;
    });
    check?.addEventListener('click',()=>{
      if(!selectedConfidence)return;
      const nowIso=new Date().toISOString();
      const trimmed=String(input?.value||'').trim().slice(0,600);
      sessionConfidences[index]=selectedConfidence;
      const pCurrent=getP(k);
      const nextNotes={...(pCurrent.recallNotes&&typeof pCurrent.recallNotes==='object'?pCurrent.recallNotes:{})};
      nextNotes[String(index)]={text:trimmed,confidence:selectedConfidence,at:nowIso};
      setP(k,{recallNotes:nextNotes,last:nowIso});
      if(feedback)feedback.hidden=false;
      if(check)check.hidden=true;
      if(checkRow)checkRow.hidden=true;
      if(hint)hint.hidden=true;
      if(input){input.readOnly=true;input.setAttribute('readonly','true');}
      confButtons.forEach(b=>{b.disabled=true;});
      feedback?.scrollIntoView({behavior:'smooth',block:'center'});
    });
    done?.addEventListener('click',()=>{
      revealed.add(index);
      checked.add(index);
      if(done){done.textContent='✓ CHECKED';done.disabled=true;done.classList.add('is-checked');}
      saveRecallDraft();
      maybeFinish(false);
    });
  });
  setBeforeUnloadGuard(hasUnsavedWork());
  if(recallCards.length&&checked.size===recallCards.length)maybeFinish(true);
  if(!recallCards.length)$('#confirmRecall')?.addEventListener('click',()=>finishRecall(false));
  root.querySelectorAll('[data-revision-rating]').forEach(btn=>btn.addEventListener('click',()=>{
    ratingSubmitted=true;
    clearRecallDraft();
    const rating=btn.dataset.revisionRating;
    const sessionConfidence=summarizeConfidence(Object.values(sessionConfidences));
    const next=scheduleRevision(k,rating,sessionConfidence);
    const updated=getP(k);
    const isMastered=updated.status==='MASTERED';
    const days=isMastered?0:Math.max(1,Number(updated.nextInterval)||Math.round((Date.parse(next)-Date.now())/86400000));
    const nextItem=fromRevision?null:dailySessionNext(k);
    const ratingLabel=rating[0].toUpperCase()+rating.slice(1);
    const confText=confidenceLabel(sessionConfidence);
    let callout='';
    if(updated.calibrationFlag==='overconfident'){
      callout='<div class="calibration-callout overconfident" role="status"><span class="calibration-icon" aria-hidden="true">⚠</span><p>'+esc(confText)+' confidence + '+esc(ratingLabel)+' recall flagged as a blind spot — next revision shortened to '+days+' day'+(days===1?'':'s')+' and mastery deferred until a calibrated recall succeeds.</p></div>';
    }else if(updated.calibrationFlag==='underconfident'){
      callout='<div class="calibration-callout underconfident" role="status"><span class="calibration-icon" aria-hidden="true">ℹ</span><p>'+esc(confText)+' confidence + '+esc(ratingLabel)+' recall marked as fragile — next revision adjusted to '+days+' day'+(days===1?'':'s')+' to reinforce retention.</p></div>';
    }else if(updated.calibrationFlag==='calibrated'&&confText){
      callout='<div class="calibration-callout calibrated" role="status"><p>Calibrated recall ('+esc(confText)+' confidence · '+esc(ratingLabel)+').</p></div>';
    }
    const box=$('#revisionRating');
    if(box)box.innerHTML='<div class="eyebrow">RECALL COMPLETE</div><h3>'+esc(ratingLabel)+(isMastered?' · Mastered':' · next revision in '+days+' day'+(days===1?'':'s'))+'</h3>'+callout;
    const complete=$('#activeRecallComplete');if(!complete)return;
    if(fromRevision){
      complete.innerHTML='<div class="eyebrow">REVISION COMPLETE</div><h2>You’ve finished this revision.</h2><p>This concept has been scheduled according to your rating and calibration.</p><div class="complete-actions"><a class="btn" href="learner.html">CONTINUE LEARNING →</a><a class="btn primary" href="revision.html">NEXT →</a></div>';
    }else if(nextItem){
      const nextDailyHref=microtopicHref(nextItem.u,nextItem.t,nextItem.m,{from:'daily3'});
      complete.innerHTML='<div class="eyebrow">RECALL COMPLETE</div><h2>Ready for the next concept?</h2><p>Move to the next concept in today’s daily set or pause here.</p><div class="complete-actions"><a class="btn primary" href="'+nextDailyHref+'">NEXT DAILY CONCEPT →</a><a class="btn" href="learner.html">FINISH</a></div>';
    }else{
      const dueCount=dueItems().length;
      complete.innerHTML='<div class="eyebrow">RECALL COMPLETE</div><h2>You’ve completed today’s learning.</h2><p>Your concepts are now in the revision cycle. Move straight into today’s practice or revisit due concepts.</p><div class="complete-actions"><a class="btn primary" href="daily-practice.html">START DAILY PRACTICE →</a>'+(dueCount>0?'<a class="btn" href="revision.html">REVISE DUE CONCEPTS →</a>':'')+'<a class="text-link complete-back-link" href="learner.html">BACK TO MY LEARNING</a></div>'+learningAccountPrompt('complete');
    }
    complete.hidden=false;
    complete.scrollIntoView({behavior:'smooth',block:'center'});
  }));
}
function cycleForFallback(date){
  const july=date.getMonth()===6;
  return {label:(july?'July ':'December ')+date.getFullYear()+' cycle',dateLabel:july?'1 July '+date.getFullYear():'1 December '+date.getFullYear()};
}
function renderNetCountdown(summary=progressSummary()){
  const root=$('#netCountdown');
  if(!root)return;
  const coverage=summary.coverage||0,total=summary.total||0,started=summary.started||0;
  const draw=(cfg)=>{
    const profile=getAdaptiveProfile();
    const exam=getExamTargetInfo(profile,cfg||EXAM_SCHEDULE_CACHE);
    const pace=computeExamPace(exam,summary,profile);
    root.innerHTML='<div class="net-countdown-inner"><div class="exam-status-head"><div class="eyebrow">EXAM READINESS</div><span>UGC NET PSYCHOLOGY</span></div><div class="net-countdown-copy"><div class="eyebrow">NEXT UGC NET</div><strong>'+exam.daysLeft+' <span>DAYS TO GO</span></strong><p>'+esc(exam.cycleLabel)+' · '+esc(exam.statusText)+': '+esc(exam.dateText)+'</p></div><div class="syllabus-coverage"><div class="eyebrow">SYLLABUS COVERAGE</div><strong>'+coverage+'%</strong><div class="coverage-bar"><i style="width:'+coverage+'%"></i></div><span>'+started+' of '+total+' micro-topics started</span></div><div class="countdown-pace-row"><div class="countdown-pace-info"><span>Pace needed: <b>'+pace.requiredPerDay+' concepts/day</b> ('+pace.unmastered+' unmastered)</span><span class="adaptive-pace-pill '+(pace.onTrack?'on-track':'behind')+'">'+esc(pace.statusLabel)+'</span></div><div class="adaptive-pace-segmented" role="group" aria-label="Daily study load">'+ADAPTIVE_TARGETS.map(n=>'<button type="button" class="adaptive-pace-btn'+(pace.dailyTarget===n?' active':'')+'" data-countdown-pace="'+n+'" aria-pressed="'+(pace.dailyTarget===n?'true':'false')+'">'+n+' / day</button>').join('')+'</div></div></div>';
    root.querySelectorAll('[data-countdown-pace]').forEach(btn=>btn.addEventListener('click',()=>{
      setDailyTarget(Number(btn.dataset.countdownPace));
      draw(cfg);
    }));
  };
  loadExamSchedule().then(cfg=>{
    draw(cfg);
    clearInterval(window.__netCountdownTimer);
    window.__netCountdownTimer=setInterval(()=>draw(cfg),60000);
  }).catch(()=>draw(null));
}
function quickLearnFallbackHref(item){
  if(item&&item.unit!=null&&item.topic!=null&&item.micro!=null&&String(item.unit).trim()!==''&&String(item.topic).trim()!==''&&String(item.micro).trim()!==''){
    try{return microtopicHref({id:item.unit},{id:item.topic},{id:item.micro});}catch(e){}
  }
  return 'learn.html';
}
function safeQuickLearnHref(rawHref,fallbackHref='learn.html'){
  if(typeof rawHref!=='string')return fallbackHref;
  const trimmed=rawHref.trim();
  if(!trimmed||trimmed.startsWith('//')||/[\u0000-\u001f\u007f\s"'<>\\]/.test(trimmed))return fallbackHref;
  if(/^https:\/\//i.test(trimmed)){
    try{
      const parsed=new URL(trimmed);
      if(parsed.protocol==='https:')return parsed.href;
    }catch(e){}
    return fallbackHref;
  }
  if(/^[a-z0-9-]+\.html(?:[?#][^\s"'<>\\]*)?$/i.test(trimmed))return trimmed;
  return fallbackHref;
}
function quickLearnItem(){
  const pool=CONTENT_POOLS.quickLearn;
  const canonicalKeys=new Set(syllabusItems().map(x=>x.k));
  const bank=pool&&typeof pool==='object'
    ? Object.values(pool).filter(x=>x&&x.id&&x.unit!=null&&x.topic!=null&&x.micro!=null&&canonicalKeys.has(key(x.unit,x.topic,x.micro)))
    : [];
  const fallback=CONTENT_POOLS.homeLearning?.quick_learn;
  if(!bank.length&&fallback?.id){
    return {...fallback,category:fallback.category||fallback.angle||'CONCEPT',href:safeQuickLearnHref(fallback.href,quickLearnFallbackHref(fallback))};
  }
  if(!bank.length)return null;
  const keyName='netPsychQuickLearnCycle';let cycle={seen:[],cycle:0};
  try{const stored=JSON.parse(localStorage.getItem(keyName)||'null');if(stored&&Array.isArray(stored.seen))cycle={seen:stored.seen,cycle:Number(stored.cycle)||0}}catch(e){}
  const validIds=new Set(bank.map(x=>x.id));
  const prevLast=cycle.seen[cycle.seen.length-1];
  let seen=cycle.seen.filter(id=>validIds.has(id));
  let unseen=bank.filter(x=>!seen.includes(x.id));
  if(!unseen.length){cycle={seen:[],cycle:cycle.cycle+1};seen=[];unseen=bank.slice()}
  const now=Date.now(),progressByKey=new Map();
  const progressFor=k=>{if(!progressByKey.has(k))progressByKey.set(k,getP(k));return progressByKey.get(k)};
  const isDue=k=>{const p=progressFor(k);return Boolean(p.next&&Date.parse(p.next)<=now)};
  const isWeak=k=>{
    const p=progressFor(k);
    if(p.lastRating==='again'||p.lastRating==='hard'||p.rating==='again'||p.rating==='hard')return true;
    const hist=Array.isArray(p.mcqHistory)?p.mcqHistory:[];
    if(!hist.length)return false;
    return hist.filter(x=>x&&x.correct===true).length/hist.length<0.6;
  };
  const isStarted=k=>isStartedProgress(progressFor(k));
  const cardKey=x=>key(x.unit,x.topic,x.micro);
  const dueCards=unseen.filter(x=>isDue(cardKey(x)));
  const weakCards=dueCards.length?[]:unseen.filter(x=>isWeak(cardKey(x)));
  const startedCards=(dueCards.length||weakCards.length)?[]:unseen.filter(x=>isStarted(cardKey(x)));
  const candidates=dueCards.length?dueCards:weakCards.length?weakCards:startedCards.length?startedCards:unseen;
  let poolItems=candidates.filter(x=>x.id!==prevLast);if(!poolItems.length)poolItems=candidates;
  const item=poolItems[Math.floor(Math.random()*poolItems.length)];seen=[...seen,item.id];
  try{localStorage.setItem(keyName,JSON.stringify({cycle:cycle.cycle,seen}))}catch(e){}
  return {...item,category:item.category||item.angle||'CONCEPT',href:safeQuickLearnHref(item.href,quickLearnFallbackHref(item))};
}
function renderQuickLearn(){
  const quick=quickLearnItem(),quickBox=$('#quickLearn');
  if(quickBox&&quick){
    quickBox.textContent='';
    const card=document.createElement('section');card.className='quick-learn-card';
    const top=document.createElement('div');top.className='quick-learn-top';
    const eyebrow=document.createElement('div');eyebrow.className='eyebrow';eyebrow.textContent='QUICK LEARN';
    const type=document.createElement('span');type.className='quick-learn-type';type.textContent=String(quick.category??'');
    top.appendChild(eyebrow);top.appendChild(type);
    const body=document.createElement('div');body.className='quick-learn-body';
    const heading=document.createElement('h3');heading.textContent=String(quick.title??'');
    const copy=document.createElement('p');copy.textContent=String(quick.explanation??'');
    body.appendChild(heading);body.appendChild(copy);
    if(quick.visual!=null&&String(quick.visual).trim()){
      const visual=document.createElement('p');visual.className='quick-learn-secondary';visual.textContent=String(quick.visual);
      body.appendChild(visual);
    }
    const link=document.createElement('a');link.className='quick-learn-link';
    link.setAttribute('href',safeQuickLearnHref(quick.href,quickLearnFallbackHref(quick)));
    link.textContent='Explore this concept →';
    card.appendChild(top);card.appendChild(body);card.appendChild(link);
    quickBox.appendChild(card);
  }
  const quickId=quick?.id||'';
  updateHomeDecisionQuickLearn(quickId);
  return quickId;
}
function renderQuickLearnCard(item){
  const quickBox=$('#quickLearn');
  if(!quickBox||!item)return;
  quickBox.innerHTML='<section class="quick-learn-card"><div class="quick-learn-top"><div class="eyebrow">QUICK LEARN</div><span class="quick-learn-type">'+esc(item.category)+'</span></div><div class="quick-learn-body"><h3>'+esc(item.title)+'</h3><p>'+esc(item.explanation)+'</p>'+(item.visual||'')+'</div><a class="quick-learn-link" href="'+esc(item.href)+'">Explore this concept →</a></section>';
}
function home(){
  const started=startedMicrotopics().sort((a,b)=>new Date(getP(b.k).lastRevision||getP(b.k).last||0)-new Date(getP(a.k).lastRevision||getP(a.k).last||0));
  const practiceActivity=Array.isArray(state()._practiceHistory)&&state()._practiceHistory.length>0;
  const hasStarted=started.length>0||practiceActivity,hero=$('#homeHero'),resume=started[0],summary=progressSummary();
  const continueHref='learner.html';
  const startHref=dailyStartHref();
  if(hasStarted){
    hero.innerHTML='<div class="hero-kicker"><div class="eyebrow">YOUR NEXT STEP</div></div><h1>KEEP BUILDING KNOWLEDGE YOU CAN RECALL.</h1><p>Learn at your own pace, strengthen recall, revise at the right time, and practice what you know.</p><div class="hero-actions"><a class="hero-cta" href="'+continueHref+'"><span>CONTINUE LEARNING</span><b>→</b></a></div>';
  }else{
    hero.innerHTML='<div class="hero-kicker"><div class="eyebrow">UGC NET PSYCHOLOGY</div></div><h1>LEARN. RECALL. REVISE.<br>PRACTICE.</h1><p>Learn the concept. Check your recall. Revise it at the right time. Practice when you are ready.</p><div class="hero-actions"><a class="hero-cta" href="'+startHref+'"><span>START LEARNING</span></a></div>';
  }
  // Apply owner-approved homepage copy from Site Studio; learning actions and progress logic remain code-controlled.
  fetch('./data/site-studio.json?v='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(cfg=>{const s=cfg?.site;if(!s)return;const kicker=hero.querySelector('.eyebrow'),heading=hero.querySelector('h1'),description=hero.querySelector('p'),cta=hero.querySelector('.hero-cta');if(kicker&&s.home_hero_kicker)kicker.textContent=s.home_hero_kicker;if(description&&s.home_hero_description)description.textContent=s.home_hero_description;if(!hasStarted&&heading&&s.home_hero_title)heading.textContent=s.home_hero_title;if(!hasStarted&&cta){const label=cta.querySelector('span');if(label&&s.home_hero_cta_label)label.textContent=s.home_hero_cta_label;const url=String(s.home_hero_cta_url||'start.html');if(/^https:\/\//i.test(url)||/^[a-z0-9-]+\.html(?:[?#].*)?$/i.test(url))cta.href=url;}}).catch(()=>{});
  renderNetCountdown(summary);
  const dueCount=dueItems().length;
  const cards={learn:'<a class="daily-focus-card" href="daily3.html"><strong>LEARN</strong><span>→</span></a>',practice:'<a class="daily-focus-card" href="daily-practice.html"><strong>PRACTICE</strong><span>→</span></a>',revision:'<a class="daily-focus-card daily-focus-revision" href="revision.html" aria-label="Revise '+dueCount+' concepts due now"><strong>REVISE <small>'+dueCount+' DUE</small></strong><span>→</span></a>'};
  const sequence=[cards.learn,cards.revision,cards.practice];
  $('#today').innerHTML='<section class="study-focus study-focus-enhanced"><div class="study-focus-main"><div class="eyebrow">YOUR DAILY LEARNING</div><p>Choose the next useful action: learn something new, revisit what is due, or test what you know.</p></div><div class="study-focus-actions daily-focus-actions">'+sequence.join('')+'</div></section>';
  renderQuickLearn();
}
function daily3(){
  document.title='Daily Learning — UGC NET Psychology';
  const root=$('#daily3App');
  if(!root)return;
  const draw=()=>{
    const profile=getAdaptiveProfile();
    const target=profile.dailyTarget;
    const exam=getExamTargetInfo(profile);
    const pace=computeExamPace(exam,progressSummary(),profile);
    const session=buildAdaptiveDailyQueue(target,false);
    if(!session.length){
      root.innerHTML='<section class="panel empty"><h2>No concepts available</h2><p>Choose a topic from Learn when you are ready to continue.</p></section>';
      return;
    }
    const unitMap=new Map(unitAnalytics().map(a=>[Number(a.id),a]));
    const wordMap={3:'three',5:'five',8:'eight'};
    const headingCount=wordMap[target]||String(target);
    root.innerHTML='<section class="page-hero daily3-hero"><div class="eyebrow">DAILY ADAPTIVE LEARNING</div><h1>Learn '+headingCount+' concepts today.</h1><p>Weakness-prioritized from your diagnostic, unit accuracy, overdue revisions, and syllabus weight. Pace needed: <b>'+pace.requiredPerDay+' concepts/day</b> ('+pace.daysLeft+' days left).</p><div class="daily3-pace-bar"><span class="adaptive-pace-pill '+(pace.onTrack?'on-track':'behind')+'">'+esc(pace.statusLabel)+'</span><div class="adaptive-pace-segmented" role="group" aria-label="Daily study load">'+ADAPTIVE_TARGETS.map(n=>'<button type="button" class="adaptive-pace-btn'+(target===n?' active':'')+'" data-daily3-pace="'+n+'" aria-pressed="'+(target===n?'true':'false')+'">'+n+' / day</button>').join('')+'</div></div></section>'+
      '<section class="daily3-list">'+session.map((x,i)=>{
        const p=getP(x.k);
        const done=!!p.recallCompletedAt||p.status==='MASTERED';
        const ua=unitMap.get(Number(x.u.id));
        const href=microtopicHref(x.u,x.t,x.m);
        return '<article class="daily3-item card"><div class="daily3-number">'+String(i+1).padStart(2,'0')+'</div><div class="daily3-copy"><div class="eyebrow">UNIT '+x.u.id+(partForTopic(x.u,x.t)?' · PART '+esc(partForTopic(x.u,x.t).id):'')+' · TOPIC '+x.t.id+(ua?.reason?' · '+esc(ua.reason):'')+'</div><h2>'+esc(x.m.title)+'</h2><p>'+esc(x.t.title)+'</p></div>'+(done?'<a class="btn primary" href="'+href+'">COMPLETED ✓</a>':'<a class="btn primary" href="'+href+'">START LEARNING</a>')+'</article>';
      }).join('')+'</section>'+
      '<section class="panel daily3-note"><b>Adaptive daily queue ('+target+' concepts/day).</b><span>Concepts are selected from your highest-priority units. Change your daily study load anytime above or adjust your target exam date in <a class="text-link" href="start.html">Adaptive Setup</a>.</span></section>';
    root.querySelectorAll('[data-daily3-pace]').forEach(btn=>btn.addEventListener('click',()=>{
      setDailyTarget(Number(btn.dataset.daily3Pace));
      draw();
    }));
  };
  draw();
}
function nextLink(){const ps=state(),due=all().find(x=>ps[x.k]?.next&&new Date(ps[x.k].next)<=new Date());if(due)return microtopicHref(due.u,due.t,due.m);const started=all().find(x=>ps[x.k]?.status&&ps[x.k].status!=='NEW');if(started)return microtopicHref(started.u,started.t,started.m);return 'unit.html?id=1'}
function dueItems(){const now=Date.now(),source=CONTENT_POOLS.microtopics?all():syllabusItems();return source.filter(x=>{const at=Date.parse(getP(x.k).next||'');return Number.isFinite(at)&&at<=now}).sort((a,b)=>Date.parse(getP(a.k).next)-Date.parse(getP(b.k).next))}
function resolveQuestionMicroKey(q){
  if(!q||typeof q!=='object')return '';
  if(q.unit==null||q.topic==null||q.micro==null)return '';
  const u=String(q.unit).trim(),t=String(q.topic).trim(),m=String(q.micro).trim();
  if(!u||!t||!m)return '';
  const mappedKey=key(u,t,m);
  return syllabusItems().some(x=>x.k===mappedKey)?mappedKey:'';
}
function isMasteredProgress(p,revisionCount=Number(p?.revisionCount)||0){
  return Boolean(p&&p.learnedAt&&p.recallCompletedAt&&(p.mcqHistory||[]).some(item=>item.correct===true)&&revisionCount>=2);
}
function recordPracticeAnswer(q,wasCorrect,source='practice',options={}){
  const s=state(),at=options.at||new Date().toISOString(),correct=Boolean(wasCorrect);
  const questionId=q?.id!=null&&String(q.id).trim()!==''?String(q.id):null;
  const globalEntry={correct,at,source};
  if(questionId!=null)globalEntry.questionId=questionId;
  s._practiceHistory=[...(s._practiceHistory||[]),globalEntry].slice(-200);
  const mappedKey=resolveQuestionMicroKey(q);
  if(mappedKey){
    const current=s[mappedKey]||{status:'NEW',stage:0,lastCompletedStage:-1};
    const mcqHistory=[...(current.mcqHistory||[]),{correct,at,questionId,source}].slice(-50);
    const nextRecord={...current,mcqHistory};
    if(isMasteredProgress(nextRecord)){
      nextRecord.status='MASTERED';
      nextRecord.next=null;
      nextRecord.nextInterval=null;
    }
    s[mappedKey]=nextRecord;
  }
  if(options.persist!==false)save(s);
  return mappedKey;
}
function scheduleRevision(k,rating='initial',confidence=null){
  const p=getP(k),now=new Date(),history=Array.isArray(p.revisionHistory)?p.revisionHistory.slice(-20):[];
  const [unit,topic,micro]=String(k||'').split('-');
  if(rating==='initial'){
    const next=new Date(now.getTime()+86400000);
    setP(k,{next:next.toISOString(),nextInterval:1,revisionCount:Number(p.revisionCount)||0,revisionStartedAt:p.revisionStartedAt||now.toISOString(),revisionHistory:history});
    window.NETPSY_ANALYTICS?.trackMilestone?.('revision_scheduled',{unit,topic,micro,rating:'initial',mastered:false});
    return next;
  }
  const conf=['low','medium','high'].includes(confidence)?confidence:null;
  const count=(Number(p.revisionCount)||0)+1,previous=Math.max(1,Number(p.nextInterval)||1);
  let days=1;
  if(rating==='hard')days=Math.max(2,Math.round(previous*1.5));
  if(rating==='good')days=count===1?3:Math.max(4,Math.round(previous*2));
  if(rating==='easy')days=count===1?7:Math.max(7,Math.round(previous*2.5));
  let calibrationFlag=conf?'calibrated':(p.calibrationFlag||null);
  if(conf==='high'&&(rating==='again'||rating==='hard')){
    calibrationFlag='overconfident';
    days=Math.min(days,rating==='again'?1:2);
  }else if(conf==='low'&&(rating==='good'||rating==='easy')){
    calibrationFlag='underconfident';
    days=Math.max(2,Math.round(days*0.75));
  }
  const calibrationAllowsMastery=calibrationFlag!=='overconfident'&&calibrationFlag!=='underconfident';
  const mastered=Boolean((rating==='good'||rating==='easy')&&isMasteredProgress(p,count)&&calibrationAllowsMastery);
  const next=mastered?null:new Date(now.getTime()+days*86400000);
  const entry={rating,at:now.toISOString(),interval:mastered?0:days};
  if(conf){entry.confidence=conf;entry.calibrationFlag=calibrationFlag;}
  const patch={next:next?next.toISOString():null,nextInterval:mastered?null:days,revisionCount:count,lastRevision:now.toISOString(),lastRating:rating,rating,status:mastered?'MASTERED':'RETENTION',revisionHistory:[...history,entry].slice(-20),last:now.toISOString()};
  if(conf){patch.lastConfidence=conf;patch.calibrationFlag=calibrationFlag;}
  setP(k,patch);
  window.NETPSY_ANALYTICS?.trackMilestone?.('revision_scheduled',{unit,topic,micro,rating:String(rating),mastered});
  return next;
}
function recordPracticeAttempt(q,wasCorrect,source='practice',at=new Date().toISOString()){
  const ref=mappedSyllabusRef(q);
  const questionId=questionIdOf(q);
  const correct=Boolean(wasCorrect);
  const entry={
    questionId:questionId||null,
    unit:q?.unit??null,
    topic:q?.topic??null,
    micro:q?.micro??null,
    key:ref?ref.k:null,
    correct,
    at,
    source
  };
  const s=state();
  s._practiceHistory=[...(Array.isArray(s._practiceHistory)?s._practiceHistory:[]),entry].slice(-500);
  save(s);
  if(ref){
    const p=getP(ref.k);
    setP(ref.k,{mcqHistory:[...(Array.isArray(p.mcqHistory)?p.mcqHistory:[]),{questionId:questionId||null,key:ref.k,correct,at,source}].slice(-50)});
    if(!correct){
      scheduleRevision(ref.k,'initial');
    }
  }
  return entry;
}
function buildMissedConceptsList(questions,answers){
  const byKey=new Map();
  const now=Date.now();
  questions.forEach((q,i)=>{
    const rec=answers[i];
    if(!rec||rec.correct)return;
    const ref=mappedSyllabusRef(q);
    if(!ref)return;
    if(byKey.has(ref.k)){
      byKey.get(ref.k).missedCount+=1;
      return;
    }
    const p=getP(ref.k);
    const nextMs=p.next?Date.parse(p.next):NaN;
    const dueNow=Number.isFinite(nextMs)&&nextMs<=now;
    byKey.set(ref.k,{
      ...ref,
      href:microtopicHref(ref.u,ref.t,ref.m),
      missedCount:1,
      scheduleNote:dueNow?'Due for revision now':'Scheduled for tomorrow'
    });
  });
  return Array.from(byKey.values());
}
function renderRemediationPanel(missedConcepts){
  if(!missedConcepts.length)return '';
  const count=missedConcepts.length;
  const heading=count===1?'Strengthen this concept next.':'Strengthen these '+count+' concepts next.';
  const items=missedConcepts.map(item=>
    '<div class="practice-remediation-item">'+
      '<div class="practice-remediation-copy">'+
        '<p class="practice-remediation-unit">Unit '+esc(item.u.id)+' · '+esc(item.u.title)+'</p>'+
        '<h3>'+esc(item.m.title)+'</h3>'+
        '<p class="practice-remediation-schedule">'+esc(item.scheduleNote)+(item.missedCount>1?' · '+item.missedCount+' questions missed':'')+'</p>'+
      '</div>'+
      '<a class="btn practice-remediation-link" href="'+item.href+'">OPEN CONCEPT →</a>'+
    '</div>'
  ).join('');
  return '<section class="practice-remediation card" id="missedConceptsPanel">'+
    '<div class="eyebrow">MISSED CONCEPTS · ADDED TO REVISION</div>'+
    '<h2>'+heading+'</h2>'+
    '<p class="practice-remediation-intro">Each missed mapped question has been added to your spaced revision schedule.</p>'+
    '<div class="practice-remediation-list">'+items+'</div>'+
  '</section>';
}
function renderPracticeReviewSection(questions,answers,introCopy){
  const review=questions.map((q,i)=>{
    const record=answers[i],opts=q.options||q.o||[],answer=Number.isInteger(q.answer)?q.answer:0,chosen=record?record.chosen:null;
    const selectedText=chosen==null?'Not answered':String.fromCharCode(65+chosen)+'. '+opts[chosen];
    const correctText=String.fromCharCode(65+answer)+'. '+opts[answer];
    const status=record?.correct?'correct':'incorrect';
    return '<article class="practice-review-item"><div class="practice-review-head"><span class="eyebrow">QUESTION '+(i+1)+'</span><span class="practice-review-status '+status+'">'+(record?.correct?'CORRECT':record?'REVIEW':'NOT ANSWERED')+'</span></div>'+structuredQuestionHTML(q)+'<div class="practice-review-answers"><p><b>Your answer:</b> '+esc(selectedText)+'</p><p><b>Correct answer:</b> '+esc(correctText)+'</p></div><div class="practice-review-explanation"><span class="eyebrow">EXPLANATION</span><p>'+esc(contextualExplanation(q))+'</p></div></article>';
  }).join('');
  return '<section class="practice-review"><div class="practice-review-intro"><div class="eyebrow">REVIEW</div><h2>Now learn from the questions.</h2><p>'+esc(introCopy)+'</p></div>'+review+'</section>';
}
function interleaveBy(list,keyFn,limit){const buckets=new Map();for(const item of list){const key=keyFn(item);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(item)}const out=[];while(out.length<limit&&buckets.size){for(const [key,bucket] of [...buckets]){const item=bucket.shift();if(item)out.push(item);if(!bucket.length)buckets.delete(key);if(out.length===limit)break}}return out}
function dailyPracticeScopeCopy(scope,total){
  const n=total||scope?.total||10;
  const focused=Number(scope?.focusedCount)||0;
  const backfill=Math.max(0,n-focused);
  if(focused===0){
    return 'Balanced starter set: 0 of '+n+' questions from studied concepts yet. Today’s set samples across units and will adapt automatically once you start studying concepts.';
  }
  const sources=[];
  if(scope?.hasDaily3)sources.push('today’s Daily Learning');
  if(Array.isArray(scope?.unitIds)&&scope.unitIds.length){
    sources.push(scope.unitIds.length===1?'Unit '+scope.unitIds[0]:'Units '+scope.unitIds.slice(0,3).join(', ')+(scope.unitIds.length>3?'+':''));
  }
  const sourceLabel=sources.length?sources.join(' and '):'your studied concepts';
  if(backfill===0){
    return 'Focused on your studied concepts: all '+n+' of '+n+' questions come from '+sourceLabel+'.';
  }
  return 'Focused on your studied concepts: '+focused+' of '+n+' questions from '+sourceLabel+', plus '+backfill+' mixed review '+(backfill===1?'question':'questions')+'.';
}
function dailyPracticeScopeBannerHTML(scope,total){
  return '<div class="daily-scope-callout" role="status"><span class="daily-scope-icon" aria-hidden="true">i</span><p>'+esc(dailyPracticeScopeCopy(scope,total))+'</p></div>';
}
function dailyPractice(){
  const root=$('#dailyPracticeApp');if(!root)return;
  const now=new Date(),todayKey=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  const allQuestions=PRACTICE_QUESTIONS.slice();
  const currentSeed=dailyPracticeSeed(todayKey);
  let stored=null;try{stored=JSON.parse(localStorage.getItem('netPsychDailyPractice')||'null')}catch{stored=null}
  let questions=stored&&stored.date===todayKey&&Number(stored.seed)===currentSeed&&Array.isArray(stored.ids)?stored.ids.map(id=>allQuestions.find(q=>String(q.id)===String(id))).filter(Boolean):[];
  if(questions.length!==10){questions=selectWeightedQuestions(allQuestions,{limit:10,focus:'adaptive',seed:currentSeed,groupingKey:'unit'});try{localStorage.setItem('netPsychDailyPractice',JSON.stringify({date:todayKey,seed:currentSeed,ids:questions.map(q=>q.id)}))}catch{}}
  const startKey='netPsychDailyPracticeStarted',alreadyStarted=(()=>{try{return localStorage.getItem(startKey)===todayKey}catch{return false}})();
  root.innerHTML='<section class="page-hero daily-practice-hero"><div class="eyebrow">DAILY PRACTICE</div><h1>Before you practice</h1><p>Today’s 10 questions adapt to your missed questions, due revisions, and studied concepts. Practice helps you use knowledge rather than simply recognise it.</p></section><section id="dailyPracticeSession"></section>';
  let current=0,ended=false,correctCount=0,answers={};
  const renderComplete=()=>{
    ended=true;
    const percent=questions.length?Math.round(correctCount/questions.length*100):0;
    const missedConcepts=buildMissedConceptsList(questions,answers);
    const continueHref=missedConcepts[0]?.href||'learner.html';
    const summaryText=missedConcepts.length
      ? missedConcepts.length+' missed '+(missedConcepts.length===1?'concept was':'concepts were')+' automatically added to your Revision schedule.'
      : correctCount===questions.length
        ? 'You answered every question correctly. Keep reinforcing these ideas through spaced revision.'
        : 'Now review the explanations. Focus on the concepts behind the questions you missed or found difficult.';
    const remediationPanel=renderRemediationPanel(missedConcepts);
    const reviewSection=renderPracticeReviewSection(questions,answers,'Your explanations are shown after the full daily set is complete.');
    $('#dailyPracticeSession').innerHTML='<section class="practice-complete card"><div class="eyebrow">DAILY PRACTICE COMPLETE</div><h2>You completed today’s check.</h2><p class="practice-score">'+correctCount+' of '+questions.length+' correct · '+percent+'%</p><p>'+esc(summaryText)+'</p><div class="complete-actions"><a class="btn primary" href="'+continueHref+'">CONTINUE LEARNING →</a><a class="btn" href="daily-practice.html">PRACTICE AGAIN</a></div></section>'+remediationPanel+learningAccountPrompt('practice')+reviewSection;
  };
  const renderQuestion=()=>{if(ended)return;const q=questions[current];let answered=Boolean(answers[current]);$('#dailyPracticeSession').innerHTML='<section class="practice-session card"><div class="session-head"><div><div class="eyebrow">DAILY PRACTICE</div><h2 id="dailySessionTitle">Question '+(current+1)+' of '+questions.length+'</h2></div><a class="text-link" href="daily3.html">Back to Daily Learning</a></div><div class="session-progress"><i style="width:'+(((current+1)/questions.length)*100)+'%"></i></div><div class="session-questions">'+mcqHTML(q,0,'DAILY PRACTICE',false)+'</div><div class="session-navigation"><button class="btn" id="dailyPrev" type="button"'+(current===0?' disabled':'')+'>← PREVIOUS</button><button class="btn primary" id="dailyNext" type="button"'+(answered?'':' disabled')+'>'+(current===questions.length-1?'FINISH PRACTICE':'NEXT QUESTION')+'</button></div></section>';
    const card=$('#dailyPracticeSession .mcq'),nextBtn=$('#dailyNext'),prevBtn=$('#dailyPrev');if(answered)card.querySelectorAll('.mcq-option').forEach(b=>b.disabled=true);
    wireFeedbackForms($('#dailyPracticeSession'));
    card.querySelectorAll('.mcq-option').forEach(btn=>btn.onclick=()=>{if(answered||ended)return;answered=true;const chosen=+btn.dataset.a,answer=+card.dataset.answer,wasCorrect=chosen===answer;answers[current]={chosen,correct:wasCorrect};if(wasCorrect)correctCount++;card.querySelectorAll('.mcq-option').forEach(b=>b.disabled=true);nextBtn.disabled=false});
    prevBtn.onclick=()=>{if(current<=0)return;current--;renderQuestion();window.scrollTo({top:0,behavior:'smooth'})};
    nextBtn.onclick=()=>{if(ended||!answers[current])return;if(current<questions.length-1){current++;renderQuestion();window.scrollTo({top:0,behavior:'smooth'})}else{const finishedAt=Date.now();questions.forEach((q,i)=>{if(!answers[i])return;recordPracticeAttempt(q,Boolean(answers[i].correct),'daily',new Date(finishedAt+i).toISOString())});renderComplete();window.scrollTo({top:0,behavior:'smooth'})}};
  };
  if(!alreadyStarted){$('#dailyPracticeSession').innerHTML='<section class="practice-brief card">'+(DAILY_PRACTICE_SCOPE?dailyPracticeScopeBannerHTML(DAILY_PRACTICE_SCOPE,questions.length):'')+'<div><div class="eyebrow">WHY THIS EXERCISE?</div><h2>Use what you know.</h2><p>Read each question carefully, think before choosing, eliminate options when useful, and commit to your best answer. Mistakes are feedback—not a reason to stop.</p></div><div><div class="eyebrow">AFTER THE '+questions.length+' QUESTIONS</div><p>Review the explanations, identify the concepts behind your errors, and return to those concepts through learning or revision.</p></div><button class="btn primary" id="startDailyPractice" type="button">START TODAY’S PRACTICE →</button></section>';$('#startDailyPractice').onclick=()=>{try{localStorage.setItem(startKey,todayKey)}catch{};renderQuestion();};return}
  renderQuestion();
}
function unitPage(){
  const targetUnitId=Q.get('id')??Q.get('unit')??document.body?.dataset?.unit??1;
  const u=units().find(x=>String(x.id)===String(targetUnitId));
  if(!u)return $('#unitPage').innerHTML='<div class="panel empty">Unit not found.</div>';
  document.title=`Unit ${u.id}: ${u.title} — UGC NET Psychology`;
  const pos=units().findIndex(x=>String(x.id)===String(u.id)),prev=units()[pos-1],next=units()[pos+1];
  const prevLink=prev?`<a href="unit.html?id=${encodeURIComponent(prev.id)}">← Previous</a>`:'<span class="disabled">← Previous</span>';
  const nextLink=next?`<a href="unit.html?id=${encodeURIComponent(next.id)}">Next →</a>`:'<span class="disabled">Next →</span>';
  const explored=u.topics.reduce((n,t)=>n+t.microtopics.filter(m=>{const p=getP(key(u.id,t.id,m.id));return !!p.learnedAt||!!p.recallCompletedAt}).length,0);
  const availableCount=u.topics.reduce((n,t)=>n+t.microtopics.filter(m=>microAvailable(u,t,m)).length,0);
  const topicCard=t=>{
    const total=t.microtopics.length,available=t.microtopics.filter(m=>microAvailable(u,t,m)).length,done=t.microtopics.filter(m=>isStartedProgress(getP(key(u.id,t.id,m.id)))).length;
    const meta='<div class="topic-card-meta"><span class="eyebrow">TOPIC '+esc(t.id)+'</span><span class="topic-progress">'+available+' of '+total+' concepts available</span>'+yieldBadgeHTML(t,{compact:true})+'</div>';
    const body='<h3>'+esc(t.title)+'</h3>';
    if(!available)return '<article class="topic-card content-unavailable">'+meta+body+'<span class="content-status-badge">COMING SOON</span></article>';
    return '<a class="topic-card" href="topic.html?unit='+encodeURIComponent(u.id)+'&topic='+encodeURIComponent(t.id)+'">'+meta+body+'<span class="content-status-badge available">'+done+' explored · OPEN TOPIC →</span></a>';
  };
  const topicContent=unitParts(u).length?unitParts(u).map(part=>`<section class="unit-part-section panel"><div class="eyebrow">PART ${esc(part.id)}</div><h2>${esc(part.title)}</h2><p>${esc(part.description||'Focused learning section within this unit.')}</p><div class="topic-grid">${u.topics.filter(t=>part.topic_ids?.map(String).includes(String(t.id))).map(topicCard).join('')}</div></section>`).join(''):`<div class="topic-grid">${u.topics.map(topicCard).join('')}</div>`;
  $('#unitPage').innerHTML=`<div class="breadcrumbs"><a href="learn.html">Learn</a><span>›</span><span>Unit ${esc(u.id)}</span></div><section class="page-hero unit-hero"><h1>${esc(u.title)}</h1><p>${esc(u.description||'Build your understanding of this unit and connect its topics into a clear exam-ready framework.')}</p><div class="unit-progress"><strong>${explored} of ${countMicro(u)} concepts learned</strong>${unitParts(u).length?`<span>${unitParts(u).length} parts</span>`:''}</div>${availableCount===0?'<div class="unit-content-status" role="status"><strong>CONTENT COMING SOON</strong><span>Study content for this unit is currently being prepared.</span></div>':''}</section><div class="unit-navigation"><a class="unit-nav-prev" href="${prev?`unit.html?id=${encodeURIComponent(prev.id)}`:'#'}">← Previous</a><a class="unit-nav-all" href="learn.html">All units</a><a class="unit-nav-next" href="${next?`unit.html?id=${encodeURIComponent(next.id)}`:'#'}">Next →</a></div>${topicContent}`;
}
function topicPage(){
  const {u,t}=find();
  if(!u||!t)return $('#topicPage').innerHTML='<div class="panel empty">Topic not found.</div>';
  document.title=`${t.title} — UGC NET Psychology`;
  const topicItems=microtopicItems(u,t);
  const progress=()=>{const ps=topicItems.map(m=>getP(key(u.id,t.id,m.id))),learned=ps.filter(p=>p.learnedAt||p.recallCompletedAt).length,mastered=ps.filter(p=>p.status==='MASTERED').length,due=ps.filter(p=>p.next&&Date.parse(p.next)<=Date.now()).length;return {started:learned,mastered,due,total:topicItems.length,percent:topicItems.length?Math.round(learned/topicItems.length*100):0}};
  const availableItems=()=>topicItems.filter(m=>microAvailable(u,t,m));
  const firstOpen=()=>{const items=availableItems(),ps=items.map(m=>getP(key(u.id,t.id,m.id)));return items.find((m,i)=>ps[i].status==='NEW'||(ps[i].next&&new Date(ps[i].next)<=new Date()))||items[0]};
  const render=filter=>{
    const s=progress(),pinned=firstOpen();
    const list=topicItems.filter(m=>{const p=getP(key(u.id,t.id,m.id));if(filter==='new')return p.status==='NEW';if(filter==='learning')return p.status==='LEARNING'||p.status==='RETENTION';if(filter==='mastered')return p.status==='MASTERED';if(filter==='due')return p.next&&new Date(p.next)<=new Date();return true});
    const cards=list.map(m=>{
      const p=getP(key(u.id,t.id,m.id)),available=microAvailable(u,t,m),concept=(String(m.content_notes||'').trim().split(/\n\s*\n/)[0]||m.title),kp=bullets(m.content_notes).slice(1,6),qCount=questionCountFor(u.id,t.id,m.id),due=p.next&&new Date(p.next)<=new Date();
      const body='<div class="micro-card-top"><span class="micro-index">'+String(topicItems.indexOf(m)+1).padStart(2,'0')+'</span><span class="status '+String(p.status||'NEW').toLowerCase()+'">'+(p.status||'NEW')+'</span>'+(due?'<span class="due">DUE</span>':'')+'</div><h3>'+esc(m.title)+'</h3><p>'+esc(concept)+'</p><div class="micro-card-info"><span>'+(kp.length||'Key')+' key ideas</span><span>'+qCount+' practice '+(qCount===1?'question':'questions')+'</span></div>';
      if(!available)return '<article class="micro-card topic-micro-card content-unavailable">'+body+'<span class="link content-soon-link">COMING SOON <b>•</b></span></article>';
      return '<a class="micro-card topic-micro-card" href="microtopic.html?unit='+encodeURIComponent(u.id)+'&topic='+encodeURIComponent(t.id)+'&micro='+encodeURIComponent(m.id)+'">'+body+'<span class="link">'+(p.status==='NEW'?'Start learning':due?'Review now':'Continue learning')+' <b>→</b></span></a>';
    }).join('');
    const filters=['all','new','learning','mastered','due'].map(f=>`<button class="topic-filter ${filter===f?'active':''}" data-filter="${f}">${f==='all'?'All':f[0].toUpperCase()+f.slice(1)}${f==='due'&&s.due?' · '+s.due:''}</button>`).join('');
    const startButton=pinned?'<a class="btn primary" href="microtopic.html?unit='+encodeURIComponent(u.id)+'&topic='+encodeURIComponent(t.id)+'&micro='+encodeURIComponent(pinned.id)+'">'+(s.started?'Continue Learning':'Start Learning')+' <span>→</span></a>':'<span class="btn content-disabled-button">CONTENT COMING SOON</span>';
    $('#topicPage').innerHTML=`<div class="breadcrumbs"><a href="unit.html?id=${encodeURIComponent(u.id)}">Unit ${esc(u.id)}</a>${partForTopic(u,t)?`<span>›</span><span>Part ${esc(partForTopic(u,t).id)}</span>`:''}<span>›</span><span>Topic ${esc(t.id)}</span></div><section class="topic-learning-hero"><div class="topic-learning-copy"><div class="eyebrow">UNIT ${esc(u.id)}${partForTopic(u,t)?` · PART ${esc(partForTopic(u,t).id)}`:''} · TOPIC ${esc(t.id)}</div><h1>${esc(t.title)}</h1><p>${esc(t.explanation||'Build a clear understanding of this topic and its key distinctions.')}</p><div class="topic-hero-actions">${startButton}<a class="btn" href="practice.html">Practice Questions</a></div></div><div class="topic-progress-card"><div class="eyebrow">TOPIC PROGRESS</div><strong>${s.percent}%</strong><div class="bar"><i style="width:${s.percent}%"></i></div><div class="topic-progress-stats"><span>${s.started}/${s.total} learned</span><span>${s.mastered} mastered</span></div></div></section><section class="card topic-notes-card"><div class="eyebrow">TOPIC NOTES</div><div class="notes topic-notes">${esc(t.notes||'Build the topic map first, then learn each micro-topic.')}</div></section><section class="topic-study-strip"><div><div class="eyebrow">LEARNING PATH</div><h2>Learn → Recall → Revise → Practice</h2></div></section><section class="topic-micro-section"><div class="topic-section-head"><div><div class="eyebrow">MICRO-TOPICS</div><h2>${topicItems.length} concepts to work through</h2><p>Choose one concept at a time, learn it fully, and use your progress to see what you have already worked through.</p></div><div class="topic-filters" role="tablist">${filters}</div></div><div class="micro-grid topic-micro-grid">${cards||'<div class="panel empty topic-empty"><h3>No micro-topics in this filter</h3><p>Try another filter or return to All.</p></div>'}</div></section>`;
    qsa('.topic-filter').forEach(b=>b.onclick=()=>render(b.dataset.filter));
  };
  render('all');
}
const microNumericId=(u,t,m)=>{
  const s=String(m??'').trim(),prefix=`${u}-${t}-`;
  const raw=s.startsWith(prefix)?s.slice(prefix.length):s;
  return /^\d+$/.test(raw)?Number(raw):Number(m);
};
const microKey=(u,t,m)=>{
  const s=String(m??'').trim(),prefix=`${u}-${t}-`;
  return s.startsWith(prefix)?s:key(u,t,m);
};
function practiceSessionMicroParams(){
  const unit=routeId('unit'),topic=routeId('topic'),rawMicro=Q.get('micro');
  if(unit===null||topic===null||rawMicro===null)return null;
  const micro=microNumericId(unit,topic,rawMicro);
  return Number.isInteger(micro)?{unit,topic,micro}:null;
}
function practiceFor(u,t,m){
  const microId=String(m??'').includes('-')?String(m).split('-').pop():m;
  return PRACTICE_QUESTIONS.filter(q=>!q?.quarantined&&Number(q.unit)===Number(u)&&Number(q.topic)===Number(t)&&Number(q.micro)===Number(microId));
}
function questionCountFor(u,t,m){
  const entry=QUESTION_COUNTS?.[microKey(u,t,m)];
  if(entry&&typeof entry==='object'&&Number.isFinite(Number(entry.total)))return Number(entry.total);
  return practiceFor(u,t,m).length;
}

function cleanPracticeText(value){
  let text=String(value??"")
    .replace(/\r/g,"")
    .replace(/<br\s*\/?>/gi,"\n")
    .replace(/&nbsp;/gi," ")
    .replace(/Tap\s+to\s+check\s+answer\s+key/gi," ")
    .replace(/\b\d+\s+UGC\s+NET(?:\s+JRF)?\s+[A-Za-z]+\s+\d{4}\s+Paper\s*(?:II|2)\b/gi," ")
    .replace(/\bUGC\s+NET(?:\s+JRF)?\s+[A-Za-z]+\s+\d{4}\s+Paper\s*(?:II|2)\b/gi," ")
    .replace(/\s+-\s+/g,"-")
    .replace(/\bchi-\s+square\b/gi,"chi-square")
    .replace(/\s*\*\s*/g," × ");
  return text.replace(/[ \t]{2,}/g," ").replace(/\n{3,}/g,"\n\n").trim();
}
function stripQuestionTail(value){
  let text=cleanPracticeText(value);
  text=text.replace(/\s+\d+\s*\.?\s*Codes?\s*:\s*[\s\S]*$/i,"");
  text=text.replace(/\s+Codes?\s*:\s*[\s\S]*$/i,"");
  return text.trim();
}
function splitLabelledItems(value){
  const text=cleanPracticeText(value);
  const marker=/(?<!\S)([A-Za-z0-9]+)\s*[.)]+(?:\s+)/g;
  const hits=[];
  let match;
  while((match=marker.exec(text))) hits.push({label:match[1],start:match.index,end:marker.lastIndex});
  return hits.map((hit,i)=>{
    const end=i+1<hits.length?hits[i+1].start:text.length;
    return {label:hit.label.toLowerCase(),text:text.slice(hit.end,end).trim()};
  }).filter(x=>x.text);
}
function extractBeforeCodes(value){
  const text=cleanPracticeText(value);
  const i=text.search(/\s+\d+\s*[.)]?\s*Codes?\s*:/i);
  return i>=0?text.slice(0,i).trim():text;
}
function listItems(value,kind){
  const body=extractBeforeCodes(value);
  const items=splitLabelledItems(body);
  if(kind==='match'){
    return items;
  }
  return items;
}
function kindLabel(kind){
  return ({
    match:"MATCH THE COLUMNS",
    "assertion-reason":"ASSERTION · REASON",
    sequence:"SEQUENCE",
    "statement-set":"STATEMENT SET",
    direct:"MULTIPLE CHOICE"
  })[kind]||"QUESTION";
}
function practiceListHTML(items){
  return items.map(x=>"<div class=\"structured-item\"><span class=\"structured-item-label\">"+esc(x.label)+".</span><span>"+esc(x.text)+"</span></div>").join("");
}
function matchListsHTML(q){
  const raw=cleanPracticeText(q?.question||q?.q||"");
  const headerMatch=raw.match(/List\s*[-–—]?\s*I\b[\s\S]*?List\s*[-–—]?\s*II\b(?:\s*\([^)]*\))?/i);
  const body=headerMatch?raw.slice(headerMatch.index+headerMatch[0].length):raw;
  const beforeCodes=extractBeforeCodes(body);
  const letterHits=[];
  const letterRe=/(?<!\S)([a-d])\s*[.)]+\s+/gi;
  let m;
  while((m=letterRe.exec(beforeCodes))) letterHits.push({label:m[1].toLowerCase(),start:m.index,end:letterRe.lastIndex});
  const left=letterHits.slice(0,4).map((hit,i)=>{
    const end=i+1<letterHits.length?letterHits[i+1].start:beforeCodes.length;
    let value=beforeCodes.slice(hit.end,end).trim();
    value=value.split(/(?<!\S)[1-4]\s*[.)]+\s+/)[0].trim();
    return {label:hit.label,text:value};
  }).filter(x=>x.text);
  const numHits=[];
  const numRe=/(?<!\S)([1-4])\s*[.)]+\s+/g;
  while((m=numRe.exec(beforeCodes))) numHits.push({label:m[1],start:m.index,end:numRe.lastIndex});
  const right=numHits.slice(0,4).map((hit,i)=>{
    const end=i+1<numHits.length?numHits[i+1].start:beforeCodes.length;
    let value=beforeCodes.slice(hit.end,end).trim();
    value=value.split(/(?<!\S)[a-d]\s*[.)]+\s+/i)[0].trim();
    return {label:hit.label,text:value};
  }).filter(x=>x.text);
  const stem=stripQuestionTail(raw).replace(/^[\s\S]*?(?:match(?:\s+the\s+following)?|match)\s+list\s*[-–—]?\s*i\b/i,"").trim();
  const cleanedStem=(left.length>=2&&right.length>=2)?"":stem.replace(/List\s*[-–—]?\s*I\b[\s\S]*$/i,"").trim();
  return "<div class=\"question-stem match-stem\">"+(cleanedStem?"<p>"+esc(cleanedStem)+"</p>":"")+((left.length||right.length)?("<div class=\"matching-lists\">"+
    "<section><div class=\"matching-label\">LIST I</div><div class=\"matching-items\">"+practiceListHTML(left)+"</div></section>"+
    "<section><div class=\"matching-label\">LIST II</div><div class=\"matching-items\">"+practiceListHTML(right)+"</div></section>"+
    "</div>"):"<p>"+esc(stripQuestionTail(raw))+"</p>")+"</div>";
}
function assertionReasonHTML(q){
  const raw=cleanPracticeText(q?.question||q?.q||"");
  const assertion=(raw.match(/Assertion\s*\(A\)\s*:\s*([\s\S]*?)(?=\s+\d+\s*\.?\s*Reason\s*\(R\)|\s+Reason\s*\(R\)\s*:)/i)||[])[1]||"";
  const reason=(raw.match(/Reason\s*\(R\)\s*:\s*([\s\S]*?)(?=\s+\d+\s*\.?\s*Codes?\s*:|\s+Codes?\s*:|$)/i)||[])[1]||"";
  const stem=raw.split(/Assertion\s*\(A\)\s*:/i)[0].replace(/[\s:–-]+$/,"").replace(/\s+\d+\s*\.?\s*$/,"").trim();
  return "<div class=\"question-stem assertion-stem\">"+
    (stem?"<p>"+esc(stem)+"</p>":"")+
    "<div class=\"assertion-reason-grid\">"+
    "<section><span class=\"statement-label\">A</span><div><b>Assertion</b><p>"+esc(assertion||"Assertion statement")+"</p></div></section>"+
    "<section><span class=\"statement-label\">R</span><div><b>Reason</b><p>"+esc(reason||"Reason statement")+"</p></div></section>"+
    "</div></div>";
}
function structuredQuestionHTML(q){
  const kind=q?.kind||"direct";
  const raw=cleanPracticeText(q?.question||q?.q||"");
  if(kind==="match")return matchListsHTML(q);
  if(kind==="assertion-reason")return assertionReasonHTML(q);
  if(kind==="sequence"||kind==="statement-set"){
    const body=extractBeforeCodes(raw);
    const items=splitLabelledItems(body);
    const hasNumeric=items.filter(x=>/^\d+$/.test(x.label)).length>=2;
    const preferred=hasNumeric?items.filter(x=>/^\d+$/.test(x.label)):items.filter(x=>/^(?:[a-d]|i{1,3}|iv|v|vi|vii|viii)$/i.test(x.label));
    let stem=body;
    if(preferred.length){
      const firstLabel=preferred[0].label;
      const markerRe=new RegExp("(?<!\\S)"+firstLabel+"\\s*[.)]+\\s+","i");
      const markerIndex=body.search(markerRe);
      if(markerIndex>=0)stem=body.slice(0,markerIndex);
    }
    const optionMarker=stem.search(/\s(?:\([a-d]\)|[a-d]\.)\s+/i);
    const cleanStem=(optionMarker>=0?stem.slice(0,optionMarker):stem).replace(/\s*:\s*$/,"").trim();
    return "<div class=\"question-stem structured-stem\">"+
      (cleanStem?"<p>"+esc(cleanStem)+"</p>":"")+
      (preferred.length?"<div class=\"question-items\">"+practiceListHTML(preferred)+"</div>":"")+
      "</div>";
  }
  return "<div class=\"question-stem direct-stem\"><p>"+esc(stripQuestionTail(raw))+"</p></div>";
}
function passageRangeLabel(groupId){
  const m=String(groupId||'').match(/(\d+)-(\d+)$/);
  return m?`QUESTIONS ${m[1]}–${m[2]}`:'';
}
function passageClusterLabel(q,clusterMeta){
  if(clusterMeta&&clusterMeta.total>1)return `Passage ${clusterMeta.pos} of ${clusterMeta.total}`;
  const m=String(q?.passage_group_id||'').match(/(\d+)-(\d+)$/);
  if(m&&Number.isInteger(q?.question_number)){
    const start=Number(m[1]),end=Number(m[2]),total=end-start+1,pos=q.question_number-start+1;
    if(total>1&&pos>=1&&pos<=total)return `Passage ${pos} of ${total}`;
  }
  return '';
}
function passageCardHTML(q){
  const text=cleanPracticeText(q?.passage||'');
  if(!text)return '';
  const range=passageRangeLabel(q?.passage_group_id);
  const eyebrow=range?`SHARED PASSAGE · ${range}`:'SHARED PASSAGE';
  return `<section class="shared-passage-card" aria-label="Shared passage"><div class="shared-passage-eyebrow">${esc(eyebrow)}</div><p class="shared-passage-body">${esc(text)}</p></section>`;
}
function explanationNoteHTML(q){
  return q?.explanation_status==='boilerplate'?'<p class="explanation-status-note">Basic key note · Detailed psychology explanation queued for review</p>':'';
}
function mcqFeedbackHTML(q,wasCorrect,answer){
  const opts=(q.options||q.o||[]).map(o=>cleanPracticeText(o));
  const expl=esc(contextualExplanation(q));
  const note=explanationNoteHTML(q);
  if(wasCorrect)return `<div class="feedback-head"><b class="correct">✓ Correct</b></div><p class="feedback-body">${expl}</p>${note}`;
  return `<div class="feedback-head"><b class="incorrect">✕ Not quite.</b> Correct answer: <b>${String.fromCharCode(65+answer)}. ${esc(opts[answer]||'')}</b></div><p class="feedback-body">${expl}</p>${note}`;
}
function groupPassageClusters(selectedPool,fullPool,limit){
  const byGroup=new Map();
  for(const item of fullPool){
    const gid=String(item?.passage_group_id||'').trim();
    if(!gid)continue;
    if(!byGroup.has(gid))byGroup.set(gid,[]);
    byGroup.get(gid).push(item);
  }
  for(const members of byGroup.values()){
    members.sort((a,b)=>(Number(a.question_number)||0)-(Number(b.question_number)||0));
  }
  const out=[],used=new Set();
  const idOf=q=>String(q?.id??q?.question??'').trim();
  for(const item of selectedPool){
    if(out.length>=limit)break;
    const id=idOf(item);
    if(used.has(id))continue;
    const gid=String(item?.passage_group_id||'').trim();
    if(gid&&byGroup.has(gid)){
      const members=byGroup.get(gid).filter(m=>!used.has(idOf(m)));
      const remaining=limit-out.length;
      if(members.length<=remaining||out.length===0){
        for(const m of members.slice(0,remaining)){
          used.add(idOf(m));
          out.push(m);
        }
      }
      continue;
    }
    used.add(id);
    out.push(item);
  }
  if(out.length<limit){
    for(const item of fullPool){
      if(out.length>=limit)break;
      const id=idOf(item);
      if(used.has(id))continue;
      used.add(id);
      out.push(item);
    }
  }
  return out;
}
function mcqHTML(q,i,source='MCQ',showSource=true){
  const opts=q.options||q.o||[];
  const ans=Number.isInteger(q.answer)?q.answer:0;
  const cat=questionCategory(q);
  const defaultSource=cat==='mcq'?'Practice MCQ':(source||'PYQ');
  const tags=Array.isArray(q.source_tags)&&q.source_tags.length?q.source_tags:[defaultSource];
  const provenance=cat==='mcq'?'Practice MCQ':tags.join(' · ');
  const kind=q.kind||"direct";
  const sourceLabel=cat==='mcq'?'Practice MCQ':(q.session?String(q.session)+" · PYQ":provenance);
  const qNumSuffix=q.question_number!=null?" · Q"+esc(q.question_number):(cat==='mcq'?'':" · Q"+esc(i+1));
  return "<article class=\"mcq\" data-i=\""+i+"\" data-answer=\""+ans+"\" data-kind=\""+esc(kind)+"\">"+
    "<div class=\"mcq-meta\"><span class=\"question-kind\">"+esc(kindLabel(kind))+"</span>"+(showSource?"<span class=\"question-source\">"+esc(sourceLabel)+qNumSuffix+"</span>":"")+"</div>"+
    structuredQuestionHTML(q)+
    "<div class=\"mcq-options\">"+opts.map((o,j)=>"<button class=\"mcq-option\" type=\"button\" data-a=\""+j+"\"><span class=\"option-letter\">"+String.fromCharCode(65+j)+"</span><span class=\"option-text\">"+esc(o)+"</span></button>").join("")+"</div>"+
    "<div class=\"mcq-feedback\" hidden></div>"+learnerFeedbackHTML('questions',q.id,true)+"</article>";
}
function contextualExplanation(q){
  return String(q?.explanation||PRACTICE_EXPLANATIONS?.[q?.id]||'').trim();
}
function micro(){
  const {u,t,m,k}=find();
  const root=$('#microPage');
  if(!root)return;
  if(!u||!t||!m){root.innerHTML='<div class="panel empty">Micro-topic not found.</div>';return}
  const previewMode=Q.get('preview')==='1';
  const p=getP(k);
  document.title=m.title+' — UGC NET Psychology';
  if(!hasLearningContent(m)){
    root.innerHTML='<section class="panel empty"><div class="eyebrow">COMING SOON</div><h1>This learning content is not available yet.</h1><p>We have the syllabus entry, but the learner-ready content has not been released for this concept.</p><a class="btn primary" href="'+urlFor('learn.html')+'">BACK TO LEARN</a></section>';
    return;
  }
  const fromParam=Q.get('from');
  const dailyKeys=dailySessionKeys();
  const dailyIndex=dailyKeys.indexOf(k);
  const inDailySession=fromParam!=='revision'&&(fromParam==='daily3'||dailyIndex>=0)&&dailyKeys.length>0;
  const items=all(),idx=items.findIndex(x=>x.k===k);
  const nextDaily=inDailySession?dailySessionNext(k):null;
  const next=inDailySession?nextDaily:items[idx+1];
  const explanation=String(m.expert_explanation||m.content_notes||m.study_notes||m.detailed_explanation||m.deep_learning||m.deep||m.title).trim();
  const nextHref=inDailySession
    ?(nextDaily?microtopicHref(nextDaily.u,nextDaily.t,nextDaily.m,{from:'daily3'}):'daily-practice.html')
    :(next?microtopicHref(next.u,next.t,next.m):'learn.html');
  const deepEntry=CONTENT_POOLS.deepDive?.[k]||{};
  const detailed=String(deepEntry.detailed_explanation||deepEntry.deep_learning||deepEntry.deep||m.detailed_explanation||'').trim();
  const deepAlreadyLoaded=CONTENT_POOLS.deepDive?.[k]!=null||LOADED_UNIT_SHARDS.has('deepDive:'+String(u.id))||FULL_POOLS_LOADED.has('deepDive');
  const shortNotes=Array.isArray(m.key_points)&&m.key_points.length
    ? '<ul>'+m.key_points.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>'
    : renderLearningRichText(String(m.content_notes||m.exam_takeaway||m.memory_hook||'Short notes are not available for this micro-topic yet.'));
  const understandPrompt=String(m.application_question||m.recall_cue||m.exam_takeaway||'Explain the central idea in your own words before checking your recall.').trim();
  const deepContent=deepAlreadyLoaded
    ? (detailed
      ? '<details class="micro-support-details" data-deep-loaded="1"><summary>Open detailed explanation</summary><div class="micro-deep-dive-copy">'+renderLearningRichText(detailed)+'</div></details>'
      : '<p class="micro-support-empty">A separate detailed explanation has not been published for this micro-topic yet.</p>')
    : '<details class="micro-support-details"><summary>Open detailed explanation</summary><div class="micro-deep-dive-copy" data-deep-dive-body><p>Loading detailed explanation...</p></div></details>';
  const recallHref=activeRecallHref(u,t,m,Q.get('from')==='revision'?{from:'revision'}:{});
  const qCount=questionCountFor(u.id,t.id,m.id);
  const practiceHref='practice-session.html?unit='+encodeURIComponent(u.id)+'&topic='+encodeURIComponent(t.id)+'&micro='+encodeURIComponent(microNumericId(u.id,t.id,m.id));
  const dailyStep=dailyIndex>=0?dailyIndex+1:1,dailyTotal=dailyKeys.length||3;
  const dailySegments=inDailySession&&dailyIndex>=0?dailyKeys.map((dk,i)=>{
    const dp=getP(dk);
    const filled=i<=dailyIndex||!!dp.recallCompletedAt||dp.status==='MASTERED';
    return '<span class="micro-daily-segment'+(filled?' is-active':'')+'" aria-hidden="true"></span>';
  }).join(''):'';
  const dailyBanner=inDailySession&&dailyIndex>=0
    ?'<section class="micro-daily-banner" aria-label="Daily loop progress"><div class="micro-daily-banner-main"><div class="micro-daily-banner-label"><span class="micro-daily-dot" aria-hidden="true"></span><span class="eyebrow">TODAY’S DAILY LOOP · Daily Concept '+dailyStep+' of '+dailyTotal+'</span></div><div class="micro-daily-progress" aria-label="Daily Concept '+dailyStep+' of '+dailyTotal+'">'+dailySegments+'</div></div><a class="micro-daily-all" href="daily3.html">All '+dailyTotal+' concepts</a></section>'
    :'';
  const breadcrumb=inDailySession
    ?'<div class="micro-breadcrumb"><a href="daily3.html">Daily Learning</a><span>›</span><span>'+esc(t.title)+'</span></div>'
    :'<div class="micro-breadcrumb"><a href="learn.html">Learn</a><span>›</span><span>'+esc(t.title)+'</span></div>';
  const nextDailyPos=nextDaily?dailyKeys.indexOf(nextDaily.k)+1:0;
  const nextLinksHtml=inDailySession
    ?'<section class="micro-daily-handoff" aria-label="Micro-topic next steps">'+
      '<a class="micro-handoff-card primary" href="'+recallHref+'"><span class="eyebrow">DAILY RECALL</span><strong>CHECK ACTIVE RECALL →</strong></a>'+
      '<a class="micro-handoff-card" href="'+nextHref+'"><span class="eyebrow">'+(nextDaily?'NEXT MICRO-TOPIC · UP NEXT IN TODAY’S '+dailyTotal:'NEXT STEP')+'</span><strong>'+(nextDaily?'Concept '+(nextDailyPos||dailyStep+1)+': '+esc(nextDaily.m.title)+' →':'START DAILY PRACTICE →')+'</strong></a>'+
    '</section>'
    :'<section class="micro-learning-next-links" aria-label="Micro-topic next steps">'+
      '<a class="micro-learning-next-link primary" href="'+recallHref+'"><span>CHECK ACTIVE RECALL</span><b>→</b></a>'+
      '<a class="micro-learning-next-link" href="'+nextHref+'"><span>NEXT MICRO-TOPIC</span><b>→</b></a>'+
    '</section>';
  if(!previewMode)setP(k,{started:true,status:p.status==='NEW'?'LEARNING':p.status,last:new Date().toISOString()});
  root.innerHTML='<section class="micro-learn-page">'+
    dailyBanner+
    breadcrumb+
    '<header class="micro-learn-header"><div class="eyebrow">MICRO-TOPIC · UNIT '+esc(u.id)+' · TOPIC '+esc(t.id)+'</div><h1>'+esc(m.title)+'</h1><p class="micro-parent">'+esc(t.title)+' · '+esc(u.title)+'</p></header>'+
    '<article class="micro-deep-dive-content"><div class="micro-deep-dive-copy">'+renderLearningRichText(explanation)+'</div></article>'+
    learnerFeedbackHTML('microtopics',k)+
    '<section class="micro-support-grid" aria-label="Micro-topic learning support">'+
      '<article class="micro-support-card"><div class="eyebrow">01 · CONSOLIDATE</div><h2>Short Notes</h2><div class="micro-support-copy">'+shortNotes+'</div></article>'+
      '<article class="micro-support-card"><div class="eyebrow">02 · SELF-CHECK</div><h2>I Understand</h2><div class="micro-support-copy">'+renderLearningRichText(understandPrompt)+'</div><p class="micro-support-hint">Try explaining the idea without looking at the explanation.</p><a class="btn primary" href="'+recallHref+'">CHECK MY RECALL →</a></article>'+
      '<article class="micro-support-card"><div class="eyebrow">03 · GO DEEPER</div><h2>Detailed Explanation</h2>'+deepContent+'</article>'+
    '</section>'+
    nextLinksHtml+
    '</section>';
  const deepDetails=root.querySelector('.micro-support-details');
  if(deepDetails&&deepDetails.dataset.deepLoaded!=='1'){
    deepDetails.addEventListener('toggle',async()=>{
      if(!deepDetails.open||deepDetails.dataset.deepLoaded==='1'||deepDetails.dataset.deepLoaded==='loading')return;
      deepDetails.dataset.deepLoaded='loading';
      const body=deepDetails.querySelector('[data-deep-dive-body]');
      try{
        await loadDeepDiveShard(k);
        const loadedEntry=CONTENT_POOLS.deepDive?.[k]||{};
        const loadedText=String(loadedEntry.detailed_explanation||loadedEntry.deep_learning||loadedEntry.deep||m.detailed_explanation||'').trim();
        if(body){
          body.innerHTML=loadedText
            ? renderLearningRichText(loadedText)
            : '<p class="micro-support-empty">A separate detailed explanation has not been published for this micro-topic yet.</p>';
        }
        deepDetails.dataset.deepLoaded='1';
      }catch(err){
        deepDetails.dataset.deepLoaded='';
        if(body)body.innerHTML='<p class="micro-support-empty">Could not load detailed explanation right now. Close and reopen to try again.</p>';
      }
    });
  }
}
function practice(){
  const box=$('#practiceApp');
  const previewQuestion=Q.get('previewQuestion');
  if(previewQuestion){
    const q=PRACTICE_QUESTIONS.find(item=>String(item.id??item.question??'')===String(previewQuestion));
    if(!q){box.innerHTML='<section class="panel empty"><div class="eyebrow">LEARNER PREVIEW</div><h2>Question not found.</h2></section>';return}
    box.innerHTML='<section class="practice-session card"><div class="session-head"><div><div class="eyebrow">PRACTICE SESSION</div><h2>Question 1 of 1</h2></div><div class="session-head-actions"><span class="practice-preview-label">LEARNER PREVIEW</span></div></div><div class="session-progress"><i style="width:100%"></i></div><div class="session-questions">'+mcqHTML(q,0,questionProvenanceLabel(q),true)+'</div><div class="session-navigation"><button class="btn" type="button" disabled>← PREVIOUS</button><button class="btn" type="button" disabled>SKIP QUESTION</button><button class="btn primary" type="button" disabled>FINISH PRACTICE →</button></div></section>';
    return;
  }
  const unitOptions=units().map(u=>{
    const unit=`<button class="practice-unit-option practice-unit-heading" type="button" data-practice-choice data-choice-group="scope" data-multi="true" data-scope="unit" data-value="${esc(u.id)}" data-unit="${esc(u.id)}" aria-pressed="false"><span><b>Unit ${esc(u.id)}</b> — ${esc(u.title)}</span></button>`;
    const partOptions=unitParts(u).map(part=>`<button class="practice-unit-option practice-part-option" type="button" data-practice-choice data-choice-group="scope" data-multi="true" data-scope="part" data-unit="${esc(u.id)}" data-value="${esc(part.id)}" aria-pressed="false"><span>Part ${esc(part.id)} — ${esc(part.title)}</span></button>`).join('');
    return `<div class="practice-unit-group" data-unit-group="${esc(u.id)}">${unit}${partOptions? `<div class="practice-unit-parts">${partOptions}</div>`:''}</div>`;
  }).join('');
  const mcqCount=PRACTICE_QUESTIONS.filter(q=>questionCategory(q)==='mcq').length;
  const hasMcqs=mcqCount>0;
  const typeChoicesHTML=hasMcqs
    ? '<button class="practice-choice" type="button" data-practice-choice data-choice-group="type" data-multi="true" data-value="mcq" aria-pressed="false">MCQs</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="type" data-multi="true" data-value="pyq" aria-pressed="false">PYQs</button>'
    : '<button class="practice-choice" type="button" data-practice-choice data-choice-group="type" data-multi="true" data-value="mcq" aria-pressed="false" disabled>MCQs (Coming soon)</button><button class="practice-choice selected" type="button" data-practice-choice data-choice-group="type" data-multi="true" data-value="pyq" aria-pressed="true">PYQs</button>';
  const typeHelpText=hasMcqs?'Select one or both.':'PYQs are pre-selected. Standalone MCQs are coming soon.';
  const scopeHTML=`<button class="practice-unit-trigger" id="practiceUnitTrigger" type="button" aria-expanded="false" aria-controls="practiceUnitList"><span class="practice-unit-summary" id="practiceUnitSummary">No units selected</span></button><div class="practice-unit-list" id="practiceUnitList" hidden><button class="practice-unit-option practice-all-option" type="button" data-practice-choice data-choice-group="scope" data-multi="true" data-scope="all" data-value="all" aria-pressed="false"><span><b>All Units</b></span></button>${unitOptions}</div>`;
  const existingCheckpoint=document.body.dataset.page==='practice'?readPracticeCheckpoint():null;
  const resumeBannerHTML=existingCheckpoint?`<section class="practice-resume-banner" id="practiceResumeBanner"><div class="practice-resume-copy"><div class="eyebrow">RESUME UNFINISHED SESSION</div><h2>Pick up where you left off.</h2><p>Question ${Math.min((Number(existingCheckpoint.current)||0)+1,existingCheckpoint.questionIds.length)} of ${existingCheckpoint.questionIds.length} · ${esc(existingCheckpoint.setup?.scopeLabel||formatPracticeScopeLabel(existingCheckpoint.setup))}${existingCheckpoint.setup?.mode==='timed'&&Number.isFinite(Number(existingCheckpoint.remainingSeconds))?' · '+esc(String(Math.floor(Math.max(0,Number(existingCheckpoint.remainingSeconds))/60)).padStart(2,'0')+':'+String(Math.max(0,Number(existingCheckpoint.remainingSeconds))%60).padStart(2,'0'))+' left':''}</p></div><div class="practice-resume-actions"><a class="btn primary" href="practice-session.html" id="resumePracticeSession">RESUME SESSION →</a><button class="btn" type="button" id="discardPracticeSession">DISCARD</button></div></section>`:'';
  const hasMcqPool=()=>PRACTICE_QUESTIONS.some(q=>questionCategory(q)==='mcq')||Boolean(QUESTIONS_INDEX_CACHE?.items?.some(item=>item.category==='mcq'));
  const mcqInitiallyAvailable=hasMcqPool();
  box.innerHTML=`${resumeBannerHTML}<section class="page-hero practice-hero"><h1>How well can you use what you know?</h1><p>Choose what you want to practice, answer one question at a time, and use the feedback to improve.</p></section><section class="practice-config card"><div class="practice-config-head"><div><div class="eyebrow">PLAN YOUR PRACTICE SESSION</div><p class="practice-config-intro">Choose what you want to practice, then work through the questions one at a time. In timed practice, you can skip a question and return to it before you finish.</p></div></div><div class="practice-toolbar">
<div class="practice-unit-field"><span class="practice-field-label">Select unit</span>${scopeHTML}</div>
<div class="practice-choice-field"><span class="practice-field-label">Type of questions</span><div class="practice-choice-group" id="practiceTypeChoices" role="group" aria-label="Question types"><button class="practice-choice" type="button" data-practice-choice data-choice-group="type" data-multi="true" data-value="mcq" aria-pressed="false"${mcqInitiallyAvailable?'':' disabled aria-disabled="true"'}>${mcqInitiallyAvailable?'MCQs':'MCQs <small class="practice-choice-badge">Coming soon</small>'}</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="type" data-multi="true" data-value="pyq" aria-pressed="false">PYQs</button></div><small class="practice-choice-help" id="practiceTypeHelp">${mcqInitiallyAvailable?'Select one or both.':'PYQs are available now. Standalone MCQs are coming soon.'}</small></div>
<div class="practice-choice-field"><span class="practice-field-label">Practice mode</span><div class="practice-choice-group" id="practiceModeChoices" role="group" aria-label="Practice mode"><button class="practice-choice" type="button" data-practice-choice data-choice-group="mode" data-value="self-paced" aria-pressed="false">SELF-PACED</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="mode" data-value="timed" aria-pressed="false">TIMED</button></div></div>
<div class="practice-choice-field" id="practiceFocusField"><span class="practice-field-label">Question focus</span><div class="practice-choice-group practice-focus-group" id="practiceFocusChoices" role="group" aria-label="Question focus"><button class="practice-choice selected" type="button" data-practice-choice data-choice-group="focus" data-value="adaptive" aria-pressed="true">ADAPTIVE MIX</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="focus" data-value="missed" aria-pressed="false">MISSED QUESTIONS</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="focus" data-value="weak" aria-pressed="false">WEAK CONCEPTS</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="focus" data-value="random" aria-pressed="false">RANDOM</button></div><small class="practice-choice-help">Adaptive mix prioritizes missed questions, due revisions, and concepts you have started.</small></div>
<div class="practice-choice-field" id="practiceSizeField"><span class="practice-field-label">Number of questions</span><div class="practice-choice-group practice-size-group" id="practiceSizeChoices" role="group" aria-label="Number of questions"><button class="practice-choice" type="button" data-practice-choice data-choice-group="size" data-value="10" aria-pressed="false">10</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="size" data-value="25" aria-pressed="false">25</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="size" data-value="50" aria-pressed="false">50</button><button class="practice-choice" type="button" data-practice-choice data-choice-group="size" data-value="100" aria-pressed="false">100</button></div></div>
</div></div><section class="practice-expect"><div class="eyebrow">WHAT TO EXPECT</div><p id="practiceExpectation">Choose your settings to shape the practice session around what you want to work on.</p></section><div class="practice-start"><button class="btn primary" id="startSet" type="button" disabled>START PRACTICE →</button></div></section><div id="practiceSet"></div>`;
  $('#discardPracticeSession')?.addEventListener('click',()=>{
    clearPracticeCheckpoint();
    try{sessionStorage.removeItem('netPsychPracticeSetup')}catch(e){}
    $('#practiceResumeBanner')?.remove();
  });
  const unitTrigger=$('#practiceUnitTrigger');
  const unitList=$('#practiceUnitList');
  unitTrigger.addEventListener('click',()=>{
    const open=unitList.hidden;
    unitList.hidden=!open;
    unitTrigger.setAttribute('aria-expanded',String(open));
  });
  document.addEventListener('click',e=>{
    if(unitList.hidden||unitTrigger.contains(e.target)||unitList.contains(e.target))return;
    unitList.hidden=true;
    unitTrigger.setAttribute('aria-expanded','false');
  });
  // Units, parts and All Units use the same choice model as MCQs/PYQs.
  const scopeInputs=()=>Array.from(document.querySelectorAll('#practiceUnitList [data-practice-choice][data-choice-group="scope"]'));
  const selectedScope=()=>scopeInputs().filter(x=>x.classList.contains('selected'));
  const updateScopeSummary=()=>{
    const selected=selectedScope();
    const allSelected=selected.some(x=>x.dataset.scope==='all');
    const summary=$('#practiceUnitSummary');
    if(!summary)return;
    const trigger=$('#practiceUnitTrigger');
    if(trigger)trigger.classList.toggle('has-selection',selected.length>0);
    if(allSelected){summary.textContent='All units selected';return}
    if(!selected.length){summary.textContent='No units selected';return}
    const unitsSelected=selected.filter(x=>x.dataset.scope==='unit').map(x=>`Unit ${x.dataset.value}`);
    const partsSelected=selected.filter(x=>x.dataset.scope==='part').map(x=>`Part ${x.dataset.value}`);
    const labels=[...unitsSelected,...partsSelected];
    if(unitsSelected.length>1&&partsSelected.length===0)summary.textContent=`${unitsSelected.length} units selected`;
    else if(partsSelected.length>1&&unitsSelected.length===0)summary.textContent=`${partsSelected.length} parts selected`;
    else if(unitsSelected.length===1&&partsSelected.length===0)summary.textContent=`${unitsSelected[0]} selected`;
    else if(partsSelected.length===1&&unitsSelected.length===0)summary.textContent=`${partsSelected[0]} selected`;
    else summary.textContent=`${labels.length} selections`;
  };
  const selectedPracticeChoices=group=>Array.from(document.querySelectorAll('[data-practice-choice][data-choice-group="'+group+'"].selected')).map(x=>x.dataset.value);
  const selectedPracticeChoice=group=>selectedPracticeChoices(group)[0]||'';
  const setPracticeChoices=(group,values)=>document.querySelectorAll('[data-practice-choice][data-choice-group="'+group+'"]').forEach(btn=>{const on=values.includes(btn.dataset.value);btn.classList.toggle('selected',on);btn.setAttribute('aria-pressed',String(on))});
  const partTopicIndex=new Map();
  units().forEach(u=>{
    const uid=String(u.id);
    const validTopicIds=new Set((u.topics||[]).map(t=>String(t.id)));
    unitParts(u).forEach(part=>{
      const topicIds=new Set((part.topic_ids||[]).map(String).filter(tid=>validTopicIds.has(tid)));
      partTopicIndex.set(`${uid}:${String(part.id)}`,topicIds);
    });
  });
  const getPracticePool=(types,selected)=>{
    let qs=PRACTICE_QUESTIONS.filter(q=>!q?.quarantined);
    if(types.length===1){
      qs=qs.filter(q=>questionCategory(q)===types[0]);
    }
    const allUnits=selected.length===0||selected.some(x=>x.dataset.scope==='all');
    if(allUnits)return qs;
    const unitIds=new Set(selected.filter(x=>x.dataset.scope==='unit').map(x=>String(x.dataset.value)));
    const selectedTopicsByUnit=new Map();
    selected.forEach(x=>{
      if(x.dataset.scope!=='part')return;
      const uid=String(x.dataset.unit);
      if(unitIds.has(uid))return;
      const topics=partTopicIndex.get(`${uid}:${String(x.dataset.value)}`);
      if(!topics||!topics.size)return;
      let unitTopics=selectedTopicsByUnit.get(uid);
      if(!unitTopics){unitTopics=new Set();selectedTopicsByUnit.set(uid,unitTopics)}
      topics.forEach(tid=>unitTopics.add(tid));
    });
    return qs.filter(q=>{
      const uid=String(q.unit);
      if(unitIds.has(uid))return true;
      return Boolean(selectedTopicsByUnit.get(uid)?.has(String(q.topic)));
    });
  };
  let practiceLoading=false,practiceLoadSeq=0;
  const unitIdsForScope=selected=>{
    if(!selected.length)return [];
    if(selected.some(x=>x.dataset.scope==='all'))return units().map(u=>String(u.id)).concat(['unmapped']);
    return [...new Set(selected.map(x=>String(x.dataset.unit||x.dataset.value||'')).filter(Boolean))];
  };
  const ensurePracticeScopeLoaded=async selected=>{
    const needed=unitIdsForScope(selected);
    if(!needed.length)return;
    const missing=FULL_POOLS_LOADED.has('questions')?[]:needed.filter(id=>!LOADED_UNIT_SHARDS.has('questions:'+id));
    if(!missing.length){
      if(!PRACTICE_QUESTIONS.length&&needed.length){
        PRACTICE_QUESTIONS=await loadQuestionsForUnits(needed);
      }
      return;
    }
    const seq=++practiceLoadSeq;
    practiceLoading=true;
    syncPracticeSetup();
    try{
      const loaded=await loadQuestionsForUnits(needed);
      if(seq!==practiceLoadSeq)return;
      const existing=PRACTICE_QUESTIONS.length?PRACTICE_QUESTIONS:[];
      PRACTICE_QUESTIONS=mergeNormalizedQuestions([existing,loaded]);
    }finally{
      if(seq===practiceLoadSeq){
        practiceLoading=false;
        syncPracticeSetup();
      }
    }
  };
  const syncPracticeSetup=()=>{
    const mcqAvailable=hasMcqPool();
    const mcqBtn=document.querySelector('#practiceTypeChoices [data-value="mcq"]');
    const typeHelp=$('#practiceTypeHelp');
    if(mcqBtn){
      mcqBtn.disabled=!mcqAvailable;
      mcqBtn.setAttribute('aria-disabled',String(!mcqAvailable));
      if(!mcqAvailable){
        mcqBtn.classList.remove('selected');
        mcqBtn.setAttribute('aria-pressed','false');
        mcqBtn.innerHTML='MCQs <small class="practice-choice-badge">Coming soon</small>';
      }else{
        mcqBtn.textContent='MCQs';
      }
    }
    if(typeHelp)typeHelp.textContent=mcqAvailable?'Select one or both.':'PYQs are available now. Standalone MCQs are coming soon.';
    const selectedTypes=selectedPracticeChoices('type'),mode=selectedPracticeChoice('mode'),selected=selectedScope();
    const pool=getPracticePool(selectedTypes,selected);
    const pyqAvailable=getPracticePool(['pyq'],selected).length;
    const totalMcqBank=PRACTICE_QUESTIONS.filter(q=>questionCategory(q)==='mcq').length;
    const mcqCountEl=$('#practiceMcqCount'),pyqCountEl=$('#practicePyqCount');
    if(mcqCountEl)mcqCountEl.textContent=mcqAvailable+' available';
    if(pyqCountEl)pyqCountEl.textContent=pyqAvailable+' available';
    const unitCount=new Set(selected.filter(x=>x.dataset.scope==='unit').map(x=>String(x.dataset.value))).size;
    const hasAll=selected.some(x=>x.dataset.scope==='all');
    const hideSize=!hasAll&&((selectedTypes.length===1&&unitCount>0&&unitCount<=5)||(selectedTypes.length===2&&unitCount>0&&unitCount<=3));
    const sizeField=$('#practiceSizeField');
    if(sizeField)sizeField.hidden=hideSize;
    if(hideSize)setPracticeChoices('size',['10']);
    const size=hideSize?'10':selectedPracticeChoice('size');
    const start=$('#startSet');
    start.disabled=practiceLoading||!Boolean(size&&selectedTypes.length&&mode&&selected.length&&pool.length>=Number(size));
    const scopeLabel=hasAll?'the selected units':selected.filter(x=>x.dataset.scope!=='all').map(x=>x.dataset.scope==='unit'?'the selected unit':'the selected part').join(' and ');
    const focus=selectedPracticeChoice('focus')||'adaptive';
    const focusNote=focus==='missed'
      ? ' Previously missed questions are prioritized first.'
      : focus==='weak'
        ? ' Concepts due for revision or with lower accuracy are prioritized first.'
        : focus==='random'
          ? ' Questions are drawn randomly from your selected scope.'
          : ' Questions adapt to your missed items, due revisions, and started concepts.';
    const expectation=$('#practiceExpectation');
    if(expectation){
      if(practiceLoading) expectation.textContent='Loading questions for selected units...';
      else if(!selectedTypes.length||!mode||!selected.length) expectation.textContent='Select your unit, question type, and practice mode to see what your session will be like.';
      else if(pool.length===0&&selectedTypes.length===1&&selectedTypes[0]==='mcq') expectation.textContent='No standalone MCQs are available in the question bank yet. The currently populated bank contains PYQs; choose PYQs or return when original practice MCQs have been added.';
      else if(pool.length<Number(size)) expectation.textContent='There are not enough questions for this practice selection. Choose a different question type or add more units.';
      else if(hideSize) expectation.textContent='You’ll practice a focused 10-question set from '+scopeLabel+'. '+(mode==='timed'?'The session is timed, and explanations appear after you finish.':'The session is self-paced, with feedback as you work through each question.')+focusNote;
      else if(!size) expectation.textContent='Choose how many questions you want in this practice session.';
      else expectation.textContent='You’ll practice '+size+' questions from '+scopeLabel+'. '+(mode==='timed'?'The session is timed, and explanations appear after you finish.':'The session is self-paced, with feedback as you work through each question.')+focusNote;
    }
  };
  qsa('[data-practice-choice]').forEach(btn=>btn.addEventListener('click',()=>{
    if(btn.disabled)return;
    const group=btn.dataset.choiceGroup;
    if(group==='scope'){
      const isAll=btn.dataset.scope==='all';
      const wasSelected=btn.classList.contains('selected');
      if(isAll){
        document.querySelectorAll('[data-practice-choice][data-choice-group="scope"]').forEach(x=>{
          const on=!wasSelected&&x===btn;
          x.classList.toggle('selected',on);
          x.setAttribute('aria-pressed',String(on));
        });
        if(!wasSelected){
          unitList.hidden=true;
          unitTrigger.setAttribute('aria-expanded','false');
        }
      }else{
        const allBtn=document.querySelector('[data-practice-choice][data-choice-group="scope"][data-scope="all"]');
        if(allBtn){
          allBtn.classList.remove('selected');
          allBtn.setAttribute('aria-pressed','false');
        }
        const on=!wasSelected;
        btn.classList.toggle('selected',on);
        btn.setAttribute('aria-pressed',String(on));
      }
      updateScopeSummary();
      syncPracticeSetup();
      ensurePracticeScopeLoaded(selectedScope()).catch(()=>{});
      return;
    }
    if(group==='size'){
      const selected=selectedScope(),types=selectedPracticeChoices('type'),pool=getPracticePool(types,selected),n=Number(btn.dataset.value);
      const unitCount=new Set(selected.filter(x=>x.dataset.scope==='unit').map(x=>String(x.dataset.unit))).size;
      const hasAll=selected.some(x=>x.dataset.scope==='all');
      const hideSize=!hasAll&&((types.length===1&&unitCount>0&&unitCount<=5)||(types.length===2&&unitCount>0&&unitCount<=3));
      if(hideSize||pool.length<n){
        const expectation=$('#practiceExpectation');
        if(expectation)expectation.textContent='Not enough questions available for this practice selection.';
        return;
      }
    }
    if(btn.dataset.multi==='true'){
      const on=!btn.classList.contains('selected');
      btn.classList.toggle('selected',on);
      btn.setAttribute('aria-pressed',String(on));
    }else setPracticeChoices(group,[btn.dataset.value]);
    syncPracticeSetup();
  }));
  updateScopeSummary();
  syncPracticeSetup();
  let timerId=null;
  const stopTimer=()=>{if(timerId){clearInterval(timerId);timerId=null}};
  const formatTime=seconds=>{
    const s=Math.max(0,seconds),h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60;
    return h?`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
  };
  const idOfQuestion=q=>String(q?.id??q?.question??'').trim();
  const renderRecoveryCard=(title='No active practice session found.',message='This page opens after you choose your syllabus scope, question type, and mode on the Practice page. Configure a new session to get started.')=>{
    stopTimer();
    setBeforeUnloadGuard(false);
    $('#practiceSet').innerHTML=`<section class="panel empty practice-recovery card"><div class="eyebrow">PRACTICE SESSION</div><h2>${esc(title)}</h2><p>${esc(message)}</p><div class="complete-actions"><a class="btn primary" href="practice.html">CONFIGURE PRACTICE SESSION →</a></div></section>`;
  };
  function draw(){
    unitList.hidden=true;
    unitTrigger.setAttribute('aria-expanded','false');
    const selectedMode=selectedPracticeChoice('mode'),selectedTypes=selectedPracticeChoices('type'),selectedScopes=selectedScope();
    const unitCount=new Set(selectedScopes.filter(x=>x.dataset.scope==='unit').map(x=>String(x.dataset.value))).size;
    const hasAll=selectedScopes.some(x=>x.dataset.scope==='all');
    const hideSize=!hasAll&&((selectedTypes.length===1&&unitCount>0&&unitCount<=5)||(selectedTypes.length===2&&unitCount>0&&unitCount<=3));
    const selectedSize=hideSize?'10':selectedPracticeChoice('size');
    if(!selectedSize||!selectedTypes.length||!selectedMode||!selectedScopes.length)return;
    const limit=+selectedSize;
    let qs=getPracticePool(selectedTypes,selectedScopes);
    if(qs.length<limit){
      $('#practiceSet').innerHTML='<section class="panel empty practice-empty"><h2>Not enough questions available.</h2><p>Try another question type or choose more units, then start again.</p></section>';
      return;
    }
    stopTimer();
    const allUnits=selectedScopes.length===0||selectedScopes.some(x=>x.dataset.scope==='all');
    const unitScope=selectedScopes;
    const selectedFocus=selectedPracticeChoice('focus')||'adaptive';
    const groupingKey=allUnits?'unit':unitScope.some(x=>x.dataset.scope==='part')?'topic':'random';
    let seen=[];try{seen=JSON.parse(localStorage.getItem('netPsychPracticeSeen')||'[]')}catch{}
    qs=selectWeightedQuestions(qs,{limit,focus:selectedFocus,groupingKey,seenIds:seen});
    try{const next=[...seen,...qs.map(questionIdOf).filter(Boolean)];localStorage.setItem('netPsychPracticeSeen',JSON.stringify(next.slice(-5000)))}catch{}
    if(!qs.length){
      $('#practiceSet').innerHTML='<section class="panel empty practice-empty"><h2>We couldn’t find questions for this selection.</h2><p>Try another question type or choose more units, then start again.</p></section>';
      return;
    }
    const mode=selectedMode,timed=mode==='timed';
    const totalSeconds=timed?Math.round(qs.length*(180*60/100)):0;
    let remaining=totalSeconds,current=0,correct=0,answered=false,ended=false,answers={},skipped=new Set();
    const learningHrefForQuestion=q=>{
      const ref=mappedSyllabusRef(q);
      return ref?microtopicHref(ref.u,ref.t,ref.m):'learn.html';
    };
    const continueLearningHref=()=>{
      for(let i=0;i<qs.length;i++){
        if(!answers[i]?.correct){
          const href=learningHrefForQuestion(qs[i]);
          if(href!=='learn.html')return href;
        }
      }
      for(let i=0;i<qs.length;i++){
        const href=learningHrefForQuestion(qs[i]);
        if(href!=='learn.html')return href;
      }
      return 'learn.html';
    };
    const renderComplete=(timeUp=false)=>{
      ended=true;
      stopTimer();
      clearPracticeCheckpoint();
      try{sessionStorage.removeItem('netPsychPracticeSetup')}catch(e){}
      setBeforeUnloadGuard(false);
      window.NETPSY_ANALYTICS?.trackMilestone?.('practice_complete',{mode:timed?'timed':'self-paced',total:qs.length,correct,time_up:Boolean(timeUp)});
      const percent=Math.round(correct/qs.length*100);
      const missedConcepts=buildMissedConceptsList(qs,answers);
      const resultText=timeUp
        ? 'The unanswered questions were left unanswered. Review the explanations now that the timed session has ended.'
        : missedConcepts.length
          ? missedConcepts.length+' missed '+(missedConcepts.length===1?'concept was':'concepts were')+' automatically added to your Revision schedule.'
          : correct===qs.length
            ? 'You answered every question correctly.'
            : 'Some questions may need another look. Use the review below to understand the answer and explanation.';
      const continueHref=missedConcepts[0]?.href||learningHrefForQuestion(qs[0]);
      const remediationPanel=renderRemediationPanel(missedConcepts);
      const reviewIntro=timed
        ? 'Read the explanation after finishing the test. Focus on why the correct answer fits and why your response needs another look.'
        : 'Review every question from this session and revisit any missed concepts above.';
      const reviewSection=renderPracticeReviewSection(qs,answers,reviewIntro);
      const actions=missedConcepts.length
        ? '<a class="btn primary" href="'+continueHref+'">CONTINUE LEARNING →</a><a class="btn" href="practice.html">PRACTICE MORE →</a>'
        : '<a class="btn primary" href="practice.html">PRACTICE MORE →</a><a class="btn" href="'+continueHref+'">CONTINUE LEARNING →</a>';
      $('#practiceSet').innerHTML='<section class="practice-complete card"><div class="eyebrow">'+(timeUp?'TIME UP':'PRACTICE COMPLETE')+'</div><h2>'+(timeUp?'Your practice time has ended.':'You completed the practice set.')+'</h2><p class="practice-score">'+correct+' of '+qs.length+' correct · '+percent+'%</p><p>'+esc(resultText)+'</p><div class="complete-actions">'+actions+'</div></section>'+remediationPanel+reviewSection;
    };
    const finishForTime=()=>{
      if(ended)return;
      const active=$('#practiceSet .mcq');
      if(active){
        active.querySelectorAll('.mcq-option').forEach(b=>b.disabled=true);
        const fb=active.querySelector('.mcq-feedback');
        if(fb){fb.hidden=false;fb.innerHTML='<b class="incorrect">Time is up.</b> Your unanswered response was not counted.'}
      }
      renderComplete(true);
    };
    const updateTimer=()=>{
      const timer=$('#practiceTimer');
      if(!timer||!timed)return;
      timer.textContent=formatTime(remaining);
      timer.classList.toggle('is-urgent',remaining<=60);
    };
    const renderQuestion=()=>{
      if(current===qs.length-1)reachedEnd=true;
      const q=qs[current];
      answered=Boolean(answers[current]);
      const isLast=current===qs.length-1;
      const skippedList=skipped.size?Array.from(skipped).sort((a,b)=>a-b):[];
      const otherSkipped=skippedList.filter(i=>i!==current);
      const showSkippedPanel=skippedList.length>0&&(isLast||reachedEnd);
      const lastWithOtherSkipped=isLast&&otherSkipped.length>0;
      const nextLabel=lastWithOtherSkipped?'ATTEMPT SKIPPED →':isLast?'FINISH PRACTICE →':'NEXT QUESTION →';
      const canAdvance=answered||skipped.has(current)||lastWithOtherSkipped;
      const canSkip=!answered&&!(isLast&&skipped.has(current));
      const skippedFinishBtn=lastWithOtherSkipped&&(answered||skipped.has(current))?'<button class="btn timed-skipped-question" type="button" id="finishWithSkipped">FINISH PRACTICE</button>':'';
      const skippedPanel=showSkippedPanel?'<div class="timed-skipped-panel"><div class="timed-skipped-copy"><div class="eyebrow">SKIPPED QUESTIONS</div><p>Return to skipped questions before finishing.</p></div><div class="timed-skipped-list">'+skippedList.map(i=>'<button class="btn timed-skipped-question" type="button" data-skipped-index="'+i+'">QUESTION '+(i+1)+'</button>').join('')+skippedFinishBtn+'</div></div>':'';
      $('#practiceSet').innerHTML=`<section class="practice-session card"><div class="session-head"><div><div class="eyebrow">PRACTICE SESSION</div><h2 id="sessionTitle">Question ${current+1} of ${qs.length}</h2>${scopeLabel?`<p class="session-scope-label" id="sessionScopeLabel">${esc(scopeLabel)}</p>`:''}</div><div class="session-head-actions"><span class="session-save-status" id="sessionSaveStatus">Saved locally</span>${timed?`<span class="practice-timer" id="practiceTimer" aria-live="polite">${formatTime(remaining)}</span>`:''}<a class="text-link" id="sessionStartOver" href="practice.html">Start over</a></div></div><div class="session-progress"><i id="sessionProgress" style="width:${((current+1)/qs.length)*100}%"></i></div>${skippedPanel}<div class="session-questions">${mcqHTML(q,0,'PYQ',false)}</div><div class="session-navigation"><button class="btn" id="prevQuestion" type="button"${current===0?' disabled':''}>← PREVIOUS</button><button class="btn" id="skipQuestion" type="button"${canSkip?'':' disabled'}>SKIP QUESTION</button><button class="btn primary" id="nextQuestion" type="button"${canAdvance?'':' disabled'}>${nextLabel}</button></div></section>`;
      const card=$('#practiceSet .mcq');
      wireFeedbackForms($('#practiceSet'));
      const prevBtn=$('#prevQuestion'),skipBtn=$('#skipQuestion'),nextBtn=$('#nextQuestion');
      const skippedButtons=qsa('.timed-skipped-question[data-skipped-index]');
      $('#sessionStartOver')?.addEventListener('click',()=>{
        stopTimer();
        clearPracticeCheckpoint();
        try{sessionStorage.removeItem('netPsychPracticeSetup')}catch(e){}
        setBeforeUnloadGuard(false);
      });
      $('#finishWithSkipped')?.addEventListener('click',()=>{if(!ended)renderComplete(false)});
      if(answered){
        card.querySelectorAll('.mcq-option').forEach(b=>{
          b.disabled=true;
          if(Number(b.dataset.a)===Number(answers[current].chosen))b.classList.add('is-selected');
        });
        if(!timed){const fb=card.querySelector('.mcq-feedback'),a=+card.dataset.answer;fb.hidden=false;fb.innerHTML=answers[current].correct?`<b class="correct">✓ Correct</b> ${esc(contextualExplanation(q))}`:`<b class="incorrect">✕ Not quite.</b> Correct answer: <b>${String.fromCharCode(65+a)}. ${esc((q.options||q.o)[a])}</b><br>${esc(contextualExplanation(q))}`}
      }
      card.querySelectorAll('.mcq-option').forEach(btn=>btn.onclick=()=>{
        if(answered||ended)return;
        answered=true;
        skipped.delete(current);
        const chosen=+btn.dataset.a,answer=+card.dataset.answer,wasCorrect=chosen===answer;
        answers[current]={chosen,correct:wasCorrect};
        if(wasCorrect)correct++;
        recordPracticeAttempt(q,wasCorrect,'practice');
        card.querySelectorAll('.mcq-option').forEach(b=>b.disabled=true);
        btn.classList.add('is-selected');
        if(!timed){const fb=card.querySelector('.mcq-feedback');fb.hidden=false;fb.innerHTML=wasCorrect?`<b class="correct">✓ Correct</b> ${esc(contextualExplanation(q))}`:`<b class="incorrect">✕ Not quite.</b> Correct answer: <b>${String.fromCharCode(65+answer)}. ${esc((q.options||q.o)[answer])}</b><br>${esc(contextualExplanation(q))}`}
        nextBtn.disabled=false;
        skipBtn.disabled=true;
        if((isLast||reachedEnd)&&skipped.size)renderQuestion();
      });
      skipBtn.onclick=()=>{
        if(ended||answered)return;
        skipped.add(current);
        if(current<qs.length-1){
          current++;
          persistCheckpoint();
          renderQuestion();
          window.scrollTo({top:0,behavior:'smooth'});
        }else{
          reachedEnd=true;
          persistCheckpoint();
          renderQuestion();
        }
      };
      skippedButtons.forEach(btn=>btn.onclick=()=>{
        const target=Number(btn.dataset.skippedIndex);
        if(Number.isInteger(target)&&target>=0&&target<qs.length){
          current=target;
          persistCheckpoint();
          renderQuestion();
          window.scrollTo({top:0,behavior:'smooth'});
        }
      });
      prevBtn.onclick=()=>{
        if(current<=0)return;
        current--;
        persistCheckpoint();
        renderQuestion();
        window.scrollTo({top:0,behavior:'smooth'});
      };
      nextBtn.onclick=()=>{
        if(ended)return;
        if(!answers[current]&&!skipped.has(current)&&!lastWithOtherSkipped)return;
        if(current<qs.length-1){
          current++;
          persistCheckpoint();
          renderQuestion();
          window.scrollTo({top:0,behavior:'smooth'});
        }else if(otherSkipped.length){
          current=otherSkipped[0];
          persistCheckpoint();
          renderQuestion();
          window.scrollTo({top:0,behavior:'smooth'});
        }else{
          renderComplete(false);
        }
      };
    };
    setBeforeUnloadGuard(true);
    persistCheckpoint();
    if(timed&&remaining<=0){
      finishForTime();
      return;
    }
    renderQuestion();
    if(timed){
      updateTimer();
      timerId=setInterval(()=>{
        if(ended){stopTimer();return}
        remaining-=1;
        updateTimer();
        persistCheckpoint();
        if(remaining<=0)finishForTime();
      },1000);
    }
  }
  function draw(){
    unitList.hidden=true;
    unitTrigger.setAttribute('aria-expanded','false');
    const selectedMode=selectedPracticeChoice('mode'),selectedTypes=selectedPracticeChoices('type'),selectedScopes=selectedScope();
    const unitCount=new Set(selectedScopes.filter(x=>x.dataset.scope==='unit').map(x=>String(x.dataset.value))).size;
    const hasAll=selectedScopes.some(x=>x.dataset.scope==='all');
    const hideSize=!hasAll&&((selectedTypes.length===1&&unitCount>0&&unitCount<=5)||(selectedTypes.length===2&&unitCount>0&&unitCount<=3));
    const selectedSize=hideSize?'10':selectedPracticeChoice('size');
    if(!selectedSize||!selectedTypes.length||!selectedMode||!selectedScopes.length){
      if(document.body.dataset.page==='practice-session')renderRecoveryCard();
      return;
    }
    if(getPracticePool(selectedTypes,selectedScopes).length<Number(selectedSize)){
      $('#practiceSet').innerHTML='<section class="panel empty practice-empty"><h2>Not enough questions available.</h2><p>Try another question type or choose more units, then start again.</p></section>';
      return;
    }
    stopTimer();
    let qs=getPracticePool(selectedPracticeChoices('type'),selectedScopes);
    const limit=+selectedSize;
    const allUnits=selectedScopes.length===0||selectedScopes.some(x=>x.dataset.scope==='all');
    const unitScope=selectedScopes;
    const groupingKey=allUnits?'unit':unitScope.some(x=>x.dataset.scope==='part')?'topic':'random';
    let seen=[];try{seen=JSON.parse(localStorage.getItem('netPsychPracticeSeen')||'[]')}catch{}
    const fresh=qs.filter(q=>{const id=idOfQuestion(q);return id&&!seen.includes(id)});
    const pool=fresh.length>=limit?fresh:qs;
    qs=groupingKey==='random'?pool.sort(()=>Math.random()-.5).slice(0,limit):interleaveBy(pool.sort(()=>Math.random()-.5),x=>groupingKey==='unit'?x.unit:x.topic,limit);
    try{const next=[...seen,...qs.map(idOfQuestion).filter(Boolean)];localStorage.setItem('netPsychPracticeSeen',JSON.stringify(next.slice(-5000)))}catch{}
    const sessionSetup={
      size:selectedSize,
      type:selectedTypes.join(','),
      mode:selectedMode,
      units:selectedScopes.map(x=>({scope:x.dataset.scope,value:x.dataset.value,unit:x.dataset.unit||''}))
    };
    sessionSetup.scopeLabel=formatPracticeScopeLabel(sessionSetup);
    try{sessionStorage.removeItem('netPsychPracticeSetup')}catch(e){}
    startSession(qs,sessionSetup,null);
  }
  $('#startSet').onclick=()=>{
    const selected=selectedScope(),session={size:selectedPracticeChoice('size'),type:selectedPracticeChoices('type').join(','),mode:selectedPracticeChoice('mode'),focus:selectedPracticeChoice('focus')||'adaptive',units:selected.map(x=>({scope:x.dataset.scope,value:x.dataset.value,unit:x.dataset.unit||''}))};
    clearPracticeCheckpoint();
    sessionStorage.setItem('netPsychPracticeSetup',JSON.stringify(session));
    location.href='practice-session.html';
  };
  if(document.body.dataset.page==='practice-session'){
    const checkpoint=readPracticeCheckpoint();
    if(checkpoint){
      const byId=new Map(PRACTICE_QUESTIONS.map(q=>[idOfQuestion(q),q]));
      const restoredQuestions=checkpoint.questionIds.map(id=>byId.get(String(id))).filter(Boolean);
      if(restoredQuestions.length){
        $('.practice-config').classList.add('session-hidden');
        startSession(restoredQuestions,checkpoint.setup,checkpoint);
        return;
      }
      clearPracticeCheckpoint();
    }
    const saved=(()=>{try{return JSON.parse(sessionStorage.getItem('netPsychPracticeSetup')||'null')}catch{return null}})();
    if(saved){
      setPracticeChoices('size',[String(saved.size||'')]);setPracticeChoices('type',String(saved.type||'').split(',').filter(Boolean));setPracticeChoices('mode',[String(saved.mode||'')]);setPracticeChoices('focus',[String(saved.focus||'adaptive')]);
      document.querySelectorAll('[data-practice-choice][data-choice-group="scope"]').forEach(option=>{
        const match=Array.isArray(saved.units)&&saved.units.some(u=>u&&u.scope===option.dataset.scope&&String(u.unit||'')===String(option.dataset.unit||'')&&String(u.value)===String(option.dataset.value));
        option.classList.toggle('selected',match);
        option.setAttribute('aria-pressed',String(match));
      });
      updateScopeSummary();syncPracticeSetup();
      const canLaunch=Boolean(selectedScope().length&&selectedPracticeChoices('type').length&&selectedPracticeChoice('mode')&&selectedPracticeChoice('size'));
      if(canLaunch){
        $('.practice-config').classList.add('session-hidden');
        draw();
      }else{
        renderRecoveryCard('Your previous practice selection could not be restored.','Choose your unit or part, question type, and mode above to start a practice session.');
      }
    }
  }
}function revision(){
  const root=$('#revisionApp');
  if(!root)return;
  const allScheduled=all().filter(x=>{const p=getP(x.k);return p.next&&Number.isFinite(Date.parse(p.next))}).sort((a,b)=>Date.parse(getP(a.k).next)-Date.parse(getP(b.k).next));
  const now=Date.now(),due=allScheduled.filter(x=>Date.parse(getP(x.k).next)<=now),upcoming=allScheduled.filter(x=>Date.parse(getP(x.k).next)>now);
  const dueRow=x=>{
    const p=getP(x.k),nextAt=Date.parse(p.next||''),late=Number.isFinite(nextAt)?(now-nextAt)/86400000:0;
    const isBlindSpot=p.calibrationFlag==='overconfident';
    const dateText=late>0?'Overdue by '+Math.max(1,Math.floor(late))+' day'+(Math.floor(late)===1?'':'s'):'Due today',last=p.rating?' · Last: '+esc(p.rating):'',confNote=isBlindSpot?' · High-confidence miss':'';
    return '<article class="revision-item'+(isBlindSpot?' revision-item-blindspot':'')+'"><div><div class="revision-item-badges"><span class="status due">DUE NOW</span>'+(isBlindSpot?'<span class="calibration-badge overconfident">BLIND SPOT</span>':'')+'</div><h3>'+esc(x.m.title)+'</h3><p>'+esc(x.t.title)+' · Unit '+esc(x.u.id)+'</p><small>'+dateText+last+confNote+'</small></div><a class="btn primary" href="'+activeRecallHref(x.u,x.t,x.m,{from:'revision'})+'">REVISE →</a></article>';
  };
  const upcomingRow=x=>{
    const p=getP(x.k),nextAt=Date.parse(p.next||''),isBlindSpot=p.calibrationFlag==='overconfident',dateText='Due '+new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short'}).format(new Date(nextAt)),last=p.rating?' · Last: '+esc(p.rating):'';
    return '<article class="revision-item'+(isBlindSpot?' revision-item-blindspot':'')+'"><div><div class="revision-item-badges"><span class="status scheduled">SCHEDULED</span>'+(isBlindSpot?'<span class="calibration-badge overconfident">BLIND SPOT</span>':'')+'</div><h3>'+esc(x.m.title)+'</h3><p>'+esc(x.t.title)+' · Unit '+esc(x.u.id)+'</p><small>'+dateText+last+'</small></div></article>';
  };
  const dueRows=due.slice(0,5).map(dueRow).join(''),upcomingRows=upcoming.slice(0,5).map(upcomingRow).join('');
  const recAction=topRecommendedAction();
  const stateBlock=allScheduled.length
    ? '<section class="panel empty"><h2>'+allScheduled.length+' concept'+(allScheduled.length===1?' is':'s are')+' in your revision cycle</h2><p>'+(due.length?due.length+' '+(due.length===1?'concept is':'concepts are')+' ready to revise now. '+upcoming.length+' '+(upcoming.length===1?'concept is':'concepts are')+' scheduled for later.':'Your completed concepts are scheduled. They will become ready to revise when their revision date arrives.')+'</p>'+(due[0]?'<a class="btn primary" href="'+activeRecallHref(due[0].u,due[0].t,due[0].m,{from:'revision'})+'">REVISE →</a>':'')+'</section>'
    : '<section class="panel empty"><h2>You’re caught up.</h2><p>Complete a concept and its first spaced revision will appear here when it is scheduled.</p><a class="btn primary" href="unit.html?id=1">CONTINUE LEARNING →</a></section>';
  const dueSection=dueRows?'<section class="revision-section"><div class="section-head"><div><div class="eyebrow">DUE NOW</div><h2>Strengthen these concepts.</h2><p>Bring each idea back from memory before looking at it again.</p></div></div><div class="revision-list">'+dueRows+'</div></section>':'';
  const upcomingSection=upcomingRows?'<section class="revision-section"><div class="section-head"><div><div class="eyebrow">UPCOMING</div><h2>These will be ready later.</h2><p>Nothing is required from you yet. Return when the scheduled date arrives.</p></div></div><div class="revision-list">'+upcomingRows+'</div></section>':'';
  root.innerHTML='<section class="page-hero revision-hero"><h1>Bring back what you’ve learned.</h1><p>Try to remember the idea before looking at it again. Strengthen what feels uncertain, notice what you’ve forgotten, and make important concepts easier to recall next time.</p></section>'+stateBlock+dueSection+upcomingSection+
    '<section class="panel revision-rules"><h2>When you revise</h2><p>Recall the idea first, check the explanation, then rate how well you remembered it. Your rating determines when you will meet the concept again.</p><ul><li><b>Again</b> — I could not recall it.</li><li><b>Hard</b> — I recalled it with effort.</li><li><b>Good</b> — I recalled it successfully.</li><li><b>Easy</b> — I recalled it quickly.</li></ul></section>';
}
function progress(){
  const s=progressSummary(),topics=progressTopicSummary();
  const started=s.started,total=s.total,interpretation=progressInterpretation(s);
  const signedIn=Boolean(window.NETPSY_AUTH?.getUser?.());
  const accountPrompt=signedIn
    ? ''
    : '<section class="progress-next card"><div><div class="eyebrow">OPTIONAL</div><h2>Keep your progress when you change devices.</h2><p>Your learning currently stays on this device. Create a free account or sign in when you want your progress, revision schedule and practice history to follow you across devices.</p></div><a class="btn" href="login.html">SAVE &amp; SYNC PROGRESS →</a></section>';
  const rec=topRecommendedAction();
  const analytics=unitAnalytics();
  const focusUnit=analytics.slice().sort((a,b)=>b.priorityScore-a.priorityScore||a.id-b.id)[0]||null;
  const nextAction=!s.available
    ? {label:'Practice Questions',href:'practice.html',note:'Learner-ready explanations are not available for the selected syllabus concepts yet. Use the question bank to practise while lesson content is being prepared.'}
    : topics.pending
      ? {label:'Start Revision',href:'revision.html',note:topics.pending+' topic'+(topics.pending===1?'':'s')+' have revision work due.'}
      : started<total
        ? {label:'Focus on Unit '+(rec.unit?.id||1),href:rec.itemHref,note:'Recommended next step: '+(rec.item?esc(rec.item.m.title)+' (Unit '+rec.unit.id+' — '+esc(rec.unit.title)+', '+esc(rec.reason)+').':'Continue with your highest-priority unit.')}
        : {label:'Practice Questions',href:'practice.html',note:'Use recall and practice to test what you know.'};
  const errorRate=s.answers?100-s.accuracy:0;
  const heatmapCards=analytics.map(ua=>{
    const isFocus=focusUnit&&ua.id===focusUnit.id;
    const pct=ua.mastered>0?ua.masteryPct:ua.readinessPct;
    const tone=pct>=70?'strong':pct>=40?'mid':pct>=25?'amber':'weak';
    const accText=ua.accuracy!=null?(ua.accuracy+'% accuracy ('+(100-ua.accuracy)+'% error)'):'Not tested yet';
    const weakestHref=ua.recommendedItem?microtopicHref(ua.recommendedItem.u,ua.recommendedItem.t,ua.recommendedItem.m):('unit.html?id='+ua.id);
    const weakestLabel=ua.recommendedItem?ua.recommendedItem.m.title:'Explore Unit '+ua.id;
    return '<article class="unit-heatmap-card'+(isFocus?' is-focus':'')+'">'+
      '<div class="unit-heatmap-top"><span class="eyebrow">UNIT '+String(ua.id).padStart(2,'0')+'</span>'+(isFocus?'<span class="adaptive-focus-badge">Focus</span>':'')+'<b class="adaptive-heatmap-pct '+tone+'">'+ua.masteryPct+'% mastered</b></div>'+
      '<h3>'+esc(ua.title)+'</h3>'+
      '<div class="adaptive-heatmap-bar"><i class="'+tone+'" style="width:'+Math.max(4,pct)+'%"></i></div>'+
      '<div class="unit-heatmap-metrics"><span>Started: <b>'+ua.started+'/'+ua.total+'</b></span><span>Mastered: <b>'+ua.mastered+'/'+ua.total+'</b></span><span>'+esc(accText)+'</span></div>'+
      '<div class="unit-heatmap-links"><a class="text-link" href="unit.html?id='+ua.id+'">Open Unit →</a><a class="text-link unit-weakest-link" href="'+weakestHref+'" title="'+esc(weakestLabel)+'">Weakest topic →</a></div>'+
    '</article>';
  }).join('');
  $('#progressApp').innerHTML=`<section class="page-hero progress-hero"><div class="eyebrow">PROGRESS</div><h1>See how your learning is building.</h1><p>See what you have explored, what you can recall, how you are performing in questions, and how consistently you are returning to what you have learned.</p></section>
  ${accountPrompt}
  <section class="unit-progress-section" id="unitMasteryHeatmap"><div class="section-head"><div><div class="eyebrow">10-UNIT MASTERY &amp; ACCURACY HEATMAP</div><h2>Inspect unit gaps and jump straight into weak areas.</h2><p class="page-guidance">Coverage, mastery, and question accuracy across all 10 UGC NET Psychology units. Click any unit or jump directly to its highest-priority micro-topic.</p></div></div><div class="unit-heatmap-grid">${heatmapCards}</div></section>
  <section class="progress-signals"><div class="section-head"><div><div class="eyebrow">YOUR LEARNING SIGNALS</div><h2>Look at the pattern, not just the numbers.</h2><p class="page-guidance">These signals show different parts of your learning process. Use them together to understand where your learning is becoming secure and where it needs more work.</p></div></div>
    <div class="progress-category-stack">
      <section class="progress-category card"><div class="progress-category-head"><div><div class="eyebrow">LEARNING PATH</div><h2>Track your learning checkpoints.</h2><p>These counts describe recorded activity. Opening a concept is a start; mastery is recorded only after the required learning, recall, successful question and spaced-revision checkpoints.</p></div></div><div class="progress-indicators">
        <div class="progress-indicator"><span>Content Available</span><strong>${s.available}</strong><small>micro-topics with learner-ready explanations</small></div>
        <div class="progress-indicator"><span>Content Being Prepared</span><strong>${s.contentPending}</strong><small>syllabus micro-topics not yet released as learning content</small></div>
        <div class="progress-indicator"><span>Started</span><strong>${s.started}</strong><small>micro-topics with a recorded start</small></div>
        <div class="progress-indicator"><span>Learned</span><strong>${s.learned}</strong><small>learning checkpoint completed</small></div>
        <div class="progress-indicator"><span>Actively Recalled</span><strong>${s.activelyRecalled}</strong><small>recall checkpoint completed</small></div>
        <div class="progress-indicator"><span>Revision</span><strong>${s.revision}</strong><small>at least one revision checkpoint recorded</small></div>
        <div class="progress-indicator"><span>Mastered</span><strong>${s.mastered}</strong><small>learning + recall + a correct mapped question + at least two spaced revisions</small></div>
        <div class="progress-indicator"><span>Mastery among learned</span><strong>${s.masteryAmongLearned}%</strong><small>share of learned concepts that meet the full mastery gate</small></div>
      </div></section>
  <section class="progress-category card"><div class="progress-category-head"><div><div class="eyebrow">LEARNING</div><h2>Build your understanding across the syllabus.</h2><p>See how far you’ve explored the syllabus, what you’ve fully learned, and where you can begin next.</p></div></div><div class="progress-indicators">
        <div class="progress-indicator"><span>Topics Mastered</span><strong>${topics.mastered}</strong><small>all micro-topics in the topic mastered</small></div>
        <div class="progress-indicator"><span>Topics Explored</span><strong>${topics.touched}</strong><small>at least one micro-topic started</small></div>
        <div class="progress-indicator"><span>Topics Not Touched Yet</span><strong>${topics.untouched}</strong><small>no micro-topic started yet</small></div>
      </div></section>
      <section class="progress-category card"><div class="progress-category-head"><div><div class="eyebrow">REVISION</div><h2>Keep important concepts coming back.</h2><p>See what you’ve already revised, what needs another review now, and which topics have not entered your revision cycle yet.</p></div></div><div class="progress-indicators">
        <div class="progress-indicator"><span>Topics Revised</span><strong>${topics.revised}</strong><small>revision activity recorded</small></div>
        <div class="progress-indicator"><span>Topics Pending for Revision</span><strong>${topics.pending}</strong><small>revision currently due</small></div>
        <div class="progress-indicator"><span>Topics Not Yet in Revision Process</span><strong>${topics.notRevision}</strong><small>no revision checkpoint recorded</small></div>
      </div></section>
      <section class="progress-category card"><div class="progress-category-head"><div><div class="eyebrow">CALIBRATION</div><h2>Check how accurately you judge your recall.</h2><p>Compare your pre-reveal confidence against your actual recall to catch overconfident blind spots and fragile memory early.</p></div></div><div class="progress-indicators">
        <div class="progress-indicator"><span>Overconfident Blind Spots</span><strong>${s.overconfident}</strong><small>high confidence paired with Again or Hard; scheduled sooner</small></div>
        <div class="progress-indicator"><span>Fragile Recalls</span><strong>${s.underconfident}</strong><small>low confidence paired with Good or Easy; kept in retention</small></div>
        <div class="progress-indicator"><span>Calibrated Recalls</span><strong>${s.calibrated}</strong><small>pre-reveal confidence aligned with recall performance</small></div>
      </div></section>
      <section class="progress-category card"><div class="progress-category-head"><div><div class="eyebrow">PRACTICE</div><h2>See how well you are applying what you know.</h2><p>See how accurately you’re answering questions, where errors are occurring, and how much practice you’ve completed.</p></div></div><div class="progress-indicators">
        <div class="progress-indicator"><span>Accuracy</span><strong>${s.accuracy}%</strong><small>answered questions correct</small></div>
        <div class="progress-indicator"><span>Error Rate</span><strong>${errorRate}%</strong><small>answered questions incorrect</small></div>
        <div class="progress-indicator"><span>Total Questions Attempted</span><strong>${s.answers}</strong><small>questions answered across practice</small></div>
      </div></section>
    </div>
  </section>
  <section class="progress-analysis panel"><div class="eyebrow">WHAT YOUR PROGRESS TELLS YOU</div><h2>${interpretation.title}</h2><p>${interpretation.note}</p><ul>${interpretation.focus.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul></section>
  <section class="progress-next card"><div><div class="eyebrow">WHAT SHOULD YOU DO NEXT?</div><p>${nextAction.note}</p></div><a class="btn primary" href="${nextAction.href}">${nextAction.label} <span>→</span></a></section>`;
}
function progressInterpretation(s){
  if(!s.available) return {title:'Your syllabus map is ready; learner-ready content is still being prepared.',note:'The syllabus structure is available, but no micro-topic explanation has been released in the content library yet. This dashboard will not treat an unavailable lesson as learned or mastered. You can still use the question bank while lesson content is prepared.',focus:['Use the syllabus map to see the full scope','Practise available MCQs and PYQs','Return to Learn when micro-topic content is released']};
  if(!s.started) return {title:'Start with understanding, then build recall.',note:'You have not started any micro-topics yet. Use Learn to build your foundation, then use recall and practice to turn new understanding into something you can recall.',focus:['Build syllabus coverage','Check your recall after learning','Schedule revision after completing a concept']};
  if(s.coverage>=s.mastery+25 && s.coverage>=25) return {title:'Your coverage is ahead of your mastery.',note:'You have explored more concepts than you have secured. This is a useful point to slow down, recall what you know, and revisit concepts that are not yet stable.',focus:['Strengthen concept mastery','Use recall before reopening notes','Return through scheduled revision']};
  if(s.answers>=10 && s.accuracy<60) return {title:'Your question performance needs more attention.',note:'Your answered questions show that application is currently less secure than it needs to be. Use Practice to identify whether errors come from concept gaps, similar theories, or difficulty applying what you know.',focus:['Review missed questions','Revisit the linked concepts','Practice again after learning from the errors']};
  if(s.started>=10 && s.revisionScheduled<s.started*0.5) return {title:'Your learning needs more scheduled revision.',note:'You have started learning several concepts, but fewer than half have a revision checkpoint recorded. Use spaced revision so important ideas return after you have had time away from them.',focus:['Schedule revision after learning','Recall before checking explanations','Keep returning to concepts over time']};
  if(s.mastery>=s.coverage*0.75 && s.retention<50) return {title:'Your concepts are being mastered, but spaced return is still developing.',note:'Your mastery signal is relatively strong compared with your coverage, while fewer started concepts have a scheduled revision checkpoint. Keep returning to older concepts rather than only adding new ones.',focus:['Use scheduled revision','Mix older and newer concepts','Check recall before reviewing']};
  return {title:'Your learning is building across the main stages.',note:'Your signals show activity across learning, mastery, questions, and revision. Keep using the full cycle rather than relying on one study method alone.',focus:['Continue learning new concepts','Test recall and practice','Use spaced revision']};
}
function render(){
  const page=document.body?.dataset?.page||'';
  const activeNav=page==='practice-session'?'practice':(page==='active-recall'&&Q.get('from')==='revision')?'revision':page;
  document.querySelectorAll('.nav-link[data-nav]').forEach(link=>link.classList.toggle('active',link.dataset.nav===activeNav));
  const routes={home,learn:learnPage,learner:learnerPage,'deep-dive':deepDive,'active-recall':activeRecall,start:startPage,daily3,'daily-practice':dailyPractice,unit:unitPage,topic:topicPage,microtopic:micro,practice, 'practice-session':practice,revision,progress};
  const fn=routes[page];
  if(typeof fn==='function') fn();
  else console.warn('No renderer registered for page:',page);
}
function safeRender(){
  try{render()}catch(err){
    console.error('NET Psychology page render failed:',err);
    const root=document.querySelector('#practiceApp,#practiceSessionApp,#startPage,#homeHero,#revisionApp,#microPage,#topicPage,#unitPage,#activeRecallPage,#learnUnits');
    if(root&&!root.innerHTML.trim()) root.innerHTML='<section class="panel empty"><h1>This section could not be rendered.</h1><p>Please refresh once the site connection is available.</p><button class="btn primary" type="button" data-action="reload">Retry</button></section>';
  }
}
if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register(urlFor('sw.js')).catch(()=>{}));}

loadStudyData().catch(err=>{
  console.error('NET Psychology data loading failed:',err);
  const shell=document.querySelector('main.shell');
  if(shell) shell.innerHTML='<section class="panel empty"><h1>Study data could not be loaded.</h1><p>Please refresh once the site connection is available.</p><button class="btn primary" type="button" data-action="reload">Retry</button></section>';
});
})();