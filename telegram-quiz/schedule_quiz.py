#!/usr/bin/env python3
"""Top up Telegram's native scheduled queue with complete daily psychology quizzes."""
import asyncio, json, os, random, re, sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parent
QUESTIONS_FILE=ROOT.parent/"content"/"questions"/"questions.json"
STATE=ROOT/"posted_ids.json"
IST=ZoneInfo("Asia/Kolkata")
DEFAULT_DAILY_QUESTION_COUNT=5
DEFAULT_TARGET_QUIZZES=7
DEFAULT_QUEUE_LIMIT=80
MESSAGE_GAP_MINUTES=1

def cell(row,*names):
    for name in names:
        value=row.get(name)
        if value is not None and str(value).strip(): return str(value).strip()
    return ""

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

def normalize_posted_id(raw_id):
    """Map legacy spreadsheet posted_ids.json keys to canonical questions.json IDs."""
    text=str(raw_id or "").strip()
    if not text:
        return ""
    if "|" in text:
        parts=[p.strip() for p in text.split("|")]
        if len(parts)==3:
            session,paper,qno=parts
            sess_slug=re.sub(r"\s+","-",session)
            qnum=re.sub(r"^Q","",qno,flags=re.I).strip()
            if paper.lower()=="paper iii":
                return f"{sess_slug}-Paper-III-{qnum}"
            return f"{sess_slug}-{qnum}"
    m=re.fullmatch(r"\d{4}-([A-Za-z]+_\d{4})-(Paper_II|Paper_III)-Q(\d+)",text)
    if m:
        sess_slug=m.group(1).replace("_","-")
        paper=m.group(2).replace("_"," ")
        qnum=m.group(3)
        if paper.lower()=="paper iii":
            return f"{sess_slug}-Paper-III-{qnum}"
        return f"{sess_slug}-{qnum}"
    return text

def normalized_posted_ids(posted_ids):
    return {nid for pid in posted_ids if (nid:=normalize_posted_id(pid))}

def load_questions(path=QUESTIONS_FILE):
    store=json.loads(Path(path).read_text(encoding="utf-8"))
    passages=store.get("passages",{}) if isinstance(store,dict) else {}
    raw_items=store if isinstance(store,list) else [*store.get("pyq",[]),*store.get("practice",[])]
    records=[]
    for item in raw_items:
        if not isinstance(item,dict):
            continue
        rid=str(item.get("id") or "").strip()
        stem=str(item.get("question") or "").strip()
        options=[str(o or "").strip() for o in (item.get("options") or [])]
        answer=item.get("answer")
        if not rid or not stem or len(options)!=4 or any(not x for x in options):
            continue
        if not isinstance(answer,int) or not (0<=answer<4):
            continue
        passage_text=""
        pid=str(item.get("passage_id") or "").strip()
        if pid and isinstance(passages.get(pid),dict):
            passage_text=str(passages[pid].get("text") or "").strip()
        elif isinstance(item.get("passage"),str):
            passage_text=item["passage"].strip()
        question="\n\n".join(x for x in (passage_text,stem) if x)
        session=str(item.get("session") or "").strip()
        paper=str(item.get("paper") or "").strip()
        source=" · ".join(x for x in (session,paper) if x)
        records.append({"id":rid,"question":question,"options":options,
                        "correct":answer,"source":source,"session":session,"paper":paper})
    if not records:
        raise RuntimeError(f"No eligible questions in {path!s}")
    return records

def read_state():
    try:
        data=json.loads(STATE.read_text(encoding="utf-8"))
        return data if isinstance(data,list) else []
    except (OSError,ValueError):
        return []

def save_state(ids):
    STATE.write_text(json.dumps(ids,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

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

def build_intro(date_label,count):
    return f"""🧠 <b>NET JRF PSYCHOLOGY</b>
<i>Daily practice. Stronger concepts. Better scores.</i>
━━━━━━━━━━━━━━━━━━━━
🎯 <b>DAILY QUIZ CHALLENGE</b>
📅 {date_label}

Challenge yourself with <b>{count} exam-focused questions</b>.

📝 <b>HOW TO PARTICIPATE</b>
1. Read each question carefully.
2. Select your answer in the poll.
3. Check the correct answer after voting.

💡 <i>Attempt every question before checking your score.</i>
━━━━━━━━━━━━━━━━━━━━
👇 <b>Your quiz starts below. All the best!</b>"""

def build_outro():
    return ("🏁 <b>YOU'VE COMPLETED TODAY'S QUIZ!</b>\n"
            "How many answers did you get right?\n\n"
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
    from telethon import functions, types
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
                              schedule=take_slot())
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
        media=types.InputMediaPoll(poll=poll,correct_answers=[q["correct"]],
                                   solution=None,solution_entities=None)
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
    count=int(os.getenv("DAILY_QUESTION_COUNT",str(DEFAULT_DAILY_QUESTION_COUNT)))
    target_quizzes=int(os.getenv("TARGET_QUIZZES_AHEAD",str(DEFAULT_TARGET_QUIZZES)))
    queue_limit=int(os.getenv("MAX_SCHEDULED_MESSAGES",str(DEFAULT_QUEUE_LIMIT)))
    test_mode=os.getenv("QUIZ_TEST_MODE","").lower() in {"1","true","yes"}
    if count<1 or target_quizzes<1 or queue_limit<1:
        raise RuntimeError("Question count, target quiz count and queue limit must be positive.")

    all_questions=load_questions()
    posted_ids=read_state()
    used_ids=normalized_posted_ids(posted_ids)

    if test_mode:
        sessions=len({q["session"] for q in all_questions if q.get("session")})
        unused_count=sum(1 for q in all_questions if q["id"] not in used_ids)
        sample=choose_questions(all_questions,set(used_ids),count)
        print(f"TEST MODE: Loaded {len(all_questions)} eligible questions across {sessions} sessions from {QUESTIONS_FILE.name}.")
        print(f"TEST MODE: Respected {len(used_ids)} previously posted IDs ({unused_count} unused eligible questions remaining; sampled {len(sample)}).")
        if not all(os.getenv(k) for k in ("TELEGRAM_API_ID","TELEGRAM_API_HASH","TELEGRAM_SESSION","TELEGRAM_CHAT_ID")):
            print("TEST MODE: Telegram credentials not set; local canonical JSON dry-run succeeded.")
            return

    from telethon import TelegramClient, functions, types
    from telethon.sessions import StringSession

    api_id=int(os.environ["TELEGRAM_API_ID"])
    api_hash=os.environ["TELEGRAM_API_HASH"]
    session=os.environ["TELEGRAM_SESSION"]
    channel=os.environ["TELEGRAM_CHAT_ID"]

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
            test_media=types.InputMediaPoll(poll=test_poll,correct_answers=[1],
                                            solution=None,solution_entities=None)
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
            all_questions=load_questions()
            known_question_texts={q["question"].strip() for q in all_questions}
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
        used_ids=normalized_posted_ids(posted_ids)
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
