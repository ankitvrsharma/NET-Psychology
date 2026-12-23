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
PACKAGE_OPS={"package_rewrite","unit_rewrite","quarantine_remediation","unit_wave"}
PRACTICE_GEN_OP="practice_mcq_generation"
UNIT_TAG_BOOST=1.35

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

def build_unit_tags_map(source_meta=None, registry_path=None):
    """Map source_id -> set of integer unit tags from source_meta or source-registry.json."""
    mapping={}
    if isinstance(source_meta,list):
        for entry in source_meta:
            if not isinstance(entry,dict): continue
            sid=str(entry.get("source_id") or "").strip()
            tags=entry.get("unit_tags")
            if sid and isinstance(tags,list):
                mapping[sid]={int(t) for t in tags if isinstance(t,int) or str(t).isdigit()}
    if not mapping:
        reg_path=Path(registry_path) if registry_path else stc.REGISTRY
        if reg_path.exists():
            reg=stc.load_source_registry(reg_path)
            for entry in reg.get("sources",[]):
                if not isinstance(entry,dict) or entry.get("subject_scope")!=stc.ALLOWED_SCOPE:
                    continue
                sid=str(entry.get("source_id") or "").strip()
                tags=entry.get("unit_tags")
                if sid and isinstance(tags,list):
                    mapping[sid]={int(t) for t in tags if isinstance(t,int) or str(t).isdigit()}
    return mapping


def select_quarantine_and_wave_targets(refs, micro_pool, mode="quarantine_remediation", unit_id="", requested_ids=None, limit=MAX_TOPICS):
    """Prioritize prohibited_source_flagged records first, then legacy_unverified/uncited records."""
    requested=[str(x).strip() for x in (requested_ids or []) if str(x).strip()]
    if requested and "__ALL__" not in requested:
        unknown=sorted(set(requested)-set(refs))
        if unknown:
            raise SystemExit("Unknown target micro-topic IDs: "+", ".join(unknown))
        candidate_ids=requested
    else:
        candidate_ids=list(refs.keys())

    if unit_id:
        candidate_ids=[mid for mid in candidate_ids if str(refs[mid]["unit"])==str(unit_id)]
        if not candidate_ids:
            raise SystemExit("No canonical micro-topics found for unit "+str(unit_id))

    def sort_key(mid):
        rec=micro_pool.get(mid) if isinstance(micro_pool,dict) else {}
        rec=rec if isinstance(rec,dict) else {}
        status=str(rec.get("provenance_status") or "").strip()
        quarantined=bool(rec.get("quarantined_sources"))
        has_citations=isinstance(rec.get("citations"),list) and len(rec["citations"])>0
        if status=="prohibited_source_flagged" or quarantined:
            priority=0
        elif status=="legacy_unverified" or not has_citations:
            priority=1
        elif status!="source_grounded":
            priority=2
        else:
            priority=3
        parts=tuple(int(p) if p.isdigit() else p for p in mid.split("-"))
        return (priority, parts)

    if mode=="quarantine_remediation":
        flagged=[mid for mid in candidate_ids if sort_key(mid)[0]==0]
        if flagged:
            return sorted(flagged, key=sort_key)[:limit]
        # Fall back to ungrounded records if quarantine is already cleared.
        ungrounded=[mid for mid in candidate_ids if sort_key(mid)[0]<3]
        return sorted(ungrounded, key=sort_key)[:limit]

    # unit_wave: prioritize any flagged records first, then legacy_unverified/uncited records in the unit.
    ungrounded=[mid for mid in candidate_ids if sort_key(mid)[0]<3]
    ordered=sorted(ungrounded or candidate_ids, key=sort_key)
    return ordered[:limit]


def select_evidence(ref,chunks,unit_tags_by_source=None):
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
    ref_unit=None
    if ref.get("unit") is not None and str(ref.get("unit")).isdigit():
        ref_unit=int(ref.get("unit"))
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
        unit_matched=False
        if ref_unit is not None and isinstance(unit_tags_by_source,dict):
            tags=unit_tags_by_source.get(source_id)
            if tags and ref_unit in tags:
                score*=UNIT_TAG_BOOST
                unit_matched=True
        row={
            "source":source,
            "source_id":source_id,
            "chunk":index,
            "page_start":page_start,
            "page_end":page_end,
            "page_range":_format_page_range(page_start,page_end),
            "unit_tag_matched":unit_matched,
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
    return "# ChatGPT Content Generation Packet\n\n"+prompt+"\n\n---\n\n## Packet metadata\n\n- Request ID: "+str(packet["request"].get("request_id",""))+"\n- Operation: "+packet["operation"]+"\n- Approved repository source files: "+str(len(packet["source_manifest"]))+"\n- Topic packages: "+str(len(packet["topics"]))+"\n- Additional records: "+str(len(packet.get("records",[])))+"\n\nThe source manifest and excerpts below are the only factual sources permitted for this task. Do not use external resources or general model knowledge.\n\n## Source manifest\n\n"+json.dumps(packet["source_manifest"],ensure_ascii=False,indent=2)+"\n\n## Packet JSON\n\n"+json.dumps({k:v for k,v in packet.items() if k!="chatgpt_prompt"},ensure_ascii=False,indent=2)+"\n"

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--source-triggered",action="store_true")
    parser.add_argument("--mode",choices=["quarantine_remediation","unit_wave"],default=None,help="Prepare a quarantine-remediation or unit-wave grounding packet.")
    parser.add_argument("--unit",default="",help="Target unit ID when running in unit_wave mode.")
    parser.add_argument("--max-topics",type=int,default=MAX_TOPICS,help="Maximum micro-topics to include in a wave packet.")
    args=parser.parse_args()
    request=stc.load(REQUEST) if REQUEST.exists() else {}
    if args.mode:
        operation=args.mode
        request={**request,"operation":operation,"target_unit_id":args.unit or request.get("target_unit_id",""),"request_id":request.get("request_id") or f"{operation}-wave"}
    else:
        operation="package_rewrite" if args.source_triggered else str(request.get("operation") or "package_rewrite")
    if args.source_triggered:
        request={**request,"operation":"package_rewrite","target_microtopics":[],"target_record_ids":[],"request_id":"source-triggered"}
    if operation not in PACKAGE_OPS|{PRACTICE_GEN_OP,"quick_cards_rewrite","mcq_improvement","pyq_improvement","pyq_key_correction"}:
        raise SystemExit("Unsupported content operation: "+operation)
    syllabus=stc.load(stc.SYLLABUS); refs=stc.canonical(syllabus)
    source_chunks,source_meta,stats=stc.load_source_library()
    unit_tags_by_source=build_unit_tags_map(source_meta)
    instructions=stc.load(INSTRUCTIONS); policy=stc.load(POLICY)
    verification=stc.load(VERIFICATION) if VERIFICATION.exists() else {"items":{}}
    statuses=verification.get("items") or {}
    requested_ids=[str(x).strip() for x in (request.get("target_record_ids") if operation in {"quick_cards_rewrite","mcq_improvement","pyq_improvement","pyq_key_correction"} else request.get("target_microtopics",[])) if str(x).strip()]
    unit_id=str(args.unit or request.get("target_unit_id") or "").strip()
    if operation in {"quarantine_remediation","unit_wave"}:
        micro_pool=stc.load(stc.MICRO) if stc.MICRO.exists() else {}
        if operation=="unit_wave" and not unit_id:
            raise SystemExit("unit_wave mode requires --unit or target_unit_id.")
        target_ids=select_quarantine_and_wave_targets(
            refs, micro_pool, mode=operation, unit_id=unit_id, requested_ids=requested_ids, limit=args.max_topics
        )
        if not target_ids:
            raise SystemExit("No eligible micro-topics found for "+operation+(" in unit "+unit_id if unit_id else "")+".")
    elif operation=="unit_rewrite":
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
        ref=refs[mid]; excerpts=select_evidence(ref,source_chunks,unit_tags_by_source=unit_tags_by_source)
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
    quick=stc.load(stc.QUICK) if operation=="quick_cards_rewrite" else {}
    qstore=stc.load(stc.QUESTIONS) if operation in {"mcq_improvement","pyq_improvement","pyq_key_correction"} else {}
    ledger_entries=(stc.load(LEDGER).get("entries") or {}) if operation=="pyq_key_correction" and LEDGER.exists() else {}
    if operation=="quick_cards_rewrite":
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
      "quarantine_remediation":{
        "target_microtopics":"exact list of quarantined/ungrounded micro-topic IDs prioritized for remediation",
        "packages":"complete connected package objects removing all prohibited external-source prose and grounding every claim in registered paper2_psychology textbooks with page-level citations"
      },
      "unit_wave":{
        "target_microtopics":"exact list of ungrounded micro-topic IDs in the selected unit wave",
        "packages":"complete connected package objects grounded in unit-tagged registered paper2_psychology textbooks with page-level citations"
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
For every returned record use its existing ID exactly. Only return the keys permitted by the output contract. Do not create new cards/questions or change mappings.
Return valid JSON only, no Markdown fences. For package operations return {"request_id":"exact packet request ID","operation":"exact operation","target_microtopics":[...],"packages":[{"microtopic_id":"...","core_explanation":"...","detailed_explanation":"...","recall_prompts":[...],"cross_references":[...],"revision_guidance":{...},"practice_mcqs":[...],"sources":["<source_id>"],"citations":[{"source_id":"<source_id>","pages":"<page_range>","scope":"core_explanation"}]}]}. For Quick Learn return {"request_id":"exact packet request ID","operation":"exact operation","quick_cards":[{"id":"existing-id","updates":{...}}]}. For question operations return {"request_id":"exact packet request ID","operation":"exact operation","question_updates":[{"id":"existing-id","updates":{...}}]}. Before finalizing, self-check source support, exact IDs, locks, page citations and operation-specific preservation rules.
"""
    packet={"schema_version":2,"provider":"ChatGPT conversation (manual; no API)","operation":operation,"request":request,
      "source_cache_stats":stats,"source_manifest":source_meta,"standing_instructions":instructions,"source_policy":policy,
      "topics":topics,"records":records,"chatgpt_prompt":prompt+ "\n\nPACKET JSON\n"+json.dumps({"request":request,"standing_instructions":instructions,"source_policy":policy,"source_manifest":source_meta,"topics":topics,"records":records},ensure_ascii=False,separators=(",",":"))}
    OUT_JSON.parent.mkdir(parents=True,exist_ok=True)
    OUT_JSON.write_text(json.dumps(packet,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    OUT_MD.write_text(make_markdown(packet)+"\n",encoding="utf-8")
    print(f"Prepared {operation} ChatGPT packet: {OUT_JSON}; topics={len(topics)} records={len(records)} source_cache={json.dumps(stats,sort_keys=True)}")

if __name__=="__main__":
    main()
