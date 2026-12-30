"""Same inputs, same outputs: prove a speed change did not change what a script writes (user 2026-12-30: 'ensure data integrity, no issues for my strategy').

    python scripts/perf_equiv.py --broker nd|az --script signal_audit|provisional_screens|crosscheck_signals|swing_chart|compute_covered_call [--ref HEAD]
    python scripts/perf_equiv.py --broker nd --script signal_audit --ref 2f56dce --ignore requested no_data    (keys the change adds on purpose)
    python scripts/perf_equiv.py --broker nd --script my_script.py --files data/a.json data/cache/b.json [--args "--force"]

Runs the script as committed at --ref (default HEAD: your uncommitted edit against the last commit) and as it is in the working tree, each from the SAME starting files,
then compares every output file as JSON, ignoring only time stamps (keys ending _at, generated_at, fetched_at). Prints IDENTICAL or the first differing paths and exits 1.
Every file the script writes is restored afterwards, and the temporary copy of the old script is removed, so the repo is left as it was. Needs the network (the scripts
download prices): run it after the close, when no new bar can arrive between the two runs. Information only: it never commits or pushes.
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# script -> (arguments, output files relative to <broker>-live/), per broker where they differ
PROFILES = {
    "signal_audit": ([], ["data/signal_audit.json", "data/cache/supertrend_full.json"]),
    "provisional_screens": (["--force"], ["data/cache/market_screens_full.json", "data/cache/supertrend_full.json"]),
    "crosscheck_signals": ({"nd": [], "az": ["--mode", "flip", "--signals", "{root}/az_live_signals.json", "--out", "{root}/data/signal_crosscheck.json"]}, ["data/signal_crosscheck.json"]),
    "swing_chart": ([], ["data/swing_chart.json"]),
    "compute_covered_call": ({"nd": ["--supertrend", "{root}/data/cache/supertrend_full.json"], "az": []}, ["covered_call_signals.json", "data/st_distance.json", "data/ha_state.json", "data/ha_chart.json", "data/ha_chart_asof.json", "data/cc_tags.json", "data/option_trades_v2.json", "data/wheel_state.json"]),
}
IGNORE = set()
SKIP = lambda k: k in ("generated_at", "fetched_at", "at", "rolled_at") or k.endswith("_at") or k in IGNORE  # noqa: E731


def diff(a, b, path=""):
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if SKIP(k):
                continue
            if k not in a or k not in b:
                yield f"{path}/{k}: only in {'new' if k in b else 'old'}"
            else:
                yield from diff(a[k], b[k], f"{path}/{k}")
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            yield f"{path}: length {len(a)} vs {len(b)}"
        else:
            for i, (x, y) in enumerate(zip(a, b)):
                yield from diff(x, y, f"{path}[{i}]")
    elif a != b:
        yield f"{path}: {str(a)[:60]} vs {str(b)[:60]}"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--broker", required=True, choices=["nd", "az"])
    ap.add_argument("--script", required=True)
    ap.add_argument("--ref", default="HEAD")
    ap.add_argument("--files", nargs="*", help="output files (relative to <broker>-live/) for a script that is not in the built-in profiles")
    ap.add_argument("--ignore", nargs="*", default=[], help="keys that the change adds or renames on purpose (compared nowhere, at any depth)")
    ap.add_argument("--args", default="", help="extra arguments for a custom script, as one quoted string")
    a = ap.parse_args()
    IGNORE.update(a.ignore)
    base = ROOT / f"{a.broker}-live"
    name = a.script[:-3] if a.script.endswith(".py") else a.script
    if name in PROFILES and not a.files:
        args, files = PROFILES[name]
        args = args[a.broker] if isinstance(args, dict) else args
        args = [x.replace("{root}", str(base)) for x in args]
    elif a.files:
        args, files = a.args.split(), a.files
    else:
        sys.exit(f"unknown script {name}: use --files to name its output files")
    rel = f"{a.broker}-live/scripts/{name}.py"
    old_src = subprocess.run(["git", "show", f"{a.ref}:{rel}"], cwd=ROOT, capture_output=True, text=True)
    if old_src.returncode:
        sys.exit(f"cannot read {rel} at {a.ref}: {old_src.stderr.strip()[:120]}")
    tmp = Path(tempfile.mkdtemp(prefix="perf_equiv_"))
    paths = [base / f for f in files]
    if not a.files:                                           # a built-in profile lists every file the script may write; a broker that has no such file is simply skipped
        for p in [p for p in paths if not p.exists()]:
            print(f"(not present for {a.broker.upper()}: {p.relative_to(ROOT)}, skipped)")
        paths = [p for p in paths if p.exists()]
    for p in paths:
        if not p.exists():
            sys.exit(f"output file {p.relative_to(ROOT)} does not exist yet: run the refresh once first")
    orig = {p: p.read_bytes() for p in paths}
    old_copy = base / "scripts" / f"_equiv_old_{name}.py"
    old_copy.write_text(old_src.stdout)
    results = {}
    try:
        for label, script in (("old", old_copy), ("new", base / "scripts" / f"{name}.py")):
            for p, b in orig.items():
                p.write_bytes(b)                                  # every run starts from the same files
            t0 = time.time()
            r = subprocess.run([sys.executable, str(script)] + args, cwd=ROOT, capture_output=True, text=True)
            print(f"{label}: exit {r.returncode}, {time.time() - t0:.1f} s")
            if r.returncode:
                print(r.stderr[-300:])
            results[label] = {p: json.loads(p.read_text()) for p in paths}
    finally:
        for p, b in orig.items():
            p.write_bytes(b)
        old_copy.unlink(missing_ok=True)
        shutil.rmtree(tmp, ignore_errors=True)
    bad = []
    for p in paths:
        d = list(diff(results["old"][p], results["new"][p]))
        print(f"{p.relative_to(ROOT)}: {'identical' if not d else str(len(d)) + ' differences'}")
        bad += [f"  {p.name}{x}" for x in d[:8]]
    if bad:
        print("DIFFERENT\n" + "\n".join(bad))
        sys.exit(1)
    print(f"IDENTICAL: {a.broker.upper()} {name} at {a.ref} and in the working tree write the same files (time stamps ignored)")


if __name__ == "__main__":
    main()
