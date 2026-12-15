# IBKR mechanics for buying Euronext index options from an IBKR UK cash account (GBP base)

_Archived research, written in December 2026 while the project was live. Personal and account details have been removed._

Researched 2026-12-15. Scope: automated BUY orders in CAC 40 options (MONEP) and AEX
options (FTA), both in EUR, through IB Gateway and the TWS API. Facts only, no trading advice.

How to read the tags:

- **[IBKR]** IBKR's own page (website, FAQ, client agreement, API docs, user guide).
- **[Euronext]** / **[FCA]** the exchange's or regulator's own page.
- **[Secondary]** IBC project files or forum posts: evidence of behaviour, not a commitment by IBKR.
- **[Local]** observed on this machine on 2026-12-15 (gateway launcher log, `jts.ini`, process list,
  our own paper records). No login was made and nothing was sent to IBKR for this note.

IBKR's API docs (`interactivebrokers.com/docs/...`) return plain text when `.md` is appended to the URL.
Section 9 lists everything that could not be confirmed.

## 0. Short answers

| # | Question | Answer |
|---|---|---|
| 1 | EUR option, only GBP held | IBKR UK cash accounts get **AutoFX by default**: the buy is accepted and IBKR converts the needed amount itself, at the market rate plus or minus typically 0.03 %, no separate commission. Whether this also happens for an index option held in the IBUK "Covered Products" account is **not confirmed** (one FAQ says AutoFX works only on the "equity segment"). |
| 2 | Cash back after expiry or sale | Options settle T+1. Euronext settles an expired index option on the first business day after the last trading day. IBKR says IBUK cash accounts are subject to the US free-riding rule (stated for the IBLLC-carried account). |
| 3 | Permissions, KID, data | Options level 2 covers long calls and puts; permissions are per product and country. Euronext publishes English KIDs for long index calls and puts. "Euronext Group Retail Derivatives (L1)" is fee-waived for non-professionals; the API also needs the Market Data API acknowledgement and USD 500 of equity. |
| 4 | Order mechanics | MONEP and FTA: Limit, IOC and GTC are native; Market and GTD are simulated by IBKR. IBKR lists FOK, All-or-None and Spreads as "US Products Only". Combos on MONEP/FTA are **not confirmed**. Ticks: CAC 40 0.10; AEX 0.01 below 1.50, 0.05 from 1.50. |
| 5 | Fees | Fixed: EUR 1.50 per contract, all in (Mini AEX EUR 0.30). Tiered: EUR 0.90 plus exchange and clearing (CAC 40: 1.23). No order minimum listed for index options. No cancel fee listed for Euronext. Exercise is charged a standard commission; expiring worthless is free. |
| 6 | Paper | Not sent to an exchange; fills simulated from the top of the book; "limited combo trading". |
| 7 | Two gateways | Daily auto-restart re-uses the session token; a manual login is needed after the tokens are invalidated "each Sunday at 1:00 am ET". On this machine both gateways share `~/Jts` and restart at 23:45: on 14 December only the live one came back; the cause is not established. IBC's documentation prescribes a separate settings directory per instance. |
| 8 | Data latency | Level 1 through the API: 250 ms snapshots for these products. "Real time tick-by-tick data is not available for options." Market depth is sent "without sampling". |

## 1. Currency: buying a EUR option with only GBP

### 1.1 How the UK account is built

- An IBKR UK client has a **principal trading account** carried by IBLLC (stocks, bonds, funds) and,
  linked to it, a **Covered Products account** carried by IBUK for "certain over-the-counter products,
  such as contracts for difference (CFDs) and precious metals, or non-US index futures and options".
  If one lacks cash, "we may transfer that cash" from the other. [IBKR] [services-guide]
- The IBUK agreement for carried products (form 6066, effective 2 November 2026) names "non-US index
  options" as a Covered Product. Clause H4.4.1: "if there is a deficit in your IBUK account, IBLLC can
  transfer excess funds from your IBLLC account to your IBUK Carried Account". [IBKR] [agreement-6066]
- So CAC 40 and AEX options sit in the IBUK-carried account, not in the IBLLC securities account.

### 1.2 The current rule: AutoFX, on by default for cash accounts

- IBUK and IBLLC client agreement (form 6207, 10 June 2026), G1.1: "You must buy stocks, options and
  other investment products using the currency in which the trade is denominated." G1.3: "If you have
  a cash account, our system will automatically convert funds in your account to the currency you
  need for your buy order". G3.1: "AutoFX applies by default to cash accounts". G3.3: "It is a
  currency trade timed to settle at the same time as your asset purchase." G3.4: the rate is "based on
  current market price" and may be adjusted "to compensate for any gap between timing of settlement
  of the currency conversion and settlement of your asset purchase". [IBKR] [agreement-6207]
- The agreement for carried products (the one that covers non-US index options) has the same
  section: G3.1 "AutoFX applies by default to cash accounts", G3.3 "our system will automatically
  convert funds in your account to the currency you need for your buy order". Its table of parts
  says Part G "applies only if your account includes the relevant features". [IBKR] [agreement-6066]
- IBUK Costs and Charges Summary (form 4378, 1 June 2026): "AutoFX is an automated currency conversion
  service designed for cash account holders who cannot borrow foreign currency to buy assets". [IBKR] [costs-4378]
- FAQ "What is AutoFX?": it "will only occur for cash accounts and only for buy orders"; the base
  currency is converted first; "AutoFX trades will only occur on the equity segment of an account";
  "AutoFX trades are not supported for FIX clients." [IBKR] [autofx]
- History: before the US move to T+1 (trade date 28 May 2024) a cash account had to hold the trade
  currency first. With T+1, "IBKR will no longer require customers to have cash in the trading currency
  of the stock in advance"; only IB Australia, IB Japan and IB Central Europe kept the old behaviour.
  [IBKR] [t1-change], [t1-date], [news-2024]
- **Setting name:** there is no switch. "Clients can avoid the application of AutoFX functionality by
  ensuring they have sufficient settled funds in the trade currency before placing an order."
  [IBKR] [autofx-optout]
- **Fee:** "IBKR will typically add or subtract (at its discretion) 0.03% to the exchange rate";
  "IBKR does not charge a separate commission for these automatic conversions". The IBKR UK spot
  currency page says the same of "the auto currency conversion service". [IBKR] [autofx], [autofx-comm], [fx-comm]
- **Sales and expiries are not converted back:** "IBKR will not automatically convert proceeds from
  sell orders into your base currency." Balances below USD 5 are swept into the base currency after
  settlement. [IBKR] [autofx-sell], [nonbase-sweep]
- **API:** the only stated exclusion is FIX. No IBKR page says whether TWS API orders trigger AutoFX
  (not confirmed, see 9). [IBKR] [autofx]

### 1.3 Statements that conflict with 1.2 (older or narrower pages, still online)

- "Only Non-US resident accounts opened through IMPACT are eligible for automatic currency
  conversion." [IBKR] [impact-auto]
- A cash account "must either first deposit the appropriate currency ... or perform a currency
  conversion via the IdealPro venue ... or it will be rejected", and conversions "must settle prior to
  the converted funds being available" (two business days). [IBKR] [cash-nonbase]
- "In a Cash account you will need to first execute a FX currency conversion order and then place an
  order for a contract denominated in a foreign currency." [IBKR] [fxhedge-cash]
- "Currency conversion orders can only be executed with the funds resting in the Securities segment
  ... If you have an approved UK Regulated account segment and trade any CFDs, OTC Metals or Non-US
  Index options, then the cash in that UK Regulated account segment must be manually transferred by
  the account holder back to the Securities segment in order to convert that cash to a different
  currency." [IBKR] [uk-regulated-convert]
- Read together with "only ... on the equity segment" in the AutoFX FAQ, these leave open whether a
  EUR index option bought in the IBUK-carried account is converted automatically or rejected for lack
  of EUR. The two client agreements say converted; the FAQ wording says maybe not.

### 1.4 Converting GBP to EUR by hand

- **Client Portal / IBKR Mobile:** Trade menu > "Convert Currency"; choose the currency held and the
  currency wanted, enter either amount, preview, submit. "This process creates a market order for the
  conversion." [IBKR] [convert-howto]
- **Any platform or the API:** an order in the pair. Only one symbol exists per pair. API contract:
  `symbol` = target currency, `secType` = `CASH`, `exchange` = `IDEALPRO`, `currency` = the other
  currency; the order can be sized in the second currency with `cashQty`. [IBKR] [convert-howto], [api-fx], [api-fx-cashqty]
- **IdealPro minimum:** USD 25,000 or equivalent; IBKR's size table gives EUR 20,000 and GBP 20,000.
  Smaller orders are odd lots: accepted, their limit prices are not shown in IdealPro, and they "will
  generally be executed at slightly inferior prices ranging from 1- 2 basis points outside the
  IdealPro quote"; "an Odd Lot order may take longer to get filled". [IBKR] [idealpro-min], [oddlot], [fx-sizes]
- **Commission:** 0.20 basis point of trade value, **minimum USD 2.00 per order** (first tier),
  charged in the base currency. [IBKR] [fx-comm]
  Arithmetic on those two schedules, for an illustrative GBP 500: converting it by hand costs the
  USD 2.00 minimum (about 0.3 %); AutoFX on the same amount costs about GBP 0.15 (0.03 %).
- **Settlement:** "Standard settlement period for currencies is T+2 (two business days), except for
  CAD/USD". A settlement date needs both central banks open, and most pairs do not settle on a USD
  holiday. [IBKR] [convert-howto], [fx-settle]
- **Unsettled EUR:** the opt-out FAQ says to convert "at least a day prior since forex settles on
  T+2"; without *settled* funds in the trade currency "an AutoFX transaction will automatically occur".
  Options settle T+1 (section 2), FX settles T+2, so a same-day manual conversion does not settle in
  time. [IBKR] [autofx-optout]
  [Secondary] Forum reports (stocks, May-June 2024 and October 2025): converting by hand and buying a
  T+1 instrument the same day produced an extra automatic sell-and-rebuy of the currency ("double
  automatic conversion"); waiting one day avoided it. [forum-12894], [forum-17429]
- **Limit on use:** "currency conversion (which is unrelated to any trading of instruments in your
  account)" is prohibited and can lead to restriction or closure. [IBKR] [agreement-6066] (A2.1.4)

## 2. Cash settlement and free riding

- **Settlement cycle:** "Options, futures, and some bonds: Settlement time: T+1". [IBKR] [settle-when]
- **Exchange terms** (monthly classes PXA and AEX; the daily and weekly classes were not re-read for
  this note): "Option premium: Payable in full by the buyer on the business day following a
  transaction." "Settlement: Cash Settlement based on the EDSP." "Settlement day: First business day
  after the Last Trading Day". AEX specification: "On the Last Trading Day, in-the-money options are
  automatically exercised, unless contrary instructions are received". [Euronext] [enx-pxa-spec], [enx-aex-spec]
- **Order check in a cash account:** "with a cash account, you need sufficient funds to complete the
  transaction when it settles before you submit an order to us" (B2.1.4); "Funds will be paid to your
  account only after positions are settled" (B2.9.4). [IBKR] [agreement-6066]
- **Buying power:** "In a Cash account, your buying power is equal to your settled cash balance";
  sale proceeds are not in buying power until settlement; "A real-time check for fully settled cash
  is performed during the Credit Check when entering a new order." [IBKR] [bp-cash], [cash-not-avail]
- **Withdrawals:** unsettled proceeds can be requested and are paid once settled. [IBKR] [withdraw-cash]
- **After a cash-settled expiry:** "The account's cash value is updated as soon as IBKR receives and
  processes the official closing Index settlement value"; the expiry appears in the Trade Confirmation
  with code "Ex" or "Ep" and in the statement section "Option Cash Settlements". (The FAQ is written
  around US options.) [IBKR] [expired-cash-settled]
- **Free riding, as IBKR applies it:** IBKR "uses an end of day check to see if a position was closed
  prior to its opening trade settlement date" and says this is stricter than the regulation requires.
  A violation "automatically puts the account into 'Cash Up Front' restriction for the next 90 days":
  new opening orders only with fully settled funds; closing is always allowed; closing another
  position before its opening trade settles extends the 90 days. [IBKR] [free-riding], [free-riding-violation], [free-riding-continue], [sell-cash]
- **Does it apply to IBKR UK?** "Cash accounts maintained with IBUK are subject to the U.S. Free
  Riding Rule as the accounts are introduced to and carried by IBL, a U.S. broker." [IBKR] [free-riding-ibuk]
  That sentence is about the IBLLC-carried account. No page says whether the check runs on index
  options carried by IBUK (not confirmed).
- **Two IBKR pages disagree on unsettled proceeds:** one says "New opening orders in Cash accounts
  only allow trading using the settled cash balance" [bp-cash]; the free-riding pages describe buying
  with same-day sale proceeds as allowed when no restriction is active, the violation being the sale
  of the new position before it is paid for [free-riding], [free-riding-howmuch]. [IBKR]
- **Open point for options bought and expiring the same day:** such a position ends before its
  opening trade settles (T+1). No IBKR page says whether an expiry counts as "closed" for the
  end-of-day check. A sale before expiry on the purchase day fits IBKR's wording of a violation.

## 3. Permissions, KID, market data

### 3.1 Trading permissions

- Four option levels. Level 2: "Everything in Level 1, plus covered options positions such as long
  calls/puts, long straddles/strangles and protective calls/puts." [IBKR] [options-levels]
- "Trading permissions are organized first by product and then by country"; set in Client Portal >
  Settings > Trading > Trading Permissions; they "may be driven by your Investment Objectives and/or
  your Financial Profile". [IBKR] [permissions-guide]
- A cash account "is not permitted to make investments with borrowed funds". An IBKR FAQ written for
  SIPP accounts lists what cash accounts may hold in options: "long calls or puts, covered calls,
  protective puts, short naked puts and call spread, put spread". [IBKR] [agreement-6066], [sipp-cash]
- Paper accounts carry the live account's settings: "Trading permissions, market data subscriptions,
  base currency, and other account configurations are the same as specified for your regular
  account." [IBKR] [paper-guide]
  [Local] The paper what-if check for one AEX option passed on 2026-12-11 (EURONEXT.md).

### 3.2 KID

- IBKR: PRIIPs "include ETFs, options, futures, Contract for Difference (CFDs), and structured
  products"; KIDs must be available to retail investors in the EEA and the UK; "we are required to
  block trading in a PRIIP if a KID is not available"; "if a KID is available in English all EEA and UK
  clients can trade the PRIIP product"; clients "are not required to access or acknowledge them prior
  to trading". Individuals are retail by default. [IBKR] [priips]
- Euronext "provides six KIDs, one for each of long futures, short futures, long call options, short
  call options, long put options, and short put options" for index derivatives, among others. The
  English "Index Option - Long Call" and "Index Option - Long Put" KIDs exist (creation date
  2026-11-30; manufacturers listed include Euronext Amsterdam and Euronext Paris). [Euronext] [enx-kid], [enx-kid-product], [kid-long-call], [kid-long-put]
- UK rule change: "The optional transition period for the CCI regime will begin when the legislation
  commences on 6 April 2026"; "The rules in this PS will come into effect on 8 June 2027." IBKR's FAQ
  still describes the KID rule. [FCA] [fca-cci]

### 3.3 Market data for live quotes through the API

- IBKR UK price list, non-professional: **"Euronext Group Retail Derivatives (L1)": Fee Waived**
  (futures and options, streaming); **"Euronext Group Retail Derivatives (L2)": EUR 1.00**;
  "Euronext Legacy Retail Cash & Indices (L2)": EUR 3.00, which "Includes All Indices, Euronext Cash
  Level 2, Oslo Bors Cash Level 2, and Level 1 data for Euronext Equities and Index Derivatives".
  Professional rates differ (Equity & Index Derivatives L2 EUR 45.50; Indices L1 EUR 25.00). [IBKR] [md-pricing]
- "Level 1 market data subscriptions provide: live watchlist data, tick-by-tick data, historical bar
  data, historical tick data." "Level 2 market data subscriptions only are needed for market depth."
  [IBKR] [md-requirements]
- API conditions: IBKR Pro account; "Clients should have $500 USD in their account in addition to the
  cost of all market data subscriptions"; the subscription made in Client Portal; and the **Market
  Data API Acknowledgement** enabled, without which "users will receive errors from their market data
  requests stating that market data is not subscribed". [IBKR] [md-requirements], [md-api-ack]
- "Trading accounts with less than USD 500 (or non-USD equivalent) in equity will have their market
  data turned off" until equity is back above it. [IBKR] [md-pricing]
- Data is per username. A live user can share its data with one paper user; "To receive market data
  through the Live and Paper user at the same time, both Trader Workstation or IB Gateway instances
  must run on the same machine." Error 10197 "No market data during competing session" means live and
  paper both ask for live data; "preference would be given to the live account". [IBKR] [md-users], [md-paper], [error-codes]
- 100 market data lines by default; with 100 lines: 5 tick-by-tick and 3 market depth subscriptions.
  [IBKR] [md-lines]

## 4. API order mechanics on MONEP and FTA

### 4.1 Order types and time in force

- IBKR's exchange listing gives the same list for MONEP and FTA (options and futures). **Native:**
  Limit, Immediate Or Cancel, Good Till Cancel, Quote Request. **Simulated by IBKR:** Market, Market
  To Limit, Good Till Date, Good Till Time, Good After Time, Stop, Stop Limit, Trailing types, Market
  and Limit If Touched, One Cancels All, Conditional, Iceberg, Hidden, Scale, Basket, Volatility,
  Relative, Pegged To Stock, Pegged To Benchmark, Adjustable Stop. Fill Or Kill and All Or None are in
  neither list. [IBKR] [exchange-listing] (data: [ordertypes-monep], [ordertypes-fta])
- IBKR's order-type catalogue: IOC covers options, "US and Non-US Products"; GTC and GTD the same;
  **Fill or Kill: "Options Only", "US Products Only"**; **All or None: "US Products Only"**;
  **Spreads: "US Products Only", "TWS Only"**. [IBKR] [ordertypes-catalogue]
- IBKR's generic TIF matrix marks DAY, GTC, GTD, IOC and FOK as supported for option limit orders,
  with the caveat "Index options on some exchanges are restricted to DAY, GTC and IOC." The API docs
  point to this matrix for TIF support. [IBKR] [tif-matrix], [api-order-limits]
- GTD by the API: `tif` = `GTD` with `goodTillDate`, or `duration` in seconds. [IBKR] [api-order-ref]
- The exchange itself: Optiq derivatives accept Limit, Market, Stop orders with validity Day, GTC,
  GTD, IOC, FOK; market orders "do not rest in the order book, therefore they must be submitted with
  an IOC validity". [Euronext] [enx-htmw] (section 4.1)
- "If an order behavior is not possible through Trader Workstation, it is not available in the TWS
  API". [IBKR] [api-order-limits]

### 4.2 Combos (BUY call + BUY put as one order)

- API form: contract `secType` BAG with one `ComboLeg` per leg (conId, ratio, action, exchange) and
  one net limit price; "Although a combination/spread order is constructed of separate legs, it is
  executed as a single transaction if it is routed directly to an exchange. For combination orders
  that are SmartRouted, each leg may be executed separately". Non-guaranteed combos carry
  `NonGuaranteed` = 1 in `smartComboRoutingParams`. [IBKR] [api-combo-limit], [api-combos]
- TWS guide: "Some exchanges that currently support native combination orders (which means they
  execute the legs together as one transaction) include: ISE, ONE, DTB (Euro)". MONEP and FTA are not
  named; the list says "include". [IBKR] [combo-notes]
- IBKR's catalogue tags Spreads "US Products Only" but lists "Combos" under Direct Routing for "US and
  Non-US Products". [IBKR] [ordertypes-catalogue]
- The exchange: straddle ("Buy put, buy call at same strike") and strangle ("Buy put, buy call at
  higher strike") are recognised strategies; which are enabled per contract is in Euronext's daily
  Contract Standing Data file. "Trading a strategy allows all trades on all strategy legs to be
  executed simultaneously at the same time under the exact same market conditions." [Euronext] [enx-strategies], [enx-htmw]
- CAC 40 and AEX options list only on MONEP and FTA (`allExchanges` in IBKR's public data), so there
  is no SMART route to build a synthetic combo across venues. [IBKR] [secdef]
- Paper has "Limited combo trading". [IBKR] [paper-faq]
- Result: no IBKR page says that a BAG on MONEP or FTA is accepted, native, or guaranteed (see 9).

### 4.3 Minimum price increments

| Class | Central order book tick | Sources |
|---|---|---|
| CAC 40 options (monthly, weekly, daily, end of month) | 0.10 at every price (EUR 1 per contract) | [Euronext] [enx-ticks], [enx-pxa-spec]; [IBKR] [secdef] |
| AEX options (monthly, weekly, daily, end of month, mini) | 0.01 below 1.50; 0.05 from 1.50 ("Tick Table 4") | [Euronext] [enx-ticks]; [IBKR] [secdef] |

- IBKR's public data for one daily of 14 December 2026 in each market returned the same rules.
  Through the API: `minTick` in contract details is only the smallest increment; the full rule comes
  from `reqMarketRule` with the id in `marketRuleIds`. A price off the grid gets error 110. [IBKR] [api-min-tick], [error-codes]

### 4.4 Settings in IB Gateway that block or warn on API orders

- **Read-Only API** (Configure > Settings > API > Settings): "By default, 'Read Only' is enabled as an
  additional precautionary measure. Information about orders is not available to the API when
  read-only mode is enabled." For orders: "Disable 'Read-Only API'". Binding manual orders with
  `reqOpenOrders` is also rejected in read-only mode. [IBKR] [api-initial-setup], [api-settings], [api-open-orders]
- **Precautions** (API > Precautions): "Bypass Order Precautions for API orders" and eight narrower
  bypass boxes. In the config schema: `bypassOrderPrecautions` "If set to true, all order precautions
  will be bypassed and directly submitted without warning"; `bypassRedirectOrderWarning` "direct
  routed orders will be submitted without warning". [IBKR] [api-precautions], [api-precautions-config]
- **What the precautions are:** size limit, total value limit, percentage off the market, number of
  ticks; set under Presets in TWS; a breach asks for confirmation in TWS. [IBKR] [precaution-faq], [size-limit-faq], [precaution-define]
- **API errors tied to them:** 109 "Price is out of the range defined by the Percentage setting ...
  The order will not be transmitted."; 163 percentage constraint; 164 "There is no market data to
  check price percent violations."; 382 number of ticks; 383 "The size specified violates the size
  constraint specified in the default order settings." Also 201 "Order rejected - Reason:", 202
  "Order cancelled - Reason:", 10311/10329 direct-routing notices. [IBKR] [error-codes]
- From TWS API 10.44 the settings can be read and changed over the API (`reqConfigProtoBuf`,
  `updateConfigProtoBuf`): API settings, precautions, Lock and Exit. "The Read-Only setting within TWS
  must be manually disabled before any configuration updates will be permitted." [IBKR] [api-setting-mgmt], [api-settings-config], [lock-exit-config]
- **Rate limits:** 50 requests per second at 100 data lines; error 100 beyond. [IBKR] [api-pacing]
- **Order Efficiency Ratio:** "(Order Submissions + Order Revisions + Order Cancellations) / (Executed
  Orders + 1)"; "An OER above 20 is generally considered excessive"; repeat cases "may be subject to
  trade restrictions". IBKR says it does not target "the client who submits 200 orders and receives 10
  executions". [IBKR] [oer]

## 5. Commissions and fees (IBKR UK price list)

| | CAC 40 options (France, index options) | AEX options (Netherlands, EUR index options) |
|---|---|---|
| Fixed | EUR 1.50 per contract, third-party fees: none | EUR 1.50 per contract ("Fixed (Except Mini-AEX)"); Mini AEX EUR 0.30 |
| Tiered, up to 1,000 contracts a month | EUR 0.90 plus exchange and clearing | EUR 0.90 plus exchange and clearing |
| Exchange + clearing (Tiered) | 0.20 + 0.13 | 0.31 + 0.05 ("EOE Options"); mini 0.08 + 0.015 |
| IBKR's worked example | "1 CAC40 Index Option = ... EUR 0.90 + ... EUR 0.20 + ... EUR 0.13 + ... EUR 0.00 = EUR 1.23" | none for index options; the sum of the table rows is 0.90 + 0.31 + 0.05 = 1.26 |

Sources: [IBKR] [options-comm], [fees-monep], [fees-amsterdam].

- The rate does not depend on the multiplier: the EUR 10 CAC 40 contract and the EUR 100 AEX contract
  both cost EUR 1.50 under Fixed. Lower tiers: 0.60 (1,001-10,000), 0.40, 0.25. [IBKR] [options-comm]
- "European Index Options are considered part of the Futures pricing scheme ... Clients wishing to
  receive the Tier commissions for European and Asian Index Options must select tiered pricing for
  Futures & FOPs through Client Portal." [IBKR] [options-comm]
- **Minimum per order:** a minimum (EUR 1.00) is listed only for European *stock* options under the
  tiered model; none is listed for index options. [IBKR] [options-comm]
- **Modify:** "Modified orders will be treated as the cancellation and replacement of an existing
  order with a new order." [IBKR] [options-comm]
- **Cancel/modify fees:** the EMEA futures/options table lists only DTB and SOFFEX (API: EUR 0.25 per
  order). Nothing is listed for MONEP or FTA. Amsterdam: "Maximum Exchange fee of EUR 186.25 per
  order". [IBKR] [other-fees], [fees-amsterdam]
- **Exercise and expiry:** "Non-US Index Options: Charged standard option commissions on exercise or
  assignment. No charges on lapsed/expired contracts." "IBKR does not charge an option exercise or
  assignment fee." [IBKR] [other-fees]
- VAT or similar taxes "will be separately applied to commissions and services, where applicable".
  [IBKR] [fx-comm]
- [Local] Paper, 2026-12-14: one AEX daily option bought, commission report EUR 1.50 (the Fixed rate).

## 6. Paper trading: what IBKR says about the simulation

- "Orders transmitted in a paper trading account are not sent to an exchange for execution."
  "Trades entered into a paper trading account will not actually execute on any exchange or settle at
  a clearing house. However, the simulated price of the executions will be determined by real market
  prices and sizes." [IBKR] [paper-faq], [paper-guide]
- "IBKR is simulating not only the trader's functionality and the market, but also the role of the
  exchange." [IBKR] [paper-faq]
- Listed differences: "Fills are simulated from the top of the book; no deep book access."; "Limited
  combo trading."; "Stops and other complex order types are always simulated"; no support for some
  types, among them Auction and RFQ; "The trade simulator will reject the remainder of any
  exchange-directed market order that partially executes"; market orders with no quote on the other
  side are held until data arrives. [IBKR] [paper-faq], [paper-guide]
- "order execution behavior is not indicative of real world trading conditions. The paper accounts
  should be used exclusively for understanding how tools function." [IBKR] [api-order-limits]
- Paper accounts start with USD 1,000,000 of equity; the cash can be reset to up to five times the
  live account's value (requests before 4 pm ET take effect the next business day). [IBKR] [paper-guide]
- The paper account has its own credentials: "While the Live username can typically be used for
  Trader Workstation, accessing Third Party Platforms or the Web API require the direct Paper
  credentials." [IBKR] [paper-credentials]
- On fills that do not match the market: "The exchange has an anonymous book and orders are matched
  anonymously. With the simulated account we are trying to simulate the role that in the real
  markets is played by the exchange. While these fills may or may not be within the bounds of the
  live market at the time, in no way is it indicative of what would happen in the real market."
  [IBKR] [paper-exec]

## 7. IB Gateway operations: two sessions, daily restart, weekly login

### 7.1 What IBKR documents

- **Daily restart:** "Both TWS and IBGW were designed to be restarted daily." TWS "is configured to
  automatically log off each day at 11:45 PM local time"; the time is set under Lock and Exit.
  "Set Auto Restart Time - Specify a time of day for the application to automatically restart
  (without authentication requirements)." For IB Gateway: Configure > Settings > Lock and Exit >
  Auto Restart, and it "will attempt to restart daily during the week without any required
  intervention by the user". [IBKR] [download-tws], [autologoff-faq], [lock-exit]
- **Weekly login:** auto-restart "will require manual authentication once a week, the first time you
  log into the platform after the security tokens have been invalidated. This security process occurs
  each Sunday at 1:00 am ET." [IBKR] [auto-restart]
  01:00 ET is 06:00 UK time for most of the year and 05:00 in the weeks when US and UK clocks change
  on different dates.
  Other IBKR pages word it differently: "The weekly authentication cycle starts on every Monday";
  "After the nightly server reset on Saturday night it will be necessary to again enter security
  credentials"; "from Sunday to Sunday". A failed weekly login shows "Soft token=0 received instead
  of expected permanent". [IBKR] [reauth], [download-tws], [autologoff-faq]
- **What can break the restart:** a machine asleep or without power at the restart time; operating
  system updates that reboot it; "In rare cases--for example for security reasons--we may need to
  revoke the authentication token"; and "auto-restart works best with OFFLINE versions", because in
  others "a failure of the automatic update ... may result in an interruption of the automatic
  restart". [IBKR] [auto-restart]
  [Local] The gateway here is the self-updating "stable" channel (`~/Jts/ibgateway/stable`).
- **Server resets:** daily, Sunday to Friday: Europe 06:25-07:45 CET, North America 00:15-01:45 ET;
  Saturday 00:00-02:00 ET for all regions. "During a reset period, there may be an interruption in
  the ability to log in or manage orders. Existing orders (native types) will operate normally
  although execution reports and simulated orders will be delayed until the reset is complete."
  [IBKR] [system-status]
- **Settings directory:** at login, "More Options" lets one "specify settings directory, host and
  port". The older help page: "Settings Directory - By default, TWS files are saved in C:\Jts. If you
  would like to change the location of your TWS settings files, use the Browse button". [IBKR] [login-guide], [login-old]
- **Several instances on one computer:** possible "if each is configured with a different API socket
  port number"; each accepts up to 32 API clients. [IBKR] [connectivity]
- **One username, one trading session:** "It is not possible to login to multiple trading
  applications simultaneously with the same username." Further: "If TWS or IBGW is logged in with a
  username that is used to login to Client Portal during that session, that application will not be
  able to automatically reconnect to the server after the next disconnection (such as the server
  reset)", and a paper session "will not ... receive market data if it is sharing data from a live
  user which is used to login to Client Portal". IBKR's remedy is an additional username. [IBKR] [multi-apps]
  This differs from our note in EURONEXT.md that the web Client Portal is harmless to the gateway.
- **Login and 2FA:** "the user must manually enter their username and password into a login window.
  For security reasons, a headless session of TWS or IBGW without a GUI is not supported". "Two Factor
  Authentication (2FA) is required for all users"; supported for API use: IB Key, SMS, DSC+.
  [IBKR] [download-tws], [api-2fa]
- So API order placement needs a running, authenticated gateway. IBKR documents no 2FA prompt at the
  daily restart; one full login is needed after each Sunday's invalidation, after a token revocation,
  or after any shutdown that is not the scheduled restart.

### 7.2 How the restart token works (not documented by IBKR)

- [Local] At its restart time the standalone gateway starts its own launcher again with these
  arguments (process list, 2026-12-15):
  `"~/Jts/ibgateway/stable/ibgateway" "-J-DCHANNEL=stable" "-J-DchannelChanged=false" "-J-DjtsConfigDir=<settings dir>" "-J-Drestart=<user settings subfolder>"`.
- [Local] The new process logs "Running in auto-restart mode: restoring session token and session
  ID", reads `<settings dir>/<user settings subfolder>/autorestart` (a descriptor: restart type DAILY,
  session id, session token, `paperMode`), deletes the file, and authenticates with that token. No
  password, no IB Key. The launcher reports `jtsConfigDir` among its properties at every start.
- [Secondary] IBC's start script does the same from outside: it passes `-DjtsConfigDir=<settings
  path>`, searches the settings path for a file named `autorestart` one folder down, and passes
  `-Drestart=<that folder>`: "autorestart file found ...: authentication will not be required".
  [ibc-script]
- [Secondary] "TWS's auto-restart mechanism does not operate if TWS is shut down other than at the
  auto-restart time: for example via the File | Exit menu, or due to power failure or a program bug."
  Credentials "will be invalidated at the start of the next week". [ibc-guide]
- [Secondary] The IBC project was retired on 1 September 2026 and its repository archived. [ibc-readme]

### 7.3 Two gateways sharing one settings directory

- [Secondary] IBC guide: TWS keeps a settings folder per username, but "there are some files that TWS
  creates while running that are not separated by username in this way, and only one instance of TWS
  can access them at a time". "to have multiple IBC instances operating simultaneously, you need to
  create a separate start script for each instance with a different setting for TWS_SETTINGS_PATH."
  The program files need not be copied. Log folders must differ too. [ibc-guide]
- [Secondary] IBC script, when it finds more than one token file: "IBC can't determine which is the
  right one, so they've all been deleted. Full authentication will be required. If you have two or
  more TWS/Gateway instances with the same setting for TWS_SETTINGS_PATH, you should ensure that they
  are configured with different autorestart times". [ibc-script]
- [Local] Here both gateways run from one install with settings directory `~/Jts`. Shared by both:
  `jts.ini`, `xmlopt.dat` and `launcher.log`. `jts.ini` holds one value each, last writer wins, for
  `tradingMode` (it read `p`), `Restart` and the server `Peer` (which differed between two starts
  three minutes apart). `UserNameToDirectory` is one line naming both folders. There is a single
  `[u:<folder>] AutoRestart=1` section, and it names the live user's folder only.
- [Local] A paper login made with the live username is filed by the launcher under the *live* user's
  folder name until login completes; the session's settings then go to a second folder. The launcher
  printed "Daily auto-restart is enabled." for every paper login, including the first one on
  11 December, which was before auto restart had been set in the paper gateway (EURONEXT.md). So
  that line reflects the shared flag, not the paper session's own setting.
- [Local] 14 December, 23:45:00: both gateways saved their settings in the same second (the paper one
  exited first, the live one a second later). One restart followed, at 23:45:03, for the live user's
  folder, with a descriptor saying `paperMode=false`; the live session was restored from its token.
  No restart was started for the paper session; it returned at 23:48 from a fresh start (no restart
  arguments, launched from the desktop) with a full login. No token file was left behind. On 11 December the same happened, but that paper gateway
  was new and still on its default log-off, so only 14 December is evidence.
- The cause is not established. The log fits two explanations: the two sessions collide on shared
  restart state, or the paper gateway's own Lock and Exit setting was log-off, not restart.
  `LockAndExitConfig.autoLogoffType` ("logoff" or "restart") can be read over the API from 10.44.
  [IBKR] [lock-exit-config]

### 7.4 Staggering the restart, and separating the sessions

- The restart time is set in each gateway under Configure > Settings > Lock and Exit. [IBKR] [lock-exit], [autologoff-faq]
  Whether two gateways that share one settings directory can hold two different times was not
  checked: the restart flag in `jts.ini` is shared (7.3) [Local].
- Means of separation that exist: a different settings directory chosen at login (More Options)
  [IBKR] [login-guide]; the paper account's own username [IBKR] [paper-credentials]; different
  restart times [Secondary] [ibc-script]. IBKR documents none of them as a cure for this case; only
  IBC's guide prescribes the separate directory. The `-J-DjtsConfigDir=` launcher argument is what
  the gateway itself uses at restart [Local]; IBKR does not document it.
- A session restarted by the gateway keeps the settings directory it was started with, since the
  restart command carries `-J-DjtsConfigDir` [Local].

### 7.5 API connections and orders across the restart

- The API socket closes when the gateway exits: `connectionClosed`, or error 507 in Java; the client
  must reconnect. Error 1100 is loss of the link between the gateway and IBKR, 1101/1102 its return
  with or without market data subscriptions kept, 2110 a break that "will be restored automatically".
  [IBKR] [api-broken-socket], [error-codes]
- "Orders submitted via the TWS API will always be bound to the client application (i.e. client Id)
  they were submitted from"; after reconnecting with the same client id, `reqOpenOrders` returns its
  active orders. [IBKR] [api-open-orders]
- "Maintain and resubmit orders when connection is restored" is on by default: "all orders received
  while connectivity is lost will be saved and automatically resubmitted"; it covers "a network
  disconnect or the auto-restart behavior"; but "if the Trader Workstation is closed during this time,
  the orders are deleted regardless of the setting". [IBKR] [order-resubmit]
- Orders sent with `transmit` false exist only in that session "and will be cleared on restart".
  [IBKR] [api-place-order]
- Native order types working at the exchange keep operating during IBKR's server resets (7.1). No
  IBKR page states in so many words what happens to a working order when the gateway itself restarts.
- Euronext index options trade 09:01-17:30 CET (expiring series until 16:00), so a DAY order is gone
  before a late-evening restart. [Euronext] [enx-pxa-spec], [enx-aex-spec]

## 8. Market data latency through the API

- `reqMktData` "is not tick-by-tick but consists of aggregate snapshots taken several times per
  second". Interval table: US stocks, futures, bonds, indices 250 ms; US options 100 ms; forex 5 ms;
  **"All Other Products 250ms"**. "a given tick will only update as frequently as its interval
  allows". [IBKR] [api-streaming]
- `reqTickByTickData`: **"Real time tick-by-tick data is not available for options."** Also not for
  combos; for indices "only provided for CME indexes"; one request per instrument per 15 seconds; at
  most 5 % of the user's data lines (5 at 100 lines). Types: `Last`, `AllLast`, `BidAsk`, `MidPoint`.
  So tick-by-tick BidAsk is not available for Euronext options. [IBKR] [api-tick-by-tick], [md-lines]
- Market depth (`reqMktDepth`): "Unlike Top Market Data (Level I), market depth data is sent without
  sampling or filtering, however we cannot guarantee that every price quoted for a particular
  security will be displayed." It needs a Level 2 subscription, is limited to 3 instruments at 100
  lines, and is not supported for combos. `reqMktDepthExchanges` lists the venues that offer it.
  [IBKR] [api-depth], [md-requirements], [md-lines]
- A snapshot request returns "the most recent available data from the past 11 seconds". [IBKR] [api-streaming]
- Expired options have no historical data in the API. [IBKR] [api-md-limits]

## 9. Not confirmed

1. **AutoFX on an index option.** The agreements say cash accounts are converted automatically, and
   the carried-products agreement (which covers non-US index options) contains the clause. The AutoFX
   FAQ limits it to "the equity segment"; an older FAQ says cash in the UK-regulated segment cannot be
   converted there. Open: is a EUR index option bought with only GBP accepted, and where does the
   conversion appear. A live account statement after the first trade would show it.
2. **AutoFX for TWS API orders.** IBKR excludes only FIX clients; nothing names the TWS API.
3. **Unsettled EUR from a same-day manual conversion.** IBKR's wording requires *settled* funds;
   forum reports describe a second, automatic conversion. Not tested for options.
4. **When T+1 cash counts as settled** during the next day, for sale proceeds and for expiry cash
   alike. No IBKR page gives a time of day.
5. **Free riding on IBUK-carried index options**, and whether a purchase that expires the same day is
   treated as "closed before settlement". IBKR's pages on unsettled proceeds also disagree with each
   other.
6. **FOK on MONEP/FTA.** Euronext supports it; IBKR's listing omits it and its catalogue says "US
   Products Only"; its generic TIF matrix says supported for options. The `orderTypes` field of
   `reqContractDetails` for one option would show what IBKR accepts.
7. **Combos on MONEP/FTA:** accepted or not, native Euronext strategy or legged by IBKR, guaranteed or
   not. Also whether the daily classes have straddle and strangle strategies enabled at Euronext.
8. **Exercise charge in practice** for an in-the-money CAC 40 or AEX expiry: IBKR says "standard
   option commissions"; whether exchange or clearing exercise fees are added under Tiered is not
   itemised.
9. **Default precautionary limits** in a fresh IB Gateway and whether they can be changed there
   (IBKR describes them under TWS Presets). A one-lot paper order was accepted on 2026-12-14
   [Local]; that gateway's precaution settings were not inspected.
10. **Paper against live for cash rules:** whether the paper account reproduces AutoFX, settled-cash
    checks and free-riding restrictions.
11. **Why the paper gateway does not restart** next to the live one (7.3), and which separation cures
    it: own settings directory, own restart time, or the paper username.
12. **The exact weekly cut-off.** "Sunday at 1:00 am ET" (TWS guide) against "starts on every Monday"
    and "Saturday night" (API docs).
13. **`-J-DjtsConfigDir=`** as a supported way to start the gateway: seen in IBC and in the
    gateway's own restart command, absent from IBKR's documentation.
14. **Market depth for MONEP and FTA options** through the API: availability and real update rate.
15. **Which reset schedule** (Europe or North America) applies to this account's server.
16. **KID or CCI product summary:** how IBKR applies the UK change between April 2026 and June 2027.
    The FCA consultation CP26/24 on the transition was not read.
17. **Client Portal and the gateway:** IBKR's docs say a Client Portal login with the gateway's
    username stops the gateway reconnecting after its next disconnection; not observed here so far.

## 10. Sources

IBKR pages were read on 2026-12-15 from interactivebrokers.co.uk where a UK version exists. Two
pages could not be fetched (IBKR Campus returned 403/502) and are not used.

[services-guide]: https://www.interactivebrokers.co.uk/en/accounts/forms-and-disclosures-services-guide.php
[agreement-6066]: https://www.interactivebrokers.co.uk/Universal/servlet/Registration_v2.formSampleView?formdb=6066
[agreement-6207]: https://www.interactivebrokers.co.uk/Universal/servlet/Registration_v2.formSampleView?formdb=6207
[costs-4378]: https://www.interactivebrokers.co.uk/Universal/servlet/Registration_v2.formSampleView?formdb=4378
[autofx]: https://www.interactivebrokers.co.uk/support/faq/content/autofx-642225504
[autofx-optout]: https://www.interactivebrokers.co.uk/support/faq/content/opt-out-autofx-functionality-642225596
[autofx-comm]: https://www.interactivebrokers.co.uk/support/faq/content/autofx-transactions-subject-commissions-commission-642225654
[autofx-sell]: https://www.interactivebrokers.co.uk/support/faq/content/will-autofx-apply-sell-orders-642225540
[t1-change]: https://www.interactivebrokers.co.uk/support/faq/content/will-change-t-2-t-630983580
[t1-date]: https://www.interactivebrokers.co.uk/support/faq/content/will-settlement-cycle-change-t-630983556
[news-2024]: https://www.interactivebrokers.com/en/general/communiques/2024/2024-vol23.php
[fx-comm]: https://www.interactivebrokers.co.uk/en/pricing/commissions-spot-currencies.php
[nonbase-sweep]: https://www.interactivebrokers.com/support/faq/content/automatically-convert-non-base-currency-104943015
[impact-auto]: https://www.interactivebrokers.com/support/faq/content/there-automatic-currency-conversion-cross-226101733
[cash-nonbase]: https://www.interactivebrokers.co.uk/support/faq/content/convert-long-cash-balance-non-1112355509
[fxhedge-cash]: https://www.interactivebrokers.co.uk/support/faq/content/use-fx-hedge-order-cash-41561291
[uk-regulated-convert]: https://www.interactivebrokers.co.uk/support/faq/content/convert-currency-resting-uk-regulated-46309535
[convert-howto]: https://www.interactivebrokers.co.uk/support/faq/content/convert-currency-interactive-brokers-ibkr-111454768
[api-fx]: https://www.interactivebrokers.com/docs/tws-api/contracts/fx-pairs
[api-fx-cashqty]: https://www.interactivebrokers.com/docs/tws-api/order-types/forex-cash-quantity-order
[idealpro-min]: https://www.interactivebrokers.co.uk/support/faq/content/idealpro-minimum-mean-65996956
[oddlot]: https://www.interactivebrokers.co.uk/support/faq/content/odd-lot-fx-transactions-1163260635
[fx-sizes]: https://www.interactivebrokers.co.uk/en/trading/forexOrderSize.php
[fx-settle]: https://www.interactivebrokers.co.uk/support/faq/content/forex-settlement-cycle-35807762
[forum-12894]: https://forum.mustachianpost.com/t/ibkr-behaves-weirdly-when-converting-currency-and-immediately-buying-with-a-cash-account/12894
[forum-17429]: https://forum.mustachianpost.com/t/ibkr-automatic-vs-manual-currency-conversion-fees-and-settlement-considerations/17429
[settle-when]: https://www.interactivebrokers.co.uk/support/faq/content/will-trades-settle-32643083
[enx-pxa-spec]: https://live.euronext.com/en/product/index-options/PXA-DPAR/contract-specification
[enx-aex-spec]: https://live.euronext.com/en/product/index-options/AEX-DAMS/contract-specification
[bp-cash]: https://www.interactivebrokers.co.uk/support/faq/content/buying-power-less-than-available-699740704
[cash-not-avail]: https://www.interactivebrokers.co.uk/support/faq/content/cash-not-available-trading-cash-699747534
[withdraw-cash]: https://www.interactivebrokers.co.uk/support/faq/content/determines-much-cash-available-withdrawal-32647712
[expired-cash-settled]: https://www.interactivebrokers.co.uk/support/faq/content/see-settlement-price-expired-cash-43905723
[free-riding]: https://www.interactivebrokers.co.uk/support/faq/content/free-riding-rule-1163245617
[free-riding-violation]: https://www.interactivebrokers.co.uk/support/faq/content/free-riding-violation-cash-account-699745149
[free-riding-continue]: https://www.interactivebrokers.co.uk/support/faq/content/continue-trading-if-account-has-721369844
[free-riding-howmuch]: https://www.interactivebrokers.co.uk/support/faq/content/much-cash-use-new-orders-61920295
[free-riding-ibuk]: https://www.interactivebrokers.co.uk/support/faq/content/will-subject-u-s-free-126537352
[sell-cash]: https://www.interactivebrokers.co.uk/support/faq/content/am-unable-use-cash-after-29079698
[options-levels]: https://www.interactivebrokers.co.uk/en/trading/products-options.php
[permissions-guide]: https://www.ibkrguides.com/clientportal/tradingpermissions.htm
[sipp-cash]: https://www.interactivebrokers.co.uk/support/faq/content/products-trading-permissions-may-have-54134378
[paper-guide]: https://www.ibkrguides.com/clientportal/aboutpapertradingaccounts.htm
[paper-faq]: https://www.interactivebrokers.co.uk/support/faq/content/limitations-paper-trading-account-35807733
[paper-exec]: https://www.interactivebrokers.co.uk/support/faq/content/received-execution-paper-trading-account-1112354621
[paper-credentials]: https://www.interactivebrokers.com/docs/market-data/finding-paper-credentials
[priips]: https://www.interactivebrokers.co.uk/support/faq/content/priips-regulation-1136192471
[enx-kid]: https://live.euronext.com/en/resources/key-information-document
[enx-kid-product]: https://live.euronext.com/en/resources/key-information-document/product-level
[kid-long-call]: https://kids.euronext.com/sites/default/files/kids-products/index_option_long_call_en.pdf
[kid-long-put]: https://kids.euronext.com/sites/default/files/kids-products/index_option_long_put_en.pdf
[fca-cci]: https://www.fca.org.uk/publications/policy-statements/ps25-20-supporting-informed-decision-making-final-rules-consumer-composite-investments
[md-pricing]: https://www.interactivebrokers.co.uk/en/pricing/market-data-pricing.php
[md-requirements]: https://www.interactivebrokers.com/docs/market-data/requirements
[md-api-ack]: https://www.interactivebrokers.com/docs/market-data/compliance/api-acknowledgement
[md-users]: https://www.interactivebrokers.com/docs/market-data/market-data-users
[md-paper]: https://www.interactivebrokers.co.uk/support/faq/content/market-data-considerations-paper-trading-1136176599
[md-lines]: https://www.interactivebrokers.com/docs/market-data/market-data-lines
[error-codes]: https://www.interactivebrokers.com/docs/tws-api/doc/error/codes
[exchange-listing]: https://www.interactivebrokers.co.uk/en/trading/products-exchanges.php
[ordertypes-monep]: https://www.interactivebrokers.co.uk/webrest/orderTypes/MONEP?exchangeId=MONEP
[ordertypes-fta]: https://www.interactivebrokers.co.uk/webrest/orderTypes/FTA?exchangeId=FTA
[ordertypes-catalogue]: https://www.interactivebrokers.co.uk/en/trading/ordertypes.php
[tif-matrix]: https://www.interactivebrokers.com/support/faq/content/tif-matrices-1687427595
[api-order-limits]: https://www.interactivebrokers.com/docs/tws-api/order-types/limitations
[api-order-ref]: https://www.interactivebrokers.com/docs/tws-api/ref/order
[enx-htmw]: https://connect.euronext.com/sites/default/files/it-documentation/Euronext%20Derivatives_How%20the%20Market%20Work_v5.4.pdf
[enx-strategies]: https://euronext.com/sites/default/files/2024-07/tp_annexe_two_recognised_strategies_en_20240729_strip_strategy_final.pdf
[api-combo-limit]: https://www.interactivebrokers.com/docs/tws-api/order-types/combo-limit
[api-combos]: https://www.interactivebrokers.com/docs/tws-api/contracts/combos-spreads
[combo-notes]: https://www.ibkrguides.com/traderworkstation/notes-on-combination-orders.htm
[secdef]: https://www.interactivebrokers.co.uk/portal.proxy/v1/mkt/trsrv/secdef?conids=954323242,954322598
[enx-ticks]: https://live.euronext.com/sites/default/files/documentation/product/euronext-financial-derivatives-tick-sizes20260526.xlsx
[api-min-tick]: https://www.interactivebrokers.com/docs/tws-api/doc/orders/minimum-price-increment
[api-initial-setup]: https://interactivebrokers.github.io/tws-api/initial_setup.html
[api-settings]: https://www.interactivebrokers.com/docs/tws-api/doc/api-settings
[api-open-orders]: https://www.interactivebrokers.com/docs/tws-api/doc/order-management/open-orders
[api-precautions]: https://www.interactivebrokers.com/docs/tws-api/doc/tws-settings/order-precautions
[api-precautions-config]: https://www.interactivebrokers.com/docs/tws-api/protobuf/api-precautions-config
[api-settings-config]: https://www.interactivebrokers.com/docs/tws-api/protobuf/api-settings-config
[api-setting-mgmt]: https://www.interactivebrokers.com/docs/tws-api/doc/setting-management
[lock-exit-config]: https://www.interactivebrokers.com/docs/tws-api/protobuf/lock-and-exit-config
[precaution-faq]: https://www.interactivebrokers.co.uk/support/faq/content/change-precautionary-settings-tws-23599336
[size-limit-faq]: https://www.interactivebrokers.co.uk/support/faq/content/order-size-exceeds-size-limit-56697269
[precaution-define]: https://interactivebrokers.co.uk/en/software/tws.bak/usersguidebook/configuretws/define_precautionary_settings.htm
[api-pacing]: https://www.interactivebrokers.com/docs/tws-api/doc/pacing-limitations
[oer]: https://www.interactivebrokers.co.uk/support/faq/content/order-management-overview-1163249919
[options-comm]: https://www.interactivebrokers.co.uk/en/pricing/commissions-options.php
[fees-monep]: https://www.interactivebrokers.co.uk/en/accounts/fees/MONEP.php
[fees-amsterdam]: https://www.interactivebrokers.co.uk/en/accounts/fees/AMSTERDAM.php
[other-fees]: https://www.interactivebrokers.co.uk/en/pricing/other-fees.php
[download-tws]: https://www.interactivebrokers.com/docs/tws-api/doc/download-tws
[autologoff-faq]: https://www.interactivebrokers.co.uk/support/faq/content/possible-disable-daily-auto-log-29091366
[lock-exit]: https://www.ibkrguides.com/traderworkstation/lock-and-exit.htm
[auto-restart]: https://www.ibkrguides.com/traderworkstation/auto-restart-considerations.htm
[reauth]: https://www.interactivebrokers.com/docs/tws-api/doc/tws-settings/daily-weekly-reauthentication
[system-status]: https://www.interactivebrokers.co.uk/en/software/systemStatus.php
[login-guide]: https://www.ibkrguides.com/traderworkstation/log-in-to-tws.htm
[login-old]: https://www.interactivebrokers.com.hk/php/webhelp/Using_TWS/Logging_In.htm
[connectivity]: https://www.interactivebrokers.com/docs/tws-api/doc/connectivity/connectivity-behavior
[multi-apps]: https://www.interactivebrokers.com/docs/tws-api/doc/connectivity/logging-into-multiple-applications
[api-2fa]: https://www.interactivebrokers.com/docs/tws-api/doc/notes-limitations/supported-two-factor-authentication-2-fa
[ibc-guide]: https://github.com/IbcAlpha/IBC/blob/master/userguide.md
[ibc-script]: https://github.com/IbcAlpha/IBC/blob/master/resources/scripts/ibcstart.sh
[ibc-readme]: https://github.com/IbcAlpha/IBC/blob/master/README.md
[api-broken-socket]: https://www.interactivebrokers.com/docs/tws-api/doc/connectivity/broken-api-socket-connection
[order-resubmit]: https://www.interactivebrokers.com/docs/tws-api/doc/tws-settings/intelligent-order-resubmission
[api-place-order]: https://www.interactivebrokers.com/docs/tws-api/doc/orders/place-order
[api-streaming]: https://www.interactivebrokers.com/docs/tws-api/doc/md/streaming-data
[api-tick-by-tick]: https://www.interactivebrokers.com/docs/tws-api/doc/md/live-ticks
[api-depth]: https://www.interactivebrokers.com/docs/tws-api/doc/md/market-depth
[api-md-limits]: https://www.interactivebrokers.com/docs/tws-api/doc/md/market-data-limitations
