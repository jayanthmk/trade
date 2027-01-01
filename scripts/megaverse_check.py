#!/usr/bin/env python3
"""Megaverse check (user 2026-12-31): is a stock in any of the three core momentum portfolios (AZ = current Nifty F&O, ND = the user's static list, MC = the user's static list)?
If yes, says which; if not, suggests the portfolio by market cap (F&O -> AZ; not F&O: Rs 10,000 Cr and above -> ND, Rs 500 to 10,000 Cr -> MC, under Rs 500 Cr none). Read-only, suggests only.
Also prints any overlap between the three portfolios. Usage: python scripts/megaverse_check.py [SYMBOL or company name ...]   (no symbol = overlap check only)"""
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
import listing as LS                                   # noqa: E402  NSE equity lists (official), BSE-only rows from the user's exports
nse = LS.nse_listing()
raw = R / "tmp" / "backtester_checkpoints" / "checkpoints" / "raw"
def cap_of(s):
    if s in caps: return caps[s]
    return None       # the price feed's cap lookup is unauthorised and BSE blocks this session: the caller asks the user for the cap

def suggest(s, cap):
    if s in fno: return "AZ (F&O member)"
    if cap is None: return "market cap unknown: give it to me (or a screener row) and I place it"
    return "ND (cap Rs {:,.0f} Cr, 10,000 and above, not F&O)".format(cap) if cap >= 10000 else "MC (cap Rs {:,.0f} Cr, 500 to 10,000)".format(cap) if cap >= 500 else "none: cap Rs {:,.0f} Cr is under Rs 500 Cr".format(cap)

print("| Portfolio | Stocks |\n|---|---|"); [print(f"| {k} | {len(v)} |") for k, v in P.items()]
ov = [(a, b, sorted(P[a] & P[b])) for a, b in (("AZ", "ND"), ("AZ", "MC"), ("ND", "MC")) if P[a] & P[b]]
print("Overlap: " + ("none" if not ov else "; ".join(f"{a}/{b}: {', '.join(x)}" for a, b, x in ov)))
if len(sys.argv) > 1:
    if not nse:
        print(f"\nNote: NSE's listing could not be read ({LS.nse_listing.error}); symbols are checked against the lists on file only.")
    print("\n| Stock | Listing | In megaverse | Cap Rs Cr | Suggest |\n|---|---|---|---|---|")
    BB = LS.bse_bars(); RG = J("market-data/bse_only.json")        # BSE-only stocks with price bars: the backtester's _BO files, else the repo fallback (scripts/fetch_bse_bars.py)
    CODE = {v["bse_code"]: k for k, v in RG.items() if v.get("bse_code")}
    for tok in sys.argv[1:]:
        rk = tok.strip().upper() if tok.strip().upper() in BB else CODE.get(tok.strip())
        if rk:
            where = [k for k, v in P.items() if rk in v]; cap = cap_of(rk)
            print(f"| {rk} | BSE only{(' (code ' + str(RG[rk]['bse_code']) + ')') if rk in RG else ''}, bars from the {BB[rk]} | {', '.join(where) if where else 'no'} | {cap if cap is not None else '?'} | {'already in ' + ' and '.join(where) if where else suggest(rk, cap)} |")
            continue
        s, cands = LS.find_nse(tok, nse) if nse else (tok.strip().upper(), [])
        if s is None and not any(tok.strip().upper() in v for v in P.values()):
            b = LS.find_bse(tok)
            if b:
                for r in b:
                    print(f"| {r['name']} | BSE only (code {r['bse_code']}) | no | {r['cap_cr'] if r['cap_cr'] is not None else '?'} | BSE only and no bars on file: give me its BSE trading symbol and I fetch them (`python scripts/fetch_bse_bars.py SYMBOL:CODE`), then it can be ranked |")
                continue
            print(f"| {tok} | not found | ? | ? | not on NSE's lists" + (f" (did you mean {', '.join(cands)})" if cands else "") + " and not among the BSE rows I can read (BSE's live listing is blocked here): give me the BSE code or a screener row |")
            continue
        where = [k for k, v in P.items() if s in v]
        info = nse.get(s)
        listing = (f"NSE {info['board']} {info['series']}" if info else "NSE (per lists on file)" if where or s in caps else "not on NSE list")
        if info and info["series"] not in ("EQ",):
            listing += " (not plain EQ: flagged)"
        cap = cap_of(s)
        print(f"| {s} | {listing} | {', '.join(where) if where else 'no'} | {cap if cap is not None else '?'} | {'already in ' + ' and '.join(where) if where else suggest(s, cap)} |")
