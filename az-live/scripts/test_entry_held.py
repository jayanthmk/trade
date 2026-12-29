"""Self-test of the AZ entry rule 'no holding in the stock' (az-live/scripts/compute_az_live_signals.py build()).
Added 2026-12-03 after BHEL, NHPC and SOLARINDS were listed as entry signals although they had filled at the open (AZ's holdings feed lags same-day buys):
a buy recorded in trades['entry_dates'] within the last 7 days must block the entry unless the position was closed since. Run: python az-live/scripts/test_entry_held.py"""
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compute_az_live_signals as m  # noqa: E402

fails = []


def check(name, ok):
    print(("PASS " if ok else "FAIL ") + name)
    if not ok:
        fails.append(name)


MD = "2026-12-02"
TODAY = date(2026, 12, 2)


def run(trades, holdings=None, moved_syms=None):
    uni = {"AAA", "BBB"}
    w52 = {s: {"close": 100.0, "high_52w": 110.0, "pct_from_high": -9.0} for s in uni}
    st = {s: {"color": "green", "recent_bullish_flip_trading_days_ago": 1, "current_streak_start_date": "2026-12-01"} for s in uni}
    base = {"cutoff_date": "2026-11-08", "closed": [], "open_dates": {}, "open": [], "open_positions": []}
    t = {"closed": [], "last_buy": {}, "entry_dates": {}, "pending_exits": {}}
    t.update(trades)
    out = m.build(holdings or [], uni, w52, st, {}, base, t, TODAY, MD, {}, [], None, {"symbols": moved_syms or [], "include_baseline_closed": False})
    return {e["symbol"] for e in out["entries"]}


check("no holdings and no record: both stocks are entry signals", run({}) == {"AAA", "BBB"})
check("a buy recorded today blocks the entry even with an empty holdings feed", run({"entry_dates": {"AAA": "2026-12-02"}}) == {"BBB"})
check("a buy recorded 3 days ago still blocks it", run({"entry_dates": {"AAA": "2026-11-29"}}) == {"BBB"})
check("a buy recorded 8 days ago no longer blocks (holdings feed has caught up by then)", run({"entry_dates": {"AAA": "2026-11-24"}}) == {"AAA", "BBB"})
check("a position closed after the entry does not block a fresh entry", run({"entry_dates": {"AAA": "2026-11-30"}, "closed": [{"symbol": "AAA", "entry_date": "2026-11-30", "exit_date": "2026-12-01", "pl_rs": 100.0, "pl_pct": 1.0, "qty": 10, "entry": 100.0, "exit": 101.0}]}) == {"AAA", "BBB"})
check("a real holding still blocks", run({}, holdings=[{"symbol": "BBB", "qty": 5, "avg_cost": 90.0, "invested": 450.0}]) == {"AAA"})
check("a malformed date does not crash", run({"entry_dates": {"AAA": "garbage"}}) == {"AAA", "BBB"})
def run_extra(color, streak_start, holdings, extra=None):
    """A non-F&O stock in data/swing_extra.json: exit only (user 2026-12-29)."""
    uni = {"AAA"}
    syms = ["AAA", "XTRA"]
    w52 = {s: {"close": 100.0, "high_52w": 110.0, "pct_from_high": -9.0} for s in syms}
    st = {s: {"color": color, "recent_bullish_flip_trading_days_ago": 1, "current_streak_start_date": streak_start} for s in syms}
    base = {"cutoff_date": "2026-11-08", "closed": [], "open_dates": {}, "last_buy": {}, "open": [], "open_positions": []}
    t = {"closed": [], "last_buy": {}, "entry_dates": {}, "pending_exits": {}}
    return m.build(holdings, uni, w52, st, {}, base, t, TODAY, MD, {}, [], None, {"symbols": [], "include_baseline_closed": False}, extra)


H = [{"symbol": "XTRA", "qty": 10, "avg_cost": 90.0, "invested": 900.0}]
o = run_extra("red", "2026-11-20", H, {"XTRA": {"entry_date": "2026-12-01"}})
check("extra swing stock: a red flip after the cut-off is an exit", [e["symbol"] for e in o["exits"]] == ["XTRA"])
o = run_extra("green", "2026-11-20", H, {"XTRA": {"entry_date": "2026-12-01"}})
check("extra swing stock: green is held, no exit, no add-on", not o["exits"] and not o["addons"] and [e["symbol"] for e in o["holds"]] == ["XTRA"])
check("extra swing stock: never an entry signal, even when flat and green", "XTRA" not in {e["symbol"] for e in run_extra("green", "2026-12-01", [], {"XTRA": {}})["entries"]})
o = run_extra("red", "2026-11-20", H, None)
check("without swing_extra.json a non-F&O holding stays out of scope", not o["exits"] and not o["holds"])

print("\nALL ENTRY-HELD TESTS PASSED" if not fails else f"\n{len(fails)} FAILED: {fails}")
sys.exit(1 if fails else 0)
