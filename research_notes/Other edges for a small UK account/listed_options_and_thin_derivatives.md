# Listed options and thinly traded listed derivatives: edges for a small, buy-only UK retail account at Interactive Brokers

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Researched 2026-12-15. Scope: listed options and other listed derivatives that one UK retail client can BUY in an Interactive Brokers (IBKR) UK cash account (long calls, long puts, long spreads; no margin, no naked shorts, no futures, no CFDs), with capital scenarios of GBP 500 and GBP 3,000. The two markets already studied (CAC 40 and AEX options on Euronext) are background and are not redone here.

How to read these notes:

- **Cited Findings** are facts with a link. Where I read the document itself I say nothing extra. Where the fact comes only from a search-result summary and I did not open the page, it is marked *(search summary)*.
- **Inferences** are my own reading and arithmetic. Every monthly GBP figure in these notes is my own rough estimate, not a result from any study.
- IBKR's own web pages were read directly (fees, market data, permission levels, PRIIPs). Whether IBKR lists a product was checked with IBKR's contract search on 2026-12-15 (read-only look-ups; no orders, no account data). A listing does not prove a UK retail client is allowed to trade it: that shows only on the order ticket.
- The web-search allowance ran out near the end. Items I could not verify because of that are listed under Gaps (Cboe PutWrite index performance, the SMI settlement rule, evidence on retail "sniping" of warrant issuers, Goyal and Saretto, FTSE and DAX expiry studies).

**Bottom line.** I found **no market that has both (a) a structural or microstructure inefficiency a non-colocated trader can use and (b) enough volume to matter.** Every candidate fails on one side or the other:

| # | Candidate | Inefficiency usable at tens of ms? | Volume | Verdict for GBP 1,000 a month |
|---|---|---|---|---|
| C1 | Other averaging windows (EURO STOXX 50 Fridays, OMXS30, Hang Seng weeklies) | Part of payoff known, but deep and professionally quoted | Large (OESX about 1 million contracts a day) | Implausible |
| C2 | FTSE 100 monthly expiry auction (indicative settlement visible 10:10 to 10:15) | Possibly, 12 times a year | About 20,000 contracts a day, all expiries | Implausible (data costs USD 132 a month) |
| C3 | End-of-day dailies settled on a closing auction (OEXP, ODAP, FTSE mini dailies, FTSE MIB dailies) | No settlement edge | OEXP about 41,500 a day; ODAP about 3,300 | Implausible |
| C4 | Opening-print settlements (DAX, FTSE MIB, SMI, Nikkei, SPX a.m., VIX) | Trading stops before the print | Large in the US | Implausible (see C12 for the one usable effect) |
| C5 | Stale quotes in mid-size European short-dated index options | Unknown; no data | Small to medium | Implausible |
| C6 | Buying with resting limit orders | Cuts cost, is not an edge | Any | Implausible |
| C7 | Single-issuer listed derivatives (warrants, certificates) | Historically yes for fast traders in Korea | Unknown | Implausible |
| C8 | Systematic same-day (0DTE) or weekly index option buying | No: buyers pay the risk premium | Very large | Implausible |
| C9 | Earnings straddles | Small gross edge, eaten by spreads | Large | Implausible |
| C10 | Lottery-like out-of-the-money options | No: worst returns of all | Large | Implausible |
| C11 | Tail-hedge or long-volatility programme | No: negative long-run return | Large | Implausible |
| C12 | Third-Friday a.m.-settlement drift in US indices | Yes, structural, documented 2003 to 2021 | Very large | Implausible; marginal as a small experiment |
| C13 | Pinning at strikes | Needs short options or butterflies | Large | Implausible |
| C14 | Last-half-hour momentum expressed with 0DTE options | Unproven for options | Very large | Implausible |
| C15 | Limited-risk credit spreads (IBKR Level 3) | Collects the premium buyers pay | Very large | Implausible at this capital |
| C16 | Cash-secured puts | Same | Large | Implausible at this capital |

The arithmetic behind "implausible" is in section 3 (Inferences): GBP 1,000 a month is 200 % a month on GBP 500 and 33 % a month on GBP 3,000. With one trade a day at an aggressive (full-Kelly) stake, that needs a net edge of roughly 31 % of premium per trade on GBP 500, or 13 % on GBP 3,000, after spread and fees. The published literature shows buyers losing on average, and the best documented mispricing strategies earning a small fraction of that.

---

## 1. Which other listed option markets reachable at IBKR UK have an averaging, auction-based or otherwise partly predictable settlement AND meaningful volume?

### Takeaway
Outside the three averaging products already known (EURO STOXX 50 on Fridays, OMXS30, Hang Seng weeklies), no liquid index option reachable at IBKR settles on an average. The others settle on a single auction or opening print, and in most of them trading in the expiring series stops before the settlement price forms. The one new partial exception is the FTSE 100 monthly option, which keeps trading through a five-minute auction in which indicative values are published, but it expires once a month and its real-time data costs USD 132 a month at IBKR.

### Cited Findings

**Product-by-product settlement rules**

| Product (IBKR class) | Exact rule | Does the expiring option trade while the settlement value forms? | UK time |
|---|---|---|---|
| EURO STOXX 50 weekly and monthly options (OESX), Eurex | Average of index values 11:50 to 12:00 CET; trading to 12:00 ([Eurex OESX](https://www.eurex.com/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Options-69660), from the project's earlier report) | Yes, 10 minutes | Fri 10:50 to 11:00 |
| EURO STOXX 50 daily "End-of-Day" options (OEXP), Eurex | "EURO STOXX 50 index level based on the closing auction price of the respective index constituent"; close of trading on the last trading day 17:30 CET; contract size EUR 10 ([Eurex factsheet, Dec 2026](https://www.eurex.com/resource/blob/5107144/b775cbdb1c5db5abefe6d701b5bf981f/data/factsheet-daily-options.pdf)) | No: trading stops when the closing auction starts | 16:30 |
| DAX weekly and monthly options (ODAX), Eurex | Index value "based on Xetra auction prices of the respective index component shares"; the intraday auction starts at 13:00 CET; trading ends 13:00:00 CET ([Eurex ODAX](https://www.eurex.com/ex-en/markets/idx/dax/DAX-Options-139884)). Rule text: close of trading "shall be the start of the call phase of the intra-day auction" ([Eurex contract specifications, as of 7 Dec 2026](https://www.eurex.com/resource/blob/1637252/ce45bfc7a8fe70c2975a0fa4ddf09caf/data/2026_08_31_eurex_d_kontraktspezifikationen%20_en.pdf)) | No | 12:00 |
| DAX daily options (ODAP), Eurex | "based on the closing auction price of the respective index constituents at 17:30 CET"; contract size EUR 5 ([Eurex ODAX page](https://www.eurex.com/ex-en/markets/idx/dax/DAX-Options-139884); [factsheet](https://www.eurex.com/resource/blob/5107144/b775cbdb1c5db5abefe6d701b5bf981f/data/factsheet-daily-options.pdf)) | No | 16:30 |
| SMI options (OSMI), Eurex | Last trading day is "the trading day immediately preceding the final settlement day"; close of trading 5:20 p.m. CET ([Eurex contract specifications](https://www.eurex.com/resource/blob/1637252/ce45bfc7a8fe70c2975a0fa4ddf09caf/data/2026_08_31_eurex_d_kontraktspezifikationen%20_en.pdf)) | No: trading stops the evening before | n/a |
| FTSE 100 monthly options (ESX), ICE Futures Europe | Cash settled, European style, GBP 10 a point. EDSP is the FTSE 100 value calculated "with reference to the outcome of the EDSP intra-day auction at the London Stock Exchange" on the third Friday. Trading ceases "as soon as reasonably practicable after 10:15 (London time)" once the expiry value is determined ([ICE](https://www.ice.com/products/38716770/FTSE-100-Index-Option)) | **Yes, during the auction call** | 3rd Fri 10:10 to about 10:15 |
| LSE EDSP auction (feeds the row above) | "the auction call in each security starts at 10:10am"; uncrossing "from 10.15am" with a random start of up to 30 seconds; one 2-minute market-order extension and up to two 5-minute price-monitoring extensions (1 % threshold for the names making about 75 % of index weight, 3 % for the rest); continuous trading in the shares is suspended; FTSE "calculates and disseminates indicative real time index values during the EDSP intra-day auction period until such time that all the securities have uncrossed" ([London Stock Exchange](https://www.londonstockexchange.com/en/resources/markets-products/rules-and-regulations/exchange-delivery-settlement-price-intraday)) | | |
| FTSE 100 weekly options (FLX), ICE | "FTSE Weekly (FLX EDSP is closing auction)", unlike the monthly, where "ESX EDSP is intra-day auction" ([ICE 8LX specification](https://status.ice.com/api/productguide/spec/83049149/pdf)) | Not confirmed | about 16:30 |
| Mini FTSE 100 daily options (8LX), ICE | GBP 1 a point; front five days Monday to Friday; final settlement is the "Closing auction price of underlying index on day in question"; last trading day "The expiry day in question", with no time given; trading hours 08:00 to 16:50 London; tick 0.5 point ([ICE 8LX specification](https://status.ice.com/api/productguide/spec/83049149/pdf); [ICE product page](https://www.ice.com/products/83049149)) | Not confirmed | about 16:30 |
| FTSE MIB monthly options (MIBO), Borsa Italiana (IDEM) | Index value "calculated using the opening auction prices of each constituent on the last trading day"; expiry at 9:05 on the third Friday ([Euronext](https://live.euronext.com/en/resources/contracts-specifications/index-options-ftse-mib), *search summary*) | Not confirmed (see Gaps) | 08:05 |
| FTSE MIB weekly options | Settle at 9:05 on the Friday on the same opening-auction basis; if an opening auction price is missing, Borsa Italiana uses prices from the last session ([Euronext](https://live.euronext.com/en/resources/contracts-specifications/index-options-ftse-mib-weekly), *search summary*) | Not confirmed | 08:05 |
| FTSE MIB daily and end-of-month options | Multiplier EUR 2.5; expire each trading day at 17:30 CET; final settlement price from "the closing prices of each constituent on the last trading day"; last trading until 17:30 ([Borsa Italiana](https://www.borsaitaliana.it/derivati/specifichecontrattuali/mibo-dailies.en.htm)) | No | 16:30 |
| IBEX 35 options (MEFF) | Monthlies average 16:15 to 16:45; weeklies settle on the close ([MEFF circular](https://www.meff.es/docs/ing/normativa/circulares/2023/C-EX-DF-2023-05-MEFF-listed-contracts.pdf), from the earlier report) | Not available at IBKR (below) | |
| OMXS30 (Nasdaq Stockholm) | Legacy weeklies: volume-weighted average of the 30 stocks 15:00 to 16:00 CET; rule for the new dailies not confirmed ([Nasdaq rules](https://www.nasdaq.com/docs/2026/02/10/260119_Exchange_and_Clearing_Rules_Chapter_B_%28joint%29_blackline.pdf), from the earlier report) | Yes | 14:00 to 15:00 |
| Hang Seng weekly options (HKEX) | Average of 5-minute index snapshots through the expiry day ([HKEX](https://www.hkex.com.hk/Products/Listed-Derivatives/Equity-Index/Hang-Seng-Index-(HSI)/Weekly-Hang-Seng-Index-Options?sc_lang=en), from the earlier report) | Yes | overnight |
| Nikkei 225 mini options (Osaka Exchange) | Final settlement is the Special Quotation (SQ), "based on the total opening prices of each component stock of Nikkei 225 on the business day following the last trading day"; expiries every Wednesday and Friday ([JPX](https://www.jpx.co.jp/english/derivatives/products/domestic/225mini-options/01.html)) | No: trading stops the day before | n/a |
| Nikkei 225 options, planned change | Osaka Exchange announced on 26 March 2026 weekly contracts expiring Monday, Tuesday and Thursday from April 2027, so that maturities occur daily, and said it will keep the SQ method ([JPX news](https://www.jpx.co.jp/english/news/2040/20260326-01.html); [JPX comment summary](https://www.jpx.co.jp/english/rules-participants/public-comment/detail/d8/vk0khi000000x8cw-att/vk0khi000002xb5u.pdf), *search summary*) | | |
| S&P 500 monthly (SPX, a.m.) | Expire on the third Friday; settle on the Special Opening Quotation (SOQ), "based on the opening trade price of each constituent" ([Cboe SOQ note](https://cdn.cboe.com/api/global/us_indices/governance/SOQ-Settlement-of-Standard-AM-Settled-Index-Futures-and-Options.pdf), *search summary*). Expiring SPX and SPXO options trade until 9:25 a.m. ET, five minutes before the SOQ process ([Cboe notice](https://www.cboe.com/notices/content/?id=61537), *search summary*) | No | 14:30 |
| S&P 500 weeklies and dailies (SPXW), Mini-SPX (XSP) | P.M.-settled on the closing value ([Cboe](https://cboe.com/tradable_products/sp_500/spx_weekly_options/specifications/), *search summary*) | Single closing print | 21:00 |
| New a.m.-settled weeklies (SPXO) | "expire at the open of trading on their expiration date and settle to the SPX opening settlement price"; first expirations Wednesday 18 November and Wednesday 16 December 2026, chosen to line up with VIX settlement ([Cboe](https://www.cboe.com/insights/posts/cboe-introduces-am-settled-weekly-options-on-the-s-p-500-index/)) | No | 14:30 |
| VIX options | Settle on a Special Opening Quotation of the VIX on the morning of expiration, usually a Wednesday, calculated from the opening prices of SPX options expiring 30 days later ([Cboe VIX FAQ](https://markets.cboe.com/tradable_products/vix/faqs), *search summary*) | No | 14:30 |
| KOSPI 200 options (Korea Exchange) | Settlement rule not researched. At IBKR they need "trading permissions for Korea (Republic of) Futures", and IBKR does not allow clients to hold Korean won ([IBKR FAQ](https://www.interactivebrokers.co.uk/support/faq/content/trade-kospi-200-index-futures-51675269)) | Not open to an account without futures permission | |

**Volumes**

- Eurex, January to November 2026: OESX 230,626,499 contracts (34.16 % through the order book), ODAX 11,774,505 (72.34 %), OEXP 9,703,264 in 297,560 trades (83.75 %), OSMI 2,824,298, ODAP 769,989 in 117,067 trades (96.85 %) — [Eurex Quarterly Volatility Update, December 2026](https://www.eurex.com/resource/blob/5823356/3d05c0fc5f2f00eda08d15177e916499/data/EUREX_Eurex%20Quarterly%20Volatility%20Update%20-%20December%202026.pdf)
- Eurex's own average daily figures: OESX 964,419 contracts, OEXP 43,692 — [Eurex OESX whitepaper, September 2026](https://www.eurex.com/resource/blob/5564394/446458f44d6561530f8ef128eef5fb1d/data/20260508_Whitepaper_OESX_September_2026.pdf)
- OEXP: "ADV reaching around 34k contracts in 2025"; end clients were 33 % of 2026 volume when written; a second week of daily expiries and a new liquidity-provider scheme started in January 2026 — [Eurex news](https://www.eurex.com/ex-en/find/news-center/news/oexp-improving-order-book-quality-and-launching-further-expiries-4927306). Record day 6 March 2026 with more than 215,000 contracts — [Eurex whitepaper, May 2026](https://www.eurex.com/resource/blob/4966320/cc9b94762ed1fece4ae2ff20b6530a4c/data/20260508_Whitepaper_OESX_May_2026.pdf) *(search summary)*
- OEXP quotes are wide: at-the-money top-of-book relative spread 11.9 % in November 2026 (15.8 % in April 2025), against 1.7 % for OESX; quoted size 143 contracts — [Eurex Quarterly Volatility Update](https://www.eurex.com/resource/blob/5823356/3d05c0fc5f2f00eda08d15177e916499/data/EUREX_Eurex%20Quarterly%20Volatility%20Update%20-%20December%202026.pdf)
- ODAP on-screen liquidity providers named by Eurex: All Options, IMC, Maven Europe, Optiver — [Eurex daily options page](https://eurexchange.com/ex-en/markets/idx/daily-opt)
- Eurex November 2026: DAX options 1.23 million contracts, SMI options 321,000, OESX 24.5 million — [Eurex equity index briefing, December 2026](https://www.eurex.com/ex-en/find/news-center/news/equity-index-market-briefing-december-5823398)
- ICE FTSE 100 index options: October 2026 average 19,457 lots a day, year to date 21,552, open interest 981,668. The report has no row for the weekly (FLX) or the mini daily (8LX) options — [ICE equity derivatives monthly report](https://www.ice.com/equity-derivatives/equity-derivatives-monthly-newsletter). A third-party page gives 30,451 lots a day for 2026 to date; the two figures conflict — [The Investors Centre](https://www.theinvestorscentre.co.uk/trading/statistics/options-trading/) *(search summary)*
- Cboe, October 2026: SPX 5.5 million contracts a day, of which same-day (0DTE) 3.58 million; XSP 303,000 a day. In the overnight "Global Trading Hours" session: SPX 232,900 and XSP 35,800 a day — [Cboe](https://www.cboe.com/insights/posts/market-metrics-that-matter-derivatives-october-2026-volume-highlights)
- 0DTE was a record 66.2 % of SPX volume in July 2026 — [Cboe, July 2026](https://www.cboe.com/insights/posts/market-metrics-that-matter-derivatives-july-2026-volume-highlights) *(search summary)*
- Nikkei 225 mini options "are not as firmly established" as the large contract and "have a limited market" — [JPX comment summary](https://www.jpx.co.jp/english/rules-participants/public-comment/detail/d8/vk0khi000000x8cw-att/vk0khi000002xb5u.pdf) *(search summary)*
- For comparison: AEX dailies about 19,000 lots a day; CAC 40 dailies about 3.5 — earlier project note `cac_daily_liquidity.md`, from [Euronext daily derivatives statistics](https://live.euronext.com/en/resources/statistics/nextday-derivatives)

**What IBKR lists** (IBKR contract search, 2026-12-15; public equivalent: [IBKR products and exchanges](https://www.interactivebrokers.co.uk/en/trading/products-exchanges.php))

- FTSE 100 (symbol Z, exchange ICEEU): classes 8LX (dailies for 15, 16, 17 December), ESX (monthlies), FLX (weeklies).
- EURO STOXX 50 (ESTX50, EUREX): OESX (weeklies and monthlies) and OEXP (dailies and month-ends).
- DAX (EUREX): ODAX (weeklies and monthlies), ODAP (dailies and month-ends), ODXS (Micro-DAX monthlies).
- FTSE MIB (IDEM): MIB (monthlies) and 4MIB (a weekly). No daily class appeared.
- IBEX 35 (MEFFRV): index, futures and structured products only; **no option section**.
- Nikkei 225 and Nikkei 225 Mini (OSE.JPN): options listed. KOSPI 200 and Mini KOSPI 200 (KSE): options listed. Mini-SPX (XSP, CBOE): options listed.

**Can a UK retail client trade them?**

- "As a broker, we are required to block trading in a PRIIP if a KID is not available." If a KID exists in English, "all EEA and UK clients can trade the PRIIP product" — [IBKR PRIIPs FAQ](https://www.interactivebrokers.co.uk/support/faq/content/priips-regulation-1136192471)
- "In the case of listed securities options, the issuers of the options have developed the Key Information Documents." Retail clients are not stopped from taking delivery of a US ETF through exercise, but the delivered position is closing-only — [IBKR FAQ](https://www.interactivebrokers.co.uk/support/faq/content/trade-option-having-underlying-restricted-40360001)
- "Eurex Deutschland qualifies as manufacturer of packaged retail and insurance-based investment products" and "provides key information documents (KIDs)" for products traded on Eurex — [Eurex factsheet disclaimer](https://www.eurex.com/resource/blob/5107144/b775cbdb1c5db5abefe6d701b5bf981f/data/factsheet-daily-options.pdf)
- "When only Options permissions are available for a country the permissions will include both Stock and Index Options." — [IBKR FAQ](https://www.interactivebrokers.co.uk/support/faq/content/trading-permissions-need-trade-options-77835351)
- The UK's replacement disclosure regime began on 6 April 2026 with a transition to June 2027 — [K&L Gates](https://www.klgates.com/thought-leadership/UK-Retail-Product-Disclosure-Regime-for-Consumer-Composite-Investments-From-UCITS-KIIDs-and-PRIIPs-KIDs-to-CCI-Product-Summaries-9-4-2026) (from the earlier report)

### Inferences

- **My arithmetic on daily averages** (Eurex totals above divided by about 234 trading days, my count): OESX about 986,000 contracts a day; ODAX about 50,300; OEXP about 41,500 in about 1,270 trades (33 contracts a trade); OSMI about 12,100; ODAP about 3,300 in about 500 trades (7 contracts a trade).
- The settlement screen sorts every product into three groups. (i) **Averaging windows traded through**: OESX on Fridays, OMXS30, Hang Seng weeklies, plus CAC 40 and AEX. All were already known. (ii) **A single auction with the option still trading during the call**: only the FTSE 100 monthly is confirmed. (iii) **Settlement after trading has stopped or on one closing print**: everything else (ODAX, ODAP, OEXP, OSMI, FTSE MIB, Nikkei, SPX, XSP, VIX).
- Eurex's two end-of-day dailies stop trading at 17:30 CET, the moment the closing auctions begin, so nothing about the payoff is known while they trade. Buying them is plain same-day option buying (candidate C8), with a 12 % at-the-money spread in OEXP on top.
- The US has by far the deepest short-dated market and no averaging at all. The only settlement feature there with a documented bias is the third-Friday opening settlement (section 4).

**Candidate C1: other averaging windows (OESX Fridays, OMXS30, Hang Seng weeklies)**
- Mechanism: same as CAC 40 and AEX. Part of the settlement average is already fixed while the option trades.
- Best evidence after costs: none found for any of them. The project's own AEX result (fully quoted, efficiently priced) is the nearest guide for OESX, which has nine liquidity providers, a 1 ms speed bump (section 2) and only 34 % of volume on screen.
- Capacity and monthly GBP: capacity is not the limit. About four windows a month per product. If a 5 % net edge per trade existed, four trades of EUR 50 to 100 premium would earn EUR 10 to 20 a month before EUR 1.50 a contract. My estimate: about GBP 0 to 10 a month on GBP 500, GBP 0 to 40 on GBP 3,000.
- Costs: EUR 1.50 a contract (Eurex), SEK 10 plus exchange fees (Stockholm), HKD 30 (Hong Kong); data in section 6.
- What kills it: professional pricing of the known part of the average; the one-tick spread; the speed bump.
- Test: each needs its own model and its own quote history. Four windows a month means years of live data, so only bought history can answer it.
- Verdict: **implausible**.

**Candidate C2: FTSE 100 monthly options during the 10:10 to 10:15 expiry auction**
- Mechanism: the shares stop trading continuously and enter an auction call; indicative index values are published until the uncross; the expiring option keeps trading until just after 10:15. A buyer could compare option asks with the indicative settlement value.
- Best evidence after costs: none found. No study, no practitioner account.
- Capacity and monthly GBP: about 20,000 lots a day across all expiries; unknown how much trades in the expiring series in those five minutes. One event a month. Real-time ICE data costs USD 132 a month at IBKR (section 6). Expected monthly result: negative on both GBP 500 and GBP 3,000 unless the single monthly trade earns more than the data fee.
- Costs: GBP 1.70 a contract; GBP 10 a point, so one tick (0.5) is GBP 5.
- What kills it: the indicative price can move until a random uncross time and can be extended by up to 12 minutes; large expiry orders are entered late; twelve observations a year; the data fee.
- Test: ICE and LSE tick history for the third Fridays; at least five years (60 events) to see anything.
- Verdict: **implausible**.

**Candidate C3: closing-auction dailies and weeklies (OEXP, ODAP, FTSE 8LX and FLX, FTSE MIB dailies)**
- Mechanism: none from settlement. They are 0DTE options on European indices.
- Best evidence after costs: none specific to Europe was found. US evidence says buyers lose (section 3).
- Capacity and monthly GBP: OEXP about 41,500 contracts a day, ODAP about 3,300; 8LX and FLX unpublished. Expected result negative: about half the 11.9 % at-the-money spread (OEXP) plus EUR 1.50 on each purchase.
- Costs: EUR 1.50 (Eurex), GBP 1.70 (ICE, on a GBP 1-a-point contract), EUR 3.00 (IDEM).
- What kills it: the spread.
- Verdict: **implausible**.

**Candidate C4: opening-print settlements (ODAX, FTSE MIB, OSMI, Nikkei SQ, SPX a.m., VIX)**
- Mechanism: none while trading, because the expiring option has stopped trading. The only handle is a drift into the print, documented for the US (candidate C12).
- Verdict: **implausible** as a settlement-window strategy.

### Gaps
- Whether the expiring ICE 8LX and FLX series still trade after 16:30 London, during the LSE closing auction call. If they do, a short window like C2 exists every day. The product page gives trading hours to 16:50 but no last trading time for the expiring series.
- Whether expiring FTSE MIB options trade between the share opening (about 09:00 CET) and the 09:05 expiry. Not confirmed; the specification pages were seen only as search summaries.
- Volumes for ICE 8LX and FLX, FTSE MIB weeklies and dailies, OMXS30 dailies and Nikkei mini options. No figures found.
- The exact SMI final settlement rule (it sits in the Eurex Clearing Conditions, not read). Only the fact that trading stops the day before was confirmed.
- KID availability for Osaka, Korea and Hong Kong options for UK retail clients. Not confirmed; check the order ticket.
- NDX and Russell 2000 settlement and volumes were not researched.
- UK and US single-stock options were not screened individually; they are American-style and physically settled, with no averaging.

---

## 2. Where do market-maker quotes go stale in a way a trader with tens of milliseconds of latency can use, and what do exchanges do about it?

### Takeaway
No evidence was found of a liquid options market where stale quotes survive long enough for a trader at tens of milliseconds. Exchanges measure the race in single milliseconds and have built speed bumps of 1 to 3 ms to protect market makers. Stale quotes that last seconds exist only where almost nothing trades, and trades against them can be cancelled or repriced. The only documented case of small traders profiting from "sniping" listed derivatives (Korean equity-linked warrants) needed dedicated fast lines and was regulated away.

### Cited Findings

**Speed bumps and protection**
- Eurex Passive Liquidity Protection (PLP) defers "all aggressive orders", defined as orders "executable upon arrival at the matching engine". German equity options 1 ms and French equity options 3 ms, both from 3 June 2019; other deferral times are published per instrument — [Eurex](https://www.eurex.com/ex-en/support/initiatives/archive/passive-liquidity-protection)
- DAX index options got 1.5 ms, later cut to 1.0 ms; EURO STOXX 50 options were added on 10 October 2022; Eurex reports that "latency arbitrage in DAX options dropped following the introduction of PLP" and that spread and offered size improved (no figures given) — [Optiver](https://www.optiver.com/insights/markets/the-verdict-is-in-for-eurexs-passive-liquidity-protection/)
- The OESX deferral is 1 ms — [Eurex](https://www.eurex.com/ec-en/find/news/Enhancing-the-level-playing-field-Eurex-adds-EURO-STOXX-50-Options-to-PLP-3231106) *(search summary)*
- Why market makers lose the race: they "can only send one cancel or amend message at a time", while takers can "target the liquidity provider's quotes via more than one path, with limited risk should they fail" — [Optiver](https://www.optiver.com/insights/markets/the-verdict-is-in-for-eurexs-passive-liquidity-protection/)
- A study of French equity options (Le Moign, Institut Louis Bachelier) found the asymmetric speed bump reduced adverse selection against liquidity providers and narrowed spreads — [Institut Louis Bachelier](https://www.institutlouisbachelier.org/wp-content/uploads/2024/03/speedbump-ilb.pdf) *(search summary; the link returned 404 when fetched on 2026-12-15)*
- Euronext will delay every aggressive order by 3 ms: Paris index options from 2 June 2027, Amsterdam index options from 6 September 2027 — [Euronext Trading Procedures](https://www.euronext.com/sites/default/files/2026-12/5-01%20-%20TRADING%20PROCEDURES_PLP%20_%20122026.pdf) (from the earlier project note)
- OEXP liquidity providers must cover 85 % of a delta range (0.05 to 0.75 for calls) and can earn up to 100 % order-book fee rebates — [Eurex](https://www.eurex.com/ex-en/find/news-center/news/oexp-improving-order-book-quality-and-launching-further-expiries-4927306)
- In OESX the share of client ("agency") aggressive orders that trade against market-maker quotes fell from 82.0 % in 2023 to 67.4 % in 2026 — [Eurex Quarterly Volatility Update](https://www.eurex.com/resource/blob/5823356/3d05c0fc5f2f00eda08d15177e916499/data/EUREX_Eurex%20Quarterly%20Volatility%20Update%20-%20December%202026.pdf)

**Rules that take a good fill away**
- Eurex cancels on application when the price is outside a published mistrade range, and the party that gained may choose a price correction instead — [Eurex trading conditions](https://www.eurex.com/resource/blob/311224/9f99369a56e0d49b6ecb0038cfbf6e79/data/2026_07_27_eurex_d_handelsbedingungen_en.pdf) (from the earlier project note)
- ICE Futures Europe (policy dated September 2025): trades inside the "No Cancellation Range" normally stand; outside it the price is adjusted to fair value plus or minus the range; beyond three times the range the trade is cancelled; a dispute must be notified "within 8 minutes"; the exchange keeps "absolute discretion" and may double the range in volatile markets — [ICE Trade Adjustment and Cancellation Policy](https://status.ice.com/publicdocs/futures/Trade_Adjustment_Policy.pdf)
- A 2014 ICE circular set the FTSE 100 option (ESX) range at "25% of premium up to 200% of futures NCR", minimum value 5.0, with the FTSE 100 futures range at 15.0. This is twelve years old and may have changed — [ICE circular 14/146](https://www.theice.com/publicdocs/circulars/14146.pdf)
- Cboe (rule from 1 July 2022): when one party to an obvious error is a customer, the price "will be adjusted ... rather than nullified", unless the adjusted price would violate the customer's limit price, in which case the trade is nullified — [Cboe](https://cdn.cboe.com/resources/release_notes/2022/Correction-New-Cboe-Options-Obvious-Error-Procedures-Effective-July-1-2022.pdf) *(search summary)*

**Who gets the stale quotes**
- High-frequency traders snipe stale option quotes on put-call parity — [Nimalendran, Rzayev and Sagade, JFE 2024](https://researchonline.lse.ac.uk/id/eprint/124228). Such races are "primarily a contest in speed" — [Aquilina, Budish and O'Neill, BIS](https://www.bis.org/publ/work955.pdf). Customer limit orders cost about half as much as crossing the spread, but fills where the customer is "picked off" see the price move against them within a minute — [Fu, Li, Musto and Pearson, SEC DERA 2025](https://www.sec.gov/files/dera-hope-reasonable-prc-2503.pdf). Traders who time executions with a short-term value model pay under 40 % of conventional spread measures — [Muravyev and Pearson, RFS 2020](https://ideas.repec.org/a/oup/rfinst/v33y2020i11p4973-5014..html). (All four from the earlier report.)
- Buying S&P 500 0DTE options that broke a no-arbitrage bound earned Sharpe ratios of 0.1 to 0.2 after the full spread, but only until 2022 — [Almeida, Freire and Hizmeri](https://fmai.memberclicks.net/assets/docs/Derivatives2025/Almeida.pdf) (from the earlier report)

**The one retail-adjacent precedent: Korean equity-linked warrants (ELWs)**
- In 2009 the 30 designated liquidity providers earned 179 billion won selling ELWs, retail investors lost 518 billion won, and the other winners were "scalpers" using automated programs — [Korea Times, 2011](https://www.koreatimes.co.kr/economy/20110620/regulation-tightening-squeezes-elw-sellers) *(search summary)*
- Scalpers "make profit by acting before LPs do"; the regulator found ELWs 24 % more expensive on average than comparable listed options — [Korea Times, 2012](https://www.koreatimes.co.kr/economy/20120211/regulating-elw-market) *(search summary)*
- A 2014 Korean study found that only high-amount, high-frequency traders with direct market access made money in ELWs — [Korean Journal of Futures and Options](https://smallake.kr/wp-content/uploads/2014/10/22-3-02-%c3%d6%bf%b5%b9%ce_401-432.pdf) *(search summary)*
- The regulator restricted dedicated scalper order lines in 2011 and later limited liquidity-provider quoting; turnover fell by more than 90 % — [Korean FSC](https://fsc.go.kr/eng/pr010101/21955?curPage=50); [Risk.net](https://www.risk.net/node/2162421) *(search summaries)*

**Single-issuer listed products in the UK**
- On the London Stock Exchange's covered-warrant market the market maker "who is also the issuer" must quote two-way prices within a maximum spread for the life of the instrument — [LSE](https://www.londonstockexchange.com/raise-finance/debt/our-products/covered-warrants) *(search summary)*

### Inferences

- A speed bump of 1 to 3 ms tells you the timescale on which exchanges think quotes are stale. A trader at 20 to 50 ms arrives after every colocated firm and after the market maker's own update. What is left is either correctly priced or a quote nobody else wanted.
- The project's own evidence fits: stale asks seen on CAC 40 dailies sit in a market trading about three contracts a day. Staleness that lasts seconds is a symptom of there being no one to trade with.
- The mid-size products are the open question: ODAP (about 500 trades a day), ICE 8LX and FLX, FTSE MIB weeklies, OMXS30 dailies. They may have slow quoting and some flow. I found no data at all on how often their quotes go stale.

**Candidate C5: stale quotes and parity violations in mid-size European short-dated index options**
- Mechanism: buy an ask that is below a no-arbitrage bound, or buy a call and a put at two strikes for less than the strike gap.
- Best evidence after costs: none for these markets. US evidence shows a small edge that faded by 2022 (Almeida et al.).
- Capacity and monthly GBP: limited by how often such quotes appear and how many contracts they show, not by capital, so GBP 3,000 adds little over GBP 500. I have no basis for a number. My guess is GBP 0 to 50 a month, and it could be zero.
- Costs: EUR 1.50 a leg on Eurex (EUR 3.00 a pair uses up 0.6 index points in ODAP at EUR 5 a point, 0.3 points in OEXP).
- What kills it: faster firms; Eurex's bright-line mistrade rule (the trade is cancelled or repriced if outside the range); one leg filling without the other; no cheap quote history to test on.
- Test: record live quotes for these classes for two to three months and count how long violations last. IBKR's feed is itself sampled, so apparent violations need a markout check.
- Verdict: **implausible**.

**Candidate C6: buying with resting limit orders instead of crossing the spread**
- Mechanism: a cost reduction of up to half the spread, not an edge.
- Evidence: Fu et al. (above): cheaper on average, but the fills you get are the ones that move against you.
- Monthly GBP: reduces losses of any buying programme by a few per cent of premium; cannot turn a negative programme positive by itself.
- Verdict: **implausible** as a source of income; worth using for execution.

**Candidate C7: single-issuer listed derivatives (covered warrants, certificates, turbos)**
- Mechanism: the issuer is the only quote; if its quote lags the underlying, a fast buyer gains.
- Evidence: only the Korean case, where the winners had dedicated fast lines and the regulator ended it.
- Capacity and monthly GBP: unknown; no UK volume data found. No estimate possible.
- What kills it: issuers' own latency advantage and mistrade rules; many such products have no English KID, so IBKR must block them for UK retail clients.
- Verdict: **implausible** on the evidence found.

### Gaps
- No data on quote staleness in ODAP, OEXP wings, ICE 8LX and FLX, FTSE MIB weeklies or OMXS30 dailies.
- Whether Eurex PLP applies to OEXP and ODAP: the public page says deferral times are published per instrument in reference data, not on the web.
- Current ICE No Cancellation Range for FTSE 100 options (the "Trading Schedule" document was not read).
- Evidence on retail traders exploiting issuer quotes in German or UK warrants and certificates: not searched (search allowance exhausted).
- Which listed structured products at IBKR have English KIDs.

---

## 3. What does the evidence say about systematically BUYING options?

### Takeaway
Buyers lose on average in every category studied: same-day index options, weeklies, lottery-like out-of-the-money options, options held through earnings, and tail-hedge programmes. The reason is the same each time: the seller is paid a risk premium and the buyer also pays the spread. The only positive number for buyers is a pre-earnings straddle return of about 3 % a trade before costs, which is smaller than the spread retail traders pay.

### Cited Findings

**Same-day (0DTE) and weekly index options**
- Retail investors lost USD 70 million in aggregate over about two years in S&P 500 0DTE options, about USD 50 million (71 %) of it transaction costs; long positions lost on average while short positions were profitable even after fees — [Beckmeyer, Branger and Gayda, SSRN 4404704](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=4404704); [WealthManagement.com](https://www.wealthmanagement.com/equities/retail-investors-are-in-love-with-same-day-options) *(search summary)*. Press headline: USD 358,000 a day — [Bloomberg](https://www.bloomberg.com/news/articles/2023-04-21/day-traders-lose-358-000-per-day-gambling-on-zero-day-options)
- The 0DTE variance risk premium "is tiny" and "realistic transaction costs would hardly make it tradable for retail investors"; most put, call, strangle and spread medians were negative before costs, September 2016 to May 2023 — Vilkov, as summarised by [CXO Advisory](https://www.cxoadvisory.com/equity-options/0dte-strategy-outcomes) and [Hull Tactical](https://hulltactical.com/2026/07/08/0dte-options-tiny-edge-huge-distribution/) *(search summary)*
- Average 0DTE put returns are "always negative", out-of-the-money calls "highly negative"; the same-day variance risk premium is up to four times the level at longer horizons — [Almeida, Freire and Hizmeri](https://fmai.memberclicks.net/assets/docs/Derivatives2025/Almeida.pdf) (from the earlier report)
- "0DTEs are expensive but do not appear to be mispriced" — [HKUST on Chong, 2026](https://bm.hkust.edu.hk/bizinsight/2026/04/are-0dte-options-mispriced) (from the earlier report)
- Index straddles lose about 3 % a week — [Coval and Shumway, 2001](https://doi.org/10.1111/0022-1082.00352) (from the earlier report)
- Retail traders prefer cheap weekly options with an average quoted spread of 12.3 % and lose money on them; the authors put retail losses since the start of the pandemic above USD 2 billion — [Bryzgalova, Pavlova and Sikorskaya, Journal of Finance 2023](https://www.london.edu/faculty-and-research/academic-research/r/retail-trading-in-options-and-the-rise-of-the-big-three-wholesalers) *(search summary)*. A secondary guide quotes USD 2.1 billion lost before costs plus USD 6.4 billion of trading costs, November 2019 to June 2021 — [Trader's Second Brain](https://traderssecondbrain.com/guides/options-trading-statistics) *(search summary; secondary source, not checked against the paper)*
- A dissenting result: retail option trades "incur relatively small losses despite wide bid-ask spreads" — [Bogousslavsky and Muravyev, seminar abstract](https://hkubs.hku.hk/event/an-anatomy-of-retail-option-trading) *(search summary)*
- In India the smallest retail option traders average -21 % — [Agarwal et al., 2025](https://www.aeaweb.org/conference/2026/program/paper/StD8aadb) (from the earlier report)

**Earnings**
- Retail investors lose 5 % to 9 % on average on options around earnings announcements, and 10 % to 14 % when expected volatility is high. The bid-ask spread costs roughly 9 % or 10 % of the investment. They buy in the week before and take about two weeks to close. Sample: 1 January 2010 to 28 February 2021, 32,791 announcements — de Silva, Smith and So, via [MIT Sloan](https://mitsloan.mit.edu/ideas-made-to-matter/retail-investors-lose-big-options-markets-research-shows); [Stanford GSB](https://www.gsb.stanford.edu/faculty-research/working-papers/losing-optional-retail-option-trading-expected-announcement)
- At-the-money straddles held from three days before the announcement through the announcement date returned about 3.34 %; the effect is strongest for small, volatile firms — [Gao, Xing and Zhang, JFQA 2018](https://www.cambridge.org/core/journals/journal-of-financial-and-quantitative-analysis/article/anticipating-uncertainty-straddles-around-earnings-announcements/7B34877AD5E06304BA3C55FBA3219FDD) *(search summary)*. Transaction costs can erase much of the gain — [Alpha Architect](https://alphaarchitect.com/2013/02/straddle-earnings-announcements-and-win/) *(search summary; page returned 403 when fetched)*

**Lottery-like out-of-the-money options**
- Option portfolios sorted on expected skewness differ in average return by 10 % to 50 % a week, the most lottery-like doing worst; the effect is strongest out of the money and near expiry; sample about 1996 to 2009 — [Boyer and Vorkink, Journal of Finance 2014](https://ideas.repec.org/a/bla/jfinan/v69y2014i4p1485-1527.html) *(search summary)*. The reported returns ignore transaction fees — [CXO Advisory](https://www.cxoadvisory.com/equity-options/sell-lottery-tickets-for-their-fun-and-your-profit) *(search summary)*

**Tail hedging and long volatility**
- Protective puts usually reduce drawdowns less than simply holding less equity, and lower the Sharpe ratio — Israelov, Journal of Alternative Investments 2019, via [Alpha Architect](https://alphaarchitect.com/2019/07/15/pathetic-protection/) *(search summary)*
- AQR (December 2022), using the Eurekahedge Tail Risk Index from 2008: options-based protection had negative long-term average returns; it did best in the short February to March 2020 crash, while trend-following did better in the long 2022 drawdown — via [WealthManagement.com](https://www.wealthmanagement.com/equities/hedging-tail-risks-the-tortoise-versus-the-hare) *(search summary)*
- A long-term hedging cost of "around 2% per year" — Verdad, via [CAIA](https://caia.org/node/6137) *(search summary; the link returned 404 when fetched)*
- In one year when more than 90 % of asset classes fell, the Eurekahedge Tail Risk Index still lost 6 % and the Long Volatility Index gained about 1 % — [Man Group](https://www.man.com/maninstitute/hedge-survival-making-it-to-the-next-crisis) *(search summary; the year is not named in the excerpt)*

**How much data an honest test needs**
- Trades needed to rule out "no edge" at 95 % one-sided confidence: about 70 at a per-trade Sharpe ratio of 0.2, about 270 at 0.1, about 1,090 at 0.05 — the project's earlier arithmetic from [Bailey and López de Prado](https://www.risk.net/journal-risk/2223785/sharpe-ratio-efficient-frontier)

### Inferences

**Income arithmetic (mine).** GBP 1,000 a month is 200 % a month on GBP 500 and 33 % a month on GBP 3,000.
- A long option held to expiry has a return spread of roughly 100 % of the premium. If the average net return is m per trade, the growth-optimal (full-Kelly) stake is about m of capital, and expected monthly profit is about N × m² × capital for N independent trades.
- With m = 5 % and 21 trades a month: stake GBP 25 on GBP 500, expected GBP 26 a month before commissions. Twenty-one commissions of EUR 1.50 cost about GBP 27. Net: zero. On GBP 3,000: stake GBP 150, expected about GBP 158 a month before about GBP 27 of commissions.
- To expect GBP 1,000 a month from 21 trades needs m of about 31 % on GBP 500 (staking 31 % of the account each time) or about 13 % on GBP 3,000. No source above reports a net edge for buyers of even 5 %.
- Minimum sensible size: for the commission to stay under 2 % of the premium, a contract must cost at least about EUR 75 (Europe), USD 50 (US) or GBP 85 (ICE). On GBP 500 that is 10 % to 17 % of the account in one trade.

**Candidate C8: systematic 0DTE or weekly index option buying (US or Europe)**
- Mechanism: none. The buyer pays the variance risk premium and the spread.
- Best evidence after costs: losses (Beckmeyer et al., Vilkov, Almeida et al., Coval and Shumway).
- Capacity and monthly GBP: capacity unlimited. Expected result negative. My estimate for one GBP 50 purchase a day at a net cost of 3 % to 10 % of premium: about GBP 30 to 105 lost a month, on either account size.
- Costs: XSP USD 1.00 minimum per order plus spread; OEXP EUR 1.50 plus about half of an 11.9 % spread.
- What kills it: it is negative before it starts.
- Test: free. US option history is cheap; the answer is already published.
- Verdict: **implausible**.

**Candidate C9: earnings straddles**
- Mechanism: implied volatility tends to rise into the announcement; buy a few days before and sell before or just after.
- Best evidence after costs: +3.34 % a trade before costs (Gao, Xing and Zhang) against a 9 % to 10 % spread cost and realised retail losses of 5 % to 9 % (de Silva, Smith and So).
- Capacity and monthly GBP: capacity large. Expected result negative for anyone crossing the spread. Roughly GBP 5 to 15 lost a month on GBP 500 with two or three GBP 60 straddles; proportionally more on GBP 3,000.
- Costs: two legs, USD 1.00 minimum each, twice (open and close): USD 4 on a straddle of perhaps USD 100 to 300.
- What kills it: single-stock option spreads. The gross edge is concentrated in small, volatile names where spreads are widest.
- Test: US history from a cheap vendor, using quotes not mid-prices; several hundred announcements.
- Verdict: **implausible**.

**Candidate C10: lottery-like out-of-the-money options**
- Evidence: the worst average returns of any option type (Boyer and Vorkink), before fees.
- Monthly GBP: negative, with rare large wins.
- Verdict: **implausible**.

**Candidate C11: tail-hedge or long-volatility programme run for income**
- Evidence: negative long-run returns, about 2 % a year of the hedged portfolio; pays only in fast crashes.
- Monthly GBP: negative in most months. It is insurance for a portfolio that this account does not have.
- Verdict: **implausible**.

### Gaps
- No academic study of buyer returns in European same-day options (OEXP, ODAP, AEX dailies, FTSE dailies) was found.
- Bogousslavsky and Muravyev's magnitudes, and the exact figures in Bryzgalova et al., were not checked in the papers themselves.
- Goyal and Saretto, and the literature on conditional signals for option buying, were not searched (allowance exhausted). Published option-return anomalies are mostly long-short and delta-hedged, which a buy-only cash account cannot run.
- Whether IBKR charges anything on cash settlement of an expiring index option was not confirmed.

---

## 4. Known expiry effects: is there a buy-only way to use them?

### Takeaway
One expiry effect favours a buyer and sits in the world's most liquid options: on the third Friday of each month the S&P 500 drifts up about 18 basis points from Thursday's close into the opening settlement and falls back by noon. It was documented for 2003 to 2021 and survived costs in futures. It happens 12 times a year, and nothing found shows it has persisted since publication. Pinning cannot be traded by buying single options, and end-of-day momentum is unproven for options.

### Cited Findings

**Third-Friday opening settlement (US)**
- On third Fridays from 2003 to 2021 the SOQ exceeded the previous close by an average of 18 basis points (t-statistic 3.5); there was no such effect before 2003 — [Baltussen, Terstegge and Whelan, "The Derivative Payoff Bias", September 2024 version](https://www.aeaweb.org/conference/2025/program/paper/N7rsBN2N)
- Futures show a "tent-shaped" pattern from Thursday's close, which "peaks exactly when the SOQ is calculated" and "fully reverts afterward by about noon"; it also appears in the Dow Jones and Nasdaq 100 — same source
- A strategy long from Thursday's close to the open and short from the open to Friday's close turned USD 1 in 2003 into about USD 2.2 in 2021, with positive returns in almost all years; costs cut the mean return per event from 27 to 24 basis points and the t-statistic from 3.9 to 3.5 — same source
- SPX calls paid about USD 214 million a month too much and puts about USD 80 million too little, relative to a counterfactual settlement: about USD 3.5 billion a year — same source
- The effect "is confined to the a.m. settlement window" — same source
- Cboe added a.m.-settled weekly SPX options (SPXO) in November 2026, initially for two Wednesdays — [Cboe](https://www.cboe.com/insights/posts/cboe-introduces-am-settled-weekly-options-on-the-s-p-500-index/)

**Pinning**
- Closing prices of stocks with listed options cluster at strike prices on expiration dates; returns are altered by at least 16.5 basis points on average; hedge rebalancing by option market makers and manipulation by proprietary traders both contribute — [Ni, Pearson and Poteshman, JFE 2005](https://econpapers.repec.org/RePEc:eee:jfinec:v:78:y:2005:i:1:p:49-87); magnitude via [OptionMetrics](https://optionmetrics.com/?p=1084) *(search summaries)*
- S&P 500 futures are pulled toward the at-the-money strike on days when serial options on the futures expire, shifting at least USD 115 million of notional per expiration day — [Golez and Jackwerth, JFE 2012](https://ideas.repec.org/a/eee/jfinec/v106y2012i3p566-585.html) *(search summary)*

**End-of-day momentum**
- The return over the last 30 minutes is predicted by the return over the rest of the day, in more than 60 futures from 1974 to 2020; simple strategies give annual Sharpe ratios of 0.87 to 1.73 by asset class — [Baltussen, Da, Lammers and Martens, JFE 2021](https://www3.nd.edu/~zda/intramom.pdf)
- The authors: "we do not consider transaction costs"; the strategy "might not be exploitable to many investors after accounting for transaction costs", though in S&P 500 futures it "yields a positive net Sharpe ratio" at a cost of one tick — same source
- The effect is much stronger on days when option market makers are net short gamma; on days when they are net long there is no significant momentum — same source *(search summary of the paper's finding)*
- Later work links heavy 0DTE trading to "stronger intraday order-flow reversals, muted momentum returns, and lower intraday volatility" — [Quantpedia summary](https://quantpedia.com/do-sp500-0dtes-options-increase-market-volatility/) *(search summary)*. Cboe's own view is that customer 0DTE flow is balanced and net market-maker gamma hedging is "de minimis" — [Cboe](https://www.cboe.com/insights/posts/0-dt-es-decoded-positioning-trends-and-market-impact) *(search summary)*

### Inferences

- A t-statistic of 3.5 over about 228 third Fridays (19 years) is a per-event Sharpe ratio of about 0.23 for the drift in the index itself (3.5 divided by the square root of 228). An option position pays spread and overnight option premium on top, so its per-event Sharpe ratio is lower, perhaps 0.1 to 0.15.
- Twelve events a year cannot be verified live: at a per-trade Sharpe of 0.2 the test needs about 70 events, which is six years. It has to be tested on history first.
- The paper measures the wealth transfer against a counterfactual settlement price, not against the prices buyers paid on Thursday. The futures result shows the drift was not already in Thursday's futures price during the sample. Whether Thursday's option prices now include it is unknown.

**Candidate C12: third-Friday a.m.-settlement drift**
- Mechanism: structural. Hedging flows ("charm") push the index up overnight into the opening settlement, and it reverts by noon. Two buy-only forms: (a) buy a call or call spread at Thursday's close and hold into, or sell at, Friday's open; (b) buy a same-day put at Friday's open and sell around noon. XSP is p.m.-settled but its options still move with the index overnight and trade in the overnight session.
- Best evidence after costs: futures only, in-sample 2003 to 2021: 24 basis points per event after costs. No option-based test and no post-2021 test found.
- Capacity and monthly GBP: capacity unlimited (XSP 303,000 contracts a day). My rough estimate: an 18 basis point drift on a half-delta at-the-money one-day option is worth roughly 15 % to 25 % of its premium before costs, perhaps 10 % after spread, fees and the overnight premium, if the effect still exists. One or two trades a month. Sensible stake about 10 % of capital. That gives roughly **GBP 0 to 10 a month on GBP 500** (a single XSP at-the-money option may already be too large for the account, so a spread or an out-of-the-money strike is needed) and **GBP 0 to 60 a month on GBP 3,000**. The lower bound is the realistic one if the effect has faded.
- Costs: USD 1.00 per order minimum, twice if sold; OPRA data USD 1.50 a month.
- What kills it: publication (the version read is dated September 2024); one bad overnight gap; the new SPXO weeklies changing hedging flows; 12 events a year.
- Test: historical SPX and XSP option quotes at Thursday's close, Friday's open and noon for every third Friday since 2022 (about 59 events to date), compared with 2003 to 2021. Cheap US data is available from self-serve vendors such as [Databento](https://databento.com/docs/datasets) and [Cboe DataShop](https://datashop.cboe.com/options-intervals). Two to three weeks of work.
- Verdict: **implausible** for GBP 1,000 a month; **marginal** as the one structural effect worth a cheap historical test.

**Candidate C13: pinning**
- Mechanism: prices are drawn to strikes at expiry when hedgers are long gamma.
- Buy-only form: none with single long options, which gain from movement, not from staying put. A long butterfly profits from a pin, but it is IBKR Level 3 (section 5).
- Evidence after costs: none found for any trading strategy.
- Monthly GBP: no basis for an estimate; a butterfly in single-stock options pays four commissions and four spreads.
- Verdict: **implausible**.

**Candidate C14: last-half-hour momentum expressed with same-day options**
- Mechanism: buy a 0DTE call (put) 30 minutes before the close if the day is up (down).
- Best evidence after costs: none for options. In futures the effect was positive after a one-tick cost up to 2020; an annual Sharpe of about 1 on 250 trades a year is a per-trade Sharpe of about 0.06 (my arithmetic). Later evidence points to weaker momentum as 0DTE volume grew.
- Capacity and monthly GBP: capacity unlimited. At a one-way cost of 2.5 % to 4 % of premium on XSP, my estimate is around zero, more likely slightly negative: GBP -20 to +10 a month on either account size.
- What kills it: option cost per trade is larger than the per-trade edge seen in futures; the effect depends on dealer gamma, which is not observable for free.
- Test: one-minute SPX history plus XSP option quotes for at least 1,000 trading days (per-trade Sharpe 0.06 needs about 750 trades).
- Verdict: **implausible**.

### Gaps
- No study was found of price behaviour around the FTSE 100 expiry auction, the DAX 13:00 auction, the FTSE MIB opening settlement or the Nikkei SQ (not searched in depth; allowance exhausted).
- No post-2021 evidence on the third-Friday effect, and nothing yet on SPXO.
- Whether Thursday-close option prices already price the drift.
- The intraday-momentum evidence after 2020 was seen only through a secondary summary.

---

## 5. What would limited-risk spreads (IBKR "Level 3") or cash-secured puts add, and how much capital do they need?

### Takeaway
At IBKR, long (debit) call and put spreads are already Level 2. Level 3 adds the selling side with limited risk: credit spreads, butterflies and cash-secured puts. That puts the account on the side of the trade that the research says is paid, but the cash that must be set aside limits income to tens of pounds a month at best, with occasional large losses. A cash-secured put on any major index is far out of reach.

### Cited Findings
- Level 1: covered calls. Level 2: "Covered Options Positions as defined by FINRA Rule 2360", including long call, long put, long straddle and strangle, **long call spread, long put spread**, long iron condor and long box spread. Level 3: "Option strategies that have limited maximum potential loss", including **short put, short call spread, short put spread**, short iron condor, long and short butterfly, debit calendar spread. Level 4: everything, including naked calls and short straddles — [IBKR FAQ: levels](https://www.interactivebrokers.co.uk/support/faq/content/levels-option-trading-permissions-1421263358)
- "A Cash or IRA account may only request levels 1-3, and full payment is required for all call and put purchases." — [IBKR FAQ: account type](https://www.interactivebrokers.co.uk/support/faq/content/account-type-needed-trade-options-41550660)
- "In Cash or IRA accounts, Calendar Call Spreads are not permitted, while spreads with identical expiration dates are authorized for European-style options only." — same source. The levels page words it as: "Calendar Call Spreads utilizing European-style options are not permitted in Cash or IRA accounts. Only spreads with identical expiration dates are authorized for European-style options." — [IBKR FAQ: levels](https://www.interactivebrokers.co.uk/support/faq/content/levels-option-trading-permissions-1421263358)
- "IBKR reserves the right to restrict clients from exercising long options if the effect of the exercise would place the account in a non-compliant state." — [IBKR FAQ: account type](https://www.interactivebrokers.co.uk/support/faq/content/account-type-needed-trade-options-41550660)
- Clients must be at least 21 for Levels 2 to 4; IBKR does not disclose its other eligibility criteria; requests take 24 to 48 hours — [IBKR FAQ: account type](https://www.interactivebrokers.co.uk/support/faq/content/account-type-needed-trade-options-41550660); [IBKR FAQ: permissions](https://www.interactivebrokers.co.uk/support/faq/content/trading-permissions-need-trade-options-77835351)
- "Order minimums will be applied to the individual legs of a COMBO order." — [IBKR options commissions](https://www.interactivebrokers.co.uk/en/pricing/commissions-options-europe.php)
- Contract sizes: OEXP EUR 10 a point with five-point strike intervals; ODAP EUR 5 a point — [Eurex factsheet](https://www.eurex.com/resource/blob/5107144/b775cbdb1c5db5abefe6d701b5bf981f/data/factsheet-daily-options.pdf). ICE 8LX GBP 1 a point — [ICE](https://www.ice.com/products/83049149). FTSE MIB dailies EUR 2.5 a point with 100-point strike intervals — [Borsa Italiana](https://www.borsaitaliana.it/derivati/specifichecontrattuali/mibo-dailies.en.htm)
- Stamp duty of 0.5 % on exercise of UK stock options is passed through to the client — [IBKR options commissions](https://www.interactivebrokers.co.uk/en/pricing/commissions-options-europe.php)
- On the selling side of 0DTE: short positions were profitable for retail traders even after fees — [WealthManagement.com on Beckmeyer et al.](https://www.wealthmanagement.com/equities/retail-investors-are-in-love-with-same-day-options) *(search summary)*. But the premium is "tiny" and most spread structures had negative medians before costs — Vilkov via [CXO Advisory](https://www.cxoadvisory.com/equity-options/0dte-strategy-outcomes) *(search summary)*

### Inferences
- The task brief calls limited-risk spreads "Level 3". By IBKR's own table, debit spreads are Level 2 and only credit spreads, butterflies and short puts need Level 3.
- The two IBKR sentences on spreads in cash accounts are ambiguous. The likeliest reading is that the limit concerns European-style options (same-expiry spreads only, no calendar call spreads). Index options (SPX, XSP, Eurex, Euronext, ICE) are European-style and cash-settled, so same-expiry verticals on them should be allowed. Whether verticals on American-style stock options are accepted in a cash account must be checked in the account itself.
- **Capital per position (my arithmetic).** A credit spread ties up its maximum loss: strike gap × multiplier − credit.
  - XSP, 1 point wide: USD 100 less the credit.
  - SPX, 5 points wide: USD 500.
  - OEXP, 5 points wide: EUR 50.
  - ODAP, 50 points wide: EUR 250.
  - ICE 8LX, 25 points wide: GBP 25.
  - FTSE MIB daily, 100 points wide: EUR 250.
- A cash-secured put ties up strike × multiplier. XSP is one tenth of the S&P 500 times USD 100, so one put needs tens of thousands of dollars. On GBP 500 only stocks priced under about USD 5 qualify; on GBP 3,000 under about USD 35. Those are American-style, physically settled, single-company risks.

**Candidate C15: limited-risk credit spreads on European-style index options**
- Mechanism: collect the variance risk premium that buyers overpay, with the loss capped.
- Best evidence after costs: indirect. Sellers gain what buyers lose before costs, but the 0DTE premium is tiny and spread structures often had negative medians. No after-cost study of small credit spreads was found.
- Capacity and monthly GBP: capacity unlimited. On GBP 500, three to five one-point XSP spreads at a time. Each collects perhaps USD 20 to 40 and pays USD 2.00 in commissions (two legs at the USD 1.00 minimum). If the true edge is 5 % to 10 % of the credit, the fees take all of it. My estimate: **about GBP 0 a month on GBP 500**; **GBP 0 to 50 a month on GBP 3,000** (20 to 30 spreads, where the per-contract rate of USD 0.65 applies), with occasional months losing a third or more of the capital at risk.
- What kills it: fees at one-lot size; a few full-width losses; the temptation to oversize.
- Test: US history, several hundred expiries, with real quotes.
- Verdict: **implausible** at this capital.

**Candidate C16: cash-secured puts**
- Mechanism: paid to insure a stock; same premium as above, unlimited down to zero on the stock.
- Evidence after costs: none found for cheap single stocks. Index put-writing evidence could not be retrieved (see Gaps).
- Monthly GBP: a put on a USD 5 stock might bring USD 10 to 40 a month per USD 500 of cash. That is payment for the risk of a volatile small company, not an edge. Expected excess return: unknown, plausibly zero.
- Verdict: **implausible**.

### Gaps
- Long-run performance of index put-writing (Cboe PutWrite index) was not retrieved: search allowance exhausted.
- Whether IBKR's cash account accepts same-expiry verticals on American-style options.
- A reported USD 2,000 minimum equity for uncovered option positions at IBKR appeared in a search summary but could not be traced to a page; whether it applies to cash-secured puts or spreads is unconfirmed.
- When sale proceeds become available again in a cash account (settlement timing), and the cost of converting GBP to USD or EUR, were not checked.

---

## 6. Costs at IBKR for a small account

### Takeaway
Commissions are EUR 1.50 to 3.00 a contract in Europe, GBP 1.70 on ICE, and USD 0.65 a contract (USD 1.00 minimum per order) plus exchange fees in the US. Data is nearly free for US, Eurex and Euronext options but costs USD 132 a month for ICE's FTSE options. At GBP 500 the binding cost is the fixed fee per contract against a small premium: a trade must be 10 % or more of the account before the commission falls below 2 %.

### Cited Findings

**Commissions per contract** — all from [IBKR options commissions (UK site)](https://www.interactivebrokers.co.uk/en/pricing/commissions-options-europe.php)

| Market | Index options: fixed | Index options: tiered (first tier) | Stock options |
|---|---|---|---|
| United States | n/a | USD 0.65 if premium ≥ USD 0.10; USD 0.50 if USD 0.05 to 0.10; USD 0.25 below USD 0.05; **minimum USD 1.00 per order**; plus exchange, regulatory and clearing fees | same schedule |
| Germany (Eurex) | EUR 1.50; DAX EUR 1.70; Micro-DAX EUR 0.40 | EUR 0.90 + exchange fee (example: DAX 0.90 + 0.60 = EUR 1.50); Micro-DAX EUR 0.25 | EUR 1.10 fixed |
| France (Euronext Paris) | EUR 1.50 | EUR 0.90 + 0.20 exchange + 0.13 clearing = EUR 1.23 (CAC 40 example) | EUR 0.20 fixed |
| Netherlands (Euronext Amsterdam) | EUR 1.50; Mini-AEX EUR 0.30 | EUR 0.90 + fees | EUR 1.50 fixed |
| United Kingdom (ICE) | GBP 1.70 | GBP 0.60 + exchange, clearing and pass-through fees | GBP 1.70 fixed |
| Italy (IDEM) | EUR 3.00 | EUR 0.90 + fees | EUR 2.00 fixed |
| Spain (MEFF) | EUR 0.80 | EUR 0.90 + fees | EUR 0.90 fixed, minimum EUR 4.50 per order |
| Sweden | n/a | SEK 10.00 + exchange fees | 0.35 % of trade value, minimum SEK 10 per order |
| Switzerland (Eurex) | CHF 2.80 | CHF 1.40 + 1.18 exchange = CHF 2.58 (SMI example) | CHF 1.70 fixed |
| Hong Kong | HKD 30.00 (Mini-HSI HKD 17.00) | n/a | 0.2 % of value + exchange fee, minimum HKD 18 |
| Japan | Nikkei 225 options: 0.12 % of trade value, minimum JPY 100 per order, plus exchange fees | | JPY 90.00 |

- European index options count as part of the futures pricing scheme; to get tiered rates the client must select tiered pricing for futures and futures options — same source
- US extras: SEC transaction fee and FINRA fees on sales only; Consolidated Audit Trail fee USD 0.0003 a contract; OCC clearing shown as 0.00; orders routed directly to one exchange cost USD 1.00 a contract — same source
- IBKR says its tiered schedules "are not intended to be a direct pass-through of exchange and third-party fees and rebates" — same source

**US exchange fees for index options** — [Cboe Options fee schedule, fee-code table](https://www.cboe.com/us/options/membership/fee_schedule/ctw)
- Customer SPX: USD 0.36 a contract if the premium is under USD 1.00, USD 0.45 if USD 1.00 or more.
- Customer XSP: USD 0.07 a contract for orders of 10 or more contracts; a **rebate** of USD 0.30 a contract (shown as "(0.30)") for orders under 10 contracts.
- Customer other index options: USD 0.18.
- On top of that, Cboe charges an Electronic Execution Surcharge of USD 0.14 a contract on SPXW and USD 0.21 on SPX — [Cboe rule filing SR-CBOE-2026-085](https://cdn.cboe.com/resources/regulation/rule_filings/approved/2026/SR-CBOE-2026-085.pdf). The same schedule has an Index License Surcharge; its amount, and whether it applies to public customers, could not be read reliably from the filing
- The Options Regulatory Fee is quoted as USD 0.02685 on one IBKR page and USD 0.02295 on another — [IBKR](https://www.interactivebrokers.com/en/pricing/commissions-options.php) *(search summary; conflicting)*

**Market data** (non-professional monthly price) — all from [IBKR market data pricing](https://www.interactivebrokers.co.uk/en/pricing/market-data-pricing.php)

| Feed | Price |
|---|---|
| OPRA top of book (all US option exchanges) | USD 1.50; waived if monthly commissions exceed USD 20 |
| Cboe Streaming Market Indexes (index values) | USD 3.50 |
| Eurex Core (L1) and Eurex Retail Europe (L1) | Fee waived |
| Eurex Core depth (L2) | EUR 13.00 |
| STOXX index data; Deutsche Boerse indices | EUR 3.00; EUR 1.25 |
| Euronext Group Retail Derivatives L1; L2 | Fee waived; EUR 1.00 |
| **ICE Futures Europe Financials (FTSE options), L1 and L2** | **USD 132.00** (same for professionals) |
| Nordic Derivatives L1 | EUR 4.00 |
| MEFF L1 | EUR 3.75 |
| Osaka Exchange L1 | JPY 200 |
| Hong Kong Derivatives L1 | Fee waived |

- An individual account needs at least USD 500 of equity to subscribe to market data — same source
- Snapshot quotes cost USD 0.03 each outside US equities, with a USD 1.00 monthly waiver; every account gets 100 lines of streaming data — same source

### Inferences
- **Cost of one contract as a share of premium (my arithmetic, illustrative premiums):**
  - XSP same-day at-the-money option at USD 80: USD 1.00 is 1.25 %; a USD 0.01 to 0.02 half-spread adds 1.3 % to 2.5 %. About 2.5 % to 4 % to get in.
  - OEXP same-day at-the-money option at EUR 150: EUR 1.50 is 1 %; half of the 11.9 % quoted spread adds about 6 %. About 7 % to get in.
  - ICE 8LX at GBP 20 (20 points at GBP 1): GBP 1.70 is 8.5 % before any spread.
  - FTSE MIB at EUR 100 (40 points at EUR 2.5): EUR 3.00 is 3 %.
- XSP is the cheapest liquid instrument for this account: small contract, penny-wide quotes, USD 1.00 minimum, and an exchange rebate on small customer orders. Whether IBKR passes that rebate on is not stated.
- Holding a cash-settled index option to expiry avoids the second commission and the second spread. Selling before expiry doubles both.
- FTSE 100 options are priced out for a small account by the data fee alone: USD 132 a month is about a fifth of a GBP 500 account every month.
- The USD 500 minimum equity for data subscriptions sits just below GBP 500. A drawdown could take the account under it.
- IBKR's page shows Eurex top-of-book data as fee-waived for non-professionals. The project earlier saw only delayed Eurex data without a subscription. The two fit if the free subscription simply has to be switched on; this should be checked in Client Portal.

### Gaps
- Which commission plan (fixed or tiered) the account is on, and whether European index options follow it.
- Exact current Cboe index licence and execution surcharges for SPX and SPXW, and the current Options Regulatory Fee.
- Whether IBKR passes through Cboe's small-order XSP rebate.
- Currency conversion costs and cash settlement timing in a cash account.
- IBKR fees for Nikkei 225 mini options and for Korean options (the page rows were not fully captured).
- New listed products seen in passing and not researched: Cboe "index binary" options on the Mini-SPX (IBKR lists a class for them, and Cboe's fee table has a USD 0.01 customer fee code) and IBKR event contracts on index levels. Rules, volumes and UK retail access are unknown.
