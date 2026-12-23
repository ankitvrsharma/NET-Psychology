'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const authSource = fs.readFileSync(path.join(root, 'app/supabase-auth.js'), 'utf8');
const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');

const plain = v => JSON.parse(JSON.stringify(v));

function createStorage() {
  const store = new Map();
  class MockStorage {
    get length() { return store.size; }
    key(index) { return Array.from(store.keys())[index] ?? null; }
    getItem(k) { return store.has(String(k)) ? store.get(String(k)) : null; }
    setItem(k, v) { store.set(String(k), String(v)); }
    removeItem(k) { store.delete(String(k)); }
    clear() { store.clear(); }
  }
  const localStorage = new MockStorage();
  const sessionStorage = new MockStorage();
  return { Storage: MockStorage, localStorage, sessionStorage, store };
}

function createAuthSandbox({
  initialLocal = {},
  remoteState = null,
  signedIn = true
} = {}) {
  const { Storage, localStorage, sessionStorage } = createStorage();
  for (const [k, v] of Object.entries(initialLocal)) {
    localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  if (signedIn) {
    localStorage.setItem('netPsychSupabaseSession', JSON.stringify({
      access_token: 'tok-123',
      user: { id: 'user-1', email: 'learner@example.com' }
    }));
  }

  const events = [];
  const listeners = new Map();
  const scheduledTimers = [];
  const postPayloads = [];
  let currentRemote = remoteState;
  let currentUpdatedAt = remoteState === null ? null : '2026-06-01T00:00:00.000Z';

  const windowObj = {
    NETPSY_SUPABASE_CONFIG: { publishableKey: 'pk-test' },
    location: { href: 'https://example.com/progress.html' },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      events.push(evt);
      for (const fn of (listeners.get(evt.type) || [])) fn(evt);
      return true;
    }
  };

  class MockCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  async function mockFetch(url, options = {}) {
    const u = String(url);
    if (u.includes('/auth/v1/user')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'user-1', email: 'learner@example.com' }) };
    }
    if (u.includes('/rest/v1/profiles')) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: 'user-1', email: 'learner@example.com', display_name: 'Learner', role: 'learner' }]) };
    }
    if (u.includes('/rest/v1/learning_state') && (!options.method || options.method === 'GET')) {
      const rows = currentRemote === null ? [] : [{ state: currentRemote, updated_at: currentUpdatedAt }];
      return { ok: true, status: 200, text: async () => JSON.stringify(rows) };
    }
    if (u.includes('/rest/v1/learning_state') && options.method === 'PATCH') {
      const parsed = JSON.parse(options.body);
      const expectedTs = new URL(u).searchParams.get('updated_at');
      if (expectedTs && expectedTs !== 'eq.' + currentUpdatedAt) {
        return { ok: true, status: 200, text: async () => JSON.stringify([]) };
      }
      postPayloads.push(parsed);
      currentRemote = parsed.state;
      currentUpdatedAt = parsed.updated_at || new Date().toISOString();
      return { ok: true, status: 200, text: async () => JSON.stringify([{ state: currentRemote, updated_at: currentUpdatedAt }]) };
    }
    if (u.includes('/rest/v1/learning_state') && options.method === 'POST') {
      if (currentRemote !== null) {
        return { ok: false, status: 409, text: async () => JSON.stringify({ message: 'Conflict' }) };
      }
      const parsed = JSON.parse(options.body);
      postPayloads.push(parsed);
      currentRemote = parsed.state;
      currentUpdatedAt = parsed.updated_at || new Date().toISOString();
      return { ok: true, status: 201, text: async () => JSON.stringify([{ state: currentRemote, updated_at: currentUpdatedAt }]) };
    }
    return { ok: false, status: 404, text: async () => JSON.stringify({ message: 'Not found: ' + u }) };
  }

  const context = vm.createContext({
    window: windowObj,
    localStorage,
    sessionStorage,
    Storage,
    fetch: mockFetch,
    CustomEvent: MockCustomEvent,
    URL,
    AbortController,
    setTimeout(fn, ms) {
      const id = scheduledTimers.length + 1;
      scheduledTimers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout(id) {
      const t = scheduledTimers.find(x => x.id === id);
      if (t) t.cleared = true;
    },
    console
  });

  vm.runInContext(authSource, context, { filename: 'app/supabase-auth.js' });
  return {
    auth: windowObj.NETPSY_AUTH,
    window: windowObj,
    localStorage,
    events,
    scheduledTimers,
    postPayloads,
    getRemote: () => currentRemote
  };
}

async function testMonotonicProgressMerge() {
  const { auth } = createAuthSandbox({ signedIn: false });
  await auth.ready;

  const remote = {
    '1-1-1': {
      status: 'MASTERED',
      started: false,
      learnedAt: '2026-01-02T10:00:00.000Z',
      recallCompletedAt: '2026-01-03T10:00:00.000Z',
      revisionStartedAt: '2026-01-04T10:00:00.000Z',
      last: '2026-01-10T10:00:00.000Z',
      lastRevision: '2026-01-10T10:00:00.000Z',
      revisionCount: 3,
      next: '2026-02-01T10:00:00.000Z',
      nextInterval: 14,
      rating: 'easy',
      lastRating: 'easy',
      mcqHistory: [
        { correct: true, at: '2026-01-05T10:00:00.000Z' },
        { correct: false, at: '2026-01-03T10:00:00.000Z' }
      ],
      revisionHistory: [
        { rating: 'good', at: '2026-01-06T10:00:00.000Z', interval: 3 }
      ]
    },
    '1-1-2': {
      status: 'RETENTION',
      started: true,
      revisionCount: 2,
      lastRevision: '2026-01-08T00:00:00.000Z',
      last: '2026-01-08T00:00:00.000Z',
      next: '2026-01-12T00:00:00.000Z',
      nextInterval: 4,
      rating: 'good',
      lastRating: 'good'
    },
    _pathway: { netPsychDaily3: { date: '2026-06-01', items: ['1-1-1'] } },
    _practiceHistory: [
      { correct: true, at: '2026-01-05T00:00:00.000Z', source: 'daily' }
    ]
  };

  const local = {
    '1-1-1': {
      status: 'LEARNING',
      started: true,
      learnedAt: '2026-01-01T10:00:00.000Z',
      recallCompletedAt: 'invalid-date',
      revisionStartedAt: '2026-01-05T10:00:00.000Z',
      last: '2026-01-12T10:00:00.000Z',
      lastRevision: '2026-01-06T10:00:00.000Z',
      revisionCount: 1,
      next: '2026-01-15T10:00:00.000Z',
      nextInterval: 3,
      rating: 'hard',
      lastRating: 'hard',
      mcqHistory: [
        { at: '2026-01-05T10:00:00.000Z', correct: true }, // duplicate with reversed key order
        { correct: true, at: '2026-01-09T10:00:00.000Z' }
      ],
      revisionHistory: [
        { rating: 'hard', at: '2026-01-04T10:00:00.000Z', interval: 2 },
        { interval: 3, at: '2026-01-06T10:00:00.000Z', rating: 'good' } // duplicate
      ]
    },
    '1-1-2': {
      status: 'LEARNING',
      started: false,
      revisionCount: 2,
      lastRevision: '2026-01-09T00:00:00.000Z', // tie on revisionCount, newer lastRevision wins
      last: '2026-01-09T00:00:00.000Z',
      next: '2026-01-16T00:00:00.000Z',
      nextInterval: 7,
      rating: 'easy',
      lastRating: 'easy'
    },
    _practiceHistory: [
      { source: 'daily', at: '2026-01-05T00:00:00.000Z', correct: true }, // duplicate
      { correct: false, at: '2026-01-04T00:00:00.000Z' }
    ]
  };

  const merged = auth.mergeProgressState(remote, local);

  // _pathway must never leak into netPsychProgress
  assert.equal('_pathway' in merged, false, '_pathway must not be included in merged progress');

  // 1-1-1: MASTERED preserved, started OR, earliest/latest timestamps, revisionCount winner, MASTERED nulls next/nextInterval
  const m1 = merged['1-1-1'];
  assert.equal(m1.status, 'MASTERED');
  assert.equal(m1.started, true);
  assert.equal(m1.learnedAt, '2026-01-01T10:00:00.000Z');
  assert.equal(m1.recallCompletedAt, '2026-01-03T10:00:00.000Z');
  assert.equal(m1.revisionStartedAt, '2026-01-04T10:00:00.000Z');
  assert.equal(m1.last, '2026-01-12T10:00:00.000Z');
  assert.equal(m1.lastRevision, '2026-01-10T10:00:00.000Z');
  assert.equal(m1.revisionCount, 3);
  assert.equal(m1.rating, 'easy');
  assert.equal(m1.lastRating, 'easy');
  assert.equal(m1.next, null);
  assert.equal(m1.nextInterval, null);
  assert.deepEqual(plain(m1.mcqHistory.map(x => x.at)), [
    '2026-01-03T10:00:00.000Z',
    '2026-01-05T10:00:00.000Z',
    '2026-01-09T10:00:00.000Z'
  ]);
  assert.deepEqual(plain(m1.revisionHistory.map(x => x.at)), [
    '2026-01-04T10:00:00.000Z',
    '2026-01-06T10:00:00.000Z'
  ]);

  // 1-1-2: tie on revisionCount broken by newer lastRevision
  const m2 = merged['1-1-2'];
  assert.equal(m2.status, 'RETENTION');
  assert.equal(m2.started, true);
  assert.equal(m2.revisionCount, 2);
  assert.equal(m2.next, '2026-01-16T00:00:00.000Z');
  assert.equal(m2.nextInterval, 7);
  assert.equal(m2.rating, 'easy');
  assert.equal(m2.lastRating, 'easy');

  // _practiceHistory deduplicated and sorted by timestamp
  assert.deepEqual(plain(merged._practiceHistory.map(x => x.at)), [
    '2026-01-04T00:00:00.000Z',
    '2026-01-05T00:00:00.000Z'
  ]);

  // History caps: mcqHistory 50, revisionHistory 20, _practiceHistory 500
  const makeEntries = (n, baseMs) => Array.from({ length: n }, (_, i) => ({
    correct: i % 2 === 0,
    rating: 'good',
    at: new Date(baseMs + i * 1000).toISOString()
  }));
  const capMerged = auth.mergeProgressState(
    {
      '2-1-1': {
        status: 'RETENTION',
        mcqHistory: makeEntries(40, Date.parse('2026-01-01T00:00:00.000Z')),
        revisionHistory: makeEntries(15, Date.parse('2026-01-01T00:00:00.000Z'))
      },
      _practiceHistory: makeEntries(350, Date.parse('2026-01-01T00:00:00.000Z'))
    },
    {
      '2-1-1': {
        status: 'RETENTION',
        mcqHistory: makeEntries(30, Date.parse('2026-02-01T00:00:00.000Z')),
        revisionHistory: makeEntries(15, Date.parse('2026-02-01T00:00:00.000Z'))
      },
      _practiceHistory: makeEntries(250, Date.parse('2026-02-01T00:00:00.000Z'))
    }
  );
  assert.equal(capMerged['2-1-1'].mcqHistory.length, 50);
  assert.equal(capMerged['2-1-1'].revisionHistory.length, 20);
  assert.equal(capMerged._practiceHistory.length, 500);
  // All 500 local entries are preserved without truncation to 200
  const local500Merged = auth.mergeProgressState(
    {},
    { _practiceHistory: makeEntries(500, Date.parse('2026-03-01T00:00:00.000Z')) }
  );
  assert.equal(local500Merged._practiceHistory.length, 500);
  // Latest items are retained
  assert.equal(
    capMerged['2-1-1'].mcqHistory[49].at,
    new Date(Date.parse('2026-02-01T00:00:00.000Z') + 29 * 1000).toISOString()
  );
}

async function testFieldLevelMonotonicMerges() {
  const { auth } = createAuthSandbox({ signedIn: false });
  await auth.ready;

  // 1. _adaptiveProfile preserves non-empty diagnosticScores & unitFamiliarity while applying newer dailyTarget
  const adaptiveMerged = auth.mergeProgressState(
    {
      _adaptiveProfile: {
        version: 1,
        dailyTarget: 3,
        targetExamDate: '2026-12-01',
        diagnosticCompletedAt: '2026-05-01T10:00:00.000Z',
        diagnosticScores: {
          '1': { correct: 1, total: 1, score: 100, questionId: 'q1' },
          '2': { correct: 0, total: 1, score: 0, questionId: 'q2' }
        },
        unitFamiliarity: { '1': 'strong', '2': 'weak' },
        placementMode: 'diagnostic',
        updatedAt: '2026-05-01T10:00:00.000Z'
      }
    },
    {
      _adaptiveProfile: {
        version: 1,
        dailyTarget: 8,
        targetExamDate: '',
        diagnosticCompletedAt: null,
        diagnosticScores: {},
        unitFamiliarity: {},
        placementMode: null,
        updatedAt: '2026-05-02T12:00:00.000Z'
      }
    }
  );
  assert.equal(adaptiveMerged._adaptiveProfile.dailyTarget, 8);
  assert.equal(adaptiveMerged._adaptiveProfile.targetExamDate, '');
  assert.equal(adaptiveMerged._adaptiveProfile.placementMode, 'diagnostic');
  assert.equal(adaptiveMerged._adaptiveProfile.diagnosticCompletedAt, '2026-05-01T10:00:00.000Z');
  assert.equal(adaptiveMerged._adaptiveProfile.updatedAt, '2026-05-02T12:00:00.000Z');
  assert.deepEqual(plain(adaptiveMerged._adaptiveProfile.diagnosticScores), {
    '1': { correct: 1, total: 1, score: 100, questionId: 'q1' },
    '2': { correct: 0, total: 1, score: 0, questionId: 'q2' }
  });
  assert.deepEqual(plain(adaptiveMerged._adaptiveProfile.unitFamiliarity), {
    '1': 'strong',
    '2': 'weak'
  });

  // 2. recallNotes merges per prompt key by newer `at` timestamp even when losing revisionCount
  const notesMerged = auth.mergeProgressState(
    {
      '1-1-1': {
        status: 'RETENTION',
        revisionCount: 3,
        lastRevision: '2026-05-05T10:00:00.000Z',
        last: '2026-05-05T10:00:00.000Z',
        recallNotes: {
          '0': { text: 'remote older note 0', confidence: 'low', at: '2026-05-04T09:00:00.000Z' },
          '2': { text: 'remote only note 2', confidence: 'high', at: '2026-05-04T09:05:00.000Z' }
        }
      }
    },
    {
      '1-1-1': {
        status: 'RETENTION',
        revisionCount: 2,
        lastRevision: '2026-05-03T10:00:00.000Z',
        last: '2026-05-06T12:00:00.000Z',
        recallNotes: {
          '0': { text: 'local newer note 0', confidence: 'high', at: '2026-05-06T11:55:00.000Z' },
          '1': { text: 'local new note 1', confidence: 'medium', at: '2026-05-06T12:00:00.000Z' }
        }
      }
    }
  );
  assert.equal(notesMerged['1-1-1'].revisionCount, 3);
  assert.deepEqual(plain(notesMerged['1-1-1'].recallNotes), {
    '0': { text: 'local newer note 0', confidence: 'high', at: '2026-05-06T11:55:00.000Z' },
    '1': { text: 'local new note 1', confidence: 'medium', at: '2026-05-06T12:00:00.000Z' },
    '2': { text: 'remote only note 2', confidence: 'high', at: '2026-05-04T09:05:00.000Z' }
  });

  // 3. calibrationFlag & lastConfidence are winner-only and never leak from losing record
  const calMerged = auth.mergeProgressState(
    {
      '1-2-1': {
        status: 'RETENTION',
        revisionCount: 1,
        lastRevision: '2026-05-01T10:00:00.000Z',
        rating: 'again',
        lastRating: 'again',
        calibrationFlag: 'overconfident',
        lastConfidence: 'high'
      }
    },
    {
      '1-2-1': {
        status: 'RETENTION',
        revisionCount: 2,
        lastRevision: '2026-05-02T10:00:00.000Z',
        rating: 'good',
        lastRating: 'good'
      }
    }
  );
  assert.equal(calMerged['1-2-1'].revisionCount, 2);
  assert.equal('calibrationFlag' in calMerged['1-2-1'], false, 'calibrationFlag must not leak from losing revision');
  assert.equal('lastConfidence' in calMerged['1-2-1'], false, 'lastConfidence must not leak from losing revision');

  // 4. New pathway keys: netPsychDailyPracticeStarted (plain string) & netPsychActivePracticeSession (24h TTL)
  const nowMs = Date.now();
  const freshRemoteSession = { version: 1, questionIds: ['q1', 'q2'], setup: { mode: 'unit' }, updatedAt: nowMs - 60000 };
  const freshLocalSession = { version: 1, questionIds: ['q1', 'q2', 'q3'], setup: { mode: 'unit' }, updatedAt: nowMs - 10000 };
  const expiredSession = { version: 1, questionIds: ['old'], setup: { mode: 'unit' }, updatedAt: nowMs - 25 * 60 * 60 * 1000 };

  const pathwayFresh = auth.mergePathwayState(
    { netPsychDailyPracticeStarted: '2026-06-01', netPsychActivePracticeSession: freshRemoteSession },
    { netPsychDailyPracticeStarted: '2026-06-02', netPsychActivePracticeSession: freshLocalSession },
    nowMs
  );
  assert.equal(pathwayFresh.netPsychDailyPracticeStarted, '2026-06-02');
  assert.deepEqual(plain(pathwayFresh.netPsychActivePracticeSession), freshLocalSession);

  const pathwayExpired = auth.mergePathwayState(
    { netPsychActivePracticeSession: expiredSession },
    {},
    nowMs
  );
  assert.equal('netPsychActivePracticeSession' in pathwayExpired, false, 'expired practice session must be dropped');

  // 5. ensureState restores plain string key without JSON quotes and active practice session cleanly
  const envRestore = createAuthSandbox({
    initialLocal: {
      netPsychDailyPracticeStarted: '2026-06-01'
    },
    remoteState: {
      _pathway: {
        netPsychDailyPracticeStarted: '2026-06-03',
        netPsychActivePracticeSession: freshRemoteSession
      }
    }
  });
  await envRestore.auth.ready;
  assert.equal(envRestore.localStorage.getItem('netPsychDailyPracticeStarted'), '2026-06-03');
  assert.deepEqual(JSON.parse(envRestore.localStorage.getItem('netPsychActivePracticeSession')), freshRemoteSession);
}

async function testPathwaySyncAndGuards() {
  const remoteSeen = Array.from({ length: 3000 }, (_, i) => 'q-' + i);
  const localSeen = Array.from({ length: 3000 }, (_, i) => 'q-' + (2500 + i));

  const env = createAuthSandbox({
    initialLocal: {
      netPsychProgress: {
        '1-1-1': { status: 'NEW', started: true, last: '2026-05-01T00:00:00.000Z' }
      },
      netPsychDaily3: { date: '2026-06-02', items: ['1-1-2', '1-1-3', '1-1-4'] },
      netPsychDailyLearning: { served: ['1-1-2'], cycle: 1, lastDate: '2026-06-02' },
      netPsychDailyPractice: { date: '2026-06-02', seed: 99, ids: ['p1', 'p2'] },
      netPsychPracticeSeen: localSeen,
      netPsychQuickLearnCycle: { seen: ['ql-2', 'ql-3'], cycle: 2 }
    },
    remoteState: {
      '1-1-1': {
        status: 'MASTERED',
        started: true,
        learnedAt: '2026-04-01T00:00:00.000Z',
        recallCompletedAt: '2026-04-02T00:00:00.000Z',
        revisionCount: 2,
        lastRevision: '2026-04-10T00:00:00.000Z',
        last: '2026-04-10T00:00:00.000Z',
        next: null,
        nextInterval: null
      },
      _pathway: {
        netPsychDaily3: { date: '2026-06-01', items: ['1-1-1', '1-1-2', '1-1-3'] },
        netPsychDailyLearning: { served: ['1-1-1', '1-1-2'], cycle: 2, lastDate: '2026-06-01' },
        netPsychDailyPractice: { date: '2026-06-02', seed: 99 },
        netPsychPracticeSeen: remoteSeen,
        netPsychQuickLearnCycle: { seen: ['ql-1', 'ql-2'], cycle: 1 }
      }
    }
  });

  await env.auth.ready;

  // applyingRemote prevented scheduleSync timers during ensureState
  assert.equal(env.scheduledTimers.length, 0, 'ensureState must not trigger scheduleSync via localStorage.setItem');

  // netpsy-state-synced event was dispatched
  assert.ok(env.events.some(e => e.type === 'netpsy-state-synced'), 'ensureState must dispatch netpsy-state-synced');

  // Local netPsychProgress has MASTERED preserved and NO _pathway key
  const storedProgress = JSON.parse(env.localStorage.getItem('netPsychProgress'));
  assert.equal(storedProgress['1-1-1'].status, 'MASTERED');
  assert.equal('_pathway' in storedProgress, false);

  // Pathway keys merged properly in localStorage
  assert.deepEqual(JSON.parse(env.localStorage.getItem('netPsychDaily3')), {
    date: '2026-06-02',
    items: ['1-1-2', '1-1-3', '1-1-4']
  });
  assert.deepEqual(JSON.parse(env.localStorage.getItem('netPsychDailyLearning')), {
    served: ['1-1-1', '1-1-2'],
    cycle: 2,
    lastDate: '2026-06-02'
  });
  assert.deepEqual(JSON.parse(env.localStorage.getItem('netPsychDailyPractice')), {
    date: '2026-06-02',
    seed: 99,
    ids: ['p1', 'p2']
  });
  const storedSeen = JSON.parse(env.localStorage.getItem('netPsychPracticeSeen'));
  assert.equal(storedSeen.length, 5000);
  assert.equal(storedSeen[storedSeen.length - 1], 'q-5499');
  assert.deepEqual(JSON.parse(env.localStorage.getItem('netPsychQuickLearnCycle')), {
    cycle: 2,
    seen: ['ql-1', 'ql-2', 'ql-3']
  });

  // Uploaded payload packs _pathway and preserves MASTERED
  assert.equal(env.postPayloads.length, 1);
  assert.equal(env.postPayloads[0].state['1-1-1'].status, 'MASTERED');
  assert.equal(env.postPayloads[0].state._pathway.netPsychDaily3.date, '2026-06-02');

  // User writes to any of the 5 pathway keys trigger scheduleSync
  env.localStorage.setItem('netPsychQuickLearnCycle', JSON.stringify({ cycle: 2, seen: ['ql-1', 'ql-2', 'ql-3', 'ql-4'] }));
  assert.equal(env.scheduledTimers.length, 1, 'Writing a pathway key while signed in should scheduleSync');
}

async function testCanonicalEqualityAndEdgeCases() {
  // 1. Key-order-only differences must NOT trigger an extra Supabase upsert
  const remoteCanonical = {
    '1-1-1': {
      started: true,
      status: 'MASTERED',
      next: null,
      nextInterval: null,
      revisionCount: 2,
      lastRevision: '2026-05-01T00:00:00.000Z',
      last: '2026-05-01T00:00:00.000Z'
    },
    _pathway: {
      netPsychDaily3: { items: ['1-1-1', '1-1-2', '1-1-3'], date: '2026-06-01' }
    }
  };
  const envNoUpsert = createAuthSandbox({
    initialLocal: {
      netPsychProgress: {
        '1-1-1': {
          last: '2026-05-01T00:00:00.000Z',
          lastRevision: '2026-05-01T00:00:00.000Z',
          revisionCount: 2,
          nextInterval: null,
          next: null,
          status: 'MASTERED',
          started: true
        }
      },
      netPsychDaily3: { date: '2026-06-01', items: ['1-1-1', '1-1-2', '1-1-3'] }
    },
    remoteState: remoteCanonical
  });
  await envNoUpsert.auth.ready;
  assert.equal(envNoUpsert.postPayloads.length, 0, 'Canonical deep equality must avoid redundant upserts on key-order differences');

  // 2. Legacy remote row without _pathway uploads local pathway keys on first sync
  const envLegacy = createAuthSandbox({
    initialLocal: {
      netPsychDaily3: { date: '2026-06-05', items: ['1-1-1', '1-1-2', '1-1-3'] }
    },
    remoteState: {
      '1-1-1': { status: 'LEARNING', started: true }
    }
  });
  await envLegacy.auth.ready;
  assert.equal(envLegacy.postPayloads.length, 1, 'Legacy remote row without _pathway must upload local pathway keys');
  assert.deepEqual(envLegacy.postPayloads[0].state._pathway.netPsychDaily3, {
    date: '2026-06-05',
    items: ['1-1-1', '1-1-2', '1-1-3']
  });

  // 3. Corrupted JSON in localStorage falls back to empty defaults without throwing
  const envCorrupt = createAuthSandbox({
    initialLocal: {
      netPsychProgress: '{not-valid-json',
      netPsychDaily3: '{{{',
      netPsychPracticeSeen: 'not-an-array'
    },
    remoteState: {
      '1-1-1': { status: 'MASTERED', started: true, next: null, nextInterval: null }
    }
  });
  await envCorrupt.auth.ready;
  const recovered = JSON.parse(envCorrupt.localStorage.getItem('netPsychProgress'));
  assert.equal(recovered['1-1-1'].status, 'MASTERED');
}

async function testRuntimeCacheInvalidationAndRerender() {
  function runRuntimeForPage(pageName, initialLocalProgress) {
    const { Storage, localStorage, sessionStorage } = createStorage();
    localStorage.setItem('netPsychProgress', JSON.stringify(initialLocalProgress));

    const listeners = new Map();
    const elements = new Map();
    const makeEl = (id) => {
      const el = {
        id,
        innerHTML: '',
        textContent: '',
        hidden: false,
        dataset: {},
        classList: {
          add() {},
          remove() {},
          toggle() {},
          contains() { return false; }
        },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        addEventListener() {},
        setAttribute() {},
        removeAttribute() {},
        scrollIntoView() {}
      };
      elements.set('#' + id, el);
      return el;
    };

    const pageRootIds = [
      'homeHero', 'today', 'quickLearn', 'netCountdown',
      'progressApp', 'activeRecallPage', 'dailyPracticeApp', 'dailyPracticeSession',
      'startDailyPractice', 'practiceApp', 'practiceUnitTrigger', 'practiceUnitList',
      'practiceUnitSummary', 'practiceExpectation', 'startSet', 'practiceSet'
    ];
    pageRootIds.forEach(makeEl);

    const syllabusFixture = {
      units: [{
        id: 1,
        title: 'Emergence of Psychology',
        topics: [{
          id: 1,
          title: 'Foundations',
          microtopics: [
            { id: 1, title: 'Concept One' },
            { id: 2, title: 'Concept Two' },
            { id: 3, title: 'Concept Three' }
          ]
        }]
      }],
      source_library: []
    };
    const microFixture = {
      '1-1-1': { id: 1, title: 'Concept One', has_learning_content: true, expert_explanation: 'A'.repeat(120) },
      '1-1-2': { id: 2, title: 'Concept Two', has_learning_content: true, expert_explanation: 'B'.repeat(120) },
      '1-1-3': { id: 3, title: 'Concept Three', has_learning_content: true, expert_explanation: 'C'.repeat(120) }
    };
    const questionsFixture = {
      pyq: Array.from({ length: 10 }, (_, i) => ({
        id: 'q' + (i + 1),
        unit: 1,
        topic: 1,
        micro: 1,
        question: 'Question ' + (i + 1),
        options: ['A', 'B', 'C', 'D'],
        answer: 0,
        explanation: 'Explanation'
      })),
      practice: []
    };

    const windowObj = {
      innerWidth: 1200,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent(evt) {
        for (const fn of (listeners.get(evt.type) || [])) fn(evt);
        return true;
      },
      scrollTo() {},
      NETPSY_AUTH: { getUser: () => ({ id: 'user-1', email: 'learner@example.com' }) }
    };

    const documentObj = {
      readyState: 'complete',
      title: '',
      baseURI: 'https://example.com/' + pageName + '.html',
      documentElement: { dataset: {} },
      body: {
        dataset: { page: pageName },
        classList: { add() {}, remove() {}, contains() { return false; } }
      },
      querySelector(sel) {
        if (elements.has(sel)) return elements.get(sel);
        return null;
      },
      querySelectorAll() { return []; },
      addEventListener() {},
      createElement() { return makeEl('dyn'); }
    };

    async function mockFetch(url) {
      const u = String(url);
      if (u.includes('syllabus-index.json')) return { ok: true, json: async () => syllabusFixture };
      if (u.includes('micro_topics.json')) return { ok: true, json: async () => microFixture };
      if (u.includes('home-learning.json')) return { ok: true, json: async () => ({ quick_learn: { id: 'ql1', unit: 1, topic: 1, micro: 1, title: 'Quick', explanation: 'Quick exp' } }) };
      if (u.includes('active_recall.json')) return { ok: true, json: async () => ({ '1-1-1': { prompts: [{ type: 'Explain', prompt: 'P1', answer: 'A1' }] } }) };
      if (u.includes('questions.json')) return { ok: true, json: async () => questionsFixture };
      return { ok: false, status: 404, json: async () => null };
    }

    // Instrument runtime so test can inspect setP behavior alongside real code
    const instrumentedRuntime = runtimeSource.replace(
      'const setP=(k,patch)=>{const s=state();s[k]={...getP(k),...patch};save(s);return s[k]};',
      'const setP=(k,patch)=>{const s=state();s[k]={...getP(k),...patch};save(s);return s[k]};window.__TEST_SETP=setP;window.__TEST_STATE=state;'
    );

    const context = vm.createContext({
      window: windowObj,
      document: documentObj,
      location: { search: '?unit=1&topic=1&micro=1', href: 'https://example.com/' + pageName + '.html' },
      navigator: { onLine: true },
      localStorage,
      sessionStorage,
      Storage,
      fetch: mockFetch,
      URL,
      URLSearchParams,
      Intl,
      Date,
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      console
    });

    vm.runInContext(instrumentedRuntime, context, { filename: 'app/runtime.js' });
    return { window: windowObj, localStorage, elements };
  }

  // Case A: Progress page renders pre-sync, then sync updates localStorage and dispatches netpsy-state-synced
  const progEnv = runRuntimeForPage('progress', {});
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.match(progEnv.elements.get('#progressApp').innerHTML, /<span>Mastered<\/span><strong>0<\/strong>/);

  // Simulate cloud sync writing MASTERED record directly to localStorage
  progEnv.localStorage.setItem('netPsychProgress', JSON.stringify({
    '1-1-1': {
      status: 'MASTERED',
      started: true,
      learnedAt: '2026-01-01T00:00:00.000Z',
      recallCompletedAt: '2026-01-02T00:00:00.000Z',
      revisionCount: 2,
      lastRevision: '2026-01-05T00:00:00.000Z',
      next: null,
      nextInterval: null
    }
  }));
  progEnv.window.dispatchEvent({ type: 'netpsy-state-synced' });

  // Progress page re-rendered with synced MASTERED count
  assert.match(progEnv.elements.get('#progressApp').innerHTML, /<span>Mastered<\/span><strong>1<\/strong>/);

  // Subsequent setP on another microtopic must NOT overwrite synced 1-1-1 from stale STATE_CACHE
  progEnv.window.__TEST_SETP('1-1-2', { started: true, status: 'LEARNING' });
  const afterSetP = JSON.parse(progEnv.localStorage.getItem('netPsychProgress'));
  assert.equal(afterSetP['1-1-1'].status, 'MASTERED', 'STATE_CACHE invalidation must preserve synced records before setP');
  assert.equal(afterSetP['1-1-2'].status, 'LEARNING');

  // Case B: Home page re-runs prepareHomeDecision and re-renders on netpsy-state-synced
  const homeEnv = runRuntimeForPage('home', {});
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.match(homeEnv.elements.get('#homeHero').innerHTML, /START LEARNING/);

  homeEnv.localStorage.setItem('netPsychProgress', JSON.stringify({
    '1-1-1': { status: 'MASTERED', started: true, learnedAt: '2026-01-01T00:00:00.000Z' }
  }));
  homeEnv.window.dispatchEvent({ type: 'storage', key: 'netPsychProgress' });
  assert.match(homeEnv.elements.get('#homeHero').innerHTML, /CONTINUE LEARNING/);
  assert.ok(homeEnv.localStorage.getItem('netPsychHomeDecision'), 'prepareHomeDecision should run on home sync');

  // Case C: Interactive session pages (active-recall, daily-practice, practice-session) clear STATE_CACHE WITHOUT re-rendering DOM
  for (const interactivePage of ['active-recall', 'daily-practice', 'practice-session']) {
    const intEnv = runRuntimeForPage(interactivePage, {});
    await new Promise(r => setImmediate(r));
    await new Promise(r => setImmediate(r));
    const rootId = interactivePage === 'active-recall'
      ? '#activeRecallPage'
      : interactivePage === 'daily-practice'
        ? '#dailyPracticeApp'
        : '#practiceApp';
    intEnv.elements.get(rootId).innerHTML = '<div data-in-progress="1">USER_DRAFT_ANSWER</div>';

    intEnv.localStorage.setItem('netPsychProgress', JSON.stringify({
      '1-1-1': { status: 'MASTERED', started: true }
    }));
    intEnv.window.dispatchEvent({ type: 'netpsy-state-synced' });

    // DOM must NOT be overwritten
    assert.equal(
      intEnv.elements.get(rootId).innerHTML,
      '<div data-in-progress="1">USER_DRAFT_ANSWER</div>',
      interactivePage + ' must not re-render DOM during active session'
    );
    // STATE_CACHE must still be invalidated so setP sees synced 1-1-1
    intEnv.window.__TEST_SETP('1-1-3', { started: true, status: 'LEARNING' });
    const mergedAfter = JSON.parse(intEnv.localStorage.getItem('netPsychProgress'));
    assert.equal(mergedAfter['1-1-1'].status, 'MASTERED', interactivePage + ' must still invalidate STATE_CACHE');
    assert.equal(mergedAfter['1-1-3'].status, 'LEARNING');
  }
}

async function main() {
  await testMonotonicProgressMerge();
  await testFieldLevelMonotonicMerges();
  await testPathwaySyncAndGuards();
  await testCanonicalEqualityAndEdgeCases();
  await testRuntimeCacheInvalidationAndRerender();
  execFileSync(process.execPath, [path.join(root, 'scripts/validate-runtime-contracts.js')], { stdio: 'inherit' });
  console.log('Sync merge, pathway sync, and STATE_CACHE invalidation tests passed.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
