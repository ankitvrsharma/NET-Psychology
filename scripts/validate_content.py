#!/usr/bin/env python3
"""Deterministic static content and syllabus integrity validator."""
import json
import re
import sys
from collections import defaultdict


from pathlib import Path
from urllib.parse import urlsplit

RELATIVE_HTML_HREF_RE = re.compile(r'^[a-z0-9-]+\.html(?:[?#][^\s"\'<>\\]*)?$', re.IGNORECASE)
UNSAFE_HREF_CHARS_RE = re.compile(r'[\x00-\x1f\x7f\s"\'<>\\]')
RAW_HTML_TAG_RE = re.compile(r'<\s*/?\s*[a-zA-Z!?]')


ROOT = Path(__file__).resolve().parents[1]

# Explicitly reviewed legitimate duplicate explanation pairs across distinct micro-topic IDs.
ALLOWED_DUPLICATE_EXPLANATION_PAIRS = {
    frozenset({"7-19-1", "9-3-7"}),  # Kohlberg's theory of moral development
}

# Explicitly reviewed legitimate cross-topic duplicate micro-topic titles in data/syllabus-index.json.
ALLOWED_DUPLICATE_SYLLABUS_TITLES = {
    "buddhism": frozenset({"1-1-2", "1-12-3"}),
    "humanistic approach": frozenset({"7-2-6", "7-5-4"}),
    "integral yoga": frozenset({"1-1-4", "1-12-5"}),
    "neuroplasticity": frozenset({"4-4-7", "4-5-1"}),
    "psychoanalytical approach": frozenset({"7-2-1", "7-5-1"}),
    "sufism": frozenset({"1-1-3", "1-12-4"}),
    "transpersonal psychology": frozenset({"1-5-7", "7-2-8"}),
}

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into",
    "is", "it", "its", "of", "on", "or", "that", "the", "their", "this", "to",
    "with", "vs", "versus",
}

DEFINITIONAL_VERBS = (
    "is ", "are ", "involves ", "addresses ", "describes ", "refers ",
    "means ", "examines ", "explains ", "encompasses ", "represents ",
)

import zipfile
import xml.etree.ElementTree as ET
LEDGER_PATH = ROOT / "data/pyq-answer-key-ledger.json"
WORKBOOK_PATH = ROOT / "telegram-quiz/data/question_bank.xlsx"
EXPLANATION_PREFIX_RE = re.compile(r"^\s*Correct answer:\s*([A-Da-d])(?:[.)]|\b)(.*)$", re.DOTALL)


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

import clean_pyq_bank as cpb

VERIFICATION_BUCKETS = {
    "microtopics",
    "deepDive",
    "activeRecall",
    "revision",
    "practice",
    "questions",
    "quickCards",
}
MICROTOPIC_BUCKETS = {"microtopics", "deepDive", "activeRecall", "revision", "practice"}
VERIFICATION_STATUSES = {"AI REVIEWED", "EXPERT VERIFIED", "NEEDS_REVISION"}


def validate_verification_state(state, canonical_ids, question_ids, quick_card_ids):
    assert isinstance(state, dict), "verification-state.json: root must be a JSON object"
    assert state.get("schema_version") == 3, (
        f"verification-state.json: expected schema_version 3, got {state.get('schema_version')!r}"
    )
    items = state.get("items")
    assert isinstance(items, dict), "verification-state.json: items must be a JSON object"
    unknown_buckets = sorted(set(items) - VERIFICATION_BUCKETS)
    assert not unknown_buckets, (
        f"verification-state.json: unknown buckets: {', '.join(unknown_buckets)}"
    )
    total_entries = 0
    for bucket, entries in items.items():
        assert isinstance(entries, dict), f"verification-state.json: bucket {bucket} must be an object"
        valid_ids = (
            canonical_ids if bucket in MICROTOPIC_BUCKETS
            else question_ids if bucket == "questions"
            else quick_card_ids
        )
        for item_id, status in entries.items():
            sid = str(item_id)
            assert status in VERIFICATION_STATUSES, (
                f"verification-state.json: invalid status {status!r} for {bucket}:{sid}"
            )
            assert sid in valid_ids, (
                f"verification-state.json: orphaned ID {sid!r} in bucket {bucket}"
            )
            total_entries += 1
    return total_entries


def validate_questions(questions, canonical):
    errors = []
    if not questions:
        errors.append("questions.json: empty question pool")
        return errors, {"unmapped": 0, "bad_mapping": 0, "quarantined": 0, "boilerplate": 0, "verified": 0}

    ids = [q.get("id") for q in questions]
    if not all(ids):
        errors.append("questions: missing question id")
    if len(ids) != len(set(ids)):
        errors.append("questions: duplicate question ids")

    bad_mapping = []
    unmapped = 0
    quarantined = 0
    boilerplate = 0
    verified = 0

    for q in questions:
        qid = str(q.get("id", "<missing>"))
        stem = str(q.get("question", "")).strip()
        opts = q.get("options")
        ans = q.get("answer")
        expl = str(q.get("explanation", "")).strip()
        passage = str(q.get("passage", "")).strip()
        is_quarantined = bool(q.get("quarantined"))

        if not stem:
            errors.append(f"{qid}: empty question stem")
        if not isinstance(opts, list) or len(opts) != 4 or any(not str(o).strip() for o in opts):
            errors.append(f"{qid}: invalid or empty options")
            opts = opts if isinstance(opts, list) else []
        if not isinstance(ans, int) or not (0 <= ans < 4):
            errors.append(f"{qid}: invalid answer index {ans!r}")
        if not expl:
            errors.append(f"{qid}: missing explanation")

        for field_name, value in (
            ("question", stem),
            ("passage", passage),
            ("explanation", expl),
            *[(f"options[{i}]", str(o)) for i, o in enumerate(opts)],
        ):
            if not value:
                continue
            if cpb.PDF_HEADER_RE.search(value) or cpb.CTA_RE.search(value):
                errors.append(f"{qid}.{field_name}: contains PDF header or CTA artifact")
            if field_name != "passage" and cpb.LEAKED_PASSAGE_RE.search(value):
                errors.append(f"{qid}.{field_name}: contains leaked passage tail")
            if cpb.OCR_HYPHEN_SPLIT_RE.search(value):
                errors.append(f"{qid}.{field_name}: contains OCR hyphen-split word")

        if is_quarantined:
            quarantined += 1
            if not str(q.get("quarantine_reason", "")).strip():
                errors.append(f"{qid}: quarantined item must specify quarantine_reason")
        else:
            norm_opts = [re.sub(r"\s+", " ", str(o)).strip().lower() for o in opts]
            if len(norm_opts) == 4 and len(set(norm_opts)) < 4:
                errors.append(f"{qid}: duplicate options detected")
            if (
                qid not in cpb.SELF_CONTAINED_ABOVE_IDS
                and cpb.ABOVE_PASSAGE_REF_RE.search(stem)
                and not passage
            ):
                errors.append(f"{qid}: stem references an above passage/study without a populated passage field")

        status = q.get("explanation_status")
        if status is not None:
            if status not in ("boilerplate", "verified"):
                errors.append(f"{qid}: invalid explanation_status {status!r}")
            elif status == "boilerplate":
                boilerplate += 1
            elif status == "verified":
                verified += 1
                if cpb.is_boilerplate_explanation(expl):
                    errors.append(f"{qid}: explanation_status is 'verified' but explanation matches a boilerplate template")
        elif cpb.is_boilerplate_explanation(expl):
            errors.append(f"{qid}: boilerplate explanation is missing explanation_status='boilerplate'")

        key = (q.get("unit"), q.get("topic"), q.get("micro"))
        if any(v is not None for v in key):
            expected = f"{key[0]}-{key[1]}-{key[2]}"
            if expected not in canonical:
                bad_mapping.append(qid)
        else:
            unmapped += 1

    return errors, {
        "unmapped": unmapped,
        "bad_mapping": len(bad_mapping),
        "quarantined": quarantined,
        "boilerplate": boilerplate,
        "verified": verified,
    }

from scripts.reconcile_pyq_yield import (
    find_invalid_mapping_keys,
    find_override_drift,
    find_yield_mismatches,
)
import clean_pyq_bank as cpb

BOILERPLATE_CONFIG_PATH = ROOT / "data/content-boilerplate-patterns.json"
BASELINE_PATH = ROOT / "data/content-quality-baseline.json"


def load_boilerplate_config(root=ROOT):
    candidate = Path(root) / "data/content-boilerplate-patterns.json"
    path = candidate if candidate.exists() else BOILERPLATE_CONFIG_PATH
    return json.loads(path.read_text(encoding="utf-8"))


_BOILERPLATE_CFG = load_boilerplate_config(ROOT)
PLACEHOLDER_PATTERNS = tuple(_BOILERPLATE_CFG.get("placeholder_patterns") or ())
META_PIPELINE_PATTERNS = tuple(_BOILERPLATE_CFG.get("meta_pipeline_patterns") or ())
EDITORIAL_RULE_PARAGRAPH_PATTERNS = tuple(_BOILERPLATE_CFG.get("editorial_rule_paragraph_patterns") or ())
BOILERPLATE_RECALL_ANSWERS = {
    str(s).strip().lower() for s in (_BOILERPLATE_CFG.get("boilerplate_recall_answers") or ())
}
BOILERPLATE_RECALL_PREFIXES = tuple(
    str(s).strip().lower() for s in (_BOILERPLATE_CFG.get("boilerplate_recall_prefixes") or ())
)
GENERIC_REVISION_CHECKS = {
    str(s).strip().lower() for s in (_BOILERPLATE_CFG.get("generic_revision_checks") or ())
}
GENERIC_EXAM_TAKEAWAYS = {
    str(s).strip().lower() for s in (_BOILERPLATE_CFG.get("generic_exam_takeaways") or ())
}
SCAFFOLD_LABELS = tuple(_BOILERPLATE_CFG.get("scaffold_labels") or ())
RAW_SOURCE_IDS = tuple(_BOILERPLATE_CFG.get("raw_source_ids") or ())

PLACEHOLDER_RE = re.compile(r"(?:" + "|".join(PLACEHOLDER_PATTERNS) + r")", re.IGNORECASE)
META_PIPELINE_RE = re.compile(r"(?:" + "|".join(META_PIPELINE_PATTERNS) + r")", re.IGNORECASE)
EDITORIAL_RULE_RE = re.compile(r"(?:" + "|".join(EDITORIAL_RULE_PARAGRAPH_PATTERNS) + r")", re.IGNORECASE)
SCAFFOLD_HEADING_LINE_RE = re.compile(
    r"^\s*(?:#+\s*)?(?:" + "|".join(re.escape(s) for s in SCAFFOLD_LABELS) + r")\s*:?\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_SRC_TOKEN = r"(?:" + "|".join(re.escape(s) for s in RAW_SOURCE_IDS) + r")"
RAW_SOURCE_FOOTER_LINE_RE = re.compile(
    rf"^\s*(?:[-•]\s*)?{_SRC_TOKEN}(?:\s*[•|,;/]\s*{_SRC_TOKEN})*\s*\.?\s*$",
    re.MULTILINE,
)

CANONICAL_REVISION_FIELDS = (
    "recall_before_review",
    "self_check",
    "weak_point_prompt",
    "rating_instruction",
)
LEGACY_REVISION_KEYS = ("recall_first", "weak_point", "next_step")
LEARNER_TEXT_FIELDS = (
    "explanation",
    "expert_explanation",
    "content_notes",
    "detailed_explanation",
    "deep_learning",
    "deep",
    "study_notes",
    "distinction",
    "exam_takeaway",
)
HARD_ZERO_METRICS = (
    ("microtopics", "scaffold_labels"),
    ("microtopics", "raw_source_id_footers"),
    ("deepDive", "scaffold_labels"),
    ("deepDive", "raw_source_id_footers"),
    ("activeRecall", "scaffold_labels"),
    ("activeRecall", "raw_source_id_footers"),
    ("revisionGuidance", "legacy_schema_records"),
    ("revisionGuidance", "missing_canonical_fields"),
    ("revisionGuidance", "scaffold_labels"),
    ("revisionGuidance", "raw_source_id_footers"),
)


def find_boilerplate_match(text, include_meta_pipeline=True):
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    if not s:
        return None
    m = PLACEHOLDER_RE.search(s)
    if m:
        return m.group(0)
    m = EDITORIAL_RULE_RE.search(s)
    if m:
        return m.group(0)
    if include_meta_pipeline:
        m = META_PIPELINE_RE.search(s)
        if m:
            return m.group(0)
    return None


def is_placeholder_text(text) -> bool:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    return bool(s) and bool(PLACEHOLDER_RE.search(s))


def is_meta_pipeline_text(text) -> bool:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    return bool(s) and bool(META_PIPELINE_RE.search(s))


def is_editorial_rule_text(text) -> bool:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    return bool(s) and bool(EDITORIAL_RULE_RE.search(s))


def has_scaffold_label(text) -> bool:
    return bool(SCAFFOLD_HEADING_LINE_RE.search(str(text or "")))


def has_raw_source_id_footer(text) -> bool:
    return bool(RAW_SOURCE_FOOTER_LINE_RE.search(str(text or "")))


def is_boilerplate_recall_answer(answer, title: str = "") -> bool:
    s = re.sub(r"\s+", " ", str(answer or "")).strip()
    if not s:
        return True
    low = s.lower()
    if title and low == re.sub(r"\s+", " ", str(title)).strip().lower():
        return True
    if PLACEHOLDER_RE.search(s) or META_PIPELINE_RE.search(s) or EDITORIAL_RULE_RE.search(s):
        return True
    if low in BOILERPLATE_RECALL_ANSWERS:
        return True
    return any(low.startswith(prefix) for prefix in BOILERPLATE_RECALL_PREFIXES)


def is_boilerplate_recall_prompt(prompt_obj, title: str = "") -> bool:
    if not isinstance(prompt_obj, dict):
        return True
    ptxt = re.sub(r"\s+", " ", str(prompt_obj.get("prompt") or "")).strip()
    if not ptxt:
        return True
    if PLACEHOLDER_RE.search(ptxt) or META_PIPELINE_RE.search(ptxt) or EDITORIAL_RULE_RE.search(ptxt):
        return True
    return is_boilerplate_recall_answer(prompt_obj.get("answer"), title)


def is_generic_revision_check(text) -> bool:
    s = re.sub(r"\s+", " ", str(text or "")).strip().lower()
    return s in GENERIC_REVISION_CHECKS


def _record_learner_texts(item: dict) -> list[str]:
    texts = []
    for field in LEARNER_TEXT_FIELDS:
        val = item.get(field)
        if isinstance(val, str) and val.strip():
            texts.append(val)
    if isinstance(item.get("key_points"), list):
        for pt in item["key_points"]:
            if isinstance(pt, str) and pt.strip():
                texts.append(pt)
    return texts


def is_record_quarantined(content_type: str, item: dict) -> bool:
    """Return True if a record contains placeholder/quarantined content and should not be published."""
    if not isinstance(item, dict):
        return True
    title = str(item.get("title") or "").strip()

    if content_type == "microtopics":
        has_expl_fields = any(
            f in item for f in ("expert_explanation", "content_notes", "explanation")
        )
        core = " ".join(
            str(item.get(f) or "").strip()
            for f in ("expert_explanation", "content_notes", "explanation")
        ).strip()
        if (has_expl_fields and len(core) < 80) or is_placeholder_text(core):
            return True
        if any(has_scaffold_label(t) or has_raw_source_id_footer(t) for t in _record_learner_texts(item)):
            return True
        return False

    if content_type == "deepDive":
        deep = str(item.get("detailed_explanation") or item.get("deep_learning") or item.get("deep") or "").strip()
        if len(deep) < 80 or is_placeholder_text(deep):
            return True
        if has_scaffold_label(deep) or has_raw_source_id_footer(deep):
            return True
        return False

    if content_type == "activeRecall":
        prompts = item.get("prompts")
        if not isinstance(prompts, list) or not prompts:
            return True
        valid_prompts = [
            p for p in prompts
            if isinstance(p, dict)
            and not is_boilerplate_recall_prompt(p, title)
            and not has_scaffold_label(p.get("prompt"))
            and not has_scaffold_label(p.get("answer"))
            and not has_raw_source_id_footer(p.get("prompt"))
            and not has_raw_source_id_footer(p.get("answer"))
        ]
        return len(valid_prompts) == 0

    if content_type == "revisionGuidance":
        if any(k in item for k in LEGACY_REVISION_KEYS):
            return True
        for field in CANONICAL_REVISION_FIELDS:
            val = str(item.get(field) or "").strip()
            if (
                not val
                or is_placeholder_text(val)
                or is_meta_pipeline_text(val)
                or is_editorial_rule_text(val)
                or has_scaffold_label(val)
                or has_raw_source_id_footer(val)
            ):
                return True
        if is_generic_revision_check(item.get("self_check")):
            return True
        return False

    if content_type == "practice":
        questions = item.get("questions")
        if not isinstance(questions, list) or not questions:
            return True
        return any(
            not isinstance(q, dict)
            or is_placeholder_text(q.get("question"))
            or is_placeholder_text(q.get("explanation"))
            for q in questions
        )

    if content_type == "questions":
        return is_placeholder_text(item.get("question")) or is_placeholder_text(item.get("explanation"))

    if content_type == "quickLearn":
        joined = " ".join(str(v) for v in item.values() if isinstance(v, str))
        return is_placeholder_text(joined)

    return False


def audit_all_pools(root: Path = ROOT) -> tuple[dict, dict]:
    root = Path(root)
    micro = load(root / "content/microtopics/micro_topics.json")
    deep = load(root / "content/deep-dive/deep_dive.json")
    recall = load(root / "content/active-recall/active_recall.json")
    revision = load(root / "content/revision/revision_guidance.json")

    metrics = {
        "microtopics": {
            "placeholder_records": 0,
            "scaffold_labels": 0,
            "raw_source_id_footers": 0,
            "generic_revision_checks": 0,
            "generic_exam_takeaways": 0,
            "empty_key_points": 0,
        },
        "deepDive": {
            "placeholder_records": 0,
            "empty_detailed_explanation": 0,
            "scaffold_labels": 0,
            "raw_source_id_footers": 0,
        },
        "activeRecall": {
            "placeholder_records": 0,
            "boilerplate_prompts": 0,
            "scaffold_labels": 0,
            "raw_source_id_footers": 0,
        },
        "revisionGuidance": {
            "legacy_schema_records": 0,
            "missing_canonical_fields": 0,
            "placeholder_records": 0,
            "generic_self_checks": 0,
            "scaffold_labels": 0,
            "raw_source_id_footers": 0,
        },
    }
    samples: dict[str, list[str]] = {}

    def record_sample(metric_key: str, item_id: str):
        bucket = samples.setdefault(metric_key, [])
        if len(bucket) < 10:
            bucket.append(item_id)

    for mid, item in micro.items():
        if not isinstance(item, dict):
            continue
        texts = _record_learner_texts(item)
        expl = " ".join(str(item.get(f) or "") for f in ("explanation", "expert_explanation", "content_notes"))
        if is_placeholder_text(expl):
            metrics["microtopics"]["placeholder_records"] += 1
            record_sample("microtopics.placeholder_records", mid)
        if any(has_scaffold_label(t) for t in texts):
            metrics["microtopics"]["scaffold_labels"] += 1
            record_sample("microtopics.scaffold_labels", mid)
        if any(has_raw_source_id_footer(t) for t in texts):
            metrics["microtopics"]["raw_source_id_footers"] += 1
            record_sample("microtopics.raw_source_id_footers", mid)
        if is_generic_revision_check(item.get("revision_check")):
            metrics["microtopics"]["generic_revision_checks"] += 1
            record_sample("microtopics.generic_revision_checks", mid)
        if str(item.get("exam_takeaway") or "").strip().lower() in GENERIC_EXAM_TAKEAWAYS:
            metrics["microtopics"]["generic_exam_takeaways"] += 1
            record_sample("microtopics.generic_exam_takeaways", mid)
        if not item.get("key_points"):
            metrics["microtopics"]["empty_key_points"] += 1
            record_sample("microtopics.empty_key_points", mid)

    for mid, item in deep.items():
        if not isinstance(item, dict):
            continue
        texts = _record_learner_texts(item)
        combined = "\n".join(texts)
        if is_placeholder_text(combined):
            metrics["deepDive"]["placeholder_records"] += 1
            record_sample("deepDive.placeholder_records", mid)
        if not str(item.get("detailed_explanation") or "").strip():
            metrics["deepDive"]["empty_detailed_explanation"] += 1
            record_sample("deepDive.empty_detailed_explanation", mid)
        if any(has_scaffold_label(t) for t in texts):
            metrics["deepDive"]["scaffold_labels"] += 1
            record_sample("deepDive.scaffold_labels", mid)
        if any(has_raw_source_id_footer(t) for t in texts):
            metrics["deepDive"]["raw_source_id_footers"] += 1
            record_sample("deepDive.raw_source_id_footers", mid)

    for mid, item in recall.items():
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        prompts = item.get("prompts") or []
        rec_has_placeholder = False
        rec_has_scaffold = False
        rec_has_footer = False
        for p in prompts:
            if not isinstance(p, dict):
                continue
            ptxt = str(p.get("prompt") or "")
            atxt = str(p.get("answer") or "")
            if is_placeholder_text(ptxt) or is_placeholder_text(atxt):
                rec_has_placeholder = True
            if is_boilerplate_recall_prompt(p, title):
                metrics["activeRecall"]["boilerplate_prompts"] += 1
                record_sample("activeRecall.boilerplate_prompts", mid)
            if has_scaffold_label(ptxt) or has_scaffold_label(atxt):
                rec_has_scaffold = True
            if has_raw_source_id_footer(ptxt) or has_raw_source_id_footer(atxt):
                rec_has_footer = True
        if rec_has_placeholder or (prompts and all(is_boilerplate_recall_prompt(p, title) for p in prompts if isinstance(p, dict))):
            metrics["activeRecall"]["placeholder_records"] += 1
            record_sample("activeRecall.placeholder_records", mid)
        if rec_has_scaffold:
            metrics["activeRecall"]["scaffold_labels"] += 1
            record_sample("activeRecall.scaffold_labels", mid)
        if rec_has_footer:
            metrics["activeRecall"]["raw_source_id_footers"] += 1
            record_sample("activeRecall.raw_source_id_footers", mid)

    for mid, item in revision.items():
        if not isinstance(item, dict):
            continue
        if any(k in item for k in LEGACY_REVISION_KEYS):
            metrics["revisionGuidance"]["legacy_schema_records"] += 1
            record_sample("revisionGuidance.legacy_schema_records", mid)
        if any(not str(item.get(k) or "").strip() for k in CANONICAL_REVISION_FIELDS):
            metrics["revisionGuidance"]["missing_canonical_fields"] += 1
            record_sample("revisionGuidance.missing_canonical_fields", mid)
        field_vals = [str(item.get(k) or "") for k in (*CANONICAL_REVISION_FIELDS, *LEGACY_REVISION_KEYS) if k in item]
        if any(is_placeholder_text(v) or is_meta_pipeline_text(v) or is_editorial_rule_text(v) for v in field_vals):
            metrics["revisionGuidance"]["placeholder_records"] += 1
            record_sample("revisionGuidance.placeholder_records", mid)
        if is_generic_revision_check(item.get("self_check")):
            metrics["revisionGuidance"]["generic_self_checks"] += 1
            record_sample("revisionGuidance.generic_self_checks", mid)
        if any(has_scaffold_label(v) for v in field_vals):
            metrics["revisionGuidance"]["scaffold_labels"] += 1
            record_sample("revisionGuidance.scaffold_labels", mid)
        if any(has_raw_source_id_footer(v) for v in field_vals):
            metrics["revisionGuidance"]["raw_source_id_footers"] += 1
            record_sample("revisionGuidance.raw_source_id_footers", mid)

    return metrics, samples


def validate_repository(
    root: Path = ROOT,
    baseline_path: Path | None = None,
    write_baseline: bool = False,
    quiet: bool = False,
) -> tuple[bool, list[str], dict]:
    root = Path(root)
    errors, _ = validate_all(root, verbose=not quiet)
    metrics, samples = audit_all_pools(root)

    syllabus = load(root / "data/syllabus-index.json")
    canonical, _ = build_canonical_metadata(syllabus)

    bpath = Path(baseline_path) if baseline_path else (root / "data/content-quality-baseline.json")
    if write_baseline:
        payload = {
            "schema_version": 1,
            "canonical_microtopics": len(canonical),
            "pools": metrics,
        }
        bpath.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        return not errors, errors, metrics

    baseline = load(bpath) if bpath.exists() else {}
    baseline_pools = baseline.get("pools") if isinstance(baseline, dict) else {}

    for pool_name, metric_name in HARD_ZERO_METRICS:
        actual = int((metrics.get(pool_name) or {}).get(metric_name, 0))
        if actual > 0:
            key = f"{pool_name}.{metric_name}"
            sample_ids = samples.get(key) or []
            suffix = f" (samples: {', '.join(sample_ids[:5])})" if sample_ids else ""
            errors.append(f"Quality gate failed: {key} must be 0, found {actual}{suffix}")

    for pool_name, pool_metrics in metrics.items():
        pool_ceiling = (baseline_pools or {}).get(pool_name) or {}
        for metric_name, actual in pool_metrics.items():
            if (pool_name, metric_name) in HARD_ZERO_METRICS:
                continue
            if metric_name in pool_ceiling:
                ceiling = int(pool_ceiling[metric_name])
                if actual > ceiling:
                    key = f"{pool_name}.{metric_name}"
                    sample_ids = samples.get(key) or []
                    suffix = f" (samples: {', '.join(sample_ids[:5])})" if sample_ids else ""
                    errors.append(
                        f"Quality ratchet regression: {key} = {actual} exceeds baseline ceiling {ceiling}{suffix}"
                    )

    if not quiet:
        print(
            "Multi-pool quality audit: "
            + ", ".join(
                f"{pool}(" + ", ".join(f"{k}={v}" for k, v in vals.items()) + ")"
                for pool, vals in metrics.items()
            )
        )
    return not errors, errors, metrics

VERIFICATION_BUCKETS = {
    "microtopics",
    "deepDive",
    "activeRecall",
    "revision",
    "practice",
    "questions",
    "quickCards",
}
MICROTOPIC_BUCKETS = {"microtopics", "deepDive", "activeRecall", "revision", "practice"}
VERIFICATION_STATUSES = {"AI REVIEWED", "EXPERT VERIFIED", "NEEDS_REVISION"}


def load(path):
    p = Path(path)
    if not p.is_absolute():
        p = ROOT / p
    return json.loads(p.read_text(encoding="utf-8"))


def normalize_text(value):
    return re.sub(r"\s+", " ", str(value or "").strip().lower())

def is_numeric_syllabus_id(value):
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return value > 0
    return isinstance(value, str) and bool(re.fullmatch(r"\d+", value)) and int(value) > 0

def question_category(q, fallback=""):
    raw = str(q.get("questionCategory") or q.get("type") or fallback).strip().lower()
    if raw == "pyq" or "previous year" in raw or "previous-year" in raw:
        return "pyq"
    if raw in ("mcq", "practice", "practice mcq"):
        return "mcq"
    return fallback

def compute_question_counts(questions_raw):
    counts = {}
    if isinstance(questions_raw, list):
        tagged = [(q, question_category(q)) for q in questions_raw]
    else:
        tagged = [
            *[(q, "pyq") for q in questions_raw.get("pyq", [])],
            *[(q, "mcq") for q in questions_raw.get("practice", [])],
        ]
    for q, cat in tagged:
        unit, topic, micro = q.get("unit"), q.get("topic"), q.get("micro")
        if unit is None or topic is None or micro is None:
            continue
        k = f"{unit}-{topic}-{micro}"
        entry = counts.setdefault(k, {"pyq": 0, "mcq": 0, "total": 0})
        if cat == "pyq":
            entry["pyq"] += 1
        elif cat == "mcq":
            entry["mcq"] += 1
        entry["total"] += 1
    def sort_key(item):
        parts = item[0].split("-")
        return tuple(int(p) if p.isdigit() else p for p in parts)
    return dict(sorted(counts.items(), key=sort_key))

write_counts = "--write-counts" in sys.argv[1:]

def validate_practice_pool(practice, canonical):
    assert isinstance(practice, dict), "practice_mcqs.json: expected object/map"
    extra = [k for k in practice if k not in canonical]
    assert not extra, f"practice: non-canonical micro-topic IDs: {len(extra)}"
    mismatched = [k for k in practice if str(practice[k].get("title", "")) != str(canonical[k])]
    assert not mismatched, f"practice: title mismatches: {len(mismatched)}"
    total_mcqs = 0
    for mid, item in practice.items():
        assert isinstance(item, dict), f"practice {mid}: expected object"
        assert str(item.get("id", "")) == mid + "P", f"practice: invalid component id for {mid}"
        assert str(item.get("microtopic_id", "")) == mid, f"practice: invalid microtopic_id for {mid}"
        qs = item.get("questions")
        assert isinstance(qs, list) and len(qs) > 0, f"practice {mid}: questions must be a non-empty list"
        for q in qs:
            assert isinstance(q, dict) and str(q.get("question", "")).strip(), f"practice {mid}: missing question"
            opts = q.get("options")
            assert isinstance(opts, list) and len(opts) == 4 and all(isinstance(o, str) and o.strip() for o in opts), (
                f"practice {mid}: options must contain four non-empty strings"
            )
            correct_answer = q.get("correct_answer")
            assert isinstance(correct_answer, str) and correct_answer.strip() and correct_answer in opts, (
                f"practice {mid}: correct_answer must match one of the options exactly"
            )
            assert isinstance(q.get("explanation"), str) and q["explanation"].strip(), (
                f"practice {mid}: missing explanation"
            )
            total_mcqs += 1
    pct = (len(practice) / len(canonical) * 100.0) if canonical else 0.0
    return len(practice), total_mcqs, pct



def domain_tokens(text):
    words = re.findall(r"[a-z0-9]+", str(text or "").lower())
    return {w for w in words if len(w) >= 3 and w not in STOPWORDS}


def has_domain_token_overlap(title_tokens, explanation_tokens):
    if not title_tokens:
        return True
    if title_tokens & explanation_tokens:
        return True
    # Allow 5-character stem prefix matches for morphological variants (e.g., culture/multiculturalism).
    title_stems = {w[:5] for w in title_tokens if len(w) >= 5}
    exp_stems = {w[:5] for w in explanation_tokens if len(w) >= 5}
    return bool(title_stems & exp_stems)


def build_canonical_metadata(syllabus):
    assert isinstance(syllabus, dict) and isinstance(syllabus.get("units"), list), (
        "syllabus-index.json: invalid units structure"
    )
    canonical = {}
    canonical_meta = {}
    for unit in syllabus["units"]:
        for topic in unit.get("topics", []):
            for micro in topic.get("microtopics", []):
                key = f"{unit['id']}-{topic['id']}-{micro['id']}"
                title = str(micro.get("title", ""))
                canonical[key] = title
                canonical_meta[key] = {
                    "id": key,
                    "unit_id": unit["id"],
                    "unit_title": str(unit.get("title", "")),
                    "topic_id": topic["id"],
                    "topic_title": str(topic.get("title", "")),
                    "micro_id": micro["id"],
                    "title": title,
                }
    return canonical, canonical_meta


def check_duplicate_syllabus_titles(syllabus, allowlist=None):
    allowed = ALLOWED_DUPLICATE_SYLLABUS_TITLES if allowlist is None else allowlist
    by_title = defaultdict(list)
    for unit in syllabus.get("units", []):
        for topic in unit.get("topics", []):
            for micro in topic.get("microtopics", []):
                mid = f"{unit['id']}-{topic['id']}-{micro['id']}"
                norm_title = normalize_text(micro.get("title", ""))
                if norm_title:
                    by_title[norm_title].append((mid, f"{unit['id']}-{topic['id']}", str(topic.get("title", ""))))

    errors = []
    for norm_title, entries in sorted(by_title.items()):
        if len(entries) <= 1:
            continue
        mids = frozenset(entry[0] for entry in entries)
        if allowed.get(norm_title) == mids:
            continue
        details = ", ".join(f"{mid} ({topic_title})" for mid, _, topic_title in entries)
        errors.append(
            f"duplicate_syllabus_title: {norm_title!r} appears in multiple syllabus entries without allowlist: {details}"
        )
    return errors


def check_duplicate_explanations(pool, pool_name, field_names=("expert_explanation", "explanation"), allowlist=None):
    allowed = ALLOWED_DUPLICATE_EXPLANATION_PAIRS if allowlist is None else allowlist
    by_explanation = defaultdict(list)
    for mid, record in pool.items():
        if not isinstance(record, dict):
            continue
        text = ""
        for field in field_names:
            candidate = str(record.get(field, "") or "").strip()
            if candidate:
                text = candidate
                break
        norm = normalize_text(text)
        if norm:
            by_explanation[norm].append(mid)

    errors = []
    for norm, mids in by_explanation.items():
        if len(mids) <= 1:
            continue
        sorted_mids = sorted(mids)
        for i in range(len(sorted_mids)):
            for j in range(i + 1, len(sorted_mids)):
                pair = frozenset({sorted_mids[i], sorted_mids[j]})
                if pair not in allowed:
                    errors.append(
                        f"duplicate_explanation ({pool_name}): {sorted_mids[i]} and {sorted_mids[j]} share identical explanation"
                    )
    return errors


def check_quick_cards_titles(quick, canonical):
    errors = []
    for cid, card in quick.items():
        if not isinstance(card, dict):
            continue
        mid = f"{card.get('unit')}-{card.get('topic')}-{card.get('micro')}"
        if mid not in canonical:
            continue
        actual_title = str(card.get("title", ""))
        expected_title = str(canonical[mid])
        if actual_title != expected_title:
            errors.append(
                f"quick_card_title_mismatch: card {cid!r} ({mid}) has title {actual_title!r}, expected {expected_title!r}"
            )
    return errors


def check_prompt_title_alignment(pool, pool_name, canonical):
    norm_titles = {mid: normalize_text(title) for mid, title in canonical.items()}
    errors = []
    for mid, record in pool.items():
        if mid not in norm_titles or not isinstance(record, dict):
            continue
        own_title = norm_titles[mid]
        if pool_name == "activeRecall":
            texts = [
                str(p.get("prompt", ""))
                for p in (record.get("prompts") or [])
                if isinstance(p, dict)
            ]
        else:
            texts = [
                str(record.get(field, ""))
                for field in ("recall_before_review", "recall_first", "self_check", "weak_point_prompt", "weak_point")
                if record.get(field)
            ]
        joined = normalize_text(" ".join(texts))
        if not joined or (own_title and own_title in joined):
            continue
        for other_mid, other_title in norm_titles.items():
            if other_mid == mid or other_title == own_title or len(other_title) < 10:
                continue
            if other_title in own_title or own_title in other_title:
                continue
            if other_title in joined:
                errors.append(
                    f"prompt_title_mismatch ({pool_name}): {mid} ({canonical[mid]!r}) prompts name "
                    f"different canonical micro-topic {other_mid} ({canonical[other_mid]!r})"
                )
                break
    return errors


def check_explanation_alignment(pool, canonical_meta, pool_name="microtopics", field_names=("expert_explanation", "explanation"), strict_token_overlap=False):
    norm_titles = {mid: normalize_text(meta["title"]) for mid, meta in canonical_meta.items()}
    errors = []
    flags = []
    for mid, record in pool.items():
        if mid not in canonical_meta or not isinstance(record, dict):
            continue
        meta = canonical_meta[mid]
        own_title = norm_titles[mid]
        own_topic = normalize_text(meta["topic_title"])
        text = ""
        for field in field_names:
            candidate = str(record.get(field, "") or "").strip()
            if candidate:
                text = candidate
                break
        if not text:
            continue

        # 1. Opening sentence matching another canonical micro-topic title
        first_sentence = normalize_text(re.split(r"[.!?\n]", text, 1)[0])
        own_title_domain = domain_tokens(meta["title"])
        own_domain = own_title_domain | domain_tokens(meta["topic_title"])
        for other_mid, other_title in norm_titles.items():
            if other_mid == mid or other_title == own_title or len(other_title) < 10:
                continue
            if other_title in own_title or other_title in own_topic:
                continue
            if own_title and own_title in first_sentence:
                continue
            if not first_sentence.startswith(other_title):
                continue
            remainder = first_sentence[len(other_title):]
            if remainder and remainder[0].isalnum():
                continue
            is_multiword = " " in other_title
            other_domain = domain_tokens(other_title)
            starts_definitional = any(remainder.lstrip().startswith(v) for v in DEFINITIONAL_VERBS)
            if is_multiword or (starts_definitional and not (other_domain & own_title_domain)):
                errors.append(
                    f"opening_sentence_title_mismatch ({pool_name}): {mid} ({meta['title']!r}) opening sentence "
                    f"starts with different canonical micro-topic {other_mid} ({canonical_meta[other_mid]['title']!r})"
                )
                break

        # 2. Zero domain-token overlap with own title + parent topic title
        exp_domain = domain_tokens(text)
        if not has_domain_token_overlap(own_domain, exp_domain):
            msg = (
                f"zero_domain_token_overlap ({pool_name}): {mid} ({meta['topic_title']} > {meta['title']!r}) "
                f"explanation shares zero domain tokens with its title and parent topic"
            )
            flags.append(msg)
            if strict_token_overlap:
                errors.append(msg)
    return errors, flags


def validate_all(root=ROOT, verbose=True):
    root = Path(root)
    syllabus = load(root / "data/syllabus-index.json")
    canonical, canonical_meta = build_canonical_metadata(syllabus)

    errors = []
    warnings = []

    errors.extend(check_duplicate_syllabus_titles(syllabus))

    pool_paths = {
        "microtopics": root / "content/microtopics/micro_topics.json",
        "deepDive": root / "content/deep-dive/deep_dive.json",
        "activeRecall": root / "content/active-recall/active_recall.json",
        "revisionGuidance": root / "content/revision/revision_guidance.json",
    }
    loaded_pools = {}
    for name, path in pool_paths.items():
        pool = load(path)
        loaded_pools[name] = pool
        if name == "practice" and not pool:
            if verbose:
                print("practice: 0 entries; empty pool accepted until Practice content is published")
            continue
        missing = [k for k in canonical if k not in pool]
        extra = [k for k in pool if k not in canonical]
        mismatched = [k for k in canonical if k in pool and str(pool[k].get("title", "")) != str(canonical[k])]
        if missing or extra or mismatched:
            errors.append(
                f"{name}: missing={len(missing)} extra={len(extra)} title_mismatches={len(mismatched)}"
            )
        elif verbose:
            print(f"{name}: {len(pool)} entries; OK")

    # Integrity checks across pools
    errors.extend(
        check_duplicate_explanations(
            loaded_pools["microtopics"],
            "microtopics",
            field_names=("expert_explanation", "explanation"),
        )
    )
    errors.extend(
        check_duplicate_explanations(
            loaded_pools["deepDive"],
            "deepDive",
            field_names=("detailed_explanation",),
        )
    )
    errors.extend(check_prompt_title_alignment(loaded_pools["activeRecall"], "activeRecall", canonical))
    errors.extend(check_prompt_title_alignment(loaded_pools["revisionGuidance"], "revisionGuidance", canonical))

    align_errors, align_flags = check_explanation_alignment(
        loaded_pools["microtopics"],
        canonical_meta,
        pool_name="microtopics",
        field_names=("expert_explanation", "explanation"),
        strict_token_overlap=False,
    )
    errors.extend(align_errors)
    warnings.extend(align_flags)

    quick = load(root / "content/quick-learn/quick_cards.json")
    quick_micro_ids = {f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values()}
    stale_quick = [k for k in quick_micro_ids if k not in canonical]
    errors.extend(check_quick_cards_titles(quick, canonical))
    if verbose:
        print(
            f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)} micro-topics; "
            f"stale/non-canonical references: {len(stale_quick)}"
        )

    practice = load(root / "content/practice/practice_mcqs.json")
    if not isinstance(practice, dict):
        errors.append("practice_mcqs.json: expected object/map")
    else:
        practice_missing = [k for k in practice if k not in canonical]
        if practice_missing:
            errors.append(f"practice: non-canonical micro-topic IDs: {len(practice_missing)}")
        for mid, item in practice.items():
            if str(item.get("id", "")) != mid + "P":
                errors.append(f"practice: invalid component id for {mid}")
            if str(item.get("microtopic_id", "")) != mid:
                errors.append(f"practice: invalid microtopic_id for {mid}")
            for q in item.get("questions", []):
                if not isinstance(q, dict) or not str(q.get("question", "")).strip():
                    errors.append(f"practice {mid}: missing question")
                if not isinstance(q.get("options"), list) or len(q["options"]) < 2:
                    errors.append(f"practice {mid}: invalid options")
                if not str(q.get("correct_answer", "")).strip():
                    errors.append(f"practice {mid}: missing correct answer")
                if not str(q.get("explanation", "")).strip():
                    errors.append(f"practice {mid}: missing explanation")
        if verbose:
            print(f"Practice packages: {len(practice)}; OK")

    questions_raw = load(root / "content/questions/questions.json")
    questions = (
        questions_raw
        if isinstance(questions_raw, list)
        else [*questions_raw.get("pyq", []), *questions_raw.get("practice", [])]
    )
    if not questions:
        errors.append("questions.json: empty question pool")
    else:
        ids = [q.get("id") for q in questions]
        if not all(ids):
            errors.append("questions: missing question id")
        if len(ids) != len(set(ids)):
            errors.append("questions: duplicate question ids")
        if not all(isinstance(q.get("options"), list) and len(q["options"]) == 4 for q in questions):
            errors.append("questions: invalid options")
        if not all(isinstance(q.get("answer"), int) and 0 <= q["answer"] < 4 for q in questions):
            errors.append("questions: invalid answer indexes")

        bad_mapping = []
        for q in questions:
            key = (q.get("unit"), q.get("topic"), q.get("micro"))
            if any(v is not None for v in key):
                expected = f"{key[0]}-{key[1]}-{key[2]}"
                if expected not in canonical:
                    bad_mapping.append(q["id"])

        unmapped = sum(any(q.get(k) is None for k in ("unit", "topic", "micro")) for q in questions)
        missing_explanations = sum(not str(q.get("explanation", "")).strip() for q in questions)
        if missing_explanations != 0:
            errors.append(f"questions: missing explanations ({missing_explanations})")
        if verbose:
            print(f"Canonical micro-topics: {len(canonical)}")
            print(f"Questions: {len(questions)}")
            print(f"Unmapped questions: {unmapped}")
            print(f"Non-canonical question mappings: {len(bad_mapping)}")
            print(f"Missing question explanations: {missing_explanations}")
            if warnings:
                print(f"Explanation domain-token flags (informational): {len(warnings)}")

    return errors, warnings

def parse_answer_token(raw):
    text = str(raw or "").strip().upper()
    match = re.fullmatch(r"(?:OPTION\s*)?([ABCD1234])(?:[.)])?", text)
    if not match:
        return None
    token = match.group(1)
    return "ABCD".index(token) if token in "ABCD" else int(token) - 1


def _col_index(cell_ref):
    match = re.match(r"([A-Z]+)", cell_ref or "")
    if not match:
        return 0
    idx = 0
    for ch in match.group(1):
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def load_workbook_pyq_answers(workbook_path=WORKBOOK_PATH):
    """Parse Paper II PYQ answer keys from an XLSX workbook using Python stdlib only."""
    workbook_path = Path(workbook_path)
    assert workbook_path.exists(), f"Missing workbook: {workbook_path}"
    ns = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(workbook_path, "r") as zf:
        names = set(zf.namelist())
        wb_xml = ET.fromstring(zf.read("xl/workbook.xml"))
        rels_xml = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map = {el.attrib["Id"]: el.attrib["Target"] for el in rels_xml}
        sheets = []
        for sheet in wb_xml.findall(".//main:sheet", ns):
            rid = sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
            sheets.append((sheet.attrib["name"], rel_map[rid]))
        assert sheets, "question_bank.xlsx: workbook has no worksheets"
        target = dict(sheets).get("Question Bank", sheets[0][1]).lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target

        shared_strings = []
        if "xl/sharedStrings.xml" in names:
            sst_xml = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst_xml.findall("main:si", ns):
                shared_strings.append(
                    "".join(t.text or "" for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t"))
                )

        sheet_xml = ET.fromstring(zf.read(target))
        rows = []
        for row_el in sheet_xml.findall(".//main:sheetData/main:row", ns):
            row_cells = {}
            for cell in row_el.findall("main:c", ns):
                idx = _col_index(cell.attrib.get("r", ""))
                cell_type = cell.attrib.get("t")
                v_el = cell.find("main:v", ns)
                is_el = cell.find("main:is", ns)
                if cell_type == "s" and v_el is not None and v_el.text is not None:
                    val = shared_strings[int(v_el.text)]
                elif cell_type == "inlineStr" and is_el is not None:
                    val = "".join(
                        t.text or "" for t in is_el.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                    )
                elif v_el is not None and v_el.text is not None:
                    val = v_el.text
                else:
                    val = ""
                row_cells[idx] = val
            if row_cells:
                max_idx = max(row_cells)
                rows.append([row_cells.get(i, "") for i in range(max_idx + 1)])

    assert rows, "question_bank.xlsx: worksheet is empty"
    headers = [str(v).strip() for v in rows[0]]
    paper2 = {}
    for vals in rows[1:]:
        item = dict(zip(headers, vals + [""] * max(0, len(headers) - len(vals))))
        session = re.sub(r"\s+", " ", str(item.get("Exam Session") or item.get("Exam Cycle / Session") or "").strip())
        paper = str(item.get("Paper") or "").strip()
        qno_raw = str(item.get("Q No.") or item.get("Question No.") or item.get("Question Number") or "").strip()
        try:
            qno = str(int(float(qno_raw)))
        except (TypeError, ValueError):
            qno = qno_raw
        ans_raw = str(item.get("Correct Option") or item.get("Answer (as printed in PDF)") or item.get("Answer") or "").strip()
        if paper == "Paper II" and session and qno:
            paper2[(session, qno)] = {
                "answer": parse_answer_token(ans_raw),
                "raw": ans_raw,
            }
    return paper2


def _norm_text(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def check_explanation_consistency(questions):
    """Return errors when an explanation's 'Correct answer: <letter>.' prefix disagrees with options[answer]."""
    errors = []
    for q in questions:
        qid = q.get("id", "<unknown>")
        ans = q.get("answer")
        options = q.get("options") or []
        exp = str(q.get("explanation") or "")
        match = EXPLANATION_PREFIX_RE.match(exp)
        if not match:
            continue
        letter = match.group(1).upper()
        expected_letter = "ABCD"[ans]
        if letter != expected_letter:
            errors.append(f"{qid}: explanation prefix 'Correct answer: {letter}.' disagrees with answer {expected_letter} ({ans})")
            continue
        # Also detect parroted wrong-option text immediately following the prefix.
        tail_norm = _norm_text(match.group(2)[:240])
        if isinstance(options, list) and len(options) == 4:
            correct_norm = _norm_text(options[ans])
            if correct_norm and not tail_norm.startswith(correct_norm[:40]):
                for idx, opt in enumerate(options):
                    if idx == ans:
                        continue
                    other_norm = _norm_text(opt)
                    if other_norm and len(other_norm) >= 12 and tail_norm.startswith(other_norm[:40]):
                        errors.append(
                            f"{qid}: explanation prefix text matches option {'ABCD'[idx]} instead of verified option {expected_letter}"
                        )
                        break
    return errors


def check_pyq_answer_key_parity(pyq_questions, ledger, workbook_answers):
    """Verify 3-way answer-key parity across questions.json, ledger, and question_bank.xlsx."""
    errors = []
    if not isinstance(ledger, dict) or not isinstance(ledger.get("entries"), dict):
        return ["pyq-answer-key-ledger.json: invalid structure (expected object with 'entries' map)"]
    entries = ledger["entries"]
    pyq_ids = {str(q.get("id")) for q in pyq_questions}
    ledger_ids = set(entries.keys())
    missing_in_ledger = sorted(pyq_ids - ledger_ids)
    extra_in_ledger = sorted(ledger_ids - pyq_ids)
    if missing_in_ledger:
        errors.append(f"ledger missing {len(missing_in_ledger)} PYQ(s): {missing_in_ledger[:5]}")
    if extra_in_ledger:
        errors.append(f"ledger has {len(extra_in_ledger)} unknown PYQ(s): {extra_in_ledger[:5]}")

    for q in pyq_questions:
        qid = str(q.get("id"))
        q_ans = q.get("answer")
        entry = entries.get(qid)
        if not isinstance(entry, dict):
            continue
        l_ans = entry.get("answer")
        l_letter = entry.get("answer_letter")
        if not isinstance(l_ans, int) or not (0 <= l_ans < 4):
            errors.append(f"{qid}: invalid ledger answer {l_ans!r}")
            continue
        if l_letter != "ABCD"[l_ans]:
            errors.append(f"{qid}: ledger answer_letter {l_letter!r} does not match answer {l_ans}")
        if not str(entry.get("provenance") or "").strip():
            errors.append(f"{qid}: ledger entry missing provenance")
        if str(entry.get("verification_status") or "").strip() not in {"verified", "reconciled"}:
            errors.append(f"{qid}: ledger entry has invalid verification_status {entry.get('verification_status')!r}")
        if q_ans != l_ans:
            errors.append(f"{qid}: questions.json answer {q_ans} ({'ABCD'[q_ans]}) != ledger answer {l_ans} ({'ABCD'[l_ans]})")

        wb_key = (str(q.get("session") or "").strip(), str(q.get("question_number")))
        wb_row = workbook_answers.get(wb_key)
        if not wb_row:
            errors.append(f"{qid}: missing Paper II row in question_bank.xlsx for {wb_key}")
        elif wb_row["answer"] != l_ans:
            errors.append(
                f"{qid}: question_bank.xlsx answer {wb_row['raw']!r} ({wb_row['answer']}) != ledger answer {l_ans} ({'ABCD'[l_ans]})"
            )
    return errors


def is_safe_quick_learn_href(href):
    if not isinstance(href, str):
        return False
    trimmed = href.strip()
    if not trimmed or trimmed.startswith("//") or UNSAFE_HREF_CHARS_RE.search(trimmed):
        return False
    if trimmed.lower().startswith("https://"):
        parsed = urlsplit(trimmed)
        return parsed.scheme.lower() == "https" and bool(parsed.netloc)
    return bool(RELATIVE_HTML_HREF_RE.match(trimmed))


def has_raw_html_tag(value):
    return bool(RAW_HTML_TAG_RE.search(value))


def validate_quick_learn_entry(entry, label):
    assert isinstance(entry, dict), f"{label}: expected object"
    href = entry.get("href")
    if href is not None:
        assert is_safe_quick_learn_href(href), (
            f"{label}: invalid href {href!r}; must be an https:// URL or relative .html route"
        )
    visual = entry.get("visual")
    if visual is not None:
        assert isinstance(visual, str), f"{label}: visual must be a string or null"
        assert not has_raw_html_tag(visual), f"{label}: visual must not contain raw HTML tags"


def main():
    write_baseline = "--write-baseline" in sys.argv[1:]
    ok, errors, _ = validate_repository(ROOT, write_baseline=write_baseline, quiet=False)

    quick = load("content/quick-learn/quick_cards.json")
    assert isinstance(quick, dict), "quick_cards.json: expected object/map"
    for card_id, card in quick.items():
        validate_quick_learn_entry(card, f"quick_cards.json[{card_id}]")

    home_learning = load("content/home/home-learning.json")
    assert isinstance(home_learning, dict), "home-learning.json: expected object"
    assert isinstance(home_learning.get("quick_learn"), dict), "home-learning.json: missing quick_learn object"
    validate_quick_learn_entry(home_learning["quick_learn"], "home-learning.json[quick_learn]")
    print("homeLearning.quick_learn: OK")

    qstore = load("content/questions/questions.json")
    questions = qstore if isinstance(qstore, list) else [*qstore.get("pyq", []), *qstore.get("practice", [])]

    explanation_errors = check_explanation_consistency(questions)
    if explanation_errors:
        errors.append(
            f"Explanation consistency failed ({len(explanation_errors)} issue(s)): " + "; ".join(explanation_errors[:10])
        )
    else:
        print(f"Explanation prefix consistency: {len(questions)} questions; OK")

    if not ok or errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        raise SystemExit(f"Content validation failed with {len(errors)} error(s).")
    print("All content integrity and multi-pool quality checks passed.")


if __name__ == "__main__":
    main()
