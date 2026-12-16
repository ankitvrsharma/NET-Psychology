'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const rootDir = path.resolve(__dirname, '..');
const MAX_ROWS_FOR_MS = 25;
const MAX_PAGE_SIZE = 50;
const MAX_RESULTS_HTML_BYTES = 512 * 1024;

function loadRepoJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relPath), 'utf8'));
}

// Lightweight DOM element mock sufficient for admin.js shell, filters, and results.
class MockElement {
  constructor(tag, id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.dataset = {};
    this.value = '';
    this.disabled = false;
    this.hidden = false;
    this.listeners = new Map();
    this.childrenById = new Map();
    this.classList = new Set();
    this._innerHTML = '';
    this.onclick = null;
    this.onchange = null;
    this.oninput = null;
  }

  set innerHTML(html) {
    this._innerHTML = String(html);
    this.childrenById.clear();
    if (this.id === 'adminApp') {
      this._registerChild('contentTaskBox', new MockElement('div', 'contentTaskBox'));
      this._registerChild('adminQueue', new MockElement('div', 'adminQueue'));
      this._registerChild('saveEnrichment', new MockElement('button', 'saveEnrichment'));
      this._registerChild('generationMode', new MockElement('select', 'generationMode'));
      this._registerChild('targetUnit', new MockElement('select', 'targetUnit'));
      this._registerChild('retryBridge', new MockElement('button', 'retryBridge'));
    } else if (this.id === 'adminQueue' && this._innerHTML.includes('id="adminToolbar"')) {
      this._registerChild('adminToolbar', new MockElement('section', 'adminToolbar'));
      this._registerChild('adminFilterControls', new MockElement('div', 'adminFilterControls'));
      this._registerChild('adminResults', new MockElement('div', 'adminResults'));
    } else if (this.id === 'adminFilterControls' && this._innerHTML.includes('id="adminSearch"')) {
      const search = new MockElement('input', 'adminSearch');
      const typeFilter = new MockElement('select', 'adminTypeFilter');
      typeFilter.value = 'ALL';
      const reviewFilter = new MockElement('select', 'adminReviewFilter');
      reviewFilter.value = 'ALL';
      const healthFilter = new MockElement('select', 'adminHealthFilter');
      healthFilter.value = 'ALL';
      const visFilter = new MockElement('select', 'adminVisibilityFilter');
      visFilter.value = 'VISIBLE';
      const unitFilter = new MockElement('select', 'adminUnitFilter');
      unitFilter.value = 'ALL';
      const topicFilter = new MockElement('select', 'adminTopicFilter');
      topicFilter.value = 'ALL';
      topicFilter.disabled = true;
      const reset = new MockElement('button', 'resetAdminFilters');
      for (const el of [search, typeFilter, reviewFilter, healthFilter, visFilter, unitFilter, topicFilter, reset]) {
        this._registerChild(el.id, el);
      }
    }
  }

  get innerHTML() {
    return this._innerHTML;
  }

  _registerChild(id, el) {
    this.childrenById.set(id, el);
  }

  insertAdjacentHTML(_pos, html) {
    this._innerHTML = String(html) + this._innerHTML;
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatchEvent(type) {
    for (const fn of this.listeners.get(type) || []) fn({ target: this });
    if (type === 'input' && typeof this.oninput === 'function') this.oninput({ target: this });
    if (type === 'change' && typeof this.onchange === 'function') this.onchange({ target: this });
    if (type === 'click' && typeof this.onclick === 'function') this.onclick({ target: this });
  }

  querySelector(selector) {
    if (selector.startsWith('#')) {
      const id = selector.slice(1);
      if (this.id === id) return this;
      if (this.childrenById.has(id)) return this.childrenById.get(id);
      for (const child of this.childrenById.values()) {
        const found = child.querySelector(selector);
        if (found) return found;
      }
      return null;
    }
    return null;
  }

  querySelectorAll(selector) {
    if (selector === '.admin-preview-frame[data-src]') {
      const matches = [...this._innerHTML.matchAll(/class="admin-preview-frame"[^>]*data-src="([^"]+)"/g)];
      return matches.map((m) => {
        const iframe = new MockElement('iframe');
        iframe.dataset.src = m[1];
        return iframe;
      });
    }
    if (selector === '.admin-page-next' && this._innerHTML.includes('admin-page-next')) {
      return [new MockElement('button')];
    }
    if (selector === '.admin-page-prev' && this._innerHTML.includes('admin-page-prev')) {
      return [new MockElement('button')];
    }
    return [];
  }

  scrollIntoView() {}
}

async function run() {
  const adminSource = fs.readFileSync(path.join(rootDir, 'admin.js'), 'utf8');
  const injectedSource = adminSource.replace(
    /\}\)\(\);\s*$/,
    `window.__ADMIN_TEST__ = {
      rowsFor,
      renderQueue,
      questionInStore,
      titleFor,
      rebuildIndexes,
      getState: () => ({ currentPage, searchText, filterUnit, filterTopic, filterType, questionStore, questions, PAGE_SIZE }),
      setState: (patch) => {
        if ('currentPage' in patch) currentPage = patch.currentPage;
        if ('searchText' in patch) searchText = patch.searchText;
        if ('filterUnit' in patch) filterUnit = patch.filterUnit;
        if ('filterTopic' in patch) filterTopic = patch.filterTopic;
        if ('filterType' in patch) filterType = patch.filterType;
      }
    };
})();\n`
  );
  assert.notEqual(injectedSource, adminSource, 'Failed to inject test hook into admin.js');

  const jsonCache = new Map();
  const repoFiles = [
    'data/syllabus-index.json',
    'content/microtopics/micro_topics.json',
    'content/deep-dive/deep_dive.json',
    'content/active-recall/active_recall.json',
    'content/revision/revision_guidance.json',
    'content/practice/practice_mcqs.json',
    'content/questions/questions.json',
    'data/verification-state.json',
    'data/content-enrichment-instructions.json'
  ];
  for (const rel of repoFiles) {
    jsonCache.set(rel, loadRepoJson(rel));
  }

  const adminApp = new MockElement('section', 'adminApp');
  const observers = [];
  class MockIntersectionObserver {
    constructor(cb, opts) {
      this.cb = cb;
      this.opts = opts;
      this.observed = [];
      this.disconnected = false;
      observers.push(this);
    }
    observe(target) {
      this.observed.push(target);
    }
    unobserve() {}
    disconnect() {
      this.disconnected = true;
    }
  }

  const timers = new Map();
  let nextTimerId = 1;
  const mockSetTimeout = (fn, delay) => {
    const id = nextTimerId++;
    timers.set(id, { fn, delay });
    return id;
  };
  const mockClearTimeout = (id) => {
    timers.delete(id);
  };

  const sandbox = {
    console,
    Date,
    Math,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    Promise,
    Error,
    RegExp,
    encodeURIComponent,
    setTimeout: mockSetTimeout,
    clearTimeout: mockClearTimeout,
    localStorage: {
      _data: new Map(),
      getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
      setItem(k, v) { this._data.set(k, String(v)); }
    },
    location: { href: 'http://localhost/admin.html' },
    document: {
      querySelector(sel) { return adminApp.querySelector(sel); }
    },
    IntersectionObserver: MockIntersectionObserver,
    fetch: async (url) => {
      const clean = String(url).replace(/^\.\//, '').split('?')[0];
      if (jsonCache.has(clean)) {
        const data = jsonCache.get(clean);
        return { ok: true, status: 200, json: async () => structuredClone(data) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
  };
  sandbox.window = sandbox;
  sandbox.window.NETPSY_AUTH = {
    ready: Promise.resolve(),
    getUser: () => ({ id: 'bench-admin' }),
    isAdmin: () => true,
    githubWrite: async () => ({ ok: true })
  };

  vm.runInNewContext(injectedSource, sandbox, { filename: 'admin.js' });
  // Wait for async start() / dashboard() microtasks to finish.
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));

  const api = sandbox.window.__ADMIN_TEST__;
  assert.ok(api, 'Expected __ADMIN_TEST__ hook to be initialized');

  // 1. Verify full dataset loaded and audit(x) produces real health scores.
  const allRows = api.rowsFor('ALL');
  const microRows = allRows.filter((r) => r.x.type === 'microtopics');
  const questionRows = allRows.filter((r) => r.x.type === 'questions');
  assert.equal(microRows.length, 549, 'Expected 549 syllabus micro-topics');
  assert.ok(questionRows.length >= 1500, 'Expected full question bank loaded');
  assert.ok(
    microRows.some((r) => r.a.score > 0),
    'Expected micro-topics to receive real packageHealth scores (> 0)'
  );
  assert.ok(
    questionRows.some((r) => r.a.status === 'PASS'),
    'Expected questions to receive real questionHealth PASS statuses'
  );

  // 2. Benchmark rowsFor across multiple queries (warm + measured).
  api.rowsFor('ALL');
  const queries = ['', 'memory', 'freud', '5-3-2', 'attention', 'zzz-no-match'];
  const timings = [];
  for (const q of queries) {
    api.setState({ searchText: q });
    const t0 = performance.now();
    const res = api.rowsFor('ALL');
    const ms = performance.now() - t0;
    timings.push({ query: q || '(all)', count: res.length, ms });
    assert.ok(
      ms < MAX_ROWS_FOR_MS,
      `rowsFor(${JSON.stringify(q)}) took ${ms.toFixed(2)} ms, exceeding ${MAX_ROWS_FOR_MS} ms budget`
    );
  }
  api.setState({ searchText: '' });

  // 3. Verify bounded HTML, pagination, and persistent #adminSearch node.
  const searchBefore = adminApp.querySelector('#adminSearch');
  assert.ok(searchBefore, 'Expected #adminSearch to be mounted');

  api.renderQueue();
  const resultsEl = adminApp.querySelector('#adminResults');
  const renderedCards = (resultsEl.innerHTML.match(/<article class="admin-item /g) || []).length;
  const renderedIframes = (resultsEl.innerHTML.match(/class="admin-preview-frame"/g) || []).length;
  const htmlBytes = Buffer.byteLength(resultsEl.innerHTML, 'utf8');

  assert.ok(renderedCards > 0 && renderedCards <= MAX_PAGE_SIZE, `Expected 1..${MAX_PAGE_SIZE} rendered cards, got ${renderedCards}`);
  assert.ok(renderedIframes <= MAX_PAGE_SIZE, `Expected <= ${MAX_PAGE_SIZE} iframes per page, got ${renderedIframes}`);
  assert.ok(
    htmlBytes < MAX_RESULTS_HTML_BYTES,
    `Expected bounded #adminResults HTML (< ${MAX_RESULTS_HTML_BYTES} bytes), got ${htmlBytes} bytes`
  );
  assert.strictEqual(
    adminApp.querySelector('#adminSearch'),
    searchBefore,
    '#adminSearch DOM node must remain mounted across renderQueue() calls'
  );

  // 4. Verify debounced search input does not synchronously re-render.
  const htmlBeforeTyping = resultsEl.innerHTML;
  searchBefore.value = 'freud';
  searchBefore.dispatchEvent('input');
  searchBefore.value = 'freudian';
  searchBefore.dispatchEvent('input');
  assert.equal(timers.size, 1, 'Rapid typing should coalesce into a single debounce timer');
  const pendingTimer = [...timers.values()][0];
  assert.equal(pendingTimer.delay, 150, 'Search debounce delay should be 150 ms');
  assert.equal(resultsEl.innerHTML, htmlBeforeTyping, 'Typing must not synchronously rebuild #adminResults');

  // Fire debounce timer and verify results update while keeping #adminSearch mounted.
  timers.clear();
  pendingTimer.fn();
  assert.notEqual(resultsEl.innerHTML, htmlBeforeTyping, 'Debounced search callback should update #adminResults');
  assert.strictEqual(
    adminApp.querySelector('#adminSearch'),
    searchBefore,
    '#adminSearch DOM node must remain identical after debounced search render'
  );

  // 5. Verify reset filters clears pending debounce and syncs DOM controls.
  const resetBtn = adminApp.querySelector('#resetAdminFilters');
  resetBtn.dispatchEvent('click');
  assert.equal(api.getState().searchText, '', 'Reset filters should clear searchText');
  assert.equal(searchBefore.value, '', 'Reset filters should sync #adminSearch.value');

  // 6. Verify page clamping when total pages shrinks (including to 0).
  api.setState({ currentPage: 999 });
  api.renderQueue();
  const expectedMaxPage = Math.ceil(allRows.length / MAX_PAGE_SIZE);
  assert.equal(api.getState().currentPage, expectedMaxPage, 'currentPage should clamp to max totalPages');

  api.setState({ searchText: 'zzz-definitely-no-match-999', currentPage: 5 });
  api.renderQueue();
  assert.equal(api.getState().currentPage, 1, 'currentPage should clamp to 1 when 0 results match');
  api.setState({ searchText: '' });

  // 7. Verify IntersectionObserver disconnects prior observer before observing new page of iframes.
  api.setState({ filterType: 'QUESTIONS', currentPage: 1 });
  api.renderQueue();
  const firstQuestionObserver = observers[observers.length - 1];
  assert.ok(firstQuestionObserver && !firstQuestionObserver.disconnected, 'Expected active IntersectionObserver for question page');
  assert.ok(firstQuestionObserver.observed.length <= MAX_PAGE_SIZE, 'Observer must only observe bounded page of iframes');
  api.setState({ currentPage: 2 });
  api.renderQueue();
  assert.equal(firstQuestionObserver.disconnected, true, 'Prior IntersectionObserver must be disconnected on re-render');

  // 8. Verify questionInStore returns direct reference into questionStore for in-place saveContent edits.
  const firstQ = api.getState().questions[0];
  const ref = api.questionInStore(firstQ.id);
  assert.strictEqual(ref, firstQ, 'questionInStore must return the direct object reference from questionStore');

  console.log('Admin search benchmark & regression checks passed:');
  for (const t of timings) {
    console.log(`  rowsFor(${t.query}): ${t.ms.toFixed(2)} ms (${t.count} items)`);
  }
  console.log(`  Rendered page: ${renderedCards} cards, ${renderedIframes} iframes, ${(htmlBytes / 1024).toFixed(1)} KB HTML`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
