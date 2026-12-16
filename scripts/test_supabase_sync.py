"""Unit and integration tests for scripts/supabase_sync.py."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.parse

from scripts import supabase_sync


def parse_postgrest_in_list(expr):
    """Parse a PostgREST `in.(...)` filter expression back into raw string IDs."""
    assert expr.startswith("in.(") and expr.endswith(")"), f"Invalid in filter: {expr!r}"
    inner = expr[4:-1]
    if not inner:
        return []
    result = []
    idx = 0
    n = len(inner)
    while idx < n:
        if inner[idx] == '"':
            idx += 1
            buf = []
            while idx < n:
                ch = inner[idx]
                if ch == "\\" and idx + 1 < n:
                    buf.append(inner[idx + 1])
                    idx += 2
                elif ch == '"':
                    idx += 1
                    break
                else:
                    buf.append(ch)
                    idx += 1
            result.append("".join(buf))
            if idx < n and inner[idx] == ",":
                idx += 1
        else:
            start = idx
            while idx < n and inner[idx] != ",":
                idx += 1
            result.append(inner[start:idx])
            if idx < n and inner[idx] == ",":
                idx += 1
    return result


class MockPostgRESTServer:
    """Local HTTP/1.1 keep-alive mock PostgREST server with connection counting."""

    def __init__(self, initial_db=None, drop_keepalive_once=False, scripted_statuses=None):
        self.db = {k: dict(v) for k, v in (initial_db or {}).items()}
        self.lock = threading.Lock()
        self.requests = []
        self.tcp_connections = 0
        self.drop_keepalive_once = drop_keepalive_once
        self.dropped_once = False
        self.scripted_statuses = list(scripted_statuses or [])

        outer = self

        class CountingServer(ThreadingHTTPServer):
            allow_reuse_address = True
            daemon_threads = True

            def get_request(self):
                conn, addr = super().get_request()
                with outer.lock:
                    outer.tcp_connections += 1
                return conn, addr

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format, *args):
                pass

            def _handle(self, method):
                length = int(self.headers.get("Content-Length", "0") or 0)
                body = self.rfile.read(length) if length > 0 else b""
                parsed = urllib.parse.urlsplit(self.path)
                params = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)

                with outer.lock:
                    if outer.drop_keepalive_once and len(outer.requests) == 1 and not outer.dropped_once:
                        outer.dropped_once = True
                        self.close_connection = True
                        self.connection.close()
                        return

                    outer.requests.append(
                        {
                            "method": method,
                            "path": parsed.path,
                            "query": parsed.query,
                            "params": params,
                            "headers": dict(self.headers),
                            "body_len": len(body),
                        }
                    )

                    if outer.scripted_statuses:
                        status, detail = outer.scripted_statuses.pop(0)
                        payload = detail.encode("utf-8")
                        self.send_response(status)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(payload)))
                        self.send_header("Connection", "keep-alive")
                        self.end_headers()
                        self.wfile.write(payload)
                        return

                    if method == "POST":
                        rows = json.loads(body.decode("utf-8"))
                        for item in rows:
                            ct = item["content_type"]
                            outer.db.setdefault(ct, {})[str(item["id"])] = item
                        self.send_response(201)
                        self.send_header("Content-Length", "0")
                        self.send_header("Connection", "keep-alive")
                        self.end_headers()
                        return

                    if method == "GET":
                        ct_param = params.get("content_type", [""])[0]
                        assert ct_param.startswith("eq."), f"Unexpected content_type filter: {ct_param}"
                        ct = ct_param[3:]
                        limit = int(params.get("limit", ["1000"])[0])
                        id_filter = params.get("id", [None])[0]
                        all_ids = sorted(outer.db.get(ct, {}).keys())
                        if id_filter is not None:
                            assert id_filter.startswith("gt."), f"Unexpected id filter: {id_filter}"
                            cursor = id_filter[3:]
                            all_ids = [i for i in all_ids if i > cursor]
                        page = [{"id": i} for i in all_ids[:limit]]
                        payload = json.dumps(page).encode("utf-8")
                        self.send_response(200)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(payload)))
                        self.send_header("Connection", "keep-alive")
                        self.end_headers()
                        self.wfile.write(payload)
                        return

                    if method == "DELETE":
                        ct_param = params.get("content_type", [""])[0]
                        assert ct_param.startswith("eq."), f"Unexpected content_type filter: {ct_param}"
                        ct = ct_param[3:]
                        in_expr = params.get("id", [""])[0]
                        ids_to_delete = parse_postgrest_in_list(in_expr)
                        bucket = outer.db.setdefault(ct, {})
                        for rid in ids_to_delete:
                            bucket.pop(rid, None)
                        self.send_response(204)
                        self.send_header("Content-Length", "0")
                        self.send_header("Connection", "keep-alive")
                        self.end_headers()
                        return

            def do_GET(self):
                self._handle("GET")

            def do_POST(self):
                self._handle("POST")

            def do_DELETE(self):
                self._handle("DELETE")

        self.server = CountingServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, exc_type, exc, tb):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        return False


class KeysetPaginationTests(unittest.TestCase):
    def test_empty_single_and_multipage_pools(self):
        initial_db = {
            "practice": {},
            "microtopics": {f"m-{i:04d}": {"id": f"m-{i:04d}"} for i in range(549)},
            "questions": {f"q-{i:04d}": {"id": f"q-{i:04d}"} for i in range(1583)},
            "quickLearn": {f"ql-{i:04d}": {"id": f"ql-{i:04d}"} for i in range(3087)},
            "exactBoundary": {f"b-{i:04d}": {"id": f"b-{i:04d}"} for i in range(1000)},
        }
        with MockPostgRESTServer(initial_db=initial_db) as server:
            with supabase_sync.SupabaseClient(base_url=server.url, api_key="test-key", backoff_base=0) as client:
                # Empty pool: practice -> 1 GET
                start_reqs = len(server.requests)
                self.assertEqual(supabase_sync.existing_ids("practice", client=client), set())
                self.assertEqual(len(server.requests) - start_reqs, 1)

                # Single-page pool: microtopics (549) -> 1 GET
                start_reqs = len(server.requests)
                micro_ids = supabase_sync.existing_ids("microtopics", client=client)
                self.assertEqual(micro_ids, set(initial_db["microtopics"].keys()))
                self.assertEqual(len(server.requests) - start_reqs, 1)

                # Multi-page pool: questions (1583) -> 2 GETs
                start_reqs = len(server.requests)
                q_ids = supabase_sync.existing_ids("questions", client=client)
                self.assertEqual(q_ids, set(initial_db["questions"].keys()))
                q_reqs = server.requests[start_reqs:]
                self.assertEqual(len(q_reqs), 2)
                self.assertEqual(q_reqs[0]["params"]["order"], ["id.asc"])
                self.assertEqual(q_reqs[0]["params"]["limit"], ["1000"])
                self.assertNotIn("id", q_reqs[0]["params"])
                self.assertNotIn("offset", q_reqs[0]["params"])
                self.assertEqual(q_reqs[1]["params"]["id"], ["gt.q-0999"])

                # Multi-page pool: quickLearn (3087) -> 4 GETs
                start_reqs = len(server.requests)
                ql_ids = supabase_sync.existing_ids("quickLearn", client=client)
                self.assertEqual(ql_ids, set(initial_db["quickLearn"].keys()))
                self.assertEqual(len(server.requests) - start_reqs, 4)

                # Exact multiple-of-1000 boundary -> 2 GETs (second returns [])
                start_reqs = len(server.requests)
                b_ids = supabase_sync.existing_ids("exactBoundary", client=client)
                self.assertEqual(b_ids, set(initial_db["exactBoundary"].keys()))
                self.assertEqual(len(server.requests) - start_reqs, 2)

                # All 10 GET requests reused a single TCP keep-alive connection!
                self.assertEqual(server.tcp_connections, 1)


class BatchingTests(unittest.TestCase):
    def test_respects_row_and_byte_limits(self):
        rows = [{"id": f"r-{i}", "payload": "x" * 2500} for i in range(600)]
        batches = list(supabase_sync.chunk_upsert_batches(rows, max_rows=500, max_bytes=1024 * 1024))
        self.assertGreater(len(batches), 1)
        total_rows = 0
        decoded_ids = []
        for count, payload in batches:
            self.assertLessEqual(count, 500)
            self.assertLessEqual(len(payload), 1024 * 1024)
            parsed = json.loads(payload.decode("utf-8"))
            self.assertEqual(len(parsed), count)
            total_rows += count
            decoded_ids.extend(item["id"] for item in parsed)
        self.assertEqual(total_rows, 600)
        self.assertEqual(decoded_ids, [r["id"] for r in rows])

    def test_oversized_single_row_is_not_dropped(self):
        big_row = {"id": "huge-1", "payload": "y" * 2048}
        batches = list(supabase_sync.chunk_upsert_batches([big_row], max_rows=500, max_bytes=1024))
        self.assertEqual(len(batches), 1)
        self.assertEqual(batches[0][0], 1)
        self.assertEqual(json.loads(batches[0][1].decode("utf-8")), [big_row])


class PruningAndMissingFileTests(unittest.TestCase):
    def test_delete_handles_special_characters_and_200_batch_limit(self):
        special_ids = [
            "simple-1_2",
            "has,comma",
            'has"quote',
            "has\\backslash",
            "has(paren)and)close",
            "has space & ampersand",
            "has.dot:colon",
            "unicode-π-ψ",
        ]
        bulk_stale = [f"stale-{i:04d}" for i in range(442)]
        all_stale = special_ids + bulk_stale  # 450 total stale IDs -> 3 DELETE batches (200, 200, 50)
        keep_ids = {"keep-1", "keep-2"}
        initial_db = {
            "questions": {rid: {"id": rid} for rid in [*all_stale, *keep_ids]},
        }
        with MockPostgRESTServer(initial_db=initial_db) as server:
            with supabase_sync.SupabaseClient(base_url=server.url, api_key="test-key", backoff_base=0) as client:
                pruned = supabase_sync.prune("questions", keep_ids, client=client)
                self.assertEqual(pruned, 450)
                self.assertEqual(set(server.db["questions"].keys()), keep_ids)

                delete_reqs = [r for r in server.requests if r["method"] == "DELETE"]
                self.assertEqual(len(delete_reqs), 3)
                batch_sizes = [
                    len(parse_postgrest_in_list(req["params"]["id"][0]))
                    for req in delete_reqs
                ]
                self.assertEqual(sorted(batch_sizes), [50, 200, 200])

    def test_missing_local_pool_file_skips_without_deleting_remote_rows(self):
        initial_db = {
            "microtopics": {"1-1-1": {"id": "1-1-1", "content_type": "microtopics"}},
            "deepDive": {"1-1-1": {"id": "1-1-1", "content_type": "deepDive"}},
        }
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_root = Path(tmpdir)
            micro_path = tmp_root / "content/microtopics/micro_topics.json"
            micro_path.parent.mkdir(parents=True, exist_ok=True)
            micro_path.write_text(
                json.dumps({"1-1-1": {"id": "1-1-1", "title": "Intro"}}),
                encoding="utf-8",
            )
            # deepDive and all other pool files intentionally missing!

            with MockPostgRESTServer(initial_db=initial_db) as server:
                with (
                    patch.object(supabase_sync, "ROOT", tmp_root),
                    patch.object(supabase_sync, "SUPABASE_URL", server.url),
                    patch.object(supabase_sync, "SUPABASE_KEY", "test-key"),
                ):
                    supabase_sync.main()

                # deepDive remote row MUST remain untouched; no GET or DELETE for deepDive
                self.assertIn("1-1-1", server.db["deepDive"])
                deep_dive_reqs = [
                    r for r in server.requests
                    if r["params"].get("content_type") == ["eq.deepDive"]
                ]
                self.assertEqual(deep_dive_reqs, [])


class RetryAndErrorHandlingTests(unittest.TestCase):
    def test_reconnects_after_closed_keepalive_socket(self):
        initial_db = {"microtopics": {"1-1-1": {"id": "1-1-1"}}}
        with MockPostgRESTServer(initial_db=initial_db, drop_keepalive_once=True) as server:
            with supabase_sync.SupabaseClient(base_url=server.url, api_key="test-key", backoff_base=0) as client:
                first = client.request("content_items", "GET", query="?select=id&content_type=eq.microtopics&limit=10", return_json=True)
                self.assertEqual(first, [{"id": "1-1-1"}])
                # Server drops the reused keep-alive connection on the second request; client must reconnect and succeed.
                second = client.request("content_items", "GET", query="?select=id&content_type=eq.microtopics&limit=10", return_json=True)
                self.assertEqual(second, [{"id": "1-1-1"}])
                self.assertEqual(server.tcp_connections, 2)

    def test_retries_transient_429_and_5xx_then_succeeds(self):
        scripted = [
            (429, '{"message":"rate limited"}'),
            (503, '{"message":"service unavailable"}'),
            (500, '{"message":"internal error"}'),
        ]
        with MockPostgRESTServer(scripted_statuses=scripted) as server:
            with supabase_sync.SupabaseClient(base_url=server.url, api_key="test-key", backoff_base=0) as client:
                status = client.request("content_items", "POST", body=[{"id": "1", "content_type": "microtopics"}])
                self.assertEqual(status, 201)
                self.assertEqual(len(server.requests), 4)  # 1 initial + 3 retries

    def test_raises_runtime_error_when_5xx_retries_exhausted(self):
        scripted = [(502, "bad gateway")] * 4
        with MockPostgRESTServer(scripted_statuses=scripted) as server:
            with supabase_sync.SupabaseClient(base_url=server.url, api_key="test-key", backoff_base=0) as client:
                with self.assertRaises(RuntimeError) as ctx:
                    client.request("content_items", "GET", query="?select=id&content_type=eq.microtopics")
                self.assertIn("502", str(ctx.exception))
                self.assertIn("bad gateway", str(ctx.exception))
                self.assertEqual(len(server.requests), 4)

    def test_fails_immediately_without_retry_on_http_4xx(self):
        scripted = [(400, '{"message":"invalid filter"}')]
        with MockPostgRESTServer(scripted_statuses=scripted) as server:
            with supabase_sync.SupabaseClient(base_url=server.url, api_key="test-key", backoff_base=0) as client:
                with self.assertRaises(RuntimeError) as ctx:
                    client.request("content_items", "POST", body=[{"id": "1", "content_type": "microtopics"}])
                self.assertIn("400", str(ctx.exception))
                self.assertIn("invalid filter", str(ctx.exception))
                self.assertEqual(len(server.requests), 1)


class EndToEndCanonicalSyncTests(unittest.TestCase):
    def test_full_canonical_sync_request_and_connection_budget(self):
        with MockPostgRESTServer() as server:
            with (
                patch.object(supabase_sync, "SUPABASE_URL", server.url),
                patch.object(supabase_sync, "SUPABASE_KEY", "test-key"),
                patch.dict(os.environ, {"SUPABASE_SYNC_WORKERS": "4"}),
            ):
                # Initial sync populates all 6,866 canonical records.
                supabase_sync.main()
                self.assertEqual(sum(len(bucket) for bucket in server.db.values()), 6866)

                # Reset counters and measure steady-state sync (existing 6,866 rows).
                with server.lock:
                    server.requests.clear()
                    server.tcp_connections = 0

                supabase_sync.main()

            posts = [r for r in server.requests if r["method"] == "POST"]
            gets = [r for r in server.requests if r["method"] == "GET"]
            deletes = [r for r in server.requests if r["method"] == "DELETE"]

            self.assertEqual(len(posts), 19)
            self.assertEqual(len(gets), 11)
            self.assertEqual(len(deletes), 0)
            self.assertLessEqual(len(server.requests), 35)
            self.assertLessEqual(server.tcp_connections, 4)

            total_synced = sum(len(bucket) for bucket in server.db.values())
            self.assertEqual(total_synced, 6866)
            for req in posts:
                self.assertEqual(req["query"], "on_conflict=content_type,id")
                self.assertEqual(req["headers"].get("Prefer"), "resolution=merge-duplicates,return=minimal")
                self.assertLessEqual(req["body_len"], supabase_sync.MAX_BATCH_BYTES)


if __name__ == "__main__":
    unittest.main()
