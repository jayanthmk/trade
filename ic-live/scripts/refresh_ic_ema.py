"""Refresh the IC 50-day EMA view (user 2026-12-30): the two long-term ETFs (NIFTYIETF is judged on the Nifty 50 index closes) and the wheel stocks.

    python ic-live/scripts/refresh_ic_ema.py

Source: daily candles from the price feed (about 2 years; today's bar is dropped until 15:45 IST). Holdings quantities from data/holdings_income.json (the user's paste, about every 2 weeks),
F&O lots and feed symbols from ic_live_signals.json. Writes data/ic_ema.json (what the Dashboard reads). Information only: no order, no broker.
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ic_calc import ema, etf_buy_rs, state, wheel_plan  # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))
KEEP_ETF, KEEP_STOCK = 520, 126      # sessions stored for the page: about 2 years / 6 months


def load(p):
    return json.loads((ROOT / "data" / p).read_text())


def fetch(feed, tries=4):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(feed)}?range=2y&interval=1d"
    last = None
    for i in range(tries):
        try:
            r = json.loads(urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=40).read())["chart"]["result"][0]
            q = r["indicators"]["quote"][0]
            now = datetime.now(IST)
            out = {}
            for t, c in zip(r["timestamp"], q["close"]):
                if c is None:
                    continue
                d = datetime.fromtimestamp(t, IST).date()
                if d == now.date() and (now.hour, now.minute) < (15, 45):
                    continue
                out[d.isoformat()] = round(c, 2)
            return sorted(out.items())
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    print(f"WARNING: {feed}: {last}")
    return None


def main():
    R = load("rules.json")["rules"]
    n = R["ema_days"]
    uni = load("ic_universe.json")["symbols"]
    sig = {s["symbol"]: s for s in json.loads((ROOT / "ic_live_signals.json").read_text())["stocks"]}
    hold = {r["symbol"]: r for r in load("holdings_income.json")["rows"]}
    hold_asof = load("holdings_income.json").get("holdings_as_of")
    feeds = {s: (sig.get(s) or {}).get("feed_symbol") or f"{s}.NS" for s in uni}
    over = R.get("etf_signal_feed", {})          # an ETF whose signal is judged on its index (user 2026-12-30)
    for s, o in over.items():
        feeds[s] = o["feed"]
    with ThreadPoolExecutor(8) as ex:
        res = dict(zip(uni, ex.map(lambda s: fetch(feeds[s]), uni)))
    today = date.today()
    etfs, wheel, missing = [], [], []
    for s in uni:
        B = res[s]
        if not B:
            missing.append(s)
            continue
        d = [b[0] for b in B]
        c = [b[1] for b in B]
        e = ema(c, n)
        em, depth, below, days = state(c, e)
        is_etf = s in R["etfs"]
        k = max(0, len(c) - (KEEP_ETF if is_etf else KEEP_STOCK))
        row = {"symbol": s, "feed": feeds[s], "latest_date": d[-1], "close": c[-1], "ema": None if em is None else round(em, 2),
               "depth_pct": None if depth is None else round(depth, 2), "below": below, "days_below": days, "enough_history": em is not None,
               "stale": (today - date.fromisoformat(d[-1])).days > R["stale_after_days"], "sessions": len(c),
               "series": {"d": d[k:], "c": c[k:], "e": [None if v is None else round(v, 2) for v in e[k:]]}}
        if s in over:
            row["signal_source"] = over[s]["label"]
        if is_etf:
            row["buy_rs"] = etf_buy_rs(depth, R["etf_buy_tiers"]) if below else None
            etfs.append(row)
        else:
            lot = (sig.get(s) or {}).get("lot")
            held = (hold.get(s) or {}).get("qty", 0)
            row.update({"lot": lot, "held": held, "avg_cost": (hold.get(s) or {}).get("avg_cost"),
                        "plan": wheel_plan(held, lot, c[-1], depth if below else None, R["wheel_bands"], R.get("wheel_denominator", 10), (hold.get(s) or {}).get("avg_cost"), R.get("wheel_add_rs", 5000), R.get("wheel_exit_enabled", True), R.get("wheel_add_enabled", True), R.get("wheel_buy_rs"))})
            wheel.append(row)
    etfs.sort(key=lambda r: r["symbol"])
    wheel.sort(key=lambda r: r["symbol"])
    asof = max([r["latest_date"] for r in etfs + wheel] or [""])
    out = {"info_only": True, "generated_at": datetime.now(IST).isoformat(timespec="seconds"), "source": "price feed, daily closes", "as_of": asof, "ema_days": n,
           "holdings_as_of": hold_asof, "rules": {k: R[k] for k in ("etf_buy_tiers", "wheel_bands", "wheel_denominator", "wheel_add_rs", "call_otm_pct")}, "missing": missing,
           "etf_buy_total_rs": sum(r["buy_rs"] or 0 for r in etfs),
           "wheel_buy_total_rs": round(sum(r["plan"]["rs"] for r in wheel if r["plan"]["status"] in ("buy", "add"))), "etfs": etfs, "wheel": wheel}
    (ROOT / "data" / "ic_ema.json").write_text(json.dumps(out, separators=(",", ":")))
    print(f"ic_ema.json: as of {asof}; ETFs below EMA {sum(r['below'] for r in etfs)} of {len(etfs)}; wheel buys {sum(r['plan']['status'] == 'buy' for r in wheel)}, full lot {sum(r['plan']['status'] == 'full' for r in wheel)}, no lot {sum(r['plan']['status'] == 'no_lot' for r in wheel)}; missing {missing}")


main()
