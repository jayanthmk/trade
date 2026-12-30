"""Record that the weekend mutual fund orders are done (user 2026-12-30), so the Friday-to-Monday reminder stops.

    python mf-live/scripts/mf_orders.py placed            # the user placed this weekend's orders
    python mf-live/scripts/mf_orders.py none              # the scan found nothing below the EMA: nothing to buy
    python mf-live/scripts/mf_orders.py status            # print this weekend's record
One record per weekend, keyed by its Friday (Saturday, Sunday and Monday belong to the Friday before): mf-live/data/mf_orders.json.
Only a status and a time are stored (no fund, quantity or amount). The reminder reads this file from the repo's main branch. Places nothing.
"""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mf_calc import cycle_for, in_window  # noqa: E402

F = Path(__file__).resolve().parent.parent / "data" / "mf_orders.json"
IST = timezone(timedelta(hours=5, minutes=30))
STATUS = {"placed": "placed", "none": "nothing to buy"}


def main(a):
    if not a or a[0] not in ("placed", "none", "status"):
        print(__doc__); return 2
    now = datetime.now(IST)
    cyc = cycle_for(now.date())
    doc = json.loads(F.read_text()) if F.exists() else {"cycles": {}}
    if a[0] == "status":
        print(cyc, "->", doc["cycles"].get(cyc, "not recorded" + (": the reminder will fire" if in_window(now.date()) else " (outside the Friday to Monday window: no reminder)")))
        return 0
    doc["cycles"][cyc] = {"status": STATUS[a[0]], "recorded_at": now.isoformat(timespec="seconds")}
    doc["cycles"] = dict(sorted(doc["cycles"].items())[-52:])
    F.write_text(json.dumps(doc, indent=1) + "\n")
    print(f"Weekend of {cyc}: {STATUS[a[0]]} (recorded {now:%a %d %b %H:%M} IST).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
