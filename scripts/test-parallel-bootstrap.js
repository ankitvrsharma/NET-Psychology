'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const contentVersionSource = fs.readFileSync(path.join(root, 'content-version.js'), 'utf8');
const releaseVersion = contentVersionSource.match(/window\.NETPSY_DATA_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]/)?.[1];
assert.ok(releaseVersion, 'content-version.js must define window.NETPSY_DATA_VERSION.');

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
  const learnerPages = [
    'active-recall.html',
    'daily-practice.html',
    'daily3.html',
    'deep-dive.html',
    'index.html',
    'learn.html',
    'learner.html',
    'microtopic.html',
    'practice-session.html',
    'practice.html',
    'progress.html',
    'revision.html',
    'start.html',
    'topic.html',
    'unit.html'
  ];

  const expectedOrderedScripts = [
    'content-version.js',
    'app/mobile-nav.js',
    'supabase-config.js',
    'app/supabase-auth.js',
    'app/runtime.js',
    'app/admin-navigation.js',
    'analytics-config.js',
    'app/analytics.js'
  ];

  let httpsGuardCode = null;
  for (const file of learnerPages) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(
      html,
      /<script\b[^>]*\bsrc=["'][^"']*app\.js(?:\?[^"']*)?["']/i,
      file + ' must not use dynamic app.js script injection.'
    );
    assert.ok(
      html.includes(`<link rel="preload" href="app/runtime.js?v=${releaseVersion}" as="script">`),
      file + ' must preload app/runtime.js.'
    );
    assert.ok(
      html.includes(`<link rel="preload" href="data/syllabus-index.json?v=${releaseVersion}" as="fetch" crossorigin="anonymous">`),
      file + ' must preload data/syllabus-index.json.'
    );

    const guardMatch = html.match(/<script>(if\(location\.protocol==='http:'[\s\S]*?)<\/script>/);
    assert.ok(guardMatch, file + ' must include the inline non-localhost HTTPS redirect guard.');
    httpsGuardCode = guardMatch[1];

    const scriptTags = [...html.matchAll(/<script\b([^>]*)><\/script>/gi)]
      .map(m => ({
        src: m[1].match(/\bsrc=["']([^"']+)["']/i)?.[1] || '',
        defer: /\bdefer\b/i.test(m[1])
      }))
      .filter(s => s.src);
    assert.ok(scriptTags.every(s => s.defer), file + ' must defer all external bootstrap scripts.');
    const withoutFeedback = scriptTags.filter(s => !s.src.startsWith('feedback-config.js'));
    assert.deepEqual(
      withoutFeedback.map(s => s.src.split('?')[0]),
      expectedOrderedScripts,
      file + ' must declare static deferred scripts in strict execution order.'
    );
  }

  // 1. HTTPS normal load must NOT redirect.
  vm.runInNewContext(httpsGuardCode, {
    location: { protocol: 'https:', hostname: 'example.com', host: 'example.com', pathname: '/microtopic.html', search: '', hash: '', replace() { throw new Error('Should not redirect on HTTPS'); } }
  });

  // 2. Non-localhost HTTP must redirect to HTTPS.
  let redirectedTo = null;
  vm.runInNewContext(httpsGuardCode, {
    location: { protocol: 'http:', hostname: 'netpsych.example.com', host: 'netpsych.example.com', pathname: '/learn.html', search: '?u=1', hash: '#top', replace(url) { redirectedTo = url; } }
  });
  assert.equal(redirectedTo, 'https://netpsych.example.com/learn.html?u=1#top');

  // 3. Localhost and 127.0.0.1 HTTP must NOT redirect.
  for (const host of ['localhost', '127.0.0.1']) {
    vm.runInNewContext(httpsGuardCode, {
      location: { protocol: 'http:', hostname: host, host: host + ':8000', pathname: '/learn.html', search: '', hash: '', replace() { throw new Error('Should not redirect on ' + host); } }
    });
  }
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
      'exam_schedule.json': { next_exam: { label: 'UGC NET December 2026 cycle', start_date: '2026-12-14', status: 'tentative' } },
      'data/site-studio.json': { schema_version: 1, site: { home_hero_kicker: 'UGC NET PSYCHOLOGY' } },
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
        'content/questions/questions.json'
      ]
    },
    {
      page: 'daily-practice',
      expected: [
        'data/syllabus-index.json',
        'content/questions/questions.json'
      ]
    },
    {
      page: 'home',
      expected: [
        'data/syllabus-index.json',
        'content/home/home-learning.json',
        'data/site-studio.json',
        'exam_schedule.json'
      ],
      postRenderAllowed: ['content/quick-learn/quick_cards.json']
    },
    {
      page: 'start',
      expected: [
        'data/syllabus-index.json',
        'exam_schedule.json'
      ]
    },
    {
      page: 'learner',
      expected: [
        'data/syllabus-index.json',
        'content/microtopics/micro_topics.json',
        'exam_schedule.json'
      ]
    },
    {
      page: 'daily3',
      expected: [
        'data/syllabus-index.json',
        'content/microtopics/micro_topics.json',
        'exam_schedule.json'
      ]
    },
    {
      page: 'progress',
      expected: [
        'data/syllabus-index.json',
        'content/microtopics/micro_topics.json',
        'exam_schedule.json'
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
    // Ensure no serial post-batch fetches (such as questions-index.json or exam_schedule.json) occurred.
    const allowedPost = new Set(tc.postRenderAllowed || []);
    const unexpectedAfterBatch = run.requests.slice(tc.expected.length).filter(r => !allowedPost.has(r));
    assert.deepEqual(
      unexpectedAfterBatch,
      [],
      `Page "${tc.page}" must not issue serial post-batch fetches after Promise.all settles.`
    );
    assert.ok(
      !run.requests.includes('content/questions/questions-index.json'),
      `Page "${tc.page}" must not request missing content/questions/questions-index.json.`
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
