"""Download the public NFO instrument list and keep what the stop rule needs for ND's option stocks (cc_config.json `universe`):
lot size and the listed strikes (calls and puts) per expiry -> data/nfo_options.json. The 'hedge within 2 listed strikes' test in stop_rules.py counts in this list.

Source: https://api.kite.trade/instruments/NFO (public, no login). Own copy per broker (ND and AZ share no code).
Usage: python nd-live/scripts/update_options_master.py
"""
import csv
import io
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
URL = "https://api.kite.trade/instruments/NFO"


def main():
    uni = set(json.loads((DATA / "cc_config.json").read_text())["universe"])
    req = urllib.request.Request(URL, headers={"X-Kite-Version": "3", "User-Agent": "Mozilla/5.0"})
    text = urllib.request.urlopen(req, timeout=90).read().decode("utf-8")
    out = {}
    for r in csv.DictReader(io.StringIO(text)):
        if r["instrument_type"] not in ("CE", "PE") or r["name"] not in uni:
            continue
        s = out.setdefault(r["name"], {"lot": {}, "strikes": {}})
        s["lot"][r["expiry"]] = int(r["lot_size"])
        s["strikes"].setdefault(r["expiry"], {"CE": [], "PE": []})[r["instrument_type"]].append(float(r["strike"]))
    for s in out.values():
        for e in s["strikes"].values():
            for k in e:
                e[k] = sorted(set(e[k]))
    missing = sorted(uni - set(out))
    (DATA / "nfo_options.json").write_text(json.dumps({"fetched_at": datetime.now(timezone.utc).isoformat(), "source": URL, "symbols": out}, separators=(",", ":")))
    print(f"option master: {len(out)} of {len(uni)} ND option stocks have listed options" + (f"; none listed for {missing}" if missing else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
