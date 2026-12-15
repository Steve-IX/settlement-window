# CAC 40 and AEX index options (Euronext) via Interactive Brokers

> **Status: closed on 2026-12-15.** Everything below was built and measured
> between 2026-12-10 and 2026-12-15; no real-money order was ever sent. How it
> ended and why: [the last section](#how-it-ended-2026-12-15). Option prices
> recorded through Interactive Brokers are not reproduced here (market-data
> licensing); results are given as edges, spreads and profit or loss.

Why this market: it is the Deribit edge in a venue a UK retail client may
trade. Deribit's options settle on a 30-minute average of its index, and the
replay and two years of trades showed the settlement-average model picking
profitable trades out of sample (DERIBIT.md). Deribit, though, takes UK
individuals only as professional clients under the old 2-of-3 test, which
most private investors do not meet (checked on its form, 2026-12-10). Euronext's CAC 40
options also settle on an average, and are open to UK retail clients through
an FCA-regulated broker.

## The contract (Euronext, checked 2026-12-10)

| | |
|---|---|
| Settlement (EDSP) | "arithmetic mean of all index values calculated and disseminated between 15:40 and 16:00 CET/CEST, rounded to two decimal places" (spec updated 2026-12-01). The CAC 40 is published every 15 s (CAC rulebook): **81 values, 15:40:00 to 16:00:00 inclusive** |
| Expiries | Daily options (codes P1-P30) on every business day without another CAC expiry, each listed from the business day before; weekly (1st, 2nd, 4th Friday), monthly (3rd Friday), end of month. All settle on the same EDSP |
| Size, tick | EUR 10 per index point; tick 0.10 point (EUR 1 per contract); European style, cash settled |
| Strikes (2-day bucket) | 27: 5 each side of the money at 5-point steps, then 5 at 10 points, 3 at 25 points |
| Hours | 09:01-17:30 Paris; **expiry day: 09:01-16:00**, so the expiring option trades through the whole averaging window |
| Fees | Euronext EUR 0.20 trade + EUR 0.13 clearing per lot; IBKR tiered EUR 0.90 + 0.20 + 0.13 = **EUR 1.23 per contract** (fixed EUR 1.50); exercise and assignment are charged |

Sources: live.euronext.com contract specifications (P2-DPAR daily, 1PX weekly,
PXA monthly, PEOM, FCE futures), CAC Index Family Rulebook, Series
Introduction Policy (2026-11-16), Euronext derivatives trading fee guide
(2026-12-07), IBKR UK European options commissions.

### Settlement rule check (`pnpm euronext:collect`, daily)

Euronext's free intraday download has the CAC 40 every 15 s and, from 15:40:15
to 16:00:00, its running mean as the "Options liquidation index". Each sample
can be backed out of that running mean and compared with the published value,
as Deribit's running estimate allowed. 2026-12-10: 79 of 79 backed-out samples
match the published index; the 81-value mean is 8339.664 against an official
8339.66 (**confirmed**). The download has small faults: two prints a second
late (15:43:46, 15:47:01, for both series) and one value missing (15:50:45);
the check puts late prints back on their slot and fills a gap from the running
mean. An older daily-option text said "at one minute intervals": 21 values give
8339.54, which does not match.

`deploy/window-euronext-collect.timer` runs the collector Mon-Fri 17:45
Paris time (`data/euronext/<date>/cac40-intraday.csv.gz`,
`data/euronext/edsp-checks.json`). Euronext serves only the current day.

### The model

`CAC40_DAILY_SETTLEMENT` in `src/deribit/model/settlementPricing.ts`
(window 1200 s, tick 15 s, `both` = both ends included); expiry instants from
`src/euronext/calendar.ts` (16:00 Paris = 15:00 UTC in winter, 14:00 in
summer). Tested against a Monte Carlo of the 81-value average (within 3%).

## Interactive Brokers (IBKR UK)

- Daily CAC 40 options available since May 2024. Permission: index options,
  France (Trading Permissions in the Client Portal; review 24-48 h; IBKR does
  not publish its eligibility criteria).
- Contracts: index `IND CAC40 @ MONEP` (conId 946200); options `OPT CAC40 @ MONEP`
  (daily trading class to confirm with reqSecDefOptParams).
- Market data (non-professional): "Euronext Legacy Retail Cash & Indices (L2)",
  EUR 3/month, includes all indices and Level 1 index derivatives; minimum
  account equity USD 500 plus the subscription. 100 concurrent lines, 3 depth
  subscriptions. Streaming quotes are 250 ms snapshots; no tick-by-tick for
  this index or its options.
- API: TWS API through IB Gateway; no official Node library: `@stoqey/ib`
  (1.6.15, active). IB Gateway needs a weekly manual re-login (2FA). A paper
  account comes with the live one and can share its market data (same machine).

## The IBKR recorder (`pnpm ibkr:record`)

Market data only: it never sends an order. It connects to IB Gateway on this
machine, finds the CAC 40 index (`IND CAC40 @MONEP`), the front future and the
option chain (`reqSecDefOptParams`), and subscribes to the index, the future and
every strike of the next expiry (calls and puts; 48 option lines at most since
2026-12-11, the strikes nearest the index if more are listed: IBKR allows 100
lines for the whole account and the AEX recorder takes 46). Five minutes after
each 16:00 Paris expiry it moves to the next one. It rediscovers the chain
hourly, at 09:02 Paris (before the open its last index value is yesterday's
close, so the strikes need recentring), and once more at 15:25 Paris; after
that it leaves the subscriptions alone through both averaging windows until
the roll. The strikes centre on the index's last value. A fresh connection
while the market is shut gets only the previous close, so the recorder
centres on that close. Until 2026-12-14 it instead re-picked the strikes
every 15 seconds until the open (seen after the Monday 00:22 login). It
reconnects with backoff (5 s to 60 s) when the gateway goes away and subscribes
again after IBKR error 1101. Each UTC day's file starts with the chain, the
subscriptions and the last value of every field, so it stands alone.

Files: `data/ibkr/<YYYY-MM-DD>/ibkr-cac40.jsonl.gz`; events in `src/ibkr/types.ts`
(`tick` = one IBKR field change, e.g. `{conId, f: 'BID', v: 12.3}`; delayed data
arrives as `DELAYED_BID` etc.). Quotes carry only our receive time: IBKR sends no
exchange timestamps on level-1 data.

IB Gateway 10.50 is installed in `~/Jts/ibgateway/stable` (menu: "IB Gateway").
The account holder starts it and logs in (password and IB Key). Settings once, under Configure > Settings:
- API > Settings: "Read-Only API" ticked, socket port 4001 (live; 4002 = paper),
  "Allow connections from localhost only" ticked.
- Lock and Exit: auto restart (daily), so the session lasts the week; IBKR
  still asks for a fresh login with IB Key once a week.

Commands:
- `pnpm ibkr:record --check` connects for 30 s and prints the index and future
  ticks: PASSED or FAILED with the reason. `--port 4002` for the paper gateway.
- Market data type 3 is the default: live data wherever the account has a live
  subscription, IBKR's free delayed data (about 15 min late, fields named
  `DELAYED_*`) everywhere else. `--market-data-type 1` asks for live only.
- Continuous: `sudo cp deploy/window-ibkr-record.service /etc/systemd/system/`
  then `sudo systemctl enable --now window-ibkr-record` (log `logs/ibkr-record.log`).

What IBKR returned on 2026-12-10 (first real run):
- Index `IND CAC40 @MONEP`: conId 946200, local symbol PX1. Front future FCEZ6
  (conId 534220897).
- Four option classes on MONEP, all multiplier 10, EUR, tick 0.10, time zone
  MET: PXA (monthly, 13 expiries), PEOM (end of month), 2PX (Friday weekly) and
  P10 (daily: only the current day's contract is listed, narrow strikes, e.g.
  8225-8525 on 2026-12-10). On Fridays P10 and 2PX expire together; the
  recorder then keeps both classes at the strikes nearest the index (each line
  carries its `tradingClass`). It rediscovers the chain hourly to pick up each
  day's P10 listing.
- Without a live subscription every line answers 10167/10090 and IBKR's
  delayed data (with model greeks) flows instead.

Market data (set up 2026-12-10, non-professional): "Euronext Group Retail
Derivatives (NP,L1)" (free; CAC 40 options and futures top of book) and
"Euronext Legacy Retail Cash & Indices (NP,L2)" (EUR 3/month; the live CAC 40
index), plus the Market Data API acknowledgement (needed for live data through
the gateway). After that, IBKR answered market data type 1 (live) for the
index, the future and the options.

The service uses API client id 17. A manual `--check` while it runs needs
another id: `pnpm ibkr:record --check --client-id 18`.

One IBKR username has one trading session: logging in to IBKR Mobile or TWS for
trading with the same username logs the gateway out (IB Key approvals and the
web Client Portal are fine). The Client Portal shows a banner while the gateway is
logged in ("Another session with the same user name already exists... Log In /
Dismiss"): Dismiss. "Log In" there takes the session from the gateway. A separate
username for the recorder avoids all of this.

A new account cannot log in to the gateway before its first deposit. On
2026-12-10, before any deposit, the login passed the password and IB Key steps,
then IBKR closed the session at once with no message: the window showed
"API Server: disconnected" and `~/Jts/launcher.log` had "Authorization failed:
SUPPRESS_MESSAGE_BOX". At 21:00 the same day the login worked, with the first
deposit submitted but still pending. IBKR's TWS QuickStart says the platforms
log in once the account is approved and funded.

## The AEX (Euronext Amsterdam), added 2026-12-11

Same mechanism as the CAC 40, and free with the subscriptions above: the AEX
index (`IND EOE @FTA`, conId 1039246) and its options and future (FTIZ6) come
through live (market data type 1, checked 2026-12-11). Euronext's
specification: the EDSP is "the average of the AEX-index values calculated and
disseminated at one minute intervals between, and including, 15:30 and 16:00
CET", the same for the daily, weekly and monthly classes: 31 values
(`AEX_SETTLEMENT`, window 1800 s, tick 60 s). Classes seen on FTA: AX2 (Friday
weekly), A14 and AX4 (single near expiries), AEX (monthly), AEOM (month end),
all EUR 100 per point, and MOA (mini, EUR 10 per point, monthly). Fees: IBKR
lists Dutch EUR index options at about EUR 0.90 a contract plus exchange fees
(about EUR 0.31 + 0.05); the engine assumes EUR 2 until a fill shows the total.

`pnpm ibkr:record --market aex` records it (client id 21, 44 option lines,
`data/ibkr/<date>/ibkr-aex.jsonl.gz`, log `logs/ibkr-record-aex.log`); service
`deploy/window-ibkr-record-aex.service`.

Both rules confirmed on the first live day (2026-12-11): the CAC 40 EDSP the
shadow rebuilt from the IBKR feed, 8167.29, is Euronext's published value to
the cent, and the AEX rebuild, 1092.79, equals the "Options liquidation index"
at 16:00:00 in Euronext's AEX download (which missed one of the 31 minute
prints that day, so our own rule check could not run). The replay, the chain
study and the scoreboard settle at these official values
(`src/euronext/officialEdsp.ts`).

Also probed (`pnpm ibkr:probe markets`, read-only): EURO STOXX 50 (Eurex) lists
daily OEXP (17:30 close settlement) and OESX weeklies (11:50-12:00 average),
delayed data only without a Eurex subscription; DAX (13:00 auction), S&P 500
and Mini-SPX 0DTE (no averaging), FTSE 100 (ICE): delayed only.

## History from IBKR (2026-12-11)

IBKR serves the CAC 40's own history through the gateway (`pnpm ibkr:probe
history`): 5-second bars for about six months (2026-06-15 yes, 2026-03-16 no)
and 1-minute bars back to 2004-10-12. The 5-second bars reproduce the
official EDSP exactly: 2026-12-10 gives 8339.664 from the 81 marks against
Euronext's 8339.66. So the settlement study needs no waiting for recordings:
`pnpm ibkr:history windows --symbol CAC40|EOE` saves 15:05-16:05 Paris at 5 s
for every business day IBKR still has, `minutes` the 1-minute session since
2016 (`data/ibkr-history/`, resumable, paced to IBKR's 60 requests per 10
minutes). `deploy/window-ibkr-history.timer` tops both up every morning,
which keeps our copy growing past IBKR's six months.

Findings on 131 CAC 40 days, 2026-06-11 to 2026-12-10 (`pnpm euronext:study`):
- The 15:30 Paris US open lifts volatility about 1.7 times over 15:05-15:25,
  and the 15:40-16:00 window stays 1.3-1.7 times livelier (5-minute buckets:
  1.05, 1.72, 1.62, 1.65, 1.50, 1.45, 1.33 from 15:25 to 16:00). On the 5 days
  when the US opened at 14:30 Paris (clock change) the window was calmer.
- A volatility measured before the window therefore understates the window.
  Out of sample (fit on the first 78 days, test on the last 53), a constant
  x1.5 is too narrow 25 minutes out (sd of z 1.24) and too wide in the last
  10 minutes (0.72, 0.73). The time-of-day profile (`src/euronext/volProfile.ts`,
  scale 1.4 chosen on the training days) stays calibrated throughout: sd of z
  1.03, 0.90, 0.86, 0.97. It is the engine's default (`CAC40_VOL_PROFILE`).
- How far the EDSP lands from the index: rms 7.6 points from 15:40, and
  still 6.0 points (95th percentile 11.8) from 15:59, because by then most of
  the average is fixed. A quote that follows the index rather than the
  running average is off by that much (EUR 10 per point).

Ten years of CAC 40 minutes (2016-01-04 to 2026-12-10, 2601 days with the US
opening at 15:30 Paris; `tsx scripts/euronext-vol-forecast.ts`): the profile
and all weights fitted on 2016-2021, scored on 2022-2026 (1172 days).
- Time of day, against the session median (variance): the open is 3-4 times
  livelier, the quietest buckets fall to 0.6 (midday to 14:25), 14:30 Paris doubles (US data releases at
  08:30 New York), 15:30-16:00 runs 1.4-2.1. The window sits at 1.71.
- Forecasting the window's realized variance 5 minutes before it opens (QLIKE,
  0 = perfect): last 25 minutes 0.198, the whole session so far 0.155, 25/75
  blend 0.148, best HAR fit 0.35 recent + 0.60 session + 0.05 previous five
  sessions 0.146. Yesterday's window alone 0.460. Today's session is what
  matters; earlier days add almost nothing.
- In the settlement model itself (`--edsp`: the engine's distribution on the
  1-minute paths, settlement approximated by the 1-minute average), the session
  blend beat the profile alone in every bucket on the 1172 test days: log score
  +0.014 [0.006, 0.023] 25-20 minutes out, +0.007 [-0.001, 0.015], +0.007
  [-0.002, 0.015], +0.009 [0.001, 0.017] 5-1 minutes out. Small and steady. On
  the 53 test days of 5-second data the difference is inside the noise, as
  expected at that size.
- So the engine now shrinks its 25-minute volatility toward the session's
  since 09:05 Paris (`sessionBlendFactor`, weight 0.35 on recent,
  `CAC40_DAY_PROFILE` in `src/euronext/dayProfiles.ts`), once it has an hour
  of session (not right after a restart). The shadow status line shows the
  factor as `vol x`. The AEX gets its own day profile when its download is done.

## The window engine: replay and live shadow (2026-12-11)

`src/euronext/windowEngine.ts` prices every option expiring today from the
settlement distribution and decides as a buy-only cash account would: buy one
lot at the ask when fair - ask - fee exceeds max(1 point, 10% of the ask)
(AEX 0.1 point), at most 3 trades and EUR 300 of premium a day, asks up to 30
points (AEX 3), something on offer. It also flags model-free buy-only
arbitrage (a call at K1 and a put at K2 > K1 pay at least K2 - K1, so asks
summing below that after fees are riskless). After 16:00 Paris it rebuilds the
EDSP from the index it saw and settles the day.

The same class runs in two places, so they must agree:
- replay: `pnpm euronext:quotes --date YYYY-MM-DD [--symbol EOE]` (quotes against
  fair value by phase, near-the-money detail, the engine's trades and P&L);
- live: inside the recorder (`IBKR_SHADOW=1`, the default), writing
  `data/ibkr-shadow/<date>/<stream>.jsonl`. Decisions are only written down:
  the recorder has no order code, and the gateway's API is read-only.
  `pnpm euronext:shadow` is the scoreboard across days (official CAC 40 EDSP
  where the collector has it).

### First live day, Friday 2026-12-11 (weekly expiries 2PX and AX2)

- Replay and live shadow agree: both made the same two AEX buys for +EUR 7
  (a call, +47, and a put that expired worthless, -40, each bought at an ask
  0.14-0.32 points under the model's value), right after the US open while
  quotes were wide. Rebuilt
  EDSPs: CAC 40 8167.29, AEX 1092.79. (The replay had used the CAC 40's
  settings for the AEX until this day; it now takes each market's own.)
- CAC 40 weekly: from 15:30 Paris the market maker pulled almost every
  near-the-money quote, and through the 15:40-16:00 window there were no
  two-sided quotes near the money at all. Nothing to trade in the window.
- AEX weekly: in the window the market maker quotes 0.05-0.10 wide, 50-170
  lots, and its mids sit within 0.02-0.03 points of our fair values. It
  prices the averaging exactly as we do (a good check of the model), so the
  last minutes hold no free money. Before the window (15:20 Paris) the money
  options were priced about 0.47 points (EUR 47) above our fair value on both
  sides: the market charges for the US open. That is a seller's edge; the
  replay's unlimited first signals were buys 7 for -EUR 159 and sells 12 for
  +EUR 293, one day only. A cash account cannot sell options, so this was
  measured as evidence for whether a margin account would be worth having.
- IBKR still finds an expired option for about two days (2026-12-09 and -10
  yes, -08 no) and serves its 5-second bid/ask. Narrowed on Saturday
  2026-12-12 at 06:15 UK: Thursday's 12-10 chains were still found (1.6
  calendar days after expiry) and Wednesday's 12-09 chains were gone (2.6
  days). On Monday 12-14 at 16:08 Paris, Friday's 12-11 chains were gone:
  three calendar days but only one business day after expiry. So the limit
  counts calendar days, somewhere between 1.6 and 2.6. The morning timer
  reaches every expiry within a day, so nothing is lost.
  The saved files stay as they are: a probe that finds nothing rewrites
  nothing. `pnpm ibkr:history options`
  saves every strike of each expired chain, 15:05-16:05 Paris, beyond the
  lines the recorder streams; the morning timer runs it first.

### Stale quotes in the CAC 40 daily (first seen 2026-12-09, P9)

`tsx scripts/euronext-chain-study.ts --symbol CAC40 --date 2026-12-09 --detail`
replays the whole downloaded chain through the engine. On that Wednesday's
daily the market maker quoted exactly 7 points wide, stopped updating once
the window began (last changes 15:38-15:45 Paris) and left the quotes
standing until it pulled them at about 15:50. One call's quote, set at 15:38,
stood unchanged while the index rose about 18 points. The engine (buy-only,
its normal limits, worst price of each 5-second bar) bought two calls and a
put at those stale asks: +EUR 166.91 at the official EDSP. From 15:44:10 to
15:49:55 a call and a put 25 points apart cost several points less than the
25 points they were certain to pay together: a model-free arbitrage open for
70 five-second bars, buy-only. One day:
needs every day's chain before anyone relies on it. (IBKR history marks "no
quote" as bid = ask = 7.00; the study treats any bid >= ask as no quote.)

On 2026-12-10 (P10) the same 7-point quotes gave two trades: a call and a put
30 points apart, bought together for 2 points less than the 30 they were
certain to pay (+EUR 17.54 after fees, whatever the EDSP); five such pairs
were flagged that day. Both CAC 40 days survive the future-implied spot unchanged (below): the
quotes were stale against the future too, not just against our index.

### The index future leads the index (2026-12-11)

IBKR prints the AEX index about every 6 seconds, and the index future moves
first: in the 12-11 recording, 15-second index changes correlate 0.61 with
the future's changes 10 seconds earlier and only 0.31 with simultaneous ones.
Both AEX shadow buys that day were quotes the market had already repriced
(at 14:32:20 the future put the index 0.56 lower than our last print; at
14:33:15, 1.17 higher, and the index got there 30 s later). The engine now
prices off the future (`futureSpot`, both markets): spot = future mid minus
the median of (future mid - index) at the index prints of the last 30
minutes, the scatter of that basis added as spot uncertainty; never a future
expiring that day (on its own expiry it converges to the settlement
average); the index whenever the future has no sane quote. Replay of 12-11:
- AEX: median |mid - fair| 0.10 / 0.12 / 0.04 points (before / first half /
  second half of the window) became 0.06 / 0.06 / 0.03. Samples with an ask
  below fair value after fees fell from 38 / 818 / 527 to 0 / 5 / 7, and both
  buys disappear: they were our lag, not the market's mistake. Bids above
  fair value before the window stay (2929 samples): that premium is real.
- CAC 40: median |mid - fair| before the window 0.99 became 0.62 points.
The market makers price off the future; so do we now.
`pnpm ibkr:history futures` keeps the front future's 5-second midpoints
(14:05-16:05 Paris) so the chain study prices past days the same way.

### Six months of futures: the lead holds (2026-12-12)

The engine switched to the future on one day's evidence.
`tsx scripts/euronext-future-lead.ts --symbol CAC40|EOE` now checks it on
132 days per market (2026-06-11 to 12-11; the front futures' 5-second
midpoints were downloaded overnight, and on expiry Fridays the next future is
used, as live):
- The lead is real and steady. Each 15-second index change is compared with
  the future's change over a 15-second span ending some seconds earlier:
  - CAC 40: correlation 0.71 at a 10-15 s lead, against 0.24 for
    simultaneous changes;
  - AEX: 0.62 at 10 s, against 0.23.

  The median of the daily correlations is the same, so a few days do not
  drive it. The index does not lead the future (0.07 at most).
- Where the index will be 15 s later: the future-implied spot has a third less
  rms error than the last print. CAC 40: 0.72 against 1.06 points; AEX: 0.145
  against 0.217. The advantage shrinks with the horizon: at 60 s it is 2.09
  against 2.34 (CAC 40) and 0.346 against 0.376 (AEX). The index closes 72-91%
  of the gap within 15-60 s, so the gap is information, not basis noise.
- How often the stale print would fake a signal. A fake signal means the gap
  between the print and the future-implied spot moves the value of a
  near-the-money option (delta 0.5) by more than the edge floor:

  | Market | Before the window | Window, first half | Window, second half |
  |---|---|---|---|
  | CAC 40 | 7.5% of samples | 5.3% | 0.1% |
  | AEX | 12% | 23.5% | 1.5% |

  This is the lag behind 12-11's two AEX buys.
- The settlement forecast hardly changes. From 15:20 to 15:50 the rest of the
  path dominates, and the two forecasts are within a few percent of each
  other (CAC 40 at 15:40: 7.50 against 7.76 rms points).

  The future does better only at the very end (rms points, future against
  print):

  | Time | CAC 40 | AEX |
  |---|---|---|
  | 15:55 | 0.80 against 0.85 | 0.100 against 0.109 |
  | 15:59 | 0.072 against 0.094 | 0.012 against 0.015 |

  The confidence interval excludes zero at CAC 40 15:59, AEX 15:30 and AEX
  15:55. One checkpoint went the other way: CAC 40 at 15:20, where the print
  was better (interval just below zero, about 2% of the variance). That is one
  test in twelve, so no action was taken on it.
- The basis is steady inside the window:
  - daily MAD: 0.58 points (CAC 40), 0.09 (AEX);
  - drift from 15:05 to 16:00: median 1.0 / 0.14, 90th percentile 2.9 / 0.33.

  The largest drift in both markets was on 2026-11-23, the Monday after the
  November expiry: 6.7 / 1.0 points.

Verdict: keep `futureSpot` as it is. Its value lies in the moment of
decision (is this quote really cheap now?), not in forecasting the settlement
half an hour ahead. No parameter change is proposed.

Ten years of AEX minutes, same tests as the CAC 40: the session forecasts the
window better (QLIKE 0.170 against 0.228 for the last 25 minutes; HAR 0.20 /
0.75 / 0.05 gives 0.150), but in the settlement model the blend hurt 35-20
minutes out (-0.007 to -0.014 log score, one bucket significant) and helped
only in the last 5 (+0.013). The AEX window opens on the US open, a jump the
session does not predict. AEX: blend off. CAC 40 (finer scale grid): +0.009
to +0.017 in all four buckets, all significant. CAC 40: blend on.

AEX 2026-12-09 (A9 daily), whole chain: the engine bought three puts at 15:05
Paris (each ask 0.12-0.16 points under its fair value, future-implied spot) and
lost EUR 239 when the index rose 2 points into the EDSP: the market maker's
lower volatility was right that day. Before-window straddles: mid minus fair
-0.14 to +0.35 points on 12-09, +0.47 on 12-11. Too few days for any verdict;
the daily downloads collect the rest.

Can such a trade be undone? Euronext Notice 4-02 (effective 2024-07-01): a
member may ask within 30 minutes to cancel its own erroneous trade, but for
derivatives Euronext then asks the counterparty and cancels only if it agrees
(requester pays EUR 250 per order); the exchange invalidates on its own only
when its automatic price controls failed or were off, using the collar
ranges. A trade against a standing quote, accepted inside the collars,
therefore normally stands. Unknown: whether IBKR, as our member, would agree
to a cancellation on our behalf.

### Engine additions, evening of 2026-12-11 (all live in both shadows)

- **Parity filter (AEX).** The market's own forward, from put-call parity on
  the nearest well-quoted pairs (K + call mid - put mid), sat 0.14 points over
  the index on 12-09 and 12-10, and the AEX makers' forward is the index, not
  the future (the future trades 0.85-1.07 over it). A buy must now be cheap at
  the lower of our value and the value at the market's forward; the filter
  stands aside once 95% of the average is fixed (quotes still implying another
  forward are then stale, the edge we want). Whole AEX chains: early put buys
  6 -> 2 (-EUR 537 -> -138). Off for the CAC 40, whose 7-point quotes give no
  usable forward.
- **Hypothetical sell spreads** (`shadowSells`, both markets; never allowed in
  the cash account, never sent): sell an option at its bid, buy the next quoted
  strike further out at its ask, when the credit beats the spread's fair value
  (the higher of ours and the one at the market's forward) by the buy edge
  rule; loss capped at strike gap minus credit; at most 3 a day and EUR 1000 of
  capped risk. AEX 12-11: 3 spreads, +EUR 53 for EUR 468 of risk; none on 12-09
  or 12-10; none on the CAC 40 (its quotes never pay enough credit). This was
  the evidence for whether a margin account would be worth having.
- **Arbitrage pairs whole or not at all**, with their own limit (2 a day)
  inside the premium budget; a leg already held completes a pair. Model buys
  keep their 3 a day.
- **Quote staleness on every trade**: how long the quote stood unchanged and
  how far the index moved meanwhile. Whole chains: the CAC 40 buys were quotes
  unchanged 70-235 s while the index moved 5-11 points (12-09 +147 and +92,
  12-11 2PX P8175 -42); the AEX buys were fresh quotes (5 s): disagreements,
  not staleness.
- **Settlements**: replay, chain study and scoreboard settle at the official
  values (`src/euronext/officialEdsp.ts`).

Chain study, 2026-12-09..11, whole chains (worst-of-bar prices,
future-implied spot, live defaults; `pnpm euronext:chain --symbol CAC40|EOE`):
- CAC 40: 6 buys, +EUR 142.32, carried by the stale quotes of 12-09 (+166.91)
  and the locked pair of 12-10 (+17.54); 12-11's weekly, one thin buy
  (-42.13). No sell spread qualifies. At-the-money straddles lose bought or
  sold: the 7-point quotes eat everything.
- AEX: 2 buys, -EUR 138; 3 hypothetical sell spreads, +EUR 53 (all on 12-11).
  Before the window the at-the-money straddle was priced 0.25-0.50 points over
  our fair value on average, yet selling it at the bid lost on 2 of the 3 days,
  and the unlimited first sell signals lost EUR 477 in all. No seller's edge
  proven either.
Three days decide nothing; the morning job adds every new expiry.

### Watchdog and daily summary (desktop notifications)

`scripts/ibkr-watch.ts` with two user timers (`deploy/user/`, installed in
`~/.config/systemd/user/`):
- `window-ibkr-watch.timer`, every 5 minutes on weekdays: if a recorder has
  been disconnected or silent for 10 minutes between 08:00 and 17:45 Paris, a
  critical notification asks for the IB Gateway login (repeated at most hourly,
  plus a "back to normal" when fixed). Log `logs/ibkr-watch.log`.
- `window-daily-summary.timer`, weekdays 16:55 UK (after the collector):
  settlement values and the shadow's buys and hypothetical sell spreads.
`--dry` prints instead of notifying; `--at <ISO time>` pretends another time.

### Monthly expiry days: the next future too (2026-12-11, late)

On the day the front future itself expires (the third Friday, next on
2026-12-18 for both FCE and FTI) the engine rightly refuses to price off it:
on its own expiry it converges to the settlement average. But the recorder
subscribed to the front future only, so on the month's biggest expiry day
the engine would have fallen back to the lagging index all day, the very
lag that made both of 12-11's AEX buys. The recorder now also subscribes to
the next future on that day (`trackedFutures` in `src/ibkr/chain.ts`), so the
engine prices off it: 51 + 47 = 98 of IBKR's 100 lines on those days, 96
otherwise. The chain study's futures history already took the next future
on such days, so live and study agree. Deployed 2026-12-11 22:59 UK (no
change on other days).

### Live shadow against replay

`pnpm euronext:quotes --date D [--symbol EOE]` now ends, when the live shadow
wrote records that day, with live against replay (`src/euronext/shadowCompare.ts`):
decisions found in both (same 5-second step and price expected), live only,
replay only, and both rebuilt EDSPs. The two run the same engine on the same
events, so any difference is a finding. A recorder restart starts the
engine's day afresh, limits included, and shows up as live-only decisions:
deploys stay outside 15:00-16:05 Paris (an order path will need a persistent
ledger). 2026-12-11 AEX, as expected: live only = the two buys of the morning
engine, before the future-implied spot; replay only = the three sell spreads,
which the live engine did not have yet.

## Paper trading (from 2026-12-11)

The live recorders keep deciding in shadow mode and still contain no order
code. A separate process, `src/ibkr/paperMain.ts` (`pnpm ibkr:paper`, service
`deploy/window-ibkr-paper.service`), follows their decision files
(`data/ibkr-shadow/<date>/<stream>.jsonl`, `src/ibkr/shadowTail.ts`) and sends
each buy decision to IBKR's **paper** account through a second IB Gateway logged
in in Paper Trading mode. What it measures, which the shadow cannot: whether
the quotes we decide on can be taken (fill rate, fill price against the ask),
how fast (decision to order to fill), and IBKR's real commission per contract.

Guards (`src/ibkr/paperExecutor.ts`, 15 tests):
- Paper only: it accepts only a paper port (4002 gateway, 7497 TWS) and sends
  nothing until IBKR has named the session's accounts; unless that is exactly
  one paper account ("DU" + digits, or "DU" + one letter + digits) it refuses for good, disconnects and exits with code 3, which the
  service does not restart. Every reconnection proves it again. A refusal
  shows the account's shape with the digits masked, never the number. The
  live gateway's API stays read-only besides.
- As the live cash account could trade: BUY only, 1 lot, a limit at the ask the
  engine decided on (never higher, never a market order), DAY order cancelled
  if not filled within 10 s.
- Its own caps on top of the engine's: per market 7 orders and EUR 300 of
  premium a day (CAC 40 ask <= 30 points, AEX <= 3), EUR 600 a day in all, 4
  open orders, each option once a day, decisions older than 3 s skipped, orders
  only from 14:59 Paris until 20 s before the 16:00 expiry. Arbitrage pairs go
  whole or not at all. A restart reloads the day's ledger, so caps never reset.
- Stop at once: `touch data/ibkr-paper/STOP` (no new orders, open ones
  cancelled); delete it to resume. Or `sudo systemctl stop window-ibkr-paper`.

Records: `data/ibkr-paper/<date>/<stream>.jsonl` (order, status, fill,
commission, cancel, reject, skip with the reason) and `session.jsonl`.
Scoreboard: `pnpm euronext:paper` (shadow decisions against paper fills, both
settled at the official EDSP). The 16:55 summary adds a paper line, and the
5-minute watchdog warns when the paper gateway is not logged in (or, never
expected, logged in to the live account) while the service runs.
`pnpm ibkr:paper --check` verifies the paper account and asks IBKR for a
what-if preview of one AEX option buy (commission, trading permission): IBKR
places nothing for a what-if order. `--dry` writes the orders without any
connection.

Setting up the paper gateway (once):
1. Start a second "IB Gateway" from the menu (the live one keeps running).
   Choose IB API and **Paper Trading**, log in with the normal username and
   password (worked 2026-12-11), accept the paper-account warning. Logging in
   did not disturb the live gateway or the recorders.
2. Configure > Settings > API > Settings: socket port **4002**, **untick
   "Read-Only API"** (on this paper gateway only), keep "Allow connections from
   localhost only". Lock and Exit: **Auto restart**. A new gateway's default is
   to log off at 23:45: the first paper gateway simply closed then.
3. `pnpm ibkr:paper --check` must say CHECK PASSED (2026-12-11 23:51: passed,
   what-if commission EUR 1.50 for one AEX daily option; the engine assumes
   EUR 2 until real fills say otherwise). A permission error means
   index options are not enabled: Client Portal > Settings > Trading
   Permissions, Options for the Netherlands and France. Paper accounts take
   the live account's permissions.
Market data on the paper session is not needed (prices come from the live
feed; a paper session competing with the live one gets error 10197 for data).

### First paper day, Monday 2026-12-14

- **The CAC 40 Monday daily was never quoted.** P14 listed 116 options on
  Friday night, but all day there was not one bid, ask or trade. Neither the
  recorder nor IBKR's 5-second history saw any. The feed is not the problem:
  Friday's recording held over 700,000 option quotes. So the CAC 40 engine
  had nothing to trade. If Mondays stay unquoted, the CAC 40 has four expiry
  days a week.
- **AEX A14: one buy, the first paper trade.**
  - At 15:33:20 Paris the engine bought an in-the-money put at the ask,
    0.14 points under its fair value (P(ITM) 0.84, spot from the future).
    The market maker had widened its quote during a fast drop.
  - Paper: the order went 253 ms after the decision and filled at its limit
    544 ms later. Commission EUR 1.50.
  - EDSP 1106.86 (official = rebuilt), so the put paid 0.14. Result EUR
    −82.50 on paper, −83 in the shadow.
  - Live shadow against replay: the same single decision, the same EDSP.
- **The chain study cannot see a fill like this.** That ask lasted less
  than one of IBKR's 5-second bars, and the study prices each bar at its
  worst, so it shows 0 trades for the day. The recordings are the reference.
  The study is a conservative screen, not the scoreboard.
- **Commission:** EUR 1.50 per AEX option. The engine assumes EUR 2, which
  is cautious by 0.50.
- **AEX model buys so far: three, all lost.** 12-09 −66, 12-10 −72, 12-14 −83.
  - Each had a model edge of only 0.12-0.14 points after fees.
  - The quotes were tight on 12-09 and 12-10 and wide on 12-14.
  - Each time the market maker's price was the better one.
  - Live shadow AEX, three days: 3 trades, 1 winner, EUR −76 (−20.6% of
    premium).

  Three is too few to act on. If the next ten AEX model buys also lose on
  balance, raise the AEX edge floor (0.1 point now). That decision is to be
  made on those new days, not by refitting these three.
- **Spread width does not separate winners from losers.** The AEX losers on
  12-09 and 12-10 had spreads of 0.02-0.06. The CAC 40 trades, winners and
  losers alike, all had spreads of about 7 points. So no spread filter.
- **CAC 40 engine, four days (three of them quoted):** 6 trades, +EUR 142.
- **The CAC 40 dailies are thin, the Friday weekly is not.** Strikes with
  any quote in IBKR's history: P9 (Wed) 23 of 82, P10 (Thu) 21 of 68, 2PX
  (Fri weekly) 130 of 130, P14 (Mon) 0 of 116. Most of the +EUR 142 came
  from the Wednesday and Thursday dailies, on a minority of strikes. A daily
  has no quotes on the evening before its expiry either (P14 after Friday's
  roll: one trade, no quotes; P15 after Monday's: none), so an empty evening
  says nothing about the next day. The AEX daily A15 was fully quoted right
  after Monday's roll.
- **AEX ATM straddles, four days:**
  - From 15:10 to 15:30 the mid was 0.25-0.64 points above our fair value.
  - Selling at the bids still lost at every checkpoint: the spread costs
    more than that premium.
- **Fixed:** the engine wrote an empty day result on Saturday, when no
  option expires. These showed up as "pending" rows in `pnpm euronext:shadow`.
  Days without an expiring option now get no result. Deployed 16:49 UK. The
  two empty Saturday files were moved out of `data/ibkr-shadow/`.

## Getting ready for live trading (built 2026-12-15, never used)

The plan on 2026-12-15 was to start real trading on the first trading day
after the holidays, Monday 2027-01-04. Four expiry days cannot show that the
engine has an edge, so the start was built to be small and to stop by
itself: the strongest signals only, one contract per order, and loss limits
written into a file only the account holder can create. The project closed
the same evening, before any of it went live.

### The strong profile (`<stream>-strong`)

The same engine with a near-certainty rule on top (`winProb` in
`WindowEngineConfig`; `CAC40_STRONG_DEFAULTS`, `AEX_STRONG_DEFAULTS`):

- A model buy must still pay back its ask and fee with 95% probability when
  the engine's standard deviation is multiplied by 1.5, at the least
  favourable of three settlement means: ours on the future-implied spot, ours
  on the index itself, and the market's forward where the parity filter has
  one. It must also clear twice the usual edge. Both numbers were set as a
  statement of "near-certain" before running them, not fitted to results.
- An arbitrage pair (call K1 + put K2 > K1 for less than K2 − K1) must lock
  in at least EUR 10 after fees. A pair first seen too thin is looked at
  again at every step while it stands. A leg already held can complete one
  pair only (it used to be able to complete several).
- Evaluated every second, not every 5 s; no hypothetical sells.
- Each arbitrage leg carries its model value (`value`) and the other leg's
  conId (`pairWith`), so an executor can tell the stale leg from its hedge.

It runs inside both recorders next to the ordinary shadow, as its own files
(`data/ibkr-shadow/<date>/ibkr-cac40-strong.jsonl`, `ibkr-aex-strong.jsonl`;
off with `IBKR_SHADOW_STRONG=0`). The ordinary shadow is unchanged, so its
evidence stays comparable. Replay: `pnpm euronext:chain --profile strong`.

On the four saved days (IBKR 5-second history, worst of each bar):

| | Ordinary profile | Strong profile |
|---|---|---|
| CAC 40 | 6 trades, EUR +142.32 | 5 trades, EUR +184.45 |
| AEX | 2 trades, EUR −138 | 0 trades |

It keeps the 12-09 arbitrage pair (a call and a put 25 points apart, for
several points under their certain payoff), the 12-09 8355 call (96.7%
stressed) and the 12-10 pair (30 points apart, for 2 points under), and drops
the 12-11 weekly put and every AEX buy. Four days with two stale-quote days
in them: this says the rule does what it was written to do, nothing about
how often such days come.

### The live executor (`pnpm ibkr:live`)

`src/ibkr/orderExecutor.ts` is the order handling the paper account has run
since 2026-12-11, moved into one class shared by paper and live.
`src/ibkr/liveExecutor.ts` and `liveMain.ts` add what stands between it and
real money. Nothing reaches the live account unless all of these hold:

1. **The gateway.** The live IB Gateway's "Read-Only API" stays ticked until
   the account holder unticks it in the gateway window; IBKR rejects every order until
   then, whatever any program does. A read-only rejection also stops the
   executor sending more until it reconnects.
2. **The arming file** `data/ibkr-live/ARMED.json`, written only by
   `pnpm ibkr:live --arm` in a terminal (no piped input, no `--yes`), with
   the phrase "LIVE TRADING ARMED BY THE ACCOUNT HOLDER" typed by hand. It holds the
   dates it is valid for (at most 31 days, then it must be armed again), the
   markets, the kinds of decision, and the limits. `--disarm` deletes it.
   Without it the executor waits and does not even connect.
3. **The account pin.** The arming file keeps a SHA-256 hash of the account
   that was logged in when it was written. A session of any other account
   (or a paper account, or several accounts) is refused for good, exit 3,
   no restart. The account number is never stored or logged.
4. **Limits** from the arming file: cash per trade and per day, and a net
   loss per Monday-to-Sunday week and in total after which it stops by
   itself. Until a day is settled its options count as lost in full, except
   a bought call-and-put pair, which counts only beyond what it is certain to
   pay. Each day's fills are settled at the EDSP from the engine's result
   record (`settle` records).
5. **The stop file** `data/ibkr-live/STOP`: no new orders, open ones cancelled.

How it trades: the strong streams only; buy only; 1 lot per order; limit at
the ask the engine saw, **immediate-or-cancel** (an order never rests in the
book, where only a worse market would fill it); at most 1.5 s from decision to
order; an arbitrage pair **stale leg first**: the leg furthest under its value
goes first and its hedge only once that leg has filled, so if the stale quote
is not really there nothing is bought at all. A lone pair leg goes only if this
executor's own order for the other leg filled that day. `--status` shows the
arming, the limits, the fills and the settled result; `--check` asks IBKR for
a what-if preview of an IOC buy (accepted on the paper account, 2026-12-15).

**More than one contract (built 2026-12-15, off by default).** An arming file
may carry `maxLots` (`--arm --lots N`, 1 to 10; absent = 1). An order then
buys as many contracts as that allows AND the engine saw on offer on every
leg, fewer when only fewer fit the per-trade, per-day and loss limits (all of
which count every contract). A part-filled order keeps only the premium of
what it bought; a pair's hedge is sent once, for as many contracts as its
stale leg bought. The executor's own daily premium caps (`LIVE_MARKETS`,
EUR 300 a market) are code, on purpose: sizing up beyond them is a deliberate
change, to be made only after live results justify it.

**Scale-up rules (proposed 2026-12-15, written before the evidence; the
account holder decides each step).** The hypothesis came from the 5-second history of
2026-12-09 to 12-14: the profit is in stale quotes on CAC 40 dailies (strong
profile there: 5 trades, EUR +184 in 4 days; fresh-quote buys on the AEX all
lost). Those days suggested the idea, so they do not count as its proof.

- What is counted: every decision of the strong profile on our own recordings
  from 2026-12-15 on (`scripts/euronext-signal-capacity.ts --profile strong`),
  a pair as one decision, at 1 contract, settled at the official EDSP with
  fees. The test is one-sided: mean result per decision above zero.
- No tuning during the count: a change to the strong profile restarts it.

| Size | Evidence needed first |
|---|---|
| 1 contract, live | IBKR permission and the account holder's arming (the EUR 100 loss limit is the gate) |
| 2 contracts | 20 decisions with the mean above zero at 90 % (t >= 1.28); 10 live orders sent with at least half filled; live result per filled decision at least half the shadow's for the same decisions |
| 3 contracts | 35 decisions at 95 % (t >= 1.645); a pair's hedge filled after at least 9 in 10 first-leg fills; cash for 3 x the largest day's premium above the USD 500 data floor |
| more | 60 decisions at 99 % (t >= 2.33), then one contract more per 20 further decisions while 95 % holds |

- Step down or stop: the loss limit is reached (stop until reviewed); after 20
  decisions the mean is not above zero (stay at 1 or stop); a live calendar
  month loses more than EUR 100 (back to 1).
- The project's target, "GBP 1,000 a month", is supported when, at the size then armed, the mean
  daily result over the last 40 expiry days x 21 is at least EUR 1,200 with
  its 90 % lower bound above zero. It is achieved when a calendar month has
  banked it.

**Rehearsal.** The same program on the PAPER gateway and account
(`--rehearsal`, client 33, `data/ibkr-live-rehearsal/`, its own arming file
with the default limits: EUR 300 per trade and per day, stop after EUR 200 a
week or EUR 300 in total). It runs as `window-ibkr-live-rehearsal.service`
on every expiry day from 2026-12-15, so every lock and limit is exercised
before any real order exists. The live service file
(`deploy/window-ibkr-live.service`) has no `[Install]` section: it cannot
start at boot and is not installed.

### What IBKR and Euronext rules mean for it (research, 2026-12-15)

Notes with sources: `research_notes/Live readiness January 2027/`.

- **Market data needs USD 500 of equity.** IBKR switches live market data
  off below that. With about GBP 500 in the account (about USD 630), a net
  loss much over EUR 100 would leave the recorders, and so the engine, on
  delayed data. The `--arm` defaults are therefore EUR 100 for the weekly and
  the total loss limit (EUR 300 per trade and per day stay: a bought pair's
  cost is mostly certain to come back). A larger deposit is the other way out.
- **Euros.** IBKR UK cash accounts convert GBP automatically for buy orders
  (AutoFX), but its FAQ says this works on the equity segment, and Euronext
  index options sit in IBUK's covered-products account: not confirmed. Safer:
  convert GBP to EUR in Client Portal ("Convert Currency") before Wednesday
  30 December (FX settles T+2). Cost about USD 2.
- **Fees:** IBKR fixed pricing is EUR 1.50 per CAC 40 or AEX option (the
  paper fill of 12-14 showed the same); no cancel fee on Euronext; an option
  expiring in the money pays commission again, one expiring worthless does
  not. Options settle T+1.
- **Orders:** limit and IOC are native on MONEP and FTA; IBKR lists combo
  (two-leg) orders as US-only, hence the executor's stale-leg-first pairs.
  Ticks: CAC 40 0.10; AEX 0.01 under 1.50, 0.05 from 1.50. Order precautions
  in the gateway (errors 109, 163, 164, 382, 383) can block API orders: check
  them when unticking Read-Only.
- **Cancellation risk.** Euronext can invalidate a trade at an
  "unrepresentative price", on its own or at a member's request within 30
  minutes (EUR 250 per order to the requester; CAC 40 daily tolerance ±7
  points under 50). The legs of a pair are judged separately, so one could be
  cancelled and the other kept: the most that costs is the kept leg's premium.
  Euronext's public message log (2019-2026) shows no cancelled order-book
  trade in a CAC 40 or AEX daily or weekly option. The market maker's fixed
  7-point quotes are exactly the maximum spread its scheme allows, and quotes
  on the book are firm.
- **Gateway.** The daily restart needs no login; IBKR invalidates sessions
  every Sunday 01:00 New York time (06:00 UK), after which a manual login is
  needed. Logging in to Client Portal with the gateway's username can stop the
  gateway reconnecting after its next disconnection. Both gateways share
  `~/Jts/jts.ini`; on 2026-12-14 only the live one came back from the 23:45
  restart. Fix: a separate settings directory for the paper gateway (one
  fresh login).
- **Paper fills** are simulated from the top of the book, never sent to an
  exchange: they cannot show whether a stale quote would really have filled.

### The go-live checklist (never run)

- Check in IBKR that the live account may trade French and Dutch index
  options (Euronext publishes English KIDs for them; options level 2 covers
  buying calls and puts).
- Convert some GBP to EUR before 30 December, or accept the AutoFX
  uncertainty.
- Choose the limits, or deposit more so that losses cannot take the account
  under USD 500.
- On the day: untick "Read-Only API" (and look at the order precautions) in
  the live gateway, then `pnpm ibkr:live --check`, then
  `pnpm ibkr:live --arm`, then start `window-ibkr-live`.

### Year-end calendar (checked 2026-12-15)

Thursday 24 and 31 December are half days (index options trade 09:01-13:55
CET); 25 December and 1 January are closed. Euronext lists **no expiry on a
half day**: the fourth-Friday weeklies (4PX, AX4) expire on Wednesday 23
December and the December end-of-month options (PEOM, AEOM) on Wednesday 30
December, both at 16:00 with the normal EDSP. No daily is listed for a day
on which a weekly, monthly or end-of-month option expires. The recorder
always follows the next listed expiry across every class, so it needs no
change. Monday 4 January is the first trading day of 2027. Daily classes run
P1-P30 and A1-A30.

## Plan

1. Done 2026-12-10: model, calendar, daily rule check, free collector.
2. Built 2026-12-10: the IBKR recorder (`pnpm ibkr:record`, below). Its own
   event format (IBKR sends level-1 ticks, not books); the replay adapter
   comes once recordings exist. The account was a cash account, so live
   trading would have been buy-only: the replay reports buy-only results
   separately.
3. Faster since 2026-12-11: the settlement model is checked on six months of
   IBKR history instead of waiting for recordings; the live shadow scores the
   engine's buy-only decisions on every CAC 40 and AEX expiry from now on.
   The verdict on the market's quotes needs recorded expiry days (IBKR keeps
   expired options for about two days): each business day adds two (CAC 40, AEX).
4. Built 2026-12-11: paper trading of the engine's buy decisions
   with its own limits (above). First paper trade on Monday 2026-12-14:
   1 AEX buy, filled in 0.8 s, EUR −82.50. Paper runs every expiry day from
   now on.
5. Real money: planned from Monday 2027-01-04 through the live executor
   above, with the rehearsal running the same code on the paper account until
   then. The project closed on 2026-12-15 instead (next section).

Also checked: Eurex EURO STOXX 50 options (OESX, EUR 10 per point) settle on
the average of index values 11:50-12:00 CET (monthly, weekly Fridays, month
end) and trade until 12:00 on expiry; Eurex's daily options (OEXP) settle on
the 17:30 closing auction, not an average. A second candidate, Fridays only.

## How it ended (2026-12-15)

The project closed on the evening of 2026-12-15, before any real-money
order. What the six days established:

- **The settlement rules are exactly as published.** The CAC 40's 81-value
  mean and the AEX's 31 one-minute values reproduced Euronext's official
  EDSPs to the cent, from Euronext's own download and from IBKR's history.
- **The model is right, and so is the market.** In the liquid AEX classes the
  market maker's mids sat within 0.02-0.03 points of the model's fair values
  through the window. It prices the averaging exactly as we do, so the window
  holds no free money there. The AEX model buys lost on balance: live
  shadow 3 trades, 1 winner, EUR -76; chain study EUR -138; the one paper
  fill EUR -82.50.
- **The only profit was stale quotes in thin CAC 40 dailies.** On two days
  (12-09, 12-10) a market maker left 7-point-wide quotes standing while the
  index moved, and buy-only arbitrage pairs appeared. Strong profile, four
  days of IBKR history: 5 trades, EUR +184.45. Ordinary profile: 6 trades,
  EUR +142.32.
- **Capacity is tiny.** Euronext's public daily statistics show the CAC 40
  daily options traded about 3.4 lots a day in 2026 (821 lots in 215 trades
  over the year, on 85 of 244 trading days). Many daily strikes, and some
  whole Monday dailies, had no quote all day. Asks on the profitable signals
  were 2-21 contracts. An all-day scan of about 55,000 seconds of AEX quotes
  and 21,800 seconds of the CAC 40 weekly found no buy-only locked pair worth
  EUR 10 or more. Replays without limits gave about 0-1 buys per market-day,
  and the strong live streams made no decision in 7 market-days.
- **Proof would take months.** At that rate a confident yes or no needs months
  of expiry days. Euronext's historical tick data would shorten that, but
  Euronext's data team does not sell to private individuals.

Even if the stale-quote edge is real, it is worth tens of euros on a good day,
a few days a month, and it cannot be scaled up. The target that drove the
project, GBP 1,000 a month from a small account, is out of its reach. The
wider search for other routes reached the same conclusion
([reports/Other edges for a small UK account.md](reports/Other%20edges%20for%20a%20small%20UK%20account.md)).

All services were stopped and disabled that evening. The code, the tests and
this record stay as they are. To pick it up again, start with the recorders
(`deploy/window-ibkr-record*.service`), then the paper executor. The live
executor's locks are described above and are deliberately strict.
