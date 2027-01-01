"""MOM portfolio auto-recording and ledger (user 2026-12-29: 'pull holdings once I place the buy ... refresh CMP whenever I run refresh';
'build the ledger with compounding slots ... call the MCP at refresh or I can upload my tradebook').

Called by the az / nd / mc refresh skills right after the day's fills are known. Information only: it writes the MOM record
(<broker>-live/data/mom_portfolio.json, the same file `mom_rank.py --sleeve-set` writes), the MOM ledger (mom_ledger.json: deposits, fills,
closed trades with realised profit, the daily value log) and the live prices file; no order, no signal, no guardrail reads any of it.

  python scripts/mom_sleeve_sync.py --broker nd --fills fills.json [--dry-run]
      fills.json = [{"symbol","date","action","qty","price","order_id"}] (the refresh's own scratch list, equity only).
      BUY on or after 2026-12-28 of a stock in this MOM portfolio's ranked universe -> MOM portfolio qty up, average cost weighted, entry date = first fill date.
      SELL of a MOM stock -> MOM portfolio qty down (cleared at 0) and a closed trade with its realised profit; only when the stock is held ONLY by the
      MOM portfolio (the broker holding equals the MOM quantity before or after the sale). A stock also held as a swing position is AMBIGUOUS: nothing is
      changed, the run says so (exit code 3) and the user names the MOM quantity (`mom_rank.py --sleeve-set`). Applied fills are remembered, so a
      re-run the same day never doubles.
  python scripts/mom_sleeve_sync.py --broker nd --tradebook trades.csv [--dry-run]
      The same, from a tradebook CSV the user uploads (any broker's export: columns are matched by name; rows of one order are merged; a trade already
      booked from the connector, same day / stock / side / quantity, is skipped). Unmatched rows are listed.
  python scripts/mom_sleeve_sync.py --broker mc --mirror [--dry-run]
      MC has no swing book and no trade pull: every holding of a ranked-universe stock IS the MOM portfolio, so the MOM portfolio is set to the holdings snapshot
      (quantity and average cost from it, entry date = the first refresh that saw it; a stock that left the holdings leaves the MOM portfolio, its exit priced at the
      last close and marked estimated). Idempotent.
  python scripts/mom_sleeve_sync.py --broker nd --list            print the MOM portfolio symbols (for the one price call)
  python scripts/mom_sleeve_sync.py --broker nd --prices-json p.json   p.json = {"SYM": ltp}; writes <broker>-live/data/mom_live_prices.json and the day's value log row
  python scripts/mom_sleeve_sync.py --broker nd --nav             write the day's value log row from the saved prices (or the ranking's closes)

Skipped on purpose: a BUY before the cut-off, a BUY of a stock outside the ranked universe, and (ND) the covered-call investment shares.
Fresh money: `python scripts/mom_rank.py --broker nd --deposit 500000` (never counted as profit; the next slots are sized on the new total).
"""
import argparse
import csv
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mom_rank as MR  # noqa: E402

ROOT = MR.ROOT
CUTOFF = "2026-12-28"          # swing entries are off from here: a BUY is a MOM buy (CLAUDE.md, overlap tag)


def data(broker):
    return ROOT / f"{broker}-live" / "data"


def rf(broker, d):
    """The ranking file this MOM portfolio follows: MC reads its weekly ROC ranking (mom_rank_roc.json, user 2026-12-29) once it exists, every other MOM portfolio and an MC without that file use mom_rank.json."""
    return "mom_rank_roc.json" if broker == "mc" and (d / "mom_rank_roc.json").exists() else "mom_rank.json"


def jload(f, default):
    try:
        return json.loads(Path(f).read_text())
    except (OSError, ValueError):
        return default


def key(f):
    return "|".join(str(f.get(k, "")) for k in ("date", "symbol", "action", "qty", "price", "order_id"))


def loose(k):
    return "|".join(k.split("|")[:4])


def lget(broker):
    """The ledger of this workspace; every writer here goes through MR.ledger_* with the module's ROOT (tests point ROOT elsewhere)."""
    MR.ROOT = ROOT
    return MR.ledger_load(broker)


def lsave(broker, L):
    MR.ROOT = ROOT
    MR.ledger_save(broker, L)


EK = ("entry_rank", "entry_score", "entry_rank_date")


def sync(broker, fills, dry=False, is_loose=False):
    d = data(broker)
    rank = jload(d / rf(broker, d), {})
    universe = {r["symbol"] for r in rank.get("table", [])}
    skip = set()
    if broker == "nd":
        skip = set((jload(d / "cc_config.json", {}).get("universe") or {}).keys())   # investment shares, never the MOM portfolio
    pf = jload(d / "mom_portfolio.json", {})
    sleeve = {s: dict(v) for s, v in (pf.get("sleeve") or {}).items() if (v or {}).get("qty")}
    applied = list(pf.get("applied") or [])
    seen = {loose(k) for k in applied} if is_loose else set(applied)
    hold = {h["symbol"]: int(h["qty"]) for h in jload(d / "holdings_snapshot.json", {}).get("holdings", [])}
    L = lget(broker)
    log, ambiguous, new_fills = [], [], []
    for f in sorted(fills, key=lambda x: (x["date"], x["action"] != "BUY")):
        s, act, q, px, dt = f["symbol"].upper(), f["action"].upper(), int(f["qty"]), float(f.get("price") or 0), f["date"]
        k = key(f)
        if (loose(k) if is_loose else k) in seen or dt < CUTOFF or s in skip:
            continue
        if act == "BUY":
            if s not in universe:
                continue
            MR.ledger_init(broker, L, dt)
            o = sleeve.get(s)
            if o:
                oq = int(o["qty"]); oa = o.get("avg_cost")
                na = round((oa * oq + px * q) / (oq + q), 4) if oa is not None and px else oa
                sleeve[s] = {"qty": oq + q, "avg_cost": na, "date": o.get("date") or dt, **{k: o[k] for k in EK if k in o}}
            else:
                sleeve[s] = {"qty": q, "avg_cost": round(px, 4) if px else None, "date": dt, **MR.entry_rank(broker, s, dt)}
            log.append(f"{dt} BUY  {s} +{q} @ {px:g} -> MOM portfolio {sleeve[s]['qty']}")
        elif act == "SELL" and s in sleeve:
            o = sleeve[s]; oq = int(o["qty"]); hn = hold.get(s, 0)   # a fully sold stock is gone from the holdings
            if hn is not None and hn in (oq, oq - q):
                ac = o.get("avg_cost"); pnl = round((px - ac) * q, 2) if ac is not None and px else None
                L["closed"].append({"symbol": s, "entry_date": o.get("date"), "exit_date": dt, "qty": q, "avg_cost": ac, "exit_price": px or None,
                                    "pnl": pnl, "pnl_pct": round(100 * (px / ac - 1), 2) if ac and px else None,
                                    "days": (datetime.fromisoformat(dt) - datetime.fromisoformat(o["date"])).days if o.get("date") else None})
                nq = oq - q
                if nq <= 0:
                    sleeve.pop(s)
                else:
                    sleeve[s]["qty"] = nq
                log.append(f"{dt} SELL {s} -{q} @ {px:g} -> MOM portfolio {max(nq, 0)}" + (f", realised {pnl:+,.0f}" if pnl is not None else ""))
            else:
                ambiguous.append(f"{s}: sold {q}, MOM portfolio holds {oq}, broker holds {hn}: also held outside the MOM portfolio, say how many MOM shares remain")
                continue
        else:
            continue
        applied.append(k)
        L["fills"].append({"date": dt, "symbol": s, "action": act, "qty": q, "price": px or None, "order_id": f.get("order_id") or None})
    if dry:
        return log, ambiguous, sleeve
    if log:
        pf["sleeve"] = sleeve
        pf["holdings"] = sorted(sleeve)
        pf["applied"] = applied[-600:]
        pf["updated"] = datetime.now(MR.IST).isoformat(timespec="seconds")
        (d / "mom_portfolio.json").write_text(json.dumps(pf, indent=1) + "\n")
        L["fills"] = L["fills"][-2000:]
        lsave(broker, L)
        if rank:   # keep the page's view in step until the next /mom-rank run (sell / keep / buy lists are not recomputed here)
            rank["sleeve_positions"] = sleeve
            rank["held"] = sorted(set(rank.get("held", [])) | set(sleeve))
            (d / rf(broker, d)).write_text(json.dumps(rank, indent=1) + "\n")
    return log, ambiguous, sleeve


def mirror(broker, dry=False):
    """MC only: MOM portfolio = holdings of the ranked universe, from the holdings snapshot (state sync, safe to repeat)."""
    d = data(broker)
    rank = jload(d / rf(broker, d), {})
    universe = {r["symbol"] for r in rank.get("table", [])}
    close = {r["symbol"]: r["close"] for r in rank.get("table", []) if r.get("close") is not None}
    pf = jload(d / "mom_portfolio.json", {})
    old = {s: dict(v) for s, v in (pf.get("sleeve") or {}).items() if (v or {}).get("qty")}
    snap = jload(d / "holdings_snapshot.json", {})
    today = datetime.now(MR.IST).date().isoformat()
    new, log = {}, []
    L = lget(broker)
    for h in snap.get("holdings", []):
        s, q = h["symbol"], int(h["qty"])
        if s not in universe or q < 1:
            continue
        o = old.get(s) or {}
        new[s] = {"qty": q, "avg_cost": h.get("avg_cost"), "date": o.get("date") or today, **({k: o[k] for k in EK if k in o} if o else MR.entry_rank(broker, s, today))}
        oq = o.get("qty", 0)
        if oq != q:
            log.append(f"{s}: MOM portfolio {oq} -> {q}")
            if q > oq:
                MR.ledger_init(broker, L, today)
                L["fills"].append({"date": today, "symbol": s, "action": "BUY", "qty": q - oq, "price": h.get("avg_cost"), "est": True})
            else:
                _close(L, s, o, oq - q, close.get(s), today)
    for s, o in old.items():
        if s not in new:
            log.append(f"{s}: MOM portfolio {o['qty']} -> 0 (left the holdings)")
            _close(L, s, o, int(o["qty"]), close.get(s), today)
    if dry or not log:
        return log, [], new
    pf["sleeve"] = new
    pf["holdings"] = sorted(new)
    pf["updated"] = datetime.now(MR.IST).isoformat(timespec="seconds")
    (d / "mom_portfolio.json").write_text(json.dumps(pf, indent=1) + "\n")
    lsave(broker, L)
    if rank:
        rank["sleeve_positions"] = new
        rank["held"] = sorted(set(rank.get("held", [])) | set(new))
        (d / rf(broker, d)).write_text(json.dumps(rank, indent=1) + "\n")
    return log, [], new


def _close(L, s, o, q, px, today):
    """An exit seen only through the holdings (MC): priced at the last close, marked estimated."""
    ac = o.get("avg_cost")
    L["closed"].append({"symbol": s, "entry_date": o.get("date"), "exit_date": today, "qty": q, "avg_cost": ac, "exit_price": px, "est": True,
                        "pnl": round((px - ac) * q, 2) if ac is not None and px else None, "pnl_pct": round(100 * (px / ac - 1), 2) if ac and px else None,
                        "days": (datetime.fromisoformat(today) - datetime.fromisoformat(o["date"])).days if o.get("date") else None})
    L["fills"].append({"date": today, "symbol": s, "action": "SELL", "qty": q, "price": px, "est": True})


def snapshot_nav(broker, when=None):
    """One row of the value log: value = open positions at the latest price + cash; index = time-weighted (deposits are flows, not profit)."""
    d = data(broker)
    L = lget(broker)
    if not L["deposits"]:
        return None
    if when is None and os.environ.get("MOM_NO_BENCH") != "1":   # every live snapshot brings the Nifty 500 along, so the Dashboard curve always has its benchmark (user 2026-12-31; a failure never blocks; tests pass a date and stay offline)
        try:
            import n500_regime
            n500_regime.main()
        except Exception as e:
            print(f"note: Nifty 500 not refreshed ({str(e)[:80]})")
    rank = jload(d / rf(broker, d), {})
    close = {r["symbol"]: r["close"] for r in rank.get("table", []) if r.get("close") is not None}
    live = jload(d / "mom_live_prices.json", {})
    pdate = live.get("price_date") or (live.get("fetched_at") or "")[:10]      # the session the live prices belong to (a pre-open run carries yesterday's close)
    lp = live.get("prices") or {} if pdate >= (rank.get("as_of") or "") else {}
    sl = {s: v for s, v in (jload(d / "mom_portfolio.json", {}).get("sleeve") or {}).items() if (v or {}).get("qty")}
    date = when or (pdate if lp else rank.get("as_of")) or datetime.now(MR.IST).date().isoformat()
    open_v = cost = 0.0
    for s, v in sl.items():
        px = lp.get(s) or close.get(s)
        if px is None:
            continue
        open_v += v["qty"] * px
        cost += v["qty"] * (v["avg_cost"] if v.get("avg_cost") is not None else px)
    dep, real = MR.ledger_totals(L)
    cash = dep + real - cost
    value = open_v + cash
    nav = [r for r in L["nav"] if r["date"] != date]
    prev = [r for r in nav if r["date"] < date]
    if prev:
        p = prev[-1]
        flow = dep - p["deposits"] if "deposits" in p else sum(x["amount"] for x in L["deposits"] if p["date"] < x["date"] <= date)   # money added since the previous row's own deposit total (a deposit dated after a row that already counted it is no new flow)
        idx = p["index"] * (value - flow) / p["value"] if p["value"] else p["index"]
    else:
        idx = 100.0
    nav.append({"date": date, "value": round(value), "open_value": round(open_v), "invested": round(cost), "cash": round(cash), "deposits": round(dep),
                "realized": round(real), "profit": round(value - dep), "index": round(idx, 2),
                "ts": datetime.now(MR.IST).isoformat(timespec="seconds")})       # one row per date: the last run of the day replaces the earlier ones (user 2026-12-31, Dashboard equity curve)
    L["nav"] = sorted(nav, key=lambda r: r["date"])[-800:]
    lsave(broker, L)
    return L["nav"][-1]


COLS = {"symbol": ("symbol", "tradingsymbol", "scrip", "scripname", "scrip name", "security", "security name", "stock", "stock name", "name", "instrument"),
        "date": ("trade_date", "trade date", "date", "tradedate", "order_execution_time", "executed at"),
        "action": ("trade_type", "trade type", "buy/sell", "buy_sell", "side", "type", "action", "transaction type", "transactiontype"),
        "qty": ("quantity", "qty", "traded qty", "trade qty", "traded quantity"),
        "price": ("price", "rate", "trade price", "avg price", "average price", "traded price"),
        "order_id": ("order_id", "order id", "orderid", "order no", "order number", "exchange order id")}


def read_tradebook(path, name_map=None):
    """A tradebook CSV (any broker's export) as fills; rows of one order are merged (quantity added, price weighted). Returns (fills, unmatched)."""
    with open(path, newline="", encoding="utf-8-sig") as fh:
        rows = list(csv.reader(fh))
    hi = next((i for i, r in enumerate(rows) if sum(1 for c in r if c.strip().lower() in sum((list(v) for v in COLS.values()), [])) >= 3), None)
    if hi is None:
        sys.exit("REFUSED: no header row with symbol / date / side / quantity / price columns found in the tradebook")
    head = [c.strip().lower() for c in rows[hi]]
    col = {}
    for k, names in COLS.items():
        for n in names:
            if n in head:
                col[k] = head.index(n); break
    miss = [k for k in ("symbol", "date", "action", "qty", "price") if k not in col]
    if miss:
        sys.exit(f"REFUSED: tradebook columns not found: {', '.join(miss)} (header: {', '.join(head)})")
    merged, bad = {}, []
    for r in rows[hi + 1:]:
        if len(r) <= max(col.values()) or not r[col["symbol"]].strip():
            continue
        try:
            raw = r[col["date"]].strip()
            m = re.match(r"(\d{4})-(\d{2})-(\d{2})", raw) or re.match(r"(\d{2})[-/](\d{2})[-/](\d{4})", raw)
            dt = f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if len(m.group(1)) == 4 else f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
            side = r[col["action"]].strip().upper()
            side = "BUY" if side.startswith("B") else "SELL" if side.startswith("S") else None
            q = int(float(r[col["qty"]].replace(",", ""))); px = float(r[col["price"]].replace(",", ""))
            if not side or q < 1:
                raise ValueError
        except (ValueError, AttributeError):
            bad.append(r[col["symbol"]]); continue
        sym = r[col["symbol"]].strip().upper().replace("-EQ", "")
        sym = (name_map or {}).get(sym, sym)
        oid = r[col["order_id"]].strip() if "order_id" in col else ""
        k = (dt, sym, side, oid or f"{dt}|{sym}|{side}")
        m0 = merged.setdefault(k, {"symbol": sym, "date": dt, "action": side, "qty": 0, "value": 0.0, "order_id": oid or None})
        m0["qty"] += q; m0["value"] += q * px
    fills = [{"symbol": m["symbol"], "date": m["date"], "action": m["action"], "qty": m["qty"], "price": round(m["value"] / m["qty"], 4), "order_id": m["order_id"]} for m in merged.values()]
    return fills, bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--broker", required=True, choices=list(MR.BROKERS))
    ap.add_argument("--fills")
    ap.add_argument("--tradebook")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--nav", action="store_true")
    ap.add_argument("--mirror", action="store_true", help="MC only: MOM portfolio = holdings of the ranked universe")
    ap.add_argument("--prices-json")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    d = data(a.broker)
    if a.list:
        pf = jload(d / "mom_portfolio.json", {})
        print(" ".join(sorted(s for s, v in (pf.get("sleeve") or {}).items() if (v or {}).get("qty"))))
        return
    if a.prices_json:
        px = {k: float(v) for k, v in jload(a.prices_json, {}).items() if v}
        (d / "mom_live_prices.json").write_text(json.dumps({"fetched_at": datetime.now(MR.IST).isoformat(timespec="seconds"), "prices": px}, indent=1) + "\n")
        print(f"{a.broker.upper()} MOM portfolio prices: {len(px)} saved")
        r = snapshot_nav(a.broker)
        if r:
            print(f"  value log {r['date']}: value {r['value']:,}, profit {r['profit']:+,}, index {r['index']}")
        return
    if a.nav:
        r = snapshot_nav(a.broker)
        print(f"{a.broker.upper()} value log: " + (f"{r['date']} value {r['value']:,}, profit {r['profit']:+,}, index {r['index']}" if r else "no deposit recorded yet"))
        return
    if a.mirror:
        if a.broker != "mc":
            sys.exit("REFUSED: --mirror is for MC only (AZ and ND share holdings with the swing book: use --fills or --tradebook)")
        log, amb, sl = mirror(a.broker, a.dry_run)
        print(f"MC-MOM mirror{' (dry run)' if a.dry_run else ''}: {len(log)} change(s), {len(sl)} position(s)")
        for l in log:
            print("  " + l)
        if not a.dry_run:
            snapshot_nav(a.broker)
        return
    if a.tradebook:
        nm = jload(d / "nd_name_map.json", {}) if a.broker == "nd" else {}
        fills, bad = read_tradebook(a.tradebook, nm if isinstance(nm, dict) else {})
        log, amb, sl = sync(a.broker, fills, a.dry_run, is_loose=True)
        print(f"{a.broker.upper()} tradebook: {len(fills)} order(s) read, {len(log)} change(s), {len(sl)} position(s)" + (f"; {len(bad)} row(s) unreadable" if bad else ""))
    elif a.fills:
        log, amb, sl = sync(a.broker, jload(a.fills, []), a.dry_run)
        print(f"{a.broker.upper()} MOM sync{' (dry run)' if a.dry_run else ''}: {len(log)} change(s), {len(sl)} position(s)")
    else:
        sys.exit("REFUSED: give --fills, --tradebook, --mirror, --nav, --list or --prices-json")
    for l in log:
        print("  " + l)
    for l in amb:
        print("  AMBIGUOUS " + l)
    if log and not a.dry_run:
        snapshot_nav(a.broker)
    if amb:
        sys.exit(3)


if __name__ == "__main__":
    main()
