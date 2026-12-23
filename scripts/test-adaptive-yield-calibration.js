'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const syllabusData = JSON.parse(fs.readFileSync(path.join(root, 'data/syllabus-index.json'), 'utf8'));
const microtopicsData = JSON.parse(fs.readFileSync(path.join(root, 'content/microtopics/micro_topics.json'), 'utf8'));
const activeRecallData = JSON.parse(fs.readFileSync(path.join(root, 'content/active-recall/active_recall.json'), 'utf8'));
const revisionGuidanceData = JSON.parse(fs.readFileSync(path.join(root, 'content/revision/revision_guidance.json'), 'utf8'));
const quickCardsData = JSON.parse(fs.readFileSync(path.join(root, 'content/quick-learn/quick_cards.json'), 'utf8'));
const questionsData = JSON.parse(fs.readFileSync(path.join(root, 'content/questions/questions.json'), 'utf8'));
const homeLearningData = JSON.parse(fs.readFileSync(path.join(root, 'content/home/home-learning.json'), 'utf8'));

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
  const listeners = new Map();
  return {
    innerHTML: '',
    textContent: '',
    value: '',
    hidden: false,
    disabled: false,
    readOnly: false,
    dataset: {},
    attributes: {},
    classList: {
      classes: new Set(),
      add(c) { this.classes.add(c); },
      remove(c) { this.classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (this.classes.has(c)) this.classes.delete(c); else this.classes.add(c);
        } else if (force) this.classes.add(c); else this.classes.delete(c);
      },
      contains(c) { return this.classes.has(c); }
    },
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return this.attributes[k] ?? null; },
    removeAttribute(k) { delete this.attributes[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      for (const fn of (listeners.get('click') || [])) fn({ preventDefault() {}, currentTarget: this, target: this });
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    scrollIntoView() {}
  };
}

async function createRuntimeSandbox({ page = 'learner', search = '', storageInit = {} } = {}) {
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
    else if (clean === 'content/microtopics/micro_topics.json') payload = structuredClone(microtopicsData);
    else if (clean === 'content/active-recall/active_recall.json') payload = structuredClone(activeRecallData);
    else if (clean === 'content/revision/revision_guidance.json') payload = structuredClone(revisionGuidanceData);
    else if (clean === 'content/quick-learn/quick_cards.json') payload = structuredClone(quickCardsData);
    else if (clean === 'content/questions/questions.json') payload = structuredClone(questionsData);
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
    removeEventListener() {},
    requestIdleCallback: null
  };

  const context = {
    console, Date, Math, Map, Set, WeakMap, Object, Array, String, Number, Boolean,
    RegExp, JSON, Error, Promise, Intl, URL, URLSearchParams, encodeURIComponent, decodeURIComponent,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: fetchMock,
    localStorage,
    sessionStorage,
    document: documentMock,
    window: windowMock,
    location: { search, href: 'https://example.test/' + page + '.html' + search, reload() {} },
    navigator: { onLine: false }
  };
  context.globalThis = context;
  windowMock.window = windowMock;

  const hook = ';globalThis.__TEST__={unitAnalytics,topRecommendedAction,buildAdaptiveDailyQueue,selectAdaptiveDailyPracticeIds,collectPracticeSignals,selectWeightedQuestions,quickLearnItem,revision,activeRecall,scheduleRevision,getP,setP,state,save,loadPool,CONTENT_POOLS,normalizeQuestionPool,compareByYield,yieldBand,yieldCount};})();';
  const closingIndex = runtimeSource.lastIndexOf('})();');
  assert.ok(closingIndex > 0, 'Expected IIFE closing in app/runtime.js');
  const instrumentedSource = runtimeSource.slice(0, closingIndex) + hook;

  vm.runInNewContext(instrumentedSource, context, { filename: 'app/runtime.js' });
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));

  return { exports: context.__TEST__, localStorage, elements };
}

async function run() {
  // 0. Dead helper selectDaily3Session must be removed.
  assert.doesNotMatch(runtimeSource, /function\s+selectDaily3Session\s*\(/, 'Unused selectDaily3Session() helper must be removed.');

  // 1. Cold-start unit ranking: Band A Units 2, 5, 1 ahead of Band C Unit 9 and Band D Unit 10.
  const coldEnv = await createRuntimeSandbox({ page: 'learner' });
  const cold = coldEnv.exports;
  const coldAnalytics = cold.unitAnalytics();
  const rankedCold = coldAnalytics.slice().sort((a, b) => b.priorityScore - a.priorityScore || a.id - b.id);
  const rankOf = id => rankedCold.findIndex(u => Number(u.id) === id);

  assert.equal(rankedCold[0].id, 2, 'Band A Unit 2 (401 PYQs) must rank #1 on cold start');
  assert.equal(rankedCold[1].id, 5, 'Band A Unit 5 (227 PYQs) must rank #2 on cold start');
  assert.equal(rankedCold[2].id, 1, 'Band A Unit 1 (172 PYQs) must rank #3 on cold start');
  assert.ok(rankOf(2) < rankOf(9) && rankOf(5) < rankOf(9) && rankOf(1) < rankOf(9), 'Band A units must outrank Band C Unit 9');
  assert.ok(rankOf(2) < rankOf(10) && rankOf(5) < rankOf(10) && rankOf(1) < rankOf(10), 'Band A units must outrank Band D Unit 10');
  assert.ok(rankOf(4) < rankOf(9) && rankOf(4) < rankOf(10), 'Band B Unit 4 (136 PYQs) must outrank Unit 9 and Unit 10');
  assert.match(rankedCold[0].reason, /Band A exam yield \(401 PYQs\)/, 'Cold-start reason must reflect exam yield instead of syllabus size');
  assert.equal(cold.yieldBand(rankedCold[0].recommendedItem.m), 'A', 'Unit 2 recommendedItem must be a Band A micro-topic');

  // Verify daily queue respects yield and maxPerUnit diversity cap on cold start.
  const coldQueue = cold.buildAdaptiveDailyQueue(3, true);
  assert.equal(coldQueue.length, 3, 'Daily queue must return 3 items for target=3');
  const coldQueueUnits = new Set(coldQueue.map(x => Number(x.u.id)));
  assert.ok(coldQueueUnits.size >= 2, 'Daily queue must respect maxPerUnit diversity cap across units');
  assert.ok(coldQueue.every(x => cold.yieldBand(x.m) === 'A'), 'Cold-start daily queue items should come from Band A micro-topics');

  // 2. Overconfident micro-topic boosts unitAnalytics, buildAdaptiveDailyQueue, selectWeightedQuestions,
  //    selectAdaptiveDailyPracticeIds, and quickLearnItem.
  const targetKey = '10-1-1'; // Band D Unit 10 item
  const u10Before = coldAnalytics.find(u => Number(u.id) === 10).priorityScore;
  const overconfEnv = await createRuntimeSandbox({
    page: 'learner',
    storageInit: {
      netPsychProgress: JSON.stringify({
        [targetKey]: {
          status: 'RETENTION',
          calibrationFlag: 'overconfident',
          lastConfidence: 'high',
          lastRating: 'again',
          rating: 'again',
          next: new Date(Date.now() + 2 * 86400000).toISOString(),
          learnedAt: new Date().toISOString(),
          recallCompletedAt: new Date().toISOString()
        }
      })
    }
  });
  const oc = overconfEnv.exports;
  const ocAnalytics = oc.unitAnalytics();
  const u10After = ocAnalytics.find(u => Number(u.id) === 10);
  assert.ok(u10After.priorityScore > u10Before, `Overconfident item must increase Unit 10 score (${u10After.priorityScore} > ${u10Before})`);
  assert.equal(u10After.overconfident, 1, 'Unit 10 analytics must report overconfident count');
  assert.equal(u10After.recommendedItem.k, targetKey, 'Overconfident item must be chosen as Unit 10 recommendedItem');
  assert.match(u10After.reason, /1 blind spot/, 'Unit reason must report blind spot count');

  const ocQueue = oc.buildAdaptiveDailyQueue(3, true);
  assert.ok(ocQueue.some(x => x.k === targetKey), 'Overconfident item must be promoted into buildAdaptiveDailyQueue()');

  // Verify collectPracticeSignals and selectWeightedQuestions
  const signals = oc.collectPracticeSignals();
  assert.ok(signals.overconfidentKeys.has(targetKey), 'collectPracticeSignals() must collect overconfidentKeys');
  const syntheticQuestions = [
    { id: 'q-oc', unit: 10, topic: 1, micro: 1, question: 'Overconfident Q' },
    { id: 'q-other-1', unit: 2, topic: 1, micro: 1, question: 'Other Q 1' },
    { id: 'q-other-2', unit: 2, topic: 1, micro: 2, question: 'Other Q 2' },
    { id: 'q-other-3', unit: 5, topic: 1, micro: 1, question: 'Other Q 3' }
  ];
  const selectedWeighted = oc.selectWeightedQuestions(syntheticQuestions, { limit: 1, focus: 'adaptive', seed: 42 });
  assert.equal(selectedWeighted[0].id, 'q-oc', 'selectWeightedQuestions() must place overconfident concept questions in the priority tier');

  // Verify selectAdaptiveDailyPracticeIds gives higher selection probability to overconfident items
  const poolForDaily = Array.from({ length: 30 }, (_, i) => ({
    id: 'q-' + i,
    unit: i === 0 ? 10 : 2,
    topic: 1,
    micro: i === 0 ? 1 : (i % 5) + 1
  }));
  let ocPickedCount = 0;
  let baselinePickedCount = 0;
  for (let s = 1; s <= 100; s++) {
    const seed = (s * 2654435761) >>> 0;
    if (oc.selectAdaptiveDailyPracticeIds(poolForDaily, '2026-12-23', seed).includes('q-0')) ocPickedCount++;
    if (cold.selectAdaptiveDailyPracticeIds(poolForDaily, '2026-12-23', seed).includes('q-0')) baselinePickedCount++;
  }
  assert.ok(ocPickedCount > baselinePickedCount, `Overconfident item must be selected more often in selectAdaptiveDailyPracticeIds (${ocPickedCount} > ${baselinePickedCount})`);

  // Verify quickLearnItem prioritizes overconfident card
  await oc.loadPool('quickLearn');
  const qlCardForTarget = Object.values(oc.CONTENT_POOLS.quickLearn || {}).find(c => c && `${c.unit}-${c.topic}-${c.micro}` === targetKey);
  if (qlCardForTarget) {
    const pickedQuick = oc.quickLearnItem();
    assert.equal(`${pickedQuick.unit}-${pickedQuick.topic}-${pickedQuick.micro}`, targetKey, 'quickLearnItem() must prioritize overconfident card');
  }

  // 3. Revision empty state links to topRecommendedAction(), and scheduled underconfident items show FRAGILE RECALL badge.
  const revEmptyEnv = await createRuntimeSandbox({ page: 'revision' });
  const revEmptyHtml = revEmptyEnv.elements.get('#revisionApp').innerHTML;
  const expectedTopHref = revEmptyEnv.exports.topRecommendedAction().itemHref;
  const escapedTopHref = expectedTopHref.replace(/&/g, '&amp;');
  assert.ok(!revEmptyHtml.includes('href="unit.html?id=1"'), 'Revision empty state must not hardcode unit.html?id=1');
  assert.ok(revEmptyHtml.includes(`href="${escapedTopHref}"`), `Revision empty state CTA must link to topRecommendedAction() (${expectedTopHref})`);

  const pastIso = new Date(Date.now() - 86400000).toISOString();
  const futureIso = new Date(Date.now() + 2 * 86400000).toISOString();
  const revBadgesEnv = await createRuntimeSandbox({
    page: 'revision',
    storageInit: {
      netPsychProgress: JSON.stringify({
        '2-2-7': { status: 'RETENTION', next: pastIso, rating: 'again', calibrationFlag: 'overconfident' },
        '2-1-1': { status: 'RETENTION', next: pastIso, rating: 'good', calibrationFlag: 'underconfident' },
        '1-1-1': { status: 'RETENTION', next: futureIso, rating: 'easy', calibrationFlag: 'underconfident' }
      })
    }
  });
  const revBadgesHtml = revBadgesEnv.elements.get('#revisionApp').innerHTML;
  assert.match(revBadgesHtml, /calibration-badge overconfident">BLIND SPOT<\/span>/, 'Revision page must render BLIND SPOT badge for overconfident items');
  assert.match(revBadgesHtml, /calibration-badge underconfident">FRAGILE RECALL<\/span>/, 'Revision page must render FRAGILE RECALL badge for underconfident items');
  assert.match(revBadgesHtml, /revision-item-fragile/, 'Revision page must apply revision-item-fragile class to underconfident items');

  // 4. Backward compatibility: legacy draft without sessionConfidences must not throw on load.
  const legacyDraftEnv = await createRuntimeSandbox({
    page: 'active-recall',
    search: '?unit=2&topic=2&micro=7&from=revision',
    storageInit: {
      'netPsychActiveRecallDraft:2-2-7': JSON.stringify({
        version: 1,
        inputs: { 0: 'Legacy answer' },
        revealed: [0],
        checked: [0],
        updatedAt: Date.now()
      })
    }
  });
  const recallHtml = legacyDraftEnv.elements.get('#activeRecallPage').innerHTML;
  const expectedGuidance = revisionGuidanceData['2-2-7'];
  assert.ok(recallHtml.includes(expectedGuidance.rating_instruction), 'activeRecall(from=revision) must render authored rating_instruction in #revisionRating');

  console.log('All adaptive yield, calibration, recall guidance, and revision tests passed!');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
