#!/usr/bin/env python3
"""One-time migration from telegram-quiz/data/question_bank.xlsx into content/questions/questions.json.

Preserves all existing canonical PYQ records (June-2012-1 through December-2023-100) verbatim,
repairs the 600 shifted June 2024–June 2026 rows, normalizes all 43 shared comprehension passages
into a top-level `passages` map linked to their exact target question ranges, quarantines the 24
ambiguous/missing-answer rows into `data/pyq-review-queue.json`, and queues newly imported PYQs
needing syllabus mapping or full explanations in `data/content-generation-request.json`.
"""
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WORKBOOK = ROOT / "telegram-quiz" / "data" / "question_bank.xlsx"
QUESTIONS_PATH = ROOT / "content" / "questions" / "questions.json"
REVIEW_QUEUE_PATH = ROOT / "data" / "pyq-review-queue.json"
GENERATION_REQUEST_PATH = ROOT / "data" / "content-generation-request.json"

LETTERS = "ABCD"
WORD_COUNTS = {"three": 3, "four": 4, "five": 5, "six": 6}


def clean_cell(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def parse_answer_index(raw: str) -> int | None:
    text = raw.strip().upper()
    m = re.fullmatch(r"(?:OPTION\s*)?([ABCD])(?:[.)])?", text)
    if m:
        return LETTERS.index(m.group(1))
    m = re.fullmatch(r"(?:OPTION\s*)?([1-4])(?:[.)])?", text)
    if m:
        return int(m.group(1)) - 1
    return None


def make_canonical_id(session: str, paper: str, question_number: int) -> str:
    sess_slug = re.sub(r"\s+", "-", session.strip())
    if paper.strip().lower() == "paper iii":
        return f"{sess_slug}-Paper-III-{question_number}"
    return f"{sess_slug}-{question_number}"


def make_passage_id(session: str, paper: str, start_q: int, end_q: int) -> str:
    sess_slug = re.sub(r"\s+", "-", session.strip())
    paper_slug = re.sub(r"\s+", "-", paper.strip())
    return f"{sess_slug}-{paper_slug}-P{start_q}-{end_q}"


def infer_kind(question: str, list_one: str, list_two: str) -> str:
    q_low = question.lower()
    if list_one or list_two or ("list-i" in q_low and "list-ii" in q_low) or ("list i" in q_low and "list ii" in q_low):
        return "match"
    if "assertion" in q_low and "reason" in q_low:
        return "assertion-reason"
    if any(tok in q_low for tok in ("correct sequence", "chronological order", "arrange the following", "sequence of")):
        return "sequence"
    if any(tok in q_low for tok in ("given below are two statements", "statement i", "which of the following statements", "consider the following statements")):
        return "statement-set"
    return "direct"


def parse_passage_range(passage_text: str, row_qno: int) -> tuple[int, int]:
    m = re.search(
        r"(?:questions?|q\.?\s*nos?\.?|question\s+numbers?)\s*(?:nos?\.?\s*)?(\d+)\s*(?:to|-|–|—)\s*(\d+)",
        passage_text,
        re.I,
    )
    if m:
        return int(m.group(1)), int(m.group(2))
    cm = re.search(r"\b(three|four|five|six)\s+questions\b", passage_text, re.I)
    count = WORD_COUNTS.get(cm.group(1).lower(), 5) if cm else 5
    return row_qno + 1, row_qno + count


def strip_passage_header(passage_text: str) -> str:
    text = passage_text.strip()
    patterns = [
        r"^Instructions\s+for\s+(?:Questions?(?:\s+Nos?\.?|\s+numbers?)?|Q\.?\s*Nos?\.?)\s*\d+\s*(?:to|-|–|—)\s*\d+\s*[:.]?\s*(?:\d+\.\s*)?",
        r"^Read\s+the\s+(?:following|given)\s+(?:information|passage|paragraph)(?:\s+carefully)?\s+and\s+answer\s+the\s+(?:(?:three|four|five|six)\s+)?questions?(?:\s+\d+\s*(?:to|-|–|—)\s*\d+)?\s*(?:which\s+follows?|that\s+follows?|following\s+it)\s*['’.:]*\s*(?:Paragraph\s*[:.]?\s*)?(?:\d+\.\s*)?",
    ]
    cleaned = text
    for pat in patterns:
        cleaned = re.sub(pat, "", cleaned, flags=re.I).strip()
    return cleaned or text


def build_question_text(question: str, list_one: str, list_two: str) -> str:
    parts = [question]
    if list_one:
        parts.append(f"List I\n{list_one}")
    if list_two:
        parts.append(f"List II\n{list_two}")
    return "\n\n".join(p for p in parts if p)


def migrate(workbook_path: Path = DEFAULT_WORKBOOK) -> dict[str, Any]:
    from openpyxl import load_workbook

    if not workbook_path.exists():
        raise FileNotFoundError(f"Workbook not found: {workbook_path}")

    existing_store = json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))
    existing_pyqs = existing_store.get("pyq", []) if isinstance(existing_store, dict) else existing_store
    existing_practice = existing_store.get("practice", []) if isinstance(existing_store, dict) else []

    # Index existing Paper II records by (session, question_number) to preserve them verbatim.
    existing_by_key: dict[tuple[str, str, int], dict[str, Any]] = {}
    for rec in existing_pyqs:
        paper = rec.get("paper") or "Paper II"
        key = (str(rec["session"]).strip(), paper, int(rec["question_number"]))
        existing_by_key[key] = rec

    wb = load_workbook(workbook_path, read_only=True, data_only=True)
    ws = wb["Question Bank"] if "Question Bank" in wb.sheetnames else wb.active
    rows_iter = ws.iter_rows(values_only=True)
    headers = [clean_cell(v) for v in next(rows_iter)]
    raw_rows = [dict(zip(headers, r)) for r in rows_iter]
    wb.close()

    # Pass 1: Extract and normalize all 43 shared passages and map target (session, paper, qno) -> passage_id.
    passages: dict[str, dict[str, Any]] = {}
    target_to_passage_id: dict[tuple[str, str, int], str] = {}

    for row in raw_rows:
        passage_raw = clean_cell(row.get("Shared Passage / Case Context"))
        if not passage_raw or re.fullmatch(r"\d+", passage_raw):
            continue
        session = clean_cell(row.get("Exam Session"))
        paper = clean_cell(row.get("Paper"))
        row_qno = int(clean_cell(row.get("Q No.")))
        start_q, end_q = parse_passage_range(passage_raw, row_qno)
        pid = make_passage_id(session, paper, start_q, end_q)
        passages[pid] = {
            "id": pid,
            "session": session,
            "paper": paper,
            "question_range": [start_q, end_q],
            "label": f"Questions {start_q} to {end_q}",
            "text": strip_passage_header(passage_raw),
        }
        for target_q in range(start_q, end_q + 1):
            target_to_passage_id[(session, paper, target_q)] = pid

    # Pass 2: Build canonical PYQ records and quarantine ambiguous rows.
    migrated_pyqs: list[dict[str, Any]] = []
    quarantined: list[dict[str, Any]] = []
    newly_imported_ids: list[str] = []
    shifted_repaired = 0

    for excel_row_num, row in enumerate(raw_rows, start=2):
        session = clean_cell(row.get("Exam Session"))
        paper = clean_cell(row.get("Paper"))
        qno_str = clean_cell(row.get("Q No."))
        if not session or not paper or not qno_str:
            continue
        qno = int(qno_str)
        question_raw = clean_cell(row.get("Question / Instructions"))
        list_one = clean_cell(row.get("List I — Items"))
        list_two = clean_cell(row.get("List II — Items"))
        options = [clean_cell(row.get(f"Option {c}")) for c in LETTERS]
        raw_correct = clean_cell(row.get("Correct Option"))
        raw_passage = clean_cell(row.get("Shared Passage / Case Context"))
        raw_pdf_page = clean_cell(row.get("Source PDF Page"))

        # Detect and repair shifted June 2024–June 2026 rows.
        source_pdf_page: int | None = None
        is_shifted = bool(re.fullmatch(r"\d+", raw_passage) and re.fullmatch(r"[A-Da-d]", raw_pdf_page))
        if is_shifted:
            ans_from_digit = parse_answer_index(raw_correct)
            ans_from_letter = parse_answer_index(raw_pdf_page)
            if ans_from_digit is None or ans_from_letter is None or ans_from_digit != ans_from_letter:
                raise RuntimeError(
                    f"Shifted row verification failed at row {excel_row_num} ({session} {paper} Q{qno}): "
                    f"Correct Option={raw_correct!r} vs Source PDF Page={raw_pdf_page!r}"
                )
            answer_index = ans_from_digit
            source_pdf_page = int(raw_passage)
            shifted_repaired += 1
        else:
            answer_index = parse_answer_index(raw_correct)
            if re.fullmatch(r"\d+", raw_pdf_page):
                source_pdf_page = int(raw_pdf_page)

        if answer_index is None or any(not opt for opt in options):
            quarantined.append({
                "workbook_row": excel_row_num,
                "session": session,
                "paper": paper,
                "question_number": qno,
                "question": build_question_text(question_raw, list_one, list_two),
                "options": options,
                "raw_correct_option": raw_correct,
                "source_pdf_page": source_pdf_page,
                "reason": "missing_or_ambiguous_answer_key" if answer_index is None else "missing_option",
            })
            continue

        key = (session, paper, qno)
        pid = target_to_passage_id.get(key)

        if key in existing_by_key:
            # Preserve existing canonical record verbatim; enrich with paper, passage_id, source_pdf_page.
            rec = dict(existing_by_key[key])
            rec["paper"] = paper
            if pid:
                rec["passage_id"] = pid
            if source_pdf_page is not None:
                rec["source_pdf_page"] = source_pdf_page
            migrated_pyqs.append(rec)
        else:
            cid = make_canonical_id(session, paper, qno)
            full_question = build_question_text(question_raw, list_one, list_two)
            letter = LETTERS[answer_index]
            rec = {
                "id": cid,
                "session": session,
                "paper": paper,
                "question_number": qno,
                "question": full_question,
                "options": options,
                "answer": answer_index,
                "type": "PYQ",
                "explanation": (
                    f"Official answer key: {letter}. {options[answer_index]}. "
                    "Detailed explanation pending ChatGPT packet enrichment."
                ),
                "explanation_status": "pending_enrichment",
                "kind": infer_kind(full_question, list_one, list_two),
            }
            if pid:
                rec["passage_id"] = pid
            if source_pdf_page is not None:
                rec["source_pdf_page"] = source_pdf_page
            migrated_pyqs.append(rec)
            newly_imported_ids.append(cid)

    # Verify all existing IDs survived unchanged.
    old_ids = {str(r["id"]) for r in existing_pyqs}
    new_ids = {str(r["id"]) for r in migrated_pyqs}
    missing_old = old_ids - new_ids
    if missing_old:
        raise RuntimeError(f"Lost {len(missing_old)} existing question IDs: {sorted(missing_old)[:10]}")

    # Write canonical questions.json
    output_store = {
        "schema_version": 2,
        "passages": passages,
        "pyq": migrated_pyqs,
        "practice": existing_practice,
    }
    QUESTIONS_PATH.write_text(
        json.dumps(output_store, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Write quarantine manifest
    review_manifest = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "telegram-quiz/data/question_bank.xlsx",
        "count": len(quarantined),
        "items": quarantined,
    }
    REVIEW_QUEUE_PATH.write_text(
        json.dumps(review_manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Queue newly imported PYQs lacking syllabus mapping or full explanation for ChatGPT packet workflow
    gen_request = {
        "schema_version": 2,
        "request_id": "pyq-migration-enrichment",
        "operation": "pyq_improvement",
        "target_unit_id": "",
        "instruction": (
            "Map newly imported authentic PYQs to canonical syllabus micro-topics and author "
            "source-grounded explanations while preserving authentic PYQ wording, option order, "
            "and official answer keys verbatim."
        ),
        "target_microtopics": [],
        "target_record_ids": newly_imported_ids,
        "requested_at": datetime.now(timezone.utc).isoformat(),
        "requested_by": "scripts/migrate_workbook_pyqs.py",
    }
    GENERATION_REQUEST_PATH.write_text(
        json.dumps(gen_request, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    return {
        "total_workbook_rows": len(raw_rows),
        "migrated_pyqs": len(migrated_pyqs),
        "preserved_existing": len(existing_pyqs),
        "newly_imported": len(newly_imported_ids),
        "shifted_repaired": shifted_repaired,
        "passages_normalized": len(passages),
        "passage_linked_questions": sum(1 for q in migrated_pyqs if q.get("passage_id")),
        "quarantined": len(quarantined),
        "unique_sessions": len({q["session"] for q in migrated_pyqs}),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Migrate question_bank.xlsx into content/questions/questions.json")
    parser.add_argument("--workbook", type=Path, default=DEFAULT_WORKBOOK)
    args = parser.parse_args()
    summary = migrate(args.workbook)
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
