#!/usr/bin/env python3
"""MC universe: manual add / delete of one stock (used by the /mc-stock skill).

  python mc-live/scripts/mc_manual.py list
  python mc-live/scripts/mc_manual.py add --symbol X --name "..." --exchange NSE|BSE [--isin ..] [--security-id ..] [--mcap-cr N] [--price N]
  python mc-live/scripts/mc_manual.py remove --symbol X [--reason ".."]
  python mc-live/scripts/mc_manual.py undo-remove --symbol X

State lives in data/mc_manual.json (survives refreshes; build_mc_universe.py applies it):
  added   = stocks the user added by hand (kept even if outside the market-cap band)
  removed = stocks the user deleted (never listed, even if they are in the band)
The universe file data/mc_universe.json is also edited here so the page shows the change at once.
Own data only: reads nothing from the other workspaces.
"""
import argparse, json, os, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(os.environ.get("MC_DATA") or Path(__file__).resolve().parent.parent / "data")
IST = timezone(timedelta(hours=5, minutes=30))


def now():
    return datetime.now(IST).isoformat(timespec="seconds")


def load(p, default):
    try:
        return json.loads(Path(p).read_text())
    except Exception:
        return default


def save_manual(m):
    (DATA / "mc_manual.json").write_text(json.dumps(m, indent=1, ensure_ascii=False))


def save_universe(u):
    u["in_band"] = len(u["stocks"])
    (DATA / "mc_universe.json").write_text(json.dumps(u, separators=(",", ":")))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["list", "add", "remove", "undo-remove"])
    ap.add_argument("--symbol")
    ap.add_argument("--name", default="")
    ap.add_argument("--exchange", choices=["NSE", "BSE"])
    ap.add_argument("--isin", default="")
    ap.add_argument("--security-id", default="")
    ap.add_argument("--mcap-cr", type=float)
    ap.add_argument("--price", type=float)
    ap.add_argument("--reason", default="")
    a = ap.parse_args()
    m = load(DATA / "mc_manual.json", {"added": [], "removed": []})
    u = load(DATA / "mc_universe.json", {"stocks": []})
    sym = (a.symbol or "").strip().upper()
    if a.cmd == "list":
        print(f"added by hand: {len(m['added'])}")
        for r in m["added"]:
            print(f"  {r['symbol']:<14} {r['exchange']}  {r.get('name','')}  (added {r['added_on'][:10]})")
        print(f"deleted by hand: {len(m['removed'])}")
        for r in m["removed"]:
            print(f"  {r['symbol']:<14} {r.get('reason','')}  (deleted {r['removed_on'][:10]})")
        print(f"universe file: {len(u['stocks'])} stocks")
        return 0
    if not sym:
        print("--symbol is required"); return 2
    held = {s["symbol"]: s for s in u["stocks"]}
    if a.cmd == "add":
        if not a.exchange:
            print("--exchange is required"); return 2
        if sym in held and not any(r["symbol"] == sym for r in m["removed"]):
            print(f"{sym} is already in the universe ({held[sym]['exchange']}, Rs{held[sym]['mcap_cr']:,.0f} Cr): nothing to add"); return 0
        m["removed"] = [r for r in m["removed"] if r["symbol"] != sym]   # adding a deleted stock back clears the delete
        m["added"] = [r for r in m["added"] if r["symbol"] != sym]
        row = {"symbol": sym, "name": a.name, "isin": a.isin, "exchange": a.exchange, "series": "", "security_id": a.security_id,
               "mcap_cr": a.mcap_cr, "price": a.price, "added_on": now(), "manual": True}
        m["added"].append(row)
        u["stocks"] = [s for s in u["stocks"] if s["symbol"] != sym]
        u["stocks"].append({**row, "as_of": now(), "mcap_cr": a.mcap_cr or 0, "price": a.price or 0})
        u["stocks"].sort(key=lambda r: -(r.get("mcap_cr") or 0))
        save_manual(m); save_universe(u)
        print(f"added {sym} ({a.exchange}). Universe now {len(u['stocks'])} stocks.")
    elif a.cmd == "remove":
        was_manual = any(r["symbol"] == sym for r in m["added"])
        m["added"] = [r for r in m["added"] if r["symbol"] != sym]
        if sym not in held and not was_manual:
            print(f"{sym} is not in the universe: nothing to delete"); return 0
        if not was_manual:   # an automatic (band) stock: remember the delete so refreshes keep it out
            m["removed"] = [r for r in m["removed"] if r["symbol"] != sym] + [{"symbol": sym, "reason": a.reason, "removed_on": now()}]
        u["stocks"] = [s for s in u["stocks"] if s["symbol"] != sym]
        save_manual(m); save_universe(u)
        print(f"deleted {sym}" + (" (it was a manual add)" if was_manual else " (kept out of every refresh)") + f". Universe now {len(u['stocks'])} stocks.")
    else:
        n = len(m["removed"]); m["removed"] = [r for r in m["removed"] if r["symbol"] != sym]
        save_manual(m)
        print(f"{sym}: delete undone" if len(m["removed"]) < n else f"{sym} was not deleted by hand")
        if len(m["removed"]) < n:
            print("It returns at the next refresh (python mc-live/scripts/build_mc_universe.py).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
