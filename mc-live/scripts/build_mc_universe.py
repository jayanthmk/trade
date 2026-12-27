#!/usr/bin/env python3
"""MC (microcap) workspace: build the investable universe.

NSE: official equity list (nsearchives.nseindia.com EQUITY_L.csv) filtered to the
series in data/mc_config.json, market cap from the price feed (<SYMBOL>.NS fast_info).
BSE-only stocks: read data/bse_list.csv if present (built by fetch_bse_list.py once
www.bseindia.com is reachable); stocks listed on both exchanges are kept once, as NSE.
Writes data/mc_universe.json. Own data only: reads nothing from nd-live/,
az-live/ or ic-live/. Cached: a stock is re-priced only when its row is older
than `refetch_days` (or with --force).
"""
import argparse, csv, io, json, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
IST = timezone(timedelta(hours=5, minutes=30))
NSE_URL = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"
CR = 1e7


def now():
    return datetime.now(IST)


def load_json(p, default):
    try:
        return json.loads(Path(p).read_text())
    except Exception:
        return default


def fetch_nse_list():
    req = urllib.request.Request(NSE_URL, headers={"User-Agent": "Mozilla/5.0"})
    txt = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace")
    rows = [{(k or "").strip(): (v or "").strip() for k, v in r.items()} for r in csv.DictReader(io.StringIO(txt))]
    return rows


def feed_cap(sym, suffix):
    import yfinance as yf
    try:
        i = yf.Ticker(sym + suffix).fast_info
        mc, px = i["marketCap"], i["lastPrice"]
        if mc and px:
            return float(mc) / CR, float(px)
    except Exception:
        pass
    return None, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="re-price every stock")
    ap.add_argument("--limit", type=int, default=0, help="test: only the first N stocks")
    a = ap.parse_args()
    cfg = load_json(DATA / "mc_config.json", {})
    u = cfg.get("universe", {})
    lo, hi = float(u.get("mcap_min_cr", 100)), float(u.get("mcap_max_cr", 10000))
    series = set(u.get("nse_series", ["EQ", "BE"]))
    stale_days = int(u.get("refetch_days", 7))

    old = {r["symbol"]: r for r in load_json(DATA / "mc_universe.json", {}).get("stocks", [])}
    base = []  # every listed stock we price (symbol, name, isin, exchange, series, suffix)
    for r in fetch_nse_list():
        if r.get("SERIES") in series:
            base.append((r["SYMBOL"], r["NAME OF COMPANY"], r["ISIN NUMBER"], "NSE", r["SERIES"], ".NS"))
    nse_isins = {b[2] for b in base}
    bse_file = DATA / "bse_list.csv"   # columns: code,symbol,name,isin,group
    if "BSE" in u.get("exchanges", []) and bse_file.exists():
        for r in csv.DictReader(bse_file.open()):
            if r.get("isin") and r["isin"] not in nse_isins:
                base.append((r["code"], r["name"], r["isin"], "BSE", r.get("group", ""), ".BO"))
    if a.limit:
        base = base[:a.limit]

    cutoff = now() - timedelta(days=stale_days)
    todo = []
    for b in base:
        o = old.get(b[0])
        fresh = o and o.get("as_of") and datetime.fromisoformat(o["as_of"]) > cutoff and o.get("mcap_cr") is not None
        if a.force or not fresh:
            todo.append(b)
    print(f"listed {len(base)}, re-pricing {len(todo)}", flush=True)
    res = {}
    t0 = time.time()
    pending = todo
    for workers, pause in ((6, 0), (3, 0)):   # two passes only: a stock that fails both has no usable the price feed market cap today   # the price feed throttles bursts: retry the misses slower
        def one(b):
            if pause:
                time.sleep(pause)
            return feed_cap(b[0], b[5])
        with ThreadPoolExecutor(workers) as ex:
            for b, r in zip(pending, ex.map(one, pending)):
                res[b[0]] = r
        pending = [b for b in pending if res[b[0]][0] is None]
        print(f"  pass workers={workers}: {len(pending)} still without market cap", flush=True)
        if not pending:
            break
    print(f"priced in {time.time()-t0:.0f}s", flush=True)

    stamp = now().isoformat(timespec="seconds")
    out, nocap = [], 0
    for sym, name, isin, ex_, ser, suf in base:
        if sym in res and res[sym][0] is not None:
            mc, px = res[sym]
            row = {"symbol": sym, "name": name, "isin": isin, "exchange": ex_, "series": ser,
                   "mcap_cr": round(mc, 1), "price": round(px, 2), "as_of": stamp}
        elif sym in old and old[sym].get("mcap_cr") is not None:
            row = old[sym]                     # keep the last good figure when the price feed fails today
        else:
            nocap += 1
            continue
        out.append(row)
    inband = [r for r in out if lo <= r["mcap_cr"] <= hi]
    manual = load_json(DATA / "mc_manual.json", {"added": [], "removed": []})   # user's hand edits (mc_manual.py), applied on every build
    gone = {r["symbol"] for r in manual["removed"]}
    inband = [r for r in inband if r["symbol"] not in gone]
    have = {r["symbol"] for r in inband}
    for r in manual["added"]:
        if r["symbol"] not in have:
            inband.append({**r, "as_of": stamp, "mcap_cr": r.get("mcap_cr") or 0, "price": r.get("price") or 0})
    inband.sort(key=lambda r: -r["mcap_cr"])
    doc = {"generated_at": stamp, "source": "NSE EQUITY_L.csv + the price feed fast_info market cap" + (" + BSE list" if bse_file.exists() else " (BSE list not loaded)"),
           "band_cr": [lo, hi], "listed": len(base), "priced": len(out), "no_market_cap": nocap,
           "in_band": len(inband), "stocks": inband}
    DATA.mkdir(exist_ok=True)
    (DATA / "mc_universe.json").write_text(json.dumps(doc, separators=(",", ":")))
    print(f"universe: {len(inband)} stocks in Rs{lo:,.0f}-{hi:,.0f} Cr (priced {len(out)} of {len(base)}, no market cap {nocap})")


if __name__ == "__main__":
    sys.exit(main())
