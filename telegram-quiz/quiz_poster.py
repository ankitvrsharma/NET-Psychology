#!/usr/bin/env python3
"""Post five UGC NET Psychology quiz polls from the existing Excel question bank."""
import html, json, os, random, re, sys, time, urllib.parse, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent
BOOK = ROOT / "data" / "question_bank.xlsx"
QUESTIONS_JSON = ROOT.parent / "content" / "questions" / "questions.json"
STATE = ROOT / "posted_ids.json"
DAILY_COUNT = int(os.getenv("DAILY_QUESTION_COUNT", "3"))
DEFAULT_WEB_APP_BASE_URL = "https://ankitvrsharma.github.io/NET-Psychology/"
TELEGRAM_POLL_SOLUTION_LIMIT = 200
BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "")
API = f"https://api.telegram.org/bot{BOT_TOKEN}/"


def get_web_app_base_url(base_url=None):
    raw = (base_url if base_url is not None else os.getenv("WEB_APP_BASE_URL", "")).strip()
    return (raw or DEFAULT_WEB_APP_BASE_URL).rstrip("/") + "/"


def build_web_url(path="", params=None, *, utm_medium="quiz_post", utm_campaign="daily_quiz", base_url=None):
    base = get_web_app_base_url(base_url)
    target = urllib.parse.urljoin(base, path.lstrip("/")) if path else base
    query = []
    if params:
        for key, value in params.items():
            if value is not None and str(value).strip():
                query.append((key, str(value).strip()))
    query.extend([
        ("utm_source", "telegram"),
        ("utm_medium", utm_medium),
        ("utm_campaign", utm_campaign),
    ])
    return f"{target}?{urllib.parse.urlencode(query)}"


def telegram_length(text):
    return len(text.encode("utf-16-le")) // 2


def truncate_utf16(text, max_units):
    cleaned = re.sub(r"\s+", " ", str(text or "")).strip()
    if max_units <= 0 or not cleaned:
        return ""
    if telegram_length(cleaned) <= max_units:
        return cleaned
    ellipsis = "…"
    ellipsis_len = telegram_length(ellipsis)
    if max_units <= ellipsis_len:
        return ""
    budget = max_units - ellipsis_len
    acc = []
    used = 0
    for ch in cleaned:
        ch_len = telegram_length(ch)
        if used + ch_len > budget:
            break
        acc.append(ch)
        used += ch_len
    prefix = "".join(acc).rstrip()
    if " " in prefix:
        trimmed = prefix.rsplit(" ", 1)[0].rstrip(" ,;:-")
        if trimmed and telegram_length(trimmed) >= max(1, budget // 2):
            prefix = trimmed
    return f"{prefix}{ellipsis}" if prefix else ""


def _normalize_stem(text):
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip()


def _normalize_session(text):
    return re.sub(r"\s+", " ", str(text or "").lower()).strip()


def _normalize_qno(value):
    match = re.search(r"\d+", str(value or "").strip())
    return int(match.group(0)) if match else None


def load_pyq_index(questions_path=QUESTIONS_JSON):
    by_stem, by_sq = {}, {}
    path = Path(questions_path) if questions_path is not None else None
    if not path or not path.exists():
        return by_stem, by_sq
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return by_stem, by_sq
    for rec in (payload.get("pyq", []) if isinstance(payload, dict) else []):
        if not isinstance(rec, dict):
            continue
        sk = _normalize_stem(rec.get("question"))
        if sk:
            by_stem.setdefault(sk, []).append(rec)
        sess = _normalize_session(rec.get("session"))
        qno = _normalize_qno(rec.get("question_number"))
        if sess and qno is not None:
            by_sq.setdefault((sess, qno), []).append(rec)
    return by_stem, by_sq


def build_poll_explanation_html(q, base_url=None):
    has_micro = all(q.get(k) is not None and str(q.get(k)).strip() != "" for k in ("unit", "topic", "micro"))
    if has_micro:
        url = build_web_url(
            "microtopic.html",
            {"unit": q["unit"], "topic": q["topic"], "micro": q["micro"]},
            utm_medium="quiz_poll",
            base_url=base_url,
        )
        cta = "📖 Study this concept →"
    else:
        url = build_web_url("daily-practice.html", utm_medium="quiz_poll", base_url=base_url)
        cta = "📝 Practice daily PYQs →"
    correct_idx = q["correct"]
    fallback = f"Correct answer: {chr(65 + correct_idx)}. {q['options'][correct_idx]}"
    raw_expl = str(q.get("explanation") or "").strip()
    pyq_answer = q.get("pyq_answer")
    body_source = raw_expl if (raw_expl and (pyq_answer is None or pyq_answer == correct_idx)) else fallback
    body_budget = TELEGRAM_POLL_SOLUTION_LIMIT - telegram_length(cta) - telegram_length("\n")
    body = truncate_utf16(body_source, body_budget)
    link_html = f'<a href="{html.escape(url, quote=True)}">{html.escape(cta)}</a>'
    return f"{html.escape(body)}\n{link_html}" if body else link_html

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
    if not BOOK.exists():
        raise FileNotFoundError(
            f"Missing {BOOK}. Upload your workbook to telegram-quiz/data/question_bank.xlsx."
        )
    wb = load_workbook(BOOK, read_only=True, data_only=True)
    ws = wb["Question Bank"] if "Question Bank" in wb.sheetnames else wb.active
    rows = ws.iter_rows(values_only=True)
    headers = [str(v).strip() if v is not None else "" for v in next(rows)]
    records = []

    def cell(item, *names):
        for name in names:
            value = item.get(name)
            if value is not None and str(value).strip():
                return str(value).strip()
        return ""

    def answer_letter(value):
        value = str(value or "").strip().upper()
        # Accept only an unambiguous A/B/C/D key, including common printed forms.
        import re
        match = re.fullmatch(r"(?:OPTION\s*)?([ABCD])(?:[.)])?", value)
        return match.group(1) if match else ""

    by_stem, by_sq = load_pyq_index()
    for row in rows:
        item = dict(zip(headers, row))
        question = cell(item, "Question / Instructions", "Question")
        list_one = cell(item, "List I — Items", "List I - Items", "List I")
        list_two = cell(item, "List II — Items", "List II - Items", "List II")
        passage = cell(item, "Shared Passage / Case Context", "Passage / Case Context")
        # Preserve all question context and matching-list material from the source workbook.
        parts = [part for part in [passage, question, list_one, list_two] if part]
        full_question = "\n\n".join(parts)
        options = [cell(item, f"Option {letter}") for letter in "ABCD"]
        answer = answer_letter(cell(item, "Correct Option", "Answer (as printed in PDF)", "Answer"))
        session = cell(item, "Exam Session", "Exam Cycle / Session")
        paper = cell(item, "Paper")
        qno = cell(item, "Q No.", "Question No.", "Question Number")
        # These source columns together form a stable ID; no workbook edits are needed.
        record_id = "|".join(x for x in [session, paper, qno] if x)

        if not record_id or not full_question or answer not in {"A", "B", "C", "D"}:
            continue
        if any(not option or len(option) > 100 for option in options):
            continue
        source_label = " · ".join(x for x in [session, paper] if x)
        # Reserve space for the poll number and source label added by main().
        if len(full_question) + len(source_label) + 12 > 300:
            continue

        sk = _normalize_stem(full_question)
        sess_k, qno_k = _normalize_session(session), _normalize_qno(qno)
        matched = None
        if sk in by_stem:
            cands = by_stem[sk]
            if len(cands) == 1:
                matched = cands[0]
            else:
                narrowed = [c for c in cands
                            if _normalize_session(c.get("session")) == sess_k
                            and _normalize_qno(c.get("question_number")) == qno_k]
                matched = narrowed[0] if len(narrowed) == 1 else cands[0]
        elif sess_k and qno_k is not None:
            cands = by_sq.get((sess_k, qno_k), [])
            if len(cands) == 1:
                matched = cands[0]

        records.append({
            "id": record_id,
            "question": full_question,
            "options": options,
            "correct": "ABCD".index(answer),
            "session": session,
            "paper": paper,
            "explanation": str(matched.get("explanation") or "").strip() if matched else "",
            "unit": matched.get("unit") if matched else None,
            "topic": matched.get("topic") if matched else None,
            "micro": matched.get("micro") if matched else None,
            "pyq_answer": matched.get("answer") if matched else None,
        })
    wb.close()
    if not records:
        raise RuntimeError(
            f"No eligible questions found in worksheet {ws.title!r}. "
            f"Detected columns: {headers!r}. "
            "Rows must have a question, four options, a Correct Option of A/B/C/D, "
            "and Exam Session, Paper and Q No. to identify the question."
        )
    print(f"Loaded {len(records)} eligible questions from {BOOK.name}.")
    return records

def read_state():
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return []

def save_state(ids):
    STATE.write_text(json.dumps(ids, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def main():
    if not BOT_TOKEN or not CHAT_ID:
        raise RuntimeError("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID environment variables are required.")
    all_questions = load_questions()
    posted = read_state()
    unused = [q for q in all_questions if q["id"] not in set(posted)]
    if len(unused) < DAILY_COUNT:
        posted, unused = [], all_questions[:]
    if len(unused) < DAILY_COUNT:
        raise RuntimeError(f"Only {len(unused)} eligible questions; {DAILY_COUNT} required.")

    selected = random.SystemRandom().sample(unused, DAILY_COUNT)
    today = datetime.now(ZoneInfo("Asia/Kolkata")).strftime("%A, %d %B %Y")
    home_url = html.escape(build_web_url("index.html", utm_medium="quiz_post"), quote=True)
    practice_url = html.escape(build_web_url("daily-practice.html", utm_medium="quiz_post"), quote=True)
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
            f"📚 <b>{len(selected)} questions</b>  •  📝 <b>Instant answer reveal</b>\n"
            f'🌐 <a href="{home_url}">Study structured notes &amp; PYQs on NET-Psychology</a>\n'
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
            "explanation": build_poll_explanation_html(q),
        })
        posted.append(q["id"])
        save_state(posted)  # Persist after each successful poll, including partial-run recovery.
        time.sleep(1.2)
    telegram("sendMessage", {
        "chat_id": CHAT_ID,
        "parse_mode": "HTML",
        "text": (
            "✅ <b>Quiz completed!</b>\n"
            "How many did you get right? Share your score in the comments.\n\n"
            f'🎯 <a href="{practice_url}">Continue with Daily PYQ Practice</a>\n'
            f'📚 <a href="{home_url}">Explore full syllabus notes on NET-Psychology</a>\n\n'
            "🔁 Save this post and share today’s challenge with a fellow NET aspirant."
        ),
    })
    print(f"Posted {len(selected)} quiz polls. Eligible bank: {len(all_questions)} questions.")
    print("Posted IDs:", ", ".join(q["id"] for q in selected))

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
