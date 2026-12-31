# Momentum score comparison, point-in-time universes, 2010 to 2026 (2026-12-31)

Information only. Script: `scripts/backtest_rs_compare.py` (`--scores rsi,oneil,mans,roc` or `roc,m121,m121v`). Data: price-feed split-adjusted closes from 2008-06 for the 2,303 NSE stocks in the backtester files (1,956 usable), Nifty 500 index from 2008.

## Setup
| Item | Rule |
|---|---|
| Universe | Chosen by rule at each rebalance, never from today's list: rank by 126-session median traded value. AZ = ranks 1-200, ND = 201-500, MC = 501+. All need 504 closes and Rs 1 Cr a day (60-session median). |
| Rebalance | AZ and ND monthly, MC weekly (last session up to Thursday); MC monthly also run. Fills at the next session's close. |
| Rule | Hold 20, sell below rank 40, whole shares, Rs 2 lakh sleeve, single-day moves beyond 60% blanked. |
| Costs | 0.1% STT + slippage per side: AZ 0.25%, ND and MC 0.45%. |
| Start | First rebalance 2010-07-01 (504 closes needed); same start for every score. |

## Scores
| Score | Definition |
|---|---|
| rsi | Average Wilder RSI over 63, 126, 252 sessions (live AZ and ND rule) |
| oneil | 0.4 R63 + 0.2 R126 + 0.2 R189 + 0.2 R252 |
| mans | Mansfield: (stock / Nifty 500) divided by its 252-session mean, minus 1 |
| roc | 12-month return (live MC rule; ranks the same as stock return / index return) |
| m121 | 12-month return skipping the last 21 sessions |
| m121v | m121 divided by trailing 1-year volatility |

## Results, CAGR % / max drawdown %
| Sleeve | rsi | oneil | mans | roc | m121 | m121v | Equal-weight universe | Nifty 500 |
|---|---|---|---|---|---|---|---|---|
| AZ monthly | 21.2 / -50 | 22.2 / -51 | 20.4 / -55 | 21.7 / -56 | 18.9 / -56 | 19.7 / -46 | 11.3 | 10.7 |
| ND monthly | 26.7 / -44 | 24.1 / -58 | 18.9 / -54 | 24.9 / -55 | 24.9 / -58 | 28.9 / -47 | 16.7 | 10.7 |
| MC weekly (live) | 10.9 / -62 | 13.8 / -62 | 14.8 / -64 | 16.1 / -65 | 15.5 / -65 | 17.2 / -63 | 20.1 | 10.5 |
| MC monthly | 9.5 / -60 | 16.5 / -62 | 16.2 / -61 | 17.6 / -62 | 17.8 / -63 | 17.6 / -59 | 20.6 | 10.6 |

## Readings
| Finding | Detail |
|---|---|
| RSI | Best of the first four in ND (shallowest drawdown), worst in MC: favours smooth trenders, fails where winners are lumpy. |
| O'Neil | Never a clear winner; a blend of the same returns as ROC. |
| Mansfield | Worst in AZ and ND; a trend-position measure, not a return ranking. |
| Skip month (m121) | No gain over ROC; worse in AZ. No reversal effect visible in MC. |
| Volatility scaling (m121v) | Lower max drawdown in all four runs (AZ -10 pts, ND -8, MC weekly -2, MC monthly -3 against ROC). ND 28.9% / -47%, Sharpe 0.89, positive in all three sub-periods. AZ gives up 2 pts of CAGR for the lower drawdown. MC gain within noise. |
| MC | Every score trails the equal-weight MC universe (20%); the universe is survivors only. |

## Limits
| Limit | Detail |
|---|---|
| Survivorship | Only stocks listed today; no delisted stock exists in the files. Inflates every figure, most in MC. |
| Thin early years | ND band had about 101 eligible stocks in 2010-07 and 29 in 2013-07 (patchy early volume). MC had none until about 2016, so its figures are effectively 2016 onwards. |
| No point-in-time market cap | The MC Rs 1,000 Cr floor is not applied; traded-value rank stands in for size. |
| Drawdowns | -44% to -65%, deeper than the 2018-26 live-rule tests (-34% to -45%); the window includes 2018-20. |
| Turnover | m121v ND turnover costs 5.0x capital against 3.0x for ROC. |
| Status | One backtest, no out-of-sample test. m121v is the leading candidate, not a decision. |

## Robustness: hold 15/20/25 x sell-below 30/40/50 (9 settings each; `--grid`)
CAGR min / median / max, and worst max drawdown, % (the live setting is hold 20, sell below 40).
| Sleeve | rsi | oneil | oneil / vol | 12-1 / vol |
|---|---|---|---|---|
| AZ monthly | 20.6 / 21.3 / 24.0, -51.5 | 20.4 / 21.4 / 22.2, -59.1 | 20.4 / 22.4 / 26.0, -54.2 | 19.2 / 20.2 / 21.3, -50.0 |
| ND monthly | 25.0 / 26.1 / 28.7, -47.0 | 22.4 / 24.1 / 26.4, -60.0 | 23.0 / 24.7 / 27.1, -50.5 | 25.4 / 28.9 / 31.9, -51.7 |
| MC weekly | 10.2 / 11.9 / 14.0, -65.1 | 12.1 / 13.8 / 15.7, -65.4 | 10.9 / 13.5 / 14.7, -64.2 | 13.2 / 16.1 / 17.8, -66.8 |
Live-setting results for oneil / vol: AZ 24.6 / -45, ND 25.5 / -50, MC 13.5 / -62. Note: about ten score variants have now been tried on this one data set; the best of many looks better than it is.
