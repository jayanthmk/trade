# MC strategy v2 (user, 2026-12-28)

**Status: rules only.** The numbers live in `mc-live/data/mc_rules_v2.json` (the one source). No script, page or signal reads them yet. The old score strategy in `mc-live/data/mc_config.json` stays until the signal engine is built (step 5), then it is retired. MC is information only: no broker connector, no order placed by code.

Rebuild order, one step at a time with the user's go-ahead: 1 settle rules (done), 2 this file (done), 3 validate the 400 symbols and approve the sector / theme table (done), 4 candle coverage (200+ sessions), 5 signal engine, 6 backtest against the three baselines, 7 MC tab, Today panel, skills and `CLAUDE.md`.

## Rules in one view
| Area | Rule |
|---|---|
| Universe | 400 stocks in `mc-live/data/mc_universe_v2.json`: 200 MID, 200 MICRO, the doc's bucket tags kept (21 MICRO names are above Rs10,000 Cr; a quarterly flag lists size mismatches). Six symbols renamed, one BSE-listed stock allowed (HIGHENE). A stock may also be held in AZ or ND; the tab shows a tag. |
| Capital | Portfolio Rs10,00,000, mostly in a liquid ETF (the cash buffer). Active sleeve Rs2,00,000, re-based to max(Rs2,00,000, 40 x slot). |
| Slot | Rs5,000 to start; +Rs1,000 per 25 closed trades while cumulative adherence >= 90% and cumulative profit factor > 1.3; capped at 5% (MID) / 3% (MICRO) of the portfolio. A stock whose one share costs more than the slot is held back and named. |
| Risk check | size = min(slot, risk / (stop distance + slippage + gap)); risk 1.0% MID / 0.5% MICRO; slippage 0.5% / 1.5%; gap 2% / 4%. |
| Entry | After the close; the user orders the next trading day. Trend: close above a rising 200 EMA. T1 (40%): RSI(14) below 35 (MID) / 30 (MICRO) within 10 sessions, then closes back above. T2 (60%): close reclaims the 50 EMA on volume above its 20-day SMA, within 15 sessions of T1, price at most T1 fill x 1.15. |
| Exit | 2 daily closes or one Friday weekly close below the 200 EMA: exit 100%. MICRO: -20% from average cost, first of floor or EMA wins. At +25% on average cost SuperTrend(10,3) arms and stays on; a red close exits 100%; the 200 EMA stop stays. |
| Hygiene | Two quarters of falling revenue, worse margin or CFO, or pledge >= 25% blocks new entries only; a held stock is flagged. Missing data blocks new entries. |
| MICRO gate | No 5% circuit band, no ASM stage 2+, no earnings on entry day, traded value >= 5-10x the order over 20 and 60 days. |
| Caps | Sector 20%, theme 25%, open risk 5%, all on the active sleeve. Cash buffer 10-15% (the liquid ETF). |
| Drawdown | 5% review; 8% halve new deployment, A+ only; 10% no new entries. A+ = valid T1, 50 EMA above 200 EMA, sector and theme under 80% of cap, hygiene passed. |
| Data | Candles, price-feed financials (quarterly), quote feed for circuit band and earnings on fresh signals only, `mc_manual.json` for pledge, ASM and quarantine. |

## Retired
The 0-100 score, monthly support bands, the Rs500 first buy, the double-on-add rule, the microcap rotation rule (kept as an information-only 4-month flag), the Nifty 500 regime gate for scaling.
