'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
const analyticsSource = fs.readFileSync(path.join(root, 'app/analytics.js'), 'utf8');
const configSource = fs.readFileSync(path.join(root, 'analytics-config.js'), 'utf8');
const swSource = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const authPageSource = fs.readFileSync(path.join(root, 'app/auth-page.js'), 'utf8');

function createStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); }
  };
}

function runAnalyticsEnv({
  url = 'https://ankitvrsharma.github.io/NET-Psychology/index.html',
  referrer = '',
  title = 'UGC NET Psychology',
  bodyPage = 'home',
  config = { enabled: true, provider: 'goatcounter', endpoint: 'https://netpsy.goatcounter.com/count', respectPrivacySignals: true },
  doNotTrack = null,
  globalPrivacyControl = false,
  sessionStorage = createStorage(),
  sendBeaconImpl = null,
  fetchImpl = null
} = {}) {
  const parsed = new URL(url);
  const beacons = [];
  const fetches = [];
  const appendedScripts = [];
  let cookieWrites = 0;

  const doc = {
    title,
    referrer,
    readyState: 'complete',
    body: { dataset: { page: bodyPage } },
    head: {
      appendChild(el) {
        appendedScripts.push(el);
        return el;
      }
    },
    createElement(tag) {
      const attrs = {};
      return {
        tagName: tag.toUpperCase(),
        attrs,
        setAttribute(k, v) { attrs[k] = v; },
        getAttribute(k) { return attrs[k]; }
      };
    },
    addEventListener() {}
  };
  Object.defineProperty(doc, 'cookie', {
    get() { return ''; },
    set() { cookieWrites++; }
  });

  const nav = {
    doNotTrack,
    globalPrivacyControl,
    sendBeacon: sendBeaconImpl || ((u, body) => {
      beacons.push({ url: u, body });
      return true;
    })
  };

  const fetchFn = fetchImpl || ((u, opts) => {
    fetches.push({ url: u, opts });
    return Promise.resolve({ ok: true });
  });

  const sandbox = {
    URL,
    URLSearchParams,
    Blob,
    Math,
    Promise,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Set,
    JSON,
    document: doc,
    navigator: nav,
    location: {
      href: parsed.href,
      origin: parsed.origin,
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash
    },
    sessionStorage,
    fetch: fetchFn
  };
  sandbox.window = sandbox;
  sandbox.window.NETPSY_ANALYTICS_CONFIG = Object.freeze(config);

  vm.createContext(sandbox);
  vm.runInContext(analyticsSource, sandbox);

  return {
    api: sandbox.window.NETPSY_ANALYTICS,
    beacons,
    fetches,
    appendedScripts,
    sessionStorage,
    getCookieWrites: () => cookieWrites
  };
}

// 1. Static HTML & script-loading coverage across all 21 HTML files
{
  const htmlFiles = fs.readdirSync(root).filter(f => f.endsWith('.html')).sort();
  const excluded = new Set(['admin.html', 'site-studio.html', '404.html', 'index.html', 'google831d8e1af0de3d87.html']);
  const standalone = new Set(['login.html', 'account.html', 'site-page.html']);
  const learnerPages = htmlFiles.filter(f => !excluded.has(f));
  assert.equal(learnerPages.length, 13, 'Expected exactly 13 learner-facing HTML pages.');

  for (const file of learnerPages) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(html, /analytics-config\.js/, file + ' must load analytics-config.js');
    assert.match(html, /app\/analytics\.js/, file + ' must load app/analytics.js');
    if (!standalone.has(file)) {
      const runtimeIdx = html.indexOf('app/runtime.js');
      const cfgIdx = html.indexOf('analytics-config.js');
      const helperIdx = html.indexOf('app/analytics.js');
      assert.ok(runtimeIdx >= 0 && cfgIdx > runtimeIdx && helperIdx > cfgIdx, file + ' must defer analytics-config.js and app/analytics.js after app/runtime.js');
      assert.match(html, /<script\b[^>]*\bdefer\b[^>]*\bsrc=["']analytics-config\.js/, file + ' must defer analytics-config.js');
      assert.match(html, /<script\b[^>]*\bdefer\b[^>]*\bsrc=["']app\/analytics\.js/, file + ' must defer app/analytics.js');
    }
  }

  for (const file of ['admin.html', 'site-studio.html']) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(html, /analytics-config\.js|app\/analytics\.js/, file + ' must NOT load analytics');
  }

  assert.match(swSource, /if\s*\(\s*url\.origin\s*!==\s*self\.location\.origin\s*\)\s*return;/, 'sw.js must keep external origins out of offline cache');
}

// 2. Default config file is valid and disabled by default
{
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(configSource, ctx);
  assert.equal(ctx.window.NETPSY_ANALYTICS_CONFIG.enabled, false, 'Analytics should default to disabled until configured');
  assert.equal(ctx.window.NETPSY_ANALYTICS_CONFIG.respectPrivacySignals, true);
}

// 3. Lightweight footprint (< 10 KB gzipped)
{
  const gz = zlib.gzipSync(Buffer.from(analyticsSource, 'utf8'));
  assert.ok(gz.length < 10 * 1024, 'app/analytics.js must be under 10 KB gzipped, got ' + gz.length);
}

// 4. Pageview fires once with normalized path and syllabus identifiers, zero cookies
{
  const env = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/microtopic.html?unit=1&topic=2&micro=3&from=revision',
    referrer: 'https://www.google.com/search?q=ugc+net+psychology',
    bodyPage: 'microtopic',
    title: 'Structuralism — UGC NET Psychology'
  });
  assert.equal(env.getCookieWrites(), 0, 'Must never write cookies');
  assert.equal(env.beacons.length, 1, 'Expected exactly one page view beacon');
  const sent = new URL(env.beacons[0].url);
  assert.equal(sent.searchParams.get('p'), '/microtopic.html?unit=1&topic=2&micro=3');
  assert.equal(sent.searchParams.get('r'), 'https://www.google.com/');
  assert.equal(sent.searchParams.get('e'), null, 'Page view must not be marked as event');
  assert.equal(env.api.trackPageView(), false, 'Second trackPageView() call on same page must be a no-op');
  assert.equal(env.beacons.length, 1);
}

// 5. UTM capture on index.html persists across same-session navigation to microtopic.html
{
  const sharedSession = createStorage();
  const entry = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/index.html?utm_source=telegram&utm_medium=social&utm_campaign=daily_quiz',
    referrer: 'https://t.me/netpsych/123',
    bodyPage: 'home',
    sessionStorage: sharedSession
  });
  assert.equal(entry.beacons.length, 1);
  const entryUrl = new URL(entry.beacons[0].url);
  assert.equal(entryUrl.searchParams.get('p'), '/index.html');
  assert.equal(entryUrl.searchParams.get('q'), '?utm_source=telegram&utm_medium=social&utm_campaign=daily_quiz');
  assert.equal(entryUrl.searchParams.get('r'), 'https://t.me/');

  const next = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/microtopic.html?unit=2&topic=4&micro=7',
    referrer: 'https://ankitvrsharma.github.io/NET-Psychology/index.html',
    bodyPage: 'microtopic',
    sessionStorage: sharedSession
  });
  assert.equal(next.beacons.length, 1);
  const nextUrl = new URL(next.beacons[0].url);
  assert.equal(nextUrl.searchParams.get('p'), '/microtopic.html?unit=2&topic=4&micro=7');
  assert.equal(nextUrl.searchParams.get('q'), '?utm_source=telegram&utm_medium=social&utm_campaign=daily_quiz');
  assert.equal(nextUrl.searchParams.get('r'), 'https://t.me/');
}

// 6. All 4 milestone events emit distinct events with zero PII (and strip PII keys if passed)
{
  const env = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/active-recall.html?unit=1&topic=1&micro=1',
    bodyPage: 'active-recall',
    config: { enabled: true, provider: 'beacon', endpoint: 'https://analytics.example.com/events', respectPrivacySignals: true },
    sendBeaconImpl: () => false
  });
  // Initial pageview via fetch fallback
  assert.equal(env.fetches.length, 1);
  assert.equal(env.fetches[0].opts.credentials, 'omit');

  env.api.trackMilestone('active_recall_complete', { unit: '1', topic: '1', micro: '1', email: 'secret@example.com', user_id: 'u123' });
  env.api.trackMilestone('revision_scheduled', { unit: '1', topic: '1', micro: '1', rating: 'good', mastered: false });
  env.api.trackMilestone('practice_complete', { mode: 'daily', total: 10, correct: 8 });
  env.api.trackMilestone('account_signup', { requires_confirmation: true, name: 'Leak Name', email: 'leak@example.com' });

  assert.equal(env.fetches.length, 5);
  const payloads = env.fetches.slice(1).map(f => JSON.parse(f.opts.body));
  assert.deepEqual(payloads.map(p => p.event), [
    'active_recall_complete',
    'revision_scheduled',
    'practice_complete',
    'account_signup'
  ]);
  for (const p of payloads) {
    const serialized = JSON.stringify(p);
    assert.ok(!serialized.includes('secret@example.com'), 'Must strip email PII');
    assert.ok(!serialized.includes('u123'), 'Must strip user_id PII');
    assert.ok(!serialized.includes('Leak Name'), 'Must strip name PII');
    assert.ok(!serialized.includes('leak@example.com'), 'Must strip email PII');
  }

  // Verify runtime.js and auth-page.js wire all 4 milestone calls
  assert.match(runtimeSource, /trackMilestone\?\.\('active_recall_complete'/);
  assert.match(runtimeSource, /trackMilestone\?\.\('revision_scheduled'/);
  assert.match(runtimeSource, /trackMilestone\?\.\('practice_complete'/);
  assert.match(authPageSource, /trackMilestone\?\.\('account_signup'/);
}

// 7. Admin pages and ?preview=1 send zero analytics requests
{
  const adminEnv = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/admin.html',
    bodyPage: 'admin'
  });
  assert.equal(adminEnv.beacons.length, 0);
  assert.equal(adminEnv.fetches.length, 0);
  assert.equal(adminEnv.api.trackMilestone('active_recall_complete', { unit: '1' }), false);

  const studioEnv = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/site-studio.html',
    bodyPage: 'site-studio'
  });
  assert.equal(studioEnv.beacons.length, 0);

  const previewEnv = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/microtopic.html?unit=1&topic=1&micro=1&preview=1',
    bodyPage: 'microtopic'
  });
  assert.equal(previewEnv.beacons.length, 0);
  assert.equal(previewEnv.api.trackMilestone('active_recall_complete', { unit: '1' }), false);

  const previewQEnv = runAnalyticsEnv({
    url: 'https://ankitvrsharma.github.io/NET-Psychology/practice.html?previewQuestion=q1',
    bodyPage: 'practice'
  });
  assert.equal(previewQEnv.beacons.length, 0);
}

// 8. Do Not Track and Global Privacy Control suppress all network requests
{
  const dntEnv = runAnalyticsEnv({ doNotTrack: '1' });
  assert.equal(dntEnv.beacons.length, 0);
  assert.equal(dntEnv.fetches.length, 0);
  assert.equal(dntEnv.api.trackMilestone('practice_complete', { total: 10 }), false);

  const gpcEnv = runAnalyticsEnv({ globalPrivacyControl: true });
  assert.equal(gpcEnv.beacons.length, 0);
  assert.equal(gpcEnv.fetches.length, 0);
  assert.equal(gpcEnv.api.trackMilestone('account_signup', {}), false);
}

// 9. Blocked / offline transport & throwing storage cause zero uncaught exceptions
{
  const brokenStorage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); }
  };
  assert.doesNotThrow(() => {
    const env = runAnalyticsEnv({
      sessionStorage: brokenStorage,
      sendBeaconImpl: () => { throw new Error('Blocked by ad blocker'); },
      fetchImpl: () => Promise.reject(new Error('ERR_BLOCKED_BY_CLIENT'))
    });
    env.api.trackMilestone('practice_complete', { mode: 'daily', total: 10, correct: 7 });
  });
}

console.log('All cookieless analytics tests passed.');
