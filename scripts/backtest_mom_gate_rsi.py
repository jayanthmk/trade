"""Nifty 500 200-EMA BUY GATE on the monthly RSI sleeves (AZ, ND; user 2026-12-31). Information only; writes nothing in the repo.

Runs scripts/mom_perf.py's own backtest twice per broker (today's list and the point-in-time proxy): once as is, once with the buy gate (at a month-end rank day when the
Nifty 500 closes below its 200 EMA the sells still happen but no new stock is bought). Same prices, costs and liquidity rule, so the difference is the gate alone.
Usage: python scripts/backtest_mom_gate_rsi.py --broker az|nd [--checkpoints <dir>]"""
import argparse, sys, tempfile
from pathlib import Path
import numpy as np, pandas as pd

ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / "scripts"))
import mom_perf as P  # noqa: E402

GATE = {"on": None}


def sim_gated(C, fee, reb, score, n_hold, keep, sel, cap):
    T, S = C.shape; qty = np.zeros(S, int); cash = cap; eq = np.zeros(T); inv = np.zeros(T); last = np.zeros(S); plan = None
    ent_px = np.zeros(S); ent_t = np.zeros(S, int); trades = []; costs = 0.0; first = None
    for t in range(T):
        lc = np.where(np.isnan(C[t]), last, C[t]); last = lc
        if plan is not None:
            sells, buys = plan; plan = None
            for j in sells:
                if qty[j] > 0 and not np.isnan(C[t, j]):
                    gross = qty[j] * C[t, j]; costs += gross * fee[j]; cash += gross * (1 - fee[j])
                    basis = qty[j] * ent_px[j] * (1 + fee[j]); pnl = gross * (1 - fee[j]) - basis
                    trades.append((ent_t[j], t, j, int(qty[j]), float(ent_px[j]), float(C[t, j]), float(pnl), float(pnl / basis))); qty[j] = 0
            h = qty > 0; target = (cash + float((qty[h] * lc[h] * (1 - fee[h])).sum())) / n_hold
            for j in buys:
                if qty[j] == 0 and not np.isnan(C[t, j]):
                    q = int(min(target, cash) // (C[t, j] * (1 + fee[j])))
                    if q >= 1:
                        costs += q * C[t, j] * fee[j]; cash -= q * C[t, j] * (1 + fee[j]); qty[j] = q; ent_px[j] = C[t, j]; ent_t[j] = t
                        if first is None: first = t
        if t in reb:
            ok = (sel[t] if sel.ndim == 2 else sel) & ~np.isnan(score[t]) & ~np.isnan(C[t]); idx = np.where(ok)[0]
            ranked = idx[np.argsort(-score[t, idx], kind="stable")]; rank = np.full(S, 10 ** 9); rank[ranked] = np.arange(len(ranked))
            sells = [j for j in range(S) if qty[j] > 0 and rank[j] >= keep]; held = int((qty > 0).sum()) - len(sells)
            buys = [j for j in ranked if qty[j] == 0][:max(n_hold - held, 0)]
            if GATE["on"] is not None and not GATE["on"][t]:
                buys = []                                          # the gate: Nifty 500 below its 200 EMA on the rank day = no new buys, sells stay
            plan = (sells, buys)
        h = qty > 0; inv[t] = float((qty[h] * lc[h] * (1 - fee[h])).sum()); eq[t] = cash + inv[t]
    return eq, inv, trades, costs, first


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--broker", choices=["az", "nd"], required=True); ap.add_argument("--checkpoints"); a = ap.parse_args()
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
    ret = np.full((T, S), np.nan); ret[252:] = C[231:T - 21] / C[:T - 252] - 1; ret[bars < MR.RULE["min_closes"]] = np.nan
    short = P.rsi_avg(df, (21, 63, 126), 127); short[bars < MR.RULE["min_closes"]] = np.nan
    scores = {"rule": P.rsi_avg(df, MR.PERIODS, MR.RULE["min_closes"]), "short": short, "ret": ret}
    ix = pd.read_csv(ROOT / "market-data" / "nifty500_daily.csv", index_col=0, parse_dates=True)["close"]
    reg = (ix >= ix.ewm(span=200, adjust=False).mean()).reindex(df.index, method="ffill").fillna(True).values.astype(bool)
    P.sim = sim_gated
    tmp = Path(tempfile.mkdtemp()); (tmp / f"{a.broker}-live" / "data").mkdir(parents=True); P.ROOT = tmp          # perf.json goes to a scratch folder, never the repo
    for name, gate in (("no gate (rule as before)", None), ("BUY GATE", reg)):
        GATE["on"] = gate
        o = P.run(a.broker, raw, df, TV, C, bars, scores, liq_rank, LIQ, pool_pct, 2)
        for s in o["scenarios"]:
            print(f"{a.broker.upper()} {s['key']:4s} {name:26s} CAGR {s['cagr_pct']:5}%  maxDD {s['max_dd_pct']:6}%  trades {s['all_trades']['count']}  {s['start']} to {s['end']}", flush=True)
    print(f"Nifty 500 below its 200 EMA on {100 * (1 - reg.mean()):.0f}% of days in the price file")


if __name__ == "__main__":
    main()
