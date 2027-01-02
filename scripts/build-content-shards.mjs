import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import contentQuality from '../app/content-quality.js';

export const { hasLearningContent, assessLearningContent, isSyntheticStub } = contentQuality;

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

  if (!syllabus || !Array.isArray(syllabus.units)) {
    throw new Error('data/syllabus-index.json has an invalid units structure');
  }

  const canonicalKeys = [];
  const canonicalKeySet = new Set();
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

  await Promise.all([
    resetDir(microItemsDir),
    resetDir(microTopicsDir),
    resetDir(deepDiveItemsDir),
    resetDir(activeRecallItemsDir)
  ]);

  const available = [];
  const syntheticStubs = [];
  const lowercaseStubs = [];
  const writes = [];

  for (const { topicKey, micros } of topicGroups) {
    const topicSummary = {};
    for (const { k, micro } of micros) {
      const microRecord = microtopics[k];
      const deepRecord = deepDive[k];
      const recallRecord = activeRecall[k];
      const assessment = assessLearningContent(microRecord || micro);
      const isAvailable = assessment.hasLearningContent;
      if (isAvailable) available.push(k);
      if (assessment.isSyntheticStub) syntheticStubs.push(k);
      if (assessment.flags.includes('lowercase_stub')) lowercaseStubs.push(k);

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

  const availabilityPath = path.join(root, 'content/availability.json');
  writes.push(
    writeFile(availabilityPath, JSON.stringify({ available }), 'utf8')
  );

  await Promise.all(writes);

  return {
    totalMicrotopics: canonicalKeys.length,
    availableCount: available.length,
    syntheticStubCount: syntheticStubs.length,
    lowercaseStubCount: lowercaseStubs.length,
    topicCount: topicGroups.length
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const summary = await buildContentShards(root);
  console.log(
    `Built content shards: ${summary.availableCount}/${summary.totalMicrotopics} available ` +
    `(flagged synthetic stubs: ${summary.syntheticStubCount}, lowercase stubs: ${summary.lowercaseStubCount}); ` +
    `${summary.totalMicrotopics} micro-topic, deep-dive, and active-recall item shards; ` +
    `${summary.topicCount} topic summary shards.`
  );
}
