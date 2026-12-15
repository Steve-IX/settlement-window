# Can a buyer keep a trade made against a stale market-maker quote? Euronext rules for CAC 40 and AEX index options

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Researched 2026-12-15. Scope: central order book (COB) trades in CAC 40 daily and weekly options (Euronext Paris derivatives, MONEP) and AEX daily and weekly options (Euronext Amsterdam derivatives). Facts only, no trading advice. Every document cited was downloaded on 2026-12-15 and the relevant sections read; quotes are verbatim and were machine-checked against the downloaded text. Anything marked **Inference** is my own reading or arithmetic, not a statement by Euronext.

**Main findings**

1. **No trade is safe by rule.** Euronext can declare a trade invalid on its own initiative if the price was "unrepresentative", and the other member can ask for cancellation. Both are "at the Relevant Euronext Market Undertaking's absolute discretion". There is no published right for the buyer to keep a trade, and no price-adjustment remedy: the trade stands or it goes.
2. **The yardstick is the collar range around Euronext's own fair value.** For derivatives, "Value ranges for the operation of Collars shall be also used for the purposes of trade invalidation." For CAC 40 daily and weekly options priced under 50 points, that range is currently **± 7.00 index points** around the reference price. For AEX options priced under 8.75 it is **± 0.875** (my arithmetic from Euronext's table of 14 December 2026 and its published formula).
3. **A quote exactly 7.00 points wide is the published maximum spread** for a CAC 40 daily or weekly option with a bid under 50 points. Under the published rule it is also the widest quote for which the exchange takes the quote's own mid-price as its reference price, so a trade at that quote is not blocked (inference; the contract-level setting was not seen).
4. **No special rule for expiry day or the settlement window was found.** A cancellation can be decided after trading stops at 16:00, and the parties may be told as late as "before the start of trading on the following business day".
5. **A speed bump is coming.** Euronext will delay every aggressive order by 3 ms: Paris index options from 2 June 2027, Amsterdam index options from 6 September 2027.
6. **The current market-maker obligations for these options are not public** beyond the spread. Presence, size and expiry-day terms sit in a parameter file behind the Euronext Connect login.

---

## 1. Erroneous-trade rules: when can a COB trade be cancelled?

### Takeaway
The chain is: Rule Book rule 5403 → Trading Procedure 3.5 (one sentence) → **Notice 4-02**, which holds all the detail. There are two routes: invalidation by Euronext for an "unrepresentative price", and cancellation at a member's request (available for these index options). The time limit is 30 minutes, the fee is €250 per order for the requester, and there is no minimum-loss threshold for derivatives and no price adjustment.

### Cited findings

**Rule Book, Book I (issue date 25 June 2026, in force 29 June 2026)** — [Rule Book I](https://www.euronext.com/sites/default/files/2026-06/harmonised_rulebook_en_25062026.pdf), [Notice 1-01](https://www.euronext.com/sites/default/files/2026-06/notice_1-01_-_25062026.pdf)
- Rule 5403/1: "A Transaction made or purported to be made may be declared invalid by the Relevant Euronext Market Undertaking in the circumstances set out in Book II of the Rules or in the Trading Procedures."
- Rule 5403/2: "A transaction made in error in designated Derivatives may be declared invalid by the Relevant Euronext Undertaking subject to the conditions set out in Book II of the Rules or in the Trading Procedures."
- Rule 5303/3: "All bids, offers and Transactions made through the Euronext Trading Platform workstation shall be binding on the Euronext Derivatives Member through whose order entry access such bids, offers or Transactions (as the case may be) are made."
- Rule 1504A lists, among emergency steps, "the cancellation of trade(s) on any of the Euronext Markets pursuant to Rule 4403 and/or Rule 5403" and "the cancellation of trade(s) on the Euronext Derivatives Market which are not accepted by the Clearing Organisation".
- Rule 1602: Euronext has "no liability whatsoever to any Member, Issuer or to any other person (including, without limitation, any Client of a Member)" for losses from participating in its markets.
- Book II adds nothing on this. Paris Book II (2 July 2019) and Amsterdam Book II (May 2019) contain no trade-cancellation rule for derivatives — [Paris Book II](https://www.euronext.com/sites/default/files/2020-02/Book%20II%20_2%20July%202019_UK.PDF), [Amsterdam Book II](https://www.euronext.com/sites/default/files/2020-02/Rule%20Book%20II%20Amsterdam%20EN%20-May%202019.pdf).

**Trading Procedures, Notice 5-01 (published 2 December 2026, effective 10 December 2026)** — [Trading Procedures](https://www.euronext.com/sites/default/files/2026-12/5-01%20-%20TRADING%20PROCEDURES_PLP%20_%20122026.pdf)
- TP 3.5, in full: "Trade cancellations may be carried out under specific conditions published by Notice." The same sentence is in the versions effective 25 November 2019, 2 February 2026 and 29 June 2026.
- **Annexe One (last update 5 November 2026)** has a column "Trade invalidation at a member's request (TP 3.5)". It is ticked for CAC 40 Index (PXA), Weekly (_PX), Daily (P_) and End of Month, and for AEX-Index (AEX), Mini, Weekly (AX_), Daily (A_) and End of Month. Note 1: "the trade invalidation at a Member's request facility is restricted to options contracts", with an exception for futures crosses and wholesale trades. Checked on the rendered page, not only the extracted text — [Annexe One](https://www.euronext.com/sites/default/files/2026-11/Euronext%20Trading%20Procedures%20-%20Annexe%20One%20-%20EN%20-%2020261106.pdf).

**Notice 4-02 "Order withdrawal and trade cancellation" (issued 28 June 2024, effective 1 July 2024)** — [Notice 4-02](https://www.euronext.com/sites/default/files/2024-07/Notice%204-02%20-%20Effective%201%20July%202024.pdf). This is the version linked from Euronext's regulation page on 2026-12-15 ([regulation page](https://www.euronext.com/en/regulation/euronext-regulated-markets)); a search found no later one. "EMS" is Euronext Market Services.

*Route A: invalidation by Euronext (section 3)*
- §3: automated price controls "mean that it will not be necessary for the Relevant Euronext Market Undertaking to invalidate trades in the normal course of events. Notwithstanding this, in certain circumstances, the Relevant Euronext Market Undertaking may determine that a trade has taken place at an unrepresentative price and may, as soon as reasonably practicable, declare that trade invalid."
- §4: a price may be found unrepresentative "(i) In cases where the Automated Price Controls are not operational, if such price would have fallen outside of the thresholds for the Automated Controls had they been operational; (ii) Due to exceptional circumstances, it determines that the Automated Price Controls have temporarily failed to reflect fair value for the relevant product."
- §4 on fair value: the assessment "may take into account" (a) "Bids/offers and trades as applicable, which occurred prior to and following the trade in question in the product concerned. This activity can be in either the same or different contract/expiry or series as appropriate" and (b) "Information regarding price movements in related products and/or markets".
- §4 and Annexe: "Price intervals used for the purposes of such assessment are set out in the Annexe". Annexe, Derivatives: "**Value ranges for the operation of Collars shall be also used for the purposes of trade invalidation.**"
- §5: "the Relevant Euronext Market Undertaking reserves the right to declare a trade invalid if it determines, in its absolute discretion, that such trade does not permit the fair, orderly and efficient operation of the market."
- §6: trades "done under improper conditions" may also be cancelled, for example when "parameters applied to the Central Order Book are not consistent with the information available to market participants".

*Route B: cancellation at a member's request (section 4)*
- §9: "Where an error has been made by a Member in the trading of a product included within the List of Eligible Products, such Member may make a request to EMS that the relevant trade(s) be cancelled."
- §10: "EMS will, as appropriate, determine if the trade has been executed incorrectly or contact the other counterparty/ies to the trade(s) on an anonymous basis, and if such counterparty/ies agree to the trade(s) being cancelled, the Relevant Euronext Market Undertaking may cancel the trade(s) (which for these purposes includes reducing the size of a transaction)... All trade cancellations will be performed at the Relevant Euronext Market Undertaking's absolute discretion."
- §1: only a member's "Responsible Person or any person conducting business under his authority" can make a request. A client of a member cannot apply directly.
- §12, time limit: "Requests for cancellation should be submitted to EMS promptly... Euronext reserves the right not to consider requests received later than 30 minutes after execution of the relevant trade... To be processed on the same day, requests need to have been completed in any event no later than 18h45 CET for securities and 22h00 CET for derivatives contracts."
- §13, minimum loss: the €2,000 threshold applies to "warrants and certificates", and "Each Relevant Euronext Market Undertaking can define additional minimum loss thresholds for other kinds of Securities." The Notice sets **no minimum-loss threshold for derivatives**.
- §14, fee: the member "who had submitted the original request will be charged €250 per originating order having caused the trade(s). The maximum amount charged to a single member will be €2,500,- per day."
- §11 (manifest material error, twice the threshold, volume test) applies "In relation to Securities markets" only.

*Common points*
- §7, legs: a strategy trade can be invalidated as a whole only if it "has taken place in the corresponding strategy Central Order Book". Otherwise "the resulting leg trades recorded in the Central Order Book for outright orders may be declared invalid separately under the general rules for outright trades, leaving all other constituent legs of the recognised strategy trade unaffected."
- §8, notice to the parties: "as soon as possible", and "at the latest, before the close of trading (for invalidations which occur before trading ceases for the relevant product) or before the start of trading on the following business day (for invalidations which occur after the time at which trading ceases for the relevant product)."
- **Price adjustment:** none. Notice 4-02, the Trading Procedures and Rule Book I contain no price-adjustment or re-pricing remedy; §10 only allows "reducing the size of a transaction". (Eurex does have one, see section 7.)
- "No cancellation range" is not a Euronext term (it is ICE's). The Euronext equivalent is the collar value range above.

**How the collar range is set (the "reference price" and "tolerance")** — [How the Market Works v5.8.2, 16 November 2026](https://connect2.euronext.com/en/media/1564/download), [Reference Spread table dated 14 Dec 2026](https://live.euronext.com/sites/default/files/statistics/spreads/Contracts_Linked_Reference_Spread_Table.csv) (linked from the [trading safeguards page](https://www.euronext.com/en/trading/market-quality/trading-safeguards-euronext-markets)), [Optiq Files specification v6.369.1, 2 Sept 2026](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-files-interface-specification-euronext-cash-and-derivatives-markets-external-v63691.pdf)
- Reference price for index options in continuous trading (target set-up): "Mid-BBO or Fair Value". "If the BBO is within AQS, the policy uses Mid-BBO as the reference price; if not, Fair Value is used." Fair Value is "received from Euronext's Internal Pricing System".
- AQS = AQS multiplier × Reference Spread. Collars: "Lower Collar = DCRP − Collars Multiplier × (1/2 × Reference Spread)", and the same with a plus sign for the upper collar. DCRP is the Dynamic Collar Reference Price.
- Values in Euronext's table of 14 December 2026:

| Contract (table) | Price from | Reference spread | AQS multiplier | Collar multiplier | Collar each side of the reference price |
|---|---|---|---|---|---|
| CAC 40 daily P1–P30 and weekly 1PX/2PX/4PX (11482 "PAR CAC Index Options Daily & Weekly") | 0 | 7.00 points | 1 | 2 | ± 7.00 points |
| | 50 | 15 % | 1 | 2 | ± 15 % |
| | 125 | 18.00 points | 1 | 2 | ± 18.00 points |
| AEX daily A1–A30, weekly AX1/AX2/AX4, monthly (229 "AMS AEX Index Options"), expiries under 9 months | 0 | 0.35 points | 1 | 5 | ± 0.875 points |
| | 8.75 | 4 % | 1 | 5 | ± 10 % |
| | 40 | 1.60 points | 1 | 5 | ± 4.00 points |

(The last column is my arithmetic from the published formula.)
- These parameters change. An archived copy of the same file dated 10 October 2025 shows CAC 40 daily options at 6.00 points / 12 % / 15.00 points with collar multiplier 3 (± 9.00 points under 50), CAC 40 weekly at 3.00 points under 25, and AEX with collar multiplier 4 — [archived table](https://web.archive.org/web/20251011053411/https://live.euronext.com/sites/default/files/statistics/spreads/Contracts_Linked_Reference_Spread_Table.csv). TP 2.1.8: collar spreads "will be determined from time to time" and "may be adjusted to reflect market conditions".

**What has actually been published as cancelled** — Euronext's public log of derivatives market messages, 562 messages from 2 May 2019 to 1 December 2026, read in full ([log](https://markets2.euronext.com/en/intframe/derivatives-spi-messages/past), reached from [this page](https://live.euronext.com/en/resources/market-events/spi-messages/derivatives/current))
- 178 messages announce trade cancellations. 175 are for Borsa Italiana (Milan) derivatives; 156 of those give the reason "cancelled on member firms' request".
- The 3 others concern CAC 40 contracts in 2022, all on the wholesale facility (EMM 4), not the order book: 9,130 futures "wrong price" ([14 June 2022](https://markets2.euronext.com/en/node/4559)); 901 futures "Incorrect Volume" ([13 July 2022](https://markets2.euronext.com/en/node/4583)); 520 PXA options at 199.8, "Member traded wrong strategy" ([1 August 2022](https://markets2.euronext.com/en/node/6712)).
- 13 messages say "There are possible aberrant trades... Members involved will be informed as soon as possible." Twelve date from May to August 2019; six of those name AEX daily, weekly or monthly options or a CAC 40 option series, all posted between 09:03 and 09:23. One dates from 29 May 2026 (a Koninklijke BAM Groep contract, Amsterdam).
- The log holds **no message about a cancelled order-book trade in a CAC 40 or AEX daily or weekly option**. Publication is optional (§10: Euronext "may notify... the market in general"), so this is absence of evidence only.

### Inferences
- Route A needs no request and no consent. Route B wording is ambiguous: "determine if the trade has been executed incorrectly **or** contact the other counterparty". The 2018 version read "executed at an unrepresentative price or contact", which suggests EMS can cancel on its own finding and asks for consent otherwise ([Notice 4-02, 2018](https://www.euronext.com/sites/www.euronext.com/files/euronext_notice_4-02_en_03.04.2018.pdf)).
- Worked example with the CAC 40 daily parameters (illustrative numbers). Quote 3.00 bid / 10.00 offered (7.00 wide) on a call worth about 20. The spread equals the AQS, so the reference price is the quote's mid, 6.50, and the collars are −0.50 to 13.50. A buy at 10.00 passes every automated check. In a later review against a fair value of 20, the range would be 13.00 to 27.00, and 10.00 lies 3.00 points outside it. That is the situation §4(ii) describes: controls that "temporarily failed to reflect fair value".
- A superseded 2019 Euronext document states the principle in plain words: "Euronext will not ordinarily invalidate trades that have occurred at prices within the value ranges set out in this document. An exception to this would be where the value range for the contract concerned temporarily failed to reflect the contract's fair value. In such exceptional circumstances, Euronext would be able to invalidate trades at unrepresentative prices... irrespective of whether such trades (or orders) fell within or outside the contract's current value range." It predates Optiq; treat it as background — [Price Limits and Trade Invalidation Value Ranges, 23 Aug 2019](https://www.euronext.com/sites/default/files/2019-08/Price%20Limits%20and%20Trade%20Invalidation%20Value%20Ranges_1.pdf).
- For a pair bought as two separate orders (call at K1, put at K2), each leg is its own outright trade. Nothing in the Notice links them, so one leg can be invalidated and the other left standing.
- The fee can exceed the amount at stake on a single contract. A CAC 40 daily option is "valued at € 10 per index point", so the seller's shortfall in the example is 10.70 points × €10 = €107 per contract, less than the €250 charged to the requesting member when a request is granted. An AEX option is €100 per point. The fee attaches to Route B only (§14 refers to cancellations "in accordance with Article 10"); the Notice states no fee for an invalidation Euronext decides itself.

### Gaps
- How Euronext computes fair value in a review, and how often it invalidates COB index-option trades. No statistics are published.
- Whether Euronext seeks the buyer-side member's consent in practice, and how a broker answers for a client.

---

## 2. Expiry day and the settlement window

### Takeaway
No provision specific to expiring contracts or to the averaging window was found in Rule Book I chapter 5, the Trading Procedures, Annexe One or Notice 4-02. The ordinary rules apply, and their timing means a decision can arrive after the option has expired.

### Cited findings
- Trading in the expiring contract stops at 16:00 CET. COB hours on expiry day are 09:01–16:00 for CAC 40 daily and weekly and AEX daily and weekly options — [Annexe One](https://www.euronext.com/sites/default/files/2026-11/Euronext%20Trading%20Procedures%20-%20Annexe%20One%20-%20EN%20-%2020261106.pdf), [trading hours effective 19 Oct 2026](https://live.euronext.com/en/media/295/download).
- Settlement price: CAC 40 is "the arithmetic mean of all index values calculated and disseminated between 15:40 and 16:00 CET/CEST"; AEX is the average of index values "at one minute intervals between, and including, 15:30 and 16:00". Both: "Option premium: Payable in full by the buyer on the business day following a transaction", settlement day "First business day after the Last Trading Day", "Exercise until 19:45 CET/CEST on Last Trading Day only". Pages last updated 1 December 2026 — [CAC 40 daily](https://live.euronext.com/en/resources/contracts-specifications/index-options-cac-40-daily), [CAC 40 weekly](https://live.euronext.com/en/resources/contracts-specifications/index-options-cac-40-weekly), [AEX daily](https://live.euronext.com/en/resources/contracts-specifications/index-options-aex-index-daily), [AEX weekly](https://live.euronext.com/en/resources/contracts-specifications/index-options-aex-index-weekly).
- Notice 4-02 mentions expiry once, in §4: comparison activity "can be in either the same or different contract/expiry or series". Its §8 covers decisions taken after trading has ceased: parties are informed "before the start of trading on the following business day".
- The settlement price itself is provisional for 30 minutes. Paris Notice 12/11 (26 July 2012, still referenced by the contract specification): "If not later than 30 minutes after the Provisional EDSP is published" an error is alleged, Market Services "shall correct any affected EDSP input value... and shall re-calculate the EDSP". After that "the EDSP shall be declared Final, and no further adjustment will be possible." — [Paris Notice 12/11](https://live.euronext.com/sites/default/files/documentation/contract-specifications/mo2012_11_-_edsp_special_circumstances_update.pdf).
- Optiq sends "a pre-expiry message... a few minutes before the Expiry event". Timetables can carry scheduled events "13 Collars Normal", "14 Collars Wide", "15 Pre-Expiry", "5 Expiry" — [How the Market Works](https://connect2.euronext.com/en/media/1564/download), [Files specification](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-files-interface-specification-euronext-cash-and-derivatives-markets-external-v63691.pdf).
- If the underlying is halted, "Euronext Paris may... decide to suspend trading in the instrument or to suspend or relax the obligations of liquidity providers", and for an index "in case of unavailability of the index" (Article P/M 2.3.2) — [Paris Book II](https://www.euronext.com/sites/default/files/2020-02/Book%20II%20_2%20July%202019_UK.PDF).

### Inferences
- A trade at 15:45 can be the subject of a request until about 16:15, and of a decision later still. Premium and cash settlement both fall on the next business day, so a buyer can go overnight without knowing whether the trade stands.
- Nothing shortens or removes the review for expiring series. The fair-value test in §4 is easy to apply near expiry, because an in-the-money option's value is close to intrinsic value.

### Gaps
- Whether the timetable for these contracts schedules wider collars or any other event before 16:00 on expiry day (it is in the daily Timetable file, not seen).
- How Euronext Clearing unwinds a trade cancelled after expiry or after the 19:45 exercise deadline. Clearing rules were not reviewed.
- Amsterdam Notice AN 12-22 (the AEX counterpart of Paris Notice 12/11) was not read.

---

## 3. Market-maker obligations and protection tools

### Takeaway
The maximum quote spread is public and equals the "Reference Spread" in the table in section 1: 7.00 points for a CAC 40 daily or weekly option with a bid under 50, and 0.35 for an AEX option with a bid under 8.75. So a quote exactly 7.00 wide is consistent with the table: it sits at the limit. Presence, size and series requirements for the current scheme are not public. The law's floor is 50 % presence, so pulling quotes for 20 minutes does not by itself breach the minimum.

### Cited findings

**Spread**
- "Reference Spread: defines the maximum spread around the DCRP allowed for Market Maker quotes. This spread is also used for the Dynamic Collar determination." "Market Quality Spread (MQS) is the widest spread between the bid and offer sides that MMs are obligated to maintain in each contract." "If the Reference Spread (APF) configuration corresponds to a MM spread class, the MQS indicated in Reference Spread (APF) tables will match the spread indicated in MM obligations." — [How the Market Works v5.8.2](https://connect2.euronext.com/en/media/1564/download)
- The spread depends on the best bid: "low-priced instrument: if the observed instrument's best bid price is lower than the low bid threshold, a fixed spread is applied", then a percentage, then a fixed spread for high prices (same source, 8.1.2).
- "Reference Spread for contracts on which Market Making Agreements are defined. The spread is expressed as on a per maturity group basis and as a relative to the bid value." The AQS "is the effective spread used to measure Market Makers performance." — [Files specification v6.369.1](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-files-interface-specification-euronext-cash-and-derivatives-markets-external-v63691.pdf)

**Presence, size, series**
- Legal floor (Delegated Regulation (EU) 2017/578, "RTS 8"): market-making agreements must require "posting firm, simultaneous two-way quotes of comparable size and competitive prices in at least one financial instrument on the trading venue for at least 50 % of daily trading hours". "a quote shall be deemed to be a firm quote where it includes orders and quotes that under the rules of a trading venue can be matched against an opposite order or quote". Prices are competitive "where they are posted at or within the maximum bid-ask range set by the trading venue" — [RTS 8](https://eur-lex.europa.eu/eli/reg_del/2017/578/oj).
- Euronext Market Making Operating Terms (14 February 2019, the only version found): index options presence 50 %; maximum spread "CAC40 Index Options €3.00; 100%", "AEX Index Options €1.50; 20%"; minimum size 5 contracts — [Operating Terms](https://www.euronext.com/sites/www.euronext.com/files/market_making_operating_terms_0.pdf).
- Market Making Scheme for Financial Derivatives (effective 25 November 2019, the latest public version): "Performance is calculated independently as a monthly average on a per contract level". Near-the-money zone "±10% of the underlying price"; the number of strikes to quote is a percentage of the strikes in that zone at the open. It refers to an "Optiq Derivative Market Making Parameter file" for the figures — [Scheme, Nov 2019](https://connect2.euronext.com/sites/default/files/documentation/membership/Euronext%20Market%20Making%20Scheme%20for%20Derivatives%20Markets%20-%20Nov19%20%281%29.pdf).
- Consequence of missing the obligations is a fee: for "CAC 40 Index Options Standard, Weekly, Daily and End of Month" and for "AEX-Index Options Monthly, Weekly, Daily and End of Month", "Less than required performance €0.20", "Equal to or better than required performance €0.10" per lot, measured as "average monthly performance per contract" — [fee guide effective 7 Dec 2026](https://www.euronext.com/sites/default/files/2026-11/euronext_derivatives_markets_trading_fee_guide_effective_07dec2026.pdf), unchanged in the [guide effective 4 Jan 2027](https://www.euronext.com/sites/default/files/2026-12/euronext_derivatives_markets_trading_fee_guide_effective_04jan2027.pdf).

**Relaxations**
- Fast Market: "a period declared as such by Market Services during which dynamic collars are widened or suspended and Market Makers and Liquidity Providers may be relieved of some or all of their obligations or be required to meet relaxed obligations" — [Trading Procedures](https://www.euronext.com/sites/default/files/2026-12/5-01%20-%20TRADING%20PROCEDURES_PLP%20_%20122026.pdf). Euronext Market Services "can change the AQS Multiplier for a contract, intraday", announced by a market-data message — [How the Market Works](https://connect2.euronext.com/en/media/1564/download).
- Stressed conditions: "In Stressed Market Conditions, the required quoting spread will be doubled and the quoting size will be halved" (Scheme, Nov 2019). Exceptional circumstances: the obligation "shall not apply" (RTS 8 Article 3, repeated in the Trading Procedures definitions). Declarations are listed on [stressed](https://live.euronext.com/en/resources/market-events/stress-market-conditions/current) and [exceptional](https://live.euronext.com/en/resources/market-events/exceptional-market-conditions/current) pages.
- Expiry: the Nov 2019 scheme relaxes obligations near expiry only "For the monthly maturity American-style contracts". The older, superseded guide of 1 February 2019 allowed "Double spreads during last 2 days prior to expiry" for AEX options and "last 3 days" for CAC 40 options — [guide, Feb 2019](https://www.euronext.com/sites/default/files/market_making_schemes_for_derivatives_markets.pdf). Nothing found addresses the last minutes before expiry.

**Protection tools on Optiq** — [How the Market Works v5.8.2](https://connect2.euronext.com/en/media/1564/download)
- Bulk quotes: one message updates "up to 30 instruments". Quotes "do not persist in the COB if the originating MM logs out or is disconnected".
- Market Maker Protection (MMP): a counter of cumulative delta or volume "maintained on a contract basis". On breach with action "Pull: All MM quotes, and where applicable MM orders, submitted in the contract for the specific MM Key are pulled and further quotes submitted are rejected." It "does not prevent the limit from being breached", because the check runs after the incoming order has finished trading. "MMP applies during Continuous Trading only".
- Mass cancel per contract and key, self-trade prevention, RiskGuard kill switch.
- **Passive Liquidity Protection (PLP)**, a speed bump. Trading Procedure 3.2.13: "any Aggressive Order entering the Central Order Book shall be subject to a time delay before being processed by the matching engine", applied "uniformly to all Aggressive Orders... irrespective of the trading capacity or latency profile". Euronext's stated reason: market makers "may face challenges in updating their quotes rapidly enough", which "can potentially lead to stale prices and an increased risk of being executed against by aggressive orders at prices that deviate significantly from the market price". Delay 3 ms. Schedule: Brussels and Lisbon options 10 December 2026; Paris equity and ETF options 24 February 2027; Amsterdam equity and ETF options 29 April 2027; **Paris index options 2 June 2027; Amsterdam index options 6 September 2027**. Where PLP is on, "aggressive quotes are rejected".

### Inferences
- A market maker quoting exactly 7.00 wide in a low-priced CAC 40 daily option is using the full permitted width, not breaching it.
- Each CAC 40 daily class (P1 to P30) is listed as its own contract in the 14 December 2026 table, so MMP counts and pulls per daily class. How the Market Works (10.7) says short maturities "will be merged into their “main” monthly equivalent contracts", after which "MMP expands to cover daily, weekly, and monthly expiries in one unique set-up"; no date is given.
- Twenty minutes is under 5 % of the 09:01–16:00 expiry-day session, and performance is a monthly average, so withdrawing quotes during the window is compatible with the 50 % legal floor. Whether it is compatible with the scheme's own presence figure cannot be checked without the parameter file.
- PLP is not scheduled for CAC 40 or AEX index options in January 2027.

### Gaps
- The current "Optiq Derivative Market Making Parameter file" (presence %, minimum size, share of strikes, stressed and expiry terms for index options). The Connect market-maker page redirects to a login.
- Whether the 2019 Operating Terms figures still apply, and what "€3.00; 100%" means precisely.
- The names of the registered market makers per daily class.

---

## 4. Order handling: collars and Trade Price Validation

### Takeaway
A buy order is checked only against the upper collar. A buy limit above it is rejected outright; a low price is never a reason to reject a buy. Where Trade Price Validation is active, a resting quote that has drifted outside the collar cannot trade: the series is reserved instead. So a "stale" quote can only be lifted while the exchange's own controls treat it as acceptable.

### Cited findings
- "For Derivatives markets, prices are checked only against one of the Collars, using the side that is relevant to the side of the order. This means that bid orders are checked against the upper Collar, and sell orders are checked against the lower Collar." — [How the Market Works v5.8.2](https://connect2.euronext.com/en/media/1564/download)
- TP 2.1.7: attempts to trade outside the collars are blocked by "immediate rejection of entering orders outside prevailing dynamic collars; or if the potential order matching outside prevailing dynamic collars results from the presence in the order book of outstanding orders previously accepted under former dynamic collars, reservation of trading. The matching engine will send a message to the Member to inform him of the rejection." — [Trading Procedures](https://www.euronext.com/sites/default/files/2026-12/5-01%20-%20TRADING%20PROCEDURES_PLP%20_%20122026.pdf)
- Rejection code in Euronext's worked example: "ErrorCode set to 2120 = Rejected for dynamic collar" — [Optiq Kinematics, derivatives, v6.367.0, 22 June 2026](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-oeg-mdg-kinematics-specification-euronext-derivatives-markets-external-v63670.pdf)
- Market-maker quotes "are validated against Dynamic Collars. If either side of the quote fails this validation, the invalid side only is rejected."
- Trade Price Validation (TPV): "The Optiq TPV mechanism guarantees that all trades... are checked against the same, most recent collars, and only the trades within and at the collars are accepted and executed." It is triggered "when previously accepted orders are no longer within the latest collars... because of a new price reference following price movements of the underlying."
- TPV steps: "Instrument enters a Reserved state"; a Request for Quote is published; "A re-opening is automatically scheduled"; order entry, modification and cancellation stay allowed. After the maximum number of attempts, "in the case of Options" the breaching orders are "automatically pulled by the Matching Engine". "only the orders that are part of the potential match and are in breach of the collars are in scope of cancellation."
- TPV is switched per contract ("Dynamic Collar Logic '0' (Not Active): Trade Price Validation is not activated... '3'... activated"), with "Collar Max Unhalt Nb" and "Collar Unhalt Delay" in the standing data — [Files specification](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-files-interface-specification-euronext-cash-and-derivatives-markets-external-v63691.pdf)
- TP 2.1.9: "In response to volatile market conditions, Market Services may, at its discretion, remove the restriction on the entry of orders or matching possibility outside the prevailing... collars."
- Static collars and spike protection are for "certain futures contracts" (TP 2.1.8, 2.1.8A). Volume and value limits also apply (TP 2.1.11–2.1.13).

### Inferences
- In the section 1 example the upper collar is 13.50, so a buy limit of 10.00 is accepted but a buy limit of, say, 15 would be rejected, even though the offer is 10.00.
- If the same stale offer of 10.00 stood in a book wider than the AQS, the reference price would be Euronext's fair value (about 20), the lower collar about 13, and the trade would not happen: the series would be reserved and the offer eventually pulled.
- The two Euronext documents differ on which price picks the spread tier: the example in How the Market Works uses the best bid, the Files specification says the collar spread is "applied as compared with the Dynamic Collar Reference Price". For a low-priced option both give the same tier.

### Gaps
- The standing-data values for P1–P30 and A1–A30: reference-price origin (the table in How the Market Works is a "target set-up"), whether TPV is active, the number of attempts and the delay.
- How market orders and immediate-or-cancel orders are treated when a series goes into reservation.
- Any extra price checks applied by the broker before the order reaches Euronext.

---

## 5. The "restricted trading session prior to expiry" flag (2026)

### Takeaway
The flag is a Yes/No field in the NextHistory referential files with a one-line definition. No Euronext document says which contracts carry "Y". The evidence points to the three grain futures whose evening session is cut in the last three days before expiry, not to index options, but that link is an inference.

### Cited findings
- Notice published 15 January 2026: "New 'Pre-Expiry Restricted Session' field integrated into the Referential Data files", effective 13 April 2026 — [notice](https://connect2.euronext.com/sites/default/files/documentation/clearing/changes-nexthistory-derivatives-borsa-italiana-euronext-nord-pool-products-effective-13-april-2026.pdf)
- Definition: "Flag indicating whether a derivative instrument is subject to a restricted trading session prior expiry", 'Y' or 'N'. Named `PreExpiryRestrictedSession` in specification v1.4.4 (effective 13 April 2026) and `RestrictedSessionIndicator` in v1.4.7 (which gives 4 May 2026) — [v1.4.4](https://connect2.euronext.com/sites/default/files/documentation/clearing/nexthistory-derivatives-client-specification-v14413012026.pdf), [v1.4.7](https://connect2.euronext.com/sites/default/files/documentation/clearing/nexthistory-derivatives-client-specification-v14714102026_0.pdf)
- On 13 April 2026 Euronext introduced an evening session (18:30–20:15) for Milling Wheat, Rapeseed and Corn futures. "extended trading hours will not be available during the last three days of the front expiry (D-2, D-1 and D, where D is the expiry day), so that the physical delivery process and obligations remain unchanged." — [Q&A](https://live.euronext.com/en/media/1932/download). The roadmap lists "13 April – Extended Trading hours" — [roadmap, June 2026](https://connect2.euronext.com/sites/default/files/it-documentation/derivatives-and-etf-trading-clearing-projects-roadmap-2026-q2-2027.pdf)
- Annexe One and the trading-hours sheet show a pre-expiry restriction for those three futures only: "10:45 – 20:15 (10:45 - 18:30 at D-2, D-1 and D (expiry day))". For CAC 40 and AEX daily and weekly options they show plain 09:01–16:00 on expiry day.
- The Optiq Files specification added a timetable event "21 - Restricted Trading" in version 6.364.0 dated 25 February 2026.

### Inferences
- Same go-live date, a new "Restricted Trading" timetable event seven weeks earlier, and only one pre-expiry restriction anywhere in Euronext's published hours: the flag most likely marks the front expiry of the Milling Wheat, Rapeseed and Corn futures. Nothing suggests a restricted session for index options.

### Gaps
- No document states this. The value of the flag for P1–P30 and A1–A30 can be read directly in any `DER_EU_ENXT_ALL_REF` file after April 2026; none was available here.

---

## 6. Market-abuse and self-match points

### Takeaway
No rule or guidance was found that treats buying at a displayed firm quote as abusive in itself. Quotes are binding on the member that posts them, the rules put the duty to keep them current on the market maker, and Euronext's own answer to stale-quote fills is a market-design change (the speed bump). The caveats are about what else the buyer does, and about the broker's duty to watch its clients.

### Cited findings
- Binding quotes: Rule 5303/3 (section 1). TP 3.2.13: "It is the responsibility of each Liquidity Provider and Market Maker to monitor and update their outstanding orders and quotes accordingly."
- Market Abuse Regulation (EU) No 596/2014, Article 12(1)(a): manipulation is a transaction, order or behaviour which "gives, or is likely to give, false or misleading signals as to the supply of, demand for, or price of, a financial instrument" or "secures, or is likely to secure, the price... at an abnormal or artificial level". Article 15: "A person shall not engage in or attempt to engage in market manipulation." Article 2(4): it applies "to actions and omissions, in the Union and in a third country" — [MAR](https://eur-lex.europa.eu/eli/reg/2014/596/oj) (original Official Journal text read). The UK version covers instruments "admitted to trading on a UK regulated market, Gibraltar regulated market or an EU regulated market" — [UK MAR Article 2](https://www.legislation.gov.uk/eur/2014/596/article/2).
- Indicators (MAR Annex I, A): "(c) whether transactions undertaken lead to no change in beneficial ownership"; "(g) the extent to which orders to trade are given or transactions are undertaken at or around a specific time when reference prices, settlement prices and valuations are calculated and lead to price changes which have an effect on such prices and valuations."
- Named practices (Delegated Regulation (EU) 2016/522, Annex II): "wash trades" ("no change in beneficial interests or market risk"); "improper matched orders" ("buy and sell orders to trade at or nearly at the same time, with very similar quantity and similar price, by the same party"); "marking the close" (trading "at the reference time of the trading session (e.g. opening, closing, settlement) in an effort to increase, to decrease or to maintain the reference price"); "cross-product manipulation" (trading one instrument "to improperly position the price of a related financial instrument") — [Regulation 2016/522](https://eur-lex.europa.eu/eli/reg_del/2016/522/oj)
- Euronext Rule 8104/1: a member must not "engage in, knowingly facilitate or fail to take reasonable steps to prevent" conduct that moves prices artificially, "entering artificial orders", creating "any false or misleading impression as to the market in, or price or value of, any Admitted Financial Instrument or any other unfair trading conditions", or "any other action or any other course of conduct that may damage the integrity and the transparency of any of the Euronext Markets". Rule 8104/3: a member must report client conduct that "is or appears to be inconsistent" with this and have "adequate controls and procedures to identify" it.
- Euronext's self-trade prevention does not cover client accounts: it works for "MM" and "House" account types only — [How the Market Works](https://connect2.euronext.com/en/media/1564/download)
- ESMA describes speed bumps as a way "to curb ultrafast trading strategies" and discusses them under MiFID II's fair-and-orderly-trading rules; that section does not describe taking liquidity from slow quotes as abuse — [ESMA MiFID II review report on algorithmic trading, 28 Sept 2021, paragraphs 493–498](https://www.esma.europa.eu/sites/default/files/library/esma70-156-4572_mifid_ii_final_report_on_algorithmic_trading.pdf)

### Inferences
- A one-lot option purchase cannot move the index average, so indicator (g) and "marking the close" do not describe it. They would become relevant if the same person traded the index constituents or futures during the averaging window.
- A client who has a resting order in a series and then sends an opposite aggressive order in the same series can trade with himself, because the exchange's self-trade prevention will not stop it. That is the wash-trade pattern.
- The catch-all wording in Rule 8104/1 binds the member, and the member must monitor clients. A broker may therefore question or restrict a pattern even where no rule names it.

### Gaps
- No ESMA or national-regulator statement was found that addresses trading against stale quotes directly, either way.
- The broker's own terms on trades that an exchange cancels were not verified for the UK entity. The US institutional agreement says confirmations "may be cancelled/adjusted by an exchange" ([text](https://www.sec.gov/Archives/edgar/data/1948817/000194881723000011/IBKRClientAgreement_Official.txt)).

---

## 7. Comparison: Eurex mistrade rule for options

Source: [Conditions for Trading at Eurex Deutschland, as of 27 July 2026, section 2.9](https://www.eurex.com/resource/blob/311224/9f99369a56e0d49b6ecb0038cfbf6e79/data/2026_07_27_eurex_d_handelsbedingungen_en.pdf) and Eurex's [mistrade ranges file](https://www.eurex.com/resource/blob/3495140/0b9b5900126411c1cfb742a428115004/data/mistrade_ranges.xlsm) (last modified 9 December 2026).

- **Bright-line test.** Eurex "shall cancel a Transaction" if applied for "within 30 minutes upon its conclusion" and the price deviates from the reference price "by more than the Mistrade Range" (2.9.3). Only "the business party which is at a disadvantage" may apply (2.9.2).
- **Later requests need a large loss.** After 30 minutes and up to 3 hours, the loss must "exceed a minimum amount of EUR 25,000" (2.9.4).
- **Price correction instead of cancellation.** The party that benefited may "demand a Price Correction instead of a cancellation". The corrected price is the reference price minus the mistrade range for a purchase, plus it for a sale (2.9.3, 2.9.7).
- **Published ranges tied to market-maker spreads.** EURO STOXX 50 options (OESX) and the daily "End-of-Day" options (OEXP): 1.2 index points for reference prices up to 15, 8 % up to 225, 18 points above. Eurex's stated principle: "a trade should alsways stand if it was against a market maker quote within the required Eurex spread." [sic]
- **Fast market.** Mistrade ranges for options "reduplicate" (double) (2.9.5).
- **Reference price.** Normally the last trade before; otherwise set by Eurex "at its own dutiful discretion", using "a theoretical price model" or other traders (2.9.6).
- Eurex can also cancel "ex officio" (2.9.1), and civil-law claims between the parties are excluded (2.9.9).

Difference in kind: on application, Eurex cancels only when the price is outside a published range, and the beneficiary can choose a price correction and keep part of the gain. Euronext publishes the range but keeps the decision discretionary, has no price correction, and sets no loss threshold for derivatives.

---

## What could not be confirmed

1. **Current market-maker scheme terms** for CAC 40 and AEX daily and weekly options (presence, minimum size, share of strikes, stressed and expiry-day terms). Only the spread is public.
2. **Contract-level settings** for P1–P30 and A1–A30: reference-price origin, TPV on or off, reservation length, and any scheduled collar change on expiry day.
3. **How fair value is determined in a review**, how often COB trades in these options are invalidated, and whether a counterparty's consent is sought in practice. The public message log shows no such case since 2019, but publication is optional.
4. **Clearing treatment** of a trade cancelled after expiry.
5. **The broker's handling**: whether it would consent to a cancellation for a client, and its UK terms.
6. **The official meaning and coverage of the restricted-session flag.** The grain-futures link is an inference.
7. **PLP dates** are a published schedule ("being rolled out gradually") and may move.
8. **Any regulator statement** specifically on trading against stale quotes.
9. Whether the **2019 Market Making Operating Terms** and the **Nov 2019 Scheme** are still the current public versions (no later ones were found).
10. The Eurex administrative fee for a mistrade application (in its Fee Regulations, not read).

## Documents read (version, date)

| Document | Version / date | Link |
|---|---|---|
| Euronext Rule Book, Book I | Issued 25 June 2026, in force 29 June 2026 | [PDF](https://www.euronext.com/sites/default/files/2026-06/harmonised_rulebook_en_25062026.pdf) |
| Trading Procedures (Notice 5-01) | Published 2 Dec 2026, effective 10 Dec 2026 | [PDF](https://www.euronext.com/sites/default/files/2026-12/5-01%20-%20TRADING%20PROCEDURES_PLP%20_%20122026.pdf) |
| Trading Procedures, Annexe One | Last update 5 Nov 2026 | [PDF](https://www.euronext.com/sites/default/files/2026-11/Euronext%20Trading%20Procedures%20-%20Annexe%20One%20-%20EN%20-%2020261106.pdf) |
| Notice 4-02 Order withdrawal and trade cancellation | Issued 28 June 2024, effective 1 July 2024 | [PDF](https://www.euronext.com/sites/default/files/2024-07/Notice%204-02%20-%20Effective%201%20July%202024.pdf) |
| Notice 4-02, earlier version | Effective 3 April 2018 | [PDF](https://www.euronext.com/sites/www.euronext.com/files/euronext_notice_4-02_en_03.04.2018.pdf) |
| Euronext Derivatives: How the Market Works | v5.8.2, 16 Nov 2026 | [PDF](https://connect2.euronext.com/en/media/1564/download) |
| Reference Spread table (contracts linked) | 14 Dec 2026; archived copy 10 Oct 2025 | [CSV](https://live.euronext.com/sites/default/files/statistics/spreads/Contracts_Linked_Reference_Spread_Table.csv), [archive](https://web.archive.org/web/20251011053411/https://live.euronext.com/sites/default/files/statistics/spreads/Contracts_Linked_Reference_Spread_Table.csv) |
| Optiq Files – Interface Specification | v6.369.1, 2 Sept 2026 | [PDF](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-files-interface-specification-euronext-cash-and-derivatives-markets-external-v63691.pdf) |
| Optiq Kinematics Specification, derivatives | v6.367.0, 22 June 2026 | [PDF](https://connect2.euronext.com/sites/default/files/it-documentation/optiq-oeg-mdg-kinematics-specification-euronext-derivatives-markets-external-v63670.pdf) |
| Contract specifications, CAC 40 and AEX daily and weekly options | Last update 1 Dec 2026 | links in section 2 |
| Derivatives trading hours | Effective 19 Oct 2026 | [PDF](https://live.euronext.com/en/media/295/download) |
| Paris Notice 12/11, EDSP in special circumstances | 26 July 2012 | [PDF](https://live.euronext.com/sites/default/files/documentation/contract-specifications/mo2012_11_-_edsp_special_circumstances_update.pdf) |
| Market Making Scheme for Financial Derivatives | Effective 25 Nov 2019 | [PDF](https://connect2.euronext.com/sites/default/files/documentation/membership/Euronext%20Market%20Making%20Scheme%20for%20Derivatives%20Markets%20-%20Nov19%20%281%29.pdf) |
| Market Making Operating Terms | 14 Feb 2019 | [PDF](https://www.euronext.com/sites/www.euronext.com/files/market_making_operating_terms_0.pdf) |
| Market Making Guide for Financial Derivatives (superseded) | Effective 1 Feb 2019 | [PDF](https://www.euronext.com/sites/default/files/market_making_schemes_for_derivatives_markets.pdf) |
| Derivatives trading fee guide | Effective 7 Dec 2026; next effective 4 Jan 2027 | [7 Dec](https://www.euronext.com/sites/default/files/2026-11/euronext_derivatives_markets_trading_fee_guide_effective_07dec2026.pdf), [4 Jan](https://www.euronext.com/sites/default/files/2026-12/euronext_derivatives_markets_trading_fee_guide_effective_04jan2027.pdf) |
| Price Limits and Trade Invalidation Value Ranges (superseded) | 23 Aug 2019 | [PDF](https://www.euronext.com/sites/default/files/2019-08/Price%20Limits%20and%20Trade%20Invalidation%20Value%20Ranges_1.pdf) |
| Rule Book II, Paris; Rule Book II, Amsterdam | 2 July 2019; May 2019 | [Paris](https://www.euronext.com/sites/default/files/2020-02/Book%20II%20_2%20July%202019_UK.PDF), [Amsterdam](https://www.euronext.com/sites/default/files/2020-02/Rule%20Book%20II%20Amsterdam%20EN%20-May%202019.pdf) |
| Derivatives market messages (SPI) log | 2 May 2019 – 1 Dec 2026, 562 messages | [log](https://markets2.euronext.com/en/intframe/derivatives-spi-messages/past) |
| NextHistory Derivatives specification and notice | v1.4.4 (13 Jan 2026), v1.4.7 (14 Oct 2026), notice 15 Jan 2026 | links in section 5 |
| Q&A: extended trading hours, commodity futures | PDF dated 6 Feb 2026 | [PDF](https://live.euronext.com/en/media/1932/download) |
| Regulation (EU) No 596/2014 (MAR); Delegated Regulations (EU) 2016/522 and 2017/578 | Official Journal texts, read from the EU Publications Office copies because EUR-Lex returned an empty page to the download | [MAR](https://publications.europa.eu/resource/celex/32014R0596.ENG), [2016/522](https://publications.europa.eu/resource/celex/32016R0522), [2017/578](https://publications.europa.eu/resource/celex/32017R0578) |
| ESMA MiFID II review report on algorithmic trading | ESMA70-156-4572, 28 Sept 2021 | [PDF](https://www.esma.europa.eu/sites/default/files/library/esma70-156-4572_mifid_ii_final_report_on_algorithmic_trading.pdf) |
| Conditions for Trading at Eurex Deutschland | As of 27 July 2026 | [PDF](https://www.eurex.com/resource/blob/311224/9f99369a56e0d49b6ecb0038cfbf6e79/data/2026_07_27_eurex_d_handelsbedingungen_en.pdf) |
| Eurex mistrade ranges | File modified 9 Dec 2026 | [XLSM](https://www.eurex.com/resource/blob/3495140/0b9b5900126411c1cfb742a428115004/data/mistrade_ranges.xlsm) |
