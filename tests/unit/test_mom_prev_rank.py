"""Daily rank change: prev_rank comes from the last ranking of an earlier as_of and survives same-day re-runs (run: python tests/unit/test_mom_prev_rank.py)."""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_rank as M  # noqa: E402


def main():
    d = Path(tempfile.mkdtemp()) / "r.json"
    d.write_text(json.dumps({"as_of": "2027-01-01", "table": [{"symbol": "A", "rank": 1}, {"symbol": "B", "rank": 2}]}))
    o = {"as_of": "2027-01-02", "table": [{"symbol": "A", "rank": 2}, {"symbol": "B", "rank": 1}, {"symbol": "C", "rank": 3}]}
    M.carry_prev_rank(d, o); M.write_if_changed(d, o)
    assert [(r["symbol"], r["prev_rank"]) for r in o["table"]] == [("A", 1), ("B", 2), ("C", None)] and o["prev_as_of"] == "2027-01-01", o
    o2 = {"as_of": "2027-01-02", "table": [{"symbol": "A", "rank": 3}, {"symbol": "B", "rank": 1}, {"symbol": "C", "rank": 2}]}     # a second run the same day
    M.carry_prev_rank(d, o2)
    assert [(r["symbol"], r["prev_rank"]) for r in o2["table"]] == [("A", 1), ("B", 2), ("C", None)] and o2["prev_as_of"] == "2027-01-01", o2
    o3 = {"as_of": "2027-01-05", "table": [{"symbol": "A", "rank": 1}]}                                                            # the next ranking day uses the last file as its reference
    M.write_if_changed(d, o2); M.carry_prev_rank(d, o3)
    assert o3["table"][0]["prev_rank"] == 3 and o3["prev_as_of"] == "2027-01-02", o3
    print("mom_prev_rank: all checks passed")


main()
