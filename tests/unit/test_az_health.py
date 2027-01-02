"""AZ strategy health + value log pure functions: python tests/unit/test_az_health.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "az-live" / "scripts"))
import health as h  # noqa: E402

# worst lens: 'n' (no data) never lowers a card, all 'n' stays 'n'
assert h.worst("g", "a", "n") == "a" and h.worst("n", "n", "n") == "n" and h.worst("g", "r", "a") == "r" and h.worst("g", "g", "g") == "g"
# profit factor and win rate
assert h.profit_factor([100, -50, -50]) == 1.0 and h.profit_factor([10, 20]) is None and h.win_pct([1, -1, 2, 3]) == 75
# rupee format (lakh style)
assert h.rs(233000, True) == "+₹2.33L" and h.rs(-39270) == "−₹39.3k" and h.rs(812) == "₹812" and h.rs(None) == "—"
# ledger split: wheel trades (date, contract) leave the options book
ws = {"wheels": [{"symbol": "X", "log": [{"date": "2026-12-22", "contract": "X26DEC1CE", "pnl_rs": 10}]}]}
led = [{"date": "2026-12-22", "contract": "X26DEC1CE", "pnl_rs": 10}, {"date": "2026-12-22", "contract": "Y26DEC2PE", "pnl_rs": 5}, {"date": "2026-12-23", "contract": "X26DEC3CE", "pnl_rs": -4}]
o, w = h.split_ledger(led, ws)
assert [e["contract"] for e in o] == ["Y26DEC2PE", "X26DEC3CE"] and [e["contract"] for e in w] == ["X26DEC1CE"]   # X before the wheel log stays an option trade
assert h.cum_by_date(o) == [["2026-12-22", 5, 5], ["2026-12-23", -4, 1]] and h.cum_at(o, "2026-12-22") == 5 and h.cum_at(o, "2026-12-01") == 0
# benchmark lookup takes the last close on or before the date
s = [["2026-12-29", 100.0], ["2026-12-31", 110.0]]
assert h.bench_at(s, "2026-12-30") == 100.0 and h.bench_at(s, "2027-01-01") == 110.0 and h.bench_at(s, "2026-12-01") is None
# weekdays between two dates (holidays ignored)
assert h.sessions_between("2026-12-30", "2027-01-01") == 2 and h.sessions_between("2026-12-31", "2026-12-31") == 0
# value log: a re-run replaces the day's row, earlier rows stay
rows = [{"date": "2026-12-31", "swing": 1}, {"date": "2027-01-01", "swing": 2}]
r2 = h.upsert(rows, {"date": "2027-01-01", "swing": 3}); assert r2 == [{"date": "2026-12-31", "swing": 1}, {"date": "2027-01-01", "swing": 3}]
bf = h.backfill_rows([{"date": "2026-12-22", "pnl": 99.6}], [], o, w)
assert bf == [{"date": "2026-12-22", "swing": 100, "mom": None, "wheel_real": 10, "wheel": None, "opt_real": 5, "options": None, "full": False}], bf
print("test_az_health: ok")
