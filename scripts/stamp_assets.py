"""Cache-busting stamps for the page's script files.

index.html loads js/NN-name.js in file-number order as classic scripts (one shared global scope, same as the old single inline script).
GitHub Pages lets browsers cache a file for 10 minutes, so each tag carries `?v=<first 8 hex of the file's sha1>`; a changed file gets a new URL.
Run after editing anything in js/:   python scripts/stamp_assets.py        (CI runs `--check`)
"""
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TAG = re.compile(r'<script src="(js/[^"?]+)(?:\?v=[0-9a-f]*)?"></script>')


def stamp(text: str) -> str:
    def one(m):
        f = ROOT / m.group(1)
        return f'<script src="{m.group(1)}?v={hashlib.sha1(f.read_bytes()).hexdigest()[:8]}"></script>'
    return TAG.sub(one, text)


def main():
    page = ROOT / "index.html"
    old = page.read_text()
    new = stamp(old)
    listed = {m.group(1) for m in TAG.finditer(old)}
    on_disk = {f"js/{p.name}" for p in (ROOT / "js").glob("*.js")}
    if listed != on_disk:
        print(f"index.html loads {sorted(listed - on_disk)} that do not exist / does not load {sorted(on_disk - listed)}")
        return 1
    order = [m.group(1) for m in TAG.finditer(old)]
    if order != sorted(order):
        print("script tags are not in file-number order:", order)
        return 1
    if "--check" in sys.argv:
        if new != old:
            print("STALE script stamps: run python scripts/stamp_assets.py and commit index.html")
            return 1
        print(f"script stamps current ({len(order)} files)")
        return 0
    page.write_text(new)
    print(f"stamped {len(order)} script tags" + ("" if new != old else " (no change)"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
