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
    DEFAULT_MIN_EXAM_YEAR,
    DEFAULT_STATE,
    cell,
    extract_exam_year,
    is_digits_only_passage,
    load_questions_with_stats,
    normalize_paper,
    normalize_posted_id,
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

MIN_ELIGIBLE_QUESTIONS = 1360
MIN_ELIGIBLE_SESSIONS = 14
_LETTER_ONLY_RE = re.compile(r"[ABCD]", re.IGNORECASE)
_LEADING_PAGE_NUM_RE = re.compile(r"^\d+\s*(?:\n|$)")


def validate_workbook(
    book_path: Path | str = DEFAULT_BOOK,
    *,
    state_path: Path | str | None = DEFAULT_STATE,
    min_eligible: int = MIN_ELIGIBLE_QUESTIONS,
    min_sessions: int = MIN_ELIGIBLE_SESSIONS,
) -> list[str]:
    """Validate workbook schema, column alignment, session coverage, and posted_ids state.

    Returns a list of error strings (empty list means validation passed).
    """
    errors: list[str] = []
    path = Path(book_path)
    if not path.exists():
        return [f"Workbook not found: {path}"]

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
        raw_sessions_2019_paper2: Counter[str] = Counter()

        allowed_paper_set = {normalize_paper(p) for p in DEFAULT_ALLOWED_PAPERS}

        for row_num, row in enumerate(rows, start=2):
            if all(v is None or not str(v).strip() for v in row):
                continue
            item = dict(zip(headers, row))
            session = cell(item, "Exam Session", "Exam Cycle / Session")
            paper = cell(item, "Paper")
            passage = cell(item, "Shared Passage / Case Context", "Passage / Case Context")
            pdf_page = cell(item, "Source PDF Page")
            year = extract_exam_year(session)

            if is_digits_only_passage(passage):
                numeric_passage_rows.append(row_num)
            if pdf_page and _LETTER_ONLY_RE.fullmatch(pdf_page):
                letter_pdf_page_rows.append(row_num)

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

    if errors:
        return errors

    try:
        records, stats = load_questions_with_stats(
            path,
            min_exam_year=DEFAULT_MIN_EXAM_YEAR,
            allowed_papers=DEFAULT_ALLOWED_PAPERS,
            strict_passage=True,
            log_summary=False,
        )
    except Exception as exc:
        errors.append(f"Shared loader failed on {path.name}: {exc}")
        return errors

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
    parser.add_argument("--min-eligible", type=int, default=MIN_ELIGIBLE_QUESTIONS)
    parser.add_argument("--min-sessions", type=int, default=MIN_ELIGIBLE_SESSIONS)
    args = parser.parse_args(argv)

    state_arg = None if args.no_state else args.state
    errors = validate_workbook(
        args.workbook,
        state_path=state_arg,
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
