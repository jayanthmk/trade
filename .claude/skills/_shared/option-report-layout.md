# Option report layout (user, 2026-12-28) - one layout for /zor, /dor, /opr, /az-option-check, /nd-option-check, /action-items

Overrides the long report formats and the `Your actions` / `Done today` blocks of `CLAUDE.md` > "Output rules" for these six skills. The four tables ARE the to-do list. No prose paragraphs, no new-alerts table, no `Check | Result` table.

## Header (one line)
`<ZOR AZ | DOR ND | ...> | <HH:MM IST> | data <D Mon> | Guardrails <OK/WARN/BLOCK> | pushed <hash or none>`. Add `stored data, no broker calls` when the cost gate skipped the pull, and `STALE INPUT: <what>` when an input is not from today.

## Four sections, always in this order, one table each
A section with nothing in it is the heading plus one row `None`. Cells are short: `Do` is at most 4 words, P&L is rupees with a sign, no ids, no sentences. One row per leg, a leg appears in ONE section only (its most urgent).

| # | Section | Holds | Columns |
|---|---|---|---|
| 1 | **Exit** (close now) | 3x premium, through the hedge, in the money, expiry or event window, ban list, stop (3x) fired and unfilled, profit exit (70% decayed), over -100% / +90% shorts | `Stock \| Leg \| Qty \| P&L \| Do` |
| 2 | **Fix** (hedge, release, repair) | v3 Hedge and Release signals, unhedged short puts, orphaned longs, call near strike (within 5%), under-hedged | `Stock \| Leg \| Qty \| P&L \| Do` |
| 3 | **Callouts** (need your attention) | guardrail BLOCK or WARN lines, a fired PROFIT target whose buy-back is cancelled or unfilled with the short still open (a hold, never an exit; the short call takes no GTT), open orders that look wrong, add-on deviations, a count line for new entry / add signals (`N entry / add signals: run /<broker>-option-v2-signal`, never listed here) | `Item \| Detail \| Do` |
| 4 | **Stale GTTs** (AZ) / **Stale stops** (ND, orphaned or off-rule stop legs) | scan findings G1 stale, G8 call GTT, G9 near-hedged put (AZ); S1 orphaned, S3 off-rule, S4 quantity (ND); G2 to G7 count only | `Stock \| Contract \| Issue \| Do` |

`Do` words: Close, Buy hedge, Release hedge, Book profit, Check order, Delete GTT, Hedge or close, Decide. The fix command for section 4 is `/az-gtt-order` (AZ) or `/nd-superorder` (ND): name it in the closing line, not in each row.

## Close
One line: `Next step: <the single most urgent action or command>`. Closes happen in the broker app; these skills place nothing.
