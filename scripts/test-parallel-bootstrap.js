'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); }
  };
}

function testAppBootstrap() {
  // 1. HTTPS normal load: injects all 4 scripts synchronously in strict order with async=false
  const appended = [];
  const errors = [];
  const authReadyRejection = Promise.reject(new Error('auth offline'));
  const context = {
    location: { protocol: 'https:', hostname: 'example.com', host: 'example.com', pathname: '/microtopic.html', search: '', hash: '', replace() { throw new Error('Should not redirect on HTTPS'); } },
    document: {
      createElement(tag) {
        assert.equal(tag, 'script');
        return { tagName: 'SCRIPT', src: '', async: true, onload: null, onerror: null };
      },
      head: {
        appendChild(el) { appended.push(el); return el; }
      }
    },
    window: { NETPSY_AUTH: { ready: authReadyRejection } },
    console: { error: (...args) => errors.push(args.join(' ')) }
  };
  vm.runInNewContext(appSource, context, { filename: 'app.js' });

  const ordered = appended.filter(s => s.async === false && !s.src.includes('mobile-nav.js'));
  assert.equal(ordered.length, 4, 'app.js must inject all 4 ordered bootstrap scripts synchronously without waiting for onload.');
  assert.deepEqual(
    ordered.map(s => s.src.split('?')[0]),
    ['./supabase-config.js', './app/supabase-auth.js', './app/runtime.js', './app/admin-navigation.js'],
    'Bootstrap scripts must be appended in strict execution order.'
  );

  // Calling auth.onload must not append additional scripts and must handle NETPSY_AUTH.ready rejection.
  assert.equal(typeof ordered[1].onload, 'function', 'supabase-auth.js must attach an onload handler to suppress NETPSY_AUTH.ready rejections.');
  ordered[1].onload();
  assert.equal(appended.length, 6, 'supabase-auth.js onload must not inject additional scripts.');

  // Calling runtime.onerror must log the expected error.
  assert.equal(typeof ordered[2].onerror, 'function', 'runtime.js must attach an onerror handler.');
  ordered[2].onerror();
  assert.equal(errors.length, 1);
  assert.match(errors[0], /learner runtime could not be loaded/i);

  // 2. Non-localhost HTTP must redirect before injecting any scripts.
  const httpAppended = [];
  let redirectedTo = null;
  vm.runInNewContext(appSource, {
    location: { protocol: 'http:', hostname: 'netpsych.example.com', host: 'netpsych.example.com', pathname: '/learn.html', search: '?u=1', hash: '#top', replace(url) { redirectedTo = url; } },
    document: { createElement() { return {}; }, head: { appendChild(el) { httpAppended.push(el); } } },
    window: {},
    console
  }, { filename: 'app.js' });
  assert.equal(redirectedTo, 'https://netpsych.example.com/learn.html?u=1#top');
  assert.equal(httpAppended.length, 0, 'HTTP redirect must return before injecting any script tags.');

  // 3. Localhost HTTP must NOT redirect and must inject all 4 scripts.
  const localAppended = [];
  vm.runInNewContext(appSource, {
    location: { protocol: 'http:', hostname: '127.0.0.1', host: '127.0.0.1:8000', pathname: '/learn.html', search: '', hash: '', replace() { throw new Error('Should not redirect on localhost'); } },
    document: { createElement() { return { async: true }; }, head: { appendChild(el) { localAppended.push(el); } } },
    window: {},
    console
  }, { filename: 'app.js' });
  assert.equal(localAppended.length, 6, 'Localhost HTTP must inject all 4 bootstrap scripts.');
}

function runRuntimeInSandbox(page, { search = '', sessionInit = {}, failVerification = false } = {}) {
  const requests = [];
  const pendingByPath = new Map();

  const stubElement = () => ({
    innerHTML: '',
    textContent: '',
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {},
    removeAttribute() {},
    hasAttribute() { return false; },
    appendChild() {},
    remove() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    contains() { return false; }
  });

  const windowObj = {
    NETPSY_DATA_VERSION: 'test-v1',
    innerWidth: 1280,
    addEventListener() {},
    requestIdleCallback: () => {}
  };

  const sandbox = {
    window: windowObj,
    location: { search, href: 'https://example.com/' + page + '.html' + search, reload() {} },
    document: {
      readyState: 'complete',
      baseURI: 'https://example.com/' + page + '.html',
      title: '',
      body: { dataset: { page }, classList: { add() {}, remove() {}, contains() { return false; } } },
      documentElement: { dataset: {} },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      createElement: stubElement,
      addEventListener() {}
    },
    navigator: { onLine: false },
    localStorage: createStorage(),
    sessionStorage: createStorage(sessionInit),
    URL,
    URLSearchParams,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    setTimeout: () => 0,
    clearTimeout() {},
    console: { log() {}, warn() {}, error() {} },
    fetch(url) {
      const cleanPath = String(url).replace(/^\.\//, '').split('?')[0];
      requests.push(cleanPath);
      const d = deferred();
      if (!pendingByPath.has(cleanPath)) pendingByPath.set(cleanPath, []);
      pendingByPath.get(cleanPath).push(d);
      return d.promise;
    }
  };
  sandbox.globalThis = sandbox;

  // Instrument runtime to expose loadPool and loadStudyData completion for verification.
  const instrumented = runtimeSource.replace(
    'loadStudyData().catch(err=>{',
    'window.__TEST_LOAD_POOL__=loadPool;window.__TEST_LOAD_PROMISE__=loadStudyData().catch(err=>{'
  );
  vm.runInNewContext(instrumented, sandbox, { filename: 'app/runtime.js' });

  function resolveAll() {
    const fixtures = {
      'data/syllabus-index.json': { units: [{ id: 1, title: 'Unit 1', topics: [{ id: 1, title: 'Topic 1', microtopics: [{ id: 1, title: 'Micro 1' }] }] }], source_library: [] },
      'content/microtopics/micro_topics.json': { '1-1-1': { id: 1, title: 'Micro 1', has_learning_content: true, expert_explanation: 'Detailed psychology explanation text for testing.' } },
      'content/deep-dive/deep_dive.json': { '1-1-1': { notes: 'Deep dive notes' } },
      'content/active-recall/active_recall.json': { '1-1-1': { prompts: ['Prompt 1'] } },
      'content/questions/questions.json': { pyq: [{ id: 'q1', type: 'pyq', question: 'Q1', options: ['A', 'B'], answer: 0 }], practice: [] },
      'content/home/home-learning.json': { quick_learn: { id: 'ql1' } },
      'data/verification-state.json': { schema_version: 1, items: {}, updated_at: '2026-01-01' }
    };
    for (const [cleanPath, list] of pendingByPath.entries()) {
      for (const d of list) {
        if (failVerification && cleanPath === 'data/verification-state.json') {
          d.resolve({ ok: false, status: 404, json: async () => ({}) });
        } else {
          const payload = fixtures[cleanPath] || {};
          d.resolve({ ok: true, status: 200, json: async () => payload });
        }
      }
    }
  }

  return { requests, resolveAll, windowObj, pendingByPath };
}

async function testConcurrentDataLoading() {
  const cases = [
    {
      page: 'microtopic',
      expected: [
        'data/syllabus-index.json',
        'content/microtopics/micro_topics.json',
        'content/deep-dive/deep_dive.json',
      ]
    },
    {
      page: 'active-recall',
      expected: [
        'data/syllabus-index.json',
        'content/microtopics/micro_topics.json',
        'content/active-recall/active_recall.json',
        'content/revision/revision_guidance.json'
      ]
    },
    {
      page: 'learn',
      expected: [
        'data/syllabus-index.json',
        'content/microtopics/micro_topics.json'
      ]
    },
    {
      page: 'practice',
      expected: [
        'data/syllabus-index.json',
        'content/questions/questions.json',
        'content/practice/practice_mcqs.json'
      ]
    },
    {
      page: 'daily-practice',
      expected: [
        'data/syllabus-index.json',
        'content/questions/questions.json',
        'content/practice/practice_mcqs.json'
      ]
    },
    {
      page: 'home',
      expected: [
        'data/syllabus-index.json',
        'content/home/home-learning.json'
      ]
    }
  ];

  for (const tc of cases) {
    const run = runRuntimeInSandbox(tc.page);
    // Before resolving ANY fetch, all required fetches must already be in flight.
    assert.deepEqual(
      [...run.requests].sort(),
      [...tc.expected].sort(),
      `Page "${tc.page}" must dispatch syllabus-index.json and all page pools concurrently before any fetch resolves.`
    );
    run.resolveAll();
    const ok = await run.windowObj.__TEST_LOAD_PROMISE__;
    assert.equal(ok, true, `loadStudyData must resolve true for page "${tc.page}".`);
    // Ensure no duplicate fetches occurred after Promise.all settled (e.g. daily-practice reusing questions pool cache).
    assert.equal(
      run.requests.length,
      tc.expected.length,
      `Page "${tc.page}" must not issue duplicate pool fetches after Promise.all settles.`
    );
  }

  // Test microtopic resilience when verification-state.json fails with 404.
  const failedVerificationRun = runRuntimeInSandbox('microtopic', { failVerification: true });
  failedVerificationRun.resolveAll();
  const okAfterFailure = await failedVerificationRun.windowObj.__TEST_LOAD_PROMISE__;
  assert.equal(okAfterFailure, true, 'microtopic must still succeed when data/verification-state.json fails.');

  // Test loadPool in-flight promise deduplication.
  const dedupRun = runRuntimeInSandbox('learn');
  const p1 = dedupRun.windowObj.__TEST_LOAD_POOL__('questions');
  const p2 = dedupRun.windowObj.__TEST_LOAD_POOL__('questions');
  const questionFetches = dedupRun.requests.filter(r => r === 'content/questions/questions.json');
  assert.equal(questionFetches.length, 1, 'Concurrent loadPool calls for the same pool must share one network request.');
  dedupRun.resolveAll();
  const [v1, v2] = await Promise.all([p1, p2]);
  assert.strictEqual(v1, v2, 'Concurrent loadPool calls must resolve to the same pool object.');
  await dedupRun.windowObj.__TEST_LOAD_PROMISE__;
}

(async () => {
  testAppBootstrap();
  await testConcurrentDataLoading();
  console.log('Parallel bootstrap and concurrent data loading regression tests passed.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
