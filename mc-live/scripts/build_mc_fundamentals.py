#!/usr/bin/env python3
"""MC workspace: the price feed fundamentals of the Score 80+ buy candidates, for the Dashboard's Fundamentals column (user, 2026-12-27).

Reads mc-live/data/mc_signals.json, takes every stock at the buy score or above, pulls the price feed's current trailing figures
(yfinance `info`, paced, 0 MC tokens) and writes mc-live/data/candidate_fundamentals.json. The verdict uses the same flags
as the holdings view (import_fundamentals.judge): loss-making, ROE under 10%, debt-to-equity over 1. the price feed has no industry P/E, so
the P/E-vs-industry flag is not used here; banks and other financials skip the debt flag (their debt is the business).
Information only: no rule reads it, it never changes a buy. Own data: reads only mc-live/.

    python mc-live/scripts/build_mc_fundamentals.py
"""
import json, sys, time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yfinance as yf

sys.path.insert(0, str(Path(__file__).resolve().parent))
from import_fundamentals import judge   # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "data"
IST = timezone(timedelta(hours=5, minutes=30))


def pull(sym, exch):
    for attempt in range(3):
        try:
            return yf.Ticker(sym + (".NS" if exch == "NSE" else ".BO")).info or {}
        except Exception:
            time.sleep(3 * (attempt + 1))
    return {}


def main():
    g = json.loads((DATA / "mc_signals.json").read_text())
    buy = g["rules"]["buy_at_score"]
    cand = [s for s in g["stocks"] if (s.get("score") or 0) >= buy]
    out = {}
    for s in cand:
        i = pull(s["symbol"], s["exchange"])
        eps, pe, roe, de = i.get("trailingEps"), i.get("trailingPE"), i.get("returnOnEquity"), i.get("debtToEquity")
        fin = (i.get("sector") or "") == "Financial Services"
        if eps is None and pe is None and roe is None:
            out[s["symbol"]] = {"verdict": "No data", "flags": [], "sector": i.get("sector")}
        else:
            st = {"epsTtm": None if eps is None else str(eps), "peRatio": None if pe is None else str(pe),
                  "roe": None if roe is None else str(roe * 100), "debtToEquity": None if (de is None or fin) else str(de / 100),
                  "pbRatio": str(i.get("priceToBook")) if i.get("priceToBook") is not None else None, "marketCap": str(s.get("mcap_cr") or "")}
            v, flags, fig = judge(st)
            out[s["symbol"]] = dict(fig, verdict=v, flags=flags, sector=i.get("sector"))
        time.sleep(1.5)
    doc = {"fetched_at": datetime.now(IST).isoformat(timespec="seconds"), "source": "the price feed yfinance info (current trailing figures)",
           "buy_at_score": buy, "stocks": out}
    (DATA / "candidate_fundamentals.json").write_text(json.dumps(doc, indent=1) + "\n")
    print(f"{len(out)} candidates")
    for s in cand:
        v = out[s["symbol"]]
        print(f"  {s['symbol']:<12}{s['score']:>4}  {v['verdict']:<8} {'; '.join(v['flags']) or '-'}")


if __name__ == "__main__":
    main()
