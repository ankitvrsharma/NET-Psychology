// Basic validation for the single-file site. Run: node scripts/validate-site.mjs
import { readFileSync, existsSync } from 'node:fs';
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
  ['format practice', /function (?:openFormatPractice|drawFormatIds)/],
];
for (const [name, re] of checks) { if (!re.test(html)) { console.error('failed check', name); fail++; } }
console.log(fail ? `validation failed: ${fail}` : 'validation passed');
process.exit(fail ? 1 : 0);
