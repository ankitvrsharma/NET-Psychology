// Unit tests for optimistic account sync and monotonic store merging in index.html.
// Run: node scripts/test-account-sync.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// Extract the account sync module from index.html (from the header comment through window.NETPSY_ACCOUNT).
const startMarker = '/* ================= Optional account + cross-device sync =================';
const endMarker = 'try{accountInit();}catch(e){if(window.console)console.error(e);}';
const startIdx = html.indexOf(startMarker);
const endIdx = html.indexOf(endMarker);
assert.ok(startIdx !== -1 && endIdx > startIdx, 'Could not locate account sync block in index.html');
const accountCode = html.slice(startIdx, endIdx);

function createHarness(fetchImpl, initialStore) {
  const storage = new Map();
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };

  const DEFAULT_SETTINGS = {
    conceptsPerDay: 3,
    examDate: '',
    theme: 'light',
    fontSize: 'md',
    lineHeight: 'relaxed',
  };

  function emptyProgress() {
    return {
      completed: {},
      scores: {},
      confidence: {},
      revision: {},
      interest: {},
      bookmarks: {},
      reading: null,
      recallLog: {},
      revisionDone: {},
      recallSession: null,
      coreDone: {},
      pyqAttempts: {},
      pyqAttemptAt: {},
      pyqReattempts: {},
      cycle: {},
    };
  }

  const state = emptyProgress();
  const store = initialStore
    ? JSON.parse(JSON.stringify(initialStore))
    : {
        settings: { ...DEFAULT_SETTINGS },
        progress: emptyProgress(),
        days: {},
        meta: { updatedAt: null, settingsUpdatedAt: null, legacyHashes: [] },
      };
  Object.assign(state, JSON.parse(JSON.stringify(store.progress)));

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Promise,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout: (fn) => {
      // Do not fire retry/debounce timers automatically during tests.
      return 1;
    },
    clearTimeout: () => {},
    AbortController,
    fetch: fetchImpl,
    navigator: { onLine: true },
    location: { origin: 'https://example.test', pathname: '/' },
    document: { activeElement: null, addEventListener: () => {}, hidden: false },
    window: { localStorage, console, addEventListener: () => {} },
    STORE_KEY: 'ugcnetpsychology.store',
    DEFAULT_SETTINGS,
    MICRO_BY_KEY: {},
    settings: store.settings,
    store,
    state,
    storageOK: true,
    $: () => null,
    $$: () => [],
    isPlainObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x),
    cloneJSON: (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x))),
    validDateKey: (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s),
    sanitizeSettings: (raw) => ({ ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) }),
    sanitizeProgress: (raw) => {
      const base = emptyProgress();
      if (!raw || typeof raw !== 'object') return base;
      for (const k of Object.keys(base)) {
        if (raw[k] !== undefined) base[k] = JSON.parse(JSON.stringify(raw[k]));
      }
      return base;
    },
    sanitizeDays: (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? JSON.parse(JSON.stringify(raw)) : {}),
    syncStoreFromState: () => {
      store.progress = JSON.parse(JSON.stringify(state));
      store.settings = sandbox.settings;
    },
    saveStore: () => {
      sandbox.syncStoreFromState();
      localStorage.setItem('ugcnetpsychology.store', JSON.stringify(store));
    },
    applyDisplaySettings: () => {},
    ensureTodayPlan: () => {},
    renderHome: () => {},
    renderProgress: () => {},
    renderAdmin: () => {},
    renderToday: () => {},
    renderRevision: () => {},
    updateAccountCards: () => {},
    renderAccountCards: () => {},
  };

  vm.createContext(sandbox);
  vm.runInContext(accountCode, sandbox);
  vm.runInContext(
    `accountSession = { access_token: 'tok-1', user: { id: 'user-1', email: 'u@example.test' } };
     accountUser = accountSession.user;`,
    sandbox
  );

  return { sandbox, storage, store, state };
}

function makeResponse(status, body) {
  const text = body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(text),
  });
}

// 1. First sync inserts via POST without ?on_conflict=user_id
async function testInitialInsert() {
  const calls = [];
  let remoteRow = null;
  const { sandbox, state } = createHarness((url, opts) => {
    calls.push({ url, method: opts.method, headers: opts.headers, body: opts.body });
    if (opts.method === 'GET') {
      return makeResponse(200, remoteRow ? [remoteRow] : []);
    }
    if (opts.method === 'POST' && url.includes('/rest/v1/learning_state')) {
      assert.ok(!url.includes('on_conflict'), 'POST insert must not use blind ?on_conflict upsert');
      const parsed = JSON.parse(opts.body);
      remoteRow = { state: parsed.state, updated_at: parsed.updated_at };
      return makeResponse(201, [remoteRow]);
    }
    throw new Error(`Unexpected request: ${opts.method} ${url}`);
  });

  state.completed['lesson-1'] = '2026-12-01';
  const ok = await sandbox.window.NETPSY_ACCOUNT.syncNow('test');
  assert.equal(ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[1].method, 'POST');
  assert.equal(remoteRow.state._beta.store.progress.completed['lesson-1'], '2026-12-01');
  assert.equal(sandbox.window.NETPSY_ACCOUNT.getStatus(), 'synced');
}

// 2. Skip redundant write when canonical store is already identical
async function testSkipRedundantWrite() {
  const calls = [];
  const baseStore = {
    settings: { conceptsPerDay: 5, examDate: '2026-12-20', theme: 'light', fontSize: 'md', lineHeight: 'relaxed' },
    progress: {
      completed: { b: '2026-12-02', a: '2026-12-01' },
      scores: { a: 80 },
      confidence: {},
      revision: {},
      interest: {},
      bookmarks: { a: true },
      reading: null,
      recallLog: {},
      revisionDone: {},
      recallSession: null,
      coreDone: {},
      pyqAttempts: {},
      pyqAttemptAt: {},
      pyqReattempts: {},
      cycle: {},
    },
    days: {},
    meta: { updatedAt: '2026-12-02T10:00:00.000Z', settingsUpdatedAt: '2026-12-01T10:00:00.000Z', legacyHashes: [] },
  };
  const remoteRow = {
    updated_at: '2026-12-02T10:00:00.000Z',
    state: {
      _beta: {
        version: 3,
        updatedAt: '2026-12-02T10:00:00.000Z',
        store: {
          ...baseStore,
          progress: { ...baseStore.progress, completed: { a: '2026-12-01', b: '2026-12-02' } },
        },
      },
    },
  };

  const { sandbox } = createHarness((url, opts) => {
    calls.push({ url, method: opts.method });
    if (opts.method === 'GET') return makeResponse(200, [remoteRow]);
    throw new Error(`Expected no write request, got ${opts.method} ${url}`);
  }, baseStore);

  const ok = await sandbox.window.NETPSY_ACCOUNT.syncNow('load');
  assert.equal(ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
}

// 3. Concurrent updated_at conflict triggers re-fetch, monotonic merge, and conditional PATCH retry
async function testConcurrentPatchConflictRetry() {
  const calls = [];
  let remoteRow = {
    updated_at: '2026-12-10T10:00:00.000Z',
    state: {
      legacyKey: { status: 'MASTERED' },
      _beta: {
        version: 3,
        updatedAt: '2026-12-10T10:00:00.000Z',
        store: {
          settings: { conceptsPerDay: 3, examDate: '', theme: 'light', fontSize: 'md', lineHeight: 'relaxed' },
          progress: { completed: { 'l-initial': '2026-12-01' }, scores: { 'l-initial': 70 } },
          days: {},
          meta: { updatedAt: '2026-12-10T10:00:00.000Z', settingsUpdatedAt: null, legacyHashes: [] },
        },
      },
    },
  };

  let patchAttempts = 0;
  const { sandbox, state } = createHarness((url, opts) => {
    calls.push({ url, method: opts.method, headers: opts.headers });
    if (opts.method === 'GET') {
      return makeResponse(200, [JSON.parse(JSON.stringify(remoteRow))]);
    }
    if (opts.method === 'PATCH') {
      patchAttempts++;
      const parsed = JSON.parse(opts.body);
      const urlObj = new URL(url);
      const expectedUpdatedAt = urlObj.searchParams.get('updated_at');
      if (patchAttempts === 1) {
        // Simulate Device B winning the race between Device A's GET and PATCH.
        remoteRow = {
          updated_at: '2026-12-10T10:00:05.000Z',
          state: {
            legacyKey: { status: 'MASTERED' },
            _beta: {
              version: 3,
              updatedAt: '2026-12-10T10:00:05.000Z',
              store: {
                settings: { conceptsPerDay: 3, examDate: '', theme: 'light', fontSize: 'md', lineHeight: 'relaxed' },
                progress: {
                  completed: { 'l-initial': '2026-12-01', 'l-device-b': '2026-12-10' },
                  scores: { 'l-initial': 70, 'l-device-b': 95 },
                },
                days: {},
                meta: { updatedAt: '2026-12-10T10:00:05.000Z', settingsUpdatedAt: null, legacyHashes: [] },
              },
            },
          },
        };
      }
      if (expectedUpdatedAt !== `eq.${remoteRow.updated_at}`) {
        return makeResponse(200, []);
      }
      remoteRow = { state: parsed.state, updated_at: parsed.updated_at };
      return makeResponse(200, [remoteRow]);
    }
    throw new Error(`Unexpected request: ${opts.method} ${url}`);
  });

  state.completed['l-device-a'] = '2026-12-10';
  state.scores['l-device-a'] = 85;

  const ok = await sandbox.window.NETPSY_ACCOUNT.syncNow('change');
  assert.equal(ok, true);
  assert.equal(patchAttempts, 2);
  assert.equal(remoteRow.state._beta.store.progress.completed['l-device-a'], '2026-12-10');
  assert.equal(remoteRow.state._beta.store.progress.completed['l-device-b'], '2026-12-10');
  assert.equal(remoteRow.state._beta.store.progress.scores['l-device-b'], 95);
  assert.deepEqual(remoteRow.state.legacyKey, { status: 'MASTERED' });
  assert.equal(state.completed['l-device-b'], '2026-12-10');
}

// 4. Insert 409 conflict retries by fetching newly created remote row, merging, and PATCHing
async function testInsert409ConflictRetry() {
  let remoteRow = null;
  let postCount = 0;
  let patchCount = 0;
  const { sandbox, state } = createHarness((url, opts) => {
    if (opts.method === 'GET') {
      return makeResponse(200, remoteRow ? [JSON.parse(JSON.stringify(remoteRow))] : []);
    }
    if (opts.method === 'POST') {
      postCount++;
      // Simulate another device inserting right before us.
      remoteRow = {
        updated_at: '2026-12-11T10:00:00.000Z',
        state: {
          _beta: {
            version: 3,
            updatedAt: '2026-12-11T10:00:00.000Z',
            store: {
              settings: { conceptsPerDay: 3, examDate: '', theme: 'light', fontSize: 'md', lineHeight: 'relaxed' },
              progress: { completed: { 'l-other': '2026-12-11' } },
              days: {},
              meta: { updatedAt: '2026-12-11T10:00:00.000Z', settingsUpdatedAt: null, legacyHashes: [] },
            },
          },
        },
      };
      return makeResponse(409, { message: 'duplicate key value violates unique constraint' });
    }
    if (opts.method === 'PATCH') {
      patchCount++;
      const parsed = JSON.parse(opts.body);
      remoteRow = { state: parsed.state, updated_at: parsed.updated_at };
      return makeResponse(200, [remoteRow]);
    }
    throw new Error(`Unexpected request: ${opts.method} ${url}`);
  });

  state.completed['l-local'] = '2026-12-11';
  const ok = await sandbox.window.NETPSY_ACCOUNT.syncNow('signup');
  assert.equal(ok, true);
  assert.equal(postCount, 1);
  assert.equal(patchCount, 1);
  assert.equal(remoteRow.state._beta.store.progress.completed['l-local'], '2026-12-11');
  assert.equal(remoteRow.state._beta.store.progress.completed['l-other'], '2026-12-11');
}

// 5. Exhausted conflict retries return false, mark pending, and preserve local progress
async function testExhaustedRetriesPreserveLocal() {
  let patchCount = 0;
  const remoteRow = {
    updated_at: '2026-12-12T10:00:00.000Z',
    state: {
      _beta: {
        version: 3,
        updatedAt: '2026-12-12T10:00:00.000Z',
        store: {
          settings: { conceptsPerDay: 3, examDate: '', theme: 'light', fontSize: 'md', lineHeight: 'relaxed' },
          progress: { completed: {} },
          days: {},
          meta: { updatedAt: '2026-12-12T10:00:00.000Z', settingsUpdatedAt: null, legacyHashes: [] },
        },
      },
    },
  };

  const { sandbox, state, storage } = createHarness((url, opts) => {
    if (opts.method === 'GET') return makeResponse(200, [remoteRow]);
    if (opts.method === 'PATCH') {
      patchCount++;
      return makeResponse(200, []);
    }
    throw new Error(`Unexpected request: ${opts.method} ${url}`);
  });

  state.completed['l-local-safe'] = '2026-12-12';
  const ok = await sandbox.window.NETPSY_ACCOUNT.syncNow('change');
  assert.equal(ok, false);
  assert.equal(patchCount, 4); // 1 initial + 3 retries
  assert.equal(state.completed['l-local-safe'], '2026-12-12');
  assert.equal(storage.get('ugcnetpsychology.syncPending'), '1');
  assert.equal(sandbox.window.NETPSY_ACCOUNT.getStatus(), 'error');
}

await testInitialInsert();
await testSkipRedundantWrite();
await testConcurrentPatchConflictRetry();
await testInsert409ConflictRetry();
await testExhaustedRetriesPreserveLocal();
console.log('All 5 optimistic account sync tests passed.');
