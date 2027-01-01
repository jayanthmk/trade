"""Nifty 500 vs its 200-day EMA: the cash-switch alert for the momentum strategies (user 2026-12-29). Information only.

  python scripts/n500_regime.py        writes market-data/n500_regime.json (market-wide, shared by every workspace page)

Daily closes of ^CRSLDX from the price feed (completed sessions only; today's bar is dropped until 15:45 IST), EMA(200) seeded at the first close
(the same EMA as the backtests). The dashboards show the state as an alert; nothing is sold or blocked by it. Rewritten only when the data changed.
"""
import json
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "market-data" / "n500_regime.json"
IST = timezone(timedelta(hours=5, minutes=30))


def fetch():
    u = "https://query1.finance.yahoo.com/v8/finance/chart/%5ECRSLDX?period1=1212278400&period2=1798588800&interval=1d"
    d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=40))["chart"]["result"][0]
    s = pd.Series(d["indicators"]["quote"][0]["close"], index=pd.to_datetime(d["timestamp"], unit="s").normalize()).dropna()
    s = s[~s.index.duplicated()]
    try:      # the chart endpoint can stop a few sessions short (2026-12-31: last bar 29 Dec); the library route is the extension for any newer sessions (user 2026-12-31)
        import yfinance as yf
        x = yf.Ticker("^CRSLDX").history(period="1mo", interval="1d", auto_adjust=False)["Close"].dropna()
        x.index = x.index.tz_localize(None).normalize()
        s = pd.concat([s, x[x.index > s.index[-1]]])
    except Exception:
        pass
    return s


def main():
    s = fetch(); now = datetime.now(IST)
    if s.index[-1].date() == now.date() and (now.hour, now.minute) < (15, 45):
        s = s.iloc[:-1]                                                      # today's bar is still forming
    ema = s.ewm(span=200, adjust=False).mean(); above = s >= ema
    n = len(s); run = 1
    while run < n and above.iloc[n - 1 - run] == above.iloc[-1]:
        run += 1
    since = s.index[n - run]; flips = above[above != above.shift()].iloc[1:]
    last12 = flips[flips.index >= s.index[-1] - pd.Timedelta(days=365)]
    doc = {"info_only": True, "source": "the price feed ^CRSLDX daily closes, EMA(200), completed sessions only", "as_of": str(s.index[-1].date()),
           "close": round(float(s.iloc[-1]), 2), "ema200": round(float(ema.iloc[-1]), 2), "vs_ema_pct": round(100 * (float(s.iloc[-1]) / float(ema.iloc[-1]) - 1), 2),
           "state": "above" if bool(above.iloc[-1]) else "below", "since": str(since.date()), "age_td": run - 1, "crossings_12m": int(len(last12)),
           "recent": [{"date": str(d.date()), "to": "above" if bool(v) else "below"} for d, v in flips.tail(6).items()],
           "ema200_series": [[str(d.date()), round(float(v), 2)] for d, v in ema.tail(400).items()],   # the NF page draws the Nifty 500 against its 200 EMA (user 2027-01-01)
           "series": [[str(d.date()), round(float(v), 2)] for d, v in s.tail(400).items()]}       # daily closes: the equity curve on each Dashboard compares the MOM portfolio with the Nifty 500 (user 2026-12-31)
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    if {k: v for k, v in old.items() if k != "generated_at"} != doc:
        OUT.write_text(json.dumps({**doc, "generated_at": now.isoformat(timespec="seconds")}, indent=1) + "\n")
    print(f"N500 {doc['state']} its 200 EMA since {doc['since']} ({doc['age_td']} sessions), {doc['vs_ema_pct']:+.2f}% vs EMA, as of {doc['as_of']}")


if __name__ == "__main__":
    main()
