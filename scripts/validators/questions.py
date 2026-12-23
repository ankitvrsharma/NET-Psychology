"""Question bank, PYQ remediation, explanation consistency, and answer-key parity validators."""
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts import clean_pyq_bank as cpb

LEDGER_PATH = ROOT / "data/pyq-answer-key-ledger.json"
WORKBOOK_PATH = ROOT / "telegram-quiz/data/question_bank.xlsx"
EXPLANATION_PREFIX_RE = re.compile(r"^\s*Correct answer:\s*([A-Da-d])(?:[.)]|\b)(.*)$", re.DOTALL)


def question_category(q, fallback=""):
    raw = str(q.get("questionCategory") or q.get("type") or fallback).strip().lower()
    if raw == "pyq" or "previous year" in raw or "previous-year" in raw:
        return "pyq"
    if raw in ("mcq", "practice", "practice mcq"):
        return "mcq"
    return fallback


def compute_question_counts(questions_raw):
    counts = {}
    if isinstance(questions_raw, list):
        tagged = [(q, question_category(q)) for q in questions_raw]
    else:
        tagged = [
            *[(q, "pyq") for q in questions_raw.get("pyq", [])],
            *[(q, "mcq") for q in questions_raw.get("practice", [])],
        ]
    for q, cat in tagged:
        unit, topic, micro = q.get("unit"), q.get("topic"), q.get("micro")
        if unit is None or topic is None or micro is None:
            continue
        k = f"{unit}-{topic}-{micro}"
        entry = counts.setdefault(k, {"pyq": 0, "mcq": 0, "total": 0})
        if cat == "pyq":
            entry["pyq"] += 1
        elif cat == "mcq":
            entry["mcq"] += 1
        entry["total"] += 1

    def sort_key(item):
        parts = item[0].split("-")
        return tuple(int(p) if p.isdigit() else p for p in parts)

    return dict(sorted(counts.items(), key=sort_key))


def validate_questions(questions, canonical):
    errors = []
    if not questions:
        errors.append("questions.json: empty question pool")
        return errors, {"unmapped": 0, "bad_mapping": 0, "quarantined": 0, "boilerplate": 0, "verified": 0}

    ids = [q.get("id") for q in questions]
    if not all(ids):
        errors.append("questions: missing question id")
    if len(ids) != len(set(ids)):
        errors.append("questions: duplicate question ids")

    bad_mapping = []
    unmapped = 0
    quarantined = 0
    boilerplate = 0
    verified = 0

    for q in questions:
        qid = str(q.get("id", "<missing>"))
        stem = str(q.get("question", "")).strip()
        opts = q.get("options")
        ans = q.get("answer")
        expl = str(q.get("explanation", "")).strip()
        passage = str(q.get("passage", "")).strip()
        is_quarantined = bool(q.get("quarantined"))

        if not stem:
            errors.append(f"{qid}: empty question stem")
        if not isinstance(opts, list) or len(opts) != 4 or any(not str(o).strip() for o in opts):
            errors.append(f"{qid}: invalid or empty options")
            opts = opts if isinstance(opts, list) else []
        if not isinstance(ans, int) or isinstance(ans, bool) or not (0 <= ans < 4):
            errors.append(f"{qid}: invalid answer index {ans!r}")
        if not expl:
            errors.append(f"{qid}: missing explanation")

        # PDF headers, CTAs, leaked passages, and OCR hyphen splits
        for field_name, value in (
            ("question", stem),
            ("passage", passage),
            ("explanation", expl),
            *[(f"options[{i}]", str(o)) for i, o in enumerate(opts)],
        ):
            if not value:
                continue
            if cpb.PDF_HEADER_RE.search(value) or cpb.CTA_RE.search(value):
                errors.append(f"{qid}.{field_name}: contains PDF header or CTA artifact")
            if field_name != "passage" and cpb.LEAKED_PASSAGE_RE.search(value):
                errors.append(f"{qid}.{field_name}: contains leaked passage tail")
            if cpb.OCR_HYPHEN_SPLIT_RE.search(value):
                errors.append(f"{qid}.{field_name}: contains OCR hyphen-split word")

        if is_quarantined:
            quarantined += 1
            if not str(q.get("quarantine_reason", "")).strip():
                errors.append(f"{qid}: quarantined item must specify quarantine_reason")
        else:
            norm_opts = [re.sub(r"\s+", " ", str(o)).strip().lower() for o in opts]
            if len(norm_opts) == 4 and len(set(norm_opts)) < 4:
                errors.append(f"{qid}: duplicate options detected")
            if (
                qid not in cpb.SELF_CONTAINED_ABOVE_IDS
                and cpb.ABOVE_PASSAGE_REF_RE.search(stem)
                and not passage
            ):
                errors.append(f"{qid}: stem references an above passage/study without a populated passage field")

        status = q.get("explanation_status")
        if status is not None:
            if status not in ("boilerplate", "verified"):
                errors.append(f"{qid}: invalid explanation_status {status!r}")
            elif status == "boilerplate":
                boilerplate += 1
            elif status == "verified":
                verified += 1
                if cpb.is_boilerplate_explanation(expl):
                    errors.append(
                        f"{qid}: explanation_status is 'verified' but explanation matches a boilerplate template"
                    )
        elif cpb.is_boilerplate_explanation(expl):
            errors.append(f"{qid}: boilerplate explanation is missing explanation_status='boilerplate'")

        key = (q.get("unit"), q.get("topic"), q.get("micro"))
        if any(v is not None for v in key):
            expected = f"{key[0]}-{key[1]}-{key[2]}"
            if expected not in canonical:
                bad_mapping.append(qid)
        else:
            unmapped += 1

    return errors, {
        "unmapped": unmapped,
        "bad_mapping": len(bad_mapping),
        "quarantined": quarantined,
        "boilerplate": boilerplate,
        "verified": verified,
    }


def parse_answer_token(raw):
    text = str(raw or "").strip().upper()
    match = re.fullmatch(r"(?:OPTION\s*)?([ABCD1234])(?:[.)])?", text)
    if not match:
        return None
    token = match.group(1)
    return "ABCD".index(token) if token in "ABCD" else int(token) - 1


def _col_index(cell_ref):
    match = re.match(r"([A-Z]+)", cell_ref or "")
    if not match:
        return 0
    idx = 0
    for ch in match.group(1):
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def load_workbook_pyq_answers(workbook_path=WORKBOOK_PATH):
    """Parse Paper II PYQ answer keys from an XLSX workbook using Python stdlib only."""
    workbook_path = Path(workbook_path)
    assert workbook_path.exists(), f"Missing workbook: {workbook_path}"
    ns = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(workbook_path, "r") as zf:
        names = set(zf.namelist())
        wb_xml = ET.fromstring(zf.read("xl/workbook.xml"))
        rels_xml = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map = {el.attrib["Id"]: el.attrib["Target"] for el in rels_xml}
        sheets = []
        for sheet in wb_xml.findall(".//main:sheet", ns):
            rid = sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
            sheets.append((sheet.attrib["name"], rel_map[rid]))
        assert sheets, "question_bank.xlsx: workbook has no worksheets"
        target = dict(sheets).get("Question Bank", sheets[0][1]).lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target

        shared_strings = []
        if "xl/sharedStrings.xml" in names:
            sst_xml = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sst_xml.findall("main:si", ns):
                shared_strings.append(
                    "".join(t.text or "" for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t"))
                )

        sheet_xml = ET.fromstring(zf.read(target))
        rows = []
        for row_el in sheet_xml.findall(".//main:sheetData/main:row", ns):
            row_cells = {}
            for cell in row_el.findall("main:c", ns):
                idx = _col_index(cell.attrib.get("r", ""))
                cell_type = cell.attrib.get("t")
                v_el = cell.find("main:v", ns)
                is_el = cell.find("main:is", ns)
                if cell_type == "s" and v_el is not None and v_el.text is not None:
                    val = shared_strings[int(v_el.text)]
                elif cell_type == "inlineStr" and is_el is not None:
                    val = "".join(
                        t.text or "" for t in is_el.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                    )
                elif v_el is not None and v_el.text is not None:
                    val = v_el.text
                else:
                    val = ""
                row_cells[idx] = val
            if row_cells:
                max_idx = max(row_cells)
                rows.append([row_cells.get(i, "") for i in range(max_idx + 1)])

    assert rows, "question_bank.xlsx: worksheet is empty"
    headers = [str(v).strip() for v in rows[0]]
    paper2 = {}
    for vals in rows[1:]:
        item = dict(zip(headers, vals + [""] * max(0, len(headers) - len(vals))))
        session = re.sub(r"\s+", " ", str(item.get("Exam Session") or item.get("Exam Cycle / Session") or "").strip())
        paper = str(item.get("Paper") or "").strip()
        qno_raw = str(item.get("Q No.") or item.get("Question No.") or item.get("Question Number") or "").strip()
        try:
            qno = str(int(float(qno_raw)))
        except (TypeError, ValueError):
            qno = qno_raw
        ans_raw = str(item.get("Correct Option") or item.get("Answer (as printed in PDF)") or item.get("Answer") or "").strip()
        if paper == "Paper II" and session and qno:
            paper2[(session, qno)] = {
                "answer": parse_answer_token(ans_raw),
                "raw": ans_raw,
            }
    return paper2


def _norm_text(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def check_explanation_consistency(questions):
    """Return errors when an explanation's 'Correct answer: <letter>.' prefix disagrees with options[answer]."""
    errors = []
    for q in questions:
        qid = q.get("id", "<unknown>")
        ans = q.get("answer")
        options = q.get("options") or []
        exp = str(q.get("explanation") or "")
        match = EXPLANATION_PREFIX_RE.match(exp)
        if not match:
            continue
        if not isinstance(ans, int) or not (0 <= ans < 4):
            continue
        letter = match.group(1).upper()
        expected_letter = "ABCD"[ans]
        if letter != expected_letter:
            errors.append(
                f"{qid}: explanation prefix 'Correct answer: {letter}.' disagrees with answer {expected_letter} ({ans})"
            )
            continue
        tail_norm = _norm_text(match.group(2)[:240])
        if isinstance(options, list) and len(options) == 4:
            correct_norm = _norm_text(options[ans])
            if correct_norm and not tail_norm.startswith(correct_norm[:40]):
                for idx, opt in enumerate(options):
                    if idx == ans:
                        continue
                    other_norm = _norm_text(opt)
                    if other_norm and len(other_norm) >= 12 and tail_norm.startswith(other_norm[:40]):
                        errors.append(
                            f"{qid}: explanation prefix text matches option {'ABCD'[idx]} instead of verified option {expected_letter}"
                        )
                        break
    return errors


def check_pyq_answer_key_parity(pyq_questions, ledger, workbook_answers):
    """Verify 3-way answer-key parity across questions.json, ledger, and question_bank.xlsx."""
    errors = []
    if not isinstance(ledger, dict) or not isinstance(ledger.get("entries"), dict):
        return ["pyq-answer-key-ledger.json: invalid structure (expected object with 'entries' map)"]
    entries = ledger["entries"]
    pyq_ids = {str(q.get("id")) for q in pyq_questions}
    ledger_ids = set(entries.keys())
    missing_in_ledger = sorted(pyq_ids - ledger_ids)
    extra_in_ledger = sorted(ledger_ids - pyq_ids)
    if missing_in_ledger:
        errors.append(f"ledger missing {len(missing_in_ledger)} PYQ(s): {missing_in_ledger[:5]}")
    if extra_in_ledger:
        errors.append(f"ledger has {len(extra_in_ledger)} unknown PYQ(s): {extra_in_ledger[:5]}")

    for q in pyq_questions:
        qid = str(q.get("id"))
        q_ans = q.get("answer")
        entry = entries.get(qid)
        if not isinstance(entry, dict):
            continue
        l_ans = entry.get("answer")
        l_letter = entry.get("answer_letter")
        if not isinstance(l_ans, int) or not (0 <= l_ans < 4):
            errors.append(f"{qid}: invalid ledger answer {l_ans!r}")
            continue
        if l_letter != "ABCD"[l_ans]:
            errors.append(f"{qid}: ledger answer_letter {l_letter!r} does not match answer {l_ans}")
        if not str(entry.get("provenance") or "").strip():
            errors.append(f"{qid}: ledger entry missing provenance")
        if str(entry.get("verification_status") or "").strip() not in {"verified", "reconciled"}:
            errors.append(f"{qid}: ledger entry has invalid verification_status {entry.get('verification_status')!r}")
        if q_ans != l_ans:
            errors.append(f"{qid}: questions.json answer {q_ans} ({'ABCD'[q_ans]}) != ledger answer {l_ans} ({'ABCD'[l_ans]})")

        wb_key = (str(q.get("session") or "").strip(), str(q.get("question_number")))
        wb_row = workbook_answers.get(wb_key)
        if not wb_row:
            errors.append(f"{qid}: missing Paper II row in question_bank.xlsx for {wb_key}")
        elif wb_row["answer"] != l_ans:
            errors.append(
                f"{qid}: question_bank.xlsx answer {wb_row['raw']!r} ({wb_row['answer']}) != ledger answer {l_ans} ({'ABCD'[l_ans]})"
            )
    return errors
