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
assert.match(serviceWorker, /const CACHE='netpsych-shell-v1\.11\.20';/, 'The shell cache must be versioned when its precache manifest changes.');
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
assert.equal(microPageCount, 549, 'Expected 549 static micro-topic pages.');
assert.equal(expectedStaticPages.length, 677, 'Expected 677 total static syllabus pages.');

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

// Verify www/sitemap.xml is well-formed and lists all 684 unique HTTPS URLs (7 core + 677 syllabus).
const sitemapXml = fs.readFileSync(path.join(wwwDir, 'sitemap.xml'), 'utf8');
assert.ok(sitemapXml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'www/sitemap.xml must start with XML declaration.');
assert.match(sitemapXml, /<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">[\s\S]*<\/urlset>/, 'www/sitemap.xml must be a valid urlset.');
const locMatches = [...sitemapXml.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map(m => m[1]);
const uniqueLocs = new Set(locMatches);
assert.equal(locMatches.length, 684, 'www/sitemap.xml must contain exactly 684 URLs.');
assert.equal(uniqueLocs.size, 684, 'www/sitemap.xml URLs must all be unique.');
assert.ok(locMatches.every(u => u.startsWith(SITE_BASE)), 'Every www/sitemap.xml URL must start with ' + SITE_BASE);
for (const canonical of seenCanonicals) {
  assert.ok(uniqueLocs.has(canonical), 'www/sitemap.xml is missing static syllabus URL: ' + canonical);
}

console.log('Static syllabus checks passed: ' + expectedStaticPages.length + ' pages (' + unitPageCount + ' units, ' + topicPageCount + ' topics, ' + microPageCount + ' micro-topics), unique titles/descriptions, self-referencing canonicals, Open Graph, JSON-LD, hub unit links, and ' + uniqueLocs.size + '-URL sitemap.xml.');
console.log('Runtime contract checks passed: routes, question categories, offline learner shell, daily revision action, optional onboarding, progress denominator and content-pool validity; ' + appPages.length + ' app.js-powered pages map to a renderer.');
