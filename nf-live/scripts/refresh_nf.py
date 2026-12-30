"""Refresh the NF workspace (user 2026-12-30): Nifty 50 daily candles with the 10 / 20 / 50 / 100 / 200 EMA, the cross events and the hedge ladder state.

    python nf-live/scripts/refresh_nf.py

Source: daily candles of ^NSEI from the price feed (about 10 years so the 200 EMA is converged). Only COMPLETED sessions count: today's bar is dropped until 15:45 IST.
Writes nf-live/data/nf_chart.json (what the page reads: the last KEEP sessions with open / high / low / close, each EMA and the open tranche count, the per-EMA state, the cross events).
Information only: no order, no broker.
"""
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from nf_calc import below, crosses, ema, open_count  # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))
URL = "https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?range=10y&interval=1d"
KEEP = 520          # sessions stored for the page (about 2 years)
EVENTS = 60         # most recent cross events stored


def get(url, tries=4, timeout=40):
    last = None
    for i in range(tries):
        try:
            return json.loads(urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=timeout).read())
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    raise SystemExit(f"price feed failed after {tries} tries: {last}")


def bars():
    r = get(URL)["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    now = datetime.now(IST)
    out = []
    for t, o, h, l, c in zip(r["timestamp"], q["open"], q["high"], q["low"], q["close"]):
        if None in (o, h, l, c):
            continue
        d = datetime.fromtimestamp(t, IST).date()
        if d == now.date() and (now.hour, now.minute) < (15, 45):
            continue                                              # today's bar is still forming
        out.append((d.isoformat(), round(o, 2), round(h, 2), round(l, 2), round(c, 2)))
    out = sorted({b[0]: b for b in out}.values())
    return out


def main():
    cfg = json.loads((ROOT / "data" / "rules.json").read_text())["rules"]
    ns = cfg["emas"]
    B = bars()
    if len(B) < max(ns) + 10:
        raise SystemExit(f"only {len(B)} sessions: not enough for the {max(ns)} EMA")
    dates = [b[0] for b in B]; closes = [b[4] for b in B]
    S = {n: ema(closes, n) for n in ns}
    cnt = [open_count(closes[i], [S[n][i] for n in ns]) for i in range(len(B))]
    ev = crosses(dates, closes, S)
    for e in ev:
        e["open_after"] = cnt[dates.index(e["date"])]
    last = len(B) - 1
    state = []
    for n in ns:
        side = below(closes[last], S[n][last])
        run = 1
        while run <= last and below(closes[last - run], S[n][last - run]) == side:
            run += 1
        mine = [e for e in ev if e["ema"] == n]
        state.append({"ema": n, "value": round(S[n][last], 2), "below": side, "pct": round((closes[last] / S[n][last] - 1) * 100, 2), "sessions": run,
                      "last_cross": mine[-1]["date"] if mine else None, "last_dir": mine[-1]["dir"] if mine else None})
    k = max(0, len(B) - KEEP)
    out = {"info_only": True, "generated_at": datetime.now(IST).isoformat(timespec="seconds"), "source": "price feed, ^NSEI daily", "as_of": dates[last], "emas": ns,
           "tranches": cfg["tranches"], "close": closes[last], "prev_close": closes[last - 1], "open_tranches": cnt[last], "prev_open_tranches": cnt[last - 1], "state": state,
           "latest_events": [e for e in ev if e["date"] == dates[last]], "events": ev[-EVENTS:], "sessions": len(B),
           "bars": {"d": dates[k:], "o": [b[1] for b in B[k:]], "h": [b[2] for b in B[k:]], "l": [b[3] for b in B[k:]], "c": closes[k:], "n": cnt[k:],
                    "e": {str(n): [None if v is None else round(v, 2) for v in S[n][k:]] for n in ns}}}
    (ROOT / "data" / "nf_chart.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"NF refresh: Nifty {closes[last]:,.2f} on {dates[last]} ({len(B)} sessions), open tranches {cnt[last]} of {cfg['tranches']} (was {cnt[last - 1]})")
    print(f"{'EMA':>5} {'value':>10} {'vs EMA':>8} {'side':>6} {'sessions':>8}  last cross")
    for s in state:
        print(f"{s['ema']:5} {s['value']:10,.2f} {s['pct']:+7.2f}% {'BELOW' if s['below'] else 'above':>6} {s['sessions']:8}  {s['last_cross']} {s['last_dir'] or ''}")
    for e in out["latest_events"]:
        print(f"CROSS {e['date']}: close {'below' if e['dir'] == 'down' else 'above'} EMA {e['ema']} -> {'sell a tranche' if e['dir'] == 'down' else 'close a tranche'}")


if __name__ == "__main__":
    main()
