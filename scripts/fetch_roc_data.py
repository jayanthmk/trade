"""Fetch long price history (from mid-2008) and current market caps for the ROC momentum backtest (information only).
Writes tmp/yh/<SYMBOL>.csv (date, close split-adjusted, volume), tmp/yh/_mcap_now.json and market-data/nifty500_daily.csv (from 2008).
Usage: python scripts/fetch_roc_data.py [--min-cr 300]"""
import argparse, glob, json, os, sys, time, urllib.request, warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import pandas as pd
warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[1]; OUT = ROOT / "tmp" / "yh"; OUT.mkdir(parents=True, exist_ok=True)
H = {"User-Agent": "Mozilla/5.0"}; P1 = 1212278400   # 2008-06-01

def chart(sym):
    u = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?period1={P1}&period2=1798588800&interval=1d&events=div,splits"
    for k in range(4):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=40))["chart"]["result"][0]
            ts = d["timestamp"]; q = d["indicators"]["quote"][0]
            s = pd.DataFrame({"close": q["close"], "volume": q["volume"]}, index=pd.to_datetime(ts, unit="s").normalize())
            return s.dropna(subset=["close"])[lambda x: ~x.index.duplicated()]
        except Exception as e:
            if "404" in str(e): return None
            time.sleep(2 + 3 * k)
    return None

def one(s):
    f = OUT / f"{s}.csv"
    if f.exists(): return s, True
    d = chart(s + ".NS")
    if d is None or len(d) < 30: return s, False
    d.to_csv(f); return s, True

def mcap(s):
    import yfinance as yf
    try:
        i = yf.Ticker(s + ".NS").fast_info; m = i["marketCap"]
        return s, (float(m) / 1e7 if m else None)
    except Exception: return s, None

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--min-cr", type=float, default=300); a = ap.parse_args()
    ns = sorted(os.path.basename(f)[:-11] for f in glob.glob(str(ROOT / "tmp/backtester_checkpoints/checkpoints/raw/*_NS.parquet")))
    u = {r["symbol"]: r["mcap_cr"] for r in json.load(open(ROOT / "mc-live/data/mc_universe.json"))["stocks"]}
    mf = OUT / "_mcap_now.json"; mc = json.load(open(mf)) if mf.exists() else {}
    for s in ns:
        if s in u: mc[s] = u[s]
    todo = [s for s in ns if s not in mc]
    print(f"{len(ns)} NSE files, {len(todo)} market caps to fetch", flush=True)
    with ThreadPoolExecutor(6) as ex:
        for s, m in ex.map(mcap, todo): mc[s] = m
    json.dump(mc, open(mf, "w")); print("mcaps done", sum(v is None for v in mc.values()), "missing", flush=True)
    cand = [s for s in ns if (mc.get(s) or 0) >= a.min_cr]
    print(len(cand), "candidates >=", a.min_cr, "Cr", flush=True)
    ok = 0
    with ThreadPoolExecutor(6) as ex:
        for i, (s, g) in enumerate(ex.map(one, cand)):
            ok += g
            if i % 200 == 0: print(i, ok, flush=True)
    print("history done", ok, "of", len(cand), flush=True)
    d = chart("%5ECRSLDX")
    s = d["close"]; s.index.name = "date"; s.name = "close"; s.round(2).to_csv(ROOT / "market-data" / "nifty500_daily.csv"); print("nifty500", len(s), s.index[0].date())
