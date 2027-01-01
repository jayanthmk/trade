#!/usr/bin/env python3
"""MOM portfolios: backtest performance statistics for the Momentum Investing > Performance tab (user, 2026-12-28). INFORMATION ONLY.

Same rule as scripts/mom_rank.py (average Wilder RSI over 63, 126, 252 sessions; monthly; top 20 equal weight; sell below rank 40; orders at the
next session's close) run twice per MOM portfolio, at the MOM portfolio's own capital (mom_rank.SLEEVE_CAPITAL), whole shares, costs 0.1% STT + slippage per side:
  list  today's universe of the MOM portfolio (the lists the user trades from). Flattering: the stocks are index members today (survivorship).
  pit   point-in-time: the universe is chosen by RULE at each month-end from every listed stock by trailing 6-month traded value (no curated list):
        AZ top 200, ND ranks 201-500, MC ranks 501-900. The honest planning figure.
Output: <broker>-live/data/mom_perf.json, read by the page. No order, no broker call.

  python scripts/mom_perf.py --broker az|nd|mc|all [--checkpoints DIR] [--draws 40]
"""
import argparse
import glob
import json
import sys
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mom_rank as MR  # noqa: E402

ROOT = MR.ROOT
STT = 0.001
RF = 0.06                                   # yearly risk-free rate for Sharpe / Sortino
LIST_FEE = {"az": 0.0015, "nd": 0.0025, "mc": 0.0035}
# Point-in-time proxies (user 2026-12-29): AZ = the 200 most traded stocks; ND = the top 13% of the non-F&O, non-ETF stocks by traded value (about the
# depth of the Nifty 500 less F&O); MC = the rest of them. Traded value = trailing 126-session median of close x volume, ranked at every month-end.
ND_SHARE = 0.13
PIT_FEE = {"az": 0.0015, "nd": 0.0035, "mc": 0.0035}
PIT_TITLE = {"az": "the 200 most traded stocks", "nd": f"the top {int(ND_SHARE * 100)}% of non-F&O stocks by traded value (about the Nifty 500 less F&O in depth)",
             "mc": f"the other {100 - int(ND_SHARE * 100)}% of non-F&O stocks by traded value (the everything-else bucket)"}
HOLD, KEEP = MR.RULE["hold"], MR.RULE["sell_below_rank"]


def load_all(raw):
    cl, tv = {}, {}
    files = {}
    for f in sorted(glob.glob(str(Path(raw) / "*_BO.parquet"))):
        files[Path(f).name[:-len("_BO.parquet")]] = f
    for f in sorted(glob.glob(str(Path(raw) / "*_NS.parquet"))):             # the NSE file wins when a stock has both
        files[Path(f).name[:-len("_NS.parquet")]] = f
    for s, f in sorted(files.items()):
        d = pd.read_parquet(f, columns=["Close", "Volume"]).dropna(subset=["Close"])
        d = d[~d.index.duplicated()]
        if len(d) < 260:
            continue
        cl[s] = d["Close"]; tv[s] = d["Close"] * d["Volume"]
    df = pd.concat(cl, axis=1).sort_index()
    TV = pd.concat(tv, axis=1).sort_index().reindex(df.index)
    bad = (df / df.shift(1) - 1).abs() > MR.RULE["bad_move_blank_pct"] / 100
    return df.mask(bad), TV


def rsi_avg(df, periods, warm):
    sc = np.full(df.shape, np.nan)
    for j in range(df.shape[1]):
        c = df.iloc[:, j].dropna()
        if len(c) < warm + 7:
            continue
        s = sum(MR.rsi_wilder(c, n) for n in periods) / len(periods)
        s.iloc[:warm] = np.nan
        sc[df.index.get_indexer(c.index), j] = s.values
    return sc


def month_end_idx(index):
    p = index.to_period("M")
    return set(np.where(p[:-1] != p[1:])[0])


def sim(C, fee, reb, score, n_hold, keep, sel, cap):
    """Monthly rotation. Returns (equity, invested value, closed trades, costs paid, first fill index)."""
    T, S = C.shape
    qty = np.zeros(S, int); cash = cap; eq = np.zeros(T); inv = np.zeros(T); last = np.zeros(S); plan = None
    ent_px = np.zeros(S); ent_t = np.zeros(S, int); trades = []; costs = 0.0; first = None
    for t in range(T):
        lc = np.where(np.isnan(C[t]), last, C[t]); last = lc
        if plan is not None:
            sells, buys = plan; plan = None
            for j in sells:
                if qty[j] > 0 and not np.isnan(C[t, j]):
                    gross = qty[j] * C[t, j]; costs += gross * fee[j]; cash += gross * (1 - fee[j])
                    basis = qty[j] * ent_px[j] * (1 + fee[j]); pnl = gross * (1 - fee[j]) - basis
                    trades.append((ent_t[j], t, j, int(qty[j]), float(ent_px[j]), float(C[t, j]), float(pnl), float(pnl / basis)))
                    qty[j] = 0
            h = qty > 0
            target = (cash + float((qty[h] * lc[h] * (1 - fee[h])).sum())) / n_hold
            for j in buys:
                if qty[j] == 0 and not np.isnan(C[t, j]):
                    q = int(min(target, cash) // (C[t, j] * (1 + fee[j])))
                    if q >= 1:
                        costs += q * C[t, j] * fee[j]; cash -= q * C[t, j] * (1 + fee[j]); qty[j] = q
                        ent_px[j] = C[t, j]; ent_t[j] = t
                        if first is None:
                            first = t
        if t in reb:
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
    return eq, inv, trades, costs, first


def dd_series(e):
    pk = np.maximum.accumulate(e)
    return e / pk - 1


def longest_underwater(dates, e):
    """Longest stretch from a peak to its recovery (or to the last date when still underwater), over every drawdown, not only the deepest three."""
    eps = drawdown_episodes(dates, e, top=10 ** 9)
    if not eps:
        return {"days": 0, "months": 0.0, "peak": None, "recovered": None, "depth_pct": 0.0}
    w = max(eps, key=lambda x: x["days_underwater"])
    return {"days": w["days_underwater"], "months": round(w["days_underwater"] / 30.44, 1), "peak": w["peak"], "recovered": w["recovered"], "depth_pct": w["depth_pct"]}


def drawdown_episodes(dates, e, top=3):
    dd = dd_series(e); eps = []; i = 0; n = len(e)
    while i < n:
        if dd[i] < 0:
            s = i - 1; j = i
            while j < n and dd[j] < 0:
                j += 1
            seg = dd[i:j]; k = i + int(np.argmin(seg))
            eps.append({"peak": str(dates[s].date()), "trough": str(dates[k].date()), "recovered": str(dates[j].date()) if j < n else None,
                        "depth_pct": round(100 * float(dd[k]), 1), "days_to_trough": int((dates[k] - dates[s]).days),
                        "days_underwater": int(((dates[j] if j < n else dates[-1]) - dates[s]).days)})
            i = j
        else:
            i += 1
    eps.sort(key=lambda x: x["depth_pct"])
    return eps[:top]


def cagr(e, dates):
    yrs = (dates[-1] - dates[0]).days / 365.25
    return 100 * ((e[-1] / e[0]) ** (1 / yrs) - 1) if yrs > 0 and e[0] > 0 and e[-1] > 0 else float("nan")


def metrics(dates, e, inv, trades, costs, cap, names):
    """KPI block in the layout of a trading-platform report."""
    yrs = (dates[-1] - dates[0]).days / 365.25
    net = e[-1] - e[0]; netp = 100 * net / e[0]; cg = cagr(e, dates)
    expo = 100 * float(np.mean(inv / np.where(e > 0, e, np.nan)))
    dd = dd_series(e)
    ms = pd.Series(e, index=dates).groupby(dates.to_period("M")).last()
    mr = ms.pct_change().dropna()
    rf_m = (1 + RF) ** (1 / 12) - 1
    ex = mr - rf_m
    sharpe = float(ex.mean() / ex.std() * np.sqrt(12)) if ex.std() > 0 else float("nan")
    dn = np.sqrt(np.mean(np.minimum(ex, 0) ** 2))
    sortino = float(ex.mean() / dn * np.sqrt(12)) if dn > 0 else float("nan")
    yr = ms.groupby(ms.index.year).last()
    first_val = pd.Series([e[0]], index=[yr.index[0] - 1]) if False else None
    yearly = []
    prev = e[0]
    for y, v in yr.items():
        yearly.append({"year": int(y), "return_pct": round(100 * (v / prev - 1), 1), "partial": bool(y == dates[0].year or y == dates[-1].year)})
        prev = v
    pnl = np.array([t[6] for t in trades]); pct = np.array([100 * t[7] for t in trades]); bars = np.array([t[1] - t[0] for t in trades])
    def block(mask):
        if mask.sum() == 0:
            return None
        order = np.argsort([t[1] for t in trades])
        sign = mask[order]
        run = best = 0
        for v in sign:
            run = run + 1 if v else 0; best = max(best, run)
        k = int(np.argmax(np.where(mask, pnl, -np.inf))) if pnl[mask].max() > 0 else int(np.argmin(np.where(mask, pnl, np.inf)))
        big = int(np.argmax(np.abs(np.where(mask, pnl, 0))))
        return {"count": int(mask.sum()), "share_pct": round(100 * mask.sum() / len(pnl), 2), "total_rs": round(float(pnl[mask].sum())),
                "avg_rs": round(float(pnl[mask].mean())), "avg_pct": round(float(pct[mask].mean()), 2), "avg_bars": round(float(bars[mask].mean()), 1),
                "max_consecutive": best, "largest_rs": round(float(pnl[big])), "largest_name": names[trades[big][2]], "largest_pct": round(float(pct[big]), 1),
                "largest_bars": int(bars[big])}
    win, los = block(pnl > 0), block(pnl <= 0)
    gp = float(pnl[pnl > 0].sum()); gl = float(-pnl[pnl <= 0].sum())
    allt = {"count": len(pnl), "avg_rs": round(float(pnl.mean())), "avg_pct": round(float(pct.mean()), 2), "avg_bars": round(float(bars.mean()), 1),
            "median_pct": round(float(np.median(pct)), 2), "profit_factor": round(gp / gl, 2) if gl > 0 else None,
            "payoff": round(abs(win["avg_pct"] / los["avg_pct"]), 2) if win and los and los["avg_pct"] else None,
            "per_year": round(len(pnl) / yrs, 1)}
    return {
        "start": str(dates[0].date()), "end": str(dates[-1].date()), "years": round(yrs, 1),
        "initial_capital": round(float(e[0])), "ending_capital": round(float(e[-1])), "net_profit": round(float(net)), "net_profit_pct": round(netp, 1),
        "exposure_pct": round(expo, 1), "cagr_pct": round(cg, 1), "risk_adj_cagr_pct": round(cg / (expo / 100), 1) if expo > 0 else None,
        "net_risk_adj_pct": round(netp / (expo / 100), 1) if expo > 0 else None, "costs_rs": round(costs),
        "max_dd_pct": round(100 * float(dd.min()), 1), "calmar": round(cg / abs(100 * float(dd.min())), 2) if dd.min() < 0 else None,
        "sharpe": round(sharpe, 2), "sortino": round(sortino, 2), "volatility_pct": round(100 * float(mr.std() * np.sqrt(12)), 1),
        "months": int(len(mr)), "positive_months_pct": round(100 * float((mr > 0).mean()), 1), "best_month_pct": round(100 * float(mr.max()), 1),
        "worst_month_pct": round(100 * float(mr.min()), 1), "yearly": yearly,
        "all_trades": allt, "winners": win, "losers": los,
        "drawdowns": drawdown_episodes(dates, e),
        "longest_underwater": longest_underwater(dates, e),
    }, ms, mr


def scenario(key, title, desc, df, C, fee, reb, score, sel, cap, names, draws, bench_sel, extra_scores, min_bars=None):
    eq, inv, trades, costs, first = sim(C, fee, reb, score, HOLD, KEEP, sel, cap)
    if first is None:
        return None
    s0 = max(first - 1, 0)
    dates = df.index[s0:]
    m, ms, mr = metrics(dates, eq[s0:], inv[s0:], trades, costs, cap, names)
    # equal-weight benchmark of the same universe (daily rebalanced, before costs)
    R = C[1:] / C[:-1] - 1
    selm = (bench_sel[1:] if bench_sel.ndim == 2 else np.broadcast_to(bench_sel, R.shape)) & ~np.isnan(R)
    r = np.where(selm, R, np.nan)
    with np.errstate(all="ignore"):
        br = np.nanmean(r, axis=1)
    br = np.nan_to_num(br)
    be = np.concatenate([[1.0], np.cumprod(1 + br)])[s0:]
    be = cap * be / be[0]
    bcg = cagr(be, dates); bdd = 100 * float(dd_series(be).min())
    m["benchmark"] = {"label": "Equal-weight universe, daily rebalanced, before costs", "cagr_pct": round(bcg, 1), "max_dd_pct": round(bdd, 1),
                      "edge_cagr_pts": round(m["cagr_pct"] - bcg, 1)}
    # halves and rolling windows
    mid = dates[len(dates) // 2]; i2 = int(np.searchsorted(dates, mid))
    e = eq[s0:]
    m["halves"] = [{"label": f"{dates[0].date()} to {dates[i2].date()}", "cagr_pct": round(cagr(e[:i2 + 1], dates[:i2 + 1]), 1), "max_dd_pct": round(100 * float(dd_series(e[:i2 + 1]).min()), 1)},
                   {"label": f"{dates[i2].date()} to {dates[-1].date()}", "cagr_pct": round(cagr(e[i2:], dates[i2:]), 1), "max_dd_pct": round(100 * float(dd_series(e[i2:]).min()), 1)}]
    # rolling 3-year CAGR range (month-end)
    mv = ms.values; roll = [100 * ((mv[i + 36] / mv[i]) ** (1 / 3) - 1) for i in range(len(mv) - 36)] if len(mv) > 40 else []
    m["rolling_3y"] = {"min_pct": round(min(roll), 1), "median_pct": round(float(np.median(roll)), 1), "max_pct": round(max(roll), 1),
                       "negative_share_pct": round(100 * float(np.mean(np.array(roll) < 0)), 1)} if roll else None
    # random-ranking null
    T, S = C.shape; cg = []
    bars = np.cumsum(~np.isnan(C), axis=0)
    for sd in range(draws):
        rr = np.random.default_rng(sd).random((T, S)); rr[bars < (MR.RULE["min_closes"] if min_bars is None else min_bars)] = np.nan
        e2, _, _, _, f2 = sim(C, fee, reb, rr, HOLD, KEEP, sel, cap)
        if f2 is not None:
            cg.append(cagr(e2[f2:], df.index[f2:]))
    cg = np.array(cg)
    m["random_null"] = {"draws": int(len(cg)), "median_cagr_pct": round(float(np.median(cg)), 1), "p90_cagr_pct": round(float(np.percentile(cg, 90)), 1),
                        "max_cagr_pct": round(float(cg.max()), 1), "beaten_pct": round(100 * float((m["cagr_pct"] > cg).mean()), 1)}
    # parameter neighbourhood and score variants
    grid = []
    for h, k in [(15, 30), (15, 40), (20, 20), (20, 30), (20, 40), (20, 60), (25, 40), (25, 50), (30, 60)]:
        e2, _, t2, _, f2 = sim(C, fee, reb, score, h, k, sel, cap)
        d2 = df.index[f2:]
        grid.append({"hold": h, "sell_below": k, "cagr_pct": round(cagr(e2[f2:], d2), 1), "max_dd_pct": round(100 * float(dd_series(e2[f2:]).min()), 1), "rule": (h, k) == (HOLD, KEEP)})
    m["grid"] = grid
    sv = []
    for lab, sc in extra_scores:
        e2, _, _, _, f2 = sim(C, fee, reb, sc, HOLD, KEEP, sel, cap)
        d2 = df.index[f2:]
        sv.append({"label": lab, "cagr_pct": round(cagr(e2[f2:], d2), 1), "max_dd_pct": round(100 * float(dd_series(e2[f2:]).min()), 1)})
    m["score_variants"] = sv
    # chart series (month-end, rebased to the MOM capital)
    bs = pd.Series(be, index=dates).groupby(dates.to_period("M")).last()
    dds = pd.Series(100 * dd_series(e), index=dates).groupby(dates.to_period("M")).min()
    m["series"] = {"months": [str(p) for p in ms.index], "equity": [round(float(v)) for v in ms.values], "benchmark": [round(float(v)) for v in bs.values],
                   "drawdown_pct": [round(float(v), 1) for v in dds.values]}
    m["monthly_returns"] = {str(p): round(100 * float(v), 1) for p, v in mr.items()}
    m["key"], m["title"], m["universe"], m["slippage_pct"] = key, title, desc, round(100 * (fee[0] - STT), 2)
    return m


def run(broker, raw, df, TV, C, bars, scores, liq_rank, LIQ, pool_pct, draws):
    cap = MR.SLEEVE_CAPITAL[broker]
    syms, desc = MR.universe(broker, raw)
    col = {s: i for i, s in enumerate(df.columns)}
    in_list = np.array([s in set(syms) for s in df.columns])
    T, S = C.shape
    reb = month_end_idx(df.index) - {T - 1}
    out = {"info_only": True, "generated_at": datetime.now(MR.IST).isoformat(timespec="seconds"), "broker": broker, "as_of": str(df.index[-1].date()),
           "capital": cap, "rule": MR.RULE, "costs": "0.1% STT per side plus slippage per side; no brokerage or depository charges", "scenarios": []}
    extra = [("RSI 1, 3, 6 months", scores["short"]), ("12-month return skipping the last month", scores["ret"])]
    names = list(df.columns)
    fee = np.full(S, STT + LIST_FEE[broker])
    in_liq = in_list[None, :] & LIQ                                   # the liquidity rule: rank, skip stocks under Rs 1 Cr a day, count liquid stocks only
    sc = scenario("list", "Backtest on today's list", f"{desc}; {int(in_list.sum())} stocks with enough history; Rs 1 Cr a day liquidity rule", df, C, fee, reb, scores["rule"], in_liq, cap, names, draws, in_liq, extra)
    if sc:
        out["scenarios"].append(sc)
    if broker == "az":
        sel = (liq_rank < 200) & LIQ
    elif broker == "nd":
        sel = (pool_pct > 1 - ND_SHARE) & LIQ
    else:
        sel = (pool_pct <= 1 - ND_SHARE) & ~np.isnan(pool_pct) & LIQ
    fee2 = np.full(S, STT + PIT_FEE[broker])
    sp = scenario("pit", "Point-in-time, no curated list", f"The universe is picked by rule at each month-end: {PIT_TITLE[broker]} (trailing 6-month median traded value); Rs 1 Cr a day liquidity rule", df, C, fee2, reb, scores["rule"], sel, cap, names, draws, sel, extra)
    if sp:
        out["scenarios"].append(sp)
    (ROOT / f"{broker}-live" / "data" / "mom_perf.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--broker", choices=list(MR.BROKERS) + ["all"], required=True)
    ap.add_argument("--checkpoints")
    ap.add_argument("--draws", type=int, default=40)
    a = ap.parse_args()
    raw = Path(a.checkpoints) if a.checkpoints else MR.sync_checkpoints(ROOT / "tmp" / "backtester_checkpoints")
    print("loading prices ...", flush=True)
    df, TV = load_all(raw)
    C = df.values; T, S = C.shape; bars = df.notna().cumsum().values
    print(f"{S} stocks, {T} sessions, {df.index[0].date()} to {df.index[-1].date()}", flush=True)
    liq = TV.rolling(126, min_periods=100).median().values
    liq_rank = np.full((T, S), 10 ** 9)
    for t in range(T):
        row = liq[t]; ok = ~np.isnan(row)
        if ok.sum() > 50:
            o = np.argsort(-row[ok]); rr = np.empty(ok.sum()); rr[o] = np.arange(ok.sum()); liq_rank[t, ok] = rr
    LIQ = (TV.rolling(60, min_periods=30).median().values >= MR.LIQ_MIN_CR * 1e7)      # known at each month-end close
    fno = set(MR.fno_live()["symbols"])
    pool = np.array([(s not in fno) and not MR.is_etf(s) for s in df.columns])
    tvm = TV.rolling(126, min_periods=60).median().values.copy(); tvm[:, ~pool] = np.nan
    pool_pct = pd.DataFrame(tvm).rank(axis=1, pct=True).values
    MINC = MR.RULE["min_closes"]                                  # every score variant uses the same eligibility (user 2026-12-29: 504 closes)
    ret = np.full((T, S), np.nan); ret[252:] = C[231:T - 21] / C[:T - 252] - 1; ret[bars < MINC] = np.nan
    short = rsi_avg(df, (21, 63, 126), 127); short[bars < MINC] = np.nan
    scores = {"rule": rsi_avg(df, MR.PERIODS, MINC), "short": short, "ret": ret}
    for b in (MR.BROKERS if a.broker == "all" else [a.broker]):
        o = run(b, raw, df, TV, C, bars, scores, liq_rank, LIQ, pool_pct, a.draws)
        for s in o["scenarios"]:
            print(f"{b.upper()} {s['key']:4s} CAGR {s['cagr_pct']}%  maxDD {s['max_dd_pct']}%  trades {s['all_trades']['count']}  win {s['winners']['share_pct']}%  "
                  f"bench {s['benchmark']['cagr_pct']}%  random median {s['random_null']['median_cagr_pct']}%  {s['start']} to {s['end']}", flush=True)


if __name__ == "__main__":
    main()
