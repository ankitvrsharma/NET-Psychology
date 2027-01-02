#!/usr/bin/env python3
"""Validate telegram-quiz/data/question_bank.xlsx and posted_ids.json for CI."""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

from openpyxl import load_workbook

from question_loader import (
    DEFAULT_ALLOWED_PAPERS,
    DEFAULT_BOOK,
    DEFAULT_LEDGER,
    DEFAULT_MIN_EXAM_YEAR,
    DEFAULT_QUESTIONS_JSON,
    DEFAULT_STATE,
    cell,
    extract_exam_year,
    is_digits_only_passage,
    load_ledger_index,
    load_quarantined_pyqs,
    load_questions_with_stats,
    normalize_paper,
    normalize_posted_id,
    normalize_session_key,
    parse_answer_index,
    parse_question_number,
)

REQUIRED_HEADERS = (
    "Exam Session",
    "Paper",
    "Q No.",
    "Question / Instructions",
    "Option A",
    "Option B",
    "Option C",
    "Option D",
    "Correct Option",
    "Shared Passage / Case Context",
    "Source PDF Page",
)

MIN_ELIGIBLE_QUESTIONS = 1380
MIN_ELIGIBLE_SESSIONS = 14
_LETTER_ONLY_RE = re.compile(r"[ABCD]", re.IGNORECASE)
_LEADING_PAGE_NUM_RE = re.compile(r"^\d+\s*(?:\n|$)")


_UNSET = object()


def validate_workbook(
    book_path: Path | str = DEFAULT_BOOK,
    *,
    state_path: Path | str | None = DEFAULT_STATE,
    ledger_path: Path | str | None | object = _UNSET,
    questions_path: Path | str | None | object = _UNSET,
    min_eligible: int = MIN_ELIGIBLE_QUESTIONS,
    min_sessions: int = MIN_ELIGIBLE_SESSIONS,
) -> list[str]:
    """Validate workbook schema, column alignment, ledger parity, quarantine exclusion, and posted_ids state.

    Returns a list of error strings (empty list means validation passed).
    """
    errors: list[str] = []
    path = Path(book_path)
    if not path.exists():
        return [f"Workbook not found: {path}"]

    is_default_book = path.resolve() == DEFAULT_BOOK.resolve()
    effective_ledger_path = (
        (DEFAULT_LEDGER if is_default_book else None)
        if ledger_path is _UNSET
        else ledger_path
    )
    effective_questions_path = (
        (DEFAULT_QUESTIONS_JSON if is_default_book else None)
        if questions_path is _UNSET
        else questions_path
    )

    ledger_index: dict[tuple[str, int], dict[str, object]] = {}
    if effective_ledger_path is not None:
        try:
            ledger_index = load_ledger_index(effective_ledger_path)
        except Exception as exc:
            errors.append(f"Canonical ledger validation failed: {exc}")
            return errors

    quarantined_index = (
        load_quarantined_pyqs(effective_questions_path)
        if effective_questions_path is not None
        else {}
    )

    wb = load_workbook(path, read_only=True, data_only=True)
    try:
        if "Question Bank" not in wb.sheetnames:
            return [
                f"Expected worksheet 'Question Bank' in {path.name}; found {wb.sheetnames!r}."
            ]
        ws = wb["Question Bank"]
        rows = ws.iter_rows(values_only=True)
        try:
            header_row = next(rows)
        except StopIteration:
            return [f"Worksheet 'Question Bank' in {path.name} is empty."]
        headers = [str(v).strip() if v is not None else "" for v in header_row]
        missing_headers = [h for h in REQUIRED_HEADERS if h not in headers]
        if missing_headers:
            errors.append(f"Missing required headers: {missing_headers!r}")
            return errors

        numeric_passage_rows: list[int] = []
        letter_pdf_page_rows: list[int] = []
        ledger_mismatches: list[str] = []
        raw_sessions_2019_paper2: Counter[str] = Counter()

        allowed_paper_set = {normalize_paper(p) for p in DEFAULT_ALLOWED_PAPERS}

        for row_num, row in enumerate(rows, start=2):
            if all(v is None or not str(v).strip() for v in row):
                continue
            item = dict(zip(headers, row))
            session = cell(item, "Exam Session", "Exam Cycle / Session")
            paper = cell(item, "Paper")
            qno = cell(item, "Q No.", "Question No.", "Question Number")
            raw_answer = cell(item, "Correct Option", "Answer (as printed in PDF)", "Answer")
            passage = cell(item, "Shared Passage / Case Context", "Passage / Case Context")
            pdf_page = cell(item, "Source PDF Page")
            year = extract_exam_year(session)

            if is_digits_only_passage(passage):
                numeric_passage_rows.append(row_num)
            if pdf_page and _LETTER_ONLY_RE.fullmatch(pdf_page):
                letter_pdf_page_rows.append(row_num)

            if normalize_paper(paper) == "paper ii" and ledger_index:
                qno_int = parse_question_number(qno)
                sq_key = (normalize_session_key(session), qno_int)
                if sq_key[0] and qno_int is not None and sq_key in ledger_index:
                    ledger_entry = ledger_index[sq_key]
                    answer_index = parse_answer_index(raw_answer)
                    if answer_index != ledger_entry["answer"]:
                        ledger_mismatches.append(
                            f"Row {row_num} ({ledger_entry['id']}): workbook answer {raw_answer!r} "
                            f"({answer_index}) != ledger {ledger_entry['answer_letter']!r} "
                            f"({ledger_entry['answer']})"
                        )

            if (
                year is not None
                and year >= DEFAULT_MIN_EXAM_YEAR
                and normalize_paper(paper) in allowed_paper_set
            ):
                raw_sessions_2019_paper2[session] += 1
    finally:
        wb.close()

    if numeric_passage_rows:
        sample = numeric_passage_rows[:10]
        errors.append(
            f"Column-shift detected: {len(numeric_passage_rows)} row(s) have digits-only "
            f"'Shared Passage / Case Context' (sample rows: {sample})."
        )

    if letter_pdf_page_rows:
        sample = letter_pdf_page_rows[:10]
        errors.append(
            f"Column-shift detected: {len(letter_pdf_page_rows)} row(s) have letter answer keys "
            f"in 'Source PDF Page' (sample rows: {sample})."
        )

    if ledger_mismatches:
        sample = "; ".join(ledger_mismatches[:10])
        errors.append(
            f"Ledger parity failed: {len(ledger_mismatches)} workbook row(s) disagree with "
            f"data/pyq-answer-key-ledger.json ({sample})."
        )

    if errors:
        return errors

    try:
        records, stats = load_questions_with_stats(
            path,
            min_exam_year=DEFAULT_MIN_EXAM_YEAR,
            allowed_papers=DEFAULT_ALLOWED_PAPERS,
            strict_passage=True,
            ledger_path=effective_ledger_path,
            questions_path=effective_questions_path,
            log_summary=False,
        )
    except Exception as exc:
        errors.append(f"Shared loader failed on {path.name}: {exc}")
        return errors

    if quarantined_index:
        loaded_keys = {
            (normalize_session_key(r["session"]), parse_question_number(r["qno"]))
            for r in records
        }
        leaked_quarantined = [
            info["id"]
            for sq_key, info in quarantined_index.items()
            if sq_key in loaded_keys
        ]
        if leaked_quarantined:
            errors.append(
                f"Quarantine check failed: {len(leaked_quarantined)} quarantined PYQ(s) leaked "
                f"into eligible pool: {sorted(leaked_quarantined)}."
            )
        expected_2019_quarantined = {
            info["id"]
            for info in quarantined_index.values()
            if (info.get("year") or 0) >= DEFAULT_MIN_EXAM_YEAR and info.get("id")
        }
        excluded_set = set(stats.get("quarantined_excluded", []))
        unmatched_quarantined = sorted(expected_2019_quarantined - excluded_set)
        if unmatched_quarantined:
            errors.append(
                f"Quarantine check failed: {len(unmatched_quarantined)} quarantined 2019+ PYQ(s) "
                f"lacked an exclusion match in {path.name}: {unmatched_quarantined}."
            )

    loaded_sessions = stats["sessions"]
    if len(records) < min_eligible:
        errors.append(
            f"Eligible 2019+ Paper II count too low: found {len(records)}, expected >= {min_eligible}."
        )
    if len(loaded_sessions) < min_sessions:
        errors.append(
            f"Eligible 2019+ Paper II session count too low: found {len(loaded_sessions)}, "
            f"expected >= {min_sessions}."
        )

    # Check that no 2019+ Paper II session present in the workbook was dropped or mostly excluded.
    for session, total_count in raw_sessions_2019_paper2.items():
        loaded_count = loaded_sessions.get(session, 0)
        if loaded_count == 0:
            errors.append(
                f"Exam session {session!r} has {total_count} Paper II rows but 0 eligible questions."
            )
        elif total_count >= 10 and (loaded_count / total_count) < 0.85:
            errors.append(
                f"Exam session {session!r} retained only {loaded_count}/{total_count} eligible "
                "questions (< 85%); check answer keys or column alignment."
            )

    # Guardrail checks on loaded pool
    paper_iii_rows = [r["id"] for r in records if normalize_paper(r["paper"]) != "paper ii"]
    if paper_iii_rows:
        errors.append(f"Unexpected non-Paper II rows in default pool: {paper_iii_rows[:5]}")

    pre_2019_rows = [r["id"] for r in records if (r["year"] or 0) < DEFAULT_MIN_EXAM_YEAR]
    if pre_2019_rows:
        errors.append(f"Unexpected pre-2019 rows in default pool: {pre_2019_rows[:5]}")

    leading_page_stems = [
        r["id"]
        for r in records
        if (r["year"] or 0) >= 2024 and _LEADING_PAGE_NUM_RE.match(r["question"].strip())
    ]
    if leading_page_stems:
        errors.append(
            f"{len(leading_page_stems)} 2024+ question stem(s) begin with a numeric PDF page "
            f"number (sample: {leading_page_stems[:5]})."
        )

    # Validate posted_ids.json format if provided and present
    if state_path is not None:
        sp = Path(state_path)
        if sp.exists():
            try:
                raw_ids = json.loads(sp.read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                errors.append(f"Could not parse {sp.name}: {exc}")
            else:
                if not isinstance(raw_ids, list):
                    errors.append(f"{sp.name} must contain a JSON list.")
                else:
                    non_canonical = [
                        entry
                        for entry in raw_ids
                        if normalize_posted_id(entry) != str(entry).strip() or "|" not in str(entry)
                    ]
                    if non_canonical:
                        errors.append(
                            f"{sp.name} contains {len(non_canonical)} non-canonical/legacy ID(s) "
                            f"(sample: {non_canonical[:5]})."
                        )
                    if len(raw_ids) != len(set(raw_ids)):
                        errors.append(
                            f"{sp.name} contains duplicate IDs "
                            f"({len(raw_ids)} total vs {len(set(raw_ids))} unique)."
                        )

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate Telegram quiz workbook and state.")
    parser.add_argument("--workbook", type=Path, default=DEFAULT_BOOK, help="Path to question_bank.xlsx")
    parser.add_argument(
        "--state",
        type=Path,
        default=DEFAULT_STATE,
        help="Path to posted_ids.json (pass --no-state to skip)",
    )
    parser.add_argument("--no-state", action="store_true", help="Skip posted_ids.json validation")
    parser.add_argument(
        "--ledger",
        type=Path,
        default=DEFAULT_LEDGER,
        help="Path to pyq-answer-key-ledger.json (pass --no-ledger to skip)",
    )
    parser.add_argument("--no-ledger", action="store_true", help="Skip canonical ledger parity validation")
    parser.add_argument(
        "--questions",
        type=Path,
        default=DEFAULT_QUESTIONS_JSON,
        help="Path to content/questions/questions.json (pass --no-questions to skip)",
    )
    parser.add_argument("--no-questions", action="store_true", help="Skip quarantine exclusion validation")
    parser.add_argument("--min-eligible", type=int, default=MIN_ELIGIBLE_QUESTIONS)
    parser.add_argument("--min-sessions", type=int, default=MIN_ELIGIBLE_SESSIONS)
    args = parser.parse_args(argv)

    state_arg = None if args.no_state else args.state
    ledger_arg = None if args.no_ledger else args.ledger
    questions_arg = None if args.no_questions else args.questions
    errors = validate_workbook(
        args.workbook,
        state_path=state_arg,
        ledger_path=ledger_arg,
        questions_path=questions_arg,
        min_eligible=args.min_eligible,
        min_sessions=args.min_sessions,
    )
    if errors:
        print("Workbook validation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    records, stats = load_questions_with_stats(
        args.workbook,
        min_exam_year=DEFAULT_MIN_EXAM_YEAR,
        allowed_papers=DEFAULT_ALLOWED_PAPERS,
        strict_passage=True,
        ledger_path=ledger_arg,
        questions_path=questions_arg,
        log_summary=False,
    )
    print(
        f"Workbook validation PASSED: {len(records)} eligible Paper II questions across "
        f"{len(stats['sessions'])} sessions ({DEFAULT_MIN_EXAM_YEAR}+); "
        f"skipped={stats['skipped_reasons']}."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
