#!/usr/bin/env python3
"""Post five UGC NET Psychology quiz polls from the existing Excel question bank."""
import html, json, os, random, re, sys, time, unicodedata, urllib.parse, urllib.request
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
QUESTIONS_JSON = ROOT.parent / "content" / "questions" / "questions.json"
SYLLABUS_INDEX_JSON = ROOT.parent / "data" / "syllabus-index.json"
STATE = ROOT / "posted_ids.json"
DEFAULT_DAILY_QUESTION_COUNT = 5
DAILY_COUNT = int(os.getenv("DAILY_QUESTION_COUNT", str(DEFAULT_DAILY_QUESTION_COUNT)))
DEFAULT_WEB_APP_BASE_URL = "https://ankitvrsharma.github.io/NET-Psychology/"
TELEGRAM_POLL_QUESTION_LIMIT = 300
TELEGRAM_POLL_OPTION_LIMIT = 100
TELEGRAM_POLL_SOLUTION_LIMIT = 200
TELEGRAM_POLL_SOLUTION_MAX_NEWLINES = 2
BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "")
API = f"https://api.telegram.org/bot{BOT_TOKEN}/"

_MICROTOPIC_PATHS_CACHE = {}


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


def slugify(value):
    """Match scripts/generate-static-pages.mjs slugify() for canonical static paths."""
    text = unicodedata.normalize("NFKD", str("" if value is None else value).lower())
    text = "".join(ch for ch in text if not (0x0300 <= ord(ch) <= 0x036F))
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    text = text[:80].rstrip("-")
    return text or "item"


def load_microtopic_paths(syllabus_path=SYLLABUS_INDEX_JSON):
    """Build a {(unit, topic, micro): 'micro-topics/{u}-{t}-{m}-{slug}/'} map from syllabus-index.json."""
    path = Path(syllabus_path) if syllabus_path is not None else None
    if not path or not path.exists():
        return {}
    try:
        cache_key = (str(path.resolve()), path.stat().st_mtime_ns)
    except OSError:
        return {}
    cached = _MICROTOPIC_PATHS_CACHE.get(cache_key)
    if cached is not None:
        return cached
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    paths = {}
    for unit in (payload.get("units", []) if isinstance(payload, dict) else []):
        if not isinstance(unit, dict):
            continue
        u_id = unit.get("id")
        if u_id is None or str(u_id).strip() == "":
            continue
        for topic in (unit.get("topics", []) or []):
            if not isinstance(topic, dict):
                continue
            t_id = topic.get("id")
            if t_id is None or str(t_id).strip() == "":
                continue
            for micro in (topic.get("microtopics", []) or []):
                if not isinstance(micro, dict):
                    continue
                m_id = micro.get("id")
                if m_id is None or str(m_id).strip() == "":
                    continue
                key = (str(u_id).strip(), str(t_id).strip(), str(m_id).strip())
                paths[key] = f"micro-topics/{key[0]}-{key[1]}-{key[2]}-{slugify(micro.get('title'))}/"
    _MICROTOPIC_PATHS_CACHE[cache_key] = paths
    return paths


def has_microtopic_ids(q):
    if not isinstance(q, dict):
        return False
    return all(q.get(k) is not None and str(q.get(k)).strip() != "" for k in ("unit", "topic", "micro"))


def build_question_url(q, base_url=None, utm_medium="quiz_poll", microtopic_paths=None):
    if has_microtopic_ids(q):
        paths = load_microtopic_paths() if microtopic_paths is None else microtopic_paths
        key = (str(q["unit"]).strip(), str(q["topic"]).strip(), str(q["micro"]).strip())
        static_path = paths.get(key)
        if static_path:
            return build_web_url(static_path, utm_medium=utm_medium, base_url=base_url)
        return build_web_url(
            "microtopic.html",
            {"unit": key[0], "topic": key[1], "micro": key[2]},
            utm_medium=utm_medium,
            base_url=base_url,
        )
    return build_web_url("daily-practice.html", utm_medium=utm_medium, base_url=base_url)


def telegram_length(text):
    return len(text.encode("utf-16-le")) // 2


def split_telegram_text(text, limit=3500):
    """Split long material at paragraph/sentence/word boundaries, with a hard fallback."""
    if telegram_length(text) <= limit:
        return [text]
    chunks = []
    current = ""
    segments = []
    for paragraph in text.split("\n"):
        if telegram_length(paragraph) <= limit:
            segments.append(paragraph)
            continue
        sentence_parts = re.split(r"(?<=[?.;])\s+", paragraph)
        for sentence in sentence_parts:
            if telegram_length(sentence) <= limit:
                segments.append(sentence)
                continue
            words = sentence.split()
            piece = ""
            for word in words:
                candidate = (piece + " " + word).strip()
                if telegram_length(candidate) > limit and piece:
                    segments.append(piece)
                    piece = word
                else:
                    piece = candidate
            if piece:
                if telegram_length(piece) <= limit:
                    segments.append(piece)
                else:
                    # Handles a single unusually long token (e.g. an unbroken URL).
                    hard_piece = ""
                    for char in piece:
                        if telegram_length(hard_piece + char) > limit and hard_piece:
                            segments.append(hard_piece)
                            hard_piece = char
                        else:
                            hard_piece += char
                    if hard_piece:
                        segments.append(hard_piece)
    for segment in segments:
        candidate = (current + "\n" + segment).strip()
        if telegram_length(candidate) > limit and current:
            chunks.append(current)
            current = segment
        else:
            current = candidate
    if current:
        chunks.append(current)
    if any(telegram_length(chunk) > limit for chunk in chunks):
        raise RuntimeError("A question text part still exceeds the safe Telegram message size.")
    return chunks


def _question_source(q):
    return q.get("source") or " · ".join(x for x in (q.get("session"), q.get("paper")) if x)


def numbered_poll_question(q, index, count):
    """Give every native poll a consistent visible position in the daily sequence."""
    source = _question_source(q)
    question_text = f"{index + 1:02d}/{count:02d}  •  {q['question']}"
    if source:
        question_text += f"\n\n📚 {source}"
    return question_text


def poll_can_carry_full_content(q, index, count):
    """Bot API polls allow 300 UTF-16 units for the question and 100 per option."""
    return (
        telegram_length(numbered_poll_question(q, index, count)) <= TELEGRAM_POLL_QUESTION_LIMIT
        and all(telegram_length(option) <= TELEGRAM_POLL_OPTION_LIMIT for option in q["options"])
    )


def question_material(q, index, count):
    """Fallback text contains the complete stem and options when poll limits are exceeded."""
    if poll_can_carry_full_content(q, index, count):
        return []
    source_str = _question_source(q)
    source = f"\n\n📚 Source: {source_str}" if source_str else ""
    options = "\n".join(f"{label}. {option}" for label, option in zip("ABCD", q["options"]))
    full = f"🧠 QUESTION {index + 1}/{count}\n\n{q['question']}\n\n{options}{source}"
    return split_telegram_text(full)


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


def build_poll_explanation_html(q, base_url=None, microtopic_paths=None):
    has_micro = has_microtopic_ids(q)
    url = build_question_url(q, base_url=base_url, utm_medium="quiz_poll", microtopic_paths=microtopic_paths)
    cta = "📖 Study this concept →" if has_micro else "📝 Practice daily PYQs →"
    correct_idx = q["correct"]
    fallback = f"Correct answer: {chr(65 + correct_idx)}. {q['options'][correct_idx]}"
    raw_expl = str(q.get("explanation") or "").strip()
    pyq_answer = q.get("pyq_answer")
    body_source = raw_expl if (raw_expl and (pyq_answer is None or pyq_answer == correct_idx)) else fallback
    body_budget = TELEGRAM_POLL_SOLUTION_LIMIT - telegram_length(cta) - telegram_length("\n")
    body = truncate_utf16(body_source, body_budget)
    link_html = f'<a href="{html.escape(url, quote=True)}">{html.escape(cta)}</a>'
    return f"{html.escape(body)}\n{link_html}" if body else link_html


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


def load_questions(questions_path=QUESTIONS_JSON, **kwargs):
    records = load_shared_questions(BOOK, **kwargs)
    by_stem, by_sq = load_pyq_index(questions_path)
    for rec in records:
        id_parts = str(rec.get("id") or "").split("|")
        session = rec.get("session") or (id_parts[0] if len(id_parts) >= 1 else "")
        qno = rec.get("qno") or (id_parts[2] if len(id_parts) >= 3 else "")
        sk = _normalize_stem(rec.get("question", ""))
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
        rec.setdefault("explanation", str(matched.get("explanation") or "").strip() if matched else "")
        rec.setdefault("unit", matched.get("unit") if matched else None)
        rec.setdefault("topic", matched.get("topic") if matched else None)
        rec.setdefault("micro", matched.get("micro") if matched else None)
        rec.setdefault("pyq_answer", matched.get("answer") if matched else None)
    return records


def read_state():
    return read_posted_ids(STATE)


def save_state(ids):
    save_posted_ids(ids, STATE)


def main():
    bot_token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    chat_id = os.environ.get("TELEGRAM_CHAT_ID", "")
    if not bot_token or not chat_id:
        raise RuntimeError("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID environment variables are required.")
    raw_count = os.getenv("DAILY_QUESTION_COUNT")
    daily_count = int(raw_count) if raw_count is not None and raw_count.strip() else DAILY_COUNT
    if daily_count < 1:
        raise RuntimeError("DAILY_QUESTION_COUNT must be positive.")

    all_questions = load_questions()
    posted = read_state()
    unused = [q for q in all_questions if q["id"] not in set(posted)]
    if len(unused) < daily_count:
        posted, unused = [], all_questions[:]
    if len(unused) < daily_count:
        raise RuntimeError(f"Only {len(unused)} eligible questions; {daily_count} required.")

    selected = random.SystemRandom().sample(unused, daily_count)
    today = datetime.now(ZoneInfo("Asia/Kolkata")).strftime("%A, %d %B %Y")
    home_url = html.escape(build_web_url("index.html", utm_medium="quiz_post"), quote=True)
    practice_url = html.escape(build_web_url("daily-practice.html", utm_medium="quiz_post"), quote=True)
    microtopic_paths = load_microtopic_paths()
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
            f"📚 <b>{len(selected)} questions</b>  •  📝 <b>Instant answer reveal</b>\n"
            f'🌐 <a href="{home_url}">Study structured notes &amp; PYQs on NET-Psychology</a>\n'
            "💡 Attempt every poll before checking the explanation.\n\n"
            "👇 <b>Let’s begin — your daily practice starts here!</b>"
        ),
    }, bot_token=bot_token)
    count = len(selected)
    for index, q in enumerate(selected):
        chunks = question_material(q, index, count)
        for part_no, chunk in enumerate(chunks, start=1):
            suffix = f"\n\n(Part {part_no}/{len(chunks)})" if len(chunks) > 1 else ""
            telegram("sendMessage", {
                "chat_id": chat_id,
                "text": chunk + suffix,
                "disable_web_page_preview": "true",
            }, bot_token=bot_token)
            time.sleep(0.5)
        full_content_in_poll = poll_can_carry_full_content(q, index, count)
        poll_question = (
            numbered_poll_question(q, index, count)
            if full_content_in_poll
            else f"QUESTION {index + 1}/{count} — select the correct option"
        )
        poll_options = (
            q["options"]
            if full_content_in_poll
            else [f"Option {label}" for label in "ABCD"]
        )
        telegram("sendPoll", {
            "chat_id": chat_id,
            "question": poll_question,
            "options": json.dumps(poll_options, ensure_ascii=False),
            "type": "quiz",
            "correct_option_id": str(q["correct"]),
            "is_anonymous": "true",
            "explanation_parse_mode": "HTML",
            "explanation": build_poll_explanation_html(q, microtopic_paths=microtopic_paths),
        }, bot_token=bot_token)
        posted.append(q["id"])
        save_state(posted)  # Persist after each successful poll, including partial-run recovery.
        time.sleep(1.2)
    telegram("sendMessage", {
        "chat_id": chat_id,
        "parse_mode": "HTML",
        "text": (
            "✅ <b>Quiz completed!</b>\n"
            "How many did you get right? Share your score in the comments.\n\n"
            f'🎯 <a href="{practice_url}">Continue with Daily PYQ Practice</a>\n'
            f'📚 <a href="{home_url}">Explore full syllabus notes on NET-Psychology</a>\n\n'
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
