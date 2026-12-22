/**
 * Cookieless, privacy-respecting web analytics and study milestone helper.
 * Collects zero cookies and zero PII; honors Do Not Track and Global Privacy Control;
 * excludes admin/authoring pages and preview URLs; fails silently when offline or blocked.
 */
(function () {
  'use strict';

  const ATTRIBUTION_KEY = 'netPsyAnalyticsAttribution';
  const EXCLUDED_PAGES = new Set(['admin', 'site-studio']);
  const EXCLUDED_FILES = new Set(['admin.html', 'site-studio.html']);
  const PII_KEYS = new Set([
    'email', 'e-mail', 'mail', 'name', 'display_name', 'displayname', 'fullname', 'full_name',
    'user_id', 'userid', 'uid', 'user', 'username', 'password', 'pass', 'token', 'access_token',
    'refresh_token', 'phone', 'telephone', 'mobile', 'ip', 'ip_address', 'address', 'ssn'
  ]);

  let memoryAttribution = null;
  let pageViewSent = false;
  let scriptInjected = false;

  function getConfig() {
    const raw = window.NETPSY_ANALYTICS_CONFIG;
    if (!raw || typeof raw !== 'object') return { enabled: false };
    return {
      enabled: Boolean(raw.enabled),
      provider: String(raw.provider || 'goatcounter').trim().toLowerCase(),
      endpoint: String(raw.endpoint || '').trim(),
      scriptUrl: String(raw.scriptUrl || '').trim(),
      token: String(raw.token || '').trim(),
      respectPrivacySignals: raw.respectPrivacySignals !== false
    };
  }

  function hasPrivacySignal() {
    try {
      const nav = window.navigator || {};
      const dnt = String(nav.doNotTrack ?? window.doNotTrack ?? nav.msDoNotTrack ?? '').trim().toLowerCase();
      if (dnt === '1' || dnt === 'yes') return true;
      const gpc = nav.globalPrivacyControl;
      if (gpc === true || String(gpc || '').trim().toLowerCase() === '1' || String(gpc || '').trim().toLowerCase() === 'true') {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function isExcludedPage() {
    try {
      const bodyPage = String(document.body?.dataset?.page || '').trim().toLowerCase();
      if (EXCLUDED_PAGES.has(bodyPage)) return true;
      const pathname = String(window.location?.pathname || '').toLowerCase();
      const file = pathname.split('/').filter(Boolean).pop() || '';
      if (EXCLUDED_FILES.has(file)) return true;
      const params = new URLSearchParams(window.location?.search || '');
      if (params.get('preview') === '1' || params.has('previewQuestion') || params.has('previewData')) {
        return true;
      }
    } catch (_) {
      return true;
    }
    return false;
  }

  function sanitizeToken(value, maxLen) {
    const clean = String(value ?? '').trim().replace(/[^a-zA-Z0-9._:/ -]/g, '').slice(0, maxLen || 64);
    return clean;
  }

  function sanitizeId(value) {
    return String(value ?? '').trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 48);
  }

  function getSyllabusIdentifiers() {
    const out = {};
    try {
      const params = new URLSearchParams(window.location?.search || '');
      const file = getPageFile();
      const unitRaw = params.get('unit') || (file === 'unit.html' ? params.get('id') : '');
      const topicRaw = params.get('topic');
      const microRaw = params.get('micro');
      const pageRaw = file === 'site-page.html' ? params.get('page') : '';
      const unit = sanitizeId(unitRaw);
      const topic = sanitizeId(topicRaw);
      const micro = sanitizeId(microRaw);
      const page = sanitizeId(pageRaw);
      if (unit) out.unit = unit;
      if (topic) out.topic = topic;
      if (micro) out.micro = micro;
      if (page) out.page = page;
    } catch (_) {}
    return out;
  }

  function getPageFile() {
    try {
      let pathname = String(window.location?.pathname || '/').trim();
      pathname = pathname.replace(/^\/NET-Psychology(?=\/|$)/i, '');
      const parts = pathname.split('/').filter(Boolean);
      const last = parts.pop() || 'index.html';
      return last.includes('.') ? last.toLowerCase() : 'index.html';
    } catch (_) {
      return 'index.html';
    }
  }

  function getNormalizedPath() {
    const file = getPageFile();
    const base = '/' + file;
    const ids = getSyllabusIdentifiers();
    const query = new URLSearchParams();
    if (ids.unit) query.set('unit', ids.unit);
    if (ids.topic) query.set('topic', ids.topic);
    if (ids.micro) query.set('micro', ids.micro);
    if (ids.page) query.set('page', ids.page);
    const qs = query.toString();
    return qs ? base + '?' + qs : base;
  }

  function getExternalReferrerDomain() {
    try {
      const ref = String(document.referrer || '').trim();
      if (!ref) return '';
      const refUrl = new URL(ref);
      if (refUrl.origin === window.location.origin) return '';
      if (refUrl.protocol !== 'http:' && refUrl.protocol !== 'https:') return '';
      return sanitizeToken(refUrl.hostname.toLowerCase(), 120);
    } catch (_) {
      return '';
    }
  }

  function readStoredAttribution() {
    try {
      const raw = window.sessionStorage?.getItem(ATTRIBUTION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return memoryAttribution ? Object.assign({}, memoryAttribution) : null;
  }

  function writeStoredAttribution(data) {
    memoryAttribution = Object.assign({}, data);
    try {
      window.sessionStorage?.setItem(ATTRIBUTION_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  function captureAttribution() {
    const existing = readStoredAttribution() || {};
    const next = {
      landing_path: existing.landing_path || getNormalizedPath(),
      referrer_domain: existing.referrer_domain || '',
      utm_source: existing.utm_source || '',
      utm_medium: existing.utm_medium || '',
      utm_campaign: existing.utm_campaign || ''
    };
    try {
      const params = new URLSearchParams(window.location?.search || '');
      const utmSource = sanitizeToken(params.get('utm_source'), 64);
      const utmMedium = sanitizeToken(params.get('utm_medium'), 64);
      const utmCampaign = sanitizeToken(params.get('utm_campaign'), 64);
      if (utmSource || utmMedium || utmCampaign) {
        next.utm_source = utmSource;
        next.utm_medium = utmMedium;
        next.utm_campaign = utmCampaign;
      }
      if (!next.referrer_domain) {
        const refDomain = getExternalReferrerDomain();
        if (refDomain) next.referrer_domain = refDomain;
      }
    } catch (_) {}
    writeStoredAttribution(next);
    return next;
  }

  function sanitizeProps(props) {
    const clean = {};
    if (!props || typeof props !== 'object') return clean;
    for (const [rawKey, rawVal] of Object.entries(props)) {
      const key = String(rawKey || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (!key || PII_KEYS.has(key)) continue;
      if (typeof rawVal === 'boolean' || typeof rawVal === 'number') {
        if (typeof rawVal === 'number' && !Number.isFinite(rawVal)) continue;
        clean[key] = rawVal;
      } else if (typeof rawVal === 'string') {
        const val = sanitizeToken(rawVal, 64);
        if (val) clean[key] = val;
      }
    }
    return clean;
  }

  function isEnabled() {
    const cfg = getConfig();
    if (!cfg.enabled) return false;
    if (isExcludedPage()) return false;
    if (cfg.respectPrivacySignals && hasPrivacySignal()) return false;
    if (cfg.provider === 'cloudflare') {
      return Boolean(cfg.token || cfg.endpoint);
    }
    return Boolean(cfg.endpoint || cfg.scriptUrl);
  }

  function buildAttributionQuery(attr) {
    const q = new URLSearchParams();
    if (attr.utm_source) q.set('utm_source', attr.utm_source);
    if (attr.utm_medium) q.set('utm_medium', attr.utm_medium);
    if (attr.utm_campaign) q.set('utm_campaign', attr.utm_campaign);
    const str = q.toString();
    return str ? '?' + str : '';
  }

  function sendGet(url) {
    try {
      if (typeof window.navigator?.sendBeacon === 'function') {
        if (window.navigator.sendBeacon(url)) return true;
      }
    } catch (_) {}
    try {
      if (typeof window.fetch === 'function') {
        Promise.resolve(window.fetch(url, {
          method: 'GET',
          mode: 'no-cors',
          credentials: 'omit',
          keepalive: true,
          cache: 'no-store'
        })).catch(() => {});
        return true;
      }
    } catch (_) {}
    return false;
  }

  function sendPostJson(endpoint, payload) {
    const body = JSON.stringify(payload);
    try {
      if (typeof window.navigator?.sendBeacon === 'function' && typeof Blob === 'function') {
        const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
        if (window.navigator.sendBeacon(endpoint, blob)) return true;
      }
    } catch (_) {}
    try {
      if (typeof window.fetch === 'function') {
        Promise.resolve(window.fetch(endpoint, {
          method: 'POST',
          mode: 'no-cors',
          credentials: 'omit',
          keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body
        })).catch(() => {});
        return true;
      }
    } catch (_) {}
    return false;
  }

  function injectThirdPartyScript(cfg) {
    if (scriptInjected) return;
    try {
      if (cfg.provider === 'cloudflare' && cfg.token) {
        scriptInjected = true;
        const script = document.createElement('script');
        script.defer = true;
        script.src = cfg.scriptUrl || 'https://static.cloudflareinsights.com/beacon.min.js';
        script.setAttribute('data-cf-beacon', JSON.stringify({ token: cfg.token }));
        script.onerror = () => {};
        document.head.appendChild(script);
        return;
      }
      if (cfg.provider === 'goatcounter' && cfg.scriptUrl && cfg.endpoint) {
        scriptInjected = true;
        window.goatcounter = Object.assign({ no_onload: true }, window.goatcounter || {});
        const script = document.createElement('script');
        script.async = true;
        script.src = cfg.scriptUrl;
        script.setAttribute('data-goatcounter', cfg.endpoint);
        script.onerror = () => {};
        document.head.appendChild(script);
      }
    } catch (_) {}
  }

  function dispatchEvent(type, eventName, extraProps) {
    if (!isEnabled()) return false;
    const cfg = getConfig();
    const attr = captureAttribution();
    const path = getNormalizedPath();
    const syllabus = getSyllabusIdentifiers();
    const props = sanitizeProps(extraProps);
    const title = sanitizeToken(document.title || getPageFile(), 120);

    injectThirdPartyScript(cfg);

    if (cfg.provider === 'goatcounter') {
      const gcPath = type === 'milestone'
        ? 'milestone/' + sanitizeId(eventName)
        : path;
      const gcTitle = type === 'milestone'
        ? [eventName, ...Object.entries(props).map(([k, v]) => k + '=' + v)].join(' | ').slice(0, 140)
        : title;
      const gcRef = attr.referrer_domain ? 'https://' + attr.referrer_domain + '/' : '';
      const gcQuery = buildAttributionQuery(attr);

      if (typeof window.goatcounter?.count === 'function') {
        try {
          window.goatcounter.count({
            path: gcPath,
            title: gcTitle,
            referrer: gcRef,
            event: type === 'milestone'
          });
          return true;
        } catch (_) {}
      }

      if (!cfg.endpoint) return false;
      try {
        const url = new URL(cfg.endpoint, window.location.origin);
        url.searchParams.set('p', gcPath);
        url.searchParams.set('t', gcTitle);
        if (gcRef) url.searchParams.set('r', gcRef);
        if (gcQuery) url.searchParams.set('q', gcQuery);
        if (type === 'milestone') url.searchParams.set('e', 'true');
        url.searchParams.set('rnd', Math.random().toString(36).slice(2, 8));
        return sendGet(url.toString());
      } catch (_) {
        return false;
      }
    }

    if (!cfg.endpoint) return false;
    const payload = {
      type,
      event: type === 'milestone' ? sanitizeId(eventName) : 'page_view',
      path,
      title,
      syllabus,
      attribution: attr,
      props
    };
    return sendPostJson(cfg.endpoint, payload);
  }

  function trackPageView() {
    if (pageViewSent) return false;
    if (!isEnabled()) return false;
    pageViewSent = true;
    return dispatchEvent('pageview', 'page_view', {});
  }

  function trackMilestone(name, props) {
    const cleanName = sanitizeId(name);
    if (!cleanName) return false;
    return dispatchEvent('milestone', cleanName, props);
  }

  function getAttribution() {
    if (isExcludedPage()) return {};
    const cfg = getConfig();
    if (cfg.respectPrivacySignals && hasPrivacySignal()) return {};
    return captureAttribution();
  }

  window.NETPSY_ANALYTICS = Object.freeze({
    trackPageView,
    trackMilestone,
    getAttribution,
    getNormalizedPath,
    getSyllabusIdentifiers,
    isEnabled,
    hasPrivacySignal,
    isExcludedPage
  });

  if (!isExcludedPage() && !(getConfig().respectPrivacySignals && hasPrivacySignal())) {
    captureAttribution();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => { trackPageView(); }, { once: true });
    } else {
      trackPageView();
    }
  }
})();
