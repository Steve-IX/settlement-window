import { wallClock } from '../core/clock.js';
import type { Log } from '../core/log.js';
import type { EngineEvent } from '../types.js';
import { ReconnectingWs } from './reconnectingWs.js';

/** Coinbase Exchange ticker: BTC-USD best bid/ask on every trade. */
export class CoinbaseFeed extends ReconnectingWs {
  constructor(
    url: string,
    private readonly product: string,
    private readonly emit: (ev: EngineEvent) => void,
    log: Log,
  ) {
    super({
      name: 'coinbase',
      url,
      log,
      idleTimeoutMs: 20_000,
      onStatus: (connected) => emit({ type: 'feedStatus', recv: wallClock.now(), feed: 'coinbase', connected }),
    });
  }

  protected onOpen(): void {
    this.send({ type: 'subscribe', product_ids: [this.product], channels: ['ticker'] });
  }

  protected onText(text: string, recv: number): void {
    const m = JSON.parse(text) as { type?: string; product_id?: string; time?: string; price?: string; best_bid?: string; best_ask?: string };
    if (m.type !== 'ticker' || m.product_id !== this.product || !m.time) return;
    const bid = Number(m.best_bid);
    const ask = Number(m.best_ask);
    const price = bid > 0 && ask > 0 ? (bid + ask) / 2 : Number(m.price);
    const ts = Date.parse(m.time);
    if (price > 0 && Number.isFinite(ts)) this.emit({ type: 'lead', recv, source: 'coinbase', ts, price });
  }
}

/** Binance aggregated trades (USDT pair; its basis cancels in the lead ratio). */
export class BinanceFeed extends ReconnectingWs {
  constructor(
    baseUrl: string,
    symbol: string,
    private readonly emit: (ev: EngineEvent) => void,
    log: Log,
  ) {
    super({
      name: 'binance',
      url: `${baseUrl.replace(/\/$/, '')}/${symbol}@aggTrade`,
      log,
      idleTimeoutMs: 20_000,
      onStatus: (connected) => emit({ type: 'feedStatus', recv: wallClock.now(), feed: 'binance', connected }),
    });
  }

  protected onOpen(): void {
    /* stream URL subscribes implicitly */
  }

  protected onText(text: string, recv: number): void {
    const m = JSON.parse(text) as { e?: string; p?: string; T?: number };
    if (m.e !== 'aggTrade') return;
    const price = Number(m.p);
    const ts = Number(m.T);
    if (price > 0 && Number.isFinite(ts)) this.emit({ type: 'lead', recv, source: 'binance', ts, price });
  }
}
