---
name: mom-rank
description: Momentum ranking for the AZ, ND and MC sleeves (user, 2026-12-28; MC switched to a weekly 12-month ROC ranking 2026-12-29 via --rule roc) - ranks each sleeve's own universe by the average of the 3, 6 and 12 month RSI, shows the top 20, the sell list (rank below 40) and the buy list against the stocks the user holds, from the backtester's price bars. Information only: places nothing and reads no broker. Use when the user says "mom rank", "/mom-rank", "momentum ranking", "month-end ranking", "rebalance list", or asks what to buy or sell in the momentum sleeves.
---

# mom-rank - monthly momentum ranking (information only)

Runs `scripts/mom_rank.py`. It reads the backtester's price bars (one file per stock) and the NSE index lists; it calls no broker connector, places no order and changes no signal, guardrail or page. The user trades the list by hand.

## The rule (one rule set for all three sleeves, only the universe differs)
| Part | Rule |
|---|---|
| Score | Average of standard Wilder RSI (same numbers as TradingView and TA-Lib: first average = plain mean of the first n changes; fixed 2026-12-30) over 63, 126 and 252 sessions (about 3, 6 and 12 months), daily closes, **504 closes needed** (user 2026-12-29: about two years; a younger stock's smoothed RSI is dominated by its listing-month run, e.g. NSDL scored 93 on 12 months while down 30%) |
| Rank date | The last trading day of each month. Orders by hand at the next session's close |
| Hold | Top 20, equal weight, whole shares |
| Sell | A holding whose rank is below 40 |
| Buy | Each empty slot gets the best-ranked stock not held |
| Liquidity (user 2026-12-29) | Rank everyone, then skip any stock under Rs 1 Cr a day (60-session median of close x volume). The buy list and the sell-below-40 test count liquid stocks only, so an illiquid holding is sold. The page greys skipped rows. |
| Not used | No stops, no market filter, no 200 EMA filter |

| Sleeve | Universe |
|---|---|
| AZ | Nifty F&O (`az-live/data/fno_universe.json`) |
| ND | Nifty 500 less F&O |
| MC | Everything else (user 2026-12-29): every stock in the price files that is not F&O, not in the Nifty 500 and not an ETF (about 2,000 stocks, about 900 liquid enough) |

**MC runs a different rule from 2026-12-29 (user, step by step): weekly 12-month ROC.** `python scripts/mom_rank.py --broker mc --rule roc [--checkpoints <dir>]` writes `mc-live/data/mom_rank_roc.json` (the MC Momentum tab reads it; `--broker all` and the monthly RSI file are unchanged for AZ and ND). Universe: NSE stocks of Rs 1,000 Cr and above (overlaps AZ and ND), Rs 1 Cr a day, 504 closes. Score = close / close 252 sessions earlier - 1. Rank on the last trading day of each week (`week_end` in the file); sell a holding ranked below 40, refill from the top 20; sell and buy orders are placed by hand over the weekend as AMO for Monday's open. 5% slots of the sleeve's value. The Nifty 500 200 EMA is an alert only (`scripts/n500_regime.py`). `/mc-refresh` step 3b3 runs it. On a non-week-end day say "interim look, no trades due". The MC rows of the report show `Rank | Stock | ROC 12m | Close | Held` instead of the RSI columns. Detail: CLAUDE.md > Momentum sleeves > MC weekly ROC.

No stock is in two universes. Backtests with the liquidity rule and the 504-close rule (30 Nov 2018 to Dec 2026): AZ 34.8% on today's list / 27.8% point in time, ND 37.6% / 21.3%, MC 23.0% / 28.6%; drawdowns 34 to 46% (under the older 253-close rule from Dec 2017 they were 37 to 57%). The list views have hindsight (ND flattered, MC understated because stocks that later joined the Nifty 500 are outside it), the point-in-time views are proxies by traded value: plan on a range, roughly AZ 25%, ND 15 to 20%, MC 14 to 20%, with drawdowns of 40 to 55%. Say so if the user asks what to expect; never quote the backtest figures as a forecast.

## Steps
1. **Prep.** `git status`, `git pull --ff-only`. Stop if the tree has unrelated uncommitted changes.
2. **Lists.** On a month-end run (and whenever `market-data/mom_lists.json` is older than the current month): `python scripts/mom_rank.py --refresh-lists` (downloads the Nifty 500 and Microcap 250 from the NSE archive and keeps a snapshot of the F&O list for the backtests only). **The ranking itself reads the live F&O list from `az-live/data/fno_universe.json` (user 2026-12-29: one source, no stale copy) and REFUSES to run when that list is from an earlier month than today:** the first `/az-refresh` of each month downloads it, so on the month-end run do that first. A failed list download keeps the old snapshot: say so and continue.
3. **Rank.** `python scripts/mom_rank.py --broker all` (add `--checkpoints <dir>` for a local copy of the bars; the first run clones the `backfill-checkpoints` branch into `tmp/`). It writes `az-live/data/mom_rank.json`, `nd-live/data/mom_rank.json` and `mc-live/data/mom_rank.json` and prints one table set per sleeve. **Compounding slots (user 2026-12-29):** the slot is the sleeve's value now (deposits + realised profit + open profit, from `<broker>-live/data/mom_ledger.json`) divided by 20, not a fixed 5% of the starting capital; before the first buy it is the starting capital. Fresh money: `python scripts/mom_rank.py --broker <az|nd|mc> --deposit AMOUNT [--deposit-date D] [--deposit-note N]` (negative = withdrawal): it raises the base, is never counted as profit, and the value log's time-weighted index treats it as a flow. On a month-end run the rule's plan (sells and buys, slot size) is saved in the ledger so Live tracking can compare it with the fills of the next 10 days. Each run also writes `<broker>-live/data/mom_chart.json` (126 daily candles + 50 EMA for the liquid top 100 ranks and the held stocks) which feeds the hover candle chart on the Momentum page (user 2026-12-29); a stock outside that set shows no chart.
4. **Freshness check.** Read `as_of` and `rebalance_day` from the output. `rebalance_day` false = an interim look: say "not a month-end, no trades due". On the month-end itself the bars must include that day: if `as_of` is older than the latest session, the backtester has not published yet, so say the tables are provisional and re-run after its publish; never present them as the rebalance list.
5. **Holdings.** The sell and buy lists compare the top 20 with `<broker>-live/data/mom_portfolio.json` (`{"holdings": ["SYM", ...]}`). When it is missing the script treats the sleeve as empty, so all 20 show as BUY: say that. Write or change the file ONLY from stocks the user names (or, since 2026-12-29, from the refresh skills' fill-based `mom_sleeve_sync.py`, which uses the broker's own fills, never a guess) ("record AZ holdings: ..."), after the orders are placed; never guess fills and never read it from a broker. **Normally automatic (user 2026-12-29):** the three refresh skills run `scripts/mom_sleeve_sync.py` after the fills, so the sleeve, its entry dates and the live prices follow your buys and sells; the tag command below is the manual override (an `AMBIGUOUS` sale, a correction).
   **Record with the tag command, quantity included (user 2026-12-28, overlap tag):** `python scripts/mom_rank.py --broker <az|nd|mc> --sleeve-set SYM=QTY@AVGCOST ... [--sleeve-date YYYY-MM-DD]` (cost optional; the date is the day the sleeve bought it, default today, kept on a re-set: it feeds Performance > Live tracking, so pass the real fill date) and `--sleeve-clear SYM ...` after a sell. The sleeve quantity is what lets a stock held as a swing position AND in the sleeve be split: the swing exit, the exit ticket and the holdings checks then see only the swing shares (`mom_tag.py` in the AZ and ND workspaces), and the rank rules act only on the sleeve shares. Without the quantity a stock held both ways is not split, so always ask for it.
6. **Report** (tables only, a Stock column first, no order ids):
   - heading `Momentum ranking: <as_of> (<REBALANCE DAY | interim look>)`;
   - one `Check | Result` table: as_of, universe sizes ranked per sleeve, price data date, lists fetched date, warnings count (no price file, excluded, blanked bad prints);
   - per sleeve (AZ, ND, MC): `Action | Stock | Rank | Note` with the SELL rows first, then the BUY rows; on an interim look show the top 20 as `Rank | Stock | RSI avg | Close | Held` instead;
   - the count of stocks left out for under 504 closes per sleeve (young listings are not ranked until they have two years of bars);
   - `Next step:` one line.
7. **Push.** The output files are data, but this skill is not on the standing data-refresh list: ask once ("push the ranking files?") and push `az-live/data/mom_rank.json`, `nd-live/data/mom_rank.json`, `mc-live/data/mom_rank.json` and `market-data/mom_lists.json` only on the user's yes. Never push while the run looked wrong.

## Rules
- Never place, modify or cancel an order; there is no order skill for this strategy. Never call a broker tool.
- ND, AZ and MC share no data: the script keeps one output file per sleeve; never merge the three universes or let a stock appear in two sleeves.
- Never change the rule (score, top 20, sell below 40, monthly) on the way through; a rule change is the user's decision and is backtested first (`mc-live/scripts/backtest_mom_robust.py`).
- A stock with no price file, short history or a stale last bar is listed as excluded, never guessed. A held stock that cannot be ranked shows as `not rankable: review by hand`.
- Weekly rebalancing was tested and was worse than monthly on the MC list: do not offer it unasked.

<!-- shared:output-rules -->
## Output rules
Follow `CLAUDE.md` > "Output rules" (tables only, Stock column first, no ids, compact confirm tickets, one-line result after an action, `Your actions` block for operational replies, one `Next step:` line).
<!-- /shared:output-rules -->

## Fresh money
`python scripts/mom_rank.py --broker az|nd|mc --deposit AMOUNT` records it (never profit, raises the slot). The next ranking carries a `deploy` list (the deposit split equally in rupees over every stock in the book after the sells and buys; shown on the Open positions page). After the user places the orders: `python scripts/mom_rank.py --broker <b> --deposit-done`.
