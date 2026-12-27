---
name: opr
description: Option price refresh (user, 2026-12-11) - the light intraday refresh for the Options page. Pulls ONLY the open option positions and live underlying prices from the broker (AZ and/or ND), rebuilds the option signals and guardrails, and pushes just those data files. No holdings, fills, orders, swing signals or insights. Use when the user says "opr", "/opr", "option refresh", "refresh option prices", or wants current option P&L and price-driven alerts during the day.
---

# opr - option price refresh (AZ and ND)

Updates what the Options page reads for OPEN POSITIONS: option P&L, distance to strike, 3x stop, near / beyond strike, spread profit and the other price-driven alerts. It does NOT touch holdings, today's fills, the order book, swing signals, GTT / super-order lists, the projection or the insights box (the full `/refresh-az` / `/refresh-nd` do those). Heikin-Ashi and the 50 EMA stay on the last completed bar until the 15:45 IST close, so v3 entry / hedge signals do not move intraday (use `/option-scan` for a live read of those). IC has no broker feed and is not covered.

**Scope.** Argument: `az`, `nd` or none = both. Single-broker request = single-broker answer (CLAUDE.md). Run from the repo root on branch `claude/beautiful-hamilton-fwa55n`; `git pull --ff-only` first (stop if the tree has unrelated uncommitted changes). Standing permission: this is a data refresh, so the data files below are committed and pushed without asking; never push while a guardrail BLOCK is open. Never stage `.playwright-mcp/`, code or skill files.

**Tool names.** AZ: `portfolio` / `market` (or `*`). ND: `*_agent_tool` (or `*`). Use whichever is connected; load schemas with ToolSearch if deferred.

## AZ, about 2 broker calls
1. Login check: `portfolio` `positions` with `limit: 1`; if it asks to log in, call `login`, show the link and wait.
2. `portfolio` `positions` (no limit; saved to a file, never pasted) then `python az-live/scripts/cc_positions.py <file>`.
3. `market` `ohlc` for `NSE:<SYMBOL>` of every symbol in `az-live/data/cc_positions.json` legs (one call; if inline, write it to a scratch file first), then BOTH `python az-live/scripts/cc_prices.py <file>` and `python az-live/scripts/cc_ohlc.py <file>`.
4. `python az-live/scripts/refresh_az.py --options-only` (runs `compute_covered_call.py` and `guardrails.py` only).
5. `python scripts/opr_summary.py --broker az`.
6. Stage ONLY: `az-live/data/cc_positions.json`, `cc_live_prices.json`, `cc_live_ohlc.json`, `cc_orders_today.json` (only if it changed), `az-live/covered_call_signals.json`, `az-live/data/guardrails.json`, `option_trades_v2.json`. Leave `ha_chart.json`, `ha_state.json` and everything else for the full refresh. Message `AZ option prices <HH:MM IST>`; push.

## ND, about 2 broker calls
1. Login check: `portfolio_agent_tool` `positions`; on 'not logged in' call `login` and wait.
2. `portfolio_agent_tool` `positions`, saved verbatim to `nd-live/data/cc_raw/positions.txt`.
3. `market_data_agent_tool` `ohlc` with `{"NSE_EQ": [<security_id of every stock in nd-live/data/cc_config.json universe>]}`, saved to a scratch file, then BOTH `python nd-live/scripts/cc_prices.py <file>` and `python nd-live/scripts/cc_ohlc.py <file>`.
4. `python nd-live/scripts/refresh_nd.py --cc-only` (needs the gitignored `nd-live/data/cache/supertrend_full.json`; if it is missing in a fresh container run `python nd-live/scripts/refresh_nd.py` without the flag, which downloads it and rebuilds signals from the holdings already in the repo, and say so), then `python nd-live/scripts/guardrails.py`.
5. `python scripts/opr_summary.py --broker nd`.
6. Stage ONLY: `nd-live/data/cc_raw/positions.txt`, `nd-live/data/cc_live_prices.json`, `nd-live/data/cc_live_ohlc.json`, `nd-live/covered_call_signals.json`, `nd-live/data/guardrails.json`, `nd-live/data/option_trades_v2.json`. Message `ND option prices <HH:MM IST>`; push.
ND note: super orders (stops) and option chains are not re-pulled; a short with no stop still shows from the last full refresh. If the summary lists `CHAINS NEEDED` or a stop finding, say it needs `/refresh-nd`.

## Report (short, tables only)
Heading `OPR <AZ|ND>: <HH:MM IST>`, then one table: Check | Result (prices pulled at, open legs short / long, open option P&L, guardrails OK / WARN / BLOCK, pushed commit). Then a table of NEW alerts since the last commit (Level | Type | Stock | Leg | Detail) and one line `Cleared: <n>` with names. Nothing new = one row `no new alerts`. Never repeat the whole alert list. **Actions follow the Exit tab (user, 2026-12-24: 'in the actions above also it should be similar to my exit alerts, make it consistent').** The `Your actions` rows come from the Exit tab's own tests, run on the fresh `covered_call_signals.json`: any open short leg with open-lot P&L under -100% of premium sold (put / call), over +90% (put / call), plus orphaned longs (`Leftover hedge` alert). Show them as one table `Stock | Filter | Leg | Qty | Short P&L | P&L %` (qty always shown) and one action row per stock. Hedge signals, near-strike and expiry alerts are other tabs: name them in the new-alerts table, not as Exit actions. Never build the actions from the new-alerts list alone. Operational reply, so end with the usual `Your actions` block for that broker only (today only) and one `Next step:` line.
