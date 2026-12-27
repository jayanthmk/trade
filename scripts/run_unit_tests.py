"""Run every broker / tool unit test file (test_*.py) from the repo root; exit 1 if any fails. Backtester tests have their own runner
(backtester/tests/run_all.py)."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = sorted(p for p in ROOT.rglob("test_*.py")
               if not {".git", "backtester", "cache", "__pycache__"} & set(p.relative_to(ROOT).parts))
bad = 0
for p in FILES:
    r = subprocess.run([sys.executable, str(p)], cwd=ROOT, capture_output=True, text=True, timeout=600)
    if r.returncode:
        bad += 1
        print(f"FAIL {p.relative_to(ROOT)}\n{(r.stdout + r.stderr)[-400:]}")
print(f"unit tests: {len(FILES) - bad} of {len(FILES)} files pass")
sys.exit(1 if bad else 0)
