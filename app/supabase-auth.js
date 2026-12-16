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
async function request(path,options={}){const token=options.token||session?.access_token;if(!token&&!path.startsWith('/auth/v1/signup')&&!path.startsWith('/auth/v1/token')&&!path.startsWith('/auth/v1/resend'))throw new Error('Not signed in');const r=await fetch(SUPABASE_URL+path,{...options,headers:{...headers(token),...(options.headers||{})}});const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}if(!r.ok)throw new Error(data?.msg||data?.message||data?.error_description||'Supabase request failed ('+r.status+')');return data}
async function loadProfile(){if(!user?.id)return null;try{const rows=await request('/rest/v1/profiles?select=id,email,display_name,role&id=eq.'+encodeURIComponent(user.id)+'&limit=1');return rows?.[0]||null}catch{return null}}
async function loadSession(){const raw=localStorage.getItem(SESSION_KEY);if(!raw)return null;try{session=JSON.parse(raw);if(!session?.access_token)throw new Error('No cached session');user=session.user||null;window.dispatchEvent(new CustomEvent('netpsy-auth-ready',{detail:{user}}));try{user=await request('/auth/v1/user');session.user=user;localStorage.setItem(SESSION_KEY,JSON.stringify(session))}catch{if(session.refresh_token){try{session=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({refresh_token:session.refresh_token})});if(session?.user?.id){user=session.user}else{localStorage.setItem(SESSION_KEY,JSON.stringify(session));user=await request('/auth/v1/user');session.user=user}localStorage.setItem(SESSION_KEY,JSON.stringify(session))}catch{}}}return session}catch{session=user=profile=null;return null}}
async function loadRemoteState(){if(!user?.id)return null;try{const rows=await request('/rest/v1/learning_state?select=state,updated_at&user_id=eq.'+encodeURIComponent(user.id)+'&limit=1');return rows?.[0]?.state||null}catch{return null}}
async function syncState(){if(!user?.id)return false;try{let state={};try{state=JSON.parse(localStorage.getItem(STATE_KEY)||'{}')}catch{}await request('/rest/v1/learning_state?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({user_id:user.id,state,updated_at:new Date().toISOString()})});return true}catch{return false}}
function scheduleSync(){clearTimeout(syncTimer);syncTimer=setTimeout(syncState,1000)}
function installPersistence(){if(Storage.prototype.__netPsyWrapped){rawSetItem=Storage.prototype.__netPsyOriginalSetItem||rawSetItem;return}const original=Storage.prototype.setItem;rawSetItem=original;Storage.prototype.__netPsyOriginalSetItem=original;Storage.prototype.__netPsyWrapped=true;Storage.prototype.setItem=function(k,v){const result=original.call(this,k,v);if(this===localStorage&&k===STATE_KEY&&user)scheduleSync();return result}}
async function ensureState(){const uid=user?.id;if(!uid)return;const remote=await loadRemoteState();if(user?.id!==uid)return;let local=null;try{local=JSON.parse(localStorage.getItem(STATE_KEY)||'null')}catch{}if(remote&&typeof remote==='object'){const merged={...(remote||{}),...(local||{})};if(Array.isArray(remote._practiceHistory)||Array.isArray(local?._practiceHistory)){const seen=new Set(),history=[];for(const item of [...(remote._practiceHistory||[]),...(local?._practiceHistory||[])]){const id=stableStringify(item);if(!seen.has(id)){seen.add(id);history.push(item)}}merged._practiceHistory=history}if(user?.id!==uid)return;setLocalRaw(STATE_KEY,JSON.stringify(merged));if(!deepEqual(merged,remote)){if(user?.id!==uid)return;await syncState()}}else if(local&&Object.keys(local).length){if(user?.id!==uid)return;await syncState()}}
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
async function signIn(email,password){const data=await request('/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({email,password})});session=data;user=data.user;localStorage.setItem(SESSION_KEY,JSON.stringify(session));const [loadedProfile]=await Promise.all([loadProfile(),ensureState()]);profile=loadedProfile;return{user,profile}}
async function signOut(){clearTimeout(syncTimer);syncTimer=null;const token=session?.access_token;localStorage.removeItem(SESSION_KEY);session=user=profile=null;try{if(token)await request('/auth/v1/logout',{method:'POST',token})}catch{}}
async function init(){installPersistence();if(!KEY)return null;await loadSession();if(user?.id){const uid=user.id;const profilePromise=loadProfile();ensureState().catch(()=>{});const loadedProfile=await profilePromise;if(user?.id===uid)profile=loadedProfile}else{profile=null}window.dispatchEvent(new CustomEvent('netpsy-auth-ready',{detail:{user,profile}}));return{user,profile}}
window.NETPSY_AUTH={ready:init(),signUp,signIn,resendConfirmation,signOut,syncState,githubWrite,isAdmin:()=>profile?.role==='admin',getUser:()=>user,getProfile:()=>profile,getSession:()=>session,config:{url:SUPABASE_URL,ref:REF}};
})();
