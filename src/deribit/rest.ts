import type { Currency, OptionSpec } from './types.js';

/**
 * The few public REST calls the recorder needs. All of them are rate limited
 * (public/get_instruments especially), so they run at startup, once a day
 * after settlement, and after long outages: never on a timer.
 */

interface RpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
  usIn?: number;
  usOut?: number;
}

export class DeribitRest {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 10_000,
  ) {}

  /** GET a public method; returns the result plus server receive/send times (microseconds). */
  async call<T>(method: string, params: Record<string, string | number | boolean>): Promise<{ result: T; usIn?: number; usOut?: number }> {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]): [string, string] => [k, String(v)])).toString();
    const res = await fetch(`${this.baseUrl}/${method}${qs ? `?${qs}` : ''}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
      headers: { accept: 'application/json' },
    });
    const body = (await res.json()) as RpcResponse<T>;
    if (body.error) throw new Error(`${method}: ${body.error.message} (${body.error.code})`);
    if (!res.ok || body.result === undefined) throw new Error(`${method}: HTTP ${res.status}`);
    return {
      result: body.result,
      ...(body.usIn !== undefined ? { usIn: body.usIn } : {}),
      ...(body.usOut !== undefined ? { usOut: body.usOut } : {}),
    };
  }

  /** All currently listed options of a currency. */
  async optionSpecs(currency: Currency): Promise<OptionSpec[]> {
    const { result } = await this.call<RawInstrument[]>('public/get_instruments', { currency, kind: 'option', expired: false });
    return result.map(parseInstrument).filter((s): s is OptionSpec => s !== null);
  }

  /** One instrument (for listings that appear after startup). */
  async optionSpec(name: string): Promise<OptionSpec | null> {
    const { result } = await this.call<RawInstrument>('public/get_instrument', { instrument_name: name });
    return parseInstrument(result);
  }

  /** Official delivery prices, newest first; `offset` pages back through the history. */
  async deliveryPrices(index: string, count = 5, offset = 0): Promise<{ date: string; price: number }[]> {
    const { result } = await this.call<{ data: { date: string; delivery_price: number }[] }>('public/get_delivery_prices', {
      index_name: index,
      count,
      ...(offset > 0 ? { offset } : {}),
    });
    return result.data.map((d) => ({ date: d.date, price: d.delivery_price }));
  }

  /**
   * Local clock minus Deribit server time, NTP style: the midpoint of the
   * lowest-round-trip request against the server's own receive/send
   * timestamps. Error is bounded by half that round trip.
   */
  async clockOffset(samples = 6): Promise<{ offsetMs: number; rttMs: number } | null> {
    let best: { offsetMs: number; rttMs: number } | null = null;
    for (let i = 0; i <= samples; i++) {
      try {
        const t0 = Date.now();
        const r = await this.call<number>('public/get_time', {});
        const t1 = Date.now();
        if (i === 0) continue; // the first request also pays for the TLS handshake
        const server = r.usIn !== undefined && r.usOut !== undefined ? (r.usIn + r.usOut) / 2000 : r.result;
        const s = { offsetMs: (t0 + t1) / 2 - server, rttMs: t1 - t0 };
        if (!best || s.rttMs < best.rttMs) best = s;
      } catch {
        /* try the next sample */
      }
    }
    return best;
  }
}

interface RawInstrument {
  instrument_name: string;
  kind: string;
  strike?: number;
  option_type?: string;
  expiration_timestamp: number;
  instrument_type?: string;
  settlement_currency?: string;
  tick_size: number;
  tick_size_steps?: { above_price: number; tick_size: number }[];
  min_trade_amount: number;
  contract_size: number;
  price_index: string;
}

export function parseInstrument(r: RawInstrument): OptionSpec | null {
  if (r.kind !== 'option' || r.strike === undefined || (r.option_type !== 'call' && r.option_type !== 'put')) return null;
  return {
    name: r.instrument_name,
    strike: r.strike,
    optionType: r.option_type,
    expiry: r.expiration_timestamp,
    instrumentType: r.instrument_type ?? 'reversed',
    settlementCurrency: r.settlement_currency ?? '',
    tickSize: r.tick_size,
    tickSizeSteps: (r.tick_size_steps ?? []).map((s) => [s.above_price, s.tick_size]),
    minTradeAmount: r.min_trade_amount,
    contractSize: r.contract_size,
    priceIndex: r.price_index,
  };
}
