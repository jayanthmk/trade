"""The momentum RSI is the standard Wilder RSI (run: python tests/unit/test_rsi_standard.py).
Checks it against (1) an independent textbook loop, (2) TA-Lib when installed, (3) the young-stock case the old seed got wrong."""
import os, sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import mom_rank as M  # noqa: E402


def textbook(c, n):
    """First average = simple mean of the first n changes, then (previous * (n - 1) + today) / n. Written without pandas."""
    c = [float(x) for x in c]; out = [float("nan")] * len(c)
    g = [max(c[i] - c[i - 1], 0) for i in range(1, len(c))]; l = [max(c[i - 1] - c[i], 0) for i in range(1, len(c))]
    if len(g) < n:
        return out
    ag, al = sum(g[:n]) / n, sum(l[:n]) / n
    out[n] = 100.0 if al == 0 else 100 - 100 / (1 + ag / al)
    for i in range(n, len(g)):
        ag = (ag * (n - 1) + g[i]) / n; al = (al * (n - 1) + l[i]) / n
        out[i + 1] = 100.0 if al == 0 else 100 - 100 / (1 + ag / al)
    return out


def old_seed(c, n):
    """The retired formula (first change as the seed), kept here only to show the young-stock case it got wrong."""
    d = c.diff()
    up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean(); dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
    return 100 - 100 / (1 + up / dn.replace(0, np.nan))


def main():
    rng = np.random.default_rng(7)
    # 1. matches the textbook loop on random walks of several lengths, all three periods
    for length in (300, 560, 900, 2500):
        c = pd.Series(100 * np.exp(np.cumsum(rng.normal(0, 0.02, length))), index=pd.date_range("2010-01-01", periods=length, freq="B"))
        for n in M.PERIODS:
            a, b = M.rsi_wilder(c, n).values, np.array(textbook(c.values, n))
            assert np.allclose(a, b, equal_nan=True, atol=1e-9), (length, n, np.nanmax(np.abs(a - b)))
    # 2. the published 14-period worked example (values rounded to 2 decimals in the source, so 0.1 tolerance)
    px = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.00, 46.03, 46.41, 46.22, 45.64,
          46.21, 46.25, 45.71, 46.45, 45.78, 45.35, 44.03, 44.18, 44.22, 44.57, 43.42, 42.66, 43.13]
    ref = [70.46, 66.25, 66.48, 69.35, 66.29, 57.91, 62.88, 63.21, 56.01, 62.34, 54.67, 50.39, 39.98, 41.46, 41.87, 45.46, 37.30, 33.08, 37.77]
    got = M.rsi_wilder(pd.Series(px), 14).iloc[14:].values
    assert np.allclose(got, ref, atol=0.1), np.abs(got - np.array(ref)).max()
    assert np.isnan(M.rsi_wilder(pd.Series(px), 14).iloc[:14]).all()                 # not defined before 14 changes exist
    # 3. TA-Lib, when it is installed (industry reference)
    try:
        import talib
        for length in (560, 2500):
            c = pd.Series(100 * np.exp(np.cumsum(rng.normal(0, 0.02, length))))
            for n in M.PERIODS:
                assert np.allclose(M.rsi_wilder(c, n).values, talib.RSI(c.values, n), equal_nan=True, atol=1e-9)
        talib_note = "TA-Lib matched"
    except ImportError:
        if os.environ.get("REQUIRE_TALIB"):        # CI installs TA-Lib and sets this: a missing reference is a failure, not a skip
            raise AssertionError("TA-Lib is required here (REQUIRE_TALIB is set) but is not installed")
        talib_note = "TA-Lib not installed, skipped"
    # 4. the young-stock case: a +20% listing-day pop, then 570 ordinary days that fall 70%. Old seed read strong; the standard says weak.
    steps = rng.normal(-0.0021, 0.02, 570)
    c = pd.Series(np.concatenate([[100.0, 120.0], 120 * np.exp(np.cumsum(steps))]))
    assert c.iloc[-1] < 50
    std, old = M.rsi_wilder(c, 252).iloc[-1], old_seed(c, 252).iloc[-1]
    assert std < 50 < old and old - std > 15, (std, old)
    # 5. edge cases: too short is NaN, a stock that only rises is 100, flat is undefined
    assert M.rsi_wilder(pd.Series(range(1, 11), dtype=float), 14).isna().all()
    assert M.rsi_wilder(pd.Series(range(1, 40), dtype=float), 14).iloc[-1] == 100.0
    assert np.isnan(M.rsi_wilder(pd.Series([5.0] * 40), 14).iloc[-1])
    print(f"rsi_standard: all checks passed ({talib_note})")


if __name__ == "__main__":
    main()
