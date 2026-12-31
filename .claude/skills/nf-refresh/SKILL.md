---
name: nf-refresh
description: Refresh the TradeIQ NF (Nifty hedge) workspace - pull the Nifty 50 daily candles, recompute the 10, 20, 50, 100 and 200 EMA, report any cross on the latest completed session (sell or close a 1/5 tranche of Nifty call options) and the open tranche count, verify and push the data file. Use when the user says "refresh nf", "/nf-refresh", "nifty ema check", "nifty hedge check", or wants the NF Dashboard updated.
---

# Refresh NF (Nifty hedge ladder)

Run from the repo root on `main`. Everything lives under `nf-live/` and imports nothing from `nd-live/`, `az-live/`, `ic-live/`, `mc-live/` or `mf-live/`. This skill reads public daily candles of the Nifty 50 (^NSEI from the price feed): no broker, no sign-in, and it places nothing; the user sells and closes the Nifty call options in their own app. The strategy is in `CLAUDE.md` > NF and `nf-live/data/rules.json`.

## The rule
One tranche (1/5 of the hedge position) of Nifty call options is sold when a completed daily close crosses BELOW an EMA (10, 20, 50, 100, 200) and that tranche is closed when the close crosses back ABOVE the same EMA. Open tranches = the number of the five EMAs the latest close is below. A close exactly on an EMA counts as above. Today's bar counts only after 15:45 IST; before that the last completed session is used.

## Steps
1. **Prep.** `git status`, `git pull --ff-only`; stop if the tree has unrelated uncommitted changes. NF has no broker feed, so the recent-refresh check is not used: say the last NF data date from `nf-live/data/nf_chart.json` `as_of`.
2. **Refresh.** `python nf-live/scripts/refresh_nf.py` (about 10 seconds, retries the feed). It rewrites `nf-live/data/nf_chart.json`. Every other workspace refresh also runs `python scripts/nf_market_refresh.py` (user 2026-12-31), which does this step and writes the page's refresh stamp `market_refresh.json`; here you may run it instead of the three commands. Then `python scripts/nifty_trend.py --broker nf` and `python scripts/metals_trend.py --broker nf` (the Nifty direction and Gold and silver panels on the NF page, moved there 2026-12-31 by the user; a failure there never blocks the candle refresh and is reported in one line). A feed failure stops the run with the error: say so, keep the stored file, never invent a candle.
3. **Verify.** `as_of` is the latest completed NSE session (a run before 15:45 IST on a trading day, a weekend or a holiday shows the session before: say so); `sessions` is about 2,400 or more (the 200 EMA is converged); the per-EMA table has five rows; `open_tranches` equals the number of EMAs marked BELOW; `python tests/unit/test_nf_calc.py` if the calc changed.
4. **Report** (NF only, tables only, one screen): heading `NF refresh: <D Mon YYYY>`, a `Check | Result` table (Nifty close and day change, data date, open tranches now against the previous session, crosses on the latest candle, pushed commit), then the alert table `EMA | Event | Nifty close | EMA value | Hedge action` for every cross on the latest candle (none = say "no EMA cross on the <date> close"), then the ladder table `EMA | Value | Close vs EMA | Side | Sessions | Tranche` for all five (tranche = OPEN call sold, or closed), the nearest EMA to the close with its distance, then `Your actions` (at most 4 rows: only when a cross happened: sell or close the tranche in the user's own app, which EMA, when = before the next open) and `Next step:`.
5. **Commit and push the data refresh** (standing permission for data refreshes): stage only `nf-live/data/nf_chart.json`, `nifty_trend.json`, `metals_trend.json` and `market_refresh.json`, message `NF refresh <data date>`. Never code, skill or `index.html` edits without the user's "push"; never `.playwright-mcp/`. Say in the report that it was pushed. No file diff = "nothing to push".

Step feed: follow `.claude/skills/_shared/step-feed.md` (`python scripts/step_log.py nf <step#> "<name>" start|ok|warn|fail|skip`), one timestamped line before and after every step; print the run table (`# | Step | What | Tool | Status`, steps 1 Prep, 2 Refresh, 3 Verify, 4 Report, 5 Push) at the start and end.

## Rules
- Information only. Never place an order through any tool and never choose a strike, expiry or lot size: the user does that.
- The alert is about the latest COMPLETED daily candle only. If the user ran the refresh late and several sessions passed since the last data date, list every cross in between from `events` (newest first), not just the last session.
- Never invent a candle or an EMA; a failed feed keeps the stored file and says so.
- The EMA list and tranche count change only on the user's word, in `nf-live/data/rules.json`.

<!-- shared:output-rules -->
## Output rules
Follow `CLAUDE.md` > "Output rules" (tables only, Stock column first, no ids, compact confirm tickets, one-line result after an action, `Your actions` block for operational replies, one `Next step:` line).
<!-- /shared:output-rules -->
