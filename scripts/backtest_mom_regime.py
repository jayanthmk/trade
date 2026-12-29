"""Momentum sleeves with a market filter: sit in cash while the Nifty 500 is below its 200 EMA (user 2026-12-29). Information only.

Same rule, universes, liquidity rule, costs and 504-close eligibility as scripts/mom_perf.py (imports its building blocks); only the cash switch differs.
  none : the current rule (monthly rotation, no filter)
  M    : the filter is read on the monthly rebalance day only (sell everything when the index closes below its 200 EMA, buy back at the next
         month-end that closes above it); this is what the by-hand month-end workflow can do
  D    : the filter is read every day (sell the whole sleeve at the next close after the index closes below the EMA; on the first close back above,
         rank and buy the top 20 at the next close, then monthly rotation as usual)
Cash earns 0% in the main table (like the baseline) and 6% in the second table (idle-cash rate of the swing backtests).

Usage: python scripts/backtest_mom_regime.py [--checkpoints DIR] [--index CSV] [--broker az|nd|mc|all]
The index CSV (date,close) is the Nifty 500 daily close (market-data/nifty500_daily.csv).
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
import mom_perf as MP  # noqa: E402
import mom_rank as MR  # noqa: E402

ROOT = MR.ROOT


def sim_regime(C, fee, reb, score, n_hold, keep, sel, cap, regime, mode, cash_rate):
    T, S = C.shape
    qty = np.zeros(S, int); cash = cap; eq = np.zeros(T); inv = np.zeros(T); last = np.zeros(S); plan = None
    ent_px = np.zeros(S); trades = 0; first = None; daily = (1 + cash_rate) ** (1 / 252) - 1
    for t in range(T):
        lc = np.where(np.isnan(C[t]), last, C[t]); last = lc
        if t:
            cash *= 1 + daily
        if plan is not None:
            sells, buys = plan; plan = None
            for j in sells:
                if qty[j] > 0 and not np.isnan(C[t, j]):
                    cash += qty[j] * C[t, j] * (1 - fee[j]); qty[j] = 0; trades += 1
            h = qty > 0
            target = (cash + float((qty[h] * lc[h] * (1 - fee[h])).sum())) / n_hold
            for j in buys:
                if qty[j] == 0 and not np.isnan(C[t, j]):
                    q = int(min(target, cash) // (C[t, j] * (1 + fee[j])))
                    if q >= 1:
                        cash -= q * C[t, j] * (1 + fee[j]); qty[j] = q
                        if first is None:
                            first = t
        on = bool(regime[t]) if mode != "none" else True
        prev_on = bool(regime[t - 1]) if (t and mode != "none") else True
        is_reb = t in reb
        flip_off = mode == "D" and prev_on and not on
        flip_on = mode == "D" and on and not prev_on
        if is_reb or flip_off or flip_on:
            if not on:
                plan = ([j for j in range(S) if qty[j] > 0], [])
            else:
                ok = (sel[t] if sel.ndim == 2 else sel) & ~np.isnan(score[t]) & ~np.isnan(C[t])
                idx = np.where(ok)[0]
                ranked = idx[np.argsort(-score[t, idx], kind="stable")]
                rank = np.full(S, 10 ** 9); rank[ranked] = np.arange(len(ranked))
                sells = [j for j in range(S) if qty[j] > 0 and rank[j] >= keep]
                held = int((qty > 0).sum()) - len(sells)
                buys = [j for j in ranked if qty[j] == 0][:max(n_hold - held, 0)]
                plan = (sells, buys)
        h = qty > 0
        inv[t] = float((qty[h] * lc[h] * (1 - fee[h])).sum()); eq[t] = cash + inv[t]
    return eq, inv, trades, first


def stats(dates, e, inv):
    yrs = (dates[-1] - dates[0]).days / 365.25
    cg = 100 * ((e[-1] / e[0]) ** (1 / yrs) - 1)
    dd = 100 * float(MP.dd_series(e).min())
    ms = pd.Series(e, index=dates).groupby(dates.to_period("M")).last()
    yr = ms.groupby(ms.index.year).last()
    prev = e[0]; yearly = {}
    for y, v in yr.items():
        yearly[int(y)] = round(100 * (v / prev - 1), 1); prev = v
    return {"cagr": round(cg, 1), "maxdd": round(dd, 1), "calmar": round(cg / abs(dd), 2) if dd < 0 else None,
            "exposure": round(100 * float(np.mean(inv / np.where(e > 0, e, np.nan))), 1), "yearly": yearly,
            "uw_days": MP.longest_underwater(dates, e)["days"]}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--checkpoints"); ap.add_argument("--broker", default="all", choices=list(MR.BROKERS) + ["all"])
    ap.add_argument("--index", default=str(ROOT / "market-data" / "nifty500_daily.csv")); ap.add_argument("--span", type=int, default=200)
    a = ap.parse_args()
    raw = Path(a.checkpoints) if a.checkpoints else MR.sync_checkpoints(ROOT / "tmp" / "backtester_checkpoints")
    df, TV = MP.load_all(raw)
    C = df.values; T, S = C.shape; bars = df.notna().cumsum().values
    ix = pd.read_csv(a.index, index_col=0, parse_dates=True).iloc[:, 0].dropna()
    ema = ix.ewm(span=a.span, adjust=False).mean()
    above = (ix >= ema).reindex(df.index, method="ffill")
    regime = above.fillna(False).values.astype(bool)
    liq = TV.rolling(126, min_periods=100).median().values
    liq_rank = np.full((T, S), 10 ** 9)
    for t in range(T):
        row = liq[t]; ok = ~np.isnan(row)
        if ok.sum() > 50:
            o = np.argsort(-row[ok]); rr = np.empty(ok.sum()); rr[o] = np.arange(ok.sum()); liq_rank[t, ok] = rr
    LIQ = (TV.rolling(60, min_periods=30).median().values >= MR.LIQ_MIN_CR * 1e7)
    fno = set(MR.fno_live()["symbols"])
    pool = np.array([(s not in fno) and not MR.is_etf(s) for s in df.columns])
    tvm = TV.rolling(126, min_periods=60).median().values.copy(); tvm[:, ~pool] = np.nan
    pool_pct = pd.DataFrame(tvm).rank(axis=1, pct=True).values
    score = MP.rsi_avg(df, MR.PERIODS, MR.RULE["min_closes"])
    reb = MP.month_end_idx(df.index) - {T - 1}
    flips = int((regime[1:] != regime[:-1]).sum())
    print(f"{S} stocks, {T} sessions {df.index[0].date()} to {df.index[-1].date()}; index below its {a.span} EMA on {100 * (1 - regime.mean()):.0f}% of days, {flips} crossings", flush=True)
    out = {"span": a.span, "crossings": flips, "rows": []}
    for b in (MR.BROKERS if a.broker == "all" else [a.broker]):
        cap = MR.SLEEVE_CAPITAL[b]; syms, _ = MR.universe(b, raw)
        in_list = np.array([s in set(syms) for s in df.columns])
        in_liq = in_list[None, :] & LIQ
        if b == "az":
            sel = (liq_rank < 200) & LIQ
        elif b == "nd":
            sel = (pool_pct > 1 - MP.ND_SHARE) & LIQ
        else:
            sel = (pool_pct <= 1 - MP.ND_SHARE) & ~np.isnan(pool_pct) & LIQ
        for key, fee_v, universe in (("list", MP.LIST_FEE[b], in_liq), ("pit", MP.PIT_FEE[b], sel)):
            fee = np.full(S, MP.STT + fee_v); s0 = None
            for rate in (0.0, 0.06):
                for mode in ("none", "M", "D"):
                    eq, inv, tr, first = sim_regime(C, fee, reb, score, MP.HOLD, MP.KEEP, universe, cap, regime, mode, rate)
                    if s0 is None:
                        s0 = max(first - 1, 0)                         # every variant is measured from the baseline's first fill
                    st = stats(df.index[s0:], eq[s0:], inv[s0:])
                    st.update({"broker": b, "universe": key, "mode": mode, "cash_rate": rate, "trades": tr, "start": str(df.index[s0].date())})
                    out["rows"].append(st)
                    print(f"{b.upper()} {key:4s} cash {int(rate * 100)}% {mode:4s} CAGR {st['cagr']:5.1f}%  maxDD {st['maxdd']:6.1f}%  Calmar {st['calmar']}  exposure {st['exposure']}%  trades {tr}  longest underwater {st['uw_days']} d", flush=True)
    Path(ROOT / "tmp" / "mom_regime_test.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
