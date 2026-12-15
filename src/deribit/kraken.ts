import { wallClock } from '../shared/core/clock.js';
import type { Log } from '../shared/core/log.js';
import { ReconnectingWs } from '../shared/feeds/reconnectingWs.js';
import type { DeribitEvent } from './types.js';

/**
 * Kraken spot trades (WebSocket v2). Kraken is a 20% constituent of Deribit's
 * BTC index, so its prints are one of the sources Deribit's once-a-second
 * index is computed from. Each trade carries Kraken's microsecond timestamp,
 * which is what a lead-lag measurement needs.
 */
export class KrakenFeed extends ReconnectingWs {
  constructor(
    private readonly symbol: string,
    private readonly emit: (ev: DeribitEvent) => void,
    log: Log,
  ) {
    super({
      name: 'kraken',
      url: 'wss://ws.kraken.com/v2',
      log,
      // Kraken sends a heartbeat every second even when nothing trades.
      idleTimeoutMs: 20_000,
      onStatus: (connected) => emit({ type: 'feedStatus', recv: wallClock.now(), feed: 'kraken', connected }),
    });
  }

  protected onOpen(): void {
    this.send({ method: 'subscribe', params: { channel: 'trade', symbol: [this.symbol], snapshot: false } });
  }

  protected onText(text: string, recv: number): void {
    const m = JSON.parse(text) as { channel?: string; type?: string; data?: { symbol: string; price: number; timestamp: string }[] };
    if (m.channel !== 'trade' || m.type !== 'update' || !m.data) return;
    for (const t of m.data) {
      if (t.symbol !== this.symbol) continue;
      const ts = Date.parse(t.timestamp);
      if (t.price > 0 && Number.isFinite(ts)) this.emit({ type: 'lead', recv, source: 'kraken', ts, price: t.price });
    }
  }
}

/** Kraken v2 symbol for a currency (BTC/USD, ETH/USD). */
export function krakenSymbol(currency: string): string {
  return `${currency.toUpperCase()}/USD`;
}
