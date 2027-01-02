import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import contentQuality from '../app/content-quality.js';

const { assessLearningContent } = contentQuality;

const root = process.cwd();
const out = join(root, 'www');
/* Legacy content shards removed: nothing fetches them (only exam-date.json). Backend data/content stay in repo, unpublished. */
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const allowed = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.txt', '.xml', '.woff', '.woff2']);
const skipDirs = new Set(['.git', '.github', 'node_modules', 'android', 'www', '.cache', 'docs']);
const rootDirs = new Set(['assets', 'lessons', 'chapters', 'sitemap', 'about', 'privacy', 'terms']);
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

async function auditLearningContent() {
  const syllabus = JSON.parse(await readFile(join(root, 'data/syllabus-index.json'), 'utf8'));
  const microTopics = JSON.parse(await readFile(join(root, 'content/microtopics/micro_topics.json'), 'utf8'));
  let syntheticStubCount = 0;
  let lowercaseStubCount = 0;
  for (const unit of syllabus.units || []) {
    for (const topic of unit.topics || []) {
      for (const micro of topic.microtopics || []) {
        const key = `${unit.id}-${topic.id}-${micro.id}`;
        const assessment = assessLearningContent(microTopics[key]);
        if (assessment.isSyntheticStub) syntheticStubCount += 1;
        if (assessment.flags.includes('lowercase_stub')) lowercaseStubCount += 1;
      }
    }
  }
  return { syntheticStubCount, lowercaseStubCount };
}

await rm(out, { recursive: true, force: true });
await copyTree(root, out, true);
/* Social-preview PNG is committed as base64 text (binary cannot go through
   the GitHub connector); decode it into the deploy artifact. */
await mkdir(join(out, 'assets'), { recursive: true });
await writeFile(join(out, 'assets', 'og-image.png'),
  Buffer.from(await readFile(join(root, 'assets', 'og-image.png.b64'), 'utf8'), 'base64'));
const auditSummary = await auditLearningContent();
console.log(
  `Prepared static web assets in www/ (no legacy shards; ` +
  `build audit: ${auditSummary.syntheticStubCount} synthetic stubs flagged, ${auditSummary.lowercaseStubCount} lowercase stubs)`
);

const summary = { totalStaticPages: 0, unitCount: 0, topicCount: 0, microCount: 0, sitemapCount: 0 }; // committed static tree copied above; legacy generator disabled
console.log(
  `Prepared static web assets in www/ with ${summary.totalStaticPages} syllabus pages ` +
  `(${summary.unitCount} units, ${summary.topicCount} topics, ${summary.microCount} micro-topics) ` +
  `and ${summary.sitemapCount} sitemap URLs`
);
