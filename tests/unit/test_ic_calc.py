"""IC pure rules: ETF tiers, wheel fraction of a lot, EMA state. Offline."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ic-live" / "scripts"))
from ic_calc import ema, etf_buy_rs, state, wheel_plan, wheel_parts  # noqa: E402

T = [{"max_below_pct": 3.0, "amount_rs": 5000}, {"max_below_pct": 5.0, "amount_rs": 10000}, {"max_below_pct": 10.0, "amount_rs": 15000}, {"max_below_pct": None, "amount_rs": 20000}]
B = [{"from_pct": 5, "parts": 1}]
assert etf_buy_rs(-1, T) is None and etf_buy_rs(0, T) is None
assert etf_buy_rs(3.0, T) == 5000 and etf_buy_rs(3.04, T) == 10000 and etf_buy_rs(5.0, T) == 10000 and etf_buy_rs(10.0, T) == 15000 and etf_buy_rs(10.01, T) == 20000
assert [wheel_parts(x, B) for x in (None, 0, 4.99, 5, 5.01, 7.5, 10, 20, 35)] == [0, 0, 0, 0, 1, 1, 1, 1, 1]   # strictly more than 5%: exactly 5.0 buys nothing
assert wheel_plan(100, None, 50, 12, B)["status"] == "no_lot"
assert wheel_plan(1000, 1000, 50, 12, B)["status"] == "full" and wheel_plan(1500, 1000, 50, 12, B)["status"] == "full"
assert wheel_plan(100, 1000, 50, 3, B)["status"] == "wait"
p = wheel_plan(100, 1000, 50, 12, B)
assert (p["status"], p["parts"], p["shares"], p["rs"], p["to_lot"]) == ("buy", 1, 100, 5000, 900)
assert wheel_plan(900, 1000, 50, 25, B)["shares"] == 100            # capped at the shares still missing to one lot
assert wheel_plan(0, 5, 10, 5.5, B)["shares"] == 1                  # 1/10 of 5 rounds down to 0, minimum 1
v = [10.0] * 50 + [9.0]
e = ema(v, 50)
assert e[48] is None and abs(e[49] - 10.0) < 1e-9
em, depth, below, days = state(v, e)
assert below and days == 1 and 8 < depth < 10
assert state([1.0] * 10, ema([1.0] * 10, 50)) == (None, None, False, 0)
# exit and weekly add (user 2026-12-31)
p = wheel_plan(100, 1000, 120, 2.0, B, 10, 100, 5000)            # below the EMA, price above cost: exit the shares
assert p["status"] == "exit" and p["shares"] == 100 and p["pl_abs"] == 2000 and p["pl_pct"] == 20.0
p = wheel_plan(100, 1000, 90, 2.0, B, 10, 100, 5000)             # below, in loss, not more than 5% below: wait
assert p["status"] == "wait" and p["pl_abs"] == -1000
p = wheel_plan(100, 1000, 90, 8.0, B, 10, 100, 5000)             # more than 5% below, in loss: the 1/10 lot buy still applies
assert (p["status"], p["shares"]) == ("buy", 100)
p = wheel_plan(100, 1000, 120, None, B, 10, 100, 5000)           # at or above the EMA: about Rs 5,000 rounded UP (5000/120 = 41.7 -> 42)
assert (p["status"], p["shares"], p["rs"]) == ("add", 42, 5040)
assert wheel_plan(100, 1000, 9000, None, B, 10, 100, 5000)["shares"] == 1       # a share dearer than Rs 5,000: still one share
assert wheel_plan(990, 1000, 100, None, B, 10, 100, 5000)["shares"] == 10       # capped at the shares missing to one lot
assert wheel_plan(1000, 1000, 100, None, B, 10, 100, 5000)["status"] == "full"  # full lot: no add (covered-call stage)
assert wheel_plan(1000, 1000, 120, 2.0, B, 10, 100, 5000)["status"] == "exit"   # full lot below the EMA in profit: exit comes first
assert wheel_plan(0, 1000, 120, None, B, 10, None, 5000)["pl_abs"] is None      # no shares or no average cost: no P/L
assert wheel_plan(100, 1000, 120, 2.0, B, 10, 100, 5000, False, False)["status"] == "wait"   # IC (dividend strategy): in profit below the EMA is no Exit
assert wheel_plan(100, 1000, 120, None, B, 10, 100, 5000, False, False)["status"] == "wait"  # IC: above the EMA is no weekly add
assert wheel_plan(100, 1000, 90, 8.0, B, 10, 100, 5000, False, False)["status"] == "buy"    # IC: the 1/10 lot buy more than 5% below stays
q = wheel_plan(100, 1000, 90, 8.0, B, 10, 100, 5000, False, False, 5000)
assert q["status"] == "buy" and q["shares"] == 56 and q["buy_rs"] == 5000   # IC: Rs 5,000 rounded up (5000/90 = 55.6 -> 56) instead of 1/10 of a lot (100)
assert wheel_plan(100, 1000, 90, 8.0, B, 10, 100, 5000, False, False, 5000)["status"] == "buy"
assert wheel_plan(990, 1000, 90, 8.0, B, 10, 100, 5000, False, False, 5000)["shares"] == 10   # capped at the shares missing to one lot
assert wheel_plan(100, 1000, 96, 4.0, B, 10, 100, 5000, False, False, 5000)["status"] == "wait"   # not more than 5% below
print("ic calc ok")
