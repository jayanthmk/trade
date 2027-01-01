#!/usr/bin/env python3
"""MC static universe (user 2026-12-31): the stocks MC ranks are the ones on the user's own list, nothing is added or screened out by the script.
Reads a screener export ('NSE Code', 'Name', 'Market Capitalization') -> mc-live/data/mc_static_universe.json. Rows without an NSE code (BSE-only) are kept in `bse_only`
and are not ranked (the price files are NSE). The list changes only when the user hands over a new file.
Usage: python mc-live/scripts/load_static_universe.py <csv>"""
import json, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "data" / "mc_static_universe.json"
d = pd.read_csv(sys.argv[1])
n = d.dropna(subset=["NSE Code"])
syms = list(dict.fromkeys(str(x).strip() for x in n["NSE Code"]))
caps = {str(r["NSE Code"]).strip(): round(float(r["Market Capitalization"]), 1) for _, r in n.iterrows() if pd.notna(r.get("Market Capitalization"))}
ind = {str(r["NSE Code"]).strip(): str(r["Industry Group"]).strip() for _, r in n.iterrows() if pd.notna(r.get("Industry Group"))}   # the user's own industry group, used as the sector where no other source has one
bse = [str(x) for x in d[d["NSE Code"].isna()]["Name"]]
ist = timezone(timedelta(hours=5, minutes=30))
OUT.write_text(json.dumps({"loaded_at": datetime.now(ist).isoformat(timespec="seconds"), "source": "user's screener export", "count": len(syms), "symbols": syms, "caps": caps, "industry": ind, "bse_only": bse}, separators=(",", ":")))
print(f"{len(syms)} NSE symbols, {len(bse)} BSE-only rows not ranked -> {OUT.name}")
