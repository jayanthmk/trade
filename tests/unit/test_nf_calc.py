"""NF workspace: EMA, below / above test, open tranche count and cross events (nf-live/scripts/nf_calc.py)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "nf-live" / "scripts"))
from nf_calc import below, crosses, ema, open_count  # noqa: E402

# EMA: seeded with the plain average of the first n values, then recursive with alpha 2/(n+1)
e = ema([1, 2, 3, 4, 5, 6], 3)
assert e[:2] == [None, None] and e[2] == 2.0 and abs(e[3] - 3.0) < 1e-12 and abs(e[5] - 5.0) < 1e-12, e
assert ema([1, 2], 3) == [None, None]
# strictly below = below; equal counts as above; no EMA yet = not below
assert below(99, 100) and not below(100, 100) and not below(101, 100) and not below(50, None)
assert open_count(100, [101, 100, 99, None, 150]) == 2          # below 101 and 150 only
# crosses: close goes below then back above one EMA
d = ["d1", "d2", "d3", "d4", "d5"]
c = [10, 10, 8, 8, 12]
ev = crosses(d, c, {5: [9, 9, 9, 9, 9], 7: [None, 9, 9, 9, 9]})
got = [(x["date"], x["ema"], x["dir"]) for x in ev]
assert got == [("d3", 5, "down"), ("d3", 7, "down"), ("d5", 5, "up"), ("d5", 7, "up")], got
# a close exactly on the EMA is above: no cross down
assert crosses(["a", "b"], [10, 9], {3: [9, 9]}) == []
# the ladder: open tranches follow the number of EMAs the close is below
ema_at = [[9, 9, 9, 9, 9], [11, 11, 9, 9, 9], [11, 11, 11, 11, 11]]
assert [open_count(10, x) for x in ema_at] == [0, 2, 5]
print("nf calc: ok")
