"""MF calculations (pure functions, no network): the 50-day EMA of a fund's daily NAV and the alert state.

EMA: the first value is the simple average of the first n NAVs (index n-1), then ema = nav * k + prev * (1 - k) with k = 2 / (n + 1),
the same seed TradingView uses. Before index n-1 there is no EMA (None). A fund with fewer than n NAV days has no EMA and no alert.
Alert: the LATEST NAV is strictly below its EMA. days_below counts the consecutive latest NAV days below the EMA.
"""


def ema(values, n):
    out = [None] * len(values)
    if len(values) < n:
        return out
    prev = sum(values[:n]) / n
    out[n - 1] = prev
    k = 2.0 / (n + 1)
    for i in range(n, len(values)):
        prev = values[i] * k + prev * (1 - k)
        out[i] = prev
    return out


def state(navs, emas):
    """Latest state: (ema, pct_vs_ema, below, days_below). pct is (nav / ema - 1) * 100."""
    if not navs or emas[-1] is None:
        return None, None, False, 0
    e, nav = emas[-1], navs[-1]
    days = 0
    for v, x in zip(reversed(navs), reversed(emas)):
        if x is None or not v < x:
            break
        days += 1
    return e, (nav / e - 1) * 100, nav < e, days
