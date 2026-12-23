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

        # PDF headers, CTAs, leaked passages, and OCR hyphen splits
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

from scripts.reconcile_pyq_yield import (
    find_invalid_mapping_keys,
    find_override_drift,
    find_yield_mismatches,
)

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


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import clean_pyq_bank as cpb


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


def main():
    errors, _ = validate_all(ROOT, verbose=True)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        raise SystemExit(f"Content validation failed with {len(errors)} error(s).")
    print("All content integrity checks passed.")


if __name__ == "__main__":
    main()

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
        if str(entry.get("verification_status") or "").strip() not in {"verified", "reconciled", "workbook_imported"}:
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


def validate_all():
    syllabus = load("data/syllabus-index.json")
    assert isinstance(syllabus, dict) and isinstance(syllabus.get("units"), list), "syllabus-index.json: invalid units structure"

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
    }
    for name, path in pool_paths.items():
        pool = load(path)
        if name == "practice" and not pool:
            # Topic-wise generated practice is a future content layer. An empty pool is valid
            # until the first audited Practice package is published.
            print("practice: 0 entries; empty pool accepted until Practice content is published")
            continue
        missing = [k for k in canonical if k not in pool]
        extra = [k for k in pool if k not in canonical]
        mismatched = [k for k in canonical if k in pool and str(pool[k].get("title", "")) != str(canonical[k])]
        assert not missing and not extra and not mismatched, f"{name}: missing={len(missing)} extra={len(extra)} title_mismatches={len(mismatched)}"
        print(f"{name}: {len(pool)} entries; OK")

    quick = load("content/quick-learn/quick_cards.json")
    quick_micro_ids = {f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values()}
    stale_quick = [k for k in quick_micro_ids if k not in canonical]
    print(f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)} micro-topics; stale/non-canonical references: {len(stale_quick)}")

    practice = load("content/practice/practice_mcqs.json")
    assert isinstance(practice, dict), "practice_mcqs.json: expected object/map"
    practice_missing = [k for k in practice if k not in canonical]
    assert not practice_missing, f"practice: non-canonical micro-topic IDs: {len(practice_missing)}"
    for mid, item in practice.items():
        assert str(item.get("id", "")) == mid + "P", f"practice: invalid component id for {mid}"
        assert str(item.get("microtopic_id", "")) == mid, f"practice: invalid microtopic_id for {mid}"
        for q in item.get("questions", []):
            assert isinstance(q, dict) and str(q.get("question", "")).strip(), f"practice {mid}: missing question"
            assert isinstance(q.get("options"), list) and len(q["options"]) >= 2, f"practice {mid}: invalid options"
            assert str(q.get("correct_answer", "")).strip(), f"practice {mid}: missing correct answer"
            assert str(q.get("explanation", "")).strip(), f"practice {mid}: missing explanation"
    print(f"Practice packages: {len(practice)}; OK")

    qstore = load("content/questions/questions.json")
    pyq_questions = qstore if isinstance(qstore, list) else list(qstore.get("pyq", []))
    questions = qstore if isinstance(qstore, list) else [*qstore.get("pyq", []), *qstore.get("practice", [])]
    assert questions, "questions.json: empty question pool"
    ids = [q.get("id") for q in questions]
    assert all(ids), "questions: missing question id"
    assert len(ids) == len(set(ids)), "questions: duplicate question ids"
    assert all(isinstance(q.get("options"), list) and len(q["options"]) == 4 for q in questions), "questions: invalid options"
    assert all(isinstance(q.get("answer"), int) and 0 <= q["answer"] < 4 for q in questions), "questions: invalid answer indexes"

    bad_mapping = []
    for q in questions:
        key = (q.get("unit"), q.get("topic"), q.get("micro"))
        if any(v is not None for v in key):
            expected = f"{key[0]}-{key[1]}-{key[2]}"
            if expected not in canonical:
                bad_mapping.append(q["id"])

    unmapped = sum(any(q.get(k) is None for k in ("unit", "topic", "micro")) for q in questions)
    missing_explanations = sum(not str(q.get("explanation", "")).strip() for q in questions)
    print(f"Canonical micro-topics: {len(canonical)}")
    print(f"Questions: {len(questions)}")
    print(f"Unmapped questions: {unmapped}")
    print(f"Non-canonical question mappings: {len(bad_mapping)}")
    print(f"Missing question explanations: {missing_explanations}")
    assert missing_explanations == 0, "questions: missing explanations"

    # Cross-store PYQ answer-key parity and explanation consistency checks
    assert LEDGER_PATH.exists(), f"Missing canonical answer-key ledger: {LEDGER_PATH}"
    ledger = load(LEDGER_PATH)
    workbook_answers = load_workbook_pyq_answers(WORKBOOK_PATH)
    parity_errors = check_pyq_answer_key_parity(pyq_questions, ledger, workbook_answers)
    assert not parity_errors, f"PYQ answer-key parity failed ({len(parity_errors)} issue(s)): " + "; ".join(parity_errors[:10])
    print(f"PYQ answer-key ledger & workbook parity: {len(pyq_questions)} PYQs; 0 conflicts; OK")

    explanation_errors = check_explanation_consistency(questions)
    assert not explanation_errors, f"Explanation consistency failed ({len(explanation_errors)} issue(s)): " + "; ".join(explanation_errors[:10])
    print(f"Explanation prefix consistency: {len(questions)} questions; OK")


if __name__ == "__main__":
    validate_all()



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
    syllabus=load("data/syllabus-index.json")
    assert isinstance(syllabus,dict) and isinstance(syllabus.get("units"),list), "syllabus-index.json: invalid units structure"

    canonical={}
    for unit in syllabus["units"]:
        for topic in unit.get("topics",[]):
            for micro in topic.get("microtopics",[]):
                key=f"{unit['id']}-{topic['id']}-{micro['id']}"
                canonical[key]=micro.get("title","")

    pool_paths={
        "microtopics":"content/microtopics/micro_topics.json",
        "deepDive":"content/deep-dive/deep_dive.json",
        "activeRecall":"content/active-recall/active_recall.json",
        "revisionGuidance":"content/revision/revision_guidance.json",
    }
    for name,path in pool_paths.items():
        pool=load(path)
        if name=="practice" and not pool:
            # Topic-wise generated practice is a future content layer. An empty pool is valid
            # until the first audited Practice package is published.
            print("practice: 0 entries; empty pool accepted until Practice content is published")
            continue
        missing=[k for k in canonical if k not in pool]
        extra=[k for k in pool if k not in canonical]
        mismatched=[k for k in canonical if k in pool and str(pool[k].get("title",""))!=str(canonical[k])]
        assert not missing and not extra and not mismatched, f"{name}: missing={len(missing)} extra={len(extra)} title_mismatches={len(mismatched)}"
        print(f"{name}: {len(pool)} entries; OK")

    quick=load("content/quick-learn/quick_cards.json")
    assert isinstance(quick,dict), "quick_cards.json: expected object/map"
    for card_id,card in quick.items():
        validate_quick_learn_entry(card, f"quick_cards.json[{card_id}]")
    quick_micro_ids={f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values()}
    stale_quick=[k for k in quick_micro_ids if k not in canonical]
    print(f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)} micro-topics; stale/non-canonical references: {len(stale_quick)}")

    home_learning=load("content/home/home-learning.json")
    assert isinstance(home_learning,dict), "home-learning.json: expected object"
    assert isinstance(home_learning.get("quick_learn"),dict), "home-learning.json: missing quick_learn object"
    validate_quick_learn_entry(home_learning["quick_learn"], "home-learning.json[quick_learn]")
    print("homeLearning.quick_learn: OK")

    practice=load("content/practice/practice_mcqs.json")
    assert isinstance(practice,dict), "practice_mcqs.json: expected object/map"
    practice_missing=[k for k in practice if k not in canonical]
    assert not practice_missing, f"practice: non-canonical micro-topic IDs: {len(practice_missing)}"
    for mid,item in practice.items():
        assert str(item.get("id",""))==mid+"P", f"practice: invalid component id for {mid}"
        assert str(item.get("microtopic_id",""))==mid, f"practice: invalid microtopic_id for {mid}"
        for q in item.get("questions",[]):
            assert isinstance(q,dict) and str(q.get("question","")).strip(), f"practice {mid}: missing question"
            assert isinstance(q.get("options"),list) and len(q["options"])>=2, f"practice {mid}: invalid options"
            assert str(q.get("correct_answer","")).strip(), f"practice {mid}: missing correct answer"
            assert str(q.get("explanation","")).strip(), f"practice {mid}: missing explanation"
    print(f"Practice packages: {len(practice)}; OK")

    questions=load("content/questions/questions.json")
    questions=questions if isinstance(questions,list) else [*questions.get("pyq",[]),*questions.get("practice",[])]
    assert questions, "questions.json: empty question pool"
    ids=[q.get("id") for q in questions]
    assert all(ids), "questions: missing question id"
    assert len(ids)==len(set(ids)), "questions: duplicate question ids"
    assert all(isinstance(q.get("options"),list) and len(q["options"])==4 for q in questions), "questions: invalid options"
    assert all(isinstance(q.get("answer"),int) and 0<=q["answer"]<4 for q in questions), "questions: invalid answer indexes"

    bad_mapping=[]
    for q in questions:
        key=(q.get("unit"),q.get("topic"),q.get("micro"))
        if any(v is not None for v in key):
            expected=f"{key[0]}-{key[1]}-{key[2]}"
            if expected not in canonical:
                bad_mapping.append(q["id"])

    unmapped=sum(any(q.get(k) is None for k in ("unit","topic","micro")) for q in questions)
    missing_explanations=sum(not str(q.get("explanation","")).strip() for q in questions)
    print(f"Canonical micro-topics: {len(canonical)}")
    print(f"Questions: {len(questions)}")
    print(f"Unmapped questions: {unmapped}")
    print(f"Non-canonical question mappings: {len(bad_mapping)}")
    print(f"Missing question explanations: {missing_explanations}")
    assert missing_explanations == 0, "questions: missing explanations"


if __name__ == "__main__":
    main()
