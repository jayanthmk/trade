---
name: dor
description: ND options in one run (user, 2026-12-28) - /dor = prices + stop (super-order) health + Exit list + v3 entry / hedge / release signals for ND, pushed as data. Skips every broker call and costs almost nothing when ND was refreshed within 2 hours (or the market is closed with nothing new). Use for "dor", "/dor", "/opr nd", "nd option check", "nd option signal", "/nd-option-check", "/nd-option-v2-signal", "ND option refresh", "ND option entries and exits".
---

# /dor - ND options, everything in one run

Replaces `/nd-option-check` and `/nd-option-v2-signal` (retired 2026-12-31; say "ND option check" or "ND option signal" and this skill runs). Read-only apart from the data push. Single-broker answer (ND only; never read `az-live/`). Places nothing; orders stay `/nd-superorder` and the ND app. Run from the repo root on `main`.

**When to run (user 2026-12-31).** Between refreshes only: a morning look, an intraday stop or exit check. On a day you ran `/nd-refresh` after the close, skip it: the refresh already pulled the same positions, prices and super orders and produced the same Exit and Fix tables. The NF market data and every other broker-free feed belong to the `momentum_refresh` job, not to this skill.

## Step 0: cost gate (always first)
`python scripts/recent_refresh.py --broker nd`.
- Exit 10 (refreshed within 2 hours) or 11 (market closed, nothing new): **do NOT ask and do NOT call the broker.** Go to step 4 (stored results, local scripts only) and say in the heading line `stored data from <HH:MM IST>, no broker calls; say "force" to re-pull`.
- Exit 0, or the user said "force" / "full": run steps 1 to 5.

## Steps 1-3: pull and rebuild (4 broker calls)
1. `git status` / `git pull --ff-only` (stop on unrelated uncommitted changes). If `nd-live/data/cache/supertrend_full.json` or `market_screens_full.json` is missing (fresh container), copy both from `backtester/` (git-ignored, never staged). Login check: `portfolio_agent_tool` `positions`; on 'not logged in' call `login`, show the link, wait.
2. Pulls, each saved to a file (never pasted):
   - `portfolio_agent_tool` `positions` -> verbatim to `nd-live/data/cc_raw/positions.txt` (the login-check result is this pull; do not repeat it).
   - `market_data_agent_tool` `ohlc` `{"NSE_EQ": [<security_id of every stock in nd-live/data/cc_config.json universe>]}` -> scratch file -> `python nd-live/scripts/cc_prices.py <file>` and `python nd-live/scripts/cc_ohlc.py <file>`.
   - `orderbook_agent_tool` `super_list` -> verbatim to `nd-live/data/cc_raw/super_orders.txt` (stops live here; the scan matches a stop to a short approximately, so verify in the ND app before cancelling).
3. Rebuild: `python nd-live/scripts/scan_super_orders.py`, `python nd-live/scripts/refresh_nd.py --cc-only` (engine, guardrails; if it prints `CHAINS NEEDED` say it needs `/nd-refresh`), `python nd-live/scripts/guardrails.py`, `python nd-live/scripts/scan_options.py`, `python scripts/opr_summary.py --broker nd`.

## Step 4: results (local scripts, also used by the cost gate)
Run `python nd-live/scripts/option_exit_signals.py` and `python nd-live/scripts/option_v2_signal.py`. Say `market_data_date` and the live-prices time. The engine reads the last COMPLETED daily bar, so entry / hedge / release signals do not move intraday; a forming bar is `/option-scan` (separate, optional, heavier).

## Step 5: push (only after a real pull)
Standing permission (data refresh): stage ONLY `nd-live/data/cc_raw/positions.txt`, `cc_raw/super_orders.txt`, `nd-live/data/cc_live_prices.json`, `cc_live_ohlc.json`, `super_scan.json`, `option_scan.json`, `nd-live/covered_call_signals.json`, `nd-live/data/guardrails.json`, `option_trades_v2.json`. Never code, skills, `.playwright-mcp/`, or other engine files (`cc_tags`, `st_distance`, `fno_ban`, `option_events`: `git checkout --` them). **Chart files (user 2027-01-01):** `nd-live/data/ha_chart.json`, `ha_chart_asof.json`, `ha_state.json` and `swing_chart.json` are staged too, but only when their `as_of` is newer than the committed copy (a run after the close that rebuilt them on the latest completed session); otherwise `git checkout --` them. Message `ND option prices <HH:MM IST>`. Never push while a guardrail BLOCK is open.

## Report (one screen, ND only)
Heading line `DOR ND | <HH:MM IST> | data <D Mon> | Guardrails <status> | pushed <hash or none>` (cost-gated run: add `stored from <HH:MM IST>, no broker calls; say "force" to re-pull`). Layout: follow `.claude/skills/_shared/option-report-layout.md` (header line, then four tables: 1 Exit, 2 Fix, 3 Callouts, 4 Stale stops; each `None` when empty; `Next step:` line). Nothing else is printed.
Source: Exit = `option_exit_signals.py` groups 1 to 6, 7.5 and 8 (ND legs use `sell_avg`); Fix = groups 7, 9 and 10, section B and section C of `scan_options.py` (short with no stop where `stop_rules.py` says it needs one: `Place stop`, user 2027-01-01); Callouts = guardrail BLOCK / WARN, `STALE INPUT`, section D leftovers, a count of v3 entry / add rows; Stale stops = `scan_super_orders.py` S1 orphaned, S3 off-rule, S4 quantity and S5 not-needed rows, existing stop legs only (verify in the ND app before cancelling). Closes happen in the ND app; stop clean-up is `/nd-superorder`.
