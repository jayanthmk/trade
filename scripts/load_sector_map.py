#!/usr/bin/env python3
"""One sector map for the momentum tables (user 2026-12-31): symbol -> Industry Group from the user's own screener exports, so AZ, ND and MC share one naming style
and the sector filter shows no near-duplicates. Merges every CSV given into market-data/sector_map.json (a later file fills only symbols not yet present; existing entries, including the hand-added FORCEMOT, SHREECEM and PAGEIND, are kept).
Usage: python scripts/load_sector_map.py <csv> [<csv> ...]"""
import json, sys
from pathlib import Path
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "market-data" / "sector_map.json"
m = json.loads(OUT.read_text()) if OUT.exists() else {}
for f in sys.argv[1:]:
    d = pd.read_csv(f).dropna(subset=["NSE Code"])
    for _, r in d.iterrows():
        if pd.notna(r.get("Industry Group")) and str(r["Industry Group"]).strip():
            m.setdefault(str(r["NSE Code"]).strip(), " ".join(str(r["Industry Group"]).split()))
OUT.write_text(json.dumps(dict(sorted(m.items())), separators=(",", ":")))
print(f"{len(m)} symbols, {len(set(m.values()))} industry groups -> {OUT.name}")
