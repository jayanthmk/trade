"""BSE-only stocks (user 2026-12-31): the bar resolver, the flag text and the registry. Offline."""
import sys, tempfile, json
from pathlib import Path
R = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(R / "scripts"))
import mom_rank as M          # noqa: E402
import pandas as pd           # noqa: E402

tmp = Path(tempfile.mkdtemp()); old = M.BSE_DIR; M.BSE_DIR = tmp
try:
    assert M.price_file(tmp / "raw", "ZZTEST") is None
    (tmp / "ZZTEST_BO.parquet").write_bytes(b"x")
    assert M.price_file(tmp / "raw", "ZZTEST") == tmp / "ZZTEST_BO.parquet", "BSE file is found when no NSE file exists"
    (tmp / "raw").mkdir(); (tmp / "raw" / "ZZTEST_NS.parquet").write_bytes(b"x")
    assert M.price_file(tmp / "raw", "ZZTEST") == tmp / "raw" / "ZZTEST_NS.parquet", "the NSE file wins"
finally:
    M.BSE_DIR = old
reg = M.bse_only()
assert isinstance(reg, set)
if reg:
    s = sorted(reg)[0]
    fl = M.common_flags(s, 5.0, 1e6, 1.0, 20000, {"date": "2026-12-31", "series": {}}, {"asm": {}, "gsm": {}}, False, None, "")
    assert fl == ["BSE only: no NSE series, ASM or GSM check"], fl        # no false "no NSE trade" and no series / ASM check
fl = M.common_flags("RELIANCE", 5.0, 1e6, 1.0, 20000, {"date": "2026-12-31", "series": {}}, {"asm": {}, "gsm": {}}, False, None, "")
assert fl == ["no NSE trade on 2026-12-31"], "an NSE stock keeps the NSE checks"
print("bse path: ok")

# zero-volume base date (user 2026-12-31): the row carries base_vol, 0 means the base close is a stale quote
import numpy as np
idx = pd.bdate_range("2025-06-02", "2026-12-31")
def mk(base_vol):
    d = pd.DataFrame({"Close": 100.0 + np.arange(len(idx)) * 0.1, "Volume": 1000}, index=idx)
    r, _ = None, None
    f = tmp / "t.parquet"
    base = pd.Timestamp("2026-12-31") - pd.DateOffset(years=1)
    d.loc[d.index <= base, "Volume"] = base_vol
    d.to_parquet(f)
    return M.score_roc(f, pd.Timestamp("2026-12-31"))[0]
assert mk(0)["base_vol"] == 0, "no volume on the base date is reported as 0"
assert mk(1000)["base_vol"] == 1000, "a traded base date is not flagged"
print("base-volume flag: ok")
