#!/usr/bin/env python3
"""Megaverse check (user 2026-12-31): is a stock in any of the three core momentum portfolios (AZ = current Nifty F&O, ND = the user's static list, MC = the user's static list)?
If yes, says which; if not, suggests the portfolio by market cap (F&O -> AZ; not F&O: Rs 10,000 Cr and above -> ND, Rs 500 to 10,000 Cr -> MC, under Rs 500 Cr none). Read-only, suggests only.
Also prints any overlap between the three portfolios. Usage: python scripts/megaverse_check.py [SYMBOL ...]   (no symbol = overlap check only)"""
import json, sys
from pathlib import Path
R = Path(__file__).resolve().parents[1]
J = lambda p: json.loads((R / p).read_text()) if (R / p).exists() else {}

fno = J("az-live/data/fno_universe.json"); fno = set(fno.get("symbols") or [x["symbol"] if isinstance(x, dict) else x for x in fno.get("stocks", [])])
mc_s, nd_s = J("mc-live/data/mc_static_universe.json"), J("nd-live/data/nd_static_universe.json")
P = {"AZ": fno, "ND": set(nd_s.get("symbols", [])), "MC": set(mc_s.get("symbols", []))}
caps = {}
for src in (J("mc-live/data/screener_caps.json").get("caps", {}), mc_s.get("caps", {}), nd_s.get("caps", {})):
    caps.update({k: (v.get("mcap_cr") if isinstance(v, dict) else v) for k, v in src.items()})
for r in J("mc-live/data/mc_universe.json").get("stocks", []):
    if r.get("mcap_cr"): caps[r["symbol"]] = r["mcap_cr"]

def cap_of(s):
    if s in caps: return caps[s]
    try:
        import yfinance as yf
        t = yf.Ticker(s + ".NS"); c = t.fast_info["marketCap"]
        return round(c / 1e7, 1) if c else None
    except Exception:
        return None

def suggest(s, cap):
    if s in fno: return "AZ (F&O member)"
    if cap is None: return "market cap unknown: give it to me (or a screener row) and I place it"
    return "ND (cap Rs {:,.0f} Cr, 10,000 and above, not F&O)".format(cap) if cap >= 10000 else "MC (cap Rs {:,.0f} Cr, 500 to 10,000)".format(cap) if cap >= 500 else "none: cap Rs {:,.0f} Cr is under Rs 500 Cr".format(cap)

print("| Portfolio | Stocks |\n|---|---|"); [print(f"| {k} | {len(v)} |") for k, v in P.items()]
ov = [(a, b, sorted(P[a] & P[b])) for a, b in (("AZ", "ND"), ("AZ", "MC"), ("ND", "MC")) if P[a] & P[b]]
print("Overlap: " + ("none" if not ov else "; ".join(f"{a}/{b}: {', '.join(x)}" for a, b, x in ov)))
if len(sys.argv) > 1:
    print("\n| Stock | In megaverse | Cap Rs Cr | Suggest |\n|---|---|---|---|")
    for s in (x.upper() for x in sys.argv[1:]):
        where = [k for k, v in P.items() if s in v]
        cap = cap_of(s)
        print(f"| {s} | {', '.join(where) if where else 'no'} | {cap if cap is not None else '?'} | {'already in ' + ' and '.join(where) if where else suggest(s, cap)} |")
