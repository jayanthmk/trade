---
name: action-items
description: One prioritized, read-only list of everything pending across the ND and AZ accounts - refresh status and guardrail blocks, legs to close now in the broker app, skills to run next with their counts, and decisions that are the user's call. Places and changes nothing. Use when the user says "action items", "/action-items", "what is pending", "what do I need to do", or asks how to know what is outstanding.
---

# action-items - what is pending, in one list (read-only)

This skill only READS and REPORTS. It never places, modifies, cancels or closes anything, and it never refreshes data by itself. It is the ONE deliberate place that shows both brokers together, and only to display: `scripts/action_items.py` reads each broker from its own folder's files in separate code (`nd-live/` for ND, `az-live/` for AZ); no logic or data is shared between them, and nothing is imported from either folder. IC has no orders or positions yet, so it is not included.

## Steps
1. **Run** `python scripts/action_items.py` (add `--json` for the raw result). Do not paste its output.
2. **Report** in the layout of `.claude/skills/_shared/option-report-layout.md`, one block per broker (ND, then AZ; the header line says when each was last refreshed and the market data date, and names any guardrail BLOCK): 1 Exit (legs to close now: 3x hit, through the hedge, stop fired or not fired, results / ex-dividend window), 2 Fix (unhedged short puts, orphaned longs, hedge or release signals, a split to record), 3 Callouts (refresh older than 2 hours, guardrail BLOCK or WARN, the order skill to run with its counts of exits and entries, uncommitted files), 4 Stale GTTs (AZ: G1 and G8) / Stale stops (ND). `None` when empty. Add-ons are off from 2026-11-30: report `0 add-ons (off)` only inside a Callout. IC is not included.
3. **End with** one `Next step:` line (the single most urgent step, for example "close the legs past 3x in AZ, then run `/az-refresh`"). Data refreshes are pushed under the standing rule; code, skill and docs edits wait for the user's "push".

## Rules
- Read-only. Never close, place, cancel or push anything from here.
- The list is only as fresh as the last refresh of each broker; never present it as live.
- Never invent a number: every count and name comes from the script's output.
- Facts and the next command only; the user decides.
