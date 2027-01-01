#!/usr/bin/env python3
"""BSE-only price bars (user 2026-12-31, skill stock-check): stocks that trade on BSE and not on NSE get their daily bars from the price feed
(`<SYMBOL>.BO`) into `market-data/bse_bars/<SYMBOL>_BO.parquet`, the same columns as the NSE files, so the ranking reads them like any other stock.
Registry: `market-data/bse_only.json` = {SYMBOL: {bse_code, name, added, last_bar, bars}}.
Usage: python scripts/fetch_bse_bars.py SYMBOL[:BSECODE[:NAME]] ...   add or refresh these
       python scripts/fetch_bse_bars.py --all                           refresh every stock in the registry (run by /mom-rank)
       python scripts/fetch_bse_bars.py --check SYMBOL                  fetch to memory and report bars, first and last date, nothing written
Bars are the price feed's own (split-adjusted, no broker overlay); a stock with under 504 closes is stored but not ranked."""
import json, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
R = Path(__file__).resolve().parents[1]
DIR = R / "market-data" / "bse_bars"
REG = R / "market-data" / "bse_only.json"
COLS = ["Open", "High", "Low", "Close", "Volume", "Dividends", "Stock Splits"]


def registry():
    return json.loads(REG.read_text()) if REG.exists() else {}


def bars(sym, period="max"):
    import yfinance as yf
    d = yf.Ticker(f"{sym}.BO").history(period=period, interval="1d", auto_adjust=False, actions=True)
    if d is None or not len(d):
        return None
    d.index = d.index.tz_localize(None).normalize(); d.index.name = "Date"
    for c in COLS:
        if c not in d:
            d[c] = 0.0
    d = d[COLS].astype({"Volume": "int64"}); d = d[~d.index.duplicated()].sort_index()
    return d[d["Close"].notna() & (d["Close"] > 0)]


def save(sym, d, code=None, name=None):
    DIR.mkdir(parents=True, exist_ok=True); reg = registry(); old = reg.get(sym, {})
    f = DIR / f"{sym}_BO.parquet"
    if f.exists():                         # no-op write skip: keep the file when nothing changed
        import pandas as pd
        if pd.read_parquet(f).equals(d):
            return False
    d.to_parquet(f)
    ist = datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
    reg[sym] = {"bse_code": code or old.get("bse_code"), "name": name or old.get("name", ""), "added": old.get("added", ist),
                "last_bar": str(d.index[-1].date()), "bars": len(d)}
    REG.write_text(json.dumps(dict(sorted(reg.items())), indent=1))
    return True


def main(a):
    if not a:
        sys.exit(__doc__)
    if a[0] == "--check":
        d = bars(a[1].upper()); print("no bars" if d is None else f"{a[1].upper()}: {len(d)} bars, {d.index[0].date()} to {d.index[-1].date()}, last close {d['Close'].iloc[-1]:.2f}, 504 needed: {'ok' if len(d) >= 504 else 'SHORT'}"); return
    items = list(registry()) if a[0] == "--all" else a
    print("| Stock | BSE code | Bars | First | Last | Ranked from | Result |\n|---|---|---|---|---|---|---|")
    for it in items:
        sym, _, rest = it.partition(":"); sym = sym.upper(); code, _, name = rest.partition(":")
        d = bars(sym)
        if d is None:
            print(f"| {sym} | {code or registry().get(sym, {}).get('bse_code', '')} | 0 | | | | no bars from the price feed (check the BSE trading symbol) |"); continue
        ch = save(sym, d, code or None, name or None)
        print(f"| {sym} | {code or registry().get(sym, {}).get('bse_code', '')} | {len(d)} | {d.index[0].date()} | {d.index[-1].date()} | {'now' if len(d) >= 504 else 'after ' + str(504 - len(d)) + ' more sessions'} | {'written' if ch else 'unchanged'} |")


if __name__ == "__main__":
    main(sys.argv[1:])
