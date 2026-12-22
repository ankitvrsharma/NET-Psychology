#!/usr/bin/env python3
"""Unit tests for multi-pool quality gates, schema normalization, and Supabase quarantine."""
from pathlib import Path
import json
import shutil
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import normalize_content_pools as ncp
import supabase_sync
import validate_content as vc


class ContentQualityGateTests(unittest.TestCase):
    def _copy_repo_subset(self, tmp: Path):
        for rel in (
            "data/syllabus-index.json",
            "data/content-quality-baseline.json",
            "data/verification-state.json",
            "content/microtopics/micro_topics.json",
            "content/deep-dive/deep_dive.json",
            "content/active-recall/active_recall.json",
            "content/revision/revision_guidance.json",
            "content/practice/practice_mcqs.json",
            "content/quick-learn/quick_cards.json",
            "content/questions/questions.json",
        ):
            dst = tmp / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / rel, dst)

    def test_current_repository_passes_unified_validator(self):
        ok, errors, metrics = vc.validate_repository(ROOT, quiet=True)
        self.assertTrue(ok, f"Expected repository to pass, got errors: {errors}")
        self.assertEqual(metrics["revisionGuidance"]["legacy_schema_records"], 0)
        self.assertEqual(metrics["revisionGuidance"]["missing_canonical_fields"], 0)
        self.assertEqual(metrics["microtopics"]["scaffold_labels"], 0)
        self.assertEqual(metrics["deepDive"]["raw_source_id_footers"], 0)

    def test_ratchet_fails_on_new_deep_dive_placeholder(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            self._copy_repo_subset(tmp)
            p = tmp / "content/deep-dive/deep_dive.json"
            data = json.loads(p.read_text(encoding="utf-8"))
            data["2-2-6"]["detailed_explanation"] = (
                "Types of variables is a source-grounded UGC NET Psychology micro-topic. "
                "Identify its defining construct."
            )
            p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            ok, errors, _ = vc.validate_repository(tmp, quiet=True)
            self.assertFalse(ok)
            self.assertTrue(any("deepDive.placeholder_records" in e for e in errors), errors)

    def test_ratchet_fails_on_new_boilerplate_recall_answer(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            self._copy_repo_subset(tmp)
            p = tmp / "content/active-recall/active_recall.json"
            data = json.loads(p.read_text(encoding="utf-8"))
            data["2-2-6"]["prompts"][0]["answer"] = "definition/core construct"
            p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            ok, errors, _ = vc.validate_repository(tmp, quiet=True)
            self.assertFalse(ok)
            self.assertTrue(any("activeRecall.boilerplate_prompts" in e for e in errors), errors)

    def test_validator_fails_on_legacy_revision_key(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            self._copy_repo_subset(tmp)
            p = tmp / "content/revision/revision_guidance.json"
            data = json.loads(p.read_text(encoding="utf-8"))
            data["2-2-6"]["recall_first"] = "Legacy key"
            p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            ok, errors, _ = vc.validate_repository(tmp, quiet=True)
            self.assertFalse(ok)
            self.assertTrue(any("revisionGuidance.legacy_schema_records" in e for e in errors), errors)

    def test_validator_fails_on_scaffold_label_or_raw_source_footer(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            self._copy_repo_subset(tmp)
            p = tmp / "content/microtopics/micro_topics.json"
            data = json.loads(p.read_text(encoding="utf-8"))
            data["2-2-6"]["expert_explanation"] += "\n\nSOURCE BASIS\npowerwithin • ciccarelli-white"
            p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            ok, errors, _ = vc.validate_repository(tmp, quiet=True)
            self.assertFalse(ok)
            self.assertTrue(any("microtopics.scaffold_labels" in e for e in errors), errors)
            self.assertTrue(any("microtopics.raw_source_id_footers" in e for e in errors), errors)

    def test_supabase_sync_quarantines_placeholder_rows_and_publishes_verified_rows(self):
        deep = json.loads((ROOT / "content/deep-dive/deep_dive.json").read_text(encoding="utf-8"))
        recall = json.loads((ROOT / "content/active-recall/active_recall.json").read_text(encoding="utf-8"))
        rev = json.loads((ROOT / "content/revision/revision_guidance.json").read_text(encoding="utf-8"))

        self.assertFalse(supabase_sync.row("deepDive", deep["2-2-7"])["published"])
        self.assertTrue(supabase_sync.row("deepDive", deep["2-2-6"])["published"])

        self.assertFalse(supabase_sync.row("activeRecall", recall["2-2-7"])["published"])
        self.assertTrue(supabase_sync.row("activeRecall", recall["2-2-6"])["published"])

        self.assertFalse(supabase_sync.row("revisionGuidance", rev["2-2-7"])["published"])
        self.assertTrue(supabase_sync.row("revisionGuidance", rev["2-2-6"])["published"])

    def test_normalizer_preserves_expert_verified_components(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            self._copy_repo_subset(tmp)
            vpath = tmp / "data/verification-state.json"
            vstate = json.loads(vpath.read_text(encoding="utf-8"))
            vstate["items"]["revision"]["2-2-6"] = "EXPERT VERIFIED"
            vpath.write_text(json.dumps(vstate, indent=2), encoding="utf-8")

            rpath = tmp / "content/revision/revision_guidance.json"
            rev = json.loads(rpath.read_text(encoding="utf-8"))
            rev["2-2-6"]["recall_first"] = "Should not be touched because EXPERT VERIFIED"
            rpath.write_text(json.dumps(rev, ensure_ascii=False, indent=2), encoding="utf-8")

            stats = ncp.normalize_pools(tmp, write=True)
            self.assertGreaterEqual(stats["skipped_expert_verified"], 1)
            after = json.loads(rpath.read_text(encoding="utf-8"))
            self.assertIn("recall_first", after["2-2-6"])


if __name__ == "__main__":
    unittest.main()
