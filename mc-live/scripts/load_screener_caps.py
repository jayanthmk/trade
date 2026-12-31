#!/usr/bin/env python3
"""Load market caps from a screener CSV export (user 2026-12-31) into mc-live/data/screener_caps.json.
Columns used: 'NSE Code', 'Market Capitalization' (Rs Cr), 'Current Price'. The price feed stays the primary cap source (mc_universe.json);
scripts/mom_rank.py roc_universe() reads this file only for a symbol the feed has no cap for. Re-load whenever the user exports a fresh list.
Usage: python mc-live/scripts/load_screener_caps.py <csv>"""
import json, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
import pandas as pd

out = Path(__file__).resolve().parents[1] / "data" / "screener_caps.json"
d = pd.read_csv(sys.argv[1]).dropna(subset=["NSE Code", "Market Capitalization"])
caps = {str(r["NSE Code"]).strip(): {"mcap_cr": round(float(r["Market Capitalization"]), 1), "price": float(r["Current Price"])} for _, r in d.iterrows()}
stamp = datetime.now(timezone(timedelta(hours=5, minutes=30))).isoformat(timespec="seconds")
out.write_text(json.dumps({"loaded_at": stamp, "source": "screener CSV export (user), market cap in Rs Cr", "count": len(caps), "caps": caps}, separators=(",", ":")))
print(f"{len(caps)} caps loaded -> {out.name}")
