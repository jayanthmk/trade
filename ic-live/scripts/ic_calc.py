"""IC calculations (pure functions, no network): 50-day EMA of daily closes, the ETF weekend buy amount and the wheel weekly buy size.

User 2026-12-30. Two kinds of stock, both flagged when the latest close is strictly below its 50-day EMA (depth = (1 - close / EMA) x 100, not rounded):
 - the two long-term ETFs (NIFTYIETF, GOLDBEES): a rupee amount by depth (same tiers as the MF workspace; boundaries belong to the lower tier);
 - every other dividend stock (wheel): a fraction of ONE F&O lot per week by depth (twentieths from 2026-12-31: 5% = 1/20, 7.5% = 2/20 ... 20% = 7/20, 22.5% or more = 8/20; a depth between two steps takes the lower one),
   whole shares rounded down, at least 1, never more than the shares still missing to one full lot; no buy once a full lot is held.
EMA seed = plain average of the first n closes, then the recursive EMA (the same convention as the MF and NF workspaces; each workspace keeps its own copy).
"""
import math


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


def state(closes, emas):
    """(ema, depth_pct, below, days_below); depth_pct = (1 - close / ema) x 100 (positive = below the EMA)."""
    if not closes or emas[-1] is None:
        return None, None, False, 0
    e, c = emas[-1], closes[-1]
    days = 0
    for v, x in zip(reversed(closes), reversed(emas)):
        if x is None or not v < x:
            break
        days += 1
    return e, (1 - c / e) * 100, c < e, days


def etf_buy_rs(depth, tiers):
    """Rupees for an ETF below its EMA. tiers = [{max_below_pct, amount_rs}], last has max_below_pct None. None when not below."""
    if depth is None or depth <= 0:
        return None
    for t in tiers:
        if t["max_below_pct"] is None or depth <= t["max_below_pct"]:
            return t["amount_rs"]
    return tiers[-1]["amount_rs"]


def wheel_parts(depth, bands):
    """Parts of a lot for a depth. bands = [{from_pct, parts}] ascending; the highest band whose from_pct is STRICTLY exceeded wins (user 2026-12-31: more than 5% below the EMA), 0 otherwise."""
    t = 0
    if depth is None:
        return 0
    for b in bands:
        if depth > b["from_pct"]:
            t = b["parts"]
    return t


def wheel_plan(held, lot, price, depth, bands, den=10):
    """Weekly buy for a wheel stock -> dict(status, parts, den, shares, rs, to_lot); parts/den of ONE lot (flat 1/10 from 2026-12-31). status: no_lot | full | wait | buy."""
    if not lot:
        return {"status": "no_lot", "parts": 0, "den": den, "shares": 0, "rs": 0, "to_lot": None}
    to_lot = max(0, lot - (held or 0))
    if to_lot == 0:
        return {"status": "full", "parts": 0, "den": den, "shares": 0, "rs": 0, "to_lot": 0}
    parts = wheel_parts(depth, bands)
    if parts == 0:
        return {"status": "wait", "parts": 0, "den": den, "shares": 0, "rs": 0, "to_lot": to_lot}
    shares = min(to_lot, max(1, math.floor(lot * parts / den)))
    return {"status": "buy", "parts": parts, "den": den, "shares": shares, "rs": round(shares * price, 2), "to_lot": to_lot}
