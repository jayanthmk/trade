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


def wheel_plan(held, lot, price, depth, bands, den=10, avg_cost=None, add_rs=5000, allow_exit=True, allow_add=True, buy_rs=None):
    """Weekly action for a wheel stock -> dict(status, parts, den, shares, rs, to_lot, pl_abs, pl_pct). depth is None when the close is NOT below the 50-day EMA.
    status: no_lot | exit | full | buy | add | wait. User 2026-12-31:
      exit  = below the EMA and the held shares are in profit (close above the average cost): sell the shares (overrides 'shares are never sold'; close any open call first);
      buy   = more than 5% below the EMA: 1/10 of one lot (unchanged); add = at or above the EMA: about Rs add_rs of shares, rounded UP to whole shares (min 1);
      IC (user 2026-12-31): buy_rs set = the more-than-5%-below buy is about Rs buy_rs of shares rounded UP (min 1) instead of 1/10 of a lot;
      both capped at the shares still missing to one lot; none once a full lot is held (the covered-call stage); no_lot = no F&O lot, hold only."""
    pl_abs = pl_pct = None
    if held and avg_cost:
        pl_abs = round((price - avg_cost) * held, 2)
        pl_pct = round((price / avg_cost - 1) * 100, 2)
    base = {"den": den, "pl_abs": pl_abs, "pl_pct": pl_pct}
    if not lot:
        return {**base, "status": "no_lot", "parts": 0, "shares": 0, "rs": 0, "to_lot": None}
    if allow_exit and depth is not None and held and pl_abs is not None and pl_abs > 0:   # IC runs the dividend wheel and keeps selling calls and puts by hand: rules.json wheel_exit_enabled / wheel_add_enabled are false there
        return {**base, "status": "exit", "parts": 0, "shares": held, "rs": round(held * price, 2), "to_lot": max(0, lot - held)}
    to_lot = max(0, lot - (held or 0))
    if to_lot == 0:
        return {**base, "status": "full", "parts": 0, "shares": 0, "rs": 0, "to_lot": 0}
    if depth is None and not allow_add:
        return {**base, "status": "wait", "parts": 0, "shares": 0, "rs": 0, "to_lot": to_lot}
    if depth is None:
        shares = min(to_lot, max(1, math.ceil(add_rs / price)))
        return {**base, "status": "add", "parts": 0, "shares": shares, "rs": round(shares * price, 2), "to_lot": to_lot}
    parts = wheel_parts(depth, bands)
    if parts == 0:
        return {**base, "status": "wait", "parts": 0, "shares": 0, "rs": 0, "to_lot": to_lot}
    shares = min(to_lot, max(1, math.ceil(buy_rs / price) if buy_rs else math.floor(lot * parts / den)))
    return {**base, "status": "buy", "buy_rs": buy_rs, "parts": parts, "shares": shares, "rs": round(shares * price, 2), "to_lot": to_lot}
