import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const SITE_BASE_URL = 'https://ankitvrsharma.github.io/NET-Psychology/';

export const CORE_SITEMAP_PATHS = [
  '',
  'learn.html',
  'practice.html',
  'revision.html',
  'progress.html',
  'start.html',
  'daily3.html'
];

export function slugify(value) {
  const slug = String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug || 'item';
}

export function unitRelPath(u) {
  return `units/unit-${u.id}-${slugify(u.title)}/`;
}

export function topicRelPath(u, t) {
  return `topics/${u.id}-${t.id}-${slugify(t.title)}/`;
}

export function microRelPath(u, t, m) {
  return `micro-topics/${u.id}-${t.id}-${m.id}-${slugify(m.title)}/`;
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function escXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;'
  }[ch]));
}

function safeJsonLd(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function truncateText(value, maxLen = 160) {
  const text = cleanText(value);
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > Math.floor(maxLen * 0.6) ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

function renderRichText(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  let html = '';
  let list = [];
  const flush = () => {
    if (list.length) {
      html += '<ul>' + list.map(item => `<li>${item}</li>`).join('') + '</ul>';
      list = [];
    }
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (/^###\s+/.test(line)) {
      flush();
      html += `<h3>${esc(line.replace(/^###\s+/, ''))}</h3>`;
      continue;
    }
    if (/^##\s+/.test(line)) {
      flush();
      html += `<h2>${esc(line.replace(/^##\s+/, ''))}</h2>`;
      continue;
    }
    if (/^#\s+/.test(line)) {
      flush();
      html += `<h2>${esc(line.replace(/^#\s+/, ''))}</h2>`;
      continue;
    }
    if (/^[-•]\s+/.test(line)) {
      list.push(esc(line.replace(/^[-•]\s+/, '')));
      continue;
    }
    flush();
    html += `<p>${esc(line)}</p>`;
  }
  flush();
  return html || '<p>Detailed learning content is not available yet.</p>';
}

function unitParts(u) {
  return Array.isArray(u?.parts) ? u.parts : [];
}

function partForTopic(u, t) {
  return unitParts(u).find(p => Array.isArray(p.topic_ids) && p.topic_ids.map(String).includes(String(t?.id))) || null;
}

function countUnitMicros(u) {
  return (u.topics || []).reduce((sum, t) => sum + (t.microtopics || []).length, 0);
}

function buildBreadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url
    }))
  };
}

function buildLearningResourceJsonLd({ name, description, url, educationalLevel = 'Postgraduate', about, isPartOf }) {
  const obj = {
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name,
    description,
    url,
    inLanguage: 'en',
    educationalLevel,
    learningResourceType: 'Study Guide',
    provider: {
      '@type': 'Organization',
      name: 'UGC NET Psychology',
      url: SITE_BASE_URL
    }
  };
  if (about) obj.about = about;
  if (isPartOf) obj.isPartOf = isPartOf;
  return obj;
}

const HTTPS_REDIRECT_SCRIPT = `<script>if(location.protocol==='http:'&&!['localhost','127.0.0.1'].includes(location.hostname))location.replace('https://'+location.host+location.pathname+location.search+location.hash);</script>`;

function renderShell({
  title,
  description,
  canonicalUrl,
  ogType = 'article',
  themeColor = '#12284f',
  bodyAttrs,
  mainId,
  mainHtml,
  jsonLdBlocks,
  includeFeedbackConfig = false,
  releaseVersion = '1.11.21'
}) {
  const base = '../../';
  const ver = esc(releaseVersion);
  const ldScripts = jsonLdBlocks
    .map(block => `<script type="application/ld+json">${safeJsonLd(block)}</script>`)
    .join('');

  return `<!doctype html><html lang="en"><head>` +
    `<meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="theme-color" content="${esc(themeColor)}">` +
    `<title>${esc(title)}</title>` +
    `<meta name="description" content="${esc(description)}">` +
    `<link rel="canonical" href="${esc(canonicalUrl)}">` +
    `<meta property="og:type" content="${esc(ogType)}">` +
    `<meta property="og:site_name" content="UGC NET Psychology">` +
    `<meta property="og:title" content="${esc(title)}">` +
    `<meta property="og:description" content="${esc(description)}">` +
    `<meta property="og:url" content="${esc(canonicalUrl)}">` +
    `<meta name="twitter:card" content="summary">` +
    `<meta name="twitter:title" content="${esc(title)}">` +
    `<meta name="twitter:description" content="${esc(description)}">` +
    `<link rel="manifest" href="${base}manifest.webmanifest">` +
    `<link rel="stylesheet" href="${base}style.css?v=1.0.3">` +
    `<link rel="preload" href="${base}app/runtime.js?v=${ver}" as="script">` +
    `<link rel="preload" href="${base}data/syllabus-index.json?v=${ver}" as="fetch" crossorigin="anonymous">` +
    HTTPS_REDIRECT_SCRIPT +
    ldScripts +
    `</head>` +
    `<body ${bodyAttrs}>` +
    `<header class="topbar"><div class="nav-wrap">` +
    `<a class="brand" href="${base}index.html"><span class="brand-mark">Ψ</span><span>UGC NET <b>Psychology</b></span></a>` +
    `<button class="menu-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="site-navigation">☰</button>` +
    `<nav id="site-navigation">` +
    `<a class="nav-link" data-nav="home" href="${base}index.html">Home</a>` +
    `<a class="nav-link" data-nav="learn" href="${base}learn.html">Learn</a>` +
    `<a class="nav-link" data-nav="practice" href="${base}practice.html">Practice</a>` +
    `<a class="nav-link" data-nav="revision" href="${base}revision.html">Revision</a>` +
    `<a class="nav-link" data-nav="progress" href="${base}progress.html">Progress</a>` +
    `</nav></div></header>` +
    `<main class="shell" id="${esc(mainId)}">${mainHtml}</main>` +
    `<footer>UGC NET Psychology · Learn · Recall · Revise · Practice</footer>` +
    `<script defer src="${base}content-version.js"></script>` +
    (includeFeedbackConfig ? `<script defer src="${base}feedback-config.js?v=1.0.0"></script>` : '') +
    `<script defer src="${base}app/mobile-nav.js?v=1.0.0"></script>` +
    `<script defer src="${base}supabase-config.js?v=${ver}"></script>` +
    `<script defer src="${base}app/supabase-auth.js?v=${ver}"></script>` +
    `<script defer src="${base}app/runtime.js?v=${ver}"></script>` +
    `<script defer src="${base}app/admin-navigation.js?v=${ver}"></script>` +
    `<script defer src="${base}analytics-config.js?v=${ver}"></script>` +
    `<script defer src="${base}app/analytics.js?v=${ver}"></script>` +
    `</body></html>\n`;
}

function buildUnitPageHtml(u, units, index, releaseVersion) {
  const base = '../../';
  const rel = unitRelPath(u);
  const canonicalUrl = SITE_BASE_URL + rel;
  const title = `Unit ${u.id}: ${u.title} — UGC NET Psychology`;
  const descBody = cleanText(u.description) || `Topics and micro-topics in Unit ${u.id}: ${u.title}.`;
  const description = truncateText(`UGC NET Psychology Unit ${u.id}: ${u.title}. ${descBody}`, 165);
  const prev = units[index - 1] || null;
  const next = units[index + 1] || null;
  const totalMicros = countUnitMicros(u);
  const parts = unitParts(u);

  const topicCard = t => {
    const count = (t.microtopics || []).length;
    const href = base + topicRelPath(u, t);
    return `<a class="topic-card" href="${esc(href)}">` +
      `<div class="topic-card-meta"><span class="eyebrow">TOPIC ${esc(t.id)}</span><span class="topic-progress">${count} concepts</span></div>` +
      `<h3>${esc(t.title)}</h3>` +
      `<span class="content-status-badge available">OPEN TOPIC →</span>` +
      `</a>`;
  };

  const topicContent = parts.length
    ? parts.map(part => {
        const partTopics = (u.topics || []).filter(t => Array.isArray(part.topic_ids) && part.topic_ids.map(String).includes(String(t.id)));
        return `<section class="unit-part-section panel">` +
          `<div class="eyebrow">PART ${esc(part.id)}</div>` +
          `<h2>${esc(part.title)}</h2>` +
          `<p>${esc(part.description || 'Focused learning section within this unit.')}</p>` +
          `<div class="topic-grid">${partTopics.map(topicCard).join('')}</div>` +
          `</section>`;
      }).join('')
    : `<div class="topic-grid">${(u.topics || []).map(topicCard).join('')}</div>`;

  const mainHtml =
    `<div class="breadcrumbs"><a href="${base}learn.html">Learn</a><span>›</span><span>Unit ${esc(u.id)}</span></div>` +
    `<section class="page-hero unit-hero">` +
    `<h1>${esc(u.title)}</h1>` +
    `<p>${esc(descBody)}</p>` +
    `<div class="unit-progress"><strong>${totalMicros} concepts</strong>${parts.length ? `<span>${parts.length} parts</span>` : ''}</div>` +
    `</section>` +
    `<div class="unit-navigation">` +
    (prev ? `<a class="unit-nav-prev" href="${esc(base + unitRelPath(prev))}">← Previous</a>` : `<span class="unit-nav-prev disabled">← Previous</span>`) +
    `<a class="unit-nav-all" href="${base}learn.html">All units</a>` +
    (next ? `<a class="unit-nav-next" href="${esc(base + unitRelPath(next))}">Next →</a>` : `<span class="unit-nav-next disabled">Next →</span>`) +
    `</div>` +
    topicContent;

  const jsonLdBlocks = [
    buildLearningResourceJsonLd({
      name: `Unit ${u.id}: ${u.title}`,
      description,
      url: canonicalUrl,
      about: { '@type': 'Thing', name: u.title },
      isPartOf: { '@type': 'Course', name: 'UGC NET Psychology Syllabus', url: SITE_BASE_URL + 'learn.html' }
    }),
    buildBreadcrumbJsonLd([
      { name: 'Home', url: SITE_BASE_URL },
      { name: 'Learn', url: SITE_BASE_URL + 'learn.html' },
      { name: `Unit ${u.id}: ${u.title}`, url: canonicalUrl }
    ])
  ];

  return {
    rel,
    canonicalUrl,
    html: renderShell({
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      themeColor: '#12284f',
      bodyAttrs: `data-page="unit" data-unit="${esc(u.id)}" data-base="${base}" data-static-routes="1"`,
      mainId: 'unitPage',
      mainHtml,
      jsonLdBlocks,
      releaseVersion
    })
  };
}

function buildTopicPageHtml(u, t, topicIndex, microPool, releaseVersion) {
  const base = '../../';
  const rel = topicRelPath(u, t);
  const canonicalUrl = SITE_BASE_URL + rel;
  const title = `${t.title} (Unit ${u.id}, Topic ${t.id}) — UGC NET Psychology`;
  const micros = t.microtopics || [];
  const microSummary = micros.map(m => m.title).slice(0, 5).join(', ');
  const rawExplanation = cleanText(t.explanation) || `Study ${micros.length} micro-topics covering ${microSummary}.`;
  const description = truncateText(`Unit ${u.id}, Topic ${t.id} — ${t.title}: ${rawExplanation}`, 165);
  const part = partForTopic(u, t);
  const unitHref = base + unitRelPath(u);
  const firstMicro = micros[0];
  const prevTopic = (u.topics || [])[topicIndex - 1] || null;
  const nextTopic = (u.topics || [])[topicIndex + 1] || null;

  const microCards = micros.map((ref, idx) => {
    const key = `${u.id}-${t.id}-${ref.id}`;
    const record = microPool[key] || ref;
    const concept = cleanText(record.expert_explanation || record.explanation || record.content_notes || record.title);
    const preview = truncateText(concept, 180);
    const keyPointsCount = Array.isArray(record.key_points) ? record.key_points.length : 0;
    const href = base + microRelPath(u, t, ref);
    return `<a class="micro-card topic-micro-card" href="${esc(href)}">` +
      `<div class="micro-card-top"><span class="micro-index">${String(idx + 1).padStart(2, '0')}</span><span class="status new">NEW</span></div>` +
      `<h3>${esc(ref.title)}</h3>` +
      `<p>${esc(preview)}</p>` +
      `<div class="micro-card-info"><span>${keyPointsCount || 'Key'} key ideas</span></div>` +
      `<span class="link">Start learning <b>→</b></span>` +
      `</a>`;
  }).join('');

  const startButton = firstMicro
    ? `<a class="btn primary" href="${esc(base + microRelPath(u, t, firstMicro))}">Start Learning <span>→</span></a>`
    : `<a class="btn primary" href="${esc(unitHref)}">Back to Unit ${esc(u.id)}</a>`;

  const siblingNav = (prevTopic || nextTopic)
    ? `<div class="unit-navigation">` +
      (prevTopic ? `<a class="unit-nav-prev" href="${esc(base + topicRelPath(u, prevTopic))}">← ${esc(prevTopic.title)}</a>` : `<span class="unit-nav-prev disabled">← Previous Topic</span>`) +
      `<a class="unit-nav-all" href="${esc(unitHref)}">Unit ${esc(u.id)} Topics</a>` +
      (nextTopic ? `<a class="unit-nav-next" href="${esc(base + topicRelPath(u, nextTopic))}">${esc(nextTopic.title)} →</a>` : `<span class="unit-nav-next disabled">Next Topic →</span>`) +
      `</div>`
    : '';

  const mainHtml =
    `<div class="breadcrumbs"><a href="${base}learn.html">Learn</a><span>›</span><a href="${esc(unitHref)}">Unit ${esc(u.id)}</a>` +
    (part ? `<span>›</span><span>Part ${esc(part.id)}</span>` : '') +
    `<span>›</span><span>Topic ${esc(t.id)}</span></div>` +
    `<section class="topic-learning-hero">` +
    `<div class="topic-learning-copy">` +
    `<div class="eyebrow">UNIT ${esc(u.id)}${part ? ` · PART ${esc(part.id)}` : ''} · TOPIC ${esc(t.id)}</div>` +
    `<h1>${esc(t.title)}</h1>` +
    `<p>${esc(rawExplanation)}</p>` +
    `<div class="topic-hero-actions">${startButton}<a class="btn" href="${base}practice.html">Practice Questions</a></div>` +
    `</div>` +
    `<div class="topic-progress-card"><div class="eyebrow">TOPIC SCOPE</div><strong>${micros.length}</strong><div class="topic-progress-stats"><span>${micros.length} micro-topics</span><span>Unit ${esc(u.id)}</span></div></div>` +
    `</section>` +
    `<section class="card topic-notes-card"><div class="eyebrow">TOPIC NOTES</div><div class="notes topic-notes">${esc(t.notes || 'Build the topic map first, then learn each micro-topic.')}</div></section>` +
    `<section class="topic-study-strip"><div><div class="eyebrow">LEARNING PATH</div><h2>Learn → Recall → Revise → Practice</h2></div></section>` +
    `<section class="topic-micro-section">` +
    `<div class="topic-section-head"><div><div class="eyebrow">MICRO-TOPICS</div><h2>${micros.length} concepts to work through</h2><p>Choose one concept at a time, learn it fully, and use your progress to see what you have already worked through.</p></div></div>` +
    `<div class="micro-grid topic-micro-grid">${microCards}</div>` +
    `</section>` +
    siblingNav;

  const jsonLdBlocks = [
    buildLearningResourceJsonLd({
      name: t.title,
      description,
      url: canonicalUrl,
      about: { '@type': 'Thing', name: `${u.title}: ${t.title}` },
      isPartOf: { '@type': 'LearningResource', name: `Unit ${u.id}: ${u.title}`, url: SITE_BASE_URL + unitRelPath(u) }
    }),
    buildBreadcrumbJsonLd([
      { name: 'Home', url: SITE_BASE_URL },
      { name: 'Learn', url: SITE_BASE_URL + 'learn.html' },
      { name: `Unit ${u.id}: ${u.title}`, url: SITE_BASE_URL + unitRelPath(u) },
      { name: t.title, url: canonicalUrl }
    ])
  ];

  return {
    rel,
    canonicalUrl,
    html: renderShell({
      title,
      description,
      canonicalUrl,
      ogType: 'article',
      themeColor: '#102449',
      bodyAttrs: `data-page="topic" data-unit="${esc(u.id)}" data-topic="${esc(t.id)}" data-base="${base}" data-static-routes="1"`,
      mainId: 'topicPage',
      mainHtml,
      jsonLdBlocks,
      releaseVersion
    })
  };
}

function buildMicroPageHtml(item, prevItem, nextItem, microPool, deepPool, releaseVersion) {
  const base = '../../';
  const { u, t, m: ref, k } = item;
  const record = microPool[k] || ref;
  const deepEntry = deepPool[k] || {};
  const rel = microRelPath(u, t, ref);
  const canonicalUrl = SITE_BASE_URL + rel;
  const headingTitle = record.title || ref.title;
  const title = `${headingTitle} — ${t.title} (Unit ${u.id}.${t.id}.${ref.id}) | UGC NET Psychology`;

  const explanation = String(
    record.expert_explanation ||
    record.content_notes ||
    record.study_notes ||
    record.detailed_explanation ||
    record.deep_learning ||
    record.deep ||
    record.explanation ||
    headingTitle
  ).trim();

  const description = truncateText(
    `${headingTitle} (Unit ${u.id}, Topic ${t.id}: ${t.title}) — ${cleanText(explanation)}`,
    165
  );

  const shortNotes = Array.isArray(record.key_points) && record.key_points.length
    ? '<ul>' + record.key_points.map(point => `<li>${esc(point)}</li>`).join('') + '</ul>'
    : renderRichText(String(record.content_notes || record.exam_takeaway || record.memory_hook || 'Short notes are not available for this micro-topic yet.'));

  const understandPrompt = String(
    record.application_question ||
    record.recall_cue ||
    record.exam_takeaway ||
    'Explain the central idea in your own words before checking your recall.'
  ).trim();

  const detailed = String(
    deepEntry.detailed_explanation ||
    deepEntry.deep_learning ||
    deepEntry.deep ||
    record.detailed_explanation ||
    ''
  ).trim();

  const deepContent = detailed
    ? `<details class="micro-support-details" open><summary>Open detailed explanation</summary><div class="micro-deep-dive-copy">${renderRichText(detailed)}</div></details>`
    : `<p class="micro-support-empty">A separate detailed explanation has not been published for this micro-topic yet.</p>`;

  const unitHref = base + unitRelPath(u);
  const topicHref = base + topicRelPath(u, t);
  const recallHref = `${base}active-recall.html?unit=${encodeURIComponent(u.id)}&topic=${encodeURIComponent(t.id)}&micro=${encodeURIComponent(ref.id)}`;
  const prevHref = prevItem ? base + microRelPath(prevItem.u, prevItem.t, prevItem.m) : null;
  const nextHref = nextItem ? base + microRelPath(nextItem.u, nextItem.t, nextItem.m) : `${base}learn.html`;

  const mainHtml =
    `<section class="micro-learn-page">` +
    `<div class="micro-breadcrumb"><a href="${base}learn.html">Learn</a><span>›</span><a href="${esc(unitHref)}">Unit ${esc(u.id)}</a><span>›</span><a href="${esc(topicHref)}">${esc(t.title)}</a></div>` +
    `<header class="micro-learn-header"><div class="eyebrow">MICRO-TOPIC · UNIT ${esc(u.id)} · TOPIC ${esc(t.id)}</div><h1>${esc(headingTitle)}</h1><p class="micro-parent"><a href="${esc(topicHref)}">${esc(t.title)}</a> · <a href="${esc(unitHref)}">${esc(u.title)}</a></p></header>` +
    `<article class="micro-deep-dive-content"><div class="micro-deep-dive-copy">${renderRichText(explanation)}</div></article>` +
    `<section class="micro-support-grid" aria-label="Micro-topic learning support">` +
      `<article class="micro-support-card"><div class="eyebrow">01 · CONSOLIDATE</div><h2>Short Notes</h2><div class="micro-support-copy">${shortNotes}</div></article>` +
      `<article class="micro-support-card"><div class="eyebrow">02 · SELF-CHECK</div><h2>I Understand</h2><div class="micro-support-copy">${renderRichText(understandPrompt)}</div><p class="micro-support-hint">Try explaining the idea without looking at the explanation.</p><a class="btn primary" href="${esc(recallHref)}">CHECK MY RECALL →</a></article>` +
      `<article class="micro-support-card"><div class="eyebrow">03 · GO DEEPER</div><h2>Detailed Explanation</h2>${deepContent}</article>` +
    `</section>` +
    `<section class="micro-learning-next-links" aria-label="Micro-topic next steps">` +
      `<a class="micro-learning-next-link primary" href="${esc(recallHref)}"><span>CHECK ACTIVE RECALL</span><b>→</b></a>` +
      (prevHref ? `<a class="micro-learning-next-link" href="${esc(prevHref)}"><span>PREVIOUS: ${esc(prevItem.m.title)}</span><b>←</b></a>` : '') +
      `<a class="micro-learning-next-link" href="${esc(nextHref)}"><span>${nextItem ? 'NEXT MICRO-TOPIC' : 'BACK TO LEARN'}</span><b>→</b></a>` +
    `</section>` +
    `</section>`;

  const jsonLdBlocks = [
    buildLearningResourceJsonLd({
      name: headingTitle,
      description,
      url: canonicalUrl,
      about: { '@type': 'Thing', name: `${u.title} — ${t.title}` },
      isPartOf: { '@type': 'LearningResource', name: t.title, url: SITE_BASE_URL + topicRelPath(u, t) }
    }),
    buildBreadcrumbJsonLd([
      { name: 'Home', url: SITE_BASE_URL },
      { name: 'Learn', url: SITE_BASE_URL + 'learn.html' },
      { name: `Unit ${u.id}: ${u.title}`, url: SITE_BASE_URL + unitRelPath(u) },
      { name: t.title, url: SITE_BASE_URL + topicRelPath(u, t) },
      { name: headingTitle, url: canonicalUrl }
    ])
  ];

  return {
    rel,
    canonicalUrl,
    html: renderShell({
      title,
      description,
      canonicalUrl,
      ogType: 'article',
      themeColor: '#102449',
      bodyAttrs: `data-page="microtopic" data-unit="${esc(u.id)}" data-topic="${esc(t.id)}" data-micro="${esc(ref.id)}" data-base="${base}" data-static-routes="1"`,
      mainId: 'microPage',
      mainHtml,
      jsonLdBlocks,
      includeFeedbackConfig: true,
      releaseVersion
    })
  };
}

function buildStaticUnitCardsHtml(units) {
  return units.map(u => {
    const total = countUnitMicros(u);
    const href = unitRelPath(u);
    return `<a class="learn-unit-card" href="${esc(href)}">` +
      `<div class="learn-unit-top"><span class="eyebrow">UNIT ${String(u.id).padStart(2, '0')}</span></div>` +
      `<h2>${esc(u.title)}</h2>` +
      `<div class="learn-unit-progress"><div><span>${total} concepts across ${(u.topics || []).length} topics</span><b>OPEN →</b></div></div>` +
      `</a>`;
  }).join('');
}

async function injectUnitLinksIntoLearnHtml(outDir, units) {
  const filePath = join(outDir, 'learn.html');
  let html = await readFile(filePath, 'utf8');
  if (!html.includes('data-static-routes="1"')) {
    html = html.replace(/<body\b([^>]*)>/i, '<body$1 data-static-routes="1">');
  }
  const unitCards = buildStaticUnitCardsHtml(units);
  html = html.replace(
    /<div id="learnUnits" class="learn-unit-grid">[\s\S]*?<\/div>/i,
    `<div id="learnUnits" class="learn-unit-grid">${unitCards}</div>`
  );
  await writeFile(filePath, html, 'utf8');
}

async function injectUnitLinksIntoIndexHtml(outDir, units) {
  const filePath = join(outDir, 'index.html');
  let html = await readFile(filePath, 'utf8');
  if (!html.includes('data-static-routes="1"')) {
    html = html.replace(/<body\b([^>]*)>/i, '<body$1 data-static-routes="1">');
  }
  const unitCards = buildStaticUnitCardsHtml(units);
  const syllabusSection =
    `<section id="syllabusUnits" class="section learn-units-section" aria-label="UGC NET Psychology syllabus units">` +
    `<div class="section-head"><div><div class="eyebrow">FULL SYLLABUS</div><h2>Explore all 10 UGC NET Psychology units</h2></div></div>` +
    `<div class="learn-unit-grid">${unitCards}</div>` +
    `</section>`;
  if (html.includes('id="syllabusUnits"')) {
    html = html.replace(/<section id="syllabusUnits"[\s\S]*?<\/section>/i, syllabusSection);
  } else {
    html = html.replace(/<\/main>/i, `${syllabusSection}</main>`);
  }
  await writeFile(filePath, html, 'utf8');
}

async function writeSitemap(outDir, urls) {
  const uniqueUrls = Array.from(new Set(urls));
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...uniqueUrls.map(url => `  <url><loc>${escXml(url)}</loc></url>`),
    '</urlset>',
    ''
  ].join('\n');
  await writeFile(join(outDir, 'sitemap.xml'), xml, 'utf8');
  return uniqueUrls.length;
}

export async function generateStaticPages({ root = process.cwd(), out = join(root, 'www') } = {}) {
  const [syllabusRaw, microRaw, deepRaw, contentVersionRaw] = await Promise.all([
    readFile(join(root, 'data/syllabus-index.json'), 'utf8'),
    readFile(join(root, 'content/microtopics/micro_topics.json'), 'utf8'),
    readFile(join(root, 'content/deep-dive/deep_dive.json'), 'utf8'),
    readFile(join(root, 'content-version.js'), 'utf8')
  ]);

  const releaseVersion = contentVersionRaw.match(/window\.NETPSY_DATA_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]/)?.[1] || '1.11.21';
  const syllabus = JSON.parse(syllabusRaw);
  const microPool = JSON.parse(microRaw);
  const deepPool = JSON.parse(deepRaw);
  const units = syllabus.units || [];

  const flatMicros = units.flatMap(u =>
    (u.topics || []).flatMap(t =>
      (t.microtopics || []).map(m => ({ u, t, m, k: `${u.id}-${t.id}-${m.id}` }))
    )
  );

  const sitemapUrls = CORE_SITEMAP_PATHS.map(p => SITE_BASE_URL + p);
  const writeTasks = [];

  let unitCount = 0;
  let topicCount = 0;
  let microCount = 0;

  for (let uIdx = 0; uIdx < units.length; uIdx++) {
    const u = units[uIdx];
    const unitPage = buildUnitPageHtml(u, units, uIdx, releaseVersion);
    sitemapUrls.push(unitPage.canonicalUrl);
    unitCount++;
    writeTasks.push(async () => {
      const dir = join(out, unitPage.rel);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'index.html'), unitPage.html, 'utf8');
    });

    const topics = u.topics || [];
    for (let tIdx = 0; tIdx < topics.length; tIdx++) {
      const t = topics[tIdx];
      const topicPage = buildTopicPageHtml(u, t, tIdx, microPool, releaseVersion);
      sitemapUrls.push(topicPage.canonicalUrl);
      topicCount++;
      writeTasks.push(async () => {
        const dir = join(out, topicPage.rel);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'index.html'), topicPage.html, 'utf8');
      });
    }
  }

  for (let i = 0; i < flatMicros.length; i++) {
    const item = flatMicros[i];
    const prevItem = flatMicros[i - 1] || null;
    const nextItem = flatMicros[i + 1] || null;
    const microPage = buildMicroPageHtml(item, prevItem, nextItem, microPool, deepPool, releaseVersion);
    sitemapUrls.push(microPage.canonicalUrl);
    microCount++;
    writeTasks.push(async () => {
      const dir = join(out, microPage.rel);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'index.html'), microPage.html, 'utf8');
    });
  }

  // Write generated pages in bounded batches to avoid EMFILE
  const BATCH_SIZE = 50;
  for (let i = 0; i < writeTasks.length; i += BATCH_SIZE) {
    await Promise.all(writeTasks.slice(i, i + BATCH_SIZE).map(fn => fn()));
  }

  await Promise.all([
    injectUnitLinksIntoLearnHtml(out, units),
    injectUnitLinksIntoIndexHtml(out, units)
  ]);

  const sitemapCount = await writeSitemap(out, sitemapUrls);

  return {
    unitCount,
    topicCount,
    microCount,
    totalStaticPages: unitCount + topicCount + microCount,
    sitemapCount
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const summary = await generateStaticPages();
  console.log(
    `Generated ${summary.totalStaticPages} static syllabus pages ` +
    `(${summary.unitCount} units, ${summary.topicCount} topics, ${summary.microCount} micro-topics) ` +
    `and ${summary.sitemapCount} sitemap URLs in www/`
  );
}
