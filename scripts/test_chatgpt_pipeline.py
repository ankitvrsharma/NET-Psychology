"""Regression tests for repository-only ChatGPT-assisted content tasks."""
import json
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import prepare_chatgpt_packet as packet
from scripts import import_chatgpt_response as importer

ROOT = Path(__file__).resolve().parents[1]


class ChatGPTPacketTests(unittest.TestCase):
    def test_evidence_is_ranked_and_page_markers_are_preserved(self):
        chunks = [
            ("sources/inbox/book.pdf", 0, "[PAGE 1]\nResearch means systematic inquiry."),
            ("sources/inbox/book.pdf", 1, "[PAGE 2]\nUnrelated visual perception content."),
            ("sources/inbox/notes.txt", 0, "Research aims to answer questions using evidence."),
        ]
        ref = {"id": "1-1-1", "title": "Research", "topic_title": "Research Methods", "unit_title": "Methods"}
        selected = packet.select_evidence(ref, chunks)
        self.assertGreaterEqual(len(selected), 2)
        self.assertIn("[PAGE 1]", selected[0]["text"])
        self.assertGreater(selected[0]["relevance_score"], 0)

    def test_packet_uses_complete_standing_instruction_file(self):
        instructions = json.loads((ROOT / "data/content-enrichment-instructions.json").read_text(encoding="utf-8"))
        self.assertTrue(instructions.get("enabled"))
        for key in ("website_philosophy", "source_use", "microtopic", "deep_dive", "active_recall", "revision", "practice", "cross_references", "verification"):
            self.assertTrue(instructions["modular_instructions"].get(key), key)

    def test_request_is_valid_json_and_workflow_has_no_model_secret(self):
        json.loads((ROOT / "data/content-generation-request.json").read_text(encoding="utf-8"))
        workflow = (ROOT / ".github/workflows/source-to-content.yml").read_text(encoding="utf-8")
        self.assertNotIn("GEMINI_API_KEY", workflow)
        self.assertNotIn("generateContent", workflow)
        self.assertIn("prepare_chatgpt_packet.py", workflow)
        self.assertIn("import_chatgpt_response.py", workflow)

    def test_markdown_packet_includes_prompt_and_source_manifest(self):
        packet_data = {
            "request": {"request_id": "test"},
            "operation": "unit_rewrite",
            "source_manifest": [{"path": "sources/inbox/example.pdf", "sha256": "abc"}],
            "topics": [{"canonical": {"id": "1-1-1"}}],
            "records": [],
            "chatgpt_prompt": "Apply every standing instruction and return valid JSON."
        }
        markdown = packet.make_markdown(packet_data)
        self.assertIn("Apply every standing instruction", markdown)
        self.assertIn("1-1-1", markdown)
        self.assertIn("sources/inbox/example.pdf", markdown)

    def test_repository_only_policy_is_valid_json(self):
        policy = json.loads((ROOT / "sources/source-policy.json").read_text(encoding="utf-8"))
        self.assertIn("repository", policy["source_truth_policy"].lower())
        instructions = json.loads((ROOT / "data/content-enrichment-instructions.json").read_text(encoding="utf-8"))
        self.assertIn("ONLY resources already present", instructions["modular_instructions"]["source_use"])

    def test_legacy_gemini_api_code_is_removed(self):
        source = (ROOT / "scripts/source_to_content.py").read_text(encoding="utf-8")
        workflow = (ROOT / ".github/workflows/source-to-content.yml").read_text(encoding="utf-8")
        admin = (ROOT / "admin.js").read_text(encoding="utf-8")
        self.assertNotIn("GEMINI_API_KEY", source + workflow + admin)
        self.assertNotIn("generateContent", source + workflow + admin)
        self.assertNotIn("Gemini", admin)

    def test_pyq_update_cannot_rewrite_authentic_question(self):
        qstore = {"pyq": [{"id": "PYQ-1", "question": "Which theory explains learning?", "options": ["A", "B", "C", "D"], "answer": "A", "year": 2024, "explanation": "Old explanation."}]}
        with patch.object(importer.stc, "load", return_value=qstore):
            _, errors = importer.validate_record_updates(
                {"question_updates": [{"id": "PYQ-1", "updates": {"question": "Which theory best explains learning?", "explanation": "A detailed explanation grounded in repository source evidence, with a clear reason why the correct option fits the concept."}}]},
                "pyq_improvement", {})
        self.assertTrue(any("question wording may not change" in e for e in errors))

    def test_pyq_update_allows_whitespace_formatting_and_explanation(self):
        qstore = {"pyq": [{"id": "PYQ-1", "question": "Which theory explains learning?", "options": ["A", "B", "C", "D"], "answer": "A", "year": 2024, "explanation": "Old explanation."}]}
        with patch.object(importer.stc, "load", return_value=qstore):
            updates, errors = importer.validate_record_updates(
                {"question_updates": [{"id": "PYQ-1", "updates": {"question": "Which theory  explains learning?", "explanation": "A detailed explanation grounded in repository source evidence, with a clear reason why the correct option fits the concept."}}]},
                "pyq_improvement", {})
        self.assertFalse(errors)
        self.assertEqual(updates[0]["id"], "PYQ-1")

    def test_mcq_correct_answer_cannot_be_changed(self):
        qstore = {"practice": [{"id": "MCQ-1", "question": "Which theory explains learning?", "options": ["A", "B", "C", "D"], "correct_answer": "A", "explanation": "Old explanation."}]}
        with patch.object(importer.stc, "load", return_value=qstore):
            _, errors = importer.validate_record_updates(
                {"question_updates": [{"id": "MCQ-1", "updates": {"correct_answer": "B", "explanation": "A detailed explanation grounded in repository source evidence, with a clear reason why the correct option fits the concept."}}]},
                "mcq_improvement", {})
        self.assertTrue(any("cannot update question field correct_answer" in e for e in errors))

    def test_admin_exposes_all_requested_content_operations(self):
        admin = (ROOT / "admin.js").read_text(encoding="utf-8")
        for operation in ("unit_rewrite", "quick_cards_rewrite", "mcq_improvement", "pyq_improvement"):
            self.assertIn(operation, admin)

    def test_expert_verified_quick_card_mcq_and_pyq_rejected_by_importer(self):
        verification = {
            "schema_version": 3,
            "items": {
                "quickCards": {"QC-1": "EXPERT VERIFIED"},
                "questions": {"MCQ-1": "EXPERT VERIFIED", "PYQ-1": "EXPERT VERIFIED"},
            },
        }
        qstore = {
            "practice": [{"id": "MCQ-1", "question": "Q?", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "Old."}],
            "pyq": [{"id": "PYQ-1", "question": "P?", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "Old."}],
        }
        quick_store = {"QC-1": {"id": "QC-1", "title": "Old title", "unit": 1, "topic": 1, "micro": 1}}
        long_exp = "A detailed explanation grounded in repository source evidence, explaining clearly why the correct option fits."

        with patch.object(importer.stc, "load", return_value=quick_store):
            _, errs = importer.validate_record_updates(
                {"quick_cards": [{"id": "QC-1", "updates": {"title": "New title"}}]},
                "quick_cards_rewrite", {}, verification
            )
        self.assertTrue(any("EXPERT VERIFIED" in e for e in errs))

        with patch.object(importer.stc, "load", return_value=qstore):
            _, errs_mcq = importer.validate_record_updates(
                {"question_updates": [{"id": "MCQ-1", "updates": {"explanation": long_exp}}]},
                "mcq_improvement", {}, verification
            )
            _, errs_pyq = importer.validate_record_updates(
                {"question_updates": [{"id": "PYQ-1", "updates": {"explanation": long_exp}}]},
                "pyq_improvement", {}, verification
            )
        self.assertTrue(any("EXPERT VERIFIED" in e for e in errs_mcq))
        self.assertTrue(any("EXPERT VERIFIED" in e for e in errs_pyq))

    def test_apply_staged_skips_expert_verified_quick_cards_and_questions(self):
        import tempfile
        from scripts import source_to_content as stc

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            staging = tmp / "staging"
            staging.mkdir()
            approved = {
                "schema_version": 2,
                "operation": "mixed",
                "packages": [],
                "quick_cards": [
                    {"id": "QC-LOCKED", "updates": {"title": "SHOULD NOT APPLY"}},
                    {"id": "QC-OPEN", "updates": {"title": "Updated title"}},
                ],
                "question_updates": [
                    {"id": "Q-LOCKED", "updates": {"explanation": "SHOULD NOT APPLY"}},
                    {"id": "Q-OPEN", "updates": {"explanation": "Updated explanation"}},
                ],
            }
            (staging / "canonical-content-approved.json").write_text(json.dumps(approved), encoding="utf-8")
            quick_path = tmp / "quick_cards.json"
            quick_path.write_text(json.dumps({
                "QC-LOCKED": {"id": "QC-LOCKED", "title": "Original locked"},
                "QC-OPEN": {"id": "QC-OPEN", "title": "Original open"},
            }), encoding="utf-8")
            q_path = tmp / "questions.json"
            q_path.write_text(json.dumps({
                "pyq": [{"id": "Q-LOCKED", "question": "Q1", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "Original locked"}],
                "practice": [{"id": "Q-OPEN", "question": "Q2", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "Original open"}],
            }), encoding="utf-8")
            ver_path = tmp / "verification-state.json"
            ver_path.write_text(json.dumps({
                "schema_version": 3,
                "items": {
                    "quickCards": {"QC-LOCKED": "EXPERT VERIFIED"},
                    "questions": {"Q-LOCKED": "EXPERT VERIFIED"},
                },
                "updated_at": "",
            }), encoding="utf-8")
            empty_json = tmp / "empty.json"
            empty_json.write_text("{}", encoding="utf-8")

            with patch.object(stc, "STAGING", staging), \
                 patch.object(stc, "QUICK", quick_path), \
                 patch.object(stc, "QUESTIONS", q_path), \
                 patch.object(stc, "VERIFICATION", ver_path), \
                 patch.object(stc, "MICRO", empty_json), \
                 patch.object(stc, "REVISION", empty_json), \
                 patch.object(stc, "ROOT", tmp), \
                 patch.object(stc, "load_source_library", return_value=([], [], {"files": 0})), \
                 patch("sys.argv", ["source_to_content.py", "--apply-staged"]):
                (tmp / "content/deep-dive").mkdir(parents=True)
                (tmp / "content/deep-dive/deep_dive.json").write_text("{}", encoding="utf-8")
                (tmp / "content/active-recall").mkdir(parents=True)
                (tmp / "content/active-recall/active_recall.json").write_text("{}", encoding="utf-8")
                (tmp / "content/practice").mkdir(parents=True)
                (tmp / "content/practice/practice_mcqs.json").write_text("{}", encoding="utf-8")
                self.assertEqual(stc.main(), 0)

            quick_after = json.loads(quick_path.read_text(encoding="utf-8"))
            q_after = json.loads(q_path.read_text(encoding="utf-8"))
            self.assertEqual(quick_after["QC-LOCKED"]["title"], "Original locked")
            self.assertEqual(quick_after["QC-OPEN"]["title"], "Updated title")
            self.assertEqual(q_after["pyq"][0]["explanation"], "Original locked")
            self.assertEqual(q_after["practice"][0]["explanation"], "Updated explanation")

    def test_validate_verification_state_rejects_bad_buckets_statuses_and_orphans(self):
        from scripts import validate_content as vc

        canonical = {"1-1-1"}
        qids = {"Q1"}
        qcids = {"QC1"}
        valid = {
            "schema_version": 3,
            "items": {
                "microtopics": {"1-1-1": "EXPERT VERIFIED"},
                "questions": {"Q1": "NEEDS_REVISION"},
                "quickCards": {"QC1": "AI REVIEWED"},
            },
            "updated_at": "",
        }
        self.assertEqual(vc.validate_verification_state(valid, canonical, qids, qcids), 3)

        bad_bucket = {"schema_version": 3, "items": {"unknownBucket": {"1-1-1": "EXPERT VERIFIED"}}}
        with self.assertRaises(AssertionError):
            vc.validate_verification_state(bad_bucket, canonical, qids, qcids)

        bad_status = {"schema_version": 3, "items": {"microtopics": {"1-1-1": "APPROVED"}}}
        with self.assertRaises(AssertionError):
            vc.validate_verification_state(bad_status, canonical, qids, qcids)

        orphan_id = {"schema_version": 3, "items": {"questions": {"DOES-NOT-EXIST": "NEEDS_REVISION"}}}
        with self.assertRaises(AssertionError):
            vc.validate_verification_state(orphan_id, canonical, qids, qcids)

    def test_edge_function_allowlist_and_pr_branch_contracts(self):
        edge = (ROOT / "supabase/functions/admin-github-write/index.ts").read_text(encoding="utf-8")
        self.assertIn("'data/content-generation-request.json'", edge)
        self.assertIn("admin-content/", edge)
        self.assertIn("'content/microtopics/micro_topics.json'", edge)
        self.assertIn("'content/questions/questions.json'", edge)


if __name__ == "__main__":
    unittest.main()
