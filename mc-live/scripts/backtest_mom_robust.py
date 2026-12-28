#!/usr/bin/env python3
"""MC workspace: robustness checks of the monthly momentum rotation (user, 2026-12-28). Information only.

Base rule: on each month-end close rank every stock by C[t-skip] / C[t-look] - 1 (default 12-1: 252 / 21 sessions); hold the top
N_HOLD; a holding is sold when its rank is at or below KEEP; vacancies are filled from the top of the ranking at equity / N_HOLD; orders
run at the NEXT session's close. Costs per side: 0.1% STT + slippage 0.15% (MID) / 0.35% (MICRO). No 200 EMA filter. Sleeve Rs20 lakh.

    python mc-live/scripts/backtest_mom_robust.py --checkpoints <dir with *_NS.parquet>
"""
import argparse, json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
ALIAS = {"ICICILIFE": "ICICIPRULI"}
SLIP = {"MID": 0.0015, "MICRO": 0.0035, "FNO": 0.0015}
SLIP_BY_UNIVERSE = {"small250x": 0.0035}
STT, SLEEVE = 0.001, 2_000_000.0


def load(raw, universe="mc"):
    if universe == "mid150":
        import csv
        uni = [{"symbol": r["Symbol"].strip(), "bucket": "FNO"} for r in csv.DictReader(open("/tmp/claude-0/s/148990764969/scratchpad/idx/niftymidcap150list.csv"))]
    elif universe == "micro250":   # Nifty Microcap 250 less F&O, Midcap 150 and Smallcap 250 members
        import csv
        idx = Path("/tmp/claude-0/s/148990764969/scratchpad/idx")
        rd = lambda n: [r["Symbol"].strip() for r in csv.DictReader(open(idx / n))]
        fno = set(json.loads((ROOT.parent / "market-data" / "mom_lists.json").read_text())["fno"])
        ex = fno | set(rd("niftymidcap150list.csv")) | set(rd("niftysmallcap250list.csv"))
        uni = [{"symbol": s, "bucket": "MICRO"} for s in rd("niftymicrocap250_list.csv") if s not in ex]
    elif universe in ("mid150x", "small250x"):   # exclusive index universes: F&O first, then Midcap 150 minus F&O, then Smallcap 250 minus both
        import csv
        idx = Path("/tmp/claude-0/s/148990764969/scratchpad/idx")
        rd = lambda n: [r["Symbol"].strip() for r in csv.DictReader(open(idx / n))]
        fno = set(json.loads((ROOT.parent / "market-data" / "mom_lists.json").read_text())["fno"])
        mid = [s for s in rd("niftymidcap150list.csv") if s not in fno]
        small = [s for s in rd("niftysmallcap250list.csv") if s not in fno and s not in set(mid) and s not in set(rd("niftymidcap150list.csv"))]
        uni = [{"symbol": s, "bucket": "FNO"} for s in (mid if universe == "mid150x" else small)]
    elif universe == "fno":   # Nifty F&O list snapshot in market-data/mom_lists.json (today's list), all costed as liquid stocks
        syms = json.loads((ROOT.parent / "market-data" / "mom_lists.json").read_text())["fno"]
        uni = [{"symbol": s, "bucket": "FNO"} for s in syms]
    else:
        uni = json.loads((ROOT / "data" / "mc_universe_400.json").read_text())["stocks"]
    cols, meta = [], []
    for s in uni:
        f = Path(raw) / f"{ALIAS.get(s['symbol'], s['symbol'])}_NS.parquet"
        if not f.exists():
            continue
        c = pd.read_parquet(f, columns=["Close"])["Close"].dropna()
        c = c[~c.index.duplicated()]
        if len(c) >= 260:
            cols.append(c.rename(s["symbol"])); meta.append(s)
    df = pd.concat(cols, axis=1).sort_index()
    bars = df.notna().cumsum().values
    return df, np.array([m["bucket"] for m in meta]), bars


def month_ends(idx):
    p = idx.to_period("M")
    return set(np.where(p[:-1] != p[1:])[0])


def simulate(C, bars, fee, rebal, score, n_hold, keep, sel):
    """C: T x S closes (NaN = no bar); score: T x S; sel: boolean mask of the stocks allowed. Returns the equity curve."""
    T, S = C.shape
    qty = np.zeros(S, int); cash = SLEEVE; eq = np.zeros(T); last = np.zeros(S); plan = None
    for t in range(T):
        lc = np.where(np.isnan(C[t]), last, C[t]); last = lc
        if plan is not None:
            sells, buys = plan; plan = None
            for j in sells:
                if qty[j] > 0 and not np.isnan(C[t, j]):
                    cash += qty[j] * C[t, j] * (1 - fee[j]); qty[j] = 0
            h = qty > 0
            target = (cash + float((qty[h] * lc[h] * (1 - fee[h])).sum())) / n_hold
            for j in buys:
                if qty[j] == 0 and not np.isnan(C[t, j]):
                    q = int(min(target, cash) // (C[t, j] * (1 + fee[j])))
                    if q >= 1:
                        cash -= q * C[t, j] * (1 + fee[j]); qty[j] = q
        if t in rebal:
            ok = (sel[t] if sel.ndim == 2 else sel) & ~np.isnan(score[t]) & ~np.isnan(C[t])
            idx = np.where(ok)[0]
            ranked = idx[np.argsort(-score[t, idx], kind="stable")]
            rank = np.full(S, 10 ** 9); rank[ranked] = np.arange(len(ranked))
            sells = [j for j in range(S) if qty[j] > 0 and rank[j] >= keep]
            held = int((qty > 0).sum()) - len(sells)
            buys = [j for j in ranked if qty[j] == 0][:max(n_hold - held, 0)]
            plan = (sells, buys)
        h = qty > 0
        eq[t] = cash + float((qty[h] * lc[h] * (1 - fee[h])).sum())
    return eq


def stats(eq, days, lo=None, hi=None):
    m = np.ones(len(eq), bool)
    if lo: m &= days >= pd.Timestamp(lo)
    if hi: m &= days < pd.Timestamp(hi)
    e = eq[m]; d = days[m]
    if len(e) < 100 or e[0] <= 0:
        return None
    yrs = (d[-1] - d[0]).days / 365.25
    return {"cagr": round(100 * ((e[-1] / e[0]) ** (1 / yrs) - 1), 1), "dd": round(100 * ((np.maximum.accumulate(e) - e) / np.maximum.accumulate(e)).max(), 1)}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--checkpoints", required=True); ap.add_argument("--score", choices=["ret", "rsi"], default="ret"); ap.add_argument("--universe", choices=["mc", "fno", "mid150", "mid150x", "small250x", "micro250"], default="mc"); a = ap.parse_args()
    df, bucket, bars = load(a.checkpoints, a.universe)
    days = df.index; C = df.values; T, S = C.shape
    fee = np.array([STT + (SLIP_BY_UNIVERSE.get(a.universe) or SLIP[b]) for b in bucket])
    rebal = month_ends(days) - {T - 1}
    allsel = np.ones(S, bool)

    def score_ret(look, skip):
        sc = np.full((T, S), np.nan)
        sc[look:] = C[look - skip:T - skip] / C[:T - look] - 1
        sc[bars <= look] = np.nan
        return sc
    def rsi_n(c, n):
        d = c.diff(); up = d.clip(lower=0).ewm(alpha=1.0 / n, adjust=False).mean(); dn = (-d.clip(upper=0)).ewm(alpha=1.0 / n, adjust=False).mean()
        return 100 - 100 / (1 + up / dn.replace(0, np.nan))

    def score_rsi(periods):
        sc = np.full((T, S), np.nan)
        for j, col in enumerate(df.columns):
            c = df[col].dropna()
            s = sum(rsi_n(c, n) for n in periods) / len(periods)
            s[bars[df.index.get_indexer(c.index), j] <= max(periods) + 1] = np.nan
            sc[df.index.get_indexer(c.index), j] = s.values
        return sc
    out = {"stocks": S, "score": a.score}
    base = score_ret(252, 21) if a.score == "ret" else score_rsi((63, 126, 252))
    eq = simulate(C, bars, fee, rebal, base, 20, 40, allsel)
    out["base 12-1, hold 20, sell below rank 40"] = stats(eq, days)
    out["base, first half (2018-2021)"] = stats(eq, days, None, "2022-01-01")
    out["base, second half (2022-2026)"] = stats(eq, days, "2022-01-01", None)
    # 1 lookback variants
    if a.score == "ret":
        for name, look, skip in (("3-1", 63, 21), ("6-1", 126, 21), ("9-1", 189, 21), ("12-1", 252, 21), ("12-0 (no skip)", 252, 0), ("12-2", 252, 42)):
            out[f"lookback {name}"] = stats(simulate(C, bars, fee, rebal, score_ret(look, skip), 20, 40, allsel), days)
    else:
        for name, per in (("3m+6m+12m (yours)", (63, 126, 252)), ("3m+6m", (63, 126)), ("6m+12m", (126, 252)), ("3m only", (63,)), ("6m only", (126,)), ("12m only", (252,))):
            out[f"RSI periods {name}"] = stats(simulate(C, bars, fee, rebal, score_rsi(per), 20, 40, allsel), days)
    # 2 hold size and sell rank
    for n in (10, 20, 30, 50):
        for mult in (1.0, 1.5, 2.0, 3.0):
            out[f"hold {n}, sell rank {int(n * mult)}"] = stats(simulate(C, bars, fee, rebal, base, n, int(n * mult), allsel), days)
    # 4 bucket only
    if a.universe == "mc":
        out["MID only"] = stats(simulate(C, bars, fee, rebal, base, 20, 40, bucket == "MID"), days)
        out["MICRO only"] = stats(simulate(C, bars, fee, rebal, base, 20, 40, bucket == "MICRO"), days)
    # 5 random half-universes
    rng = np.random.default_rng(7); res = []
    for _ in range(20):
        sel = np.zeros(S, bool); sel[rng.choice(S, S // 2, replace=False)] = True
        res.append(stats(simulate(C, bars, fee, rebal, base, 20, 40, sel), days))
    out["random half universe x20"] = {"cagr_p10_med_p90": [round(float(np.percentile([r["cagr"] for r in res], q)), 1) for q in (10, 50, 90)],
                                       "dd_med": round(float(np.median([r["dd"] for r in res])), 1)}
    # 6 null: random scores each month, same buffer rule, same universe
    res = []
    for sd in range(10):
        rs = np.random.default_rng(sd).random((T, S)); rs[bars <= 253] = np.nan
        res.append(stats(simulate(C, bars, fee, rebal, rs, 20, 40, allsel), days))
    out["null: random ranking x10"] = {"cagr_min_med_max": [round(float(f([r["cagr"] for r in res])), 1) for f in (min, np.median, max)], "dd_med": round(float(np.median([r["dd"] for r in res])), 1)}
    # 7 benchmark: equal-weight all stocks, daily rebalanced, gross of costs
    r = np.nanmean(C[1:] / C[:-1] - 1, axis=1); ew = np.concatenate([[SLEEVE], SLEEVE * np.cumprod(1 + np.nan_to_num(r))])
    out["benchmark: equal weight all stocks, daily rebalanced, no costs"] = stats(ew, days)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
