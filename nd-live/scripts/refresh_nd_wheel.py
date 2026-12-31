"""Refresh the ND wheel view (user 2026-12-31): the 14 option stocks, each judged on its 50-day EMA.

    python nd-live/scripts/refresh_nd_wheel.py

Source: daily candles from the price feed (about 1 year; today's bar is dropped until 15:45 IST). Shares held and the F&O lot come from covered_call_signals.json
(holdings snapshot + NSE lot file), so run it after compute_covered_call.py (refresh_nd.py does). Writes data/nd_wheel.json (what the Options > Wheel tab reads). Information only.
"""
import csv
import io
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
from nd_wheel_calc import ema, state, wheel_plan  # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))
KEEP = 252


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


def extra_lots(syms):
    """Lot of the nearest listed month for wheel stocks outside the option-book universe, from NSE's lot file (best effort)."""
    try:
        text = urlopen(Request("https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv", headers={"User-Agent": "Mozilla/5.0"}), timeout=30).read().decode("utf-8-sig")
    except Exception as e:  # noqa: BLE001
        print(f"WARNING: NSE lot file: {e}")
        return {}
    rows = list(csv.reader(io.StringIO(text)))
    out = {}
    for r in rows[1:]:
        if len(r) > 2 and r[1].strip() in syms:
            v = [int(x) for x in r[2:] if x.strip().isdigit()]
            if v:
                out[r[1].strip()] = v[0]
    return out


def main():
    R = json.loads((ROOT / "data" / "wheel_rules.json").read_text())["rules"]
    n = R["ema_days"]
    core = set(json.loads((ROOT / "data" / "cc_config.json").read_text())["universe"])
    extra = [x for x in R.get("wheel_extra", []) if x not in core]
    uni = sorted((core | set(extra)) - set(R.get("wheel_exclude", [])))
    _hs = json.loads((ROOT / "data" / "holdings_snapshot.json").read_text())["holdings"]
    hold = {r["symbol"]: r["qty"] for r in _hs}
    avgc = {r["symbol"]: r.get("avg_cost") for r in _hs}   # average cost for the P/L columns and the exit rule (user 2026-12-31)
    xlot = extra_lots(set(extra))
    cc = {s["symbol"]: s for s in json.loads((ROOT / "covered_call_signals.json").read_text())["stocks"]}
    with ThreadPoolExecutor(8) as ex:
        res = dict(zip(uni, ex.map(lambda s: fetch(f"{s}.NS"), uni)))
    today = date.today()
    wheel, missing = [], []
    for s in uni:
        B = res[s]
        if not B:
            missing.append(s)
            continue
        d, c = [b[0] for b in B], [b[1] for b in B]
        e = ema(c, n)
        em, depth, below, days = state(c, e)
        k = max(0, len(c) - KEEP)
        if s in extra:
            lot, held = xlot.get(s), hold.get(s, 0)
        else:
            lot, held = (cc.get(s) or {}).get("lot"), (cc.get(s) or {}).get("shares") or 0
        wheel.append({"symbol": s, "extra": s in extra, "latest_date": d[-1], "close": c[-1], "ema": None if em is None else round(em, 2),
                      "depth_pct": None if depth is None else round(depth, 2), "below": below, "days_below": days, "enough_history": em is not None,
                      "stale": (today - date.fromisoformat(d[-1])).days > R["stale_after_days"], "sessions": len(c), "lot": lot, "held": held,
                      "avg_cost": avgc.get(s),
                      "plan": wheel_plan(held, lot, c[-1], depth if below else None, R["wheel_bands"], R.get("wheel_denominator", 10), avgc.get(s), R.get("wheel_add_rs", 5000)),
                      "series": {"d": d[k:], "c": c[k:], "e": [None if v is None else round(v, 2) for v in e[k:]]}})
    asof = max([r["latest_date"] for r in wheel] or [""])
    out = {"info_only": True, "generated_at": datetime.now(IST).isoformat(timespec="seconds"), "source": "price feed, daily closes", "as_of": asof, "ema_days": n,
           "rules": {k: R[k] for k in ("wheel_bands", "wheel_denominator", "wheel_add_rs", "call_otm_pct")}, "missing": missing,
           "wheel_buy_total_rs": round(sum(r["plan"]["rs"] for r in wheel if r["plan"]["status"] in ("buy", "add"))), "wheel": wheel}
    (ROOT / "data" / "nd_wheel.json").write_text(json.dumps(out, separators=(",", ":")))
    st = lambda k: sum(r["plan"]["status"] == k for r in wheel)  # noqa: E731
    print(f"nd_wheel.json: as of {asof}; wheel buys {st('buy')}, full lot {st('full')}, waiting {st('wait')}, no lot {st('no_lot')}; missing {missing}")


main()
