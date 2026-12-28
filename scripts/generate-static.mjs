// Batch 0 static-HTML generator (prototype, not pushed).
// Reads the single source of truth (SYLLABUS in the app's index.html) and
// writes complete no-JS chapter hub pages + sitemaps alongside the app.
// Usage: node generate-static.mjs [appIndexHtml] [outDir]
import fs from 'node:fs';
import path from 'node:path';

const appIndex = process.argv[2] || path.join(process.env.HOME, 'workspace/net-psychology-release/index.html');
const outDir = process.argv[3] || path.join(path.dirname(new URL(import.meta.url).pathname), 'preview');
const SITE = 'https://ankitvrsharma.github.io/NET-Psychology';

const src = fs.readFileSync(appIndex, 'utf8');
function grab(start, end) {
  const i = src.indexOf(start);
  if (i < 0) throw new Error('marker not found: ' + start);
  const j = src.indexOf(end, i);
  if (j < 0) throw new Error('end marker not found: ' + end);
  return src.slice(i + start.length, j);
}
// SYLLABUS is a plain data literal in our own app file.
const SYLLABUS = eval(grab('var SYLLABUS=', ';\nvar UNIT_SHORT'));

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug = s => s.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const firstSentence = s => { const m = String(s).match(/^[^.!?]+[.!?]/); return (m ? m[0] : String(s)).trim(); };

const CSS = `body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;color:#1c2733;line-height:1.55;background:#fbfcfe}
header,footer{background:#12284f;color:#fff;padding:14px 20px}header a,footer a{color:#fff;text-decoration:none}
footer{font-size:.85rem;display:flex;gap:16px;flex-wrap:wrap}main{max-width:860px;margin:0 auto;padding:24px 20px 40px}
h1{font-size:1.7rem;line-height:1.2;margin:.2em 0}.crumb{font-size:.85rem;color:#5a6b7d}.crumb a{color:#2456a6}
.meta{color:#43566b}.cta{display:inline-block;background:#2456a6;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600}
h2{margin-top:1.6em;font-size:1.15rem}ul{padding-left:1.2em}li{margin:.25em 0}.pyq{color:#68798c;font-size:.85em}`;

function page({title, desc, canonical, body, jsonld, base='../../'}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="UGC NET Psychology">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta name="robots" content="index, follow">
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
</head>
<body>
<header><a href="${base}"><strong>UGC NET Psychology</strong></a></header>
<main>
${body}
</main>
<footer><a href="${base}#about">About</a><a href="${base}#privacy">Privacy Policy</a><a href="${base}#terms">Terms of Service</a><a href="${base}sitemap/">Sitemap</a></footer>
</body>
</html>
`;
}

for (const d of ['chapters','sitemap']) fs.rmSync(path.join(outDir,d), {recursive: true, force: true});
const urls = [`${SITE}/`];
let topicTotal = 0, microTotal = 0;
const chapterLinks = [];

for (const [n, title, desc, pyq, band, topics] of SYLLABUS) {
  const micros = topics.reduce((a, t) => a + t[5].length, 0);
  topicTotal += topics.length; microTotal += micros;
  const dir = path.join(outDir, 'chapters', `${n}-${slug(title)}`);
  fs.mkdirSync(dir, {recursive: true});
  const canonical = `${SITE}/chapters/${n}-${slug(title)}/`;
  urls.push(canonical);
  chapterLinks.push({n, title, href: `../chapters/${n}-${slug(title)}/`, topics: topics.length, micros, pyq});

  const topicHtml = topics.map(([tid, ttitle, texpl, tpyq, , tmicros]) => `
<section>
<h2>${esc(ttitle)}</h2>
<p>${esc(texpl)}</p>
<ul>
${tmicros.map(([, mtitle, mpyq]) => `<li>${esc(mtitle)}${mpyq ? ` <span class="pyq">(${mpyq} PYQs)</span>` : ''}</li>`).join('\n')}
</ul>
</section>`).join('\n');

  const body = `<p class="crumb"><a href="../../">Home</a> &rsaquo; Chapter ${n}</p>
<h1>${esc(title)} — UGC NET Psychology</h1>
<p class="meta">${topics.length} topics &middot; ${micros} micro-topics &middot; ${pyq} mapped previous-year questions</p>
<p>${esc(desc)}</p>
<p><a class="cta" href="../../#learn">Study this chapter in the app</a></p>
${topicHtml}`;
  const html = page({
    title: `${title} — UGC NET Psychology Notes & PYQs`,
    desc: `${firstSentence(desc)} ${topics.length} topics, ${micros} micro-topics and ${pyq} mapped PYQs for UGC NET Psychology Chapter ${n}.`,
    canonical, body,
    jsonld: {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
      {'@type':'ListItem',position:1,name:'UGC NET Psychology',item:`${SITE}/`},
      {'@type':'ListItem',position:2,name:title,item:canonical}]}
  });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
}

// Human HTML sitemap
const smDir = path.join(outDir, 'sitemap');
fs.mkdirSync(smDir, {recursive: true});
urls.push(`${SITE}/sitemap/`);
fs.writeFileSync(path.join(smDir, 'index.html'), page({
  title: 'Sitemap — UGC NET Psychology',
  desc: 'Every chapter hub on UGC NET Psychology, linked in one place.',
  canonical: `${SITE}/sitemap/`,
  body: `<p class="crumb"><a href="../">Home</a> &rsaquo; Sitemap</p>
<h1>Sitemap</h1>
<ul>
${chapterLinks.map(c => `<li><a href="${c.href}">Chapter ${c.n}: ${esc(c.title)}</a> <span class="pyq">(${c.topics} topics, ${c.micros} micro-topics, ${c.pyq} PYQs)</span></li>`).join('\n')}
</ul>`,
  base: '../',
  jsonld: {'@context':'https://schema.org','@type':'WebPage',name:'Sitemap',url:`${SITE}/sitemap/`}
}));

// XML sitemap
fs.writeFileSync(path.join(outDir, 'sitemap.xml'),
`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/200.9">
${urls.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`);

console.log(JSON.stringify({chapters: SYLLABUS.length, topics: topicTotal, micros: microTotal, urls: urls.length, outDir}, null, 2));
