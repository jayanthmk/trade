---
name: mf-fund
description: Interactively add or remove one mutual fund in the MF workspace. Asks for the fund name, finds the Direct plan, Growth option scheme in the AMFI daily NAV file, shows the matches, and on the user's yes adds it to the MF fund list, pulls its NAV history and shows whether it is below its 50-day EMA. Use when the user says "/mf-fund", "add a mutual fund", "add fund to MF", or "remove a fund from MF".
---

# /mf-fund - add or remove one fund in the MF workspace (user, 2026-12-30)

One fund per run, one question at a time. MF is separate from ND, AZ, IC and MC: this skill reads and writes only `mf-live/`. It reads the public AMFI and mfapi.in NAV sources only (no broker, no sign-in) and places nothing. The fund list lives in `mf-live/data/rules.json`; all edits go through `python mf-live/scripts/mf_fund.py` (never edit the list by hand, never guess a scheme code).

## Steps
1. **Which fund and what to do.** If the user did not give a fund name, ask once: "Which fund (name or scheme code), add or remove?" Only Direct plan, Growth option schemes are allowed (the user's rule: say so if they ask for another plan).
2. **Add: find it.** `python mf-live/scripts/mf_fund.py search "<their words>"` (spaces and punctuation are ignored, so "multiasset" finds "Multi Asset"). Show the matches as `Code | Scheme | ISIN | NAV | NAV date | On list`. No match: try fewer words once, then ask for the AMFI scheme code. Several matches: name the likely one but let the user pick, and call out look-alikes (an FOF, a different fund house, a similar name) that they may not mean. Never pick for them when more than one is plausible.
3. **Add: confirm (the yes).** Show the single chosen scheme and ask exactly: "Add <scheme> (<code>) to MF? yes / no". On no, stop. Nothing changes before the yes.
4. **Add: do it.** `python mf-live/scripts/mf_fund.py add <code>` (optional `--short NAME` for the display name and `--category TEXT`; it refuses a non-Direct-Growth scheme and a code already on the list). It adds the fund to `rules.json` and runs the NAV refresh, which pulls the full history. Report one table: `Fund | Category | NAV | 50-day EMA | vs EMA | Buy Rs | Signal` (Below EMA: buy this weekend / Above EMA / No EMA yet when it has under 50 NAV days), and the funds now on the list (count).
5. **Remove.** `python mf-live/scripts/mf_fund.py list`, show it, ask "Remove <fund> (<code>) from MF? yes / no"; on yes `python mf-live/scripts/mf_fund.py remove <code>` and report the count left. A removed fund's history leaves `mf_nav.json` and `mf_history.json` on the next refresh run (the command runs it).
6. **Stop.** Say what changed: `mf-live/data/rules.json` (config), `mf_nav.json` and `mf_history.json` are edited in the working tree and NOT pushed unless the user says "push" (the fund list is config; only a plain `/mf-refresh` pushes data on its own). Offer nothing else.

## Rules
- One yes per fund and per action; a no or silence stops there. Never add several funds in one confirmation.
- Information only: never suggest an order. The weekend buy amount is the tier in `rules.json` (`buy_tiers`), the same for every fund.
- The repo is public: the fund list is readable. Do not put the user's units, amounts or account details in any file.

<!-- shared:output-rules -->
## Output rules
Follow `CLAUDE.md` > "Output rules" (tables only, Stock column first, no ids, compact confirm tickets, one-line result after an action, `Your actions` block for operational replies, one `Next step:` line).
<!-- /shared:output-rules -->
