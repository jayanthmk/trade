"""Parity harness: proves a refactor changed no engine output.

  python tests/parity/parity.py freeze   # run every case on the CURRENT code, store fixtures + expected outputs
  python tests/parity/parity.py check    # run every case on the CURRENT code against the stored expectations

Every case runs offline (sockets disabled) with a frozen clock on a copy of the repo whose data
(`<broker>-live/` except scripts, and `market-data/`) is replaced by the frozen fixtures, so the
live repo is never touched. Volatile keys (timestamps) are dropped before comparing.
"""
import difflib, io, json, os, re, shutil, subprocess, sys, tarfile, tempfile, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
FIXTURES = HERE / "fixtures.tar.gz"
EXPECTED = HERE / "expected.tar.gz"
NOW = "2026-12-27T21:00:00+05:30"
RAW = "https://raw.githubusercontent.com/jayanthmk/trade/main/backtester/{}"
CACHE_FILES = ["market_screens_full.json", "supertrend_full.json"]
VOLATILE = re.compile(r"(^|_)(generated|fetched|written|computed|built|saved|run|pulled|checked)_?(at|time)$|^(timestamp|now)$")
sys.path.insert(0, str(HERE))
from cases import CASES  # noqa: E402


def is_fixture(rel: str) -> bool:
    p = rel.split("/")
    if p[0] in ("nd-live", "az-live", "ic-live"):
        return len(p) > 1 and p[1] not in ("scripts", "__pycache__") and "__pycache__" not in p
    return p[0] == "market-data" and not (len(p) > 1 and p[1] == "bhavcopy_cache")


def tree_files(root: Path):
    for dp, dn, fn in os.walk(root):
        dn[:] = [d for d in dn if d not in (".git", "__pycache__", ".playwright-mcp")]
        for f in fn:
            yield (Path(dp) / f).relative_to(root).as_posix()


def freeze_bars():
    """Download the daily bars the engines ask for once and keep them, so every later run replays identical data."""
    import gzip
    import yfinance as yf
    syms = set()
    for b in ("nd", "az", "ic"):
        try:
            syms |= set(json.loads((ROOT / f"{b}-live/data/ha_state.json").read_text())["rows"])
        except (OSError, KeyError, ValueError):
            pass
    syms = sorted(syms)
    bars = {}
    for i in range(0, len(syms), 40):
        part = [s + ".NS" for s in syms[i:i + 40]]
        df = yf.download(part, period="1y", interval="1d", auto_adjust=False, progress=False, group_by="ticker", threads=True)
        for s in part:
            try:
                x = df[s].dropna(subset=["Close"])
            except KeyError:
                continue
            if len(x):
                bars[s] = {"index": [str(d.date()) for d in x.index], **{k: [round(float(v), 4) for v in x[k].fillna(0)] for k in ("Open", "High", "Low", "Close", "Adj Close", "Volume")}}
    with gzip.open(HERE / "yf_bars.json.gz", "wt") as f:
        json.dump(bars, f, separators=(",", ":"))
    print(f"froze bars for {len(bars)} of {len(syms)} symbols")


def build_fixtures():
    for b in ("nd", "az"):                       # gitignored backtester screens the engines read
        c = ROOT / f"{b}-live/data/cache"
        c.mkdir(parents=True, exist_ok=True)
        for n in CACHE_FILES:
            if not (c / n).exists():
                urllib.request.urlretrieve(RAW.format(n), c / n)
    with tarfile.open(FIXTURES, "w:gz") as t:
        for rel in sorted(tree_files(ROOT)):
            if is_fixture(rel) and not rel.endswith((".pyc", ".html")) and "/cache/exit_ticket" not in rel:
                t.add(ROOT / rel, arcname=rel)


def make_sandbox() -> Path:
    sb = Path(tempfile.mkdtemp(prefix="parity_"))
    for rel in tree_files(ROOT):
        if is_fixture(rel) or rel.startswith("tests/parity/fixtures") or rel.startswith("tests/parity/expected"):
            continue
        dst = sb / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, dst)
    with tarfile.open(FIXTURES) as t:
        t.extractall(sb, filter="data")
    return sb


def norm_json(o):
    if isinstance(o, dict):
        return {k: norm_json(v) for k, v in o.items() if not VOLATILE.search(k)}
    if isinstance(o, list):
        return [norm_json(v) for v in o]
    return o


def norm_text(s: str, sb: Path) -> str:
    s = s.replace(str(sb), "<ROOT>")
    return re.sub(r"parity_[A-Za-z0-9_]{6,}", "parity_X", s)


def run_cases(only=None) -> dict:
    sb = make_sandbox()
    out = {}
    try:
        for cid, script, args, files in CASES:
            if only and not cid.startswith(only):
                continue
            env = dict(os.environ, PARITY_NOW=NOW, PYTHONHASHSEED="0", TZ="Asia/Kolkata",
                       HTTPS_PROXY="http://127.0.0.1:9", HTTP_PROXY="http://127.0.0.1:9", NO_PROXY="")
            r = subprocess.run([sys.executable, str(sb / "tests/parity/_run.py"), script, *args], cwd=sb, env=env,
                               capture_output=True, text=True, timeout=600)
            out[f"{cid}/stdout.txt"] = f"rc={r.returncode}\n" + norm_text(r.stdout, sb)
            for f in files:
                p = sb / f
                if p.exists():
                    txt = p.read_text()
                    try:
                        txt = json.dumps(norm_json(json.loads(txt)), indent=1, sort_keys=True)
                    except ValueError:
                        pass
                    out[f"{cid}/{f}"] = norm_text(txt, sb)
                else:
                    out[f"{cid}/{f}"] = "<missing>"
    finally:
        shutil.rmtree(sb, ignore_errors=True)
    return out


def save(out: dict):
    with tarfile.open(EXPECTED, "w:gz") as t:
        for k, v in sorted(out.items()):
            b = v.encode()
            ti = tarfile.TarInfo(k)
            ti.size = len(b)
            ti.mtime = 0
            t.addfile(ti, io.BytesIO(b))


def load() -> dict:
    with tarfile.open(EXPECTED) as t:
        return {m.name: t.extractfile(m).read().decode() for m in t.getmembers() if m.isfile()}


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "check"
    only = sys.argv[2] if len(sys.argv) > 2 else None
    if cmd == "freeze":
        build_fixtures()
        if not (HERE / "yf_bars.json.gz").exists() or "--refetch" in sys.argv:
            freeze_bars()
        a = run_cases(only)
        b = run_cases(only)                      # the baseline must be deterministic or it proves nothing
        bad = [k for k in a if a[k] != b.get(k)]
        if bad:
            for k in bad:
                print("NONDETERMINISTIC", k)
                for l in list(difflib.unified_diff(a[k].splitlines(), b[k].splitlines(), lineterm="", n=0))[:8]:
                    print("   ", l[:160])
            sys.exit(2)
        save(a)
        print(f"frozen {len(a)} outputs from {len(CASES)} cases; fixtures {FIXTURES.stat().st_size // 1024} KB, expected {EXPECTED.stat().st_size // 1024} KB")
    else:
        exp, got = load(), run_cases(only)
        fails = 0
        for k in sorted(exp):
            if only and not k.startswith(only):
                continue
            if got.get(k) != exp[k]:
                fails += 1
                print("DIFF", k)
                for l in list(difflib.unified_diff(exp[k].splitlines(), (got.get(k) or "").splitlines(), "expected", "got", lineterm="", n=0))[:10]:
                    print("   ", l[:170])
        print(f"parity: {len(exp) - fails} of {len(exp)} outputs identical" + ("" if not fails else f", {fails} DIFFER"))
        sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
