"""ND stop rule (nd-live/scripts/stop_rules.py, user 2027-01-01): no stop or target on a short call; the put rules are AZ's. Offline."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "nd-live" / "scripts"))
import stop_rules as sr   # noqa: E402

E = "2027-01-25"


def leg(side, typ, strike, qty=100):
    return {"symbol": "XXX", "expiry": E, "type": typ, "side": side, "strike": float(strike), "qty": qty}


master = {"XXX": {"strikes": {E: {"PE": [80.0, 85.0, 90.0, 95.0, 100.0, 105.0, 110.0], "CE": [100.0, 105.0, 110.0]}}}}


def p(legs, i=0):
    return sr.plan(legs[i], legs, master)


assert p([leg("SHORT", "CE", 105)]) == "none"                                            # a naked short call
assert p([leg("SHORT", "CE", 105), leg("LONG", "CE", 110)]) == "none"                    # a call spread
assert p([leg("SHORT", "PE", 100)]) == "stop+target"                                      # a naked put: 3x stop and the target
assert p([leg("SHORT", "PE", 100), leg("LONG", "PE", 90)]) == "none"                      # hedge 2 listed strikes below
assert p([leg("SHORT", "PE", 100), leg("LONG", "PE", 85)]) == "stop"                      # hedge 3 strikes below: stop only
assert p([leg("SHORT", "PE", 100), leg("LONG", "PE", 110)]) == "none"                     # debit spread, long put above
assert p([leg("SHORT", "PE", 100), leg("LONG", "PE", 90, qty=50)]) == "stop+target"        # half hedged: not covered
assert sr.plan(leg("SHORT", "PE", 100), [leg("SHORT", "PE", 100), leg("LONG", "PE", 90)], {}) == "stop"   # no strike list: not near, the stop stays
assert not sr.takes_stop("none") and sr.takes_stop("stop") and sr.takes_stop("stop+target")
print("nd stop rules tests pass")
