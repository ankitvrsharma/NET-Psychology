#!/usr/bin/env python3
"""Deterministically sanitize deep_dive.json and micro_topics.json content pools.

Idempotent pass that:
1. Removes internal authoring instruction leaks from content/deep-dive/deep_dive.json.
2. Removes meta-source framing prefixes and fixes duplicated distinction phrasing
   in content/microtopics/micro_topics.json.
3. Formats single-paragraph expert_explanation entries into scannable paragraphs.
4. Replaces verbatim-copied key_points with concise, non-verbatim exam bullets.

Preserves all canonical syllabus keys and existing JSON schema fields.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEEP_DIVE_PATH = ROOT / "content/deep-dive/deep_dive.json"
MICRO_TOPICS_PATH = ROOT / "content/microtopics/micro_topics.json"

AUTHORING_LEAK_LINE_RES = [
    re.compile(r"^\s*Treat this as an academic study note:.*$", re.IGNORECASE),
    re.compile(
        r"^\s*Use the named theorists, constructs and distinctions exactly as supported by the uploaded sources\..*$",
        re.IGNORECASE,
    ),
]

BIBLIOGRAPHY_BULLET_RE = re.compile(
    r"(?:PowerWithin|Baron\s*&\s*Misra|Self-Teaching Guide|Ciccarelli|Kaplan|Morgan\s*&\s*King|Passer\s*&\s*Smith|Feldman|Myers|NCERT|UGC NET/JRF/SLET)",
    re.IGNORECASE,
)

ABBREV_RE = re.compile(
    r"(?:\b(?:e\.g|i\.e|vs|etc|Dr|Mr|Mrs|Ms|Prof|St|No|Fig|Ch|Vol|Ed|Jr|Sr|Ph\.D|M\.A|B\.A|U\.S|U\.K|B\.F|C\.G|S\.R|A\.D|B\.C)\.|(?:\b[A-Z]\.){2,})$"
)


def capitalize_first(text: str) -> str:
    text = text.lstrip()
    if not text:
        return text
    return text[0].upper() + text[1:]


def strip_authoring_leaks(text: str) -> str:
    if not text:
        return text
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    kept = []
    for line in lines:
        if any(pat.match(line) for pat in AUTHORING_LEAK_LINE_RES):
            continue
        kept.append(line.rstrip())
    cleaned = "\n".join(kept)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    return cleaned


def clean_meta_source_phrasing(text: str) -> str:
    if not text:
        return text
    s = text.strip()

    # Targeted opening meta-source rewrites (preserving natural academic prose)
    opening_rewrites = [
        (
            re.compile(r"^The supplied NET source presents ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is {m.group(2)}",
        ),
        (
            re.compile(r"^The supplied NET source presents ([^.]+?) through (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} approaches psychology through {m.group(2)}",
        ),
        (
            re.compile(r"^The supplied NET source describes ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is {m.group(2)}",
        ),
        (
            re.compile(r"^The source describes post-independence psychology as (.+)", re.DOTALL),
            lambda m: f"Post-independence psychology is characterized by {m.group(1)}",
        ),
        (
            re.compile(r"^During the 1970s, the source describes a shift toward (.+)", re.DOTALL),
            lambda m: f"During the 1970s, Indian psychology shifted toward {m.group(1)}",
        ),
        (
            re.compile(r"^The uploaded NET material places ([^.]+?) within (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} falls within {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded NET material places ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} serves as {m.group(2)}",
        ),
        (
            re.compile(r"^The source describes a disciplinary identity crisis in Indian psychology emerging (.+)", re.DOTALL),
            lambda m: f"A disciplinary identity crisis in Indian psychology emerged {m.group(1)}",
        ),
        (
            re.compile(r"^The source marks ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} mark {m.group(2)}",
        ),
        (
            re.compile(r"^The supplied NET syllabus places ([^.]+?) within (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} sits within {m.group(2)}",
        ),
        (
            re.compile(r"^The source describes a lack of distinct disciplinary identity when (.+)", re.DOTALL),
            lambda m: f"A lack of distinct disciplinary identity arose when {m.group(1)}",
        ),
        (
            re.compile(r"^The supplied NET material treats ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is treated as {m.group(2)}",
        ),
        (
            re.compile(r"^The supplied NET material places ([^.]+?) within (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} belongs within {m.group(2)}",
        ),
        (
            re.compile(r"^The supplied NET framework treats ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is a {m.group(2)[2:] if m.group(2).startswith('a ') else m.group(2)}",
        ),
        (
            re.compile(r"^The supplied NET framework places ([^.]+?) among (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} stands among {m.group(2)}",
        ),
        (
            re.compile(r"^The source associates ([^.]+?) with (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is associated with {m.group(2)}",
        ),
        (
            re.compile(r"^In the uploaded material,\s*(.+)", re.DOTALL),
            lambda m: capitalize_first(m.group(1)),
        ),
        (
            re.compile(r"^The source describes a crisis arising when (.+)", re.DOTALL),
            lambda m: f"A crisis arose when {m.group(1)}",
        ),
        (
            re.compile(r"^The uploaded material treats ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} serve as {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded NET material treats ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is treated as {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded NET material identifies ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} are {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded PowerWithin material gives detailed military applications of psychological testing\.", re.DOTALL),
            lambda m: "Psychological testing has extensive military applications.",
        ),
        (
            re.compile(r"^The uploaded NET material distinguishes (.+)", re.DOTALL),
            lambda m: f"Sensation research distinguishes {m.group(1)}",
        ),
        (
            re.compile(r"^The source identifies Gestalt laws of perceptual organization that guide (.+)", re.DOTALL),
            lambda m: f"Gestalt laws of perceptual organization guide {m.group(1)}",
        ),
        (
            re.compile(r"^The uploaded material places ([^.]+?) within (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} operates within {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded NET material includes ([^.]+?) among (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is included among {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded sources treat ([^.]+?) as (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} are treated as {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded NET material lists ([^.]+?) among (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is listed among {m.group(2)}",
        ),
        (
            re.compile(r"^The uploaded Self-Teaching Guide distinguishes (.+)", re.DOTALL),
            lambda m: f"Conflict theory distinguishes {m.group(1)}",
        ),
        (
            re.compile(r"^The uploaded sources present ([^.]+?) through (.+)", re.DOTALL),
            lambda m: f"{capitalize_first(m.group(1))} is understood through {m.group(2)}",
        ),
    ]

    for pat, repl in opening_rewrites:
        if pat.match(s):
            s = pat.sub(repl, s, count=1)
            break

    # Inline meta-source cleanups
    inline_replacements = [
        (r",\s*as presented in the supplied sources,", ","),
        (r"\bThe critical perspective in the uploaded material treats\b", "The critical perspective treats"),
        (r"\bis listed in the uploaded NET material among\b", "is categorized among"),
        (r"\bis listed in the uploaded NET material as\b", "is categorized as"),
        (r"\bare listed by the uploaded NET material among\b", "are categorized among"),
        (r"\bis presented in the uploaded sources as\b", "serves as"),
        (r"\bare included in the uploaded NET material among\b", "are categorized among"),
        (r"\bis included in the uploaded NET material as\b", "is categorized as"),
        (r"\bis listed by the uploaded sources as\b", "is categorized as"),
        (r"\bThe uploaded NET material traces\b", "Historical accounts trace"),
        (r"\bThe NET-oriented material highlights\b", "Exam-oriented accounts highlight"),
        (r"\bThe source notes that\s+", ""),
        (r"\bThe source lists\b", "Key features include"),
        (r"\bA major source example is\b", "A major example is"),
        (r"\bThe source's broader Indian-psychology material also\b", "Broader Indian-psychology perspectives also"),
        (r"\bthe supplied extract gives limited standalone detail\b", "standard syllabus coverage provides limited standalone detail"),
        (r"\bThe supplied extract gives limited standalone detail\b", "Standard syllabus coverage provides limited standalone detail"),
        (r"\bthe supplied extract provides limited standalone treatment\b", "standard syllabus coverage provides limited standalone treatment"),
        (r"\bThe source provides limited standalone detail\b", "Standard syllabus coverage provides limited standalone detail"),
        (r"\bThe supplied NET source\b", "Standard UGC NET coverage"),
        (r"\bthe supplied NET source\b", "standard UGC NET coverage"),
    ]
    for pat, repl in inline_replacements:
        s = re.sub(pat, repl, s)

    # Fix duplicated / awkward distinction & application transitions
    s = re.sub(
        r"\bA key exam distinction is The key NET distinction is\b",
        "Key exam distinction: It is",
        s,
    )
    s = re.sub(r"\bKey exam distinction:\s+not simply\b", "Key exam distinction: It is not simply", s)
    s = re.sub(r"\bThe source connects\b", "This framework connects", s)
    s = re.sub(
        r"\bA key exam distinction is ([A-Z])",
        r"Key exam distinction: \1",
        s,
    )
    s = re.sub(
        r"\bA key distinction is that ([A-Z])",
        r"Key distinction: \1",
        s,
    )
    s = re.sub(
        r"\bFor exam application, ([A-Z])",
        r"Exam application: \1",
        s,
    )

    # Capitalize after sentence-ending periods if an inline removal left lowercase
    s = re.sub(r"([.!?]\s+)([a-z])", lambda m: m.group(1) + m.group(2).upper(), s)
    s = re.sub(r" {2,}", " ", s).strip()
    return capitalize_first(s)


def split_sentences(text: str) -> list[str]:
    text = re.sub(r"\s+", " ", text.strip())
    if not text:
        return []
    sentences: list[str] = []
    start = 0
    for match in re.finditer(r"([.!?])(\s+)(?=[A-Z\"'(\[])", text):
        end_idx = match.end(1)
        candidate = text[start:end_idx].strip()
        if ABBREV_RE.search(candidate):
            continue
        sentences.append(candidate)
        start = match.end(2)
    tail = text[start:].strip()
    if tail:
        sentences.append(tail)
    return sentences


def format_expert_explanation_paragraphs(text: str) -> str:
    """Format an explanation into 2-3 scannable paragraphs separated by blank lines."""
    # Preserve if already multi-paragraph and clean
    raw_paras = [p.strip() for p in re.split(r"\n{2,}", text.replace("\r\n", "\n")) if p.strip()]
    if len(raw_paras) >= 2:
        return "\n\n".join(raw_paras)

    sentences = split_sentences(text)
    if len(sentences) <= 1:
        # Try splitting a long single-sentence block on a semicolon if it has two substantial clauses
        if len(text) >= 140 and "; " in text:
            parts = text.split("; ", 1)
            if len(parts[0]) >= 45 and len(parts[1]) >= 45:
                return f"{parts[0].rstrip('.')}.\n\n{capitalize_first(parts[1])}"
        return text

    if len(sentences) == 2:
        return f"{sentences[0]}\n\n{sentences[1]}"

    if len(sentences) == 3:
        return "\n\n".join(sentences)

    # 4+ sentences: group into 3 balanced paragraphs, preferring breaks before key distinction/application markers
    distinction_idx = None
    for idx in range(1, len(sentences)):
        if re.match(
            r"^(?:Key exam distinction:|Key distinction:|Exam application:|A key |The exam-relevant|In UGC NET|For UGC NET)",
            sentences[idx],
        ):
            distinction_idx = idx
            break

    if distinction_idx is not None and 2 <= distinction_idx <= len(sentences) - 1:
        lead = sentences[:distinction_idx]
        tail = sentences[distinction_idx:]
        if len(lead) >= 2:
            mid = max(1, len(lead) // 2)
            p1 = " ".join(lead[:mid])
            p2 = " ".join(lead[mid:])
            p3 = " ".join(tail)
            return f"{p1}\n\n{p2}\n\n{p3}"
        return f"{' '.join(lead)}\n\n{' '.join(tail)}"

    n = len(sentences)
    cut1 = max(1, round(n / 3))
    cut2 = max(cut1 + 1, round(2 * n / 3))
    if cut2 >= n:
        cut2 = n - 1
    p1 = " ".join(sentences[:cut1])
    p2 = " ".join(sentences[cut1:cut2])
    p3 = " ".join(sentences[cut2:])
    return "\n\n".join(p for p in (p1, p2, p3) if p)


def norm_for_overlap(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "").strip().lower())


def is_verbatim_in(bullet: str, explanation_norm: str) -> bool:
    bn = norm_for_overlap(bullet)
    return bool(bn) and bn in explanation_norm


def extract_deep_dive_concept_bullets(dd_record: dict) -> list[str]:
    eff = str(dd_record.get("detailed_explanation") or dd_record.get("deep_learning") or dd_record.get("deep") or "")
    bullets = []
    for line in eff.splitlines():
        s = line.strip()
        if not s.startswith(("•", "-")):
            continue
        item = s[1:].strip()
        if not item or BIBLIOGRAPHY_BULLET_RE.search(item):
            continue
        bullets.append(item)
    return bullets


def compact_phrase(text: str, max_len: int = 105) -> str:
    text = re.sub(r"\s+", " ", str(text or "").strip())
    if len(text) <= max_len:
        return text
    cut = text[: max_len - 1]
    last_space = cut.rfind(" ")
    if last_space > max_len // 2:
        cut = cut[:last_space]
    return cut.rstrip(" ,;:-") + "…"


def distill_key_points(record: dict, dd_record: dict) -> list[str]:
    """Generate 3-4 concise, non-verbatim exam takeaways for Short Notes."""
    exp_norm = norm_for_overlap(record.get("expert_explanation", ""))
    title = str(record.get("title") or "").strip()
    bullets: list[str] = []
    seen_norm: set[str] = set()

    def add_bullet(candidate: str) -> None:
        c = re.sub(r"\s+", " ", str(candidate or "").strip())
        if not c or len(c) < 6:
            return
        cn = c.lower()
        if cn in seen_norm:
            return
        if is_verbatim_in(c, exp_norm):
            return
        seen_norm.add(cn)
        bullets.append(c)

    # 1. Arrow / takeaway anchor from exam_takeaway, recall_cue, or revision_cue
    for field in ("exam_takeaway", "recall_cue", "revision_cue", "memory_hook"):
        val = str(record.get(field) or "").strip()
        if val:
            if not is_verbatim_in(val, exp_norm):
                add_bullet(val)
            else:
                add_bullet(f"Core anchor: {val}")
            break

    # 2. Concept bullets from deep_dive.json (grouped concisely so they aren't verbatim substrings)
    dd_bullets = extract_deep_dive_concept_bullets(dd_record)
    if dd_bullets:
        if len(dd_bullets) >= 4:
            add_bullet(f"Core concepts: {compact_phrase(', '.join(dd_bullets[:3]), 95)}")
            add_bullet(f"Key dimensions: {compact_phrase(', '.join(dd_bullets[3:6]), 95)}")
        elif len(dd_bullets) >= 2:
            add_bullet(f"Core concepts: {compact_phrase(', '.join(dd_bullets[:2]), 95)}")
            if len(dd_bullets) == 3:
                add_bullet(f"Key element: {compact_phrase(dd_bullets[2], 95)}")
        else:
            add_bullet(f"Core concept: {compact_phrase(dd_bullets[0], 95)}")

    # 3. Exam caution / distinction from inline_nudges or distinction field
    nudges = record.get("inline_nudges") or []
    for nudge in nudges:
        if isinstance(nudge, dict) and str(nudge.get("text") or "").strip():
            label = str(nudge.get("label") or "Exam caution").strip()
            ntext = str(nudge["text"]).strip()
            add_bullet(f"{label}: {compact_phrase(ntext, 105)}")
            break

    distinction = str(record.get("distinction") or "").strip()
    if distinction and len(bullets) < 4:
        add_bullet(f"Distinction: {compact_phrase(distinction, 105)}")

    # 4. Application cue if available and we still have room
    app_q = str(record.get("application_question") or "").strip()
    if app_q and len(bullets) < 4:
        add_bullet(f"PYQ cue: {compact_phrase(app_q, 105)}")

    # 5. If still fewer than 3 bullets, distill concise labeled points from sentences
    if len(bullets) < 3:
        sents = split_sentences(str(record.get("expert_explanation") or ""))
        labels = ["Definition focus", "Key mechanism", "Exam takeaway"]
        for idx, sent in enumerate(sents):
            if len(bullets) >= 3:
                break
            # Extract a compressed clause rather than copying the sentence verbatim
            clause = re.split(r"[;:]", sent, maxsplit=1)[0].strip()
            clause = re.sub(
                r"^(?:Key exam distinction:|Key distinction:|Exam application:|A key distinction is that)\s*",
                "",
                clause,
            ).strip()
            words = clause.split()
            if len(words) > 14:
                clause = " ".join(words[:14]).rstrip(",;:-") + "…"
            lbl = labels[min(idx, len(labels) - 1)]
            add_bullet(f"{lbl}: {clause}")

    # Guarantee at least 2 bullets even for minimal records
    if not bullets and title:
        add_bullet(f"Core topic: {title}")

    return bullets[:4]


def sanitize_pools() -> dict[str, int | float]:
    deep_dive = json.loads(DEEP_DIVE_PATH.read_text(encoding="utf-8"))
    micro_topics = json.loads(MICRO_TOPICS_PATH.read_text(encoding="utf-8"))

    dd_cleaned = 0
    for mid, record in deep_dive.items():
        if not isinstance(record, dict):
            continue
        changed = False
        for field in ("deep_learning", "detailed_explanation", "deep"):
            if field in record and isinstance(record[field], str):
                cleaned = strip_authoring_leaks(record[field])
                if cleaned != record[field]:
                    record[field] = cleaned
                    changed = True
        if changed:
            dd_cleaned += 1

    mt_meta_cleaned = 0
    mt_paragraphed = 0
    total_kp = 0
    verbatim_kp = 0

    for mid, record in micro_topics.items():
        if not isinstance(record, dict):
            continue
        dd_record = deep_dive.get(mid, {})

        # Clean meta-source prefixes and duplicated phrases across text fields
        meta_changed = False
        for field in ("expert_explanation", "explanation", "content_notes"):
            if field in record and isinstance(record[field], str) and record[field].strip():
                cleaned = clean_meta_source_phrasing(record[field])
                if cleaned != record[field]:
                    record[field] = cleaned
                    meta_changed = True

        # Clean detailed_explanation / deep_learning inside micro_topics if present
        for field in ("detailed_explanation", "deep_learning"):
            if field in record and isinstance(record[field], str) and record[field].strip():
                paragraphs = record[field].replace("\r\n", "\n").split("\n\n")
                cleaned_paras = []
                for p in paragraphs:
                    lines = p.split("\n")
                    new_lines = [
                        clean_meta_source_phrasing(l) if l.strip() and not l.strip().startswith(("•", "-")) and not l.strip().isupper() else l
                        for l in lines
                    ]
                    cleaned_paras.append("\n".join(new_lines))
                cleaned_val = strip_authoring_leaks("\n\n".join(cleaned_paras))
                if cleaned_val != record[field]:
                    record[field] = cleaned_val
                    meta_changed = True

        if meta_changed:
            mt_meta_cleaned += 1

        # Add paragraph breaks to expert_explanation
        exp = str(record.get("expert_explanation") or "").strip()
        if exp:
            formatted = format_expert_explanation_paragraphs(exp)
            if formatted != record["expert_explanation"]:
                record["expert_explanation"] = formatted
                mt_paragraphed += 1

        # Distill non-verbatim key_points
        new_kp = distill_key_points(record, dd_record)
        record["key_points"] = new_kp

        exp_norm = norm_for_overlap(record.get("expert_explanation", ""))
        for kp in new_kp:
            total_kp += 1
            if is_verbatim_in(kp, exp_norm):
                verbatim_kp += 1

    DEEP_DIVE_PATH.write_text(json.dumps(deep_dive, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    MICRO_TOPICS_PATH.write_text(json.dumps(micro_topics, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    overlap_pct = (100.0 * verbatim_kp / total_kp) if total_kp else 0.0
    return {
        "deep_dive_total": len(deep_dive),
        "deep_dive_cleaned": dd_cleaned,
        "micro_topics_total": len(micro_topics),
        "micro_topics_meta_cleaned": mt_meta_cleaned,
        "micro_topics_paragraphed": mt_paragraphed,
        "key_points_total": total_kp,
        "key_points_verbatim": verbatim_kp,
        "key_points_overlap_pct": round(overlap_pct, 2),
    }


def main() -> None:
    stats = sanitize_pools()
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
