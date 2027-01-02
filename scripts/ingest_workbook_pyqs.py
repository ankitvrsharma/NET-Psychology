#!/usr/bin/env python3
"""Idempotent ingestion bridge from telegram-quiz/data/question_bank.xlsx to content/questions/questions.json.

Extracts Paper II PYQ rows for exam sessions missing from content/questions/questions.json,
detects and repairs the 2024-2026 column shift across columns K (1-4), L (PDF page), and M (A-D),
records provenance per docs/pyq/recovery-policy.md, and leaves syllabus mappings (unit/topic/micro)
as null until human/syllabus review.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WORKBOOK = ROOT / "telegram-quiz" / "data" / "question_bank.xlsx"
DEFAULT_QUESTIONS = ROOT / "content" / "questions" / "questions.json"
DEFAULT_REGISTRY = ROOT / "data" / "nta_pyq_registry.json"
DEFAULT_LEDGER = ROOT / "data" / "pyq-answer-key-ledger.json"

NUM_TO_LETTER = {"1": "A", "2": "B", "3": "C", "4": "D"}
LETTERS = "ABCD"


def _clean_cell(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _normalize_letter(value: Any) -> str:
    raw = _clean_cell(value).upper()
    match = re.fullmatch(r"(?:OPTION\s*)?([ABCD])(?:[.)])?", raw)
    return match.group(1) if match else ""


def _normalize_numeric_choice(value: Any) -> str:
    raw = _clean_cell(value)
    if re.fullmatch(r"[1-4](?:\.0)?", raw):
        return raw[0]
    return ""


def resolve_answer_and_provenance(
    col_k: Any,
    col_l: Any,
    col_m: Any,
    *,
    row_context: str = "",
) -> dict[str, Any]:
    """Resolve answer letter, zero-based answer index, shared passage, and PDF page.

    Supports two workbook row layouts:
    1. Standard layout:
       - Column K ('Correct Option'): A/B/C/D
       - Column L ('Shared Passage / Case Context'): optional passage text
       - Column M ('Source PDF Page'): optional PDF page reference
    2. Shifted 2024-2026 layout:
       - Column K: numeric choice '1'..'4'
       - Column L: source PDF page number
       - Column M: letter choice 'A'..'D' (must agree with Column K)

    Raises ValueError immediately on any K-vs-M mismatch or invalid answer key.
    """
    prefix = f"{row_context}: " if row_context else ""
    k_num = _normalize_numeric_choice(col_k)
    if k_num:
        expected_letter = NUM_TO_LETTER[k_num]
        m_letter = _normalize_letter(col_m)
        if not m_letter:
            raise ValueError(
                f"{prefix}shifted row has numeric column K={col_k!r} (expected {expected_letter}) "
                f"but column M={col_m!r} is not a valid A-D option letter"
            )
        if m_letter != expected_letter:
            raise ValueError(
                f"{prefix}column-shift mismatch: column K={col_k!r} maps to {expected_letter} "
                f"but column M={col_m!r} gives {m_letter}"
            )
        page_raw = _clean_cell(col_l)
        source_pdf_page: int | str | None = None
        if page_raw:
            source_pdf_page = int(page_raw) if page_raw.isdigit() else page_raw
        return {
            "answer_letter": m_letter,
            "answer_index": LETTERS.index(m_letter),
            "shared_passage": "",
            "source_pdf_page": source_pdf_page,
            "shifted": True,
        }

    k_letter = _normalize_letter(col_k)
    if not k_letter:
        raise ValueError(
            f"{prefix}invalid answer key in column K={col_k!r} (column M={col_m!r})"
        )
    page_raw = _clean_cell(col_m)
    source_pdf_page = None
    if page_raw:
        source_pdf_page = int(page_raw) if page_raw.isdigit() else page_raw
    return {
        "answer_letter": k_letter,
        "answer_index": LETTERS.index(k_letter),
        "shared_passage": _clean_cell(col_l),
        "source_pdf_page": source_pdf_page,
        "shifted": False,
    }


def compose_question_stem(
    shared_passage: str,
    question: str,
    list_one: str,
    list_two: str,
) -> str:
    """Combine passage, question stem, List I, and List II without losing authentic text."""
    parts: list[str] = []
    if shared_passage:
        parts.append(shared_passage)
    if question:
        parts.append(question)
    if list_one:
        if re.match(r"^\s*list\s*[-–—]?\s*(?:i|1)\b", list_one, re.I):
            parts.append(list_one)
        else:
            parts.append(f"List I:\n{list_one}")
    if list_two:
        if re.match(r"^\s*list\s*[-–—]?\s*(?:ii|2)\b", list_two, re.I):
            parts.append(list_two)
        else:
            parts.append(f"List II:\n{list_two}")
    return "\n\n".join(parts).strip()


def infer_question_kind(
    question_text: str,
    list_one: str,
    list_two: str,
    options: list[str],
) -> str:
    """Infer canonical PYQ kind: match, assertion-reason, sequence, statement-set, or direct."""
    lower = question_text.lower()
    if list_one or list_two or re.search(r"\bmatch\b.*list", lower, re.S) or lower.strip() == "match":
        return "match"
    if "assertion" in lower and "reason" in lower:
        return "assertion-reason"
    if re.search(
        r"\b(arrange|chronological|correct\s+sequence|correct\s+order|order\s+of|in\s+sequence|ascending|descending)\b",
        lower,
    ):
        return "sequence"
    if (
        re.search(r"\bstatement\s*(?:i|ii|1|2)\b", lower)
        or re.search(r"\bchoose\s+the\s+correct\s+answer\s+from\s+the\s+options\s+given\s+below\b", lower)
        or any(re.search(r"\bonly\b", opt, re.I) for opt in options)
    ):
        return "statement-set"
    return "direct"


def build_keyed_explanation(kind: str, answer_letter: str, answer_text: str) -> str:
    """Build a non-empty keyed-answer explanation matching existing questions.json conventions."""
    lead = f"Correct answer: {answer_letter}. {answer_text}."
    if kind == "match":
        return (
            f"{lead} Check each List-I item against its corresponding List-II item; "
            "the keyed code is correct only when every pairing matches."
        )
    if kind == "assertion-reason":
        return (
            f"{lead} Evaluate Assertion (A) and Reason (R) separately, then check whether "
            "R accurately explains A."
        )
    if kind == "sequence":
        return (
            f"{lead} Arrange the items according to the established chronological, "
            "developmental, or procedural order represented by the keyed option."
        )
    if kind == "statement-set":
        return (
            f"{lead} Evaluate each statement independently against the relevant psychological "
            "principle, then select the combination containing only the supported statements."
        )
    return (
        f"{lead} The stem describes the concept or relationship represented by "
        f"{answer_text}; the remaining options refer to different concepts or conditions."
    )


def load_nta_registry_index(registry_path: Path) -> dict[str, dict[str, Any]]:
    """Index official NTA registry entries by normalized session name."""
    if not registry_path.exists():
        return {}
    data = json.loads(registry_path.read_text(encoding="utf-8"))
    index: dict[str, dict[str, Any]] = {}
    for item in data.get("items", []):
        session = _clean_cell(item.get("session"))
        if session and session.lower() != "unknown session":
            index[session.lower()] = item
    return index


def make_question_id(session: str, question_number: int) -> str:
    slug = re.sub(r"\s+", "-", session.strip())
    return f"{slug}-{question_number}"


def _load_or_init_ledger(ledger_path: Path) -> dict[str, Any]:
    """Load an existing canonical answer-key ledger or initialize an empty one."""
    if ledger_path.exists():
        data = json.loads(ledger_path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("entries"), dict):
            raise ValueError(
                f"{ledger_path} must be a JSON object with an 'entries' map"
            )
        return data
    return {
        "schema_version": 1,
        "description": "Canonical audited answer-key ledger for all UGC NET Psychology PYQs.",
        "total_pyqs": 0,
        "reconciled_count": 0,
        "workbook_imported_count": 0,
        "entries": {},
    }


def ingest_missing_paper2_pyqs(
    workbook_path: Path = DEFAULT_WORKBOOK,
    questions_path: Path = DEFAULT_QUESTIONS,
    registry_path: Path = DEFAULT_REGISTRY,
    ledger_path: Path = DEFAULT_LEDGER,
    *,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Ingest missing Paper II sessions from the workbook into questions.json and the ledger.

    Returns a summary dictionary with counts and added sessions.
    """
    if not workbook_path.exists():
        raise FileNotFoundError(f"Workbook not found: {workbook_path}")
    if not questions_path.exists():
        raise FileNotFoundError(f"Question bank not found: {questions_path}")

    pool = json.loads(questions_path.read_text(encoding="utf-8"))
    if not isinstance(pool, dict) or not isinstance(pool.get("pyq"), list):
        raise ValueError(f"{questions_path} must be a JSON object with a 'pyq' list")

    existing_pyq: list[dict[str, Any]] = pool["pyq"]
    existing_sessions = {
        _clean_cell(item.get("session"))
        for item in existing_pyq
        if _clean_cell(item.get("session"))
    }
    existing_ids = {
        _clean_cell(item.get("id"))
        for item in existing_pyq
        if _clean_cell(item.get("id"))
    }
    registry_index = load_nta_registry_index(registry_path)

    wb = load_workbook(workbook_path, read_only=True, data_only=True)
    ws = wb["Question Bank"] if "Question Bank" in wb.sheetnames else wb.active
    rows_iter = ws.iter_rows(values_only=True)
    headers = [_clean_cell(v) for v in next(rows_iter)]

    def col_idx(*names: str, fallback: int) -> int:
        for name in names:
            if name in headers:
                return headers.index(name)
        return fallback

    idx_session = col_idx("Exam Session", "Exam Cycle / Session", fallback=0)
    idx_paper = col_idx("Paper", fallback=1)
    idx_qno = col_idx("Q No.", "Question No.", "Question Number", fallback=2)
    idx_question = col_idx("Question / Instructions", "Question", fallback=3)
    idx_list1 = col_idx("List I — Items", "List I - Items", "List I", fallback=4)
    idx_list2 = col_idx("List II — Items", "List II - Items", "List II", fallback=5)
    idx_opts = [col_idx(f"Option {letter}", fallback=6 + i) for i, letter in enumerate(LETTERS)]
    idx_k = col_idx("Correct Option", "Answer (as printed in PDF)", "Answer", fallback=10)
    idx_l = col_idx("Shared Passage / Case Context", "Passage / Case Context", fallback=11)
    idx_m = col_idx("Source PDF Page", fallback=12)

    def get_val(row: tuple[Any, ...], index: int) -> Any:
        return row[index] if index < len(row) else None

    new_records: list[dict[str, Any]] = []
    added_sessions: list[str] = []
    seen_new_ids: set[str] = set()
    skipped_paper3 = 0

    try:
        for excel_row_num, row in enumerate(rows_iter, start=2):
            session = _clean_cell(get_val(row, idx_session))
            paper = _clean_cell(get_val(row, idx_paper))
            if not session:
                continue
            if paper.lower() != "paper ii":
                if paper.lower() == "paper iii":
                    skipped_paper3 += 1
                continue
            if session in existing_sessions:
                continue

            qno_raw = get_val(row, idx_qno)
            try:
                qno = int(str(qno_raw).strip())
            except (TypeError, ValueError) as exc:
                raise ValueError(
                    f"Row {excel_row_num} ({session}): invalid question number {qno_raw!r}"
                ) from exc

            qid = make_question_id(session, qno)
            if qid in existing_ids or qid in seen_new_ids:
                raise ValueError(f"Row {excel_row_num}: duplicate question id {qid!r}")

            row_ctx = f"Row {excel_row_num} ({session} Paper II Q{qno})"
            resolved = resolve_answer_and_provenance(
                get_val(row, idx_k),
                get_val(row, idx_l),
                get_val(row, idx_m),
                row_context=row_ctx,
            )

            stem = _clean_cell(get_val(row, idx_question))
            list_one = _clean_cell(get_val(row, idx_list1))
            list_two = _clean_cell(get_val(row, idx_list2))
            full_question = compose_question_stem(
                resolved["shared_passage"], stem, list_one, list_two
            )
            if not full_question:
                raise ValueError(f"{row_ctx}: empty question stem")

            options = [_clean_cell(get_val(row, idx)) for idx in idx_opts]
            if len(options) != 4 or any(not opt for opt in options):
                raise ValueError(f"{row_ctx}: expected 4 non-empty options, got {options!r}")

            kind = infer_question_kind(full_question, list_one, list_two, options)
            answer_index = resolved["answer_index"]
            answer_letter = resolved["answer_letter"]
            explanation = build_keyed_explanation(kind, answer_letter, options[answer_index])

            nta_match = registry_index.get(session.lower())
            has_unparsed_nta_pdf = bool(
                nta_match and str(nta_match.get("answer_key_url") or "").strip()
            )
            provenance: dict[str, Any] = {
                "source": "telegram-quiz/data/question_bank.xlsx",
                "source_type": "book_compilation_identified_as_pyq",
                "session_status": "confirmed",
                "source_pdf_page": resolved["source_pdf_page"],
                "answer_status": (
                    "nta_pdf_linked_unparsed"
                    if has_unparsed_nta_pdf
                    else "workbook_key_verified"
                ),
            }
            if nta_match:
                provenance["official_answer_key_url"] = nta_match.get("answer_key_url")
                if nta_match.get("sha256"):
                    provenance["official_answer_key_sha256"] = nta_match.get("sha256")

            record: dict[str, Any] = {
                "id": qid,
                "session": session,
                "question_number": qno,
                "question": full_question,
                "options": options,
                "answer": answer_index,
                "type": "PYQ",
                "explanation": explanation,
                "kind": kind,
                "unit": None,
                "topic": None,
                "micro": None,
                "provenance": provenance,
            }
            new_records.append(record)
            seen_new_ids.add(qid)
            if session not in added_sessions:
                added_sessions.append(session)
    finally:
        wb.close()

    before_count = len(existing_pyq)
    after_count = before_count + len(new_records)
    ledger = _load_or_init_ledger(ledger_path)
    ledger_entries = ledger["entries"]
    ledger_added_count = 0
    for rec in new_records:
        qid = str(rec["id"])
        ans = int(rec["answer"])
        letter = LETTERS[ans]
        if qid in ledger_entries:
            existing_ans = ledger_entries[qid].get("answer")
            if existing_ans != ans:
                raise ValueError(
                    f"Ledger conflict for {qid}: existing answer {existing_ans!r} != workbook answer {ans!r}"
                )
            continue
        ledger_entries[qid] = {
            "answer": ans,
            "answer_letter": letter,
            "session": rec["session"],
            "question_number": int(rec["question_number"]),
            "provenance": "workbook_import:question_bank.xlsx",
            "verification_status": "workbook_imported",
        }
        ledger_added_count += 1

    wrote = False
    ledger_wrote = False
    if new_records and not dry_run:
        pool["pyq"] = [*existing_pyq, *new_records]
        questions_path.write_text(
            json.dumps(pool, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        wrote = True
    if ledger_added_count and not dry_run:
        ledger["total_pyqs"] = len(ledger_entries)
        ledger["reconciled_count"] = sum(
            1 for item in ledger_entries.values() if item.get("verification_status") == "reconciled"
        )
        ledger["workbook_imported_count"] = sum(
            1 for item in ledger_entries.values() if item.get("verification_status") == "workbook_imported"
        )
        ledger_path.parent.mkdir(parents=True, exist_ok=True)
        ledger_path.write_text(
            json.dumps(ledger, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        ledger_wrote = True

    return {
        "before_pyq_count": before_count,
        "added_count": len(new_records),
        "after_pyq_count": after_count,
        "added_sessions": added_sessions,
        "skipped_paper3_rows": skipped_paper3,
        "wrote": wrote,
        "ledger_added_count": ledger_added_count,
        "ledger_wrote": ledger_wrote,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Ingest missing Paper II PYQ sessions from question_bank.xlsx into questions.json and the canonical answer-key ledger."
    )
    parser.add_argument("--workbook", type=Path, default=DEFAULT_WORKBOOK)
    parser.add_argument("--questions", type=Path, default=DEFAULT_QUESTIONS)
    parser.add_argument("--registry", type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument("--ledger", type=Path, default=DEFAULT_LEDGER)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    summary = ingest_missing_paper2_pyqs(
        workbook_path=args.workbook,
        questions_path=args.questions,
        registry_path=args.registry,
        ledger_path=args.ledger,
        dry_run=args.dry_run,
    )
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
