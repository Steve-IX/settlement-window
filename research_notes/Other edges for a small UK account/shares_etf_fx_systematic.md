# Systematic strategies in shares, ETFs and spot FX for a very small UK retail IBKR cash account (as of 15 December 2026)

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Scope note: one UK retail individual, capital scenarios of GBP 500 and GBP 3,000, Interactive Brokers UK cash account (no margin, no shorting, no futures, no CFDs), home PC with ordinary latency. Target tested: GBP 1,000 a month (GBP 12,000 a year). Interactive Brokers pages were read on 15 December 2026 (the US commission page carried a notice dated "Oct 1, 2026 through Dec 31, 2026", so the tables are current). Anything in an "Inferences" block is my arithmetic or judgement, not a sourced fact.

## 1. Which documented anomalies still work after costs and after publication?

### Takeaway
After publication and realistic costs, the average published stock anomaly is worth roughly zero to 0.1 % a month even for a large, efficient trader, and the short-horizon effects (overnight, earnings drift, index additions, pre-FOMC drift, closing-auction deviations) have either vanished in liquid names or are measured in single basis points per trade. What survives for a long-only ETF investor is a slow trend or factor tilt with a Sharpe ratio around 0.3 to 0.7, which changes the shape of risk more than it raises return.

### Cited Findings

**Decay and replication (all anomalies)**
- McLean and Pontiff (Journal of Finance 2016) study 97 published cross-sectional predictors; portfolio returns are 26 % lower out of sample and 58 % lower after publication, so about 32 points of the decline is attributed to investors trading on the published result. Average monthly long-short returns: 0.582 % in sample, 0.402 % out of sample before publication, 0.264 % after publication — [CFA Institute digest of the paper](https://rpc.cfainstitute.org/research/cfa-digest/2016/06/does-academic-research-destroy-stock-return-predictability-digest-summary); [journal listing](https://econpapers.repec.org/RePEc:bla:jfinan:v:71:y:2016:i:1:p:5-32)
- Chen and Velikov (JFQA 2023, 204 anomalies): after effective bid-ask spreads, post-publication decay and post-2005 trading technology, the average anomaly's expected return is 4 basis points a month; the strongest anomalies net at best about 10 bps a month after controlling for data mining; combining anomalies nets about 20 bps a month — [JFQA article](https://www.cambridge.org/core/journals/journal-of-financial-and-quantitative-analysis/article/zeroing-in-on-the-expected-returns-of-anomalies/945133D5A3ECEEAF466AEE91551FD225); the 2020 working-paper version gave 8 bps for the average — [Federal Reserve FEDS 2020-039](https://www.federalreserve.gov/econres/feds/files/2020039pap.pdf)
- Hou, Xue and Zhang (RFS 2020): 65 % of 452 anomalies fail a |t| of 1.96 once microcaps are controlled with NYSE breakpoints and value weights, including 96 % of the trading-frictions category; 82 % fail at a t-hurdle of 2.78 — [RFS abstract](https://ideas.repec.org/a/oup/rfinst/v33y2020i5p2019-2133..html)
- Counterpoint: Jensen, Kelly and Pedersen find a US replication rate of 56.9 % in a Bayesian framework with 153 factors in 93 countries, against the 35 % implied by Hou et al. — [NBER w28432](https://nber.org/system/files/working_papers/w28432/w28432.pdf)
- Novy-Marx and Velikov (RFS 2016): most anomalies with one-sided turnover below 50 % a month keep significant net spreads when built to mitigate costs; few with higher turnover do; a buy/hold spread is the most effective cost mitigation — [NBER w20721](https://www.nber.org/papers/w20721)
- Patton and Weller: after implementation costs, typical mutual funds earn low returns to value and no returns to momentum — [working paper](https://public.econ.duke.edu/~ap172/Patton_Weller_MF_28nov18.pdf)

**Cross-sectional momentum**
- Lesmond, Schill and Zhou (JFE 2004), "The illusory nature of momentum profits": the stocks that generate large momentum returns are the ones with high trading costs, so the apparent profit opportunity is not real — [journal record](https://ideas.repec.org/a/eee/jfinec/v71y2004i2p349-380.html)
- Frazzini, Israel and Moskowitz find size, value and momentum survive the actual trading costs of one large institution (the authors are at or consult for AQR, which sells these strategies) — [Alpha Architect summary](https://alphaarchitect.com/surprise-the-size-value-and-momentum-anomalies-survive-after-trading-costs/)
- Momentum has crash risk: "infrequent and persistent strings of negative returns" (Daniel and Moskowitz) — [NBER w20439](https://www.nber.org/papers/w20439)

**Time-series momentum and trend following (futures, long-short)**
- Hurst, Ooi and Pedersen: a diversified futures trend strategy since 1880 shows a net-of-fees Sharpe ratio of about 0.77 (2014 version) or 0.76 (2017 version), with 18.0 % gross and 11.0 % net annual return at about 9.7 % volatility after assumed 2 % and 20 % fees — [2014 paper](https://fairmodel.econ.yale.edu/ec439/hurst.pdf); [Alpha Architect summary of the 2017 version](https://alphaarchitect.com/2018/02/time-series-momentum-aka-trend-following-the-historical-evidence/). This is a hypothetical back-cast by a manager that sells trend funds.
- AQR itself reports that trend following "delivered lower returns in the current decade compared to their multi-decade history" (the 2010s), blaming fewer large market moves — [AQR, You Can't Always Trend When You Want](https://www.aqr.com/Insights/Research/White-Papers/You-Cant-Always-Trend-When-You-Want)

**Trend following with ETFs (long-only moving-average timing)**
- Zakamulin (Journal of Asset Management 2014): out of sample and with realistic costs, the reported performance of moving-average and time-series-momentum timing is "highly overstated" — [article](https://link.springer.com/article/10.1057/jam.2014.25); net out-of-sample results are mixed, with only three of eight strategy-index combinations beating buy-and-hold on Sharpe ratio — [CXO Advisory summary](https://www.cxoadvisory.com/technical-trading/net-performance-of-sma-and-intrinsic-momentum-timing-strategies)
- A 2025 update of Faber's tactical asset allocation rule (five assets, one trend signal each, monthly rebalancing) reports for 2006 to March 2025: CAGR 6.05 %, Sharpe 0.68, maximum drawdown 11.7 %, below the in-sample period — [Concretum write-up](https://concretumgroup.substack.com/p/global-tactical-asset-allocation). The page gives no buy-and-hold comparison and no cost assumption.

**Short-term reversal**
- De Groot, Huij and Zhou (JBF 2012): restricted to large caps, reversal strategies earn 30 to 50 bps a week net of costs — [paper record](https://repub.eur.nl/pub/25718); the cost model assumes one large institutional trader (about USD 1 million per trade), so the result is "likely inapplicable to the typical individual investor" — [CXO Advisory summary](https://www.cxoadvisory.com/technical-trading/short-term-reversal-and-trading-friction/)

**Overnight versus intraday returns**
- Lou, Polk and Skouras (JFE 2019): profits of 14 strategies accrue either entirely overnight or entirely intraday, usually with opposite signs; the authors note transaction costs make trading these patterns "much less attractive" — [paper](https://personal.lse.ac.uk/polk/research/TugOfWar.pdf)
- Bondarenko and Muravyev (JFQA 2023), E-mini S&P 500 futures 2004 to 2018: four hours around the European open account for the entire average market return (Sharpe about 1.6 for that window); the other 20 hours average a "noisy zero" — [JFQA abstract](https://www.cambridge.org/core/journals/journal-of-financial-and-quantitative-analysis/article/abs/market-return-around-the-clock-a-puzzle/089E33AC0B4D3B9A02CBA31EDF6505B3); window given as 11:30 pm to 3:30 am ET — [Alpha Architect summary](https://alphaarchitect.com/market-return-around-the-clock/)
- Live test that failed: the NightShares 500 ETF (NSPY), built to hold the index only overnight, was liquidated in July to August 2023 — [SEC filing](https://www.sec.gov/Archives/edgar/data/1199046/000158064223003676/nightshares497s.htm); it had about USD 3.7 million of assets and had lost 6.9 % since inception against a 22 % gain for the S&P 500 — [Bloomberg report republished by WealthManagement](https://www.wealthmanagement.com/etfs/-night-effect-etfs-to-shut-down-with-overnight-stock-returns-elusive)

**Turn of the month and other calendar effects**
- McConnell and Xu (Financial Analysts Journal 2008), US 1926 to 2005: turn-of-the-month returns of about 0.15 % (value-weighted) and 0.22 % (equal-weighted) over the four-day window — [abstract](https://ideas.repec.org/a/taf/ufajxx/v64y2008i2p49-64.html); "on average, investors received no reward for bearing market risk except at turns of the month", and the effect appears in 31 of 35 countries — [CFA Institute page](https://rpc.cfainstitute.org/research/financial-analysts-journal/2008/equity-returns-at-the-turn-of-the-month)
- Etula, Rinne, Suominen and Vaittinen (RFS 2020) tie it to month-end institutional cash needs (pensions, dividends), a structural flow rather than a statistical accident — [RFS](https://academic.oup.com/rfs/article/33/1/75/5494694)
- Pre-FOMC drift, a once-famous calendar effect, "disappeared after 2015" on announcement days both with and without press conferences (Kurov, Wolfe and Gilbert, Finance Research Letters 2021) — [journal record](https://ideas.repec.org/a/eee/finlet/v40y2021ics1544612320315956.html)

**Post-earnings-announcement drift**
- Martineau (Critical Finance Review 2022): drift has been non-existent in large stocks since 2006 and has only recently disappeared in microcaps — [journal page](https://nowpublishers.com/article/Details/CFR-0122); [working paper](https://cfr.ivo-welch.info/published/papers/martineau2021rest.pdf)
- A 2025 rebuttal by Subrahmanyam argues drift still exists, but with microcaps excluded the t-statistic falls to 1.43 — [UCLA Anderson brief](https://anderson-review.ucla.edu/is-post-earnings-announcement-drift-a-thing-again)

**Index rebalancing and the closing auction**
- Greenwood and Sammon (Journal of Finance 2025): the abnormal return on S&P 500 additions fell from 7.4 % in the 1990s to under 1 % in the last decade; the deletion effect fell from about -16 % in the 1990s to about zero in 2010 to 2020 — [NBER w30748](https://www.nber.org/system/files/working_papers/w30748/w30748.pdf); [journal record](https://ideas.repec.org/a/bla/jfinan/v80y2025i2p657-698.html)
- Bogousslavsky and Muravyev (Journal of Financial Markets 2023): closing-auction price deviations "revert quickly and almost completely" overnight, a third to a half of it in the first half-hour after the close — [journal record](https://ideas.repec.org/a/eee/finmar/v66y2023ics1386418123000502.html). The search did not surface a basis-point size.

**Intraday momentum**
- Gao, Han, Li and Zhou (JFE 2018): the first half-hour return of the S&P 500 ETF predicts the last half-hour return (predictive R-squared 1.6 %) — [paper](https://www3.nd.edu/~zda/intramom.pdf); the simple timing strategy returned about 6.3 % a year — [Alpha Architect summary](https://alphaarchitect.com/2014/08/attention-prop-traders-the-first-half-hour-of-trading-predicts-the-last-half-hour/)
- Zarattini, Aziz and Barbon (2024), SPY, May 2007 to April 2024, costs USD 0.0035 a share commission plus USD 0.001 slippage: the plain unlevered version earned 6.2 % a year at 10.9 % volatility (Sharpe 0.61), a "slight underperformance compared to the passive SPY exposure", with a worst day of -10.33 %; only after added trailing stops and volatility targeting with leverage "capped at 4x" does it reach 19.6 % a year, Sharpe 1.33, maximum drawdown 25 %. Two authors are affiliated with a proprietary trading firm and a day-trading education business (Peak Capital Trading, Bear Bull Traders) — [paper](https://alexandria.unisg.ch/server/api/core/bitstreams/a99aba00-f967-49b3-aceb-f544dc386e0b/content)

**Low volatility**
- Novy-Marx and Velikov (JFE 2022): betting-against-beta "earns positive returns after accounting for transaction costs, but earns these by tilting toward profitability and investment"; its performance is driven by a construction that in effect equal-weights, committing USD 1.05 per dollar to the bottom 1 % of market capitalisation — [JFE abstract](https://ideas.repec.org/a/eee/jfinec/v143y2022i1p80-106.html); [paper](https://mysimon.rochester.edu/novy-marx/research/BABAB.pdf); costs cut its profitability by more than 55 % (to 48 bps a month) and it has no significant net alpha against the five-factor model — [Alpha Architect summary](https://alphaarchitect.com/2019/08/betting-against-beta-bab-construction/)
- Baltussen, Blitz and van Vliet (JPM 2020) argue there is "little evidence that the low-risk effect is being arbitraged away" — [abstract](https://pure.eur.nl/en/publications/the-volatility-effect-revisited/)

**FX carry and other currency predictors**
- Bartram, Djuranovik, Garratt and Xu (JFQA 2025) study eleven currency predictors (momentum over 1, 3 and 12 months, a filter rule, carry, dollar carry, dollar exposures, term spread, value, output gap, Taylor rule). Gross returns are lower by 37 bps a month after publication and net returns by 34 bps; for net profits they "cannot reject the hypothesis that trading profits disappear completely post publication (p-value = 0.26)". Combined signals give quintile spreads of up to 74 bps gross and 45 bps net a month over the full sample — [paper](https://wrap.warwick.ac.uk/180610/7/mispricing-and-risk-premia-in-currency-markets.pdf); [JFQA](https://www.cambridge.org/core/journals/journal-of-financial-and-quantitative-analysis/article/mispricing-and-risk-premia-in-currency-markets/CB12427D463F25A14B5A4F20A1BB3FB4)
- The only US-listed G10 carry ETF (Invesco DB G10 Currency Harvest, DBV) was wound up around 10 March 2023 because of its net assets relative to expenses — [SEC filing](https://www.sec.gov/Archives/edgar/data/1354730/000119312523013247/d407214d424b3.htm)

**Intraday FX patterns**
- Krohn, Mueller and Whelan (Journal of Finance 2024): the dollar tends to appreciate before the major fixes and depreciate after them (a W-shaped pattern around the clock), explained by dealers' inventory risk — [journal record](https://econpapers.repec.org/RePEc:bla:jfinan:v:79:y:2024:i:1:p:541-578); [Bank of Canada working paper](https://www.bankofcanada.ca/2021/10/staff-working-paper-2021-48/)
- Breedon and Ranaldo (JMCB 2013): currencies tend to depreciate during their own local trading hours; the working paper says a "simple, profitable trading strategy" can be formed in EUR/USD — [SNB working paper](https://www.snb.ch/en/publications/research/working-papers/2011/working_paper_2011_04)

**Base rates for retail short-horizon trading**
- Brazil, 2013 to 2015: of the day traders who persisted for at least 300 days, 97 % lost money and 0.4 % earned more than a bank teller (USD 54 a day) — [Chague, De-Losso and Giovannetti](https://ideas.repec.org/p/fgv/eesptd/525.html)
- Taiwan, 1992 to 2006: fewer than 1 % of day traders were predictably profitable after fees — [Barber, Lee, Liu and Odean](https://faculty.haas.berkeley.edu/odean/papers/day%20traders/Day%20Trading%20Skill%20110523.pdf)
- EU regulators found 74 to 89 % of retail CFD accounts lose money, with average losses of EUR 1,600 to EUR 29,000 per client — [ESMA](https://www.esma.europa.eu/node/84933)
- Upper bound: the most successful quantitative fund on record, Medallion, averaged 66.1 % a year before fees and 39.2 % after, 1988 to 2018 — [CXO Advisory summary of Cornell's paper](https://www.cxoadvisory.com/investing-expertise/proof-of-superior-investment-expertise/)

### Inferences
My estimates of what each effect is worth today to a long-only, unlevered, cost-efficient investor, before the small-account fixed fees in section 2. "Excess" means over buy-and-hold of the same market unless stated.

| Effect | Realistic net annual excess return | Realistic Sharpe | Basis |
|---|---|---|---|
| Cross-sectional momentum, long-only | 0 to 2 % | 0.3 to 0.5 total (market-like) | Chen-Velikov 4 to 20 bps a month net long-short; long leg only |
| Time-series momentum, real futures version | not available here | 0.3 to 0.8 for funds | Needs futures, shorting, leverage |
| Trend following with ETFs (monthly MA filter) | about 0 % in return; lower drawdown | 0.5 to 0.7 total | Faber update Sharpe 0.68; Zakamulin |
| Short-term reversal | 0 or negative at retail size | not meaningful | Institutional cost model only; 96 % of friction anomalies fail |
| Overnight minus intraday | negative after two trades a day | negative | Roughly 3 to 4 bps a night gross (an 8 to 10 % annual market return spread over about 250 nights) |
| Turn of the month | 0 to 5 % versus cash; nothing versus buy-and-hold | low | Historical 1.8 to 7.2 % a year depending on how the 0.15 % is read (see Gaps); one round trip a month; the premium is the market's own |
| Other calendar effects, pre-FOMC | about 0 | about 0 | Kurov et al. |
| Post-earnings drift | about 0 in liquid stocks | about 0 | Martineau |
| Index additions, closing auction | about 0 for a slow trader | about 0 | Greenwood-Sammon; reversal completes within hours |
| Intraday momentum, unlevered | 0 or negative versus buy-and-hold | 0.6 total in a favourable backtest | Zarattini et al. plain version |
| Low volatility, long-only | 0 % in return; lower risk | 0.4 to 0.6 total | No net alpha versus five factors |
| FX carry and FX momentum | 0 to 2 % | 0 to 0.3 | Bartram et al.: net profit not distinguishable from zero after publication |
| Intraday FX patterns | negative after spread and commission | negative | Effects are a few bps; dealers are the marginal traders |

- The strategies with the best paper Sharpe ratios (overnight window, reversal, intraday momentum with 4x leverage) are exactly the ones that need many trades, shorting or leverage, which a small cash account cannot supply.
- Vendor and educator material was not used as evidence. The one such-adjacent source cited (Zarattini et al.) is included because its own unlevered result undercuts the headline.

### Gaps
- I could not open the McLean-Pontiff paper itself; the 26 % and 58 % figures and the monthly averages come from the CFA Institute digest.
- Whether McConnell and Xu's 0.15 % is a per-day average on turn-of-the-month days or a four-day cumulative figure was not confirmed; the two readings differ by a factor of four.
- I found no post-2020, net-of-cost study of long-only momentum or low-volatility portfolios, and no post-publication study of the turn-of-the-month effect (a search for a century-long calendar-anomaly study returned nothing usable).
- Basis-point sizes for closing-auction deviations and for the FX fixing pattern, and whether Breedon and Ranaldo's EUR/USD rule survives costs, were not confirmed.
- No reliable since-inception return for the DBV carry ETF was found. No Man Group material and no Quantpedia page was opened; Quantpedia entries appeared only as search results.

## 2. What does Interactive Brokers UK actually charge a small account in late 2026, and where is break-even at GBP 500?

### Takeaway
There is no account minimum and no inactivity fee, but the per-order minimum (about GBP 1.16 all-in for an LSE ETF on tiered pricing, GBP 3.00 on fixed, USD 2.00 for a spot FX order) is the binding cost: at GBP 500 a single round trip costs about 0.46 % on tiered pricing, so anything traded more than about ten times a year needs more gross edge than any documented anomaly provides. At GBP 3,000 the same round trip costs about 0.11 %, which permits monthly but not daily trading.

### Cited Findings

**Shares and ETFs**
- UK (GBP-denominated): Tiered 0.05 % of trade value, minimum GBP 1.00 per order, plus exchange and clearing fees; Fixed (smart-routed) 0.05 %, minimum GBP 3.00; Fixed direct-routed 0.10 %, minimum GBP 4.00; no maximum. Fractional-share minimum GBP 1.00. "UK stamp duty will be applied to all UK share purchases." A PTM levy of GBP 1.50 per qualifying trade "applies conditionally" — [IBKR UK commissions, Europe](https://www.interactivebrokers.co.uk/en/pricing/commissions-stocks-europe.php)
- LSE third-party fees on Tiered: exchange fee 0.0045 % of trade value (minimum GBP 0.10 per trade for ETFs, GBP 0.11 for other shares) and a clearing fee of GBP 0.06 — [IBKR LSE fee schedule](https://www.interactivebrokers.co.uk/en/accounts/fees/LSEstkfees.php?nhf=T)
- Euro markets (for example Netherlands, France, Germany): Tiered 0.05 %, minimum EUR 1.25, maximum EUR 29.00, plus third-party fees; Fixed smart-routed 0.05 %, minimum EUR 3.00; Euronext passes through EUR 0.75 per execution on ETFs even on Fixed. "Commissions on Western European stocks is just GBP 3 / EUR 3 per trade for typical trade sizes. For larger trades (those over GBP 6,000 / EUR 6,000) the cost is .05% of trade value" — [IBKR UK commissions, Europe](https://www.interactivebrokers.co.uk/en/pricing/commissions-stocks-europe.php)
- United States: Tiered USD 0.0035 a share, minimum USD 0.35 per order, plus regulatory, exchange and clearing fees (for example NSCC/DTC USD 0.0002 a share); Fixed USD 0.005 a share, minimum USD 1.00; maximum 1 % of trade value on both, and where the 1 % cap is below the minimum, the cap applies. Fractional example: USD 5.00 of stock costs USD 0.05 — [IBKR UK commissions, US](https://www.interactivebrokers.co.uk/en/pricing/commissions-stocks.php)
- Order-handling traps on the same pages: a modified order is treated as a cancel and replace and can attract a fresh minimum; an order that persists overnight counts as a new order for minimums; directed API orders cannot use Tiered pricing (smart-routed API orders can) — [IBKR UK commissions](https://www.interactivebrokers.co.uk/en/pricing/commissions-stocks-europe.php)

**Spot FX and currency conversion**
- Spot FX: 0.20 basis point of trade value, minimum USD 2.00 per order (first tier, up to USD 1 billion a month) — [IBKR UK spot currency commissions](https://www.interactivebrokers.co.uk/en/pricing/commissions-spot-currencies.php)
- Automatic conversion: "IB will typically add or subtract (at its discretion) 0.03% to the exchange rate" and charges no separate commission — [same page](https://www.interactivebrokers.co.uk/en/pricing/commissions-spot-currencies.php); AutoFX "will only occur for cash accounts and only for buy orders" — [IBKR AutoFX FAQ](https://www.interactivebrokers.co.uk/support/faq/content/autofx-642225504)
- Orders below USD 25,000 (the IdealPro minimum) are odd lots, generally filled 1 to 2 basis points outside the IdealPro quote and sometimes more slowly — [IBKR odd-lot FAQ](https://www.interactivebrokers.com/support/faq/content/odd-lot-fx-transactions-1163260635); [IdealPro minimum](https://www.interactivebrokers.com/support/faq/content/idealpro-minimum-mean-65996956)

**Stamp duty**
- Stamp Duty Reserve Tax is 0.5 % on electronic purchases of shares in UK-incorporated companies; buying foreign shares outside the UK normally carries none — [GOV.UK](https://www.gov.uk/tax-buy-shares)
- Exchange-traded funds are exempt from stamp duty and SDRT under 2014 regulations — [HMRC manual STSM101065](https://www.gov.uk/hmrc-internal-manuals/stamp-taxes-shares-manual/stsm101065); [SI 2014/911](https://www.legislation.gov.uk/uksi/2014/911/made/data.html)
- Shares admitted to a recognised growth market such as AIM, and not listed on any market, are exempt (from 28 April 2014) — [HMRC manual STSM041260](https://www.gov.uk/hmrc-internal-manuals/stamp-taxes-shares-manual/stsm041260); [STSM041270](https://gov.uk/hmrc-internal-manuals/stamp-taxes-shares-manual/stsm041270); AIM example in [STSM041285](https://www.gov.uk/hmrc-internal-manuals/stamp-taxes-shares-manual/stsm041285)
- UK Listing Relief: no 0.5 % SDRT for three years after listing for companies newly listed on a UK regulated market on or after 27 November 2025 — [HMRC policy paper](https://www.gov.uk/government/publications/stamp-duty-reserve-tax-relief-changes/stamp-duty-reserve-tax-uk-listing-relief)

**Market data, minimums, interest, withdrawals**
- Account minimum USD 0.00 and inactivity fee USD 0.00 for a standard individual account; the Stocks and Shares ISA has a GBP 3 monthly minimum activity fee — [IBKR UK required minimums](https://www.interactivebrokers.co.uk/en/accounts/required-minimums.php)
- Market data: free real-time streaming for US-listed stocks and ETFs from Cboe One and IEX (non-consolidated, not the national best bid and offer); free delayed data elsewhere where available; up to 100 free snapshot quotes a month. LSE UK Level 1 is GBP 1.00 a month for non-professionals. The US consolidated bundle is USD 10.00 a month, waived at USD 30 of monthly commissions. IBKR FX data is fee-waived. Snapshots cost USD 0.01 (US) or USD 0.03 (other) — [IBKR UK market data pricing](https://www.interactivebrokers.co.uk/en/pricing/market-data-pricing.php)
- An individual account needs at least USD 500 of equity (or equivalent), plus the subscription cost, to subscribe to and keep market data — [same page](https://www.interactivebrokers.co.uk/en/pricing/market-data-pricing.php)
- Interest on idle cash: nothing on the first GBP 8,000 or USD 10,000; above that, 3.388 % on GBP and 3.64 % on USD only for accounts with net asset value over USD 100,000, less for smaller ones — [IBKR UK interest rates](https://www.interactivebrokers.co.uk/en/accounts/fees/pricing-interest-rates.php)
- Two free withdrawals per calendar month — [IBKR UK other fees](https://www.interactivebrokers.co.uk/en/pricing/other-fees.php)

**Spreads**
- One snapshot only: the iShares Core S&P 500 UCITS ETF (CSP1) was quoted 47,296p to 47,317p on 19 May 2025, about 4 to 5 bps wide — [Fidelity factsheet page](https://fidelity.co.uk/factsheet-data/factsheet/IE00B5BMR087-ishares-vii-plc/price-chart)

### Inferences
All-in commission per order for an LSE-listed ETF (Tiered = commission + exchange + clearing; no stamp duty on ETFs), computed from the schedules above:

| Order size | Tiered, GBP | Tiered, % | Fixed, GBP | Fixed, % |
|---|---|---|---|---|
| GBP 100 | 1.16 | 1.16 % | 3.00 | 3.00 % |
| GBP 250 | 1.16 | 0.46 % | 3.00 | 1.20 % |
| GBP 500 | 1.16 | 0.23 % | 3.00 | 0.60 % |
| GBP 1,000 | 1.16 | 0.12 % | 3.00 | 0.30 % |
| GBP 3,000 | 1.70 | 0.06 % | 3.00 | 0.10 % |

Annual commission drag if the whole account is turned over (one round trip = one buy and one sell):

| Round trips a year | GBP 500, Tiered | GBP 500, Fixed | GBP 3,000, Tiered | GBP 3,000, Fixed |
|---|---|---|---|---|
| 4 (quarterly) | 1.9 % | 4.8 % | 0.5 % | 0.8 % |
| 12 (monthly) | 5.6 % | 14.4 % | 1.4 % | 2.4 % |
| 52 (weekly) | 24.1 % | 62.4 % | 5.9 % | 10.4 % |
| 252 (daily) | 117 % | 302 % | 28.5 % | 50.4 % |

- Add the spread: assuming 5 to 10 bps per round trip in the most liquid LSE ETFs (an assumption resting on one snapshot), monthly trading adds 0.6 to 1.2 % a year and daily trading 13 to 25 %.
- Break-even at GBP 500 on Tiered pricing: a round trip must gain more than about 0.5 % before it earns anything. Against a generous 5 % a year gross edge, that allows at most about nine or ten full round trips a year; at GBP 3,000, about 27.
- Splitting GBP 500 across five positions multiplies the damage: five GBP 100 positions rotated monthly cost about 28 % a year in minimum commissions. At GBP 500 the account can sensibly hold one or two instruments.
- UK ordinary shares (not ETFs, not AIM) cost a further 0.5 % stamp duty on each purchase: twelve rotations a year is 6 % a year in duty alone.
- US shares are the cheapest route per order (USD 0.35, about 0.05 % of a USD 650 order), but US ETFs are closed to UK retail clients (section 3), so that cheapness only reaches single stocks.
- Spot FX: USD 2.00 on a USD 650 order is 0.31 % per side (0.62 % per round trip), and 0.05 % per side on USD 4,000. The minimum only stops binding at USD 100,000 per order. For converting currency to buy a foreign share, AutoFX at 0.03 % is cheaper than a manual FX order below about USD 6,700.
- At a GBP/USD rate near 1.34 (the rate in IBKR's own ISA example), GBP 500 is about USD 670, so a drawdown of roughly 25 % would take the account below the USD 500 needed to keep market-data subscriptions.

### Gaps
- The conditions for the GBP 1.50 PTM levy were not opened (it has historically applied only to large trades; unverified here).
- The non-professional price of Euronext Level 1 data could not be read reliably from the page; the "Europe Equity and Derivative Display Value Bundle" is EUR 12.50, waived for accounts generating USD 35 a month in commissions.
- No systematic source for average LSE ETF spreads was found; the spread assumption rests on one snapshot.
- US withholding tax on dividends and the tiny US regulatory fees were not costed.

## 3. What can a UK retail cash account not do, and what replaces it?

### Takeaway
It cannot short, borrow, hold a negative currency balance, or reuse sale proceeds before they settle (two business days for UK and European trades until October 2027), and UK retail clients cannot buy US-domiciled ETFs at all. The substitutes are LSE-listed UCITS ETFs and daily-reset leveraged or inverse products, whose financing, fees and volatility decay make them tools for one-day bets rather than a source of return; fractional shares exist but not through the API.

### Cited Findings

**Shorting, margin, settlement**
- Short selling needs a margin account: "IBKR supports short selling of fractional and whole shares provided you have a Margin account" — [IBKR UK fractional trading](https://www.interactivebrokers.co.uk/en/trading/fractional-trading.php)
- "Cash accounts are restricted from holding a short balance in any non-base currency as this would constitute a margin loan" — [IBKR knowledge base](https://ibkb.interactivebrokers.com/it/tag/forex?page=4)
- "New opening orders in Cash accounts only allow trading using the settled cash balance"; US stock trades settle T+1 — [IBKR FAQ, buying power in a cash account](https://www.interactivebrokers.com/support/faq/content/buying-power-less-than-available-699740704)
- Free-riding: closing a position bought with unsettled funds triggers a 90-day "Cash Up Front" restriction — [IBKR FAQ, free riding](https://www.interactivebrokers.com/support/faq/content/free-riding-rule-1163245617)
- Using unsettled funds requires upgrading to a margin account; approval depends on declared finances, experience and objectives, and margin applies only while equity stays above USD 2,000 — [IBKR FAQ, unsettled funds](https://www.interactivebrokers.com/support/faq/content/trade-using-unsettled-funds-696231380)
- The UK moves from T+2 to T+1 settlement on 11 October 2027 — [FCA](https://www.fca.org.uk/markets/about-t1-settlement)

**US ETFs and PRIIPs**
- "IBKR is required to block direct trading of US ETFs for retail clients in the EEA and UK" because US issuers do not produce Key Information Documents; the alternatives it lists are European-issued equivalents, CFDs, or reclassification as a professional client — [IBKR UK FAQ](https://www.interactivebrokers.co.uk/support/faq/content/options-eea-uk-retail-clients-691845113)
- The FCA's Consumer Composite Investments regime replaces the PRIIPs KID: rules in force from 6 April 2026, with firms allowed to keep existing disclosures until 8 June 2027 — [FCA PS25/20](https://www.fca.org.uk/publications/policy-statements/ps25-20-supporting-informed-decision-making-final-rules-consumer-composite-investments); [CMS summary](https://cms.law/en/gbr/legal-updates/fca-finalises-ccis-regime)

**Fractional shares**
- Available on eligible US, Canadian and European stocks and ETFs from USD 1; in the UK for all account types except ISA and Junior ISA; an IBKR affiliate is generally the counterparty — [IBKR UK fractional trading](https://www.interactivebrokers.co.uk/en/trading/fractional-trading.php)
- "Fractional trading is supported via FIX/CTCI but not via API at this time" — [IBKR FAQ](https://www.interactivebrokers.com/support/faq/content/fractional-trading-available-api-84637087)

**Leveraged and inverse exchange-traded products**
- The FCA's multi-firm review (published 12 January 2026) notes 3x products are popular on the LSE (three of the ten most-traded ETPs in December 2025), that consumers trading complex ETPs rose 23 % in a year, and that 82 % of 531,007 trades (July 2024 to July 2025) were held longer than the manufacturers' recommended one-day holding period. About 70 % of consumers passed the appropriateness test first time, and the FCA expects product-specific tests under COBS 10A — [FCA, complex exchange traded products](https://www.fca.org.uk/publications/good-and-poor-practice/complex-exchange-traded-products)
- IBKR requires a knowledge quiz for leveraged products, limited to three attempts per product in 24 hours — [IBKR appropriateness quiz FAQ](https://www.interactivebrokers.co.uk/support/faq/articles/eu-appropriateness-knowledge-quiz-570569288)
- WisdomTree S&P 500 3x Daily Leveraged (3USL): management fee 0.75 % a year plus a daily swap rate of 0.00136 % — [WisdomTree product page](https://www.wisdomtree.com/ie/products/equities/wisdomtree-sp-500-3x-daily-leveraged)
- Leverage Shares 5x Long S&P 500 ETP: 0.75 % management fee, leverage by margin borrowing, listed on the LSE among others — [product page](https://leverageshares.com/en/etps/leverage-shares-5x-long-sp-500-etp). Its Key Information Document valid at 1 November 2026 gives a recommended holding period of one day and ongoing costs of 0.0021 % a day (management and administration) plus 0.0222 % a day (transaction costs), USD 2.43 a day per USD 10,000 — [KID, November 2026](https://leverageshares.com/documents/en-eu/kid/1126_5x_spx_kid_en.pdf). The July 2026 version showed transaction costs of only 0.0003 % a day — [KID, July 2026](https://leverageshares.com/documents/en-eu/kid/0726_5x_spy_kid_en.pdf)
- Volatility decay: because of daily rebalancing the fund "experiences a 'decay' rate" that grows with realised variance and with the square of leverage (Avellaneda and Zhang's formula: decay is about ((leverage squared minus leverage) / 2) times variance, plus financing and fees), and "bearish LETFs have more exposure to volatility (a higher decay rate) than bullish ETFs with the same leverage ratio" — [Avellaneda and Zhang](https://math.nyu.edu/inmemoriam/avellaneda/LETFRISKPROF.pdf)

**Personal-dealing rules**
- FCA rule COBS 11.7 (personal account dealing) carves out personal transactions in units of UCITS-type collective undertakings and transactions under discretionary management with no prior communication — [FCA Handbook COBS 11.7](https://www.handbook.fca.org.uk/handbook/COBS/11/7.html)

### Inferences
- Settlement is a hidden capacity limit. With UK and European trades settling T+2 until October 2027, money from a sale on Monday can buy again on Wednesday, so a strategy that is in and out daily can only use a third to a half of the account each day, which shrinks every order and raises the minimum-commission percentage further.
- Decay from the formula above, before financing and fees: at 16 % index volatility, about 7.7 % a year for 3x, 25.6 % for 5x and 15.4 % for -3x; at 30 % volatility, 27 %, 90 % and 54 %.
- Illustration with assumed inputs (5 % equity premium, 16 % volatility, 3.9 % cash rate): expected compound growth is about 7.6 % a year unlevered, about 6.1 % for a 3x product after its 1.25 % fee and swap cost (0.75 % plus 0.00136 % a day), and about -12 % for a 5x product if the November 2026 KID costs (0.0243 % a day, about 8.9 % annualised) ran all year. On these inputs leverage above about 2x lowers expected growth; it only widens the range of outcomes. Leveraged products do not create edge.
- For automation at GBP 500, the lack of API fractional orders means whole shares only: an ETF priced near GBP 470 a share (CSP1) is one share or nothing. Low-priced share classes are needed, or orders must be placed by hand.
- A "carry" position cannot be collected in this account: no leverage, no short currency, and no interest on the first GBP 8,000 or USD 10,000. It would have to be held through foreign-currency money-market or short-bond UCITS ETFs.
- For anyone whose employer has a personal-dealing policy, index products (UCITS ETFs) and currencies are the instruments least likely to collide with it; any strategy needing single company shares (momentum baskets, reversal, earnings drift, index changes) may need pre-clearance, holding periods or be barred outright. The employer's own policy, not the FCA rule, is what binds.

### Gaps
- I did not confirm which 3x and 5x lines IBKR UK actually offers to retail clients, nor the content or pass mark of its quiz.
- Whether the Consumer Composite Investments regime will let UK retail clients buy US-domiciled ETFs after June 2027 was not answered by any source found; as of this date IBKR still blocks them.
- The stamp-duty treatment of leveraged ETPs that are debt securities rather than funds was not sourced.
- The Leverage Shares KID does not say whether its "transaction costs" include margin interest, and the figure moved seventy-fold between the July and November 2026 versions; a separate search result quoted 7.22 % a year from a KID I could not identify.
- The FCA Handbook page for COBS 11.7 would not render; the carve-out wording comes from search extracts.
- The FCA review gives no figure for the share of leveraged-ETP consumers who lose money.

## 4. UK tax on trading gains for an individual, in brief

### Takeaway
Gains are normally capital gains, not trading income: GBP 3,000 a year is exempt, then 18 % or 24 %, and a Stocks and Shares ISA removes the tax but at IBKR costs GBP 3 a month in minimum activity and excludes fractional shares. At GBP 500 to GBP 3,000 of capital, tax is irrelevant to the outcome; the paperwork is not.

### Cited Findings
- 2026 to 2027: capital gains tax on shares is 18 % within the basic-rate band and 24 % above it; the annual exempt amount is GBP 3,000 — [GOV.UK](https://www.gov.uk/capital-gains-tax/rates)
- Secondary summaries of the Autumn Budget 2026 report no change to the main capital gains tax rates — [Travers Smith](https://www.traverssmith.com/knowledge/knowledge-container/the-autumn-budget-2026-personal-taxes/); [CMS](https://cms.law/en/gbr/legal-updates/autumn-budget-2026-key-tax-announcements)
- Trading or investing: for individuals HMRC's position is that "transactions in shares which do not amount to investment are speculative transactions falling short of trading, unless there are particular factors which take the case 'out of the norm'", and "the prima facie presumption" is that an individual is not trading (Salt v Chamberlain); such dealings "are dealt with under the Capital Gains Tax rules" — [HMRC Business Income Manual BIM56850](https://www.gov.uk/hmrc-internal-manuals/business-income-manual/bim56850)
- Reporting: gains above the allowance go on a Self Assessment return or the real-time service — [GOV.UK](https://www.gov.uk/capital-gains-tax/reporting-and-paying-capital-gains-tax); someone registered for Self Assessment must also report when total disposal proceeds exceed GBP 50,000, even if the gain is within the allowance — [GOV.UK](https://www.gov.uk/report-and-pay-your-capital-gains-tax/if-you-have-other-capital-gains-to-report); [LITRG](https://www.litrg.org.uk/tax-guides/capital-gains-tax/capital-gains-tax-reporting)
- Matching rules: disposals are matched first to same-day purchases, then to purchases in the following 30 days, then to the pooled Section 104 holding — [HMRC helpsheet HS284](https://www.gov.uk/government/publications/shares-and-capital-gains-tax-hs284-self-assessment-helpsheet/hs284-shares-and-capital-gains-tax-2025)
- ISA: the 2026 to 2027 subscription limit is GBP 20,000 — [GOV.UK](https://www.gov.uk/individual-savings-accounts); a Stocks and Shares ISA "shelters your investments from Income Tax and Capital Gains Tax"; IBKR's has a GBP 3 monthly minimum activity fee (offset by commissions), GBP-only funding, automatic FX at 0.03 %, and can only be opened as a GBP cash account (no margin) — [IBKR ISA FAQ](https://www.interactivebrokers.co.uk/support/faq/content/information-regarding-ibukl-isa-individual-1117410812); it excludes fractional shares — [IBKR UK fractional trading](https://www.interactivebrokers.co.uk/en/trading/fractional-trading.php)

### Inferences
- A strategy that turns GBP 3,000 over twenty times a year passes GBP 50,000 of proceeds and creates a reporting duty for anyone already in Self Assessment, with every disposal needing the same-day and 30-day matching rules. That is real administrative cost for a few pounds of gain.
- If GBP 12,000 a year of gains were ever reached outside an ISA, tax would be about GBP 1,620 (basic rate) to GBP 2,160 (higher rate), so roughly GBP 14,000 to GBP 14,800 gross would be needed.
- The ISA's GBP 3 monthly minimum is 7.2 % a year of a GBP 500 account if no commissions are generated; it only makes sense once commissions already exceed GBP 3 a month or the account is large.
- The ISA limit also caps how quickly meaningful capital can be sheltered: the GBP 120,000 to GBP 240,000 that section 5 shows is needed would take six to twelve years of full subscriptions.
- The same presumption cuts both ways: speculative losses are capital losses, not trading losses to set against salary.

### Gaps
- Budget 2026 details come from law-firm summaries, not the Budget documents; the annual exempt amount for 2027 to 2028 and any stamp-duty change were not confirmed.
- BIM56850 does not discuss loss relief; the statement on losses above is inference from the capital-gains treatment.
- Dividend tax, the offshore "reporting fund" rules for non-UK ETFs and US dividend withholding were not researched.

## 5. For each candidate: realistic monthly GBP on GBP 500 and GBP 3,000, and the capital GBP 1,000 a month would need

### Takeaway
No candidate is plausible for GBP 1,000 a month at this capital: the target is a 2,400 % annual return on GBP 500 and 400 % on GBP 3,000, against realistic net returns of 0 to 7 % a year, so the honest figures are GBP 0 to 3 a month on GBP 500 and GBP 0 to 18 a month on GBP 3,000. At realistic returns GBP 1,000 a month needs roughly GBP 120,000 to GBP 240,000 of capital; the least bad systematic option is a monthly trend or buy-and-hold rule in one or two UCITS ETFs, and most of the rest lose money to the minimum commission.

### Cited Findings
Inputs used below (each sourced in sections 1 to 3):
- Costs: LSE ETF Tiered minimum GBP 1.00 plus GBP 0.10 exchange and GBP 0.06 clearing; Fixed minimum GBP 3.00; spot FX minimum USD 2.00; stamp duty 0.5 % on UK shares — [IBKR UK commissions](https://www.interactivebrokers.co.uk/en/pricing/commissions-stocks-europe.php); [IBKR LSE fees](https://www.interactivebrokers.co.uk/en/accounts/fees/LSEstkfees.php?nhf=T); [IBKR spot FX](https://www.interactivebrokers.co.uk/en/pricing/commissions-spot-currencies.php); [GOV.UK](https://www.gov.uk/tax-buy-shares)
- Strongest single anomalies net about 10 bps a month and combinations about 20 bps a month after costs and publication — [Chen and Velikov](https://www.cambridge.org/core/journals/journal-of-financial-and-quantitative-analysis/article/zeroing-in-on-the-expected-returns-of-anomalies/945133D5A3ECEEAF466AEE91551FD225)
- ETF trend rule out of sample, 2006 to March 2025: CAGR 6.05 %, Sharpe 0.68 — [Concretum](https://concretumgroup.substack.com/p/global-tactical-asset-allocation)
- Intraday momentum on SPY: 6.2 % a year unlevered, 19.6 % a year with up to 4x leverage; SPY buy-and-hold 7.2 % a year over the same period by the authors' calculation — [Zarattini, Aziz and Barbon](https://alexandria.unisg.ch/server/api/core/bitstreams/a99aba00-f967-49b3-aceb-f544dc386e0b/content)
- Currency predictors: net profits not distinguishable from zero after publication — [Bartram et al.](https://wrap.warwick.ac.uk/180610/7/mispricing-and-risk-premia-in-currency-markets.pdf)
- Medallion averaged 66.1 % a year gross — [CXO Advisory](https://www.cxoadvisory.com/investing-expertise/proof-of-superior-investment-expertise/)
- Cash accounts trade on settled cash only; US ETFs are blocked; fractional orders are not available by API — [IBKR FAQ](https://www.interactivebrokers.com/support/faq/content/buying-power-less-than-available-699740704); [IBKR UK FAQ](https://www.interactivebrokers.co.uk/support/faq/content/options-eea-uk-retail-clients-691845113); [IBKR FAQ](https://www.interactivebrokers.com/support/faq/content/fractional-trading-available-api-84637087)

### Inferences

**The arithmetic of the target**

| Annual net return | Monthly GBP on GBP 500 | Monthly GBP on GBP 3,000 | Capital for GBP 1,000 a month |
|---|---|---|---|
| 3 % (alpha only, optimistic) | 1.25 | 7.50 | GBP 400,000 |
| 6 % (ETF trend rule, out of sample) | 2.50 | 15 | GBP 200,000 |
| 7 % (equity buy-and-hold, assumed) | 2.90 | 17.50 | GBP 171,000 |
| 10 % | 4.20 | 25 | GBP 120,000 |
| 19.6 % (levered intraday backtest) | 8.20 | 49 | GBP 61,000 |
| 66 % (Medallion, gross) | 27.50 | 165 | GBP 18,200 |
| Required on GBP 3,000 | | 1,000 | 400 % a year |
| Required on GBP 500 | 1,000 | | 2,400 % a year |

Even the best record in the history of quantitative investing, applied to GBP 3,000, yields about GBP 165 a month.

**Ranking (all verdicts are for the GBP 1,000-a-month target)**

| Rank | Candidate | Net annual return at this size | GBP a month on 500 | GBP a month on 3,000 | Capital for GBP 1,000 a month | Verdict |
|---|---|---|---|---|---|---|
| 1 | Buy and hold one broad UCITS equity ETF (benchmark) | 5 to 8 % assumed | 2 to 3 | 12 to 20 | 150,000 to 240,000 | Implausible |
| 2 | Monthly trend filter on 2 to 5 UCITS ETFs | 1.5 to 3.7 % at 500; about 5.5 % at 3,000 | 0.6 to 1.5 | 13 to 14 | about 200,000 to 230,000 | Implausible |
| 3 | Long-only momentum or low-volatility (factor ETF or small basket) | market return plus 0 to 2 %, less costs | 2 to 4 (alpha under 1) | 12 to 25 (alpha under 5) | 120,000 to 240,000 | Implausible |
| 4 | Turn-of-the-month timing | about 0 at 500; 0 to 5 % at 3,000 | -0.5 to 0.4 | 0 to 13 | 240,000 or more | Implausible |
| 5 | Leveraged ETP (3x) held or trend-filtered | no higher expected growth than unlevered; very wide range | -25 to 25 in any one year | -150 to 175 in any one year | not definable (no edge) | Implausible |
| 6 | FX carry, unlevered | 0 to 1 % | 0 to 0.4 | 0 to 2.5 | over 1,000,000 | Implausible |
| 7 | Short-term reversal in stocks | negative at 500; about 0 at 3,000 | negative | -10 to 10 | none | Implausible |
| 8 | Post-earnings drift; index changes; closing auction | about 0 before costs | negative | negative | none | Implausible |
| 9 | Intraday momentum via LSE products | negative after minimums | negative | negative | none | Implausible |
| 10 | Overnight-only holding | negative | negative | negative | none | Implausible |
| 11 | Intraday FX patterns | negative | negative | negative | none | Implausible |

Nothing rates "plausible" or "marginal". Candidates 1 to 3 are sound ways to hold savings, not ways to produce income from this capital.

**Candidate notes** (mechanism; evidence; costs; what kills it; honest test; single-stock flag)

1. Buy and hold (benchmark). Mechanism: equity risk premium. Costs: one GBP 1.16 order, fund fee under 0.1 %. Kills it: nothing structural; drawdowns of 30 to 50 %. Test: none needed. Index product, no dealing issue. Every other candidate must beat this after costs.
2. ETF trend filter. Mechanism: hold each ETF only while above its 10-month average. Evidence: Sharpe 0.68 and 11.7 % maximum drawdown since 2006 in one update, but Zakamulin finds the edge over buy-and-hold mostly disappears out of sample. Costs: roughly 10 to 20 orders a year, GBP 12 to 23, which is 2.3 to 4.6 % of GBP 500 and 0.4 to 0.8 % of GBP 3,000. Kills it: whipsaw markets; minimum commissions when capital is split across five funds; whole-share orders by API. Test: index total-return data from the 1970s, a few days of work; live confirmation takes a decade or more. Index products.
3. Momentum or low volatility. Mechanism: under-reaction; leverage constraints. Evidence: net long-short premium of 4 to 20 bps a month after publication; no net alpha for low beta against five factors. Costs: a five-stock US basket rotated monthly costs about USD 42 a year in minimums (about 6 % of GBP 500); UK shares add 0.5 % duty per purchase. Kills it: momentum crashes; a five-stock basket is mostly noise; a factor ETF is just buy-and-hold with a higher fee. Test: needs survivorship-free stock data (CRSP-style, not free). Basket version depends on single stocks: flag for personal-dealing rules.
4. Turn of the month. Mechanism: month-end institutional cash demand. Evidence: strong 1926 to 2005 and in 31 of 35 countries; no post-publication test found. Costs: 12 round trips, 5.6 % a year at GBP 500 and 1.4 % at GBP 3,000 plus spread. Kills it: its entire premium is the market's own return, so it cannot beat buy-and-hold by more than the cash interest earned while out, and IBKR pays none on small balances; T+2 settlement. Test: daily index data, one day of work; decades to confirm live. Index product.
5. Leveraged ETPs. Mechanism: none; leverage scales exposure. Evidence: FCA finds 82 % of trades held beyond the one-day design horizon. Costs: about 1.25 % a year (3x S&P) to about 8.9 % (5x, annualising the November 2026 KID) plus decay of 8 to 26 % a year at normal volatility, far more in a crash. Kills it: one volatile sideways year; a 20 % one-day index fall wipes out a 5x product. Test: can be simulated from daily index returns in a day. Index product, but classed as complex and needs the appropriateness quiz. This is the only entry that could show a three-figure month on GBP 3,000, and it does so by gambling the capital, not by edge.
6. FX carry. Mechanism: high-yield currencies earn the rate differential. Evidence: post-publication net profit indistinguishable from zero; the carry ETF closed in 2023. Costs: USD 2.00 per conversion (0.31 % of GBP 500), no interest on balances this small. Kills it: no leverage or shorting; currency moves of 8 to 10 % a year swamp a 1 to 2 % differential. Test: free central-bank and FX data, days. Currencies, no dealing issue.
7. Short-term reversal. Mechanism: paid for providing liquidity. Evidence: 30 to 50 bps a week in large caps under an institutional cost model before 2010; the long-short form needs shorting. Costs: ten USD 65 positions rotated weekly cost about 1.1 % a week at GBP 500 (56 % a year); about 9 to 12 % a year at GBP 3,000. Kills it: minimum commissions; the short leg is unavailable; decay. Test: survivorship-free daily data with spreads. Single stocks: flag.
8. Earnings drift, index changes, closing auction. Evidence: drift absent in large stocks since 2006; index-addition effect under 1 %; auction deviations reverse within hours and need imbalance feeds and fast execution. Kills it: all three are single-stock, event-driven and now competed away. Test: event databases that are not free. Single stocks: flag.
9. Intraday momentum. Evidence: unlevered it trailed buy-and-hold in the authors' own table; the 19.6 % figure needs 4x intraday margin and shorting, and comes from authors with a commercial interest. Costs here: one round trip a day is 117 % a year at GBP 500 and 28.5 % at GBP 3,000; US ETFs are blocked, LSE overlaps US hours for only two hours, and T+2 ties up capital. Test: intraday bars for LSE products, which are thin; months of paper trading. Index products.
10. Overnight-only. Evidence: about 3 to 4 bps a night gross; the fund built on it lost money and closed. Costs: 46 bps a round trip at GBP 500, 11 bps at GBP 3,000. Kills it: cost exceeds edge by a factor of three to fifteen; LSE opening spreads; settlement. Test: open and close prices, one day; the answer is already negative.
11. Intraday FX patterns. Evidence: patterns of a few basis points, attributed to dealer inventory. Costs: 31 bps a side at GBP 500, 5 bps a side at GBP 3,000, plus 1 to 2 bps odd-lot slippage. Kills it: costs are ten to a hundred times the effect. Test: tick data; pointless at this size.

**How long an honest test takes**
- The t-statistic of a strategy's mean return is roughly its Sharpe ratio times the square root of the number of years. A true Sharpe of 0.5 needs about 16 years of live data to reach t = 2, a Sharpe of 0.3 about 44 years, a Sharpe of 1.0 about four. A few good months on a small account say nothing.
- Backtests here must include the GBP 1.16 or GBP 3.00 minimum per order, whole-share rounding, T+2 cash availability and the spread at the time of day traded; omitting these turns every negative candidate above into an apparent winner.

**What would change the picture**
- Capital, not cleverness: every plausible return in the table scales linearly with money, and the fixed fees stop mattering near GBP 3,000 to GBP 5,000 for monthly trading.
- A margin account would add shorting and intraday reuse of cash but not edge; the retail loss rates for leveraged products (74 to 89 %) are the relevant base rate.

### Gaps
- Equity buy-and-hold at 5 to 8 % a year is an assumption, not a sourced forecast.
- The annual ranges for a 3x product are illustrations from assumed index returns, not estimates from data.
- I did not test any strategy on data; all per-candidate figures combine published results with the IBKR fee schedule.
- The number of trades a year for the trend rule (10 to 20) is an estimate; the Concretum page states no turnover.
- Research used about 75 tool calls, well over the 15 suggested in the brief, because the Interactive Brokers site blocked the standard fetcher and each paper needed its own lookup.
