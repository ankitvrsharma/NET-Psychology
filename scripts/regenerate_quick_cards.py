#!/usr/bin/env python3
"""Deterministic Quick Learn card generator from canonical micro-topic records.

Builds all seven Quick Learn angles (CORE IDEA, KEY FEATURES, PYQ FOCUS,
EXAM TRAP, SOURCE DETAIL, RECALL CUE, CONNECTION) purely from repository data
(content/microtopics/micro_topics.json and data/syllabus-index.json) without
any model API calls. Preserves EXPERT VERIFIED entries in
data/verification-state.json and strips the unused null `quick_card` field.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

ANGLES = (
    "CORE IDEA",
    "KEY FEATURES",
    "PYQ FOCUS",
    "EXAM TRAP",
    "SOURCE DETAIL",
    "RECALL CUE",
    "CONNECTION",
)

SOURCE_META_SENTENCE_RE = re.compile(
    r"[^.!?]*\b(?:uploaded|supplied)\b[^.!?]*[.!?]?\s*",
    re.IGNORECASE,
)


def _load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _save_json(path: Path, data) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _build_canonical_meta(syllabus: dict) -> dict[str, dict]:
    meta: dict[str, dict] = {}
    for unit in syllabus.get("units", []):
        for topic in unit.get("topics", []):
            for micro in topic.get("microtopics", []):
                mid = f"{unit['id']}-{topic['id']}-{micro['id']}"
                meta[mid] = {
                    "id": mid,
                    "unit": int(unit["id"]),
                    "unit_title": str(unit.get("title", "")).strip(),
                    "topic": int(topic["id"]),
                    "topic_title": str(topic.get("title", "")).strip(),
                    "micro": int(micro["id"]),
                    "title": str(micro.get("title", "")).strip(),
                }
    return meta


def _load_verification_items(root: Path) -> dict:
    vpath = root / "data/verification-state.json"
    if not vpath.exists():
        return {}
    data = _load_json(vpath)
    return data.get("items") if isinstance(data, dict) and isinstance(data.get("items"), dict) else {}


def _is_expert_verified_quick_card(verification_items: dict, card_id: str) -> bool:
    return str((verification_items.get("quickCards") or {}).get(card_id, "")) == "EXPERT VERIFIED"


def _normalize_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _capitalize_opening(text: str) -> str:
    text = _normalize_whitespace(text)
    if not text:
        return ""
    if text[0].islower():
        return text[0].upper() + text[1:]
    return text


def _ensure_terminal_punctuation(text: str) -> str:
    text = _normalize_whitespace(text)
    if not text:
        return ""
    if text[-1] not in ".!?":
        return text + "."
    return text


def _replace_semicolon_lists(text: str) -> str:
    """Replace semicolon-concatenated keyword runs with clean comma-separated phrasing."""
    text = _normalize_whitespace(text)
    if ";" not in text:
        return text
    parts = [p.strip() for p in text.split(";") if p.strip()]
    if len(parts) <= 1:
        return text.replace(";", "").strip()
    return ", ".join(parts)


def _strip_source_meta_phrases(text: str) -> str:
    cleaned = SOURCE_META_SENTENCE_RE.sub("", str(text or ""))
    return _normalize_whitespace(cleaned)


def _split_sentences(text: str) -> list[str]:
    text = _normalize_whitespace(text)
    if not text:
        return []
    parts = re.split(r"(?<=[.!?])\s+", text)
    return [p.strip() for p in parts if p.strip()]


def _extract_core_idea(record: dict, title: str) -> str:
    raw = str(record.get("expert_explanation") or record.get("explanation") or "").strip()
    cleaned = _strip_source_meta_phrases(raw) or raw
    sentences = _split_sentences(cleaned)
    core = sentences[0] if sentences else cleaned
    core = _replace_semicolon_lists(core)
    if not core:
        core = f"{title} is a core concept in UGC NET Psychology"
    return _ensure_terminal_punctuation(_capitalize_opening(core))


def _extract_distinction(record: dict) -> str:
    distinction = _normalize_whitespace(record.get("distinction", ""))
    if distinction:
        return _ensure_terminal_punctuation(_capitalize_opening(_replace_semicolon_lists(distinction)))
    for nudge in record.get("inline_nudges") or []:
        if isinstance(nudge, dict):
            nudge_text = _normalize_whitespace(nudge.get("text", ""))
            if nudge_text:
                return _ensure_terminal_punctuation(_capitalize_opening(_replace_semicolon_lists(nudge_text)))
    raw = str(record.get("expert_explanation") or record.get("explanation") or "")
    match = re.search(r"A key (?:exam )?distinction is:?\s*(.+)", raw, re.IGNORECASE)
    if match:
        return _ensure_terminal_punctuation(_capitalize_opening(_replace_semicolon_lists(match.group(1))))
    return ""


def _extract_key_features(record: dict, core_idea: str) -> str:
    points = [
        _ensure_terminal_punctuation(_capitalize_opening(_replace_semicolon_lists(_strip_source_meta_phrases(p) or p)))
        for p in (record.get("key_points") or [])
        if isinstance(p, str) and _normalize_whitespace(p)
    ]
    if points:
        return " ".join(points[:3])
    return core_idea


def _extract_pyq_focus(record: dict, title: str, distinction: str) -> str:
    takeaway = _normalize_whitespace(record.get("exam_takeaway", ""))
    if takeaway:
        clean_takeaway = _replace_semicolon_lists(takeaway).rstrip(".")
        if clean_takeaway.lower().startswith(("focus on", "for ugc net", "in questions")):
            return _ensure_terminal_punctuation(_capitalize_opening(clean_takeaway))
        return _ensure_terminal_punctuation(f"For UGC NET questions on {title}, focus on {clean_takeaway}")
    app_q = _normalize_whitespace(record.get("application_question", ""))
    if app_q:
        return _ensure_terminal_punctuation(_capitalize_opening(_replace_semicolon_lists(app_q)))
    if distinction:
        return _ensure_terminal_punctuation(f"In questions on {title}, watch this distinction: {distinction.rstrip('.')}")
    return _ensure_terminal_punctuation(f"In UGC NET questions on {title}, anchor the answer to its defining construct and exam-relevant mechanism")


def _extract_exam_trap(record: dict, title: str, distinction: str) -> str:
    if distinction:
        return distinction
    return _ensure_terminal_punctuation(
        f"Do not confuse {title} with neighboring constructs; anchor your choice to its defining features"
    )


def _extract_source_detail(record: dict, core_idea: str) -> str:
    sources = [str(s).strip() for s in (record.get("sources") or []) if str(s).strip()]
    if sources:
        return f"{core_idea} (Sources: {', '.join(sources)}.)"
    return core_idea


def _extract_recall_cue(record: dict, title: str, core_idea: str) -> str:
    for field in ("revision_cue", "recall_cue", "memory_hook"):
        raw = _normalize_whitespace(record.get(field, ""))
        if raw:
            cleaned = _replace_semicolon_lists(raw)
            return _ensure_terminal_punctuation(_capitalize_opening(cleaned))
    return _ensure_terminal_punctuation(f"Recall {title}: {core_idea.rstrip('.')}")


def _extract_connection(record: dict, meta: dict, distinction: str) -> str:
    topic_title = meta["topic_title"]
    unit_id = meta["unit"]
    unit_title = meta["unit_title"]
    title = meta["title"]
    takeaway = _normalize_whitespace(record.get("exam_takeaway", ""))
    if takeaway:
        clean_takeaway = _replace_semicolon_lists(takeaway).rstrip(".")
        return _ensure_terminal_punctuation(
            f"Within {topic_title} (Unit {unit_id}: {unit_title}), {title} connects to {clean_takeaway}"
        )
    if distinction:
        return _ensure_terminal_punctuation(
            f"Within {topic_title} (Unit {unit_id}: {unit_title}), {title} links to: {distinction.rstrip('.')}"
        )
    return _ensure_terminal_punctuation(
        f"Within {topic_title} (Unit {unit_id}: {unit_title}), {title} anchors related syllabus concepts"
    )


def build_cards_for_microtopic(mid: str, record: dict, meta: dict) -> dict[str, dict]:
    """Deterministically build all seven Quick Learn cards for a single canonical micro-topic."""
    title = meta["title"]
    core_idea = _extract_core_idea(record, title)
    distinction = _extract_distinction(record)

    explanations = {
        "CORE IDEA": core_idea,
        "KEY FEATURES": _extract_key_features(record, core_idea),
        "PYQ FOCUS": _extract_pyq_focus(record, title, distinction),
        "EXAM TRAP": _extract_exam_trap(record, title, distinction),
        "SOURCE DETAIL": _extract_source_detail(record, core_idea),
        "RECALL CUE": _extract_recall_cue(record, title, core_idea),
        "CONNECTION": _extract_connection(record, meta, distinction),
    }

    cards: dict[str, dict] = {}
    for angle in ANGLES:
        cid = f"{mid}|{angle}"
        cards[cid] = {
            "id": cid,
            "unit": meta["unit"],
            "topic": meta["topic"],
            "micro": meta["micro"],
            "angle": angle,
            "title": title,
            "explanation": explanations[angle],
        }
    return cards


def regenerate_quick_cards(
    root: Path = ROOT,
    microtopic_ids: list[str] | None = None,
    regenerate_all: bool = False,
    strip_null_quick_card: bool = True,
    write: bool = True,
) -> dict:
    """Regenerate Quick Learn cards from micro_topics.json and strip unused null quick_card keys."""
    root = Path(root)
    syllabus = _load_json(root / "data/syllabus-index.json")
    canonical_meta = _build_canonical_meta(syllabus)
    micro_store = _load_json(root / "content/microtopics/micro_topics.json")
    quick_path = root / "content/quick-learn/quick_cards.json"
    quick_store = _load_json(quick_path) if quick_path.exists() else {}
    verification_items = _load_verification_items(root)

    if regenerate_all:
        target_ids = list(canonical_meta.keys())
    else:
        target_ids = list(microtopic_ids or [])

    unknown = [mid for mid in target_ids if mid not in canonical_meta]
    if unknown:
        raise ValueError(f"Unknown canonical micro-topic IDs: {', '.join(unknown)}")

    stats = {
        "target_microtopics": len(target_ids),
        "updated_cards": 0,
        "stripped_quick_card": 0,
        "skipped_expert_verified": 0,
        "total_cards": len(quick_store),
    }

    for mid in target_ids:
        record = micro_store.get(mid)
        if not isinstance(record, dict):
            raise ValueError(f"Missing micro_topics.json record for {mid}")
        generated = build_cards_for_microtopic(mid, record, canonical_meta[mid])
        for cid, card in generated.items():
            if _is_expert_verified_quick_card(verification_items, cid):
                stats["skipped_expert_verified"] += 1
                continue
            quick_store[cid] = card
            stats["updated_cards"] += 1

    if strip_null_quick_card:
        for cid, card in quick_store.items():
            if not isinstance(card, dict):
                continue
            if "quick_card" in card and card["quick_card"] is None:
                if _is_expert_verified_quick_card(verification_items, cid):
                    stats["skipped_expert_verified"] += 1
                    continue
                del card["quick_card"]
                stats["stripped_quick_card"] += 1

    stats["total_cards"] = len(quick_store)
    if write:
        _save_json(quick_path, quick_store)
    return stats


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Deterministically regenerate Quick Learn cards from canonical micro-topics."
    )
    parser.add_argument(
        "--microtopics",
        nargs="+",
        default=[],
        help="Specific canonical micro-topic IDs to regenerate (e.g. 10-3-7).",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        dest="regenerate_all",
        help="Regenerate Quick Learn cards for all canonical micro-topics.",
    )
    parser.add_argument(
        "--keep-null-quick-card",
        action="store_true",
        help="Do not strip unused null quick_card keys from quick_cards.json.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Compute changes without writing content/quick-learn/quick_cards.json.",
    )
    args = parser.parse_args(argv)

    if not args.regenerate_all and not args.microtopics and args.keep_null_quick_card:
        parser.error("Specify --microtopics, --all, or allow stripping null quick_card keys.")

    stats = regenerate_quick_cards(
        root=ROOT,
        microtopic_ids=args.microtopics,
        regenerate_all=args.regenerate_all,
        strip_null_quick_card=not args.keep_null_quick_card,
        write=not args.dry_run,
    )
    mode = "DRY RUN" if args.dry_run else "UPDATED"
    print(
        f"[{mode}] Quick Learn regeneration: target_microtopics={stats['target_microtopics']}, "
        f"updated_cards={stats['updated_cards']}, stripped_quick_card={stats['stripped_quick_card']}, "
        f"skipped_expert_verified={stats['skipped_expert_verified']}, total_cards={stats['total_cards']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
