(function(){'use strict';
const REF='ncndgskqkczfurfiycng';
const SUPABASE_URL='https://'+REF+'.supabase.co';
const KEY=(window.NETPSY_SUPABASE_CONFIG&&window.NETPSY_SUPABASE_CONFIG.publishableKey)||'';
const SESSION_KEY='netPsychSupabaseSession',STATE_KEY='netPsychProgress';
let session=null,user=null,profile=null,syncTimer=null,rawSetItem=null;
const headers=token=>({apikey:KEY,Authorization:'Bearer '+(token||KEY),'Content-Type':'application/json'});
function setLocalRaw(k,v){(rawSetItem||Storage.prototype.setItem).call(localStorage,k,v)}
function deepEqual(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;const aArr=Array.isArray(a),bArr=Array.isArray(b);if(aArr!==bArr)return false;if(aArr){if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(!deepEqual(a[i],b[i]))return false;return true}const keysA=Object.keys(a),keysB=Object.keys(b);if(keysA.length!==keysB.length)return false;for(const k of keysA){if(!Object.prototype.hasOwnProperty.call(b,k)||!deepEqual(a[k],b[k]))return false}return true}
function stableStringify(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(stableStringify).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stableStringify(v[k])).join(',')+'}'}

let applyingRemote=false;
const PATHWAY_KEYS=['netPsychDaily3','netPsychDailyLearning','netPsychDailyPractice','netPsychPracticeSeen','netPsychQuickLearnCycle','netPsychDailyPracticeStarted','netPsychActivePracticeSession'];
const PLAIN_STRING_PATHWAY_KEYS=new Set(['netPsychDailyPracticeStarted']);
const PRACTICE_CHECKPOINT_TTL_MS=24*60*60*1000;
const MAX_SYNC_RETRIES=3;
const SYNC_KEYS=new Set([STATE_KEY,...PATHWAY_KEYS]);
const STATUS_RANK={NEW:0,LEARNING:1,RETENTION:2,MASTERED:3};
function isPlainObject(value){return Boolean(value)&&typeof value==='object'&&!Array.isArray(value)}
function safeParseJSON(raw,fallback){if(typeof raw!=='string'||!raw)return fallback;try{const parsed=JSON.parse(raw);return parsed===undefined?fallback:parsed}catch{return fallback}}
function canonicalize(value){
  if(Array.isArray(value))return value.map(canonicalize);
  if(isPlainObject(value)){
    const out={};
    for(const k of Object.keys(value).sort())if(value[k]!==undefined)out[k]=canonicalize(value[k]);
    return out;
  }
  return value;
}
function canonicalStringify(value){return JSON.stringify(canonicalize(value))}
function canonicalEquals(a,b){return canonicalStringify(a)===canonicalStringify(b)}
function parseTimestamp(value){
  if(typeof value==='number')return Number.isFinite(value)?value:NaN;
  if(typeof value!=='string'||!value.trim())return NaN;
  return Date.parse(value);
}
function pickEarliestTimestamp(a,b){
  const ta=parseTimestamp(a),tb=parseTimestamp(b);
  const va=Number.isFinite(ta),vb=Number.isFinite(tb);
  if(va&&vb)return ta<=tb?a:b;
  if(va)return a;
  if(vb)return b;
  return undefined;
}
function pickLatestTimestamp(a,b){
  const ta=parseTimestamp(a),tb=parseTimestamp(b);
  const va=Number.isFinite(ta),vb=Number.isFinite(tb);
  if(va&&vb)return ta>=tb?a:b;
  if(va)return a;
  if(vb)return b;
  return undefined;
}
function mergeHistory(remoteList,localList,cap){
  const combined=[...(Array.isArray(remoteList)?remoteList:[]),...(Array.isArray(localList)?localList:[])];
  const seen=new Set(),unique=[];
  for(const item of combined){
    if(item===undefined)continue;
    const id=canonicalStringify(item);
    if(!seen.has(id)){seen.add(id);unique.push(item)}
  }
  const indexed=unique.map((item,idx)=>({item,idx,ts:parseTimestamp(item?.at)}));
  indexed.sort((a,b)=>{
    const va=Number.isFinite(a.ts),vb=Number.isFinite(b.ts);
    if(va&&vb&&a.ts!==b.ts)return a.ts-b.ts;
    if(va!==vb)return va?1:-1;
    return a.idx-b.idx;
  });
  return indexed.map(x=>x.item).slice(-cap);
}
function compareRevisionRecency(r,l){
  const rcR=Math.max(0,Number(r?.revisionCount)||0),rcL=Math.max(0,Number(l?.revisionCount)||0);
  if(rcR!==rcL)return rcR-rcL;
  const lrR=parseTimestamp(r?.lastRevision),lrL=parseTimestamp(l?.lastRevision);
  const vLrR=Number.isFinite(lrR),vLrL=Number.isFinite(lrL);
  if(vLrR&&vLrL&&lrR!==lrL)return lrR-lrL;
  if(vLrR!==vLrL)return vLrR?1:-1;
  const lastR=parseTimestamp(r?.last),lastL=parseTimestamp(l?.last);
  const vLastR=Number.isFinite(lastR),vLastL=Number.isFinite(lastL);
  if(vLastR&&vLastL&&lastR!==lastL)return lastR-lastL;
  if(vLastR!==vLastL)return vLastR?1:-1;
  return 0;
}
function mergeRecallNotes(remoteNotes,localNotes,preferLocalOnTie){
  const rNotes=isPlainObject(remoteNotes)?remoteNotes:null;
  const lNotes=isPlainObject(localNotes)?localNotes:null;
  if(!rNotes&&!lNotes)return undefined;
  const merged={};
  const keys=new Set([...Object.keys(rNotes||{}),...Object.keys(lNotes||{})]);
  for(const k of keys){
    const rv=rNotes?rNotes[k]:undefined;
    const lv=lNotes?lNotes[k]:undefined;
    let chosen;
    if(rv!==undefined&&lv!==undefined){
      const tr=parseTimestamp(rv?.at),tl=parseTimestamp(lv?.at);
      const vr=Number.isFinite(tr),vl=Number.isFinite(tl);
      if(vr&&vl&&tr!==tl)chosen=tl>tr?lv:rv;
      else if(vr!==vl)chosen=vl?lv:rv;
      else chosen=preferLocalOnTie?lv:rv;
    }else{
      chosen=lv!==undefined?lv:rv;
    }
    if(chosen!==undefined)merged[k]=isPlainObject(chosen)?{...chosen}:chosen;
  }
  return merged;
}
function cloneShallowMap(map){
  const out={};
  if(!isPlainObject(map))return out;
  for(const k of Object.keys(map)){
    const v=map[k];
    if(v!==undefined)out[k]=isPlainObject(v)?{...v}:v;
  }
  return out;
}
function mergeAdaptiveProfile(remoteProfile,localProfile){
  const r=isPlainObject(remoteProfile)?remoteProfile:null;
  const l=isPlainObject(localProfile)?localProfile:null;
  if(!r&&!l)return {};
  if(!r||!l){
    const only=r||l;
    const copy={...only};
    if(isPlainObject(only.diagnosticScores))copy.diagnosticScores=cloneShallowMap(only.diagnosticScores);
    if(isPlainObject(only.unitFamiliarity))copy.unitFamiliarity=cloneShallowMap(only.unitFamiliarity);
    return copy;
  }
  const rAt=parseTimestamp(r.updatedAt),lAt=parseTimestamp(l.updatedAt);
  const vR=Number.isFinite(rAt),vL=Number.isFinite(lAt);
  const localIsNewer=(vR&&vL)?lAt>rAt:(vL&&!vR);
  const newer=localIsNewer?l:r;
  const older=localIsNewer?r:l;
  const merged={...older,...newer};
  if(r.version!==undefined||l.version!==undefined){
    merged.version=Math.max(Number(r.version)||1,Number(l.version)||1);
  }
  merged.diagnosticScores={...cloneShallowMap(older.diagnosticScores),...cloneShallowMap(newer.diagnosticScores)};
  merged.unitFamiliarity={...cloneShallowMap(older.unitFamiliarity),...cloneShallowMap(newer.unitFamiliarity)};
  for(const field of ['dailyTarget','targetExamDate']){
    if(newer[field]!==undefined)merged[field]=newer[field];
    else if(older[field]!==undefined)merged[field]=older[field];
  }
  if(newer.placementMode!=null)merged.placementMode=newer.placementMode;
  else if(older.placementMode!=null)merged.placementMode=older.placementMode;
  else if('placementMode' in newer||'placementMode' in older)merged.placementMode=null;
  const diagAt=pickLatestTimestamp(r.diagnosticCompletedAt,l.diagnosticCompletedAt);
  if(diagAt!==undefined)merged.diagnosticCompletedAt=diagAt;
  else if('diagnosticCompletedAt' in newer||'diagnosticCompletedAt' in older)merged.diagnosticCompletedAt=null;
  const updatedAt=pickLatestTimestamp(r.updatedAt,l.updatedAt);
  if(updatedAt!==undefined)merged.updatedAt=updatedAt;
  else if('updatedAt' in newer||'updatedAt' in older)merged.updatedAt=null;
  return merged;
}
function mergeMicrotopicRecord(remoteRec,localRec){
  const r=isPlainObject(remoteRec)?remoteRec:null;
  const l=isPlainObject(localRec)?localRec:null;
  if(!r&&!l)return {};
  const cmp=compareRevisionRecency(r,l);
  const winner=cmp>=0?(r||l):(l||r);
  const other=winner===r?l:r;
  const merged={...(other||{}),...(winner||{})};
  const statusR=typeof r?.status==='string'&&Object.prototype.hasOwnProperty.call(STATUS_RANK,r.status)?r.status:null;
  const statusL=typeof l?.status==='string'&&Object.prototype.hasOwnProperty.call(STATUS_RANK,l.status)?l.status:null;
  const rankR=statusR?STATUS_RANK[statusR]:-1;
  const rankL=statusL?STATUS_RANK[statusL]:-1;
  if(rankR>=0||rankL>=0)merged.status=rankR>=rankL?statusR:statusL;
  if(r?.started!==undefined||l?.started!==undefined)merged.started=Boolean(r?.started||l?.started);
  if(typeof r?.stage==='number'||typeof l?.stage==='number')merged.stage=Math.max(Number(r?.stage)||0,Number(l?.stage)||0);
  if(typeof r?.lastCompletedStage==='number'||typeof l?.lastCompletedStage==='number')merged.lastCompletedStage=Math.max(Number(r?.lastCompletedStage??-1),Number(l?.lastCompletedStage??-1));
  for(const field of ['learnedAt','recallCompletedAt','revisionStartedAt']){
    const earliest=pickEarliestTimestamp(r?.[field],l?.[field]);
    if(earliest!==undefined)merged[field]=earliest;
    else delete merged[field];
  }
  for(const field of ['last','lastRevision']){
    const latest=pickLatestTimestamp(r?.[field],l?.[field]);
    if(latest!==undefined)merged[field]=latest;
    else delete merged[field];
  }
  for(const field of ['revisionCount','next','nextInterval','rating','lastRating']){
    if(winner&&winner[field]!==undefined)merged[field]=winner[field];
    else if(other&&other[field]!==undefined)merged[field]=other[field];
    else delete merged[field];
  }
  for(const field of ['calibrationFlag','lastConfidence']){
    if(winner&&winner[field]!==undefined)merged[field]=winner[field];
    else delete merged[field];
  }
  if(isPlainObject(r?.recallNotes)||isPlainObject(l?.recallNotes)){
    merged.recallNotes=mergeRecallNotes(r?.recallNotes,l?.recallNotes,winner===l);
  }
  if(merged.status==='MASTERED'){
    merged.next=null;
    merged.nextInterval=null;
  }
  if(Array.isArray(r?.mcqHistory)||Array.isArray(l?.mcqHistory))merged.mcqHistory=mergeHistory(r?.mcqHistory,l?.mcqHistory,50);
  if(Array.isArray(r?.revisionHistory)||Array.isArray(l?.revisionHistory))merged.revisionHistory=mergeHistory(r?.revisionHistory,l?.revisionHistory,20);
  return merged;
}
function mergeProgressState(remote,local){
  const r=isPlainObject(remote)?remote:{};
  const l=isPlainObject(local)?local:{};
  const merged={};
  const keys=new Set([...Object.keys(r),...Object.keys(l)]);
  for(const k of keys){
    if(k==='_pathway'||k==='_practiceHistory')continue;
    const rv=r[k],lv=l[k];
    if(k==='_adaptiveProfile'){
      if(isPlainObject(rv)||isPlainObject(lv))merged._adaptiveProfile=mergeAdaptiveProfile(rv,lv);
      else if(lv!==undefined)merged._adaptiveProfile=lv;
      else if(rv!==undefined)merged._adaptiveProfile=rv;
      continue;
    }
    if(isPlainObject(rv)||isPlainObject(lv))merged[k]=mergeMicrotopicRecord(rv,lv);
    else if(lv!==undefined)merged[k]=lv;
    else if(rv!==undefined)merged[k]=rv;
  }
  if(Array.isArray(r._practiceHistory)||Array.isArray(l._practiceHistory)){
    merged._practiceHistory=mergeHistory(r._practiceHistory,l._practiceHistory,500);
  }
  return merged;
}
function unionStrings(a,b,cap){
  const seen=new Set(),out=[];
  for(const item of [...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])]){
    if(item===undefined||item===null)continue;
    const str=String(item);
    if(!str||seen.has(str))continue;
    seen.add(str);
    out.push(str);
  }
  return cap?out.slice(-cap):out;
}
function pickNewerDateString(a,b){
  const sa=typeof a==='string'?a.trim():'',sb=typeof b==='string'?b.trim():'';
  if(sa&&sb)return sa>=sb?sa:sb;
  return sa||sb||undefined;
}
function isFreshPracticeSession(session,nowMs){
  if(!isPlainObject(session))return false;
  const ts=parseTimestamp(session.updatedAt);
  return Number.isFinite(ts)&&ts>0&&(nowMs-ts)<=PRACTICE_CHECKPOINT_TTL_MS;
}
function mergePathwayState(remotePathway,localPathway,nowMs=Date.now()){
  const r=isPlainObject(remotePathway)?remotePathway:{};
  const l=isPlainObject(localPathway)?localPathway:{};
  const merged={};
  const rD3=isPlainObject(r.netPsychDaily3)?r.netPsychDaily3:null;
  const lD3=isPlainObject(l.netPsychDaily3)?l.netPsychDaily3:null;
  if(rD3||lD3){
    if(rD3&&lD3){
      const dR=String(rD3.date||''),dL=String(lD3.date||'');
      if(dR>dL)merged.netPsychDaily3={...rD3};
      else if(dL>dR)merged.netPsychDaily3={...lD3};
      else{
        const lenR=Array.isArray(rD3.items)?rD3.items.length:0;
        const lenL=Array.isArray(lD3.items)?lD3.items.length:0;
        merged.netPsychDaily3=lenL>lenR?{...lD3}:{...rD3};
      }
    }else merged.netPsychDaily3={...(rD3||lD3)};
  }
  const rDP=isPlainObject(r.netPsychDailyPractice)?r.netPsychDailyPractice:null;
  const lDP=isPlainObject(l.netPsychDailyPractice)?l.netPsychDailyPractice:null;
  if(rDP||lDP){
    if(rDP&&lDP){
      const dR=String(rDP.date||''),dL=String(lDP.date||'');
      if(dR>dL)merged.netPsychDailyPractice={...rDP};
      else if(dL>dR)merged.netPsychDailyPractice={...lDP};
      else{
        const hasIdsR=Array.isArray(rDP.ids)&&rDP.ids.length>0;
        const hasIdsL=Array.isArray(lDP.ids)&&lDP.ids.length>0;
        merged.netPsychDailyPractice=(!hasIdsR&&hasIdsL)?{...lDP}:{...rDP};
      }
    }else merged.netPsychDailyPractice={...(rDP||lDP)};
  }
  const rDL=isPlainObject(r.netPsychDailyLearning)?r.netPsychDailyLearning:null;
  const lDL=isPlainObject(l.netPsychDailyLearning)?l.netPsychDailyLearning:null;
  if(rDL||lDL){
    const entry={
      served:unionStrings(rDL?.served,lDL?.served),
      cycle:Math.max(Number(rDL?.cycle)||0,Number(lDL?.cycle)||0)
    };
    const lastDate=pickNewerDateString(rDL?.lastDate,lDL?.lastDate);
    if(lastDate!==undefined)entry.lastDate=lastDate;
    merged.netPsychDailyLearning=entry;
  }
  const rQL=isPlainObject(r.netPsychQuickLearnCycle)?r.netPsychQuickLearnCycle:null;
  const lQL=isPlainObject(l.netPsychQuickLearnCycle)?l.netPsychQuickLearnCycle:null;
  if(rQL||lQL){
    merged.netPsychQuickLearnCycle={
      cycle:Math.max(Number(rQL?.cycle)||0,Number(lQL?.cycle)||0),
      seen:unionStrings(rQL?.seen,lQL?.seen)
    };
  }
  const rSeen=Array.isArray(r.netPsychPracticeSeen)?r.netPsychPracticeSeen:null;
  const lSeen=Array.isArray(l.netPsychPracticeSeen)?l.netPsychPracticeSeen:null;
  if(rSeen||lSeen){
    merged.netPsychPracticeSeen=unionStrings(rSeen,lSeen,5000);
  }
  const dailyStarted=pickNewerDateString(r.netPsychDailyPracticeStarted,l.netPsychDailyPracticeStarted);
  if(dailyStarted!==undefined){
    merged.netPsychDailyPracticeStarted=dailyStarted;
  }
  const rSess=isFreshPracticeSession(r.netPsychActivePracticeSession,nowMs)?r.netPsychActivePracticeSession:null;
  const lSess=isFreshPracticeSession(l.netPsychActivePracticeSession,nowMs)?l.netPsychActivePracticeSession:null;
  if(rSess||lSess){
    if(rSess&&lSess){
      const tsR=parseTimestamp(rSess.updatedAt),tsL=parseTimestamp(lSess.updatedAt);
      merged.netPsychActivePracticeSession=tsL>tsR?{...lSess}:{...rSess};
    }else{
      merged.netPsychActivePracticeSession={...(rSess||lSess)};
    }
  }
  return merged;
}
function readLocalProgress(){
  const parsed=safeParseJSON(localStorage.getItem(STATE_KEY),null);
  if(!isPlainObject(parsed))return {};
  const copy={...parsed};
  delete copy._pathway;
  return copy;
}
function readLocalPathway(){
  const pathway={};
  for(const k of PATHWAY_KEYS){
    const raw=localStorage.getItem(k);
    if(raw===null)continue;
    if(PLAIN_STRING_PATHWAY_KEYS.has(k)){
      const trimmed=String(raw).trim();
      if(trimmed)pathway[k]=trimmed;
      continue;
    }
    const parsed=safeParseJSON(raw,null);
    if(k==='netPsychPracticeSeen'){
      if(Array.isArray(parsed))pathway[k]=parsed;
    }else if(isPlainObject(parsed)){
      pathway[k]=parsed;
    }
  }
  return pathway;
}
function writeLocalMergedState(merged,mergedPathway){
  applyingRemote=true;
  try{
    setLocalRaw(STATE_KEY,JSON.stringify(merged));
    for(const k of PATHWAY_KEYS){
      if(mergedPathway[k]!==undefined){
        setLocalRaw(k,PLAIN_STRING_PATHWAY_KEYS.has(k)?String(mergedPathway[k]):JSON.stringify(mergedPathway[k]));
      }
    }
  }finally{applyingRemote=false}
}
async function request(path,options={}){const token=options.token||session?.access_token;if(!token&&!path.startsWith('/auth/v1/signup')&&!path.startsWith('/auth/v1/token')&&!path.startsWith('/auth/v1/resend'))throw new Error('Not signed in');const r=await fetch(SUPABASE_URL+path,{...options,headers:{...headers(token),...(options.headers||{})}});const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}if(!r.ok){const err=new Error(data?.msg||data?.message||data?.error_description||'Supabase request failed ('+r.status+')');err.status=r.status;throw err}return data}
async function loadProfile(){if(!user?.id)return null;try{const rows=await request('/rest/v1/profiles?select=id,email,display_name,role&id=eq.'+encodeURIComponent(user.id)+'&limit=1');return rows?.[0]||null}catch{return null}}
async function loadSession(){const raw=localStorage.getItem(SESSION_KEY);if(!raw)return null;try{session=JSON.parse(raw);if(!session?.access_token)throw new Error('No cached session');user=session.user||null;window.dispatchEvent(new CustomEvent('netpsy-auth-ready',{detail:{user}}));try{user=await request('/auth/v1/user');session.user=user;localStorage.setItem(SESSION_KEY,JSON.stringify(session))}catch{if(session.refresh_token){try{session=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({refresh_token:session.refresh_token})});if(session?.user?.id){user=session.user}else{localStorage.setItem(SESSION_KEY,JSON.stringify(session));user=await request('/auth/v1/user');session.user=user}localStorage.setItem(SESSION_KEY,JSON.stringify(session))}catch{}}}return session}catch{session=user=profile=null;return null}}
async function loadRemoteRow(){
  if(!user?.id)return null;
  const rows=await request('/rest/v1/learning_state?select=state,updated_at&user_id=eq.'+encodeURIComponent(user.id)+'&limit=1');
  if(!Array.isArray(rows)||!rows.length)return {exists:false,state:null,updated_at:null};
  return {exists:true,state:isPlainObject(rows[0]?.state)?rows[0].state:null,updated_at:rows[0]?.updated_at??null};
}
async function loadRemoteState(){
  try{
    const row=await loadRemoteRow();
    return row?.state||null;
  }catch{return null}
}
async function syncState(prefetchedRemoteRow){
  const uid=user?.id;
  if(!uid)return false;
  try{
    for(let attempt=0;attempt<=MAX_SYNC_RETRIES;attempt++){
      if(user?.id!==uid)return false;
      const usePrefetched=attempt===0&&isPlainObject(prefetchedRemoteRow)&&Object.prototype.hasOwnProperty.call(prefetchedRemoteRow,'exists');
      const remoteRow=usePrefetched?prefetchedRemoteRow:await loadRemoteRow();
      if(!remoteRow||user?.id!==uid)return false;
      const local=readLocalProgress();
      const localPathway=readLocalPathway();
      const remoteState=remoteRow.exists&&isPlainObject(remoteRow.state)?remoteRow.state:null;
      const merged=remoteState?mergeProgressState(remoteState,local):mergeProgressState({},local);
      const mergedPathway=remoteState?mergePathwayState(remoteState._pathway,localPathway):mergePathwayState({},localPathway);
      const payload={...merged};
      if(Object.keys(mergedPathway).length)payload._pathway=mergedPathway;
      const localChanged=!canonicalEquals(merged,local)||!canonicalEquals(mergedPathway,localPathway);
      if(remoteState&&canonicalEquals(payload,remoteState)){
        if(localChanged){
          writeLocalMergedState(merged,mergedPathway);
          window.dispatchEvent(new CustomEvent('netpsy-state-synced',{detail:{user}}));
        }
        return true;
      }
      let nextUpdatedAt=new Date().toISOString();
      if(typeof remoteRow.updated_at==='string'&&nextUpdatedAt===remoteRow.updated_at){
        const parsedTs=Date.parse(remoteRow.updated_at);
        if(Number.isFinite(parsedTs))nextUpdatedAt=new Date(parsedTs+1).toISOString();
      }
      if(remoteRow.exists){
        const patchUrl='/rest/v1/learning_state?user_id=eq.'+encodeURIComponent(uid)+(remoteRow.updated_at!=null?'&updated_at=eq.'+encodeURIComponent(String(remoteRow.updated_at)):'');
        const updated=await request(patchUrl,{
          method:'PATCH',
          headers:{Prefer:'return=representation'},
          body:JSON.stringify({state:payload,updated_at:nextUpdatedAt})
        });
        if(user?.id!==uid)return false;
        if(Array.isArray(updated)&&updated.length>0){
          writeLocalMergedState(merged,mergedPathway);
          if(localChanged)window.dispatchEvent(new CustomEvent('netpsy-state-synced',{detail:{user}}));
          return true;
        }
        continue;
      }
      try{
        await request('/rest/v1/learning_state',{
          method:'POST',
          headers:{Prefer:'return=representation'},
          body:JSON.stringify({user_id:uid,state:payload,updated_at:nextUpdatedAt})
        });
        if(user?.id!==uid)return false;
        writeLocalMergedState(merged,mergedPathway);
        if(localChanged)window.dispatchEvent(new CustomEvent('netpsy-state-synced',{detail:{user}}));
        return true;
      }catch(err){
        if(err?.status===409)continue;
        throw err;
      }
    }
    return false;
  }catch{return false}
}
function scheduleSync(){clearTimeout(syncTimer);syncTimer=setTimeout(syncState,1000)}
function installPersistence(){
  if(Storage.prototype.__netPsyWrapped){rawSetItem=Storage.prototype.__netPsyOriginalSetItem||rawSetItem;return}
  const original=Storage.prototype.setItem;
  rawSetItem=original;
  Storage.prototype.__netPsyOriginalSetItem=original;
  Storage.prototype.__netPsyWrapped=true;
  Storage.prototype.setItem=function(k,v){
    const result=original.call(this,k,v);
    if(this===localStorage&&SYNC_KEYS.has(k)&&user&&!applyingRemote)scheduleSync();
    return result;
  };
}
async function ensureState(){
  const uid=user?.id;
  if(!uid)return;
  let remoteRow=null;
  try{remoteRow=await loadRemoteRow()}catch{return}
  if(!remoteRow||user?.id!==uid)return;
  const remote=remoteRow.exists&&isPlainObject(remoteRow.state)?remoteRow.state:null;
  const local=readLocalProgress();
  const localPathway=readLocalPathway();
  if(isPlainObject(remote)){
    const merged=mergeProgressState(remote,local);
    const mergedPathway=mergePathwayState(remote._pathway,localPathway);
    if(user?.id!==uid)return;
    writeLocalMergedState(merged,mergedPathway);
    window.dispatchEvent(new CustomEvent('netpsy-state-synced',{detail:{user}}));
    const mergedPayload={...merged};
    if(Object.keys(mergedPathway).length)mergedPayload._pathway=mergedPathway;
    if(!canonicalEquals(mergedPayload,remote)){
      if(user?.id!==uid)return;
      await syncState(remoteRow);
    }
  }else if(Object.keys(local).length||Object.keys(localPathway).length){
    if(user?.id!==uid)return;
    await syncState(remoteRow);
  }
}
async function signUp(email,password,displayName=''){const redirectTo=new URL('login.html?confirmed=1',window.location.href).href;const data=await request('/auth/v1/signup',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({email,password,data:{display_name:displayName},options:{email_redirect_to:redirectTo}})});if(data?.access_token){session=data;user=data.user;localStorage.setItem(SESSION_KEY,JSON.stringify(session));const [loadedProfile]=await Promise.all([loadProfile(),ensureState()]);profile=loadedProfile}return data}
async function resendConfirmation(email){const redirectTo=new URL('login.html?confirmed=1',window.location.href).href;return request('/auth/v1/resend',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({type:'signup',email,options:{email_redirect_to:redirectTo}})})}
async function githubWrite(action,payload={}){
  if(!user?.id)throw new Error('You must be signed in as the site admin.');
  const token=session?.access_token;
  if(!token)throw new Error('Admin session has expired. Please sign in again.');
  const endpoint=SUPABASE_URL+'/functions/v1/admin-github-write';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  let response;
  try{
    response=await fetch(endpoint,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...payload}),signal:controller.signal,credentials:'omit',cache:'no-store'});
  }catch(error){
    if(error?.name==='AbortError') throw new Error('The secure GitHub bridge timed out after 12 seconds.');
    throw new Error('Failed to fetch the secure GitHub bridge. Check that the Supabase Edge Function is deployed, its CORS policy allows this site, and the browser connection is HTTPS.');
  }finally{clearTimeout(timer)}
  const text=await response.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}
  if(!response.ok)throw new Error(data?.message||data?.error||data?.error_description||'Secure GitHub write failed ('+response.status+')');
  return data;
}
async function submitContentFeedback(payload={}){
  if(!KEY)throw new Error('Feedback storage is not configured.');
  const token=session?.access_token||KEY;
  const row={
    content_type:String(payload.content_type||''),
    content_id:String(payload.content_id||''),
    category:String(payload.category||'other'),
    note:String(payload.note||'').trim().slice(0,1000),
    content_version:String(payload.content_version||''),
    status:'open',
    user_id:user?.id||null
  };
  const r=await fetch(SUPABASE_URL+'/rest/v1/content_feedback',{
    method:'POST',
    headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=minimal'},
    body:JSON.stringify(row),
    keepalive:true
  });
  if(!r.ok){
    const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}
    throw new Error(data?.message||data?.error_description||'Could not submit report ('+r.status+')');
  }
  return {ok:true};
}
async function listContentFeedback(status='open'){
  const query=status&&status!=='all'?'&status=eq.'+encodeURIComponent(status):'';
  return request('/rest/v1/content_feedback?select=id,content_type,content_id,category,note,content_version,status,created_at,resolved_at,resolution_note&order=created_at.desc&limit=200'+query);
}
async function updateContentFeedback(id,patch={}){
  if(!id)throw new Error('Missing feedback ID.');
  const body={...patch};
  if(body.status==='resolved'||body.status==='dismissed')body.resolved_at=new Date().toISOString();
  return request('/rest/v1/content_feedback?id=eq.'+encodeURIComponent(id),{
    method:'PATCH',
    headers:{Prefer:'return=representation'},
    body:JSON.stringify(body)
  });
}

async function signIn(email,password){const data=await request('/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({email,password})});session=data;user=data.user;localStorage.setItem(SESSION_KEY,JSON.stringify(session));const [loadedProfile]=await Promise.all([loadProfile(),ensureState()]);profile=loadedProfile;return{user,profile}}
async function signOut(){clearTimeout(syncTimer);syncTimer=null;const token=session?.access_token;localStorage.removeItem(SESSION_KEY);session=user=profile=null;try{if(token)await request('/auth/v1/logout',{method:'POST',token})}catch{}}
async function init(){installPersistence();if(!KEY)return null;await loadSession();if(user?.id){const uid=user.id;const profilePromise=loadProfile();ensureState().catch(()=>{});const loadedProfile=await profilePromise;if(user?.id===uid)profile=loadedProfile}else{profile=null}window.dispatchEvent(new CustomEvent('netpsy-auth-ready',{detail:{user,profile}}));return{user,profile}}
window.NETPSY_AUTH={ready:init(),signUp,signIn,resendConfirmation,signOut,syncState,githubWrite,submitContentFeedback,listContentFeedback,updateContentFeedback,mergeProgressState,mergePathwayState,isAdmin:()=>profile?.role==='admin',getUser:()=>user,getProfile:()=>profile,getSession:()=>session,config:{url:SUPABASE_URL,ref:REF}};
})();
