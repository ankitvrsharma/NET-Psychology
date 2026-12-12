#!/usr/bin/env python3
"""Deterministic pool cleanup and revision schema normalization.

- Migrates legacy revision_guidance.json keys (recall_first, weak_point, next_step)
  to the canonical four-field schema (recall_before_review, self_check,
  weak_point_prompt, rating_instruction).
- Strips raw source-ID footer lines and internal scaffold heading lines
  (ACADEMIC CORE, MICRO-TOPIC MAP, SOURCE BASIS, EXAM USE) from learner-facing
  text fields across the four canonical micro-topic pools.
- Preserves all 549 canonical keys and never overwrites components marked
  EXPERT VERIFIED in data/verification-state.json.
"""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
VERIFICATION_PATH = ROOT / "data/verification-state.json"

MICRO_PATH = ROOT / "content/microtopics/micro_topics.json"
DEEP_PATH = ROOT / "content/deep-dive/deep_dive.json"
RECALL_PATH = ROOT / "content/active-recall/active_recall.json"
REVISION_PATH = ROOT / "content/revision/revision_guidance.json"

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
    rf"^\s*(?:[-•]\s*)?{_SRC_TOKEN}(?:\s*[•|,;/]\s*{_SRC_TOKEN})*\s*\.?\s*$"
)
SCAFFOLD_HEADING_LINE_RE = re.compile(
    r"^\s*(?:#+\s*)?(?:ACADEMIC CORE|MICRO-TOPIC MAP|SOURCE BASIS|EXAM USE)\s*:?\s*$",
    re.I,
)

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


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def save_json(path: Path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_verification_state(root: Path = ROOT) -> dict:
    vpath = root / "data/verification-state.json"
    if not vpath.exists():
        return {}
    data = load_json(vpath)
    return data.get("items") if isinstance(data, dict) and isinstance(data.get("items"), dict) else {}


def is_expert_verified(verification_items: dict, component: str, record_id: str) -> bool:
    return str((verification_items.get(component) or {}).get(str(record_id), "")) == "EXPERT VERIFIED"


def strip_scaffold_and_source_footers(text: str) -> str:
    if not isinstance(text, str) or not text:
        return text
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    cleaned = []
    for line in lines:
        if SCAFFOLD_HEADING_LINE_RE.match(line):
            continue
        if RAW_SOURCE_FOOTER_LINE_RE.match(line):
            continue
        cleaned.append(line)
    result = "\n".join(cleaned)
    result = re.sub(r"\n{3,}", "\n\n", result).strip()
    return result


def normalize_revision_record(record: dict) -> tuple[dict, bool]:
    changed = False
    updated = dict(record)
    if "recall_first" in updated:
        if not str(updated.get("recall_before_review") or "").strip():
            updated["recall_before_review"] = updated["recall_first"]
        del updated["recall_first"]
        changed = True
    if "weak_point" in updated:
        if not str(updated.get("weak_point_prompt") or "").strip():
            updated["weak_point_prompt"] = updated["weak_point"]
        del updated["weak_point"]
        changed = True
    if "next_step" in updated:
        del updated["next_step"]
        changed = True

    for field in ("recall_before_review", "self_check", "weak_point_prompt", "rating_instruction"):
        if field in updated and isinstance(updated[field], str):
            cleaned = strip_scaffold_and_source_footers(updated[field])
            if cleaned != updated[field]:
                updated[field] = cleaned
                changed = True

    if changed:
        ordered = {}
        for k in ("id", "title", "recall_before_review", "self_check", "weak_point_prompt", "rating_instruction"):
            if k in updated:
                ordered[k] = updated[k]
        for k, v in updated.items():
            if k not in ordered:
                ordered[k] = v
        updated = ordered
    return updated, changed


def normalize_pools(root: Path = ROOT, write: bool = True) -> dict:
    verification_items = load_verification_state(root)
    stats = {
        "microtopics_cleaned": 0,
        "deepDive_cleaned": 0,
        "activeRecall_cleaned": 0,
        "revisionGuidance_migrated": 0,
        "skipped_expert_verified": 0,
    }

    # 1. micro_topics.json
    micro_path = root / "content/microtopics/micro_topics.json"
    micro = load_json(micro_path)
    for mid, record in micro.items():
        if not isinstance(record, dict):
            continue
        if is_expert_verified(verification_items, "microtopics", mid):
            stats["skipped_expert_verified"] += 1
            continue
        rec_changed = False
        for field in LEARNER_TEXT_FIELDS:
            if isinstance(record.get(field), str):
                cleaned = strip_scaffold_and_source_footers(record[field])
                if cleaned != record[field]:
                    record[field] = cleaned
                    rec_changed = True
        if isinstance(record.get("key_points"), list):
            new_points = []
            for pt in record["key_points"]:
                if isinstance(pt, str):
                    cleaned = strip_scaffold_and_source_footers(pt)
                    if cleaned != pt:
                        rec_changed = True
                    if cleaned:
                        new_points.append(cleaned)
                else:
                    new_points.append(pt)
            if new_points != record["key_points"]:
                record["key_points"] = new_points
        if rec_changed:
            stats["microtopics_cleaned"] += 1
    if write and stats["microtopics_cleaned"]:
        save_json(micro_path, micro)

    # 2. deep_dive.json
    deep_path = root / "content/deep-dive/deep_dive.json"
    deep = load_json(deep_path)
    for mid, record in deep.items():
        if not isinstance(record, dict):
            continue
        if is_expert_verified(verification_items, "deepDive", mid):
            stats["skipped_expert_verified"] += 1
            continue
        rec_changed = False
        for field in LEARNER_TEXT_FIELDS:
            if isinstance(record.get(field), str):
                cleaned = strip_scaffold_and_source_footers(record[field])
                if cleaned != record[field]:
                    record[field] = cleaned
                    rec_changed = True
        if rec_changed:
            stats["deepDive_cleaned"] += 1
    if write and stats["deepDive_cleaned"]:
        save_json(deep_path, deep)

    # 3. active_recall.json
    recall_path = root / "content/active-recall/active_recall.json"
    recall = load_json(recall_path)
    for mid, record in recall.items():
        if not isinstance(record, dict):
            continue
        if is_expert_verified(verification_items, "activeRecall", mid):
            stats["skipped_expert_verified"] += 1
            continue
        rec_changed = False
        for prompt in record.get("prompts") or []:
            if not isinstance(prompt, dict):
                continue
            for field in ("prompt", "answer"):
                if isinstance(prompt.get(field), str):
                    cleaned = strip_scaffold_and_source_footers(prompt[field])
                    if cleaned != prompt[field]:
                        prompt[field] = cleaned
                        rec_changed = True
        if rec_changed:
            stats["activeRecall_cleaned"] += 1
    if write and stats["activeRecall_cleaned"]:
        save_json(recall_path, recall)

    # 4. revision_guidance.json
    rev_path = root / "content/revision/revision_guidance.json"
    rev = load_json(rev_path)
    for mid, record in list(rev.items()):
        if not isinstance(record, dict):
            continue
        if is_expert_verified(verification_items, "revision", mid):
            stats["skipped_expert_verified"] += 1
            continue
        updated, changed = normalize_revision_record(record)
        if changed:
            rev[mid] = updated
            stats["revisionGuidance_migrated"] += 1
    if write and stats["revisionGuidance_migrated"]:
        save_json(rev_path, rev)

    return stats


def main():
    stats = normalize_pools(ROOT, write=True)
    for k, v in stats.items():
        print(f"{k}: {v}")


if __name__ == "__main__":
    main()
