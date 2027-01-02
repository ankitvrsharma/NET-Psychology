"""Regression tests for repository-only ChatGPT-assisted content tasks."""
import json
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import prepare_chatgpt_packet as packet
from scripts import import_chatgpt_response as importer
from scripts import validate_content as validator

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
        admin_path = ROOT / "admin.js"
        admin = admin_path.read_text(encoding="utf-8") if admin_path.exists() else ""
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
        admin_path = ROOT / "admin.js"
        if admin_path.exists():
            surface = admin_path.read_text(encoding="utf-8")
        else:
            surface = (
                (ROOT / "scripts/prepare_chatgpt_packet.py").read_text(encoding="utf-8")
                + "\n"
                + (ROOT / "scripts/import_chatgpt_response.py").read_text(encoding="utf-8")
            )
        for operation in ("unit_rewrite", "practice_mcq_generation", "quick_cards_rewrite", "mcq_improvement", "pyq_improvement"):
            self.assertIn(operation, surface)

    def _sample_rewrite_package(self, mid, core, detailed, prompt_text):
        return {
            "microtopic_id": mid,
            "core_explanation": core,
            "detailed_explanation": detailed,
            "recall_prompts": [
                {"type": "FREE RECALL", "prompt": prompt_text, "answer": "Accurate concept answer."}
            ],
            "cross_references": [],
            "revision_guidance": {
                "recall_before_review": f"{prompt_text} core summary.",
                "self_check": "Verify core definition and exam distinction.",
                "weak_point_prompt": f"Identify weak points before reopening {prompt_text}.",
                "rating_instruction": "Again/Hard/Good/Easy",
            },
            "practice_mcqs": [
                {
                    "id": f"{mid}-Q1",
                    "question": "Which statement is accurate?",
                    "options": ["Option A", "Option B", "Option C", "Option D"],
                    "correct_answer": "Option A",
                    "explanation": "Option A accurately reflects the canonical concept.",
                }
            ],
            "sources": ["aron-statistics-6e"],
            "citations": [{"source_id": "aron-statistics-6e", "pages": "10-12", "scope": "core_explanation"}],
        }

    def test_package_response_rejects_duplicate_explanation(self):
        refs = importer.stc.canonical(importer.stc.load(importer.stc.SYLLABUS))
        shared_core = (
            "Signal detection theory separates sensory sensitivity from response bias under uncertainty "
            "using noise and signal-plus-noise distributions across detection trials."
        )
        pkg1 = self._sample_rewrite_package(
            "5-7-1",
            shared_core,
            "Detailed explanation of assumptions of signal detection theory including Gaussian noise distributions and criterion placement.",
            "Explain Assumptions of signal detection theory.",
        )
        pkg2 = self._sample_rewrite_package(
            "5-7-2",
            shared_core,
            "Detailed explanation of applications of signal detection theory in medical radiology, vigilance monitoring, and memory tasks.",
            "Explain Applications of signal detection theory.",
        )
        _, errors = importer.validate_package_response(
            {"target_microtopics": ["5-7-1", "5-7-2"], "packages": [pkg1, pkg2]},
            {"target_microtopics": ["5-7-1", "5-7-2"]},
            refs,
            {"items": {}},
        )
        self.assertTrue(any("duplicate_explanation" in e and "5-7-1" in e and "5-7-2" in e for e in errors), errors)

    def test_package_response_rejects_prompt_and_opening_title_mismatch(self):
        refs = importer.stc.canonical(importer.stc.load(importer.stc.SYLLABUS))
        bad_pkg = self._sample_rewrite_package(
            "6-4-5",
            "Decision-making models describe how alternatives are evaluated and selected under varying levels of risk, uncertainty, and bounded rationality.",
            "Decision-making models contrast normative expected-utility rules with heuristic and satisficing strategies in choice behavior.",
            "Without looking at your notes, explain Decision-making models in 2-3 sentences.",
        )
        _, errors = importer.validate_package_response(
            {"target_microtopics": ["6-4-5"], "packages": [bad_pkg]},
            {"target_microtopics": ["6-4-5"]},
            refs,
            {"items": {}},
        )
        self.assertTrue(any("opening_sentence_title_mismatch" in e for e in errors), errors)
        self.assertTrue(any("prompt_title_mismatch" in e for e in errors), errors)

    def test_quick_cards_rewrite_rejects_title_mismatch_and_duplicate_explanation(self):
        quick_store = {
            "6-4-4|CORE IDEA": {
                "id": "6-4-4|CORE IDEA",
                "unit": 6,
                "topic": 4,
                "micro": 4,
                "angle": "CORE IDEA",
                "title": "Stages of problem solving",
                "explanation": "Original explanation.",
            },
            "6-4-5|CORE IDEA": {
                "id": "6-4-5|CORE IDEA",
                "unit": 6,
                "topic": 4,
                "micro": 5,
                "angle": "CORE IDEA",
                "title": "Algorithms",
                "explanation": "Original algorithm explanation.",
            },
        }
        syllabus_data = importer.stc.load(importer.stc.SYLLABUS)

        def fake_load(path):
            if Path(path) == importer.stc.QUICK:
                return quick_store
            if Path(path) == importer.stc.SYLLABUS:
                return syllabus_data
            return {}

        with patch.object(importer.stc, "load", side_effect=fake_load):
            _, errors = importer.validate_record_updates(
                {
                    "quick_cards": [
                        {
                            "id": "6-4-4|CORE IDEA",
                            "updates": {
                                "title": "Types of decision-making",
                                "explanation": "Identical explanation copied across cards.",
                            },
                        },
                        {
                            "id": "6-4-5|CORE IDEA",
                            "updates": {
                                "title": "Algorithms",
                                "explanation": "Identical explanation copied across cards.",
                            },
                        },
                    ]
                },
                "quick_cards_rewrite",
                {},
            )
        self.assertTrue(any("quick_card_title_mismatch" in e for e in errors), errors)
        self.assertTrue(any("duplicate_explanation" in e for e in errors), errors)

    def test_pyq_improvement_blocks_unapproved_answer_edit(self):
        qstore = {"pyq": [{"id": "June-2019-79", "question": "Which hypothesis?", "options": ["Blank-out", "Just world", "Kama", "Retribution"], "answer": 3, "explanation": "Old explanation."}]}
        with patch.object(importer.stc, "load", return_value=qstore):
            _, errors = importer.validate_record_updates(
                {"question_updates": [{"id": "June-2019-79", "updates": {
                    "answer": 1,
                    "explanation": "Correct answer: B. Just world. Proposed by Lerner, this describes the belief that good things happen to good people."
                }}]},
                "pyq_improvement", {})
        self.assertTrue(any("cannot update question field answer" in e for e in errors))

    def test_pyq_key_correction_accepts_ledger_backed_fix(self):
        qstore = {"pyq": [{"id": "June-2019-79", "question": "Which hypothesis?", "options": ["Blank-out", "Just world", "Kama", "Retribution"], "answer": 3, "explanation": "Old explanation."}]}
        ledger_entries = {"June-2019-79": {"answer": 1, "answer_letter": "B", "provenance": "expert-audit:psychology-reference+official-concept-verification", "verification_status": "reconciled"}}
        with patch.object(importer.stc, "load", return_value=qstore), patch.object(importer, "load_ledger_entries", return_value=ledger_entries):
            updates, errors = importer.validate_record_updates(
                {"question_updates": [{"id": "June-2019-79", "updates": {
                    "answer": 1,
                    "ledger_citation": "expert-audit:psychology-reference+official-concept-verification",
                    "explanation": "Correct answer: B. Just world. Proposed by Melvin Lerner, the just-world hypothesis describes the belief that people get what they deserve."
                }}]},
                "pyq_key_correction", {})
        self.assertFalse(errors)
        self.assertEqual(len(updates), 1)
        self.assertEqual(updates[0]["updates"]["answer"], 1)

    def test_pyq_key_correction_rejects_missing_citation_or_mismatched_key(self):
        qstore = {"pyq": [{"id": "June-2019-79", "question": "Which hypothesis?", "options": ["Blank-out", "Just world", "Kama", "Retribution"], "answer": 3, "explanation": "Old explanation."}]}
        ledger_entries = {"June-2019-79": {"answer": 1, "answer_letter": "B", "provenance": "expert-audit:psychology-reference+official-concept-verification", "verification_status": "reconciled"}}
        with patch.object(importer.stc, "load", return_value=qstore), patch.object(importer, "load_ledger_entries", return_value=ledger_entries):
            # Missing ledger_citation
            _, err_missing = importer.validate_record_updates(
                {"question_updates": [{"id": "June-2019-79", "updates": {
                    "answer": 1,
                    "explanation": "Correct answer: B. Just world. Proposed by Melvin Lerner, the just-world hypothesis describes the belief that people get what they deserve."
                }}]},
                "pyq_key_correction", {})
            self.assertTrue(any("ledger_citation" in e for e in err_missing))

            # Answer disagrees with ledger
            _, err_wrong_ans = importer.validate_record_updates(
                {"question_updates": [{"id": "June-2019-79", "updates": {
                    "answer": 2,
                    "ledger_citation": "expert-audit:psychology-reference+official-concept-verification",
                    "explanation": "Correct answer: C. Kama. This explanation disagrees with the canonical ledger answer."
                }}]},
                "pyq_key_correction", {})
            self.assertTrue(any("does not match canonical ledger answer" in e for e in err_wrong_ans))

            # Explanation prefix disagrees with proposed answer
            _, err_prefix = importer.validate_record_updates(
                {"question_updates": [{"id": "June-2019-79", "updates": {
                    "answer": 1,
                    "ledger_citation": "expert-audit:psychology-reference+official-concept-verification",
                    "explanation": "Correct answer: D. Retribution. This parroted explanation disagrees with the newly corrected answer."
                }}]},
                "pyq_key_correction", {})
            self.assertTrue(any("explanation prefix" in e for e in err_prefix))

    def test_validate_content_detects_key_and_explanation_mismatches(self):
        pyqs = [{"id": "July-2016-1", "session": "July 2016", "question_number": 1, "options": ["Shaping", "Stimulus control", "Chaining", "Stimulus generalization"], "answer": 1, "explanation": "Correct answer: B. Stimulus control. Wrong explanation."}]
        ledger = {"entries": {"July-2016-1": {"answer": 2, "answer_letter": "C", "provenance": "expert-audit:official-ugc-net-july-2016-key", "verification_status": "reconciled"}}}
        wb = {("July 2016", "1"): {"answer": 2, "raw": "3"}}
        parity_errors = validator.check_pyq_answer_key_parity(pyqs, ledger, wb)
        self.assertTrue(any("questions.json answer 1 (B) != ledger answer 2 (C)" in e for e in parity_errors))

        bad_exp = [{"id": "July-2016-1", "options": ["Shaping", "Stimulus control", "Chaining", "Stimulus generalization"], "answer": 2, "explanation": "Correct answer: B. Stimulus control. Parroted wrong prefix."}]
        exp_errors = validator.check_explanation_consistency(bad_exp)
        self.assertTrue(any("explanation prefix 'Correct answer: B.' disagrees with answer C" in e for e in exp_errors))

    def test_select_evidence_filters_stopwords_weights_fields_and_sorts_per_source(self):
        chunks = [
            (
                "sources/inbox/Abnormal Psychology Chart .pdf",
                0,
                "[PAGE 1]\nThe research of abnormal behavior in clinical psychology and the methods of diagnosis.",
                "abnormal-psychology-chart",
                1,
                1,
            ),
            (
                "sources/inbox/Abnormal_Psychology_17th_Edition_-_James_N_Butcher_Flattened_Compressed.pdf",
                0,
                "[PAGE 12]\nResearch and statistics in abnormal psychology and clinical disorders.",
                "butcher-abnormal-psychology-17e",
                12,
                14,
            ),
            (
                "sources/inbox/Garrett - Statistics in Psychology and Education.pdf",
                4,
                "[PAGE 276]\nAnalysis of variance partitions total variance into between-groups and within-groups variance for F-ratio testing.\n\n[PAGE 278]\nOne-way analysis of variance assumptions.",
                "garrett-statistics",
                276,
                278,
            ),
            (
                "sources/inbox/Statistics_for_Psychology,_6th_Edition_Arthur_Aron_Ph_D_,_Elaine.pdf",
                7,
                "[PAGE 310]\nANOVA (analysis of variance) compares means across three or more groups using the F distribution.\n\n[PAGE 312]\nCalculating ANOVA sums of squares.",
                "aron-statistics-6e",
                310,
                312,
            ),
        ]
        ref = {
            "id": "2-16-1",
            "unit": 2,
            "title": "ANOVA",
            "topic_title": "ANOVA",
            "unit_title": "Research Methodology and Statistics",
        }
        selected = packet.select_evidence(ref, chunks)
        top_ids = [row["source_id"] for row in selected[:2]]
        self.assertEqual(set(top_ids), {"aron-statistics-6e", "garrett-statistics"})
        for row in selected[:2]:
            self.assertTrue(row["page_range"])
            self.assertIsInstance(row["page_start"], int)
            self.assertIsInstance(row["page_end"], int)

    def _sample_package(self, mid="2-16-1", sources=None, citations=None):
        return {
            "microtopic_id": mid,
            "core_explanation": "Analysis of variance (ANOVA) is a parametric statistical procedure used to test differences among three or more group means by comparing between-group variance to within-group variance via the F ratio.",
            "detailed_explanation": "In one-way ANOVA, total sum of squares is partitioned into between-groups and within-groups components. Dividing each by its degrees of freedom yields mean squares whose ratio forms the F statistic.",
            "recall_prompts": [{"type": "concept", "prompt": "What ratio defines the F statistic in ANOVA?", "answer": "Between-group mean square divided by within-group mean square."}],
            "cross_references": [],
            "revision_guidance": {
                "recall_before_review": "State the null hypothesis of one-way ANOVA.",
                "self_check": "Contrast F-test with multiple t-tests.",
                "weak_point_prompt": "Check degrees of freedom formulas.",
                "rating_instruction": "Rate confidence from 1 to 5.",
            },
            "practice_mcqs": [
                {
                    "id": "MCQ-ANOVA-1",
                    "question": "Which ratio is computed in a one-way ANOVA?",
                    "options": ["MS_between / MS_within", "MS_within / MS_between", "SD / Mean", "SS_total / N"],
                    "correct_answer": "MS_between / MS_within",
                    "explanation": "ANOVA computes F as the ratio of between-group variance estimate to within-group variance estimate.",
                }
            ],
            "sources": sources if sources is not None else ["aron-statistics-6e"],
            "citations": citations if citations is not None else [{"source_id": "aron-statistics-6e", "pages": "310-312", "scope": "core_explanation"}],
        }

    def test_validate_package_response_accepts_valid_sources_and_citations(self):
        refs = {"2-16-1": {"id": "2-16-1", "unit": 2, "title": "ANOVA"}}
        raw = {"target_microtopics": ["2-16-1"], "packages": [self._sample_package()]}
        request = {"target_microtopics": ["2-16-1"]}
        pkt = {
            "topics": [
                {
                    "canonical": {"id": "2-16-1"},
                    "source_excerpts": [{"source_id": "aron-statistics-6e", "page_start": 308, "page_end": 315}],
                }
            ]
        }
        cleaned, errors = importer.validate_package_response(raw, request, refs, {"items": {}}, packet=pkt)
        self.assertEqual(errors, [])
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0]["sources"], ["aron-statistics-6e"])
        self.assertEqual(cleaned[0]["citations"][0]["pages"], "310-312")

    def test_validate_package_response_rejects_prohibited_unregistered_and_out_of_range_pages(self):
        refs = {"2-16-1": {"id": "2-16-1", "unit": 2, "title": "ANOVA"}}
        request = {"target_microtopics": ["2-16-1"]}
        pkt = {
            "topics": [
                {
                    "canonical": {"id": "2-16-1"},
                    "source_excerpts": [{"source_id": "aron-statistics-6e", "page_start": 308, "page_end": 315}],
                }
            ]
        }

        # Prohibited external source
        raw_prohibited = {
            "target_microtopics": ["2-16-1"],
            "packages": [self._sample_package(sources=["simply-psychology"], citations=[{"source_id": "simply-psychology", "pages": "1", "scope": "core_explanation"}])],
        }
        _, errors = importer.validate_package_response(raw_prohibited, request, refs, {"items": {}}, packet=pkt)
        self.assertTrue(any("prohibited external source" in e for e in errors))

        # Out-of-scope Paper 1 source
        raw_oos = {
            "target_microtopics": ["2-16-1"],
            "packages": [self._sample_package(sources=["nta-ugc-net-paper-1-disha"], citations=[{"source_id": "nta-ugc-net-paper-1-disha", "pages": "10", "scope": "core_explanation"}])],
        }
        _, errors_oos = importer.validate_package_response(raw_oos, request, refs, {"items": {}}, packet=pkt)
        self.assertTrue(any("out-of-scope source" in e for e in errors_oos))

        # Out-of-range page citation (exceeds packet excerpt bounds and book page count)
        raw_oob = {
            "target_microtopics": ["2-16-1"],
            "packages": [self._sample_package(citations=[{"source_id": "aron-statistics-6e", "pages": "9999", "scope": "core_explanation"}])],
        }
        _, errors_oob = importer.validate_package_response(raw_oob, request, refs, {"items": {}}, packet=pkt)
        self.assertTrue(any("exceeds" in e for e in errors_oob))
        self.assertTrue(any("outside supplied packet excerpts" in e for e in errors_oob))

    def test_apply_staged_persists_provenance_and_respects_expert_verified_lock(self):
        import tempfile
        from scripts import source_to_content as stc

        with tempfile.TemporaryDirectory(prefix=".apply-staged-test-", dir=ROOT) as tmp:
            tmp_root = Path(tmp)
            for sub in ("content/microtopics", "content/deep-dive", "content/active-recall", "content/revision", "content/practice", "data", "content-staging"):
                (tmp_root / sub).mkdir(parents=True, exist_ok=True)
            micro_data = {
                "2-16-1": {"id": "2-16-1", "title": "ANOVA", "expert_explanation": "Old", "sources": ["powerwithin"], "provenance_status": "prohibited_source_flagged", "quarantined_sources": ["simply-psychology"]},
                "2-16-2": {"id": "2-16-2", "title": "Post-hoc", "expert_explanation": "Locked text", "sources": ["powerwithin"], "provenance_status": "legacy_unverified"},
            }
            (tmp_root / "content/microtopics/micro_topics.json").write_text(json.dumps(micro_data), encoding="utf-8")
            (tmp_root / "content/deep-dive/deep_dive.json").write_text(json.dumps({}), encoding="utf-8")
            (tmp_root / "content/active-recall/active_recall.json").write_text(json.dumps({}), encoding="utf-8")
            (tmp_root / "content/revision/revision_guidance.json").write_text(json.dumps({}), encoding="utf-8")
            (tmp_root / "content/practice/practice_mcqs.json").write_text(json.dumps({}), encoding="utf-8")
            (tmp_root / "data/verification-state.json").write_text(
                json.dumps({"schema_version": 1, "items": {"microtopics": {"2-16-2": "EXPERT VERIFIED"}}}),
                encoding="utf-8",
            )
            approved = {
                "schema_version": 2,
                "operation": "package_rewrite",
                "packages": [
                    self._sample_package(mid="2-16-1", sources=["aron-statistics-6e"], citations=[{"source_id": "aron-statistics-6e", "pages": "310-312", "scope": "core_explanation"}]),
                    self._sample_package(mid="2-16-2", sources=["garrett-statistics"], citations=[{"source_id": "garrett-statistics", "pages": "276-278", "scope": "core_explanation"}]),
                ],
            }
            (tmp_root / "content-staging/canonical-content-approved.json").write_text(json.dumps(approved), encoding="utf-8")

            with (
                patch.object(stc, "ROOT", tmp_root),
                patch.object(stc, "MICRO", tmp_root / "content/microtopics/micro_topics.json"),
                patch.object(stc, "REVISION", tmp_root / "content/revision/revision_guidance.json"),
                patch.object(stc, "STAGING", tmp_root / "content-staging"),
                patch.object(stc, "VERIFICATION", tmp_root / "data/verification-state.json"),
                patch.object(stc, "load_source_library", return_value=([], [], {"files": 0, "chunks": 0, "characters": 0, "cache_hits": 0, "cache_misses": 0})),
                patch("sys.argv", ["source_to_content.py", "--apply-staged"]),
            ):
                rc = stc.main()
            self.assertEqual(rc, 0)
            updated = json.loads((tmp_root / "content/microtopics/micro_topics.json").read_text(encoding="utf-8"))
            self.assertEqual(updated["2-16-1"]["sources"], ["aron-statistics-6e"])
            self.assertEqual(updated["2-16-1"]["citations"][0]["pages"], "310-312")
            self.assertEqual(updated["2-16-1"]["provenance_status"], "source_grounded")
            self.assertNotIn("quarantined_sources", updated["2-16-1"])
            # EXPERT VERIFIED lock preserved
            self.assertEqual(updated["2-16-2"]["expert_explanation"], "Locked text")
            self.assertEqual(updated["2-16-2"]["sources"], ["powerwithin"])
            self.assertNotIn("citations", updated["2-16-2"])

    def test_audit_script_reads_registry_and_reports_provenance_gaps(self):
        import importlib.util

        spec = importlib.util.spec_from_file_location("audit_microtopic_content", ROOT / "scripts/audit-microtopic-content.py")
        audit = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(audit)

        sample = {
            "2-16-1": {
                "id": "2-16-1",
                "title": "ANOVA",
                "expert_explanation": "A" * 120,
                "sources": ["aron-statistics-6e"],
                "citations": [{"source_id": "aron-statistics-6e", "pages": "310-312", "scope": "core_explanation"}],
                "provenance_status": "source_grounded",
                "key_points": ["F ratio"],
            },
            "2-2-2": {
                "id": "2-2-2",
                "title": "Variables",
                "expert_explanation": "B" * 120,
                "sources": ["powerwithin", "ciccarelli-white"],
                "quarantined_sources": ["simply-psychology"],
                "provenance_status": "prohibited_source_flagged",
                "key_points": ["IV/DV"],
            },
        }
        counts, _ = audit.audit_records(sample)
        self.assertEqual(counts["records"], 2)
        self.assertEqual(counts["registered_paper2_sources"], 40)
        self.assertEqual(counts["records_with_page_citations"], 1)
        self.assertEqual(counts["records_lacking_page_citations"], 1)
        self.assertEqual(counts["records_with_missing_inbox_sources"], 1)
        self.assertEqual(counts["prohibited_sources"], 1)
        self.assertEqual(counts["provenance_source_grounded"], 1)
        self.assertEqual(counts["provenance_prohibited_source_flagged"], 1)

    def test_uncovered_microtopic_ids_excludes_pyq_and_practice_covered(self):
        refs = {"9-1-1": {"unit": 9}, "9-1-2": {"unit": 9}, "9-1-3": {"unit": 9}}
        qstore = {"pyq": [{"id": "PYQ-9-1", "unit": 9, "topic": 1, "micro": 1}], "practice": []}
        practice_store = {"9-1-2": {"id": "9-1-2P", "microtopic_id": "9-1-2", "questions": [{"id": "9-1-2-MCQ-1"}]}}
        uncovered = packet.uncovered_microtopic_ids(refs, qstore, practice_store)
        self.assertEqual(uncovered, ["9-1-3"])

    def test_practice_mcq_generation_rejects_non_practice_fields(self):
        refs = {"9-1-3": {"id": "9-1-3", "unit": 9, "topic": 1, "micro": 3, "title": "Factors in development"}}
        raw = {
            "target_microtopics": ["9-1-3"],
            "practice_packages": [{
                "microtopic_id": "9-1-3",
                "core_explanation": "Should not be allowed here",
                "practice_mcqs": [{
                    "id": "9-1-3-MCQ-1",
                    "question": "Which interaction best explains human development?",
                    "options": ["Heredity only", "Environment only", "Heredity and environment interaction", "Maturation alone"],
                    "correct_answer": "Heredity and environment interaction",
                    "explanation": "Development arises from the continuous interaction between biological heredity and environmental influences."
                }]
            }]
        }
        _, errors = importer.validate_practice_mcq_response(raw, {"target_microtopics": ["9-1-3"], "target_unit_id": "9"}, refs, {"items": {}})
        self.assertTrue(any("unsupported keys" in e for e in errors))

    def test_practice_mcq_generation_accepts_valid_payload_and_respects_expert_lock(self):
        refs = {"9-1-3": {"id": "9-1-3", "unit": 9, "topic": 1, "micro": 3, "title": "Factors in development"}}
        valid_mcq = {
            "id": "9-1-3-MCQ-1",
            "question": "Which interaction best explains human development?",
            "options": ["Heredity only", "Environment only", "Heredity and environment interaction", "Maturation alone"],
            "correct_answer": "Heredity and environment interaction",
            "explanation": "Development arises from the continuous interaction between biological heredity and environmental influences."
        }
        raw = {"target_microtopics": ["9-1-3"], "practice_packages": [{"microtopic_id": "9-1-3", "practice_mcqs": [valid_mcq]}]}
        cleaned, errors = importer.validate_practice_mcq_response(raw, {"target_microtopics": ["9-1-3"], "target_unit_id": "9"}, refs, {"items": {}})
        self.assertFalse(errors)
        self.assertEqual(len(cleaned), 1)
        self.assertEqual(cleaned[0]["microtopic_id"], "9-1-3")

        with patch.object(importer, "published", return_value={"practice": {"practice_mcqs": []}}):
            _, locked_errors = importer.validate_practice_mcq_response(
                raw,
                {"target_microtopics": ["9-1-3"], "target_unit_id": "9"},
                refs,
                {"items": {"practice": {"9-1-3": "EXPERT VERIFIED"}}}
            )
        self.assertTrue(any("EXPERT VERIFIED" in e for e in locked_errors))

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

    def test_pyq_syllabus_mapping_packet_scopes_unmapped_by_session_and_batch_with_candidates(self):
        refs = packet.stc.canonical(packet.stc.load(packet.stc.SYLLABUS))
        qstore = {
            "pyq": [
                {"id": "June-2024-1", "session": "June 2024", "question_number": 1, "question": "Which research design examines phenomenology and ethnography?", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "Qualitative methods.", "unit": None, "topic": None, "micro": None},
                {"id": "June-2024-2", "session": "June 2024", "question_number": 2, "question": "ANOVA partitions variance between and within groups.", "options": ["A", "B", "C", "D"], "answer": 1, "explanation": "Analysis of variance.", "unit": None, "topic": None, "micro": None},
                {"id": "August-2024-1", "session": "August 2024", "question_number": 1, "question": "Classical conditioning involves conditioned stimulus.", "options": ["A", "B", "C", "D"], "answer": 2, "explanation": "Pavlovian learning.", "unit": None, "topic": None, "micro": None},
                {"id": "June-2023-1", "session": "June 2023", "question_number": 1, "question": "Already mapped question.", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "Mapped.", "unit": 1, "topic": 1, "micro": 1},
            ],
            "practice": [],
        }
        records, meta = packet.build_pyq_syllabus_mapping_records(
            qstore, refs, target_session="June 2024", batch_size=1, batch_index=0
        )
        self.assertEqual(meta["total_eligible"], 2)
        self.assertEqual(meta["total_batches"], 2)
        self.assertEqual(meta["returned"], 1)
        self.assertEqual(records[0]["id"], "June-2024-1")
        self.assertEqual(len(records[0]["candidate_refs"]), 8)
        self.assertTrue(all(c["id"] in refs for c in records[0]["candidate_refs"]))

        records_b1, meta_b1 = packet.build_pyq_syllabus_mapping_records(
            qstore, refs, target_session="June 2024", batch_size=1, batch_index=1
        )
        self.assertEqual(meta_b1["returned"], 1)
        self.assertEqual(records_b1[0]["id"], "June-2024-2")

    def test_pyq_syllabus_mapping_importer_accepts_valid_and_rejects_invalid_payloads(self):
        refs = importer.stc.canonical(importer.stc.load(importer.stc.SYLLABUS))
        qstore = {
            "pyq": [
                {"id": "June-2024-1", "session": "June 2024", "question": "Phenomenology question?", "options": ["A", "B", "C", "D"], "answer": 2, "explanation": "Explanation.", "unit": None, "topic": None, "micro": None},
                {"id": "June-2024-2", "session": "June 2024", "question": "ANOVA question?", "options": ["A", "B", "C", "D"], "answer": 1, "explanation": "Explanation.", "unit": None, "topic": None, "micro": None},
            ],
            "practice": [],
        }
        with patch.object(importer.stc, "load", return_value=qstore), patch.object(importer, "load_ledger_entries", return_value={}):
            # Valid mapping
            cleaned, errors = importer.validate_pyq_syllabus_mapping_response(
                {"pyq_mappings": [{"id": "June-2024-1", "microtopic_id": "2-16-1", "rationale": "Question directly tests ANOVA variance partitioning."}]},
                {"target_session": "June 2024"},
                refs,
                {"items": {}},
            )
            self.assertEqual(errors, [])
            self.assertEqual(len(cleaned), 1)
            self.assertEqual((cleaned[0]["unit"], cleaned[0]["topic"], cleaned[0]["micro"]), (2, 16, 1))

            # Non-canonical microtopic_id
            _, err_noncanon = importer.validate_pyq_syllabus_mapping_response(
                {"pyq_mappings": [{"id": "June-2024-1", "microtopic_id": "99-99-99", "rationale": "Invalid canonical key test."}]},
                {},
                refs,
                {"items": {}},
            )
            self.assertTrue(any("non-canonical microtopic_id" in e for e in err_noncanon), err_noncanon)

            # Unknown PYQ ID
            _, err_unknown = importer.validate_pyq_syllabus_mapping_response(
                {"pyq_mappings": [{"id": "Does-Not-Exist-999", "microtopic_id": "2-16-1", "rationale": "Unknown question ID test."}]},
                {},
                refs,
                {"items": {}},
            )
            self.assertTrue(any("unknown PYQ ID" in e for e in err_unknown), err_unknown)

            # Duplicate PYQ ID
            _, err_dup = importer.validate_pyq_syllabus_mapping_response(
                {"pyq_mappings": [
                    {"id": "June-2024-1", "microtopic_id": "2-16-1", "rationale": "First mapping entry for June-2024-1."},
                    {"id": "June-2024-1", "microtopic_id": "2-16-1", "rationale": "Duplicate mapping entry for June-2024-1."},
                ]},
                {},
                refs,
                {"items": {}},
            )
            self.assertTrue(any("duplicate PYQ mapping ID" in e for e in err_dup), err_dup)

            # Edits to protected PYQ fields
            _, err_protected = importer.validate_pyq_syllabus_mapping_response(
                {"pyq_mappings": [{
                    "id": "June-2024-1",
                    "microtopic_id": "2-16-1",
                    "rationale": "Attempting to alter protected fields.",
                    "question": "Rewritten question stem",
                    "answer": 0,
                }]},
                {},
                refs,
                {"items": {}},
            )
            self.assertTrue(any("protected PYQ fields" in e for e in err_protected), err_protected)

            # EXPERT VERIFIED lock respected
            _, err_locked = importer.validate_pyq_syllabus_mapping_response(
                {"pyq_mappings": [{"id": "June-2024-1", "microtopic_id": "2-16-1", "rationale": "Attempting to modify locked PYQ."}]},
                {},
                refs,
                {"items": {"questions": {"June-2024-1": "EXPERT VERIFIED"}}},
            )
            self.assertTrue(any("EXPERT VERIFIED" in e for e in err_locked), err_locked)

    def test_apply_staged_pyq_mappings_preserves_authentic_fields_and_optionally_records_overrides(self):
        import tempfile
        from scripts import source_to_content as stc

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            staging = tmp / "staging"
            staging.mkdir()
            approved = {
                "schema_version": 2,
                "operation": "pyq_syllabus_mapping",
                "record_overrides": True,
                "pyq_mappings": [
                    {"id": "June-2024-1", "microtopic_id": "2-16-1", "unit": 2, "topic": 16, "micro": 1, "rationale": "Tests one-way ANOVA F-ratio."}
                ],
            }
            (staging / "canonical-content-approved.json").write_text(json.dumps(approved), encoding="utf-8")
            original_pyq = {
                "id": "June-2024-1",
                "session": "June 2024",
                "question_number": 1,
                "question": "Authentic PYQ stem.",
                "options": ["Opt A", "Opt B", "Opt C", "Opt D"],
                "answer": 2,
                "type": "PYQ",
                "explanation": "Authentic explanation.",
                "unit": None,
                "topic": None,
                "micro": None,
                "provenance": {"source": "telegram-quiz/data/question_bank.xlsx"},
            }
            q_path = tmp / "questions.json"
            q_path.write_text(json.dumps({"schema_version": 1, "pyq": [original_pyq], "practice": []}), encoding="utf-8")
            mapping_path = tmp / "mcq_mapping.json"
            mapping_path.write_text(json.dumps({"schema_version": 2, "topic_map": {}, "question_overrides": {}}), encoding="utf-8")
            ver_path = tmp / "verification-state.json"
            ver_path.write_text(json.dumps({"schema_version": 3, "items": {}, "updated_at": ""}), encoding="utf-8")
            empty_json = tmp / "empty.json"
            empty_json.write_text("{}", encoding="utf-8")
            (tmp / "content/deep-dive").mkdir(parents=True)
            (tmp / "content/deep-dive/deep_dive.json").write_text("{}", encoding="utf-8")
            (tmp / "content/active-recall").mkdir(parents=True)
            (tmp / "content/active-recall/active_recall.json").write_text("{}", encoding="utf-8")
            (tmp / "content/practice").mkdir(parents=True)
            (tmp / "content/practice/practice_mcqs.json").write_text("{}", encoding="utf-8")

            with patch.object(stc, "STAGING", staging), \
                 patch.object(stc, "QUESTIONS", q_path), \
                 patch.object(stc, "MCQ_MAPPING", mapping_path), \
                 patch.object(stc, "VERIFICATION", ver_path), \
                 patch.object(stc, "MICRO", empty_json), \
                 patch.object(stc, "REVISION", empty_json), \
                 patch.object(stc, "ROOT", tmp), \
                 patch("sys.argv", ["source_to_content.py", "--apply-staged"]):
                self.assertEqual(stc.main(), 0)

            q_after = json.loads(q_path.read_text(encoding="utf-8"))["pyq"][0]
            self.assertEqual((q_after["unit"], q_after["topic"], q_after["micro"]), (2, 16, 1))
            for protected in ("question", "options", "answer", "session", "question_number", "explanation", "provenance", "type"):
                self.assertEqual(q_after[protected], original_pyq[protected])
            mapping_after = json.loads(mapping_path.read_text(encoding="utf-8"))
            self.assertEqual(mapping_after["question_overrides"]["June-2024-1"]["target"], "2-16-1")


if __name__ == "__main__":
    unittest.main()
