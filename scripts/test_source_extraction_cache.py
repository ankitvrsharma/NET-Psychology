"""Regression tests for persistent source extraction caching."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import source_to_content


class SourceExtractionCacheTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix=".source-cache-test-", dir=source_to_content.ROOT)
        self.root = Path(self.temp.name)
        self.inbox = self.root / "inbox"
        self.cache = self.root / "cache"
        self.inbox.mkdir()
        self.source = self.inbox / "notes.txt"
        self.source.write_text("first source version", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_reuses_extraction_until_source_bytes_change(self):
        with patch.object(source_to_content, "extract", side_effect=["extracted first", "extracted second"]) as extract:
            first_chunks, first_meta, first_stats = source_to_content.load_source_library(self.inbox, self.cache)
            second_chunks, second_meta, second_stats = source_to_content.load_source_library(self.inbox, self.cache)

            self.assertEqual(first_chunks[0][2], "extracted first")
            self.assertEqual(first_meta[0]["extraction_cache"], "miss")
            self.assertEqual(second_chunks[0][2], "extracted first")
            self.assertEqual(second_meta[0]["extraction_cache"], "hit")
            self.assertEqual(first_stats["cache_misses"], 1)
            self.assertEqual(second_stats["cache_hits"], 1)
            self.assertEqual(extract.call_count, 1)

            self.source.write_text("changed source version", encoding="utf-8")
            third_chunks, third_meta, third_stats = source_to_content.load_source_library(self.inbox, self.cache)
            self.assertEqual(third_chunks[0][2], "extracted second")
            self.assertEqual(third_meta[0]["extraction_cache"], "miss")
            self.assertEqual(third_stats["cache_misses"], 1)
            self.assertEqual(extract.call_count, 2)

    def test_deleted_source_cache_is_removed(self):
        with patch.object(source_to_content, "extract", return_value="cached text"):
            source_to_content.load_source_library(self.inbox, self.cache)
        self.assertTrue(list(self.cache.glob("*.json")))

        self.source.unlink()
        chunks, metadata, stats = source_to_content.load_source_library(self.inbox, self.cache)
        self.assertEqual(chunks, [])
        self.assertEqual(metadata, [])
        self.assertEqual(stats["files"], 0)
        self.assertEqual(list(self.cache.glob("*.json")), [])

    def test_registry_filtering_excludes_out_of_scope_and_attaches_page_metadata(self):
        paper2 = self.inbox / "garrett_stats.txt"
        paper1 = self.inbox / "NTA_UGC_NET_Paper_1_Topic_wise_52_Solved_Papers_2020_to_Disha_Experts.txt"
        paper2.write_text("[PAGE 1]\nIntroduction to statistics.\n\n[PAGE 2]\nAnalysis of variance.", encoding="utf-8")
        paper1.write_text("[PAGE 1]\nGeneral Paper 1 teaching aptitude.", encoding="utf-8")
        registry_path = self.root / "source-registry.json"
        rel_p2 = str(paper2.relative_to(source_to_content.ROOT)).replace("\\", "/")
        rel_p1 = str(paper1.relative_to(source_to_content.ROOT)).replace("\\", "/")
        registry_data = {
            "schema_version": 1,
            "prohibited_sources": ["simply-psychology"],
            "sources": [
                {
                    "source_id": "garrett-statistics",
                    "path": rel_p2,
                    "sha256": source_to_content.sha(paper2),
                    "subject_scope": "paper2_psychology",
                    "pages": 2,
                    "unit_tags": [2],
                },
                {
                    "source_id": "nta-ugc-net-paper-1-disha",
                    "path": rel_p1,
                    "sha256": source_to_content.sha(paper1),
                    "subject_scope": "out_of_scope",
                    "pages": 1,
                },
            ],
        }
        registry_path.write_text(source_to_content.json.dumps(registry_data), encoding="utf-8")

        chunks, metadata, stats = source_to_content.load_source_library(
            self.inbox, self.cache, registry_path=registry_path
        )
        self.assertEqual(stats["files"], 1)
        self.assertEqual(len(metadata), 1)
        self.assertEqual(metadata[0]["source_id"], "garrett-statistics")
        self.assertEqual(metadata[0]["pages"], 2)
        self.assertEqual(len(chunks), 1)
        rel, idx, text, sid, p_start, p_end = chunks[0]
        self.assertEqual(rel, rel_p2)
        self.assertEqual(idx, 0)
        self.assertEqual(sid, "garrett-statistics")
        self.assertEqual(p_start, 1)
        self.assertEqual(p_end, 2)

    def test_source_intake_rejects_out_of_scope_unregistered_and_hash_mismatch(self):
        from scripts import source_intake

        inbox = self.root / "intake_inbox"
        inbox.mkdir()
        p2 = inbox / "garrett.txt"
        p1 = inbox / "NTA_UGC_NET_Paper_1_Topic_wise_52_Solved_Papers_2020_to_Disha_Experts.pdf"
        p2.write_text("Approved Paper 2 content", encoding="utf-8")
        p1.write_text("Out of scope Paper 1 content", encoding="utf-8")

        registry_path = self.root / "intake-registry.json"
        rel_p2 = str(p2.relative_to(self.root)).replace("\\", "/")
        rel_p1 = str(p1.relative_to(self.root)).replace("\\", "/")
        registry_data = {
            "schema_version": 1,
            "sources": [
                {
                    "source_id": "garrett-statistics",
                    "path": rel_p2,
                    "sha256": source_intake.sha256(p2),
                    "subject_scope": "paper2_psychology",
                },
                {
                    "source_id": "nta-ugc-net-paper-1-disha",
                    "path": rel_p1,
                    "sha256": source_intake.sha256(p1),
                    "subject_scope": "out_of_scope",
                },
            ],
        }
        registry_path.write_text(source_to_content.json.dumps(registry_data), encoding="utf-8")

        # Fails while Paper 1 PDF is present in inbox
        res, code = source_intake.validate_inbox(inbox=inbox, registry_path=registry_path, root=self.root)
        self.assertEqual(code, 1)
        self.assertEqual(len(res["out_of_scope"]), 1)

        # Passes once Paper 1 PDF is removed
        p1.unlink()
        res_ok, code_ok = source_intake.validate_inbox(inbox=inbox, registry_path=registry_path, root=self.root)
        self.assertEqual(code_ok, 0)
        self.assertTrue(res_ok["ok"])

        # Fails on unregistered file
        extra = inbox / "unregistered.txt"
        extra.write_text("Unknown book", encoding="utf-8")
        res_unreg, code_unreg = source_intake.validate_inbox(inbox=inbox, registry_path=registry_path, root=self.root)
        self.assertEqual(code_unreg, 1)
        self.assertEqual(len(res_unreg["unregistered"]), 1)
        extra.unlink()

        # Fails on SHA-256 mismatch
        p2.write_text("Modified bytes", encoding="utf-8")
        res_hash, code_hash = source_intake.validate_inbox(inbox=inbox, registry_path=registry_path, root=self.root)
        self.assertEqual(code_hash, 1)
        self.assertEqual(len(res_hash["hash_mismatches"]), 1)


if __name__ == "__main__":
    unittest.main()
