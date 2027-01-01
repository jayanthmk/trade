"""Sleeve auto-recording from fills (run: python tests/unit/test_mom_sleeve_sync.py)."""
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
os.environ["MOM_NO_BENCH"] = "1"        # the live snapshot would fetch the Nifty 500: no network in unit tests
sys.path.insert(0, str(ROOT / "scripts"))
import mom_sleeve_sync as S  # noqa: E402


def main():
    with tempfile.TemporaryDirectory() as t:
        t = Path(t); d = t / "nd-live" / "data"; d.mkdir(parents=True)
        S.ROOT = t; S.MR.ROOT = t
        (d / "mom_rank.json").write_text(json.dumps({"as_of": "2026-12-30", "table": [{"symbol": x, "rank": i + 1, "score": 60.0 - i} for i, x in enumerate(("AAA", "BBB", "CCC"))], "held": [], "sleeve_positions": {}}))
        (d / "mom_ledger.json").write_text(json.dumps({"plans": [{"as_of": "2026-12-30", "buy": ["AAA"], "sell": [], "ranks": {"AAA": {"rank": 3, "score": 61.5}}}]}))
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
        assert sl["AAA"]["entry_rank"] == 3 and sl["AAA"]["entry_score"] == 61.5 and sl["AAA"]["entry_rank_date"] == "2026-12-30", sl      # from the saved plan, kept on the add
        assert sl["BBB"] == {"qty": 12, "avg_cost": 50.0, "date": "2027-01-01", "entry_rank": 2, "entry_score": 59.0, "entry_rank_date": "2026-12-30"} and set(sl) == {"AAA", "BBB"}, sl   # no plan: the ranking file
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
        # MC follows its weekly ROC ranking once mom_rank_roc.json exists (user 2026-12-29): a stock only in that universe is recorded, and the ROC file is the one kept in step
        (m / "mom_rank_roc.json").write_text(json.dumps({"table": [{"symbol": "CCC", "close": 10.0}], "held": [], "sleeve_positions": {}}))
        (m / "holdings_snapshot.json").write_text(json.dumps({"holdings": [{"symbol": "CCC", "qty": 4, "avg_cost": 9.0}, {"symbol": "AAA", "qty": 2, "avg_cost": 5.0}]}))
        log, _, sl = S.mirror("mc")
        assert set(sl) == {"CCC"} and sl["CCC"]["qty"] == 4, (log, sl)
        assert json.loads((m / "mom_rank_roc.json").read_text())["sleeve_positions"]["CCC"]["qty"] == 4
        assert "CCC" not in json.loads((m / "mom_rank.json").read_text()).get("sleeve_positions", {})

        # ---- ledger: deposits, closed trades with realised profit, value log with a deposit-proof index, compounding equity, tradebook upload ----
        import mom_rank as MR
        l = t / "az-live" / "data"; l.mkdir(parents=True)
        S.ROOT = t; MR.ROOT = t
        (l / "mom_rank.json").write_text(json.dumps({"as_of": "2027-01-04", "table": [{"symbol": "AAA", "close": 120.0}, {"symbol": "BBB", "close": 60.0}], "held": [], "sleeve_positions": {}}))
        (l / "holdings_snapshot.json").write_text(json.dumps({"holdings": [{"symbol": "AAA", "qty": 100}, {"symbol": "BBB", "qty": 50}]}))
        F = [{"symbol": "AAA", "date": "2027-01-01", "action": "BUY", "qty": 100, "price": 100, "order_id": "a1"},
             {"symbol": "BBB", "date": "2027-01-01", "action": "BUY", "qty": 50, "price": 50, "order_id": "a2"}]
        S.sync("az", F)
        L = MR.ledger_load("az")
        assert L["deposits"][0]["amount"] == MR.SLEEVE_CAPITAL["az"] and L["deposits"][0]["date"] == "2027-01-01" and len(L["fills"]) == 2, L
        r = S.snapshot_nav("az", "2027-01-01")
        assert r["index"] == 100.0 and r["value"] == MR.SLEEVE_CAPITAL["az"] + 2500, r
        assert abs(MR.sleeve_equity("az", {"AAA": 120.0, "BBB": 60.0}) - (MR.SLEEVE_CAPITAL["az"] + 100 * 20 + 50 * 10)) < 1e-6            # compounding: deposits + open profit
        MR.add_deposit("az", 500000, "2027-01-04", "fresh money")
        r = S.snapshot_nav("az", "2027-01-04")                                                                                           # prices: ranking closes (+2,500 open profit)
        assert r["deposits"] == MR.SLEEVE_CAPITAL["az"] + 500000 and r["profit"] == 2500, r
        assert abs(r["index"] - 100.0) < 0.01 and r["value"] == MR.SLEEVE_CAPITAL["az"] + 500000 + 2500, r                                  # the deposit is a flow, not a return
        # equity curve (user 2026-12-31): one row per date, the last run of the day replaces the earlier one, each row carries its run time
        nav_n = len(MR.ledger_load("az")["nav"]); S.snapshot_nav("az", "2027-01-04"); S.snapshot_nav("az", "2027-01-04")
        nv = MR.ledger_load("az")["nav"]
        assert len(nv) == nav_n and len([x for x in nv if x["date"] == "2027-01-04"]) == 1 and all(x.get("ts") for x in nv), nv
        assert [x["date"] for x in nv] == sorted(x["date"] for x in nv)
        # a pure-sleeve sale books the realised profit
        (l / "holdings_snapshot.json").write_text(json.dumps({"holdings": [{"symbol": "BBB", "qty": 50}]}))
        S.sync("az", [{"symbol": "AAA", "date": "2027-01-29", "action": "SELL", "qty": 100, "price": 130, "order_id": "a3"}])
        L = MR.ledger_load("az")
        c = L["closed"][0]
        assert c["symbol"] == "AAA" and c["pnl"] == 3000 and c["pnl_pct"] == 30.0 and c["days"] == 28, c
        assert MR.ledger_totals(L)[1] == 3000
        # a tradebook CSV: one order in two partial trades merges, and a trade already booked from the connector is skipped
        csvf = t / "tb.csv"
        csvf.write_text("symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id\n"
                        "BBB,X,2027-02-26,NSE,EQ,EQ,sell,false,20,70,1,o9\nBBB,X,2027-02-26,NSE,EQ,EQ,sell,false,30,80,2,o9\n"
                        "AAA,X,2027-01-29,NSE,EQ,EQ,sell,false,100,130,3,a3\nZZZ,X,2027-02-26,NSE,EQ,EQ,buy,false,5,9,4,o10\n")
        fl, bad = S.read_tradebook(csvf)
        assert [f for f in fl if f["symbol"] == "BBB"][0]["qty"] == 50 and abs([f for f in fl if f["symbol"] == "BBB"][0]["price"] - 76.0) < 1e-6, fl
        log, amb, sl = S.sync("az", fl, is_loose=True)
        assert len(log) == 1 and "BBB" in log[0] and not sl, (log, sl)                                                                   # AAA a3 already booked; ZZZ outside the universe
        assert len(MR.ledger_load("az")["closed"]) == 2
        # a deposit dated after a row that already counted it is no new flow (MC-MOM: deposit dated 2027-01-01, first row 2026-12-31)
        r0 = S.snapshot_nav("az", "2026-12-30"); r1 = S.snapshot_nav("az", "2027-01-01")
        assert r0["deposits"] == r1["deposits"] and r1["index"] == round(100 * r1["value"] / r0["value"], 2) == 100.0, (r0, r1)
        # live prices carry the session they belong to: a pre-open run (yesterday's close) must not make a row dated today, and an older file is ignored
        (l / "mom_live_prices.json").write_text(json.dumps({"fetched_at": "2027-01-06T08:00:00+05:30", "price_date": "2027-01-05", "prices": {"AAA": 130.0, "BBB": 60.0}}))
        r = S.snapshot_nav("az")
        assert r["date"] == "2027-01-05", r
        (l / "mom_live_prices.json").write_text(json.dumps({"fetched_at": "2027-01-06T08:00:00+05:30", "price_date": "2027-01-02", "prices": {"AAA": 999.0}}))
        n_before = len(MR.ledger_load("az")["nav"]); S.snapshot_nav("az")
        assert len(MR.ledger_load("az")["nav"]) == n_before and MR.ledger_load("az")["nav"][-1]["date"] == "2027-01-05", "an older price file must not add a row"
    print("mom_sleeve_sync: all checks passed")


if __name__ == "__main__":
    main()
