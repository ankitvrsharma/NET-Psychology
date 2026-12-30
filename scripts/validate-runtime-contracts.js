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

const htmlFiles = fs.readdirSync(root).filter(name => name.endsWith('.html') && !/^google[a-f0-9]+\.html$/i.test(name));
const ignoredProtocols = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
function assertLocalTargetExists(value, fromFile) {
  if (!value || ignoredProtocols.test(value)) return;
  const clean = value.split(/[?#]/, 1)[0];
  if (!clean) return;
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch {}
  const relative = decoded.startsWith('/')
    ? decoded.split('/').filter(Boolean).join('/').replace(/^NET-Psychology(?:\/|$)/, '')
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
    const hasExternalNavScript = /<script\b[^>]*\bsrc=["'][^"']*(?:app\/mobile-nav\.js|app\.js)(?:\?[^"']*)?["']/i.test(html);
    const hasInlineNavHandler = file === 'index.html' && /querySelector\(["']\.menu-toggle["']\)/.test(html) && /querySelector\(["']#site-navigation["']\)/.test(html);
    assert.ok(
      hasExternalNavScript || hasInlineNavHandler,
      file + ' declares #site-navigation but does not load app/mobile-nav.js or app.js (or wire inline navigation handling).'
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
const isLegacyServiceWorker = /const CACHE='netpsych-shell-v/.test(serviceWorker);

const contentVersionSource = fs.readFileSync(path.join(root, 'content-version.js'), 'utf8');
const appLoaderSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'content-pools/registry.json'), 'utf8'));
const semverPattern = /^\d+\.\d+\.\d+$/;
const contentVersionMatch = contentVersionSource.match(/window\.NETPSY_DATA_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]\s*;/);
assert.ok(contentVersionMatch, 'content-version.js must declare a SemVer window.NETPSY_DATA_VERSION.');
const releaseVersion = contentVersionMatch[1];
assert.match(releaseVersion, semverPattern, 'Release version must use strict SemVer (MAJOR.MINOR.PATCH).');
if (isLegacyServiceWorker) {
  assert.match(serviceWorker, /const CACHE='netpsych-shell-v1\.11\.21';/, 'The shell cache must be versioned when its precache manifest changes.');
  const swCacheMatch = serviceWorker.match(/const CACHE='netpsych-shell-v(\d+\.\d+\.\d+)';/);
  assert.ok(swCacheMatch, 'sw.js must declare a SemVer CACHE identifier.');
  assert.equal(swCacheMatch[1], releaseVersion, 'sw.js CACHE version must match content-version.js.');
} else {
  assert.match(serviceWorker, /const CACHE\s*=\s*['"]net-psychology-v\d+['"];/, 'sw.js must declare a versioned net-psychology-vN CACHE identifier.');
  assert.match(serviceWorker, /['"]\.\/index\.html['"]/, 'sw.js must precache ./index.html.');
  assert.match(serviceWorker, /['"]\.\/manifest\.webmanifest['"]/, 'sw.js must precache ./manifest.webmanifest.');
  assert.match(serviceWorker, /['"]\.\/assets\/icons\/icon\.svg['"]/, 'sw.js must precache ./assets/icons/icon.svg.');
}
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

if (isLegacyServiceWorker) {
  assert.match(serviceWorker, /questions-index\.json/, 'The service worker must allowlist questions-index.json.');
  assert.match(serviceWorker, /UNIT_SHARD_PATTERN=/, 'The service worker must allowlist unit shard JSON paths.');
}

const standaloneBetaPages = new Set(['index.html', '404.html']);
const styleVersions = new Set();
const homeCssPages = [];
const adminCssPages = [];
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  if (/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']home\.css(?:\?[^"']*)?["'][^>]*>/i.test(html)) homeCssPages.push(file);
  if (/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']admin\.css(?:\?[^"']*)?["'][^>]*>/i.test(html)) adminCssPages.push(file);
  if (standaloneBetaPages.has(file)) continue;
  const styleMatch = html.match(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']style\.css\?v=([^"']+)["'][^>]*>/i);
  assert.ok(styleMatch, file + ' must link style.css with a semantic version query string (?v=MAJOR.MINOR.PATCH).');
  assert.match(styleMatch[1], /^\d+\.\d+\.\d+$/, file + ' style.css version must be MAJOR.MINOR.PATCH semantic versioning: ' + styleMatch[1]);
  styleVersions.add(styleMatch[1]);
}
assert.equal(styleVersions.size, 1, 'All legacy root HTML files must share one consistent style.css version query string, found: ' + [...styleVersions].join(', '));
assert.ok(homeCssPages.every(file => file === 'index.html'), 'Only index.html may load home.css.');
assert.deepEqual(adminCssPages, ['admin.html'], 'Only admin.html may load admin.css.');
if (isLegacyServiceWorker) {
  assert.match(serviceWorker, /['"]\.\/home\.css['"]/, 'The homepage stylesheet must be included in the offline shell cache.');
  assert.match(serviceWorker, /['"]\.\/admin\.css['"]/, 'The admin stylesheet must be included in the offline shell cache.');
  assert.match(serviceWorker, /['"]\.\/learner\.html['"]/, 'The learner dashboard must be included in the offline shell cache.');
  assert.match(serviceWorker, /'revision_guidance\.json'/, 'Service worker RUNTIME_DATA must include revision_guidance.json.');
  assert.match(serviceWorker, /'practice_mcqs\.json'/, 'Service worker RUNTIME_DATA must include practice_mcqs.json.');
  assert.match(serviceWorker, /url\.searchParams\.has\('preview'\)\|\|url\.searchParams\.has\('previewQuestion'\)\|\|url\.searchParams\.has\('previewData'\)/, 'Service worker must keep preview requests bypassing caches.');
  assert.doesNotMatch(serviceWorker, /refresh=fetch\(req,\{cache:'no-store'\}\)/, 'Service worker must not run unconditional cache:no-store background refreshes on cached hits.');
}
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
  if (isLegacyServiceWorker) {
    assert.ok(serviceWorker.includes("'" + iconAsset + "'") || serviceWorker.includes('"' + iconAsset + '"'), 'sw.js must precache ' + iconAsset);
  }
}
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, 'manifest.webmanifest must declare a non-empty icons array.');
for (const icon of manifest.icons) {
  assertLocalTargetExists(icon.src, 'manifest.webmanifest');
}
const hasSvgIcon = manifest.icons.some(icon => icon.type === 'image/svg+xml' && icon.sizes === 'any');
if (!hasSvgIcon) {
  assert.ok(manifest.icons.some(icon => icon.type === 'image/png' && icon.sizes === '192x192'), 'manifest.webmanifest must include a 192x192 PNG icon.');
  assert.ok(manifest.icons.some(icon => icon.type === 'image/png' && icon.sizes === '512x512' && (icon.purpose || 'any').split(/\s+/).includes('any')), 'manifest.webmanifest must include a 512x512 PNG icon.');
  assert.ok(manifest.icons.some(icon => icon.type === 'image/png' && icon.sizes === '512x512' && (icon.purpose || '').split(/\s+/).includes('maskable')), 'manifest.webmanifest must include a 512x512 maskable PNG icon.');
}
for (const file of htmlFiles) {
  if (file === '404.html') continue;
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  assert.match(html, /<link\b[^>]*\brel=["']manifest["'][^>]*\bhref=["']manifest\.webmanifest["']/i, file + ' must link manifest.webmanifest.');
  if (file === 'index.html') {
    assert.match(html, /<link\b[^>]*\brel=["']apple-touch-icon["']/i, file + ' must link an apple-touch-icon.');
    assert.match(html, /<link\b[^>]*\brel=["']icon["']/i, file + ' must declare an icon link.');
  } else {
    assert.match(html, /<link\b[^>]*\brel=["']apple-touch-icon["'][^>]*\bhref=["']assets\/icons\/apple-touch-icon\.png["']/i, file + ' must link apple-touch-icon.png.');
    assert.match(html, /<link\b[^>]*\brel=["']icon["'][^>]*\bhref=["']assets\/icons\/icon(?:-192\.png|\.svg)["']/i, file + ' must declare an icon link.');
  }
}
assert.match(runtime, /function initInstallPrompt\(\)/, 'Shared runtime must define initInstallPrompt.');
assert.match(runtime, /beforeinstallprompt/, 'Shared runtime must handle beforeinstallprompt events.');
assert.match(runtime, /appinstalled/, 'Shared runtime must handle appinstalled events.');

if (isLegacyServiceWorker) {
  assert.match(serviceWorker, /['"]\.\/learner\.html['"]/, 'The learner dashboard must be included in the offline shell cache.');
  assert.match(serviceWorker, /availability\.json/, 'The service worker must allowlist the content availability manifest.');
  assert.match(serviceWorker, /microtopics\\\/\(\?:items\|topics\)/, 'The service worker must allowlist micro-topic item and topic shards.');
  assert.match(serviceWorker, /['"]question-counts\.json['"]/, 'question-counts.json must be registered in service worker RUNTIME_DATA.');
}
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
const boilerplateConfig = JSON.parse(fs.readFileSync(path.join(root, 'data/content-boilerplate-patterns.json'), 'utf8'));
const runtimePatternsMatch = runtime.match(/const CONTENT_BOILERPLATE_PATTERNS=(\{[\s\S]*?\n\});/);
assert.ok(runtimePatternsMatch, 'app/runtime.js must declare CONTENT_BOILERPLATE_PATTERNS synchronized with data/content-boilerplate-patterns.json.');
const runtimeBoilerplatePatterns = vm.runInNewContext('(' + runtimePatternsMatch[1] + ')');
for (const key of ['placeholder_patterns', 'meta_pipeline_patterns', 'editorial_rule_paragraph_patterns', 'boilerplate_recall_answers', 'boilerplate_recall_prefixes']) {
  assert.deepEqual(
    Array.from(runtimeBoilerplatePatterns[key]),
    boilerplateConfig[key],
    'app/runtime.js CONTENT_BOILERPLATE_PATTERNS.' + key + ' must match data/content-boilerplate-patterns.json.'
  );
}

const placeholderRe = new RegExp('(?:' + boilerplateConfig.placeholder_patterns.join('|') + ')', 'i');
const metaPipelineRe = new RegExp('(?:' + boilerplateConfig.meta_pipeline_patterns.join('|') + ')', 'i');
const editorialRuleRe = new RegExp('(?:' + boilerplateConfig.editorial_rule_paragraph_patterns.join('|') + ')', 'i');
const boilerplateRecallAnswerSet = new Set(boilerplateConfig.boilerplate_recall_answers.map(s => String(s).trim().toLowerCase()));
const boilerplateRecallPrefixes = boilerplateConfig.boilerplate_recall_prefixes.map(s => String(s).trim().toLowerCase());
const genericRevisionCheckSet = new Set(boilerplateConfig.generic_revision_checks.map(s => String(s).trim().toLowerCase()));
const genericExamTakeawaySet = new Set(boilerplateConfig.generic_exam_takeaways.map(s => String(s).trim().toLowerCase()));
const scaffoldLineRe = new RegExp('^\\s*(?:#+\\s*)?(?:' + boilerplateConfig.scaffold_labels.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\s*:?\\s*$', 'im');
const srcToken = '(?:' + boilerplateConfig.raw_source_ids.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')';
const rawSourceFooterRe = new RegExp('^\\s*(?:[-•]\\s*)?' + srcToken + '(?:\\s*[•|,;/]\\s*' + srcToken + ')*\\s*\\.?\\s*$', 'm');

const deepDivePool = JSON.parse(fs.readFileSync(path.join(root, 'content/deep-dive/deep_dive.json'), 'utf8'));
const activeRecallPool = JSON.parse(fs.readFileSync(path.join(root, 'content/active-recall/active_recall.json'), 'utf8'));

const learnerFields = ['explanation', 'expert_explanation', 'content_notes', 'detailed_explanation', 'deep_learning', 'deep', 'study_notes', 'distinction', 'exam_takeaway'];
const recordTexts = rec => {
  const out = [];
  for (const f of learnerFields) {
    if (typeof rec?.[f] === 'string' && rec[f].trim()) out.push(rec[f]);
  }
  if (Array.isArray(rec?.key_points)) {
    for (const kp of rec.key_points) {
      if (typeof kp === 'string' && kp.trim()) out.push(kp);
    }
  }
  return out;
};
const isBoilerplatePrompt = (p, title) => {
  if (!p || typeof p !== 'object') return true;
  const ptxt = String(p.prompt || '').replace(/\s+/g, ' ').trim();
  const atxt = String(p.answer || '').replace(/\s+/g, ' ').trim();
  if (!ptxt || !atxt) return true;
  if (placeholderRe.test(ptxt) || metaPipelineRe.test(ptxt) || editorialRuleRe.test(ptxt)) return true;
  if (placeholderRe.test(atxt) || metaPipelineRe.test(atxt) || editorialRuleRe.test(atxt)) return true;
  const low = atxt.toLowerCase();
  if (title && low === String(title).replace(/\s+/g, ' ').trim().toLowerCase()) return true;
  if (boilerplateRecallAnswerSet.has(low)) return true;
  return boilerplateRecallPrefixes.some(prefix => low.startsWith(prefix));
};

const publishedLessons = Object.entries(microContent).filter(([, record]) => (record?.has_learning_content === true || lessonText(record).length >= 80) && !placeholderRe.test([record?.explanation, record?.expert_explanation, record?.content_notes].filter(Boolean).join(' ')));
const placeholderLessons = publishedLessons.filter(([, record]) => /(?:ACADEMIC CORE|MICRO-TOPIC MAP|SOURCE BASIS|EXAM USE)/i.test(lessonText(record)));
const sourceMappedLessons = publishedLessons.filter(([, record]) => Array.isArray(record?.sources) && record.sources.length > 0);
const genericExplanationLessons = Object.entries(microContent).filter(([, record]) =>
  placeholderRe.test([record?.explanation, record?.expert_explanation, record?.content_notes].filter(Boolean).join(' '))
);
const genericRevisionChecks = Object.values(microContent).filter(record =>
  genericRevisionCheckSet.has(String(record?.revision_check || '').replace(/\s+/g, ' ').trim().toLowerCase())
).length;
const genericExamTakeaways = Object.values(microContent).filter(record =>
  genericExamTakeawaySet.has(String(record?.exam_takeaway || '').replace(/\s+/g, ' ').trim().toLowerCase())
).length;
const emptyShortNotes = Object.values(microContent).filter(record => !Array.isArray(record?.key_points) || record.key_points.length === 0).length;

const poolMetrics = {
  microtopics: {
    placeholder_records: genericExplanationLessons.length,
    scaffold_labels: Object.values(microContent).filter(r => recordTexts(r).some(t => scaffoldLineRe.test(t))).length,
    raw_source_id_footers: Object.values(microContent).filter(r => recordTexts(r).some(t => rawSourceFooterRe.test(t))).length,
    generic_revision_checks: genericRevisionChecks,
    generic_exam_takeaways: genericExamTakeaways,
    empty_key_points: emptyShortNotes
  },
  deepDive: {
    placeholder_records: Object.values(deepDivePool).filter(r => placeholderRe.test(recordTexts(r).join('\n'))).length,
    empty_detailed_explanation: Object.values(deepDivePool).filter(r => !String(r?.detailed_explanation || '').trim()).length,
    scaffold_labels: Object.values(deepDivePool).filter(r => recordTexts(r).some(t => scaffoldLineRe.test(t))).length,
    raw_source_id_footers: Object.values(deepDivePool).filter(r => recordTexts(r).some(t => rawSourceFooterRe.test(t))).length
  },
  activeRecall: {
    placeholder_records: Object.values(activeRecallPool).filter(r => {
      const title = String(r?.title || '');
      const prompts = Array.isArray(r?.prompts) ? r.prompts : [];
      const hasPh = prompts.some(p => placeholderRe.test(String(p?.prompt || '')) || placeholderRe.test(String(p?.answer || '')));
      return hasPh || (prompts.length > 0 && prompts.every(p => isBoilerplatePrompt(p, title)));
    }).length,
    boilerplate_prompts: Object.values(activeRecallPool).reduce((sum, r) => {
      const title = String(r?.title || '');
      return sum + (Array.isArray(r?.prompts) ? r.prompts.filter(p => isBoilerplatePrompt(p, title)).length : 0);
    }, 0),
    scaffold_labels: Object.values(activeRecallPool).filter(r => (r?.prompts || []).some(p => scaffoldLineRe.test(String(p?.prompt || '')) || scaffoldLineRe.test(String(p?.answer || '')))).length,
    raw_source_id_footers: Object.values(activeRecallPool).filter(r => (r?.prompts || []).some(p => rawSourceFooterRe.test(String(p?.prompt || '')) || rawSourceFooterRe.test(String(p?.answer || '')))).length
  },
  revisionGuidance: {
    legacy_schema_records: Object.values(revisionGuidancePool).filter(r => r && ('recall_first' in r || 'weak_point' in r || 'next_step' in r)).length,
    missing_canonical_fields: Object.values(revisionGuidancePool).filter(r => !['recall_before_review', 'self_check', 'weak_point_prompt', 'rating_instruction'].every(k => String(r?.[k] || '').trim())).length,
    placeholder_records: Object.values(revisionGuidancePool).filter(r => ['recall_before_review', 'self_check', 'weak_point_prompt', 'rating_instruction', 'recall_first', 'weak_point', 'next_step'].some(k => {
      const v = String(r?.[k] || '');
      return placeholderRe.test(v) || metaPipelineRe.test(v) || editorialRuleRe.test(v);
    })).length,
    generic_self_checks: Object.values(revisionGuidancePool).filter(r => genericRevisionCheckSet.has(String(r?.self_check || '').replace(/\s+/g, ' ').trim().toLowerCase())).length,
    scaffold_labels: Object.values(revisionGuidancePool).filter(r => Object.values(r || {}).some(v => typeof v === 'string' && scaffoldLineRe.test(v))).length,
    raw_source_id_footers: Object.values(revisionGuidancePool).filter(r => Object.values(r || {}).some(v => typeof v === 'string' && rawSourceFooterRe.test(v))).length
  }
};

const qualityBaseline = JSON.parse(fs.readFileSync(path.join(root, 'data/content-quality-baseline.json'), 'utf8'));
assert.equal(placeholderLessons.length, 0, 'Published micro-topics must not contain internal syllabus-scaffold labels (ACADEMIC CORE, MICRO-TOPIC MAP, SOURCE BASIS, EXAM USE).');
for (const [poolName, actualMetrics] of Object.entries(poolMetrics)) {
  const baselinePool = qualityBaseline?.pools?.[poolName] || {};
  for (const [metricName, actual] of Object.entries(actualMetrics)) {
    const ceiling = Number(baselinePool[metricName] ?? 0);
    assert.ok(
      actual <= ceiling,
      `Multi-pool quality ratchet regression: ${poolName}.${metricName} (${actual}) exceeded baseline ceiling (${ceiling}).`
    );
  }
}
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
  if (!isLegacyServiceWorker) {
    let offline = false;
    const harness = createServiceWorkerHarness(async (req, init, MockResponse) => {
      const url = typeof req === 'string' ? req : req.url;
      if (offline) throw new Error('Network offline');
      return new MockResponse('fresh:' + url, { status: 200 });
    });
    const htmlUrl = 'https://example.test/NET-Psychology/index.html';
    const freshHtml = await harness.dispatchFetch(htmlUrl);
    assert.equal(await freshHtml.text(), 'fresh:' + htmlUrl, 'HTML navigation must return fresh network response when online.');
    offline = true;
    const offlineHtml = await harness.dispatchFetch(htmlUrl);
    assert.equal(await offlineHtml.text(), 'fresh:' + htmlUrl, 'HTML navigation must fall back to cached ./index.html when offline.');
    offline = false;
    const assetUrl = 'https://example.test/NET-Psychology/assets/icons/icon.svg';
    const assetRes = await harness.dispatchFetch(assetUrl);
    assert.equal(await assetRes.text(), 'fresh:' + assetUrl, 'Static asset fetch must return network response on cache miss.');
    return;
  }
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
const hasLegacyStaticTree = fs.existsSync(path.join(wwwDir, 'units'));
for (const requiredAsset of [
  'data/syllabus-index.json',
  'content/microtopics/micro_topics.json',
  'content/deep-dive/deep_dive.json',
  'content/active-recall/active_recall.json',
  'content/questions/questions.json',
  'sw.js',
  ...(hasLegacyStaticTree ? ['app/runtime.js'] : ['assets/icons/icon.svg'])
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

if (hasLegacyStaticTree) {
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
    assert.ok(!placeholderRe.test(visibleMainText), entry.rel + ' contains leaked placeholder boilerplate in static HTML.');
    assert.ok(!editorialRuleRe.test(visibleMainText), entry.rel + ' contains leaked editorial rule in static HTML.');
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
} else {
  const chapterDirs = fs.existsSync(path.join(wwwDir, 'chapters'))
    ? fs.readdirSync(path.join(wwwDir, 'chapters')).filter(name => fs.existsSync(path.join(wwwDir, 'chapters', name, 'index.html')))
    : [];
  const lessonDirs = fs.existsSync(path.join(wwwDir, 'lessons'))
    ? fs.readdirSync(path.join(wwwDir, 'lessons')).filter(name => fs.existsSync(path.join(wwwDir, 'lessons', name, 'index.html')))
    : [];
  assert.equal(chapterDirs.length, 10, 'Expected 10 static chapter pages in www/chapters/.');
  assert.ok(lessonDirs.length >= 547, 'Expected at least 547 static lesson pages in www/lessons/, found: ' + lessonDirs.length);
  assert.ok(fs.existsSync(path.join(wwwDir, 'sitemap/index.html')), 'www/sitemap/index.html must exist.');

  const sitemapXml = fs.readFileSync(path.join(wwwDir, 'sitemap.xml'), 'utf8');
  assert.ok(sitemapXml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'www/sitemap.xml must start with XML declaration.');
  assert.match(sitemapXml, /<urlset\b[^>]*>[\s\S]*<\/urlset>/, 'www/sitemap.xml must be a valid urlset.');
  const locMatches = [...sitemapXml.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map(m => m[1]);
  const uniqueLocs = new Set(locMatches);
  assert.equal(locMatches.length, uniqueLocs.size, 'www/sitemap.xml URLs must all be unique.');
  assert.ok(locMatches.length >= chapterDirs.length + lessonDirs.length, 'www/sitemap.xml must list all static chapter and lesson URLs.');
  assert.ok(locMatches.every(u => u.startsWith(SITE_BASE)), 'Every www/sitemap.xml URL must start with ' + SITE_BASE);
  console.log('Static lesson tree checks passed: ' + chapterDirs.length + ' chapters, ' + lessonDirs.length + ' lessons, and ' + uniqueLocs.size + '-URL sitemap.xml.');
}

// Verify published shards and sanitized pools in www/ contain zero boilerplate or editorial-rule leaks.
function collectJsonFiles(dirPath, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) collectJsonFiles(full, out);
    else if (entry.name.endsWith('.json')) out.push(full);
  }
  return out;
}
for (const check of [
  { dir: path.join(wwwDir, 'content/deep-dive'), checkMeta: true },
  { dir: path.join(wwwDir, 'content/active-recall'), checkMeta: true },
  { dir: path.join(wwwDir, 'content/revision'), checkMeta: true },
  { dir: path.join(wwwDir, 'content/microtopics'), checkMeta: false }
]) {
  for (const jsonFile of collectJsonFiles(check.dir)) {
    const raw = fs.readFileSync(jsonFile, 'utf8');
    assert.ok(!placeholderRe.test(raw), 'Published shard contains placeholder boilerplate: ' + path.relative(root, jsonFile));
    assert.ok(!editorialRuleRe.test(raw), 'Published shard contains leaked editorial rule: ' + path.relative(root, jsonFile));
    if (check.checkMeta) {
      assert.ok(!metaPipelineRe.test(raw), 'Published shard contains meta-pipeline prompt/text: ' + path.relative(root, jsonFile));
    }
  }
}

console.log('Runtime contract checks passed: routes, question categories, offline learner shell, daily revision action, optional onboarding, progress denominator and content-pool validity; ' + appPages.length + ' app.js-powered pages map to a renderer.');
