// Static-HTML generator: chapter hubs + lesson pages (every micro-topic
// has a lesson; micro-topics/ redirect pages were removed 2026-12-30). Reads split content data from
// assets/data/*.js in the order index.html references them (single source
// of truth) and writes complete no-JS pages + sitemaps alongside the app.
// Usage: node generate-static.mjs [appIndexHtml] [outDir]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const appIndex = process.argv[2] || path.join(process.env.HOME, 'workspace/net-psychology-release/index.html');
const outDir = path.resolve(process.argv[3] || path.join(path.dirname(new URL(import.meta.url).pathname), 'preview'));
const SITE = 'https://ankitvrsharma.github.io/NET-Psychology';
if (outDir === '/' || outDir === process.env.HOME) throw new Error('refusing unsafe outDir: ' + outDir);

const src = fs.readFileSync(appIndex, 'utf8');
const appDir = path.dirname(path.resolve(appIndex));
/* Full data list is explicit: index.html now lazy-loads, so its
   script tags only name the boot payload (syllabus + meta). */
const dataFiles = ['syllabus.js',
  ...Array.from({length: 10}, (_, i) => `lessons-ch${i + 1}.js`),
  'pyqs-1.js', 'pyqs-2.js', 'pyqs-3.js', 'core-notes.js', 'visuals.js',
  'lesson-scripts.js', 'learn-depth.js', 'learn-depth-2.js',
  'learn-depth-3.js', 'learn-depth-4.js'];
const appEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ctx = {console, esc: appEsc};
vm.createContext(ctx);
for (const name of dataFiles)
  vm.runInContext(fs.readFileSync(path.join(appDir, 'assets/data', name), 'utf8'), ctx, {filename: name});
const {SYLLABUS, LESSONS, DEEP, BOOK, LESSON_MAP, CONCEPT_LINKS, SHORT_TITLES, CORE_NOTES, VISUALS, LEARN_DEPTH} = ctx;
// Recompute PYQ counts exactly as the app does (PYQ_RAW + PYQ_REMAP from
// index.html): stored syllabus counts are stale. Micro counts cover
// micro-mapped questions; topic/chapter counts include topic-level ones.
const PYQ_RAW = ctx.PYQ_RAW;
if (!PYQ_RAW) throw new Error('PYQ_RAW missing after loading assets/data');
const remapMatch = src.match(/var PYQ_REMAP=(\{[\s\S]*?\});/);
if (!remapMatch) throw new Error('PYQ_REMAP not found in index.html');
const PYQ_REMAP = vm.runInContext('(' + remapMatch[1] + ')', ctx);
for (const [k, v] of Object.entries(PYQ_REMAP)) {
  const r = PYQ_RAW[Number(k)]; if (!r) continue;
  r[3] = v[0]; r[4] = v[1]; r[5] = v[2]; r[14] = 0;
}
const pyqByMicro = {}, pyqByTopic = {}, pyqByUnit = {};
let pyqMicroMapped = 0, pyqTopicLevel = 0;
for (const r of PYQ_RAW) {
  if ((r[14] || 0) === 0) { pyqMicroMapped++; const k = `${r[3]}-${r[4]}-${r[5]}`; pyqByMicro[k] = (pyqByMicro[k] || 0) + 1; }
  else pyqTopicLevel++;
  const tk = `${r[3]}-${r[4]}`; pyqByTopic[tk] = (pyqByTopic[tk] || 0) + 1;
  pyqByUnit[r[3]] = (pyqByUnit[r[3]] || 0) + 1;
}
const bandForCount = n => n >= 8 ? 'A' : n >= 4 ? 'B' : n >= 2 ? 'C' : n === 1 ? 'D' : 'none';
for (const u of SYLLABUS) {
  u[3] = pyqByUnit[u[0]] || 0; u[4] = bandForCount(u[3]);
  for (const t of u[5]) {
    t[3] = pyqByTopic[`${u[0]}-${t[0]}`] || 0; t[4] = bandForCount(t[3]);
    for (const m of t[5]) { m[2] = pyqByMicro[`${u[0]}-${t[0]}-${m[0]}`] || 0; m[3] = bandForCount(m[2]); }
  }
}
const pyqTotal = PYQ_RAW.length;
const quarantineAddMatch = src.match(/var PYQ_QUARANTINE_ADD=(\{[\s\S]*?\});/);
const quarantineAdd = quarantineAddMatch ? vm.runInContext('(' + quarantineAddMatch[1] + ')', ctx) : {};
const pyqNotScored = PYQ_RAW.filter((r, i) => r[13] || quarantineAdd[i]).length;
const pyqScored = pyqTotal - pyqNotScored;
for (const [k,v] of Object.entries({SYLLABUS,LESSONS,DEEP,BOOK,LESSON_MAP,CONCEPT_LINKS,SHORT_TITLES,CORE_NOTES,VISUALS,LEARN_DEPTH}))
  if (!v) throw new Error(k + ' missing after loading assets/data');
// visualsHTML lives in the app shell; evaluate it against data globals.
const vStart = src.indexOf('function dataTableHTML(');
const vEnd = src.indexOf('function openLesson(', vStart);
if (vStart < 0 || vEnd < 0) throw new Error('visualsHTML not found in app');
vm.runInContext(src.slice(vStart, vEnd), ctx);
const visualsHTML = ctx.visualsHTML;
if (typeof visualsHTML !== 'function') throw new Error('visualsHTML not a function');
let visualFigs = 0, visualTables = 0, lessonsWithVisuals = 0;
for (const [id, v] of Object.entries(VISUALS)) {
  visualFigs += (v.figs || []).length;
  visualTables += (v.tables || []).length;
  if ((v.figs || []).length || (v.tables || []).length) lessonsWithVisuals++;
}

const esc = s => { let t = String(s), prev; do { prev = t; t = t.replace(/<[^>]*>/g, ''); } while (t !== prev); return t.replace(/</g, '').replace(/[&>"']/g, c => ({'&':'&amp;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); };
const slug = s => s.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const firstSentence = s => { const m = String(s).match(/^[^.!?]+[.!?]/); return (m ? m[0] : String(s)).trim(); };
const trunc = (s, n) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const pyqLabel = n => n === 1 ? '1 PYQ' : `${n} PYQs`;
const bandLabel = b => ({A:'Asked 8+ times',B:'Asked 4–7 times',C:'Asked 2–3 times',D:'Asked once',none:'Not asked yet'}[b] || 'Not asked yet');

// Taxonomy lookup: micro key "chapter-topic-micro" -> context
const microByKey = new Map();
const allMicros = [];
for (const [n, title, , , , topics] of SYLLABUS)
  for (const [tid, ttitle, texpl, , , tmicros] of topics)
    for (const [mid, mtitle, mpyq, mband] of tmicros) {
      const m = {key: `${n}-${tid}-${mid}`, chapter: n, chapterTitle: title, topicId: tid, topicTitle: ttitle, topicExpl: texpl, microId: mid, microTitle: mtitle, pyq: mpyq, band: mband};
      microByKey.set(m.key, m); allMicros.push(m);
    }

const lessonById = new Map(LESSONS.map(l => [l.id, l]));
const conceptOf = l => (SHORT_TITLES[l.id] && SHORT_TITLES[l.id][0]) || l.t.split(':')[0].trim();
const subtitleOf = l => (SHORT_TITLES[l.id] && SHORT_TITLES[l.id][1]) || (l.t.includes(':') ? l.t.slice(l.t.indexOf(':') + 1).trim() : '');
const lessonSlug = l => slug(l.id); // ids are already stable slugs; one canonical page per concept
const lessonHref = l => `lessons/${lessonSlug(l)}/`;
const chapterHref = (n, title) => `chapters/${n}-${slug(title)}/`;

// Enrich + order lessons by taxonomy position (for prev/next within chapter)
for (const l of LESSONS) {
  const mp = LESSON_MAP[l.id];
  l._ctx = mp ? microByKey.get(mp.join('-')) : null;
  if (!l._ctx) throw new Error('lesson not mapped to taxonomy: ' + l.id);
  if (!DEEP[l.id] || !BOOK[l.id]) throw new Error('lesson missing DEEP/BOOK: ' + l.id);
}
const ordered = [...LESSONS].sort((a, b) =>
  a._ctx.chapter - b._ctx.chapter || a._ctx.topicId - b._ctx.topicId ||
  LESSON_MAP[a.id][2] - LESSON_MAP[b.id][2]);
const byChapter = new Map();
for (const l of ordered) {
  if (!byChapter.has(l._ctx.chapter)) byChapter.set(l._ctx.chapter, []);
  byChapter.get(l._ctx.chapter).push(l);
}
const lessonByMicroKey = new Map(LESSONS.map(l => [LESSON_MAP[l.id].join('-'), l]));

// Batch 2: remaining micro-topics without a full lesson. One canonical page
// per concept: where a lesson exists the lesson page is canonical and no
// micro-topic page is generated.
const microPages = []; // no micro-topic pages: lesson page is canonical for every micro-topic
for (const m of microPages)
  if (!CORE_NOTES[m.key] || CORE_NOTES[m.key].length < 3)
    throw new Error('micro-topic missing/thin core note: ' + m.key + ' ' + m.microTitle);
{ // slugs: title slug, disambiguated by topic on collision, then by key
  const counts = {};
  for (const m of microPages) counts[slug(m.microTitle)] = (counts[slug(m.microTitle)] || 0) + 1;
  const used = new Set();
  for (const m of microPages) {
    let s = slug(m.microTitle);
    if (counts[s] > 1) s = slug(m.microTitle + ' ' + (slug(m.topicTitle) === s ? m.chapterTitle : m.topicTitle));
    if (used.has(s)) s = s + '-' + m.key;
    if (used.has(s)) throw new Error('micro slug collision: ' + s);
    used.add(s); m.slug = s; m.titleCollision = counts[slug(m.microTitle)] > 1;
  }
}
const microByKeyPage = new Map(microPages.map(m => [m.key, m]));
// Canonical static href (site-root relative) for any micro-topic
const canonicalHrefFor = key => {
  const l = lessonByMicroKey.get(key);
  if (l) return lessonHref(l);
  const m = microByKeyPage.get(key);
  return m ? `micro-topics/${m.slug}/` : null;
};
const canonicalNameFor = key => {
  const l = lessonByMicroKey.get(key);
  return l ? conceptOf(l) : microByKey.get(key).microTitle;
};

const CSS = `body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;color:#1c2733;line-height:1.55;background:#fbfcfe}
header,footer{background:#12284f;color:#fff;padding:14px 20px}header a,footer a{color:#fff;text-decoration:none}
footer{font-size:.85rem;display:flex;gap:16px;flex-wrap:wrap}main{max-width:860px;margin:0 auto;padding:24px 20px 40px}
h1{font-size:1.7rem;line-height:1.2;margin:.2em 0}.crumb{font-size:.85rem;color:#5a6b7d}.crumb a{color:#2456a6}
.meta{color:#43566b}.cta{display:inline-block;background:#2456a6;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600;margin:.2em .4em .2em 0}
h2{margin-top:1.6em;font-size:1.15rem}h3{margin-top:1.2em;font-size:1rem}ul,ol{padding-left:1.2em}li{margin:.25em 0}.pyq{color:#68798c;font-size:.85em}
table{border-collapse:collapse;width:100%;margin:.6em 0}th,td{border:1px solid #cfd8e3;padding:6px 8px;text-align:left;vertical-align:top;font-size:.95em}
dt{font-weight:600;margin-top:.6em}dd{margin:.1em 0 .4em 0}details{margin:.4em 0}summary{cursor:pointer}
.prevnext{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:2em;border-top:1px solid #cfd8e3;padding-top:1em}
/* Lesson data tables and figures: scroll-safe on phones (mirrors app CSS) */
.table-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:16px 0;border:1px solid #cfd8e3;border-radius:12px;background:#fff}
.table-scroll:focus-visible,.fig-scroll:focus-visible{outline:3px solid #c7d4f5;outline-offset:2px}
.table-scroll table{margin:0;min-width:540px}
.data-table{width:100%;min-width:540px;border-collapse:collapse;font-size:14px;line-height:1.5}
.data-table caption{text-align:left;font-weight:700;color:#17335f;padding:12px 14px 6px;font-size:15px}
.data-table th,.data-table td{border:0;border-top:1px solid #cfd8e3;padding:9px 12px;text-align:left;vertical-align:top;overflow-wrap:break-word}
.data-table thead th{background:#eef2fb;border-top:0;font-weight:700}
.data-table tbody th{font-weight:650;background:#fbfcff}
.lesson-fig{margin:22px 0;background:#fff;border:1px solid #cfd8e3;border-radius:16px;padding:18px 18px 12px}
.lesson-fig svg{display:block;width:100%;height:auto}
.lesson-fig figcaption{font-size:14px;color:#43566b;line-height:1.55;margin-top:10px}
.lesson-fig figcaption b{color:#17335f}
.lesson-fig text{fill:#24324a}
.fig-lbl{font-size:13.5px;font-weight:650}
.fig-sm{font-size:11.5px;fill:#43566b}
.fig-num{font-size:14px;font-weight:700;fill:#fff}
.fig-axis{stroke:#9aa7bd;stroke-width:1.5}
@media (max-width:600px){.lesson-fig{padding:12px 8px 8px}.data-table{font-size:13.5px;min-width:500px}.table-scroll table{min-width:500px}.fig-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}.fig-scroll svg{min-width:560px}}`;

function page({title, desc, canonical, body, jsonld, base='../../', ogType='website'}) {
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="UGC NET Psychology">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<meta property="og:image" content="${SITE}/assets/og-image.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="UGC NET Psychology — lessons and previous-year questions">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/assets/og-image.png">
<link rel="icon" href="${base}assets/icons/icon.svg" type="image/svg+xml">
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
</head>
<body>
<header><a href="${base}"><span aria-hidden="true">Ψ</span> <strong>UGC NET Psychology</strong></a></header>
<main>
${body}
</main>
<footer><span aria-hidden="true">Ψ</span> <strong>UGC NET Psychology</strong><a href="${base}about/">About</a><a href="${base}privacy/">Privacy</a><a href="${base}terms/">Terms</a><a href="https://github.com/ankitvrsharma/NET-Psychology/issues/new" target="_blank" rel="noopener">Contact</a></footer>
</body>
</html>
`;
}
const ul = items => `<ul>\n${items.map(i => `<li>${esc(i)}</li>`).join('\n')}\n</ul>`;
const paras = items => items.map(p => `<p>${esc(p)}</p>`).join('\n');

for (const d of ['chapters', 'sitemap', 'lessons', 'about', 'privacy', 'terms']) fs.rmSync(path.join(outDir, d), {recursive: true, force: true});
const urls = [`${SITE}/`];
let topicTotal = 0, microTotal = 0;
const chapterLinks = [];

// --- Chapter hubs (Batch 0, now linking to their lessons) ---
for (const [n, title, desc, pyq, band, topics] of SYLLABUS) {
  const micros = topics.reduce((a, t) => a + t[5].length, 0);
  topicTotal += topics.length; microTotal += micros;
  const dir = path.join(outDir, 'chapters', `${n}-${slug(title)}`);
  fs.mkdirSync(dir, {recursive: true});
  const canonical = `${SITE}/${chapterHref(n, title)}`;
  urls.push(canonical);
  const lessons = byChapter.get(n) || [];
  chapterLinks.push({n, title, href: `../${chapterHref(n, title)}`, topics: topics.length, micros, pyq, lessons});

  const topicHtml = topics.map(([tid, ttitle, texpl, tpyq, , tmicros]) => `
<section>
<h2>${esc(ttitle)}</h2>
<p>${esc(texpl)}</p>
<ul>
${tmicros.map(([mid, mtitle, mpyq]) => {
    const key = `${n}-${tid}-${mid}`;
    const l = lessonByMicroKey.get(key);
    const name = `<a href="../../${canonicalHrefFor(key)}">${esc(mtitle)}</a>`;
    return `<li>${name}${mpyq ? ` <span class="pyq">(${pyqLabel(mpyq)})</span>` : ''}${l ? ' <span class="pyq">· lesson</span>' : ''}</li>`;
  }).join('\n')}
</ul>
</section>`).join('\n');

  const lessonHtml = lessons.length ? `
<section>
<h2>Lessons in this chapter</h2>
<ul>
${lessons.map(l => `<li><a href="../../${lessonHref(l)}">${esc(conceptOf(l))}</a>${l._ctx.pyq ? ` <span class="pyq">(${pyqLabel(l._ctx.pyq)})</span>` : ''}</li>`).join('\n')}
</ul>
</section>` : '';

  const body = `<p class="crumb"><a href="../../">Home</a> &rsaquo; Chapter ${n}</p>
<h1>${esc(title)} — UGC NET Psychology</h1>
<p class="meta">${topics.length} topics &middot; ${micros} micro-topics &middot; ${lessons.length} lessons &middot; ${pyq} mapped previous-year questions</p>
<p>${esc(desc)}</p>
<p><a class="cta" href="../../#learn">Study this chapter in the app</a></p>
${topicHtml}`;
  fs.writeFileSync(path.join(dir, 'index.html'), page({
    title: `${title} — UGC NET Psychology Notes & PYQs`,
    desc: `${firstSentence(desc)} ${topics.length} topics, ${micros} micro-topics, ${lessons.length} lessons and ${pyq} mapped PYQs for UGC NET Psychology Chapter ${n}.`,
    canonical, body,
    jsonld: [{'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
      {'@type':'ListItem',position:1,name:'UGC NET Psychology',item:`${SITE}/`},
      {'@type':'ListItem',position:2,name:title,item:canonical}]},
      {'@context':'https://schema.org','@type':'ItemList',name:`${title} lessons`,itemListElement:lessons.map((l,i)=>({'@type':'ListItem',position:i+1,name:conceptOf(l),url:`${SITE}/${lessonHref(l)}`}))}]
  }));
}

const conceptCounts = new Map();
for (const x of LESSONS) {
  const k = conceptOf(x).toLowerCase();
  conceptCounts.set(k, (conceptCounts.get(k) || 0) + 1);
}
const conceptSet = new Set(conceptCounts.keys());
// --- Lesson pages (Batch 1) ---
let lessonBytes = 0;
for (const l of ordered) {
  const deep = DEEP[l.id], book = BOOK[l.id], ctx = l._ctx;
  const concept = conceptOf(l), subtitle = subtitleOf(l);
  const canonical = `${SITE}/${lessonHref(l)}`;
  urls.push(canonical);
  const conceptClash = (conceptCounts.get(concept.toLowerCase()) || 0) > 1;
  const title = `${concept}${conceptClash && subtitle ? ': ' + subtitle : ''} — UGC NET Psychology | Notes & PYQs`;
  const desc = trunc(`${l.desc} ${ctx.pyq ? `${ctx.pyq} mapped ${ctx.pyq === 1 ? 'PYQ' : 'PYQs'}. ` : ''}Chapter ${ctx.chapter}: ${ctx.chapterTitle}.`, 300);
  const siblings = byChapter.get(ctx.chapter);
  const pos = siblings.indexOf(l);
  const prev = siblings[pos - 1], next = siblings[pos + 1];
  const related = (CONCEPT_LINKS[l.id] || []).map(id => lessonById.get(id)).filter(Boolean);

  const sections = [];
  sections.push(`<h2>Summary</h2>\n<p>${esc(l.sum)}</p>\n<h3>Key takeaways</h3>\n${ul(l.take)}`);
  sections.push(`<h2>Learning objectives</h2>\n${ul(book.obj)}`);
  const ld = LEARN_DEPTH[l.id];
  if (ld) {
    if (ld.hook) sections.push(`<h2>Learn</h2>\n<p>${esc(ld.hook)}</p>`);
    for (const [heading, ...ps] of ld.learn || [])
      sections.push(`<h3>${esc(heading)}</h3>\n${paras(ps)}`);
  }
  const visuals = visualsHTML(l);
  let depthExtra = '';
  if (ld) for (const [heading, ...ps] of ld.depth || [])
    depthExtra += `\n<h3>${esc(heading)}</h3>\n${paras(ps)}`;
  sections.push(`<h2>In depth</h2>\n${paras(book.deep)}${depthExtra}${visuals ? '\n' + visuals : ''}`);
  for (const sec of l.sec) {
    const [heading, secParas, bullets] = sec;
    sections.push(`<h2>${esc(heading)}</h2>\n${paras(secParas || [])}${bullets && bullets.length ? '\n' + ul(bullets) : ''}`);
  }
  sections.push(`<h2>Key definitions</h2>\n<dl>\n${deep.defs.map(([term, def]) => `<dt>${esc(term)}</dt><dd>${esc(def)}</dd>`).join('\n')}\n</dl>`);
  if (deep.studies && deep.studies.length) sections.push(`<h2>Landmark studies</h2>\n` + deep.studies.map(([name, aim, method, finding, conclusion]) =>
    `<h3>${esc(name)}</h3>\n<p><strong>Aim:</strong> ${esc(aim)}</p>\n<p><strong>Method:</strong> ${esc(method)}</p>\n<p><strong>Finding:</strong> ${esc(finding)}</p>\n<p><strong>Conclusion:</strong> ${esc(conclusion)}</p>`).join('\n'));
  if (deep.compare) {
    const c = deep.compare;
    // Two shapes in the data: {t,h,r} with header, or a bare array of rows.
    const rows = Array.isArray(c) ? c : c.r;
    const head = Array.isArray(c) ? '' : `<thead><tr>${c.h.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>\n`;
    const heading = Array.isArray(c) ? 'Distinctions' : `Distinctions: ${esc(c.t)}`;
    const label = Array.isArray(c) ? 'Distinctions' : c.t;
    sections.push(`<h2>${heading}</h2>\n<div class="table-scroll" tabindex="0" role="region" aria-label="${esc(label)}"><table>\n${head}<tbody>\n${rows.map(r => `<tr>${r.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('\n')}\n</tbody>\n</table></div>`);
  }
  sections.push(`<h2>Strengths and limitations</h2>\n<h3>Strengths</h3>\n${ul(l.evS)}\n<h3>Limitations</h3>\n${ul(l.evL)}${deep.evalTip ? `\n<p>${esc(deep.evalTip)}</p>` : ''}`);
  sections.push(`<h2>How NET asks this</h2>\n${ul(l.exam)}\n<h3>Common traps</h3>\n${ul(deep.traps)}`);
  sections.push(`<h2>Worked example</h2>\n<p>${esc(book.work)}</p>\n<h3>Example</h3>\n<p>${esc(l.ex)}</p>`);
  sections.push(`<h2>Common misconception</h2>\n<p>${esc(book.mis)}</p>`);
  sections.push(`<h2>One-minute revision</h2>\n${ul(deep.lines)}${deep.mnem ? `\n<p><strong>Mnemonic:</strong> ${esc(deep.mnem)}</p>` : ''}`);
  if (l.expand) sections.push(`<h2>Go further</h2>\n<p>${esc(l.expand)}</p>`);
  const recall = [];
  if (Array.isArray(l.recall) && l.recall.length === 2) recall.push(l.recall);
  for (const pair of deep.recall2 || []) recall.push(pair);
  if (recall.length) sections.push(`<h2>Active recall: questions and answers</h2>\n` + recall.map(([q, a]) =>
    `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n'));
  const practice = [...(l.quiz || []), ...(deep.quiz2 || [])];
  if (practice.length) sections.push(`<h2>Practice questions</h2>\n<p class="meta">Practice questions written for this site — not previous-year questions.</p>\n<ol>\n` +
    practice.map(([q, opts, ans, why]) =>
      `<li><p>${esc(q)}</p>\n<ol type="A">${opts.map(o => `<li>${esc(o)}</li>`).join('')}</ol>\n<details><summary>Answer</summary><p><strong>${'ABCD'[ans]}. ${esc(opts[ans])}</strong> — ${esc(why)}</p></details></li>`).join('\n') + '\n</ol>');

  const body = `<p class="crumb"><a href="../../">Home</a> &rsaquo; <a href="../../${chapterHref(ctx.chapter, ctx.chapterTitle)}">Chapter ${ctx.chapter}: ${esc(ctx.chapterTitle)}</a> &rsaquo; ${esc(concept)}</p>
<h1>${esc(concept)}</h1>
${subtitle ? `<p class="meta">${esc(subtitle)}</p>\n` : ''}<p class="meta">Chapter ${ctx.chapter} &middot; ${esc(ctx.topicTitle)} &middot; ${esc(ctx.microTitle)} &middot; ${deep.mins || l.mins} min lesson &middot; ${pyqLabel(ctx.pyq)} mapped (${bandLabel(ctx.band).toLowerCase()})</p>
<p>${esc(l.desc)}</p>
<p><a class="cta" href="../../#lesson/${esc(l.id)}">Open this lesson in the app</a>${ctx.pyq ? `<a class="cta" href="../../#pyqs/topic/${ctx.chapter}/${ctx.topicId}">Practise its ${pyqLabel(ctx.pyq)} in the app</a>` : ''}</p>
${sections.join('\n')}
${related.length ? `<h2>Related lessons</h2>\n<ul>\n${related.map(r => `<li><a href="../${lessonSlug(r)}/">${esc(conceptOf(r))}</a></li>`).join('\n')}\n</ul>` : ''}
<nav class="prevnext">
<span>${prev ? `&larr; <a href="../${lessonSlug(prev)}/">${esc(conceptOf(prev))}</a>` : ''}</span>
<span>${next ? `<a href="../${lessonSlug(next)}/">${esc(conceptOf(next))}</a> &rarr;` : ''}</span>
</nav>`;

  const html = page({
    title, desc, canonical, body, ogType: 'article',
    jsonld: [
      {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
        {'@type':'ListItem',position:1,name:'UGC NET Psychology',item:`${SITE}/`},
        {'@type':'ListItem',position:2,name:`Chapter ${ctx.chapter}: ${ctx.chapterTitle}`,item:`${SITE}/${chapterHref(ctx.chapter, ctx.chapterTitle)}`},
        {'@type':'ListItem',position:3,name:concept,item:canonical}]},
      {'@context':'https://schema.org','@type':'Article',headline:concept,description:desc,
        mainEntityOfPage:canonical,url:canonical,keywords:l.kw,
        about:{'@type':'Thing',name:ctx.microTitle},
        author:{'@type':'Organization',name:'UGC NET Psychology'},
        publisher:{'@type':'Organization',name:'UGC NET Psychology'}},
      ...(recall.length ? [{'@context':'https://schema.org','@type':'FAQPage',mainEntity:recall.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))}] : [])
    ]
  });
  const dir = path.join(outDir, 'lessons', lessonSlug(l));
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  lessonBytes += Buffer.byteLength(html);
}


// --- Micro-topic pages (Batch 2: remaining micro-topics, core notes) ---
let microBytes = 0;
const microsByTopic = new Map();
for (const m of allMicros) {
  const k = m.chapter + '-' + m.topicId;
  if (!microsByTopic.has(k)) microsByTopic.set(k, []);
  microsByTopic.get(k).push(m);
}
for (const m of microPages) {
  const note = CORE_NOTES[m.key];
  const canonical = `${SITE}/micro-topics/${m.slug}/`;
  urls.push(canonical);
  const lessonTitleClash = conceptSet.has(m.microTitle.toLowerCase());
  const displayTitle = (m.titleCollision || lessonTitleClash) ? `${m.microTitle} (${m.topicTitle})` : m.microTitle;
  const title = `${displayTitle} — UGC NET Psychology | Notes & PYQs`;
  const desc = trunc(`${note[0]} ${m.pyq ? `${m.pyq} mapped PYQs. ` : 'No mapped PYQs yet. '}Chapter ${m.chapter}: ${m.chapterTitle} — ${m.topicTitle}.`, 300);
  const siblings = microsByTopic.get(m.chapter + '-' + m.topicId);
  const pos = siblings.findIndex(x => x.key === m.key);
  const prev = siblings[pos - 1], next = siblings[pos + 1];
  let related = siblings.filter(x => x.key !== m.key);
  if (!related.length)
    related = allMicros.filter(x => x.chapter === m.chapter && x.key !== m.key)
      .sort((a, b) => b.pyq - a.pyq).slice(0, 6);
  const topicLessons = siblings.filter(x => lessonByMicroKey.has(x.key));

  const bullets = note.slice(1, -2);
  const trap = note[note.length - 2];
  const oneLine = note[note.length - 1];
  const body = `<p class="crumb"><a href="../../">Home</a> &rsaquo; <a href="../../${chapterHref(m.chapter, m.chapterTitle)}">Chapter ${m.chapter}: ${esc(m.chapterTitle)}</a> &rsaquo; ${esc(m.topicTitle)} &rsaquo; ${esc(m.microTitle)}</p>
<h1>${esc(m.microTitle)}</h1>
<p class="meta">Chapter ${m.chapter} &middot; ${esc(m.topicTitle)} &middot; ${pyqLabel(m.pyq)} mapped (${bandLabel(m.band).toLowerCase()})</p>
<p><a class="cta" href="../../#micro/${esc(m.key)}">Open this concept in the app</a>${m.pyq ? `<a class="cta" href="../../#pyqs/topic/${m.chapter}/${m.topicId}">Practise its ${pyqLabel(m.pyq)} in the app</a>` : ''}</p>
<h2>Core note</h2>
<p>${esc(note[0])}</p>
${bullets.length ? ul(bullets) : ''}
<h2>How NET asks this</h2>
<p>${esc(trap)}</p>
<h2>One-line revision</h2>
<p>${esc(oneLine)}</p>
<h2>Where this sits</h2>
<p>${esc(m.topicTitle)} is part of Chapter ${m.chapter}: ${esc(m.chapterTitle)}. ${esc(m.topicExpl || '')}</p>
${topicLessons.length ? `<h2>Lessons in this topic</h2>\n<ul>\n${topicLessons.map(x => `<li><a href="../../${canonicalHrefFor(x.key)}">${esc(canonicalNameFor(x.key))}</a>${x.pyq ? ` <span class="pyq">(${pyqLabel(x.pyq)})</span>` : ''}</li>`).join('\n')}\n</ul>` : ''}
${related.length ? `<h2>Related micro-topics</h2>\n<ul>\n${related.map(x => `<li><a href="../../${canonicalHrefFor(x.key)}">${esc(x.microTitle)}</a>${x.pyq ? ` <span class="pyq">(${pyqLabel(x.pyq)})</span>` : ''}${lessonByMicroKey.has(x.key) ? ' <span class="pyq">· lesson</span>' : ''}</li>`).join('\n')}\n</ul>` : ''}
<nav class="prevnext">
<span>${prev ? `&larr; <a href="../../${canonicalHrefFor(prev.key)}">${esc(prev.microTitle)}</a>` : ''}</span>
<span>${next ? `<a href="../../${canonicalHrefFor(next.key)}">${esc(next.microTitle)}</a> &rarr;` : ''}</span>
</nav>`;

  const html = page({
    title, desc, canonical, body, ogType: 'article',
    jsonld: [
      {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
        {'@type':'ListItem',position:1,name:'UGC NET Psychology',item:`${SITE}/`},
        {'@type':'ListItem',position:2,name:`Chapter ${m.chapter}: ${m.chapterTitle}`,item:`${SITE}/${chapterHref(m.chapter, m.chapterTitle)}`},
        {'@type':'ListItem',position:3,name:m.topicTitle,item:`${SITE}/${chapterHref(m.chapter, m.chapterTitle)}`},
        {'@type':'ListItem',position:4,name:m.microTitle,item:canonical}]},
      {'@context':'https://schema.org','@type':'Article',headline:m.microTitle,description:desc,
        mainEntityOfPage:canonical,url:canonical,
        about:{'@type':'Thing',name:m.microTitle},
        author:{'@type':'Organization',name:'UGC NET Psychology'},
        publisher:{'@type':'Organization',name:'UGC NET Psychology'}}
    ]
  });
  const dir = path.join(outDir, 'micro-topics', m.slug);
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  microBytes += Buffer.byteLength(html);
}


// --- Trust pages from existing in-app copy ---
for (const [slugName, title, descText] of [
  ['about', 'About — UGC NET Psychology', `About UGC NET Psychology: 553 lessons and ${pyqTotal.toLocaleString('en-IN')} PYQs (${pyqMicroMapped.toLocaleString('en-IN')} mapped to micro-topics), how learning works, limits and contact.`],
  ['privacy', 'Privacy Policy — UGC NET Psychology', 'Privacy: optional accounts, local progress storage, Supabase sync, no analytics or tracking cookies.'],
  ['terms', 'Terms of Service — UGC NET Psychology', 'Terms: free independent study resource, accuracy limits, official keys, and contact.'],
]) {
  const start = src.indexOf(`id="view-${slugName}"`);
  if (start < 0) throw new Error('trust view missing: ' + slugName);
  const innerStart = src.indexOf('>', src.indexOf('info-page', start)) + 1;
  const end = src.indexOf('\n  <!-- ', start);
  let body = src.slice(innerStart, end).replace(/\s*<\/div><\/div>\s*$/, '');
  body = body
    .replace(/href="#about"/g, 'href="../about/"')
    .replace(/href="#privacy"/g, 'href="../privacy/"')
    .replace(/href="#terms"/g, 'href="../terms/"')
    .replace(/href="(about|privacy|terms)\/"/g, 'href="../$1/"')
    .replace(/<div class="info-actions">[\s\S]*?<\/div>/, '<p><a class="cta" href="../">Open the app</a><a class="cta" href="../sitemap/">Browse all topics</a></p>')
    .replace(/<button class="link-btn" type="button" data-nav="settings">Study settings<\/button>/g, 'Study settings in the app');

  const aboutFaq = [
    ['What is UGC NET Psychology?', `A free study resource for the NTA UGC NET Psychology paper: ${ordered.length} lessons, one for every micro-topic, and ${pyqTotal.toLocaleString('en-IN')} previous-year questions mapped to the syllabus.`],
    ['Who is it for?', 'Aspirants preparing for UGC NET Psychology who want to learn, recall, revise and practise in one cycle.'],
    ['How does learning work here?', 'Each topic runs Learn, then active recall, then revision at +1, +3 and +7 days, with practice after each revision. A topic is mastered after Revision 3 and its practice.'],
    ['Are the previous-year questions verified?', `All PYQ answers have been verified by Ankit. ${pyqScored.toLocaleString('en-IN')} questions are scored; ${pyqNotScored} flawed questions are not scored and show why.`],
    ['Who maintains it?', 'Ankit Sharma maintains the site. Contact is through the GitHub issues link in the footer.'],
  ];
  const canonical = `${SITE}/${slugName}/`;
  urls.push(canonical);
  const dir = path.join(outDir, slugName);
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'index.html'), page({
    title, desc: descText, canonical, base: '../',
    body: `<p class="crumb"><a href="../">Home</a> &rsaquo; ${esc(title.split(' — ')[0])}</p>\n${body}` + (slugName==='about' ? `\n<h2>Frequently asked questions</h2>\n` + aboutFaq.map(([q,a])=>`<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n') : ''),
    jsonld: slugName==='about' ? [{'@context':'https://schema.org','@type':'AboutPage',name:title,url:canonical},{'@context':'https://schema.org','@type':'FAQPage',mainEntity:aboutFaq.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))}] : {'@context':'https://schema.org','@type':'WebPage',name:title,url:canonical}
  }));
}

// Human HTML sitemap: chapters with topics and every micro-topic nested
const smDir = path.join(outDir, 'sitemap');
fs.mkdirSync(smDir, {recursive: true});
urls.push(`${SITE}/sitemap/`);
fs.writeFileSync(path.join(smDir, 'index.html'), page({
  title: 'Sitemap — UGC NET Psychology',
  desc: `Every chapter hub, all ${ordered.length} lesson pages and ${microPages.length} micro-topic pages on UGC NET Psychology, linked in one place.`,
  canonical: `${SITE}/sitemap/`,
  body: `<p class="crumb"><a href="../">Home</a> &rsaquo; Sitemap</p>
<h1>Sitemap</h1>
<p><a href="../about/">About</a> &middot; <a href="../privacy/">Privacy Policy</a> &middot; <a href="../terms/">Terms of Service</a></p>
<p>Chapter PYQ counts include ${pyqTopicLevel} questions mapped at topic level; micro-topic counts cover the ${pyqMicroMapped.toLocaleString('en-IN')} questions mapped to a micro-topic, of ${pyqTotal.toLocaleString('en-IN')} PYQs in the bank.</p>
${SYLLABUS.map(([n, title, , pyq, , topics]) => {
    const lessons = byChapter.get(n) || [];
    const micros = topics.reduce((a, t) => a + t[5].length, 0);
    return `<h2><a href="../${chapterHref(n, title)}">Chapter ${n}: ${esc(title)}</a> <span class="pyq">(${topics.length} topics, ${micros} micro-topics, ${lessons.length} lessons, ${pyq} PYQs)</span></h2>
${topics.map(([tid, ttitle, , , , tmicros]) => `<h3>${esc(ttitle)}</h3>
<ul>
${tmicros.map(([mid, mtitle, mpyq]) => {
      const key = `${n}-${tid}-${mid}`;
      return `<li><a href="../${canonicalHrefFor(key)}">${esc(mtitle)}</a>${mpyq ? ` <span class="pyq">(${pyqLabel(mpyq)})</span>` : ''}${lessonByMicroKey.has(key) ? ' <span class="pyq">· lesson</span>' : ''}</li>`;
    }).join('\n')}
</ul>`).join('\n')}`;
  }).join('\n')}`,
  base: '../',
  jsonld: {'@context':'https://schema.org','@type':'WebPage',name:'Sitemap',url:`${SITE}/sitemap/`}
}));

// XML sitemap: single file up to 700 URLs, otherwise a sitemap index
// pointing at per-section files (chapters / lessons).
const urlset = list => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${list.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`;
let sitemapFiles = ['sitemap.xml'];
if (urls.length <= 700) {
  fs.writeFileSync(path.join(outDir, 'sitemap.xml'), urlset(urls));
} else {
  const sections = {
    'sitemap-chapters.xml': urls.filter(u => u === `${SITE}/` || u.includes('/chapters/') || u === `${SITE}/sitemap/`),
    'sitemap-lessons.xml': urls.filter(u => u.includes('/lessons/')),
      };
  for (const [file, list] of Object.entries(sections))
    fs.writeFileSync(path.join(outDir, file), urlset(list));
  fs.writeFileSync(path.join(outDir, 'sitemap.xml'),
`<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.keys(sections).map(f => `  <sitemap><loc>${SITE}/${f}</loc></sitemap>`).join('\n')}
</sitemapindex>
`);
  sitemapFiles = ['sitemap.xml', ...Object.keys(sections)];
}

console.log(JSON.stringify({
  chapters: SYLLABUS.length, topics: topicTotal, micros: microTotal,
  lessons: ordered.length, microPages: microPages.length, urls: urls.length,
  lessonsWithVisuals, visualFigs, visualTables,
  lessonBytes, avgLessonBytes: Math.round(lessonBytes / ordered.length),
  microBytes, avgMicroBytes: Math.round(microBytes / microPages.length),
  sitemapFiles, outDir
}, null, 2));
