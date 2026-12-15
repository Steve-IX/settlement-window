# How liquid are the CAC 40 daily options? Volumes, market makers, RFQ at IBKR

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Researched 2026-12-15. Public web sources only. Scope: CAC 40 daily option classes (P1–P31, Euronext Paris derivatives, IBKR exchange code MONEP), with the AEX dailies (A1–A31, Amsterdam, IBKR code FTA) as the comparison. Facts only, no trading advice. Quotes are verbatim and were checked against the downloaded page or file. Anything marked **Inference** or **My computation** is my own arithmetic or reading, not a statement by the source. Topics already covered in `trade_cancellation_and_mm_rules.md` (collars, reference spreads, cancellation rules, PLP, the 2019 market-making terms) are not repeated here.

**Main findings**

1. **The CAC 40 dailies barely trade, and it is getting worse.** Euronext's own statistics show 6,818 lots in 2024 (26 Feb to Dec), 3,347 lots in 2025 and 816 lots in January to November 2026: about 3.5 lots and under one trade per trading day in 2026. The AEX dailies trade about 19,000 lots and 5,700 trades per day.
2. **In 2026 nothing traded on 65 % of trading days**, and 56 % of the daily expiries never traded at all in their two-day life (2024: 18 %, 2025: 30 %).
3. **There is no Wednesday/Thursday/Friday concentration.** By weekday of the trade date, the share of 2026 days with at least one trade is Mon 37 %, Tue 43 %, Wed 35 %, Thu 18 %, Fri 42 %. Thursday is the weakest day, not Monday or Tuesday.
4. **Only trades are public. No public history of quotes exists.** Whether a class was quoted on a given day cannot be read from any free source found.
5. **Euronext publishes a free per-series file for every trading day back to July 2019**, so the full trade history of every expired daily option can be downloaded (URL and format in section 1.5).
6. **Named market makers:** Susquehanna (launch page), Saxo Bank and Susquehanna (Euronext's Dutch launch page), Maven Securities (January 2025). The CAC 40 dailies are in the standard market-maker fee scheme. Their presence, size and strike obligations are not public. Nothing found says quoting is "on request", and nothing found says a market maker left.
7. **IBKR lists "Quote Request" as a native order type for both MONEP and FTA** in its own exchange database, and documents RFQ as a TWS feature "for non-U.S. options". The current API documentation has no RFQ order type. An old (2015) API guide documents order type `QUOTE`, but for a different service.
8. **No study of the CAC 40 dailies' liquidity was found**, academic or practitioner, and nothing public on how often quotes go stale.

---

## 1. How often are the CAC 40 dailies traded?

### Takeaway
Euronext's monthly and daily statistics files give exact figures. The product peaked in the second half of 2024 and has faded since. In 2026 the typical day has zero trades. The AEX dailies trade on every day they are listed.

### 1.1 Yearly totals (Euronext monthly statistics, row "CAC 40 (DAILY)", code `P_`)

| Period | CAC 40 daily: lots | trades | CAC 40 weekly (`_PX`): lots | CAC 40 monthly (`PXA`): lots | AEX daily (`A_`): lots | trades |
|---|---|---|---|---|---|---|
| 2024 (dailies from 26 Feb) | 6,818 | 958 | 29,055 | 1,104,773 | 5,704,856 | 1,463,030 |
| 2025 | 3,347 | 797 | 29,899 | 1,241,317 | 4,992,685 | 1,342,202 |
| 2026, Jan–Nov (234 trading days) | 816 | 210 | 8,978 | 793,962 | 4,449,986 | 1,342,688 |

Sources: [Derivatives 202412.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202412.xlsx), [Derivatives 202512.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202512.xlsx), [Derivatives 202611.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202611.xlsx), sheets "Volume" and "Number of Trades".

Other figures from the November 2026 file ([Derivatives 202611.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202611.xlsx)):
- CAC 40 end-of-month options (`PEOM`): 1,427 lots and 468 trades in Jan–Nov 2026. AEX end-of-month (`AEOM`): 711,717 lots.
- Month-end open interest in the CAC 40 dailies, Jan to Nov 2026: 0, 0, 0, 1, 0, 0, 0, 1, 63, 2, 0 lots.
- Wholesale (off-book) volume in the CAC 40 dailies, Jan–Nov 2026: 1 lot.
- Premium turnover Jan–Nov 2026: CAC 40 dailies 200.353 (€ thousand), AEX dailies 830,121.929 (€ thousand).

**My computation** from the table:
- 2026: 816 / 234 = 3.5 lots per trading day and 210 / 234 = 0.9 trades per trading day. AEX dailies: about 19,000 lots and 5,700 trades per trading day.
- Share of all CAC 40 index option lots that were dailies: 0.6 % (2024), 0.26 % (2025), 0.10 % (Jan–Nov 2026). For the AEX (monthly, weekly, daily and end-of-month, without the mini) the dailies' share was about 30 % (2024), 33 % (2025) and 31 % (Jan–Nov 2026).

### 1.2 Month by month (CAC 40 daily classes)

Lots and trades are from the monthly files above and agree exactly with the sum of the daily files. "Days with a trade" is **my computation** from the daily files (section 1.5).

| Month | Trading days | Days with ≥ 1 trade | Lots | Trades |
|---|---|---|---|---|
| 2024-02 (26–29) | 4 | 3 | 6 | 6 |
| 2024-03 | 20 | 9 | 48 | 11 |
| 2024-04 | 21 | 16 | 258 | 32 |
| 2024-05 | 22 | 13 | 236 | 32 |
| 2024-06 | 20 | 12 | 49 | 34 |
| 2024-07 | 23 | 19 | 2,526 | 175 |
| 2024-08 | 22 | 15 | 72 | 66 |
| 2024-09 | 21 | 16 | 182 | 89 |
| 2024-10 | 23 | 19 | 1,010 | 181 |
| 2024-11 | 21 | 21 | 1,906 | 239 |
| 2024-12 | 20 | 13 | 525 | 93 |
| 2025-01 | 22 | 21 | 592 | 112 |
| 2025-02 | 20 | 17 | 635 | 83 |
| 2025-03 | 21 | 19 | 331 | 96 |
| 2025-04 | 20 | 5 | 43 | 13 |
| 2025-05 | 21 | 16 | 458 | 104 |
| 2025-06 | 21 | 12 | 545 | 40 |
| 2025-07 | 23 | 13 | 179 | 69 |
| 2025-08 | 21 | 9 | 17 | 17 |
| 2025-09 | 22 | 13 | 191 | 101 |
| 2025-10 | 23 | 11 | 254 | 117 |
| 2025-11 | 20 | 10 | 28 | 18 |
| 2025-12 | 21 | 10 | 74 | 27 |
| 2026-01 | 21 | 6 | 12 | 12 |
| 2026-02 | 20 | 7 | 30 | 21 |
| 2026-03 | 22 | 9 | 101 | 28 |
| 2026-04 | 20 | 8 | 13 | 12 |
| 2026-05 | 20 | 12 | 43 | 36 |
| 2026-06 | 22 | 3 | 80 | 8 |
| 2026-07 | 23 | 7 | 226 | 16 |
| 2026-08 | 21 | 7 | 15 | 15 |
| 2026-09 | 22 | 5 | 68 | 11 |
| 2026-10 | 22 | 9 | 52 | 20 |
| 2026-11 | 21 | 8 | 176 | 31 |
| 2026-12 (1–14) | 10 | 4 | 5 | 5 |

### 1.3 Per-day picture and the weekday question

**Method (my computation).** I read the "Classes" sheet of all 716 daily files from 26 February 2024 to 14 December 2026 ([archive list](https://live.euronext.com/en/resources/statistics/nextday-derivatives), file pattern in 1.5) and kept the rows whose contract code is P + day number. The yearly sums match the monthly files exactly (6,818 / 958 and 3,347 / 797), which checks the extraction.

How the classes are listed matters for reading the weekday figures:
- "Each daily expiry is available for trading from the business day preceding its expiry day." — [contract specification](https://live.euronext.com/en/resources/contracts-specifications/index-options-cac-40-daily)
- "We do not issue daily options for the expiry dates of weekly and monthly options." — [Euronext, 16 Apr 2024](https://live.euronext.com/en/news/how-find-quotes-daily-index-options)
- So Monday to Wednesday two daily classes are listed (today's and tomorrow's). On Thursday only the class expiring that day is listed, because Friday belongs to a weekly or the monthly. On Friday only the next Monday's class is listed. The daily files show exactly this pattern, for example 9 Dec 2026: P9 and P10; 10 Dec: P10 only; 11 Dec: P14 only; 14 Dec: P14 and P15.

**Days with at least one trade in any CAC 40 daily class**

| Year | Trading days | Days with a trade | Lots | Trades | Median lots per day | Largest day |
|---|---|---|---|---|---|---|
| 2024 (from 26 Feb) | 217 | 156 (72 %) | 6,818 | 958 | 2 | 2,271 |
| 2025 | 255 | 156 (61 %) | 3,347 | 797 | 2 | 418 |
| 2026 (to 14 Dec) | 244 | 85 (35 %) | 821 | 215 | 0 | 121 |

Volume is lumpy: the five busiest days carry 58 % of the 2024 volume, 29 % of 2025 and 52 % of 2026. The busiest days were Tue 30 Jul 2024 (2,271 lots, 89 trades), Fri 29 Nov 2024 (869 lots), Wed 11 Jun 2025 (418), Tue 5 Nov 2024 (366) and Thu 31 Oct 2024 (324).

**By weekday of the trade date: share of days with at least one trade (lots in brackets)**

| | Mon | Tue | Wed | Thu | Fri |
|---|---|---|---|---|---|
| 2024 | 34/44 = 77 % (791) | 35/45 = 78 % (3,529) | 32/42 = 76 % (594) | 24/43 = 56 % (741) | 31/43 = 72 % (1,163) |
| 2025 | 39/51 = 76 % (931) | 37/52 = 71 % (563) | 32/52 = 62 % (1,058) | 24/50 = 48 % (530) | 24/50 = 48 % (265) |
| 2026 to 14 Dec | 18/49 = 37 % (246) | 21/49 = 43 % (71) | 17/49 = 35 % (333) | 9/49 = 18 % (36) | 20/48 = 42 % (135) |
| of which 1 Sep–14 Dec 2026 | 4/15 | 8/15 | 6/15 | 2/15 | 6/15 |

**The class that expires the same day: days on which it traded / days on which it was listed**

| | Mon | Tue | Wed | Thu |
|---|---|---|---|---|
| 2024 | 30/43 | 25/43 | 29/42 | 24/42 |
| 2025 | 31/51 | 31/50 | 28/50 | 24/49 |
| 2026 to 14 Dec | 12/47 | 13/47 | 8/48 | 8/47 |

**Per expiry (both days of its life added together): expiries that never traded**

| | Expiries listed | Never traded |
|---|---|---|
| 2024 | 170 | 31 (18 %) |
| 2025 | 200 | 61 (30 %) |
| 2026 to 14 Dec | 190 | 107 (56 %) |
| By expiry weekday, all years | Mon 141, Tue 141, Wed 140, Thu 138 | Mon 26 %, Tue 38 %, Wed 39 %, Thu 39 % |

**Reading of the weekday figures (inference).** There is no sign that activity sits on Wednesday to Friday. By share of days with a trade, Monday and Tuesday are at least as busy as Wednesday in every year, and Thursday is the weakest day in every year. Thursday is lowest partly for a mechanical reason: only one class is listed that day. These are trades, not quotes, and in 2026 the counts are small (8 to 13 traded days per weekday for the expiring class), so differences between weekdays are within noise.

**The days we recorded, as Euronext reports them** (daily files for [8 Dec](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020261208.xlsx), [10 Dec](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020261210.xlsx), [11 Dec](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020261211.xlsx), [14 Dec](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020261214.xlsx); 9 Dec from the Classes sheet of [its file](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020261209.xlsx)):

| Trade date | Classes listed | Trades |
|---|---|---|
| Tue 8 Dec 2026 | P8 (86 series), P9 (72 series) | P9: 1 lot, the 8300 put at 14.2 (settlement 21.2) |
| Wed 9 Dec | P9, P10 | none |
| Thu 10 Dec | P10 (78 series) | 1 lot, the 8375 put at 27.0 (settlement 35.3) |
| Fri 11 Dec | P14 (116 series) | 1 lot, the 8200 call at 29.0 (settlement 51.65) |
| Mon 14 Dec | P14, P15 | none. Same day: AEX A14 13,329 lots in 4,302 trades, A15 9,595 lots |
| Tue 15 Dec | | file not yet published when this was written (files appear the next morning) |

The busiest recent day was Wed 25 Nov 2026: 107 lots in 9 trades, all in P26 (the next day's expiry), all on the order book: 60 lots of the 8100 put in 4 trades at 39.5 to 41.5, 41 lots of the 8070 put in one trade at 39.2, and 6 lots of calls — [Derivatives 20261125.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020261125.xlsx), sheet "Series".

### 1.4 AEX dailies for comparison (my computation from the same daily files)

| Year | Days with a class listed | Days with a trade | Lots | Median lots per day |
|---|---|---|---|---|
| 2024 (from 26 Feb) | 216 | 216 | 4,787,056 | 20,929 |
| 2025 | 253 | 253 | 4,992,685 | 20,218 |
| 2026 (to 14 Dec) | 242 | 242 | 4,618,337 | 20,176 |

Median lots by weekday of trade date, 2026: Mon 22,635, Tue 23,237, Wed 23,124, Thu 14,623, Fri 8,668. The Thursday and Friday drop has the same mechanical cause as above (one class listed instead of two).

### 1.5 Free downloadable history (exact URLs and format)

- **Daily file, one per trading day:** `https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%20YYYYMMDD.xlsx` (the folder is literally named `2017` for every year). Example: [Derivatives 20261214.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020261214.xlsx). The [archive page](https://live.euronext.com/en/resources/statistics/nextday-derivatives) links 2,291 files from 1 July 2019 to 14 December 2026. The first two are named `Euronext-DailyDerivativesStatistics 20190701.xlsx` and `...20190702.xlsx`.
- **Format:** XLSX with sheets Summary, Classes, Series, Methodology, Disclaimer (December 2026 layout).
  - **Classes:** one row per contract code per day. Columns: Date, Market Place, Product Group, Contract Type, Contract Name, Contract Code, Volume (Total), Volume (Wholesale), Number of Trades (Total), Value of Volume, Premium Turnover, Open Interest.
  - **Series:** one row per listed series (about 288,000 rows on 14 Dec 2026), including every strike of every daily class whether it traded or not. Columns: Date, Market Place, Product Group, Contract Type, Contract Name, Contract Code, Last Trading Date, Expiration Date, Exercise Price, Instrument Type (C/P), Valuation Coefficient, Exercise Type, AMR, ISIN, Currency, First / Highest / Lowest / Last Price, Settlement Price, Volume (Total), Volume (Wholesale), Number of Trades (Total), Value of Volume, Premium Turnover, Open Interest, Settlement Volatility, Settlement Delta.
  - The Methodology sheet defines the prices as "First conventional trade price in Central Order Book" etc., Volume (Total) as "Total Volume of Central Order Book, Wholesale and On Exchange Off Book" and Settlement Price as "Daily Settlement Price (DSP)".
  - **There are no bid, offer or quote fields.** Trade prices are the day's first, high, low and last only.
- **Older files have a slightly different layout.** The launch-day file ([Derivatives 20240226.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/daily/2017/Derivatives%2020240226.xlsx), 12.5 MB) has sheets Summary, Classes, Series, Extra; the column names carry line breaks; "Generic Contract Type", "Expiry Month", "Contract Type" (C/P) and "Lot Size" replace the newer names; and it uses shared strings. It already holds the per-series rows: the first trade in the product was 1 lot of the P27 7925 put at 13.2 on 26 Feb 2024.
- **Size:** 33.8 MB for 14 Dec 2026, 430 MB when the Series sheet is unpacked. The server (CloudFront) honours HTTP range requests, so the small Classes sheet can be read from the zip without downloading the whole file (that is how the 716-day table above was built; about 2 requests per day).
- **Monthly file:** `https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20YYYYMM.xlsx`, from 201905 to 202611 on the [archive page](https://live.euronext.com/en/resources/statistics/nextmonth-derivatives). Sheets: Volume, Open Interest, Value of Volume, Value of OI, Premium Turnover, Wholesale Volume, Number of Trades. One row per product family (all P-classes are one row, `P_`), one column per month of the year.
- Both are linked from the [statistics page](https://live.euronext.com/en/resources/statistics), which also offers yearly fact books.

### 1.6 What Euronext and the press have said
- At launch Euronext's head of institutional derivatives said: "In AEX options, 25% of the volumes were from the dailies in 2023 and we hope to reach the same level one day with CAC." AEX daily volume was "up 18% last year to 4.4 million lots". — [FOW, 26 Feb 2024](https://www.fow.com/insights/3701452-euronext-sees-buy-side-trading-more-dailies-as-cac-launches)
- "CAC 40 Index Options recorded exceptional growth in Q1 2025, with volumes up by 160.2%." The same release says growth "was further supported by the successful launch of Daily Options on the CAC 40 Index last February 2024". — [Euronext, 16 Apr 2025](https://www.euronext.com/en/news/euronext-single-stock-and-cac-40-index-options-strong-start-q1-2025)
  - **My computation** from the monthly files: Q1 2025 was 396,395 monthly + 5,581 weekly + 1,558 daily lots against 149,749 + 5,247 + 54 in Q1 2024, which is +160 %. The dailies were 0.4 % of the Q1 2025 total, so the growth was in the monthly class.
- Euronext's April 2026 paper on equity derivatives mentions "the 2024 launch of daily options on the CAC 40" only in passing and gives volumes for the AEX end-of-month contract, none for the CAC 40 dailies. — [Euronext, April 2026](https://www.euronext.com/sites/default/files/2026-04/Powering%20the%20next%20phase%20of%20growth%20in%20European%20equity%20derivatives.pdf)
- Euronext's own education article: "Daily options, though growing in popularity, may sometimes face liquidity challenges, particularly for less widely followed indices or out-of-the-money strikes. To counter and reduce this risk, so-called market makers provide tradable prices to the market." — [Euronext, 22 Jul 2024](https://live.euronext.com/en/news/daily-vs-monthly-index-options-what-are-differences)

### Gaps
- **Quote history: not found.** No free source shows on how many days, strikes or minutes the CAC 40 dailies were quoted. Our own recordings are the only quote evidence we have. (Paid Euronext order-book history is covered in `../Faster evidence for Euronext options/euronext_official_data.md`.)
- A Euronext study titled "Euronext index options: monthlies, dailies and end-of-month on AEX, CAC 40 and FTSE MIB" exists but could not be read (see the list at the end).
- FIA, WFE, The TRADE, Global Trading, Risk.net, Derivsource: no figures for the CAC 40 dailies found in one search each way. Euronext's quarterly results releases aggregate derivatives and do not mention them.

---

## 2. Who makes markets in the CAC 40 dailies, and on what terms?

### Takeaway
Three firms are named on Euronext pages. The dailies sit in the ordinary Euronext market-maker scheme, which rewards a market maker through a lower fee per traded lot. The actual obligations are not public. No source says quoting is on request, and no source reports a market maker leaving.

### Cited findings

**Names**
- Product page at launch: "Liquidity guaranteed by leading market makers, including:" followed by one logo, Susquehanna. — [Euronext, 26 Feb 2024](https://www.euronext.com/en/news/cac-40-index-daily-options)
- Dutch page on the launch ceremony: "De feestelijkheden werden bijgewoond door Saxo Bank en Susquehanna die beide als market maker bij de dagopties betrokken zijn. Zij garanderen de beschikbaarheid van verhandelbare koersen op deze dagopties." (Both are involved as market makers in the daily options; they guarantee that tradable prices are available.) — [Euronext, 12 Mar 2024](https://www.euronext.com/nl/about/media/bell-ceremony-archive/lancering-dagopties-op-de-cac-40-index). The English version only thanks them "for joining the celebrations and partnering Euronext" — [English page](https://www.euronext.com/en/about/media/bell-ceremony-archive/launch-daily-options-cac-40-index).
- "On 28 January 2025, the Euronext Financial Derivatives team welcomed Maven Securities to Euronext Paris". "This moment marks Maven's role as a market maker across all CAC 40 Index Options maturities, including daily and weekly options". "Maven Securities will bring enhanced liquidity and tighter spreads for the benefit of investors trading CAC 40 Options. With rising volumes (+20% in 2024)". — [Euronext, 29 Jan 2025](https://www.euronext.com/en/about/media/bell-ceremony-archive/welcoming-maven-market-maker-across-all-cac-40-options-maturities)
- No official list of registered market makers per class was found.

**Terms**
- The fee guide effective 4 January 2027 has one market-maker fee line for "CAC 40® Index Options Standard, Weekly, Daily and End of Month": "Less than required performance €0.20", "Equal to or better than required performance €0.10", plus "Additional rebates (1-rebate%) * €0.10". Performance is the "AVERAGE MONTHLY PERFORMANCE PER CONTRACT". — [fee guide, 4 Jan 2027](https://www.euronext.com/sites/default/files/2026-12/euronext_derivatives_markets_trading_fee_guide_effective_04jan2027.pdf)
- Appendix 1 of the same guide puts "CAC40 Index Options (monthly, weekly, daily, End of Month)" in rebate group 2: up to 25 % for quoting more strikes, 15 % for larger size, 30 % for tighter spread, 70 % at most. "Performances are based on different parameters; every parameter is calculated independently as a monthly average on a per contract basis". The AEX weekly, daily and end-of-month options are a separate group (6) with a maximum of 60 %. The thresholds refer to the "Optiq Derivative Market Making Parameter file", which is not public. — [same guide, pages 58–60](https://www.euronext.com/sites/default/files/2026-12/euronext_derivatives_markets_trading_fee_guide_effective_04jan2027.pdf)
- No Info-Flash or notice from 2024 to 2026 stating presence time, strike range or size for the dailies was found.

**Is quoting "on request"?**
- Nothing found says so. The Optiq platform does have a request-for-quote message, and it is only a broadcast: "A member sends a private QuoteRequest (10) (FIX R) message to broadcast a request for liquidity to the market via MDG." "A public MarketUpdate (1001) message is immediately sent to the market with the Update type 10 = 'Request for Quote'." — [Optiq Kinematics Specification, Derivatives, v6.367.0, 22 June 2026, section 2.7](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-oeg-mdg-kinematics-specification-euronext-derivatives-markets-external-v63670.pdf)
- Euronext's glossary describes it more narrowly: "Request for Quote (RFQ): a private message mechanism giving the market and MM the opportunity to:" (two bullets) "submit or update quotes prior to the execution of the RFC submissions" and "respond to the system’s request to the market in the case of the instrument’s reservation." — [How the Market Works v5.8.2, 16 Nov 2026](https://connect2.euronext.com/en/media/1564/download)
- The latest public scheme text (November 2019) contains no duty to answer a quote request; the word "request" does not occur in it. — [Market Making Scheme, Nov 2019](https://connect2.euronext.com/sites/default/files/documentation/membership/Euronext%20Market%20Making%20Scheme%20for%20Derivatives%20Markets%20-%20Nov19%20%281%29.pdf)

**Why the AEX dailies are different: what the sources say**
- The AEX dailies date from 2008 and grew on retail demand: daily options were "based initially on demand from retail investors"; "the daily options trend growing out of the Netherlands". — [FOW, 26 Feb 2024](https://www.fow.com/insights/3701452-euronext-sees-buy-side-trading-more-dailies-as-cac-launches)
- Euronext's figures show two different markets. Jan–Nov 2026: 50.7 % of CAC 40 monthly option volume was wholesale (402,667 of 793,962 lots) against 1.7 % for the AEX monthly (104,692 of 6,343,124) and 0.2 % for the AEX dailies. The CAC 40 monthly had 44,634 trades; the AEX monthly 1,692,023 and the AEX dailies 1,342,688. — [Derivatives 202611.xlsx](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202611.xlsx) (percentages are my computation)
- The French regulator found the same for French single-stock options: "on MONEP, 67% of option volumes traded were outside the order book in 2019". — [AMF, July 2021](https://www.amf-france.org/sites/institutionnel/files/private/2021-07/cacteristiques-du-marche-des-options-francaises-a-mono-sous-jacents_en.pdf)

### Inferences
- The scheme pays a market maker through a cheaper fee on lots it trades. At about 3.5 lots a day across the whole market, that incentive is worth close to nothing in the CAC 40 dailies. This is consistent with what we recorded: quotes at the maximum permitted width on some days, and none on others.
- Because performance is a monthly average per contract, and each P-class is its own contract that is alive only a few days a month, a market maker can skip whole days and whole classes without any consequence visible in public documents. Whether the unpublished parameter file is stricter is unknown.
- The fall from 6,818 lots (10 months of 2024) to 816 (11 months of 2026), with wholesale volume going from 689 lots to 1, fits a product that lost its early sponsors' flow. No source states that a market maker withdrew.
- The AEX has a deep retail order-book flow in short-dated options, which pays market makers to compete on screen. The CAC 40 index option market is institutional and half of it is negotiated off-book, so there is no screen flow in the dailies to compete for. This explanation is mine; Euronext has not published one.

### Gaps
- Registered market makers per class, and their presence, size and strike obligations for the dailies (the parameter file is behind the Euronext Connect login).
- Whether Susquehanna, Saxo Bank and Maven are still registered in the P-classes.
- Any Euronext or press comment on the dailies being thinly quoted, other than the general education article quoted in 1.6.

---

## 3. Can a retail client send an RFQ for Euronext index options at IBKR?

### Takeaway
IBKR's documents say RFQ exists in TWS for non-US options, and IBKR's own exchange database lists "Quote Request" as an order type native to MONEP and FTA. So Euronext **is** listed, but only in the exchange database, not on the RFQ help pages, which name no European exchange. The current API documentation does not document an RFQ order type. Nothing found restricts or confirms the feature for retail clients specifically.

### Cited findings

**TWS**
- Order types page, entry "Request for Quote (RFQ)": "Products: Options, Futures, FOPs, Bonds", "Platforms: TWS Only", "Regions: US and Non-US Products". "You want to know the price for XYZ options trading on HKFE. On the ticker, use the right-click menu and select Request Quote. In the Request Quote dialog box, enter the number of contracts for which you want a quote and click OK. The market data for the selected contract is displayed on the selected ticker line." The entry has no routing line and no list of exchanges. — [IBKR order types, RFQ entry](https://www.interactivebrokers.co.uk/en/trading/ordertypes.php?m=reqQouteModal)
- FAQ: "Please note that this RFQ feature is available for US Corporate and Municipal bonds, and for non-U.S. options but does not cover US Treasuries." Steps: right-click the symbol, "click Request for Quote (RFQ) followed by Submit RFQ", "Enter the number of contracts for which you want a quote and click OK. The market data for the selected contract will now be displayed on the selected ticker row." — [IBKR FAQ "How do I request an RFQ?"](https://www.interactivebrokers.com/support/faq/content/request-rfq-27271529)
- TWS guide, order types list: "Use the RFQ (Request for Quote) feature to request data for US Corporate and Municipal bonds, and for non-U.S. options." — [TWS guide](https://www.ibkrguides.com/traderworkstation/order-types.htm). The linked how-to page covers bonds only: "Request for Quote (RFQ) for Municipal, CDs and Corporate bonds" — [Submit an RFQ](https://www.ibkrguides.com/traderworkstation/submit-an-rfq.htm).

**Which exchanges**
- IBKR's Products & Exchanges database returns, for exchange `MONEP` ("Marche des Opts Neg. de la Bourse de Paris"): native order types "Immediate Or Cancel", "Good Till Cancel", "Quote Request", "Limit", asset types OPT and FUT. — [IBKR data for MONEP](https://www.interactivebrokers.com/webrest/orderTypes/MONEP?exchangeId=MONEP) (the feed behind the [Products & Exchanges page](https://www.interactivebrokers.com/en/trading/products-exchanges.php))
- Exchange `FTA` ("Financiele Termijnmarkt Amsterdam") returns the same four native types. — [IBKR data for FTA](https://www.interactivebrokers.com/webrest/orderTypes/FTA?exchangeId=FTA)
- For comparison the same feed lists "Quote Request" as native for EUREX, HKFE, ICEEU, IDEM, BELFOX and OMS, and not for CBOE (same URL pattern with the exchange code).
- An archived IBKR exchange page for MONEP from 22 October 2017 already showed "Quote Request (fut, opt)" in the column "Native to Exchange". — [Wayback copy](http://web.archive.org/web/20171022140854/https://www.interactivebrokers.com/en/index.php?f=2222&exch=monep&showcategories=)
- The old "View Supported Exchanges" page for RFQ (`/en/trading/orderTypeExchanges.php?ot=rfq`) now returns 404 and has no usable archived copy, so a list of exchanges on the RFQ help page itself was **not found**.

**API**
- The current TWS API documentation lists 42 order-type pages and none is RFQ, Quote Request or `QUOTE`. — [order types index](https://www.interactivebrokers.com/docs/tws-api/order-types/llms.txt)
- "If an order behavior is not possible through Trader Workstation, it is not available in the TWS API". — [Limitations of TWS API Orders](https://www.interactivebrokers.com/docs/tws-api/order-types/limitations.md)
- The current error-code table still has RFQ messages: 415 "Wait until previous RFQ finishes and try again.", 416 "RFQ is not applicable for the contract. Order ID:", 445 "The RFQ for this order is no longer valid." — [TWS API error codes](https://www.interactivebrokers.com/docs/tws-api/doc/error/codes.md)
- The only IBKR text found that documents `QUOTE` is the API Reference Guide of April 2015 ("Updated through API Release 9.72"), read from a third-party copy because IBKR no longer hosts it. Its order-type table has "Request for Quote — QUOTE". "Submit an RFQ by submitting an order with an order type of QUOTE. In the response, tickPrice()/tickSize() are called with the tickerId matching the orderId of the RFQ." "The server normally cancels an RFQ when it expires (approximately 1 minute) or if the RFQ request is invalid and/or for an unsupported product." But the service it describes is different: "RFQs from the IB Options Trading Desk allow you to get quotes for large orders from IB affiliate Timber Hill", "available only to users who have access to these specific areas". — [API Reference Guide 2015, third-party copy](https://tailormadepensions.eu/wp-content/uploads/2017/01/Interactive-Brokers-API-Reference-Guide.pdf)

### Inferences
- IBKR's "Quote Request" for MONEP and FTA most likely maps to the Optiq QuoteRequest message quoted in section 2, which broadcasts a request for liquidity to everyone. IBKR's wording fits: the result is that market data, if any arrives, shows on the ticker line. It is a request, not an order, and no public rule obliges anyone to answer.
- "TWS Only" on the order-types page contrasts TWS with IBKR Desktop and IBKR Mobile on that page; it does not mention the API either way.
- Whether `orderType = "QUOTE"` sent through IB Gateway for a MONEP option is accepted today is undocumented. It needs a test in a live session; our earlier note records that the paper simulator does not support RFQ (`ibkr_live_mechanics.md`, section 6).

### Gaps
- No IBKR statement on retail eligibility for RFQ, on RFQ for Euronext index options in particular, or on limits on how often it may be used.
- No current API documentation for RFQ. The Web API (Client Portal) documentation was not searched.

---

## 4. Stale quotes and studies of these options

### Takeaway
Nothing specific was found.

### Cited findings
- No academic or practitioner study of the CAC 40 daily options since 2024 turned up in searches (SSRN-style queries, trade press, Euronext's studies page). Euronext's ["Financial Derivatives News & Studies" page](https://live.euronext.com/en/products/derivatives/studies-news) lists no public study of index dailies; the one relevant title is not publicly readable (see below).
- An older paper on the monthly contract exists: "On the liquidity of CAC 40 index options market", Journal of Derivatives & Hedge Funds, 2014, on PXA trades 2005 to 2012. The search summary says it finds that the options "display some illiquidity problems". The article itself could not be opened. — [Springer](https://link.springer.com/article/10.1057/jdhf.2014.18)
- No public statistic on how often Euronext market makers' quotes in thin index options go stale was found. The only Euronext statement on stale quotes is the one behind the Passive Liquidity Protection speed bump, already in `trade_cancellation_and_mm_rules.md`.
- Euronext's market-quality "Playbook" covers cash equities only. — [Euronext Playbook](https://www.euronext.com/en/media/12388/download)

---

## Not found

1. Any public record of **quotes** (as opposed to trades) in the CAC 40 dailies: days quoted, share of strikes quoted, spread history.
2. The list of **registered market makers** per daily class, and their **presence, strike-range and size obligations**.
3. Any notice or comment that a liquidity provider **dropped out**, or that quoting is **RFQ-driven**.
4. An IBKR page that names **Euronext** on its RFQ help pages, or that covers **retail** use or the **API** for RFQ.
5. Any **study** of the CAC 40 dailies' liquidity, and any figures on **stale quotes** in Euronext index options.
6. Figures for the CAC 40 dailies in FIA, WFE or trade-press sources, or in Euronext results commentary.

## Pages that could not be read

| Page | What happened |
|---|---|
| Euronext study "Euronext index options: monthlies, dailies and end-of-month on AEX, CAC 40 and FTSE MIB" ([live.euronext.com](https://live.euronext.com/en/news/euronext-index-options-monthlies-dailies-and-end-month-aex-cac-40-and-ftse-mib), [euronext.com](https://www.euronext.com/en/news/euronext-index-options-monthlies-dailies-and-end-month-aex-cac-40-and-ftse-mib)) | "Access denied. You are not authorized to access this page." on the first site, redirect to a login on the second. It appears in search results but is not public. Likely the best single source on the dailies if it can be obtained. |
| IBKR `/en/trading/orderTypeExchanges.php?ot=rfq` (supported exchanges for RFQ) | 404 today; the Wayback Machine holds only a 404 capture from February 2024. |
| IBKR API "Supported Order Types" table, Wayback copy of 2016 | The Wayback Machine refused automated fetches (HTTP 429). The 2015 PDF guide was read instead. |
| Springer article (JDHF 2014) | Redirects to a sign-in page; only the search summary was seen. |
| The TRADE's video interview with Euronext's head of derivatives (April 2026) | Not viewed; the [Euronext summary](https://live.euronext.com/en/news/charlotte-alliot-sat-down-trade-discuss-expansion-derivatives-landscape-euronexts-next-phase) does not mention index dailies. |
| Euronext daily statistics for 15 Dec 2026 | Not yet published at the time of writing. |

## Sources read (version, date)

| Source | Version / date | Link |
|---|---|---|
| Euronext monthly derivatives statistics | Dec 2024, Dec 2025, Nov 2026 | [202412](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202412.xlsx), [202512](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202512.xlsx), [202611](https://live.euronext.com/sites/default/files/statistics/derivatives/monthly/Derivatives%20202611.xlsx) |
| Euronext daily derivatives statistics | 716 files, 26 Feb 2024 to 14 Dec 2026 (Classes sheet); Series sheet of 26 Feb 2024, 25 Nov, 8, 10, 11 and 14 Dec 2026 | [archive page](https://live.euronext.com/en/resources/statistics/nextday-derivatives) |
| CAC 40 daily option contract specification | as online 15 Dec 2026 | [page](https://live.euronext.com/en/resources/contracts-specifications/index-options-cac-40-daily) |
| Euronext launch page, ceremony pages, Maven page | 26 Feb 2024, 12 Mar 2024, 29 Jan 2025 | linked in section 2 |
| Euronext Derivatives Markets Trading Fee Guide | effective 4 Jan 2027 | [PDF](https://www.euronext.com/sites/default/files/2026-12/euronext_derivatives_markets_trading_fee_guide_effective_04jan2027.pdf) |
| Optiq Kinematics Specification, Derivatives | v6.367.0, 22 June 2026 | [PDF](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-oeg-mdg-kinematics-specification-euronext-derivatives-markets-external-v63670.pdf) |
| Euronext Derivatives: How the Market Works | v5.8.2, 16 Nov 2026 | [PDF](https://connect2.euronext.com/en/media/1564/download) |
| FOW article on the launch | 26 Feb 2024 | [page](https://www.fow.com/insights/3701452-euronext-sees-buy-side-trading-more-dailies-as-cac-launches) |
| AMF, Characteristics of the French equity options market | July 2021 | [PDF](https://www.amf-france.org/sites/institutionnel/files/private/2021-07/cacteristiques-du-marche-des-options-francaises-a-mono-sous-jacents_en.pdf) |
| IBKR order types page, FAQ, TWS guide, exchange database, TWS API docs | as online 15 Dec 2026 | linked in section 3 |
| IBKR API Reference Guide | April 2015, third-party copy | [PDF](https://tailormadepensions.eu/wp-content/uploads/2017/01/Interactive-Brokers-API-Reference-Guide.pdf) |
