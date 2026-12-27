"""Parity cases: each runs one script offline on the frozen fixtures and names the files it writes."""
# (id, script, args, [output files relative to the sandbox root])
CASES = [
    ("nd.entry_screener", "nd-live/scripts/nd252_entry_screener.py",
     ["--market-screens", "nd-live/data/cache/market_screens_full.json", "--supertrend", "nd-live/data/cache/supertrend_full.json",
      "--out", "nd-live/data/cache/nd252_entry_signals.json"], ["nd-live/data/cache/nd252_entry_signals.json"]),
    ("nd.live_signals", "nd-live/scripts/compute_nd252_live_signals.py",
     ["--holdings", "nd-live/data/holdings_snapshot.json", "--market-screens", "nd-live/data/cache/market_screens_full.json",
      "--supertrend", "nd-live/data/cache/supertrend_full.json", "--entry-signals", "nd-live/data/cache/nd252_entry_signals.json",
      "--trade-log", "nd-live/data/nd252_trade_log.json", "--out", "nd-live/nd_live_signals.json"], ["nd-live/nd_live_signals.json"]),
    ("az.live_signals", "az-live/scripts/compute_az_live_signals.py",
     ["--holdings", "az-live/data/holdings_snapshot.json", "--market-screens", "az-live/data/cache/market_screens_full.json",
      "--supertrend", "az-live/data/cache/supertrend_full.json", "--out", "az-live/az_live_signals.json"], ["az-live/az_live_signals.json"]),
]
for b in ("nd", "az", "ic"):
    d = f"{b}-live"
    cc_args = ["--supertrend", f"{d}/data/cache/supertrend_full.json"] if b == "nd" else []
    CASES.append((f"{b}.covered_call", f"{d}/scripts/compute_covered_call.py", cc_args,
                  [f"{d}/covered_call_signals.json", f"{d}/data/ha_state.json", f"{d}/data/ha_chart.json"]))
    CASES.append((f"{b}.option_v2_signal", f"{d}/scripts/option_v2_signal.py", [], []))
for b in ("nd", "az"):
    d = f"{b}-live"
    CASES.append((f"{b}.guardrails", f"{d}/scripts/guardrails.py", [], [f"{d}/data/guardrails.json"]))
    CASES.append((f"{b}.scan_options", f"{d}/scripts/scan_options.py", [], []))
    CASES.append((f"{b}.option_exit_signals", f"{d}/scripts/option_exit_signals.py", [], []))
    for g in ("exit", "addon", "entry"):
        CASES.append((f"{b}.order_ticket_{g}", f"{d}/scripts/build_order_ticket.py", [g], []))

for b in ("nd", "az", "ic"):
    d = f"{b}-live"
    CASES.append((f"{b}.fetch_fno_ban", f"{d}/scripts/fetch_fno_ban.py", [], [f"{d}/data/fno_ban.json"]))
    CASES.append((f"{b}.set_level_list", f"{d}/scripts/set_level.py", ["list"], []))
    CASES.append((f"{b}.option_journal", f"{d}/scripts/option_journal.py", ["--open"], []))
for b in ("nd", "az"):
    d = f"{b}-live"
    CASES.append((f"{b}.exit_notes", f"{d}/scripts/exit_notes.py", ["--html", f"{d}/data/cache/exit_ticket.html"],
                  [f"{d}/data/exit_notes.json", f"{d}/data/cache/exit_ticket.html"]))
