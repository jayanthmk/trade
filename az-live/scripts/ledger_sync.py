"""Book today's closed option contracts into az-live/data/option_ledger.json (user 2027-01-02).

The broker's position list is today-only, so a contract closed on a day is in `cc_positions.json` `closed_today` only until the next pull. Before this script the
ledger was written only by compute_insights_facts.py (the full /az-refresh and the job), so a close seen by a /zor-only run could be lost. refresh_az.py --options-only
now runs this first; the booking itself is the same function the insights script uses (`sync_ledger`), once per (date, contract), so re-runs never double.
Usage: python az-live/scripts/ledger_sync.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compute_insights_facts as cif  # noqa: E402


def main():
    sig = cif.load(cif.ROOT / "az_live_signals.json", {}) or {}
    cc = cif.load(cif.ROOT / "covered_call_signals.json", {}) or {}
    stocks = cc.get("stocks", {})
    stocks = stocks if isinstance(stocks, dict) else {x["symbol"]: x for x in stocks}
    before = len((cif.load(cif.DATA / "option_ledger.json", {"entries": []}) or {"entries": []})["entries"])
    closed = cif.parse_closed_from_positions()
    led = cif.sync_ledger(closed, sig, stocks)
    print(f"option ledger: {len(closed)} closed today in the positions file, {len(led['entries']) - before} new, {len(led['entries'])} in all")


if __name__ == "__main__":
    main()
