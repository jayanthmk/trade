#!/usr/bin/env python3
"""MC workspace: backtest of the entry score and the add / exit rules on the cached daily candles (user, 2026-12-27).

Reads the backtester's the price feed bars (git-ignored clone, same files build_mc_signals.py uses) and replays the rules in
mc_config.json `strategy` day by day, per stock, with no look-ahead:
  * score = 40 RSI(14) < 30 + 40 near a MAJOR monthly support band + 20 closing 52-week low (needs 260 sessions);
    the monthly bands use COMPLETED months only (levels as of the previous month-end), a small difference from the live
    engine, which also sees the partial current month;
  * buy at score >= 80 when flat: max(1, floor(500 / close)) at that day's close;
  * add: (close crossed above the 50 EMA within 7 sessions and is above it) OR RSI < 30, and the last buy was >= 7 days ago:
    quantity = the current quantity (doubles); `max_adds` caps the variants;
  * exit: whole position on a close below the 50 EMA while the close is above the average cost; open trades are marked to the last close.
Part 1 is a signal study (forward close-to-close returns of each signal's first day per episode against all days).
Part 2 replays the full rules per stock (stocks independent, no portfolio cap) for add caps: none, 0, 2, 3.
Caveats printed with the result: the universe is TODAY's microcaps (survivorship: delisted names are missing), fills are at the
signal day's close, no costs or slippage, no liquidity limit. Information only. Own data: reads only mc-live/.

    python mc-live/scripts/backtest_mc.py [--checkpoints DIR] [--workers 4]
Writes mc-live/data/backtest_mc.json (summary) and mc-live/data/cache/backtest_trades.csv (git-ignored).
"""
import argparse, json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mc_levels                                  # noqa: E402
from build_mc_signals import rsi_wilder           # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
HOR = (20, 60, 120, 250, 500)
VARIANTS = {"no cap": None, "no adds": 0, "max 2 adds": 2, "max 3 adds": 3}
SUP_ABOVE, SUP_SLACK, MIN_SESS = 3.0, 1.0, 260
FIRST_RS, COOLDOWN = 500, 7
EXIT_ARMED = False   # --exit-armed: the EMA trail only arms after a close above the 50 EMA (no sale on the first bounce while still below it)
START = None      # --start YYYY-MM-DD: a fresh start, no buy before that date
LIQUID, MIN_TURNOVER = False, 1e5      # --liquid: 20-day median traded value >= Rs1 lakh and a price move on >= half of the last 60 sessions
CFG = {}


def features(df):
    c = df["Close"].astype(float)
    ema = c.ewm(span=50, adjust=False).mean()
    rsi = rsi_wilder(c, 14)
    above = c > ema
    up = above & ~above.shift(1, fill_value=True)
    cross7 = (up.rolling(7).max().fillna(0) > 0) & above
    low52 = c <= c.rolling(251).min().shift(1)
    return c, ema, rsi, above, cross7, low52


def support_flags(df, c, rsi):
    """True on days whose close sits in / just above a major monthly support band (bands as of the previous month-end)."""
    n = len(df)
    sup = np.zeros(n, bool)
    months = df.index.to_period("M")
    rs = rsi.values
    for m in pd.unique(months):
        idx = np.where(months == m)[0]
        idx = idx[idx >= MIN_SESS - 1]
        if not len(idx) or not (rs[idx] < 30).any():
            continue                               # score 80+ needs RSI < 30, so other months are never looked at
        hist = df.iloc[: idx[0] if idx[0] > 0 else 0]
        hist = hist[hist.index.to_period("M") < m]
        bars = mc_levels.resample(hist, "M")
        if len(bars) < 30:
            continue
        ref = float(hist["Close"].iloc[-1])
        bands = mc_levels.major(mc_levels.find_levels(bars, ref, None, "M"), ref, "M")
        for i in idx:
            px = float(c.iloc[i])
            for r in bands:
                if r["level"] < px and r["lo"] * (1 - SUP_SLACK / 100) <= px <= r["hi"] * (1 + SUP_ABOVE / 100):
                    sup[i] = True; break
    return sup


def simulate(dates, c, ema, rsi, cross7, score, max_adds):
    """Day-by-day replay of buy / add / exit for one stock. Returns trades and cost events (date, +/- cost)."""
    trades, ev = [], []
    pos = None
    for i in range(MIN_SESS - 1, len(c)):
        px = float(c[i]); r = rsi[i]; d = dates[i]
        if pos is None:
            if score[i] >= 80:
                q = max(1, int(FIRST_RS // px)); pos = {"q": q, "cost": q * px, "t0": d, "last": d, "adds": 0, "mae": 0.0, "i0": i, "p0": px}
                ev.append((d, q * px))
            continue
        avg = pos["cost"] / pos["q"]
        pos["mae"] = min(pos["mae"], px / avg - 1)
        if px > ema[i]:
            pos["armed"] = True
        if px < ema[i] and px > avg and (pos.get("armed") or not EXIT_ARMED):   # exit: whole position, only above average cost
            trades.append(dict(pos, t1=d, proceeds=pos["q"] * px, open=False, days=(d - pos["t0"]).days))
            ev.append((d, -pos["cost"])); pos = None
            continue
        if (cross7[i] or r < 30) and (d - pos["last"]).days >= COOLDOWN and (max_adds is None or pos["adds"] < max_adds):
            ev.append((d, pos["q"] * px))
            pos["cost"] += pos["q"] * px; pos["q"] *= 2; pos["adds"] += 1; pos["last"] = d
    if pos is not None:
        d = dates[-1]; px = float(c[-1])
        trades.append(dict(pos, t1=d, proceeds=pos["q"] * px, open=True, days=(d - pos["t0"]).days))
    return trades, ev


def one(args):
    sym, path = args
    df = pd.read_parquet(path, columns=["Open", "High", "Low", "Close", "Volume"]).dropna(subset=["Open", "High", "Low", "Close"])
    df.index = pd.to_datetime(df.index)
    df = df.sort_index()
    if len(df) < MIN_SESS + 30:
        return None
    c, ema, rsi, above, cross7, low52 = features(df)
    sup = support_flags(df, c, rsi)
    n = len(df)
    score = np.where(np.arange(n) >= MIN_SESS - 1, 40 * (rsi.values < 30) + 40 * sup + 20 * low52.values, -1)
    if LIQUID:
        turn = (df["Close"] * df["Volume"].fillna(0)).rolling(20).median()
        moved = (df["Close"].diff().abs() > 0).rolling(60).mean()
        score = np.where((turn.values >= MIN_TURNOVER) & (moved.values >= 0.5), score, -1)
    cv, dv = c.values, df.index.date
    if START is not None:
        score = np.where(np.array([d >= START for d in dv]), score, -1)
    # part 1: first day of each episode (>= 20 sessions since the previous one) of each signal, with forward returns
    sig = {"all days": np.arange(n) >= MIN_SESS - 1, "RSI < 30": (rsi.values < 30) & (score >= 0), "52-week low": low52.values & (score >= 0),
           "score 80+": score >= 80, "score 100": score >= 100}
    study = {}
    for name, m in sig.items():
        rows, last = [], -99
        for i in np.where(m)[0]:
            if name != "all days":
                if i - last < 20:
                    last = i; continue
                last = i
            elif i % 20:                                   # all days: one in 20, a fair baseline sample
                continue
            rows.append([dv[i].year] + [float(cv[i + h] / cv[i] - 1) if i + h < n else np.nan for h in HOR])
        study[name] = rows
    res = {}
    for vn, ma in VARIANTS.items():
        tr, ev = simulate(dv, cv, ema.values, rsi.values, cross7.values, score, ma)
        for t in tr:
            t["sym"] = sym
        res[vn] = (tr, ev)
    return sym, study, res


def panel(args):
    """Per-stock daily arrays for the portfolio replay: ordinal dates, close, 50 EMA, RSI, cross7, score."""
    sym, path = args
    df = pd.read_parquet(path, columns=["Open", "High", "Low", "Close", "Volume"]).dropna(subset=["Open", "High", "Low", "Close"])
    df.index = pd.to_datetime(df.index)
    df = df.sort_index()
    if len(df) < MIN_SESS + 30:
        return None
    c, ema, rsi, above, cross7, low52 = features(df)
    sup = support_flags(df, c, rsi)
    n = len(df)
    score = np.where(np.arange(n) >= MIN_SESS - 1, 40 * (rsi.values < 30) + 40 * sup + 20 * low52.values, -1)
    if LIQUID:          # tradeability guard (backtest only): the stock really trades, no stale quote, before a buy is allowed
        turn = (df["Close"] * df["Volume"].fillna(0)).rolling(20).median()
        moved = (df["Close"].diff().abs() > 0).rolling(60).mean()
        score = np.where((turn.values >= MIN_TURNOVER) & (moved.values >= 0.5), score, -1)
    if START is not None:
        score = np.where(np.array([d >= START for d in df.index.date]), score, -1)
    return sym, np.array([d.toordinal() for d in df.index.date]), c.values.astype(float), ema.values.astype(float), rsi.fillna(50).values.astype(float), cross7.values.astype(bool), score.astype(np.int16)


def portfolio(P, days, cap, max_adds):
    """One shared book: at most `cap` stocks held at once; on a day with free slots the flat stocks scoring 80+ are taken
    best score first (ties: lowest RSI). Adds and exits follow the rules per stock; capital is not limited, the peak is reported."""
    S = len(P)
    D = len(days)
    idx = {int(d): i for i, d in enumerate(days)}
    C = np.full((S, D), np.nan); E = np.full((S, D), np.nan); R = np.full((S, D), 50.0); X = np.zeros((S, D), bool); SC = np.full((S, D), -1, np.int16)
    for k, (_, od, c, e, r, x, sc) in enumerate(P):
        m = np.array([int(d) in idx for d in od]); j = np.array([idx[int(d)] for d in od[m]]); C[k, j] = c[m]; E[k, j] = e[m]; R[k, j] = r[m]; X[k, j] = x[m]; SC[k, j] = sc[m]
    held = {}                                     # stock index -> position
    trades, pnl_curve, deployed_curve, cash_pnl = [], np.zeros(D), np.zeros(D), 0.0
    last_px = np.full(S, np.nan)
    skipped = 0
    for t in range(D):
        d = days[t]
        px_t = C[:, t]; ok = ~np.isnan(px_t); last_px[ok] = px_t[ok]
        for k in list(held):
            if not ok[k]:
                continue
            pos = held[k]; px = px_t[k]; avg = pos["cost"] / pos["q"]
            pos["mae"] = min(pos["mae"], px / avg - 1)
            if px > E[k, t]:
                pos["armed"] = True
            if px < E[k, t] and px > avg and (pos.get("armed") or not EXIT_ARMED):
                cash_pnl += pos["q"] * px - pos["cost"]
                trades.append(dict(sym=P[k][0], t0=pos["t0"], t1=d, cost=pos["cost"], proceeds=pos["q"] * px, adds=pos["adds"], open=False, mae=pos["mae"], days=d - pos["t0"]))
                del held[k]; continue
            if (X[k, t] or R[k, t] < 30) and d - pos["last"] >= COOLDOWN and (max_adds is None or pos["adds"] < max_adds):
                pos["cost"] += pos["q"] * px; pos["q"] *= 2; pos["adds"] += 1; pos["last"] = d
        free = cap - len(held)
        cand = np.where((SC[:, t] >= 80) & ok)[0]
        cand = [k for k in cand if k not in held]
        if cand:
            cand.sort(key=lambda k: (-SC[k, t], R[k, t]))
            for k in cand[:max(free, 0)]:
                px = px_t[k]; q = max(1, int(FIRST_RS // px))
                held[k] = {"q": q, "cost": q * px, "t0": d, "last": d, "adds": 0, "mae": 0.0}
            skipped += max(0, len(cand) - max(free, 0))
        unreal = sum(p["q"] * last_px[k] - p["cost"] for k, p in held.items())
        pnl_curve[t] = cash_pnl + unreal
        deployed_curve[t] = sum(p["cost"] for p in held.values())
    for k, pos in held.items():
        px = last_px[k]
        trades.append(dict(sym=P[k][0], t0=pos["t0"], t1=days[-1], cost=pos["cost"], proceeds=pos["q"] * px, adds=pos["adds"], open=True, mae=pos["mae"], days=days[-1] - pos["t0"]))
    return trades, pnl_curve, deployed_curve, skipped


def run_positions(a, jobs):
    with ProcessPoolExecutor(a.workers) as ex:
        P = [r for r in ex.map(panel, jobs, chunksize=8) if r]
    days = sorted({int(d) for r in P for d in r[1]})
    first = min(r[1][MIN_SESS - 1] for r in P)
    if START is not None:
        first = max(first, START.toordinal())
    days = [d for d in days if d >= first]
    print(f"{len(P)} stocks, {len(days)} sessions from {pd.Timestamp.fromordinal(days[0]).date()}  |  first buy Rs{FIRST_RS:,} per trade")
    caps = [int(x) for x in a.position_caps.split(",")]
    res = {"first_buy_rs": FIRST_RS, "stocks": len(P), "note": "shared book; entries best score first, ties lowest RSI; capital unlimited, peak reported; CAGR on peak capital, idle cash earns 0", "runs": {}}
    yrs = (days[-1] - days[0]) / 365.25
    print(f"\n{'positions':>9} {'adds':>7} {'trades':>7} {'skipped':>8} {'open':>5} {'loss':>5} {'peak Rs lakh':>12} {'P&L Rs lakh':>12} {'CAGR':>6} {'max DD of P&L':>14} {'closed med ret':>14}")
    for cap in caps:
        for an, ma in (("no adds", 0), ("max 3 adds", 3)):
            tr, curve, dep, skipped = portfolio(P, days, cap, ma)
            df = pd.DataFrame(tr)
            pk = float(dep.max()); tot = float(curve[-1])
            cagr = ((pk + tot) / pk) ** (1 / yrs) - 1
            dd = float((np.maximum.accumulate(curve) - curve).max()) / pk * 100
            cl, op = df[~df["open"]], df[df["open"]]
            r = {"trades": int(len(df)), "skipped_signals": int(skipped), "open": int(len(op)), "open_in_loss": int((op["proceeds"] < op["cost"]).sum()),
                 "peak_capital_rs": round(pk), "pnl_rs": round(tot), "cagr_pct": round(cagr * 100, 1), "max_drawdown_pct_of_peak": round(dd, 1),
                 "closed_median_ret_pct": round(float((cl["proceeds"] / cl["cost"] - 1).median()) * 100, 1), "worst_mae_pct": round(float(df["mae"].min()) * 100, 1)}
            res["runs"][f"{cap} positions, {an}"] = r
            print(f"{cap:>9} {an:>7} {r['trades']:>7} {skipped:>8} {r['open']:>5} {r['open_in_loss']:>5} {pk / 1e5:>12.1f} {tot / 1e5:>12.1f} {r['cagr_pct']:>5.1f}% {dd:>13.1f}% {r['closed_median_ret_pct']:>13.1f}%")
    suffix = ("" if FIRST_RS == 500 else "_%d" % FIRST_RS) + ("_liquid" if LIQUID else "") + ("_armed" if EXIT_ARMED else "") + ("_from" + START.isoformat() if START else "")
    (DATA / f"backtest_mc{suffix}_positions.json").write_text(json.dumps(res, indent=1) + "\n")


def pct(x, q):
    return float(np.nanpercentile(x, q)) * 100


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--checkpoints", default=str(DATA / "cache" / "backtester_checkpoints" / "checkpoints" / "raw"))
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--position-caps", default="", help="comma list, e.g. 10,20,40: run the shared-book replay with that many positions at most, then stop")
    ap.add_argument("--start", default="", help="YYYY-MM-DD: begin with an empty book on that date (signals before it are ignored)")
    ap.add_argument("--exit-armed", action="store_true", help="EMA exit arms only after a close above the 50 EMA")
    ap.add_argument("--liquid", action="store_true", help="only allow buys in stocks that really trade (see LIQUID)")
    ap.add_argument("--first-rs", type=int, default=500, help="rupees of the first buy per trade (default 500)")
    a = ap.parse_args()
    global FIRST_RS, LIQUID, START, EXIT_ARMED
    EXIT_ARMED = a.exit_armed
    FIRST_RS = a.first_rs
    START = pd.Timestamp(a.start).date() if a.start else None
    LIQUID = a.liquid
    suffix = ("" if a.first_rs == 500 else "_%d" % a.first_rs) + ("_liquid" if a.liquid else "") + ("_armed" if a.exit_armed else "") + ("_from" + a.start if a.start else "")
    raw = Path(a.checkpoints)
    uni = json.loads((DATA / "mc_universe.json").read_text())["stocks"]
    jobs = [(s["symbol"], raw / f"{s['symbol']}_{'NS' if s['exchange'] == 'NSE' else 'BO'}.parquet") for s in uni]
    jobs = [j for j in jobs if j[1].exists()]
    if a.position_caps:
        return run_positions(a, jobs)
    with ProcessPoolExecutor(a.workers) as ex:
        out = [r for r in ex.map(one, jobs, chunksize=8) if r]
    print(f"{len(out)} stocks replayed (of {len(uni)} in the universe)")

    # ---- part 1: signal study
    summ = {"first_buy_rs": FIRST_RS, "stocks": len(out), "study": {}, "variants": {}, "caveats": ["universe = today's microcaps (survivorship bias: delisted names are missing)",
            "buys at the signal day's close; no costs, no slippage, no liquidity limit", "monthly support bands use completed months only", "stocks are independent; no portfolio cap"]}
    print("\nPART 1  signal study: forward close-to-close return from the first day of each signal episode")
    print(f"{'signal':<12}{'n':>7} | " + " | ".join(f"{h}d med / win% / p10" for h in HOR))
    for name in ("all days", "RSI < 30", "52-week low", "score 80+", "score 100"):
        rows = np.array([r for _, st, _ in out for r in st[name]], float)
        if not len(rows):
            continue
        line, d = f"{name:<12}{len(rows):>7} | ", {"n": int(len(rows))}
        for k, h in enumerate(HOR):
            x = rows[:, 1 + k]; x = x[~np.isnan(x)]
            if len(x) < 10:
                line += "n/a | "; continue
            d[str(h)] = {"n": int(len(x)), "median": round(pct(x, 50), 1), "win": round(float((x > 0).mean()) * 100, 1), "p10": round(pct(x, 10), 1), "mean": round(float(x.mean()) * 100, 1)}
            line += f"{pct(x, 50):+6.1f} /{(x > 0).mean() * 100:4.0f} /{pct(x, 10):+6.0f} | "
        summ["study"][name] = d
        print(line)
    rows = np.array([r for _, st, _ in out for r in st["score 80+"]], float)
    print("\nscore 80+ by signal year (250-session forward return): year n median win%")
    by = {}
    for y in sorted(set(rows[:, 0].astype(int))):
        x = rows[rows[:, 0] == y, 4]; x = x[~np.isnan(x)]
        if len(x) >= 5:
            by[int(y)] = {"n": int(len(x)), "median": round(pct(x, 50), 1), "win": round(float((x > 0).mean()) * 100, 1)}
            print(f"  {y}  n={len(x):>4}  med {pct(x, 50):+7.1f}%  win {(x > 0).mean() * 100:4.0f}%")
    summ["study_80_by_year_250d"] = by

    # ---- part 2: full-rule replay
    print(f"\nPART 2  full rule replay (Rs{FIRST_RS} first buy, double on add, exit only above average cost)")
    allt = []
    for vn in VARIANTS:
        tr = [dict(t, variant=vn) for _, _, res in out for t in res[vn][0]]
        ev = [e for _, _, res in out for e in res[vn][1]]
        df = pd.DataFrame(tr)
        allt.append(df)
        if df.empty:
            continue
        cl, op = df[~df["open"]], df[df["open"]]
        pnl = df["proceeds"] - df["cost"]
        e = pd.Series({d: 0.0 for d, _ in ev});
        for d, v in ev:
            e[d] += v
        deployed = e.sort_index().cumsum()
        top5 = pnl.sort_values(ascending=False).head(5).sum()
        v = {"trades": int(len(df)), "closed": int(len(cl)), "open": int(len(op)),
             "invested_rs": round(float(df["cost"].sum())), "pnl_rs": round(float(pnl.sum())), "roi_pct": round(float(pnl.sum() / df["cost"].sum()) * 100, 1),
             "closed_win_pct": round(float(((cl["proceeds"] > cl["cost"]).mean()) * 100), 1) if len(cl) else None,
             "closed_median_ret_pct": round(float(((cl["proceeds"] / cl["cost"] - 1).median()) * 100), 1) if len(cl) else None,
             "closed_median_days": int(cl["days"].median()) if len(cl) else None,
             "open_in_loss": int((op["proceeds"] < op["cost"]).sum()), "open_cost_rs": round(float(op["cost"].sum())),
             "open_loss_rs": round(float((op["proceeds"] - op["cost"])[op["proceeds"] < op["cost"]].sum())),
             "open_median_days": int(op["days"].median()) if len(op) else None,
             "peak_deployed_rs": round(float(deployed.max())), "worst_mae_pct": round(float(df["mae"].min()) * 100, 1),
             "median_mae_pct": round(float(df["mae"].median()) * 100, 1), "top5_pnl_share_pct": round(float(top5 / pnl.sum()) * 100, 1) if pnl.sum() > 0 else None,
             "cagr_pct": None if vn == "no cap" else round(float(((deployed.max() + pnl.sum()) / deployed.max()) ** (365.25 / max(1, (df["t1"].max() - df["t0"].min()).days)) - 1) * 100, 1),
             "adds_hist": {str(k): int(n) for k, n in df["adds"].value_counts().sort_index().items()}}
        if vn == "no cap":                       # unbounded doubling: the rupee figures overflow any real account, so show the add depth instead
            v["note"] = "rupee figures not meaningful: doubling is unbounded (up to %d adds in one trade)" % int(df["adds"].max())
            v["trades_5plus_adds"] = int((df["adds"] >= 5).sum()); v["trades_10plus_adds"] = int((df["adds"] >= 10).sum())
            for k in ("invested_rs", "pnl_rs", "roi_pct", "open_cost_rs", "open_loss_rs", "peak_deployed_rs", "top5_pnl_share_pct"):
                v[k] = None
            summ["variants"][vn] = v
            print(f"\n[{vn}] trades {v['trades']} (closed {v['closed']}, open {v['open']})  {v['note']}")
            print(f"   trades with 5+ adds {v['trades_5plus_adds']}, 10+ adds {v['trades_10plus_adds']} (10 adds = first buy x 1,024 in one stock)  closed median hold {v['closed_median_days']}d  open in loss {v['open_in_loss']} of {v['open']}")
            continue
        summ["variants"][vn] = v
        print(f"\n[{vn}] trades {v['trades']} (closed {v['closed']}, open {v['open']})  invested Rs{v['invested_rs']:,}  P&L Rs{v['pnl_rs']:+,}  ROI {v['roi_pct']:+.1f}%")
        print(f"   CAGR on peak capital {v['cagr_pct']}% (idle cash earns 0, open trades at the last close)")
        print(f"   closed: win {v['closed_win_pct']}%  median return {v['closed_median_ret_pct']}%  median hold {v['closed_median_days']}d")
        print(f"   open: {v['open']} trades, {v['open_in_loss']} in loss (cost Rs{v['open_cost_rs']:,}, loss Rs{v['open_loss_rs']:+,}), median age {v['open_median_days']}d")
        print(f"   peak deployed (all stocks at once) Rs{v['peak_deployed_rs']:,}  median / worst drawdown inside a trade {v['median_mae_pct']}% / {v['worst_mae_pct']}%  top-5 trades = {v['top5_pnl_share_pct']}% of P&L  adds: {v['adds_hist']}")
    (DATA / f"backtest_mc{suffix}.json").write_text(json.dumps(summ, indent=1) + "\n")
    cache = DATA / "cache"; cache.mkdir(exist_ok=True)
    pd.concat(allt).to_csv(cache / f"backtest_trades{suffix}.csv", index=False)
    print("\ncaveats: " + "; ".join(summ["caveats"]))


if __name__ == "__main__":
    main()
