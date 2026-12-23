"""Verification state schema and orphan-ID validator."""

VERIFICATION_BUCKETS = {
    "microtopics",
    "deepDive",
    "activeRecall",
    "revision",
    "practice",
    "questions",
    "quickCards",
}
MICROTOPIC_BUCKETS = {"microtopics", "deepDive", "activeRecall", "revision", "practice"}
VERIFICATION_STATUSES = {"AI REVIEWED", "EXPERT VERIFIED", "NEEDS_REVISION"}


def validate_verification_state(state, canonical_ids, question_ids, quick_card_ids):
    assert isinstance(state, dict), "verification-state.json: root must be a JSON object"
    assert state.get("schema_version") == 3, (
        f"verification-state.json: expected schema_version 3, got {state.get('schema_version')!r}"
    )
    items = state.get("items")
    assert isinstance(items, dict), "verification-state.json: items must be a JSON object"
    unknown_buckets = sorted(set(items) - VERIFICATION_BUCKETS)
    assert not unknown_buckets, (
        f"verification-state.json: unknown buckets: {', '.join(unknown_buckets)}"
    )
    total_entries = 0
    for bucket, entries in items.items():
        assert isinstance(entries, dict), f"verification-state.json: bucket {bucket} must be an object"
        valid_ids = (
            canonical_ids if bucket in MICROTOPIC_BUCKETS
            else question_ids if bucket == "questions"
            else quick_card_ids
        )
        for item_id, status in entries.items():
            sid = str(item_id)
            assert status in VERIFICATION_STATUSES, (
                f"verification-state.json: invalid status {status!r} for {bucket}:{sid}"
            )
            assert sid in valid_ids, (
                f"verification-state.json: orphaned ID {sid!r} in bucket {bucket}"
            )
            total_entries += 1
    return total_entries
