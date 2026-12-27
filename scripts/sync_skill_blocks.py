"""Check that no skill embeds its own copy of the output rules (they live once, in CLAUDE.md > "Output rules").

  python scripts/sync_skill_blocks.py --check   # exit 1 if a skill still embeds the old block, or lost its pointer

A skill that prints formatted output carries the pointer wrapped in <!-- shared:output-rules --> ... <!-- /shared:output-rules -->.
`az-option-order` is ON HOLD and keeps its own frozen copy (the user asked that file be left untouched).
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SK = ROOT / ".claude" / "skills"
FROZEN = {"az-option-order"}
OLD = "<!-- shared:output-format:begin -->"
PTR = "<!-- shared:output-rules -->"
HAD_BLOCK = {"az-gtt-clean", "refresh-ic", "nd-order", "az-gtt-order", "refresh-nd", "refresh-az", "nd-superorder", "az-order"}


def main():
    bad = []
    for p in sorted(SK.glob("*/SKILL.md")):
        name, t = p.parent.name, p.read_text()
        if name in FROZEN:
            continue
        if OLD in t:
            bad.append(f"{name}: still embeds the old output block")
        elif name in HAD_BLOCK and PTR not in t:
            bad.append(f"{name}: output-rules pointer missing")
    return bad


if __name__ == "__main__":
    out = main()
    for o in out:
        print("DRIFT " + o)
    sys.exit(1 if out else 0)
