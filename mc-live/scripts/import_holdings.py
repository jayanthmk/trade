#!/usr/bin/env python3
"""MC workspace: save the MC equity holdings to mc-live/data/holdings_snapshot.json (user, 2026-12-27).

The MC MCP works only inside a Claude session, so the assistant calls its `get_equity_portfolio_holdings` tool
(extra_cols quantity, average_price, t1_quantity), saves the raw JSON reply to a scratch file and runs:

    python mc-live/scripts/import_holdings.py <raw_json_file>

Every MC holding is kept; `in_mc_universe` marks the ones that are MC stocks (mc_universe.json). Quantity is the
settled + T+1 quantity. Information only: no rule, signal or order reads this file yet. Own data: reads only mc-live/.
"""
import json, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
IST = timezone(timedelta(hours=5, minutes=30))


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: import_holdings.py <raw_json_file>")
    raw = json.loads(Path(sys.argv[1]).read_text())
    res = raw.get("result", raw)
    rows = res.get("holdings")
    if rows is None:
        sys.exit("no 'holdings' list in the file: is it the get_equity_portfolio_holdings reply?")
    uni = {s["symbol"] for s in json.loads((DATA / "mc_universe.json").read_text())["stocks"]}
    out = []
    for h in rows:
        qty = float(h.get("quantity") or 0) + float(h.get("t1_quantity") or 0)
        if qty <= 0:
            continue
        avg = float(h["average_price"])
        sym = h["trading_symbol"]
        out.append({"symbol": sym, "name": h.get("title"), "isin": h.get("symbol_isin"), "qty": int(qty) if qty == int(qty) else qty,
                    "avg_cost": round(avg, 2), "invested": round(qty * avg, 2), "in_mc_universe": sym in uni})
    doc = {"fetched_at": datetime.now(IST).isoformat(timespec="seconds"), "source": "MC MCP get_equity_portfolio_holdings",
           "mc_timestamp": raw.get("result_timestamp"), "holdings": out,
           "mc_holdings": sum(1 for h in out if h["in_mc_universe"])}
    (DATA / "holdings_snapshot.json").write_text(json.dumps(doc, indent=1) + "\n")
    print(f"{len(out)} holdings saved, {doc['mc_holdings']} in the MC universe")
    for h in out:
        print(f"  {h['symbol']:<12} qty {h['qty']:>6}  avg {h['avg_cost']:>9}  {'MC' if h['in_mc_universe'] else 'not MC'}")


if __name__ == "__main__":
    main()
