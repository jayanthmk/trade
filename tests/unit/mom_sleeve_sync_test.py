"""Sleeve auto-recording from fills (run: python tests/unit/mom_sleeve_sync_test.py)."""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_sleeve_sync as S  # noqa: E402


def main():
    with tempfile.TemporaryDirectory() as t:
        t = Path(t); d = t / "nd-live" / "data"; d.mkdir(parents=True)
        S.ROOT = t
        (d / "mom_rank.json").write_text(json.dumps({"table": [{"symbol": x} for x in ("AAA", "BBB", "CCC")], "held": [], "sleeve_positions": {}}))
        (d / "cc_config.json").write_text(json.dumps({"universe": {"CCC": {}}}))
        (d / "holdings_snapshot.json").write_text(json.dumps({"holdings": [{"symbol": "AAA", "qty": 15}, {"symbol": "BBB", "qty": 12}]}))
        fills = [{"symbol": "AAA", "date": "2026-12-31", "action": "BUY", "qty": 10, "price": 100, "order_id": "1"},
                 {"symbol": "AAA", "date": "2027-01-01", "action": "BUY", "qty": 5, "price": 112, "order_id": "2"},
                 {"symbol": "BBB", "date": "2027-01-01", "action": "BUY", "qty": 12, "price": 50, "order_id": "3"},
                 {"symbol": "ZZZ", "date": "2027-01-01", "action": "BUY", "qty": 1, "price": 9, "order_id": "4"},     # not in the universe
                 {"symbol": "CCC", "date": "2027-01-01", "action": "BUY", "qty": 1, "price": 9, "order_id": "5"},     # investment share
                 {"symbol": "AAA", "date": "2026-12-24", "action": "BUY", "qty": 7, "price": 90, "order_id": "6"}]    # before the cut-off
        log, amb, sl = S.sync("nd", fills)
        assert not amb and len(log) == 3, log
        assert sl["AAA"]["qty"] == 15 and abs(sl["AAA"]["avg_cost"] - 104.0) < 1e-6 and sl["AAA"]["date"] == "2026-12-31", sl
        assert sl["BBB"] == {"qty": 12, "avg_cost": 50.0, "date": "2027-01-01"} and set(sl) == {"AAA", "BBB"}, sl
        pf = json.loads((d / "mom_portfolio.json").read_text())
        assert pf["holdings"] == ["AAA", "BBB"] and json.loads((d / "mom_rank.json").read_text())["sleeve_positions"]["AAA"]["qty"] == 15
        log, amb, sl = S.sync("nd", fills)                                                                              # same day again: nothing doubles
        assert not log and sl["AAA"]["qty"] == 15, log
        # a pure-sleeve sale (broker holding equals the sleeve before the sale) reduces and clears
        sell = [{"symbol": "BBB", "date": "2027-01-29", "action": "SELL", "qty": 12, "price": 60, "order_id": "7"}]
        log, amb, sl = S.sync("nd", sell)
        assert not amb and "BBB" not in sl, (log, amb)
        # a stock also held outside the sleeve is ambiguous and changes nothing
        sell = [{"symbol": "AAA", "date": "2027-01-29", "action": "SELL", "qty": 5, "price": 120, "order_id": "8"}]
        (d / "holdings_snapshot.json").write_text(json.dumps({"holdings": [{"symbol": "AAA", "qty": 40}]}))
        log, amb, sl = S.sync("nd", sell)
        assert amb and not log and sl["AAA"]["qty"] == 15, (log, amb)
        # MC mirror: sleeve = holdings of the ranked universe, repeat-safe, a gone stock leaves
        m = t / "mc-live" / "data"; m.mkdir(parents=True)
        (m / "mom_rank.json").write_text(json.dumps({"table": [{"symbol": "AAA"}, {"symbol": "BBB"}]}))
        (m / "holdings_snapshot.json").write_text(json.dumps({"holdings": [{"symbol": "AAA", "qty": 7, "avg_cost": 20.5}, {"symbol": "XXX", "qty": 3, "avg_cost": 1}]}))
        log, _, sl = S.mirror("mc")
        assert set(sl) == {"AAA"} and sl["AAA"]["qty"] == 7 and sl["AAA"]["avg_cost"] == 20.5 and len(log) == 1, (log, sl)
        d0 = sl["AAA"]["date"]
        log, _, sl = S.mirror("mc"); assert not log and sl["AAA"]["date"] == d0
        (m / "holdings_snapshot.json").write_text(json.dumps({"holdings": [{"symbol": "AAA", "qty": 9, "avg_cost": 22.0}]}))
        log, _, sl = S.mirror("mc"); assert sl["AAA"]["qty"] == 9 and sl["AAA"]["date"] == d0, sl
        (m / "holdings_snapshot.json").write_text(json.dumps({"holdings": []}))
        log, _, sl = S.mirror("mc"); assert not sl and log, log
    print("mom_sleeve_sync: all checks passed")


if __name__ == "__main__":
    main()
