import json
import tempfile
import unittest
from pathlib import Path

from scripts.reconcile_pyq_yield import (
    apply_overrides,
    apply_pyq_yield,
    canonical_microtopics,
    find_invalid_mapping_keys,
    find_yield_mismatches,
    frequency_band,
    reconcile,
)


def make_fixture_repo(root: Path, invalid_target: str | None = None) -> None:
    (root / "data").mkdir(parents=True, exist_ok=True)
    (root / "content" / "questions").mkdir(parents=True, exist_ok=True)

    syllabus = {
        "units": [
            {
                "id": 1,
                "title": "Unit One",
                "topics": [
                    {
                        "id": 1,
                        "title": "Topic 1.1",
                        "microtopics": [
                            {"id": 1, "title": "Micro 1.1.1"},
                            {"id": 2, "title": "Micro 1.1.2"},
                        ],
                    }
                ],
            },
            {
                "id": 2,
                "title": "Unit Two",
                "topics": [
                    {
                        "id": 1,
                        "title": "Topic 2.1",
                        "microtopics": [{"id": 1, "title": "Micro 2.1.1"}],
                    }
                ],
            },
        ]
    }
    mapping = {
        "schema_version": 2,
        "topic_map": {
            "1": {
                "title": "Topic A",
                "targets": [invalid_target] if invalid_target else ["1-1-1"],
                "match": "exact",
            }
        },
        "question_overrides": {
            "Q-1": {
                "target": invalid_target or "1-1-1",
                "topic": "Topic A",
                "sources": ["PYQ"],
            }
        },
    }
    questions = {
        "schema_version": 2,
        "pyq": [
            {
                "id": "Q-1",
                "unit": 2,
                "topic": 1,
                "micro": 1,
                "type": "PYQ",
                "options": ["A", "B", "C", "D"],
                "answer": 0,
                "explanation": "Explanation 1",
            },
            {
                "id": "Q-2",
                "unit": 1,
                "topic": 1,
                "micro": 1,
                "type": "PYQ",
                "options": ["A", "B", "C", "D"],
                "answer": 1,
                "explanation": "Explanation 2",
            },
            {
                "id": "Q-unmapped",
                "unit": None,
                "topic": None,
                "micro": None,
                "type": "PYQ",
                "options": ["A", "B", "C", "D"],
                "answer": 2,
                "explanation": "Explanation 3",
            },
        ],
        "practice": [],
    }
    (root / "data" / "syllabus-index.json").write_text(json.dumps(syllabus), encoding="utf-8")
    (root / "data" / "mcq_mapping.json").write_text(json.dumps(mapping), encoding="utf-8")
    (root / "content" / "questions" / "questions.json").write_text(json.dumps(questions), encoding="utf-8")


class ReconcilePyqYieldTests(unittest.TestCase):
    def test_frequency_band_levels_and_zero_none(self):
        self.assertEqual(frequency_band(0, "unit"), "none")
        self.assertEqual(frequency_band(0, "topic"), "none")
        self.assertEqual(frequency_band(0, "micro"), "none")
        self.assertEqual(frequency_band(200, "unit"), "A")
        self.assertEqual(frequency_band(115, "unit"), "B")
        self.assertEqual(frequency_band(50, "unit"), "C")
        self.assertEqual(frequency_band(24, "unit"), "D")
        self.assertEqual(frequency_band(25, "topic"), "A")
        self.assertEqual(frequency_band(10, "topic"), "B")
        self.assertEqual(frequency_band(4, "topic"), "C")
        self.assertEqual(frequency_band(1, "topic"), "D")
        self.assertEqual(frequency_band(8, "micro"), "A")
        self.assertEqual(frequency_band(4, "micro"), "B")
        self.assertEqual(frequency_band(2, "micro"), "C")
        self.assertEqual(frequency_band(1, "micro"), "D")

    def test_blocks_invalid_mapping_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            make_fixture_repo(root, invalid_target="9-9-9")
            rc = reconcile(root=root, check_only=False)
            self.assertEqual(rc, 1)

    def test_reconciles_drifted_overrides_and_derives_multilevel_yield(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            make_fixture_repo(root)
            self.assertEqual(reconcile(root=root, check_only=True), 1)
            self.assertEqual(reconcile(root=root, check_only=False), 0)
            self.assertEqual(reconcile(root=root, check_only=True), 0)

            questions = json.loads((root / "content/questions/questions.json").read_text(encoding="utf-8"))
            q1 = next(q for q in questions["pyq"] if q["id"] == "Q-1")
            self.assertEqual((q1["unit"], q1["topic"], q1["micro"]), (1, 1, 1))
            q_unmapped = next(q for q in questions["pyq"] if q["id"] == "Q-unmapped")
            self.assertIsNone(q_unmapped["unit"])

            syllabus = json.loads((root / "data/syllabus-index.json").read_text(encoding="utf-8"))
            u1, u2 = syllabus["units"]
            self.assertEqual((u1["pyq_count"], u1["pyq_frequency_band"]), (2, "D"))
            self.assertEqual((u2["pyq_count"], u2["pyq_frequency_band"]), (0, "none"))
            t1 = u1["topics"][0]
            self.assertEqual((t1["pyq_count"], t1["pyq_frequency_band"]), (2, "D"))
            m1, m2 = t1["microtopics"]
            self.assertEqual((m1["pyq_count"], m1["pyq_frequency_band"]), (2, "C"))
            self.assertEqual((m2["pyq_count"], m2["pyq_frequency_band"]), (0, "none"))
            self.assertEqual(
                find_yield_mismatches(syllabus, questions, canonical_microtopics(syllabus)),
                [],
            )

    def test_excludes_quarantined_pyqs_from_yield_counts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            make_fixture_repo(root)
            q_path = root / "content/questions/questions.json"
            questions = json.loads(q_path.read_text(encoding="utf-8"))
            questions["pyq"][1]["quarantined"] = True
            questions["pyq"][1]["quarantine_reason"] = "Broken source options."
            q_path.write_text(json.dumps(questions), encoding="utf-8")

            self.assertEqual(reconcile(root=root, check_only=False), 0)
            syllabus = json.loads((root / "data/syllabus-index.json").read_text(encoding="utf-8"))
            u1 = syllabus["units"][0]
            self.assertEqual((u1["pyq_count"], u1["pyq_frequency_band"]), (1, "D"))
            m1 = u1["topics"][0]["microtopics"][0]
            self.assertEqual((m1["pyq_count"], m1["pyq_frequency_band"]), (1, "D"))


if __name__ == "__main__":
    unittest.main()
