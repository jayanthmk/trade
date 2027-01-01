# Shared refresh steps (ND and AZ refresh; `<b>` = `nd` or `az`, `<B>` = ND or AZ)

One copy of the steps both `nd-refresh` and `az-refresh` use (user 2026-12-31, token economy). A skill points here and adds only its broker-specific lines.

## A. Recent-refresh check (step 0)
FIRST run `python scripts/recent_refresh.py --broker <b>`. Exit 10 (`RECENT:` refreshed inside 2 hours) or exit 11 (`NOTHING NEW:` market closed and the last refresh is after the latest close): ask ONE question (AskUserQuestion) quoting the time, options **Run a full refresh anyway** / **Skip: use the data from <HH:MM IST>**, recommend Skip. Exit 11 wins over exit 10. "force" / "full refresh" skips the question. Run anyway only for a reason the data cannot show (backtester publish after provisional signals, manual change in the broker app, missed fill). On Skip stop and say what the data holds.

## B. Commit and push the data refresh (standing permission: data refreshes are pushed without asking)
1. **NF market data (every refresh except `/az-refresh` and `/nd-refresh`, whose data the `momentum_refresh` job refreshes after every price run):** run `python scripts/nf_market_refresh.py` (NF candles, Nifty direction, Gold and silver, one stamp; about 15 s, a failure never blocks) and stage `nf-live/data/nf_chart.json`, `nifty_trend.json`, `metals_trend.json`, `market_refresh.json` with the refresh, so the NF page shows the refresh time.
2. **HARD GATE:** first `python scripts/insights_fresh.py --broker <b>`; exit 12 / `INSIGHTS STALE` means the insights step was not done: do it (`.claude/skills/_shared/insights-narrator.md`, then `verify_insights.py`, 0 unverified), re-run the gate; never commit, push or print the end table while it fails (the end table's Insights row says "rewritten, verified").
3. Stage only the refreshed `<b>-live/` files plus the shared data named in the skill (never `.playwright-mcp/`, never code or skill edits). `ha_chart.json` and `swing_chart.json` are staged only when changed AND their `as_of` is newer than the committed copy; otherwise `git checkout --` them.
4. Message `<B> refresh <market date>`. Do NOT push while a guardrail BLOCK is open or the verify step found something surprising: report it and ask. Say in the report that it was pushed.

## C. Delta mode
`refresh_delta.py` (the broker's copy) fingerprints its input groups and the market date and compares with `data/last_run.json`. Run it after the input pulls (the pulls are never skipped; show its CHANGED / same column in the run table). A new market date means all CHANGED. When a group is `same` and it is the same IST day: skip that group's re-pull, chains, the price-library rebuild (re-run only `compute_covered_call.py` and `guardrails.py`) and the insights rewrite (reuse the last box, refresh `as_of`; rewrite if any alert type or count changed); no file diff = no commit ("nothing to push"). Report only the delta (`Since last run (HH:MM): ...`, new / cleared alerts, new orders or fills; unchanged sections collapse to `unchanged`). Doubt, "force", "full refresh" or a hand edit since the last run: full run. At the end of a good run `refresh_delta.py --save` (never after a failed or half-done run).

## D. Run table
Print at the very start (all `⏳`) and again at the end with Status (✅ ⚠ ❌ ⏭) and a Comments column: `# | Step | What I do | Tool | Status`. A failed step shows ❌ with the reason and the run stops. Step feed: `.claude/skills/_shared/step-feed.md` (`scripts/step_log.py`), one timestamped line before and after every step.
