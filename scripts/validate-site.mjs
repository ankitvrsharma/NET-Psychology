// Basic validation for the single-file site. Run: node scripts/validate-site.mjs
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
const required = ['index.html','404.html','robots.txt','sitemap.xml','manifest.webmanifest','sw.js','assets/og-image.svg','assets/icons/icon.svg'];
let fail = 0;
for (const f of required) { if (!existsSync(f)) { console.error('missing', f); fail++; } }
const html = readFileSync('index.html','utf8');
const checks = [
  ['title', /<title>.+<\/title>/], ['meta description', /name="description"/],
  ['canonical https', /rel="canonical" href="https:\/\//], ['favicon', /rel="icon"/],
  ['og image', /property="og:image"/], ['manifest link', /rel="manifest"/],
  ['privacy route', /privacy/], ['terms route', /terms/], ['about route', /about/],
  ['no obvious secrets', /^(?!.*(ghp_|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|sb_secret_|service_role)).*$/s],
  ['account sync present', /NETPSY_ACCOUNT/],
  ['wrong-question notebook', /pyqReattempts/],
  ['recency honesty', /RECENT_PAPERS=5/],
  ['priority score', /function priorityScore/],
  ['core-note rotation', /progress\.coreDone|coreDone/],
  ['exam triage', /function examMode/],
  ['format practice', /function (?:drawFormatIds|openFormatPractice)/],
];
for (const [name, re] of checks) { if (!re.test(html)) { console.error('failed check', name); fail++; } }

if (existsSync('www/content') && existsSync('data/content-boilerplate-patterns.json')) {
  const patterns = JSON.parse(readFileSync('data/content-boilerplate-patterns.json', 'utf8'));
  const toRe = list => new RegExp(list.join('|'), 'i');
  const placeholderRe = toRe(patterns.placeholder_patterns);
  const editorialRuleRe = toRe(patterns.editorial_rule_paragraph_patterns);
  const metaPipelineRe = toRe(patterns.meta_pipeline_patterns);
  const collectJsonFiles = (dirPath, out = []) => {
    if (!existsSync(dirPath)) return out;
    for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
      const full = join(dirPath, entry.name);
      if (entry.isDirectory()) collectJsonFiles(full, out);
      else if (entry.name.endsWith('.json')) out.push(full);
    }
    return out;
  };
  for (const check of [
    { dir: 'www/content/deep-dive', checkMeta: true },
    { dir: 'www/content/active-recall', checkMeta: true },
    { dir: 'www/content/revision', checkMeta: true },
    { dir: 'www/content/microtopics', checkMeta: false },
  ]) {
    for (const jsonFile of collectJsonFiles(check.dir)) {
      const raw = readFileSync(jsonFile, 'utf8');
      if (placeholderRe.test(raw)) { console.error('placeholder boilerplate in', relative('.', jsonFile)); fail++; }
      if (editorialRuleRe.test(raw)) { console.error('leaked editorial rule in', relative('.', jsonFile)); fail++; }
      if (check.checkMeta && metaPipelineRe.test(raw)) { console.error('meta-pipeline text in', relative('.', jsonFile)); fail++; }
    }
  }
}

console.log(fail ? `validation failed: ${fail}` : 'validation passed');
process.exit(fail ? 1 : 0);
