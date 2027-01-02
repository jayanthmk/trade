---
name: zor
description: AZ options in one run (user, 2026-12-28) - /zor = prices + stops/GTT health + Exit list + v3 entry / hedge / release signals for AZ, pushed as data. Skips every broker call and costs almost nothing when AZ was refreshed within 2 hours (or the market is closed with nothing new). Use for "zor", "/zor", "/opr az", "az option check", "az option signal", "/az-option-check", "/az-option-v2-signal", "AZ option refresh", "AZ option entries and exits".
---

# /zor - AZ options, everything in one run

Replaces `/az-option-check` and `/az-option-v2-signal` (retired 2026-12-31; say "AZ option check" or "AZ option signal" and this skill runs). Read-only apart from the data push. Single-broker answer (AZ only; never read `nd-live/`). Places nothing; orders stay `/az-gtt-order` and the AZ app. Run from the repo root on `main`.

**When to run (user 2026-12-31).** Between refreshes only: a morning look, an intraday stop or exit check. On a day you ran `/az-refresh` after the close, skip it: the refresh already pulled the same positions, prices and GTTs and produced the same Exit and Fix tables. The NF market data and every other broker-free feed belong to the `momentum_refresh` job, not to this skill.

## Step 0: cost gate (always first)
`python scripts/recent_refresh.py --broker az`.
- Exit 10 (refreshed within 2 hours) or 11 (market closed, nothing new): **do NOT ask and do NOT call the broker.** Go to step 4 (stored results, local scripts only) and say in the heading line `stored data from <HH:MM IST>, no broker calls; say "force" to re-pull`.
- Exit 0, or the user said "force" / "full": run steps 1 to 5.

## Steps 1-3: pull and rebuild (about 5 broker calls)
1. `git status` / `git pull --ff-only` (stop on unrelated uncommitted changes). If `az-live/data/cache/supertrend_full.json` or `market_screens_full.json` is missing (fresh container), copy both from `backtester/` (git-ignored, never staged). Login check: `portfolio` `mode: "positions"`, `limit: 1`; on a login request call `login`, show the link, wait.
2. Pulls, each saved to a file (never pasted):
   - `portfolio` `positions` `limit: 500` -> `python az-live/scripts/cc_positions.py <file>`.
   - `market` `ohlc` for `NSE:<SYMBOL>` of every underlying in `az-live/data/cc_positions.json` (one call) -> `python az-live/scripts/cc_prices.py <file>` and `python az-live/scripts/cc_ohlc.py <file>`.
   - `gtt` `mode: "list"` `limit: 500` -> `python az-live/scripts/cc_gtts.py <file>`.
   - `orders` `mode: "list"` `limit: 500` -> `python az-live/scripts/cc_orders.py <file>`.
3. Rebuild: `python az-live/scripts/scan_gtts.py`, `python az-live/scripts/refresh_az.py --options-only` (engine, wheel, guardrails), `python az-live/scripts/scan_options.py`, `python scripts/opr_summary.py --broker az`.

## Step 4: results (local scripts, also used by the cost gate)
Run `python az-live/scripts/option_exit_signals.py` and `python az-live/scripts/option_v2_signal.py`. Say `market_data_date` and the live-prices time. The engine reads the last COMPLETED daily bar, so entry / hedge / release signals do not move intraday; a forming bar is `/option-scan` (separate, optional, heavier).

## Step 5: push (only after a real pull)
Standing permission (data refresh): stage ONLY `az-live/data/cc_positions.json`, `cc_live_prices.json`, `cc_live_ohlc.json`, `cc_gtts.json`, `gtt_scan.json`, `cc_orders_today.json` (if changed), `option_scan.json`, `az-live/covered_call_signals.json`, `az-live/data/guardrails.json`, `option_trades_v2.json`, `option_ledger.json`, `health.json`, `value_log.json` (user 2027-01-02: `refresh_az.py --options-only` now books today's closed contracts first, `ledger_sync.py`, and rebuilds the strategy-health cards and the daily value log). Never code, skills, `.playwright-mcp/`, or other engine files (`cc_tags`, `st_distance`, `wheel_state`: `git checkout --` them). **Chart files (user 2027-01-01):** `az-live/data/ha_chart.json`, `ha_chart_asof.json`, `ha_state.json` and `swing_chart.json` are staged too, but only when their `as_of` is newer than the committed copy (a run after the close that rebuilt them on the latest completed session); otherwise `git checkout --` them. Message `AZ option prices <HH:MM IST>`. Never push while a guardrail BLOCK is open.

## Report (one screen, AZ only)
Heading line `ZOR AZ | <HH:MM IST> | data <D Mon> | Guardrails <status> | pushed <hash or none>` (cost-gated run: add `stored from <HH:MM IST>, no broker calls; say "force" to re-pull`). Layout: follow `.claude/skills/_shared/option-report-layout.md` (header line, then four tables: 1 Exit, 2 Fix, 3 Callouts, 4 Stale GTTs; each `None` when empty; `Next step:` line). Nothing else is printed.
Source: Exit = `option_exit_signals.py` groups 1 to 6 (including 2.5 loss limit: a short at 2x its sold premium or more, the page's "loss more than 100%"), 7.5 and 8 plus the TVSMOTOR-style `stop fired but not fixed`; Fix = groups 7, 10 and 11, group 12 (call within 5% of its strike or past it), group 13 (put hedge too far, over 1 listed strike between), section B of `scan_options.py` and section C (short with no active GTT: `Place GTT`, user 2027-01-01); **Before printing, compare the counts with the page (user 2027-01-01): Exit and Fix rows here must match the Options tab's Exit and Fix counts (results-window legs appear on the page only inside 7 days, so list them here under Exit but say so); a row the page has and this report lacks is a report bug.** Callouts = guardrail BLOCK / WARN, `STALE INPUT`, section D leftovers, a count of v3 entry / add rows from `option_v2_signal.py`; Stale GTTs = `scan_gtts.py` G1, G8 and G9 rows (G2 to G7 as one count row); only GTTs that exist, never a missing one. Closes happen in the AZ app; GTT clean-up is `/az-gtt-order`.
