"""12-month ROC against the monthly RSI score on the AZ and ND sleeves (user 2026-12-31). Information only; writes nothing in the repo.

Same engine as scripts/mom_perf.py (monthly rank, hold 20, sell below rank 40, liquidity rule, costs, today's list and point-in-time proxy); only the score and the
minimum-history rule change. Variants: RSI avg (63/126/252) with 504 closes (live), RSI with 253 closes, ROC 12m (close / close 252 sessions earlier - 1) with 504 closes
and ROC with 313 closes (the MC rule: base date 60 sessions after listing). Usage: python scripts/backtest_mom_roc_vs_rsi.py [--checkpoints <dir>]"""
import argparse, sys, tempfile
from pathlib import Path
import numpy as np, pandas as pd

ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / "scripts"))
import mom_perf as P  # noqa: E402


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--checkpoints"); a = ap.parse_args()
    MR = P.MR; raw = Path(a.checkpoints) if a.checkpoints else MR.sync_checkpoints(ROOT / "tmp" / "backtester_checkpoints")
    df, TV = P.load_all(raw); C = df.values; T, S = C.shape; bars = df.notna().cumsum().values
    liq = TV.rolling(126, min_periods=100).median().values; liq_rank = np.full((T, S), 10 ** 9)
    for t in range(T):
        row = liq[t]; ok = ~np.isnan(row)
        if ok.sum() > 50:
            o = np.argsort(-row[ok]); rr = np.empty(ok.sum()); rr[o] = np.arange(ok.sum()); liq_rank[t, ok] = rr
    LIQ = (TV.rolling(60, min_periods=30).median().values >= MR.LIQ_MIN_CR * 1e7)
    fno = set(MR.fno_live()["symbols"]); pool = np.array([(s not in fno) and not MR.is_etf(s) for s in df.columns])
    tvm = TV.rolling(126, min_periods=60).median().values.copy(); tvm[:, ~pool] = np.nan; pool_pct = pd.DataFrame(tvm).rank(axis=1, pct=True).values
    roc = np.full((T, S), np.nan); roc[252:] = C[252:] / C[:T - 252] - 1
    rsi = P.rsi_avg(df, MR.PERIODS, 253)                                   # RSI with the 504 mask applied below
    short = P.rsi_avg(df, (21, 63, 126), 127); ret = np.full((T, S), np.nan)

    def masked(x, n):
        y = x.copy(); y[bars < n] = np.nan; return y

    variants = [("RSI avg, 504 closes (live)", masked(rsi, 504)), ("RSI avg, 253 closes", masked(rsi, 253)),
                ("ROC 12m, 504 closes", masked(roc, 504)), ("ROC 12m, 313 closes (MC rule)", masked(roc, 313))]
    tmp = Path(tempfile.mkdtemp()); P.ROOT = tmp
    for b in ("az", "nd"):
        (tmp / f"{b}-live" / "data").mkdir(parents=True)
        for name, sc in variants:
            o = P.run(b, raw, df, TV, C, bars, {"rule": sc, "short": short, "ret": ret}, liq_rank, LIQ, pool_pct, 2)
            for s in o["scenarios"]:
                print(f"{b.upper()} {s['key']:4s} {name:30s} CAGR {s['cagr_pct']:5}%  maxDD {s['max_dd_pct']:6}%  trades {s['all_trades']['count']:4}  win {s['winners']['share_pct']}%  {s['start']} to {s['end']}", flush=True)


if __name__ == "__main__":
    main()
