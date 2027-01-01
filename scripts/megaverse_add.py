#!/usr/bin/env python3
"""Add stocks to the ND or MC static list (user 2026-12-31, skill stock-check). AZ is the Nifty F&O list and is never edited here.
Usage: python scripts/megaverse_add.py SYM:CAP_CR[:INDUSTRY GROUP] [...] [--to nd|mc] [--force] [--apply]
  The portfolio is chosen by market cap (Rs 10,000 Cr and above = ND, Rs 500 to 10,000 Cr = MC, under Rs 500 Cr = refused) unless --to is given (needs --force when the cap is outside the band).
  A stock already in any portfolio (or in F&O) or not listed on NSE is refused, unless it is a BSE-only stock with bars on file (`python scripts/fetch_bse_bars.py SYMBOL:BSECODE` first; it is then ranked from those bars). Without --apply nothing is written (a plan is printed). With --apply the symbol, cap and industry go into the list file
  (`mc-live/data/mc_static_universe.json` or `nd-live/data/nd_static_universe.json`, with an `added` log) and the industry into `market-data/sector_map.json`; run /mom-rank afterwards."""
import json, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
R = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import listing as LS          # noqa: E402
J = lambda p: json.loads((R / p).read_text()) if (R / p).exists() else {}
FILES = {"ND": "nd-live/data/nd_static_universe.json", "MC": "mc-live/data/mc_static_universe.json"}


def main(argv):
    apply, force = "--apply" in argv, "--force" in argv
    to = None
    if "--to" in argv:
        to = argv[argv.index("--to") + 1].upper(); argv = [a for i, a in enumerate(argv) if a != "--to" and (i == 0 or argv[i - 1] != "--to")]
    items = [a for a in argv if not a.startswith("--")]
    if not items:
        sys.exit(__doc__)
    fno = J("az-live/data/fno_universe.json"); fno = set(fno.get("symbols") or [x["symbol"] if isinstance(x, dict) else x for x in fno.get("stocks", [])])
    L = {k: J(v) for k, v in FILES.items()}
    members = {"AZ": fno, "ND": set(L["ND"].get("symbols", [])), "MC": set(L["MC"].get("symbols", []))}
    raw = R / "tmp" / "backtester_checkpoints" / "checkpoints" / "raw"
    smap = J("market-data/sector_map.json"); plan, rows = [], []
    nse = LS.nse_listing()
    BSE = LS.bse_bars()      # BSE-only stocks with price bars (the backtester's _BO files, else scripts/fetch_bse_bars.py): they can be placed and ranked
    for it in items:
        sym, _, rest = it.partition(":"); sym = sym.strip().upper(); cap_s, _, ind = rest.partition(":"); ind = " ".join(ind.split())
        where = [k for k, v in members.items() if sym in v]
        try:
            cap = float(cap_s) if cap_s else None
        except ValueError:
            cap = None
        if where:
            rows.append((sym, cap, "-", f"refused: already in {' and '.join(where)}")); continue
        if nse and sym not in nse and sym not in BSE:
            b = LS.find_bse(sym)
            rows.append((sym, cap, "-", "refused: not listed on NSE" + (f"; BSE only (code {b[0]['bse_code']}): the price files are NSE only, so it cannot be ranked" if b else " and not among the BSE rows I can read")))
            continue
        if cap is None:
            rows.append((sym, None, "-", "refused: give the market cap in Rs Cr as SYM:CAP")); continue
        tgt = to or ("ND" if cap >= 10000 else "MC" if cap >= 500 else None)
        band_ok = (tgt == "ND" and cap >= 10000) or (tgt == "MC" and 500 <= cap < 10000)
        if tgt not in ("ND", "MC"):
            rows.append((sym, cap, "-", f"refused: cap under Rs 500 Cr, no portfolio (use --to {'nd' if False else 'mc'} --force to override)")); continue
        if not band_ok and not force:
            rows.append((sym, cap, tgt, f"refused: Rs {cap:,.0f} Cr is outside the {tgt} band (--force to override)")); continue
        note = " (BSE only: ranked from BSE bars, no NSE series, ASM or GSM check)" if sym in BSE else "" if (raw / f"{sym}_NS.parquet").exists() else " (no price file yet: not ranked until the backtester adds it)"
        if not ind and sym not in smap:
            note += " (no industry given: the older sector sources apply)"
        plan.append((sym, cap, tgt, ind)); rows.append((sym, cap, tgt, ("added" if apply else "would add") + note))
    print("| Stock | Cap Rs Cr | Portfolio | Result |\n|---|---|---|---|")
    for s, c, t, r in rows:
        print(f"| {s} | {c if c is not None else '?'} | {t} | {r} |")
    if apply and plan:
        ist = datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
        for s, c, t, ind in plan:
            d = L[t]; d["symbols"] = list(d.get("symbols", [])) + [s]; d.setdefault("caps", {})[s] = c; d["count"] = len(d["symbols"])
            if ind: d.setdefault("industry", {})[s] = ind; smap[s] = ind
            d.setdefault("added", []).append({"symbol": s, "date": ist, "cap_cr": c})
        for t in {p[2] for p in plan}:
            (R / FILES[t]).write_text(json.dumps(L[t], separators=(",", ":")))
        (R / "market-data" / "sector_map.json").write_text(json.dumps(dict(sorted(smap.items())), separators=(",", ":")))
        print(f"\nWrote {len(plan)} stock(s). Run /mom-rank to rank them; the lists change only on your word.")
        try:   # queue the new stocks in the backtester's price universe so the next daily OHLC run fetches their history (user 2026-12-31)
            import sync_megaverse_universe as SU
            SU.main()
        except Exception as e:
            print(f"note: price universe not synced ({str(e)[:80]}): run python scripts/sync_megaverse_universe.py")
    elif plan:
        print("\nPlan only, nothing written. Add --apply to write it.")


if __name__ == "__main__":
    main(sys.argv[1:])
