import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLACEHOLDER_PATTERN = /(?:source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material)/i;

export function hasLearningContent(m) {
  if (!m) return false;
  if (m?.has_learning_content === true) return true;
  if (m?.has_learning_content === false) return false;
  const values = [
    m.expert_explanation,
    m.detailed_explanation,
    m.deep_learning,
    m.deep,
    m.content_notes,
    m.study_notes,
    m.application_question,
    m.recall_cue,
    m.memory_hook,
    m.exam_takeaway
  ];
  const text = values.map(v => {
    if (Array.isArray(v)) return v.map(x => (typeof x === 'object' && x ? JSON.stringify(x) : String(x || ''))).join(' ');
    if (v && typeof v === 'object') return JSON.stringify(v);
    return String(v || '');
  }).join(' ').replace(/\\s+/g, ' ').trim();
  if (PLACEHOLDER_PATTERN.test(text)) return false;
  return text.length >= 80;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function resetDir(dirPath) {
  await rm(dirPath, { recursive: true, force: true });
  await mkdir(dirPath, { recursive: true });
}

export async function buildContentShards(root = process.cwd()) {
  const syllabus = await readJson(path.join(root, 'data/syllabus-index.json'));
  const microtopics = await readJson(path.join(root, 'content/microtopics/micro_topics.json'));
  const deepDive = await readJson(path.join(root, 'content/deep-dive/deep_dive.json'));
  const activeRecall = await readJson(path.join(root, 'content/active-recall/active_recall.json'));
  const quickCards = await readJson(path.join(root, 'content/quick-learn/quick_cards.json'));

  if (!syllabus || !Array.isArray(syllabus.units)) {
    throw new Error('data/syllabus-index.json has an invalid units structure');
  }

  const canonicalKeys = [];
  const canonicalKeySet = new Set();
  const unitIds = syllabus.units.map(u => String(u.id));
  const validUnitIds = new Set(unitIds);
  const topicGroups = [];

  for (const unit of syllabus.units) {
    for (const topic of unit.topics || []) {
      const topicKey = `${unit.id}-${topic.id}`;
      const micros = [];
      for (const micro of topic.microtopics || []) {
        const k = `${unit.id}-${topic.id}-${micro.id}`;
        canonicalKeys.push(k);
        canonicalKeySet.add(k);
        micros.push({ k, micro });
      }
      topicGroups.push({ topicKey, micros });
    }
  }

  const pools = [
    ['microtopics', microtopics],
    ['deepDive', deepDive],
    ['activeRecall', activeRecall]
  ];
  for (const [name, pool] of pools) {
    const missing = canonicalKeys.filter(k => !(k in pool));
    const extra = Object.keys(pool).filter(k => !canonicalKeySet.has(k));
    if (missing.length || extra.length) {
      throw new Error(`Shard build failed for ${name}: missing=${missing.length}, extra=${extra.length}`);
    }
  }

  const microItemsDir = path.join(root, 'content/microtopics/items');
  const microTopicsDir = path.join(root, 'content/microtopics/topics');
  const deepDiveItemsDir = path.join(root, 'content/deep-dive/items');
  const activeRecallItemsDir = path.join(root, 'content/active-recall/items');
  const quickLearnUnitsDir = path.join(root, 'content/quick-learn/units');

  await Promise.all([
    resetDir(microItemsDir),
    resetDir(microTopicsDir),
    resetDir(deepDiveItemsDir),
    resetDir(activeRecallItemsDir),
    resetDir(quickLearnUnitsDir)
  ]);

  const available = [];
  const writes = [];

  for (const { topicKey, micros } of topicGroups) {
    const topicSummary = {};
    for (const { k, micro } of micros) {
      const microRecord = microtopics[k];
      const deepRecord = deepDive[k];
      const recallRecord = activeRecall[k];
      const isAvailable = hasLearningContent(microRecord || micro);
      if (isAvailable) available.push(k);

      topicSummary[k] = {
        id: microRecord?.id ?? micro.id,
        title: microRecord?.title ?? micro.title,
        content_notes: microRecord?.content_notes ?? '',
        has_learning_content: isAvailable
      };

      writes.push(
        writeFile(path.join(microItemsDir, `${k}.json`), JSON.stringify(microRecord), 'utf8'),
        writeFile(path.join(deepDiveItemsDir, `${k}.json`), JSON.stringify(deepRecord), 'utf8'),
        writeFile(path.join(activeRecallItemsDir, `${k}.json`), JSON.stringify(recallRecord), 'utf8')
      );
    }
    writes.push(
      writeFile(path.join(microTopicsDir, `${topicKey}.json`), JSON.stringify(topicSummary), 'utf8')
    );
  }

  const quickLearnBuckets = Object.fromEntries(unitIds.map(id => [id, {}]));
  let quickLearnTotal = 0;
  for (const [cardKey, card] of Object.entries(quickCards || {})) {
    if (!card || !card.id || card.unit == null || card.topic == null || card.micro == null) continue;
    const unitId = String(card.unit);
    const microKey = `${card.unit}-${card.topic}-${card.micro}`;
    if (!validUnitIds.has(unitId) || !canonicalKeySet.has(microKey)) continue;
    quickLearnBuckets[unitId][cardKey] = card;
    quickLearnTotal += 1;
  }
  const quickLearnManifest = {
    total: quickLearnTotal,
    units: unitIds.map(id => ({ id, count: Object.keys(quickLearnBuckets[id]).length }))
  };
  for (const unitId of unitIds) {
    writes.push(
      writeFile(path.join(quickLearnUnitsDir, `unit-${unitId}.json`), JSON.stringify(quickLearnBuckets[unitId]), 'utf8')
    );
  }
  writes.push(
    writeFile(path.join(quickLearnUnitsDir, 'manifest.json'), JSON.stringify(quickLearnManifest), 'utf8')
  );

  const availabilityPath = path.join(root, 'content/availability.json');
  writes.push(
    writeFile(availabilityPath, JSON.stringify({ available }), 'utf8')
  );

  await Promise.all(writes);

  return {
    totalMicrotopics: canonicalKeys.length,
    availableCount: available.length,
    topicCount: topicGroups.length,
    quickLearnUnitCount: unitIds.length,
    quickLearnCardCount: quickLearnTotal
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const summary = await buildContentShards(root);
  console.log(
    `Built content shards: ${summary.availableCount}/${summary.totalMicrotopics} available; ` +
    `${summary.totalMicrotopics} micro-topic, deep-dive, and active-recall item shards; ` +
    `${summary.topicCount} topic summary shards; ` +
    `${summary.quickLearnUnitCount} quick-learn unit shards (${summary.quickLearnCardCount} cards).`
  );
}
