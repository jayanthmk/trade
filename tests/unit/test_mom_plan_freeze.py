"""Frozen plan: the suggested portfolio, buys and sells come from the last rebalance day and survive daily re-runs (run: python tests/unit/test_mom_plan_freeze.py)."""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_rank as M  # noqa: E402


def day(as_of, top, plan_day, key="rebalance_day"):
    return {"as_of": as_of, key: plan_day, "suggested": [{"symbol": s} for s in top], "buy": [{"symbol": top[0]}], "sell": [], "sleeve": {"slot_rs": 10000}, "table": []}


def main():
    f = Path(tempfile.mkdtemp()) / "r.json"
    # 1. rebalance day: the plan is this run
    d1 = day("2026-12-31", ["A", "B"], True)
    M.carry_plan(f, d1, True); M.write_if_changed(f, d1)
    assert d1["plan"]["as_of"] == "2026-12-31" and [x["symbol"] for x in d1["plan"]["suggested"]] == ["A", "B"], d1
    # 2. next day, not a rebalance day: the ranking moves on, the plan stays
    d2 = day("2027-01-01", ["B", "C"], False)
    M.carry_plan(f, d2, False); M.write_if_changed(f, d2)
    assert d2["plan"]["as_of"] == "2026-12-31" and [x["symbol"] for x in d2["suggested"]] == ["B", "C"] and [x["symbol"] for x in d2["plan"]["suggested"]] == ["A", "B"], d2
    # 3. a third day still carries it
    d3 = day("2027-01-02", ["C", "D"], False)
    M.carry_plan(f, d3, False); M.write_if_changed(f, d3)
    assert d3["plan"]["as_of"] == "2026-12-31", d3
    # 4. a same-day re-run on the rebalance day is a no-op write (no time stamp inside the plan)
    g = Path(tempfile.mkdtemp()) / "r.json"
    e1 = day("2026-12-31", ["A"], True); M.carry_plan(g, e1, True); M.write_if_changed(g, e1)
    e2 = day("2026-12-31", ["A"], True); M.carry_plan(g, e2, True)
    assert M.write_if_changed(g, e2) is False
    # 5. the file from before this feature (rebalance day, no plan key) seeds the plan; MC uses week_end
    h = Path(tempfile.mkdtemp()) / "r.json"
    h.write_text(json.dumps(day("2026-12-31", ["X", "Y"], True, key="week_end")))
    m2 = day("2027-01-01", ["Y", "Z"], False, key="week_end")
    M.carry_plan(h, m2, False)
    assert m2["plan"]["as_of"] == "2026-12-31" and m2["plan"]["suggested"][0]["symbol"] == "X", m2
    # 6. no earlier file and not a rebalance day: no plan key
    z = day("2027-01-01", ["Q"], False); M.carry_plan(Path(tempfile.mkdtemp()) / "none.json", z, False)
    assert "plan" not in z
    print("mom_plan_freeze: all checks passed")


main()
