"""Turn a pasted IC holdings screen into data/holdings_manual.json (user, 2026-11-30).

Usage: python ic-live/scripts/import_holdings.py <pasted text file>   (tab-separated, the header row 'Stock Symbol  Company Name  ISIN Code  Qty  Average Cost Price
Current Market Price ...' is optional). Stock codes are mapped to NSE symbols through data/ic_symbol_map.json; an unknown code stops the import and is listed (never guessed); stocks in ic_config.json `excluded_holdings` are ignored.
Writes {as_of, rows:[{code, symbol, qty, avg, cmp, isin?, company?}]}; build_holdings_income.py turns it into dividends and yields.
"""
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"


def main(path):
    mp = json.loads((DATA / "ic_symbol_map.json").read_text(encoding="utf-8"))["map"]
    excluded = set(json.loads((DATA / "ic_config.json").read_text(encoding="utf-8")).get("excluded_holdings", []))   # not part of the IC dividend portfolio
    rows, unknown, skipped = [], [], []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        parts = [x.strip() for x in re.split(r"\t+|\s{2,}", line.strip()) if x.strip()]
        if len(parts) < 6 or parts[0].lower().startswith("stock"):
            continue
        try:
            code, company, isin, qty, avg, cmp_ = parts[0], parts[1], parts[2], int(float(parts[3])), float(parts[4]), float(parts[5])
        except ValueError:
            continue
        sym = mp.get(code)
        if sym in excluded or code in excluded:
            skipped.append(sym or code)
            continue
        if not sym:
            unknown.append(code)
            continue
        rows.append({"code": code, "symbol": sym, "qty": qty, "avg": avg, "cmp": cmp_, "isin": isin, "company": company})
    if unknown:
        sys.exit("UNKNOWN stock codes (add them to data/ic_symbol_map.json, never guess): " + ", ".join(unknown))
    if not rows:
        sys.exit("no holdings rows found in " + str(path))
    ist = timezone(timedelta(hours=5, minutes=30))
    out = {"_note": "IC share holdings pasted from the IC holdings screen by the user (no feed). Re-paste about every 2 weeks (/refresh-ic asks).",
           "as_of": datetime.now(ist).strftime("%Y-%m-%d"), "rows": rows}
    (DATA / "holdings_manual.json").write_text(json.dumps(out, indent=1))
    print(f"holdings_manual.json: {len(rows)} holdings as of {out['as_of']}" + (f" (ignored, not part of IC: {', '.join(skipped)})" if skipped else ""))


if __name__ == "__main__":
    main(sys.argv[1])
