"""Make the broker's own daily bar final for the signal day (user 2026-12-30: 'take AZ data based on refresh and treat that as final').

Rule already in force since 2026-11-13: a AZ bar REPLACES the price feed's bar for the same date. Until now only the cross-check and the swing chart
followed it; the signal engine read the Supertrend rows as published (built on the feed's bar, which can be a last-traded price captured before
the close settled), so the checker and the engine disagreed and guardrail F5 blocked every order (30 Dec 2026: BHARATFORG and HAL).

For every stock in data/az_bars_overlay.json whose published Supertrend row is dated the same day as the overlay's bar, recompute Supertrend(10,3) on the price
feed history with that bar swapped in (special sessions merged as everywhere else). When the result differs from the published row, the row's
colour / flip fields in data/cache/supertrend_full.json are overwritten (`broker_bar` = the date) and the change is listed in
data/broker_bar_applied.json. A stock with no overlay bar, or whose row is for another date, is never touched. Runs in refresh_*.py after the
signal audit and before the signal engine; the overlay is pulled by the refresh skill after the first rebuild, so the SECOND rebuild applies it.
Own copy per broker (AZ / ND share no code).

Usage: python az-live/scripts/apply_broker_bars.py [--dry-run]
"""
import argparse
import json
import sys
import warnings
from datetime import datetime, timedelta, timezone
from pathlib import Path

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parent.parent
DATA, CACHE = ROOT / "data", ROOT / "data" / "cache"
sys.path.insert(0, str(Path(__file__).resolve().parent))
from crosscheck_signals import supertrend, flip_state, apply_state   # noqa: E402
from special_sessions import dates as special_dates, merge as add_special   # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))
COLS = ["Open", "High", "Low", "Close", "Volume"]


def strip(s):
    return s[:-3] if s.endswith((".NS", ".BO")) else s


def with_bar(d, bar):
    """The history with the broker's bar for its date swapped in (replace the same date, else append), oldest first."""
    import pandas as pd
    row = pd.DataFrame([{"Open": bar["open"], "High": bar["high"], "Low": bar["low"], "Close": bar["close"], "Volume": bar.get("volume", 0)}],
                       index=pd.to_datetime([bar["date"]]))
    d = d[COLS]
    return pd.concat([d[~d.index.isin(row.index)], row]).sort_index()


def state_with_bar(d, bar, s, special):
    """Supertrend flip state of stock `s` on its feed history `d` with the broker bar final."""
    d2 = add_special(with_bar(d, bar), s)
    return flip_state(supertrend(d2["High"].tolist(), d2["Low"].tolist(), d2["Close"].tolist()), d2.index, set(special))


def same(e, b):
    recent = b["flip_date"] if (b["flip_cal"] is not None and b["flip_cal"] <= 10) else None
    return e.get("color") == b["colour"] and e.get("recent_flip_date") == recent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="report only, do not rewrite the cache")
    args = ap.parse_args()
    op = DATA / "az_bars_overlay.json"
    sp = CACHE / "supertrend_full.json"
    if not op.exists() or not sp.exists():
        print("broker bars: no overlay file or no screens; nothing to do")
        return
    overlay = json.loads(op.read_text()).get("bars", {})
    st = json.load(open(sp))
    rows = {strip(e["symbol"]): e for e in st.get("entries", [])}
    md = st.get("latest_market_date")
    todo = {}
    for s, bars in overlay.items():
        e = rows.get(s)
        b = next((x for x in bars if e and x["date"] == str(e.get("date"))), None)   # the bar for the day the published row was built on
        if b and (not md or b["date"] <= md):
            todo[s] = b
    if not todo:
        print("broker bars: no overlay bar matches a published row; nothing to do")
        return
    import yfinance as yf
    syms = sorted(todo)
    special = special_dates()
    df = yf.download([s + ".NS" for s in syms], period="15mo", auto_adjust=False, progress=False, group_by="ticker", threads=True)
    agreed, applied, skipped = 0, [], []
    for s in syms:
        e = rows[s]
        try:
            d = df[s + ".NS"].dropna(subset=["Close"]) if len(syms) > 1 else df.dropna(subset=["Close"])
        except Exception:
            d = None
        if d is None or d.empty:
            d = yf.download(s + ".NS", period="15mo", auto_adjust=False, progress=False, threads=False)
            d = d.droplevel(1, axis=1) if getattr(d.columns, "nlevels", 1) > 1 else d
            d = d.dropna(subset=["Close"]) if len(d) else d
        if d is None or len(d) < 100:
            skipped.append(s)
            continue
        d = d[[str(t.date()) <= todo[s]["date"] for t in d.index]]             # never past the row's date
        b = state_with_bar(d, todo[s], s, special)
        if same(e, b):
            agreed += 1
            continue
        pc, pf = e.get("color"), e.get("recent_flip_date")
        applied.append({"symbol": s, "date": todo[s]["date"], "broker_close": todo[s]["close"], "published": {"colour": pc, "flip_date": pf},
                        "now": {"colour": b["colour"], "flip_date": b["flip_date"], "flip_trading_days_ago": b["flip_td"]}})
        if not args.dry_run:
            apply_state(e, b)
            e["broker_bar"] = todo[s]["date"]
    doc = {"generated_at": datetime.now(IST).isoformat(timespec="seconds"), "market_data_date": md, "overlay_stocks": len(syms), "agreed": agreed,
           "applied": applied, "skipped_no_history": skipped, "dry_run": args.dry_run}
    if not args.dry_run:
        st["broker_bars"] = {"applied": [a["symbol"] for a in applied], "at": doc["generated_at"]}
        json.dump(st, open(sp, "w"))
        (DATA / "broker_bar_applied.json").write_text(json.dumps(doc, indent=1))
    print(f"broker bars: {len(syms)} stocks with a AZ bar, {agreed} agree with the published row, {len(applied)} changed, {len(skipped)} skipped")
    for a in applied:
        print(f"  CHANGED {a['symbol']:12} published {a['published']['colour']} (flip {a['published']['flip_date']}) -> {a['now']['colour']} (flip {a['now']['flip_date']}) on the AZ close {a['broker_close']}")


if __name__ == "__main__":
    main()
