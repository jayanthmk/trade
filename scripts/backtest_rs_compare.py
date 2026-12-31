"""One-time comparison of three relative-strength scores on point-in-time universes from 2010 (user 2026-12-31). Information only.

Scores (all need 504 closes, rank each rebalance day, hold 20, sell below rank 40, whole shares, fills at the next session's close, 0.1% STT + slippage per side):
  rsi     average Wilder RSI over 63, 126, 252 sessions (the live AZ / ND rule)
  oneil   0.4 x R63 + 0.2 x R126 + 0.2 x R189 + 0.2 x R252 (O'Neil style weighted return, ranked)
  mans    Mansfield ratio RS: (stock / Nifty 500) / its 252-session mean - 1
  roc     12-month return (control; the live MC rule; ranks the same as stock-return / index-return)
Universes, chosen by RULE at each rebalance from every stock with 504 closes, never from today's list: rank by 126-session median traded value,
AZ = ranks 1-200, ND = 201-500, MC = 501+, all with the Rs 1 Cr a day (60-session median) liquidity rule. AZ and ND rebalance monthly, MC weekly (last session up to Thursday).
Data: tmp/yh/*.csv (scripts/fetch_roc_data.py chart(), split-adjusted close, from 2008-06) and tmp/n500_2008.csv. Survivors only: no delisted stock exists in the files.
Usage: python scripts/backtest_rs_compare.py [--start 2010-07-01]"""
import argparse, json, sys
from pathlib import Path
import numpy as np, pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parent))
import mom_rank as MR, mom_perf as MP

ROOT = MR.ROOT; YH = ROOT / "tmp" / "yh"; MINC = 504; CAP = 200_000
FEE = {"az": MP.STT + 0.0015, "nd": MP.STT + 0.0035, "mc": MP.STT + 0.0035}


def load():
    cl, tv = {}, {}
    for f in sorted(YH.glob("*.csv")):
        if f.name.startswith("_") or MR.is_etf(f.stem): continue
        d = pd.read_csv(f, index_col=0, parse_dates=True)
        d = d[~d.index.duplicated()].sort_index()
        if len(d) < 300: continue
        cl[f.stem] = d["close"]; tv[f.stem] = d["close"] * d["volume"]
    df = pd.concat(cl, axis=1).sort_index(); TV = pd.concat(tv, axis=1).sort_index().reindex(df.index)
    bad = (df / df.shift(1) - 1).abs() > 0.6
    return df.mask(bad), TV


def weekly_idx(index):
    d = pd.DataFrame({"i": np.arange(len(index)), "y": index.isocalendar().year.values, "w": index.isocalendar().week.values, "dow": index.dayofweek.values})
    d = d[d.dow <= 3]
    return set(int(x) for x in d.groupby(["y", "w"])["i"].max().values)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--start", default="2010-07-01"); ap.add_argument("--grid", action="store_true", help="robustness: hold 15/20/25 x sell-below 30/40/50"); ap.add_argument("--scores", default="rsi,oneil,mans,roc"); a = ap.parse_args()
    df, TV = load(); dates = df.index; C = df.values; T, S = C.shape
    ix = pd.read_csv(ROOT / "tmp" / "n500_2008.csv", index_col=0, parse_dates=True)["close"].reindex(dates, method="ffill")
    bars = df.notna().cumsum().values
    print(f"{S} stocks, {T} sessions {dates[0].date()} to {dates[-1].date()}", flush=True)
    s_idx = int(np.searchsorted(dates, pd.Timestamp(a.start)))
    # scores
    sc = {}
    sc["rsi"] = MP.rsi_avg(df, MR.PERIODS, MINC)
    R = {k: df / df.shift(k) - 1 for k in (63, 126, 189, 252)}
    sc["oneil"] = (0.4 * R[63] + 0.2 * R[126] + 0.2 * R[189] + 0.2 * R[252]).values
    rs = df.div(ix, axis=0); sc["mans"] = (rs / rs.rolling(252, min_periods=252).mean() - 1).values
    sc["roc"] = R[252].values
    sc["m121"] = (df.shift(21) / df.shift(252) - 1).values                       # 12-1: 12-month return skipping the last 21 sessions
    vol = (df / df.shift(1) - 1).rolling(252, min_periods=200).std() * np.sqrt(252)
    sc["oneilv"] = sc["oneil"] / vol.values                                   # O'Neil weighted return divided by trailing 1-year volatility
    sc["m121v"] = (df.shift(21) / df.shift(252) - 1).div(vol).values             # 12-1 divided by trailing 1-year volatility
    for k in sc: sc[k][bars < MINC] = np.nan
    # universes by rule
    liq = TV.rolling(126, min_periods=100).median().values
    rk = np.full((T, S), 10 ** 9)
    for t in range(s_idx - 1, T):
        row = np.where(bars[t] >= MINC, liq[t], np.nan); ok = ~np.isnan(row)
        if ok.sum() > 50:
            o = np.argsort(-row[ok]); rr = np.empty(ok.sum()); rr[o] = np.arange(ok.sum()); rk[t, ok] = rr
    LIQ = TV.rolling(60, min_periods=30).median().values >= MR.LIQ_MIN_CR * 1e7
    bands = {"az": (rk < 200), "nd": (rk >= 200) & (rk < 500), "mc": (rk >= 500) & (rk < 10 ** 9)}
    monthly = {i for i in MP.month_end_idx(dates) if i >= s_idx - 1 and i < T - 1}
    weekly = {i for i in weekly_idx(dates) if i >= s_idx - 1 and i < T - 1}
    for y in (2010, 2013, 2016, 2020, 2025):
        t = int(np.searchsorted(dates, pd.Timestamp(f"{y}-07-01")))
        print(f"{y}-07: eligible stocks AZ {int((bands['az'][t] & LIQ[t]).sum())}, ND {int((bands['nd'][t] & LIQ[t]).sum())}, MC {int((bands['mc'][t] & LIQ[t]).sum())}", flush=True)
    names = list(df.columns); out = {}; ixv = ix.values
    runs = [("az", "monthly", monthly), ("nd", "monthly", monthly), ("mc", "weekly", weekly), ("mc", "monthly", monthly)]
    if a.grid:
        res = {}
        for b, freq, reb in [r for r in runs if not (r[0] == "mc" and r[1] == "monthly")]:
            sel = bands[b] & LIQ; fee = np.full(S, FEE[b])
            for k in a.scores.split(","):
                for h in (15, 20, 25):
                    for kp in (30, 40, 50):
                        eq, inv, tr, costs, first = MP.sim(C, fee, reb, sc[k], h, kp, sel, CAP)
                        s0 = max(first - 1, 0); e = eq[s0:]
                        res[f"{b}-{freq}-{k}-{h}-{kp}"] = (round(MP.cagr(e, dates[s0:]), 1), round(100 * float(MP.dd_series(e).min()), 1))
                v = [res[f"{b}-{freq}-{k}-{h}-{kp}"] for h in (15, 20, 25) for kp in (30, 40, 50)]
                cg = [x[0] for x in v]
                print(f"{b.upper()} {freq:7s} {k:7s} CAGR min {min(cg):5.1f} median {sorted(cg)[4]:5.1f} max {max(cg):5.1f} | DD worst {min(x[1] for x in v):6.1f} best {max(x[1] for x in v):6.1f} | live (20,40) {res[f'{b}-{freq}-{k}-20-40']}", flush=True)
        json.dump(res, open(ROOT / "tmp" / "rs_grid.json", "w"), indent=1); return
    for b, freq, reb in runs:
        sel = bands[b] & LIQ; fee = np.full(S, FEE[b])
        # benchmark: equal-weight universe, daily rebalanced, before costs
        Rr = C[1:] / C[:-1] - 1; m = sel[1:] & ~np.isnan(Rr)
        with np.errstate(all="ignore"): br = np.nan_to_num(np.nanmean(np.where(m, Rr, np.nan), axis=1))
        be = np.concatenate([[1.0], np.cumprod(1 + br)])
        for k in a.scores.split(","):
            eq, inv, tr, costs, first = MP.sim(C, fee, reb, sc[k], 20, 40, sel, CAP)
            if first is None: print(b, freq, k, "no trades"); continue
            s0 = max(first - 1, 0); d = dates[s0:]; e = eq[s0:]
            mt, ms, mr = MP.metrics(d, e, inv[s0:], tr, costs, CAP, names)
            thirds = []
            n = len(d); cuts = [0, n // 3, 2 * n // 3, n - 1]
            for i in range(3):
                seg = e[cuts[i]:cuts[i + 1] + 1]; dd = d[cuts[i]:cuts[i + 1] + 1]
                thirds.append(f"{dd[0].year}-{dd[-1].year}: {MP.cagr(seg, dd):.1f}% / {100 * MP.dd_series(seg).min():.0f}%")
            bb = be[s0:]; bcg = MP.cagr(bb, d); ibx = ixv[s0:]
            row = {"cagr": mt["cagr_pct"], "maxdd": mt["max_dd_pct"], "calmar": mt["calmar"], "sharpe": mt["sharpe"], "exposure": mt["exposure_pct"], "trades": mt["all_trades"]["count"],
                   "win": mt["winners"]["share_pct"] if mt["winners"] else 0, "pf": mt["all_trades"]["profit_factor"], "costs_x_cap": round(costs / CAP, 1), "worst_month": mt["worst_month_pct"],
                   "thirds": thirds, "ew_universe_cagr": round(bcg, 1), "n500_cagr": round(MP.cagr(ibx, d), 1), "start": str(d[0].date()), "end": str(d[-1].date()), "yearly": {str(y["year"]): y["return_pct"] for y in mt["yearly"]}}
            out[f"{b}-{freq}-{k}"] = row
            print(f"{b.upper()} {freq:7s} {k:6s} CAGR {row['cagr']:5.1f}%  maxDD {row['maxdd']:6.1f}%  Calmar {row['calmar']}  Sharpe {row['sharpe']}  PF {row['pf']}  trades {row['trades']}  win {row['win']}%  costs {row['costs_x_cap']}x  | EW univ {row['ew_universe_cagr']}%  N500 {row['n500_cagr']}%  | {'; '.join(thirds)}", flush=True)
    json.dump(out, open(ROOT / "tmp" / ("rs_compare_" + a.scores.replace(",", "_") + ".json"), "w"), indent=1)


if __name__ == "__main__":
    main()
