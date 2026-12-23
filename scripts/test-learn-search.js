'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const syllabusData = JSON.parse(fs.readFileSync(path.join(root, 'data/syllabus-index.json'), 'utf8'));
const microtopicsData = JSON.parse(fs.readFileSync(path.join(root, 'content/microtopics/micro_topics.json'), 'utf8'));

function createStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); }
  };
}

function createElement(id = '') {
  const classes = new Set();
  const listeners = new Map();
  let html = '';
  let innerHtmlWrites = 0;
  let toggleBtn = null;

  const el = {
    id,
    value: '',
    textContent: '',
    hidden: false,
    focused: false,
    dataset: {},
    onclick: null,
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c);
        else classes.delete(c);
        return Boolean(force);
      },
      contains(c) { return classes.has(c); }
    },
    get innerHTML() { return html; },
    set innerHTML(val) {
      html = String(val);
      innerHtmlWrites += 1;
      toggleBtn = html.includes('data-action="toggle-micro"') ? createElement('toggle-micro') : null;
    },
    get innerHtmlWrites() { return innerHtmlWrites; },
    resetWriteCount() { innerHtmlWrites = 0; },
    focus() { el.focused = true; },
    setAttribute() {},
    removeAttribute() {},
    hasAttribute() { return false; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, eventOverride) {
      const evt = eventOverride || { target: el };
      for (const fn of listeners.get(type) || []) fn(evt);
      if (type === 'click' && typeof el.onclick === 'function') el.onclick(evt);
    },
    querySelector(sel) {
      if (sel === '[data-action="toggle-micro"]') return toggleBtn;
      return null;
    },
    querySelectorAll() { return []; },
    appendChild() {},
    scrollIntoView() {}
  };
  return el;
}

function referenceSearch(syllabus, raw) {
  const q = String(raw || '').trim().toLowerCase();
  const rankTitle = (title, needle) => {
    const t = String(title || '').toLowerCase();
    if (t === needle) return 0;
    if (t.startsWith(needle)) return 1;
    if ((' ' + t).includes(' ' + needle) || t.includes('-' + needle)) return 2;
    if (t.includes(needle)) return 3;
    return 4;
  };
  const microMatches = [];
  const topicMatches = [];
  const unitMatches = [];
  (syllabus.units || []).forEach((u, uIdx) => {
    let unitBestRank = 5;
    if (String(u.title || '').toLowerCase().includes(q)) unitBestRank = Math.min(unitBestRank, rankTitle(u.title, q));
    else if (String(u.description || '').toLowerCase().includes(q)) unitBestRank = Math.min(unitBestRank, 4);
    (u.topics || []).forEach((t, tIdx) => {
      let topicRank = 5;
      if (String(t.title || '').toLowerCase().includes(q)) topicRank = rankTitle(t.title, q);
      else if (String(t.explanation || '').toLowerCase().includes(q)) topicRank = 4;
      if (topicRank < 5) {
        topicMatches.push({ u, t, rank: topicRank, uIdx, tIdx });
        unitBestRank = Math.min(unitBestRank, 4);
      }
      (t.microtopics || []).forEach((m, mIdx) => {
        if (String(m.title || '').toLowerCase().includes(q)) {
          microMatches.push({ u, t, m, rank: rankTitle(m.title, q), uIdx, tIdx, mIdx });
          unitBestRank = Math.min(unitBestRank, 4);
        }
      });
    });
    if (unitBestRank < 5) unitMatches.push({ u, rank: unitBestRank, uIdx });
  });
  microMatches.sort((a, b) => a.rank - b.rank || a.uIdx - b.uIdx || a.tIdx - b.tIdx || a.mIdx - b.mIdx);
  topicMatches.sort((a, b) => a.rank - b.rank || a.uIdx - b.uIdx || a.tIdx - b.tIdx);
  unitMatches.sort((a, b) => a.rank - b.rank || a.uIdx - b.uIdx);
  return { microMatches, topicMatches, unitMatches };
}

async function createLearnSandbox() {
  const localStorage = createStorage({
    netPsychProgress: JSON.stringify({
      '1-1-1': { status: 'MASTERED', lastRevision: '2026-01-01T00:00:00Z' },
      '1-1-2': { status: 'LEARNING', lastRevision: '2026-01-02T00:00:00Z' }
    })
  });
  const sessionStorage = createStorage({});
  const elements = new Map();
  const getEl = selector => {
    if (!elements.has(selector)) elements.set(selector, createElement(selector));
    return elements.get(selector);
  };

  // Pre-create #learnSearchClear with hidden=true matching learn.html
  getEl('#learnSearchClear').hidden = true;

  const timers = new Map();
  let nextTimerId = 1;
  const mockSetTimeout = (fn, delay) => {
    const id = nextTimerId++;
    timers.set(id, { id, fn, delay });
    return id;
  };
  const mockClearTimeout = id => {
    timers.delete(id);
  };
  const flushTimers = () => {
    const pending = [...timers.values()];
    timers.clear();
    for (const t of pending) t.fn();
    return pending.length;
  };

  const fetchMock = async url => {
    const clean = String(url).replace(/^\.\//, '').split('?')[0];
    let payload = null;
    if (clean === 'data/syllabus-index.json') payload = structuredClone(syllabusData);
    else if (clean === 'content/microtopics/micro_topics.json') payload = structuredClone(microtopicsData);
    else if (clean === 'exam_schedule.json' || clean === 'data/site-studio.json') payload = {};
    else throw new Error('Unexpected fetch in learn search test: ' + clean);
    return { ok: true, status: 200, json: async () => payload };
  };

  const documentMock = {
    readyState: 'complete',
    title: '',
    baseURI: 'https://example.test/',
    body: { dataset: { page: 'learn' }, classList: { add() {}, remove() {}, contains() { return false; } } },
    documentElement: { dataset: {} },
    querySelector(selector) {
      if (selector === '.menu-toggle' || selector === '#site-navigation') return null;
      return getEl(selector);
    },
    querySelectorAll() { return []; },
    addEventListener() {},
    createElement(tag) { return createElement(tag); }
  };

  const windowMock = {
    NETPSY_DATA_VERSION: 'test',
    innerWidth: 390,
    addEventListener() {},
    requestIdleCallback: null
  };

  const context = {
    console, Date, Math, Map, Set, WeakMap, Object, Array, String, Number,
    Boolean, RegExp, JSON, Error, Promise, Intl, URL, URLSearchParams,
    encodeURIComponent, decodeURIComponent,
    setTimeout: mockSetTimeout,
    clearTimeout: mockClearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: fetchMock,
    localStorage,
    sessionStorage,
    document: documentMock,
    window: windowMock,
    location: { search: '', href: 'https://example.test/learn.html', reload() {} },
    navigator: { onLine: false }
  };
  context.globalThis = context;
  windowMock.window = windowMock;

  vm.runInNewContext(runtimeSource, context, { filename: 'app/runtime.js' });
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));

  return {
    searchInput: getEl('#learnSearch'),
    clearBtn: getEl('#learnSearchClear'),
    learnUnits: getEl('#learnUnits'),
    timers,
    flushTimers
  };
}

async function run() {
  const { searchInput, clearBtn, learnUnits, timers, flushTimers } = await createLearnSandbox();

  // 1. Initial render populates all 10 unit cards in a single DOM write.
  assert.equal(learnUnits.innerHtmlWrites, 1, 'Initial learnPage() should write #learnUnits exactly once');
  const initialUnitCards = (learnUnits.innerHTML.match(/class="learn-unit-card"/g) || []).length;
  assert.equal(initialUnitCards, 10, 'Initial learnPage() must render all 10 unit cards');
  assert.equal(clearBtn.hidden, true, '#learnSearchClear must start hidden');
  assert.equal(learnUnits.classList.contains('learn-search-active'), false);

  // 2. Rapid typing coalesces into a single 150ms timer and does 0 synchronous #learnUnits writes.
  learnUnits.resetWriteCount();
  const query = 'psychology';
  for (let i = 1; i <= query.length; i++) {
    searchInput.value = query.slice(0, i);
    searchInput.dispatch('input');
    assert.equal(clearBtn.hidden, false, '#learnSearchClear must become visible immediately on input');
    assert.equal(learnUnits.innerHtmlWrites, 0, 'Rapid typing must not synchronously replace #learnUnits');
    assert.equal(timers.size, 1, 'Pending debounce timers must coalesce to 1');
  }
  const [pendingTimer] = [...timers.values()];
  assert.equal(pendingTimer.delay, 150, 'Search debounce delay must be 150 ms');

  // Fire debounce timer -> single render with expected results.
  const fired = flushTimers();
  assert.equal(fired, 1);
  assert.equal(learnUnits.innerHtmlWrites, 1, 'Firing debounce timer should trigger exactly 1 #learnUnits write');
  assert.equal(learnUnits.classList.contains('learn-search-active'), true);

  // Verify result count and ordering match uncached reference.
  const expected = referenceSearch(syllabusData, query);
  assert.ok(expected.microMatches.length > 12, 'Expected > 12 micro-topic matches for "psychology"');
  assert.ok(
    learnUnits.innerHTML.includes(`MICRO-TOPICS (${expected.microMatches.length})`),
    'Rendered micro-topic heading count must match reference'
  );
  const initialRows = (learnUnits.innerHTML.match(/class="learn-micro-result-row/g) || []).length;
  assert.equal(initialRows, 12, 'Initial micro-topic results must be capped at INITIAL_MICRO_LIMIT (12)');
  assert.ok(learnUnits.innerHTML.includes(`Show all ${expected.microMatches.length} micro-topics`));
  const renderedUnitCards = (learnUnits.innerHTML.match(/class="learn-unit-card"/g) || []).length;
  assert.equal(renderedUnitCards, expected.unitMatches.length, 'Rendered matching unit cards must match reference');
  const renderedTopicCards = (learnUnits.innerHTML.match(/class="learn-topic-card/g) || []).length;
  assert.equal(renderedTopicCards, expected.topicMatches.length, 'Rendered matching topic cards must match reference');

  // 3. Whitespace-only edits around the same query skip redundant #learnUnits writes.
  learnUnits.resetWriteCount();
  searchInput.value = '  Psychology  ';
  searchInput.dispatch('input');
  assert.equal(timers.size, 1);
  flushTimers();
  assert.equal(learnUnits.innerHtmlWrites, 0, 'Case/whitespace-only change must skip redundant #learnUnits write');

  // 4. Micro-topic expansion toggle cancels pending timers and toggles between 12 and all rows.
  learnUnits.resetWriteCount();
  searchInput.value = 'psychology';
  searchInput.dispatch('input');
  assert.equal(timers.size, 1, 'Pending timer scheduled before toggle click');
  const toggleBtn = learnUnits.querySelector('[data-action="toggle-micro"]');
  assert.ok(toggleBtn, 'Expected toggle-micro button when matches exceed 12');
  toggleBtn.dispatch('click');
  assert.equal(timers.size, 0, 'Clicking toggle-micro must cancel pending debounce timer');
  assert.equal(learnUnits.innerHtmlWrites, 1, 'Toggling micro-topics must re-render #learnUnits once');
  const expandedRows = (learnUnits.innerHTML.match(/class="learn-micro-result-row/g) || []).length;
  assert.equal(expandedRows, expected.microMatches.length, 'Expanded view must render all matching micro-topics');
  assert.ok(learnUnits.innerHTML.includes('Show fewer micro-topics'));

  // Toggle back to collapsed (12 rows).
  const collapseBtn = learnUnits.querySelector('[data-action="toggle-micro"]');
  collapseBtn.dispatch('click');
  assert.equal(learnUnits.innerHtmlWrites, 2);
  const collapsedRows = (learnUnits.innerHTML.match(/class="learn-micro-result-row/g) || []).length;
  assert.equal(collapsedRows, 12, 'Collapsed view must return to 12 micro-topic rows');

  // 5. Empty-query reset via backspace cancels pending timers and renders immediately.
  learnUnits.resetWriteCount();
  searchInput.value = 'psych';
  searchInput.dispatch('input');
  assert.equal(timers.size, 1);
  searchInput.value = '';
  searchInput.dispatch('input');
  assert.equal(timers.size, 0, 'Clearing input to empty must cancel pending debounce timer');
  assert.equal(clearBtn.hidden, true, '#learnSearchClear must hide when input is empty');
  assert.equal(learnUnits.innerHtmlWrites, 1, 'Clearing input to empty must immediately restore default unit grid');
  assert.equal(learnUnits.classList.contains('learn-search-active'), false);
  assert.equal((learnUnits.innerHTML.match(/class="learn-unit-card"/g) || []).length, 10);

  // 6. Whitespace-only input on empty grid shows clear button without rewriting #learnUnits.
  learnUnits.resetWriteCount();
  searchInput.value = '   ';
  searchInput.dispatch('input');
  assert.equal(timers.size, 0, 'Whitespace-only input must not schedule a debounce timer');
  assert.equal(clearBtn.hidden, false, '#learnSearchClear must be visible for non-empty whitespace input');
  assert.equal(learnUnits.innerHtmlWrites, 0, 'Whitespace-only input on already-empty grid must not rewrite #learnUnits');

  // 7. Clicking #learnSearchClear cancels pending timers, resets input, focuses, and renders immediately.
  searchInput.value = 'memory';
  searchInput.dispatch('input');
  flushTimers();
  assert.equal(learnUnits.classList.contains('learn-search-active'), true);

  learnUnits.resetWriteCount();
  searchInput.value = 'memoryx';
  searchInput.dispatch('input');
  assert.equal(timers.size, 1);
  clearBtn.dispatch('click');
  assert.equal(timers.size, 0, 'Clicking #learnSearchClear must cancel pending debounce timer');
  assert.equal(searchInput.value, '', 'Clicking #learnSearchClear must clear input value');
  assert.equal(searchInput.focused, true, 'Clicking #learnSearchClear must focus search input');
  assert.equal(clearBtn.hidden, true, 'Clicking #learnSearchClear must hide clear button');
  assert.equal(learnUnits.innerHtmlWrites, 1, 'Clicking #learnSearchClear must immediately restore unit grid');
  assert.equal((learnUnits.innerHTML.match(/class="learn-unit-card"/g) || []).length, 10);

  // 8. Non-matching query renders empty state.
  searchInput.value = 'zzz-no-such-concept-999';
  searchInput.dispatch('input');
  flushTimers();
  assert.ok(learnUnits.innerHTML.includes('No matching concepts found'));

  console.log(
    `Learn search regression tests passed: 10-char rapid typing coalesced to 1 DOM write ` +
    `(${expected.microMatches.length} micro-topics, ${expected.topicMatches.length} topics, ${expected.unitMatches.length} units matched for "${query}").`
  );
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
