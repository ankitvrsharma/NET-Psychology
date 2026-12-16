(function(){'use strict';
const REF='ncndgskqkczfurfiycng';
const SUPABASE_URL='https://'+REF+'.supabase.co';
const KEY=(window.NETPSY_SUPABASE_CONFIG&&window.NETPSY_SUPABASE_CONFIG.publishableKey)||'';
const SESSION_KEY='netPsychSupabaseSession',STATE_KEY='netPsychProgress';
let session=null,user=null,profile=null,syncTimer=null;
const headers=token=>({apikey:KEY,Authorization:'Bearer '+(token||KEY),'Content-Type':'application/json'});
async function request(path,options={}){const token=options.token||session?.access_token;if(!token&&!path.startsWith('/auth/v1/signup')&&!path.startsWith('/auth/v1/token')&&!path.startsWith('/auth/v1/resend'))throw new Error('Not signed in');const r=await fetch(SUPABASE_URL+path,{...options,headers:{...headers(token),...(options.headers||{})}});const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}if(!r.ok)throw new Error(data?.msg||data?.message||data?.error_description||'Supabase request failed ('+r.status+')');return data}
async function loadProfile(){if(!user?.id)return null;try{const rows=await request('/rest/v1/profiles?select=id,email,display_name,role&id=eq.'+encodeURIComponent(user.id)+'&limit=1');return rows?.[0]||null}catch{return null}}
async function loadSession(){const raw=localStorage.getItem(SESSION_KEY);if(!raw)return null;try{session=JSON.parse(raw);if(!session?.access_token)throw new Error('No cached session');user=session.user||null;window.dispatchEvent(new CustomEvent('netpsy-auth-ready',{detail:{user}}));try{user=await request('/auth/v1/user');session.user=user;localStorage.setItem(SESSION_KEY,JSON.stringify(session))}catch{if(session.refresh_token){try{session=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({refresh_token:session.refresh_token})});localStorage.setItem(SESSION_KEY,JSON.stringify(session));user=session.user||user;user=await request('/auth/v1/user');session.user=user;localStorage.setItem(SESSION_KEY,JSON.stringify(session))}catch{}}}profile=await loadProfile();window.dispatchEvent(new CustomEvent('netpsy-auth-ready',{detail:{user,profile}}));return session}catch{session=user=profile=null;return null}}
async function loadRemoteState(){if(!user?.id)return null;try{const rows=await request('/rest/v1/learning_state?select=state,updated_at&user_id=eq.'+encodeURIComponent(user.id)+'&limit=1');return rows?.[0]?.state||null}catch{return null}}
async function syncState(){if(!user?.id)return false;try{let state={};try{state=JSON.parse(localStorage.getItem(STATE_KEY)||'{}')}catch{}await request('/rest/v1/learning_state?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({user_id:user.id,state,updated_at:new Date().toISOString()})});return true}catch{return false}}
function scheduleSync(){clearTimeout(syncTimer);syncTimer=setTimeout(syncState,1000)}
function installPersistence(){if(Storage.prototype.__netPsyWrapped)return;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){const result=original.call(this,k,v);if(this===localStorage&&k===STATE_KEY&&user)scheduleSync();return result}}
async function ensureState(){const remote=await loadRemoteState();let local=null;try{local=JSON.parse(localStorage.getItem(STATE_KEY)||'null')}catch{}if(remote&&typeof remote==='object'){const merged={...(remote||{}),...(local||{})};if(Array.isArray(remote._practiceHistory)||Array.isArray(local?._practiceHistory)){const seen=new Set(),history=[];for(const item of [...(remote._practiceHistory||[]),...(local?._practiceHistory||[])]){const id=JSON.stringify(item);if(!seen.has(id)){seen.add(id);history.push(item)}}merged._practiceHistory=history}localStorage.setItem(STATE_KEY,JSON.stringify(merged));if(JSON.stringify(merged)!==JSON.stringify(remote))await syncState()}else if(local&&Object.keys(local).length)await syncState()}
async function signUp(email,password,displayName=''){const redirectTo=new URL('login.html?confirmed=1',window.location.href).href;const data=await request('/auth/v1/signup',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({email,password,data:{display_name:displayName},options:{email_redirect_to:redirectTo}})});if(data?.access_token){session=data;user=data.user;localStorage.setItem(SESSION_KEY,JSON.stringify(session));profile=await loadProfile();await ensureState()}return data}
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
async function signIn(email,password){const data=await request('/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:KEY},body:JSON.stringify({email,password})});session=data;user=data.user;localStorage.setItem(SESSION_KEY,JSON.stringify(session));profile=await loadProfile();await ensureState();return{user,profile}}
async function signOut(){try{if(session?.access_token)await request('/auth/v1/logout',{method:'POST'})}catch{}localStorage.removeItem(SESSION_KEY);session=user=profile=null}
async function init(){installPersistence();if(!KEY)return null;await loadSession();if(user)await ensureState();window.dispatchEvent(new CustomEvent('netpsy-auth-ready',{detail:{user,profile}}));return{user,profile}}
window.NETPSY_AUTH={ready:init(),signUp,signIn,resendConfirmation,signOut,syncState,githubWrite,submitContentFeedback,listContentFeedback,updateContentFeedback,isAdmin:()=>profile?.role==='admin',getUser:()=>user,getProfile:()=>profile,getSession:()=>session,config:{url:SUPABASE_URL,ref:REF}};
})();
