#!/usr/bin/env python3
"""Top up Telegram's native scheduled queue with complete daily psychology quizzes."""
import asyncio, html, json, os, random, re, sys
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode, urljoin
from zoneinfo import ZoneInfo
from telethon import TelegramClient, functions, types
from telethon.sessions import StringSession
from question_loader import (
    DEFAULT_LEDGER,
    cell,
    load_ledger_index,
    load_questions as load_shared_questions,
    normalize_paper,
    normalize_session_key,
    parse_question_number,
    read_posted_ids,
    save_posted_ids,
)

ROOT=Path(__file__).resolve().parent
BOOK=ROOT/"data"/"question_bank.xlsx"
QUESTIONS_JSON=ROOT.parent/"content"/"questions"/"questions.json"
LEDGER_JSON=DEFAULT_LEDGER
STATE=ROOT/"posted_ids.json"
IST=ZoneInfo("Asia/Kolkata")
DEFAULT_DAILY_QUESTION_COUNT=5
DEFAULT_TARGET_QUIZZES=7
DEFAULT_QUEUE_LIMIT=80
MESSAGE_GAP_MINUTES=1
DEFAULT_WEB_APP_BASE_URL="https://ankitvrsharma.github.io/NET-Psychology/"
TELEGRAM_POLL_SOLUTION_LIMIT=200
TELEGRAM_POLL_SOLUTION_MAX_NEWLINES=2

def telegram_length(text):
    return len(text.encode("utf-16-le")) // 2

def split_telegram_text(text, limit=3500):
    """Split long material at paragraph/sentence/word boundaries, with a hard fallback."""
    if telegram_length(text) <= limit:
        return [text]
    chunks=[]
    current=""
    segments=[]
    for paragraph in text.split("\n"):
        if telegram_length(paragraph) <= limit:
            segments.append(paragraph)
            continue
        sentence_parts=re.split(r"(?<=[?.;])\s+",paragraph)
        for sentence in sentence_parts:
            if telegram_length(sentence) <= limit:
                segments.append(sentence)
                continue
            words=sentence.split()
            piece=""
            for word in words:
                candidate=(piece+" "+word).strip()
                if telegram_length(candidate)>limit and piece:
                    segments.append(piece)
                    piece=word
                else:
                    piece=candidate
            if piece:
                if telegram_length(piece)<=limit:
                    segments.append(piece)
                else:
                    # Handles a single unusually long token (e.g. an unbroken URL).
                    hard_piece=""
                    for char in piece:
                        if telegram_length(hard_piece+char)>limit and hard_piece:
                            segments.append(hard_piece)
                            hard_piece=char
                        else:
                            hard_piece+=char
                    if hard_piece:
                        segments.append(hard_piece)
    for segment in segments:
        candidate=(current+"\n"+segment).strip()
        if telegram_length(candidate)>limit and current:
            chunks.append(current)
            current=segment
        else:
            current=candidate
    if current:
        chunks.append(current)
    if any(telegram_length(chunk)>limit for chunk in chunks):
        raise RuntimeError("A question text part still exceeds the safe Telegram message size.")
    return chunks

def get_web_app_base_url(base_url=None):
    raw=(base_url if base_url is not None else os.getenv("WEB_APP_BASE_URL","")).strip()
    resolved=raw or DEFAULT_WEB_APP_BASE_URL
    return resolved.rstrip("/")+"/"

def build_web_url(path="",params=None,*,utm_medium="quiz_post",utm_campaign="daily_quiz",base_url=None):
    base=get_web_app_base_url(base_url)
    target=urljoin(base,path.lstrip("/")) if path else base
    query=[]
    if params:
        for key,value in params.items():
            if value is not None and str(value).strip():
                query.append((key,str(value).strip()))
    query.extend([
        ("utm_source","telegram"),
        ("utm_medium",utm_medium),
        ("utm_campaign",utm_campaign),
    ])
    return f"{target}?{urlencode(query)}"

def normalize_stem(text):
    return re.sub(r"[^a-z0-9]+"," ",str(text or "").lower()).strip()

def normalize_session(text):
    return re.sub(r"\s+"," ",str(text or "").lower()).strip()

def normalize_question_number(value):
    match=re.search(r"\d+",str(value or "").strip())
    return int(match.group(0)) if match else None

def has_microtopic_ids(record):
    if not isinstance(record,dict):
        return False
    return all(record.get(field) is not None and str(record.get(field)).strip()!=""
               for field in ("unit","topic","micro"))

def build_question_url(record,base_url=None,utm_medium="quiz_poll"):
    if has_microtopic_ids(record):
        return build_web_url(
            "microtopic.html",
            {"unit":record["unit"],"topic":record["topic"],"micro":record["micro"]},
            utm_medium=utm_medium,
            base_url=base_url,
        )
    return build_web_url("daily-practice.html",utm_medium=utm_medium,base_url=base_url)

def load_pyq_index(questions_path=QUESTIONS_JSON):
    by_stem={}
    by_session_qno={}
    path=Path(questions_path) if questions_path is not None else None
    if not path or not path.exists():
        return by_stem,by_session_qno
    try:
        payload=json.loads(path.read_text(encoding="utf-8"))
    except (OSError,ValueError):
        return by_stem,by_session_qno
    pyq_records=payload.get("pyq",[]) if isinstance(payload,dict) else []
    if not isinstance(pyq_records,list):
        return by_stem,by_session_qno
    for rec in pyq_records:
        if not isinstance(rec,dict):
            continue
        stem_key=normalize_stem(rec.get("question"))
        if stem_key:
            by_stem.setdefault(stem_key,[]).append(rec)
        sess_key=normalize_session(rec.get("session"))
        qno_key=normalize_question_number(rec.get("question_number"))
        if sess_key and qno_key is not None:
            by_session_qno.setdefault((sess_key,qno_key),[]).append(rec)
    return by_stem,by_session_qno

def match_pyq_record(question,session,qno,by_stem,by_session_qno):
    stem_key=normalize_stem(question)
    sess_key=normalize_session(session)
    qno_key=normalize_question_number(qno)
    if stem_key and stem_key in by_stem:
        candidates=by_stem[stem_key]
        if len(candidates)==1:
            return candidates[0]
        if sess_key and qno_key is not None:
            narrowed=[c for c in candidates
                      if normalize_session(c.get("session"))==sess_key
                      and normalize_question_number(c.get("question_number"))==qno_key]
            if len(narrowed)==1:
                return narrowed[0]
        return candidates[0]
    if sess_key and qno_key is not None:
        candidates=by_session_qno.get((sess_key,qno_key),[])
        if len(candidates)==1:
            return candidates[0]
    return None

def enrich_question_records(records, questions_path=QUESTIONS_JSON, ledger_path=None):
    by_stem, by_session_qno = load_pyq_index(questions_path)
    ledger_index = load_ledger_index(ledger_path) if ledger_path is not None else {}
    enriched = []
    for record in records:
        if "session" not in record or "qno" not in record:
            parts = str(record.get("id") or "").split("|")
            session = record.get("session") or (parts[0] if len(parts) >= 1 else "")
            paper = record.get("paper") or (parts[1] if len(parts) >= 2 else "")
            qno = record.get("qno") or (parts[2] if len(parts) >= 3 else "")
        else:
            session = record.get("session") or ""
            paper = record.get("paper") or ""
            qno = record.get("qno") or ""
        matched = match_pyq_record(record.get("question", ""), session, qno, by_stem, by_session_qno)
        if matched and matched.get("quarantined"):
            continue
        if ledger_index and (not paper or normalize_paper(paper) == "paper ii"):
            qno_int = parse_question_number(qno)
            sq_key = (normalize_session_key(session), qno_int)
            ledger_entry = ledger_index.get(sq_key) if sq_key[0] and qno_int is not None else None
            if ledger_entry is not None and ledger_entry["answer"] != record.get("correct"):
                raise ValueError(
                    f"{record.get('id')}: workbook answer {record.get('correct')!r} disagrees with "
                    f"canonical ledger {ledger_entry['answer_letter']!r} ({ledger_entry['answer']}) "
                    f"for {ledger_entry['id']}."
                )
        record.setdefault("explanation", str(matched.get("explanation") or "").strip() if matched else "")
        record.setdefault("unit", matched.get("unit") if matched else None)
        record.setdefault("topic", matched.get("topic") if matched else None)
        record.setdefault("micro", matched.get("micro") if matched else None)
        record.setdefault("pyq_id", matched.get("id") if matched else None)
        record.setdefault("pyq_answer", matched.get("answer") if matched else None)
        record["web_url"] = build_question_url(record)
        enriched.append(record)
    return enriched

def load_questions(book_path=BOOK, questions_path=QUESTIONS_JSON, ledger_path=LEDGER_JSON, **kwargs):
    records = load_shared_questions(
        book_path,
        ledger_path=ledger_path,
        questions_path=questions_path,
        **kwargs,
    )
    return enrich_question_records(records, questions_path=questions_path, ledger_path=ledger_path)

def read_state():
    return read_posted_ids(STATE)

def save_state(ids):
    save_posted_ids(ids, STATE)

TELEGRAM_POLL_QUESTION_LIMIT=255  # MTProto user-account limit; bots may use up to 300.
TELEGRAM_POLL_OPTION_LIMIT=100

def numbered_poll_question(q,index,count):
    """Give every native poll a consistent visible position in the daily sequence."""
    return f"QUESTION {index+1}/{count} — {q['question']}"

def poll_can_carry_full_content(q,index,count):
    """MTProto user polls allow 255 UTF-16 units; each answer allows 100."""
    return (telegram_length(numbered_poll_question(q,index,count)) <= TELEGRAM_POLL_QUESTION_LIMIT
            and all(telegram_length(option) <= TELEGRAM_POLL_OPTION_LIMIT
                    for option in q["options"]))

def question_material(q,index,count):
    """Fallback text contains the complete stem and options when poll limits are exceeded."""
    if poll_can_carry_full_content(q,index,count):
        return []
    source=f"\n\n📚 Source: {q['source']}" if q["source"] else ""
    options="\n".join(f"{label}. {option}" for label,option in zip("ABCD",q["options"]))
    full=f"🧠 QUESTION {index+1}/{count}\n\n{q['question']}\n\n{options}{source}"
    return split_telegram_text(full)

def quiz_message_count(selected):
    total=2  # introduction and closing message
    for index,q in enumerate(selected):
        total += len(question_material(q,index,len(selected))) + 1  # fallback text parts + native poll
    return total

def choose_questions(all_questions,used_ids,count):
    unused=[q for q in all_questions if q["id"] not in used_ids]
    if len(unused)<count:
        used_ids.clear()
        unused=all_questions[:]
    if len(unused)<count:
        raise RuntimeError(f"Only {len(unused)} eligible questions; {count} required.")
    selected=random.SystemRandom().sample(unused,count)
    used_ids.update(q["id"] for q in selected)
    return selected

def truncate_utf16(text,max_units):
    cleaned=re.sub(r"\s+"," ",str(text or "")).strip()
    if max_units<=0 or not cleaned:
        return ""
    if telegram_length(cleaned)<=max_units:
        return cleaned
    ellipsis="…"
    ellipsis_len=telegram_length(ellipsis)
    if max_units<=ellipsis_len:
        return ""
    budget=max_units-ellipsis_len
    acc=[]
    used=0
    for ch in cleaned:
        ch_len=telegram_length(ch)
        if used+ch_len>budget:
            break
        acc.append(ch)
        used+=ch_len
    prefix="".join(acc).rstrip()
    if " " in prefix:
        trimmed=prefix.rsplit(" ",1)[0].rstrip(" ,;:-")
        if trimmed and telegram_length(trimmed)>=max(1,budget//2):
            prefix=trimmed
    return f"{prefix}{ellipsis}" if prefix else ""

def build_poll_solution(q,base_url=None):
    url=build_question_url(q,base_url=base_url,utm_medium="quiz_poll")
    cta="📖 Study this concept →" if has_microtopic_ids(q) else "📝 Practice daily PYQs →"
    correct_idx=q.get("correct",0)
    correct_letter="ABCD"[correct_idx] if 0<=correct_idx<4 else "A"
    options=q.get("options") or []
    correct_option=options[correct_idx] if 0<=correct_idx<len(options) else ""
    fallback_body=(f"Correct answer: {correct_letter}. {correct_option}".strip()
                   if correct_option else f"Correct answer: {correct_letter}.")
    raw_explanation=str(q.get("explanation") or "").strip()
    pyq_answer=q.get("pyq_answer")
    if raw_explanation and (pyq_answer is None or pyq_answer==correct_idx):
        body_source=raw_explanation
    else:
        body_source=fallback_body
    cta_len=telegram_length(cta)
    newline_len=telegram_length("\n")
    body_budget=TELEGRAM_POLL_SOLUTION_LIMIT-cta_len-newline_len
    body=truncate_utf16(body_source,body_budget)
    if body:
        prefix=f"{body}\n"
        solution=f"{prefix}{cta}"
        offset=telegram_length(prefix)
    else:
        solution=truncate_utf16(cta,TELEGRAM_POLL_SOLUTION_LIMIT)
        offset=0
    length=telegram_length(solution)-offset
    if telegram_length(solution)>TELEGRAM_POLL_SOLUTION_LIMIT:
        raise RuntimeError("Poll solution exceeds Telegram's 200 UTF-16 code-unit limit.")
    if solution.count("\n")>TELEGRAM_POLL_SOLUTION_MAX_NEWLINES:
        raise RuntimeError("Poll solution exceeds Telegram's 2-newline limit.")
    entity=types.MessageEntityTextUrl(offset=offset,length=length,url=url)
    return solution,[entity]

def build_intro(date_label,count,base_url=None):
    site_url=html.escape(build_web_url("index.html",utm_medium="quiz_post",base_url=base_url),quote=True)
    return f"""🧠 <b>NET JRF PSYCHOLOGY</b>
<i>Daily practice. Stronger concepts. Better scores.</i>
━━━━━━━━━━━━━━━━━━━━
🎯 <b>DAILY QUIZ CHALLENGE</b>
📅 {date_label}

Challenge yourself with <b>{count} exam-focused questions</b>.

📝 <b>HOW TO PARTICIPATE</b>
1. Read each question carefully.
2. Select your answer in the poll.
3. Check the correct answer and explanation after voting.

🌐 <a href="{site_url}">Study structured notes &amp; PYQs on NET-Psychology</a>
💡 <i>Attempt every question before checking your score.</i>
━━━━━━━━━━━━━━━━━━━━
👇 <b>Your quiz starts below. All the best!</b>"""

def build_outro(base_url=None):
    practice_url=html.escape(
        build_web_url("daily-practice.html",utm_medium="quiz_post",base_url=base_url),quote=True)
    home_url=html.escape(
        build_web_url("index.html",utm_medium="quiz_post",base_url=base_url),quote=True)
    return ("🏁 <b>YOU'VE COMPLETED TODAY'S QUIZ!</b>\n"
            "How many answers did you get right?\n\n"
            f"🎯 <a href=\"{practice_url}\">Continue with Daily PYQ Practice</a>\n"
            f"📚 <a href=\"{home_url}\">Explore full syllabus notes on NET-Psychology</a>\n\n"
            "💬 Share your score in the comments.\n"
            "🔁 Challenge a friend preparing for NET/JRF.\n"
            "<i>Consistency turns preparation into progress.</i>")

def next_start_date(existing_quiz_dates,now):
    first=now.date()
    today_slot=datetime.combine(first,datetime.min.time(),tzinfo=IST).replace(hour=18,minute=0)
    if today_slot <= now+timedelta(minutes=10):
        first += timedelta(days=1)
    if existing_quiz_dates:
        latest=max(existing_quiz_dates)
        first=max(first,latest+timedelta(days=1))
    return first

async def schedule_quiz(client,peer,selected,quiz_date,posted_ids):
    count=len(selected)
    slot=datetime.combine(quiz_date,datetime.min.time(),tzinfo=IST).replace(hour=18,minute=0)
    scheduled=0
    def take_slot():
        nonlocal slot,scheduled
        current=slot
        slot += timedelta(minutes=MESSAGE_GAP_MINUTES)
        scheduled += 1
        return current
    date_label=quiz_date.strftime("%A, %d %B %Y")
    await client.send_message(peer,build_intro(date_label,count),parse_mode="html",
                              link_preview=False,schedule=take_slot())
    for i,q in enumerate(selected):
        chunks=question_material(q,i,count)
        for part_no,chunk in enumerate(chunks,1):
            suffix=f"\n\n(Part {part_no}/{len(chunks)})" if len(chunks)>1 else ""
            await client.send_message(peer,chunk+suffix,schedule=take_slot())
            await asyncio.sleep(0.25)
        full_content_in_poll=poll_can_carry_full_content(q,i,count)
        poll_question=(numbered_poll_question(q,i,count) if full_content_in_poll
                       else f"QUESTION {i+1}/{count} — select the correct option")
        poll_answers=(q["options"] if full_content_in_poll else
                      [f"Option {label}" for label in "ABCD"])
        poll=types.Poll(
            id=random.getrandbits(63),
            hash=random.getrandbits(63),
            question=types.TextWithEntities(text=poll_question,entities=[]),
            answers=[types.InputPollAnswer(
                text=types.TextWithEntities(text=option,entities=[]),media=None)
                for option in poll_answers],
            quiz=True)
        solution_text,solution_entities=build_poll_solution(q)
        media=types.InputMediaPoll(poll=poll,correct_answers=[q["correct"]],
                                   solution=solution_text,solution_entities=solution_entities)
        await client(functions.messages.SendMediaRequest(
            peer=peer,media=media,message="",
            random_id=random.getrandbits(63),
            schedule_date=int(take_slot().timestamp())))
        posted_ids.append(q["id"])
        save_state(posted_ids)
        await asyncio.sleep(0.25)
    await client.send_message(peer,build_outro(),parse_mode="html",schedule=take_slot())
    return scheduled,slot

async def main():
    api_id=int(os.environ["TELEGRAM_API_ID"])
    api_hash=os.environ["TELEGRAM_API_HASH"]
    session=os.environ["TELEGRAM_SESSION"]
    channel=os.environ["TELEGRAM_CHAT_ID"]
    count=int(os.getenv("DAILY_QUESTION_COUNT",str(DEFAULT_DAILY_QUESTION_COUNT)))
    target_quizzes=int(os.getenv("TARGET_QUIZZES_AHEAD",str(DEFAULT_TARGET_QUIZZES)))
    queue_limit=int(os.getenv("MAX_SCHEDULED_MESSAGES",str(DEFAULT_QUEUE_LIMIT)))
    test_mode=os.getenv("QUIZ_TEST_MODE","").lower() in {"1","true","yes"}
    if count<1 or target_quizzes<1 or queue_limit<1:
        raise RuntimeError("Question count, target quiz count and queue limit must be positive.")

    client=TelegramClient(StringSession(session),api_id,api_hash)
    await client.connect()
    try:
        if not await client.is_user_authorized():
            raise RuntimeError("Telegram session is not authorised; regenerate TELEGRAM_SESSION.")
        peer=await client.get_entity(channel)

        if test_mode:
            test_question="TEST ONLY — Which option is the correct answer?"
            test_poll=types.Poll(
                id=random.getrandbits(63),hash=random.getrandbits(63),
                question=types.TextWithEntities(text=test_question,entities=[]),
                answers=[types.PollAnswer(
                    text=types.TextWithEntities(text=label,entities=[]),option=os.urandom(4))
                    for label in ["Option A — incorrect","Option B — correct",
                                  "Option C — incorrect","Option D — incorrect"]],
                quiz=True)
            test_solution,test_solution_entities=build_poll_solution({
                "correct":1,
                "options":["Option A — incorrect","Option B — correct",
                           "Option C — incorrect","Option D — incorrect"],
                "explanation":"Correct answer: B. Option B is marked correct for this automated test poll.",
            })
            test_media=types.InputMediaPoll(poll=test_poll,correct_answers=[1],
                                            solution=test_solution,
                                            solution_entities=test_solution_entities)
            test_time=datetime.now(IST)+timedelta(minutes=10)
            sent=await client(functions.messages.SendMediaRequest(
                peer=peer,media=test_media,message="",
                random_id=random.getrandbits(63),
                schedule_date=int(test_time.timestamp())))
            # Capture the scheduled message ID from Telegram's send response first.
            # History lookup is an additional verification/fallback, never a prerequisite
            # for attempting cleanup after a successful send.
            test_ids=[]
            for update in getattr(sent,"updates",[]):
                message=getattr(update,"message",None)
                poll=getattr(getattr(message,"media",None),"poll",None)
                question=getattr(poll,"question",None)
                if getattr(question,"text",None)==test_question and getattr(message,"id",None):
                    test_ids.append(message.id)
            history_verified=False
            history_error=None
            try:
                history=await client(functions.messages.GetScheduledHistoryRequest(peer=peer,hash=0))
                for message in history.messages:
                    poll=getattr(getattr(message,"media",None),"poll",None)
                    question=getattr(poll,"question",None)
                    if getattr(question,"text",None)==test_question:
                        test_ids.append(message.id)
                        history_verified=True
            except Exception as exc:
                history_error=exc
            test_ids=list(dict.fromkeys(test_ids))
            cleanup_error=None
            if test_ids:
                try:
                    await client(functions.messages.DeleteScheduledMessagesRequest(peer=peer,id=test_ids))
                except Exception as exc:
                    cleanup_error=exc
            if cleanup_error:
                raise RuntimeError(
                    "Telegram accepted the test poll, but deleting the temporary scheduled poll failed. "
                    "Check the channel's scheduled messages immediately.") from cleanup_error
            if not test_ids:
                detail=f" History lookup failed: {history_error}" if history_error else ""
                raise RuntimeError(
                    "Telegram accepted the test request, but no scheduled message ID was available "
                    "to confirm and clean up the test poll." + detail)
            if not history_verified:
                detail=f" (history lookup also failed: {history_error})" if history_error else ""
                raise RuntimeError(
                    "The temporary test poll was deleted using the send response ID, but history "
                    "could not independently verify it." + detail)
            print("TEST MODE: Telegram accepted the quiz poll, verified it in scheduled history, and removed it.")
            return

        history=await client(functions.messages.GetScheduledHistoryRequest(peer=peer,hash=0))
        queued=list(history.messages)
        now=datetime.now(IST)
        existing_quiz_dates=[]
        for message in queued:
            message_text=getattr(message,"message","") or ""
            if "DAILY QUIZ CHALLENGE" in message_text:
                message_date=getattr(message,"date",None)
                if message_date:
                    existing_quiz_dates.append(message_date.astimezone(IST).date())
        # One-time migration: remove complete quiz batches AND orphaned quiz fragments.
        # Failed historical runs may have left question polls before an intro or after an outro.
        force_refresh=os.getenv("REFRESH_LEGACY_QUIZ_QUEUE","false").lower() in {"1","true","yes"}
        if force_refresh:
            # Load all historical rows (unfiltered by year/paper) so previously queued
            # pre-2019 and Paper III polls are recognized and removed cleanly.
            historical_questions=load_questions(
                min_exam_year=None,allowed_papers=None,log_summary=False)
            known_question_texts={q["question"].strip() for q in historical_questions}
            refresh_ids=[]
            ordered=sorted(queued,key=lambda m:getattr(m,"date",datetime.min.replace(tzinfo=IST)))
            for message in ordered:
                message_text=(getattr(message,"message","") or "").strip()
                media=getattr(message,"media",None)
                poll=getattr(media,"poll",None)
                poll_question=getattr(getattr(poll,"question",None),"text","") or ""
                is_quiz_intro="DAILY QUIZ CHALLENGE" in message_text
                is_quiz_outro="YOU'VE COMPLETED TODAY'S QUIZ" in message_text
                is_fallback_stem=message_text.startswith("🧠 QUESTION ")
                is_fallback_part=bool(re.search(r"\(Part \d+/\d+\)$",message_text))
                unnumbered_poll_question=re.sub(
                    r"^QUESTION \d+/\d+ — ", "", poll_question.strip())
                is_known_question_poll=(
                    poll_question.strip() in known_question_texts
                    or unnumbered_poll_question in known_question_texts)
                is_compact_fallback_poll=bool(re.fullmatch(
                    r"QUESTION \d+/\d+ — select the correct option",poll_question.strip()))
                if (is_quiz_intro or is_quiz_outro or is_fallback_stem or is_fallback_part
                        or is_known_question_poll or is_compact_fallback_poll):
                    if getattr(message,"id",None):
                        refresh_ids.append(message.id)
            refresh_ids=list(dict.fromkeys(refresh_ids))
            if refresh_ids:
                await client(functions.messages.DeleteScheduledMessagesRequest(peer=peer,id=refresh_ids))
                print(f"Migration removed {len(refresh_ids)} recognised quiz messages, including orphaned questions and polls; unrelated scheduled posts were preserved.")
            else:
                print("Migration found no recognised quiz messages to replace.")
            history=await client(functions.messages.GetScheduledHistoryRequest(peer=peer,hash=0))
            queued=list(history.messages)
            existing_quiz_dates=[]
            for message in queued:
                message_text=getattr(message,"message","") or ""
                if "DAILY QUIZ CHALLENGE" in message_text:
                    message_date=getattr(message,"date",None)
                    if message_date:
                        existing_quiz_dates.append(message_date.astimezone(IST).date())
        existing_quizzes=len(existing_quiz_dates)
        available_slots=max(0,queue_limit-len(queued))
        quizzes_needed=max(0,target_quizzes-existing_quizzes)
        print(f"Telegram scheduled messages currently queued: {len(queued)}")
        print(f"Recognised upcoming daily quiz introductions: {existing_quizzes}")
        print(f"Target: {target_quizzes} quizzes ahead; available message slots: {available_slots}")

        if quizzes_needed==0:
            print("Queue is already at or above the advance-coverage target; nothing added.")
            return
        if available_slots==0:
            print("Telegram scheduled-message safety limit reached; nothing added.")
            return

        all_questions=load_questions()
        posted_ids=read_state()
        used_ids=set(posted_ids)
        start_date=next_start_date(existing_quiz_dates,now)
        added_quizzes=0
        total_added_messages=0
        for offset in range(quizzes_needed):
            selected=choose_questions(all_questions,used_ids,count)
            needed=quiz_message_count(selected)
            remaining_slots=available_slots-total_added_messages
            if needed>queue_limit or needed>remaining_slots:
                print(f"Skipping this quiz entirely: a complete {count}-question quiz needs "
                      f"{needed} scheduled messages, but only {remaining_slots} safe slots "
                      f"remain (queue ceiling {queue_limit}). No part of this quiz was scheduled.")
                break
            quiz_date=start_date+timedelta(days=offset)
            added,final_slot=await schedule_quiz(
                client,peer,selected,quiz_date,posted_ids)
            if added!=needed:
                raise RuntimeError(f"Quiz message-count mismatch: preflight expected {needed}, "
                                   f"but scheduler reported {added}.")
            added_quizzes+=1
            total_added_messages+=added
            print(f"Scheduled quiz {added_quizzes} for {quiz_date.isoformat()}: "
                  f"{added} Telegram messages; last item at {final_slot-timedelta(minutes=1):%H:%M} IST.")
        print(f"Queue top-up complete: {added_quizzes} quiz(zes), "
              f"{total_added_messages} messages added.")
        print(f"Scheduled queue now expected to contain {len(queued)+total_added_messages} "
              f"messages (safety ceiling {queue_limit}).")
    finally:
        await client.disconnect()

if __name__=="__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        print(f"ERROR: {exc}",file=sys.stderr)
        raise
