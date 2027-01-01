#!/usr/bin/env python3
"""ND static universe (user 2026-12-31): ND ranks only the user's own list, minus any stock that is in the AZ F&O list (the user's "bucket 1"), nothing else is screened.
Reads a screener export ('NSE Code', 'Market Capitalization') -> nd-live/data/nd_static_universe.json. F&O members are removed at load time and again at every run (scripts/mom_rank.py
removes any that joins F&O later and says so). BSE-only rows are kept in `bse_only` and not ranked (the price files are NSE).
Usage: python scripts/load_nd_static_universe.py <csv>"""
import json, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "nd-live" / "data" / "nd_static_universe.json"
d = pd.read_csv(sys.argv[1]); n = d.dropna(subset=["NSE Code"])
fno = set(json.loads((ROOT / "az-live" / "data" / "fno_universe.json").read_text())["symbols"])
allsyms = list(dict.fromkeys(str(x).strip() for x in n["NSE Code"]))
syms = [s for s in allsyms if s not in fno]; overlap = [s for s in allsyms if s in fno]
ind = {str(r["NSE Code"]).strip(): str(r["Industry Group"]).strip() for _, r in n.iterrows() if pd.notna(r.get("Industry Group"))}
caps = {str(r["NSE Code"]).strip(): round(float(r["Market Capitalization"]), 1) for _, r in n.iterrows() if pd.notna(r.get("Market Capitalization"))}
ist = timezone(timedelta(hours=5, minutes=30))
OUT.write_text(json.dumps({"loaded_at": datetime.now(ist).isoformat(timespec="seconds"), "source": "user's screener export, F&O members removed", "count": len(syms), "symbols": syms,
                           "removed_fno": overlap, "caps": {k: v for k, v in caps.items() if k in syms}, "industry": {k: v for k, v in ind.items() if k in syms}, "bse_only": [str(x) for x in d[d["NSE Code"].isna()]["Name"]]}, separators=(",", ":")))
print(f"{len(allsyms)} NSE symbols in the file, {len(overlap)} removed as F&O, {len(syms)} kept -> {OUT.name}")
