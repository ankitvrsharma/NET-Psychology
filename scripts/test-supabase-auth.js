'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const AUTH_SCRIPT_PATH = path.resolve(__dirname, '../app/supabase-auth.js');
const AUTH_SOURCE = fs.readFileSync(AUTH_SCRIPT_PATH, 'utf8');

class MockStorage {
  constructor(initial = {}) {
    this._map = new Map(Object.entries(initial));
  }
  getItem(k) {
    return this._map.has(String(k)) ? this._map.get(String(k)) : null;
  }
  setItem(k, v) {
    this._map.set(String(k), String(v));
  }
  removeItem(k) {
    this._map.delete(String(k));
  }
  clear() {
    this._map.clear();
  }
}

function createHarness({
  initialStorage = {},
  fetchImpl,
  publishableKey = 'test-publishable-key',
  href = 'https://example.test/index.html',
  throwOnStateWrite = false,
} = {}) {
  class Storage {}
  Storage.prototype.getItem = MockStorage.prototype.getItem;
  Storage.prototype.setItem = function (k, v) {
    if (throwOnStateWrite && String(k) === 'netPsychProgress') {
      throw new Error('QuotaExceededError');
    }
    return MockStorage.prototype.setItem.call(this, k, v);
  };
  Storage.prototype.removeItem = MockStorage.prototype.removeItem;
  Storage.prototype.clear = MockStorage.prototype.clear;

  const localStorage = Object.create(Storage.prototype);
  localStorage._map = new Map(Object.entries(initialStorage));

  const events = [];
  const timers = [];
  let nextTimerId = 1;

  function mockSetTimeout(fn, delay) {
    const id = nextTimerId++;
    timers.push({ id, fn, delay, cleared: false });
    return id;
  }

  function mockClearTimeout(id) {
    const t = timers.find(item => item.id === id);
    if (t) t.cleared = true;
  }

  async function flushTimers() {
    const pending = timers.filter(t => !t.cleared && !t.ran);
    for (const t of pending) {
      t.ran = true;
      await t.fn();
    }
  }

  class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  const fetchLog = [];
  let activeInFlight = 0;
  let currentWave = 0;
  let waveId = 0;

  async function trackedFetch(url, options = {}) {
    const parsedUrl = new URL(url);
    const route = parsedUrl.pathname + parsedUrl.search;
    const method = (options.method || 'GET').toUpperCase();
    if (activeInFlight === 0) {
      waveId += 1;
      currentWave = waveId;
    }
    activeInFlight += 1;
    const entry = {
      method,
      route,
      wave: currentWave,
      concurrentAtStart: activeInFlight,
      headers: options.headers || {},
      body: options.body || null,
    };
    fetchLog.push(entry);
    try {
      return await fetchImpl(route, options, entry);
    } finally {
      activeInFlight -= 1;
    }
  }

  const windowObj = {
    NETPSY_SUPABASE_CONFIG: { publishableKey },
    location: { href },
    dispatchEvent(ev) {
      events.push(ev);
    },
  };

  const sandbox = {
    window: windowObj,
    Storage,
    localStorage,
    CustomEvent,
    URL,
    AbortController,
    fetch: trackedFetch,
    setTimeout: mockSetTimeout,
    clearTimeout: mockClearTimeout,
    Promise,
    JSON,
    Date,
    Set,
    Object,
    Array,
    Error,
    encodeURIComponent,
    console,
  };

  vm.createContext(sandbox);
  vm.runInContext(AUTH_SOURCE, sandbox, { filename: 'app/supabase-auth.js' });

  return {
    auth: windowObj.NETPSY_AUTH,
    localStorage,
    Storage,
    events,
    fetchLog,
    timers,
    flushTimers,
    countWaves(entries = fetchLog) {
      return new Set(entries.map(e => e.wave)).size;
    },
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return body === null || body === undefined ? '' : JSON.stringify(body);
    },
  };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function tick(n = 6) {
  for (let i = 0; i < n; i++) {
    await new Promise(r => setImmediate(r));
  }
}

async function runBenchmarkScenario(name, setup) {
  const harness = setup();
  await harness.auth.ready;
  const readyCalls = harness.fetchLog.slice();
  const readyWaves = harness.countWaves(readyCalls);
  await tick(10);
  await harness.flushTimers();
  await tick(10);
  const allCalls = harness.fetchLog.slice();
  const totalWaves = harness.countWaves(allCalls);
  const stateWrites = allCalls.filter(
    c => (c.method === 'POST' || c.method === 'PATCH') && c.route.startsWith('/rest/v1/learning_state')
  ).length;
  return {
    scenario: name,
    hopsBeforeReady: readyWaves,
    requestsBeforeReady: readyCalls.length,
    totalHops: totalWaves,
    totalRequests: allCalls.length,
    stateWrites,
    routes: allCalls.map(c => `[wave ${c.wave}] ${c.method} ${c.route}`),
  };
}

async function runBenchmarks() {
  const results = [];

  // 1. Valid token
  results.push(
    await runBenchmarkScenario('valid_token', () =>
      createHarness({
        initialStorage: {
          netPsychSupabaseSession: JSON.stringify({
            access_token: 'valid-tok',
            refresh_token: 'ref-tok',
            user: { id: 'u1', email: 'a@test.com' },
          }),
          netPsychProgress: JSON.stringify({ topic1: { done: true } }),
        },
        fetchImpl: async (route, options) => {
          await tick(1);
          if (route === '/auth/v1/user') return jsonResponse({ id: 'u1', email: 'a@test.com' });
          if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'admin', display_name: 'Admin' }]);
          if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
            return jsonResponse([{ state: { topic1: { done: true } }, updated_at: '2026-01-01T00:00:00Z' }]);
          }
          if (route.startsWith('/rest/v1/learning_state') && options.method === 'POST') return jsonResponse(null, 201);
          throw new Error('Unexpected route: ' + route);
        },
      })
    )
  );

  // 2. Expired token (refresh returns session.user)
  results.push(
    await runBenchmarkScenario('expired_token', () =>
      createHarness({
        initialStorage: {
          netPsychSupabaseSession: JSON.stringify({
            access_token: 'expired-tok',
            refresh_token: 'ref-tok',
            user: { id: 'u1', email: 'a@test.com' },
          }),
          netPsychProgress: JSON.stringify({ topic1: { done: true } }),
        },
        fetchImpl: async (route, options) => {
          await tick(1);
          if (route === '/auth/v1/user') {
            if (options.headers.Authorization === 'Bearer expired-tok') {
              return jsonResponse({ msg: 'JWT expired' }, 401);
            }
            return jsonResponse({ id: 'u1', email: 'a@test.com' });
          }
          if (route === '/auth/v1/token?grant_type=refresh_token') {
            return jsonResponse({
              access_token: 'fresh-tok',
              refresh_token: 'ref-tok-2',
              user: { id: 'u1', email: 'a@test.com' },
            });
          }
          if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
          if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
            return jsonResponse([{ state: { topic1: { done: true } }, updated_at: '2026-01-01T00:00:00Z' }]);
          }
          if (route.startsWith('/rest/v1/learning_state') && options.method === 'POST') return jsonResponse(null, 201);
          throw new Error('Unexpected route: ' + route);
        },
      })
    )
  );

  // 3. Reordered state keys (e.g. Postgres jsonb key ordering vs local key ordering)
  results.push(
    await runBenchmarkScenario('reordered_state_keys', () =>
      createHarness({
        initialStorage: {
          netPsychSupabaseSession: JSON.stringify({
            access_token: 'valid-tok',
            refresh_token: 'ref-tok',
            user: { id: 'u1', email: 'a@test.com' },
          }),
          netPsychProgress: JSON.stringify({
            b: { y: 2, x: 1 },
            a: 1,
            _practiceHistory: [{ score: 8, id: 'q1' }],
          }),
        },
        fetchImpl: async (route, options) => {
          await tick(1);
          if (route === '/auth/v1/user') return jsonResponse({ id: 'u1', email: 'a@test.com' });
          if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
          if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
            return jsonResponse([
              {
                state: {
                  a: 1,
                  b: { x: 1, y: 2 },
                  _practiceHistory: [{ id: 'q1', score: 8 }],
                },
                updated_at: '2026-01-01T00:00:00Z',
              },
            ]);
          }
          if (route.startsWith('/rest/v1/learning_state') && options.method === 'POST') return jsonResponse(null, 201);
          throw new Error('Unexpected route: ' + route);
        },
      })
    )
  );

  return results;
}

async function runTests() {
  const tests = [];
  function test(name, fn) {
    tests.push({ name, fn });
  }

  test('valid token resolves NETPSY_AUTH.ready in 2 sequential hops with parallel profile & state dispatch', async () => {
    const profileDef = deferred();
    const stateDef = deferred();

    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'valid-tok',
          refresh_token: 'ref-tok',
          user: { id: 'u1', email: 'admin@test.com' },
        }),
        netPsychProgress: JSON.stringify({ u1t1: { learned: true } }),
      },
      fetchImpl: async (route, options) => {
        if (route === '/auth/v1/user') {
          await tick(1);
          return jsonResponse({ id: 'u1', email: 'admin@test.com' });
        }
        if (route.startsWith('/rest/v1/profiles')) return profileDef.promise;
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return stateDef.promise;
        }
        throw new Error('Unexpected fetch: ' + (options.method || 'GET') + ' ' + route);
      },
    });

    await tick(6);
    const profileReq = h.fetchLog.find(c => c.route.startsWith('/rest/v1/profiles'));
    const stateReq = h.fetchLog.find(c => c.route.startsWith('/rest/v1/learning_state'));
    assert.ok(profileReq, 'loadProfile should be dispatched');
    assert.ok(stateReq, 'loadRemoteState should be dispatched in parallel');
    assert.equal(profileReq.wave, 2, 'loadProfile should run in wave 2');
    assert.equal(stateReq.wave, 2, 'loadRemoteState should run in the same wave 2 as loadProfile');

    // Resolve profile while learning_state is still pending -> ready must resolve immediately
    profileDef.resolve(jsonResponse([{ id: 'u1', role: 'admin', display_name: 'Owner' }]));
    const readyResult = await h.auth.ready;
    assert.equal(readyResult.user.id, 'u1');
    assert.equal(readyResult.profile.role, 'admin');
    assert.equal(h.auth.isAdmin(), true);
    assert.equal(h.countWaves(), 2, 'NETPSY_AUTH.ready must resolve in 2 sequential hops');

    // Finish background state load with identical state -> no POST write and no scheduled sync timer
    stateDef.resolve(jsonResponse([{ state: { u1t1: { learned: true } } }]));
    await tick(6);
    const scheduled = h.timers.filter(t => !t.cleared);
    assert.equal(scheduled.length, 0, 'hydration must use unwrapped setItem and not schedule sync');
    await h.flushTimers();
    assert.equal(
      h.fetchLog.filter(c => c.method === 'POST').length,
      0,
      'no POST /rest/v1/learning_state when merged state equals remote'
    );
  });

  test('expired token reuses refresh session.user without redundant /auth/v1/user fetch', async () => {
    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'expired-tok',
          refresh_token: 'ref-tok',
          user: { id: 'u1', email: 'u@test.com' },
        }),
      },
      fetchImpl: async (route, options) => {
        await tick(1);
        if (route === '/auth/v1/user') {
          if (options.headers.Authorization === 'Bearer expired-tok') {
            return jsonResponse({ msg: 'expired' }, 401);
          }
          throw new Error('Redundant GET /auth/v1/user after refresh should not be called');
        }
        if (route === '/auth/v1/token?grant_type=refresh_token') {
          return jsonResponse({
            access_token: 'new-tok',
            refresh_token: 'ref-tok-2',
            user: { id: 'u1', email: 'u@test.com' },
          });
        }
        if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
        if (route.startsWith('/rest/v1/learning_state')) return jsonResponse([]);
        throw new Error('Unexpected route: ' + route);
      },
    });

    const res = await h.auth.ready;
    assert.equal(res.user.id, 'u1');
    assert.equal(res.profile.role, 'learner');
    const userFetches = h.fetchLog.filter(c => c.route === '/auth/v1/user');
    assert.equal(userFetches.length, 1, 'only the initial /auth/v1/user check should run');
    assert.equal(h.countWaves(), 3, 'expired token startup should take 3 sequential hops');
  });

  test('expired token falls back to GET /auth/v1/user when refresh payload omits session.user', async () => {
    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'expired-tok',
          refresh_token: 'ref-tok',
          user: { id: 'u1', email: 'u@test.com' },
        }),
      },
      fetchImpl: async (route, options) => {
        await tick(1);
        if (route === '/auth/v1/user') {
          if (options.headers.Authorization === 'Bearer expired-tok') {
            return jsonResponse({ msg: 'expired' }, 401);
          }
          return jsonResponse({ id: 'u1', email: 'u@test.com' });
        }
        if (route === '/auth/v1/token?grant_type=refresh_token') {
          return jsonResponse({ access_token: 'new-tok', refresh_token: 'ref-tok-2' });
        }
        if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
        if (route.startsWith('/rest/v1/learning_state')) return jsonResponse([]);
        throw new Error('Unexpected route: ' + route);
      },
    });

    const res = await h.auth.ready;
    assert.equal(res.user.id, 'u1');
    const userFetches = h.fetchLog.filter(c => c.route === '/auth/v1/user');
    assert.equal(userFetches.length, 2, 'fallback GET /auth/v1/user must run when refresh omits user');
  });

  test('deepEqual skips syncState for reordered keys and nested _practiceHistory objects', async () => {
    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'valid-tok',
          user: { id: 'u1' },
        }),
        netPsychProgress: JSON.stringify({
          z: { b: 2, a: 1 },
          a: 1,
          _practiceHistory: [{ ts: 100, q: 'q1', ok: true }],
        }),
      },
      fetchImpl: async (route, options) => {
        await tick(1);
        if (route === '/auth/v1/user') return jsonResponse({ id: 'u1' });
        if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return jsonResponse([
            {
              state: {
                a: 1,
                z: { a: 1, b: 2 },
                _practiceHistory: [{ ok: true, q: 'q1', ts: 100 }],
              },
            },
          ]);
        }
        throw new Error('Unexpected write: ' + options.method + ' ' + route);
      },
    });

    await h.auth.ready;
    await tick(10);
    await h.flushTimers();
    assert.equal(
      h.fetchLog.filter(c => c.method === 'POST').length,
      0,
      'reordered keys must not trigger POST /rest/v1/learning_state'
    );
  });

  test('actual local state delta triggers syncState and subsequent learner writes remain debounced', async () => {
    let remoteRow = { state: { topic1: { done: true } }, updated_at: '2026-01-01T00:00:00.000Z' };
    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'valid-tok',
          user: { id: 'u1' },
        }),
        netPsychProgress: JSON.stringify({ topic1: { done: true }, topic2: { done: true } }),
      },
      fetchImpl: async (route, options) => {
        await tick(1);
        if (route === '/auth/v1/user') return jsonResponse({ id: 'u1' });
        if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return jsonResponse([remoteRow]);
        }
        if (route.startsWith('/rest/v1/learning_state') && options.method === 'PATCH') {
          const parsed = JSON.parse(options.body);
          remoteRow = { state: parsed.state, updated_at: parsed.updated_at };
          return jsonResponse([remoteRow], 200);
        }
        throw new Error('Unexpected route: ' + (options.method || 'GET') + ' ' + route);
      },
    });

    await h.auth.ready;
    await tick(10);
    const initialWrites = h.fetchLog.filter(c => c.method === 'PATCH' && c.route.startsWith('/rest/v1/learning_state'));
    assert.equal(initialWrites.length, 1, 'local delta must sync once to remote via conditional PATCH');
    assert.ok(initialWrites[0].route.includes('updated_at=eq.'), 'PATCH must include optimistic updated_at filter');

    // Now simulate learner progress write via localStorage.setItem
    h.localStorage.setItem('netPsychProgress', JSON.stringify({ topic1: { done: true }, topic2: { done: true }, topic3: { done: true } }));
    const activeTimers = h.timers.filter(t => !t.cleared && !t.ran);
    assert.equal(activeTimers.length, 1, 'learner setItem must schedule debounced sync');
    assert.equal(activeTimers[0].delay, 1000);
    await h.flushTimers();
    await tick(6);
    const totalWrites = h.fetchLog.filter(c => c.method === 'PATCH' && c.route.startsWith('/rest/v1/learning_state'));
    assert.equal(totalWrites.length, 2, 'debounced learner write must PATCH updated state');
  });

  test('syncState detects concurrent remote write via updated_at, re-fetches, merges, and persists combined state', async () => {
    let remoteRow = {
      state: { '1-1-1': { status: 'LEARNING', started: true, last: '2026-06-01T10:00:00.000Z' } },
      updated_at: '2026-06-01T10:00:00.000Z',
    };
    let patchAttempts = 0;

    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'valid-tok',
          user: { id: 'u1' },
        }),
        netPsychProgress: JSON.stringify({
          '1-1-1': { status: 'LEARNING', started: true, last: '2026-06-01T10:00:00.000Z' },
        }),
      },
      fetchImpl: async (route, options) => {
        await tick(1);
        if (route === '/auth/v1/user') return jsonResponse({ id: 'u1' });
        if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return jsonResponse([{ state: JSON.parse(JSON.stringify(remoteRow.state)), updated_at: remoteRow.updated_at }]);
        }
        if (route.startsWith('/rest/v1/learning_state') && options.method === 'PATCH') {
          patchAttempts += 1;
          const expectedTs = new URL('https://x.test' + route).searchParams.get('updated_at');
          if (patchAttempts === 1) {
            // Simulate another device writing between GET and PATCH
            remoteRow = {
              state: {
                '1-1-1': { status: 'LEARNING', started: true, last: '2026-06-01T10:00:00.000Z' },
                '2-1-1': { status: 'MASTERED', started: true, revisionCount: 2, next: null, nextInterval: null },
              },
              updated_at: '2026-06-01T10:05:00.000Z',
            };
          }
          if (expectedTs !== 'eq.' + remoteRow.updated_at) {
            return jsonResponse([], 200);
          }
          const parsed = JSON.parse(options.body);
          remoteRow = { state: parsed.state, updated_at: parsed.updated_at };
          return jsonResponse([remoteRow], 200);
        }
        throw new Error('Unexpected route: ' + (options.method || 'GET') + ' ' + route);
      },
    });

    await h.auth.ready;
    await tick(10);

    // Local device records progress on 1-1-2
    h.localStorage.setItem(
      'netPsychProgress',
      JSON.stringify({
        '1-1-1': { status: 'LEARNING', started: true, last: '2026-06-01T10:00:00.000Z' },
        '1-1-2': { status: 'RETENTION', started: true, revisionCount: 1, lastRevision: '2026-06-01T10:06:00.000Z' },
      })
    );

    const ok = await h.auth.syncState();
    assert.equal(ok, true, 'syncState should succeed after retrying conflict');
    assert.equal(patchAttempts, 2, 'first PATCH should conflict and second PATCH should succeed');
    assert.equal(remoteRow.state['1-1-2'].status, 'RETENTION', 'local update preserved in remote');
    assert.equal(remoteRow.state['2-1-1'].status, 'MASTERED', 'concurrent remote update preserved without overwrite');

    const localAfter = JSON.parse(h.localStorage.getItem('netPsychProgress'));
    assert.equal(localAfter['2-1-1'].status, 'MASTERED', 'merged remote state written back to localStorage');
    assert.equal(localAfter['1-1-2'].status, 'RETENTION', 'local state preserved in localStorage');
  });

  test('syncState returns false and keeps localStorage intact when conflict retries exhaust', async () => {
    let patchAttempts = 0;
    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'valid-tok',
          user: { id: 'u1' },
        }),
        netPsychProgress: JSON.stringify({ '1-1-1': { status: 'LEARNING', started: true } }),
      },
      fetchImpl: async (route, options) => {
        await tick(1);
        if (route === '/auth/v1/user') return jsonResponse({ id: 'u1' });
        if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return jsonResponse([{ state: { '1-1-1': { status: 'NEW' } }, updated_at: '2026-06-01T00:00:00.000Z' }]);
        }
        if (route.startsWith('/rest/v1/learning_state') && options.method === 'PATCH') {
          patchAttempts += 1;
          return jsonResponse([], 200); // always conflict
        }
        throw new Error('Unexpected route: ' + route);
      },
    });

    await h.auth.ready;
    await tick(10);
    patchAttempts = 0;

    const ok = await h.auth.syncState();
    assert.equal(ok, false, 'syncState must return false after exhausting retries');
    assert.equal(patchAttempts, 4, 'syncState must try initial write plus 3 conflict retries');
    const localAfter = JSON.parse(h.localStorage.getItem('netPsychProgress'));
    assert.equal(localAfter['1-1-1'].status, 'LEARNING', 'local progress must remain intact on failure');
  });

  test('syncState retries on 409 insert conflict and keeps netPsychActiveRecallDraft keys local', async () => {
    let remoteRow = null;
    let postAttempts = 0;
    let patchAttempts = 0;

    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'valid-tok',
          user: { id: 'u1' },
        }),
        netPsychProgress: JSON.stringify({ '1-1-1': { status: 'LEARNING', started: true } }),
        'netPsychActiveRecallDraft:1-1-1': JSON.stringify({ draft: 'local tab only' }),
      },
      fetchImpl: async (route, options) => {
        await tick(1);
        if (route === '/auth/v1/user') return jsonResponse({ id: 'u1' });
        if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return jsonResponse(remoteRow ? [remoteRow] : []);
        }
        if (route.startsWith('/rest/v1/learning_state') && options.method === 'POST') {
          postAttempts += 1;
          // Another device inserted the row first
          remoteRow = {
            state: { '3-1-1': { status: 'RETENTION', started: true, revisionCount: 1 } },
            updated_at: '2026-06-01T12:00:00.000Z',
          };
          return jsonResponse({ message: 'duplicate key value violates unique constraint' }, 409);
        }
        if (route.startsWith('/rest/v1/learning_state') && options.method === 'PATCH') {
          patchAttempts += 1;
          const parsed = JSON.parse(options.body);
          remoteRow = { state: parsed.state, updated_at: parsed.updated_at };
          return jsonResponse([remoteRow], 200);
        }
        throw new Error('Unexpected route: ' + (options.method || 'GET') + ' ' + route);
      },
    });

    await h.auth.ready;
    await tick(15);

    assert.equal(postAttempts, 1, 'initial insert should hit 409');
    assert.equal(patchAttempts, 1, 'retry after 409 should merge and PATCH');
    assert.equal(remoteRow.state['1-1-1'].status, 'LEARNING', 'local record preserved');
    assert.equal(remoteRow.state['3-1-1'].status, 'RETENTION', 'concurrently inserted remote record preserved');
    assert.equal(remoteRow.state._pathway, undefined, 'active recall drafts must never be synced in _pathway');

    // Writing an active recall draft must not schedule a sync timer
    const beforeTimers = h.timers.length;
    h.localStorage.setItem('netPsychActiveRecallDraft:1-1-1', JSON.stringify({ draft: 'updated draft' }));
    assert.equal(h.timers.length, beforeTimers, 'netPsychActiveRecallDraft:* writes must stay local');
  });

  test('signOut while loadRemoteState is in flight aborts hydration write and syncState', async () => {
    const stateDef = deferred();
    const h = createHarness({
      initialStorage: {
        netPsychSupabaseSession: JSON.stringify({
          access_token: 'valid-tok',
          user: { id: 'u1' },
        }),
        netPsychProgress: JSON.stringify({ localOnly: 1 }),
      },
      fetchImpl: async (route, options) => {
        if (route === '/auth/v1/user') {
          await tick(1);
          return jsonResponse({ id: 'u1' });
        }
        if (route.startsWith('/rest/v1/profiles')) {
          await tick(1);
          return jsonResponse([{ id: 'u1', role: 'learner' }]);
        }
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return stateDef.promise;
        }
        if (route === '/auth/v1/logout') return jsonResponse(null, 204);
        throw new Error('Unexpected fetch after signOut: ' + options.method + ' ' + route);
      },
    });

    await h.auth.ready;
    await h.auth.signOut();
    stateDef.resolve(jsonResponse([{ state: { remoteOnly: 2 } }]));
    await tick(10);
    await h.flushTimers();

    assert.equal(
      h.localStorage.getItem('netPsychProgress'),
      JSON.stringify({ localOnly: 1 }),
      'localStorage must not be overwritten after signOut'
    );
    assert.equal(
      h.fetchLog.filter(c => c.method === 'POST' && c.route.startsWith('/rest/v1/learning_state')).length,
      0,
      'syncState must not fire after signOut'
    );
  });

  test('background ensureState rejection is swallowed without unhandledRejection', async () => {
    let unhandled = null;
    const onUnhandled = err => {
      unhandled = err;
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const h = createHarness({
        initialStorage: {
          netPsychSupabaseSession: JSON.stringify({
            access_token: 'valid-tok',
            user: { id: 'u1' },
          }),
        },
        throwOnStateWrite: true,
        fetchImpl: async route => {
          await tick(1);
          if (route === '/auth/v1/user') return jsonResponse({ id: 'u1' });
          if (route.startsWith('/rest/v1/profiles')) return jsonResponse([{ id: 'u1', role: 'learner' }]);
          if (route.startsWith('/rest/v1/learning_state')) {
            return jsonResponse([{ state: { a: 1 } }]);
          }
          throw new Error('Unexpected route: ' + route);
        },
      });
      const res = await h.auth.ready;
      assert.equal(res.user.id, 'u1');
      await tick(10);
      assert.equal(unhandled, null, 'background ensureState rejection must not leak as unhandledRejection');
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  test('signIn and signUp run loadProfile and ensureState in parallel via Promise.all', async () => {
    const profileDef = deferred();
    const stateDef = deferred();
    const h = createHarness({
      initialStorage: {},
      fetchImpl: async (route, options) => {
        if (route === '/auth/v1/token?grant_type=password') {
          await tick(1);
          return jsonResponse({
            access_token: 'pw-tok',
            refresh_token: 'pw-ref',
            user: { id: 'u2', email: 'b@test.com' },
          });
        }
        if (route === '/auth/v1/signup') {
          await tick(1);
          return jsonResponse({
            access_token: 'su-tok',
            refresh_token: 'su-ref',
            user: { id: 'u3', email: 'c@test.com' },
          });
        }
        if (route.startsWith('/rest/v1/profiles')) return profileDef.promise;
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return stateDef.promise;
        }
        throw new Error('Unexpected route: ' + route);
      },
    });

    await h.auth.ready;
    const signInPromise = h.auth.signIn('b@test.com', 'secret');
    await tick(6);
    const pReq = h.fetchLog.find(c => c.route.startsWith('/rest/v1/profiles'));
    const sReq = h.fetchLog.find(c => c.route.startsWith('/rest/v1/learning_state'));
    assert.ok(pReq && sReq, 'signIn must dispatch loadProfile and loadRemoteState concurrently');
    assert.equal(pReq.wave, sReq.wave, 'signIn profile and state requests must be in the same wave');

    profileDef.resolve(jsonResponse([{ id: 'u2', role: 'learner' }]));
    stateDef.resolve(jsonResponse([]));
    const signInResult = await signInPromise;
    assert.equal(signInResult.user.id, 'u2');
    assert.equal(signInResult.profile.role, 'learner');

    // Now verify signUp parallelism
    const p2 = deferred();
    const s2 = deferred();
    const h2 = createHarness({
      initialStorage: {},
      fetchImpl: async (route, options) => {
        if (route === '/auth/v1/signup') {
          await tick(1);
          return jsonResponse({
            access_token: 'su-tok',
            refresh_token: 'su-ref',
            user: { id: 'u3', email: 'c@test.com' },
          });
        }
        if (route.startsWith('/rest/v1/profiles')) return p2.promise;
        if (route.startsWith('/rest/v1/learning_state') && (options.method || 'GET') === 'GET') {
          return s2.promise;
        }
        throw new Error('Unexpected route: ' + route);
      },
    });
    await h2.auth.ready;
    const signUpPromise = h2.auth.signUp('c@test.com', 'secret', 'Learner');
    await tick(6);
    const pReq2 = h2.fetchLog.find(c => c.route.startsWith('/rest/v1/profiles'));
    const sReq2 = h2.fetchLog.find(c => c.route.startsWith('/rest/v1/learning_state'));
    assert.ok(pReq2 && sReq2, 'signUp must dispatch loadProfile and loadRemoteState concurrently');
    assert.equal(pReq2.wave, sReq2.wave, 'signUp profile and state requests must be in the same wave');
    p2.resolve(jsonResponse([{ id: 'u3', role: 'learner' }]));
    s2.resolve(jsonResponse([]));
    await signUpPromise;
    assert.equal(h2.auth.getProfile().id, 'u3');
  });

  let passed = 0;
  for (const t of tests) {
    await t.fn();
    passed += 1;
    console.log('PASS:', t.name);
  }
  console.log(`\nAll ${passed}/${tests.length} supabase-auth unit tests passed.`);
}

async function main() {
  const benchmarkOnly = process.argv.includes('--benchmark');
  if (!benchmarkOnly) {
    await runTests();
  }
  const benchmarks = await runBenchmarks();
  console.log('\nHop-count benchmark:');
  for (const b of benchmarks) {
    console.log(
      `  ${b.scenario}: hopsBeforeReady=${b.hopsBeforeReady} (reqs=${b.requestsBeforeReady}), totalHops=${b.totalHops} (reqs=${b.totalRequests}), stateWrites=${b.stateWrites}`
    );
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
