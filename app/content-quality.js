/**
 * Shared content-quality predicate for build scripts and browser runtime.
 *
 * Keeps syllabus navigation availability (`hasLearningContent`) non-breaking
 * while flagging synthetic prose stubs (`isSyntheticStub` / `assessLearningContent`)
 * for build audit reports and quality governance.
 */
(function (root) {
  'use strict';

  const LESSON_FIELDS = [
    'expert_explanation',
    'detailed_explanation',
    'deep_learning',
    'deep',
    'content_notes',
    'study_notes',
    'application_question',
    'recall_cue',
    'memory_hook',
    'exam_takeaway'
  ];

  const PLACEHOLDER_PATTERN = /(?:source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material)/i;
  const LOWERCASE_STUB_PATTERN = /^[a-z]/;
  const SEMICOLON_CONCAT_PATTERN = /;\s*[^.;]{1,60};\s*/;
  const SOURCE_META_PATTERN = /\b(?:uploaded|supplied)\b/i;

  function extractLessonText(record) {
    if (!record || typeof record !== 'object') return '';
    return LESSON_FIELDS.map(field => {
      const value = record[field];
      if (Array.isArray(value)) {
        return value.map(item => (typeof item === 'object' && item ? JSON.stringify(item) : String(item || ''))).join(' ');
      }
      if (value && typeof value === 'object') return JSON.stringify(value);
      return String(value || '');
    }).join(' ').replace(/\s+/g, ' ').trim();
  }

  function extractPrimaryExplanation(record) {
    if (!record || typeof record !== 'object') return '';
    return String(record.expert_explanation || record.explanation || record.content_notes || '').trim();
  }

  function getStubFlags(record) {
    const primary = extractPrimaryExplanation(record);
    if (!primary) return [];
    const flags = [];
    if (LOWERCASE_STUB_PATTERN.test(primary)) flags.push('lowercase_stub');
    if (SEMICOLON_CONCAT_PATTERN.test(primary)) flags.push('semicolon_concat');
    if (SOURCE_META_PATTERN.test(primary)) flags.push('source_meta_ref');
    return flags;
  }

  function isSyntheticStub(record) {
    return getStubFlags(record).length > 0;
  }

  function hasLearningContent(record) {
    if (!record || typeof record !== 'object') return false;
    if (record.has_learning_content === true) return true;
    if (record.has_learning_content === false) return false;
    const text = extractLessonText(record);
    if (PLACEHOLDER_PATTERN.test(text)) return false;
    return text.length >= 80;
  }

  function assessLearningContent(record) {
    const available = hasLearningContent(record);
    const flags = getStubFlags(record);
    return {
      hasLearningContent: available,
      isSyntheticStub: flags.length > 0,
      flags
    };
  }

  const api = {
    LESSON_FIELDS,
    PLACEHOLDER_PATTERN,
    LOWERCASE_STUB_PATTERN,
    SEMICOLON_CONCAT_PATTERN,
    SOURCE_META_PATTERN,
    extractLessonText,
    extractPrimaryExplanation,
    getStubFlags,
    isSyntheticStub,
    hasLearningContent,
    assessLearningContent
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.NETPSY_CONTENT_QUALITY = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
