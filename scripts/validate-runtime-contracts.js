'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const runtime = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
const adminSource = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
assert.ok(
  adminSource.includes("content:JSON.stringify(request,null,2)+'\\n',"),
  'Admin generation requests must end with a real newline, not a literal backslash-n.'
);
const generationRequestPath = path.join(root, 'data/content-generation-request.json');
assert.doesNotThrow(
  () => JSON.parse(fs.readFileSync(generationRequestPath, 'utf8')),
  'The committed content-generation request must be valid JSON.'
);
const routesMatch = runtime.match(/const routes=\{([\s\S]*?)\};/);
assert.ok(routesMatch, 'The shared runtime must declare its page renderer map.');

assert.match(runtime, /async function loadIndex\(name\)/, 'loadIndex must be defined before pages request question indexes.');
const indexCalls = [...runtime.matchAll(/loadIndex\(['"]([^'"]+)['"]\)/g)].map(match => match[1]);
assert.ok(indexCalls.length > 0, 'Expected at least one loadIndex call.');
assert.ok(indexCalls.every(name => name === 'questions'), 'Only the questions index is currently required; remove stale index calls.');

const routeMap = routesMatch[1];
const routeKeys = new Set();
for (const entry of routeMap.split(',')) {
  const rawKey = entry.trim().split(':', 1)[0].trim();
  const key = rawKey.startsWith("'") && rawKey.endsWith("'") ? rawKey.slice(1, -1) : rawKey;
  if (key && /[A-Za-z]/.test(key[0])) routeKeys.add(key);
}

const htmlFiles = fs.readdirSync(root).filter(name => name.endsWith('.html'));
const ignoredProtocols = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
function assertLocalTargetExists(value, fromFile) {
  if (!value || ignoredProtocols.test(value)) return;
  const clean = value.split(/[?#]/, 1)[0];
  if (!clean) return;
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch {}
  const relative = decoded.startsWith('/')
    ? decoded.split('/').filter(Boolean).join('/').replace('NET-Psychology/', '')
    : path.join(path.dirname(fromFile), decoded);
  const target = path.resolve(root, relative);
  assert.ok(target === root || target.startsWith(root + path.sep), fromFile + ' contains a local path outside the site: ' + value);
  assert.ok(fs.existsSync(target), fromFile + ' points to a missing local file: ' + value);
}
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  for (const match of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) {
    assertLocalTargetExists(match[1].trim(), file);
  }
}
const appPages = [];
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  if (!/<script\b[^>]*\bsrc=["'][^"']*app\.js(?:\?[^"']*)?["']/i.test(html)) continue;
  const page = html.match(/<body\b[^>]*\bdata-page=["']([^"']+)["']/i)?.[1];
  assert.ok(page, file + ' loads app.js but has no body data-page.');
  assert.ok(routeKeys.has(page), file + ' declares data-page="' + page + '" but the shared runtime has no renderer for it.');
  appPages.push(file);
}
assert.ok(appPages.length > 0, 'Expected to validate at least one app.js-powered page.');
assert.match(runtime, /function normalizeQuestionPool\(pool\)/, 'Question-bank collections must preserve canonical MCQ/PYQ categories.');
assert.match(runtime, /qs=qs\.filter\(q=>questionCategory\(q\)===types\[0\]\)/, 'Practice filters must use canonical question categories, not optional source tags.');
assert.match(runtime, /No standalone MCQs are available in the question bank yet/, 'An empty MCQ category must explain the current content limitation.');
assert.match(runtime, /p\.mcqHistory\|\|\[\]\)\.some\(item=>item\.correct===true\)/, 'Mastery must require successful application, not recall and revision alone.');
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const contentVersionSource = fs.readFileSync(path.join(root, 'content-version.js'), 'utf8');
const appLoaderSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'content-pools/registry.json'), 'utf8'));
const semverPattern = /^\d+\.\d+\.\d+$/;
const contentVersionMatch = contentVersionSource.match(/window\.NETPSY_DATA_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]\s*;/);
assert.ok(contentVersionMatch, 'content-version.js must declare a SemVer window.NETPSY_DATA_VERSION.');
const releaseVersion = contentVersionMatch[1];
assert.match(releaseVersion, semverPattern, 'Release version must use strict SemVer (MAJOR.MINOR.PATCH).');
const swCacheMatch = serviceWorker.match(/const CACHE='netpsych-shell-v(\d+\.\d+\.\d+)';/);
assert.ok(swCacheMatch, 'sw.js must declare a SemVer CACHE identifier.');
assert.equal(swCacheMatch[1], releaseVersion, 'sw.js CACHE version must match content-version.js.');
const runtimeFallbackMatch = runtime.match(/const DATA_VERSION=window\.NETPSY_DATA_VERSION\|\|['"](\d+\.\d+\.\d+)['"];/);
assert.ok(runtimeFallbackMatch, 'app/runtime.js must declare a SemVer DATA_VERSION fallback.');
assert.equal(runtimeFallbackMatch[1], releaseVersion, 'app/runtime.js DATA_VERSION fallback must match content-version.js.');
const appVersionMatch = appLoaderSource.match(/const VERSION=window\.NETPSY_DATA_VERSION\|\|['"](\d+\.\d+\.\d+)['"];/);
assert.ok(appVersionMatch, 'app.js must read window.NETPSY_DATA_VERSION with a SemVer fallback.');
assert.equal(appVersionMatch[1], releaseVersion, 'app.js VERSION fallback must match content-version.js.');
assert.ok(appLoaderSource.includes("config.src='./supabase-config.js?v='+VERSION;"), 'app.js must version supabase-config.js with VERSION.');
assert.ok(appLoaderSource.includes("auth.src='./app/supabase-auth.js?v='+VERSION;"), 'app.js must version supabase-auth.js with VERSION.');
assert.ok(appLoaderSource.includes("navScript.src='./app/admin-navigation.js?v='+VERSION;"), 'app.js must version admin-navigation.js with VERSION.');
assert.ok(appLoaderSource.includes("runtime.src='./app/runtime.js?v='+VERSION;"), 'app.js must version runtime.js with VERSION.');
assert.equal(registry.version, releaseVersion, 'content-pools/registry.json version must match content-version.js.');
assert.match(serviceWorker, /['"]\.\/learner\.html['"]/, 'The learner dashboard must be included in the offline shell cache.');
assert.match(runtime, /const dueCount=dueItems\(\)\.length;/, 'The homepage daily actions must calculate the current due-revision count.');
assert.match(runtime, /daily-focus-revision/, 'The homepage must expose a dedicated revision action.');
assert.match(runtime, /Start with the next concept|START LEARNING/, 'The start page must take learners directly to the learning dashboard without profiling.');
assert.match(runtime, /masteryAmongLearned/, 'Progress must distinguish mastery among learned concepts from syllabus-wide mastery coverage.');
assert.match(runtime, /contentPending/, 'Progress must disclose syllabus concepts without released learning content.');
assert.match(runtime, /placeholderPattern\.test\(text\)\)return false/, 'Generic scaffold text must not be counted as learner-ready lesson content.');
assert.match(runtime, /'revision','progress'\]\)/, 'The progress page must load the micro-topic pool before calculating content availability.');
assert.match(runtime, /content\/active-recall\/active_recall\.json/, 'Progressive prefetch must use the existing active-recall pool.');
assert.doesNotMatch(runtime, /data\/content-indexes\//, 'Progressive prefetch must not request the removed content-indexes directory.');
assert.match(runtime, /micro-support-grid/, 'Micro-topic pages must provide the three learning-support cards.');
assert.match(runtime, /Short Notes/, 'Micro-topic pages must expose concise short notes.');
assert.match(runtime, /I Understand/, 'Micro-topic pages must provide an understanding self-check.');
assert.match(runtime, /Detailed Explanation/, 'Micro-topic pages must expose progressive detailed explanation.');
assert.match(runtime, /if\(page==='microtopic'\|\|page==='deep-dive'\)await loadPool\('deepDive'\)/, 'Deep Dive content must load only on pages that display it.');
assert.doesNotMatch(runtime, /start-progress|start-step|start-profile/, 'The unused learner profiling questionnaire must not add a setup step.');
assert.match(runtime, /s\.coverage>=s\.mastery\+25/, 'Progress interpretation must compare coverage and mastery using the same syllabus-wide denominator.');
const syllabus = JSON.parse(fs.readFileSync(path.join(root, 'data/syllabus-index.json'), 'utf8'));
const microContent = JSON.parse(fs.readFileSync(path.join(root, 'content/microtopics/micro_topics.json'), 'utf8'));
assert.ok(syllabus.units.length === 10, 'The syllabus must retain all ten navigational units.');
assert.ok(microContent && typeof microContent === 'object' && !Array.isArray(microContent), 'The micro-topic content pool must be valid JSON, even when no lessons are published yet.');
const expectedMicroKeys = new Set(syllabus.units.flatMap(unit => (unit.topics || []).flatMap(topic => (topic.microtopics || []).map(micro => [unit.id, topic.id, micro.id].join('-')))));
const orphanContentKeys = Object.keys(microContent).filter(key => !expectedMicroKeys.has(key));
assert.deepEqual(orphanContentKeys, [], 'Micro-topic content must map to a real syllabus micro-topic.');
const lessonFields = ['expert_explanation', 'detailed_explanation', 'deep_learning', 'deep', 'content_notes', 'study_notes', 'application_question', 'recall_cue', 'memory_hook', 'exam_takeaway'];
const lessonText = record => lessonFields.map(field => {
  const value = record?.[field];
  return Array.isArray(value) ? value.map(item => typeof item === 'object' && item ? JSON.stringify(item) : String(item || '')).join(' ')
    : value && typeof value === 'object' ? JSON.stringify(value) : String(value || '');
}).join(' ').replace(/\\s+/g, ' ').trim();
const publishedLessons = Object.entries(microContent).filter(([, record]) => (record?.has_learning_content === true || lessonText(record).length >= 80) && !/source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material/i.test([record?.explanation, record?.expert_explanation, record?.content_notes].filter(Boolean).join(' ')));
const placeholderLessons = publishedLessons.filter(([, record]) => /(?:ACADEMIC CORE|MICRO-TOPIC MAP|SOURCE BASIS|EXAM USE)/i.test(lessonText(record)));
const sourceMappedLessons = publishedLessons.filter(([, record]) => Array.isArray(record?.sources) && record.sources.length > 0);
const genericExplanationPattern = /source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material/i;
const genericExplanationLessons = Object.entries(microContent).filter(([, record]) =>
  genericExplanationPattern.test([record?.explanation, record?.expert_explanation, record?.content_notes].filter(Boolean).join(' '))
);
const genericRevisionChecks = Object.values(microContent).filter(record =>
  record?.revision_check === 'Recall the central idea and two supporting points before checking the note.'
).length;
const emptyShortNotes = Object.values(microContent).filter(record => !Array.isArray(record?.key_points) || record.key_points.length === 0).length;
assert.ok(genericExplanationLessons.length < expectedMicroKeys.size * 0.2, 'Generic placeholder explanations must remain below 20% of the syllabus content pool.');
assert.equal(sourceMappedLessons.length, publishedLessons.length, 'Every learner-ready micro-topic must retain at least one source ID.');
console.log('Micro-topic audit: ' + publishedLessons.length + '/' + expectedMicroKeys.size + ' learner-ready records; ' + sourceMappedLessons.length + ' with source IDs; ' + genericExplanationLessons.length + ' generic explanations; ' + genericRevisionChecks + ' generic revision prompts; ' + emptyShortNotes + ' records with empty short-note key points; ' + placeholderLessons.length + ' containing syllabus-scaffold labels.');

function createServiceWorkerHarness(fetchImpl) {
  const listeners = new Map();
  const stores = new Map();
  class MockRequest {
    constructor(input, init = {}) {
      this.url = typeof input === 'string' ? input : input.url;
      this.method = (init.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
      this.cache = init.cache || (typeof input === 'object' && input.cache) || 'default';
    }
  }
  class MockResponse {
    constructor(body, init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.ok = this.status >= 200 && this.status < 300;
    }
    clone() {
      return new MockResponse(this.body, { status: this.status });
    }
    async text() {
      return String(this.body);
    }
    async json() {
      return JSON.parse(String(this.body));
    }
  }
  function makeCache(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return {
      async put(req, res) {
        const url = typeof req === 'string' ? req : req.url;
        map.set(url, res.clone());
      },
      async match(req) {
        const url = typeof req === 'string' ? req : req.url;
        const found = map.get(url);
        return found ? found.clone() : undefined;
      },
      async delete(req) {
        const url = typeof req === 'string' ? req : req.url;
        return map.delete(url);
      },
      async keys() {
        return Array.from(map.keys()).map(url => new MockRequest(url));
      },
      async addAll(urls) {
        for (const raw of urls) {
          const resolved = new URL(raw, 'https://example.test/NET-Psychology/sw.js').href;
          map.set(resolved, new MockResponse('precached:' + raw, { status: 200 }));
        }
      }
    };
  }
  const caches = {
    async open(name) {
      return makeCache(name);
    },
    async keys() {
      return Array.from(stores.keys());
    },
    async delete(name) {
      return stores.delete(name);
    },
    async match(req) {
      const url = typeof req === 'string' ? req : req.url;
      for (const map of stores.values()) {
        if (map.has(url)) return map.get(url).clone();
      }
      return undefined;
    }
  };
  const self = {
    location: new URL('https://example.test/NET-Psychology/sw.js'),
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} }
  };
  const context = vm.createContext({
    self,
    caches,
    URL,
    Request: MockRequest,
    Response: MockResponse,
    fetch: (req, init) => fetchImpl(req, init, MockResponse)
  });
  vm.runInContext(serviceWorker, context, { filename: 'sw.js' });
  const cacheName = 'netpsych-shell-v' + releaseVersion;
  return {
    MockRequest,
    MockResponse,
    stores,
    cacheName,
    async dispatchFetch(url) {
      const waitPromises = [];
      let responsePromise = null;
      const event = {
        request: new MockRequest(url, { method: 'GET' }),
        respondWith(promise) {
          responsePromise = Promise.resolve(promise);
        },
        waitUntil(promise) {
          waitPromises.push(Promise.resolve(promise));
        }
      };
      listeners.get('fetch')(event);
      const response = responsePromise ? await responsePromise : null;
      await Promise.all(waitPromises);
      return response;
    },
    async dispatchMessage(data) {
      const waitPromises = [];
      const event = {
        data,
        waitUntil(promise) {
          waitPromises.push(Promise.resolve(promise));
        }
      };
      listeners.get('message')(event);
      await Promise.all(waitPromises);
    }
  };
}

async function runServiceWorkerContractTests() {
  const fetchCalls = [];
  let offline = false;
  let contentVersionPayload = 'window.NETPSY_DATA_VERSION = "1.11.21";';
  const harness = createServiceWorkerHarness(async (req, init, MockResponse) => {
    const url = typeof req === 'string' ? req : req.url;
    const cacheMode = init?.cache || (typeof req === 'object' ? req.cache : undefined);
    fetchCalls.push({ url, cacheMode });
    if (offline) throw new Error('Network offline');
    if (url.includes('content-version.js')) {
      return new MockResponse(contentVersionPayload, { status: 200 });
    }
    if (url.includes('syllabus-index.json')) {
      const parsed = new URL(url);
      return new MockResponse(JSON.stringify({ version: parsed.searchParams.get('v') || 'unversioned' }), { status: 200 });
    }
    if (url.includes('questions.json')) {
      const parsed = new URL(url);
      return new MockResponse(JSON.stringify({ pool: 'questions', version: parsed.searchParams.get('v') || 'unversioned' }), { status: 200 });
    }
    return new MockResponse('ok:' + url, { status: 200 });
  });

  // 1. Versioned RUNTIME_DATA cache keys and pruning of older versions
  const syllabusV1 = 'https://example.test/NET-Psychology/data/syllabus-index.json?v=1.11.20';
  const syllabusV2 = 'https://example.test/NET-Psychology/data/syllabus-index.json?v=1.11.21';
  const resV1 = await harness.dispatchFetch(syllabusV1);
  assert.deepEqual(await resV1.json(), { version: '1.11.20' }, 'Initial versioned syllabus fetch should return v1.11.20.');
  const cacheMap = harness.stores.get(harness.cacheName);
  assert.ok(cacheMap.has(syllabusV1), 'RUNTIME_DATA must be cached with its ?v= query key.');

  const resV2 = await harness.dispatchFetch(syllabusV2);
  assert.deepEqual(await resV2.json(), { version: '1.11.21' }, 'Newer versioned syllabus fetch must return fresh v1.11.21 instead of stale v1.11.20.');
  assert.ok(cacheMap.has(syllabusV2), 'Newer RUNTIME_DATA version must be stored under its ?v= key.');
  assert.ok(!cacheMap.has(syllabusV1), 'Older cached RUNTIME_DATA entry for the same pathname must be deleted after newer version is stored.');

  // 2. NETPSY_PREFETCH preserves versioned cache keys and prunes older versions
  const questionsV1 = 'https://example.test/NET-Psychology/content/questions/questions.json?v=1.11.20';
  const questionsV2 = 'https://example.test/NET-Psychology/content/questions/questions.json?v=1.11.21';
  await harness.dispatchMessage({ type: 'NETPSY_PREFETCH', urls: [questionsV1] });
  assert.ok(cacheMap.has(questionsV1), 'NETPSY_PREFETCH must cache RUNTIME_DATA under its versioned ?v= key.');
  await harness.dispatchMessage({ type: 'NETPSY_PREFETCH', urls: [questionsV2] });
  assert.ok(cacheMap.has(questionsV2), 'NETPSY_PREFETCH must store the newer versioned ?v= key.');
  assert.ok(!cacheMap.has(questionsV1), 'NETPSY_PREFETCH must prune older cached versions for the same pathname.');

  // 3. content-version.js is served network-first with cache update and offline fallback
  const contentVersionUrl = 'https://example.test/NET-Psychology/content-version.js';
  cacheMap.set(contentVersionUrl, new harness.MockResponse('window.NETPSY_DATA_VERSION = "1.11.20";', { status: 200 }));
  fetchCalls.length = 0;
  const freshCv = await harness.dispatchFetch(contentVersionUrl);
  assert.equal(await freshCv.text(), contentVersionPayload, 'content-version.js must return the fresh network response instead of stale cache.');
  assert.equal(fetchCalls[0]?.cacheMode, 'no-store', 'content-version.js must fetch with cache: no-store.');
  assert.equal(await cacheMap.get(contentVersionUrl).text(), contentVersionPayload, 'content-version.js network success must update the cached copy.');

  offline = true;
  const offlineCv = await harness.dispatchFetch(contentVersionUrl);
  assert.equal(await offlineCv.text(), contentVersionPayload, 'content-version.js must fall back to the cached copy when offline.');

  // 4. Offline fallback for versioned RUNTIME_DATA returns cached entry with same pathname
  const syllabusV3 = 'https://example.test/NET-Psychology/data/syllabus-index.json?v=1.11.22';
  const offlineSyllabus = await harness.dispatchFetch(syllabusV3);
  assert.deepEqual(await offlineSyllabus.json(), { version: '1.11.21' }, 'Offline fetch for an uncached RUNTIME_DATA version must fall back to the cached entry for the same pathname.');
  offline = false;

  // 5. Preview requests bypass cache completely
  fetchCalls.length = 0;
  const previewUrls = [
    'https://example.test/NET-Psychology/data/syllabus-index.json?v=1.11.21&preview=1',
    'https://example.test/NET-Psychology/content/questions/questions.json?v=1.11.21&previewQuestion=42',
    'https://example.test/NET-Psychology/data/syllabus-index.json?v=1.11.21&previewData=12345'
  ];
  for (const previewUrl of previewUrls) {
    const cacheSizeBefore = cacheMap.size;
    const previewRes = await harness.dispatchFetch(previewUrl);
    assert.ok(previewRes && previewRes.ok, 'Preview request must return network response: ' + previewUrl);
    assert.equal(cacheMap.size, cacheSizeBefore, 'Preview request must not write to cache: ' + previewUrl);
  }
  assert.equal(fetchCalls.length, previewUrls.length, 'Every preview request must go directly to the network.');
  assert.ok(fetchCalls.every(call => call.cacheMode === 'no-store'), 'Preview requests must use cache: no-store.');
}

runServiceWorkerContractTests()
  .then(() => {
    console.log('Runtime contract checks passed: aligned SemVer (' + releaseVersion + '), service worker versioned cache/prefetch/network-first/offline/preview rules, routes, question categories, offline learner shell, daily revision action, optional onboarding, progress denominator and content-pool validity; ' + appPages.length + ' app.js-powered pages map to a renderer.');
  })
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
