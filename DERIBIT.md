# Deribit options: recorder and settlement model

Why Deribit: Polymarket does not let UK users open positions (its geoblock
lists the UK as close-only on the website and the API). Deribit's BTC and ETH
options settle on an **average** of its index, the same structure the Up/Down
engine was built for, on a professional derivatives exchange whose matching
engine is in Slough (Equinix LD4), a few milliseconds from this machine.

**Status: closed.** Recorded public market data and modelled only (2026-12-04
to 2026-12-15); nothing here places orders or needs an account. Deribit serves
UK residents only as *professional clients*, so the work moved to Euronext
index options, which settle on an average too ([EURONEXT.md](EURONEXT.md)).
The forward test and next steps below stopped when the project closed.

## How Deribit options settle

| Fact | Value | Source |
|---|---|---|
| Expiries | every day at 08:00 UTC (dailies, weeklies, monthlies, quarterlies) | instrument list |
| Delivery price | average of 450 index samples at **07:30:00, 07:30:04, ..., 07:59:56** UTC, each the latest index print ~20 ms after the sample time: fully known 4 s before expiry | **confirmed** 2026-12-05, BTC and ETH (below) |
| Running estimate | `estimated_expiration_price`, every 4 s: samples so far plus the current index projected over the rest; with one sample left it already equals the delivery price | measured |
| BTC index | weighted average of Coinbase 20%, Kraken 20%, LMAX 20%, a USDT proxy 40% (checked 2026-12-04) | `deribit_price_ranking` |
| Index updates | about once a second (every ~1.007 s), and only when the value changes | measured |
| Option style | "reversed" (inverse): premium and payout in BTC; a call pays max(F - K, 0) / F | instrument list |
| Trading fee | 0.03% of the underlying (0.0003 BTC/ETH per contract), maker and taker, capped at 12.5% of the option price | Deribit "Fees" page, edited 2026-12-03 |
| Delivery fee | none for BTC/ETH daily options; 0.015% (capped at 12.5% of value) for others, on in-the-money options only. "Daily" read as not a Friday expiry (the page is not explicit) | same |

**The edge idea carried over from Polymarket:** in the last minutes before 08:00
most of the 450 averaging ticks are already fixed, so the settlement price is
known to within cents, while option quotes may lag. Whether the market leaves
anything after fees, against professional market makers, is an open question
the recordings exist to answer.

**What the first expiry (2026-12-05) showed, and why it weakens that idea:**

- The known part of the average is **public**: Deribit itself broadcasts the
  running estimate every 4 s. Knowing the average is not an edge by itself.
- At **07:55:00.3-07:55:00.5** every two-sided quote on the expiring options
  was cancelled in one 100 ms batch (BTC: 100 levels, ETH: 78). From then to
  08:00 only minimum-price (0.0001) asks on far out-of-the-money options were
  left, so the final five minutes have no one to trade with. The
  tradeable window is 07:30-07:55, when 0-83% of the average is fixed.
- Between 07:30 and 07:55 the books were two-sided with a median spread of
  about $224 (BTC) and $8 (ETH). No quote was mispriced against the final
  payoff by more than the fee at 07:50 or 07:55.
- The 33 BTC expiring-option trades from 07:30 on (31 before 07:55, two
  stale deep in-the-money asks lifted at 07:59:01) made their takers about
  $950 in total after fees, held to settlement: one day and a few trades,
  nothing to conclude.

One day is one sample: the replay over many days decides. The idea that
remains testable is whether quotes in 07:30-07:55 price the *averaged*
settlement (whose spread narrows as samples are fixed) or the spot as if it
settled at 08:00 (too wide near the money).

## The recorder

```bash
pnpm deribit:record                      # BTC, foreground
pnpm deribit:record --currency eth --run-seconds 120
pnpm test:deribit                        # 53 tests: feed, tracker, settlement check, model, replay
```

On this machine it runs as two services (`window-deribit-record@btc`,
`@eth`; unit in `deploy/`, supervisor `scripts/deribit-record-forever.sh`),
which survive reboots and restart on failure:

```bash
systemctl status window-deribit-record@btc
tail -f logs/deribit-record-btc.log      # status line every 30 s
sudo systemctl stop window-deribit-record@btc window-deribit-record@eth
```

Recordings: `data/deribit/<YYYY-MM-DD>/deribit-<btc|eth>.jsonl.gz`, about
280 MB a day for BTC and 250 MB for ETH (measured). They are read with the
same crash-tolerant streaming reader as the Up/Down recordings:
`streamEvents(files, { inputTypes: DERIBIT_INPUT_TYPES })`.

### What is recorded (`src/deribit/types.ts`)

| Event | Source | Rate |
|---|---|---|
| `index`, `ranking` | settlement index and its constituents with weights | 1/s |
| `expiryEst` | Deribit's running estimate of the next delivery price, with ticks left/total | every 4 s |
| `book` | **full-depth** books of every option in the 2 nearest expiries (snapshot + changes) | 100 ms batches |
| `bookGap` | a missed book update: the book is resubscribed and a fresh snapshot follows | rare |
| `marks` | mark price and IV: tracked expiries on every update, whole chain once a minute | 1/s |
| `trade` | every BTC/ETH option trade | as they happen |
| `perp` | perpetual top of book, mark, index, funding (the hedge) | ~3/s |
| `dvol` | Deribit volatility index | 1/s |
| `lead` | Coinbase, Kraken, Binance spot with exchange timestamps (index constituents and proxies) | many/s |
| `instruments`, `instrumentState`, `tracking` | option listings, lifecycle, which books are recorded | on change |
| `delivery` | official delivery price after each 08:00 | daily |
| `clock` | local clock offset to Deribit's server clock | every 15 min |

Book integrity: every update's `prev_change_id` is checked against the
previous `change_id`. In the first live hour: 0 gaps; every book rebuilds
from its snapshot with no crossed prices.

Measured receive lag (median, exchange timestamp to this machine): Deribit
index 13 ms, Kraken 22 ms, Coinbase 53 ms, Binance 114 ms. Deribit publishes
its index once a second; its constituents tick many times a second, so the
index can be rebuilt slightly ahead of Deribit's own print.

### Daily settlement check

After each 08:00 expiry the recorder fetches the official delivery price and
re-verifies the rule: it rebuilds the price from the index prints it recorded
(the rule, and two controls: samples shifted to end at 08:00, and every
print), and backs each of the 450 samples out of Deribit's running estimate
to count how many of its own sampled values agree. The result goes into the
log and the recording (`audit` line `settlementCheck`):

```bash
grep 'Settlement check' logs/deribit-record-btc.log
```

"rule confirmed" means Deribit's backed-out samples average to the official
price to the cent, at least 98% of ours agree with them, and our rebuild is
within 0.02 bps. "RULE MISMATCH" would mean Deribit changed its method. A
window with any sample missing (the recorder was down) is reported but not
scored. The index is published only when it changes, so a missing print is not
missing data; a disconnect is, and no value is carried across one.

First check, 2026-12-05 (replayed through the current code):

| | Official | Our rebuild (rule) | Samples matching Deribit's | Controls (shifted / every print) |
|---|---|---|---|---|
| BTC | 44,857.87 | 44,857.85 (-$0.02) | 446 / 450 | -$0.57 / -$0.16 |
| ETH | 1,408.86 | 1,408.856 (-$0.004) | 447 / 450 | -$0.010 / -$0.000 |

The samples backed out of Deribit's estimate average to exactly 44,857.87 and
1,408.86. The few samples that differ fall on index prints landing within
milliseconds of the sample time. Any sampling delay from 10 to 30 ms gives
893-894 of 900; without the delay, 882.

### Robustness fixes from the first expiry

- At the daily 08:00 settlement Deribit sends `settlement` for **every**
  option, which then returns to `open`; only expiring ones go on to
  `delivered`. New listings start `inactive`. The recorder used to treat
  `settlement`/`inactive` as final, so it dropped live books and then reloaded
  them. Now only `delivered`/`closed`/... count, and only within an hour of
  the instrument's expiry.
- Each of those drops sent its own unsubscribe; dozens at once tripped
  Deribit's rate limit (`too_many_requests`, connection closed `over_limit`)
  on both feeds at 08:00:02. Every subscribe/unsubscribe now goes through one
  pacer (>= 350 ms apart), and book changes are merged into one diff.

## The settlement-average pricing model

`src/deribit/model/settlementPricing.ts`:

- `DERIBIT_SETTLEMENT` is the confirmed rule (`start` alignment, 4 s, 20 ms
  sampling delay).
- `settlementDistribution()` returns the mean and standard deviation of the
  delivery price at any moment: known ticks are fixed, future ticks follow a
  random walk from the current index estimate, with an exact closed-form
  variance. Tested against Monte Carlo before, during and at the end of the window.
- `optionValue()` prices calls and puts, inverse (BTC) or linear (USDC), with
  normal or fat-tailed (Student-t, 4 dof) settlement, plus the probability of
  finishing in the money. Tested against the closed-form normal price,
  put-call parity, and Monte Carlo of the BTC payout.

Inputs still to be measured from recordings: the index's short-horizon
volatility, and how far a rebuilt index leads Deribit's own.

## The replay

```bash
pnpm deribit:replay                                  # all of data/deribit, BTC and ETH
pnpm deribit:replay data/deribit --currency btc --latency 0,50,250 --json out.json
pnpm deribit:replay --help
```

`src/deribit/replay/` walks a recording in arrival order, so it knows exactly
what the recorder knew at each moment: the index prints so far and every
option book rebuilt from its snapshot and changes. A gap, a disconnect or a
book no longer tracked makes a book unusable until its next snapshot. A
silence over 5 s (nothing recorded at all) breaks the index and suspends the
books: each comes back when its next change follows on from the last one
(`prevChangeId`, so nothing was missed), else at its next snapshot. The last
index print holds for 60 s (`--index-stale-sec`): Deribit publishes the index
only when it changes, and in 2019-2021 BTC could go 10-20 s and ETH over a
minute without a print while the feed was up. Every second from 07:30 to 07:55 it prices each option of the
expiring series with the model (volatility: realized, 10-second returns over
the last hour) and:

- **Takers**, one per latency (default 0, 50 and 250 ms): when the model value
  beats the best quote by more than the fees, an order arrives `latency` ms
  later and fills only against what is in the book then. A resting quote can
  be taken once; after an order the option and side rest 10 s. Held to
  settlement.
- **A maker** (an upper bound): it improves the best bid or ask by one tick
  where the model leaves room after fees; a taker trade on that side while the
  quote is live is assumed to have traded with it.
- **Samples** every 30 s: bid, ask, Deribit's mark, the model value and a
  *naive* value (as if the index at 08:00 alone counted).

After the delivery price (recorded, or rebuilt by the rule) it reports, per
currency: the **naive share** (the slope of mid - model on naive - model:
0% = the market prices the average, 100% = it prices the 08:00 index), the
same for Deribit's mark, which of model, mid, mark and naive best predicts the
payoff, mispricing by distance from the money, a frictionless check, and the
simulated P&L per trader with an interval per expiry. The verdict needs at
least 20 expiries; below that the numbers are descriptive.

Tested on a generated market (`tests/unit/deribit/syntheticDeribit.ts`): when
the market maker quotes the naive value the replay measures a naive share of
~100% and the takers make money; when it quotes the model with a spread, the
share is ~0% and nobody trades. A fair market on a 0.0001 BTC tick still shows
an implied spread 1.3x or more the model's, which is why the naive share,
not the implied spread, is the headline.

**First expiry, 2026-12-05 (one day, descriptive only):**

| | BTC | ETH |
|---|---|---|
| Naive share of the book mid, 07:30-07:35 | 25% | 46% |
| Naive share of the book mid, 07:35-07:55 | -5% to 19% | -1% to 10% |
| Naive share of Deribit's mark, 07:30-07:35 / later | 107% / 18-50% | 234% / 3-57% |
| Taker fills (250 ms), P&L after fees | 6 sells of the 45000 put, -$254 | none |
| Maker (upper bound) | 2 fills, -$190 | none |

So after the first five minutes the order books priced the average, not the
08:00 index: the market makers know the settlement rule. Deribit's own mark
price is the naive one, but nobody trades at the mark. The quotes were wide
(the 45000 put at 07:55: $94 bid, $211 ask, model $160), and the model value
sat inside them. The BTC sells lost because the index fell about $200 through
the window; one day's path decides a single expiry.

## Historical data: Tardis.dev (checked 2026-12-05)

| | |
|---|---|
| Coverage | Deribit options since 2019-03-30; raw WebSocket messages as Tardis.dev's London recorder (GCP europe-west2) received them; Deribit in LD4 since 2020-04-09. Order books `.raw`: real time until 2026-08-11, then 1 ms, 10 ms, and 200 ms batches since 2026-11-20 |
| Free | the **first day of every month**, no key (data-feeds API and CSV). 83 of them have BTC and ETH options expiring (2019-11-01 to 2026-12-01; daily expiries began in early 2020, before that only Fridays) |
| Free limits | 2,000 requests a minute, at most 50 symbols per request, and a **data transfer allowance of about 335 MB**: past it, every request gets 429 code 277 "This account has reached its data transfer limit" with `retry-after` of about 30 days. Hit on 2026-12-05, mostly by Deribit's whole-chain mark prices; it resets around 2027-01-04 |
| Paid (USD/month) | "Options" plan: Academic 350, Solo 700, Professional 1,000, Business 3,000. Monthly billing reaches 4 months back, quarterly 12, yearly 4 years. Solo/Academic get CSV only (whole days: an options book day is 2.5-4.2 GB compressed); the API needs Professional |

### The importer (`pnpm deribit:tardis`)

```bash
pnpm deribit:tardis                                  # every free day with an expiry, BTC and ETH
pnpm deribit:tardis --currency btc --dates 2024-12-01
pnpm deribit:replay data/deribit-tardis              # replay them
```

`src/deribit/tardis/` turns each expiry day into a recording in the
recorder's own format, `data/deribit-tardis/<date>/deribit-<cur>.jsonl.gz`,
so the replay reads it like a day we recorded ourselves:

- **What it fetches** (50 symbols per request at most): the index and
  Deribit's running estimate from 06:25 (an hour of index before the window),
  the expiring options' trades from 06:25, and their order books **from
  00:00**. Tardis.dev's only book snapshots are at midnight (and after a
  reconnect), so books are rebuilt through the night and written as one
  snapshot each at 06:25. Deribit's `markprice.options` is the whole chain
  every second (about 30 MB per 10 minutes) and uses up the free allowance,
  so marks are opt-in (`--marks`); without them the replay's "mark" column is
  empty.
- **Specs and settlement**: tick sizes from Deribit's `public/get_instrument`
  (it still serves expired options), official delivery prices from
  `public/get_delivery_prices` (history back to 2016).
- **Integrity**: every book change must follow the previous change id, or the
  day records a `bookGap` and the book waits for a snapshot. A dropped
  Tardis.dev connection (an empty line in its data) makes the books of that
  request suspect until a change proves nothing was missed; a dropped index
  stream is written as a disconnect. Each day also re-runs the settlement
  check against Deribit's running estimate.
- **Resumable**: every response is cached in `data/tardis-cache/` (gzip), and
  `data/deribit-tardis/tardis-import.json` lists each imported day with its
  quality numbers; a rerun skips finished days and downloads nothing twice.
  Rate-limit 429s are waited out for the time Tardis.dev gives. When the
  transfer allowance runs out, the import stops, reports what it has, and
  carries on from the cache on the next run.
- **Older data differs**: 2019 book snapshots have no `type`, 2019-2022
  estimates and marks have no timestamps (the receive time stands in), and
  2019-2020 estimates have no sample counts. The shared converters in
  `src/deribit/messages.ts` handle both, for the live feed too.

Tested end to end on the generated market: served through a fake data-feeds
API that cuts every slice short, the import writes exactly the index, books
and trades the market had, and the replay of the import equals the replay of
the original, also when books are carried from midnight to the write start.

Sources: tardis.dev (pricing), docs.tardis.dev (Deribit details, billing, rate
limits), `api.tardis.dev/v1/exchanges/deribit` (channels, incidents),
support.deribit.com "Fees".

### First results: 11 imported expiries plus our own (2026-12-05)

`pnpm deribit:replay data/deribit-tardis data/deribit` over BTC 2019-11-01,
2020-03-01 to 2020-06-01, 2024-12-01 and 2026-12-05 (7 expiries), and ETH
2019-11-01, 2020-03-01 to 2020-06-01 and 2026-12-05 (6). Still descriptive:
a verdict needs 20 per currency.

| | BTC | ETH |
|---|---|---|
| Naive share of the book mid, 07:30-07:35 | 43% | 106% |
| Naive share of the book mid, 07:35-07:55 | 7% to 29% | 0% to 22% |
| Payoff RMSE, options in play (USD/contract): model / naive / mid / mark | 73.8 / 80.5 / 86.2 / 117.1 | 1.50 / 1.65 / 1.74 / 2.43 |
| Frictionless check (model vs mid, no fees): days positive | 5 of 5 | 4 of 5 |
| Taker 250 ms, current fees | 47 fills (37 sells), +$198; per expiry 95% interval -$79 to +$134 | 15 fills, -$3 |
| Taker 250 ms, imported days only, worst-case fees (0.04% + 0.015% delivery) | 28 fills (27 sells), +$385; interval +$4 to +$135 | 15 fills, -$3 |
| Maker (upper bound) | 7 fills, -$161 | none |

What it says so far:

- After the first five minutes the books price the average, in 2019-2020 as
  today; the first minutes of the window are where they lag (43% BTC, 106% ETH).
- The model predicts the payoff better than the mid and far better than
  Deribit's mark, and beats the mid without fees on almost every day.
- The BTC taker profit is nearly all **sells into rich bids** (2020-05-01
  +$156, 2024-12-01 +$243): the books priced far more spread than the index
  then showed (implied sd 4-14x the model's). That is selling short-dated
  volatility: it wins small and often and loses on a fast move, as on
  2026-12-05 (-$254 when BTC fell $200). Seven expiries cannot tell a premium
  from luck; the interval spans zero.
- Old-day caveats: 2019-11-01 ETH had index gaps of up to 74 s (1,105 of 1,501
  decisions skipped); Deribit's trading fee was 0.04% until 2020-08-24 (hence
  the worst-case run); marks were not imported for the old days. Per-day
  naive shares on old days are noise (few options in play): read the totals.

## Forward test (paper trading, from 2026-12-06)

`deploy/window-deribit-forward.timer` runs `pnpm deribit:forward` daily
at 08:15 UTC: it replays the expiry the recorders just captured, with the
code and settings of that morning (each result records its git commit), and
rewrites `data/deribit-forward/scoreboard-{btc,eth}.txt`. Only expiries from
2026-12-06 count: the code was developed on the earlier ones. No orders are
sent; it is the forward, out-of-sample half of the replay.

**Day checkpoints.** Deribit sends a book's snapshot only when it is
subscribed, and the recorders run for days, so a day's file used to hold
changes to books whose snapshots were in an older file. Since 2026-12-05
13:33 UTC the recorder starts each UTC day's file with a checkpoint: the
chain, the tracked set and every intact book as a snapshot
(`src/deribit/bookState.ts`). A one-day replay then needs only that day's
file (the forward script reads the day before for older recordings). Tested:
a replay starting from a checkpoint equals the replay of the whole recording.

## Free trade history (history.deribit.com, checked 2026-12-05)

`public/get_last_trades_by_currency_and_time` serves every Deribit trade
back to early December 2024, free, with the index price at each trade (the
per-instrument call keeps less; nothing before ~2024-12-02). No order books.
That is about 730 daily expiries per currency, recent market, for:

```bash
pnpm deribit:history fetch       # option trades (24 h before each expiry) + futures 07:00-08:00 (index path)
pnpm deribit:history sellers     # every short-dated option trade, held to settlement, after fees
pnpm deribit:history calibrate   # the settlement model's forecasts against the official price
pnpm deribit:history window      # window trades valued by the model: does it pick the winners?
```

- **Index path**: the index price on every futures trade (perpetual and
  dated), 07:00-08:00, about one print a second (p99 gap 1.5 s on the days
  checked).
- **sellers** (`src/deribit/research/optionTradePnl.ts`): each trade is a
  price someone dealt at; held to expiry and settled at the official price it
  gives the P&L of taking either side as taker (pay the ask / hit the bid)
  or as maker (an upper bound: queue ignored, adverse selection included).
  Intervals bootstrap whole days (a day's trades share one delivery price).
- **calibrate** (`calibration.ts`): z = (official - model mean) / model sd
  at times before expiry; a right model gives sd 1 and 90% within 1.645.
  Also checks our rule against the official price every day.
- **window** (`windowTrades.ts`): every trade in the expiring options inside
  the window, valued by the model and by the naive model at that moment.
  Trades the model favours should earn more, realised close to predicted;
  the naive model is the control (if it selects as well, the gain is a
  volatility premium, not the averaging).

Tested on generated markets: the calibration of a random walk comes out at
sd(z) 1.02-1.11 with the naive forecast miscalibrated both ways; window bids
priced on the naive value give the model a positive edge it then realises.

### Results (2026-12-05): two years, ~730 expiries per currency

Option trades: 14.2 million (all of them, BTC and ETH, 2024-12-04 to
2026-12-04); index paths from 11 million futures trades. Fees as today.

**The rule holds every day.** The average of our 450 samples, taken from the
index on futures trades, against the official price: BTC median error $0.13
(recent year) / $0.21 (earlier year), 0.02 bps; ETH $0.01.

**Volatility model, recalibrated.** Deribit's index is an average of
exchanges, so it is smooth: the variance per second of its 60-120 s moves is
1.25x (BTC) / 1.17x (ETH) that of 10 s moves, and the old estimator (10 s
returns) made the forecast spread too narrow (sd of z 1.3-1.6). Chosen on the
recent year by log score, tested on the earlier one: **60 s returns, t4
tails, volatility x1.15** (now the replay's default). Out of sample (Dec 2024
- Nov 2025), sd of z by window bucket (30-20, 20-10, 10-5, 5-1 min left):

| | old (10 s, normal, x1) | new (60 s, t4, x1.15) |
|---|---|---|
| BTC | 1.59, 1.16, 1.34, 1.29 | 1.22, 0.89, 1.02, 0.99 |
| ETH | 1.53, 1.08, 1.11, 1.06 | 1.21, 0.88, 0.87, 0.87 |

**Window trades: the model picks the winners** (`window`; taker's side of
every screen trade in the expiring options, 07:30-08:00, held to settlement,
after fees; USD per contract; intervals bootstrap days):

| | BTC Dec 24-Nov 25 (out of sample) | BTC Dec 25-Dec 26 | ETH Dec 24-Nov 25 | ETH Dec 25-Dec 26 |
|---|---|---|---|---|
| every trade | +7.28 [-6.29, +27.06] | -6.13 [-13.39, +0.52] | +0.47 | +0.05 |
| model edge > $0 | **+48.22** [+24.54, +85.95], 85% won | **+17.82** [+11.00, +25.04], 82% | **+1.99** [+1.47, +2.52] | **+0.83** [+0.57, +1.11] |
| model edge > $5 (predicted) | +55.50 (50.50), 4,652 trades | +22.83 (30.68), 1,218 trades | +11.15 (11.61) | +6.03 (6.97), 12 trades |
| model edge <= $0 | -35.77 | -35.80 | -1.22 | -0.72 |
| naive edge > $0 (control; predicted) | +18.24 (79.92) | +5.63 (39.34), not significant | +1.05 (3.41) | +0.52 (1.38) |
| model > 0 but naive <= 0 | +52.86 | +15.04 | +1.05 | +0.74 |
| naive > 0 but model <= 0 | -24.03 | -18.93 | -1.20 | -0.49 |

Realised P&L tracks the model's predicted edge decile by decile in both years
(BTC out of sample: +4.33 -> +4.78, +8.26 -> +9.16, +13.82 -> +14.20; ETH top
decile +6.93 -> +6.44). Where the two models disagree, the averaging model is
right: the gain is the averaging, not a plain volatility premium. The old
volatility settings select almost as well (+$21.24 vs +$22.83 for > $5,
recent year), so the result does not come from tuning.

**What it does not say yet.** These are prices at which someone else took
the liquidity: capturing them means getting there first, which the forward
test (our latency, live books) and the January Tardis books will measure.
The opportunity is shrinking: model-favoured BTC window trades summed to
~$122k (3,204 contracts) in the earlier year, ~$28k (1,282 contracts) in the
recent one, had one taken every one of them; window trade counts fell ~4x.
Selling 1-2 sds out of the money in the window was profitable in every
half-year (BTC +$6-8.5 per contract, 92-98% won) but with a worst day of
-$121 per contract. And trading on Deribit needs professional-client status
(UK).

## Next steps (as planned when the project closed; none were taken further)

1. ~~Rule~~, ~~replay~~, ~~Tardis importer~~, ~~free 2-year history~~: done
   2026-12-04/05. The model's edges in the window are real in two years of
   trades, out of sample, and calibrated; the averaging, not the volatility
   premium, explains them.
2. **Forward test** (running from 2026-12-06): does the edge survive our
   latency and live books? Read `data/deribit-forward/scoreboard-*.txt`.
3. **January (~2027-01-04)**: `pnpm deribit:tardis` for the ~77 remaining free
   Tardis days: order books, so the replay can measure what a taker at our
   latency would actually have filled.
4. **Capacity and risk**: size by the depth at the bid (not only the traded
   amount), cap the loss of a bad day (worst day -$121 per contract on OTM
   sells), and price the decay of the opportunity.
5. **Only then, and only the owner's decision**: Deribit professional-client
   application (truthful answers), testnet execution, then a small live stake.
