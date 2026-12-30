import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { buildContentShards } from './build-content-shards.mjs';

const root = process.cwd();
const out = join(root, 'www');
await buildContentShards(root);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const allowed = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.txt', '.xml', '.woff', '.woff2']);
const skipDirs = new Set(['.git', '.github', 'node_modules', 'android', 'www', '.cache', 'docs']);
const rootDirs = new Set(['assets', 'data', 'content', 'lessons', 'chapters', 'sitemap', 'about', 'privacy', 'terms']);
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

function normalizePracticePool(pool) {
  if (!pool || typeof pool !== 'object' || Array.isArray(pool)) return [];
  const out = [];
  const entries = Object.entries(pool).sort(([a], [b]) =>
    String(a).localeCompare(String(b), undefined, { numeric: true })
  );
  for (const [mid, pkg] of entries) {
    if (!pkg || typeof pkg !== 'object' || !Array.isArray(pkg.questions)) continue;
    const microId = String(pkg.microtopic_id || mid || '').trim();
    const match = microId.match(/^(\d+)-(\d+)-(\d+)$/);
    if (!match) continue;
    const unit = Number(match[1]);
    const topic = Number(match[2]);
    const micro = Number(match[3]);
    pkg.questions.forEach((q, index) => {
      if (!q || typeof q !== 'object') return;
      const question = String(q.question || q.q || '').trim();
      const options = Array.isArray(q.options) ? q.options.map(o => String(o ?? '').trim()) : [];
      if (!question || options.length < 2) return;
      let answer = -1;
      if (typeof q.correct_answer === 'string') {
        answer = options.indexOf(q.correct_answer);
        if (answer < 0) answer = options.indexOf(q.correct_answer.trim());
      }
      if (answer < 0 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < options.length) {
        answer = q.answer;
      }
      if (answer < 0) return;
      const cleanTags = Array.isArray(q.source_tags)
        ? q.source_tags.filter(t => !/pyq/i.test(String(t)))
        : [];
      const normalized = {
        ...q,
        id: String(q.id || `${microId}-P${index + 1}`),
        question,
        options,
        answer,
        explanation: String(q.explanation || '').trim(),
        type: 'Practice MCQ',
        questionCategory: 'mcq',
        kind: q.kind || 'direct',
        unit,
        topic,
        micro,
        microtopic_id: microId,
        source_tags: cleanTags.length ? cleanTags : ['Practice MCQ']
      };
      delete normalized.session;
      out.push(normalized);
    });
  }
  return out;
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

  // Shard questions pool by unit, plus unit-unmapped.json and compact questions-index.json.
  const questionsPool = await readJson('content/questions/questions.json');
  let practicePool = {};
  try {
    practicePool = await readJson('content/practice/practice_mcqs.json');
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
  const schemaVersion = questionsPool.schema_version ?? 1;
  const questionBuckets = Object.fromEntries(
    [...unitIds, 'unmapped'].map(id => [id, { schema_version: schemaVersion, pyq: [], practice: [] }])
  );
  const indexItems = [];
  const seenIds = new Set();

  for (const [field, category] of [['pyq', 'pyq'], ['practice', 'mcq']]) {
    const list = Array.isArray(questionsPool[field]) ? questionsPool[field] : [];
    for (const q of list) {
      const id = q && q.id != null ? String(q.id) : '';
      if (id && seenIds.has(id)) continue;
      if (id) seenIds.add(id);
      const rawUnit = q?.unit == null ? '' : String(q.unit).trim();
      const bucketId = validUnits.has(rawUnit) ? rawUnit : 'unmapped';
      questionBuckets[bucketId][field].push(q);
      if (q && q.id != null) {
        indexItems.push({ id: q.id, unit: bucketId, category });
      }
    }
  }

  for (const q of normalizePracticePool(practicePool)) {
    const id = q.id != null ? String(q.id) : '';
    if (id && seenIds.has(id)) continue;
    if (id) seenIds.add(id);
    const rawUnit = q.unit == null ? '' : String(q.unit).trim();
    const bucketId = validUnits.has(rawUnit) ? rawUnit : 'unmapped';
    questionBuckets[bucketId].practice.push(q);
    if (q.id != null) {
      indexItems.push({ id: q.id, unit: bucketId, category: 'mcq' });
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
