"""Thin wrapper: the code lives in core/exit_notes.py (shared by every broker workspace); this file keeps the existing imports and command paths working.
Nothing broker-specific is imported across brokers: this broker passes its own folder in."""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2]))   # repo root, so `core` imports
sys.path.insert(0, str(Path(__file__).resolve().parent))
import core.exit_notes as _m
import strategy_layers as SL  # noqa: E402  (this broker's own copy: fundamentals() cache + fq() units)

_m.setup(Path(__file__).resolve().parent.parent, SL)
main = _m.main

if __name__ == "__main__":
    main()
