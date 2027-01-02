#!/usr/bin/env python3
"""Validate ChatGPT output for the selected repository-only content operation."""
from pathlib import Path
import json, sys, re

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import source_to_content as stc
import validate_content as vc
import clean_pyq_bank as cpb

RESPONSE=ROOT/"content-staging/chatgpt-response.json"
PACKET=ROOT/"content-staging/chatgpt-packet.json"
APPROVED=ROOT/"content-staging/canonical-content-approved.json"
REPORT=ROOT/"content-staging/chatgpt-import-report.json"
REQUEST=ROOT/"data/content-generation-request.json"
VERIFICATION=ROOT/"data/verification-state.json"
LEDGER=ROOT/"data/pyq-answer-key-ledger.json"
EXPLANATION_PREFIX_RE=re.compile(r"^\s*Correct answer:\s*([A-Da-d])(?:[.)]|\b)")
VERIFY_KEYS={"microtopic":"microtopics","deep_dive":"deepDive","active_recall":"activeRecall","revision":"revision","practice":"practice"}
PACKAGE_OPS={"package_rewrite","unit_rewrite"}
PRACTICE_GEN_OP="practice_mcq_generation"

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

def parse_page_ranges(value):
    """Parse a page spec like '142', '142-145', '12, 14-16', or 'pp. 12-15' into a list of (start, end) ints."""
    if isinstance(value,int) and not isinstance(value,bool):
        return [(value,value)] if value>=1 else None
    if not isinstance(value,str):
        return None
    cleaned=re.sub(r"^(?:pp?\.?\s*)","",value.strip(),flags=re.I)
    if not cleaned:
        return None
    ranges=[]
    for part in cleaned.split(","):
        part=part.strip()
        if not part:
            return None
        m=re.fullmatch(r"(\d+)(?:\s*[-–]\s*(\d+))?",part)
        if not m:
            return None
        start=int(m.group(1))
        end=int(m.group(2)) if m.group(2) is not None else start
        if start<1 or end<start:
            return None
        ranges.append((start,end))
    return ranges or None

def _packet_excerpt_bounds(packet):
    """Map microtopic_id -> source_id -> list of (page_start, page_end) from packet excerpts."""
    bounds={}
    if not isinstance(packet,dict):
        return bounds
    for topic in packet.get("topics") or []:
        if not isinstance(topic,dict):
            continue
        mid=str((topic.get("canonical") or {}).get("id") or "").strip()
        if not mid:
            continue
        per_source=bounds.setdefault(mid,{})
        for ex in topic.get("source_excerpts") or []:
            if not isinstance(ex,dict):
                continue
            sid=str(ex.get("source_id") or "").strip()
            if not sid:
                continue
            ps=ex.get("page_start"); pe=ex.get("page_end")
            if isinstance(ps,int) and isinstance(pe,int) and ps>=1 and pe>=ps:
                per_source.setdefault(sid,[]).append((ps,pe))
            elif isinstance(ps,int) and ps>=1:
                per_source.setdefault(sid,[]).append((ps,ps))
            elif isinstance(pe,int) and pe>=1:
                per_source.setdefault(sid,[]).append((pe,pe))
    return bounds

def validate_package_response(raw,request,refs,verification,registry=None,packet=None):
    packages=raw.get("packages") if isinstance(raw,dict) else raw
    response_targets={str(x).strip() for x in raw.get("target_microtopics",[]) if str(x).strip()} if isinstance(raw,dict) else set()
    request_targets={str(x).strip() for x in request.get("target_microtopics",[]) if str(x).strip()}
    requested=request_targets or response_targets
    statuses=verification.get("items") or {}
    reg=registry if registry is not None else stc.load_source_registry()
    prohibited_sources={str(x).strip() for x in (reg.get("prohibited_sources") or []) if str(x).strip()}
    registry_by_id={str(e.get("source_id","")).strip():e for e in (reg.get("sources") or []) if isinstance(e,dict) and str(e.get("source_id","")).strip()}
    approved_sources={sid:e for sid,e in registry_by_id.items() if e.get("subject_scope")==stc.ALLOWED_SCOPE}
    pkt=packet
    if pkt is None and PACKET.exists():
        try:
            pkt=stc.load(PACKET)
        except Exception:
            pkt=None
    excerpt_bounds=_packet_excerpt_bounds(pkt)
    required={"microtopic_id","core_explanation","detailed_explanation","recall_prompts","cross_references","revision_guidance","practice_mcqs","sources","citations"}
    optional_structured={"summary_paragraphs","bullet_points","takeaway_cues","key_terms","exam_distinction","exam_caution","deep_sections"}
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
        # Validate structured lesson fields when present
        if "summary_paragraphs" in g:
            sp=g.get("summary_paragraphs")
            if not isinstance(sp,list) or not sp or not all(isinstance(p,str) and p.strip() for p in sp):
                errors.append(mid+": summary_paragraphs must be a non-empty list of non-empty strings")
        if "key_terms" in g:
            kt=g.get("key_terms")
            if not isinstance(kt,list) or not all(isinstance(t,str) and t.strip() for t in kt):
                errors.append(mid+": key_terms must be a list of non-empty strings")
        for sf in ("exam_distinction","exam_caution"):
            if sf in g and not isinstance(g.get(sf),str):
                errors.append(f"{mid}: {sf} must be a string")
        for cf in ("takeaway_cues","bullet_points"):
            if cf in g:
                cues=g.get(cf)
                if not isinstance(cues,list) or not cues or not all(isinstance(c,str) and c.strip() for c in cues):
                    errors.append(f"{mid}: {cf} must be a non-empty list of non-empty strings")
        if "deep_sections" in g:
            ds=g.get("deep_sections")
            if not isinstance(ds,list) or not ds:
                errors.append(mid+": deep_sections must be a non-empty list of section objects")
            else:
                for idx_s,sec in enumerate(ds):
                    if not isinstance(sec,dict) or not isinstance(sec.get("heading"),str) or not sec["heading"].strip():
                        errors.append(f"{mid}: deep_sections[{idx_s}] must be an object with a non-empty heading")
                    else:
                        sp_s=sec.get("paragraphs",[]); sb_s=sec.get("bullets",[])
                        if not isinstance(sp_s,list) or not all(isinstance(p,str) and p.strip() for p in sp_s):
                            errors.append(f"{mid}: deep_sections[{idx_s}].paragraphs must be a list of non-empty strings")
                        if not isinstance(sb_s,list) or not all(isinstance(b,str) and b.strip() for b in sb_s):
                            errors.append(f"{mid}: deep_sections[{idx_s}].bullets must be a list of non-empty strings")
                        if isinstance(sp_s,list) and isinstance(sb_s,list) and not sp_s and not sb_s:
                            errors.append(f"{mid}: deep_sections[{idx_s}] must contain at least one paragraph or bullet")
        # Reject leaked authoring instructions / meta-source prefixes
        lesson_blob=json.dumps({k:g.get(k) for k in ("core_explanation","detailed_explanation","summary_paragraphs","bullet_points","takeaway_cues","key_terms","exam_distinction","exam_caution","deep_sections") if k in g},ensure_ascii=False).lower()
        for phrase in vc.FORBIDDEN_LESSON_PHRASES:
            if phrase in lesson_blob:
                errors.append(f"{mid}: contains forbidden authoring/meta-source phrase {phrase!r}")
        # Reject verbatim duplicate takeaways against core prose
        prose_src=" ".join(g["summary_paragraphs"]) if isinstance(g.get("summary_paragraphs"),list) and all(isinstance(p,str) for p in g["summary_paragraphs"]) else str(g.get("core_explanation",""))
        prose_norm=vc._cmp_norm(prose_src)
        for cf in ("takeaway_cues","bullet_points"):
            cues=g.get(cf)
            if isinstance(cues,list):
                for cue in cues:
                    if isinstance(cue,str):
                        c_norm=vc._cmp_norm(cue)
                        if len(c_norm)>=18 and c_norm in prose_norm:
                            errors.append(f"{mid}: {cf} repeats core explanation verbatim: {cue[:60]!r}")
                            break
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
        pkg_sources=g.get("sources")
        valid_pkg_sources=set()
        if not isinstance(pkg_sources,list) or not pkg_sources:
            errors.append(mid+": sources must be a non-empty array of registered paper2_psychology source_ids")
        else:
            for j,sid in enumerate(pkg_sources):
                if not isinstance(sid,str) or not sid.strip():
                    errors.append(f"{mid}: sources[{j}] must be a non-empty string")
                    continue
                sid=sid.strip()
                if sid in prohibited_sources:
                    errors.append(f"{mid}: sources[{j}] cites prohibited external source {sid!r}")
                elif sid in registry_by_id and sid not in approved_sources:
                    errors.append(f"{mid}: sources[{j}] cites out-of-scope source {sid!r}")
                elif sid not in approved_sources:
                    errors.append(f"{mid}: sources[{j}] cites unregistered source {sid!r}")
                else:
                    valid_pkg_sources.add(sid)
        pkg_citations=g.get("citations")
        if not isinstance(pkg_citations,list) or not pkg_citations:
            errors.append(mid+": citations must be a non-empty array of {source_id, pages, scope} objects")
        else:
            topic_excerpts=excerpt_bounds.get(mid,{})
            for j,c in enumerate(pkg_citations):
                if not isinstance(c,dict):
                    errors.append(f"{mid}: citations[{j}] must be an object")
                    continue
                csid=c.get("source_id")
                cpages=c.get("pages")
                cscope=c.get("scope")
                if not isinstance(csid,str) or not csid.strip() or not isinstance(cscope,str) or not cscope.strip() or cpages is None or (isinstance(cpages,str) and not cpages.strip()):
                    errors.append(f"{mid}: citations[{j}] needs source_id, pages, and scope")
                    continue
                csid=csid.strip()
                if csid in prohibited_sources:
                    errors.append(f"{mid}: citations[{j}] cites prohibited external source {csid!r}")
                    continue
                if csid in registry_by_id and csid not in approved_sources:
                    errors.append(f"{mid}: citations[{j}] cites out-of-scope source {csid!r}")
                    continue
                if csid not in approved_sources:
                    errors.append(f"{mid}: citations[{j}] cites unregistered source {csid!r}")
                    continue
                if valid_pkg_sources and csid not in valid_pkg_sources:
                    errors.append(f"{mid}: citations[{j}] source_id {csid!r} must also appear in package sources")
                parsed=parse_page_ranges(cpages)
                if not parsed:
                    errors.append(f"{mid}: citations[{j}] has invalid page specification {cpages!r}")
                    continue
                max_pages=approved_sources[csid].get("pages")
                if isinstance(max_pages,int) and max_pages>0:
                    for start,end in parsed:
                        if end>max_pages:
                            errors.append(f"{mid}: citations[{j}] page range {start}-{end} exceeds {csid} page count ({max_pages})")
                if topic_excerpts:
                    allowed_ranges=topic_excerpts.get(csid)
                    if allowed_ranges:
                        for start,end in parsed:
                            if not any(rs<=start and end<=re_ for rs,re_ in allowed_ranges):
                                errors.append(f"{mid}: citations[{j}] page range {start}-{end} is outside supplied packet excerpts for {csid} ({allowed_ranges})")
        current=published(mid)
        for component,key in VERIFY_KEYS.items():
            if str((statuses.get(key) or {}).get(mid,""))!="EXPERT VERIFIED": continue
            proposed={"microtopic":{"core_explanation":g.get("core_explanation"),"cross_references":g.get("cross_references")},
              "deep_dive":{"detailed_explanation":g.get("detailed_explanation")},"active_recall":{"recall_prompts":g.get("recall_prompts")},
              "revision":{"revision_guidance":g.get("revision_guidance")},"practice":{"practice_mcqs":g.get("practice_mcqs")}}[component]
            if proposed!=current[component]: errors.append(f"{mid}: {component} is EXPERT VERIFIED and must be preserved exactly")
        extra=set(g)-(required|optional_structured)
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

def validate_record_updates(raw,operation,request,verification=None):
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
    verify_bucket="quickCards" if operation=="quick_cards_rewrite" else "questions"
    verify_items=((verification or {}).get("items") or {}).get(verify_bucket) or {}
    seen=set(); cleaned=[]; errors=[]
    for i,row in enumerate(updates):
        if not isinstance(row,dict) or not isinstance(row.get("id"),(str,int)) or not isinstance(row.get("updates"),dict):
            errors.append(f"{key}[{i}] must have an existing id and updates object"); continue
        rid=str(row["id"])
        if rid in seen: errors.append("duplicate update ID "+rid); continue
        seen.add(rid)
        if str(verify_items.get(rid,""))=="EXPERT VERIFIED":
            errors.append(f"{rid}: record is EXPERT VERIFIED and cannot be overwritten"); continue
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
            elif operation=="pyq_improvement":
                expl_text=proposed["explanation"].strip()
                if cpb.is_boilerplate_explanation(expl_text):
                    errors.append(rid+": explanation matches a rejected boilerplate template; provide a substantive psychology explanation")
                if cpb.PDF_HEADER_RE.search(expl_text) or cpb.CTA_RE.search(expl_text) or cpb.OCR_HYPHEN_SPLIT_RE.search(expl_text):
                    errors.append(rid+": explanation contains PDF header/CTA or OCR hyphen-split artifacts")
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

def validate_practice_mcq_response(raw,request,refs,verification):
    items=raw.get("practice_packages") if isinstance(raw,dict) else None
    response_targets={str(x).strip() for x in raw.get("target_microtopics",[]) if str(x).strip()} if isinstance(raw,dict) else set()
    request_targets={str(x).strip() for x in request.get("target_microtopics",[]) if str(x).strip()}
    target_unit=str(request.get("target_unit_id") or "").strip()
    requested=request_targets or response_targets
    statuses=verification.get("items") or {}
    required={"microtopic_id","practice_mcqs"}
    if not isinstance(items,list) or not items: fail("response must contain a non-empty practice_packages array")
    seen=set(); all_qids=set(); errors=[]; cleaned=[]
    if request_targets and response_targets!=request_targets:
        errors.append("response target_microtopics must exactly match the IDs requested in Admin")
    for index,g in enumerate(items):
        label=f"practice_packages[{index}]"
        if not isinstance(g,dict): errors.append(label+" must be an object"); continue
        missing=required-set(g)
        if missing: errors.append(label+" missing keys: "+", ".join(sorted(missing))); continue
        extra=set(g)-required
        if extra: errors.append(label+" has unsupported keys (practice_mcq_generation may only output microtopic_id and practice_mcqs): "+", ".join(sorted(extra))); continue
        mid=str(g.get("microtopic_id","")).strip()
        if mid not in refs: errors.append(label+" has unknown canonical microtopic_id "+repr(mid)); continue
        if target_unit and str(refs[mid]["unit"])!=target_unit: errors.append(label+" microtopic "+mid+" is not in target unit "+target_unit); continue
        if requested and "__ALL__" not in requested and mid not in requested: errors.append(label+" targets unrequested topic "+mid); continue
        if mid in seen: errors.append("duplicate practice package for "+mid); continue
        seen.add(mid)
        qs=g.get("practice_mcqs")
        if not isinstance(qs,list) or not qs: errors.append(mid+": practice_mcqs must be non-empty")
        else:
            for j,q in enumerate(qs):
                if not isinstance(q,dict) or not all(isinstance(q.get(k),str) and q[k].strip() for k in ("id","question","correct_answer","explanation")) or not isinstance(q.get("options"),list) or len(q["options"])!=4 or not all(isinstance(o,str) and o.strip() for o in q["options"]):
                    errors.append(f"{mid}: practice_mcqs[{j}] needs ID, question, four options, correct answer and explanation"); continue
                if q["id"] in all_qids: errors.append(f"{mid}: duplicate MCQ ID {q['id']}")
                all_qids.add(q["id"])
                if q["correct_answer"] not in q["options"]: errors.append(f"{mid}: MCQ {q['id']} correct answer must match an option exactly")
        if str((statuses.get(VERIFY_KEYS["practice"]) or {}).get(mid,""))=="EXPERT VERIFIED":
            current=published(mid)["practice"]["practice_mcqs"]
            if qs!=current: errors.append(f"{mid}: practice is EXPERT VERIFIED and must be preserved exactly")
        cleaned.append({"microtopic_id":mid,"practice_mcqs":qs})
    if requested and "__ALL__" not in requested and requested-seen: errors.append("missing requested practice packages: "+", ".join(sorted(requested-seen)))
    return cleaned,errors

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
    approved={"schema_version":2,"operation":operation,"packages":[],"practice_packages":[],"quick_cards":[],"question_updates":[]}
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
    elif operation==PRACTICE_GEN_OP:
        approved["practice_packages"],errors=validate_practice_mcq_response(raw,request,refs,verification)
    elif operation in {"quick_cards_rewrite","mcq_improvement","pyq_improvement","pyq_key_correction"}:
        result,errors=validate_record_updates(raw,operation,request,verification)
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
    REPORT.write_text(json.dumps({"ok":True,"operation":operation,"packages":len(approved["packages"]),"practice_packages":len(approved["practice_packages"]),"quick_cards":len(approved["quick_cards"]),"question_updates":len(approved["question_updates"]),"expert_verified_components_preserved":True,"ai_api_used":False},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("ChatGPT response validated for "+operation+"; staged for deterministic publication checks.")

if __name__=="__main__": main()
