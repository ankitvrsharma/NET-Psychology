#!/usr/bin/env python3
"""Unified multi-pool content quality audit entrypoint.

Delegates to scripts/validate_content.py so there is a single source of truth
for placeholder, boilerplate, scaffold-label, raw source-ID, and schema checks
across all four canonical syllabus pools.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import validate_content


def main(argv=None) -> int:
    return validate_content.main(argv)


if __name__ == "__main__":
    raise SystemExit(main())
