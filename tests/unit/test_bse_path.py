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
