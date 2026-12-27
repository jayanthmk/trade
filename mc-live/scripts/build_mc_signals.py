#!/usr/bin/env python3
"""MC workspace: daily RSI(14), 50 EMA and CMP for the universe, plus the stocks that match the Dashboard filter.

Candles come from the backtester's Daily OHLC Update (the price feed bars, 10 years, one parquet file per stock on the
`backfill-checkpoints` branch of jayanthmk/trade). The branch is cloned / fast-forwarded into a git-ignored
cache folder (data/cache/backtester_checkpoints), or pass --checkpoints <dir> to use a local copy.
Writes data/mc_signals.json:
  stocks  = every universe stock with enough candles: cmp, rsi, ema50, % vs the EMA, last candle date, the two flags
  chart   = last N sessions of candles + 50 EMA, ONLY for the stocks that match (the hover chart)
  levels  = major weekly / monthly support and resistance bands of those stocks (mc_levels.py; dotted lines on the chart)
Match = daily RSI below `rsi_below` (30), OR the close crossed from below to above its 50 EMA within the last
`cross_lookback_sessions` completed sessions and is still above it. Information only: no rule, order or signal reads it.
Own data only: reads nothing from the other workspaces.
"""
import argparse, json, subprocess, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mc_levels

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
IST = timezone(timedelta(hours=5, minutes=30))
REPO = "https://github.com/jayanthmk/trade"
BRANCH = "backfill-checkpoints"


def sync_checkpoints(dest):
    if (dest / ".git").exists():
        subprocess.run(["git", "-C", str(dest), "fetch", "-q", "--depth", "1", "origin", BRANCH], check=True)
        subprocess.run(["git", "-C", str(dest), "reset", "-q", "--hard", "FETCH_HEAD"], check=True)
    else:
        dest.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "-q", "--depth", "1", "--branch", BRANCH, REPO, str(dest)], check=True)
    return dest / "checkpoints" / "raw"


def rsi_wilder(close, n):
    d = close.diff()
    up, dn = d.clip(lower=0), (-d).clip(lower=0)
    au = up.ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    ad = dn.ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    return 100 - 100 / (1 + au / ad.replace(0, float("nan")))


SUP_ABOVE_PCT, SUP_SLACK_PCT, MIN_SCORE_SESSIONS = 3.0, 1.0, 260   # strategy.entry in mc_config.json (user, 2026-12-27)


def entry_score(df, rsi, w):
    """Entry score 0-100 from mc_config.json strategy.entry.score: RSI(14) under 30, price near a MAJOR monthly support
    band (inside it, or at most 3% above its high; 1% slack under its low) and a closing 52-week low (today's close at or
    below the lowest close of the previous 251 sessions). None when the stock has under 260 sessions of candles."""
    if len(df) < MIN_SCORE_SESSIONS:
        return None
    c = float(df["Close"].iloc[-1])
    low52 = c <= float(df["Close"].iloc[-252:-1].min())
    bars = mc_levels.resample(df, "M")
    band = None
    if len(bars) >= 30:
        for r in mc_levels.major(mc_levels.find_levels(bars, c, None, "M"), c, "M"):
            if r["kind"] == "support" and r["lo"] * (1 - SUP_SLACK_PCT / 100) <= c <= r["hi"] * (1 + SUP_ABOVE_PCT / 100):
                band = [r["lo"], r["hi"]]; break
    a, b = rsi < 30, band is not None
    return {"score": int(w["rsi_below_30"] * a + w["near_monthly_support"] * b + w["closing_52w_low"] * low52),
            "s_rsi": bool(a), "s_sup": bool(b), "s_low": bool(low52), "sup_band": band}


def major_levels(df):
    """Major weekly and monthly support / resistance bands (mc_levels.py) as [[level, lo, hi, 'W'|'M'], ...];
    a weekly band within 1% of a monthly one is dropped. Drawn on the hover chart as light dotted lines."""
    cmp_price = float(df["Close"].iloc[-1])
    out = []
    for tf in ("M", "W"):
        bars = mc_levels.resample(df, tf)
        if len(bars) < 30:
            continue
        for r in mc_levels.major(mc_levels.find_levels(bars, cmp_price, None, tf), cmp_price, tf):
            if not any(abs(r["level"] / x[0] - 1) < 0.01 for x in out):
                out.append([r["level"], r["lo"], r["hi"], tf])
    return sorted(out, key=lambda x: -x[0])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--checkpoints", help="local folder with the parquet files (skips the git sync)")
    a = ap.parse_args()
    cfg = json.loads((DATA / "mc_config.json").read_text())
    sg = cfg["signals"]
    wts = cfg["strategy"]["entry"]["score"]
    n_rsi, n_ema, look, nbar = sg["rsi_period"], sg["ema_period"], sg["cross_lookback_sessions"], sg["chart_sessions"]
    raw = Path(a.checkpoints) if a.checkpoints else sync_checkpoints(DATA / "cache" / "backtester_checkpoints")
    uni = json.loads((DATA / "mc_universe.json").read_text())["stocks"]

    out, no_data, charts, levels, dates = [], [], {}, {}, []
    for s in uni:
        suffix = "NS" if s["exchange"] == "NSE" else "BO"
        f = raw / f"{s['symbol']}_{suffix}.parquet"
        if not f.exists():
            no_data.append(s["symbol"]); continue
        df = pd.read_parquet(f, columns=["Open", "High", "Low", "Close"]).dropna()
        if len(df) < n_ema + look + 2:
            no_data.append(s["symbol"]); continue
        c = df["Close"]
        ema = c.ewm(span=n_ema, adjust=False).mean()
        rsi = rsi_wilder(c, n_rsi)
        above = c > ema
        cross_i = None
        for k in range(1, look + 1):           # k = 1 is the latest completed session
            i = len(c) - k
            if above.iloc[i] and not above.iloc[i - 1]:
                cross_i = i
                break
        cross_up = cross_i is not None and bool(above.iloc[-1])
        cross7 = False                          # add rule (strategy.add): crossed up within the last 7 sessions and still above
        for k in range(1, 8):
            i = len(c) - k
            if i >= 1 and above.iloc[i] and not above.iloc[i - 1] and bool(above.iloc[-1]):
                cross7 = True; break
        r = float(rsi.iloc[-1])
        row = {"symbol": s["symbol"], "exchange": s["exchange"], "cmp": round(float(c.iloc[-1]), 2), "rsi": round(r, 1),
               "ema50": round(float(ema.iloc[-1]), 2), "vs_ema_pct": round((float(c.iloc[-1]) / float(ema.iloc[-1]) - 1) * 100, 1),
               "last_date": df.index[-1].strftime("%Y-%m-%d"), "rsi_low": bool(r < sg["rsi_below"]), "cross_up": cross_up, "cross7": cross7,
               "cross_date": df.index[cross_i].strftime("%Y-%m-%d") if cross_up else None}
        row.update(entry_score(df, r, wts) or {"score": None})
        out.append(row); dates.append(row["last_date"])
        if row["rsi_low"] or cross_up:
            d = df.iloc[-nbar:]; e = ema.iloc[-nbar:]
            charts[s["symbol"]] = {"t": [int(x.strftime("%Y%m%d")) for x in d.index], "o": [round(float(v), 2) for v in d["Open"]],
                                   "h": [round(float(v), 2) for v in d["High"]], "l": [round(float(v), 2) for v in d["Low"]],
                                   "c": [round(float(v), 2) for v in d["Close"]], "e": [round(float(v), 2) for v in e]}
            levels[s["symbol"]] = major_levels(df)
    doc = {"generated_at": datetime.now(IST).isoformat(timespec="seconds"), "as_of": max(dates) if dates else None,
           "rules": {"rsi_below": sg["rsi_below"], "ema_period": n_ema, "cross_lookback_sessions": look, "score_weights": wts, "buy_at_score": cfg["strategy"]["entry"]["buy_at_score"]},
           "universe": len(uni), "with_candles": len(out), "no_candles": len(no_data),
           "matches": sum(1 for r in out if r["rsi_low"] or r["cross_up"]), "stocks": out, "chart": charts, "levels": levels}
    (DATA / "mc_signals.json").write_text(json.dumps(doc, separators=(",", ":")))
    m = [r for r in out if r["rsi_low"] or r["cross_up"]]
    print(f"universe {len(uni)} | with candles {len(out)} | no candles yet {len(no_data)} | as of {doc['as_of']}")
    sc = [r["score"] for r in out if r.get("score") is not None]
    print(f"scored {len(sc)}: 100 -> {sum(x == 100 for x in sc)}, 80+ -> {sum(x >= 80 for x in sc)}, 60+ -> {sum(x >= 60 for x in sc)}")
    print(f"matches {len(m)}: RSI<{sg['rsi_below']} {sum(r['rsi_low'] for r in out)}, crossed above 50 EMA (last {look} sessions) {sum(r['cross_up'] for r in out)}")


if __name__ == "__main__":
    sys.exit(main())
