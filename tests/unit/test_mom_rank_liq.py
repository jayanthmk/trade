"""Momentum ranking: the liquidity skip and the MC universe (run: python tests/unit/test_mom_rank_liq.py)."""
import sys, tempfile
from pathlib import Path
import numpy as np, pandas as pd
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import mom_rank as MR


def series(drift, vol, n=560, seed=0):
    rng = np.random.default_rng(seed)
    px = 100 * np.cumprod(1 + drift + 0.01 * rng.standard_normal(n))
    idx = pd.bdate_range(end="2026-12-28", periods=n)
    return pd.DataFrame({"Close": px, "Volume": vol}, index=idx)


def main():
    with tempfile.TemporaryDirectory() as d:
        raw = Path(d)
        # symbol: (drift, daily volume): ZSTRONG has the best score but trades about Rs 0.4 Cr a day
        spec = {"ZSTRONG": (0.004, 10_000), "BGOOD": (0.003, 3_000_000), "CMID": (0.001, 3_000_000), "DWEAK": (-0.001, 3_000_000), "GOLDBEES": (0.002, 9_000_000), "SBIN": (0.002, 9_000_000)}
        for i, (s, (dr, v)) in enumerate(spec.items()):
            series(dr, v, seed=i).to_parquet(raw / f"{s}_NS.parquet")
        row, w = MR.score_stock(raw / "ZSTRONG_NS.parquet", pd.Timestamp("2026-12-28"))
        assert row["tv_cr"] < 1.0, row["tv_cr"]
        assert MR.is_etf("GOLDBEES") and MR.is_etf("NIFTYBEES") and not MR.is_etf("SBIN")
        assert MR.price_file(raw, "SBIN").name == "SBIN_NS.parquet" and MR.price_file(raw, "NOPE") is None
        fno_syms = {"SBIN"}
        # the MC universe = price files not in F&O, not in the Nifty 500, not ETFs
        L = {"nifty500": ["CMID"], "fetched_at": "2026-12-28T00:00:00"}
        orig_lists, orig_fno = MR.LISTS, MR.fno_live
        lf = raw / "lists.json"; lf.write_text(__import__("json").dumps(L)); MR.LISTS = lf
        MR.fno_live = lambda: {"symbols": sorted(fno_syms), "month": "2026-12"}
        try:
            syms, desc = MR.universe("mc", raw)
        finally:
            MR.LISTS, MR.fno_live = orig_lists, orig_fno
        assert syms == ["BGOOD", "DWEAK", "ZSTRONG"], syms
    print("mom_rank liquidity and universe: all checks passed")


if __name__ == "__main__":
    sys.exit(main())
