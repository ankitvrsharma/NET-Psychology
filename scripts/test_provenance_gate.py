#!/usr/bin/env python3
"""Regression tests for the ratcheted provenance gate, quarantine scrub, wave packet builder, and package applicator."""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts import prepare_chatgpt_packet as packet
from scripts import source_to_content as stc
from scripts import validate_content as vc


class ProvenanceGateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.micro = vc.load(ROOT / "content/microtopics/micro_topics.json")
        cls.quick = vc.load(ROOT / "content/quick-learn/quick_cards.json")
        cls.registry = vc.load(ROOT / "sources/source-registry.json")
        cls.baseline = vc.load(ROOT / "data/content-quality-baseline.json")
        cls.verification = vc.load(ROOT / "data/verification-state.json")
        cls.syllabus = vc.load(ROOT / "data/syllabus-index.json")
        cls.refs = stc.canonical(cls.syllabus)

    def test_repository_passes_provenance_gate_and_wave1_scrub(self):
        errors, metrics = vc.check_provenance_gate(
            root=ROOT,
            micro=self.micro,
            quick=self.quick,
            registry=self.registry,
            baseline=self.baseline,
        )
        self.assertEqual(errors, [])
        self.assertEqual(metrics["prohibited_source_flagged"], 0)
        self.assertEqual(metrics["prohibited_source_strings"], 0)
        self.assertEqual(metrics["quarantined_sources_records"], 0)
        self.assertGreaterEqual(metrics["source_grounded"], 22)
        self.assertGreaterEqual(metrics["records_with_page_citations"], 22)

        # Verify all 22 Wave-1 remediated micro-topics are recorded in verification-state.json
        wave1_ids = [
            "2-2-2", "2-2-5", "2-5-5", "2-11-1",
            "3-3-2", "3-3-3", "3-4-5",
            "5-10-1", "5-10-2", "5-10-3", "5-12-1", "5-12-2", "5-14-2",
            "5-17-1", "5-17-3", "5-18-3", "5-19-2",
            "7-2-3", "7-2-4",
            "8-4-3", "8-4-7",
            "9-4-2",
        ]
        ver_micro = self.verification.get("items", {}).get("microtopics", {})
        ver_quick = self.verification.get("items", {}).get("quickCards", {})
        for mid in wave1_ids:
            self.assertEqual(self.micro[mid].get("provenance_status"), "source_grounded", mid)
            self.assertTrue(self.micro[mid].get("citations"), mid)
            self.assertIn(mid, ver_micro)
            self.assertIn(f"{mid}|SOURCE DETAIL", ver_quick)
        self.assertTrue(self.verification.get("updated_at"))

    def test_rejects_prohibited_source_prose_in_microtopics_and_quick_cards(self):
        micro = copy.deepcopy(self.micro)
        micro["2-2-2"]["source_notes"] = "Simply Psychology defines variables in experiments."
        errors, _ = vc.check_provenance_gate(
            root=ROOT, micro=micro, quick=self.quick, registry=self.registry, baseline=self.baseline
        )
        self.assertTrue(any("provenance_prohibited_string" in e and "2-2-2" in e for e in errors), errors)

        quick = copy.deepcopy(self.quick)
        quick["2-2-2|SOURCE DETAIL"]["explanation"] = "Adapted from Simply Psychology."
        errors_q, _ = vc.check_provenance_gate(
            root=ROOT, micro=self.micro, quick=quick, registry=self.registry, baseline=self.baseline
        )
        self.assertTrue(any("provenance_prohibited_string" in e and "2-2-2|SOURCE DETAIL" in e for e in errors_q), errors_q)

    def test_rejects_flagged_status_unregistered_grounded_source_and_baseline_regression(self):
        micro = copy.deepcopy(self.micro)
        micro["2-2-2"]["provenance_status"] = "prohibited_source_flagged"
        micro["2-2-2"]["quarantined_sources"] = ["simply-psychology"]
        errors, _ = vc.check_provenance_gate(
            root=ROOT, micro=micro, quick=self.quick, registry=self.registry, baseline=self.baseline
        )
        self.assertTrue(any("provenance_prohibited_flagged" in e for e in errors), errors)
        self.assertTrue(any("provenance_quarantined_sources" in e for e in errors), errors)

        micro_unreg = copy.deepcopy(self.micro)
        micro_unreg["2-2-2"]["sources"] = ["kaplan-ap"]
        errors_u, _ = vc.check_provenance_gate(
            root=ROOT, micro=micro_unreg, quick=self.quick, registry=self.registry, baseline=self.baseline
        )
        self.assertTrue(any("provenance_unregistered_source_in_grounded" in e for e in errors_u), errors_u)
        self.assertTrue(any("records_with_unregistered_sources" in e for e in errors_u), errors_u)

    def test_rejects_out_of_range_page_citation(self):
        micro = copy.deepcopy(self.micro)
        micro["2-2-2"]["citations"] = [
            {"source_id": "kothari-research-methodology", "pages": "9999", "scope": "core_explanation"}
        ]
        errors, _ = vc.check_provenance_gate(
            root=ROOT, micro=micro, quick=self.quick, registry=self.registry, baseline=self.baseline
        )
        self.assertTrue(any("provenance_citation_out_of_range" in e for e in errors), errors)

    def test_audit_script_runs_cleanly_without_import_errors(self):
        proc = subprocess.run(
            [sys.executable, str(ROOT / "scripts/audit-microtopic-content.py")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        payload = json.loads(proc.stdout)
        self.assertEqual(payload["counts"]["prohibited_sources"], 0)
        self.assertEqual(payload["counts"]["provenance_prohibited_source_flagged"], 0)
        self.assertGreaterEqual(payload["counts"]["provenance_source_grounded"], 22)

    def test_packet_quarantine_remediation_and_unit_wave_modes(self):
        fake_micro = {
            "2-2-2": {"provenance_status": "source_grounded", "citations": [{"source_id": "kothari-research-methodology", "pages": "50", "scope": "core_explanation"}]},
            "2-2-3": {"provenance_status": "legacy_unverified"},
            "2-2-4": {"provenance_status": "prohibited_source_flagged", "quarantined_sources": ["simply-psychology"]},
        }
        q_targets = packet.select_quarantine_and_wave_targets(
            self.refs, fake_micro, mode="quarantine_remediation", unit_id="2", limit=10
        )
        self.assertEqual(q_targets, ["2-2-4"])

        w_targets = packet.select_quarantine_and_wave_targets(
            self.refs, fake_micro, mode="unit_wave", unit_id="2", limit=10
        )
        self.assertEqual(w_targets[0], "2-2-4")
        self.assertIn("2-2-3", w_targets)
        self.assertNotIn("2-2-2", w_targets)

    def test_select_evidence_boosts_unit_tagged_textbooks(self):
        chunks = [
            ("sources/inbox/other.pdf", 0, "[PAGE 10]\nReliability measures score consistency.", "other-unit-book", 10, 10),
            ("sources/inbox/unit3.pdf", 0, "[PAGE 154]\nReliability measures score consistency.", "miller-lovler-psychological-testing", 154, 154),
        ]
        ref = {"id": "3-3-2", "unit": 3, "title": "Reliability", "topic_title": "Psychometrics", "unit_title": "Psychological Testing"}
        unit_tags = {"other-unit-book": {1}, "miller-lovler-psychological-testing": {3}}
        selected = packet.select_evidence(ref, chunks, unit_tags_by_source=unit_tags)
        self.assertEqual(selected[0]["source_id"], "miller-lovler-psychological-testing")
        self.assertTrue(selected[0]["unit_tag_matched"])

    def test_source_to_content_clears_unregistered_sources_regenerates_card_and_updates_verification(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            for rel in (
                "content/microtopics/micro_topics.json",
                "content/deep-dive/deep_dive.json",
                "content/active-recall/active_recall.json",
                "content/revision/revision_guidance.json",
                "content/practice/practice_mcqs.json",
                "content/quick-learn/quick_cards.json",
                "data/verification-state.json",
                "sources/source-registry.json",
            ):
                dst = tmp / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_text((ROOT / rel).read_text(encoding="utf-8"), encoding="utf-8")

            # Seed an ungrounded micro-topic with unregistered source + quarantined_sources
            micro = json.loads((tmp / "content/microtopics/micro_topics.json").read_text(encoding="utf-8"))
            micro["2-2-2"]["sources"] = ["kaplan-ap", "kothari-research-methodology"]
            micro["2-2-2"]["provenance_status"] = "prohibited_source_flagged"
            micro["2-2-2"]["quarantined_sources"] = ["simply-psychology"]
            (tmp / "content/microtopics/micro_topics.json").write_text(json.dumps(micro), encoding="utf-8")

            staged_dir = tmp / "content-staging"
            staged_dir.mkdir(parents=True, exist_ok=True)
            (staged_dir / "canonical-content-approved.json").write_text(
                json.dumps({
                    "operation": "quarantine_remediation",
                    "packages": [{
                        "microtopic_id": "2-2-2",
                        "core_explanation": "Variables are measurable characteristics that vary across observations, classified into independent, dependent, and extraneous variables.",
                        "detailed_explanation": "C. R. Kothari explains how independent variables are manipulated, dependent variables are measured, and extraneous variables are controlled.",
                        "recall_prompts": [{"type": "FREE RECALL", "prompt": "Define independent and dependent variables.", "answer": "Independent is manipulated; dependent is measured."}],
                        "cross_references": [],
                        "revision_guidance": {
                            "recall_before_review": "Variables -> independent, dependent, extraneous",
                            "self_check": "Distinguish extraneous from confounding variables.",
                            "weak_point_prompt": "Check variable types before reviewing.",
                            "rating_instruction": "Again/Hard/Good/Easy",
                        },
                        "practice_mcqs": [{
                            "id": "2-2-2-Q1",
                            "question": "Which variable is manipulated by the researcher?",
                            "options": ["Independent variable", "Dependent variable", "Confounding variable", "Criterion variable"],
                            "correct_answer": "Independent variable",
                            "explanation": "The independent variable is systematically manipulated to observe its effect on the dependent variable.",
                        }],
                        "sources": ["kaplan-ap", "kothari-research-methodology"],
                        "citations": [{"source_id": "kothari-research-methodology", "pages": "50-52", "scope": "core_explanation"}],
                    }],
                }),
                encoding="utf-8",
            )

            with (
                patch.object(stc, "ROOT", tmp),
                patch.object(stc, "MICRO", tmp / "content/microtopics/micro_topics.json"),
                patch.object(stc, "REVISION", tmp / "content/revision/revision_guidance.json"),
                patch.object(stc, "QUICK", tmp / "content/quick-learn/quick_cards.json"),
                patch.object(stc, "STAGING", staged_dir),
                patch.object(stc, "VERIFICATION", tmp / "data/verification-state.json"),
                patch.object(stc, "REGISTRY", tmp / "sources/source-registry.json"),
                patch.object(stc, "load_source_library", return_value=([], [], {"files": 0})),
                patch.object(sys, "argv", ["source_to_content.py", "--apply-staged"]),
            ):
                rc = stc.main()
            self.assertEqual(rc, 0)

            updated_micro = json.loads((tmp / "content/microtopics/micro_topics.json").read_text(encoding="utf-8"))["2-2-2"]
            self.assertEqual(updated_micro["sources"], ["kothari-research-methodology"])
            self.assertEqual(updated_micro["provenance_status"], "source_grounded")
            self.assertNotIn("quarantined_sources", updated_micro)

            updated_sd = json.loads((tmp / "content/quick-learn/quick_cards.json").read_text(encoding="utf-8"))["2-2-2|SOURCE DETAIL"]
            self.assertIn("Kothari", updated_sd["explanation"])
            self.assertIn("50-52", updated_sd["explanation"])

            updated_ver = json.loads((tmp / "data/verification-state.json").read_text(encoding="utf-8"))
            self.assertEqual(updated_ver["items"]["microtopics"]["2-2-2"], "AI REVIEWED")
            self.assertEqual(updated_ver["items"]["quickCards"]["2-2-2|SOURCE DETAIL"], "AI REVIEWED")
            self.assertTrue(updated_ver["updated_at"])


if __name__ == "__main__":
    unittest.main()
