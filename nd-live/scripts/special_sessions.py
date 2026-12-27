"""Thin wrapper: the code lives in core/special_sessions.py (shared by every broker workspace); this file keeps the existing imports and command paths working.
Nothing broker-specific is imported across brokers: this broker passes its own folder in."""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2]))   # repo root, so `core` imports
import core.special_sessions as _m

sys.modules[__name__] = _m   # the shared module itself, so private names (tests use some) stay reachable
