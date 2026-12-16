import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import clean_pyq_bank as cpb


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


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


def main(argv=None):
    parser = argparse.ArgumentParser(description="Validate canonical static psychology content pools.")
    parser.add_argument("--questions", default="content/questions/questions.json", help="Path to questions JSON file.")
    args = parser.parse_args(argv)

    syllabus = load(ROOT / "data/syllabus-index.json")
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
        "practice": "content/practice/practice_mcqs.json",
    }
    for name, path in pool_paths.items():
        pool = load(ROOT / path)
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

    quick = load(ROOT / "content/quick-learn/quick_cards.json")
    quick_micro_ids = {f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values()}
    stale_quick = [k for k in quick_micro_ids if k not in canonical]
    print(f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)} micro-topics; stale/non-canonical references: {len(stale_quick)}")

    practice = load(ROOT / "content/practice/practice_mcqs.json")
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

    q_path = Path(args.questions)
    if not q_path.is_absolute():
        q_path = ROOT / q_path
    qstore = load(q_path)
    questions = qstore if isinstance(qstore, list) else [*qstore.get("pyq", []), *qstore.get("practice", [])]
    q_errors, q_stats = validate_questions(questions, canonical)

    print(f"Canonical micro-topics: {len(canonical)}")
    print(f"Questions: {len(questions)}")
    print(f"Unmapped questions: {q_stats['unmapped']}")
    print(f"Non-canonical question mappings: {q_stats['bad_mapping']}")
    print(f"Quarantined questions: {q_stats['quarantined']}")
    print(f"Explanation status: verified={q_stats['verified']}, boilerplate={q_stats['boilerplate']}")
    if q_errors:
        for err in q_errors[:25]:
            print(f"ERROR: {err}", file=sys.stderr)
        raise SystemExit(f"questions validation failed with {len(q_errors)} error(s)")


if __name__ == "__main__":
    main()
