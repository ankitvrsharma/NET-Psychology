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
        self.assertIn("micro-topics/5-4-2-figure-and-ground/?", html_expl)
        self.assertNotIn("microtopic.html", html_expl)
        self.assertIn("utm_source=telegram", html_expl)
        self.assertIn("utm_medium=quiz_poll", html_expl)
        self.assertIn("utm_campaign=daily_quiz", html_expl)
        # Strip HTML tags and verify visible text fits Telegram's 200 UTF-16 limit.
        visible = html.unescape(re.sub(r"<[^>]+>", "", html_expl))
        self.assertLessEqual(quiz_poster.telegram_length(visible), 200)
        self.assertLessEqual(visible.count("\n"), 2)


class TestQuizPosterBotApi(unittest.TestCase):
    def test_slugify_and_canonical_microtopic_urls(self):
        self.assertEqual(quiz_poster.slugify("Bhagavad Gita: Karma Yoga and Equanimity"), "bhagavad-gita-karma-yoga-and-equanimity")
        self.assertEqual(quiz_poster.slugify("Café & Naïve — Test"), "cafe-naive-test")
        self.assertEqual(quiz_poster.slugify("   "), "item")

        paths = quiz_poster.load_microtopic_paths()
        self.assertGreater(len(paths), 500)
        self.assertEqual(paths[("1", "1", "1")], "micro-topics/1-1-1-bhagavad-gita-karma-yoga-and-equanimity/")
        self.assertEqual(paths[("5", "4", "2")], "micro-topics/5-4-2-figure-and-ground/")

        url = quiz_poster.build_question_url(
            {"unit": 5, "topic": 4, "micro": 2},
            base_url="https://ankitvrsharma.github.io/NET-Psychology/",
            microtopic_paths=paths,
        )
        parsed = urlparse(url)
        self.assertEqual(parsed.path, "/NET-Psychology/micro-topics/5-4-2-figure-and-ground/")
        params = parse_qs(parsed.query)
        self.assertEqual(params["utm_source"], ["telegram"])
        self.assertEqual(params["utm_medium"], ["quiz_poll"])
        self.assertEqual(params["utm_campaign"], ["daily_quiz"])

    def test_fallback_urls_for_unmapped_or_missing_syllabus(self):
        unmapped_url = quiz_poster.build_question_url({"unit": None, "topic": 1, "micro": 1})
        self.assertEqual(urlparse(unmapped_url).path, "/NET-Psychology/daily-practice.html")

        missing_map_url = quiz_poster.build_question_url(
            {"unit": 99, "topic": 99, "micro": 99},
            microtopic_paths={},
        )
        self.assertEqual(urlparse(missing_map_url).path, "/NET-Psychology/microtopic.html")

    def test_real_workbook_retains_long_questions_and_uses_canonical_links(self):
        records = quiz_poster.load_questions(log_summary=False)
        self.assertEqual(len(records), 1387)
        paths = quiz_poster.load_microtopic_paths()
        long_questions = [q for q in records if not quiz_poster.poll_can_carry_full_content(q, 0, 5)]
        self.assertGreater(len(long_questions), 0)

        for q in long_questions[:25]:
            chunks = quiz_poster.question_material(q, 0, 5)
            self.assertGreater(len(chunks), 0)
            for chunk in chunks:
                self.assertLessEqual(quiz_poster.telegram_length(chunk), 3500)

        mapped = [q for q in records if quiz_poster.has_microtopic_ids(q)]
        self.assertGreaterEqual(len(mapped), 780)
        for q in mapped:
            html_expl = quiz_poster.build_poll_explanation_html(q, microtopic_paths=paths)
            self.assertIn("/micro-topics/", html_expl)
            self.assertNotIn("microtopic.html", html_expl)
            visible = html.unescape(re.sub(r"<[^>]+>", "", html_expl))
            self.assertLessEqual(quiz_poster.telegram_length(visible), 200)
            self.assertLessEqual(visible.count("\n"), 2)

    def test_long_question_fallback_and_posted_ids_persistence(self):
        short_q = {
            "id": "June 2024|Paper II|1",
            "question": "Short question?",
            "options": ["Pavlov", "Skinner", "Bandura", "Piaget"],
            "correct": 0,
            "source": "June 2024 · Paper II",
            "session": "June 2024",
            "paper": "Paper II",
            "explanation": "Pavlov proposed classical conditioning.",
            "unit": 5,
            "topic": 4,
            "micro": 2,
            "pyq_answer": 0,
        }
        long_q = {
            "id": "June 2024|Paper II|2",
            "question": "Read the passage (p < 0.05 & alpha = 0.01): " + ("detailed cognitive psychology stem " * 140),
            "options": ["Option alpha " * 10, "Beta", "Gamma", "Delta"],
            "correct": 2,
            "source": "June 2024 · Paper II",
            "session": "June 2024",
            "paper": "Paper II",
            "explanation": "",
            "unit": None,
            "topic": None,
            "micro": None,
            "pyq_answer": None,
        }
        calls = []

        def fake_telegram(method, payload, bot_token=None):
            calls.append((method, dict(payload)))
            return {"message_id": len(calls)}

        with tempfile.TemporaryDirectory() as tmpdir:
            state_path = Path(tmpdir) / "posted_ids.json"
            state_path.write_text("[]\n", encoding="utf-8")

            env = {
                "TELEGRAM_BOT_TOKEN": "123456:fake-token",
                "TELEGRAM_CHAT_ID": "@testchannel",
                "DAILY_QUESTION_COUNT": "2",
            }
            with mock.patch.dict(os.environ, env, clear=False), \
                 mock.patch.object(quiz_poster, "STATE", state_path), \
                 mock.patch.object(quiz_poster, "load_questions", return_value=[short_q, long_q]), \
                 mock.patch.object(quiz_poster.random.SystemRandom, "sample", return_value=[short_q, long_q]), \
                 mock.patch.object(quiz_poster, "telegram", side_effect=fake_telegram), \
                 mock.patch.object(quiz_poster.time, "sleep"):
                quiz_poster.main()

            persisted = quiz_poster.read_posted_ids(state_path)
            self.assertEqual(persisted, [short_q["id"], long_q["id"]])

        # Intro + short poll + long fallback part(s) + compact long poll + outro
        self.assertEqual(calls[0][0], "sendMessage")
        self.assertIn("DAILY QUIZ CHALLENGE", calls[0][1]["text"])

        self.assertEqual(calls[1][0], "sendPoll")
        self.assertIn("Short question?", calls[1][1]["question"])
        self.assertIn("micro-topics/5-4-2-figure-and-ground/", calls[1][1]["explanation"])

        fallback_msgs = [p for m, p in calls[2:-2] if m == "sendMessage"]
        self.assertGreaterEqual(len(fallback_msgs), 2)
        self.assertTrue(all("parse_mode" not in p for p in fallback_msgs))
        self.assertIn("(Part 1/", fallback_msgs[0]["text"])
        combined_fallback = "\n".join(p["text"] for p in fallback_msgs)
        self.assertIn("p < 0.05 & alpha = 0.01", combined_fallback)
        self.assertTrue(all(quiz_poster.telegram_length(p["text"]) <= 4096 for p in fallback_msgs))

        long_poll_method, long_poll_payload = calls[-2]
        self.assertEqual(long_poll_method, "sendPoll")
        self.assertEqual(long_poll_payload["question"], "QUESTION 2/2 — select the correct option")
        self.assertEqual(long_poll_payload["options"], '["Option A", "Option B", "Option C", "Option D"]')
        self.assertIn("daily-practice.html", long_poll_payload["explanation"])

        self.assertEqual(calls[-1][0], "sendMessage")
        self.assertIn("Quiz completed!", calls[-1][1]["text"])

    def test_partial_run_persists_posted_ids_before_failure(self):
        q1 = {
            "id": "June 2024|Paper II|10",
            "question": "First question?",
            "options": ["A", "B", "C", "D"],
            "correct": 1,
            "source": "June 2024 · Paper II",
            "session": "June 2024",
            "paper": "Paper II",
            "explanation": "Explanation 1.",
            "unit": 1,
            "topic": 1,
            "micro": 1,
            "pyq_answer": 1,
        }
        q2 = {
            "id": "June 2024|Paper II|11",
            "question": "Second question?",
            "options": ["A", "B", "C", "D"],
            "correct": 2,
            "source": "June 2024 · Paper II",
            "session": "June 2024",
            "paper": "Paper II",
            "explanation": "Explanation 2.",
            "unit": 1,
            "topic": 1,
            "micro": 2,
            "pyq_answer": 2,
        }
        poll_attempts = {"count": 0}

        def failing_telegram(method, payload, bot_token=None):
            if method == "sendPoll":
                poll_attempts["count"] += 1
                if poll_attempts["count"] == 2:
                    raise RuntimeError("Simulated Telegram API failure on poll 2")
            return {"message_id": 1}

        with tempfile.TemporaryDirectory() as tmpdir:
            state_path = Path(tmpdir) / "posted_ids.json"
            state_path.write_text("[]\n", encoding="utf-8")

            env = {
                "TELEGRAM_BOT_TOKEN": "123456:fake-token",
                "TELEGRAM_CHAT_ID": "@testchannel",
                "DAILY_QUESTION_COUNT": "2",
            }
            with mock.patch.dict(os.environ, env, clear=False), \
                 mock.patch.object(quiz_poster, "STATE", state_path), \
                 mock.patch.object(quiz_poster, "load_questions", return_value=[q1, q2]), \
                 mock.patch.object(quiz_poster.random.SystemRandom, "sample", return_value=[q1, q2]), \
                 mock.patch.object(quiz_poster, "telegram", side_effect=failing_telegram), \
                 mock.patch.object(quiz_poster.time, "sleep"):
                with self.assertRaises(RuntimeError):
                    quiz_poster.main()

            persisted = quiz_poster.read_posted_ids(state_path)
            self.assertEqual(persisted, [q1["id"]])


if __name__ == "__main__":
    unittest.main()
