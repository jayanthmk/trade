#!/usr/bin/env python3
"""MC workspace: fundamentals of the MC holdings, from the MC MCP (user, 2026-12-27).

The MC MCP works only inside a Claude session. For each MC stock held (holdings_snapshot.json, in_mc_universe),
the assistant calls `fetch_stocks_fundamental_data` (company_names [name], view stats_only: about 600 tokens a stock),
saves each raw reply as <dir>/<SYMBOL>.json and runs:

    python mc-live/scripts/import_fundamentals.py <dir>

Writes mc-live/data/holdings_fundamentals.json (read by the Open positions tab's Fundamentals column).
Flags (information only, no rule reads them): loss-making (EPS TTM <= 0 or no P/E), ROE under 10%, debt-to-equity over 1,
P/E above twice the industry P/E. 0 flags = Sound, 1 = Watch, 2+ = Weak. Own data: reads only mc-live/.
"""
import json, re, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
IST = timezone(timedelta(hours=5, minutes=30))
ROE_MIN, DE_MAX, PE_X = 10.0, 1.0, 2.0


def num(v):
    """'3,100Cr' / '-181.91%' / '--' -> float or None."""
    if v is None:
        return None
    m = re.search(r"-?\d[\d,]*\.?\d*", str(v))
    return float(m.group(0).replace(",", "")) if m else None


def judge(st):
    pe, ipe, roe, de, eps = num(st.get("peRatio")), num(st.get("industryPe")), num(st.get("roe")), num(st.get("debtToEquity")), num(st.get("epsTtm"))
    flags = []
    if (eps is not None and eps <= 0) or pe is None:
        flags.append("loss-making (EPS %s)" % (st.get("epsTtm") or "n/a"))
    if roe is not None and roe < ROE_MIN:
        flags.append("ROE %.1f%% (under %d%%)" % (roe, ROE_MIN))
    if de is not None and de > DE_MAX:
        flags.append("debt/equity %.1f (over %d)" % (de, DE_MAX))
    if pe is not None and ipe and pe > PE_X * ipe:
        flags.append("P/E %.0f vs industry %.0f" % (pe, ipe))
    verdict = "Sound" if not flags else ("Watch" if len(flags) == 1 else "Weak")
    return verdict, flags, {"mcap_cr": num(st.get("marketCap")), "pe": pe, "industry_pe": ipe, "pb": num(st.get("pbRatio")), "roe": roe,
                            "de": de, "eps": eps, "div_yield": num(st.get("dividendYieldInPercent"))}


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: import_fundamentals.py <dir of SYMBOL.json replies>")
    held = {h["symbol"] for h in json.loads((DATA / "holdings_snapshot.json").read_text())["holdings"] if h.get("in_mc_universe")}
    out = {}
    for f in sorted(Path(sys.argv[1]).glob("*.json")):
        sym = f.stem.upper()
        if sym not in held:
            print("skip %s: not an MC holding" % sym); continue
        raw = json.loads(f.read_text())
        content = (raw.get("result", raw) or {}).get("content") or {}
        st = next((v.get("fundamentals_stats") for v in content.values() if isinstance(v, dict) and v.get("fundamentals_stats")), None)
        if not st:
            print("skip %s: no fundamentals_stats in the reply" % sym); continue
        verdict, flags, fig = judge(st)
        out[sym] = dict(fig, verdict=verdict, flags=flags)
    doc = {"fetched_at": datetime.now(IST).isoformat(timespec="seconds"), "source": "MC MCP fetch_stocks_fundamental_data (stats_only)",
           "rules": "flags: loss-making, ROE<%d%%, D/E>%d, P/E>%dx industry; 0 Sound, 1 Watch, 2+ Weak" % (ROE_MIN, DE_MAX, PE_X), "stocks": out}
    (DATA / "holdings_fundamentals.json").write_text(json.dumps(doc, indent=1) + "\n")
    print("%d of %d MC holdings saved" % (len(out), len(held)))
    for s, v in out.items():
        print("  %-12s %-6s %s" % (s, v["verdict"], "; ".join(v["flags"]) or "no flags"))
    missing = held - set(out)
    if missing:
        print("missing:", ", ".join(sorted(missing)))


if __name__ == "__main__":
    main()
