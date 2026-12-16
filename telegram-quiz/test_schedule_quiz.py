"""Unit tests for canonical JSON loading and legacy posted_ids normalization in schedule_quiz."""
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import schedule_quiz as sq


class ScheduleQuizCanonicalTests(unittest.TestCase):
    def test_load_questions_reads_all_3076_across_28_sessions(self):
        questions = sq.load_questions()
        self.assertEqual(len(questions), 3076)
        sessions = {q["session"] for q in questions}
        self.assertEqual(len(sessions), 28)
        self.assertIn("June 2024", sessions)
        self.assertIn("June 2026", sessions)
        papers = {q["paper"] for q in questions}
        self.assertEqual(papers, {"Paper II", "Paper III"})

    def test_shared_passage_is_prepended_to_linked_question(self):
        questions = sq.load_questions()
        q47 = next(q for q in questions if q["id"] == "June-2012-Paper-III-47")
        self.assertIn("Anxiety Inventory of 25 items", q47["question"])
        self.assertIn("median T score", q47["question"])
        self.assertEqual(q47["source"], "June 2012 · Paper III")

    def test_legacy_posted_ids_map_to_canonical_ids(self):
        self.assertEqual(sq.normalize_posted_id("December 2012|Paper III|56"), "December-2012-Paper-III-56")
        self.assertEqual(sq.normalize_posted_id("June 2012|Paper II|17"), "June-2012-17")
        self.assertEqual(sq.normalize_posted_id("2013-December_2013-Paper_III-Q60"), "December-2013-Paper-III-60")
        self.assertEqual(sq.normalize_posted_id("2023-June_2023-Paper_II-Q9"), "June-2023-9")
        self.assertEqual(sq.normalize_posted_id("June-2024-1"), "June-2024-1")

    def test_existing_posted_ids_are_respected_without_repeats(self):
        questions = sq.load_questions()
        all_ids = {q["id"] for q in questions}
        posted = sq.read_state()
        used = sq.normalized_posted_ids(posted)
        self.assertGreater(len(used), 300)
        matched = used & all_ids
        self.assertEqual(len(matched), len(used))
        selected = sq.choose_questions(questions, set(used), 5)
        self.assertEqual(len(selected), 5)
        for q in selected:
            self.assertNotIn(q["id"], used)


if __name__ == "__main__":
    unittest.main()
