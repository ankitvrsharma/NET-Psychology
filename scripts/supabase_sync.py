#!/usr/bin/env python3
"""Synchronize the canonical static Psychology content pools into Supabase.

The GitHub static pools are authoritative. Supabase is a derived delivery copy.
This sync upserts every canonical record and prunes database records that no
longer exist in the static pools, so the database mirrors the canonical pools.
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
import http.client
import json
import os
from pathlib import Path
import re
import threading
import time
import urllib.parse

ROOT = Path(__file__).resolve().parents[1]
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
UPSERT_BATCH_SIZE = 500
BATCH_SIZE = UPSERT_BATCH_SIZE
MAX_BATCH_BYTES = 1024 * 1024
PAGE_SIZE = 1000
DELETE_BATCH_SIZE = 200
DEFAULT_MAX_WORKERS = 4
MAX_RETRIES = 3
RETRY_BACKOFF_SECONDS = 0.5
REQUEST_TIMEOUT = 60

_SAFE_IN_VALUE_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_RETRYABLE_EXCEPTIONS = (
    http.client.RemoteDisconnected,
    http.client.BadStatusLine,
    http.client.CannotSendRequest,
    http.client.IncompleteRead,
    http.client.ResponseNotReady,
    ConnectionError,
    TimeoutError,
    OSError,
)

POOLS = [
    ("microtopics", "content/microtopics/micro_topics.json"),
    ("deepDive", "content/deep-dive/deep_dive.json"),
    ("activeRecall", "content/active-recall/active_recall.json"),
    ("revisionGuidance", "content/revision/revision_guidance.json"),
    ("practice", "content/practice/practice_mcqs.json"),
    ("questions", "content/questions/questions.json"),
    ("quickLearn", "content/quick-learn/quick_cards.json"),
]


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
        "published": True,
    }


def get_max_workers():
    raw = os.getenv("SUPABASE_SYNC_WORKERS", "").strip()
    if not raw:
        return DEFAULT_MAX_WORKERS
    try:
        workers = int(raw)
    except ValueError as exc:
        raise ValueError(f"SUPABASE_SYNC_WORKERS must be a positive integer, got {raw!r}") from exc
    if workers < 1:
        raise ValueError(f"SUPABASE_SYNC_WORKERS must be >= 1, got {workers}")
    return workers


def _is_retryable_status(status):
    return status == 429 or 500 <= status < 600


def _retry_delay(attempt, backoff_base, retry_after_header=None):
    if retry_after_header:
        try:
            parsed = float(retry_after_header.strip())
            if parsed >= 0:
                return min(parsed, 30.0)
        except ValueError:
            pass
    return backoff_base * (2 ** attempt)


class SupabaseClient:
    """Thread-safe HTTP/1.1 keep-alive client for Supabase PostgREST."""

    def __init__(
        self,
        base_url=None,
        api_key=None,
        timeout=REQUEST_TIMEOUT,
        max_retries=MAX_RETRIES,
        backoff_base=RETRY_BACKOFF_SECONDS,
        ssl_context=None,
    ):
        url = (SUPABASE_URL if base_url is None else base_url).rstrip("/")
        key = (SUPABASE_KEY if api_key is None else api_key).strip()
        if not url or not key:
            raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.")
        parsed = urllib.parse.urlsplit(url)
        if parsed.scheme not in ("https", "http") or not parsed.hostname:
            raise ValueError(f"Invalid SUPABASE_URL: {url!r}")
        self._scheme = parsed.scheme
        self._host = parsed.hostname
        self._port = parsed.port
        self._base_path = parsed.path.rstrip("/")
        self._api_key = key
        self._timeout = timeout
        self._max_retries = max_retries
        self._backoff_base = backoff_base
        self._ssl_context = ssl_context
        self._local = threading.local()
        self._lock = threading.Lock()
        self._connections = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        self.close()
        return False

    def _new_connection(self):
        if self._scheme == "https":
            conn = http.client.HTTPSConnection(
                self._host,
                port=self._port,
                timeout=self._timeout,
                context=self._ssl_context,
            )
        else:
            conn = http.client.HTTPConnection(
                self._host,
                port=self._port,
                timeout=self._timeout,
            )
        with self._lock:
            self._connections.append(conn)
        return conn

    def _get_connection(self):
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = self._new_connection()
            self._local.conn = conn
        return conn

    def _discard_connection(self):
        conn = getattr(self._local, "conn", None)
        self._local.conn = None
        if conn is not None:
            with self._lock:
                try:
                    self._connections.remove(conn)
                except ValueError:
                    pass
            try:
                conn.close()
            except OSError:
                pass

    def close(self):
        with self._lock:
            conns = list(self._connections)
            self._connections.clear()
        self._local.conn = None
        for conn in conns:
            try:
                conn.close()
            except OSError:
                pass

    def request(self, path, method="GET", body=None, query="", return_json=False):
        target = f"{self._base_path}/rest/v1/{path}{query}"
        if body is None:
            data = None
        elif isinstance(body, (bytes, bytearray)):
            data = bytes(body)
        else:
            data = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

        headers = {
            "apikey": self._api_key,
            "Authorization": "Bearer " + self._api_key,
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
            "Connection": "keep-alive",
        }
        if data is not None:
            headers["Content-Length"] = str(len(data))

        for attempt in range(self._max_retries + 1):
            conn = self._get_connection()
            try:
                conn.request(method, target, body=data, headers=headers)
                response = conn.getresponse()
                raw_bytes = response.read()
                status = response.status
                will_close = response.will_close or (
                    response.getheader("Connection", "").lower() == "close"
                )
                retry_after = response.getheader("Retry-After")
            except _RETRYABLE_EXCEPTIONS:
                self._discard_connection()
                if attempt >= self._max_retries:
                    raise
                delay = _retry_delay(attempt, self._backoff_base)
                if delay > 0:
                    time.sleep(delay)
                continue

            if will_close:
                self._discard_connection()

            if 200 <= status < 300:
                if return_json and raw_bytes:
                    return json.loads(raw_bytes.decode("utf-8"))
                return status

            detail = raw_bytes.decode("utf-8", "replace")
            if _is_retryable_status(status) and attempt < self._max_retries:
                delay = _retry_delay(attempt, self._backoff_base, retry_after)
                if delay > 0:
                    time.sleep(delay)
                continue

            raise RuntimeError(f"Supabase sync failed ({status}): {detail}")


def request(path, method="GET", body=None, query="", return_json=False, client=None):
    if client is not None:
        return client.request(path, method=method, body=body, query=query, return_json=return_json)
    with SupabaseClient() as ephemeral:
        return ephemeral.request(path, method=method, body=body, query=query, return_json=return_json)


def chunk_upsert_batches(rows, max_rows=UPSERT_BATCH_SIZE, max_bytes=MAX_BATCH_BYTES):
    """Yield (row_count, json_bytes) batches bounded by both row count and UTF-8 byte length."""
    batch_items = []
    batch_bytes = 2  # JSON array brackets: []
    for item in rows:
        encoded = json.dumps(item, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        added_bytes = len(encoded) + (1 if batch_items else 0)  # comma separator
        if batch_items and (len(batch_items) >= max_rows or batch_bytes + added_bytes > max_bytes):
            yield len(batch_items), b"[" + b",".join(batch_items) + b"]"
            batch_items = [encoded]
            batch_bytes = 2 + len(encoded)
        else:
            batch_items.append(encoded)
            batch_bytes += added_bytes
    if batch_items:
        yield len(batch_items), b"[" + b",".join(batch_items) + b"]"


def format_in_filter(ids):
    """Format IDs for a PostgREST `id=in.(...)` filter, quoting reserved characters."""
    formatted = []
    for raw_id in ids:
        value = str(raw_id)
        if _SAFE_IN_VALUE_RE.match(value):
            formatted.append(value)
        else:
            escaped = value.replace("\\", "\\\\").replace('"', '\\"')
            formatted.append(f'"{escaped}"')
    return f"in.({','.join(formatted)})"


def upsert(rows, client=None, content_type=None, executor=None, log_lock=None):
    if not rows:
        return 0
    batches = list(chunk_upsert_batches(rows))
    total = len(rows)
    synced = 0
    lock = log_lock or threading.Lock()
    prefix = f"{content_type}: " if content_type else ""

    def _send(payload_bytes, count):
        request(
            "content_items",
            "POST",
            payload_bytes,
            "?on_conflict=content_type,id",
            client=client,
        )
        return count

    if executor is None or len(batches) <= 1:
        for count, payload in batches:
            synced += _send(payload, count)
            with lock:
                print(f"  {prefix}synced {synced}/{total}")
        return total

    futures = [executor.submit(_send, payload, count) for count, payload in batches]
    for future in as_completed(futures):
        count = future.result()
        with lock:
            synced += count
            print(f"  {prefix}synced {synced}/{total}")
    return total


def existing_ids(content_type, client=None, page_size=PAGE_SIZE):
    found = set()
    last_id = None
    while True:
        params = [
            ("select", "id"),
            ("content_type", f"eq.{content_type}"),
            ("order", "id.asc"),
            ("limit", str(page_size)),
        ]
        if last_id is not None:
            params.append(("id", f"gt.{last_id}"))
        query = urllib.parse.urlencode(params)
        data = request("content_items", "GET", query="?" + query, return_json=True, client=client)
        if not isinstance(data, list) or not data:
            return found
        page_last_id = None
        for item in data:
            if isinstance(item, dict) and item.get("id") is not None:
                item_id = str(item["id"])
                found.add(item_id)
                page_last_id = item_id
        if len(data) < page_size or page_last_id is None or page_last_id == last_id:
            return found
        last_id = page_last_id


def delete_stale_ids(content_type, stale_ids, client=None, executor=None, log_lock=None):
    stale = sorted(stale_ids)
    if not stale:
        return 0
    batches = [
        stale[start : start + DELETE_BATCH_SIZE]
        for start in range(0, len(stale), DELETE_BATCH_SIZE)
    ]
    total = len(stale)
    pruned = 0
    lock = log_lock or threading.Lock()

    def _delete_batch(batch):
        query = urllib.parse.urlencode(
            {
                "content_type": f"eq.{content_type}",
                "id": format_in_filter(batch),
            }
        )
        request("content_items", "DELETE", query="?" + query, client=client)
        return len(batch)

    if executor is None or len(batches) <= 1:
        for batch in batches:
            pruned += _delete_batch(batch)
            with lock:
                print(f"  {content_type}: pruned {pruned}/{total} stale records")
        return total

    futures = [executor.submit(_delete_batch, batch) for batch in batches]
    for future in as_completed(futures):
        count = future.result()
        with lock:
            pruned += count
            print(f"  {content_type}: pruned {pruned}/{total} stale records")
    return total


def prune(content_type, canonical_ids, client=None, executor=None, log_lock=None):
    stale = sorted(existing_ids(content_type, client=client) - canonical_ids)
    if not stale:
        lock = log_lock or threading.Lock()
        with lock:
            print(f"  {content_type}: no stale Supabase records")
        return 0
    return delete_stale_ids(content_type, stale, client=client, executor=executor, log_lock=log_lock)


def main():
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.")

    workers = get_max_workers()
    pool_plans = []
    for content_type, relative in POOLS:
        path = ROOT / relative
        if not path.exists():
            print(f"skip {content_type}: {relative} not found")
            # A missing canonical pool must not silently delete its database data.
            continue
        rows = []
        for item in iter_records(content_type, relative):
            value = row(content_type, item)
            if value:
                rows.append(value)
        print(f"{content_type}: {len(rows)} canonical records")
        pool_plans.append(
            {
                "content_type": content_type,
                "row_count": len(rows),
                "batches": list(chunk_upsert_batches(rows)),
                "canonical_ids": {str(x["id"]) for x in rows},
            }
        )

    total = sum(plan["row_count"] for plan in pool_plans)
    pruned = 0
    log_lock = threading.Lock()
    synced_counts = {plan["content_type"]: 0 for plan in pool_plans}

    with SupabaseClient() as client, ThreadPoolExecutor(max_workers=workers) as executor:
        upsert_futures = {}
        existing_futures = {}

        for plan in pool_plans:
            content_type = plan["content_type"]
            existing_futures[executor.submit(existing_ids, content_type, client)] = plan
            for count, payload in plan["batches"]:
                fut = executor.submit(
                    client.request,
                    "content_items",
                    "POST",
                    payload,
                    "?on_conflict=content_type,id",
                )
                upsert_futures[fut] = (content_type, count, plan["row_count"])

        # Wait for all upserts and keyset ID scans to succeed before issuing any DELETEs.
        for fut in as_completed(upsert_futures):
            fut.result()
            content_type, count, pool_total = upsert_futures[fut]
            with log_lock:
                synced_counts[content_type] += count
                print(f"  {content_type}: synced {synced_counts[content_type]}/{pool_total}")

        stale_by_pool = {}
        for fut in as_completed(existing_futures):
            plan = existing_futures[fut]
            remote_ids = fut.result()
            stale = sorted(remote_ids - plan["canonical_ids"])
            stale_by_pool[plan["content_type"]] = stale

        delete_futures = {}
        pruned_counts = {}
        for plan in pool_plans:
            content_type = plan["content_type"]
            stale = stale_by_pool[content_type]
            if not stale:
                print(f"  {content_type}: no stale Supabase records")
                continue
            pruned_counts[content_type] = 0
            for start in range(0, len(stale), DELETE_BATCH_SIZE):
                batch = stale[start : start + DELETE_BATCH_SIZE]
                query = urllib.parse.urlencode(
                    {
                        "content_type": f"eq.{content_type}",
                        "id": format_in_filter(batch),
                    }
                )
                fut = executor.submit(
                    client.request,
                    "content_items",
                    "DELETE",
                    None,
                    "?" + query,
                )
                delete_futures[fut] = (content_type, len(batch), len(stale))

        for fut in as_completed(delete_futures):
            fut.result()
            content_type, count, stale_total = delete_futures[fut]
            pruned += count
            with log_lock:
                pruned_counts[content_type] += count
                print(f"  {content_type}: pruned {pruned_counts[content_type]}/{stale_total} stale records")

    print(
        f"Supabase synchronization complete: {total} canonical records synced; "
        f"{pruned} stale records pruned."
    )


if __name__ == "__main__":
    main()
