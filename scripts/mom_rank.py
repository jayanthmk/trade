#!/usr/bin/env python3
"""Monthly momentum ranking for AZ, ND and MC (user, 2026-12-28). INFORMATION ONLY: no page, signal, guardrail or order reads it.

One rule set, three separate universes (no stock is in two of them):
  AZ  Nifty F&O                                         (az-live/data/fno_universe.json, AZ's own list)
  ND  Nifty 500 less F&O                                (market-data/mom_lists.json)
  MC  everything else (user 2026-12-29): every stock in the backtester's price files that is not F&O, not in the Nifty 500 and not an ETF
Rule (backtested in mc-live/scripts/backtest_mom_robust.py and the 2026-12-29 universe tests; rule-based tests say plan on 15-25%, not the 28-35% of today's lists):
  score = average of Wilder RSI(63), RSI(126), RSI(252) on daily closes (about 3, 6 and 12 months), needs 504 closes (about two years: user 2026-12-29), because the smoothed RSI of a younger stock is dominated by its listing-month run;
  rank on the last trading day of each month; orders (by hand) at the next session's close;
  hold the top 20 at equal weight, whole shares; sell a holding whose rank is below 40; fill each empty slot with the
  best-ranked stock not held. No stops, no market filter, no 200 EMA filter.
  Liquidity (user 2026-12-29, all three MOM portfolios): rank everyone, then skip any stock under Rs 1 Cr a day (median of the last 60 sessions' close x volume);
  the buy list and the sell-below-40 test use the rank among the liquid stocks only, so a holding that turns illiquid is sold.
Data hygiene as in the backtest: a single-day close move beyond +-60% is treated as a bad print (circuits are 20%) and blanked.

  python scripts/mom_rank.py --refresh-lists        # download the Nifty 500 and Microcap 250 lists, snapshot F&O -> market-data/mom_lists.json
  python scripts/mom_rank.py --broker az|nd|mc|all  # rank, write <broker>-live/data/mom_rank.json, print the tables
  options: --as-of YYYY-MM-DD (rank as of an earlier date), --checkpoints DIR (parquet folder; default: git cache in tmp/)
Your holdings of a MOM portfolio: <broker>-live/data/mom_portfolio.json {"holdings": ["SYM", ...]} (optional; empty = nothing held yet).
Prices: the backtester's one-parquet-file-per-stock bars on the `backfill-checkpoints` branch (same source as MC's other scripts).
"""
import argparse
import csv
import io
import json
import subprocess
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
IST = timezone(timedelta(hours=5, minutes=30))
LISTS = ROOT / "market-data" / "mom_lists.json"
HOLIDAYS = ROOT / "market-data" / "nse_holidays.json"
NSE = "https://nsearchives.nseindia.com/content/indices/"
REPO, BRANCH = "https://github.com/jayanthmk/trade", "backfill-checkpoints"
ALIAS = {"ICICILIFE": "ICICIPRULI"}  # renamed stock: the price file still carries the old symbol
RULE = {"score": "mean of Wilder RSI over 63, 126, 252 sessions", "rebalance": "last trading day of the month, orders at the next session's close",
        "hold": 20, "sell_below_rank": 40, "min_closes": 504, "bad_move_blank_pct": 60, "weights": "equal",
        "min_traded_cr": 1.0, "liquidity": "after ranking, skip a stock under Rs 1 Cr a day (60-session median traded value); ranks and the sell-below-40 test count liquid stocks only"}
LIQ_MIN_CR = RULE["min_traded_cr"]
NON_STOCKS = {"GOLDBEES", "LIQUIDCASE", "MIDCAPETF", "NIFTYIETF", "SMALLCAP"}   # ETFs that sit in the backtester's price files; any symbol ending BEES / ETF is skipped too
PERIODS = (63, 126, 252)
BROKERS = ("az", "nd", "mc")
SLEEVE_CAPITAL = {"az": 200_000, "nd": 200_000, "mc": 200_000}   # user 2026-12-30: all three MOM portfolios start at Rs2 lakh (was AZ and ND Rs20 lakh, 2026-12-28) and grow by deposits (--deposit); 20 positions at 5% each, a Rs10,000 slot


def fetch_rows(name):
    req = urllib.request.Request(NSE + name, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return list(csv.DictReader(io.StringIO(r.read().decode("utf-8-sig"))))


def fetch_csv(name):
    return [row["Symbol"].strip() for row in fetch_rows(name)]


def refresh_lists():
    r500, rmic = fetch_rows("ind_nifty500list.csv"), fetch_rows("ind_niftymicrocap250_list.csv")
    n500, micro = [r["Symbol"].strip() for r in r500], [r["Symbol"].strip() for r in rmic]
    names = {r["Symbol"].strip(): r.get("Company Name", "").strip() for r in r500 + rmic}
    industry = {r["Symbol"].strip(): r.get("Industry", "").strip() for r in r500 + rmic}
    fno = json.loads((ROOT / "az-live" / "data" / "fno_universe.json").read_text())
    out = {"fetched_at": datetime.now(IST).isoformat(timespec="seconds"),
           "source": "NSE archive ind_nifty500list.csv and ind_niftymicrocap250_list.csv (public); the F&O list here is a snapshot for the backtests only; the ranking reads the live AZ list",
           "fno_month": fno.get("month"), "nifty500": sorted(n500), "microcap250": sorted(micro), "fno": sorted(fno["symbols"]),
           "names": dict(sorted(names.items())), "industry": dict(sorted(industry.items()))}
    LISTS.write_text(json.dumps(out, indent=1) + "\n")
    print(f"lists saved: Nifty 500 {len(n500)}, Microcap 250 {len(micro)}, F&O snapshot {len(out['fno'])} ({out['fno_month']}; the ranking reads the live list)")


def fno_live():
    """The F&O list straight from the AZ workspace (user 2026-12-29: one source, no copy). Refuses a list from an earlier month than today:
    the monthly F&O revision is downloaded by the first /az-refresh of each month, so run that first."""
    d = json.loads((ROOT / "az-live" / "data" / "fno_universe.json").read_text())
    now = datetime.now(IST).strftime("%Y-%m")
    if (d.get("month") or "") < now:
        sys.exit(f"REFUSED: the F&O list is from {d.get('month')} but it is {now}. Run /az-refresh first (it downloads the monthly list), then rerun this.")
    return d


def is_etf(s):
    return s in NON_STOCKS or s.endswith("BEES") or s.endswith("ETF")


def price_file(raw, s):
    """The stock's parquet file: the NSE file, else the BSE-only one. None when there is none."""
    s = ALIAS.get(s, s)
    for suf in ("_NS", "_BO"):
        f = raw / f"{s}{suf}.parquet"
        if f.exists():
            return f
    f = BSE_DIR / f"{s}_BO.parquet"       # BSE-only stocks (user 2026-12-31): bars kept in the repo by scripts/fetch_bse_bars.py
    return f if f.exists() else None


BSE_DIR = ROOT / "market-data" / "bse_bars"


def bse_only():
    """Symbols whose bars come from BSE (no NSE listing): the backtester's own `_BO` files that have no `_NS` twin, plus the repo registry
    written by scripts/fetch_bse_bars.py (the fallback for a stock the backtester does not have yet)."""
    f = ROOT / "market-data" / "bse_only.json"
    out = set(json.loads(f.read_text())) if f.exists() else set()
    raw = ROOT / "tmp" / "backtester_checkpoints" / "checkpoints" / "raw"
    if raw.exists():
        out |= {x.name[:-len("_BO.parquet")] for x in raw.glob("*_BO.parquet") if not (raw / (x.name[:-len("_BO.parquet")] + "_NS.parquet")).exists()}
    return out


ND_STATIC_FILE = ROOT / "nd-live" / "data" / "nd_static_universe.json"


def nd_static():
    return json.loads(ND_STATIC_FILE.read_text()) if ND_STATIC_FILE.exists() else None


def universe(broker, raw=None):
    """Symbols of one MOM portfolio plus a short description."""
    if broker == "az":
        d = fno_live()
        return sorted(set(d["symbols"])), f"Nifty F&O ({d.get('month')})"
    L = json.loads(LISTS.read_text())
    n500, fno = set(L["nifty500"]), set(fno_live()["symbols"])
    if broker == "nd":
        nst = nd_static()
        if nst is not None:      # the user's own list, F&O members removed again every run (user 2026-12-31)
            keep = sorted(x for x in nst["symbols"] if x not in fno)
            return keep, f"ND static list ({len(keep)} stocks, loaded {nst['loaded_at'][:10]}), F&O members removed"
        return sorted(n500 - fno), f"Nifty 500 less F&O (lists fetched {L['fetched_at'][:10]})"
    if raw is None:
        sys.exit("REFUSED: the MC universe is read from the price files; pass the checkpoints folder")
    stems = {f.name[:-len(".parquet")][:-3] for f in raw.glob("*.parquet")}
    return sorted(s for s in stems if s not in n500 and s not in fno and not is_etf(s)), \
        f"Everything else: price-file stocks not in F&O or the Nifty 500, no ETFs (Nifty 500 fetched {L['fetched_at'][:10]})"


def sync_checkpoints(dest):
    if (dest / ".git").exists():
        subprocess.run(["git", "-C", str(dest), "fetch", "-q", "--depth", "1", "origin", BRANCH], check=True)
        subprocess.run(["git", "-C", str(dest), "reset", "-q", "--hard", "FETCH_HEAD"], check=True)
    else:
        dest.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "-q", "--depth", "1", "--branch", BRANCH, REPO, str(dest)], check=True)
    return dest / "checkpoints" / "raw"


def rsi_wilder(c, n):
    """Standard Wilder RSI, the one TradingView, charting packages and TA-Lib show (user 2026-12-30): the first average gain and loss are the plain
    mean of the first n daily changes, then each day smooths with alpha = 1/n. NaN before n changes exist. The earlier version seeded the average with the
    first day's change alone, which let a listing-day pop dominate RSI 126 / 252 of any stock under about 1,000 closes (OLAELEC read 80 against 46)."""
    d = c.diff().iloc[1:]
    if len(d) < n:
        return pd.Series(np.nan, index=c.index)
    up, dn = d.clip(lower=0).copy(), (-d.clip(upper=0)).copy()
    up.iloc[:n - 1] = np.nan; up.iloc[n - 1] = d.clip(lower=0).iloc[:n].mean()    # seed = simple mean of the first n changes
    dn.iloc[:n - 1] = np.nan; dn.iloc[n - 1] = (-d.clip(upper=0)).iloc[:n].mean()
    up = up.ewm(alpha=1 / n, adjust=False).mean(); dn = dn.ewm(alpha=1 / n, adjust=False).mean()
    r = 100 - 100 / (1 + up / dn.where(dn != 0))
    r = r.where(~((dn == 0) & (up > 0)), 100.0)                                   # no losses at all: RSI 100
    return r.reindex(c.index)


def is_rebalance_day(d):
    """True when d is the last trading day of its month (weekends and the NSE holiday list)."""
    hol = set(json.loads(HOLIDAYS.read_text()).get("holidays", [])) if HOLIDAYS.exists() else set()
    n = d + timedelta(days=1)
    while n.weekday() >= 5 or n.isoformat() in hol:
        n += timedelta(days=1)
    return n.month != d.month


def score_stock(f, as_of):
    """(row, warning). row = dict(score, rsi63, rsi126, rsi252, close, last) or None."""
    d = pd.read_parquet(f, columns=["Close", "Volume"])
    d = d[~d.index.duplicated()].sort_index()
    d = d[d.index <= as_of]
    c = d["Close"].dropna()
    tv = (d["Close"] * d["Volume"]).dropna().tail(60)
    tv_cr = float(tv.median() / 1e7) if len(tv) else 0.0
    if len(c) < 2:
        return None, "no bars"
    for a in load_adjustments().get(Path(str(f)).name[:-len("_NS.parquet")], []):       # unadjusted corporate actions on file (mc-live/data/price_adjustments.json)
        c = c.where(c.index >= pd.Timestamp(a["date"]), c / float(a["ratio"]))
    blanked = 0
    mv = (c / c.shift(1) - 1).abs() > RULE["bad_move_blank_pct"] / 100
    if mv.any():
        blanked = int(mv.sum()); c = c[~mv]
    if (as_of - c.index[-1]).days > 10:
        return None, f"stale: last bar {c.index[-1].date()}"
    if len(c) < RULE["min_closes"]:
        return None, f"short history: {len(c)} closes"
    r = {n: rsi_wilder(c, n).iloc[-1] for n in PERIODS}
    if any(np.isnan(v) for v in r.values()):
        return None, "RSI undefined"
    row = {"score": float(np.mean(list(r.values()))), "rsi63": float(r[63]), "rsi126": float(r[126]), "rsi252": float(r[252]),
           "close": float(c.iloc[-1]), "last": str(c.index[-1].date()), "tv_cr": tv_cr}
    return row, (f"{blanked} bad-move close(s) blanked" if blanked else None)


def sector_name_maps(broker):
    """(sector, name) lookups: the broker's own sector file where it has one (AZ, ND), else NSE's industry column from the list snapshot."""
    L = json.loads(LISTS.read_text())
    own = {}
    f = ROOT / f"{broker}-live" / "data" / "equity_sectors.json"
    if f.exists():
        own = json.loads(f.read_text())
    ind, nm = L.get("industry", {}), dict(L.get("names", {}))
    gen = json.loads((ROOT / "az-live" / "data" / "equity_sectors.json").read_text())   # the shared symbol -> sector map, fallback only
    mcu = ROOT / "mc-live" / "data" / "mc_universe.json"
    if broker == "mc" and mcu.exists():
        for r in json.loads(mcu.read_text()).get("stocks", []):
            nm.setdefault(r["symbol"], r.get("name", ""))
    smap = ROOT / "market-data" / "sector_map.json"   # one naming style for AZ, ND and MC: the user's Industry Group (scripts/load_sector_map.py)
    csv_ind = json.loads(smap.read_text()) if smap.exists() else {}
    def sector(s):
        for src in (csv_ind, own, ind, gen):   # the shared Industry Group map first; the older sources only for a stock not in it
            v = src.get(s)
            v = v.get("sector") if isinstance(v, dict) else v
            if v:
                return v
        return ""
    bn = json.loads((ROOT / "backtester" / "data" / "equity_names.json").read_text()) if (ROOT / "backtester" / "data" / "equity_names.json").exists() else {}
    return sector, (lambda s: nm.get(s) or bn.get(s, ""))


CHART_TOP, CHART_BARS = 100, 126


def write_chart(broker, raw, as_of, syms):
    """Daily candles + 50 EMA for the hover chart on the Momentum page (user 2026-12-29: 'no candle chart while I hover').
    Only the liquid top CHART_TOP ranks and the held stocks carry one: the full table has up to 2,000 rows."""
    out = {}
    for s in dict.fromkeys(syms):
        f = price_file(raw, s)
        if f is None:
            continue
        d = pd.read_parquet(f)
        d = d[~d.index.duplicated()].sort_index()
        d = d[d.index <= as_of].dropna(subset=["Open", "High", "Low", "Close"])
        if len(d) < 20:
            continue
        e = d["Close"].ewm(span=50, adjust=False).mean().tail(CHART_BARS)
        d = d.tail(CHART_BARS)
        out[s] = {"t": [int(x.strftime("%Y%m%d")) for x in d.index], "o": [round(float(v), 2) for v in d["Open"]],
                  "h": [round(float(v), 2) for v in d["High"]], "l": [round(float(v), 2) for v in d["Low"]],
                  "c": [round(float(v), 2) for v in d["Close"]], "e": [round(float(v), 2) for v in e]}
    (ROOT / f"{broker}-live" / "data" / "mom_chart.json").write_text(
        json.dumps({"as_of": str(as_of.date()), "bars": CHART_BARS, "chart": out}, separators=(",", ":")) + "\n")


# ---- MOM ledger (user 2026-12-29): deposits, closed trades, fills, daily value log and the rebalance plans, one file per workspace ----
def ledger_path(broker):
    return ROOT / f"{broker}-live" / "data" / "mom_ledger.json"


def ledger_load(broker):
    f = ledger_path(broker)
    try:
        L = json.loads(f.read_text())
    except (OSError, ValueError):
        L = {}
    for k in ("deposits", "closed", "fills", "nav", "plans"):
        L.setdefault(k, [])
    return L


def pending_deposit(L):
    """Fresh money not yet deployed: positive deposits other than the initial MOM capital that are not marked deployed."""
    return sum(d["amount"] for d in L["deposits"] if d["amount"] > 0 and d.get("note") != "initial MOM capital" and not d.get("deployed"))


def deploy_list(broker, keeps, buys, rows, sleeve_pos):
    """Deploy fresh money (user 2026-12-29): after the normal sells and buys, split the undeployed deposit equally in rupees across every stock in the book
    (kept holdings and new buys), whole shares, never into a stock being sold. Winners stay bigger: this scales the book, it does not average down.
    Empty when there is no pending deposit or the MOM portfolio holds nothing yet (the first deployment is sized by the slot)."""
    L = ledger_load(broker)
    pend = pending_deposit(L)
    book = [k["symbol"] for k in keeps if k["symbol"] in sleeve_pos] + list(buys)
    if pend <= 0 or not sleeve_pos or not book:
        return {"pending_rs": round(pend), "rows": [], "each_rs": 0, "leftover_rs": round(pend)}
    each = pend / len(book)
    out = []
    for s in book:
        q = max(1, int(each // rows[s]["close"]))   # user 2026-12-30: one share even where it costs more than the rupee share (round up)
        out.append({"symbol": s, "rank": rows[s]["rank"], "close": round(rows[s]["close"], 2), "kind": "new buy" if s in buys else "held", "qty": q, "value": round(q * rows[s]["close"])})
    return {"pending_rs": round(pend), "each_rs": round(each), "rows": out, "leftover_rs": round(pend - sum(r["value"] for r in out))}


def mark_deposits_deployed(broker):
    L = ledger_load(broker)
    n = 0
    for d in L["deposits"]:
        if d["amount"] > 0 and d.get("note") != "initial MOM capital" and not d.get("deployed"):
            d["deployed"] = True; n += 1
    ledger_save(broker, L)
    print(f"{broker.upper()}: {n} deposit(s) marked as deployed")


def size_buys(buys, rows, sleeve_pos, sells, slot):
    """Buy sizing (user 2026-12-29): the rebalance's sale proceeds (the MOM portfolio's own shares of each sell, at the ranking close) divided equally across the new buys;
    with no sale (first deployment, empty slots) each buy gets the slot (MOM value / 20). Whole shares. Returns ({symbol: qty}, info)."""
    proceeds = sum(int(sleeve_pos[x["symbol"]]["qty"]) * rows[x["symbol"]]["close"] for x in sells if x["symbol"] in sleeve_pos and x["symbol"] in rows)
    basis = "sale proceeds" if proceeds > 0 else "slot"
    each = (proceeds / len(buys) if proceeds > 0 else slot) if buys else 0.0
    q = {s: max(1, int(each // rows[s]["close"])) for s in buys}   # user 2026-12-30: a share dearer than the slot is still bought, one share (round up)
    return q, {"buy_basis": basis, "sale_proceeds_rs": round(proceeds), "buy_each_rs": round(each), "buy_cost_rs": round(sum(q[s] * rows[s]["close"] for s in buys))}


def entry_rank(broker, sym, dt):
    """Rank the buy was based on (user 2026-12-29, Open positions 'Entry rank'): the latest saved plan dated before the fill that lists the stock,
    else the current ranking file when it is dated on or before the fill. Returns {} when unknown (the page shows a dash)."""
    for pl in sorted(ledger_load(broker)["plans"], key=lambda x: x["as_of"], reverse=True):
        r = (pl.get("ranks") or {}).get(sym)
        if r and pl["as_of"] < dt:
            return {"entry_rank": r["rank"], "entry_score": r["score"], "entry_rank_date": pl["as_of"]}
    d = ROOT / f"{broker}-live" / "data"
    f = d / ("mom_rank_roc.json" if broker == "mc" and (d / "mom_rank_roc.json").exists() else "mom_rank.json")
    try:
        R = json.loads(f.read_text())
    except (OSError, ValueError):
        return {}
    if str(R.get("as_of", "9999")) <= dt:
        for r in R.get("table", []):
            if r["symbol"] == sym and r.get("rank") is not None:
                return {"entry_rank": r["rank"], "entry_score": r.get("score", r.get("roc12_pct")), "entry_rank_date": R["as_of"]}
    return {}


VOLATILE = ("generated_at", "fetched_at", "updated")


def carry_prev_rank(path, out):
    """Daily rank change (user 2026-12-31): every table row gets `prev_rank`, its rank in the last ranking of an EARLIER as_of. A re-run on the same
    as_of keeps the rank the earlier run carried, so the reference stays 'the previous ranking day', not 'the previous run'."""
    try:
        old = json.loads(Path(path).read_text())
    except (OSError, ValueError):
        old = {}
    same = old.get("as_of") == out.get("as_of")
    ref = {r["symbol"]: (r.get("prev_rank") if same else r.get("rank")) for r in old.get("table", []) if r.get("symbol")}
    out["prev_as_of"] = old.get("prev_as_of") if same else old.get("as_of")
    for r in out.get("table", []):
        r["prev_rank"] = ref.get(r["symbol"])


PLAN_KEYS = ("as_of", "suggested", "buy", "sell", "sleeve")


def carry_plan(path, out, plan_day):
    """Frozen plan (user 2026-12-31): `plan` is the suggested portfolio with its buys and sells as ranked on the last REBALANCE day (AZ and ND: month-end; MC: Thursday).
    On a rebalance day it is this run; on any other day it is carried from the file on disk (the rebalance-day file itself the first time), so the daily run updates
    ranks, Day chg and prices but never replaces the list the user trades. No time stamp inside, so a same-day re-run stays a no-op write."""
    try:
        old = json.loads(Path(path).read_text())
    except (OSError, ValueError):
        old = {}
    if plan_day:
        plan = {k: out.get(k) for k in PLAN_KEYS}
    elif (old.get("rebalance_day") or old.get("week_end")) and old.get("suggested"):
        plan = {k: old.get(k) for k in PLAN_KEYS}
    else:
        plan = old.get("plan")
    if plan:
        out["plan"] = plan


def write_if_changed(path, obj, **dump):
    """Write JSON only when the content differs from the file, ignoring the top-level time stamps (user 2026-12-31: a re-run with nothing new leaves the tree clean, no commit churn). True = written."""
    text = json.dumps(obj, **dump) + "\n"
    try:
        old = json.loads(Path(path).read_text())
        strip = lambda d: {k: v for k, v in d.items() if k not in VOLATILE} if isinstance(d, dict) else d
        if strip(old) == strip(json.loads(text)):
            return False
    except (OSError, ValueError):
        pass
    Path(path).write_text(text)
    return True


def ledger_save(broker, L):
    L["updated"] = datetime.now(IST).isoformat(timespec="seconds")
    write_if_changed(ledger_path(broker), L, indent=1)


def ledger_init(broker, L, when):
    """The MOM portfolio's starting capital is the first deposit, dated the first fill (or the date given)."""
    if not L["deposits"]:
        L["deposits"].append({"date": when, "amount": SLEEVE_CAPITAL[broker], "note": "initial MOM capital"})


def ledger_totals(L):
    return sum(d["amount"] for d in L["deposits"]), sum((c.get("pnl") or 0) for c in L["closed"])


def sleeve_equity(broker, closes):
    """Compounding slots (user 2026-12-29): the MOM portfolio's value now = deposits + realised profit + open profit; next slot = this / 20.
    closes = {symbol: last close}. Before the first deposit is recorded the fixed starting capital applies."""
    L = ledger_load(broker)
    if not L["deposits"]:
        return float(SLEEVE_CAPITAL[broker])
    dep, real = ledger_totals(L)
    pf_file = ROOT / f"{broker}-live" / "data" / "mom_portfolio.json"
    try:
        sl = json.loads(pf_file.read_text()).get("sleeve") or {}
    except (OSError, ValueError):
        sl = {}
    unreal = sum(v["qty"] * (closes[s] - v["avg_cost"]) for s, v in sl.items()
                 if (v or {}).get("qty") and v.get("avg_cost") is not None and s in closes)
    return float(dep + real + unreal)


def add_deposit(broker, amount, when=None, note=""):
    """Fresh money (or a withdrawal when negative): it raises the MOM portfolio base and is NOT counted as profit."""
    L = ledger_load(broker)
    when = when or datetime.now(IST).date().isoformat()
    ledger_init(broker, L, when)
    L["deposits"].append({"date": when, "amount": float(amount), "note": note or ("deposit" if amount >= 0 else "withdrawal")})
    ledger_save(broker, L)
    dep, real = ledger_totals(L)
    print(f"{broker.upper()} MOM capital: deposits {dep:,.0f}, realised {real:,.0f}")


def buy_limit(px):
    """Limit price for a buy: CMP + 1% to the 0.05 tick (user 2026-12-31: every buy quantity is placed as a limit order 1% above CMP; recompute from the live price when the order goes in)."""
    return round(round(px * 1.01 / 0.05) * 0.05, 2)


def common_flags(s, tv_cr, med_vol, min_cr, min_vol, series, surv, stale, closes, window_note):
    """The flag texts that every MOM portfolio shows in its Flags column (user 2026-12-31: one consistent check for AZ, ND and MC): liquidity, NSE series, official ASM / GSM stage,
    and a one-day fall of 35% or more in the scoring window with no adjustment on file (a possible unadjusted split or bonus). Nothing here removes a stock."""
    fl = []
    if tv_cr < min_cr or (min_vol and med_vol < min_vol):
        fl.append(f"LIQ Rs {tv_cr:.2f} Cr a day" + (f", {med_vol:,.0f} shares a day" if min_vol else ""))
    if s in bse_only():       # no NSE series, ASM or GSM list covers a BSE-only stock: say so instead of a false "no NSE trade"
        return [x for x in fl if x] + ["BSE only: no NSE series, ASM or GSM check"]
    if series:
        ser = series["series"].get(s)
        fl.append(f"no NSE trade on {series['date']}" if ser is None else f"series {ser}" if ser != "EQ" else "")
    if not stale:
        a = surv["asm"].get(s)
        fl.append(f"{a['term']}-ASM stage {a['stage']}" if a else "")
        fl.append(f"GSM stage {surv['gsm'][s]}" if s in surv["gsm"] else "")
    if closes is not None and s not in load_adjustments():
        ch = closes.pct_change(); dr = ch[ch <= -0.35]
        if len(dr):
            fl.append(f"SPLIT? {100 * dr.iloc[0]:.0f}% on {dr.index[0].date()}, history may be unadjusted ({window_note})")
    return [x for x in fl if x]


def run(broker, raw, as_of_arg):
    syms, desc = universe(broker, raw)
    rows, warn = {}, {"no_price_file": [], "excluded": {}, "blanked": {}}
    as_of = pd.Timestamp(as_of_arg) if as_of_arg else None
    if as_of is None:
        newest = max(pd.read_parquet(price_file(raw, s), columns=["Close"]).dropna().index[-1]
                     for s in syms[:15] if price_file(raw, s))
        as_of = newest
    for s in syms:
        f = price_file(raw, s)
        if f is None:
            warn["no_price_file"].append(s); continue
        row, w = score_stock(f, as_of)
        if row is None:
            warn["excluded"][s] = w
        else:
            rows[s] = row
            if w:
                warn["blanked"][s] = w
    ranked_all = sorted(rows, key=lambda s: (-rows[s]["score"], s))
    for i, s in enumerate(ranked_all, 1):
        rows[s]["rank_all"] = i
    ranked = [s for s in ranked_all if rows[s]["tv_cr"] >= LIQ_MIN_CR]          # liquid stocks only: the rules below count these
    watch = {}
    static_nd = broker == "nd" and nd_static() is not None
    if static_nd:     # static list: everything with a score is ranked (no liquidity skip); every screen is a flag (user 2026-12-31)
        ranked = list(ranked_all)
        warn["removed_fno"] = [x for x in nd_static()["symbols"] if x in set(fno_live()["symbols"])]
        warn["bse_only"] = nd_static().get("bse_only", [])
    series = fetch_series(as_of); surv = json.loads(SURV_FILE.read_text()) if SURV_FILE.exists() else None
    stale = surv is None or (as_of - pd.Timestamp(surv["as_of"])).days > 7
    if stale:
        warn["surveillance"] = "NOT APPLIED" if surv is None else f"STALE: NSE list is from {surv['as_of']}"
    for s in ranked_all:     # the same Flags check on AZ and ND (MC in run_roc uses the same helper)
        cs = pd.read_parquet(price_file(raw, s), columns=["Close"])["Close"].dropna(); cs = cs[cs.index <= as_of].tail(252)
        fl = common_flags(s, rows[s]["tv_cr"], 0, LIQ_MIN_CR, 0, series, surv, stale, cs, "last 252 sessions")
        if fl:
            watch[s] = "; ".join(fl)
    for i, s in enumerate(ranked, 1):
        rows[s]["rank"] = i
    for s in ranked_all:
        rows[s].setdefault("rank", None)
    pf_file = ROOT / f"{broker}-live" / "data" / "mom_portfolio.json"
    pf = json.loads(pf_file.read_text()) if pf_file.exists() else {}
    sleeve_pos = {s: v for s, v in (pf.get("sleeve") or {}).items() if (v or {}).get("qty")}
    held = sorted(set(pf.get("holdings", [])) | set(sleeve_pos))
    hold_n, sell_rank = RULE["hold"], RULE["sell_below_rank"]
    sells, keeps = [], []
    for s in held:
        rk = rows[s]["rank"] if s in rows else None
        if s in rows and rk is None:
            sells.append({"symbol": s, "rank": None, "reason": f"under Rs {LIQ_MIN_CR:g} Cr a day ({rows[s]['tv_cr']:.2f}): sell"})
        elif rk is None:
            sells.append({"symbol": s, "rank": None, "reason": "not rankable: review by hand"})
        elif rk > sell_rank:
            sells.append({"symbol": s, "rank": rk, "reason": f"rank {rk} is below {sell_rank}"})
        else:
            keeps.append({"symbol": s, "rank": rk})
    kept = {k["symbol"] for k in keeps}
    buys = [s for s in ranked if s not in kept and s not in held][:max(hold_n - len(keeps), 0)]
    top = [dict(symbol=s, **{k: (round(v, 2) if isinstance(v, float) else v) for k, v in rows[s].items()}, held=s in held) for s in ranked[:hold_n + 20]]
    sector, name = sector_name_maps(broker)
    cap = sleeve_equity(broker, {x: rows[x]["close"] for x in rows}); slot = cap / hold_n   # compounding slots: the MOM portfolio's value now / 20
    table = [{"rank": rows[s]["rank"], "rank_all": rows[s]["rank_all"], "tv_cr": round(rows[s]["tv_cr"], 2), "liquid": rows[s]["rank"] is not None, "symbol": s, "name": name(s), "sector": sector(s), "close": round(rows[s]["close"], 2),
              "rsi63": round(rows[s]["rsi63"], 1), "rsi126": round(rows[s]["rsi126"], 1), "rsi252": round(rows[s]["rsi252"], 1),
              "score": round(rows[s]["score"], 2), "held": s in held, "watch": watch.get(s)} for s in ranked_all]
    sug, used = [], 0.0
    for s in ranked[:hold_n]:
        q = max(1, int(slot // rows[s]["close"])); v = q * rows[s]["close"]; used += v   # min 1 share (user 2026-12-30)
        sug.append({"rank": rows[s]["rank"], "symbol": s, "name": name(s), "sector": sector(s), "score": round(rows[s]["score"], 2),
                    "close": round(rows[s]["close"], 2), "limit": buy_limit(rows[s]["close"]), "qty": q, "value": round(v), "weight_pct": round(100 * v / cap, 2), "watch": watch.get(s)})
    bq, binfo = size_buys(buys, rows, sleeve_pos, sells, slot)
    dep = deploy_list(broker, keeps, buys, rows, sleeve_pos)
    sleeve = {"capital": round(cap), "base": SLEEVE_CAPITAL[broker], "positions": hold_n, "slot_rs": round(slot), "slot_pct": round(100 / hold_n, 1), "deployed_rs": round(used), **binfo,
              "deployed_pct": round(100 * used / cap, 1), "cash_rs": round(cap - used), "over_slot": [x["symbol"] for x in sug if x["value"] > slot]}
    out = {"info_only": True, "deploy": dep, "generated_at": datetime.now(IST).isoformat(timespec="seconds"), "broker": broker, "universe": desc,
           "universe_size": len(syms), "ranked": len(ranked_all), "tradable": len(ranked), "as_of": str(as_of.date()), "rebalance_day": is_rebalance_day(as_of.date()),
           "rule": RULE, "holdings_file_found": pf_file.exists(), "held": held, "sleeve_positions": sleeve_pos,
           "buy": [{"symbol": s, "rank": rows[s]["rank"], "score": round(rows[s]["score"], 2), "close": round(rows[s]["close"], 2), "limit": buy_limit(rows[s]["close"]), "qty": bq[s], "watch": watch.get(s)} for s in buys],
           "sell": [{**x, "watch": watch.get(x["symbol"])} for x in sells], "keep": [{**x, "watch": watch.get(x["symbol"])} for x in keeps], "top": top,
           "watch": [{"symbol": x, "rank": rows[x]["rank"] if x in rows else None, "held": x in held, "reason": r, "checked": None} for x, r in sorted(watch.items()) if x in held or (x in rows and rows[x]["rank"] is not None and rows[x]["rank"] <= sell_rank)], "sleeve": sleeve, "suggested": sug, "table": table, "warnings": warn}
    carry_prev_rank(ROOT / f"{broker}-live" / "data" / "mom_rank.json", out)
    carry_plan(ROOT / f"{broker}-live" / "data" / "mom_rank.json", out, out["rebalance_day"])
    write_if_changed(ROOT / f"{broker}-live" / "data" / "mom_rank.json", out, indent=1)
    if is_rebalance_day(as_of.date()):    # the rule's plan for the month-end, kept so the Live tracking page can compare it with what was done
        L = ledger_load(broker)
        L["plans"] = [x for x in L["plans"] if x["as_of"] != str(as_of.date())] + [{"as_of": str(as_of.date()), "sell": [{"symbol": x["symbol"], "reason": x["reason"]} for x in sells], "buy": [x["symbol"] for x in out["buy"]], "ranks": {x["symbol"]: {"rank": x["rank"], "score": x.get("score", x.get("roc12_pct"))} for x in out["buy"]}, "slot_rs": round(slot), "equity": round(cap)}]
        L["plans"] = L["plans"][-24:]
        ledger_save(broker, L)
    write_chart(broker, raw, as_of, [s for s in ranked[:CHART_TOP]] + [s for s in held if s in rows])
    return out


def tag_sleeve(broker, sets, clears, when=None):
    """Record the MOM portfolio's own shares of a stock (user 2026-12-28, overlap tag): the swing exit then sells only the rest.
    sets: ["SYM=QTY@AVGCOST", "SYM=QTY"]; clears: ["SYM", ...]. Writes <broker>-live/data/mom_portfolio.json."""
    f = ROOT / f"{broker}-live" / "data" / "mom_portfolio.json"
    pf = json.loads(f.read_text()) if f.exists() else {}
    sl = pf.setdefault("sleeve", {})
    for item in sets:
        sym, _, rest = item.partition("=")
        qty, _, cost = rest.partition("@")
        if not sym or not qty.isdigit() or int(qty) < 1:
            sys.exit(f"REFUSED: '{item}' is not SYM=QTY or SYM=QTY@AVGCOST with a whole quantity")
        sym = sym.strip().upper()
        # entry date (user 2026-12-29, live tracking): the date the MOM portfolio bought it; a re-set of the same stock keeps its first date
        prev = sl.get(sym) or {}
        sl[sym] = {"qty": int(qty), "avg_cost": float(cost) if cost else None,
                   "date": when or prev.get("date") or datetime.now(IST).date().isoformat()}
        sl[sym].update({k: prev[k] for k in ("entry_rank", "entry_score", "entry_rank_date") if k in prev} or entry_rank(broker, sym, sl[sym]["date"]))
    for sym in clears:
        sl.pop(sym.strip().upper(), None)
    pf["holdings"] = sorted(sl)
    pf["updated"] = datetime.now(IST).isoformat(timespec="seconds")
    f.write_text(json.dumps(pf, indent=1) + "\n")
    print(f"{broker.upper()} MOM portfolio: " + (", ".join(f"{s} x{v['qty']}" + (f" @ {v['avg_cost']}" if v.get('avg_cost') else "") for s, v in sorted(sl.items())) or "empty"))


# ---- MC weekly 12-month ROC ranking (user 2026-12-29, step-by-step change of the MC strategy; ranking only, the page and the live RSI file are untouched) ----
ROC_RULE = {"score": "12-month rate of change: latest close / close on the same calendar date one year earlier (previous trading day if that is a holiday) - 1", "rebalance": "last trading day up to Thursday of each week (Thursday close); sell and replacement-buy orders placed after the close or on Friday morning for Friday's open",
            "hold": 20, "sell_below_rank": 40, "min_closes": 1, "bad_move_blank_pct": 60, "weights": "equal, 5% of the MOM portfolio's value at each buy, whole shares",
            "min_mcap_cr": 1000.0, "min_traded_cr": 1.0, "min_median_volume": 20000, "base_tolerance_days": 7, "min_sessions_before_base": 60,
            "provenance": {"score / calendar one-year base": "user 2026-12-30", "weekly rebalance, hold 20, sell below 40, 5% slots": "user 2026-12-28/29", "market cap 1,000 Cr, turnover 1 Cr a day": "user 2026-12-29", "plain EQ series, red-flag and ASM exclusions, weekly re-check": "user 2026-12-30", "base at least 60 sessions after listing (option B)": "user 2026-12-30, number 60 is the assistant's", "last bar within 10 days": "user 2026-12-30", "base tolerance 7 days": "user 2026-12-30", "bad-print blanking at 60%": "user 2026-12-30", "turnover = median of the last 60 sessions": "user 2026-12-30", "median daily share volume at least 20,000 (60 sessions), on top of Rs 1 Cr": "user 2026-12-30", "move flag beyond 40% a day": "user 2026-12-30", "exclusion re-check every 8 days": "user 2026-12-30"},
            "universe": "NSE stocks with market cap of at least Rs 1,000 Cr (overlaps AZ and ND by design: user 2026-12-29), liquid ones only",
            "index_filter": "Nifty 500 above its 200 EMA is an ALERT on the dashboards only; the ranking never reads it"}


def is_week_end(d):
    """True when d is the weekly rebalance day: the last trading day on or before the Thursday of its ISO week
    (user 2026-12-30: rank Thursday's close, orders for Friday's open; a Thursday holiday moves it to Wednesday)."""
    hol = set(json.loads(HOLIDAYS.read_text()).get("holidays", [])) if HOLIDAYS.exists() else set()
    thu = d + timedelta(days=3 - d.weekday())
    if d > thu:
        return False                                  # Friday to Sunday: an interim look
    n = d + timedelta(days=1)
    while n <= thu:
        if n.weekday() < 5 and n.isoformat() not in hol:
            return False                              # a later trading day up to Thursday exists
        n += timedelta(days=1)
    return True


STATIC_FILE = ROOT / "mc-live" / "data" / "mc_static_universe.json"


def static_list():
    """The user's static MC list (mc-live/scripts/load_static_universe.py), or None when none is loaded (the old rule-built universe then applies)."""
    return json.loads(STATIC_FILE.read_text()) if STATIC_FILE.exists() else None


def roc_universe(raw):
    """NSE stocks (the _NS price files) with a market cap of at least Rs 1,000 Cr today and no upper limit (user 2026-12-31; the old Rs 10,000 Cr ceiling came from the
    first MC strategy and wrongly dropped large caps outside the Nifty 500 and F&O). Market cap comes from the MC universe file (refreshed monthly by /mc-refresh); a
    Nifty 500 or F&O stock with no cap on file still counts as large. Anything else has no cap on file and is left out (it shows in `screened_top`)."""
    mcu = {r["symbol"]: r.get("mcap_cr") for r in json.loads((ROOT / "mc-live" / "data" / "mc_universe.json").read_text()).get("stocks", [])}
    scr_f = ROOT / "mc-live" / "data" / "screener_caps.json"      # the user's screener export: fills only the symbols the price feed has no cap for (2026-12-31)
    scr = {k: v["mcap_cr"] for k, v in json.loads(scr_f.read_text())["caps"].items()} if scr_f.exists() else {}
    for k, v in scr.items():
        if mcu.get(k) is None:
            mcu[k] = v
    stems = {f.name[:-len("_NS.parquet")] for f in raw.glob("*_NS.parquet")} | {f.name[:-len("_BO.parquet")] for f in list(raw.glob("*_BO.parquet")) + list(BSE_DIR.glob("*_BO.parquet"))}      # BSE-only stocks too (user 2026-12-31)
    st = static_list()
    if st is not None:        # the user's own list is the universe: no cap, series or liquidity screen here, those are flags on the ranked row (user 2026-12-31)
        return [x for x in st["symbols"] if x in stems], {x: (mcu.get(x) if mcu.get(x) is not None else st["caps"].get(x)) for x in st["symbols"]}
    big = set(json.loads(LISTS.read_text())["nifty500"]) | set(fno_live()["symbols"])
    out, caps = [], {}
    for s in sorted(stems):
        if is_etf(s):
            continue
        m = mcu.get(s)
        if m is not None and m >= ROC_RULE["min_mcap_cr"]:
            out.append(s); caps[s] = float(m)
        elif m is None and s in big:
            out.append(s); caps[s] = None
    return out, caps


def roc_base(c, tol=None):
    """Calendar base for the 12-month ROC (user 2026-12-30): the last close on or before the same calendar date one year before the latest close
    (a holiday or weekend falls back to the previous trading day). None when the nearest close is more than `tol` days before that date, i.e. the price
    file has a gap there and no honest 12-month figure exists. Returns (date, close)."""
    tol = ROC_RULE["base_tolerance_days"] if tol is None else tol
    target = c.index[-1] - pd.DateOffset(years=1)
    prior = c[c.index <= target]
    if len(prior) <= ROC_RULE["min_sessions_before_base"] or (target - prior.index[-1]).days > tol:
        return None             # listed too recently (base inside the first sessions after listing) or a gap at the base date
    return prior.index[-1], float(prior.iloc[-1])


ADJ_FILE = ROOT / "mc-live" / "data" / "price_adjustments.json"
SURV_FILE = ROOT / "mc-live" / "data" / "surveillance.json"      # official NSE ASM / GSM lists, loaded from the user's download


def load_adjustments():
    """{SYMBOL: [{date, ratio, source}]} corporate actions the price feed has not adjusted (user 2026-12-31): closes BEFORE `date` are divided by `ratio` (3 = a 3-for-1
    split or bonus) before the ROC. Written by hand, one record per event, with the evidence in `source`."""
    return json.loads(ADJ_FILE.read_text()) if ADJ_FILE.exists() else {}


def score_roc(f, as_of):
    d = pd.read_parquet(f, columns=["Close", "Volume"])
    d = d[~d.index.duplicated()].sort_index(); d = d[d.index <= as_of]
    c = d["Close"].dropna(); tv = (d["Close"] * d["Volume"]).dropna().tail(60)      # turnover uses the raw close and volume, which agree with each other
    for a in load_adjustments().get(Path(str(f)).name[:-len("_NS.parquet")], []):
        c = c.where(c.index >= pd.Timestamp(a["date"]), c / float(a["ratio"]))
    if len(c) < 2:
        return None, "no bars"
    mv = (c / c.shift(1) - 1).abs() > ROC_RULE["bad_move_blank_pct"] / 100
    blanked = int(mv.sum())
    if blanked:
        c = c[~mv]
    if (as_of - c.index[-1]).days > 10:
        return None, f"stale: last bar {c.index[-1].date()}"
    if len(c) < ROC_RULE["min_closes"]:
        return None, f"short history: {len(c)} closes"
    b = roc_base(c)
    if b is None and c.index[0] > as_of - pd.DateOffset(years=1) + pd.Timedelta(days=ROC_RULE["base_tolerance_days"]):
        return None, f"listed under a year ago (first bar {c.index[0].date()}), no base-date close"
    if b is None:
        return None, f"no close within {ROC_RULE['base_tolerance_days']} days of the same date a year earlier (price file has a gap)"
    return {"roc": float(c.iloc[-1] / b[1] - 1) * 100, "close": float(c.iloc[-1]), "last": str(c.index[-1].date()), "base_date": str(b[0].date()), "base_close": float(b[1]),
            "tv_cr": float(tv.median() / 1e7) if len(tv) else 0.0,
            "med_vol": float(d["Volume"].dropna().tail(60).median()) if len(d) else 0.0,
            "base_vol": float(d["Volume"].get(b[0], np.nan))}, (f"{blanked} bad-move close(s) blanked" if blanked else None)


MOVE_FLAG_PCT = 40.0            # a one-day move beyond this, inside the 12-month window, on a held or top-40 stock is flagged (report only, user 2026-12-30)
MOVE_LABELS = ROOT / "mc-live" / "data" / "move_flag_labels.json"


def big_moves(d, as_of, window_days=365, pct=MOVE_FLAG_PCT):
    """One-day closing moves beyond pct inside the last `window_days` calendar days up to as_of (the 12-month ROC window). d = frame with Close and optionally 'Stock Splits'
    (the price library's own split / bonus ratio, which it already adjusts for). Returns [{date, move_pct, close, split_ratio}]."""
    d = d[~d.index.duplicated()].sort_index(); d = d[d.index <= as_of]
    c = d["Close"].dropna(); r = (c / c.shift(1) - 1); r = r[r.index > c.index[-1] - pd.Timedelta(days=window_days)]
    out = []
    for dt, v in r[r.abs() > pct / 100].items():
        sp = float(d["Stock Splits"].get(dt, 0) or 0) if "Stock Splits" in d else 0.0
        out.append({"date": str(dt.date()), "move_pct": round(float(v) * 100, 1), "close": round(float(c.loc[dt]), 2), "split_ratio": sp})
    return out


def label_move(m, sym, labels):
    """Label one flagged move. A split / bonus ratio on the price library's own record is a known, already-adjusted action. Otherwise the label comes from
    the hand-kept web-search file (written by the weekly run, never guessed); with none it stays unchecked."""
    if m["split_ratio"] > 0:
        return {"label": "split / bonus", "detail": f"ratio {m['split_ratio']:g} on the price library's own record, already adjusted: not a crash", "source": "price library"}
    x = labels.get(f"{sym}|{m['date']}")
    return dict(x) if x else {"label": "unchecked", "detail": "no split or bonus on record: web-search it (demerger, merger, halt-and-resume) before acting", "source": ""}


def move_flags(raw, syms, as_of, labels=None):
    labels = labels if labels is not None else (json.loads(MOVE_LABELS.read_text()) if MOVE_LABELS.exists() else {})
    out = []
    for s in syms:
        f = price_file(raw, s)
        if f is None:
            continue
        for m in big_moves(pd.read_parquet(f, columns=["Close", "Stock Splits"]), as_of):
            out.append({"symbol": s, **m, **label_move(m, s, labels)})
    return sorted(out, key=lambda x: (x["label"] != "unchecked", x["symbol"], x["date"]))


SERIES_FILE = ROOT / "mc-live" / "data" / "nse_series.json"
RED_FLAGS = ROOT / "mc-live" / "data" / "red_flags.json"


def fetch_series(as_of, tries=6):
    """NSE trading series of every symbol from the official daily file on the latest session at or before as_of (nsearchives is reachable from here).
    Saved to mc-live/data/nse_series.json. Returns {"date", "series": {SYMBOL: SERIES}} or the stored copy when the fetch fails (None if there is none)."""
    import io
    import urllib.request
    for i in range(tries):
        d = pd.Timestamp(as_of) - pd.Timedelta(days=i)
        if d.dayofweek > 4:
            continue
        try:
            req = urllib.request.Request(f"https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{d:%d%m%Y}.csv", headers={"User-Agent": "Mozilla/5.0"})
            df = pd.read_csv(io.BytesIO(urllib.request.urlopen(req, timeout=40).read()), skipinitialspace=True, usecols=["SYMBOL", "SERIES"]).drop_duplicates("SYMBOL")
            out = {"date": str(d.date()), "series": dict(zip(df.SYMBOL, df.SERIES))}
            SERIES_FILE.write_text(json.dumps(out, separators=(",", ":")) + "\n")
            return out
        except Exception:
            continue
    return json.loads(SERIES_FILE.read_text()) if SERIES_FILE.exists() else None


def is_dropped(f):
    """A red flag removes a stock from the MC ranking only when the user confirmed the drop (user 2026-12-31: flags are alerts, the stock is ranked as usual and the
    user decides). A record with action "exclude" and no `user_confirmed` date is treated as an alert."""
    return bool(f) and f.get("action") == "exclude" and bool(f.get("user_confirmed"))


def stale_flags(flags, as_of, max_days=8):
    """Flags whose last web-search check is older than max_days: the weekly run must re-check them (an ASM listing in particular can be lifted)."""
    out = []
    for sym, f in flags.items():
        try:
            if (pd.Timestamp(as_of) - pd.Timestamp(f["checked"])).days > max_days:
                out.append(sym)
        except Exception:
            out.append(sym)
    return sorted(out)


def series_tags(series):
    """{SYMBOL: tag} for every stock not on the plain EQ series, or not traded on the latest NSE day (alert only, user 2026-12-31)."""
    if not series:
        return {}
    return {k: f"series {v}: delivery-only, tight price bands (trade-for-trade or SME)" for k, v in series["series"].items() if v != "EQ"}


def screen_reason(sym, series, flags, surv=None):
    """Why a stock is kept out of the MC ranking, or None (user 2026-12-31, final list). Out: any NSE series other than plain EQ (BE and the rest), GSM stocks, ST-ASM and
    LT-ASM at stage II and above (official NSE lists only, `mc-live/data/surveillance.json`), plus the liquidity, cap and history limits in the ranking itself. In: plain EQ,
    ST-ASM stage I, LT-ASM stage I. Hard fundamental flags and every other finding stay TAGS on a ranked row (red_flags.json); the user drops one by word (`user_confirmed`)."""
    if series:
        ser = series["series"].get(sym)
        if ser is not None and ser != "EQ":
            return f"series {ser}, not plain EQ (BE and the rest are out)"
    if surv:
        g = (surv.get("gsm") or {}).get(sym)
        if g is not None:
            return f"GSM stage {g}"
        a = (surv.get("asm") or {}).get(sym)
        if a and int(a.get("stage", 1)) >= 2:
            return f"{a['term']}-ASM stage {a['stage']} (only stage I is allowed)"
    f = flags.get(sym)
    return f"dropped by you after a red flag: {f['reason']}" if is_dropped(f) else None      # an unconfirmed flag is an alert only


def split_suspects(raw, as_of, rows, ranked, keep_rank):
    """Every ranked-universe stock with a one-day fall of 35% or more inside the 12-month window and no adjustment on file, with its ROC if that fall were a split or
    bonus (closes before it divided by the price ratio). Listed when the adjusted ROC would reach the top `keep_rank`. Report only (user 2026-12-31: SBCL's split was missing
    from the price file and its true rank was hidden at 655). Record a confirmed event in mc-live/data/price_adjustments.json."""
    liq = sorted((rows[x]["roc"] for x in ranked), reverse=True)
    if len(liq) < keep_rank:
        return []
    cut = liq[keep_rank - 1]; start = as_of - pd.DateOffset(years=1); done = load_adjustments(); out = []
    for s in rows:
        if s in done:
            continue
        c = pd.read_parquet(price_file(raw, s), columns=["Close"])["Close"].dropna(); c = c[c.index <= as_of]
        ch = c.pct_change(); w = ch[(ch.index > start) & (ch <= -0.35)]
        base = c[c.index <= start]
        if w.empty or base.empty:
            continue
        d = w.index[0]; fac = float(c[:d].iloc[-2] / c[d]); adj = (float(c.iloc[-1]) / (float(base.iloc[-1]) / fac) - 1) * 100
        if adj >= cut:
            out.append({"symbol": s, "date": str(d.date()), "move_pct": round(float(w.iloc[0]) * 100, 1), "implied_ratio": round(fac, 2), "roc_now_pct": round(rows[s]["roc"], 1),
                        "roc_if_adjusted_pct": round(adj, 1), "rank_now": rows[s]["rank"], "would_rank": 1 + sum(1 for v in liq if v > adj)})
    return sorted(out, key=lambda x: -x["roc_if_adjusted_pct"])


def screened_top(raw, as_of, rows, ranked, warn, syms, keep_rank):
    """Stocks that would have made the top `keep_rank` on ROC but were screened out, each with the reason (user 2026-12-31: a hole in the universe must show up in every
    run, not only when the user cross-checks a screener). Report only; it never changes the ranking. Candidates: series / red-flag drops, stocks under the liquidity
    rule, and price files outside the universe (market cap under Rs 1,000 Cr or none on file)."""
    liq_rocs = sorted((rows[x]["roc"] for x in ranked), reverse=True)
    if len(liq_rocs) < keep_rank:
        return []
    cut = liq_rocs[keep_rank - 1]
    mcu = {r["symbol"]: r.get("mcap_cr") for r in json.loads((ROOT / "mc-live" / "data" / "mc_universe.json").read_text()).get("stocks", [])}
    scr_f = ROOT / "mc-live" / "data" / "screener_caps.json"
    for k, v in (json.loads(scr_f.read_text())["caps"].items() if scr_f.exists() else []):
        if mcu.get(k) is None:
            mcu[k] = v["mcap_cr"]
    inu = set(syms); out = []
    def add(sym, r, why):
        if r["roc"] >= cut:
            out.append({"symbol": sym, "roc12_pct": round(r["roc"], 1), "would_rank": 1 + sum(1 for v in liq_rocs if v > r["roc"]), "close": round(r["close"], 2), "reason": why})
    for sym, why in warn["screened"].items():
        r, _ = score_roc(price_file(raw, sym), as_of)
        if r:
            add(sym, r, why)
    for sym, r in rows.items():
        if r.get("rank") is None:
            add(sym, r, f"liquidity: Rs {r['tv_cr']:.2f} Cr a day, {r.get('med_vol', 0):,.0f} shares a day")
    for f in sorted(raw.glob("*_NS.parquet")):
        sym = f.name[:-len("_NS.parquet")]
        if sym in inu or is_etf(sym):
            continue
        try:
            r, _ = score_roc(f, as_of)
        except Exception:
            continue
        if r:
            m = mcu.get(sym)
            add(sym, r, f"market cap Rs {m:,.0f} Cr, under Rs {ROC_RULE['min_mcap_cr']:,.0f} Cr" if m is not None else "no market cap on file")
    return sorted(out, key=lambda x: -x["roc12_pct"])


def run_roc(raw, as_of_arg):
    broker = "mc"
    syms, caps = roc_universe(raw)
    as_of = pd.Timestamp(as_of_arg) if as_of_arg else max(pd.read_parquet(price_file(raw, s), columns=["Close"]).dropna().index[-1] for s in syms[:15])
    rows, warn = {}, {"excluded": {}, "blanked": {}, "screened": {}}
    series = fetch_series(as_of); flags = json.loads(RED_FLAGS.read_text()) if RED_FLAGS.exists() else {}
    warn["recheck_flags"] = stale_flags(flags, as_of)
    watch = {x: ("HARD FLAG: " if f.get("hard") else "") + f["reason"] for x, f in flags.items() if not is_dropped(f)}
    surv = json.loads(SURV_FILE.read_text()) if SURV_FILE.exists() else None
    if surv is None or (as_of - pd.Timestamp(surv["as_of"])).days > 7:
        warn["surveillance"] = "NOT APPLIED" if surv is None else f"STALE: NSE list is from {surv['as_of']}"
        warn["surveillance"] += ": ASM stage II+ and GSM stocks are NOT excluded this run; load the official NSE lists (mc-live/scripts/load_nse_surveillance.py)"
    for x, a in (((surv or {}).get("asm") or {}).items() if static_list() is None else []):       # official NSE stage I listings stay in the list and are tagged (user 2026-12-31)
        watch[x] = f"{a['term']}-ASM stage I (NSE official, {surv['as_of']})" + (f"; {watch[x]}" if x in watch else "")
    for x in syms:
        if series and x not in series["series"] and x not in watch and x not in bse_only():
            watch[x] = f"no NSE trade on {series['date']} (the close is the last traded one)"       # flagged stocks stay in the ranking and the buy list; the reason travels with them (user 2026-12-30, alerts for every flag from 2026-12-31)
    if series is None:
        warn["series_filter"] = "NOT APPLIED: the NSE series file could not be fetched and none is stored"
    for s in syms:
        why = screen_reason(s, series, flags, surv) if static_list() is None else (f"dropped by you after a red flag: {flags[s]['reason']}" if is_dropped(flags.get(s)) else None)
        if why:
            warn["screened"][s] = why
            continue
        r, w = score_roc(price_file(raw, s), as_of)
        if r is None:
            warn["excluded"][s] = w
        else:
            rows[s] = r
            if w:
                warn["blanked"][s] = w
    ranked_all = sorted(rows, key=lambda s: (-rows[s]["roc"], s))
    for i, s in enumerate(ranked_all, 1):
        rows[s]["rank_all"] = i
    static = static_list()
    ranked = [s for s in ranked_all if rows[s]["tv_cr"] >= ROC_RULE["min_traded_cr"] and rows[s].get("med_vol", 0) >= ROC_RULE["min_median_volume"]]       # liquid stocks only: the rules below count these
    if static is not None:     # static universe: every stock with a ROC is ranked, and every screen is a flag in the Flags column (user 2026-12-31)
        ranked = list(ranked_all)
        stale = (surv is None or (as_of - pd.Timestamp(surv["as_of"])).days > 7)
        for s in ranked_all:
            r = rows[s]
            cs = pd.read_parquet(price_file(raw, s), columns=["Close"])["Close"].dropna(); cs = cs[cs.index <= as_of]; cs = cs[cs.index > as_of - pd.DateOffset(years=1)]
            fl = common_flags(s, r["tv_cr"], r.get("med_vol", 0), ROC_RULE["min_traded_cr"], ROC_RULE["min_median_volume"], series, surv, stale, cs, "last 12 months")
            if r.get("base_vol") == 0:       # the base-date close is a stale quote: nothing traded that day, so the 12-month ROC compares against a price nobody paid (user 2026-12-31: LORDSMARK)
                fl.append(f"BASE STALE: no volume on the base date {r['base_date']} (close Rs {r['base_close']:,.2f} is a stale quote), ROC unreliable")
            c = caps.get(s)
            fl.append("CAP unknown" if c is None else f"CAP Rs {c:,.0f} Cr" if c < ROC_RULE["min_mcap_cr"] else "")
            if s in watch:
                fl.append(watch[s])
            watch[s] = "; ".join(x for x in fl if x)
            if not watch[s]:
                del watch[s]
        if stale:
            warn["surveillance"] = "NOT APPLIED" if surv is None else f"STALE: NSE list is from {surv['as_of']}"
        warn["no_price_file"] = [x for x in static["symbols"] if x not in set(syms)]
        warn["bse_only"] = static.get("bse_only", [])
    for i, s in enumerate(ranked, 1):
        rows[s]["rank"] = i
    for s in ranked_all:
        rows[s].setdefault("rank", None)
    pf_file = ROOT / f"{broker}-live" / "data" / "mom_portfolio.json"
    pf = json.loads(pf_file.read_text()) if pf_file.exists() else {}
    sleeve_pos = {s: v for s, v in (pf.get("sleeve") or {}).items() if (v or {}).get("qty")}
    held = sorted(set(pf.get("holdings", [])) | set(sleeve_pos))
    hold_n, sell_rank = ROC_RULE["hold"], ROC_RULE["sell_below_rank"]
    sells, keeps = [], []
    for s in held:
        rk = rows[s]["rank"] if s in rows else None
        if s in rows and rk is None:
            sells.append({"symbol": s, "rank": None, "reason": f"under Rs {ROC_RULE['min_traded_cr']:g} Cr a day ({rows[s]['tv_cr']:.2f}) or under {ROC_RULE['min_median_volume']:,} shares a day: sell"})
        elif rk is None:
            sells.append({"symbol": s, "rank": None, "reason": (f"dropped by you after a red flag ({flags[s]['reason']}): sell and replace with the next rank" if is_dropped(flags.get(s)) else "not rankable here (cap under Rs 1,000 Cr, short history or stale): review by hand")})
        elif rk > sell_rank:
            sells.append({"symbol": s, "rank": rk, "reason": f"rank {rk} is below {sell_rank}"})
        else:
            keeps.append({"symbol": s, "rank": rk})
    kept = {k["symbol"] for k in keeps}
    buys = [s for s in ranked if s not in kept and s not in held][:max(hold_n - len(keeps), 0)]
    flag_syms = sorted(set(held) | {x for x in ranked if rows[x]["rank"] <= sell_rank})
    flags = move_flags(raw, flag_syms, as_of)
    sector, name = sector_name_maps(broker)
    cap = sleeve_equity(broker, {x: rows[x]["close"] for x in rows}); slot = cap / hold_n
    def row(s):
        return {"rank": rows[s]["rank"], "rank_all": rows[s]["rank_all"], "symbol": s, "name": name(s), "sector": sector(s), "roc12_pct": round(rows[s]["roc"], 1),
                "close": round(rows[s]["close"], 2), "mcap_cr": caps.get(s), "tv_cr": round(rows[s]["tv_cr"], 2), "liquid": rows[s]["rank"] is not None, "held": s in held,
                "watch": watch.get(s)}
    bq, binfo = size_buys(buys, rows, sleeve_pos, sells, slot)
    dep = deploy_list(broker, keeps, buys, rows, sleeve_pos)
    sug, used = [], 0.0
    for s in ranked[:hold_n]:
        q = max(1, int(slot // rows[s]["close"])); v = q * rows[s]["close"]; used += v   # min 1 share (user 2026-12-30)
        sug.append({**row(s), "limit": buy_limit(rows[s]["close"]), "qty": q, "value": round(v), "weight_pct": round(100 * v / cap, 2)})
    sct = screened_top(raw, as_of, rows, ranked, warn, syms, sell_rank) if static_list() is None else []
    ssp = split_suspects(raw, as_of, rows, ranked, sell_rank)
    out = {"info_only": True, "deploy": dep, "generated_at": datetime.now(IST).isoformat(timespec="seconds"), "broker": broker, "strategy": "weekly 12-month ROC", "as_of": str(as_of.date()),
           "week_end": is_week_end(as_of.date()), "rule": (dict(ROC_RULE, universe=f"your static MC list ({len(static['symbols'])} stocks, loaded {static['loaded_at'][:10]}); every stock with a 12-month ROC is ranked, liquidity, cap, series, ASM / GSM and split checks are flags") if static is not None else ROC_RULE), "universe_size": len(syms), "ranked": len(ranked_all), "tradable": len(ranked),
           "held": held, "sleeve_positions": sleeve_pos,
           "sleeve": {"capital": round(cap), "base": SLEEVE_CAPITAL[broker], "positions": hold_n, "slot_rs": round(slot), "deployed_rs": round(used), "cash_rs": round(cap - used), **binfo,
                      "over_slot": [x["symbol"] for x in sug if x["value"] > slot]},
           "buy": [{"symbol": s, "rank": rows[s]["rank"], "roc12_pct": round(rows[s]["roc"], 1), "close": round(rows[s]["close"], 2), "limit": buy_limit(rows[s]["close"]), "qty": bq[s], "watch": watch.get(s)} for s in buys],
           "sell": [{**x, "watch": watch.get(x["symbol"])} for x in sells], "keep": [{**x, "watch": watch.get(x["symbol"])} for x in keeps],
           "watch": [{"symbol": x, "rank": rows[x]["rank"] if x in rows else None, "held": x in held, "reason": r, "checked": (json.loads(RED_FLAGS.read_text()).get(x) or {}).get("checked")} for x, r in sorted(watch.items()) if x in held or (x in rows and rows[x]["rank"] is not None and (static_list() is None or rows[x]["rank"] <= sell_rank))],
           "move_flags": flags, "screened_top": sct, "split_suspects": ssp, "suggested": sug, "table": [row(s) for s in ranked_all], "warnings": warn}
    carry_prev_rank(ROOT / f"{broker}-live" / "data" / "mom_rank_roc.json", out)
    carry_plan(ROOT / f"{broker}-live" / "data" / "mom_rank_roc.json", out, out["week_end"])
    write_if_changed(ROOT / f"{broker}-live" / "data" / "mom_rank_roc.json", out, indent=1)
    write_chart(broker, raw, as_of, ranked[:CHART_TOP] + [s for s in held if s in rows])    # hover candles for the ROC top 100 and the held stocks (the old RSI chart file missed the ROC leaders, e.g. CUPID)
    if out["week_end"]:    # the rule's plan for this week-end (orders for the next session's open), kept so Live tracking can compare it with the fills; MC only, AZ and ND stay monthly
        L = ledger_load(broker)
        L["plans"] = [x for x in L["plans"] if x["as_of"] != str(as_of.date())] + [{"as_of": str(as_of.date()), "weekly": True, "sell": [{"symbol": x["symbol"], "reason": x["reason"]} for x in sells],
                                                                                     "buy": [x["symbol"] for x in out["buy"]], "ranks": {x["symbol"]: {"rank": x["rank"], "score": x.get("score", x.get("roc12_pct"))} for x in out["buy"]}, "slot_rs": round(slot), "equity": round(cap)}]
        L["plans"] = L["plans"][-60:]
        ledger_save(broker, L)
    return out


def show_roc(o):
    flag = "REBALANCE DAY: orders for the next session's open" if o["week_end"] else "not the Thursday rebalance day: interim look, no trades due"
    print(f"\n## MC weekly 12-month ROC ranking, as of {o['as_of']} ({flag}) - information only")
    print(f"Universe: {o['rule']['universe']}; {o['universe_size']} stocks, {o['ranked']} ranked, {o['tradable']} liquid (Rs {o['rule']['min_traded_cr']:g} Cr a day)")
    print("\n| Rank | Stock | ROC 12m % | Close | Mcap Cr | Held |\n|---|---|---|---|---|---|")
    for t in o["suggested"]:
        print(f"| {t['rank']} | {t['symbol']} | {t['roc12_pct']} | {t['close']} | {t['mcap_cr'] if t['mcap_cr'] else '10,000+'} | {'yes' if t['held'] else ''} |")
    print("\n| Action | Stock | Rank | Note |\n|---|---|---|---|")
    for s in o["sell"]:
        print(f"| SELL | {s['symbol']} | {s['rank'] or '-'} | {s['reason']} |")
    for b in o["buy"]:
        print(f"| BUY | {b['symbol']} | {b['rank']} | ROC {b['roc12_pct']}%, qty {b['qty']}, close {b['close']}, limit {b['limit']}" + (f", WATCH: {b['watch']}" if b.get("watch") else "") + " |")
    sp = o.get("split_suspects") or []
    print(f"\nPossible unadjusted split or bonus ({len(sp)}; a one-day fall of 35% or more in the window, ROC if adjusted would reach the top {o['rule']['sell_below_rank']}; report only)")
    if sp:
        print("\n| Stock | Date | Move | Implied ratio | ROC now % | ROC if adjusted % | Rank now | Would-be rank |\n|---|---|---|---|---|---|---|---|")
        for x in sp:
            print(f"| {x['symbol']} | {x['date']} | {x['move_pct']}% | {x['implied_ratio']} | {x['roc_now_pct']} | {x['roc_if_adjusted_pct']} | {x['rank_now'] or '-'} | {x['would_rank']} |")
    if (o.get("warnings") or {}).get("surveillance"):
        print("\nSURVEILLANCE " + o["warnings"]["surveillance"])
    st = o.get("screened_top") or []
    print(f"\nWould have made the top {o['rule']['sell_below_rank']} on ROC but screened out ({len(st)}; report only, the ranking is unchanged)")
    if st:
        print("\n| Stock | ROC 12m % | Would-be rank | Close | Reason |\n|---|---|---|---|---|")
        for x in st:
            print(f"| {x['symbol']} | {x['roc12_pct']} | {x['would_rank']} | {x['close']} | {x['reason']} |")
    sc = (o.get("warnings") or {}).get("screened") or {}
    be = sorted(x for x, w in sc.items() if w.startswith(("series", "no NSE")))
    rf = {x: w for x, w in sc.items() if w.startswith("red flag")}
    print(f"\nScreened out (user 2026-12-30): {len(be)} not plain EQ or not traded; {len(rf)} red flags" + (": " + "; ".join(f"{x} ({w[10:]})" for x, w in rf.items()) if rf else ""))
    if (o.get("warnings") or {}).get("recheck_flags"):
        print("RE-CHECK DUE (last web-search check over 8 days old, an ASM listing may be lifted): " + ", ".join(o["warnings"]["recheck_flags"]))
    if (o.get("warnings") or {}).get("series_filter"):
        print("WARNING: series filter " + o["warnings"]["series_filter"])
    wl = o.get("watch") or []
    print("\nWatch list (stays in the ranking and the buy list, the reason is for your judgement; remove or exclude in mc-live/data/red_flags.json)")
    print("\n| Stock | Rank | Held | Reason |\n|---|---|---|---|")
    for w in wl:
        print(f"| {w['symbol']} | {w['rank'] if w['rank'] else '-'} | {'yes' if w['held'] else ''} | {w['reason']} |")
    if not wl:
        print("| None | | | |")
    mf = o.get("move_flags") or []
    print(f"\nMove flags: held and top-40 stocks with a one-day move beyond {MOVE_FLAG_PCT:g}% in the 12-month window (report only, never changes the ranking)")
    print("\n| Stock | Date | Move % | Label | Detail |\n|---|---|---|---|---|")
    for m in mf:
        print(f"| {m['symbol']} | {m['date']} | {m['move_pct']} | {m['label']} | {m['detail']} |")
    if not mf:
        print("| None | | | | |")
    s = o["sleeve"]; print(f"\nMOM portfolio Rs {s['capital']:,}, slot Rs {s['slot_rs']:,}; the 20 suggested deploy Rs {s['deployed_rs']:,}; one share dearer than the slot (bought as one share): {', '.join(s['over_slot']) or 'none'}")


def show(o):
    flag = "REBALANCE DAY" if o["rebalance_day"] else "not a month-end: interim look, no trades due"
    print(f"\n## {o['broker'].upper()} momentum ranking, as of {o['as_of']} ({flag}) - information only")
    print(f"Universe: {o['universe']}; {o['ranked']} ranked of {o['universe_size']}, {o['tradable']} liquid enough (Rs {o['rule']['min_traded_cr']:g} Cr a day)")
    print("\n| Rank | Stock | RSI avg | RSI 3m | RSI 6m | RSI 12m | Close | Held |\n|---|---|---|---|---|---|---|---|")
    for t in o["top"][:o["rule"]["hold"]]:
        print(f"| {t['rank']} | {t['symbol']} | {t['score']} | {t['rsi63']} | {t['rsi126']} | {t['rsi252']} | {t['close']} | {'yes' if t['held'] else ''} |")
    print(f"\nHoldings file: {'found, ' + str(len(o['held'])) + ' stocks' if o['holdings_file_found'] else 'not found, treated as empty'}")
    print("\n| Action | Stock | Rank | Note |\n|---|---|---|---|")
    for s in o["sell"]:
        print(f"| SELL | {s['symbol']} | {s['rank'] if s['rank'] else '-'} | {s['reason']} |")
    for b in o["buy"]:
        print(f"| BUY | {b['symbol']} | {b['rank']} | score {b['score']}, qty {b['qty']}, close {b['close']}, limit {b['limit']} |")
    w = o["warnings"]
    print(f"\nData: {len(w['no_price_file'])} without a price file, {len(w['excluded'])} excluded (short history or stale), {len(w['blanked'])} with blanked bad prints")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--refresh-lists", action="store_true")
    ap.add_argument("--broker", choices=list(BROKERS) + ["all"])
    ap.add_argument("--as-of")
    ap.add_argument("--rule", choices=["rsi", "roc"], default="rsi", help="roc = the weekly 12-month ROC ranking for MC (writes mc-live/data/mom_rank_roc.json); default rsi = the live monthly rule")
    ap.add_argument("--checkpoints")
    ap.add_argument("--sleeve-date", metavar="YYYY-MM-DD", help="entry date for the stocks named by --sleeve-set (default today IST)")
    ap.add_argument("--sleeve-set", nargs="+", metavar="SYM=QTY[@COST]", help="record the MOM portfolio's own shares of these stocks (needs --broker az|nd|mc)")
    ap.add_argument("--sleeve-clear", nargs="+", metavar="SYM", help="remove stocks from the MOM record (needs --broker az|nd|mc)")
    ap.add_argument("--deposit", type=float, metavar="AMOUNT", help="fresh money into the MOM portfolio (negative = withdrawal); raises the base, never counted as profit (needs --broker az|nd|mc)")
    ap.add_argument("--deposit-done", action="store_true", help="mark every pending deposit as deployed (after you placed the top-up orders from the Open positions page)")
    ap.add_argument("--deposit-date", metavar="YYYY-MM-DD")
    ap.add_argument("--deposit-note")
    a = ap.parse_args()
    if a.deposit_done:
        if a.broker not in BROKERS:
            sys.exit("REFUSED: --deposit-done needs --broker az, nd or mc")
        mark_deposits_deployed(a.broker)
        return
    if a.deposit is not None:
        if a.broker not in BROKERS:
            sys.exit("REFUSED: --deposit needs --broker az, nd or mc")
        add_deposit(a.broker, a.deposit, a.deposit_date, a.deposit_note or "")
        return
    if a.sleeve_set or a.sleeve_clear:
        if a.broker not in BROKERS:
            sys.exit("REFUSED: --sleeve-set / --sleeve-clear need --broker az, nd or mc")
        tag_sleeve(a.broker, a.sleeve_set or [], a.sleeve_clear or [], a.sleeve_date)
        return
    if a.refresh_lists:
        refresh_lists()
    if a.rule == "roc":
        if a.broker != "mc":
            sys.exit("REFUSED: --rule roc is for MC only (--broker mc); AZ and ND keep the monthly RSI rule")
        raw = Path(a.checkpoints) if a.checkpoints else sync_checkpoints(ROOT / "tmp" / "backtester_checkpoints")
        show_roc(run_roc(raw, a.as_of))
        return
    if a.broker:
        raw = Path(a.checkpoints) if a.checkpoints else sync_checkpoints(ROOT / "tmp" / "backtester_checkpoints")
        for b in (BROKERS if a.broker == "all" else [a.broker]):
            show(run(b, raw, a.as_of))
    elif not a.refresh_lists:
        ap.print_help()


if __name__ == "__main__":
    main()
