# Architecture

Main plan: complete UGC NET Psychology learning platform.
Philosophy: Understand → Retrieve → Apply → Interleave → Space → Master.

## Hierarchy
Paper 2 → 10 Units/Chapters → Topics → Microtopics (stable hash URLs, breadcrumbs, related links).
Paper 1 is a separate area with its own syllabus organisation; it is not forced into Paper 2 units. Paper 1 content is not yet built and is labelled as such.

## Journeys
Daily Learning, Daily Practice, Quick Learn, Active Recall, Practice (topic/unit/mixed/exam-style), Revision Guidance when due, Progress.

## Microtopic page
Explanation first, then three support cards: Short Notes, I Understand, Detailed Explanation (3/2/1 columns responsive).

## Revision
Terminology: Schedule revision, Next revision, Revision due, Revision completed.
Missed by more than 5 days: reset to the 7-day stage. Missed by more than 8 days: reset to the 14-day stage.

## Mastery
The plan references agreed four criteria that were not supplied. Until the owner confirms them, mastery is provisional and evidence-based (lesson, recall, practice accuracy, revision); reading alone never confers mastery.

## PYQ frequency and recency
Frequency bands ("Asked 8+ times" = 8+, 4-7, 2-3, once, not asked yet) are all-time counts over every paper in the bank (2009-2026) and are labelled all-time wherever they guide priority. Beside every band/count label the site also shows the recent count: questions in the last 5 papers in the bank, chronologically (currently August 2024 to June 2026), stated in plain language ("12 all-time · none in last 5 papers"). Five papers is about two and a half exam cycles: long enough that one paper cannot swing a topic, short enough to show what NET asks now. All counts (all-time and recent, micro-topic/topic/chapter/lesson) are computed at runtime from the mapped PYQ data, single-sourced where bands are recomputed; the window (`RECENT_PAPERS`, `RECENT_FROM`, `RECENT_RANGE`) is defined once there and reused by the mastery card.

Ordering that guides what to study next uses a priority score: all-time count + 2 x recent count (`priorityScore`/`byPriority`, any `{pyq, recent}` record, so core-note micro-topics and exam triage can reuse it). It applies to Today lesson selection (weak-spot and confidence gates unchanged; saved plans are not rebuilt, only new picks use the new order), chapter Start picks, band-filtered and band-page lists, search tie-breaks, the PYQ hub highest-priority list, mixed/quick-learn pools, related micro-topics and the coverage audit. A stale band-A topic (12 all-time, none recent = 12) no longer outranks a currently-hot one (8 all-time, 5 recent = 18), while a heavy all-time topic still beats a light recent one (30 + 0 = 30 over 4 + 2x4 = 12). Pure statistics (top-10 share, half/80% coverage) stay all-time and are labelled as mapped counts.

## Data and privacy
Static GitHub Pages, local-first. Guests keep progress/settings/bookmarks in browser storage on the device, with export/import/reset; no tracking analytics active, no source books shown in the frontend.

Optional accounts use the live site's existing Supabase project (publishable key only, embedded REST client, same session storage key `netPsychSupabaseSession`, so existing accounts and sessions carry over). Beta state syncs under `learning_state.state._beta` (`{version, updatedAt, store}`); the live site's old progress object at the root of `state` is preserved untouched on every beta push (read-modify-write), so alternating between the old site and the beta cannot corrupt either. Merge rules are union/max (completed, bookmarks, attempts, ticks union; scores highest; revision by completions then recency; settings latest-change wins, defaults never overwrite customised), so sync never deletes progress. The wrong-question notebook (bank filter `scope=wrong`, deep-linkable as `#pyqs/all?scope=wrong`) lists scored questions whose first attempt was wrong, most recent wrong first, with fixed questions (latest re-attempt correct) below. Score integrity: the first attempt is the only one counted in the PYQ score and never changes; re-attempts are tracked separately per question (`progress.pyqReattempts[idx] = {n, last, at}`, store/backup/`_beta` version 2; version 1 state and backups migrate with empty re-attempt history). Re-attempt merge is union per question with count = max across devices (never summed, so re-sync cannot inflate it) and last result/timestamp from the later re-attempt, ties keeping the account record. Like bookmarks and attempts, deletion does not sync: resetting attempts/re-attempts on one device is undone by the next sync with a copy that still holds them. On first load, old-site progress (`netPsychProgress` micro records keyed unit-topic-micro, plus pathway keys) migrates into beta state idempotently; old keys are never deleted, and fields with no beta equivalent (practice-history correctness, recall notes, diagnostic profile, pathway queues) stay preserved in the old keys/remote root. No schema change was needed: `profiles` and `learning_state` with existing RLS are reused as-is.

## Release process
Branch + draft pull request, owner review, merge only after explicit approval. Never merge without approval.

## Known limits (beta)
430 micro-topics have core notes but no full lesson (123 lessons written); 69 PYQs mapped at topic level (2,414 of 2,483 mapped to a micro-topic); answers to all 2,471 scored PYQs are verified (owner-verified) and count in one PYQ score; 12 questions flawed as printed are not scored, each with its flaw reason; all 2,483 PYQ explanations checked, zero templated; Paper 1 content pending; mastery criteria provisional; analytics pending owner ID; account sync needs one real-account check by the owner (mock-verified only).
