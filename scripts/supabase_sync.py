#!/usr/bin/env python3
"""Synchronize the canonical static Psychology content pools into Supabase.

The GitHub static pools are authoritative. Supabase is a derived delivery copy.
This sync upserts every canonical record and prunes database records that no
longer exist in the static pools, so the database mirrors the canonical pools.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import http.client
import json
import os
import re
import sys
import threading
import time
import urllib.parse

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))
from validate_content import is_record_quarantined
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
BATCH_SIZE = 500
MAX_BATCH_BYTES = 1024 * 1024
PAGE_SIZE = 1000
DELETE_BATCH_SIZE = 200
DEFAULT_WORKERS = 4
MAX_RETRIES = 3
RETRY_BACKOFF_BASE = 0.5
REQUEST_TIMEOUT = 60

_SAFE_IN_VALUE_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_PRINT_LOCK = threading.Lock()

POOLS = [
    ("microtopics", "content/microtopics/micro_topics.json"),
    ("deepDive", "content/deep-dive/deep_dive.json"),
    ("activeRecall", "content/active-recall/active_recall.json"),
    ("revisionGuidance", "content/revision/revision_guidance.json"),
    ("practice", "content/practice/practice_mcqs.json"),
    ("questions", "content/questions/questions.json"),
    ("quickLearn", "content/quick-learn/quick_cards.json"),
]


def _log(message):
    with _PRINT_LOCK:
        print(message, flush=True)


def _resolve_workers(default=DEFAULT_WORKERS):
    raw = os.getenv("SUPABASE_SYNC_WORKERS", "").strip()
    if not raw:
        return default
    try:
        workers = int(raw)
    except ValueError as exc:
        raise SystemExit("SUPABASE_SYNC_WORKERS must be a positive integer.") from exc
    if workers < 1:
        raise SystemExit("SUPABASE_SYNC_WORKERS must be a positive integer.")
    return workers


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def iter_records(content_type, path):
    value = load(ROOT / path)
    if content_type == "questions":
        items = value if isinstance(value, list) else [*(value.get("pyq") or []), *(value.get("practice") or [])]
        for item in items:
            yield item
        return
    if not isinstance(value, dict):
        return
    for item in value.values():
        if isinstance(item, dict):
            yield item


def row(content_type, item):
    mid = item.get("microtopic_id")
    unit = item.get("unit")
    topic = item.get("topic")
    micro = item.get("micro")
    if mid and (unit is None or topic is None or micro is None):
        try:
            unit, topic, micro = [int(x) for x in str(mid).split("-")]
        except (TypeError, ValueError):
            pass
    rid = str(item.get("id") or item.get("microtopic_id") or "")
    if not rid:
        return None
    return {
        "id": rid,
        "content_type": content_type,
        "title": item.get("title") or item.get("question") or "",
        "unit_id": unit,
        "topic_id": topic,
        "micro_id": micro,
        "item_type": item.get("item_type"),
        "session": item.get("session"),
        "question_number": item.get("question_number"),
        "source_tags": item.get("source_tags") or [],
        "content": item,
        "published": not is_record_quarantined(content_type, item),
    }


def iter_upsert_batches(rows, max_rows=BATCH_SIZE, max_bytes=MAX_BATCH_BYTES):
    """Yield (row_count, serialized_json_bytes) batches bounded by row count and byte size."""
    batch_items = []
    batch_bytes = 2  # Opening '[' and closing ']'
    for item in rows:
        encoded = json.dumps(item, ensure_ascii=False).encode("utf-8")
        added = len(encoded) + (1 if batch_items else 0)
        if batch_items and (len(batch_items) >= max_rows or batch_bytes + added > max_bytes):
            yield len(batch_items), b"[" + b",".join(batch_items) + b"]"
            batch_items = []
            batch_bytes = 2
            added = len(encoded)
        batch_items.append(encoded)
        batch_bytes += added
    if batch_items:
        yield len(batch_items), b"[" + b",".join(batch_items) + b"]"


def format_in_filter(values):
    """Format a PostgREST `in.(...)` filter value, quoting IDs with reserved/special characters."""
    formatted = []
    for raw in values:
        text = str(raw)
        if _SAFE_IN_VALUE_RE.match(text):
            formatted.append(text)
        else:
            escaped = text.replace("\\", "\\\\").replace('"', '\\"')
            formatted.append(f'"{escaped}"')
    return f"in.({','.join(formatted)})"


def _is_retryable_status(status):
    return status == 429 or 500 <= status < 600


def _retry_delay(attempt, backoff_base, retry_after=None):
    delay = backoff_base * (2 ** attempt)
    if retry_after:
        try:
            header_delay = float(retry_after)
            if header_delay > 0:
                delay = max(delay, min(header_delay, 30.0))
        except (TypeError, ValueError):
            pass
    return delay


class SupabaseClient:
    """Thread-safe HTTP/1.1 keep-alive client maintaining one connection per worker thread."""

    def __init__(
        self,
        base_url,
        api_key,
        *,
        timeout=REQUEST_TIMEOUT,
        max_retries=MAX_RETRIES,
        backoff_base=RETRY_BACKOFF_BASE,
        ssl_context=None,
        sleep=time.sleep,
    ):
        if not base_url or not api_key:
            raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.")
        parsed = urllib.parse.urlsplit(base_url.rstrip("/"))
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError(f"Invalid SUPABASE_URL: {base_url!r}")
        self.scheme = parsed.scheme
        self.host = parsed.hostname
        self.port = parsed.port or (443 if parsed.scheme == "https" else 80)
        self.base_path = parsed.path.rstrip("/")
        self.api_key = api_key
        self.timeout = timeout
        self.max_retries = max_retries
        self.backoff_base = backoff_base
        self.ssl_context = ssl_context
        self.sleep = sleep
        self._local = threading.local()
        self._connections = []
        self._connections_lock = threading.Lock()
        self._base_headers = {
            "apikey": api_key,
            "Authorization": "Bearer " + api_key,
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
            "Connection": "keep-alive",
        }

    def _create_connection(self):
        if self.scheme == "https":
            conn = http.client.HTTPSConnection(
                self.host,
                self.port,
                timeout=self.timeout,
                context=self.ssl_context,
            )
        else:
            conn = http.client.HTTPConnection(
                self.host,
                self.port,
                timeout=self.timeout,
            )
        with self._connections_lock:
            self._connections.append(conn)
        return conn

    def _get_connection(self):
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = self._create_connection()
            self._local.conn = conn
        return conn

    def _discard_connection(self):
        conn = getattr(self._local, "conn", None)
        self._local.conn = None
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    def close(self):
        with self._connections_lock:
            conns = list(self._connections)
            self._connections.clear()
        self._local.conn = None
        for conn in conns:
            try:
                conn.close()
            except Exception:
                pass

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        self.close()
        return False

    def request(self, path, method="GET", body=None, query="", return_json=False):
        target = f"{self.base_path}/rest/v1/{path}{query}"
        if body is None:
            data = None
        elif isinstance(body, (bytes, bytearray)):
            data = bytes(body)
        else:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")

        for attempt in range(self.max_retries + 1):
            conn = self._get_connection()
            try:
                conn.request(method, target, body=data, headers=self._base_headers)
                response = conn.getresponse()
                raw_bytes = response.read()
                status = response.status
                retry_after = response.getheader("Retry-After")
                if response.will_close:
                    self._discard_connection()
            except (http.client.HTTPException, OSError, TimeoutError):
                self._discard_connection()
                if attempt >= self.max_retries:
                    raise
                self.sleep(_retry_delay(attempt, self.backoff_base))
                continue

            if 200 <= status < 300:
                if not return_json or not raw_bytes:
                    return status
                return json.loads(raw_bytes.decode("utf-8"))

            detail = raw_bytes.decode("utf-8", "replace")
            if _is_retryable_status(status) and attempt < self.max_retries:
                self.sleep(_retry_delay(attempt, self.backoff_base, retry_after))
                continue
            raise RuntimeError(f"Supabase sync failed ({status}): {detail}")


def request(path, method="GET", body=None, query="", return_json=False, client=None):
    if client is not None:
        return client.request(path, method=method, body=body, query=query, return_json=return_json)
    with SupabaseClient(SUPABASE_URL, SUPABASE_KEY) as temp_client:
        return temp_client.request(path, method=method, body=body, query=query, return_json=return_json)


def upsert(rows, client=None, content_type=None, executor=None):
    if not rows:
        return 0
    batches = list(iter_upsert_batches(rows))
    total = len(rows)
    synced = 0
    progress_lock = threading.Lock()
    prefix = f"  {content_type}: " if content_type else "  "

    def send_batch(batch_count, payload):
        nonlocal synced
        request("content_items", "POST", payload, "?on_conflict=content_type,id", client=client)
        with progress_lock:
            synced += batch_count
            current = synced
        _log(f"{prefix}synced {current}/{total}")

    if executor is not None:
        futures = [executor.submit(send_batch, count, payload) for count, payload in batches]
        for future in futures:
            future.result()
    else:
        for count, payload in batches:
            send_batch(count, payload)
    return total


def existing_ids(content_type, client=None):
    found = set()
    last_id = None
    while True:
        params = {
            "select": "id",
            "content_type": f"eq.{content_type}",
            "order": "id.asc",
            "limit": PAGE_SIZE,
        }
        if last_id is not None:
            params["id"] = f"gt.{last_id}"
        query = urllib.parse.urlencode(params)
        data = request("content_items", "GET", query="?" + query, return_json=True, client=client)
        if not isinstance(data, list) or not data:
            return found
        page_ids = [str(item["id"]) for item in data if isinstance(item, dict) and item.get("id") is not None]
        found.update(page_ids)
        if len(data) < PAGE_SIZE or not page_ids:
            return found
        last_id = page_ids[-1]


def prune(content_type, canonical_ids, client=None):
    stale = sorted(existing_ids(content_type, client=client) - canonical_ids)
    if not stale:
        _log(f"  {content_type}: no stale Supabase records")
        return 0
    for start in range(0, len(stale), DELETE_BATCH_SIZE):
        batch = stale[start : start + DELETE_BATCH_SIZE]
        query = urllib.parse.urlencode({
            "content_type": f"eq.{content_type}",
            "id": format_in_filter(batch),
        })
        request("content_items", "DELETE", query="?" + query, client=client)
        _log(f"  {content_type}: pruned {start + len(batch)}/{len(stale)} stale records")
    return len(stale)


def sync_pools(client, workers=DEFAULT_WORKERS):
    loaded_pools = []
    for content_type, relative in POOLS:
        path = ROOT / relative
        if not path.exists():
            _log(f"skip {content_type}: {relative} not found")
            # A missing canonical pool must not silently delete its database data.
            continue
        rows = []
        for item in iter_records(content_type, relative):
            value = row(content_type, item)
            if value:
                rows.append(value)
        _log(f"{content_type}: {len(rows)} canonical records")
        loaded_pools.append((content_type, rows))

    total = sum(len(rows) for _, rows in loaded_pools)
    pruned = 0

    with ThreadPoolExecutor(max_workers=workers) as executor:
        # Phase 1: Upsert all independent batches across all present pools.
        progress = {ct: [0, len(rows)] for ct, rows in loaded_pools}
        progress_lock = threading.Lock()
        upsert_futures = []

        def send_pool_batch(ct, batch_count, payload):
            request("content_items", "POST", payload, "?on_conflict=content_type,id", client=client)
            with progress_lock:
                progress[ct][0] += batch_count
                current, pool_total = progress[ct]
            _log(f"  {ct}: synced {current}/{pool_total}")

        for content_type, rows in loaded_pools:
            for batch_count, payload in iter_upsert_batches(rows):
                upsert_futures.append(executor.submit(send_pool_batch, content_type, batch_count, payload))

        for future in upsert_futures:
            future.result()

        # Phase 2: Prune stale remote rows per pool on the same worker pool & keep-alive connections.
        prune_futures = [
            executor.submit(prune, content_type, {str(x["id"]) for x in rows}, client)
            for content_type, rows in loaded_pools
        ]
        for future in prune_futures:
            pruned += future.result()

    _log(f"Supabase synchronization complete: {total} canonical records synced; {pruned} stale records pruned.")
    return total, pruned


def main():
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.")
    workers = _resolve_workers()
    with SupabaseClient(SUPABASE_URL, SUPABASE_KEY) as client:
        sync_pools(client, workers=workers)


if __name__ == "__main__":
    main()
