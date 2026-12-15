/**
 * Deribit option names carry everything the replay needs when a recording
 * starts without the chain listing: `BTC-6DEC26-50000-C` is a call on BTC
 * with strike 50000 expiring 6 Dec 2026. Options expire at 08:00 UTC.
 * Linear (USDC) options are named like `BTC_USDC-6DEC26-50000-C`, and
 * fractional strikes use `d` for the decimal point (`XRP_USDC-6DEC26-0d625-C`).
 */
export interface OptionName {
  /** Underlying, e.g. BTC. */
  currency: string;
  expiry: number;
  strike: number;
  optionType: 'call' | 'put';
  /** Settles in USDC rather than the coin. */
  linear: boolean;
}

const MONTHS: Record<string, number> = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
const PATTERN = /^([A-Z]+)(_USDC)?-(\d{1,2})([A-Z]{3})(\d{2})-(\d+(?:d\d+)?)-([CP])$/;

export function parseOptionName(name: string): OptionName | undefined {
  const m = PATTERN.exec(name);
  if (!m) return undefined;
  const month = MONTHS[m[4]!];
  if (month === undefined) return undefined;
  const day = Number(m[3]);
  const expiry = Date.UTC(2000 + Number(m[5]), month, day, 8);
  if (new Date(expiry).getUTCDate() !== day) return undefined; // e.g. 31FEB
  return {
    currency: m[1]!,
    expiry,
    strike: Number(m[6]!.replace('d', '.')),
    optionType: m[7] === 'C' ? 'call' : 'put',
    linear: m[2] !== undefined,
  };
}
