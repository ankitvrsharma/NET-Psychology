import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { buildContentShards } from './build-content-shards.mjs';
import { generateStaticPages } from './generate-static-pages.mjs';

const root = process.cwd();
const out = join(root, 'www');
await buildContentShards(root);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const allowed = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.txt', '.xml', '.woff', '.woff2']);
const skipDirs = new Set(['.git', '.github', 'node_modules', 'android', 'www', '.cache', 'docs']);
const rootDirs = new Set(['assets', 'app', 'data', 'content', 'lessons', 'chapters', 'sitemap', 'micro-topics', 'about', 'privacy', 'terms']);
const LESSON_FIELDS = [
  'expert_explanation', 'detailed_explanation', 'deep_learning', 'deep',
  'content_notes', 'study_notes', 'application_question', 'recall_cue',
  'memory_hook', 'exam_takeaway'
];
const PLACEHOLDER_PATTERN = /(?:source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material)/i;

function hasLearningContent(record) {
  if (!record || typeof record !== 'object') return false;
  if (record.has_learning_content === true) return true;
  const text = LESSON_FIELDS.map(field => {
    const value = record[field];
    if (Array.isArray(value)) {
      return value.map(item => (typeof item === 'object' && item ? JSON.stringify(item) : String(item || ''))).join(' ');
    }
    if (value && typeof value === 'object') return JSON.stringify(value);
    return String(value || '');
  }).join(' ').replace(/\s+/g, ' ').trim();
  if (PLACEHOLDER_PATTERN.test(text)) return false;
  return text.length >= 80;
}

async function copyTree(from, to, isRoot = true) {
  await mkdir(to, { recursive: true });
  for (const item of await readdir(from, { withFileTypes: true })) {
    if (skipDirs.has(item.name) || item.name.startsWith('.')) continue;
    const src = join(from, item.name);
    const dest = join(to, item.name);
    if (item.isDirectory()) {
      if (!isRoot || rootDirs.has(item.name)) await copyTree(src, dest, false);
    } else if (allowed.has(extname(item.name)) || item.name === 'CNAME') {
      if (extname(item.name) === '.json') {
        const raw = await readFile(src, 'utf8');
        await writeFile(dest, JSON.stringify(JSON.parse(raw)), 'utf8');
      } else {
        await cp(src, dest);
      }
    }
  }
}

async function readJson(relativePath) {
  const raw = await readFile(join(root, relativePath), 'utf8');
  return JSON.parse(raw);
}

async function writeMinifiedJson(relativeOutPath, data) {
  const dest = join(out, relativeOutPath);
  await mkdir(join(dest, '..'), { recursive: true });
  await writeFile(dest, JSON.stringify(data), 'utf8');
}

async function buildUnitShards(syllabus, microTopics) {
  const unitIds = (syllabus.units || []).map(u => String(u.id));
  const validUnits = new Set(unitIds);

  // Enrich syllabus-index.json with has_learning_content flags and write minified.
  for (const unit of syllabus.units || []) {
    for (const topic of unit.topics || []) {
      for (const micro of topic.microtopics || []) {
        const key = `${unit.id}-${topic.id}-${micro.id}`;
        micro.has_learning_content = hasLearningContent(microTopics[key]);
      }
    }
  }
  await writeMinifiedJson('data/syllabus-index.json', syllabus);

  // Shard key-mapped content pools (microtopics, deep-dive, active-recall) by unit.
  const keyedPools = [
    { dir: 'content/microtopics', data: microTopics },
    { dir: 'content/deep-dive', data: await readJson('content/deep-dive/deep_dive.json') },
    { dir: 'content/active-recall', data: await readJson('content/active-recall/active_recall.json') }
  ];

  for (const pool of keyedPools) {
    const buckets = Object.fromEntries(unitIds.map(id => [id, {}]));
    for (const [key, value] of Object.entries(pool.data || {})) {
      const unitId = String(key).split('-')[0];
      if (validUnits.has(unitId)) {
        buckets[unitId][key] = value;
      }
    }
    for (const unitId of unitIds) {
      await writeMinifiedJson(`${pool.dir}/units/unit-${unitId}.json`, buckets[unitId]);
    }
  }

  // Shard quick-learn pool by unit and write compact unit manifest.
  const canonicalMicroKeys = new Set();
  for (const unit of syllabus.units || []) {
    for (const topic of unit.topics || []) {
      for (const micro of topic.microtopics || []) {
        canonicalMicroKeys.add(`${unit.id}-${topic.id}-${micro.id}`);
      }
    }
  }
  const quickCards = await readJson('content/quick-learn/quick_cards.json');
  const quickLearnBuckets = Object.fromEntries(unitIds.map(id => [id, {}]));
  let quickLearnTotal = 0;
  for (const [cardKey, card] of Object.entries(quickCards || {})) {
    if (!card || !card.id || card.unit == null || card.topic == null || card.micro == null) continue;
    const unitId = String(card.unit);
    const microKey = `${card.unit}-${card.topic}-${card.micro}`;
    if (!validUnits.has(unitId) || !canonicalMicroKeys.has(microKey)) continue;
    quickLearnBuckets[unitId][cardKey] = card;
    quickLearnTotal += 1;
  }
  for (const unitId of unitIds) {
    await writeMinifiedJson(`content/quick-learn/units/unit-${unitId}.json`, quickLearnBuckets[unitId]);
  }
  await writeMinifiedJson('content/quick-learn/units/manifest.json', {
    total: quickLearnTotal,
    units: unitIds.map(id => ({ id, count: Object.keys(quickLearnBuckets[id]).length }))
  });

  // Shard questions pool by unit, plus unit-unmapped.json and compact questions-index.json.
  const questionsPool = await readJson('content/questions/questions.json');
  const schemaVersion = questionsPool.schema_version ?? 1;
  const questionBuckets = Object.fromEntries(
    [...unitIds, 'unmapped'].map(id => [id, { schema_version: schemaVersion, pyq: [], practice: [] }])
  );
  const indexItems = [];

  for (const [field, category] of [['pyq', 'pyq'], ['practice', 'mcq']]) {
    const list = Array.isArray(questionsPool[field]) ? questionsPool[field] : [];
    for (const q of list) {
      const rawUnit = q?.unit == null ? '' : String(q.unit).trim();
      const bucketId = validUnits.has(rawUnit) ? rawUnit : 'unmapped';
      questionBuckets[bucketId][field].push(q);
      if (q && q.id != null) {
        indexItems.push({ id: q.id, unit: bucketId, category });
      }
    }
  }

  for (const [bucketId, payload] of Object.entries(questionBuckets)) {
    await writeMinifiedJson(`content/questions/units/unit-${bucketId}.json`, payload);
  }
  await writeMinifiedJson('content/questions/questions-index.json', { items: indexItems });
}

await rm(out, { recursive: true, force: true });
await copyTree(root, out, true);
const syllabus = await readJson('data/syllabus-index.json');
const microTopics = await readJson('content/microtopics/micro_topics.json');
await buildUnitShards(syllabus, microTopics);
console.log('Prepared minified static web assets and unit shards in www/');

const summary = { totalStaticPages: 0, unitCount: 0, topicCount: 0, microCount: 0, sitemapCount: 0 }; // committed static tree copied above; legacy generator disabled
console.log(
  `Prepared static web assets in www/ with ${summary.totalStaticPages} syllabus pages ` +
  `(${summary.unitCount} units, ${summary.topicCount} topics, ${summary.microCount} micro-topics) ` +
  `and ${summary.sitemapCount} sitemap URLs`
);
