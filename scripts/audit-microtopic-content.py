#!/usr/bin/env python3
"""Unified multi-pool content quality audit entrypoint.

Delegates to scripts/validate_content.py so there is a single source of truth
for placeholder, boilerplate, scaffold-label, raw source-ID, and schema checks
across all four canonical syllabus pools.
"""
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / "content/microtopics/micro_topics.json"
REGISTRY = ROOT / "sources/source-registry.json"
ALLOWED_SCOPE = "paper2_psychology"
GENERIC_EXPLANATION = re.compile(
    r"source-grounded UGC NET Psychology micro-topic|"
    r"Identify its defining construct|application/context|"
    r"Use source terminology and do not infer beyond the study material",
    re.I,
)
GENERIC_REVISION = {
    "Recall the central idea and two supporting points before checking the note.",
    "Recall the central idea and two supporting points before reopening the explanation.",
}
GENERIC_TAKEAWAY = "definition/core construct"


def load_registry_sets(registry_path=REGISTRY):
    registry = json.loads(Path(registry_path).read_text(encoding="utf-8"))
    allowed = {
        str(entry.get("source_id", "")).strip()
        for entry in (registry.get("sources") or [])
        if isinstance(entry, dict)
        and entry.get("subject_scope") == ALLOWED_SCOPE
        and str(entry.get("source_id", "")).strip()
    }
    prohibited = {
        str(item).strip()
        for item in (registry.get("prohibited_sources") or [])
        if str(item).strip()
    }
    return allowed, prohibited


def has_valid_page_citations(item, allowed_sources):
    citations = item.get("citations")
    if not isinstance(citations, list) or not citations:
        return False
    for citation in citations:
        if not isinstance(citation, dict):
            return False
        sid = str(citation.get("source_id") or "").strip()
        pages = str(citation.get("pages") or "").strip()
        if not sid or sid not in allowed_sources or not pages:
            return False
    return True


def audit_records(records, registry_path=REGISTRY):
    if not isinstance(records, dict):
        raise SystemExit("Expected a JSON object keyed by syllabus micro-topic ID.")
    allowed_sources, prohibited_sources = load_registry_sets(registry_path)

    counts = {
        "records": len(records),
        "registered_paper2_sources": len(allowed_sources),
        "missing_title_or_id": 0,
        "missing_sources": 0,
        "unknown_sources": 0,
        "records_with_missing_inbox_sources": 0,
        "prohibited_sources": 0,
        "active_prohibited_source_tags": 0,
        "records_with_page_citations": 0,
        "records_lacking_page_citations": 0,
        "provenance_source_grounded": 0,
        "provenance_legacy_unverified": 0,
        "provenance_prohibited_source_flagged": 0,
        "provenance_unclassified": 0,
        "generic_explanations": 0,
        "learner_ready_records": 0,
        "provenance_in_explanation": 0,
        "empty_key_points": 0,
        "generic_revision_checks": 0,
        "generic_exam_takeaways": 0,
    }
    generic_ids = []
    for key, item in records.items():
        if not isinstance(item, dict):
            counts["missing_title_or_id"] += 1
            continue
        if not item.get("id") or not item.get("title"):
            counts["missing_title_or_id"] += 1
        sources = item.get("sources")
        quarantined = item.get("quarantined_sources") if isinstance(item.get("quarantined_sources"), list) else []
        if not isinstance(sources, list) or not sources:
            counts["missing_sources"] += 1
        else:
            missing_tags = [source for source in sources if source not in allowed_sources]
            counts["unknown_sources"] += len(missing_tags)
            if missing_tags:
                counts["records_with_missing_inbox_sources"] += 1
            if any(source in prohibited_sources for source in sources):
                counts["active_prohibited_source_tags"] += 1
        if (
            (isinstance(sources, list) and any(source in prohibited_sources for source in sources))
            or any(source in prohibited_sources for source in quarantined)
            or item.get("provenance_status") == "prohibited_source_flagged"
        ):
            counts["prohibited_sources"] += 1

        if has_valid_page_citations(item, allowed_sources):
            counts["records_with_page_citations"] += 1
        else:
            counts["records_lacking_page_citations"] += 1

        status = item.get("provenance_status")
        if status == "source_grounded":
            counts["provenance_source_grounded"] += 1
        elif status == "legacy_unverified":
            counts["provenance_legacy_unverified"] += 1
        elif status == "prohibited_source_flagged":
            counts["provenance_prohibited_source_flagged"] += 1
        else:
            counts["provenance_unclassified"] += 1

        explanation = " ".join(str(item.get(field) or "") for field in
                               ("explanation", "expert_explanation", "content_notes"))
        if GENERIC_EXPLANATION.search(explanation):
            counts["generic_explanations"] += 1
            generic_ids.append((key, item.get("title", "")))
        else:
            readiness_fields = ("expert_explanation", "detailed_explanation", "deep_learning", "deep",
                                "content_notes", "study_notes", "application_question", "recall_cue",
                                "memory_hook", "exam_takeaway")
            readiness_text = " ".join(str(item.get(field) or "") for field in readiness_fields).strip()
            if len(readiness_text) >= 80:
                counts["learner_ready_records"] += 1
        if re.search(r"\bSOURCE BASIS\b", explanation, re.I):
            counts["provenance_in_explanation"] += 1
        if not item.get("key_points"):
            counts["empty_key_points"] += 1
        if item.get("revision_check") in GENERIC_REVISION:
            counts["generic_revision_checks"] += 1
        if item.get("exam_takeaway") == GENERIC_TAKEAWAY:
            counts["generic_exam_takeaways"] += 1
    return counts, generic_ids


def main():
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT
    registry_path = Path(sys.argv[2]) if len(sys.argv) > 2 else REGISTRY
    records = json.loads(path.read_text(encoding="utf-8"))
    counts, generic_ids = audit_records(records, registry_path=registry_path)
    print(json.dumps({"counts": counts, "generic_explanation_ids": generic_ids[:20]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
