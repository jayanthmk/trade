"""IC pure rules: ETF tiers, wheel fraction of a lot, EMA state. Offline."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ic-live" / "scripts"))
from ic_calc import ema, etf_buy_rs, state, wheel_plan, wheel_tenths  # noqa: E402

T = [{"max_below_pct": 3.0, "amount_rs": 5000}, {"max_below_pct": 5.0, "amount_rs": 10000}, {"max_below_pct": 10.0, "amount_rs": 15000}, {"max_below_pct": None, "amount_rs": 20000}]
B = [{"from_pct": 5, "tenths": 1}, {"from_pct": 10, "tenths": 2}, {"from_pct": 15, "tenths": 3}, {"from_pct": 20, "tenths": 4}]
assert etf_buy_rs(-1, T) is None and etf_buy_rs(0, T) is None
assert etf_buy_rs(3.0, T) == 5000 and etf_buy_rs(3.04, T) == 10000 and etf_buy_rs(5.0, T) == 10000 and etf_buy_rs(10.0, T) == 15000 and etf_buy_rs(10.01, T) == 20000
assert [wheel_tenths(x, B) for x in (None, 0, 4.99, 5, 9.99, 10, 14.9, 15, 19.99, 20, 35)] == [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4]
assert wheel_plan(100, None, 50, 12, B)["status"] == "no_lot"
assert wheel_plan(1000, 1000, 50, 12, B)["status"] == "full" and wheel_plan(1500, 1000, 50, 12, B)["status"] == "full"
assert wheel_plan(100, 1000, 50, 3, B)["status"] == "wait"
p = wheel_plan(100, 1000, 50, 12, B)
assert (p["status"], p["tenths"], p["shares"], p["rs"], p["to_lot"]) == ("buy", 2, 200, 10000, 900)
assert wheel_plan(900, 1000, 50, 25, B)["shares"] == 100            # capped at the shares still missing to one lot
assert wheel_plan(0, 5, 10, 5, B)["shares"] == 1                    # 1/10 of 5 rounds down to 0, minimum 1
v = [10.0] * 50 + [9.0]
e = ema(v, 50)
assert e[48] is None and abs(e[49] - 10.0) < 1e-9
em, depth, below, days = state(v, e)
assert below and days == 1 and 8 < depth < 10
assert state([1.0] * 10, ema([1.0] * 10, 50)) == (None, None, False, 0)
print("ic calc ok")
