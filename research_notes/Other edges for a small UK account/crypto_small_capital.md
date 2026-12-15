# Crypto trading and yield for one UK retail resident with GBP 500 to 3,000 (as of 15 December 2026)

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Sourcing convention: "(opened)" means I read the page itself. "(snippet)" means the figure came from a search-result summary and I did not open the page, so treat it as a lead to confirm. All GBP-per-month figures are my own arithmetic and sit under Inferences.

## 1. Bottom line: can anything here plausibly earn GBP 1,000 a month on GBP 500 to 3,000?

### Takeaway
No. GBP 1,000 a month is a 200% monthly return on GBP 500 and 33% a month on GBP 3,000; nothing that is both lawful for a UK retail resident and supported by independent evidence comes within two orders of magnitude of that. The legal strategies with real evidence (staking, stablecoin lending, low-turnover trend following) yield roughly GBP 1 to 17 a month on GBP 500; the strategies with high headline returns (funding/basis carry, MEV, liquidations) are either closed by UK rules or won by a handful of specialist firms.

### Cited Findings
- BIS working-paper estimate: 73 to 81% of retail crypto-app users had likely lost money on their crypto investments (data to late 2022) — [Bloomberg on the BIS working paper](https://www.bloomberg.com/news/articles/2022-11-16/vast-majority-of-retail-investors-in-bitcoin-lost-money-bis-says) (snippet); the follow-up bulletin says a majority of crypto-app users in nearly all economies lost money on bitcoin holdings, Aug 2015 to Dec 2022, and that retail bought during the 2022 crashes while large holders sold — [BIS Bulletin 69](https://www.bis.org/publ/bisbull69.htm) (snippet).
- Brazilian regulator data on everyone who started day trading index futures in 2013 to 2015 and persisted 300+ days: 97% lost money, about 0.4 to 0.5% earned more than a bank teller, and there was no evidence of learning. Not crypto, but the cleanest population study of retail short-horizon trading — [Chague, De-Losso, Giovannetti, "Day trading for a living?"](https://ideas.repec.org/p/fgv/eesptd/525.html) (snippet).
- The FCA estimated its retail crypto-derivatives ban would reduce retail harm by GBP 19m to 101m a year — [FCA PS20/10](https://www.fca.org.uk/publications/policy-statements/ps20-10-prohibiting-sale-retail-clients-investment-products-reference-cryptoassets) (opened).

### Inferences
- Required return arithmetic: GBP 1,000/month = 200%/month (2,400%/yr simple) on GBP 500; 33.3%/month (400%/yr simple, about 31x compounded) on GBP 3,000. Capital needed for GBP 12,000/yr: GBP 240,000 at 5%/yr, GBP 60,000 at 20%/yr, GBP 12,000 at 100%/yr.
- Summary of verdicts (detail and sources in the sections below). "GBP/month" is a realistic central range, not a promise; several have negative expected value.

| Candidate | Status for UK retail | GBP/month on 500 | GBP/month on 3,000 | Verdict for GBP 1,000/month |
|---|---|---|---|---|
| Cross-exchange spot arbitrage | Open | about 0 or negative | about 0 or negative | Implausible |
| Triangular arbitrage | Open | negative after 3 fee legs | negative | Implausible |
| Market making on thin pairs | Open | roughly -20 to +20, unproven | unproven | Implausible; marginal as an experiment |
| Stablecoin de-peg trades | Open | 0 most months; 25 to 75 in a rare event | 150 to 450 in a rare event | Implausible as income |
| Listing/announcement trading | Open in principle | no evidence of positive net | same | Implausible |
| Trend/momentum on majors (long/flat spot) | Open | 0 to 17 if it works; drawdowns | 0 to 100 | Implausible; marginal as a modest strategy |
| Staking ETH/SOL | Open | 0.7 to 1.9 (plus full price risk) | 4 to 11 | Implausible |
| Stablecoin lending | Open on-chain; interface terms vary | 0.8 to 2.2 | 5 to 13 | Implausible |
| DEX liquidity provision | Open | about 0, often negative vs holding | same | Implausible |
| DEX arbitrage / MEV | Open legally, closed economically | about 0 minus gas | same | Implausible |
| Liquidation bots | Open legally, closed economically | about 0 | about 0 | Implausible |
| New-token sniping | Open, negative expected value | negative | negative | Implausible |
| Airdrop farming (one identity) | Open; multi-wallet farming excluded | lottery ticket | lottery ticket | Implausible |
| Funding-rate / basis carry | Closed (needs derivatives) | n/a (4 if it were open) | n/a (25 if it were open) | Closed |
| Crypto ETNs | Open (long-only exposure) | no edge | no edge | Not a strategy |

- If anything is worth an honest test, it is (a) a low-turnover long/flat trend rule on BTC and ETH, tested as a risk-managed way to hold exposure rather than as income, and (b) a paper/shadow market-making test confined to the fee-free or 0.20% pairs on Kraken. Both are cheap to test on recorded data and neither can reach GBP 1,000/month at this capital.
- The binding constraint everywhere is capital, not strategy capacity: at GBP 500 even a genuinely excellent 50%/yr is GBP 21/month.

### Gaps
- I found no independent, audited study of retail crypto trading-bot profitability (grid bots, DCA bots, copy trading). What exists is vendor marketing and unaudited screenshots, which are not evidence.
- No UK-specific dataset on retail crypto trading outcomes (profit/loss distribution) was found; the BIS and Brazilian studies are the nearest proxies.

## 2. The UK regime in December 2026 and the exchanges that serve UK retail (fees, funding, API)

### Takeaway
The retail ban on crypto derivatives (CFDs, futures, options) is still in force; only its ETN limb was lifted on 8 October 2025 for crypto ETNs on UK recognised exchanges. Spot trading, staking and self-custodied DeFi remain open, the full FCA authorisation regime starts 25 October 2027, and the UK-facing spot venues charge 0.30 to 0.80% per side at the lowest volume tier, which is the single most important number for every bot idea below.

### Cited Findings
**Derivatives ban and ETNs**
- PS20/10 bans the sale, marketing and distribution to retail clients of derivatives (contracts for difference, futures and options) and exchange-traded notes that reference certain cryptoassets, by firms acting "in, or from, the UK"; rules in force since 6 January 2021 — [FCA PS20/10](https://www.fca.org.uk/publications/policy-statements/ps20-10-prohibiting-sale-retail-clients-investment-products-reference-cryptoassets) (opened).
- From 8 October 2025 retail investors may buy crypto ETNs, but only those traded on an FCA-recognised UK investment exchange (e.g. London Stock Exchange, Cboe UK); FSCS cover does not apply; "the FCA's ban on retail access to cryptoasset derivatives will remain in place" — [FCA press release](https://fca.org.uk/news/press-releases/fca-opens-retail-access-crypto-etns) (snippet).
- The ETN change does not affect other products under the ban, including derivatives referencing cryptoassets and crypto ETNs not traded on UK recognised exchanges — [Linklaters](https://financialregulation.linklaters.com/post/102kdkk/uk-to-allow-wider-sale-of-crypto-exchange-traded-products) (snippet).
- Crypto ETNs moved out of the Stocks and Shares ISA into the Innovative Finance ISA from 6 April 2026; reporting says no IFISA platform was authorised to sell crypto ETNs and several brokers ruled out offering one — [Morningstar](https://global.morningstar.com/en-gb/personal-finance/can-you-invest-crypto-tax-free-uk-isa-rules-just-changed), [ETF Stream](https://www.etfstream.com/articles/uk-crypto-etn-investors-in-isas-could-become-forced-sellers) (snippets); one start-up was reported in April 2026 to be offering an IFISA route — [Cointelegraph](https://cointelegraph.com/news/stratiphy-crypto-etns-uk-isa-offering) (snippet).

**New authorisation regime**
- FCA application gateway open 30 September 2026 to 28 February 2027; new regime expected in force 25 October 2027; until then firms need only money-laundering registration; firms that do not apply must run off UK cryptoasset business before commencement — [FCA gateway page](https://www.fca.org.uk/firms/new-regime-cryptoasset-regulation/how-gateway-will-operate) (snippet).
- Final policy statements published 30 June 2026; perimeter guidance PS26/18 on 16 September 2026 — [FCA overview of crypto policy statements](https://www.fca.org.uk/publications/policy-statements/cryptoasset-regime), [PS26/18](https://www.fca.org.uk/publications/policy-statements/ps26-18-cryptoasset-perimeter-guidance) (snippets).
- Under the final rules retail lending/borrowing is permitted with protections (enhanced disclosure, consent, appropriateness testing, over-collateralisation, negative-balance protection); staking is not restricted but needs clearer pre-contract information — [DLA Piper on the final rules](https://www.dlapiper.com/en/insights/publications/2026/07/uk-cryptoassets-and-digital-markets-developments-fca-publishes-final-rules-on-cryptoassets) (snippet).
- DeFi: FCA rules apply where there is an identifiable controlling entity/person; scope judged case by case; guidance consultation GC26/7 closed 18 November 2026 with final DeFi guidance planned for Q1 2027 — [FCA overview](https://www.fca.org.uk/publications/policy-statements/cryptoasset-regime), [GC26/7](https://www.fca.org.uk/publications/guidance-consultations/gc26-7-decentralised-finance-guidance-defi) (snippets).

**Financial promotions regime**
- Minimum 24-hour cooling-off period for new consumers before a direct-offer promotion; an appropriateness assessment for the specific cryptoasset before an order is processed — [FCA review of back-end promotion rules](https://www.fca.org.uk/publications/good-and-poor-practice/assessing-compliance-back-end-cryptoasset-financial-promotions-rules) (snippet).
- Ban on monetary or non-monetary incentives to invest (refer-a-friend, sign-up bonuses) — [Taylor Wessing](https://www.taylorwessing.com/fr/interface/2025/regulating-cryptos/uk-rules-on-promoting-cryptoassets) (snippet).
- Consumers "should not expect protection" from the FSCS or the Financial Ombudsman Service — [FCA PS23/6](https://www.fca.org.uk/publication/policy/ps23-6.pdf) (snippet).

**Exchanges serving UK retail: spot fees at the lowest tier**
- Kraken Pro, live schedule read December 2026: Tier 1 ($0+ 30-day volume) maker 0.40% / taker 0.80%; Tier 2 ($2.5K+) 0.30% / 0.60%; Tier 3 ($10K+ volume or $20K+ assets) 0.22% / 0.38%. Stablecoin, pegged-token and FX pairs: 0.20% / 0.20% at $0+. USDG pairs 0.00% maker / 0.01% taker; USDe pairs 0.00% both sides. Selected pairs carry a 0.02% discount — [Kraken Pro fees](https://www.kraken.com/pro/fees) (opened).
- Kraken instant buy/sell (the simple app, not Pro): 1% fee, 1.5% on custom orders, up to $2 flat on small trades — [Kraken fee schedule](https://www.kraken.com/features/fee-schedule) (opened).
- Kraken GBP funding: current help article says Faster Payments transfers are free for personal clients via Banking Circle; an older Kraken blog lists GBP 1.95 per FPS deposit/withdrawal — [Kraken Banking Circle article](https://support.kraken.com/gb/articles/banking-circle), contradicted by [older Kraken blog](https://blog.kraken.com/news/new-options-for-gbp-funding) (snippets).
- Kraken API: per-key REST counter, Starter tier maximum 15 decaying 0.33/s, Intermediate 20 decaying 0.5/s; order placement/cancel uses a separate per-pair limiter — [Kraken REST rate limits](https://docs.kraken.com/exchange/guides/rest/ratelimits.md), [Kraken trading rate limits](https://support.kraken.com/articles/360045239571-trading-rate-limits) (snippets).
- Coinbase Advanced: 0.40% maker / 0.60% taker on the first $10K of trailing 30-day volume; GBP deposits free; GBP 1 on a SWIFT GBP withdrawal — [Coinbase help: fees](https://help.coinbase.com/customer/en/portal/articles/2945310-fees), [Coinbase Advanced fees](https://help.coinbase.com/en/coinbase/trading-and-funding/advanced-trade/advanced-trade-fees) (snippets; the page returned 403 to a direct read).
- Coinbase Advanced WebSocket: unauthenticated messages limited to 8 per second per IP — [Coinbase developer docs](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/websocket/websocket-rate-limits.md) (snippet).
- Bitstamp: most third-party sources give 0.30% maker / 0.40% taker under $10K 30-day volume — [DefiLlama exchange page](https://defillama.com/exchange/bitstamp-eu), [review](https://www.cryptowinrate.com/bitstamp-review/) (snippets; other reviews quote 0.40/0.50, so confirm on Bitstamp's own page).
- Binance: stopped onboarding new UK users on 16 October 2023; its former UK entity entered members' voluntary liquidation on 1 April 2026; holds no UK authorisation or registration; says it will apply under the new regime — [The Block](https://www.theblock.co/amp/post/257721/binance-to-temporarily-stop-accepting-new-uk-users-after-fca-restriction), [BeInCrypto](https://beincrypto.com/binance-uk-arm-1-pound-fca-deadline/) (snippets).
- Bybit: no new UK registrations; UK-resident accounts limited to withdrawals and small-balance conversion from 21 October 2026 — [third-party UK venue tracker](https://perpfinder.com/perps-by-country/uk) (opened; secondary source).
- Kraken and Coinbase offer crypto derivatives in the UK to Professional Clients only — [Kraken UK futures support page](https://support.kraken.com/gb/articles/futures-trading-for-clients-in-the-united-kingdom) (snippet), [venue tracker](https://perpfinder.com/perps-by-country/uk) (opened).

### Inferences
- Round-trip cost at the lowest tier, before spread and slippage: Kraken 1.60% taker/taker or 0.80% maker/maker; Coinbase Advanced 1.20% or 0.80%; Bitstamp about 0.80% or 0.60%. Any strategy whose gross edge per round trip is below these numbers loses money by construction.
- A GBP 500 account would need to turn its capital over roughly 15 times a month to reach Kraken's $10K tier (assuming about $1.3 per GBP), so tier discounts are not realistically available without churning.
- For a UK retail individual the open set is: spot on a UK-facing exchange, exchange staking, self-custodied on-chain activity, and LSE/Cboe-listed crypto ETNs. The closed set is anything that is a derivative: perpetuals, futures (including regulated futures through a broker), options and CFDs.
- Venue-exit risk is live until October 2027: firms that do not seek authorisation must run off UK business, and Binance and Bybit show that offboarding can come with short notice.

### Gaps
- Kraken's Tier 1 figures above (0.40%/0.80%) are higher than the 0.25%/0.40% widely quoted in older reviews (my recollection, unsourced). The live page is what I read; confirm the tier shown inside the account before modelling.
- I found no 2026 FCA paper reviewing or relaxing the retail derivatives ban, and no dated 2026 FCA page restating it; the latest primary statement found is the October 2025 ETN release saying the ban "will remain in place". The only "perpetuals for UK retail in 2026" pages surfaced were low-quality blogs.
- Gemini UK trading fees and GBP funding costs: nothing reliable found. Coinbase UK-specific fee page not readable directly. Bitstamp's own fee page not opened.
- Which UK brokers list crypto ETNs, and their dealing and product fees: not found.
- Whether spot margin is offered to UK retail on any exchange (relevant to shorting): not checked.
- The exact legal definition of the cryptoassets in scope of PS20/10 ("unregulated transferable cryptoassets") is in the policy statement PDF, which I did not open.

## 3. Spot-only strategies for a bot with GBP 500

### Takeaway
The peer-reviewed evidence says spot arbitrage edges inside a single country or exchange are measured in basis points, while a UK retail account pays 60 to 160 basis points per round trip; the arithmetic closes cross-exchange and triangular arbitrage and most market making before latency is even considered. Trend following on majors is the only spot idea with published after-cost support, and that support is contested and modest.

### Cited Findings
**Cross-exchange arbitrage**
- Makarov and Schoar (Journal of Financial Economics 2020; 34 exchanges, 19 countries): large recurring gaps across countries (US to Korea averaging about 40% for several days, Dec 2017 to Feb 2018; at least $2bn of unexploited arbitrage profit), but gaps between exchanges within the same country "do not exceed 1%, on average"; the limits are capital controls and scarce arbitrage capital, not transaction costs; crypto-to-crypto spreads are an order of magnitude smaller than fiat spreads — [Harvard Law School Forum summary by the authors](http://corpgov.law.harvard.edu/2019/09/21/trading-and-arbitrage-in-cryptocurrency-markets/) (opened).
- Krückeberg and Scholz (Financial Analysts Journal 2020; tick data Feb 2013 to Apr 2018): substantial spreads in that era; new exchanges widen spreads at first and the difference shrinks over time — [CFA Institute](https://rpc.cfainstitute.org/research/financial-analysts-journal/2020/ip-decentralized-efficiency) (snippet).
- A 2024 study of 16 exchanges (Apr 2013 to Apr 2024) treats exchange default risk and liquidity as drivers of remaining cross-exchange gaps — [Cardiff University repository](https://orca.cardiff.ac.uk/173664/1/1-s2.0-S154461232401393X-main.pdf) (snippet).

**Triangular arbitrage and latency**
- Muck, Schmidl and Wolf (Finance Research Letters 2025; Binance high-frequency data): 4,879 apparent triangular opportunities, but "transaction costs and limited trading volumes in the order book eliminate their profitability"; a follow-up counts 18 that survive costs — [University of Bamberg](https://fis.uni-bamberg.de/bitstreams/8b9ae900-017a-4bed-94b9-609c16e89945/download) (snippet).
- Bots routing through an intermediate coin on Binance obtained an exchange ratio 14.4 basis points better than the direct pair (a gross figure) — [Grimberg, Lauinger, McCoy](https://arxiv.org/abs/2002.12274v1) (snippet).
- The only timing data found: arbitrage execution delays of 10 ms to 100/200 ms on Mt. Gox (2011 to 2014, a defunct venue) — [Saggese et al.](https://arxiv.org/pdf/2109.10958) (snippet).

**Market making**
- A 2025 study of bitcoin maker orders finds filled maker orders consistently suffer negative price drift after the fill (adverse selection), small gains are wiped out by occasional large losses, and naive market making is unprofitable — ["The Market Maker's Dilemma"](https://arxiv.org/html/2502.18625v2) (snippet).
- An academic backtest of the open-source Hummingbot strategy on three months of BTC/USDT at one exchange reported non-negative returns versus holding; it is a simulation, not live retail results — [arXiv 2204.13265](https://arxiv.org/pdf/2204.13265) (snippet).
- The framework paper behind retail "liquidity mining" is a proposal by the vendor, not an outcome study — [Hummingbot paper](https://docs.hummingbot.org/liquidity-mining.pdf) (snippet).

**Stablecoin de-peg trades**
- USDC de-peg, March 2023: one wallet was estimated to have made about $16.5m buying discounted USDC with USDT — [CoinDesk on-chain analysis](https://hotfix.coindesk.com/business/2023/03/17/on-chain-data-reveals-how-trading-firms-worked-the-usdc-stablecoin-repeg) (snippet); about $4.15bn of arbitrage volume on 11 March and a $76K sandwich loss for one trader — [EigenPhi](https://eigenphi.substack.com/p/usdc-depegging-victims-signals-and-opportunities) (snippet); Aave and Compound took more than $2bn in repayments as borrowers repaid with discounted USDC — [Kaiko](https://research.kaiko.com/insights/usdc-depeg-bots) (snippet). No study gives a full accounting of who won and lost.

**Listing and announcement trading**
- Average first-day return around the listing announcement: 32.8% on Coinbase, 22.7% on Binance, attributed to a certification effect — [Li, Luo, Wang, Wei](https://loyola.edu/_media/sellinger-business/documents/academics/departments/finance/wealth-management-conference/speakers/J_Li.pdf) (snippet).
- Broader event studies are far smaller: abnormal return about 2.0 to 2.4% on listing day across 390 events on 11 exchanges, and 6.5% on listing day across 250 token cross-listings on 22 exchanges — [Springer, Decisions in Economics and Finance](https://link.springer.com/article/10.1007/s10203-021-00323-0), [Erasmus thesis](https://thesis.eur.nl/pub/65625/Laucht_603384_Thesis.pdf) (snippets; I did not verify which figure belongs to which paper).
- Industry figure: tokens listed on Coinbase rose 91% on average in five days — [Messari via Yahoo](https://www.yahoo.com/now/coinbase-effect-means-average-91-161123386.html) (snippet; non-academic, bull-market sample).

**Trend and momentum on majors**
- After transaction costs and daily price moves, many crypto momentum portfolios are liquidated and many "significant" returns become insignificant — [AUT working paper](https://acfr.aut.ac.nz/__data/assets/pdf_file/0009/918729/Time_Series_and_Cross_Sectional_Momentum_in_the_Cryptocurrency_Market_with_IA.pdf) (snippet).
- Short-lookback trend rules give high Sharpe ratios but frequent rebalancing means costs can erase profits — [Monash Centre for Financial Studies](https://www.monash.edu/business/mcfs/our-research/all-projects/investment-strategy/trend-following-strategies-for-crypto-investors) (snippet).
- A published trend factor (CTREND) is reported to survive transaction costs with holding periods up to four weeks — [Journal of Financial and Quantitative Analysis](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/S0022109024000747) (snippet); a replication finds the performance and cost-robustness depend materially on implementation and universe, with negative net returns in later periods even at the lowest cost assumption — ["The Cryptocurrency Trend Factor Revisited"](https://arxiv.org/pdf/2611.01951) (snippet).
- A 2026 preprint reports Sharpe 2.41 out of sample (2022 to 2024, 150+ pairs) but assumes a 4 basis-point taker fee plus funding costs — [AdaptiveTrend preprint](https://arxiv.org/pdf/2602.11708) (snippet; not peer reviewed, small research firm).

### Inferences
**Cross-exchange arbitrage (buy on venue A, sell on venue B)**
- Mechanism: hold GBP and coin on two UK-facing venues, trade when prices diverge, rebalance by transfer.
- Evidence after fees: same-country gaps averaged under 1% even in 2017 to 2018; two taker legs cost 1.00% (Coinbase + Bitstamp) to 1.40% (Kraken + Coinbase). The average gap in the least efficient era on record is below today's fee floor.
- Capacity and GBP/month: capital must be split across venues (GBP 250 each side). Expected result about zero trades that clear fees, or small losses from partial fills. GBP 500: about 0 or negative. GBP 3,000: the same.
- Fees and minimums: exchange minimum order sizes are not binding at GBP 250; network withdrawal fees for rebalancing are.
- What kills it: fees above the gap; professional firms with fee tiers near zero and colocation; inventory drift; withdrawal holds.
- Honest test: record top-of-book on Kraken, Coinbase and Bitstamp for GBP pairs over 4 weeks by WebSocket; count gaps exceeding fees plus spread that persist longer than a measured round-trip latency. Zero capital at risk.
- Verdict: implausible.

**Triangular arbitrage (three pairs on one exchange)**
- Mechanism: A to B to C to A on one order book when the product of rates exceeds 1.
- Evidence: gross edge about 14 basis points on the world's most liquid venue; 18 of 4,879 opportunities survive costs there. Three taker legs cost 1.20% (Bitstamp) to 2.40% (Kraken Tier 1), i.e. 8 to 17 times the gross edge.
- GBP/month: negative at any size on these fee tiers.
- What kills it: fees; three-leg execution risk at 50 to 300 ms; the opportunities are sized to thin top-of-book quantities.
- Honest test: 2 weeks of order-book snapshots on one venue; almost certainly returns zero qualifying events at Tier 1 fees.
- Verdict: implausible.

**Market making on thin pairs**
- Mechanism: rest bids and offers, earn the spread, manage inventory.
- Evidence: fills are adversely selected; maker fees of 0.30 to 0.40% per side mean the quoted spread must exceed 0.60 to 0.80% just to break even, before the post-fill drift documented above. Thin pairs do have spreads that wide, which is exactly why they are thin: the flow that crosses them is informed or tiny.
- Capacity and GBP/month: illustrative only. If a GBP 500 book turned over once a day and kept a net 0.1% after fees and adverse selection (optimistic and unproven), that is GBP 15/month; the realistic range is about -20 to +20. GBP 3,000 scales poorly because thin pairs cannot absorb the size.
- The one structural opening: Kraken's USDe pairs (0% maker and taker) and USDG pairs (0% maker), and the 0.20% stable/FX tier. Whether these pairs have spread and flow worth quoting is unknown.
- What kills it: adverse selection, inventory in an illiquid token that trends to zero, professional makers with rebates, delistings.
- Honest test: 6 to 8 weeks of full order-book and trade recording on 2 or 3 candidate pairs; simulate fills assuming last-in-queue; include inventory mark-to-market. Then 4 weeks live at GBP 50 to 100.
- Verdict: implausible for GBP 1,000; marginal as a learning experiment.

**Stablecoin de-peg trades**
- Mechanism: buy a fully-reserved stablecoin at a discount during a panic, wait for the re-peg.
- Evidence: real money was made in March 2023, mostly by large wallets and by borrowers repaying debt. No evidence base on small accounts.
- GBP/month: zero in almost every month. In a rare event a 5 to 15% discount on GBP 500 is GBP 25 to 75 (GBP 150 to 450 on GBP 3,000) before fees, with a real chance the de-peg is permanent (total loss on that leg).
- What kills it: rarity; the de-peg being real; exchange outages and halted GBP rails during the panic; needing to judge reserve quality in hours.
- Honest test: cannot be tested on demand. Write the decision rule in advance (which coins, what discount, what size) and paper-trade past episodes.
- Verdict: implausible as monthly income; a standing opportunistic plan at most.

**Listing and announcement trading**
- Mechanism: buy a token on news of a major-exchange listing.
- Evidence: the announcement-day jump is large on average but accrues to whoever holds before or within moments of the announcement; I found no study showing net profit for a participant arriving seconds to minutes later, and broader samples show only 2 to 6% listing-day effects.
- GBP/month: no defensible positive estimate. High variance; several losing trades at 1.2 to 1.6% round-trip cost are certain, the wins are not.
- What kills it: speed (professional news parsers), the token not being tradable for UK users on an accessible venue at that moment, post-listing reversals, and trading on leaked listings being a legal hazard.
- Honest test: collect 12+ months of announcement timestamps and 1-second prices; measure return from announcement + 5 s, + 60 s and + 10 min, net of fees.
- Verdict: implausible.

**Trend/momentum on BTC and ETH (long or flat, spot)**
- Mechanism: hold when price is above a slow trend filter, sit in GBP otherwise.
- Evidence: mixed. Gross effects are widely reported; the best published factor is disputed by replication; the strongest preprint assumes 4 basis-point fees and uses funding (so perpetuals), where a UK retail spot account pays 40 to 80 basis points per side, 10 to 20 times more, and cannot short.
- Fee drag: fully switching weekly at Kraken Tier 1 taker costs about 83%/yr (52 x 1.6%); monthly about 19%/yr; only rules that trade a handful of times a year survive.
- GBP/month: if a low-turnover rule earned 0 to 40%/yr after costs (an assumption, with multi-month drawdowns), GBP 500 gives 0 to 17/month and GBP 3,000 gives 0 to 100/month. Its realistic value is drawdown reduction versus buy-and-hold, not income.
- What kills it: whipsaw in sideways markets; overfitting the lookback; fees; tax events on every switch.
- Honest test: daily closes for BTC and ETH since 2015 (free from exchange APIs); fix one simple rule before looking; charge 0.8% per switch; report results by sub-period and versus buy-and-hold; walk-forward only. A few days of work.
- Verdict: implausible for GBP 1,000; marginal (the only spot idea with peer-reviewed support).

### Gaps
- No post-2018 study quantifying same-currency cross-exchange gaps in basis points on GBP pairs was found; the inference that they are now far below fees is drawn from older data plus the fee schedule and should be confirmed by the recording test.
- No latency-threshold study for current exchanges (what edge remains at 50 to 300 ms) was found.
- No independent evidence on retail market-making outcomes on UK-facing venues.
- Whether specific small tokens are restricted for UK users on each exchange was not checked.

## 4. Yield: staking, lending, DEX liquidity provision, stablecoin yields

### Takeaway
Honest yields in December 2026 are about 2 to 3% on ETH, 4 to 6% on SOL (before 20 to 30% platform commission) and roughly 2 to 5% on stablecoin lending, which is GBP 1 to 2 a month on GBP 500 and GBP 4 to 13 on GBP 3,000. Passive DEX liquidity provision has repeatedly been measured as losing to simply holding in many large pools, with profits concentrated among sophisticated providers.

### Cited Findings
**Staking**
- ETH protocol staking yield about 2.9% on one tracker; another late-2026 source puts it at about 2.3 to 2.6%; a mid-2026 reading was as low as about 1.8% — [StakingRewards calculator](https://www.stakingrewards.com/calculator/ethereum-2-0/), [third-party rates article](https://www.spotedcrypto.com/crypto-staking-apy-rates-sol-kraken-marinade/) (snippets; figures conflict by source and date).
- SOL staking about 3.7 to 5.9% depending on methodology and MEV inclusion; Kraken reported at 2.29% flexible and 4.63% bonded for SOL, before its commission (November 2026) — [third-party rates article](https://www.spotedcrypto.com/crypto-staking-apy-rates-sol-kraken-marinade/), [Coin Metrics on staking economics](https://coinmetrics.substack.com/p/state-of-the-network-issue-288) (snippets).
- Kraken takes a 30% commission on flexible staking and Auto Earn rewards (a 20% tier appears in its bonded example); pays weekly; "we do not guarantee you will earn any reward" and future rewards may fall to zero — [Kraken staking overview (GB)](https://support.kraken.com/gb/articles/360037682011-overview-of-staking-on-kraken) (snippet).
- Gemini UK launched ETH and SOL staking in August 2025 with up to 6% APR on SOL and a 25% fee on rewards — [Gemini blog](https://www.gemini.com/blog/introducing-ethereum-and-solana-staking-for-uk-customers) (snippet; dated).

**Stablecoin lending**
- Aave v3 USDC on Ethereum: 30-day average supply rate about 1.9% (about $3.66bn supplied) — [Aavescan](https://aavescan.com/rates) (snippet); a May 2026 comparison put Aave v3 USDC at 3.8 to 5.2% — [Eco comparison](https://eco.com/support/en/articles/15253991-best-usdc-yield-platforms-2026-aave-morpho-sky-compared) (snippet). Rates vary by chain and spike briefly.
- The March 2023 USDC de-peg spread to other stablecoins and DeFi lending — [Federal Reserve FEDS Note, Dec 2025](https://www.federalreserve.gov/econres/notes/feds-notes/in-the-shadow-of-bank-run-lessons-from-the-silicon-valley-bank-failure-and-its-impact-on-stablecoins-20251217.html) (snippet).

**DEX liquidity provision**
- Uniswap v3 pools studied earned $199.3m in fees but suffered $260.1m of impermanent loss; 49.5% of providers had negative returns versus holding — [Loesch et al., "Impermanent Loss in Uniswap v3"](https://arxiv.org/pdf/2111.09192) (snippet). The study was commissioned by a competing AMM — [Nasdaq coverage](https://www.nasdaq.com/articles/half-of-uniswap-liquidity-providers-are-losing-money) (snippet).
- Independent replication of the core result: arbitrage losses (loss-versus-rebalancing) exceed fees in many of the largest Uniswap pools; passive providers did better in v2 than v3; cutting block time from 12 s to 100 ms would reduce arbitrage losses by about 20 to 70% depending on pair — [Fritsch and Canidio, "Measuring Arbitrage Losses and Profitability of AMM Liquidity"](https://arxiv.org/abs/2404.05803) (opened, abstract).
- Theory: ignoring fees, an AMM provider always underperforms the rebalancing strategy; the shortfall is loss-versus-rebalancing — [Milionis et al.](https://arxiv.org/abs/2208.06046v4) (snippet).
- Counter-evidence: with appropriate strategy, v3 provision can be profitable, but returns differ starkly between positions in the same pool — [Heimbach et al., "Risks and Returns of Uniswap V3 Liquidity Providers"](https://arxiv.org/pdf/2205.08904.pdf) (snippet); a 2025 paper finds providers in a constant-product pool are compensated for the loss — [arXiv 2509.23222](https://arxiv.org/pdf/2509.23222v1) (snippet).
- BIS: Uniswap v3 liquidity provision is concentrated among a small group of sophisticated participants who earn significantly higher profits than retail providers in absolute and relative terms, especially in volatile periods — [BIS Working Paper 1227](https://www.bis.org/publ/work1227.htm) (opened, abstract); press reports of the paper say these players hold about 80% of value locked — [Cointelegraph](https://cointelegraph.com/news/bis-uniswap-defi-liquidity-centralization) (snippet, secondhand).

### Inferences
**Staking ETH or SOL through a UK-facing exchange**
- Mechanism: delegate to validators; rewards are protocol issuance plus fees.
- Net yield after commission: ETH about 1.6 to 2.3%; SOL about 1.6% (Kraken flexible) and 3.7% (Kraken bonded), up to about 4.5% at the top of the protocol range less a 20 to 25% commission.
- GBP/month: ETH GBP 0.7 to 1.0 on GBP 500, GBP 4 to 6 on GBP 3,000. SOL GBP 0.7 to 1.9 on GBP 500, GBP 4 to 11 on GBP 3,000.
- What kills it: the token's price move dwarfs the yield in either direction; bonded lock-ups delay exit; platform failure (no FSCS); each reward is a taxable receipt.
- Test: none needed; rates are public. It is a way to hold a coin, not a strategy.
- Verdict: implausible.

**Stablecoin lending (on-chain money markets)**
- Mechanism: supply USDC or similar to a lending pool; borrowers pay interest.
- GBP/month at 1.9 to 5.2%: GBP 0.8 to 2.2 on GBP 500; GBP 5 to 13 on GBP 3,000. Converting GBP to a stablecoin and back costs about 0.40% (two 0.20% legs on Kraken), i.e. GBP 2 on GBP 500, which is one to two and a half months of yield, plus network fees and USD/GBP currency risk.
- What kills it: smart-contract exploit, stablecoin de-peg, rate collapse, an interface withdrawing UK access, gas.
- Verdict: implausible.

**DEX liquidity provision**
- Mechanism: deposit two tokens in a pool, earn swap fees, bear arbitrage losses.
- Evidence after costs: a competitor-commissioned study and an independent study agree fees fell short of arbitrage losses in many large pools; academic work shows profits exist but are strategy-dependent and concentrated in sophisticated hands.
- GBP/month: expected excess over holding about zero and often negative; even a good 10%/yr is GBP 4/month on GBP 500 and GBP 25 on GBP 3,000. Active range management adds gas and tax events.
- What kills it: loss-versus-rebalancing to arbitrageurs who are faster than a 12-second block; volatile pairs; incentive tokens that fall in price.
- Honest test: pick one stable pair and one volatile pair on a low-fee chain; compute fees minus loss-versus-rebalancing from public pool data for 12 months before committing; then 8 weeks live at GBP 100.
- Verdict: implausible.

### Gaps
- Current live staking rates on Kraken UK and Coinbase UK pages were not read directly; the figures are third-party and conflict.
- I did not verify which DeFi front ends accept UK users under their own terms (several changed access when the UK promotions regime began). Each interface's terms must be checked before use.
- Whether UK-facing exchanges' "earn" or lending products are available to UK retail before October 2027 was not established.
- The BIS paper's exact fee and profit split between sophisticated and retail providers is in the PDF, which I did not open.

## 5. On-chain trading for small players: DEX arbitrage and MEV, liquidations, sniping, airdrops

### Takeaway
Every measured on-chain profit pool is highly concentrated: three firms take about three quarters of CEX-DEX arbitrage, two builders take about 92% of MEV on BNB Chain, and liquidations are bundled with oracle updates by integrated specialists. For non-specialists the measured outcomes are losses: most memecoin wallets lose or make trivial sums, and airdrop farming at scale requires multiple identities, which both the projects and this brief's constraints exclude.

### Cited Findings
**DEX arbitrage and MEV**
- CEX-DEX arbitrage on Ethereum, August 2023 to March 2025: about $233.8m extracted by 19 major searchers across 7.2m arbitrages; three searchers captured about three quarters of both volume and value; profitability is tied to integration with block builders — [Measuring CEX-DEX Extracted Value and Searcher Profitability (AFT 2025)](https://arxiv.org/abs/2507.13023) (opened, abstract).
- BNB Smart Chain, May to November 2025: two builders produced over 96% of blocks and captured about 92% of MEV profits; the short block interval and whitelisted builders amplify latency advantages and exclude slower builders and searchers — [MEV in Binance Builder](https://arxiv.org/abs/2602.15395) (snippet).
- Ethereum block building: over 90% of MEV-Boost blocks built by three builders — [Decentralization of Ethereum's Builder Market](https://arxiv.org/html/2405.01329v4) (snippet).

**Liquidations**
- Aave, Compound, MakerDAO and dYdX: 28,138 liquidations by 2,011 addresses earned $63.59m; the most active liquidator did 2,482 alone and the most profitable made $5.84m in 112 liquidations — [Qin et al., "An Empirical Study of DeFi Liquidations" (IMC 2021)](https://arxiv.org/pdf/2106.06389) (snippet).
- Of 31,057 liquidations, 23,138 were front-running and 7,919 back-running transactions, i.e. won by transaction ordering — [Quantifying Blockchain Extractable Value](https://arxiv.org/pdf/2101.05511) (snippet).
- 98.68% of liquidations examined on Aave and Compound were possible only because of an oracle update in the same block, and the more profitable ones were more likely bundled with it — [On Fairness Concerns in the Blockchain Ecosystem](https://arxiv.org/pdf/2405.18876) (snippet).

**Sniping new tokens**
- Pump.fun wallets (mid-2025): over 60% of traders had losses and under 0.01% made over $1m — [crypto.news](https://crypto.news/over-60-pump-fun-traders-saw-losses-less-than-0-01-made-over-1m/), [BeInCrypto](https://beincrypto.com/pump-fun-trading-data-majority-lose-money/) (snippets, Dune dashboards); only 0.4% of wallets had made more than $10,000 — [Decrypt](https://decrypt.co/300403/pump-fun-traders-millionaires) (snippet); only 0.76% had made $1,000 or more — [crypto.news](https://crypto.news/only-0-76-of-pump-fun-wallets-made-1000-or-more-cn-research/) (snippet).
- A better month does not change the scale: in April 2026 65% of wallets were in profit, but in the $1 to $500 band; 5.4% made over $1,000 — [CoinGecko research](https://www.coingecko.com/research/publications/pump-fun-traders-are-making-a-comeback) (snippet). Many wallets are bots or single-use, and only realised results are counted.
- Deployer-funded sniper wallets were found in up to 1.75% of pump.fun launches, buying in the first block and selling 85% within five minutes — [Pine Analytics](https://pineanalytics.substack.com/p/exit-liquidity-machines) (snippet).
- Academic study of 6,000 pump.fun coins: snipers (first five blocks) raise peak returns and cut creator profit by about $54 through competition — [Ding, Luo, Xu](https://sbfc.sydney.edu.au/2025/papers/SBFC2025_4G3_P154.pdf) (snippet); a separate paper finds sniper bots widespread with minimal observable performance effect, and cites an estimate that about 55% of new Solana tokens or pools eventually show rug-pull behaviour — [arXiv 2601.08641](https://arxiv.org/pdf/2601.08641) (snippet; the 55% is secondhand, and I could not confirm which of the arXiv papers surfaced in search quotes it).

**Airdrop farming**
- Study of nine major airdrops: up to 66% of tokens sold quickly, often in the recipient's first transaction, largely by "airdrop farmers"; sybil vulnerability is a named design flaw; Arbitrum's activity spike did not persist — [Airdrops: Giving Money Away Is Harder Than It Seems](https://arxiv.org/abs/2312.02752) (opened, abstract).
- LayerZero flagged 803,093 addresses as likely sybils, 13% of about six million eligible; self-reporters kept 15% of their allocation — [Cryptonews](https://cryptonews.com/news/layerzero-flags-800000-potential-sybil-addresses/), [The Defiant](https://thedefiant.io/news/defi/layerzero-tells-sybil-farmers-to-out-themselves-or-face-airdrop-exclusion) (snippets).
- zkSync applied little sybil filtering across 695,232 eligible wallets and its token fell about 43% within a day of the details — [Cointelegraph](https://cointelegraph.com/news/zksync-token-airdrop-criticism-sybil-vulnerabilities) (snippet).

### Inferences
**DEX arbitrage / MEV**
- Mechanism: correct DEX prices against other DEXs or centralised exchanges and keep the difference after paying for block inclusion.
- Evidence: winners need builder integration, inventory on centralised venues, hedging (usually perpetuals, closed to UK retail) and sub-second latency. A home connection sees opportunities after they are gone.
- GBP/month: about zero minus failed-transaction gas at either capital level.
- What kills it: latency, priority-fee auctions that hand most of the edge to builders and validators, capital. Sandwiching other users would also breach the brief's no-manipulation rule.
- Honest test: run a read-only simulator against live mempool and pool state for 2 weeks and count opportunities that were still available one block later. Expect almost none.
- Verdict: implausible.

**Liquidation bots**
- Mechanism: repay an under-collateralised loan and take the collateral at a discount.
- Evidence: profits are concentrated and almost all liquidations are captured in the same block as the oracle update by integrated bots; flash loans remove the capital barrier but not the ordering one.
- GBP/month: about zero; occasional long-tail wins on obscure protocols are possible but unmeasured.
- Verdict: implausible.

**Sniping new tokens**
- Mechanism: buy at launch, sell into later buyers.
- Evidence: the population result is loss or trivial gain for well over 90% of wallets, in an environment with deployer-funded snipers and a high rug-pull rate. A newcomer's bot is the exit liquidity.
- GBP/month: negative expected value at any size; variance is enormous.
- Verdict: implausible, and the one candidate here most likely to lose the whole stake.

**Airdrop farming with one honest identity**
- Mechanism: use new protocols in the hope of a retroactive token grant.
- Evidence: farmers do capture and dump allocations, but scale comes from many wallets, which projects now filter and penalise and which the brief forbids. One wallet gets one allocation of unknown size, months later, after gas and bridge costs and many hours.
- GBP/month: unknowable; a lottery ticket with a real time cost and smart-contract exposure on immature protocols.
- Verdict: implausible as income.

### Gaps
- No Ethereum-wide study of the full distribution of searcher profits (how many small searchers earn anything) was found; the concentration figures are for CEX-DEX arbitrage and for BNB Chain.
- No reliable median airdrop value per wallet or cost-per-farmer figure was found.
- No independent profit-and-loss study of retail sniper-bot users (the Telegram-bot products) was found; only vendor claims.

## 6. Funding-rate and basis trades: is any venue lawfully open to a UK retail resident?

### Takeaway
No. These trades need perpetual swaps or futures, which are crypto derivatives that no firm may sell to UK retail clients; regulated UK venues limit them to professional clients, dYdX's terms name the United Kingdom as restricted, and the largest on-chain venue is on the FCA warning list. A third-party check in September 2026 found 0 of 22 venues stating a perpetuals service for UK users. Even if it were open, the carry at this capital would be a few pounds a month.

### Cited Findings
- The ban covers futures, options and CFDs referencing cryptoassets sold to retail clients by firms acting in or from the UK — [FCA PS20/10](https://www.fca.org.uk/publications/policy-statements/ps20-10-prohibiting-sale-retail-clients-investment-products-reference-cryptoassets) (opened).
- Kraken (derivatives launched in the UK May 2025): "only persons who have been categorised as Professional Clients can trade crypto asset derivatives in the UK" — [Kraken support](https://support.kraken.com/gb/articles/futures-trading-for-clients-in-the-united-kingdom), [The Block](https://www.theblock.co/post/352680/kraken-launches-crypto-derivatives-trading-for-uk-professional-investors) (snippets). Coinbase: UK derivatives for Professional Clients only — [venue tracker](https://perpfinder.com/perps-by-country/uk) (opened, secondary).
- dYdX software terms (last updated 12 March 2026), section 3(A): persons who reside in, are located in or are incorporated in "the United States, Canada or the United Kingdom" are Restricted Persons for perpetuals; using a VPN or similar to circumvent the restriction is prohibited — [dYdX v4 terms](https://dydx.exchange/v4-terms) (opened).
- Hyperliquid and the Hyper Foundation were added to the FCA warning list on 21 May 2026: the firm "may be providing or promoting financial services or products" without authorisation, and consumers are told to "avoid dealing" with it — [Decrypt](https://decrypt.co/370117/hyperliquid-hit-by-uk-fca-warning-crypto-perps-face-scrutiny) (opened); [FCA warning page](https://www.fca.org.uk/news/warnings/hyperliquid) (listed in search; returned 403 to a direct read).
- A September 2026 third-party review of venue terms: 0 of 22 venues state a perpetuals service for UK users. It reports that Hyperliquid's terms name the US and Ontario but not the UK, and that GMX's and Jupiter's terms mention the UK only as a sanctions authority; OKX "may restrict its derivatives-related services in the United Kingdom" — [venue tracker](https://perpfinder.com/perps-by-country/uk) (opened; secondary, not legal advice).
- Size of what is being missed: crypto futures carry averaged above 10% a year and reached about 60%; it is driven by trend-chasing smaller investors and scarce arbitrage capital, the cash-and-carry side is risky because margins spike and positions are liquidated in drawdowns, and high carry predicts crashes — [BIS Working Paper 1087, "Crypto carry"](https://bis.org/publ/work1087.htm) (opened, abstract).
- Funding on perpetuals is typically paid every eight hours and the trade is not risk-free even ignoring margin and costs — [arXiv 2212.06888](https://arxiv.org/pdf/2212.06888v3) (snippet).

### Inferences
- Status by venue type: UK-authorised or UK-facing centralised venues are closed to retail by rule; dYdX is closed by its own terms; Hyperliquid is not authorised and is the subject of an FCA "avoid dealing" warning; for GMX and Jupiter I have only a secondary source saying their terms do not name the UK. None of these is a venue that lawfully offers derivatives to UK retail. Treat the whole category as closed.
- The professional-client route is not available: the person is retail and must not misstate status.
- The ban is addressed to firms. Whether a UK individual commits any wrong by using an unauthorised on-chain derivatives venue whose terms do not exclude the UK is a legal question I could not answer from sources; the FCA's own guidance is to avoid such firms, and no ombudsman or compensation cover applies.
- Economics if it were open: at the long-run average of about 10%/yr, GBP 500 earns about GBP 4/month and GBP 3,000 about GBP 25/month, before fees and with liquidation risk on the short leg. Closed and uneconomic.
- Listed crypto ETNs give long-only exposure and cannot reproduce a carry trade.

### Gaps
- Primary terms of Hyperliquid, GMX, Jupiter, Drift and Aevo were not read directly; only dYdX's were.
- No authoritative UK legal source was found on an individual's own position when using an unauthorised offshore or on-chain derivatives venue.
- No FCA statement in 2026 on perpetuals specifically was found.

## 7. UK tax

### Takeaway
HMRC treats an individual's crypto buying and selling as investment subject to Capital Gains Tax in all but exceptional cases, with a GBP 3,000 annual exempt amount; staking and similar rewards are income at their sterling value when received. Every sale or token-to-token swap is a disposal with its own matching rules, so a bot generates a heavy record-keeping load, and from 2026 exchanges report users' transactions to HMRC.

### Cited Findings
- "Only in exceptional circumstances would HMRC expect individuals to buy and sell exchange tokens" with the frequency, organisation and sophistication that amounts to a financial trade; otherwise the activity is investment and CGT applies; if it is trading, Income Tax takes priority — [HMRC CRYPTO20250](https://www.gov.uk/hmrc-internal-manuals/cryptoassets-manual/crypto20250) (opened; updated 28 Nov 2025).
- Disposals include selling, exchanging one token for another, spending, and giving away (other than to a spouse, civil partner or charity); you must report and pay if total gains for the tax year exceed the allowance — [GOV.UK: check if you need to pay tax when you sell cryptoassets](https://www.gov.uk/guidance/check-if-you-need-to-pay-tax-when-you-sell-cryptoassets) (opened; updated 5 Oct 2026).
- CGT annual exempt amount for individuals: GBP 3,000 — [GOV.UK CGT allowances](https://www.gov.uk/capital-gains-tax/allowances) (opened).
- CGT on crypto disposals is charged at 18% (basic rate) or 24% (higher rate) — [The Block, July 2026](https://www.theblock.co/news/regulation/2026-07-14-uk-hmrc-adopts-no-gain-no-loss-tax-treatment-for-crypto-lending-liquidity-pools-408206) (opened).
- Matching rules: each token type has its own section 104 pool; same-day acquisitions and disposals are matched first (at most one computation per token type per day); then tokens acquired in the 30 days after a disposal; then the pool — [HMRC CRYPTO22200](https://www.gov.uk/hmrc-internal-manuals/cryptoassets-manual/crypto22200) (opened; updated 28 Nov 2025).
- Records to keep for each transaction: token type, date, number disposed of and remaining, sterling value, bank statements, pooled cost before and after; exchange reports are not tax calculations and do not track pooled costs — [GOV.UK guidance](https://www.gov.uk/guidance/check-if-you-need-to-pay-tax-when-you-sell-cryptoassets) (opened).
- Staking: if not a trade, "the pound sterling value (at the time of receipt) of any tokens awarded will be taxable as income" (miscellaneous income), with CGT on later disposal — [HMRC CRYPTO21200](https://www.gov.uk/hmrc-internal-manuals/cryptoassets-manual/crypto21200) (opened; updated 28 Nov 2025).
- Airdrops: Income Tax applies when received "in return for, or in expectation of, a service"; not always otherwise; CGT can arise on disposal either way — [HMRC CRYPTO21250](https://www.gov.uk/hmrc-internal-manuals/cryptoassets-manual/crypto21250) (opened; updated 28 Nov 2025).
- DeFi: from 6 April 2027, single-asset lending and automated-market-maker liquidity pool entries and exits will be "no gain, no loss" to the extent the same tokens come back, deferring CGT until an economic disposal; about 700,000 people affected — [The Block](https://www.theblock.co/news/regulation/2026-07-14-uk-hmrc-adopts-no-gain-no-loss-tax-treatment-for-crypto-lending-liquidity-pools-408206) (opened; secondary). The government's consultation outcome describing this approach is at [GOV.UK consultation](https://www.gov.uk/government/consultations/the-taxation-of-decentralised-finance-involving-the-lending-and-staking-of-cryptoassets) (snippet).
- Reporting: the UK Cryptoasset Reporting Framework applies from 1 January 2026; service providers' first reports to HMRC, covering calendar 2026, are due by 31 May 2027 — [GOV.UK CARF implementation](https://www.gov.uk/government/publications/cryptoasset-reporting-framework/implementation-of-the-cryptoasset-reporting-framework-carf), [Grant Thornton](https://www.grantthornton.co.uk/insights/carf-and-crs-2.0-preparing-your-first-cryptoasset-tax-return) (snippets).

### Inferences
- A bot does not escape CGT treatment by trading often; HMRC's default for individuals is investment. Each fill is a disposal, and for a frequently trading bot almost every disposal falls under the same-day or 30-day rule rather than the pool, so dedicated software and a complete trade export are required from day one.
- At the target of GBP 1,000/month, gains of GBP 12,000 less the GBP 3,000 exemption leave GBP 9,000 taxable: GBP 1,620 at 18% or GBP 2,160 at 24%. At realistic results for GBP 500 the tax is nil but the reporting duty exists once gains exceed GBP 3,000.
- Until 6 April 2027, depositing into and withdrawing from lending and liquidity pools may each be a disposal under current guidance, which makes active DeFi a record-keeping burden out of proportion to pounds-a-month yields.
- Staking and lending rewards are income on receipt even if the token later falls, so tax can exceed realised profit.
- HMRC will receive exchange-reported data for 2026 onwards, so non-reporting is not a realistic option.

### Gaps
- Whether the GBP 1,000 trading/miscellaneous income allowance covers small staking receipts is not stated on the manual page I read.
- The Self Assessment reporting trigger based on disposal proceeds (as opposed to gains) was not on the page I read; check before a bot produces large gross turnover.
- I read a news report, not the government policy paper or legislation, for the 6 April 2027 no-gain-no-loss rules; staking's treatment under them is not confirmed.
- Loss relief rules (claiming and carrying forward losses) were not checked.

## 8. Custody, exchange-failure, smart-contract and scam risks for small accounts

### Takeaway
There is no compensation scheme or ombudsman behind crypto held on an exchange or in a protocol, venues can withdraw from the UK at short notice before the 2027 regime, and crypto is the pitch in about two thirds of UK investment-fraud reports. For a GBP 500 account one bad venue, contract or "bot" purchase removes more than any strategy here can earn in years.

### Cited Findings
- Consumers "should not expect protection" from the FSCS or the Financial Ombudsman Service for cryptoasset investments — [FCA PS23/6](https://www.fca.org.uk/publication/policy/ps23-6.pdf) (snippet); FSCS cover does not apply to crypto ETNs either — [FCA press release](https://fca.org.uk/news/press-releases/fca-opens-retail-access-crypto-etns) (snippet).
- The FCA's consumer panel has asked the FCA to consider FSCS protection for cryptoasset activities, i.e. it does not exist today — [Financial Services Consumer Panel response](https://www.fca.org.uk/panels/consumer-panel/publication/fscpresponsetocp25-25handbookforregulatedcryptoasset.pdf) (snippet).
- Until 25 October 2027 crypto firms need only money-laundering registration; firms not applying for authorisation must run off UK business — [FCA gateway page](https://www.fca.org.uk/firms/new-regime-cryptoasset-regulation/how-gateway-will-operate) (snippet).
- Venue withdrawal examples: Binance stopped UK onboarding in October 2023 — [The Block](https://www.theblock.co/amp/post/257721/binance-to-temporarily-stop-accepting-new-uk-users-after-fca-restriction) (snippet); Bybit UK accounts withdrawal-only from 21 October 2026 — [venue tracker](https://perpfinder.com/perps-by-country/uk) (opened, secondary).
- Exchange staking carries no guarantee: rewards may be lower than in the past or zero — [Kraken staking overview](https://support.kraken.com/gb/articles/360037682011-overview-of-staking-on-kraken) (snippet).
- UK investment fraud: GBP 879.8m lost in 2025 (about GBP 2.4m a day), 34,673 reports, up 31% — [Report Fraud / City of London Police](https://www.reportfraud.police.uk/uk-victims-lost-2-4-million-a-day-to-investment-fraud-in-2025/) (snippet). In 2024, GBP 649m lost and crypto was the pitch in 66% of reports — [City of London Police](https://www.cityoflondon.police.uk/news/city-of-london/news/2025/april/city-of-london-police-over-649m-lost-to-investment-fraud-in-2024-with-cryptocurrency-fraud-on-the-rise/), [Decrypt](https://decrypt.co/314138/crypto-investment-fraud-uk-london-police) (snippets).
- On-chain: an estimated 55% of new Solana tokens or pools show rug-pull behaviour (secondhand; attribution to this paper unconfirmed) — [arXiv 2601.08641](https://arxiv.org/pdf/2601.08641) (snippet); Aave v3 liquidations arrive in clustered waves on sharp collateral falls — [Bank of Canada staff paper, 2026](https://www.bankofcanada.ca/wp-content/uploads/2026/04/sap2026-13.pdf) (snippet).
- During the March 2023 de-peg an ordinary trader lost $76K to a sandwich attack on one swap — [EigenPhi](https://eigenphi.substack.com/p/usdc-depegging-victims-signals-and-opportunities) (snippet).

### Inferences
- Risk ranking for a small account, most to least likely to cause total loss: paid "trading bot" or signal schemes and fake platforms; new-token trading; immature DeFi protocols and bridges; leaked or over-permissioned exchange API keys; exchange failure or UK withdrawal; established-protocol exploits; stablecoin failure.
- Practical controls that cost nothing: API keys with trading permission only (no withdrawals) and IP restriction; funds only on venues that are FCA-registered now and applying for authorisation; keep an exit path to GBP tested; never grant unlimited token approvals; treat any product that advertises a win rate or monthly percentage as marketing.
- The asymmetry is the point: the best evidenced strategies here earn GBP 10 to 200 a year on GBP 500, while a single platform or contract failure costs GBP 500.

### Gaps
- No UK statistics specific to trading-bot or signal-group scams were found.
- No dataset on losses of UK customers in past exchange failures (recovery rates, timing) was found in this pass.
- The FCA register status of each named exchange's UK entity was not checked individually; confirm on the FCA register before depositing.
