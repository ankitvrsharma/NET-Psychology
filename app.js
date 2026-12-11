/**
 * Browser entry point: load optional account persistence before the shared learner runtime.
 * Local learning remains available when remote authentication is unconfigured or unavailable.
 */
(function(){
'use strict';
// GitHub Pages is served over HTTPS. Redirect an accidentally opened HTTP copy before app/auth requests run.
if(location.protocol==='http:'&&!['localhost','127.0.0.1'].includes(location.hostname)){location.replace('https://'+location.host+location.pathname+location.search+location.hash);return;}
const VERSION='1.2.3';
function loadAnalytics(){
  const aCfg=document.createElement('script');
  aCfg.src='./analytics-config.js?v='+VERSION;
  aCfg.async=true;
  const loadHelper=()=>{
    const helper=document.createElement('script');
    helper.src='./app/analytics.js?v='+VERSION;
    helper.async=true;
    helper.onerror=()=>{};
    document.head.appendChild(helper);
  };
  aCfg.onload=loadHelper;
  aCfg.onerror=loadHelper;
  document.head.appendChild(aCfg);
}
loadAnalytics();
const config=document.createElement('script');
config.src='./supabase-config.js?v='+VERSION;
config.async=false;
config.onload=loadAuth;
config.onerror=loadAuth;
document.head.appendChild(config);
function loadAuth(){
  const auth=document.createElement('script');
  auth.src='./app/supabase-auth.js?v='+VERSION;
  auth.async=false;
  auth.onload=()=>{loadRuntime();Promise.resolve(window.NETPSY_AUTH?.ready).catch(()=>{});const navScript=document.createElement('script');navScript.src='./app/admin-navigation.js?v=1.0.0';navScript.async=false;document.head.appendChild(navScript);};
  auth.onerror=loadRuntime;
  document.head.appendChild(auth);
}
function loadRuntime(){
  const runtime=document.createElement('script');
  runtime.src='./app/runtime.js?v=1.2.4';
  runtime.async=false;
  runtime.onerror=()=>console.error('NET Psychology learner runtime could not be loaded.');
  document.head.appendChild(runtime);
}
})();