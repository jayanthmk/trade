#!/usr/bin/env python3
"""MC workspace: weekly / monthly support and resistance level finder (user, 2026-12-27).

A level is a BAND of repeated touches, found from swing pivots on weekly or monthly candles:
  * a pivot top = a bar whose BODY top is >= the body tops of `pivot_bars` bars on each side; a pivot bottom likewise
    (bodies, so a one-bar wick spike is never a swing level);
  * pivot prices (highs and lows together, so a broken resistance can become support) are grouped when
    neighbours lie within `link_pct` of each other, and a band never grows wider than `max_band_pct`;
  * every bar whose wick or body edge lies in the band (+- link_pct) is one touch; a band needs `min_touches` bars
    (monthly 2, weekly 3), so a lone spike wick is never a level;
  * the band is [lowest, highest] touching price; `level` is the median pivot price. A drawn line within `match_pct` of
    the band counts as a hit (the user, 2026-12-27: 'as long as it is within the right tolerant range').
Candles: the backtester's daily the price feed bars (parquet), resampled to weekly (Mon-Fri) or monthly.
Own data only (reads mc-live/data and the backtester checkpoints cache); information only: no signal reads it.

  python mc-live/scripts/mc_levels.py SYMBOL [--exchange NSE|BSE] [--tf W|M] [--json]
  python mc-live/scripts/mc_levels.py --score            # test against mc-live/calibration/labels.json
"""
import argparse, json, os, sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CK = Path(os.environ.get("MC_CHECKPOINTS") or ROOT / "data" / "cache" / "backtester_checkpoints" / "checkpoints")
PARAMS = {"pivot_bars": 2, "link_pct": 1.0, "max_band_pct": 4.0, "min_touches": 2, "min_touches_w": 3, "match_pct": 1.0}


def load_daily(symbol, exchange="NSE"):
    f = CK / "raw" / f"{symbol}_{'NS' if exchange == 'NSE' else 'BO'}.parquet"
    d = pd.read_parquet(f)
    d.index = pd.to_datetime(d.index)
    return d.sort_index()


def resample(d, tf):
    rule = "W-FRI" if tf == "W" else "ME"
    return d.resample(rule).agg({"Open": "first", "High": "max", "Low": "min", "Close": "last"}).dropna()


def pivots(bars, k):
    """[(date, price, 'H'|'L')] on candle BODIES (a one-bar wick spike is not a swing level):
    a swing top = a bar whose body top is >= the body tops of k bars on each side; a swing bottom likewise.
    The last k bars cannot be pivots yet (no bars to their right)."""
    top = np.maximum(bars["Open"].values, bars["Close"].values)
    bot = np.minimum(bars["Open"].values, bars["Close"].values)
    out = []
    for i in range(k, len(bars) - k):
        if top[i] >= top[i - k:i].max() and top[i] >= top[i + 1:i + k + 1].max():
            out.append((bars.index[i], float(top[i]), "H"))
        if bot[i] <= bot[i - k:i].min() and bot[i] <= bot[i + 1:i + k + 1].min():
            out.append((bars.index[i], float(bot[i]), "L"))
    return out


def cluster(piv, p):
    pts = sorted(piv, key=lambda x: x[1])
    groups, cur = [], []
    for x in pts:
        if cur and (x[1] > cur[-1][1] * (1 + p["link_pct"] / 100) or x[1] > cur[0][1] * (1 + p["max_band_pct"] / 100)):
            groups.append(cur); cur = []
        cur.append(x)
    if cur:
        groups.append(cur)
    return groups


def find_levels(bars, cmp_price, params=None, tf="M"):
    p = {**PARAMS, **(params or {})}
    min_t = p["min_touches_w"] if tf == "W" else p["min_touches"]
    hi_all = np.column_stack([bars["High"].values, np.maximum(bars["Open"].values, bars["Close"].values)])
    lo_all = np.column_stack([bars["Low"].values, np.minimum(bars["Open"].values, bars["Close"].values)])
    tol = p["link_pct"] / 100
    out = []
    for g in cluster(pivots(bars, p["pivot_bars"]), p):
        anc = [x[1] for x in g]
        lo, hi = min(anc), max(anc)
        # every bar whose wick or body edge lies in the band (+- tolerance) is one touch; wick spikes outside it are not
        touch = np.zeros(len(bars), bool)
        for arr in (hi_all, lo_all):
            touch |= ((arr >= lo * (1 - tol)) & (arr <= hi * (1 + tol))).any(axis=1)
        n = int(touch.sum())
        if n < min_t:
            continue
        ext = np.concatenate([hi_all[touch].ravel(), lo_all[touch].ravel()])
        ext = ext[(ext >= lo * (1 - tol)) & (ext <= hi * (1 + tol))]
        lo, hi = float(ext.min()), float(ext.max())
        med = float(np.median(anc))
        out.append({"lo": round(lo, 2), "hi": round(hi, 2), "level": round(med, 2), "touches": n,
                    "last_touch": str(bars.index[np.where(touch)[0].max()])[:10],
                    "kind": "support" if med < cmp_price else "resistance",
                    "dist_pct": round((med / cmp_price - 1) * 100, 1)})
    return sorted(out, key=lambda r: -r["level"])


def levels_for(symbol, exchange="NSE", tf="M", params=None):
    d = load_daily(symbol, exchange)
    bars = resample(d, tf)
    return find_levels(bars, float(d["Close"].iloc[-1]), params, tf), bars


def merge(levels, tol_pct=1.0):
    """Join bands that overlap or lie within tol_pct of each other (fragments of one zone)."""
    out = []
    for r in sorted(levels, key=lambda x: x["lo"]):
        if out and r["lo"] <= out[-1]["hi"] * (1 + tol_pct / 100):
            m = out[-1]
            m["hi"] = max(m["hi"], r["hi"]); m["touches"] += r["touches"]
            m["last_touch"] = max(m["last_touch"], r["last_touch"]); m["level"] = round((m["lo"] + m["hi"]) / 2, 2)
            m["dist_pct"] = round((m["level"] / (m["level"] / (1 + m["dist_pct"] / 100)) - 1) * 100, 1)
        else:
            out.append(dict(r))
    return out


def major(levels, cmp_price, tf="M", spacing_pct=None, max_levels=None):
    """The levels worth trading from: merge fragments, rank by strength (touches, +1 per year of recency
    inside the last 5 years), then keep the strongest bands that are at least `spacing_pct` apart
    (a weaker band next to a stronger one is the same zone to the eye)."""
    sp = spacing_pct if spacing_pct is not None else (15.0 if tf == "M" else 7.0)
    cap = max_levels if max_levels is not None else (8 if tf == "M" else 10)
    last_dt = max(pd.Timestamp(x["last_touch"]) for x in levels) if levels else None
    ms = merge(levels)
    for r in ms:
        r["kind"] = "support" if r["level"] < cmp_price else "resistance"
        r["dist_pct"] = round((r["level"] / cmp_price - 1) * 100, 1)
        yrs_ago = (last_dt - pd.Timestamp(r["last_touch"])).days / 365.0
        r["strength"] = round(r["touches"] + max(0.0, 5 - yrs_ago), 1)
    keep = []
    for r in sorted(ms, key=lambda x: -x["strength"]):
        if all(abs(r["level"] / k["level"] - 1) * 100 >= sp for k in keep):
            keep.append(r)
        if len(keep) >= cap:
            break
    return sorted(keep, key=lambda x: -x["level"])


def nearest(levels, k=4):
    """The k strongest-by-proximity bands on each side of the price (the ones that matter for a trade)."""
    sup = sorted([x for x in levels if x["kind"] == "support"], key=lambda x: -x["level"])[:k]
    res = sorted([x for x in levels if x["kind"] == "resistance"], key=lambda x: x["level"])[:k]
    return sorted(res + sup, key=lambda x: -x["level"])


def hit(line, lv, tol):
    return lv["lo"] * (1 - tol / 100) <= line <= lv["hi"] * (1 + tol / 100)


def score(params=None):
    p = {**PARAMS, **(params or {})}
    labels = json.loads((ROOT / "calibration" / "labels.json").read_text())
    tot = hits = near_hits = maj_hits = n_maj = 0
    for c in labels["charts"]:
        lv, bars = levels_for(c["symbol"], c.get("exchange", "NSE"), c["tf"], p)
        mj = major(lv, float(bars["Close"].iloc[-1]), c["tf"]); n_maj += len(mj)
        print(f"\n{c['symbol']} {c['tf']}: {len(lv)} bands found, {len(mj)} major")
        for ln in c["lines"]:
            m = [x for x in lv if hit(ln, x, p["match_pct"])]
            tot += 1; hits += bool(m)
            near_hits += any(hit(ln, x, p["match_pct"]) for x in mj)
            best = min(m, key=lambda x: abs(x["level"] - ln)) if m else None
            print(f"  drawn {ln:>9}: " + (f"HIT band {best['lo']}-{best['hi']} ({best['touches']} touches, {best['kind']})" if m else "MISS"))
        drawn = c["lines"]
        extra = [x for x in lv if not any(hit(ln, x, p["match_pct"]) for ln in drawn)]
        print(f"  found but not drawn: {len(extra)}")
    print(f"\nscore: {hits} of {tot} drawn lines inside a found band (+-{p['match_pct']}%); {near_hits} of {tot} inside the {n_maj} major bands kept")
    return hits, tot


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("symbol", nargs="?")
    ap.add_argument("--exchange", default="NSE", choices=["NSE", "BSE"])
    ap.add_argument("--tf", default="M", choices=["W", "M"])
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--score", action="store_true")
    a = ap.parse_args()
    if a.score:
        score(); return 0
    if not a.symbol:
        ap.error("symbol is required")
    lv, bars = levels_for(a.symbol.upper(), a.exchange, a.tf)
    if a.json:
        print(json.dumps(lv)); return 0
    print(f"{a.symbol.upper()} {a.tf}: {len(lv)} bands (last close {bars['Close'].iloc[-1]:.2f}, {len(bars)} bars); showing the major ones")
    for r in major(lv, float(bars["Close"].iloc[-1]), a.tf):
        print(f"  {r['kind']:<10} {r['lo']:>9} - {r['hi']:<9} level {r['level']:>9}  touches {r['touches']:>2}  last {r['last_touch']}  {r['dist_pct']:+.1f}%")
    return 0


if __name__ == "__main__":
    sys.exit(main())
