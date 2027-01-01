"""Wheel + momentum-book health against the Nifty 500 (user 2026-12-31: the insights box should say, after every refresh, how the wheel
stocks and the momentum book are doing technically and fundamentally and how both compare with the Nifty 500). Information only.

  python scripts/insights_book_facts.py --broker nd|az      # writes <broker>-live/data/insights_book.json (read by verify_insights.py and the narrator)

Numbers only come from this file's computations: wheel stocks from <b>_wheel.json (1 year of closes + 50 EMA), the momentum book from mom_rank.json
(suggested top 20, or the MOM portfolio when it holds shares) and mom_chart.json (6 months of closes), fundamentals from the broker's own
fundamentals_cache.json (price-feed trailing figures, best-effort refresh), benchmark from market-data/nifty500_daily.csv.
Returns are price returns over N sessions of each stock's own closes against the Nifty 500 over the same two dates (last close on or before)."""
import argparse
import csv
import importlib.util
import json
import statistics as st
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WIN = {"1m": 21, "3m": 63, "6m": 126, "1y": 250}   # 1y = 250 sessions: the wheel file keeps 252 closes


def load(p, d=None):
    try:
        return json.loads(Path(p).read_text())
    except (OSError, ValueError):
        return d


def n500():
    rows = list(csv.DictReader(open(ROOT / "market-data" / "nifty500_daily.csv")))
    return [r["date"] for r in rows], [float(r["close"]) for r in rows]


def n500_at(dates, closes, d):
    lo, hi, best = 0, len(dates) - 1, None
    while lo <= hi:
        m = (lo + hi) // 2
        if dates[m] <= d:
            best, lo = m, m + 1
        else:
            hi = m - 1
    return None if best is None else closes[best]


def ret(c, n):
    return None if len(c) <= n else round((c[-1] / c[-1 - n] - 1) * 100, 1)


def bench(nd, nc, dts, n):
    if len(dts) <= n:
        return None
    a, b = n500_at(nd, nc, dts[-1 - n]), n500_at(nd, nc, dts[-1])
    return None if not a or not b else round((b / a - 1) * 100, 1)


def rsi(c, n=14):
    if len(c) < n + 1:
        return None
    ch = [c[i] - c[i - 1] for i in range(1, len(c))]
    ag = sum(max(x, 0) for x in ch[:n]) / n
    al = sum(max(-x, 0) for x in ch[:n]) / n
    for x in ch[n:]:
        ag, al = (ag * (n - 1) + max(x, 0)) / n, (al * (n - 1) + max(-x, 0)) / n
    return 100.0 if al == 0 else round(100 - 100 / (1 + ag / al), 1)


def funds(broker, syms):
    """Fundamentals via the broker's own cached fetch (7-day cache, price feed; failure leaves figures empty)."""
    F = {}
    try:
        sp = importlib.util.spec_from_file_location("sl_" + broker, ROOT / f"{broker}-live" / "scripts" / "strategy_layers.py")
        m = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(m)
        F = m.fundamentals(list(syms))
        return {s: m.fq(F, s) for s in syms if F.get(s)}, m.passes
    except Exception:  # noqa: BLE001
        c = load(ROOT / f"{broker}-live" / "data" / "fundamentals_cache.json", {}) or {}
        return {}, (lambda q: 0)


def fund_summary(q, passes, syms):
    have = [s for s in syms if s in q]
    p = [passes(q[s]) for s in have]
    roe = [q[s]["roe"] for s in have if q[s]["roe"] is not None]
    eps = [q[s]["eps_g"] for s in have if q[s]["eps_g"] is not None]
    rev = [q[s]["rev_g"] for s in have if q[s]["rev_g"] is not None]
    return {"covered": len(have), "of": len(syms), "pass3": sum(1 for x in p if x == 3), "pass2plus": sum(1 for x in p if x >= 2), "pass0": sum(1 for x in p if x == 0),
            "median_roe_pct": round(st.median(roe), 1) if roe else None, "median_eps_growth_pct": round(st.median(eps), 1) if eps else None,
            "median_rev_growth_pct": round(st.median(rev), 1) if rev else None,
            "weak": [s for s in have if passes(q[s]) == 0][:5]}


def avg(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 1) if xs else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--broker", choices=["nd", "az"], required=True)
    b = ap.parse_args().broker
    D = ROOT / f"{b}-live" / "data"
    nd, nc = n500()
    W = load(D / f"{b}_wheel.json", {}) or {}
    R = load(D / "mom_rank.json", {}) or {}
    C = (load(D / "mom_chart.json", {}) or {}).get("chart", {})
    top = [s["symbol"] for s in (R.get("suggested") or [])]
    pf = load(D / "mom_portfolio.json", {}) or {}
    sleeve = pf.get("sleeve") or {}
    book = list(sleeve) if sleeve else top
    wsyms = [r["symbol"] for r in W.get("wheel", [])]
    q, passes = funds(b, set(wsyms) | set(book))
    out = {"as_of": W.get("as_of") or R.get("as_of"), "n500_as_of": nd[-1], "broker": b.upper(),
           "n500_close": nc[-1]}
    # ---- wheel
    rows, dts_ref = [], None
    for r in W.get("wheel", []):
        s = r.get("series") or {}
        c, d = s.get("c") or [], s.get("d") or []
        if len(c) < 30:
            continue
        sma200 = sum(c[-200:]) / 200 if len(c) >= 200 else None
        rows.append({"symbol": r["symbol"], "depth_pct": r.get("depth_pct"), "below_ema": r.get("below"), "days_below": r.get("days_below"), "rsi14": rsi(c),
                     "above_200dma": None if sma200 is None else c[-1] > sma200,
                     **{f"ret_{k}": ret(c, n) for k, n in WIN.items()}, **{f"n500_{k}": bench(nd, nc, d, n) for k, n in WIN.items()},
                     "held_lots_pct": None if not r.get("lot") else round(100 * (r.get("held") or 0) / r["lot"]), "plan": (r.get("plan") or {}).get("status"),
                     "fund_pass_of3": passes(q[r["symbol"]]) if r["symbol"] in q else None, "roe_pct": None if r["symbol"] not in q or q[r["symbol"]]["roe"] is None else round(q[r["symbol"]]["roe"], 1),
                     "eps_growth_pct": None if r["symbol"] not in q or q[r["symbol"]]["eps_g"] is None else round(q[r["symbol"]]["eps_g"], 1),
                     "rev_growth_pct": None if r["symbol"] not in q or q[r["symbol"]]["rev_g"] is None else round(q[r["symbol"]]["rev_g"], 1)})
    if rows:
        w = {"n": len(rows), "below_50ema": sum(1 for x in rows if x["below_ema"]), "more_than_5pct_below": sum(1 for x in rows if (x["depth_pct"] or 0) > 5),
             "above_200dma": sum(1 for x in rows if x["above_200dma"]), "n_with_200dma": sum(1 for x in rows if x["above_200dma"] is not None),
             "rsi_under_35": [x["symbol"] for x in rows if x["rsi14"] is not None and x["rsi14"] < 35],
             "avg_ret": {k: avg([x[f"ret_{k}"] for x in rows]) for k in WIN}, "avg_n500": {k: avg([x[f"n500_{k}"] for x in rows]) for k in WIN},
             "beating_n500_1y": sum(1 for x in rows if x["ret_1y"] is not None and x["n500_1y"] is not None and x["ret_1y"] > x["n500_1y"]),
             "beating_n500_3m": sum(1 for x in rows if x["ret_3m"] is not None and x["n500_3m"] is not None and x["ret_3m"] > x["n500_3m"]),
             "weakest_1y": sorted([(x["ret_1y"], x["symbol"]) for x in rows if x["ret_1y"] is not None])[:2],
             "strongest_1y": sorted([(x["ret_1y"], x["symbol"]) for x in rows if x["ret_1y"] is not None])[-2:],
             "fundamentals": fund_summary(q, passes, wsyms)}
        w["excess_vs_n500"] = {k: None if w["avg_ret"][k] is None or w["avg_n500"][k] is None else round(w["avg_ret"][k] - w["avg_n500"][k], 1) for k in WIN}
        out["wheel"] = {"summary": w, "stocks": rows}
    # ---- momentum book
    mrows = []
    for s in book:
        ch = C.get(s)
        if not ch or len(ch["c"]) < 30:
            continue
        c = ch["c"]
        t = [f"{x // 10000:04d}-{x // 100 % 100:02d}-{x % 100:02d}" if isinstance(x, int) else str(x)[:10] for x in ch["t"]]
        mrows.append({"symbol": s, "ret_1m": ret(c, 21), "ret_3m": ret(c, 63), "ret_6m": ret(c, 125) if len(c) > 125 else None,
                      "n500_1m": bench(nd, nc, t, 21), "n500_3m": bench(nd, nc, t, 63),
                      "n500_6m": bench(nd, nc, t, 125) if len(c) > 125 else None,
                      "above_50ema": c[-1] > ch["e"][-1], "rsi14": rsi(c)})
    tab = {r["symbol"]: r for r in (R.get("table") or [])}
    sect = {}
    for s in book:
        sc = (tab.get(s) or {}).get("sector")
        if sc:
            sect[sc] = sect.get(sc, 0) + 1
    if mrows:
        m = {"note": "past returns of the stocks the rule picks (selected BECAUSE they rose), not the performance of a book that was bought; judge a live MOM only from sleeve_live", "basis": "MOM holdings" if sleeve else "suggested top 20 (nothing held in the MOM portfolio yet)", "n": len(book), "charted": len(mrows),
             "avg_score": avg([(tab.get(s) or {}).get("score") for s in book]), "above_50ema": sum(1 for x in mrows if x["above_50ema"]),
             "rsi_over_70": sum(1 for x in mrows if x["rsi14"] is not None and x["rsi14"] > 70),
             "avg_ret": {k: avg([x[f"ret_{k}"] for x in mrows]) for k in ("1m", "3m", "6m")},
             "avg_n500": {k: avg([x[f"n500_{k}"] for x in mrows]) for k in ("1m", "3m", "6m")},
             "beating_n500_3m": sum(1 for x in mrows if x["ret_3m"] is not None and x["n500_3m"] is not None and x["ret_3m"] > x["n500_3m"]),
             "top_sector": sorted(sect.items(), key=lambda kv: -kv[1])[:2], "fundamentals": fund_summary(q, passes, book),
             "rank_date": R.get("as_of"), "ranked_universe": R.get("ranked"), "over_slot": (R.get("sleeve") or {}).get("over_slot", [])}
        m["excess_vs_n500"] = {k: None if m["avg_ret"][k] is None or m["avg_n500"][k] is None else round(m["avg_ret"][k] - m["avg_n500"][k], 1) for k in ("1m", "3m", "6m")}
        out["momentum"] = {"summary": m, "stocks": mrows}
    L = load(D / "mom_ledger.json", {}) or {}
    nav = L.get("nav") or []
    if nav:
        a, z = nav[0], nav[-1]
        out["sleeve_live"] = {"since": a.get("date"), "last": z.get("date"), "value": z.get("value"), "profit": z.get("profit"), "index": z.get("index"),
                              "n500_since": None if not n500_at(nd, nc, a.get("date", "")) else round((n500_at(nd, nc, z["date"]) / n500_at(nd, nc, a["date"]) - 1) * 100, 1)}
    (D / "insights_book.json").write_text(json.dumps(out, indent=1))
    ws, ms = (out.get("wheel") or {}).get("summary", {}), (out.get("momentum") or {}).get("summary", {})
    print(f"insights book {b.upper()}: wheel {ws.get('n', 0)} stocks (1y vs N500 {ws.get('excess_vs_n500', {}).get('1y')}), momentum {ms.get('n', 0)} ({ms.get('basis', 'none')}, 3m vs N500 {ms.get('excess_vs_n500', {}).get('3m')})")


if __name__ == "__main__":
    main()
