#!/usr/bin/env python3
"""Migrate micro_topics.json and deep_dive.json to the structured lesson schema.

Idempotently upgrades all canonical syllabus entries to typed fields:
- micro_topics.json: summary_paragraphs, key_terms, exam_distinction, exam_caution, takeaway_cues
- deep_dive.json: deep_sections

Also strips leaked authoring instructions, cleans meta-source prefixes, and eliminates
verbatim duplication between summary_paragraphs and takeaway_cues while preserving
all canonical keys and keeping legacy fields cleanly synced for backward compatibility.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MICRO_PATH = ROOT / "content/microtopics/micro_topics.json"
DEEP_PATH = ROOT / "content/deep-dive/deep_dive.json"
SYLLABUS_PATH = ROOT / "data/syllabus-index.json"

AUTHORING_NOTE_PATTERNS = [
    re.compile(r"(?:\n\s*)*Treat this as an academic study note:.*$", re.IGNORECASE | re.DOTALL),
    re.compile(r"(?:\n\s*)*Keep the explanation at the level supported by the uploaded source\.?.*$", re.IGNORECASE | re.DOTALL),
    re.compile(r"(?:\n\s*)*Do not add unsupported mechanisms, examples or named studies\.?", re.IGNORECASE),
    re.compile(r"(?:\n\s*)*Do not add unsupported[^.]*\.?", re.IGNORECASE),
    re.compile(r"\s*Where the uploaded sources do not provide a detail, leave it unstated[^.]*\.?", re.IGNORECASE),
    re.compile(r"\s*Use source terminology and do not infer beyond the study material\.?", re.IGNORECASE),
    re.compile(r"\s*See the explanation's explicit contrast with the nearest related concept\.?", re.IGNORECASE),
]

SCAFFOLD_TERM_RE = re.compile(
    r"^(?:definition/core construct|mechanism or classification|application/context|Identify its defining construct)$",
    re.IGNORECASE,
)

BIBLIOGRAPHY_BULLET_RE = re.compile(
    r"^(?:UGC NET/JRF/SLET Psychology|PowerWithin Psychology|Psychology:\s*A Self-Teaching Guide|"
    r"Baron\s*&\s*Misra|Ciccarelli\s*&\s*White|Morgan\s*&\s*King|Anastasi\s*&\s*Urbina|"
    r"Hall\s*,?\s*Lindzey|Kothari\s*[—-]|Garrett\s*[—-]|Guilford\s*[—-]|Kaplan\s*&\s*Saccuzzo|"
    r"Kerlinger\s*[—-]|Feldman\s*[—-]|Santrock\s*[—-]|Berk\s*[—-]|Pinel\s*[—-]|Carlson\s*[—-]|Kalat\s*[—-]|"
    r"Solso\s*[—-]|Sternberg\s*[—-]|Myers\s*[—-]|Robbins\s*[—-]|Butcher\s*[—-])",
    re.IGNORECASE,
)

INLINE_BIBLIOGRAPHY_RE = re.compile(
    r"(?:;\s*|\n+)(?:UGC NET/JRF/SLET Psychology|PowerWithin Psychology|Psychology:\s*A Self-Teaching Guide|"
    r"Baron\s*&\s*Misra|Ciccarelli\s*&\s*White|Morgan\s*&\s*King|Anastasi\s*&\s*Urbina|"
    r"Hall\s*,?\s*Lindzey|Kothari\s*[—-]|Garrett\s*[—-]|Guilford\s*[—-]|Kaplan\s*&\s*Saccuzzo|"
    r"Kerlinger\s*[—-]|Feldman\s*[—-]|Santrock\s*[—-]|Berk\s*[—-]|Pinel\s*[—-]|Carlson\s*[—-]|Kalat\s*[—-]|"
    r"Solso\s*[—-]|Sternberg\s*[—-]|Myers\s*[—-]|Robbins\s*[—-]|Butcher\s*[—-])[^.]*\.?",
    re.IGNORECASE,
)

HEADING_MAP = {
    "CORE IDEA": "Core Concept",
    "WHAT TO HOLD IN MEMORY": "Key Concepts & Terms",
    "KEY RELATIONSHIPS": "Key Concepts & Relationships",
    "WHAT NOT TO CONFUSE": "Exam Distinction",
    "DISTINCTION": "Exam Distinction",
    "APPLICATION": "Exam Application",
    "EXAM APPLICATION": "Exam Application",
}


def normalize_ws(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def normalize_cmp(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip()


def capitalize_first(text: str) -> str:
    text = text.strip()
    if not text:
        return text
    return text[0].upper() + text[1:]


def clean_meta_source_phrasing(text: str) -> str:
    """Remove internal/meta-source prefixes and leaked authoring notes."""
    if not text:
        return ""
    s = str(text)
    for pat in AUTHORING_NOTE_PATTERNS:
        s = pat.sub("", s)

    rewrites = [
        (r"\bThe supplied NET source presents the Bhagavad Gita as a\b", "The Bhagavad Gita presents a"),
        (r"\bThe supplied NET source presents Buddhism through\b", "Buddhism examines psychology through"),
        (r"\bThe supplied NET source describes Sufism as\b", "Sufism represents"),
        (r"\bThe supplied NET source presents (Sri Aurobindo's Integral Yoga) as\b", r"\1 is"),
        (
            r"\bThe supplied NET source (?:presents|describes|treats|places|frames|outlines|traces|explains|discusses|identifies|distinguishes|contrasts|includes|emphasizes|highlights|notes|covers|lists)\s+",
            "",
        ),
        (
            r"\bThe uploaded NET material (?:explicitly\s+)?(?:places|treats|presents|describes|frames|outlines|traces|explains|discusses|identifies|distinguishes|contrasts|includes|emphasizes|highlights|notes|covers|lists|links|focuses on)\s+",
            "Exam-focused study highlights ",
        ),
        (
            r"\bThe uploaded sources (?:also\s+)?(?:place|treat|present|describe|frame|outline|trace|explain|discuss|identify|distinguish|contrast|include|emphasize|highlight|note|cover|list|link|focus on)\s+",
            "Standard psychology literature highlights ",
        ),
        (r"\bThe uploaded sources\b", "Standard psychology literature"),
        (r"\bthe supplied NET source\b", "the syllabus framework"),
        (r"\bthe uploaded NET material\b", "the syllabus framework"),
        (r"\bthe uploaded sources\b", "core psychology literature"),
        (r"\buploaded sources\b", "core psychology literature"),
        (r"\buploaded source\b", "syllabus framework"),
        (r"\bsupplied NET source\b", "syllabus framework"),
        (r"\bThe key NET distinction is\s+", ""),
        (r"\bThe useful NET distinction is\s+", ""),
        (r"\bThe source connects\b", "This framework connects"),
        (r"\bIn the uploaded material,?\s*", ""),
        (r"\bIn the supplied material,?\s*", ""),
    ]
    for pat, repl in rewrites:
        s = re.sub(pat, repl, s, flags=re.IGNORECASE)

    # Strip inline textbook bibliography references (e.g. "; PowerWithin Psychology — Unit 4...")
    s = INLINE_BIBLIOGRAPHY_RE.sub("", s)

    s = re.sub(r"\b([Aa])\s+\1\b", r"\1", s)
    s = re.sub(r"[ \t]{2,}", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def split_sentences(text: str) -> list[str]:
    text = normalize_ws(text)
    if not text:
        return []
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z\"'(\[])", text)
    return [p.strip() for p in parts if p.strip()]


def dedupe_strings(items: list[str]) -> list[str]:
    out = []
    seen = set()
    for raw in items:
        s = normalize_ws(raw).strip("•-– ")
        if not s:
            continue
        k = normalize_cmp(s)
        if not k or k in seen:
            continue
        seen.add(k)
        out.append(s)
    return out


def is_verbatim_in_prose(cue: str, prose_norm: str) -> bool:
    """Return True if cue repeats prose verbatim (normalized substring of >= 18 chars)."""
    cue_norm = normalize_cmp(cue)
    if not cue_norm:
        return True
    if len(cue_norm) >= 18 and cue_norm in prose_norm:
        return True
    if ":" in cue:
        after = normalize_cmp(cue.split(":", 1)[1])
        if len(after) >= 18 and after in prose_norm:
            return True
    return False


def extract_bullets_from_text(text: str) -> list[str]:
    bullets = []
    for raw in str(text or "").replace("\r", "").split("\n"):
        line = raw.strip()
        if re.match(r"^[•\-]\s+", line):
            item = re.sub(r"^[•\-]\s+", "", line).strip()
            if item and not BIBLIOGRAPHY_BULLET_RE.match(item) and not SCAFFOLD_TERM_RE.match(item):
                cleaned_item = clean_meta_source_phrasing(item)
                if cleaned_item and not SCAFFOLD_TERM_RE.match(cleaned_item):
                    bullets.append(cleaned_item)
    return dedupe_strings(bullets)


def strip_exact_bullet_concatenation(text: str, bullets: list[str]) -> str:
    """Remove exact '; '-joined bullet concatenation appended to legacy explanations."""
    if not bullets or len(bullets) < 2:
        return text
    # Try matching the exact bullets joined by "; " (with optional trailing period on each bullet)
    escaped_parts = [re.escape(b.rstrip(".")) + r"\.?" for b in bullets]
    pat = re.compile(r"\s*" + r"\s*;\s*".join(escaped_parts) + r"\.?", re.IGNORECASE)
    stripped = pat.sub("", text).strip()
    if stripped and len(stripped) >= 20:
        return stripped
    return text


def parse_deep_sections(deep_rec: dict, micro_rec: dict) -> list[dict]:
    """Parse deep_dive entry into clean structured sections."""
    raw = str(deep_rec.get("detailed_explanation") or "").strip()
    if not raw:
        raw = str(micro_rec.get("detailed_explanation") or "").strip()
    if not raw:
        raw = str(deep_rec.get("deep_learning") or "").strip()
    if not raw:
        raw = str(deep_rec.get("content_notes") or "").strip()

    cleaned = clean_meta_source_phrasing(raw)
    lines = [l.rstrip() for l in cleaned.replace("\r", "").split("\n")]

    sections: list[dict] = []
    current_heading = "Conceptual Framework"
    current_paragraphs: list[str] = []
    current_bullets: list[str] = []

    def flush_section():
        nonlocal current_paragraphs, current_bullets
        paras = [capitalize_first(normalize_ws(p)) for p in current_paragraphs if normalize_ws(p)]
        paras = [p if p[-1] in ".!?" else p + "." for p in paras]
        bullets = [
            b for b in dedupe_strings(current_bullets)
            if not BIBLIOGRAPHY_BULLET_RE.match(b) and not SCAFFOLD_TERM_RE.match(b)
        ]
        if paras or bullets:
            sections.append(
                {
                    "heading": current_heading,
                    "paragraphs": paras,
                    "bullets": bullets,
                }
            )
        current_paragraphs = []
        current_bullets = []

    for raw_line in lines:
        line = raw_line.strip()
        if not line:
            continue
        if BIBLIOGRAPHY_BULLET_RE.match(line):
            continue
        md_h = re.match(r"^#{1,3}\s+(.+)$", line)
        if md_h:
            flush_section()
            heading_txt = md_h.group(1).strip()
            current_heading = HEADING_MAP.get(heading_txt.upper(), capitalize_first(heading_txt))
            continue
        if line.upper() in HEADING_MAP:
            flush_section()
            current_heading = HEADING_MAP[line.upper()]
            continue
        if re.match(r"^[•\-]\s+", line):
            item = re.sub(r"^[•\-]\s+", "", line).strip()
            if item and not BIBLIOGRAPHY_BULLET_RE.match(item):
                current_bullets.append(item)
            continue
        if "→" in line and len(line) < 120 and not line.endswith("."):
            flush_section()
            current_heading = "Revision Synthesis"
            current_paragraphs.append(line)
            flush_section()
            current_heading = "Conceptual Framework"
            continue
        current_paragraphs.append(line)

    flush_section()

    merged: list[dict] = []
    for sec in sections:
        if merged and merged[-1]["heading"] == sec["heading"]:
            merged[-1]["paragraphs"].extend(sec["paragraphs"])
            merged[-1]["bullets"] = dedupe_strings(merged[-1]["bullets"] + sec["bullets"])
        else:
            merged.append(sec)

    if not merged:
        fallback_paras = micro_rec.get("summary_paragraphs") or [
            capitalize_first(str(micro_rec.get("title") or "Core concept") + ".")
        ]
        merged = [
            {
                "heading": "Conceptual Framework",
                "paragraphs": list(fallback_paras),
                "bullets": list(micro_rec.get("key_terms") or []),
            }
        ]

    normalized_sections: list[dict] = []
    for sec in merged:
        if sec["heading"] == "Conceptual Framework" and sec["paragraphs"] and sec["bullets"]:
            normalized_sections.append(
                {
                    "heading": "Conceptual Framework",
                    "paragraphs": sec["paragraphs"],
                    "bullets": [],
                }
            )
            normalized_sections.append(
                {
                    "heading": "Key Dimensions & Terms",
                    "paragraphs": [],
                    "bullets": sec["bullets"],
                }
            )
        else:
            normalized_sections.append(sec)

    return normalized_sections


def render_deep_sections_to_text(sections: list[dict]) -> str:
    blocks = []
    for sec in sections:
        parts = [f"## {sec['heading']}"]
        for p in sec.get("paragraphs") or []:
            parts.append(p)
        for b in sec.get("bullets") or []:
            parts.append(f"- {b}")
        blocks.append("\n".join(parts))
    return "\n\n".join(blocks).strip()


def migrate_micro_record(mid: str, rec: dict, deep_rec: dict) -> dict:
    title = str(rec.get("title") or "").strip()

    # 1. Extract exam_caution from inline_nudges
    exam_caution = ""
    for nudge in rec.get("inline_nudges") or []:
        if isinstance(nudge, dict) and str(nudge.get("text") or "").strip():
            exam_caution = clean_meta_source_phrasing(str(nudge["text"]).strip())
            break

    # 2. Extract exam_distinction
    exam_distinction = clean_meta_source_phrasing(str(rec.get("distinction") or "").strip())
    if not exam_distinction:
        exam_distinction = clean_meta_source_phrasing(str(deep_rec.get("distinction") or "").strip())

    # Gather deep bullets first so we can strip exact concatenated bullet lists from prose
    deep_bullets = extract_bullets_from_text(
        str(deep_rec.get("detailed_explanation") or "") + "\n" + str(deep_rec.get("deep_learning") or "")
    )

    # 3. Clean raw core explanation
    raw_exp = str(rec.get("expert_explanation") or rec.get("explanation") or rec.get("content_notes") or "").strip()
    cleaned_exp = clean_meta_source_phrasing(raw_exp)

    extracted_terms: list[str] = []

    # a) "The exam-relevant terms and relationships to retain are ..." (optional trailing period)
    m_terms = re.search(
        r"\s*The exam-relevant terms and relationships to retain are\s+(.+?)\.?\s*$",
        cleaned_exp,
        flags=re.IGNORECASE,
    )
    if m_terms:
        raw_terms = m_terms.group(1)
        extracted_terms.extend([t.strip(" .;,") for t in re.split(r"(?:\.\s*,\s*|[,;])", raw_terms) if t.strip(" .;,")])
        cleaned_exp = cleaned_exp[: m_terms.start()].strip()

    # b) "For exam application, ..."
    m_app = re.search(
        r"\s*For exam application,\s*([^.]+\.)\s*",
        cleaned_exp,
        flags=re.IGNORECASE,
    )
    app_from_exp = ""
    if m_app:
        app_from_exp = capitalize_first(m_app.group(1).strip())
        cleaned_exp = (cleaned_exp[: m_app.start()] + " " + cleaned_exp[m_app.end() :]).strip()

    # c) "A key exam distinction is ..." or "A key distinction is that ..."
    m_dist = re.search(
        r"\s*A key (?:exam )?distinction is (?:that )?([^.]+\.)\s*",
        cleaned_exp,
        flags=re.IGNORECASE,
    )
    if m_dist:
        dist_candidate = clean_meta_source_phrasing(m_dist.group(1).strip())
        dist_candidate = capitalize_first(dist_candidate)
        if not exam_distinction:
            exam_distinction = dist_candidate
        candidate_without = normalize_ws(cleaned_exp[: m_dist.start()] + " " + cleaned_exp[m_dist.end() :])
        if len(candidate_without) >= 60:
            cleaned_exp = candidate_without

    # d) Strip exact deep_bullets semicolon concatenation if present
    cleaned_exp = strip_exact_bullet_concatenation(cleaned_exp, deep_bullets)

    concise_deep_bullets = [b.rstrip(".") for b in deep_bullets if len(b) <= 85]
    concise_extracted = [t.rstrip(".") for t in extracted_terms if len(t) <= 85]
    key_terms = dedupe_strings(concise_extracted + concise_deep_bullets)[:8]

    cleaned_exp = normalize_ws(cleaned_exp).rstrip(";, ")
    if cleaned_exp and cleaned_exp[0].islower():
        cleaned_exp = capitalize_first(cleaned_exp)
    if cleaned_exp and cleaned_exp[-1] not in ".!?":
        cleaned_exp += "."

    # Split into balanced paragraphs
    sentences = split_sentences(cleaned_exp)
    if len(sentences) >= 4:
        mid_idx = len(sentences) // 2
        summary_paragraphs = [
            " ".join(sentences[:mid_idx]).strip(),
            " ".join(sentences[mid_idx:]).strip(),
        ]
    elif len(sentences) == 3 and len(cleaned_exp) >= 220:
        summary_paragraphs = [
            " ".join(sentences[:2]).strip(),
            sentences[2].strip(),
        ]
    elif len(sentences) == 2 and len(cleaned_exp) >= 260:
        summary_paragraphs = [sentences[0].strip(), sentences[1].strip()]
    else:
        summary_paragraphs = [cleaned_exp] if cleaned_exp else [f"{title} is a core UGC NET Psychology concept."]

    summary_paragraphs = [p for p in summary_paragraphs if p]

    # Avoid exact duplication between exam_distinction and exam_caution
    if exam_distinction and exam_caution and normalize_cmp(exam_distinction) == normalize_cmp(exam_caution):
        exam_caution = ""

    prose_norm = normalize_cmp(" ".join(summary_paragraphs))

    # 4. Build non-verbatim takeaway_cues
    cue_candidates: list[str] = []

    for field in ("exam_takeaway", "revision_cue", "recall_cue", "memory_hook"):
        val = clean_meta_source_phrasing(str(rec.get(field) or "").strip())
        if not val:
            continue
        if "•" in val:
            rhs = val.split("→", 1)[1] if "→" in val else val
            for part in rhs.split("•"):
                part = part.strip()
                if part:
                    cue_candidates.append(part)
        else:
            cue_candidates.append(val)

    if key_terms:
        cue_candidates.append("Core terms: " + " · ".join(key_terms[:5]))

    if exam_distinction and not is_verbatim_in_prose(exam_distinction, prose_norm):
        cue_candidates.append("Distinction: " + exam_distinction)

    if exam_caution and not is_verbatim_in_prose(exam_caution, prose_norm):
        cue_candidates.append("Caution: " + exam_caution)

    takeaway_cues: list[str] = []
    seen_cues: set[str] = set()
    for cand in cue_candidates:
        c = normalize_ws(cand).strip("•- ")
        if not c:
            continue
        if is_verbatim_in_prose(c, prose_norm):
            continue
        cn = normalize_cmp(c)
        if not cn or cn in seen_cues:
            continue
        seen_cues.add(cn)
        takeaway_cues.append(c)
        if len(takeaway_cues) >= 5:
            break

    if not takeaway_cues:
        if key_terms:
            takeaway_cues.append(f"{title} → " + " + ".join(key_terms[:3]))
        else:
            takeaway_cues.append(f"High-yield concept: {title}")

    updated = dict(rec)
    updated["summary_paragraphs"] = summary_paragraphs
    updated["key_terms"] = key_terms
    updated["exam_distinction"] = exam_distinction
    updated["exam_caution"] = exam_caution
    updated["takeaway_cues"] = takeaway_cues

    joined_prose = "\n\n".join(summary_paragraphs)
    updated["expert_explanation"] = joined_prose
    updated["explanation"] = joined_prose
    updated["content_notes"] = joined_prose
    updated["key_points"] = list(takeaway_cues)
    updated["distinction"] = exam_distinction
    updated["inline_nudges"] = [{"label": "Exam caution", "text": exam_caution}] if exam_caution else []

    if app_from_exp and not str(updated.get("application_question") or "").strip():
        updated["application_question"] = app_from_exp

    for legacy_field in ("detailed_explanation", "deep_learning", "source_notes"):
        if legacy_field in updated and updated[legacy_field]:
            updated[legacy_field] = clean_meta_source_phrasing(str(updated[legacy_field]))

    return updated


def migrate_deep_record(mid: str, deep_rec: dict, migrated_micro: dict) -> dict:
    sections = parse_deep_sections(deep_rec, migrated_micro)
    rendered = render_deep_sections_to_text(sections)

    updated = dict(deep_rec)
    updated["deep_sections"] = sections
    updated["detailed_explanation"] = rendered
    updated["deep_learning"] = rendered
    updated["content_notes"] = rendered
    updated["distinction"] = clean_meta_source_phrasing(
        str(deep_rec.get("distinction") or migrated_micro.get("exam_distinction") or "").strip()
    )
    updated["exam_takeaway"] = clean_meta_source_phrasing(
        str(deep_rec.get("exam_takeaway") or migrated_micro.get("exam_takeaway") or "").strip()
    )
    return updated


def main() -> int:
    micro_pool = json.loads(MICRO_PATH.read_text(encoding="utf-8"))
    deep_pool = json.loads(DEEP_PATH.read_text(encoding="utf-8"))

    migrated_micro = {}
    migrated_deep = {}

    for mid, rec in micro_pool.items():
        drec = deep_pool.get(mid) or {"id": mid, "title": rec.get("title", "")}
        m_new = migrate_micro_record(mid, rec, drec)
        d_new = migrate_deep_record(mid, drec, m_new)
        migrated_micro[mid] = m_new
        migrated_deep[mid] = d_new

    # Disambiguate any cross-topic deep_dive entries whose legacy deep_learning was identical
    seen_deep: dict[str, str] = {}
    for mid, d_new in migrated_deep.items():
        norm_rendered = normalize_cmp(d_new.get("detailed_explanation", ""))
        if norm_rendered and norm_rendered in seen_deep:
            micro_paras = list(migrated_micro[mid].get("summary_paragraphs") or [])
            if micro_paras:
                sections = list(d_new["deep_sections"])
                sections[0] = {
                    "heading": sections[0]["heading"],
                    "paragraphs": dedupe_strings(micro_paras + list(sections[0].get("paragraphs") or [])),
                    "bullets": list(sections[0].get("bullets") or []),
                }
                rendered = render_deep_sections_to_text(sections)
                d_new["deep_sections"] = sections
                d_new["detailed_explanation"] = rendered
                d_new["deep_learning"] = rendered
                d_new["content_notes"] = rendered
                norm_rendered = normalize_cmp(rendered)
        if norm_rendered:
            seen_deep[norm_rendered] = mid

    MICRO_PATH.write_text(json.dumps(migrated_micro, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    DEEP_PATH.write_text(json.dumps(migrated_deep, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Migrated {len(migrated_micro)} micro-topics and {len(migrated_deep)} deep-dive entries.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
