"""Pure functions for the NF workspace (user 2026-12-30): Nifty daily close against the 10, 20, 50, 100 and 200 EMA.

Hedge ladder: one tranche (1/5 of the position) of Nifty call options is sold when the close crosses BELOW an EMA and closed when it crosses back ABOVE the same EMA,
so the open tranches at any time = the number of EMAs the latest close is below. No I/O here; refresh_nf.py does the fetching and writing.
"""


def ema(values, n):
    """Standard recursive EMA, alpha 2/(n+1), seeded with the plain average of the first n values; None before index n-1."""
    out = [None] * len(values)
    if len(values) < n:
        return out
    k = 2.0 / (n + 1)
    e = sum(values[:n]) / n
    out[n - 1] = e
    for i in range(n, len(values)):
        e = values[i] * k + e * (1 - k)
        out[i] = e
    return out


def below(close, e):
    """Strictly below the EMA = below; equal counts as above; no EMA yet = not below."""
    return e is not None and close < e


def open_count(close, emas_at):
    """Open tranches on one session: how many EMAs the close is below. emas_at = the EMA values of that session."""
    return sum(1 for e in emas_at if below(close, e))


def crosses(dates, closes, series):
    """Every cross of the close through each EMA. series = {n: [ema values]}. Returns events oldest first:
    {date, ema, dir ('down' = close crossed below, sell a tranche; 'up' = crossed back above, close it), close, ema_value}."""
    ev = []
    for n, s in series.items():
        for i in range(1, len(closes)):
            if s[i] is None or s[i - 1] is None:
                continue
            was, now = below(closes[i - 1], s[i - 1]), below(closes[i], s[i])
            if now and not was:
                ev.append({"date": dates[i], "ema": n, "dir": "down", "close": closes[i], "ema_value": s[i]})
            elif was and not now:
                ev.append({"date": dates[i], "ema": n, "dir": "up", "close": closes[i], "ema_value": s[i]})
    ev.sort(key=lambda x: (x["date"], x["ema"]))
    return ev
