#!/usr/bin/env python3
"""Deterministic remediation for content/questions/questions.json.

Cleans PDF scrape headers/CTAs, leaked comprehension passages, and OCR hyphen-split
words; backfills shared comprehension passages from telegram-quiz/data/question_bank.xlsx;
applies checked-in overrides/quarantine flags from data/pyq_overrides.json; and tags
generic template explanations with explanation_status="boilerplate".
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
QUESTIONS_PATH = ROOT / "content/questions/questions.json"
OVERRIDES_PATH = ROOT / "data/pyq_overrides.json"
WORKBOOK_PATH = ROOT / "telegram-quiz/data/question_bank.xlsx"

# --- Shared patterns (imported by scripts/validate_content.py & import_chatgpt_response.py) ---

PDF_HEADER_RE = re.compile(
    r"(?:\b\d{3,4}\s+)?UGC\s+NET(?:\s+JRF)?\s+[A-Za-z]+\s+\d{4}\s+Paper\s*(?:II|2)(?:\s+\d{3,4}\b)?",
    re.IGNORECASE,
)
CTA_RE = re.compile(r"Tap\s+to\s+check\s+answer\s+key", re.IGNORECASE)

# Leaked passage instructions appended onto a preceding question's option or stem.
LEAKED_PASSAGE_PATTERNS = [
    r"(?:\s+\d+\.\s*)?Instructions?\s*(?:\(\s*)?(?:for\s+)?(?:Q\.?\s*Nos?\.?|Questions?(?:\s+Nos?\.?)?)\s*\d+\s*(?:to|[-–—])\s*\d+\s*\)?[\s.:;]*[\s\S]*$",
    r"(?:\s+\d+\.\s*)?Comprehension\s*:\s*[\s\S]*$",
    r"(?:\s+\d+\.\s*)?Question\s+Nos?\.?\s*\d+\s*(?:to|[-–—])\s*\d+\s*:[\s\S]*$",
    r"(?:\s+\d+\.\s*)?Questions?\s+\d+\s*(?:to|[-–—])\s*\d+\s*:[\s\S]*$",
    r"(?:\s+\d+\.\s*)?Read\s+the\s+(?:following|given)\s+(?:paragraph|passage|information)\b[\s\S]*$",
]
LEAKED_PASSAGE_RE = re.compile("|".join(LEAKED_PASSAGE_PATTERNS), re.IGNORECASE)

OCR_HYPHEN_SPLIT_RE = re.compile(r"[a-zA-Z]+-\s+[a-z][a-zA-Z]*")

BOILERPLATE_TEMPLATES = (
    r"Evaluate each statement independently against the relevant psychological principle, then select the combination containing only the supported statements\.",
    r"Check each List-I item against its specific person, concept, function, or description\. The keyed code is correct only when all four pairings fit; a single incorrect pairing changes the option\.",
    r"Evaluate Assertion \(A\) and Reason \(R\) separately, then check whether R actually explains A\. The keyed option represents the required truth/explanation relationship\.",
    r"The keyed option preserves that order\.",
    r"The stem describes the concept or relationship represented by .+; the alternatives refer to different concepts or conditions\.",
    r"The item tests a factual association: the relevant person, work, date, contribution, or term is ",
)
BOILERPLATE_RE = re.compile("|".join(BOILERPLATE_TEMPLATES))

# Stems that depend on an external shared passage/study/experiment/data.
ABOVE_PASSAGE_REF_RE = re.compile(
    r"\b(?:"
    r"above\s+(?:study|passage|paragraph|experiment|data|case|research|text|table|context|test|work|results)"
    r"|in\s+the\s+(?:given\s+)?passage"
    r"|the\s+passage"
    r"|this\s+passage"
    r")\b",
    re.IGNORECASE,
)

# Self-contained stems whose wording uses "above example" or "the passage of time" inline.
SELF_CONTAINED_ABOVE_IDS = {"June-2019-71", "June-2024-67"}

# True compound words where "<left>- <right>" should preserve the hyphen ("<left>-<right>").
COMPOUND_HYPHEN_ALLOWLIST = {
    "approach-avoidance",
    "avoidance-avoidance",
    "chi-square",
    "common-factor",
    "context-dependent",
    "counter-conditioning",
    "cross-dressing",
    "cross-loading",
    "cue-dependent",
    "eighty-item",
    "figure-ground",
    "fixed-interval",
    "forced-choice",
    "goal-directed",
    "hands-on",
    "heredity-environment",
    "hypothetico-deductive",
    "in-group",
    "inter-item",
    "inter-scorer",
    "item-remainder",
    "long-term",
    "non-consenting",
    "non-corresponding",
    "non-declarative",
    "non-human",
    "non-living",
    "non-traditional",
    "non-verbal",
    "not-admitted",
    "odd-even",
    "opponent-process",
    "phi-coefficient",
    "point-biserial",
    "post-modern",
    "post-traumatic",
    "pro-social",
    "problem-solving",
    "psycho-analytic",
    "psycho-dynamic",
    "psycho-social",
    "radio-frequency",
    "reversed-image",
    "scree-plot",
    "self-actualization",
    "self-awareness",
    "self-deception",
    "self-discipline",
    "self-efficacy",
    "self-instruction",
    "self-report",
    "self-sentiment",
    "semi-permanent",
    "show-off",
    "socio-cultural",
    "state-dependent",
    "sub-cortical",
    "sub-samples",
    "time-interval",
    "to-day",
}

# Exact contextual replacements applied before generic hyphen-split repair.
EXACT_HYPHEN_REPLACEMENTS = (
    ("non- correspond- ing", "non-corresponding"),
    ("inters- scorer", "inter-scorer"),
    ("identify- select", "identify - select"),
    ("one- another", "one another"),
    ("events- has", "events — has"),
    ("self- include", "self — include"),
    ("A- ions", "A⁻ ions"),
    ("Cl- ions", "Cl⁻ ions"),
    ("CI- ions", "Cl⁻ ions"),
)


def normalize_whitespace(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]{2,}", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def strip_pdf_artifacts(text: str) -> str:
    cleaned = PDF_HEADER_RE.sub(" ", str(text or ""))
    cleaned = CTA_RE.sub(" ", cleaned)
    return normalize_whitespace(cleaned)


def strip_leaked_passage(text: str) -> str:
    cleaned = str(text or "")
    match = LEAKED_PASSAGE_RE.search(cleaned)
    if match:
        prefix = cleaned[: match.start()].strip()
        if prefix:
            cleaned = prefix
    return normalize_whitespace(cleaned)


def repair_ocr_hyphen_splits(text: str) -> str:
    cleaned = str(text or "")
    for old, new in EXACT_HYPHEN_REPLACEMENTS:
        cleaned = cleaned.replace(old, new)

    def _replace(match: re.Match[str]) -> str:
        token = match.group(0)
        left, right = re.split(r"-\s+", token, maxsplit=1)
        hyphenated = f"{left}-{right}"
        if hyphenated.lower() in COMPOUND_HYPHEN_ALLOWLIST:
            return hyphenated
        return f"{left}{right}"

    # Loop to handle chained splits if any remain.
    prev = None
    while prev != cleaned:
        prev = cleaned
        cleaned = OCR_HYPHEN_SPLIT_RE.sub(_replace, cleaned)
    return normalize_whitespace(cleaned)


def clean_field(text: str, strip_leak: bool = True) -> str:
    cleaned = strip_pdf_artifacts(text)
    if strip_leak:
        cleaned = strip_leaked_passage(cleaned)
    cleaned = repair_ocr_hyphen_splits(cleaned)
    return cleaned


def clean_passage_text(raw_passage: str) -> str:
    text = strip_pdf_artifacts(raw_passage)
    # Remove leading "Instructions for Q. Nos. 46 to 50: Read the following paragraph and answer ...:"
    text = re.sub(
        r"^(?:\d+\.\s*)?"
        r"(?:Instructions?\s*(?:\(\s*)?(?:for\s+)?(?:Q\.?\s*Nos?\.?|Questions?(?:\s+Nos?\.?)?)\s*\d+\s*(?:to|[-–—])\s*\d+\s*\)?[\s.:;]*)?"
        r"(?:\d+\.\s*)?"
        r"(?:Read\s+the\s+(?:following|given)\s+(?:paragraph|passage|information)(?:\s+carefully)?\s+and\s+answer\s+(?:the\s+)?(?:(?:four|five|\d+)\s+)?questions?(?:\s+\d+\s*(?:to|[-–—])\s*\d+)?\s*(?:which|that)?\s*(?:follows?|following\s+it)?[\s.:;'’]*)?"
        r"(?:Paragraph\s*:\s*)?"
        r"(?:\d+\.\s*)?",
        "",
        text,
        flags=re.IGNORECASE,
    )
    text = repair_ocr_hyphen_splits(text)
    return text.strip()


def _iter_xlsx_rows_stdlib(workbook_path: Path):
    import xml.etree.ElementTree as ET
    import zipfile

    ns = {
        "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
        "rel": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    with zipfile.ZipFile(workbook_path, "r") as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("main:si", ns):
                shared_strings.append("".join(t.text or "" for t in si.findall(".//main:t", ns)))

        wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
        rels_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_targets = {
            rel.attrib.get("Id"): rel.attrib.get("Target", "")
            for rel in rels_root
            if rel.attrib.get("Id")
        }
        sheets = wb_root.findall(".//main:sheet", ns)
        chosen = next((s for s in sheets if s.attrib.get("name") == "Question Bank"), sheets[0])
        rid = chosen.attrib.get(f"{{{ns['rel']}}}id")
        target = rel_targets[rid].lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target

        ws_root = ET.fromstring(zf.read(target))
        for row_el in ws_root.findall(".//main:sheetData/main:row", ns):
            cells: dict[int, str] = {}
            max_col = -1
            for c in row_el.findall("main:c", ns):
                ref = c.attrib.get("r", "")
                letters = "".join(ch for ch in ref if ch.isalpha())
                col = 0
                for ch in letters:
                    col = col * 26 + (ord(ch.upper()) - ord("A") + 1)
                col_idx = col - 1
                if col_idx < 0:
                    continue
                ctype = c.attrib.get("t", "")
                if ctype == "inlineStr":
                    val = "".join(t.text or "" for t in c.findall(".//main:t", ns))
                else:
                    v_el = c.find("main:v", ns)
                    raw = v_el.text if v_el is not None and v_el.text is not None else ""
                    if ctype == "s" and raw.isdigit() and int(raw) < len(shared_strings):
                        val = shared_strings[int(raw)]
                    else:
                        val = raw
                cells[col_idx] = val
                if col_idx > max_col:
                    max_col = col_idx
            if max_col >= 0:
                yield [cells.get(i, "") for i in range(max_col + 1)]


def load_workbook_passages(workbook_path: Path, valid_sessions: set[str]) -> dict[tuple[str, int], tuple[str, str]]:
    """Return mapping of (session, question_number) -> (passage_group_id, clean_passage)."""
    if not workbook_path.exists():
        raise FileNotFoundError(f"Workbook not found: {workbook_path}")
    wb = None
    try:
        from openpyxl import load_workbook
    except ImportError:
        rows = iter(_iter_xlsx_rows_stdlib(workbook_path))
    else:
        wb = load_workbook(workbook_path, read_only=True, data_only=True)
        ws = wb["Question Bank"] if "Question Bank" in wb.sheetnames else wb.active
        rows = ws.iter_rows(values_only=True)
    headers = [str(v).strip() if v is not None else "" for v in next(rows)]

    mapping: dict[tuple[str, int], tuple[str, str]] = {}
    for row in rows:
        item = dict(zip(headers, row))
        sess = str(item.get("Exam Session") or item.get("Exam Cycle / Session") or "").strip()
        paper = str(item.get("Paper") or "").strip()
        qno_raw = str(item.get("Q No.") or item.get("Question No.") or item.get("Question Number") or "").strip()
        raw_passage = str(item.get("Shared Passage / Case Context") or item.get("Passage / Case Context") or "").strip()
        if paper != "Paper II" or sess not in valid_sessions or len(raw_passage) <= 40:
            continue
        try:
            qno = int(qno_raw)
        except ValueError:
            continue

        range_match = re.search(
            r"(?:Questions?(?:\s+Nos?\.?)?|Q\.?\s*Nos?\.?)\s*(\d+)\s*(?:to|[-–—])\s*(\d+)",
            raw_passage,
            re.IGNORECASE,
        )
        if range_match:
            start_q, end_q = int(range_match.group(1)), int(range_match.group(2))
        else:
            start_q, end_q = qno + 1, qno + 5

        passage_text = clean_passage_text(raw_passage)
        session_slug = re.sub(r"\s+", "-", sess)
        group_id = f"{session_slug}-{start_q}-{end_q}"
        for target_qno in range(start_q, end_q + 1):
            mapping[(sess, target_qno)] = (group_id, passage_text)

    if wb is not None:
        wb.close()
    return mapping


def is_boilerplate_explanation(text: str) -> bool:
    return bool(BOILERPLATE_RE.search(str(text or "").strip()))


def clean_pyq_bank(
    questions_path: Path = QUESTIONS_PATH,
    overrides_path: Path = OVERRIDES_PATH,
    workbook_path: Path = WORKBOOK_PATH,
    write: bool = True,
) -> dict[str, Any]:
    store = json.loads(questions_path.read_text(encoding="utf-8"))
    pyqs = store["pyq"] if isinstance(store, dict) else store
    valid_sessions = {str(q.get("session", "")).strip() for q in pyqs if q.get("session")}

    overrides_doc = json.loads(overrides_path.read_text(encoding="utf-8")) if overrides_path.exists() else {}
    overrides = overrides_doc.get("overrides", {}) if isinstance(overrides_doc, dict) else {}

    passages = load_workbook_passages(workbook_path, valid_sessions)

    stats = {
        "total": len(pyqs),
        "pdf_cleaned": 0,
        "leaked_options_cleaned": 0,
        "leaked_stems_cleaned": 0,
        "ocr_splits_cleaned": 0,
        "passages_backfilled": 0,
        "overrides_applied": 0,
        "quarantined": 0,
        "boilerplate_tagged": 0,
        "verified_tagged": 0,
    }

    for q in pyqs:
        qid = str(q.get("id", ""))
        orig_q = str(q.get("question", ""))
        orig_opts = [str(o) for o in q.get("options", [])]
        orig_expl = str(q.get("explanation", ""))

        had_pdf = bool(
            PDF_HEADER_RE.search(orig_q)
            or CTA_RE.search(orig_q)
            or any(PDF_HEADER_RE.search(o) or CTA_RE.search(o) for o in orig_opts)
        )
        if had_pdf:
            stats["pdf_cleaned"] += 1

        if LEAKED_PASSAGE_RE.search(orig_q):
            stats["leaked_stems_cleaned"] += 1
        for o in orig_opts:
            if LEAKED_PASSAGE_RE.search(o):
                stats["leaked_options_cleaned"] += 1

        had_split = bool(
            OCR_HYPHEN_SPLIT_RE.search(orig_q)
            or any(OCR_HYPHEN_SPLIT_RE.search(o) for o in orig_opts)
        )
        if had_split:
            stats["ocr_splits_cleaned"] += 1

        q["question"] = clean_field(orig_q, strip_leak=True)
        q["options"] = [clean_field(o, strip_leak=True) for o in orig_opts]

        expl_text = orig_expl
        ans = q.get("answer")
        if isinstance(ans, int) and 0 <= ans < len(orig_opts) and orig_opts[ans] != q["options"][ans]:
            clean_opt = q["options"][ans]
            for dirty_variant in (orig_opts[ans], strip_pdf_artifacts(orig_opts[ans])):
                if dirty_variant and dirty_variant != clean_opt:
                    expl_text = expl_text.replace(dirty_variant, clean_opt)
            if LEAKED_PASSAGE_RE.search(expl_text):
                # Strip leaked passage inside "represented by <opt + leak>; the alternatives..."
                expl_text = re.sub(
                    r"(The stem describes the concept or relationship represented by )[\s\S]*?(; the alternatives refer to different concepts or conditions\.)",
                    lambda m: f"{m.group(1)}{clean_opt}{m.group(2)}",
                    expl_text,
                )
        if LEAKED_PASSAGE_RE.search(expl_text):
            bp_match = BOILERPLATE_RE.search(expl_text)
            tail = expl_text[bp_match.start() :] if bp_match and not LEAKED_PASSAGE_RE.search(expl_text[bp_match.start() :]) else ""
            prefix = strip_leaked_passage(expl_text)
            expl_text = f"{prefix}. {tail}".strip() if tail else prefix
        q["explanation"] = clean_field(expl_text, strip_leak=False)

        # Backfill shared passage from workbook
        sess = str(q.get("session", "")).strip()
        qno = q.get("question_number")
        if isinstance(qno, int) and (sess, qno) in passages:
            group_id, passage_text = passages[(sess, qno)]
            q["passage"] = passage_text
            q["passage_group_id"] = group_id
            stats["passages_backfilled"] += 1

        # Apply explicit checked-in overrides / quarantine flags
        override = overrides.get(qid)
        if isinstance(override, dict):
            stats["overrides_applied"] += 1
            for key in ("question", "options", "answer", "passage", "passage_group_id", "quarantined", "quarantine_reason"):
                if key in override:
                    q[key] = override[key]
        else:
            q.pop("quarantined", None)
            q.pop("quarantine_reason", None)

        if q.get("quarantined"):
            stats["quarantined"] += 1

        # Tag explanation status
        if is_boilerplate_explanation(q["explanation"]):
            q["explanation_status"] = "boilerplate"
            stats["boilerplate_tagged"] += 1
        else:
            q["explanation_status"] = "verified"
            stats["verified_tagged"] += 1

    if write:
        questions_path.write_text(json.dumps(store, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return stats


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Clean PYQ bank and backfill shared passages.")
    parser.add_argument("--dry-run", action="store_true", help="Compute stats without modifying questions.json.")
    args = parser.parse_args(argv)
    stats = clean_pyq_bank(write=not args.dry_run)
    print(json.dumps(stats, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
