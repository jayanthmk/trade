#!/usr/bin/env python3
"""One sector map for the momentum tables (user 2026-12-31): symbol -> Industry Group from the user's own screener exports, so AZ, ND and MC share one naming style
and the sector filter shows no near-duplicates. Merges every CSV given into market-data/sector_map.json (a later file fills only symbols not yet present; existing entries, including the hand-added FORCEMOT, SHREECEM and PAGEIND, are kept).
Usage: python scripts/load_sector_map.py <csv> [<csv> ...]"""
import json, sys
from pathlib import Path
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "market-data" / "sector_map.json"
IDX = OUT.with_name("listing_index.json")     # rows with a BSE code and no NSE code, for the megaverse check (scripts/listing.py)
m = json.loads(OUT.read_text()) if OUT.exists() else {}
idx = json.loads(IDX.read_text()) if IDX.exists() else {"bse_only": []}
have = {str(r["bse_code"]) for r in idx["bse_only"]}
for f in sys.argv[1:]:
    full = pd.read_csv(f)
    for _, r in full[full["NSE Code"].isna() & full["BSE Code"].notna()].iterrows():
        code = str(int(r["BSE Code"]))
        if code not in have:
            have.add(code)
            idx["bse_only"].append({"name": str(r["Name"]).strip(), "bse_code": code, "isin": str(r.get("ISIN Code", "") or "").strip(),
                                    "cap_cr": round(float(r["Market Capitalization"]), 1) if pd.notna(r.get("Market Capitalization")) else None,
                                    "industry": " ".join(str(r.get("Industry Group", "") or "").split())})
    d = full.dropna(subset=["NSE Code"])
    for _, r in d.iterrows():
        if pd.notna(r.get("Industry Group")) and str(r["Industry Group"]).strip():
            m.setdefault(str(r["NSE Code"]).strip(), " ".join(str(r["Industry Group"]).split()))
OUT.write_text(json.dumps(dict(sorted(m.items())), separators=(",", ":")))
IDX.write_text(json.dumps(idx, separators=(",", ":")))
print(f"{len(m)} symbols, {len(set(m.values()))} industry groups -> {OUT.name}; {len(idx['bse_only'])} BSE-only rows -> {IDX.name}")
