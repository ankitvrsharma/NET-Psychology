#!/usr/bin/env python3
"""Deterministic static content and syllabus integrity validator."""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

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


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def normalize_text(value):
    return re.sub(r"\s+", " ", str(value or "").strip().lower())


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
        "practice": root / "content/practice/practice_mcqs.json",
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

    practice = loaded_pools["practice"]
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
