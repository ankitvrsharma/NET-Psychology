#!/usr/bin/env python3
"""Unit and integration tests for shared Telegram quiz loader and workbook validator."""
from __future__ import annotations

import io
import json
import os
import re
import sys
import tempfile
import unittest
import warnings
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

from openpyxl import Workbook

QUIZ_DIR = Path(__file__).resolve().parent
if str(QUIZ_DIR) not in sys.path:
    sys.path.insert(0, str(QUIZ_DIR))

import question_loader  # noqa: E402
import quiz_poster  # noqa: E402
import schedule_quiz  # noqa: E402
import validate_workbook  # noqa: E402

HEADERS = [
    "Exam Session",
    "Paper",
    "Q No.",
    "Question / Instructions",
    "List I — Items",
    "List II — Items",
    "Option A",
    "Option B",
    "Option C",
    "Option D",
    "Correct Option",
    "Shared Passage / Case Context",
    "Source PDF Page",
]


def _write_fixture_workbook(path: Path, rows: list[list[object]]) -> Path:
    wb = Workbook()
    ws = wb.active
    ws.title = "Question Bank"
    ws.append(HEADERS)
    for row in rows:
        ws.append(row)
    wb.save(path)
    return path


def _make_row(
    *,
    session: str = "June 2024",
    paper: str = "Paper II",
    qno: int = 1,
    question: str = "Which theorist proposed classical conditioning?",
    list1: str | None = None,
    list2: str | None = None,
    opt_a: str = "Pavlov",
    opt_b: str = "Skinner",
    opt_c: str = "Bandura",
    opt_d: str = "Piaget",
    correct: object = "A",
    passage: object = None,
    pdf_page: object = 10,
) -> list[object]:
    return [
        session,
        paper,
        qno,
        question,
        list1,
        list2,
        opt_a,
        opt_b,
        opt_c,
        opt_d,
        correct,
        passage,
        pdf_page,
    ]


class TestAnswerKeyParsing(unittest.TestCase):
    def test_letter_keys_a_to_d(self) -> None:
        self.assertEqual(question_loader.parse_answer_index("A"), 0)
        self.assertEqual(question_loader.parse_answer_index("b"), 1)
        self.assertEqual(question_loader.parse_answer_index("Option C"), 2)
        self.assertEqual(question_loader.parse_answer_index("D)"), 3)
        self.assertEqual(question_loader.parse_answer_index("A."), 0)

    def test_numeric_keys_1_to_4(self) -> None:
        self.assertEqual(question_loader.parse_answer_index("1"), 0)
        self.assertEqual(question_loader.parse_answer_index(2), 1)
        self.assertEqual(question_loader.parse_answer_index("Option 3"), 2)
        self.assertEqual(question_loader.parse_answer_index("4."), 3)
        self.assertEqual(question_loader.parse_answer_index("2)"), 1)

    def test_non_standard_and_multi_keys_rejected(self) -> None:
        invalid = [
            "",
            None,
            "X",
            "*",
            "S",
            "WQ",
            "N/F",
            "DROPPED",
            "Dropped",
            "3 & 4",
            "1, 3",
            "1, 2, 3",
            "1 &3",
            "1 & 4",
            "E",
            "5",
            "0",
        ]
        for raw in invalid:
            with self.subTest(raw=raw):
                self.assertIsNone(question_loader.parse_answer_index(raw))


class TestSharedLoaderFixtures(unittest.TestCase):
    def test_numeric_and_letter_keys_and_multikey_exclusions_logged(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            book = _write_fixture_workbook(
                Path(tmp) / "fixture.xlsx",
                [
                    _make_row(qno=1, correct="A"),
                    _make_row(qno=2, correct="b"),
                    _make_row(qno=3, correct="3"),
                    _make_row(qno=4, correct=4),
                    _make_row(qno=5, correct="X"),
                    _make_row(qno=6, correct="*"),
                    _make_row(qno=7, correct="S"),
                    _make_row(qno=8, correct="WQ"),
                    _make_row(qno=9, correct="N/F"),
                    _make_row(qno=10, correct="DROPPED"),
                    _make_row(qno=11, correct="3 & 4"),
                    _make_row(qno=12, correct="1, 3"),
                ],
            )
            stdout_buf = io.StringIO()
            with redirect_stdout(stdout_buf):
                records, stats = question_loader.load_questions_with_stats(
                    book,
                    min_exam_year=2019,
                    allowed_papers=("Paper II",),
                    log_summary=True,
                )

            self.assertEqual([r["correct"] for r in records], [0, 1, 2, 3])
            self.assertEqual(stats["skipped_reasons"]["invalid_answer_key"], 8)
            log_text = stdout_buf.getvalue()
            self.assertIn("Loaded 4 eligible questions", log_text)
            self.assertIn("invalid_answer_key=8", log_text)
            self.assertIn("DROPPED", log_text)

    def test_passage_numeric_guard_warns_and_skips_by_default_and_raises_strict(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            book = _write_fixture_workbook(
                Path(tmp) / "shifted.xlsx",
                [
                    _make_row(qno=1, correct="A", passage=None, pdf_page=10),
                    _make_row(qno=2, correct="3", passage="148", pdf_page="C"),
                ],
            )
            stderr_buf = io.StringIO()
            with warnings.catch_warnings(record=True) as caught, redirect_stderr(stderr_buf):
                warnings.simplefilter("always")
                records, stats = question_loader.load_questions_with_stats(
                    book,
                    min_exam_year=2019,
                    allowed_papers=("Paper II",),
                    strict_passage=False,
                    log_summary=False,
                )

            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["qno"], "1")
            self.assertEqual(stats["skipped_reasons"]["numeric_passage"], 1)
            self.assertEqual(stats["numeric_passage_rows"], [3])
            self.assertTrue(caught)
            self.assertIn("digits only", stderr_buf.getvalue())

            with self.assertRaises(ValueError):
                question_loader.load_questions_with_stats(
                    book,
                    min_exam_year=2019,
                    allowed_papers=("Paper II",),
                    strict_passage=True,
                    log_summary=False,
                )

    def test_default_filter_and_env_overrides(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            book = _write_fixture_workbook(
                Path(tmp) / "mixed.xlsx",
                [
                    _make_row(session="June 2014", paper="Paper III", qno=1, correct="A"),
                    _make_row(session="December 2018", paper="Paper II", qno=2, correct="B"),
                    _make_row(session="June 2019", paper="Paper II", qno=3, correct="C"),
                    _make_row(session="June 2025", paper="Paper II", qno=4, correct="4"),
                ],
            )
            with mock.patch.dict(os.environ, {}, clear=False):
                os.environ.pop("MIN_EXAM_YEAR", None)
                os.environ.pop("ALLOWED_PAPERS", None)
                default_records = question_loader.load_questions(book, log_summary=False)
                self.assertEqual(
                    [r["id"] for r in default_records],
                    ["June 2019|Paper II|3", "June 2025|Paper II|4"],
                )

            with mock.patch.dict(
                os.environ,
                {"MIN_EXAM_YEAR": "2018", "ALLOWED_PAPERS": "Paper II"},
                clear=False,
            ):
                expanded = question_loader.load_questions(book, log_summary=False)
                self.assertEqual(len(expanded), 3)

            with mock.patch.dict(
                os.environ,
                {"MIN_EXAM_YEAR": "all", "ALLOWED_PAPERS": "all"},
                clear=False,
            ):
                all_records = question_loader.load_questions(book, log_summary=False)
                self.assertEqual(len(all_records), 4)


class TestPostedIdsNormalization(unittest.TestCase):
    def test_legacy_hyphenated_ids_normalized_and_deduplicated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / "posted_ids.json"
            raw = [
                "2013-December_2013-Paper_III-Q60",
                "2023-December_2023-Paper_II-Q32",
                "December 2023|Paper II|32",
                "2014-June_2014-Paper_II-Q48",
                "June 2024|Paper II|1",
            ]
            state.write_text(json.dumps(raw), encoding="utf-8")

            loaded = question_loader.read_posted_ids(state)
            self.assertEqual(
                loaded,
                [
                    "December 2013|Paper III|60",
                    "December 2023|Paper II|32",
                    "June 2014|Paper II|48",
                    "June 2024|Paper II|1",
                ],
            )

            question_loader.save_posted_ids(raw, state)
            saved = json.loads(state.read_text(encoding="utf-8"))
            self.assertEqual(saved, loaded)


class TestRepairedWorkbookAndValidator(unittest.TestCase):
    def test_skips_quarantined_ids_from_overrides_and_reports_skip_count(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            book = _write_fixture_workbook(
                Path(tmp) / "quarantine.xlsx",
                [
                    _make_row(session="June 2021", qno=26, correct="A"),
                    _make_row(session="June 2021", qno=27, correct="B"),
                    _make_row(session="June 2025", qno=91, correct="1"),
                ],
            )
            overrides = Path(tmp) / "pyq_overrides.json"
            overrides.write_text(
                json.dumps({
                    "schema_version": 1,
                    "overrides": {
                        "June-2021-26": {"quarantined": True, "quarantine_reason": "Duplicate options."},
                        "June-2025-91": {"quarantined": True, "quarantine_reason": "Missing passage."},
                    },
                }),
                encoding="utf-8",
            )
            stdout_buf = io.StringIO()
            with redirect_stdout(stdout_buf):
                records, stats = question_loader.load_questions_with_stats(
                    book,
                    min_exam_year=2019,
                    allowed_papers=("Paper II",),
                    overrides_path=overrides,
                    log_summary=True,
                )
            self.assertEqual([r["id"] for r in records], ["June 2021|Paper II|27"])
            self.assertEqual(stats["skipped_reasons"]["quarantined"], 2)
            self.assertIn("quarantined=2", stdout_buf.getvalue())

    def test_repaired_workbook_default_pool_meets_acceptance_criteria(self) -> None:
        records, stats = question_loader.load_questions_with_stats(
            question_loader.DEFAULT_BOOK,
            strict_passage=True,
            log_summary=False,
        )
        self.assertEqual(stats["skipped_reasons"].get("quarantined"), 20)
        self.assertGreaterEqual(len(records), 1360)
        self.assertEqual(len(records), 1367)
        self.assertEqual(len(stats["sessions"]), 14)

        loaded_canonical_ids = {
            question_loader.canonical_pyq_id(r["session"], r["qno"]) for r in records
        }
        quarantined_ids = question_loader.load_quarantined_pyq_ids()
        self.assertEqual(loaded_canonical_ids & quarantined_ids, set())

        # Zero Paper III and zero pre-2019 questions in default pool
        self.assertTrue(all(r["paper"] == "Paper II" for r in records))
        self.assertTrue(all((r["year"] or 0) >= 2019 for r in records))

        # Zero 2024-2026 stems start with numeric PDF page numbers
        rows_2024_plus = [r for r in records if (r["year"] or 0) >= 2024]
        self.assertEqual(len(rows_2024_plus), 584)
        for r in rows_2024_plus:
            self.assertIsNone(
                re.match(r"^\d+\s*(?:\n|$)", r["question"].strip()),
                f"Stem starts with numeric PDF page number: {r['id']} -> {r['question'][:60]!r}",
            )

    def test_schedule_quiz_and_quiz_poster_share_loader_and_refresh_lookup(self) -> None:
        sched_records = schedule_quiz.load_questions(log_summary=False)
        self.assertEqual(len(sched_records), 1367)
        self.assertTrue(all(r["paper"] == "Paper II" and (r["year"] or 0) >= 2019 for r in sched_records))

        # Unfiltered lookup used by refresh_legacy_queue recognizes pre-2019 & Paper III polls
        historical = schedule_quiz.load_questions(
            min_exam_year=None,
            allowed_papers=None,
            log_summary=False,
        )
        self.assertTrue(any(r["paper"] == "Paper III" for r in historical))
        self.assertTrue(any((r["year"] or 0) < 2019 for r in historical))

        # quiz_poster imports cleanly without Telegram env vars and respects Paper II / 2019+ filter
        poster_records = quiz_poster.load_questions(log_summary=False)
        self.assertGreater(len(poster_records), 500)
        self.assertTrue(all(r["paper"] == "Paper II" and (r["year"] or 0) >= 2019 for r in poster_records))

    def test_validator_passes_on_repaired_workbook(self) -> None:
        errors = validate_workbook.validate_workbook(
            question_loader.DEFAULT_BOOK,
            state_path=question_loader.DEFAULT_STATE,
        )
        self.assertEqual(errors, [])

    def test_validator_fails_on_shifted_columns_fixture(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            book = _write_fixture_workbook(
                Path(tmp) / "shifted.xlsx",
                [_make_row(qno=i, correct="2", passage="42", pdf_page="B") for i in range(1, 21)],
            )
            errors = validate_workbook.validate_workbook(
                book, state_path=None, min_eligible=1, min_sessions=1
            )
            self.assertTrue(errors)
            self.assertTrue(any("Column-shift detected" in err for err in errors))

    def test_validator_fails_on_excluded_session_fixture(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rows = [_make_row(session="June 2024", qno=i, correct="A") for i in range(1, 21)]
            # Session where all answers are invalid/unparseable -> 0 eligible rows
            rows += [_make_row(session="June 2025", qno=i, correct="X") for i in range(1, 21)]
            book = _write_fixture_workbook(Path(tmp) / "excluded_session.xlsx", rows)
            errors = validate_workbook.validate_workbook(
                book, state_path=None, min_eligible=10, min_sessions=1
            )
            self.assertTrue(errors)
            self.assertTrue(any("June 2025" in err for err in errors))


if __name__ == "__main__":
    unittest.main()
