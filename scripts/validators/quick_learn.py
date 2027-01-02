"""Quick Learn safety, href sanitization, and title alignment validators."""
import re
from urllib.parse import urlsplit

RELATIVE_HTML_HREF_RE = re.compile(r'^[a-z0-9-]+\.html(?:[?#][^\s"\'<>\\]*)?$', re.IGNORECASE)
UNSAFE_HREF_CHARS_RE = re.compile(r'[\x00-\x1f\x7f\s"\'<>\\]')
RAW_HTML_TAG_RE = re.compile(r'<\s*/?\s*[a-zA-Z!?]')


def is_safe_quick_learn_href(href):
    if not isinstance(href, str):
        return False
    trimmed = href.strip()
    if not trimmed or trimmed.startswith("//") or UNSAFE_HREF_CHARS_RE.search(trimmed):
        return False
    if trimmed.lower().startswith("https://"):
        parsed = urlsplit(trimmed)
        return parsed.scheme.lower() == "https" and bool(parsed.netloc)
    return bool(RELATIVE_HTML_HREF_RE.match(trimmed))


def has_raw_html_tag(value):
    return bool(RAW_HTML_TAG_RE.search(value))


def validate_quick_learn_entry(entry, label):
    assert isinstance(entry, dict), f"{label}: expected object"
    href = entry.get("href")
    if href is not None:
        assert is_safe_quick_learn_href(href), (
            f"{label}: invalid href {href!r}; must be an https:// URL or relative .html route"
        )
    visual = entry.get("visual")
    if visual is not None:
        assert isinstance(visual, str), f"{label}: visual must be a string or null"
        assert not has_raw_html_tag(visual), f"{label}: visual must not contain raw HTML tags"


def check_quick_cards_titles(quick, canonical):
    errors = []
    for cid, card in quick.items():
        if not isinstance(card, dict):
            continue
        mid = f"{card.get('unit')}-{card.get('topic')}-{card.get('micro')}"
        if mid not in canonical:
            continue
        actual_title = str(card.get("title", ""))
        expected_title = str(canonical[mid])
        if actual_title != expected_title:
            errors.append(
                f"quick_card_title_mismatch: card {cid!r} ({mid}) has title {actual_title!r}, expected {expected_title!r}"
            )
    return errors
