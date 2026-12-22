'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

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
assert.match(revisionFnMatch[0], /active-recall\.html\?unit=[^"]+&from=revision">REVISE →<\/a>/, 'revision() must route due concepts directly to active-recall.html with from=revision.');
assert.doesNotMatch(revisionFnMatch[0], /microtopic\.html\?unit=[^"]+&from=revision">REVISE →<\/a>/, 'revision() must not route due concepts to microtopic.html before recall.');
assert.match(runtime, /const recallHref='active-recall\.html\?unit='\+encodeURIComponent\(u\.id\)\+'&topic='\+encodeURIComponent\(t\.id\)\+'&micro='\+encodeURIComponent\(m\.id\)\+\(Q\.get\('from'\)==='revision'\?'&from=revision':''\);/, 'micro() must preserve from=revision on recallHref.');
const scheduleRevisionMatch = runtime.match(/function scheduleRevision\([^\n]+/);
assert.ok(scheduleRevisionMatch, 'Expected scheduleRevision() definition in app/runtime.js.');
{
  const vm = require('node:vm');
  const runSchedule = (initialRecord, rating) => {
    const store = { '1-1-1': { ...initialRecord } };
    const ctx = {
      getP: k => store[k] || { status: 'NEW', stage: 0, lastCompletedStage: -1 },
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
assert.match(serviceWorker, /['"]\.\/learner\.html['"]/, 'The learner dashboard must be included in the offline shell cache.');
assert.match(serviceWorker, /'revision_guidance\.json'/, 'Service worker RUNTIME_DATA must include revision_guidance.json.');
assert.match(serviceWorker, /'practice_mcqs\.json'/, 'Service worker RUNTIME_DATA must include practice_mcqs.json.');
assert.match(serviceWorker, /url\.origin\+url\.pathname\+\(v\?'\?v='\+encodeURIComponent\(v\):''\)/, 'Service worker must preserve ?v= in canonical cache keys.');
assert.match(serviceWorker, /if\(await cache\.match\(cacheKey\)\)continue;/, 'NETPSY_PREFETCH must skip URLs already present in Cache Storage.');
assert.match(serviceWorker, /new Request\(url\.href,\{cache:'default'\}\)/, 'NETPSY_PREFETCH must fetch cache misses with cache:default.');
assert.match(serviceWorker, /if\(url\.searchParams\.has\('preview'\)\|\|url\.searchParams\.has\('previewQuestion'\)\|\|url\.searchParams\.has\('previewData'\)\)\{event\.respondWith\(fetch\(req,\{cache:'no-store'\}\)\);return;\}/, 'Service worker must keep preview requests bypassing caches with cache:no-store.');
assert.match(serviceWorker, /if\(cached\)return cached;[\s\S]*?fetch\(req,\{cache:'default'\}\)/, 'Service worker must serve versioned hits cache-first and fetch misses with cache:default.');
assert.match(serviceWorker, /fetch\(cacheKey,\{cache:'no-cache'\}\)/, 'Service worker must revalidate unversioned shell assets with cache:no-cache.');
assert.doesNotMatch(serviceWorker, /refresh=fetch\(req,\{cache:'no-store'\}\)/, 'Service worker must not run unconditional cache:no-store background refreshes on cached hits.');
const fetchJsonBlock = runtime.match(/async function fetchJSON\([\s\S]*?\n\}/)?.[0] || '';
assert.ok(fetchJsonBlock, 'Runtime must define fetchJSON.');
assert.match(fetchJsonBlock, /\{cache:previewRequest\?'no-store':'default'\}/, 'fetchJSON must use cache:default for non-preview requests and cache:no-store only for preview requests.');
assert.doesNotMatch(fetchJsonBlock, /,\{cache:'no-store'\}\)/, 'fetchJSON must not pass unconditional cache:no-store.');
assert.match(runtime, /fetch\('\.\/exam_schedule\.json\?v='\+DATA_VERSION,\{cache:'default'\}\)/, 'renderNetCountdown must fetch versioned exam_schedule.json with cache:default.');
assert.match(runtime, /fetch\('\.\/data\/site-studio\.json\?v='\+Date\.now\(\),\{cache:'no-store'\}\)/, 'Homepage Site Studio copy must remain outside immutable versioned caching.');

assert.doesNotMatch(serviceWorker, /['"]\.\/admin\.html['"]/, 'The learner offline shell must not precache admin.html.');
assert.doesNotMatch(serviceWorker, /['"]\.\/admin\.js['"]/, 'The learner offline shell must not precache admin.js.');
assert.match(serviceWorker, /await cache\.match\(cacheKey\)/, 'NETPSY_PREFETCH must check the active cache before issuing a network fetch.');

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
assert.match(runtime, /const dueCount=dueItems\(\)\.length;/, 'The homepage daily actions must calculate the current due-revision count.');
assert.match(runtime, /function dueItems\(\)\{[^}]*CONTENT_POOLS\.microtopics\?all\(\):syllabusItems\(\)/, 'dueItems() must fall back to syllabusItems() when the micro-topic pool is not loaded.');
assert.match(runtime, /const activeRecallHref=\(u,t,m,extra=\{\}\)=>/, 'The runtime must expose an activeRecallHref helper for consistent recall routing.');
assert.match(runtime, /revision:\['content\/active-recall\/active_recall\.json','content\/questions\/questions\.json'\]/, 'The revision page must prefetch active-recall and questions pools for recall-first revision.');
assert.match(runtime, /activeRecallHref\(x\.u,x\.t,x\.m,\{from:'revision'\}\)/, 'Revision due rows must route REVISE links directly to active-recall.html with from=revision.');
assert.match(runtime, /activeRecallHref\(due\[0\]\.u,due\[0\]\.t,due\[0\]\.m,\{from:'revision'\}\)/, 'Revision summary CTA must route directly to active-recall.html with from=revision.');
assert.match(runtime, /microtopicHref\(u,t,m,\{from:'revision'\}\).*Review notes/, 'Active recall from revision must offer a secondary Review notes link preserving from=revision.');
assert.match(runtime, /function micro\(\)\{[\s\S]*?const fromRevision=Q\.get\('from'\)==='revision';\s*const recallHref=activeRecallHref\(u,t,m,fromRevision\?\{from:'revision'\}:\{\}\);/, 'micro() must preserve from=revision on active-recall links.');
assert.match(runtime, /function deepDive\(\)\{[\s\S]*?const fromRevision=Q\.get\('from'\)==='revision';\s*const routeExtra=fromRevision\?\{from:'revision'\}:\{\};\s*const backHref=microtopicHref\(u,t,m,routeExtra\);\s*const recallHref=activeRecallHref\(u,t,m,routeExtra\);/, 'deepDive() must preserve from=revision on back and active-recall links.');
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
assert.doesNotMatch(prefetchScheduleMatch[1], /['"]?active-recall['"]?\s*:|['"]?revision['"]?\s*:|micro_topics\.json/, 'active-recall and revision must not prefetch already-loaded micro_topics.json.');
assert.doesNotMatch(prefetchScheduleMatch[1], /['"]?home['"]?\s*:|syllabus-index\.json/, 'home must not prefetch syllabus-index.json or unsolicited questions.json.');
assert.match(runtime, /micro-support-grid/, 'Micro-topic pages must provide the three learning-support cards.');
assert.match(runtime, /Short Notes/, 'Micro-topic pages must expose concise short notes.');
assert.match(runtime, /I Understand/, 'Micro-topic pages must provide an understanding self-check.');
assert.match(runtime, /Detailed Explanation/, 'Micro-topic pages must expose progressive detailed explanation.');
assert.match(runtime, /if\(page==='active-recall'\)(?:await\s+|tasks\.push\()loadPool\('activeRecall'\)\);/, 'Active Recall must load only the activeRecall pool and not the question bank.');
const activeRecallMatch = runtime.match(/function activeRecall\(\)\{([\s\S]*?)\n\}/);
assert.ok(activeRecallMatch, 'Expected activeRecall renderer definition in app/runtime.js.');
assert.doesNotMatch(activeRecallMatch[1], /\bpracticeFor\s*\(/, 'Active Recall must not call practiceFor or depend on PRACTICE_QUESTIONS.');
assert.doesNotMatch(runtime, /data\/verification-state\.json/, 'The learner runtime must not fetch unused verification-state.json.');
assert.doesNotMatch(runtime, /\bVERIFICATION_STATE\b|\blearnerVerificationTag\b/, 'Unused verification state helpers must not remain in app/runtime.js.');
const deepDivePoolCalls = [...runtime.matchAll(/loadPool\('deepDive'\)/g)];
assert.equal(deepDivePoolCalls.length, 1, 'Deep Dive content must only be requested from the guarded microtopic/deep-dive branch.');
assert.match(runtime, /if\(page==='microtopic'\|\|page==='deep-dive'\)(?:await\s+|tasks\.push\()loadPool\('deepDive'\)/, 'Deep Dive content must load only on pages that display it.');
assert.match(runtime, /loadPool\(['"]quickLearn['"]\)/, 'The homepage must hydrate the quickLearn pool asynchronously.');
assert.doesNotMatch(runtime, /start-progress|start-step|start-profile/, 'The unused learner profiling questionnaire must not add a setup step.');
assert.doesNotMatch(runtime, /practiceQuestionHTML\(/, 'Practice review templates must use structuredQuestionHTML instead of the undefined practiceQuestionHTML helper.');
assert.match(runtime, /let answered=Boolean\(answers\[current\]\)/, 'Daily practice must declare answered with let so option clicks can mark a question answered.');

assert.match(runtime, /function structuredQuestionHTML\(q\)/, 'structuredQuestionHTML(q) must be defined for question and review rendering.');
assert.doesNotMatch(runtime, /\bpracticeQuestionHTML\s*\(/, 'Runtime review rendering must use structuredQuestionHTML(q), not the undefined practiceQuestionHTML(q).');
const dailyPracticeMatch = runtime.match(/function dailyPractice\(\)\{[\s\S]*?\n\}(?=\nfunction |\s*$)/);
assert.ok(dailyPracticeMatch, 'Expected dailyPractice() to be defined in app/runtime.js.');
assert.doesNotMatch(dailyPracticeMatch[0], /\bconst\b[^;]*\banswered\s*=/, 'dailyPractice() must not declare answered with const before reassigning it.');
assert.match(dailyPracticeMatch[0], /\blet\b[^;]*\banswered\s*=/, 'dailyPractice() must declare answered with let so answer clicks can update it.');
assert.match(dailyPracticeMatch[0], /structuredQuestionHTML\(q\)/, 'dailyPractice() review rendering must call structuredQuestionHTML(q).');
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
assert.ok(genericExplanationLessons.length < expectedMicroKeys.size * 0.2, 'Generic placeholder explanations must remain below 20% of the syllabus content pool.');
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
  /practice-review-item[\s\S]*structuredQuestionHTML\(q\)/,
  'dailyPractice() review renderer must use structuredQuestionHTML(q).'
);
const practiceStart = runtime.indexOf('function practice()');
const revisionStart = runtime.indexOf('function revision()', practiceStart);
assert.ok(practiceStart >= 0 && revisionStart > practiceStart, 'Expected practice() function block in app/runtime.js.');
const practiceBlock = runtime.slice(practiceStart, revisionStart);
assert.match(
  practiceBlock,
  /practice-review-item[\s\S]*structuredQuestionHTML\(q\)/,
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
  /if\(page==='practice'\|\|page==='topic'\)\{\s*await loadPool\('questions'\);\s*PRACTICE_QUESTIONS=normalizeQuestionPool\(CONTENT_POOLS\.questions\);/,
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
console.log('Runtime contract checks passed: routes, question categories, offline learner shell, daily revision action, optional onboarding, progress denominator, focus-visibility CSS contracts, and content-pool validity; ' + appPages.length + ' app.js-powered pages map to a renderer.');
