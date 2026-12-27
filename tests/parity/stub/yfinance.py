"""Offline stand-in for yfinance (parity harness): replays the daily bars frozen in tests/parity/yf_bars.json.gz."""
import gzip, json, os

import pandas as pd

_BARS = None
_FIELDS = ["Open", "High", "Low", "Close", "Adj Close", "Volume"]


def _load():
    global _BARS
    if _BARS is None:
        p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "yf_bars.json.gz")
        with gzip.open(p, "rt") as f:
            _BARS = json.load(f)
    return _BARS


def _frame(sym):
    b = _load().get(sym)
    if not b:
        return None
    df = pd.DataFrame({k: b[k] for k in _FIELDS}, index=pd.to_datetime(b["index"]))
    df.index.name = "Date"
    return df


def download(tickers, **kw):
    one = isinstance(tickers, str)
    syms = [tickers] if one else list(tickers)
    frames = {s: _frame(s) for s in syms}
    frames = {s: f for s, f in frames.items() if f is not None}
    if not frames:
        return pd.DataFrame()
    if one or kw.get("group_by") != "ticker":
        return next(iter(frames.values()))
    idx = sorted(set().union(*[f.index for f in frames.values()]))
    return pd.concat({s: f.reindex(idx) for s, f in frames.items()}, axis=1)
