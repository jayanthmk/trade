---
name: opr
description: Option refresh dispatcher (user, 2026-12-28). /opr az = /zor, /opr nd = /dor, /opr (none) = both, one after the other. All the work (prices, stop / GTT health, Exit list, v3 entry / hedge / release, data push, 2-hour cost gate) lives in the dor and zor skills. Use when the user says "opr", "/opr", "option refresh", "refresh option prices".
---

# opr - dispatcher

Read `.claude/skills/zor/SKILL.md` for `az` and `.claude/skills/dor/SKILL.md` for `nd`, and follow them in full (including their step-0 cost gate). No argument: run `nd` then `az`, each with its own report. IC has no broker feed and is not covered (`/ic-option-v2-signal` reads its stored data). Report layout for both brokers: `.claude/skills/_shared/option-report-layout.md` (four tables each, Exit / Fix / Callouts / Stale GTTs or stops). Nothing else is defined here.
