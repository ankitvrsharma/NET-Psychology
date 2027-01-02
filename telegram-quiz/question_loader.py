#!/usr/bin/env python3
"""Shared question-bank loader and state helpers for Telegram quiz automation."""
from __future__ import annotations

import json
import os
import re
import sys
import warnings
from collections import Counter
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent
DEFAULT_BOOK = ROOT / "data" / "question_bank.xlsx"
DEFAULT_STATE = ROOT / "posted_ids.json"
DEFAULT_OVERRIDES = ROOT.parent / "data" / "pyq_overrides.json"

DEFAULT_MIN_EXAM_YEAR = 2019
DEFAULT_ALLOWED_PAPERS = ("Paper II",)

_UNSET = object()

_ANSWER_RE = re.compile(r"(?:OPTION\s*)?([ABCD1234])(?:[.)])?")
_YEAR_RE = re.compile(r"\b(19\d{2}|20\d{2})\b")
_DIGITS_ONLY_RE = re.compile(r"\d+")
_LEGACY_ID_RE = re.compile(r"\d{4}-([A-Za-z]+_\d{4})-(Paper_[IVX]+)-Q(\d+)")
_ANSWER_MAP = {
    "A": 0,
    "B": 1,
    "C": 2,
    "D": 3,
    "1": 0,
    "2": 1,
    "3": 2,
    "4": 3,
}


def cell(row: dict[str, Any], *names: str) -> str:
    """Return the first non-empty stripped string value from the given column aliases."""
    for name in names:
        value = row.get(name)
        if value is not None and str(value).strip():
            return str(value).strip()
    return ""


def parse_answer_index(raw_value: Any) -> int | None:
    """Parse an unambiguous A-D or 1-4 answer key into a 0-based index (0..3)."""
    text = str(raw_value or "").strip().upper()
    if not text:
        return None
    match = _ANSWER_RE.fullmatch(text)
    if not match:
        return None
    return _ANSWER_MAP[match.group(1)]


def extract_exam_year(session: str) -> int | None:
    """Extract a 4-digit exam year from an Exam Session label."""
    match = _YEAR_RE.search(session or "")
    return int(match.group(1)) if match else None


def normalize_paper(paper: str) -> str:
    """Normalize paper names for case- and whitespace-insensitive comparisons."""
    return " ".join((paper or "").strip().split()).casefold()


def is_digits_only_passage(value: str) -> bool:
    """Detect column-shift regressions where a numeric PDF page lands in passage context."""
    text = (value or "").strip()
    return bool(text) and bool(_DIGITS_ONLY_RE.fullmatch(text))


def normalize_posted_id(raw_id: str) -> str:
    """Convert legacy hyphenated IDs to canonical pipe-delimited Session|Paper|QNo form."""
    text = str(raw_id or "").strip()
    if not text or "|" in text:
        return text
    match = _LEGACY_ID_RE.fullmatch(text)
    if not match:
        return text
    session = match.group(1).replace("_", " ")
    paper = match.group(2).replace("_", " ")
    qno = match.group(3)
    return f"{session}|{paper}|{qno}"


def read_posted_ids(state_path: Path | str = DEFAULT_STATE) -> list[str]:
    """Read posted_ids.json, normalizing legacy IDs and deduplicating in order."""
    path = Path(state_path)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(data, list):
        return []
    normalized: list[str] = []
    seen: set[str] = set()
    for entry in data:
        canonical = normalize_posted_id(entry)
        if canonical and canonical not in seen:
            seen.add(canonical)
            normalized.append(canonical)
    return normalized


def save_posted_ids(ids: list[str], state_path: Path | str = DEFAULT_STATE) -> None:
    """Persist normalized, deduplicated question IDs to posted_ids.json."""
    path = Path(state_path)
    normalized: list[str] = []
    seen: set[str] = set()
    for entry in ids:
        canonical = normalize_posted_id(entry)
        if canonical and canonical not in seen:
            seen.add(canonical)
            normalized.append(canonical)
    path.write_text(json.dumps(normalized, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def get_filter_config_from_env() -> tuple[int | None, tuple[str, ...] | None]:
    """Read MIN_EXAM_YEAR and ALLOWED_PAPERS from environment with Paper II / 2019+ defaults."""
    raw_year = os.getenv("MIN_EXAM_YEAR")
    if raw_year is None:
        min_exam_year: int | None = DEFAULT_MIN_EXAM_YEAR
    else:
        cleaned_year = raw_year.strip().lower()
        if cleaned_year in {"", "none", "all", "0"}:
            min_exam_year = None
        else:
            min_exam_year = int(cleaned_year)

    raw_papers = os.getenv("ALLOWED_PAPERS")
    if raw_papers is None:
        allowed_papers: tuple[str, ...] | None = DEFAULT_ALLOWED_PAPERS
    else:
        cleaned_papers = raw_papers.strip()
        if cleaned_papers.lower() in {"", "none", "all", "*"}:
            allowed_papers = None
        else:
            allowed_papers = tuple(
                part.strip() for part in cleaned_papers.split(",") if part.strip()
            )
            if not allowed_papers:
                allowed_papers = None

    return min_exam_year, allowed_papers


def canonical_pyq_id(session: str, qno: str) -> str:
    """Build canonical PYQ ID (e.g. 'June-2021-26') matching data/pyq_overrides.json."""
    slug = re.sub(r"\s+", "-", (session or "").strip())
    return f"{slug}-{(qno or '').strip()}" if slug and (qno or "").strip() else ""


def load_quarantined_pyq_ids(overrides_path: Path | str | None = DEFAULT_OVERRIDES) -> set[str]:
    """Load canonical PYQ IDs marked quarantined=true in data/pyq_overrides.json."""
    if overrides_path is None:
        return set()
    path = Path(overrides_path)
    if not path.exists():
        return set()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()
    overrides = data.get("overrides", {}) if isinstance(data, dict) else {}
    if not isinstance(overrides, dict):
        return set()
    return {
        str(qid).strip()
        for qid, entry in overrides.items()
        if isinstance(entry, dict) and entry.get("quarantined")
    }


def load_questions_with_stats(
    book_path: Path | str = DEFAULT_BOOK,
    *,
    min_exam_year: int | None | object = _UNSET,
    allowed_papers: tuple[str, ...] | list[str] | set[str] | None | object = _UNSET,
    overrides_path: Path | str | None = DEFAULT_OVERRIDES,
    strict_passage: bool = False,
    max_poll_question_len: int | None = None,
    max_poll_option_len: int | None = None,
    poll_question_overhead: int = 12,
    log_summary: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Load eligible questions from the Excel workbook and return (records, stats)."""
    path = Path(book_path)
    if not path.exists():
        raise FileNotFoundError(
            f"Missing {path}. Upload your workbook to telegram-quiz/data/question_bank.xlsx."
        )

    quarantined_ids = load_quarantined_pyq_ids(overrides_path)
    env_year, env_papers = get_filter_config_from_env()
    effective_min_year: int | None = env_year if min_exam_year is _UNSET else min_exam_year  # type: ignore[assignment]
    effective_papers = env_papers if allowed_papers is _UNSET else allowed_papers
    allowed_paper_set = (
        {normalize_paper(p) for p in effective_papers if str(p).strip()}
        if effective_papers is not None
        else None
    )

    wb = load_workbook(path, read_only=True, data_only=True)
    try:
        ws = wb["Question Bank"] if "Question Bank" in wb.sheetnames else wb.active
        sheet_title = ws.title
        rows = ws.iter_rows(values_only=True)
        try:
            header_row = next(rows)
        except StopIteration as exc:
            raise RuntimeError(f"Worksheet {sheet_title!r} is empty.") from exc
        headers = [str(v).strip() if v is not None else "" for v in header_row]

        records: list[dict[str, Any]] = []
        skipped_reasons: Counter[str] = Counter()
        invalid_answer_values: Counter[str] = Counter()
        numeric_passage_rows: list[int] = []
        sessions_loaded: Counter[str] = Counter()
        total_rows = 0

        for row_num, row in enumerate(rows, start=2):
            if all(v is None or not str(v).strip() for v in row):
                continue
            total_rows += 1
            item = dict(zip(headers, row))

            session = cell(item, "Exam Session", "Exam Cycle / Session")
            paper = cell(item, "Paper")
            qno = cell(item, "Q No.", "Question No.", "Question Number")
            year = extract_exam_year(session)

            if effective_min_year is not None and (year is None or year < effective_min_year):
                skipped_reasons["filtered_year"] += 1
                continue

            if allowed_paper_set is not None and normalize_paper(paper) not in allowed_paper_set:
                skipped_reasons["filtered_paper"] += 1
                continue

            if (
                quarantined_ids
                and normalize_paper(paper) == "paper ii"
                and canonical_pyq_id(session, qno) in quarantined_ids
            ):
                skipped_reasons["quarantined"] += 1
                continue

            passage = cell(item, "Shared Passage / Case Context", "Passage / Case Context")
            if is_digits_only_passage(passage):
                numeric_passage_rows.append(row_num)
                message = (
                    f"Row {row_num} ({session} | {paper} | Q{qno}): "
                    f"'Shared Passage / Case Context' contains digits only ({passage!r}), "
                    "indicating a likely column shift."
                )
                if strict_passage:
                    raise ValueError(message)
                warnings.warn(message, UserWarning, stacklevel=2)
                print(f"WARNING: {message}", file=sys.stderr)
                skipped_reasons["numeric_passage"] += 1
                continue

            question_stem = cell(item, "Question / Instructions", "Question")
            list_one = cell(item, "List I — Items", "List I - Items", "List I")
            list_two = cell(item, "List II — Items", "List II - Items", "List II")
            parts = [part for part in (passage, question_stem, list_one, list_two) if part]
            full_question = "\n\n".join(parts)

            options = [cell(item, f"Option {c}") for c in "ABCD"]
            raw_answer = cell(item, "Correct Option", "Answer (as printed in PDF)", "Answer")
            answer_index = parse_answer_index(raw_answer)

            rid = "|".join(x for x in (session, paper, qno) if x)
            source = " · ".join(x for x in (session, paper) if x)

            if not rid or not full_question or any(not opt for opt in options):
                skipped_reasons["missing_fields"] += 1
                continue

            if answer_index is None:
                skipped_reasons["invalid_answer_key"] += 1
                invalid_answer_values[raw_answer or "<empty>"] += 1
                continue

            if max_poll_option_len is not None and any(
                len(opt) > max_poll_option_len for opt in options
            ):
                skipped_reasons["poll_length_limit"] += 1
                continue

            if (
                max_poll_question_len is not None
                and len(full_question) + len(source) + poll_question_overhead
                > max_poll_question_len
            ):
                skipped_reasons["poll_length_limit"] += 1
                continue

            records.append(
                {
                    "id": rid,
                    "question": full_question,
                    "options": options,
                    "correct": answer_index,
                    "source": source,
                    "session": session,
                    "paper": paper,
                    "year": year,
                    "qno": qno,
                }
            )
            sessions_loaded[session] += 1
    finally:
        wb.close()

    stats: dict[str, Any] = {
        "sheet": sheet_title,
        "headers": headers,
        "total_rows": total_rows,
        "loaded_count": len(records),
        "sessions": dict(sessions_loaded),
        "skipped_total": sum(skipped_reasons.values()),
        "skipped_reasons": dict(skipped_reasons),
        "invalid_answer_values": dict(invalid_answer_values),
        "numeric_passage_rows": numeric_passage_rows,
        "min_exam_year": effective_min_year,
        "allowed_papers": list(effective_papers) if effective_papers is not None else None,
    }

    if log_summary:
        reason_parts = ", ".join(
            f"{reason}={count}" for reason, count in sorted(skipped_reasons.items())
        )
        detail = f" ({reason_parts})" if reason_parts else ""
        print(
            f"Loaded {len(records)} eligible questions across {len(sessions_loaded)} session(s) "
            f"from {path.name}; skipped {stats['skipped_total']} row(s){detail}."
        )
        if invalid_answer_values:
            key_summary = ", ".join(
                f"{key!r}:{count}"
                for key, count in sorted(invalid_answer_values.items())
            )
            print(f"Skipped non-standard/multi-key answer rows: {key_summary}.")

    if not records:
        raise RuntimeError(
            f"No eligible questions in {sheet_title!r}; columns={headers!r}; "
            f"skipped={dict(skipped_reasons)!r}"
        )

    return records, stats


def load_questions(
    book_path: Path | str = DEFAULT_BOOK,
    *,
    min_exam_year: int | None | object = _UNSET,
    allowed_papers: tuple[str, ...] | list[str] | set[str] | None | object = _UNSET,
    overrides_path: Path | str | None = DEFAULT_OVERRIDES,
    strict_passage: bool = False,
    max_poll_question_len: int | None = None,
    max_poll_option_len: int | None = None,
    poll_question_overhead: int = 12,
    log_summary: bool = True,
) -> list[dict[str, Any]]:
    """Load eligible questions from the Excel workbook using shared parsing and filtering."""
    records, _ = load_questions_with_stats(
        book_path,
        min_exam_year=min_exam_year,
        allowed_papers=allowed_papers,
        overrides_path=overrides_path,
        strict_passage=strict_passage,
        max_poll_question_len=max_poll_question_len,
        max_poll_option_len=max_poll_option_len,
        poll_question_overhead=poll_question_overhead,
        log_summary=log_summary,
    )
    return records
