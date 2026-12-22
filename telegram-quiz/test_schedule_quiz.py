#!/usr/bin/env python3
"""Unit tests for Telegram quiz explanation enrichment and micro-topic deep links."""
import asyncio
import html
import os
import re
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from urllib.parse import parse_qs, urlparse

TELEGRAM_QUIZ_DIR = Path(__file__).resolve().parent
if str(TELEGRAM_QUIZ_DIR) not in sys.path:
    sys.path.insert(0, str(TELEGRAM_QUIZ_DIR))

import quiz_poster  # noqa: E402
import schedule_quiz  # noqa: E402
from telethon import functions, types  # noqa: E402


class TestEnrichmentAndUrls(unittest.TestCase):
    def test_stem_matching_takes_precedence_over_session_qno(self):
        by_stem = {
            schedule_quiz.normalize_stem("What is interposition?"): [
                {"id": "stem-match", "question": "What is interposition?", "unit": 5, "topic": 4, "micro": 2}
            ]
        }
        by_sq = {
            ("june 2012", 1): [
                {"id": "sq-match", "question": "Different question", "unit": 1, "topic": 1, "micro": 1}
            ]
        }
        matched = schedule_quiz.match_pyq_record(
            "  What is INTERPOSITION?! ", "June 2012", "1", by_stem, by_sq
        )
        self.assertIsNotNone(matched)
        self.assertEqual(matched["id"], "stem-match")

    def test_fallback_to_unique_session_and_qno(self):
        by_stem = {}
        by_sq = {
            ("june 2012", 3): [
                {"id": "unique-sq", "question": "Other formatting", "unit": 2, "topic": 1, "micro": 4}
            ],
            ("june 2012", 4): [
                {"id": "dup-1", "question": "Q4a"},
                {"id": "dup-2", "question": "Q4b"},
            ],
        }
        matched = schedule_quiz.match_pyq_record("Unmatched stem", "June 2012", "Q3", by_stem, by_sq)
        self.assertIsNotNone(matched)
        self.assertEqual(matched["id"], "unique-sq")

        ambiguous = schedule_quiz.match_pyq_record("Unmatched stem", "June 2012", "4", by_stem, by_sq)
        self.assertIsNone(ambiguous)

    def test_canonical_microtopic_url_and_utm_params(self):
        url = schedule_quiz.build_question_url(
            {"unit": 2, "topic": 3, "micro": 1},
            base_url="https://ankitvrsharma.github.io/NET-Psychology/",
        )
        parsed = urlparse(url)
        self.assertEqual(parsed.scheme, "https")
        self.assertEqual(parsed.netloc, "ankitvrsharma.github.io")
        self.assertEqual(parsed.path, "/NET-Psychology/microtopic.html")
        params = parse_qs(parsed.query)
        self.assertEqual(params["unit"], ["2"])
        self.assertEqual(params["topic"], ["3"])
        self.assertEqual(params["micro"], ["1"])
        self.assertEqual(params["utm_source"], ["telegram"])
        self.assertEqual(params["utm_medium"], ["quiz_poll"])
        self.assertEqual(params["utm_campaign"], ["daily_quiz"])

    def test_fallback_url_when_microtopic_ids_missing(self):
        for incomplete in (
            {},
            {"unit": 2, "topic": 3, "micro": None},
            {"unit": None, "topic": 3, "micro": 1},
            {"unit": 2, "topic": "", "micro": 1},
        ):
            url = schedule_quiz.build_question_url(incomplete)
            parsed = urlparse(url)
            self.assertEqual(parsed.path, "/NET-Psychology/daily-practice.html")
            params = parse_qs(parsed.query)
            self.assertEqual(params["utm_source"], ["telegram"])
            self.assertEqual(params["utm_medium"], ["quiz_poll"])
            self.assertEqual(params["utm_campaign"], ["daily_quiz"])

    def test_web_app_base_url_env_override_without_trailing_slash(self):
        with mock.patch.dict(os.environ, {"WEB_APP_BASE_URL": "https://study.example.org/net"}):
            url = schedule_quiz.build_question_url({"unit": 1, "topic": 2, "micro": 3})
            self.assertTrue(url.startswith("https://study.example.org/net/microtopic.html?"))

    def test_graceful_behavior_when_questions_json_is_missing(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            missing_path = Path(tmpdir) / "does_not_exist.json"
            records = schedule_quiz.load_questions(questions_path=missing_path)
            self.assertGreater(len(records), 0)
            sample = records[0]
            self.assertEqual(sample["explanation"], "")
            self.assertIsNone(sample["unit"])
            self.assertIn("daily-practice.html", sample["web_url"])
            solution, entities = schedule_quiz.build_poll_solution(sample)
            self.assertLessEqual(schedule_quiz.telegram_length(solution), 200)
            self.assertEqual(len(entities), 1)
            self.assertIn("daily-practice.html", entities[0].url)


class TestUtf16PollSolution(unittest.TestCase):
    def test_utf16_entity_offsets_with_emoji_and_unicode(self):
        q = {
            "correct": 1,
            "options": ["Alpha", "Beta 🧠", "Gamma", "Delta"],
            "explanation": "🧠 Concept: Analogy — transfers a prior strategy (r × c) to solve a new problem.",
            "unit": 2,
            "topic": 2,
            "micro": 1,
            "pyq_answer": 1,
        }
        solution, entities = schedule_quiz.build_poll_solution(q)
        self.assertEqual(len(entities), 1)
        entity = entities[0]
        self.assertIsInstance(entity, types.MessageEntityTextUrl)

        total_u16 = schedule_quiz.telegram_length(solution)
        self.assertLessEqual(total_u16, 200)
        self.assertLessEqual(solution.count("\n"), 2)
        self.assertGreaterEqual(entity.offset, 0)
        self.assertGreater(entity.length, 0)
        self.assertLessEqual(entity.offset + entity.length, total_u16)

        # Decode UTF-16 slice directly to verify exact link text boundaries.
        raw_u16 = solution.encode("utf-16-le")
        sliced = raw_u16[entity.offset * 2:(entity.offset + entity.length) * 2].decode("utf-16-le")
        self.assertEqual(sliced, "📖 Study this concept →")
        self.assertIn("microtopic.html?unit=2&topic=2&micro=1", entity.url)

    def test_long_explanation_truncates_within_utf16_limit(self):
        q = {
            "correct": 0,
            "options": ["Opt A", "Opt B", "Opt C", "Opt D"],
            "explanation": "🧠 " + ("psychology " * 60),
            "unit": 1,
            "topic": 1,
            "micro": 1,
            "pyq_answer": 0,
        }
        solution, entities = schedule_quiz.build_poll_solution(q)
        self.assertLessEqual(schedule_quiz.telegram_length(solution), 200)
        self.assertLessEqual(solution.count("\n"), 2)
        entity = entities[0]
        self.assertEqual(entity.offset + entity.length, schedule_quiz.telegram_length(solution))

    def test_real_workbook_and_questions_json_coverage_and_limits(self):
        records = schedule_quiz.load_questions()
        self.assertGreater(len(records), 0)

        matched_with_expl_and_micro = [
            r for r in records
            if r["explanation"] and schedule_quiz.has_microtopic_ids(r)
        ]
        self.assertGreaterEqual(len(matched_with_expl_and_micro), 780)

        micro_url_count = sum(1 for r in records if "microtopic.html?" in r["web_url"])
        self.assertGreaterEqual(micro_url_count / len(records), 0.50)  # reflects #291 Paper II recent-session filter + #290 unmapped 2024-2026 PYQs

        for r in records:
            solution, entities = schedule_quiz.build_poll_solution(r)
            total_u16 = schedule_quiz.telegram_length(solution)
            self.assertLessEqual(total_u16, 200, f"Exceeded 200 UTF-16 units for {r['id']}")
            self.assertLessEqual(solution.count("\n"), 2, f"Exceeded 2 newlines for {r['id']}")
            self.assertEqual(len(entities), 1)
            entity = entities[0]
            self.assertIsInstance(entity, types.MessageEntityTextUrl)
            self.assertGreaterEqual(entity.offset, 0)
            self.assertGreater(entity.length, 0)
            self.assertLessEqual(entity.offset + entity.length, total_u16)
            parsed = urlparse(entity.url)
            self.assertEqual(parsed.scheme, "https")
            params = parse_qs(parsed.query)
            self.assertEqual(params["utm_source"], ["telegram"])
            self.assertEqual(params["utm_medium"], ["quiz_poll"])
            self.assertEqual(params["utm_campaign"], ["daily_quiz"])


class TestIntroOutroAndScheduling(unittest.TestCase):
    def _extract_hrefs(self, markup):
        return [html.unescape(u) for u in re.findall(r'href="([^"]+)"', markup)]

    def test_build_intro_contains_utm_link_and_marker(self):
        intro = schedule_quiz.build_intro("Monday, 01 June 2026", 5)
        self.assertIn("DAILY QUIZ CHALLENGE", intro)
        hrefs = self._extract_hrefs(intro)
        self.assertTrue(hrefs)
        for url in hrefs:
            self.assertTrue(url.startswith("https://ankitvrsharma.github.io/NET-Psychology/"))
            params = parse_qs(urlparse(url).query)
            self.assertEqual(params["utm_source"], ["telegram"])
            self.assertEqual(params["utm_medium"], ["quiz_post"])
            self.assertEqual(params["utm_campaign"], ["daily_quiz"])

    def test_build_outro_contains_daily_practice_and_index_links_and_marker(self):
        outro = schedule_quiz.build_outro()
        self.assertIn("YOU'VE COMPLETED TODAY'S QUIZ", outro)
        hrefs = self._extract_hrefs(outro)
        paths = {urlparse(u).path for u in hrefs}
        self.assertIn("/NET-Psychology/daily-practice.html", paths)
        self.assertIn("/NET-Psychology/index.html", paths)
        for url in hrefs:
            self.assertTrue(url.startswith("https://ankitvrsharma.github.io/NET-Psychology/"))
            params = parse_qs(urlparse(url).query)
            self.assertEqual(params["utm_source"], ["telegram"])
            self.assertEqual(params["utm_medium"], ["quiz_post"])
            self.assertEqual(params["utm_campaign"], ["daily_quiz"])

    def test_schedule_quiz_message_count_and_poll_solutions(self):
        sent_messages = []
        sent_requests = []

        class FakeClient:
            async def send_message(self, peer, text, **kwargs):
                sent_messages.append((text, kwargs))

            async def __call__(self, request):
                sent_requests.append(request)
                return SimpleNamespace(updates=[])

        selected = [
            {
                "id": "June 2012|Paper II|1",
                "question": "Short question?",
                "options": ["A", "B", "C", "D"],
                "correct": 1,
                "source": "June 2012 · Paper II",
                "explanation": "Correct answer: B. Analogy.",
                "unit": 2,
                "topic": 2,
                "micro": 1,
                "pyq_answer": 1,
            },
            {
                "id": "June 2012|Paper III|51",
                "question": "A " + ("very long stem " * 25),
                "options": ["Opt A", "Opt B", "Opt C", "Opt D"],
                "correct": 0,
                "source": "June 2012 · Paper III",
                "explanation": "",
                "unit": None,
                "topic": None,
                "micro": None,
                "pyq_answer": None,
            },
        ]
        expected_count = schedule_quiz.quiz_message_count(selected)
        posted_ids = []

        with mock.patch.object(schedule_quiz, "save_state"), mock.patch.object(
            schedule_quiz.asyncio, "sleep", new=mock.AsyncMock()
        ):
            scheduled, _ = asyncio.run(
                schedule_quiz.schedule_quiz(FakeClient(), "peer", selected, date(2026, 6, 1), posted_ids)
            )

        self.assertEqual(scheduled, expected_count)
        self.assertEqual(len(sent_messages) + len(sent_requests), expected_count)
        # First message is intro with link_preview=False
        self.assertIn("DAILY QUIZ CHALLENGE", sent_messages[0][0])
        self.assertIs(sent_messages[0][1].get("link_preview"), False)
        # Last message is outro
        self.assertIn("YOU'VE COMPLETED TODAY'S QUIZ", sent_messages[-1][0])
        # Polls have populated solution and solution_entities
        self.assertEqual(len(sent_requests), 2)
        for req in sent_requests:
            self.assertIsInstance(req, functions.messages.SendMediaRequest)
            self.assertIsInstance(req.media, types.InputMediaPoll)
            self.assertTrue(req.media.solution)
            self.assertEqual(len(req.media.solution_entities), 1)
            self.assertIsInstance(req.media.solution_entities[0], types.MessageEntityTextUrl)

    def test_quiz_test_mode_schedules_solution_verifies_and_deletes(self):
        captured = {"media": None, "deleted": None}

        class FakeTelegramClient:
            def __init__(self, *args, **kwargs):
                pass

            async def connect(self):
                pass

            async def disconnect(self):
                pass

            async def is_user_authorized(self):
                return True

            async def get_entity(self, channel):
                return "peer"

            async def __call__(self, request):
                if isinstance(request, functions.messages.SendMediaRequest):
                    captured["media"] = request.media
                    msg = SimpleNamespace(id=999, media=request.media)
                    return SimpleNamespace(updates=[SimpleNamespace(message=msg)])
                if isinstance(request, functions.messages.GetScheduledHistoryRequest):
                    msg = SimpleNamespace(id=999, media=captured["media"])
                    return SimpleNamespace(messages=[msg])
                if isinstance(request, functions.messages.DeleteScheduledMessagesRequest):
                    captured["deleted"] = request.id
                    return SimpleNamespace()
                raise AssertionError(f"Unexpected request: {request}")

        env = {
            "TELEGRAM_API_ID": "12345",
            "TELEGRAM_API_HASH": "hash",
            "TELEGRAM_SESSION": "session",
            "TELEGRAM_CHAT_ID": "@channel",
            "QUIZ_TEST_MODE": "true",
        }
        with mock.patch.dict(os.environ, env, clear=False), \
             mock.patch.object(schedule_quiz, "StringSession", return_value="sess"), \
             mock.patch.object(schedule_quiz, "TelegramClient", FakeTelegramClient):
            asyncio.run(schedule_quiz.main())

        self.assertIsInstance(captured["media"], types.InputMediaPoll)
        self.assertTrue(captured["media"].solution)
        self.assertEqual(len(captured["media"].solution_entities), 1)
        self.assertLessEqual(schedule_quiz.telegram_length(captured["media"].solution), 200)
        self.assertEqual(captured["deleted"], [999])

    def test_legacy_quiz_poster_explanation_html(self):
        html_expl = quiz_poster.build_poll_explanation_html({
            "correct": 2,
            "options": ["A", "B", "Interposition", "D"],
            "explanation": "Correct answer: C. Interposition is a monocular depth cue.",
            "unit": 5,
            "topic": 4,
            "micro": 2,
            "pyq_answer": 2,
        })
        self.assertIn("microtopic.html?unit=5&amp;topic=4&amp;micro=2", html_expl)
        self.assertIn("utm_source=telegram", html_expl)
        # Strip HTML tags and verify visible text fits Telegram's 200 UTF-16 limit.
        visible = html.unescape(re.sub(r"<[^>]+>", "", html_expl))
        self.assertLessEqual(quiz_poster.telegram_length(visible), 200)
        self.assertLessEqual(visible.count("\n"), 2)


if __name__ == "__main__":
    unittest.main()
