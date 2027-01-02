"""Regression tests for deterministic content and syllabus integrity gates."""
import copy
import unittest
from pathlib import Path

from scripts import validate_content as vc

ROOT = Path(__file__).resolve().parents[1]


class ValidateContentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.syllabus = vc.load(ROOT / "data/syllabus-index.json")
        cls.canonical, cls.canonical_meta = vc.build_canonical_metadata(cls.syllabus)
        cls.micro = vc.load(ROOT / "content/microtopics/micro_topics.json")
        cls.recall = vc.load(ROOT / "content/active-recall/active_recall.json")
        cls.revision = vc.load(ROOT / "content/revision/revision_guidance.json")
        cls.quick = vc.load(ROOT / "content/quick-learn/quick_cards.json")

    def test_remediated_repository_passes_with_zero_errors(self):
        errors, _ = vc.validate_all(ROOT, verbose=False)
        self.assertEqual(errors, [])

    def test_rejects_injected_duplicate_explanation(self):
        pool = copy.deepcopy(self.micro)
        pool["5-7-2"]["expert_explanation"] = pool["5-7-1"]["expert_explanation"]
        errors = vc.check_duplicate_explanations(pool, "microtopics")
        self.assertTrue(any("5-7-1" in e and "5-7-2" in e for e in errors), errors)

    def test_allows_explicitly_allowlisted_duplicate_explanation(self):
        pool = {
            "7-19-1": {"expert_explanation": "Kohlberg organized moral reasoning into three levels."},
            "9-3-7": {"expert_explanation": "Kohlberg organized moral reasoning into three levels."},
        }
        errors = vc.check_duplicate_explanations(pool, "microtopics")
        self.assertEqual(errors, [])

    def test_rejects_wrong_quick_card_title(self):
        quick = {
            "6-4-4|CORE IDEA": {
                "id": "6-4-4|CORE IDEA",
                "unit": 6,
                "topic": 4,
                "micro": 4,
                "angle": "CORE IDEA",
                "title": "Types of decision-making",
                "explanation": "Sample explanation.",
            }
        }
        errors = vc.check_quick_cards_titles(quick, self.canonical)
        self.assertTrue(any("6-4-4" in e and "quick_card_title_mismatch" in e for e in errors), errors)

    def test_rejects_wrong_active_recall_prompt_title(self):
        recall = {
            "6-4-4": {
                "id": "6-4-4",
                "title": "Stages of problem solving",
                "prompts": [
                    {
                        "type": "FREE RECALL",
                        "prompt": "Without looking at your notes, explain Types of decision-making in 2-3 sentences.",
                        "answer": "Decision making selects among alternatives.",
                    }
                ],
            }
        }
        errors = vc.check_prompt_title_alignment(recall, "activeRecall", self.canonical)
        self.assertTrue(any("6-4-4" in e and "Types of decision-making" in e for e in errors), errors)

    def test_rejects_wrong_revision_prompt_title(self):
        revision = {
            "6-4-5": {
                "id": "6-4-5",
                "title": "Algorithms",
                "recall_before_review": "Decision-making models -> rational vs bounded rationality",
                "weak_point_prompt": "Before reopening Decision-making models, identify weak points.",
            }
        }
        errors = vc.check_prompt_title_alignment(revision, "revisionGuidance", self.canonical)
        self.assertTrue(any("6-4-5" in e and "Decision-making models" in e for e in errors), errors)

    def test_rejects_opening_sentence_matching_another_canonical_title(self):
        pool = {
            "6-4-5": {
                "expert_explanation": "Decision-making models describe how alternatives are evaluated and selected under uncertainty."
            }
        }
        errors, _ = vc.check_explanation_alignment(pool, self.canonical_meta, pool_name="microtopics")
        self.assertTrue(any("opening_sentence_title_mismatch" in e and "6-4-5" in e for e in errors), errors)

    def test_flags_zero_domain_token_overlap(self):
        pool = {
            "6-4-5": {
                "expert_explanation": "Photosynthesis converts sunlight into chemical energy inside plant chloroplasts."
            }
        }
        errors, flags = vc.check_explanation_alignment(
            pool, self.canonical_meta, pool_name="microtopics", strict_token_overlap=True
        )
        self.assertTrue(any("zero_domain_token_overlap" in f and "6-4-5" in f for f in flags), flags)
        self.assertTrue(any("zero_domain_token_overlap" in e and "6-4-5" in e for e in errors), errors)

    def test_rejects_duplicate_syllabus_title_across_topics(self):
        syllabus = copy.deepcopy(self.syllabus)
        # Re-inject mis-parented ANOVA entry under Unit 2 Topic 14 (Factor Analysis)
        unit2 = next(u for u in syllabus["units"] if u["id"] == 2)
        topic14 = next(t for t in unit2["topics"] if t["id"] == 14)
        topic14["microtopics"].append({"id": 6, "title": "Main effects and interaction"})
        errors = vc.check_duplicate_syllabus_titles(syllabus)
        self.assertTrue(any("main effects and interaction" in e for e in errors), errors)

    def test_parity_accepts_workbook_imported_and_rejects_unknown_status(self):
        pyqs = [{"id": "June-2025-1", "session": "June 2025", "question_number": 1, "answer": 0}]
        wb_answers = {("June 2025", "1"): {"answer": 0, "raw": "A"}}
        ok_ledger = {
            "entries": {
                "June-2025-1": {
                    "answer": 0,
                    "answer_letter": "A",
                    "session": "June 2025",
                    "question_number": 1,
                    "provenance": "workbook_import:question_bank.xlsx",
                    "verification_status": "workbook_imported",
                }
            }
        }
        self.assertEqual(vc.check_pyq_answer_key_parity(pyqs, ok_ledger, wb_answers), [])

        bad_ledger = copy.deepcopy(ok_ledger)
        bad_ledger["entries"]["June-2025-1"]["verification_status"] = "unverified"
        errors = vc.check_pyq_answer_key_parity(pyqs, bad_ledger, wb_answers)
        self.assertTrue(any("invalid verification_status" in e for e in errors), errors)


if __name__ == "__main__":
    unittest.main()
