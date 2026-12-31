"""Next momentum rebalance dates (information only), the same calendar the Momentum page uses (js/11-momentum.js momRebal / momRebalWeek).
AZ and ND: rank on the last trading day of the month, orders at the next session's close. MC: rank on Thursday's close (the last trading day up to Thursday),
orders for the next session's open. Usage: python scripts/mom_next_rebalance.py [--today YYYY-MM-DD]"""
import argparse, json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IST = timezone(timedelta(hours=5, minutes=30))


def hol():
    f = ROOT / "market-data" / "nse_holidays.json"
    return set(json.loads(f.read_text()).get("holidays", [])) if f.exists() else set()


def off(d, h):
    return d.weekday() >= 5 or d.isoformat() in h


def last_trading_day(y, m, h):
    d = (date(y + (m == 12), m % 12 + 1, 1)) - timedelta(days=1)
    while off(d, h):
        d -= timedelta(days=1)
    return d


def next_session(d, h):
    n = d + timedelta(days=1)
    while off(n, h):
        n += timedelta(days=1)
    return n


def monthly(t, h):
    last = last_trading_day(t.year, t.month, h)
    if t > last:
        y, m = (t.year + (t.month == 12), t.month % 12 + 1); last = last_trading_day(y, m, h)
    return last, next_session(last, h)


def weekly(t, h):
    def last_of(d):
        while off(d, h):
            d -= timedelta(days=1)
        return d
    to_thu = 3 - t.weekday() if t.weekday() <= 3 else 10 - t.weekday()
    last = last_of(t + timedelta(days=to_thu)); order = next_session(last, h)
    if t > last and t > order:
        last = last_of(t + timedelta(days=to_thu + 7)); order = next_session(last, h)
    return last, order


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--today"); a = ap.parse_args()
    t = date.fromisoformat(a.today) if a.today else datetime.now(IST).date(); h = hol()
    for b, (last, order), how in (("AZ", monthly(t, h), "close"), ("ND", monthly(t, h), "close"), ("MC", weekly(t, h), "open")):
        print(f"{b}: next rebalance ranking on {last:%a %d %b %Y} close, orders at the next session's {how} ({order:%a %d %b %Y}), {(last - t).days} day(s) away")


if __name__ == "__main__":
    main()
