# Euronext half trading days and the year-end calendar: CAC 40 and AEX index options and futures

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Scope: 24 December 2026, 31 December 2026 and the first trading days of January 2027.
Researched 15 December 2026, 01:15 to 01:40 UTC. Facts only, no trading advice.
Every source is a Euronext document or Euronext's own live reference data. No secondary source is relied on.
All times are CET (UK time = CET minus 1 hour). Source keys such as [S3] are listed at the end.

Status tags:
- **[V]** verified in an official document (quoted or cited)
- **[D]** read from Euronext live reference data on 15 December 2026
- **[R]** follows from the published rules, but cannot be observed yet
- **[?]** not confirmed

## Short answers

| # | Question | Answer |
|---|---|---|
| 1 | Calendar | 24 Dec and 31 Dec 2026 are half trading days in Amsterdam and Paris. 25 Dec 2026 and 1 Jan 2027 are closed. 28, 29 and 30 Dec are full days. Monday 4 Jan 2027 is the first trading day of 2027. **[V]** |
| 2 | Half-day hours | Index options (all AEX and CAC 40 classes): order book 09:01 to **13:55**. Index futures: 08:00 to **14:00**, no evening session. The 14:05 time belongs to the cash market, not to these derivatives. **[V]** |
| 3 | EDSP on a half day | There is none. Euronext schedules **no expiries on half trading days**, so no half-day EDSP rule exists. Contracts that would have expired on 24 or 31 Dec expire on Wed 23 Dec and Wed 30 Dec, at 16:00 with the normal EDSP window. **[V] + [D]** |
| 4 | Daily options on the half days | No daily expiry on 24 Dec or 31 Dec. No daily option is issued on a day when a weekly, monthly or End-of-Month option expires. Classes run A1 to A30 and P1 to P30 only: **A31 and P31 do not exist**. **[V] + [D]**, final listing check only possible on 23 and 30 Dec **[R]** |
| 5 | Monthly expiry 18 Dec 2026 | FCE, PXA, FTI and AEX December contracts all show last trading date 18/12/2026. Same EDSP rule. January 2027 (last trading date 15/01/2027) is the nearest maturity from 16:00 on 18 Dec. **[D] + [V]** |
| 6 | Changes for early 2027 | Nothing found that changes hours, EDSP method or tick sizes of these contracts in January 2027. A 3 ms speed bump (PLP) is scheduled for Paris index options on 2 June 2027 and Amsterdam index options on 6 September 2027. **[V]** |

Two points differ from the brief:
- The early close is 13:55 (index options) and 14:00 (index futures), not 14:05.
- Daily classes are A1 to A30 and P1 to P30, not up to 31. Fifth-Friday weekly option classes (AX5, 5PX) do not exist either. End-of-Month classes AEOM and PEOM do exist.

## 1. Calendar

2026 calendar, columns Amsterdam and Paris [S1] **[V]**:

| Date | Amsterdam | Paris |
|---|---|---|
| Mon 21 to Wed 23 Dec 2026 | Full Trading Day | Full Trading Day |
| Thu 24 Dec 2026 | Half Trading Day | Half Trading Day |
| Fri 25 Dec 2026 (Christmas) | Closed | Closed |
| Mon 28 Dec 2026 | Full Trading Day | Full Trading Day |
| Mon 28 to Wed 30 Dec 2026 | Full Trading Day | Full Trading Day |
| Thu 31 Dec 2026 | Half Trading Day | Half Trading Day |

On 24 and 31 Dec 2026, Milan and Oslo are closed. On 28 Dec, Dublin is closed.

2027 calendar (Info-Flash "ERRATUM - 2027 Holiday Calendar", 8 December 2026, amending 19 November 2026) [S2] **[V]**:
- "The Euronext Cash Markets and the Euronext Derivatives Markets will be open Monday to Friday throughout 2027, except on the specific days in the table below marked as "Closed"".
- Friday 1 January 2027 (New Year's Day): Closed on every market.
- Next entry is Wednesday 6 January 2027 (Epiphany): Full Trading Day in Amsterdam and Paris (only Athens is closed).
- So Monday 4 January 2027 is a normal full day and the first trading day of 2027. The next Amsterdam and Paris closures are 26 and 29 March 2027.
- Friday 24 Dec 2027 and Friday 31 Dec 2027 are half trading days in Amsterdam and Paris.

Clearing [S19] **[V]**: Euronext Clearing is closed on 25 December 2026 and 1 January 2027. It is open on 24, 28, 29, 30 and 31 December 2026.

## 2. Trading hours on a half trading day

Euronext's own pointer for the 2026 year-end [S1] [S4] **[V]**:
> "Derivatives markets: See Derivatives markets trading hours, column "Half trading day""

That document is "Euronext derivatives - Trading Hours", effective date 19 October 2026 [S3] **[V]**:

| Contract | Code | Normal day, order book | Half trading day, order book | Half day, Large-in-Scale | Expiry day (expiring contract only) |
|---|---|---|---|---|---|
| AEX index future (also Mini, Weeklies) | FTI, MFA, _FT | 08:00 to 22:00 | 08:00 to 14:00 | 07:30 to 14:00 | 08:00 to 16:00 |
| CAC 40 index future (also Mini, Weeklies) | FCE, MFC, _FC | 08:00 to 22:00 | 08:00 to 14:00 | 07:30 to 14:00 | 08:00 to 16:00 |
| AEX index options: monthly, Mini, Weekly, Daily, End of Month | AEX, MOA, AX_, A_, AEOM | 09:01 to 17:30 | 09:01 to 13:55 | 07:30 to 14:00 | 09:01 to 16:00 |
| CAC 40 index options: monthly, Weekly, Daily, End of Month | PXA, _PX, JO.P_, PEOM | 09:01 to 17:30 | 09:01 to 13:55 | 07:30 to 14:00 | 09:01 to 16:00 |

- The half-day column is headed "Half trading day (no expiries on half trading days)". No contract expires that day, so the question of when the expiring contract stops does not arise: every series simply stops at 13:55 (options) or 14:00 (futures).
- Index hours are identical in the previous version of the document (effective 2 February 2026) [S3].

Cash market on 24 and 31 December 2026 (the shares behind both indices) [S5] **[V]**:
- Groups "Equities AEX" (J0) and "Equities CAC40 - Group 1 / Group 2" (F1, F2): opening auction 09:00, continuous trading 09:00 to 13:55, closing auction uncrossing "14:00 Random" (between 14:00:00 and 14:00:30), Trading At Last 14:00 to 14:05, closing price calculation time 14:20.

## 3. EDSP on a half trading day

**There is no half-day EDSP rule, because nothing expires on a half trading day.**

Exact wording found:
> "Half trading day (no expiries on half trading days)"
Column header of "Euronext derivatives - Trading Hours", effective 19 October 2026 [S3] **[V]**. The header covers every index future and index option row, including the Daily, Weekly and End of Month rows.

Precedent with the same weekday layout (24 and 31 Dec on Thursdays), Euronext notice of 24 November 2020 [S10] **[V]**:
> "On Thursday 24 December 2020 and Thursday 31 December 2020 no AEX-Index® daily option will expire."

Its table adds for the half days: "Equity, ETF and Index Options will close at 13:55 CET. No AEX-Index® Daily Option expiration." and "Commodity and Index Futures will close at 14:00 CET."

What happens to the affected expiries this year, from Euronext live reference data [S7] **[D]**:

| Contract | Normal rule would give | Listed last trading date = expiration date |
|---|---|---|
| Weekly options, 4th Friday of December: AX4, 4PX ("Week 52 2026") | Fri 25 Dec is closed, preceding business day is Thu 24 Dec | **23/12/2026** |
| Weekly futures, 4th Friday of December: 4FT, 4FC | same | **23/12/2026** |
| End-of-Month options, December: AEOM, PEOM | last business day of the month is Thu 31 Dec | **30/12/2026** |
| Weekly futures, 1st Friday of January ("Jan 2027"): 1FT, 1FC | Fri 1 Jan is closed, preceding business day is Thu 31 Dec | **30/12/2026** |

So each expiry moved to the last full trading day before the half day. On 23 and 30 December the session is a normal full day, and the contract specifications apply unchanged [S6] **[V]**:
- CAC 40 (FCE, PXA, weekly, daily, End of Month): "Price determined on the Last Trading Day. Euronext calculates the settlement index as the arithmetic mean of all index values calculated and disseminated between 15:40 and 16:00 CET/CEST, rounded to two decimal places. Such settlement index is taken, and rounded to one decimal place, to produce the closing settlement price".
- AEX (FTI, AEX, weekly, daily, End of Month): "Price determined on the Last Trading Day as the average of the AEX-index values calculated and disseminated at one minute intervals between, and including, 15:30 and 16:00 CET/CEST. The EDSP value is rounded to two decimal places."
- Trading in the expiring contract "ceases at 16:00 CET/CEST".

Number of values: unchanged, because the normal window is used (81 for the CAC 40 and 31 for the AEX, per the already verified normal-day rule).

Documents checked that contain no half-day EDSP clause: all contract specifications in [S6], the Trading Procedures effective 10 December 2026 and Annexe One of 5 November 2026 [S12], and the two EDSP "special market circumstances" notices [S11]. Those notices are the only place where an EDSP with fewer values is described, and only for market disruptions.

The specification text itself does not mention the half-day exception. The End of Month specification still reads "Trading ceases at 16:00 CET/CEST on the last business day of the month", and the weekly one "the Last Trading Day shall normally be the last business day preceding this Friday" [S6]. The exception shows only in the trading-hours header and in the listed dates.

## 4. Daily options, and which option expires on which day

Rules [S6] **[V]** (specifications last updated 1 December 2026):
- Classes: "A1 expires on the 1st, A2 on the 2nd, and so on up to A30 on the 30th" and the same for P1 to P30.
- "Daily options expire on each business day of the month on which no other AEX-index option expires." (CAC 40: "... no other CAC-index option expires.")
- "Each daily expiry is available for trading from the business day preceding its expiry day."
- Weekly options: "expire on the first (AX1), second (AX2) and fourth (AX4) Friday of each month. No weekly option expires on the third Friday, which is reserved for the monthly expiry." (CAC 40: 1PX, 2PX, 4PX.)
- Weekly options are "available for trading from the Friday two weeks before its expiry date. If that Friday is not a business day, trading starts on the preceding business day."
- End of Month options (AEOM, PEOM): "1, 2, 3 monthly. End of Month options expire on the last business day of each month."

Supporting statements **[V]**:
- "End-of-Month contracts will replace any contract expiring on the last trading day of each month. This means that for any daily or weekly expiring contract, these will not be made available on this day." (Euronext, 9 December 2025) [S8]
- "We do not issue daily options for the expiry dates of weekly and monthly options." and "Calendar days that represent a day on a weekend, bank holiday, or are covered by a weekly or monthly option will not be activated for that month." (Euronext, 16 April 2024) [S9]

Live site on 15 December 2026 [S7] [S22] **[D]**:
- Class pages A31-DAMS, P31-DPAR, AX5-DAMS and 5PX-DPAR return "404 - Instrument not found". A24, A30, P24 and P30 exist.
- Only three daily series are visible: 14 Dec (expired), 15 Dec, and 16 Dec (listed on the 15th). This matches listing one business day ahead.
- So a series for 24 Dec cannot be seen or ruled out directly today. The answer for 24 Dec rests on the "no expiries on half trading days" header, the moved weekly and End-of-Month dates, and the 2020 precedent.
- A daily for the 31st cannot exist at all, since there is no class 31.

Why no class 31 is needed (my reasoning, not a Euronext statement): the 31st is always the last calendar day of its month. If it is a full business day, the End-of-Month option expires then. On 31 December it is a half day.

### Expiry calendar, 14 December 2026 to 29 January 2027

| Date | Session | Index option expiring (AEX / CAC 40) | Index future expiring | Status |
|---|---|---|---|---|
| Mon 14 Dec | full | daily A14 / P14 | | **[D]** |
| Tue 15 Dec | full | daily A15 / P15 | | **[D]** |
| Wed 16 Dec | full | daily A16 / P16 | | **[D]** series listed 15 Dec |
| Thu 17 Dec | full | daily A17 / P17 | | **[R]** |
| Fri 18 Dec | full | monthly AEX, MOA / PXA | FTI, MFA / FCE, MFC | **[D]** 18/12/2026 |
| Mon 21 Dec | full | daily A21 / P21 | | **[R]** |
| Tue 22 Dec | full | daily A22 / P22 | | **[R]** |
| Wed 23 Dec | full | weekly AX4 / 4PX | weekly 4FT / 4FC | **[D]** 23/12/2026 |
| Thu 24 Dec | **half** | none | none | **[V]** |
| Fri 25 Dec | closed | | | **[V]** |
| Mon 28 Dec | full | daily A28 / P28 | | **[R]** |
| Tue 29 Dec | full | daily A29 / P29 | | **[R]** |
| Wed 30 Dec | full | End of Month AEOM / PEOM | weekly 1FT / 1FC | **[D]** 30/12/2026 |
| Thu 31 Dec | **half** | none | none | **[V]** |
| Fri 1 Jan | closed | | | **[V]** |
| Mon 4 Jan | full | daily A4 / P4 | | **[R]** |
| Tue 5 to Thu 7 Jan | full | daily A5, A6, A7 / P5, P6, P7 | | **[R]** |
| Fri 8 Jan | full | weekly AX2 / 2PX | weekly 2FT / 2FC | futures **[D]** 08/01/2027, options **[R]** |
| Mon 11 to Thu 14 Jan | full | daily A11 to A14 / P11 to P14 | | **[R]** |
| Fri 15 Jan | full | monthly AEX / PXA | FTI / FCE | **[D]** 15/01/2027 |
| Fri 22 Jan | full | weekly AX4 / 4PX | weekly 4FT / 4FC | **[R]** |
| Fri 29 Jan | full | End of Month AEOM / PEOM | weekly 5FT / 5FC | options **[D]** 29/01/2027, futures **[R]** (not listed yet) |

No 2026-specific notice about year-end listing changes for derivatives was found in public sources. See the list of open points below.

## 5. Monthly expiry, Friday 18 December 2026

Listed last trading date = expiration date [S7] **[D]**:

| Contract | Dec 2026 | Jan 2027 | Feb 2027 | Mar 2027 |
|---|---|---|---|---|
| CAC 40 future FCE (and Mini MFC) | 18/12/2026 | 15/01/2027 | 19/02/2027 | 19/03/2027 |
| CAC 40 monthly options PXA | 18/12/2026 | 15/01/2027 | 19/02/2027 | 19/03/2027 |
| AEX future FTI (and Mini MFA) | 18/12/2026 | 15/01/2027 | 19/02/2027 | 19/03/2027 |
| AEX monthly options AEX (and Mini MOA) | 18/12/2026 | 15/01/2027 | 19/02/2027 | 19/03/2027 |

Specifications [S6] **[V]**:
- Last trading day, futures: "Trading ceases at 16:00 CET/CEST on the third Friday of the delivery month. In the event that the third Friday is not a business day, the Last Trading Day shall normally be the last business day preceding the third Friday." The monthly options text is the same, with "expiry month" in place of "delivery month".
- EDSP: the normal rule quoted in section 3. Settlement day: "First business day after the Last Trading Day". Options: "Exercise until 19:45 CET/CEST on Last Trading Day only".
- 18 December is a full trading day, and no daily or weekly option expires on the third Friday.

Front month:
- The December contracts stop at 16:00 on 18 December. From then the nearest listed maturity is January 2027, which is already trading **[D]**.
- Other maturities keep normal hours that day: futures to 22:00, options to 17:30 [S3].
- "New expiry months are available for trading on the first business day after the expiry of a maturity" [S6], so on Monday 21 December 2026.
- Snapshot from Euronext live, session of 14 December 2026, FCE: December day volume 120,392 and open interest 194,296; January day volume 88,732 and open interest 23,382 **[D]**.

After an expiry, the provisional EDSP is published "as soon as reasonably practicable after the cessation of the EDSP settlement period" and becomes final 30 minutes after publication [S11] **[V]**.

## 6. Announced or recent changes relevant to early 2027

Passive Liquidity Protection (PLP), a speed bump **[V]**:
- Trading Procedures published 2 December 2026, effective 10 December 2026, new rule 3.2.13: "For the contracts for which PLP is enabled, any Aggressive Order entering the Central Order Book shall be subject to a time delay before being processed by the matching engine." [S12]
- "On Optiq, Passive Liquidity Protection (PLP) will be enabled for all Option contracts on the Index and Equity Derivatives segments. PLP is being rolled out gradually." [S13]
- "For contracts where PLP is enabled, aggressive quotes are rejected." It applies to order book orders only. [S13]
- Scheduled activation, delay 3 milliseconds in every row [S13]:

| Activation date | Scope |
|---|---|
| 10 December 2026 | Brussels and Lisbon equity options and index options |
| 27 January 2027 | Milan and Oslo equity options |
| 24 February 2027 | Paris equity and ETF options |
| 30 March 2027 | Milan and Oslo index options |
| 29 April 2027 | Amsterdam equity and ETF options |
| **2 June 2027** | **Paris index options** (CAC 40 options) |
| **6 September 2027** | **Amsterdam index options** (AEX options) |

"Pre-Expiry Restricted Session" flag:
- Definition **[V]**: field `PreExpiryRestrictedSession` in the NextHistory derivatives referential files, effective 13 April 2026: "Flag indicating whether a derivative instrument is subject to a restricted trading session prior expiry", values 'Y' or 'N' [S14].
- Which contracts carry 'Y' is not stated in any public document found **[?]**.
- Likely scope (my inference from matching dates, not a Euronext statement): on the same day, 13 April 2026, Euronext added an 18:30 to 20:15 session for Milling Wheat, Rapeseed and Corn futures, and "extended trading hours will not be available during the last three days of the front expiry (D-2, D-1 and D, where D is the expiry day)" [S15]. The trading-hours document shows this only for those three contracts [S3].
- Related change **[V]**: the Optiq files specification added the timetable event "21 - Restricted Trading" in version 6.364.0 of 25 February 2026 [S16]. It does not say which contracts use it.
- The AEX and CAC 40 rows show no shortened session before expiry. They have only the 16:00 stop for the expiring contract on expiry day itself [S3].

Other recent items **[V]**:
- Series introduction policies, version 2.0, effective 16 November 2026 [S17]. Strikes are centred on "the closing level of the ... index on the previous trading day". The "2 days" bucket (dailies) lists 27 CAC 40 strikes (5 each side at 5 points, then 5 at 10, then 3 at 25) and 59 AEX strikes (12 each side at 1 point, then 10 at 2, then 7 at 5).
- All AEX and CAC 40 index option specifications show "Last update: 01 December 2026" [S6]. The pages carry no change log, so what changed that day is unknown **[?]**.
- Tick sizes [S18]: CAC 40 options 0.10 in the order book; AEX options 0.01 below a premium of 1.50 and 0.05 from 1.50; CAC 40 futures 0.5; AEX futures 0.05. No announced change found.
- Trading hours: current document effective 19 October 2026 [S3]; Annexe One last updated 5 November 2026 [S12]. No later version found.
- End-of-Month options have existed since December 2025 [S8]. No new AEX or CAC 40 expiry type for early 2027 was found.
- Roadmap as of 30 June 2026 [S20]: lists PLP for December 2026 and nothing else for AEX or CAC 40 index contracts through Q2 2027.

## Could not confirm

1. **A 2026 notice on derivatives year-end expiries and listings.** None found in public sources. The Connect Info-Flash archive needs a login. The only public statement is the pointer to the trading-hours document [S1] [S4].
2. **No daily series for 24 December.** Cannot be observed before 23 December, because dailies are listed one business day ahead. Check on 23 December that A24-DAMS and P24-DPAR still show no series.
3. **First trading day of the dailies expiring Monday 28 December and Monday 4 January.** The specification says the business day before (24 and 31 December, both half days). A 2024 Euronext page says "the first normal business day preceding the expiry day" [S9], and in 2020 the 4 January daily started on Wednesday 30 December [S10]. Either 23 or 24 December, and either 30 or 31 December.
4. **First-Friday weekly options for January 2027 (AX1, 1PX).** Not listed on 15 December. The matching weekly futures expire on 30 December, the same day as the December End-of-Month options. Whether AX1 and 1PX are listed at all is unknown. Check from Friday 18 December.
5. **First trading day of AX2 and 2PX for 8 January 2027.** The rule gives Thursday 24 December (the Friday two weeks before is closed). Not observable yet.
6. **When the day-31 daily classes and the fifth-Friday weekly option classes were withdrawn.** They exist in Euronext's April 2024 text ("P1 ... P31", "5PX expires fifth Friday of the month") [S9] and do not exist now [S6] [S22]. No notice found.
7. **EDSP rounding for CAC 40 options.** The specification says rounded to one decimal place [S6]. The tick-size table's expiry (EDSP) tick column gives 0.01 for CAC 40 index options and 0.1 for CAC 40 futures [S18]. The two documents disagree for the options.
8. **Daily settlement price timing on half days.** Not published. Since 2015 the front-month FCE and FTI daily settlement price is the index closing-auction level plus an offset, calculated "immediately after the publication of the Euronext Cash Market closing auction prices" [S21]. On half days that auction is at 14:00 [S5], so a time shortly after 14:00 is an inference.
9. **PLP dates** are "scheduled" and could move [S13].
10. **Member-only announcements.** Changes announced only to members for January to March 2027 cannot be excluded.

How to re-check a listing (public Euronext live endpoints, no login):
- Maturities of an option class: `https://live.euronext.com/en/ajax/getPricesOptionsForm/{CLASS}/{DAMS or DPAR}`
- Series details: `https://live.euronext.com/en/ajax/settlements/characteristics/getBlockContent/{CLASS}-{MIC}?fOrO=O&md={md}&cOrP=C&sp={strike x 100}` where `md` is the value from the maturity form (01-mm-yyyy for monthly and End of Month, the expiry date for weekly and daily)
- Futures: `https://live.euronext.com/en/ajax/getPricesFutures/index-futures/{CLASS}/{MIC}` and the same details URL with `fOrO=F&md=01-mm-yyyy&cOrP=&sp=`

## Evidence snapshot (Euronext live, 15 December 2026, about 01:20 to 01:35 UTC)

```
AEOM-DAMS Dec 2026   Last trading date 30/12/2026  Expiration date 30/12/2026  AMR KOAEOM2612U110800C
PEOM-DPAR Dec 2026   Last trading date 30/12/2026  Expiration date 30/12/2026  AMR JOPEOM2612U008100C
AEOM / PEOM Jan 2027 29/01/2027      Feb 2027 26/02/2027
AX4-DAMS  Week 52 2026  Last trading date 23/12/2026  Expiration date 23/12/2026  Expiry cycle Weekly
4PX-DPAR  Week 52 2026  Last trading date 23/12/2026  Expiration date 23/12/2026  AMR JO4PX 2612N008100C
AX1, AX2 (DAMS), 1PX, 2PX (DPAR): "No data are available"
1FT-DAMS / 1FC-DPAR "Jan 2027"  Last trading date 30/12/2026  AMR KF1FT 2612U000000F / JF1FC 2612U000000F
2FT-DAMS / 2FC-DPAR "Jan 2027"  Last trading date 08/01/2027
4FT-DAMS / 4FC-DPAR "Dec 2026"  Last trading date 23/12/2026  AMR KF4FT 2612N000000F / JF4FC 2612N000000F
5FT-DAMS / 5FC-DPAR: no maturity listed
FCE-DPAR  Dec 2026 18/12/2026   Jan 2027 15/01/2027   Feb 2027 19/02/2027   Mar 2027 19/03/2027
FTI-DAMS  Dec 2026 18/12/2026   Jan 2027 15/01/2027   Feb 2027 19/02/2027   Mar 2027 19/03/2027
PXA-DPAR  Dec 2026 18/12/2026   Jan 2027 15/01/2027   (AMR JOPXA 2612I008100C)
AEX-DAMS  Dec 2026 18/12/2026   Jan 2027 15/01/2027   (AMR KOAEX 2612I111000C)
Dailies with series: A14, A15, A16 and P14, P15, P16 only (A14 / A15: Expiry cycle Daily)
A1 to A13, A17 to A30, P1 to P13, P17 to P30: "No data are available"
A31-DAMS, P31-DPAR, AX5-DAMS, 5PX-DPAR: "404 - Instrument not found"
```

## Sources

- **[S1]** Euronext, Trading hours and holidays (2027 calendar, 2026 calendar, "2026 end of year Trading hours"): https://live.euronext.com/en/resources/trading-hours-holidays
- **[S2]** Euronext Info-Flash, "ERRATUM - 2027 Holiday Calendar for Euronext's Cash and Derivatives markets", 8 December 2026: https://www.euronext.com/en/media/16439/download
- **[S3]** "Euronext derivatives - Trading Hours", effective 19 October 2026: https://live.euronext.com/en/media/295/download . Previous version, effective 2 February 2026: https://live.euronext.com/sites/default/files/documentation/product/euronext-derivatives-trading-hours-20260202.pdf
- **[S4]** Euronext Connect, "Trading hours - 2026 end of year": https://connect2.euronext.com/en/node/2265047
- **[S5]** "2026 End Of Year - appendix to Euronext Instructions 4-01 4-03 Trading Manuals" (cash markets, "24th and 31st of December 2026"): https://www.euronext.com/media/16687/download
- **[S6]** Contract specifications (index options last updated 1 December 2026, futures 14 April 2025):
  - FCE: https://live.euronext.com/en/product/index-futures/FCE-DPAR/contract-specification
  - FTI: https://live.euronext.com/en/product/index-futures/FTI-DAMS/contract-specification
  - PXA: https://live.euronext.com/en/product/index-options/PXA-DPAR/contract-specification
  - AEX: https://live.euronext.com/en/product/index-options/AEX-DAMS/contract-specification
  - CAC 40 daily: https://live.euronext.com/en/resources/contracts-specifications/index-options-cac-40-daily
  - AEX daily: https://live.euronext.com/en/resources/contracts-specifications/index-options-aex-index-daily
  - CAC 40 weekly: https://live.euronext.com/en/resources/contracts-specifications/index-options-cac-40-weekly
  - AEX weekly: https://live.euronext.com/en/resources/contracts-specifications/index-options-aex-index-weekly
  - CAC 40 End of Month: https://live.euronext.com/en/resources/contracts-specifications/index-options-cac-40-end-month
  - AEX End of Month: https://live.euronext.com/en/resources/contracts-specifications/index-options-aex-end-month
  - Weekly futures: https://live.euronext.com/en/resources/contracts-specifications/index-futures-cac-40-weekly and https://live.euronext.com/en/resources/contracts-specifications/index-futures-aex-index-weekly
- **[S7]** Euronext live reference data, "Characteristics" block of each series. Examples:
  - https://live.euronext.com/en/ajax/settlements/characteristics/getBlockContent/AEOM-DAMS?fOrO=O&md=01-12-2026&cOrP=C&sp=108000
  - https://live.euronext.com/en/ajax/settlements/characteristics/getBlockContent/PEOM-DPAR?fOrO=O&md=01-12-2026&cOrP=C&sp=810000
  - https://live.euronext.com/en/ajax/settlements/characteristics/getBlockContent/AX4-DAMS?fOrO=O&md=23-12-2026&cOrP=C&sp=110950
  - https://live.euronext.com/en/ajax/settlements/characteristics/getBlockContent/4PX-DPAR?fOrO=O&md=23-12-2026&cOrP=C&sp=810000
  - https://live.euronext.com/en/ajax/settlements/characteristics/getBlockContent/1FC-DPAR?fOrO=F&md=01-01-2027&cOrP=&sp=
  - https://live.euronext.com/en/ajax/settlements/characteristics/getBlockContent/FCE-DPAR?fOrO=F&md=01-12-2026&cOrP=&sp=
  - Class pages: https://live.euronext.com/en/product/index-options/AEOM-DAMS , https://live.euronext.com/en/product/index-futures/FCE-DPAR
- **[S8]** Euronext, "Launch of end-of-month index options on the AEX and CAC 40", 9 December 2025: https://www.euronext.com/en/news/launch-end-month-index-options-aex-and-cac-40
- **[S9]** Euronext, "How to find quotes for daily index options", 16 April 2024: https://live.euronext.com/en/news/how-find-quotes-daily-index-options
- **[S10]** Euronext notice, "Trading hours Euronext Cash & Derivatives Markets: 23 December 2020 to 4 January 2021", 24 November 2020: https://connect2.euronext.com/sites/default/files/documentation/projects-notices/ON20201124CADE%20Trading%20Hours%20Euronext%20Cash%20and%20Derivatives%20Markets%2023%20December%202020%20to%204%20January%202021_0.pdf
- **[S11]** EDSP procedures in special market circumstances, 26 July 2012: Amsterdam Notice 12/022 https://live.euronext.com/sites/default/files/documentation/contract-specifications/an_12-22_0.pdf and Paris Notice 12/11 https://live.euronext.com/sites/default/files/documentation/contract-specifications/mo2012_11_-_edsp_special_circumstances_update.pdf
- **[S12]** Euronext Derivatives Markets Trading Procedures, effective 10 December 2026: https://www.euronext.com/sites/default/files/2026-12/5-01%20-%20TRADING%20PROCEDURES_PLP%20_%20122026.pdf . Annexe One, last update 5 November 2026: https://www.euronext.com/sites/default/files/2026-11/Euronext%20Trading%20Procedures%20-%20Annexe%20One%20-%20EN%20-%2020261106.pdf
- **[S13]** "Euronext Derivatives - How the Market Works", version 5.8.2, 16 November 2026, section 4.11: https://connect2.euronext.com/sites/default/files/it-documentation/euronext-derivativeshow-market-workv582.pdf
- **[S14]** NextHistory change notice, 15 January 2026: https://connect2.euronext.com/sites/default/files/documentation/clearing/changes-nexthistory-derivatives-borsa-italiana-euronext-nord-pool-products-effective-13-april-2026.pdf . Client specification version 1.4.4: https://connect2.euronext.com/sites/default/files/documentation/clearing/nexthistory-derivatives-client-specification-v14413012026.pdf
- **[S15]** Euronext commodities, extended trading hours from 13 April 2026: https://live.euronext.com/en/products/commodities
- **[S16]** Optiq Files Interface Specification, version 6.369.1, 2 September 2026 (document history and field "Scheduled Event"): https://connect2.euronext.com/sites/default/files/it-documentation/optiq-files-interface-specification-euronext-cash-and-derivatives-markets-external-v63691.pdf
- **[S17]** Series introduction policies, version 2.0, 16 November 2026: CAC 40 https://live.euronext.com/sites/default/files/documentation/contract-specifications/Series%20Introduction%20policy%20for%20CAC40%C2%A9%20options.pdf and AEX https://live.euronext.com/sites/default/files/documentation/contract-specifications/Series%20Introduction%20policy%20for%20AEX-Index%C2%A9%20options_2.pdf
- **[S18]** Financial derivatives tick sizes: https://live.euronext.com/sites/default/files/documentation/product/euronext-financial-derivatives-tick-sizes20260526.xlsx
- **[S19]** Euronext Clearing calendars: 2026 https://www.euronext.com/sites/default/files/2025-11/2026_holidays_calendar_for_euronext_clearing_services_2.pdf and 2027 https://www.euronext.com/sites/default/files/2026-11/euronext_clearing_2027_holidays_calendar_-_notice.pdf
- **[S20]** Derivatives trading and clearing projects roadmap, Q2 2026 to Q2 2027: https://connect2.euronext.com/sites/default/files/it-documentation/derivatives-and-etf-trading-clearing-projects-roadmap-2026-q2-2027.pdf
- **[S21]** Euronext Info-Flash, changes to daily settlement price processes for CAC 40 and AEX contracts, 12 October 2015: https://live.euronext.com/sites/default/files/documentation/contract-specifications/if151012de_changes_to_daily_settlement_prices_processes_for_cac_40_and_aex-index_contracts.pdf
- **[S22]** Index options list: https://live.euronext.com/en/products/index-options/list . Not found: https://live.euronext.com/en/product/index-options/A31-DAMS , https://live.euronext.com/en/product/index-options/P31-DPAR , https://live.euronext.com/en/product/index-options/AX5-DAMS , https://live.euronext.com/en/product/index-options/5PX-DPAR
