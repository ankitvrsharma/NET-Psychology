/**
 * Browser entry point: load optional account persistence before the shared learner runtime.
 * Local learning remains available when remote authentication is unconfigured or unavailable.
 */
(function(){
'use strict';
// GitHub Pages is served over HTTPS. Redirect an accidentally opened HTTP copy before app/auth requests run.
if(location.protocol==='http:'&&!['localhost','127.0.0.1'].includes(location.hostname)){location.replace('https://'+location.host+location.pathname+location.search+location.hash);return;}
const VERSION='1.2.3';
const rawBase=document.body?.dataset?.base||window.NETPSY_BASE||'./';
const BASE=rawBase.endsWith('/')?rawBase:rawBase+'/';
window.NETPSY_BASE=BASE;
const config=document.createElement('script');
config.src=BASE+'supabase-config.js?v='+VERSION;
config.async=false;
config.onload=loadAuth;
config.onerror=loadAuth;
document.head.appendChild(config);
function loadAuth(){
  const auth=document.createElement('script');
  auth.src=BASE+'app/supabase-auth.js?v='+VERSION;
  auth.async=false;
  auth.onload=()=>{loadRuntime();Promise.resolve(window.NETPSY_AUTH?.ready).catch(()=>{});const navScript=document.createElement('script');navScript.src=BASE+'app/admin-navigation.js?v=1.0.0';navScript.async=false;document.head.appendChild(navScript);};
  auth.onerror=loadRuntime;
  document.head.appendChild(auth);
}
function loadRuntime(){
  const runtime=document.createElement('script');
  runtime.src=BASE+'app/runtime.js?v=1.2.4';
  runtime.async=false;
  runtime.onerror=()=>console.error('NET Psychology learner runtime could not be loaded.');
  document.head.appendChild(runtime);
}
})();