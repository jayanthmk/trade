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


# ---- fund lookup in the AMFI daily file (pure, no network) ----
import re

_OTHER_OPTION = re.compile(r"idcw|dividend|payout|bonus|segregated|etf", re.I)


def parse_amfi(text):
    """Rows of the AMFI NAV file as dicts: code, isin, name (name;plan;option joined with ' | '), nav, date. Header and fund-house lines are skipped."""
    rows = []
    for line in text.split("\n"):
        p = line.strip().split(";")
        if len(p) >= 6 and p[0].isdigit():
            try:
                nav = float(p[-2])
            except ValueError:
                continue
            rows.append({"code": int(p[0]), "isin": p[1], "name": " | ".join(x.strip() for x in p[3:-2]), "nav": nav, "date": p[-1].strip()})
    return rows


def is_direct_growth(name):
    return bool(re.search(r"direct", name, re.I) and re.search(r"growth", name, re.I) and not _OTHER_OPTION.search(name))


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


def search(rows, query, direct_growth=True):
    """Rows whose name contains every word of the query (spaces and punctuation ignored: 'multiasset' finds 'Multi Asset'); Direct plan, Growth option only by default."""
    words = [_norm(w) for w in query.split() if _norm(w)]
    out = []
    for r in rows:
        n = _norm(r["name"].split(" | ")[0])
        if words and all(w in n for w in words) and (not direct_growth or is_direct_growth(r["name"])):
            out.append(r)
    return out


def short_name(name):
    """A short display name from a scheme name: drops 'Fund' and the plan / option parts."""
    base = name.split(" | ")[0]
    base = re.sub(r"\b(Mutual\s+)?Fund\b|\bDirect\b|\bPlan\b|\bGrowth\b|\bOption\b", "", base, flags=re.I)
    return re.sub(r"\s+", " ", base).strip(" -")
