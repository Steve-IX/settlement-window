import type { WebSocket } from 'ws';
import { MockWebSocketServer } from '../../mocks/websocketServer.js';

/**
 * A scripted stand-in for Deribit's JSON-RPC WebSocket: answers
 * set_heartbeat / subscribe / unsubscribe / test, records every request,
 * and lets a test push subscription notifications.
 */
export interface RpcRequest {
  id: number;
  method: string;
  params: Record<string, unknown>;
  /** Arrival time (ms), set by the mock. */
  at: number;
}

export class MockDeribit {
  readonly server = new MockWebSocketServer();
  readonly requests: RpcRequest[] = [];
  private client: WebSocket | undefined;
  connections = 0;
  url = '';
  /** Channels the server refuses to confirm on subscribe. */
  readonly reject = new Set<string>();
  /**
   * Like Deribit's rate limit: a subscribe/unsubscribe closer than this to the
   * previous one gets too_many_requests (10028) and the connection is closed
   * with reason `over_limit` (what happened at the 2026-12-05 08:00 rollover).
   */
  minSubscriptionGapMs = 0;
  overLimitCloses = 0;
  private lastSubscriptionAt = -Infinity;

  async start(): Promise<string> {
    this.url = await this.server.start();
    this.server.on('connection', (ws: WebSocket) => {
      this.client = ws;
      this.connections++;
    });
    this.server.setMessageHandler((ws, raw) => {
      const m = JSON.parse(raw) as RpcRequest;
      m.at = Date.now();
      this.requests.push(m);
      if ((m.method === 'public/subscribe' || m.method === 'public/unsubscribe') && this.minSubscriptionGapMs > 0) {
        const tooSoon = m.at - this.lastSubscriptionAt < this.minSubscriptionGapMs;
        this.lastSubscriptionAt = m.at;
        if (tooSoon) {
          this.overLimitCloses++;
          this.server.sendToClient(ws, { jsonrpc: '2.0', id: m.id, error: { code: 10028, message: 'too_many_requests' } });
          ws.close(1000, 'over_limit');
          return;
        }
      }
      let result: unknown = 'ok';
      if (m.method === 'public/subscribe') result = (m.params['channels'] as string[]).filter((c) => !this.reject.has(c));
      if (m.method === 'public/unsubscribe') result = m.params['channels'];
      if (m.method === 'public/test') result = { version: 'mock' };
      this.server.sendToClient(ws, { jsonrpc: '2.0', id: m.id, result, usIn: 0, usOut: 0 });
    });
    return this.url;
  }

  async stop(): Promise<void> {
    await this.server.stop();
  }

  push(channel: string, data: unknown): void {
    if (this.client) this.server.sendToClient(this.client, { jsonrpc: '2.0', method: 'subscription', params: { channel, data } });
  }

  heartbeat(type: 'heartbeat' | 'test_request'): void {
    if (this.client) this.server.sendToClient(this.client, { jsonrpc: '2.0', method: 'heartbeat', params: { type } });
  }

  /** Drop the current client connection (the server stays up). */
  dropClient(): void {
    this.client?.close();
  }

  /** Every channel subscribed (in order), optionally since request index `from`. */
  subscribed(from = 0): string[] {
    return this.requests.slice(from).filter((r) => r.method === 'public/subscribe').flatMap((r) => r.params['channels'] as string[]);
  }

  unsubscribed(from = 0): string[] {
    return this.requests.slice(from).filter((r) => r.method === 'public/unsubscribe').flatMap((r) => r.params['channels'] as string[]);
  }
}
