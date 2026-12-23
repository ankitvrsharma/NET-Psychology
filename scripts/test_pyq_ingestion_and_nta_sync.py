#!/usr/bin/env python3
"""Unit tests for workbook PYQ ingestion, column-shift validation, NTA sync regexes, and Telegram quiz loading."""
from __future__ import annotations

import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from openpyxl import Workbook

ROOT = Path(__file__).resolve().parents[1]


def load_module(name: str, rel_path: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel_path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


class TestNtaPyqSync(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.nta = load_module("nta_pyq_sync", "scripts/nta_pyq_sync.py")

    def test_unused_constants_removed(self):
        self.assertFalse(hasattr(self.nta, "PRACTICE"))
        self.assertFalse(hasattr(self.nta, "MAPPING"))

    def test_session_from_text_parses_june_august_december_from_text(self):
        self.assertEqual(
            self.nta.session_from_text("UGC - NET JUNE 2025 Final Answer Key", "https://ugcnet.nta.ac.in/AnswerKey.html"),
            "June 2025",
        )
        self.assertEqual(
            self.nta.session_from_text("UGC-NET AUGUST-2024 Psychology (004)", "https://ugcnet.nta.ac.in/archive.html"),
            "August 2024",
        )
        self.assertEqual(
            self.nta.session_from_text("UGC NET DECEMBER 2025 Final Answer Key", "https://ugcnet.nta.ac.in/archive.html"),
            "December 2025",
        )

    def test_session_from_text_parses_urls_with_and_without_separators(self):
        self.assertEqual(
            self.nta.session_from_text("", "https://ugcnet.nta.ac.in/AnswerKey_june2025.html"),
            "June 2025",
        )
        self.assertEqual(
            self.nta.session_from_text("", "https://ugcnet.nta.ac.in/images/UGC_JUNE_2025_FINALKEY/004.pdf"),
            "June 2025",
        )
        self.assertEqual(
            self.nta.session_from_text("", "https://ugcnet.nta.ac.in/images/august-2024/004.pdf"),
            "August 2024",
        )
        self.assertEqual(
            self.nta.session_from_text("", "https://ugcnet.nta.ac.in/images/DECEMBER_2025/004.pdf"),
            "December 2025",
        )

    def test_session_from_text_unknown_when_unmatched(self):
        self.assertEqual(
            self.nta.session_from_text("Welcome to NTA Portal", "https://ugcnet.nta.ac.in/AnswerKey.html"),
            "Unknown session",
        )


class TestWorkbookIngestion(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ingest = load_module("ingest_workbook_pyqs", "scripts/ingest_workbook_pyqs.py")

    def test_column_shift_validator_accepts_matching_k_and_m(self):
        for num, letter, idx in [("1", "A", 0), ("2", "B", 1), ("3", "C", 2), ("4", "D", 3)]:
            res = self.ingest.resolve_answer_and_provenance(num, "14", letter, row_context="test")
            self.assertTrue(res["shifted"])
            self.assertEqual(res["answer_letter"], letter)
            self.assertEqual(res["answer_index"], idx)
            self.assertEqual(res["source_pdf_page"], 14)
            self.assertEqual(res["shared_passage"], "")

    def test_column_shift_validator_rejects_mismatched_k_and_m(self):
        with self.assertRaises(ValueError) as ctx:
            self.ingest.resolve_answer_and_provenance("1", "10", "B", row_context="Row 2502")
        self.assertIn("mismatch", str(ctx.exception).lower())

        with self.assertRaises(ValueError):
            self.ingest.resolve_answer_and_provenance("4", "10", "C", row_context="Row 2505")

        with self.assertRaises(ValueError):
            self.ingest.resolve_answer_and_provenance("2", "10", "", row_context="Row 2506")

    def test_standard_unshifted_row(self):
        res = self.ingest.resolve_answer_and_provenance("C", "Case passage text", "42")
        self.assertFalse(res["shifted"])
        self.assertEqual(res["answer_letter"], "C")
        self.assertEqual(res["answer_index"], 2)
        self.assertEqual(res["shared_passage"], "Case passage text")
        self.assertEqual(res["source_pdf_page"], 42)

    def test_ingestion_idempotency_paper3_exclusion_and_provenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            wb_path = tmp_path / "question_bank.xlsx"
            q_path = tmp_path / "questions.json"
            reg_path = tmp_path / "nta_pyq_registry.json"
            ledger_path = tmp_path / "pyq-answer-key-ledger.json"

            wb = Workbook()
            ws = wb.active
            ws.title = "Question Bank"
            ws.append([
                "Exam Session", "Paper", "Q No.", "Question / Instructions",
                "List I — Items", "List II — Items",
                "Option A", "Option B", "Option C", "Option D",
                "Correct Option", "Shared Passage / Case Context", "Source PDF Page",
            ])
            # Existing session row (should be skipped)
            ws.append([
                "December 2023", "Paper II", 1, "Existing Q?", None, None,
                "Opt 1", "Opt 2", "Opt 3", "Opt 4", "A", None, None,
            ])
            # Paper III row (should be excluded)
            ws.append([
                "June 2025", "Paper III", 1, "Paper III Q?", None, None,
                "Opt 1", "Opt 2", "Opt 3", "Opt 4", "1", "10", "A",
            ])
            # Shifted Paper II row with List I & List II (June 2025 -> linked to unparsed NTA PDF)
            ws.append([
                "June 2025", "Paper II", 1, "Match", "a. Freud\nb. Skinner", "i) Operant\nii) Psychoanalysis",
                "a-ii, b-i", "a-i, b-ii", "a-i, b-i", "a-ii, b-ii",
                "1", "12", "A",
            ])
            wb.save(wb_path)

            q_path.write_text(json.dumps({
                "schema_version": 1,
                "pyq": [{
                    "id": "December-2023-1",
                    "session": "December 2023",
                    "question_number": 1,
                    "question": "Existing Q?",
                    "options": ["Opt 1", "Opt 2", "Opt 3", "Opt 4"],
                    "answer": 0,
                    "type": "PYQ",
                    "explanation": "Correct answer: A.",
                    "kind": "direct",
                    "unit": 1, "topic": 1, "micro": 1,
                }],
                "practice": [],
            }), encoding="utf-8")

            reg_path.write_text(json.dumps({
                "schema_version": 2,
                "items": [{
                    "session": "June 2025",
                    "answer_key_url": "https://ugcnet.nta.ac.in/images/UGC_JUNE_2025_FINALKEY/004.pdf",
                    "answer_key_status": "final",
                    "sha256": "abc123",
                }],
            }), encoding="utf-8")

            ledger_path.write_text(json.dumps({
                "schema_version": 1,
                "description": "Test ledger",
                "total_pyqs": 1,
                "reconciled_count": 0,
                "entries": {
                    "December-2023-1": {
                        "answer": 0,
                        "answer_letter": "A",
                        "session": "December 2023",
                        "question_number": 1,
                        "provenance": "cross-store-parity:questions.json+question_bank.xlsx",
                        "verification_status": "verified",
                    }
                },
            }), encoding="utf-8")

            # Dry-run must report both question and ledger additions without writing files
            q_before = q_path.read_text(encoding="utf-8")
            ledger_before = ledger_path.read_text(encoding="utf-8")
            dry = self.ingest.ingest_missing_paper2_pyqs(
                wb_path, q_path, reg_path, ledger_path, dry_run=True
            )
            self.assertEqual(dry["added_count"], 1)
            self.assertEqual(dry["ledger_added_count"], 1)
            self.assertFalse(dry["wrote"])
            self.assertFalse(dry["ledger_wrote"])
            self.assertEqual(q_path.read_text(encoding="utf-8"), q_before)
            self.assertEqual(ledger_path.read_text(encoding="utf-8"), ledger_before)

            first = self.ingest.ingest_missing_paper2_pyqs(wb_path, q_path, reg_path, ledger_path)
            self.assertEqual(first["added_count"], 1)
            self.assertEqual(first["after_pyq_count"], 2)
            self.assertEqual(first["skipped_paper3_rows"], 1)
            self.assertTrue(first["wrote"])
            self.assertEqual(first["ledger_added_count"], 1)
            self.assertTrue(first["ledger_wrote"])

            saved_before_rerun = q_path.read_text(encoding="utf-8")
            ledger_saved_before_rerun = ledger_path.read_text(encoding="utf-8")
            parsed = json.loads(saved_before_rerun)
            added = parsed["pyq"][1]
            self.assertEqual(added["id"], "June-2025-1")
            self.assertEqual(added["kind"], "match")
            self.assertIn("List I:", added["question"])
            self.assertIn("List II:", added["question"])
            self.assertIsNone(added["unit"])
            self.assertIsNone(added["topic"])
            self.assertIsNone(added["micro"])
            self.assertEqual(added["provenance"]["source_pdf_page"], 12)
            self.assertEqual(added["provenance"]["answer_status"], "nta_pdf_linked_unparsed")
            self.assertEqual(
                added["provenance"]["official_answer_key_url"],
                "https://ugcnet.nta.ac.in/images/UGC_JUNE_2025_FINALKEY/004.pdf",
            )

            parsed_ledger = json.loads(ledger_saved_before_rerun)
            self.assertEqual(parsed_ledger["total_pyqs"], 2)
            self.assertEqual(parsed_ledger["workbook_imported_count"], 1)
            self.assertEqual(
                parsed_ledger["entries"]["June-2025-1"],
                {
                    "answer": 0,
                    "answer_letter": "A",
                    "session": "June 2025",
                    "question_number": 1,
                    "provenance": "workbook_import:question_bank.xlsx",
                    "verification_status": "workbook_imported",
                },
            )

            # Second run must be a no-op with zero diff
            second = self.ingest.ingest_missing_paper2_pyqs(wb_path, q_path, reg_path, ledger_path)
            self.assertEqual(second["added_count"], 0)
            self.assertEqual(second["ledger_added_count"], 0)
            self.assertFalse(second["wrote"])
            self.assertFalse(second["ledger_wrote"])
            self.assertEqual(q_path.read_text(encoding="utf-8"), saved_before_rerun)
            self.assertEqual(ledger_path.read_text(encoding="utf-8"), ledger_saved_before_rerun)


class TestTelegramQuizBackwardCompatibility(unittest.TestCase):
    def test_quiz_poster_reads_shifted_2024_2026_rows_cleanly(self):
        with mock.patch.dict(os.environ, {"TELEGRAM_BOT_TOKEN": "dummy", "TELEGRAM_CHAT_ID": "dummy"}):
            import sys
            tq = str(Path("telegram-quiz").resolve())
            if tq not in sys.path:
                sys.path.insert(0, tq)
            poster = load_module("quiz_poster", "telegram-quiz/quiz_poster.py")
            records = poster.load_questions()
        recent = [r for r in records if any(y in r["session"] for y in ("2024", "2025", "2026"))]
        self.assertGreater(len(recent), 0, "Expected eligible 2024-2026 rows to be loaded by quiz_poster.py")
        for rec in recent:
            self.assertIn(rec["correct"], (0, 1, 2, 3))
            # Ensure PDF page number from column L was NOT prepended as a passage
            first_line = rec["question"].split("\n")[0].strip()
            self.assertFalse(first_line.isdigit(), f"PDF page leaked into question stem: {rec['id']} -> {first_line!r}")


if __name__ == "__main__":
    unittest.main()
