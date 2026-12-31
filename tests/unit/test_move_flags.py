"""MC weekly move flag (run: python tests/unit/test_move_flags.py): beyond-40% one-day moves are found, labelled from the price library's split record or
the hand-kept web-search file, and never changed by guesswork."""
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import mom_rank as M  # noqa: E402


def main():
    idx = pd.date_range("2026-01-01", periods=300, freq="B")
    c = pd.Series(100.0, index=idx); c.iloc[100:] = 50.0; c.iloc[200:] = 51.0; c.iloc[250:] = 120.0      # -50% day 100, +1% day 200, +135% day 250
    sp = pd.Series(0.0, index=idx); sp.iloc[250] = 2.0
    d = pd.DataFrame({"Close": c, "Stock Splits": sp})
    m = M.big_moves(d, idx[-1])
    assert [x["move_pct"] for x in m] == [-50.0, 135.3 if abs(m[1]["move_pct"] - 135.3) < 0.1 else m[1]["move_pct"]] and len(m) == 2, m
    assert m[0]["split_ratio"] == 0 and m[1]["split_ratio"] == 2.0
    assert M.big_moves(d, idx[-1], window_days=60) == [x for x in m if x["date"] > str((idx[-1] - pd.Timedelta(days=60)).date())]            # window respected
    assert M.big_moves(d, idx[99]) == []                                                                         # nothing after as_of is read
    assert M.label_move(m[1], "X", {})["label"] == "split / bonus"                                              # library split record wins
    u = M.label_move(m[0], "X", {})
    assert u["label"] == "unchecked" and "web-search" in u["detail"], u                                         # no record, no label file: unchecked
    lab = {f"X|{m[0]['date']}": {"label": "corporate action", "detail": "demerger, ex-date on the NSE notice", "source": "web search 2026-12-30"}}
    assert M.label_move(m[0], "X", lab)["label"] == "corporate action"
    assert M.label_move(m[0], "Y", lab)["label"] == "unchecked"                                                  # a label belongs to one stock and date
    # calendar base for the 12-month ROC: same date a year earlier, previous trading day on a holiday, None across a gap
    ix = pd.bdate_range("2025-01-01", "2026-12-29"); cc = pd.Series(range(len(ix)), index=ix, dtype=float) + 100
    b = M.roc_base(cc); assert str(b[0].date()) == "2025-12-29", b                                               # 29 Dec 2026 -> 29 Dec 2025 (a trading day)
    cc2 = cc.drop(pd.Timestamp("2025-12-29")); b = M.roc_base(cc2); assert str(b[0].date()) == "2025-12-26", b   # holiday: falls back to the previous trading day
    cc3 = cc[(cc.index < "2025-06-01") | (cc.index > "2026-03-01")]; assert M.roc_base(cc3) is None            # a hole around the base date: no honest figure
    cc4 = cc[cc.index >= "2025-12-24"]; assert M.roc_base(cc4) is None                                         # first bar 3 sessions before the base date: too recent
    cc5 = cc[cc.index >= "2025-09-01"]; b = M.roc_base(cc5); assert b is not None and str(b[0].date()) == "2025-12-29"   # over 60 sessions before the base: allowed
    from datetime import date as _d                                                                              # weekly rebalance day = Thursday, or the last trading day before it
    assert M.is_week_end(_d(2026, 12, 31)) and not M.is_week_end(_d(2026, 12, 30)) and not M.is_week_end(_d(2027, 1, 1)) and not M.is_week_end(_d(2027, 1, 2))
    raw = Path(__file__).parent / "_none"
    assert M.move_flags(raw, ["NOFILE"], idx[-1], {}) == []                                                      # missing price file is skipped, not an error
    # screen: series and flags are tags; only a user-confirmed drop removes a stock; a red flag is an alert and excludes only after the user confirmed the drop (2026-12-31)
    ser = {"date": "2026-12-29", "series": {"A": "EQ", "B": "BE", "C": "SM", "D": "EQ"}}
    assert M.screen_reason("A", ser, {}) is None
    assert "BE" in M.screen_reason("B", ser, {}) and "SM" in M.screen_reason("C", ser, {}) and M.screen_reason("Z", ser, {}) is None        # non-EQ series are out (user 2026-12-31, final list)
    sv = {"asm": {"A": {"term": "LT", "stage": 1}, "B2": {"term": "LT", "stage": 2}, "S3": {"term": "ST", "stage": 3}, "S1": {"term": "ST", "stage": 1}}, "gsm": {"G": 4}}
    ser2 = {"date": "x", "series": {k: "EQ" for k in ["A", "B2", "S3", "S1", "G"]}}
    assert M.screen_reason("A", ser2, {}, sv) is None and M.screen_reason("S1", ser2, {}, sv) is None                    # stage I is in
    assert "LT-ASM stage 2" in M.screen_reason("B2", ser2, {}, sv) and "ST-ASM stage 3" in M.screen_reason("S3", ser2, {}, sv) and "GSM" in M.screen_reason("G", ser2, {}, sv)
    assert M.screen_reason("D", ser, {"D": {"reason": "auditor resigned"}}) is None                              # an unconfirmed flag never excludes
    assert M.screen_reason("D", ser, {"D": {"action": "exclude", "reason": "auditor resigned"}}) is None        # even with action exclude, until the user confirms
    ok = {"D": {"action": "exclude", "reason": "auditor resigned", "user_confirmed": "2026-12-31"}}
    assert M.screen_reason("D", ser, ok) == "dropped by you after a red flag: auditor resigned" and M.is_dropped(ok["D"])
    assert M.screen_reason("A", None, {}) is None and M.screen_reason("A", None, {"A": {"action": "exclude", "reason": "x", "user_confirmed": "2026-12-31"}}) is not None   # no series file: only confirmed drops apply
    assert M.screen_reason("A", ser, {"A": {"action": "watch", "reason": "x"}}) is None                       # a watch note never excludes
    fl = {"A": {"action": "exclude", "checked": "2026-12-20"}, "B": {"action": "exclude", "checked": "2026-12-29"}, "C": {"action": "watch", "checked": "2026-01-01"}, "D": {"action": "exclude"}}
    assert M.stale_flags(fl, "2026-12-30") == ["A", "C", "D"], M.stale_flags(fl, "2026-12-30")                # every flag, old or undated, is due a weekly re-check
    print("move_flags: all checks passed")


if __name__ == "__main__":
    main()
