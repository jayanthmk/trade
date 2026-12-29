"""Backtest statistics for the MC weekly 12-month ROC rule -> mc-live/data/mom_perf.json (user 2026-12-29). Information only.

Same page schema as scripts/mom_perf.py (the MC Performance tab reads it); the rule, universe and costs are those of scripts/mom_rank.py --rule roc:
NSE stocks of Rs 1,000 Cr and above, Rs 1 Cr a day, 504 closes, 12-month (252-session) ROC, rank each week's last session, buy the top 20 at the next close,
sell below rank 40 and refill, 0.1% STT + 0.25% slippage a side, Rs 2 lakh sleeve. Prices: tmp/yh (scripts/fetch_roc_data.py), today's listed stocks only.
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
    def roc_of(lag, skip=0):
        r = np.full((T, S), np.nan); r[lag:] = C[lag - skip:T - skip] / C[:T - lag] - 1; r[bars < 504] = np.nan; return r
    roc = roc_of(252); roc6 = roc_of(126); roc_skip = roc_of(252, 21)
    rsi = MP.rsi_avg(df, MR.PERIODS, 504); rsi[bars < 504] = np.nan
    liq = TV.rolling(60, min_periods=30).median().values >= MR.LIQ_MIN_CR * 1e7
    elig = mcap_t.values >= 1000.0
    mcnow = pd.Series(json.load(open(ROOT / "tmp" / "yh" / "_mcap_now.json"))).reindex(names).values
    static = np.broadcast_to(np.nan_to_num(mcnow) >= 1000.0, (T, S))
    wk = pd.Series(np.arange(T), index=dates).groupby([dates.isocalendar().year.values, dates.isocalendar().week.values]).max().values
    reb = set(int(i) for i in wk if i < T - 1)
    ix = pd.read_csv(ROOT / "market-data" / "nifty500_daily.csv", index_col=0, parse_dates=True)["close"]
    regime = (ix >= ix.ewm(span=200, adjust=False).mean()).reindex(dates, method="ffill").fillna(False).values.astype(bool)
    cap = MR.SLEEVE_CAPITAL["mc"]; fee = np.full(S, MP.STT + SLIP)
    extra = [("RSI 63, 126, 252 (the monthly rule's score), weekly", rsi), ("6-month ROC", roc6), ("12-month ROC skipping the last month", roc_skip)]
    out = {"info_only": True, "generated_at": datetime.now(MR.IST).isoformat(timespec="seconds"), "broker": "mc", "strategy": "weekly 12-month ROC", "as_of": str(dates[-1].date()),
           "capital": cap, "rule": {"score": "12-month ROC", "rebalance": "weekly", "hold": MP.HOLD, "sell_below_rank": MP.KEEP, "min_closes": 504, "min_mcap_cr": 1000, "min_traded_cr": MR.LIQ_MIN_CR},
           "costs": "0.1% STT per side plus 0.25% slippage per side; fills at the next session's close (Monday's open is untested); no brokerage or depository charges", "scenarios": []}
    for key, title, sel, desc in (
            ("pit", "Market cap at each date", elig & liq, "NSE stocks whose market cap at the time was at least Rs 1,000 Cr (today's cap scaled by price, so today's share count); Rs 1 Cr a day liquidity rule; 504 closes"),
            ("list", "Today's list", static & liq, "NSE stocks above Rs 1,000 Cr today, fixed (hindsight); Rs 1 Cr a day liquidity rule; 504 closes")):
        m = MP.scenario(key, title, desc, df, C, fee, reb, roc, sel, cap, names, a.draws, sel, extra)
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
