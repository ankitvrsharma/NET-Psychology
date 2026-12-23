'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const authSource = fs.readFileSync(path.join(root, 'app/supabase-auth.js'), 'utf8');
const syllabusData = JSON.parse(fs.readFileSync(path.join(root, 'data/syllabus-index.json'), 'utf8'));
const questionsData = JSON.parse(fs.readFileSync(path.join(root, 'content/questions/questions.json'), 'utf8'));

function normalizeQuestions(pool) {
  if (Array.isArray(pool)) return pool;
  return [...(pool.pyq || []), ...(pool.practice || [])];
}

function buildPopulated547State() {
  const progress = {};
  let count = 0;
  for (const u of syllabusData.units || []) {
    for (const t of u.topics || []) {
      for (const m of t.microtopics || []) {
        const k = `${u.id}-${t.id}-${m.id}`;
        progress[k] = {
          status: count % 4 === 0 ? 'MASTERED' : 'RETENTION',
          started: true,
          stage: 3,
          lastCompletedStage: 2,
          learnedAt: '2026-01-01T10:00:00.000Z',
          recallCompletedAt: '2026-01-02T10:00:00.000Z',
          revisionStartedAt: '2026-01-03T10:00:00.000Z',
          lastRevision: '2026-02-01T10:00:00.000Z',
          last: '2026-02-01T10:00:00.000Z',
          next: '2026-02-15T10:00:00.000Z',
          nextInterval: 7,
          revisionCount: 2,
          rating: 'good',
          lastRating: 'good',
          mcqHistory: Array.from({ length: 12 }, (_, idx) => ({
            questionId: `q-${k}-${idx}`,
            key: k,
            correct: idx % 2 === 0,
            at: new Date(Date.UTC(2026, 0, 1 + idx)).toISOString(),
            source: 'practice'
          })),
          revisionHistory: [
            { rating: 'good', at: '2026-01-10T10:00:00.000Z', interval: 3 },
            { rating: 'good', at: '2026-02-01T10:00:00.000Z', interval: 7 }
          ]
        };
        count += 1;
      }
    }
  }
  progress._practiceHistory = Array.from({ length: 500 }, (_, i) => ({
    questionId: `hist-${i}`,
    unit: 1,
    topic: 1,
    micro: 1,
    key: '1-1-1',
    correct: i % 3 !== 0,
    at: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString(),
    source: 'practice'
  }));
  return { progress, microCount: count };
}

function createElement(tag = 'div') {
  const attrs = new Map();
  const listeners = new Map();
  const classes = new Set();
  return {
    tagName: tag.toUpperCase(),
    innerHTML: '',
    textContent: '',
    hidden: false,
    disabled: false,
    dataset: {},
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
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev);
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    closest() { return null; },
    remove() {},
    scrollIntoView() {}
  };
}

function createHarness({ page = 'daily-practice', initialLocal = {}, signedIn = true } = {}) {
  class Storage {}
  Storage.prototype.getItem = function (k) {
    return this._map.has(String(k)) ? this._map.get(String(k)) : null;
  };
  Storage.prototype.setItem = function (k, v) {
    const key = String(k);
    const val = String(v);
    if (this === localStorage) {
      writes.push({ key, bytes: Buffer.byteLength(val, 'utf8') });
    }
    this._map.set(key, val);
  };
  Storage.prototype.removeItem = function (k) {
    this._map.delete(String(k));
  };
  Storage.prototype.clear = function () {
    this._map.clear();
  };

  const writes = [];
  const localStorage = Object.create(Storage.prototype);
  localStorage._map = new Map(Object.entries(initialLocal));
  const sessionStorage = Object.create(Storage.prototype);
  sessionStorage._map = new Map();

  if (signedIn) {
    localStorage._map.set('netPsychSupabaseSession', JSON.stringify({
      access_token: 'tok-test',
      refresh_token: 'ref-test',
      user: { id: 'learner-1', email: 'learner@example.test' }
    }));
  }

  let nextTimerId = 1;
  const timeouts = [];
  const intervals = new Map();
  let syncScheduleCount = 0;

  const mockSetTimeout = (fn, delay) => {
    const id = nextTimerId++;
    if (delay === 1000) syncScheduleCount += 1;
    timeouts.push({ id, fn, delay, cleared: false });
    return id;
  };
  const mockClearTimeout = id => {
    const t = timeouts.find(x => x.id === id);
    if (t) t.cleared = true;
  };
  const mockSetInterval = (fn, delay) => {
    const id = nextTimerId++;
    intervals.set(id, { id, fn, delay });
    return id;
  };
  const mockClearInterval = id => {
    intervals.delete(id);
  };

  const windowListeners = new Map();
  const docListeners = new Map();
  const analyticsEvents = [];
  const elements = new Map();
  const getEl = sel => {
    if (!elements.has(sel)) elements.set(sel, createElement());
    return elements.get(sel);
  };

  const documentMock = {
    readyState: 'complete',
    visibilityState: 'visible',
    title: '',
    baseURI: 'https://example.test/',
    body: { dataset: { page }, classList: { add() {}, remove() {}, contains() { return false; } } },
    documentElement: { dataset: {} },
    querySelector(sel) {
      if (sel === '.menu-toggle' || sel === '#site-navigation') return null;
      return getEl(sel);
    },
    querySelectorAll() { return []; },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(docListeners.get(ev.type) || [])]) fn(ev);
    },
    createElement(tag) { return createElement(tag); }
  };

  const windowMock = {
    NETPSY_DATA_VERSION: '1.11.21',
    NETPSY_SUPABASE_CONFIG: { publishableKey: 'test-key' },
    NETPSY_ANALYTICS: {
      trackMilestone(name, props) { analyticsEvents.push({ name, props }); }
    },
    innerWidth: 1280,
    location: { search: '', pathname: `/${page}.html`, href: `https://example.test/${page}.html`, reload() {} },
    scrollTo() {},
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      windowListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(windowListeners.get(ev.type) || [])]) fn(ev);
    },
    requestIdleCallback: null
  };

  class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  const fetchMock = async url => {
    const str = String(url);
    if (str.includes('/auth/v1/user')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'learner-1', email: 'learner@example.test' }) };
    }
    if (str.includes('/rest/v1/')) {
      return { ok: true, status: 200, text: async () => '[]' };
    }
    const clean = str.replace(/^\.\//, '').split('?')[0];
    let payload = {};
    if (clean === 'data/syllabus-index.json') payload = structuredClone(syllabusData);
    else if (clean === 'content/questions/questions.json') payload = structuredClone(questionsData);
    return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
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
    CustomEvent,
    Storage,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout: mockSetTimeout,
    clearTimeout: mockClearTimeout,
    setInterval: mockSetInterval,
    clearInterval: mockClearInterval,
    fetch: fetchMock,
    localStorage,
    sessionStorage,
    document: documentMock,
    window: windowMock,
    location: windowMock.location,
    navigator: { userAgent: 'node-test' },
    history: { replaceState() {}, pushState() {} }
  };
  context.globalThis = context;
  windowMock.document = documentMock;
  windowMock.localStorage = localStorage;
  windowMock.sessionStorage = sessionStorage;
  windowMock.Storage = Storage;

  vm.createContext(context);
  // Load supabase-auth.js first to install real Storage.prototype.setItem sync hook
  vm.runInContext(authSource, context, { filename: 'app/supabase-auth.js' });
  // Load runtime.js without auto-running loadStudyData() and expose internals via __TEST__
  const loadStart = runtimeSource.lastIndexOf('loadStudyData().catch(');
  assert.ok(loadStart > 0, 'Expected loadStudyData() call near end of app/runtime.js');
  const hook = ';globalThis.__TEST__={batchState,recordPracticeAttempt,setP,getP,scheduleRevision,practice,dailyPractice,setD:v=>{D=v;},setPracticeQuestions:v=>{PRACTICE_QUESTIONS=v;}};})();';
  const instrumentedRuntime = runtimeSource.slice(0, loadStart) + hook;
  vm.runInContext(instrumentedRuntime, context, { filename: 'app/runtime.js' });
  context.__TEST__.setD(structuredClone(syllabusData));

  return {
    context,
    api: context.__TEST__,
    localStorage,
    sessionStorage,
    windowMock,
    documentMock,
    writes,
    intervals,
    analyticsEvents,
    getSyncScheduleCount: () => syncScheduleCount,
    resetCounters: () => {
      writes.length = 0;
      syncScheduleCount = 0;
      analyticsEvents.length = 0;
    },
    tickIntervals(n = 1) {
      for (let i = 0; i < n; i++) {
        for (const item of [...intervals.values()]) item.fn();
      }
    }
  };
}

async function run() {
  const { progress, microCount } = buildPopulated547State();
  assert.equal(microCount, 547, 'Expected 547 micro-topics in syllabus-index.json.');
  const initialJson = JSON.stringify(progress);
  const allQuestions = normalizeQuestions(questionsData);
  const mappedQuestions = allQuestions.filter(q => q.unit != null && q.topic != null && q.micro != null).slice(0, 10);
  assert.equal(mappedQuestions.length, 10, 'Expected at least 10 mapped questions.');

  // 1. Repeatable 547-micro-topic benchmark: 10-question dailyPractice completion
  {
    const h = createHarness({
      page: 'daily-practice',
      initialLocal: { netPsychProgress: initialJson },
      signedIn: true
    });
    // Wait a microtask for supabase-auth loadSession to populate `user`
    await new Promise(r => setImmediate(r));
    h.resetCounters();

    // Warm STATE_CACHE (in real dailyPractice, state() is already loaded before the user clicks Finish)
    h.api.getP('1-1-1');
    h.resetCounters();

    // Baseline unbatched simulation (30 writes for 10 incorrect mapped questions)
    const baselineCopy = JSON.parse(initialJson);
    const t0Base = performance.now();
    for (let i = 0; i < 10; i++) {
      JSON.stringify(baselineCopy);
      JSON.stringify(baselineCopy);
      JSON.stringify(baselineCopy);
    }
    const unbatchedMs = performance.now() - t0Base;

    // Batched dailyPractice completion path via runtime.js batchState + recordPracticeAttempt
    const t0Batched = performance.now();
    const finishedAt = Date.now();
    h.api.batchState(() => {
      mappedQuestions.forEach((q, i) => {
        h.api.recordPracticeAttempt(q, false, 'daily', new Date(finishedAt + i).toISOString());
      });
    });
    const batchedMs = performance.now() - t0Batched;

    const progressWrites = h.writes.filter(w => w.key === 'netPsychProgress');
    assert.equal(progressWrites.length, 1, '10-question dailyPractice completion must perform exactly 1 localStorage.setItem on netPsychProgress.');
    assert.equal(h.getSyncScheduleCount(), 1, '10-question dailyPractice completion must trigger scheduleSync exactly once.');
    assert.ok(batchedMs < 15, `Batched 10-question dailyPractice serialization should be < 15 ms, got ${batchedMs.toFixed(2)} ms.`);

    const saved = JSON.parse(h.localStorage.getItem('netPsychProgress'));
    assert.equal(saved._practiceHistory.length, 500, '_practiceHistory must stay capped at 500 entries.');
    assert.equal(saved._practiceHistory.at(-1).source, 'daily', 'Latest _practiceHistory entry should be from daily practice.');
    assert.equal(h.analyticsEvents.filter(e => e.name === 'revision_scheduled').length, 10, 'Each incorrect mapped question must still emit revision_scheduled.');

    console.log(`PASS [benchmark]: 547-micro-topic 10-question dailyPractice -> writes=1, scheduleSync=1, batched=${batchedMs.toFixed(2)}ms (unbatched 30x stringify=${unbatchedMs.toFixed(2)}ms, payload=${(progressWrites[0].bytes / 1024).toFixed(1)} KiB)`);
  }

  // 2. Regression: single incorrect mapped question in practice updates all 3 structures with 1 write
  {
    const q = mappedQuestions[0];
    const targetKey = `${q.unit}-${q.topic}-${q.micro}`;
    const seeded = JSON.parse(initialJson);
    seeded[targetKey].mcqHistory = Array.from({ length: 50 }, (_, idx) => ({
      questionId: `old-${idx}`,
      key: targetKey,
      correct: true,
      at: new Date(Date.UTC(2026, 0, 1 + idx)).toISOString(),
      source: 'practice'
    }));
    delete seeded[targetKey].next;
    delete seeded[targetKey].nextInterval;

    const h = createHarness({
      page: 'practice-session',
      initialLocal: { netPsychProgress: JSON.stringify(seeded) },
      signedIn: true
    });
    await new Promise(r => setImmediate(r));
    h.resetCounters();

    h.api.recordPracticeAttempt(q, false, 'practice', '2026-12-23T12:00:00.000Z');

    const progressWrites = h.writes.filter(w => w.key === 'netPsychProgress');
    assert.equal(progressWrites.length, 1, 'Answering an incorrect mapped question must perform exactly 1 localStorage.setItem on netPsychProgress.');
    assert.equal(h.getSyncScheduleCount(), 1, 'Answering an incorrect mapped question must trigger scheduleSync once.');

    const saved = JSON.parse(h.localStorage.getItem('netPsychProgress'));
    assert.equal(saved._practiceHistory.length, 500, '_practiceHistory must remain capped at 500.');
    assert.equal(saved._practiceHistory.at(-1).correct, false);
    assert.equal(saved._practiceHistory.at(-1).key, targetKey);
    assert.equal(saved[targetKey].mcqHistory.length, 50, 'mcqHistory must remain capped at 50.');
    assert.equal(saved[targetKey].mcqHistory.at(-1).correct, false);
    assert.equal(saved[targetKey].nextInterval, 1, 'Incorrect mapped question must schedule initial revision (nextInterval=1).');
    assert.ok(saved[targetKey].next && Number.isFinite(Date.parse(saved[targetKey].next)), 'Initial revision must set a valid next timestamp.');
    assert.equal(h.analyticsEvents.filter(e => e.name === 'revision_scheduled').length, 1, 'revision_scheduled analytics event must fire.');
    console.log('PASS [practice]: incorrect mapped question updates _practiceHistory, mcqHistory, and initial revision in 1 write.');
  }

  // 3. Regression: standalone setP and scheduleRevision retain immediate persistence
  {
    const h = createHarness({
      page: 'microtopic',
      initialLocal: { netPsychProgress: '{}' },
      signedIn: false
    });
    h.resetCounters();

    h.api.setP('1-1-1', { status: 'LEARNING', started: true });
    assert.equal(h.writes.filter(w => w.key === 'netPsychProgress').length, 1, 'Standalone setP must persist immediately.');
    h.api.scheduleRevision('1-1-1', 'initial');
    assert.equal(h.writes.filter(w => w.key === 'netPsychProgress').length, 2, 'Standalone scheduleRevision must persist immediately.');
    console.log('PASS [standalone]: standalone setP and scheduleRevision preserve immediate persistence.');
  }

  // 4. Regression: timed practice throttles checkpoints to 15s (<= 4 writes / 60 ticks) + pagehide/visibilitychange flush
  {
    const h = createHarness({
      page: 'practice-session',
      initialLocal: {
        netPsychProgress: '{}',
        netPsychActivePracticeSession: JSON.stringify({
          version: 1,
          updatedAt: Date.now(),
          setup: {
            size: '10',
            type: 'pyq',
            mode: 'timed',
            focus: 'adaptive',
            units: [{ scope: 'all', value: 'all', unit: '' }],
            scopeLabel: 'All Units · PYQs · Timed'
          },
          questionIds: mappedQuestions.map(q => String(q.id)),
          current: 2,
          answers: { 0: { chosen: 0, correct: true }, 1: { chosen: 1, correct: false } },
          recordedIndices: [0, 1],
          skipped: [3],
          remainingSeconds: 600,
          totalSeconds: 1080,
          reachedEnd: false
        })
      },
      signedIn: false
    });

    // Provide minimal DOM stubs for practice() initialization on practice-session
    h.api.setPracticeQuestions(mappedQuestions);
    // Patch practice() to work with lightweight querySelector stubs
    const practiceSetEl = createElement('div');
    const practiceAppEl = createElement('div');
    const practiceConfigEl = createElement('section');
    const unitTriggerEl = createElement('button');
    const unitListEl = createElement('div');
    const startSetEl = createElement('button');
    const timerEl = createElement('span');
    const cardEl = createElement('div');
    cardEl.dataset.answer = '0';
    const optBtn = createElement('button');
    optBtn.dataset.a = '1';
    cardEl.querySelectorAll = sel => sel === '.mcq-option' ? [optBtn] : [];
    const prevBtn = createElement('button');
    const skipBtn = createElement('button');
    const nextBtn = createElement('button');

    const bySelector = {
      '#practiceApp': practiceAppEl,
      '#practiceSet': practiceSetEl,
      '.practice-config': practiceConfigEl,
      '#practiceUnitTrigger': unitTriggerEl,
      '#practiceUnitList': unitListEl,
      '#practiceUnitSummary': createElement('span'),
      '#startSet': startSetEl,
      '#practiceTimer': timerEl,
      '#practiceSet .mcq': cardEl,
      '#prevQuestion': prevBtn,
      '#skipQuestion': skipBtn,
      '#nextQuestion': nextBtn
    };
    h.documentMock.querySelector = sel => bySelector[sel] || null;
    h.documentMock.querySelectorAll = () => [];

    h.api.practice();

    // Initial session restore writes 1 checkpoint
    const initialCheckpointWrites = h.writes.filter(w => w.key === 'netPsychActivePracticeSession');
    assert.equal(initialCheckpointWrites.length, 1, 'Restoring session should write initial checkpoint once.');
    assert.equal(h.intervals.size, 1, 'Timed session should start 1 interval timer.');

    // Run 60 ticks (60 seconds) without user interaction
    h.resetCounters();
    h.tickIntervals(60);
    const periodicWrites = h.writes.filter(w => w.key === 'netPsychActivePracticeSession');
    assert.ok(periodicWrites.length <= 4, `60 timed ticks must perform at most 4 periodic checkpoint writes, got ${periodicWrites.length}.`);
    assert.equal(periodicWrites.length, 4, `At 15-second interval, 60 ticks should perform 4 periodic writes, got ${periodicWrites.length}.`);
    const cpAfter60 = JSON.parse(h.localStorage.getItem('netPsychActivePracticeSession'));
    assert.equal(cpAfter60.remainingSeconds, 540, 'Remaining time after 60 ticks should be 540s.');
    assert.equal(cpAfter60.current, 2, 'Restored current index should be preserved.');
    assert.deepEqual(cpAfter60.skipped, [3], 'Restored skipped indices should be preserved.');

    // Advance 5 ticks (no periodic write), then fire pagehide -> immediate write with remainingSeconds = 535
    h.resetCounters();
    h.tickIntervals(5);
    assert.equal(h.writes.filter(w => w.key === 'netPsychActivePracticeSession').length, 0, '5 ticks should not trigger a periodic write.');
    h.windowMock.dispatchEvent({ type: 'pagehide' });
    assert.equal(h.writes.filter(w => w.key === 'netPsychActivePracticeSession').length, 1, 'pagehide must flush checkpoint synchronously.');
    assert.equal(JSON.parse(h.localStorage.getItem('netPsychActivePracticeSession')).remainingSeconds, 535);

    // Advance 5 ticks, fire visibilitychange while visible -> no write; then hidden -> immediate write
    h.resetCounters();
    h.tickIntervals(5);
    h.documentMock.visibilityState = 'visible';
    h.documentMock.dispatchEvent({ type: 'visibilitychange' });
    assert.equal(h.writes.filter(w => w.key === 'netPsychActivePracticeSession').length, 0, 'visible visibilitychange must not write checkpoint.');
    h.documentMock.visibilityState = 'hidden';
    h.documentMock.dispatchEvent({ type: 'visibilitychange' });
    assert.equal(h.writes.filter(w => w.key === 'netPsychActivePracticeSession').length, 1, 'hidden visibilitychange must flush checkpoint synchronously.');
    assert.equal(JSON.parse(h.localStorage.getItem('netPsychActivePracticeSession')).remainingSeconds, 530);

    // Answer event writes both progress (once) and checkpoint (once) immediately
    h.resetCounters();
    optBtn.onclick();
    assert.equal(h.writes.filter(w => w.key === 'netPsychProgress').length, 1, 'Answering in practice must write netPsychProgress once.');
    assert.equal(h.writes.filter(w => w.key === 'netPsychActivePracticeSession').length, 1, 'Answering in practice must write checkpoint immediately.');

    // Skip / navigation event writes checkpoint immediately
    h.resetCounters();
    nextBtn.onclick();
    assert.equal(h.writes.filter(w => w.key === 'netPsychActivePracticeSession').length, 1, 'Navigation must write checkpoint immediately.');
    assert.equal(JSON.parse(h.localStorage.getItem('netPsychActivePracticeSession')).current, 3);

    // Exhaust remaining time to verify cleanup of timer & pagehide/visibilitychange listeners
    h.resetCounters();
    h.tickIntervals(530);
    assert.equal(h.intervals.size, 0, 'Timer must stop when time is up.');
    assert.equal(h.localStorage.getItem('netPsychActivePracticeSession'), null, 'Checkpoint must be cleared on completion.');
    assert.equal(h.analyticsEvents.filter(e => e.name === 'practice_complete').length, 1, 'practice_complete analytics event must fire.');
    h.resetCounters();
    h.windowMock.dispatchEvent({ type: 'pagehide' });
    h.documentMock.dispatchEvent({ type: 'visibilitychange' });
    assert.equal(h.writes.filter(w => w.key === 'netPsychActivePracticeSession').length, 0, 'Cleaned-up listeners must not write checkpoint after session ends.');

    console.log('PASS [timed-checkpoint]: 60 ticks -> 4 periodic writes; pagehide, hidden visibilitychange, answer, navigation flush immediately; cleanup verified.');
  }

  // 5. Regression: cross-tab storage & netpsy-state-synced invalidate STATE_CACHE
  {
    const h = createHarness({
      page: 'progress',
      initialLocal: { netPsychProgress: JSON.stringify({ '1-1-1': { status: 'LEARNING' } }) },
      signedIn: false
    });
    assert.equal(h.api.getP('1-1-1').status, 'LEARNING');
    h.localStorage._map.set('netPsychProgress', JSON.stringify({ '1-1-1': { status: 'MASTERED' } }));
    h.windowMock.dispatchEvent({ type: 'storage', key: 'netPsychProgress' });
    assert.equal(h.api.getP('1-1-1').status, 'MASTERED', 'storage event must invalidate STATE_CACHE.');

    h.localStorage._map.set('netPsychProgress', JSON.stringify({ '1-1-1': { status: 'RETENTION' } }));
    h.windowMock.dispatchEvent({ type: 'netpsy-state-synced' });
    assert.equal(h.api.getP('1-1-1').status, 'RETENTION', 'netpsy-state-synced event must invalidate STATE_CACHE.');
    console.log('PASS [cache-invalidation]: storage and netpsy-state-synced events invalidate STATE_CACHE.');
  }

  console.log('\nAll practice persistence & checkpoint throttling tests passed.');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
