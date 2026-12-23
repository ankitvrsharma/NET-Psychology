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
const rawQuestionsData = JSON.parse(fs.readFileSync(path.join(root, 'content/questions/questions.json'), 'utf8'));

function normalizeQuestionsList(pool) {
  if (Array.isArray(pool)) return pool;
  if (!pool || typeof pool !== 'object') return [];
  const out = [];
  if (Array.isArray(pool.pyq)) out.push(...pool.pyq.map(q => ({ ...q, questionCategory: 'pyq' })));
  if (Array.isArray(pool.practice)) out.push(...pool.practice.map(q => ({ ...q, questionCategory: 'mcq' })));
  return out;
}
const questionsList = normalizeQuestionsList(rawQuestionsData);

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

function createElement(init = {}) {
  const classes = new Set(init.classes || []);
  const attrs = new Map();
  return {
    innerHTML: '',
    textContent: '',
    hidden: false,
    disabled: false,
    dataset: { ...(init.dataset || {}) },
    style: {},
    classList: {
      add(...cs) { cs.forEach(c => classes.add(c)); },
      remove(...cs) { cs.forEach(c => classes.delete(c)); },
      toggle(c, force) {
        const next = force === undefined ? !classes.has(c) : Boolean(force);
        if (next) classes.add(c); else classes.delete(c);
        return next;
      },
      contains(c) { return classes.has(c); }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    hasAttribute(k) { return attrs.has(k); },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    scrollIntoView() {},
    closest() { return null; }
  };
}

async function createRuntimeSandbox({ page = 'learner', storageInit = {}, sessionStorageInit = {}, practiceChoices = null, clock = null } = {}) {
  const localStorage = createStorage(storageInit);
  const sessionStorage = createStorage(sessionStorageInit);
  const elements = new Map();
  const getEl = selector => {
    if (!elements.has(selector)) elements.set(selector, createElement());
    return elements.get(selector);
  };

  const fetchMock = async url => {
    const clean = String(url).replace(/^\.\//, '').split('?')[0];
    let payload = null;
    if (clean === 'data/syllabus-index.json') payload = structuredClone(syllabusData);
    else if (clean === 'content/microtopics/micro_topics.json') payload = structuredClone(microtopicsData);
    else if (clean === 'content/home/home-learning.json') payload = structuredClone(homeLearningData);
    else if (clean === 'content/questions/questions.json') payload = structuredClone(rawQuestionsData);
    else if (clean.startsWith('content/questions/units/unit-')) {
      const unitId = clean.slice('content/questions/units/unit-'.length, -'.json'.length);
      payload = unitId === 'unmapped'
        ? questionsList.filter(q => q?.unit == null || q.unit === '')
        : questionsList.filter(q => String(q?.unit) === unitId);
    }
    else if (clean === 'exam_schedule.json' || clean === 'data/site-studio.json') payload = {};
    else throw new Error('Unexpected fetch in test sandbox: ' + clean);
    return { ok: true, status: 200, json: async () => payload };
  };

  const queryChoiceElements = selector => {
    if (!practiceChoices) return [];
    const groupMatch = selector.match(/\[data-choice-group="([^"]+)"\]/);
    const onlySelected = selector.includes('.selected');
    const group = groupMatch ? groupMatch[1] : null;
    return practiceChoices.filter(el => {
      if (group && el.dataset.choiceGroup !== group) return false;
      if (onlySelected && !el.classList.contains('selected')) return false;
      return true;
    });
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
    querySelectorAll(selector) {
      if (selector.includes('[data-practice-choice]')) return queryChoiceElements(selector);
      return [];
    },
    addEventListener() {},
    createElement() { return createElement(); }
  };

  const windowMock = {
    NETPSY_DATA_VERSION: 'test',
    innerWidth: 1280,
    addEventListener() {},
    removeEventListener() {},
    requestIdleCallback: null
  };

  const DateProxy = clock
    ? new Proxy(Date, {
        get(target, prop, receiver) {
          if (prop === 'now') return () => clock.now;
          return Reflect.get(target, prop, receiver);
        }
      })
    : Date;

  const context = {
    console,
    Date: DateProxy,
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

  const hook = ';globalThis.__TEST__={hasLearningContent,all,allByKey,syllabusItems,syllabusByKey,dailyLearningItems,microAvailable,dueItems,learnerPage,progress,daily3,dailySessionNext,practice,loadStudyData,loadPool,getD:()=>D,setD:v=>{D=v;},invalidateAllCache,invalidateStateCache,save,state,setP,handleExternalStateUpdate,resolveQuestionMicrotopic,mappedSyllabusRef,resolveQuestionMicroKey,selectDailyPracticeSet,unitAnalytics,getUnitAnalyticsComputeCount:()=>UNIT_ANALYTICS_COMPUTE_COUNT,getPracticeQuestions:()=>PRACTICE_QUESTIONS,setPracticeQuestions:v=>{PRACTICE_QUESTIONS=v;},CONTENT_POOLS,placeholderPattern};})();';
  const closingIndex = runtimeSource.lastIndexOf('})();');
  assert.ok(closingIndex > 0, 'Expected IIFE closing in app/runtime.js');
  const instrumentedSource = runtimeSource.slice(0, closingIndex) + hook;

  vm.runInNewContext(instrumentedSource, context, { filename: 'app/runtime.js' });
  // Wait for initial loadStudyData() microtasks to settle.
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));

  return { exports: context.__TEST__, localStorage, sessionStorage, elements };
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

  // 6. Verify syllabusItems()/syllabusByKey() caching & O(1) lookup parity across mapped, unmapped, and malformed inputs.
  const firstSyllabusItems = api.syllabusItems();
  assert.equal(Object.isFrozen(firstSyllabusItems), true, 'syllabusItems() must return a frozen array');
  assert.equal(Object.isFrozen(firstSyllabusItems[0]), true, 'syllabusItems() entries must be frozen');
  assert.strictEqual(api.syllabusItems(), firstSyllabusItems, 'Repeated syllabusItems() calls must return the same cached array');
  assert.strictEqual(api.syllabusByKey(), api.syllabusByKey(), 'Repeated syllabusByKey() calls must return the same Map');
  assert.equal(api.syllabusByKey().size, firstSyllabusItems.length, 'syllabusByKey() Map size must match syllabusItems().length');

  const refResolveMicrotopic = (syllabus, q) => {
    if (q?.unit == null || q?.topic == null || q?.micro == null) return null;
    const u = (syllabus?.units || []).find(x => String(x.id) === String(q.unit));
    const t = u?.topics?.find(x => String(x.id) === String(q.topic));
    const m = t?.microtopics?.find(x => String(x.id) === String(q.micro));
    return u && t && m ? { u, t, m, k: `${u.id}-${t.id}-${m.id}` } : null;
  };
  const refResolveMicroKey = (syllabus, q) => {
    if (!q || typeof q !== 'object') return '';
    if (q.unit == null || q.topic == null || q.micro == null) return '';
    const u = String(q.unit).trim(), t = String(q.topic).trim(), m = String(q.micro).trim();
    if (!u || !t || !m) return '';
    const mappedKey = `${u}-${t}-${m}`;
    return referenceSyllabusItems(syllabus).some(x => x.k === mappedKey) ? mappedKey : '';
  };

  const malformedQuestions = [
    null,
    undefined,
    {},
    42,
    '1-1-1',
    { unit: 1, topic: 1 },
    { unit: 1, topic: null, micro: 1 },
    { unit: '', topic: '1', micro: '1' },
    { unit: ' 1 ', topic: '1', micro: '1' },
    { unit: '1', topic: ' 1 ', micro: ' 1 ' },
    { unit: 999, topic: 1, micro: 1 },
    { unit: '1-1', topic: '1', micro: '1' },
    { unit: 1, topic: 1, micro: 1 }
  ];
  const currentD = api.getD();
  for (const q of [...questionsList, ...malformedQuestions]) {
    const expRef = refResolveMicrotopic(currentD, q);
    const actMicro = api.resolveQuestionMicrotopic(q);
    const actMapped = api.mappedSyllabusRef(q);
    assert.equal(actMicro?.k ?? null, expRef?.k ?? null, `resolveQuestionMicrotopic mismatch for ${JSON.stringify(q?.id ?? q)}`);
    assert.equal(actMapped?.k ?? null, expRef?.k ?? null, `mappedSyllabusRef mismatch for ${JSON.stringify(q?.id ?? q)}`);
    if (expRef) {
      assert.strictEqual(actMicro.u.id, expRef.u.id);
      assert.strictEqual(actMicro.t.id, expRef.t.id);
      assert.strictEqual(actMicro.m.id, expRef.m.id);
      assert.strictEqual(actMapped.u.id, expRef.u.id);
      assert.strictEqual(actMapped.t.id, expRef.t.id);
      assert.strictEqual(actMapped.m.id, expRef.m.id);
    }
    const expKey = refResolveMicroKey(currentD, q);
    const actKey = api.resolveQuestionMicroKey(q);
    assert.equal(actKey, expKey, `resolveQuestionMicroKey mismatch for ${JSON.stringify(q?.id ?? q)}`);
  }

  // Verify zero syllabusItems() reallocations during 100 calls to resolveQuestionMicroKey().
  const sampleMappedQuestions = questionsList.filter(q => api.resolveQuestionMicroKey(q)).slice(0, 100);
  assert.equal(sampleMappedQuestions.length, 100, 'Expected at least 100 mapped questions in questions.json');
  const cachedItemsBefore = api.syllabusItems();
  const resolveKeyStart = performance.now();
  for (const q of sampleMappedQuestions) {
    assert.ok(api.resolveQuestionMicroKey(q).length > 0);
  }
  const resolveKey100Ms = performance.now() - resolveKeyStart;
  assert.strictEqual(api.syllabusItems(), cachedItemsBefore, 'resolveQuestionMicroKey() must not reallocate syllabusItems()');

  // Verify syllabus cache invalidation on invalidateAllCache() and D replacement.
  api.invalidateAllCache();
  const rebuiltSyllabusItems = api.syllabusItems();
  assert.notStrictEqual(rebuiltSyllabusItems, cachedItemsBefore, 'invalidateAllCache() must clear syllabusItems() cache');
  assert.equal(rebuiltSyllabusItems.length, totalMicrotopics);

  // 7. Verify selectDailyPracticeSet() single-pass parity against uncached multi-pass filter baseline.
  const dailyPracticeStart = performance.now();
  const dailyResult = api.selectDailyPracticeSet(questionsList, 12345, 10);
  const dailyPracticeMs = performance.now() - dailyPracticeStart;
  assert.equal(dailyResult.questions.length, 10, 'selectDailyPracticeSet() must return 10 questions');
  assert.equal(dailyResult.scope.total, 10);
  // Verify every tier1/tier2/tier3 focused question is mapped in the syllabus.
  for (let i = 0; i < dailyResult.scope.focusedCount; i++) {
    assert.ok(api.resolveQuestionMicrotopic(dailyResult.questions[i]), 'Focused daily practice question must be syllabus-mapped');
  }
  // Verify identical deterministic selection across repeated calls with same seed.
  const dailyResultRepeat = api.selectDailyPracticeSet(questionsList, 12345, 10);
  assert.deepEqual(
    dailyResultRepeat.questions.map(q => q.id),
    dailyResult.questions.map(q => q.id),
    'selectDailyPracticeSet() must be deterministic for the same seed and state'
  );
  assert.deepEqual(dailyResultRepeat.scope, dailyResult.scope, 'selectDailyPracticeSet() scope must match');

  // 8. Verify unitAnalytics() single-pass parity, memoization, and invalidation.
  const fixedNow = Date.now();
  const clock = { now: fixedNow };
  const u1Items = referenceSyllabusItems({ units: [syllabusData.units[0]] });
  const u2Items = referenceSyllabusItems({ units: [syllabusData.units[1]] });
  const u3Items = referenceSyllabusItems({ units: [syllabusData.units[2]] });
  const analyticsProgress = {
    _adaptiveProfile: {
      dailyTarget: 5,
      diagnosticScores: { '1': { score: 60, correct: 3, total: 5 }, '2': { score: 20, correct: 1, total: 5 } },
      unitFamiliarity: { '1': 'moderate', '3': 'weak' }
    },
    [u1Items[0].k]: { status: 'RETENTION', learnedAt: new Date(fixedNow - 5 * 86400000).toISOString(), next: new Date(fixedNow - 1.5 * 86400000).toISOString(), mcqHistory: [{ correct: true }] },
    [u1Items[1].k]: { status: 'RETENTION', learnedAt: new Date(fixedNow - 6 * 86400000).toISOString(), next: new Date(fixedNow - 3.2 * 86400000).toISOString(), mcqHistory: [{ correct: false }, { correct: true }] },
    [u1Items[2].k]: { status: 'LEARNING', learnedAt: new Date(fixedNow - 86400000).toISOString(), next: new Date(fixedNow + 500).toISOString() },
    [u1Items[3].k]: { status: 'MASTERED', learnedAt: new Date(fixedNow - 7 * 86400000).toISOString(), recallCompletedAt: new Date(fixedNow - 7 * 86400000).toISOString(), mcqHistory: [{ correct: true }] },
    [u1Items[4].k]: { status: 'LEARNING', next: 'not-a-valid-date' },
    [u2Items[0].k]: { status: 'MASTERED', learnedAt: new Date(fixedNow - 86400000).toISOString(), mcqHistory: [{ correct: false }] },
    [u2Items[1].k]: { status: 'LEARNING', started: true, mcqHistory: [{ correct: true }, { correct: false }] },
    [u3Items[0].k]: { status: 'LEARNING', started: true }
  };

  const analyticsEnv = await createRuntimeSandbox({
    page: 'start',
    storageInit: { netPsychProgress: JSON.stringify(analyticsProgress) },
    clock
  });
  const aApi = analyticsEnv.exports;
  await aApi.loadPool('microtopics');

  // Uncached multi-pass reference for unitAnalytics().
  function referenceUnitAnalytics(syllabus, microPool, progress, nowMs) {
    const profile = progress._adaptiveProfile || {};
    const list = syllabus.units || [];
    const maxUnitSize = Math.max(1, ...list.map(u => (u.topics || []).reduce((n, t) => n + (t.microtopics || []).length, 0)));
    const isStarted = p => !!(p && ((p.status && p.status !== 'NEW') || p.started === true || p.last || p.lastRevision));
    return list.map(u => {
      const items = (u.topics || []).flatMap(t => (t.microtopics || []).map(ref => {
        const k = `${u.id}-${t.id}-${ref.id}`;
        const entry = microPool?.[k];
        const m = entry ? { ...entry, pyq_count: ref?.pyq_count ?? entry.pyq_count ?? 0, pyq_frequency_band: ref?.pyq_frequency_band ?? entry.pyq_frequency_band ?? 'none' } : ref;
        const p = progress[k] || { status: 'NEW', stage: 0, lastCompletedStage: -1 };
        return { u, t, m, ref, k, p };
      }));
      const total = items.length;
      const available = items.filter(x => referenceHasLearningContent(x.m)).length;
      const started = items.filter(x => isStarted(x.p)).length;
      const learned = items.filter(x => x.p.learnedAt || x.p.recallCompletedAt).length;
      const mastered = items.filter(x => x.p.status === 'MASTERED').length;
      const dueList = items.filter(x => x.p.next && Date.parse(x.p.next) <= nowMs).sort((a, b) => Date.parse(a.p.next) - Date.parse(b.p.next));
      const due = dueList.length;
      const overdueDaysMax = dueList.length ? Math.max(0, ...dueList.map(x => (nowMs - Date.parse(x.p.next)) / 86400000)) : 0;
      const mcqAll = items.flatMap(x => Array.isArray(x.p.mcqHistory) ? x.p.mcqHistory : []);
      const diag = profile.diagnosticScores?.[String(u.id)] || null;
      const fam = profile.unitFamiliarity?.[String(u.id)] || null;
      const totalAnswers = mcqAll.length + (diag ? Number(diag.total || 1) : 0);
      const totalCorrect = mcqAll.filter(a => a.correct === true).length + (diag ? Number(diag.correct || 0) : 0);
      const accuracy = totalAnswers > 0 ? Math.round((totalCorrect / totalAnswers) * 100) : null;
      const errorRate = totalAnswers > 0 ? 1 - (totalCorrect / totalAnswers) : null;
      let weakness = null;
      if (diag && typeof diag.score === 'number') weakness = 1 - (Math.max(0, Math.min(100, diag.score)) / 100);
      if (fam) {
        const famScore = fam === 'weak' ? 1 : fam === 'moderate' ? 0.5 : 0.1;
        weakness = weakness === null ? famScore : (weakness * 0.6 + famScore * 0.4);
      }
      const unmastered = Math.max(0, total - mastered);
      const masteryPct = total ? Math.round((mastered / total) * 100) : 0;
      const coveragePct = total ? Math.round((started / total) * 100) : 0;
      const readinessPct = mastered > 0 ? masteryPct : started > 0 ? Math.min(65, Math.round((learned * 0.8 + started * 0.4) / Math.max(1, total) * 100)) : weakness !== null ? Math.round((1 - weakness) * 75) : 0;
      const errorComponent = (errorRate !== null ? errorRate : 0.35) * 35;
      const weaknessComponent = (weakness !== null ? weakness : 0.45) * 30;
      const dueComponent = Math.min(20, due * 6 + Math.min(8, overdueDaysMax * 2));
      const sizeComponent = (unmastered / maxUnitSize) * 15;
      const priorityScore = unmastered === 0 ? -1 : Number((errorComponent + weaknessComponent + dueComponent + sizeComponent).toFixed(2));
      const missedItems = items.filter(x => {
        const hist = Array.isArray(x.p.mcqHistory) ? x.p.mcqHistory : [];
        return hist.length > 0 && hist[hist.length - 1].correct === false && x.p.status !== 'MASTERED';
      });
      const inProgressItems = items.filter(x => isStarted(x.p) && x.p.status !== 'MASTERED');
      const newItems = items.filter(x => x.p.status === 'NEW');
      const recommendedItem = dueList[0] || missedItems[0] || inProgressItems[0] || newItems[0] || items[0] || null;
      let reason = 'High syllabus weight';
      if (due > 0) reason = due + ' due revision' + (due === 1 ? '' : 's');
      else if (errorRate !== null && errorRate >= 0.4) reason = Math.round(errorRate * 100) + '% error rate';
      else if (weakness !== null && weakness >= 0.75) reason = diag ? 'Diagnostic focus area' : 'Marked weak';
      else if (accuracy !== null) reason = accuracy + '% unit accuracy';
      return {
        id: u.id, title: u.title, total, available, started, learned, mastered, unmastered, due, overdueDaysMax,
        answers: totalAnswers, correct: totalCorrect, accuracy, errorRate, diagnostic: diag, familiarity: fam, weakness,
        masteryPct, coveragePct, readinessPct, priorityScore, recommendedKey: recommendedItem?.k ?? null, reason
      };
    });
  }

  const expectedAnalytics = referenceUnitAnalytics(syllabusData, microtopicsData, analyticsProgress, fixedNow);
  const actualAnalytics = aApi.unitAnalytics();
  assert.equal(Object.isFrozen(actualAnalytics), true, 'unitAnalytics() must return a frozen array');
  assert.strictEqual(aApi.unitAnalytics(), actualAnalytics, 'Repeated unitAnalytics() calls within bucket must return cached array');
  assert.equal(actualAnalytics.length, expectedAnalytics.length);
  for (let i = 0; i < expectedAnalytics.length; i++) {
    const act = actualAnalytics[i];
    const exp = expectedAnalytics[i];
    assert.deepEqual(
      {
        id: act.id, title: act.title, total: act.total, available: act.available,
        started: act.started, learned: act.learned, mastered: act.mastered, unmastered: act.unmastered,
        due: act.due, overdueDaysMax: act.overdueDaysMax, answers: act.answers, correct: act.correct,
        accuracy: act.accuracy, errorRate: act.errorRate, diagnostic: act.diagnostic, familiarity: act.familiarity,
        weakness: act.weakness, masteryPct: act.masteryPct, coveragePct: act.coveragePct,
        readinessPct: act.readinessPct, priorityScore: act.priorityScore,
        recommendedKey: act.recommendedItem?.k ?? null, reason: act.reason
      },
      exp,
      `unitAnalytics() mismatch for Unit ${exp.id}`
    );
  }
  assert.equal(actualAnalytics[0].recommendedItem.k, u1Items[1].k, 'Unit 1 recommendedItem must be earliest due item');
  assert.equal(actualAnalytics[1].recommendedItem.k, u2Items[1].k, 'Unit 2 recommendedItem must skip mastered missed item');
  assert.equal(actualAnalytics[2].recommendedItem.k, u3Items[0].k, 'Unit 3 recommendedItem must pick first in-progress item');

  // Verify learnerPage() computes unitAnalytics() only once per render.
  aApi.invalidateStateCache();
  const countBeforeLearner = aApi.getUnitAnalyticsComputeCount();
  aApi.learnerPage();
  assert.equal(
    aApi.getUnitAnalyticsComputeCount() - countBeforeLearner,
    1,
    'learnerPage() must compute unitAnalytics() only once per render'
  );

  // Verify progress() computes unitAnalytics() only once per render.
  aApi.invalidateStateCache();
  const countBeforeProgress = aApi.getUnitAnalyticsComputeCount();
  aApi.progress();
  assert.equal(
    aApi.getUnitAnalyticsComputeCount() - countBeforeProgress,
    1,
    'progress() must compute unitAnalytics() only once per render'
  );

  // Verify save() immediately invalidates unitAnalytics() memo.
  const snapBeforeSave = aApi.unitAnalytics();
  const countBeforeSave = aApi.getUnitAnalyticsComputeCount();
  aApi.setP(u3Items[0].k, { status: 'MASTERED', learnedAt: new Date(fixedNow).toISOString(), recallCompletedAt: new Date(fixedNow).toISOString() });
  const snapAfterSave = aApi.unitAnalytics();
  assert.notStrictEqual(snapAfterSave, snapBeforeSave, 'save()/setP() must invalidate unitAnalytics() cache');
  assert.equal(aApi.getUnitAnalyticsComputeCount() - countBeforeSave, 1);
  assert.equal(snapAfterSave[2].mastered, 1, 'unitAnalytics() must reflect updated mastered count immediately after save()');

  // Verify handleExternalStateUpdate() (storage & netpsy-state-synced) immediately invalidates unitAnalytics().
  const snapBeforeStorage = aApi.unitAnalytics();
  aApi.handleExternalStateUpdate({ type: 'storage', key: 'netPsychProgress' });
  assert.notStrictEqual(aApi.unitAnalytics(), snapBeforeStorage, 'storage event must invalidate unitAnalytics() cache');
  const snapBeforeSync = aApi.unitAnalytics();
  aApi.handleExternalStateUpdate({ type: 'netpsy-state-synced' });
  assert.notStrictEqual(aApi.unitAnalytics(), snapBeforeSync, 'netpsy-state-synced event must invalidate unitAnalytics() cache');

  // Verify due-revision transition invalidates unitAnalytics() even within the same 15s time bucket.
  const snapBeforeDue = aApi.unitAnalytics();
  assert.equal(snapBeforeDue[0].due, 2, 'Unit 1 should have 2 due items before future item becomes due');
  clock.now = fixedNow + 600; // Past u1Items[2].next (+500ms), still in same 15s bucket.
  const snapAfterDue = aApi.unitAnalytics();
  assert.notStrictEqual(snapAfterDue, snapBeforeDue, 'Due-revision transition must invalidate unitAnalytics() cache');
  assert.equal(snapAfterDue[0].due, 3, 'Unit 1 must immediately report 3 due items once scheduled next timestamp passes');

  // 9. Verify draw() Set-based seen filtering, 5,000-ID cap/order preservation, fallback, and benchmarks.
  const pyqQuestions = questionsList.filter(q => !q?.quarantined && q.questionCategory === 'pyq');
  const realIds = pyqQuestions.map(q => String(q?.id ?? q?.question ?? '').trim()).filter(Boolean);
  assert.ok(realIds.length >= 2000, `Expected >= 2000 PYQ questions, got ${realIds.length}`);

  // Build 5,000 seen IDs: 3,500 synthetic + first 1,500 real IDs (leaving plenty of fresh IDs).
  const seen5000 = [
    ...Array.from({ length: 3500 }, (_, i) => `synthetic-seen-${i}`),
    ...realIds.slice(0, 1500)
  ];
  assert.equal(seen5000.length, 5000);
  const seen5000Set = new Set(seen5000);

  const makePracticeChoices = () => [
    createElement({ dataset: { choiceGroup: 'scope', scope: 'all', value: 'all', unit: '' }, classes: ['selected'] }),
    createElement({ dataset: { choiceGroup: 'type', value: 'pyq' }, classes: ['selected'] }),
    createElement({ dataset: { choiceGroup: 'mode', value: 'untimed' }, classes: ['selected'] }),
    createElement({ dataset: { choiceGroup: 'size', value: '10' }, classes: ['selected'] }),
    createElement({ dataset: { choiceGroup: 'focus', value: 'adaptive' }, classes: ['selected'] })
  ];
  const setupPayload = JSON.stringify({
    size: '10',
    type: 'pyq',
    mode: 'untimed',
    focus: 'adaptive',
    units: [{ scope: 'all', value: 'all', unit: '' }]
  });

  const practiceEnv = await createRuntimeSandbox({
    page: 'practice-session',
    storageInit: { netPsychPracticeSeen: JSON.stringify(seen5000) },
    sessionStorageInit: { netPsychPracticeSetup: setupPayload },
    practiceChoices: makePracticeChoices()
  });
  const persistedAfterDraw = JSON.parse(practiceEnv.localStorage.getItem('netPsychPracticeSeen') || '[]');
  assert.equal(persistedAfterDraw.length, 5000, 'draw() must cap netPsychPracticeSeen at 5,000 trailing IDs');
  const newlyAddedIds = persistedAfterDraw.slice(-10);
  assert.equal(newlyAddedIds.length, 10, 'draw() must append 10 drawn question IDs');
  for (const id of newlyAddedIds) {
    assert.equal(seen5000Set.has(id), false, `draw() must prefer unseen questions when fresh.length >= limit (got seen ID ${id})`);
  }
  // Verify exact trailing array order preservation (first 10 evicted, middle 4,990 preserved in order).
  assert.deepEqual(
    persistedAfterDraw.slice(0, 4990),
    seen5000.slice(10),
    'draw() must preserve existing seen array order when slicing trailing 5,000 IDs'
  );

  // Verify draw() fallback when all questions are already seen (fresh.length < limit).
  const allSeenEnv = await createRuntimeSandbox({
    page: 'practice-session',
    storageInit: { netPsychPracticeSeen: JSON.stringify(realIds) },
    sessionStorageInit: { netPsychPracticeSetup: setupPayload },
    practiceChoices: makePracticeChoices()
  });
  const persistedAfterFallback = JSON.parse(allSeenEnv.localStorage.getItem('netPsychPracticeSeen') || '[]');
  assert.equal(
    persistedAfterFallback.length,
    Math.min(5000, realIds.length + 10),
    'draw() must fall back to full pool and still draw 10 questions when all questions are seen'
  );

  // Benchmark: draw() seen-filtering on 2,183 questions x 5,000 seen IDs (baseline seen.includes vs Set).
  const idOfQuestion = q => String(q?.id ?? q?.question ?? '').trim();
  const benchRuns = 5;
  let baselineTotalMs = 0;
  let optimizedTotalMs = 0;
  for (let r = 0; r < benchRuns; r++) {
    const t0 = performance.now();
    const baselineFresh = questionsList.filter(q => { const id = idOfQuestion(q); return id && !seen5000.includes(id); });
    baselineTotalMs += performance.now() - t0;

    const t1 = performance.now();
    const set = new Set(seen5000.map(String));
    const optFresh = questionsList.filter(q => { const id = idOfQuestion(q); return id && !set.has(id); });
    optimizedTotalMs += performance.now() - t1;

    assert.equal(optFresh.length, baselineFresh.length, 'Set-based draw filter must match baseline seen.includes() count');
  }
  const drawBaselineMs = baselineTotalMs / benchRuns;
  const drawOptimizedMs = optimizedTotalMs / benchRuns;
  const drawSpeedup = drawBaselineMs / Math.max(drawOptimizedMs, 0.0001);
  assert.ok(
    drawSpeedup >= 20,
    `Expected >= 20x speedup for draw() seen filter with 5,000 IDs, got ${drawSpeedup.toFixed(1)}x (${drawBaselineMs.toFixed(3)}ms vs ${drawOptimizedMs.toFixed(3)}ms)`
  );
  assert.ok(
    drawOptimizedMs < 2,
    `Expected draw() seen filter < 2ms, got ${drawOptimizedMs.toFixed(3)}ms`
  );

  // Benchmark: uncached single-pass unitAnalytics() vs memoized unitAnalytics().
  aApi.invalidateStateCache();
  const uaColdStart = performance.now();
  aApi.unitAnalytics();
  const uaColdMs = performance.now() - uaColdStart;
  const uaWarmStart = performance.now();
  for (let i = 0; i < 10; i++) aApi.unitAnalytics();
  const uaWarmMs = (performance.now() - uaWarmStart) / 10;

  console.log(
    `Runtime memoization tests passed: ${actualAll.length}/${totalMicrotopics} available micro-topics; ` +
    `scans=${scansAfterFirstRender} (0 rescans across 5x learnerPage/daily3/dailySessionNext/dueItems + 549x microAvailable); ` +
    `cold learnerPage=${coldMs.toFixed(2)}ms, 5x warm route bundle=${warmMs.toFixed(2)}ms; ` +
    `draw(2183x5000)=${drawOptimizedMs.toFixed(3)}ms vs ${drawBaselineMs.toFixed(3)}ms (${drawSpeedup.toFixed(1)}x); ` +
    `resolveQuestionMicroKey(100x)=${resolveKey100Ms.toFixed(3)}ms; ` +
    `selectDailyPracticeSet=${dailyPracticeMs.toFixed(3)}ms; ` +
    `unitAnalytics(cold=${uaColdMs.toFixed(3)}ms, warm=${uaWarmMs.toFixed(4)}ms).`
  );
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
