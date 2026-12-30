"""Refresh the MF workspace (user 2026-12-30): daily NAV, 50-day EMA and the below-EMA alert for the funds in mf-live/data/rules.json.

NAV sources (public, no sign-in, no broker): the AMFI daily file (latest NAV of every scheme, official) and mfapi.in (full NAV history of one scheme;
it can trail AMFI by a few sessions). History already stored in mf_nav.json is kept and merged, so a day mfapi lacks today is filled once it catches up.
Writes mf-live/data/mf_nav.json. Places nothing, reads no broker.
    python mf-live/scripts/refresh_mf.py
"""
import json
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mf_calc import buy_amount, ema, state  # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "data"
IST = timezone(timedelta(hours=5, minutes=30))
KEEP = 780            # NAV days in mf_nav.json for the charts (about 3 years)
HIST = 1000           # NAV days stored in mf_history.json (the merge store, not loaded by the page); an EMA of 50 days is fully converged long before that
AMFI = "https://portal.amfiindia.com/spages/NAVAll.txt"
MFAPI = "https://api.mfapi.in/mf/{}"


def get(url, tries=4, timeout=60):
    err = None
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "tradeiq-mf"}), timeout=timeout).read()
        except Exception as e:                        # network, timeout, HTTP error: wait and retry
            err = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"{url}: {err}")


def amfi_latest(codes):
    out = {}
    for line in get(AMFI).decode("utf-8", "ignore").split("\n"):
        p = line.strip().split(";")
        if len(p) >= 6 and p[0].isdigit() and int(p[0]) in codes:
            try:
                out[int(p[0])] = (datetime.strptime(p[-1].strip(), "%d-%b-%Y").date().isoformat(), float(p[-2]))
            except ValueError:
                pass
    return out


def mfapi_history(code):
    d = json.loads(get(MFAPI.format(code)))["data"]
    return {datetime.strptime(r["date"], "%d-%m-%Y").date().isoformat(): float(r["nav"]) for r in d if r.get("nav") not in (None, "")}


def main():
    cfg = json.loads((DATA / "rules.json").read_text())
    n = cfg["rules"]["ema_days"]
    fh = DATA / "mf_history.json"
    old = {int(k): dict(v) for k, v in json.loads(fh.read_text()).items()} if fh.exists() else {}
    codes = [x["code"] for x in cfg["funds"]]
    try:
        latest = amfi_latest(set(codes))
    except Exception as e:
        latest = {}
        print("WARNING: AMFI daily file not fetched:", e)
    funds, today, hist = [], datetime.now(IST).date(), {}
    for x in cfg["funds"]:
        h = dict(old.get(x["code"], {}))
        try:
            h.update(mfapi_history(x["code"]))
        except Exception as e:
            print(f"WARNING: {x['code']} {x['short']}: history not fetched ({e}); using what is stored")
        if x["code"] in latest:
            h[latest[x["code"]][0]] = latest[x["code"]][1]
        if not h:
            print(f"ERROR: {x['short']}: no NAV at all"); continue
        dates = sorted(h)[-HIST:]
        h = {d: h[d] for d in dates}
        hist[x["code"]] = h
        navs = [h[d] for d in dates]
        e = ema(navs, n)
        em, pct, below, days = state(navs, e)
        age = (today - date.fromisoformat(dates[-1])).days
        funds.append({**x, "latest_date": dates[-1], "latest_nav": navs[-1], "ema": None if em is None else round(em, 4),
                      "pct_vs_ema": None if pct is None else round(pct, 2), "below": below, "days_below": days, "buy_rs": buy_amount(pct, cfg["rules"]["buy_tiers"]),
                      "nav_days": len(navs), "first_date": dates[0], "enough_history": em is not None, "stale": age > cfg["rules"]["stale_after_days"],
                      "series": {"d": dates[-KEEP:], "n": [round(v, 4) for v in navs[-KEEP:]], "e": [None if v is None else round(v, 4) for v in e[-KEEP:]]}})
    out = {"generated_at": datetime.now(IST).isoformat(timespec="seconds"), "source": "AMFI daily NAV file + mfapi.in history", "ema_days": n,
           "as_of": max((x["latest_date"] for x in funds), default=None), "buy_tiers": cfg["rules"]["buy_tiers"], "buy_total_rs": sum(x["buy_rs"] for x in funds), "funds": funds}
    (DATA / "mf_nav.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    fh.write_text(json.dumps({str(k): v for k, v in hist.items()}, separators=(",", ":")) + "\n")
    print(f"MF refresh: {len(funds)} of {len(codes)} funds, NAV to {out['as_of']}, {sum(x['below'] for x in funds)} below the {n}-day EMA, weekend buy Rs {out['buy_total_rs']:,}")
    print(f"{'Fund':20} {'NAV date':10} {'NAV':>10} {'EMA':>10} {'vs EMA':>8} {'days':>4} {'NAV days':>8} {'Buy Rs':>8}")
    for x in sorted(funds, key=lambda z: (z["pct_vs_ema"] is None, z["pct_vs_ema"] or 0)):
        print(f"{x['short']:20} {x['latest_date']:10} {x['latest_nav']:10.4f} {(x['ema'] or 0):10.4f} {('%+.2f%%' % x['pct_vs_ema']) if x['pct_vs_ema'] is not None else 'n/a':>8} {x['days_below']:4} {x['nav_days']:8} {x['buy_rs']:8,}"
              + ("  BELOW" if x["below"] else "") + ("  STALE" if x["stale"] else "") + ("" if x["enough_history"] else "  NO EMA (history under %d days)" % n))


if __name__ == "__main__":
    main()
