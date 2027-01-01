"""Which protective orders an ND short option leg takes (user 2027-01-01: no stop or target on any short call; the put rules are AZ's).

  CE short                                                    -> "none"   (alert only: Fix tab 'Call near strike', CMP within 5% of the strike)
  PE short, covering long put at a HIGHER strike (debit)       -> "none"   (the loss is capped by the long leg; any distance)
  PE short, covering long put within 2 LISTED strikes below    -> "none"   (counted in data/nfo_options.json)
  PE short, covered by a long put further out (credit side)    -> "stop"   (buy stop 3x the sold price, no profit target)
  PE short, naked                                              -> "stop+target" (3x stop and the profit target)
A leg is covered when long legs of the same stock, expiry and type at a different strike hold at least the group's short quantity.
No strike list for the stock = "not near" (the stop stays required). Own copy per broker (ND and AZ share no code).
"""
NEAR_STRIKES = 2


def _group(l, legs):
    grp = [x for x in legs if x["symbol"] == l["symbol"] and x["expiry"] == l["expiry"] and x["type"] == l["type"]]
    return grp, [x for x in grp if x["side"] == "SHORT"]


def is_covered(l, legs):
    grp, shorts = _group(l, legs)
    longs = [x for x in grp if x["side"] == "LONG" and any(x["strike"] != s["strike"] for s in shorts)]
    return bool(shorts) and sum(x["qty"] for x in longs) >= sum(x["qty"] for x in shorts)


def plan(l, legs, master=None, near=NEAR_STRIKES):
    """'none', 'stop' or 'stop+target' for a SHORT leg `l` (dict with symbol, expiry, type, strike, qty, side) among `legs`."""
    if l["type"] == "CE":
        return "none"
    grp, shorts = _group(l, legs)
    sq = sum(x["qty"] for x in shorts)
    if shorts and sum(x["qty"] for x in grp if x["side"] == "LONG" and x["strike"] > l["strike"]) >= sq:
        return "none"
    ks = ((((master or {}).get(l["symbol"]) or {}).get("strikes") or {}).get(l["expiry"]) or {}).get(l["type"]) or []
    if l["strike"] in ks:
        i = ks.index(l["strike"])
        close = [x for x in grp if x["side"] == "LONG" and x["strike"] != l["strike"] and x["strike"] in ks and abs(ks.index(x["strike"]) - i) <= near]
        if shorts and sum(x["qty"] for x in close) >= sq:
            return "none"
    return "stop" if is_covered(l, legs) else "stop+target"


def takes_stop(p):
    return p in ("stop", "stop+target")
