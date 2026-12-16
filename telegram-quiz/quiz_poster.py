#!/usr/bin/env python3
"""Post five UGC NET Psychology quiz polls from the existing Excel question bank."""
import html, json, os, random, sys, time, urllib.parse, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from question_loader import (
    load_questions as load_shared_questions,
    read_posted_ids,
    save_posted_ids,
)

ROOT = Path(__file__).resolve().parent
BOOK = ROOT / "data" / "question_bank.xlsx"
STATE = ROOT / "posted_ids.json"
DAILY_COUNT = int(os.getenv("DAILY_QUESTION_COUNT", "3"))

def telegram(method, payload, bot_token=None):
    token = bot_token or os.environ["TELEGRAM_BOT_TOKEN"]
    api = f"https://api.telegram.org/bot{token}/"
    body = urllib.parse.urlencode(payload).encode("utf-8")
    request = urllib.request.Request(api + method, data=body)
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        # Telegram returns a JSON description (e.g. chat not found / not enough rights).
        details = exc.read().decode("utf-8", errors="replace")
        try:
            details = json.dumps(json.loads(details), ensure_ascii=False)
        except ValueError:
            pass
        raise RuntimeError(
            f"Telegram rejected {method} (HTTP {exc.code}): {details}. "
            "Check TELEGRAM_CHAT_ID and make sure the bot is an administrator "
            "with permission to post in the channel."
        ) from exc
    if not result.get("ok"):
        raise RuntimeError(f"Telegram API error in {method}: {result}")
    return result["result"]

def load_questions(**kwargs):
    return load_shared_questions(
        BOOK,
        max_poll_question_len=300,
        max_poll_option_len=100,
        poll_question_overhead=12,
        **kwargs,
    )

def read_state():
    return read_posted_ids(STATE)

def save_state(ids):
    save_posted_ids(ids, STATE)

def main():
    bot_token = os.environ["TELEGRAM_BOT_TOKEN"]
    chat_id = os.environ["TELEGRAM_CHAT_ID"]
    all_questions = load_questions()
    posted = read_state()
    unused = [q for q in all_questions if q["id"] not in set(posted)]
    if len(unused) < DAILY_COUNT:
        posted, unused = [], all_questions[:]
    if len(unused) < DAILY_COUNT:
        raise RuntimeError(f"Only {len(unused)} eligible questions; {DAILY_COUNT} required.")

    selected = random.SystemRandom().sample(unused, DAILY_COUNT)
    today = datetime.now(ZoneInfo("Asia/Kolkata")).strftime("%A, %d %B %Y")
    telegram("sendMessage", {
        "chat_id": chat_id,
        "parse_mode": "HTML",
        "disable_web_page_preview": "true",
        "text": (
            "🧠 <b>NET JRF PSYCHOLOGY</b>\n"
            "━━━━━━━━━━━━━━━━━━━━\n"
            "🎯 <b>DAILY QUIZ CHALLENGE</b>\n"
            f"📅 {html.escape(today)}\n\n"
            "Test your concepts with today’s exam-focused practice.\n"
            "📚 <b>5 questions</b>  •  📝 <b>Instant answer reveal</b>\n"
            "💡 Attempt every poll before checking the explanation.\n\n"
            "👇 <b>Let’s begin — your daily practice starts here!</b>"
        ),
    }, bot_token=bot_token)
    for index, q in enumerate(selected, start=1):
        source = " · ".join(x for x in [q["session"], q["paper"]] if x)
        question_text = f"{index:02d}/{len(selected):02d}  •  {q['question']}"
        if source:
            question_text += f"\n\n📚 {source}"
        if len(question_text) > 300:
            raise RuntimeError(f"Question {q['id']} exceeds Telegram's 300-character poll limit.")
        telegram("sendPoll", {
            "chat_id": chat_id, "question": question_text,
            "options": json.dumps(q["options"], ensure_ascii=False),
            "type": "quiz", "correct_option_id": str(q["correct"]),
            "is_anonymous": "true",
            "explanation_parse_mode": "HTML",
            "explanation": (
                f"<b>Correct answer: {chr(65 + q['correct'])}</b>\n"
                f"{html.escape(q['options'][q['correct']])}"
            ),
        }, bot_token=bot_token)
        posted.append(q["id"])
        save_state(posted)  # Persist after each successful poll, including partial-run recovery.
        time.sleep(1.2)
    telegram("sendMessage", {
        "chat_id": chat_id,
        "parse_mode": "HTML",
        "text": (
            "✅ <b>Quiz completed!</b>\n"
            "How many did you get right? Share your score in the comments.\n"
            "🔁 Save this post and share today’s challenge with a fellow NET aspirant."
        ),
        "disable_web_page_preview": "true",
    }, bot_token=bot_token)
    print(f"Posted {len(selected)} quiz polls. Eligible bank: {len(all_questions)} questions.")
    print("Posted IDs:", ", ".join(q["id"] for q in selected))

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
