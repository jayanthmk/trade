"""MF EMA and alert: python tests/unit/test_mf_calc.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "mf-live" / "scripts"))
from mf_calc import ema, state, parse_amfi, search, is_direct_growth, short_name  # noqa: E402

n = 3
v = [10, 11, 12, 13, 12, 10]
e = ema(v, n)
assert e[:2] == [None, None] and abs(e[2] - 11) < 1e-9, e            # seed = mean of the first 3
k = 0.5
e3 = 13 * k + 11 * (1 - k); e4 = 12 * k + e3 * (1 - k); e5 = 10 * k + e4 * (1 - k)
assert abs(e[3] - e3) < 1e-9 and abs(e[4] - e4) < 1e-9 and abs(e[5] - e5) < 1e-9, e
em, pct, below, days = state(v, e)
assert below and days == 1 and abs(pct - (10 / e5 - 1) * 100) < 1e-9, (em, pct, below, days)
# two days below
v2 = [10, 11, 12, 13, 9, 8]; em, pct, below, days = state(v2, ema(v2, n)); assert below and days == 2, (below, days)
# equal to the EMA is not below
v3 = [10, 10, 10, 10]; em, pct, below, days = state(v3, ema(v3, n)); assert not below and days == 0
# fewer NAV days than the EMA length: no EMA, no alert
v4 = [10, 11]; assert ema(v4, 50) == [None, None]; assert state(v4, ema(v4, 50)) == (None, None, False, 0)
AM = "\n".join(["Scheme Code;ISIN Div Payout/ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date", "Open Ended Schemes(Equity Scheme - Mid Cap Fund)", "Axis Mutual Fund",
    "100;INF1;-;Axis Multicap Fund;Direct Plan;Growth Option;22.40;29-Dec-2026", "101;INF2;-;Axis Multicap Fund;Regular Plan;Growth Option;20.00;29-Dec-2026",
    "102;INF3;-;Axis Multicap Fund;Direct Plan;IDCW Option;18.00;29-Dec-2026", "103;INF4;-;Kotak Multi Asset Allocation Fund;Direct Plan;Growth Option;16.08;29-Dec-2026",
    "104;INF5;-;Kotak Multi Asset Active FOF;Direct Plan;Growth;9.95;29-Dec-2026", "105;INF6;-;Bad Fund;Direct Plan;Growth;n.a.;29-Dec-2026"])
rows = parse_amfi(AM); assert [r["code"] for r in rows] == [100, 101, 102, 103, 104], rows
assert [r["code"] for r in search(rows, "axis multicap")] == [100]                      # Regular and IDCW are not offered
assert [r["code"] for r in search(rows, "kotak multiasset allocation")] == [103]       # 'multiasset' finds 'Multi Asset'
assert [r["code"] for r in search(rows, "kotak multi asset")] == [103, 104]
assert [r["code"] for r in search(rows, "axis", direct_growth=False)] == [100, 101, 102]
assert is_direct_growth("X | Direct Plan | Growth") and not is_direct_growth("X | Direct Plan | IDCW") and not is_direct_growth("X | Regular Plan | Growth")
assert short_name("Axis Multicap Fund | Direct Plan | Growth Option") == "Axis Multicap"
print("mf calc: ok")
