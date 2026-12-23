'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const syllabusData = JSON.parse(fs.readFileSync(path.join(root, 'data/syllabus-index.json'), 'utf8'));
const microtopicsData = JSON.parse(fs.readFileSync(path.join(root, 'content/microtopics/micro_topics.json'), 'utf8'));
const homeLearningData = JSON.parse(fs.readFileSync(path.join(root, 'content/home/home-learning.json'), 'utf8'));

const REFERENCE_PLACEHOLDER_PATTERN = /(?:source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material)/i;

function referenceHasLearningContent(m) {
  if (!m || typeof m !== 'object') return false;
  if (m.has_learning_content === true) return true;
  const values = [
    m.expert_explanation, m.detailed_explanation, m.deep_learning, m.deep,
    m.content_notes, m.study_notes, m.application_question, m.recall_cue,
    m.memory_hook, m.exam_takeaway
  ];
  const text = values.map(v => {
    if (Array.isArray(v)) return v.map(x => typeof x === 'object' && x ? JSON.stringify(x) : String(x || '')).join(' ');
    if (v && typeof v === 'object') return JSON.stringify(v);
    return String(v || '');
  }).join(' ').replace(/\\s+/g, ' ').trim();
  if (REFERENCE_PLACEHOLDER_PATTERN.test(text)) return false;
  return text.length >= 80;
}

function referenceSyllabusItems(syllabus) {
  return (syllabus?.units || []).flatMap(u =>
    (u.topics || []).flatMap(t =>
      (t.microtopics || []).map(m => ({ u, t, m, k: `${u.id}-${t.id}-${m.id}` }))
    )
  );
}

function referenceAll(syllabus, microPool) {
  return referenceSyllabusItems(syllabus)
    .map(x => ({ ...x, m: microPool?.[x.k] || x.m }))
    .filter(x => referenceHasLearningContent(x.m));
}

function referenceDueItems(syllabus, microPool, progress, nowMs) {
  return referenceAll(syllabus, microPool)
    .filter(x => progress[x.k]?.next && Date.parse(progress[x.k].next) <= nowMs)
    .sort((a, b) => Date.parse(progress[a.k].next) - Date.parse(progress[b.k].next));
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

function createElement() {
  return {
    innerHTML: '',
    textContent: '',
    hidden: false,
    dataset: {},
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() { return false; }
    },
    setAttribute() {},
    removeAttribute() {},
    hasAttribute() { return false; },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    scrollIntoView() {}
  };
}

async function createRuntimeSandbox({ page = 'learner', storageInit = {} } = {}) {
  const localStorage = createStorage(storageInit);
  const sessionStorage = createStorage({});
  const elements = new Map();
  const getEl = selector => {
    if (!elements.has(selector)) elements.set(selector, createElement());
    return elements.get(selector);
  };

  const fetchMock = async url => {
    const clean = String(url).replace(/^\.\//, '').split('?')[0];
    let payload = null;
    if (clean === 'data/syllabus-index.json') payload = structuredClone(syllabusData);
    else if (clean === 'content/availability.json') payload = {
      available: Object.entries(microtopicsData)
        .filter(([, record]) => referenceHasLearningContent(record))
        .map(([k]) => k)
    };
    else if (clean === 'content/microtopics/micro_topics.json') payload = structuredClone(microtopicsData);
    else if (clean === 'content/home/home-learning.json') payload = structuredClone(homeLearningData);
    else if (clean === 'exam_schedule.json' || clean === 'data/site-studio.json') payload = {};
    else throw new Error('Unexpected fetch in test sandbox: ' + clean);
    return { ok: true, status: 200, json: async () => payload };
  };

  const documentMock = {
    readyState: 'complete',
    title: '',
    baseURI: 'https://example.test/',
    body: { dataset: { page }, classList: { add() {}, remove() {}, contains() { return false; } } },
    documentElement: { dataset: {} },
    querySelector(selector) {
      if (selector === '.menu-toggle' || selector === '#site-navigation') return null;
      return getEl(selector);
    },
    querySelectorAll() { return []; },
    addEventListener() {},
    createElement() { return createElement(); }
  };

  const windowMock = {
    NETPSY_DATA_VERSION: 'test',
    innerWidth: 1280,
    addEventListener() {},
    requestIdleCallback: null
  };

  const context = {
    console,
    Date,
    Math,
    Map,
    Set,
    WeakMap,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    Error,
    Promise,
    Intl,
    URL,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: fetchMock,
    localStorage,
    sessionStorage,
    document: documentMock,
    window: windowMock,
    location: { search: '', href: 'https://example.test/' + page + '.html', reload() {} },
    navigator: { onLine: false }
  };
  context.globalThis = context;
  windowMock.window = windowMock;

  const hook = ';globalThis.__TEST__={hasLearningContent,all,allByKey,dailyLearningItems,microAvailable,dueItems,learnerPage,daily3,dailySessionNext,loadStudyData,loadPool,getD:()=>D,setD:v=>{D=v;},CONTENT_POOLS,placeholderPattern};})();';
  const closingIndex = runtimeSource.lastIndexOf('})();');
  assert.ok(closingIndex > 0, 'Expected IIFE closing in app/runtime.js');
  const instrumentedSource = runtimeSource.slice(0, closingIndex) + hook;

  vm.runInNewContext(instrumentedSource, context, { filename: 'app/runtime.js' });
  // Wait for initial loadStudyData() microtasks to settle.
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));

  return { exports: context.__TEST__, localStorage, elements };
}

function todayKeyString() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-');
}

async function run() {
  const today = todayKeyString();
  const pastIso = new Date(Date.now() - 86400000).toISOString();
  const olderPastIso = new Date(Date.now() - 2 * 86400000).toISOString();
  const futureIso = new Date(Date.now() + 3 * 86400000).toISOString();

  const sampleKeys = Object.keys(microtopicsData).slice(0, 6);
  const progressFixture = {
    [sampleKeys[0]]: { status: 'LEARNING', last: pastIso, next: pastIso, recallCompletedAt: pastIso },
    [sampleKeys[1]]: { status: 'RETENTION', last: olderPastIso, next: olderPastIso },
    [sampleKeys[2]]: { status: 'LEARNING', last: pastIso, next: futureIso },
    [sampleKeys[3]]: { status: 'MASTERED', last: pastIso, recallCompletedAt: pastIso }
  };
  const daily3Fixture = { date: today, items: [sampleKeys[0], sampleKeys[1], sampleKeys[2]] };

  // 1. Verify identical results with microtopics pool loaded.
  const fullEnv = await createRuntimeSandbox({
    page: 'learner',
    storageInit: {
      netPsychProgress: JSON.stringify(progressFixture),
      netPsychDaily3: JSON.stringify(daily3Fixture)
    }
  });
  const api = fullEnv.exports;
  const nowMs = Date.now();

  const expectedAll = referenceAll(syllabusData, microtopicsData);
  const actualAll = api.all();
  const actualDaily = api.dailyLearningItems();

  assert.equal(Object.isFrozen(actualAll), true, 'all() must return a frozen array');
  assert.strictEqual(actualDaily, actualAll, 'dailyLearningItems() must reuse cached all() array');
  assert.strictEqual(api.all(), actualAll, 'Repeated all() calls must return the same cached array');
  assert.strictEqual(api.allByKey(), api.allByKey(), 'Repeated allByKey() calls must return the same Map');
  assert.equal(api.allByKey().size, actualAll.length, 'allByKey() Map size must match all().length');
  assert.deepEqual(
    actualAll.map(x => x.k),
    expectedAll.map(x => x.k),
    'Cached all() keys and order must match uncached reference'
  );

  for (const item of referenceSyllabusItems(syllabusData)) {
    assert.equal(
      api.microAvailable(item.u, item.t, item.m),
      referenceHasLearningContent(microtopicsData[item.k] || item.m),
      `microAvailable mismatch for ${item.k}`
    );
  }

  const expectedDue = referenceDueItems(syllabusData, microtopicsData, progressFixture, nowMs);
  const actualDue = api.dueItems();
  assert.deepEqual(
    actualDue.map(x => x.k),
    expectedDue.map(x => x.k),
    'dueItems() keys and sort order must match uncached reference'
  );

  // 2. Verify home fallback mode (without CONTENT_POOLS.microtopics) and cache invalidation when pool loads.
  const homeEnv = await createRuntimeSandbox({
    page: 'home',
    storageInit: { netPsychProgress: JSON.stringify(progressFixture) }
  });
  const homeApi = homeEnv.exports;
  assert.equal(homeApi.CONTENT_POOLS.microtopics, undefined, 'home page should not preload microtopics pool');
  const expectedFallbackAll = referenceAll(syllabusData, null);
  assert.deepEqual(
    homeApi.all().map(x => x.k),
    expectedFallbackAll.map(x => x.k),
    'Fallback all() without microtopics pool must match uncached reference'
  );
  assert.deepEqual(
    homeApi.dueItems().map(x => x.k),
    ['1-1-2', '1-1-1'], // #239: dueItems() falls back to syllabusItems() when microtopics pool is unloaded
    'Fallback dueItems() must match uncached reference'
  );

  await homeApi.loadPool('microtopics');
  assert.deepEqual(
    homeApi.all().map(x => x.k),
    expectedAll.map(x => x.k),
    'Loading microtopics pool must invalidate fallback cache and return full available set'
  );

  // 3. Verify cache invalidation when D is replaced directly.
  const originalD = homeApi.getD();
  const singleUnitD = { ...originalD, units: originalD.units.slice(0, 1) };
  homeApi.setD(singleUnitD);
  const singleUnitExpected = referenceAll(singleUnitD, microtopicsData);
  assert.deepEqual(
    homeApi.all().map(x => x.k),
    singleUnitExpected.map(x => x.k),
    'Replacing D must invalidate all() cache'
  );
  assert.equal(homeApi.allByKey().size, singleUnitExpected.length, 'Replacing D must rebuild allByKey()');

  // 4. Verify scan count: each micro-topic record is scanned at most once across repeated route renders.
  const scanEnv = await createRuntimeSandbox({
    page: 'start', // does not call all() during initial render
    storageInit: {
      netPsychProgress: JSON.stringify(progressFixture),
      netPsychDaily3: JSON.stringify(daily3Fixture)
    }
  });
  const scanApi = scanEnv.exports;
  await scanApi.loadPool('microtopics');

  let regexTestCalls = 0;
  const origTest = scanApi.placeholderPattern.test.bind(scanApi.placeholderPattern);
  scanApi.placeholderPattern.test = text => {
    regexTestCalls += 1;
    return origTest(text);
  };

  const totalMicrotopics = referenceSyllabusItems(syllabusData).length;
  const coldStart = performance.now();
  scanApi.learnerPage();
  const coldMs = performance.now() - coldStart;

  assert.ok(
    regexTestCalls <= totalMicrotopics,
    `Expected <= ${totalMicrotopics} scans on first learnerPage(), got ${regexTestCalls}`
  );
  const scansAfterFirstRender = regexTestCalls;

  const warmStart = performance.now();
  for (let i = 0; i < 5; i++) {
    scanApi.learnerPage();
    scanApi.daily3();
    const nextItem = scanApi.dailySessionNext(sampleKeys[0]);
    assert.equal(nextItem?.k, sampleKeys[1], 'dailySessionNext() must return the next incomplete daily item');
    scanApi.dueItems();
    scanApi.dailyLearningItems();
  }
  const warmMs = performance.now() - warmStart;

  for (const item of referenceSyllabusItems(syllabusData)) {
    scanApi.microAvailable(item.u, item.t, item.m);
  }

  assert.equal(
    regexTestCalls,
    scansAfterFirstRender,
    `Repeated learnerPage(), daily3(), dailySessionNext(), dueItems(), and microAvailable() calls must perform 0 additional scans (got ${regexTestCalls - scansAfterFirstRender})`
  );

  // 5. Verify hasLearningContent caches false results (placeholder and short text) and handles null/flag.
  const placeholderRecord = { expert_explanation: 'This is a source-grounded UGC NET Psychology micro-topic with more than eighty characters of scaffold text.' };
  const shortRecord = { expert_explanation: 'Too short.' };
  const flaggedRecord = { has_learning_content: true, expert_explanation: '' };

  const beforeSynthetic = regexTestCalls;
  for (let i = 0; i < 5; i++) {
    assert.equal(scanApi.hasLearningContent(placeholderRecord), false);
    assert.equal(scanApi.hasLearningContent(shortRecord), false);
    assert.equal(scanApi.hasLearningContent(flaggedRecord), true);
    assert.equal(scanApi.hasLearningContent(null), false);
    assert.equal(scanApi.hasLearningContent(undefined), false);
  }
  assert.equal(
    regexTestCalls - beforeSynthetic,
    2,
    'Synthetic placeholder and short records must each scan exactly once across repeated calls'
  );

  console.log(
    `Runtime memoization tests passed: ${actualAll.length}/${totalMicrotopics} available micro-topics; ` +
    `scans=${scansAfterFirstRender} (0 rescans across 5x learnerPage/daily3/dailySessionNext/dueItems + 549x microAvailable); ` +
    `cold learnerPage=${coldMs.toFixed(2)}ms, 5x warm route bundle=${warmMs.toFixed(2)}ms.`
  );
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
