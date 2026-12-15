/**
 * Deribit option fees, in the option's own coin per contract (one contract =
 * one BTC or one ETH of underlying for the inverse options).
 *
 * Trading: a percentage of the underlying, capped at a share of the option's
 * price, so far out-of-the-money options cost at most 12.5% of their premium.
 * Delivery at expiry: a percentage of the underlying for options that finish
 * in the money, capped at a share of the option's value at delivery.
 *
 * Deribit's fee page (support.deribit.com "Fees", edited 2026-12-03, read
 * 2026-12-05): options 0.03% maker and taker, capped at 12.5% of the option
 * price; delivery 0.015% capped at 12.5% of the option value, except BTC/ETH
 * daily options, which pay none. The page defines "daily" elsewhere as an
 * option not expiring on a Friday; that reading is used here (uncertain: the
 * fee table itself does not say).
 */
export interface OptionFees {
  /** Taker fee, fraction of the underlying (0.0003 = 0.03%). */
  takerRate: number;
  makerRate: number;
  /** Cap on the trading fee, as a fraction of the option price. */
  tradeCap: number;
  /** Delivery fee, fraction of the underlying, charged on in-the-money options at expiry (Friday expiries)... */
  deliveryRate: number;
  /** ... and for daily options (any other weekday). */
  dailyDeliveryRate: number;
  /** Cap on the delivery fee, as a fraction of the option's value at delivery. */
  deliveryCap: number;
}

export const DERIBIT_OPTION_FEES: OptionFees = {
  takerRate: 0.0003,
  makerRate: 0.0003,
  tradeCap: 0.125,
  deliveryRate: 0.00015,
  dailyDeliveryRate: 0,
  deliveryCap: 0.125,
};

/** Trading fee per contract at `price` (coin). */
export function tradeFee(price: number, fees: OptionFees = DERIBIT_OPTION_FEES, role: 'taker' | 'maker' = 'taker'): number {
  const rate = role === 'taker' ? fees.takerRate : fees.makerRate;
  return Math.min(rate, fees.tradeCap * price);
}

/** Delivery fee rate for options expiring at `expiry` (ms): daily options (not a Friday) pay the daily rate. */
export function deliveryRate(expiry: number, fees: OptionFees = DERIBIT_OPTION_FEES): number {
  return new Date(expiry).getUTCDay() === 5 ? fees.deliveryRate : fees.dailyDeliveryRate;
}

/** Delivery fee per contract for an option worth `payoff` (coin) at expiry; zero if it expires worthless. */
export function deliveryFee(payoff: number, expiry: number, fees: OptionFees = DERIBIT_OPTION_FEES): number {
  return payoff > 0 ? Math.min(deliveryRate(expiry, fees), fees.deliveryCap * payoff) : 0;
}
