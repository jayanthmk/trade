"""One command for the market-driven data of every tab (user 2026-12-31): rank the three MOM portfolios, price their open positions and buy
candidates, book the day's value-log point, and refresh every other broker-free feed: Nifty 500, NF, IV history and IVP, the Nifty and gold / silver strips, the F&O ban lists, the IC EMA view and the MF NAVs. The daily OHLC workflow runs it after every
price run; `/mom-rank` and a person can run it by hand the same way.

  python scripts/ci_momentum_refresh.py [--checkpoints DIR] [--no-network-steps]

Write only on success: each step runs alone (a failure never stops the others); a ranking whose as_of went backwards or whose table shrank by
more than 20% is put back to the committed copy and counted as failed. Exit 1 when any step failed (GitHub then emails the failure), after
writing market-data/data_refresh.json (finished_at, per-step ok / seconds / note) which the pages use for their stale stamp.
Not done here (needs a broker login or a judgement call): holdings, fills and orders, booking fills into the MOM portfolios, the MC red-flag search,
the monthly MC market-cap build."""
import argparse
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable
IST = timezone(timedelta(hours=5, minutes=30))
STATUS = ROOT / "market-data" / "data_refresh.json"
RANK_FILES = {"az": "az-live/data/mom_rank.json", "nd": "nd-live/data/mom_rank.json", "mc": "mc-live/data/mom_rank_roc.json"}


def committed(path):
    r = subprocess.run(["git", "show", f"HEAD:{path}"], cwd=ROOT, capture_output=True, text=True)
    try:
        return json.loads(r.stdout) if r.returncode == 0 else None
    except ValueError:
        return None


def guard_rank(path):
    """(ok, note): the new ranking must not be older than, or much smaller than, the committed one; otherwise it is put back"""
    new = json.loads((ROOT / path).read_text()); old = committed(path)
    if not old:
        return True, ""
    if (new.get("as_of") or "") < (old.get("as_of") or ""):
        why = f"as_of went back {old.get('as_of')} -> {new.get('as_of')}"
    elif len(new.get("table", [])) < 0.8 * len(old.get("table", [])):
        why = f"table shrank {len(old.get('table', []))} -> {len(new.get('table', []))}"
    else:
        return True, ""
    subprocess.run(["git", "checkout", "HEAD", "--", path], cwd=ROOT)
    return False, why + ": kept the committed ranking"


def run(name, cmd, timeout=900, env=None, after=None):
    t = time.time()
    try:
        p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout, env={**os.environ, **(env or {})})
        ok, note = p.returncode == 0, ((p.stdout + p.stderr).strip().splitlines() or [""])[-1][:160]
        if not ok:
            note = " | ".join(l for l in (p.stdout + p.stderr).strip().splitlines()[-3:])[:300]
    except Exception as e:
        ok, note = False, f"{type(e).__name__}: {str(e)[:120]}"
    if ok and after:
        ok, extra = after()
        note = extra or note
    s = {"name": name, "ok": ok, "secs": round(time.time() - t, 1), "note": note}
    print(f"{'OK  ' if ok else 'FAIL'} {name} ({s['secs']}s) {note}", flush=True)
    return s


def skipped(name, why):
    print(f"SKIP {name}: {why}", flush=True)
    return {"name": name, "ok": True, "secs": 0.0, "note": "skipped: " + why}


def mc_universe_due():
    """True when the MC market-cap file is from an earlier month than today (IST): the monthly build (user 2026-12-31: once a month)."""
    try:
        gen = json.loads((ROOT / "mc-live/data/mc_universe.json").read_text()).get("generated_at", "")[:7]
    except Exception:
        return True
    return gen != datetime.now(IST).strftime("%Y-%m")


def holidays_due():
    """True in December and January while the calendar year that is about to start (or just started) is not yet NSE's own list in the file."""
    now = datetime.now(IST)
    if now.month not in (12, 1):
        return False
    want = str(now.year + 1 if now.month == 12 else now.year)
    try:
        return want not in json.loads((ROOT / "market-data/nse_holidays.json").read_text()).get("calendar_years_from_nse", [])
    except Exception:
        return True


def stamp_guardrails(path):
    """The job runs the guardrails on the last committed broker inputs: say so inside the file, so a page or a skill never reads it as a fresh refresh."""
    def f():
        p = ROOT / path
        d = json.loads(p.read_text())
        d["run_by"] = "momentum_refresh job"
        d["inputs_note"] = "run on the last committed holdings, orders and option files; a refresh skill re-runs it on fresh broker inputs"
        p.write_text(json.dumps(d, indent=1, ensure_ascii=False))
        return True, f"{d.get('status')} (BLOCK {d['counts']['block']}, WARN {d['counts']['warn']})"
    return f


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--checkpoints")
    a = ap.parse_args()
    ck = ["--checkpoints", a.checkpoints] if a.checkpoints else []
    steps = [run("F&O list (monthly)", [PY, "az-live/scripts/update_fno_universe.py"], 300)]
    steps[0]["ok"] = True      # best effort by design: the existing list stays in use when the download fails
    for b in ("az", "nd"):
        steps.append(run(f"Rank {b.upper()}", [PY, "scripts/mom_rank.py", "--broker", b, *ck], after=lambda p=RANK_FILES[b]: guard_rank(p)))
    steps.append(run("Rank MC", [PY, "scripts/mom_rank.py", "--broker", "mc", "--rule", "roc", *ck], after=lambda p=RANK_FILES["mc"]: guard_rank(p)))
    steps.append(run("AZ swing signals and bar check (broker-free)", [PY, "az-live/scripts/refresh_az.py", "--signals-only"], 900, env={"BAR_CHECK_CHECKPOINTS": a.checkpoints} if a.checkpoints else None))   # user 2027-01-01: exits from the last committed holdings, bars checked against NSE's official closes
    steps.append(run("ND swing signals and bar check (broker-free)", [PY, "nd-live/scripts/refresh_nd.py", "--signals-only"], 900, env={"BAR_CHECK_CHECKPOINTS": a.checkpoints} if a.checkpoints else None))
    steps.append(run("Live prices (broker-free: Yahoo)", [PY, "scripts/mom_live_prices.py"], 300))
    for b in ("az", "nd", "mc"):
        steps.append(run(f"Value log {b.upper()}", [PY, "scripts/mom_sleeve_sync.py", "--broker", b, "--nav"], 300, env={"MOM_NO_BENCH": "1"}))
    steps.append(run("AZ strategy health and value log", [PY, "az-live/scripts/health.py"], 300))   # user 2027-01-02: after the MOM value log above, so the MOM figure is today's
    steps.append(run("Guardrails AZ (last committed inputs)", [PY, "az-live/scripts/guardrails.py"], 300, after=stamp_guardrails("az-live/data/guardrails.json")))
    steps.append(run("Guardrails ND (last committed inputs)", [PY, "nd-live/scripts/guardrails.py"], 300, after=stamp_guardrails("nd-live/data/guardrails.json")))
    steps.append(run("MC market caps (monthly)", [PY, "mc-live/scripts/build_mc_universe.py"], 900) if mc_universe_due() else skipped("MC market caps (monthly)", "built this month"))
    if holidays_due():
        h = run("NSE holiday calendar (annual)", [PY, "scripts/fetch_nse_holidays.py"], 300)
        h["ok"] = True      # best effort like the F&O list: a failed download keeps the file and is retried on the next run, it never turns the run red
        steps.append(h)
    else:
        steps.append(skipped("NSE holiday calendar (annual)", "next year's list is already on file, or not December / January"))
    for name, cmd in (("Nifty 500", [PY, "scripts/n500_regime.py"]), ("NF market data", [PY, "scripts/nf_market_refresh.py"]),
                      ("IV history and IVP (AZ, ND, IC)", [PY, "scripts/ivp_update.py"]), ("Nifty direction (ND, AZ)", [PY, "scripts/nifty_trend.py"]),
                      ("Gold and silver (ND, AZ)", [PY, "scripts/metals_trend.py"]), ("F&O ban list AZ", [PY, "az-live/scripts/fetch_fno_ban.py"]),
                      ("F&O ban list ND", [PY, "nd-live/scripts/fetch_fno_ban.py"]),
                      ("IC 50-day EMA", [PY, "ic-live/scripts/refresh_ic_ema.py"]), ("IC data and option signals", [PY, "ic-live/scripts/refresh_ic.py"]), ("MF NAVs", [PY, "mf-live/scripts/refresh_mf.py"])):
        steps.append(run(name, cmd, 600))
    doc = {"finished_at": datetime.now(IST).isoformat(timespec="seconds"), "ok": all(s["ok"] for s in steps), "steps": steps}
    STATUS.write_text(json.dumps(doc, indent=1) + "\n")
    bad = [s["name"] for s in steps if not s["ok"]]
    print(f"\n{len(steps) - len(bad)} of {len(steps)} steps ok" + (f"; FAILED: {', '.join(bad)}" if bad else ""))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
