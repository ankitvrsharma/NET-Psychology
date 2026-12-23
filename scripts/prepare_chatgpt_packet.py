#!/usr/bin/env python3
"""Prepare source-grounded ChatGPT packets from repository-resident resources; no model API."""
from pathlib import Path
from collections import Counter
import argparse, json, math, re, sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import source_to_content as stc

REQUEST=ROOT/"data/content-generation-request.json"
INSTRUCTIONS=ROOT/"data/content-enrichment-instructions.json"
POLICY=ROOT/"sources/source-policy.json"
VERIFICATION=ROOT/"data/verification-state.json"
LEDGER=ROOT/"data/pyq-answer-key-ledger.json"
OUT_JSON=ROOT/"content-staging/chatgpt-packet.json"
OUT_MD=ROOT/"content-staging/chatgpt-packet.md"
MAX_TOPICS=80
MAX_RECORDS=50
MAX_EXCERPTS=3
MAX_CHARS_PER_EXCERPT=2600
_CHUNK_TF_CACHE={}
_IDF_CACHE={}
STOPWORDS=frozenset({
    "a","about","above","after","again","against","all","also","am","among","an","and","any","are","as","at",
    "based","be","because","been","before","being","below","between","both","but","by",
    "can","could","did","do","does","doing","down","during",
    "each","etc","few","for","from","further",
    "had","has","have","having","he","her","here","hers","herself","him","himself","his","how",
    "i","if","in","into","is","it","its","itself",
    "just","may","me","might","more","most","must","my","myself",
    "no","nor","not","now","of","off","on","once","only","onto","or","other","our","ours","ourselves","out","over","own",
    "same","shall","she","should","so","some","such",
    "than","that","the","their","theirs","them","themselves","then","there","these","they","this","those","through","to","too",
    "under","until","up","use","used","using",
    "very","vs","was","we","were","what","when","where","which","while","who","whom","why","will","with","would",
    "you","your","yours","yourself","yourselves"
})
FIELD_WEIGHTS=(("title",3.0),("topic_title",2.0),("unit_title",1.0))
ACRONYM_EXPANSIONS={
    "anova":("analysis","variance"),
    "ancova":("analysis","covariance"),
    "manova":("multivariate","analysis","variance"),
    "sem":("structural","equation","modeling"),
    "iq":("intelligence","quotient"),
    "cbt":("cognitive","behavioral","therapy"),
    "ptsd":("post","traumatic","stress"),
    "ocd":("obsessive","compulsive"),
    "adhd":("attention","deficit","hyperactivity"),
    "eeg":("electroencephalography",),
    "fmri":("functional","magnetic","resonance"),
}
VERIFY_KEYS={"microtopic":"microtopics","deep_dive":"deepDive","active_recall":"activeRecall","revision":"revision","practice":"practice"}
PACKAGE_OPS={"package_rewrite","unit_rewrite"}
PRACTICE_GEN_OP="practice_mcq_generation"
PYQ_SYLLABUS_MAPPING_OP="pyq_syllabus_mapping"

def uncovered_microtopic_ids(refs,qstore,practice_store):
    covered=set()
    for item in records_for(qstore):
        if isinstance(item,dict):
            mid=canonical_id(item)
            if mid in refs: covered.add(mid)
    if isinstance(practice_store,dict):
        for mid,pkg in practice_store.items():
            if mid in refs and isinstance(pkg,dict) and isinstance(pkg.get("questions"),list) and pkg["questions"]:
                covered.add(mid)
    return [mid for mid in refs if mid not in covered]

def published(ref):
    mid=ref["id"]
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

def _tokenize(text):
    return [tok for tok in stc.norm(text).split() if len(tok)>=2 and tok not in STOPWORDS]

def _unpack_chunk(item):
    if len(item)>=6:
        source,index,text,source_id,page_start,page_end=item[:6]
    else:
        source,index,text=item[:3]
        source_id=stc._fallback_source_id(source)
        page_start,page_end=stc.extract_page_range(text)
    return source,index,text,source_id,page_start,page_end

def _format_page_range(page_start,page_end):
    if page_start is None and page_end is None:
        return ""
    if page_start is None:
        return str(page_end)
    if page_end is None or page_start==page_end:
        return str(page_start)
    return f"{page_start}-{page_end}"

def _chunk_tf(source,index,text):
    cache_key=(source,index,len(text),hash(text))
    tf=_CHUNK_TF_CACHE.get(cache_key)
    if tf is None:
        tf=Counter(_tokenize(text))
        _CHUNK_TF_CACHE[cache_key]=tf
    return tf

def _corpus_idf(chunks):
    sig=(len(chunks), tuple((c[0],c[1],len(c[2])) for c in chunks[:3]), tuple((c[0],c[1],len(c[2])) for c in chunks[-3:]))
    cached=_IDF_CACHE.get(sig)
    if cached is not None:
        return cached
    df=Counter()
    total=len(chunks)
    for item in chunks:
        source,index,text,_,_,_=_unpack_chunk(item)
        tf=_chunk_tf(source,index,text)
        for tok in tf:
            df[tok]+=1
    idf={tok:math.log((total+1)/(count+1))+1.0 for tok,count in df.items()}
    _IDF_CACHE[sig]=idf
    return idf

def select_evidence(ref,chunks):
    if not chunks:
        return []
    query_weights={}
    for field,weight in FIELD_WEIGHTS:
        for tok in _tokenize(ref.get(field,"")):
            if weight>query_weights.get(tok,0.0):
                query_weights[tok]=weight
            for expanded in ACRONYM_EXPANSIONS.get(tok,()):
                exp_weight=weight*0.85
                if exp_weight>query_weights.get(expanded,0.0):
                    query_weights[expanded]=exp_weight
    if not query_weights:
        for field,weight in FIELD_WEIGHTS:
            for tok in stc.norm(ref.get(field,"")).split():
                if weight>query_weights.get(tok,0.0):
                    query_weights[tok]=weight
    if not query_weights:
        return []
    title_tokens=set(_tokenize(ref.get("title","")))
    idf=_corpus_idf(chunks)
    default_idf=math.log((len(chunks)+1))+1.0
    ranked=[]; per_source={}
    for item in chunks:
        source,index,text,source_id,page_start,page_end=_unpack_chunk(item)
        tf=_chunk_tf(source,index,text)
        score=0.0
        matched_title=0
        for tok,weight in query_weights.items():
            count=tf.get(tok,0)
            if count>0:
                tok_idf=idf.get(tok,default_idf)
                score+=weight*tok_idf*(1.0+math.log(count))
                if tok in title_tokens:
                    matched_title+=1
        if score<=0.0:
            continue
        if title_tokens and matched_title==len(title_tokens):
            score*=1.25
        row={
            "source":source,
            "source_id":source_id,
            "chunk":index,
            "page_start":page_start,
            "page_end":page_end,
            "page_range":_format_page_range(page_start,page_end),
            "relevance_score":round(score,4),
            "text":text[:MAX_CHARS_PER_EXCERPT]
        }
        prev=per_source.get(source)
        if prev is None or row["relevance_score"]>prev["relevance_score"]:
            per_source[source]=row
        ranked.append(row)
    ranked.sort(key=lambda x:(-x["relevance_score"],x["source"],x["chunk"]))
    best_per_source=sorted(per_source.values(),key=lambda x:(-x["relevance_score"],x["source"],x["chunk"]))
    selected=[]; seen=set()
    for row in best_per_source+ranked:
        key=(row["source"],row["chunk"])
        if key in seen: continue
        seen.add(key); selected.append(row)
        if len(selected)>=MAX_EXCERPTS: break
    return selected

def records_for(store,group=None):
    if isinstance(store,list):
        if group=="pyq": return [x for x in store if isinstance(x,dict) and "pyq" in str(x.get("type","")).lower()]
        if group=="practice": return [x for x in store if isinstance(x,dict) and "pyq" not in str(x.get("type","")).lower()]
        return store
    if not isinstance(store,dict): return []
    if group:
        value=store.get(group,[])
        return value if isinstance(value,list) else []
    return [x for k in ("pyq","practice") for x in (store.get(k,[]) if isinstance(store.get(k,[]),list) else [])]

def canonical_id(record):
    if record.get("unit") is None or record.get("topic") is None or record.get("micro") is None: return ""
    return f'{record.get("unit")}-{record.get("topic")}-{record.get("micro")}'

def covered_microtopic_ids():
    covered=set()
    if stc.QUESTIONS.exists():
        qstore=stc.load(stc.QUESTIONS)
        for q in records_for(qstore):
            if isinstance(q,dict):
                mid=canonical_id(q)
                if mid: covered.add(mid)
    practice_path=ROOT/"content/practice/practice_mcqs.json"
    if practice_path.exists():
        pstore=stc.load(practice_path)
        if isinstance(pstore,dict):
            for mid,item in pstore.items():
                if isinstance(item,dict) and isinstance(item.get("questions"),list) and item["questions"]:
                    covered.add(str(mid))
    return covered

def make_markdown(packet):
    prompt=packet["chatgpt_prompt"]
    catalog_section=""
    if packet.get("canonical_catalog"):
        catalog_section="\n\n## Canonical micro-topic catalog\n\n"+json.dumps(packet["canonical_catalog"],ensure_ascii=False,indent=2)
    return "# ChatGPT Content Generation Packet\n\n"+prompt+"\n\n---\n\n## Packet metadata\n\n- Request ID: "+str(packet["request"].get("request_id",""))+"\n- Operation: "+packet["operation"]+"\n- Approved repository source files: "+str(len(packet["source_manifest"]))+"\n- Topic packages: "+str(len(packet["topics"]))+"\n- Additional records: "+str(len(packet.get("records",[])))+"\n\nThe source manifest and excerpts below are the only factual sources permitted for this task. Do not use external resources or general model knowledge.\n\n## Source manifest\n\n"+json.dumps(packet["source_manifest"],ensure_ascii=False,indent=2)+catalog_section+"\n\n## Packet JSON\n\n"+json.dumps({k:v for k,v in packet.items() if k!="chatgpt_prompt"},ensure_ascii=False,indent=2)+"\n"

def build_pyq_syllabus_mapping_records(qstore,refs,requested_ids=None,target_session="",batch_size=MAX_RECORDS,batch_index=0,candidate_limit=8):
    requested_set={str(x).strip() for x in (requested_ids or []) if str(x).strip()}
    session_filter=str(target_session or "").strip()
    eligible=[]
    for item in records_for(qstore,"pyq"):
        if not isinstance(item,dict): continue
        rid=str(item.get("id","")).strip()
        if not rid: continue
        if requested_set:
            if rid not in requested_set: continue
        else:
            if canonical_id(item): continue
            if item.get("quarantined"): continue
        if session_filter and str(item.get("session","")).strip().lower()!=session_filter.lower():
            continue
        eligible.append(item)
    total_eligible=len(eligible)
    size=max(1,int(batch_size or MAX_RECORDS))
    index=max(0,int(batch_index or 0))
    start=index*size
    batch=eligible[start:start+size]
    records=[]
    for item in batch:
        rid=str(item.get("id","")).strip()
        options_text=" ".join(str(o) for o in (item.get("options") or []))
        q_text=" ".join(part for part in (str(item.get("question","")),options_text,str(item.get("explanation",""))) if part).strip()
        candidates=[
            {
                "id":c["id"],
                "unit":c["unit"],
                "topic":c["topic"],
                "micro":c["micro"],
                "title":c["title"],
                "topic_title":c["topic_title"],
                "unit_title":c["unit_title"],
            }
            for c in stc.candidate_refs(q_text,refs,n=candidate_limit)
        ]
        records.append({
            "record_type":"pyq",
            "id":rid,
            "session":str(item.get("session","")),
            "question_number":item.get("question_number"),
            "current":item,
            "candidate_refs":candidates,
        })
    batch_meta={
        "total_eligible":total_eligible,
        "batch_size":size,
        "batch_index":index,
        "total_batches":math.ceil(total_eligible/size) if total_eligible else 0,
        "returned":len(records),
        "session_filter":session_filter,
    }
    return records,batch_meta

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--source-triggered",action="store_true")
    parser.add_argument("--operation",default="",help="Override operation from data/content-generation-request.json")
    parser.add_argument("--session",default="",help="Filter pyq_syllabus_mapping to a specific exam session (e.g. 'June 2024')")
    parser.add_argument("--batch-size",type=int,default=0,help="Override batch size for pyq_syllabus_mapping (default: 50)")
    parser.add_argument("--batch-index",type=int,default=None,help="Zero-based batch index for pyq_syllabus_mapping (default: 0)")
    parser.add_argument("--out-json",type=Path,default=None,help="Optional output path for packet JSON")
    parser.add_argument("--out-md",type=Path,default=None,help="Optional output path for packet Markdown")
    args=parser.parse_args()
    request=stc.load(REQUEST) if REQUEST.exists() else {}
    operation="package_rewrite" if args.source_triggered else str(args.operation or request.get("operation") or "package_rewrite")
    if args.source_triggered:
        request={**request,"operation":"package_rewrite","target_microtopics":[],"target_record_ids":[],"request_id":"source-triggered"}
    elif args.operation:
        request={**request,"operation":operation}
    if args.session:
        request={**request,"target_session":args.session}
    if args.batch_size:
        request={**request,"batch_size":args.batch_size}
    if args.batch_index is not None:
        request={**request,"batch_index":args.batch_index}
    if operation not in PACKAGE_OPS|{PRACTICE_GEN_OP,PYQ_SYLLABUS_MAPPING_OP,"quick_cards_rewrite","mcq_improvement","pyq_improvement","pyq_key_correction"}:
        raise SystemExit("Unsupported content operation: "+operation)
    syllabus=stc.load(stc.SYLLABUS); refs=stc.canonical(syllabus)
    if operation==PYQ_SYLLABUS_MAPPING_OP:
        source_chunks,source_meta,stats=[],[],{"files":0,"chunks":0,"characters":0,"cache_hits":0,"cache_misses":0}
    else:
        source_chunks,source_meta,stats=stc.load_source_library()
    instructions=stc.load(INSTRUCTIONS); policy=stc.load(POLICY)
    verification=stc.load(VERIFICATION) if VERIFICATION.exists() else {"items":{}}
    statuses=verification.get("items") or {}
    requested_ids=[str(x).strip() for x in (request.get("target_record_ids") if operation in {PYQ_SYLLABUS_MAPPING_OP,"quick_cards_rewrite","mcq_improvement","pyq_improvement","pyq_key_correction"} else request.get("target_microtopics",[])) if str(x).strip()]
    unit_id=str(request.get("target_unit_id") or "").strip()
    if operation=="unit_rewrite":
        if not unit_id: raise SystemExit("Whole-unit enrichment requires target_unit_id.")
        target_ids=[mid for mid,ref in refs.items() if str(ref["unit"])==unit_id]
        if requested_ids:
            unknown=sorted(set(requested_ids)-set(target_ids))
            if unknown: raise SystemExit("Requested micro-topic IDs are not in unit "+unit_id+": "+", ".join(unknown))
            target_ids=[mid for mid in target_ids if mid in set(requested_ids)]
        if not target_ids: raise SystemExit("No canonical micro-topics found for unit "+unit_id)
    elif operation==PRACTICE_GEN_OP:
        qstore_all=stc.load(stc.QUESTIONS) if stc.QUESTIONS.exists() else {}
        practice_path=ROOT/"content/practice/practice_mcqs.json"
        practice_store=stc.load(practice_path) if practice_path.exists() else {}
        uncovered=uncovered_microtopic_ids(refs,qstore_all,practice_store)
        if unit_id:
            unit_mids=[mid for mid,ref in refs.items() if str(ref["unit"])==unit_id]
            if not unit_mids: raise SystemExit("No canonical micro-topics found for unit "+unit_id)
            if requested_ids:
                unknown=sorted(set(requested_ids)-set(unit_mids))
                if unknown: raise SystemExit("Requested micro-topic IDs are not in unit "+unit_id+": "+", ".join(unknown))
                target_ids=[mid for mid in unit_mids if mid in set(requested_ids)][:MAX_TOPICS]
            else:
                target_ids=[mid for mid in uncovered if str(refs[mid]["unit"])==unit_id][:MAX_TOPICS]
        elif requested_ids and "__ALL__" not in requested_ids:
            unknown=sorted(set(requested_ids)-set(refs))
            if unknown: raise SystemExit("Unknown target micro-topic IDs: "+", ".join(unknown))
            target_ids=requested_ids[:MAX_TOPICS]
        else:
            target_ids=uncovered[:MAX_TOPICS]
        if not target_ids:
            raise SystemExit("No uncovered canonical micro-topics found for "+PRACTICE_GEN_OP+(" in unit "+unit_id if unit_id else "")+".")
    elif operation in PACKAGE_OPS:
        if args.source_triggered or not requested_ids or "__ALL__" in requested_ids:
            ranked=[]
            for mid,ref in refs.items():
                score=sum(x["relevance_score"] for x in select_evidence(ref,source_chunks)[:2])
                if score: ranked.append((score,mid))
            target_ids=[mid for _,mid in sorted(ranked,reverse=True)[:MAX_TOPICS]]
        else:
            unknown=sorted(set(requested_ids)-set(refs))
            if unknown: raise SystemExit("Unknown target micro-topic IDs: "+", ".join(unknown))
            target_ids=requested_ids[:MAX_TOPICS]
    else:
        target_ids=[]
    if operation=="unit_rewrite" and len(target_ids)>MAX_TOPICS:
        raise SystemExit(f"Unit {unit_id} has {len(target_ids)} micro-topics, exceeding safe packet limit {MAX_TOPICS}. Split this unit into smaller topic-scoped requests.")
    topics=[]
    for mid in target_ids:
        ref=refs[mid]; excerpts=select_evidence(ref,source_chunks)
        current_pkg=published(ref)
        if not excerpts:
            if operation==PRACTICE_GEN_OP and str(current_pkg["microtopic"].get("core_explanation","")).strip():
                excerpts=[{"source":"content/microtopics/micro_topics.json","chunk":0,"relevance_score":1,"text":str(current_pkg["microtopic"]["core_explanation"])[:MAX_CHARS_PER_EXCERPT]}]
            elif operation in PACKAGE_OPS:
                if requested_ids or operation=="unit_rewrite":
                    raise SystemExit("No matching repository source evidence for requested micro-topic "+mid+"; add a source file to sources/inbox or choose a supported target.")
                print("Skipping "+mid+": no matching repository source evidence.")
                continue
            else:
                continue
        locked=[c for c,k in VERIFY_KEYS.items() if str((statuses.get(k) or {}).get(mid,""))=="EXPERT VERIFIED"]
        if operation==PRACTICE_GEN_OP:
            if "practice" in locked:
                print("Skipping "+mid+": practice component is EXPERT VERIFIED and locked.")
                continue
            topics.append({"canonical":ref,"expert_verified_components_locked":locked,"current_published_package":{"microtopic":current_pkg["microtopic"],"practice":current_pkg["practice"]},"source_excerpts":excerpts})
        else:
            topics.append({"canonical":ref,"expert_verified_components_locked":locked,"current_published_package":current_pkg,"source_excerpts":excerpts})
    if operation in (PACKAGE_OPS|{PRACTICE_GEN_OP}) and not topics:
        raise SystemExit("No target micro-topics have matching source evidence in repository files.")

    records=[]
    batch_meta=None
    canonical_catalog=[]
    quick=stc.load(stc.QUICK) if operation=="quick_cards_rewrite" else {}
    qstore=stc.load(stc.QUESTIONS) if operation in {PYQ_SYLLABUS_MAPPING_OP,"mcq_improvement","pyq_improvement","pyq_key_correction"} else {}
    ledger_entries=(stc.load(LEDGER).get("entries") or {}) if operation=="pyq_key_correction" and LEDGER.exists() else {}
    if operation==PYQ_SYLLABUS_MAPPING_OP:
        target_session=str(request.get("target_session") or request.get("session") or "").strip()
        batch_size=int(request.get("batch_size") or MAX_RECORDS)
        batch_index=int(request.get("batch_index") or 0)
        records,batch_meta=build_pyq_syllabus_mapping_records(
            qstore,refs,requested_ids=requested_ids,target_session=target_session,batch_size=batch_size,batch_index=batch_index
        )
        canonical_catalog=[
            {
                "id":ref["id"],
                "unit":ref["unit"],
                "topic":ref["topic"],
                "micro":ref["micro"],
                "title":ref["title"],
                "topic_title":ref["topic_title"],
                "unit_title":ref["unit_title"],
            }
            for ref in refs.values()
        ]
        if not records:
            raise SystemExit("No unmapped PYQ records found for "+PYQ_SYLLABUS_MAPPING_OP+(" in session "+target_session if target_session else "")+".")
    elif operation=="quick_cards_rewrite":
        source_records=quick.items() if isinstance(quick,dict) else []
        for rid,item in source_records:
            if not isinstance(item,dict): continue
            if requested_ids and str(rid) not in requested_ids: continue
            mid=canonical_id(item)
            if target_ids and mid not in target_ids: continue
            if unit_id and mid and str(refs.get(mid,{}).get("unit"))!=unit_id: continue
            ref=refs.get(mid)
            if not ref: continue
            excerpts=select_evidence(ref,source_chunks)
            if excerpts: records.append({"record_type":"quick_card","id":str(rid),"microtopic_id":mid,"current":item,"source_excerpts":excerpts})
    elif operation in {"mcq_improvement","pyq_improvement","pyq_key_correction"}:
        group="practice" if operation=="mcq_improvement" else "pyq"
        source_records=records_for(qstore,group)
        if operation=="pyq_improvement" and not requested_ids:
            source_records=sorted(
                source_records,
                key=lambda x: (0 if isinstance(x,dict) and x.get("explanation_status")=="boilerplate" else 1, str(x.get("id","")) if isinstance(x,dict) else "")
            )
        for item in source_records:
            if not isinstance(item,dict): continue
            rid=str(item.get("id",""))
            if requested_ids and rid not in requested_ids: continue
            if not requested_ids and item.get("quarantined"): continue
            mid=canonical_id(item)
            if unit_id and (not mid or str(refs.get(mid,{}).get("unit"))!=unit_id): continue
            ref=refs.get(mid)
            if operation=="pyq_key_correction":
                entry=ledger_entries.get(rid)
                if not isinstance(entry,dict): continue
                excerpts=select_evidence(ref,source_chunks) if ref else []
                records.append({"record_type":group,"id":rid,"microtopic_id":mid,"current":item,"ledger_entry":entry,"source_excerpts":excerpts})
                continue
            if not ref: continue
            excerpts=select_evidence(ref,source_chunks)
            if excerpts: records.append({"record_type":group,"id":rid,"microtopic_id":mid,"current":item,"source_excerpts":excerpts})
    if operation not in (PACKAGE_OPS|{PRACTICE_GEN_OP}) and not records:
        raise SystemExit("No eligible records with canonical syllabus mapping and repository source evidence were found for "+operation+". Specify a unit or record IDs.")
    if operation in {"quick_cards_rewrite","mcq_improvement","pyq_improvement","pyq_key_correction"} and len(records)>MAX_RECORDS:
        records=records[:MAX_RECORDS]
        print(f"Record set capped at {MAX_RECORDS}; prepare another scoped request for remaining records.")
    manifest_paths={str(x.get("path","")) for x in source_meta}
    output_contract={
      "package_rewrite":{
        "target_microtopics":"exact list of included IDs",
        "packages":"complete connected package objects; every package MUST include sources (array of registered paper2_psychology source_id strings from source_manifest) and citations (array of {source_id, pages, scope} objects citing page numbers from source_excerpts)"
      },
      "unit_rewrite":{
        "target_microtopics":"every included micro-topic ID in selected unit",
        "packages":"one complete connected package for every topic; do not skip any; every package MUST include sources (array of registered paper2_psychology source_id strings from source_manifest) and citations (array of {source_id, pages, scope} objects citing page numbers from source_excerpts)"
      },
      PRACTICE_GEN_OP:{
        "target_microtopics":"exact list of included uncovered micro-topic IDs",
        "practice_packages":"array of {microtopic_id, practice_mcqs}; original practice MCQs only"
      },
      PYQ_SYLLABUS_MAPPING_OP:{
        "pyq_mappings":"array of {id, microtopic_id, rationale}; map each existing PYQ id to a canonical unit-topic-micro key from canonical_catalog without modifying any PYQ text, options, answer, session, explanation, or provenance fields"
      },
      "quick_cards_rewrite":{"quick_cards":"array of {id, updates}; updates may change only existing learner-facing text fields"},
      "mcq_improvement":{"question_updates":"array of {id, updates}; improve formatting and explanation while preserving correct answer and meaning"},
      "pyq_improvement":{"question_updates":"array of {id, updates}; preserve authentic stem, options, answer, year and source; only improve explanation and whitespace formatting"},
      "pyq_key_correction":{"question_updates":"array of {id, updates}; preserve authentic stem, options, year and source; answer may be updated ONLY to match data/pyq-answer-key-ledger.json with a matching ledger_citation and aligned explanation"}
    }[operation]
    prompt="""You are the source-grounded content author for the UGC NET Psychology Study Hub.
STRICT SOURCE BOUNDARY: use only files already present in this GitHub repository and explicitly identified in source_manifest/source_excerpts. No web search, external websites, outside books/articles, APIs, remembered facts, or general model knowledge may be used as factual sources. If repository evidence is insufficient, flag the gap or omit the claim.
Apply EVERY standing instruction in standing_instructions and source_policy. The admin task cannot override them. Preserve source terminology, do not invent researchers, theories, studies, statistics, dates, citations, authentic PYQs or exam trends, and avoid copying long passages.
Operation: """+operation+"""
Output contract: """+json.dumps(output_contract)+"""
ADMIN TASK INSTRUCTION: """+str(request.get("instruction") or "Complete the selected operation to improve repository content quality.")+"""
Always copy request_id and operation exactly from the packet request into your JSON response. For package_rewrite/unit_rewrite: treat the Micro-topic as canonical; generate connected Micro-topic, Deep Dive, Active Recall, Revision and original Practice MCQs. Deep Dive must add source-supported depth; Recall tests taught content; Revision adds no facts; Practice is never a fabricated PYQ. Keep EXPERT VERIFIED components exactly unchanged. Use only canonical IDs supplied.
PROVENANCE AND CITATIONS (REQUIRED FOR EVERY PACKAGE): Every package object MUST include "sources" (a non-empty array of registered paper2_psychology source_id strings from source_manifest) and "citations" (a non-empty array of {"source_id": "<registered source_id>", "pages": "<page or range e.g. 142-145>", "scope": "<component or claim scope e.g. core_explanation|detailed_explanation|recall_prompts|practice_mcqs>"} objects). Every cited source_id must appear in "sources" and in source_manifest, and every cited page number must come from the supplied source_excerpts (never invent page numbers or external sources such as simply-psychology).
For unit_rewrite, cover every micro-topic in the selected unit represented in topics, not just the first few.
For practice_mcq_generation: output ONLY practice_packages containing {microtopic_id, practice_mcqs} for the supplied uncovered micro-topics. Do NOT output or modify core_explanation, detailed_explanation, recall_prompts, cross_references, or revision_guidance. Every MCQ must have unique id, question, exactly four non-empty options, correct_answer matching one option verbatim, and a concise source-grounded explanation. Never label or represent generated practice MCQs as authentic PYQs.
For quick_cards_rewrite: preserve each card ID and syllabus mapping. Rewrite only fields already present in current; make cards concise, precise and useful for rapid retrieval. No unsupported facts.
For mcq_improvement: improve clarity and formatting without changing what the question tests or the correct answer. Keep all options plausible and parallel where possible. Provide a step-by-step, conceptually useful explanation grounded in repository evidence; do not add unsupported facts.
For pyq_improvement: this is authentic exam material. Preserve the question wording, option wording/order, correct answer, year, source and identity. You may normalize whitespace/line breaks in question/options only, not rephrase them. Improve only explanation and presentation. Never convert PYQs into generated practice or invent missing year/source.
For pyq_key_correction: preserve authentic question wording, option wording/order, year, source and identity. You may update answer ONLY to the exact integer index recorded in ledger_entry (from data/pyq-answer-key-ledger.json), MUST include ledger_citation matching ledger_entry.provenance, and MUST rewrite explanation so its 'Correct answer: <LETTER>.' prefix and reasoning match the verified option.
For pyq_syllabus_mapping: assign each PYQ record in records to its single best-fit canonical micro-topic key from canonical_catalog (using candidate_refs as starting hints, but verifying against the full canonical_catalog). Return ONLY {"request_id":"exact packet request ID","operation":"pyq_syllabus_mapping","pyq_mappings":[{"id":"existing-pyq-id","microtopic_id":"unit-topic-micro","rationale":"brief mapping rationale for human review"}]}. Never alter question text, options, answer index, session, explanation, or provenance fields.
For every returned record use its existing ID exactly. Only return the keys permitted by the output contract. Do not create new cards/questions or change mappings (except pyq_syllabus_mapping which assigns canonical syllabus keys to unmapped PYQs).
Return valid JSON only, no Markdown fences. For package operations return {"request_id":"exact packet request ID","operation":"exact operation","target_microtopics":[...],"packages":[{"microtopic_id":"...","core_explanation":"...","detailed_explanation":"...","recall_prompts":[...],"cross_references":[...],"revision_guidance":{...},"practice_mcqs":[...],"sources":["<source_id>"],"citations":[{"source_id":"<source_id>","pages":"<page_range>","scope":"core_explanation"}]}]}. For Quick Learn return {"request_id":"exact packet request ID","operation":"exact operation","quick_cards":[{"id":"existing-id","updates":{...}}]}. For question operations return {"request_id":"exact packet request ID","operation":"exact operation","question_updates":[{"id":"existing-id","updates":{...}}]}. For PYQ syllabus mapping return {"request_id":"exact packet request ID","operation":"pyq_syllabus_mapping","pyq_mappings":[{"id":"existing-id","microtopic_id":"unit-topic-micro","rationale":"..."}]}. Before finalizing, self-check source support, exact IDs, locks, page citations and operation-specific preservation rules.
"""
    packet_payload={"request":request,"standing_instructions":instructions,"source_policy":policy,"source_manifest":source_meta,"topics":topics,"records":records}
    if operation==PYQ_SYLLABUS_MAPPING_OP:
        packet_payload["batch"]=batch_meta
        packet_payload["canonical_catalog"]=canonical_catalog
    packet={"schema_version":2,"provider":"ChatGPT conversation (manual; no API)","operation":operation,"request":request,
      "source_cache_stats":stats,"source_manifest":source_meta,"standing_instructions":instructions,"source_policy":policy,
      "topics":topics,"records":records}
    if operation==PYQ_SYLLABUS_MAPPING_OP:
        packet["batch"]=batch_meta
        packet["canonical_catalog"]=canonical_catalog
    packet["chatgpt_prompt"]=prompt+ "\n\nPACKET JSON\n"+json.dumps(packet_payload,ensure_ascii=False,separators=(",",":"))
    out_json=args.out_json or OUT_JSON
    out_md=args.out_md or OUT_MD
    out_json.parent.mkdir(parents=True,exist_ok=True)
    out_md.parent.mkdir(parents=True,exist_ok=True)
    out_json.write_text(json.dumps(packet,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    out_md.write_text(make_markdown(packet)+"\n",encoding="utf-8")
    print(f"Prepared {operation} ChatGPT packet: {out_json}; topics={len(topics)} records={len(records)} source_cache={json.dumps(stats,sort_keys=True)}")

if __name__=="__main__":
    main()
