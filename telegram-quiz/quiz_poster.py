#!/usr/bin/env python3
"""Post five UGC NET Psychology quiz polls from canonical content/questions/questions.json."""
import html, json, os, random, re, sys, time, urllib.parse, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path

ROOT = Path(__file__).resolve().parent
QUESTIONS_FILE = ROOT.parent / "content" / "questions" / "questions.json"
STATE = ROOT / "posted_ids.json"
DAILY_COUNT = int(os.getenv("DAILY_QUESTION_COUNT", "3"))
BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
CHAT_ID = os.environ["TELEGRAM_CHAT_ID"]
API = f"https://api.telegram.org/bot{BOT_TOKEN}/"

def telegram(method, payload):
    body = urllib.parse.urlencode(payload).encode("utf-8")
    request = urllib.request.Request(API + method, data=body)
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

def load_questions():
    if not QUESTIONS_FILE.exists():
        raise FileNotFoundError(
            f"Missing {QUESTIONS_FILE}. Ensure content/questions/questions.json is present."
        )
    store = json.loads(QUESTIONS_FILE.read_text(encoding="utf-8"))
    passages = store.get("passages", {}) if isinstance(store, dict) else {}
    raw_items = store if isinstance(store, list) else [*store.get("pyq", []), *store.get("practice", [])]
    records = []

    for item in raw_items:
        if not isinstance(item, dict):
            continue
        record_id = str(item.get("id") or "").strip()
        stem = str(item.get("question") or "").strip()
        pid = str(item.get("passage_id") or "").strip()
        passage = str(passages.get(pid, {}).get("text") or "").strip() if pid and isinstance(passages.get(pid), dict) else ""
        full_question = "\n\n".join(part for part in [passage, stem] if part)
        options = [str(opt or "").strip() for opt in (item.get("options") or [])]
        answer = item.get("answer")
        session = str(item.get("session") or "").strip()
        paper = str(item.get("paper") or "").strip()

        if not record_id or not full_question or not isinstance(answer, int) or not (0 <= answer < 4):
            continue
        if len(options) != 4 or any(not option or len(option) > 100 for option in options):
            continue
        source_label = " · ".join(x for x in [session, paper] if x)
        if len(full_question) + len(source_label) + 12 > 300:
            continue

        records.append({
            "id": record_id,
            "question": full_question,
            "options": options,
            "correct": answer,
            "session": session,
            "paper": paper,
        })
    if not records:
        raise RuntimeError(f"No eligible questions found in {QUESTIONS_FILE}.")
    print(f"Loaded {len(records)} eligible questions from {QUESTIONS_FILE.name}.")
    return records

def read_state():
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return []

def save_state(ids):
    STATE.write_text(json.dumps(ids, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def main():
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
        "chat_id": CHAT_ID,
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
    })
    for index, q in enumerate(selected, start=1):
        source = " · ".join(x for x in [q["session"], q["paper"]] if x)
        question_text = f"{index:02d}/{len(selected):02d}  •  {q['question']}"
        if source:
            question_text += f"\n\n📚 {source}"
        if len(question_text) > 300:
            raise RuntimeError(f"Question {q['id']} exceeds Telegram's 300-character poll limit.")
        telegram("sendPoll", {
            "chat_id": CHAT_ID, "question": question_text,
            "options": json.dumps(q["options"], ensure_ascii=False),
            "type": "quiz", "correct_option_id": str(q["correct"]),
            "is_anonymous": "true",
            "explanation_parse_mode": "HTML",
            "explanation": (
                f"<b>Correct answer: {chr(65 + q['correct'])}</b>\n"
                f"{html.escape(q['options'][q['correct']])}"
            ),
        })
        posted.append(q["id"])
        save_state(posted)  # Persist after each successful poll, including partial-run recovery.
        time.sleep(1.2)
    telegram("sendMessage", {
        "chat_id": CHAT_ID,
        "parse_mode": "HTML",
        "text": (
            "✅ <b>Quiz completed!</b>\n"
            "How many did you get right? Share your score in the comments.\n"
            "🔁 Save this post and share today’s challenge with a fellow NET aspirant."
        ),
        "disable_web_page_preview": "true",
    })
    print(f"Posted {len(selected)} quiz polls. Eligible bank: {len(all_questions)} questions.")
    print("Posted IDs:", ", ".join(q["id"] for q in selected))

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
