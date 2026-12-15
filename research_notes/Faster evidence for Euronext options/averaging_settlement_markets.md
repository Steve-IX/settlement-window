# Other exchange-listed index options with an averaging settlement on expiry day (comparable to Euronext CAC 40 / AEX)

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Research date: 2026-12-15. Benchmark: Euronext CAC 40 options settle on the arithmetic mean of the 81 index values published every 15 s from 15:40 to 16:00 Paris, and AEX options on the mean of 31 one-minute values from 15:30 to 16:00. In both, the expiring option trades until 16:00, so part of the settlement value is already fixed while you can still trade.

Notation: "IBKR API" means a read-only contract search or option-parameter query through the connected Interactive Brokers API on 2026-12-15. There is no public URL for these results, so they carry no link; they show what IBKR lists, not what a UK retail account is permitted to trade.

## Q0. Which products are candidates for the "window" strategy? (summary)

### Takeaway
Three new candidates are reachable through IBKR, settle on an average, and keep the expiring option trading during that average:
- **Nasdaq Stockholm OMXS30 daily options.** These expire every Monday, Wednesday and Friday (since September 2026). The legacy weeklies fixed on a 15:00–16:00 CET VWAP with trading until 16:00; the daily options' fix still has to be confirmed.
- **Eurex EURO STOXX 50 OESX.** Fridays only, on a 10-minute average from 11:50 to 12:00 CET, with trading until 12:00.
- **HKEX weekly and monthly Hang Seng Index options.** These settle on a full-day average of 5-minute snapshots; about 55 of 66 are fixed by 15:00 HKT, and trading runs to 16:00 HKT.

Other averaging products are either monthly-only (MEFF IBEX 35, Euronext BEL 20 and OBX, GPW WIG20, Nasdaq OMXH25 and OMXC25) or not reachable through IBKR (TAIFEX TAIEX weeklies on Wednesday and Friday, WIG20, OBX, and IBEX options, which IBKR does not appear to list). Most of the other big index options settle on a single auction or the close, so the window strategy does not apply to them: DAX, SMI, FTSE MIB, FTSE 100, SPX/XSP, ASX, Nikkei, KOSPI, and Eurex/Euronext daily "end-of-day" options.

### Cited Findings
| Product | Settlement on expiry | Window | Trading during window? | Expiry days | Via IBKR? |
|---|---|---|---|---|---|
| Euronext CAC 40 (benchmark) | Mean of 81 values, 15 s apart | 15:40–16:00 CET | Yes, to 16:00 | Daily | Yes (project's EURONEXT.md) |
| Eurex OESX (EURO STOXX 50) | "average of the respective STOXX® Index values calculated between 11:50 and 12:00 CET" — [Eurex](https://www.eurex.com/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Options-69660) | 10 min | Yes, end of trading 12:00 CET — [Eurex](https://www.eurex.com/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Options-69660) | Fridays (weekly + 3rd-Friday monthly) | Yes (IBKR API: class OESX on EUREX) |
| Eurex OEXP (EURO STOXX 50 daily) | "closing auction price of the respective index constituents" at 17:30 — [Eurex](https://eurexchange.com/ex-en/markets/idx/daily-opt) | none | n/a | Mon–Fri | Yes (IBKR API: class OEXP) |
| Nasdaq OMXS30 weekly (legacy, to 11 Sep 2026) | Constituent VWAP of INET trades 15:00–16:00 CET — [Nasdaq Chapter B, Jan 2026](https://www.nasdaq.com/docs/2026/02/10/260119_Exchange_and_Clearing_Rules_Chapter_B_%28joint%29_blackline.pdf) | 60 min | Yes, "Final Time for Trading: At 16:00 CET on the Expiration Day" — same source | Fridays except 3rd | Replaced |
| Nasdaq OMXS30 Daily Options (since 14/17 Sep 2026) | Not yet confirmed (see Q2) | ? | ? | Mon, Wed, Fri — [Nasdaq notice 200/26](https://attachment.news.eu.nasdaq.com/a51c74f17c8dcfd1deda14cc71e7e3b38) | Yes (IBKR API: class YXS30 on OMS) |
| Nasdaq OMXS30 monthly | "volume weighted index (average index) regarding the Expiration Day" — [Chapter B](https://www.nasdaq.com/docs/2026/02/10/260119_Exchange_and_Clearing_Rules_Chapter_B_%28joint%29_blackline.pdf) | Full day | Yes, until the close of the trading system — same source | 3rd Friday | Yes (IBKR API: class OMXS30) |
| HKEX weekly HSI options | Average of 5-min quotations through SEHK continuous session + close — [HKEX](https://www.hkex.com.hk/Products/Listed-Derivatives/Equity-Index/Hang-Seng-Index-(HSI)/Weekly-Hang-Seng-Index-Options?sc_lang=en) | Full day (~66 snapshots) | Yes, expiring contract closes 16:00 HKT — same source | Last business day of each week | Yes (IBKR API: HSI on HKFE) |
| MEFF IBEX 35 monthly | "Arithmetic Average of the IBEX 35® index between 16:15 and 16:45" — [MEFF circular 2023-05](https://www.meff.es/docs/ing/normativa/circulares/2023/C-EX-DF-2023-05-MEFF-listed-contracts.pdf) | 30 min, 1/min | Not confirmed | 3rd Friday | IBEX35 shows no OPT section in IBKR API |
| MEFF IBEX 35 weekly | "official closing price" — [MEFF circular 2023-05](https://www.meff.es/docs/ing/normativa/circulares/2023/C-EX-DF-2023-05-MEFF-listed-contracts.pdf) | none | n/a | Fridays | as above |
| TAIFEX TAIEX options (TXO) | "average price of the underlying index disclosed within the last 30 minutes prior to the close" — [TAIFEX](https://www.taifex.com.tw/enl/eng2/tXO) | 30 min | Yes, expiring contract trades 08:45–13:30 — same source | Weekly Wed + Fri, monthly 3rd Wed | Not found in IBKR API |
| Euronext BEL 20 | "average of all BEL20 index values calculated and disseminated between, and including, 15:40 and 16:00 CET" — [Euronext](https://live.euronext.com/en/resources/contracts-specifications/index-options-bel-20) | 20 min | Yes, "Trading ceases at 16:00 CET" — same source | Monthly/quarterly only | Not found in IBKR API |
| Euronext OBX (Oslo) | VWAP of auto-matched trades in index stocks on the expiration date — [Euronext](https://live.euronext.com/en/product/index-options/OBX-DOSL/contract-specification) | Full day | Not confirmed | 3rd Friday | IBKR API lists OBX index only (no OPT) |
| GPW WIG20 | Mean of last hour of continuous trading + close, dropping 5 highest and 5 lowest — [GPW 06.2026](https://www.gpw.pl/pub/GPW/files/PDF/standardy_en/WATS/Standard_specification_WIG20_options_WATS_06.2026.pdf) | ~1 h | Last trading day = expiry date — same source | 3rd Friday | No WSE derivatives in IBKR API |

### Inferences
- With every candidate added, the expiry days that are both reachable through IBKR and averaging would be:
  - Monday: CAC 40, AEX and OMXS30 daily.
  - Wednesday: CAC 40, AEX and OMXS30 daily.
  - Tuesday and Thursday: CAC 40 and AEX only.
  - Friday: CAC 40, AEX, OMXS30, OESX and HSI.
  CAC 40 and AEX already expire every business day, so no candidate adds a new expiry day. They add extra trades on days that already have one. OMXS30 daily options are the only candidate that adds trades on Mondays and Wednesdays, and only if their fix still averages (see Q2). Nothing new was found for Tuesdays or Thursdays.
- The windows fall at these UK times (UK = CET−1 in winter). HSI and OESX come before the others. OMXS30 overlaps CAC/AEX, and all three end at 15:00 UK.
  - HSI: all of the Hong Kong day, about 01:30–08:00 UK.
  - OESX: 10:50–11:00 UK.
  - OMXS30: 14:00–15:00 UK (legacy weekly rule).
  - CAC 40 and AEX: 14:30–15:00 UK.
- The OMXS30 and OBX rules are **volume-weighted** averages of constituent trade prices, not time-averaged index prints. The value already fixed therefore depends on how much volume has traded and how much is still to come. That is a different model from the CAC/AEX/OESX/HSI time-averages, which give each print equal weight.

### Gaps
- No official expiry-day volume figures were found for OMXS30 daily options, OESX Friday weeklies on their expiry day, or BEL 20, OBX and WIG20 options.

## Q1. Eurex: EURO STOXX 50 (OESX/OEXP) and other Eurex index options (DAX, MDAX, SMI, STOXX Europe 600)

### Takeaway
OESX (monthly and Friday weeklies) settles on the average of EURO STOXX 50 values from 11:50 to 12:00 CET, and the expiring series trades until 12:00. That is a 10-minute window you can trade through. Eurex's daily 0DTE products (OEXP on EURO STOXX 50, ODAP on DAX) settle at the 17:30 closing auction, and DAX options on a 13:00 Xetra intraday auction. None of these average. So for Eurex, averaging means Fridays only.

### Cited Findings
- OESX settlement: "The final settlement price is established by Eurex on the final settlement day of the contract" and "is based on the average of the respective STOXX® Index values calculated between 11:50 and 12:00 CET." The same page says that for OEXP "it is based on the closing auction price of the respective index constituents at 17:30 CET." — [Eurex OESX contract specifications](https://www.eurex.com/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Options-69660)
- OESX trading on expiry day: "Last trading day is the final settlement day", and on the last trading day end of trading is 12:00:00 CET (exercise until 20:30 CET). "Last trading day for equity index options with weekly expiration cycle is the Friday of the respective expiration week." — [Eurex OESX contract specifications](https://www.eurex.com/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/products/EURO-STOXX-50-Index-Options-69660)
- Eurex's own whitepaper describes OESX as "cash settled; European exercise; mid-day settlement" and OEXP as "Daily expiring options with first 2 weeks listed and a year's worth of end of month contracts … end-of-day settlement". The same table gives ADV of **964,419 contracts (EUR 54.6 bn notional) for OESX** and **43,692 contracts (EUR 2.6 bn) for OEXP**. — [Eurex whitepaper "Liquidity Reboot: EURO STOXX 50 Options & 0DTE Daily Options", Sept 2026](https://www.eurex.com/resource/blob/5564394/446458f44d6561530f8ef128eef5fb1d/data/20260508_Whitepaper_OESX_September_2026.pdf)
- Under the new market-making framework, "all maturities from 0DTE to two years are continuously quoted, with firm pricing by nine liquidity providers". Front-month weekly median spreads "have tightened from EUR 20 to EUR 16"; front-12 monthly ATM time-weighted median spreads went from EUR 30 to EUR 22. Maturities under 5 days grew "from less than 15% to close to 30%" of volume over 3 years. — [Eurex whitepaper, Sept 2026](https://www.eurex.com/resource/blob/5564394/446458f44d6561530f8ef128eef5fb1d/data/20260508_Whitepaper_OESX_September_2026.pdf)
- OEXP and ODAP daily options settle on the close: EURO STOXX 50 is the "index level based on the closing auction price of the respective index constituents", DAX the "Index level of the DAX index based on the closing price of the underlying stocks", with "Close of trading on the last trading day: 17:30 CET". They expire every trading day Monday–Friday. — [Eurex Daily Options page](https://eurexchange.com/ex-en/markets/idx/daily-opt)
- From 5 January 2026, Eurex added a second week of OEXP expiries, so "the first 10 trading days are fully covered in OEXP". — [Eurex circular 4844340](https://www.eurex.com/ex-en/find/circulars/circular-4844340)
- The IBKR API (2026-12-15) lists EURO STOXX 50 options on EUREX in two trading classes:
  - OEXP on every business day.
  - OESX on 18 Dec (monthly), 23 Dec (Wed), 30 Dec (Wed), then 8, 22 and 29 Jan, 5, 12 and 26 Feb (Fridays).
  The Wednesday dates fall in holiday weeks, which suggests Friday weeklies are moved earlier when the Friday (and Thursday) are Eurex holidays. IBKR also has an index "ESTX50EOD (Euro STOXX 50 Index EoD)".
- DAX options: the Eurex page states that "the intraday auction starts at 13:00 CET" (Xetra), while ODAP uses the 17:30 closing auction — [Eurex DAX options](https://www.eurex.com/ex-en/markets/idx/dax/DAX-Options-139884). The project's own probe recorded "DAX (13:00 auction)" — EURONEXT.md in this repo.
- SMIM options (Eurex): the final settlement price "is determined by the value of the respective index, based on SIX Swiss Exchange opening prices of the respective index component shares" — [Eurex SMIM options](https://www.eurex.com/ex-en/markets/idx/country/six/SMIM-Options-69740). SMI options settle in cash on the first exchange day after the final settlement day (third Friday) — [Eurex SMI options](https://www.eurex.com/ex-en/markets/idx/country/six/SMI-Options-69710).

### Inferences
- OESX is the cleanest new averaging product. It is very liquid and EUR 10 per point like CAC, its window comes mid-morning UK, and it trades through the window. It adds a trade only on Fridays (a few holiday weeks shift to an earlier day), and the CAC/AEX already expire on Fridays, so it adds trades per Friday rather than new days.
- The OESX rule's wording ("respective STOXX® Index values") covers the other STOXX index options on Eurex as well, such as STOXX Europe 50 (OSTX) and probably STOXX Europe 600 and sector options. Those are much less liquid and, as far as found, not daily.
- A 10-minute window is shorter than CAC's 20 minutes, so less of the settlement is fixed early and the last minutes carry more weight per print.

### Gaps
- How many index values make up the 11:50–12:00 average (STOXX dissemination frequency, e.g. every second or every 15 s) was not found. This matters for modelling the share already fixed.
- Settlement rules not confirmed directly from Eurex pages: MDAX and STOXX Europe 600 (OXXP), and the SMI (OSMI) wording itself (only SMIM's "opening prices" wording was retrieved).
- Whether OESX still has month-end expiries could not be confirmed. The project's EURONEXT.md says "monthly, weekly Fridays, month end"; the IBKR API shows month-end dates mainly under OEXP.
- No figure was found for OESX volume on Friday weekly expiry mornings specifically.

## Q2. Nasdaq Nordic: OMXS30 (Stockholm), OMXH25, OMXC25, OMXO20 options

### Takeaway
OMXS30 settles on a volume-weighted "average index" (the "Fix"):
- **Monthly:** VWAP over the whole expiration day, with trading until the close.
- **Legacy weeklies (until 11 Sep 2026):** VWAP of constituent trades only between 15:00 and 16:00 CET, with trading until 16:00 CET. This is a direct analogue of CAC's last-20-minute window, but volume-weighted.
- **OMXS30 Daily Options (since Sept 2026):** expire every Monday, Wednesday and Friday and are on IBKR (class YXS30). Their fix rule could not be retrieved; it most likely continues the weekly 15:00–16:00 rule, but this must be checked.

OMXC25 averages a 09:00–17:00 CET VWAP and OMXH25 and OMXO20 an expiration-day average index, but these three are monthly only.

### Cited Findings
- OMXS30 monthly options: "Fix is comprised of a volume weighted index (average index) regarding the Expiration Day calculated in accordance with 'Rules for the Construction and Maintenance of the OMXS30 Index'", available by 10:00 CET the next bank day. Expiration Day is the third Friday. Final Time for Trading is "The time of closing of the electronic exchange trading system". — [Nasdaq Derivatives Markets Exchange & Clearing Rules, Chapter B, B.8 (19 Jan 2026 version)](https://www.nasdaq.com/docs/2026/02/10/260119_Exchange_and_Clearing_Rules_Chapter_B_%28joint%29_blackline.pdf)
- Factsheet wording: "A cash settlement of the contracts is made on the expiration day based on the index fix value. The fix is comprised of a weighted OMXS30™ index (average index) regarding the expiration day." "Last Trading Day: The expiration day at the close of the electronic trading system". Contract size "Index value * SEK 100". — [Nasdaq Options on OMXS30 factsheet](https://www.nasdaq.com/docs/2024/12/02/Options-on-OMXS30-Factsheet)
- OMXS30 **weekly** options, B.9 (Jan 2026):
  - Fix rule: "Upon calculation of the OMXS30 average index for the Expiration Day, the value of each constituent index share is determined based on the turnover in the trade currency divided by the number of shares traded during the reference period. Only transactions executed in the electronic trading system for shares (INET Nordic) between 15:00 and 16:00 CET on the Expiration Day shall be included. Transactions executed during the reference period that are cancelled before 16:15 CET will be excluded."
  - "Final Time for Trading: At 16:00 CET on the Expiration Day."
  - Expiration day: "Each Friday of the Expiration Month … with the exception of the third Friday".
  - Source: [Nasdaq Chapter B, B.9 (Jan 2026)](https://www.nasdaq.com/docs/2026/02/10/260119_Exchange_and_Clearing_Rules_Chapter_B_%28joint%29_blackline.pdf)
- The weekly expiration index uses VWAP: "volume weighted average price (VWAP) is used as the price for each Index Security" — [Nasdaq OMXS30 Weekly Expiration Index](https://indexes.nasdaq.com/Index/Overview/OMXS30WEEKEXP)
- OMXS30 Daily Options (Exchange Notice "Derivatives – Product Information 200/26", 24 Aug 2026):
  - "effective Monday 14 September 2026 Nasdaq Derivatives Markets will introduce OMXS30 Daily Options with designated Monday, Wednesday and Friday expiries … The first trading day will be Thursday 17 September 2026."
  - "Friday 11 September 2026 will be the final expiration date for legacy weekly options."
  - "the nearest Monday, Wednesday and Friday expiries, together with the following three Friday expiries, are always available for trading."
  - Spec differences versus monthly are in Exchange Notice 175/26.
  - Source: [Nasdaq notice 200/26](https://attachment.news.eu.nasdaq.com/a51c74f17c8dcfd1deda14cc71e7e3b38)
- Quotation List section 1.11, "Daily Options – Index (OMXS30) in SEK":
  - Terms are "29 days: Friday" and "8 days: Monday, Wednesday".
  - A Wednesday that is a holiday or half day moves to the preceding Tuesday.
  - Strike intervals are SEK 2.00 for ≤ 2 days to expiry, with 25 strikes above and 30 below the money.
  - Source: [Nasdaq Appendix 1 Quotation List, 21 Sep 2026](https://www.nasdaq.com/docs/2026/09/03/260921_App_01_-_Quotation_List_blackline.pdf)
- The Market Model document v3.3.0 (effective 14 Sep 2026) adds "inter-product strategies between regular OMXS30 Options and OMXS30 Daily Options" — [Nasdaq notice 208/26](https://attachment.news.eu.nasdaq.com/a107886258322f973f644d29d4cb72162)
- IBKR API (2026-12-15): OMXS30 options on exchange "OMS" in class OMXS30 (monthly) and class **YXS30** with expiries on 16 Dec (Wed), 18 Dec (Fri), 21 Dec (Mon), 23 Dec (Wed), 30 Dec (Wed) and 8 Jan (Fri). So the daily options are listed and reachable through IBKR.
- OMXC25 options fix: "the price for each index share is composed by the turnover, in DKK on Nasdaq Copenhagen, divided by the number of shares … transactions made in the electronic trading system (INET Nordic) between 09:00–17:00 CET on the Expiration Day shall be included". Expiration third Friday. — [Nasdaq Chapter B, B.12](https://www.nasdaq.com/docs/2026/02/10/260119_Exchange_and_Clearing_Rules_Chapter_B_%28joint%29_blackline.pdf)
- OMXH25 options fix: "volume weighted index (average index) regarding the Expiration Day calculated in accordance with the 'Index Methodology for OMX Helsinki 25 Index'". Expiration third Friday. OMXO20 options fix: "average index … in accordance with 'Rules for the Construction and Maintenance of the OMXO20 Index'". — [Nasdaq Chapter B, B.11, B.13](https://www.nasdaq.com/docs/2026/02/10/260119_Exchange_and_Clearing_Rules_Chapter_B_%28joint%29_blackline.pdf)

### Inferences
- If the daily options kept the weekly rule (15:00–16:00 CET VWAP, trading to 16:00), OMXS30 adds a third underlying on Mondays, Wednesdays and Fridays alongside CAC 40 and AEX. The window is 14:00–15:00 UK and ends at the same moment as the AEX (14:30–15:00 UK) and CAC (14:40–15:00 UK) windows, so all three run at once at the end. An engine must handle them in parallel, not one after another. This is the strongest "more trades per day" candidate found.
- Because the fix is a VWAP, the engine would need live constituent trades and volumes (30 stocks) to compute the fixed part. Index prints alone are not enough, so it needs a Nordic equities feed, not just the index.
- The monthly OMXS30 full-day fix means that at 15:00 CET about three-quarters of a typical day's volume (by time, more by volume share) may already be fixed. Monthly expiries happen only once a month, though.

### Gaps
- **Critical:** the settlement (Fix) rule for OMXS30 Daily Options after 14 Sep 2026 was not retrieved. Exchange Notice 175/26 and the post-September Chapter B were not accessible (old Chapter B URLs redirected). Confirm before building: is it still 15:00–16:00 CET VWAP, and does Final Time for Trading remain 16:00 CET?
- Whether the closing auction trades count in the monthly full-day VWAP (the rules include "Automatch" trades during the session) was not confirmed.
- No OMXS30 option volume or open interest figures were found (the Nasdaq Nordic statistics pages timed out).
- IBKR availability of OMXH25, OMXC25 and OMXO20 options was not checked.

## Q3. HKEX: Hang Seng Index options (weekly and monthly)

### Takeaway
HSI options (weekly, expiring the last business day of each week, and monthly) settle on the average of HSI snapshots every 5 minutes through the whole SEHK continuous session plus the close. The expiring contract trades until 16:00 HKT, so roughly 55 of 66 snapshots are fixed by 15:00 HKT while trading continues. HKEX publishes an "Indicative Average Price (IAP)", and IBKR carries an "HSI Estimated Average Settlement Price" index. The product is reachable through IBKR, but the window falls in the UK night.

### Cited Findings
- Weekly HSI options Final Settlement Price: "The average of quotations taken at (i) five (5) minute intervals from five (5) minutes after the start of, and up to five (5) minutes before the end of, the Continuous Trading Session of SEHK; and (ii) the close of trading on SEHK on the Expiry Day." Expiry Day is "The Last Trading Day of the Contract Week"; the expiring contract closes at 4:00 pm. Normal T-session hours are 9:15–12:00 and 13:00–16:30. — [HKEX Weekly HSI Options page](https://www.hkex.com.hk/Products/Listed-Derivatives/Equity-Index/Hang-Seng-Index-(HSI)/Weekly-Hang-Seng-Index-Options?sc_lang=en)
- Weekly index options "expire on the last business day of every week" — [HKEX Weekly HSI Options page](https://www.hkex.com.hk/Products/Listed-Derivatives/Equity-Index/Hang-Seng-Index-(HSI)/Weekly-Hang-Seng-Index-Options?sc_lang=en)
- Optiver (14 Oct 2024):
  - The current method is "a Full-Day Time-Weighted Average Price (TWAP) approach" with 66 prints.
  - By 3 p.m. HKT "55 of the 66 price snapshots used to calculate the final settlement price have already been captured".
  - "an average of 7,000-8,000 Hang Seng Weekly Index Options contracts traded electronically on expiry day" (Jan 2021–Sep 2024), about 30% below the previous day's ~11,000.
  - Optiver proposed moving to a last-5-minute TWAP.
  - Source: [Optiver](https://www.optiver.com/insights/markets/improving-settlement-for-hong-kongs-weekly-index-options/)
- From January 2026 HKEX "will only publish Final Settlement Price ('FSP'), Official Settlement Price ('OSP') and Indicative Average Price ('IAP') in the new Web Corner" — [HKEX notice PT/OEC/001/2026](https://www.hkex.com.hk/-/media/HKEX-Market/Services/Circulars-and-Notices/Participant-and-Members-Circulars/HKFE/2026/PT_OEC_001_2026.pdf)
- No 2026 change to the averaging method was found. The 2026 changes found concern strike intervals for weekly index options (planned 27 July 2026) and where prices are published — [HKEX 2026 market communication](https://www.hkex.com.hk/News/Market-Communications/2026/2606252news?sc_lang=en)
- IBKR API (2026-12-15):
  - HSI options on HKFE list weekly expiries on 18 Dec (Fri) and 24 Dec (Thu, before the Christmas holiday) and the monthly on 30 Dec.
  - IBKR also lists index "HSI-EAS: Hang Seng Stock Index Estimated Average Settlement Price" (and HSIESG-EAS).
- IBKR market data: "Hong Kong Derivatives (Fut & Opt) Level I | HKD 25.00 | HKD 25.00" (non-pro and pro) on IBKR's IBIS regional table — [IBKR IBIS market data](https://www.interactivebrokers.com/ibis/marketData.php)

### Inferences
- HSI is the closest structural match to Deribit's averaging (time-weighted, many prints), but with a much longer window. A large fixed share builds up through the day, and trading continues until 16:00 HKT, when about 65 of 66 values are known. The one remaining unknown is the SEHK close (closing auction). This "fixed share" edge may be competed away more than CAC's because IAP and EAS are published.
- UK timing: HK 09:30–16:00 is 01:30–08:00 GMT in winter, so this needs unattended overnight running. It is one expiry per week (usually Friday), plus the monthly on the second-last business day.
- Expiry-day liquidity of 7–8k weekly contracts is meaningful but small next to OESX.

### Gaps
- The exact snapshot count is unclear. Optiver says 66; a count from the HKEX wording (09:35–11:55 and 13:05–15:55 every 5 minutes, plus the close) gives about 65. The HKEX contract rules should be checked.
- Monthly HSI option settlement wording was not fetched separately; it is presumed identical.
- Contract multiplier and UK-retail KID status for HKFE options were not verified.
- How often HKEX updates the IAP intraday was not found.

## Q4. Other averaging products: MEFF IBEX 35, TAIFEX TAIEX, Euronext BEL 20 / OBX, GPW WIG20, ATHEX

### Takeaway
- MEFF IBEX 35 monthly options average 16:15–16:45 CET at one value per minute, but IBEX weeklies settle on the official close, and IBKR shows no IBEX options.
- TAIFEX TAIEX options (weekly on Wednesday and Friday, and monthly) average the last 30 minutes before the close (13:00–13:30 Taipei) and trade through it. They are not found on IBKR.
- Euronext BEL 20 copies the CAC rule (15:40–16:00) but is monthly only. Euronext OBX uses an expiration-day VWAP, monthly only.
- GPW WIG20 uses a trimmed mean of the last hour plus the close, monthly only, and is not on IBKR.
- ATHEX moved to a 13:45–14:00 call auction for its futures; this is not a clean average.

### Cited Findings
- MEFF IBEX 35:
  - Options expire on the "Third Friday of the month of maturity or the Friday of the weekly expiration" — [MEFF Options on IBEX 35](https://www.meff.es/ing/Financial-Derivatives/Options-on-IBEX-35)
  - Monthly IBEX 35 options settle on "The Arithmetic Average of the IBEX 35® index between 16:15 and 16:45 on the expiration date". "IBEX 35 weekly Options … Friday expiry, official closing price, 4 Weekly, including third week of the month." — [MEFF circular C-EX-DF-2023-05 (2023)](https://www.meff.es/docs/ing/normativa/circulares/2023/C-EX-DF-2023-05-MEFF-listed-contracts.pdf) (older document; quoted via search extract)
  - "Arithmetic average index value between 16:15 and 16:45 hours on the Expiration Date, taking a value per minute" — [MEFF Futures on IBEX 35](https://www.meff.es/ing/Financial-Derivatives/Futures-on-IBEX35)
  - The Spanish circular has the same average for IBEX 35 and Mini IBEX 35. Micro IBEX 35 uses it only when expiry coincides with the standard monthly, otherwise the index close. — [MEFF circular C-EX-DF-2023-05 (ES)](https://www.meff.es/docs/esp/normativa/circulares/2023/C-EX-DF-2023-05-Contratos-listados-en-MEFF.pdf)
  - IBKR API (2026-12-15): IBEX35 on MEFFRV shows security types IND, BAG, FUT, IOPT and WAR, with **no OPT**.
- TAIFEX TAIEX options (TXO):
  - Settlement: "The average price of the underlying index disclosed within the last 30 minutes prior to the close of trading" on the final settlement day.
  - Weekly expiries: "the second Wednesday / Friday following its listing day".
  - Expiring-contract hours: "08:45 AM - 1:30 PM on the last trading day for the expired contract".
  - Night session: "no after-hours trading session on the last trading day".
  - Multiplier NTD 50.
  - Source: [TAIFEX TXO specs](https://www.taifex.com.tw/enl/eng2/tXO)
  - The formula page describes a "simple arithmetic mean" of index values from 1:00 to 1:25 p.m. plus the last index value — [TAIFEX formula](https://www.taifex.com.tw/enl/eng5/formulaIndex). The final settlement price is published at 14:00 — [TAIFEX delivery](https://www.taifex.com.tw/enl/eng5/delivery).
  - IBKR API: a search for "TAIEX" returns only TWSE-listed ETFs, no TAIFEX options.
- Euronext BEL 20 options:
  - EDSP: "Price determined on the Last Trading Day as the average of all BEL20 index values calculated and disseminated between, and including, 15:40 and 16:00 CET."
  - "Trading ceases at 16:00 CET on the third Friday of the expiry month."
  - Expiries: "1, 2, 3 monthly; 6, 9 months quarterly". EUR 10 per point.
  - Source: [Euronext BEL 20 options spec](https://live.euronext.com/en/resources/contracts-specifications/index-options-bel-20)
  - IBKR API: searches for "BEL20" and "BEL 20 index" returned nothing.
- Euronext OBX (Oslo) options:
  - Last trading day is the third Friday.
  - The EDSP is a volume-weighted average of automatically matched trades in the index stocks on Euronext Oslo Børs on the expiration date, corrected for cancelled trades.
  - Exercise is possible until 19:45 CET.
  - Source: [Euronext OBX options spec](https://live.euronext.com/en/product/index-options/OBX-DOSL/contract-specification)
  - Listed maturities run 1–24 months, with no weeklies — [Euronext Oslo expiry months 2024](https://live.euronext.com/sites/default/files/documentation/contract-specifications/Expiry%20Months%20listed%20per%20contract%20Oslo%202024-06-12.pdf)
  - IBKR API: OBX appears only as an index (IND) on OSE.
- GPW WIG20 options:
  - "The settlement price is determined on the expiry date as the arithmetic mean of all WIG20 index values from the last hour of continuous trading and its value at the session close, having rejected 5 top and 5 bottom index values."
  - Expiry: "Three nearest calendar months + three subsequent months of the March[…] cycle", on the third Friday. "Last trading day: Expiry date". PLN 10 per point.
  - Source: [GPW WIG20 options standard, 06.2026](https://www.gpw.pl/pub/GPW/files/PDF/standardy_en/WATS/Standard_specification_WIG20_options_WATS_06.2026.pdf)
  - IBKR API: WIG20 search returns only WSE-listed ETFs.
- ATHEX (FTSE/ATHEX Large Cap):
  - Futures Final Settlement Price is "the underlying Index price on Expiration Day, as this price results from Method 2 trading (Call Auction) in the ATHEX Securities Market during the time period from 13:45 to 14:00" — [ATHEX Resolution 10 (Dec 2023)](https://athexgroup.gr/sites/default/files/2024-05/14122023%20RESOLUTION%2010%20ATHEX%20as%20of%2018122023.pdf)
  - The 2022 options resolution refers to a weighted average of trades over the last twenty minutes for some constituents — [ATHEX Resolution 13 (2022)](https://athexgroup.gr/sites/default/files/2024-05/24112022%20RESOLUTION%2013%20ATHEX%20valid%20as%20of%2012122022.pdf)

### Inferences
- If MEFF IBEX options become reachable, only the monthly (third Friday) averages, from 15:15 to 15:45 UK. Weeklies settle on the close and do not fit.
- TAIEX weeklies would add two expiries per week with a 30-minute time-average (05:00–05:30 UK in winter), but IBKR does not appear to give access.
- BEL 20 is a mechanical twin of CAC (same window, same 16:00 stop) but monthly only and, as far as can be told, thinly traded and not on IBKR.

### Gaps
- Whether MEFF expiring monthly IBEX options trade through 16:15–16:45 (close of trading on expiry) was not confirmed.
- MEFF and BEL 20 liquidity figures were not retrieved (BME's 2025 derivatives report exists but was not read).
- Foreign retail access to TAIFEX (Taiwan foreign-investor registration) was not researched.
- Euronext Lisbon (PSI) index options, if any, were not checked.
- The current ATHEX options settlement wording, and whether trading continues during the auction, were not confirmed.

## Q5. Products that do NOT average on expiry (excluded): DAX, SMI, FTSE MIB, FTSE 100, SPX/XSP, ASX, Nikkei, KOSPI, Nifty

### Takeaway
Most large index option markets with dailies or weeklies settle on a single auction or closing value: open, intraday auction or close. In most of them the expiring option stops trading at or before the auction. These do not offer a partly known settlement while trading, so they do not fit the window strategy.

### Cited Findings
- DAX: ODAX references the Xetra intraday auction starting 13:00 CET; ODAP (daily) uses the 17:30 closing auction — [Eurex DAX options](https://www.eurex.com/ex-en/markets/idx/dax/DAX-Options-139884); [Eurex Daily Options](https://eurexchange.com/ex-en/markets/idx/daily-opt)
- SMIM (and by extension probably SMI): "based on SIX Swiss Exchange opening prices of the respective index component shares" — [Eurex SMIM options](https://www.eurex.com/ex-en/markets/idx/country/six/SMIM-Options-69740)
- FTSE MIB (Euronext Derivatives Milan):
  - MIBO final settlement is the FTSE MIB value computed from each constituent's opening auction price on the last trading day — [Borsa Italiana MIBO](https://borsaitaliana.it/derivati/specifichecontrattuali/mibo.en.htm)
  - Weekly MIBO trading ends at 9:05 on expiry day — [Borsa Italiana Avviso n. 47603, 17 Sep 2026](https://www.dirittobancario.it/wp-content/uploads/2026/09/Avviso-Borsa-Italiana-17-settembre-2026-n.-47603.pdf)
  - FTSE MIB daily options expire at 17:30 CET — [Euronext](https://www.euronext.com/en/media/16206/download)
- FTSE 100 (ICE Futures Europe):
  - The EDSP comes from the LSE intraday auction; ICE gives the EDSP period as 10:10–10:15 London — [ICE designated settlement periods](https://www.ice.com/publicdocs/futures/Designated_Settlement_Periods_Volume_Thresholds.pdf)
  - The LSE says uncrossing is from 10:15 plus a random start of up to 30 s — [LSE EDSP auction](https://www.londonstockexchange.com/en/resources/markets-products/rules-and-regulations/exchange-delivery-settlement-price-intraday)
  - Mini FTSE 100 daily options settle on the closing auction (16:28–16:30) — [ICE Mini FTSE 100 daily options](https://status.ice.com/products/83049149)
- Cboe SPX/XSP:
  - P.M.-settled options' "exercise settlement value [is] derived from the closing prices on the expiration date". AM-settled options use the SOQ "calculated … using the trading day's official opening trade prices" — [Cboe SOQ document](https://cdn.cboe.com/api/global/us_indices/governance/SOQ-Settlement-of-Standard-AM-Settled-Index-Futures-and-Options.pdf)
  - New SPXO AM-settled weeklies settle to the SPX opening settlement price (SET), with a stated effective trade date of 9 Nov 2026, subject to review — [Cboe notice](https://www.cboe.com/notices/content/?id=61537)
- ASX:
  - XJO index options settle against the Opening Price Index Calculation (OPIC) on expiry morning; weeklies expire on Thursdays — [ASX options contract specifications](https://www.asx.com.au/markets/trade-our-derivatives-market/overview/equity-derivatives/options-contract-specifications)
  - New short-dated XJD options settle on the index close (T+1) — [ASX short-dated index options FAQ](https://www.asx.com.au/content/dam/asx/investors/investment-options/options/short-dated-index-options-faqs.pdf)
- KOSPI 200: KRX lists the options as cash settled. The Eurex/KRX link daily product's final settlement equals the KRX daily settlement price, with trading to 21:00 CET — [KRX KOSPI 200 options](https://global.krx.co.kr/contents/GLB/02/0201/0201040202/GLB0201040202.jsp); [Eurex KRX link factsheet](https://eurex.com/resource/blob/2703192/e517ad23a32b441a2f345dcb188de871/data/factsheet-eurex-KRX-link-products.pdf)
- Nikkei 225 (OSE): weekly options get their own final settlement prices (SQ) on JPX's final settlement page — [JPX Final Settlement Prices](https://www.jpx.co.jp/english/markets/derivatives/special-quotation/index.html)
- NSE Nifty 50: weekly options now expire on Tuesdays (moved from Thursday on 1 Sep 2025) — [NSE Nifty 50 derivatives](https://www.nseindia.com/static/products-services/equity-derivatives-nifty50)

### Inferences
- NSE India may be an exception worth noting: some sources describe expiry settlement as an average or VWAP over the last 30 minutes. Access for a UK-resident retail client is very unlikely in any case, so it was not pursued.

### Gaps
- Not verified from primary sources:
  - The KOSPI 200 options final settlement rule (believed to be the closing index on the last trading day).
  - The Nikkei 225 SQ method (believed to use constituent opening prices on the day after the last trading day).
  - The current NSE settlement rule. Sources conflict between an average of the last 30 minutes, a 30-minute VWAP, and "closing price" (older Bank Nifty spec — [NSE spec](https://www.nseindia.com/products-services/equity-derivatives-bank-nifty-option-contract-specification-weekly)).
- Not researched: XSP settlement beyond "P.M.-settled" (seen only in a search extract of a Cboe rule filing), and foreign retail eligibility for NSE F&O.

## Q6. Reachability through IBKR for a UK-resident retail client (KIDs/CCI, permissions, market data)

### Takeaway
On IBKR's product list, OESX (Eurex), OMXS30 including the new daily options (Nasdaq "OMS") and HSI options (HKFE) are all present. IBEX 35, BEL 20, OBX, TAIEX and WIG20 options appear absent. For UK retail, IBKR blocks a PRIIP (options and futures included) when no KID exists. The UK replaced PRIIPs KIDs with the CCI regime on 6 April 2026, with a transition to June 2027 during which KIDs remain usable. Whether each contract is tradeable must be checked contract by contract in IBKR's KID landing page or order ticket. Market data: HK derivatives cost about HKD 25/month. Eurex and Nordic derivatives monthly prices were not found (snapshots USD 0.03 each). The project already found that Eurex shows delayed data only without a subscription.

### Cited Findings
- IBKR: PRIIPs covers "ETFs, options, futures, Contract for Difference (CFDs), and structured products". IBKR is "required to block trading in a PRIIP if a KID is not available", and the UK FCA has equivalent requirements for UK residents. An English KID lets all EEA and UK retail clients trade. KID rules do not apply to professional clients. — [IBKR PRIIPs FAQ (UK site)](https://www.interactivebrokers.co.uk/support/faq/content/priips-regulation-1136192471)
- The UK CCI regime "took effect on 6 April 2026", and the CCI Product Summary "replaces the key information document". "There is a transitional period until 7 June 2027", during which firms "may choose to produce a CCI Product Summary or continue to produce a UCITS KIID or PRIIPs KID". The article mentions "Other complex products, such as derivatives" in the CCI context without saying whether exchange-traded options are in scope. — [K&L Gates, 4 Sep 2026](https://www.klgates.com/thought-leadership/UK-Retail-Product-Disclosure-Regime-for-Consumer-Composite-Investments-From-UCITS-KIIDs-and-PRIIPs-KIDs-to-CCI-Product-Summaries-9-4-2026). Travers Smith gives the end of transition as 8 June 2027 instead — [Travers Smith](https://www.traverssmith.com/knowledge/knowledge-container/new-fca-retail-disclosure-regime/)
- IBKR API (2026-12-15):
  - ESTX50 options on EUREX (OESX, OEXP).
  - OMXS30 options on OMS (OMXS30 monthly, YXS30 daily).
  - HSI options on HKFE (weekly and monthly), plus the HSI-EAS index.
  - IBEX35 on MEFFRV without OPT.
  - OBX on OSE as an index only.
  - No results for BEL 20.
  - TAIEX and WIG20 only as cash ETFs.
- IBKR snapshot pricing lists "Eurex Core | Limited to Non-Professional subscribers | $0.03" and "Nordic Derivatives | $0.03" per snapshot — [IBKR snapshot market data](https://ibkb.interactivebrokers.com/es/node/2830). "Hong Kong Derivatives (Fut & Opt) Level I | HKD 25.00" monthly — [IBKR IBIS market data](https://www.interactivebrokers.com/ibis/marketData.php)
- Project context (this repo's EURONEXT.md):
  - A UK cash account at IBKR can only buy options, and the strategy is buy-only.
  - A read-only probe found that EURO STOXX 50 lists daily OEXP and weekly OESX, with "delayed data only without a Eurex subscription".
  - Euronext options are tradable from a UK retail IBKR account, which shows that exchange-provided KIDs suffice for Euronext.

### Inferences
- The practical shortlist for a UK retail cash account is:
  1. OMXS30 daily options (Mon/Wed/Fri). Needs a Nordic derivatives data subscription plus constituent trade data to compute the VWAP fix. The Nordic equities feed may carry a non-professional exchange fee, which needs checking.
  2. OESX Friday weeklies. Needs a Eurex data subscription.
  3. HSI weeklies. HKD 25/month data, overnight UK hours.
- A buy-only cash account can use all three. The strategy's buy decisions carry over directly.
- UK retail tradeability of each specific product (KID present in English) should be confirmed in IBKR before spending effort. The IBKR API only shows that the contracts exist, not that the account is permitted to trade them.

### Gaps
- Not found: the monthly non-professional prices and exact subscription names for Eurex options data ("Eurex Core" and similar) and "Nordic Derivatives" on IBKR UK (IBKR's pricing page returned 403).
- Not checked: whether Nasdaq Nordic, Eurex and HKFE publish English KIDs/CCI summaries for these options and whether IBKR UK shows them as tradable for a retail cash account. This needs a check in the IBKR order ticket or KID landing page.
- Not established: whether exchange-traded options fall inside the UK CCI regime after 6 April 2026, and therefore whether a KID or product summary is still needed for UK retail.
