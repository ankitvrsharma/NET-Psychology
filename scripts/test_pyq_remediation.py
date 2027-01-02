"""Regression tests for PYQ remediation, passage schema, and CI quality gates."""
import json
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import clean_pyq_bank as cpb
from scripts import import_chatgpt_response as importer
from scripts import validate_content as validator

ROOT = Path(__file__).resolve().parents[1]


def _base_question(**overrides):
    q = {
        "id": "Test-2025-1",
        "session": "Test 2025",
        "question_number": 1,
        "question": "Which variable is manipulated by the researcher?",
        "options": ["Independent variable", "Dependent variable", "Extraneous variable", "Organismic variable"],
        "answer": 0,
        "type": "PYQ",
        "explanation": "Correct answer: A. Independent variable. In experimental design, the independent variable is systematically manipulated to observe its effect on the dependent variable.",
        "explanation_status": "verified",
        "kind": "direct",
        "unit": 1,
        "topic": 1,
        "micro": 1,
    }
    q.update(overrides)
    return q


class PyqRemediationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        syllabus = json.loads((ROOT / "data/syllabus-index.json").read_text(encoding="utf-8"))
        cls.canonical = {
            f"{u['id']}-{t['id']}-{m['id']}": m.get("title", "")
            for u in syllabus["units"]
            for t in u.get("topics", [])
            for m in t.get("microtopics", [])
        }

    def test_cleaned_questions_bank_passes_validator(self):
        store = json.loads((ROOT / "content/questions/questions.json").read_text(encoding="utf-8"))
        questions = store["pyq"] + store.get("practice", [])
        errors, stats = validator.validate_questions(questions, self.canonical)
        self.assertEqual(errors, [])
        self.assertEqual(len(questions), 2183)
        self.assertEqual(stats["quarantined"], 4)
        self.assertEqual(stats["boilerplate"] + stats["verified"], len(questions))
        self.assertGreaterEqual(stats["verified"], 15)

    def test_validator_rejects_pdf_cta_and_headers(self):
        q = _base_question(question="Which method is used? 333 UGC NET JRF July 2016 Paper II 333 Tap to check answer key")
        errors, _ = validator.validate_questions([q], self.canonical)
        self.assertTrue(any("PDF header or CTA" in e for e in errors))

    def test_validator_rejects_leaked_option_passage(self):
        q = _base_question(
            options=[
                "Independent variable",
                "Dependent variable",
                "Extraneous variable",
                "Organismic variable Instructions for Questions 46 to 50: Read the following paragraph",
            ]
        )
        errors, _ = validator.validate_questions([q], self.canonical)
        self.assertTrue(any("leaked passage" in e for e in errors))

    def test_validator_rejects_duplicate_options_unless_quarantined(self):
        q = _base_question(options=["Associative Agnosia", "Associative Agnosia", "Visual Neglect", "Form Agnosia"])
        errors, _ = validator.validate_questions([q], self.canonical)
        self.assertTrue(any("duplicate options" in e for e in errors))

        q_quarantined = _base_question(
            options=["Associative Agnosia", "Associative Agnosia", "Visual Neglect", "Form Agnosia"],
            quarantined=True,
            quarantine_reason="Duplicate option in source workbook.",
        )
        q_errors, _ = validator.validate_questions([q_quarantined], self.canonical)
        self.assertEqual(q_errors, [])

    def test_validator_rejects_ocr_hyphen_split(self):
        q = _base_question(question="Which neuro- transmitter is involved in Achieve- ment motivation?")
        errors, _ = validator.validate_questions([q], self.canonical)
        self.assertTrue(any("OCR hyphen-split" in e for e in errors))

    def test_validator_rejects_orphaned_above_passage_stem(self):
        q = _base_question(question="In the above study, what is the dependent variable?")
        errors, _ = validator.validate_questions([q], self.canonical)
        self.assertTrue(any("above passage/study" in e for e in errors))

        q_with_passage = _base_question(
            question="In the above study, what is the dependent variable?",
            passage="An investigator studied the effect of noise on numerical problem solving.",
            passage_group_id="Test-2025-1-5",
        )
        ok_errors, _ = validator.validate_questions([q_with_passage], self.canonical)
        self.assertEqual(ok_errors, [])

    def test_validator_rejects_boilerplate_marked_verified(self):
        q = _base_question(
            explanation="Correct answer: A. Independent variable. Evaluate each statement independently against the relevant psychological principle, then select the combination containing only the supported statements.",
            explanation_status="verified",
        )
        errors, _ = validator.validate_questions([q], self.canonical)
        self.assertTrue(any("boilerplate template" in e for e in errors))

    def test_ocr_repair_preserves_compounds_and_joins_splits(self):
        text = "The chi- square test and self- report measured Achieve- ment and Rein- forcements."
        repaired = cpb.repair_ocr_hyphen_splits(text)
        self.assertEqual(repaired, "The chi-square test and self-report measured Achievement and Reinforcements.")

    def test_pyq_improvement_rejects_all_six_boilerplate_templates(self):
        qstore = {"pyq": [_base_question(id="PYQ-1", explanation="Old explanation.")]}
        boilerplate_samples = [
            "Correct answer: A. Independent variable. Evaluate each statement independently against the relevant psychological principle, then select the combination containing only the supported statements.",
            "Correct answer: A. Independent variable. Check each List-I item against its specific person, concept, function, or description. The keyed code is correct only when all four pairings fit; a single incorrect pairing changes the option.",
            "Correct answer: A. Independent variable. Evaluate Assertion (A) and Reason (R) separately, then check whether R actually explains A. The keyed option represents the required truth/explanation relationship.",
            "Correct answer: A. Independent variable. Arrange the items in order. The keyed option preserves that order.",
            "Correct answer: A. Independent variable. The stem describes the concept or relationship represented by Independent variable; the alternatives refer to different concepts or conditions.",
            "Correct answer: A. Independent variable. The item tests a factual association: the relevant person, work, date, contribution, or term is Independent variable.",
        ]
        for sample in boilerplate_samples:
            with patch.object(importer.stc, "load", return_value=qstore):
                _, errors = importer.validate_record_updates(
                    {"question_updates": [{"id": "PYQ-1", "updates": {"explanation": sample}}]},
                    "pyq_improvement",
                    {},
                )
            self.assertTrue(any("boilerplate template" in e for e in errors), f"Failed to reject: {sample}")


if __name__ == "__main__":
    unittest.main()
