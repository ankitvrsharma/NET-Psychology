#!/usr/bin/env python3
"""Validate ChatGPT output for the selected repository-only content operation."""
from pathlib import Path
import json, sys, re

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import source_to_content as stc
import validate_content as vc

RESPONSE=ROOT/"content-staging/chatgpt-response.json"
APPROVED=ROOT/"content-staging/canonical-content-approved.json"
REPORT=ROOT/"content-staging/chatgpt-import-report.json"
REQUEST=ROOT/"data/content-generation-request.json"
VERIFICATION=ROOT/"data/verification-state.json"
LEDGER=ROOT/"data/pyq-answer-key-ledger.json"
EXPLANATION_PREFIX_RE=re.compile(r"^\s*Correct answer:\s*([A-Da-d])(?:[.)]|\b)")
VERIFY_KEYS={"microtopic":"microtopics","deep_dive":"deepDive","active_recall":"activeRecall","revision":"revision","practice":"practice"}
PACKAGE_OPS={"package_rewrite","unit_rewrite"}

def fail(message): raise SystemExit("ChatGPT response rejected: "+message)
def published(mid):
    micro=stc.load(stc.MICRO).get(mid,{})
    deep=stc.load(ROOT/"content/deep-dive/deep_dive.json").get(mid,{})
    recall=stc.load(ROOT/"content/active-recall/active_recall.json").get(mid,{})
    revision=stc.load(stc.REVISION).get(mid,{})
    p=ROOT/"content/practice/practice_mcqs.json"
    practice=stc.load(p).get(mid,{}) if p.exists() else {}
    return {"microtopic":{"core_explanation":micro.get("expert_explanation",""),"cross_references":micro.get("cross_references") or []},
      "deep_dive":{"detailed_explanation":deep.get("detailed_explanation","")},
      "active_recall":{"recall_prompts":recall.get("prompts") or []},
      "revision":{"revision_guidance":{k:revision.get(k,"") for k in ("recall_before_review","self_check","weak_point_prompt","rating_instruction")}},
      "practice":{"practice_mcqs":practice.get("questions") or []}}

def normalize_space(value): return re.sub(r"\s+"," ",str(value or "")).strip()
def records_in(store,group):
    if isinstance(store,list): return store
    rows=store.get(group,[]) if isinstance(store,dict) else []
    return rows if isinstance(rows,list) else []
def find_record(rows,rid):
    return next((x for x in rows if isinstance(x,dict) and str(x.get("id",""))==str(rid)),None)

def validate_package_response(raw,request,refs,verification):
    packages=raw.get("packages") if isinstance(raw,dict) else raw
    response_targets={str(x).strip() for x in raw.get("target_microtopics",[]) if str(x).strip()} if isinstance(raw,dict) else set()
    request_targets={str(x).strip() for x in request.get("target_microtopics",[]) if str(x).strip()}
    requested=request_targets or response_targets
    statuses=verification.get("items") or {}
    required={"microtopic_id","core_explanation","detailed_explanation","recall_prompts","cross_references","revision_guidance","practice_mcqs"}
    if not isinstance(packages,list) or not packages: fail("response must contain a non-empty packages array")
    seen=set(); errors=[]; cleaned=[]
    if request_targets and response_targets!=request_targets:
        errors.append("response target_microtopics must exactly match the IDs requested in Admin")
    for index,g in enumerate(packages):
        label=f"package[{index}]"
        if not isinstance(g,dict): errors.append(label+" must be an object"); continue
        missing=required-set(g)
        if missing: errors.append(label+" missing keys: "+", ".join(sorted(missing))); continue
        mid=str(g.get("microtopic_id","")).strip()
        if mid not in refs: errors.append(label+" has unknown canonical microtopic_id "+repr(mid)); continue
        if requested and "__ALL__" not in requested and mid not in requested: errors.append(label+" targets unrequested topic "+mid); continue
        if mid in seen: errors.append("duplicate package for "+mid); continue
        seen.add(mid)
        if not isinstance(g.get("core_explanation"),str) or len(g["core_explanation"].strip())<120: errors.append(mid+": core_explanation must be at least 120 characters")
        if not isinstance(g.get("detailed_explanation"),str) or len(g["detailed_explanation"].strip())<120: errors.append(mid+": detailed_explanation must be at least 120 characters")
        if not isinstance(g.get("recall_prompts"),list) or not g["recall_prompts"]: errors.append(mid+": recall_prompts must be non-empty")
        else:
            for j,p in enumerate(g["recall_prompts"]):
                if not isinstance(p,dict) or not all(isinstance(p.get(k),str) and p[k].strip() for k in ("type","prompt","answer")): errors.append(f"{mid}: recall_prompts[{j}] needs type, prompt and answer")
        if not isinstance(g.get("cross_references"),list): errors.append(mid+": cross_references must be an array")
        else:
            for j,x in enumerate(g["cross_references"]):
                if not isinstance(x,dict) or not all(isinstance(x.get(k),str) and x[k].strip() for k in ("id","relationship","reason")): errors.append(f"{mid}: cross_references[{j}] needs id, relationship and reason")
                elif x["id"] not in refs or x["id"]==mid: errors.append(f"{mid}: invalid/self cross-reference {x.get('id')}")
        rg=g.get("revision_guidance")
        if not isinstance(rg,dict) or not all(isinstance(rg.get(k),str) and rg[k].strip() for k in ("recall_before_review","self_check","weak_point_prompt","rating_instruction")): errors.append(mid+": revision_guidance needs all four fields")
        qs=g.get("practice_mcqs")
        if not isinstance(qs,list) or not qs: errors.append(mid+": practice_mcqs must be non-empty")
        else:
            qids=set()
            for j,q in enumerate(qs):
                if not isinstance(q,dict) or not all(isinstance(q.get(k),str) and q[k].strip() for k in ("id","question","correct_answer","explanation")) or not isinstance(q.get("options"),list) or len(q["options"])!=4 or not all(isinstance(o,str) and o.strip() for o in q["options"]):
                    errors.append(f"{mid}: practice_mcqs[{j}] needs ID, question, four options, correct answer and explanation"); continue
                if q["id"] in qids: errors.append(f"{mid}: duplicate MCQ ID {q['id']}")
                qids.add(q["id"])
                if q["correct_answer"] not in q["options"]: errors.append(f"{mid}: MCQ {q['id']} correct answer must match an option exactly")
        current=published(mid)
        for component,key in VERIFY_KEYS.items():
            if str((statuses.get(key) or {}).get(mid,""))!="EXPERT VERIFIED": continue
            proposed={"microtopic":{"core_explanation":g.get("core_explanation"),"cross_references":g.get("cross_references")},
              "deep_dive":{"detailed_explanation":g.get("detailed_explanation")},"active_recall":{"recall_prompts":g.get("recall_prompts")},
              "revision":{"revision_guidance":g.get("revision_guidance")},"practice":{"practice_mcqs":g.get("practice_mcqs")}}[component]
            if proposed!=current[component]: errors.append(f"{mid}: {component} is EXPERT VERIFIED and must be preserved exactly")
        extra=set(g)-required
        if extra: errors.append(label+" has unsupported keys: "+", ".join(sorted(extra)))
        cleaned.append(g)
    if requested and "__ALL__" not in requested and requested-seen: errors.append("missing requested packages: "+", ".join(sorted(requested-seen)))
    if cleaned:
        canonical_titles={mid:str(ref.get("title","")) for mid,ref in refs.items()}
        canonical_meta={
            mid:{
                "id":mid,
                "title":str(ref.get("title","")),
                "topic_title":str(ref.get("topic_title","")),
                "unit_title":str(ref.get("unit_title","")),
            }
            for mid,ref in refs.items()
        }
        existing_micro=stc.load(stc.MICRO) if stc.MICRO.exists() else {}
        existing_deep=stc.load(ROOT/"content/deep-dive/deep_dive.json") if (ROOT/"content/deep-dive/deep_dive.json").exists() else {}
        merged_micro={k:v for k,v in existing_micro.items() if isinstance(v,dict)} if isinstance(existing_micro,dict) else {}
        merged_deep={k:v for k,v in existing_deep.items() if isinstance(v,dict)} if isinstance(existing_deep,dict) else {}
        incoming_micro={}
        incoming_recall={}
        incoming_revision={}
        for g in cleaned:
            mid=str(g["microtopic_id"]).strip()
            incoming_micro[mid]={"expert_explanation":g.get("core_explanation",""),"explanation":g.get("core_explanation","")}
            merged_micro[mid]=incoming_micro[mid]
            merged_deep[mid]={"detailed_explanation":g.get("detailed_explanation","")}
            incoming_recall[mid]={"prompts":g.get("recall_prompts") or []}
            rg=g.get("revision_guidance")
            if isinstance(rg,dict):
                incoming_revision[mid]=rg
        for err in vc.check_duplicate_explanations(merged_micro,"microtopics",field_names=("expert_explanation","explanation")):
            if any(mid in err for mid in seen):
                errors.append(err)
        for err in vc.check_duplicate_explanations(merged_deep,"deepDive",field_names=("detailed_explanation",)):
            if any(mid in err for mid in seen):
                errors.append(err)
        align_errors,_=vc.check_explanation_alignment(
            incoming_micro,canonical_meta,pool_name="microtopics",field_names=("expert_explanation","explanation"),strict_token_overlap=True
        )
        errors.extend(align_errors)
        errors.extend(vc.check_prompt_title_alignment(incoming_recall,"activeRecall",canonical_titles))
        errors.extend(vc.check_prompt_title_alignment(incoming_revision,"revisionGuidance",canonical_titles))
    return cleaned,errors

def load_ledger_entries():
    if not LEDGER.exists(): return {}
    data=stc.load(LEDGER)
    entries=data.get("entries") if isinstance(data,dict) else {}
    return entries if isinstance(entries,dict) else {}

def validate_record_updates(raw,operation,request):
    key="quick_cards" if operation=="quick_cards_rewrite" else "question_updates"
    updates=raw.get(key) if isinstance(raw,dict) else None
    if not isinstance(updates,list) or not updates: fail("response must contain a non-empty "+key+" array")
    quick_store=stc.load(stc.QUICK) if operation=="quick_cards_rewrite" else {}
    qstore=stc.load(stc.QUESTIONS) if operation!="quick_cards_rewrite" else {}
    canonical_titles={}
    if operation=="quick_cards_rewrite" and stc.SYLLABUS.exists():
        syllabus_raw=stc.load(stc.SYLLABUS)
        if isinstance(syllabus_raw,dict) and isinstance(syllabus_raw.get("units"),list):
            canonical_titles={mid:str(ref.get("title","")) for mid,ref in stc.canonical(syllabus_raw).items()}
    ledger_entries=load_ledger_entries() if operation=="pyq_key_correction" else {}
    group="pyq" if operation in {"pyq_improvement","pyq_key_correction"} else "practice"
    rows=list(quick_store.values()) if isinstance(quick_store,dict) else []
    if operation!="quick_cards_rewrite": rows=records_in(qstore,group)
    current_by_id={str(x.get("id","")):x for x in rows if isinstance(x,dict)}
    if operation=="quick_cards_rewrite" and isinstance(quick_store,dict):
        current_by_id={str(k):v for k,v in quick_store.items() if isinstance(v,dict)}
    requested={str(x) for x in request.get("target_microtopics",[]) if str(x)}
    requested_records={str(x) for x in request.get("target_record_ids",[]) if str(x)}
    target_unit=str(request.get("target_unit_id") or "")
    seen=set(); cleaned=[]; errors=[]
    for i,row in enumerate(updates):
        if not isinstance(row,dict) or not isinstance(row.get("id"),(str,int)) or not isinstance(row.get("updates"),dict):
            errors.append(f"{key}[{i}] must have an existing id and updates object"); continue
        rid=str(row["id"])
        if rid in seen: errors.append("duplicate update ID "+rid); continue
        seen.add(rid)
        current=current_by_id.get(rid)
        if not current: errors.append("unknown record ID "+rid); continue
        if requested_records and rid not in requested_records: errors.append("record ID "+rid+" was not requested"); continue
        if target_unit and str(current.get("unit",""))!=target_unit: errors.append("record ID "+rid+" is not mapped to selected unit "+target_unit); continue
        proposed=row["updates"]
        if not proposed: errors.append(rid+": updates cannot be empty"); continue
        if operation=="quick_cards_rewrite":
            text_fields={"title","front","back","question","content","answer","explanation","notes","summary","prompt","text"}
            for field,value in proposed.items():
                if field not in text_fields or field not in current: errors.append(f"{rid}: cannot update Quick Learn field {field}")
                elif not isinstance(value,str) or not value.strip(): errors.append(f"{rid}: {field} must be a non-empty string")
            mid=f"{current.get('unit')}-{current.get('topic')}-{current.get('micro')}"
            if mid in canonical_titles and "title" in proposed and isinstance(proposed.get("title"),str):
                if proposed["title"].strip()!=canonical_titles[mid]:
                    errors.append(f"{rid}: quick_card_title_mismatch: title {proposed['title']!r} must match canonical micro-topic title {canonical_titles[mid]!r}")
        else:
            allowed={"question","options","explanation"}
            if operation=="pyq_key_correction":
                allowed={"question","options","explanation","answer","ledger_citation"}
            for field in proposed:
                if field not in allowed: errors.append(f"{rid}: cannot update question field {field}")
            if "explanation" not in proposed or not isinstance(proposed.get("explanation"),str) or len(proposed["explanation"].strip())<60:
                errors.append(rid+": explanation must be substantive (at least 60 characters)")
            if "question" in proposed:
                if not isinstance(proposed["question"],str) or normalize_space(proposed["question"])!=normalize_space(current.get("question",current.get("q",""))):
                    errors.append(rid+": question wording may not change; only whitespace formatting is allowed")
            if "options" in proposed:
                old=current.get("options",current.get("o",[])); new=proposed["options"]
                if not isinstance(old,list) or not isinstance(new,list) or len(old)!=len(new) or any(normalize_space(a)!=normalize_space(b) for a,b in zip(old,new)):
                    errors.append(rid+": option wording/order may not change; only whitespace formatting is allowed")
            if operation=="pyq_key_correction" and "answer" in proposed:
                new_answer=proposed["answer"]
                citation=proposed.get("ledger_citation")
                entry=ledger_entries.get(rid)
                if not isinstance(new_answer,int) or isinstance(new_answer,bool) or not (0<=new_answer<4):
                    errors.append(f"{rid}: answer must be an integer between 0 and 3")
                elif not isinstance(entry,dict):
                    errors.append(f"{rid}: answer update requires an existing entry in data/pyq-answer-key-ledger.json")
                elif new_answer!=entry.get("answer"):
                    errors.append(f"{rid}: proposed answer {new_answer} does not match canonical ledger answer {entry.get('answer')}")
                elif not str(entry.get("provenance") or "").strip():
                    errors.append(f"{rid}: canonical ledger entry is missing provenance")
                else:
                    cited_prov=citation.get("provenance","") if isinstance(citation,dict) else str(citation or "")
                    if not cited_prov.strip() or cited_prov.strip()!=str(entry.get("provenance")).strip():
                        errors.append(f"{rid}: answer update requires ledger_citation matching canonical ledger provenance")
                exp_text=str(proposed.get("explanation") or "")
                prefix_match=EXPLANATION_PREFIX_RE.match(exp_text)
                if isinstance(new_answer,int) and not isinstance(new_answer,bool) and 0<=new_answer<4 and prefix_match:
                    if prefix_match.group(1).upper()!="ABCD"[new_answer]:
                        errors.append(f"{rid}: explanation prefix 'Correct answer: {prefix_match.group(1).upper()}.' disagrees with proposed answer {'ABCD'[new_answer]}")
        cleaned.append({"id":rid,"updates":proposed})
    if operation=="quick_cards_rewrite" and cleaned:
        by_angle_exp={}
        for item in cleaned:
            cid=item["id"]
            cur=current_by_id.get(cid,{})
            mid=f"{cur.get('unit')}-{cur.get('topic')}-{cur.get('micro')}"
            angle=str(cur.get("angle",""))
            exp=item["updates"].get("explanation",cur.get("explanation",""))
            norm=vc.normalize_text(exp)
            if not norm: continue
            key=(angle,norm)
            prev_mid=by_angle_exp.get(key)
            if prev_mid and prev_mid!=mid and frozenset({prev_mid,mid}) not in vc.ALLOWED_DUPLICATE_EXPLANATION_PAIRS:
                errors.append(f"duplicate_explanation (quickLearn/{angle}): {prev_mid} and {mid} share identical explanation")
            else:
                by_angle_exp[key]=mid
    if errors: return [],errors
    return cleaned,[]

def main():
    if not RESPONSE.exists(): fail("missing "+str(RESPONSE.relative_to(ROOT)))
    raw=stc.load(RESPONSE)
    if not isinstance(raw,dict): fail("response must be a JSON object")
    request=stc.load(REQUEST) if REQUEST.exists() else {}
    response_request_id=str(raw.get("request_id") or "")
    response_operation=str(raw.get("operation") or "")
    if not response_request_id or not response_operation: fail("response must include the exact packet request_id and operation")
    if response_request_id=="source-triggered":
        request={**request,"request_id":"source-triggered","operation":response_operation,"target_microtopics":raw.get("target_microtopics",[]),"target_record_ids":raw.get("target_record_ids",[]),"target_unit_id":raw.get("target_unit_id","")}
    elif response_request_id!=str(request.get("request_id") or ""):
        fail("response request_id does not match the current Admin request; use the matching packet")
    operation=str(request.get("operation") or "package_rewrite")
    if response_operation!=operation: fail("response operation does not match the packet request")
    refs=stc.canonical(stc.load(stc.SYLLABUS))
    verification=stc.load(VERIFICATION) if VERIFICATION.exists() else {"items":{}}
    approved={"schema_version":2,"operation":operation,"packages":[],"quick_cards":[],"question_updates":[]}
    errors=[]
    if operation in PACKAGE_OPS:
        approved["packages"],errors=validate_package_response(raw,request,refs,verification)
        if operation=="unit_rewrite":
            unit_id=str(request.get("target_unit_id",""))
            requested_ids={str(x) for x in request.get("target_microtopics",[]) if str(x)}
            expected={mid for mid,ref in refs.items() if str(ref["unit"])==unit_id}
            if requested_ids: expected &= requested_ids
            actual={g.get("microtopic_id") for g in approved["packages"]}
            if expected and actual!=expected: errors.append("whole-unit rewrite must return every requested canonical micro-topic in the selected unit; missing: "+", ".join(sorted(expected-actual)))
    elif operation in {"quick_cards_rewrite","mcq_improvement","pyq_improvement","pyq_key_correction"}:
        result,errors=validate_record_updates(raw,operation,request)
        if operation=="quick_cards_rewrite": approved["quick_cards"]=result
        else: approved["question_updates"]=result
    else: fail("unsupported operation "+operation)
    if errors:
        report={"ok":False,"operation":operation,"errors":errors}
        REPORT.parent.mkdir(parents=True,exist_ok=True); REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        for error in errors: print("ERROR: "+error)
        fail(f"{len(errors)} validation issue(s); see {REPORT.relative_to(ROOT)}")
    APPROVED.parent.mkdir(parents=True,exist_ok=True)
    APPROVED.write_text(json.dumps(approved,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    REPORT.write_text(json.dumps({"ok":True,"operation":operation,"packages":len(approved["packages"]),"quick_cards":len(approved["quick_cards"]),"question_updates":len(approved["question_updates"]),"expert_verified_components_preserved":True,"ai_api_used":False},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("ChatGPT response validated for "+operation+"; staged for deterministic publication checks.")

if __name__=="__main__": main()
