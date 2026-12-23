/**
 * Browser entry point: load optional account persistence before the shared learner runtime.
 * Local learning remains available when remote authentication is unconfigured or unavailable.
 */
(function(){
'use strict';
// GitHub Pages is served over HTTPS. Redirect an accidentally opened HTTP copy before app/auth requests run.
if(location.protocol==='http:'&&!['localhost','127.0.0.1'].includes(location.hostname)){location.replace('https://'+location.host+location.pathname+location.search+location.hash);return;}
const VERSION=window.NETPSY_DATA_VERSION||'1.11.21';
const rawBase=document.body?.dataset?.base||window.NETPSY_BASE||'./';
const BASE=rawBase.endsWith('/')?rawBase:rawBase+'/';
window.NETPSY_BASE=BASE;
function loadAnalytics(){
  const aCfg=document.createElement('script');
  aCfg.src=BASE+'analytics-config.js?v='+VERSION;
  aCfg.async=true;
  const loadHelper=()=>{
    const helper=document.createElement('script');
    helper.src=BASE+'app/analytics.js?v='+VERSION;
    helper.async=true;
    helper.onerror=()=>{};
    document.head.appendChild(helper);
  };
  aCfg.onload=loadHelper;
  aCfg.onerror=loadHelper;
  document.head.appendChild(aCfg);
}
loadAnalytics();
function appendOrderedScript(src,{onload,onerror}={}){
  const script=document.createElement('script');
  script.src=src;
  script.async=false;
  if(onload)script.onload=onload;
  if(onerror)script.onerror=onerror;
  document.head.appendChild(script);
  return script;
}
appendOrderedScript(BASE+'app/mobile-nav.js?v=1.0.0');
appendOrderedScript(BASE+'supabase-config.js?v='+VERSION);
appendOrderedScript(BASE+'app/supabase-auth.js?v='+VERSION,{
  onload:()=>{Promise.resolve(window.NETPSY_AUTH?.ready).catch(()=>{});}
});
appendOrderedScript(BASE+'app/content-quality.js?v='+VERSION);
appendOrderedScript(BASE+'app/runtime.js?v='+VERSION,{
  onerror:()=>console.error('NET Psychology learner runtime could not be loaded.')
});
appendOrderedScript(BASE+'app/admin-navigation.js?v='+VERSION);
})();