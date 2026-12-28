#!/usr/bin/env python3
"""MC workspace: backtest of the 200/50 EMA strategy (user, 2026-12-28) on the 396-stock universe, one stock at a time.

Rules replayed per stock on daily closes, no look-ahead, fills at the signal day's close:
  * signal  = close crosses above the 50 EMA (yesterday at or below it) AND close above the 200 EMA;
  * Unit 1  = buy N shares on a signal when flat (N = max(1, floor(FIRST_RS / close)));
  * add     = buy N shares again on a later signal when units < 3 (so at most 3 buys), close above average cost,
              profit under 25%, and at least 7 sessions since the last fill;
  * exit    = whole position on two closes below the 200 EMA, or a Friday close below the 200 EMA, or (MICRO only)
              close <= 0.80 x average cost; variant "trail": once the close has been more than 25% above average cost
              (latched), also a close below the 50 EMA;
  * after an exit a new Unit 1 needs a signal whose "yesterday" is after the exit day (one full session below first).
Costs per side: 0.1% STT + slippage 0.15% (MID) / 0.35% (MICRO). Open positions are marked to the last close.
Stocks are independent (no sleeve cap); today's list, so survivorship bias applies. Information only.

    python mc-live/scripts/backtest_ema.py --checkpoints <dir with *_NS.parquet> [--first-rs 10000]
"""
import argparse, json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
UNIVERSE = ROOT / "data" / "mc_universe_400.json"
ALIAS = {"ICICILIFE": "ICICIPRULI"}
SLIP = {"MID": 0.0015, "MICRO": 0.0035}
STT = 0.001
GAP, MAXBUYS, ADD_PROFIT_CAP, TRAIL_ARM, FLOOR = 7, 3, 0.25, 0.25, 0.80


def run_stock(df, bucket, trail, first_rs, p50=False):
    c = df["Close"].astype(float).values
    n = len(c)
    s = pd.Series(c)
    e50 = s.ewm(span=50, adjust=False).mean().values
    e200 = s.ewm(span=200, adjust=False).mean().values
    dow = df.index.dayofweek.values
    fee = STT + SLIP[bucket]
    qty = 0; cost = 0.0; buys = 0; last_fill = -99; below200 = 0; armed = False; exit_day = -99
    realised = 0.0; trades = []; first_day = None; cash_in = 0.0
    inv = np.zeros(n); pnl = np.zeros(n)
    for i in range(n):
        if i >= 200:
            cross = c[i] > e50[i] and c[i - 1] <= e50[i - 1] and c[i] > e200[i]
            if qty > 0:
                avg = cost / qty
                below200 = below200 + 1 if c[i] < e200[i] else 0
                if c[i] > avg * (1 + TRAIL_ARM):
                    armed = True
                if p50:
                    ex = c[i] < e50[i] and qty * c[i] * (1 - fee) > cost
                else:
                    ex = below200 >= 2 or (dow[i] == 4 and c[i] < e200[i])
                    if bucket == "MICRO" and c[i] <= avg * FLOOR:
                        ex = True
                    if trail and armed and c[i] < e50[i]:
                        ex = True
                if ex:
                    proceeds = qty * c[i] * (1 - fee)
                    p = proceeds - cost
                    realised += p
                    trades.append({"pnl": p, "cost": cost, "days": i - first_day, "buys": buys, "exit": str(df.index[i].date())})
                    qty = 0; cost = 0.0; buys = 0; armed = False; below200 = 0; exit_day = i
                elif cross and buys < MAXBUYS and c[i] > avg and c[i] / avg - 1 < ADD_PROFIT_CAP and i - last_fill >= GAP:
                    cost += unit1 * c[i] * (1 + fee); qty += unit1; buys += 1; last_fill = i
            elif cross and (i - 1) > exit_day:
                unit1 = max(1, int(first_rs // c[i]))
                cost = unit1 * c[i] * (1 + fee); qty = unit1; buys = 1; last_fill = i; first_day = i
                below200 = 0; armed = False
        inv[i] = cost if qty else 0.0
        pnl[i] = realised + (qty * c[i] * (1 - fee) - cost if qty else 0.0)
    if qty:
        p = qty * c[-1] * (1 - fee) - cost
        trades.append({"pnl": p, "cost": cost, "days": n - 1 - first_day, "buys": buys, "open": True, "exit": str(df.index[-1].date())})
    return df.index, inv, pnl, trades


def summarise(idx_all, inv_tot, pnl_tot, trades, label):
    cl = [t for t in trades if not t.get("open")]
    pnl = np.array([t["pnl"] for t in cl]); cst = np.array([t["cost"] for t in cl])
    ret = pnl / cst
    gp, gl = pnl[pnl > 0].sum(), -pnl[pnl < 0].sum()
    years = (idx_all[-1] - idx_all[0]).days / 365.25
    live = inv_tot > 0
    avg_dep = inv_tot[live].mean()
    peak_dep = inv_tot.max()
    dd = (np.maximum.accumulate(pnl_tot) - pnl_tot).max()
    return {
        "variant": label, "closed_trades": len(cl), "open_now": len(trades) - len(cl),
        "win_rate_pct": round(100 * (pnl > 0).mean(), 1), "avg_ret_pct": round(100 * ret.mean(), 1),
        "median_ret_pct": round(100 * np.median(ret), 1), "profit_factor": round(gp / gl, 2) if gl else None,
        "avg_days_held": round(np.mean([t["days"] for t in cl])), "avg_buys": round(np.mean([t["buys"] for t in cl]), 2),
        "total_pnl_rs": round(float(pnl_tot[-1])), "avg_deployed_rs": round(float(avg_dep)), "peak_deployed_rs": round(float(peak_dep)),
        "ret_on_avg_deployed_pct_pa": round(100 * pnl_tot[-1] / avg_dep / years, 1),
        "max_dd_rs": round(float(dd)), "max_dd_pct_of_peak_deployed": round(100 * dd / peak_dep, 1),
        "top20_share_of_gross_profit_pct": round(100 * np.sort(pnl)[::-1][:20].sum() / gp),
        "pnl_without_top20_rs": round(float(pnl.sum() - np.sort(pnl)[::-1][:20].sum())),
        "pnl_by_exit_year_rs": {y: round(float(sum(t["pnl"] for t in cl if t["exit"][:4] == y))) for y in sorted({t["exit"][:4] for t in cl})},
        "best_trade_ret_pct": round(100 * ret.max()), "worst_trade_ret_pct": round(100 * ret.min()),
    }


def supertrend_dir(df, n=10, m=3.0):
    """Supertrend(10,3), Wilder ATR: +1 green, -1 red (same construction as swing-backtest/stop_reentry_study.py)."""
    h, l, c = df["High"].astype(float), df["Low"].astype(float), df["Close"].astype(float)
    pc = c.shift(1)
    tr = pd.concat([h - l, (h - pc).abs(), (l - pc).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1.0 / n, adjust=False).mean()
    hl2 = (h + l) / 2
    ub, lb, cv = (hl2 + m * atr).values, (hl2 - m * atr).values, c.values
    fu, fl = ub.copy(), lb.copy()
    dirn = np.ones(len(c))
    for i in range(1, len(c)):
        fu[i] = ub[i] if (ub[i] < fu[i - 1] or cv[i - 1] > fu[i - 1]) else fu[i - 1]
        fl[i] = lb[i] if (lb[i] > fl[i - 1] or cv[i - 1] < fl[i - 1]) else fl[i - 1]
        dirn[i] = (-1 if cv[i] < fl[i] else 1) if dirn[i - 1] == 1 else (1 if cv[i] > fu[i] else -1)
    return pd.Series(dirn, df.index)


def prep(df):
    c = df["Close"].astype(float)
    return c, c.ewm(span=50, adjust=False).mean(), c.ewm(span=200, adjust=False).mean()


def run_sleeve(stocks, sleeve, first_rs, trail, seed, p50=False, tstop=0, x200=False, st=False, nd252=False):
    """All stocks share one sleeve: exits first, then the day's signals in a seeded random order, each bought only if
    cash at the start of the day covers it (no queue, no borrowing). Sale proceeds are usable from the next day."""
    rng = np.random.default_rng(seed)
    days = pd.DatetimeIndex(sorted(set().union(*[set(s["df"].index) for s in stocks])))
    T, S = len(days), len(stocks)
    C = np.full((T, S), np.nan); E50 = C.copy(); E200 = C.copy()
    bars = np.zeros((T, S), int); D = np.full((T, S), np.nan); M252 = np.full((T, S), np.nan)
    for j, s in enumerate(stocks):
        c, e50, e200 = prep(s["df"])
        ix = days.get_indexer(c.index)
        C[ix, j] = c.values; E50[ix, j] = e50.values; E200[ix, j] = e200.values
        bars[ix, j] = np.arange(1, len(c) + 1)
        if st:
            D[ix, j] = supertrend_dir(s["df"]).values
            M252[ix, j] = c.shift(1).rolling(252).max().values
    dow = days.dayofweek.values
    fee = np.array([STT + SLIP[s["bucket"]] for s in stocks])
    micro = np.array([s["bucket"] == "MICRO" for s in stocks])
    qty = np.zeros(S, int); cost = np.zeros(S); buys = np.zeros(S, int); last = np.full(S, -99); b200 = np.zeros(S, int)
    pk = np.zeros(S); armed = np.zeros(S, bool); exit_t = np.full(S, -99); first_t = np.zeros(S, int); u1 = np.zeros(S, int)
    cash = float(sleeve); realised = 0.0; trades = []; eq = np.zeros(T); dep = np.zeros(T); skipped = 0; taken = 0
    last_c = np.zeros(S)
    for t in range(T):
        proceeds_today = 0.0
        sig = []
        for j in range(S):
            c = C[t, j]
            if np.isnan(c) or bars[t, j] <= 200:
                continue
            last_c[j] = c
            if x200:   # simple 200 EMA cross: buy on the close that crosses above it, sell on the close that crosses below it; no adds, no floor
                pc = C[t - 1, j] if t > 0 else np.nan
                cross = (not np.isnan(pc)) and c > E200[t, j] and pc <= E200[t - 1, j]
                down = (not np.isnan(pc)) and c < E200[t, j] and pc >= E200[t - 1, j]
                if st:   # Supertrend(10,3): buy the close it turns green, sell the close it turns red
                    cross = (not np.isnan(pc)) and D[t, j] == 1 and D[t - 1, j] == -1
                    down = (not np.isnan(pc)) and D[t, j] == -1 and D[t - 1, j] == 1
                    if nd252:   # ND rule: a close above the prior 252-session closing high while Supertrend is green; exit while it is red
                        cross = D[t, j] == 1 and c > M252[t, j]
                        down = D[t, j] == -1
            else:
                cross = c > E50[t, j] and C[t - 1, j] <= E50[t - 1, j] and c > E200[t, j] if t > 0 and not np.isnan(C[t - 1, j]) else False
            if qty[j] > 0:
                avg = cost[j] / qty[j]
                pk[j] = max(pk[j], c)
                b200[j] = b200[j] + 1 if c < E200[t, j] else 0
                if c > avg * (1 + TRAIL_ARM):
                    armed[j] = True
                if x200:
                    ex = down
                elif p50:   # no 200 EMA exit, no floor: sell the whole position only on a close below the 50 EMA while the sale books a profit after costs
                    net = qty[j] * c * (1 - fee[j])
                    ex = (c < E50[t, j] and net > cost[j]) or (tstop and t - first_t[j] >= tstop and net <= cost[j])   # time stop: held tstop sessions since the first buy and still not in profit
                else:
                    ex = b200[j] >= 2 or (dow[t] == 4 and c < E200[t, j]) or (micro[j] and c <= avg * FLOOR) or (trail and armed[j] and c < E50[t, j])
                if ex:
                    pr = qty[j] * c * (1 - fee[j])
                    proceeds_today += pr; realised += pr - cost[j]
                    trades.append({"pnl": pr - cost[j], "cost": cost[j], "days": t - first_t[j], "buys": int(buys[j]), "exit": str(days[t].date()), "bucket": stocks[j]["bucket"], "peak_ret": pk[j] / (cost[j] / qty[j]) - 1, "end_ret": pr / cost[j] - 1})
                    qty[j] = 0; cost[j] = 0; buys[j] = 0; armed[j] = False; b200[j] = 0; exit_t[j] = t
                elif (not x200) and cross and buys[j] < MAXBUYS and c > avg and c / avg - 1 < ADD_PROFIT_CAP and t - last[j] >= GAP:
                    sig.append((j, "add"))
            elif cross and t - 1 > exit_t[j]:
                sig.append((j, "new"))
        rng.shuffle(sig)
        for j, kind in sig:
            c = C[t, j]
            q = max(1, int(first_rs // c)) if kind == "new" else u1[j]
            need = q * c * (1 + fee[j])
            if need > cash:
                skipped += 1; continue
            cash -= need; cost[j] += need; qty[j] += q; buys[j] += 1; last[j] = t; taken += 1
            if kind == "new":
                pk[j] = c;                 u1[j] = q; first_t[j] = t; armed[j] = False; b200[j] = 0
        cash += proceeds_today
        held = qty > 0
        lc = np.where(np.isnan(C[t]), last_c, C[t])
        mtm = float((qty[held] * lc[held] * (1 - fee[held])).sum())
        eq[t] = cash + mtm; dep[t] = cost[held].sum()
    for j in np.where(qty > 0)[0]:
        trades.append({"pnl": qty[j] * last_c[j] * (1 - fee[j]) - cost[j], "cost": cost[j], "days": T - 1 - first_t[j], "buys": int(buys[j]), "open": True, "exit": str(days[-1].date()), "bucket": stocks[j]["bucket"]})
    years = (days[-1] - days[0]).days / 365.25
    cl = [x for x in trades if not x.get("open")]
    pnl = np.array([x["pnl"] for x in cl]); gp = pnl[pnl > 0].sum(); gl = -pnl[pnl < 0].sum()
    peak = np.maximum.accumulate(eq)
    giveback = [(x["peak_ret"], x["end_ret"]) for x in cl if "peak_ret" in x]
    return {
        "_giveback": giveback,
        "end_equity_rs": round(float(eq[-1])), "cagr_pct": round(100 * ((eq[-1] / sleeve) ** (1 / years) - 1), 1),
        "max_dd_pct": round(100 * ((peak - eq) / peak).max(), 1), "closed_trades": len(cl), "open_now": len(trades) - len(cl),
        "win_rate_pct": round(100 * (pnl > 0).mean(), 1), "avg_ret_pct": round(100 * (pnl / np.array([x["cost"] for x in cl])).mean(), 1),
        "profit_factor": round(gp / gl, 2), "avg_days_held": round(np.mean([x["days"] for x in cl])),
        "avg_invested_pct_of_sleeve": round(100 * dep.mean() / sleeve, 1), "peak_invested_pct": round(100 * dep.max() / sleeve, 1),
        "signals_taken": taken, "signals_skipped_no_cash": skipped,
        "open_cost_pct_of_equity_end": round(100 * sum(x["cost"] for x in trades if x.get("open")) / eq[-1], 1),
        "open_pnl_rs": round(float(sum(x["pnl"] for x in trades if x.get("open")))),
        "open_losers": sum(1 for x in trades if x.get("open") and x["pnl"] < 0),
        "open_median_days": int(np.median([x["days"] for x in trades if x.get("open")])) if any(x.get("open") for x in trades) else 0,
        "pnl_by_exit_year_rs": {y: round(float(sum(x["pnl"] for x in cl if x["exit"][:4] == y))) for y in sorted({x["exit"][:4] for x in cl})},
    }


def run_rotation(stocks, sleeve, n_hold, keep_rank, weekly=False, ema_filter=True):
    """Monthly relative-strength rotation: rank by 12-1 month return among stocks above their 200 EMA; orders decided on the
    month-end close execute at the next session's close. Sell a holding when it drops below rank keep_rank or under its 200 EMA;
    refill empty slots from the top of the ranking at equity / n_hold each. Costs as elsewhere."""
    days = pd.DatetimeIndex(sorted(set().union(*[set(s["df"].index) for s in stocks])))
    T, S = len(days), len(stocks)
    C = np.full((T, S), np.nan); E200 = C.copy(); bars = np.zeros((T, S), int)
    for j, s in enumerate(stocks):
        c, _, e200 = prep(s["df"])
        ix = days.get_indexer(c.index)
        C[ix, j] = c.values; E200[ix, j] = e200.values; bars[ix, j] = np.arange(1, len(c) + 1)
    fee = np.array([STT + SLIP[s["bucket"]] for s in stocks])
    month_end = set(np.where(pd.Series(days.to_period("M")).ne(pd.Series(days.to_period("M")).shift(-1)).values)[0]) - {T - 1}
    if weekly:
        iso = days.isocalendar(); wk = (iso.year.astype('int64') * 100 + iso.week.astype('int64')).values
        month_end = set(np.where(wk[:-1] != wk[1:])[0])
    qty = np.zeros(S, int); cost = np.zeros(S); first_t = np.zeros(S, int); last_c = np.zeros(S)
    cash = float(sleeve); trades = []; eq = np.zeros(T); dep = np.zeros(T); plan = None; turnover = 0.0
    for t in range(T):
        lc = np.where(np.isnan(C[t]), last_c, C[t]); last_c = lc
        if plan is not None:
            sells, buys_ = plan; plan = None
            for j in sells:
                if qty[j] > 0 and not np.isnan(C[t, j]):
                    pr = qty[j] * C[t, j] * (1 - fee[j]); cash += pr; turnover += pr
                    trades.append({"pnl": pr - cost[j], "cost": cost[j], "days": t - first_t[j], "exit": str(days[t].date())})
                    qty[j] = 0; cost[j] = 0
            held = qty > 0
            equity = cash + float((qty[held] * lc[held] * (1 - fee[held])).sum())
            target = equity / n_hold
            for j in buys_:
                if qty[j] == 0 and not np.isnan(C[t, j]):
                    q = int(min(target, cash) // (C[t, j] * (1 + fee[j])))
                    if q >= 1:
                        need = q * C[t, j] * (1 + fee[j]); cash -= need; turnover += need
                        qty[j] = q; cost[j] = need; first_t[j] = t
        if t in month_end:
            elig = []
            for j in range(S):
                if bars[t, j] >= 253 and not np.isnan(C[t, j]) and not np.isnan(C[t - 21, j]) and not np.isnan(C[t - 252, j]):
                    elig.append((C[t - 21, j] / C[t - 252, j] - 1, j, (C[t, j] > E200[t, j]) or not ema_filter))
            ranked = [j for m, j, ok in sorted(elig, reverse=True) if ok]
            rank = {j: i for i, j in enumerate(ranked)}
            sells = [j for j in range(S) if qty[j] > 0 and (j not in rank or rank[j] >= keep_rank)]
            keep = [j for j in range(S) if qty[j] > 0 and j not in sells]
            free = n_hold - len(keep)
            buys_ = [j for j in ranked if qty[j] == 0][:max(free, 0)]
            plan = (sells, buys_)
        held = qty > 0
        eq[t] = cash + float((qty[held] * lc[held] * (1 - fee[held])).sum()); dep[t] = cost[held].sum()
    open_ = [{"pnl": qty[j] * last_c[j] * (1 - fee[j]) - cost[j], "cost": cost[j], "days": T - 1 - first_t[j]} for j in np.where(qty > 0)[0]]
    years = (days[-1] - days[0]).days / 365.25
    pnl = np.array([x["pnl"] for x in trades]); gp = pnl[pnl > 0].sum(); gl = -pnl[pnl < 0].sum()
    peak = np.maximum.accumulate(eq)
    return {"cagr_pct": round(100 * ((eq[-1] / sleeve) ** (1 / years) - 1), 1), "max_dd_pct": round(100 * ((peak - eq) / peak).max(), 1),
            "end_equity_rs": round(float(eq[-1])), "closed_trades": len(trades), "win_rate_pct": round(100 * (pnl > 0).mean(), 1),
            "avg_ret_pct": round(100 * (pnl / np.array([x["cost"] for x in trades])).mean(), 1), "profit_factor": round(gp / gl, 2),
            "avg_days_held": round(np.mean([x["days"] for x in trades])), "avg_invested_pct_of_equity": round(100 * float(np.mean(dep[dep > 0] / eq[dep > 0])), 1),
            "annual_turnover_pct_of_equity": round(100 * turnover / np.mean(eq) / years), "open_now": len(open_),
            "pnl_by_exit_year_rs": {y: round(float(sum(x["pnl"] for x in trades if x["exit"][:4] == y))) for y in sorted({x["exit"][:4] for x in trades})}}


def rsi_wilder_n(c, n):
    d = c.diff()
    up = d.clip(lower=0).ewm(alpha=1.0 / n, adjust=False).mean()
    dn = (-d.clip(upper=0)).ewm(alpha=1.0 / n, adjust=False).mean()
    return 100 - 100 / (1 + up / dn.replace(0, np.nan))


def run_rsi_rotation(stocks, sleeve, n_hold=20, periods=(63, 126, 252), keep_rank=None, monthly=False):
    """User rule (2026-12-28): score = average of Wilder RSI over 3, 6 and 12 months (63 / 126 / 252 sessions); rank all stocks on each
    week's last close; hold the top n_hold; a holding that is not in the top n_hold (or keep_rank, if given) is sold and replaced by the
    best-ranked name not held. Orders execute at the next session's close. Equal weight = equity / n_hold at each buy."""
    days = pd.DatetimeIndex(sorted(set().union(*[set(s["df"].index) for s in stocks])))
    T, S = len(days), len(stocks)
    C = np.full((T, S), np.nan); SC = C.copy(); bars = np.zeros((T, S), int)
    for j, s in enumerate(stocks):
        c = s["df"]["Close"].astype(float)
        sc = sum(rsi_wilder_n(c, n) for n in periods) / len(periods)
        ix = days.get_indexer(c.index)
        C[ix, j] = c.values; SC[ix, j] = sc.values; bars[ix, j] = np.arange(1, len(c) + 1)
    fee = np.array([STT + SLIP[s["bucket"]] for s in stocks])
    iso = days.isocalendar()
    wk = (iso.year.astype('int64') * 100 + iso.week.astype('int64')).values
    week_end = set(np.where(wk[:-1] != wk[1:])[0])
    if monthly:
        mo = (iso.year.astype('int64') * 100 + days.month.values).values if hasattr(iso.year.astype('int64') * 100 + days.month.values, 'values') else (iso.year.astype('int64').values * 100 + days.month.values)
        week_end = set(np.where(mo[:-1] != mo[1:])[0])
    qty = np.zeros(S, int); cost = np.zeros(S); first_t = np.zeros(S, int); last_c = np.zeros(S)
    cash = float(sleeve); trades = []; eq = np.zeros(T); dep = np.zeros(T); plan = None; turnover = 0.0; swaps = 0
    for t in range(T):
        lc = np.where(np.isnan(C[t]), last_c, C[t]); last_c = lc
        if plan is not None:
            sells, buys_ = plan; plan = None
            for j in sells:
                if qty[j] > 0 and not np.isnan(C[t, j]):
                    pr = qty[j] * C[t, j] * (1 - fee[j]); cash += pr; turnover += pr; swaps += 1
                    trades.append({"pnl": pr - cost[j], "cost": cost[j], "days": t - first_t[j], "exit": str(days[t].date())})
                    qty[j] = 0; cost[j] = 0
            held = qty > 0
            target = (cash + float((qty[held] * lc[held] * (1 - fee[held])).sum())) / n_hold
            for j in buys_:
                if qty[j] == 0 and not np.isnan(C[t, j]):
                    q = int(min(target, cash) // (C[t, j] * (1 + fee[j])))
                    if q >= 1:
                        need = q * C[t, j] * (1 + fee[j]); cash -= need; turnover += need
                        qty[j] = q; cost[j] = need; first_t[j] = t
        if t in week_end:
            elig = [(SC[t, j], j) for j in range(S) if bars[t, j] >= 253 and not np.isnan(C[t, j]) and not np.isnan(SC[t, j])]
            ranked = [j for _, j in sorted(elig, reverse=True)]
            rank = {j: i for i, j in enumerate(ranked)}
            lim = keep_rank or n_hold
            sells = [j for j in range(S) if qty[j] > 0 and (j not in rank or rank[j] >= lim)]
            held_after = [j for j in range(S) if qty[j] > 0 and j not in sells]
            buys_ = [j for j in ranked[:n_hold] if qty[j] == 0][:max(n_hold - len(held_after), 0)]
            plan = (sells, buys_)
        held = qty > 0
        eq[t] = cash + float((qty[held] * lc[held] * (1 - fee[held])).sum()); dep[t] = cost[held].sum()
    years = (days[-1] - days[0]).days / 365.25
    pnl = np.array([x["pnl"] for x in trades]); gp = pnl[pnl > 0].sum(); gl = -pnl[pnl < 0].sum()
    peak = np.maximum.accumulate(eq)
    open_ = int((qty > 0).sum())
    return {"cagr_pct": round(100 * ((eq[-1] / sleeve) ** (1 / years) - 1), 1), "max_dd_pct": round(100 * ((peak - eq) / peak).max(), 1),
            "end_equity_rs": round(float(eq[-1])), "closed_trades": len(trades), "win_rate_pct": round(100 * (pnl > 0).mean(), 1),
            "avg_ret_pct": round(100 * (pnl / np.array([x["cost"] for x in trades])).mean(), 1), "profit_factor": round(gp / gl, 2),
            "avg_days_held": round(np.mean([x["days"] for x in trades])), "avg_invested_pct_of_equity": round(100 * float(np.mean(dep[dep > 0] / eq[dep > 0])), 1),
            "annual_turnover_pct_of_equity": round(100 * turnover / np.mean(eq) / years), "open_now": open_,
            "avg_swaps_per_week": round(swaps / (len(week_end) or 1), 2),
            "pnl_by_exit_year_rs": {y: round(float(sum(x["pnl"] for x in trades if x["exit"][:4] == y))) for y in sorted({x["exit"][:4] for x in trades})}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--checkpoints", required=True)
    ap.add_argument("--first-rs", type=float, default=10000)
    ap.add_argument("--out")
    ap.add_argument("--only", choices=["nd252", "rotation", "rsi", "grid"], help="run only this strategy (needs --sleeve)")
    ap.add_argument("--bucket", choices=["MID", "MICRO"], help="test only this bucket")
    ap.add_argument("--sleeve", type=float, help="shared sleeve in Rs: stocks compete for cash (5 random orders of same-day signals)")
    a = ap.parse_args()
    raw = Path(a.checkpoints)
    uni = json.loads(UNIVERSE.read_text())["stocks"]
    if a.bucket:
        uni = [s for s in uni if s["bucket"] == a.bucket]
    if a.sleeve:
        stocks = []
        for s in uni:
            f = raw / f"{ALIAS.get(s['symbol'], s['symbol'])}_NS.parquet"
            if f.exists():
                df = pd.read_parquet(f, columns=["High", "Low", "Close"]).dropna(); df = df[~df.index.duplicated()]
                if len(df) >= 260:
                    stocks.append({"symbol": s["symbol"], "bucket": s["bucket"], "df": df})
        out = {}
        if a.only == "nd252":
            runs = [run_sleeve(stocks, a.sleeve, a.first_rs, False, sd, x200=True, st=True, nd252=True) for sd in range(3)]
            keys = ["cagr_pct", "max_dd_pct", "win_rate_pct", "avg_ret_pct", "profit_factor", "avg_days_held", "avg_invested_pct_of_sleeve", "closed_trades", "signals_skipped_no_cash", "end_equity_rs", "open_losers"]
            out["ND rule: 252-session closing high + Supertrend green, exit red"] = {k: [r[k] for r in runs] for k in keys}
            out["ND rule: 252-session closing high + Supertrend green, exit red"]["pnl_by_exit_year_rs_seed0"] = runs[0]["pnl_by_exit_year_rs"]
            print(json.dumps(out, indent=1)); return
        if a.only == "grid":
            for fr, mon in (("weekly", False), ("monthly", True)):
                out[f"RSI avg score, {fr}, top 20, keep to rank 40"] = run_rsi_rotation(stocks, a.sleeve, keep_rank=40, monthly=mon)
                out[f"12-1 return score, {fr}, top 20, keep to rank 40, no 200 EMA filter"] = run_rotation(stocks, a.sleeve, 20, 40, weekly=not mon, ema_filter=False)
            print(json.dumps(out, indent=1)); return
        if a.only == "rsi":
            out["RSI rule: avg of RSI 3m/6m/12m, top 20, weekly, replace if out of top 20"] = run_rsi_rotation(stocks, a.sleeve)
            out["same, keep until rank 40"] = run_rsi_rotation(stocks, a.sleeve, keep_rank=40)
            print(json.dumps(out, indent=1)); return
        if a.only == "rotation":
            for n, k in ((15, 30), (25, 50), (40, 80)):
                out[f"rotation: hold {n}, sell below rank {k}"] = run_rotation(stocks, a.sleeve, n, k)
            print(json.dumps(out, indent=1)); return
        for label, trail in (("200 EMA exit only", False), ("200 EMA + 50 EMA trail after +25%", True), ("no loss exit: sell only in profit on close below 50 EMA", "p50"), ("profit-only exit + 250-session time stop", "p50t"), ("enter on 200 EMA cross up, exit on cross down, no adds", "x200"), ("Supertrend(10,3): buy on flip to green, sell on flip to red, no adds", "st")):
            runs = [run_sleeve(stocks, a.sleeve, a.first_rs, trail is True, sd, p50=(trail in ("p50", "p50t")), tstop=(250 if trail == "p50t" else 0), x200=(trail in ("x200", "st")), st=(trail == "st")) for sd in range(3 if str(trail).startswith("p50") or trail in ("x200", "st") else 5)]
            keys = ["cagr_pct", "max_dd_pct", "win_rate_pct", "avg_ret_pct", "profit_factor", "avg_days_held", "avg_invested_pct_of_sleeve", "peak_invested_pct", "closed_trades", "signals_taken", "signals_skipped_no_cash", "end_equity_rs", "open_cost_pct_of_equity_end", "open_pnl_rs", "open_losers", "open_median_days"]
            out[label] = {k: [r[k] for r in runs] for k in keys}
            out[label]["_giveback"] = runs[0]["_giveback"]
            out[label]["pnl_by_exit_year_rs_seed0"] = runs[0]["pnl_by_exit_year_rs"]
        txt = json.dumps(out, indent=1)
        if a.out:
            Path(a.out).write_text(txt)
        print(txt)
        return
    results = {}
    for label, trail in (("200 EMA exit only", False), ("200 EMA + 50 EMA trail after +25%", True), ("no loss exit: sell only in profit on close below 50 EMA", "p50")):
        idx_union = None; series = []; alltr = []; used = 0; by_bucket = {}
        for s in uni:
            f = raw / f"{ALIAS.get(s['symbol'], s['symbol'])}_NS.parquet"
            if not f.exists():
                continue
            df = pd.read_parquet(f, columns=["Close"]).dropna()
            df = df[~df.index.duplicated()]
            if len(df) < 260:
                continue
            idx, inv, pnl, tr = run_stock(df, s["bucket"], trail is True, a.first_rs, p50=(trail == "p50"))
            series.append((pd.Series(inv, idx), pd.Series(pnl, idx), s["bucket"]))
            for t in tr:
                t["bucket"] = s["bucket"]
            alltr += tr; used += 1
        full = pd.DatetimeIndex(sorted(set().union(*[set(x[0].index) for x in series])))
        def agg(sel):
            inv = sum(x[0].reindex(full).ffill().fillna(0) for x in series if sel(x[2])).values
            pnl = sum(x[1].reindex(full).ffill().fillna(0) for x in series if sel(x[2])).values
            return inv, pnl
        res = {"stocks_used": used}
        for name, sel in (("all", lambda b: True), ("MID", lambda b: b == "MID"), ("MICRO", lambda b: b == "MICRO")):
            inv, pnl = agg(sel)
            tr = alltr if name == "all" else [t for t in alltr if t["bucket"] == name]
            res[name] = summarise(full, inv, pnl, tr, label)
        results[label] = res
    out = json.dumps(results, indent=1)
    if a.out:
        Path(a.out).write_text(out)
    print(out)


if __name__ == "__main__":
    main()
