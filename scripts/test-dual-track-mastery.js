'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const authSource = fs.readFileSync(path.join(root, 'app/supabase-auth.js'), 'utf8');
const syllabusData = JSON.parse(fs.readFileSync(path.join(root, 'data/syllabus-index.json'), 'utf8'));
const microtopicsData = JSON.parse(fs.readFileSync(path.join(root, 'content/microtopics/micro_topics.json'), 'utf8'));
const questionsData = JSON.parse(fs.readFileSync(path.join(root, 'content/questions/questions.json'), 'utf8'));
const practiceMcqsData = JSON.parse(fs.readFileSync(path.join(root, 'content/practice/practice_mcqs.json'), 'utf8'));

function createStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); }
  };
}

function createElement() {
  return {
    innerHTML: '',
    textContent: '',
    hidden: false,
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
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

async function createRuntimeEnv({ page = 'practice', initialProgress = {} } = {}) {
  const localStorage = createStorage({ netPsychProgress: JSON.stringify(initialProgress) });
  const sessionStorage = createStorage({});
  const elements = new Map();
  const getEl = sel => {
    if (!elements.has(sel)) elements.set(sel, createElement());
    return elements.get(sel);
  };

  const fetchMock = async url => {
    const clean = String(url).replace(/^\.\//, '').split('?')[0];
    if (clean === 'data/syllabus-index.json') return { ok: true, status: 200, json: async () => structuredClone(syllabusData) };
    if (clean === 'content/microtopics/micro_topics.json') return { ok: true, status: 200, json: async () => structuredClone(microtopicsData) };
    if (clean === 'content/questions/questions.json') return { ok: true, status: 200, json: async () => structuredClone(questionsData) };
    if (clean === 'content/practice/practice_mcqs.json') return { ok: true, status: 200, json: async () => structuredClone(practiceMcqsData) };
    if (clean === 'content/questions/questions-index.json') return { ok: false, status: 404, json: async () => ({}) };
    if (clean === 'exam_schedule.json') return { ok: true, status: 200, json: async () => ({}) };
    return { ok: false, status: 404, json: async () => ({}) };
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
    document: {
      readyState: 'complete',
      title: '',
      baseURI: 'https://example.test/' + page + '.html',
      body: { dataset: { page }, classList: { add() {}, remove() {}, contains() { return false; } } },
      documentElement: { dataset: {} },
      querySelector(sel) { return (sel === '.menu-toggle' || sel === '#site-navigation') ? null : getEl(sel); },
      querySelectorAll() { return []; },
      addEventListener() {},
      createElement
    },
    window: {
      NETPSY_DATA_VERSION: 'test',
      innerWidth: 1280,
      addEventListener() {},
      requestIdleCallback: null
    },
    location: { search: '', href: 'https://example.test/' + page + '.html', reload() {} },
    navigator: { onLine: false }
  };
  context.globalThis = context;
  context.window.window = context.window;

  const hook = ';globalThis.__API__={loadMergedQuestions,buildQuestionCoverageIndex,hasMappedQuestions,ensureQuestionCoverageIndex,isMasteredProgress,scheduleRevision,recordPracticeAttempt,getP,setP,state,save,syllabusItems,progressSummary,computeExamPace,unitAnalytics,getPracticeQuestions:()=>PRACTICE_QUESTIONS,getCoverageIndex:()=>QUESTION_COVERAGE_INDEX};})();';
  const closingIndex = runtimeSource.lastIndexOf('})();');
  assert.ok(closingIndex > 0, 'Expected IIFE closing in app/runtime.js');
  vm.runInNewContext(runtimeSource.slice(0, closingIndex) + hook, context, { filename: 'app/runtime.js' });

  for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r));
  return { api: context.__API__, localStorage };
}

function createAuthApi() {
  class MockStorage {
    constructor() { this._m = new Map(); }
    getItem(k) { return this._m.has(String(k)) ? this._m.get(String(k)) : null; }
    setItem(k, v) { this._m.set(String(k), String(v)); }
    removeItem(k) { this._m.delete(String(k)); }
    clear() { this._m.clear(); }
  }
  const windowObj = {
    NETPSY_SUPABASE_CONFIG: { publishableKey: '' },
    location: { href: 'https://example.test/progress.html' },
    addEventListener() {},
    dispatchEvent() { return true; }
  };
  const ctx = vm.createContext({
    window: windowObj,
    Storage: MockStorage,
    localStorage: new MockStorage(),
    sessionStorage: new MockStorage(),
    CustomEvent: class { constructor(t, init = {}) { this.type = t; this.detail = init.detail; } },
    URL,
    AbortController,
    setTimeout: () => 0,
    clearTimeout() {},
    console
  });
  vm.runInContext(authSource, ctx, { filename: 'app/supabase-auth.js' });
  return windowObj.NETPSY_AUTH;
}

async function run() {
  // 1. Merged question loading & runtime coverage index (316 assessed, 231 unassessed, 547 total)
  const env = await createRuntimeEnv({ page: 'practice' });
  const api = env.api;
  const merged = await api.loadMergedQuestions();
  const coverage = api.getCoverageIndex();
  const allKeys = api.syllabusItems().map(x => x.k);
  assert.equal(allKeys.length, 547, 'Expected 547 canonical syllabus micro-topics');

  const coveredKeys = allKeys.filter(k => coverage[k] === true);
  const uncoveredKeys = allKeys.filter(k => coverage[k] === false);
  assert.equal(coveredKeys.length, 316, 'Merged question bank must cover 316 micro-topics (301 + 15 Unit 9 MCQs)');
  assert.equal(uncoveredKeys.length, 231, 'Remaining 231 micro-topics must be marked unassessed');
  assert.equal(api.hasMappedQuestions('9-1-2'), true, 'Unit 9 practice_mcqs.json micro-topic 9-1-2 must be covered');
  assert.ok(merged.some(q => q.microtopic_id === '9-1-2' && q.questionCategory === 'mcq'), 'practice_mcqs.json item must be loaded into PRACTICE_QUESTIONS');
  assert.ok(api.getPracticeQuestions().some(q => q.microtopic_id === '9-1-2'), 'practice page PRACTICE_QUESTIONS must include Unit 9 MCQs');

  // Verify quarantined questions are excluded from coverage
  const unassessedKey = uncoveredKeys[0];
  const [uqU, uqT, uqM] = unassessedKey.split('-').map(Number);
  api.buildQuestionCoverageIndex([
    ...merged,
    { id: 'quarantined-test', unit: uqU, topic: uqT, micro: uqM, quarantined: true }
  ]);
  assert.equal(api.hasMappedQuestions(unassessedKey), false, 'Quarantined questions must not mark a micro-topic as covered');
  api.buildQuestionCoverageIndex(merged);

  // 2. Unassessed micro-topic transitions to MASTERED (recall_verified) after learned + recall + 2 calibrated good/easy revisions
  const baseTs = '2026-06-01T10:00:00.000Z';
  api.setP(unassessedKey, {
    status: 'RETENTION',
    started: true,
    learnedAt: baseTs,
    recallCompletedAt: baseTs,
    revisionCount: 0
  });
  // First revision (good, medium confidence -> calibrated) -> still RETENTION (count 1)
  api.scheduleRevision(unassessedKey, 'good', 'medium');
  let rec = api.getP(unassessedKey);
  assert.equal(rec.status, 'RETENTION', '1st calibrated revision must keep unassessed concept in RETENTION');
  assert.equal(rec.revisionCount, 1);

  // Overconfident high+hard attempt should block mastery and stay RETENTION
  api.scheduleRevision(unassessedKey, 'hard', 'high');
  rec = api.getP(unassessedKey);
  assert.equal(rec.status, 'RETENTION', 'Overconfident revision must not promote to MASTERED');
  assert.equal(rec.calibrationFlag, 'overconfident');

  // Low confidence + good (underconfident) should stay RETENTION
  api.scheduleRevision(unassessedKey, 'good', 'low');
  rec = api.getP(unassessedKey);
  assert.equal(rec.status, 'RETENTION', 'Underconfident revision must not promote to MASTERED');
  assert.equal(rec.calibrationFlag, 'underconfident');

  // Calibrated good revision with revisionCount >= 2 -> MASTERED with recall_verified
  api.scheduleRevision(unassessedKey, 'good', 'high');
  rec = api.getP(unassessedKey);
  assert.equal(rec.status, 'MASTERED', 'Unassessed concept must promote to MASTERED on calibrated good/easy revision with revisionCount >= 2');
  assert.equal(rec.masteryBasis, 'recall_verified', 'Unassessed mastered concept must record masteryBasis: recall_verified');
  assert.equal(rec.next, null, 'Mastered concept must clear next');
  assert.equal(rec.nextInterval, null, 'Mastered concept must clear nextInterval');
  assert.ok(rec.statusChangedAt, 'Mastered transition must record statusChangedAt');

  // 3. Assessed micro-topic stays in RETENTION after 2 calibrated revisions without a correct MCQ
  const assessedKey = coveredKeys[0];
  const mappedQuestion = merged.find(q => !q.quarantined && `${q.unit}-${q.topic}-${q.micro}` === assessedKey);
  assert.ok(mappedQuestion, 'Expected a mapped question for ' + assessedKey);
  api.setP(assessedKey, {
    status: 'RETENTION',
    started: true,
    learnedAt: baseTs,
    recallCompletedAt: baseTs,
    revisionCount: 1,
    calibrationFlag: 'calibrated'
  });
  api.scheduleRevision(assessedKey, 'easy', 'high');
  let assessedRec = api.getP(assessedKey);
  assert.equal(assessedRec.status, 'RETENTION', 'Assessed concept must remain in RETENTION without a correct mapped MCQ');
  assert.equal(assessedRec.revisionCount, 2);

  // 4. Correct practice attempt immediately promotes eligible assessed concept to MASTERED (mcq_verified)
  // First verify overconfident calibration blocks promotion via practice
  api.setP(assessedKey, { calibrationFlag: 'overconfident' });
  api.recordPracticeAttempt(mappedQuestion, true, 'practice', '2026-06-02T10:00:00.000Z');
  assert.equal(api.getP(assessedKey).status, 'RETENTION', 'Overconfident calibration must prevent practice promotion');

  // Now set calibrated and answer correctly in daily practice -> immediate promotion!
  api.setP(assessedKey, { calibrationFlag: 'calibrated' });
  api.recordPracticeAttempt(mappedQuestion, true, 'daily', '2026-06-02T11:00:00.000Z');
  assessedRec = api.getP(assessedKey);
  assert.equal(assessedRec.status, 'MASTERED', 'Correct practice attempt must immediately promote eligible concept to MASTERED');
  assert.equal(assessedRec.masteryBasis, 'mcq_verified', 'MCQ-promoted concept must record masteryBasis: mcq_verified');
  assert.equal(assessedRec.next, null, 'MCQ-promoted concept must clear next');
  assert.equal(assessedRec.nextInterval, null, 'MCQ-promoted concept must clear nextInterval');
  assert.equal(assessedRec.statusChangedAt, '2026-06-02T11:00:00.000Z');

  // 5. Incorrect practice attempt on MASTERED concept demotes to RETENTION and schedules next ~24h later
  const beforeMissMs = Date.now();
  const demotionAt = '2026-06-05T15:30:00.000Z';
  api.recordPracticeAttempt(mappedQuestion, false, 'practice', demotionAt);
  assessedRec = api.getP(assessedKey);
  assert.equal(assessedRec.status, 'RETENTION', 'Incorrect answer on MASTERED concept must demote to RETENTION');
  assert.equal(assessedRec.statusChangedAt, demotionAt, 'Demotion must record statusChangedAt');
  assert.equal(assessedRec.nextInterval, 1, 'Demotion must schedule initial 1-day interval');
  const scheduledMs = Date.parse(assessedRec.next);
  assert.ok(Number.isFinite(scheduledMs), 'Demotion must schedule a valid next ISO timestamp');
  assert.ok(Math.abs((scheduledMs - beforeMissMs) - 86400000) < 5000, 'Demotion must schedule next ~24 hours later');

  // 6. Cloud sync mergeMicrotopicRecord preserves newer RETENTION remediation over stale MASTERED
  const auth = createAuthApi();
  const staleRemoteMastered = {
    status: 'MASTERED',
    masteryBasis: 'mcq_verified',
    statusChangedAt: '2026-06-02T11:00:00.000Z',
    started: true,
    learnedAt: baseTs,
    recallCompletedAt: baseTs,
    revisionCount: 3,
    lastRevision: '2026-06-02T11:00:00.000Z',
    last: '2026-06-02T11:00:00.000Z',
    next: null,
    nextInterval: null
  };
  const newerLocalDemotion = {
    status: 'RETENTION',
    statusChangedAt: '2026-06-05T15:30:00.000Z',
    started: true,
    learnedAt: baseTs,
    recallCompletedAt: baseTs,
    revisionCount: 2,
    lastRevision: '2026-06-01T12:00:00.000Z',
    last: '2026-06-05T15:30:00.000Z',
    next: '2026-06-06T15:30:00.000Z',
    nextInterval: 1
  };
  const mergedForward = auth.mergeProgressState({ [assessedKey]: staleRemoteMastered }, { [assessedKey]: newerLocalDemotion })[assessedKey];
  const mergedReverse = auth.mergeProgressState({ [assessedKey]: newerLocalDemotion }, { [assessedKey]: staleRemoteMastered })[assessedKey];
  assert.equal(mergedForward.status, 'RETENTION', 'Newer local RETENTION remediation must override stale remote MASTERED');
  assert.equal(mergedForward.next, '2026-06-06T15:30:00.000Z', 'Remediation next timestamp must be preserved after sync');
  assert.equal(mergedForward.nextInterval, 1, 'Remediation nextInterval must be preserved after sync');
  assert.equal(mergedForward.statusChangedAt, '2026-06-05T15:30:00.000Z');
  assert.equal(mergedReverse.status, 'RETENTION', 'Merge must be symmetric when remote holds the newer demotion');
  assert.equal(mergedReverse.next, '2026-06-06T15:30:00.000Z');
  assert.equal(mergedReverse.nextInterval, 1);

  // Idempotency check
  const mergedIdem1 = auth.mergeProgressState({ [assessedKey]: mergedForward }, { [assessedKey]: staleRemoteMastered })[assessedKey];
  const mergedIdem2 = auth.mergeProgressState({ [assessedKey]: mergedForward }, { [assessedKey]: newerLocalDemotion })[assessedKey];
  assert.deepEqual(mergedIdem1, mergedForward, 'Merging result with stale remote must be idempotent');
  assert.deepEqual(mergedIdem2, mergedForward, 'Merging result with local demotion must be idempotent');

  // Newer re-mastery overrides older demotion
  const newerRemastered = {
    ...staleRemoteMastered,
    statusChangedAt: '2026-06-08T09:00:00.000Z',
    last: '2026-06-08T09:00:00.000Z',
    lastRevision: '2026-06-08T09:00:00.000Z'
  };
  const remasteredMerged = auth.mergeProgressState({ [assessedKey]: newerRemastered }, { [assessedKey]: newerLocalDemotion })[assessedKey];
  assert.equal(remasteredMerged.status, 'MASTERED', 'Newer MASTERED must override older RETENTION demotion');
  assert.equal(remasteredMerged.next, null);
  assert.equal(remasteredMerged.nextInterval, null);

  // Stale RETENTION without statusChangedAt (never demoted) must NOT override MASTERED
  const staleRetentionNoTimestamp = {
    status: 'RETENTION',
    started: true,
    revisionCount: 1,
    last: '2026-06-10T00:00:00.000Z',
    next: '2026-06-11T00:00:00.000Z',
    nextInterval: 1
  };
  const keepMastered = auth.mergeProgressState({ [assessedKey]: staleRemoteMastered }, { [assessedKey]: staleRetentionNoTimestamp })[assessedKey];
  assert.equal(keepMastered.status, 'MASTERED', 'Non-demotion RETENTION without statusChangedAt must not overwrite MASTERED');

  // 7. 100% reachable mastery across all 547 micro-topics in computeExamPace & unitAnalytics
  const fullEnv = await createRuntimeEnv({ page: 'practice' });
  const fullApi = fullEnv.api;
  const fullMerged = await fullApi.loadMergedQuestions();
  const qByKey = new Map();
  for (const q of fullMerged) {
    if (q.quarantined || q.unit == null || q.topic == null || q.micro == null) continue;
    const k = `${q.unit}-${q.topic}-${q.micro}`;
    if (!qByKey.has(k)) qByKey.set(k, q);
  }
  for (const item of fullApi.syllabusItems()) {
    fullApi.setP(item.k, {
      status: 'RETENTION',
      started: true,
      learnedAt: baseTs,
      recallCompletedAt: baseTs,
      revisionCount: 1,
      calibrationFlag: 'calibrated'
    });
    fullApi.scheduleRevision(item.k, 'good', 'medium');
    if (fullApi.hasMappedQuestions(item.k)) {
      const q = qByKey.get(item.k);
      assert.ok(q, 'Expected mapped question for covered key ' + item.k);
      fullApi.recordPracticeAttempt(q, true, 'practice', '2026-06-03T00:00:00.000Z');
    }
  }
  const summary = fullApi.progressSummary();
  assert.equal(summary.total, 547);
  assert.equal(summary.mastered, 547, 'All 547 micro-topics must be reachable to MASTERED');
  assert.equal(summary.mcqVerifiedMastered, 316, 'All 316 assessed micro-topics must have masteryBasis: mcq_verified');
  assert.equal(summary.recallVerifiedMastered, 231, 'All 231 unassessed micro-topics must have masteryBasis: recall_verified');

  const pace = fullApi.computeExamPace({ daysLeft: 90 }, summary, { dailyTarget: 3 });
  assert.equal(pace.unmastered, 0, 'computeExamPace must reach 0 unmastered');
  assert.equal(pace.requiredPerDay, 0, 'computeExamPace must reach 0 requiredPerDay');
  assert.equal(pace.statusLabel, 'All mastered');

  const analytics = fullApi.unitAnalytics();
  assert.equal(analytics.length, 10);
  for (const u of analytics) {
    assert.equal(u.masteryPct, 100, `Unit ${u.id} must reach 100% masteryPct`);
    assert.equal(u.unmastered, 0, `Unit ${u.id} must reach 0 unmastered`);
    assert.equal(u.priorityScore, -1, `Unit ${u.id} must have priorityScore -1 when fully mastered`);
  }

  // 8. Daily practice also loads merged questions (including Unit 9 practice_mcqs.json)
  const dpEnv = await createRuntimeEnv({ page: 'daily-practice' });
  const dpCoverage = dpEnv.api.getCoverageIndex();
  assert.equal(dpCoverage['9-1-2'], true, 'daily-practice must build coverage index from merged questions including Unit 9 MCQs');

  console.log('Dual-track mastery, coverage index (316 MCQ + 231 recall = 547), closed-loop practice transitions, and sync remediation tests passed.');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
