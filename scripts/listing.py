"""Listing lookups for the megaverse skill (user 2026-12-31): is a stock listed on NSE (official equity list) and, if not, on BSE (the user's screener exports).
NSE: https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv (symbol, company name, series, ISIN, listing date), cached in tmp/nse_equity_list.csv for 7 days.
BSE: BSE's live listing API blocks this session, so BSE rows come from market-data/listing_index.json, built from the user's screener exports by scripts/load_sector_map.py
(rows that have a BSE code and no NSE code). A stock in neither is reported as 'not found', never guessed."""
import csv, io, json, time
from pathlib import Path
R = Path(__file__).resolve().parents[1]
NSE_URL = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"
SME_URL = "https://nsearchives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv"      # NSE Emerge (SME platform) stocks
CACHE = R / "tmp" / "nse_equity_list.csv"
SME_CACHE = R / "tmp" / "nse_sme_list.csv"


def _read(url, cache):
    if not cache.exists() or time.time() - cache.stat().st_mtime > 7 * 86400:
        import requests
        r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=30); r.raise_for_status()
        cache.parent.mkdir(parents=True, exist_ok=True); cache.write_bytes(r.content)
    return csv.DictReader(io.StringIO(cache.read_text(encoding="utf-8", errors="replace")))


def nse_listing():
    """{SYMBOL: {name, series, isin, listed, board}} from NSE's main and SME equity lists; {} (reason in nse_listing.error) when they cannot be read."""
    nse_listing.error = None
    out = {}
    try:
        for url, cache, board in ((NSE_URL, CACHE, "main"), (SME_URL, SME_CACHE, "SME")):
            for r in _read(url, cache):
                r = {k.strip(): (v or "").strip() for k, v in r.items() if k}
                out[r["SYMBOL"]] = {"name": r.get("NAME OF COMPANY") or r.get("NAME_OF_COMPANY", ""), "series": r.get("SERIES", ""),
                                    "isin": r.get("ISIN NUMBER") or r.get("ISIN_NUMBER", ""), "listed": r.get("DATE OF LISTING") or r.get("DATE_OF_LISTING", ""), "board": board}
        return out
    except Exception as e:      # offline, blocked or a changed file: fall back to the lists on file
        nse_listing.error = str(e)[:80]
        return out


def bse_only_rows():
    return (json.loads((R / "market-data" / "listing_index.json").read_text()).get("bse_only", [])
            if (R / "market-data" / "listing_index.json").exists() else [])


def squash(t):
    """Lower case letters and digits only, so 'N S D L', 'N.S.D.L' and 'nsdl' compare equal."""
    return "".join(ch for ch in str(t).lower() if ch.isalnum())


def find_nse(token, nse):
    """(symbol, candidates): an NSE symbol as given, else a unique company-name match in NSE's list."""
    t = token.strip()
    if t.upper() in nse:
        return t.upper(), []
    q = squash(t)
    hit = sorted(k for k, v in nse.items() if len(q) >= 3 and q in squash(v["name"]))
    return (hit[0], []) if len(hit) == 1 else (None, hit[:6])


def find_bse(token):
    """BSE-only rows (from the user's exports) matching a BSE code, an ISIN or the company name."""
    t = token.strip(); q = squash(t); out = []
    for r in bse_only_rows():
        if t == str(r.get("bse_code")) or t.upper() == r.get("isin") or (len(q) >= 3 and q in squash(r["name"])):
            out.append(r)
    return out


def bse_bars():
    """{SYMBOL: source} for every BSE-only stock that has price bars: the backtester's `_BO` files without an `_NS` twin ("backtester"), else the repo fallback ("repo")."""
    out = {}
    f = R / "market-data" / "bse_only.json"
    if f.exists():
        out.update({k: "repo" for k in json.loads(f.read_text())})
    raw = R / "tmp" / "backtester_checkpoints" / "checkpoints" / "raw"
    if raw.exists():
        for x in raw.glob("*_BO.parquet"):
            s = x.name[:-len("_BO.parquet")]
            if not (raw / f"{s}_NS.parquet").exists():
                out[s] = "backtester"
    return out
