import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CONFIG_PATH = path.join(DEFAULT_ROOT, 'data/content-boilerplate-patterns.json');

export function loadBoilerplateConfig(root = DEFAULT_ROOT) {
  const configPath = path.join(root, 'data/content-boilerplate-patterns.json');
  return JSON.parse(readFileSync(configPath, 'utf8'));
}

const DEFAULT_CONFIG = JSON.parse(readFileSync(DEFAULT_CONFIG_PATH, 'utf8'));

function compileAlternation(patterns) {
  return new RegExp('(?:' + patterns.join('|') + ')', 'i');
}

export const PLACEHOLDER_PATTERN = compileAlternation(DEFAULT_CONFIG.placeholder_patterns);
export const META_PIPELINE_PATTERN = compileAlternation(DEFAULT_CONFIG.meta_pipeline_patterns);
export const EDITORIAL_RULE_PARAGRAPH_PATTERN = compileAlternation(DEFAULT_CONFIG.editorial_rule_paragraph_patterns);
export const BOILERPLATE_RECALL_ANSWERS = new Set(
  (DEFAULT_CONFIG.boilerplate_recall_answers || []).map(s => String(s).trim().toLowerCase())
);
export const BOILERPLATE_RECALL_PREFIXES = (DEFAULT_CONFIG.boilerplate_recall_prefixes || []).map(
  s => String(s).trim().toLowerCase()
);

const LESSON_FIELDS = [
  'expert_explanation', 'detailed_explanation', 'deep_learning', 'deep',
  'content_notes', 'study_notes', 'application_question', 'recall_cue',
  'memory_hook', 'exam_takeaway'
];

export function normalizeWhitespace(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function isPlaceholderText(value) {
  const text = normalizeWhitespace(value);
  return Boolean(text) && PLACEHOLDER_PATTERN.test(text);
}

export function isMetaPipelineText(value) {
  const text = normalizeWhitespace(value);
  return Boolean(text) && META_PIPELINE_PATTERN.test(text);
}

export function isEditorialRuleText(value) {
  const text = normalizeWhitespace(value);
  return Boolean(text) && EDITORIAL_RULE_PARAGRAPH_PATTERN.test(text);
}

export function stripEditorialRuleParagraphs(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (isPlaceholderText(trimmed)) return '';
  const paragraphs = trimmed.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n{2,}/);
  const kept = [];
  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;
    if (PLACEHOLDER_PATTERN.test(clean) || EDITORIAL_RULE_PARAGRAPH_PATTERN.test(clean)) continue;
    kept.push(clean);
  }
  return kept.join('\n\n').trim();
}

export function isBoilerplateRecallAnswer(answer, title = '') {
  const text = normalizeWhitespace(answer);
  if (!text) return true;
  const low = text.toLowerCase();
  if (title && low === normalizeWhitespace(title).toLowerCase()) return true;
  if (PLACEHOLDER_PATTERN.test(text) || META_PIPELINE_PATTERN.test(text) || EDITORIAL_RULE_PARAGRAPH_PATTERN.test(text)) {
    return true;
  }
  if (BOILERPLATE_RECALL_ANSWERS.has(low)) return true;
  return BOILERPLATE_RECALL_PREFIXES.some(prefix => low.startsWith(prefix));
}

export function isBoilerplateRecallPrompt(item, title = '') {
  if (!item || typeof item !== 'object') return true;
  const promptText = normalizeWhitespace(item.prompt);
  if (!promptText) return true;
  if (PLACEHOLDER_PATTERN.test(promptText) || META_PIPELINE_PATTERN.test(promptText) || EDITORIAL_RULE_PARAGRAPH_PATTERN.test(promptText)) {
    return true;
  }
  return isBoilerplateRecallAnswer(item.answer, title);
}

export function sanitizeField(value, { allowMetaPipeline = false } = {}) {
  if (typeof value !== 'string') return value;
  const cleaned = stripEditorialRuleParagraphs(value);
  if (!cleaned) return '';
  if (!allowMetaPipeline && META_PIPELINE_PATTERN.test(cleaned)) return '';
  return cleaned;
}

export function sanitizeMicroRecord(record) {
  if (!record || typeof record !== 'object') return record;
  const out = { ...record };
  for (const field of ['explanation', 'expert_explanation', 'content_notes', 'study_notes', 'detailed_explanation', 'deep_learning', 'deep']) {
    if (typeof out[field] === 'string') {
      out[field] = stripEditorialRuleParagraphs(out[field]);
    }
  }
  for (const field of ['distinction', 'exam_takeaway', 'application_question', 'recall_cue', 'memory_hook', 'revision_check', 'revision_cue']) {
    if (typeof out[field] === 'string') {
      out[field] = sanitizeField(out[field], { allowMetaPipeline: false });
    }
  }
  if (typeof out.source_notes === 'string') {
    out.source_notes = sanitizeField(out.source_notes, { allowMetaPipeline: false });
  }
  if (Array.isArray(out.key_points)) {
    out.key_points = out.key_points
      .map(item => (typeof item === 'string' ? stripEditorialRuleParagraphs(item) : item))
      .filter(item => (typeof item === 'string' ? Boolean(item) : Boolean(item)));
  }
  if (Array.isArray(out.inline_nudges)) {
    out.inline_nudges = out.inline_nudges.filter(nudge => {
      if (!nudge || typeof nudge !== 'object') return false;
      const text = normalizeWhitespace(nudge.text);
      return Boolean(text) && !isPlaceholderText(text) && !isMetaPipelineText(text) && !isEditorialRuleText(text);
    });
  }
  return out;
}

export function sanitizeDeepDiveRecord(record) {
  if (!record || typeof record !== 'object') return record;
  const out = { ...record };
  for (const field of ['detailed_explanation', 'deep_learning', 'deep', 'content_notes', 'study_notes', 'distinction', 'exam_takeaway']) {
    if (typeof out[field] === 'string') {
      out[field] = sanitizeField(out[field], { allowMetaPipeline: false });
    }
  }
  return out;
}

export function sanitizeActiveRecallRecord(record) {
  if (!record || typeof record !== 'object') return record;
  const title = String(record.title || '');
  const prompts = Array.isArray(record.prompts)
    ? record.prompts.filter(item => !isBoilerplateRecallPrompt(item, title))
    : [];
  return { ...record, prompts };
}

export function sanitizeRevisionGuidanceRecord(record) {
  if (!record || typeof record !== 'object') return record;
  const out = { ...record };
  for (const field of ['recall_before_review', 'self_check', 'weak_point_prompt', 'rating_instruction', 'recall_first', 'weak_point', 'next_step']) {
    if (typeof out[field] === 'string') {
      out[field] = sanitizeField(out[field], { allowMetaPipeline: false });
    }
  }
  return out;
}

export function hasLearningContent(record) {
  if (!record || typeof record !== 'object') return false;
  if (record.has_learning_content === true) return true;
  if (record.has_learning_content === false) return false;
  const text = LESSON_FIELDS.map(field => {
    const value = record[field];
    if (Array.isArray(value)) {
      return value.map(item => (typeof item === 'object' && item ? JSON.stringify(item) : String(item || ''))).join(' ');
    }
    if (value && typeof value === 'object') return JSON.stringify(value);
    return String(value || '');
  }).join(' ').replace(/\s+/g, ' ').trim();
  if (PLACEHOLDER_PATTERN.test(text)) return false;
  return text.length >= 80;
}
