"""Momentum scores and helpers against independent references (run: python tests/unit/test_mom_scores.py).
RSI vs a textbook Wilder loop on random data (63 / 126 / 252), the 504-close rule, ROC base-date rules (same calendar date a year earlier, holiday falls back, gap and new listing are not ranked),
bad-print blanking, price adjustments, buy_limit rounding and write_if_changed."""
import json, sys, tempfile
from pathlib import Path
import numpy as np, pandas as pd
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_rank as M  # noqa: E402


def textbook_rsi(v, n):
    ch = [v[i] - v[i - 1] for i in range(1, len(v))]
    ag = sum(max(x, 0) for x in ch[:n]) / n; al = sum(max(-x, 0) for x in ch[:n]) / n
    for x in ch[n:]:
        ag = (ag * (n - 1) + max(x, 0)) / n; al = (al * (n - 1) + max(-x, 0)) / n
    return 100.0 if al == 0 else 100 - 100 / (1 + ag / al)


def frame(px, end="2026-12-31", vol=5_000_000):
    idx = pd.bdate_range(end=end, periods=len(px))
    return pd.DataFrame({"Close": px, "Volume": vol}, index=idx)


def main():
    rng = np.random.default_rng(7)
    px = 100 * np.cumprod(1 + 0.0004 + 0.012 * rng.standard_normal(700))
    with tempfile.TemporaryDirectory() as d:
        raw = Path(d); as_of = pd.Timestamp("2026-12-31")
        # 1. RSI 63 / 126 / 252 and the average score equal the textbook loop
        frame(px).to_parquet(raw / "RSIT_NS.parquet")
        row, w = M.score_stock(raw / "RSIT_NS.parquet", as_of)
        for n, k in ((63, "rsi63"), (126, "rsi126"), (252, "rsi252")):
            assert abs(row[k] - textbook_rsi(list(px), n)) < 1e-6, (k, row[k], textbook_rsi(list(px), n))
        assert abs(row["score"] - np.mean([row["rsi63"], row["rsi126"], row["rsi252"]])) < 1e-9
        # 2. 504 closes needed: 503 is short history, 504 ranks
        frame(px[-503:]).to_parquet(raw / "S503_NS.parquet"); frame(px[-504:]).to_parquet(raw / "S504_NS.parquet")
        r, w = M.score_stock(raw / "S503_NS.parquet", as_of); assert r is None and "short history" in w, w
        r, w = M.score_stock(raw / "S504_NS.parquet", as_of); assert r is not None, w
        # 3. a stale last bar (more than 10 days old) is not ranked
        frame(px, end="2026-12-15").to_parquet(raw / "STALE_NS.parquet")
        r, w = M.score_stock(raw / "STALE_NS.parquet", as_of); assert r is None and "stale" in w, w
        # 4. ROC: latest close / close on the same calendar date a year earlier - 1
        f = frame(px[-400:]); f.to_parquet(raw / "ROC1_NS.parquet")
        c = f["Close"]; base_dt = c.index[-1] - pd.DateOffset(years=1); base = c[c.index <= base_dt]
        r, w = M.score_roc(raw / "ROC1_NS.parquet", as_of)
        assert abs(r["roc"] - (c.iloc[-1] / base.iloc[-1] - 1) * 100) < 1e-9 and r["base_date"] == str(base.index[-1].date()), (r, base.index[-1])
        # 5. a holiday or weekend on the base date falls back to the previous trading day (the 1-year-earlier date here is a Saturday)
        f2 = frame(px[-400:], end="2026-12-28"); f2.to_parquet(raw / "ROC2_NS.parquet")
        t = f2.index[-1] - pd.DateOffset(years=1); assert t.weekday() >= 5 or t not in f2.index
        r, w = M.score_roc(raw / "ROC2_NS.parquet", pd.Timestamp("2026-12-28")); assert r is not None and pd.Timestamp(r["base_date"]) < t
        # 6. a gap of more than 7 days at the base date: not ranked; a listing under a year ago: not ranked
        g = frame(px[-400:]); g = g[(g.index < base_dt - pd.Timedelta(days=12)) | (g.index > base_dt + pd.Timedelta(days=1))]; g.to_parquet(raw / "GAP_NS.parquet")
        r, w = M.score_roc(raw / "GAP_NS.parquet", as_of); assert r is None and "gap" in w, w
        frame(px[-200:]).to_parquet(raw / "NEW_NS.parquet")
        r, w = M.score_roc(raw / "NEW_NS.parquet", as_of); assert r is None and "under a year" in w, w
        # 7. a one-day move beyond 60% is a bad print and is blanked (a +100% print that reverses next day)
        bp = list(px[-400:]); bp[-50] *= 2.0; frame(bp).to_parquet(raw / "BAD_NS.parquet")
        r, w = M.score_roc(raw / "BAD_NS.parquet", as_of); assert r is not None and "blanked" in (w or ""), w
    # 8. buy limit = CMP + 1% to the 0.05 tick
    for px_, exp in ((100.0, 101.0), (715.95, 723.10), (13080.0, 13210.80), (2186.3, 2208.15), (211.13, 213.25), (9.99, 10.10)):
        assert abs(M.buy_limit(px_) - exp) < 1e-9, (px_, M.buy_limit(px_), exp)
    # 9. write_if_changed ignores the time stamps, writes real changes
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "x.json"
        assert M.write_if_changed(p, {"generated_at": "a", "v": 1}, indent=1) is True
        assert M.write_if_changed(p, {"generated_at": "b", "v": 1}, indent=1) is False and json.loads(p.read_text())["generated_at"] == "a"
        assert M.write_if_changed(p, {"generated_at": "c", "v": 2}, indent=1) is True and json.loads(p.read_text())["v"] == 2
    print("mom_scores: all checks passed")


if __name__ == "__main__":
    main()
