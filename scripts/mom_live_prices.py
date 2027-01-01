"""Live prices for the MOM portfolios (user 2026-12-31): one price set for every open MOM position and buy candidate of AZ, ND and MC.

  python scripts/mom_live_prices.py --symbols                 print the symbols to quote (open positions + buy list), NSE and BSE-only apart
  python scripts/mom_live_prices.py [--broker-json p.json]    p.json = {"SYM": ltp} read by the skill from a connected broker (read-only quote call)

Order of sources: the broker quotes in --broker-json, then Yahoo (one batch, 1-minute bars, free, about 15 minutes delayed) for whatever is left,
then nothing (the page and the value log fall back to the ranking's close). A price more than 20% from the last close, or from a bar older than
the ranking date, is rejected and named (a split or a bad print must not move the value log). Writes <broker>-live/data/mom_live_prices.json
{"fetched_at", "prices", "sources", "flags"}; the value log (`mom_sleeve_sync.py --nav`) and the Momentum pages read "prices" as before.
No order, no account call; information only."""
import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import mom_rank as MR  # noqa: E402

MAX_GAP = 0.20      # a live price this far from the last close is not trusted


def jload(f, default):
    try:
        return json.loads(Path(f).read_text())
    except Exception:
        return default


def want(broker):
    """(open positions, buy candidates) of one MOM portfolio, from its recorded positions and its latest ranking"""
    d = ROOT / f"{broker}-live" / "data"
    held = sorted(s for s, v in (jload(d / "mom_portfolio.json", {}).get("sleeve") or {}).items() if (v or {}).get("qty"))
    rank = jload(d / ("mom_rank_roc.json" if broker == "mc" else "mom_rank.json"), {})
    buys = [b["symbol"] if isinstance(b, dict) else b for b in (rank.get("buy") or [])]
    closes = {r["symbol"]: r["close"] for r in rank.get("table", []) if r.get("close") is not None}
    return held, [b for b in buys if b not in held], closes, rank.get("as_of") or ""


def merge_prices(symbols, broker_px, yahoo_px, closes, as_of, bar_dates=None):
    """-> (prices, sources, flags). Broker first, Yahoo for the rest; a price far from the last close, or from a bar older than the
    ranking date, is dropped and named."""
    prices, sources, flags = {}, {}, []
    for s in symbols:
        for src, book in (("broker", broker_px), ("yahoo", yahoo_px)):
            px = (book or {}).get(s)
            if not px or px <= 0:
                continue
            c = closes.get(s)
            if c and abs(px / c - 1) > MAX_GAP:
                flags.append(f"{s}: {src} price {px:,.2f} is {100 * (px / c - 1):+.0f}% from the last close {c:,.2f}: not used")
                continue
            bd = (bar_dates or {}).get(s) if src == "yahoo" else None
            if bd and as_of and bd < as_of:
                flags.append(f"{s}: yahoo bar of {bd} is older than the ranking date {as_of}: not used")
                continue
            prices[s], sources[s] = round(float(px), 2), src
            break
    return prices, sources, flags


def yahoo(nse, bse):
    """{symbol: last 1-minute close} and {symbol: bar date} from one batch per exchange suffix; empty on any failure"""
    px, dates = {}, {}
    try:
        import yfinance as yf
    except Exception:
        return px, dates
    for syms, suf in ((nse, ".NS"), (bse, ".BO")):
        for i in range(0, len(syms), 100):
            chunk = syms[i:i + 100]
            if not chunk:
                continue
            try:
                d = yf.download([s + suf for s in chunk], period="5d", interval="1m", group_by="ticker", progress=False, threads=True, auto_adjust=False)
            except Exception:
                continue
            for s in chunk:
                try:
                    c = (d[s + suf]["Close"] if len(chunk) > 1 else d["Close"]).dropna()
                    if len(c):
                        px[s] = float(c.iloc[-1]); dates[s] = str(c.index[-1].date())
                except Exception:
                    pass
    return px, dates


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--broker", default="all", choices=["all", *MR.BROKERS])
    ap.add_argument("--broker-json")
    ap.add_argument("--symbols", action="store_true")
    ap.add_argument("--no-yahoo", action="store_true")
    a = ap.parse_args()
    bs = MR.BROKERS if a.broker == "all" else (a.broker,)
    W = {b: want(b) for b in bs}
    bse_only = set(MR.bse_only())
    allsyms = sorted({s for b in bs for s in W[b][0] + W[b][1]})
    nse = [s for s in allsyms if s not in bse_only]; bse = [s for s in allsyms if s in bse_only]
    if a.symbols:
        print("NSE:", " ".join(nse)); print("BSE:", " ".join(bse)); print(f"{len(allsyms)} symbols")
        return
    bpx = {k: float(v) for k, v in jload(a.broker_json, {}).items() if v} if a.broker_json else {}
    ypx, ydates = ({}, {}) if a.no_yahoo else yahoo([s for s in nse if s not in bpx], [s for s in bse if s not in bpx])
    now = datetime.now(MR.IST).isoformat(timespec="seconds")
    for b in bs:
        held, buys, closes, as_of = W[b]
        syms = held + buys
        if not syms:
            continue
        prices, sources, flags = merge_prices(syms, bpx, ypx, closes, as_of, ydates)
        n_b = sum(1 for v in sources.values() if v == "broker"); n_y = len(prices) - n_b
        missing = [s for s in held if s not in prices]
        print(f"{b.upper()}: {len(prices)} of {len(syms)} priced (broker {n_b}, yahoo {n_y})" + (f"; open positions on the last close: {', '.join(missing)}" if missing else ""))
        for f in flags:
            print("  FLAG " + f)
        if not prices:
            continue
        out = ROOT / f"{b}-live" / "data" / "mom_live_prices.json"
        pdate = max([ydates[s] for s in prices if sources[s] == "yahoo" and s in ydates] + ([datetime.now(MR.IST).date().isoformat()] if "broker" in sources.values() else []) or [now[:10]])
        out.write_text(json.dumps({"fetched_at": now, "price_date": pdate, "prices": prices, "sources": sources, "flags": flags}, indent=1) + "\n")


if __name__ == "__main__":
    main()
