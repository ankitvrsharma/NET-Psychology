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
const checkSiteMatch = adminSource.match(/async function checkSite\(([^)]*)\)\{([\s\S]*?)\n\}/);
assert.ok(checkSiteMatch, 'Admin must define async checkSite.');
assert.match(checkSiteMatch[1], /poolsHealthy/, 'checkSite must accept poolsHealthy from Wave 1.');
assert.ok(
  adminSource.includes("const SITE_SHELL_PATHS=['./index.html','./app/runtime.js','./style.css'];"),
  'Admin must declare SITE_SHELL_PATHS with only the 3 shell assets.'
);
assert.ok(
  adminSource.includes("const ADMIN_POOL_PATHS=["),
  'Admin must share ADMIN_POOL_PATHS across dashboard and reloadAdminContent.'
);
assert.match(
  adminSource,
  /method:\s*'HEAD'/,
  'Admin shell health probes must use HTTP HEAD.'
);
assert.match(
  adminSource,
  /status===405\|\|head\.status===501/,
  'Admin shell health probes must fall back to GET only on HTTP 405 or 501.'
);
assert.doesNotMatch(
  checkSiteMatch[2],
  /syllabus-index\.json|micro_topics\.json|deep_dive\.json|active_recall\.json|revision_guidance\.json|practice_mcqs\.json|questions\.json/,
  'checkSite must not re-download the 7 already-loaded JSON pools.'
);
assert.doesNotMatch(
  adminSource,
  /await\s+checkSite\s*\(/,
  'dashboard must not block renderQueue on await checkSite().'
);
assert.match(
  adminSource,
  /renderQueue\(\);[\s\S]*?checkSite\(true\)\.then\(/,
  'dashboard must run checkSite(true) asynchronously without blocking renderQueue.'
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
const navPages = [];
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  if (/\bid=["']site-navigation["']/i.test(html)) {
    assert.ok(
      /<button\b[^>]*\bclass=["'][^"']*\bmenu-toggle\b[^"']*["']/i.test(html),
      file + ' declares #site-navigation but is missing a .menu-toggle button.'
    );
    assert.ok(
      /<script\b[^>]*\bsrc=["'][^"']*(?:app\/mobile-nav\.js|app\.js)(?:\?[^"']*)?["']/i.test(html),
      file + ' declares #site-navigation but does not load app/mobile-nav.js or app.js.'
    );
    navPages.push(file);
  }
  if (!/<script\b[^>]*\bsrc=["'][^"']*app\.js(?:\?[^"']*)?["']/i.test(html)) continue;
  const page = html.match(/<body\b[^>]*\bdata-page=["']([^"']+)["']/i)?.[1];
  assert.ok(page, file + ' loads app.js but has no body data-page.');
  assert.ok(routeKeys.has(page), file + ' declares data-page="' + page + '" but the shared runtime has no renderer for it.');
  appPages.push(file);
}
assert.ok(appPages.length > 0, 'Expected to validate at least one app.js-powered page.');
assert.ok(navPages.length > 0, 'Expected to validate at least one page declaring #site-navigation.');
assert.match(runtime, /function normalizeQuestionPool\(pool\)/, 'Question-bank collections must preserve canonical MCQ/PYQ categories.');
assert.match(runtime, /qs=qs\.filter\(q=>questionCategory\(q\)===types\[0\]\)/, 'Practice filters must use canonical question categories, not optional source tags.');
assert.match(runtime, /No standalone MCQs are available in the question bank yet/, 'An empty MCQ category must explain the current content limitation.');
assert.match(runtime, /p\.mcqHistory\|\|\[\]\)\.some\(item=>item\.correct===true\)/, 'Mastery must require successful application, not recall and revision alone.');
assert.match(runtime, /function progressSummary\(\)[\s\S]*?p\.mcqHistory\|\|\[\]\)\.filter\([^)]*source!==['"]practice['"][^)]*source!==['"]daily['"]/, 'progressSummary must filter practice-sourced mcqHistory entries before combining with _practiceHistory.');
assert.match(runtime, /function recordPracticeAnswer\(/, 'Practice workflows must share one authoritative answer-recording helper.');
assert.match(runtime, /function isMasteredProgress\(/, 'Mastery evaluation must be shared between spaced revision and practice recording.');
assert.doesNotMatch(runtime, /function wireMCQ\(/, 'Unused wireMCQ dead code must remain removed.');

assert.match(runtime, /revisionGuidance:\s*'content\/revision\/revision_guidance\.json'/, 'CONTENT_POOL_PATHS must register the canonical revisionGuidance content pool.');
const revisionGuidancePath = path.join(root, 'content/revision/revision_guidance.json');
assert.ok(fs.existsSync(revisionGuidancePath), 'content/revision/revision_guidance.json must exist.');
const revisionGuidancePool = JSON.parse(fs.readFileSync(revisionGuidancePath, 'utf8'));
assert.ok(revisionGuidancePool && typeof revisionGuidancePool === 'object' && !Array.isArray(revisionGuidancePool), 'revision_guidance.json must be a valid JSON object.');
const revisionFnMatch = runtime.match(/function revision\(\)\{[\s\S]*?\n\}/);
assert.ok(revisionFnMatch, 'Expected revision() renderer in app/runtime.js.');
assert.match(revisionFnMatch[0], /(?:active-recall\.html\?unit=[^"]+&from=revision|activeRecallHref\([^)]+from:'revision'[^)]*\))/, 'revision() must route due concepts directly to active-recall.html with from=revision.');
assert.doesNotMatch(revisionFnMatch[0], /microtopic\.html\?unit=[^"]+&from=revision">REVISE →<\/a>/, 'revision() must not route due concepts to microtopic.html before recall.');
assert.match(runtime, /activeRecallHref\(u,t,m,[^;]*from:'revision'/, 'micro() must preserve from=revision on recallHref.');
const scheduleRevisionMatch = runtime.match(/function scheduleRevision\([\s\S]*?\n\}/);
assert.ok(scheduleRevisionMatch, 'Expected scheduleRevision() definition in app/runtime.js.');
{
  const vm = require('node:vm');
  const runSchedule = (initialRecord, rating) => {
    const store = { '1-1-1': { ...initialRecord } };
    const ctx = {
      getP: k => store[k] || { status: 'NEW', stage: 0, lastCompletedStage: -1 },
      isMasteredProgress: (p, c = Number(p?.revisionCount) || 0) => Boolean(p && p.learnedAt && p.recallCompletedAt && (p.mcqHistory || []).some(i => i.correct === true) && c >= 2),
      window: {},
      setP: (k, patch) => { store[k] = { ...(store[k] || {}), ...patch }; return store[k]; },
      Date,
      Number,
      Math,
      Array,
      Boolean
    };
    vm.runInNewContext(scheduleRevisionMatch[0], ctx);
    const returned = vm.runInNewContext(`scheduleRevision('1-1-1', ${JSON.stringify(rating)})`, ctx);
    return { record: store['1-1-1'], returned };
  };
  const masteryEligible = {
    learnedAt: '2026-01-01T00:00:00.000Z',
    recallCompletedAt: '2026-01-01T00:10:00.000Z',
    mcqHistory: [{ correct: true }],
    revisionCount: 1,
    nextInterval: 3
  };
  const againResult = runSchedule(masteryEligible, 'again');
  assert.equal(againResult.record.status, 'RETENTION', 'scheduleRevision("again") must never set MASTERED.');
  assert.equal(againResult.record.nextInterval, 1, 'scheduleRevision("again") must reset nextInterval to 1.');
  assert.ok(againResult.record.next && Number.isFinite(Date.parse(againResult.record.next)), 'scheduleRevision("again") must schedule a non-null next timestamp.');
  assert.ok(againResult.returned instanceof Date, 'scheduleRevision("again") must return a Date.');
  const hardResult = runSchedule(masteryEligible, 'hard');
  assert.equal(hardResult.record.status, 'RETENTION', 'scheduleRevision("hard") must never set MASTERED.');
  assert.ok(hardResult.record.next && Number.isFinite(Date.parse(hardResult.record.next)), 'scheduleRevision("hard") must schedule a non-null next timestamp.');
  assert.ok(hardResult.returned instanceof Date, 'scheduleRevision("hard") must return a Date.');
  const goodResult = runSchedule(masteryEligible, 'good');
  assert.equal(goodResult.record.status, 'MASTERED', 'scheduleRevision("good") should graduate eligible concepts to MASTERED.');
  assert.equal(goodResult.record.next, null, 'scheduleRevision("good") should clear next when MASTERED.');
  assert.equal(goodResult.returned, null, 'scheduleRevision("good") should return null when MASTERED.');
  const easyResult = runSchedule(masteryEligible, 'easy');
  assert.equal(easyResult.record.status, 'MASTERED', 'scheduleRevision("easy") should graduate eligible concepts to MASTERED.');
  assert.equal(easyResult.record.next, null, 'scheduleRevision("easy") should clear next when MASTERED.');
  assert.equal(easyResult.returned, null, 'scheduleRevision("easy") should return null when MASTERED.');
  const noMcqGood = runSchedule({ ...masteryEligible, mcqHistory: [{ correct: false }] }, 'good');
  assert.equal(noMcqGood.record.status, 'RETENTION', 'scheduleRevision("good") must still require a correct MCQ before MASTERED.');
}
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
assert.match(serviceWorker, /const CACHE='netpsych-shell-v1\.11\.21';/, 'The shell cache must be versioned when its precache manifest changes.');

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
assert.match(appLoaderSource, /supabase-config\.js\?v=['"]\+VERSION/, 'app.js must version supabase-config.js with VERSION.');
assert.match(appLoaderSource, /app\/supabase-auth\.js\?v=['"]\+VERSION/, 'app.js must version supabase-auth.js with VERSION.');
assert.match(appLoaderSource, /app\/admin-navigation\.js\?v=['"]\+VERSION/, 'app.js must version admin-navigation.js with VERSION.');
assert.match(appLoaderSource, /app\/runtime\.js\?v=['"]\+VERSION/, 'app.js must version runtime.js with VERSION.');
assert.equal(registry.version, releaseVersion, 'content-pools/registry.json version must match content-version.js.');

assert.match(serviceWorker, /const CACHE='netpsych-shell-v1\.11\.21';/, 'The shell cache must be versioned when its precache manifest changes.');
assert.match(serviceWorker, /questions-index\.json/, 'The service worker must allowlist questions-index.json.');
assert.match(serviceWorker, /UNIT_SHARD_PATTERN=/, 'The service worker must allowlist unit shard JSON paths.');

const styleVersions = new Set();
const homeCssPages = [];
const adminCssPages = [];
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const styleMatch = html.match(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']style\.css\?v=([^"']+)["'][^>]*>/i);
  assert.ok(styleMatch, file + ' must link style.css with a semantic version query string (?v=MAJOR.MINOR.PATCH).');
  assert.match(styleMatch[1], /^\d+\.\d+\.\d+$/, file + ' style.css version must be MAJOR.MINOR.PATCH semantic versioning: ' + styleMatch[1]);
  styleVersions.add(styleMatch[1]);
  if (/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']home\.css(?:\?[^"']*)?["'][^>]*>/i.test(html)) homeCssPages.push(file);
  if (/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']admin\.css(?:\?[^"']*)?["'][^>]*>/i.test(html)) adminCssPages.push(file);
}
assert.equal(styleVersions.size, 1, 'All root HTML files must share one consistent style.css version query string, found: ' + [...styleVersions].join(', '));
assert.deepEqual(homeCssPages, ['index.html'], 'Only index.html may load home.css.');
assert.deepEqual(adminCssPages, ['admin.html'], 'Only admin.html may load admin.css.');
assert.match(serviceWorker, /const CACHE='netpsych-shell-v1\.11\.21';/, 'The shell cache must be versioned when its precache manifest changes.');
assert.match(serviceWorker, /['"]\.\/home\.css['"]/, 'The homepage stylesheet must be included in the offline shell cache.');
assert.match(serviceWorker, /['"]\.\/admin\.css['"]/, 'The admin stylesheet must be included in the offline shell cache.');
assert.match(serviceWorker, /['"]\.\/learner\.html['"]/, 'The learner dashboard must be included in the offline shell cache.');
assert.match(serviceWorker, /'revision_guidance\.json'/, 'Service worker RUNTIME_DATA must include revision_guidance.json.');
assert.match(serviceWorker, /'practice_mcqs\.json'/, 'Service worker RUNTIME_DATA must include practice_mcqs.json.');
assert.match(serviceWorker, /url\.searchParams\.has\('preview'\)\|\|url\.searchParams\.has\('previewQuestion'\)\|\|url\.searchParams\.has\('previewData'\)/, 'Service worker must keep preview requests bypassing caches.');
assert.doesNotMatch(serviceWorker, /refresh=fetch\(req,\{cache:'no-store'\}\)/, 'Service worker must not run unconditional cache:no-store background refreshes on cached hits.');
const fetchJsonBlock = runtime.match(/async function fetchJSON\([\s\S]*?\n\}/)?.[0] || '';
assert.ok(fetchJsonBlock, 'Runtime must define fetchJSON.');
assert.match(fetchJsonBlock, /\{cache:previewRequest\?'no-store':'default'\}/, 'fetchJSON must use cache:default for non-preview requests and cache:no-store only for preview requests.');
assert.doesNotMatch(fetchJsonBlock, /,\{cache:'no-store'\}\)/, 'fetchJSON must not pass unconditional cache:no-store.');
assert.match(runtime, /fetch\('\.\/data\/site-studio\.json\?v='\+Date\.now\(\),\{cache:'no-store'\}\)/, 'Homepage Site Studio copy must remain outside immutable versioned caching.');

assert.doesNotMatch(serviceWorker, /['"]\.\/admin\.html['"]/, 'The learner offline shell must not precache admin.html.');
assert.doesNotMatch(serviceWorker, /['"]\.\/admin\.js['"]/, 'The learner offline shell must not precache admin.js.');

for (const iconAsset of [
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png',
  './assets/icons/apple-touch-icon.png'
]) {
  assert.ok(fs.existsSync(path.join(root, iconAsset)), 'Missing required PWA icon file: ' + iconAsset);
  assert.ok(serviceWorker.includes("'" + iconAsset + "'") || serviceWorker.includes('"' + iconAsset + '"'), 'sw.js must precache ' + iconAsset);
}
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
assert.ok(Array.isArray(manifest.icons), 'manifest.webmanifest must declare an icons array.');
for (const icon of manifest.icons) {
  assertLocalTargetExists(icon.src, 'manifest.webmanifest');
}
assert.ok(manifest.icons.some(icon => icon.type === 'image/png' && icon.sizes === '192x192'), 'manifest.webmanifest must include a 192x192 PNG icon.');
assert.ok(manifest.icons.some(icon => icon.type === 'image/png' && icon.sizes === '512x512' && (icon.purpose || 'any').split(/\s+/).includes('any')), 'manifest.webmanifest must include a 512x512 PNG icon.');
assert.ok(manifest.icons.some(icon => icon.type === 'image/png' && icon.sizes === '512x512' && (icon.purpose || '').split(/\s+/).includes('maskable')), 'manifest.webmanifest must include a 512x512 maskable PNG icon.');
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  assert.match(html, /<link\b[^>]*\brel=["']manifest["'][^>]*\bhref=["']manifest\.webmanifest["']/i, file + ' must link manifest.webmanifest.');
  assert.match(html, /<link\b[^>]*\brel=["']apple-touch-icon["'][^>]*\bhref=["']assets\/icons\/apple-touch-icon\.png["']/i, file + ' must link apple-touch-icon.png.');
  assert.match(html, /<link\b[^>]*\brel=["']icon["'][^>]*\bhref=["']assets\/icons\/icon(?:-192\.png|\.svg)["']/i, file + ' must declare an icon link.');
}
assert.match(runtime, /function initInstallPrompt\(\)/, 'Shared runtime must define initInstallPrompt.');
assert.match(runtime, /beforeinstallprompt/, 'Shared runtime must handle beforeinstallprompt events.');
assert.match(runtime, /appinstalled/, 'Shared runtime must handle appinstalled events.');

assert.match(serviceWorker, /['"]\.\/learner\.html['"]/, 'The learner dashboard must be included in the offline shell cache.');
assert.match(serviceWorker, /availability\.json/, 'The service worker must allowlist the content availability manifest.');
assert.match(serviceWorker, /microtopics\\\/\(\?:items\|topics\)/, 'The service worker must allowlist micro-topic item and topic shards.');

assert.match(serviceWorker, /['"]question-counts\.json['"]/, 'question-counts.json must be registered in service worker RUNTIME_DATA.');
assert.match(runtime, /function questionCountFor\(u,t,m\)/, 'Runtime must define questionCountFor to read the lightweight question count map.');
assert.match(runtime, /qCount=questionCountFor\(u\.id,t\.id,m\.id\)/, 'topicPage and micro must use questionCountFor for mapped question counts.');
assert.match(runtime, /MCQs \(Coming soon\)/, 'practice must disable the MCQs button when standalone MCQs are empty.');
assert.match(runtime, /PYQs are pre-selected\. Standalone MCQs are coming soon\./, 'practice must explain that PYQs are pre-selected while standalone MCQs are coming soon.');
assert.match(runtime, /practice-session\.html\?unit='\+encodeURIComponent\(u\.id\)\+'&topic='\+encodeURIComponent\(t\.id\)\+'&micro='\+encodeURIComponent\(/, 'micro must link to practice-session.html with unit, topic, and micro params when mapped PYQs exist.');
const questionCountsPath = path.join(root, 'data/question-counts.json');
assert.ok(fs.existsSync(questionCountsPath), 'data/question-counts.json must exist.');
const questionCounts = JSON.parse(fs.readFileSync(questionCountsPath, 'utf8'));
const rawQuestions = JSON.parse(fs.readFileSync(path.join(root, 'content/questions/questions.json'), 'utf8'));
const expectedCounts = {};
const taggedQuestions = Array.isArray(rawQuestions)
  ? rawQuestions.map(q => [q, String(q.questionCategory || q.type || '').toLowerCase().includes('pyq') ? 'pyq' : 'mcq'])
  : [...(rawQuestions.pyq || []).map(q => [q, 'pyq']), ...(rawQuestions.practice || []).map(q => [q, 'mcq'])];
for (const [q, cat] of taggedQuestions) {
  if (q.unit == null || q.topic == null || q.micro == null) continue;
  const k = `${q.unit}-${q.topic}-${q.micro}`;
  if (!expectedCounts[k]) expectedCounts[k] = { pyq: 0, mcq: 0, total: 0 };
  if (cat === 'pyq') expectedCounts[k].pyq += 1;
  else if (cat === 'mcq') expectedCounts[k].mcq += 1;
  expectedCounts[k].total += 1;
}
assert.deepEqual(questionCounts, expectedCounts, 'data/question-counts.json must match content/questions/questions.json.');
assert.match(runtime, /const dueCount=dueItems\(\)\.length;/, 'The homepage daily actions must calculate the current due-revision count.');
assert.match(runtime, /function dueItems\(\)\{[^}]*CONTENT_POOLS\.microtopics\?all\(\):syllabusItems\(\)/, 'dueItems() must fall back to syllabusItems() when the micro-topic pool is not loaded.');
assert.match(runtime, /const activeRecallHref=\(u,t,m,extra=\{\}\)=>/, 'The runtime must expose an activeRecallHref helper for consistent recall routing.');
assert.match(runtime, /revision:\['content\/active-recall\/active_recall\.json'[^\]]*'content\/questions\/questions\.json'\]/, 'The revision page must prefetch active-recall and questions pools for recall-first revision.');
assert.match(runtime, /activeRecallHref\(x\.u,x\.t,x\.m,\{from:'revision'\}\)/, 'Revision due rows must route REVISE links directly to active-recall.html with from=revision.');
assert.match(runtime, /activeRecallHref\(due\[0\]\.u,due\[0\]\.t,due\[0\]\.m,\{from:'revision'\}\)/, 'Revision summary CTA must route directly to active-recall.html with from=revision.');
assert.match(runtime, /function micro\(\)\{[\s\S]*?activeRecallHref\(u,t,m,[^;]*from:'revision'/, 'micro() must preserve from=revision on active-recall links.');
assert.match(runtime, /function deepDive\(\)\{[\s\S]*?fromExtra[\s\S]*?microtopicHref\(u,t,m,fromExtra\)[\s\S]*?activeRecallHref\(u,t,m,fromExtra\)/, 'deepDive() must preserve from=revision/daily3 on back and active-recall links.');
assert.match(runtime, /daily-focus-revision/, 'The homepage must expose a dedicated revision action.');
assert.match(runtime, /Start with the next concept|START LEARNING/, 'The start page must take learners directly to the learning dashboard without profiling.');
assert.match(runtime, /masteryAmongLearned/, 'Progress must distinguish mastery among learned concepts from syllabus-wide mastery coverage.');
assert.match(runtime, /contentPending/, 'Progress must disclose syllabus concepts without released learning content.');
assert.match(runtime, /placeholderPattern\.test\(text\)\)return false/, 'Generic scaffold text must not be counted as learner-ready lesson content.');
assert.match(runtime, /'revision','progress'\]\)/, 'The progress page must load the micro-topic pool before calculating content availability.');
assert.match(runtime, /content\/active-recall\/active_recall\.json/, 'Progressive prefetch must use the existing active-recall pool.');
assert.match(runtime, /home:\[[^\]]*'content\/quick-learn\/quick_cards\.json'/, 'Homepage progressive prefetch must include the Quick Learn card pool.');
assert.match(runtime, /if\(page==='home'\)[\s\S]*?loadPool\('quickLearn'\)/, 'The homepage must asynchronously load the Quick Learn card pool.');
assert.match(runtime, /CONTENT_POOLS\.homeLearning\?\.quick_learn/, 'Quick Learn must preserve the homeLearning.quick_learn fallback card.');


assert.doesNotMatch(runtime, /data\/content-indexes\//, 'Progressive prefetch must not request the removed content-indexes directory.');
const prefetchScheduleMatch = runtime.match(/function scheduleProgressivePrefetch\(page\)\{([\s\S]*?)\n\}/);
assert.ok(prefetchScheduleMatch, 'Progressive prefetch scheduler must be defined.');
assert.match(runtime, /micro-support-grid/, 'Micro-topic pages must provide the three learning-support cards.');
assert.match(runtime, /Short Notes/, 'Micro-topic pages must expose concise short notes.');
assert.match(runtime, /I Understand/, 'Micro-topic pages must provide an understanding self-check.');
assert.match(runtime, /Detailed Explanation/, 'Micro-topic pages must expose progressive detailed explanation.');
assert.match(runtime, /if\(page==='active-recall'\)(?:await\s+|tasks\.push\()loadPool\('activeRecall'\)/, 'Active Recall must load only the activeRecall pool (and optional guidance), not the question bank.');
const activeRecallMatch = runtime.match(/function activeRecall\(\)\{([\s\S]*?)\n\}/);
assert.ok(activeRecallMatch, 'Expected activeRecall renderer definition in app/runtime.js.');
assert.doesNotMatch(activeRecallMatch[1], /\bpracticeFor\s*\(/, 'Active Recall must not call practiceFor or depend on PRACTICE_QUESTIONS.');
assert.doesNotMatch(runtime, /data\/verification-state\.json/, 'The learner runtime must not fetch unused verification-state.json.');
assert.doesNotMatch(runtime, /\bVERIFICATION_STATE\b|\blearnerVerificationTag\b/, 'Unused verification state helpers must not remain in app/runtime.js.');
const deepDivePoolCalls = [...runtime.matchAll(/loadPool\('deepDive'\)/g)];
assert.equal(deepDivePoolCalls.length, 1, 'Deep Dive content must only be requested from the guarded microtopic/deep-dive branch.');
assert.match(runtime, /if\(page==='microtopic'\|\|page==='deep-dive'\)(?:await\s+|tasks\.push\()loadPool\('deepDive'\)/, 'Deep Dive content must load only on pages that display it.');
assert.match(runtime, /loadPool\(['"]quickLearn['"]\)/, 'The homepage must hydrate the quickLearn pool asynchronously.');


const loadStudyDataMatch = runtime.match(/const loadStudyData=async\(\)=>\{([\s\S]*?)\n\};/);
assert.ok(loadStudyDataMatch, 'The shared runtime must define loadStudyData.');
const loadStudyDataBody = loadStudyDataMatch[1];
assert.doesNotMatch(runtime, /practiceQuestionHTML\(/, 'Practice review templates must use structuredQuestionHTML instead of the undefined practiceQuestionHTML helper.');
assert.match(runtime, /let answered=Boolean\(answers\[current\]\)/, 'Daily practice must declare answered with let so option clicks can mark a question answered.');

assert.match(runtime, /function structuredQuestionHTML\(q\)/, 'structuredQuestionHTML(q) must be defined for question and review rendering.');
assert.doesNotMatch(runtime, /\bpracticeQuestionHTML\s*\(/, 'Runtime review rendering must use structuredQuestionHTML(q), not the undefined practiceQuestionHTML(q).');
const dailyPracticeMatch = runtime.match(/function dailyPractice\(\)\{[\s\S]*?\n\}(?=\nfunction |\s*$)/);
assert.ok(dailyPracticeMatch, 'Expected dailyPractice() to be defined in app/runtime.js.');
assert.doesNotMatch(dailyPracticeMatch[0], /\bconst\b[^;]*\banswered\s*=/, 'dailyPractice() must not declare answered with const before reassigning it.');
assert.match(dailyPracticeMatch[0], /\blet\b[^;]*\banswered\s*=/, 'dailyPractice() must declare answered with let so answer clicks can update it.');
assert.match(dailyPracticeMatch[0], /(?:structuredQuestionHTML\(q\)|renderPracticeReviewSection\()/, 'dailyPractice() review rendering must call structuredQuestionHTML(q) or renderPracticeReviewSection().');
assert.match(runtime, /s\.coverage>=s\.mastery\+25/, 'Progress interpretation must compare coverage and mastery using the same syllabus-wide denominator.');
const learnPageMatch = runtime.match(/function learnPage\(\)\{([\s\S]*?)\n\}function learningAccountPrompt/);
assert.ok(learnPageMatch, 'The shared runtime must define learnPage().');
assert.match(learnPageMatch[1], /\.microtopics\b/, 'learnPage() must index microtopics when searching the Learn page.');
assert.match(learnPageMatch[1], /microtopicHref\(/, 'learnPage() must render direct micro-topic links using microtopicHref().');
assert.match(learnPageMatch[1], /topic\.html\?unit=/, 'learnPage() must render direct topic links for matching topics.');
assert.match(learnPageMatch[1], /No matching concepts found/, 'learnPage() must display an empty-state message when no units, topics, or micro-topics match.');
const learnHtml = fs.readFileSync(path.join(root, 'learn.html'), 'utf8');
assert.match(learnHtml, /placeholder="Search units, topics, or micro-topics"/, 'learn.html search input must indicate that units, topics, and micro-topics are searchable.');
const syllabus = JSON.parse(fs.readFileSync(path.join(root, 'data/syllabus-index.json'), 'utf8'));
const microContent = JSON.parse(fs.readFileSync(path.join(root, 'content/microtopics/micro_topics.json'), 'utf8'));
const quickCards = JSON.parse(fs.readFileSync(path.join(root, 'content/quick-learn/quick_cards.json'), 'utf8'));
assert.ok(syllabus.units.length === 10, 'The syllabus must retain all ten navigational units.');
assert.ok(microContent && typeof microContent === 'object' && !Array.isArray(microContent), 'The micro-topic content pool must be valid JSON, even when no lessons are published yet.');
assert.ok(quickCards && typeof quickCards === 'object' && !Array.isArray(quickCards), 'The quick-learn content pool must be a valid JSON object.');
const expectedMicroKeys = new Set(syllabus.units.flatMap(unit => (unit.topics || []).flatMap(topic => (topic.microtopics || []).map(micro => [unit.id, topic.id, micro.id].join('-')))));
const quickCardEntries = Object.values(quickCards).filter(card => card && card.id);
const canonicalQuickCards = quickCardEntries.filter(card => expectedMicroKeys.has([card.unit, card.topic, card.micro].join('-')));
const canonicalQuickMicroKeys = new Set(canonicalQuickCards.map(card => [card.unit, card.topic, card.micro].join('-')));
assert.ok(canonicalQuickCards.length > 0, 'Quick Learn must retain canonical cards mapped to syllabus micro-topics.');
assert.ok(canonicalQuickMicroKeys.size >= Math.floor(expectedMicroKeys.size * 0.7), 'Quick Learn must retain broad canonical syllabus coverage.');
const orphanContentKeys = Object.keys(microContent).filter(key => !expectedMicroKeys.has(key));
assert.deepEqual(orphanContentKeys, [], 'Micro-topic content must map to a real syllabus micro-topic.');
const lessonFields = ['expert_explanation', 'detailed_explanation', 'deep_learning', 'deep', 'content_notes', 'study_notes', 'application_question', 'recall_cue', 'memory_hook', 'exam_takeaway'];
const lessonText = record => lessonFields.map(field => {
  const value = record?.[field];
  return Array.isArray(value) ? value.map(item => typeof item === 'object' && item ? JSON.stringify(item) : String(item || '')).join(' ')
    : value && typeof value === 'object' ? JSON.stringify(value) : String(value || '');
}).join(' ').replace(/\s+/g, ' ').trim();
assert.doesNotMatch(runtime, /(?:^|[^\w:])\/\/[^\n]*\\n/m, 'Single-line comments in app/runtime.js must not contain literal \\n escape sequences.');
assert.doesNotMatch(runtime, /\/[^/\n]*\\\\r/, 'app/runtime.js must not contain double-escaped \\r regex literals.');
assert.doesNotMatch(runtime, /['"]\\\\n['"]/, 'app/runtime.js must not contain double-escaped \\n string literals.');
assert.doesNotMatch(runtime, /\/[^/\n]*\\\\s\+/, 'app/runtime.js must not contain double-escaped \\s+ regex literals.');
assert.doesNotMatch(runtime, /\/[^/\n]*\\\\\.html/, 'app/runtime.js must not contain double-escaped \\.html regex literals.');
assert.match(runtime, /^\s*renderNetCountdown\(summary\);/m, 'home() must call renderNetCountdown(summary) on an uncommented line.');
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
const qualityBaseline = JSON.parse(fs.readFileSync(path.join(root, 'data/content-quality-baseline.json'), 'utf8'));
const microBaseline = qualityBaseline?.pools?.microtopics || {};
assert.equal(placeholderLessons.length, 0, 'Published micro-topics must not contain internal syllabus-scaffold labels (ACADEMIC CORE, MICRO-TOPIC MAP, SOURCE BASIS, EXAM USE).');
assert.ok(genericExplanationLessons.length <= Number(microBaseline.placeholder_records ?? 0), 'Generic placeholder explanations exceeded committed baseline ratchet (' + genericExplanationLessons.length + ' > ' + (microBaseline.placeholder_records ?? 0) + ').');
assert.ok(genericRevisionChecks <= Number(microBaseline.generic_revision_checks ?? 0), 'Generic revision prompts exceeded committed baseline ratchet.');
assert.ok(emptyShortNotes <= Number(microBaseline.empty_key_points ?? 0), 'Empty short-note key points exceeded committed baseline ratchet.');
assert.equal(sourceMappedLessons.length, publishedLessons.length, 'Every learner-ready micro-topic must retain at least one source ID.');

const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const strippedCss = styleCss.replace(/\/\*[\s\S]*?\*\//g, '');
function extractCssRules(cssText) {
  const rules = [];
  let i = 0;
  const len = cssText.length;
  function scanBlock(mediaContext) {
    let header = '';
    while (i < len) {
      const ch = cssText[i];
      if (ch === '}') {
        i++;
        return;
      }
      if (ch === '{') {
        i++;
        const selector = header.trim();
        header = '';
        if (/^@(?:media|supports|layer|container|document)\b/i.test(selector)) {
          scanBlock(selector);
        } else {
          let depth = 1;
          let body = '';
          while (i < len && depth > 0) {
            if (cssText[i] === '{') depth++;
            else if (cssText[i] === '}') depth--;
            if (depth > 0) body += cssText[i];
            i++;
          }
          if (selector) rules.push({ media: mediaContext, selector, body });
        }
      } else {
        header += ch;
        i++;
      }
    }
  }
  scanBlock('');
  return rules;
}

const cssRules = extractCssRules(strippedCss);
const globalFocusRule = cssRules.find(
  rule => !rule.media && /:where\([^)]*\):focus-visible/i.test(rule.selector)
);
assert.ok(globalFocusRule, 'style.css must define a global :where(...):focus-visible rule.');
assert.match(
  globalFocusRule.body,
  /\boutline\s*:\s*(?!none\b|0(?:\s|;|!|$))[^;]+/i,
  'The global :focus-visible rule must declare a visible outline.'
);
assert.match(
  globalFocusRule.body,
  /\bbox-shadow\s*:\s*(?!none\b)[^;]+/i,
  'The global :focus-visible rule must declare a contrast separation box-shadow.'
);

const forcedColorsRules = cssRules.filter(rule => /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/i.test(rule.media));
assert.ok(
  forcedColorsRules.length > 0,
  'style.css must include a @media (forced-colors: active) block for Windows High Contrast mode.'
);
assert.ok(
  forcedColorsRules.some(
    rule => /:focus-visible/i.test(rule.selector) && /\boutline\s*:\s*[^;]*\bHighlight\b/i.test(rule.body)
  ),
  '@media (forced-colors: active) must define a :focus-visible outline using the system Highlight color.'
);

const suppressedFocusRules = cssRules.filter(rule => {
  if (!/:focus(?:-visible)?\b/i.test(rule.selector)) return false;
  return (
    /\boutline\s*:\s*(?:none|0(?:px|em|rem|%)?)(?:\s*!important)?\s*(?:;|$)/i.test(rule.body) ||
    /\boutline-style\s*:\s*none(?:\s*!important)?\s*(?:;|$)/i.test(rule.body) ||
    /\boutline-width\s*:\s*0(?:px|em|rem|%)?(?:\s*!important)?\s*(?:;|$)/i.test(rule.body)
  );
});
assert.deepEqual(
  suppressedFocusRules.map(rule => rule.selector),
  [],
  'style.css must not suppress outlines (outline: none / outline: 0) inside :focus or :focus-visible rules.'
);

const lowOpacityFocusOutlines = cssRules.filter(rule => {
  if (!/:focus(?:-visible)?\b/i.test(rule.selector)) return false;
  const outlineMatch = rule.body.match(/\boutline\s*:[^;]*rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/i);
  return Boolean(outlineMatch && Number(outlineMatch[1]) < 0.8);
});
assert.deepEqual(
  lowOpacityFocusOutlines.map(rule => rule.selector),
  [],
  'style.css must not use low-opacity rgba() outlines inside :focus or :focus-visible rules.'
);


assert.doesNotMatch(runtime, /\bpracticeQuestionHTML\b/, 'Review renderers must not call undefined practiceQuestionHTML.');
assert.match(runtime, /function structuredQuestionHTML\(q\)/, 'structuredQuestionHTML(q) must be defined for practice questions and completion reviews.');
const dailyPracticeStart = runtime.indexOf('function dailyPractice()');
const unitPageStart = runtime.indexOf('function unitPage()', dailyPracticeStart);
assert.ok(dailyPracticeStart >= 0 && unitPageStart > dailyPracticeStart, 'Expected dailyPractice() function block in app/runtime.js.');
assert.match(
  runtime.slice(dailyPracticeStart, unitPageStart),
  /(?:practice-review-item[\s\S]*structuredQuestionHTML\(q\)|renderPracticeReviewSection\()/,
  'dailyPractice() review renderer must use structuredQuestionHTML(q).'
);
const practiceStart = runtime.indexOf('function practice()');
const revisionStart = runtime.indexOf('function revision()', practiceStart);
assert.ok(practiceStart >= 0 && revisionStart > practiceStart, 'Expected practice() function block in app/runtime.js.');
const practiceBlock = runtime.slice(practiceStart, revisionStart);
assert.match(
  practiceBlock,
  /(?:practice-review-item[\s\S]*structuredQuestionHTML\(q\)|renderPracticeReviewSection\()/,
  'practice() timed review renderer must use structuredQuestionHTML(q).'
);
assert.doesNotMatch(
  practiceBlock,
  /option\.dataset\.value\)\.split\(['"]:['"]\)/,
  'practice-session scope restoration must compare option.dataset.value directly without colon splitting.'
);
assert.match(
  practiceBlock,
  /u\.scope===option\.dataset\.scope&&String\(u\.unit\|\|''\)===String\(option\.dataset\.unit\|\|''\)&&String\(u\.value\)===String\(option\.dataset\.value\)/,
  'practice-session scope restoration must match scope, unit, and dataset.value directly.'
);
assert.match(
  practiceBlock,
  /if\(canLaunch\)\{\s*\$\('\.practice-config'\)\.classList\.add\('session-hidden'\);\s*draw\(\);/,
  'practice-session restoration must keep .practice-config visible when no valid scope is restored.'
);
const allUnitParts = syllabus.units.flatMap(unit => (unit.parts || []).map(part => ({ unit: String(unit.id), id: String(part.id) })));
assert.equal(allUnitParts.length, 59, 'Expected 59 unit parts in data/syllabus-index.json.');
for (const part of allUnitParts) {
  assert.ok(!part.id.includes(':'), 'Unit part ID must not require colon splitting: ' + part.id);
  const savedUnit = { scope: 'part', unit: part.unit, value: part.id };
  const optionDataset = { scope: 'part', unit: part.unit, value: part.id };
  const restored = savedUnit.scope === optionDataset.scope
    && String(savedUnit.unit || '') === String(optionDataset.unit || '')
    && String(savedUnit.value) === String(optionDataset.value);
  assert.ok(restored, 'Unit part ' + part.id + ' (unit ' + part.unit + ') must restore cleanly.');
}
assert.match(
  runtime,
  /if\(page==='practice'\|\|page==='topic'\)[\s\S]*?PRACTICE_QUESTIONS=normalizeQuestionPool\(CONTENT_POOLS\.questions\);/,
  'loadStudyData() must load and normalize the questions pool for both practice and topic pages.'
);
assert.match(
  runtime.slice(dailyPracticeStart, unitPageStart),
  /let answered=Boolean\(answers\[current\]\)/,
  'dailyPractice() renderQuestion() must declare answered with let so selecting an option does not throw in strict mode.'
);
assert.match(
  runtime,
  /function practiceFor\(u,t,m\)\{\s*const microId=String\(m\?\?''\)\.includes\('-'\)\?String\(m\)\.split\('-'\)\.pop\(\):m;/,
  'practiceFor() must normalize composite micro-topic IDs (such as 1-1-1) before matching question micro IDs.'
);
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

async function runMicroAndPoolContractTests() {
  const unitShardPathFn = runtime.match(/function unitShardPath\([\s\S]*?\n\}/)?.[0];
  const fetchJsonFn = runtime.match(/async function fetchJSON\([\s\S]*?\n\}/)?.[0];
  const loadPoolFn = runtime.match(/async function loadPool\([\s\S]*?\n\}/)?.[0];
  const loadUnitShardFn = runtime.match(/async function loadUnitShard\([\s\S]*?\n\}/)?.[0];
  const microFn = runtime.match(/function micro\(\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(unitShardPathFn && fetchJsonFn && loadPoolFn && loadUnitShardFn && microFn, 'Expected pool loader helpers and micro() in app/runtime.js.');

  function createMicroContext(options = {}) {
    const query = new URLSearchParams(options.query || 'unit=1&topic=1&micro=1');
    const events = [];
    const progressStore = { ...(options.progress || {}) };
    let renderedHtml = '';
    let toggleHandler = null;
    const deepBody = { innerHTML: '' };
    const deepDetails = {
      dataset: { deepLoaded: options.deepAlreadyLoaded ? '1' : '' },
      open: false,
      addEventListener(type, fn) {
        if (type === 'toggle') toggleHandler = fn;
      },
      querySelector(sel) {
        return sel === '[data-deep-dive-body]' ? deepBody : null;
      }
    };
    const rootEl = {
      get innerHTML() {
        return renderedHtml;
      },
      set innerHTML(val) {
        events.push('innerHTML');
        if (options.throwOnInnerHTML) throw new Error('Simulated DOM render failure');
        renderedHtml = String(val);
      },
      querySelector(sel) {
        if (sel === '.micro-support-details') return renderedHtml.includes('micro-support-details') ? deepDetails : null;
        return null;
      }
    };
    const u = { id: 1, title: 'Emergence of Psychology' };
    const t = { id: 1, title: 'Historical Foundations' };
    const m1 = { id: '1-1-1', title: 'Structuralism', expert_explanation: 'Structuralism analyzes consciousness into basic elements.', key_points: ['Wundt', 'Introspection'], application_question: 'How did structuralism study experience?' };
    const m2 = { id: '1-1-2', title: 'Functionalism', expert_explanation: 'Functionalism focuses on the adaptive purpose of mental processes.' };
    const m3 = { id: '1-1-3', title: 'Behaviorism', expert_explanation: 'Behaviorism studies observable behavior.' };
    const allItems = [
      { u, t, m: m1, k: '1-1-1' },
      { u, t, m: m2, k: '1-1-2' },
      { u, t, m: m3, k: '1-1-3' }
    ];
    const dailyKeys = options.dailyKeys || [];
    const fetchLog = [];
    const ctx = {
      Q: query,
      DATA_VERSION: '1.11.21',
      urlFor: p => './' + String(p || '').replace(/^\.\//, ''),
      CONTENT_POOLS: Object.assign(Object.create(null), options.contentPools || {}),
      CONTENT_POOL_PROMISES: Object.create(null),
      CONTENT_POOL_PATHS: {
        deepDive: 'content/deep-dive/deep_dive.json',
        microtopics: 'content/microtopics/micro_topics.json'
      },
      UNIT_SHARD_DIRS: {
        deepDive: 'content/deep-dive/units',
        microtopics: 'content/microtopics/units'
      },
      LOADED_UNIT_SHARDS: new Set(options.loadedUnitShards || []),
      PENDING_UNIT_SHARDS: new Map(),
      FULL_POOLS_LOADED: new Set(options.fullPoolsLoaded || []),
      QUESTION_UNIT_SHARDS: Object.create(null),
      invalidateAllCache: () => {},
      fetch: async url => {
        fetchLog.push(String(url));
        if (options.fetchImpl) return options.fetchImpl(String(url));
        return { ok: false, status: 404, async json() { return {}; } };
      },
      find: () => ({ u, t, m: m1, k: '1-1-1' }),
      $: sel => (sel === '#microPage' ? rootEl : null),
      getP: k => progressStore[k] || { status: 'NEW' },
      setP: (k, patch) => {
        events.push('setP');
        progressStore[k] = { ...(progressStore[k] || {}), ...patch };
        return progressStore[k];
      },
      document: { title: '' },
      hasLearningContent: () => true,
      dailySessionKeys: () => dailyKeys,
      dailySessionNext: k => {
        const idx = dailyKeys.indexOf(k);
        if (idx < 0 || idx + 1 >= dailyKeys.length) return null;
        return allItems.find(x => x.k === dailyKeys[idx + 1]) || null;
      },
      all: () => allItems,
      microtopicHref: (uu, tt, mm, extra = {}) => {
        const p = new URLSearchParams({ unit: String(uu.id), topic: String(tt.id), micro: String(mm.id) });
        for (const [ek, ev] of Object.entries(extra)) if (ev != null) p.set(ek, String(ev));
        return 'microtopic.html?' + p.toString();
      },
      activeRecallHref: (uu, tt, mm, extra = {}) => {
        const p = new URLSearchParams({ unit: String(uu.id), topic: String(tt.id), micro: String(mm.id) });
        for (const [ek, ev] of Object.entries(extra)) if (ev != null) p.set(ek, String(ev));
        return 'active-recall.html?' + p.toString();
      },
      esc: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      renderLearningRichText: s => '<p>' + String(s ?? '') + '</p>',
      learnerFeedbackHTML: () => '',
      questionCountFor: () => (options.qCount ?? 2),
      microNumericId: (_u, _t, mId) => String(mId).split('-').pop(),
      encodeURIComponent,
      Date,
      Array,
      Set,
      Map,
      Object,
      String,
      Error
    };
    vm.runInNewContext([unitShardPathFn, fetchJsonFn, loadPoolFn, loadUnitShardFn, microFn].join('\n'), ctx);
    return {
      ctx,
      events,
      progressStore,
      fetchLog,
      deepDetails,
      deepBody,
      getHtml: () => renderedHtml,
      triggerDeepToggle: async () => {
        deepDetails.open = true;
        if (toggleHandler) await toggleHandler();
      }
    };
  }

  // 1. Standard route: renders cleanly, includes mapped PYQ link, defers setP() until after innerHTML
  const std = createMicroContext({ query: 'unit=1&topic=1&micro=1', qCount: 2 });
  std.ctx.micro();
  assert.ok(std.getHtml().includes('class="micro-learn-page"'), 'Standard micro() route must render .micro-learn-page.');
  assert.ok(std.getHtml().includes('class="micro-breadcrumb"'), 'Standard micro() route must render .micro-breadcrumb.');
  assert.ok(std.getHtml().includes('href="./learn.html"'), 'Standard micro() breadcrumb must link to learn.html.');
  assert.ok(!std.getHtml().includes('class="micro-daily-banner"'), 'Standard micro() route must not render .micro-daily-banner.');
  assert.ok(std.getHtml().includes('class="micro-learning-next-links"'), 'Standard micro() route must render .micro-learning-next-links.');
  assert.ok(std.getHtml().includes('PRACTICE 2 MAPPED PYQS'), 'Standard micro() route must include mapped PYQ CTA when qCount > 0.');
  assert.ok(std.getHtml().includes('href="active-recall.html?unit=1&topic=1&micro=1-1-1"'), 'Standard micro() recallHref must not add daily3/revision params.');
  assert.deepEqual(std.events, ['innerHTML', 'setP'], 'micro() must call setP() only after root.innerHTML assignment succeeds.');
  assert.equal(std.progressStore['1-1-1']?.status, 'LEARNING', 'Standard micro() must mark NEW concept as LEARNING after render.');
  assert.equal(std.progressStore['1-1-1']?.started, true, 'Standard micro() must mark concept started after render.');

  // 2. Daily3 route (dailyIndex >= 0): renders daily banner, daily breadcrumb, daily handoff, and from=daily3 recallHref
  const d3 = createMicroContext({ query: 'unit=1&topic=1&micro=1&from=daily3', dailyKeys: ['1-1-1', '1-1-2', '1-1-3'] });
  d3.ctx.micro();
  assert.ok(d3.getHtml().includes('class="micro-daily-banner"'), 'daily3 micro() route must render .micro-daily-banner.');
  assert.ok(d3.getHtml().includes('Daily Concept 1 of 3'), 'daily3 banner must show current concept step and total.');
  assert.ok(d3.getHtml().includes('href="./daily3.html">Daily Learning</a>'), 'daily3 breadcrumb must link to daily3.html.');
  assert.ok(d3.getHtml().includes('class="micro-daily-handoff"'), 'daily3 micro() route must render .micro-daily-handoff.');
  assert.ok(d3.getHtml().includes('active-recall.html?unit=1&topic=1&micro=1-1-1&from=daily3'), 'daily3 micro() must propagate from=daily3 on recallHref.');

  // 3. Daily3 edge case when dailyIndex === -1: empty dailyBanner and standard learn.html breadcrumb
  const d3Miss = createMicroContext({ query: 'unit=1&topic=1&micro=1&from=daily3', dailyKeys: ['1-1-2', '1-1-3'] });
  d3Miss.ctx.micro();
  assert.ok(!d3Miss.getHtml().includes('class="micro-daily-banner"'), 'from=daily3 with dailyIndex === -1 must render empty dailyBanner.');
  assert.ok(d3Miss.getHtml().includes('href="./learn.html">Learn</a>'), 'from=daily3 with dailyIndex === -1 must fall back to learn.html breadcrumb.');

  // 4. Revision route: preserves from=revision on recallHref without daily banner
  const rev = createMicroContext({ query: 'unit=1&topic=1&micro=1&from=revision', dailyKeys: ['1-1-1', '1-1-2', '1-1-3'] });
  rev.ctx.micro();
  assert.ok(!rev.getHtml().includes('class="micro-daily-banner"'), 'from=revision micro() route must not render .micro-daily-banner.');
  assert.ok(rev.getHtml().includes('href="./learn.html">Learn</a>'), 'from=revision micro() route must use standard learn.html breadcrumb.');
  assert.ok(rev.getHtml().includes('active-recall.html?unit=1&topic=1&micro=1-1-1&from=revision'), 'from=revision micro() must preserve from=revision on recallHref.');

  // 5. Preview mode guard and render-failure guard: setP() must not run
  const prev = createMicroContext({ query: 'unit=1&topic=1&micro=1&preview=1' });
  prev.ctx.micro();
  assert.deepEqual(prev.events, ['innerHTML'], 'preview=1 must not mutate progress via setP().');
  assert.equal(prev.progressStore['1-1-1'], undefined, 'preview=1 must leave NEW concept untouched.');

  const failing = createMicroContext({ query: 'unit=1&topic=1&micro=1', throwOnInnerHTML: true });
  assert.throws(() => failing.ctx.micro(), /Simulated DOM render failure/);
  assert.deepEqual(failing.events, ['innerHTML'], 'Failed micro() render must not call setP().');
  assert.equal(failing.progressStore['1-1-1'], undefined, 'Failed micro() render must leave NEW concept unmodified.');

  // 6. Deep-dive 404 shard fallback and FULL_POOLS_LOADED caching
  const deepFallback = createMicroContext({
    query: 'unit=1&topic=1&micro=1',
    fetchImpl: async url => {
      if (url.includes('content/deep-dive/units/unit-')) {
        return { ok: false, status: 404, async json() { return {}; } };
      }
      if (url.includes('content/deep-dive/deep_dive.json')) {
        return { ok: true, status: 200, async json() { return { '1-1-1': { detailed_explanation: 'Full pool deep explanation' } }; } };
      }
      return { ok: false, status: 500, async json() { return {}; } };
    }
  });
  deepFallback.ctx.micro();
  await deepFallback.triggerDeepToggle();
  assert.ok(deepFallback.ctx.FULL_POOLS_LOADED.has('deepDive'), 'loadPool("deepDive") must add "deepDive" to FULL_POOLS_LOADED.');
  assert.ok(deepFallback.deepBody.innerHTML.includes('Full pool deep explanation'), 'Expanding detailed explanation must render fallback deep_dive.json content on shard 404.');
  assert.equal(deepFallback.fetchLog.length, 2, 'Missing deep-dive shard should issue 1 shard request (404) followed by 1 full-pool fallback request.');
  await deepFallback.ctx.loadUnitShard('deepDive', '2');
  await deepFallback.ctx.loadPool('deepDive');
  assert.equal(deepFallback.fetchLog.length, 2, 'Subsequent loadUnitShard/loadPool calls must reuse FULL_POOLS_LOADED without duplicate fetches.');
}

runServiceWorkerContractTests()
  .then(() => runMicroAndPoolContractTests())
  .then(() => {
    console.log('Runtime contract checks passed: aligned SemVer (' + releaseVersion + '), service worker versioned cache/prefetch/network-first/offline/preview rules, micro() renderer & deepDive fallback, routes, question categories, offline learner shell, daily revision action, optional onboarding, progress denominator and content-pool validity; ' + appPages.length + ' app.js-powered pages map to a renderer.');
  })
  .catch(err => {
    console.error(err);
    process.exit(1);
  });

console.log('Runtime contract checks passed: routes, question categories, offline learner shell, daily revision action, optional onboarding, progress denominator, focus-visibility CSS contracts, and content-pool validity; ' + appPages.length + ' app.js-powered pages map to a renderer.');

// Legacy parameterized shells must carry noindex,follow so search engines index only canonical static URLs.
const legacyShells = ['unit.html', 'topic.html', 'microtopic.html', 'deep-dive.html', 'active-recall.html'];
for (const shellFile of legacyShells) {
  const shellHtml = fs.readFileSync(path.join(root, shellFile), 'utf8');
  assert.match(
    shellHtml,
    /<meta\s+name=["']robots["']\s+content=["']noindex,follow["']/i,
    shellFile + ' must include <meta name="robots" content="noindex,follow">.'
  );
}

// Validate pre-rendered static syllabus output in www/.
const wwwDir = path.join(root, 'www');
assert.ok(fs.existsSync(wwwDir), 'Built www/ directory is missing. Run `node scripts/build-web.mjs` first.');
for (const requiredAsset of [
  'data/syllabus-index.json',
  'content/microtopics/micro_topics.json',
  'content/deep-dive/deep_dive.json',
  'content/active-recall/active_recall.json',
  'content/questions/questions.json',
  'app/runtime.js',
  'sw.js'
]) {
  assert.ok(fs.existsSync(path.join(wwwDir, requiredAsset)), 'Built www/ is missing required runtime asset: ' + requiredAsset);
}
const SITE_BASE = 'https://ankitvrsharma.github.io/NET-Psychology/';
const slugify = value =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '') || 'item';

const expectedStaticPages = [];
const expectedUnitLinks = [];
for (const u of syllabus.units) {
  const uRel = `units/unit-${u.id}-${slugify(u.title)}/`;
  expectedUnitLinks.push(uRel);
  expectedStaticPages.push({ kind: 'unit', rel: uRel, unit: String(u.id) });
  for (const t of u.topics || []) {
    const tRel = `topics/${u.id}-${t.id}-${slugify(t.title)}/`;
    expectedStaticPages.push({ kind: 'topic', rel: tRel, unit: String(u.id), topic: String(t.id) });
    for (const m of t.microtopics || []) {
      const mRel = `micro-topics/${u.id}-${t.id}-${m.id}-${slugify(m.title)}/`;
      expectedStaticPages.push({ kind: 'microtopic', rel: mRel, unit: String(u.id), topic: String(t.id), micro: String(m.id) });
    }
  }
}

const unitPageCount = expectedStaticPages.filter(p => p.kind === 'unit').length;
const topicPageCount = expectedStaticPages.filter(p => p.kind === 'topic').length;
const microPageCount = expectedStaticPages.filter(p => p.kind === 'microtopic').length;
assert.equal(unitPageCount, 10, 'Expected 10 static unit pages.');
assert.equal(topicPageCount, 118, 'Expected 118 static topic pages.');
assert.equal(microPageCount, 547, 'Expected 547 static micro-topic pages.');
assert.equal(expectedStaticPages.length, 675, 'Expected 675 total static syllabus pages.');

const seenTitles = new Set();
const seenDescriptions = new Set();
const seenCanonicals = new Set();

for (const entry of expectedStaticPages) {
  const filePath = path.join(wwwDir, entry.rel, 'index.html');
  assert.ok(fs.existsSync(filePath), 'Missing generated static page: ' + entry.rel + 'index.html');
  const html = fs.readFileSync(filePath, 'utf8');

  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  assert.ok(mainMatch, entry.rel + ' is missing <main>.');
  const visibleMainText = mainMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.ok(visibleMainText.length > 40, entry.rel + ' has empty or insufficient <main> content.');

  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  assert.ok(titleMatch && titleMatch[1].trim().length > 0, entry.rel + ' is missing <title>.');
  assert.ok(!seenTitles.has(titleMatch[1].trim()), 'Duplicate <title> on ' + entry.rel + ': ' + titleMatch[1]);
  seenTitles.add(titleMatch[1].trim());

  const descMatch = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i);
  assert.ok(descMatch && descMatch[1].trim().length > 20, entry.rel + ' is missing <meta name="description">.');
  assert.ok(!seenDescriptions.has(descMatch[1].trim()), 'Duplicate meta description on ' + entry.rel + ': ' + descMatch[1]);
  seenDescriptions.add(descMatch[1].trim());

  const expectedCanonical = SITE_BASE + entry.rel;
  const canonicalMatch = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i);
  assert.ok(canonicalMatch, entry.rel + ' is missing canonical link.');
  assert.equal(canonicalMatch[1], expectedCanonical, entry.rel + ' canonical must be self-referencing.');
  seenCanonicals.add(canonicalMatch[1]);

  assert.match(html, /<meta\s+property=["']og:title["']\s+content=["'][^"']+["']/i, entry.rel + ' missing og:title.');
  assert.match(html, /<meta\s+property=["']og:description["']\s+content=["'][^"']+["']/i, entry.rel + ' missing og:description.');
  assert.ok(
    html.includes(`property="og:url" content="${expectedCanonical}"`),
    entry.rel + ' missing matching og:url.'
  );

  const ldMatches = [...html.matchAll(/<script\s+type=["']application\/ld\+json["']>([\s\S]*?)<\/script>/gi)];
  assert.ok(ldMatches.length >= 2, entry.rel + ' must include LearningResource and BreadcrumbList JSON-LD blocks.');
  const ldTypes = new Set();
  for (const m of ldMatches) {
    const parsed = JSON.parse(m[1]);
    if (parsed['@type']) ldTypes.add(parsed['@type']);
  }
  assert.ok(ldTypes.has('LearningResource'), entry.rel + ' JSON-LD missing LearningResource.');
  assert.ok(ldTypes.has('BreadcrumbList'), entry.rel + ' JSON-LD missing BreadcrumbList.');

  assert.match(html, /<body\b[^>]*\bdata-base=["']\.\.\/\.\.\/["']/i, entry.rel + ' missing body data-base="../../".');
  assert.ok(html.includes(`data-unit="${entry.unit}"`), entry.rel + ' missing body data-unit.');
  if (entry.topic) assert.ok(html.includes(`data-topic="${entry.topic}"`), entry.rel + ' missing body data-topic.');
  if (entry.micro) assert.ok(html.includes(`data-micro="${entry.micro}"`), entry.rel + ' missing body data-micro.');
}

// Verify www/learn.html and www/index.html include static links for all 10 units.
for (const hubFile of ['learn.html', 'index.html']) {
  const hubHtml = fs.readFileSync(path.join(wwwDir, hubFile), 'utf8');
  for (const uRel of expectedUnitLinks) {
    assert.ok(
      hubHtml.includes(`href="${uRel}"`),
      `www/${hubFile} must include static link to ${uRel}`
    );
  }
}

// Verify www/sitemap.xml is well-formed and lists all 682 unique HTTPS URLs (7 core + 675 syllabus).
const sitemapXml = fs.readFileSync(path.join(wwwDir, 'sitemap.xml'), 'utf8');
assert.ok(sitemapXml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'www/sitemap.xml must start with XML declaration.');
assert.match(sitemapXml, /<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">[\s\S]*<\/urlset>/, 'www/sitemap.xml must be a valid urlset.');
const locMatches = [...sitemapXml.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map(m => m[1]);
const uniqueLocs = new Set(locMatches);
assert.equal(locMatches.length, 682, 'www/sitemap.xml must contain exactly 682 URLs.');
assert.equal(uniqueLocs.size, 682, 'www/sitemap.xml URLs must all be unique.');
assert.ok(locMatches.every(u => u.startsWith(SITE_BASE)), 'Every www/sitemap.xml URL must start with ' + SITE_BASE);
for (const canonical of seenCanonicals) {
  assert.ok(uniqueLocs.has(canonical), 'www/sitemap.xml is missing static syllabus URL: ' + canonical);
}

console.log('Static syllabus checks passed: ' + expectedStaticPages.length + ' pages (' + unitPageCount + ' units, ' + topicPageCount + ' topics, ' + microPageCount + ' micro-topics), unique titles/descriptions, self-referencing canonicals, Open Graph, JSON-LD, hub unit links, and ' + uniqueLocs.size + '-URL sitemap.xml.');
console.log('Runtime contract checks passed: routes, question categories, offline learner shell, daily revision action, optional onboarding, progress denominator and content-pool validity; ' + appPages.length + ' app.js-powered pages map to a renderer.');
