#!/usr/bin/env python3
"""Unified multi-pool structural and quality validator with baseline ratchet."""
from pathlib import Path
import argparse
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
BASELINE_PATH = ROOT / "data/content-quality-baseline.json"

RAW_SOURCE_IDS = (
    "powerwithin",
    "ciccarelli-white",
    "baron-misra",
    "self-teaching-guide",
    "kaplan-ap",
    "chromeias-personality",
    "simply-psychology",
)
_SRC_TOKEN = r"(?:" + "|".join(re.escape(s) for s in RAW_SOURCE_IDS) + r")"
RAW_SOURCE_FOOTER_LINE_RE = re.compile(
    rf"^\s*(?:[-•]\s*)?{_SRC_TOKEN}(?:\s*[•|,;/]\s*{_SRC_TOKEN})*\s*\.?\s*$",
    re.M,
)
SCAFFOLD_HEADING_LINE_RE = re.compile(
    r"^\s*(?:#+\s*)?(?:ACADEMIC CORE|MICRO-TOPIC MAP|SOURCE BASIS|EXAM USE)\s*:?\s*$",
    re.I | re.M,
)
PLACEHOLDER_RE = re.compile(
    r"source-grounded UGC NET Psychology micro-topic|"
    r"Identify its defining construct|"
    r"application/context|"
    r"Use source terminology and do not infer beyond the study material",
    re.I,
)
GENERIC_REVISION_CHECKS = {
    "use source terminology and do not infer beyond the study material.",
    "recall the central idea and two supporting points before checking the note.",
    "recall the central idea and two supporting points before reopening the explanation.",
}
GENERIC_TAKEAWAY = "definition/core construct"
BOILERPLATE_RECALL_ANSWERS = {
    "definition/core construct",
    "mechanism or classification",
    "definition and central mechanism",
    "major named construct/stage/process where supported",
    "definition and central psychological/social mechanism",
    "relevant distinction or contextual factor",
    "core definition and mechanism",
    "closest distinction or comparison",
    "use source terminology and do not infer beyond the study material.",
    "use the source-supported definition, mechanism and distinction; do not add unsupported claims.",
    "match the stem to the defining construct or mechanism, then verify the distinguishing feature.",
    "match the stem to the central proposition, then verify the relevant term/person, mechanism, classification or distinction.",
    "start with the central proposition, then match the named term/person, mechanism or distinction to the wording of the question.",
    "the net source supplies the exam framework; additional uploaded textbooks provide complementary definitions, distinctions and applications.",
}
BOILERPLATE_RECALL_PREFIXES = (
    "the net source supplies the exam framework;",
    "match the stem to the central proposition,",
    "match the stem to the defining construct or mechanism,",
    "use the source-supported definition, mechanism and distinction;",
    "start with the central proposition, then match the named term/person,",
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


def load(path: Path | str):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def is_placeholder_text(text) -> bool:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    return bool(s) and bool(PLACEHOLDER_RE.search(s))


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
    if PLACEHOLDER_RE.search(s):
        return True
    if low in BOILERPLATE_RECALL_ANSWERS:
        return True
    return any(low.startswith(prefix) for prefix in BOILERPLATE_RECALL_PREFIXES)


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
        core = " ".join(
            str(item.get(f) or "").strip()
            for f in ("expert_explanation", "content_notes", "explanation")
        ).strip()
        if len(core) < 80 or is_placeholder_text(core):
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
            and str(p.get("prompt") or "").strip()
            and not is_placeholder_text(p.get("prompt"))
            and not is_boilerplate_recall_answer(p.get("answer"), title)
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
            if not val or is_placeholder_text(val) or has_scaffold_label(val) or has_raw_source_id_footer(val):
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
        if str(item.get("exam_takeaway") or "").strip().lower() == GENERIC_TAKEAWAY:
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
            if is_boilerplate_recall_answer(atxt, title):
                metrics["activeRecall"]["boilerplate_prompts"] += 1
                record_sample("activeRecall.boilerplate_prompts", mid)
            if has_scaffold_label(ptxt) or has_scaffold_label(atxt):
                rec_has_scaffold = True
            if has_raw_source_id_footer(ptxt) or has_raw_source_id_footer(atxt):
                rec_has_footer = True
        if rec_has_placeholder or (prompts and all(is_boilerplate_recall_answer(p.get("answer"), title) for p in prompts if isinstance(p, dict))):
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
        if any(is_placeholder_text(v) for v in field_vals):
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


def validate_repository(
    root: Path = ROOT,
    baseline_path: Path | None = None,
    write_baseline: bool = False,
    quiet: bool = False,
) -> tuple[bool, list[str], dict]:
    errors: list[str] = []
    syllabus = load(root / "data/syllabus-index.json")
    if not (isinstance(syllabus, dict) and isinstance(syllabus.get("units"), list)):
        errors.append("syllabus-index.json: invalid units structure")
        return False, errors, {}

    canonical = {}
    for unit in syllabus["units"]:
        for topic in unit.get("topics", []):
            for micro in topic.get("microtopics", []):
                key = f"{unit['id']}-{topic['id']}-{micro['id']}"
                canonical[key] = micro.get("title", "")

    pool_paths = {
        "microtopics": "content/microtopics/micro_topics.json",
        "deepDive": "content/deep-dive/deep_dive.json",
        "activeRecall": "content/active-recall/active_recall.json",
        "revisionGuidance": "content/revision/revision_guidance.json",
        "practice": "content/practice/practice_mcqs.json",
    }
    for name, rel in pool_paths.items():
        pool = load(root / rel)
        if name == "practice" and not pool:
            if not quiet:
                print("practice: 0 entries; empty pool accepted until Practice content is published")
            continue
        missing = [k for k in canonical if k not in pool]
        extra = [k for k in pool if k not in canonical]
        mismatched = [k for k in canonical if k in pool and str(pool[k].get("title", "")) != str(canonical[k])]
        if missing or extra or mismatched:
            errors.append(f"{name}: missing={len(missing)} extra={len(extra)} title_mismatches={len(mismatched)}")
        elif not quiet:
            print(f"{name}: {len(pool)} entries; OK")

    quick = load(root / "content/quick-learn/quick_cards.json")
    quick_micro_ids = {f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values()}
    stale_quick = [k for k in quick_micro_ids if k not in canonical]
    if not quiet:
        print(f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)} micro-topics; stale/non-canonical references: {len(stale_quick)}")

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
                if not (isinstance(q, dict) and str(q.get("question", "")).strip()):
                    errors.append(f"practice {mid}: missing question")
                if not (isinstance(q.get("options"), list) and len(q["options"]) >= 2):
                    errors.append(f"practice {mid}: invalid options")
                if not str(q.get("correct_answer", "")).strip():
                    errors.append(f"practice {mid}: missing correct answer")
                if not str(q.get("explanation", "")).strip():
                    errors.append(f"practice {mid}: missing explanation")
        if not quiet:
            print(f"Practice packages: {len(practice)}; OK")

    questions = load(root / "content/questions/questions.json")
    questions = questions if isinstance(questions, list) else [*questions.get("pyq", []), *questions.get("practice", [])]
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
        if not quiet:
            print(f"Canonical micro-topics: {len(canonical)}")
            print(f"Questions: {len(questions)}")
            print(f"Unmapped questions: {unmapped}")
            print(f"Non-canonical question mappings: {len(bad_mapping)}")
            print(f"Missing question explanations: {missing_explanations}")
        if missing_explanations != 0:
            errors.append("questions: missing explanations")

    metrics, samples = audit_all_pools(root)
    bpath = baseline_path or (root / "data/content-quality-baseline.json")

    if write_baseline:
        payload = {
            "schema_version": 1,
            "canonical_microtopics": len(canonical),
            "pools": metrics,
        }
        bpath.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if not quiet:
            print(f"Wrote quality baseline to {bpath}")

    for pool_name, metric_name in HARD_ZERO_METRICS:
        actual = metrics[pool_name][metric_name]
        if actual > 0:
            sample_ids = ", ".join(samples.get(f"{pool_name}.{metric_name}", []))
            errors.append(f"{pool_name}.{metric_name}: expected 0, found {actual} (samples: {sample_ids})")

    if not bpath.exists():
        errors.append(f"Missing quality baseline file: {bpath}")
    else:
        baseline = load(bpath)
        baseline_pools = baseline.get("pools") if isinstance(baseline, dict) else None
        if not isinstance(baseline_pools, dict):
            errors.append(f"Invalid quality baseline format in {bpath}")
        else:
            for pool_name, pool_metrics in metrics.items():
                allowed_pool = baseline_pools.get(pool_name, {})
                for metric_name, actual in pool_metrics.items():
                    if metric_name not in allowed_pool:
                        errors.append(f"{pool_name}.{metric_name}: missing from baseline {bpath}")
                        continue
                    limit = int(allowed_pool[metric_name])
                    if actual > limit:
                        sample_ids = ", ".join(samples.get(f"{pool_name}.{metric_name}", []))
                        errors.append(
                            f"Quality ratchet failed for {pool_name}.{metric_name}: "
                            f"found {actual} > baseline {limit} (samples: {sample_ids})"
                        )

    if not quiet:
        print("\nMulti-pool quality audit:")
        for pool_name, pool_metrics in metrics.items():
            summary = ", ".join(f"{k}={v}" for k, v in pool_metrics.items())
            print(f"  {pool_name}: {summary}")

    return len(errors) == 0, errors, metrics


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Validate static content pools and enforce quality baseline ratchet.")
    parser.add_argument("--write-baseline", action="store_true", help="Write current defect counts to data/content-quality-baseline.json")
    parser.add_argument("--json", action="store_true", help="Output audit metrics as JSON")
    args = parser.parse_args(argv)

    ok, errors, metrics = validate_repository(ROOT, BASELINE_PATH, write_baseline=args.write_baseline, quiet=args.json)
    if args.json:
        print(json.dumps({"ok": ok, "errors": errors, "pools": metrics}, ensure_ascii=False, indent=2))
    elif errors:
        print("\nCONTENT VALIDATION FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
    else:
        print("Multi-pool quality validation passed.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
