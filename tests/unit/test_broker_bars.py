"""Broker bar final for the signal day (az-live/scripts/apply_broker_bars.py, nd-live twin): a feed bar that dips below the Supertrend line makes the row red;
the broker's higher official close keeps it green. Offline: synthetic bars, no network."""
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent.parent
for b in ("az", "nd"):
    for m in ("apply_broker_bars", "crosscheck_signals", "special_sessions"):
        sys.modules.pop(m, None)
    sys.path.insert(0, str(ROOT / f"{b}-live" / "scripts"))
    import apply_broker_bars as abb   # noqa: E402
    import crosscheck_signals as cs   # noqa: E402
    sys.path.pop(0)

    n = 120
    idx = pd.bdate_range("2026-06-01", periods=n)
    base = [100 + i * 0.5 for i in range(n)]                      # a steady uptrend: Supertrend green
    d = pd.DataFrame({"Open": base, "High": [x + 1 for x in base], "Low": [x - 1 for x in base], "Close": base, "Volume": [1000] * n}, index=idx)
    last = idx[-1].date().isoformat()
    # the feed's last bar: a last-traded price far below the trend; the official close (broker) stays with the trend
    bad = d.copy()
    bad.iloc[-1, bad.columns.get_loc("Close")] = base[-1] - 25
    bad.iloc[-1, bad.columns.get_loc("Low")] = base[-1] - 26
    official = {"date": last, "open": base[-1], "high": base[-1] + 1, "low": base[-1] - 1, "close": base[-1], "volume": 1000}
    special = []
    fed = cs.flip_state(cs.supertrend(bad["High"].tolist(), bad["Low"].tolist(), bad["Close"].tolist()), bad.index, set())
    fixed = abb.state_with_bar(bad, official, "TEST", special)
    assert fed["colour"] == "red", (b, "the pre-settlement bar should read red", fed)
    assert fixed["colour"] == "green", (b, "the broker bar should read green", fixed)
    # the same date is replaced, a later date is appended, earlier history is untouched
    w = abb.with_bar(bad, official)
    assert len(w) == n and w.iloc[-1]["Close"] == base[-1] and w.iloc[-2]["Close"] == bad.iloc[-2]["Close"], b
    later = dict(official, date=(idx[-1] + pd.Timedelta(days=1)).date().isoformat())
    assert len(abb.with_bar(bad, later)) == n + 1, b
    # same(): a row equal to the recompute is left alone
    row = {"color": "green", "recent_flip_date": None}
    assert abb.same(row, {"colour": "green", "flip_date": None, "flip_cal": None})
    assert not abb.same({"color": "red", "recent_flip_date": last}, {"colour": "green", "flip_date": None, "flip_cal": None})
print("broker bars ok (az and nd)")
