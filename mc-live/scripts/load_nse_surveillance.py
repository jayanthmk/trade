#!/usr/bin/env python3
"""Official NSE surveillance lists -> mc-live/data/surveillance.json (user 2026-12-31: ASM / GSM stages from NSE only, no third-party pages).
Sources: https://www.nseindia.com/api/reportASM (long-term and short-term ASM, stage in `survCode`) and /api/reportGSM (GSM, `gsmStage`).
NSE answers 403 on its home page but serves these two API calls once the session holds the home-page cookies; both hosts (www.nseindia.com, www.nseindia.in) must be on
the environment's network list. scripts/mom_rank.py reads the file: GSM and ASM stage II and above are excluded from the MC ranking, stage I stays in.
Usage: python mc-live/scripts/load_nse_surveillance.py [--asm asm.json --gsm gsm.json]   (the optional files are the raw API answers, for a manual download)"""
import argparse, json, re, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
import requests

OUT = Path(__file__).resolve().parents[1] / "data" / "surveillance.json"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4}


def fetch(path):
    s = requests.Session(); s.headers.update({"User-Agent": UA, "Accept": "application/json", "Referer": "https://www.nseindia.com/"})
    try:
        s.get("https://www.nseindia.com/", timeout=30)
    except Exception:
        pass
    r = s.get("https://www.nseindia.com" + path, timeout=40); r.raise_for_status()
    return r.json()


def stage_of(code):
    m = re.search(r"-\s*(IV|III|II|I)\b", code or "")
    return ROMAN[m.group(1)] if m else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--asm"); ap.add_argument("--gsm"); a = ap.parse_args()
    asm = json.load(open(a.asm)) if a.asm else fetch("/api/reportASM")
    gsm = json.load(open(a.gsm)) if a.gsm else fetch("/api/reportGSM")
    out_asm, dates, unk = {}, set(), []
    for term, key in (("LT", "longterm"), ("ST", "shortterm")):
        for x in (asm.get(key) or {}).get("data", []):
            st = stage_of(x.get("survCode"))
            if st is None:
                unk.append(x.get("symbol")); st = 99          # an unreadable stage is treated as above stage I: never let an unknown through as stage I
            dates.add(x.get("asmTime")); cur = out_asm.get(x["symbol"])
            if cur is None or st > cur["stage"]:
                out_asm[x["symbol"]] = {"term": term, "stage": st, "code": x.get("survCode")}
    out_gsm = {x["symbol"]: x.get("gsmStage") for x in gsm}
    as_of = max((datetime.strptime(d, "%d-%b-%Y") for d in dates if d), default=None)
    ist = timezone(timedelta(hours=5, minutes=30))
    doc = {"as_of": as_of.strftime("%Y-%m-%d") if as_of else None, "fetched_at": datetime.now(ist).isoformat(timespec="seconds"),
           "source": "NSE reportASM and reportGSM (official)", "asm": out_asm, "gsm": out_gsm}
    OUT.write_text(json.dumps(doc, separators=(",", ":")))
    from collections import Counter
    print(f"NSE surveillance as of {doc['as_of']}: ASM {len(out_asm)} ({dict(Counter(v['term'] + str(v['stage']) for v in out_asm.values()))}), GSM {len(out_gsm)}" + (f"; unreadable stage {unk}" if unk else ""))


if __name__ == "__main__":
    sys.exit(main())
