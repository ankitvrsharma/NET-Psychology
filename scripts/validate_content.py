import json
import sys
from pathlib import Path

def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))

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

write_counts = "--write-counts" in sys.argv[1:]

syllabus=load("data/syllabus-index.json")
assert isinstance(syllabus,dict) and isinstance(syllabus.get("units"),list), "syllabus-index.json: invalid units structure"

canonical={}
for unit in syllabus["units"]:
    for topic in unit.get("topics",[]):
        for micro in topic.get("microtopics",[]):
            key=f"{unit['id']}-{topic['id']}-{micro['id']}"
            canonical[key]=micro.get("title","")

pool_paths={
    "microtopics":"content/microtopics/micro_topics.json",
    "deepDive":"content/deep-dive/deep_dive.json",
    "activeRecall":"content/active-recall/active_recall.json",
    "revisionGuidance":"content/revision/revision_guidance.json",
    "practice":"content/practice/practice_mcqs.json",
}
for name,path in pool_paths.items():
    pool=load(path)
    if name=="practice" and not pool:
        # Topic-wise generated practice is a future content layer. An empty pool is valid
        # until the first audited Practice package is published.
        print("practice: 0 entries; empty pool accepted until Practice content is published")
        continue
    missing=[k for k in canonical if k not in pool]
    extra=[k for k in pool if k not in canonical]
    mismatched=[k for k in canonical if k in pool and str(pool[k].get("title",""))!=str(canonical[k])]
    assert not missing and not extra and not mismatched, f"{name}: missing={len(missing)} extra={len(extra)} title_mismatches={len(mismatched)}"
    print(f"{name}: {len(pool)} entries; OK")

quick=load("content/quick-learn/quick_cards.json")
quick_micro_ids={f"{v.get('unit')}-{v.get('topic')}-{v.get('micro')}" for v in quick.values()}
stale_quick=[k for k in quick_micro_ids if k not in canonical]
print(f"quickLearn: {len(quick)} cards covering {len(quick_micro_ids)} micro-topics; stale/non-canonical references: {len(stale_quick)}")

practice=load("content/practice/practice_mcqs.json")
assert isinstance(practice,dict), "practice_mcqs.json: expected object/map"
practice_missing=[k for k in practice if k not in canonical]
assert not practice_missing, f"practice: non-canonical micro-topic IDs: {len(practice_missing)}"
for mid,item in practice.items():
    assert str(item.get("id",""))==mid+"P", f"practice: invalid component id for {mid}"
    assert str(item.get("microtopic_id",""))==mid, f"practice: invalid microtopic_id for {mid}"
    for q in item.get("questions",[]):
        assert isinstance(q,dict) and str(q.get("question","")).strip(), f"practice {mid}: missing question"
        assert isinstance(q.get("options"),list) and len(q["options"])>=2, f"practice {mid}: invalid options"
        assert str(q.get("correct_answer","")).strip(), f"practice {mid}: missing correct answer"
        assert str(q.get("explanation","")).strip(), f"practice {mid}: missing explanation"
print(f"Practice packages: {len(practice)}; OK")

questions_raw=load("content/questions/questions.json")
questions=questions_raw if isinstance(questions_raw,list) else [*questions_raw.get("pyq",[]),*questions_raw.get("practice",[])]
assert questions, "questions.json: empty question pool"
ids=[q.get("id") for q in questions]
assert all(ids), "questions: missing question id"
assert len(ids)==len(set(ids)), "questions: duplicate question ids"
assert all(isinstance(q.get("options"),list) and len(q["options"])==4 for q in questions), "questions: invalid options"
assert all(isinstance(q.get("answer"),int) and 0<=q["answer"]<4 for q in questions), "questions: invalid answer indexes"

bad_mapping=[]
for q in questions:
    key=(q.get("unit"),q.get("topic"),q.get("micro"))
    if any(v is not None for v in key):
        expected=f"{key[0]}-{key[1]}-{key[2]}"
        if expected not in canonical:
            bad_mapping.append(q["id"])

unmapped=sum(any(q.get(k) is None for k in ("unit","topic","micro")) for q in questions)
missing_explanations=sum(not str(q.get("explanation","")).strip() for q in questions)
print(f"Canonical micro-topics: {len(canonical)}")
print(f"Questions: {len(questions)}")
print(f"Unmapped questions: {unmapped}")
print(f"Non-canonical question mappings: {len(bad_mapping)}")
print(f"Missing question explanations: {missing_explanations}")
assert missing_explanations == 0, "questions: missing explanations"

expected_counts = compute_question_counts(questions_raw)
counts_path = Path("data/question-counts.json")
if write_counts:
    counts_path.write_text(json.dumps(expected_counts, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {counts_path} with {len(expected_counts)} mapped micro-topics")
assert counts_path.exists(), "data/question-counts.json is missing; run python scripts/validate_content.py --write-counts"
actual_counts = load(counts_path)
assert actual_counts == expected_counts, "data/question-counts.json is out of sync with content/questions/questions.json; run python scripts/validate_content.py --write-counts"
print(f"Question counts: {len(actual_counts)} mapped micro-topics; OK")
