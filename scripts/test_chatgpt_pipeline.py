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
        for operation in ("unit_rewrite", "practice_mcq_generation", "quick_cards_rewrite", "mcq_improvement", "pyq_improvement"):
            self.assertIn(operation, admin)

    def test_validate_practice_pool_accepts_empty_and_partial_and_rejects_invalid(self):
        from scripts import validate_content as vc

        canonical = {"1-1-1": "Topic One", "1-1-2": "Topic Two", "9-1-1": "Unit Nine Concept"}
        covered, total_mcqs, pct = vc.validate_practice_pool({}, canonical)
        self.assertEqual((covered, total_mcqs, pct), (0, 0, 0.0))

        valid_mcq = {
            "id": "9-1-1-P1",
            "question": "Which intervention best matches the scenario?",
            "options": ["Option A", "Option B", "Option C", "Option D"],
            "correct_answer": "Option B",
            "explanation": "Option B aligns with the source-grounded concept.",
        }
        partial = {
            "9-1-1": {
                "id": "9-1-1P",
                "microtopic_id": "9-1-1",
                "title": "Unit Nine Concept",
                "questions": [valid_mcq],
            }
        }
        covered, total_mcqs, pct = vc.validate_practice_pool(partial, canonical)
        self.assertEqual((covered, total_mcqs), (1, 1))
        self.assertAlmostEqual(pct, 100.0 / 3.0, places=3)

        bad_id = {"99-99-99": {"id": "99-99-99P", "microtopic_id": "99-99-99", "title": "Nope", "questions": [valid_mcq]}}
        with self.assertRaises(AssertionError):
            vc.validate_practice_pool(bad_id, canonical)

        bad_component_id = {"9-1-1": {**partial["9-1-1"], "id": "9-1-1X"}}
        with self.assertRaises(AssertionError):
            vc.validate_practice_pool(bad_component_id, canonical)

        bad_answer = {"9-1-1": {**partial["9-1-1"], "questions": [{**valid_mcq, "correct_answer": "Nonexistent"}]}}
        with self.assertRaises(AssertionError):
            vc.validate_practice_pool(bad_answer, canonical)

        bad_options = {"9-1-1": {**partial["9-1-1"], "questions": [{**valid_mcq, "options": ["Option A", "Option B"]}]}}
        with self.assertRaises(AssertionError):
            vc.validate_practice_pool(bad_options, canonical)

    def test_practice_mcq_generation_validation_and_lock_enforcement(self):
        refs = {
            "9-1-1": {"id": "9-1-1", "unit": 9, "topic": 1, "micro": 1, "title": "Concept A"},
            "9-1-2": {"id": "9-1-2", "unit": 9, "topic": 1, "micro": 2, "title": "Concept B"},
        }
        valid_mcq = {
            "id": "9-1-1-P1",
            "question": "Which option best applies Concept A?",
            "options": ["Choice 1", "Choice 2", "Choice 3", "Choice 4"],
            "correct_answer": "Choice 2",
            "explanation": "Choice 2 is directly supported by the repository source material.",
        }
        raw = {
            "request_id": "req-1",
            "operation": "practice_mcq_generation",
            "target_microtopics": ["9-1-1"],
            "practice_packages": [{"microtopic_id": "9-1-1", "practice_mcqs": [valid_mcq]}],
        }
        cleaned, errors = importer.validate_practice_mcq_response(
            raw, {"target_unit_id": "9", "target_microtopics": ["9-1-1"]}, refs, {"items": {}}
        )
        self.assertFalse(errors)
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0]["microtopic_id"], "9-1-1")

        # EXPERT VERIFIED practice component cannot be modified
        locked_verification = {"items": {"practice": {"9-1-1": "EXPERT VERIFIED"}}}
        with patch.object(importer, "published", return_value={"practice": {"practice_mcqs": [{**valid_mcq, "question": "Locked question"}]}}):
            _, lock_errors = importer.validate_practice_mcq_response(
                raw, {"target_unit_id": "9", "target_microtopics": ["9-1-1"]}, refs, locked_verification
            )
        self.assertTrue(any("EXPERT VERIFIED" in e for e in lock_errors))

    def test_practice_mcq_generation_end_to_end_pipeline(self):
        import contextlib
        import sys
        import tempfile
        stc = packet.stc

        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            (tmp_root / "data").mkdir(parents=True)
            (tmp_root / "sources").mkdir(parents=True)
            (tmp_root / "content/microtopics").mkdir(parents=True)
            (tmp_root / "content/deep-dive").mkdir(parents=True)
            (tmp_root / "content/active-recall").mkdir(parents=True)
            (tmp_root / "content/revision").mkdir(parents=True)
            (tmp_root / "content/practice").mkdir(parents=True)
            (tmp_root / "content/questions").mkdir(parents=True)
            (tmp_root / "content-staging").mkdir(parents=True)

            syllabus = {
                "units": [
                    {
                        "id": 9,
                        "title": "Human Development",
                        "topics": [
                            {
                                "id": 1,
                                "title": "Developmental Processes",
                                "microtopics": [
                                    {"id": 1, "title": "Attachment Theory"},
                                    {"id": 2, "title": "Cognitive Development"},
                                    {"id": 3, "title": "Moral Reasoning"},
                                ],
                            }
                        ],
                    }
                ]
            }
            (tmp_root / "data/syllabus-index.json").write_text(json.dumps(syllabus), encoding="utf-8")
            (tmp_root / "data/content-enrichment-instructions.json").write_text(json.dumps({"enabled": True}), encoding="utf-8")
            (tmp_root / "sources/source-policy.json").write_text(json.dumps({"source_truth_policy": "repository only"}), encoding="utf-8")

            micro_data = {
                "9-1-1": {"id": "9-1-1", "title": "Attachment Theory", "expert_explanation": "Original attachment note"},
                "9-1-2": {"id": "9-1-2", "title": "Cognitive Development", "expert_explanation": "Original cognitive note"},
                "9-1-3": {"id": "9-1-3", "title": "Moral Reasoning", "expert_explanation": "Original moral note"},
            }
            (tmp_root / "content/microtopics/micro_topics.json").write_text(json.dumps(micro_data), encoding="utf-8")
            (tmp_root / "content/deep-dive/deep_dive.json").write_text(json.dumps({}), encoding="utf-8")
            (tmp_root / "content/active-recall/active_recall.json").write_text(json.dumps({}), encoding="utf-8")
            (tmp_root / "content/revision/revision_guidance.json").write_text(json.dumps({}), encoding="utf-8")

            # 9-1-1 already has a PYQ; 9-1-3 has an EXPERT VERIFIED practice package; 9-1-2 is uncovered
            (tmp_root / "content/questions/questions.json").write_text(
                json.dumps({"pyq": [{"id": "PYQ-9-1", "unit": 9, "topic": 1, "micro": 1}], "practice": []}),
                encoding="utf-8",
            )
            locked_practice = {
                "9-1-3": {
                    "id": "9-1-3P",
                    "microtopic_id": "9-1-3",
                    "title": "Moral Reasoning",
                    "questions": [
                        {
                            "id": "9-1-3-P1",
                            "question": "Existing verified question",
                            "options": ["A", "B", "C", "D"],
                            "correct_answer": "A",
                            "explanation": "Verified explanation.",
                        }
                    ],
                }
            }
            (tmp_root / "content/practice/practice_mcqs.json").write_text(json.dumps(locked_practice), encoding="utf-8")
            (tmp_root / "data/verification-state.json").write_text(
                json.dumps({"schema_version": 2, "items": {"practice": {"9-1-3": "EXPERT VERIFIED"}}, "updated_at": ""}),
                encoding="utf-8",
            )
            request_data = {
                "schema_version": 2,
                "request_id": "req-practice-9",
                "operation": "practice_mcq_generation",
                "target_unit_id": "9",
                "target_microtopics": [],
                "target_record_ids": [],
                "instruction": "Generate practice MCQs for uncovered unit 9 concepts.",
            }
            (tmp_root / "data/content-generation-request.json").write_text(json.dumps(request_data), encoding="utf-8")

            fake_chunks = [
                ("sources/inbox/dev.txt", 0, "Attachment Theory Cognitive Development Moral Reasoning human development"),
            ]
            fake_meta = [{"path": "sources/inbox/dev.txt", "sha256": "abc", "chunks": 1, "characters": 70, "extraction_cache": "hit"}]
            fake_stats = {"files": 1, "chunks": 1, "characters": 70, "cache_hits": 1, "cache_misses": 0}

            patches = [
                patch.object(stc, "ROOT", tmp_root),
                patch.object(stc, "SYLLABUS", tmp_root / "data/syllabus-index.json"),
                patch.object(stc, "MICRO", tmp_root / "content/microtopics/micro_topics.json"),
                patch.object(stc, "REVISION", tmp_root / "content/revision/revision_guidance.json"),
                patch.object(stc, "QUESTIONS", tmp_root / "content/questions/questions.json"),
                patch.object(stc, "STAGING", tmp_root / "content-staging"),
                patch.object(stc, "VERIFICATION", tmp_root / "data/verification-state.json"),
                patch.object(stc, "load_source_library", return_value=(fake_chunks, fake_meta, fake_stats)),
                patch.object(packet, "ROOT", tmp_root),
                patch.object(packet, "REQUEST", tmp_root / "data/content-generation-request.json"),
                patch.object(packet, "INSTRUCTIONS", tmp_root / "data/content-enrichment-instructions.json"),
                patch.object(packet, "POLICY", tmp_root / "sources/source-policy.json"),
                patch.object(packet, "VERIFICATION", tmp_root / "data/verification-state.json"),
                patch.object(packet, "OUT_JSON", tmp_root / "content-staging/chatgpt-packet.json"),
                patch.object(packet, "OUT_MD", tmp_root / "content-staging/chatgpt-packet.md"),
                patch.object(importer, "ROOT", tmp_root),
                patch.object(importer, "RESPONSE", tmp_root / "content-staging/chatgpt-response.json"),
                patch.object(importer, "APPROVED", tmp_root / "content-staging/canonical-content-approved.json"),
                patch.object(importer, "REPORT", tmp_root / "content-staging/chatgpt-import-report.json"),
                patch.object(importer, "REQUEST", tmp_root / "data/content-generation-request.json"),
                patch.object(importer, "VERIFICATION", tmp_root / "data/verification-state.json"),
            ]
            with contextlib.ExitStack() as stack:
                for p in patches:
                    stack.enter_context(p)
                with patch.object(sys, "argv", ["prepare_chatgpt_packet.py"]):
                    packet.main()
                built = json.loads((tmp_root / "content-staging/chatgpt-packet.json").read_text(encoding="utf-8"))
                self.assertEqual(built["operation"], "practice_mcq_generation")
                self.assertEqual([t["canonical"]["id"] for t in built["topics"]], ["9-1-2"])

                response_payload = {
                    "request_id": "req-practice-9",
                    "operation": "practice_mcq_generation",
                    "target_microtopics": ["9-1-2"],
                    "practice_packages": [
                        {
                            "microtopic_id": "9-1-2",
                            "practice_mcqs": [
                                {
                                    "id": "9-1-2-P1",
                                    "question": "Which stage describes symbolic thinking in cognitive development?",
                                    "options": ["Sensorimotor", "Preoperational", "Concrete operational", "Formal operational"],
                                    "correct_answer": "Preoperational",
                                    "explanation": "Preoperational thought is characterized by symbolic representation.",
                                }
                            ],
                        }
                    ],
                }
                (tmp_root / "content-staging/chatgpt-response.json").write_text(json.dumps(response_payload), encoding="utf-8")
                importer.main()

                # Also test that source_to_content refuses to overwrite locked 9-1-3 even if present in staged file
                approved = json.loads((tmp_root / "content-staging/canonical-content-approved.json").read_text(encoding="utf-8"))
                approved["practice_packages"].append(
                    {
                        "microtopic_id": "9-1-3",
                        "practice_mcqs": [
                            {
                                "id": "9-1-3-P99",
                                "question": "Attempted overwrite",
                                "options": ["1", "2", "3", "4"],
                                "correct_answer": "1",
                                "explanation": "Should not be written.",
                            }
                        ],
                    }
                )
                (tmp_root / "content-staging/canonical-content-approved.json").write_text(json.dumps(approved), encoding="utf-8")

                with patch.object(sys, "argv", ["source_to_content.py", "--apply-staged"]):
                    stc.main()

                updated_practice = json.loads((tmp_root / "content/practice/practice_mcqs.json").read_text(encoding="utf-8"))
                self.assertIn("9-1-2", updated_practice)
                self.assertEqual(updated_practice["9-1-2"]["id"], "9-1-2P")
                self.assertEqual(updated_practice["9-1-3"], locked_practice["9-1-3"])
                # Micro-topic file remained untouched
                self.assertEqual(
                    json.loads((tmp_root / "content/microtopics/micro_topics.json").read_text(encoding="utf-8")),
                    micro_data,
                )


if __name__ == "__main__":
    unittest.main()
