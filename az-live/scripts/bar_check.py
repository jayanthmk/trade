"""AZ bar check: are the price bars under the Supertrend signals the official ones? (user 2027-01-01; replaces the colour recompute of the cross-check)

Supertrend is a fixed function of the daily bars, so recomputing the colour adds nothing when the bars are right, and cannot be trusted when they are
wrong. This check therefore looks at the bars, against NSE's own end-of-day file (the official close, no login, published after the close):

  1. The last ~15 sessions of every stock in the price history (the backtester's stored bars) must all be there and must equal NSE's official close.
     The stored history is split- and dividend-adjusted and NSE's close is raw, so a difference is allowed only where a split or a cash dividend
     explains it: a dividend within the next 15 sessions (difference = the dividend, or the ratio 1 - dividend / close, within Rs 0.05 or 0.3%), or a split in the window (the raw / stored
     ratio is a whole number of 2 or more, within 0.5%). Anything else, or a missing session, is a PROBLEM.
  2. The close the signal was built on (the Supertrend row for the market date, which includes a provisional roll-forward) must equal NSE's close
     for that date, else PROBLEM.

A signal stock with a problem is `flagged` (written to data/signal_crosscheck.json in the old schema, advisory like before: the order skill still
shows it); `heal` writes NSE's official bar for the market date into data/az_bars_overlay.json for any F&O or held stock whose Supertrend row disagrees
with it, so the existing apply_broker_bars.py step rewrites the row (no broker needed). No signal is blocked here.

Store: data/nse_closes.json = official closes of the F&O list + holdings + signal stocks for the last 25 sessions (only missing sessions are downloaded).

  python az-live/scripts/bar_check.py heal [--checkpoints DIR]   # update the store, write official bars for disagreeing rows into the overlay
  python az-live/scripts/bar_check.py check [--checkpoints DIR]  # verify the signals' stocks, write data/signal_crosscheck.json
Own copy per broker (AZ and ND share no code).
"""
import argparse
import csv
import io
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # az-live/
DATA = ROOT / "data"
STORE = DATA / "nse_closes.json"
IST = timezone(timedelta(hours=5, minutes=30))
URL = "https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{d}.csv"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36", "Accept": "*/*"}
KEEP = 25                  # sessions kept in the store
WINDOW = 15                # sessions compared
ABS_TOL, REL_TOL = 0.05, 0.0005
DIV_ABS, DIV_REL = 0.05, 0.003
SPLIT_TOL = 0.005
DIV_LOOKAHEAD = 15         # sessions before an ex-date that the stored history may have been adjusted


def holidays():
    try:
        return set(json.loads((ROOT.parent / "market-data" / "nse_holidays.json").read_text()).get("holidays", []))
    except Exception:
        return set()


def sessions(n, hol, today=None):
    """The last n weekdays up to today (IST) that are not NSE holidays, oldest first."""
    d, out = today or datetime.now(IST).date(), []
    while len(out) < n + 3:
        if d.weekday() < 5 and d.isoformat() not in hol:
            out.append(d)
        d -= timedelta(days=1)
    return sorted(out)[-(n + 3):]


SERIES = ("EQ", "BE", "BZ")      # plain equity, trade-for-trade and trade-for-trade with a surveillance flag; EQ wins when a symbol has several rows


def parse_day(text, wanted):
    """{symbol: {o,h,l,c,v}} for the EQ / BE / BZ rows of one NSE file, for the symbols in `wanted`."""
    out, rank = {}, {}
    for x in csv.DictReader(io.StringIO(text), skipinitialspace=True):
        ser = (x.get("SERIES") or "").strip()
        if ser not in SERIES:
            continue
        s = x["SYMBOL"].strip()
        if s not in wanted or (s in out and SERIES.index(ser) >= rank[s]):
            continue
        try:
            out[s] = {"o": float(x["OPEN_PRICE"]), "h": float(x["HIGH_PRICE"]), "l": float(x["LOW_PRICE"]), "c": float(x["CLOSE_PRICE"]),
                      "v": int(float(x["TTL_TRD_QNTY"]))}
            rank[s] = SERIES.index(ser)
        except (ValueError, KeyError):
            continue
    return out


def universe():
    """Symbols to keep official closes for: the F&O list, every holding (pledged included), the extra swing stocks and the signal stocks."""
    syms = set()
    for f, key in (("fno_universe.json", "symbols"),):
        try:
            syms |= set(json.loads((DATA / f).read_text())[key])
        except Exception:
            pass
    try:
        syms |= {h["symbol"] for h in json.loads((DATA / "holdings_snapshot.json").read_text())["holdings"]}
    except Exception:
        pass
    try:
        syms |= set(json.loads((DATA / "swing_extra.json").read_text()).get("symbols", {}))
    except Exception:
        pass
    try:
        sig = json.loads((ROOT / "az_live_signals.json").read_text())
        for k in ("entries", "exits", "addons"):
            syms |= {r["symbol"] for r in sig.get(k, [])}
    except Exception:
        pass
    return syms


def fetch_rows(d, wanted, fetch=None):
    """{symbol: ohlcv} of one session from NSE's file, or None when the file is not available."""
    import requests
    fetch = fetch or (lambda d: requests.get(URL.format(d=d.strftime("%d%m%Y")), headers=UA, timeout=30))
    try:
        r = fetch(d)
    except Exception as e:
        print(f"  NSE file {d}: {type(e).__name__}, skipped")
        return None
    if r.status_code != 200 or b"<html" in r.content[:200].lower():
        print(f"  NSE file {d}: not available (HTTP {r.status_code}), skipped")
        return None
    rows = parse_day(r.text, wanted)
    if len(rows) < 0.5 * len(wanted):
        print(f"  NSE file {d}: only {len(rows)} of {len(wanted)} symbols, skipped")
        return None
    return rows


def update_store(fetch=None, today=None):
    """Download the sessions the store lacks (all of them again when a new symbol has joined the universe). Returns (store, newest) where newest =
    (date, {symbol: ohlcv}) of the newest session fetched in this run, or None when nothing new was fetched."""
    try:
        store = json.loads(STORE.read_text())
    except Exception:
        store = {"days": {}}
    wanted = universe()
    refetch = bool(wanted - set(store.get("symbols", []))) or store.get("series") != list(SERIES)   # a new symbol, or a store built before BE / BZ rows counted
    hol = holidays()
    newest = None
    for d in sessions(WINDOW, hol, today):
        k = d.isoformat()
        if k in store["days"] and not refetch:
            continue
        rows = fetch_rows(d, wanted, fetch)
        if rows is None:
            continue
        store["days"][k] = {s: v["c"] for s, v in rows.items()}
        newest = (k, rows)
    keep = sorted(store["days"])[-KEEP:]
    store["days"] = {k: store["days"][k] for k in keep}
    store["as_of"] = keep[-1] if keep else None
    store["symbols"] = sorted(wanted)
    store["series"] = list(SERIES)
    store["source"] = "NSE end-of-day cash file (sec_bhavdata_full), series EQ, BE or BZ, official close"
    return store, newest


def explained(feed, nse, later_div, split_in_window):
    """Is a feed-vs-NSE difference on one session explained by an adjustment? later_div = [(dividend, reference close)] of the cash dividends with
    an ex-date within the next DIV_LOOKAHEAD sessions; split_in_window = a split exists later in the window. The stored history is adjusted either
    by subtracting the dividend (older bars only a few sessions back) or by scaling with 1 - dividend / close (back-adjusted series), so both are accepted."""
    if abs(feed - nse) <= max(ABS_TOL, REL_TOL * nse):
        return True
    if later_div:
        tot = sum(d for d, _ in later_div)
        if abs((nse - feed) - tot) <= max(DIV_ABS, DIV_REL * nse):
            return True
        factor = 1.0
        for d, ref in later_div:
            factor *= 1.0 - d / ref if ref else 1.0
        if nse > 0 and abs(feed / nse - factor) <= DIV_REL:
            return True
    if split_in_window and feed > 0:
        r = nse / feed
        if r >= 1.95 and abs(r - round(r)) <= SPLIT_TOL * r:
            return True
    return False


def check_history(df, nse_days, days):
    """Compare one stock's stored bars with NSE's closes over `days` (ISO dates, oldest first). Returns a list of problem strings.
    df: DataFrame with a date index and Close, Dividends, Stock Splits columns."""
    problems = []
    idx = {str(i.date()): k for k, i in enumerate(df.index)}
    closes, divs, splits = df["Close"].tolist(), df["Dividends"].tolist(), df["Stock Splits"].tolist()
    win_ix = [idx[d] for d in days if d in idx]
    split_dates = {days[j] for j, d in enumerate(days) if d in idx and splits[idx[d]] and splits[idx[d]] > 0}
    for pos, d in enumerate(days):
        if d not in nse_days:
            continue
        if d not in idx:
            problems.append(f"{d}: session missing from the price history")
            continue
        k = idx[d]
        later = [(divs[j], closes[j - 1]) for j in range(k + 1, min(len(divs), k + 1 + DIV_LOOKAHEAD)) if divs[j] and divs[j] > 0]
        split_later = any(sd > d for sd in split_dates)
        if not explained(closes[k], nse_days[d], later, split_later):
            problems.append(f"{d}: history {closes[k]:.2f} vs NSE official {nse_days[d]:.2f}")
    return problems


def load_df(raw, sym):
    import pandas as pd
    p = Path(raw) / f"{sym}_NS.parquet"
    if not p.exists():
        return None
    df = pd.read_parquet(p)
    df.index = pd.to_datetime(df.index).tz_localize(None).normalize()
    for c in ("Dividends", "Stock Splits"):
        if c not in df.columns:
            df[c] = 0.0
    return df


def heal(store, newest):
    """Write NSE's official bar for the market date into the overlay for stocks whose Supertrend row disagrees with it."""
    try:
        cache = json.loads((DATA / "cache" / "supertrend_full.json").read_text())
    except Exception:
        print("heal: no supertrend_full.json, nothing to do")
        return 0
    md = cache.get("latest_market_date")
    wanted = universe()
    rows = newest[1] if newest and newest[0] == md else fetch_rows(datetime.strptime(md, "%Y-%m-%d").date(), wanted)
    if rows is None:
        print(f"heal: NSE file for the market date {md} is not available, nothing to do")
        return 0
    fix = {}
    for e in cache.get("entries", []):
        s = e["symbol"][:-3] if e["symbol"].endswith(".NS") else e["symbol"]
        if s not in wanted or s not in rows or e.get("date") != md:
            continue
        if abs(e["close"] - rows[s]["c"]) > max(ABS_TOL, REL_TOL * rows[s]["c"]):
            fix[s] = rows[s]
    if not fix:
        print("heal: every Supertrend row agrees with NSE's official close")
        return 0
    p = DATA / "az_bars_overlay.json"
    try:
        ov = json.loads(p.read_text())
    except Exception:
        ov = {"bars": {}}
    ov.setdefault("bars", {})
    for s, r in fix.items():
        bars = [b for b in ov["bars"].get(s, []) if b["date"] != md]
        bars.append({"date": md, "open": r["o"], "high": r["h"], "low": r["l"], "close": r["c"], "volume": r["v"]})
        ov["bars"][s] = sorted(bars, key=lambda b: b["date"])
    ov["fetched_at"] = datetime.now(IST).isoformat(timespec="seconds")
    ov["source"] = (ov.get("source") or "") + ("; " if ov.get("source") else "") + "NSE official bars for disagreeing rows"
    p.write_text(json.dumps(ov, indent=1))
    print(f"heal: {len(fix)} stock(s) had a Supertrend row that disagrees with NSE's official bar; official bar written to the overlay: {', '.join(sorted(fix))}")
    return len(fix)


def check(store, raw):
    sig = json.loads((ROOT / "az_live_signals.json").read_text())
    md = sig.get("market_data_date")
    todo = ([("entry", r) for r in sig.get("entries", [])] + [("addon", r) for r in sig.get("addons", [])] + [("exit", r) for r in sig.get("exits", [])])
    days = [d for d in sorted(store["days"]) if d <= (md or "9999")][-WINDOW:]
    nse_by_sym = {}
    for d in days:
        for s, c in store["days"][d].items():
            nse_by_sym.setdefault(s, {})[d] = c
    try:
        cache = json.loads((DATA / "cache" / "supertrend_full.json").read_text())
        row = {(e["symbol"][:-3] if e["symbol"].endswith(".NS") else e["symbol"]): e for e in cache.get("entries", [])}
    except Exception:
        row = {}
    results = []
    for kind, r in todo:
        s = r["symbol"]
        res = {"symbol": s, "kind": kind, "ok": True, "reasons": [], "mode": "bars"}
        nse = nse_by_sym.get(s, {})
        e = row.get(s)
        pub_close = r.get("cmp") if kind != "entry" else r.get("close")
        if md and md in nse and e is not None and e.get("date") == md:
            res["close"], res["published_close"], res["nse_close"] = round(e["close"], 2), pub_close, nse[md]
            if abs(e["close"] - nse[md]) > max(ABS_TOL, REL_TOL * nse[md]):
                res["reasons"].append(f"signal close {e['close']:.2f} differs from NSE's official close {nse[md]:.2f} on {md}")
        elif md and md not in nse:
            res["reasons"].append(f"no official NSE close for {md} in the store (file not published yet, or the stock trades in a series other than EQ, BE or BZ)")
        elif e is not None and e.get("date") != md:
            res["reasons"].append(f"Supertrend row is dated {e.get('date')}, signals are dated {md}")
        df = load_df(raw, s) if raw else None
        if df is None:
            res["note"] = "price history not available here: the last close is checked, the 15-session history is not"
        else:
            hist_days = [d for d in days if d in nse]
            probs = check_history(df, nse, hist_days)
            # the market date may exist only as a provisional roll-forward (not yet in the stored history): step 2 above covers it
            probs = [p for p in probs if not (md and p.startswith(md + ": session missing") and res.get("nse_close") is not None)]
            res["reasons"] += probs
            res["history_sessions_checked"] = len(hist_days)
        res["flagged"] = bool(res["reasons"])
        res["ok"] = True          # advisory, like the colour cross-check since 2026-11-16: the signal stands and the reasons are shown
        results.append(res)
    bad = [x for x in results if x["flagged"]]
    out = {"generated_at": datetime.now(timezone.utc).isoformat(), "market_data_date": md, "mode": "bars",
           "official_closes_through": store.get("as_of"), "sessions_compared": len(days), "checked": len(results), "flagged": len(bad), "results": results}
    (DATA / "signal_crosscheck.json").write_text(json.dumps(out, indent=1))
    print(f"bar check of {len(results)} signals (market data {md}, {len(days)} sessions vs NSE official): {len(results) - len(bad)} confirmed, {len(bad)} flagged")
    for x in bad:
        print(f"  FLAG {x['kind']:5} {x['symbol']:12} " + "; ".join(x["reasons"]))
    return len(bad)


def split_candidates(store, raw):
    """Stocks whose stored history differs from NSE's official close by a whole ratio (2 or more) on some session of the window with NO split on
    the feed's record: a split or bonus the feed adjusted for but never recorded (SBCL 2026-12). Information only: written to
    data/split_candidates.json for the user's yes before anything goes into corporate_actions.json (guardrail I8)."""
    days = sorted(store["days"])[-WINDOW:]
    out = []
    for s in sorted(store.get("symbols", [])):
        df = load_df(raw, s) if raw else None
        if df is None:
            continue
        idx = {str(i.date()): k for k, i in enumerate(df.index)}
        closes, splits = df["Close"].tolist(), df["Stock Splits"].tolist()
        hits = []
        for d in days:
            c = store["days"][d].get(s)
            if c is None or d not in idx or closes[idx[d]] <= 0:
                continue
            feed = closes[idx[d]]
            if any(splits[idx[x]] and splits[idx[x]] > 0 for x in days if x in idx and x >= d):
                continue                       # a recorded split explains it
            r = c / feed
            if r >= 1.95 and abs(r - round(r)) <= SPLIT_TOL * r:
                hits.append((d, round(r)))
        if hits:
            out.append({"symbol": s, "ratio": hits[0][1], "first_date": hits[0][0], "last_date": hits[-1][0], "sessions": len(hits),
                        "note": "history is about 1/%d of NSE's official close with no split on the feed's record: record it in corporate_actions.json only on the user's ratio" % hits[0][1]})
    (DATA / "split_candidates.json").write_text(json.dumps({"generated_at": datetime.now(timezone.utc).isoformat(), "window": days[:1] + days[-1:], "candidates": out}, indent=1))
    print(f"split candidates: {len(out)}" + ("" if not out else " - " + ", ".join(f"{x['symbol']} 1:{x['ratio']}" for x in out)))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["heal", "check"])
    ap.add_argument("--checkpoints", help="folder of <SYMBOL>_NS.parquet price bars (default: backtester/checkpoints/raw, then tmp/backtester_checkpoints/checkpoints/raw)")
    a = ap.parse_args()
    raw = a.checkpoints or os.environ.get("BAR_CHECK_CHECKPOINTS")
    if not raw:
        for c in (ROOT.parent / "backtester" / "checkpoints" / "raw", ROOT.parent / "tmp" / "backtester_checkpoints" / "checkpoints" / "raw"):
            if c.exists():
                raw = str(c)
                break
    store, newest = update_store()
    STORE.write_text(json.dumps(store, separators=(",", ":")))
    print(f"NSE official closes: {len(store['days'])} sessions, newest {store.get('as_of')}")
    if a.cmd == "heal":
        heal(store, newest)
    else:
        check(store, raw)
        split_candidates(store, raw)


if __name__ == "__main__":
    main()
