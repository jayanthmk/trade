---
name: mf-refresh
description: Refresh the TradeIQ MF (mutual funds) workspace - pull the latest daily NAV of the user's funds, recompute the 50-day EMA, list the funds whose NAV is below it (the weekend buy list), verify and push the data files. Use when the user says "refresh mf", "/mf-refresh", "mf nav", or wants the MF Dashboard updated.
---

# Refresh MF (mutual funds, buy when NAV is below its 50-day EMA)

Run from the repo root on `main`. Everything lives under `mf-live/` and imports nothing from `nd-live/`, `az-live/`, `ic-live/` or `mc-live/`. This skill reads public NAV files only (the AMFI daily file and mfapi.in history): no broker, no sign-in, and it places nothing; the user buys in their own app. The strategy and fund list are in `CLAUDE.md` > MF and `mf-live/data/rules.json`. Hosts needed: `portal.amfiindia.com`, `www.amfiindia.com`, `api.mfapi.in` (if the proxy refuses one, say so; the environment's allowed hosts are the user's call).

## The rule
Direct plan, Growth option funds in `rules.json`. A fund is flagged when its LATEST NAV is strictly below its 50-day EMA (standard recursive EMA seeded with the average of the first 50 NAVs). The user buys a fixed amount of each flagged fund at the weekend. A fund with under 50 NAV days has no EMA and no flag. A NAV published more than 5 days ago is stale. NAV is published once a day in the evening, so a weekend run shows Friday's NAV and nothing moves intraday.

## Steps
1. **Prep.** `git status`, `git pull --ff-only`; stop if the tree has unrelated uncommitted changes.
2. **Refresh.** `python mf-live/scripts/refresh_mf.py` (about 30 seconds, retries each source). It merges the AMFI daily file with mfapi.in history into `mf-live/data/mf_nav.json` (what the page reads) and `mf_history.json` (merge store). A `WARNING` line means one source failed: the stored history is used and the NAV date shows it; say so.
3. **Verify.** The `NAV to` date is the latest NAV day (the last business day; after a holiday or before AMFI publishes it can be one session behind: say so); all funds present (7 of 7 at the start; a missing fund is a problem to name); no `STALE` or `NO EMA` tag unexplained; `python tests/unit/test_mf_calc.py` if the script or calc changed.
4. **Report** (MF only, tables only, one screen): heading `MF refresh: <D Mon YYYY>`, a `Check | Result` table (NAV date, funds updated, below the EMA, stale, pushed commit), then the buy list as `Fund | NAV | 50-day EMA | vs EMA | Days below`, deepest first (a flagged fund appears once; no flagged fund = say "nothing to buy this weekend"), the funds above the EMA in a second table of the same columns, then `Your actions` (at most 4 rows: buy the fixed amount of each flagged fund at the weekend in the user's app, which day) and `Next step:`.
5. **Commit and push the data refresh** (standing permission for data refreshes): stage only `mf-live/data/mf_nav.json` and `mf-live/data/mf_history.json`, message `MF refresh <NAV date>`. Never code, skill or `index.html` edits without the user's "push"; never `.playwright-mcp/`. Say in the report that it was pushed. No file diff = "nothing to push".

Step feed: follow `.claude/skills/_shared/step-feed.md` (`python scripts/step_log.py mf <step#> "<name>" start|ok|warn|fail|skip`), one timestamped line before and after every step; print the run table (`# | Step | What | Tool | Status`, steps 1 Prep, 2 Refresh, 3 Verify, 4 Push) at the start and end.

## Rules
- Information only. Never place or suggest placing an order through any tool; the buy amount (units or rupees) is not set yet: do not invent one, ask once if the user wants it recorded.
- Never invent a NAV; a fund whose source failed keeps its stored NAV and is marked with its date.
- The fund list changes only on the user's word, through `/mf-fund` (it finds the scheme code, shows the match and edits `mf-live/data/rules.json`); never edit the list by hand here.

<!-- shared:output-rules -->
## Output rules
Follow `CLAUDE.md` > "Output rules" (tables only, Stock column first, no ids, compact confirm tickets, one-line result after an action, `Your actions` block for operational replies, one `Next step:` line).
<!-- /shared:output-rules -->
