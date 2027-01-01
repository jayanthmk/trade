"""Momentum MOM tag (user, 2026-12-28): a stock held both as a swing position and in the momentum MOM portfolio is split by quantity.

The MOM portfolio's own shares are listed in this workspace's data/mom_portfolio.json:
    {"holdings": ["SYM", ...], "sleeve": {"SYM": {"qty": 12, "avg_cost": 105.5}, ...}}
The swing view of the broker holdings is the holdings minus the MOM quantity, so the Supertrend exit, the exit ticket and the
holdings checks only ever see (and sell) the swing shares, and the monthly rank rules only act on the MOM shares.
No MOM portfolio file, or an empty one, changes nothing. Each workspace keeps its own copy of this file (no shared code between workspaces).
"""
import json
from pathlib import Path


def load_sleeve(data_dir):
    f = Path(data_dir) / "mom_portfolio.json"
    if not f.exists():
        return {}
    try:
        d = json.loads(f.read_text())
    except ValueError:
        return {}
    out = {}
    for s, v in (d.get("sleeve") or {}).items():
        q = int((v or {}).get("qty") or 0)
        if q > 0:
            out[s] = {"qty": q, "avg_cost": (v or {}).get("avg_cost")}
    return out


def swing_view(holdings, sleeve):
    """Holdings with the MOM quantity taken out. Avg cost of the swing remainder is backed out of the blended cost when the MOM portfolio cost is known."""
    if not sleeve:
        return holdings
    out = []
    for h in holdings:
        t = sleeve.get(h["symbol"])
        if not t:
            out.append(h); continue
        q = int(h["qty"]) - t["qty"]
        if q <= 0:
            continue
        n = dict(h); n["qty"] = q; n["sleeve_qty"] = t["qty"]
        sc = t.get("avg_cost")
        if sc is not None and h.get("avg_cost") is not None:
            n["avg_cost"] = round((h["avg_cost"] * h["qty"] - sc * t["qty"]) / q, 4)
        if h.get("invested") is not None and n.get("avg_cost") is not None:
            n["invested"] = round(n["avg_cost"] * q, 2)
        out.append(n)
    return out
