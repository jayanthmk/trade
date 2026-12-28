"""Timestamped step line for refresh runs (user, 2026-12-28: 'live feed' while a refresh runs).

  python scripts/step_log.py <broker> <step#> "<step name>" start|ok|warn|fail|skip ["comment"]

Prints `[HH:MM:SS IST] AZ 8 Rebuild ✅ 38 s` and appends the line to tmp/refresh_steps_<broker>.log (git-ignored scratch).
A start line records the time; the matching ok/warn/fail/skip line prints the seconds since it. Information only.
"""
import sys, json, time
from datetime import datetime, timezone, timedelta
from pathlib import Path

IST = timezone(timedelta(hours=5, minutes=30))
ICON = {"start": "⏳", "ok": "✅", "warn": "⚠", "fail": "❌", "skip": "⏭"}


def main(a):
    if len(a) < 4 or a[3] not in ICON:
        print(__doc__); return 2
    broker, no, name, state = a[0].upper(), a[1], a[2], a[3]
    note = a[4] if len(a) > 4 else ""
    d = Path(__file__).resolve().parent.parent / "tmp"
    d.mkdir(exist_ok=True)
    st = d / f"refresh_steps_{broker.lower()}.json"
    marks = json.loads(st.read_text()) if st.exists() else {}
    now = time.time()
    if no == "1" and state == "start":
        marks = {}
    took = ""
    if state == "start":
        marks[no] = now
    elif no in marks:
        took = f" {now - marks[no]:.0f} s"
    st.write_text(json.dumps(marks))
    line = f"[{datetime.now(IST):%H:%M:%S} IST] {broker} {no} {name} {ICON[state]}{took}" + (f" - {note}" if note else "")
    print(line)
    with open(d / f"refresh_steps_{broker.lower()}.log", "a") as f:
        f.write(line + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
