"""AZ bar check (az-live/scripts/bar_check.py): official-close comparison with split / dividend allowance, the store update and the heal step.
Offline: synthetic bars and a fake NSE file, no network."""
import json
import sys
import tempfile
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent.parent
for b in ("az", "nd"):
    sys.modules.pop("bar_check", None)
    sys.path.insert(0, str(ROOT / f"{b}-live" / "scripts"))
    import bar_check as bc   # noqa: E402
    sys.path.pop(0)

    # ---- explained(): what a difference may be
    assert bc.explained(100.0, 100.0, [], False)
    assert bc.explained(100.0, 100.04, [], False)                       # inside the tolerance
    assert not bc.explained(98.0, 100.0, [], False)                     # 2% with no event: a real difference
    assert bc.explained(144.0, 147.0, [(3.0, 146.0)], False)            # subtractive dividend (IOC: feed lower by the dividend)
    assert bc.explained(195.98, 201.38, [(5.0, 187.0)], False)          # back-adjusted ratio (GAIL: 1 - 5 / 187)
    assert not bc.explained(194.0, 201.38, [(5.0, 187.0)], False)       # too far from either reading
    assert bc.explained(2845.0, 56900.0, [], True)                      # split: raw / stored = 20
    assert not bc.explained(2845.0, 56900.0, [], False)                 # the same gap with no split in the window is a problem
    assert not bc.explained(100.0, 150.0, [], True)                     # ratio 1.5 is not a whole split

    # ---- check_history(): missing session, mismatch, clean
    idx = pd.bdate_range("2026-12-01", periods=10)
    days = [str(d.date()) for d in idx]
    df = pd.DataFrame({"Close": [100.0 + i for i in range(10)], "Dividends": 0.0, "Stock Splits": 0.0}, index=idx)
    nse = {d: 100.0 + i for i, d in enumerate(days)}
    assert bc.check_history(df, nse, days) == []
    nse_bad = dict(nse); nse_bad[days[4]] += 3.0
    p = bc.check_history(df, nse_bad, days)
    assert len(p) == 1 and days[4] in p[0], p
    p = bc.check_history(df.drop(idx[6]), nse, days)
    assert len(p) == 1 and "missing" in p[0] and days[6] in p[0], p
    # a dividend on the last bar explains a subtractive offset on the two bars before it
    df2 = df.copy()
    df2.iloc[-1, df2.columns.get_loc("Dividends")] = 3.0
    nse2 = dict(nse)
    for d in days[-3:-1]:
        nse2[d] += 3.0
    assert bc.check_history(df2, nse2, days) == []

    # ---- the store, the fake NSE file and heal, in a temp folder
    HEAD = "SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, TTL_TRD_QNTY"


    class R:
        def __init__(self, code, text=""):
            self.status_code, self.text, self.content = code, text, text.encode()


    def nse_file(rows):
        return "\n".join([HEAD] + [f"{s}, EQ, 31-Dec-2026, 1, {o}, {h}, {l}, {c}, {c}, {c}, {v}" for s, o, h, l, c, v in rows])


    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        (tmp / "cache").mkdir()
        bc.DATA, bc.STORE = tmp, tmp / "nse_closes.json"
        (tmp / "fno_universe.json").write_text(json.dumps({"symbols": ["AAA", "BBB"]}))
        (tmp / "cc_config.json").write_text(json.dumps({"universe": {"AAA": {}, "BBB": {}}}))
        (tmp / "holdings_snapshot.json").write_text(json.dumps({"holdings": []}))
        bc.ROOT = tmp / "az-live"
        bc.holidays = lambda: set()
        calls = []

        def fetch(d):
            calls.append(d.isoformat())
            if d == date(2027, 1, 1):
                return R(404, "<html>not found</html>")
            return R(200, nse_file([("AAA", 10, 11, 9, 10.5, 1000), ("BBB", 20, 22, 19, 21.0, 2000)]))

        store, newest = bc.update_store(fetch=fetch, today=date(2027, 1, 1))
        assert store["as_of"] == "2026-12-31" and newest[0] == "2026-12-31", (store["as_of"], newest and newest[0])
        assert store["days"]["2026-12-31"] == {"AAA": 10.5, "BBB": 21.0}
        assert "2027-01-01" not in store["days"]                       # 404: skipped quietly
        bc.STORE.write_text(json.dumps(store))
        calls.clear()
        bc.update_store(fetch=fetch, today=date(2027, 1, 1))
        assert calls == ["2027-01-01"], calls                           # only the session still missing is asked for again

        # heal: AAA's Supertrend row says 10.0 against the official 10.5: the official bar goes into the overlay; BBB agrees and is left alone
        (tmp / "cache" / "supertrend_full.json").write_text(json.dumps({"latest_market_date": "2026-12-31", "entries": [
            {"symbol": "AAA.NS", "close": 10.0, "date": "2026-12-31"}, {"symbol": "BBB.NS", "close": 21.0, "date": "2026-12-31"}]}))
        (tmp / (b + "_bars_overlay.json")).write_text(json.dumps({"bars": {"HAL": [{"date": "2026-12-31", "open": 1, "high": 2, "low": 1, "close": 2, "volume": 1}]}}))
        n = bc.heal(store, newest)
        ov = json.loads((tmp / (b + "_bars_overlay.json")).read_text())["bars"]
        assert n == 1 and list(ov) == ["HAL", "AAA"], list(ov)         # the broker's HAL bar is kept, AAA added
        assert ov["AAA"][0] == {"date": "2026-12-31", "open": 10.0, "high": 11.0, "low": 9.0, "close": 10.5, "volume": 1000}

    

        # split_candidates: a feed history at 1/3 of NSE's close with no split on record is listed; the same gap with a recorded split is not
        import pandas as pd
        raw = tmp / "raw"; raw.mkdir()
        ix = pd.bdate_range("2026-12-14", periods=4)
        days4 = [str(d.date()) for d in ix]
        for sym, spl in (("SPL", 0.0), ("REC", 3.0)):
            pd.DataFrame({"Close": [100.0] * 4, "Dividends": 0.0, "Stock Splits": [0.0, 0.0, 0.0, spl]}, index=ix).to_parquet(raw / f"{sym}_NS.parquet")
        st = {"days": {d: {"SPL": 300.0, "REC": 300.0} for d in days4}, "symbols": ["SPL", "REC"]}
        out = bc.split_candidates(st, str(raw))
        assert [x["symbol"] for x in out] == ["SPL"] and out[0]["ratio"] == 3 and out[0]["sessions"] == 4, out

        # series: BE and BZ rows count, EQ wins when a symbol has both, SM (SME) does not
        txt = "\n".join([HEAD,
                         "AAA, BE, 31-Dec-2026, 1, 10, 11, 9, 10.5, 10.5, 10.5, 1000",
                         "BBB, BE, 31-Dec-2026, 1, 20, 22, 19, 99.0, 99.0, 99.0, 2000",
                         "BBB, EQ, 31-Dec-2026, 1, 20, 22, 19, 21.0, 21.0, 21.0, 2000",
                         "CCC, BZ, 31-Dec-2026, 1, 5, 6, 4, 5.5, 5.5, 5.5, 300",
                         "DDD, SM, 31-Dec-2026, 1, 5, 6, 4, 5.5, 5.5, 5.5, 300"])
        got = bc.parse_day(txt, {"AAA", "BBB", "CCC", "DDD"})
        assert {k: v["c"] for k, v in got.items()} == {"AAA": 10.5, "BBB": 21.0, "CCC": 5.5}, got

print("bar check tests pass")
