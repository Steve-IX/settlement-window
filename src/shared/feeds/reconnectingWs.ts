import { wallClock } from '../core/clock.js';
import WebSocket from 'ws';
import type { Log } from '../core/log.js';

export interface WsOptions {
  name: string;
  url: string;
  log: Log;
  /** Text heartbeat payload and interval (e.g. a venue that wants "PING" every 10s). */
  textPing?: { payload: string; intervalMs: number };
  /** Reconnect if nothing is received for this long. */
  idleTimeoutMs?: number;
  onStatus?: (connected: boolean) => void;
}

/**
 * WebSocket with exponential-backoff reconnect (never gives up), optional
 * application-level heartbeat and an idle watchdog. TCP_NODELAY is set so
 * small frames are not delayed by Nagle's algorithm.
 */
export abstract class ReconnectingWs {
  protected ws: WebSocket | null = null;
  private stopped = true;
  private attempts = 0;
  private pingTimer: NodeJS.Timeout | undefined;
  private idleTimer: NodeJS.Timeout | undefined;
  private reconnectTimer: NodeJS.Timeout | undefined;
  private lastMessageAt = 0;
  messages = 0;
  reconnects = 0;

  constructor(protected readonly opts: WsOptions) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.on('error', () => undefined);
      this.ws.terminate();
      this.ws = null;
    }
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  protected send(obj: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
    }
  }

  protected abstract onOpen(): void;
  protected abstract onText(text: string, recv: number): void;
  protected onClose(): void {
    /* optional */
  }

  /** Force a reconnect (e.g. after a sequence gap). */
  protected restart(reason: string): void {
    this.opts.log.warn(`${this.opts.name}: restarting connection`, { reason });
    this.ws?.terminate();
  }

  private connect(): void {
    if (this.stopped) return;
    const ws = new WebSocket(this.opts.url, { handshakeTimeout: 10_000, perMessageDeflate: false });
    this.ws = ws;
    ws.on('open', () => {
      this.attempts = 0;
      this.lastMessageAt = Date.now();
      const sock = (ws as unknown as { _socket?: { setNoDelay?: (v: boolean) => void } })._socket;
      sock?.setNoDelay?.(true);
      this.opts.log.info(`${this.opts.name}: connected`);
      this.opts.onStatus?.(true);
      this.startTimers();
      try {
        this.onOpen();
      } catch (err) {
        this.opts.log.error(`${this.opts.name}: onOpen failed`, { error: String(err) });
      }
    });
    ws.on('message', (data: WebSocket.RawData) => {
      const recv = wallClock.now();
      this.lastMessageAt = recv;
      this.messages++;
      const text = Array.isArray(data) ? Buffer.concat(data).toString() : data.toString();
      try {
        this.onText(text, recv);
      } catch (err) {
        this.opts.log.warn(`${this.opts.name}: message handler error`, { error: String(err), sample: text.slice(0, 200) });
      }
    });
    ws.on('close', (code: number, reason: Buffer) => {
      this.clearTimers();
      if (this.ws === ws) this.ws = null;
      this.opts.onStatus?.(false);
      this.onClose();
      if (!this.stopped) {
        this.opts.log.warn(`${this.opts.name}: disconnected`, { code, reason: reason.toString().slice(0, 100) });
        this.scheduleReconnect();
      }
    });
    ws.on('error', (err: Error) => {
      this.opts.log.warn(`${this.opts.name}: socket error`, { error: err.message });
    });
  }

  private scheduleReconnect(): void {
    this.reconnects++;
    const base = Math.min(10_000, 250 * 2 ** Math.min(this.attempts, 6));
    const delay = Math.round(base * (0.8 + Math.random() * 0.4));
    this.attempts++;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  private startTimers(): void {
    this.clearTimers();
    const ping = this.opts.textPing;
    if (ping) {
      this.pingTimer = setInterval(() => this.send(ping.payload), ping.intervalMs);
    }
    const idle = this.opts.idleTimeoutMs;
    if (idle) {
      this.idleTimer = setInterval(() => {
        if (Date.now() - this.lastMessageAt > idle) this.restart(`no data for ${idle}ms`);
      }, Math.min(idle, 5000));
    }
  }

  private clearTimers(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.idleTimer) clearInterval(this.idleTimer);
    this.pingTimer = undefined;
    this.idleTimer = undefined;
  }
}
