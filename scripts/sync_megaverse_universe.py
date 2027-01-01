"""Keep the backtester's price universe in step with the megaverse (user 2026-12-31).

The daily OHLC workflow only updates the symbols in backtester/data/universe_clean.csv. A stock of the AZ, ND or MC list that is not in that
file never gets bars, so it is never ranked. This script queues every missing megaverse stock in backtester/data/universe_manual_additions.csv and
regenerates universe_clean.csv (backtester/scripts/clean_universe.py); the next daily workflow run then fetches the full history itself (a symbol
new to the manifest is PENDING and caught up in the same run), so nothing is done twice.

  python scripts/sync_megaverse_universe.py            probe the feed, queue the missing stocks, regenerate the universe
  python scripts/sync_megaverse_universe.py --check    read-only: exit 1 when a megaverse stock is neither in the universe nor listed in
                                                       market-data/megaverse_no_feed.json (CI runs this)
A stock the feed has no data for (neither .NS nor .BO) goes in market-data/megaverse_no_feed.json with the date, and is reported, never guessed.
megaverse_add.py --apply and the monthly F&O list update call this, so the lists and the price universe move together."""
import csv
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BT = ROOT / "backtester"
ADD = BT / "data" / "universe_manual_additions.csv"
CLEAN = BT / "data" / "universe_clean.csv"
NOFEED = ROOT / "market-data" / "megaverse_no_feed.json"
LISTS = {"AZ": ROOT / "az-live" / "data" / "fno_universe.json", "ND": ROOT / "nd-live" / "data" / "nd_static_universe.json", "MC": ROOT / "mc-live" / "data" / "mc_static_universe.json"}


def members():
    out = {}
    for pf, p in LISTS.items():
        j = json.loads(p.read_text())
        if isinstance(j, dict):
            for k in ("stocks", "symbols", "universe", "rows"):
                if k in j:
                    j = j[k]
                    break
        for x in j:
            out.setdefault(x["symbol"] if isinstance(x, dict) else x, pf)
    return out


def universe():
    have = set()
    for f in (CLEAN, ADD):
        if f.exists():
            have |= {r["symbol"].strip().rsplit(".", 1)[0] for r in csv.DictReader(f.open()) if r.get("symbol")}
    return have


def missing():
    nofeed = json.loads(NOFEED.read_text()) if NOFEED.exists() else {}
    have = universe()
    return sorted(s for s in members() if s not in have and s not in nofeed), nofeed


def probe(symbols):
    """{symbol: '.NS' | '.BO' | None}: the suffix whose last month of daily bars the feed can serve"""
    import yfinance as yf
    res = {s: None for s in symbols}
    for suf in (".NS", ".BO"):
        todo = [s for s in symbols if res[s] is None]
        if not todo:
            break
        d = yf.download([s + suf for s in todo], period="1mo", interval="1d", group_by="ticker", progress=False, threads=True, auto_adjust=False)
        for s in todo:
            try:
                c = (d[s + suf]["Close"] if len(todo) > 1 else d["Close"]).dropna()
                if len(c) >= 5:
                    res[s] = suf
            except Exception:
                pass
    return res


def main():
    miss, nofeed = missing()
    if "--check" in sys.argv:
        m = members()
        print(f"megaverse stocks outside the price universe: {len(miss)}" + ("" if not miss else " -> " + ", ".join(f"{s} ({m[s]})" for s in miss)))
        sys.exit(1 if miss else 0)
    if not miss:
        print("price universe already covers the megaverse" + (f" ({len(nofeed)} with no feed, listed in market-data/megaverse_no_feed.json)" if nofeed else ""))
        return
    m = members(); found = probe(miss)
    add = [s + suf for s, suf in found.items() if suf]
    lost = [s for s, suf in found.items() if not suf]
    if add:
        with ADD.open("a", newline="") as f:
            w = csv.writer(f)
            for s in add:
                w.writerow([s])
        subprocess.run([sys.executable, str(BT / "scripts" / "clean_universe.py")], check=True, cwd=BT)
    if lost:
        nofeed.update({s: {"portfolio": m[s], "checked": date.today().isoformat()} for s in lost})
        NOFEED.write_text(json.dumps(nofeed, indent=1, sort_keys=True) + "\n")
    print(f"queued {len(add)} in the price universe (fetched in full by the next daily run): " + ", ".join(add))
    print(f"no feed data for {len(lost)}: " + ", ".join(f"{s} ({m[s]})" for s in lost) if lost else "no stock without feed data")


if __name__ == "__main__":
    main()
