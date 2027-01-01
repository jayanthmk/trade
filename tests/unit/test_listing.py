"""Listing helpers for the megaverse skill, offline (run: python tests/unit/test_listing.py)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import listing as L  # noqa: E402


def main():
    nse = {"RELIANCE": {"name": "Reliance Industries Limited"}, "SCPL": {"name": "Sheetal Cool Products Limited"}, "BAJAJ-AUTO": {"name": "Bajaj Auto Limited"}, "BAJAJFINSV": {"name": "Bajaj Finserv Limited"}}
    assert L.squash("N.S.D.L") == L.squash("n s d l") == "nsdl"
    assert L.find_nse("reliance", nse) == ("RELIANCE", []) and L.find_nse("Sheetal Cool", nse) == ("SCPL", [])
    s, c = L.find_nse("bajaj", nse); assert s is None and c == ["BAJAJ-AUTO", "BAJAJFINSV"], (s, c)
    assert L.find_nse("xx", nse) == (None, [])                       # under 3 characters never matches a name
    L.bse_only_rows = lambda: [{"name": "N S D L", "bse_code": "544467", "isin": "INE0X", "cap_cr": 1.0, "industry": ""}, {"name": "Altius Telecom", "bse_code": "543225", "isin": "INE1", "cap_cr": 2.0, "industry": ""}]
    assert [r["bse_code"] for r in L.find_bse("nsdl")] == ["544467"] and [r["bse_code"] for r in L.find_bse("543225")] == ["543225"]
    assert [r["bse_code"] for r in L.find_bse("INE1")] == ["543225"] and L.find_bse("nothing here") == []
    print("listing: all checks passed")


if __name__ == "__main__":
    main()
