/**
 * Shared zero-dependency mobile navigation controller.
 * Keeps pointer, keyboard (Enter/Space/Escape), event-delegated link clicks,
 * outside clicks, resize transitions, and ARIA state synchronized across all pages.
 */
(function(){
'use strict';

function initMobileNavigation(){
  const toggle=document.querySelector('.menu-toggle');
  const nav=document.querySelector('#site-navigation');
  if(!toggle||!nav||toggle.dataset.menuReady==='1') return;
  toggle.dataset.menuReady='1';
  document.documentElement.classList.add('js-nav-ready');
  if(toggle.hasAttribute('onclick')) toggle.removeAttribute('onclick');

  const close=()=>{
    document.body.classList.remove('menu-open');
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-label','Open navigation');
  };
  const open=()=>{
    document.body.classList.add('menu-open');
    toggle.setAttribute('aria-expanded','true');
    toggle.setAttribute('aria-label','Close navigation');
  };

  close();

  toggle.addEventListener('click',()=>{
    if(document.body.classList.contains('menu-open')) close();
    else open();
  });

  nav.addEventListener('click',event=>{
    if(event.target&&event.target.closest('a')) close();
  });

  document.addEventListener('click',event=>{
    if(!document.body.classList.contains('menu-open')) return;
    if(!toggle.contains(event.target)&&!nav.contains(event.target)) close();
  });

  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&document.body.classList.contains('menu-open')){
      close();
      toggle.focus();
    }
  });

  window.addEventListener('resize',()=>{
    if(window.innerWidth>820) close();
  },{passive:true});
}

window.NETPSY_MOBILE_NAV={init:initMobileNavigation};

if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',initMobileNavigation,{once:true});
}else{
  initMobileNavigation();
}
})();
