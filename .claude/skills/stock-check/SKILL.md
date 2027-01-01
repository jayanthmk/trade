---
name: stock-check
description: Megaverse membership check and add (user 2026-12-31) - the user gives a list of stocks (symbols or company names); says for each whether it is already in the AZ, ND or MC momentum portfolio, and for a stock in none suggests the portfolio by market cap (F&O = AZ, Rs 10,000 Cr and above = ND, Rs 500 to 10,000 Cr = MC, under Rs 500 Cr = none) and, on the user's yes, adds it to the ND or MC list. Read-only until the user says add. Use when the user says "stock-check", "/stock-check", "is X in megaverse", "check these stocks", "add these to megaverse".
---

# stock-check - is it in the megaverse, and where should it go

The megaverse is the three core momentum portfolios (rules: `docs/rules/momentum.md` > "Megaverse and the three core portfolios"): **AZ** = current Nifty F&O only; **ND** = the user's static list, normally market cap Rs 10,000 Cr and above and not F&O; **MC** = the user's static list, normally Rs 500 to 10,000 Cr. No stock sits in two. This skill reads the lists and edits only the ND and MC list files, only on the user's word. It places no order and calls no broker.

## Steps
1. **Read the list.** The user gives stocks as NSE symbols or company names, optionally with a market cap (`SYM:CAP`) or a pasted screener row. Note any cap or Industry Group they give.
2. **Check.** `python scripts/megaverse_check.py <tokens...>` (a symbol, a company name, a BSE code or an ISIN; a name is matched to one symbol, several matches come back as "did you mean", ask which). Report one table, a Stock column first, no ids: `Stock | Listing | In megaverse | Cap Rs Cr | Suggest`. **Already in a portfolio: say which and stop for that stock.**
   **Listing (user 2026-12-31):** the stock is first looked up in NSE's official equity lists (main board and SME, `scripts/listing.py`, cached for 7 days). **If it is not on NSE, check BSE:** BSE's live listing API blocks this session, so the BSE check reads the BSE-only rows in the user's screener exports (`market-data/listing_index.json`, refreshed by `python scripts/load_sector_map.py <csv...>`). **BSE-only stocks can be ranked (user 2026-12-31):** the backtester already keeps daily bars for BSE-only stocks (`<SYMBOL>_BO` price files; the check shows "BSE only, bars from the backtester"), and the ranking reads them like any other stock with the flag "BSE only: no NSE series, ASM or GSM check". A BSE-only row from the user's exports with no bars yet: ask for its BSE trading symbol, then `python scripts/fetch_bse_bars.py SYMBOL:BSECODE` fetches the bars into `market-data/bse_bars/` (the fallback), and it is placed by cap like any other stock. Found only as a screener row with no symbol = "BSE only (code N)": ask for the symbol. Found nowhere = "not found": say BSE's live listing is blocked here and ask for the BSE code or a screener row. Never guess a listing. An NSE stock that is not plain EQ (SME, BE) is flagged.
3. **Caps.** A stock in none needs a market cap to be placed. Caps on file come from the user's screener exports and the last feed build; the feed's cap lookup is unauthorised and BSE's API blocks this session, so for a `?` cap ask the user for the cap (Rs Cr) or a screener row. Never guess a cap, never place a stock without one.
4. **Suggest.** F&O member: AZ (it joins when the F&O list is downloaded each month; this skill does not edit AZ). Else Rs 10,000 Cr and above: ND; Rs 500 to 10,000 Cr: MC; under Rs 500 Cr: none. Show the plan with `python scripts/megaverse_add.py SYM:CAP[:INDUSTRY GROUP] ...` (no `--apply`: it prints what it would do and refuses anything already in a portfolio or outside a band). End with ONE question: add which (default: all suggested)?
5. **Add, only on the user's yes.** `python scripts/megaverse_add.py SYM:CAP[:INDUSTRY GROUP] ... --apply` (writes the symbol, cap and industry into `nd-live/data/nd_static_universe.json` or `mc-live/data/mc_static_universe.json` and the industry into `market-data/sector_map.json`). The Industry Group comes from the user's screener row; without it the older sector sources apply: say so. A stock with no price file in the backtester is listed but not ranked: say so. Outside a band, `--force` only when the user insists (`--to nd|mc`).
6. **After an add.** Say the stock is ranked at the next `/mom-rank` run (offer it, do not run it unasked) and that the list edit waits for the user's "push". Report: `Stock | Portfolio | Cap | Status` and one `Next step:` line.

## Rules
- Read-only until the user says add; one yes per batch; a change to the plan re-confirms.
- Never move a stock between portfolios or remove one here (the lists change only when the user hands over a new file or names the change).
- Never add an F&O stock to ND or MC (it belongs to AZ), never create an overlap, never add a stock with no price bars (`megaverse_add.py` refuses all three; a BSE-only stock needs bars from the backtester or `fetch_bse_bars.py`).
- The band figures are the user's ("normally"): a stock outside the band is flagged, not silently placed.

<!-- shared:output-rules -->
## Output rules
Follow `CLAUDE.md` > "Output rules" (tables only, Stock column first, no ids, compact confirm tickets, one-line result after an action, `Your actions` block for operational replies, one `Next step:` line).
<!-- /shared:output-rules -->
