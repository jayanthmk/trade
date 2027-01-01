"""MOM live prices: source order, the 20% guard and the stale-bar guard (run: python tests/unit/test_mom_live_prices.py)."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_live_prices as L  # noqa: E402


def main():
    closes = {"AAA": 100.0, "BBB": 200.0, "CCC": 50.0, "DDD": 10.0, "EEE": 80.0}
    broker = {"AAA": 101.5, "BBB": 400.0}                     # BBB doubled: a bad print or a split
    yahoo = {"AAA": 999.0, "BBB": 201.0, "CCC": 51.0, "DDD": 10.4, "EEE": 79.0}
    dates = {"CCC": "2027-01-01", "DDD": "2026-12-29", "EEE": "2027-01-01"}   # DDD's bar is older than the ranking date
    p, s, f = L.merge_prices(["AAA", "BBB", "CCC", "DDD", "EEE", "ZZZ"], broker, yahoo, closes, "2026-12-31", dates)
    assert p == {"AAA": 101.5, "BBB": 201.0, "CCC": 51.0, "EEE": 79.0}, p     # broker wins for AAA; BBB falls through to Yahoo; DDD and ZZZ stay on the close
    assert s == {"AAA": "broker", "BBB": "yahoo", "CCC": "yahoo", "EEE": "yahoo"}, s
    assert len(f) == 2 and "BBB" in f[0] and "DDD" in f[1], f
    p2, s2, f2 = L.merge_prices(["AAA"], {}, {"AAA": 150.0}, closes, "2026-12-31", {})       # Yahoo alone 50% off: rejected, named
    assert p2 == {} and len(f2) == 1, (p2, f2)
    p3, _, _ = L.merge_prices(["AAA"], {}, {}, closes, "2026-12-31")                          # nothing anywhere: no price, the close is used by the page
    assert p3 == {}
    print("mom_live_prices: all checks passed")


main()
