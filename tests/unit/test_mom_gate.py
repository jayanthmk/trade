"""Nifty 500 200-EMA buy gate (user 2026-12-31; run: python tests/unit/test_mom_gate.py)."""
import json
import sys
import tempfile
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_rank as M  # noqa: E402


def main():
    with tempfile.TemporaryDirectory() as t:
        f = Path(t) / "n500_regime.json"; M.N500_FILE = f
        as_of = pd.Timestamp("2026-12-30")
        reg = {"state": "below", "as_of": "2026-12-30", "since": "2026-12-10", "close": 23000.0, "ema200": 23500.0, "vs_ema_pct": -2.1}
        f.write_text(json.dumps(reg))
        b, g = M.buy_gate(["A", "B"], as_of)                       # below: nothing bought, the list waits
        assert b == [] and g["blocked"] and g["would_buy"] == ["A", "B"] and g["since"] == "2026-12-10", (b, g)
        f.write_text(json.dumps({**reg, "state": "above"}))
        b, g = M.buy_gate(["A", "B"], as_of)                       # above: untouched
        assert b == ["A", "B"] and not g["blocked"] and g["would_buy"] == [], (b, g)
        f.write_text(json.dumps({**reg, "as_of": "2026-12-01"}))
        b, g = M.buy_gate(["A"], as_of)                            # over 5 days old: no block, state unknown
        assert b == ["A"] and not g["blocked"] and g["stale"] and g["state"] == "unknown", (b, g)
        f.unlink()
        b, g = M.buy_gate(["A"], as_of)                            # file missing: no block, says so
        assert b == ["A"] and not g["blocked"] and g["state"] == "unknown", (b, g)
    print("test_mom_gate: OK")


if __name__ == "__main__":
    main()
