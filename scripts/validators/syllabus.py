"""Syllabus parity, canonical metadata, alignment, and practice pool validators."""
from collections import defaultdict
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]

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
    assert isinstance(syllabus, dict) and isinstance(syllabus.get("units"), list) and syllabus["units"], (
        "syllabus-index.json: invalid units structure"
    )
    canonical = {}
    canonical_meta = {}
    for unit in syllabus["units"]:
        assert is_numeric_syllabus_id(unit.get("id")), (
            f"syllabus-index.json: invalid unit id: {unit.get('id')!r}"
        )
        for topic in unit.get("topics", []):
            assert is_numeric_syllabus_id(topic.get("id")), (
                f"syllabus-index.json: invalid topic id in unit {unit['id']}: {topic.get('id')!r}"
            )
            for micro in topic.get("microtopics", []):
                assert is_numeric_syllabus_id(micro.get("id")), (
                    f"syllabus-index.json: invalid microtopic id in {unit['id']}-{topic['id']}: {micro.get('id')!r}"
                )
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


def check_explanation_alignment(
    pool,
    canonical_meta,
    pool_name="microtopics",
    field_names=("expert_explanation", "explanation"),
    strict_token_overlap=False,
):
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


def validate_home_learning(home_learning, canonical):
    """Validate home-learning.json fallback card alignment and scaffold hygiene."""
    errors = []
    if not isinstance(home_learning, dict):
        return ["home-learning.json: expected object"]
    home_quick = home_learning.get("quick_learn")
    if not isinstance(home_quick, dict):
        return ["home-learning.json: missing quick_learn object"]
    mid = f"{home_quick.get('unit')}-{home_quick.get('topic')}-{home_quick.get('micro')}"
    if mid not in canonical:
        errors.append(f"home-learning.json: non-canonical quick_learn micro-topic {mid}")
    elif str(home_quick.get("title", "")) != str(canonical[mid]):
        errors.append(
            f"home-learning.json: quick_learn title mismatch ({home_quick.get('title')!r} != {canonical[mid]!r})"
        )
    if "DISTINCTION / CAUTION" in str(home_quick.get("explanation", "")):
        errors.append("home-learning.json: leaked DISTINCTION / CAUTION scaffold text in quick_learn.explanation")
    return errors
