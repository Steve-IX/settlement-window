# Settlement Window

A month-long research project into one idea: **trade options during the
window in which their settlement price is averaged**, while part of that
price is already fixed and the rest can be priced almost exactly.

It ran from early December 2026 across three venues and ended on
2026-12-15 on Euronext CAC 40 and AEX index options, traded through
Interactive Brokers (IBKR). Everything in it works and is tested: market-data
recorders, the settlement model, replay studies, a live "shadow" engine, a
paper-trading executor and a locked-down live executor. **It found no edge
large enough to trade, and no real-money order was ever sent.** This
repository is published as a record of what was built, measured and learned.

> Not financial advice. Options can lose their whole premium. The live
> executor is here to read, not to switch on.

## The idea

Many derivatives settle on an *average* of their underlying over a window,
not on a single print:

| Contract | Settlement |
|---|---|
| Euronext CAC 40 index options | mean of the 81 index values from 15:40:00 to 16:00:00 Paris (every 15 s) |
| Euronext AEX index options | mean of the 31 one-minute values from 15:30 to 16:00 Amsterdam |
| Deribit BTC and ETH options | mean of 450 index samples from 07:30:00 to 07:59:56 UTC (every 4 s) |
| Polymarket crypto "Up or Down" markets | 60-second time-weighted average of a Chainlink price |

Ten minutes into a 20-minute window, half of the settlement is already
known. What remains is the average of the *rest* of the path, whose spread
is far smaller than the spread of the index itself, and it can be computed
in closed form. A market maker who quotes off the live index rather than the
running average misprices the option by a measurable amount. The engine
prices every expiring option off that settlement distribution and buys when
an ask is cheap enough after fees.

## One idea, three venues

| Venue | Dates | What was built | What stopped it |
|---|---|---|---|
| Polymarket crypto Up/Down | before Dec 2026 | A low-latency engine for the 60-second-average markets (retired; not part of this repository) | Polymarket lets UK users close positions only |
| Deribit BTC and ETH options | 4-10 Dec | Recorder, settlement-average pricing model, replay, Tardis.dev importer, two-year trade study, forward test | Deribit serves UK residents only as professional clients |
| Euronext CAC 40 and AEX options, via IBKR | 10-15 Dec | IB Gateway recorders, window engine, live shadow, six-month and ten-year history studies, paper executor, live executor with five locks | The edge was too small and too rare to be worth trading (below) |

The full lab notebooks are [DERIBIT.md](DERIBIT.md) and
[EURONEXT.md](EURONEXT.md).

## What was found

**The settlement rules are exactly as published.** Deribit's 450-sample
average was rebuilt every day for two years (BTC median error $0.13). Euronext's
CAC 40 and AEX settlement prices (EDSPs) were rebuilt to the cent from the
exchange's own download and from IBKR's history.

**On Deribit, the model picks winners, but someone else got there first.**
Across 14.2 million option trades over two years, window trades the model
favoured made +$48 per contract out of sample (BTC, 85% won) and +$18 in the
most recent year. These are prices at which *other* traders took liquidity,
the opportunity shrank about fourfold between the two years, and on the
first recorded expiry every two-sided quote was cancelled at 07:55, five
minutes before settlement. Since UK retail clients can't trade there anyway,
the project moved on.

**On Euronext, the market makers price the average exactly as the model
does.** In the liquid AEX classes, mid prices sat within 0.02-0.03 points of
the model's fair values through the window. The AEX buys the model did make
lost on balance (live shadow: 3 trades, EUR -76; the one paper fill:
EUR -82.50).

**The only profit came from stale quotes in thin CAC 40 dailies.** On two days
a market maker left 7-point-wide quotes standing while the index moved, and
buy-only arbitrage pairs (a call and a put that together must pay more than
they cost) appeared. The strict "strong" profile made 5 trades for
EUR +184 over four days of history. But Euronext's public statistics show
those daily options traded about **3.4 contracts a day** in 2026, many
strikes and some whole Monday expiries had no quote at all, and replays found
0-1 opportunities per market-day.

**Verdict:** where the market is liquid it is efficient, and where it isn't
there's almost nothing to trade. A real edge would be worth tens of euros on
a good day, a few days a month, and it can't be scaled. The project's target,
GBP 1,000 a month from a small account, was out of reach. A wider search of
68 alternatives reached the same conclusion:
[reports/Other edges for a small UK account.md](reports/Other%20edges%20for%20a%20small%20UK%20account.md).

## Lessons worth keeping

1. **Check access before building.** Two of three venues were closed to a UK
   retail client (a geoblock, a professional-client test). An hour of reading
   terms would have saved days.
2. **Count capacity before chasing an edge.** Exchanges publish daily volume
   statistics for free. Three contracts a day caps any strategy, however
   clever.
3. **Knowing the average is not an edge if everyone knows it.** Deribit
   broadcasts its own running estimate every 4 seconds.
4. **Price off the future, not the index.** IBKR's index prints lag: 15-second
   index changes correlate 0.71 (CAC 40) and 0.62 (AEX) with the future's
   changes 10-15 seconds earlier, and only 0.24 / 0.23 with simultaneous ones.
   Two "edges" on the first live day were just that lag.
5. **Market makers step back in the window.** The CAC 40 weekly lost its
   near-the-money quotes from 15:30; Deribit pulled everything at 07:55.
6. **Write the evidence rules before the evidence.** The scale-up thresholds in
   EURONEXT.md (t-statistics, decision counts, stop rules) were set before
   counting, with no tuning allowed during the count. Four days with two lucky
   ones prove nothing.
7. **Paper fills are not real fills.** IBKR simulates them from the top of the
   book, so they can't show whether a stale quote would really have filled.
8. **Make real money hard to reach by accident.** See the next section.

## How the live executor keeps money safe

`src/ibkr/liveExecutor.ts` sends nothing unless all five locks are open:

1. **The gateway.** IB Gateway's "Read-Only API" box must be unticked by hand;
   until then IBKR rejects every order, whatever the code does.
2. **An arming file**, written only interactively (no piped input), with a
   typed phrase, valid for at most 31 days, listing markets and limits.
3. **An account pin.** A SHA-256 hash of the account that was logged in when
   it was armed. Any other account, a paper account or several accounts are
   refused for good. Account numbers are never stored or logged.
4. **Loss limits** per trade, per day, per week and in total. Unsettled options
   count as lost in full until the settlement price is known.
5. **A stop file.** It blocks new orders and cancels open ones at once.

Orders are buy-only, limit at the ask the engine saw, immediate-or-cancel.
For an arbitrage pair the stale leg goes first, so if the stale quote isn't
really there nothing is bought. A rehearsal mode runs the same program on
the paper account.

## Repository layout

| Path | What |
|---|---|
| `src/euronext/` | Window engine, Euronext calendar, volatility and day profiles, official EDSPs, shadow-vs-replay comparison |
| `src/ibkr/` | IB Gateway recorder (CAC 40, AEX), option-chain tracking, paper and live executors |
| `src/deribit/` | Deribit recorder, settlement-average pricing model, replay, Tardis.dev importer, history studies |
| `src/shared/` | Clock, logger, gzipped JSONL recorder and reader, statistics, websocket helper |
| `scripts/` | Studies and reports: chain study, window study, futures lead, volatility forecast, signal capacity, scoreboards |
| `deploy/` | systemd units for the recorders, timers, paper and live executors |
| `tests/` | 217 unit tests (vitest), with synthetic data only |
| `reports/`, `research_notes/` | Desk research: faster evidence for Euronext options, live readiness, other edges for a small UK account |

## Running it

Requirements: Node 20 or later and pnpm 10. The Deribit parts need nothing
else (public data). The Euronext parts need an IBKR account, IB Gateway, and
Euronext market-data subscriptions on that account.

```sh
pnpm install
pnpm test && pnpm typecheck && pnpm lint

# Deribit: record public market data (BTC or ETH)
DERIBIT_CURRENCY=BTC pnpm deribit:record

# IBKR: check the gateway connection, then record (CAC 40 or AEX)
pnpm ibkr:record --check
pnpm ibkr:record --market aex

# Studies on recorded or downloaded days
pnpm euronext:quotes --date 2026-12-11 --symbol EOE
pnpm euronext:chain --symbol CAC40 --profile strong
```

Settings are environment variables; see `.env.example`. Recordings go to
`data/` and logs to `logs/`, both ignored by git. The units in `deploy/`
assume the repository at `/srv/settlement-window` and a user named `trader`:
edit both before installing them.

## Data and licensing

No market data is included. Data from IBKR is licensed for the subscriber's
own use, so the notebooks give results as edges, spreads and profit or loss,
never as recorded quotes. The settlement prices quoted are the official values
Euronext publishes. Test fixtures are synthetic.

Code: MIT licence (see [LICENSE](LICENSE)).
