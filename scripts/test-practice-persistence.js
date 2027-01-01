'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const ROOT = path.resolve(__dirname, '..');
const INDEX_HTML_PATH = path.join(ROOT, 'index.html');

function extractInlineScript(html) {
  const match = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
  assert.ok(match, 'Expected main inline <script> block in index.html');
  return match[1];
}

function extractFunctionSource(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Expected ${marker} in index.html`);
  let braceDepth = 0;
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  let started = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && (inSingle || inDouble)) {
      escaped = true;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (inSingle || inDouble) continue;
    if (ch === '{') {
      braceDepth++;
      started = true;
    } else if (ch === '}') {
      braceDepth--;
      if (started && braceDepth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unterminated function ${name}`);
}

function extractBlock(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Missing start marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, `Missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

function createHarness(inlineScript) {
  const storeWrites = [];
  let syncSchedules = 0;
  let todaySyncCalls = 0;
  let refreshTodayCalls = 0;
  let renderCustomResultsCalls = 0;
  let stopTimerCalls = 0;
  let hashCalls = 0;
  let scheduledTimers = 0;
  let nextTimerId = 1;
  const timers = new Map();
  const docListeners = new Map();
  const winListeners = new Map();

  const storageMap = new Map();
  const localStorage = {
    getItem(k) {
      return storageMap.has(k) ? storageMap.get(k) : null;
    },
    setItem(k, v) {
      const str = String(v);
      storageMap.set(k, str);
      if (k === 'ugcnetpsychology.v1') {
        storeWrites.push(str);
      }
    },
    removeItem(k) {
      storageMap.delete(k);
    },
  };

  const pyqs = [];
  for (let i = 0; i < 120; i++) {
    pyqs.push({
      idx: i,
      answer: i % 4,
      quarantine: false,
      unit: (i % 10) + 1,
    });
  }

  const today = '2026-12-31';
  const todayPlan = {
    date: today,
    pyqIds: [0, 1, 2],
    tasks: [
      { id: 'learn-l1', type: 'learn', lessonId: 'l1', done: false, source: '' },
      { id: 'recall-l1', type: 'recall', lessonId: 'l1', done: false, source: '' },
      { id: 'pyqs', type: 'pyqs', done: false, source: '' },
      { id: 'revision', type: 'revision', done: false, source: '' },
    ],
    doneArchive: {},
  };

  const store = {
    version: 1,
    settings: { dailyMinutes: 60, pyqsPerDay: 10 },
    progress: {
      completed: {},
      scores: {},
      confidence: {},
      revision: {},
      interest: {},
      pyqAttempts: {},
      pyqAttemptAt: {},
      pyqReattempts: {},
      coreDone: {},
      bookmarks: {},
      reading: null,
      recallLog: {},
      revisionDone: {},
      recallSession: null,
      cycle: {},
    },
    days: { [today]: todayPlan },
    meta: { updatedAt: null, settingsUpdatedAt: null },
  };

  // Seed realistic progress payload (~553 lessons + 600 PYQ attempts)
  for (let i = 0; i < 553; i++) {
    store.progress.completed[`lesson-${i}`] = '2026-12-01';
    store.progress.cycle[`lesson-${i}`] = { learn: '2026-12-01', recall: '2026-12-02', rev: 1, practiceRev: 1 };
    store.progress.revision[`lesson-${i}`] = {
      days: 7,
      stage: 1,
      label: 'in 1 week',
      due: '2027-01-07',
      completedCount: 1,
      lastCompleted: '2026-12-30',
    };
  }
  for (let i = 200; i < 800; i++) {
    store.progress.pyqAttempts[i] = i % 4;
    store.progress.pyqAttemptAt[i] = '2026-12-15T10:00:00.000Z';
  }

  const documentObj = {
    hidden: false,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };

  const sandbox = {
    document: documentObj,
    window: {
      localStorage,
      scrollTo() {},
      addEventListener(type, fn) {
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type).push(fn);
      },
    },
    setTimeout(fn, ms) {
      scheduledTimers++;
      const id = nextTimerId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    STORE_KEY: 'ugcnetpsychology.v1',
    CYCLE_INTERVALS: [1, 3, 7],
    PYQS: pyqs,
    store,
    settings: store.settings,
    state: store.progress,
    storageOK: true,
    appReady: true,
    storageWarningShown: false,
    accountApplyingRemote: false,
    customSet: null,
    showToast() {},
    sanitizeMeta(m) {
      return m || { updatedAt: null, settingsUpdatedAt: null };
    },
    accountHash(str) {
      hashCalls++;
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16);
    },
    scheduleAccountSync() {
      syncSchedules++;
    },
    todayKey() {
      return today;
    },
    addDaysKey(k, d) {
      return `${k}+${d}d`;
    },
    pyqFirstWrong(p) {
      return sandbox.state.pyqAttempts[p.idx] != null && sandbox.state.pyqAttempts[p.idx] !== p.answer;
    },
    stopCustomTimer() {
      stopTimerCalls++;
    },
    renderCustomResults() {
      renderCustomResultsCalls++;
    },
    refreshTodayUI() {
      refreshTodayCalls++;
    },
    updateDayCompletion() {},
    ensureTodayPlan() {
      return todayPlan;
    },
    dueItemsToday() {
      return [];
    },
    ensureCycle(l) {
      sandbox.state.cycle[l.id] = sandbox.state.cycle[l.id] || { rev: 0, practiceRev: 0 };
      return sandbox.state.cycle[l.id];
    },
    setTaskDone(plan, type, done, source) {
      const task = plan.tasks.find((t) => t.id === type || t.type === type);
      if (!task || task.done === done) return false;
      task.done = done;
      task.source = source || '';
      plan.doneArchive[task.id] = done;
      sandbox.saveStore();
      return true;
    },
    tickTodayTask(type, lessonId) {
      let changed = false;
      todayPlan.tasks.forEach((t) => {
        if (t.type === type && t.lessonId === lessonId && !t.done) {
          t.done = true;
          t.source = 'auto';
          todayPlan.doneArchive[t.id] = true;
          changed = true;
        }
      });
      if (changed) {
        sandbox.saveStore();
        sandbox.refreshTodayUI();
      }
    },
    syncTodayPYQs() {
      todaySyncCalls++;
      const attempted = todayPlan.pyqIds.filter((i) => sandbox.state.pyqAttempts[i] != null).length;
      if (attempted >= todayPlan.pyqIds.length) {
        if (sandbox.setTaskDone(todayPlan, 'pyqs', true, 'auto')) sandbox.refreshTodayUI();
      } else {
        sandbox.refreshTodayUI();
      }
    },
    Object,
    JSON,
    Date,
    Math,
    Array,
    Error,
  };

  const syncStoreFn = extractFunctionSource(inlineScript, 'syncStoreFromState');
  const batchBlock = extractBlock(
    inlineScript,
    'var _saveTimer=null,_saveDirty=false;',
    '/* ================= State (restored from the device-local store) ================= */'
  );
  const recordCustomFn = extractFunctionSource(inlineScript, 'recordCustomAnswer');
  const submitCustomFn = extractFunctionSource(inlineScript, 'submitCustomSet');
  const markLearnFn = extractFunctionSource(inlineScript, 'markLearnDone');
  const recallFn = extractFunctionSource(inlineScript, 'completeCycleRecall');
  const revisionFn = extractFunctionSource(inlineScript, 'completeCycleRevision');
  const saveWrapperBlock = extractBlock(
    inlineScript,
    'var _saveStoreOriginal=saveStore;',
    'function accountRedirectTo()'
  );

  const combined = [
    syncStoreFn,
    batchBlock,
    recordCustomFn,
    submitCustomFn,
    markLearnFn,
    recallFn,
    revisionFn,
    saveWrapperBlock,
  ].join('\n\n');

  vm.runInNewContext(combined, sandbox, { filename: 'index.html:persistence' });

  return {
    sandbox,
    flushTimers() {
      const pending = Array.from(timers.entries());
      timers.clear();
      for (const [, entry] of pending) {
        entry.fn();
      }
    },
    triggerVisibilityHidden() {
      documentObj.hidden = true;
      for (const fn of docListeners.get('visibilitychange') || []) fn();
    },
    triggerPageHide() {
      for (const fn of winListeners.get('pagehide') || []) fn();
    },
    getCounts() {
      return {
        storeWrites: storeWrites.length,
        syncSchedules,
        todaySyncCalls,
        refreshTodayCalls,
        renderCustomResultsCalls,
        stopTimerCalls,
        hashCalls,
        scheduledTimers,
      };
    },
    resetCounts() {
      storeWrites.length = 0;
      syncSchedules = 0;
      todaySyncCalls = 0;
      refreshTodayCalls = 0;
      renderCustomResultsCalls = 0;
      stopTimerCalls = 0;
      hashCalls = 0;
      scheduledTimers = 0;
    },
    getLastStored() {
      return storeWrites.length ? JSON.parse(storeWrites[storeWrites.length - 1]) : null;
    },
  };
}

function main() {
  const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const inlineScript = extractInlineScript(html);

  // 1. Verify full inline script parses with zero JS syntax errors.
  new vm.Script(inlineScript, { filename: 'index.html' });

  // 2. Standalone saveStore debounces localStorage write to 1 flush and schedules sync ONCE.
  {
    const h = createHarness(inlineScript);
    h.sandbox.state.completed['standalone-test'] = '2026-12-31';
    h.sandbox.saveStore();
    assert.equal(h.getCounts().storeWrites, 0, 'Standalone saveStore should debounce localStorage write');
    assert.equal(h.getCounts().syncSchedules, 1, 'Standalone saveStore must schedule account sync once');
    assert.equal(h.getCounts().scheduledTimers, 1, 'Standalone saveStore must schedule one debounce timer');
    h.flushTimers();
    assert.equal(h.getCounts().storeWrites, 1, 'Flushing debounced saveStore must write localStorage exactly once');
    const saved = h.getLastStored();
    assert.equal(saved.progress.completed['standalone-test'], '2026-12-31');
    assert.ok(saved.meta && saved.meta.updatedAt, 'Standalone saveStore must persist meta.updatedAt in the single write');
  }

  // 3. 100-question custom practice submit batches all attempts + syncTodayPYQs into 1 hash, 1 sync, 1 timer, 1 write.
  {
    const h = createHarness(inlineScript);
    const ids = Array.from({ length: 100 }, (_, i) => i);
    const answers = {};
    ids.forEach((_, i) => {
      answers[i] = (i + 1) % 4;
    });
    h.sandbox.customSet = {
      ids,
      answers,
      flags: {},
      recorded: {},
      idx: 99,
      cfg: { timed: true, feedback: 'submit' },
      submitted: false,
      autoSubmitted: false,
      stats: { firstCorrect: 0, firstWrong: 0, fixed: 0, stillWrong: 0, already: 0, notScored: 0 },
    };

    const t0 = performance.now();
    h.sandbox.submitCustomSet(false);
    h.flushTimers();
    const batchedMs = performance.now() - t0;
    const counts = h.getCounts();

    assert.equal(counts.storeWrites, 1, '100-question submitCustomSet must write localStorage exactly once');
    assert.equal(counts.syncSchedules, 1, '100-question submitCustomSet must schedule account sync once');
    assert.equal(counts.todaySyncCalls, 1, '100-question submitCustomSet must call syncTodayPYQs once');
    assert.equal(counts.scheduledTimers, 1, '100-question submitCustomSet must schedule debounce timer once');
    assert.ok(counts.hashCalls <= 2, `100-question submitCustomSet must hash snapshot once (got ${counts.hashCalls})`);
    assert.equal(counts.stopTimerCalls, 1, 'submitCustomSet must stop the custom timer');
    assert.equal(counts.renderCustomResultsCalls, 1, 'submitCustomSet must render results');
    assert.equal(h.sandbox.customSet.stats.firstWrong, 100);

    const saved = h.getLastStored();
    for (let i = 0; i < 100; i++) {
      assert.equal(saved.progress.pyqAttempts[i], (i + 1) % 4, `Attempt ${i} should be persisted`);
      assert.ok(saved.progress.pyqAttemptAt[i], `Attempt timestamp ${i} should be persisted`);
    }
    assert.equal(saved.days['2026-12-31'].doneArchive.pyqs, true, 'Today PYQ task should be marked done');

    // Measure unbatched baseline (100+ synchronous snapshot serializations during loop)
    const payloadBytes = Buffer.byteLength(JSON.stringify(saved), 'utf8');
    const u0 = performance.now();
    for (let i = 0; i < 100; i++) {
      JSON.stringify({ s: saved.settings, p: saved.progress, d: saved.days });
    }
    const unbatchedMs = performance.now() - u0;
    console.log(
      `[benchmark] 100-question submitCustomSet (~${(payloadBytes / 1024).toFixed(1)} KiB): ` +
        `1 batched flush (${batchedMs.toFixed(2)} ms) vs 100 unbatched snapshot serializations (${unbatchedMs.toFixed(2)} ms)`
    );
  }

  // 4. Single immediate-feedback answer completing today's PYQs batches into 1 timer, 1 sync, 1 write.
  {
    const h = createHarness(inlineScript);
    h.sandbox.state.pyqAttempts[0] = 0;
    h.sandbox.state.pyqAttempts[1] = 1;
    h.sandbox.customSet = {
      stats: { firstCorrect: 0, firstWrong: 0, fixed: 0, stillWrong: 0, already: 0, notScored: 0 },
    };
    h.sandbox.recordCustomAnswer(h.sandbox.PYQS[2], 2);
    h.flushTimers();
    const counts = h.getCounts();
    assert.equal(counts.storeWrites, 1, 'Immediate-feedback answer completing today PYQs must write once');
    assert.equal(counts.syncSchedules, 1, 'Immediate-feedback answer must schedule sync once');
    assert.equal(counts.scheduledTimers, 1, 'Immediate-feedback answer must schedule debounce timer once');
    assert.equal(h.getLastStored().days['2026-12-31'].doneArchive.pyqs, true);
  }

  // 5. markLearnDone, completeCycleRecall, completeCycleRevision each batch into 1 timer & 1 write.
  {
    const h = createHarness(inlineScript);
    const lesson = { id: 'l1' };

    h.sandbox.markLearnDone(lesson);
    h.flushTimers();
    assert.equal(h.getCounts().storeWrites, 1, 'markLearnDone must write localStorage once');
    assert.equal(h.getCounts().scheduledTimers, 1, 'markLearnDone must schedule timer once');
    assert.equal(h.getLastStored().days['2026-12-31'].doneArchive['learn-l1'], true);

    h.resetCounts();
    h.sandbox.completeCycleRecall(lesson, 'good');
    h.flushTimers();
    assert.equal(h.getCounts().storeWrites, 1, 'completeCycleRecall must write localStorage once');
    assert.equal(h.getCounts().scheduledTimers, 1, 'completeCycleRecall must schedule timer once');
    assert.equal(h.getLastStored().days['2026-12-31'].doneArchive['recall-l1'], true);

    h.resetCounts();
    h.sandbox.completeCycleRevision(lesson);
    h.flushTimers();
    assert.equal(h.getCounts().storeWrites, 1, 'completeCycleRevision must write localStorage once');
    assert.equal(h.getCounts().scheduledTimers, 1, 'completeCycleRevision must schedule timer once');
    assert.equal(h.getLastStored().days['2026-12-31'].doneArchive.revision, true);
  }

  // 6. Nested batchStore flushes dirty state on error, and visibilitychange/pagehide flush immediately.
  {
    const h = createHarness(inlineScript);
    assert.throws(() => {
      h.sandbox.batchStore(() => {
        h.sandbox.state.completed['partial-save'] = '2026-12-31';
        h.sandbox.saveStore();
        assert.equal(h.getCounts().scheduledTimers, 0, 'Must not schedule save while inside batch');
        throw new Error('boom');
      });
    }, /boom/);
    assert.equal(h.getCounts().scheduledTimers, 1, 'Must schedule flush in finally when outermost batch exits');
    h.triggerVisibilityHidden();
    assert.equal(h.getCounts().storeWrites, 1, 'Hidden visibilitychange must immediately flush pending dirty store');
    assert.equal(h.getLastStored().progress.completed['partial-save'], '2026-12-31');

    // Subsequent standalone save flushes immediately on pagehide.
    h.resetCounts();
    h.sandbox.state.completed['after-error'] = '2026-12-31';
    h.sandbox.saveStore();
    h.triggerPageHide();
    assert.equal(h.getCounts().storeWrites, 1, 'pagehide must immediately flush pending dirty store');
    assert.equal(h.getLastStored().progress.completed['after-error'], '2026-12-31');
  }

  console.log('PASS: All practice persistence and batching checks succeeded.');
}

main();
