#!/usr/bin/env python3
"""Unified single-entrypoint facade for modular static content validators."""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.validators.quality import (
    BASELINE_PATH,
    BOILERPLATE_RECALL_ANSWERS,
    BOILERPLATE_RECALL_PREFIXES,
    CANONICAL_REVISION_FIELDS,
    GENERIC_REVISION_CHECKS,
    GENERIC_TAKEAWAY,
    HARD_ZERO_METRICS,
    LEARNER_TEXT_FIELDS,
    LEGACY_REVISION_KEYS,
    PLACEHOLDER_RE,
    RAW_SOURCE_FOOTER_LINE_RE,
    RAW_SOURCE_IDS,
    SCAFFOLD_HEADING_LINE_RE,
    audit_all_pools,
    check_quality_ratchet,
    has_raw_source_id_footer,
    has_scaffold_label,
    is_boilerplate_recall_answer,
    is_generic_revision_check,
    is_placeholder_text,
    is_record_quarantined,
)
from scripts.validators.questions import (
    EXPLANATION_PREFIX_RE,
    LEDGER_PATH,
    WORKBOOK_PATH,
    check_explanation_consistency,
    check_pyq_answer_key_parity,
    compute_question_counts,
    load_workbook_pyq_answers,
    parse_answer_token,
    question_category,
    validate_questions,
)
from scripts.validators.quick_learn import (
    RAW_HTML_TAG_RE,
    RELATIVE_HTML_HREF_RE,
    UNSAFE_HREF_CHARS_RE,
    check_quick_cards_titles,
    has_raw_html_tag,
    is_safe_quick_learn_href,
    validate_quick_learn_entry,
)
from scripts.validators.syllabus import (
    ALLOWED_DUPLICATE_EXPLANATION_PAIRS,
    ALLOWED_DUPLICATE_SYLLABUS_TITLES,
    DEFINITIONAL_VERBS,
    STOPWORDS,
    build_canonical_metadata,
    check_duplicate_explanations,
    check_duplicate_syllabus_titles,
    check_explanation_alignment,
    check_prompt_title_alignment,
    domain_tokens,
    has_domain_token_overlap,
    is_numeric_syllabus_id,
    load,
    normalize_text,
    validate_home_learning,
    validate_practice_pool,
)
from scripts.validators.verification import (
    MICROTOPIC_BUCKETS,
    VERIFICATION_BUCKETS,
    VERIFICATION_STATUSES,
    validate_verification_state,
)


def _run_validation(
    root: Path = ROOT,
    baseline_path: Path | None = None,
    write_baseline: bool = False,
    quiet: bool = False,
    questions_path: Path | str | None = None,
    write_counts: bool = False,
) -> tuple[bool, list[str], list[str], dict]:
    root = Path(root)
    is_main_repo = root.resolve() == ROOT.resolve()
    errors: list[str] = []
    warnings: list[str] = []

    syllabus = load(root / "data/syllabus-index.json")
    try:
        canonical, canonical_meta = build_canonical_metadata(syllabus)
    except AssertionError as exc:
        errors.append(str(exc))
        return False, errors, warnings, {}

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
        missing = [k for k in canonical if k not in pool]
        extra = [k for k in pool if k not in canonical]
        mismatched = [k for k in canonical if k in pool and str(pool[k].get("title", "")) != str(canonical[k])]
        if missing or extra or mismatched:
            errors.append(
                f"{name}: missing={len(missing)} extra={len(extra)} title_mismatches={len(mismatched)}"
            )
        elif not quiet:
            print(f"{name}: {len(pool)} entries; OK")

    # Cross-pool alignment & duplicate explanation checks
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

    # Quick Learn cards safety & canonical alignment
    quick = load(root / "content/quick-learn/quick_cards.json")
    if not isinstance(quick, dict):
        errors.append("quick_cards.json: expected object/map")
        quick_id_set = set()
    else:
        for card_id, card in quick.items():
            try:
                validate_quick_learn_entry(card, f"quick_cards.json[{card_id}]")
            except AssertionError as exc:
                errors.append(str(exc))
        quick_micro_ids = {f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values() if isinstance(v, dict)}
        stale_quick = [k for k in quick_micro_ids if k not in canonical]
        uncovered_quick = [k for k in canonical if k not in quick_micro_ids]
        if stale_quick:
            errors.append(f"quickLearn: stale/non-canonical references: {len(stale_quick)}")
        if uncovered_quick:
            errors.append(f"quickLearn: uncovered canonical micro-topics: {len(uncovered_quick)}")
        errors.extend(check_quick_cards_titles(quick, canonical))
        quick_id_set = {str(k) for k in quick.keys()}
        if not quiet:
            print(
                f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)}/{len(canonical)} micro-topics; "
                f"stale/non-canonical references: {len(stale_quick)}"
            )

    # Home learning fallback card (when present)
    home_path = root / "content/home/home-learning.json"
    if home_path.exists():
        home_learning = load(home_path)
        home_errors = validate_home_learning(home_learning, canonical)
        errors.extend(home_errors)
        if isinstance(home_learning, dict) and isinstance(home_learning.get("quick_learn"), dict):
            try:
                validate_quick_learn_entry(home_learning["quick_learn"], "home-learning.json[quick_learn]")
            except AssertionError as exc:
                errors.append(str(exc))
        if not home_errors and not quiet:
            print("homeLearning.quick_learn: OK")

    # Practice packages
    practice = load(root / "content/practice/practice_mcqs.json")
    if isinstance(practice, dict) and not practice:
        if not quiet:
            print("practice: 0 entries; empty pool accepted until Practice content is published")
    else:
        try:
            pkg_count, mcq_count, pct = validate_practice_pool(practice, canonical)
            if not quiet:
                print(f"Practice packages: {pkg_count} ({mcq_count} MCQs, {pct:.1f}% coverage); OK")
        except AssertionError as exc:
            errors.append(str(exc))

    # Question bank & PYQ integrity
    q_path = Path(questions_path) if questions_path is not None else (root / "content/questions/questions.json")
    if not q_path.is_absolute():
        q_path = root / q_path
    qstore = load(q_path)
    pyq_questions = qstore if isinstance(qstore, list) else list(qstore.get("pyq", []))
    questions = qstore if isinstance(qstore, list) else [*qstore.get("pyq", []), *qstore.get("practice", [])]

    q_errors, q_stats = validate_questions(questions, canonical)
    errors.extend(q_errors)

    exp_errors = check_explanation_consistency(questions)
    errors.extend(exp_errors)

    if write_counts:
        counts_path = root / "data/question-counts.json"
        counts = compute_question_counts(qstore)
        counts_path.write_text(json.dumps(counts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if not quiet:
            print(f"Wrote question counts to {counts_path}")

    if not quiet:
        print(f"Canonical micro-topics: {len(canonical)}")
        print(f"Questions: {len(questions)}")
        print(f"Unmapped questions: {q_stats['unmapped']}")
        print(f"Non-canonical question mappings: {q_stats['bad_mapping']}")
        print(f"Quarantined questions: {q_stats['quarantined']}")
        print(f"Explanation status: verified={q_stats['verified']}, boilerplate={q_stats['boilerplate']}")
        if warnings:
            print(f"Explanation domain-token flags (informational): {len(warnings)}")

    # 3-way PYQ answer-key parity (ledger + workbook)
    ledger_path = root / "data/pyq-answer-key-ledger.json"
    workbook_path = root / "telegram-quiz/data/question_bank.xlsx"
    if is_main_repo or (ledger_path.exists() and workbook_path.exists()):
        if not ledger_path.exists():
            errors.append(f"Missing canonical answer-key ledger: {ledger_path}")
        elif not workbook_path.exists():
            errors.append(f"Missing workbook: {workbook_path}")
        else:
            ledger = load(ledger_path)
            workbook_answers = load_workbook_pyq_answers(workbook_path)
            parity_errors = check_pyq_answer_key_parity(pyq_questions, ledger, workbook_answers)
            errors.extend(parity_errors)
            if not parity_errors and not quiet:
                print(f"PYQ answer-key ledger & workbook parity: {len(pyq_questions)} PYQs; 0 conflicts; OK")

    # Verification state
    verification_path = root / "data/verification-state.json"
    if verification_path.exists():
        verification_state = load(verification_path)
        question_id_set = {str(q.get("id")) for q in questions if q.get("id")}
        try:
            verified_entries = validate_verification_state(
                verification_state,
                set(canonical),
                question_id_set,
                quick_id_set,
            )
            if not quiet:
                print(f"Verification state entries: {verified_entries}; OK")
        except AssertionError as exc:
            errors.append(str(exc))
    elif is_main_repo:
        errors.append(f"Missing verification state file: {verification_path}")

    # Multi-pool quality ratchet
    ratchet_errors, metrics = check_quality_ratchet(
        root=root,
        canonical_count=len(canonical),
        baseline_path=baseline_path,
        write_baseline=write_baseline,
        quiet=quiet,
    )
    errors.extend(ratchet_errors)

    if not quiet:
        print("\nMulti-pool quality audit:")
        for pool_name, pool_metrics in metrics.items():
            summary = ", ".join(f"{k}={v}" for k, v in pool_metrics.items())
            print(f"  {pool_name}: {summary}")

    return len(errors) == 0, errors, warnings, metrics


def validate_repository(
    root: Path = ROOT,
    baseline_path: Path | None = None,
    write_baseline: bool = False,
    quiet: bool = False,
) -> tuple[bool, list[str], dict]:
    ok, errors, _, metrics = _run_validation(
        root=root,
        baseline_path=baseline_path,
        write_baseline=write_baseline,
        quiet=quiet,
    )
    return ok, errors, metrics


def validate_all(root: Path = ROOT, verbose: bool = True) -> tuple[list[str], list[str]]:
    _, errors, warnings, _ = _run_validation(root=root, quiet=not verbose)
    return errors, warnings


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate canonical static psychology content pools, PYQ parity, verification state, and quality ratchets."
    )
    parser.add_argument(
        "--write-counts",
        action="store_true",
        help="Write derived per-microtopic question counts to data/question-counts.json",
    )
    parser.add_argument(
        "--write-baseline",
        action="store_true",
        help="Write current defect counts to data/content-quality-baseline.json",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Output audit metrics and errors as JSON",
    )
    parser.add_argument(
        "--questions",
        default=None,
        help="Optional custom path to questions JSON file",
    )
    args = parser.parse_args(argv)

    ok, errors, _, metrics = _run_validation(
        root=ROOT,
        baseline_path=BASELINE_PATH,
        write_baseline=args.write_baseline,
        quiet=args.json,
        questions_path=args.questions,
        write_counts=args.write_counts,
    )
    if args.json:
        print(json.dumps({"ok": ok, "errors": errors, "pools": metrics}, ensure_ascii=False, indent=2))
    elif errors:
        print("\nCONTENT VALIDATION FAILED:", file=sys.stderr)
        for err in errors[:50]:
            print(f"  - {err}", file=sys.stderr)
        if len(errors) > 50:
            print(f"  ... and {len(errors) - 50} more error(s)", file=sys.stderr)
    else:
        print("All content integrity and quality checks passed.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
