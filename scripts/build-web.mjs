import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { generateStaticPages } from './generate-static-pages.mjs';

const root = process.cwd();
const out = join(root, 'www');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const allowed = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.txt', '.xml', '.woff', '.woff2']);
const skipDirs = new Set(['.git', '.github', 'node_modules', 'android', 'www', '.cache', 'docs']);
const rootDirs = new Set(['assets', 'app', 'data', 'content']);
async function copyTree(from, to, isRoot = true) {
  await mkdir(to, { recursive: true });
  for (const item of await readdir(from, { withFileTypes: true })) {
    if (skipDirs.has(item.name) || item.name.startsWith('.')) continue;
    const src = join(from, item.name);
    const dest = join(to, item.name);
    if (item.isDirectory()) {
      if (!isRoot || rootDirs.has(item.name)) await copyTree(src, dest, false);
    } else if (allowed.has(extname(item.name)) || item.name === 'CNAME') {
      await cp(src, dest);
    }
  }
}
await copyTree(root, out);
const summary = await generateStaticPages({ root, out });
console.log(
  `Prepared static web assets in www/ with ${summary.totalStaticPages} syllabus pages ` +
  `(${summary.unitCount} units, ${summary.topicCount} topics, ${summary.microCount} micro-topics) ` +
  `and ${summary.sitemapCount} sitemap URLs`
);
