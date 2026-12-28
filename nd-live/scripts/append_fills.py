"""Append new equity fills (from the ND MCP tradebook) to the nd252 trade log.

The MCP tradebook only returns *today's* trades, so run the refresh each trading day (or the day's
fills are lost and you must fall back to a Global Transaction Report CSV + import_nd_transactions.py).

Input is a JSON list the nd-refresh skill builds from the tradebook output:
  [{"symbol": "TBZ", "date": "2026-11-09", "action": "BUY", "qty": 1, "price": 211.5,
    "order_id": "1234"}]            # "value" may be given instead of "price"; order_id is optional
Rules: equity only (no options), hedge-portfolio symbols are skipped, exact duplicates are skipped
(order_id + symbol + action + qty + value when present, else symbol + date + action + qty + value).

Usage: python nd-live/scripts/append_fills.py <fills.json> [--trade-log nd-live/data/nd252_trade_log.json]
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from compute_nd252_live_signals import ND_OPTION_HEDGE_PORTFOLIO  # noqa: E402

DEFAULT_LOG = Path(__file__).resolve().parent.parent / "data" / "nd252_trade_log.json"


def key(f):
    return (f.get("order_id") or f["date"], f["symbol"], f["action"], f["qty"], round(f["value"], 2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("fills_json")
    ap.add_argument("--trade-log", default=str(DEFAULT_LOG))
    args = ap.parse_args()

    new = json.loads(Path(args.fills_json).read_text())
    log_path = Path(args.trade_log)
    log = json.loads(log_path.read_text())
    fills = log.setdefault("fills", [])
    seen = {key(f) for f in fills}
    added, skipped = [], []
    import mom_tag   # noqa: E402  (user 2026-12-28: momentum-sleeve trades never enter the swing ledger)
    sleeve = mom_tag.load_sleeve(DEFAULT_LOG.parent)
    rules = json.loads((DEFAULT_LOG.parent / "rules.json").read_text())
    off = rules.get("entry_off_from")
    def open_qty(sym):
        return sum(x["qty"] if x["action"] == "BUY" else -x["qty"] for x in fills if x["symbol"] == sym)
    for n in new:
        act = n["action"].upper()
        if act not in ("BUY", "SELL") or not n["qty"]:
            raise SystemExit(f"bad fill: {n}")
        value = n["value"] if "value" in n else n["price"] * n["qty"]
        f = {"symbol": n["symbol"], "date": n["date"], "action": act, "qty": int(n["qty"]),
             "price": round(value / n["qty"], 4), "value": round(value, 2),
             "source": "nd_mcp_tradebook"}
        if n.get("order_id"):
            f["order_id"] = str(n["order_id"])
        if f["symbol"] in ND_OPTION_HEDGE_PORTFOLIO:
            skipped.append((f["symbol"], "hedge portfolio")); continue
        if key(f) in seen:
            skipped.append((f["symbol"], "duplicate")); continue
        if act == "BUY" and off and f["date"] >= off:
            skipped.append((f["symbol"], "sleeve buy: swing entries and add-ons are off, so no BUY after " + off + " belongs to the swing ledger")); continue
        if act == "SELL" and f["symbol"] in sleeve and f["qty"] != open_qty(f["symbol"]):
            skipped.append((f["symbol"], f"sleeve sell: {f['qty']} is not the whole swing position ({open_qty(f['symbol'])})")); continue
        seen.add(key(f)); fills.append(f); added.append(f)
    fills.sort(key=lambda f: f["date"])
    log_path.write_text(json.dumps(log, indent=2, ensure_ascii=False))
    print(f"added {len(added)} fills: {[(a['symbol'], a['action'], a['qty']) for a in added]}")
    print(f"skipped {len(skipped)}: {skipped}")


if __name__ == "__main__":
    main()
