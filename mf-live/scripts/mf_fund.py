"""Add, remove, list or search the MF fund list (user 2026-12-30). Edits mf-live/data/rules.json only (the one source for the list), then runs the NAV refresh.

    python mf-live/scripts/mf_fund.py list
    python mf-live/scripts/mf_fund.py search "<name words>"            # Direct plan, Growth option schemes in the AMFI daily file; nothing is changed
    python mf-live/scripts/mf_fund.py add <scheme code> [--short NAME] [--category TEXT] [--no-refresh]
    python mf-live/scripts/mf_fund.py remove <scheme code> [--no-refresh]
Only Direct plan, Growth option schemes can be added (the user's rule); a code already on the list is refused. Places nothing, reads no broker.
"""
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from mf_calc import is_direct_growth, parse_amfi, search, short_name  # noqa: E402
from refresh_mf import AMFI, MFAPI, get  # noqa: E402

RULES = HERE.parent / "data" / "rules.json"


def load():
    return json.loads(RULES.read_text())


def save(cfg):
    RULES.write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n")


def amfi_rows():
    return parse_amfi(get(AMFI).decode("utf-8", "ignore"))


def category(code):
    try:
        c = json.loads(get(MFAPI.format(code) + "/latest", tries=2))["meta"].get("scheme_category", "")
        return c.split(" - ")[-1].replace(" Fund", "").strip() or "Unclassified"
    except Exception:
        return "Unclassified"


def show(rows, have=()):
    print(f"{'Code':>7}  {'ISIN':12}  {'Scheme':62} {'NAV':>10}  {'NAV date':11} On list")
    for r in rows:
        print(f"{r['code']:>7}  {r['isin']:12}  {r['name'].split(' | ')[0][:62]:62} {r['nav']:10.4f}  {r['date']:11} {'yes' if r['code'] in have else ''}")


def main(a):
    if not a or a[0] not in ("list", "search", "add", "remove"):
        print(__doc__); return 2
    cmd, cfg = a[0], load()
    have = {f["code"] for f in cfg["funds"]}
    if cmd == "list":
        for f in cfg["funds"]:
            print(f"{f['code']:>7}  {f['short']:20} {f['name']}  ({f['category']})")
        return 0
    if cmd == "search":
        if len(a) < 2:
            print(__doc__); return 2
        rows = search(amfi_rows(), " ".join(a[1:]))
        show(rows, have) if rows else print("No Direct plan, Growth option scheme matches. Try fewer or different words.")
        return 0
    if len(a) < 2 or not a[1].isdigit():
        print(__doc__); return 2
    code, opt = int(a[1]), a[2:]
    if cmd == "remove":
        if code not in have:
            print(f"{code} is not on the list."); return 1
        gone = [f for f in cfg["funds"] if f["code"] == code][0]
        cfg["funds"] = [f for f in cfg["funds"] if f["code"] != code]
        save(cfg); print(f"Removed {gone['short']} ({code}). {len(cfg['funds'])} funds left.")
    else:
        if code in have:
            print(f"{code} is already on the list."); return 1
        row = next((r for r in amfi_rows() if r["code"] == code), None)
        if row is None:
            print(f"{code} is not in the AMFI daily file."); return 1
        if not is_direct_growth(row["name"]):
            print(f"REFUSED: {row['name']} is not a Direct plan, Growth option scheme."); return 1
        arg = lambda k: opt[opt.index(k) + 1] if k in opt and opt.index(k) + 1 < len(opt) else None
        f = {"code": code, "short": arg("--short") or short_name(row["name"]), "name": row["name"].split(" | ")[0], "isin": row["isin"], "category": arg("--category") or category(code)}
        cfg["funds"].append(f); save(cfg); print(f"Added {f['short']} ({code}, {f['isin']}, {f['category']}). {len(cfg['funds'])} funds.")
    if "--no-refresh" not in opt:
        return subprocess.call([sys.executable, str(HERE / "refresh_mf.py")])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
