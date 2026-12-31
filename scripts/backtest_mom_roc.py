"""Weekly 12-month ROC momentum with a Nifty 500 200-EMA cash switch (user 2026-12-29). Information only; no page or order reads it.

Rule under test: universe = NSE stocks with market cap >= Rs1,000 Cr (point-in-time proxy: today's market cap x close then / close now, i.e. today's
share count); at each week's last session rank by 12-month (252-session) rate of change, buy the top 20 at the NEXT session's close, 5% of equity each
(whole shares, compounding); every week sell any holding ranked worse than 40 and refill from the top of the rank; hold positions only while the
Nifty 500 closes above its 200 EMA (when it closes below, everything is sold at the next close; modes below say when the sleeve re-enters).
Data: tmp/yh/*.csv from scripts/fetch_roc_data.py (today's NSE-listed stocks only: survivorship bias, worst before 2017).
Usage: python scripts/backtest_mom_roc.py [--start 2010-01-01]"""
import argparse, json
from pathlib import Path
import numpy as np, pandas as pd

ROOT = Path(__file__).resolve().parents[1]; YH = ROOT / "tmp" / "yh"
CAP, N_HOLD, KEEP, MCAP_MIN, LAG = 2_000_000, 20, 40, 1000.0, 252


def load():
    mc = json.load(open(YH / "_mcap_now.json")); cl, tv = {}, {}
    for f in sorted(YH.glob("*.csv")):
        if f.name.startswith("_"): continue
        d = pd.read_csv(f, index_col=0, parse_dates=True)
        if len(d) < 300 or not mc.get(f.stem): continue
        cl[f.stem] = d["close"]; tv[f.stem] = d["close"] * d["volume"]
    df = pd.concat(cl, axis=1).sort_index(); TV = pd.concat(tv, axis=1).sort_index().reindex(df.index)
    bad = (df / df.shift(1) - 1).abs() > 0.6                        # single-day moves beyond +-60% are bad prints (as in the sleeve backtests)
    df = df.mask(bad)
    cur = df.ffill().iloc[-1]
    mcap_t = df.mul((pd.Series(mc).reindex(df.columns) / cur), axis=1)      # Rs Cr then = mcap now x close then / close now
    return df, TV, mcap_t


def dd_series(e): return e / np.maximum.accumulate(e) - 1


def run(C, fee, reb, roc, sel, regime, mode, dates, s_idx):
    T, S = C.shape; qty = np.zeros(S, int); cash = float(CAP); eq = np.zeros(T); inv = np.zeros(T); last = np.zeros(S)
    ent = np.zeros(S); entt = np.zeros(S, int); trades = []; plan = None; bought = 0.0; first = None
    for t in range(T):
        lc = np.where(np.isnan(C[t]), last, C[t]); last = lc
        if plan is not None:
            sells, buys = plan; plan = None
            for j in sells:
                if qty[j] > 0 and not np.isnan(C[t, j]):
                    g = qty[j] * C[t, j]; cash += g * (1 - fee); b = qty[j] * ent[j] * (1 + fee)
                    trades.append((g * (1 - fee) - b, (g * (1 - fee) - b) / b, t - entt[j])); qty[j] = 0
            h = qty > 0; target = (cash + float((qty[h] * lc[h] * (1 - fee)).sum())) / N_HOLD
            for j in buys:
                if qty[j] == 0 and not np.isnan(C[t, j]):
                    q = int(min(target, cash) // (C[t, j] * (1 + fee)))
                    if q >= 1:
                        cash -= q * C[t, j] * (1 + fee); qty[j] = q; ent[j] = C[t, j]; entt[j] = t; bought += q * C[t, j]
                        if first is None and t >= s_idx: first = t
        gate_off = mode == "gate" and not bool(regime[t])      # buy gate (user 2026-12-31): below the EMA no NEW buys, the weekly rank sells go on, nothing is sold for the gate
        on = bool(regime[t]) if mode not in ("none", "gate") else True; prev = bool(regime[t - 1]) if (t and mode not in ("none", "gate")) else True
        acts = (t in reb) or (mode == "imm" and on and not prev) or (mode not in ("none", "gate") and prev and not on)
        if acts and t >= s_idx - 1:
            if not on:
                plan = ([j for j in range(S) if qty[j] > 0], [])
            else:
                ok = sel[t] & ~np.isnan(roc[t]) & ~np.isnan(C[t]); idx = np.where(ok)[0]
                ranked = idx[np.argsort(-roc[t, idx], kind="stable")]; rank = np.full(S, 10 ** 9); rank[ranked] = np.arange(len(ranked))
                if t in reb or (mode == "imm" and not prev):
                    sells = [j for j in range(S) if qty[j] > 0 and rank[j] >= KEEP]; held = int((qty > 0).sum()) - len(sells)
                    plan = (sells, [] if gate_off else [j for j in ranked if qty[j] == 0][:max(N_HOLD - held, 0)])
        h = qty > 0; inv[t] = float((qty[h] * lc[h] * (1 - fee)).sum()); eq[t] = cash + inv[t]
    return eq, inv, trades, bought, first


def stats(dates, e, inv, trades, bought):
    yrs = (dates[-1] - dates[0]).days / 365.25; cg = 100 * ((e[-1] / e[0]) ** (1 / yrs) - 1); dd = 100 * float(dd_series(e).min())
    ms = pd.Series(e, index=dates).groupby(dates.to_period("M")).last(); mr = ms.pct_change().dropna()
    sh = float((mr - 0.005).mean() / mr.std() * np.sqrt(12)) if mr.std() > 0 else float("nan")
    yr = ms.groupby(ms.index.year).last(); prev = e[0]; yearly = {}
    for y, v in yr.items(): yearly[int(y)] = round(100 * (v / prev - 1), 1); prev = v
    u = dd_series(e); best = cur = 0
    for x in u: cur = cur + 1 if x < 0 else 0; best = max(best, cur)
    p = np.array([t[0] for t in trades]) if trades else np.array([0.0]); pp = np.array([t[1] for t in trades]) if trades else np.array([0.0])
    return {"cagr": round(cg, 1), "maxdd": round(dd, 1), "calmar": round(cg / abs(dd), 2) if dd < 0 else None, "sharpe": round(sh, 2),
            "exposure": round(100 * float(np.mean(inv / np.where(e > 0, e, np.nan))), 1), "trades": len(trades), "win": round(100 * float((p > 0).mean()), 1),
            "avg_win": round(100 * float(pp[pp > 0].mean()), 1) if (pp > 0).any() else None, "avg_loss": round(100 * float(pp[pp <= 0].mean()), 1) if (pp <= 0).any() else None,
            "pf": round(float(p[p > 0].sum() / abs(p[p <= 0].sum())), 2) if (p <= 0).any() and p[p <= 0].sum() != 0 else None,
            "turnover_x_yr": round(bought / float(np.mean(e)) / yrs, 1), "uw_months": round(best / 21, 1), "yearly": yearly, "final_lakh": round(e[-1] / 1e5, 1)}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--start", default="2010-01-01"); ap.add_argument("--gate", action="store_true", help="only the buy-gate comparison runs"); a = ap.parse_args()
    df, TV, mcap_t = load(); dates = df.index; C = df.values; T, S = C.shape
    ix = pd.read_csv(ROOT / "market-data" / "nifty500_daily.csv", index_col=0, parse_dates=True)["close"]
    ema = ix.ewm(span=200, adjust=False).mean(); regime = (ix >= ema).reindex(dates, method="ffill").fillna(False).values.astype(bool)
    s_idx = int(np.searchsorted(dates, pd.Timestamp(a.start)))
    wk = pd.Series(np.arange(T), index=dates).groupby([dates.isocalendar().year.values, dates.isocalendar().week.values]).max().values
    reb = set(int(i) for i in wk if i < T - 1)
    roc = np.full((T, S), np.nan); roc[LAG:] = C[LAG:] / C[:-LAG] - 1
    mc = mcap_t.values; elig = mc >= MCAP_MIN
    liq = TV.rolling(60, min_periods=30).median().values >= 1e7
    print(f"{S} stocks with history, {T} sessions {dates[0].date()} to {dates[-1].date()}; first trade after {a.start}; {len(reb)} weekly rebalances; "
          f"index below its 200 EMA on {100 * (1 - regime[s_idx:].mean()):.0f}% of days", flush=True)
    print("eligible stocks (mcap >= 1000 Cr, with a 252-session ROC) at: " + ", ".join(f"{d}: {int((elig[np.searchsorted(dates, pd.Timestamp(d))] & ~np.isnan(roc[np.searchsorted(dates, pd.Timestamp(d))])).sum())}" for d in ("2010-01-04", "2013-01-01", "2016-01-01", "2020-01-01", "2026-12-01")), flush=True)
    runs = [("A spec: weekly, filter, 0.35%/side", "spec", elig, 0.0035), ("B no filter", "none", elig, 0.0035), ("C filter, re-enter on the cross", "imm", elig, 0.0035),
            ("D spec + Rs1 Cr/day liquidity rule", "spec", elig & liq, 0.0035), ("E spec, cost 0.15%/side", "spec", elig, 0.0015), ("F spec, cost 0.60%/side", "spec", elig, 0.006),
            ("G no filter + liquidity rule", "none", elig & liq, 0.0035)]
    if a.gate:
        runs = [("B no filter (live rule before the gate)", "none", elig & liq, 0.0035), ("H BUY GATE: no new buys below the EMA", "gate", elig & liq, 0.0035),
                ("D cash switch (sell all below the EMA)", "spec", elig & liq, 0.0035), ("B2 no filter, no liquidity rule", "none", elig, 0.0035), ("H2 gate, no liquidity rule", "gate", elig, 0.0035)]
    out = {}
    for name, mode, sel, fee in runs:
        eq, inv, tr, bought, first = run(C, fee, reb, roc, sel, regime, mode, dates, s_idx)
        s0 = max(first - 1, 0); st = stats(dates[s0:], eq[s0:], inv[s0:], tr, bought); st["start"] = str(dates[s0].date()); out[name] = st
        print(f"{name:42s} from {st['start']} CAGR {st['cagr']:5.1f}%  maxDD {st['maxdd']:6.1f}%  Calmar {st['calmar']}  Sharpe {st['sharpe']}  exp {st['exposure']}%  trades {st['trades']}  win {st['win']}%  PF {st['pf']}  turnover {st['turnover_x_yr']}x/yr  UW {st['uw_months']}m  Rs{st['final_lakh']}L", flush=True)
    s0 = int(np.searchsorted(dates, pd.Timestamp(out[runs[0][0]]["start"])))
    ib = ix.reindex(dates, method="ffill").values[s0:]; yrs = (dates[-1] - dates[s0]).days / 365.25
    print(f"Nifty 500 buy and hold: CAGR {100 * ((ib[-1] / ib[0]) ** (1 / yrs) - 1):.1f}%  maxDD {100 * dd_series(ib).min():.1f}%")
    json.dump(out, open(ROOT / "tmp" / ("mom_roc_gate.json" if a.gate else "mom_roc_test.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
