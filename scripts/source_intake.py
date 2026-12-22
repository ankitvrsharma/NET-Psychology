#!/usr/bin/env python3
"""Validate and inventory source files uploaded to sources/inbox."""
from pathlib import Path
import hashlib, json, subprocess, sys

ROOT=Path(__file__).resolve().parents[1]
INBOX=ROOT/"sources"/"inbox"
REGISTRY=ROOT/"sources"/"source-registry.json"
SUPPORTED={".pdf",".docx",".pptx",".txt",".md",".csv",".tsv",".json"}
ALLOWED_SCOPE="paper2_psychology"

def sha256(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):
            h.update(chunk)
    return h.hexdigest()

def pdf_pages(path):
    try:
        out=subprocess.run(["pdfinfo",str(path)],capture_output=True,text=True,check=True).stdout
        for line in out.splitlines():
            if line.startswith("Pages:"):
                return int(line.split(":",1)[1].strip())
    except Exception:
        pass
    try:
        import pypdf
        return len(pypdf.PdfReader(str(path)).pages)
    except Exception:
        return None

def load_registry(registry_path=REGISTRY):
    registry_path=Path(registry_path)
    if not registry_path.exists():
        raise SystemExit(f"Missing canonical source registry: {registry_path}")
    data=json.loads(registry_path.read_text(encoding="utf-8"))
    if not isinstance(data,dict) or not isinstance(data.get("sources"),list):
        raise SystemExit(f"Invalid source registry format: {registry_path}")
    return data

def validate_inbox(inbox=INBOX,registry_path=REGISTRY,root=ROOT):
    inbox=Path(inbox)
    root=Path(root)
    inbox.mkdir(parents=True,exist_ok=True)
    registry=load_registry(registry_path)
    by_path={}
    by_sha={}
    for entry in registry.get("sources",[]):
        if not isinstance(entry,dict):
            continue
        p=str(entry.get("path","")).replace("\\","/")
        s=str(entry.get("sha256","")).strip().lower()
        if p:
            by_path[p]=entry
        if s:
            by_sha[s]=entry

    items=[]
    unsupported=[]
    unregistered=[]
    out_of_scope=[]
    hash_mismatches=[]
    seen_paths=set()

    for p in sorted(inbox.rglob("*")):
        if not p.is_file() or p.name==".gitkeep":
            continue
        ext=p.suffix.lower()
        rel=str(p.relative_to(root)).replace("\\","/")
        seen_paths.add(rel)
        digest=sha256(p)
        supported=ext in SUPPORTED
        entry=by_path.get(rel) or by_sha.get(digest)
        item={
            "path":rel,
            "filename":p.name,
            "extension":ext,
            "bytes":p.stat().st_size,
            "sha256":digest,
            "supported":supported,
            "source_id":entry.get("source_id") if entry else None,
            "subject_scope":entry.get("subject_scope") if entry else None,
        }
        if ext==".pdf":
            item["pages"]=pdf_pages(p)
        items.append(item)

        if not supported:
            unsupported.append({
                "path":rel,
                "extension":ext,
                "remediation":"Convert to a supported format or remove from sources/inbox/.",
            })
            continue

        if entry is None:
            unregistered.append({
                "path":rel,
                "sha256":digest,
                "remediation":"Register this file in sources/source-registry.json with its source_id, sha256, and subject_scope, or remove it from sources/inbox/.",
            })
            continue

        scope=str(entry.get("subject_scope","")).strip()
        if scope!=ALLOWED_SCOPE:
            out_of_scope.append({
                "path":rel,
                "source_id":entry.get("source_id"),
                "subject_scope":scope or "unspecified",
                "remediation":"Move this out-of-scope file out of sources/inbox/ (e.g. to sources/out-of-scope/) or remove it.",
            })
            continue

        expected_path=str(entry.get("path","")).replace("\\","/")
        if expected_path!=rel:
            unregistered.append({
                "path":rel,
                "sha256":digest,
                "remediation":f"File path does not match registered path {expected_path}; update sources/source-registry.json or restore the canonical filename.",
            })
            continue

        expected_sha=str(entry.get("sha256","")).strip().lower()
        if expected_sha!=digest:
            hash_mismatches.append({
                "path":rel,
                "source_id":entry.get("source_id"),
                "expected_sha256":expected_sha,
                "actual_sha256":digest,
                "remediation":"Verify the source file was not corrupted and update sha256 in sources/source-registry.json if the replacement is intentional.",
            })

    missing_registered=[]
    for entry in registry.get("sources",[]):
        if not isinstance(entry,dict):
            continue
        if entry.get("subject_scope")!=ALLOWED_SCOPE:
            continue
        rel=str(entry.get("path","")).replace("\\","/")
        if rel not in seen_paths:
            missing_registered.append({
                "source_id":entry.get("source_id"),
                "path":rel,
                "remediation":"Restore the missing Paper 2 source file to sources/inbox/ or remove its active entry from sources/source-registry.json.",
            })

    ok=not (unsupported or unregistered or out_of_scope or hash_mismatches or missing_registered)
    approved_count=len(items)-len(unsupported)-len(unregistered)-len(out_of_scope)-len(hash_mismatches)
    result={
        "schema_version":2,
        "ok":ok,
        "registry":str(Path(registry_path).relative_to(root)).replace("\\","/") if Path(registry_path).is_relative_to(root) else str(registry_path),
        "source_count":len(items),
        "approved_count":max(0,approved_count),
        "unsupported":unsupported,
        "unregistered":unregistered,
        "out_of_scope":out_of_scope,
        "hash_mismatches":hash_mismatches,
        "missing_registered":missing_registered,
        "sources":items,
    }
    return result, (0 if ok else 1)

def main():
    result,code=validate_inbox()
    print(json.dumps(result,indent=2,ensure_ascii=False))
    return code

if __name__=="__main__":
    raise SystemExit(main())
