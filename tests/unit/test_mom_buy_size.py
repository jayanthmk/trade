"""Buy sizing from sale proceeds (run: python tests/unit/test_mom_buy_size.py)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import mom_rank as M  # noqa: E402


def main():
    rows = {"S1": {"close": 100.0}, "S2": {"close": 50.0}, "B1": {"close": 30.0}, "B2": {"close": 700.0}}
    sp = {"S1": {"qty": 10}, "S2": {"qty": 20}}
    q, i = M.size_buys(["B1", "B2"], rows, sp, [{"symbol": "S1"}, {"symbol": "S2"}], 1000)
    assert q == {"B1": 33, "B2": 1} and i["buy_basis"] == "sale proceeds" and i["sale_proceeds_rs"] == 2000 and i["buy_each_rs"] == 1000, (q, i)
    q, i = M.size_buys(["B1"], rows, sp, [], 1500)               # no sale: the slot
    assert q == {"B1": 50} and i["buy_basis"] == "slot", (q, i)
    q, i = M.size_buys(["B1"], rows, {}, [{"symbol": "S1"}], 1500)  # a sell that is not sleeve stock brings no proceeds
    assert i["buy_basis"] == "slot", i
    q, i = M.size_buys(["B2"], rows, {}, [], 500)            # one share dearer than the slot is still bought: 1 share (user 2026-12-30)
    assert q == {"B2": 1}, q
    q, i = M.size_buys([], rows, sp, [{"symbol": "S1"}], 1000)
    assert q == {} and i["buy_each_rs"] == 0, (q, i)
    print("mom_buy_size: all checks passed")


if __name__ == "__main__":
    main()
