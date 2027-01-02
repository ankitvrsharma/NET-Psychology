#!/usr/bin/env python3
"""Reconcile curated PYQ overrides and derive multi-level PYQ exam yield.

Build-time utility that:
1. Validates every target in data/mcq_mapping.json against the canonical
   micro-topics in data/syllabus-index.json, reporting and blocking invalid keys.
2. Applies all valid question_overrides from data/mcq_mapping.json directly
   into content/questions/questions.json.
3. Derives and writes deterministic pyq_count and pyq_frequency_band values
   ('A', 'B', 'C', 'D', or 'none' for zero PYQs) onto every unit, topic, and
   micro-topic in data/syllabus-index.json from the reconciled valid mapped PYQs.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

UNIT_BAND_THRESHOLDS = ((170, "A"), (100, "B"), (35, "C"), (1, "D"))
TOPIC_BAND_THRESHOLDS = ((20, "A"), (10, "B"), (4, "C"), (1, "D"))
MICRO_BAND_THRESHOLDS = ((8, "A"), (4, "B"), (2, "C"), (1, "D"))
LEVEL_THRESHOLDS = {
    "unit": UNIT_BAND_THRESHOLDS,
    "topic": TOPIC_BAND_THRESHOLDS,
    "micro": MICRO_BAND_THRESHOLDS,
}
VALID_BANDS = frozenset({"A", "B", "C", "D", "none"})


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, payload) -> None:
    path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def frequency_band(count: int, level: str) -> str:
    if count <= 0:
        return "none"
    for minimum, band in LEVEL_THRESHOLDS[level]:
        if count >= minimum:
            return band
    return "D"


def canonical_microtopics(syllabus: dict) -> dict[str, str]:
    canonical: dict[str, str] = {}
    for unit in syllabus.get("units", []):
        for topic in unit.get("topics", []):
            for micro in topic.get("microtopics", []):
                key = f"{unit['id']}-{topic['id']}-{micro['id']}"
                canonical[key] = str(micro.get("title", ""))
    return canonical


def iter_questions(questions_payload) -> list[dict]:
    if isinstance(questions_payload, list):
        return questions_payload
    if isinstance(questions_payload, dict):
        return [
            *questions_payload.get("pyq", []),
            *questions_payload.get("practice", []),
        ]
    return []


def iter_pyq_questions(questions_payload) -> list[dict]:
    if isinstance(questions_payload, dict):
        pyqs = questions_payload.get("pyq", [])
        if isinstance(pyqs, list):
            return [q for q in pyqs if not q.get("quarantined")]
    return [
        q
        for q in iter_questions(questions_payload)
        if not q.get("quarantined")
        and str(q.get("type", "")).strip().lower() in ("pyq", "previous year", "previous-year")
    ]


def parse_micro_key(raw: str) -> tuple[int, int, int] | None:
    parts = str(raw or "").strip().split("-")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        return None
    return int(parts[0]), int(parts[1]), int(parts[2])


def find_invalid_mapping_keys(mapping: dict, canonical: dict[str, str]) -> list[dict]:
    invalid: list[dict] = []
    for topic_key, entry in (mapping.get("topic_map") or {}).items():
        targets = entry.get("targets") if isinstance(entry, dict) else []
        for target in targets or []:
            if str(target) not in canonical:
                invalid.append(
                    {
                        "section": "topic_map",
                        "entry": str(topic_key),
                        "title": str(entry.get("title", "")) if isinstance(entry, dict) else "",
                        "target": str(target),
                    }
                )
    for qid, entry in (mapping.get("question_overrides") or {}).items():
        target = entry.get("target") if isinstance(entry, dict) else None
        if str(target) not in canonical:
            invalid.append(
                {
                    "section": "question_overrides",
                    "entry": str(qid),
                    "title": str(entry.get("topic", "")) if isinstance(entry, dict) else "",
                    "target": str(target),
                }
            )
    return invalid


def find_override_drift(questions_payload, mapping: dict, canonical: dict[str, str]) -> tuple[list[dict], list[str]]:
    q_by_id = {str(q.get("id")): q for q in iter_questions(questions_payload)}
    drifted: list[dict] = []
    missing_questions: list[str] = []
    for qid, entry in (mapping.get("question_overrides") or {}).items():
        target = str(entry.get("target", "")) if isinstance(entry, dict) else ""
        if target not in canonical:
            continue
        q = q_by_id.get(str(qid))
        if q is None:
            missing_questions.append(str(qid))
            continue
        current = (
            f"{q.get('unit')}-{q.get('topic')}-{q.get('micro')}"
            if all(q.get(k) is not None for k in ("unit", "topic", "micro"))
            else None
        )
        if current != target:
            drifted.append({"id": str(qid), "before": current, "after": target})
    return drifted, missing_questions


def apply_overrides(questions_payload, mapping: dict, canonical: dict[str, str]) -> tuple[list[dict], list[str]]:
    q_by_id = {str(q.get("id")): q for q in iter_questions(questions_payload)}
    drifted, missing_questions = find_override_drift(questions_payload, mapping, canonical)
    for item in drifted:
        parsed = parse_micro_key(item["after"])
        if parsed is None:
            continue
        q = q_by_id[item["id"]]
        q["unit"], q["topic"], q["micro"] = parsed
    return drifted, missing_questions


def compute_pyq_counts(questions_payload, canonical: dict[str, str]) -> tuple[Counter, Counter, Counter]:
    unit_counts: Counter = Counter()
    topic_counts: Counter = Counter()
    micro_counts: Counter = Counter()
    for q in iter_pyq_questions(questions_payload):
        if any(q.get(k) is None for k in ("unit", "topic", "micro")):
            continue
        key = f"{q['unit']}-{q['topic']}-{q['micro']}"
        if key not in canonical:
            continue
        uid = int(q["unit"])
        tid = int(q["topic"])
        unit_counts[uid] += 1
        topic_counts[(uid, tid)] += 1
        micro_counts[key] += 1
    return unit_counts, topic_counts, micro_counts


def find_yield_mismatches(syllabus: dict, questions_payload, canonical: dict[str, str]) -> list[str]:
    unit_counts, topic_counts, micro_counts = compute_pyq_counts(questions_payload, canonical)
    mismatches: list[str] = []
    for unit in syllabus.get("units", []):
        uid = int(unit["id"])
        expected_u_count = unit_counts[uid]
        expected_u_band = frequency_band(expected_u_count, "unit")
        if unit.get("pyq_count") != expected_u_count:
            mismatches.append(f"unit {uid}: pyq_count={unit.get('pyq_count')} expected={expected_u_count}")
        if unit.get("pyq_frequency_band") != expected_u_band:
            mismatches.append(
                f"unit {uid}: pyq_frequency_band={unit.get('pyq_frequency_band')} expected={expected_u_band}"
            )
        for topic in unit.get("topics", []):
            tid = int(topic["id"])
            expected_t_count = topic_counts[(uid, tid)]
            expected_t_band = frequency_band(expected_t_count, "topic")
            if topic.get("pyq_count") != expected_t_count:
                mismatches.append(
                    f"topic {uid}-{tid}: pyq_count={topic.get('pyq_count')} expected={expected_t_count}"
                )
            if topic.get("pyq_frequency_band") != expected_t_band:
                mismatches.append(
                    f"topic {uid}-{tid}: pyq_frequency_band={topic.get('pyq_frequency_band')} expected={expected_t_band}"
                )
            for micro in topic.get("microtopics", []):
                mid = int(micro["id"])
                mkey = f"{uid}-{tid}-{mid}"
                expected_m_count = micro_counts[mkey]
                expected_m_band = frequency_band(expected_m_count, "micro")
                if micro.get("pyq_count") != expected_m_count:
                    mismatches.append(
                        f"micro {mkey}: pyq_count={micro.get('pyq_count')} expected={expected_m_count}"
                    )
                if micro.get("pyq_frequency_band") != expected_m_band:
                    mismatches.append(
                        f"micro {mkey}: pyq_frequency_band={micro.get('pyq_frequency_band')} expected={expected_m_band}"
                    )
    return mismatches


def apply_pyq_yield(syllabus: dict, questions_payload, canonical: dict[str, str]) -> dict[str, int]:
    unit_counts, topic_counts, micro_counts = compute_pyq_counts(questions_payload, canonical)
    units_updated = 0
    topics_updated = 0
    micros_updated = 0
    for unit in syllabus.get("units", []):
        uid = int(unit["id"])
        u_count = unit_counts[uid]
        u_band = frequency_band(u_count, "unit")
        if unit.get("pyq_count") != u_count or unit.get("pyq_frequency_band") != u_band:
            units_updated += 1
        unit["pyq_count"] = u_count
        unit["pyq_frequency_band"] = u_band
        for topic in unit.get("topics", []):
            tid = int(topic["id"])
            t_count = topic_counts[(uid, tid)]
            t_band = frequency_band(t_count, "topic")
            if topic.get("pyq_count") != t_count or topic.get("pyq_frequency_band") != t_band:
                topics_updated += 1
            topic["pyq_count"] = t_count
            topic["pyq_frequency_band"] = t_band
            for micro in topic.get("microtopics", []):
                mid = int(micro["id"])
                mkey = f"{uid}-{tid}-{mid}"
                m_count = micro_counts[mkey]
                m_band = frequency_band(m_count, "micro")
                if micro.get("pyq_count") != m_count or micro.get("pyq_frequency_band") != m_band:
                    micros_updated += 1
                micro["pyq_count"] = m_count
                micro["pyq_frequency_band"] = m_band
    return {
        "units_updated": units_updated,
        "topics_updated": topics_updated,
        "micros_updated": micros_updated,
        "mapped_pyqs": sum(unit_counts.values()),
    }


def reconcile(root: Path = ROOT, check_only: bool = False) -> int:
    syllabus_path = root / "data" / "syllabus-index.json"
    mapping_path = root / "data" / "mcq_mapping.json"
    questions_path = root / "content" / "questions" / "questions.json"

    syllabus = load_json(syllabus_path)
    mapping = load_json(mapping_path)
    questions = load_json(questions_path)
    canonical = canonical_microtopics(syllabus)

    invalid_keys = find_invalid_mapping_keys(mapping, canonical)
    if invalid_keys:
        print(
            f"ERROR: Found {len(invalid_keys)} non-canonical target key(s) in data/mcq_mapping.json:",
            file=sys.stderr,
        )
        for item in invalid_keys:
            print(
                f"  - {item['section']}[{item['entry']}] ({item['title']}): invalid target '{item['target']}'",
                file=sys.stderr,
            )
        return 1

    if check_only:
        drifted, missing_questions = find_override_drift(questions, mapping, canonical)
        mismatches = find_yield_mismatches(syllabus, questions, canonical)
        if missing_questions:
            print(
                f"ERROR: {len(missing_questions)} override question ID(s) not found in content/questions/questions.json: {missing_questions[:10]}",
                file=sys.stderr,
            )
        if drifted:
            print(
                f"ERROR: {len(drifted)} PYQ override(s) disagree with content/questions/questions.json.",
                file=sys.stderr,
            )
        if mismatches:
            print(
                f"ERROR: {len(mismatches)} PYQ yield mismatch(es) in data/syllabus-index.json (first 10): {mismatches[:10]}",
                file=sys.stderr,
            )
        if missing_questions or drifted or mismatches:
            return 1
        print("PYQ overrides and multi-level yield are reconciled and up to date.")
        return 0

    drifted, missing_questions = apply_overrides(questions, mapping, canonical)
    if missing_questions:
        print(
            f"ERROR: {len(missing_questions)} override question ID(s) not found in content/questions/questions.json: {missing_questions[:10]}",
            file=sys.stderr,
        )
        return 1

    stats = apply_pyq_yield(syllabus, questions, canonical)

    if drifted:
        write_json(questions_path, questions)
    if stats["units_updated"] or stats["topics_updated"] or stats["micros_updated"]:
        write_json(syllabus_path, syllabus)

    print(
        f"Reconciled {len(drifted)} drifted PYQ override(s) in content/questions/questions.json; "
        f"derived multi-level PYQ yield across {len(syllabus.get('units', []))} units, "
        f"{sum(len(u.get('topics', [])) for u in syllabus.get('units', []))} topics, and "
        f"{len(canonical)} micro-topics ({stats['mapped_pyqs']} valid mapped PYQs)."
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Validate mapping keys, override reconciliation, and yield derivation without writing files.",
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=ROOT,
        help="Repository root directory (defaults to repository containing this script).",
    )
    args = parser.parse_args(argv)
    return reconcile(root=args.root, check_only=args.check)


if __name__ == "__main__":
    raise SystemExit(main())
