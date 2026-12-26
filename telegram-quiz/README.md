# Telegram Daily UGC NET Psychology Quiz

This automation publishes a daily 5-question UGC NET Psychology quiz directly to Telegram using the **Telegram Bot API** (`quiz_poster.py`). GitHub Actions runs daily at **6:00 PM IST (`30 12 * * *` UTC)** and can also be triggered manually via `workflow_dispatch`.

## Each daily quiz

- A formatted introduction with the quiz date and a link to the NET-Psychology web application (with link previews disabled to keep the header compact).
- Five exam-focused Paper II (2019+) questions by default (`DAILY_QUESTION_COUNT=5`).
- Complete question stems, shared passages/case context, List I/List II content (when present), and all four full answer choices.
- One native Telegram quiz poll per question, with a concise explanation popup and a clickable UTM-tagged deep link to the matching canonical static `micro-topics/{u}-{t}-{m}-{slug}/` page (resolved from `../data/syllabus-index.json`, with `daily-practice.html` fallback when no micro-topic mapping exists).
- A closing message with clickable links to `daily-practice.html` and `index.html` for continued web study.

When a question stem exceeds Telegram's 300-character poll limit or any option exceeds the 100-character option limit, `quiz_poster.py` automatically splits and posts the full stem and options as plain-text message part(s) immediately before a compact `Option A`–`Option D` quiz poll. The correct option remains linked to the workbook answer key, while explanations and micro-topic IDs are cross-mapped from `../content/questions/questions.json`. The base web application URL defaults to `https://ankitvrsharma.github.io/NET-Psychology/` and can be overridden via the optional `WEB_APP_BASE_URL` environment variable.

## No-repeat history and failure alerts

- **No repeats:** Question IDs are persisted in `posted_ids.json` immediately after each successful `sendPoll` call. Questions are not repeated until the unused eligible question pool is exhausted.
- **Partial-run recovery:** The workflow commits `telegram-quiz/posted_ids.json` in an `if: always()` step so partial progress is preserved even if a run fails mid-batch.
- **Automated failure alerts:** If the publishing job fails, an `if: failure()` step opens (or comments on) a single open GitHub issue labeled `telegram-quiz-failure` with a direct link to the failed workflow run.

## Repository files

- `data/question_bank.xlsx` — source workbook (worksheet: **Question Bank**).
- `quiz_poster.py` — active Telegram Bot API daily quiz publisher.
- `question_loader.py` — shared workbook loader and `posted_ids.json` state helpers.
- `validate_workbook.py` — CI validator for workbook schema, column alignment, and `posted_ids.json`.
- `posted_ids.json` — question IDs already posted, used to avoid repeats.
- `schedule_quiz.py` / `create_user_session.py` — legacy Telethon MTProto scheduler (retained for reference; no longer used by the daily workflow because user `StringSession` tokens can expire).
- `../.github/workflows/telegram-daily-quiz.yml` — daily Bot API publishing workflow, PR validation, and failure alerting.

## Question bank requirements

The workbook should contain a worksheet named **Question Bank** and columns for **Exam Session**, **Paper**, **Q No.**, **Question / Instructions**, **Option A–D**, and **Correct Option**. Shared passage/context and List I/List II columns are included when present. Legacy column names are supported.

A row is eligible when it has a stable session/paper/question identifier, question content, four non-empty options, and an unambiguous answer key of A, B, C or D. Long question stems and answer choices are retained as preceding text messages. Missing or ambiguous answer keys are skipped rather than guessed.

## Telegram Bot setup

The publisher uses a non-expiring Telegram Bot token rather than a personal user session:

1. Open [@BotFather](https://t.me/BotFather) on Telegram and create a new bot (or reuse an existing bot) to obtain its HTTP API token.
2. Add the bot as an **administrator** of your target Telegram channel with permission to **post messages** (and polls).
3. Configure GitHub Actions repository secrets under **Settings → Secrets and variables → Actions**:
   - Add `TELEGRAM_BOT_TOKEN` (from BotFather)
   - Ensure `TELEGRAM_CHAT_ID` is set (channel username such as `@yourchannel`, or its numeric ID)
   - Remove the legacy personal `TELEGRAM_SESSION` secret (and optionally `TELEGRAM_API_ID` / `TELEGRAM_API_HASH`) once the Bot API workflow is confirmed working.

**Security:** Never commit `TELEGRAM_BOT_TOKEN` to Git or expose it in logs. If a token is ever leaked, revoke and regenerate it immediately via `@BotFather`.

## Running and verifying

1. Confirm `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` secrets are configured.
2. Open the repository's **Actions** tab and select **Daily Telegram Psychology Quiz**.
3. Click **Run workflow** to post a quiz immediately and verify formatting, canonical `micro-topics/...` links, and `posted_ids.json` updates.

Afterward, the daily **6:00 PM IST (`30 12 * * *` UTC)** schedule runs automatically. Note that GitHub Actions cron triggers may experience minor delivery delays under platform load.

## Answer-key limitation

The source workbook's answer field may reflect the answer printed in the source PDF. This automation does not independently verify every answer against NTA's final answer key. Review answer keys before treating polls as authoritative exam guidance.
