"""Thin wrapper: the code lives in core/option_journal.py (shared by every broker workspace); this file keeps the existing imports and command paths working.
Nothing broker-specific is imported across brokers: this broker passes its own folder in."""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2]))   # repo root, so `core` imports
import core.option_journal as _m
from core.option_journal import bucket  # noqa: F401  (re-exported)

_m.setup(Path(__file__).resolve().parent.parent)
main = _m.main

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
