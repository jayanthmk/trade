"""Momentum-sleeve overlap tag: the swing view takes the sleeve's shares out of the holdings (run: python tests/unit/mom_tag_test.py)."""
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def load(broker):
    spec = importlib.util.spec_from_file_location(f"mt_{broker}", ROOT / f"{broker}-live" / "scripts" / "mom_tag.py")
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


def main():
    H = [{"symbol": "AAA", "qty": 15, "avg_cost": 100.0, "invested": 1500.0}, {"symbol": "BBB", "qty": 4, "avg_cost": 50.0, "invested": 200.0}]
    for b in ("az", "nd"):
        m = load(b)
        assert m.swing_view(H, {}) is H, "no sleeve must change nothing"
        sv = m.swing_view(H, {"AAA": {"qty": 5, "avg_cost": 130.0}})
        a = [h for h in sv if h["symbol"] == "AAA"][0]
        assert a["qty"] == 10 and a["sleeve_qty"] == 5 and abs(a["avg_cost"] - 85.0) < 1e-6 and a["invested"] == 850.0, a      # (15*100 - 5*130) / 10
        assert [h for h in sv if h["symbol"] == "BBB"][0]["qty"] == 4
        assert not [h for h in m.swing_view(H, {"BBB": {"qty": 4, "avg_cost": 50.0}}) if h["symbol"] == "BBB"], "a fully-sleeve stock has no swing shares"
        assert [h for h in m.swing_view(H, {"AAA": {"qty": 5, "avg_cost": None}}) if h["symbol"] == "AAA"][0]["avg_cost"] == 100.0, "unknown sleeve cost keeps the holding cost"
        with tempfile.TemporaryDirectory() as d:
            assert m.load_sleeve(d) == {}
            (Path(d) / "mom_portfolio.json").write_text(json.dumps({"holdings": ["AAA"], "sleeve": {"AAA": {"qty": 5, "avg_cost": 130.0}, "ZZZ": {"qty": 0}}}))
            assert m.load_sleeve(d) == {"AAA": {"qty": 5, "avg_cost": 130.0}}
    assert (ROOT / "az-live" / "scripts" / "mom_tag.py").read_text() == (ROOT / "nd-live" / "scripts" / "mom_tag.py").read_text(), "the two copies must stay identical"
    print("mom_tag: all checks passed")


if __name__ == "__main__":
    sys.exit(main())
