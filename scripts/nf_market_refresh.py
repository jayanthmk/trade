"""NF market data in one run (user 2026-12-31): every workspace refresh calls this so the NF page is never older than the last refresh.
Runs the NF candle refresh, the Nifty direction strip and the Gold and silver strip, then stamps nf-live/data/market_refresh.json
(refreshed_at, and the data date of each part). Failures never block the caller: each part reports one line and the stamp records what worked.
  python scripts/nf_market_refresh.py
Stage with the refresh: nf-live/data/nf_chart.json, nifty_trend.json, metals_trend.json, market_refresh.json."""
import json, subprocess, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IST = timezone(timedelta(hours=5, minutes=30))
STEPS = [("candles", [sys.executable, str(ROOT / "nf-live" / "scripts" / "refresh_nf.py")]),
         ("nifty", [sys.executable, str(ROOT / "scripts" / "nifty_trend.py"), "--broker", "nf"]),
         ("metals", [sys.executable, str(ROOT / "scripts" / "metals_trend.py"), "--broker", "nf"])]

def asof(name):
    try:
        j = json.loads((ROOT / "nf-live" / "data" / name).read_text())
        return j.get("as_of") or (j.get("nifty") or {}).get("as_of") or (j.get("gold") or {}).get("as_of")
    except Exception:
        return None

def main():
    ok = {}
    for name, cmd in STEPS:
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            ok[name] = r.returncode == 0
            print(("ok   " if ok[name] else "FAIL ") + name + (": " + (r.stdout.strip().splitlines() or [""])[-1][:140] if ok[name] else ": " + (r.stderr.strip().splitlines() or ["error"])[-1][:140]))
        except Exception as e:
            ok[name] = False; print("FAIL %s: %s" % (name, e))
    out = {"refreshed_at": datetime.now(IST).isoformat(timespec="seconds"), "ok": ok,
           "as_of": {"candles": asof("nf_chart.json"), "nifty": asof("nifty_trend.json"), "metals": asof("metals_trend.json")}}
    (ROOT / "nf-live" / "data" / "market_refresh.json").write_text(json.dumps(out, indent=1) + "\n")
    print("NF market data refreshed at", out["refreshed_at"][11:16], "IST;", "all parts ok" if all(ok.values()) else "PARTS FAILED: " + ", ".join(k for k, v in ok.items() if not v))
    return 0

if __name__ == "__main__":
    sys.exit(main())
