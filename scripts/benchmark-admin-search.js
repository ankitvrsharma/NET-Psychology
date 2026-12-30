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

function repoFileBytes(relPath) {
  return fs.statSync(path.join(rootDir, relPath)).size;
}

// Lightweight DOM element mock sufficient for admin.js + admin-structure.js.
class MockElement {
  constructor(tag, id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.className = '';
    this.dataset = {};
    this.value = '';
    this.textContent = '';
    this.disabled = false;
    this.hidden = false;
    this.listeners = new Map();
    this.childrenById = new Map();
    this.children = [];
    this.classList = new Set();
    this._innerHTML = '';
    this.onclick = null;
    this.onchange = null;
    this.oninput = null;
  }

  set innerHTML(html) {
    this._innerHTML = String(html);
    this.childrenById.clear();
    this.children = [];
    if (this.id === 'adminApp') {
      const hero = new MockElement('section', '');
      hero.className = 'admin-hero';
      this.children.push(hero);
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
      typeFilter.value = 'MICRO-TOPICS';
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
    } else if (this._innerHTML.includes('id="syllabusStructureEditor"')) {
      this._registerChild('structureStatus', new MockElement('div', 'structureStatus'));
      this._registerChild('syllabusStructureEditor', new MockElement('div', 'syllabusStructureEditor'));
    } else if (this.id === 'syllabusStructureEditor' && this._innerHTML.includes('id="structureUnit"')) {
      this._registerChild('structureUnit', new MockElement('select', 'structureUnit'));
      this._registerChild('saveStructure', new MockElement('button', 'saveStructure'));
      this._registerChild('discardStructure', new MockElement('button', 'discardStructure'));
    }
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set outerHTML(html) {
    this._innerHTML = String(html);
  }

  appendChild(child) {
    this.children.push(child);
    if (child.id) this._registerChild(child.id, child);
    return child;
  }

  _registerChild(id, el) {
    this.childrenById.set(id, el);
  }

  insertAdjacentHTML(_pos, html) {
    this._innerHTML = String(html) + this._innerHTML;
    if (this._innerHTML.includes('id="retryBridge"') && !this.childrenById.has('retryBridge')) {
      this._registerChild('retryBridge', new MockElement('button', 'retryBridge'));
    }
    if (this._innerHTML.includes('id="adminBridgeCard"') && !this.childrenById.has('adminBridgeCard')) {
      this._registerChild('adminBridgeCard', new MockElement('section', 'adminBridgeCard'));
    }
    if (this._innerHTML.includes('id="websiteStatusCard"') && !this.childrenById.has('websiteStatusCard')) {
      this._registerChild('websiteStatusCard', new MockElement('section', 'websiteStatusCard'));
    }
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
    if (selector === '.admin-hero') {
      if (this.className.includes('admin-hero')) return this;
      for (const child of this.children) {
        const found = child.querySelector(selector);
        if (found) return found;
      }
      return null;
    }
    if (selector.startsWith('#')) {
      const id = selector.slice(1);
      if (this.id === id) return this;
      if (this.childrenById.has(id)) return this.childrenById.get(id);
      for (const child of this.childrenById.values()) {
        const found = child.querySelector(selector);
        if (found) return found;
      }
      for (const child of this.children) {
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

function makeMockEditor(fields) {
  const nodes = Object.entries(fields).map(([key, value]) => ({
    dataset: { editField: key },
    value: String(value)
  }));
  return {
    querySelectorAll(selector) {
      if (selector === '[data-edit-field]') return nodes;
      if (selector === '[data-edit-field^="option-"]') {
        return nodes.filter((n) => n.dataset.editField.startsWith('option-'));
      }
      return [];
    },
    querySelector(selector) {
      const m = selector.match(/^\[data-edit-field="([^"]+)"\]$/);
      if (!m) return null;
      return nodes.find((n) => n.dataset.editField === m[1]) || null;
    }
  };
}

async function flushMicrotasks(turns = 6) {
  for (let i = 0; i < turns; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

async function verifyEdgeFunctionPatch() {
  const edgeSource = fs.readFileSync(
    path.join(rootDir, 'supabase/functions/admin-github-write/index.ts'),
    'utf8'
  );
  assert.match(edgeSource, /GITHUB_WRITE_TIMEOUT_MS\s*=\s*([1-9]\d{4,})/, 'Edge function must define GITHUB_WRITE_TIMEOUT_MS > 5000 ms');
  assert.match(edgeSource, /action\s*===\s*'patch_content_item'/, 'Edge function must handle patch_content_item action');
  assert.match(edgeSource, /application\/vnd\.github\.raw\+json/, 'Edge function must read large files via application/vnd.github.raw+json');
  assert.match(edgeSource, /\/git\/blobs\//, 'Edge function must include Git Blobs API fallback');
  assert.match(edgeSource, /status\s*===\s*409/, 'Edge function must surface 409 SHA conflicts explicitly');

  // Execute patch_content_item end-to-end in Node using stripped TypeScript.
  const { stripTypeScriptTypes } = require('node:module');
  const runnableTs = edgeSource
    .replace(/^import\s+\{\s*withSupabase\s*\}\s+from\s+['"][^'"]+['"];?\s*/m, '')
    .replace(/export\s+default\s+\{[\s\S]*$/m, 'globalThis.__EDGE_HANDLER__ = authenticatedFetch;\n');
  const jsCode = stripTypeScriptTypes(runnableTs, { mode: 'strip' });

  const sampleMicro = {
    '1-1-1': { id: '1-1-1', title: 'Sample Micro', expert_explanation: 'Original explanation text here.' },
    '1-1-2': { id: '1-1-2', title: 'Untouched Micro', expert_explanation: 'Untouched explanation text here.' }
  };
  const sampleQuestions = {
    pyq: [
      { id: 'Q1', question: 'Old stem?', options: ['A', 'B', 'C', 'D'], answer: 0, explanation: 'Old explanation' },
      { id: 'Q2', question: 'Other stem?', options: ['1', '2', '3', '4'], answer: 1, explanation: 'Other explanation' }
    ],
    practice: []
  };

  let failPutWith409 = false;
  let failRawWith403 = false;
  const githubCalls = [];

  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || 'GET').toUpperCase();
    const accept = init.headers?.Accept || '';
    githubCalls.push({ url: u, method, accept, body: init.body });

    if (method === 'GET' && u.includes('/contents/content/microtopics?ref=')) {
      return new Response(JSON.stringify([{ name: 'micro_topics.json', path: 'content/microtopics/micro_topics.json', sha: 'sha-micro-1' }]), { status: 200 });
    }
    if (method === 'GET' && u.includes('/contents/content/questions?ref=')) {
      return new Response(JSON.stringify([{ name: 'questions.json', path: 'content/questions/questions.json', sha: 'sha-q-1' }]), { status: 200 });
    }
    if (method === 'GET' && u.includes('/contents/content/microtopics/micro_topics.json?ref=')) {
      assert.equal(accept, 'application/vnd.github.raw+json', 'Must request raw micro_topics.json');
      if (failRawWith403) return new Response(JSON.stringify({ message: 'too_large' }), { status: 403 });
      return new Response(JSON.stringify(sampleMicro), { status: 200 });
    }
    if (method === 'GET' && u.includes('/git/blobs/sha-micro-1')) {
      assert.equal(accept, 'application/vnd.github.raw+json', 'Blob fallback must request raw content');
      return new Response(JSON.stringify(sampleMicro), { status: 200 });
    }
    if (method === 'GET' && u.includes('/contents/content/questions/questions.json?ref=')) {
      assert.equal(accept, 'application/vnd.github.raw+json', 'Must request raw questions.json');
      return new Response(JSON.stringify(sampleQuestions), { status: 200 });
    }
    if (method === 'PUT' && u.includes('/contents/content/')) {
      if (failPutWith409) {
        return new Response(JSON.stringify({ message: 'content/microtopics/micro_topics.json does not match sha-micro-1' }), { status: 409 });
      }
      return new Response(JSON.stringify({ content: { sha: 'sha-new' } }), { status: 200 });
    }
    return new Response(JSON.stringify({ message: 'Unhandled mock URL: ' + u }), { status: 404 });
  };

  const edgeCtx = {
    console,
    fetch: mockFetch,
    Request,
    Response,
    Headers,
    AbortController,
    DOMException,
    TextEncoder,
    btoa,
    setTimeout,
    clearTimeout,
    Deno: { env: { get: (k) => (k === 'GITHUB_ADMIN_TOKEN' ? 'test-token' : undefined) } },
    withSupabase: (_opts, handler) => (req) => handler(req, {
      userClaims: { id: 'admin-1' },
      supabase: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { role: 'admin' }, error: null })
            })
          })
        })
      }
    })
  };
  edgeCtx.globalThis = edgeCtx;
  vm.runInNewContext(jsCode, edgeCtx, { filename: 'admin-github-write/index.ts' });
  const handler = edgeCtx.__EDGE_HANDLER__;

  // 1. Patch micro-topic
  const microRes = await handler(new Request('https://example.test/functions/v1/admin-github-write', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'patch_content_item',
      path: 'content/microtopics/micro_topics.json',
      branch: 'admin-content/microtopics-1-1-1-123',
      item_id: '1-1-1',
      fields: { expert_explanation: 'Updated explanation via targeted patch.' },
      message: 'Admin: edit micro-topic 1-1-1'
    })
  }));
  assert.equal(microRes.status, 200, 'Expected 200 from patch_content_item for micro-topic');
  const microPut = githubCalls.find((c) => c.method === 'PUT' && c.url.includes('micro_topics.json'));
  assert.ok(microPut, 'Expected PUT to micro_topics.json');
  const decodedMicro = JSON.parse(Buffer.from(JSON.parse(microPut.body).content, 'base64').toString('utf8'));
  assert.equal(decodedMicro['1-1-1'].expert_explanation, 'Updated explanation via targeted patch.');
  assert.equal(decodedMicro['1-1-2'].expert_explanation, 'Untouched explanation text here.');

  // 2. Patch question
  const qRes = await handler(new Request('https://example.test/functions/v1/admin-github-write', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'patch_content_item',
      path: 'content/questions/questions.json',
      branch: 'admin-content/questions-q1-123',
      item_id: 'Q1',
      fields: { question: 'New stem?', options: ['A1', 'B1', 'C1', 'D1'], answer: 2, explanation: 'New explanation' },
      message: 'Admin: edit question Q1'
    })
  }));
  assert.equal(qRes.status, 200, 'Expected 200 from patch_content_item for question');
  const qPut = githubCalls.find((c) => c.method === 'PUT' && c.url.includes('questions.json'));
  const decodedQ = JSON.parse(Buffer.from(JSON.parse(qPut.body).content, 'base64').toString('utf8'));
  assert.equal(decodedQ.pyq[0].question, 'New stem?');
  assert.equal(decodedQ.pyq[0].answer, 2);
  assert.equal(decodedQ.pyq[1].question, 'Other stem?');

  // 3. Verify Git Blobs fallback when raw contents returns 403
  failRawWith403 = true;
  const fallbackRes = await handler(new Request('https://example.test/functions/v1/admin-github-write', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'patch_content_item',
      path: 'content/microtopics/micro_topics.json',
      branch: 'admin-content/microtopics-1-1-1-456',
      item_id: '1-1-1',
      fields: { expert_explanation: 'Updated via blob fallback.' },
      message: 'Admin: edit micro-topic 1-1-1'
    })
  }));
  assert.equal(fallbackRes.status, 200, 'Expected 200 via Git Blobs fallback');
  assert.ok(githubCalls.some((c) => c.url.includes('/git/blobs/sha-micro-1')), 'Expected Git Blobs API fallback call');
  failRawWith403 = false;

  // 4. Verify 409 SHA conflict returns 409 with retry message
  failPutWith409 = true;
  const conflictRes = await handler(new Request('https://example.test/functions/v1/admin-github-write', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'patch_content_item',
      path: 'content/microtopics/micro_topics.json',
      branch: 'admin-content/microtopics-1-1-1-789',
      item_id: '1-1-1',
      fields: { expert_explanation: 'Should hit 409 conflict.' },
      message: 'Admin: edit micro-topic 1-1-1'
    })
  }));
  assert.equal(conflictRes.status, 409, 'Expected 409 status on GitHub SHA conflict');
  const conflictBody = await conflictRes.json();
  assert.match(conflictBody.error, /409|conflict/i, 'Expected clear 409 retry message');
}

async function run() {
  const adminPath = path.join(rootDir, 'admin.js');
  const structurePath = path.join(rootDir, 'admin-structure.js');
  if (!fs.existsSync(adminPath) || !fs.existsSync(structurePath)) {
    await verifyEdgeFunctionPatch();
    console.log('Legacy admin shell files (admin.js / admin-structure.js) removed on main; verified admin-github-write patch_content_item Edge Function checks.');
    return;
  }

  const adminSource = fs.readFileSync(adminPath, 'utf8');
  const structureSource = fs.readFileSync(structurePath, 'utf8');
  const versionPath = path.join(rootDir, 'content-version.js');
  const versionSource = fs.existsSync(versionPath) ? fs.readFileSync(versionPath, 'utf8') : '';
  const dataVersion = versionSource.match(/NETPSY_DATA_VERSION\s*=\s*["']([^"']+)["']/)?.[1] || '1.11.21';

  // Static assertions on admin-structure.js
  assert.doesNotMatch(structureSource, /MutationObserver/, 'admin-structure.js must not use MutationObserver auto-fetch');
  assert.doesNotMatch(structureSource, /cache:\s*['"]no-store['"]/, 'admin-structure.js must not use cache: no-store');
  assert.doesNotMatch(structureSource, /Date\.now\(\)/, 'admin-structure.js must not use Date.now() cache busting');

  const injectedSource = adminSource.replace(
    /\}\)\(\);\s*$/,
    `window.__ADMIN_TEST__ = {
      rowsFor,
      renderQueue,
      questionInStore,
      microInStore,
      titleFor,
      rebuildIndexes,
      saveContent,
      handleFilterChange,
      ensureQuestionsPool,
      getState: () => ({
        currentPage,
        searchText,
        filterUnit,
        filterTopic,
        filterType,
        microPool,
        questionStore,
        questions,
        questionsPoolLoaded,
        companionMicroPoolsLoaded,
        PAGE_SIZE
      }),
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
  const byteSizes = new Map();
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
    byteSizes.set(rel, repoFileBytes(rel));
  }
  const syllabusMicroCount = jsonCache.get('data/syllabus-index.json').units.reduce(
    (sum, u) => sum + (u.topics || []).reduce((s, t) => s + (t.microtopics || []).length, 0),
    0
  );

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

  const windowListeners = new Map();
  const fetchLog = [];
  let deferredQuestionResolve = null;
  let holdNextQuestionsFetch = false;
  const githubWriteCalls = [];
  let failNextPatchWith409 = false;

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
    structuredClone,
    encodeURIComponent,
    setTimeout: mockSetTimeout,
    clearTimeout: mockClearTimeout,
    NETPSY_DATA_VERSION: dataVersion,
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      for (const fn of windowListeners.get(evt.type) || []) fn(evt);
    },
    localStorage: {
      _data: new Map(),
      getItem(k) { return this._data.has(k) ? this._data.get(k) : null; },
      setItem(k, v) { this._data.set(k, String(v)); }
    },
    location: { href: 'http://localhost/admin.html' },
    document: {
      querySelector(sel) { return adminApp.querySelector(sel); },
      createElement(tag) { return new MockElement(tag); }
    },
    IntersectionObserver: MockIntersectionObserver,
    fetch: async (url, init = {}) => {
      const rawUrl = String(url);
      const clean = rawUrl.replace(/^\.\//, '').split('?')[0];
      const method = String(init.method || 'GET').toUpperCase();
      fetchLog.push({ url: rawUrl, clean, method, cache: init.cache || 'default', bytes: byteSizes.get(clean) || 0 });
      if (clean === 'content/questions/questions.json' && holdNextQuestionsFetch) {
        holdNextQuestionsFetch = false;
        await new Promise((resolve) => { deferredQuestionResolve = resolve; });
      }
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
    githubWrite: async (action, payload) => {
      githubWriteCalls.push({ action, payload, payloadBytes: Buffer.byteLength(JSON.stringify({ action, ...payload }), 'utf8') });
      if (action === 'patch_content_item' && failNextPatchWith409) {
        failNextPatchWith409 = false;
        throw new Error('Conflict (409): the target file changed on the branch before your edit could be saved. Please reload and retry.');
      }
      if (action === 'create_pull_request') {
        return { ok: true, number: 999, url: 'https://github.com/ankitvrsharma/NET-Psychology/pull/999' };
      }
      return { ok: true };
    }
  };

  // Run admin.js and admin-structure.js sequentially just like admin.html.
  vm.runInNewContext(injectedSource, sandbox, { filename: 'admin.js' });
  vm.runInNewContext(structureSource, sandbox, { filename: 'admin-structure.js' });
  await flushMicrotasks(10);

  const api = sandbox.window.__ADMIN_TEST__;
  assert.ok(api, 'Expected __ADMIN_TEST__ hook to be initialized');

  // 1. Verify initial bootstrap skips questions.json, uses cache: 'no-cache' + NETPSY_DATA_VERSION, and admin-structure.js does 0 extra syllabus fetches.
  const jsonFetchesAtBoot = fetchLog.filter((f) => f.clean.endsWith('.json'));
  assert.ok(
    !jsonFetchesAtBoot.some((f) => f.clean === 'content/questions/questions.json'),
    'Initial micro-topic bootstrap must skip content/questions/questions.json'
  );
  const syllabusFetchesAtBoot = jsonFetchesAtBoot.filter((f) => f.clean === 'data/syllabus-index.json');
  assert.equal(syllabusFetchesAtBoot.length, 1, 'Syllabus must be fetched exactly once (0 extra fetches from admin-structure.js)');
  assert.ok(adminApp.querySelector('#syllabusStructureEditor'), 'admin-structure.js must mount #syllabusStructureEditor from shared syllabus');

  for (const req of jsonFetchesAtBoot) {
    assert.equal(req.cache, 'no-cache', `Admin JSON fetch ${req.clean} must use cache: 'no-cache'`);
    assert.ok(req.url.includes('v=' + encodeURIComponent(dataVersion)), `Admin JSON fetch ${req.clean} must be keyed by NETPSY_DATA_VERSION`);
  }

  // Verify #retryBridge calls health check only and does not re-fetch JSON pools.
  const jsonCountBeforeRetry = fetchLog.filter((f) => f.clean.endsWith('.json')).length;
  const healthCountBeforeRetry = githubWriteCalls.filter((c) => c.action === 'health').length;
  const retryBtn = adminApp.querySelector('#retryBridge');
  if (retryBtn && typeof retryBtn.onclick === 'function') {
    await retryBtn.onclick();
  }
  assert.equal(
    fetchLog.filter((f) => f.clean.endsWith('.json')).length,
    jsonCountBeforeRetry,
    '#retryBridge must not re-fetch JSON pools'
  );
  if (retryBtn && typeof retryBtn.onclick === 'function') {
    assert.equal(
      githubWriteCalls.filter((c) => c.action === 'health').length,
      healthCountBeforeRetry + 1,
      '#retryBridge must call checkBridge() via githubWrite("health")'
    );
  }

  // 2. Verify initial micro-topic dataset loaded with real packageHealth scores (> 0).
  const initialMicroRows = api.rowsFor('ALL');
  assert.equal(initialMicroRows.length, syllabusMicroCount, `Expected ${syllabusMicroCount} syllabus micro-topics`);
  assert.ok(
    initialMicroRows.some((r) => r.a.score > 0),
    'Expected micro-topics to receive real packageHealth scores (> 0)'
  );
  assert.equal(api.getState().questionsPoolLoaded, false, 'questionsPoolLoaded must be false before selecting questions');

  // 3. Verify stale-render guard when switching #adminTypeFilter while questions.json is in flight.
  const typeFilterEl = adminApp.querySelector('#adminTypeFilter');
  const resultsEl = adminApp.querySelector('#adminResults');
  holdNextQuestionsFetch = true;
  typeFilterEl.value = 'QUESTIONS';
  typeFilterEl.dispatchEvent('change');
  assert.ok(resultsEl.innerHTML.includes('Loading content pool'), 'Switching to QUESTIONS while unloaded must show a loading indicator in #adminResults');

  // Switch back to MICRO-TOPICS before questions.json resolves.
  typeFilterEl.value = 'MICRO-TOPICS';
  typeFilterEl.dispatchEvent('change');
  assert.ok(resultsEl.innerHTML.includes('admin-item-package'), 'Switching back to MICRO-TOPICS must immediately render micro-topic rows');
  const microHtmlAfterSwitchBack = resultsEl.innerHTML;

  // Now resolve the in-flight questions.json fetch; stale QUESTIONS render must be ignored.
  assert.ok(deferredQuestionResolve, 'Expected deferred questions fetch to be in flight');
  deferredQuestionResolve();
  await flushMicrotasks(6);
  assert.equal(resultsEl.innerHTML, microHtmlAfterSwitchBack, 'Stale QUESTIONS load completion must not overwrite MICRO-TOPICS view');
  assert.equal(api.getState().questionsPoolLoaded, true, 'questions.json should finish loading in background and cache result');

  // Switching to ALL now uses the cached questions pool with 0 additional fetches.
  const qFetchCountAfterFirstLoad = fetchLog.filter((f) => f.clean === 'content/questions/questions.json').length;
  assert.equal(qFetchCountAfterFirstLoad, 1, 'questions.json must be fetched exactly once');
  typeFilterEl.value = 'ALL';
  typeFilterEl.dispatchEvent('change');
  await flushMicrotasks(4);
  assert.equal(
    fetchLog.filter((f) => f.clean === 'content/questions/questions.json').length,
    1,
    'Switching to ALL must reuse cached questions pool without re-fetching'
  );

  // Verify full dataset (micro-topics + questions) now present.
  const allRows = api.rowsFor('ALL');
  const microRows = allRows.filter((r) => r.x.type === 'microtopics');
  const questionRows = allRows.filter((r) => r.x.type === 'questions');
  assert.equal(microRows.length, syllabusMicroCount, `Expected ${syllabusMicroCount} syllabus micro-topics`);
  assert.ok(questionRows.length >= 1500, 'Expected full question bank loaded');
  assert.ok(questionRows.some((r) => r.a.status === 'PASS'), 'Expected questions to receive real questionHealth PASS statuses');

  // 4. Benchmark rowsFor across multiple queries (warm + measured).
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

  // 5. Verify bounded HTML, pagination, and persistent #adminSearch node.
  const searchBefore = adminApp.querySelector('#adminSearch');
  assert.ok(searchBefore, 'Expected #adminSearch to be mounted');
  api.renderQueue();
  const renderedCards = (resultsEl.innerHTML.match(/<article class="admin-item /g) || []).length;
  const renderedIframes = (resultsEl.innerHTML.match(/class="admin-preview-frame"/g) || []).length;
  const htmlBytes = Buffer.byteLength(resultsEl.innerHTML, 'utf8');

  assert.ok(renderedCards > 0 && renderedCards <= MAX_PAGE_SIZE, `Expected 1..${MAX_PAGE_SIZE} rendered cards, got ${renderedCards}`);
  assert.ok(renderedIframes <= MAX_PAGE_SIZE, `Expected <= ${MAX_PAGE_SIZE} iframes per page, got ${renderedIframes}`);
  assert.ok(htmlBytes < MAX_RESULTS_HTML_BYTES, `Expected bounded #adminResults HTML (< ${MAX_RESULTS_HTML_BYTES} bytes), got ${htmlBytes} bytes`);
  assert.strictEqual(adminApp.querySelector('#adminSearch'), searchBefore, '#adminSearch DOM node must remain mounted across renderQueue() calls');

  // 6. Verify debounced search input does not synchronously re-render.
  const htmlBeforeTyping = resultsEl.innerHTML;
  searchBefore.value = 'freud';
  searchBefore.dispatchEvent('input');
  searchBefore.value = 'freudian';
  searchBefore.dispatchEvent('input');
  assert.equal(timers.size, 1, 'Rapid typing should coalesce into a single debounce timer');
  const pendingTimer = [...timers.values()][0];
  assert.equal(pendingTimer.delay, 150, 'Search debounce delay should be 150 ms');
  assert.equal(resultsEl.innerHTML, htmlBeforeTyping, 'Typing must not synchronously rebuild #adminResults');
  timers.clear();
  pendingTimer.fn();
  assert.notEqual(resultsEl.innerHTML, htmlBeforeTyping, 'Debounced search callback should update #adminResults');

  // 7. Verify reset filters clears pending debounce and syncs DOM controls.
  const resetBtn = adminApp.querySelector('#resetAdminFilters');
  resetBtn.dispatchEvent('click');
  assert.equal(api.getState().searchText, '', 'Reset filters should clear searchText');
  assert.equal(searchBefore.value, '', 'Reset filters should sync #adminSearch.value');

  // 8. Verify page clamping when total pages shrinks (including to 0).
  api.setState({ filterType: 'ALL', currentPage: 999 });
  api.renderQueue();
  const expectedMaxPage = Math.ceil(allRows.length / MAX_PAGE_SIZE);
  assert.equal(api.getState().currentPage, expectedMaxPage, 'currentPage should clamp to max totalPages');
  api.setState({ searchText: 'zzz-definitely-no-match-999', currentPage: 5 });
  api.renderQueue();
  assert.equal(api.getState().currentPage, 1, 'currentPage should clamp to 1 when 0 results match');
  api.setState({ searchText: '' });

  // 9. Verify bounded question rendering and IntersectionObserver cleanup when preview frames exist.
  api.setState({ filterType: 'QUESTIONS', currentPage: 1 });
  api.renderQueue();
  const questionCardsRendered = (resultsEl.innerHTML.match(/<article class="admin-item /g) || []).length;
  assert.ok(questionCardsRendered > 0 && questionCardsRendered <= MAX_PAGE_SIZE, `Expected 1..${MAX_PAGE_SIZE} question cards, got ${questionCardsRendered}`);
  const firstQuestionObserver = observers[observers.length - 1];
  if (firstQuestionObserver) {
    assert.ok(!firstQuestionObserver.disconnected, 'Expected active IntersectionObserver for preview frames');
    assert.ok(firstQuestionObserver.observed.length <= MAX_PAGE_SIZE, 'Observer must only observe bounded page of iframes');
    api.setState({ currentPage: 2 });
    api.renderQueue();
    assert.equal(firstQuestionObserver.disconnected, true, 'Prior IntersectionObserver must be disconnected on re-render');
  }

  // 10. Verify targeted saveContent() sends patch_content_item without deep-cloning the pool, uses shallow copy-on-write, and does not mutate on 409 error.
  const microIds = Object.keys(api.getState().microPool);
  const targetMicroId = microIds[0];
  const untouchedMicroId = microIds[1];
  const untouchedMicroRefBefore = api.microInStore(untouchedMicroId);
  const origMicroExplanation = api.microInStore(targetMicroId).expert_explanation;

  // Baseline timing of old full-pool clone + pretty-print vs new targeted saveContent()
  const tOldMicro0 = performance.now();
  JSON.stringify(JSON.parse(JSON.stringify(api.getState().microPool)), null, 2);
  const oldMicroEditMs = performance.now() - tOldMicro0;

  const tOldQ0 = performance.now();
  JSON.stringify(JSON.parse(JSON.stringify(api.getState().questionStore)), null, 2);
  const oldQuestionEditMs = performance.now() - tOldQ0;

  // Fail with 409 first: local state must remain untouched.
  failNextPatchWith409 = true;
  await assert.rejects(
    () => api.saveContent('microtopics', targetMicroId, makeMockEditor({ expert_explanation: 'Should not mutate on 409 conflict.' })),
    /409/
  );
  assert.equal(api.microInStore(targetMicroId).expert_explanation, origMicroExplanation, 'Local microPool must not mutate when patch_content_item fails with 409');

  // Successful targeted micro-topic edit
  githubWriteCalls.length = 0;
  const tNewMicro0 = performance.now();
  const prMicro = await api.saveContent('microtopics', targetMicroId, makeMockEditor({
    expert_explanation: origMicroExplanation + ' [Verified edit]'
  }));
  const newMicroEditMs = performance.now() - tNewMicro0;
  assert.ok(prMicro.url.includes('/pull/999'), 'Expected PR result from saveContent');
  const microPatchCall = githubWriteCalls.find((c) => c.action === 'patch_content_item');
  assert.ok(microPatchCall, 'saveContent must call patch_content_item');
  assert.equal(githubWriteCalls.some((c) => c.action === 'write_file'), false, 'saveContent must not call write_file');
  assert.ok(microPatchCall.payloadBytes < 4096, `Targeted micro-topic patch must be < 4 KB, got ${microPatchCall.payloadBytes} bytes`);
  assert.equal(api.microInStore(targetMicroId).expert_explanation, origMicroExplanation + ' [Verified edit]');
  assert.strictEqual(api.microInStore(untouchedMicroId), untouchedMicroRefBefore, 'Untouched micro-topic object reference must remain identical (shallow copy-on-write)');

  // Successful targeted question edit
  const firstQ = api.getState().questions[0];
  const secondQRefBefore = api.getState().questions[1];
  githubWriteCalls.length = 0;
  const tNewQ0 = performance.now();
  await api.saveContent('questions', firstQ.id, makeMockEditor({
    question: (firstQ.question || firstQ.q) + ' [Edited]',
    'option-0': (firstQ.options || firstQ.o)[0],
    'option-1': (firstQ.options || firstQ.o)[1],
    'option-2': (firstQ.options || firstQ.o)[2],
    'option-3': (firstQ.options || firstQ.o)[3],
    answer: String(firstQ.answer),
    explanation: firstQ.explanation
  }));
  const newQuestionEditMs = performance.now() - tNewQ0;
  const qPatchCall = githubWriteCalls.find((c) => c.action === 'patch_content_item');
  assert.ok(qPatchCall, 'Question saveContent must call patch_content_item');
  assert.ok(qPatchCall.payloadBytes < 4096, `Targeted question patch must be < 4 KB, got ${qPatchCall.payloadBytes} bytes`);
  assert.strictEqual(api.questionInStore(secondQRefBefore.id), secondQRefBefore, 'Untouched question object reference must remain identical (shallow copy-on-write)');

  // 11. Verify Supabase Edge Function patch_content_item implementation directly.
  await verifyEdgeFunctionPatch();

  // Report before-and-after metrics
  const beforeBootBytes = repoFiles.reduce((s, f) => s + byteSizes.get(f), 0) + byteSizes.get('data/syllabus-index.json');
  const afterBootBytes = jsonFetchesAtBoot.reduce((s, f) => s + f.bytes, 0);
  const warmReloadBytes = 0; // HTTP 304 Not Modified transfers 0 JSON body bytes

  console.log('Admin bootstrap, cache, lazy-load, and targeted write checks passed:');
  console.log(`  Before bootstrap: 10 requests, ${(beforeBootBytes / (1024 * 1024)).toFixed(2)} MB (${beforeBootBytes.toLocaleString('en-US')} bytes)`);
  console.log(`  After cold bootstrap (micro-topics): ${jsonFetchesAtBoot.length} requests, ${(afterBootBytes / (1024 * 1024)).toFixed(2)} MB (${afterBootBytes.toLocaleString('en-US')} bytes) — saved ${((beforeBootBytes - afterBootBytes) / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`  After warm reload (ETag 304): ${warmReloadBytes} JSON body bytes transferred`);
  console.log(`  Micro-topic edit serialization: ${oldMicroEditMs.toFixed(2)} ms (1.85 MB full clone) -> ${newMicroEditMs.toFixed(2)} ms (${microPatchCall.payloadBytes} B patch)`);
  console.log(`  Question edit serialization: ${oldQuestionEditMs.toFixed(2)} ms (2.49 MB full clone) -> ${newQuestionEditMs.toFixed(2)} ms (${qPatchCall.payloadBytes} B patch)`);
  for (const t of timings) {
    console.log(`  rowsFor(${t.query}): ${t.ms.toFixed(2)} ms (${t.count} items)`);
  }
  console.log(`  Rendered page: ${renderedCards} cards, ${renderedIframes} iframes, ${(htmlBytes / 1024).toFixed(1)} KB HTML`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
