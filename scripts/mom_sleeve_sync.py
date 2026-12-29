"""Momentum sleeve auto-recording (user 2026-12-29: 'pull holdings once I place the buy and refresh CMP whenever I run refresh').

Called by the az / nd / mc refresh skills right after the day's fills are known. Information only: it writes the sleeve record
(<broker>-live/data/mom_portfolio.json, the same file `mom_rank.py --sleeve-set` writes) and the live prices file; no order, no signal.

  python scripts/mom_sleeve_sync.py --broker nd --fills fills.json [--dry-run]
      fills.json = [{"symbol","date","action","qty","price","order_id"}] (the refresh's own scratch list, equity only).
      BUY on or after 2026-12-28 of a stock in this sleeve's ranked universe  -> sleeve qty up, average cost weighted, entry date = first fill date.
      SELL of a sleeve stock -> sleeve qty down (cleared at 0), but only when the stock is held ONLY by the sleeve (the broker holding equals the
      sleeve quantity before or after the sale); a stock also held as a swing position is AMBIGUOUS: nothing is changed, the run says so (exit code 3)
      and the user names the sleeve quantity (`mom_rank.py --sleeve-set`). Fills already applied are remembered (`applied`), so a re-run the same day never doubles.
  python scripts/mom_sleeve_sync.py --broker mc --mirror [--dry-run]
      MC has no swing book and no trade pull: every holding of a ranked-universe stock IS the sleeve, so the sleeve is set to the holdings snapshot
      (quantity and average cost from it, entry date = the first refresh that saw it; a stock that left the holdings leaves the sleeve). Idempotent.
  python scripts/mom_sleeve_sync.py --broker nd --list            print the sleeve symbols (for the one price call)
  python scripts/mom_sleeve_sync.py --broker nd --prices-json p.json   p.json = {"SYM": ltp}; writes <broker>-live/data/mom_live_prices.json

Skipped on purpose: a BUY before the cut-off, a BUY of a stock outside the ranked universe, and (ND) the covered-call investment shares.
"""
import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mom_rank as MR  # noqa: E402

ROOT = MR.ROOT
CUTOFF = "2026-12-28"          # swing entries are off from here: a BUY is a sleeve buy (CLAUDE.md, overlap tag)


def data(broker):
    return ROOT / f"{broker}-live" / "data"


def jload(f, default):
    try:
        return json.loads(Path(f).read_text())
    except (OSError, ValueError):
        return default


def key(f):
    return "|".join(str(f.get(k, "")) for k in ("date", "symbol", "action", "qty", "price", "order_id"))


def sync(broker, fills, dry=False):
    d = data(broker)
    rank = jload(d / "mom_rank.json", {})
    universe = {r["symbol"] for r in rank.get("table", [])}
    skip = set()
    if broker == "nd":
        skip = set((jload(d / "cc_config.json", {}).get("universe") or {}).keys())   # investment shares, never the sleeve
    pf = jload(d / "mom_portfolio.json", {})
    sleeve = {s: dict(v) for s, v in (pf.get("sleeve") or {}).items() if (v or {}).get("qty")}
    applied = list(pf.get("applied") or [])
    seen = set(applied)
    hold = {h["symbol"]: int(h["qty"]) for h in jload(d / "holdings_snapshot.json", {}).get("holdings", [])}
    log, ambiguous = [], []
    for f in sorted(fills, key=lambda x: (x["date"], x["action"] != "BUY")):
        s, act, q, px, dt = f["symbol"].upper(), f["action"].upper(), int(f["qty"]), float(f.get("price") or 0), f["date"]
        if key(f) in seen or dt < CUTOFF or s in skip:
            continue
        if act == "BUY":
            if s not in universe:
                continue
            o = sleeve.get(s)
            if o:
                oq = int(o["qty"]); oa = o.get("avg_cost")
                na = round((oa * oq + px * q) / (oq + q), 4) if oa is not None and px else oa
                sleeve[s] = {"qty": oq + q, "avg_cost": na, "date": o.get("date") or dt}
            else:
                sleeve[s] = {"qty": q, "avg_cost": round(px, 4) if px else None, "date": dt}
            log.append(f"{dt} BUY  {s} +{q} @ {px:g} -> sleeve {sleeve[s]['qty']}")
        elif act == "SELL" and s in sleeve:
            oq = int(sleeve[s]["qty"]); hn = hold.get(s)
            if hn is not None and hn in (oq, oq - q):
                nq = oq - q
                if nq <= 0:
                    sleeve.pop(s)
                else:
                    sleeve[s]["qty"] = nq
                log.append(f"{dt} SELL {s} -{q} @ {px:g} -> sleeve {max(nq, 0)}")
            else:
                ambiguous.append(f"{s}: sold {q}, sleeve holds {oq}, broker holds {hn}: also held outside the sleeve, say how many sleeve shares remain")
                continue
        else:
            continue
        applied.append(key(f))
    if dry:
        return log, ambiguous, sleeve
    if log:
        pf["sleeve"] = sleeve
        pf["holdings"] = sorted(sleeve)
        pf["applied"] = applied[-400:]
        pf["updated"] = datetime.now(MR.IST).isoformat(timespec="seconds")
        (d / "mom_portfolio.json").write_text(json.dumps(pf, indent=1) + "\n")
        if rank:   # keep the page's view in step until the next /mom-rank run (sell / keep / buy lists are not recomputed here)
            rank["sleeve_positions"] = sleeve
            rank["held"] = sorted(set(rank.get("held", [])) | set(sleeve))
            (d / "mom_rank.json").write_text(json.dumps(rank, indent=1) + "\n")
    return log, ambiguous, sleeve


def mirror(broker, dry=False):
    """MC only: sleeve = holdings of the ranked universe, from the holdings snapshot (state sync, safe to repeat)."""
    d = data(broker)
    rank = jload(d / "mom_rank.json", {})
    universe = {r["symbol"] for r in rank.get("table", [])}
    pf = jload(d / "mom_portfolio.json", {})
    old = {s: dict(v) for s, v in (pf.get("sleeve") or {}).items() if (v or {}).get("qty")}
    snap = jload(d / "holdings_snapshot.json", {})
    today = datetime.now(MR.IST).date().isoformat()
    new, log = {}, []
    for h in snap.get("holdings", []):
        s, q = h["symbol"], int(h["qty"])
        if s not in universe or q < 1:
            continue
        o = old.get(s) or {}
        new[s] = {"qty": q, "avg_cost": h.get("avg_cost"), "date": o.get("date") or today}
        if o.get("qty") != q:
            log.append(f"{s}: sleeve {o.get('qty', 0)} -> {q}")
    for s in old:
        if s not in new:
            log.append(f"{s}: sleeve {old[s]['qty']} -> 0 (left the holdings)")
    if dry or not log:
        return log, [], new
    pf["sleeve"] = new
    pf["holdings"] = sorted(new)
    pf["updated"] = datetime.now(MR.IST).isoformat(timespec="seconds")
    (d / "mom_portfolio.json").write_text(json.dumps(pf, indent=1) + "\n")
    if rank:
        rank["sleeve_positions"] = new
        rank["held"] = sorted(set(rank.get("held", [])) | set(new))
        (d / "mom_rank.json").write_text(json.dumps(rank, indent=1) + "\n")
    return log, [], new


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--broker", required=True, choices=list(MR.BROKERS))
    ap.add_argument("--fills")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--mirror", action="store_true", help="MC only: sleeve = holdings of the ranked universe")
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
        print(f"{a.broker.upper()} sleeve prices: {len(px)} saved")
        return
    if a.mirror:
        if a.broker != "mc":
            sys.exit("REFUSED: --mirror is for MC only (AZ and ND share holdings with the swing book: use --fills)")
        log, amb, sl = mirror(a.broker, a.dry_run)
        print(f"MC sleeve mirror{' (dry run)' if a.dry_run else ''}: {len(log)} change(s), {len(sl)} position(s)")
        for l in log:
            print("  " + l)
        return
    if not a.fills:
        sys.exit("REFUSED: give --fills, --mirror, --list or --prices-json")
    log, amb, sl = sync(a.broker, jload(a.fills, []), a.dry_run)
    print(f"{a.broker.upper()} sleeve sync{' (dry run)' if a.dry_run else ''}: {len(log)} change(s), {len(sl)} position(s)")
    for l in log:
        print("  " + l)
    for l in amb:
        print("  AMBIGUOUS " + l)
    if amb:
        sys.exit(3)


if __name__ == "__main__":
    main()
