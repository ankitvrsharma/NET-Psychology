"""Unit and integration tests for scripts/supabase_sync.py."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.parse

from scripts import supabase_sync


def _parse_postgrest_in_list(expr):
    """Minimal PostgREST `in.(...)` parser supporting quoted values with backslash escapes."""
    assert expr.startswith("in.(") and expr.endswith(")"), f"Invalid in filter: {expr!r}"
    body = expr[4:-1]
    if not body:
        return []
    values = []
    i = 0
    n = len(body)
    while i < n:
        if body[i] == '"':
            i += 1
            buf = []
            while i < n:
                ch = body[i]
                if ch == "\\" and i + 1 < n:
                    buf.append(body[i + 1])
                    i += 2
                elif ch == '"':
                    i += 1
                    break
                else:
                    buf.append(ch)
                    i += 1
            values.append("".join(buf))
            if i < n:
                assert body[i] == ",", f"Expected comma at index {i} in {expr!r}"
                i += 1
        else:
            j = body.find(",", i)
            if j == -1:
                values.append(body[i:])
                break
            values.append(body[i:j])
            i = j + 1
    return values


class MockPostgRESTState:
    """Thread-safe in-memory Supabase PostgREST simulator."""

    def __init__(self, initial_rows=None):
        self.lock = threading.Lock()
        # {(content_type, id): row_dict}
        self.rows = dict(initial_rows or {})
        self.requests = []
        self.connections_opened = 0
        self.drop_next_keepalive = 0
        self.scripted_statuses = []

    def handle_post(self, body_bytes):
        payload = json.loads(body_bytes.decode("utf-8"))
        with self.lock:
            for item in payload:
                self.rows[(item["content_type"], str(item["id"]))] = item

    def handle_get(self, query_params):
        ct_filter = query_params.get("content_type", [""])[0]
        assert ct_filter.startswith("eq.")
        content_type = ct_filter[3:]
        limit = int(query_params.get("limit", ["1000"])[0])
        offset = int(query_params.get("offset", ["0"])[0])
        id_filter = query_params.get("id", [None])[0]
        with self.lock:
            matching = sorted(
                (rid for (ct, rid) in self.rows if ct == content_type)
            )
        if id_filter is not None:
            assert id_filter.startswith("gt.")
            cursor = id_filter[3:]
            matching = [rid for rid in matching if rid > cursor]
        page = matching[offset : offset + limit]
        return [{"id": rid} for rid in page]

    def handle_delete(self, query_params):
        ct_filter = query_params.get("content_type", [""])[0]
        assert ct_filter.startswith("eq.")
        content_type = ct_filter[3:]
        id_filter = query_params.get("id", [""])[0]
        ids = _parse_postgrest_in_list(id_filter)
        with self.lock:
            for rid in ids:
                self.rows.pop((content_type, rid), None)
        return ids


class KeepAliveMockServer:
    """Local HTTP/1.1 keep-alive server simulating PostgREST endpoints."""

    def __init__(self, state):
        self.state = state
        self.server = None
        self.thread = None

    def __enter__(self):
        state = self.state

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format, *args):
                pass

            def setup(self):
                super().setup()
                with state.lock:
                    state.connections_opened += 1
                self._req_on_conn = 0

            def _dispatch(self, method):
                self._req_on_conn += 1
                parsed = urllib.parse.urlsplit(self.path)
                params = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
                content_length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(content_length) if content_length else b""

                # Simulate server abruptly closing a reused keep-alive socket.
                with state.lock:
                    if self._req_on_conn > 1 and state.drop_next_keepalive > 0:
                        state.drop_next_keepalive -= 1
                        self.close_connection = True
                        return

                    scripted = state.scripted_statuses.pop(0) if state.scripted_statuses else None
                    state.requests.append({
                        "method": method,
                        "path": parsed.path,
                        "query": parsed.query,
                        "params": params,
                        "body_len": len(body),
                        "headers": dict(self.headers.items()),
                    })

                if scripted is not None:
                    status, detail = scripted
                    out = detail.encode("utf-8")
                    self.send_response(status)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(out)))
                    self.send_header("Connection", "keep-alive")
                    self.end_headers()
                    self.wfile.write(out)
                    return

                if method == "POST":
                    state.handle_post(body)
                    self.send_response(201)
                    self.send_header("Content-Length", "0")
                    self.send_header("Connection", "keep-alive")
                    self.end_headers()
                elif method == "GET":
                    result = state.handle_get(params)
                    out = json.dumps(result).encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(out)))
                    self.send_header("Connection", "keep-alive")
                    self.end_headers()
                    self.wfile.write(out)
                elif method == "DELETE":
                    state.handle_delete(params)
                    self.send_response(204)
                    self.send_header("Content-Length", "0")
                    self.send_header("Connection", "keep-alive")
                    self.end_headers()
                else:
                    self.send_response(405)
                    self.send_header("Content-Length", "0")
                    self.end_headers()

            def do_GET(self):
                self._dispatch("GET")

            def do_POST(self):
                self._dispatch("POST")

            def do_DELETE(self):
                self._dispatch("DELETE")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        return self

    @property
    def base_url(self):
        host, port = self.server.server_address
        return f"http://{host}:{port}"

    def __exit__(self, exc_type, exc, tb):
        if self.server is not None:
            self.server.shutdown()
            self.server.server_close()
        if self.thread is not None:
            self.thread.join(timeout=5)
        return False


class KeysetPaginationTests(unittest.TestCase):
    def _run_existing_ids(self, content_type, count):
        initial = {
            (content_type, f"rec-{i:05d}"): {"content_type": content_type, "id": f"rec-{i:05d}"}
            for i in range(count)
        }
        state = MockPostgRESTState(initial)
        with KeepAliveMockServer(state) as srv:
            with supabase_sync.SupabaseClient(srv.base_url, "test-key", sleep=lambda _: None) as client:
                found = supabase_sync.existing_ids(content_type, client=client)
        return found, state

    def test_empty_pool_practice(self):
        found, state = self._run_existing_ids("practice", 0)
        self.assertEqual(found, set())
        self.assertEqual(len(state.requests), 1)
        params = state.requests[0]["params"]
        self.assertEqual(params["order"], ["id.asc"])
        self.assertEqual(params["limit"], ["1000"])
        self.assertNotIn("offset", params)
        self.assertNotIn("id", params)

    def test_single_page_pool_microtopics(self):
        found, state = self._run_existing_ids("microtopics", 549)
        self.assertEqual(len(found), 549)
        self.assertEqual(len(state.requests), 1)
        self.assertNotIn("offset", state.requests[0]["params"])

    def test_exact_page_boundary_1000_rows(self):
        found, state = self._run_existing_ids("exact", 1000)
        self.assertEqual(len(found), 1000)
        self.assertEqual(len(state.requests), 2)
        self.assertEqual(state.requests[1]["params"]["id"], ["gt.rec-00999"])

    def test_multi_page_pool_questions_and_quick_learn(self):
        q_found, q_state = self._run_existing_ids("questions", 1583)
        self.assertEqual(q_found, {f"rec-{i:05d}" for i in range(1583)})
        self.assertEqual(len(q_state.requests), 2)
        self.assertEqual(q_state.requests[1]["params"]["id"], ["gt.rec-00999"])

        ql_found, ql_state = self._run_existing_ids("quickLearn", 3087)
        self.assertEqual(ql_found, {f"rec-{i:05d}" for i in range(3087)})
        self.assertEqual(len(ql_state.requests), 4)
        self.assertEqual(ql_state.requests[1]["params"]["id"], ["gt.rec-00999"])
        self.assertEqual(ql_state.requests[2]["params"]["id"], ["gt.rec-01999"])
        self.assertEqual(ql_state.requests[3]["params"]["id"], ["gt.rec-02999"])
        for req in ql_state.requests:
            self.assertEqual(req["params"]["order"], ["id.asc"])
            self.assertNotIn("offset", req["params"])


class BatchingAndRowMappingTests(unittest.TestCase):
    def test_upsert_batches_respect_row_and_byte_limits(self):
        rows = [{"id": f"id-{i}", "payload": "x" * 200} for i in range(1200)]
        batches = list(supabase_sync.iter_upsert_batches(rows, max_rows=500, max_bytes=1024 * 1024))
        self.assertEqual([c for c, _ in batches], [500, 500, 200])
        for _, payload in batches:
            self.assertLessEqual(len(payload), 1024 * 1024)
            self.assertIsInstance(json.loads(payload.decode("utf-8")), list)

    def test_upsert_batches_split_on_byte_limit(self):
        rows = [{"id": f"id-{i}", "payload": "a" * 300_000} for i in range(5)]
        batches = list(supabase_sync.iter_upsert_batches(rows, max_rows=500, max_bytes=1024 * 1024))
        # Each row is ~300 KB, so at most 3 fit under 1 MiB.
        self.assertEqual([c for c, _ in batches], [3, 2])
        for _, payload in batches:
            self.assertLessEqual(len(payload), 1024 * 1024)

    def test_oversized_single_row_is_still_emitted(self):
        rows = [{"id": "small"}, {"id": "huge", "payload": "z" * 2000}, {"id": "tail"}]
        batches = list(supabase_sync.iter_upsert_batches(rows, max_rows=500, max_bytes=500))
        self.assertEqual([c for c, _ in batches], [1, 1, 1])

    def test_row_mapping_preserved(self):
        item = {
            "microtopic_id": "2-3-4",
            "title": "Classical Conditioning",
            "item_type": "concept",
            "source_tags": ["ncert"],
        }
        mapped = supabase_sync.row("microtopics", item)
        self.assertEqual(mapped["id"], "2-3-4")
        self.assertEqual(mapped["content_type"], "microtopics")
        self.assertEqual(mapped["unit_id"], 2)
        self.assertEqual(mapped["topic_id"], 3)
        self.assertEqual(mapped["micro_id"], 4)
        self.assertEqual(mapped["title"], "Classical Conditioning")
        self.assertEqual(mapped["source_tags"], ["ncert"])
        self.assertTrue(mapped["published"])

    def test_quarantined_question_row_sets_published_false(self):
        quarantined_item = {
            "id": "June-2021-26",
            "question": "Sample broken PYQ",
            "unit": 1,
            "topic": 1,
            "micro": 1,
            "quarantined": True,
            "quarantine_reason": "Duplicate options.",
        }
        mapped = supabase_sync.row("questions", quarantined_item)
        self.assertFalse(mapped["published"])
        active_item = {**quarantined_item, "id": "June-2021-27", "quarantined": False}
        self.assertTrue(supabase_sync.row("questions", active_item)["published"])


class PruneAndMissingFileTests(unittest.TestCase):
    def test_delete_pruning_special_characters_and_200_id_batch_limit(self):
        special_ids = [
            "id,with,commas",
            "id(with)parens",
            'id"with"quotes',
            "id\\with\\backslashes",
            "id with spaces & eq=1&pct=%20+plus",
            "unicode-मनोविज्ञान-1",
        ]
        stale_ids = special_ids + [f"stale-{i:04d}" for i in range(444)]
        canonical_ids = {"keep-1", "keep-2"}
        initial = {
            ("questions", rid): {"content_type": "questions", "id": rid}
            for rid in (list(canonical_ids) + stale_ids)
        }
        state = MockPostgRESTState(initial)
        with KeepAliveMockServer(state) as srv:
            with supabase_sync.SupabaseClient(srv.base_url, "test-key", sleep=lambda _: None) as client:
                pruned = supabase_sync.prune("questions", canonical_ids, client=client)

        self.assertEqual(pruned, 450)
        self.assertEqual(set(state.rows.keys()), {("questions", "keep-1"), ("questions", "keep-2")})
        delete_reqs = [r for r in state.requests if r["method"] == "DELETE"]
        self.assertEqual(len(delete_reqs), 3)
        batch_lengths = [
            len(_parse_postgrest_in_list(r["params"]["id"][0])) for r in delete_reqs
        ]
        self.assertEqual(batch_lengths, [200, 200, 50])

    def test_missing_local_pool_file_is_skipped_without_deleting_remote_rows(self):
        initial = {
            ("microtopics", "1-1-1"): {"content_type": "microtopics", "id": "1-1-1"},
            ("deepDive", "1-1-1"): {"content_type": "deepDive", "id": "1-1-1"},
        }
        state = MockPostgRESTState(initial)
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            mt_path = root / "content/microtopics/micro_topics.json"
            mt_path.parent.mkdir(parents=True, exist_ok=True)
            mt_path.write_text(json.dumps({"1-1-1": {"id": "1-1-1", "title": "T"}}), encoding="utf-8")

            with KeepAliveMockServer(state) as srv:
                with patch.object(supabase_sync, "ROOT", root), patch.object(
                    supabase_sync,
                    "POOLS",
                    [
                        ("microtopics", "content/microtopics/micro_topics.json"),
                        ("deepDive", "content/deep-dive/deep_dive.json"),
                    ],
                ):
                    with supabase_sync.SupabaseClient(srv.base_url, "test-key", sleep=lambda _: None) as client:
                        total, pruned = supabase_sync.sync_pools(client, workers=2)

        self.assertEqual(total, 1)
        self.assertEqual(pruned, 0)
        # deepDive remote row MUST remain untouched because local file was missing.
        self.assertIn(("deepDive", "1-1-1"), state.rows)
        self.assertFalse(
            any("deepDive" in r["query"] for r in state.requests),
            "No GET/DELETE/POST should be issued for a missing pool file",
        )


class RetryAndConnectionPoolingTests(unittest.TestCase):
    def test_reconnects_after_closed_keepalive_socket(self):
        state = MockPostgRESTState({("microtopics", "1-1-1"): {"content_type": "microtopics", "id": "1-1-1"}})
        state.drop_next_keepalive = 1
        sleeps = []
        with KeepAliveMockServer(state) as srv:
            with supabase_sync.SupabaseClient(
                srv.base_url,
                "test-key",
                backoff_base=0.1,
                sleep=sleeps.append,
            ) as client:
                # First request establishes keep-alive connection.
                ids1 = supabase_sync.existing_ids("microtopics", client=client)
                # Second request hits a server-closed keep-alive socket and must reconnect.
                ids2 = supabase_sync.existing_ids("microtopics", client=client)

        self.assertEqual(ids1, {"1-1-1"})
        self.assertEqual(ids2, {"1-1-1"})
        self.assertEqual(state.connections_opened, 2)
        self.assertEqual(sleeps, [0.1])

    def test_retries_transient_429_and_5xx_with_exponential_backoff(self):
        state = MockPostgRESTState({("microtopics", "1-1-1"): {"content_type": "microtopics", "id": "1-1-1"}})
        state.scripted_statuses = [
            (429, "rate limited"),
            (502, "bad gateway"),
            (503, "service unavailable"),
        ]
        sleeps = []
        with KeepAliveMockServer(state) as srv:
            with supabase_sync.SupabaseClient(
                srv.base_url,
                "test-key",
                max_retries=3,
                backoff_base=0.25,
                sleep=sleeps.append,
            ) as client:
                ids = supabase_sync.existing_ids("microtopics", client=client)

        self.assertEqual(ids, {"1-1-1"})
        self.assertEqual(sleeps, [0.25, 0.5, 1.0])
        self.assertEqual(len(state.requests), 4)

    def test_fails_immediately_with_runtime_error_on_4xx(self):
        state = MockPostgRESTState()
        state.scripted_statuses = [(401, '{"message":"Invalid API key"}')]
        sleeps = []
        with KeepAliveMockServer(state) as srv:
            with supabase_sync.SupabaseClient(
                srv.base_url,
                "bad-key",
                max_retries=3,
                backoff_base=0.25,
                sleep=sleeps.append,
            ) as client:
                with self.assertRaises(RuntimeError) as ctx:
                    supabase_sync.existing_ids("microtopics", client=client)

        self.assertIn("Supabase sync failed (401)", str(ctx.exception))
        self.assertIn("Invalid API key", str(ctx.exception))
        self.assertEqual(sleeps, [])
        self.assertEqual(len(state.requests), 1)

    def test_fails_after_exhausting_retries_on_persistent_5xx(self):
        state = MockPostgRESTState()
        state.scripted_statuses = [(500, "boom")] * 4
        sleeps = []
        with KeepAliveMockServer(state) as srv:
            with supabase_sync.SupabaseClient(
                srv.base_url,
                "test-key",
                max_retries=3,
                backoff_base=0.1,
                sleep=sleeps.append,
            ) as client:
                with self.assertRaises(RuntimeError) as ctx:
                    supabase_sync.existing_ids("microtopics", client=client)

        self.assertIn("Supabase sync failed (500)", str(ctx.exception))
        self.assertEqual(sleeps, [0.1, 0.2, 0.4])
        self.assertEqual(len(state.requests), 4)

    def test_resolve_workers_env_var(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("SUPABASE_SYNC_WORKERS", None)
            self.assertEqual(supabase_sync._resolve_workers(), 4)
        with patch.dict(os.environ, {"SUPABASE_SYNC_WORKERS": "6"}):
            self.assertEqual(supabase_sync._resolve_workers(), 6)
        with patch.dict(os.environ, {"SUPABASE_SYNC_WORKERS": "0"}):
            with self.assertRaises(SystemExit):
                supabase_sync._resolve_workers()
        with patch.dict(os.environ, {"SUPABASE_SYNC_WORKERS": "abc"}):
            with self.assertRaises(SystemExit):
                supabase_sync._resolve_workers()


class FullCanonicalPoolIntegrationTests(unittest.TestCase):
    def test_full_canonical_sync_request_and_connection_budget(self):
        state = MockPostgRESTState()
        with KeepAliveMockServer(state) as srv:
            with supabase_sync.SupabaseClient(srv.base_url, "test-key", sleep=lambda _: None) as client:
                total, pruned = supabase_sync.sync_pools(client, workers=4)

        post_reqs = [r for r in state.requests if r["method"] == "POST"]
        get_reqs = [r for r in state.requests if r["method"] == "GET"]
        delete_reqs = [r for r in state.requests if r["method"] == "DELETE"]

        self.assertEqual(total, 8215)
        self.assertEqual(pruned, 0)
        self.assertEqual(len(state.rows), 8215)
        self.assertEqual(len(post_reqs), 22)
        self.assertEqual(len(get_reqs), 12)
        self.assertEqual(len(delete_reqs), 0)
        self.assertLessEqual(len(state.requests), 35)
        self.assertLessEqual(state.connections_opened, 4)
        for req in post_reqs:
            self.assertLessEqual(req["body_len"], supabase_sync.MAX_BATCH_BYTES)
            self.assertEqual(req["query"], "on_conflict=content_type,id")
            self.assertEqual(req["headers"].get("Prefer"), "resolution=merge-duplicates,return=minimal")
        for req in get_reqs:
            self.assertEqual(req["params"]["order"], ["id.asc"])
            self.assertEqual(req["params"]["limit"], ["1000"])
            self.assertNotIn("offset", req["params"])


if __name__ == "__main__":
    unittest.main()
