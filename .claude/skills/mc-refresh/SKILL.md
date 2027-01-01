---
name: mc-refresh
description: Refresh the TradeIQ MC workspace for the weekly 12-month ROC momentum strategy - update market caps, pull the user's MC holdings, run the screened ROC ranking, do the weekly red-flag web search on a rebalance day, verify, and push the data files. Rank on Thursday's close, orders for Friday's open. Use when the user says "refresh mc", "/mc-refresh", or wants the MC Momentum tab updated.
---

# Refresh MC (weekly 12-month ROC momentum)

Run from the repo root on `main`. Everything MC lives under `mc-live/`; MC imports nothing from `nd-live/`, `az-live/` or `ic-live/`. This skill places no order and the MC MCP has no order tool: the user trades in the MC app. The strategy is the one in `CLAUDE.md` > MOM portfolios > MC weekly ROC; the ranking, screen, exclusion rules and move flags are in `.claude/skills/mom-rank/SKILL.md`. The earlier MC strategy (score 80+ buys on monthly support, RSI under 30, 52-week lows, the 200 / 50 EMA playbook, buy-candidate fundamentals) is retired (user 2026-12-30): this skill no longer builds its signals, candles or fundamentals.

## The rule in one table

| Item | Rule (user, 2026-12-29 / 30) |
|---|---|
| Universe | Plain NSE EQ stocks of Rs 1,000 Cr and above; overlaps AZ and ND by design |
| Liquidity | Median of the last 60 sessions: Rs 1 Cr a day and 20,000 shares a day |
| Score | Latest close / close on the same calendar date one year earlier - 1 (previous trading day if a holiday) |
| History | The base date must be at least 60 sessions after the stock's first bar; no close within 7 days of the base date = not ranked |
| Rebalance | Rank on Thursday's close (last trading day up to Thursday); orders for the next session's open, normally Friday (AMO after the ranking, or Friday morning before the open) |
| Book | Hold 20 at 5% of the MOM portfolio's value (Rs 10,000 slots on the Rs 2 lakh MOM portfolio), whole shares; sell a holding ranked below 40 and refill from the top; buys are paid from the sales, split equally |
| Exclusions | None: every stock on the user's list with a ROC is ranked; screens are flags (`docs/rules/momentum.md` > "Flags, not removals") |
| Alert only | Nifty 500 vs its 200 EMA: a banner, never a sale |

## Steps
1. **Prep.** `git status`, `git pull --ff-only`; stop on unrelated uncommitted changes.
2. **Market caps (once a month, user 2026-12-31).** Only when `generated_at` in `mc-live/data/mc_universe.json` is from an earlier month (or over 30 days old): `python mc-live/scripts/build_mc_universe.py` (about 40 seconds; re-prices stocks older than 30 days, `--force` re-prices all); otherwise skip and say "market caps current, last built <date>". The ranking reads today's market cap from `mc-live/data/mc_universe.json`. Report listed, priced, no market cap.
3. **MC holdings (read-only).** Call the MC MCP tool `get_equity_portfolio_holdings` with `extra_cols` `["quantity", "average_price", "t1_quantity"]` (load its schema with ToolSearch if deferred; a ToolSearch query that contains the server name makes the harness retry the saved sign-in), save the raw JSON reply to a scratch file and run `python mc-live/scripts/import_holdings.py <file>`. If the connector is signed out, say so, tell the user to reconnect it in their claude.ai connector settings (never ask for tokens), skip steps 3 and 4 and say the MOM record is not refreshed.
4. **MOM record.** `python scripts/mom_sleeve_sync.py --broker mc --mirror` sets the MC-MOM to the holdings of ranked-universe stocks (quantity and cost from the holdings, entry date = the first refresh that saw it, a stock that left the holdings leaves the MOM portfolio) and keeps the MOM ledger (`mom_ledger.json`). A tradebook CSV from the user: `--tradebook <csv>` books the exact fills.
5. **Ranking.** `python scripts/mom_rank.py --broker mc --rule roc` (about 1 minute; it syncs the price bars itself; it refuses to run when the F&O list is from an earlier month: run `/az-refresh` first in a new month). It also downloads the official NSE series file and writes `mc-live/data/mom_rank_roc.json`. Read the as-of date and `week_end`: Thursday (or the last session up to it) = a rebalance run; any other day = "interim look, no trades due".
6. **Red flags are alerts (user 2026-12-31): see "Red flags are alerts" in `docs/rules/momentum.md`; findings are `watch`, the stock stays ranked, drop only on the user's word (`exclude` + `user_confirmed`).** **Weekly red-flag search (rebalance run only; also when the run prints `RE-CHECK DUE`).** Per `mom-rank`: web-search the top 25 candidates for exchange surveillance (ASM / GSM), SEBI orders, auditor exits, pledge invoked or default, fraud, suspension; write clear ones as `"action": "exclude"` and softer ones as `"action": "watch"` in `mc-live/data/red_flags.json` with `reason`, `source` and `checked` (today); re-search every excluded stock and remove the exclusion when the cause has lifted (an ASM listing in particular); label every `unchecked` move flag in `mc-live/data/move_flag_labels.json`. Then re-run step 5. Say plainly that web search is not due diligence and that NSE's own pages refuse this environment.
7. **Nifty 500 alert.** `python scripts/n500_regime.py` (failures never block).
8. **Verify and report.** Check: ranking as-of date is the latest NSE session; `warnings` has no unexplained exclusions; held stocks that became unrankable are named for review by hand (never auto-sold on a flag); the screen ran (`series_filter` not "NOT APPLIED"); unit tests `python scripts/run_unit_tests.py` if code changed. Report tables only, MC only:

| Table | Content |
|---|---|
| Check / Result | As-of date, rebalance day or interim look, ranked and liquid counts, screened out (not EQ, red flags), Nifty 500 alert, MC holdings pulled or skipped |
| Sell | Stock, rank, reason (rank below 40, under the liquidity floor, not rankable) with the quantity from the MOM portfolio |
| Buy | Stock, rank, ROC, close, quantity, Watch reason where one exists |
| Watch list | Stock, rank, held, reason, checked date |
| Exclusions changed | Added or lifted this run, and any `RE-CHECK DUE` |
| Move flags | Held and top-40 stocks with a move beyond 40%, with label |

9. **Commit and push the data refresh** (**NF market data (user 2026-12-31, every refresh):** run `python scripts/nf_market_refresh.py` (NF candles, Nifty direction, Gold and silver, one stamp; ~15 s, a failure never blocks) and stage `nf-live/data/nf_chart.json`, `nifty_trend.json`, `metals_trend.json`, `market_refresh.json` with the refresh, so the NF page shows the refresh time.)  (standing permission): stage only `mc-live/data/mc_universe.json`, `mom_rank_roc.json`, `mom_chart.json` (hover candles, written by the ranking), `nse_series.json`, `red_flags.json`, `move_flag_labels.json`, `holdings_snapshot.json`, `mom_portfolio.json`, `mom_ledger.json` and `market-data/n500_regime.json` (those that changed), message `MC refresh <date>`. Never code or skill edits without "push"; never `.playwright-mcp/`.

Step feed: follow `.claude/skills/_shared/step-feed.md` (`scripts/step_log.py mc <step#> "<name>" start|ok|warn|fail|skip`), one timestamped line before and after every step; print the run table (`# | Step | What | Tool | Status`) at the start and end.

## Output
- Operational reply: open with a `Done today` table and one `Market since last refresh:` line, then the tables above, then `Your actions` (at most 4 rows: place the sell and buy orders as AMO in the MC app for the next open, with the quantities; record fills at the next refresh), one `I do:` line, `Next step:`.
- On an interim day the only action is "none until Thursday's close".

<!-- shared:output-rules -->
## Output rules
Follow `CLAUDE.md` > "Output rules" (tables only, Stock column first, no ids, compact confirm tickets, one-line result after an action, `Your actions` block for operational replies, one `Next step:` line).
<!-- /shared:output-rules -->
