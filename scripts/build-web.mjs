import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { buildContentShards } from './build-content-shards.mjs';
import {
  hasLearningContent,
  sanitizeActiveRecallRecord,
  sanitizeDeepDiveRecord,
  sanitizeMicroRecord,
  sanitizeRevisionGuidanceRecord
} from './content-sanitizer.mjs';
import { generateStaticPages } from './generate-static-pages.mjs';

const root = process.cwd();
const out = join(root, 'www');
await buildContentShards(root);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const allowed = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.txt', '.xml', '.woff', '.woff2']);
const skipDirs = new Set(['.git', '.github', 'node_modules', 'android', 'www', '.cache', 'docs']);
const rootDirs = new Set(['assets', 'app', 'data', 'content', 'lessons', 'chapters', 'sitemap', 'micro-topics', 'about', 'privacy', 'terms']);

function sanitizePoolMap(pool, sanitizer) {
  const cleaned = {};
  for (const [key, value] of Object.entries(pool || {})) {
    cleaned[key] = sanitizer(value);
  }
  return cleaned;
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

async function buildUnitShards(syllabus, rawMicroTopics) {
  const unitIds = (syllabus.units || []).map(u => String(u.id));
  const validUnits = new Set(unitIds);

  const microTopics = sanitizePoolMap(rawMicroTopics, sanitizeMicroRecord);
  const deepDive = sanitizePoolMap(await readJson('content/deep-dive/deep_dive.json'), sanitizeDeepDiveRecord);
  const activeRecall = sanitizePoolMap(await readJson('content/active-recall/active_recall.json'), sanitizeActiveRecallRecord);
  const revisionGuidance = sanitizePoolMap(await readJson('content/revision/revision_guidance.json'), sanitizeRevisionGuidanceRecord);

  // Overwrite copied full pool JSONs in www/ with sanitized versions so full-pool fetches match shards.
  await Promise.all([
    writeMinifiedJson('content/microtopics/micro_topics.json', microTopics),
    writeMinifiedJson('content/deep-dive/deep_dive.json', deepDive),
    writeMinifiedJson('content/active-recall/active_recall.json', activeRecall),
    writeMinifiedJson('content/revision/revision_guidance.json', revisionGuidance)
  ]);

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
    { dir: 'content/deep-dive', data: deepDive },
    { dir: 'content/active-recall', data: activeRecall }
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
