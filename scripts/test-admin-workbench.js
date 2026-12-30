'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const adminSource = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
const edgeFunctionSource = fs.readFileSync(path.join(root, 'supabase/functions/admin-github-write/index.ts'), 'utf8');

// Verify Edge Function allowlists all 7 content pools and supports read_file + update_verification
for (const expectedPath of [
  'content/microtopics/micro_topics.json',
  'content/deep-dive/deep_dive.json',
  'content/active-recall/active_recall.json',
  'content/revision/revision_guidance.json',
  'content/practice/practice_mcqs.json',
  'content/questions/questions.json',
  'content/quick-learn/quick_cards.json'
]) {
  assert.ok(
    edgeFunctionSource.includes(`'${expectedPath}'`),
    `admin-github-write/index.ts must allowlist ${expectedPath} in CONTENT_EDIT_FILES.`
  );
}
assert.match(edgeFunctionSource, /action === 'read_file'/, 'admin-github-write must support read_file.');
assert.match(edgeFunctionSource, /action === 'update_verification'/, 'admin-github-write must support atomic update_verification.');

// Minimal DOM harness to execute admin.js in strict mode
class MockElement {
  constructor(tag, id = '', classes = [], attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.className = classes.join(' ');
    this.dataset = {};
    this.attributes = { ...attrs };
    this.children = [];
    this.parent = null;
    this.hidden = false;
    this.disabled = false;
    this.value = attrs.value || '';
    this.textContent = '';
    this._innerHTML = '';
    this.listeners = new Map();
    this.onclick = null;
    this.onchange = null;
    this.oninput = null;
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = v;
      }
    }
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      this.dataset[camel] = String(v);
    }
  }
  getAttribute(k) { return this.attributes[k] ?? null; }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  scrollIntoView() {}
  get innerHTML() { return this._innerHTML; }
  set innerHTML(html) {
    this._innerHTML = String(html);
    this.children = parseHtmlChildren(this._innerHTML, this);
  }
  set outerHTML(html) {
    this._innerHTML = String(html);
    this.children = parseHtmlChildren(this._innerHTML, this);
  }
  insertAdjacentHTML(_pos, html) {
    this._innerHTML = String(html) + this._innerHTML;
    this.children = parseHtmlChildren(this._innerHTML, this);
  }
  matches(selector) {
    return selector.split(',').some(sel => matchSimpleSelector(this, sel.trim()));
  }
  closest(selector) {
    let cur = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parent;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = node => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function matchSimpleSelector(el, sel) {
  if (!sel) return false;
  // Support combined selectors like `.admin-editor[data-editor-type="deepDive"]`, `#id`, `.cls`, `[attr="v"]`, `[attr^="v"]`
  let rest = sel;
  const tagMatch = rest.match(/^([a-zA-Z0-9-]+)/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[1].toUpperCase()) return false;
    rest = rest.slice(tagMatch[1].length);
  }
  while (rest.length) {
    if (rest[0] === '#') {
      const m = rest.match(/^#([a-zA-Z0-9_-]+)/);
      if (!m || el.id !== m[1]) return false;
      rest = rest.slice(m[0].length);
    } else if (rest[0] === '.') {
      const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
      if (!m || !el.className.split(/\s+/).includes(m[1])) return false;
      rest = rest.slice(m[0].length);
    } else if (rest[0] === '[') {
      const m = rest.match(/^\[([a-zA-Z0-9_-]+)(?:(\^?)=["']([^"']*)["'])?\]/);
      if (!m) return false;
      const [, attr, op, val] = m;
      const actual = el.attributes[attr];
      if (op === undefined) {
        if (actual === undefined) return false;
      } else if (op === '^') {
        if (typeof actual !== 'string' || !actual.startsWith(val)) return false;
      } else {
        if (actual !== val) return false;
      }
      rest = rest.slice(m[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function parseAttributes(raw) {
  const attrs = {};
  const re = /([a-zA-Z0-9_-]+)(?:="([^"]*)"|='([^']*)')?/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    attrs[m[1]] = m[2] ?? m[3] ?? '';
  }
  return attrs;
}

const HTML_ENTITY_MAP = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'"
};

function decodeEntities(str) {
  return String(str || '').replace(/&(?:amp|lt|gt|quot|#39);/g, match => HTML_ENTITY_MAP[match]);
}

function parseHtmlChildren(html, parent) {
  const stack = [parent];
  const rootChildren = [];
  const voidTags = new Set(['input', 'br', 'hr', 'img', 'meta', 'link']);
  const tagRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = tagRe.exec(html)) !== null) {
    if (m[3]) {
      const top = stack[stack.length - 1];
      if (top && top !== parent) {
        if (top.tagName === 'TEXTAREA') top.value += decodeEntities(m[3]);
        top.textContent += decodeEntities(m[3]);
      }
      continue;
    }
    const rawTag = m[0];
    const tagName = m[1].toLowerCase();
    if (rawTag.startsWith('</')) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tagName === tagName.toUpperCase()) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const attrs = parseAttributes(m[2] || '');
    const classes = attrs.class ? attrs.class.split(/\s+/).filter(Boolean) : [];
    const el = new MockElement(tagName, attrs.id || '', classes, attrs);
    if (Object.prototype.hasOwnProperty.call(attrs, 'hidden')) el.hidden = true;
    if (attrs.value !== undefined) el.value = decodeEntities(attrs.value);
    const curParent = stack[stack.length - 1];
    el.parent = curParent;
    if (curParent === parent) rootChildren.push(el);
    else curParent.children.push(el);
    if (!voidTags.has(tagName) && !rawTag.endsWith('/>')) {
      stack.push(el);
    }
  }
  return rootChildren;
}

async function runTests() {
  const mockData = {
    'data/syllabus-index.json': {
      units: [{ id: 1, title: 'Emergence of Psychology', topics: [{ id: 1, title: 'Indian Foundations', microtopics: [{ id: 1, title: 'Bhagavad Gita' }] }] }]
    },
    'content/microtopics/micro_topics.json': {
      '1-1-1': {
        id: '1-1-1',
        title: 'Bhagavad Gita',
        expert_explanation: 'The Bhagavad Gita emphasizes Karma Yoga, equanimity, and disciplined action without attachment to fruits of action for exam preparation.',
        detailed_explanation: 'Detailed explanation of Karma Yoga and equanimity in Indian psychology.'
      }
    },
    'content/deep-dive/deep_dive.json': {
      '1-1-1': {
        id: '1-1-1',
        title: 'Bhagavad Gita',
        detailed_explanation: 'Deep dive into Karma Yoga, Jnana Yoga, Bhakti Yoga, and equanimity (Samatvam) as core psychological constructs in the Bhagavad Gita.',
        content_notes: 'Key notes on equanimity.'
      }
    },
    'content/active-recall/active_recall.json': {
      '1-1-1': {
        id: '1-1-1',
        title: 'Bhagavad Gita',
        prompts: [{ type: 'FREE RECALL', prompt: 'Define Karma Yoga.', answer: 'Disciplined action without attachment to outcomes.' }]
      }
    },
    'content/revision/revision_guidance.json': {
      '1-1-1': {
        id: '1-1-1',
        title: 'Bhagavad Gita',
        recall_before_review: 'Gita -> Karma Yoga + equanimity',
        self_check: 'Explain how Karma Yoga differs from passive detachment.',
        weak_point_prompt: 'Distinguish Karma Yoga from Jnana Yoga.',
        rating_instruction: 'Rate your recall honestly.'
      }
    },
    'content/practice/practice_mcqs.json': {
      '1-1-1': {
        id: '1-1-1P',
        microtopic_id: '1-1-1',
        title: 'Bhagavad Gita',
        questions: [{
          id: '1-1-1-MCQ-1',
          question: 'Which principle in the Bhagavad Gita emphasizes action without attachment to fruits?',
          options: ['Karma Yoga', 'Hedonism', 'Behaviorism', 'Structuralism'],
          correct_answer: 'Karma Yoga',
          explanation: 'Karma Yoga emphasizes selfless action with equanimity.'
        }]
      }
    },
    'content/questions/questions.json': {
      schema_version: 1,
      pyq: [{
        id: 'June-2012-1',
        type: 'PYQ',
        session: 'June 2012',
        question: 'Which method solves problems using similar past solutions?',
        options: ['Trial and error', 'Analogy', 'Algorithms', 'Heuristics'],
        answer: 1,
        explanation: 'Analogy transfers a solution from a similar previous problem.'
      }],
      practice: []
    },
    'content/quick-learn/quick_cards.json': {
      '1-1-1|CORE IDEA': {
        id: '1-1-1|CORE IDEA',
        unit: 1,
        topic: 1,
        micro: 1,
        angle: 'CORE IDEA',
        title: 'Bhagavad Gita',
        explanation: 'Psychological themes of disciplined action, equanimity, duty, and self-knowledge.'
      }
    },
    'data/verification-state.json': {
      schema_version: 3,
      items: { microtopics: {}, deepDive: {}, activeRecall: {}, revision: {}, practice: {}, questions: {}, quickCards: {} },
      updated_at: ''
    },
    'data/content-enrichment-instructions.json': {
      schema_version: 1, enabled: true, default_instruction: '', user_instruction: '', target_microtopics: []
    }
  };

  // Simulated GitHub main branch state for verification-state.json (while static Pages stays STALE!)
  let githubVerificationState = JSON.parse(JSON.stringify(mockData['data/verification-state.json']));
  const githubCalls = [];
  const feedbackStore = [
    { id: 'fb-1', content_type: 'microtopics', content_id: '1-1-1', category: 'factual_error', note: 'Check equanimity definition.', status: 'open', created_at: '2026-10-01T10:00:00Z', content_version: '1.11.21' },
    { id: 'fb-2', content_type: 'questions', content_id: 'June-2012-1', category: 'wrong_answer', note: 'Verify option B.', status: 'open', created_at: '2026-10-02T10:00:00Z', content_version: '1.11.21' }
  ];

  const adminApp = new MockElement('section', 'adminApp');
  const document = {
    querySelector: sel => sel === '#adminApp' ? adminApp : adminApp.querySelector(sel),
    querySelectorAll: sel => adminApp.querySelectorAll(sel)
  };
  const alerts = [];
  const localStore = new Map();
  const localStorage = {
    getItem: k => localStore.has(k) ? localStore.get(k) : null,
    setItem: (k, v) => localStore.set(k, String(v))
  };

  const githubWrite = async (action, payload = {}) => {
    githubCalls.push({ action, payload });
    if (action === 'health') return { ok: true };
    if (action === 'read_file') {
      assert.equal(payload.path, 'data/verification-state.json');
      return { ok: true, content: JSON.stringify(githubVerificationState) };
    }
    if (action === 'update_verification') {
      // Simulate async latency so rapid sequential clicks test serialization!
      await new Promise(r => setTimeout(r, 5));
      if (payload.status) githubVerificationState.items[payload.bucket][payload.id] = payload.status;
      else delete githubVerificationState.items[payload.bucket][payload.id];
      githubVerificationState.updated_at = new Date().toISOString();
      return { ok: true, state: JSON.parse(JSON.stringify(githubVerificationState)) };
    }
    if (action === 'create_branch') {
      assert.match(payload.branch_name, /^admin-content\/[a-z0-9-]+$/);
      assert.equal(payload.base_ref, 'main');
      return { ok: true, branch: payload.branch_name };
    }
    if (action === 'write_file') {
      return { ok: true };
    }
    if (action === 'create_pull_request') {
      return { ok: true, number: 300 + githubCalls.length, url: 'https://github.com/ankitvrsharma/NET-Psychology/pull/301' };
    }
    throw new Error('Unexpected action: ' + action);
  };

  const windowObj = {
    NETPSY_AUTH: {
      ready: Promise.resolve(),
      getUser: () => ({ id: 'admin-1' }),
      isAdmin: () => true,
      githubWrite,
      listContentFeedback: async (status = 'open') => {
        if (status === 'all') return [...feedbackStore];
        return feedbackStore.filter(r => r.status === status);
      },
      updateContentFeedback: async (id, patch) => {
        const row = feedbackStore.find(r => r.id === id);
        if (row) Object.assign(row, patch);
        return [row];
      }
    }
  };

  const fetch = async (url, opts = {}) => {
    const clean = String(url).replace(/^\.\//, '').split('?')[0];
    if (opts.method === 'HEAD') return { ok: true, status: 200 };
    if (Object.prototype.hasOwnProperty.call(mockData, clean)) {
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(mockData[clean])) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const ctx = vm.createContext({
    window: windowObj,
    document,
    localStorage,
    fetch,
    location: { href: 'https://example.test/admin.html' },
    alert: msg => alerts.push(msg),
    setTimeout,
    clearTimeout,
    console,
    Date,
    Promise,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Math,
    JSON,
    RegExp,
    Error,
    encodeURIComponent
  });

  vm.runInContext(adminSource, ctx, { filename: 'admin.js' });
  await new Promise(r => setTimeout(r, 40));

  const resultsHtml = adminApp.querySelector('#adminResults')?.innerHTML || '';
  const workspaceBarHtml = adminApp.querySelector('#adminWorkspaceBar')?.innerHTML || '';
  assert.equal(alerts.length, 0, 'Dashboard should load with zero alerts/errors: ' + alerts.join('; '));
  assert.ok(resultsHtml.includes('Bhagavad Gita'), 'Micro-topic should render.');
  assert.ok(resultsHtml.includes('QUICK CARD'), 'Quick Learn card should render.');
  assert.ok(resultsHtml.includes('June-2012-1'), 'Question should render.');
  assert.ok(workspaceBarHtml.includes('Learner Error Reports'), 'Learner Error Reports tab should render.');

  // 1. Test 5 rapid sequential verification clicks across different buckets without losing prior clicks
  const microBtn = adminApp.querySelector('.admin-component-review[data-component-review="microtopics"][data-review-value="SATISFACTORY"]');
  const deepBtn = adminApp.querySelector('.admin-component-review[data-component-review="deepDive"][data-review-value="SATISFACTORY"]');
  const recallBtn = adminApp.querySelector('.admin-component-review[data-component-review="activeRecall"][data-review-value="NOT_SATISFACTORY"]');
  const qBtn = adminApp.querySelector('.admin-review[data-type="questions"][data-review="SATISFACTORY"]');
  const qcBtn = adminApp.querySelector('.admin-review[data-type="quickCards"][data-review="SATISFACTORY"]');
  assert.ok(microBtn && deepBtn && recallBtn && qBtn && qcBtn, 'All 5 verification buttons must exist.');

  // Fire all 5 clicks synchronously in rapid succession!
  const p1 = microBtn.onclick();
  const p2 = deepBtn.onclick();
  const p3 = recallBtn.onclick();
  const p4 = qBtn.onclick();
  const p5 = qcBtn.onclick();
  await Promise.all([p1, p2, p3, p4, p5]);

  assert.equal(githubVerificationState.items.microtopics['1-1-1'], 'EXPERT VERIFIED');
  assert.equal(githubVerificationState.items.deepDive['1-1-1'], 'EXPERT VERIFIED');
  assert.equal(githubVerificationState.items.activeRecall['1-1-1'], 'NEEDS_REVISION');
  assert.equal(githubVerificationState.items.questions['June-2012-1'], 'EXPERT VERIFIED');
  assert.equal(githubVerificationState.items.quickCards['1-1-1|CORE IDEA'], 'EXPERT VERIFIED');

  // 2. Test NEEDS_REVISION filtering and Reset filters (must not throw ReferenceError on undeclared `filter`)
  const reviewSelect = adminApp.querySelector('#adminReviewFilter');
  reviewSelect.value = 'NEEDS_REVISION';
  reviewSelect.onchange();
  assert.ok(adminApp.querySelector('#adminResults').innerHTML.includes('1-1-1'), 'NEEDS_REVISION filter must show item with component marked NEEDS_REVISION.');
  assert.ok(!adminApp.querySelector('#adminResults').innerHTML.includes('June-2012-1'), 'NEEDS_REVISION filter must exclude EXPERT VERIFIED question.');

  const resetBtn = adminApp.querySelector('#resetAdminFilters');
  assert.doesNotThrow(() => resetBtn.onclick(), 'Reset filters must not throw ReferenceError.');
  assert.equal(reviewSelect.value, 'ALL', 'Reset filters must reset review filter to ALL.');

  // 3. Test PR-gated edits across ALL 7 content pools
  const expectedPoolFiles = [
    ['microtopics', 'content/microtopics/micro_topics.json'],
    ['deepDive', 'content/deep-dive/deep_dive.json'],
    ['activeRecall', 'content/active-recall/active_recall.json'],
    ['revision', 'content/revision/revision_guidance.json'],
    ['practice', 'content/practice/practice_mcqs.json'],
    ['questions', 'content/questions/questions.json'],
    ['quickCards', 'content/quick-learn/quick_cards.json']
  ];
  for (const [poolType, expectedFile] of expectedPoolFiles) {
    githubCalls.length = 0;
    const editor = adminApp.querySelector(`.admin-editor[data-editor-type="${poolType}"]`);
    assert.ok(editor, `Expected PR-gated editor for pool ${poolType}`);
    const saveBtn = editor.querySelector('.admin-save-content');
    assert.ok(saveBtn, `Expected save button in editor for pool ${poolType}`);
    await saveBtn.onclick();
    const writeCall = githubCalls.find(c => c.action === 'write_file');
    const prCall = githubCalls.find(c => c.action === 'create_pull_request');
    assert.ok(writeCall, `Saving ${poolType} must call write_file.`);
    assert.equal(writeCall.payload.path, expectedFile, `Saving ${poolType} must write to ${expectedFile}.`);
    assert.match(writeCall.payload.branch, /^admin-content\//, `Saving ${poolType} must target an admin-content/* branch.`);
    assert.ok(prCall, `Saving ${poolType} must open a pull request.`);
    assert.ok(adminApp.querySelector('#adminPrBanner').innerHTML.includes('REVIEW PULL REQUEST CREATED'), `PR banner must render after saving ${poolType}.`);
  }

  // 4. Test Learner Error Reports tab: switch tab, resolve a report, dismiss a report
  const fbTab = adminApp.querySelector('[data-admin-tab="feedback"]');
  assert.ok(fbTab, 'Learner Error Reports tab button must exist.');
  fbTab.onclick();
  await new Promise(r => setTimeout(r, 20));
  const fbView = adminApp.querySelector('#adminFeedback');
  assert.ok(fbView.innerHTML.includes('Check equanimity definition.'), 'Open learner report must be listed.');
  const resolveBtn = fbView.querySelector('.admin-fb-status[data-fb-status="resolved"]');
  assert.ok(resolveBtn, 'MARK RESOLVED button must exist.');
  await resolveBtn.onclick();
  assert.equal(feedbackStore[0].status, 'resolved', 'First report must be marked resolved.');
  const dismissBtn = fbView.querySelector('.admin-fb-status[data-fb-status="dismissed"]');
  assert.ok(dismissBtn, 'DISMISS button must exist.');
  await dismissBtn.onclick();
  assert.equal(feedbackStore[1].status, 'dismissed', 'Second report must be marked dismissed.');

  assert.equal(alerts.length, 0, 'No alerts should have been raised during tests: ' + alerts.join('; '));

  // 5. Verify learner verification badge helpers in app/runtime.js and SW adminRead bypass in sw.js
  const runtimeSource = fs.readFileSync(path.join(root, 'app/runtime.js'), 'utf8');
  assert.match(runtimeSource, /fetchJSON\('data\/verification-state\.json'/, 'The learner runtime must lazily fetch data/verification-state.json for verification badges.');
  assert.match(runtimeSource, /loadVerificationState\(\)\.catch\(\(\)=>\{\}\);/, 'loadStudyData must load verification-state.json lazily and fail gracefully when offline or missing.');
  assert.match(runtimeSource, /learnerVerificationTag\('microtopics',k\)/, 'micro() must render learner verification badges.');
  assert.match(runtimeSource, /learnerVerificationTag\('deepDive',k\)/, 'deepDive() must render learner verification badges.');
  assert.match(runtimeSource, /learnerVerificationTag\('activeRecall',k\)/, 'activeRecall() must render learner verification badges.');
  assert.match(runtimeSource, /learnerVerificationTag\('questions',q\.id\)/, 'mcqHTML() must render learner verification badges.');
  assert.match(runtimeSource, /learnerVerificationLabel\('quickCards',quick\.id\)/, 'renderQuickLearn() must render learner verification badges for quickCards.');

  const labelFnMatch = runtimeSource.match(/function learnerVerificationLabel\(type,id\)\{[\s\S]*?\n\}/);
  const tagFnMatch = runtimeSource.match(/function learnerVerificationTag\(type,id\)\{[\s\S]*?\n\}/);
  assert.ok(labelFnMatch && tagFnMatch, 'Expected learnerVerificationLabel and learnerVerificationTag definitions in app/runtime.js.');
  const badgeCtx = {
    VERIFICATION_STATE: {
      schema_version: 3,
      items: {
        microtopics: { '1-1-1': 'EXPERT VERIFIED', '1-1-2': 'VERIFIED', '1-1-3': 'NEEDS_REVISION', '1-1-4': 'AI REVIEWED' },
        questions: { 'Q1': 'EXPERT VERIFIED' },
        quickCards: { '1-1-1|CORE IDEA': 'VERIFIED' }
      }
    },
    esc: s => String(s ?? ''),
    String
  };
  vm.runInNewContext(labelFnMatch[0] + '\n' + tagFnMatch[0], badgeCtx);
  assert.equal(vm.runInNewContext("learnerVerificationLabel('microtopics', '1-1-1')", badgeCtx), 'EXPERT VERIFIED');
  assert.equal(vm.runInNewContext("learnerVerificationLabel('microtopics', '1-1-2')", badgeCtx), 'VERIFIED');
  assert.equal(vm.runInNewContext("learnerVerificationLabel('microtopics', '1-1-3')", badgeCtx), '', 'NEEDS_REVISION must never be exposed to learners.');
  assert.equal(vm.runInNewContext("learnerVerificationLabel('microtopics', '1-1-4')", badgeCtx), '', 'AI REVIEWED must never be exposed to learners.');
  assert.equal(vm.runInNewContext("learnerVerificationLabel('microtopics', '9-9-9')", badgeCtx), '', 'Unverified items must render no label.');
  assert.match(vm.runInNewContext("learnerVerificationTag('questions', 'Q1')", badgeCtx), /learner-verification-badge[^>]*>EXPERT VERIFIED</);
  assert.match(vm.runInNewContext("learnerVerificationTag('quickCards', '1-1-1|CORE IDEA')", badgeCtx), /learner-verification-badge[^>]*>VERIFIED</);
  assert.doesNotMatch(vm.runInNewContext("learnerVerificationTag('microtopics', '1-1-3')", badgeCtx), /NEEDS_REVISION|learner-verification-badge/, 'NEEDS_REVISION must never render a visible learner badge.');

  const swSource = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(swSource, /url\.searchParams\.has\('adminRead'\)/, 'sw.js must bypass cache for adminRead requests.');
  assert.match(swSource, /\b(?:req|request)\.cache\s*===\s*'no-store'/, 'sw.js must bypass cache for no-store requests.');

  console.log('Admin workbench tests passed: 7 pools, quickCards, NEEDS_REVISION filter/reset, 5 rapid verification writes, 7-pool PR editors, Learner Error Reports triage, learner badges, and SW adminRead bypass.');
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
