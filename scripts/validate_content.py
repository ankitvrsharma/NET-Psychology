import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEDGER_PATH = ROOT / "data/pyq-answer-key-ledger.json"
WORKBOOK_PATH = ROOT / "telegram-quiz/data/question_bank.xlsx"
EXPLANATION_PREFIX_RE = re.compile(r"^\s*Correct answer:\s*([A-Da-d])(?:[.)]|\b)(.*)$", re.DOTALL)


def load(path):
    p = Path(path)
    if not p.is_absolute():
        p = ROOT / p
    return json.loads(p.read_text(encoding="utf-8"))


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
        letter = match.group(1).upper()
        expected_letter = "ABCD"[ans]
        if letter != expected_letter:
            errors.append(f"{qid}: explanation prefix 'Correct answer: {letter}.' disagrees with answer {expected_letter} ({ans})")
            continue
        # Also detect parroted wrong-option text immediately following the prefix.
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


def validate_all():
    syllabus = load("data/syllabus-index.json")
    assert isinstance(syllabus, dict) and isinstance(syllabus.get("units"), list), "syllabus-index.json: invalid units structure"

    canonical = {}
    for unit in syllabus["units"]:
        for topic in unit.get("topics", []):
            for micro in topic.get("microtopics", []):
                key = f"{unit['id']}-{topic['id']}-{micro['id']}"
                canonical[key] = micro.get("title", "")

    pool_paths = {
        "microtopics": "content/microtopics/micro_topics.json",
        "deepDive": "content/deep-dive/deep_dive.json",
        "activeRecall": "content/active-recall/active_recall.json",
        "revisionGuidance": "content/revision/revision_guidance.json",
        "practice": "content/practice/practice_mcqs.json",
    }
    for name, path in pool_paths.items():
        pool = load(path)
        if name == "practice" and not pool:
            # Topic-wise generated practice is a future content layer. An empty pool is valid
            # until the first audited Practice package is published.
            print("practice: 0 entries; empty pool accepted until Practice content is published")
            continue
        missing = [k for k in canonical if k not in pool]
        extra = [k for k in pool if k not in canonical]
        mismatched = [k for k in canonical if k in pool and str(pool[k].get("title", "")) != str(canonical[k])]
        assert not missing and not extra and not mismatched, f"{name}: missing={len(missing)} extra={len(extra)} title_mismatches={len(mismatched)}"
        print(f"{name}: {len(pool)} entries; OK")

    quick = load("content/quick-learn/quick_cards.json")
    quick_micro_ids = {f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values()}
    stale_quick = [k for k in quick_micro_ids if k not in canonical]
    print(f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)} micro-topics; stale/non-canonical references: {len(stale_quick)}")

    practice = load("content/practice/practice_mcqs.json")
    assert isinstance(practice, dict), "practice_mcqs.json: expected object/map"
    practice_missing = [k for k in practice if k not in canonical]
    assert not practice_missing, f"practice: non-canonical micro-topic IDs: {len(practice_missing)}"
    for mid, item in practice.items():
        assert str(item.get("id", "")) == mid + "P", f"practice: invalid component id for {mid}"
        assert str(item.get("microtopic_id", "")) == mid, f"practice: invalid microtopic_id for {mid}"
        for q in item.get("questions", []):
            assert isinstance(q, dict) and str(q.get("question", "")).strip(), f"practice {mid}: missing question"
            assert isinstance(q.get("options"), list) and len(q["options"]) >= 2, f"practice {mid}: invalid options"
            assert str(q.get("correct_answer", "")).strip(), f"practice {mid}: missing correct answer"
            assert str(q.get("explanation", "")).strip(), f"practice {mid}: missing explanation"
    print(f"Practice packages: {len(practice)}; OK")

    qstore = load("content/questions/questions.json")
    pyq_questions = qstore if isinstance(qstore, list) else list(qstore.get("pyq", []))
    questions = qstore if isinstance(qstore, list) else [*qstore.get("pyq", []), *qstore.get("practice", [])]
    assert questions, "questions.json: empty question pool"
    ids = [q.get("id") for q in questions]
    assert all(ids), "questions: missing question id"
    assert len(ids) == len(set(ids)), "questions: duplicate question ids"
    assert all(isinstance(q.get("options"), list) and len(q["options"]) == 4 for q in questions), "questions: invalid options"
    assert all(isinstance(q.get("answer"), int) and 0 <= q["answer"] < 4 for q in questions), "questions: invalid answer indexes"

    bad_mapping = []
    for q in questions:
        key = (q.get("unit"), q.get("topic"), q.get("micro"))
        if any(v is not None for v in key):
            expected = f"{key[0]}-{key[1]}-{key[2]}"
            if expected not in canonical:
                bad_mapping.append(q["id"])

    unmapped = sum(any(q.get(k) is None for k in ("unit", "topic", "micro")) for q in questions)
    missing_explanations = sum(not str(q.get("explanation", "")).strip() for q in questions)
    print(f"Canonical micro-topics: {len(canonical)}")
    print(f"Questions: {len(questions)}")
    print(f"Unmapped questions: {unmapped}")
    print(f"Non-canonical question mappings: {len(bad_mapping)}")
    print(f"Missing question explanations: {missing_explanations}")
    assert missing_explanations == 0, "questions: missing explanations"

    # Cross-store PYQ answer-key parity and explanation consistency checks
    assert LEDGER_PATH.exists(), f"Missing canonical answer-key ledger: {LEDGER_PATH}"
    ledger = load(LEDGER_PATH)
    workbook_answers = load_workbook_pyq_answers(WORKBOOK_PATH)
    parity_errors = check_pyq_answer_key_parity(pyq_questions, ledger, workbook_answers)
    assert not parity_errors, f"PYQ answer-key parity failed ({len(parity_errors)} issue(s)): " + "; ".join(parity_errors[:10])
    print(f"PYQ answer-key ledger & workbook parity: {len(pyq_questions)} PYQs; 0 conflicts; OK")

    explanation_errors = check_explanation_consistency(questions)
    assert not explanation_errors, f"Explanation consistency failed ({len(explanation_errors)} issue(s)): " + "; ".join(explanation_errors[:10])
    print(f"Explanation prefix consistency: {len(questions)} questions; OK")


if __name__ == "__main__":
    validate_all()

