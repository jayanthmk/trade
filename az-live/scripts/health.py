"""AZ strategy health + daily value log (user 2027-01-02; information only, places nothing).

Builds, from this broker's own committed files only:
  az-live/data/health.json     one object per strategy (momentum AZMI, wheel AZWH, options AZOP, swing AZSW): a light per lens
                               (Edge = against the plan or the index, Risk = inside the envelope, Process = rules followed),
                               the card light (worst lens), the headline KPIs, the chart series and the alert chips. The page (js/17-az-health.js) only draws it.
  az-live/data/value_log.json  one row per market date: cumulative total P&L of each book in rupees, so a combined AZ equity curve can be drawn
                               against the Nifty 500. Rows before the first full day hold realised figures only (`full: false`); the open marks of the
                               wheel and the options are not stored by the brokers, so the combined curve starts on the first `full` day.

Rules and thresholds: az-live/data/health_rules.json (defaults below). Run by refresh_az.py (every path) and by the momentum_refresh job; safe to re-run:
the row of a market date is replaced by the newest run, earlier rows are never rewritten.
Test: tests/unit/test_az_health.py
"""
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "az-live" / "data"
sys.path.insert(0, str(ROOT / "scripts"))
IST = timezone(timedelta(hours=5, minutes=30))

DEFAULTS = {
    "momentum": {"edge_min_days": 126, "edge_red_gap_pts": 5, "dd_amber": 25, "dd_red": 40, "holding_amber_pct": 8, "below_rank_amber": 5, "slots": 20},
    "swing": {"min_trades": 10, "pf_plan": 1.75, "pf_gate": 1.3, "win_plan": 41, "worst_amber_pct": -5, "worst_red_pct": -15, "exit_overdue_sessions": 3},
    "wheel": {"below_ema_loss_amber": 3, "full_lot_cap": 5},
    "options": {"min_trades": 30, "pf_gate": 1.3, "pf_red": 1.0, "capture_target_pct": 70},
}
RANK = {"n": 0, "g": 1, "a": 2, "r": 3}
PILL = {"g": "GREEN", "a": "AMBER", "r": "RED", "n": "NO DATA"}


def load(p, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return default


def rules():
    r = load(DATA / "health_rules.json", {}) or {}
    return {k: {**DEFAULTS[k], **(r.get(k) or {})} for k in DEFAULTS}


def worst(*lights):
    """Card light = the worst lens; a lens with no data ('n') never lowers it, all 'n' gives 'n'."""
    ls = [x for x in lights if x != "n"]
    return max(ls, key=lambda x: RANK[x]) if ls else "n"


def rs(v, sign=False):
    """Compact rupees: 2.33L, 39k, 812 (lakh = 1,00,000)."""
    if v is None:
        return "—"
    a = abs(v)
    s = f"{a / 1e5:.2f}L" if a >= 1e5 else (f"{a / 1e3:.1f}k" if a >= 1e3 else f"{a:.0f}")
    return ("−" if v < 0 else ("+" if sign else "")) + "₹" + s


def cls(v):
    return "pos" if v and v > 0 else ("neg" if v and v < 0 else "")


def kpi(label, value, sub="", c="", bar=None):
    return {"l": label, "v": value, "sub": sub, "cls": c, "bar": bar}


def profit_factor(pnls):
    g = sum(p for p in pnls if p > 0)
    l = -sum(p for p in pnls if p < 0)
    return round(g / l, 2) if l else None


def win_pct(pnls):
    return round(100 * sum(1 for p in pnls if p > 0) / len(pnls)) if pnls else None


def bench_at(series, d):
    """Nifty 500 close on or before date d from the [[date, close], ...] series."""
    v = None
    for s in series or []:
        if s[0] <= d:
            v = s[1]
        else:
            break
    return v


def sessions_between(d0, d1):
    """Weekdays after d0 up to and including d1 (holidays ignored: a flag, not a gate)."""
    try:
        a, b = date.fromisoformat(d0), date.fromisoformat(d1)
    except Exception:  # noqa: BLE001
        return 0
    n, d = 0, a
    while d < b:
        d += timedelta(days=1)
        if d.weekday() < 5:
            n += 1
    return n


# ---------- ledger split: options strategy vs wheel --------------------------------------------------------------------------------------------
def wheel_keys(wheel_state):
    """(date, contract) of every option trade the wheel booked since it started: these belong to AZWH, not AZOP."""
    k = set()
    for w in (wheel_state or {}).get("wheels", []) or []:
        for e in w.get("log") or []:
            k.add((e.get("date"), e.get("contract")))
    return k


def split_ledger(entries, wheel_state):
    wk = wheel_keys(wheel_state)
    opt = [e for e in entries if (e.get("date"), e.get("contract")) not in wk]
    whl = [e for e in entries if (e.get("date"), e.get("contract")) in wk]
    return opt, whl


def cum_by_date(entries):
    d = {}
    for e in entries:
        d[e["date"]] = d.get(e["date"], 0.0) + float(e.get("pnl_rs") or 0)
    out, c = [], 0.0
    for k in sorted(d):
        c += d[k]
        out.append([k, round(d[k]), round(c)])
    return out


def cum_at(entries, d):
    return round(sum(float(e.get("pnl_rs") or 0) for e in entries if e["date"] <= d))


# ---------- strategies ---------------------------------------------------------------------------------------------------------------------------
def momentum(I, R):
    r = R["momentum"]
    led, mr, px, n5 = I["mom_ledger"] or {}, I["mom_rank"] or {}, (I["mom_live"] or {}).get("prices", {}), (I["n500"] or {}).get("series", [])
    nav = [x for x in led.get("nav", []) if x.get("value") is not None]
    if not nav:
        return {"name": "Momentum", "code": "AZMI", "light": "n", "pill": PILL["n"], "lenses": {"edge": "n", "risk": "n", "process": "n"}, "kpis": [], "chips": [], "chart": None}
    last, first = nav[-1], nav[0]
    dep = last.get("deposits") or 0
    ret = (last.get("profit") or 0) / dep * 100 if dep else None
    idx = [x.get("index") or 100 for x in nav]
    dd = (idx[-1] / max(idx) - 1) * 100
    days = sessions_between(first["date"], last["date"])
    b0, b1 = bench_at(n5, first["date"]), bench_at(n5, last["date"])
    nret = (b1 / b0 - 1) * 100 if b0 and b1 else None
    sp = mr.get("sleeve_positions") or {}
    rank_of = {t["symbol"]: t.get("rank") for t in mr.get("top", [])}
    over = set((mr.get("sleeve") or {}).get("over_slot") or [])
    vals = {s: d["qty"] * (px.get(s) or d["avg_cost"]) for s, d in sp.items()}
    tot_val = last.get("value") or sum(vals.values()) or 1
    big = sorted(((v / tot_val * 100, s) for s, v in vals.items() if s not in over), reverse=True)
    big_pct, big_sym = (big[0] if big else (0, None))
    sells = len(mr.get("sell") or [])
    # lights
    if days < r["edge_min_days"] or ret is None or nret is None:       # fewer than about six months of sessions: too early to judge against the index
        edge = "n"
    else:
        gap = ret - nret
        edge = "g" if gap >= 0 else ("a" if gap > -r["edge_red_gap_pts"] else "r")
    risk = "r" if dd <= -r["dd_red"] else ("a" if (dd <= -r["dd_amber"] or big_pct > r["holding_amber_pct"]) else "g")
    process = "a" if sells > r["below_rank_amber"] else "g"
    from mom_next_rebalance import hol, monthly  # shared calendar (root scripts)
    today = datetime.now(IST).date()
    rb = monthly(today, hol())[0]
    held_pts = [[s, rank_of.get(s), round((px.get(s, d["avg_cost"]) / d["avg_cost"] - 1) * 100, 1)] for s, d in sp.items() if rank_of.get(s)]
    chips = [{"t": f"Rebalance {rb:%d %b}", "c": ""}]
    if over:
        chips.append({"t": "one share over a slot: " + ", ".join(sorted(over)), "c": ""})
    if big_pct > r["holding_amber_pct"]:
        chips.append({"t": f"{big_sym} {big_pct:.1f}% of MOM value", "c": "a"})
    return {"name": "Momentum", "code": "AZMI", "light": worst(edge, risk, process), "pill": PILL[worst(edge, risk, process)],
            "lenses": {"edge": edge, "risk": risk, "process": process},
            "kpis": [kpi("MOM value", rs(last["value"]), "Start " + rs(dep)),
                     kpi("Return", f"{ret:+.2f}%" if ret is not None else "—", (("Nifty 500 " + f"{nret:+.1f}% same period") if days >= 5 else "vs Nifty 500: from day 5") if nret is not None else "", cls(ret)),
                     kpi("Below rank 40", str(sells), f"{len(sp)} of {r['slots']} slots")],
            "chips": chips, "chart": {"type": "rank_dots", "pts": held_pts, "cut": 40},
            "facts": {"value": last["value"], "profit": last.get("profit"), "deposits": dep, "invested": round(sum(d["qty"] * d["avg_cost"] for d in sp.values())),
                      "drawdown_pct": round(dd, 1), "largest_pct": round(big_pct, 1), "largest": big_sym, "nifty500_ret_pct": None if nret is None else round(nret, 2), "sessions": days}}


def swing(I, R):
    r = R["swing"]
    closed = (I["trades"] or {}).get("closed", []) or []
    sig = I["signals"] or {}
    eh = I["equity"] or []
    last = eh[-1] if eh else {}
    pls = [float(c.get("pl_rs") or 0) for c in closed]
    pf, win = profit_factor(pls), win_pct(pls)
    real = sum(pls)
    unreal = (last.get("pnl") or 0) - (last.get("realised") or 0)
    openp = (sig.get("holds") or []) + (sig.get("exits") or [])
    w = min(openp, key=lambda p: p.get("pl_pct") if p.get("pl_pct") is not None else 0, default=None)
    exits = sig.get("exits") or []
    asof = sig.get("market_data_date") or ""
    oldest = max((sessions_between(e.get("flip_date") or asof, asof) for e in exits), default=0)
    if len(pls) < r["min_trades"] or pf is None:
        edge = "n"
    else:
        edge = "r" if pf < 1.0 else ("a" if pf < r["pf_gate"] else "g")
    wp = w.get("pl_pct") if w else 0
    risk = "r" if wp <= r["worst_red_pct"] else ("a" if wp <= r["worst_amber_pct"] else "g")
    process = "r" if oldest >= r["exit_overdue_sessions"] else ("a" if exits else "g")
    ecol = "r" if (pf or 0) < 1 else ("a" if (pf or 0) < r["pf_gate"] else "g")
    wcol = "r" if (win or 0) < r["win_plan"] - 10 else ("a" if (win or 0) < r["win_plan"] else "g")
    cum, c = [], 0.0
    for t in sorted(closed, key=lambda t: t.get("exit_date") or ""):
        c += float(t.get("pl_rs") or 0)
        cum.append([t.get("exit_date"), round(c)])
    chips = []
    if exits:
        chips.append({"t": f"{len(exits)} exits pending", "c": "a" if process == "a" else "r"})
    if w:
        chips.append({"t": f"Worst {w['symbol']} {w['pl_pct']:+.1f}%".replace("-", "−"), "c": "r" if risk == "r" else ("a" if risk == "a" else "")})
    chips.append({"t": f"{len(openp)} open · {rs(last.get('invested'))}", "c": ""})
    return {"name": "Swing", "code": "AZSW", "note": "run-down", "light": worst(edge, risk, process), "pill": PILL[worst(edge, risk, process)],
            "lenses": {"edge": edge, "risk": risk, "process": process},
            "kpis": [kpi("Realised", rs(real), f"{len(pls)} trades", cls(real)),
                     kpi("Profit factor", f"{pf:.2f}" if pf is not None else "—", f"plan {r['pf_plan']} · gate {r['pf_gate']}", "neg" if ecol == "r" else "",
                         {"val": pf or 0, "max": 2.5, "plan": r["pf_plan"], "gate": r["pf_gate"], "col": ecol}),
                     kpi("Win rate", f"{win}%" if win is not None else "—", f"plan {r['win_plan']}%", "neg" if wcol == "r" else "", {"val": win or 0, "max": 60, "plan": r["win_plan"], "gate": None, "col": wcol})],
            "chips": chips, "chart": {"type": "cum_line", "pts": cum, "label": f"Cumulative realised P&L · {len(pls)} closed trades"},
            "facts": {"realised": round(real), "unrealised": round(unreal), "total": round(real + unreal), "invested": last.get("invested"), "open": len(openp), "pf": pf, "win": win,
                      "closed": len(pls), "equity": last.get("equity"), "worst": None if not w else [w["symbol"], w["pl_pct"]]}}


def wheel(I, R):
    r = R["wheel"]
    ws, aw, cc = I["wheel_state"] or {}, I["az_wheel"] or {}, I["cc"] or {}
    s = ws.get("summary") or {}
    wsyms = {w["symbol"] for w in ws.get("wheels", [])}
    shares_pnl, spreads, openp = s.get("shares_pnl") or 0, s.get("realised_spreads") or 0, s.get("open_pnl") or 0
    total = shares_pnl + spreads + openp
    rows = aw.get("wheel") or []
    below_loss = [x["symbol"] for x in rows if x.get("below") and (x.get("plan") or {}).get("pl_pct", 0) < 0]
    exits = [x["symbol"] for x in rows if (x.get("plan") or {}).get("status") == "exit"]
    adds = [x for x in rows if (x.get("plan") or {}).get("status") == "add"]
    al = [a for a in (cc.get("alerts") or []) if a.get("symbol") in wsyms and a.get("type") in ("Spread 2x loss", "No hedge", "Partly hedged", "Near strike")]
    hard = [a for a in al if a.get("level") == "EXIT"]       # a naked wheel put is the design, so "No hedge" only lowers the light to amber; a loss-limit breach is red
    edge = "g" if total >= 0 else ("a" if total > -0.02 * max(s.get("shares_cost") or 1, 1) else "r")
    risk = "r" if hard else ("a" if (len(below_loss) > r["below_ema_loss_amber"] or al) else "g")
    process = "a" if exits else "g"
    full, cap = s.get("full_lot") or 0, s.get("full_lot_cap") or r["full_lot_cap"]
    chips = []
    if exits:
        chips.append({"t": f"{len(exits)} exit flag: " + ", ".join(exits), "c": "a"})
    if adds:
        chips.append({"t": f"{len(adds)} buys due {rs(aw.get('wheel_buy_total_rs'))}", "c": "a"})
    for a in hard:
        chips.append({"t": f"{a['symbol']} {a['type'].lower()}", "c": "r"})
    for a in [x for x in al if x not in hard and x.get("type") == "No hedge"]:
        chips.append({"t": f"{a['symbol']} put unhedged (wheel design)", "c": ""})
    if below_loss:
        chips.append({"t": ", ".join(below_loss) + " below EMA at a loss", "c": ""})
    return {"name": "Wheel", "code": "AZWH", "light": worst(edge, risk, process), "pill": PILL[worst(edge, risk, process)],
            "lenses": {"edge": edge, "risk": risk, "process": process},
            "kpis": [kpi("Total P&L", rs(total, True), f"shares {rs(shares_pnl, True)} · spreads {rs(spreads + openp, True)}", cls(total)),
                     kpi("Capital", rs(s.get("shares_cost")), f"{len(wsyms)} wheels"),
                     kpi("Full lots", f"{full} / {cap}", "", "", {"val": full, "max": cap, "plan": cap, "gate": None, "col": "g"})],
            "chips": chips, "chart": {"type": "ema_bars", "rows": [[x["symbol"], x.get("depth_pct"), (x.get("plan") or {}).get("pl_pct"), (x.get("plan") or {}).get("status")] for x in rows]},
            "facts": {"total": round(total), "shares_pnl": round(shares_pnl), "realised_spreads": round(spreads), "open_pnl": round(openp), "capital": s.get("shares_cost"), "wheels": len(wsyms),
                      "exit_flags": exits, "buys_due": len(adds), "buys_due_rs": aw.get("wheel_buy_total_rs")}}


def options(I, R, opt_entries):
    r = R["options"]
    cc, ws = I["cc"] or {}, I["wheel_state"] or {}
    wsyms = {w["symbol"] for w in ws.get("wheels", [])}
    pls = [float(e.get("pnl_rs") or 0) for e in opt_entries]
    pf, win = profit_factor(pls), win_pct(pls)
    caps = [1 - e["buyback_vs_sold"] for e in opt_entries if e.get("side") == "short" and e.get("buyback_vs_sold") is not None]
    cap_pct = round(100 * sum(caps) / len(caps)) if caps else None
    real = sum(pls)
    stocks = cc.get("stocks") or []
    stocks = stocks if isinstance(stocks, list) else list(stocks.values())
    openp = sum((lg.get("pnl_rs") or 0) for s in stocks if s.get("symbol") not in wsyms for lg in (s.get("legs") or []))
    al = [a for a in (cc.get("alerts") or []) if a.get("symbol") not in wsyms]
    of = lambda t: [a for a in al if a.get("type") == t]  # noqa: E731
    loss2, nohedge, partly, near, event = of("Spread 2x loss"), of("No hedge"), of("Partly hedged"), of("Near strike"), of("Event close")
    gs = I["gtt_scan"] or {}
    if len(pls) < r["min_trades"] or pf is None:
        edge = "n"
    else:
        edge = "r" if pf < r["pf_red"] else ("a" if pf < r["pf_gate"] else "g")
    risk = "r" if (loss2 or nohedge) else ("a" if (partly or near) else "g")
    process = "a" if (event or gs.get("findings")) else "g"
    ecol = "r" if (pf or 0) < r["pf_red"] else ("a" if (pf or 0) < r["pf_gate"] else "g")
    ccol = "a" if (cap_pct or 0) < r["capture_target_pct"] else "g"
    sym = lambda xs: ", ".join(sorted({a["symbol"] for a in xs}))  # noqa: E731
    chips = []
    if loss2:
        chips.append({"t": f"{len({a['symbol'] for a in loss2})} past 2× loss: {sym(loss2)}", "c": "r"})
    if nohedge:
        chips.append({"t": f"{len(nohedge)} unhedged: {sym(nohedge)}", "c": "r"})
    if partly or near:
        chips.append({"t": f"{len(partly)} partly hedged · {len(near)} near strike", "c": "a"})
    if event:
        chips.append({"t": f"{len(event)} legs in results window", "c": "a"})
    chips.append({"t": f"GTT {gs.get('checked', 0)} checked · {len(gs.get('findings') or [])} issues", "c": "a" if gs.get("findings") else ""})
    chips.append({"t": f"Open {rs(openp, True)}", "c": "r" if openp < 0 else ""})
    return {"name": "Options", "code": "AZOP", "light": worst(edge, risk, process), "pill": PILL[worst(edge, risk, process)],
            "lenses": {"edge": edge, "risk": risk, "process": process},
            "kpis": [kpi("Realised", rs(real, True), f"{len(pls)} closed · open {rs(openp, True)}", cls(real)),
                     kpi("Profit factor", f"{pf:.2f}" if pf is not None else "—", f"win {win}%" if win is not None else "", "", {"val": pf or 0, "max": 2.5, "plan": 1.5, "gate": r["pf_red"], "col": ecol}),
                     kpi("Captured", f"{cap_pct}%" if cap_pct is not None else "—", f"target {r['capture_target_pct']}%", "neg" if ccol == "a" else "", {"val": cap_pct or 0, "max": 100, "plan": r["capture_target_pct"], "gate": None, "col": ccol})],
            "chips": chips, "chart": {"type": "daily_cum", "pts": cum_by_date(opt_entries), "label": "Daily realised (bars) · cumulative (line)"},
            "facts": {"realised": round(real), "open": round(openp), "total": round(real + openp), "trades": len(pls), "pf": pf, "win": win, "capture_pct": cap_pct,
                      "loss2x": sorted({a["symbol"] for a in loss2}), "unhedged": sorted({a["symbol"] for a in nohedge}), "event_legs": len(event)}}


# ---------- value log -------------------------------------------------------------------------------------------------------------------------------
def backfill_rows(equity, mom_nav, opt_entries, whl_entries):
    mom = {x["date"]: x.get("profit") for x in mom_nav or []}
    rows = []
    for e in equity or []:
        d = e["date"]
        rows.append({"date": d, "swing": round(e.get("pnl") or 0), "mom": mom.get(d), "wheel_real": cum_at(whl_entries, d), "wheel": None,
                     "opt_real": cum_at(opt_entries, d), "options": None, "full": False})
    return rows


def upsert(rows, row):
    rows = [x for x in rows if x["date"] != row["date"]]
    rows.append(row)
    return sorted(rows, key=lambda x: x["date"])


def compute(I, today_iso=None):
    R = rules()
    sig = I["signals"] or {}
    asof = sig.get("market_data_date") or max((x["date"] for x in (I["equity"] or [])), default=None)
    ledger = (I["ledger"] or {}).get("entries", []) or []
    opt_entries, whl_entries = split_ledger(ledger, I["wheel_state"])
    H = {"momentum": momentum(I, R), "wheel": wheel(I, R), "options": options(I, R, opt_entries), "swing": swing(I, R)}
    eq = (I["equity"] or [{}])[-1]
    nav = [x for x in ((I["mom_ledger"] or {}).get("nav") or []) if x.get("value") is not None]
    mom_profit = nav[-1].get("profit") if nav else None
    fw, fo, fs = H["wheel"]["facts"], H["options"]["facts"], H["swing"]["facts"]
    row = {"date": asof, "swing": fs["total"], "mom": mom_profit, "wheel_real": cum_at(whl_entries, asof), "wheel": fw["total"], "opt_real": cum_at(opt_entries, asof), "options": fo["total"], "full": True,
           "options_open_as_of": ((I["cc_positions"] or {}).get("fetched_at") or "")[:16]}
    log = I["value_log"] or {}
    rows = log.get("rows") or backfill_rows(I["equity"], (I["mom_ledger"] or {}).get("nav"), opt_entries, whl_entries)
    rows = upsert(rows, row)
    cap = {"momentum": H["momentum"]["facts"]["invested"], "wheel": fw["capital"], "swing": fs["invested"], "options": None}
    pnl = {"momentum": mom_profit, "wheel": fw["total"], "options": fo["total"], "swing": fs["total"]}
    base = {"swing_base": (sig.get("capital_base") or {}).get("initial_capital") or 3000000, "mom_deposits": (H["momentum"]["facts"] or {}).get("deposits") or 0}
    health = {"generated_at": datetime.now(IST).isoformat(timespec="seconds"), "as_of": asof, "info_only": True, "strategies": H, "capital": cap, "pnl": pnl, "base": base,
              "order": ["momentum", "wheel", "options", "swing"],
              "note": "Light = worst of Edge, Risk and Process. Thresholds: az-live/data/health_rules.json. Options = every option trade except the wheel stocks' own (those are AZWH)."}
    return health, {"info_only": True, "updated": health["generated_at"], "base": base, "rows": rows}


def main():
    I = {"signals": load(ROOT / "az-live" / "az_live_signals.json"), "equity": load(DATA / "equity_history.json", []), "trades": load(DATA / "az_trades.json"),
         "mom_ledger": load(DATA / "mom_ledger.json"), "mom_rank": load(DATA / "mom_rank.json"), "mom_live": load(DATA / "mom_live_prices.json"),
         "n500": load(ROOT / "market-data" / "n500_regime.json"), "wheel_state": load(DATA / "wheel_state.json"), "az_wheel": load(DATA / "az_wheel.json"),
         "ledger": load(DATA / "option_ledger.json"), "cc": load(ROOT / "az-live" / "covered_call_signals.json"), "gtt_scan": load(DATA / "gtt_scan.json"),
         "cc_positions": load(DATA / "cc_positions.json"), "value_log": load(DATA / "value_log.json")}
    if not I["signals"] or not I["equity"]:
        print("health: az_live_signals.json or equity_history.json missing: nothing written")
        return 1
    health, vlog = compute(I)
    (DATA / "health.json").write_text(json.dumps(health, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (DATA / "value_log.json").write_text(json.dumps(vlog, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print("AZ health " + health["as_of"] + ": " + " | ".join(f"{h['code']} {h['pill']}" for h in health["strategies"].values()) + f" | value log {len(vlog['rows'])} rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())
