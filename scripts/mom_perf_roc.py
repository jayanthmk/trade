"""Backtest statistics for the MC weekly 12-month ROC rule -> mc-live/data/mom_perf.json (user 2026-12-29). Information only.

Same page schema as scripts/mom_perf.py (the MC Performance tab reads it); the rule, universe and costs are those of scripts/mom_rank.py --rule roc:
NSE stocks of Rs 1,000 Cr and above, Rs 1 Cr and 20,000 shares a day, calendar one-year ROC (user 2026-12-30; base more than 60 sessions after listing, the RSI comparison row keeps 504 closes), rank each week's last session up to Thursday (user 2026-12-30), buy the top 20 at the next close,
sell below rank 40 and refill, 0.1% STT + 0.25% slippage a side, Rs 2 lakh MOM portfolio. Prices: tmp/yh (scripts/fetch_roc_data.py), today's listed stocks only.
Two views: 'pit' (market cap at each date = today's cap x close then / close now) and 'list' (stocks above Rs 1,000 Cr TODAY: hindsight, flatters it).
The Nifty 500 200 EMA is an alert only; the cash-switch result is stored as a reference figure.
Usage: python scripts/mom_perf_roc.py [--draws 40]
"""
import argparse
import json
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

import backtest_mom_roc as B
import mom_perf as MP
import mom_rank as MR

ROOT = MR.ROOT
SLIP = 0.0025


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0]); ap.add_argument("--draws", type=int, default=40); a = ap.parse_args()
    df, TV, mcap_t = B.load(); dates = df.index; C = df.values; T, S = C.shape; names = list(df.columns)
    bars = df.notna().cumsum().values
    # Live rule (user 2026-12-30): score = close / close on the same calendar date one year earlier; the base must be a real close within 7 days of that date
    # and more than 60 sessions after the stock's first bar; no 504-close rule (that is the AZ and ND RSI MOM portfolios').
    lastrow = np.maximum.accumulate(np.where(~np.isnan(C), np.arange(T)[:, None], -1), axis=0)     # last row with a close, at or before each row
    roc = np.full((T, S), np.nan); tol = MR.ROC_RULE["base_tolerance_days"]; min_pre = MR.ROC_RULE["min_sessions_before_base"]
    for t in range(T):
        tgt = dates[t] - pd.DateOffset(years=1)
        i = int(np.searchsorted(dates, tgt, side="right")) - 1
        if i < 0:
            continue
        br = lastrow[i]; ok = br >= 0; brc = np.where(ok, br, 0); cols = np.arange(S)
        gap = np.array([(tgt - dates[b]).days for b in brc]); bc = C[brc, cols]
        good = ok & (gap <= tol) & (bars[brc, cols] > min_pre)
        roc[t] = np.where(good, C[t] / bc - 1, np.nan)
    def roc_of(lag, skip=0):                                       # comparison variants: row lags, same eligibility as the live score
        r = np.full((T, S), np.nan); r[lag:] = C[lag - skip:T - skip] / C[:T - lag] - 1; r[np.isnan(roc)] = np.nan; return r
    roc6 = roc_of(126); roc_skip = roc_of(252, 21)
    rsi = MP.rsi_avg(df, MR.PERIODS, 504); rsi[bars < 504] = np.nan
    liq = TV.rolling(60, min_periods=30).median().values >= MR.ROC_RULE["min_traded_cr"] * 1e7
    vol = pd.DataFrame(TV.values / df.values, index=dates, columns=names).rolling(60, min_periods=30).median().values
    liq = liq & (vol >= MR.ROC_RULE["min_median_volume"])                       # Rs 1 Cr a day and 20,000 shares a day (user 2026-12-30)
    elig = mcap_t.values >= 1000.0
    mcnow = pd.Series(json.load(open(ROOT / "tmp" / "yh" / "_mcap_now.json"))).reindex(names).values
    static = np.broadcast_to(np.nan_to_num(mcnow) >= 1000.0, (T, S))
    thu = dates.dayofweek <= 3                                    # user 2026-12-30: rank the last session up to Thursday of each week (a Thursday holiday moves it to Wednesday)
    wk = pd.Series(np.arange(T), index=dates)[thu].groupby([dates[thu].isocalendar().year.values, dates[thu].isocalendar().week.values]).max().values
    reb = set(int(i) for i in wk if i < T - 1)
    ix = pd.read_csv(ROOT / "market-data" / "nifty500_daily.csv", index_col=0, parse_dates=True)["close"]
    regime = (ix >= ix.ewm(span=200, adjust=False).mean()).reindex(dates, method="ffill").fillna(False).values.astype(bool)
    cap = MR.SLEEVE_CAPITAL["mc"]; fee = np.full(S, MP.STT + SLIP)
    extra = [("RSI 63, 126, 252 (the monthly rule's score), weekly", rsi), ("6-month ROC", roc6), ("12-month ROC skipping the last month", roc_skip)]
    out = {"info_only": True, "generated_at": datetime.now(MR.IST).isoformat(timespec="seconds"), "broker": "mc", "strategy": "weekly 12-month ROC", "as_of": str(dates[-1].date()),
           "capital": cap, "rule": {"score": "12-month ROC on the same calendar date one year earlier", "rebalance": "weekly, Thursday close", "hold": MP.HOLD, "sell_below_rank": MP.KEEP, "min_closes": None, "min_sessions_before_base": min_pre, "min_median_volume": MR.ROC_RULE["min_median_volume"], "min_mcap_cr": 1000, "min_traded_cr": MR.ROC_RULE["min_traded_cr"]},
           "costs": "0.1% STT per side plus 0.25% slippage per side; ranked on Thursday's close, fills at the next session's close (Friday's open is untested); no brokerage or depository charges", "scenarios": []}
    for key, title, sel, desc in (
            ("pit", "Market cap at each date", elig & liq, "NSE stocks whose market cap at the time was at least Rs 1,000 Cr (today's cap scaled by price, so today's share count); Rs 1 Cr and 20,000 shares a day liquidity rule; calendar one-year base more than 60 sessions after listing"),
            ("list", "Today's list", static & liq, "NSE stocks above Rs 1,000 Cr today, fixed (hindsight); Rs 1 Cr and 20,000 shares a day liquidity rule; calendar one-year base more than 60 sessions after listing")):
        m = MP.scenario(key, title, desc, df, C, fee, reb, roc, sel, cap, names, a.draws, sel, extra, min_bars=1)
        if m is None:
            continue
        s0 = int(np.searchsorted(dates, pd.Timestamp(m["start"])))
        eq, inv, tr, bought, first = B.run(C, MP.STT + SLIP, reb, roc, sel, regime, "spec", dates, s0 + 1)
        st = B.stats(dates[s0:], eq[s0:], inv[s0:], tr, bought)
        m["weekly"] = True
        m["cash_switch"] = {"cagr_pct": st["cagr"], "max_dd_pct": st["maxdd"], "note": "Nifty 500 below its 200 EMA: sell all at the next close, re-enter at the next weekly rank. Reference only: the switch is an alert, not a rule."}
        out["scenarios"].append(m)
        print(f"{key}: CAGR {m['cagr_pct']}%  maxDD {m['max_dd_pct']}%  trades {m['all_trades']['count']}  PF {m['all_trades']['profit_factor']}  from {m['start']}  with cash switch {st['cagr']}% / {st['maxdd']}%", flush=True)
    (ROOT / "mc-live" / "data" / "mom_perf.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
