"""Deploy-deposit list (run: python tests/unit/test_mom_deploy.py)."""
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_rank as M  # noqa: E402


def main():
    with tempfile.TemporaryDirectory() as t:
        M.ROOT = Path(t); (Path(t) / "mc-live" / "data").mkdir(parents=True)
        rows = {s: {"close": c, "rank": i + 1} for i, (s, c) in enumerate([("A", 100.0), ("B", 250.0), ("C", 40.0), ("D", 900.0)])}
        keeps = [{"symbol": "A", "rank": 1}, {"symbol": "B", "rank": 2}, {"symbol": "X", "rank": 3}]   # X is not sleeve stock
        sp = {"A": {"qty": 1}, "B": {"qty": 1}}
        L = M.ledger_load("mc"); M.ledger_init("mc", L, "2026-12-01"); M.ledger_save("mc", L)     # the initial capital is never pending
        assert M.deploy_list("mc", keeps, ["C", "D"], rows, sp)["pending_rs"] == 0
        M.add_deposit("mc", 500000, "2027-03-01")
        r = M.deploy_list("mc", keeps, ["C", "D"], rows, sp)
        assert r["pending_rs"] == 500000 and r["each_rs"] == 125000 and [x["symbol"] for x in r["rows"]] == ["A", "B", "C", "D"], r
        assert [x["qty"] for x in r["rows"]] == [1250, 500, 3125, 138] and r["leftover_rs"] == 500000 - sum(x["value"] for x in r["rows"]), r
        assert M.deploy_list("mc", keeps, ["C"], rows, {})["rows"] == []                              # empty sleeve: the slot sizes the first buys
        M.mark_deposits_deployed("mc")
        assert M.deploy_list("mc", keeps, ["C", "D"], rows, sp)["pending_rs"] == 0
        M.add_deposit("mc", 1000, "2027-04-01")                   # Rs 250 each: D costs 900, still one share (user 2026-12-30); A, B, C get 2, 1, 6
        r = M.deploy_list("mc", keeps, ["C", "D"], rows, sp)
        assert [x["qty"] for x in r["rows"]] == [2, 1, 6, 1], r
    print("mom_deploy: all checks passed")


if __name__ == "__main__":
    main()
